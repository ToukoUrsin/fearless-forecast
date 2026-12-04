// Plan: a live draft board for the next game of a series. Pick an opponent and its side, scratch the champions
// burned in earlier games, then enter the real bans and picks in order; before each one the forecast shows its top 5.

import { allChampions } from "./champions.js";
import { CLOUD9, loadIndex, loadModel, loadSeries, loadTeams } from "./data.js";
import { ORDER, locks, otherSide } from "./draft.js";
import { rerank } from "./flip.js";
import { parseHash, planFromHash, planHash } from "./hash.js";
import { prepare, rank, whyFacts, whyLine } from "./model.js";
import { burnEnter, canonical, resolve, searchHits } from "./search.js";
import {
  LOAD_FAILED, SIDE_NAMES, boardSide, boardSlot, cleanName, el, formatDate, icon, notice, runnerItems, runnerRow, tile,
} from "./ui.js";

const COMFORT_MIN = 2;
const DRY_AT = 2;
const OTHERS_SHOWN = 10;
const SEARCH_LIMIT = 24;
const PICKS_PER_GAME = 10;
const MAX_GAME = 5;
const SMALL_SAMPLE = 5;
const LEAGUES = [["LCS", "LCS 2026"], ["LEC", "LEC 2026"]];
const COMFORT_LINE = "Comfort picks: champions a player played at least twice in their own last 20 games, with how many of those games. Runs dry: 2 or fewer comfort picks still open.";
const OWN_TURN = `${CLOUD9}'s own turn, forecast as an opponent would see it`;

let root = null;
let view = null;
const s = {
  teams: null, model: null, index: [], names: [], champIndex: new Map(), cloud9: null, team: null, side: "blue",
  scratched: new Set(), draft: [], burnQuery: "", draftQuery: "", burnNote: "", draftNote: "", source: "", switched: "",
};

export async function mount(section) {
  root = section;
  if (view) {
    hashChanged();
    return;
  }
  await start();
}

// Back, forward or an edited link: restore the board the URL describes. A bare #plan keeps the board shown.
export function hashChanged() {
  if (!view) return;
  const { route, raw } = parseHash(location.hash);
  if (route !== "plan") return;
  if (raw.team && location.hash !== planHash(urlState())) {
    applyUrl(planFromHash(raw));
    update();
  } else {
    writeHash();
  }
}

async function start() {
  root.replaceChildren(heading("Before game 1"), el("p", { class: "loading", text: "Loading teams and the forecast model…" }));
  try {
    const [teams, model, index] = await Promise.all([loadTeams(), loadModel(), loadIndex()]);
    s.teams = teams;
    s.model = prepare(model);
    s.index = index;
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
    if (route === "plan" && raw.team) applyUrl(planFromHash(raw));
    update();
  } catch {
    view = null;
    root.replaceChildren(heading("Before game 1"), notice(LOAD_FAILED, start));
  }
}

function opponents() {
  return s.teams.teams.filter((t) => t !== s.cloud9).sort((a, b) => cleanName(a.name).localeCompare(cleanName(b.name)));
}

function defaultOpponent(options) {
  const latest = s.index.filter((e) => e.cloud9).sort((a, b) => b.started_at.localeCompare(a.started_at))[0];
  const name = latest && latest.teams.find((t) => cleanName(t) !== CLOUD9);
  return options.find((t) => name && cleanName(t.name) === cleanName(name)) || options[0];
}

// URL state -> board: unknown names are dropped, and the draft stops at the first action that could not happen.
function applyUrl(wanted) {
  s.team = opponents().find((t) => t.id === wanted.team) || s.team;
  s.side = wanted.side;
  s.scratched = new Set(wanted.burn.map((name) => canonical(name, s.names)).filter(Boolean));
  s.draft = [];
  for (const name of wanted.draft) {
    const champion = canonical(name, s.names);
    if (!champion || s.draft.length >= ORDER.length || takenReason(champion)) break;
    s.draft.push(champion);
  }
  s.burnNote = s.draftNote = s.source = s.switched = "";
  view.team.value = s.team.id;
}

