// Draft Linter engine. Kept free of the DOM so the browser, Node server and IDE plugin share the same checks.

import { CHAMPIONS } from "./champions.js";

const ROLES = new Set(["top", "jungle", "mid", "bot", "support"]);
const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];
const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };
const MAX_PLAN_LINES = 200;
const MAX_PLAN_BYTES = 20 * 1024;
const MIN_POOL_GAMES = 2;
const META_ROLE_MIN = 3;
const ROLE_NOUNS = { top: "top laner", jungle: "jungler", mid: "mid laner", bot: "bot laner", support: "support" };
const MAX_BANS = 5;
const NEXT_SERIES = "next";

export function championKey(name) {
  return String(name || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

export function championNames(facts) {
  const names = [
    ...(facts.champions || []),
    ...CHAMPIONS,
    ...(facts.teams || []).flatMap((team) => (team.players || []).flatMap((player) => (player.pool || []).map((entry) => entry.champion))),
    ...(facts.games || []).flatMap((game) => (game.teams || []).flatMap((team) => [
      ...(team.picks || []).map((pick) => pick.champion), ...(team.bans || []).map((ban) => ban.champion),
    ])),
    ...(facts.games || []).flatMap((game) => (game.actions || []).map((action) => action.champion)),
  ];
  return [...new Map(names.filter((name) => championKey(name)).map((name) => [championKey(name), name])).values()];
}

export function canonicalChampion(facts, name) {
  const key = championKey(name);
  return championNames(facts).find((candidate) => championKey(candidate) === key) || String(name || "").trim();
}

function editDistance(left, right) {
  const previous = Array.from({ length: right.length + 1 }, (_, index) => index);
  for (let i = 1; i <= left.length; i += 1) {
    let diagonal = previous[0];
    previous[0] = i;
    for (let j = 1; j <= right.length; j += 1) {
      const above = previous[j];
      previous[j] = Math.min(previous[j] + 1, previous[j - 1] + 1, diagonal + (left[i - 1] === right[j - 1] ? 0 : 1));
      diagonal = above;
    }
  }
  return previous[right.length];
}

function parseError(line, col, len, message) {
  return { line, col, len: Math.max(1, len), severity: "error", code: "PLAN_SYNTAX", message,
    source: "Draft format", fixes: [] };
}

function commentParts(text) {
  const at = text.indexOf("#");
  return at < 0 ? [text, ""] : [text.slice(0, at), text.slice(at + 1)];
}

function gameBlock(games, number, line, raw) {
  let game = games.find((item) => item.number === number);
  if (!game) {
    game = { number, line, raw, picks: [], bans: [] };
    games.push(game);
  }
  return game;
}

function setPlayedThrough(plan, number, line, col, len, raw) {
  if (number < 0 || number > 5) plan.diagnostics.push(parseError(line, col, len, "Played-through game must be between 0 and 5."));
  else {
    plan.playedThrough = number;
    plan.hasPlayedThrough = true;
    plan.playedThroughAt = { line, raw };
  }
}

// "bans: Vi, Nocturne" (or "ban:"): Cloud9 Kia's bans for the game, each with its 1-based column in the raw line.
function banLine(raw, line, list) {
  const listAt = raw.indexOf(":") + 1;
  const bans = [];
  let at = listAt;
  for (const part of list.split(",")) {
    const name = part.trim();
    const offset = raw.indexOf(part, at);
    if (name) bans.push({ champion: name, line, col: raw.indexOf(name, offset) + 1, len: name.length, raw });
    at = offset + part.length + 1;
  }
  return bans;
}

// "pool Tactical: Jinx, Xayah, Kai'Sa": champion names with their 1-based columns in the raw line.
function poolLine(raw, line, match) {
  const nameAt = raw.indexOf(match[1], raw.toLowerCase().indexOf("pool") + 4);
  const listAt = raw.indexOf(":", nameAt + match[1].length) + 1;
  const champions = [];
  let at = listAt;
  for (const part of match[2].split(",")) {
    const name = part.trim();
    const offset = raw.indexOf(part, at);
    if (name) champions.push({ name, col: raw.indexOf(name, offset) + 1, len: name.length });
    at = offset + part.length + 1;
  }
  return { line, raw, player: match[1], playerCol: nameAt + 1, champions };
}

// series <id> with "# played through N" (or "played through N" after the id), game N blocks of role: Champion lines,
// and pool <player>: Champion, Champion lines anywhere. Source positions are 1-based. options.playedThrough stands in
// for a missing played-through header (the API's JSON field).
export function parsePlan(text, options = {}) {
  const source = String(text);
  const plan = { seriesId: "", playedThrough: 0, hasPlayedThrough: false, games: [], pools: [], diagnostics: [] };
  if (source.split(/\r?\n/).length > MAX_PLAN_LINES || new TextEncoder().encode(source).length > MAX_PLAN_BYTES) {
    plan.diagnostics.push({ line: 1, col: 1, len: 1, severity: "error", code: "PLAN_SIZE",
      message: `Plan exceeds the limit of ${MAX_PLAN_LINES} lines or ${MAX_PLAN_BYTES / 1024} KB.`, source: "Draft limits", fixes: [] });
    return plan;
  }
  let active = null;
  let sawSeries = false;
  const gameNumbers = new Set();
  for (const [index, raw] of source.split(/\r?\n/).entries()) {
    const line = index + 1;
    const [body, comment] = commentParts(raw);
    const played = comment.trim().match(/^played through\s*:?\s*(\d+)$/i);
    if (played) setPlayedThrough(plan, Number(played[1]), line, raw.indexOf("#") + 1, comment.length, raw);
    const value = body.trim();
    if (!value) continue;
    // "series next vs LYON" (optionally "bo3"): an upcoming series against a team with 2026 data, no games played yet.
    const next = value.match(/^series\s*:?\s*next(?:\s+(?:vs\.?|against)?\s*(.*?))?\s*$/i);
    if (next) {
      if (sawSeries) plan.diagnostics.push(parseError(line, raw.indexOf(value) + 1, value.length, "Use one series header."));
      else {
        sawSeries = true;
        plan.seriesId = NEXT_SERIES;
        const format = (next[1] || "").match(/^(.*?)(?:\s+|^)(?:bo|best\s+of\s+)([35])$/i);
        const team = (format ? format[1] : next[1] || "").trim();
        const col = team ? raw.indexOf(team, raw.toLowerCase().indexOf("next") + 4) + 1 : 1;
        plan.next = { team, line, col, len: team.length, raw, bestOf: format ? Number(format[2]) : 5 };
        if (!team) plan.diagnostics.push(parseError(line, raw.indexOf(value) + 1, value.length,
          "Name the opponent: series next vs <team>."));
      }
      continue;
    }
    const series = value.match(/^series\s*:?\s*([^\s]+)(?:\s+played\s+through\s*:?\s*(\d+))?\s*$/i);
    if (series) {
      if (sawSeries) plan.diagnostics.push(parseError(line, raw.indexOf(value) + 1, value.length,
        "Use one series header."));
      else {
        plan.seriesId = series[1];
        sawSeries = true;
        if (series[2] !== undefined) setPlayedThrough(plan, Number(series[2]), line, raw.indexOf(value) + 1, value.length, raw);
      }
      continue;
    }
    const pool = value.match(/^pool\s+([^:]*?)\s*:\s*(.*)$/i);
    if (pool) {
      const entry = poolLine(raw, line, pool);
      if (!pool[1]) plan.diagnostics.push(parseError(line, raw.indexOf(value) + 1, value.length,
        "Name the player: pool <player>: Champion, Champion."));
      else if (!entry.champions.length) plan.diagnostics.push(parseError(line, raw.indexOf(value) + 1, value.length,
        `List champions after pool ${pool[1]}:, separated by commas.`));
      else plan.pools.push(entry);
      continue;
    }
    const game = value.match(/^game\s+(\d+)\s*:?\s*$/i);
    if (game) {
      const number = Number(game[1]);
      if (gameNumbers.has(number)) plan.diagnostics.push(parseError(line, raw.indexOf(value) + 1, value.length,
        `Game ${number} is listed more than once.`));
      gameNumbers.add(number);
      if (number < 1 || number > 5) {
        plan.diagnostics.push({ line, col: raw.indexOf(value) + 1, len: value.length, severity: "error", code: "GAME_RANGE",
          message: "Game number must be between 1 and 5.", source: "Draft rules", fixes: [] });
        active = { number, picks: [], outOfRange: true };
      } else active = gameBlock(plan.games, number, line, raw);
      continue;
    }
    const bans = body.match(/^\s*bans?\s*:\s*(.*?)\s*$/i);
    if (bans) {
      if (!active) plan.diagnostics.push(parseError(line, raw.search(/\S|$/) + 1, value.length, "Add a game N line before its bans."));
      else if (!active.outOfRange) {
        active.bans.push(...banLine(raw, line, bans[1]));
        active.bansLine ||= { line, raw };
      }
      continue;
    }
    const entry = body.match(/^\s*([a-z][a-z-]*)\s*:\s*(.*?)\s*$/i);
    if (!entry || !entry[2]) {
      plan.diagnostics.push(parseError(line, raw.search(/\S|$/) + 1, value.length, "Expected a series header, game N, or role: Champion."));
      continue;
    }
    if (!active) {
      plan.diagnostics.push(parseError(line, raw.indexOf(entry[1]) + 1, entry[1].length,
        "Add a game N line before its picks."));
      continue;
    }
    if (active.outOfRange) continue;
    const role = entry[1].toLowerCase();
    if (!ROLES.has(role)) {
      plan.diagnostics.push(parseError(line, raw.indexOf(entry[1]) + 1, entry[1].length,
        `Unknown role ${entry[1]}.`));
      continue;
    }
    const champion = entry[2].trim();
    const col = raw.indexOf(champion, raw.indexOf(":") + 1) + 1;
    active.picks.push({ role, champion, line, col, len: champion.length });
  }
  if (!sawSeries) plan.diagnostics.push(parseError(1, 1, 1, "Add a series <id> header."));
  const fallback = Number(options.playedThrough);
  if (!plan.hasPlayedThrough && options.playedThrough !== undefined && options.playedThrough !== null
    && Number.isInteger(fallback) && fallback >= 0 && fallback <= 5) {
    plan.playedThrough = fallback;
    plan.hasPlayedThrough = true;
  }
  plan.games.sort((a, b) => a.number - b.number);
  const playedLines = new Set();
  let gameNumber = 0;
  for (const [index, raw] of source.split(/\r?\n/).entries()) {
    const header = raw.match(/^\s*game\s+(\d+)\b/i);
    if (header) gameNumber = Number(header[1]);
    if (gameNumber > 0 && gameNumber <= plan.playedThrough && !/^\s*pool\s/i.test(raw)) playedLines.add(index + 1);
  }
  const syntaxLines = new Set();
  // One PLAN_SYNTAX per line: "hello world" on line 1 is one error, not that plus "Add a series header".
  plan.diagnostics = plan.diagnostics.filter((diagnostic) => {
    if (playedLines.has(diagnostic.line)) return false;
    if (diagnostic.code !== "PLAN_SYNTAX") return true;
    if (syntaxLines.has(diagnostic.line)) return false;
    syntaxLines.add(diagnostic.line);
    return true;
  });
  return plan;
}

function planTeam(facts) {
  const listed = facts.cloud9;
  return (facts.teams || []).find((team) => listed && team.id === listed.id)
    || listed || (facts.teams || []).find((team) => team.name === "Cloud9 Kia") || (facts.teams || [])[0];
}

export function seriesBestOf(facts) {
  const explicit = Number(facts.best_of);
  if ([3, 5].includes(explicit)) return explicit;
  const own = planTeam(facts);
  const opponent = (facts.teams || []).find((team) => team.id !== own?.id);
  const score = { own: 0, opponent: 0 };
  for (const game of facts.games || []) {
    const winner = game.winner ?? game.winner_team_id;
    const id = typeof winner === "object" ? winner.id || winner.team_id : winner;
    if (id === own?.id) score.own += 1;
    if (id === opponent?.id) score.opponent += 1;
  }
  if (!score.own && !score.opponent && facts.score) {
    score.own = Number(facts.score.cloud9) || 0;
    score.opponent = Number(facts.score.opponent) || 0;
  }
  const wins = Math.max(score.own, score.opponent);
  if (wins >= 3) return 5;
  if (wins >= 2) return 3;
  return (facts.games || []).length <= 3 ? 3 : 5;
}

function priorFacts(facts, gameNumber, playedThrough) {
  return (facts.games || []).filter((game) => game.number < gameNumber && game.number <= playedThrough);
}

function teamPicks(game, teamId) {
  const team = (game.teams || []).find((entry) => entry.id === teamId);
  return team ? team.picks || [] : [];
}

function teamBans(game, teamId) {
  const team = (game.teams || []).find((entry) => entry.id === teamId);
  return team ? team.bans || [] : [];
}

function allPriorPicks(facts, plan, gameNumber, playedThrough, teamId) {
  const picks = [];
  for (const game of priorFacts(facts, gameNumber, playedThrough)) {
    for (const team of facts.teams || []) {
      for (const pick of teamPicks(game, team.id)) picks.push({ ...pick, team_id: team.id, team: team.name,
        game: game.number, origin: "facts" });
    }
  }
  for (const game of plan.games || []) {
    if (game.number >= gameNumber || game.number <= playedThrough || game.outOfRange) continue;
    for (const pick of game.picks) picks.push({ ...pick, champion: canonicalChampion(facts, pick.champion), team_id: teamId, team: planTeam(facts)?.name || "Cloud9 Kia",
      game: game.number, origin: "plan" });
  }
  return picks;
}

function isBurned(pick, teamId, rule) {
  return rule === "both" || pick.team_id === teamId;
}

export function gameNames(numbers) {
  if (!numbers.length) return "no games";
  if (numbers.length === 1) return `game ${numbers[0]}`;
  if (numbers.length === 2) return `games ${numbers[0]} and ${numbers[1]}`;
  return `games ${numbers.slice(0, -1).join(", ")} and ${numbers.at(-1)}`;
}

function repeatedBans(facts, opponentId, gameNumber, playedThrough) {
  const previous = priorFacts(facts, gameNumber, playedThrough);
  const byChampion = new Map();
  for (const game of previous) {
    for (const ban of teamBans(game, opponentId).filter((entry) => entry.phase === 1)) {
      const champion = canonicalChampion(facts, ban.champion);
      const rows = byChampion.get(champion) || [];
      rows.push(game.number);
      byChampion.set(champion, rows);
    }
  }
  const minimum = previous.length / 2;
  return new Map([...byChampion].filter(([, numbers]) => numbers.length >= minimum));
}

export function repeatBans(facts, game, playedThrough) {
  const gameNumber = typeof game === "object" ? game.number : Number(game);
  const own = planTeam(facts);
  const opponent = (facts.teams || []).find((team) => team.id !== own?.id);
  return repeatedBans(facts, opponent?.id, gameNumber, playedThrough);
}

export function burnedChampions(facts, planOrText, gameNumber) {
  const plan = typeof planOrText === "string" ? parsePlan(planOrText) : planOrText;
  const own = planTeam(facts);
  const teamId = own?.id;
  const played = Math.min(5, Math.max(0, plan.playedThrough || facts.played_through || 0));
  const rule = facts.fearless === "own" ? "own" : "both";
  const burned = new Map();
  for (const pick of allPriorPicks(facts, plan, Number(gameNumber), played, teamId)) {
    if (!isBurned(pick, teamId, rule)) continue;
    const champion = canonicalChampion(facts, pick.champion);
    if (!burned.has(champion) || pick.game < burned.get(champion)) burned.set(champion, pick.game);
  }
  return burned;
}

function blockedPrior(picks, teamId, rule) {
  return new Set(picks.filter((pick) => isBurned(pick, teamId, rule)).map((pick) => pick.champion));
}

// The league role meta: {year, counts: champion key -> {name, games in this role}} from facts.role_meta (stage games of
// the series' year before the series, each pick in its player's role).
function roleMeta(facts, role) {
  const meta = facts.role_meta || {};
  return { year: meta.year, champions: Object.entries(meta.counts || {}).map(([champion, roles]) => ({ champion, games: Number(roles[role]) || 0 }))
    .filter((row) => row.games >= META_ROLE_MIN).sort(byGames) };
}

// Swaps for a slot, never off-role: (1) the role player's pool (2+ stage games or a pool line), most games first; then
// (2) champions with 3+ games in that role league-wide this year, most games first, labelled with the player's own games.
// A champion with fewer than 3 role games league-wide is offered only from the player's pool. laterPlan: champion key ->
// another planned game that already uses it; those are marked and ranked last so a swap never breaks the coach's plan.
function replacementFixes(facts, team, role, blocked, sameGame, laterPlan = new Map()) {
  if (!team) return [];
  const preferred = (team.players || []).filter((player) => player.role === role);
  const players = preferred.length ? preferred : (team.players || []);
  const unavailable = new Set([...blocked, ...sameGame].map(championKey));
  const owner = team.name === "Cloud9 Kia" ? "Cloud9's" : `${team.name}'s`;
  const ranked = [];
  const offer = (champion, tier, games, detail) => {
    const key = championKey(champion);
    if (unavailable.has(key)) return;
    unavailable.add(key);
    const later = laterPlan.get(key);
    ranked.push({ later: Boolean(later), tier, games, fix: {
      label: `Swap to ${champion} (${detail}${later ? `; also in your game ${later} plan` : ""})`, replacement: `${role}: ${champion}` } });
  };
  for (const player of players) {
    for (const entry of (player.pool || []).filter(inPool).sort(byGames)) {
      offer(entry.champion, 0, entry.games, `${owner} ${role}, ${poolLabel(entry)}`);
    }
  }
  const meta = roleMeta(facts, role);
  const player = preferred[0];
  const own = new Map((player?.pool || []).map((entry) => [championKey(entry.champion), entry.games]));
  for (const row of meta.champions) {
    const games = own.get(championKey(row.champion)) || 0;
    const mine = player ? `${games} ${games === 1 ? "game" : "games"} for ${String(player.name || "").trim()}; ` : "";
    offer(row.champion, 1, row.games, `${mine}${row.games} ${role} games in ${meta.year}`);
  }
  return ranked.sort((a, b) => Number(a.later) - Number(b.later) || a.tier - b.tier || b.games - a.games)
    .slice(0, 5).map((row) => row.fix);
}

function byGames(a, b) {
  return b.games - a.games || a.champion.localeCompare(b.champion);
}

// A player's pool: champions with 2+ stage games before the series, plus any the plan adds with a pool line.
function inPool(entry) {
  return entry.games >= MIN_POOL_GAMES || Boolean(entry.listed);
}

export function poolLabel(entry) {
  const games = entry.games >= MIN_POOL_GAMES ? `${entry.games} games` : entry.games === 1 ? "1 stage game" : "";
  return entry.listed && entry.games < MIN_POOL_GAMES ? [games, "pool line"].filter(Boolean).join(", ") : games;
}

function nameKey(name) {
  return championKey(String(name || "").trim());
}

function closestName(name, names) {
  const key = nameKey(name);
  return names.map((candidate) => ({ candidate, distance: editDistance(key, nameKey(candidate)) }))
    .sort((a, b) => a.distance - b.distance || a.candidate.localeCompare(b.candidate))[0]?.candidate || "";
}

function replaceAt(raw, col, len, text) {
  return `${raw.slice(0, col - 1)}${text}${raw.slice(col - 1 + len)}`;
}

// Pool lines widen a player's pool for the runway, the remaining pools and swaps. Returns facts with the extra
// champions (games kept from the data, marked listed) and a PLAN_SYNTAX error with a suggestion per unknown name.
export function applyPoolLines(facts, plan) {
  const diagnostics = [];
  if (!plan?.pools?.length) return { facts, diagnostics };
  const teams = (facts.teams || []).map((team) => ({ ...team,
    players: (team.players || []).map((player) => ({ ...player, pool: (player.pool || []).map((entry) => ({ ...entry })) })) }));
  const scoped = { ...facts, teams, cloud9: teams.find((team) => team.id === facts.cloud9?.id) || facts.cloud9 };
  const players = teams.flatMap((team) => team.players);
  const names = players.map((player) => String(player.name || "").trim()).filter(Boolean);
  const known = championNames(facts);
  for (const entry of plan.pools) {
    const player = players.find((row) => nameKey(row.name) === nameKey(entry.player));
    if (!player) {
      const best = closestName(entry.player, names);
      diagnostics.push({ ...parseError(entry.line, entry.playerCol, entry.player.length,
        `Unknown player ${entry.player} in a pool line; did you mean ${best}?`),
      fixes: best ? [{ label: `Use ${best}`, replacement: replaceAt(entry.raw, entry.playerCol, entry.player.length, best) }] : [] });
      continue;
    }
    for (const champion of entry.champions) {
      const name = known.find((candidate) => championKey(candidate) === championKey(champion.name));
      if (!name) {
        const best = closestName(champion.name, known);
        diagnostics.push({ ...parseError(entry.line, champion.col, champion.len,
          `Unknown champion ${champion.name} in a pool line; did you mean ${best}?`),
        fixes: best ? [{ label: `Use ${best}`, replacement: replaceAt(entry.raw, champion.col, champion.len, best) }] : [] });
        continue;
      }
      const existing = player.pool.find((row) => championKey(row.champion) === championKey(name));
      if (existing) existing.listed = true;
      else player.pool.push({ champion: name, games: 0, listed: true });
    }
  }
  return { facts: scoped, diagnostics };
}

// Champion key -> the planned game (not this one, not played) that already uses it.
function otherPlannedGames(facts, plan, gameNumber, playedThrough) {
  const out = new Map();
  for (const game of plan.games || []) {
    if (game.outOfRange || game.number === gameNumber || game.number <= playedThrough) continue;
    for (const pick of game.picks) {
      const key = championKey(canonicalChampion(facts, pick.champion));
      if (key && !out.has(key)) out.set(key, game.number);
    }
  }
  return out;
}

function playedThroughOf(plan) {
  return plan.hasPlayedThrough ? Math.min(5, Math.max(0, plan.playedThrough || 0)) : 0;
}

// What is gone for one team in game g if the plan holds: Fearless burns (champion -> game, from played games and the
// plan's earlier games) and the opponent's repeat bans, kept once flagged so later games never reopen a champion.
export function closedFor(facts, plan, gameNumber, teamId = planTeam(facts)?.id) {
  const own = planTeam(facts);
  const playedThrough = playedThroughOf(plan);
  const rule = facts.fearless === "own" ? "own" : "both";
  const burned = new Map();
  for (const pick of allPriorPicks(facts, plan, gameNumber, playedThrough, own?.id)) {
    if (!isBurned(pick, teamId, rule)) continue;
    const champion = canonicalChampion(facts, pick.champion);
    if (!burned.has(champion)) burned.set(champion, { game: pick.game, origin: pick.origin, line: pick.line });
  }
  const opponentId = (facts.teams || []).find((team) => team.id !== teamId)?.id;
  const banned = new Map();
  for (let game = Math.max(1, Math.min(gameNumber, playedThrough + 1)); game <= gameNumber; game += 1) {
    for (const [champion, games] of repeatedBans(facts, opponentId, game, playedThrough)) {
      if (!banned.has(champion)) banned.set(champion, games);
    }
  }
  return { burned, banned };
}

function poolOf(player) {
  return (player.pool || []).filter(inPool).slice().sort(byGames);
}

function isClosed(closed, champion) {
  const key = championKey(champion);
  return [...closed.burned.keys(), ...closed.banned.keys()].some((name) => championKey(name) === key);
}

// Each Cloud9 player's champions still open in every game left to play, if the plan holds.
export function poolRunway(baseFacts, plan) {
  const facts = applyPoolLines(baseFacts, plan).facts;
  const own = planTeam(facts);
  const players = (own?.players || []).filter((player) => ROLE_ORDER.includes(player.role))
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
  const out = [];
  for (let game = playedThroughOf(plan) + 1; game <= seriesBestOf(facts); game += 1) {
    const closed = closedFor(facts, plan, game, own?.id);
    out.push({ game, players: players.map((player) => {
      const pool = poolOf(player);
      const open = pool.filter((entry) => !isClosed(closed, entry.champion));
      return { player: String(player.name || "").trim(), role: player.role, left: open.length, open, pool, closed };
    }) });
  }
  return out;
}

function gameSpan(numbers) {
  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
  const consecutive = sorted.every((value, index) => !index || value === sorted[index - 1] + 1);
  return sorted.length > 2 && consecutive ? `games ${sorted[0]} to ${sorted.at(-1)}` : gameNames(sorted);
}

function runwayMessage(row, game) {
  const noun = ROLE_NOUNS[row.role] || "champion";
  const left = row.open.map((entry) => `${entry.champion} (${poolLabel(entry)})`).join(", ");
  const banned = row.pool.filter((entry) => [...row.closed.banned.keys()].some((name) => championKey(name) === championKey(entry.champion)))
    .map((entry) => entry.champion);
  const used = row.pool.filter((entry) => !banned.includes(entry.champion) && isClosed(row.closed, entry.champion))
    .map((entry) => ({ champion: entry.champion, game: [...row.closed.burned].find(([name]) => championKey(name) === championKey(entry.champion))[1].game }));
  const parts = [];
  if (banned.length) parts.push(`${banned.join(", ")} ${banned.length === 1 ? "is" : "are"} repeat-banned`);
  if (used.length) parts.push(`${used.map((entry) => entry.champion).join(", ")} ${used.length === 1 ? "is" : "are"} used in ${gameSpan(used.map((entry) => entry.game))}`);
  return `If this plan holds, ${row.player} has ${row.left} ${noun}${row.left === 1 ? "" : "s"} left for game ${game}${left ? `: ${left}` : ""}.`
    + (parts.length ? ` ${parts.join("; ")}.` : "");
}

// The plan lines that burned this player's options, oldest first; the warning sits on the one that used up the
// second-to-last option (the last one when one is left, the one before it when none are).
function runwayAnchor(plan, row) {
  const lines = [...row.closed.burned].filter(([name, burn]) => burn.origin === "plan"
    && row.pool.some((entry) => championKey(entry.champion) === championKey(name))
    && ![...row.closed.banned.keys()].some((banned) => championKey(banned) === championKey(name)))
    .map(([, burn]) => burn).sort((a, b) => a.game - b.game || a.line - b.line);
  if (!lines.length) return null;
  const at = lines[Math.max(0, lines.length - 1 - (1 - row.left))];
  for (const game of plan.games || []) {
    const pick = game.picks.find((entry) => entry.line === at.line);
    if (pick) return { game: game.number, pick };
  }
  return null;
}

function runwayDiagnostics(facts, plan, rates = null) {
  const own = planTeam(facts);
  const out = [];
  const warned = new Set();
  const playedThrough = playedThroughOf(plan);
  for (const { game, players } of poolRunway(facts, plan)) {
    for (const row of players) {
      if (row.left > 1 || warned.has(row.player) || !row.pool.length) continue;
      const anchor = runwayAnchor(plan, row);
      if (!anchor) continue;
      warned.add(row.player);
      const closed = closedFor(facts, plan, anchor.game, own?.id);
      const sameGame = new Set((plan.games.find((entry) => entry.number === anchor.game)?.picks || [])
        .map((pick) => canonicalChampion(facts, pick.champion)));
      const keepOpen = row.pool.map((entry) => entry.champion);
      const fixes = replacementFixes(facts, own, anchor.pick.role, new Set([...closed.burned.keys(), ...closed.banned.keys(), ...keepOpen]),
        sameGame, otherPlannedGames(facts, plan, anchor.game, playedThrough));
      pushDiagnostic(out, anchor.pick, "warning", "POOL_RUNWAY", runwayMessage(row, game) + runwayRateText(rates), "Pool runway", fixes);
    }
  }
  return out;
}

function unknownFixes(facts, team, pick, known, blocked, sameGame) {
  const name = championKey(pick.champion);
  const ranked = known.map((candidate) => ({ candidate, distance: editDistance(name, championKey(candidate)) }))
    .sort((a, b) => a.distance - b.distance || a.candidate.localeCompare(b.candidate));
  const limit = Math.max(2, Math.floor(name.length * 0.25));
  const unavailable = new Set([...blocked, ...sameGame].map(championKey));
  const close = ranked.filter((row) => row.distance <= limit && !unavailable.has(championKey(row.candidate)))
    .slice(0, 3).map((row) => row.candidate);
  const suggestions = close.length ? close : (team?.players || []).filter((player) => player.role === pick.role)
    .flatMap((player) => player.pool || []).slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion))
    .map((entry) => entry.champion).filter((champion) => !unavailable.has(championKey(champion)))
    .slice(0, 3);
  return suggestions.map((champion) => ({ label: `Use ${champion}`, replacement: `${pick.role}: ${champion}` }));
}

