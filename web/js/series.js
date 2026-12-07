// Series: before game 1 of a Cloud9 Kia series, the rest of the series played many times by the forecast drafting for
// both teams (ff/series_backtest.py, trimmed by ff/forecast_export.py). One column per game: the selected team's 15
// most likely picks. On load the columns fill left to right, then each played game's real picks land on its column.
// Series, team and a paused step are in the URL.

import { CLOUD9, loadForecast, loadForecastIndex } from "./data.js";
import { reducedMotion } from "./flip.js";
import {
  LIST, columnTally, columns, defaultSeries, goneLine, hasLanded, pickedLine, seriesTally, stageAt, steps, takeAway,
  takeLine, teamAt,
} from "./forecast.js";
import { parseHash, seriesFromHash, seriesHash } from "./hash.js";
import { LOAD_FAILED, el, formatDate, icon, notice, tile } from "./ui.js";

const STEP_MS = 650;
const TITLE = "Before game 1: the rest of the series";

let root = null;
let view = null;
let timer = null;
const s = { index: [], entry: null, doc: null, team: "opp", cols: [], step: 0, playing: false };

export async function mount(section) {
  root = section;
  if (view) {
    await hashChanged();
    return;
  }
  await start();
}

// Back, forward or an edited link: open the series, team and step the URL names, if they differ from the ones shown.
export async function hashChanged() {
  if (!view || !s.doc) return;
  const wanted = seriesFromHash(parseHash(location.hash).raw);
  if (s.index.some((e) => e.series_id === wanted.id) && wanted.id !== s.entry.series_id) {
    await openSeries(wanted.id, wanted.team, wanted.step);
    return;
  }
  if (wanted.id === s.entry.series_id && wanted.team !== s.team) setTeam(wanted.team);
  if (wanted.id === s.entry.series_id && wanted.step !== null && wanted.step !== s.step) {
    stop();
    s.step = Math.min(wanted.step, steps(s.cols));
    render(false);
  }
  writeHash();
}

export function pause() {
  stop();
}

function heading() {
  return el("header", { class: "screen-head" }, el("h2", { id: "series-title", tabindex: "-1", text: TITLE }));
}

async function start() {
  root.replaceChildren(heading(), el("p", { class: "loading", text: "Loading the series forecast…" }));
  try {
    s.index = (await loadForecastIndex()).slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
    if (!s.index.length) {
      root.replaceChildren(heading(), el("p", { class: "empty", text: `No series forecast yet: the pipeline has not written one for a ${CLOUD9} series.` }));
      return;
    }
    const wanted = seriesFromHash(parseHash(location.hash).raw);
    const known = s.index.some((e) => e.series_id === wanted.id);
    await openSeries(known ? wanted.id : defaultSeries(s.index).series_id, wanted.team, known ? wanted.step : null);
  } catch {
    showError(start);
  }
}

function showError(retry) {
  stop();
  view = null;
  root.replaceChildren(heading(), notice(LOAD_FAILED, retry));
}

// step: where to wait (a copied URL of a paused screen); null plays the on-load moment from the start (instant with
// reduced motion).
async function openSeries(id, team, step = null) {
  stop();
  try {
    s.doc = await loadForecast(id);
  } catch {
    showError(() => openSeries(id, team, step));
    return;
  }
  s.entry = s.index.find((e) => e.series_id === id);
  s.team = team;
  if (!view) buildView();
  view.picker.value = id;
  buildColumns();
  renderStatic();
  const total = steps(s.cols);
  s.step = step !== null ? Math.min(step, total) : reducedMotion() ? total : 0;
  render(false);
  if (step === null && s.step < total) play();
}

function opponentName() {
  const opp = s.doc.games.length ? teamAt(s.doc.games[0], "opp") : null;
  return opp ? opp.name.trim() : "Their opponent";
}

function seriesOption(e) {
  const others = e.teams.filter((t) => t.trim() !== CLOUD9).join(" vs ") || e.teams.join(" vs ");
  return [others, e.date ? formatDate(e.date) : "", `${e.games_played} played`].filter(Boolean).join(" · ");
}

