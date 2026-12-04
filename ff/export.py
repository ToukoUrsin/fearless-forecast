"""Write the static app data: web/data/model.json, teams.json, numbers.json, series/{series_id}.json,
series_index.json, replay_totals.json, snapshots/{series_id}.json, plus build/parity.json (test states scored in
Python, for the js/model.js parity test)."""
import collections
import dataclasses
import json
import re
import shutil

import lightgbm as lgb
import numpy as np

from ff.bans import later_picks, ranked, suggest
from ff.data import BAN, BUILD, CLOUD9, PICK, ROOT, day_to_iso, load_all, team_ids
from ff.features import (FEATURES, PLAYER_HALF_LIFE, SHORTLIST, TEAM_HALF_LIFE, History, action_states, build_rows,
                         draft_sequence, make_row)
from ff.roles import NO_ROLE
from ff.train import MODEL_PATH, SETTINGS_PATH, TEST_START, predict

WEB_DATA = ROOT / "web" / "data"
ROOT_NUMBERS = ROOT / "numbers.json"
PARITY_PATH = BUILD / "parity.json"
PARITY_STATES = 50
TREE_KEYS = ("split_feature", "threshold", "decision_type", "default_left", "missing_type")
LEAGUES = ("LCS", "LEC")
OTHER_LCS_SERIES = 10
TOP = 5
BANNED_WINDOW_DAYS = 30
PLAYERS = 5
TEST_ACCOUNT = re.compile("test", re.IGNORECASE)
MIN_GAMES_2026 = 3
COMFORT_WINDOW = 20
COMFORT_MIN = 2
SHIFT_TOP = 3
ACTIONS = 20
REAL_SERIES_GAMES = 3


def rounded(values, digits=3):
    """Floats rounded to digits; digits None keeps them exact (what Replay's forecasts were computed from)."""
    return [float(v) if digits is None else round(float(v), digits) for v in values]


def compact_tree(node):
    """Keep only what an evaluator needs to walk a LightGBM tree."""
    if "leaf_value" in node:
        return {"leaf_value": node["leaf_value"]}
    out = {k: node[k] for k in TREE_KEYS}
    out["left_child"] = compact_tree(node["left_child"])
    out["right_child"] = compact_tree(node["right_child"])
    return out


def model_doc(model, champs, sim):
    dump = model.dump_model()
    return {"feature_names": list(FEATURES), "champions": list(champs), "shortlist": SHORTLIST,
            "half_life_days": {"player": PLAYER_HALF_LIFE, "team": TEAM_HALF_LIFE},
            "similarity": [rounded(row) for row in sim],
            "trees": [compact_tree(t["tree_structure"]) for t in dump["tree_info"]]}


def league_of(event):
    return next((lg for lg in LEAGUES if event.startswith(lg) and "2026" in event), None)


def league_teams(games):
    """{team_id: league} for teams playing LCS 2026 or LEC 2026."""
    return {r["team_id"]: league_of(g.event) for g in games if league_of(g.event) for r in g.roster}


def eligible_players(games):
    """Players with at least MIN_GAMES_2026 games in 2026, test accounts left out."""
    played = collections.Counter(r["player_id"] for g in games if g.t >= TEST_START for r in g.roster
                                 if not TEST_ACCOUNT.search(r["player_name"]))
    return {p for p, n in played.items() if n >= MIN_GAMES_2026}


def latest_players(games, team_id, eligible):
    """Up to PLAYERS eligible players of the team as (id, name), most recent game first."""
    players = {}
    for g in reversed(games):
        if team_id not in g.teams():
            continue
        for r in g.roster:
            if r["team_id"] == team_id and r["player_id"] in eligible:
                players.setdefault(r["player_id"], r["player_name"])
        if len(players) >= PLAYERS:
            break
    return list(players.items())[:PLAYERS]


def comfort_counts(history, player_id):
    """Champion counts over the player's own last COMFORT_WINDOW games, however long ago, and how many games."""
    window = history.plays[player_id][-COMFORT_WINDOW:]
    return np.bincount(np.array([c for _, c in window], dtype=int), minlength=history.n), len(window)


