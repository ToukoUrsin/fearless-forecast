// Small decisions Plan and Replay make about the game shown and what a change replaces. No DOM, so node can test them.

import { ORDER } from "./draft.js";
import { GAMES } from "./hash.js";

export const PICKS_PER_GAME = 10;

// The game the scratch list implies: each finished game burns its 10 picks, so 20-29 scratched means game 3.
// A loaded series' snapshot names its game.
export function impliedGame(nScratched, snapshotGame = null) {
  return snapshotGame || Math.min(GAMES, 1 + Math.floor(nScratched / PICKS_PER_GAME));
}

// After a full draft of game `game`: the next game's scratch list (this game's picks added) and its number, which is
// set outright, so a snapshot's game or a scratch list of any length cannot pull it back.
export function nextGame(scratched, draft, game) {
  const burned = new Set(scratched);
  draft.forEach((name, k) => { if (ORDER[k].type === "pick") burned.add(name); });
  return { scratched: [...burned], game: Math.min(GAMES, game + 1) };
}

const QUESTIONS = {
  team: { text: "Change the opponent? This clears the board and the scratch list.", scratch: true },
  load: { text: "Load games 1-2 of the real series? This replaces the board and the scratch list.", scratch: true },
  side: { text: "Switch sides? This clears the board.", scratch: false },
};

// What to ask before a change (team, load or side) wipes entries: "" when it would wipe none. A side switch keeps
// the scratch list, so only the board counts for it.
export function replaceQuestion(change, nScratched, nDraft) {
  const q = QUESTIONS[change];
  return nDraft || (q.scratch && nScratched) ? q.text : "";
}

// The step a series chosen in Replay opens at: null (play from the start) while playing, 0 (wait there) when paused.
export function openingStep(playing) {
  return playing ? null : 0;
}