function buildView() {
  const head = heading();
  view = {
    title: head.querySelector("h2"),
    meta: el("p", { class: "screen-meta" }),
    picker: el("select", { id: "series-picker", onchange: (e) => pickSeries(e.target.value) },
      s.index.map((e) => el("option", { value: e.series_id, text: seriesOption(e) }))),
    teams: el("div", { class: "pills", role: "group", "aria-labelledby": "series-team" }),
    play: el("button", { class: "btn btn-primary btn-play", type: "button", onclick: togglePlay }),
    hits: el("strong", { class: "tally-n" }),
    of: el("strong", { class: "tally-n" }),
    tallyNote: el("span", { class: "tally-note" }),
    cue: el("p", { class: "field-note swipe-cue" }),
    grid: el("div", { class: "prep-grid", role: "list" }),
    status: el("p", { class: "visually-hidden", "aria-live": "polite" }),
    takeTitle: el("h3", { class: "form-head", id: "take-title", text: "Take it away early" }),
    take: el("ol", { class: "take-list" }),
    cols: [],
  };
  head.classList.add("has-tally");
  head.append(el("p", { class: "tally" },
    el("span", { class: "tally-figure" }, view.hits, el("span", { class: "tally-of", text: " of " }), view.of),
    el("span", { class: "tally-caption" }, el("span", { class: "tally-line", text: `real picks on the ${LIST}-champion lists` }), view.tallyNote)),
  view.meta);
  root.replaceChildren(el("div", { class: "series-layout" }, head,
    el("div", { class: "controls" },
      el("label", { class: "field" }, el("span", { class: "col-head", text: "Series" }), view.picker),
      el("div", { class: "field" }, el("span", { class: "col-head", id: "series-team", text: "Whose picks" }), view.teams),
      el("div", { class: "transport", role: "group", "aria-label": "Playback" }, view.play)),
    view.cue, view.grid, view.status,
    el("section", { class: "take", "aria-labelledby": "take-title" }, view.takeTitle,
      el("p", { class: "form-sub", text: "From the forecast, not measured as advice." }), view.take),
    el("p", { class: "quiet-link" }, "More of the earlier forecast: ", el("a", { href: "#replay", text: "Replay a draft" }), " · ",
      el("a", { href: "#plan", text: "Plan a draft" }), " · ", el("a", { href: "#lint", text: "Back to the Linter" }))));
}

async function pickSeries(id) {
  await openSeries(id, s.team);
}

function setTeam(team) {
  s.team = team;
  buildColumns();
  renderStatic();
  render(false);
}

function chooseTeam(team) {
  if (team === s.team) return;
  setTeam(team);
  writeHash(true);
}

// The parts that change only with the series or the team.
function renderStatic() {
  const e = s.entry;
  const opp = opponentName();
  view.title.textContent = `${TITLE}, played ${s.doc.sims.toLocaleString("en-GB")} times`;
  view.meta.textContent = [`${CLOUD9} vs ${opp}`, e.event, e.date ? formatDate(e.date) : ""].filter(Boolean).join(" · ");
  view.teams.replaceChildren(...[["opp", opp], ["c9", CLOUD9]].map(([key, label]) => el("button", {
    class: "pill", type: "button", "aria-pressed": String(key === s.team), onclick: () => chooseTeam(key),
  }, label)));
  const more = s.cols.length > 1 ? `Swipe for games 2-${s.cols[s.cols.length - 1].number}` : "";
  view.cue.replaceChildren(...(more ? [more, icon("forward")] : []));
  view.grid.style.setProperty("--cols", String(s.cols.length));
  renderTake(opp);
}

function renderTake(opp) {
  const items = takeAway(s.doc);
  const last = s.doc.games.length ? s.doc.games[s.doc.games.length - 1].number : 0;
  view.take.replaceChildren(...(items.length
    ? items.map((x) => el("li", { class: "take-item" }, tile(x.champion), el("span", { class: "take-line", text: takeLine(x, opp, last) })))
    : [el("li", { class: "empty", text: last >= 3
      ? `No champion is on both ${CLOUD9}'s game 1-2 lists and ${opp}'s game 3+ lists.`
      : "The forecast for this series stops before game 3." })]));
}

function buildColumns() {
  s.cols = columns(s.doc, s.team);
  view.cols = s.cols.map(column);
  view.grid.replaceChildren(...view.cols.map((c) => c.node));
}

