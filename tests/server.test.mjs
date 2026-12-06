import assert from "node:assert/strict";
import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";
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
  await writeFile(numbersPath, JSON.stringify({ lint: { methods: { repeat_ban: { precision: 47 } } } }));
  server = createServer({ webRoot: join(root, "web"), lintDir: dataDir, numbersPath });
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
  assert.match(body.diagnostics[0].message, /came true 47 percent of the time/);
  assert.deepEqual(body.diagnostics[0].evidence, [{ game: 1, ban: 1, step: 1 }, { game: 2, ban: 1, step: 1 }]);
});

test("POST /api/lint matches champion names regardless of case, spaces and punctuation", async () => {
  const response = await fetch(`${base}/api/lint`, { method: "POST", headers: { "content-type": "application/json" },
    body: JSON.stringify({ series: "3000378", plan: "series 3000378\ngame 3\ntop: k'sante" }) });
  assert.equal(response.status, 200);
  const body = await response.json();
  assert.equal(body.diagnostics.some((item) => item.code === "UNKNOWN_CHAMPION"), false);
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