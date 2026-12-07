import { CLOUD9, loadForm, loadFormIndex, loadLintIndex, loadLintNext, loadLintSeries, loadModel, loadNumbers, loadTeams } from "./data.js";
import { applyPoolLines, bestSimpleList, seriesState, burnedChampions, championKey, championNames, clampPlayed, lint, lintNext, nextSeriesFacts,
  opponentHabit, parsePlan, poolLabel, poolRunway, pressureBans, realGames, recordedScope, remainingPools, repeatBans, sortDiagnostics, summary } from "./lint.js";
import { fillGame } from "./lint-fill.js";
import { forecastForm, forecastRate, forecastVsSheetText, formFile, formGame, hasForm, planForecasts } from "./lint-forecast.js";
import { prepare } from "./model.js";
import { heroState } from "./lint-hero.js";
import { cameTrue, endLabel, planHeading, seriesFormat, seriesSummary } from "./lint-walk.js";
import { lintFromHash, lintHash, parseHash, replayHash } from "./hash.js";
import { markPlayed, recordGameText, restorePlayed, setPickText, withHeader } from "./lint-text.js";
import { el, formatDate, notice, tile } from "./ui.js";

const ROLES = ["top", "jungle", "mid", "bot", "support"];
const DEMO_SERIES = "3000378";
const MAX_PLAN_BYTES = 20 * 1024;
const MAX_PLAN_LINES = 200;
const EMPTY_PLAN = "The plan is empty. Add a game line, or press Reset to the real series.";
const FORMAT_WORDS = { 3: "best-of-three", 5: "best-of-five" };
const NEXT_PREFIX = "next-";
// Typing in the plan re-lints after a pause, not on every key: one lint per burst of typing.
const INPUT_DELAY = 250;
let straps = null;

let root;
let view;
const s = { index: null, facts: null, numbers: null, series: "", target: 3, text: "", parsed: null,
  diagnostics: [], fallback: false, message: "", opened: null, query: "", played: null, warned: new Set(), warnedRoles: new Map(), timer: null,
  animation: null, animationTimer: null, request: 0, walked: [], walkFinished: false,
  forecast: null, forms: new Map(), formPending: new Set(), forecasts: new Map(), forecastLabel: "", forecastHidden: null,
  inputTimer: null, auto: null, replan: null };

export async function mount(section) {
  root = section;
  if (view) {
    await hashChanged();
    return;
  }
  await start();
}

// Leaving the Linter: the masthead goes back to its own wording (the Linter sets it to the open series' format).
export function pause() {
  setStrap(null);
}

function setStrap(bestOf) {
  const long = document.querySelector(".strap-long");
  const short = document.querySelector(".strap-short");
  if (!long || !short) return;
  straps ||= { long: long.textContent, short: short.textContent };
  const words = FORMAT_WORDS[bestOf];
  long.textContent = words ? straps.long.replace(/best-of-\w+/, words) : straps.long;
  short.textContent = words ? straps.short.replace(/best-of-\w+/, words) : straps.short;
}

export async function hashChanged() {
  if (!view) return;
  clearTimeout(s.inputTimer);
  s.inputTimer = null;
  const { route, raw } = parseHash(location.hash);
  if (route && route !== "lint") return;
  const hashState = lintFromHash(raw);
  const hasSeries = Object.hasOwn(raw, "series") && Boolean(hashState.series);
  const eligible = cloud9Series();
  if (hasSeries && !isKnownSeries(hashState.series)) {
    const fallback = defaultSeries(eligible);
    await chooseSeries(fallback.id, null, null, false, `Series ${hashState.series} was not found; opened the default series.`);
    return;
  }
  const wanted = lintFromHash(raw.series ? raw : { ...raw, series: encodeURIComponent(s.series) });
  if (wanted.series && wanted.series !== s.series) {
    await chooseSeries(wanted.series, wanted.game, wanted.plan || null, false);
    return;
  }
  if (wanted.game !== null) s.target = Math.min(lastGame(s.facts), wanted.game);
  if (wanted.plan && wanted.plan !== s.text) {
    s.played = null;
    s.text = wanted.plan;
    if (!restoreWalk()) trimWalk();
    savePlan(s.series, s.text);
    s.parsed = parsePlan(s.text);
    view.source.value = s.text;
    render();
    return;
  }
  if (Object.hasOwn(raw, "plan") && !wanted.plan) {
    const saved = readPlan(s.series);
    if (saved && saved !== s.text) {
      s.text = saved;
      s.parsed = parsePlan(s.text);
      view.source.value = s.text;
    }
  }
  s.parsed = parsePlan(s.text);
  render();
}

async function start() {
  root.replaceChildren(el("header", { class: "screen-head" }, el("h2", { id: "lint-title", tabindex: "-1", text: "Draft Linter" }),
    el("p", { class: "screen-meta", text: "Loading real series facts…" })));
  try {
    const [index, numbers] = await Promise.all([loadLintIndex(), loadNumbers().catch(() => null)]);
    s.index = index;
    s.numbers = numbers;
    const eligible = cloud9Series();
    if (!eligible.length) throw new Error("No 2026 Cloud9 Kia series with at least two games is available.");
    const raw = parseHash(location.hash).raw;
    const wanted = lintFromHash(raw);
    const requested = wanted.series || DEMO_SERIES;
    const picked = isKnownSeries(requested) ? { id: requested } : defaultSeries(eligible);
    await loadSeries(picked.id, wanted.game);
    buildView(eligible);
    s.message = wanted.series && wanted.series !== picked.id
      ? `Series ${wanted.series} was not found; opened the default series.` : "";
    // State lives in the URL hash only: the bare URL always opens the curated demo (LYON 3 Oct, game 3 with Vi), never a
    // session left in this browser. Browser storage only stands in for a plan too long for the hash (its plan= is empty),
    // and offers the last plan back as a link.
    const oversized = Boolean(wanted.series) && Object.hasOwn(raw, "plan") && !wanted.plan;
    const saved = readPlan(s.series);
    s.text = wanted.plan || (oversized ? saved : null) || autoPlan(s.target);
    s.resume = !wanted.plan && !oversized && saved && saved.trim() && saved !== s.text ? { series: s.series, text: saved } : null;
    s.parsed = parsePlan(s.text);
    view.source.value = s.text;
    render();
    scheduleLint(0);
    loadForecast(s.series);
  } catch (error) {
    root.replaceChildren(el("header", { class: "screen-head" }, el("h2", { id: "lint-title", text: "Draft Linter" })),
      notice(error.message || "The Linter data did not load. Check your connection and try again.", start));
  }
}

function cloud9Series() {
  return s.index.series.filter((row) => row.teams.includes(CLOUD9)).slice()
    .sort((a, b) => (b.date || "").localeCompare(a.date || "") || String(b.id).localeCompare(String(a.id)));
}

function nextTeams() {
  return s.index?.next || [];
}

function isNext(id) {
  return String(id || "").startsWith(NEXT_PREFIX);
}

function isKnownSeries(id) {
  return cloud9Series().some((row) => row.id === id)
    || (isNext(id) && nextTeams().some((team) => `${NEXT_PREFIX}${team.id}` === id));
}

function defaultSeries(eligible) {
  return eligible.find((row) => row.id === DEMO_SERIES) || eligible[0];
}

function defaultGame(facts) {
  const last = Math.max(0, ...(facts.games || []).map((game) => Number(game.number) || 0));
  return Math.max(1, Math.min(3, last || 1, seriesFormat(facts).bestOf));
}

// The last game a series can have: its real games once it has ended (a 3-1 never had a game 5), else its format.
function lastGame(facts) {
  const format = seriesFormat(facts);
  return format.ended ? Math.max(1, realGames(facts)) : format.bestOf;
}

async function loadSeries(id, target) {
  if (isNext(id)) {
    s.nextDoc ||= await loadLintNext();
    const team = nextTeams().find((row) => `${NEXT_PREFIX}${row.id}` === id);
    s.facts = nextSeriesFacts(s.nextDoc, team?.id ?? "").facts;
    if (!s.facts) throw new Error("Upcoming-series facts did not load.");
  } else s.facts = await loadLintSeries(id);
  s.series = id;
  s.target = Math.max(1, Math.min(lastGame(s.facts), target || defaultGame(s.facts)));
  s.played = null;
  s.auto = null;
  s.replan = null;
  s.warned = new Set();
  s.warnedRoles = new Map();
  s.fallback = false;
  s.opened = null;
  s.query = "";
  s.walked = [];
  s.walkFinished = false;
}

