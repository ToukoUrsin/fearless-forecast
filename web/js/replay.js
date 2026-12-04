// Replay: a real 2026 Cloud9 Kia draft plays action by action; before each lock the forecast shows its top 5.

import { CLOUD9, loadIndex, loadSeries, opponentOf, replayable } from "./data.js";
import { reducedMotion, rerank } from "./flip.js";
import { whyLine } from "./model.js";
import { LOAD_FAILED, el, formatDate, icon, notice, ordinal, runnerItems, runnerRow, tile } from "./ui.js";

const HALF_STEP_MS = 550;
const TOP = 5;
const SIDES = { blue: "Blue side", red: "Red side" };

let root = null;
let view = null;
let timer = null;
const s = { choices: [], series: null, game: null, gameIndex: 0, pos: 0, playing: false };

export async function mount(section) {
  root = section;
  if (view) return;
  await start();
}

export function pause() {
  stop();
}

export function onKey(e) {
  if (!view || !s.game || e.altKey || e.ctrlKey || e.metaKey) return;
  const target = e.target instanceof Element ? e.target : document.body;
  if (target.closest("input, select, textarea")) return;
  if (e.key === " " && !target.closest("button, a")) {
    e.preventDefault();
    togglePlay();
  } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
    e.preventDefault();
    step(e.key === "ArrowRight" ? 1 : -1);
  }
}

async function start() {
  try {
    s.choices = replayable(await loadIndex());
    if (!s.choices.length) {
      root.replaceChildren(heading(), el("p", { class: "empty", text: "No series to replay yet: the data export has no 2026 drafts." }));
      return;
    }
    const first = s.choices.find((c) => c.games >= 3) || s.choices[0];
    await openSeries(first.series_id, true);
  } catch {
    showError(start);
  }
}

async function pickSeries(id) {
  try {
    await openSeries(id, false);
  } catch {
    showError(() => pickSeries(id));
  }
}

function showError(retry) {
  stop();
  view = null;
  root.replaceChildren(heading(), notice(LOAD_FAILED, retry));
}

async function openSeries(id, showcase) {
  stop();
  const series = await loadSeries(id);
  s.series = series;
  if (!view) buildView();
  view.picker.value = id;
  openGame(showcase && series.games.length >= 3 ? 2 : 0);
}

function heading() {
  return el("header", { class: "screen-head" },
    el("h2", { id: "replay-title", tabindex: "-1", text: "The draft, called" }));
}

function buildView() {
  const head = heading();
  view = {
    meta: el("p", { class: "screen-meta" }),
    picker: el("select", { id: "replay-series", onchange: (e) => pickSeries(e.target.value) },
      s.choices.map((c) => el("option", { value: c.series_id, text: `${opponentOf(c)} · ${formatDate(c.started_at)}` }))),
    tabs: el("div", { class: "tabs", role: "group", "aria-labelledby": "replay-games" }),
    back: el("button", { class: "btn btn-icon", type: "button", "aria-label": "Step back", onclick: () => step(-1) }, icon("back")),
    play: el("button", { class: "btn btn-primary btn-play", type: "button", onclick: togglePlay }),
    fwd: el("button", { class: "btn btn-icon", type: "button", "aria-label": "Step forward", onclick: () => step(1) }, icon("forward")),
    scratched: el("section", { class: "scratched", "aria-label": "Scratched champions" }),
    stripHead: el("p", { class: "col-head" }),
    stripToggle: el("button", { class: "btn btn-quiet strip-toggle", type: "button", "aria-controls": "replay-strip", onclick: toggleStrip }),
    strip: el("div", { class: "strip", id: "replay-strip" }),
    board: el("div", { class: "board", "aria-label": "Draft board" }),
    head: el("h3", { class: "form-head" }),
    sub: el("p", { class: "form-sub" }),
    list: el("ol", { class: "runners", "aria-label": "Top 5 forecast" }),
    verdict: el("p", { class: "verdict" }),
    called: el("strong", { class: "tally-n" }),
    counted: el("strong", { class: "tally-n" }),
    tallyLine: el("span", { class: "tally-line" }),
    tallyNote: el("span", { class: "tally-note" }),
    next: el("div", { class: "form-next" }),
    slots: new Map(),
  };
  head.classList.add("has-tally");
  head.append(el("p", { class: "tally" },
    el("span", { class: "tally-figure" }, view.called, el("span", { class: "tally-of", text: " of " }), view.counted),
    el("span", { class: "tally-caption" }, view.tallyLine, view.tallyNote)), view.meta);
  view.scratched.append(el("div", { class: "scratched-head" }, view.stripHead, view.stripToggle), view.strip);
  renderStripToggle(false);
  root.replaceChildren(el("div", { class: "replay-layout" }, head,
    el("div", { class: "controls" },
      el("label", { class: "field" }, el("span", { class: "col-head", text: "Series" }), view.picker),
      el("div", { class: "field" }, el("span", { class: "col-head", id: "replay-games", text: "Game" }), view.tabs),
      el("div", { class: "transport", role: "group", "aria-label": "Playback" }, view.back, view.play, view.fwd)),
    el("aside", { class: "form", "aria-label": "Forecast" }, view.head, view.sub, view.list, view.verdict, view.next),
    view.scratched,
    view.board));
}

