// Plan: a live draft board for the next game of a series. Pick an opponent and its side, scratch the champions
// burned in earlier games, then enter the real bans and picks in order; before each one the forecast shows its top 5.
// A fresh board reads the latest form (teams.json); a loaded real series reads the form as of the start of its game 3
// (snapshots/{series_id}.json), the state Replay forecasts that game from, so nothing from game 3 or after it reaches
// the forecasts, reasons or pools.

import {
  banWhy, chosenScorer, describeScorer, nextPickSlot, rivalState, selectionNote, suggestBans, suggestionRate,
} from "./bans.js";
import { allChampions } from "./champions.js";
import { CLOUD9, loadModel, loadNumbers, loadSnapshot, loadTeams } from "./data.js";
import { boardSides, boardState, pickOwners, teamDecks } from "./board.js";
import { ORDER } from "./draft.js";
import { rerank } from "./flip.js";
import { GAMES, parseHash, planFromHash, planHash } from "./hash.js";
import { prepare, rank, snapshotSim, whyFacts, whyLine } from "./model.js";
import { comfortOf } from "./pool.js";
import { PICKS_PER_GAME, impliedGame as impliedBy, nextGame, replaceQuestion } from "./rules.js";
import { burnEnter, canonical, draftEnter, keepQuery, searchHits, takenLabel, unknownNote } from "./search.js";
import {
  LOAD_FAILED, SIDE_NAMES, boardSide, boardSlot, cleanName, el, forecastFold, formatDate, icon, notice, runnerItems,
  runnerRow, setFolded, tile,
} from "./ui.js";

const SEARCH_LIMIT = 24;
const MAX_GAME = GAMES;
const SMALL_COLUMN = 10;
const LEAGUES = [["LCS", "LCS 2026"], ["LEC", "LEC 2026"]];
const COMFORT_LINE = "Comfort picks: champions a player played at least twice in their own last 20 games, with how many of those games. Runs dry: 2 or fewer comfort picks still open.";
const SHIFT_COLUMNS = [["g1", "Game 1s"], ["g3", "Game 3"], ["g45", "Games 4-5"]];
const OWN_BANS = `What ${CLOUD9} usually bans here (forecast)`;
const SNAPSHOT_FAILED = "The form as of game 3 of this series did not load. Check your connection and try again.";
const NO_SNAPSHOT = "No saved form for the series in this link: the board uses the latest form.";

let root = null;
let view = null;
const s = {
  teams: null, model: null, numbers: null, names: [], champIndex: new Map(), cloud9: null, team: null, side: "blue",
  vs: "", scratched: new Set(), draft: [], burnQuery: "", draftQuery: "", burnNote: "", draftNote: "", source: "",
  switched: "", latest: null, series: "", snapshot: null, snapshots: new Map(), game: null, who: new Map(), moving: null,
};

export async function mount(section) {
  root = section;
  if (view) {
    await hashChanged();
    return;
  }
  await start();
}

// Back, forward or an edited link: restore the board the URL describes. A bare #plan keeps the board shown.
export async function hashChanged() {
  if (!view) return;
  const { route, raw } = parseHash(location.hash);
  if (route !== "plan") return;
  if (raw.team && location.hash !== planHash(urlState())) {
    await applyUrl(planFromHash(raw));
    update();
  } else {
    writeHash();
  }
}

async function start() {
  root.replaceChildren(heading("Before game 1"), el("p", { class: "loading", text: "Loading teams and the forecast model…" }));
  try {
    const [teams, model] = await Promise.all([loadTeams(), loadModel()]);
    s.teams = teams;
    s.model = prepare(model);
    s.latest = {
      as_of: teams.as_of, patch: teams.patch, patch_games: teams.patch_games, meta: teams.meta, sim: s.model.sim,
      roles: teams.champion_roles || [], teams: null,
    };
    loadNumbers().then((numbers) => { s.numbers = numbers; if (view) update(); }).catch(() => {});
    s.champIndex = new Map(teams.champions.map((c, i) => [c, i]));
    s.names = allChampions(teams.champions);
    s.cloud9 = teams.teams.find((t) => cleanName(t.name) === CLOUD9) || null;
    const options = opponents();
    if (!options.length) {
      root.replaceChildren(heading("Before game 1"), el("p", { class: "empty", text: "No LCS or LEC 2026 teams in the data yet." }));
      return;
    }
    s.team = defaultOpponent(options);
    buildView(options);
    const { route, raw } = parseHash(location.hash);
    if (route === "plan" && raw.team) await applyUrl(planFromHash(raw));
    update();
  } catch {
    view = null;
    root.replaceChildren(heading("Before game 1"), notice(LOAD_FAILED, start));
  }
}

function opponents() {
  return s.teams.teams.filter((t) => t !== s.cloud9).sort((a, b) => cleanName(a.name).localeCompare(cleanName(b.name)));
}