// save: false when the typed plan itself asked for the switch ("series next vs LYON" typed over a past series), so
// the series it was typed over keeps its own saved plan.
async function chooseSeries(id, target = null, plan = null, push = true, message = "", save = true) {
  if (!isKnownSeries(id)) return;
  clearTimeout(s.inputTimer);
  s.inputTimer = null;
  if (save) savePlan(s.series, s.text);
  s.request += 1;
  try {
    await loadSeries(id, target);
    s.message = message;
    s.resume = null;
    // Switching series inside the board brings back that series' last edited plan; only a fresh load (start) always
    // opens the demo, with that plan offered as a link.
    s.text = plan ?? readPlan(id) ?? autoPlan(s.target);
    s.parsed = parsePlan(s.text);
    view.source.value = s.text;
    writeHash(push);
    render();
    scheduleLint(0);
    loadForecast(id);
  } catch {
    view.note.textContent = "Series facts did not load; choose another series or try again.";
  }
}

// The forecast model, team form and the per-game form index load after the board; the board works without them.
// An auto-filled plan nobody has touched yet is filled again once the forecast is in, so it avoids FORECAST_BAN too.
async function loadForecast(series) {
  try {
    s.forecast ||= await Promise.all([loadModel(), loadTeams(), loadFormIndex().catch(() => ({}))])
      .then(([model, teams, forms]) => ({ model: prepare(model), teams, forms: forms || {} }));
    if (!isNext(series) && series === s.series) await loadGameForm(series, formGame(s.facts, current()));
  } catch {
    return;
  }
  forecastReady(series);
}

// A past series' forecast reads the form as of the plan's next game (ff/form_export.py). key -> doc, or null when the
// export has no form for that game: the forecast is then hidden, never read from the latest form (later games).
function formKey(series, game) {
  return `${series}-${game}`;
}

async function loadGameForm(series, game) {
  const key = formKey(series, game);
  if (s.forms.has(key) || s.formPending.has(key)) return;
  if (!hasForm(s.forecast?.forms, series, game)) {
    s.forms.set(key, null);
    return;
  }
  s.formPending.add(key);
  const doc = await loadForm(formFile(series, game)).catch(() => null);
  s.formPending.delete(key);
  s.forms.set(key, doc);
}

// A form diagnose() asked for and did not have yet: load it, then redraw (and refill an untouched auto plan).
async function requestForm(series, game) {
  const key = formKey(series, game);
  if (s.forms.has(key) || s.formPending.has(key)) return;
  await loadGameForm(series, game);
  forecastReady(series);
}

function forecastReady(series) {
  if (series !== s.series || !view) return;
  const fill = s.auto?.text === s.text ? "auto" : s.replan?.text === s.text ? "replan" : null;
  if (fill && !s.inputTimer) {
    const text = initialPlan(s.facts, s[fill].target, s[fill].options);
    if (text !== s.text) {
      s.text = text;
      s[fill] = { ...s[fill], text };
      s.parsed = parsePlan(s.text);
      view.source.value = s.text;
      savePlan(s.series, s.text);
      scheduleLint(0);
    }
  }
  render();
}

// The board's own default plan for game N; remembered so a later forecast can refill it while it is untouched.
function autoPlan(target, options = {}) {
  const text = initialPlan(s.facts, target, options);
  s.auto = { text, target, options };
  return text;
}

// Back and Forward over "Play the next real game": the walk (results, banner, finished state) is kept in history.state
// next to the plan text it belongs to, so Forward brings the "came true" banner back.
function walkState() {
  return { series: s.series, plan: s.text, walked: s.walked, played: s.played, walkFinished: s.walkFinished,
    warned: [...s.warned], warnedRoles: [...s.warnedRoles] };
}

function restoreWalk() {
  const state = history.state?.lintWalk;
  if (!state || state.series !== s.series || state.plan !== s.text) return false;
  s.walked = structuredClone(state.walked || []);
  s.played = state.played ?? null;
  s.walkFinished = Boolean(state.walkFinished);
  s.warned = new Set(state.warned || []);
  s.warnedRoles = new Map(state.warnedRoles || []);
  return true;
}

// Back over a played game: forget walk results the plan's played-through header no longer covers.
function trimWalk() {
  const through = parsePlan(s.text).playedThrough || 0;
  const kept = s.walked.filter((entry) => entry.game <= through);
  if (kept.length === s.walked.length) return;
  s.walked = kept;
  s.walkFinished = false;
}

// "Plan game N" restarts the plan at game N: games before it become the real draft (as far as the data goes), games the
// old plan had as played become plannable again, the coach's own planned games stay, and game N gets default picks if
// it has none. A history entry, so Back undoes it.
function selectGame(game) {
  if (!game || (game === s.target && !s.walkFinished)) return;
  flushInput();
  s.request += 1;
  const old = parsePlan(s.text);
  const oldThrough = clampPlayed(old, s.facts).playedThrough;
  s.target = game;
  const options = replanOptions(s.text, oldThrough);
  s.text = initialPlan(s.facts, game, options);
  // The new game's form may still be loading: refill the auto-filled roles once it is in, while the plan is untouched.
  s.replan = { text: s.text, target: game, options };
  s.played = null;
  s.walkFinished = false;
  trimWalk();
  s.warned = new Set();
  s.warnedRoles = new Map();
  s.opened = null;
  savePlan(s.series, s.text);
  s.parsed = parsePlan(s.text);
  view.source.value = s.text;
  writeHash(true);
  render();
  scheduleLint(0);
}

// The lines of each game block (header excluded), each block's header line, and the plan's pool lines.
function planBlocks(text) {
  const blocks = new Map();
  const headers = new Map();
  const pools = [];
  let current = null;
  for (const line of String(text).split(/\r?\n/)) {
    const header = line.match(/^\s*game\s+(\d+)\b/i);
    if (header) {
      current = Number(header[1]);
      blocks.set(current, []);
      headers.set(current, line);
    } else if (/^\s*pool\s/i.test(line)) pools.push(line);
    else if (current !== null && line.trim()) blocks.get(current).push(line);
  }
  return { blocks, headers, pools };
}

// Games recorded by hand (matchday) are facts like real games: they keep their header ("game 4 # played") and lines
// whatever game is planned next. Planned games after the old played-through keep the coach's lines.
function replanOptions(text, oldThrough) {
  const { blocks, headers, pools } = planBlocks(text);
  const recordedNumbers = new Set(recordedScope(s.facts, parsePlan(text)).plan.recordedGames.map((game) => game.number));
  const keep = new Map([...blocks].filter(([number, lines]) => (number > oldThrough || recordedNumbers.has(number)) && lines.length));
  const recorded = new Map([...recordedNumbers].map((number) => [number, headers.get(number)]));
  const real = new Set([...headers].filter(([number, line]) => keep.has(number) && /#\s*real picks/i.test(line)).map(([number]) => number));
  return { keep, pools, recorded, real };
}

function playedThrough(facts, target) {
  const numbers = new Set((facts.games || []).map((game) => game.number));
  let through = 0;
  while (through + 1 < target && numbers.has(through + 1)) through += 1;
  return through;
}

function ownTeam(facts) {
  return facts.teams.find((team) => team.id === facts.cloud9?.id) || facts.cloud9
    || facts.teams.find((team) => team.name === CLOUD9);
}

// The plan a series opens with: played games from the real draft, and for the game to plan an auto-fill (lint-fill.js)
// that never adds a diagnostic of its own: each Cloud9 Kia player's most-played champion that is not burned, repeat-banned,
// used in another planned game, a meta ban or a forecast ban. LYON 3 Oct keeps its curated game 3 (the Vi demo).
// keep: game number -> the coach's own lines (kept as written); recorded: game number -> the header of a game recorded
// by hand; pools: pool lines to carry over.
// real: planned games whose kept lines carry the "# real picks" header. Past series other than the curated demo open on
// the real decision: the game to plan holds the picks Cloud9 Kia really played in it ("game 4 # real picks"), so the
// warnings that would have fired show; a game the series never had is auto-filled instead.
function initialPlan(facts, target, { keep = new Map(), pools = [], recorded = new Map(), real = new Set() } = {}) {
  const team = ownTeam(facts);
  const through = playedThrough(facts, target);
  const handThrough = Math.max(through, ...recorded.keys());
  const opponent = orderedTeams(facts.teams)[1];
  const bestOf = seriesFormat(facts).bestOf;
  const lines = [facts.next
    ? `series next vs ${opponent?.name || ""}${bestOf === 3 ? " bo3" : ""}${handThrough ? ` # played through ${handThrough}` : ""}`
    : `series ${facts.id} # played through ${handThrough}`, ...pools];
  const demo = facts.id === DEMO_SERIES && target === 3 && !keep.has(3);
  const realTarget = !facts.next && facts.id !== DEMO_SERIES && !recorded.has(target) && !keep.has(target)
    && realRolePicks(facts, target, team).length > 0;
  for (let number = 1; number <= bestOf; number += 1) {
    const marker = number <= through ? " # played · real draft"
      : (number === target && realTarget) || (keep.has(number) && real.has(number)) ? " # real picks" : "";
    lines.push("", recorded.get(number) || `game ${number}${marker}`);
    if ((number > through || recorded.has(number)) && keep.has(number)) {
      lines.push(...keep.get(number));
      continue;
    }
    const actual = number <= through || (number === target && realTarget) ? realRolePicks(facts, number, team) : [];
    const planned = demo && number === 3 ? [{ role: "jungle", champion: "Vi" }, { role: "mid", champion: "Azir" }] : [];
    for (const pick of [...actual, ...planned].sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role))) {
      if (ROLES.includes(pick.role)) lines.push(`${pick.role}: ${pick.champion}`);
    }
  }
  const text = lines.join("\n");
  if (demo || realTarget || target <= through || recorded.has(target) || keep.has(target)) return text;
  return fillGame(text, facts, target, { check: (plan) => diagnose(parsePlan(plan), facts).diagnostics });
}

