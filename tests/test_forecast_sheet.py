"""Task 27: the ban forecast against the coach's in-series ban sheet (ff/forecast_sheet.py)."""
import numpy as np

from ff.forecast_sheet import KS, LISTS, MIN_CASES, PROTOCOL, fill, report, resampled_sums, sheet_list, team_game_lists
from test_series_checks import three_games


def test_the_sheet_ranks_by_count_then_latest_game_then_name_and_drops_burned_champions():
    first, second, _ = three_games()
    # LYON banned Xerath, Zed, Karma, Braum, Rakan in game 1 and Xerath, Viktor, Talon, Braum, Rakan in game 2.
    assert sheet_list([first, second], "lyon", set()) == ["Braum", "Rakan", "Xerath", "Talon", "Viktor", "Karma", "Zed"]
    assert sheet_list([first, second], "lyon", {"Braum"})[:2] == ["Rakan", "Xerath"]
    # The sensitivity sheet (not pre-registered) puts Xerath's two phase-1 bans ahead of the phase-2 ties.
    assert sheet_list([first, second], "lyon", set(), phase1_first=True)[:3] == ["Xerath", "Braum", "Rakan"]
    assert sheet_list([], "lyon", set()) == []


def test_lists_fill_to_k_without_repeats_and_the_union_keeps_both_tops():
    assert fill(["Vi"], ["Vi", "Ahri", "Azir"], 3) == ["Vi", "Ahri", "Azir"]
    assert fill(["Vi", "Ahri", "Azir", "Jax"], ["Rell"], 3) == ["Vi", "Ahri", "Azir"]
    lists = team_game_lists(["Vi"], ["Jax", "Vi"], ["Ahri", "Vi", "Azir", "Rell"], 3)
    assert lists["sheet"] == ["Vi"]
    assert lists["sheet_padded"] == ["Vi", "Jax"]
    assert lists["sheet_then_forecast"] == ["Vi", "Ahri", "Azir"]
    assert lists["forecast"] == ["Ahri", "Vi", "Azir"]
    assert lists["union"] == ["Vi", "Ahri", "Azir"]
    assert lists["sheet_phase1_first"] == ["Vi"]
    assert set(lists) == set(LISTS)


def rows(n, forecast, sheet, actual=("Vi", "Ahri", "Azir")):
    return [{"series_id": f"s{i}", "game": 2 + i % 2, "actual": list(actual),
             "lists": {k: team_game_lists(sheet, [], forecast, k) for k in KS}} for i in range(n)]


def test_a_win_needs_both_intervals_above_zero_on_enough_team_games():
    better = ["Vi", "Ahri", "Jax", "Rell", "Nami"]
    worse = ["Vi", "Jax", "Rell", "Nami", "Taric"]
    out = report(rows(MIN_CASES, better, worse))
    five = out["by_k"]["5"]
    assert five["lists"]["forecast"]["recall"] == 66.7 and five["lists"]["sheet"]["recall"] == 33.3
    assert five["differences"]["forecast_vs_sheet"]["recall_points"] == 33.4  # the difference of the rounded rates
    assert five["forecast_wins"] is True and five["forecast_loses"] is False
    assert five["lists"]["sheet"]["coverage"] == {"full": MIN_CASES, "empty": 0, "mean_names": 5.0}
    assert report(rows(MIN_CASES - 1, better, worse))["by_k"]["5"]["forecast_wins"] is False
    lost = report(rows(MIN_CASES, worse, better))["by_k"]["5"]
    assert lost["forecast_wins"] is False and lost["forecast_loses"] is True
    assert report([])["by_k"] == {}


def test_series_bootstrap_uses_the_same_resamples_for_every_column():
    ids = ["a", "a", "b", "c"]
    ones, twos = resampled_sums(ids, [[1, 1, 1, 1], [2, 2, 2, 2]], resamples=50, seed=1)
    assert np.allclose(twos, 2 * ones)
    again = resampled_sums(ids, [[1, 1, 1, 1]], resamples=50, seed=1)[0]
    assert np.array_equal(ones, again)


def test_the_protocol_names_the_claim_rule_and_marks_the_sensitivity_as_added_later():
    assert "only if both recall differences" in PROTOCOL["claim"]
    assert PROTOCOL["sensitivity_sheet_phase1_first"].startswith("not pre-registered")
