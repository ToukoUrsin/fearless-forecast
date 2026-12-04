// Plan: pick an opponent, scratch champions, read each opponent player's deck and the opponent's first bans and pick.

import { CLOUD9, loadIndex, loadModel, loadSeries, loadTeams } from "./data.js";
import { rerank } from "./flip.js";
import { prepare, rank, whyFacts, whyLine } from "./model.js";
import { LOAD_FAILED, cleanName, el, formatDate, icon, notice, runnerItems, runnerRow, tile } from "./ui.js";

const RECENT_DAYS = 60;
const DRY_BELOW = 3;
const DECK_SIZE = 12;
const SEARCH_LIMIT = 24;
const PICKS_PER_GAME = 10;
const MAX_GAME = 5;
const FIRST_BAN = { blue: 0, red: 1 };
const FIRST_PICK = { blue: 6, red: 7 };
const LEAGUES = [["LCS", "LCS 2026"], ["LEC", "LEC 2026"]];

let root = null;
let view = null;
const s = { teams: null, model: null, index: [], cloud9: null, team: null, side: "blue", scratched: new Set(), query: "", source: "" };

export async function mount(section) {
  root = section;
  if (view) return;
  await start();
}

async function start() {
  root.replaceChildren(heading("Before game 1"), el("p", { class: "loading", text: "Loading teams and the forecast model…" }));
  try {
    const [teams, model, index] = await Promise.all([loadTeams(), loadModel(), loadIndex()]);
    s.teams = teams;
    s.model = prepare(model);
    s.index = index;
    s.cloud9 = teams.teams.find((t) => cleanName(t.name) === CLOUD9) || null;
    const options = opponents();
    if (!options.length) {
      root.replaceChildren(heading("Before game 1"), el("p", { class: "empty", text: "No LCS or LEC 2026 teams in the data yet." }));
      return;
    }
    s.team = defaultOpponent(options);
    buildView(options);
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

function heading(title) {
  return el("header", { class: "screen-head" }, el("h2", { id: "plan-title", tabindex: "-1", text: title }));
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
    load: el("button", { class: "btn", type: "button", onclick: loadRealSeries }),
    loadNote: el("p", { class: "field-note", "aria-live": "polite" }),
    search: el("input", { id: "plan-search", type: "search", autocomplete: "off", spellcheck: "false",
      placeholder: "Type a champion, Enter or tap to scratch", oninput: (e) => { s.query = e.target.value; renderSearch(); }, onkeydown: searchEnter }),
    results: el("div", { class: "results", "aria-live": "polite" }),
    scratchHead: el("p", { class: "col-head" }),
    scratched: el("div", { class: "strip" }),
    clear: el("button", { class: "btn btn-quiet", type: "button", onclick: clearAll }, icon("cross"), "Clear all"),
    decksSummary: el("p", { class: "decks-summary" }),
    decks: el("div", { class: "decks" }),
    bansHead: el("p", { class: "form-sub" }),
    bans: el("ol", { class: "runners", "aria-label": "Likely first-phase bans" }),
    pickHead: el("p", { class: "form-sub" }),
    pick: el("ol", { class: "runners", "aria-label": "Likely first pick" }),
    forecastNote: el("p", { class: "tally-note" }),
  };
  head.append(view.meta);
  root.replaceChildren(head,
    el("div", { class: "controls controls-top" },
      el("label", { class: "field" }, el("span", { class: "col-head", text: "Opponent" }), view.team),
      el("div", { class: "field" }, el("span", { class: "col-head", id: "plan-side", text: "Opponent side" }), view.sides),
      el("div", { class: "field" }, el("span", { class: "col-head", text: "Real games" }), view.load, view.loadNote)),
    el("section", { class: "scratch-box", "aria-labelledby": "plan-search-label" },
      el("label", { class: "field search", for: "plan-search" },
        el("span", { class: "col-head", id: "plan-search-label", text: "Scratch champions" }),
        el("span", { class: "search-box" }, icon("search"), view.search)),
      view.results,
      el("div", { class: "scratch-head" }, view.scratchHead, view.clear), view.scratched),
    el("div", { class: "plan-grid" },
      el("section", { class: "decks-col", "aria-labelledby": "decks-title" },
        el("h3", { class: "form-head", id: "decks-title", text: "What they can still play" }), view.decksSummary, view.decks),
      el("aside", { class: "form", "aria-labelledby": "plan-forecast-title" },
        el("h3", { class: "form-head", id: "plan-forecast-title", text: "What they lock first" }),
        view.bansHead, view.bans, view.pickHead, view.pick, view.forecastNote)));
  view.team.value = s.team.id;
}

function chooseTeam(id) {
  s.team = s.teams.teams.find((t) => t.id === id);
  s.source = "";
  update();
}

function chooseSide(side) {
  s.side = side;
  update();
}

function toggle(name) {
  if (s.scratched.has(name)) s.scratched.delete(name);
  else s.scratched.add(name);
  s.source = "";
  update();
}

function clearAll() {
  s.scratched.clear();
  s.source = "";
  update();
}

function gameNumber() {
  // Each finished game burns its 10 picks, so 20-29 scratched means game 3 is next.
  return Math.min(MAX_GAME, 1 + Math.floor(s.scratched.size / PICKS_PER_GAME));
}

function update() {
  const game = gameNumber();
  view.title.textContent = `Before game ${game}`;
  view.meta.textContent = `${cleanName(s.team.name)} vs ${CLOUD9} · latest form, games up to ${formatDate(s.teams.as_of)} · patch ${s.teams.patch}`;
  for (const b of view.sides.children) b.setAttribute("aria-pressed", String(b.dataset.side === s.side));
  renderLoad();
  renderSearch();
  renderScratched();
  renderDecks();
  renderForecast(game);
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
    s.source = `Scratched the picks of games 1-2: ${latest.teams.map(cleanName).join(" vs ")}, ${formatDate(latest.started_at)}.`;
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

function searchHits(query) {
  const q = query.trim().toLowerCase();
  if (!q) return [];
  const squash = (x) => x.toLowerCase().replace(/[^a-z0-9]/g, "");
  const hits = s.teams.champions.filter((c) => squash(c).includes(squash(q)) || c.toLowerCase().includes(q));
  const exact = hits.find((c) => squash(c) === squash(q));
  return exact ? [exact, ...hits.filter((c) => c !== exact)] : hits;
}

// Enter scratches (or puts back) the best match and clears the box for the next name.
function searchEnter(e) {
  if (e.key !== "Enter") return;
  e.preventDefault();
  const [best] = searchHits(s.query);
  if (!best) return;
  s.query = "";
  view.search.value = "";
  toggle(best);
  renderSearch();
}

function renderSearch() {
  if (!s.query.trim()) {
    view.results.replaceChildren();
    return;
  }
  const hits = searchHits(s.query);
  view.results.replaceChildren(...(hits.length
    ? hits.slice(0, SEARCH_LIMIT).map(champButton)
    : [el("p", { class: "empty", text: `No champion matches “${s.query.trim()}”.` })]));
}

function champButton(name) {
  const on = s.scratched.has(name);
  return tile(name, { tag: "button", type: "button", scratched: on, "aria-pressed": String(on), onclick: () => toggle(name),
    title: on ? `Unscratch ${name}` : `Scratch ${name}` });
}

function renderScratched() {
  const names = [...s.scratched].sort();
  view.scratchHead.textContent = names.length ? `Scratched (${names.length}) · tap to put back` : "Scratched";
  view.clear.hidden = !names.length;
  view.scratched.replaceChildren(...(names.length
    ? names.map(champButton)
    : [el("p", { class: "empty", text: "Nothing scratched: game 1 opens with every champion." })]));
}

function deck(player) {
  const champs = s.teams.champions;
  const played = player.counts.map((n, c) => ({ c, n, days: player.days_since[c] })).filter((x) => x.n > 0)
    .sort((a, b) => a.days - b.days || b.n - a.n);
  const anchor = played.length ? played[0].days : 0;
  const recent = played.filter((x) => x.days - anchor <= RECENT_DAYS);
  const left = recent.filter((x) => !s.scratched.has(champs[x.c])).length;
  return { played: played.map((x) => ({ name: champs[x.c], games: x.n })), left, dry: left < DRY_BELOW };
}

function renderDecks() {
  const decks = s.team.players.map(deck);
  renderDecksSummary(decks);
  view.decks.replaceChildren(...s.team.players.map((p, i) => {
    const d = decks[i];
    const shown = d.played.slice(0, DECK_SIZE);
    return el("article", { class: d.dry ? "deck is-dry" : "deck" },
      el("header", { class: "deck-head" },
        el("span", { class: "deck-name", text: cleanName(p.name) }),
        el("span", { class: "deck-left" }, d.dry ? el("strong", { class: "dry", text: "Runs dry" }) : null,
          `${d.left} recent left`)),
      shown.length
        ? el("ul", { class: "deck-list", "aria-label": `${cleanName(p.name)}: champions, most recent first` },
          shown.map((x) => el("li", {}, tile(x.name, { scratched: s.scratched.has(x.name) }), el("span", { class: "games", text: `${x.games}g` }))))
        : el("p", { class: "empty", text: "No games on record." }));
  }));
}

function renderDecksSummary(decks) {
  const n = s.scratched.size;
  const dry = decks.filter((d) => d.dry).length;
  const scratched = n ? `${n} scratched` : "Nothing scratched yet";
  const status = dry
    ? el("strong", { class: "dry-count", text: `${dry} of ${decks.length} players ${dry === 1 ? "is" : "are"} running dry` })
    : "no player is running dry";
  view.decksSummary.replaceChildren(scratched, " · ", status);
}

function playersOf(team) {
  return team ? team.players.map((p) => ({ name: cleanName(p.name), counts: p.counts, recent: p.recent, last: p.days_since })) : [];
}

function whyContext() {
  const side = (team) => team && { name: cleanName(team.name), banned: team.banned_30d };
  return { patch: s.teams.patch, patch_games: s.teams.patch_games, own: side(s.team), opp: side(s.cloud9) };
}

function withWhy(state, runners) {
  const context = whyContext();
  return runners.map((r) => ({ ...r, why: whyLine(whyFacts(state, context, r.index)) }));
}

function planState(k, isBan, game) {
  const index = new Map(s.model.champions.map((c, i) => [c, i]));
  const zero = s.model.champions.map(() => 0);
  const vectors = (team) => (team ? team.history : { bans: zero, picks: zero, banned_against: zero });
  return {
    k, is_ban: isBan, game, n_burned: s.scratched.size,
    unavailable: [...s.scratched].map((c) => index.get(c)).filter((c) => c !== undefined),
    own: playersOf(s.team), opp: playersOf(s.cloud9),
    meta: s.teams.meta, team_own: vectors(s.team), team_opp: vectors(s.cloud9),
  };
}

function renderForecast(game) {
  const team = cleanName(s.team.name);
  const banState = planState(FIRST_BAN[s.side], true, game);
  const pickState = planState(FIRST_PICK[s.side], false, game);
  const bans = withWhy(banState, rank(s.model, banState));
  const picks = withWhy(pickState, rank(s.model, pickState));
  view.bansHead.textContent = `${team} first-phase bans: their three most likely come from these`;
  view.pickHead.textContent = `${team} first pick (${s.side === "blue" ? "blue side, action 7" : "red side, action 8"})`;
  rerank(view.bans, runnerItems(bans), runnerRow);
  rerank(view.pick, runnerItems(picks), runnerRow);
  view.forecastNote.textContent = s.cloud9
    ? `Computed in your browser against ${CLOUD9}'s current roster, before any game ${game} bans.`
    : `Computed in your browser, before any game ${game} bans.`;
}
