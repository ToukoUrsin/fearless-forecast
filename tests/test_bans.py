import numpy as np

from ff.bans import SUGGEST, ban_report, ban_turns, later_picks, rival_state
from ff.data import PICK
from ff.features import History, action_states, draft_sequence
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


def test_a_ban_turn_hits_when_the_opponent_later_picks_a_suggested_champion(mini_games, mini_champs, tiny_model):
    history, game, states = game_states(mini_games, mini_champs, 4)
    seq = draft_sequence(game, history.index)
    turns = ban_turns(tiny_model, history, game, states)
    assert len(turns) == 10
    for state, turn in zip([s for s in states if s.kind == "b"], turns):
        picked = later_picks(seq, state.k, state.opp, history.index)
        assert len(turn.suggested) == SUGGEST and all(state.available[c] for c in turn.suggested)
        assert turn.model == float(picked[turn.suggested].any())
        assert turn.real_ban == float(state.target in turn.suggested)
        assert all(0 <= v <= 1 for v in turn.simple.values())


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
    turns = ban_turns(tiny_model, history, game, states)
    report = ban_report(turns)
    assert report["n"] == 10 and report["games"] == 1
    assert report["model"]["rate"] == round(100 * np.mean([t.model for t in turns]), 1)
    assert report["best_simple"]["rate"] == max(report["simple"].values())
    assert report["difference"]["points"] == round(report["model"]["rate"] - report["best_simple"]["rate"], 1)
    assert ban_report([]) == {"n": 0, "games": 0}