// Walking a past series (not the curated demo): the next game, if the plan has no picks for it yet, opens on the picks
// Cloud9 Kia really played in it, like the series' first planned game.
function withRealPicks(text, number) {
  const picks = realRolePicks(s.facts, number, ownTeam(s.facts));
  if (!picks.length || parsePlan(text).games.find((game) => game.number === number)?.picks.length) return text;
  let out = text;
  for (const pick of picks) out = setPickText(out, number, pick.role, pick.champion);
  return out.split("\n").map((line) => {
    const header = line.match(/^\s*game\s+(\d+)\s*$/i);
    return header && Number(header[1]) === number ? `game ${number} # real picks` : line;
  }).join("\n");
}

function realRolePicks(facts, number, team) {
  const game = facts.games.find((row) => row.number === number);
  const picks = game?.teams.find((row) => row.id === team?.id)?.picks || [];
  const roles = new Set();
  return picks.map((pick, index) => {
    const player = team?.players.find((row) => row.id === pick.player_id);
    let role = ROLES.includes(pick.role) ? pick.role : player?.role;
    if (!ROLES.includes(role) || roles.has(role)) role = ROLES[index];
    roles.add(role);
    return { role, champion: pick.champion };
  });
}

function buildView(eligible) {
  view = {
    title: el("h2", { id: "lint-title", tabindex: "-1" }),
    meta: el("p", { class: "screen-meta" }),
    intro: el("p", { class: "lint-intro lint-plugin-links" }, "Use it in IntelliJ/PyCharm: ",
      el("a", { href: "/downloads/draft-linter.zip" }, "download the plugin"), " · ",
      el("a", { href: "https://github.com/ToukoUrsin/fearless-forecast/blob/main/docs/plugin.md" }, "setup guide")),
    series: el("select", { id: "lint-series", onchange: (event) => chooseSeries(event.target.value) },
      eligible.map((row) => el("option", { value: row.id,
        text: `${orderedNames(row.teams).join(" vs ")} · ${row.league} · ${formatDate(row.date)} · Bo${row.best_of || "?"}${row.score ? ` ${row.score.cloud9}-${row.score.opponent}` : ""}` }))),
    next: el("select", { id: "lint-next", onchange: (event) => event.target.value && chooseSeries(`${NEXT_PREFIX}${event.target.value}`) },
      el("option", { value: "", text: "Choose a team" }),
      nextTeams().map((team) => el("option", { value: team.id, text: `${team.name} · ${team.league} · ${team.series} series in 2026` }))),
    game: el("select", { id: "lint-game", onchange: (event) => selectGame(Number(event.target.value)) }),
    play: el("button", { class: "btn btn-primary", type: "button", onclick: playRealGame }, "Play the next real game"),
    status: el("p", { class: "lint-status", role: "status", "aria-live": "polite" }),
    // The same status line next to the text: the board's own scrolls out of view when the plan gets short or empty.
    sourceStatus: el("p", { class: "lint-source-status", "aria-hidden": "true" }),
    note: el("p", { class: "field-note", "aria-live": "polite" }),
    fallback: el("p", { class: "field-note lint-fallback", "aria-live": "polite" }),
    board: el("div", { class: "lint-games" }),
    poolNote: el("p", { class: "field-note lint-pool-note" }),
    pools: el("div", { class: "lint-pools" }),
    actual: el("div", { class: "lint-actual" }),
    source: el("textarea", { class: "lint-text", spellcheck: "false", "aria-label": "Editable draft plan",
      oninput: queueSource, onscroll: syncHighlight }),
    marks: el("pre", { class: "lint-marks", "aria-hidden": "true", tabindex: "-1" }),
    diagnostics: el("div", { class: "lint-diagnostics" }),
    footer: el("p", { class: "field-note lint-measure" }),
    heroText: el("p", { class: "lint-hero-text", role: "status", "aria-live": "polite" }),
    heroFixes: el("div", { class: "lint-hero-fixes" }),
    planHeading: el("h3", { class: "form-head", text: planHeading(seriesFormat(s.facts).bestOf) }),
    editNote: el("p", { class: "field-note lint-edit-note", "aria-live": "polite" }),
    walkSummary: el("p", { class: "field-note lint-walk-summary", "aria-live": "polite" }),
    resume: el("p", { class: "field-note lint-resume" }),
    seriesState: el("section", { class: "lint-series-state", "aria-labelledby": "lint-series-state-title" }),
  };
  view.hero = el("section", { class: "lint-hero is-clean", "aria-label": "Draft plan check" }, view.heroText, view.heroFixes);
  view.sourceWrap = el("div", { class: "lint-editor" }, view.marks, view.source);
  view.sourceHead = el("div", { class: "lint-source-head" },
    el("div", {}, el("h3", { class: "form-head", id: "lint-source-title", text: "Plan text" }),
      el("p", { class: "field-note", text: "Edit the .draft file here, or use the board. Both stay in sync." })),
    el("div", { class: "lint-source-actions" },
      el("button", { class: "btn lint-reset", type: "button", onclick: resetPlan }, "Reset to the real series"),
      el("a", { class: "btn lint-download", href: "#", download: "week.draft", onclick: downloadPlan }, "Download week.draft")));
  view.poolSection = el("section", { class: "lint-pool-section", "aria-labelledby": "lint-pools-title" },
    el("h3", { class: "form-head", id: "lint-pools-title", text: "Games 3–5 · remaining pools after Fearless" }),
    el("p", { class: "field-note", text: "Counts are open champions; tiles show each player's three most-used options from before this series." }), view.pools);
  view.diagnosticSection = el("section", { class: "lint-diagnostic-section", "aria-labelledby": "lint-diagnostics-title" },
    el("h3", { class: "form-head", id: "lint-diagnostics-title", text: "Diagnostics" }), view.diagnostics);
  const head = el("header", { class: "screen-head" }, view.title, view.meta, view.intro);
  const controls = el("div", { class: "controls lint-controls" },
    el("div", { class: "field lint-series-field" }, el("label", { class: "col-head", for: "lint-series", text: "Cloud9 Kia series" }), view.series),
    nextTeams().length ? el("div", { class: "field lint-next-field" }, el("label", { class: "col-head", for: "lint-next", text: "Next series vs" }), view.next) : null,
    el("div", { class: "field" }, el("label", { class: "col-head", for: "lint-game", text: "Plan game" }), view.game),
    view.play);
  const boardCol = el("section", { class: "lint-board-col", "aria-label": "Fearless plan board" },
    el("div", { class: "lint-board-head" }, view.planHeading, view.status),
    view.note, view.resume, view.fallback, view.seriesState, view.board, view.poolNote,
    view.poolSection, view.actual, view.walkSummary);
  const sourceCol = el("section", { class: "lint-source-col", "aria-labelledby": "lint-source-title" },
    view.sourceHead,
    view.sourceStatus, view.editNote, view.sourceWrap,
    view.diagnosticSection);
  root.replaceChildren(head, view.hero, controls, el("div", { class: "lint-layout" }, boardCol, sourceCol), view.footer);
  syncSeriesSelects();
  updateGameOptions();
}

// The past-series select shows the open series; the next-series select shows the opponent of an upcoming series.
function syncSeriesSelects() {
  if (isNext(s.series)) {
    if (!view.series.querySelector('option[value=""]')) view.series.prepend(el("option", { value: "", text: "Upcoming series", hidden: true }));
    view.series.value = "";
    view.next.value = s.series.slice(NEXT_PREFIX.length);
  } else {
    view.series.querySelector('option[value=""]')?.remove();
    view.series.value = s.series;
    view.next.value = "";
  }
}

