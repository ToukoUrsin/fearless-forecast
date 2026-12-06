// Draft Linter engine. Kept free of the DOM so the browser, Node server and IDE plugin share the same checks.

const ROLES = new Set(["top", "jungle", "mid", "bot", "support"]);
const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];
const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };

export function championKey(name) {
  return String(name || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

function championNames(facts) {
  const names = [
    ...(facts.champions || []),
    ...(facts.teams || []).flatMap((team) => (team.players || []).flatMap((player) => (player.pool || []).map((entry) => entry.champion))),
    ...(facts.games || []).flatMap((game) => (game.teams || []).flatMap((team) => [
      ...(team.picks || []).map((pick) => pick.champion), ...(team.bans || []).map((ban) => ban.champion),
    ])),
    ...(facts.games || []).flatMap((game) => (game.actions || []).map((action) => action.champion)),
  ];
  return [...new Map(names.filter(Boolean).map((name) => [championKey(name), name])).values()];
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
      } else active = gameBlock(plan.games, number);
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
  for (const [index, raw] of String(text).split(/\r?\n/).entries()) {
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

function replacementFixes(facts, team, role, blocked, sameGame) {
  if (!team) return [];
  const preferred = (team.players || []).filter((player) => player.role === role);
  const players = preferred.length ? preferred : (team.players || []);
  const fixes = [];
  for (const player of players) {
    const pool = (player.pool || []).slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion));
    for (const entry of pool) {
      const key = championKey(entry.champion);
      if ([...blocked].some((name) => championKey(name) === key) || [...sameGame].some((name) => championKey(name) === key)) continue;
      const owner = team.name === "Cloud9 Kia" ? "Cloud9's" : `${team.name}'s`;
      fixes.push({ label: `Swap to ${entry.champion} (${owner} ${role}, ${entry.games} games)`,
        replacement: `${role}: ${entry.champion}` });
      if (fixes.length === 5) return fixes;
    }
  }
  return fixes;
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
    if (game.outOfRange || game.number > 5 || game.number <= playedThrough) continue;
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
      if (uniquePicks.has(key)) pushDiagnostic(diagnostics, pick, "error", "DUPLICATE_PICK",
        `${champion} is picked more than once in game ${game.number}.`, "Draft rules");
      uniquePicks.add(key);
      sameGame.add(champion);
    }
    const previous = allPriorPicks(facts, plan, game.number, playedThrough, ownId);
    const burned = blockedPrior(previous, ownId, rule);
    const history = new Map([...repeatedBans(facts, opponentId, game.number, playedThrough)]
      .filter(([champion]) => !burned.has(champion)));
    const banned = new Set(history.keys());
    const occupied = new Set();
    for (const pick of game.picks) {
      const champion = canonicalChampion(facts, pick.champion);
      const key = championKey(champion);
      const fixes = replacementFixes(facts, own, pick.role, new Set([...burned, ...banned]), sameGame);
      if (!championNames(facts).some((name) => championKey(name) === key)) {
        pushDiagnostic(diagnostics, pick, "error", "UNKNOWN_CHAMPION", `${pick.champion} is not a known champion.`, "Champion names",
          unknownFixes(facts, own, pick, championNames(facts), new Set([...burned, ...banned]), sameGame));
        continue;
      }
      pick.champion = champion;
      const conflict = previous.find((entry) => championKey(entry.champion) === key && isBurned(entry, ownId, rule));
      if (conflict) {
        pushDiagnostic(diagnostics, pick, "error", "FEARLESS",
          `${champion} was already picked by ${conflict.team} in game ${conflict.game} of this series.`, "Fearless", fixes);
      }
      occupied.add(key);
      const bannedIn = history.get(champion);
      if (bannedIn) {
        const names = gameNames([...new Set(bannedIn)].sort((a, b) => a - b));
        const evidence = repeatEvidence(facts, opponentId, champion, bannedIn);
        const rate = Number.isFinite(Number(repeatRate)) ? ` Repeat bans like this came true ${Math.round(Number(repeatRate))} percent of the time.` : " Plan for it gone.";
        const diagnostic = { line: pick.line, col: pick.col, len: pick.len, severity: "warning", code: "REPEAT_BAN",
          message: `${opponent ? opponent.name : "The opponent"} banned ${champion} in phase 1 of ${names}.${rate}`,
          source: "Series bans", fixes: replacementFixes(facts, own, pick.role, new Set([...burned, ...banned]), sameGame), evidence };
        diagnostics.push(diagnostic);
      }
      if (!bannedIn && (facts.meta_bans || []).some((entry) => championKey(entry.champion) === key)) {
        pushDiagnostic(diagnostics, pick, "info", "META_BAN", `${champion} is on the meta ban list.`, "Meta ban list");
      }
    }
  }
  return diagnostics.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
    || a.line - b.line || a.col - b.col);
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
  return (facts.teams || []).slice().sort((a, b) => Number(b.id === own?.id) - Number(a.id === own?.id)).map((team) => {
    const burned = blockedPrior(previous, team.id, rule);
    const opponentId = (facts.teams || []).find((candidate) => candidate.id !== team.id)?.id;
    const repeated = repeatedBans(facts, opponentId, gameNumber, plan.playedThrough || 0);
    const closed = new Set([...burned, ...repeated.keys()]);
    const players = (team.players || []).map((player) => {
      const open = (player.pool || []).filter((entry) => ![...closed].some((name) => championKey(name) === championKey(entry.champion)))
        .slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion));
      return { role: player.role, player: player.name, remaining: open.length,
        open: open.slice(0, 3).map((entry) => ({ champion: entry.champion, games: entry.games })) };
    }).sort((a, b) => (ROLE_ORDER.indexOf(a.role) < 0 ? ROLE_ORDER.length : ROLE_ORDER.indexOf(a.role))
      - (ROLE_ORDER.indexOf(b.role) < 0 ? ROLE_ORDER.length : ROLE_ORDER.indexOf(b.role)));
    return { team: team.name, players };
  });
}

export const roles = ROLE_ORDER;