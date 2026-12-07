const ROLES = ["top", "jungle", "mid", "bot", "support"];

function ownTeam(facts) {
  return (facts.teams || []).find((team) => team.id === facts.cloud9?.id)
    || facts.cloud9 || (facts.teams || []).find((team) => team.name === "Cloud9 Kia");
}

function realPicks(facts, number, team) {
  const game = (facts.games || []).find((row) => row.number === number);
  const source = game?.teams?.find((row) => row.id === team?.id);
  return (source?.picks || []).map((pick, index) => {
    const player = (team?.players || []).find((row) => row.id === pick.player_id);
    const role = ROLES.includes(pick.role) ? pick.role
      : ROLES.includes(player?.role) ? player.role : ROLES[index];
    return role ? { role, champion: pick.champion } : null;
  }).filter(Boolean);
}

function gameNumber(line) {
  const match = line.match(/^\s*game\s+(\d+)\b/i);
  return match ? Number(match[1]) : null;
}

export function restorePlayed(text, facts, through) {
  const original = String(text);
  const lines = original.split(/\r?\n/);
  const header = `series ${facts.id} # played through ${through}`;
  const headerIndex = lines.findIndex((line) => /^\s*series\b/i.test(line));
  if (headerIndex < 0) lines.unshift(header);
  else lines[headerIndex] = header;
  const output = [];
  const team = ownTeam(facts);
  for (let index = 0; index < lines.length;) {
    const number = gameNumber(lines[index]);
    if (number === null || number < 1 || number > through) {
      output.push(lines[index++]);
      continue;
    }
    let end = index + 1;
    while (end < lines.length && gameNumber(lines[end]) === null) end += 1;
    const picks = realPicks(facts, number, team);
    if (!picks.length) {
      output.push(...lines.slice(index, end));
    } else {
      const block = lines.slice(index + 1, end);
      const trailing = block.length - block.findLastIndex((line) => line.trim()) - 1;
      output.push(`game ${number} # played · real draft`, ...picks.map((pick) => `${pick.role}: ${pick.champion}`),
        ...block.slice(block.length - trailing));
    }
    index = end;
  }
  const restored = output.join("\n");
  return { text: restored, changed: restored !== original };
}

export function setPickText(text, game, role, champion) {
  const lines = String(text).split(/\r?\n/);
  let start = lines.findIndex((line) => gameNumber(line) === Number(game));
  if (start < 0) {
    while (lines.length && !lines.at(-1)) lines.pop();
    if (lines.length) lines.push("");
    lines.push(`game ${game}`, `${role}: ${champion}`);
    return lines.join("\n");
  }
  let end = start + 1;
  while (end < lines.length && gameNumber(lines[end]) === null) end += 1;
  const pickLine = new RegExp(`^(\\s*${role}\\s*:\\s*)(.*?)(\\s+#.*)?$`, "i");
  for (let index = start + 1; index < end; index += 1) {
    if (!pickLine.test(lines[index])) continue;
    lines[index] = lines[index].replace(pickLine, (_line, prefix, _champion, comment = "") => `${prefix}${champion}${comment}`);
    return lines.join("\n");
  }
  lines.splice(start + 1, 0, `${role}: ${champion}`);
  return lines.join("\n");
}