"""Online history and per-(action, candidate) feature rows (port of research/draft_ex.py + draft_lgb.py feats())."""
import collections
import dataclasses
from dataclasses import dataclass

import numpy as np

from ff.data import BAN, DRAFT_TYPES, PICK
from ff.metrics import rank_counts
from ff.roles import ROLES, infer_roles

PLAYER_HALF_LIFE = 45.0
TEAM_HALF_LIFE = 30.0
NEVER = 999.0
SHORTLIST = 60
MIN_ACTIONS = 18
SKIP_REASONS = (f"fewer_than_{MIN_ACTIONS}_actions", "unknown_team")
UNAVAILABLE = -1e9
TIE_BREAK = 1e-6
FEATURES = (
    "own_rw own_share own_last own_aff own_rwsum opp_rw opp_share opp_last opp_aff "
    "patch_pick patch_pres patch_ban team_bans team_picks banned_vs_team opp_bans opp_picks banned_vs_opp "
    "ownaff_pres oppaff_pres slot isban game nburn n_open"
).split()
COL = {name: i for i, name in enumerate(FEATURES)}
BASELINES = ("patch_presence", "recent_presence", "usual", "usual_plus_meta", "opp_players")
RECENT_DAYS = 14.0


@dataclass
class PlayerState:
    counts: np.ndarray
    recent: np.ndarray
    last: np.ndarray


@dataclass
class ActionState:
    game: object
    k: int
    kind: str
    team: str
    opp: str
    target: int
    available: np.ndarray
    own: list
    opp_players: list
    meta: dict
    team_own: dict
    team_opp: dict
    n_burned: int
    sim: np.ndarray


@dataclass
class ActionRow:
    game_id: str
    series_id: str
    t: float
    game_number: int
    k: int
    kind: str
    team: str
    opp: str
    target: int
    shortlist: np.ndarray
    X: np.ndarray
    target_cheap_pos: int
    baselines: dict


def decay(events, t, half_life, n):
    """Sum of 0.5 ** (age / half_life) per champion over (time, champion) events."""
    v = np.zeros(n)
    if events:
        times, champs = np.array(events).T
        np.add.at(v, champs.astype(int), 0.5 ** ((t - times) / half_life))
    return v


def draft_sequence(game, index):
    return [a for a in game.actions if a["type"] in DRAFT_TYPES and a["champ"] in index]


def skip_reason(game, seq):
    """Why a game cannot be forecast (one of SKIP_REASONS), or None."""
    if len(seq) < MIN_ACTIONS:
        return SKIP_REASONS[0]
    teams = game.teams()
    return None if all(a["team"] in teams for a in seq) else SKIP_REASONS[1]


def is_forecastable(game, seq):
    return skip_reason(game, seq) is None


def draft_sides(game, seq):
    """{team_id: side}. Blue always bans first, so the draft order decides; the roster's side label often
    disagrees with it in the GRID data and is only the fallback for games without a draft."""
    if not seq or seq[0]["team"] not in game.teams():
        return {tm: game.side(tm) for tm in game.teams()}
    return {tm: "blue" if tm == seq[0]["team"] else "red" for tm in game.teams()}


