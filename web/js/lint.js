// Draft Linter engine. Kept free of the DOM so the browser, Node server and IDE plugin share the same checks.

import { CHAMPIONS } from "./champions.js";

const ROLES = new Set(["top", "jungle", "mid", "bot", "support"]);
// The short names coaches write for roles.
const ROLE_ALIASES = { jg: "jungle", jng: "jungle", jgl: "jungle", jungler: "jungle", middle: "mid", adc: "bot", ad: "bot", bottom: "bot",
  marksman: "bot", sup: "support", supp: "support", supt: "support" };
// Team tags as written on broadcasts and ban sheets, matched before prefixes and spelling.
const TEAM_TAGS = { c9: "Cloud9 Kia", fly: "FlyQuest", fq: "FlyQuest", tl: "Team Liquid Alienware", liquid: "Team Liquid Alienware",
  sr: "Shopify Rebellion", sen: "Sentinels", dig: "Dignitas", dsg: "Disguised", fnc: "Fnatic", g2: "G2 Esports", gx: "GIANTX",
  kc: "Karmine Corp", kcb: "Karmine Corp Blue", lr: "Los Ratones", mkoi: "Movistar KOI", koi: "Movistar KOI", navi: "Natus Vincere",
  sk: "SK Gaming", th: "Team Heretics", vit: "Team Vitality", vitality: "Team Vitality", heretics: "Team Heretics", shft: "Shifters" };
const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];
const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };
const MAX_PLAN_LINES = 200;
const MAX_PLAN_BYTES = 20 * 1024;
const MIN_POOL_GAMES = 2;
const META_ROLE_MIN = 3;
const ROLE_NOUNS = { top: "top laner", jungle: "jungler", mid: "mid laner", bot: "bot laner", support: "support" };
const MAX_BANS = 5;
const NEXT_SERIES = "next";
const MISSING_HEADER = "Add a series <id> header.";

export function championKey(name) {
  return String(name || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");
}

// Short names coaches type, by championKey: each is read as that champion ("Nunu" is Nunu & Willump).
export const CHAMPION_ALIASES = {
  nunu: "Nunu & Willump", monkeyking: "Wukong", wu: "Wukong", jarvan: "Jarvan IV", j4: "Jarvan IV", jarvan4: "Jarvan IV",
  lee: "Lee Sin", mf: "Miss Fortune", tf: "Twisted Fate", asol: "Aurelion Sol", aurelion: "Aurelion Sol", kog: "Kog'Maw",
  cho: "Cho'Gath", kha: "Kha'Zix", renata: "Renata Glasc", mundo: "Dr. Mundo", drmundo: "Dr. Mundo", tahm: "Tahm Kench",
  tk: "Tahm Kench", xin: "Xin Zhao", yi: "Master Yi", gp: "Gangplank", ww: "Warwick", naut: "Nautilus", ez: "Ezreal",
  cass: "Cassiopeia", heimer: "Heimerdinger", fiddle: "Fiddlesticks", morde: "Mordekaiser", voli: "Volibear",
  trynd: "Tryndamere", kass: "Kassadin", kat: "Katarina", lb: "LeBlanc", ori: "Orianna", sej: "Sejuani", liss: "Lissandra",
  blitz: "Blitzcrank", sera: "Seraphine", noc: "Nocturne",
};

const NAME_INDEX = new WeakMap();

// Every champion name the facts and the full list know, deduplicated by key, with a key -> name map. Built once per
// facts object: a lint resolves names hundreds of times.
function nameIndex(facts) {
  let index = NAME_INDEX.get(facts);
  if (index) return index;
  const names = [
    ...(facts.champions || []),
    ...CHAMPIONS,
    ...(facts.teams || []).flatMap((team) => (team.players || []).flatMap((player) => (player.pool || []).map((entry) => entry.champion))),
    ...(facts.games || []).flatMap((game) => (game.teams || []).flatMap((team) => [
      ...(team.picks || []).map((pick) => pick.champion), ...(team.bans || []).map((ban) => ban.champion),
    ])),
    ...(facts.games || []).flatMap((game) => (game.actions || []).map((action) => action.champion)),
  ];
  const byKey = new Map(names.filter((name) => championKey(name)).map((name) => [championKey(name), name]));
  index = { names: [...byKey.values()], byKey };
  NAME_INDEX.set(facts, index);
  return index;
}

export function championNames(facts) {
  return nameIndex(facts).names;
}

// The champion a typed name means (case, spaces, punctuation and common short names ignored), or null.
export function resolveChampion(facts, name) {
  const key = championKey(name);
  if (!key) return null;
  const { byKey } = nameIndex(facts);
  if (byKey.has(key)) return byKey.get(key);
  const alias = CHAMPION_ALIASES[key];
  return alias ? byKey.get(championKey(alias)) || alias : null;
}

export function canonicalChampion(facts, name) {
  return resolveChampion(facts, name) || String(name || "").trim();
}

// Did-you-mean for a name that matches no champion: fewest edits first, a shared prefix counting as one edit fewer
// ("Vii" is Vi, not Vex) and a shared first letter a quarter edit fewer, then the closest length. Within max(2, a third of the name) edits, or a prefix of 3+ letters.
export function suggestChampions(facts, name, limit = 3) {
  const key = championKey(name);
  if (!key) return [];
  const cap = Math.max(2, Math.floor(key.length / 3));
  return championNames(facts).map((candidate) => {
    const other = championKey(candidate);
    const distance = editDistance(key, other);
    const prefix = (key.length >= 3 && other.startsWith(key)) || (other.length >= 2 && key.startsWith(other));
    const extending = key.length >= 3 && other.startsWith(key);
    const initial = other[0] === key[0] ? 0.25 : 0;
    return { candidate, distance, score: (extending ? 0.5 : distance - (prefix ? 1 : 0)) - initial, gap: Math.abs(other.length - key.length),
      extends: extending };
  }).filter((row) => row.distance <= cap || row.extends)
    .sort((a, b) => a.score - b.score || a.gap - b.gap || a.candidate.localeCompare(b.candidate))
    .slice(0, limit).map((row) => row.candidate);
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
    game = { number, line, raw, picks: [], bans: [], teamLines: [], marked: false };
    games.push(game);
  }
  return game;
}

