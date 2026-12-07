// Screen state in the URL hash: #plan?team=<id>&side=<blue|red>&vs=<team id>&series=<id>&game=<1-5>&burn=<names>
// &draft=<names in order>&who=<action>:<player id>,..., #replay?series=<id>&game=<n>&step=<n>, #proof?slice=c9 and
// #series?id=<series id>&team=<opp|c9>&step=<n> (step: where the on-load animation was paused; none when it ran out).
// Lists are comma separated, each name percent-encoded; vs is left out when the other side is Cloud9 Kia, series (the
// real series loaded, whose form as of game 3 the board uses) when none is, game when it is the one the board implies,
// who (picks the coach gave to another player: action index, 0-based, and player id) when there are none. No DOM, so
// node can test it.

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

export const GAMES = 5;

function count(text, min, max = Infinity) {
  const n = Number.parseInt(text, 10);
  return Number.isInteger(n) && n >= min && n <= max ? n : null;
}

// "7:p1,9:p2" -> [[7, "p1"], [9, "p2"]], skipping anything malformed.
function pairs(raw) {
  return list(raw).filter((x) => /^\d+:./.test(x))
    .map((x) => [count(x.slice(0, x.indexOf(":")), 0, 19), x.slice(x.indexOf(":") + 1)])
    .filter(([k]) => k !== null);
}

export function planFromHash(raw) {
  return {
    team: decode(raw.team || ""),
    side: raw.side === "red" ? "red" : "blue",
    vs: decode(raw.vs || ""),
    series: decode(raw.series || ""),
    game: count(raw.game, 1, GAMES),
    burn: list(raw.burn),
    draft: list(raw.draft),
    who: pairs(raw.who),
  };
}

export function planHash({ team, side, vs = "", series = "", game = null, burn, draft, who = [] }) {
  return `#plan${query([["team", encodeURIComponent(team)], ["side", side], ["vs", encodeURIComponent(vs)],
    ["series", encodeURIComponent(series)], ["game", game], ["burn", encodeList(burn)], ["draft", encodeList(draft)],
    ["who", encodeList(who.map(([k, id]) => `${k}:${id}`))]])}`;
}

export function replayFromHash(raw) {
  return { series: decode(raw.series || ""), game: count(raw.game, 1), step: count(raw.step, 0) };
}

export function replayHash({ series, game, step = null }) {
  return `#replay${query([["series", encodeURIComponent(series)], ["game", game], ["step", step]])}`;
}

export function seriesFromHash(raw) {
  return { id: decode(raw.id || ""), team: raw.team === "c9" ? "c9" : "opp", step: count(raw.step, 0) };
}

export function seriesHash({ id, team, step = null }) {
  return `#series${query([["id", encodeURIComponent(id)], ["team", team], ["step", step]])}`;
}

export const C9_SLICE = "c9";

export function proofFromHash(raw) {
  return { slice: raw.slice === C9_SLICE ? C9_SLICE : "" };
}

export function proofHash({ slice }) {
  return `#proof${query([["slice", slice]])}`;
}

export function lintFromHash(raw) {
  const series = decode(raw.series || "");
  const candidate = decode(raw.plan || "");
  const plan = new TextEncoder().encode(candidate).length <= 4096 ? candidate : "";
  const planSeries = plan.match(/^\s*series\s+([^\s#]+)/im)?.[1] || "";
  // An upcoming series ("next-<team id>") carries a "series next vs <team>" plan.
  const matches = planSeries === series || (series.startsWith("next-") && planSeries.toLowerCase() === "next");
  return { series, game: count(raw.game, 1, GAMES), plan: matches ? plan : "" };
}

export function lintHash({ series, game, plan = "" }) {
  const selectedGame = count(String(game ?? ""), 1, GAMES) || 1;
  const selectedPlan = new TextEncoder().encode(plan).length <= 4096 ? plan : "";
  return `#lint${query([["series", encodeURIComponent(series)], ["game", selectedGame],
    ["plan", selectedPlan ? encodeURIComponent(selectedPlan) : ""]])}`;
}
