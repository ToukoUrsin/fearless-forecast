"""Top-k hit rates with ties, the evaluation slices from SPEC.md, and bootstrap intervals over games."""
import math

import numpy as np

KS = (1, 3, 5)
MISSING = 10**6
RESAMPLES = 1000
SEED = 2026

SLICES = {
    "all": lambda r: True,
    "picks": lambda r: r.kind == "p",
    "bans": lambda r: r.kind == "b",
    "all_g1": lambda r: r.game_number == 1,
    "all_g2": lambda r: r.game_number == 2,
    "all_g3+": lambda r: r.game_number >= 3,
    "picks_g3+": lambda r: r.kind == "p" and r.game_number >= 3,
    "bans_g3+": lambda r: r.kind == "b" and r.game_number >= 3,
}


def rank_counts(scores, target, mask):
    """(champions scored strictly higher than the target, other champions tied with it) among mask."""
    s = scores[target]
    return int(((scores > s) & mask).sum()), int(((scores == s) & mask).sum()) - 1


def shortlist_counts(scores, shortlist, target):
    """rank_counts for a model that only scores the shortlist; a target outside it is never a hit."""
    where = np.flatnonzero(shortlist == target)
    if where.size == 0:
        return MISSING, 0
    return rank_counts(scores, where[0], np.ones(len(scores), bool))


def hit_fraction(greater, ties, k):
    """Chance the target lands in the top k when ties are broken uniformly at random."""
    return min(1.0, max(0.0, (k - greater) / (ties + 1)))


def hit_rates(counts):
    """{top1, top3, top5} in percent (0.1) for a list of (greater, ties)."""
    if not counts:
        return {f"top{k}": None for k in KS}
    return {f"top{k}": round(100 * float(np.mean([hit_fraction(g, e, k) for g, e in counts])), 1) for k in KS}


def slice_rows(rows, name):
    keep = SLICES[name]
    return [i for i, r in enumerate(rows) if keep(r)]


def top_set_hit(scores, mask, wanted, k):
    """Chance that the top k of scores among mask (ties broken uniformly at random) holds a wanted champion."""
    s = np.where(mask, scores, -np.inf)
    size = min(k, int(mask.sum()))
    if size == 0:
        return 0.0
    cut = np.sort(s[mask])[::-1][size - 1]
    above, tied = mask & (s > cut), mask & (s == cut)
    if (above & wanted).any():
        return 1.0
    slots, m, hits = size - int(above.sum()), int(tied.sum()), int((tied & wanted).sum())
    return 1.0 - math.comb(m - hits, slots) / math.comb(m, slots)


def percent(values):
    """Mean of 0..1 values in percent (0.1), None for no values."""
    return round(100 * float(np.mean(values)), 1) if len(values) else None


def resample_rates(game_ids, columns, resamples=RESAMPLES, seed=SEED):
    """Each column's mean in percent over bootstrap resamples of whole games (the same resamples for every column).
    columns: per-action values (hits in 0..1, or differences of hits), aligned with game_ids."""
    games, inverse = np.unique(np.asarray(game_ids), return_inverse=True)
    counts = np.bincount(inverse, minlength=len(games))
    draws = np.random.default_rng(seed).integers(0, len(games), (resamples, len(games)))
    totals = counts[draws].sum(1)
    sums = [np.bincount(inverse, weights=np.asarray(c, float), minlength=len(games)) for c in columns]
    return [100 * s[draws].sum(1) / totals for s in sums]


def interval(samples):
    """The 95% percentile interval of resampled values, rounded to 0.1."""
    lo, hi = np.percentile(samples, [2.5, 97.5])
    return [round(float(lo), 1), round(float(hi), 1)]