function urlState() {
  return { team: s.team.id, side: s.side, burn: [...s.scratched].sort(), draft: s.draft };
}

function writeHash() {
  if (parseHash(location.hash).route !== "plan") return;
  const hash = planHash(urlState());
  if (location.hash !== hash) history.replaceState(history.state, "", hash);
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
    load: el("button", { class: "btn", type: "button", onclick: loadRealSeries }),
    loadNote: el("p", { class: "field-note", "aria-live": "polite" }),
    burnLabel: el("span", { class: "col-head", id: "plan-burn-label" }),
    burn: searchInput("plan-burn", "Type a champion, Enter to scratch", (e) => { s.burnQuery = e.target.value; s.burnNote = ""; renderBurnSearch(); }, burnKey),
    burnNote: el("p", { class: "field-note", "aria-live": "polite" }),
    burnResults: el("div", { class: "results" }),
    scratchHead: el("p", { class: "col-head" }),
    scratched: el("div", { class: "strip" }),
    clear: el("button", { class: "btn btn-quiet", type: "button", onclick: clearScratched }, icon("cross"), "Clear all"),
    board: el("div", { class: "board", "aria-label": "Draft board" }),
    slots: [],
    next: el("h3", { class: "form-head", id: "plan-next" }),
    nextSub: el("p", { class: "form-sub" }),
    own: el("p", { class: "form-note", text: OWN_TURN }),
    draftLabel: el("span", { class: "col-head", id: "plan-draft-label" }),
    draftSearch: searchInput("plan-draft", "Type the real champion, Enter", (e) => { s.draftQuery = e.target.value; s.draftNote = ""; renderDraftSearch(); }, draftKey),
    draftNote: el("p", { class: "field-note", "aria-live": "polite" }),
    draftResults: el("div", { class: "results" }),
    runners: el("ol", { class: "runners", "aria-label": "Top 5 forecast, tap one to enter it" }),
    undo: el("button", { class: "btn", type: "button", onclick: undo }, icon("back"), "Undo last"),
    reset: el("button", { class: "btn btn-quiet", type: "button", onclick: resetGame }, icon("cross"), "Reset game"),
    forecastNote: el("p", { class: "tally-note" }),
    decksSummary: el("p", { class: "decks-summary" }),
    decks: el("div", { class: "decks" }),
    habitsTitle: el("h3", { class: "form-head", id: "habits-title" }),
    habitsSub: el("p", { class: "form-sub" }),
    habits: el("div", { class: "habits-grid" }),
  };
  head.append(view.meta);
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
      el("div", { class: "field" }, el("span", { class: "col-head", text: "Real games" }), view.load, view.loadNote)),
    el("section", { class: "scratch-box", "aria-labelledby": "plan-burn-label" },
      el("label", { class: "field search", for: "plan-burn" }, view.burnLabel,
        el("span", { class: "search-box" }, icon("search"), view.burn)),
      view.burnNote, view.burnResults,
      el("div", { class: "scratch-head" }, view.scratchHead, view.clear), view.scratched),
    el("div", { class: "plan-board" },
      el("section", { class: "board-col", "aria-label": "This game's draft" }, view.board),
      el("aside", { class: "form", "aria-labelledby": "plan-next" },
        view.next, view.nextSub, view.own,
        el("label", { class: "field search", for: "plan-draft" }, view.draftLabel,
          el("span", { class: "search-box" }, icon("search"), view.draftSearch)),
        view.draftNote, view.draftResults, view.runners,
        el("div", { class: "draft-actions" }, view.undo, view.reset), view.forecastNote)),
    el("div", { class: "plan-grid" },
      el("section", { class: "decks-col", "aria-labelledby": "decks-title" },
        el("h3", { class: "form-head", id: "decks-title", text: "What they can still play" }),
        el("p", { class: "deck-rule", text: COMFORT_LINE }), view.decksSummary, view.decks),
      el("section", { class: "habits", "aria-labelledby": "habits-title" }, view.habitsTitle, view.habitsSub, view.habits)));
  view.team.value = s.team.id;
}

