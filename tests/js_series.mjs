// Call the DOM-free Series helpers in web/js (forecast.js, prep.js, the series URL in hash.js) for
// tests/test_js_series.py. Usage: node js_series.mjs < [[name, ...args], ...] -> JSON list of results.
import { readFileSync } from "node:fs";

import {
  columnTally, columns, defaultSeries, goneLine, hasLanded, pickedLine, seriesTally, stageAt, steps, takeAway, takeLine,
} from "../web/js/forecast.js";
import { parseHash, seriesFromHash, seriesHash } from "../web/js/hash.js";
import { prepRows, prepVerdict } from "../web/js/prep.js";

// For each step of the on-load moment: which columns are filled and which have landed.
function timeline(doc) {
  const cols = columns(doc, "opp");
  return Array.from({ length: steps(cols) + 1 }, (_, step) => {
    const stage = stageAt(cols, step);
    return { filled: stage.filled, landed: cols.map((_, i) => hasLanded(cols, i, stage)) };
  });
}

const CALLS = {
  columns,
  tally: (doc, which) => seriesTally(columns(doc, which)),
  tallyPrefix: (doc, which, count) => {
    const cols = columns(doc, which);
    return seriesTally(cols.slice(0, count), cols);
  },
  columnTallies: (doc, which) => columns(doc, which).map(columnTally),
  defaultSeries,
  timeline,
  takeAway,
  takeLine,
  pickedLine,
  goneLine,
  seriesHash,
  series: (hash) => seriesFromHash(parseHash(hash).raw),
  route: (hash) => parseHash(hash).route,
  prepRows,
  prepVerdict: (series, group) => prepVerdict(prepRows(series, group)),
};

const calls = JSON.parse(readFileSync(0, "utf8"));
process.stdout.write(JSON.stringify(calls.map(([name, ...args]) => CALLS[name](...args) ?? null)));