def player_doc(history, player_id, name, t, roles, digits=3):
    state = history.player(player_id, t)
    last20, games = comfort_counts(history, player_id)
    return {"id": player_id, "name": name, "role": roles.get(player_id, NO_ROLE),
            "counts": [int(c) for c in state.counts], "recent": rounded(state.recent, digits),
            "days_since": rounded(state.last, digits), "last20": last20.tolist(), "last20_games": games}


def banned_recently(history, team_id, t):
    """Per champion: how often other teams banned it against this team in the last BANNED_WINDOW_DAYS."""
    recent = [c for at, c in history.banned_against[team_id] if t - at <= BANNED_WINDOW_DAYS]
    return np.bincount(np.array(recent, dtype=int), minlength=history.n)


def team_drafts(games, team_id, index, start):
    """(game number, champions the team banned, champions it picked) for each of its drafts since start."""
    out = []
    for g in games:
        if g.t < start or team_id not in g.teams():
            continue
        own = [a for a in draft_sequence(g, index) if a["team"] == team_id]
        if own:
            out.append((g.number, {a["champ"] for a in own if a["type"] == BAN},
                        {a["champ"] for a in own if a["type"] == PICK}))
    return out


def most(counter, n=TOP):
    return [{"champion": c, "n": k} for c, k in sorted(counter.items(), key=lambda x: (-x[1], x[0]))[:n]]


SHIFT_COLUMNS = {"g1": lambda n: n == 1, "g3": lambda n: n == 3, "g45": lambda n: n >= 4}


def draft_shift(drafts):
    """The champions whose ban-or-pick rate rises and falls most from game 1 to games 3+, with their counts in
    game 1s, games 3+, game 3s and games 4-5, and how many games each column has."""
    chosen = {key: [bans | picks for number, bans, picks in drafts if keep(number)] for key, keep in
              {**SHIFT_COLUMNS, "g3plus": lambda n: n >= 3}.items()}
    counts = {key: collections.Counter(c for game in games for c in game) for key, games in chosen.items()}
    doc = {**{f"{key}_games": len(games) for key, games in chosen.items()}, "rises": [], "falls": []}
    early, late = len(chosen["g1"]), len(chosen["g3plus"])
    if not early or not late:
        return doc
    n1, n3 = counts["g1"], counts["g3plus"]
    change = {c: n3[c] / late - n1[c] / early for c in n1.keys() | n3.keys()}
    rises = sorted((c for c in change if change[c] > 0), key=lambda c: (-change[c], c))
    falls = sorted((c for c in change if change[c] < 0), key=lambda c: (change[c], c))
    doc["rises"] = [shift_row(c, counts) for c in rises[:SHIFT_TOP]]
    doc["falls"] = [shift_row(c, counts) for c in falls[:SHIFT_TOP]]
    return doc


def shift_row(champion, counts):
    return {"champion": champion, **{key: counts[key][champion] for key in ("g1", "g3plus", "g3", "g45")}}


def tendencies(drafts):
    """What the team bans and picks most (in how many of its games), and how its draft shifts in games 3+."""
    bans = collections.Counter(c for _, chosen, _ in drafts for c in chosen)
    picks = collections.Counter(c for _, _, chosen in drafts for c in chosen)
    return {"games": len(drafts), "bans": most(bans), "picks": most(picks), "shift": draft_shift(drafts)}


def latest_series(games, team_id, index, burned, cloud9):
    """The team's latest series of REAL_SERIES_GAMES or more games against Cloud9 Kia, else against any team: who
    it was against, the team's side in game 3 and the champions picked in games 1-2 (scratched before game 3)."""
    by_series = series_games(g for g in games if team_id in g.teams())
    long = [gs for gs in by_series.values() if len(gs) >= REAL_SERIES_GAMES]
    if not long:
        return None
    against = [gs for gs in long if (set(gs[REAL_SERIES_GAMES - 1].teams()) - {team_id}) & cloud9]
    series = max(against or long, key=lambda gs: gs[0].t)
    third = series[REAL_SERIES_GAMES - 1]
    other = next((tm for tm in third.teams() if tm != team_id), None)
    return {"series_id": third.series_id, "event": third.event, "started_at": day_to_iso(series[0].t),
            "games": len(series), "cloud9": other in cloud9,
            "other": other and {"id": other, "name": third.team_name(other).strip()},
            "side": draft_sides(third, draft_sequence(third, index)).get(team_id, "blue"),
            "burned": burned[third.game_id]}


