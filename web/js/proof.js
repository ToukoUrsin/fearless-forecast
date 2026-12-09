// Proof: the linter's own numbers first (the ban reranker behind LIKELY_BAN against the series' own ban sheet, REPEAT_BAN
// against a same-size meta list, the by-evidence buckets), then, under "Earlier work: the series forecast", the measured top-5 hit rate of the forecast on
// held-out 2026 drafts with its 95% intervals, the series prep lists and the ban suggestion's backtest. The "Cloud9
// Kia's opponents" toggle is in the URL. Every figure is read from numbers.json.

import { chosenScorer, describeScorer, selectionNote } from "./bans.js";
import { loadNumbers } from "./data.js";
import { bestSimpleList, runwayRateText } from "./lint.js";
import { rerankHeadline } from "./ban-rerank.js";
import { C9_SLICE, parseHash, proofFromHash, proofHash } from "./hash.js";
import { GROUPS, prepRows, prepVerdict } from "./prep.js";
import { KS, liveLine, reliabilityRows, reliabilityVerdict } from "./reliability.js";
import { LOAD_FAILED, el, icon, notice } from "./ui.js";

const REPO = "https://github.com/ToukoUrsin/fearless-forecast";
const SVG = "http://www.w3.org/2000/svg";
const ROWS = [["all_g1", "Game 1"], ["all_g2", "Game 2"], ["all_g3+", "Games 3+"], ["all", "All games"]];
const SCOPES = { test: "Every LEC and LCS team", cloud9_opponents: "Cloud9 Kia's opponents" };
const SLICE_OF = { test: "", cloud9_opponents: C9_SLICE };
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
  scope = scopeFromUrl();
  if (numbers) render();
  else await start();
}

// Back, forward or an edited link: show the slice the URL names.
export function hashChanged() {
  const wanted = scopeFromUrl();
  if (!numbers || wanted === scope) return;
  scope = wanted;
  render();
}

function scopeFromUrl() {
  return proofFromHash(parseHash(location.hash).raw).slice === C9_SLICE ? "cloud9_opponents" : "test";
}

function chooseScope(key) {
  scope = key;
  const hash = proofHash({ slice: SLICE_OF[key] });
  if (location.hash !== hash) history.pushState(null, "", hash);
  render();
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
  return el("header", { class: "screen-head" }, el("h2", { id: "proof-title", tabindex: "-1", text: "How often the checks come true" }));
}

const EARLIER = "Earlier work: the series forecast";

// The linter's headline: REPEAT_BAN's came-true rate against the best same-size simple list, the gap, each with its interval.
function lintHeadline(lint) {
  const repeat = lint.methods.repeat_ban;
  const best = bestSimpleList(lint.methods);
  const diff = best && lint.differences?.[`repeat_ban_vs_${best.key}`];
  return el("div", { class: "headline" },
    el("p", { class: "tally" },
      el("span", { class: "tally-figure" }, el("strong", { class: "tally-n", text: `${repeat.precision.toFixed(1)}%` })),
      el("span", { class: "tally-caption" },
        el("span", { class: "tally-line", text: "of repeat-ban warnings came true" }), ci(repeat.ci95))),
    el("dl", { class: "figures" },
      best ? figure(`Best simple list (${best.label})`, `${best.precision.toFixed(1)}%`, best.ci95) : null,
      diff ? figure("Difference", `${signed(diff.points)} points`, diff.ci95, pointsRange) : null,
      figure("Warnings", repeat.warned.toLocaleString("en-GB"))));
}

// Task 29's headline (numbers.json lint.ban_rerank): the reranker's 5-name list against the series' own ban sheet, in points.
function rerankTally(numbers) {
  const block = numbers.lint?.ban_rerank;
  const five = block?.by_k?.["5"];
  const diff = five?.differences?.rerank_vs_sheet;
  if (!diff?.recall_ci95) return null;
  return el("div", { class: "headline rerank-headline" },
    el("p", { class: "tally" },
      el("span", { class: "tally-figure" }, el("strong", { class: "tally-n rerank-n", text: signed(diff.recall_points) }),
        el("span", { class: "tally-of", text: " points" })),
      el("span", { class: "tally-caption" },
        el("span", { class: "tally-line", text: "more of the opponent's phase-1 bans than their own ban sheet, 5 names" }),
        ci(diff.recall_ci95, pointsRange))),
    el("dl", { class: "figures" },
      figure("Ban reranker", `${five.lists.rerank.recall.toFixed(1)}%`, five.lists.rerank.recall_ci95),
      figure("Series' own ban sheet", `${five.lists.sheet.recall.toFixed(1)}%`, five.lists.sheet.recall_ci95),
      figure("Held-out team-games", count(block.team_games))));
}

function signed(x) {
  return `${x < 0 ? "\u2212" : "+"}${Math.abs(x).toFixed(1)}`;
}

function pointsRange([lo, hi]) {
  return `${signed(lo)} to ${signed(hi)}`;
}

// "95% interval 53.6-55.8", small Ink-2 text under a figure; nothing when the number has no interval.
function ci(range, format = (r) => `${r[0].toFixed(1)}-${r[1].toFixed(1)}`) {
  return range ? el("span", { class: "ci", text: `95% interval ${format(range)}` }) : "";
}

