// Champion search for Plan's two boxes (scratch and draft). No DOM, so node can test it.

const squash = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, "");

// Champions whose name contains the query (ignoring case, spaces and punctuation), an exact match first.
export function searchHits(query, champions) {
  const q = squash(query);
  if (!q) return [];
  const hits = champions.filter((c) => squash(c).includes(q));
  const exact = hits.find((c) => squash(c) === q);
  return exact ? [exact, ...hits.filter((c) => c !== exact)] : hits;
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
