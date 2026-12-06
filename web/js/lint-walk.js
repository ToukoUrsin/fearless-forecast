import { championKey } from "./lint.js";

const CLOUD9 = "Cloud9 Kia";

function teamSides(facts) {
  const teams = facts.teams || [];
  const own = teams.find((team) => team.id === facts.cloud9?.id)
    || facts.cloud9 || teams.find((team) => team.name === CLOUD9) || teams[0];
  const opponent = teams.find((team) => team.id !== own?.id);
  return { own, opponent };
}

function winnerId(game) {
  const winner = game.winner ?? game.winner_team_id;
  return typeof winner === "object" ? winner.id || winner.team_id : winner;
}

export function seriesFormat(facts) {
  const { own, opponent } = teamSides(facts);
  const score = { cloud9: 0, opponent: 0 };
  for (const game of facts.games || []) {
    const winner = winnerId(game);
    if (winner && winner === own?.id) score.cloud9 += 1;
    if (winner && winner === opponent?.id) score.opponent += 1;
  }
  const explicit = Number(facts.best_of);
  let bestOf = [3, 5].includes(explicit) ? explicit : null;
  if (!bestOf) {
    bestOf = Math.max(score.cloud9, score.opponent) >= 3 ? 5
      : Math.max(score.cloud9, score.opponent) >= 2 ? 3 : (facts.games || []).length <= 3 ? 3 : 5;
  }
  const ended = Math.max(score.cloud9, score.opponent) >= Math.ceil(bestOf / 2);
  const endReason = ended ? `series ended ${score.cloud9}–${score.opponent}`
    : (facts.games || []).length >= bestOf ? `best of ${bestOf === 3 ? "three" : "five"}` : "no more games";
  return { bestOf, score, inferred: ![3, 5].includes(explicit), ended, endReason };
}

export function endLabel(format) {
  return format.endReason.charAt(0).toUpperCase() + format.endReason.slice(1);
}

export function planHeading(bestOf) {
  return bestOf === 3 ? "Three-game plan" : "Five-game plan";
}

export function cameTrue(facts, gameNumber, warned) {
  const { opponent } = teamSides(facts);
  const game = (facts.games || []).find((row) => row.number === Number(gameNumber));
  const bans = game?.teams?.find((team) => team.id === opponent?.id)?.bans || [];
  return [...warned].map((item) => {
    const champion = typeof item === "string" ? item : item.champion;
    return { champion, opponent: opponent?.name || "the opponent",
      hit: bans.some((ban) => ban.phase === 1 && championKey(ban.champion) === championKey(champion)) };
  });
}

export function seriesSummary(facts, results = []) {
  const format = seriesFormat(facts);
  const { score } = format;
  if (results.length) {
    const hits = results.filter((result) => result.hit).length;
    return `${hits} of ${results.length} repeat-ban warnings came true. ${endLabel(format)}.`;
  }
  if (format.ended) return `Series ended ${score.cloud9}–${score.opponent}.`;
  return `No more real games are in the data (${format.endReason}).`;
}