import { applyPoolLines, championKey, closedFor, lint, parsePlan } from "./lint.js";
import { setPickText } from "./lint-text.js";

const ROLES = ["top", "jungle", "mid", "bot", "support"];
const TRIES = 8;

function ownTeam(facts) {
  return (facts.teams || []).find((team) => team.id === facts.cloud9?.id) || (facts.teams || []).find((team) => team.name === "Cloud9 Kia");
}

// Candidates for one role, best first: the player's pool by stage games, then the league's most-played champions in
// that role this year.
function candidates(facts, player, role) {
  const pool = (player?.pool || []).filter((entry) => entry.games > 0).slice()
    .sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion)).map((entry) => entry.champion);
  const meta = Object.entries(facts.role_meta?.counts || {}).filter(([, roles]) => (roles?.[role] || 0) >= 2)
    .sort((a, b) => b[1][role] - a[1][role] || a[0].localeCompare(b[0])).map(([champion]) => champion);
  return [...new Set([...pool, ...meta])];
}

function gamePicks(text, number) {
  return parsePlan(text).games.find((game) => game.number === number)?.picks || [];
}

const counted = (diagnostics) => diagnostics.filter((item) => item.severity === "error" || item.severity === "warning").length;

// Auto-fill for game N: each empty role gets the player's most-played champion that adds no diagnostic of its own.
// A champion is skipped when Fearless burned it, the opponent repeat-bans it, another planned game already uses it, it
// is a meta ban, or putting it in the plan gives its line any diagnostic (REPEAT_BAN, META_BAN, FORECAST_BAN, OFF_ROLE,
// POOL_RUNWAY...) or adds an error or warning anywhere. Roles with no such champion stay empty, never wrong.
// check(text) returns the diagnostics the board shows for a plan text (default: lint against these facts).
export function fillGame(text, facts, number, { check = (plan) => lint(parsePlan(plan), facts) } = {}) {
  let current = String(text);
  const plan = parsePlan(current);
  const scoped = applyPoolLines(facts, plan).facts;
  const team = ownTeam(scoped);
  const closed = closedFor(facts, plan, number, team?.id);
  const blocked = new Set([...closed.burned.keys(), ...closed.banned.keys(), ...(facts.meta_bans || []).map((row) => row.champion ?? row)]
    .map(championKey));
  for (const game of plan.games || []) {
    if (game.number === number) continue;
    for (const pick of game.picks || []) blocked.add(championKey(pick.champion));
  }
  let baseline = counted(check(current));
  for (const role of ROLES) {
    const picks = gamePicks(current, number);
    if (picks.some((pick) => pick.role === role)) continue;
    for (const pick of picks) blocked.add(championKey(pick.champion));
    const player = (team?.players || []).find((row) => row.role === role);
    const options = candidates(scoped, player, role).filter((champion) => !blocked.has(championKey(champion))).slice(0, TRIES);
    for (const champion of options) {
      const next = setPickText(current, number, role, champion);
      const line = gamePicks(next, number).find((pick) => pick.role === role)?.line;
      const diagnostics = check(next);
      if (diagnostics.some((item) => item.line === line && item.code !== "PRESSURE_BAN")) continue;
      const total = counted(diagnostics);
      if (total > baseline) continue;
      current = next;
      baseline = total;
      blocked.add(championKey(champion));
      break;
    }
  }
  return current;
}
