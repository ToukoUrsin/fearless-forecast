// The ban reranker inside the Draft Linter (task 29, ff/ban_rerank.py): for a planned game, the opponent's five most
// likely phase-1 bans, ranked by a LightGBM model trained on 2025 only. Its features are spike B model A's, computed here
// exactly as ff/ban_rerank.py computes them (tests/ban_rerank_parity.mjs checks the two agree). LIKELY_BAN, the warning
// it raises on Cloud9 Kia's planned picks, is built in lint.js from the lists this module returns. No DOM, so node can
// test it.

import { closedFor, recordedScope } from "./lint.js";

export const TOP = 5;
const SHEET_DEPTH = 40;
const NO_RANK = 99;
const NO_GAP = 9;

// Python's string order (code points), which ff/ban_rerank.py sorts by.
function byName(a, b) {
  return a < b ? -1 : a > b ? 1 : 0;
}

function get(counts, champion) {
  return Number(counts?.[champion]) || 0;
}

export function prepareRerank(doc) {
  if (!doc?.features?.length || !Array.isArray(doc.trees)) throw new Error("ban_rerank.json has no model.");
  return { features: doc.features, trees: doc.trees, top: doc.top || TOP };
}

// LightGBM's numerical split: missing values (NaN, or zero when the split says so) take the default branch.
function leaf(node, x) {
  while (node.leaf_value === undefined) {
    let value = x[node.split_feature];
    let left;
    if (node.missing_type === "NaN" && Number.isNaN(value)) left = node.default_left;
    else if (node.missing_type === "Zero" && (Number.isNaN(value) || Math.abs(value) <= 1e-35)) left = node.default_left;
    else {
      if (Number.isNaN(value)) value = 0;
      left = value <= node.threshold;
    }
    node = left ? node.left_child : node.right_child;
  }
  return node.leaf_value;
}

function raw(trees, x) {
  let total = 0;
  for (const tree of trees) total += leaf(tree, x);
  return total;
}

// The fixed ban sheet (the baseline the reranker is measured against): the opponent's bans earlier in the series minus
// burns, by phase-1 count, total count, latest game, name; then its last-10 bans before the series; then the 21-day meta.
export function banSheet(state) {
  const p1 = new Map();
  const tot = new Map();
  const latest = new Map();
  for (const game of state.earlier) {
    for (const [champion, first] of game.bans) {
      tot.set(champion, (tot.get(champion) || 0) + 1);
      p1.set(champion, (p1.get(champion) || 0) + (first ? 1 : 0));
      latest.set(champion, Math.max(latest.get(champion) || 0, game.number));
    }
  }
  const burned = new Set(state.burned);
  const pre = state.pre?.bans || {};
  const meta = state.meta?.counts || {};
  const order = [...tot.keys()].filter((c) => !burned.has(c))
    .sort((a, b) => (p1.get(b) - p1.get(a)) || (tot.get(b) - tot.get(a)) || (latest.get(b) - latest.get(a)) || byName(a, b));
  const fill1 = Object.keys(pre).filter((c) => !burned.has(c)).sort((a, b) => (get(pre, b) - get(pre, a)) || byName(a, b));
  const fill2 = Object.keys(meta).filter((c) => !burned.has(c)).sort((a, b) => (get(meta, b) - get(meta, a)) || byName(a, b));
  return { sheet: [...new Set([...order, ...fill1, ...fill2])], p1, tot, latest };
}

