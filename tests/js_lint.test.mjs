import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { burnedChampions, canonicalChampion, championNames, fixDiagnostic, gameNames, lint, parsePlan, poolRunway, remainingPools, repeatBans, seriesBestOf, summary } from "../web/js/lint.js";
import { heroState } from "../web/js/lint-hero.js";
import { lintFromHash, lintHash, parseHash } from "../web/js/hash.js";
import { cameTrue, planHeading, seriesFormat, seriesSummary } from "../web/js/lint-walk.js";
import { markPlayed, recordGameText, restorePlayed, setPickText, withHeader } from "../web/js/lint-text.js";
import { fillGame } from "../web/js/lint-fill.js";
import { access } from "node:fs/promises";
import { seriesState } from "../web/js/lint.js";
import { banSheet, likelyBansFor, planLikelyBans, prepareRerank, rerankHeadline, rerankRows } from "../web/js/ban-rerank.js";
import { likelyBanMessage } from "../web/js/lint.js";
import { applyPoolLines, bestSimpleList, poolLabel, repeatRateText, runwayRateText } from "../web/js/lint.js";
import { clampPlayed, lintNext, nextSeriesFacts, opponentHabit, pressureBans, recordedScope, suggestChampions } from "../web/js/lint.js";

const facts = JSON.parse(await readFile(new URL("./fixtures/lint_lyon.json", import.meta.url), "utf8"));
const realLint = await access(new URL("../web/data/lint/3000374.json", import.meta.url)).then(() => true, () => false);

test("LYON repeat ban warns on Vi but not Seraphine before game 3", () => {
  const text = "series 3000378 # played through 2\ngame 3\njungle: Vi\nmid: Seraphine";
  const diagnostics = lint(parsePlan(text), facts);
  assert.deepEqual(diagnostics.map(({ code }) => code), ["REPEAT_BAN"]);
  assert.match(diagnostics[0].message, /^LYON banned Vi in 2 of 2 games/);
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
  const text = "series 3000378 # played through 1\ngame 1\ntop: Gnar\ngame 2\ntop: Gnar";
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
  assert.equal(cloud9.players.find((player) => player.role === "mid").remaining, 5);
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
    tone: "clean", text: "No likely bans, repeat bans or Fearless conflicts in this plan.", diagnostic: null,
  });
});

test("the hero remembers a repeat-ban outcome and prioritizes a Fearless conflict", () => {
  const warned = heroState({ facts, plan: parsePlan("series 3000378\ngame 3\njungle: Viego"), diagnostics: [],
    target: 3, played: 3, warned: new Set(["Vi"]) });
  assert.equal(warned.text, "Game 3: LYON banned Vi again.");
  const plan = parsePlan("series 3000378 # played through 1\ngame 1\ntop: Gnar\ngame 2\ntop: Gnar");
  const diagnostics = lint(plan, facts);
  const hero = heroState({ facts, plan, diagnostics, target: 2, played: null, warned: new Set() });
  assert.equal(hero.tone, "error");
  assert.equal(hero.text, "Gnar is already gone: Cloud9 Kia picked it in game 1. Your game 2 plan still has Gnar.");
});