def form_doc(history, games, team_id, players, t, roles, digits=3):
    """A team's form at time t from games (all of them before t): its players' pools and roles (players: [(id,
    name)], roles: {player_id: role}), its habits, the bans against it and its 2026 tendencies."""
    return {"id": team_id,
            "players": [player_doc(history, pid, name, t, roles, digits) for pid, name in players],
            "history": {k: rounded(v, digits) for k, v in history.team(team_id, t).items()},
            "banned_30d": banned_recently(history, team_id, t).tolist(),
            "tendencies": tendencies(team_drafts(games, team_id, history.index, TEST_START))}


def team_doc(history, games, team_id, league, eligible, burned, roles):
    last = next(g for g in reversed(games) if team_id in g.teams())
    players = latest_players(games, team_id, eligible)
    return {**form_doc(history, games, team_id, players, games[-1].t, roles), "name": last.team_name(team_id),
            "league": league,
            "latest_series": latest_series(games, team_id, history.index, burned, team_ids(games, CLOUD9))}


def teams_doc(games, history):
    t, patch = games[-1].t, games[-1].patch
    meta = {**history.meta(patch), "recent": history.recent_presence(t)}
    eligible = eligible_players(games)
    burned = burned_before(games)
    player_roles, champion_roles = history.roles()
    return {"as_of": day_to_iso(t), "patch": patch, "patch_games": int(history.patch_games[patch]),
            "champions": history.champs, "meta": {k: rounded(v, 4) for k, v in meta.items()},
            "champion_roles": champion_roles.tolist(),
            "teams": [team_doc(history, games, tid, lg, eligible, burned, player_roles)
                      for tid, lg in sorted(league_teams(games).items())]}


def series_games(games):
    by_series = collections.defaultdict(list)
    for g in games:
        by_series[g.series_id].append(g)
    return by_series


def similarity_columns(sim, players, digits=3):
    """The similarity matrix's columns for the champions in these players' pools: every entry the browser's pool
    affinity reads for them (a player's share is 0 on any other champion)."""
    cols = sorted({c for p in players for c, n in enumerate(p["counts"]) if n})
    return {"columns": cols, "rows": [rounded(row[cols], digits) for row in sim]}


def roster_players(game, team_id):
    return [(r["player_id"], r["player_name"]) for r in game.roster if r["team_id"] == team_id]


def snapshot_doc(history, before, series):
    """What Plan needs to forecast game 3 of a real series as Replay does, from the games before game 3 only
    (before, games 1-2 included; history holds exactly those): both teams' form with game 3's players, the meta,
    the roles and the similarity columns their pools use. Exact values, so Plan's forecasts equal Replay's."""
    third = series[REAL_SERIES_GAMES - 1]
    player_roles, champion_roles = history.roles()
    teams = [form_doc(history, before, tm, roster_players(third, tm), third.t, player_roles, None)
             for tm in third.teams()]
    meta = {**history.meta(third.patch), "recent": history.recent_presence(third.t)}
    return {"series_id": third.series_id, "game": third.number, "as_of": day_to_iso(third.t), "patch": third.patch,
            "patch_games": int(history.patch_games[third.patch]),
            "meta": {k: rounded(v, None) for k, v in meta.items()}, "teams": teams,
            "champion_roles": champion_roles.tolist(),
            "similarity": similarity_columns(history.similarity(), [p for tm in teams for p in tm["players"]], None)}


def write_snapshots(games, champs, ids, out_dir):
    """snapshots/{series_id}.json for each series in ids, each from the history before the series' game 3."""
    for old in out_dir.glob("snapshots/*.json"):
        old.unlink()
    by_series, history = series_games(games), History(champs)
    for i, game in enumerate(games):
        series = by_series[game.series_id]
        if game.series_id in ids and len(series) >= REAL_SERIES_GAMES and game is series[REAL_SERIES_GAMES - 1]:
            write_json(out_dir / "snapshots" / f"{game.series_id}.json", snapshot_doc(history, games[:i], series))
        history.update(game)


def export_series_ids(games, cloud9):
    """2026 Cloud9 Kia series, then the most recent other LCS series."""
    by_series = series_games(games)
    with_c9 = {s for s, gs in by_series.items() if any(set(g.teams()) & cloud9 for g in gs)}
    mine = [s for s in with_c9 if by_series[s][0].t >= TEST_START]
    others = sorted((s for s, gs in by_series.items() if s not in with_c9 and gs[0].event.startswith("LCS")),
                    key=lambda s: by_series[s][-1].t, reverse=True)
    return sorted(mine, key=lambda s: by_series[s][0].t) + others[:OTHER_LCS_SERIES]


