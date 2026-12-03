"""Top-k hit rates with ties, and the evaluation slices from SPEC.md."""
import numpy as np

KS = (1, 3, 5)
MISSING = 10**6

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
