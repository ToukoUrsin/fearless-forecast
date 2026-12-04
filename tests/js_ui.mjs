// Call the DOM-free Plan/Replay helpers in web/js. Usage: node js_ui.mjs < [[name, ...args], ...] -> JSON list of results.
import { readFileSync } from "node:fs";

import {
  actionResult, banWhy, chosenScorer, describeScorer, isScored, nextPickSlot, pickSlots, rivalState, selectionNote,
  suggestionRate,
} from "../web/js/bans.js";
import { allChampions } from "../web/js/champions.js";
import { ORDER, locks } from "../web/js/draft.js";
import {
  parseHash, planFromHash, planHash, proofFromHash, proofHash, replayFromHash, replayHash,
} from "../web/js/hash.js";
import { playerName, snapshotSim, whyFacts, whyLine } from "../web/js/model.js";
import { comfortOf, deck } from "../web/js/pool.js";
import { liveLine, reliabilityRows, reliabilityVerdict } from "../web/js/reliability.js";
import { impliedGame, nextGame, openingStep, replaceQuestion } from "../web/js/rules.js";
import {
  burnEnter, canonical, draftEnter, keepQuery, resolve, searchHits, takenLabel, unknownNote,
} from "../web/js/search.js";

// Every reason Plan can show from a series snapshot (ff/export.py snapshot_doc): for each champion, the facts of a
// pick by the first team and of a ban by it (naming the second team's players), with the lines they read as.
function snapshotReasons(doc) {
  const [own, opp] = doc.teams;
  const players = (t) => t.players.map((p) => ({ name: p.name, counts: p.counts, recent: p.recent, last: p.days_since }));
  const context = { as_of: doc.as_of, patch: doc.patch, patch_games: doc.patch_games,
    own: { name: "Own", banned: own.banned_30d }, opp: { name: "Rival", banned: opp.banned_30d } };
  const out = [];
  for (const is_ban of [false, true]) {
    const state = { is_ban, own: players(own), opp: players(opp), meta: doc.meta };
    for (let c = 0; c < doc.meta.pres.length; c++) {
      const facts = whyFacts(state, context, c);
      out.push({ facts, line: whyLine(facts, doc.as_of) });
    }
  }
  return out;
}

const CALLS = {
  burnEnter: (query, champions, scratched) => burnEnter(query, champions, new Set(scratched)),
  draftEnter: (query, champions, reasons) => draftEnter(query, champions, (name) => reasons[name] || ""),
  actionResult,
  isScored,
  takenLabel,
  keepQuery,
  impliedGame,
  nextGame,
  replaceQuestion,
  openingStep,
  liveLine,
  unknownNote,
  playerName,
  snapshotReasons,
  snapshotSim: (similarity) => snapshotSim(similarity).map((row) => [...row]),
  reliabilityRows,
  reliabilityVerdict: (reliability) => reliabilityVerdict(reliabilityRows(reliability)),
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
  locks: (players, draft, side, sim, roles = [], fixed = []) =>
    [...locks(players, draft, side, sim, roles, new Map(fixed))].map(([p, c]) => [p.name, c]),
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
