// Call the DOM-free Plan/Replay helpers in web/js. Usage: node js_ui.mjs < [[name, ...args], ...] -> JSON list of results.
import { readFileSync } from "node:fs";

import { allChampions } from "../web/js/champions.js";
import { ORDER, locks } from "../web/js/draft.js";
import { parseHash, planFromHash, planHash, replayFromHash, replayHash } from "../web/js/hash.js";
import { whyLine } from "../web/js/model.js";
import { burnEnter, canonical, resolve, searchHits } from "../web/js/search.js";

const CALLS = {
  burnEnter: (query, champions, scratched) => burnEnter(query, champions, new Set(scratched)),
  resolve,
  searchHits,
  canonical,
  allChampions,
  route: (hash) => parseHash(hash).route,
  plan: (hash) => planFromHash(parseHash(hash).raw),
  planHash,
  replay: (hash) => replayFromHash(parseHash(hash).raw),
  replayHash,
  order: () => ORDER,
  locks: (players, draft, side) => [...locks(players, draft, side)].map(([p, c]) => [p.name, c]),
  whyLine,
};

const calls = JSON.parse(readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify(calls.map(([name, ...args]) => CALLS[name](...args))));
