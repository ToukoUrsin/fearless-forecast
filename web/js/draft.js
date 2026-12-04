// The standard draft order (who bans or picks at each of the 20 actions) and which player each pick most likely
// belongs to (the same rule as ff/roles.py guess_owner). No DOM, so node can test it.

const B = "blue";
const R = "red";
export const ORDER = [
  [B, "ban"], [R, "ban"], [B, "ban"], [R, "ban"], [B, "ban"], [R, "ban"],
  [B, "pick"], [R, "pick"], [R, "pick"], [B, "pick"], [B, "pick"], [R, "pick"],
  [R, "ban"], [B, "ban"], [R, "ban"], [B, "ban"],
  [R, "pick"], [B, "pick"], [B, "pick"], [R, "pick"],
].map(([side, type], index) => ({ index, side, type }));

export const NO_ROLE = -1;

export function otherSide(side) {
  return side === B ? R : B;
}

function bestBy(players, better) {
  return players.reduce((best, p) => (better(p, best) ? p : best));
}

// How close a player's pool is to champion c: their games' share on each champion times its similarity to c.
function poolAffinity(player, c, sim) {
  const total = player.counts.reduce((a, b) => a + b, 0);
  return total ? player.counts.reduce((acc, n, j) => acc + n * sim[c][j], 0) / total : 0;
}

// The player a pick belongs to, among the open players (not in taken). The open players in the champion's role
// (roles: per champion, from the rosters; player.role), if any, else every open player; among them the one with the
// highest recency-weighted score on it (then most games); if none of them played it, the one whose pool is most
// similar to it (sim: the champion-similarity matrix); with no signal at all, the first. Null only when nobody is open.
export function owner(players, taken, c, sim, roles = []) {
  const open = players.filter((p) => !taken.has(p));
  if (!open.length) return null;
  const role = roles[c] ?? NO_ROLE;
  const inRole = role === NO_ROLE ? [] : open.filter((p) => p.role === role);
  const pool = inRole.length ? inRole : open;
  const played = pool.filter((p) => p.counts[c] > 0);
  if (played.length) {
    return bestBy(played, (p, best) => p.recent[c] > best.recent[c] || (p.recent[c] === best.recent[c] && p.counts[c] > best.counts[c]));
  }
  return sim ? bestBy(pool, (p, best) => poolAffinity(p, c, sim) > poolAffinity(best, c, sim)) : pool[0];
}

// {player: champion index} for the picks of one team so far. draft: champion indices in order; side: the team's side;
// fixed: {action index: player id} set by the coach, which wins while that player is still open.
export function locks(players, draft, side, sim, roles = [], fixed = new Map()) {
  const out = new Map();
  draft.forEach((c, k) => {
    if (ORDER[k].side !== side || ORDER[k].type !== "pick" || c === undefined) return;
    const chosen = fixed.has(k) ? players.find((p) => p.id === fixed.get(k) && !out.has(p)) : null;
    const p = chosen || owner(players, out, c, sim, roles);
    if (p) out.set(p, c);
  });
  return out;
}
