// Proof's "Series prep lists": numbers.json "series" (ff/series_backtest.py) at its headline list length, as table
// rows per game slice and a plain verdict. No DOM, so node can test it.

const SLICES = [["g1", "Game 1"], ["g2", "Game 2"], ["g3+", "Games 3+"], ["all", "All games"]];
export const GROUPS = [["all_teams", "Every team"], ["cloud9_opponents", "Cloud9 Kia's opponents"]];
const SIMPLE = {
  usual: "the players' usual champions",
  usual_meta: "their usual picks plus the meta",
  simple_sim: "usual picks plus meta, played through the series with its burns",
  usual_burn: "the players' usual champions, less the ones likely gone",
};
const WORDS = { wins: "ahead", ties: "level", loses: "behind" };

function signed(x) {
  return `${x < 0 ? "\u2212" : "+"}${Math.abs(x).toFixed(1)}`;
}

export function simpleName(key) {
  return SIMPLE[key] || key;
}

// One row per game slice with team-games: {key, name, n, series, forecast, simple, simpleName, difference, range,
// verdict, word}. [] when numbers.json has no "series" (the section then stays hidden).
export function prepRows(series, group) {
  const slices = series && series.test && series.test[group];
  if (!slices) return [];
  const k = `k${series.headline_k}`;
  return SLICES.filter(([key]) => slices[key] && slices[key].n && slices[key][k]).map(([key, name]) => {
    const entry = slices[key][k];
    const [lo, hi] = entry.ci95.difference;
    return {
      key, name, n: slices[key].n, series: slices[key].series, forecast: entry.forecast.toFixed(1),
      simple: entry.best_baseline.rate.toFixed(1), simpleName: simpleName(entry.best_baseline.name),
      difference: signed(entry.difference), range: `${signed(lo)} to ${signed(hi)}`, verdict: entry.verdict,
      word: WORDS[entry.verdict],
    };
  });
}

// Plain words: every row where the forecast's list does not beat the best simple list, and whether it beats it
// anywhere at all.
export function prepVerdict(rows) {
  if (!rows.length) return "";
  const misses = rows.filter((r) => r.verdict !== "wins").map((r) => (r.verdict === "loses"
    ? `${r.name}: the simple list is better.`
    : `${r.name}: level with the simple list within the noise.`));
  if (!misses.length) return "The forecast's list beats the best simple list on every row.";
  if (misses.length === rows.length) return `The forecast's list does not beat the best simple list. ${misses.join(" ")}`;
  return `${misses.join(" ")} Every other row is a win for the forecast's list.`;
}
