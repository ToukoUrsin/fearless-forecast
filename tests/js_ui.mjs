// Call the DOM-free Plan/Replay helpers in web/js. Usage: node js_ui.mjs < [[name, ...args], ...] -> JSON list of results.
import { readFileSync } from "node:fs";

import {
  banWhy, chosenScorer, describeScorer, nextPickSlot, pickSlots, rivalState, selectionNote, suggestionRate,
} from "../web/js/bans.js";
import { allChampions } from "../web/js/champions.js";
import { ORDER, locks } from "../web/js/draft.js";
import {
  parseHash, planFromHash, planHash, proofFromHash, proofHash, replayFromHash, replayHash,
} from "../web/js/hash.js";
import { whyLine } from "../web/js/model.js";
import { comfortOf, deck } from "../web/js/pool.js";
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
  locks: (players, draft, side, sim) => [...locks(players, draft, side, sim)].map(([p, c]) => [p.name, c]),
  whyLine,
  banWhy,
  nextPickSlot,
  pickSlots,
  rivalState,
  chosenScorer,
  describeScorer,
  suggestionRate,
  selectionNote,
  proof: (hash) => proofFromHash(parseHash(hash).raw),
  proofHash,
  deck: (player, champs, closed) => {
    const d = deck(player, champs, (c) => closed.includes(c));
    return { comfort: d.comfort.map((x) => champs[x.c]), others: d.others.map((x) => champs[x.c]), left: d.left, dry: d.dry };
  },
  comfortOf: (players, c, closed) => comfortOf(players, c, (j) => closed.includes(j)),
};

const calls = JSON.parse(readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify(calls.map(([name, ...args]) => CALLS[name](...args))));