function render() {
  if (!view) return;
  s.diagnostics = localDiagnostics(s.parsed || parsePlan(s.text));
  rememberWarnings(s.diagnostics);
  const entry = s.index.series.find((row) => row.id === s.series);
  const format = seriesFormat(s.facts);
  const [first, second] = orderedTeams(s.facts.teams).map((team) => team.name);
  const scoreLine = `${first} ${format.score.cloud9}–${format.score.opponent} ${second}`;
  view.title.textContent = !s.walkFinished ? `Plan for game ${s.target}`
    : format.ended ? `Series over: ${scoreLine}` : `No more real games: ${scoreLine}`;
  view.meta.textContent = s.facts.next
    ? `${orderedTeams(s.facts.teams).map((team) => team.name).join(" vs ")} · upcoming series · data to ${formatDate(s.facts.date)} · Fearless: ${s.facts.fearless === "own" ? "team-only" : "either team"}`
    : `${orderedTeams(s.facts.teams).map((team) => team.name).join(" vs ")} · ${s.facts.event || s.facts.league} · ${formatDate(s.facts.date)} · Fearless: ${s.facts.fearless === "own" ? "team-only" : "either team"}`;
  syncSeriesSelects();
  updateGameOptions();
  setStrap(format.bestOf);
  const nextGame = s.facts.games.some((game) => game.number === s.target)
    && !s.walked.some((entry) => entry.game === s.target);
  view.play.disabled = s.walkFinished || !nextGame;
  view.play.textContent = s.facts.next ? "Upcoming: no real games yet" : view.play.disabled ? endLabel(format) : "Play the next real game";
  const habit = s.facts.opponent_habit;
  const note = s.facts.next
    ? `Upcoming series. ${orderedTeams(s.facts.teams)[1]?.name}'s lineup is from their latest 2026 game; pools from every stage game in the data${habit?.series ? `; their ban habit from ${habit.series} 2026 series` : ""}.`
    : entry ? `${entry.games} real games in this series.${format.inferred ? " Format inferred from available game results." : ""}` : "";
  view.note.textContent = [s.message, note].filter(Boolean).join(" ");
  renderResume();
  renderStatus();
  renderSeriesState();
  renderBoard();
  renderDiagnostics();
  renderHighlight();
  renderPools();
  renderActual();
  renderWalkSummary();
  renderMeasure();
  writeHash();
}

function orderedTeams(teams) {
  return teams.slice().sort((a, b) => Number(b.name === CLOUD9) - Number(a.name === CLOUD9));
}

function orderedNames(names) {
  return names.slice().sort((a, b) => Number(b === CLOUD9) - Number(a === CLOUD9));
}

// Games 1 to the last game the series can have (an ended 3-1 offers no game 5). After the walk ends the select stays
// usable: picking a game starts a new plan from it.
function updateGameOptions() {
  const bestOf = seriesFormat(s.facts).bestOf;
  const last = lastGame(s.facts);
  view.planHeading.textContent = planHeading(bestOf);
  view.poolSection.querySelector("#lint-pools-title").textContent = bestOf === 3
    ? "Game 3 · remaining pools after Fearless" : "Games 3–5 · remaining pools after Fearless";
  const options = Array.from({ length: last }, (_, index) => {
    const number = index + 1;
    return el("option", { value: String(number), text: `Game ${number}` });
  });
  const over = s.walkFinished || s.target > last;
  if (over) options.unshift(el("option", { value: "", text: "Choose a game", hidden: true }));
  view.game.replaceChildren(...options);
  view.game.value = over ? "" : String(s.target);
  view.game.disabled = false;
}

function parsedPicks(gameNumber) {
  return s.parsed?.games.find((game) => game.number === gameNumber)?.picks || [];
}

// The plan as every check reads it: a played-through header past the real games is capped at them.
function current() {
  return clampPlayed(s.parsed || parsePlan(s.text), s.facts);
}

function localDiagnostics(plan) {
  const result = diagnose(plan, s.facts);
  s.forecasts = result.byGame;
  s.forecastHidden = result.hidden || null;
  if (result.label) s.forecastLabel = result.label;
  return result.diagnostics;
}

// What the board shows for a plan, with no side effects: the engine's checks plus the forecast's FORECAST_BAN notes
// once the model is in. Auto-fill calls it for every candidate pick.
function diagnose(plan, facts = s.facts) {
  const options = { rates: s.numbers?.lint || null };
  const diagnostics = facts.next && s.nextDoc
    ? lintNext(plan, s.nextDoc, { ...options, team: orderedTeams(facts.teams)[1]?.name }) : lint(plan, facts, options);
  if (diagnostics.some((item) => item.code === "PLAN_SIZE") || !s.forecast) return { diagnostics, byGame: new Map(), label: "" };
  // A past series reads the form as of the plan's next game; an upcoming series reads the latest form (teams.json).
  let snapshot = null;
  if (!facts.next) {
    const game = formGame(facts, plan);
    const key = formKey(s.series, game);
    if (!s.forms.has(key)) {
      requestForm(s.series, game);
      return { diagnostics, byGame: new Map(), label: "" };
    }
    snapshot = s.forms.get(key);
    if (!snapshot) return { diagnostics, byGame: new Map(), label: "", hidden: game };
  }
  const setup = forecastForm({ teamsDoc: s.forecast.teams, snapshot, facts });
  if (!setup) return { diagnostics, byGame: new Map(), label: "" };
  const result = planForecasts({ facts, plan, model: s.forecast.model, setup, rate: forecastRate(s.numbers) });
  return { diagnostics: sortDiagnostics([...diagnostics, ...result.diagnostics]), byGame: result.byGame, label: setup.label };
}

function runwayRow(row) {
  if (!row?.players.length) return null;
  return el("p", { class: "lint-runway", "aria-label": `Champions each Cloud9 Kia player has left for game ${row.game}` },
    el("span", { class: "lint-runway-head", text: "Left" }),
    row.players.map((player) => el("span", { class: `lint-runway-player${player.left === 0 ? " is-out" : player.left === 1 ? " is-low" : ""}`,
      title: player.open.map((entry) => entry.champion).join(", ") || "No pool champion open",
      text: `${player.player} ${player.left} left` })));
}

// Under every planned game: the opponent's likely first bans from the forecast model; until (or unless) the model is
// there, their phase-1 bans in game N of their earlier 2026 series.
function forecastPanel(game) {
  const top = s.forecasts.get(game);
  const opponent = orderedTeams(s.facts.teams)[1]?.name || "The opponent";
  if (!top?.length) {
    const habit = habitPanel(game, opponent);
    if (!s.forecastHidden) return habit;
    // No form as of this point of the series: say so, rather than forecast a past game from later games.
    return el("div", { class: "lint-forecast-hidden" }, habit,
      el("p", { class: "field-note lint-forecast-note", text: `${opponent}'s ban forecast is hidden: there is no form as of game ${s.forecastHidden} of this series, and the latest form would use games played after it.` }));
  }
  // The measured comparison with the ban sheet is the same for every game: it is shown once, under the first planned game.
  const first = Math.min(...s.forecasts.keys());
  const sheetText = game === first ? forecastVsSheetText(s.numbers) : "";
  return el("section", { class: "lint-forecast", "aria-label": `${opponent}'s likely first bans in game ${game}` },
    el("h5", { text: `${opponent}'s likely first bans, game ${game}` }),
    el("ol", { class: "lint-forecast-list" }, top.map((entry) => el("li", {}, tile(entry.champion),
      el("span", { class: "games", text: `${Math.round(entry.p * 100)}%` })))),
    el("p", { class: "field-note", text: `First ban turn, from the forecast model with this plan's earlier games burned. ${s.forecastLabel}.` }),
    sheetText ? el("p", { class: "field-note lint-forecast-measured", text: sheetText }) : null);
}

function habitPanel(game, opponent) {
  const habit = opponentHabit(s.facts, game);
  if (!habit?.bans?.length) return null;
  return el("section", { class: "lint-forecast lint-habit", "aria-label": `${opponent}'s first bans in game ${game} of earlier series` },
    el("h5", { text: `${opponent}'s first bans in game ${game} of their earlier 2026 series` }),
    el("ol", { class: "lint-forecast-list" }, habit.bans.map((entry) => el("li", {}, tile(entry.champion),
      el("span", { class: "games", text: `${entry.count} of ${habit.games}` })))),
    el("p", { class: "field-note", text: `Phase-1 bans in ${habit.games} game-${game}s of their ${habit.series} earlier 2026 series. Not a forecast.` }));
}

// Ban targets under a planned game: opponent players down to 1 or 0 pool champions (PRESSURE_BAN), with one click to
// add the last one to that game's bans line.
function pressureRow(game) {
  const rows = s.pressure?.get(game) || [];
  if (!rows.length) return null;
  const opponent = orderedTeams(s.facts.teams)[1]?.name || "The opponent";
  return el("section", { class: "lint-pressure", "aria-label": `Ban targets in game ${game}` },
    el("h5", { text: `Ban targets: ${opponent} players down to their last pool champion` }),
    el("ul", { class: "lint-pressure-list" }, rows.map((row) => el("li", { class: row.champion ? "is-target" : "is-out" },
      row.champion ? tile(row.champion) : null,
      el("span", { text: row.champion ? `${row.role} ${row.player}: 1 pool champion left` : `${row.role} ${row.player}: none left, any pick is off-pool` }),
      row.fixes?.[0] ? el("button", { class: "btn btn-quiet lint-fix", type: "button", onclick: () => applyFix(row, row.fixes[0]) }, row.fixes[0].label) : null))));
}