function column(col) {
  const id = `prep-game-${col.number}`;
  const top = col.rows.length ? col.rows[0].share : 1;
  const rows = col.rows.map((r, i) => {
    const li = el("li", { class: "prep-row", style: `--i:${i}` },
      el("span", { class: "runner-rank", text: r.rank }),
      el("span", { class: "runner-name" }, tile(r.champion), el("span", { class: "mark" })),
      el("span", { class: "prep-share", text: pickedLine(r.share) }),
      el("span", { class: "runner-bar", "aria-hidden": "true" }, el("i", { style: `width:${Math.max(2, (r.share / top) * 100)}%` })),
      r.burned > 0 ? el("span", { class: "prep-gone" }, el("span", { class: "gone-rule", "aria-hidden": "true" }), goneLine(r.burned, col.number)) : null);
    return { li, row: r };
  });
  const tally = el("p", { class: "prep-tally" });
  const missed = el("div", { class: "prep-missed" });
  const node = el("section", { class: "prep-col is-empty", role: "listitem", "aria-labelledby": id },
    el("header", { class: "prep-head" },
      el("h3", { class: "prep-title", id, text: `Game ${col.number}` }),
      col.played ? tally : el("p", { class: "prep-tally is-none", text: "No full draft of this game in the data" })),
    el("ol", { class: "prep-list", "aria-label": `Game ${col.number}: the ${LIST} most likely picks` }, rows.map((x) => x.li)),
    missed);
  return { node, rows, tally, missed, filled: false, landed: false };
}

// animate: a step of the on-load moment (the newly filled column's rows and the landed picks move in).
function render(animate) {
  const stage = stageAt(s.cols, s.step);
  s.cols.forEach((col, i) => {
    const v = view.cols[i];
    const filled = i < stage.filled;
    if (filled !== v.filled) {
      v.node.classList.toggle("is-empty", !filled);
      v.node.classList.toggle("is-filling", filled && animate);
      v.filled = filled;
    }
    const landed = hasLanded(s.cols, i, stage);
    if (landed !== v.landed) {
      land(col, v, landed, animate);
      if (landed && animate) view.status.textContent = `Game ${col.number}: ${columnTally(col)}.`;
    }
  });
  renderTally(stage);
  renderTransport();
  writeHash();
}

function land(col, v, landed, animate) {
  v.landed = landed;
  v.node.classList.toggle("is-landed", landed);
  for (const { li, row } of v.rows) {
    const called = landed && row.called;
    li.classList.toggle("is-called", called);
    li.querySelector(".mark").replaceChildren(...(called ? [icon("check"), el("span", { class: "mark-word", text: "Called" })] : []));
    li.querySelector(".tile").classList.toggle("landing", called && animate);
  }
  v.tally.textContent = landed ? columnTally(col) : "";
  v.missed.replaceChildren(...(landed && col.missed.length
    ? [el("p", { class: "col-head", text: `Missed (${col.missed.length})` }),
      el("ul", { class: "strip" }, col.missed.map((c) => el("li", {}, tile(c, { class: "tile is-missed" }))))]
    : []));
}

// The scoreboard: real picks on the lists over the games landed so far.
function renderTally(stage) {
  const done = s.cols.filter((_, i) => hasLanded(s.cols, i, stage));
  const t = seriesTally(done, s.cols);
  const all = seriesTally(s.cols);
  view.hits.textContent = t.hits;
  view.of.textContent = t.of;
  const team = s.team === "c9" ? CLOUD9 : opponentName();
  view.tallyNote.textContent = all.totalGames ? `${t.games} of ${all.totalGames} played games checked · ${team}`
    : `${team}: no played game to check yet`;
}

function renderTransport() {
  const end = s.step >= steps(s.cols);
  view.play.replaceChildren(icon(s.playing ? "pause" : "play"), s.playing ? "Pause" : end ? "Replay" : "Play");
}

function writeHash(push = false) {
  if (parseHash(location.hash).route !== "series" && location.hash) return;
  const step = s.step < steps(s.cols) ? s.step : null;
  const hash = seriesHash({ id: s.entry.series_id, team: s.team, step });
  if (location.hash === hash) return;
  if (push) history.pushState(null, "", hash);
  else history.replaceState(history.state, "", hash);
}

function togglePlay() {
  if (s.playing) {
    stop();
    return;
  }
  if (s.step >= steps(s.cols)) {
    s.step = 0;
    render(false);
  }
  if (reducedMotion()) {
    s.step = steps(s.cols);
    render(false);
    return;
  }
  play();
}

function play() {
  s.playing = true;
  renderTransport();
  timer = setTimeout(tick, STEP_MS);
}

function stop() {
  s.playing = false;
  clearTimeout(timer);
  timer = null;
  if (view && s.doc) {
    renderTransport();
    writeHash();
  }
}

function tick() {
  s.step += 1;
  const end = s.step >= steps(s.cols);
  if (end) s.playing = false;
  render(true);
  if (!end) timer = setTimeout(tick, STEP_MS);
}
