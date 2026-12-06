import { CLOUD9, loadLintIndex, loadLintSeries, loadNumbers } from "./data.js";
import { burnedChampions, championKey, lint, parsePlan, remainingPools, summary } from "./lint.js";
import { heroState } from "./lint-hero.js";
import { cameTrue, endLabel, planHeading, seriesFormat, seriesSummary } from "./lint-walk.js";
import { lintFromHash, lintHash, parseHash, replayHash } from "./hash.js";
import { el, formatDate, notice, tile } from "./ui.js";

const ROLES = ["top", "jungle", "mid", "bot", "support"];
const DEMO_SERIES = "3000378";

let root;
let view;
const s = { index: null, facts: null, numbers: null, series: "", target: 3, text: "", parsed: null,
  diagnostics: [], fallback: false, opened: null, query: "", played: null, warned: new Set(), warnedRoles: new Map(), timer: null,
  animation: null, animationTimer: null, request: 0, walked: [], walkFinished: false };

export async function mount(section) {
  root = section;
  if (view) {
    await hashChanged();
    return;
  }
  await start();
}

export async function hashChanged() {
  if (!view) return;
  const { route, raw } = parseHash(location.hash);
  if (route && route !== "lint") return;
  const wanted = lintFromHash(raw);
  if (wanted.series && wanted.series !== s.series) {
    await chooseSeries(wanted.series, wanted.game || 3, wanted.plan, false);
    return;
  }
  if (wanted.game !== s.target) s.target = wanted.game;
  if (wanted.plan !== s.text) {
    s.text = wanted.plan || initialPlan(s.facts, s.target);
    s.parsed = parsePlan(s.text);
    view.source.value = s.text;
    render();
    scheduleLint(0);
    return;
  }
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
    const wanted = lintFromHash(parseHash(location.hash).raw);
    const picked = eligible.find((row) => row.id === (wanted.series || DEMO_SERIES)) || eligible[0];
    await loadSeries(picked.id, wanted.game || 3);
    buildView(eligible);
    s.text = wanted.plan || initialPlan(s.facts, s.target);
    s.parsed = parsePlan(s.text);
    view.source.value = s.text;
    render();
    scheduleLint(0);
  } catch (error) {
    root.replaceChildren(el("header", { class: "screen-head" }, el("h2", { id: "lint-title", text: "Draft Linter" })),
      notice(error.message || "The Linter data did not load. Check your connection and try again.", start));
  }
}

function cloud9Series() {
  return s.index.series.filter((row) => row.teams.includes(CLOUD9)).slice()
    .sort((a, b) => (b.date || "").localeCompare(a.date || ""));
}

async function loadSeries(id, target) {
  s.facts = await loadLintSeries(id);
  s.series = id;
  const bestOf = seriesFormat(s.facts).bestOf;
  s.target = Math.max(1, Math.min(bestOf, target || 3));
  s.played = null;
  s.warned = new Set();
  s.warnedRoles = new Map();
  s.fallback = false;
  s.opened = null;
  s.query = "";
  s.walked = [];
  s.walkFinished = false;
}

async function chooseSeries(id, target = 3, plan = "", push = true) {
  if (!cloud9Series().some((row) => row.id === id)) return;
  s.request += 1;
  try {
    await loadSeries(id, target);
    s.text = plan || initialPlan(s.facts, s.target);
    s.parsed = parsePlan(s.text);
    view.source.value = s.text;
    writeHash(push);
    render();
    scheduleLint(0);
  } catch {
    view.note.textContent = "Series facts did not load; choose another series or try again.";
  }
}

