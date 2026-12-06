// Replay: a real 2026 Cloud9 Kia draft plays action by action; before each lock the forecast shows its top 5.
// The step (how many actions have landed) is in the URL; the panel always shows the action about to happen.

import { actionResult, banWhy, chosenScorer, describeScorer, isScored, selectionNote, suggestionRate } from "./bans.js";
import {
  CLOUD9, loadIndex, loadNumbers, loadReplayTotals, loadSeries, loadSnapshot, loadTeams, opponentOf, replayable,
} from "./data.js";
import { reducedMotion, rerank } from "./flip.js";
import { planState, playerIds } from "./handoff.js";
import { parseHash, planHash, replayFromHash, replayHash } from "./hash.js";
import { whyLine } from "./model.js";
import { openingStep } from "./rules.js";
import {
  LOAD_FAILED, SIDE_NAMES, boardSide, boardSlot, el, forecastFold, formatDate, icon, notice, ordinal, runnerItems,
  runnerRow, setFolded, tile,
} from "./ui.js";

// At 1x each action takes 2.4 s: its forecast shows, then the real champion lands and the next forecast follows.
const STEP_MS = 2400;
const SPEEDS = [1, 2];
const TOP = 5;
const ACTIONS = 20;
const OWN_TURN = `${CLOUD9}'s own turn, forecast as an opponent would see it`;
const OWN_BANS = `What ${CLOUD9} usually bans here (forecast)`;

let root = null;
let view = null;
let timer = null;
const s = {
  choices: [], totals: null, numbers: null, series: null, game: null, gameIndex: 0, pos: 0, playing: false, speed: 1,
  players: null,
};

export async function mount(section) {
  root = section;
  if (view) {
    await hashChanged();
    return;
  }
  await start();
}

// Back, forward or an edited link: open the series, game and step the URL names, if they differ from the ones shown.
export async function hashChanged() {
  if (!view || !s.series) return;
  const wanted = replayFromHash(parseHash(location.hash).raw);
  const known = s.choices.some((c) => c.series_id === wanted.series);
  const sameGame = wanted.series === s.series.series_id && (wanted.game === null || wanted.game === s.game.number);
  if (!known || sameGame) {
    if (known && wanted.step !== null && wanted.step !== s.pos) goTo(wanted.step);
    else writeHash();
    return;
  }
  try {
    await openSeries(wanted.series, wanted.game, wanted.step);
  } catch {
    showError(() => pickSeries(wanted.series));
  }
}

function writeHash() {
  if (parseHash(location.hash).route !== "replay" && location.hash) return;
  const hash = replayHash({ series: s.series.series_id, game: s.game.number, step: s.pos });
  if (location.hash !== hash) history.replaceState(history.state, "", hash);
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
    loadReplayTotals().then((totals) => { s.totals = totals; if (view) renderTotals(); }).catch(() => {});
    loadNumbers().then((numbers) => { s.numbers = numbers; if (view) renderSuggestNote(); }).catch(() => {});
    s.choices = replayable(await loadIndex());
    if (!s.choices.length) {
      root.replaceChildren(heading(), el("p", { class: "empty", text: "No series to replay yet: the data export has no 2026 drafts." }));
      return;
    }
    const wanted = replayFromHash(parseHash(location.hash).raw);
    if (s.choices.some((c) => c.series_id === wanted.series)) {
      await openSeries(wanted.series, wanted.game, wanted.step);
      return;
    }
    const first = s.choices.find((c) => c.games >= 3) || s.choices[0];
    await openSeries(first.series_id, first.games >= 3 ? 3 : 1);
  } catch {
    showError(start);
  }
}

// A series chosen from the list opens at game 1, playing if the replay was playing, else waiting at the start.
async function pickSeries(id) {
  try {
    await openSeries(id, 1, openingStep(s.playing));
  } catch {
    showError(() => pickSeries(id));
  }
}

function showError(retry) {
  stop();
  view = null;
  root.replaceChildren(heading(), notice(LOAD_FAILED, retry));
}

