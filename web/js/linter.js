import { CLOUD9, loadLintIndex, loadLintSeries, loadNumbers } from "./data.js";
import { lint, parsePlan, remainingPools, summary } from "./lint.js";
import { lintFromHash, lintHash, parseHash } from "./hash.js";
import { el, formatDate, notice, tile } from "./ui.js";

const GAME_COUNT = 5;
const ROLES = ["top", "jungle", "mid", "bot", "support"];
const DEMO_SERIES = "3000378";

let root;
let view;
const s = { index: null, facts: null, numbers: null, series: "", target: 3, text: "", parsed: null,
  diagnostics: [], fallback: false, opened: null, query: "", played: null, timer: null, request: 0 };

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
    await chooseSeries(wanted.series, wanted.game || 3);
  } else if (wanted.game && wanted.game !== s.target) {
    selectGame(wanted.game);
  } else {
    writeHash();
  }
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
    s.text = initialPlan(s.facts, s.target);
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
  return s.index.series.filter((row) => row.teams.includes(CLOUD9));
}

async function loadSeries(id, target) {
  s.facts = await loadLintSeries(id);
  s.series = id;
  s.target = Math.max(1, Math.min(GAME_COUNT, target || 3));
  s.played = null;
  s.opened = null;
  s.query = "";
}

async function chooseSeries(id, target = 3) {
  if (!cloud9Series().some((row) => row.id === id)) return;
  try {
    await loadSeries(id, target);
    s.text = initialPlan(s.facts, s.target);
    s.parsed = parsePlan(s.text);
    view.source.value = s.text;
    render();
    scheduleLint(0);
  } catch {
    view.note.textContent = "Series facts did not load; choose another series or try again.";
  }
}

function selectGame(game) {
  s.target = game;
  s.played = null;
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
  for (let number = 1; number <= GAME_COUNT; number += 1) {
    lines.push("", `game ${number}`);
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
        text: `${row.teams.join(" vs ")} · ${row.league} · ${formatDate(row.date)}` }))),
    game: el("select", { id: "lint-game", onchange: (event) => selectGame(Number(event.target.value)) },
      Array.from({ length: GAME_COUNT }, (_, index) => el("option", { value: String(index + 1), text: `Game ${index + 1}` }))),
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
  };
  view.sourceWrap = el("div", { class: "lint-editor" }, view.marks, view.source);
  const head = el("header", { class: "screen-head" }, view.title, view.meta);
  const controls = el("div", { class: "controls lint-controls" },
    el("div", { class: "field lint-series-field" }, el("label", { class: "col-head", for: "lint-series", text: "Cloud9 Kia series" }), view.series),
    el("div", { class: "field" }, el("label", { class: "col-head", for: "lint-game", text: "Plan game" }), view.game),
    view.play);
  const boardCol = el("section", { class: "lint-board-col", "aria-label": "Fearless plan board" },
    el("div", { class: "lint-board-head" }, el("h3", { class: "form-head", text: "Five-game plan" }), view.status),
    view.note, view.fallback, view.board,
    el("section", { class: "lint-pool-section", "aria-labelledby": "lint-pools-title" },
      el("h3", { class: "form-head", id: "lint-pools-title", text: "Games 3–5 · remaining pools after Fearless" }),
      el("p", { class: "field-note", text: "Open champions by player, from games before this series. Counts only; no odds." }), view.pools),
    view.actual);
  const sourceCol = el("section", { class: "lint-source-col", "aria-labelledby": "lint-source-title" },
    el("div", { class: "lint-source-head" },
      el("div", {}, el("h3", { class: "form-head", id: "lint-source-title", text: "Plan text" }),
        el("p", { class: "field-note", text: "Edit the .draft file here, or use the board. Both stay in sync." })),
      el("a", { class: "btn lint-download", href: "#", download: "week.draft", onclick: downloadPlan }, "Download week.draft")),
    view.sourceWrap,
    el("section", { class: "lint-diagnostic-section", "aria-labelledby": "lint-diagnostics-title" },
      el("h3", { class: "form-head", id: "lint-diagnostics-title", text: "Diagnostics" }), view.diagnostics));
  root.replaceChildren(head, controls, el("div", { class: "lint-layout" }, boardCol, sourceCol), view.footer);
  view.series.value = s.series;
  view.game.value = String(s.target);
}

function render() {
  if (!view) return;
  const entry = s.index.series.find((row) => row.id === s.series);
  view.title.textContent = `Plan for game ${s.target}`;
  view.meta.textContent = `${s.facts.teams.map((team) => team.name).join(" vs ")} · ${s.facts.event || s.facts.league} · ${formatDate(s.facts.date)} · Fearless: ${s.facts.fearless === "own" ? "team-only" : "either team"}`;
  view.series.value = s.series;
  view.game.value = String(s.target);
  view.play.disabled = !s.facts.games.some((game) => game.number === s.target);
  view.note.textContent = entry ? `${entry.games} real games in this series.` : "";
  renderStatus();
  renderBoard();
  renderDiagnostics();
  renderHighlight();
  renderPools();
  renderActual();
  renderMeasure();
  writeHash();
}