function selectGame(game) {
  s.request += 1;
  s.target = game;
  s.played = null;
  s.warned = new Set();
  s.warnedRoles = new Map();
  s.walked = [];
  s.walkFinished = false;
  s.opened = null;
  s.text = initialPlan(s.facts, game);
  s.parsed = parsePlan(s.text);
  view.source.value = s.text;
  render();
  scheduleLint(0);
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

function initialPlan(facts, target) {
  const team = ownTeam(facts);
  const through = playedThrough(facts, target);
  const lines = [`series ${facts.id} # played through ${through}`];
  for (let number = 1; number <= seriesFormat(facts).bestOf; number += 1) {
    lines.push("", `game ${number}${number <= through ? " # played · real draft" : ""}`);
    const actual = number <= through ? realRolePicks(facts, number, team) : [];
    const demo = facts.id === DEMO_SERIES && target === 3 && number === 3
      ? [{ role: "jungle", champion: "Vi" }, { role: "mid", champion: "Seraphine" }] : [];
    for (const pick of [...actual, ...demo].sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role))) {
      if (ROLES.includes(pick.role)) lines.push(`${pick.role}: ${pick.champion}`);
    }
  }
  return lines.join("\n");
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
    series: el("select", { id: "lint-series", onchange: (event) => chooseSeries(event.target.value) },
      eligible.map((row) => el("option", { value: row.id,
        text: `${orderedNames(row.teams).join(" vs ")} · ${row.league} · ${formatDate(row.date)}` }))),
    game: el("select", { id: "lint-game", onchange: (event) => selectGame(Number(event.target.value)) }),
    play: el("button", { class: "btn btn-primary", type: "button", onclick: playRealGame }, "Play the next real game"),
    status: el("p", { class: "lint-status", role: "status", "aria-live": "polite" }),
    note: el("p", { class: "field-note", "aria-live": "polite" }),
    fallback: el("p", { class: "field-note lint-fallback", "aria-live": "polite" }),
    board: el("div", { class: "lint-games" }),
    pools: el("div", { class: "lint-pools" }),
    actual: el("div", { class: "lint-actual" }),
    source: el("textarea", { class: "lint-text", spellcheck: "false", "aria-label": "Editable draft plan",
      oninput: (event) => sourceChanged(event.target.value), onscroll: syncHighlight }),
    marks: el("pre", { class: "lint-marks", "aria-hidden": "true" }),
    diagnostics: el("div", { class: "lint-diagnostics" }),
    footer: el("p", { class: "field-note lint-measure" }),
    heroText: el("p", { class: "lint-hero-text", role: "status", "aria-live": "polite" }),
    heroFixes: el("div", { class: "lint-hero-fixes" }),
    planHeading: el("h3", { class: "form-head", text: planHeading(seriesFormat(s.facts).bestOf) }),
    editNote: el("p", { class: "field-note lint-edit-note", "aria-live": "polite" }),
    walkSummary: el("p", { class: "field-note lint-walk-summary", "aria-live": "polite" }),
  };
  view.hero = el("section", { class: "lint-hero is-clean", "aria-label": "Draft plan check" }, view.heroText, view.heroFixes);
  view.sourceWrap = el("div", { class: "lint-editor" }, view.marks, view.source);
  view.sourceHead = el("div", { class: "lint-source-head" },
    el("div", {}, el("h3", { class: "form-head", id: "lint-source-title", text: "Plan text" }),
      el("p", { class: "field-note", text: "Edit the .draft file here, or use the board. Both stay in sync." })),
    el("a", { class: "btn lint-download", href: "#", download: "week.draft", onclick: downloadPlan }, "Download week.draft"));
  view.poolSection = el("section", { class: "lint-pool-section", "aria-labelledby": "lint-pools-title" },
    el("h3", { class: "form-head", id: "lint-pools-title", text: "Games 3–5 · remaining pools after Fearless" }),
    el("p", { class: "field-note", text: "Counts are open champions; tiles show each player's three most-used options from before this series." }), view.pools);
  view.diagnosticSection = el("section", { class: "lint-diagnostic-section", "aria-labelledby": "lint-diagnostics-title" },
    el("h3", { class: "form-head", id: "lint-diagnostics-title", text: "Diagnostics" }), view.diagnostics);
  const head = el("header", { class: "screen-head" }, view.title, view.meta);
  const controls = el("div", { class: "controls lint-controls" },
    el("div", { class: "field lint-series-field" }, el("label", { class: "col-head", for: "lint-series", text: "Cloud9 Kia series" }), view.series),
    el("div", { class: "field" }, el("label", { class: "col-head", for: "lint-game", text: "Plan game" }), view.game),
    view.play);
  const boardCol = el("section", { class: "lint-board-col", "aria-label": "Fearless plan board" },
    el("div", { class: "lint-board-head" }, view.planHeading, view.status),
    view.note, view.fallback, view.board,
    view.poolSection, view.actual, view.walkSummary);
  const sourceCol = el("section", { class: "lint-source-col", "aria-labelledby": "lint-source-title" },
    view.sourceHead,
    view.editNote, view.sourceWrap,
    view.diagnosticSection);
  root.replaceChildren(head, view.hero, controls, el("div", { class: "lint-layout" }, boardCol, sourceCol), view.footer);
  view.series.value = s.series;
  updateGameOptions();
}