function repeatEvidence(facts, opponentId, champion, numbers) {
  const wanted = new Set(numbers);
  const evidence = [];
  for (const game of facts.games || []) {
    if (!wanted.has(game.number)) continue;
    const actions = game.actions || [];
    let ban = 0;
    for (const [index, action] of actions.entries()) {
      if (action.type !== "ban") continue;
      ban += 1;
      if (action.team_id === opponentId && championKey(action.champion) === championKey(champion)
        && (action.phase === 1 || ban <= 6)) evidence.push({ game: game.number, ban, step: index + 1 });
    }
    if (!actions.length) {
      const team = (game.teams || []).find((row) => row.id === opponentId);
      const found = (team?.bans || []).find((row) => row.phase === 1 && championKey(row.champion) === championKey(champion));
      if (found) evidence.push({ game: game.number, ban: found.ban || 1, step: found.step || 1 });
    }
  }
  return evidence;
}

function pushDiagnostic(out, pick, severity, code, message, source, fixes = []) {
  out.push({ line: pick.line, col: pick.col, len: pick.len, severity, code, message, source, fixes });
}

// Check parsed picks against the exported facts; playedThrough prevents a later real game from leaking into this plan.
// rates: numbers.json "lint" (methods.repeat_ban and by_evidence); repeatRate: a bare overall rate when only that is known.
// playedThrough: used when the text has no played-through header (the API's JSON field).
export function lint(planOrText, baseFacts, { repeatRate = null, rates = null, playedThrough: requested = null } = {}) {
  let plan = typeof planOrText === "string" ? parsePlan(planOrText, { playedThrough: requested }) : planOrText;
  const diagnostics = [...(plan.diagnostics || [])];
  if (diagnostics.some((diagnostic) => diagnostic.code === "PLAN_SIZE")) return diagnostics;
  const { facts, diagnostics: poolDiagnostics } = applyPoolLines(baseFacts, plan);
  diagnostics.push(...poolDiagnostics);
  if (plan.seriesId && String(plan.seriesId) !== String(facts.id)) {
    diagnostics.push({ line: 1, col: 1, len: plan.seriesId.length, severity: "error", code: "PLAN_SERIES",
      message: `Plan series ${plan.seriesId} does not match ${facts.id}.`, source: "Series", fixes: [] });
  }
  const tooFar = playedThroughDiagnostic(plan, facts);
  if (tooFar) {
    diagnostics.push(tooFar);
    plan = clampPlayed(plan, facts);
  }
  // No games in the plan (e.g. "hello world"): its PLAN_SYNTAX error is the one diagnostic on line 1. An upcoming
  // series has no real games, so there is no state to miss.
  if (!plan.hasPlayedThrough && (plan.games || []).length && !facts.next) diagnostics.push({ line: 1, col: 1, len: 1, severity: "warning", code: "NO_SERIES_STATE",
    message: `No 'played through' line: every game is read as planned, so real bans and Fearless picks are not checked. Add 'series ${facts.id} played through N'.`,
    source: "Series", fixes: [] });
  const roleCounts = championRoleCounts(facts);
  const own = planTeam(facts);
  const opponent = (facts.teams || []).find((team) => own && team.id !== own.id);
  const ownId = own && own.id;
  const opponentId = opponent && opponent.id;
  const playedThrough = plan.hasPlayedThrough ? Math.min(5, Math.max(0, plan.playedThrough || 0)) : 0;
  const bestOf = seriesBestOf(facts);
  const rule = facts.fearless === "own" ? "own" : "both";
  for (const game of plan.games || []) {
    if (game.outOfRange || game.number > 5) continue;
    if (game.number > bestOf) {
      diagnostics.push({ line: game.line || 1, col: 1, len: 1, severity: "error", code: "GAME_RANGE",
        message: `Game ${game.number} is outside this best-of-${bestOf} series.`, source: "Draft rules", fixes: [] });
      continue;
    }
    if (game.number <= playedThrough) {
      const edit = playedEdit(facts, own, game);
      if (edit) diagnostics.push(edit);
      continue;
    }
    const seenRoles = new Set();
    const sameGame = new Set();
    const uniquePicks = new Set();
    for (const pick of game.picks) {
      if (seenRoles.has(pick.role)) {
        pushDiagnostic(diagnostics, pick, "error", "DUPLICATE_ROLE", `${pick.role} has more than one pick in game ${game.number}.`,
          "Draft rules");
      }
      seenRoles.add(pick.role);
      const champion = canonicalChampion(facts, pick.champion);
      const key = championKey(champion);
      if (key && uniquePicks.has(key)) pushDiagnostic(diagnostics, pick, "error", "DUPLICATE_PICK",
        `${champion} is picked more than once in game ${game.number}.`, "Draft rules");
      if (key) {
        uniquePicks.add(key);
        sameGame.add(champion);
      }
    }
    const previous = allPriorPicks(facts, plan, game.number, playedThrough, ownId);
    const burned = blockedPrior(previous, ownId, rule);
    const history = new Map([...repeatedBans(facts, opponentId, game.number, playedThrough)]
      .filter(([champion]) => !burned.has(champion)));
    const banned = new Set(history.keys());
    const laterPlan = otherPlannedGames(facts, plan, game.number, playedThrough);
    const occupied = new Set();
    for (const pick of game.picks) {
      const champion = canonicalChampion(facts, pick.champion);
      const key = championKey(champion);
      const fixes = replacementFixes(facts, own, pick.role, new Set([...burned, ...banned]), sameGame, laterPlan);
      if (!key || !championNames(facts).some((name) => championKey(name) === key)) {
        pushDiagnostic(diagnostics, pick, "error", "UNKNOWN_CHAMPION", `${pick.champion} is not a known champion.`, "Champion names",
          unknownFixes(facts, own, pick, championNames(facts), new Set([...burned, ...banned]), sameGame));
        continue;
      }
      pick.champion = champion;
      const offRole = offRoleNote(roleCounts, champion, pick);
      if (offRole) diagnostics.push(offRole);
      const conflict = previous.find((entry) => championKey(entry.champion) === key && isBurned(entry, ownId, rule));
      if (conflict?.origin === "plan") {
        pushDiagnostic(diagnostics, pick, "error", "DUPLICATE_PICK", `${champion} is also in your game ${conflict.game} plan.`,
          "Fearless", fixes);
      } else if (conflict) {
        pushDiagnostic(diagnostics, pick, "error", "FEARLESS",
          `${champion} was already picked by ${conflict.team} in game ${conflict.game} of this series.`, "Fearless", fixes);
      }
      occupied.add(key);
      const bannedIn = history.get(champion);
      if (bannedIn) {
        const k = new Set(bannedIn).size;
        const n = priorFacts(facts, game.number, playedThrough).length;
        const evidence = repeatEvidence(facts, opponentId, champion, bannedIn);
        const diagnostic = { line: pick.line, col: pick.col, len: pick.len, severity: "warning", code: "REPEAT_BAN",
          message: `${opponent ? opponent.name : "The opponent"} banned ${champion} in ${k} of ${n} ${n === 1 ? "game" : "games"}${repeatRateText(rates, repeatRate, k, n)}`,
          source: "Series bans", fixes, evidence };
        diagnostics.push(diagnostic);
      }
      if (!bannedIn && (facts.meta_bans || []).some((entry) => championKey(entry.champion) === key)) {
        pushDiagnostic(diagnostics, pick, "info", "META_BAN", `${champion} is on the meta ban list.`, "Meta ban list");
      }
    }
    diagnostics.push(...banDiagnostics(facts, plan, game, playedThrough));
  }
  diagnostics.push(...runwayDiagnostics(facts, plan, rates));
  diagnostics.push(...pressureDiagnostics(facts, plan, rates));
  return sortDiagnostics(diagnostics);
}

