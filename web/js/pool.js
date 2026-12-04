// A player's champion pool: comfort picks (2+ of their own last 20 games), the other champions they played, and
// which comfort picks are still open. No DOM, so node can test it.

export const COMFORT_MIN = 2;
const DRY_AT = 2;
const OTHERS_SHOWN = 10;

// player: {counts, last20, days_since} per champion index; champs: names by index (unnamed entries are skipped);
// closed(c): champion c is scratched, banned or picked; locked: the champion index the player locked in, if any.
export function deck(player, champs, closed, locked) {
  const named = (x) => Boolean(champs[x.c]);
  const comfort = player.last20.map((n, c) => ({ c, n })).filter((x) => x.n >= COMFORT_MIN && named(x))
    .sort((a, b) => b.n - a.n || champs[a.c].localeCompare(champs[b.c]));
  const others = player.counts.map((n, c) => ({ c, n })).filter((x) => x.n > 0 && player.last20[x.c] < COMFORT_MIN && named(x))
    .sort((a, b) => player.days_since[a.c] - player.days_since[b.c] || b.n - a.n).slice(0, OTHERS_SHOWN);
  const left = comfort.filter((x) => !closed(x.c)).length;
  return { comfort, others, left, closed, locked: locked === undefined ? null : champs[locked], dry: locked === undefined && left <= DRY_AT };
}

// The open player (not yet picked) for whom champion c is a comfort pick, the one who played it most if several,
// with how many of their comfort picks are still open; null if c is nobody's comfort pick.
export function comfortOf(players, c, closed) {
  let best = null;
  for (const p of players) if (p.last20[c] >= COMFORT_MIN && (!best || p.last20[c] > best.last20[c])) best = p;
  if (!best) return null;
  return { name: best.name, open: best.last20.filter((n, j) => n >= COMFORT_MIN && !closed(j)).length };
}
