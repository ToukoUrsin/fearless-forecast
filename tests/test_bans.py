import numpy as np

from ff.bans import (ALL_PICKS, NEXT_PICK, SCORERS, SUGGEST, USUAL, BanTurn, ban_report, ban_turns, choose_scorer,
                     later_picks, pick_slots, rival_state, scorer_scores, share, top)
from ff.data import PICK
from ff.features import History, action_states, baseline_scores, draft_sequence, feature_matrix
from ff.metrics import top_set_hit


def game_states(games, champs, last):
    history = History(champs)
    for game in games[:last]:
        history.update(game)
    game = games[last]
    return history, game, list(action_states(history, game))


def test_rival_state_is_the_opponent_at_its_next_pick_with_the_same_board(mini_games, mini_champs):
    history, game, states = game_states(mini_games, mini_champs, 4)
    seq = draft_sequence(game, history.index)
    ban = states[0]
    rival = rival_state(ban, seq)
    assert rival.team == ban.opp and rival.opp == ban.team and rival.kind == "p"
    assert seq[rival.k]["team"] == ban.opp and seq[rival.k]["type"] == PICK and rival.k > ban.k
    assert np.array_equal(rival.available, ban.available)
    assert rival.own == ban.opp_players and rival.team_own is ban.team_opp


def test_pick_slots_are_the_teams_picks_still_to_come(mini_games, mini_champs):
    history, game, _ = game_states(mini_games, mini_champs, 0)
    seq = draft_sequence(game, history.index)
    red = seq[7]["team"]
    slots = pick_slots(seq, 0, red)
    assert len(slots) == 5 and all(seq[j]["team"] == red and seq[j]["type"] == PICK for j in slots)
    assert pick_slots(seq, slots[0], red) == slots[1:]
    assert pick_slots(seq, len(seq) - 1, red) == [len(seq) - 1]


def test_a_ban_turn_hits_when_the_opponent_later_picks_a_suggested_champion(mini_games, mini_champs, tiny_model):
    history, game, states = game_states(mini_games, mini_champs, 4)
    seq = draft_sequence(game, history.index)
    for scorer in SCORERS:
        turns = ban_turns(tiny_model, history, game, states, (scorer,))
        assert len(turns) == 10
        for state, turn in zip([s for s in states if s.kind == "b"], turns):
            picked = later_picks(seq, state.k, state.opp, history.index)
            assert len(turn.suggested) == SUGGEST and all(state.available[c] for c in turn.suggested)
            assert turn.model == turn.hits[scorer]
            assert turn.real_ban == float(state.target in turn.suggested)
            assert all(0 <= v <= 1 for v in [turn.model, *turn.simple.values()])
            if turn.model == 1.0:
                assert picked[turn.suggested].any()


def test_the_usual_scorer_is_the_simple_usual_plus_meta_list(mini_games, mini_champs, tiny_model):
    history, game, states = game_states(mini_games, mini_champs, 4)
    turns = ban_turns(tiny_model, history, game, states, (USUAL, NEXT_PICK))
    assert all(t.model == t.simple[USUAL] for t in turns)
    assert all(set(t.hits) == {USUAL, NEXT_PICK} for t in turns)


def test_mixed_scores_blend_the_forecast_and_the_simple_list(mini_games, mini_champs, tiny_model):
    history, game, states = game_states(mini_games, mini_champs, 4)
    seq = draft_sequence(game, history.index)
    ban = states[0]
    rival = rival_state(ban, seq)
    slots = pick_slots(seq, ban.k, ban.opp)
    scores, F = scorer_scores(tiny_model, rival, slots, SCORERS)
    usual = baseline_scores(F, "p", rival.meta["recent"])[USUAL]
    assert np.allclose(scores[USUAL], usual)
    assert abs(scores[ALL_PICKS].sum() - len(slots)) < 1e-6
    assert abs(scores[NEXT_PICK].sum() - 1) < 1e-6
    expected = 0.25 * share(scores[ALL_PICKS], rival.available) + 0.75 * share(usual, rival.available)
    assert np.allclose(scores["mix_0.25"], expected)
    assert abs(scores["mix_0.5"][rival.available].sum() - 1) < 1e-9
    assert np.array_equal(F, feature_matrix(rival))


def test_top_skips_unavailable_champions_and_breaks_ties_by_index():
    available = np.array([True, False, True, True, True])
    assert top(np.array([1.0, 9, 1, 2, 0]), available) == [3, 0, 2]
    assert top(np.zeros(5), np.array([False, False, True, False, False])) == [2]


def turn(game_id, hits):
    return BanTurn(game_id, "A", "B", [], 0.0, 0.0, {}, hits)


def test_choose_scorer_takes_the_best_validation_rate_and_prefers_the_simple_one_on_a_tie():
    base = {name: 0.0 for name in SCORERS}
    turns = [turn("g1", {**base, ALL_PICKS: 1.0}), turn("g2", {**base, ALL_PICKS: 1.0, USUAL: 1.0})]
    chosen = choose_scorer(turns)
    assert chosen["chosen"] == ALL_PICKS and chosen["n"] == 2 and chosen["games"] == 2
    assert chosen["rates"][ALL_PICKS] == 100.0 and chosen["rates"][USUAL] == 50.0
    tie = [turn("g1", {**base, NEXT_PICK: 1.0, USUAL: 1.0})]
    assert choose_scorer(tie)["chosen"] == USUAL
    assert choose_scorer([])["chosen"] == USUAL


def test_later_picks_are_only_the_opponents_picks_after_the_turn(mini_games, mini_champs):
    history, game, _ = game_states(mini_games, mini_champs, 0)
    seq = draft_sequence(game, history.index)
    red = seq[7]["team"]
    mask = later_picks(seq, 0, red, history.index)
    assert mask.sum() == 5
    assert {mini_champs[c] for c in np.flatnonzero(mask)} == {a["champ"] for a in seq if a["team"] == red
                                                              and a["type"] == PICK}
    assert later_picks(seq, 16, red, history.index).sum() == 1
    assert not later_picks(seq, len(seq) - 1, red, history.index).any()


def test_top_set_hit_splits_ties_fairly():
    mask, wanted = np.ones(4, bool), np.array([False, False, False, True])
    assert top_set_hit(np.array([3.0, 2, 1, 0]), mask, wanted, 3) == 0.0
    assert top_set_hit(np.array([3.0, 2, 1, 4]), mask, wanted, 3) == 1.0
    assert abs(top_set_hit(np.array([3.0, 1, 1, 1]), mask, wanted, 2) - 1 / 3) < 1e-12
    assert top_set_hit(np.zeros(4), mask & [True, True, True, False], wanted, 3) == 0.0


def test_ban_report_compares_with_the_best_simple_suggestion(mini_games, mini_champs, tiny_model):
    history, game, states = game_states(mini_games, mini_champs, 4)
    turns = ban_turns(tiny_model, history, game, states, (NEXT_PICK,))
    report = ban_report(turns)
    assert report["n"] == 10 and report["games"] == 1
    assert report["model"]["rate"] == round(100 * np.mean([t.model for t in turns]), 1)
    assert report["best_simple"]["rate"] == max(report["simple"].values())
    assert report["difference"]["points"] == round(report["model"]["rate"] - report["best_simple"]["rate"], 1)
    assert ban_report([]) == {"n": 0, "games": 0}