function setPlayedThrough(plan, number, line, col, len, raw) {
  // Written, even out of range: the plan has a played-through line, so NO_SERIES_STATE ("no played through line") is wrong.
  plan.playedThroughGiven = true;
  if (number < 0 || number > 5) plan.diagnostics.push(parseError(line, col, len, "Played-through game must be between 0 and 5."));
  else {
    plan.playedThrough = number;
    plan.hasPlayedThrough = true;
    plan.playedThroughAt = { line, raw };
  }
}

// A comma list of champions starting at index listAt of the raw line: each name with its column and ban phase. The
// first three are phase 1 and the rest phase 2, the order of a real draft; "phase 2:" before a name starts phase 2
// early, and "none" (or "-") holds the place of a ban a team skipped.
function listItems(raw, line, listAt, list) {
  const items = [];
  let at = listAt;
  let slot = 0;
  let phase = 0;
  for (const part of list.split(",")) {
    const offset = raw.indexOf(part, at);
    let name = part.trim();
    const marker = name.match(/^phase\s*([12])\s*:\s*/i);
    if (marker) {
      phase = Number(marker[1]);
      name = name.slice(marker[0].length).trim();
    }
    if (name) {
      slot += 1;
      if (!/^(none|-)$/i.test(name)) {
        items.push({ champion: name, line, col: raw.indexOf(name, offset) + 1, len: name.length, raw,
          phase: phase || (slot <= 3 ? 1 : 2) });
      }
    }
    at = offset + part.length + 1;
  }
  return items;
}

// "bans: Vi, Nocturne" (or "ban:"): Cloud9 Kia's bans for the game, each with its 1-based column in the raw line.
function banLine(raw, line, list) {
  return listItems(raw, line, raw.indexOf(":") + 1, list);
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
  const plan = { seriesId: "", playedThrough: 0, hasPlayedThrough: false, games: [], pools: [], diagnostics: [],
    firstLine: source.split(/\r?\n/)[0] };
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
        // "series next vs LYON played through 1": the games recorded so far, not part of the team name.
        let rest = next[1] || "";
        const through = rest.match(/(?:^|\s+)played\s+through\s*:?\s*(\d+)\s*$/i);
        if (through) {
          setPlayedThrough(plan, Number(through[1]), line, raw.indexOf(value) + 1, value.length, raw);
          rest = rest.slice(0, through.index);
        }
        const format = rest.match(/^(.*?)(?:\s+|^)(?:bo|best\s+of\s+)([35])$/i);
        const team = (format ? format[1] : rest).trim();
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
    const game = value.match(/^game\s+(\d+)(\s+played)?\s*:?\s*$/i);
    if (game) {
      // "game 2 # played" (or "game 2 played"): a game already played, recorded by hand in this block.
      const marked = Boolean(game[2]) || /^\s*played\b(?!\s*through)/i.test(comment);
      const number = Number(game[1]);
      if (gameNumbers.has(number)) plan.diagnostics.push(parseError(line, raw.indexOf(value) + 1, value.length,
        `Game ${number} is listed more than once.`));
      gameNumbers.add(number);
      if (number < 1 || number > 5) {
        plan.diagnostics.push({ line, col: raw.indexOf(value) + 1, len: value.length, severity: "error", code: "GAME_RANGE",
          message: "Game number must be between 1 and 5.", source: "Draft rules", fixes: [] });
        active = { number, picks: [], bans: [], teamLines: [], outOfRange: true };
      } else {
        active = gameBlock(plan.games, number, line, raw);
        active.marked ||= marked;
      }
      continue;
    }
    const bans = body.match(/^\s*bans?\s*:\s*(.*?)\s*$/i);
    if (bans) {
      if (!active) plan.diagnostics.push({ ...parseError(line, raw.search(/\S|$/) + 1, value.length, "Add a game N line before its bans."), orphan: true });
      else if (!active.outOfRange) {
        active.bans.push(...banLine(raw, line, bans[1]));
        active.bansLine ||= { line, raw };
      }
      continue;
    }
    // "LYON bans: Vi, Nocturne" / "LYON picks: Jax, Xin Zhao": a team's bans or picks in a played game.
    const teamLine = body.match(/^\s*(\S.*?)\s+(bans?|picks?)\s*:\s*(.*?)\s*$/i);
    if (teamLine) {
      const kind = /^b/i.test(teamLine[2]) ? "bans" : "picks";
      if (!active) plan.diagnostics.push({ ...parseError(line, raw.search(/\S|$/) + 1, value.length, `Add a game N line before its ${kind}.`), orphan: true });
      else if (!active.outOfRange) {
        const teamCol = raw.indexOf(teamLine[1]) + 1;
        const listAt = raw.indexOf(":", teamCol - 1 + teamLine[1].length) + 1;
        active.teamLines.push({ line, raw, team: teamLine[1], teamCol, kind, items: listItems(raw, line, listAt, teamLine[3]) });
      }
      continue;
    }
    const entry = body.match(/^\s*([a-z][a-z-]*)\s*:\s*(.*?)\s*$/i);
    const entryRole = entry ? (ROLE_ALIASES[entry[1].toLowerCase()] || entry[1].toLowerCase()) : null;
    if (entry && !entry[2] && ROLES.has(entryRole)) {
      plan.diagnostics.push(parseError(line, raw.indexOf(entry[1]) + 1, entry[1].length,
        `No champion after ${entry[1]}:. Write ${entryRole}: Champion, or delete the line.`));
      continue;
    }
    if (!entry || !entry[2]) {
      plan.diagnostics.push(parseError(line, raw.search(/\S|$/) + 1, value.length, "Expected a series header, game N, or role: Champion."));
      continue;
    }
    if (!active) {
      plan.diagnostics.push({ ...parseError(line, raw.indexOf(entry[1]) + 1, entry[1].length,
        "Add a game N line before its picks."), orphan: true });
      continue;
    }
    const role = entryRole;
    if (!ROLES.has(role)) {
      plan.diagnostics.push(parseError(line, raw.indexOf(entry[1]) + 1, entry[1].length,
        `Unknown role ${entry[1]}. Roles: top, jungle, mid, bot, support.`));
      continue;
    }
    if (active.outOfRange) continue;
    const champion = entry[2].trim();
    const col = raw.indexOf(champion, raw.indexOf(":") + 1) + 1;
    active.picks.push({ role, champion, line, col, len: champion.length });
  }
  if (!sawSeries) plan.diagnostics.push(parseError(1, 1, 1, MISSING_HEADER));
  plan.missingHeader = !sawSeries;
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
    if (gameNumber > 0 && gameNumber <= plan.playedThrough && plan.seriesId !== NEXT_SERIES && !/^\s*pool\s/i.test(raw)) playedLines.add(index + 1);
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

