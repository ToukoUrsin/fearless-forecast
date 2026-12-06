"""Series forecast: before game 1 of a Fearless series, play the rest of the series many times with a policy drafting
for both teams (the measured model, or the simple usual_plus_meta ranking), and count per game and team how often
each champion was picked and how often it was already burned.

Everything that does not change inside a series is read once from the history before game 1: player pools, team
habits, patch meta, champion similarity and roles. All simulations of a series advance together, one draft action
at a time, so the model scores every simulation's shortlist in one call."""
import multiprocessing
import os
import types
import zlib
from dataclasses import dataclass

import lightgbm as lgb
import numpy as np

from ff.features import (COL, SHORTLIST, UNAVAILABLE, ActionState, baseline_scores, cheap_score, draft_sequence,
                         draft_sides, feature_matrix)
from ff.metrics import SEED
from ff.roles import NO_ROLE, guess_owner

MAX_GAMES = 5
BLUE, RED = 0, 1
ORDER = ((("b", BLUE), ("b", RED)) * 3 + tuple(("p", s) for s in (BLUE, RED, RED, BLUE, BLUE, RED))
         + (("b", RED), ("b", BLUE)) * 2 + tuple(("p", s) for s in (RED, BLUE, BLUE, RED)))
USUAL = "usual_plus_meta"
MASK_BASE = 1 << 10
SIDE_RULE = ("game 1 on the sides really drafted in game 1, then the sides alternate (the real side choice is not "
             "known before the series)")
_worker = {}


@dataclass
class Setup:
    """What a series' simulations need, fixed for the whole series. teams[0] drafted blue in game 1; players: per
    team, [(player_id, role, PlayerState)] from game 1's roster in roster order."""
    series_id: str
    teams: tuple
    players: tuple
    team_state: tuple
    meta: dict
    sim: np.ndarray
    champion_roles: np.ndarray


@dataclass
class SeriesForecast:
    """picked[g, i]: share of simulations in which teams[i] picked each champion in game g + 1 (sums to 5).
    burned[g]: share in which each champion was already burned before game g + 1 (the same for both teams)."""
    series_id: str
    teams: tuple
    picked: np.ndarray
    burned: np.ndarray


@dataclass
class Turn:
    team: int
    kind: str
    k: int
    game: int
    n_burned: np.ndarray


def prepare(history, series):
    """The Setup of a series from the history before its game 1 (nothing from the series but game 1's rosters, side
    and start)."""
    first = series[0]
    sides = draft_sides(first, draft_sequence(first, history.index))
    teams = tuple(sorted(first.teams(), key=lambda tm: sides[tm] != "blue"))
    player_roles, champion_roles = history.roles()
    players = tuple([(p, player_roles.get(p, NO_ROLE), history.player(p, first.t))
                     for p in (r["player_id"] for r in first.roster if r["team_id"] == tm)] for tm in teams)
    meta = {**history.meta(first.patch), "recent": history.recent_presence(first.t)}
    return Setup(first.series_id, teams, players, tuple(history.team(tm, first.t) for tm in teams), meta,
                 history.similarity(), champion_roles)


class Board:
    """Feature matrices of one series keyed by (acting team, its open players, the other team's open players), the
    open players as bit masks over the roster; built on first use and shared by every simulation."""

    def __init__(self, setup):
        self.setup = setup
        self.n = len(setup.sim)
        self.full = tuple((1 << len(p)) - 1 for p in setup.players)
        self._features, self._owners = {}, {}

    def open_players(self, team, mask):
        return [p for i, p in enumerate(self.setup.players[team]) if mask >> i & 1]

    def features(self, team, own, opp):
        """(feature_matrix for that board with slot, isban, game and nburn at 0, the cheap score)."""
        key = (team, own, opp)
        if key not in self._features:
            s = self.setup
            state = ActionState(types.SimpleNamespace(number=0), 0, "p", s.teams[team], s.teams[1 - team], -1, None,
                                [p[2] for p in self.open_players(team, own)],
                                [p[2] for p in self.open_players(1 - team, opp)],
                                s.meta, s.team_state[team], s.team_state[1 - team], 0, s.sim)
            F = feature_matrix(state)
            self._features[key] = F, cheap_score(F, np.ones(self.n, bool))
        return self._features[key]

    def usual(self, team, kind, own, opp):
        return baseline_scores(self.features(team, own, opp)[0], kind, self.setup.meta["recent"])[USUAL]

    def owner(self, team, c, mask):
        """Roster index of the open player a pick of c goes to by the app's live rule (ff/roles.py), -1 if none."""
        key = (team, c, mask)
        if key not in self._owners:
            player = guess_owner(self.open_players(team, mask), c, self.setup.champion_roles, self.setup.sim)
            ids = [p[0] for p in self.setup.players[team]]
            self._owners[key] = ids.index(player) if player is not None else -1
        return self._owners[key]


