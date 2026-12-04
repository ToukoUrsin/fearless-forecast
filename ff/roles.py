"""Roles from the rosters, and the rule that gives each pick on the board to a player (web/js/draft.js owner() is
the same rule). The rosters name no role, so the roles are learned: in every team-game the five players fill the five
roles once each, a player keeps their role from game to game, and a champion is mostly played in one role."""
import itertools

import numpy as np

ROLES = 5
NO_ROLE = -1
PERMUTATIONS = np.array(list(itertools.permutations(range(ROLES))))
MAX_ROUNDS = 30
# A champion has a role when at least this share of its games was in it; chosen on the 2025 validation games only
# (true player found for 95.5% of picks, against 95.1% when every champion has its main role and 94.5% with no roles).
MAIN_SHARE = 0.6


def share(counts):
    return counts / np.maximum(counts.sum(1, keepdims=True), 1)


def best_orders(players, champs, player_counts, champ_counts):
    """For each team-game, the role of each of its five slots (the order that best fits the role shares of its
    players and champions so far), and whether anything about the team-game is known yet."""
    fit = share(player_counts)[players] + share(champ_counts)[champs]
    known = fit.sum((1, 2)) > 0
    scores = np.stack([fit[:, np.arange(ROLES), order].sum(1) for order in PERMUTATIONS], 1)
    return PERMUTATIONS[scores.argmax(1)], known


def infer_roles(lineups, n, main_share=MAIN_SHARE):
    """lineups: [(5 player ids, 5 champion indices)], one per team per game (games before the forecast only).
    Start from the most common lineup, whose players take roles 0-4 in roster order; then repeat until nothing
    changes: give each team-game the role order that best fits what is known, and count again. Returns
    ({player_id: role}, per-champion role array): the role each player played most, and the role each champion was
    played in most, NO_ROLE for a flex champion (less than main_share of its games in that role) or one never played
    in a team-game with a known role."""
    if not lineups:
        return {}, np.full(n, NO_ROLE)
    ids = sorted({p for team, _ in lineups for p in team})
    at = {p: i for i, p in enumerate(ids)}
    players = np.array([[at[p] for p in team] for team, _ in lineups])
    champs = np.array([list(c) for _, c in lineups])
    rows, counts = np.unique(players, axis=0, return_counts=True)
    first = rows[counts.argmax()]
    player_counts, champ_counts = np.zeros((len(ids), ROLES)), np.zeros((n, ROLES))
    player_counts[first, np.arange(ROLES)] = 1
    for _ in range(MAX_ROUNDS):
        orders, known = best_orders(players, champs, player_counts, champ_counts)
        new_players, new_champs = np.zeros_like(player_counts), np.zeros_like(champ_counts)
        np.add.at(new_players, (players[known], orders[known]), 1)
        np.add.at(new_champs, (champs[known], orders[known]), 1)
        done = np.array_equal(new_players, player_counts) and np.array_equal(new_champs, champ_counts)
        player_counts, champ_counts = new_players, new_champs
        if done:
            break
    player_roles = {p: int(player_counts[i].argmax()) for p, i in at.items() if player_counts[i].sum()}
    main = champ_counts.max(1) >= main_share * np.maximum(champ_counts.sum(1), 1)
    return player_roles, np.where(main & (champ_counts.sum(1) > 0), champ_counts.argmax(1), NO_ROLE)


def pool_affinity(counts, similar):
    """How close a pool is to a champion: its games' share on each champion times that champion's similarity to it
    (similar: the champion's row of the similarity matrix; summed in champion order, as the browser does)."""
    total = sum(counts)
    return sum(n * s for n, s in zip(counts, similar)) / total if total else 0


def guess_owner(players, c, champion_roles, sim):
    """The open player a pick of champion c goes to. players: [(player_id, role, PlayerState)] in roster order.
    The players in the champion's role, if any is open (else every open player); among them the one with the highest
    recency-weighted play count on c (then most games); if none of them played it, the one whose pool is most similar
    to it. Ties go to the first. None when nobody is open."""
    if not players:
        return None
    role = champion_roles[c]
    pool = [p for p in players if role != NO_ROLE and p[1] == role] or players
    played = [p for p in pool if p[2].counts[c] > 0]
    if played:
        return max(played, key=lambda p: (p[2].recent[c], p[2].counts[c]))[0]
    similar = list(sim[c])
    return max(pool, key=lambda p: pool_affinity(list(p[2].counts), similar))[0]


class LiveGuess:
    """The board's player assignment for one game, as the app makes it live: each pick goes to guess_owner's player
    (roles and pools from the history before the game). Counts how often that is the player who really played it."""

    def __init__(self, history, game):
        player_roles, self.champion_roles = history.roles()
        self.sim = history.similarity()
        self.seats = {r["player_id"]: (r["player_id"], player_roles.get(r["player_id"], NO_ROLE),
                                       history.player(r["player_id"], game.t)) for r in game.roster}
        self.real = {(r["team_id"], history.index[r["character_name"]]): r["player_id"] for r in game.roster}
        self.picks = self.right = 0

    def __call__(self, team_id, c, open_ids):
        player = guess_owner([self.seats[p] for p in open_ids], c, self.champion_roles, self.sim)
        if (team_id, c) in self.real:
            self.picks += 1
            self.right += player == self.real[(team_id, c)]
        return player