function chooseTeam(id) {
  s.team = s.teams.teams.find((t) => t.id === id);
  s.scratched = new Set();
  s.draft = [];
  s.burnNote = s.draftNote = s.source = "";
  s.switched = `New opponent: scratch list and board cleared for ${cleanName(s.team.name)}.`;
  update();
}

function chooseSide(side) {
  s.side = side;
  update();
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
  update();
}

function removeScratch(name) {
  s.scratched.delete(name);
  s.source = "";
  update();
}

function clearScratched() {
  s.scratched.clear();
  s.source = s.burnNote = "";
  update();
}

// Enter in the scratch box only adds: an exact name, else the only match; with several matches the list stays.
function burnKey(e) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const result = burnEnter(s.burnQuery, s.names, s.scratched);
  if (result.already) {
    s.burnNote = `${result.already} is already scratched.`;
    renderBurnSearch();
  } else if (result.add) {
    addScratch(result.add);
  }
}

// Enter in the draft box puts the champion on the board, by the same rule as the scratch box.
function draftKey(e) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const name = resolve(s.draftQuery, s.names);
  if (name) enter(name);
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
  update();
}

function undo() {
  s.draft.pop();
  s.draftNote = "";
  update();
}

function resetGame() {
  s.draft = [];
  s.draftNote = "";
  update();
}

// Why a champion cannot be scratched or entered now, or "" if it can.
function takenReason(name) {
  if (s.scratched.has(name)) return "scratched";
  const k = s.draft.indexOf(name);
  if (k < 0) return "";
  return `${ORDER[k].type === "ban" ? "banned" : "picked"} in this game`;
}

function gameNumber() {
  // Each finished game burns its 10 picks, so 20-29 scratched means game 3 is next.
  return Math.min(MAX_GAME, 1 + Math.floor(s.scratched.size / PICKS_PER_GAME));
}

function update() {
  const game = gameNumber();
  view.title.textContent = `Game ${game} draft`;
  view.meta.textContent = `${cleanName(s.team.name)} on ${s.side} side vs ${CLOUD9} · latest form, games up to ${formatDate(s.teams.as_of)} · patch ${s.teams.patch}`;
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
  renderHabits();
  writeHash();
}

function seriesWith(team) {
  const name = cleanName(team.name);
  return s.index.filter((e) => e.games >= 2 && e.teams.some((t) => cleanName(t) === name))
    .sort((a, b) => b.started_at.localeCompare(a.started_at));
}

function renderLoad() {
  const latest = seriesWith(s.team)[0];
  view.load.replaceChildren(icon("flag"), "Load games 1-2 of a real series");
  view.load.disabled = !latest;
  view.loadNote.textContent = s.source || (latest
    ? `${latest.teams.map(cleanName).join(" vs ")}, ${formatDate(latest.started_at)}`
    : `No recorded series with ${cleanName(s.team.name)} yet.`);
}

async function loadRealSeries() {
  const latest = seriesWith(s.team)[0];
  if (!latest) return;
  view.load.disabled = true;
  try {
    const series = await loadSeries(latest.series_id);
    s.scratched = new Set(burnedAfterTwo(series));
    s.draft = [];
    s.burnNote = s.draftNote = s.switched = "";
    s.source = `Scratched the picks of games 1-2 and cleared the board: ${latest.teams.map(cleanName).join(" vs ")}, ${formatDate(latest.started_at)}.`;
    update();
  } catch {
    view.load.disabled = false;
    view.loadNote.textContent = "That series did not load. Try again.";
  }
}

function burnedAfterTwo(series) {
  if (series.games[2]) return series.games[2].burned_before;
  return series.games.slice(0, 2).flatMap((g) => g.actions.filter((a) => a.type === "pick").map((a) => a.champion));
}

function renderBurnSearch() {
  view.burnNote.textContent = s.burnNote;
  view.burnResults.replaceChildren(...results(s.burnQuery, (name) => {
    const on = s.scratched.has(name);
    return tile(name, { tag: "button", type: "button", scratched: on, onclick: () => addScratch(name),
      title: on ? `${name} is scratched` : `Scratch ${name}` });
  }));
}

