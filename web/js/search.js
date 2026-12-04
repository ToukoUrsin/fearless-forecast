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

// What Enter means: the first match as listed (the exact name or alias when one matches), or null when none does.
export function resolve(query, champions) {
  return searchHits(query, champions)[0] || null;
}

// The inline line under a search box whose query matches no champion at all; "" otherwise.
export function unknownNote(query, champions) {
  const typed = query.trim();
  return typed && !searchHits(typed, champions).length ? `No champion called ${typed}` : "";
}

// Enter in the scratch box only ever adds the first match: {add: name} to scratch it, {already: name} if it is
// scratched, {unknown: note} when no champion matches, {} when the box is empty.
export function burnEnter(query, champions, scratched) {
  const name = resolve(query, champions);
  if (!name) {
    const note = unknownNote(query, champions);
    return note ? { unknown: note } : {};
  }
  return scratched.has(name) ? { already: name } : { add: name };
}

// Enter in the draft box: {enter: name} for the first match; otherwise {note} saying why not: no champion matches,
// or the first match is taken (reason(name): why it cannot be entered, "" if it can); {} when the box is empty.
export function draftEnter(query, champions, reason) {
  const name = resolve(query, champions);
  if (!name) {
    const unknown = unknownNote(query, champions);
    return unknown ? { note: unknown } : {};
  }
  if (!reason(name)) return { enter: name };
  const hint = exact(name, squash(query)) ? "pick another" : "type more of the name or pick another";
  return { note: `${name} is ${reason(name)}: ${hint}.` };
}

// The typeahead label of a champion that cannot be entered (reason as in draftEnter): "scratched" for one burned in
// an earlier game, "on the board" for one banned or picked in this game, "" for an open one.
export function takenLabel(reason) {
  if (!reason) return "";
  return reason === "scratched" ? "scratched" : "on the board";
}

// What a search box keeps after a valid entry: "" when its query matches no champion (its "No champion called"
// line goes with it), else the query as typed.
export function keepQuery(query, champions) {
  return unknownNote(query, champions) ? "" : query;
}

// A name as typed (any case, spaces or punctuation, an alias) to the champion's own spelling, or null.
export function canonical(name, champions) {
  const q = squash(name);
  return q ? champions.find((c) => exact(c, q)) || null : null;
}
