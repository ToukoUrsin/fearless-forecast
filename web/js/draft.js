// The standard draft order (who bans or picks at each of the 20 actions) and which player each pick most likely
// belongs to. No DOM, so node can test it.

const B = "blue";
const R = "red";
export const ORDER = [
  [B, "ban"], [R, "ban"], [B, "ban"], [R, "ban"], [B, "ban"], [R, "ban"],
  [B, "pick"], [R, "pick"], [R, "pick"], [B, "pick"], [B, "pick"], [R, "pick"],
  [R, "ban"], [B, "ban"], [R, "ban"], [B, "ban"],
  [R, "pick"], [B, "pick"], [B, "pick"], [R, "pick"],
].map(([side, type], index) => ({ index, side, type }));

export function otherSide(side) {
  return side === B ? R : B;
}

// The player a pick most likely belongs to: the open player who played it most recently, then most often.
export function owner(players, taken, c) {
  let best = null;
  for (const p of players) {
    if (taken.has(p) || !(p.counts[c] > 0)) continue;
    if (!best || p.recent[c] > best.recent[c] || (p.recent[c] === best.recent[c] && p.counts[c] > best.counts[c])) best = p;
  }
  return best;
}

// {player: champion index} for the picks of one team so far. draft: champion indices in order; side: the team's side.
export function locks(players, draft, side) {
  const out = new Map();
  draft.forEach((c, k) => {
    if (ORDER[k].side !== side || ORDER[k].type !== "pick") return;
    const p = owner(players, out, c);
    if (p) out.set(p, c);
  });
  return out;
}