function openGame(index) {
  stop();
  s.gameIndex = index;
  s.game = s.series.games[index];
  s.pos = 0;
  renderTabs();
  renderMeta();
  renderScratched();
  renderBoard();
  view.list.replaceChildren();
  render(false);
  if (s.game.actions.length) play();
}

function renderTabs() {
  view.tabs.replaceChildren(...s.series.games.map((g, i) => el("button", {
    class: "tab", type: "button", "aria-pressed": String(i === s.gameIndex), onclick: () => openGame(i),
  }, `Game ${g.number}`)));
}

function renderMeta() {
  const g = s.game;
  const teams = s.series.teams.map((t) => t.name.trim()).join(" vs ");
  view.meta.textContent = `${teams} · ${s.series.event} · ${formatDate(g.started_at)} · patch ${g.patch}`;
}

// On phones a long scratch list folds to "N scratched" behind a show/hide toggle (CSS decides when it folds).
function renderScratched() {
  const burned = s.game.burned_before;
  view.scratched.classList.toggle("has-burned", burned.length > 0);
  view.stripHead.replaceChildren(...(burned.length
    ? [el("span", { class: "label-wide", text: `Scratched before game ${s.game.number} (${burned.length})` }),
      el("span", { class: "label-narrow", text: `${burned.length} scratched` })]
    : ["Scratched"]));
  view.strip.replaceChildren(...(burned.length
    ? burned.map((c) => tile(c, { scratched: true }))
    : [el("p", { class: "empty", text: "Nothing scratched yet: game 1 opens with every champion." })]));
}

function toggleStrip() {
  renderStripToggle(!view.scratched.classList.contains("is-open"));
}

function renderStripToggle(open) {
  view.scratched.classList.toggle("is-open", open);
  view.stripToggle.setAttribute("aria-expanded", String(open));
  view.stripToggle.replaceChildren(open ? "Hide" : "Show", el("span", { class: "visually-hidden", text: " scratched champions" }));
}

function renderBoard() {
  view.slots.clear();
  view.board.replaceChildren(...Object.keys(SIDES).map(sideColumn));
}

function sideColumn(side) {
  const team = s.game[side];
  const name = team ? team.name.trim() : "Unknown team";
  const slots = { ban: [], pick: [] };
  s.game.actions.forEach((a, i) => { if (a.side === side) slots[a.type].push(i); });
  return el("section", { class: `side side-${side}`, "aria-label": `${SIDES[side]}: ${name}` },
    el("header", { class: "side-head" }, el("span", { class: "side-name", text: SIDES[side] }), el("span", { class: "side-team", text: name })),
    el("p", { class: "col-head", text: "Bans" }), el("ol", { class: "slots bans" }, slots.ban.map(slot)),
    el("p", { class: "col-head", text: "Picks" }), el("ol", { class: "slots picks" }, slots.pick.map(slot)));
}

function slot(index) {
  const li = el("li", { class: "slot" }, el("span", { class: "slot-no", text: index + 1 }), el("span", { class: "slot-champ" }));
  view.slots.set(index, li);
  return li;
}

function render(animate) {
  const n = s.game.actions.length;
  const landed = Math.min(n, Math.floor((s.pos + 1) / 2));
  const current = s.pos < 2 * n ? Math.floor(s.pos / 2) : -1;
  const marked = s.pos % 2 === 1;
  updateBoard(landed, current, animate && marked ? current : -1);
  if (current < 0) renderDone();
  else renderForecast(s.game.actions[current], current, marked);
  renderTally(landed, animate);
  updateTransport();
}

function updateBoard(landed, current, fresh) {
  for (const [i, li] of view.slots) {
    const box = li.querySelector(".slot-champ");
    const action = s.game.actions[i];
    const name = i < landed ? action.champion : "";
    if (box.dataset.name !== name) {
      box.dataset.name = name;
      const t = name ? tile(name) : null;
      if (t && i === fresh && !reducedMotion()) t.classList.add("landing");
      box.replaceChildren(...(t ? [t, slotMark(action)] : []));
    }
    li.classList.toggle("is-next", i === current && i >= landed);
  }
}

function slotMark(action) {
  if (!action.forecast) return "";
  const called = action.forecast.rank <= TOP;
  return el("span", { class: called ? "slot-mark is-called" : "slot-mark is-missed", title: called ? "Called in the top 5" : "Missed" },
    icon(called ? "check" : "cross"), el("span", { class: "visually-hidden", text: called ? "called" : "missed" }));
}