def burned_before(games):
    """{game_id: champions picked in earlier games of the same series}."""
    burned, out = collections.defaultdict(set), {}
    for g in games:
        out[g.game_id] = sorted(burned[g.series_id])
        burned[g.series_id] |= {r["character_name"] for r in g.roster}
    return out


def softmax(scores):
    e = np.exp(scores - scores.max())
    return e / e.sum()


def open_roster(game, seq, k, team_id):
    """The team's roster entries whose champion was not yet picked before action k."""
    picked = {a["champ"] for a in seq[:k] if a["type"] == PICK}
    return [r for r in game.roster if r["team_id"] == team_id and r["character_name"] not in picked]


class Reasons:
    """The facts behind a runner, from what was known before the game (the app turns them into a 'why' line)."""

    def __init__(self, history, game):
        self.game, self.seq, self.champs = game, draft_sequence(game, history.index), history.champs
        self.players = {r["player_id"]: history.player(r["player_id"], game.t) for r in game.roster}
        self.pres, self.patch_games = history.meta(game.patch)["pres"], int(history.patch_games[game.patch])
        self.banned = {tm: banned_recently(history, tm, game.t) for tm in game.teams()}
        self.comfort_counts = {r["player_id"]: comfort_counts(history, r["player_id"])[0] for r in game.roster}

    def player(self, k, team_id, c):
        """The team's open player with the highest recency on champion c, if any of them played it."""
        roster = open_roster(self.game, self.seq, k, team_id)
        best = max(roster, key=lambda r: self.players[r["player_id"]].recent[c], default=None)
        if best is None:
            return None
        state = self.players[best["player_id"]]
        if state.counts[c] == 0:
            return None
        return {"name": best["player_name"].strip(), "games": int(state.counts[c]),
                "last_on": day_to_iso(self.game.t - state.last[c])[:10], "recent": round(float(state.recent[c]), 2)}

    def of_team(self, fact, team_id):
        """A fact naming a player of the team not acting carries that team's name."""
        return fact and {**fact, "team": self.game.team_name(team_id).strip()}

    def patch(self, c):
        if self.pres[c] == 0:
            return None
        return {"patch": self.game.patch, "share": round(float(self.pres[c]), 3), "games": self.patch_games}

    def banned_against(self, team_id, c):
        n = int(self.banned[team_id][c])
        return {"team": self.game.team_name(team_id).strip(), "n": n} if n else None

    def facts(self, row, c):
        """Picks: the acting team's player. Bans: the opponent's player, and bans against the opponent."""
        if row.kind == "p":
            found = {"player": self.player(row.k, row.team, c), "banned": self.banned_against(row.team, c)}
        else:
            found = {"opp_player": self.of_team(self.player(row.k, row.opp, c), row.opp),
                     "banned": self.banned_against(row.opp, c)}
        found["patch"] = self.patch(c)
        return {key: value for key, value in found.items() if value}

    def comfort(self, k, team_id, c, available):
        """The team's player, not yet picked before action k, for whom c is a comfort pick (2+ of their own last
        20 games), with how many of their comfort picks are still open; the one who played c most if several."""
        best = None
        for r in open_roster(self.game, self.seq, k, team_id):
            counts = self.comfort_counts[r["player_id"]]
            if counts[c] >= COMFORT_MIN and (best is None or counts[c] > best[1][c]):
                best = (r, counts)
        if best is None:
            return None
        r, counts = best
        named = np.array([bool(name) for name in self.champs])
        return {"name": r["player_name"].strip(), "open": int(((counts >= COMFORT_MIN) & available & named).sum())}


def forecast(row, scores, champs, reasons):
    """Top-5 with probabilities over the shortlist and the facts behind each, and the real champion's 1-based rank."""
    order = np.argsort(-scores, kind="stable")
    probs = softmax(scores)
    where = np.flatnonzero(row.shortlist[order] == row.target)
    rank = int(where[0]) + 1 if where.size else row.target_cheap_pos + 1
    top = [{"champion": champs[row.shortlist[i]], "p": round(float(probs[i]), 3),
            "why": reasons.facts(row, row.shortlist[i])} for i in order[:TOP]]
    return {"top5": top, "rank": rank}


