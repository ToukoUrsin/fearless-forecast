// The ban suggestion: on a ban turn, rank the champions still available by what banning them takes away from the
// opponent, with the scorer chosen on the 2025 validation games (numbers.json ban_suggestion.scorer). Mirrors
// ff/bans.py. No DOM, so node can test it.

import { ORDER } from "./draft.js";
import { availableMask, chances, playerName, usualPlusMeta, whyLine } from "./model.js";
import { ordinal } from "./ui.js";

export const SUGGEST = 3;
export const USUAL = "usual_plus_meta";
const NEXT_PICK = "next_pick";
const ALL_PICKS = "all_picks";

// The scorer numbers.json says was chosen; the simple one when it is missing.
export function chosenScorer(numbers) {
  const scorer = numbers && numbers.ban_suggestion && numbers.ban_suggestion.scorer;
  return scorer || USUAL;
}

// The side's pick slots after action k; the next action when it has no pick left.
export function pickSlots(k, side) {
  const slots = ORDER.filter((a) => a.index > k && a.side === side && a.type === "pick").map((a) => a.index);
  return slots.length ? slots : [Math.min(k + 1, ORDER.length - 1)];
}

export function nextPickSlot(k, side) {
  return pickSlots(k, side)[0];
}

// A ban turn's state (see model.js) seen from the other side: the opponent picking at slot, same champions available.
export function rivalState(state, slot) {
  return {
    ...state, k: slot, is_ban: false, own: state.opp, opp: state.own, team_own: state.team_opp, team_opp: state.team_own,
  };
}

function share(scores, available) {
  const v = scores.map((x, c) => (available[c] ? x : 0));
  const total = Math.max(v.reduce((a, b) => a + b, 0), 1e-12);
  return v.map((x) => x / total);
}

// Score per champion for a scorer on a ban turn (higher = ban sooner): next_pick, the forecast at the opponent's next
// pick; all_picks, the forecasts summed over its pick slots still to come on the board as it is; mix_w, w times that
// plus (1 - w) times usual_plus_meta, both scaled to sum 1; usual_plus_meta, its open players' usual picks and the meta.
export function banScores(model, state, side, scorer) {
  const slots = pickSlots(state.k, side);
  const rival = rivalState(state, slots[0]);
  if (scorer === NEXT_PICK) return chances(model, rival);
  const usual = usualPlusMeta(model, rival);
  if (scorer === USUAL) return usual;
  const picks = new Float64Array(usual.length);
  for (const slot of slots) chances(model, rivalState(state, slot)).forEach((p, c) => { picks[c] += p; });
  if (scorer === ALL_PICKS) return Array.from(picks);
  const w = Number(scorer.replace("mix_", ""));
  const available = availableMask(model, state);
  const a = share(Array.from(picks), available);
  const b = share(usual, available);
  return a.map((x, c) => w * x + (1 - w) * b[c]);
}

// The scorer's top champions on a ban turn: [{index, champion, p}], p the next-pick chance (null for other scorers).
export function suggestBans(model, state, side, scorer, k = SUGGEST) {
  const scores = banScores(model, state, side, scorer);
  const available = availableMask(model, state);
  const order = Array.from(scores, (_, c) => c).filter((c) => available[c]).sort((x, y) => scores[y] - scores[x] || x - y);
  return order.slice(0, k).map((c) => ({ index: c, champion: model.champions[c], p: scorer === NEXT_PICK ? scores[c] : null }));
}

// Whether a replayed action is scored: it had a forecast and was the opponent's (opponentId: the team facing
// Cloud9 Kia; null outside Cloud9 Kia series, where both teams' actions count). Cloud9 Kia's own are not scored.
export function isScored(action, opponentId) {
  return Boolean(action.forecast) && (!opponentId || action.team_id === opponentId);
}

