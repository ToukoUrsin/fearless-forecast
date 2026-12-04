"""Ban suggestion: on a ban turn, the champions the opponent would most likely pick next, and how often one of
them really was picked by the opponent later in that game (the model's top 3 against simple top 3s)."""
from dataclasses import dataclass

import numpy as np

from ff.data import PICK
from ff.features import (BASELINES, SHORTLIST, baseline_scores, draft_sequence, feature_matrix, next_pick_slot,
                         ranked_available, rival_pick_state)
from ff.metrics import interval, percent, resample_rates, top_set_hit

SUGGEST = 3


@dataclass
class BanTurn:
    game_id: str
    team: str
    opp: str
    suggested: list
    model: float
    real_ban: float
    simple: dict


def ranked(model, state, k, F=None):
    """The model's top-k champion indices for a state, exactly as the app ranks them."""
    F = feature_matrix(state) if F is None else F
    shortlist = ranked_available(F, state.available)[:SHORTLIST]
    scores = model.predict(F[shortlist].astype(np.float32))
    return [int(c) for c in shortlist[np.argsort(-scores, kind="stable")[:k]]]


def rival_state(state, seq):
    """The ban turn's board with the opponent about to pick: at its next pick in the game, else the next action."""
    slot = next_pick_slot(seq, state.k, state.opp)
    return rival_pick_state(state, min(state.k + 1, len(seq) - 1) if slot is None else slot)


def later_picks(seq, k, team, index):
    """Mask of the champions the team picked after action k."""
    wanted = np.zeros(len(index), bool)
    for a in seq[k + 1:]:
        if a["team"] == team and a["type"] == PICK:
            wanted[index[a["champ"]]] = True
    return wanted


def score_turn(model, state, seq, index):
    rival = rival_state(state, seq)
    F = feature_matrix(rival)
    suggested = ranked(model, rival, SUGGEST, F)
    wanted = later_picks(seq, state.k, state.opp, index)
    simple = {name: top_set_hit(scores, rival.available, wanted, SUGGEST)
              for name, scores in baseline_scores(F, "p", rival.meta["recent"]).items()}
    return BanTurn(state.game.game_id, state.team, state.opp, suggested, float(wanted[suggested].any()),
                   float(state.target in suggested), simple)


def ban_turns(model, history, game, states):
    """The suggestion scored on every ban turn among a game's action states."""
    seq = draft_sequence(game, history.index)
    return [score_turn(model, s, seq, history.index) for s in states if s.kind == "b"]


def rate(values, samples):
    return {"rate": percent(values), "ci95": interval(samples)}


def ban_report(turns):
    """Hit rates of the suggestion and the simple ones over ban turns, with 95% intervals over games."""
    if not turns:
        return {"n": 0, "games": 0}
    simple = {name: percent([t.simple[name] for t in turns]) for name in BASELINES}
    best = max(simple, key=simple.get)
    columns = {"model": [t.model for t in turns], "best_simple": [t.simple[best] for t in turns],
               "recent_presence": [t.simple["recent_presence"] for t in turns],
               "real_ban_in_top3": [t.real_ban for t in turns]}
    diff = np.subtract(columns["model"], columns["best_simple"])
    samples = resample_rates([t.game_id for t in turns], [*columns.values(), diff])
    report = {key: rate(values, s) for (key, values), s in zip(columns.items(), samples)}
    report["best_simple"]["baseline"] = best
    report["difference"] = {"points": round(report["model"]["rate"] - report["best_simple"]["rate"], 1),
                            "ci95": interval(samples[-1])}
    return {"n": len(turns), "games": len({t.game_id for t in turns}), **report, "simple": simple}
