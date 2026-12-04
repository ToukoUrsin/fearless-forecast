// Screen state in the URL hash: #plan?team=<id>&side=<blue|red>&burn=<names>&draft=<names in order> and
// #replay?series=<id>&game=<n>. Lists are comma separated, each name percent-encoded. No DOM, so node can test it.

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
    burn: list(raw.burn),
    draft: list(raw.draft),
  };
}

export function planHash({ team, side, burn, draft }) {
  return `#plan${query([["team", encodeURIComponent(team)], ["side", side], ["burn", encodeList(burn)], ["draft", encodeList(draft)]])}`;
}

export function replayFromHash(raw) {
  const game = Number.parseInt(raw.game, 10);
  return { series: decode(raw.series || ""), game: Number.isInteger(game) && game > 0 ? game : null };
}

export function replayHash({ series, game }) {
  return `#replay${query([["series", encodeURIComponent(series)], ["game", game]])}`;
}