function bansRow(game) {
  const bans = (current().games || []).find((row) => row.number === game)?.bans || [];
  if (!bans.length) return null;
  return el("p", { class: "lint-bans-row", "aria-label": `Cloud9 Kia's planned bans in game ${game}` },
    el("span", { class: "lint-runway-head", text: "Bans" }), bans.map((ban) => tile(ban.champion)));
}

// "Resume your last plan": the bare URL opens the demo; a plan this browser saved for the series is one click away.
function renderResume() {
  if (!s.resume || s.resume.series !== s.series) {
    view.resume.replaceChildren();
    return;
  }
  view.resume.replaceChildren(el("button", { class: "btn btn-quiet lint-resume-link", type: "button", onclick: resumePlan },
    "Resume your last plan"), " The plan you last edited in this browser for this series.");
}

function resumePlan() {
  const saved = s.resume?.text;
  if (!saved) return;
  clearTimeout(s.inputTimer);
  s.inputTimer = null;
  s.resume = null;
  s.request += 1;
  s.text = saved;
  s.played = null;
  s.opened = null;
  s.walked = [];
  s.walkFinished = false;
  s.warned = new Set();
  s.warnedRoles = new Map();
  s.target = Math.max(1, Math.min(lastGame(s.facts), textPlayedThrough(saved) + 1));
  s.parsed = parsePlan(s.text);
  view.source.value = s.text;
  writeHash(true);
  render();
  scheduleLint(0);
}

function renderSeriesState() {
  const opponent = orderedTeams(s.facts.teams)[1];
  const { facts, plan } = recordedScope(s.facts, s.parsed || parsePlan(s.text));
  const state = seriesState(facts, plan, opponent?.id);
  const name = opponent?.name || "The opponent";
  const title = el("h3", { class: "form-head", id: "lint-series-state-title",
    text: state.games ? `Series so far · ${state.games === 1 ? "game 1" : `games 1–${state.through}`} played` : "Series so far" });
  if (!state.games) {
    view.seriesState.replaceChildren(title, el("p", { class: "field-note", text: s.facts.next
      ? `No game played yet. Once game 1 is over, press Record game 1: ${name}'s bans and the Fearless burns then show here.`
      : `No game played yet in this plan: ${name}'s bans and the Fearless burns show here once a game is played.` }));
    return;
  }
  const both = s.facts.fearless !== "own";
  const own = orderedTeams(s.facts.teams)[0];
  const ordered = state.burned.slice().sort((a, b) => Number(b.id === own?.id) - Number(a.id === own?.id));
  // Phase 1 and phase 2 apart: REPEAT_BAN and its measured rate cover phase-1 bans only, so a champion banned twice in
  // phase 2 must not read like a phase-1 repeat (task 28).
  const phaseRow = (phase) => {
    const key = phase === 1 ? "phase1" : "phase2";
    const rows = state.bans.filter((row) => row[key] > 0).sort((a, b) => b[key] - a[key] || b.count - a.count);
    return el("p", { class: `lint-state-row lint-state-phase${phase}`, "aria-label": `${name}'s phase-${phase} bans so far in this series` },
      el("span", { class: "lint-runway-head", text: `${name} banned · phase ${phase}` }),
      rows.length ? rows.map((row) => el("span", { class: `lint-state-chip${row[key] > 1 ? " is-repeat" : ""}`,
        title: `Banned in game ${row.games.join(", ")}; phase ${phase} in ${row[key]}`,
        text: `${row.champion} ×${row[key]}` })) : el("span", { text: state.bans.length ? "none" : "no bans recorded" }));
  };
  view.seriesState.replaceChildren(title, phaseRow(1), phaseRow(2),
    el("p", { class: "field-note lint-state-phase-note", text: "Repeat-ban warnings use phase-1 bans, as measured; a phase-2 repeat shows as a REPEAT_BAN_P2 note." }),
    ...ordered.map((team) => el("p", { class: "lint-state-row", "aria-label": `Champions ${team.name} picked so far` },
      el("span", { class: "lint-runway-head", text: `Burned by ${team.name}` }),
      team.champions.length ? team.champions.map((champion) => el("span", { class: "lint-state-chip is-burned", text: champion }))
        : el("span", { text: "no picks recorded" }))),
    el("p", { class: "field-note", text: both
      ? "Fearless: a champion either team picked is gone for both teams for the rest of the series."
      : "Fearless: each team loses only the champions it picked itself." }));
}

function renderBoard() {
  const team = ownTeam(s.facts);
  // Games recorded by hand (matchday) are played games here, like the real ones.
  const { facts, plan } = recordedScope(s.facts, s.parsed || parsePlan(s.text));
  const real = realGames(s.facts);
  const format = seriesFormat(s.facts);
  const runway = new Map(poolRunway(s.facts, plan).map((row) => [row.game, row]));
  s.pressure = pressureBans(s.facts, plan);
  const cards = [];
  for (let number = 1; number <= format.bestOf; number += 1) {
    if (s.walkFinished && number > s.played) continue;
    const played = number <= (plan.playedThrough || 0);
    const byHand = played && number > real;
    const planPicks = parsedPicks(number);
    const actualPicks = played ? realRolePicks(facts, number, team) : [];
    const picks = new Map();
    for (const pick of played ? actualPicks : planPicks) if (!picks.has(pick.role)) picks.set(pick.role, pick);
    const game = facts.games.find((row) => row.number === number);
    // "game 4 # real picks": the board opened this past game on the picks Cloud9 Kia really played in it.
    const realPlan = !played && /#\s*real picks/i.test(plan.games?.find((row) => row.number === number)?.raw || "");
    const recordable = !played && !s.walkFinished && !format.ended && number === (plan.playedThrough || 0) + 1 && number > real;
    const card = el("article", { class: `lint-game${number === s.target ? " is-current" : ""}${played ? " is-played" : ""}`,
      "data-game": String(number) },
      el("header", { class: "lint-game-head" }, el("h4", { text: `Game ${number}` }),
        el("span", { class: "lint-game-state", text: byHand ? "Played · recorded by hand" : played ? "Played · real picks"
          : `${number === s.target ? "Planning now" : "Plan ahead"}${realPlan ? " · the picks really played" : ""}` }),
        recordable ? el("button", { class: "btn btn-quiet lint-record", type: "button", onclick: () => recordPlayed(number),
          title: `Game ${number} is over: mark it played and type in its real bans and picks` }, `Record game ${number}`) : null),
      el("div", { class: "lint-role-list" }, ROLES.map((role) => renderRole(number, role, picks.get(role),
        played ? null : planPicks.find((pick) => pick.role === role), played, team))),
      played ? null : bansRow(number),
      played ? null : runwayRow(runway.get(number)),
      played ? null : pressureRow(number),
      played ? null : forecastPanel(number),
      renderWalkResults(number),
      game && byHand ? el("p", { class: "lint-fact-note", text: `Recorded by hand: ${game.teams.reduce((sum, row) => sum + row.bans.length, 0)} bans, ${game.teams.reduce((sum, row) => sum + row.picks.length, 0)} picks` })
        : game && played ? el("p", { class: "lint-fact-note", text: `Real draft: ${game.actions.length} bans and picks` }) : null);
    cards.push(card);
  }
  view.board.replaceChildren(...cards);
  view.poolNote.textContent = poolNote(s.facts.pool_years);
}

// One muted line under the runway rows: where the pools come from (the real year range of the data) and how to widen them.
function poolNote(years) {
  const span = !years ? "" : years.from === years.to ? ` ${years.from}` : ` ${years.from}-${years.to}`;
  return `Pools: stage games${span} with 2+ games. Add scrim pools with a pool line.`;
}

