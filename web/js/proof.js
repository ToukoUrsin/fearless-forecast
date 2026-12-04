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
const MIN_W = 300;
const LABEL_W = 92;
const VALUE_W = 54;
const BAR_H = 14;
const ROW_H = 64;
const AXIS_H = 28;
const TICK = 25;

let root = null;
let scope = "test";
let numbers = null;
let drawnWidth = 0;
const resize = new ResizeObserver(redraw);

export async function mount(section) {
  root = section;
  resize.observe(root);
  await start();
}

async function start() {
  try {
    numbers = await loadNumbers();
    render();
  } catch {
    root.replaceChildren(heading(), notice(LOAD_FAILED, start));
  }
}

function heading() {
  return el("header", { class: "screen-head" }, el("h2", { id: "proof-title", tabindex: "-1", text: "How often it calls it" }));
}

// The headline: how many points the forecast's top 5 beats the best simple ranking by, over all actions in scope.
function headline(row) {
  const diff = Math.round((row.model.top5 - row.best_naive.top5) * 10) / 10;
  const sign = diff < 0 ? "\u2212" : "+";
  return el("p", { class: "tally" },
    el("span", { class: "tally-figure" }, el("strong", { class: "tally-n", text: `${sign}${Math.abs(diff).toFixed(1)}` }),
      el("span", { class: "tally-of", text: " points" })),
    el("span", { class: "tally-caption" },
      el("span", { class: "tally-line", text: "over the best simple ranking, top\u00a05" }),
      el("span", { class: "tally-note", text: `${row.model.top5.toFixed(1)}% vs ${row.best_naive.top5.toFixed(1)}%, ${row.n.toLocaleString("en-GB")}\u00a0actions` })));
}

function render() {
  const slices = numbers[scope];
  const all = numbers.test.all;
  const shortlist = numbers.settings.shortlist;
  const head = heading();
  head.classList.add("has-tally");
  head.append(headline(slices.all),
    el("p", { class: "screen-meta", text: "Share of real bans and picks that landed in the forecast's top 5, on drafts the model never saw." }));
  root.replaceChildren(head,
    el("div", { class: "pills segmented", role: "group", "aria-label": "Which drafts" },
      Object.entries(SCOPES).map(([key, label]) => el("button", {
        class: "pill", type: "button", "aria-pressed": String(key === scope), onclick: () => { scope = key; render(); },
      }, label))),
    legend(),
    chart(slices),
    el("div", { class: "prose" },
      el("p", { text: `What it predicts: before every ban and pick of a Fearless draft, the forecast ranks a ${shortlist}-champion shortlist of what is still available to the acting team, after the champions burned in earlier games of the series and those already banned or picked in this game. A call counts when the real champion is in its top 5. On the 2026 drafts the real choice was on the ${shortlist}-champion shortlist ${numbers.shortlist_recall.toFixed(1)}% of the time.` }),
      el("p", { text: `How it was tested: the model learned from 2025 drafts only (settings chosen by training on ${numbers.settings.splits.train} and checking on ${numbers.settings.splits.validation}, then retrained on both). It was then scored once on every 2026 draft action in LEC and LCS, including LCS Promotion: ${all.n.toLocaleString("en-GB")} of them in ${numbers.data.forecast_games.test} games, none seen in training. Each forecast uses only games played before that draft.` }),
      el("p", { text: `What it is compared with: simple rankings a coach could make by hand: ${Object.values(BASELINES).join("; ")}. The outlined bar is whichever of these scored best on that row, chosen after the fact, which flatters the baseline.` })),
    el("p", { class: "source" }, el("a", { href: REPO, rel: "noopener" }, "How it works / source", icon("out")),
      el("a", { href: "built.html" }, "How it was built")));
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

function chartWidth() {
  return Math.round(Math.max(MIN_W, root.clientWidth));
}

function redraw() {
  const figure = root && root.querySelector(".figure");
  if (!figure || root.hidden || chartWidth() === drawnWidth) return;
  figure.replaceWith(chart(numbers[scope]));
}

// The axis stops at the first 25% step that leaves room for the longest bar.
function axisMax(slices) {
  const top = Math.max(...ROWS.flatMap(([key]) => [slices[key].model.top5, slices[key].best_naive.top5]));
  return Math.min(100, Math.ceil((top + 5) / TICK) * TICK);
}

// Drawn at the width it is shown at, so its text stays at the data size on a phone.
function chart(slices) {
  const width = chartWidth();
  const rowsH = ROWS.length * ROW_H;
  const height = rowsH + AXIS_H;
  const plot = width - LABEL_W - VALUE_W;
  const max = axisMax(slices);
  const node = svg("svg", { class: "chart", viewBox: `0 0 ${width} ${height}`, width, height, role: "img",
    "aria-label": ROWS.map(([key, label]) => describe(label, slices[key])).join(". ") });
  for (let tick = 0; tick <= max; tick += TICK) {
    const x = LABEL_W + (plot * tick) / max;
    node.append(svg("line", { class: "tick", x1: x, x2: x, y1: 0, y2: rowsH }),
      svg("text", { class: "tick-label", x, y: rowsH + 18, "text-anchor": tick ? "middle" : "start" }, `${tick}%`));
  }
  ROWS.forEach(([key, label], i) => {
    const row = slices[key];
    const y = i * ROW_H + 10;
    node.append(svg("text", { class: "row-label", x: 0, y: y + BAR_H - 2 }, label),
      svg("text", { class: "row-n", x: 0, y: y + BAR_H * 2 + 4 }, `n = ${row.n.toLocaleString("en-GB")}`));
    bar(node, y, row.model.top5, "bar-model", plot * (100 / max));
    bar(node, y + BAR_H + 6, row.best_naive.top5, "bar-naive", plot * (100 / max));
  });
  drawnWidth = width;
  return el("figure", { class: "figure" }, node);
}

// scale: the width in px that 100% would take.
function bar(parent, y, value, cls, scale) {
  const w = (scale * value) / 100;
  parent.append(svg("rect", { class: cls, x: LABEL_W, y, width: Math.max(w, 1), height: BAR_H }),
    svg("text", { class: "bar-value", x: LABEL_W + w + 6, y: y + BAR_H - 2 }, `${value.toFixed(1)}%`));
}

function describe(label, row) {
  return `${label}: forecast ${row.model.top5}%, best simple ranking ${row.best_naive.top5}%, ${row.n} actions`;
}
