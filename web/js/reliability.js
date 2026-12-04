// Where the forecast is reliable: numbers.json "reliability" (ff/backtest.py) as Proof's table rows and its plain
// verdict. No DOM, so node can test it.

export const KS = [1, 3, 5];
const LABELS = {
  all: "All actions",
  first_bans: "First bans",
  first_picks: "First picks",
  second_bans: "Second bans",
  second_picks: "Second picks",
  beyond_staples: "Beyond the staples",
};

function signed(x) {
  return `${x < 0 ? "\u2212" : "+"}${Math.abs(x).toFixed(1)}`;
}

// A slice's name and, for a draft phase, its actions ("actions 1-6").
function label(key, phases) {
  const span = phases[key];
  return { name: LABELS[key] || key, detail: span ? `actions ${span[0]}-${span[1]}` : "" };
}

// The table: one row per slice with actions, one cell per k: {forecast, simple, difference, range, verdict}.
export function reliabilityRows(reliability) {
  if (!reliability || !reliability.slices) return [];
  return Object.entries(reliability.slices).filter(([, entry]) => entry.n).map(([key, entry]) => ({
    key, ...label(key, reliability.phases || {}), n: entry.n,
    cells: KS.map((k) => {
      const top = `top${k}`;
      const [lo, hi] = entry.ci95.difference[top];
      return { k, forecast: entry.model[top].toFixed(1), simple: entry.best_simple[top].toFixed(1),
        difference: signed(entry.difference[top]), range: `${signed(lo)} to ${signed(hi)}`, verdict: entry.verdict[top] };
    }),
  }));
}

// numbers.json "live_assignment" as Proof's one line under the headline, or "" when it is missing: the 2026 top-5
// rate with each pick's player guessed by the app's live rule, its 95% interval, and how often the guess was right.
export function liveLine(live) {
  if (!live || live.top5 === null || live.top5 === undefined) return "";
  const range = live.ci95 ? ` (95% interval ${live.ci95[0].toFixed(1)}-${live.ci95[1].toFixed(1)})` : "";
  const right = live.true_player === null || live.true_player === undefined ? ""
    : `; the guess named the player who really played the pick ${live.true_player.toFixed(1)}% of the time`;
  return `With players guessed as the app does live: ${live.top5.toFixed(1)}%${range}${right}.`;
}

function tops(ks) {
  const names = ks.map((k) => `top ${k}`);
  return names.length > 1 ? `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}` : names[0];
}

// Plain words for every slice where the forecast does not beat the best simple ranking: where it loses (the 95%
// interval of the difference is below zero) and where it ties (the interval spans zero).
export function reliabilityVerdict(rows) {
  const lines = rows.flatMap((row) => {
    const loses = row.cells.filter((c) => c.verdict === "loses").map((c) => c.k);
    const ties = row.cells.filter((c) => c.verdict === "ties").map((c) => c.k);
    if (!loses.length && !ties.length) return [];
    const parts = [];
    if (loses.length) parts.push(`loses to the best simple ranking at ${tops(loses)}`);
    if (ties.length) {
      parts.push(loses.length ? `is level with it within the noise at ${tops(ties)}`
        : `is only level with the best simple ranking within the noise at ${tops(ties)}`);
    }
    return [`${row.name}: the forecast ${parts.join(" and ")}.`];
  });
  if (!rows.length) return "";
  if (!lines.length) return "The forecast beats the best simple ranking on every slice, at top 1, top 3 and top 5.";
  const wins = rows.some((row) => row.cells.some((c) => c.verdict === "wins"));
  return wins ? `${lines.join(" ")} Every other figure in the table is a win for the forecast.` : lines.join(" ");
}