// Cloud9 Kia's opponent in its latest real series, else the first team.
function defaultOpponent(options) {
  const latest = s.cloud9 && s.cloud9.latest_series;
  return options.find((t) => latest && latest.other && t.id === latest.other.id) || options[0];
}

// The team on the other side of the board: Cloud9 Kia, or the opponent's real rival after loading a series
// against another team. {team, name}; team is null when that team is not in teams.json.
function rival() {
  if (!s.vs) return { team: s.cloud9, name: CLOUD9 };
  const team = s.teams.teams.find((t) => t.id === s.vs);
  if (team) return { team, name: cleanName(team.name) };
  const other = s.team.latest_series && s.team.latest_series.other;
  return { team: null, name: other && other.id === s.vs ? cleanName(other.name) : "Their opponent" };
}

function knownRival(id) {
  const other = s.team.latest_series && s.team.latest_series.other;
  return Boolean(id) && (s.teams.teams.some((t) => t.id === id) || Boolean(other && other.id === id));
}

// The form the board reads: as of the loaded series' game 3, else the latest. {as_of, patch, patch_games, meta, sim,
// roles, teams}; teams (the snapshot's, by id) is null for the latest form, which keeps each team's own.
function form() {
  return s.snapshot || s.latest;
}

// A team as the board reads it: with its form as of the loaded series' game 3 (null if the snapshot lacks it, so no
// later form slips in), else as in teams.json.
function formed(team, id) {
  if (!s.snapshot) return team;
  const f = s.snapshot.teams.get(id);
  return f ? { ...team, ...f } : null;
}

async function fetchSnapshot(id) {
  if (!s.snapshots.has(id)) {
    const doc = await loadSnapshot(id);
    s.snapshots.set(id, {
      ...doc, sim: snapshotSim(doc.similarity), roles: doc.champion_roles || [], teams: new Map(doc.teams.map((t) => [t.id, t])),
    });
  }
  return s.snapshots.get(id);
}

// Read the form as of a real series' game 3 (id: the opponent's latest series), or the latest form (id ""). False
// when the snapshot did not load; the board then keeps the latest form.
async function useSeries(id) {
  try {
    s.snapshot = id ? await fetchSnapshot(id) : null;
    s.series = id;
    return true;
  } catch {
    s.snapshot = null;
    s.series = "";
    return false;
  }
}

// URL state -> board: unknown names are dropped, and the draft stops at the first action that could not happen.
async function applyUrl(wanted) {
  s.team = opponents().find((t) => t.id === wanted.team) || s.team;
  const latest = s.team.latest_series;
  const known = Boolean(latest && wanted.series === latest.series_id);
  const loaded = await useSeries(known ? wanted.series : "");
  s.side = wanted.side;
  s.game = wanted.game;
  s.vs = wanted.vs !== s.team.id && knownRival(wanted.vs) ? wanted.vs : "";
  s.scratched = new Set(wanted.burn.map((name) => canonical(name, s.names)).filter(Boolean));
  s.draft = [];
  for (const name of wanted.draft) {
    const champion = canonical(name, s.names);
    if (!champion || s.draft.length >= ORDER.length || takenReason(champion)) break;
    s.draft.push(champion);
  }
  s.who = new Map(wanted.who.filter(([k]) => k < s.draft.length && ORDER[k].type === "pick"));
  s.moving = null;
  s.burnNote = s.draftNote = s.switched = "";
  s.source = wanted.series && !(known && loaded) ? NO_SNAPSHOT : "";
  view.team.value = s.team.id;
}

function urlState() {
  return {
    team: s.team.id, side: s.side, vs: s.vs, series: s.series, game: s.game, burn: [...s.scratched].sort(), draft: s.draft,
    who: [...s.who].sort((a, b) => a[0] - b[0]),
  };
}

// push: a new browser history entry, so Back steps back through the board; otherwise the URL is only corrected.
function writeHash(push = false) {
  if (parseHash(location.hash).route !== "plan") return;
  const hash = planHash(urlState());
  if (location.hash === hash) return;
  if (push) history.pushState(null, "", hash);
  else history.replaceState(history.state, "", hash);
}

function heading(title) {
  return el("header", { class: "screen-head" }, el("h2", { id: "plan-title", tabindex: "-1", text: title }));
}

function searchInput(id, placeholder, oninput, onkeydown) {
  return el("input", { id, type: "search", autocomplete: "off", spellcheck: "false", enterkeyhint: "done", placeholder, oninput, onkeydown });
}

