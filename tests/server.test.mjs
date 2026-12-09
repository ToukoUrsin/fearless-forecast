import assert from "node:assert/strict";
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { createServer } from "../deploy/server.mjs";

const root = resolve(fileURLToPath(new URL("..", import.meta.url)));
let server;
let base;
let dataDir;
let numbersPath;

before(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "draft-lint-server-"));
  await cp(join(root, "tests/fixtures/lint_lyon.json"), join(dataDir, "3000378.json"));
  numbersPath = join(dataDir, "numbers.json");
  await writeFile(numbersPath, JSON.stringify({ lint: { methods: { repeat_ban: { precision: 47, warned: 1587 } },
    by_evidence: [{ k: 2, n: 2, warned: 212, came_true: 129, precision: 60.8 }], by_evidence_min: 30 },
    test: { bans: { model: { top5: 57.7 } } } }));
  server = createServer({ webRoot: join(root, "web"), lintDir: dataDir, numbersPath, dataRoot: dataDir });
  await new Promise((resolveListen) => server.listen(0, "127.0.0.1", resolveListen));
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  if (server) await new Promise((resolveClose) => server.close(resolveClose));
  if (dataDir) await rm(dataDir, { recursive: true, force: true });
});

test("POST /api/lint uses the shared engine and returns diagnostics", async () => {
  const response = await fetch(`${base}/api/lint`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ series: "3000378", plan: "series 3000378 # played through 2\ngame 3\njungle: Vi" }) });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.diagnostics[0].code, "REPEAT_BAN");
  assert.deepEqual(body.summary, { errors: 0, warnings: 1, info: 0 });
  assert.equal(body.diagnostics[0].message, "LYON banned Vi in 2 of 2 games; on 2026 data that came true 61% of the time, n=212.");
  assert.deepEqual(body.diagnostics[0].evidence, [{ game: 1, ban: 1, step: 1 }, { game: 2, ban: 1, step: 1 }]);
});

test("POST /api/lint warns NO_SERIES_STATE without a header and accepts a playedThrough field", async () => {
  const post = (payload) => fetch(`${base}/api/lint`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify(payload) });
  const bare = await (await post({ series: "3000378", plan: "series 3000378\ngame 3\njungle: Vi" })).json();
  const state = bare.diagnostics.find((item) => item.code === "NO_SERIES_STATE");
  assert.equal(state.severity, "warning");
  assert.equal(state.line, 1);
  assert.equal(bare.diagnostics.some((item) => item.code === "REPEAT_BAN"), false);
  const field = await (await post({ series: "3000378", plan: "series 3000378\ngame 3\njungle: Vi", playedThrough: 2 })).json();
  assert.equal(field.diagnostics.some((item) => item.code === "NO_SERIES_STATE"), false);
  assert.ok(field.diagnostics.some((item) => item.code === "REPEAT_BAN"));
  const header = await (await post({ series: "3000378", plan: "series 3000378 played through 0\ngame 3\njungle: Vi", playedThrough: 2 })).json();
  assert.equal(header.diagnostics.some((item) => item.code === "REPEAT_BAN"), false);
  assert.equal((await post({ series: "3000378", plan: "game 3", playedThrough: "two" })).status, 400);
  assert.equal((await post({ series: "3000378", plan: "game 3", playedThrough: 9 })).status, 400);
});

test("POST /api/lint matches champion names regardless of case, spaces and punctuation", async () => {
  const response = await fetch(`${base}/api/lint`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ series: "3000378", plan: "series 3000378\ngame 3\ntop: k'sante" }) });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.diagnostics.some((item) => item.code === "UNKNOWN_CHAMPION"), false);
});

test("POST /api/lint accepts a numeric series id", async () => {
  const response = await fetch(`${base}/api/lint`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ series: 3000378, plan: "series 3000378\ngame 3\njungle: Vi" }) });
  assert.equal(response.status, 200);
  assert.equal((await response.json()).series, "3000378");
});

test("GET /api/series/:id returns facts and unknown ids are 404", async () => {
  const response = await fetch(`${base}/api/series/3000378`);
  assert.equal(response.status, 200);
  assert.equal((await response.json()).id, "3000378");
  assert.equal((await fetch(`${base}/api/series/9999999`)).status, 404);
});