// The headline: how many points the forecast's top 5 beats the best simple ranking by, over all actions in scope,
// each figure with its 95% interval; under them, live: the rate with players guessed as the app does live ("" none).
function headline(row, live) {
  const diff = Math.round((row.model.top5 - row.best_naive.top5) * 10) / 10;
  const range = row.ci95 || {};
  return el("div", { class: "headline" },
    el("p", { class: "tally" },
      el("span", { class: "tally-figure" }, el("strong", { class: "tally-n", text: signed(diff) }),
        el("span", { class: "tally-of", text: " points" })),
      el("span", { class: "tally-caption" },
        el("span", { class: "tally-line", text: "over the best simple ranking, top\u00a05" }),
        ci(range.difference_top5, pointsRange))),
    el("dl", { class: "figures" },
      figure("Forecast", `${row.model.top5.toFixed(1)}%`, range.model_top5),
      figure("Best simple ranking", `${row.best_naive.top5.toFixed(1)}%`, range.best_naive_top5),
      figure("Actions", row.n.toLocaleString("en-GB"))),
    live ? el("p", { class: "tally-note live-line", text: live }) : null);
}

function figure(label, value, range, format) {
  return el("div", { class: "figure-stat" }, el("dt", { text: label }), el("dd", {}, el("span", { class: "figure-n", text: value }), ci(range, format)));
}

function render() {
  const slices = numbers[scope];
  const all = numbers.test.all;
  const shortlist = numbers.settings.shortlist;
  const head = heading();
  const live = scope === "test" ? liveLine(numbers.live_assignment) : "";
  const lint = numbers.lint && numbers.lint.methods ? numbers.lint : null;
  const rerank = rerankTally(numbers);
  if (rerank) head.classList.add("has-tally");
  // One headline per screen head: the grid puts the figure on the right and the sentence on the left.
  if (rerank) head.append(rerank, el("p", { class: "screen-meta rerank-sentence", text: rerankHeadline(numbers) }));
  const lintMeta = (lint) => el("p", { class: "screen-meta", text: `${rerank ? "REPEAT_BAN: share" : "Share"} of the linter's repeat-ban warnings where the opponent really banned that champion in phase 1, on ${lint.team_games.toLocaleString("en-GB")} team-games of ${lint.series} 2026 series, against the best simple list of the same size.` });
  let lintHead = "";
  if (lint && rerank) {
    lintHead = el("div", { class: "screen-head has-tally lint-tally" }, lintHeadline(lint), lintMeta(lint));
  } else if (lint) {
    head.classList.add("has-tally");
    head.append(lintHeadline(lint), lintMeta(lint));
  }
  root.replaceChildren(head,
    lintHead,
    rerankBlock(numbers.lint),
    lintBlock(lint),
    evidenceBlock(lint),
    runwayBlock(lint),
    inSeriesBlock(lint),
    forecastSheetBlock(lint),
    offPoolBlock(lint),
    pressureBlock(lint),
    el("section", { class: "earlier-work", "aria-labelledby": "earlier-title" },
      el("h3", { class: "earlier-head", id: "earlier-title", text: EARLIER }),
      el("p", { class: "form-sub", text: "Before the linter, this project was a series forecast. Its measured numbers stay here." })),
    el("div", { class: "screen-head has-tally earlier-tally" }, headline(slices.all, live),
      el("p", { class: "screen-meta", text: "Share of real bans and picks that landed in the forecast's top 5, on drafts the model never saw." })),
    reliabilityBlock(numbers.reliability),
    prepBlock(numbers.series),
    el("div", { class: "pills segmented", role: "group", "aria-label": "Which drafts" },
      Object.entries(SCOPES).map(([key, label]) => el("button", {
        class: "pill", type: "button", "aria-pressed": String(key === scope), onclick: () => chooseScope(key),
      }, label))),
    legend(),
    chart(slices),
    gamesThree(slices["all_g3+"]),
    banBlock(numbers.ban_suggestion),
    el("div", { class: "prose" },
      el("p", { text: `What it predicts: before every ban and pick of a Fearless draft, the forecast ranks a ${shortlist}-champion shortlist of what is still available to the acting team, after the champions burned in earlier games of the series and those already banned or picked in this game. A call counts when the real champion is in its top 5. On the 2026 drafts the real choice was on the ${shortlist}-champion shortlist ${numbers.shortlist_recall.toFixed(1)}% of the time.` }),
      el("p", { text: `How it was tested: the model learned from 2025 drafts only (settings chosen by training on ${numbers.settings.splits.train} and checking on ${numbers.settings.splits.validation}, then retrained on both). It was then scored once on every 2026 draft action in LEC and LCS, including LCS Promotion: ${all.n.toLocaleString("en-GB")} of them in ${numbers.data.forecast_games.test} games, none seen in training. Each forecast uses only games played before that draft.` }),
      el("p", { text: dataLine(numbers.data.feed) }),
      el("p", { text: "The 95% intervals come from 1,000 bootstrap resamples of whole games with a fixed seed: they show how far each figure could move with a different set of games." }),
      el("p", { text: `What it is compared with: simple rankings a coach could make by hand: ${Object.values(BASELINES).join("; ")}. The outlined bar is whichever of these scored best on that row, chosen after the fact, which flatters the baseline.` })),
    el("p", { class: "source" }, el("a", { href: REPO, rel: "noopener" }, "How it works / source", icon("out")),
      el("a", { href: "built.html" }, "How it was built")),
    el("p", { class: "quiet-link" }, el("a", { href: "#series", text: EARLIER })));
}