// The real games in the facts (an upcoming series has none).
export function realGames(facts) {
  return Math.max(0, ...(facts.games || []).map((game) => Number(game.number) || 0));
}

// PLAYED_THROUGH (error): "played through 5" on a series with 4 real games. The rest of the check reads it as 4.
function playedThroughDiagnostic(plan, facts) {
  const real = realGames(facts);
  if (!plan.hasPlayedThrough || plan.playedThrough <= real) return null;
  const at = plan.playedThroughAt || { line: 1, raw: "" };
  const match = /played\s+through\s*:?\s*(\d+)/i.exec(at.raw);
  const col = match ? match.index + match[0].length - match[1].length + 1 : 1;
  const where = facts.next ? "an upcoming series has no real games yet"
    : `this series has ${real} real ${real === 1 ? "game" : "games"} in the data`;
  return { line: at.line, col, len: match ? match[1].length : 1, severity: "error", code: "PLAYED_THROUGH",
    message: `Played through ${plan.playedThrough}, but ${where}; games after ${real} are read as planned.`,
    source: "Series", fixes: match ? [{ label: `Use played through ${real}`, replacement: replaceAt(at.raw, col, match[1].length, String(real)) }] : [] };
}

// The plan with its played-through header capped at the real games, as every check reads it.
export function clampPlayed(plan, facts) {
  const real = realGames(facts);
  return plan.hasPlayedThrough && plan.playedThrough > real ? { ...plan, playedThrough: real } : plan;
}

