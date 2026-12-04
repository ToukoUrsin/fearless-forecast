// Plan's board as the forecast reads it: who sits on each side with the picks they have locked, and the model's
// state before an action. No DOM, so node can drive Plan's forecasts (tests/js_plan.mjs).

import { ORDER, locks, otherSide } from "./draft.js";
import { deck } from "./pool.js";

// The two sides. opp, own: {team, name}, team (with players) null when unknown; side: the opponent's side; draft:
// champion indices in order; roles: per-champion role; fixed: {action index: player id} set by the coach.
export function boardSides({ opp, own, side, draft, sim, roles = [], fixed = new Map() }) {
  const seat = (x, at) => ({ ...x, side: at, locked: x.team ? locks(x.team.players, draft, at, sim, roles, fixed) : new Map() });
  const a = seat(opp, side);
  const b = seat(own, otherSide(side));
  return { [a.side]: a, [b.side]: b, opp: a, own: b };
}

// The player each pick on the board went to: {action index: player}, for both sides.
export function pickOwners(sides, draft) {
  const out = new Map();
  for (const at of [sides.opp, sides.own]) {
    for (const [p, c] of at.locked) {
      const k = draft.findIndex((x, i) => x === c && ORDER[i].side === at.side && ORDER[i].type === "pick");
      if (k >= 0) out.set(k, p);
    }
  }
  return out;
}

// One side's panel of "What ... can still play" (the opponent's and Cloud9 Kia's alike): each player's deck, with the
// pick the board gave them locked in. closed(c): champion c is scratched or on the board; champs: names by index.
export function teamDecks(at, champs, closed) {
  const players = at.team ? at.team.players : [];
  return players.map((p) => ({ player: p, deck: deck(p, champs, closed, at.locked.get(p)) }));
}

export function openPlayers(at) {
  if (!at.team) return [];
  return at.team.players.filter((p) => !at.locked.has(p))
    .map((p) => ({ name: p.name.trim(), counts: p.counts, recent: p.recent, last: p.days_since }));
}

function habits(at, n) {
  if (at.team) return at.team.history;
  const zero = new Array(n).fill(0);
  return { bans: zero, picks: zero, banned_against: zero };
}

// The model's state before action k: the acting side's open players and habits against the other side's.
// unavailable: champion indices scratched or on the board; nBurned: how many are scratched.
export function boardState({ k, game, unavailable, nBurned, sides, meta, n }) {
  const acting = sides[ORDER[k].side];
  const other = acting === sides.opp ? sides.own : sides.opp;
  return {
    k, is_ban: ORDER[k].type === "ban", game, n_burned: nBurned, unavailable,
    own: openPlayers(acting), opp: openPlayers(other), meta, team_own: habits(acting, n), team_opp: habits(other, n),
  };
}
