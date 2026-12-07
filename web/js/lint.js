// Draft Linter engine. Kept free of the DOM so the browser, Node server and IDE plugin share the same checks.

import { CHAMPIONS } from "./champions.js";

const ROLES = new Set(["top", "jungle", "mid", "bot", "support"]);
const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];
const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };
const MAX_PLAN_LINES = 200;
const MAX_PLAN_BYTES = 20 * 1024;
const MIN_POOL_GAMES = 2;
const ROLE_NOUNS = { top: "top laner", jungle: "jungler", mid: "mid laner", bot: "bot laner", support: "support" };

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

function gameBlock(games, number, line) {
  let game = games.find((item) => item.number === number);
  if (!game) {
    game = { number, line, picks: [] };
    games.push(game);
  }
  return game;
}

// series <id>, optional "# played through N", game N, then role: Champion lines. Source positions are 1-based.
export function parsePlan(text) {
  const source = String(text);
  const plan = { seriesId: "", playedThrough: 0, hasPlayedThrough: false, games: [], diagnostics: [] };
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
    if (played) {
      const number = Number(played[1]);
      if (number < 0 || number > 5) plan.diagnostics.push(parseError(line, raw.indexOf("#") + 1, comment.length,
        "Played-through game must be between 0 and 5."));
      else {
        plan.playedThrough = number;
        plan.hasPlayedThrough = true;
      }
    }
    const value = body.trim();
    if (!value) continue;
    const series = value.match(/^series\s*:?\s*([^\s]+)\s*$/i);
    if (series) {
      if (sawSeries) plan.diagnostics.push(parseError(line, raw.indexOf(value) + 1, value.length,
        "Use one series header."));
      else {
        plan.seriesId = series[1];
        sawSeries = true;
      }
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
      } else active = gameBlock(plan.games, number, line);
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
  plan.games.sort((a, b) => a.number - b.number);
  const playedLines = new Set();
  let gameNumber = 0;
  for (const [index, raw] of source.split(/\r?\n/).entries()) {
    const header = raw.match(/^\s*game\s+(\d+)\b/i);
    if (header) gameNumber = Number(header[1]);
    if (gameNumber > 0 && gameNumber <= plan.playedThrough) playedLines.add(index + 1);
  }
  plan.diagnostics = plan.diagnostics.filter((diagnostic) => !playedLines.has(diagnostic.line));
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

// Swaps from the role player's pool, most games first. laterPlan: champion key -> another planned game that already
// uses it; those are marked and ranked last so a swap never quietly breaks the coach's own later plan.
function replacementFixes(facts, team, role, blocked, sameGame, laterPlan = new Map()) {
  if (!team) return [];
  const preferred = (team.players || []).filter((player) => player.role === role);
  const players = preferred.length ? preferred : (team.players || []);
  const unavailable = new Set([...blocked, ...sameGame].map(championKey));
  const owner = team.name === "Cloud9 Kia" ? "Cloud9's" : `${team.name}'s`;
  const open = [];
  const planned = [];
  for (const player of players) {
    const pool = (player.pool || []).slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion));
    for (const entry of pool) {
      const key = championKey(entry.champion);
      if (unavailable.has(key)) continue;
      unavailable.add(key);
      const games = `${entry.games} ${entry.games === 1 ? "game" : "games"}`;
      const later = laterPlan.get(key);
      const fix = { label: `Swap to ${entry.champion} (${owner} ${role}, ${games}${later ? `; also in your game ${later} plan` : ""})`,
        replacement: `${role}: ${entry.champion}` };
      (later ? planned : open).push(fix);
    }
  }
  return [...open, ...planned].slice(0, 5);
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
  return (player.pool || []).filter((entry) => entry.games >= MIN_POOL_GAMES)
    .slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion));
}

function isClosed(closed, champion) {
  const key = championKey(champion);
  return [...closed.burned.keys(), ...closed.banned.keys()].some((name) => championKey(name) === key);
}

// Each Cloud9 player's champions still open in every game left to play, if the plan holds.
export function poolRunway(facts, plan) {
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
  const left = row.open.map((entry) => `${entry.champion} (${entry.games} ${entry.games === 1 ? "game" : "games"})`).join(", ");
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

function runwayDiagnostics(facts, plan) {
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
      pushDiagnostic(out, anchor.pick, "warning", "POOL_RUNWAY", runwayMessage(row, game), "Pool runway", fixes);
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
export function lint(planOrText, facts, { repeatRate = null } = {}) {
  const plan = typeof planOrText === "string" ? parsePlan(planOrText) : planOrText;
  const diagnostics = [...(plan.diagnostics || [])];
  if (diagnostics.some((diagnostic) => diagnostic.code === "PLAN_SIZE")) return diagnostics;
  if (plan.seriesId && String(plan.seriesId) !== String(facts.id)) {
    diagnostics.push({ line: 1, col: 1, len: plan.seriesId.length, severity: "error", code: "PLAN_SERIES",
      message: `Plan series ${plan.seriesId} does not match ${facts.id}.`, source: "Series", fixes: [] });
  }
  if (!plan.hasPlayedThrough) diagnostics.push({ line: 1, col: 1, len: 1, severity: "info", code: "PLAN_SERIES",
    message: "No played-through header; all games are treated as unplayed.", source: "Series", fixes: [] });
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
        const names = gameNames([...new Set(bannedIn)].sort((a, b) => a - b));
        const evidence = repeatEvidence(facts, opponentId, champion, bannedIn);
        const rate = repeatRate !== null && repeatRate !== "" && Number.isFinite(Number(repeatRate)) ? ` Repeat bans like this came true ${Math.round(Number(repeatRate))} percent of the time.` : " Plan for it gone.";
        const diagnostic = { line: pick.line, col: pick.col, len: pick.len, severity: "warning", code: "REPEAT_BAN",
          message: `${opponent ? opponent.name : "The opponent"} banned ${champion} in phase 1 of ${names}.${rate}`,
          source: "Series bans", fixes, evidence };
        diagnostics.push(diagnostic);
      }
      if (!bannedIn && (facts.meta_bans || []).some((entry) => championKey(entry.champion) === key)) {
        pushDiagnostic(diagnostics, pick, "info", "META_BAN", `${champion} is on the meta ban list.`, "Meta ban list");
      }
    }
  }
  diagnostics.push(...runwayDiagnostics(facts, plan));
  return sortDiagnostics(diagnostics);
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

// Each team's pool (champions with 2+ games before the series) still open in a game; never grows game to game.
export function remainingPools(facts, plan, gameNumber) {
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