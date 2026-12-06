// The Series screen's figures from a forecast file (ff/forecast_export.py): per simulated game, the chosen team's 15
// most likely picks, which real picks landed on them, the tallies, the on-load timeline and the "take it away early"
// lines. No DOM, so node can test it.

import { CLOUD9 } from "./data.js";

export const LIST = 15;
export const MIN_PLAYED = 3;

// Cloud9 Kia's most recent series with at least MIN_PLAYED played games, else its most recent one (null: none).
export function defaultSeries(index) {
  const newest = index.slice().sort((a, b) => (b.date || "").localeCompare(a.date || ""));
  return newest.find((e) => e.games_played >= MIN_PLAYED) || newest[0] || null;
}

// The game's entry for one team: "c9" is Cloud9 Kia, "opp" the other team (null when the file has no Cloud9 Kia).
export function teamAt(game, which) {
  const at = game.teams.findIndex((t) => t.name.trim() === CLOUD9);
  if (at < 0) return null;
  return game.teams[which === "c9" ? at : 1 - at];
}

// One column per simulated game: the team's top LIST rows (called: really picked in that game), its real picks,
// the ones missing from the list, and how many landed on it.
export function columns(doc, which) {
  return doc.games.map((g) => {
    const team = teamAt(g, which);
    const top = team ? team.top.slice(0, LIST) : [];
    const real = (team && team.real_picks) || [];
    const listed = new Set(top.map((r) => r.champion));
    return {
      number: g.number, played: g.played, real,
      rows: top.map((r, i) => ({
        rank: i + 1, champion: r.champion, share: r.share, burned: r.burned_before, called: real.includes(r.champion),
      })),
      missed: real.filter((c) => !listed.has(c)),
      hits: real.filter((c) => listed.has(c)).length,
    };
  });
}

// Over the played games: real picks on the list, real picks, and games.
export function seriesTally(cols, denominatorCols = cols) {
  const played = cols.filter((c) => c.played);
  const allPlayed = denominatorCols.filter((c) => c.played);
  return { hits: played.reduce((n, c) => n + c.hits, 0),
    of: allPlayed.reduce((n, c) => n + c.real.length, 0), games: played.length, totalGames: allPlayed.length };
}

function percent(p) {
  const v = p * 100;
  return v < 1 ? "<1%" : `${Math.round(v)}%`;
}

export function pickedLine(share) {
  return `picks it in ${percent(share)} of runs`;
}

export function goneLine(burned, game) {
  return `gone before game ${game} in ${percent(burned)} of runs`;
}

export function columnTally(col) {
  return `${col.hits} of ${col.real.length} on the list`;
}

// The on-load timeline: steps 1..n fill the columns left to right, then each played column's real picks land in
// turn. At step: how many columns are filled and how many played columns have landed.
export function steps(cols) {
  return cols.length + cols.filter((c) => c.played).length;
}

export function stageAt(cols, step) {
  return { filled: Math.min(step, cols.length), landed: Math.max(0, step - cols.length) };
}

// Whether column i's real picks have landed at the stage: it is among the first `landed` played columns.
export function hasLanded(cols, i, stage) {
  if (!cols[i].played) return false;
  return cols.slice(0, i + 1).filter((c) => c.played).length <= stage.landed;
}

// Up to `limit` champions the opponent is likely to pick in games 3+ (on its list there) that Cloud9 Kia also picks
// in games 1-2 of the forecast (on its list there), the opponent's highest games-3+ share first. Each: the
// champion, Cloud9 Kia's game and share, the opponent's game and share.
export function takeAway(doc, limit = 5) {
  if (!doc.games.length || !teamAt(doc.games[0], "c9")) return [];
  const late = new Map();
  for (const g of doc.games.filter((x) => x.number >= 3)) {
    for (const r of teamAt(g, "opp").top.slice(0, LIST)) {
      if (!late.has(r.champion) || r.share > late.get(r.champion).share) late.set(r.champion, { game: g.number, share: r.share });
    }
  }
  const early = doc.games.filter((x) => x.number <= 2);
  const out = [];
  for (const [champion, theirs] of late) {
    const ours = early.map((g) => {
      const row = teamAt(g, "c9").top.slice(0, LIST).find((r) => r.champion === champion);
      return { game: g.number, share: row ? row.share : 0 };
    }).filter((x) => x.share > 0).sort((a, b) => b.share - a.share)[0];
    if (ours) out.push({ champion, takeGame: ours.game, takeShare: ours.share, game: theirs.game, share: theirs.share });
  }
  return out.sort((a, b) => b.share - a.share || a.champion.localeCompare(b.champion)).slice(0, limit);
}

// "Cloud9 Kia takes Vi in game 1 (60% of runs) and LYON loses it for games 3-4: they pick it in 38% of runs in
// game 3". last: the last game in the forecast.
export function takeLine(x, opponent, last) {
  const span = last > 3 ? `games 3-${last}` : "game 3";
  return `${CLOUD9} takes ${x.champion} in game ${x.takeGame} (${percent(x.takeShare)} of runs) and ${opponent} loses it for ${span}: they pick it in ${percent(x.share)} of runs in game ${x.game}`;
}