function opponentTeam(facts) {
  const own = planTeam(facts);
  return (facts.teams || []).find((team) => own && team.id !== own.id);
}

function teamLabel(team) {
  return team?.name || "The opponent";
}

// Cloud9 Kia's planned bans in one game: more than five (TOO_MANY_BANS), the same champion twice (DUPLICATE_BAN), an
// unknown name (UNKNOWN_CHAMPION with did-you-mean), a champion the plan also picks in that game (BAN_PICK) and a ban on
// a champion Fearless already took out of the series for the opponent (WASTED_BAN, with better targets as fixes).
function banDiagnostics(facts, plan, game, playedThrough) {
  const out = [];
  const bans = game.bans || [];
  if (!bans.length) return out;
  const opponent = opponentTeam(facts);
  const known = championNames(facts);
  const closed = opponent ? closedFor(facts, plan, game.number, opponent.id) : { burned: new Map(), banned: new Map() };
  const picks = new Set((game.picks || []).map((pick) => championKey(canonicalChampion(facts, pick.champion))));
  const seen = new Set();
  const used = new Set(bans.map((ban) => championKey(ban.champion)));
  const targets = banTargets(facts, plan, game.number, used);
  for (const [index, ban] of bans.entries()) {
    const at = { line: ban.line, col: ban.col, len: ban.len };
    if (index === MAX_BANS) {
      pushDiagnostic(out, at, "error", "TOO_MANY_BANS", `Game ${game.number} lists ${bans.length} bans; a team bans ${MAX_BANS} per game.`, "Draft rules");
    }
    const key = championKey(ban.champion);
    const name = known.find((candidate) => championKey(candidate) === key);
    if (!name) {
      const close = known.map((candidate) => ({ candidate, distance: editDistance(key, championKey(candidate)) }))
        .sort((a, b) => a.distance - b.distance || a.candidate.localeCompare(b.candidate))
        .filter((row) => row.distance <= Math.max(2, Math.floor(key.length * 0.25))).slice(0, 3);
      pushDiagnostic(out, at, "error", "UNKNOWN_CHAMPION", `${ban.champion} is not a known champion${close.length ? `; did you mean ${close[0].candidate}?` : "."}`,
        "Champion names", close.map((row) => ({ label: `Use ${row.candidate}`, replacement: replaceAt(ban.raw, ban.col, ban.len, row.candidate) })));
      continue;
    }
    if (seen.has(key)) {
      pushDiagnostic(out, at, "error", "DUPLICATE_BAN", `${name} is banned twice in game ${game.number}.`, "Draft rules",
        [{ label: `Remove the second ${name}`, replacement: removeBan(ban) }]);
      continue;
    }
    seen.add(key);
    if (picks.has(key)) {
      pushDiagnostic(out, at, "error", "BAN_PICK", `${name} is in your game ${game.number} bans and picks.`, "Draft rules");
      continue;
    }
    const burn = [...closed.burned].find(([champion]) => championKey(champion) === key)?.[1];
    if (burn) {
      const who = burn.origin === "plan" ? `your game ${burn.game} plan picks it`
        : `${burnTeam(facts, name, burn.game)} picked it in game ${burn.game}`;
      pushDiagnostic(out, at, "warning", "WASTED_BAN",
        `${name} is already out of this series for ${teamLabel(opponent)}: ${who}, and Fearless keeps it out. This ban takes nothing away.`,
        "Fearless", targets.slice(0, 3).map((target) => ({ label: `Ban ${target.champion} instead (${target.why})`,
          replacement: replaceAt(ban.raw, ban.col, ban.len, target.champion) })));
    }
  }
  return out;
}