// REPEAT_BAN by evidence: banned in k of the n earlier games. Buckets with at least by_evidence_min warnings are the
// ones a warning quotes; smaller ones quote the overall rate.
function evidenceBlock(lint) {
  const rows = lint && lint.by_evidence;
  if (!rows || !rows.length) return "";
  const min = lint.by_evidence_min;
  return el("section", { class: "ban-proof lint-proof proof-evidence", "aria-labelledby": "lint-evidence-title" },
    el("h3", { class: "form-head", id: "lint-evidence-title", text: "Repeat bans by evidence" }),
    el("p", { class: "form-sub", text: `A warning for a champion the opponent banned in k of the n earlier games of the series. A warning quotes its own row when the row has at least ${min} warnings, else the overall rate.` }),
    el("div", { class: "rel-scroll" }, el("table", { class: "ban-table" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col", text: "Banned in" }), el("th", { scope: "col", text: "Came true" }),
        el("th", { scope: "col", text: "Rate" }), el("th", { scope: "col", text: "95% interval" }))),
      el("tbody", {}, rows.map((row) => el("tr", { class: row.warned >= min ? "" : "is-thin" },
        el("th", { scope: "row", text: `${row.k} of ${row.n}` }),
        el("td", { text: `${row.came_true} of ${row.warned}` }),
        el("td", { text: row.precision === null ? "—" : `${row.precision.toFixed(1)}%` }),
        el("td", { class: "ci", text: sized(row.warned, row.ci95) })))))));
}

// Intervals on fewer than MIN_SHOWN observations say nothing useful ("0 of 2" gives 0.0-0.0%): they read "n too small".
const MIN_SHOWN = 10;

function interval(range) {
  return range ? `${range[0].toFixed(1)}–${range[1].toFixed(1)}%` : "—";
}

function sized(n, range) {
  return n < MIN_SHOWN ? "n too small" : interval(range);
}

function pct(value) {
  return value === null || value === undefined ? "—" : `${value.toFixed(1)}%`;
}

function count(n) {
  return Number(n).toLocaleString("en-GB");
}

function rateTable(head, rows) {
  return el("div", { class: "rel-scroll" }, el("table", { class: "ban-table" },
    el("thead", {}, el("tr", {}, head.map((text) => el("th", { scope: "col", text })))),
    el("tbody", {}, rows.map(([label, hits, n, rate, range]) => el("tr", { class: n < MIN_SHOWN ? "is-thin" : "" },
      el("th", { scope: "row", text: label }), el("td", { text: `${count(hits)} of ${count(n)}` }),
      el("td", { text: pct(rate) }), el("td", { class: "ci", text: sized(n, range) }))))));
}

function gapLine(label, difference, shown, n) {
  if (!difference || difference.points === null || difference.points === undefined || !difference.ci95) {
    return el("p", { class: "figure-line", text: `${label}: n too small, not shown.` });
  }
  const verdict = shown ? "the interval excludes zero" : "the interval includes zero, so a difference is not shown";
  return el("p", { class: "figure-line", text: `${label}: ${signed(difference.points)} points; 95% interval ${pointsRange(difference.ci95)}; ${verdict}${n ? ` (n=${count(n)})` : ""}.` });
}

// Task 25's pre-registered checks (numbers.json lint.in_series, lint.off_pool_cost, lint.pressure): the protocol was
// written into ff/series_checks.py before the results were seen; each figure shows its n and 95% interval.
const IN_SERIES_ROWS = [["repeat_ban", "REPEAT_BAN"], ["previous_game", "Previous game's bans only"], ["all_bans", "Every earlier ban, both phases"]];

function inSeriesBlock(lint) {
  const block = lint && lint.in_series;
  if (!block || !block.methods) return "";
  const rows = (methods) => IN_SERIES_ROWS.filter(([key]) => methods[key]).map(([key, label]) =>
    [label, methods[key].came_true, methods[key].warned, methods[key].precision, methods[key].ci95]);
  const three = block.games_3_plus;
  const gaps = (part) => IN_SERIES_ROWS.slice(1).map(([key, label]) => gapLine(`REPEAT_BAN vs ${label.toLowerCase()}`,
    part.differences?.[`repeat_ban_vs_${key}`], part.differences?.[`repeat_ban_vs_${key}`]?.ci95?.[0] > 0));
  return el("section", { class: "ban-proof lint-proof proof-in-series", "aria-labelledby": "lint-in-series-title" },
    el("h3", { class: "form-head", id: "lint-in-series-title", text: "Repeat bans against in-series lists" }),
    el("p", { class: "form-sub", text: `The same warnings against lists built only from this series' earlier games, each flagging the same number of champions: ${count(block.team_games)} team-games from ${block.series} 2026 series (games 2+). A hit is a phase-1 ban by the opponent in the current game. Intervals resample whole series.` }),
    rateTable(["List", "Came true", "Precision", "95% interval"], rows(block.methods)),
    ...gaps(block),
    three ? el("p", { class: "form-sub", text: `Games 3+: ${count(three.team_games)} team-games from ${three.series} series.` }) : "",
    three ? rateTable(["List", "Came true", "Precision", "95% interval"], rows(three.methods)) : "",
    ...(three ? gaps(three) : []));
}

