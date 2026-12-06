import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { burnedChampions, canonicalChampion, fixDiagnostic, gameNames, lint, parsePlan, remainingPools, repeatBans, summary } from "../web/js/lint.js";
import { heroState } from "../web/js/lint-hero.js";
import { lintFromHash, lintHash, parseHash } from "../web/js/hash.js";
import { cameTrue, planHeading, seriesFormat, seriesSummary } from "../web/js/lint-walk.js";

const facts = JSON.parse(await readFile(new URL("./fixtures/lint_lyon.json", import.meta.url), "utf8"));

test("LYON repeat ban warns on Vi but not Seraphine before game 3", () => {
  const text = "series 3000378 # played through 2\ngame 3\njungle: Vi\nmid: Seraphine";
  const diagnostics = lint(parsePlan(text), facts);
  assert.deepEqual(diagnostics.map(({ code }) => code), ["REPEAT_BAN"]);
  assert.match(diagnostics[0].message, /LYON banned Vi in phase 1 of games 1 and 2/);
  assert.equal(diagnostics[0].line, 3);
  assert.match(diagnostics[0].fixes[0].label, /Cloud9's jungle/);
});

test("diagnostics sort by severity before source line", () => {
  const diagnostics = lint("series 3000378 # played through 2\ngame 3\njungle: Vi\ngame 4\ntop: Gnar", facts)
    .filter((item) => item.severity !== "info");
  assert.deepEqual(diagnostics.map(({ severity, code, line }) => ({ severity, code, line })), [
    { severity: "error", code: "FEARLESS", line: 5 },
    { severity: "warning", code: "REPEAT_BAN", line: 3 },
  ]);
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
  poolFacts.teams.reverse();
  const cloud9 = remainingPools(poolFacts, plan, 3).find((team) => team.team === "Cloud9 Kia");
  assert.equal(remainingPools(poolFacts, plan, 3)[0].team, "Cloud9 Kia");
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
  assert.deepEqual(lintFromHash(parseHash(hash).raw), { series: "3000378", game: 3, plan: "" });
});

test("champion names canonicalize punctuation and unknown names offer close fixes", () => {
  const extended = { ...facts, champions: [...facts.champions, "K'Sante"] };
  assert.equal(canonicalChampion(extended, "ksante"), "K'Sante");
  const diagnostics = lint("series 3000378\ngame 3\ntop: ksante\njungle: Wukongg", extended);
  assert.equal(diagnostics.some((item) => item.code === "UNKNOWN_CHAMPION"), true);
  const unknown = diagnostics.find((item) => item.code === "UNKNOWN_CHAMPION");
  assert.equal(unknown.line, 4);
  assert.equal(unknown.fixes[0].replacement, "jungle: Wukong");
  assert.equal(diagnostics.some((item) => item.line === 3 && item.code === "UNKNOWN_CHAMPION"), false);
});

test("played game lines are ignored and do not duplicate the real Fearless history", () => {
  const text = "series 3000378 # played through 2\ngame 1\ntop: Gnar\ngame 3\nmid: Yone";
  const diagnostics = lint(text, facts);
  assert.equal(diagnostics.some((item) => item.line === 3), false);
  assert.equal(diagnostics.some((item) => item.code === "META_BAN"), true);
});

test("out-of-range games and duplicate picks produce one precise error each", () => {
  const outOfRange = lint("series 3000378\ngame 6\nmid: UnlistedChampion", facts);
  assert.deepEqual(outOfRange.map((item) => item.code), ["GAME_RANGE"]);
  const duplicate = lint("series 3000378\ngame 3\ntop: Gnar\nmid: Gnar", facts);
  assert.deepEqual(duplicate.map((item) => [item.code, item.line]), [["DUPLICATE_PICK", 4]]);
  const role = lint("series 3000378\ngame 3\ntop: Gnar\ntop: Garen", facts);
  assert.deepEqual(role.map((item) => [item.code, item.line]), [["DUPLICATE_ROLE", 4]]);
});

test("burned champions report the first game that exhausted each pick", () => {
  const plan = parsePlan("series 3000378 # played through 2\ngame 1\ntop: Gnar\ngame 3\nmid: Ahri");
  const burned = burnedChampions(facts, plan, 3);
  assert.equal(burned.get("Gnar"), 1);
  assert.equal(burned.get("Jinx"), 2);
  assert.equal(burned.has("Ahri"), false);
});

test("repeat-ban diagnostics include action evidence and the measured rate", () => {
  const withActions = structuredClone(facts);
  withActions.games[0].actions = [
    { type: "ban", team_id: "c9", champion: "Garen" },
    { type: "ban", team_id: "lyon", champion: "Vi" },
  ];
  withActions.games[1].actions = [
    { type: "ban", team_id: "lyon", champion: "Vi" },
  ];
  const diagnostic = lint("series 3000378 # played through 2\ngame 3\njungle: Vi", withActions,
    { repeatRate: 47 }).find((item) => item.code === "REPEAT_BAN");
  assert.deepEqual(diagnostic.evidence, [{ game: 1, ban: 2, step: 2 }, { game: 2, ban: 1, step: 1 }]);
  assert.equal(diagnostic.message,
    "LYON banned Vi in phase 1 of games 1 and 2. Repeat bans like this came true 47 percent of the time.");
});

test("series walk derives formats, score, outcomes and end copy", () => {
  const bo3 = { ...facts, best_of: null, games: [{ number: 1, winner: "c9" }, { number: 2, winner: "c9" }] };
  assert.deepEqual(seriesFormat(bo3), { bestOf: 3, score: { cloud9: 2, opponent: 0 }, inferred: true,
    ended: true, endReason: "series ended 2–0" });
  const bo5 = { ...facts, best_of: 5, games: [{ winner: "c9" }, { winner: "lyon" }, { winner: "c9" }, { winner: "c9" }] };
  assert.equal(seriesFormat(bo5).bestOf, 5);
  assert.deepEqual(seriesFormat(bo5).score, { cloud9: 3, opponent: 1 });
  assert.equal(planHeading(3), "Three-game plan");
  assert.equal(planHeading(5), "Five-game plan");
  assert.deepEqual(cameTrue({ ...facts, games: [{ number: 3, teams: [
    { id: "lyon", bans: [{ champion: "Vi", phase: 1 }] },
  ] }] }, 3, ["Vi", "Ahri"]), [
    { champion: "Vi", opponent: "LYON", hit: true }, { champion: "Ahri", opponent: "LYON", hit: false },
  ]);
  assert.equal(seriesSummary(bo3), "Series ended 2–0.");
});

test("plan hashes preserve draft text and ignore a plan when the series changes", () => {
  const text = "series 3000378\ngame 3\njungle: Vi & mid: Seraphine";
  const hash = lintHash({ series: "3000378", game: 3, plan: text });
  assert.deepEqual(lintFromHash(parseHash(hash).raw), { series: "3000378", game: 3, plan: text });
  assert.deepEqual(lintFromHash({ series: "other", game: "3", plan: encodeURIComponent(text) }),
    { series: "other", game: 3, plan: "" });
});