class ModelPolicy:
    """Probabilities softmax(model score / temperature) over each simulation's shortlist, built as the forecast
    builds it (make_row); 0 for every other champion."""

    def __init__(self, model, temperature):
        self.model, self.temperature = model, temperature

    def __call__(self, board, turn, groups, inverse, available):
        F = np.stack([board.features(turn.team, *g)[0] for g in groups])
        cheap = np.stack([board.features(turn.team, *g)[1] for g in groups])[inverse]
        order = np.argsort(-np.where(available, cheap, UNAVAILABLE), axis=1, kind="stable")[:, :SHORTLIST]
        valid = np.take_along_axis(available, order, 1)
        X = F[inverse[:, None], order].astype(np.float32)
        X[..., COL["slot"]] = turn.k
        X[..., COL["isban"]] = turn.kind == "b"
        X[..., COL["game"]] = turn.game
        X[..., COL["nburn"]] = turn.n_burned[:, None]
        scores = self.model.predict(X.reshape(-1, X.shape[-1]), num_threads=1).reshape(order.shape)
        z = np.where(valid, scores / self.temperature, -np.inf)
        p = np.exp(z - z.max(1, keepdims=True))
        out = np.zeros(available.shape)
        np.put_along_axis(out, order, p / p.sum(1, keepdims=True), 1)
        return out


def usual_policy(board, turn, groups, inverse, available):
    """Probabilities proportional to the usual_plus_meta simple ranking over the available champions (uniform when
    it is 0 for all of them)."""
    scores = np.stack([board.usual(turn.team, turn.kind, *g) for g in groups])[inverse]
    v = np.where(available, np.maximum(scores, 0.0), 0.0)
    total = v.sum(1, keepdims=True)
    return np.where(total > 0, v / np.maximum(total, 1e-12), available / available.sum(1, keepdims=True))


def sample(probs, rng):
    """One column per row, drawn with the row's probabilities."""
    cum = probs.cumsum(1)
    u = rng.random(len(probs)) * cum[:, -1]
    return np.minimum((cum <= u[:, None]).sum(1), probs.shape[1] - 1)


def assign(board, team, champs, masks):
    """Each simulation's open-player mask after its pick of champs[i] goes to a player."""
    owners = np.array([board.owner(team, int(c), int(m)) for c, m in zip(champs, masks)])
    return np.where(owners >= 0, masks & ~np.left_shift(1, np.maximum(owners, 0)), masks)


def play_game(board, policy, g, burned, rng):
    """Game g (0-based) once per row of burned (champions picked in earlier simulated games); returns each team's
    picks as (simulations, champions) masks."""
    rows = np.arange(len(burned))
    used, n_burned = burned.copy(), burned.sum(1)
    masks = [np.full(len(burned), f) for f in board.full]
    picks = [np.zeros_like(burned), np.zeros_like(burned)]
    blue = g % 2
    for k, (kind, side) in enumerate(ORDER):
        team = blue if side == BLUE else 1 - blue
        keys, inverse = np.unique(masks[team] * MASK_BASE + masks[1 - team], return_inverse=True)
        groups = [(int(key) // MASK_BASE, int(key) % MASK_BASE) for key in keys]
        c = sample(policy(board, Turn(team, kind, k, g + 1, n_burned), groups, inverse.reshape(-1), ~used), rng)
        used[rows, c] = True
        if kind == "p":
            picks[team][rows, c] = True
            masks[team] = assign(board, team, c, masks[team])
    return picks


def run(setup, policy, n_sims, rng, games=MAX_GAMES):
    """The first `games` games of a series n_sims times; sides as SIDE_RULE says. Fearless: a champion picked in an
    earlier simulated game is unavailable to both teams. Game g's numbers do not depend on how many games follow."""
    board = Board(setup)
    burned = np.zeros((n_sims, board.n), bool)
    picked, burned_share = np.zeros((games, 2, board.n)), np.zeros((games, board.n))
    for g in range(games):
        burned_share[g] = burned.mean(0)
        picks = play_game(board, policy, g, burned, rng)
        picked[g] = [p.mean(0) for p in picks]
        burned |= picks[0] | picks[1]
    return SeriesForecast(setup.series_id, setup.teams, picked, burned_share)


def simulate(history, series, model, n_sims, temperature, rng, games=MAX_GAMES):
    """Forecast a series before its game 1 with the model drafting for both teams. history: everything known before
    game 1 (as build_rows has it there); the teams and their 5 players come from game 1's rosters and play every
    simulated game; game 1 is drafted on the real game 1 sides, then the sides alternate (the real side choice is not
    known before the series). Each action samples an available champion with probability softmax(score /
    temperature) over the forecast's shortlist; picks go to players by the app's live rule (ff/roles.py)."""
    return run(prepare(history, series), ModelPolicy(model, temperature), n_sims, rng, games)


def series_rng(series_id, seed=SEED):
    """A random generator per series, the same whichever process runs it."""
    return np.random.default_rng([seed, zlib.crc32(series_id.encode())])


def _load_model(model_string):
    _worker["model"] = lgb.Booster(model_str=model_string) if model_string else None


def _run_job(job):
    setup, games, n_sims, temperature = job
    policy = usual_policy if temperature is None else ModelPolicy(_worker["model"], temperature)
    return run(setup, policy, n_sims, series_rng(setup.series_id), games)


def simulate_many(jobs, model_string, n_sims, temperature, workers=None):
    """run() for each (setup, games) job in worker processes, in job order. temperature None: the usual_plus_meta
    policy (no model needed)."""
    context = multiprocessing.get_context("spawn")
    with context.Pool(workers or os.cpu_count(), _load_model, (model_string,)) as pool:
        return pool.map(_run_job, [(setup, games, n_sims, temperature) for setup, games in jobs], chunksize=1)