// Task 27's pre-registered check (numbers.json lint.forecast_vs_sheet, ff/forecast_sheet.py): did the ban forecast's top k
// name more of the opponent's next-game phase-1 bans than the coach's in-series ban sheet? Recall with n and 95% intervals.
const SHEET_ROWS = [["forecast", "Ban forecast"], ["sheet", "Ban sheet (their bans earlier in the series)"],
  ["sheet_padded", "Ban sheet, padded from their last 10 games"], ["union", "Sheet and forecast together"],
  ["sheet_phase1_first", "Ban sheet, phase-1 bans first (added after the first run)"]];
const KS_SHEET = ["3", "5"];
const SHEET_GAPS = [["forecast_vs_sheet", "Forecast vs ban sheet"], ["forecast_vs_sheet_padded", "Forecast vs padded sheet"],
  ["union_vs_sheet", "Sheet and forecast vs sheet alone"], ["forecast_vs_sheet_phase1_first", "Forecast vs phase-1-first sheet (not pre-registered)"]];

function forecastSheetBlock(lint) {
  const block = lint && lint.forecast_vs_sheet;
  if (!block || !block.by_k) return "";
  const part = (report, k) => {
    const entry = report.by_k?.[k];
    if (!entry) return [];
    const rows = SHEET_ROWS.filter(([key]) => entry.lists[key]).map(([key, label]) => {
      const list = entry.lists[key];
      return [`${label}${key === "union" ? ` (up to ${2 * k} names)` : ""}`, list.hits, report.phase1_bans, list.recall, list.recall_ci95];
    });
    const gaps = SHEET_GAPS.filter(([key]) => entry.differences[key]).map(([key, label]) => {
      const gap = entry.differences[key];
      return gapLine(label, { points: gap.recall_points, ci95: gap.recall_ci95 }, gap.recall_ci95[0] > 0 || gap.recall_ci95[1] < 0);
    });
    const verdict = entry.forecast_wins
      ? `At ${k} names the pre-registered rule holds: the forecast beats both sheets, with intervals above zero.`
      : `At ${k} names the pre-registered rule does not hold: no win is claimed.`;
    return [el("h4", { class: "form-sub", text: `Top ${k}` }),
      rateTable(["List", "Phase-1 bans named", "Recall", "95% interval"], rows), ...gaps,
      el("p", { class: "figure-line", text: verdict })];
  };
  const three = block.games_3_plus;
  return el("section", { class: "ban-proof lint-proof proof-forecast-sheet", "aria-labelledby": "lint-forecast-sheet-title" },
    el("h3", { class: "form-head", id: "lint-forecast-sheet-title", text: "Earlier check (task 27): the old ban forecast against a count-first ban sheet" }),
    replacedNote(lint),
    el("p", { class: "form-sub", text: `Before each game, which champions will the opponent ban in phase 1? The forecast's top k (trained on 2025 only, using games before this one) against the champions the opponent banned earlier in the series, most often first: ${count(block.team_games)} team-games from ${block.series} 2026 LCS and LEC series (games 2+, both teams), ${count(block.phase1_bans)} phase-1 bans. Recall is the share of those bans each list named. Intervals resample whole series (1,000 resamples). The phase-1-first sheet was added after the first run, because the registered sheet breaks ties by name; it is not part of the win rule.` }),
    ...KS_SHEET.flatMap((k) => part(block, k)),
    three ? el("p", { class: "form-sub", text: `Games 3+: ${count(three.team_games)} team-games from ${three.series} series.` }) : "",
    ...(three ? KS_SHEET.flatMap((k) => part(three, k)) : []));
}

// Task 29 replaced the forecast in the linter: against the fixed sheet (phase-1 count first, padded) its edge shrinks.
function replacedNote(lint) {
  const gap = lint?.ban_rerank?.by_k?.["5"]?.differences?.forecast_vs_sheet;
  const three = lint?.ban_rerank?.by_k?.["3"]?.differences?.forecast_vs_sheet;
  const text = gap?.recall_ci95
    ? `The linter no longer shows this forecast. Against the fixed ban sheet above (phase-1 count first, padded to 5), its top 5 is ${signed(gap.recall_points)} points (95% interval ${pointsRange(gap.recall_ci95)})${three?.recall_ci95 ? ` and its top 3 ${signed(three.recall_points)} points (${pointsRange(three.recall_ci95)})` : ""}; the reranker replaced it.`
    : "The linter no longer shows this forecast; the ban reranker replaced it.";
  return el("p", { class: "form-sub proof-replaced", text });
}