// number: the game to open (1-based); a game the series does not have opens game 1. step: actions landed, if given
// (the game then waits there instead of playing).
async function openSeries(id, number, step = null) {
  stop();
  const series = await loadSeries(id);
  s.series = series;
  s.players = null;
  loadPlayers(series).then((players) => {
    if (s.series !== series) return;
    s.players = players;
    if (view) renderPlanLink();
  }).catch(() => {});
  if (!view) buildView();
  view.picker.value = id;
  openGame(Math.max(0, series.games.findIndex((g) => g.number === number)), step);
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
    totals: el("p", { class: "field-note totals-note" }),
    back: el("button", { class: "btn btn-icon", type: "button", "aria-label": "Step back", onclick: () => step(-1) }, icon("back")),
    play: el("button", { class: "btn btn-primary btn-play", type: "button", onclick: togglePlay }),
    fwd: el("button", { class: "btn btn-icon", type: "button", "aria-label": "Step forward", onclick: () => step(1) }, icon("forward")),
    speeds: el("div", { class: "pills speed", role: "group", "aria-label": "Speed" },
      SPEEDS.map((x) => el("button", { class: "pill", type: "button", "data-speed": x, onclick: () => setSpeed(x) }, `${x}x`))),
    toPlan: el("a", { class: "btn btn-quiet to-plan", href: "#plan", hidden: true }, icon("out"), "Open in Plan"),
    scratched: el("section", { class: "scratched", "aria-label": "Scratched champions" }),
    stripHead: el("p", { class: "col-head" }),
    stripToggle: el("button", { class: "btn btn-quiet strip-toggle", type: "button", "aria-controls": "replay-strip", onclick: toggleStrip }),
    strip: el("div", { class: "strip", id: "replay-strip" }),
    board: el("div", { class: "board", "aria-label": "Draft board" }),
    feedNote: el("p", { class: "feed-note" }),
    head: el("h3", { class: "form-head" }),
    sub: el("p", { class: "form-sub" }),
    own: el("p", { class: "form-note", text: OWN_TURN }),
    suggest: el("div", { class: "suggest" }),
    suggestList: el("ol", { class: "suggest-list", "aria-label": "Suggested bans" }),
    suggestNote: el("p", { class: "tally-note" }),
    suggestHow: el("p", { class: "tally-note" }),
    list: el("ol", { class: "runners", "aria-label": "Top 5 forecast" }),
    status: el("p", { class: "visually-hidden", "aria-live": "polite" }),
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
  view.suggest.append(el("p", { class: "col-head", text: "Suggested bans" }), view.suggestList, view.suggestNote,
    el("details", { class: "how-fold" }, el("summary", { class: "col-head", text: "How these 3 are chosen" }), view.suggestHow));
  view.fold = forecastFold(view.list, OWN_BANS);
  renderSuggestNote();
  renderStripToggle(false);
  renderSpeed();
  root.replaceChildren(el("div", { class: "replay-layout" }, head,
    el("div", { class: "controls" },
      el("label", { class: "field" }, el("span", { class: "col-head", text: "Series" }), view.picker),
      el("div", { class: "field" }, el("span", { class: "col-head", id: "replay-games", text: "Game" }), view.tabs, view.totals),
      el("div", { class: "transport", role: "group", "aria-label": "Playback" }, view.back, view.play, view.fwd, view.speeds),
      view.toPlan),
    el("aside", { class: "form", "aria-label": "Forecast" }, view.head, view.sub, view.own, view.suggest, view.fold.node,
      view.status, view.next),
    view.scratched,
    el("div", { class: "board-col" }, view.board, view.feedNote)));
}

function openGame(index, step = null) {
  stop();
  s.gameIndex = index;
  s.game = s.series.games[index];
  s.pos = step === null ? 0 : Math.min(step, s.game.actions.length);
  renderTabs();
  renderTotals();
  renderMeta();
  renderScratched();
  renderBoard();
  view.list.replaceChildren();
  render(false);
  if (s.game.actions.length && step === null) play();
}

// Each game's button carries its opponent call count, so every game's result is in view, not only the one shown.
function renderTabs() {
  view.tabs.replaceChildren(...s.series.games.map((g, i) => {
    const { called, counted } = tally(g.actions);
    return el("button", {
      class: "tab tab-count", type: "button", "aria-pressed": String(i === s.gameIndex), onclick: () => openGame(i),
      "aria-label": `Game ${g.number}: ${called} of ${counted} called`,
    }, el("span", { text: `Game ${g.number}` }), el("span", { class: "tab-score", text: `${called}/${counted}` }));
  }));
}

function renderTotals() {
  const t = s.totals;
  view.totals.hidden = !t || !t.actions || !s.series.cloud9;
  if (view.totals.hidden) return;
  view.totals.textContent = `Over all ${t.games} ${CLOUD9} games in 2026: ${t.called} of ${t.actions} opponent actions called, ${Math.round(t.pct)}%.`;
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
  view.board.replaceChildren(...Object.keys(SIDE_NAMES).map(sideColumn));
  const n = s.game.actions.length;
  view.feedNote.textContent = n && n < ACTIONS ? `The data feed for this game has ${n} of ${ACTIONS} actions.` : "";
}

