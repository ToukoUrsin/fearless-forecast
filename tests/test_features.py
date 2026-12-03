import copy

import numpy as np
import pytest

from ff.features import COL, FEATURES, History, action_states, build_rows, decay, feature_matrix


def history_after(games, champs):
    history = History(champs)
    for g in games:
        history.update(g)
    return history


def picks_of(game):
    return {r["character_name"] for r in game.roster}


def same_rows(a, b):
    assert [(r.game_id, r.k) for r in a] == [(r.game_id, r.k) for r in b]
    for x, y in zip(a, b):
        np.testing.assert_array_equal(x.shortlist, y.shortlist)
        np.testing.assert_array_equal(x.X, y.X)
        assert x.baselines == y.baselines and x.target == y.target


def test_decay_halves_every_half_life():
    np.testing.assert_allclose(decay([(0.0, 1), (45.0, 1)], 45.0, 45.0, 3), [0, 1.5, 0])
    np.testing.assert_array_equal(decay([], 10.0, 45.0, 2), [0, 0])


def test_fearless_burns_picks_of_earlier_games_only(mini_games, mini_champs):
    game1, game2 = mini_games[0], mini_games[1]
    history = history_after([game1], mini_champs)
    assert history.burned["s1"] == picks_of(game1)
    first = next(action_states(history, game2))
    unavailable = {mini_champs[i] for i in np.flatnonzero(~first.available)}
    assert unavailable == picks_of(game1)
    assert first.n_burned == 10
    assert first.available[history.index["Karma"]]


def test_burn_set_resets_for_a_new_series(mini_games, mini_champs):
    history = history_after(mini_games[:2], mini_champs)
    assert history.burned["s1"] == picks_of(mini_games[0]) | picks_of(mini_games[1])
    first = next(action_states(history, mini_games[2]))
    assert first.available.all() and first.n_burned == 0


def test_action_on_a_burned_champion_is_not_forecast(mini_games, mini_champs):
    game2 = copy.deepcopy(mini_games[1])
    game2.actions[0]["champ"] = "Ahri"
    history = history_after(mini_games[:1], mini_champs)
    assert [s.k for s in action_states(history, game2)] == list(range(1, 20))


def test_within_game_burns_and_open_players(mini_games, mini_champs):
    states = list(action_states(History(mini_champs), mini_games[0]))
    assert len(states) == 20
    by_k = {s.k: s for s in states}
    ahri = mini_champs.index("Ahri")
    assert by_k[6].team == "T1" and by_k[6].target == ahri and by_k[6].available[ahri]
    assert not by_k[7].available[ahri]
    assert len(by_k[6].own) == 5 and len(by_k[9].own) == 4
    assert len(by_k[7].opp_players) == 4
    assert feature_matrix(by_k[9])[0, COL["n_open"]] == 4


def test_player_and_team_features_use_earlier_games(mini_games, mini_champs):
    history = history_after(mini_games[:2], mini_champs)
    first = next(action_states(history, mini_games[2]))
    F = feature_matrix(first)
    ahri, karma = mini_champs.index("Ahri"), mini_champs.index("Karma")
    assert F.shape == (len(mini_champs), len(FEATURES))
    assert F[ahri, COL["own_rw"]] == pytest.approx(0.5 ** (3 / 45))
    assert F[ahri, COL["own_last"]] == pytest.approx(3)
    assert F[karma, COL["team_bans"]] == pytest.approx(0.5 ** (3 / 30) + 0.5 ** (2.95 / 30))
    assert F[karma, COL["banned_vs_opp"]] == pytest.approx(F[karma, COL["team_bans"]])
    assert F[ahri, COL["patch_pick"]] == pytest.approx(0.5)


def test_features_ignore_later_games(mini_games, mini_champs):
    full, _ = build_rows(mini_games, mini_champs)
    early, _ = build_rows(mini_games[:3], mini_champs)
    same_rows([r for r in full if r.series_id in ("s1", "s2")], early)


def test_features_ignore_later_actions_of_the_same_game(mini_games, mini_champs):
    changed = copy.deepcopy(mini_games)
    changed[2].actions[19]["champ"] = "Karma"
    rows, _ = build_rows(mini_games, mini_champs)
    changed_rows, _ = build_rows(changed, mini_champs)
    same_rows([r for r in rows if r.game_id == "s2-1" and r.k < 19],
              [r for r in changed_rows if r.game_id == "s2-1" and r.k < 19])


def test_build_rows_respects_the_time_window(mini_games, mini_champs):
    rows, history = build_rows(mini_games, mini_champs, start=mini_games[2].t, end=mini_games[3].t)
    assert {r.game_id for r in rows} == {"s2-1"}
    assert sum(history.patch_games.values()) == 3