function offPoolBlock(lint) {
  const block = lint && lint.off_pool_cost;
  if (!block || !block.any_player) return "";
  const any = block.any_player;
  const low = block.down_to_one_or_zero;
  return el("section", { class: "ban-proof lint-proof proof-off-pool", "aria-labelledby": "lint-off-pool-title" },
    el("h3", { class: "form-head", id: "lint-off-pool-title", text: "What an off-pool pick costs" }),
    el("p", { class: "form-sub", text: `Win rate of teams where a player picked a champion with 0 stage games for them before the series, against teams where nobody did: ${count(block.team_games)} team-games from ${block.series} 2026 series. This is an association, not a cause: teams that go off-pool may be weaker for other reasons.` }),
    rateTable(["Team-games", "Won", "Win rate", "95% interval"], [
      ["A player off-pool", any.with.hits, any.with.n, any.with.rate, any.with.ci95],
      ["Nobody off-pool", any.without.hits, any.without.n, any.without.rate, any.without.ci95]]),
    gapLine("Off-pool vs not", any.difference, any.shown),
    low ? el("p", { class: "form-sub", text: `Players down to 1 or 0 pool champions (POOL_RUNWAY warned): ${count(low.player_games)} player-games.` }) : "",
    low ? rateTable(["Player-games", "Won", "Win rate", "95% interval"], [
      ["Went off-pool", low.with.hits, low.with.n, low.with.rate, low.with.ci95],
      ["Stayed in pool", low.without.hits, low.without.n, low.without.rate, low.without.ci95]]) : "",
    low ? gapLine("Off-pool vs in pool, down to 1-0", low.difference, low.shown) : "");
}

function pressureBlock(lint) {
  const block = lint && lint.pressure;
  if (!block || !block.one_left) return "";
  const one = block.one_left;
  const open = one.picked_it_when_open;
  const byBan = one.off_pool_by_ban;
  return el("section", { class: "ban-proof lint-proof proof-pressure", "aria-labelledby": "lint-pressure-title" },
    el("h3", { class: "form-head", id: "lint-pressure-title", text: "Pressure bans: the opponent's last pool champion" }),
    el("p", { class: "form-sub", text: `PRESSURE_BAN suggests banning the last pool champion of an opponent player who has 1 left. On ${count(one.n)} such player-games in 2026 (games 2+), what happened to that champion:` }),
    rateTable(["Outcome", "Player-games", "Rate", "95% interval"], [
      ["Banned (either team)", one.banned.hits, one.banned.n, one.banned.rate, one.banned.ci95],
      ["Banned by the other team", one.banned_by_other_team.hits, one.banned_by_other_team.n, one.banned_by_other_team.rate, one.banned_by_other_team.ci95],
      ["Picked by that player", one.picked_it.hits, one.picked_it.n, one.picked_it.rate, one.picked_it.ci95],
      ["Picked by someone else", one.taken_by_other.hits, one.taken_by_other.n, one.taken_by_other.rate, one.taken_by_other.ci95],
      ...(open ? [["Picked by that player, when still open", open.hits, open.n, open.rate, open.ci95]] : []),
      ...(block.zero_left ? [["0 left: went off-pool", block.zero_left.hits, block.zero_left.n, block.zero_left.rate, block.zero_left.ci95]] : [])]),
    byBan ? rateTable(["Off-pool pick", "Player-games", "Rate", "95% interval"], [
      ["When the last champion was banned", byBan.with.hits, byBan.with.n, byBan.with.rate, byBan.with.ci95],
      ["When it was not", byBan.without.hits, byBan.without.n, byBan.without.rate, byBan.without.ci95]]) : "",
    byBan ? gapLine("Banned vs not", byBan.difference, byBan.shown) : "");
}

// POOL_RUNWAY's backtest: off-pool picks by players down to 1 or 0 pool champions, against same-size lists flagged by
// smallest pool and by latest game, and the off-pool rate of everyone not warned. The quoted sentence is the warning's own.
const RUNWAY_ROWS = [["smallest_pool", "Smallest pool"], ["latest_game", "Latest game"]];

function runwayBlock(lint) {
  const runway = lint && lint.runway;
  if (!runway || runway.warned === undefined) return "";
  const row = (label, n, hits, value, range) => el("tr", {}, el("th", { scope: "row", text: label }),
    el("td", { text: `${hits.toLocaleString("en-GB")} of ${n.toLocaleString("en-GB")}` }), el("td", { text: pct(value) }),
    el("td", { class: "ci", text: sized(n, range) }));
  const quoted = runwayRateText(lint).trim();
  const lines = Object.entries(runway.differences || {}).filter(([, value]) => value.points !== null).map(([key, value]) =>
    el("p", { class: "figure-line", text: `POOL_RUNWAY vs ${key.replace("runway_vs_", "").replace("_", " ")}: ${signed(value.points)} points; 95% interval ${value.ci95 ? pointsRange(value.ci95) : "—"}.` }));
  if (runway.lift && runway.lift.points !== null) {
    lines.push(el("p", { class: "figure-line", text: `Warned vs not warned: ${signed(runway.lift.points)} points; 95% interval ${runway.lift.ci95 ? pointsRange(runway.lift.ci95) : "—"}.` }));
  }
  const verdict = runway.warned < runway.min_warnings
    ? `Only ${runway.warned} warnings, under ${runway.min_warnings}: no result is claimed and the warning quotes no rate.`
    : runway.win_shown ? "Both differences are above zero with 95% confidence."
      : "A win over the simple lists is not shown: at least one difference's 95% interval includes zero or is below it.";
  return el("section", { class: "ban-proof lint-proof proof-runway", "aria-labelledby": "lint-runway-title" },
    el("h3", { class: "form-head", id: "lint-runway-title", text: "Pool runway: off-pool picks" }),
    el("p", { class: "form-sub", text: `Across ${runway.n_player_games.toLocaleString("en-GB")} player-games from ${runway.n_series} 2026 series (games 2+), a warning fires when a player has ${runway.max_left} or 0 pool champions left after Fearless burns and the opponent's repeat bans. A hit is an off-pool pick: a champion with fewer than 2 stage games for that player before the series. The simple lists flag the same number of player-games. Intervals resample whole series.` }),
    el("div", { class: "rel-scroll" }, el("table", { class: "ban-table" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col", text: "List" }), el("th", { scope: "col", text: "Off-pool" }),
        el("th", { scope: "col", text: "Rate" }), el("th", { scope: "col", text: "95% interval" }))),
      el("tbody", {}, row("POOL_RUNWAY", runway.warned, runway.off_pool, runway.precision, runway.ci95),
        ...RUNWAY_ROWS.map(([key, label]) => row(label, runway.lists[key].warned, runway.lists[key].off_pool, runway.lists[key].precision, runway.lists[key].ci95)),
        row("Not warned", runway.not_warned.n, runway.not_warned.off_pool, runway.not_warned.rate, runway.not_warned.ci95)))),
    ...lines,
    el("p", { class: "figure-line", text: verdict }),
    quoted ? el("p", { class: "form-sub runway-quote", text: `Each POOL_RUNWAY warning says: "${quoted}"` }) : "");
}