function renderRole(gameNumber, role, pick, planned, played, team) {
  const diagnostics = planned ? s.diagnostics.filter((item) => item.line === planned.line
    && (item.severity !== "info" || item.code === "REPEAT_BAN_P2")) : [];
  const repeat = diagnostics.find((item) => item.severity === "warning");
  const fixed = s.animation?.game === gameNumber && s.animation.role === role;
  const classes = ["lint-role", diagnostics.some((d) => d.severity === "error") ? "has-error" : "",
    repeat ? "has-warning" : "", fixed ? "is-fixed" : ""]
    .filter(Boolean).join(" ");
  const content = pick ? tile(pick.champion, { class: "tile" }) : el("span", { class: "lint-empty", text: "Choose champion" });
  const slot = played ? el("div", { class: "lint-role-value" }, content)
    : el("button", { class: "lint-role-pick", type: "button", "aria-expanded": String(s.opened?.game === gameNumber && s.opened?.role === role),
      onclick: () => togglePool(gameNumber, role), "aria-label": `${role}: ${pick ? pick.champion : "choose a champion"}` }, content);
  const badge = diagnostics.length ? el("button", { class: `lint-badge lint-badge-button is-${diagnostics[0].severity}`,
    type: "button", text: diagnostics[0].code, "aria-label": `Show ${diagnostics[0].code} diagnostic on line ${diagnostics[0].line}`,
    onclick: () => revealDiagnostic(diagnostics[0].line, diagnostics[0].code) }) : null;
  return el("div", { class: classes, "data-game": String(gameNumber), "data-role": role },
    el("span", { class: "lint-role-name", text: role }), slot, badge,
    !played && s.opened?.game === gameNumber && s.opened?.role === role ? poolPicker(gameNumber, role, team) : null);
}

function revealDiagnostic(line, code) {
  const diagnostic = view.diagnostics.querySelector(`.lint-diagnostic[data-line="${line}"][data-code="${code}"]`);
  if (!diagnostic) return;
  diagnostic.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
  diagnostic.classList.remove("is-flash");
  void diagnostic.offsetWidth;
  diagnostic.classList.add("is-flash");
}

function renderWalkResults(gameNumber) {
  const walked = s.walked.find((entry) => entry.game === gameNumber);
  if (!walked?.results.length) return null;
  return el("ul", { class: "lint-game-results", "aria-label": `Repeat-ban results for game ${gameNumber}` },
    walked.results.map((result) => el("li", { class: result.hit ? "is-hit" : "is-miss" },
      result.hit ? `${result.champion} re-banned by ${result.opponent}${result.swapped ? ", you swapped it out" : ""}.`
        : `${result.champion} not re-banned by ${result.opponent}.`)));
}

function togglePool(game, role) {
  s.opened = s.opened?.game === game && s.opened?.role === role ? null : { game, role };
  s.query = "";
  renderBoard();
  if (s.opened) view.board.querySelector(`.lint-game[data-game="${game}"] .lint-role[data-role="${role}"] .lint-pool-search`)
    ?.focus({ preventScroll: true });
}

function poolPicker(game, role, team) {
  const scoped = applyPoolLines(s.facts, s.parsed || parsePlan(s.text)).facts;
  const player = (scoped.teams.find((row) => row.id === team?.id) || team)?.players.find((row) => row.role === role);
  const input = el("input", { class: "lint-pool-search", type: "search", autocomplete: "off", placeholder: `Search ${role} champions`,
    "aria-label": `Search ${role} champions`, value: s.query, oninput: (event) => {
      s.query = event.target.value;
      const box = event.target.closest(".lint-picker").querySelector(".lint-pool-options");
      box.replaceChildren(...poolOptions(game, role, player));
    }, onkeydown: (event) => {
      if (event.key === "Enter") {
        const first = event.currentTarget.closest(".lint-picker").querySelector(".lint-option:not(:disabled)");
        if (first) { event.preventDefault(); first.click(); }
        return;
      }
      if (event.key !== "Escape") return;
      event.preventDefault();
      s.opened = null;
      s.query = "";
      renderBoard();
      view.board.querySelector(`.lint-game[data-game="${game}"] .lint-role[data-role="${role}"] .lint-role-pick`)
        ?.focus({ preventScroll: true });
    } });
  return el("div", { class: "lint-picker" }, input, el("div", { class: "lint-pool-options" }, poolOptions(game, role, player)));
}

function poolOptions(game, role, player) {
  const pool = new Map((player?.pool || []).map((entry) => [entry.champion, entry]));
  const burned = burnedChampions(s.facts, s.parsed, game);
  // A champion only planned for an earlier game reads "planned · G3", not "gone" like one really picked.
  const through = recordedScope(s.facts, s.parsed || parsePlan(s.text)).plan.playedThrough || 0;
  const query = championKey(s.query);
  // The player's pool first (pool lines, then by games); then every other champion by its games in this role league-wide
  // this year (facts.role_meta, the same counts the swaps use), then the rest by name.
  const roleGames = (name) => Number(s.facts.role_meta?.counts?.[name]?.[role]) || 0;
  const names = [...new Set([...championNames(s.facts), ...pool.keys()])]
    .filter((name) => championKey(name).includes(query))
    .sort((a, b) => Number(burned.has(a)) - Number(burned.has(b))
      || Number(Boolean(pool.get(b)?.listed)) - Number(Boolean(pool.get(a)?.listed))
      || (pool.get(b)?.games || 0) - (pool.get(a)?.games || 0)
      || roleGames(b) - roleGames(a) || a.localeCompare(b)).slice(0, 16);
  if (!names.length) return [el("p", { class: "lint-picker-empty", text: "No champion matches." })];
  return names.map((name) => {
    const gone = burned.get(name);
    return el("button", { class: `lint-option${gone ? " is-burned" : ""}`, type: "button", disabled: Boolean(gone),
      onclick: () => setPick(game, role, name) }, tile(name),
    gone ? el("span", { class: "games", text: `${gone > through ? "planned" : "gone"} · G${gone}` })
      : pool.has(name) ? el("span", { class: "games", text: poolLabel(pool.get(name)) })
        : roleGames(name) ? el("span", { class: "games", text: `${roleGames(name)} ${role} games league-wide` }) : null);
  });
}

function setPick(gameNumber, role, champion) {
  flushInput();
  if (gameNumber <= (current().playedThrough || 0) || gameNumber > seriesFormat(s.facts).bestOf) return;
  s.request += 1;
  s.text = setPickText(s.text, gameNumber, role, champion);
  s.played = null;
  s.parsed = parsePlan(s.text);
  view.source.value = s.text;
  s.opened = null;
  writeHash(true);
  render();
  scheduleLint(0);
}

// Typing: the overlay follows the text at once (no stale marks), and the plan is linted INPUT_DELAY ms after the last key.
function queueSource() {
  clearTimeout(s.inputTimer);
  view.marks.innerHTML = view.source.value.split(/\r?\n/).map((line) => escapeHtml(line) || " ").join("\n");
  syncHighlight();
  s.inputTimer = setTimeout(flushInput, INPUT_DELAY);
}

// Any board action first takes in what was typed and not yet linted.
function flushInput() {
  if (!s.inputTimer) return;
  clearTimeout(s.inputTimer);
  s.inputTimer = null;
  sourceChanged(view.source.value);
}

// A header that names another series switches the board to it: "series next vs LYON" typed over a past series opens
// the upcoming series vs LYON with this text, and a past series id typed over an upcoming one opens that series.
function switchTarget(plan) {
  if (plan.seriesId === "next" && plan.next?.team) {
    const key = championKey(plan.next.team);
    const team = nextTeams().find((row) => championKey(row.name) === key || championKey(row.id) === key);
    const id = team ? `${NEXT_PREFIX}${team.id}` : null;
    return id && id !== s.series ? { id, message: `Opened the upcoming series vs ${team.name}: the plan's header names it.` } : null;
  }
  if (plan.seriesId && plan.seriesId !== "next" && isNext(s.series) && isKnownSeries(String(plan.seriesId))) {
    return { id: String(plan.seriesId), message: `Opened series ${plan.seriesId}: the plan's header names it.` };
  }
  return null;
}

function sourceChanged(text, push = false) {
  clearTimeout(s.inputTimer);
  s.inputTimer = null;
  s.request += 1;
  if (planTooLarge(text)) {
    s.text = text;
    s.parsed = parsePlan(text);
    s.diagnostics = localDiagnostics(s.parsed);
    s.played = null;
    view.editNote.textContent = `Plan is limited to ${MAX_PLAN_LINES} lines and ${MAX_PLAN_BYTES / 1024} KB.`;
    view.source.value = s.text;
    render();
    return;
  }
  const restored = text.trim() ? restorePlayed(text, s.facts, textPlayedThrough(text)) : { text, changed: false };
  s.text = restored.text;
  s.played = null;
  if (view.source.value !== s.text) view.source.value = s.text;
  view.editNote.textContent = restored.changed ? "Played game lines come from the real draft; edits were restored." : "";
  s.parsed = parsePlan(s.text);
  const target = switchTarget(s.parsed);
  if (target) {
    chooseSeries(target.id, null, s.text, true, target.message, false);
    return;
  }
  savePlan(s.series, s.text);
  if (push) writeHash(true);
  render();
  scheduleLint(150);
}