function teamName(teamId) {
  const team = s.series.teams.find((t) => t.id === teamId);
  return team ? team.name.trim() : "Unknown team";
}

function renderForecast(action, index, marked) {
  view.head.textContent = `Next: ${teamName(action.team_id)} ${action.type}`;
  view.sub.textContent = `Action ${index + 1} of ${s.game.actions.length} · ${SIDES[action.side] || "side unknown"}`;
  view.next.replaceChildren();
  if (!action.forecast) {
    rerank(view.list, [], runnerRow);
    setVerdict("none", null, `No forecast: ${action.champion} was already off the board.`);
    return;
  }
  const items = runnerItems(action.forecast.top5.map((r) => ({ ...r, why: whyLine(r.why) })));
  if (marked) items.forEach((item) => { item.called = item.champion === action.champion; });
  rerank(view.list, items, runnerRow);
  const rank = ordinal(action.forecast.rank);
  if (!marked) setVerdict("waiting", null, `Waiting for the real ${action.type}.`);
  else if (action.forecast.rank <= TOP) setVerdict("called", "check", `Called: ${action.champion}, ranked ${rank}.`);
  else setVerdict("missed", "cross", `Missed: ${action.champion} was ranked ${rank}.`);
}

function setVerdict(kind, iconName, text) {
  view.verdict.className = `verdict is-${kind}`;
  view.verdict.replaceChildren(...(iconName ? [icon(iconName)] : []), text);
}

function renderDone() {
  const n = s.game.actions.length;
  view.head.textContent = n ? "Draft complete" : "No draft recorded";
  view.sub.textContent = n ? `${n} actions in game ${s.game.number}` : "This game has no ban or pick events in the data.";
  rerank(view.list, [], runnerRow);
  setVerdict("none", null, "");
  const following = s.series.games[s.gameIndex + 1];
  view.next.replaceChildren(...(following
    ? [el("button", { class: "btn", type: "button", onclick: () => openGame(s.gameIndex + 1) }, icon("forward"), `Play game ${following.number}`)]
    : []));
}

function opponent() {
  if (!s.series.cloud9) return null;
  return s.series.teams.find((t) => t.name !== CLOUD9) || null;
}

// The scoreboard next to the title: called / counted so far. A figure that changes ticks; the called figure
// holds the green while the latest counted action was called.
function renderTally(landed, animate) {
  const opp = opponent();
  const counted = s.game.actions.slice(0, landed).filter((a) => a.forecast && (!opp || a.team_id === opp.id));
  const called = counted.filter((a) => a.forecast.rank <= TOP).length;
  const last = counted[counted.length - 1];
  setFigure(view.called, called, animate);
  setFigure(view.counted, counted.length, animate);
  view.called.classList.toggle("is-called", Boolean(last && last.forecast.rank <= TOP));
  view.tallyLine.textContent = opp ? "opponent actions called in the top\u00a05" : "actions called in the top\u00a05";
  view.tallyNote.textContent = opp ? `${opp.name.trim()} bans and picks, game ${s.game.number}` : `Both teams, game ${s.game.number}`;
}

function setFigure(node, value, animate) {
  if (node.textContent === String(value)) return;
  node.textContent = value;
  node.classList.remove("is-ticking");
  if (!animate || reducedMotion()) return;
  void node.offsetWidth;
  node.classList.add("is-ticking");
}

function updateTransport() {
  if (!view || !s.game) return;
  const end = 2 * s.game.actions.length;
  view.play.replaceChildren(icon(s.playing ? "pause" : "play"), s.playing ? "Pause" : s.pos >= end && end ? "Replay" : "Play");
  view.play.disabled = end === 0;
  view.back.disabled = s.pos === 0;
  view.fwd.disabled = s.pos >= end;
  view.verdict.setAttribute("aria-live", s.playing ? "off" : "polite");
}

function togglePlay() {
  if (s.playing) stop();
  else play();
}

function play() {
  if (s.pos >= 2 * s.game.actions.length) {
    s.pos = 0;
    render(false);
  }
  s.playing = true;
  schedule();
  updateTransport();
}

function stop() {
  s.playing = false;
  clearTimeout(timer);
  timer = null;
  updateTransport();
}

function schedule() {
  timer = setTimeout(tick, HALF_STEP_MS);
}

function tick() {
  s.pos += 1;
  render(true);
  if (s.pos >= 2 * s.game.actions.length) stop();
  else schedule();
}

function step(direction) {
  stop();
  const end = 2 * s.game.actions.length;
  if (direction > 0) s.pos = Math.min(end, s.pos % 2 ? s.pos + 2 : s.pos + 1);
  else s.pos = Math.max(0, s.pos % 2 ? s.pos - 2 : s.pos - 1);
  render(direction > 0);
}