// Task 29 (numbers.json lint.ban_rerank, ff/ban_rerank.py): the ban reranker behind LIKELY_BAN against the series' own
// ban sheet and the forecast it replaced, recall at 3 and 5 names, paired differences in points, and the held-out hit
// rate per rank that LIKELY_BAN quotes.
const RERANK_ROWS = [["rerank", "Ban reranker (LIKELY_BAN)"], ["sheet", "Series' own ban sheet"], ["forecast", "Old ban forecast (replaced)"]];
const RERANK_GAPS = [["rerank_vs_sheet", "Reranker vs ban sheet"], ["rerank_vs_forecast", "Reranker vs old forecast"],
  ["forecast_vs_sheet", "Old forecast vs ban sheet"]];

function rerankBlock(lint) {
  const block = lint && lint.ban_rerank;
  if (!block || !block.by_k) return "";
  const part = (k) => {
    const entry = block.by_k[k];
    if (!entry) return [];
    const rows = RERANK_ROWS.filter(([key]) => entry.lists[key]).map(([key, label]) => {
      const list = entry.lists[key];
      return [label, list.hits, block.phase1_bans, list.recall, list.recall_ci95];
    });
    const gaps = RERANK_GAPS.filter(([key]) => entry.differences[key]).map(([key, label]) => {
      const gap = entry.differences[key];
      return gapLine(label, { points: gap.recall_points, ci95: gap.recall_ci95 }, gap.recall_ci95[0] > 0 || gap.recall_ci95[1] < 0);
    });
    return [el("h4", { class: "form-sub", text: `Top ${k}` }), rateTable(["List", "Phase-1 bans named", "Recall", "95% interval"], rows), ...gaps];
  };
  const ranks = (block.by_rank || []).map((row) => [`Rank ${row.rank}`, row.banned, row.n, row.rate, row.ci95]);
  const train = block.train || {};
  return el("section", { class: "ban-proof lint-proof proof-rerank", "aria-labelledby": "lint-rerank-title" },
    el("h3", { class: "form-head", id: "lint-rerank-title", text: "LIKELY_BAN: the ban reranker against the series' own ban sheet" }),
    el("p", { class: "form-sub", text: `Before each game 2+, which champions will the opponent ban in phase 1 (the first six bans)? The ban sheet is what an analyst keeps: the opponent's bans earlier in this series minus Fearless burns, phase-1 count first, padded with their bans from their last 10 games, then the 21-day meta. The reranker (LightGBM, draft data only) also reads who the planning team's players are and what they play; it was trained on ${count(train.team_games || 0)} team-games of 2025 only${train.early_stopping ? ` (${count(train.early_stopping.fit_team_games)} to fit, ${count(train.early_stopping.validation_team_games)} to choose when to stop, then refit on all)` : ""} and never tuned on 2026. Held out: ${count(block.team_games)} team-games from ${block.series} 2026 LCS and LEC series, ${count(block.phase1_bans)} phase-1 bans. Recall is the share of those bans each list named. Intervals resample whole series (paired, 2,000 resamples).` }),
    ...["5", "3"].flatMap(part),
    ranks.length ? el("h4", { class: "form-sub", text: "Each rank on its own (what LIKELY_BAN quotes)" }) : "",
    ranks.length ? rateTable(["Reranker rank", "Banned in phase 1", "Rate", "95% interval"], ranks) : "");
}

const LINT_METHODS = [
  ["repeat_ban", "REPEAT_BAN"], ["meta", "Meta ban list"], ["own_last10", "Opponent's last 10 games"],
  ["union", "Meta + last-10 union"],
];