// The played games the text itself declares, never more than the real games in the data.
function textPlayedThrough(text) {
  const plan = parsePlan(text);
  return plan.hasPlayedThrough ? Math.min(plan.playedThrough, playedThrough(s.facts, 6)) : 0;
}

// Reset: the series as it opened, walk and all. LYON 3 Oct gets its demo plan for game 3 back, even after the walk ended.
function resetPlan() {
  clearTimeout(s.inputTimer);
  s.inputTimer = null;
  s.walked = [];
  s.played = null;
  s.walkFinished = false;
  s.warned = new Set();
  s.warnedRoles = new Map();
  s.opened = null;
  s.message = "";
  s.target = Math.max(1, Math.min(lastGame(s.facts), defaultGame(s.facts)));
  const text = autoPlan(s.target);
  view.source.value = text;
  sourceChanged(text, true);
}

// "Record game N": game N is over and not in the data yet. Its header becomes "game N # played" with empty lines for
// the opponent's bans and picks, the caret goes to the bans line, and game N+1 is planned next.
function recordPlayed(number) {
  flushInput();
  const opponent = orderedTeams(s.facts.teams)[1]?.name || "Opponent";
  const result = recordGameText(s.text, number, opponent);
  s.request += 1;
  s.text = result.text;
  s.target = Math.min(lastGame(s.facts), number + 1);
  s.played = null;
  s.opened = null;
  s.parsed = parsePlan(s.text);
  view.source.value = s.text;
  writeHash(true);
  render();
  scheduleLint(0);
  const lines = s.text.split("\n");
  const caret = lines.slice(0, result.line).join("\n").length;
  view.source.focus({ preventScroll: true });
  view.source.setSelectionRange(caret, caret);
}

function planTooLarge(text) {
  return String(text).split(/\r?\n/).length > MAX_PLAN_LINES
    || new TextEncoder().encode(String(text)).length > MAX_PLAN_BYTES;
}

function readPlan(series) {
  try {
    const text = localStorage.getItem(`ff.lint.plan.${series}`);
    return text && !planTooLarge(text) ? text : null;
  } catch {
    return null;
  }
}

// The last plan the coach worked on, for "Resume your last plan" and plans too long for the hash. An untouched default
// plan is not saved, so opening the bare URL does not overwrite the last session.
function savePlan(series, text) {
  if (!series || planTooLarge(text) || (s.auto && s.auto.text === text)) return;
  try {
    localStorage.setItem(`ff.lint.plan.${series}`, text);
  } catch {
    return;
  }
}

function scheduleLint(delay) {
  clearTimeout(s.timer);
  s.timer = setTimeout(checkPlan, delay);
}

async function checkPlan() {
  const run = ++s.request;
  const series = s.series;
  const plan = parsePlan(s.text);
  if (plan.diagnostics.some((item) => item.code === "PLAN_SIZE")) {
    s.diagnostics = localDiagnostics(plan);
    renderStatus();
    renderDiagnostics();
    return;
  }
  const previousDiagnostics = JSON.stringify(s.diagnostics);
  try {
    const response = await fetch("/api/lint", { method: "POST", headers: { "content-type": "application/json" },
      body: JSON.stringify({ series, plan: s.text }) });
    if (!response.ok) throw new Error(`HTTP ${response.status}`);
    const result = await response.json();
    if (run !== s.request || series !== s.series) return;
    s.diagnostics = result.diagnostics;
    s.fallback = false;
  } catch {
    if (run !== s.request || series !== s.series) return;
    s.diagnostics = localDiagnostics(plan);
    s.fallback = true;
  }
  rememberWarnings(s.diagnostics);
  const diagnosticsChanged = JSON.stringify(s.diagnostics) !== previousDiagnostics;
  renderStatus();
  if (diagnosticsChanged) {
    renderBoard();
    renderDiagnostics();
    renderHighlight();
    renderPools();
    renderActual();
  }
  writeHash();
}

function renderStatus() {
  const counts = summary(s.diagnostics);
  const empty = !s.text.trim();
  const tally = `${counts.errors} ${counts.errors === 1 ? "error" : "errors"}, ${counts.warnings} ${counts.warnings === 1 ? "warning" : "warnings"}`;
  const line = counts.errors ? `Plan has ${tally}` : `Plan builds: ${tally}`;
  view.status.textContent = empty ? `${line}. ${EMPTY_PLAN}` : line;
  view.status.classList.toggle("has-errors", counts.errors > 0);
  view.status.classList.toggle("has-warnings", !counts.errors && (empty || counts.warnings > 0));
  view.status.classList.toggle("is-clean", !empty && counts.errors === 0 && counts.warnings === 0);
  view.status.classList.toggle("is-settling", Boolean(s.animation));
  view.sourceStatus.textContent = view.status.textContent;
  view.sourceStatus.className = view.status.className.replace("lint-status", "lint-source-status");
  view.fallback.textContent = s.fallback ? "Server check unavailable; this plan is being checked in your browser." : "";
  renderHero();
}

function renderHero() {
  const state = !s.text.trim() ? { tone: "warning", text: EMPTY_PLAN, diagnostic: null }
    : heroState({ facts: s.facts, plan: s.parsed || parsePlan(s.text), diagnostics: s.diagnostics,
      target: s.target, played: s.played, warned: s.warned, walked: s.walked });
  view.hero.className = `lint-hero is-${state.tone}${s.animation ? " is-settling" : ""}`;
  view.heroText.textContent = state.text;
  view.heroFixes.replaceChildren(...(state.diagnostic?.fixes || []).slice(0, 2).map((fix) =>
    el("button", { class: "btn btn-quiet lint-fix", type: "button", onclick: () => applyFix(state.diagnostic, fix) }, fix.label)));
}

function rememberWarnings(diagnostics) {
  const picks = (s.parsed?.games || []).find((game) => game.number === s.target)?.picks || [];
  for (const diagnostic of diagnostics) {
    if (diagnostic.code !== "REPEAT_BAN") continue;
    const pick = picks.find((item) => item.line === diagnostic.line);
    if (pick) {
      s.warned.add(pick.champion);
      s.warnedRoles.set(pick.champion, pick.role);
    }
  }
}

// PRESSURE_BAN is an info suggestion with a one-click fix and REPEAT_BAN_P2 a repeat ban the measured rule does not
// cover: both are listed with the actionable checks, not folded away.
const VISIBLE_INFO = new Set(["PRESSURE_BAN", "REPEAT_BAN_P2"]);

function renderDiagnostics() {
  const shown = (diagnostic) => diagnostic.severity !== "info" || VISIBLE_INFO.has(diagnostic.code);
  const actionable = s.diagnostics.filter(shown);
  const notes = s.diagnostics.filter((diagnostic) => !shown(diagnostic));
  const rows = actionable.map((diagnostic) => el("article", { class: `lint-diagnostic is-${diagnostic.severity}`,
    "data-line": String(diagnostic.line), "data-code": diagnostic.code },
    el("div", { class: "lint-diagnostic-head" }, el("span", { class: `lint-badge is-${diagnostic.severity}`, text: diagnostic.code }),
      el("span", { class: "lint-source", text: `${diagnostic.source} · line ${diagnostic.line}, column ${diagnostic.col}` })),
    el("p", { text: diagnostic.message }),
    diagnostic.evidence?.length ? el("div", { class: "lint-evidence" }, diagnostic.evidence.map((item) =>
      el("a", { href: replayHash({ series: s.series, game: item.game, step: item.step }),
        text: `G${item.game} ban ${item.ban}` }))) : null,
    diagnostic.fixes.length ? el("div", { class: "lint-fixes" }, diagnostic.fixes.map((fix) =>
      el("button", { class: "btn btn-quiet lint-fix", type: "button", onclick: () => applyFix(diagnostic, fix) }, fix.label))) : null));
  const details = notes.length ? el("details", { class: "lint-notes" },
    el("summary", { text: `${notes.length} ${notes.length === 1 ? "note" : "notes"}` }),
    notes.map((diagnostic) => el("article", { class: "lint-diagnostic is-info" },
      el("div", { class: "lint-diagnostic-head" }, el("span", { class: "lint-badge is-info", text: diagnostic.code }),
        el("span", { class: "lint-source", text: `${diagnostic.source} · line ${diagnostic.line}, column ${diagnostic.col}` })),
      el("p", { text: diagnostic.message })))) : null;
  const empty = !rows.length && !details ? [el("p", { class: "lint-clean", text: "No checks to report for these picks." })] : [];
  const contents = [...rows];
  if (details) contents.push(details);
  contents.push(...empty);
  view.diagnostics.replaceChildren(...contents);
}

