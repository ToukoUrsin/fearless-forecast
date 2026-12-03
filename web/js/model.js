// The draft forecast in the browser: the features of ff/features.py and a walk over the exported LightGBM trees.
// A state is {k, is_ban, game, n_burned, unavailable, own, opp, meta, team_own, team_opp} (see ff/export.py state_doc).

const NEVER = 999;
const TOP = 5;

export function prepare(doc) {
  return {
    names: doc.feature_names,
    champions: doc.champions,
    shortlist: doc.shortlist,
    sim: doc.similarity.map((row) => Float64Array.from(row)),
    trees: doc.trees,
  };
}

function shares(counts) {
  const total = Math.max(counts.reduce((a, b) => a + b, 0), 1);
  return counts.map((c) => c / total);
}

function affinity(share, sim) {
  const aff = sim.map((row) => share.reduce((acc, s, j) => acc + s * row[j], 0));
  const top = Math.max(Math.max(...aff), 1e-9);
  return aff.map((a) => a / top);
}

function side(players, sim) {
  const n = sim.length;
  const out = {
    rw: new Float64Array(n), share: new Float64Array(n), aff: new Float64Array(n), rwsum: new Float64Array(n),
    last: new Float64Array(n).fill(players.length ? Infinity : NEVER), n: players.length,
  };
  for (const p of players) {
    const share = shares(p.counts);
    const aff = affinity(share, sim);
    for (let c = 0; c < n; c++) {
      out.rw[c] = Math.max(out.rw[c], p.recent[c]);
      out.share[c] = Math.max(out.share[c], share[c]);
      out.last[c] = Math.min(out.last[c], p.last[c]);
      out.aff[c] = Math.max(out.aff[c], aff[c]);
      out.rwsum[c] += p.recent[c];
    }
  }
  return out;
}

function columns(state, sim) {
  const own = side(state.own, sim);
  const opp = side(state.opp, sim);
  const { meta: m, team_own: a, team_opp: b } = state;
  const n = sim.length;
  const times = (x, y) => x.map((v, i) => v * y[i]);
  const constant = (v) => new Float64Array(n).fill(v);
  return {
    own_rw: own.rw, own_share: own.share, own_last: own.last, own_aff: own.aff, own_rwsum: own.rwsum,
    opp_rw: opp.rw, opp_share: opp.share, opp_last: opp.last, opp_aff: opp.aff,
    patch_pick: m.pick, patch_pres: m.pres, patch_ban: m.ban,
    team_bans: a.bans, team_picks: a.picks, banned_vs_team: a.banned_against,
    opp_bans: b.bans, opp_picks: b.picks, banned_vs_opp: b.banned_against,
    ownaff_pres: times(own.aff, m.pres), oppaff_pres: times(opp.aff, m.pres),
    slot: constant(state.k), isban: constant(state.is_ban ? 1 : 0), game: constant(state.game),
    nburn: constant(state.n_burned), n_open: constant(own.n),
  };
}

function cheapScore(col, c) {
  const pres = col.patch_pres[c];
  return Math.max(col.own_rw[c], col.opp_rw[c]) + 3 * pres + col.team_bans[c] + col.own_aff[c] * pres
    + col.opp_aff[c] * pres;
}

function shortlist(col, available, size) {
  const score = available.map((_, c) => cheapScore(col, c));
  return available.map((_, c) => c).filter((c) => available[c])
    .sort((x, y) => score[y] - score[x] || x - y).slice(0, size);
}

function leaf(node, x) {
  while (node.leaf_value === undefined) {
    node = x[node.split_feature] <= node.threshold ? node.left_child : node.right_child;
  }
  return node.leaf_value;
}

function treeScore(trees, x) {
  let total = 0;
  for (const tree of trees) total += leaf(tree, x);
  return total;
}

// Top-k champions for a state: {index, champion, p}, p = softmax of the scores over the shortlist.
export function rank(model, state, k = TOP) {
  const col = columns(state, model.sim);
  const available = model.champions.map(() => true);
  for (const c of state.unavailable) available[c] = false;
  const list = shortlist(col, available, model.shortlist);
  if (!list.length) return [];
  const scores = list.map((c) => treeScore(model.trees, model.names.map((f) => Math.fround(col[f][c]))));
  const order = list.map((_, i) => i).sort((i, j) => scores[j] - scores[i] || i - j);
  const best = scores[order[0]];
  const weights = scores.map((s) => Math.exp(s - best));
  const total = weights.reduce((a, b) => a + b, 0);
  return order.slice(0, k).map((i) => ({ index: list[i], champion: model.champions[list[i]], p: weights[i] / total }));
}