function render() {
  if (!view) return;
  s.diagnostics = lint(s.parsed || parsePlan(s.text), s.facts, { repeatRate: repeatRate() });
  rememberWarnings(s.diagnostics);
  const entry = s.index.series.find((row) => row.id === s.series);
  view.title.textContent = `Plan for game ${s.target}`;
  view.meta.textContent = `${orderedTeams(s.facts.teams).map((team) => team.name).join(" vs ")} · ${s.facts.event || s.facts.league} · ${formatDate(s.facts.date)} · Fearless: ${s.facts.fearless === "own" ? "team-only" : "either team"}`;
  view.series.value = s.series;
  updateGameOptions();
  const nextGame = s.facts.games.some((game) => game.number === s.target)
    && !s.walked.some((entry) => entry.game === s.target);
  const format = seriesFormat(s.facts);
  view.play.disabled = s.walkFinished || !nextGame;
  view.play.textContent = view.play.disabled ? endLabel(format) : "Play the next real game";
  view.note.textContent = entry ? `${entry.games} real games in this series.${format.inferred ? " Format inferred from available game results." : ""}` : "";
  renderStatus();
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

function updateGameOptions() {
  const bestOf = seriesFormat(s.facts).bestOf;
  view.planHeading.textContent = planHeading(bestOf);
  view.poolSection.querySelector("#lint-pools-title").textContent = bestOf === 3
    ? "Game 3 · remaining pools after Fearless" : "Games 3–5 · remaining pools after Fearless";
  view.game.replaceChildren(...Array.from({ length: bestOf }, (_, index) => {
    const number = index + 1;
    return el("option", { value: String(number), text: `Game ${number}` });
  }));
  view.game.value = String(Math.min(bestOf, s.target));
}

function parsedPicks(gameNumber) {
  return s.parsed?.games.find((game) => game.number === gameNumber)?.picks || [];
}

function renderBoard() {
  const team = ownTeam(s.facts);
  const cards = [];
  for (let number = 1; number <= seriesFormat(s.facts).bestOf; number += 1) {
    const played = number <= (s.parsed?.playedThrough || 0);
    const planPicks = parsedPicks(number);
    const actualPicks = played ? realRolePicks(s.facts, number, team) : [];
    const picks = new Map();
    for (const pick of played ? actualPicks : planPicks) if (!picks.has(pick.role)) picks.set(pick.role, pick);
    const game = s.facts.games.find((row) => row.number === number);
    const card = el("article", { class: `lint-game${number === s.target ? " is-current" : ""}${played ? " is-played" : ""}`,
      "data-game": String(number) },
      el("header", { class: "lint-game-head" }, el("h4", { text: `Game ${number}` }),
        el("span", { class: "lint-game-state", text: played ? "Played · real picks" : number === s.target ? "Planning now" : "Plan ahead" })),
      el("div", { class: "lint-role-list" }, ROLES.map((role) => renderRole(number, role, picks.get(role),
        played ? null : planPicks.find((pick) => pick.role === role), played, team))),
      renderWalkResults(number),
      game && played ? el("p", { class: "lint-fact-note", text: `Real draft: ${game.actions.length} bans and picks` }) : null);
    card.style.order = String(number * 10);
    cards.push(card);
  }
  view.board.replaceChildren(...cards);
  view.sourceHead.style.order = String(s.target * 10 + 1);
  view.editNote.style.order = String(s.target * 10 + 2);
  view.sourceWrap.style.order = String(s.target * 10 + 3);
  view.poolSection.style.order = "100";
  view.actual.style.order = "101";
  view.walkSummary.style.order = "102";
  view.diagnosticSection.style.order = "103";
}

function renderRole(gameNumber, role, pick, planned, played, team) {
  const diagnostics = planned ? s.diagnostics.filter((item) => item.line === planned.line && item.severity !== "info") : [];
  const repeat = diagnostics.find((item) => item.code === "REPEAT_BAN");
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
}

function poolPicker(game, role, team) {
  const player = team?.players.find((row) => row.role === role);
  const input = el("input", { class: "lint-pool-search", type: "search", autocomplete: "off", placeholder: `Search ${role} champions`,
    "aria-label": `Search ${role} champions`, value: s.query, oninput: (event) => {
      s.query = event.target.value;
      const box = event.target.closest(".lint-picker").querySelector(".lint-pool-options");
      box.replaceChildren(...poolOptions(game, role, player));
    }, onkeydown: (event) => {
      if (event.key !== "Enter") return;
      const first = event.currentTarget.closest(".lint-picker").querySelector(".lint-option:not(:disabled)");
      if (first) { event.preventDefault(); first.click(); }
    } });
  return el("div", { class: "lint-picker" }, input, el("div", { class: "lint-pool-options" }, poolOptions(game, role, player)));
}

function poolOptions(game, role, player) {
  const pool = new Map((player?.pool || []).map((entry) => [entry.champion, entry.games]));
  const burned = burnedChampions(s.facts, s.parsed, game);
  const query = championKey(s.query);
  const names = [...new Set([...(s.facts.champions || []), ...pool.keys()])]
    .filter((name) => championKey(name).includes(query))
    .sort((a, b) => Number(burned.has(a)) - Number(burned.has(b))
      || (pool.get(b) || 0) - (pool.get(a) || 0) || a.localeCompare(b)).slice(0, 16);
  return names.map((name) => {
    const gone = burned.get(name);
    return el("button", { class: `lint-option${gone ? " is-burned" : ""}`, type: "button", disabled: Boolean(gone),
      onclick: () => setPick(game, role, name) }, tile(name),
    gone ? el("span", { class: "games", text: `gone · G${gone}` })
      : pool.has(name) ? el("span", { class: "games", text: `${pool.get(name)} games` }) : null);
  });
}

function setPick(gameNumber, role, champion) {
  if (gameNumber <= (s.parsed?.playedThrough || 0) || gameNumber > seriesFormat(s.facts).bestOf) return;
  s.request += 1;
  const byGame = new Map();
  for (const game of s.parsed.games) byGame.set(game.number, new Map(game.picks.map((pick) => [pick.role, pick.champion])));
  if (!byGame.has(gameNumber)) byGame.set(gameNumber, new Map());
  byGame.get(gameNumber).set(role, champion);
  s.text = serializePlan(byGame);
  s.parsed = parsePlan(s.text);
  view.source.value = s.text;
  s.opened = null;
  render();
  scheduleLint(0);
}

function serializePlan(byGame) {
  const through = playedThrough(s.facts, s.target);
  const lines = [`series ${s.facts.id} # played through ${through}`];
  for (let game = 1; game <= seriesFormat(s.facts).bestOf; game += 1) {
    lines.push("", `game ${game}${game <= through ? " # played · real draft" : ""}`);
    const rows = byGame.get(game) || new Map();
    for (const role of ROLES) if (rows.has(role)) lines.push(`${role}: ${rows.get(role)}`);
  }
  return lines.join("\n");
}

function sourceChanged(text) {
  s.request += 1;
  const restored = restorePlayedText(text);
  s.text = restored.text;
  view.source.value = s.text;
  if (restored.changed) view.editNote.textContent = "Played game lines and the header come from the real draft; edits were restored.";
  s.parsed = parsePlan(s.text);
  s.diagnostics = lint(s.parsed, s.facts, { repeatRate: repeatRate() });
  rememberWarnings(s.diagnostics);
  renderStatus();
  renderBoard();
  renderDiagnostics();
  renderHighlight();
  renderPools();
  writeHash();
  scheduleLint(250);
}

function restorePlayedText(text, throughOverride = null) {
  const original = String(text);
  let lines = original.split(/\r?\n/);
  const through = throughOverride ?? playedThrough(s.facts, s.target);
  const header = `series ${s.facts.id} # played through ${through}`;
  const headerIndex = lines.findIndex((line) => /^\s*series\b/i.test(line));
  if (headerIndex < 0) lines.unshift(header);
  else lines[headerIndex] = header;
  const starts = [];
  for (const [index, line] of lines.entries()) {
    const match = line.match(/^\s*game\s+(\d+)\b/i);
    if (match) starts.push({ index, number: Number(match[1]) });
  }
  const firstGame = starts[0]?.index ?? lines.length;
  const prefix = lines.slice(0, firstGame);
  const blocks = starts.map((start, index) => ({ number: start.number,
    lines: lines.slice(start.index, starts[index + 1]?.index ?? lines.length) }));
  const output = [...prefix];
  const own = ownTeam(s.facts);
  const append = (block) => {
    if (output.length && output.at(-1) !== "") output.push("");
    output.push(...block);
  };
  for (let number = 1; number <= through; number += 1) {
    const block = [`game ${number} # played · real draft`];
    for (const pick of realRolePicks(s.facts, number, own).sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role))) {
      block.push(`${pick.role}: ${pick.champion}`);
    }
    append(block);
  }
  for (const block of blocks) {
    if (block.number <= through) continue;
    append(block.lines);
  }
  const restored = output.join("\n");
  return { text: restored, changed: restored !== original };
}

