// Draft Linter engine. Kept free of the DOM so the browser, Node server and IDE plugin share the same checks.

const ROLES = new Set(["top", "jungle", "mid", "bot", "support"]);
const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];

function parseError(line, col, len, message) {
  return { line, col, len: Math.max(1, len), severity: "error", code: "PLAN_SYNTAX", message,
    source: "Draft format", fixes: [] };
}

function commentParts(text) {
  const at = text.indexOf("#");
  return at < 0 ? [text, ""] : [text.slice(0, at), text.slice(at + 1)];
}

function gameBlock(games, number) {
  let game = games.find((item) => item.number === number);
  if (!game) {
    game = { number, picks: [] };
    games.push(game);
  }
  return game;
}

// series <id>, optional "# played through N", game N, then role: Champion lines. Source positions are 1-based.
export function parsePlan(text) {
  const plan = { seriesId: "", playedThrough: 0, games: [], diagnostics: [] };
  let active = null;
  let sawSeries = false;
  const gameNumbers = new Set();
  for (const [index, raw] of String(text).split(/\r?\n/).entries()) {
    const line = index + 1;
    const [body, comment] = commentParts(raw);
    const played = comment.trim().match(/^played through\s*:?\s*(\d+)$/i);
    if (played) {
      const number = Number(played[1]);
      if (number < 0 || number > 5) plan.diagnostics.push(parseError(line, raw.indexOf("#") + 1, comment.length,
        "Played-through game must be between 0 and 5."));
      else plan.playedThrough = number;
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
    const game = value.match(/^game\s+([1-5])\s*:?\s*$/i);
    if (game) {
      const number = Number(game[1]);
      if (gameNumbers.has(number)) plan.diagnostics.push(parseError(line, raw.indexOf(value) + 1, value.length,
        `Game ${number} is listed more than once.`));
      gameNumbers.add(number);
      active = gameBlock(plan.games, number);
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
  return plan;
}

function planTeam(facts) {
  const listed = facts.cloud9;
  return (facts.teams || []).find((team) => listed && team.id === listed.id)
    || listed || (facts.teams || []).find((team) => team.name === "Cloud9 Kia") || (facts.teams || [])[0];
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
    if (game.number >= gameNumber) continue;
    for (const pick of game.picks) picks.push({ ...pick, team_id: teamId, team: planTeam(facts)?.name || "Cloud9 Kia",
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
      const rows = byChampion.get(ban.champion) || [];
      rows.push(game.number);
      byChampion.set(ban.champion, rows);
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

function blockedPrior(picks, teamId, rule) {
  return new Set(picks.filter((pick) => isBurned(pick, teamId, rule)).map((pick) => pick.champion));
}

function replacementFixes(facts, team, role, blocked, sameGame) {
  if (!team) return [];
  const preferred = (team.players || []).filter((player) => player.role === role);
  const players = preferred.length ? preferred : (team.players || []);
  const fixes = [];
  for (const player of players) {
    const pool = (player.pool || []).slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion));
    for (const entry of pool) {
      if (blocked.has(entry.champion) || sameGame.has(entry.champion)) continue;
      const owner = team.name === "Cloud9 Kia" ? "Cloud9's" : `${team.name}'s`;
      fixes.push({ label: `Swap to ${entry.champion} (${owner} ${role}, ${entry.games} games)`,
        replacement: `${role}: ${entry.champion}` });
      if (fixes.length === 5) return fixes;
    }
  }
  return fixes;
}

function pushDiagnostic(out, pick, severity, code, message, source, fixes = []) {
  out.push({ line: pick.line, col: pick.col, len: pick.len, severity, code, message, source, fixes });
}

// Check parsed picks against the exported facts; playedThrough prevents a later real game from leaking into this plan.
export function lint(planOrText, facts) {
  const plan = typeof planOrText === "string" ? parsePlan(planOrText) : planOrText;
  const diagnostics = [...(plan.diagnostics || [])];
  if (plan.seriesId && String(plan.seriesId) !== String(facts.id)) {
    diagnostics.push({ line: 1, col: 1, len: plan.seriesId.length, severity: "error", code: "PLAN_SERIES",
      message: `Plan series ${plan.seriesId} does not match ${facts.id}.`, source: "Series", fixes: [] });
  }
  const own = planTeam(facts);
  const opponent = (facts.teams || []).find((team) => own && team.id !== own.id);
  const ownId = own && own.id;
  const opponentId = opponent && opponent.id;
  const playedThrough = Math.min(5, Math.max(0, plan.playedThrough || facts.played_through || 0));
  const rule = facts.fearless === "own" ? "own" : "both";
  for (const game of plan.games || []) {
    const seenRoles = new Set();
    const sameGame = new Set();
    for (const pick of game.picks) {
      if (seenRoles.has(pick.role)) {
        pushDiagnostic(diagnostics, pick, "error", "DUPLICATE_ROLE", `${pick.role} has more than one pick in game ${game.number}.`,
          "Draft rules");
      }
      seenRoles.add(pick.role);
      if (sameGame.has(pick.champion)) {
        pushDiagnostic(diagnostics, pick, "error", "DUPLICATE_PICK", `${pick.champion} is picked more than once in game ${game.number}.`,
          "Draft rules");
      }
      sameGame.add(pick.champion);
    }
    const previous = allPriorPicks(facts, plan, game.number, playedThrough, ownId);
    const burned = blockedPrior(previous, ownId, rule);
    const history = new Map([...repeatedBans(facts, opponentId, game.number, playedThrough)]
      .filter(([champion]) => !burned.has(champion)));
    const banned = new Set(history.keys());
    const occupied = new Set();
    for (const pick of game.picks) {
      const conflict = previous.find((entry) => entry.champion === pick.champion && isBurned(entry, ownId, rule));
      const fixes = replacementFixes(facts, own, pick.role, new Set([...burned, ...banned]), sameGame);
      if (conflict) {
        pushDiagnostic(diagnostics, pick, "error", "FEARLESS",
          `${pick.champion} was already picked by ${conflict.team} in game ${conflict.game} of this series.`, "Fearless", fixes);
      } else if (occupied.has(pick.champion)) {
        pushDiagnostic(diagnostics, pick, "error", "DUPLICATE_PICK", `${pick.champion} is picked more than once in game ${game.number}.`,
          "Draft rules");
      }
      occupied.add(pick.champion);
      const bannedIn = history.get(pick.champion);
      if (bannedIn) {
        const names = gameNames([...new Set(bannedIn)].sort((a, b) => a - b));
        pushDiagnostic(diagnostics, pick, "warning", "REPEAT_BAN",
          `${opponent ? opponent.name : "The opponent"} banned ${pick.champion} in phase 1 of ${names}. Plan for it gone.`,
          "Series bans", replacementFixes(facts, own, pick.role, new Set([...burned, ...banned]), sameGame));
      }
      if (game.number > playedThrough && !bannedIn
        && (facts.meta_bans || []).some((entry) => entry.champion === pick.champion)) {
        pushDiagnostic(diagnostics, pick, "info", "META_BAN", `${pick.champion} is on the meta ban list.`, "Meta ban list");
      }
    }
  }
  return diagnostics.sort((a, b) => a.line - b.line || a.col - b.col ||
    ["error", "warning", "info"].indexOf(a.severity) - ["error", "warning", "info"].indexOf(b.severity));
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

export function remainingPools(facts, plan, gameNumber) {
  const own = planTeam(facts);
  const rule = facts.fearless === "own" ? "own" : "both";
  const previous = allPriorPicks(facts, plan, gameNumber, plan.playedThrough || 0, own && own.id);
  return (facts.teams || []).map((team) => {
    const burned = blockedPrior(previous, team.id, rule);
    const opponentId = (facts.teams || []).find((candidate) => candidate.id !== team.id)?.id;
    const repeated = repeatedBans(facts, opponentId, gameNumber, plan.playedThrough || 0);
    const closed = new Set([...burned, ...repeated.keys()]);
    const players = (team.players || []).map((player) => {
      const open = (player.pool || []).filter((entry) => !closed.has(entry.champion))
        .slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion));
      return { role: player.role, player: player.name, remaining: open.length,
        open: open.slice(0, 3).map((entry) => ({ champion: entry.champion, games: entry.games })) };
    }).sort((a, b) => (ROLE_ORDER.indexOf(a.role) < 0 ? ROLE_ORDER.length : ROLE_ORDER.indexOf(a.role))
      - (ROLE_ORDER.indexOf(b.role) < 0 ? ROLE_ORDER.length : ROLE_ORDER.indexOf(b.role)));
    return { team: team.name, players };
  });
}

export const roles = ROLE_ORDER;