function burnTeam(facts, champion, number) {
  const game = (facts.games || []).find((row) => row.number === number);
  const team = (game?.teams || []).find((row) => (row.picks || []).some((pick) => championKey(pick.champion) === championKey(champion)));
  return team?.name || "a team";
}

function removeBan(ban) {
  const before = ban.raw.slice(0, ban.col - 1).replace(/,\s*$/, "");
  const after = ban.raw.slice(ban.col - 1 + ban.len);
  return `${before}${after}`.replace(/:\s*,\s*/, ": ").replace(/\s+$/, "");
}

// Ban targets for a game: the opponent's players' open pool champions, pressure bans (last champion left) first,
// then by games; never one already in the game's bans.
function banTargets(facts, plan, gameNumber, exclude = new Set()) {
  const opponent = opponentTeam(facts);
  if (!opponent) return [];
  const rows = teamRunway(facts, plan, opponent, gameNumber);
  const out = [];
  for (const row of rows) {
    for (const entry of row.open) {
      if (exclude.has(championKey(entry.champion))) continue;
      out.push({ champion: entry.champion, last: row.left === 1, games: entry.games,
        why: `${teamLabel(opponent)}'s ${row.role} ${row.player}, ${poolLabel(entry)}${row.left === 1 ? ", last pool champion" : ""}` });
    }
  }
  const unique = new Map();
  for (const row of out.sort((a, b) => Number(b.last) - Number(a.last) || b.games - a.games || a.champion.localeCompare(b.champion))) {
    if (!unique.has(championKey(row.champion))) unique.set(championKey(row.champion), row);
  }
  return [...unique.values()];
}