function parsedPicks(gameNumber) {
  return s.parsed?.games.find((game) => game.number === gameNumber)?.picks || [];
}

function renderBoard() {
  const team = ownTeam(s.facts);
  const cards = [];
  for (let number = 1; number <= GAME_COUNT; number += 1) {
    const played = number <= (s.parsed?.playedThrough || 0);
    const planPicks = parsedPicks(number);
    const actualPicks = played ? realRolePicks(s.facts, number, team) : [];
    const picks = new Map((played ? actualPicks : planPicks).map((pick) => [pick.role, pick]));
    const game = s.facts.games.find((row) => row.number === number);
    cards.push(el("article", { class: `lint-game${number === s.target ? " is-current" : ""}${played ? " is-played" : ""}` },
      el("header", { class: "lint-game-head" }, el("h4", { text: `Game ${number}` }),
        el("span", { class: "lint-game-state", text: played ? "Played · real picks" : number === s.target ? "Planning now" : "Plan ahead" })),
      el("div", { class: "lint-role-list" }, ROLES.map((role) => renderRole(number, role, picks.get(role),
        played ? null : planPicks.find((pick) => pick.role === role), played, team))),
      game && number < s.target ? el("p", { class: "lint-fact-note", text: `Real draft: ${game.actions.length} bans and picks` }) : null));
  }
  view.board.replaceChildren(...cards);
}

function renderRole(gameNumber, role, pick, planned, played, team) {
  const diagnostics = planned ? s.diagnostics.filter((item) => item.line === planned.line) : [];
  const repeat = diagnostics.find((item) => item.code === "REPEAT_BAN");
  const result = s.played === gameNumber && repeat ? warningResult(gameNumber, pick?.champion) : null;
  const classes = ["lint-role", diagnostics.some((d) => d.severity === "error") ? "has-error" : "",
    repeat ? "has-warning" : "", result?.hit ? "is-hit" : result ? "is-miss" : ""].filter(Boolean).join(" ");
  const content = pick ? tile(pick.champion, { class: "tile" }) : el("span", { class: "lint-empty", text: "Choose champion" });
  const slot = played ? el("div", { class: "lint-role-value" }, content)
    : el("button", { class: "lint-role-pick", type: "button", "aria-expanded": String(s.opened?.game === gameNumber && s.opened?.role === role),
      onclick: () => togglePool(gameNumber, role), "aria-label": `${role}: ${pick ? pick.champion : "choose a champion"}` }, content);
  const badge = diagnostics.length ? el("span", { class: `lint-badge is-${diagnostics[0].severity}`, text: diagnostics[0].code }) : null;
  const resultBadge = result ? el("span", { class: `lint-result ${result.hit ? "is-hit" : "is-miss"}`,
    text: result.hit ? "✓ Re-banned" : "× Not re-banned" }) : null;
  return el("div", { class: classes, "data-game": String(gameNumber), "data-role": role },
    el("span", { class: "lint-role-name", text: role }), slot, badge, resultBadge,
    !played && s.opened?.game === gameNumber && s.opened?.role === role ? poolPicker(gameNumber, role, team) : null);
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
    } });
  return el("div", { class: "lint-picker" }, input, el("div", { class: "lint-pool-options" }, poolOptions(game, role, player)));
}

function poolOptions(game, role, player) {
  const pool = new Map((player?.pool || []).map((entry) => [entry.champion, entry.games]));
  const names = [...new Set([...(s.facts.champions || []), ...pool.keys()])]
    .filter((name) => name.toLowerCase().includes(s.query.toLowerCase()))
    .sort((a, b) => (pool.get(b) || 0) - (pool.get(a) || 0) || a.localeCompare(b)).slice(0, 16);
  return names.map((name) => el("button", { class: "lint-option", type: "button", onclick: () => setPick(game, role, name) },
    tile(name), pool.has(name) ? el("span", { class: "games", text: `${pool.get(name)} games` }) : null));
}

function setPick(gameNumber, role, champion) {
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
  for (let game = 1; game <= GAME_COUNT; game += 1) {
    lines.push("", `game ${game}`);
    const rows = byGame.get(game) || new Map();
    for (const role of ROLES) if (rows.has(role)) lines.push(`${role}: ${rows.get(role)}`);
  }
  return lines.join("\n");
}

function sourceChanged(text) {
  s.text = text;
  s.parsed = parsePlan(text);
  s.diagnostics = [...s.parsed.diagnostics];
  renderStatus();
  renderBoard();
  renderDiagnostics();
  renderHighlight();
  renderPools();
  scheduleLint(250);
}