function buildView(options) {
  const head = heading("");
  view = {
    title: head.querySelector("h2"),
    meta: el("p", { class: "screen-meta" }),
    team: el("select", { id: "plan-team", onchange: (e) => chooseTeam(e.target.value) },
      LEAGUES.map(([code, label]) => el("optgroup", { label },
        options.filter((t) => t.league === code).map((t) => el("option", { value: t.id, text: cleanName(t.name) }))))),
    sides: el("div", { class: "pills", role: "group", "aria-labelledby": "plan-side" },
      ["blue", "red"].map((side) => el("button", { class: "pill", type: "button", "data-side": side, onclick: () => chooseSide(side) },
        side === "blue" ? "Blue" : "Red"))),
    switched: el("p", { class: "field-note switch-note", "aria-live": "polite" }),
    games: el("select", { id: "plan-game", onchange: (e) => chooseGame(Number(e.target.value)) },
      Array.from({ length: MAX_GAME }, (_, i) => el("option", { value: String(i + 1), text: `Game ${i + 1}` }))),
    load: el("button", { class: "btn", type: "button", onclick: loadRealSeries }),
    loadNote: el("p", { class: "field-note", "aria-live": "polite" }),
    burnLabel: el("span", { class: "col-head", id: "plan-burn-label" }),
    burn: searchInput("plan-burn", "Type a champion, Enter to scratch", (e) => { s.burnQuery = e.target.value; s.burnNote = ""; renderBurnSearch(); }, burnKey),
    burnUnknown: el("p", { class: "field-note unknown-note", id: "plan-burn-unknown", "aria-live": "polite" }),
    burnNote: el("p", { class: "field-note", "aria-live": "polite" }),
    burnResults: el("div", { class: "results" }),
    scratchHead: el("p", { class: "col-head" }),
    scratched: el("div", { class: "strip" }),
    clear: el("button", { class: "btn btn-quiet", type: "button", onclick: clearScratched }, icon("cross"), "Clear all"),
    board: el("div", { class: "board", "aria-label": "Draft board" }),
    slots: [],
    next: el("h3", { class: "form-head", id: "plan-next" }),
    nextSub: el("p", { class: "form-sub" }),
    own: el("p", { class: "form-note" }),
    suggest: el("div", { class: "suggest" }),
    suggestList: el("ol", { class: "runners suggest-list", "aria-label": "3 suggested bans, tap one to enter it" }),
    suggestNote: el("p", { class: "tally-note" }),
    suggestHow: el("p", { class: "tally-note" }),
    nextGame: el("button", { class: "btn btn-primary", type: "button", onclick: startNextGame }),
    draftLabel: el("span", { class: "col-head", id: "plan-draft-label" }),
    draftSearch: searchInput("plan-draft", "Type the real champion, Enter", (e) => { s.draftQuery = e.target.value; s.draftNote = ""; renderDraftSearch(); }, draftKey),
    draftNote: el("p", { class: "field-note unknown-note", id: "plan-draft-note", "aria-live": "polite" }),
    draftResults: el("div", { class: "results" }),
    runners: el("ol", { class: "runners", "aria-label": "Top 5 forecast, tap one to enter it" }),
    undo: el("button", { class: "btn", type: "button", onclick: undo }, icon("back"), "Undo last"),
    reset: el("button", { class: "btn btn-quiet", type: "button", onclick: resetGame }, icon("cross"), "Reset game"),
    forecastNote: el("p", { class: "tally-note" }),
    decksSummary: el("p", { class: "decks-summary" }),
    decks: el("div", { class: "decks" }),
    ownDecksTitle: el("h3", { class: "form-head", id: "own-decks-title" }),
    ownDecksSummary: el("p", { class: "decks-summary" }),
    ownDecks: el("div", { class: "decks" }),
    habitsTitle: el("h3", { class: "form-head", id: "habits-title" }),
    habitsSub: el("p", { class: "form-sub" }),
    habits: el("div", { class: "habits-grid" }),
  };
  head.append(view.meta);
  view.suggest.append(el("p", { class: "col-head", text: "Suggested bans" }), view.suggestList, view.suggestNote,
    el("details", { class: "how-fold" }, el("summary", { class: "col-head", text: "How these 3 are chosen" }), view.suggestHow));
  view.fold = forecastFold(view.runners, OWN_BANS);
  view.burn.setAttribute("aria-describedby", "plan-burn-unknown");
  view.board.replaceChildren(...["blue", "red"].map((side) => {
    const slots = { ban: [], pick: [] };
    ORDER.forEach((a) => {
      if (a.side !== side) return;
      view.slots[a.index] = boardSlot(a.index);
      slots[a.type].push(view.slots[a.index]);
    });
    return boardSide(side, "", slots);
  }));
  root.replaceChildren(head,
    el("div", { class: "controls controls-top" },
      el("div", { class: "field" }, el("label", { class: "col-head", for: "plan-team", text: "Opponent" }), view.team, view.switched),
      el("div", { class: "field" }, el("span", { class: "col-head", id: "plan-side", text: "Opponent side" }), view.sides),
      el("div", { class: "field field-game" }, el("label", { class: "col-head", for: "plan-game", text: "Game" }), view.games),
      el("div", { class: "field" }, el("span", { class: "col-head", text: "Real games" }), view.load, view.loadNote)),
    el("div", { class: "plan-board" },
      el("section", { class: "board-col", "aria-label": "This game's draft" }, view.board),
      el("aside", { class: "form", "aria-labelledby": "plan-next" },
        view.next, view.nextSub, view.own,
        el("label", { class: "field search", for: "plan-draft" }, view.draftLabel,
          el("span", { class: "search-box" }, icon("search"), view.draftSearch)),
        view.draftNote, view.draftResults, view.suggest, view.fold.node,
        el("div", { class: "draft-actions" }, view.nextGame, view.undo, view.reset), view.forecastNote)),
    el("section", { class: "scratch-box", "aria-labelledby": "plan-burn-label" },
      el("label", { class: "field search", for: "plan-burn" }, view.burnLabel,
        el("span", { class: "search-box" }, icon("search"), view.burn)),
      view.burnUnknown, view.burnNote, view.burnResults,
      el("div", { class: "scratch-head" }, view.scratchHead, view.clear), view.scratched),
    el("div", { class: "plan-grid" },
      el("section", { class: "decks-col", "aria-labelledby": "decks-title" },
        el("h3", { class: "form-head", id: "decks-title", text: "What they can still play" }),
        el("p", { class: "deck-rule", text: COMFORT_LINE }), view.decksSummary, view.decks,
        el("section", { class: "own-decks", "aria-labelledby": "own-decks-title" }, view.ownDecksTitle, view.ownDecksSummary, view.ownDecks)),
      el("section", { class: "habits", "aria-labelledby": "habits-title" }, view.habitsTitle, view.habitsSub, view.habits)));
  view.team.value = s.team.id;
}

