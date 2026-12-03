// Proof: the measured top-5 hit rate on held-out 2026 drafts, model against the best naive baseline.

import { loadNumbers } from "./data.js";
import { LOAD_FAILED, el, icon, notice } from "./ui.js";

const REPO = "https://github.com/ToukoUrsin/fearless-forecast";
const SVG = "http://www.w3.org/2000/svg";
const ROWS = [["all_g1", "Game 1"], ["all_g2", "Game 2"], ["all_g3+", "Games 3+"], ["all", "All games"]];
const SCOPES = { test: "Every LEC and LCS team", cloud9_opponents: "Cloud9 Kia's opponents" };
const BASELINES = {
  patch_presence: "how often each champion was picked or banned on the patch so far",
  recent_presence: "how often it was picked or banned in recent weeks",
  usual: "what the team usually bans, or what its players usually play",
  usual_plus_meta: "what the team usually does, blended with the patch meta",
  opp_players: "ban what the other side's players play",
};
const MIN_W = 320;
const MAX_W = 720;
const LABEL_W = 92;
const VALUE_W = 54;
const BAR_H = 14;
const ROW_H = 64;

let root = null;
let scope = "test";

export async function mount(section) {
  root = section;
  await start();
}

async function start() {
  try {
    render(await loadNumbers());
  } catch {
    root.replaceChildren(heading(), notice(LOAD_FAILED, start));
  }
}

function heading() {
  return el("header", { class: "screen-head" }, el("h2", { id: "proof-title", tabindex: "-1", text: "How often it calls it" }));
}

function render(numbers) {
  const slices = numbers[scope];
  const all = numbers.test.all;
  root.replaceChildren(heading(),
    el("p", { class: "screen-meta", text: "Share of real bans and picks that landed in the forecast's top 5, on drafts the model never saw." }),
    el("div", { class: "pills", role: "group", "aria-label": "Which drafts" },
      Object.entries(SCOPES).map(([key, label]) => el("button", {
        class: "pill", type: "button", "aria-pressed": String(key === scope), onclick: () => { scope = key; render(numbers); },
      }, label))),
    legend(),
    chart(slices),
    el("div", { class: "prose" },
      el("p", { text: `What it predicts: before every ban and pick of a Fearless draft, the forecast ranks every champion still available to the acting team, after the champions burned in earlier games of the series and those already banned or picked in this game. A call counts when the real champion is in its top 5.` }),
      el("p", { text: `How it was tested: the model learned from 2025 drafts only (settings chosen by training on ${numbers.settings.splits.train} and checking on ${numbers.settings.splits.validation}, then retrained on both). It was then scored once on every 2026 LEC and LCS draft action, ${all.n.toLocaleString("en-GB")} of them in ${numbers.data.forecast_games.test} games, none seen in training. Each forecast uses only games played before that draft.` }),
      el("p", { text: `What it is compared with: simple rankings a coach could make by hand: ${Object.values(BASELINES).join("; ")}. The outlined bar is whichever of these scored best on that row, chosen after the fact, which flatters the baseline.` })),
    el("p", { class: "source" }, el("a", { href: REPO, rel: "noopener" }, "How it works / source", icon("out"))));
}

function legend() {
  return el("p", { class: "legend" },
    el("span", { class: "key key-model" }, "Forecast"),
    el("span", { class: "key key-naive" }, "Best simple ranking"));
}

function svg(tag, attrs, text) {
  const node = document.createElementNS(SVG, tag);
  for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
  if (text !== undefined) node.textContent = text;
  return node;
}

// Drawn at the width it is shown at, so its text stays at the data size on a phone.
function chart(slices) {
  const width = Math.round(Math.min(MAX_W, Math.max(MIN_W, root.clientWidth)));
  const height = ROWS.length * ROW_H + 8;
  const plot = width - LABEL_W - VALUE_W;
  const node = svg("svg", { class: "chart", viewBox: `0 0 ${width} ${height}`, width, height, role: "img",
    "aria-label": ROWS.map(([key, label]) => describe(label, slices[key])).join(". ") });
  for (const tick of [0, 25, 50, 75, 100]) {
    const x = LABEL_W + (plot * tick) / 100;
    node.append(svg("line", { class: "tick", x1: x, x2: x, y1: 0, y2: height - 8 }));
  }
  ROWS.forEach(([key, label], i) => {
    const row = slices[key];
    const y = i * ROW_H + 10;
    node.append(svg("text", { class: "row-label", x: 0, y: y + BAR_H - 2 }, label),
      svg("text", { class: "row-n", x: 0, y: y + BAR_H * 2 + 4 }, `n = ${row.n.toLocaleString("en-GB")}`));
    bar(node, y, row.model.top5, "bar-model", plot);
    bar(node, y + BAR_H + 6, row.best_naive.top5, "bar-naive", plot);
  });
  return el("figure", { class: "figure" }, node);
}

function bar(parent, y, value, cls, plot) {
  const w = (plot * value) / 100;
  parent.append(svg("rect", { class: cls, x: LABEL_W, y, width: Math.max(w, 1), height: BAR_H }),
    svg("text", { class: "bar-value", x: LABEL_W + w + 6, y: y + BAR_H - 2 }, `${value.toFixed(1)}%`));
}

function describe(label, row) {
  return `${label}: forecast ${row.model.top5}%, best simple ranking ${row.best_naive.top5}%, ${row.n} actions`;
}