test("linter series and game round-trip through the default route hash", () => {
  const hash = lintHash({ series: "3000378", game: 3 });
  assert.equal(hash, "#lint?series=3000378&game=3");
  assert.deepEqual(lintFromHash(parseHash(hash).raw), { series: "3000378", game: 3, plan: "" });
  assert.equal(lintFromHash({ series: "3000378", game: "1" }).game, 1);
  const largeHash = lintHash({ series: "3000378", game: 1, plan: "x".repeat(4097) });
  assert.equal(largeHash.includes("plan="), false);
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
  const outOfRange = lint("series 3000378 # played through 0\ngame 6\nmid: UnlistedChampion", facts);
  assert.deepEqual(outOfRange.map((item) => item.code), ["GAME_RANGE"]);
  const duplicate = lint("series 3000378 # played through 0\ngame 3\ntop: Gnar\nmid: Gnar", facts);
  assert.deepEqual(duplicate.map((item) => [item.code, item.line]), [["DUPLICATE_PICK", 4]]);
  const role = lint("series 3000378 # played through 0\ngame 3\ntop: Gnar\ntop: Garen", facts);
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
  assert.equal(diagnostic.message, "LYON banned Vi in 2 of 2 games; on 2026 data repeat-ban warnings came true 47% of the time.");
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

test("the current roster is known even when a champion is absent from series facts", () => {
  for (const champion of ["Akshan", "Bel'Veth", "Briar", "Evelynn", "Fizz", "Heimerdinger", "Illaoi", "Katarina",
    "Kayle", "Kayn", "Master Yi", "Nunu & Willump", "Rengar", "Samira", "Shaco", "Teemo", "Vel'Koz"]) {
    assert.ok(championNames(facts).includes(champion), champion);
    assert.equal(lint(`series ${facts.id}\ngame 3\ntop: ${champion}`, facts).some((item) => item.code === "UNKNOWN_CHAMPION"), false);
  }
});

test("best-of-three plans reject games four and five without linting their picks", () => {
  const bo3 = { ...facts, best_of: 3 };
  assert.equal(seriesBestOf(bo3), 3);
  const diagnostics = lint(`series ${facts.id} # played through 0\ngame 4\ntop: Pikachu`, bo3);
  assert.deepEqual(diagnostics.map(({ code }) => code), ["GAME_RANGE"]);
  assert.match(diagnostics[0].message, /outside this best-of-3/);
});

test("plans without played-through are explicitly treated as unplayed and played edits are noted", () => {
  const noHeader = lint(`series ${facts.id}\ngame 1\ntop: Gnar`, facts);
  const state = noHeader.find((item) => item.code === "NO_SERIES_STATE");
  assert.equal(state.severity, "warning");
  assert.equal(state.line, 1);
  assert.equal(state.message, "No 'played through' line: every game is read as planned, so real bans and Fearless picks are not checked. Add 'series 3000378 played through N'.");
  assert.equal(noHeader.some((item) => item.code === "PLAN_SERIES"), false);
  const edited = lint(`series ${facts.id} # played through 1\ngame 1\ntop: Ahri`, facts);
  assert.ok(edited.some((item) => item.code === "PLAYED_EDIT" && item.severity === "info"));
});

test("champion names without Latin letters are unknown but never duplicate picks", () => {
  const diagnostics = lint(`series ${facts.id} # played through 0\ngame 3\ntop: 日本語\nmid: 日本語`, facts);
  assert.deepEqual(diagnostics.map(({ code }) => code), ["UNKNOWN_CHAMPION", "UNKNOWN_CHAMPION"]);
});

test("oversized plans return one size diagnostic before parsing their lines", () => {
  const tooManyLines = `series ${facts.id}\n${Array(200).fill("# note").join("\n")}`;
  assert.deepEqual(lint(tooManyLines, facts).map(({ code }) => code), ["PLAN_SIZE"]);
  assert.deepEqual(lint(`series ${facts.id}\n# ${"x".repeat(20 * 1024)}`, facts).map(({ code }) => code), ["PLAN_SIZE"]);
});

test("text helpers restore only played blocks and preserve out-of-range lines", () => {
  const text = `series ${facts.id} # played through 1\ngame 0\nrole: note\ngame 1\ntop: Ahri\ngame 9\ntop: Jax`;
  const restored = restorePlayed(text, facts, 1);
  assert.equal(restored.changed, true);
  assert.match(restored.text, /game 0\nrole: note\ngame 1\ntop: Gnar\ngame 9\ntop: Jax/);
  assert.equal(restored.text.indexOf("game 0") < restored.text.indexOf("game 1"), true);
  assert.equal(restored.text.indexOf("game 1") < restored.text.indexOf("game 9"), true);
});

test("board picks edit their line in place and preserve unusual game blocks", () => {
  const text = `series ${facts.id}\ngame 0\ntop: Jax\ngame 3\n# keep this\njungle: Vi\ngame 9\nmid: Ahri`;
  const changed = setPickText(text, 3, "jungle", "Sejuani");
  assert.equal(changed, text.replace("jungle: Vi", "jungle: Sejuani"));
  const inserted = setPickText(text, 3, "mid", "Yone");
  // A new pick line keeps role order: mid goes after jungle, not straight under the header.
  assert.match(inserted, /game 0\ntop: Jax\ngame 3\n# keep this\njungle: Vi\nmid: Yone\ngame 9\nmid: Ahri/);
  assert.match(setPickText(inserted, 3, "top", "Gnar"), /game 3\n# keep this\ntop: Gnar\njungle: Vi\nmid: Yone/);
  assert.match(setPickText(`series ${facts.id}\ngame 4\nsupport: Leona`, 4, "bot", "Varus"), /game 4\nbot: Varus\nsupport: Leona/);
});

test("fix labels use singular for one game and payoff heroes include the cumulative tally", () => {
  const oneGamePool = structuredClone(facts);
  oneGamePool.teams.find((team) => team.name === "Cloud9 Kia").players.find((player) => player.role === "top")
    .pool = [{ champion: "Garen", games: 1 }];
  const labels = lint(`series ${facts.id} # played through 1\ngame 1\ntop: Gnar\ngame 2\ntop: Gnar`, oneGamePool)
    .find((item) => item.code === "FEARLESS").fixes.map((fix) => fix.label);
  assert.ok(labels.includes("Swap to Garen (1 stage game for Thanatos; 4 top games league-wide in 2026)"), labels.join(" | "));
  assert.ok(labels.includes("Swap to Renekton (0 stage games for Thanatos; 18 top games league-wide in 2026)"), labels.join(" | "));
  const payoff = heroState({ facts, plan: parsePlan(`series ${facts.id}\ngame 3\njungle: Vi`), diagnostics: [], target: 4,
    played: 3, warned: new Set(["Vi"]), walked: [{ game: 3, results: [{ champion: "Vi", hit: true }] }] });
  assert.equal(payoff.text, "Game 3: LYON banned Vi again. 1 of 1 ban warnings came true.");
});
test("POOL_RUNWAY warns when the plan leaves a player one champion, on the line that used the second-to-last", () => {
  const text = "series 3000378 # played through 2\ngame 3\njungle: Viego\ngame 4\njungle: Sejuani\ntop: Skarner";
  const runway = lint(text, facts).filter((item) => item.code === "POOL_RUNWAY");
  assert.equal(runway.length, 1);
  assert.equal(runway[0].line, 6);
  assert.equal(runway[0].severity, "warning");
  assert.equal(runway[0].message, "If this plan holds, Blaber has 1 jungler left for game 5: Wukong (2 games). "
    + "Vi is repeat-banned; Viego, Sejuani, Skarner are used in games 3 and 4.");
  assert.match(runway[0].fixes[0].label, /^Swap to Renekton \(Cloud9's top, 6 games\)/);
  const fixed = fixDiagnostic(text, runway[0], runway[0].fixes[0]);
  assert.equal(lint(fixed, facts).some((item) => item.code === "POOL_RUNWAY"), false);
  const rows = poolRunway(facts, parsePlan(text));
  assert.deepEqual(rows.map((row) => row.game), [3, 4, 5]);
  assert.deepEqual(rows.map((row) => row.players.find((player) => player.role === "jungle").left), [4, 3, 1]);
});

test("POOL_RUNWAY at zero sits on the plan line that used the second-to-last option", () => {
  const text = "series 3000378 # played through 2\ngame 3\njungle: Viego\ngame 4\njungle: Sejuani\ntop: Skarner\nmid: Wukong";
  const runway = lint(text, facts).filter((item) => item.code === "POOL_RUNWAY");
  assert.equal(runway.length, 1);
  assert.equal(runway[0].line, 6);
  assert.match(runway[0].message, /^If this plan holds, Blaber has 0 junglers left for game 5\. Vi is repeat-banned; /);
});

test("swaps rank champions the plan already uses in another game last and say so", () => {
  const text = "series 3000378 # played through 1\ngame 2\ntop: Gnar\ngame 3\ntop: Renekton";
  const conflict = lint(text, facts).find((item) => item.code === "FEARLESS");
  assert.match(conflict.fixes[0].label, /^Swap to Garen/);
  assert.equal(conflict.fixes.at(-1).label, "Swap to Renekton (Cloud9's top, 6 games; also in your game 3 plan)");
});

test("a champion repeated only inside the plan reads as the plan, not as history", () => {
  const diagnostics = lint("series 3000378 # played through 2\ngame 3\nmid: Azir\ngame 4\nmid: Azir", facts);
  const duplicate = diagnostics.find((item) => item.line === 5 && item.severity === "error");
  assert.equal(duplicate.code, "DUPLICATE_PICK");
  assert.equal(duplicate.message, "Azir is also in your game 3 plan.");
  assert.equal(diagnostics.some((item) => /already picked by/.test(item.message)), false);
});

test("remaining pool counts never go up from one game column to the next", () => {
  const plan = parsePlan("series 3000378 # played through 3\ngame 4\nmid: Yone");
  const counts = [4, 5].map((game) => remainingPools(facts, plan, game)
    .flatMap((team) => team.players.map((player) => player.remaining)));
  counts[1].forEach((count, index) => assert.ok(count <= counts[0][index], `${index}: ${counts[0][index]} -> ${count}`));
  const loki = (game) => remainingPools(facts, parsePlan("series 3000378 # played through 3"), game)[0].players
    .find((player) => player.role === "mid").remaining;
  assert.ok(loki(5) <= loki(4));
});

test("a repeat-ban message without a measured rate never claims zero percent", () => {
  const [warning] = lint("series 3000378 # played through 2\ngame 3\njungle: Vi", facts);
  assert.match(warning.message, /Plan for it gone\.$/);
});

test("restoring an unchanged played block keeps its blank lines, so no edit is reported", () => {
  const text = `series ${facts.id} # played through 1\n\ngame 1 # played · real draft\ntop: Gnar\n\ngame 2\nmid: Ahri`;
  assert.deepEqual(restorePlayed(text, facts, 1), { text, changed: false });
});

test("the hero leads with a runway warning when the planned game itself is clean", () => {
  const text = "series 3000378 # played through 2\ngame 3\njungle: Viego\ngame 4\njungle: Sejuani\ntop: Skarner";
  const plan = parsePlan(text);
  const hero = heroState({ facts, plan, diagnostics: lint(plan, facts), target: 3, played: null, warned: new Set() });
  assert.equal(hero.tone, "warning");
  assert.match(hero.text, /^If this plan holds, Blaber has 1 jungler left for game 5/);
  assert.equal(hero.diagnostic.code, "POOL_RUNWAY");
});

const evidenceRates = {
  methods: { repeat_ban: { warned: 1587, came_true: 743, precision: 46.8 } },
  by_evidence: [{ k: 2, n: 2, warned: 212, came_true: 129, precision: 60.8 }, { k: 3, n: 4, warned: 12, came_true: 5, precision: 41.7 }],
  by_evidence_min: 30,
};

test("REPEAT_BAN quotes its own k-of-n bucket when it has 30+ warnings, else the overall rate", () => {
  const [warning] = lint("series 3000378 # played through 2\ngame 3\njungle: Vi", facts, { rates: evidenceRates });
  assert.equal(warning.message, "LYON banned Vi in 2 of 2 games; on 2026 data that came true 61% of the time, n=212.");
  assert.equal(repeatRateText(evidenceRates, null, 3, 4), "; on 2026 data repeat-ban warnings came true 47% of the time, n=1,587.");
  assert.equal(repeatRateText(null, null, 2, 2), ". Plan for it gone.");
});

test("the API's playedThrough option stands in only when the plan has no header", () => {
  const bare = lint("game 3\njungle: Vi", facts, { playedThrough: 2 });
  assert.equal(bare.some((item) => item.code === "NO_SERIES_STATE"), false);
  assert.ok(bare.some((item) => item.code === "REPEAT_BAN"));
  const header = parsePlan("series 3000378 # played through 1\ngame 3\njungle: Vi", { playedThrough: 2 });
  assert.equal(header.playedThrough, 1);
  assert.equal(parsePlan("series 3000378 played through 2").playedThrough, 2);
});

test("pool lines add champions to the runway and swaps, and unknown names suggest a fix", () => {
  const plan = parsePlan("series 3000378 # played through 2\npool Zven: Lulu, Nami\ngame 3\nbot: Jinx");
  assert.equal(plan.pools.length, 1);
  const { facts: scoped, diagnostics } = applyPoolLines(facts, plan);
  assert.deepEqual(diagnostics, []);
  const zven = scoped.teams[0].players.find((player) => player.name === "Zven");
  assert.ok(zven.pool.some((entry) => entry.champion === "Lulu" && entry.listed));
  assert.equal(poolLabel({ champion: "Lulu", games: 0, listed: true }), "pool line");
  assert.equal(poolLabel({ champion: "Lulu", games: 1 }), "1 stage game");
  const bad = lint("series 3000378 # played through 2\npool Zvn: Lulu\npool Zven: Lullu", facts)
    .filter((item) => item.code === "PLAN_SYNTAX");
  assert.equal(bad.length, 2);
  assert.match(bad[0].message, /Unknown player Zvn in a pool line; did you mean Zven\?/);
  assert.equal(bad[0].fixes[0].replacement, "pool Zven: Lulu");
  assert.match(bad[1].message, /Unknown champion Lullu in a pool line; did you mean Lulu\?/);
  assert.equal(bad[1].line, 3);
});

test("swaps stay in role: the player's pool first, then the league's role meta, never a thin off-role pick", () => {
  const thin = structuredClone(facts);
  thin.teams.find((team) => team.name === "Cloud9 Kia").players.find((player) => player.role === "bot").pool = [
    { champion: "Jinx", games: 12 }, { champion: "Kai'Sa", games: 2 }, { champion: "Ashe", games: 1 },
    { champion: "Corki", games: 1 }, { champion: "Cassiopeia", games: 1 }, { champion: "Viktor", games: 1 }];
  const swaps = (text) => lint(text, thin).find((item) => item.code === "FEARLESS").fixes.map((fix) => fix.label);
  assert.deepEqual(swaps(`series ${facts.id} # played through 2\ngame 3\nbot: Jinx`), [
    "Swap to Kai'Sa (Cloud9's bot, 2 games)", "Swap to Ezreal (0 stage games for Zven; 41 bot games league-wide in 2026)",
    "Swap to Varus (0 stage games for Zven; 25 bot games league-wide in 2026)", "Swap to Ashe (1 stage game for Zven; 12 bot games league-wide in 2026)"]);
  const listed = swaps(`series ${facts.id} # played through 2\npool Zven: Corki\ngame 3\nbot: Jinx`);
  assert.equal(listed[1], "Swap to Corki (Cloud9's bot, 1 stage game, pool line)");
  assert.equal(listed.some((label) => /Cassiopeia|Viktor/.test(label)), false);
  const later = swaps(`series ${facts.id} # played through 2\ngame 3\nbot: Jinx\ngame 4\nbot: Ezreal`);
  assert.equal(later.at(-1), "Swap to Ezreal (0 stage games for Zven; 41 bot games league-wide in 2026; also in your game 4 plan)");
});

test("POOL_RUNWAY quotes the measured off-pool rate only with 30+ warnings in the backtest", () => {
  const text = "series 3000378 # played through 2\ngame 3\njungle: Viego\ngame 4\njungle: Sejuani\ntop: Skarner";
  const runway = (rates) => lint(text, facts, { rates }).find((item) => item.code === "POOL_RUNWAY").message;
  const measured = { runway: { warned: 1234, off_pool: 900, precision: 72.9, min_warnings: 30 } };
  assert.match(runway(measured), /games 3 and 4\. In 2026 games where a player was down to 1 or 0, they went off-pool \(a champion they had under 2 stage games on\) 73% of the time, n=1,234\.$/);
  assert.equal(runwayRateText(measured), " In 2026 games where a player was down to 1 or 0, they went off-pool (a champion they had under 2 stage games on) 73% of the time, n=1,234.");
  assert.equal(runwayRateText({ runway: { ...measured.runway, warned: 29 } }), "");
  assert.match(runway({ runway: { ...measured.runway, warned: 29 } }), /games 3 and 4\.$/);
  assert.equal(runwayRateText(null), "");
});

test("a line that is not a plan line gives one diagnostic, not a second 'Add a series header' on the same spot", () => {
  assert.deepEqual(parsePlan("hello world").diagnostics.map(({ code, line, col }) => ({ code, line, col })),
    [{ code: "PLAN_SYNTAX", line: 1, col: 1 }]);
  const diagnostics = lint("hello world", facts);
  assert.deepEqual(diagnostics.map(({ code, line }) => [code, line]), [["PLAN_SYNTAX", 1]]);
  assert.equal(diagnostics[0].message, "Expected a series header, game N, or role: Champion.");
  assert.deepEqual(parsePlan("game 3\njungle: Vi").diagnostics.map(({ code, line }) => [code, line]), [["PLAN_SYNTAX", 1]]);
});

test("the best simple list is the comparison list that came true most often", () => {
  assert.deepEqual(bestSimpleList({ meta: { precision: 31.8, came_true: 504 }, own_last10: { precision: 31.6 }, union: { precision: 33.4, came_true: 530 } }),
    { key: "union", label: "meta + last-10 union", precision: 33.4, came_true: 530 });
  assert.equal(bestSimpleList({}), null);
});

test("OFF_ROLE notes a champion with fewer than 2 games in the planned role", () => {
  const roles = structuredClone(facts);
  roles.champions.push("Kalista");
  roles.champion_roles = { Kalista: { bot: 9 }, Jinx: { bot: 12 } };
  const diagnostics = lint("series 3000378 # played through 2\ngame 3\nsupport: Kalista\nbot: Jinx", roles);
  const note = diagnostics.find((item) => item.code === "OFF_ROLE");
  assert.equal(note.severity, "info");
  assert.equal(note.message, "Kalista has 0 support games in the data.");
  assert.equal(note.line, 3);
  assert.equal(diagnostics.filter((item) => item.code === "OFF_ROLE").length, 1);
});

test("restoring played picks never adds a header; only withHeader writes one", () => {
  const text = "game 1\ntop: Ahri\n# my note\ngame 3\njungle: Vi";
  const restored = restorePlayed(text, facts, 1);
  assert.equal(restored.text.split("\n").length, text.split("\n").length);
  assert.equal(/^series/m.test(restored.text), false);
  assert.match(restored.text, /game 1\ntop: Gnar\n# my note/);
  assert.equal(withHeader(text, facts, 2).split("\n")[0], "series 3000378 # played through 2");
  assert.equal(withHeader("series 3000378 # played through 1\ngame 3", facts, 2), "series 3000378 # played through 2\ngame 3");
});

test("the hero counts errors and warnings when the plan has errors", () => {
  const state = heroState({ facts, plan: parsePlan("series 3000378 # played through 2"), diagnostics: [
    { severity: "error", code: "PLAN_SYNTAX", line: 1, col: 1, len: 1, message: "x", fixes: [] },
    { severity: "error", code: "PLAN_SYNTAX", line: 2, col: 1, len: 1, message: "y", fixes: [] }], target: 3, played: 2 });
  assert.match(state.text, /^Plan has 2 errors, 0 warnings\./);
});


// Task 25: bans in plans, PLAYED_THROUGH, upcoming series, pressure bans, role order, played markers.

test("bans lines parse with columns and flag a ban on a champion Fearless already took out", () => {
  const text = "series 3000378 # played through 2\ngame 3\nbans: Gnar, Vi\njungle: Viego";
  const plan = parsePlan(text);
  assert.deepEqual(plan.games[0].bans.map(({ champion, line, col }) => [champion, line, col]), [["Gnar", 3, 7], ["Vi", 3, 13]]);
  const wasted = lint(plan, facts).filter((item) => item.code === "WASTED_BAN");
  assert.equal(wasted.length, 1);
  assert.equal(wasted[0].severity, "warning");
  assert.deepEqual([wasted[0].line, wasted[0].col, wasted[0].len], [3, 7, 4]);
  assert.match(wasted[0].message, /^Gnar is already out of this series for LYON: Cloud9 Kia picked it in game 1/);
});

test("duplicate, unknown, picked and sixth bans are errors with fixes where one exists", () => {
  const duplicate = lint("series 3000378 # played through 2\ngame 3\nbans: Vi, vi", facts).find((item) => item.code === "DUPLICATE_BAN");
  assert.equal(duplicate.message, "Vi is banned twice in game 3.");
  assert.equal(duplicate.fixes[0].replacement, "bans: Vi");
  const unknown = lint("series 3000378 # played through 2\ngame 3\nbans: Vee", facts).find((item) => item.code === "UNKNOWN_CHAMPION");
  assert.match(unknown.message, /^Vee is not a known champion; did you mean /);
  assert.ok(unknown.fixes.some((fix) => fix.replacement === "bans: Vi"), JSON.stringify(unknown.fixes));
  const both = lint("series 3000378 # played through 2\ngame 3\nbans: Azir\nmid: Azir", facts).find((item) => item.code === "BAN_PICK");
  assert.equal(both.message, "Azir is in your game 3 bans and picks.");
  const many = lint("series 3000378 # played through 2\ngame 3\nbans: Vi, Ahri, Yone, Azir, Taliyah, Lulu", facts)
    .filter((item) => item.code === "TOO_MANY_BANS");
  assert.equal(many.length, 1);
  assert.equal(many[0].message, "Game 3 lists 6 bans; a team bans 5 per game.");
});

test("PLAYED_THROUGH past the series' real games is an error and the plan is read as played through the real ones", () => {
  const text = "series 3000378 # played through 5\ngame 5\nmid: Azir";
  const diagnostics = lint(text, facts);
  const error = diagnostics.find((item) => item.code === "PLAYED_THROUGH");
  assert.equal(error.severity, "error");
  assert.equal(error.message, "Played through 5, but this series has 4 real games in the data; games after 4 are read as planned.");
  assert.equal(error.fixes[0].replacement, "series 3000378 # played through 4");
  assert.equal(diagnostics.some((item) => item.code === "PLAYED_EDIT"), false);
  assert.equal(clampPlayed(parsePlan(text), facts).playedThrough, 4);
  assert.equal(lint(fixDiagnostic(text, error, error.fixes[0]), facts).some((item) => item.code === "PLAYED_THROUGH"), false);
});

function withLyonPools() {
  const copy = structuredClone(facts);
  copy.teams.find((team) => team.name === "LYON").players = [
    { id: "l-mid", name: "Saint", role: "mid", pool: [{ champion: "Orianna", games: 5 }, { champion: "Syndra", games: 4 }, { champion: "Ahri", games: 3 }] },
    { id: "l-top", name: "Dhokla", role: "top", pool: [{ champion: "Jax", games: 6 }, { champion: "Garen", games: 4 }, { champion: "Renekton", games: 2 }] },
  ];
  return copy;
}

test("PRESSURE_BAN suggests banning an opponent player's last pool champion and its fix adds the bans line", () => {
  const lyon = withLyonPools();
  const text = "series 3000378 # played through 2\ngame 3\njungle: Viego";
  const pressure = lint(text, lyon).filter((item) => item.code === "PRESSURE_BAN");
  assert.equal(pressure.length, 1);
  assert.equal(pressure[0].severity, "info");
  assert.equal(pressure[0].champion, "Ahri");
  assert.match(pressure[0].message, /^Ban Ahri in game 3: LYON's mid laner Saint has 1 pool champion left for game 3, Ahri \(3 games\)\. Orianna, Syndra are used in games 1 and 2\./);
  const fixed = fixDiagnostic(text, pressure[0], pressure[0].fixes[0]);
  assert.equal(fixed, "series 3000378 # played through 2\ngame 3\nbans: Ahri\njungle: Viego");
  assert.equal(lint(fixed, lyon).some((item) => item.code === "PRESSURE_BAN" && item.game === 3), false);
  assert.deepEqual([...pressureBans(lyon, text).keys()], [3]);
  const withBans = lint("series 3000378 # played through 2\ngame 3\nbans: Vi", lyon).find((item) => item.code === "PRESSURE_BAN");
  assert.equal(withBans.line, 3);
  assert.deepEqual(withBans.fixes, [{ label: "Add Ahri to game 3 bans", replacement: "bans: Vi, Ahri" }]);
});

test("WASTED_BAN offers the opponent's last pool champion first", () => {
  const wasted = lint("series 3000378 # played through 2\ngame 3\nbans: Orianna", withLyonPools()).find((item) => item.code === "WASTED_BAN");
  assert.match(wasted.message, /LYON picked it in game 1/);
  assert.match(wasted.fixes[0].label, /^Ban Ahri instead \(LYON's mid Saint, 3 games, last pool champion\)$/);
  assert.equal(wasted.fixes[0].replacement, "bans: Ahri");
});

test("WASTED_BAN never suggests banning a champion the same game's plan picks", () => {
  const wasted = lint("series 3000378 # played through 2\ngame 3\nbans: Orianna\nmid: Ahri", withLyonPools()).find((item) => item.code === "WASTED_BAN");
  assert.ok(wasted.fixes.length > 0);
  assert.ok(wasted.fixes.every((fix) => !/^Ban Ahri /.test(fix.label)), JSON.stringify(wasted.fixes));
});

function nextDoc() {
  const lyon = withLyonPools().teams.find((team) => team.name === "LYON");
  lyon.habit = { series: 3, by_game: [{ game: 1, games: 3, bans: [{ champion: "Vi", count: 3 }, { champion: "Ahri", count: 1 }] }] };
  const own = facts.teams.find((team) => team.name === "Cloud9 Kia");
  return { id: "next", date: "2026-10-13", cloud9: own.id, champions: facts.champions, fearless: "both", meta_bans: [],
    teams: [own, lyon, { id: "tl", name: "Team Liquid Alienware", players: [] }] };
}

test("an upcoming series lints against the named team with did-you-mean on a typo", () => {
  const doc = nextDoc();
  const typo = lintNext("series next vs LYNO\ngame 1\nmid: Azir", doc);
  assert.equal(typo[0].code, "PLAN_SERIES");
  assert.equal(typo[0].message, "No 2026 team called LYNO; did you mean LYON?");
  assert.equal(typo[0].fixes[0].replacement, "series next vs LYON");
  const plan = "series next vs LYON\ngame 1\nmid: Azir\ngame 2\nmid: Azir";
  const diagnostics = lintNext(plan, doc);
  assert.deepEqual(diagnostics.map((item) => item.code).filter((code) => code !== "PRESSURE_BAN"), ["DUPLICATE_PICK"]);
  assert.equal(diagnostics.some((item) => item.code === "NO_SERIES_STATE"), false);
  const resolved = nextSeriesFacts(doc, "team liquid");
  assert.equal(resolved.facts.teams[1].name, "Team Liquid Alienware");
  assert.equal(resolved.facts.games.length, 0);
  const lyon = nextSeriesFacts(doc, "LYON").facts;
  assert.deepEqual(opponentHabit(lyon, 1), { series: 3, games: 3, bans: [{ champion: "Vi", count: 3 }, { champion: "Ahri", count: 1 }] });
  assert.equal(opponentHabit(lyon, 2), null);
  assert.match(lintNext("series next vs LYON # played through 1\ngame 2", doc).find((item) => item.code === "PLAYED_THROUGH").message,
    /an upcoming series has no real games yet/);
});

test("an upcoming series' plan survives the URL hash", () => {
  const text = "series next vs LYON\ngame 1\nmid: Azir";
  assert.equal(lintFromHash({ series: "next-lyon", game: "1", plan: encodeURIComponent(text) }).plan, text);
  assert.equal(lintFromHash({ series: "3000378", game: "1", plan: encodeURIComponent(text) }).plan, "");
});

test("markPlayed adds the real-draft marker to played game headers without a comment", () => {
  const text = "series 3000378 # played through 4\ngame 1 # played · real draft\ntop: Gnar\ngame 3\nmid: Azir\ngame 4 # mine\ngame 5";
  assert.equal(markPlayed(text, 4), "series 3000378 # played through 4\ngame 1 # played · real draft\ntop: Gnar\ngame 3 # played · real draft\nmid: Azir\ngame 4 # mine\ngame 5");
});

test("matchday: games recorded by hand in an upcoming series feed REPEAT_BAN, FEARLESS and PRESSURE_BAN", () => {
  const doc = nextDoc();
  const text = "series next vs LYON played through 2\ngame 1 # played\nbans: Ahri\nLYON bans: Vi, Seraphine, Rakan\nmid: Azir\n"
    + "LYON picks: Orianna\ngame 2 played\nLYON bans: Vi\nLYON picks: Syndra\ngame 3\njungle: Vi\nmid: Orianna";
  const plan = parsePlan(text);
  assert.equal(plan.seriesId, "next");
  assert.equal(plan.next.team, "LYON");
  const diagnostics = lintNext(plan, doc);
  const codes = diagnostics.map((item) => item.code);
  assert.ok(codes.includes("FEARLESS"), codes.join());
  assert.match(diagnostics.find((item) => item.code === "FEARLESS").message, /Orianna was already picked by LYON in game 1/);
  const repeat = diagnostics.find((item) => item.code === "REPEAT_BAN");
  assert.equal(repeat.line, 11);
  assert.match(repeat.message, /^LYON banned Vi in 2 of 2 games/);
  assert.equal(codes.includes("PLAYED_THROUGH"), false);
  const scoped = recordedScope(nextSeriesFacts(doc, "LYON").facts, plan);
  assert.deepEqual(scoped.facts.games.map((game) => game.number), [1, 2]);
  assert.deepEqual(scoped.facts.games[0].teams[1].bans.map((ban) => [ban.champion, ban.phase]), [["Vi", 1], ["Seraphine", 1], ["Rakan", 1]]);
  const pressure = lintNext("series next vs LYON played through 2\ngame 1 # played\nLYON picks: Orianna\ngame 2 # played\nLYON picks: Syndra\ngame 3\nmid: Azir", doc)
    .find((item) => item.code === "PRESSURE_BAN");
  assert.match(pressure.message, /^Ban Ahri in game 3: LYON's mid laner Saint has 1 pool champion left/);
});

test("matchday: a real series past its data takes hand-recorded games, and POOL_RUNWAY counts them", () => {
  const text = "series 3000378 # played through 4\ngame 5 # played\njungle: Viego\ngame 6";
  const scoped = recordedScope(facts, parsePlan(text));
  assert.deepEqual(scoped.facts.games.map((game) => [game.number, Boolean(game.recorded)]), [[1, false], [2, false], [3, false], [4, false], [5, true]]);
  assert.equal(scoped.plan.playedThrough, 5);
  // Mid-series: GRID has games 1 and 2, games 3 and 4 are typed in by hand.
  const live = structuredClone(facts);
  live.games = live.games.slice(0, 2);
  const text2 = "series 3000378 # played through 4\ngame 3 # played\njungle: Viego\ngame 4 # played\njungle: Sejuani\ntop: Skarner\ngame 5\njungle: Viego";
  const recorded = lint(text2, live);
  assert.ok(recorded.some((item) => item.code === "FEARLESS" && item.line === 8), recorded.map((item) => item.code).join());
  assert.equal(recorded.some((item) => item.code === "PLAYED_THROUGH"), false);
  const rows = poolRunway(live, parsePlan("series 3000378 # played through 4\ngame 3 # played\njungle: Viego\ngame 4 # played\njungle: Sejuani\ngame 5"));
  assert.deepEqual(rows.map((row) => [row.game, row.players.find((player) => player.role === "jungle").left]), [[5, 2]]);
});

test("matchday: phase 2 bans, gaps, team lines outside played games and unknown teams are precise errors", () => {
  const doc = nextDoc();
  const phases = parsePlan("series next vs LYON # played through 1\ngame 1 # played\nLYON bans: Vi, Ahri, Rakan, phase 2: Lulu");
  const scoped = recordedScope(nextSeriesFacts(doc, "LYON").facts, phases);
  assert.deepEqual(scoped.facts.games[0].teams[1].bans.map((ban) => ban.phase), [1, 1, 1, 2]);
  const gap = lintNext("series next vs LYON\ngame 2 # played\nLYON bans: Vi\ngame 3\nmid: Azir", doc);
  assert.equal(gap[0].code, "PLAYED_GAP");
  assert.match(lintNext("series next vs LYON\ngame 1\nLYON bans: Vi\nmid: Azir", doc)[0].message,
    /^LYON bans count only in a played game: write 'game 1 # played' on its header\.$/);
  assert.equal(lintNext("series next vs LYON\nLYON bans: Vi\ngame 1", doc)[0].message, "Add a game N line before its bans.");
  const typo = lintNext("series next vs LYON # played through 1\ngame 1 # played\nLYNO bans: Vi", doc)[0];
  assert.equal(typo.message, "Unknown team LYNO; did you mean LYON?");
  assert.equal(typo.fixes[0].replacement, "LYON bans: Vi");
  assert.match(lintNext("series next vs LYON # played through 1\ngame 1 # played\nC9 picks: Azir", doc)[0].message, /as role lines/);
});

test("matchday: the played-through suffix never becomes part of the team name", () => {
  for (const header of ["series next vs LYON played through 1", "series next vs LYON # played through 1", "series next vs LYON played through 1 # notes"]) {
    const plan = parsePlan(header + "\ngame 1 # played\nLYON bans: Vi");
    assert.equal(plan.next.team, "LYON", header);
    assert.equal(plan.playedThrough, 1, header);
  }
});

test("did-you-mean ranks Vi first for Vii, and common short names resolve", () => {
  assert.equal(suggestChampions(facts, "Vii")[0], "Vi");
  const expected = { MF: "Miss Fortune", TF: "Twisted Fate", Kaisa: "Kai'Sa", Jarvan: "Jarvan IV", Lee: "Lee Sin", "Monkey King": "Wukong",
    Nunu: "Nunu & Willump", ASol: "Aurelion Sol", Kog: "Kog'Maw", Reksai: "Rek'Sai", Cho: "Cho'Gath", Velkoz: "Vel'Koz", Khazix: "Kha'Zix",
    Belveth: "Bel'Veth", Renata: "Renata Glasc", Mundo: "Dr. Mundo", Tahm: "Tahm Kench", Xin: "Xin Zhao" };
  for (const [alias, name] of Object.entries(expected)) assert.equal(canonicalChampion(facts, alias), name, alias);
  const typo = lint("series 3000378 # played through 2\ngame 3\njungle: Vii", facts).find((item) => item.code === "UNKNOWN_CHAMPION");
  assert.match(typo.message, /did you mean Vi\?/);
});

test("a bad role is flagged even in a game outside the series", () => {
  const diagnostics = lint("series 3000378 # played through 2\ngame 7\nflank: Vi", facts);
  assert.deepEqual(diagnostics.map((item) => [item.code, item.line]), [["GAME_RANGE", 2], ["PLAN_SYNTAX", 3]]);
  assert.equal(diagnostics[1].message, "Unknown role flank. Roles: top, jungle, mid, bot, support.");
});

test("role short names read as roles, and an empty role line says what is missing", () => {
  const plan = parsePlan("series 3000378 # played through 2\ngame 3\njg: Vi\nadc: Ezreal\nsupp: Nautilus\nmiddle: Azir");
  assert.deepEqual(plan.games.find((row) => row.number === 3).picks.map((pick) => pick.role), ["jungle", "bot", "support", "mid"]);
  assert.deepEqual(plan.diagnostics, []);
  const empty = lint("series 3000378 # played through 2\ngame 3\ntop:\njungle: Vi", facts).find((item) => item.code === "PLAN_SYNTAX");
  assert.equal(empty.message, "No champion after top:. Write top: Champion, or delete the line.");
  assert.equal(empty.line, 3);
});

test("team tags open the right team, and a far-off name gets no did-you-mean", () => {
  const doc = nextDoc();
  doc.teams.push({ id: "g2", name: "G2 Esports", players: [] }, { id: "fnc", name: "Fnatic", players: [] }, { id: "fuego", name: "Fuego", players: [] });
  assert.equal(nextSeriesFacts(doc, "G2").facts.teams[1].name, "G2 Esports");
  assert.equal(nextSeriesFacts(doc, "fnc").facts.teams[1].name, "Fnatic");
  assert.equal(nextSeriesFacts(doc, "TL").facts.teams[1].name, "Team Liquid Alienware");
  const far = nextSeriesFacts(doc, "T1");
  assert.equal(far.error.message, "No 2026 team called T1.");
  assert.equal(far.error.suggestion, "");
  assert.equal(nextSeriesFacts(doc, "LYNO").error.message, "No 2026 team called LYNO; did you mean LYON?");
});

test("a plan without a series header gets one header error, not a second NO_SERIES_STATE", () => {
  const diagnostics = lint("game 3\njungle: Viego", facts);
  assert.deepEqual(diagnostics.map((item) => item.code), ["PLAN_SYNTAX"]);
  assert.equal(diagnostics[0].fixes[0].replacement, "series 3000378 # played through 2\ngame 3");
});

test("POOL_RUNWAY stays quiet when the last pool champion is planned in the final possible game", () => {
  const text = "series 3000378 # played through 2\ngame 3\njungle: Viego\ngame 4\njungle: Sejuani\ngame 5\njungle: Wukong";
  assert.equal(lint(text, facts).some((item) => item.code === "POOL_RUNWAY"), false);
});

test("auto-fill adds no error or warning of its own and skips burned, repeat-banned, meta-banned and used champions", () => {
  const text = "series 3000378 # played through 2\n\ngame 1 # played\n\ngame 2 # played\n\ngame 3\n\ngame 4\njungle: Viego\n\ngame 5";
  const filled = fillGame(text, facts, 3);
  const picks = parsePlan(filled).games.find((game) => game.number === 3).picks;
  assert.equal(picks.length, 5, filled);
  const names = picks.map((pick) => pick.champion);
  for (const gone of ["Gnar", "Jinx", "Vi", "Viego", "Yone"]) assert.equal(names.includes(gone), false, `${gone} in ${names}`);
  const before = lint(text, facts).filter((item) => item.severity !== "info").length;
  const after = lint(filled, facts);
  assert.equal(after.filter((item) => item.severity !== "info").length, before);
  const lines = new Set(picks.map((pick) => pick.line));
  assert.deepEqual(after.filter((item) => lines.has(item.line)), []);
});

test("auto-fill on real series: LYON 3 Oct and TL 27 Sep game 2 fill with no diagnostic on any filled line", { skip: !realLint }, async () => {
  for (const id of ["3000378", "3000374"]) {
    const real = JSON.parse(await readFile(new URL(`../web/data/lint/${id}.json`, import.meta.url), "utf8"));
    const base = restorePlayed(`series ${id} # played through 1\n\ngame 1\n\ngame 2\n\ngame 3\n\ngame 4\n\ngame 5`, real, 1).text;
    const filled = fillGame(base, real, 2);
    const picks = parsePlan(filled).games.find((game) => game.number === 2).picks;
    assert.ok(picks.length >= 4, `${id}: ${filled}`);
    const lines = new Set(picks.map((pick) => pick.line));
    const diagnostics = lint(filled, real);
    assert.deepEqual(diagnostics.filter((item) => lines.has(item.line)).map((item) => `${id} ${item.code} ${item.message}`), []);
    assert.equal(diagnostics.filter((item) => item.severity !== "info").length, lint(base, real).filter((item) => item.severity !== "info").length, id);
  }
});

test("Record game N marks the header played, adds the opponent's lines and moves played-through", () => {
  const { text, line } = recordGameText("series next vs LYON\n\ngame 1\nmid: Azir\n\ngame 2", 1, "LYON");
  assert.equal(text, "series next vs LYON # played through 1\n\ngame 1 # played\nLYON bans: \nLYON picks: \nmid: Azir\n\ngame 2");
  assert.equal(line, 4);
  const doc = nextDoc();
  // The written lines are still empty: RECORD_INCOMPLETE points at each, cursor after the colon.
  const incomplete = lintNext(text, doc).filter((item) => item.severity !== "info");
  assert.deepEqual(incomplete.map(({ code, severity, line, col }) => ({ code, severity, line, col })), [
    { code: "RECORD_INCOMPLETE", severity: "warning", line: 4, col: 11 },
    { code: "RECORD_INCOMPLETE", severity: "warning", line: 5, col: 12 },
  ]);
  assert.match(incomplete[0].message, /^LYON's bans for game 1 are empty/);
  const filled = text.replace("LYON bans: ", "LYON bans: Vi, Ahri, Rakan").replace("LYON picks: ", "LYON picks: Orianna");
  assert.deepEqual(lintNext(filled, doc).filter((item) => item.severity !== "info").map((item) => item.code), []);
  const again = recordGameText("series 3000378 # played through 4\ngame 5\nLYON bans: Vi", 5, "LYON").text;
  assert.equal(again, "series 3000378 # played through 5\ngame 5 # played\nLYON picks: \nLYON bans: Vi");
});

test("a played-through past the series is its own error, never also NO_SERIES_STATE", () => {
  const codes = lint("series 3000378 # played through 9\ngame 3\nmid: Azir", facts).map((item) => item.code);
  assert.equal(codes.includes("NO_SERIES_STATE"), false);
  assert.equal(codes.length, 1, codes.join(", "));
});

test("role lines with no header and no game fold into one header error whose fix writes both", () => {
  const diagnostics = lint("top: Gnar\njungle: Vi", facts);
  assert.deepEqual(diagnostics.map((item) => item.code), ["PLAN_SYNTAX"]);
  assert.match(diagnostics[0].fixes[0].replacement, /^series 3000378 # played through \d\ngame \d\ntop: Gnar$/);
});

test("series state lists the opponent's bans with counts and what Fearless burned for each team", () => {
  const { facts: scoped, plan } = recordedScope(facts, parsePlan("series 3000378 # played through 2\ngame 3\nmid: Azir"));
  const lyon = facts.teams.find((team) => team.name === "LYON");
  const state = seriesState(scoped, plan, lyon.id);
  assert.equal(state.games, 2);
  const vi = state.bans.find((row) => row.champion === "Vi");
  assert.deepEqual({ count: vi.count, games: vi.games }, { count: 2, games: [1, 2] });
  assert.equal(state.bans[0].champion, "Vi");
  assert.equal(state.burned.length, 2);
  assert.ok(state.burned.every((team) => team.champions.length > 0));
});

// Task 28: LYON banned Akali in phase 2 of games 1 and 2. REPEAT_BAN's measured rule stays phase 1; the phase-2 repeat
// is a visible info note, the series state splits the phases, and the clean banner does not claim "no repeat bans".
function phaseTwoFacts() {
  const copy = structuredClone(facts);
  copy.champions.push("Akali");
  for (const game of copy.games.filter((row) => row.number <= 2)) {
    game.teams.find((team) => team.name === "LYON").bans.push({ champion: "Akali", phase: 2 });
  }
  return copy;
}

test("a phase-2 repeat ban is a REPEAT_BAN_P2 note, not a REPEAT_BAN warning, and the banner names it", () => {
  const phased = phaseTwoFacts();
  const plan = parsePlan("series 3000378 # played through 2\ngame 3\njungle: Sejuani\nmid: Akali");
  const diagnostics = lint(plan, phased);
  assert.equal(diagnostics.some((item) => item.code === "REPEAT_BAN"), false);
  const note = diagnostics.find((item) => item.code === "REPEAT_BAN_P2");
  assert.deepEqual({ severity: note.severity, line: note.line, message: note.message }, { severity: "info", line: 4,
    message: "LYON banned Akali in phase 2 of 2 games (games 1 and 2); the repeat-ban rule and its measured rate cover phase-1 bans only." });
  const hero = heroState({ facts: phased, plan, diagnostics, target: 3, played: null, warned: new Set() });
  assert.equal(hero.text, "No phase-1 repeat bans or Fearless conflicts; 1 note: LYON banned Akali in phase 2 of 2 games (games 1 and 2).");
  // Phase 1 is unchanged: Vi still warns, and a plan with no phase-2 repeat keeps the old banner.
  assert.deepEqual(lint("series 3000378 # played through 2\ngame 3\njungle: Vi", phased).filter((item) => item.code.startsWith("REPEAT_BAN"))
    .map((item) => item.code), ["REPEAT_BAN"]);
  const clean = parsePlan("series 3000378 # played through 2\ngame 3\njungle: Sejuani");
  assert.equal(heroState({ facts: phased, plan: clean, diagnostics: lint(clean, phased), target: 3, played: null, warned: new Set() }).text,
    "No likely bans, repeat bans or Fearless conflicts in this plan.");
  // Phase 2 of 1 of 2 games is half, REPEAT_BAN's own threshold: still a note; of none: no note.
  const once = structuredClone(phased);
  once.games[1].teams.find((team) => team.name === "LYON").bans.pop();
  assert.equal(lint(plan, once).some((item) => item.code === "REPEAT_BAN_P2"), true);
  once.games[0].teams.find((team) => team.name === "LYON").bans.pop();
  assert.equal(lint(plan, once).some((item) => item.code === "REPEAT_BAN_P2"), false);
});

test("series state counts phase-1 and phase-2 bans apart", () => {
  const { facts: scoped, plan } = recordedScope(phaseTwoFacts(), parsePlan("series 3000378 # played through 2\ngame 3\nmid: Azir"));
  const lyon = facts.teams.find((team) => team.name === "LYON");
  const rows = new Map(seriesState(scoped, plan, lyon.id).bans.map((row) => [row.champion, row]));
  assert.deepEqual({ phase1: rows.get("Vi").phase1, phase2: rows.get("Vi").phase2 }, { phase1: 2, phase2: 0 });
  assert.deepEqual({ phase1: rows.get("Akali").phase1, phase2: rows.get("Akali").phase2 }, { phase1: 0, phase2: 2 });
});

test("on the real 3 Oct series, LYON's phase-2 Akali bans in games 1 and 2 give REPEAT_BAN_P2 for an Akali plan", { skip: !realLint }, async () => {
  const real = JSON.parse(await readFile(new URL("../web/data/lint/3000378.json", import.meta.url), "utf8"));
  const diagnostics = lint("series 3000378 # played through 2\ngame 3\nmid: Akali", real);
  assert.equal(diagnostics.some((item) => item.code === "REPEAT_BAN"), false);
  assert.match(diagnostics.find((item) => item.code === "REPEAT_BAN_P2").message,
    /^LYON banned Akali in phase 2 of 2 games \(games 1 and 2\); the repeat-ban rule and its measured rate cover phase-1 bans only\.$/);
});

test("a game the board opened on its real picks is marked played like any other", () => {
  const text = "series 3000372 # played through 3\ngame 3\ntop: Camille\n\ngame 4 # real picks\nbot: Corki";
  assert.equal(markPlayed(text, 4), "series 3000372 # played through 3\ngame 3 # played · real draft\ntop: Camille\n\ngame 4 # played · real draft\nbot: Corki");
  assert.equal(markPlayed(text, 3).includes("game 4 # real picks"), true);
});

// Task 29: LIKELY_BAN from the ban reranker. A one-tree model: a champion the opponent banned in phase 1 earlier in the
// series scores 1, anything else 0, so the sheet order breaks the ties.
const RERANK_FEATURES = ["s_p1", "s_tot", "s_last", "s_gap", "n_earlier", "sheet_rank", "pre10", "pre10_p1", "meta", "own_pool",
  "own_pool90", "own_role_hint", "t_pick10", "cand_owner_share"];
const tinyRerank = prepareRerank({ features: RERANK_FEATURES, top: 5, iterations: 1, trees: [{ split_feature: 0, threshold: 0.5,
  decision_type: "<=", default_left: true, missing_type: "None", left_child: { leaf_value: 0 }, right_child: { leaf_value: 1 } }] });
const tinyTable = {
  teams: { c9: { pre: { bans: {}, p1: {} }, tpick: {} }, lyon: { pre: { bans: { Karma: 3 }, p1: { Karma: 2 } }, tpick: {} } },
  games: {},
  latest: { meta: { counts: { Rell: 4, Ahri: 2 }, games: 2 },
    players: { c9: [{ id: "c-mid", role: 2, pool: { Azir: 6 }, pool90: { Azir: 2 } }] } },
};
const rerankRates = { ban_rerank: { by_rank: [73.1, 60.2, 55.0, 47.9, 40.4].map((rate, i) => ({ rank: i + 1, n: 494, banned: 0, rate })) } };

test("LIKELY_BAN fires on planned picks in the reranker's top 5 and folds REPEAT_BAN into one line", () => {
  const text = "series 3000378 # played through 2\ngame 3\njungle: Vi\nmid: Azir";
  const likelyBans = likelyBansFor(tinyRerank, tinyTable);
  const diagnostics = lint(text, facts, { rates: rerankRates, likelyBans });
  const vi = diagnostics.filter((item) => item.line === 3);
  assert.deepEqual(vi.map((item) => item.code), ["LIKELY_BAN"]);
  assert.equal(vi[0].severity, "warning");
  assert.equal(vi[0].message, "LYON likely bans Vi in phase 1 of game 3 (rank 1 of 5); banned in phase 1 of G1, G2. Held out: rank-1 names were banned 73% (n=494).");
  // Role-correct one-click swaps that never offer another of the five likely bans.
  assert.ok(vi[0].fixes.length > 0);
  assert.ok(vi[0].fixes.every((fix) => /^jungle: /.test(fix.replacement)), JSON.stringify(vi[0].fixes));
  assert.ok(!vi[0].fixes.some((fix) => /: (Vi|Ahri|Karma|Rell|Azir)$/.test(fix.replacement)));
  const azir = diagnostics.filter((item) => item.line === 4 && item.code === "LIKELY_BAN");
  assert.equal(azir.length, 1);
  assert.equal(diagnostics.some((item) => item.line === 4 && /REPEAT_BAN|META_BAN/.test(item.code)), false);
  assert.equal(azir[0].message, "LYON may ban Azir in phase 1 of game 3 (rank 5 of 5). Held out: rank-5 names were banned 40% (n=494).");
  assert.equal(azir[0].severity, "info");
  // Without the reranker the same plan keeps its REPEAT_BAN.
  assert.ok(lint(text, facts).some((item) => item.code === "REPEAT_BAN" && item.line === 3));
  // A fix applied leaves the line clean of LIKELY_BAN.
  const fixed = lint(text.replace("jungle: Vi", vi[0].fixes[0].replacement), facts, { rates: rerankRates, likelyBans });
  assert.equal(fixed.some((item) => item.line === 3 && /LIKELY_BAN|REPEAT_BAN/.test(item.code)), false);
});

test("LIKELY_BAN: the top 5 per planned game, never for planned bans, never before a game is played", () => {
  const plan = parsePlan("series 3000378 # played through 2\ngame 3\nbans: Ahri\njungle: Vi\ngame 4\nmid: Azir");
  const lists = planLikelyBans({ facts, plan, model: tinyRerank, table: tinyTable });
  assert.deepEqual([...lists.keys()], [3, 4]);
  assert.deepEqual(lists.get(3).map((entry) => entry.champion), ["Vi", "Ahri", "Karma", "Rell", "Azir"]);
  // Game 4: Vi is planned for game 3, so Fearless burns it for game 4.
  assert.equal(lists.get(4).some((entry) => entry.champion === "Vi"), false);
  const diagnostics = lint(plan, facts, { rates: rerankRates, likelyBans: likelyBansFor(tinyRerank, tinyTable) });
  assert.equal(diagnostics.some((item) => item.code === "LIKELY_BAN" && item.line === 3), false);
  const none = lint("series 3000378 # played through 0\ngame 1\njungle: Vi", facts, { likelyBans: likelyBansFor(tinyRerank, tinyTable) });
  assert.equal(none.some((item) => item.code === "LIKELY_BAN"), false);
  assert.equal(likelyBanMessage({ opponent: "LYON", champion: "Vi", game: 3, rank: 2, rates: null }), "LYON likely bans Vi in phase 1 of game 3 (rank 2 of 5).");
});

test("LIKELY_BAN in an upcoming series reads the games recorded by hand", () => {
  const doc = nextDoc();
  const { facts: upcoming } = nextSeriesFacts(doc, "LYON");
  const [own, lyon] = [upcoming.teams.find((team) => team.name === "Cloud9 Kia"), upcoming.teams.find((team) => team.name === "LYON")];
  const table = { teams: { [own.id]: tinyTable.teams.c9, [lyon.id]: tinyTable.teams.lyon }, games: {},
    latest: { meta: tinyTable.latest.meta, players: { [own.id]: tinyTable.latest.players.c9 } } };
  const text = "series next vs LYON played through 2\ngame 1 # played\nLYON bans: Vi, Seraphine, Rakan\nLYON picks: Orianna\n"
    + "game 2 played\nLYON bans: Vi\nLYON picks: Syndra\ngame 3\njungle: Vi\nmid: Azir";
  const diagnostics = lintNext(parsePlan(text), doc, { rates: rerankRates, likelyBans: likelyBansFor(tinyRerank, table) });
  const vi = diagnostics.filter((item) => item.line === 9);
  assert.deepEqual(vi.map((item) => item.code), ["LIKELY_BAN"]);
  assert.match(vi[0].message, /^LYON likely bans Vi in phase 1 of game 3 \(rank 1 of 5\); banned in phase 1 of G1, G2\./);
  // Before any game is recorded there is no list: the reranker needs an earlier game of the series.
  const early = lintNext(parsePlan("series next vs LYON\ngame 1\njungle: Vi"), doc, { likelyBans: likelyBansFor(tinyRerank, table) });
  assert.equal(early.some((item) => item.code === "LIKELY_BAN"), false);
});

test("the reranker's sheet and features in JS match ff/ban_rerank.py's definitions", () => {
  const state = { game: 3,
    earlier: [{ number: 1, bans: [["Vi", 1], ["Ahri", 1], ["Akali", 0]] }, { number: 2, bans: [["Vi", 1], ["Akali", 0], ["Karma", 0]] }],
    burned: ["Gnar"], pre: { bans: { Rumble: 4, Gnar: 6, Vi: 1 }, p1: { Rumble: 3 } }, tpick: { Azir: 3 },
    players: [{ id: "p-mid", role: 2, pool: { Azir: 6, Ahri: 2 }, pool90: { Azir: 2 } }, { id: "p-top", role: 0, pool: { Ahri: 2, Gnar: 9 }, pool90: {} }],
    meta: { counts: { Rell: 8, Vi: 4, Gnar: 9 }, games: 4 } };
  assert.deepEqual(banSheet(state).sheet, ["Vi", "Ahri", "Akali", "Karma", "Rumble", "Rell"]);
  const rows = Object.fromEntries(rerankRows(state).map((row) => [row.champion, row.values]));
  assert.deepEqual(Object.keys(rows), ["Ahri", "Akali", "Azir", "Karma", "Rell", "Rumble", "Vi"]);
  assert.deepEqual(rows.Vi, { s_p1: 2, s_tot: 2, s_last: 1, s_gap: 1, n_earlier: 2, sheet_rank: 0, pre10: 1, pre10_p1: 0, meta: 1,
    own_pool: 0, own_pool90: 0, own_role_hint: -1, t_pick10: 0, cand_owner_share: 0 });
  assert.deepEqual([rows.Ahri.own_pool, rows.Ahri.own_role_hint, rows.Ahri.cand_owner_share], [2, 0, 2 / 11]);
  assert.deepEqual([rows.Azir.s_gap, rows.Azir.sheet_rank, rows.Azir.own_pool90, rows.Azir.t_pick10, rows.Azir.cand_owner_share], [9, 99, 2, 3, 0.75]);
});

test("the hero leads with LIKELY_BAN and the measured headline reads numbers.json", () => {
  const text = "series 3000378 # played through 2\ngame 3\njungle: Vi\nmid: Azir";
  const plan = parsePlan(text);
  const diagnostics = lint(plan, facts, { rates: rerankRates, likelyBans: likelyBansFor(tinyRerank, tinyTable) });
  const hero = heroState({ facts, plan, diagnostics, target: 3, played: null, warned: new Set() });
  assert.equal(hero.tone, "warning");
  assert.equal(hero.text, "LYON will likely ban Vi in game 3: they banned it in games 1 and 2. Your game 3 plan still has Vi.");
  assert.equal(hero.diagnostic.code, "LIKELY_BAN");
  const lists = { rerank: { recall: 65.2 }, sheet: { recall: 57.0 } };
  const numbers = { lint: { ban_rerank: { team_games: 494, series: 139, by_k: {
    5: { lists, differences: { rerank_vs_sheet: { recall_points: 8.2, recall_ci95: [6.4, 10.0] } } },
    3: { lists, differences: { rerank_vs_sheet: { recall_points: 1.6, recall_ci95: [-0.3, 3.5] } } } } } } };
  assert.equal(rerankHeadline(numbers), "5-name ban list: 65.2% of the opponent's real phase-1 bans vs 57.0% for the series' own ban sheet "
    + "(+8.2 points [6.4, 10.0], 494 held-out 2026 team-games, 139 series). At 3 names they tie (+1.6 [-0.3, 3.5]).");
  assert.equal(rerankHeadline({}), "");
});