// A new opponent clears the scratch list and the board, after asking if either has entries.
function chooseTeam(id) {
  if (!confirmed("team")) {
    view.team.value = s.team.id;
    return;
  }
  s.team = s.teams.teams.find((t) => t.id === id);
  s.vs = s.series = "";
  s.snapshot = s.game = s.moving = null;
  s.scratched = new Set();
  clearBoard();
  s.burnNote = s.source = "";
  s.switched = `New opponent: scratch list and board cleared for ${cleanName(s.team.name)}.`;
  update();
}

// Switching sides mid-draft changes who acted at each action, so the board clears, after asking.
function chooseSide(side) {
  if (side === s.side || !confirmed("side")) return;
  clearBoard();
  s.side = side;
  update(true);
}

// Whether a change (rules.js replaceQuestion) may go ahead: nothing it would wipe, or the coach said yes.
function confirmed(change) {
  const question = replaceQuestion(change, s.scratched.size, s.draft.length);
  return !question || window.confirm(question);
}

function chooseGame(game) {
  s.game = game === impliedGame() ? null : game;
  update(true);
}

function clearBoard() {
  s.draft = [];
  s.who = new Map();
  s.moving = null;
  s.draftNote = "";
}

function addScratch(name) {
  const reason = takenReason(name);
  if (reason) {
    s.burnNote = `${name} is already ${reason}.`;
  } else {
    s.scratched.add(name);
    s.burnQuery = "";
    view.burn.value = "";
    s.burnNote = s.source = "";
  }
  update(!reason);
}

function removeScratch(name) {
  s.scratched.delete(name);
  s.source = "";
  update(true);
}

// A fresh start: nothing scratched, and the latest form again.
function clearScratched() {
  s.scratched.clear();
  s.source = s.burnNote = s.series = "";
  s.snapshot = s.game = null;
  update(true);
}

// Enter in the scratch box only adds, the first match; with none the box says so.
function burnKey(e) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const result = burnEnter(s.burnQuery, s.names, s.scratched);
  if (result.already) {
    s.burnNote = `${result.already} is already scratched.`;
    renderBurnSearch();
  } else if (result.unknown) {
    renderBurnSearch();
  } else if (result.add) {
    addScratch(result.add);
  }
}

// Enter in the draft box puts the first match on the board, as the scratch box does; otherwise the box says why
// not (no such champion, or the first match is scratched or on the board).
function draftKey(e) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const result = draftEnter(s.draftQuery, s.names, takenReason);
  if (result.enter) {
    enter(result.enter);
  } else if (result.note) {
    s.draftNote = result.note;
    renderDraftSearch();
  }
}

function enter(name) {
  if (s.draft.length >= ORDER.length) return;
  const reason = takenReason(name);
  if (reason) {
    s.draftNote = `${name} is ${reason}: pick another.`;
    renderDraftSearch();
    return;
  }
  s.draft.push(name);
  s.draftQuery = "";
  view.draftSearch.value = "";
  s.draftNote = "";
  s.moving = null;
  update(true);
}

function undo() {
  s.draft.pop();
  s.who.delete(s.draft.length);
  s.draftNote = "";
  s.moving = null;
  update(true);
}

function resetGame() {
  clearBoard();
  update(true);
}

// After a full draft: this game's 10 picks join the scratched list and the board clears for the next game, whose
// number is set outright (the header, the Game select, the scratch label and the URL all follow it).
function startNextGame() {
  const next = nextGame(s.scratched, s.draft, gameNumber());
  s.scratched = new Set(next.scratched);
  s.game = next.game;
  clearBoard();
  s.source = "";
  update(true);
  view.title.focus({ preventScroll: true });
}