async function applyFix(diagnostic, fix) {
  // Text typed after these diagnostics were made: lint it first, and apply the fix only if the same check still offers it.
  if (s.inputTimer) {
    flushInput();
    const same = s.diagnostics.find((item) => item.code === diagnostic.code && item.line === diagnostic.line);
    const sameFix = same?.fixes?.find((item) => item.label === fix.label && item.replacement === fix.replacement);
    if (!sameFix) return;
    diagnostic = same;
    fix = sameFix;
  }
  const before = s.text;
  const oldGame = (s.parsed?.games || []).find((game) => game.picks.some((pick) => pick.line === diagnostic.line));
  const oldPick = oldGame?.picks.find((pick) => pick.line === diagnostic.line);
  const note = view.diagnostics.querySelector(`[data-line="${diagnostic.line}"][data-code="${diagnostic.code}"]`);
  if (note && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
    note.classList.add("is-leaving");
    await new Promise((resolve) => setTimeout(resolve, 150));
  }
  if (s.text !== before) return;
  const lines = s.text.split(/\r?\n/);
  if (lines[diagnostic.line - 1] === undefined) return;
  lines[diagnostic.line - 1] = fix.replacement;
  view.source.value = lines.join("\n");
  s.played = null;
  const nextPlan = parsePlan(view.source.value);
  const newPick = (nextPlan.games || []).find((game) => game.number === oldGame?.number)?.picks
    .find((pick) => pick.role === oldPick?.role);
  clearTimeout(s.animationTimer);
  s.animation = oldPick ? { game: oldGame.number, role: oldPick.role, champion: newPick?.champion } : null;
  sourceChanged(view.source.value, true);
  view.source.focus({ preventScroll: true });
  if (s.animation) {
    const animation = s.animation;
    s.animationTimer = setTimeout(() => {
      if (s.animation !== animation) return;
      view.status.classList.remove("is-settling");
      view.hero.classList.remove("is-settling");
      view.board.querySelectorAll(".is-fixed").forEach((row) => row.classList.remove("is-fixed"));
      s.animation = null;
    }, 700);
  }
}

function renderHighlight() {
  const byLine = new Map();
  for (const diagnostic of s.diagnostics) {
    const rows = byLine.get(diagnostic.line) || [];
    rows.push(diagnostic);
    byLine.set(diagnostic.line, rows);
  }
  const lines = s.text.split(/\r?\n/);
  const readonly = readOnlyLines(lines);
  view.marks.innerHTML = lines.map((line, index) => highlightLine(line, byLine.get(index + 1) || [], readonly.has(index + 1))).join("\n");
  syncHighlight();
}

function readOnlyLines(lines) {
  const result = new Set();
  const through = Math.min(current().playedThrough || 0, realGames(s.facts));
  let game = 0;
  for (const [index, line] of lines.entries()) {
    const header = line.match(/^\s*game\s+(\d+)\b/i);
    if (header) game = Number(header[1]);
    // Real games only: a game recorded by hand stays editable, it is the coach's own record.
    if (game > 0 && game <= through) result.add(index + 1);
  }
  return result;
}

function highlightLine(line, diagnostics, readonly) {
  if (readonly) return `<span class="lint-readonly">${escapeHtml(line) || " "}</span>`;
  const item = diagnostics.find((row) => row.len && row.col <= line.length);
  if (!item) return escapeHtml(line) || " ";
  const start = Math.max(0, item.col - 1);
  const end = Math.min(line.length, start + item.len);
  return `${escapeHtml(line.slice(0, start))}`
    + `<span class="lint-mark is-${item.severity}">${escapeHtml(line.slice(start, end))}</span>${escapeHtml(line.slice(end))}`;
}

function escapeHtml(text) {
  return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}

function syncHighlight() {
  if (view) {
    view.marks.scrollTop = view.source.scrollTop;
    view.marks.scrollLeft = view.source.scrollLeft;
  }
}

function renderPools() {
  const panels = [];
  for (let game = 3; game <= seriesFormat(s.facts).bestOf; game += 1) {
    const remaining = remainingPools(s.facts, current(), game);
    panels.push(el("article", { class: "lint-pool-game" }, el("h4", { text: `Game ${game}` }),
      remaining.map((team) => el("section", { class: "lint-pool-team" }, el("h5", { text: team.team }),
        el("div", { class: "lint-pool-players" }, team.players.map((player) =>
          el("article", { class: "lint-pool-player" },
            el("div", { class: "lint-pool-player-head" },
              el("strong", { text: `${roleName(player.role)} · ${player.player || "Player"}` }),
              el("span", { class: "lint-pool-count", text: `${player.remaining} open` })),
            player.open.length ? el("ul", { class: "lint-pool-open" }, player.open.map((entry) =>
              el("li", {}, tile(entry.champion), el("span", { class: "games", text: `${entry.games}g` }))))
              : el("p", { class: "lint-pool-empty", text: "No open pool champions." }))))))));
  }
  view.pools.replaceChildren(...panels);
}

function roleName(role) {
  const names = { top: "Top", jungle: "Jungle", mid: "Mid", bot: "Bot", support: "Support" };
  return names[role] || "Unassigned";
}

function renderActual() {
  if (!s.played) {
    view.actual.replaceChildren();
    return;
  }
  const game = s.facts.games.find((row) => row.number === s.played);
  const actions = (game?.actions || []).map((action) => el("li", { class: `lint-action is-${action.type}` },
    el("span", { class: "lint-action-team", text: action.team }),
    el("span", { text: `${action.type === "ban" ? "banned" : "picked"} ${action.champion}` })));
  view.actual.replaceChildren(el("h3", { class: "form-head", text: `Game ${s.played} · real bans and picks` }),
    el("ol", { class: "lint-actions" }, actions));
}

function renderWalkSummary() {
  if (!s.walked.length) {
    view.walkSummary.textContent = "";
    return;
  }
  const results = s.walked.flatMap((entry) => entry.results);
  const ending = endLabel(seriesFormat(s.facts));
  view.walkSummary.textContent = results.length
    ? seriesSummary(s.facts, results)
    : `No repeat-ban warnings came true in ${s.walked.length} played games. ${ending}.`;
}

function playRealGame() {
  flushInput();
  const gameNumber = s.target;
  if (!s.facts.games.some((game) => game.number === gameNumber)
    || s.walked.some((entry) => entry.game === gameNumber)) return;
  const planPicks = parsedPicks(gameNumber);
  const results = cameTrue(s.facts, gameNumber, s.warned).map((result) => {
    const role = s.warnedRoles.get(result.champion);
    const planned = planPicks.find((pick) => pick.role === role);
    return { ...result, swapped: !planned || championKey(planned.champion) !== championKey(result.champion) };
  });
  s.walked.push({ game: gameNumber, results });
  s.played = gameNumber;
  const bestOf = seriesFormat(s.facts).bestOf;
  const next = s.facts.games.filter((game) => game.number > gameNumber && game.number <= bestOf
    && !s.walked.some((entry) => entry.game === game.number)).sort((a, b) => a.number - b.number)[0];
  s.target = next?.number || Math.min(bestOf, gameNumber + 1);
  s.walkFinished = !next;
  s.warned = new Set();
  s.warnedRoles = new Map();
  s.request += 1;
  const through = Math.max(gameNumber, playedThrough(s.facts, gameNumber));
  s.text = markPlayed(withHeader(restorePlayed(s.text, s.facts, through).text, s.facts, through), through);
  if (!s.walkFinished && !s.facts.next && s.facts.id !== DEMO_SERIES) s.text = withRealPicks(s.text, s.target);
  savePlan(s.series, s.text);
  s.parsed = parsePlan(s.text);
  view.source.value = s.text;
  writeHash(true);
  render();
  scheduleLint(0);
}

function renderMeasure() {
  const lintNumbers = s.numbers?.lint;
  const repeat = lintNumbers?.methods?.repeat_ban;
  const best = bestSimpleList(lintNumbers?.methods);
  if (!repeat || !best) {
    view.footer.replaceChildren(el("span", { text: "The 2026 Plan checks are measured on held-out games. " }),
      el("a", { href: "#proof", text: "See Proof" }));
    return;
  }
  const format = (number) => Number(number).toLocaleString("en-GB");
  view.footer.replaceChildren(el("span", { text: `Repeat-ban warnings came true ${format(repeat.came_true)} of ${format(repeat.warned)}; the best simple list of the same size (${best.label}): ${format(best.came_true)}. ` }),
    el("a", { href: "#proof", text: "See Proof" }));
}

function downloadPlan(event) {
  event.preventDefault();
  flushInput();
  const blob = new Blob([s.text], { type: "text/plain;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const link = el("a", { href, download: "week.draft" });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function writeHash(push = false) {
  savePlan(s.series, s.text);
  const hash = lintHash({ series: s.series, game: s.target, plan: s.text });
  const state = { ...(history.state || {}), lintWalk: walkState() };
  if (location.hash === hash) history.replaceState(state, "");
  else if (push) history.pushState({ lintWalk: walkState() }, "", hash);
  else history.replaceState(state, "", hash);
}