// The opponent's bans of one phase (1 by default, the measured REPEAT_BAN rule) used in at least half of this series'
// earlier games: champion -> the games. Phase 2 feeds only the REPEAT_BAN_P2 note, which is not measured.
function repeatedBans(facts, opponentId, gameNumber, playedThrough, phase = 1) {
  const previous = priorFacts(facts, gameNumber, playedThrough);
  const byChampion = new Map();
  for (const game of previous) {
    for (const ban of teamBans(game, opponentId).filter((entry) => entry.phase === phase)) {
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

export function burnedChampions(baseFacts, planOrText, gameNumber) {
  const { facts, plan } = recordedScope(baseFacts, typeof planOrText === "string" ? parsePlan(planOrText) : planOrText);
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
    const mine = player ? `${games} stage ${games === 1 ? "game" : "games"} for ${String(player.name || "").trim()}; ` : "";
    offer(row.champion, 1, row.games, `${mine}${row.games} ${role} games league-wide${meta.year ? ` in ${meta.year}` : ""}`);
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
      const name = resolveChampion(facts, champion.name);
      if (!name) {
        const best = suggestChampions(facts, champion.name, 1)[0] || closestName(champion.name, championNames(facts));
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
export function closedFor(baseFacts, planIn, gameNumber, teamId = planTeam(baseFacts)?.id) {
  const { facts, plan } = recordedScope(baseFacts, planIn);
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
export function poolRunway(baseFacts, planIn) {
  const { facts, plan } = recordedScope(applyPoolLines(baseFacts, planIn).facts, planIn);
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

function plannedIn(facts, plan, gameNumber, role, champion) {
  const game = (plan.games || []).find((row) => row.number === gameNumber && !row.outOfRange);
  return Boolean(game?.picks.some((pick) => pick.role === role && championKey(canonicalChampion(facts, pick.champion)) === championKey(champion)));
}

function runwayDiagnostics(facts, plan, rates = null) {
  const own = planTeam(facts);
  const out = [];
  const warned = new Set();
  const playedThrough = playedThroughOf(plan);
  for (const { game, players } of poolRunway(facts, plan)) {
    for (const row of players) {
      if (row.left > 1 || warned.has(row.player) || !row.pool.length) continue;
      // The last pool champion is planned for this very game: nothing is missing here (a later game, if any, warns at 0).
      if (row.left === 1 && plannedIn(facts, plan, game, row.role, row.open[0].champion)) continue;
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

// Did-you-mean first, by spelling alone ("Vii" is Vi even when Vi is repeat-banned; the label says so), then the role
// player's most-played open champions when nothing is close.
function unknownFixes(facts, team, pick, blocked, sameGame) {
  const unavailable = new Set([...blocked, ...sameGame].map(championKey));
  const close = suggestChampions(facts, pick.champion);
  const suggestions = close.length ? close : (team?.players || []).filter((player) => player.role === pick.role)
    .flatMap((player) => player.pool || []).slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion))
    .map((entry) => entry.champion).filter((champion) => !unavailable.has(championKey(champion)))
    .slice(0, 3);
  return suggestions.map((champion) => ({ label: `Use ${champion}${unavailable.has(championKey(champion)) ? " (not open in this game)" : ""}`,
    replacement: `${pick.role}: ${champion}` }));
}

function repeatEvidence(facts, opponentId, champion, numbers) {
  const wanted = new Set(numbers);
  const evidence = [];
  for (const game of facts.games || []) {
    if (!wanted.has(game.number) || game.recorded) continue;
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
export function lint(planOrText, baseFacts, { repeatRate = null, rates = null, playedThrough: requested = null, likelyBans = null } = {}) {
  const parsed = typeof planOrText === "string" ? parsePlan(planOrText, { playedThrough: requested }) : planOrText;
  const diagnostics = [...(parsed.diagnostics || [])];
  if (diagnostics.some((diagnostic) => diagnostic.code === "PLAN_SIZE")) return diagnostics;
  const { facts: poolFacts, diagnostics: poolDiagnostics } = applyPoolLines(baseFacts, parsed);
  diagnostics.push(...poolDiagnostics);
  // Games recorded by hand become facts games; the plan is read as played through them (and capped at the real games).
  const { facts, plan } = recordedScope(poolFacts, parsed);
  diagnostics.push(...(plan.recordDiagnostics || []));
  if (plan.seriesId && String(plan.seriesId) !== String(facts.id)) {
    const upcoming = plan.seriesId === NEXT_SERIES;
    diagnostics.push({ line: plan.next?.line || 1, col: 1, len: plan.seriesId.length, severity: "error", code: "PLAN_SERIES",
      message: upcoming ? `This plan is for an upcoming series (series next vs ${plan.next?.team || "<team>"}), not series ${facts.id}: lint it as an upcoming series (the board's "Next series vs" select, or series "next" in the API).`
        : `Plan series ${plan.seriesId} does not match ${facts.id}.`, source: "Series", fixes: [] });
  }
  const tooFar = playedThroughDiagnostic(plan, facts);
  if (tooFar) diagnostics.push(tooFar);
  // No series header at all: one error, with a fix that writes the header (not that plus NO_SERIES_STATE, and not one
  // "Add a game N line" error per pick line typed before any game line: the fix writes that game line too).
  const missing = diagnostics.findIndex((diagnostic) => diagnostic.code === "PLAN_SYNTAX" && diagnostic.message === MISSING_HEADER);
  const folded = parsed.missingHeader ? foldMissingHeader(diagnostics, plan, facts) : false;
  if (folded) diagnostics.splice(0, diagnostics.length, ...folded);
  else if (missing >= 0) diagnostics[missing] = headerDiagnostic(plan, facts);
  // No games in the plan (e.g. "hello world"): its PLAN_SYNTAX error is the one diagnostic on line 1. An upcoming
  // series has no real games, so there is no state to miss. A played-through line that is out of range has its own error.
  else if (!parsed.missingHeader && !plan.hasPlayedThrough && !plan.playedThroughGiven && (plan.games || []).length && !facts.next) diagnostics.push({ line: 1, col: 1, len: 1, severity: "warning", code: "NO_SERIES_STATE",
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
  // LIKELY_BAN (task 29): the ban reranker's top 5 for each planned game (web/js/ban-rerank.js), when the caller has it.
  let likely = new Map();
  if (typeof likelyBans === "function") {
    try {
      likely = likelyBans(facts, plan) || new Map();
    } catch {
      likely = new Map();
    }
  }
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
    const phaseTwo = repeatedBans(facts, opponentId, game.number, playedThrough, 2);
    const laterPlan = otherPlannedGames(facts, plan, game.number, playedThrough);
    const occupied = new Set();
    for (const pick of game.picks) {
      const champion = canonicalChampion(facts, pick.champion);
      const key = championKey(champion);
      const fixes = replacementFixes(facts, own, pick.role, new Set([...burned, ...banned]), sameGame, laterPlan);
      if (!key || !resolveChampion(facts, pick.champion)) {
        const close = suggestChampions(facts, pick.champion, 1)[0];
        pushDiagnostic(diagnostics, pick, "error", "UNKNOWN_CHAMPION", `${pick.champion} is not a known champion${close ? `; did you mean ${close}?` : "."}`,
          "Champion names", unknownFixes(facts, own, pick, new Set([...burned, ...banned]), sameGame));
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
      // One diagnostic per champion line: when the reranker has the pick in its top 5, LIKELY_BAN carries the
      // repeat-ban evidence (and any phase-2 repeat) instead of a second REPEAT_BAN line.
      const likelyTop = likely.get(game.number) || [];
      const likelyAt = conflict ? null : likelyTop.find((entry) => championKey(entry.champion) === key);
      if (likelyAt) {
        const repeatGames = bannedIn ? [...new Set(bannedIn)] : [];
        const phaseTwoGames = bannedIn ? [] : [...new Set(phaseTwo.get(champion) || [])];
        const swaps = replacementFixes(facts, own, pick.role,
          new Set([...burned, ...banned, ...likelyTop.map((entry) => entry.champion)]), sameGame, laterPlan);
        // Ranks 1-3 (held out: 43-54% banned) are warnings; ranks 4-5 (20-28%) are notes, unless the opponent already
        // banned the champion in phase 1 of this series, which REPEAT_BAN would warn on anyway.
        const severity = likelyAt.rank <= LIKELY_WARN_RANK || repeatGames.length ? "warning" : "info";
        const diagnostic = { line: pick.line, col: pick.col, len: pick.len, severity, code: "LIKELY_BAN",
          message: likelyBanMessage({ opponent: opponent?.name, champion, game: game.number, rank: likelyAt.rank, rates,
            repeatGames, phaseTwoGames }),
          source: "Ban reranker", fixes: swaps, game: game.number, champion, rank: likelyAt.rank, repeatGames };
        if (repeatGames.length) diagnostic.evidence = repeatEvidence(facts, opponentId, champion, bannedIn);
        diagnostics.push(diagnostic);
      } else if (bannedIn) {
        const k = new Set(bannedIn).size;
        const n = priorFacts(facts, game.number, playedThrough).length;
        const evidence = repeatEvidence(facts, opponentId, champion, bannedIn);
        const diagnostic = { line: pick.line, col: pick.col, len: pick.len, severity: "warning", code: "REPEAT_BAN",
          message: `${opponent ? opponent.name : "The opponent"} banned ${champion} in ${k} of ${n} ${n === 1 ? "game" : "games"}${repeatRateText(rates, repeatRate, k, n)}`,
          source: "Series bans", fixes, evidence };
        diagnostics.push(diagnostic);
      }
      // A phase-2 repeat is not what REPEAT_BAN measures, but a clean plan must not hide it: an info note shown with the
      // warnings (task 28: LYON banned Akali in phase 2 of games 1 and 2).
      const phaseTwoIn = !bannedIn && !conflict && !likelyAt ? phaseTwo.get(champion) : null;
      if (phaseTwoIn) {
        const k = new Set(phaseTwoIn).size;
        pushDiagnostic(diagnostics, pick, "info", "REPEAT_BAN_P2",
          `${opponent ? opponent.name : "The opponent"} banned ${champion} in phase 2 of ${k} ${k === 1 ? "game" : "games"} (${gameNames([...new Set(phaseTwoIn)])}); the repeat-ban rule and its measured rate cover phase-1 bans only.`,
          "Series bans");
      }
      if (!bannedIn && !likelyAt && (facts.meta_bans || []).some((entry) => championKey(entry.champion) === key)) {
        pushDiagnostic(diagnostics, pick, "info", "META_BAN", `${champion} is on the meta ban list.`, "Meta ban list");
      }
    }
    diagnostics.push(...banDiagnostics(facts, plan, game, playedThrough));
  }
  diagnostics.push(...runwayDiagnostics(facts, plan, rates));
  diagnostics.push(...pressureDiagnostics(facts, plan, rates));
  return sortDiagnostics(diagnostics);
}

// The missing-header error with the series named and a fix that writes the header above line 1: played through the
// real games before the plan's first game. game: also write "game N" under the header, for pick lines typed before any
// game line (the game after the played ones).
function headerDiagnostic(plan, facts, game = null) {
  const first = plan.firstLine ?? "";
  const opponent = opponentTeam(facts);
  const numbers = (plan.games || []).filter((row) => !row.outOfRange).map((row) => row.number);
  const given = plan.headerHas ?? plan.hasPlayedThrough;
  const through = given ? plan.headerThrough ?? plan.playedThrough
    : game ? game - 1
      : numbers.length ? Math.max(0, Math.min(realGames(facts), Math.min(...numbers) - 1)) : 0;
  const header = facts.next ? `series next vs ${opponent?.name || ""}` : `series ${facts.id} # played through ${through}`;
  const why = facts.next || given ? "" : " Without it every game is read as planned, so real bans and Fearless picks are not checked.";
  const head = game ? `${header}\ngame ${game}` : header;
  return { line: 1, col: 1, len: 1, severity: "error", code: "PLAN_SYNTAX",
    message: `No series header: add '${header}'${game ? ` and 'game ${game}'` : ""} on line 1.${why}`,
    source: "Draft format", fixes: [{ label: game ? `Add '${header}' and 'game ${game}'` : `Add '${header}'`,
      replacement: first.trim() ? `${head}\n${first}` : head }] };
}

// A plan with no series header and games or pick lines: one PLAN_SYNTAX error for the header (its fix also writes the
// game line the orphan pick lines need), in place of the header error, the "Add a game N line" error of each pick line
// typed before any game line and a generic error on line 1. Null when there is nothing to fold (e.g. "hello world").
function foldMissingHeader(diagnostics, plan, facts) {
  const orphans = diagnostics.filter((diagnostic) => diagnostic.orphan);
  const numbers = (plan.games || []).filter((row) => !row.outOfRange).map((row) => row.number);
  if (!orphans.length && !numbers.length) return null;
  const real = realGames(facts);
  const slot = !orphans.length ? null
    : numbers.length ? Math.min(...numbers) - 1 : Math.max(1, Math.min(real + 1, seriesBestOf(facts)));
  const fold = orphans.length && slot >= 1;
  const header = headerDiagnostic(plan, facts, fold ? slot : null);
  const generic = (diagnostic) => diagnostic.code === "PLAN_SYNTAX" && diagnostic.line === 1
    && diagnostic.message === "Expected a series header, game N, or role: Champion.";
  // A mistyped header on line 1 ("serie 3000378", "Series: LYON game 3"): the fix writes the header in its place.
  if (diagnostics.some(generic) && /^\s*seri/i.test(plan.firstLine || "")) {
    const fix = header.fixes[0];
    fix.replacement = fix.replacement.split("\n").slice(0, -1).join("\n");
  }
  const kept = diagnostics.filter((diagnostic) => !(diagnostic.code === "PLAN_SYNTAX" && diagnostic.message === MISSING_HEADER)
    && !(fold && diagnostic.orphan) && !generic(diagnostic));
  return [header, ...kept];
}

// The real games in the facts (an upcoming series has none).
export function realGames(facts) {
  return Math.max(0, ...(facts.games || []).map((game) => Number(game.number) || 0));
}

// PLAYED_THROUGH (error): "played through 5" on a series with 4 real games. The rest of the check reads it as 4.
// Games recorded by hand count as played (facts is the recorded scope).
function playedThroughDiagnostic(plan, facts) {
  const real = realGames(facts);
  const header = plan.headerThrough ?? plan.playedThrough;
  const has = plan.headerHas ?? plan.hasPlayedThrough;
  if (!has || header <= real) return null;
  const at = plan.playedThroughAt || { line: 1, raw: "" };
  const match = /played\s+through\s*:?\s*(\d+)/i.exec(at.raw);
  const col = match ? match.index + match[0].length - match[1].length + 1 : 1;
  const recorded = (facts.games || []).filter((game) => game.recorded).length;
  const message = facts.next && !real
    ? `Played through ${header}, but an upcoming series has no real games yet: record each played game in a 'game N # played' block. Every game is read as planned.`
    : recorded ? `Played through ${header}, but only ${real === 1 ? "game 1 is" : `games 1 to ${real} are`} played or recorded by hand; games after ${real} are read as planned.`
      : `Played through ${header}, but this series has ${real} real ${real === 1 ? "game" : "games"} in the data; games after ${real} are read as planned.`;
  return { line: at.line, col, len: match ? match[1].length : 1, severity: "error", code: "PLAYED_THROUGH",
    message,
    source: "Series", fixes: match ? [{ label: `Use played through ${real}`, replacement: replaceAt(at.raw, col, match[1].length, String(real)) }] : [] };
}

// The plan as every check reads it: its played-through header capped at the real games, and games recorded by hand
// (see recordedScope) counted as played.
export function clampPlayed(plan, facts) {
  return recordedScope(facts, plan).plan;
}

const SCOPES = new WeakMap();
const OWN_WORDS = new Set(["c9", "cloud9", "us", "we", "our", "own"]);
const OPPONENT_WORDS = new Set(["opponent", "opp", "them", "they", "enemy"]);

function addGames(facts, games) {
  const numbers = new Set(games.map((game) => game.number));
  return { ...facts, recorded: true, games: [...(facts.games || []).filter((game) => !numbers.has(game.number)), ...games] };
}

// Games played but not in the data, recorded by hand: a "game N # played" block (or, in an upcoming series, any block up
// to its "played through N"), with Cloud9 Kia's role lines and bans line and the opponent's "<team> bans:" and
// "<team> picks:" lines. Each becomes a facts game like a GRID game, so REPEAT_BAN, FEARLESS, POOL_RUNWAY and
// PRESSURE_BAN read it the same way. Returns {facts with those games, plan read as played through them, diagnostics}.
// Idempotent: a plan it returned passes through (its games are added to facts that lack them).
export function recordedScope(baseFacts, plan) {
  if (!plan || typeof plan !== "object") return { facts: baseFacts, plan, diagnostics: [] };
  if (plan.scoped) {
    const games = plan.recordedGames || [];
    const facts = games.length && !(baseFacts.games || []).includes(games[0]) ? addGames(baseFacts, games) : baseFacts;
    return { facts, plan, diagnostics: plan.recordDiagnostics || [] };
  }
  let byFacts = SCOPES.get(plan);
  if (!byFacts) {
    byFacts = new WeakMap();
    SCOPES.set(plan, byFacts);
  }
  let result = byFacts.get(baseFacts);
  if (!result) {
    result = scopeRecorded(baseFacts, plan);
    byFacts.set(baseFacts, result);
  }
  return result;
}

function scopeRecorded(baseFacts, plan) {
  const real = realGames(baseFacts);
  const bestOf = seriesBestOf(baseFacts);
  const header = playedThroughOf(plan);
  const base = Math.min(header, real);
  const diagnostics = [];
  const candidates = (plan.games || []).filter((game) => !game.outOfRange && game.number > real && game.number <= bestOf
    && (game.marked || (baseFacts.next && game.number <= header))).sort((a, b) => a.number - b.number);
  let through = base;
  const recorded = [];
  for (const game of candidates) {
    if (game.number !== through + 1) {
      diagnostics.push({ line: game.line, col: 1, len: Math.max(1, String(game.raw || "").trimEnd().length), severity: "error",
        code: "PLAYED_GAP", message: `Game ${game.number} is marked played, but game ${through + 1} is not played or recorded; record the games in order ('game ${through + 1} # played').`,
        source: "Series", fixes: [] });
      break;
    }
    through = game.number;
    recorded.push(game);
  }
  const games = [];
  for (const game of recorded) games.push(recordGame(baseFacts, game, games, base, diagnostics));
  for (const game of plan.games || []) {
    if (game.outOfRange || game.number <= through) continue;
    for (const line of (game.teamLines || []).filter((row) => row.items.length)) {
      diagnostics.push({ line: line.line, col: line.teamCol, len: Math.max(1, line.raw.trimEnd().length - line.teamCol + 1), severity: "error",
        code: "PLAN_SYNTAX", message: `${line.team} ${line.kind} count only in a played game: write 'game ${game.number} # played' on its header.`,
        source: "Draft format", fixes: [] });
    }
  }
  const scoped = { ...plan, playedThrough: through, hasPlayedThrough: Boolean(plan.hasPlayedThrough) || through > 0,
    headerThrough: plan.playedThrough, headerHas: Boolean(plan.hasPlayedThrough), scoped: true, recordedGames: games,
    recordDiagnostics: diagnostics };
  return { facts: games.length ? addGames(baseFacts, games) : baseFacts, plan: scoped, diagnostics };
}

function initials(name) {
  return String(name || "").split(/[^A-Za-z0-9]+/).filter(Boolean).map((word) => word[0].toLowerCase()).join("");
}

// "LYON", "lyon", "Team Liquid" or "TL" for the opponent; "Cloud9", "C9" for Cloud9 Kia; "opponent" always works.
function teamSide(facts, label) {
  const key = teamKey(label);
  const matches = (team) => {
    if (!team || !key) return false;
    const name = teamKey(team.name);
    const short = initials(team.name);
    if (TEAM_TAGS[key] === team.name) return true;
    return key === name || (key.length >= 3 && name.startsWith(key)) || (key.length >= 2 && short.length >= 2 && short.startsWith(key));
  };
  if (OWN_WORDS.has(key) || matches(planTeam(facts))) return "own";
  if (OPPONENT_WORDS.has(key) || matches(opponentTeam(facts))) return "opponent";
  return null;
}

// One recorded game as a facts game, with errors for what cannot be true of a played draft: unknown names, a champion
// picked or banned twice, a sixth ban or pick, a Fearless repeat of an earlier game.
function recordGame(facts, game, earlier, base, diagnostics) {
  const own = planTeam(facts);
  const opponent = opponentTeam(facts);
  const rule = facts.fearless === "own" ? "own" : "both";
  const teams = {
    own: { id: own?.id, name: own?.name || "Cloud9 Kia", picks: [], bans: [] },
    opponent: { id: opponent?.id, name: opponent?.name || "The opponent", picks: [], bans: [] },
  };
  const prior = [...(facts.games || []).filter((row) => row.number <= base), ...earlier];
  const burnedBy = (key, teamId) => {
    for (const row of prior) {
      for (const team of row.teams || []) {
        if (rule === "own" && team.id !== teamId) continue;
        if ((team.picks || []).some((pick) => championKey(pick.champion) === key)) return { game: row.number, team: team.name };
      }
    }
    return null;
  };
  const seen = new Map();
  const add = (side, kind, item, replace, role = null) => {
    const at = { line: item.line, col: item.col, len: item.len };
    const name = resolveChampion(facts, item.champion);
    if (!name) {
      const close = suggestChampions(facts, item.champion);
      pushDiagnostic(diagnostics, at, "error", "UNKNOWN_CHAMPION",
        `${item.champion} is not a known champion${close.length ? `; did you mean ${close[0]}?` : "."}`, "Champion names",
        close.map((candidate) => ({ label: `Use ${candidate}`, replacement: replace(candidate) })));
      return;
    }
    const key = championKey(name);
    const team = teams[side];
    const before = seen.get(key);
    if (before) {
      const code = before !== kind ? "BAN_PICK" : kind === "bans" ? "DUPLICATE_BAN" : "DUPLICATE_PICK";
      pushDiagnostic(diagnostics, at, "error", code, code === "BAN_PICK" ? `${name} is both banned and picked in game ${game.number}.`
        : `${name} is ${kind === "bans" ? "banned" : "picked"} twice in game ${game.number}.`, "Draft rules");
      return;
    }
    seen.set(key, kind);
    const list = kind === "bans" ? team.bans : team.picks;
    if (list.length >= MAX_BANS) {
      pushDiagnostic(diagnostics, at, "error", kind === "bans" ? "TOO_MANY_BANS" : "PLAN_SYNTAX",
        `${team.name} ${kind === "bans" ? "bans" : "picks"} ${MAX_BANS} champions per game; ${name} is number ${list.length + 1} in game ${game.number}.`,
        kind === "bans" ? "Draft rules" : "Draft format");
      return;
    }
    if (kind === "bans") {
      team.bans.push({ champion: name, phase: item.phase || 1 });
      return;
    }
    const burn = burnedBy(key, team.id);
    if (burn) pushDiagnostic(diagnostics, at, "error", "FEARLESS", `${name} was already picked by ${burn.team} in game ${burn.game} of this series.`, "Fearless");
    const player = role ? (own?.players || []).find((row) => row.role === role) : null;
    team.picks.push({ champion: name, ...(role ? { role } : {}), ...(player ? { player_id: player.id } : {}) });
  };
  const roles = new Set();
  for (const pick of game.picks || []) {
    if (roles.has(pick.role)) {
      pushDiagnostic(diagnostics, pick, "error", "DUPLICATE_ROLE", `${pick.role} has more than one pick in game ${game.number}.`, "Draft rules");
      continue;
    }
    roles.add(pick.role);
    add("own", "picks", pick, (candidate) => `${pick.role}: ${candidate}`, pick.role);
  }
  for (const ban of game.bans || []) add("own", "bans", ban, (candidate) => replaceAt(ban.raw, ban.col, ban.len, candidate));
  for (const line of game.teamLines || []) {
    const side = teamSide(facts, line.team);
    if (!side) {
      const best = opponent?.name || "";
      diagnostics.push({ ...parseError(line.line, line.teamCol, line.team.length,
        `Unknown team ${line.team}${best ? `; did you mean ${best}?` : "."}`),
      fixes: best ? [{ label: `Use ${best}`, replacement: replaceAt(line.raw, line.teamCol, line.team.length, best) }] : [] });
      continue;
    }
    if (side === "own" && line.kind === "picks") {
      diagnostics.push(parseError(line.line, line.teamCol, line.team.length,
        `Write ${teams.own.name}'s picks as role lines (top: Gnar), so each pick has its player.`));
      continue;
    }
    for (const item of line.items) add(side, line.kind, item, (candidate) => replaceAt(item.raw, item.col, item.len, candidate));
  }
  diagnostics.push(...incompleteRecord(facts, game, teams));
  return { number: game.number, recorded: true, teams: [teams.own, teams.opponent], actions: [] };
}

// RECORD_INCOMPLETE (warning): a game recorded by hand with no bans for the opponent (an empty "LYON bans:" line, as
// "Record game N" writes it, or none at all), or an empty "<team> picks:" line. The game counts as played, so without
// this the plan would read clean while REPEAT_BAN and FEARLESS silently skip what was never typed in. The diagnostic
// points at the empty list (the caret goes right after the colon).
function incompleteRecord(facts, game, teams) {
  const out = [];
  const lineOf = (side, kind) => (game.teamLines || []).find((row) => row.kind === kind && teamSide(facts, row.team) === side);
  const at = (row) => {
    if (!row) return { line: game.line, col: 1, len: Math.max(1, String(game.raw || "").trimEnd().length) };
    const colon = row.raw.indexOf(":", row.teamCol - 1 + row.team.length);
    return { line: row.line, col: colon + 2, len: 1 };
  };
  const name = teams.opponent.name;
  const bansLine = lineOf("opponent", "bans");
  if (!teams.opponent.bans.length && !(bansLine?.items || []).length) {
    out.push({ ...at(bansLine), severity: "warning", code: "RECORD_INCOMPLETE",
      message: `${name}'s bans for game ${game.number} are empty: repeat-ban checks cannot use this game. Type them after '${name} bans:' (the first 3 are phase 1).`,
      source: "Matchday", fixes: bansLine ? [] : [{ label: `Add '${name} bans:'`, replacement: `${String(game.raw || `game ${game.number}`).trimEnd()}\n${name} bans: ` }] });
  }
  for (const side of ["opponent", "own"]) {
    const row = lineOf(side, "picks");
    if (!row || row.items.length) continue;
    const who = teams[side].name;
    out.push({ ...at(row), severity: "warning", code: "RECORD_INCOMPLETE",
      message: `${who}'s picks for game ${game.number} are empty: Fearless cannot burn them for later games. Type them after '${row.team} picks:'.`,
      source: "Matchday", fixes: [] });
  }
  return out;
}

// The series so far: the opponent's bans in the games played (real or recorded by hand, facts from recordedScope) with
// counts, ranked as a coach's ban sheet (count, then phase-1 count, then the latest game), and each team's picks, which
// Fearless has burned. No DOM: the board's "Series so far" panel and node tests read it.
export function seriesState(facts, plan, opponentId) {
  const through = plan?.playedThrough || 0;
  const games = (facts.games || []).filter((game) => game.number <= through).sort((a, b) => a.number - b.number);
  const bans = new Map();
  const burned = new Map();
  for (const game of games) {
    for (const team of game.teams || []) {
      if (team.id === opponentId) {
        for (const ban of team.bans || []) {
          const row = bans.get(ban.champion) || { champion: ban.champion, count: 0, phase1: 0, phase2: 0, games: [] };
          row.count += 1;
          row.phase1 += ban.phase === 1 ? 1 : 0;
          row.phase2 += ban.phase === 2 ? 1 : 0;
          row.games.push(game.number);
          bans.set(ban.champion, row);
        }
      }
      const list = burned.get(team.id) || { id: team.id, name: team.name, champions: [] };
      list.champions.push(...(team.picks || []).map((pick) => pick.champion));
      burned.set(team.id, list);
    }
  }
  const sheet = [...bans.values()].sort((a, b) => b.count - a.count || b.phase1 - a.phase1
    || Math.max(...b.games) - Math.max(...a.games) || a.champion.localeCompare(b.champion));
  return { games: games.length, through, bans: sheet, burned: [...burned.values()] };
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
  const closed = opponent ? closedFor(facts, plan, game.number, opponent.id) : { burned: new Map(), banned: new Map() };
  const picks = new Set((game.picks || []).map((pick) => championKey(canonicalChampion(facts, pick.champion))));
  const seen = new Set();
  const used = new Set(bans.map((ban) => championKey(canonicalChampion(facts, ban.champion))));
  const targets = banTargets(facts, plan, game.number, used);
  for (const [index, ban] of bans.entries()) {
    const at = { line: ban.line, col: ban.col, len: ban.len };
    if (index === MAX_BANS) {
      pushDiagnostic(out, at, "error", "TOO_MANY_BANS", `Game ${game.number} lists ${bans.length} bans; a team bans ${MAX_BANS} per game.`, "Draft rules");
    }
    const name = resolveChampion(facts, ban.champion);
    const key = championKey(name);
    if (!name) {
      const close = suggestChampions(facts, ban.champion);
      pushDiagnostic(out, at, "error", "UNKNOWN_CHAMPION", `${ban.champion} is not a known champion${close.length ? `; did you mean ${close[0]}?` : "."}`,
        "Champion names", close.map((candidate) => ({ label: `Use ${candidate}`, replacement: replaceAt(ban.raw, ban.col, ban.len, candidate) })));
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
        "Fearless", targets.filter((target) => !picks.has(championKey(target.champion))).slice(0, 3).map((target) => ({ label: `Ban ${target.champion} instead (${target.why})`,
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
  const parsed = typeof planOrText === "string" ? parsePlan(planOrText) : planOrText;
  const { facts, plan } = recordedScope(applyPoolLines(baseFacts, parsed).facts, parsed);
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
  const tag = TEAM_TAGS[key];
  const opponent = others.find((team) => teamKey(team.name) === key || String(team.id) === String(teamName))
    || (tag && others.find((team) => team.name === tag))
    || others.find((team) => key.length >= 3 && teamKey(team.name).startsWith(key));
  if (!own || !opponent) {
    // Suggest a name only when it is close: a far-off team ("T1") gets no did-you-mean.
    const near = others.map((team) => ({ name: team.name, distance: editDistance(key, teamKey(team.name)) }))
      .sort((a, b) => a.distance - b.distance || a.name.localeCompare(b.name))[0];
    const best = near && near.distance <= Math.max(2, Math.floor(key.length / 2)) ? near.name : "";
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

// LIKELY_BAN (task 29): "LYON likely bans Vi in phase 1 of game 3 (rank 1 of 5). Held out: rank-1 names were banned 73%
// (n=494)." The rate is the held-out share of the reranker's rank-r names the opponent banned in phase 1
// (numbers.json lint.ban_rerank.by_rank); repeatGames / phaseTwoGames fold in REPEAT_BAN's and REPEAT_BAN_P2's evidence.
export const LIKELY_TOP = 5;
export const LIKELY_WARN_RANK = 3;

export function rankRate(rates, rank) {
  const row = (rates?.ban_rerank?.by_rank || []).find((entry) => entry.rank === rank);
  return Number.isFinite(row?.rate) && Number.isFinite(row?.n) ? row : null;
}

export function likelyBanMessage({ opponent, champion, game, rank, rates, repeatGames = [], phaseTwoGames = [] }) {
  const parts = [];
  if (repeatGames.length) parts.push(`banned in phase 1 of ${repeatGames.map((n) => `G${n}`).join(", ")}`);
  if (phaseTwoGames.length) parts.push(`banned in phase 2 of ${phaseTwoGames.map((n) => `G${n}`).join(", ")}`);
  const row = rankRate(rates, rank);
  const held = row ? ` Held out: rank-${rank} names were banned ${Math.round(row.rate)}% (n=${count(row.n)}).` : "";
  const verb = rank <= LIKELY_WARN_RANK || repeatGames.length ? "likely bans" : "may ban";
  return `${opponent || "The opponent"} ${verb} ${champion} in phase 1 of game ${game} (rank ${rank} of ${LIKELY_TOP})`
    + `${parts.length ? `; ${parts.join("; ")}` : ""}.${held}`;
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
  return ` In 2026 games where a player was down to 1 or 0, they went off-pool (a champion they had under 2 stage games on) ${Math.round(runway.precision)}% of the time, n=${count(runway.warned)}.`;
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
  if (real?.recorded) return null;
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
export function remainingPools(baseFacts, planIn, gameNumber) {
  const { facts, plan } = recordedScope(applyPoolLines(baseFacts, planIn).facts, planIn);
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