// Why a champion cannot be scratched or entered now, or "" if it can.
function takenReason(name) {
  if (s.scratched.has(name)) return "scratched";
  const k = s.draft.indexOf(name);
  if (k < 0) return "";
  return `${ORDER[k].type === "ban" ? "banned" : "picked"} in this game`;
}

// The game the scratch list (or a loaded series' snapshot) implies.
function impliedGame() {
  return impliedBy(s.scratched.size, s.snapshot && s.snapshot.game);
}

// The game being drafted: the coach's choice, else the implied one. The forecast reads it.
function gameNumber() {
  return s.game || impliedGame();
}

// push: the board or the scratch list changed (an entry), so the URL gets a history entry and a box still holding a
// name no champion matches empties, its "No champion called" line with it.
function update(push = false) {
  if (push) dropUnknownQueries();
  const game = gameNumber();
  view.title.textContent = `Game ${game} draft`;
  view.games.value = String(game);
  view.meta.textContent = `${cleanName(s.team.name)} on ${s.side} side vs ${rival().name} · ${formLine()} · patch ${form().patch}`;
  for (const b of view.sides.children) b.setAttribute("aria-pressed", String(b.dataset.side === s.side));
  view.switched.textContent = s.switched;
  view.burnLabel.textContent = `Scratched before game ${game}`;
  renderLoad();
  renderBurnSearch();
  renderScratched();
  const sides = sideTeams();
  renderBoard(sides);
  renderNext(sides, game);
  renderDecks(sides);
  renderOwnDecks(sides);
  renderHabits(sides);
  writeHash(push);
}

function dropUnknownQueries() {
  s.burnQuery = view.burn.value = keepQuery(s.burnQuery, s.names);
  s.draftQuery = view.draftSearch.value = keepQuery(s.draftQuery, s.names);
}

// The one line that says which form the board reads, without its full stop.
function formLine() {
  return s.snapshot
    ? `Form as of the start of game ${s.snapshot.game}, ${formatDate(s.snapshot.as_of)}`
    : `Latest form, games up to ${formatDate(s.teams.as_of)}`;
}

function seriesLabel(latest) {
  const other = latest.other ? cleanName(latest.other.name) : "another team";
  return `${cleanName(s.team.name)} vs ${other}, ${latest.games} games from ${formatDate(latest.started_at)}`;
}

function renderLoad() {
  const latest = s.team.latest_series;
  view.load.replaceChildren(icon("flag"), "Load games 1-2 of a real series");
  view.load.disabled = !latest;
  view.loadNote.textContent = s.source || (latest
    ? seriesLabel(latest)
    : `No series of 3 or more games with ${cleanName(s.team.name)} in the data yet.`);
}

// The opponent's latest series of 3+ games against Cloud9 Kia, else against any team (teams.json picks it): its
// games 1-2 picks scratched, its game 3 side, the real other team on the board, and both teams' form as of game 3.
async function loadRealSeries() {
  const latest = s.team.latest_series;
  if (!latest || !confirmed("load")) return;
  view.load.disabled = true;
  if (!(await useSeries(latest.series_id))) {
    s.source = SNAPSHOT_FAILED;
    update();
    return;
  }
  s.scratched = new Set(latest.burned.map((name) => canonical(name, s.names)).filter(Boolean));
  s.side = latest.side;
  s.vs = latest.cloud9 || !latest.other ? "" : latest.other.id;
  clearBoard();
  s.game = null;
  s.burnNote = s.switched = "";
  s.source = `Scratched the picks of games 1-2 and cleared the board for game 3: ${seriesLabel(latest)}.`;
  update(true);
}

function renderBurnSearch() {
  view.burnNote.textContent = s.burnNote;
  view.burnUnknown.textContent = unknownNote(s.burnQuery, s.names);
  view.burnResults.replaceChildren(...results(s.burnQuery, (name) => {
    const reason = takenReason(name);
    return tile(name, { tag: "button", type: "button", scratched: Boolean(reason), label: takenLabel(reason),
      onclick: () => addScratch(name), title: reason ? `${name} is ${reason}` : `Scratch ${name}` });
  }));
}

// The matches as buttons; none when nothing matches (the box's inline line says so).
function results(query, button) {
  return searchHits(query, s.names).slice(0, SEARCH_LIMIT).map(button);
}

function renderScratched() {
  const names = [...s.scratched].sort();
  view.scratchHead.textContent = names.length ? `Scratched (${names.length}) · tap one to put it back` : "Scratched";
  view.clear.hidden = !names.length;
  view.scratched.replaceChildren(...(names.length
    ? names.map((name) => tile(name, { tag: "button", type: "button", scratched: true, onclick: () => removeScratch(name),
      title: `Put ${name} back` }))
    : [el("p", { class: "empty", text: "Nothing scratched: game 1 opens with every champion." })]));
}

