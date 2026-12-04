// Champion search for Plan's two boxes (scratch and draft). No DOM, so node can test it.

export const squash = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, "");

// How well a name matches a squashed query: 0 exact, 1 starts with it, 2 a later word starts with it,
// 3 contains it, -1 not at all.
function matchRank(name, q) {
  const flat = squash(name);
  if (flat === q) return 0;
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

// What Enter means: the exact name if one matches, else the only match, else nothing (the matches stay listed).
export function resolve(query, champions) {
  const hits = searchHits(query, champions);
  if (!hits.length) return null;
  if (squash(hits[0]) === squash(query) || hits.length === 1) return hits[0];
  return null;
}

// Enter in the scratch box only ever adds: {add: name} to scratch it, {already: name} if it is scratched,
// {} when the query names no single champion.
export function burnEnter(query, champions, scratched) {
  const name = resolve(query, champions);
  if (!name) return {};
  return scratched.has(name) ? { already: name } : { add: name };
}

// A name as typed (any case, spaces or punctuation) to the champion's own spelling, or null.
export function canonical(name, champions) {
  const q = squash(name);
  return q ? champions.find((c) => squash(c) === q) || null : null;
}