function scheduleLint(delay) {
  clearTimeout(s.timer);
  s.timer = setTimeout(checkPlan, delay);
}

async function checkPlan() {
  const run = ++s.request;
  const series = s.series;
  const plan = parsePlan(s.text);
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
    s.diagnostics = lint(plan, s.facts);
    s.fallback = true;
  }
  renderStatus();
  renderBoard();
  renderDiagnostics();
  renderHighlight();
  renderPools();
  renderActual();
  writeHash();
}

function renderStatus() {
  const counts = summary(s.diagnostics);
  view.status.textContent = `Plan builds: ${counts.errors} ${counts.errors === 1 ? "error" : "errors"}, ${counts.warnings} ${counts.warnings === 1 ? "warning" : "warnings"}`;
  view.status.classList.toggle("has-errors", counts.errors > 0);
  view.status.classList.toggle("has-warnings", counts.warnings > 0);
  view.fallback.textContent = s.fallback ? "Server check unavailable; this plan is being checked in your browser." : "";
}

function renderDiagnostics() {
  const rows = s.diagnostics.map((diagnostic) => el("article", { class: `lint-diagnostic is-${diagnostic.severity}` },
    el("div", { class: "lint-diagnostic-head" }, el("span", { class: `lint-badge is-${diagnostic.severity}`, text: diagnostic.code }),
      el("span", { class: "lint-source", text: `${diagnostic.source} · line ${diagnostic.line}, column ${diagnostic.col}` })),
    el("p", { text: diagnostic.message }),
    diagnostic.fixes.length ? el("div", { class: "lint-fixes" }, diagnostic.fixes.map((fix) =>
      el("button", { class: "btn btn-quiet lint-fix", type: "button", onclick: () => applyFix(diagnostic, fix) }, fix.label))) : null));
  view.diagnostics.replaceChildren(...(rows.length ? rows : [el("p", { class: "lint-clean", text: "No checks to report for these picks." })]));
}

function applyFix(diagnostic, fix) {
  const lines = s.text.split(/\r?\n/);
  if (lines[diagnostic.line - 1] === undefined) return;
  lines[diagnostic.line - 1] = fix.replacement;
  view.source.value = lines.join("\n");
  sourceChanged(view.source.value);
  view.source.focus();
}

function renderHighlight() {
  const byLine = new Map();
  for (const diagnostic of s.diagnostics) {
    const rows = byLine.get(diagnostic.line) || [];
    rows.push(diagnostic);
    byLine.set(diagnostic.line, rows);
  }
  const lines = s.text.split(/\r?\n/);
  view.marks.innerHTML = lines.map((line, index) => highlightLine(line, byLine.get(index + 1) || [])).join("\n");
  syncHighlight();
}

function highlightLine(line, diagnostics) {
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
  for (let game = 3; game <= GAME_COUNT; game += 1) {
    const remaining = remainingPools(s.facts, s.parsed || parsePlan(s.text), game);
    panels.push(el("article", { class: "lint-pool-game" }, el("h4", { text: `Game ${game}` }),
      remaining.map((team) => el("section", { class: "lint-pool-team" }, el("h5", { text: team.team }),
        el("div", { class: "lint-pool-roles" }, team.players.map((player) => el("div", { class: "lint-pool-role" },
          el("span", { text: player.role }), el("strong", { text: String(player.remaining) }))))))));
  }
  view.pools.replaceChildren(...panels);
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

function warningResult(gameNumber, champion) {
  const game = s.facts.games.find((row) => row.number === gameNumber);
  const team = ownTeam(s.facts);
  const opponent = s.facts.teams.find((row) => row.id !== team?.id);
  const bans = game?.teams.find((row) => row.id === opponent?.id)?.bans || [];
  return { hit: bans.some((ban) => ban.phase === 1 && ban.champion === champion) };
}

function playRealGame() {
  if (!s.facts.games.some((game) => game.number === s.target)) return;
  s.played = s.target;
  renderBoard();
  renderActual();
}

function renderMeasure() {
  const lintNumbers = s.numbers?.lint;
  if (!lintNumbers) {
    view.footer.textContent = "The 2026 Plan checks are measured on held-out games and shown on Proof.";
    return;
  }
  const repeat = lintNumbers.methods.repeat_ban;
  const meta = lintNumbers.methods.meta;
  view.footer.textContent = `On 2026 games 2+, repeat bans came true ${repeat.came_true} of ${repeat.warned} warnings; a meta list of the same size was right ${meta.came_true} of ${meta.warned}.`;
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

function writeHash() {
  const hash = lintHash({ series: s.series, game: s.target });
  if (location.hash !== hash) history.replaceState(history.state, "", hash);
}