def draft_sides(game, seq):
    """{team_id: side}. Blue always bans first, so the draft order decides; the roster's side label often
    disagrees with it in the GRID data and is only the fallback for games without a draft."""
    if not seq or seq[0]["team"] not in game.teams():
        return {tm: game.side(tm) for tm in game.teams()}
    return {tm: "blue" if tm == seq[0]["team"] else "red" for tm in game.teams()}


def pick_player(game, action):
    """The name of the player who played a picked champion, from the game's roster; None for bans or if unknown."""
    if action["type"] != PICK:
        return None
    return next((r["player_name"].strip() for r in game.roster
                 if r["team_id"] == action["team"] and r["character_name"] == action["champ"]), None)


def action_doc(k, action, sides, forecasts, game):
    return {"index": k, "type": "ban" if action["type"] == BAN else "pick",
            "team_id": action["team"], "side": sides.get(action["team"]), "champion": action["champ"],
            "player": pick_player(game, action), "forecast": forecasts.get((game.game_id, k))}


def game_doc(game, index, burned, forecasts):
    seq = draft_sequence(game, index)
    sides = draft_sides(game, seq)
    teams = {sides[tm]: {"id": tm, "name": game.team_name(tm)} for tm in game.teams()}
    return {"game_id": game.game_id, "number": game.number, "started_at": day_to_iso(game.t), "patch": game.patch,
            "blue": teams.get("blue"), "red": teams.get("red"), "burned_before": burned[game.game_id],
            "actions": [action_doc(k, a, sides, forecasts, game) for k, a in enumerate(seq)]}


def series_doc(series_id, games, index, burned, forecasts, cloud9):
    first = games[0]
    return {"series_id": series_id, "event": first.event, "cloud9": bool(set(first.teams()) & cloud9),
            "teams": [{"id": tm, "name": first.team_name(tm)} for tm in first.teams()],
            "games": [game_doc(g, index, burned, forecasts) for g in games]}


def ban_suggestion(model, state, reasons, index, scorer):
    """The scorer's 3 suggested bans, each with the facts behind it (its rank in the suggestion, the opponent's
    comfort pick it is, if any) and whether the opponent really picked it later. Every player named is the
    opponent's, so each fact naming one carries the opponent's name."""
    rival, suggested = suggest(model, state, reasons.seq, scorer)
    picked = later_picks(reasons.seq, state.k, state.opp, index)
    out = []
    for rank, c in enumerate(suggested, 1):
        facts = {**reasons.facts(rival, c), "rank": rank}
        if "player" in facts:
            facts["player"] = reasons.of_team(facts["player"], state.opp)
        comfort = reasons.comfort(state.k, state.opp, c, state.available)
        if comfort:
            facts["comfort"] = reasons.of_team(comfort, state.opp)
        out.append({"champion": reasons.champs[c], "why": facts, "picked_later": bool(picked[c])})
    return out


def game_forecasts(model, history, game, cloud9, scorer):
    """Forecasts for every action of a game; Cloud9 Kia's ban turns also carry the ban suggestion."""
    states = list(action_states(history, game))
    rows = [make_row(state) for state in states]
    if not rows:
        return {}
    reasons = Reasons(history, game)
    out = {(r.game_id, r.k): forecast(r, s, history.champs, reasons) for r, s in zip(rows, predict(model, rows))}
    for state in states:
        if state.kind == "b" and state.team in cloud9:
            out[(game.game_id, state.k)]["ban_suggestion"] = ban_suggestion(model, state, reasons, history.index,
                                                                             scorer)
    return out


def series_forecasts(model, games, champs, ids, cloud9, scorer):
    """Forecasts for every action of the given series, each from the history before its game."""
    history, out = History(champs), {}
    for game in games:
        if game.series_id in ids:
            out.update(game_forecasts(model, history, game, cloud9, scorer))
        history.update(game)
    return out, history


def write_json(path, doc):
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(doc, separators=(",", ":")))


