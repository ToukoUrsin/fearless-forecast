// Champion search for Plan's two boxes (scratch and draft). No DOM, so node can test it.

export const squash = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, "");

// Riot's internal names (Data Dragon ids such as KSante, JarvanIV, Belveth) are the display names without spaces and
// punctuation, which squash already matches, except these three; then the short names players use, so Enter takes
// them at once even when several names start with them. Squashed alias -> display name.
export const ALIASES = {
  monkeyking: "Wukong", nunu: "Nunu & Willump", renata: "Renata Glasc",
  tf: "Twisted Fate", mf: "Miss Fortune", gp: "Gangplank", tk: "Tahm Kench", ww: "Warwick", j4: "Jarvan IV",
  asol: "Aurelion Sol", lb: "LeBlanc", mundo: "Dr. Mundo", yi: "Master Yi", ks: "K'Sante", kog: "Kog'Maw",
  rek: "Rek'Sai", xin: "Xin Zhao",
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

// Enter in the draft box: {enter: name} for the exact name (or alias) or the only match; otherwise {note} saying
// why not: no champion matches, or the champion Enter would mean (the first match) is taken (reason(name): why it
// cannot be entered, "" if it can); {} when several open champions match (they stay listed).
export function draftEnter(query, champions, reason) {
  const name = resolve(query, champions);
  if (name) return reason(name) ? { note: `${name} is ${reason(name)}: pick another.` } : { enter: name };
  const unknown = unknownNote(query, champions);
  if (unknown) return { note: unknown };
  const first = searchHits(query, champions)[0];
  return first && reason(first) ? { note: `${first} is ${reason(first)}: type more of the name or pick another.` } : {};
}

// A name as typed (any case, spaces or punctuation, an alias) to the champion's own spelling, or null.
export function canonical(name, champions) {
  const q = squash(name);
  return q ? champions.find((c) => exact(c, q)) || null : null;
}
