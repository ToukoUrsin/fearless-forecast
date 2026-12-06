// Drive Plan's board without a browser (web/js/board.js, draft.js, model.js), for tests/test_js_plan.py.
//   node js_plan.mjs owner cases.json -> for each case {players, taken, c, sim, roles}: the id draft.js owner() gives.
//   node js_plan.mjs plan model.json snapshot.json series.json game [who] -> for each action of that game of the
//     series, entered in order on a board loaded with the snapshot (its games 1-2 picks scratched, as "Load games
//     1-2" does): the top-5 champion names Plan shows before it. who: JSON [[action index, player id]], the picks the
//     coach gave to another player by tapping them (the URL's who=).
//   node js_plan.mjs decks board.json -> Plan's two "can still play" panels for a board {opp, own, side, draft,
//     roles, who, champs, scratched}: per side, per player {name, locked, left, dry}.
//   node js_plan.mjs handoff model.json snapshot.json series.json game team [guess] -> for each action of that game,
//     Replay's "Open in Plan" link at that step (web/js/handoff.js, player ids from the snapshot; guess: none, so Plan
//     guesses the players), read back by Plan's URL parser: the top-5 champion names Plan shows for that board.
import { readFileSync } from "node:fs";

import { boardSides, boardState, teamDecks } from "../web/js/board.js";
import { owner } from "../web/js/draft.js";
import { planState, playerIds } from "../web/js/handoff.js";
import { parseHash, planFromHash, planHash } from "../web/js/hash.js";
import { prepare, rank, snapshotSim } from "../web/js/model.js";

const read = (path) => JSON.parse(readFileSync(path, "utf8"));

function owners(cases) {
  return cases.map(({ players, taken, c, sim, roles }) => {
    const p = owner(players, new Set(players.filter((x) => taken.includes(x.id))), c, sim, roles);
    return p ? p.id : null;
  });
}

function plan(modelDoc, snapshot, series, number, who) {
  const game = series.games.find((g) => g.number === number);
  const model = { ...prepare(modelDoc), sim: snapshotSim(snapshot.similarity) };
  const index = new Map(model.champions.map((c, i) => [c, i]));
  const team = (id) => ({ team: snapshot.teams.find((t) => t.id === id), name: id });
  const scratched = game.burned_before.map((name) => index.get(name));
  return game.actions.map((_, k) => {
    const draft = game.actions.slice(0, k).map((a) => index.get(a.champion));
    const sides = boardSides({
      opp: team(game.blue.id), own: team(game.red.id), side: "blue", draft, sim: model.sim, roles: snapshot.champion_roles,
      fixed: new Map(who.filter(([at]) => at < k)),
    });
    const state = boardState({
      k, game: snapshot.game, sides, meta: snapshot.meta, n: model.champions.length, nBurned: scratched.length,
      unavailable: [...scratched, ...draft],
    });
    return rank(model, state).map((r) => r.champion);
  });
}

function handoff(modelDoc, snapshot, series, number, team, guess) {
  const game = series.games.find((g) => g.number === number);
  const model = { ...prepare(modelDoc), sim: snapshotSim(snapshot.similarity) };
  const index = new Map(model.champions.map((c, i) => [c, i]));
  const players = guess ? new Map() : playerIds(snapshot.teams);
  return game.actions.map((_, pos) => {
    const url = planFromHash(parseHash(planHash(planState({ series, game, pos, team, players }))).raw);
    const draft = url.draft.map((name) => index.get(name));
    const scratched = url.burn.map((name) => index.get(name));
    const sides = boardSides({
      opp: { team: snapshot.teams.find((t) => t.id === url.team), name: "Opp" },
      own: { team: snapshot.teams.find((t) => t.id !== url.team), name: "Own" },
      side: url.side, draft, sim: model.sim, roles: snapshot.champion_roles, fixed: new Map(url.who),
    });
    const state = boardState({
      k: draft.length, game: url.game, sides, meta: snapshot.meta, n: model.champions.length, nBurned: scratched.length,
      unavailable: [...scratched, ...draft],
    });
    return rank(model, state).map((r) => r.champion);
  });
}

function decks({ opp, own, side, draft, roles, who, champs, scratched }) {
  const sides = boardSides({ opp: { team: opp, name: "Opp" }, own: { team: own, name: "Own" }, side, draft, roles,
    fixed: new Map(who) });
  const closed = (c) => scratched.includes(c) || draft.includes(c);
  const panel = (at) => teamDecks(at, champs, closed)
    .map(({ player, deck }) => ({ name: player.name, locked: deck.locked, left: deck.left, dry: deck.dry }));
  return { opp: panel(sides.opp), own: panel(sides.own) };
}

const [mode, ...args] = process.argv.slice(2);
const MODES = {
  owner: () => owners(read(args[0])),
  decks: () => decks(read(args[0])),
  plan: () => plan(read(args[0]), read(args[1]), read(args[2]), Number(args[3]), JSON.parse(args[4] || "[]")),
  handoff: () => handoff(read(args[0]), read(args[1]), read(args[2]), Number(args[3]), args[4], args[5] === "guess"),
};
const out = MODES[mode]();
process.stdout.write(JSON.stringify(out));