def write_series(games, champs, model, out_dir, scorer):
    cloud9 = team_ids(games, CLOUD9)
    ids = export_series_ids(games, cloud9)
    by_series = series_games(games)
    forecasts, history = series_forecasts(model, games, champs, set(ids), cloud9, scorer)
    burned = burned_before(games)
    for old in out_dir.glob("series/*.json"):
        old.unlink()
    docs = [series_doc(s, by_series[s], history.index, burned, forecasts, cloud9) for s in ids]
    for doc in docs:
        write_json(out_dir / "series" / f"{doc['series_id']}.json", doc)
    write_json(out_dir / "series_index.json", [index_entry(d) for d in docs])
    write_json(out_dir / "replay_totals.json", replay_totals(docs, cloud9))
    return history


def replay_totals(docs, cloud9):
    """Over every Cloud9 Kia game the replay has: opponent actions forecast, and how many landed in the top 5."""
    games = [g for d in docs if d["cloud9"] for g in d["games"]]
    counted = [a for g in games for a in g["actions"] if a["forecast"] and a["team_id"] not in cloud9]
    called = sum(a["forecast"]["rank"] <= TOP for a in counted)
    return {"games": len(games), "actions": len(counted), "called": called,
            "pct": round(100 * called / len(counted), 1) if counted else None,
            "first": games[0]["started_at"] if games else None, "last": games[-1]["started_at"] if games else None}


def snapshot_ids(teams):
    """The series Plan can load: each team's latest real series."""
    return {t["latest_series"]["series_id"] for t in teams["teams"] if t["latest_series"]}


def index_entry(doc):
    return {"series_id": doc["series_id"], "event": doc["event"], "cloud9": doc["cloud9"],
            "teams": [t["name"] for t in doc["teams"]], "started_at": doc["games"][0]["started_at"],
            "games": len(doc["games"])}


def vectors(values):
    return {k: v.tolist() for k, v in values.items()}


def players_doc(players):
    return [{"counts": p.counts.tolist(), "recent": p.recent.tolist(), "last": p.last.tolist()} for p in players]


def state_doc(state):
    """Everything js/model.js needs to score one action state (the similarity matrix comes from model.json)."""
    return {"k": state.k, "is_ban": state.kind == "b", "game": state.game.number, "n_burned": state.n_burned,
            "unavailable": np.flatnonzero(~state.available).tolist(),
            "own": players_doc(state.own), "opp": players_doc(state.opp_players),
            "meta": vectors({k: state.meta[k] for k in ("pick", "pres", "ban", "recent")}),
            "team_own": vectors(state.team_own), "team_opp": vectors(state.team_opp)}


def parity_doc(states, model, sim):
    """States with Python's top-5, all scored with the exported (rounded) similarity matrix."""
    states = [dataclasses.replace(s, sim=sim) for s in states]
    return {"states": [{"state": state_doc(s), "top5": ranked(model, s, TOP)} for s in states]}


def first_states(games, champs, start, n=PARITY_STATES):
    """n action states of games starting at or after start, with history built online: the first state at each
    of the 20 action positions, filled up with the earliest other states."""
    _, history = build_rows(games, champs, np.inf, start)
    states = []
    for game in (g for g in games if g.t >= start):
        states.extend(action_states(history, game))
        history.update(game)
        if len(states) >= n and len({s.k for s in states}) == ACTIONS:
            break
    first = {}
    for i, state in enumerate(states):
        first.setdefault(state.k, i)
    chosen = set(first.values())
    rest = [i for i in range(len(states)) if i not in chosen]
    chosen.update(rest[:max(0, n - len(chosen))])
    return [states[i] for i in sorted(chosen)]


def main(out_dir=WEB_DATA):
    games, champs = load_all()
    model = lgb.Booster(model_file=str(MODEL_PATH))
    scorer = json.loads(SETTINGS_PATH.read_text())["ban_selection"]["chosen"]
    history = write_series(games, champs, model, out_dir, scorer)
    doc = model_doc(model, champs, history.similarity())
    write_json(out_dir / "model.json", doc)
    teams = teams_doc(games, history)
    write_json(out_dir / "teams.json", teams)
    write_snapshots(games, champs, snapshot_ids(teams), out_dir)
    shutil.copyfile(ROOT_NUMBERS, out_dir / "numbers.json")
    states = first_states(games, champs, TEST_START)
    write_json(PARITY_PATH, parity_doc(states, model, np.array(doc["similarity"])))


if __name__ == "__main__":
    main()
