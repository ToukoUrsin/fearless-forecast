// Parity between ff/ban_rerank.py and web/js/ban-rerank.js (task 29).
//   node tests/ban_rerank_parity.mjs states <ban_rerank.json> <states.json>
//     states.json: [{state, top}] (Python's states); prints the JS top 5 of each state as JSON.
//   node tests/ban_rerank_parity.mjs tables <ban_rerank.json> <lint dir> <parity.json>
//     parity.json: [{series, game, team, top}] (Python's top 5 per held-out team-game); rebuilds each state the way the
//     board does, from the facts file (lint/{series}.json) and the rerank table (lint/rerank/{series}.json), played
//     through the game before; prints {total, same, missing, mismatches}.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { prepareRerank, rerank, rerankState } from "../web/js/ban-rerank.js";

const [mode, modelPath, ...rest] = process.argv.slice(2);
const model = prepareRerank(JSON.parse(await readFile(modelPath, "utf8")));
const names = (top) => top.map((entry) => entry.champion);

if (mode === "states") {
  const states = JSON.parse(await readFile(rest[0], "utf8"));
  process.stdout.write(JSON.stringify(states.map((row) => names(rerank(model, row.state)))));
} else if (mode === "tables") {
  const [lintDir, parityPath] = rest;
  const parity = JSON.parse(await readFile(parityPath, "utf8"));
  const docs = new Map();
  const load = async (path) => {
    if (!docs.has(path)) docs.set(path, await readFile(path, "utf8").then(JSON.parse).catch(() => null));
    return docs.get(path);
  };
  let same = 0;
  let missing = 0;
  const mismatches = [];
  for (const row of parity) {
    const facts = await load(join(lintDir, row.series + ".json"));
    const table = await load(join(lintDir, "rerank", row.series + ".json"));
    const opponent = (facts?.teams || []).find((team) => team.id !== row.team);
    if (!facts || !table || !opponent) {
      missing += 1;
      continue;
    }
    const earlier = (facts.games || []).filter((game) => game.number < row.game);
    const burned = earlier.flatMap((game) => (game.teams || []).flatMap((team) => (team.picks || []).map((pick) => pick.champion)))
      .filter(Boolean);
    const state = rerankState({ table, game: row.game, earlier, burned, ownId: row.team, opponentId: opponent.id, asOf: row.game });
    const top = state ? names(rerank(model, state)) : [];
    if (JSON.stringify(top) === JSON.stringify(row.top)) same += 1;
    else if (mismatches.length < 10) mismatches.push({ series: row.series, game: row.game, team: row.team, python: row.top, js: top });
  }
  process.stdout.write(JSON.stringify({ total: parity.length, same, missing, mismatches }));
} else {
  throw new Error("mode: states or tables");
}