// How a replayed action is scored: {kind: "called" | "missed" | "none" | "own", text}: called when the forecast
// ranked it in the top `top`; "none" when there was no forecast (the champion was already off the board); "own"
// (no mark, no text) for Cloud9 Kia's own bans and picks, suggested bans included.
export function actionResult(action, top, opponentId = null) {
  const f = action.forecast;
  if (!f) return { kind: "none", text: "No forecast" };
  if (!isScored(action, opponentId)) return { kind: "own", text: "" };
  const called = f.rank <= top;
  return { kind: called ? "called" : "missed", text: `${called ? "Called" : "Missed"}, ranked ${ordinal(f.rank)}` };
}

// What the suggestion is, in plain words.
export function describeScorer(scorer) {
  if (scorer === NEXT_PICK) return "The 3 champions the forecast says the opponent would most likely pick next.";
  if (scorer === ALL_PICKS) return "The 3 champions the forecast says the opponent would most likely pick in the rest of this game.";
  if (scorer.startsWith("mix_")) {
    const w = Math.round(Number(scorer.replace("mix_", "")) * 100);
    return `The forecast of the opponent's picks in the rest of this game (${w}%) mixed with their usual picks and the current meta (${100 - w}%).`;
  }
  return "From the opponent's usual picks and the current meta, not the forecast model: what its open players play most, and what is picked and banned most in the last 14 days.";
}

// The suggestion's 2026 hit rate from numbers.json, against the best simple list unless it is that list; "" before
// the backtest exists.
export function suggestionRate(numbers) {
  const bans = numbers && numbers.ban_suggestion;
  if (!bans || !bans.all || !bans.all.n) return "";
  const { model, best_simple: simple } = bans.all;
  const rate = `In 2026 one of the ${SUGGEST} was picked by the opponent later in the game on ${model.rate.toFixed(1)}% of ban turns (95% interval ${model.ci95[0].toFixed(1)}-${model.ci95[1].toFixed(1)})`;
  return chosenScorer(numbers) === simple.baseline ? `${rate}.` : `${rate}; best simple list: ${simple.rate.toFixed(1)}%.`;
}

// The model-based scorer with the best validation rate.
function bestModelScorer(rates) {
  return Object.keys(rates).filter((name) => name !== USUAL).sort((a, b) => rates[b] - rates[a])[0];
}

// Why this scorer, from its 2025 validation hit rates in numbers.json (never 2026); "" without them.
export function selectionNote(numbers) {
  const selection = numbers && numbers.ban_suggestion && numbers.ban_suggestion.selection;
  if (!selection || !selection.n) return "";
  const { rates, chosen } = selection;
  const usual = `${rates[USUAL].toFixed(1)}% for their usual picks and the meta`;
  if (chosen === USUAL) {
    return `The model did not beat this simple list on the 2025 validation games: hit rate ${rates[bestModelScorer(rates)].toFixed(1)}% at best with the model, ${usual}.`;
  }
  return `It beat the simple list on the 2025 validation games: hit rate ${rates[chosen].toFixed(1)}%, ${usual}.`;
}

function lead(rank, scorer) {
  if (scorer === NEXT_PICK) return rank === 1 ? "Their next-pick favourite" : `Their ${ordinal(rank)} choice for the next pick`;
  if (scorer === USUAL) return rank === 1 ? "Top of their usual picks and the meta" : `${ordinal(rank)} in their usual picks and the meta`;
  return rank === 1 ? "Their most likely pick this game" : `Their ${ordinal(rank)} most likely pick this game`;
}

// The reason line for a suggested ban. facts: the runner facts of model.js whyLine, plus rank (1-based, in the
// suggestion) and comfort ({name, open, team?}: the open player it is a comfort pick of; team when the player is
// not on the banning team). scorer: the suggestion's scorer.
export function banWhy(facts, asOf, scorer = NEXT_PICK) {
  if (!facts.comfort) return whyLine(facts, asOf);
  const { open, team } = facts.comfort;
  const who = playerName(facts.comfort);
  const pool = team
    ? (open === 1 ? `the last open comfort pick of ${who}` : `one of the ${open} open comfort picks of ${who}`)
    : (open === 1 ? `${who}'s last open comfort pick` : `one of ${who}'s ${open} open comfort picks`);
  return `${lead(facts.rank, scorer)}; ${pool}`;
}
