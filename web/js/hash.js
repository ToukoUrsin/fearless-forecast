// Screen state in the URL hash: #plan?team=<id>&side=<blue|red>&vs=<team id>&series=<id>&burn=<names>
// &draft=<names in order>, #replay?series=<id>&game=<n>&step=<n> and #proof?slice=c9. Lists are comma separated,
// each name percent-encoded; vs is left out when the other side is Cloud9 Kia, series (the real series loaded, whose
// form as of its start the board uses) when none is. No DOM, so node can test it.

function decode(text) {
  try {
    return decodeURIComponent(text.replace(/\+/g, " "));
  } catch {
    return "";
  }
}

function list(raw) {
  return raw ? raw.split(",").map(decode).filter(Boolean) : [];
}

// "#name?a=1&b=x,y" -> {route: "name", raw: {a: "1", b: "x,y"}} (values still encoded).
export function parseHash(hash) {
  const text = hash.replace(/^#/, "");
  const at = text.indexOf("?");
  const route = at < 0 ? text : text.slice(0, at);
  const raw = {};
  for (const part of (at < 0 ? "" : text.slice(at + 1)).split("&")) {
    if (!part) continue;
    const eq = part.indexOf("=");
    raw[decode(eq < 0 ? part : part.slice(0, eq))] = eq < 0 ? "" : part.slice(eq + 1);
  }
  return { route, raw };
}

function query(pairs) {
  const parts = pairs.filter(([, value]) => value !== "" && value !== undefined && value !== null)
    .map(([key, value]) => `${key}=${value}`);
  return parts.length ? `?${parts.join("&")}` : "";
}

const encodeList = (names) => names.map(encodeURIComponent).join(",");

export function planFromHash(raw) {
  return {
    team: decode(raw.team || ""),
    side: raw.side === "red" ? "red" : "blue",
    vs: decode(raw.vs || ""),
    series: decode(raw.series || ""),
    burn: list(raw.burn),
    draft: list(raw.draft),
  };
}

export function planHash({ team, side, vs = "", series = "", burn, draft }) {
  return `#plan${query([["team", encodeURIComponent(team)], ["side", side], ["vs", encodeURIComponent(vs)],
    ["series", encodeURIComponent(series)], ["burn", encodeList(burn)], ["draft", encodeList(draft)]])}`;
}

function count(text, min) {
  const n = Number.parseInt(text, 10);
  return Number.isInteger(n) && n >= min ? n : null;
}

export function replayFromHash(raw) {
  return { series: decode(raw.series || ""), game: count(raw.game, 1), step: count(raw.step, 0) };
}

export function replayHash({ series, game, step = null }) {
  return `#replay${query([["series", encodeURIComponent(series)], ["game", game], ["step", step]])}`;
}

export const C9_SLICE = "c9";

export function proofFromHash(raw) {
  return { slice: raw.slice === C9_SLICE ? C9_SLICE : "" };
}

export function proofHash({ slice }) {
  return `#proof${query([["slice", slice]])}`;
}