function lintBlock(lint) {
  if (!lint || !lint.methods) return "";
  const methods = LINT_METHODS.map(([key, label]) => ({ key, label, ...lint.methods[key] }));
  const rate = (row) => row.precision === null ? "—" : `${row.precision.toFixed(1)}%`;
  const rows = methods.map((row) => el("tr", {}, el("th", { scope: "row", text: row.label }),
    el("td", { text: `${row.came_true} of ${row.warned}` }), el("td", { text: rate(row) }),
    el("td", { class: "ci", text: sized(row.warned, row.ci95) })));
  const comparisons = Object.entries(lint.differences || {}).map(([key, value]) => {
    const label = key.replace("repeat_ban_vs_", "REPEAT_BAN vs ").replace("own_last10", "last 10 games").replace("union", "meta + last-10 union");
    // A difference of two rates is in points: its interval is too ("+11.8 to +18.1", never "11.8–18.1%").
    return el("p", { class: "figure-line", text: `${label}: ${signed(value.points)} points; 95% interval ${value.ci95 ? pointsRange(value.ci95) : "—"}.` });
  });
  return el("section", { class: "ban-proof lint-proof", "aria-labelledby": "lint-proof-title" },
    el("h3", { class: "form-head", id: "lint-proof-title", text: "Repeat-ban warnings against simple lists" }),
    el("p", { class: "form-sub", text: `Across ${lint.team_games.toLocaleString("en-GB")} team-games from ${lint.series} 2026 series, a warning fires when the opponent used a phase-1 ban in at least half the earlier games, unless Fearless has burned that champion. The outcome is a phase-1 ban in the current game. Intervals resample whole series.` }),
    el("div", { class: "rel-scroll" }, el("table", { class: "ban-table" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col", text: "List" }), el("th", { scope: "col", text: "Came true" }),
        el("th", { scope: "col", text: "Precision" }), el("th", { scope: "col", text: "95% interval" }))),
      el("tbody", {}, rows))),
    ...comparisons);
}

// Games 3+ is where Fearless bites; its gap gets its own line with its interval.
function gamesThree(row) {
  if (!row || !row.ci95) return "";
  const diff = Math.round((row.model.top5 - row.best_naive.top5) * 10) / 10;
  return el("p", { class: "figure-line" }, `Games 3+: ${row.model.top5.toFixed(1)}% vs ${row.best_naive.top5.toFixed(1)}%, ${signed(diff)} points`,
    ci(row.ci95.difference_top5, pointsRange));
}

const VERDICT_TEXT = { wins: "ahead", ties: "level", loses: "behind" };

// Where it is reliable: on every 2026 action, each draft phase and beyond the staples, the forecast's top-1/3/5
// against the best simple ranking, with the 95% interval of the gap. Always all teams, whatever the toggle says.
function reliabilityBlock(reliability) {
  const rows = reliabilityRows(reliability);
  if (!rows.length) return "";
  const cell = (c) => el("td", { class: `rel-cell is-${c.verdict}` },
    el("span", { class: "rel-main" }, el("strong", { text: c.forecast }), el("span", { class: "rel-vs", text: ` vs ${c.simple}` })),
    el("span", { class: "rel-gap", text: `${c.difference} ${VERDICT_TEXT[c.verdict]}` }),
    el("span", { class: "ci", text: c.range }));
  return el("section", { class: "reliability", "aria-labelledby": "reliability-title" },
    el("h3", { class: "form-head", id: "reliability-title", text: "Where it is reliable" }),
    el("p", { class: "form-sub", text: "Every 2026 action, all teams: the forecast's hit rate (%) vs the best simple ranking's, the gap in points and its 95% interval." }),
    el("div", { class: "rel-scroll" }, el("table", { class: "rel-table" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }, el("span", { class: "visually-hidden", text: "Actions" })),
        ...KS.map((k) => el("th", { scope: "col", text: `Top ${k}` })))),
      el("tbody", {}, rows.map((row) => el("tr", { class: row.key === "all" ? "is-all" : "" },
        el("th", { scope: "row" }, el("span", { class: "rel-name", text: row.name }),
          el("span", { class: "games", text: [row.detail, `n = ${row.n.toLocaleString("en-GB")}`].filter(Boolean).join(" · ") })),
        ...row.cells.map(cell)))))),
    el("p", { class: "figure-line", text: reliabilityVerdict(rows) }),
    el("p", { class: "form-sub", text: `Beyond the staples: ${reliability.staples}. The best simple ranking is ${reliability.best_simple}, so it is flattered. ${reliability.verdict[0].toUpperCase()}${reliability.verdict.slice(1)}.` }));
}

// Series prep lists (numbers.json "series"): before game 1, a list of the K champions each team most likely picks in
// each game; how many of its real picks were on it, against the best simple list. Hidden until the numbers exist.
function prepBlock(series) {
  const groups = GROUPS.map(([key, label]) => ({ label, rows: prepRows(series, key) })).filter((g) => g.rows.length);
  if (!groups.length) return "";
  const k = series.headline_k;
  return el("section", { class: "reliability prep-proof", "aria-labelledby": "prep-proof-title" },
    el("h3", { class: "form-head", id: "prep-proof-title", text: "Series prep lists" }),
    el("p", { class: "form-sub", text: `Before game 1 of every 2026 series, a list of the ${k} champions each team is most likely to pick in each game. A hit is a real pick on that game's list. Against the best simple list for each row, chosen after the fact, which flatters it.` }),
    ...groups.map((g) => prepTable(g.label, g.rows)));
}