class History:
    """Everything known before the next game: player pools, team habits, patch meta, Fearless burns."""

    def __init__(self, champs):
        self.champs = list(champs)
        self.index = {c: i for i, c in enumerate(self.champs)}
        self.n = len(self.champs)
        self.plays = collections.defaultdict(list)
        self.team_bans = collections.defaultdict(list)
        self.team_picks = collections.defaultdict(list)
        self.banned_against = collections.defaultdict(list)
        self.patch_pick = collections.defaultdict(self._zeros)
        self.patch_pres = collections.defaultdict(self._zeros)
        self.patch_ban = collections.defaultdict(self._zeros)
        self.patch_games = collections.Counter()
        self.burned = collections.defaultdict(set)
        self.presence = []
        self.pool_products = np.zeros((self.n, self.n))
        self.lineups = []

    def _zeros(self):
        return np.zeros(self.n)

    def pool_counts(self, player_id):
        return np.bincount([c for _, c in self.plays[player_id]], minlength=self.n).astype(float)

    def player(self, player_id, t):
        last = np.full(self.n, NEVER)
        for played_at, c in self.plays[player_id]:
            last[c] = min(last[c], t - played_at)
        return PlayerState(self.pool_counts(player_id), decay(self.plays[player_id], t, PLAYER_HALF_LIFE, self.n), last)

    def team(self, team_id, t):
        return {"bans": decay(self.team_bans[team_id], t, TEAM_HALF_LIFE, self.n),
                "picks": decay(self.team_picks[team_id], t, TEAM_HALF_LIFE, self.n),
                "banned_against": decay(self.banned_against[team_id], t, TEAM_HALF_LIFE, self.n)}

    def meta(self, patch):
        games = max(self.patch_games[patch], 1)
        return {"pick": self.patch_pick[patch] / games, "pres": self.patch_pres[patch] / games,
                "ban": self.patch_ban[patch] / games}

    def recent_presence(self, t):
        """Picks + bans per champion across all leagues in the last RECENT_DAYS (a patch-free meta read)."""
        v = np.zeros(self.n)
        for at, c in reversed(self.presence):
            if t - at > RECENT_DAYS:
                break
            v[c] += 1
        return v

    def similarity(self):
        """Champion-champion cosine similarity of the player pools seen so far."""
        d = np.sqrt(np.diag(self.pool_products)) + 1e-9
        return self.pool_products / d[:, None] / d[None, :]

    def roles(self):
        """({player_id: role}, per-champion role) learned from the lineups seen so far (ff/roles.py)."""
        return infer_roles(self.lineups, self.n)

    def update(self, game):
        self._add_pools(game)
        self._add_lineups(game)
        for r in game.roster:
            c = self.index[r["character_name"]]
            self.plays[r["player_id"]].append((game.t, c))
            self.patch_pick[game.patch][c] += 1
        teams = set(game.teams())
        for a in draft_sequence(game, self.index):
            self._add_action(game, teams, a)
        self.burned[game.series_id] |= {r["character_name"] for r in game.roster}
        self.patch_games[game.patch] += 1

    def _add_pools(self, game):
        for r in game.roster:
            counts = self.pool_counts(r["player_id"])
            norm = np.linalg.norm(counts)
            if norm > 0:
                self.pool_products += np.outer(counts / norm, counts / norm)

    def _add_lineups(self, game):
        for tm in game.teams():
            rows = [r for r in game.roster if r["team_id"] == tm]
            if len(rows) == ROLES:
                self.lineups.append(([r["player_id"] for r in rows], [self.index[r["character_name"]] for r in rows]))

    def _add_action(self, game, teams, action):
        c = self.index[action["champ"]]
        self.patch_pres[game.patch][c] += 1
        self.presence.append((game.t, c))
        if action["type"] == PICK:
            self.team_picks[action["team"]].append((game.t, c))
            return
        self.patch_ban[game.patch][c] += 1
        self.team_bans[action["team"]].append((game.t, c))
        for other in teams - {action["team"]}:
            self.banned_against[other].append((game.t, c))


def action_states(history, game, assign=None):
    """The state before each draft action of a game whose champion is still available. A pick takes its player
    off the open players: the one who really played it (rosters), or assign(team_id, champion, open player ids)'s."""
    seq = draft_sequence(game, history.index)
    if not is_forecastable(game, seq):
        return
    teams = game.teams()
    roster = {tm: [r["player_id"] for r in game.roster if r["team_id"] == tm] for tm in teams}
    owner = {history.index[r["character_name"]]: r["player_id"] for r in game.roster}
    players = {r["player_id"]: history.player(r["player_id"], game.t) for r in game.roster}
    team_state = {tm: history.team(tm, game.t) for tm in teams}
    meta, sim = history.meta(game.patch), history.similarity()
    meta["recent"] = history.recent_presence(game.t)
    used = {history.index[c] for c in history.burned[game.series_id]}
    n_burned, assigned = len(used), set()
    for k, a in enumerate(seq):
        c, tm = history.index[a["champ"]], a["team"]
        op = next(x for x in teams if x != tm)
        if c not in used:
            available = np.ones(history.n, bool)
            available[list(used)] = False
            yield ActionState(game, k, "b" if a["type"] == BAN else "p", tm, op, c, available,
                              [players[p] for p in roster[tm] if p not in assigned],
                              [players[p] for p in roster[op] if p not in assigned],
                              meta, team_state[tm], team_state[op], n_burned, sim)
        used.add(c)
        if a["type"] == PICK:
            player = owner.get(c) if assign is None else assign(tm, c, [p for p in roster[tm] if p not in assigned])
            if player is not None:
                assigned.add(player)


