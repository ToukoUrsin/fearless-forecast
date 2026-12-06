import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fixDiagnostic, lint, parsePlan, summary } from "../web/js/lint.js";
import { lintFromHash, lintHash, parseHash } from "../web/js/hash.js";

const facts = JSON.parse(await readFile(new URL("./fixtures/lint_lyon.json", import.meta.url), "utf8"));

test("LYON repeat ban warns on Vi but not Seraphine before game 3", () => {
  const text = "series 3000378 # played through 2\ngame 3\njungle: Vi\nmid: Seraphine";
  const diagnostics = lint(parsePlan(text), facts);
  assert.deepEqual(diagnostics.map(({ code }) => code), ["REPEAT_BAN"]);
  assert.match(diagnostics[0].message, /LYON banned Vi in phase 1 of games 1 and 2/);
  assert.equal(diagnostics[0].line, 3);
  assert.match(diagnostics[0].fixes[0].label, /Cloud9's jungle/);
});

test("a Fearless conflict names the earlier pick and its one-click fix clears it", () => {
  const text = "series 3000378\ngame 1\ntop: Gnar\ngame 2\ntop: Gnar";
  const diagnostics = lint(text, facts);
  const conflict = diagnostics.find((item) => item.code === "FEARLESS");
  assert.ok(conflict);
  assert.match(conflict.message, /already picked by Cloud9 Kia in game 1/);
  const fixed = fixDiagnostic(text, conflict, conflict.fixes[0]);
  assert.equal(lint(fixed, facts).some((item) => item.code === "FEARLESS"), false);
  assert.deepEqual(summary(diagnostics).errors, 1);
});

test("own-only Fearless permits an opposing team's earlier pick", () => {
  const ownOnly = { ...facts, fearless: "own" };
  const text = "series 3000378 # played through 2\ngame 3\ntop: Orianna";
  assert.equal(lint(text, ownOnly).some((item) => item.code === "FEARLESS"), false);
  assert.equal(lint(text, { ...facts, fearless: "both" }).some((item) => item.code === "FEARLESS"), true);
});

test("parse errors retain source line and column", () => {
  const parsed = parsePlan("series 3000378\ngame 3\nmid Ahri");
  assert.equal(parsed.diagnostics[0].line, 3);
  assert.equal(parsed.diagnostics[0].col, 1);
  assert.equal(parsed.diagnostics[0].severity, "error");
});

test("future real-game bans do not leak into a plan for game 3", () => {
  const text = "series 3000378 # played through 2\ngame 3\nmid: Seraphine";
  const diagnostics = lint(text, facts);
  assert.equal(diagnostics.some((item) => item.code === "REPEAT_BAN" && item.message.includes("Seraphine")), false);
});

test("linter series and game round-trip through the default route hash", () => {
  const hash = lintHash({ series: "3000378", game: 3 });
  assert.equal(hash, "#lint?series=3000378&game=3");
  assert.deepEqual(lintFromHash(parseHash(hash).raw), { series: "3000378", game: 3 });
});