// The forecast inside the Linter: the opponent's likely bans for a planned game, from the same model and board state
// as the Plan screen, with the plan's earlier games applied as Fearless burns. No DOM, so node can test it.

import { boardSides, boardState } from "./board.js";
import { ORDER } from "./draft.js";
import { championKey, closedFor, recordedScope } from "./lint.js";
import { rank, snapshotSim } from "./model.js";

// The opponent's first ban turn on its side (a phase-1 ban).
export function firstBanTurn(side) {
  return ORDER.find((action) => action.side === side && action.type === "ban").index;
}

// The side the opponent had in its last played game, blue if none: a coach preparing the next game does not know it.
export function opponentSide(facts, opponentId, before) {
  const played = (facts.games || []).filter((game) => game.number < before)
    .map((game) => (game.teams || []).find((team) => team.id === opponentId)?.side).filter(Boolean);
  return played.at(-1) === "red" ? "red" : "blue";
}

// Top-k bans for the opponent at its first ban turn of game `game`. gone: champion names burned before that game.
export function banForecast({ model, form, opponent, own, side, game, gone, k = 5 }) {
  const index = new Map(model.champions.map((name, i) => [championKey(name), i]));
  const unavailable = [...new Set(gone.map((name) => index.get(championKey(name))).filter((i) => i !== undefined))];
  const sides = boardSides({ opp: opponent, own, side, draft: [], sim: form.sim, roles: form.roles || [] });
  const state = boardState({ k: firstBanTurn(side), game, unavailable, nBurned: unavailable.length, sides,
    meta: form.meta, n: model.champions.length });
  return rank({ ...model, sim: form.sim }, state, k);
}

// The game whose form a past series' forecast reads: the first game the plan still has to play (played through + 1,
// games recorded by hand counted as played). Every planned game is forecast from the form as of that game, so a
// replayed series never reads a game played after the one being planned.
export function formGame(facts, planIn) {
  const { plan } = recordedScope(facts, planIn);
  return (plan.hasPlayedThrough ? Math.max(0, plan.playedThrough || 0) : 0) + 1;
}

// Where a past series' per-game form lives (ff/form_export.py): data/lint/form/{series}-{game}.json, listed in
// data/lint/form/index.json as {series: [games]}.
export function formFile(series, game) {
  return `${series}-${game}.json`;
}

export function hasForm(index, series, game) {
  return Boolean(index?.[String(series)]?.includes(Number(game)));
}

// The form the forecast reads: a form as of a game of this series (ff/form_export.py, or the Plan snapshot) when one is
// given, else the latest form in teams.json, which only an upcoming series may use. Null when a team has no form.
export function forecastForm({ teamsDoc, snapshot, facts }) {
  const own = (facts.teams || []).find((team) => team.id === facts.cloud9?.id) || facts.teams?.[0];
  const opponent = (facts.teams || []).find((team) => team.id !== own?.id);
  const seat = (team) => {
    const base = (teamsDoc.teams || []).find((row) => row.id === team?.id);
    const formed = snapshot ? (snapshot.teams || []).find((row) => row.id === team?.id) : null;
    if (!base && !formed) return null;
    return { team: formed ? { ...(base || {}), ...formed } : base, name: team.name };
  };
  const sides = { own: seat(own), opponent: seat(opponent) };
  if (!sides.own || !sides.opponent) return null;
  const form = snapshot
    ? { meta: snapshot.meta, sim: snapshot.similarity ? snapshotSim(snapshot.similarity) : null, roles: snapshot.champion_roles || [] }
    : { meta: teamsDoc.meta, sim: null, roles: teamsDoc.champion_roles || [] };
  const label = snapshot ? `Form as of game ${snapshot.game} of this series` : `Latest form, games up to ${String(teamsDoc.as_of).slice(0, 10)}`;
  return { form, label, ...sides };
}