def rival_pick_state(state, slot):
    """A ban turn's board seen from the other side: the opponent acting at one of its pick slots, same champions
    available. Its forecast is what the banning team would take away."""
    return dataclasses.replace(state, k=slot, kind="p", team=state.opp, opp=state.team, own=state.opp_players,
                               opp_players=state.own, team_own=state.team_opp, team_opp=state.team_own)


def side(players, sim):
    """Per-champion summary over a team's open players."""
    n = len(sim)
    if not players:
        zero = np.zeros(n)
        return {"rw": zero, "share": zero, "last": np.full(n, NEVER), "aff": zero, "rwsum": zero, "n": 0}
    counts = np.stack([p.counts for p in players])
    recent = np.stack([p.recent for p in players])
    share = counts / np.maximum(counts.sum(1, keepdims=True), 1)
    aff = share @ sim.T
    aff = aff / np.maximum(aff.max(1, keepdims=True), 1e-9)
    return {"rw": recent.max(0), "share": share.max(0), "last": np.stack([p.last for p in players]).min(0),
            "aff": aff.max(0), "rwsum": recent.sum(0), "n": len(players)}


def feature_matrix(state):
    """One row per champion, columns in FEATURES order."""
    own, opp = side(state.own, state.sim), side(state.opp_players, state.sim)
    m, a, b = state.meta, state.team_own, state.team_opp
    n = len(state.sim)
    cols = [own["rw"], own["share"], own["last"], own["aff"], own["rwsum"],
            opp["rw"], opp["share"], opp["last"], opp["aff"],
            m["pick"], m["pres"], m["ban"],
            a["bans"], a["picks"], a["banned_against"], b["bans"], b["picks"], b["banned_against"],
            own["aff"] * m["pres"], opp["aff"] * m["pres"]]
    context = [state.k, 1.0 if state.kind == "b" else 0.0, state.game.number, state.n_burned, own["n"]]
    return np.stack(cols + [np.full(n, float(v)) for v in context], 1)


def cheap_score(F, available):
    """The prototype's hand-made score used to shortlist candidates for the model."""
    pres = F[:, COL["patch_pres"]]
    score = (np.maximum(F[:, COL["own_rw"]], F[:, COL["opp_rw"]]) + 3 * pres + F[:, COL["team_bans"]]
             + F[:, COL["own_aff"]] * pres + F[:, COL["opp_aff"]] * pres)
    return np.where(available, score, UNAVAILABLE)


def ranked_available(F, available):
    """Available champions by cheap score, ties by champion index."""
    order = np.argsort(-cheap_score(F, available), kind="stable")
    return order[available[order]]


def baseline_scores(F, kind, recent):
    """The naive rankers from SPEC.md, with the prototype's tie-breakers."""
    pres = F[:, COL["patch_pres"]]
    if kind == "b":
        usual = F[:, COL["team_bans"]] + TIE_BREAK * pres
    else:
        usual = F[:, COL["own_rw"]] + TIE_BREAK * F[:, COL["own_share"]]
    blend = usual / max(usual.max(), 1e-9) + recent / max(recent.max(), 1e-9)
    return {"patch_presence": pres, "recent_presence": recent + TIE_BREAK * pres, "usual": usual,
            "usual_plus_meta": blend, "opp_players": F[:, COL["opp_rw"]] + TIE_BREAK * pres}


def make_row(state):
    F = feature_matrix(state)
    order = ranked_available(F, state.available)
    shortlist = order[:SHORTLIST]
    baselines = {name: rank_counts(s, state.target, state.available)
                 for name, s in baseline_scores(F, state.kind, state.meta["recent"]).items()}
    g = state.game
    return ActionRow(g.game_id, g.series_id, g.t, g.number, state.k, state.kind, state.team, state.opp,
                     state.target, shortlist, F[shortlist].astype(np.float32),
                     int(np.flatnonzero(order == state.target)[0]), baselines)


def build_rows(games, champs, start=-np.inf, end=np.inf, visit=None):
    """Rows for every forecastable action of games starting in [start, end), plus the history at the stop.
    visit(history, game, states), if given, sees each of those games' action states before the game is learned."""
    history, rows = History(champs), []
    for game in games:
        if game.t >= end:
            break
        if game.t >= start:
            states = list(action_states(history, game))
            rows.extend(make_row(s) for s in states)
            if visit:
                visit(history, game, states)
        history.update(game)
    return rows, history
