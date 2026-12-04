// Score parity states with web/js/model.js. Usage: node js_parity.mjs model.json parity.json -> JSON list of top-5
// indices. With a third argument, a JSON list of ban scorers: for each ban state, {scorer: suggested ban indices}.
import { readFileSync } from "node:fs";

import { suggestBans } from "../web/js/bans.js";
import { ORDER, otherSide } from "../web/js/draft.js";
import { prepare, rank } from "../web/js/model.js";

const [modelPath, statesPath, scorers] = process.argv.slice(2);
const model = prepare(JSON.parse(readFileSync(modelPath, "utf8")));
const { states } = JSON.parse(readFileSync(statesPath, "utf8"));

function bans(state) {
  const side = otherSide(ORDER[state.k].side);
  return Object.fromEntries(JSON.parse(scorers).map((x) => [x, suggestBans(model, state, side, x).map((r) => r.index)]));
}

const out = scorers
  ? states.filter((s) => s.state.is_ban).map((s) => bans(s.state))
  : states.map((s) => rank(model, s.state).map((r) => r.index));
process.stdout.write(JSON.stringify(out));
