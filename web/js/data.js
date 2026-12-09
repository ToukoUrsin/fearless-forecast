// Fetch the static data files once each; a failed fetch is forgotten so "Try again" refetches it.

const cache = new Map();

function fetchJSON(path) {
  if (!cache.has(path)) {
    const request = fetch(path).then((res) => {
      if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
      return res.json();
    });
    request.catch(() => cache.delete(path));
    cache.set(path, request);
  }
  return cache.get(path);
}

export const loadIndex = () => fetchJSON("data/series_index.json");
export const loadSeries = (id) => fetchJSON(`data/series/${encodeURIComponent(id)}.json`);
export const loadTeams = () => fetchJSON("data/teams.json");
export const loadModel = () => fetchJSON("data/model.json");
export const loadNumbers = () => fetchJSON("data/numbers.json");
export const loadReplayTotals = () => fetchJSON("data/replay_totals.json");
export const loadSnapshot = (id) => fetchJSON(`data/snapshots/${encodeURIComponent(id)}.json`);
export const loadForecastIndex = () => fetchJSON("data/forecast_index.json");
export const loadForecast = (id) => fetchJSON(`data/forecast/${encodeURIComponent(id)}.json`);
export const loadLintIndex = () => fetchJSON("data/lint/index.json");
export const loadLintSeries = (id) => fetchJSON(`data/lint/${encodeURIComponent(id)}.json`);
export const loadLintNext = () => fetchJSON("data/lint/next.json");
// The Linter's ban reranker (ff/ban_rerank.py): the model, and one table per series ("next" for the upcoming series).
export const loadRerankModel = () => fetchJSON("data/ban_rerank.json");
export const loadRerankTable = (id) => fetchJSON(`data/lint/rerank/${encodeURIComponent(id)}.json`);

export const CLOUD9 = "Cloud9 Kia";

// Series to offer: Cloud9 Kia series newest first (all series if there are none).
export function replayable(index) {
  const mine = index.filter((s) => s.cloud9);
  return (mine.length ? mine : index).slice().sort((a, b) => b.started_at.localeCompare(a.started_at));
}

export function opponentOf(entry) {
  const others = entry.teams.filter((t) => t !== CLOUD9);
  return others.length === entry.teams.length ? entry.teams.join(" vs ") : others.join(" vs ");
}
