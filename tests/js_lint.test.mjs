import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { fixDiagnostic, gameNames, lint, parsePlan, remainingPools, repeatBans, summary } from "../web/js/lint.js";
import { heroState } from "../web/js/lint-hero.js";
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

test("meta notes skip played games and picks already flagged for repeat bans", () => {
  const text = "series 3000378 # played through 2\ngame 1\nmid: Yone\ngame 3\njungle: Vi\nmid: Yone";
  const diagnostics = lint(text, facts);
  assert.deepEqual(diagnostics.filter((item) => item.code === "META_BAN").map((item) => item.line), [6]);
});

test("repeat bans expose their game numbers and pools show ordered open champions", () => {
  const repeated = repeatBans(facts, 3, 2);
  assert.deepEqual(repeated.get("Vi"), [1, 2]);
  assert.equal(gameNames([1, 2, 4]), "games 1, 2 and 4");
  const plan = parsePlan("series 3000378 # played through 2\ngame 3\njungle: Vi");
  const poolFacts = structuredClone(facts);
  poolFacts.teams[0].players.find((player) => player.role === "mid").pool.push({ champion: "Zoe", games: 6 });
  poolFacts.teams[0].players.push({ name: "Flex", pool: [] });
  const cloud9 = remainingPools(poolFacts, plan, 3).find((team) => team.team === "Cloud9 Kia");
  assert.deepEqual(cloud9.players.map((player) => player.role), ["top", "jungle", "mid", "bot", "support", undefined]);
  assert.deepEqual(cloud9.players.find((player) => player.role === "mid").open.slice(0, 3), [
    { champion: "Yone", games: 10 }, { champion: "Seraphine", games: 9 }, { champion: "Zoe", games: 6 },
  ]);
  assert.equal(cloud9.players.find((player) => player.role === "mid").remaining, 3);
  assert.equal(cloud9.players.find((player) => player.role === "jungle").open.some((entry) => entry.champion === "Vi"), false);
});

test("the hero explains a repeat ban, offers fixes, then settles on clean", () => {
  const text = "series 3000378 # played through 2\ngame 3\njungle: Vi\nmid: Seraphine";
  const plan = parsePlan(text);
  const diagnostics = lint(plan, facts);
  const hero = heroState({ facts, plan, diagnostics, target: 3, played: null, warned: new Set() });
  assert.equal(hero.tone, "warning");
  assert.equal(hero.text, "LYON banned Vi in games 1 and 2. Your game 3 plan still has Vi.");
  assert.equal(hero.diagnostic.fixes.length, 2);
  const fixedText = fixDiagnostic(text, hero.diagnostic, hero.diagnostic.fixes[0]);
  const fixedPlan = parsePlan(fixedText);
  assert.deepEqual(heroState({ facts, plan: fixedPlan, diagnostics: lint(fixedPlan, facts), target: 3,
    played: null, warned: new Set() }), {
    tone: "clean", text: "Plan builds: 0 errors, 0 warnings.", diagnostic: null,
  });
});

test("the hero remembers a repeat-ban outcome and prioritizes a Fearless conflict", () => {
  const warned = heroState({ facts, plan: parsePlan("series 3000378\ngame 3\njungle: Viego"), diagnostics: [],
    target: 3, played: 3, warned: new Set(["Vi"]) });
  assert.equal(warned.text, "Game 3: LYON banned Vi again.");
  const plan = parsePlan("series 3000378\ngame 1\ntop: Gnar\ngame 2\ntop: Gnar");
  const diagnostics = lint(plan, facts);
  const hero = heroState({ facts, plan, diagnostics, target: 2, played: null, warned: new Set() });
  assert.equal(hero.tone, "error");
  assert.equal(hero.text, "Gnar is already gone: Cloud9 Kia picked it in game 1. Your game 2 plan still has Gnar.");
});

test("linter series and game round-trip through the default route hash", () => {
  const hash = lintHash({ series: "3000378", game: 3 });
  assert.equal(hash, "#lint?series=3000378&game=3");
  assert.deepEqual(lintFromHash(parseHash(hash).raw), { series: "3000378", game: 3 });
});