function prepTable(label, rows) {
  return el("div", { class: "prep-group" },
    el("p", { class: "col-head", text: label }),
    el("div", { class: "rel-scroll" }, el("table", { class: "rel-table" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }, el("span", { class: "visually-hidden", text: "Games" })),
        el("th", { scope: "col", text: "Forecast" }), el("th", { scope: "col", text: "Best simple list" }),
        el("th", { scope: "col", text: "Gap" }))),
      el("tbody", {}, rows.map((r) => el("tr", { class: r.key === "all" ? "is-all" : "" },
        el("th", { scope: "row" }, el("span", { class: "rel-name", text: r.name }),
          el("span", { class: "games", text: `${r.n.toLocaleString("en-GB")} team-games · ${r.series} series` })),
        el("td", {}, el("strong", { text: `${r.forecast}%` })),
        el("td", {}, el("span", { class: "rel-main", text: `${r.simple}%` }), el("span", { class: "games", text: r.simpleName })),
        el("td", { class: `rel-cell is-${r.verdict}` }, el("span", { class: "rel-gap", text: `${r.difference} ${r.word}` }),
          el("span", { class: "ci", text: r.range }))))))),
    el("p", { class: "figure-line", text: prepVerdict(rows) }));
}

function dataLine(feed) {
  const all = feed.all;
  const skipped = Object.entries(all.skipped).filter(([, n]) => n)
    .map(([why, n]) => `${n} with ${why === "unknown_team" ? "an unknown team" : "fewer than 18 draft actions"}`);
  const why = skipped.length ? `${skipped.join(" and ")} skipped` : "none skipped";
  return `The data: ${all.games_read.toLocaleString("en-GB")} games read from the GRID feed, ${why}, ${all.games_used.toLocaleString("en-GB")} used (2026: ${feed.test.games_read} read, ${feed.test.games_used} used).`;
}

const BAN_ROWS = [
  ["model", "Our suggestion"],
  ["best_simple", "Best simple suggestion"],
  ["recent_presence", "3 most present, last 14 days"],
];

// The ban suggestion's own backtest: on every 2026 ban turn, was one of the 3 picked by the opponent later?
function banBlock(bans) {
  if (!bans || !bans.all || !bans.all.n) return "";
  const cell = (entry) => el("td", {}, el("span", { class: "figure-n", text: `${entry.rate.toFixed(1)}%` }), ci(entry.ci95));
  const diff = bans.all.difference;
  const same = bans.scorer === bans.all.best_simple.baseline;
  const verdict = same
    ? "Ours is that simple list, so the two rows match by construction."
    : diff.ci95[0] > 0
      ? `Ours beats the best simple suggestion by ${diff.points.toFixed(1)} points.`
      : diff.ci95[1] < 0
        ? `Ours trails the best simple suggestion by ${Math.abs(diff.points).toFixed(1)} points.`
        : `Ours and the best simple suggestion are level within the noise: ${signed(diff.points)} points.`;
  return el("section", { class: "ban-proof", "aria-labelledby": "ban-proof-title" },
    el("h3", { class: "form-head", id: "ban-proof-title", text: "Ban suggestion" }),
    el("p", { class: "form-sub", text: `On every 2026 ban turn the app suggests ${bans.suggested} bans. ${describeScorer(chosenScorer({ ban_suggestion: bans }))} A hit when the opponent then picked one of them later in that game.` }),
    selectionLine(bans),
    el("table", { class: "ban-table" },
      el("thead", {}, el("tr", {}, el("th", { scope: "col" }, el("span", { class: "visually-hidden", text: "Suggestion" })),
        el("th", { scope: "col", text: `All teams (${bans.all.n.toLocaleString("en-GB")} turns)` }),
        el("th", { scope: "col", text: `Cloud9 Kia (${bans.cloud9.n} turns)` }))),
      el("tbody", {}, BAN_ROWS.map(([key, label]) => el("tr", {}, el("th", { scope: "row", text: label }), cell(bans.all[key]), cell(bans.cloud9[key]))))),
    el("p", { class: "figure-line" }, `${verdict} `, same ? "" : ci(diff.ci95, pointsRange)),
    el("p", { class: "form-sub", text: `The best simple suggestion is whichever simple pick ranking scored best, chosen after the fact (${BASELINES[bans.all.best_simple.baseline] || bans.all.best_simple.baseline}). The team's real ban was in our 3 on ${bans.all.real_ban_in_top3.rate.toFixed(1)}% of ban turns (Cloud9 Kia: ${bans.cloud9.real_ban_in_top3.rate.toFixed(1)}%).` }));
}

const SCORER_NAMES = {
  next_pick: "next-pick forecast",
  all_picks: "forecast of all their picks still to come",
  usual_plus_meta: "usual picks plus meta",
};

function scorerName(key) {
  if (SCORER_NAMES[key]) return SCORER_NAMES[key];
  return `${Math.round(Number(key.replace("mix_", "")) * 100)}% forecast, rest usual plus meta`;
}

// How the suggestion was chosen: every candidate's hit rate on the 2025 validation ban turns, never on 2026.
function selectionLine(bans) {
  const selection = bans.selection;
  if (!selection || !selection.n) return "";
  const rates = Object.entries(selection.rates).map(([key, r]) => `${scorerName(key)} ${r.toFixed(1)}%`).join("; ");
  return el("p", { class: "form-sub", text: `${selectionNote({ ban_suggestion: bans })} Chosen before 2026, on ${selection.n.toLocaleString("en-GB")} ban turns of late-2025 games, with a model trained only on earlier months: ${rates}. Picked: ${scorerName(selection.chosen)}.` });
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
