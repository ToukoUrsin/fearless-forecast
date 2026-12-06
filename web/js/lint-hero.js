import { gameNames, repeatBans } from "./lint.js";

function opponentOf(facts) {
  const own = (facts.teams || []).find((team) => team.id === facts.cloud9?.id)
    || facts.cloud9 || (facts.teams || []).find((team) => team.name === "Cloud9 Kia");
  return (facts.teams || []).find((team) => team.id !== own?.id);
}

function targetPick(plan, target, diagnostic) {
  return (plan.games || []).find((game) => game.number === target)?.picks
    .find((pick) => pick.line === diagnostic.line);
}

function headline(diagnostic, pick, facts, plan, target) {
  if (diagnostic.code === "FEARLESS") {
    const prior = diagnostic.message.match(/was already picked by (.+) in game (\d+) of this series\./);
    if (prior) return `${pick.champion} is already gone: ${prior[1]} picked it in game ${prior[2]}. Your game ${target} plan still has ${pick.champion}.`;
  }
  if (diagnostic.code === "REPEAT_BAN") {
    const games = repeatBans(facts, target, plan.playedThrough || facts.played_through || 0).get(pick.champion);
    if (games?.length) return `${opponentOf(facts)?.name || "The opponent"} banned ${pick.champion} in ${gameNames(games)}. Your game ${target} plan still has ${pick.champion}.`;
  }
  return "";
}

function playedHeadline(facts, target, warned) {
  if (!warned.size) return null;
  const opponent = opponentOf(facts);
  const bans = (facts.games || []).find((game) => game.number === target)?.teams
    .find((team) => team.id === opponent?.id)?.bans || [];
  const champion = [...warned].find((name) => bans.some((ban) => ban.phase === 1 && ban.champion === name))
    || warned.values().next().value;
  const reBanned = bans.some((ban) => ban.phase === 1 && ban.champion === champion);
  return { tone: "played", text: reBanned ? `Game ${target}: ${opponent?.name || "The opponent"} banned ${champion} again.`
    : `Game ${target}: ${opponent?.name || "The opponent"} did not ban ${champion} this time.` };
}

export function heroState({ facts, plan, diagnostics, target, played, warned }) {
  const picks = (plan.games || []).find((game) => game.number === target)?.picks || [];
  const forTarget = (code) => (diagnostics || []).find((diagnostic) => diagnostic.code === code
    && picks.some((pick) => pick.line === diagnostic.line));
  const fearless = forTarget("FEARLESS");
  const repeat = forTarget("REPEAT_BAN");

  if (fearless) {
    const pick = targetPick(plan, target, fearless);
    const text = pick && headline(fearless, pick, facts, plan, target);
    if (text) return { tone: "error", text,
      diagnostic: { ...fearless, fixes: (fearless.fixes || []).slice(0, 2) } };
  }

  if (played === target) {
    const outcome = playedHeadline(facts, target, warned instanceof Set ? warned : new Set(warned || []));
    if (outcome) return { ...outcome, diagnostic: null };
  }

  if (repeat) {
    const pick = targetPick(plan, target, repeat);
    const text = pick && headline(repeat, pick, facts, plan, target);
    if (text) return { tone: "warning", text,
      diagnostic: { ...repeat, fixes: (repeat.fixes || []).slice(0, 2) } };
  }

  const errors = (diagnostics || []).filter((diagnostic) => diagnostic.severity === "error").length;
  const warnings = (diagnostics || []).filter((diagnostic) => diagnostic.severity === "warning").length;
  if (errors) return { tone: "error", text: `Plan has ${errors} ${errors === 1 ? "error" : "errors"}. Check the diagnostics below.`, diagnostic: null };
  if (warnings) return { tone: "warning", text: `Plan has ${warnings} ${warnings === 1 ? "warning" : "warnings"}. Check the diagnostics below.`, diagnostic: null };
  return { tone: "clean", text: "Plan builds: 0 errors, 0 warnings.", diagnostic: null };
}