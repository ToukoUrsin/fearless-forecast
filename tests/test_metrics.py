from types import SimpleNamespace

import numpy as np
import pytest

from ff.metrics import MISSING, SLICES, hit_fraction, hit_rates, rank_counts, shortlist_counts, slice_rows


def test_rank_counts_only_compares_available_champions():
    scores = np.array([0.9, 0.5, 0.7, 0.5, 0.1])
    available = np.array([False, True, True, True, True])
    assert rank_counts(scores, 1, available) == (1, 1)
    assert rank_counts(scores, 2, available) == (0, 0)


@pytest.mark.parametrize("greater, ties, k, expected", [
    (0, 0, 1, 1.0), (1, 0, 1, 0.0), (4, 0, 5, 1.0), (5, 0, 5, 0.0),
    (4, 1, 5, 0.5), (2, 2, 5, 1.0), (0, 99, 1, 0.01), (MISSING, 0, 5, 0.0),
])
def test_hit_fraction_breaks_ties_at_random(greater, ties, k, expected):
    assert hit_fraction(greater, ties, k) == pytest.approx(expected)


def test_all_tied_scores_are_not_a_free_hit():
    scores = np.zeros(100)
    assert hit_rates([rank_counts(scores, 7, np.ones(100, bool))]) == {"top1": 1.0, "top3": 3.0, "top5": 5.0}


def test_shortlist_counts_misses_targets_outside_the_shortlist():
    shortlist = np.array([4, 2, 9])
    assert shortlist_counts(np.array([0.1, 0.8, 0.3]), shortlist, 9) == (1, 0)
    assert shortlist_counts(np.array([0.1, 0.8, 0.3]), shortlist, 5) == (MISSING, 0)


def test_hit_rates_are_percentages_rounded_to_one_decimal():
    counts = [(0, 0), (2, 0), (4, 0), (MISSING, 0), (0, 2)]
    assert hit_rates(counts) == {"top1": 26.7, "top3": 60.0, "top5": 80.0}
    assert hit_rates([]) == {"top1": None, "top3": None, "top5": None}


def test_slices_match_spec():
    rows = [SimpleNamespace(kind=kind, game_number=n) for kind in "bp" for n in (1, 2, 3, 4)]
    sizes = {name: len(slice_rows(rows, name)) for name in SLICES}
    assert sizes == {"all": 8, "picks": 4, "bans": 4, "all_g1": 2, "all_g2": 2, "all_g3+": 4,
                     "picks_g3+": 2, "bans_g3+": 2}