function sideColumn(side) {
  const team = s.game[side];
  const slots = { ban: [], pick: [] };
  s.game.actions.forEach((a, i) => { if (a.side === side) slots[a.type].push(slot(i)); });
  return boardSide(side, team ? team.name.trim() : "Unknown team", slots);
}

function slot(index) {
  const li = boardSlot(index);
  view.slots.set(index, li);
  return li;
}

// s.pos actions have landed; the panel shows action s.pos (the next one), the last landed slot its result.
function render(animate) {
  const n = s.game.actions.length;
  const landed = Math.min(n, s.pos);
  updateBoard(landed, animate);
  if (landed >= n) renderDone();
  else renderForecast(s.game.actions[landed], landed);
  renderTally(landed, animate);
  updateTransport();
  renderPlanLink();
  writeHash();
}

// The real players' ids for "Open in Plan": from the form Plan reads for this series (the opponent's latest series
// snapshot) when there is one, else from the latest rosters in teams.json.
async function loadPlayers(series) {
  const teams = await loadTeams();
  const opp = series.cloud9 ? series.teams.find((t) => t.name.trim() !== CLOUD9) : null;
  const team = opp && teams.teams.find((t) => t.id === opp.id);
  const latest = team && team.latest_series;
  const doc = latest && latest.series_id === series.series_id ? await loadSnapshot(series.series_id) : teams;
  return playerIds(doc.teams);
}

// The board as it stands, in Plan, with every pick on the player who really played it, so Plan's top 5 for each
// action is Replay's. Shown on Cloud9 Kia series once the player ids have loaded.
function renderPlanLink() {
  const opp = opponent();
  view.toPlan.hidden = !opp || !s.players;
  if (view.toPlan.hidden) return;
  const pos = Math.min(s.pos, s.game.actions.length);
  view.toPlan.href = planHash(planState({ series: s.series, game: s.game, pos, team: opp.id, players: s.players }));
}

function updateBoard(landed, animate) {
  for (const [i, li] of view.slots) {
    const box = li.querySelector(".slot-champ");
    const action = s.game.actions[i];
    const name = i < landed ? action.champion : "";
    if (box.dataset.name !== name) {
      box.dataset.name = name;
      const t = name ? tile(name) : null;
      if (t && animate && i === landed - 1 && !reducedMotion()) t.classList.add("landing");
      box.replaceChildren(...(t ? [t, slotMark(action), slotPlayer(action)] : []));
    }
    li.classList.toggle("is-next", i === landed);
    setSlotResult(li, i === landed - 1 ? action : null);
  }
  view.status.textContent = landed ? resultText(s.game.actions[landed - 1]) : "";
}

function resultText(action) {
  if (!action.forecast) return `${action.champion}: no forecast, it was already off the board.`;
  const result = actionResult(action, TOP, opponentId());
  if (result.kind === "own") return `${teamName(action.team_id)} ${action.type === "ban" ? "banned" : "picked"} ${action.champion}.`;
  const rank = ordinal(action.forecast.rank);
  return result.kind === "called" ? `Called: ${action.champion}, ranked ${rank}.` : `Missed: ${action.champion} was ranked ${rank}.`;
}

// The result of the action that just landed, in a line under its board slot (none for Cloud9 Kia's own).
function setSlotResult(li, action) {
  const old = li.querySelector(".slot-result");
  if (old) old.remove();
  if (!action) return;
  const { kind, text } = actionResult(action, TOP, opponentId());
  if (text) li.append(el("span", { class: `slot-result is-${kind}`, "aria-hidden": "true", text }));
}

// A check or a cross on a scored action's tile; nothing on Cloud9 Kia's own or an action with no forecast.
function slotMark(action) {
  const result = actionResult(action, TOP, opponentId());
  if (result.kind !== "called" && result.kind !== "missed") return "";
  const called = result.kind === "called";
  return el("span", { class: called ? "slot-mark is-called" : "slot-mark is-missed", title: result.text },
    icon(called ? "check" : "cross"), el("span", { class: "visually-hidden", text: called ? "called" : "missed" }));
}

function slotPlayer(action) {
  return action.player ? el("span", { class: "slot-player", text: action.player }) : "";
}

function teamName(teamId) {
  const team = s.series.teams.find((t) => t.id === teamId);
  return team ? team.name.trim() : "Unknown team";
}

function renderForecast(action, index) {
  const suggestion = action.forecast && action.forecast.ban_suggestion;
  const team = teamName(action.team_id);
  view.head.textContent = suggestion ? `${team} ban: suggested` : `Next: ${team} ${action.type}`;
  view.sub.textContent = `Action ${index + 1} of ${s.game.actions.length} · ${SIDE_NAMES[action.side] || "side unknown"}`;
  view.own.hidden = !isCloud9(action.team_id);
  view.next.replaceChildren();
  renderSuggestion(suggestion);
  if (!action.forecast) {
    rerank(view.list, [], runnerRow);
    view.next.replaceChildren(el("p", { class: "verdict is-none", text: `No forecast: ${action.champion} was already off the board.` }));
    return;
  }
  rerank(view.list, runnerItems(action.forecast.top5.map((r) => ({ ...r, why: whyLine(r.why, s.game.started_at) }))), runnerRow);
}