test("static files keep cache headers and unknown paths return the app 404 page", async () => {
  const index = await fetch(`${base}/`);
  assert.equal(index.status, 200);
  assert.equal(index.headers.get("cache-control"), "no-cache");
  const missing = await fetch(`${base}/not-here`);
  assert.equal(missing.status, 404);
  assert.match(await missing.text(), /this page is not on the board/);
  const internal = await fetch(`${base}/404.html`);
  assert.equal(internal.status, 404);
  assert.equal(internal.headers.get("cache-control"), "no-cache");
});

test("invalid API requests fail with a client error", async () => {
  const response = await fetch(`${base}/api/lint`, { method: "POST", headers: { "content-type": "application/json" },
    body: "not-json" });
  assert.equal(response.status, 400);
});

// Task 29: a one-tree ban reranker (a champion the opponent banned in phase 1 earlier in the series scores 1) and a
// rerank table for the LYON fixture, as ff/ban_rerank.py writes them.
const RERANK_FEATURES = ["s_p1", "s_tot", "s_last", "s_gap", "n_earlier", "sheet_rank", "pre10", "pre10_p1", "meta", "own_pool",
  "own_pool90", "own_role_hint", "t_pick10", "cand_owner_share"];

async function writeTinyRerank(dir) {
  await writeFile(join(dir, "ban_rerank.json"), JSON.stringify({ features: RERANK_FEATURES, top: 5, iterations: 1,
    trees: [{ split_feature: 0, threshold: 0.5, decision_type: "<=", default_left: true, missing_type: "None",
      left_child: { leaf_value: 0 }, right_child: { leaf_value: 1 } }] }));
  await mkdir(join(dir, "rerank"), { recursive: true });
  await writeFile(join(dir, "rerank", "3000378.json"), JSON.stringify({ series: "3000378",
    teams: { c9: { pre: { bans: {}, p1: {} }, tpick: {} }, lyon: { pre: { bans: { Karma: 3 }, p1: { Karma: 2 } }, tpick: {} } },
    games: {}, latest: { meta: { counts: { Rell: 4 }, games: 2 },
      players: { c9: [{ id: "c-mid", role: 2, pool: { Azir: 6 }, pool90: { Azir: 2 } }] } } }));
}

test("POST /api/lint adds LIKELY_BAN from the same ban reranker as the board, in place of REPEAT_BAN on that line", async () => {
  // Its own data dir: the shared server keeps linting without a reranker (REPEAT_BAN) in the other tests.
  const rerankDir = join(dataDir, "with-rerank");
  await mkdir(rerankDir, { recursive: true });
  await cp(join(root, "tests/fixtures/lint_lyon.json"), join(rerankDir, "3000378.json"));
  await writeTinyRerank(rerankDir);
  const rates = JSON.parse(await readFile(numbersPath, "utf8"));
  const rerankNumbers = join(dataDir, "numbers-rerank.json");
  rates.lint.ban_rerank = { by_rank: [{ rank: 1, n: 494, banned: 361, rate: 73.1 }] };
  await writeFile(rerankNumbers, JSON.stringify(rates));
  const rerankServer = createServer({ webRoot: join(root, "web"), lintDir: rerankDir, numbersPath: rerankNumbers, dataRoot: rerankDir });
  await new Promise((resolveListen) => rerankServer.listen(0, "127.0.0.1", resolveListen));
  const post = (plan) => fetch(`http://127.0.0.1:${rerankServer.address().port}/api/lint`, { method: "POST",
    headers: { "content-type": "application/json" }, body: JSON.stringify({ series: "3000378", plan }) }).then((response) => response.json());
  try {
    const body = await post("series 3000378 # played through 2\ngame 3\njungle: Vi");
    assert.deepEqual(body.diagnostics.map((item) => item.code), ["LIKELY_BAN"]);
    const [warning] = body.diagnostics;
    assert.equal(warning.severity, "warning");
    assert.equal(warning.message, "LYON likely bans Vi in phase 1 of game 3 (rank 1 of 5); banned in phase 1 of G1, G2. "
      + "Held out: rank-1 names were banned 73% (n=494).");
    assert.ok(warning.fixes.length > 0 && warning.fixes.every((fix) => fix.replacement.startsWith("jungle: ")));
    assert.deepEqual(Object.keys(warning).sort(), ["code", "col", "evidence", "fixes", "len", "line", "message", "severity", "source"]);
    // Before any game is played there is no list (the reranker needs an earlier game of the series).
    const early = await post("series 3000378 # played through 0\ngame 1\njungle: Vi");
    assert.equal(early.diagnostics.some((item) => item.code === "LIKELY_BAN"), false);
  } finally {
    await new Promise((resolveClose) => rerankServer.close(resolveClose));
  }
});

