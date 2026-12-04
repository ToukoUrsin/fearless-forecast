// The draft forecast in the browser: the features of ff/features.py and a walk over the exported LightGBM trees.
// A state is {k, is_ban, game, n_burned, unavailable, own, opp, meta, team_own, team_opp} (see ff/export.py state_doc).

const NEVER = 999;
const TOP = 5;
const TIE_BREAK = 1e-6;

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

export function availableMask(model, state) {
  const available = model.champions.map(() => true);
  for (const c of state.unavailable) available[c] = false;
  return available;
}

// The shortlist of a state and the model's probability for each, a softmax of its scores over the shortlist.
function scored(model, state) {
  const col = columns(state, model.sim);
  const list = shortlist(col, availableMask(model, state), model.shortlist);
  const scores = list.map((c) => treeScore(model.trees, model.names.map((f) => Math.fround(col[f][c]))));
  const best = Math.max(...scores);
  const weights = scores.map((x) => Math.exp(x - best));
  const total = weights.reduce((a, b) => a + b, 0);
  return { list, scores, p: weights.map((w) => w / total) };
}

// Top-k champions for a state: {index, champion, p}, p = softmax of the scores over the shortlist.
export function rank(model, state, k = TOP) {
  const { list, scores, p } = scored(model, state);
  const order = list.map((_, i) => i).sort((i, j) => scores[j] - scores[i] || i - j);
  return order.slice(0, k).map((i) => ({ index: list[i], champion: model.champions[list[i]], p: p[i] }));
}

// The model's probability per champion for a state: as in rank, 0 off the shortlist.
export function chances(model, state) {
  const { list, p } = scored(model, state);
  const out = new Float64Array(model.champions.length);
  list.forEach((c, i) => { out[c] = p[i]; });
  return out;
}

// The simple "usual plus meta" pick score per champion (ff/features.py baseline_scores): the acting team's open
// players' recency, scaled to 1 at its top, plus the last 14 days' picks and bans (state.meta.recent), likewise.
export function usualPlusMeta(model, state) {
  const own = side(state.own, model.sim);
  const usual = own.rw.map((v, c) => v + TIE_BREAK * own.share[c]);
  const recent = state.meta.recent;
  const u = Math.max(Math.max(...usual), 1e-9);
  const r = Math.max(Math.max(...recent), 1e-9);
  return usual.map((v, c) => v / u + recent[c] / r);
}

// A Plan snapshot's similarity columns ({columns, rows}, see ff/export.py similarity_columns) as a full n x n
// matrix, 0 in every other column: the snapshot's players have no games on those champions, so no affinity reads them.
export function snapshotSim(similarity) {
  const n = similarity.rows.length;
  return similarity.rows.map((row) => {
    const full = new Float64Array(n);
    similarity.columns.forEach((c, i) => { full[c] = row[i]; });
    return full;
  });
}

// Why a champion is a runner. Facts have the shape ff/export.py Reasons.facts writes for the replays:
// {player | opp_player: {name, games, last_on, recent, team?}, patch: {patch, share, games}, banned: {team, n}};
// last_on is the ISO date (YYYY-MM-DD) the player last played the champion; team is set when the player is not on
// the acting team.
const WHY_MAX_CHARS = 60;
const WHY_SECOND_MIN = 0.4;
const MIN_PATCH_GAMES = 10;
const DAY_MS = 86400000;
const DAY_MONTH = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });

// The date `days` before the ISO time asOf, as YYYY-MM-DD.
export function daysBefore(asOf, days) {
  return new Date(Date.parse(asOf) - days * DAY_MS).toISOString().slice(0, 10);
}

function bestPlayer(players, c, asOf) {
  let best = null;
  for (const p of players) if (p.counts[c] > 0 && (!best || p.recent[c] > best.recent[c])) best = p;
  return best && { name: best.name, games: best.counts[c], last_on: daysBefore(asOf, best.last[c]), recent: best.recent[c] };
}

// context: {as_of, patch, patch_games, own: {name, banned}, opp: {name, banned}}; banned = per-champion bans in
// 30 days; as_of = the ISO time the players' day counts are measured from.
export function whyFacts(state, context, c) {
  const team = state.is_ban ? context.opp : context.own;
  const player = bestPlayer(state.is_ban ? state.opp : state.own, c, context.as_of);
  const facts = {};
  if (player && state.is_ban) facts.opp_player = { ...player, team: context.opp.name };
  else if (player) facts.player = player;
  if (team && team.banned[c] > 0) facts.banned = { team: team.name, n: team.banned[c] };
  if (state.meta.pres[c] > 0) facts.patch = { patch: context.patch, share: state.meta.pres[c], games: context.patch_games };
  return facts;
}

// "Blaber (Cloud9 Kia)" for a player of the other team, "Blaber" for the acting team's own.
export function playerName(f) {
  return f.team ? `${f.name} (${f.team})` : f.name;
}

function times(n) {
  return n === 1 ? "once" : n === 2 ? "twice" : `${n} times`;
}

// "3 Oct", with the year when it is not the year of the forecast (asOf).
export function shortDate(iso, asOf) {
  const text = DAY_MONTH.format(new Date(`${iso}T00:00:00Z`));
  return asOf && iso.slice(0, 4) !== asOf.slice(0, 4) ? `${text} ${iso.slice(0, 4)}` : text;
}

const WHY = {
  player: {
    named: true,
    strength: (f) => f.recent / 1.5,
    say: (f, asOf) => `${playerName(f)} played it ${times(f.games)}, last on ${shortDate(f.last_on, asOf)}`,
  },
  opp_player: { named: true, strength: (f) => f.recent / 1.5, say: (f) => `${playerName(f)} plays it` },
  banned: { strength: (f) => f.n / 3, say: (f) => `banned against ${f.team} ${times(f.n)} in 30 days` },
  patch: {
    strength: (f) => (f.games >= MIN_PATCH_GAMES ? 0.9 * f.share : 0),
    say: (f) => `in ${Math.round(f.share * 100)}% of drafts on patch ${f.patch}`,
  },
};

// The one-line reason: the strongest fact, plus the second one when it is strong too and the line stays short.
// asOf: the ISO time of the forecast, so a date from another year carries its year.
export function whyLine(facts = {}, asOf = "") {
  const ranked = Object.entries(facts).filter(([key]) => WHY[key])
    .map(([key, f]) => ({ strength: Math.min(1, WHY[key].strength(f)), text: WHY[key].say(f, asOf), named: WHY[key].named }))
    .filter((x) => x.strength > 0).sort((a, b) => b.strength - a.strength);
  if (!ranked.length) return "";
  const [first, second] = ranked;
  let line = first.named ? first.text : first.text[0].toUpperCase() + first.text.slice(1);
  if (second && second.strength >= WHY_SECOND_MIN && line.length + second.text.length + 3 <= WHY_MAX_CHARS) {
    line += ` · ${second.text}`;
  }
  return line;
}