// Who sits where: the opponent on the chosen side, Cloud9 Kia (or the real rival of a loaded series) on the other,
// each with the picks it has locked.
function sideTeams() {
  const other = rival();
  return boardSides({
    opp: { team: formed(s.team, s.team.id), name: cleanName(s.team.name) },
    own: { team: formed(other.team, other.team ? other.team.id : s.vs), name: other.name },
    side: s.side, draft: draftIndices(), sim: form().sim, roles: form().roles, fixed: s.who,
  });
}

function draftIndices() {
  return s.draft.map((name) => s.champIndex.get(name));
}

function renderBoard(sides) {
  for (const side of ["blue", "red"]) {
    view.board.querySelector(`.side-${side} .side-team`).textContent = sides[side].name;
    view.board.querySelector(`.side-${side}`).setAttribute("aria-label", `${SIDE_NAMES[side]}: ${sides[side].name}`);
  }
  const owners = pickOwners(sides, draftIndices());
  view.slots.forEach((li, k) => {
    const champ = li.querySelector(".slot-champ");
    const name = s.draft[k];
    const owner = owners.get(k);
    const key = name ? `${name}|${owner ? owner.id : ""}|${s.moving === k}` : "";
    if (champ.dataset.key !== key) {
      const fresh = champ.dataset.name !== name && k === s.draft.length - 1;
      champ.dataset.key = key;
      champ.dataset.name = name || "";
      champ.replaceChildren(...(name ? [tile(name, { class: fresh ? "tile landing" : "tile" }), ...pickPlayer(k, name, owner, sides)] : []));
    }
    li.classList.toggle("is-next", k === s.draft.length);
  });
}

// Under a pick: the player it went to, as a button that opens the list of the team's open players to move it to.
function pickPlayer(k, name, owner, sides) {
  if (!owner) return [];
  const label = cleanName(owner.name);
  const button = el("button", {
    class: "slot-player slot-player-btn", type: "button", "aria-expanded": String(s.moving === k),
    "aria-label": `${name}: played by ${label}. Change player`, onclick: () => toggleMoving(k),
  }, label);
  if (s.moving !== k) return [button];
  const at = sides[ORDER[k].side];
  const open = at.team.players.filter((p) => !at.locked.has(p));
  const list = el("ul", { class: "move-list", "aria-label": `Give ${name} to` },
    open.length
      ? open.map((p) => el("li", {}, el("button", { class: "btn btn-quiet move-btn", type: "button", onclick: () => movePick(k, p.id) }, cleanName(p.name))))
      : [el("li", { class: "empty", text: "Every other player has a pick" })]);
  return [button, list];
}

function toggleMoving(k) {
  s.moving = s.moving === k ? null : k;
  update();
}

function movePick(k, playerId) {
  s.who.set(k, playerId);
  s.moving = null;
  update(true);
}

function renderNext(sides, game) {
  const k = s.draft.length;
  const done = k >= ORDER.length;
  view.undo.disabled = !k;
  view.reset.disabled = !k;
  view.draftSearch.disabled = done;
  view.draftNote.textContent = s.draftNote;
  view.nextGame.hidden = !done || game >= MAX_GAME;
  view.nextGame.replaceChildren(icon("flag"), `Start game ${game + 1}`);
  if (done) {
    view.next.textContent = "Draft complete";
    view.nextSub.textContent = game < MAX_GAME
      ? `All ${ORDER.length} actions of game ${game} are in. Start game ${game + 1} to scratch its ${PICKS_PER_GAME} picks and clear the board.`
      : `All ${ORDER.length} actions of game ${game} are in. Undo last or reset the game to change it.`;
    view.own.hidden = true;
    view.suggest.hidden = true;
    setFolded(view.fold, false);
    view.draftLabel.textContent = "Enter the real champion";
    view.draftResults.replaceChildren();
    rerank(view.runners, [], runnerRow);
    view.forecastNote.textContent = "";
    return;
  }
  const action = ORDER[k];
  const acting = sides[action.side];
  const other = acting === sides.opp ? sides.own : sides.opp;
  const suggesting = action.type === "ban" && acting === sides.own && Boolean(s.cloud9 && acting.team)
    && acting.team.id === s.cloud9.id;
  view.next.textContent = suggesting ? `${CLOUD9} ban: suggested` : `Next: ${acting.name} ${action.type}`;
  view.nextSub.textContent = `Action ${k + 1} of ${ORDER.length} · ${SIDE_NAMES[action.side]}`;
  view.own.hidden = acting !== sides.own;
  view.own.textContent = `${acting.name}'s own turn, forecast as an opponent would see it`;
  view.draftLabel.textContent = `Enter the real ${action.type}`;
  renderDraftSearch();
  const state = stateAt(k, sides, game);
  view.suggest.hidden = !suggesting;
  setFolded(view.fold, suggesting);
  if (suggesting) renderSuggestion(state, acting, other);
  const runners = withWhy(state, acting, other, rank(model(), state));
  rerank(view.runners, runnerItems(runners).map((item) => ({ ...item, onpick: () => enter(item.champion) })), runnerRow);
  view.forecastNote.textContent = `${formLine()}. Computed in your browser. Tap a champion to enter it.`;
}