// Cloud9 Kia's ban turns: the 3 suggested bans, unscored like every Cloud9 Kia action; the forecast of what Cloud9
// Kia would ban folds away behind a closed disclosure.
function renderSuggestion(suggestion) {
  view.suggest.hidden = !suggestion;
  setFolded(view.fold, Boolean(suggestion));
  if (!suggestion) return;
  view.suggestList.replaceChildren(...suggestion.map((x) => el("li", { class: "suggest-item" },
    el("span", { class: "suggest-name" }, tile(x.champion)),
    el("span", { class: "runner-why", text: banWhy(x.why, s.game.started_at, chosenScorer(s.numbers)) }))));
}

// The suggestion's 2026 rate in one visible line; what it is (numbers.json names its scorer; nothing is claimed
// before it loads) and why, behind the closed "How these 3 are chosen".
function renderSuggestNote() {
  const what = s.numbers ? describeScorer(chosenScorer(s.numbers)) : "";
  view.suggestNote.textContent = suggestionRate(s.numbers);
  view.suggestHow.textContent = [what, selectionNote(s.numbers)].filter(Boolean).join(" ");
}

function renderDone() {
  const n = s.game.actions.length;
  view.head.textContent = n ? "Draft complete" : "No draft recorded";
  view.sub.textContent = n ? `${n} actions in game ${s.game.number}` : "This game has no ban or pick events in the data.";
  view.own.hidden = true;
  renderSuggestion(null);
  rerank(view.list, [], runnerRow);
  const following = s.series.games[s.gameIndex + 1];
  view.next.replaceChildren(...(following
    ? [el("button", { class: "btn", type: "button", onclick: () => openGame(s.gameIndex + 1) }, icon("forward"), `Play game ${following.number}`)]
    : []));
}

function opponent() {
  if (!s.series.cloud9) return null;
  return s.series.teams.find((t) => t.name.trim() !== CLOUD9) || null;
}

function opponentId() {
  const opp = opponent();
  return opp ? opp.id : null;
}

function isCloud9(teamId) {
  const team = s.series.teams.find((t) => t.id === teamId);
  return Boolean(team && team.name.trim() === CLOUD9);
}

// Opponent actions (both teams' outside Cloud9 Kia series) with a forecast, and how many were called in the top 5.
function tally(actions) {
  const opp = opponentId();
  const counted = actions.filter((a) => isScored(a, opp));
  return { counted: counted.length, called: counted.filter((a) => a.forecast.rank <= TOP).length, last: counted[counted.length - 1] };
}

// The scoreboard next to the title: called / counted so far. A figure that changes ticks; the called figure
// holds the green while the latest counted action was called.
function renderTally(landed, animate) {
  const opp = opponent();
  const { called, counted, last } = tally(s.game.actions.slice(0, landed));
  setFigure(view.called, called, animate);
  setFigure(view.counted, counted, animate);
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
  const end = s.game.actions.length;
  view.play.replaceChildren(icon(s.playing ? "pause" : "play"), s.playing ? "Pause" : s.pos >= end && end ? "Replay" : "Play");
  view.play.disabled = end === 0;
  view.back.disabled = s.pos === 0;
  view.fwd.disabled = s.pos >= end;
  view.status.setAttribute("aria-live", s.playing ? "off" : "polite");
}

function togglePlay() {
  if (s.playing) stop();
  else play();
}

function play() {
  if (s.pos >= s.game.actions.length) {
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
  timer = setTimeout(tick, STEP_MS / s.speed);
}

function setSpeed(speed) {
  s.speed = speed;
  renderSpeed();
  if (!s.playing) return;
  clearTimeout(timer);
  schedule();
}

function renderSpeed() {
  for (const b of view.speeds.children) b.setAttribute("aria-pressed", String(Number(b.dataset.speed) === s.speed));
}

function tick() {
  s.pos += 1;
  render(true);
  if (s.pos >= s.game.actions.length) stop();
  else schedule();
}

function step(direction) {
  stop();
  s.pos = Math.max(0, Math.min(s.game.actions.length, s.pos + direction));
  render(direction > 0);
}

function goTo(pos) {
  stop();
  s.pos = Math.min(pos, s.game.actions.length);
  render(false);
}
