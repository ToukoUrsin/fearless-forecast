// The ban suggestion: on a ban turn, rank champions by the opponent's forecast for its next pick on the current board
// (same model and features, the opponent acting). Mirrors ff/bans.py. No DOM, so node can test it.

import { ORDER } from "./draft.js";
import { whyLine } from "./model.js";
import { ordinal } from "./ui.js";

export const SUGGEST = 3;

// The index of the side's first pick after action k; the next action when it has no pick left.
export function nextPickSlot(k, side) {
  const slot = ORDER.find((a) => a.index > k && a.side === side && a.type === "pick");
  return slot ? slot.index : Math.min(k + 1, ORDER.length - 1);
}

// A ban turn's state (see model.js) seen from the other side: the opponent picking at slot, same champions available.
export function rivalState(state, slot) {
  return {
    ...state, k: slot, is_ban: false, own: state.opp, opp: state.own, team_own: state.team_opp, team_opp: state.team_own,
  };
}

function lead(rank) {
  return rank === 1 ? "Their next-pick favourite" : `Their ${ordinal(rank)} choice for the next pick`;
}

// The reason line for a suggested ban. facts: the runner facts of model.js whyLine, plus rank (1-based, in the
// opponent's next-pick forecast) and comfort ({name, open}: the open player it is a comfort pick of).
export function banWhy(facts, asOf) {
  if (!facts.comfort) return whyLine(facts, asOf);
  const { name, open } = facts.comfort;
  const pool = open === 1 ? `${name}'s last open comfort pick` : `one of ${name}'s ${open} open comfort picks`;
  return `${lead(facts.rank)}; ${pool}`;
}
