// Score parity states with web/js/model.js. Usage: node js_parity.mjs model.json parity.json -> JSON list of top-5 indices.
import { readFileSync } from "node:fs";

import { prepare, rank } from "../web/js/model.js";

const [modelPath, statesPath] = process.argv.slice(2);
const model = prepare(JSON.parse(readFileSync(modelPath, "utf8")));
const { states } = JSON.parse(readFileSync(statesPath, "utf8"));
process.stdout.write(JSON.stringify(states.map((s) => rank(model, s.state).map((r) => r.index))));