// One team's players in one game if the plan holds: pool (2+ stage games), what Fearless and the other team's repeat
// bans closed, and what is left. For the opponent, burns count both teams' real picks and Cloud9's planned picks.
function teamRunway(facts, plan, team, gameNumber) {
  const closed = closedFor(facts, plan, gameNumber, team.id);
  return (team.players || []).filter((player) => ROLE_ORDER.includes(player.role))
    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role))
    .map((player) => {
      const pool = poolOf(player);
      const open = pool.filter((entry) => !isClosed(closed, entry.champion));
      return { player: String(player.name || "").trim(), role: player.role, left: open.length, open, pool, closed };
    });
}

// What a PRESSURE_BAN quotes, all from numbers.json: the runway's measured off-pool rate (lint.runway, as POOL_RUNWAY
// quotes it) and, from lint.pressure, how often a player with one pool champion left picked it when it was open; each
// only once its sample reaches the minimum the backtest sets.
export function pressureRateText(rates) {
  const open = rates?.pressure?.one_left?.picked_it_when_open;
  const minimum = Number(rates?.pressure?.min_claim);
  const picked = open && Number.isFinite(minimum) && open.n >= minimum && Number.isFinite(open.rate)
    ? ` With one pool champion left and it open, players picked it ${Math.round(open.rate)}% of the time, n=${count(open.n)}.` : "";
  return `${runwayRateText(rates)}${picked}`;
}

