"""Ban suggestion: on a ban turn of team T, rank the champions still available by what T would take away from the
opponent O. Several scorers compete (chosen on the 2025 validation games in ff/train.py); the chosen one is scored
on 2026 by how often one of its top 3 really was picked by O later in that game, against simple top 3s."""
from dataclasses import dataclass

import numpy as np

from ff.data import PICK
from ff.features import (BASELINES, COL, SHORTLIST, baseline_scores, draft_sequence, feature_matrix, ranked_available,
                         rival_pick_state)
from ff.metrics import interval, percent, resample_rates, top_set_hit

SUGGEST = 3
NEXT_PICK = "next_pick"
ALL_PICKS = "all_picks"
USUAL = "usual_plus_meta"
MIX_WEIGHTS = (0.25, 0.5, 0.75)
SCORERS = (NEXT_PICK, ALL_PICKS, *(f"mix_{w}" for w in MIX_WEIGHTS), USUAL)


@dataclass
class BanTurn:
    game_id: str
    team: str
    opp: str
    suggested: list
    model: float
    real_ban: float
    simple: dict
    hits: dict


def softmax(scores):
    e = np.exp(scores - scores.max())
    return e / e.sum()


def ranked(model, state, k, F=None):
    """The model's top-k champion indices for a state, exactly as the app ranks them."""
    F = feature_matrix(state) if F is None else F
    shortlist = ranked_available(F, state.available)[:SHORTLIST]
    scores = model.predict(F[shortlist].astype(np.float32))
    return [int(c) for c in shortlist[np.argsort(-scores, kind="stable")[:k]]]


def pick_slots(seq, k, team):
    """The team's pick slots after action k; the next action when it has none left."""
    slots = [j for j in range(k + 1, len(seq)) if seq[j]["team"] == team and seq[j]["type"] == PICK]
    return slots or [min(k + 1, len(seq) - 1)]


def rival_state(state, seq):
    """The ban turn's board with the opponent about to pick: at its next pick in the game, else the next action."""
    return rival_pick_state(state, pick_slots(seq, state.k, state.opp)[0])


def later_picks(seq, k, team, index):
    """Mask of the champions the team picked after action k."""
    wanted = np.zeros(len(index), bool)
    for a in seq[k + 1:]:
        if a["team"] == team and a["type"] == PICK:
            wanted[index[a["champ"]]] = True
    return wanted


def pick_forecast(model, F, available, slot):
    """The model's pick forecast at slot on this board: softmax over the shortlist, 0 for every other champion."""
    shortlist = ranked_available(F, available)[:SHORTLIST]
    X = F[shortlist].astype(np.float32)
    X[:, COL["slot"]] = slot
    out = np.zeros(len(F))
    out[shortlist] = softmax(model.predict(X))
    return out


def share(scores, available):
    """Scores over the available champions, scaled to sum 1."""
    v = np.where(available, scores, 0.0)
    return v / max(v.sum(), 1e-12)


def mix_weight(name):
    return float(name.removeprefix("mix_"))


def scorer_scores(model, rival, slots, names):
    """{name: score per champion} for the named scorers on the rival board (higher = ban sooner), and its features.
    next_pick: the forecast at O's next pick. all_picks: the forecasts summed over O's pick slots still to come, the
    board as it is now. mix_w: w * all_picks + (1 - w) * usual_plus_meta, both scaled to sum 1. usual_plus_meta: O's
    open players' usual picks blended with the 14-day meta."""
    F = feature_matrix(rival)
    usual = baseline_scores(F, "p", rival.meta["recent"])[USUAL]
    picks = None
    if set(names) - {NEXT_PICK, USUAL}:
        picks = sum(pick_forecast(model, F, rival.available, j) for j in slots)
    out = {}
    for name in names:
        if name == NEXT_PICK:
            out[name] = pick_forecast(model, F, rival.available, slots[0])
        elif name == USUAL:
            out[name] = usual
        elif name == ALL_PICKS:
            out[name] = picks
        else:
            w = mix_weight(name)
            out[name] = w * share(picks, rival.available) + (1 - w) * share(usual, rival.available)
    return out, F


def top(scores, available, k=SUGGEST):
    """The k available champions with the highest scores, ties by champion index."""
    order = np.argsort(-np.where(available, scores, -np.inf), kind="stable")
    return [int(c) for c in order[:k] if available[c]]


def suggest(model, state, seq, scorer):
    """The rival board of a ban turn and the scorer's suggested bans on it."""
    rival = rival_state(state, seq)
    scores, _ = scorer_scores(model, rival, pick_slots(seq, state.k, state.opp), (scorer,))
    return rival, top(scores[scorer], rival.available)


def score_turn(model, state, seq, index, names):
    """A ban turn scored for each named scorer; the first one's top 3 is the suggestion."""
    rival = rival_state(state, seq)
    scores, F = scorer_scores(model, rival, pick_slots(seq, state.k, state.opp), names)
    wanted = later_picks(seq, state.k, state.opp, index)
    hits = {name: top_set_hit(s, rival.available, wanted, SUGGEST) for name, s in scores.items()}
    suggested = top(scores[names[0]], rival.available)
    simple = {name: top_set_hit(s, rival.available, wanted, SUGGEST)
              for name, s in baseline_scores(F, "p", rival.meta["recent"]).items()}
    return BanTurn(state.game.game_id, state.team, state.opp, suggested, hits[names[0]],
                   float(state.target in suggested), simple, hits)


def ban_turns(model, history, game, states, names):
    """Every ban turn among a game's action states, scored for the named scorers."""
    seq = draft_sequence(game, history.index)
    return [score_turn(model, s, seq, history.index, names) for s in states if s.kind == "b"]


def choose_scorer(turns):
    """The scorer with the highest hit rate over the turns (a tie goes to the simple one, then to the earlier in
    SCORERS), with every scorer's rate in percent."""
    if not turns:
        return {"chosen": USUAL, "n": 0, "games": 0, "rates": {}}
    mean = {name: float(np.mean([t.hits[name] for t in turns])) for name in SCORERS}
    chosen = max(SCORERS, key=lambda name: (mean[name], name == USUAL))
    return {"chosen": chosen, "n": len(turns), "games": len({t.game_id for t in turns}),
            "rates": {name: round(100 * mean[name], 1) for name in SCORERS}}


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
