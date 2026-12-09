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

// LIKELY_BAN on the target game, from its message (the board may get it from /api/lint, which keeps the documented
// fields only), in plain words; the diagnostic keeps the rank, the phase and the held-out rate: "LYON will likely ban Vi
// in game 3: they banned it in games 1 and 2. Your game 3 plan still has Vi."
function likelyHeadline(diagnostic, pick, facts, target) {
  const message = String(diagnostic.message || "");
  const rank = message.match(/\(rank (\d+) of (\d+)\)/);
  if (!rank) return "";
  const repeat = message.match(/banned in phase 1 of ((?:G\d+(?:, )?)+)/);
  const games = repeat ? repeat[1].split(", ").map((name) => Number(name.slice(1))) : [];
  const opponent = opponentOf(facts)?.name || "The opponent";
  return `${opponent} will likely ban ${pick.champion} in game ${target}`
    + `${games.length ? `: they banned it in ${gameNames(games)}` : ` (#${rank[1]} on their likely-ban list)`}. Your game ${target} plan still has ${pick.champion}.`;
}

function likelyOrder(diagnostic) {
  const message = String(diagnostic.message || "");
  const rank = Number(message.match(/\(rank (\d+) of/)?.[1] || 9);
  return (/banned in phase 1 of G/.test(message) ? 0 : 10) + rank;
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

export function heroState({ facts, plan, diagnostics, target, played, warned, walked = [] }) {
  if (played !== null && played !== undefined) {
    const latest = (walked || []).find((entry) => entry.game === played);
    if (latest) {
      const results = (walked || []).flatMap((entry) => entry.results || []);
      const result = latest.results?.find((item) => item.hit) || latest.results?.[0];
      const opponent = result?.opponent || opponentOf(facts)?.name || "The opponent";
      const payoff = !result ? `Game ${played} played: no ban warnings in that plan.`
        : result.hit ? `Game ${played}: ${opponent} banned ${result.champion} again${result.swapped ? ", you swapped it out" : ""}.`
          : `Game ${played}: ${opponent} did not ban ${result.champion} this time.`;
      const tally = results.length
        ? ` ${results.filter((item) => item.hit).length} of ${results.length} ban warnings came true.` : "";
      return { tone: "played", text: `${payoff}${tally}`, diagnostic: null };
    }
  }
  const picks = (plan.games || []).find((game) => game.number === target)?.picks || [];
  const forTarget = (code) => (diagnostics || []).find((diagnostic) => diagnostic.code === code
    && picks.some((pick) => pick.line === diagnostic.line));
  const fearless = forTarget("FEARLESS");
  const repeat = forTarget("REPEAT_BAN");
  // The likely ban to lead with: one the opponent already banned in this series first, then the highest rank.
  const likely = (diagnostics || []).filter((diagnostic) => diagnostic.code === "LIKELY_BAN" && diagnostic.severity !== "info"
    && picks.some((pick) => pick.line === diagnostic.line)).sort((a, b) => likelyOrder(a) - likelyOrder(b))[0];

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

  // A warning that leads the banner still says when the plan has errors elsewhere.
  const errorCount = (diagnostics || []).filter((diagnostic) => diagnostic.severity === "error").length;
  const alsoErrors = errorCount ? ` The plan also has ${errorCount} ${errorCount === 1 ? "error" : "errors"} below.` : "";

  if (likely) {
    const pick = targetPick(plan, target, likely);
    const text = pick && likelyHeadline(likely, pick, facts, target);
    if (text) return { tone: errorCount ? "error" : "warning", text: text + alsoErrors,
      diagnostic: { ...likely, fixes: (likely.fixes || []).slice(0, 2) } };
  }

  if (repeat) {
    const pick = targetPick(plan, target, repeat);
    const text = pick && headline(repeat, pick, facts, plan, target);
    if (text) return { tone: errorCount ? "error" : "warning", text: text + alsoErrors,
      diagnostic: { ...repeat, fixes: (repeat.fixes || []).slice(0, 2) } };
  }

  const runway = (diagnostics || []).find((diagnostic) => diagnostic.code === "POOL_RUNWAY");
  if (runway && !(diagnostics || []).some((diagnostic) => diagnostic.severity === "error")) {
    return { tone: "warning", text: runway.message, diagnostic: { ...runway, fixes: (runway.fixes || []).slice(0, 2) } };
  }

  const errors = (diagnostics || []).filter((diagnostic) => diagnostic.severity === "error").length;
  const warnings = (diagnostics || []).filter((diagnostic) => diagnostic.severity === "warning").length;
  if (errors) return { tone: "error", text: `Plan has ${errors} ${errors === 1 ? "error" : "errors"}, ${warnings} ${warnings === 1 ? "warning" : "warnings"}. Check the diagnostics below.`, diagnostic: null };
  if (warnings) return { tone: "warning", text: `Plan has ${warnings} ${warnings === 1 ? "warning" : "warnings"}. Check the diagnostics below.`, diagnostic: null };
  // A phase-2 repeat ban (REPEAT_BAN_P2, a note) is still a repeat ban: the clean line names it instead of saying "no repeat bans".
  const phaseTwo = (diagnostics || []).filter((diagnostic) => diagnostic.code === "REPEAT_BAN_P2");
  if (phaseTwo.length) {
    const first = String(phaseTwo[0].message).split(";")[0];
    return { tone: "clean", text: `No phase-1 repeat bans or Fearless conflicts; ${phaseTwo.length} ${phaseTwo.length === 1 ? "note" : "notes"}: ${first}.`,
      diagnostic: null };
  }
  // A rank 4-5 likely ban is a note: the clean line names it.
  const maybe = (diagnostics || []).filter((diagnostic) => diagnostic.code === "LIKELY_BAN" && diagnostic.severity === "info");
  if (maybe.length) {
    const first = String(maybe[0].message).split(/\)[.;]/)[0] + ")";
    return { tone: "clean", text: `No top-3 likely bans, repeat bans or Fearless conflicts; ${maybe.length} ${maybe.length === 1 ? "note" : "notes"}: ${first}.`,
      diagnostic: null };
  }
  return { tone: "clean", text: "No likely bans, repeat bans or Fearless conflicts in this plan.", diagnostic: null };
}