// The forecast model with the similarity of the form the board reads.
function model() {
  return { ...s.model, sim: form().sim };
}

// Cloud9 Kia's ban turn: the 3 bans of the scorer chosen on validation (numbers.json), with reasons.
function renderSuggestion(state, acting, other) {
  const scorer = chosenScorer(s.numbers);
  const rivalPick = rivalState(state, nextPickSlot(state.k, other.side));
  const closed = (c) => !s.teams.champions[c] || Boolean(takenReason(s.teams.champions[c]));
  const players = other.team ? other.team.players.filter((p) => !other.locked.has(p)).map((p) => ({ ...p, name: cleanName(p.name) })) : [];
  const suggested = withWhy(rivalPick, other, acting, suggestBans(model(), state, other.side, scorer), true).map((r, i) => {
    const comfort = comfortOf(players, r.index, closed);
    return comfort ? { ...r, why: banWhy({ rank: i + 1, comfort: { ...comfort, team: other.name } }, form().as_of, scorer) } : r;
  });
  rerank(view.suggestList, runnerItems(suggested).map((item) => ({ ...item, onpick: () => enter(item.champion) })), runnerRow);
  view.suggestNote.textContent = suggestionRate(s.numbers);
  view.suggestHow.textContent = [describeScorer(scorer), selectionNote(s.numbers)].filter(Boolean).join(" ");
}

// The draft box's line: a rejected Enter says why; otherwise, as in the scratch box, a query no champion matches.
function renderDraftSearch() {
  view.draftNote.textContent = s.draftNote || unknownNote(s.draftQuery, s.names);
  view.draftResults.replaceChildren(...results(s.draftQuery, (name) => {
    const reason = takenReason(name);
    return tile(name, { tag: "button", type: "button", scratched: Boolean(reason), label: takenLabel(reason),
      disabled: Boolean(reason), onclick: () => enter(name), title: reason ? `${name} is ${reason}` : `Enter ${name}` });
  }));
}

// The model's state before action k (board.js).
function stateAt(k, sides, game) {
  return boardState({
    k, game, sides, meta: form().meta, n: s.teams.champions.length, nBurned: s.scratched.size,
    unavailable: [...s.scratched, ...s.draft].map((c) => s.champIndex.get(c)).filter((c) => c !== undefined),
  });
}

// Each runner with its one-line reason. theirs: the state's acting team is not the one on the turn (a ban suggestion
// reads the opponent's next pick), so its players are named with their team.
function withWhy(state, acting, other, runners, theirs = false) {
  const f = form();
  const team = (side) => ({ name: side.name, banned: side.team ? side.team.banned_30d : s.teams.champions.map(() => 0) });
  const context = { as_of: f.as_of, patch: f.patch, patch_games: f.patch_games, own: team(acting), opp: team(other) };
  return runners.map((r) => {
    const facts = whyFacts(state, context, r.index);
    if (theirs && facts.player) facts.player = { ...facts.player, team: acting.name };
    return { ...r, why: whyLine(facts, f.as_of) };
  });
}

function renderDecks(sides) {
  renderDeckPanel(sides.opp, view.decks, view.decksSummary, true);
}

// The same panel for the team on the other side of the board (Cloud9 Kia, or the real rival of a loaded series).
function renderOwnDecks(sides) {
  view.ownDecksTitle.textContent = `What ${sides.own.name} can still play`;
  renderDeckPanel(sides.own, view.ownDecks, view.ownDecksSummary, false);
}

// One team's decks: each player's comfort picks still open, and who is running dry. counts: the summary also says
// how much is scratched and entered (said once, on the opponent's panel).
function renderDeckPanel(at, box, summary, counts) {
  const champs = s.teams.champions;
  const decks = teamDecks(at, champs, (c) => Boolean(takenReason(champs[c])));
  renderDecksSummary(summary, decks.map((x) => x.deck), counts);
  if (!decks.length) {
    box.replaceChildren(el("p", { class: "empty", text: `No ${at.name} player has 3 or more 2026 games in the data.` }));
    return;
  }
  box.replaceChildren(...decks.map((x) => deckCard(x.player, x.deck)));
}