function repeatRate() {
  const value = Number(s.numbers?.lint?.methods?.repeat_ban?.precision);
  return Number.isFinite(value) ? value : null;
}

function scheduleLint(delay) {
  clearTimeout(s.timer);
  s.timer = setTimeout(checkPlan, delay);
}

async function checkPlan() {
  const run = ++s.request;
  const series = s.series;
  const plan = parsePlan(s.text);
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
    s.diagnostics = lint(plan, s.facts, { repeatRate: repeatRate() });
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
  view.status.textContent = `Plan builds: ${counts.errors} ${counts.errors === 1 ? "error" : "errors"}, ${counts.warnings} ${counts.warnings === 1 ? "warning" : "warnings"}`;
  view.status.classList.toggle("has-errors", counts.errors > 0);
  view.status.classList.toggle("has-warnings", counts.warnings > 0);
  view.status.classList.toggle("is-clean", counts.errors === 0 && counts.warnings === 0);
  view.status.classList.toggle("is-settling", Boolean(s.animation));
  view.fallback.textContent = s.fallback ? "Server check unavailable; this plan is being checked in your browser." : "";
  renderHero();
}

function renderHero() {
  const state = heroState({ facts: s.facts, plan: s.parsed || parsePlan(s.text), diagnostics: s.diagnostics,
    target: s.target, played: s.played, warned: s.warned });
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

function renderDiagnostics() {
  const actionable = s.diagnostics.filter((diagnostic) => diagnostic.severity !== "info");
  const notes = s.diagnostics.filter((diagnostic) => diagnostic.severity === "info");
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
  const nextPlan = parsePlan(view.source.value);
  const newPick = (nextPlan.games || []).find((game) => game.number === oldGame?.number)?.picks
    .find((pick) => pick.role === oldPick?.role);
  clearTimeout(s.animationTimer);
  s.animation = oldPick ? { game: oldGame.number, role: oldPick.role, champion: newPick?.champion } : null;
  sourceChanged(view.source.value);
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
  let game = 0;
  for (const [index, line] of lines.entries()) {
    const header = line.match(/^\s*game\s+(\d+)\b/i);
    if (header) game = Number(header[1]);
    if (game > 0 && game <= (s.parsed?.playedThrough || 0)) result.add(index + 1);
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
    const remaining = remainingPools(s.facts, s.parsed || parsePlan(s.text), game);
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
  s.text = restorePlayedText(s.text, gameNumber).text;
  s.parsed = parsePlan(s.text);
  view.source.value = s.text;
  render();
  scheduleLint(0);
}

function renderMeasure() {
  const lintNumbers = s.numbers?.lint;
  const repeat = lintNumbers?.methods?.repeat_ban;
  const meta = lintNumbers?.methods?.meta;
  if (!repeat || !meta) {
    view.footer.replaceChildren(el("span", { text: "The 2026 Plan checks are measured on held-out games. " }),
      el("a", { href: "#proof", text: "See Proof" }));
    return;
  }
  const format = (number) => Number(number).toLocaleString("en-GB");
  view.footer.replaceChildren(el("span", { text: `Repeat-ban warnings came true ${format(repeat.came_true)} of ${format(repeat.warned)}; a meta ban list of the same size: ${format(meta.came_true)}. ` }),
    el("a", { href: "#proof", text: "See Proof" }));
}

function downloadPlan(event) {
  event.preventDefault();
  const blob = new Blob([s.text], { type: "text/plain;charset=utf-8" });
  const href = URL.createObjectURL(blob);
  const link = el("a", { href, download: "week.draft" });
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(href), 1000);
}

function writeHash(push = false) {
  const hash = lintHash({ series: s.series, game: s.target, plan: s.text });
  if (location.hash === hash) return;
  if (push) history.pushState(null, "", hash);
  else history.replaceState(history.state, "", hash);
}