// The candidates (sorted by name) and their feature rows, in ff/ban_rerank.py FEATURES order.
export function rerankRows(state) {
  const { sheet, p1, tot, latest } = banSheet(state);
  const rank = new Map(sheet.map((champion, i) => [champion, i]));
  const burned = new Set(state.burned);
  const players = state.players || [];
  const last = new Set((state.earlier.at(-1)?.bans || []).map(([champion]) => champion));
  const cands = new Set(sheet.slice(0, SHEET_DEPTH));
  for (const player of players) for (const [champion, n] of Object.entries(player.pool || {})) if (n > 0) cands.add(champion);
  for (const champion of burned) cands.delete(champion);
  const metaGames = Number(state.meta?.games) || 1;
  return [...cands].sort(byName).map((champion) => {
    let owner = null;
    for (const player of players) {
      const n = get(player.pool, champion);
      if (n <= 0) continue;
      const best = owner ? get(owner.pool, champion) : -1;
      if (n > best || (n === best && byName(String(player.id), String(owner.id)) > 0)) owner = player;
    }
    // The owner's games in the pool year (games: also those with no champion in the feed, as in ff/ban_rerank.py);
    // a state without the total uses the pool's sum.
    const poolSize = !owner ? 0 : Number.isFinite(owner.games) ? owner.games
      : Object.values(owner.pool || {}).reduce((sum, n) => sum + Number(n), 0);
    const values = {
      s_p1: p1.get(champion) || 0, s_tot: tot.get(champion) || 0, s_last: last.has(champion) ? 1 : 0,
      s_gap: latest.has(champion) ? state.game - latest.get(champion) : NO_GAP, n_earlier: state.earlier.length,
      sheet_rank: Math.min(rank.has(champion) ? rank.get(champion) : NO_RANK, NO_RANK),
      pre10: get(state.pre?.bans, champion), pre10_p1: get(state.pre?.p1, champion),
      meta: get(state.meta?.counts, champion) / metaGames,
      own_pool: owner ? get(owner.pool, champion) : 0, own_pool90: owner ? get(owner.pool90, champion) : 0,
      own_role_hint: owner ? Number(owner.role) : -1, t_pick10: get(state.tpick, champion),
      cand_owner_share: owner ? get(owner.pool, champion) / Math.max(poolSize, 1) : 0,
    };
    return { champion, values };
  });
}

// The top k: [{champion, rank, score}], by raw score, then sheet rank, then name (as ff/ban_rerank.py ranks them).
export function rerank(model, state, k = model.top || TOP) {
  if (!state?.earlier?.length) return [];
  const rows = rerankRows(state).map((row) => {
    const x = model.features.map((name) => row.values[name]);
    return { champion: row.champion, sheetRank: row.values.sheet_rank, score: raw(model.trees, x) };
  });
  rows.sort((a, b) => (b.score - a.score) || (a.sheetRank - b.sheetRank) || byName(a.champion, b.champion));
  return rows.slice(0, k).map((row, i) => ({ champion: row.champion, rank: i + 1, score: row.score }));
}

// The opponent's bans in a facts game, in draft order, as [champion, 1 if phase 1].
export function gameBans(game, teamId) {
  const team = (game?.teams || []).find((row) => row.id === teamId);
  return (team?.bans || []).filter((ban) => ban.champion).map((ban) => [ban.champion, ban.phase === 1 ? 1 : 0]);
}

// The reranker's state for game number (ownId plans, opponentId bans). earlier: the facts games already played;
// burned: champion names gone by Fearless before that game; asOf: the game whose form the table gives (a past series'
// table has every played game; later or upcoming games read its latest entry).
export function rerankState({ table, game, earlier, burned, ownId, opponentId, asOf }) {
  const form = table?.games?.[String(asOf)] || table?.latest;
  const players = form?.players?.[ownId];
  const opponent = table?.teams?.[opponentId];
  const own = table?.teams?.[ownId];
  if (!form || !players || !opponent || !own) return null;
  return {
    game,
    earlier: [...earlier].sort((a, b) => a.number - b.number).map((row) => ({ number: row.number, bans: gameBans(row, opponentId) })),
    burned: [...new Set(burned)], pre: opponent.pre, tpick: own.tpick, players, meta: form.meta,
  };
}

function ownTeam(facts) {
  const listed = facts.cloud9;
  return (facts.teams || []).find((team) => listed && team.id === listed.id)
    || (facts.teams || []).find((team) => team.name === "Cloud9 Kia") || (facts.teams || [])[0];
}

