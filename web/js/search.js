// Champion search for Plan's two boxes (scratch and draft). No DOM, so node can test it.

export const squash = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, "");

// Riot's internal names (Data Dragon ids such as KSante, JarvanIV, Belveth) are the display names without spaces and
// punctuation, which squash already matches, except these three; then the short names players use that are not the
// start of a name already. Squashed alias -> display name.
export const ALIASES = {
  monkeyking: "Wukong", nunu: "Nunu & Willump", renata: "Renata Glasc",
  tf: "Twisted Fate", mf: "Miss Fortune", gp: "Gangplank", tk: "Tahm Kench", ww: "Warwick", j4: "Jarvan IV",
  asol: "Aurelion Sol", lb: "LeBlanc", mundo: "Dr. Mundo", yi: "Master Yi",
};

// Whether the squashed query q names the champion exactly: its name or one of its aliases.
function exact(name, q) {
  const flat = squash(name);
  return flat === q || (Object.hasOwn(ALIASES, q) && squash(ALIASES[q]) === flat);
}

// How well a name matches a squashed query: 0 exact (or an alias), 1 starts with it, 2 a later word starts with
// it, 3 contains it, -1 not at all.
function matchRank(name, q) {
  const flat = squash(name);
  if (exact(name, q)) return 0;
  if (flat.startsWith(q)) return 1;
  const words = [...name.matchAll(/[^A-Za-z0-9]+/g)].map((m) => squash(name.slice(m.index)));
  if (words.some((w) => w.startsWith(q))) return 2;
  return flat.includes(q) ? 3 : -1;
}

// Champions whose name contains the query (ignoring case, spaces and punctuation): the exact match, then names
// that start with it, then names with a later word that starts with it, then the rest; each group in list order.
export function searchHits(query, champions) {
  const q = squash(query);
  if (!q) return [];
  return champions.map((c) => [matchRank(c, q), c]).filter(([r]) => r >= 0)
    .sort((a, b) => a[0] - b[0]).map(([, c]) => c);
}

// What Enter means: the exact name (or alias) if one matches, else the only match, else nothing (the matches stay
// listed).
export function resolve(query, champions) {
  const hits = searchHits(query, champions);
  if (!hits.length) return null;
  if (exact(hits[0], squash(query)) || hits.length === 1) return hits[0];
  return null;
}

// The inline line under a search box whose query matches no champion at all; "" otherwise.
export function unknownNote(query, champions) {
  const typed = query.trim();
  return typed && !searchHits(typed, champions).length ? `No champion called ${typed}` : "";
}

// Enter in the scratch box only ever adds: {add: name} to scratch it, {already: name} if it is scratched,
// {unknown: note} when no champion matches, {} when several do (they stay listed).
export function burnEnter(query, champions, scratched) {
  const name = resolve(query, champions);
  if (!name) {
    const note = unknownNote(query, champions);
    return note ? { unknown: note } : {};
  }
  return scratched.has(name) ? { already: name } : { add: name };
}

// A name as typed (any case, spaces or punctuation, an alias) to the champion's own spelling, or null.
export function canonical(name, champions) {
  const q = squash(name);
  return q ? champions.find((c) => exact(c, q)) || null : null;
}