// The opponent's top 5 bans for every planned game still to play, and the FORECAST_BAN notes they raise.
export function planForecasts({ facts: baseFacts, plan: planIn, model, setup, rate }) {
  // Games recorded by hand are played: they burn champions and are not forecast.
  const { facts, plan } = recordedScope(baseFacts, planIn);
  const byGame = new Map();
  const diagnostics = [];
  const playedThrough = plan.hasPlayedThrough ? plan.playedThrough : 0;
  const form = { ...setup.form, sim: setup.form.sim || model.sim };
  const games = new Set((plan.games || []).filter((game) => game.number > playedThrough && !game.outOfRange).map((game) => game.number));
  for (const game of [...games].sort((a, b) => a - b)) {
    const gone = [...closedFor(facts, plan, game).burned.keys()];
    const top = banForecast({ model, form, opponent: setup.opponent, own: setup.own,
      side: opponentSide(facts, setup.opponent.team.id, game), game, gone });
    byGame.set(game, top);
    diagnostics.push(...forecastDiagnostics(plan, game, top, setup.opponent.name, rate));
  }
  return { byGame, diagnostics };
}

// The measured comparison under the board's likely-bans panel (numbers.json lint.forecast_vs_sheet, task 27): did the
// forecast's top k name more of the opponent's phase-1 bans than the coach's ban sheet (their bans earlier in the series)?
// A win is stated only when the pre-registered rule held at that k; otherwise the text says it is not shown.
export function forecastVsSheetText(numbers, k = 5) {
  const report = numbers?.lint?.forecast_vs_sheet;
  const entry = report?.by_k?.[String(k)];
  const forecast = entry?.lists?.forecast;
  const sheet = entry?.lists?.sheet;
  const difference = entry?.differences?.forecast_vs_sheet;
  if (!Number.isFinite(forecast?.recall) || !Number.isFinite(sheet?.recall) || !difference?.recall_ci95) return "";
  const signed = (value) => `${value > 0 ? "+" : ""}${value.toFixed(1)}`;
  const [lo, hi] = difference.recall_ci95;
  const n = Number(report.team_games).toLocaleString("en-US");
  const head = `On 2026 LCS and LEC games 2+, the forecast's top ${k} named ${forecast.recall.toFixed(1)}% of the opponent's phase-1 bans; `
    + `their ban sheet (the ${k} champions they banned most in the series so far) named ${sheet.recall.toFixed(1)}%`;
  const main = entry.forecast_wins
    ? `${head}: ${signed(difference.recall_points)} points for the forecast (95% interval ${signed(lo)} to ${signed(hi)}), n=${n} team-games.`
    : `${head}: a difference is not shown (${signed(difference.recall_points)} points, 95% interval ${signed(lo)} to ${signed(hi)}), n=${n} team-games.`;
  // The check added after the first run (not pre-registered): a sheet that puts phase-1 bans first.
  const phase1 = entry.differences?.forecast_vs_sheet_phase1_first;
  if (!Number.isFinite(phase1?.recall_points) || !phase1.recall_ci95) return main;
  const [plo, phi] = phase1.recall_ci95;
  const verdict = plo > 0 ? "the forecast is still ahead" : phi < 0 ? "the sheet is ahead" : "no difference is shown";
  return `${main} Against a sheet that lists their phase-1 bans first (a check added after the first run): `
    + `${verdict} (${signed(phase1.recall_points)} points, 95% interval ${signed(plo)} to ${signed(phi)}).`;
}

export function forecastRate(numbers) {
  const rate = numbers?.test?.bans?.model?.top5;
  return Number.isFinite(rate) ? rate : null;
}

// FORECAST_BAN (info): a planned Cloud9 Kia pick of this game that is in the opponent's forecast top 5 bans.
export function forecastDiagnostics(plan, game, top, opponentName, rate) {
  const keys = new Set(top.map((entry) => championKey(entry.champion)));
  const picks = (plan.games || []).find((entry) => entry.number === game)?.picks || [];
  const measured = rate === null ? "" : ` (on 2026 data the real ban was in the forecast's top 5 on ${rate}% of ban turns)`;
  return picks.filter((pick) => keys.has(championKey(pick.champion))).map((pick) => ({
    line: pick.line, col: pick.col, len: pick.len, severity: "info", code: "FORECAST_BAN",
    message: `${opponentName}'s forecast puts ${pick.champion} in its top 5 bans for game ${game}${measured}.`,
    source: "Ban forecast", fixes: [],
  }));
}
