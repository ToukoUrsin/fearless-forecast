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

const PICK_LINE = /^\s*(top|jungle|mid|bot|support)\s*:/i;

// The series header the board writes. Only Reset, a series change and "Play the next real game" call this; typing and
// pasting never add or rewrite a header, so the text and its diagnostics' line numbers stay the user's own.
export function withHeader(text, facts, through) {
  const lines = String(text).split(/\r?\n/);
  const header = `series ${facts.id} # played through ${through}`;
  const headerIndex = lines.findIndex((line) => /^\s*series\b/i.test(line));
  if (headerIndex < 0) lines.unshift(header);
  else lines[headerIndex] = header;
  return lines.join("\n");
}

// Pick lines of played games (1..through) are facts: put the real picks back. Every other line of a played block
// (comments, pool lines, half-typed text) stays where it is; the header is never touched here.
export function restorePlayed(text, facts, through) {
  const original = String(text);
  const lines = original.split(/\r?\n/);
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
    const block = lines.slice(index + 1, end);
    const real = picks.slice().sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role))
      .map((pick) => `${pick.role}: ${pick.champion}`);
    const written = block.filter((line) => PICK_LINE.test(line)).map((line) => line.trim()).sort();
    const same = written.length === real.length && real.slice().sort().every((line, at) => line === written[at]);
    if (!picks.length || same) {
      output.push(...lines.slice(index, end));
    } else {
      const trailing = block.length - block.findLastIndex((line) => line.trim()) - 1;
      const kept = block.slice(0, block.length - trailing).filter((line) => line.trim() && !PICK_LINE.test(line));
      output.push(lines[index], ...real, ...kept, ...block.slice(block.length - trailing));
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
  // A new pick line keeps role order (top, jungle, mid, bot, support): after the last pick of an earlier role, else
  // before the first pick of a later role, else after the block's last non-blank line.
  const rank = ROLES.indexOf(role);
  let at = -1;
  for (let index = start + 1; index < end; index += 1) {
    const other = lines[index].match(PICK_LINE);
    if (other && ROLES.indexOf(other[1].toLowerCase()) < rank) at = index + 1;
  }
  if (at < 0) {
    const later = lines.slice(start + 1, end).findIndex((line) => {
      const other = line.match(PICK_LINE);
      return other && ROLES.indexOf(other[1].toLowerCase()) > rank;
    });
    if (later >= 0) at = start + 1 + later;
  }
  if (at < 0) {
    at = start + 1;
    for (let index = start + 1; index < end; index += 1) if (lines[index].trim()) at = index + 1;
  }
  lines.splice(at, 0, `${role}: ${champion}`);
  return lines.join("\n");
}

// The board's own marker on played game headers ("game 3 # played · real draft"), written when the board plays a real
// game or resets; never on typing.
export function markPlayed(text, through) {
  return String(text).split(/\r?\n/).map((line) => {
    const number = gameNumber(line);
    if (number === null || number < 1 || number > through) return line;
    // A game the board opened on its real picks ("game 4 # real picks") is now played like any other.
    if (/#\s*real picks\s*$/i.test(line)) return line.replace(/\s*#\s*real picks\s*$/i, " # played · real draft");
    if (line.includes("#")) return line;
    return `${line.replace(/\s+$/, "")} # played · real draft`;
  }).join("\n");
}
// Matchday: "Record game N" on the board. Game N's header becomes "game N # played", the block gets empty
// "<opponent> bans:" and "<opponent> picks:" lines to fill in (an empty list is not an error), and the series header says
// played through N. Cloud9 Kia's own picks stay role lines; its bans stay the "bans:" line.
export function recordGameText(text, number, opponent, through = number) {
  const lines = String(text).split(/\r?\n/);
  const headerIndex = lines.findIndex((line) => /^\s*series\b/i.test(line));
  if (headerIndex >= 0) {
    const bare = lines[headerIndex].replace(/\s*#?\s*played\s+through\s+\d+/i, "").replace(/\s+$/, "");
    lines[headerIndex] = bare.includes("#") ? bare.replace("#", `# played through ${through} ·`) : `${bare} # played through ${through}`;
  }
  let start = lines.findIndex((line) => gameNumber(line) === Number(number));
  if (start < 0) {
    while (lines.length && !lines.at(-1)) lines.pop();
    if (lines.length) lines.push("");
    lines.push(`game ${number}`);
    start = lines.length - 1;
  }
  lines[start] = `game ${number} # played`;
  let end = start + 1;
  while (end < lines.length && gameNumber(lines[end]) === null) end += 1;
  const block = lines.slice(start + 1, end);
  const has = (kind) => block.some((line) => new RegExp(`^\\s*\\S.*?\\s+${kind}\\s*:`, "i").test(line) && !/^\s*bans\s*:/i.test(line));
  const added = [has("bans?") ? null : `${opponent} bans: `, has("picks?") ? null : `${opponent} picks: `].filter(Boolean);
  lines.splice(start + 1, 0, ...added);
  return { text: lines.join("\n"), line: added.length ? start + 2 : start + 1 };
}