function deckCard(player, d) {
  const champs = s.teams.champions;
  const name = cleanName(player.name);
  const status = d.locked
    ? el("span", { class: "deck-left" }, "Locked in ", tile(d.locked))
    : el("span", { class: "deck-left" }, d.dry ? el("strong", { class: "dry", text: "Runs dry" }) : null,
      `${d.left} comfort ${d.left === 1 ? "pick" : "picks"} open`);
  const chip = (x, count) => el("li", {}, tile(champs[x.c], { scratched: d.closed(x.c) }),
    count ? el("span", { class: "games", text: `${x.n}` }) : null);
  return el("article", { class: ["deck", d.dry ? "is-dry" : "", d.locked ? "is-locked" : ""].filter(Boolean).join(" ") },
    el("header", { class: "deck-head" }, el("span", { class: "deck-name", text: name }), status),
    d.comfort.length
      ? el("ul", { class: "deck-list", "aria-label": `${name}: comfort picks, games of the last ${player.last20_games}` },
        d.comfort.map((x) => chip(x, true)))
      : el("p", { class: "empty", text: `No champion twice in the last ${player.last20_games} games.` }),
    d.others.length
      ? el("ul", { class: "deck-list deck-others", "aria-label": `${name}: other champions played` }, d.others.map((x) => chip(x, false)))
      : null);
}

function renderDecksSummary(summary, decks, counts) {
  const n = s.scratched.size;
  const dry = decks.filter((d) => d.dry).length;
  const parts = [];
  if (counts) parts.push(n ? `${n} scratched` : "Nothing scratched yet");
  if (counts && s.draft.length) parts.push(`${s.draft.length} of ${ORDER.length} actions in`);
  const status = dry
    ? el("strong", { class: "dry-count", text: `${dry} of ${decks.length} players ${dry === 1 ? "is" : "are"} running dry` })
    : counts ? "no player is running dry" : "No player is running dry";
  summary.replaceChildren(...(parts.length ? [parts.join(" · "), " · "] : []), status);
}

function rate(n, of) {
  return `${Math.round((100 * n) / of)}%`;
}

function plural(n, word) {
  return `${n} ${n === 1 ? word : `${word}s`}`;
}

function renderHabits(sides) {
  const team = cleanName(s.team.name);
  const t = sides.opp.team.tendencies;
  view.habitsTitle.textContent = `How ${team} drafts`;
  view.habitsSub.textContent = s.snapshot
    ? `From their ${t.games} drafts in 2026 before game ${s.snapshot.game} of this series (${formatDate(s.snapshot.as_of)}).`
    : `From their ${t.games} drafts in 2026, up to ${formatDate(s.teams.as_of)}.`;
  view.habits.replaceChildren(
    el("div", { class: "habit" },
      el("h4", { class: "habit-q", text: `What does ${team} ban and pick most?` }),
      el("div", { class: "habit-lists" }, mostList("Bans", t.bans, t.games), mostList("Picks", t.picks, t.games))),
    el("div", { class: "habit" },
      el("h4", { class: "habit-q", text: `How does ${team}'s draft shift in games 3+?` }),
      ...shiftBlock(t.shift)));
}

function mostList(label, rows, games) {
  return el("div", {},
    el("p", { class: "col-head", text: label }),
    rows.length
      ? el("ol", { class: "habit-list" }, rows.map((r) => el("li", {}, tile(r.champion), el("span", { class: "games", text: `${r.n} of ${games} games` }))))
      : el("p", { class: "empty", text: "None in 2026." }));
}

// Game 1s against game 3 and games 4-5, each column shown when it has games, every rate with its count.
function shiftBlock(shift) {
  if (!shift.g1_games || !shift.g3plus_games) {
    return [el("p", { class: "field-note", text: `Not enough games yet: ${plural(shift.g1_games, "game 1")} and ${plural(shift.g3plus_games, "game")} 3+ in 2026.` })];
  }
  const columns = SHIFT_COLUMNS.filter(([key]) => shift[`${key}_games`] > 0);
  const small = columns.filter(([key]) => shift[`${key}_games`] < SMALL_COLUMN)
    .map(([key, label]) => `${label.toLowerCase()} (${shift[`${key}_games`]})`);
  const cell = (r, key) => el("td", {}, el("span", { class: "shift-rate", text: rate(r[key], shift[`${key}_games`]) }),
    el("span", { class: "games", text: `${r[key]} of ${shift[`${key}_games`]}` }));
  const table = (label, rows) => el("div", { class: "shift-block" }, el("p", { class: "col-head", text: label }),
    rows.length
      ? el("table", { class: "shift-table" },
        el("thead", {}, el("tr", {}, el("th", { scope: "col" }, el("span", { class: "visually-hidden", text: "Champion" })),
          ...columns.map(([, name]) => el("th", { scope: "col", text: name })))),
        el("tbody", {}, rows.map((r) => el("tr", {}, el("th", { scope: "row" }, tile(r.champion)), ...columns.map(([key]) => cell(r, key))))))
      : el("p", { class: "empty", text: "None." }));
  const out = [el("p", { class: "form-sub", text: "Share of their games in which they banned or picked the champion, ranked by the change from game 1s to games 3+." })];
  if (small.length) out.push(el("p", { class: "field-note", text: `Fewer than ${SMALL_COLUMN} games in: ${small.join(", ")}. Read those columns as a hint.` }));
  out.push(el("div", { class: "habit-lists" }, table("Rises most", shift.rises), table("Falls most", shift.falls)));
  return out;
}