test("POST /api/lint lints an upcoming series from next.json", async () => {
  const lyon = JSON.parse(await readFile(join(root, "tests/fixtures/lint_lyon.json"), "utf8"));
  const own = lyon.teams.find((team) => team.name === "Cloud9 Kia");
  await writeFile(join(dataDir, "next.json"), JSON.stringify({ id: "next", date: "2026-10-13", cloud9: own.id, champions: lyon.champions,
    fearless: "both", meta_bans: [], teams: [own, { id: "lyon", name: "LYON", players: [] }] }));
  const post = (series, plan) => fetch(`${base}/api/lint`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ series, plan }) }).then((response) => response.json());
  const body = await post("next", "series next vs LYON\ngame 1\nmid: Azir\ngame 2\nmid: Azir");
  assert.deepEqual(body.diagnostics.map((item) => item.code), ["DUPLICATE_PICK"]);
  const typo = await post("next-lyon", "series next vs LYNO\ngame 1");
  assert.equal(typo.diagnostics[0].code, "PLAN_SERIES");
  assert.match(typo.diagnostics[0].message, /did you mean LYON\?/);
});

test("POST /api/lint takes a whole .draft file as text/plain and {series, text} as an alias of {series, plan}", async () => {
  const plan = "series 3000378 # played through 2\ngame 3\njungle: Vi";
  const plain = await fetch(`${base}/api/lint`, { method: "POST", headers: { "content-type": "text/plain; charset=utf-8" }, body: plan });
  assert.equal(plain.status, 200);
  const body = await plain.json();
  assert.equal(body.series, "3000378");
  assert.equal(body.diagnostics[0].code, "REPEAT_BAN");
  const alias = await (await fetch(`${base}/api/lint`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ series: "3000378", text: plan }) })).json();
  assert.deepEqual(alias.diagnostics, body.diagnostics);
  const headless = await fetch(`${base}/api/lint`, { method: "POST", headers: { "content-type": "text/plain" }, body: "game 3\njungle: Vi" });
  assert.equal(headless.status, 400);
  assert.match((await headless.json()).error, /start it with 'series <id>'/);
});

test("POST /api/lint reads games recorded by hand, and a 'series next vs' plan is linted as the upcoming series", async () => {
  const lyon = JSON.parse(await readFile(join(root, "tests/fixtures/lint_lyon.json"), "utf8"));
  const own = lyon.teams.find((team) => team.name === "Cloud9 Kia");
  await writeFile(join(dataDir, "next.json"), JSON.stringify({ id: "next", date: "2026-10-13", cloud9: own.id, champions: lyon.champions,
    fearless: "both", meta_bans: [], teams: [own, { id: "lyon", name: "LYON", players: [] }] }));
  const plan = "series next vs LYON played through 2\ngame 1 # played\nLYON bans: Vi\nmid: Azir\ngame 2 # played\nLYON bans: Vi\n"
    + "LYON picks: Orianna\ngame 3\njungle: Vi\nmid: Orianna";
  const response = await fetch(`${base}/api/lint`, { method: "POST", headers: { "content-type": "text/plain" }, body: plan });
  const body = await response.json();
  assert.equal(body.series, "next");
  assert.deepEqual(body.diagnostics.map((item) => [item.code, item.line]), [["FEARLESS", 10], ["REPEAT_BAN", 9]]);
  const typedOver = await (await fetch(`${base}/api/lint`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ series: "3000378", plan }) })).json();
  assert.deepEqual(typedOver.diagnostics.map((item) => item.code), ["FEARLESS", "REPEAT_BAN"]);
});