// PRESSURE_BAN (info): an opponent player down to 1 or 0 pool champions in a planned game, counting what both teams
// already played in this series, the plan's own picks and Cloud9's repeat bans. With one left, the fix adds that
// champion to the game's bans line. Skipped when the plan already bans or picks it in that game.
function pressureDiagnostics(facts, plan, rates) {
  const opponent = opponentTeam(facts);
  if (!opponent) return [];
  const out = [];
  const playedThrough = playedThroughOf(plan);
  const bestOf = seriesBestOf(facts);
  for (const game of (plan.games || []).filter((row) => !row.outOfRange && row.number > playedThrough && row.number <= bestOf)) {
    const taken = new Set([...(game.bans || []), ...(game.picks || [])].map((row) => championKey(canonicalChampion(facts, row.champion))));
    for (const row of teamRunway(facts, plan, opponent, game.number)) {
      if (row.left > 1 || !row.pool.length) continue;
      const noun = ROLE_NOUNS[row.role] || "player";
      const gone = runwayReason(row);
      if (row.left === 1) {
        const last = row.open[0];
        if (taken.has(championKey(last.champion))) continue;
        const anchor = game.bansLine || { line: game.line, raw: game.raw || `game ${game.number}` };
        const bans = (game.bans || []).length;
        const replacement = game.bansLine
          ? `${game.bansLine.raw.replace(/\s+$/, "")}${bans ? "," : ""} ${last.champion}` : `${anchor.raw}\nbans: ${last.champion}`;
        out.push({ line: anchor.line, col: 1, len: Math.max(1, anchor.raw.trimEnd().length), severity: "info", code: "PRESSURE_BAN",
          message: `Ban ${last.champion} in game ${game.number}: ${teamLabel(opponent)}'s ${noun} ${row.player} has 1 pool champion left for game ${game.number}, ${last.champion} (${poolLabel(last)}).${gone}${pressureRateText(rates)}`,
          source: "Opponent pools", fixes: bans >= MAX_BANS ? [] : [{ label: `Add ${last.champion} to game ${game.number} bans`, replacement }],
          game: game.number, champion: last.champion, player: row.player, role: row.role });
      } else {
        out.push({ line: game.line, col: 1, len: Math.max(1, (game.raw || "").trimEnd().length), severity: "info", code: "PRESSURE_BAN",
          message: `${teamLabel(opponent)}'s ${noun} ${row.player} has no pool champion left for game ${game.number}: any pick is off-pool.${gone}`,
          source: "Opponent pools", fixes: [], game: game.number, champion: null, player: row.player, role: row.role });
      }
    }
  }
  return out;
}

function runwayReason(row) {
  const banned = row.pool.filter((entry) => [...row.closed.banned.keys()].some((name) => championKey(name) === championKey(entry.champion)))
    .map((entry) => entry.champion);
  const used = row.pool.filter((entry) => !banned.includes(entry.champion) && isClosed(row.closed, entry.champion))
    .map((entry) => ({ champion: entry.champion, game: [...row.closed.burned].find(([name]) => championKey(name) === championKey(entry.champion))[1].game }));
  const parts = [];
  if (used.length) parts.push(`${used.map((entry) => entry.champion).join(", ")} ${used.length === 1 ? "is" : "are"} used in ${gameSpan(used.map((entry) => entry.game))}`);
  if (banned.length) parts.push(`${banned.join(", ")} ${banned.length === 1 ? "is" : "are"} repeat-banned by Cloud9 Kia`);
  return parts.length ? ` ${parts.join("; ")}.` : "";
}

// Pressure bans for the board: per planned game, the opponent players down to 1 or 0 pool champions.
export function pressureBans(baseFacts, planOrText) {
  const plan = clampPlayed(typeof planOrText === "string" ? parsePlan(planOrText) : planOrText, baseFacts);
  const facts = applyPoolLines(baseFacts, plan).facts;
  const out = new Map();
  for (const diagnostic of pressureDiagnostics(facts, plan, null)) {
    const rows = out.get(diagnostic.game) || [];
    rows.push(diagnostic);
    out.set(diagnostic.game, rows);
  }
  return out;
}

// The opponent's phase-1 ban habit in game N of its earlier 2026 series (facts.opponent_habit), for the board.
export function opponentHabit(facts, gameNumber) {
  const habit = facts.opponent_habit;
  const row = (habit?.by_game || []).find((entry) => entry.game === Number(gameNumber));
  if (!row || !row.games) return null;
  return { series: habit.series, games: row.games, bans: row.bans };
}

function teamKey(name) {
  return String(name || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// An upcoming series: Cloud9 Kia against one team of next.json (every team with 2026 data), no games played, pools from
// every stage game in the data. Returns {facts} or {error} with a did-you-mean name.
export function nextSeriesFacts(doc, teamName, bestOf = 5) {
  const teams = doc?.teams || [];
  const own = teams.find((team) => team.id === doc.cloud9) || teams.find((team) => team.name === "Cloud9 Kia");
  const others = teams.filter((team) => team.id !== own?.id);
  const key = teamKey(teamName);
  const opponent = others.find((team) => teamKey(team.name) === key || String(team.id) === String(teamName))
    || others.find((team) => key.length >= 3 && teamKey(team.name).startsWith(key));
  if (!own || !opponent) {
    const best = others.map((team) => ({ name: team.name, distance: editDistance(key, teamKey(team.name)) }))
      .sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name))[0]?.name || "";
    return { error: { message: `No 2026 team called ${teamName || "(none)"}${best ? `; did you mean ${best}?` : "."}`, suggestion: best } };
  }
  const strip = ({ habit, ...team }) => team;
  return { facts: { id: NEXT_SERIES, next: true, date: doc.date, league: doc.league, event: `Next series vs ${opponent.name}`,
    best_of: [3, 5].includes(Number(bestOf)) ? Number(bestOf) : 5, score: { cloud9: 0, opponent: 0 }, champions: doc.champions || [],
    teams: [strip(own), strip(opponent)], cloud9: strip(own), fearless: doc.fearless === "own" ? "own" : "both",
    meta_bans: doc.meta_bans || [], pool_years: doc.pool_years || null, champion_roles: doc.champion_roles || {},
    role_meta: doc.role_meta || {}, opponent_habit: opponent.habit || null, games: [] } };
}