function results(query, button) {
  if (!query.trim()) return [];
  const hits = searchHits(query, s.names);
  return hits.length
    ? hits.slice(0, SEARCH_LIMIT).map(button)
    : [el("p", { class: "empty", text: `No champion matches “${query.trim()}”.` })];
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

// Who sits where: the opponent on the chosen side, Cloud9 Kia on the other, each with the picks it has locked.
function sideTeams() {
  const draft = s.draft.map((name) => s.champIndex.get(name));
  const sideOf = (team, side) => ({ team, side, name: team ? cleanName(team.name) : CLOUD9,
    locked: team ? locks(team.players, draft, side) : new Map() });
  const opp = sideOf(s.team, s.side);
  const own = sideOf(s.cloud9, otherSide(s.side));
  return { [opp.side]: opp, [own.side]: own, opp, own };
}

function renderBoard(sides) {
  for (const side of ["blue", "red"]) {
    view.board.querySelector(`.side-${side} .side-team`).textContent = sides[side].name;
    view.board.querySelector(`.side-${side}`).setAttribute("aria-label", `${SIDE_NAMES[side]}: ${sides[side].name}`);
  }
  view.slots.forEach((li, k) => {
    const champ = li.querySelector(".slot-champ");
    const name = s.draft[k];
    if ((champ.textContent || "") !== (name || "")) {
      champ.replaceChildren(...(name ? [tile(name, { class: k === s.draft.length - 1 ? "tile landing" : "tile" })] : []));
    }
    li.classList.toggle("is-next", k === s.draft.length);
  });
}

function renderNext(sides, game) {
  const k = s.draft.length;
  const done = k >= ORDER.length;
  view.undo.disabled = !k;
  view.reset.disabled = !k;
  view.draftSearch.disabled = done;
  view.draftNote.textContent = s.draftNote;
  if (done) {
    view.next.textContent = "Draft complete";
    view.nextSub.textContent = `All ${ORDER.length} actions of game ${game} are in. Undo last or reset the game to change it.`;
    view.own.hidden = true;
    view.draftLabel.textContent = "Enter the real champion";
    view.draftResults.replaceChildren();
    rerank(view.runners, [], runnerRow);
    view.forecastNote.textContent = "";
    return;
  }
  const action = ORDER[k];
  const acting = sides[action.side];
  const other = acting === sides.opp ? sides.own : sides.opp;
  view.next.textContent = `Next: ${acting.name} ${action.type}`;
  view.nextSub.textContent = `Action ${k + 1} of ${ORDER.length} · ${SIDE_NAMES[action.side]}`;
  view.own.hidden = acting !== sides.own;
  view.draftLabel.textContent = `Enter the real ${action.type}`;
  renderDraftSearch();
  const state = boardState(k, acting, other, game);
  const runners = withWhy(state, acting, other, rank(s.model, state));
  rerank(view.runners, runnerItems(runners).map((item) => ({ ...item, onpick: () => enter(item.champion) })), runnerRow);
  view.forecastNote.textContent = `Computed in your browser from games up to ${formatDate(s.teams.as_of)}. Tap a champion to enter it.`;
}

function renderDraftSearch() {
  view.draftNote.textContent = s.draftNote;
  view.draftResults.replaceChildren(...results(s.draftQuery, (name) => {
    const reason = takenReason(name);
    return tile(name, { tag: "button", type: "button", scratched: Boolean(reason), disabled: Boolean(reason),
      onclick: () => enter(name), title: reason ? `${name} is ${reason}` : `Enter ${name}` });
  }));
}

function openPlayers(side) {
  if (!side.team) return [];
  return side.team.players.filter((p) => !side.locked.has(p))
    .map((p) => ({ name: cleanName(p.name), counts: p.counts, recent: p.recent, last: p.days_since }));
}

function habits(side) {
  if (side.team) return side.team.history;
  const zero = s.model.champions.map(() => 0);
  return { bans: zero, picks: zero, banned_against: zero };
}

// The model's state before action k: the acting side's open players and habits against the other side's.
function boardState(k, acting, other, game) {
  return {
    k, is_ban: ORDER[k].type === "ban", game, n_burned: s.scratched.size,
    unavailable: [...s.scratched, ...s.draft].map((c) => s.champIndex.get(c)).filter((c) => c !== undefined),
    own: openPlayers(acting), opp: openPlayers(other),
    meta: s.teams.meta, team_own: habits(acting), team_opp: habits(other),
  };
}

function withWhy(state, acting, other, runners) {
  const team = (side) => ({ name: side.name, banned: side.team ? side.team.banned_30d : s.model.champions.map(() => 0) });
  const context = {
    as_of: s.teams.as_of, patch: s.teams.patch, patch_games: s.teams.patch_games, own: team(acting), opp: team(other),
  };
  return runners.map((r) => ({ ...r, why: whyLine(whyFacts(state, context, r.index), s.teams.as_of) }));
}

// A player's pool: comfort picks (2+ of their own last 20 games) with those counts, then other champions they played.
function deck(player, locked) {
  const champs = s.teams.champions;
  const closed = (c) => Boolean(takenReason(champs[c]));
  const comfort = player.last20.map((n, c) => ({ c, n })).filter((x) => x.n >= COMFORT_MIN)
    .sort((a, b) => b.n - a.n || champs[a.c].localeCompare(champs[b.c]));
  const others = player.counts.map((n, c) => ({ c, n })).filter((x) => x.n > 0 && player.last20[x.c] < COMFORT_MIN)
    .sort((a, b) => player.days_since[a.c] - player.days_since[b.c] || b.n - a.n).slice(0, OTHERS_SHOWN);
  const left = comfort.filter((x) => !closed(x.c)).length;
  return { comfort, others, left, closed, locked: locked === undefined ? null : champs[locked], dry: locked === undefined && left <= DRY_AT };
}

function renderDecks(sides) {
  const decks = s.team.players.map((p) => deck(p, sides.opp.locked.get(p)));
  renderDecksSummary(decks);
  if (!decks.length) {
    view.decks.replaceChildren(el("p", { class: "empty", text: `No ${cleanName(s.team.name)} player has 3 or more 2026 games in the data.` }));
    return;
  }
  view.decks.replaceChildren(...s.team.players.map((p, i) => deckCard(p, decks[i])));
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

function renderDecksSummary(decks) {
  const n = s.scratched.size;
  const dry = decks.filter((d) => d.dry).length;
  const parts = [n ? `${n} scratched` : "Nothing scratched yet"];
  if (s.draft.length) parts.push(`${s.draft.length} of ${ORDER.length} actions in`);
  const status = dry
    ? el("strong", { class: "dry-count", text: `${dry} of ${decks.length} players ${dry === 1 ? "is" : "are"} running dry` })
    : "no player is running dry";
  view.decksSummary.replaceChildren(parts.join(" · "), " · ", status);
}

function rate(n, of) {
  return `${Math.round((100 * n) / of)}%`;
}

function renderHabits() {
  const team = cleanName(s.team.name);
  const t = s.team.tendencies;
  view.habitsTitle.textContent = `How ${team} drafts`;
  view.habitsSub.textContent = `From their ${t.games} drafts in 2026, up to ${formatDate(s.teams.as_of)}.`;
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

function shiftBlock(shift) {
  const out = [];
  if (shift.g3_games < SMALL_SAMPLE) out.push(el("p", { class: "field-note", text: `Small sample: ${shift.g3_games} ${shift.g3_games === 1 ? "game" : "games"} 3+.` }));
  if (!shift.g1_games || !shift.g3_games) return out;
  const line = (r) => el("li", {}, tile(r.champion),
    el("span", { class: "games", text: `${rate(r.g1, shift.g1_games)} of game 1s (${r.g1} of ${shift.g1_games}) → ${rate(r.g3, shift.g3_games)} of games 3+ (${r.g3} of ${shift.g3_games})` }));
  const list = (label, rows) => el("div", {}, el("p", { class: "col-head", text: label }),
    rows.length ? el("ol", { class: "habit-list shift-list" }, rows.map(line)) : el("p", { class: "empty", text: "None." }));
  out.push(el("p", { class: "form-sub", text: "Share of their games in which they banned or picked the champion." }),
    el("div", { class: "habit-lists" }, list("Rises most", shift.rises), list("Falls most", shift.falls)));
  return out;
}