const CACHE = new WeakMap();

// The opponent's top 5 phase-1 bans for every planned game still to play: Map game -> [{champion, rank, score}]. Games
// recorded by hand count as played (their bans are earlier games). No list when nothing is played yet: the reranker is
// trained on games 2+ with an earlier game in the series. The form is as of the plan's next game, never a later one.
export function planLikelyBans({ facts: baseFacts, plan: planIn, model, table }) {
  const byGame = new Map();
  if (!model || !table) return byGame;
  const { facts, plan } = recordedScope(baseFacts, planIn);
  const own = ownTeam(facts);
  const opponent = (facts.teams || []).find((team) => team.id !== own?.id);
  if (!own || !opponent) return byGame;
  const playedThrough = plan.hasPlayedThrough ? Math.min(5, Math.max(0, plan.playedThrough || 0)) : 0;
  const earlier = (facts.games || []).filter((game) => game.number <= playedThrough);
  if (!earlier.length) return byGame;
  let cache = CACHE.get(table);
  if (!cache) {
    cache = new Map();
    CACHE.set(table, cache);
  }
  const numbers = new Set((plan.games || []).filter((game) => game.number > playedThrough && !game.outOfRange && game.number <= 5)
    .map((game) => game.number));
  for (const number of [...numbers].sort((a, b) => a - b)) {
    const burned = [...closedFor(facts, plan, number, own.id).burned.keys()];
    const state = rerankState({ table, game: number, earlier, burned, ownId: own.id, opponentId: opponent.id, asOf: playedThrough + 1 });
    if (!state) continue;
    const key = JSON.stringify([own.id, opponent.id, playedThrough, state.game, state.earlier, [...state.burned].sort()]);
    if (!cache.has(key)) {
      if (cache.size > 500) cache.clear();
      cache.set(key, rerank(model, state));
    }
    byGame.set(number, cache.get(key));
  }
  return byGame;
}

// What lint() takes as options.likelyBans: (scoped facts, scoped plan) -> Map game -> top 5. onLists sees each result.
export function likelyBansFor(model, table, onLists = null) {
  if (!model || !table) return null;
  return (facts, plan) => {
    const byGame = planLikelyBans({ facts, plan, model, table });
    if (onLists) onLists(byGame);
    return byGame;
  };
}

function signed(value) {
  return (value > 0 ? "+" : "") + value.toFixed(1);
}

// The measured headline (numbers.json lint.ban_rerank): the reranker's 5-name list against the series' own ban sheet,
// and the 3-name tie. Empty when the block is missing. Point differences are in points.
export function rerankHeadline(numbers) {
  const block = numbers?.lint?.ban_rerank;
  const five = block?.by_k?.["5"];
  const three = block?.by_k?.["3"];
  const d5 = five?.differences?.rerank_vs_sheet;
  const d3 = three?.differences?.rerank_vs_sheet;
  if (!Number.isFinite(five?.lists?.rerank?.recall) || !Number.isFinite(five?.lists?.sheet?.recall) || !d5?.recall_ci95) return "";
  const range = (ci) => "[" + ci[0].toFixed(1) + ", " + ci[1].toFixed(1) + "]";
  const count = (n) => Number(n).toLocaleString("en-US");
  const main = "5-name ban list: " + five.lists.rerank.recall.toFixed(1) + "% of the opponent's real phase-1 bans vs "
    + five.lists.sheet.recall.toFixed(1) + "% for the series' own ban sheet (" + signed(d5.recall_points) + " points "
    + range(d5.recall_ci95) + ", " + count(block.team_games) + " held-out 2026 team-games, " + count(block.series) + " series).";
  if (!d3?.recall_ci95) return main;
  const tie = d3.recall_ci95[0] <= 0 && d3.recall_ci95[1] >= 0;
  const at3 = signed(d3.recall_points) + " " + range(d3.recall_ci95);
  return main + (tie ? " At 3 names they tie (" + at3 + ")." : " At 3 names: " + at3 + " points.");
}