// Lint a plan for an upcoming series ("series next vs LYON"): pair Cloud9 Kia with that team from next.json, then run
// the same checks. An unknown team is one PLAN_SERIES error with a did-you-mean fix.
export function lintNext(planOrText, doc, options = {}) {
  const plan = typeof planOrText === "string" ? parsePlan(planOrText, { playedThrough: options.playedThrough ?? null }) : planOrText;
  const wanted = plan.next?.team || options.team || "";
  const resolved = nextSeriesFacts(doc, wanted, plan.next?.bestOf);
  if (resolved.error) {
    const at = plan.next || { line: 1, col: 1, len: 1, raw: "" };
    return sortDiagnostics([...(plan.diagnostics || []), { line: at.line, col: at.col, len: Math.max(1, at.len), severity: "error",
      code: "PLAN_SERIES", message: resolved.error.message, source: "Series",
      fixes: resolved.error.suggestion && plan.next ? [{ label: `Use ${resolved.error.suggestion}`, replacement: replaceAt(at.raw, at.col, at.len, resolved.error.suggestion) }] : [] }]);
  }
  return lint(plan, resolved.facts, options);
}

function count(value) {
  return Number(value).toLocaleString("en-US");
}

// The came-true rate a REPEAT_BAN quotes: its own k-of-n bucket when that bucket has enough warnings, else the overall
// rate, else no rate at all. Every figure comes from numbers.json (lint.by_evidence, lint.methods.repeat_ban).
export function repeatRateText(rates, repeatRate, k, n) {
  const minimum = Number(rates?.by_evidence_min);
  const bucket = (rates?.by_evidence || []).find((row) => row.k === k && row.n === n);
  if (bucket && Number.isFinite(minimum) && bucket.warned >= minimum && Number.isFinite(bucket.precision)) {
    return `; on 2026 data that came true ${Math.round(bucket.precision)}% of the time, n=${count(bucket.warned)}.`;
  }
  const overall = rates?.methods?.repeat_ban;
  const value = Number.isFinite(overall?.precision) ? overall.precision
    : repeatRate !== null && repeatRate !== "" && Number.isFinite(Number(repeatRate)) ? Number(repeatRate) : null;
  if (value === null) return ". Plan for it gone.";
  const warned = Number.isFinite(overall?.warned) ? `, n=${count(overall.warned)}` : "";
  return `; on 2026 data repeat-ban warnings came true ${Math.round(value)}% of the time${warned}.`;
}

// The best simple list: whichever same-size comparison list came true most often (numbers.json lint.methods).
const SIMPLE_LISTS = { meta: "meta ban list", own_last10: "opponent's last 10 games", union: "meta + last-10 union" };

export function bestSimpleList(methods) {
  return Object.keys(SIMPLE_LISTS).filter((key) => Number.isFinite(methods?.[key]?.precision))
    .map((key) => ({ key, label: SIMPLE_LISTS[key], ...methods[key] }))
    .sort((a, b) => b.precision - a.precision)[0] || null;
}

// What a POOL_RUNWAY warning quotes: the measured off-pool rate of 2026 player-games down to 1 or 0 pool champions
// (numbers.json lint.runway), once the backtest has at least min_warnings warnings; nothing otherwise.
export function runwayRateText(rates) {
  const runway = rates?.runway;
  const minimum = Number(runway?.min_warnings);
  if (!runway || !Number.isFinite(minimum) || !(runway.warned >= minimum) || !Number.isFinite(runway.precision)) return "";
  return ` In 2026 games where a player was down to 1 or 0, they played off-pool ${Math.round(runway.precision)}% of the time, n=${count(runway.warned)}.`;
}

// champion key -> {role: games} from facts.champion_roles (stage games before the series, by the player's role).
function championRoleCounts(facts) {
  return new Map(Object.entries(facts.champion_roles || {}).map(([champion, roles]) => [championKey(champion), roles]));
}

// OFF_ROLE (info): the champion has 2+ stage games in the data, but fewer than 2 in this role for any player.
function offRoleNote(roleCounts, champion, pick) {
  const roles = roleCounts.get(championKey(champion));
  if (!roles) return null;
  const total = Object.values(roles).reduce((sum, value) => sum + value, 0);
  const here = roles[pick.role] || 0;
  if (total < MIN_POOL_GAMES || here >= MIN_POOL_GAMES) return null;
  return { line: pick.line, col: pick.col, len: pick.len, severity: "info", code: "OFF_ROLE",
    message: `${champion} has ${here} ${pick.role} ${here === 1 ? "game" : "games"} in the data.`, source: "Role data", fixes: [] };
}

export function sortDiagnostics(diagnostics) {
  return diagnostics.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
    || a.line - b.line || a.col - b.col);
}

function playedEdit(facts, own, game) {
  const real = (facts.games || []).find((row) => row.number === game.number);
  const team = (real?.teams || []).find((row) => row.id === own?.id);
  if (!team || !(team.picks || []).length) return null;
  const actual = new Map();
  for (const [index, pick] of team.picks.entries()) {
    const player = (own?.players || []).find((row) => row.id === pick.player_id);
    const role = ROLE_ORDER.includes(pick.role) ? pick.role
      : ROLE_ORDER.includes(player?.role) ? player.role : ROLE_ORDER[index];
    if (role) actual.set(role, canonicalChampion(facts, pick.champion));
  }
  const planned = new Map((game.picks || []).map((pick) => [pick.role, pick]));
  const changed = [...planned].some(([role, pick]) => championKey(actual.get(role)) !== championKey(pick.champion))
    || [...actual].some(([role, champion]) => !planned.has(role) || championKey(planned.get(role).champion) !== championKey(champion));
  if (!changed) return null;
  const pick = [...planned.values()][0];
  return { line: pick?.line || game.line || 1, col: pick?.col || 1, len: pick?.len || 1, severity: "info",
    code: "PLAYED_EDIT", message: `Game ${game.number} differs from the real draft; played picks are facts.`,
    source: "Played game facts", fixes: [] };
}

export function fixDiagnostic(text, diagnostic, fix) {
  const lines = String(text).split(/\r?\n/);
  if (!lines[diagnostic.line - 1]) return String(text);
  lines[diagnostic.line - 1] = fix.replacement;
  return lines.join("\n");
}

export function summary(diagnostics) {
  return { errors: diagnostics.filter((item) => item.severity === "error").length,
    warnings: diagnostics.filter((item) => item.severity === "warning").length,
    info: diagnostics.filter((item) => item.severity === "info").length };
}

// Each team's pool (champions with 2+ games before the series, or on a pool line) still open in a game; never grows game to game.
export function remainingPools(baseFacts, plan, gameNumber) {
  const facts = applyPoolLines(baseFacts, plan).facts;
  const own = planTeam(facts);
  const scoped = { ...plan, hasPlayedThrough: true, playedThrough: plan.playedThrough || 0 };
  return (facts.teams || []).slice().sort((a, b) => Number(b.id === own?.id) - Number(a.id === own?.id)).map((team) => {
    const closed = closedFor(facts, scoped, gameNumber, team.id);
    const players = (team.players || []).map((player) => {
      const open = poolOf(player).filter((entry) => !isClosed(closed, entry.champion));
      return { role: player.role, player: player.name, remaining: open.length,
        open: open.slice(0, 3).map((entry) => ({ champion: entry.champion, games: entry.games })) };
    }).sort((a, b) => (ROLE_ORDER.indexOf(a.role) < 0 ? ROLE_ORDER.length : ROLE_ORDER.indexOf(a.role))
      - (ROLE_ORDER.indexOf(b.role) < 0 ? ROLE_ORDER.length : ROLE_ORDER.indexOf(b.role)));
    return { team: team.name, players };
  });
}

export const roles = ROLE_ORDER;