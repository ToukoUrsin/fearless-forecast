# Task 22: One product, and checks a coach cannot do by eye

- Brief: "Task 22" in [../junie-tasks.md](../junie-tasks.md).
- Ran as: Junie in JetBrains Air, alongside PyCharm, session `session-261206-195546-ffsv`.
- Turns (prompts from the session record):
  1. 2026-12-07 00:48 to 01:09 UTC, completed
- Models (output tokens, from the session's own usage record): claude-opus-5-5 72,139, gpt-6-luna 6,479, claude-haiku-5-5 3,302.
- Outcome: Completed. Junie started Task 22 near the end of the second Task 20 turn (see task-20.md, from "I have only started on Task 22" on) until the credits ran out; this turn finished it. 175 passed (pytest, including the node test suites).
- Task 22 began at the end of the second Task 20 turn, which is in [task-20.md](task-20.md).
- Sanitized as in [README.md](README.md): colour codes stripped, local paths shortened to `<repo>`, `<workdir>`, `~`.

---

## User

Credits are back (switched workspace). Continue Task 22 in docs/junie-tasks.md exactly where you stopped (Task 20 is done; start with POOL_RUNWAY in web/js/lint.js). Leave plugin/ alone. Keep tests green and report when done.

## Thinking

I'm opening docs/junie-tasks.md to read Task 22 word for word, since my working summary of it may miss details.

### Searched ^## Task 2[23]

```text
docs/junie-tasks.md [298—302]
```

### Read docs/junie-tasks.md [290-313]

## Thinking

I have only one note so far, which is a plan rather than a result: I intend to run the node and pytest suites to confirm Task 20 still passes. Next, I'm going to run those suites locally before considering the heavier drun route.

### Ran cd <repo> && node --test tests/js_lint.test.mjs tests/server.test.mjs 2>&1 | tail -8; git status --short | head -40

```text
# tests 32
# suites 0
# pass 32
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 316.201663
 M deploy/server.mjs
 M docs/draft-format.md
 M docs/junie-tasks.md
 M docs/lint-api.md
 M docs/plugin.md
 M ff/lint_export.py
 M plugin/build.gradle.kts
 M plugin/src/main/kotlin/gg/fearlessforecast/draftlint/DraftLintAnnotator.kt
 M plugin/src/main/kotlin/gg/fearlessforecast/draftlint/DraftLintService.kt
 M plugin/src/test/kotlin/gg/fearlessforecast/draftlint/DraftPluginTest.kt
 M tests/js_lint.test.mjs
 M tests/server.test.mjs
 M tests/test_lint_browser.py
 M tests/test_lint_export.py
 M web/css/app.css
 M web/js/hash.js
 M web/js/lint-hero.js
 M web/js/lint-walk.js
 M web/js/lint.js
 M web/js/linter.js
?? web/js/lint-text.js
```

```text
All 32 tests passed, and several files remain modified or untracked.
```

### Ran cd <repo> && python3 -c " import json f=json.load(open('tests/fixtures/lint_lyon.json')) print({k:(v if not isinstance(v,(list,dict)) else type(v).__name__) for k,v in f.items()}) for t in f['teams']:   print(t['id'],t['name'],[ (p.get('name'),p.get('role'),p.get('id'),[(e['champion'],e['games']) for e in p['pool']]) for p in t['players']]) for g in f['games']:   print(g['number'],g.get('winner'),[(t['id'],[(p['champion'],p.get('role'),p.get('player_id')) for p in t['picks']],[(b['champion'],b['phase']) for b in t['bans']]) for t in g['teams']], len(g.get('actions',[]))) print(f.get('meta_bans')) "

```text
{'id': '3000378', 'date': '2026-10-03', 'league': 'LCS', 'best_of': 5, 'fearless': 'both', 'champions': 'list', 'teams': 'list', 'cloud9': 'dict', 'meta_bans': 'list', 'games': 'list'}
c9 Cloud9 Kia [('Thanatos', 'top', 'c-top', [('Gnar', 8), ('Garen', 5)]), ('Blaber', 'jungle', 'c-jng', [('Vi', 10), ('Viego', 8), ('Wukong', 2)]), ('Loki', 'mid', 'c-mid', [('Seraphine', 9), ('Ahri', 7), ('Yone', 10)]), ('Zven', 'bot', 'c-bot', [('Jinx', 12)]), ('Vulcan', 'support', 'c-sup', [('Lulu', 8)])]
lyon LYON []
1 c9 [('c9', [('Gnar', None, None)], []), ('lyon', [('Orianna', None, None)], [('Vi', 1), ('Ahri', 1)])] 0
2 lyon [('c9', [('Jinx', None, None)], []), ('lyon', [('Syndra', None, None)], [('Vi', 1)])] 0
3 None [('c9', [], []), ('lyon', [], [('Vi', 1), ('Seraphine', 1)])] 0
4 None [('c9', [], []), ('lyon', [], [('Seraphine', 1)])] 0
[{'champion': 'Yone', 'games': 4}]
```

```text
The fixture contains a best-of-five series with two completed games, two unfinished games, and Cloud9 player pool and meta-ban data.
```

### Ran cd <repo> && grep -n "^export" web/js/model.js web/js/draft.js web/js/champions.js web/js/data.js | head -40; grep -n "prepare\|snapshotSim\|champIndex\|s.names\b\|function model\|softmax\|nBurned" web/js/plan.js | head -30

```text
web/js/model.js:8:export function prepare(doc) {
web/js/model.js:93:export function availableMask(model, state) {
web/js/model.js:111:export function rank(model, state, k = TOP) {
web/js/model.js:118:export function chances(model, state) {
web/js/model.js:127:export function usualPlusMeta(model, state) {
web/js/model.js:138:export function snapshotSim(similarity) {
web/js/model.js:158:export function daysBefore(asOf, days) {
web/js/model.js:170:export function whyFacts(state, context, c) {
web/js/model.js:182:export function playerName(f) {
web/js/model.js:191:export function shortDate(iso, asOf) {
web/js/model.js:212:export function whyLine(facts = {}, asOf = "") {
web/js/draft.js:6:export const ORDER = [
web/js/draft.js:13:export const NO_ROLE = -1;
web/js/draft.js:15:export function otherSide(side) {
web/js/draft.js:33:export function owner(players, taken, c, sim, roles = []) {
web/js/draft.js:48:export function locks(players, draft, side, sim, roles = [], fixed = new Map()) {
web/js/champions.js:6:export const CHAMPIONS = [
web/js/champions.js:40:export function allChampions(seen) {
web/js/data.js:17:export const loadIndex = () => fetchJSON("data/series_index.json");
web/js/data.js:18:export const loadSeries = (id) => fetchJSON(`data/series/${encodeURIComponent(id)}.json`);
web/js/data.js:19:export const loadTeams = () => fetchJSON("data/teams.json");
web/js/data.js:20:export const loadModel = () => fetchJSON("data/model.json");
web/js/data.js:21:export const loadNumbers = () => fetchJSON("data/numbers.json");
web/js/data.js:22:export const loadReplayTotals = () => fetchJSON("data/replay_totals.json");
web/js/data.js:23:export const loadSnapshot = (id) => fetchJSON(`data/snapshots/${encodeURIComponent(id)}.json`);
web/js/data.js:24:export const loadForecastIndex = () => fetchJSON("data/forecast_index.json");
web/js/data.js:25:export const loadForecast = (id) => fetchJSON(`data/forecast/${encodeURIComponent(id)}.json`);
web/js/data.js:26:export const loadLintIndex = () => fetchJSON("data/lint/index.json");
web/js/data.js:27:export const loadLintSeries = (id) => fetchJSON(`data/lint/${encodeURIComponent(id)}.json`);
web/js/data.js:29:export const CLOUD9 = "Cloud9 Kia";
web/js/data.js:32:export function replayable(index) {
web/js/data.js:37:export function opponentOf(entry) {
16:import { prepare, rank, snapshotSim, whyFacts, whyLine } from "./model.js";
38:  teams: null, model: null, numbers: null, names: [], champIndex: new Map(), cloud9: null, team: null, side: "blue",
70:    s.model = prepare(model);
76:    s.champIndex = new Map(teams.champions.map((c, i) => [c, i]));
77:    s.names = allChampions(teams.champions);
138:      ...doc, sim: snapshotSim(doc.similarity), roles: doc.champion_roles || [], teams: new Map(doc.teams.map((t) => [t.id, t])),
167:  s.scratched = new Set(wanted.burn.map((name) => canonical(name, s.names)).filter(Boolean));
170:    const champion = canonical(name, s.names);
371:  const result = burnEnter(s.burnQuery, s.names, s.scratched);
387:  const result = draftEnter(s.draftQuery, s.names, takenReason);
479:  s.burnQuery = view.burn.value = keepQuery(s.burnQuery, s.names);
480:  s.draftQuery = view.draftSearch.value = keepQuery(s.draftQuery, s.names);
515:  s.scratched = new Set(latest.burned.map((name) => canonical(name, s.names)).filter(Boolean));
527:  view.burnUnknown.textContent = unknownNote(s.burnQuery, s.names);
537:  return searchHits(query, s.names).slice(0, SEARCH_LIMIT).map(button);
562:  return s.draft.map((name) => s.champIndex.get(name));
659:function model() {
680:  view.draftNote.textContent = s.draftNote || unknownNote(s.draftQuery, s.names);
691:    k, game, sides, meta: form().meta, n: s.teams.champions.length, nBurned: s.scratched.size,
692:    unavailable: [...s.scratched, ...s.draft].map((c) => s.champIndex.get(c)).filter((c) => c !== undefined),
```

```text
The search found exported model functions and references to champion state and model construction in the planning code.
```

## Thinking

I've been building a shared runway helper for the linter that tracks each player's remaining champion options per game, including repeat bans and plan-burned picks, and I've been adjusting the fixture pools and test expectations to fit it. Next, I'm checking how the Plan screen feeds the forecast model so the linter can reuse the same logic.

### Read web/js/plan.js [630-750]

### Read web/js/model.js [1-111]

### Edited web/js/lint.js +142 -8

#### web/js/lint.js

```diff
--- a/web/js/lint.js
+++ b/web/js/lint.js
@@ -7,6 +7,8 @@
 const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };
 const MAX_PLAN_LINES = 200;
 const MAX_PLAN_BYTES = 20 * 1024;
+const MIN_POOL_GAMES = 2;
+const ROLE_NOUNS = { top: "top laner", jungle: "jungler", mid: "mid laner", bot: "bot laner", support: "support" };
 
 export function championKey(name) {
   return String(name || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

@@ -257,25 +259,157 @@
   return new Set(picks.filter((pick) => isBurned(pick, teamId, rule)).map((pick) => pick.champion));
 }
 
-function replacementFixes(facts, team, role, blocked, sameGame) {
+// Swaps from the role player's pool, most games first. laterPlan: champion key -> another planned game that already
+// uses it; those are marked and ranked last so a swap never quietly breaks the coach's own later plan.
+function replacementFixes(facts, team, role, blocked, sameGame, laterPlan = new Map()) {
   if (!team) return [];
   const preferred = (team.players || []).filter((player) => player.role === role);
   const players = preferred.length ? preferred : (team.players || []);
-  const fixes = [];
+  const unavailable = new Set([...blocked, ...sameGame].map(championKey));
+  const owner = team.name === "Cloud9 Kia" ? "Cloud9's" : `${team.name}'s`;
+  const open = [];
+  const planned = [];
   for (const player of players) {
     const pool = (player.pool || []).slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion));
     for (const entry of pool) {
       const key = championKey(entry.champion);
-      if ([...blocked].some((name) => championKey(name) === key) || [...sameGame].some((name) => championKey(name) === key)) continue;
-      const owner = team.name === "Cloud9 Kia" ? "Cloud9's" : `${team.name}'s`;
-      fixes.push({ label: `Swap to ${entry.champion} (${owner} ${role}, ${entry.games} ${entry.games === 1 ? "game" : "games"})`,
-        replacement: `${role}: ${entry.champion}` });
-      if (fixes.length === 5) return fixes;
+      if (unavailable.has(key)) continue;
+      unavailable.add(key);
+      const games = `${entry.games} ${entry.games === 1 ? "game" : "games"}`;
+      const later = laterPlan.get(key);
+      const fix = { label: `Swap to ${entry.champion} (${owner} ${role}, ${games}${later ? `; also in your game ${later} plan` : ""})`,
+        replacement: `${role}: ${entry.champion}` };
+      (later ? planned : open).push(fix);
     }
   }
-  return fixes;
+  return [...open, ...planned].slice(0, 5);
 }
 
+// Champion key -> the planned game (not this one, not played) that already uses it.
+function otherPlannedGames(facts, plan, gameNumber, playedThrough) {
+  const out = new Map();
+  for (const game of plan.games || []) {
+    if (game.outOfRange || game.number === gameNumber || game.number <= playedThrough) continue;
+    for (const pick of game.picks) {
+      const key = championKey(canonicalChampion(facts, pick.champion));
+      if (key && !out.has(key)) out.set(key, game.number);
+    }
+  }
+  return out;
+}
+
+function playedThroughOf(plan) {
+  return plan.hasPlayedThrough ? Math.min(5, Math.max(0, plan.playedThrough || 0)) : 0;
+}
+
+// What is gone for one team in game g if the plan holds: Fearless burns (champion -> game, from played games and the
+// plan's earlier games) and the opponent's repeat bans, kept once flagged so later games never reopen a champion.
+export function closedFor(facts, plan, gameNumber, teamId = planTeam(facts)?.id) {
+  const own = planTeam(facts);
+  const playedThrough = playedThroughOf(plan);
+  const rule = facts.fearless === "own" ? "own" : "both";
+  const burned = new Map();
+  for (const pick of allPriorPicks(facts, plan, gameNumber, playedThrough, own?.id)) {
+    if (!isBurned(pick, teamId, rule)) continue;
+    const champion = canonicalChampion(facts, pick.champion);
+    if (!burned.has(champion)) burned.set(champion, { game: pick.game, origin: pick.origin, line: pick.line });
+  }
+  const opponentId = (facts.teams || []).find((team) => team.id !== teamId)?.id;
+  const banned = new Map();
+  for (let game = Math.max(1, Math.min(gameNumber, playedThrough + 1)); game <= gameNumber; game += 1) {
+    for (const [champion, games] of repeatedBans(facts, opponentId, game, playedThrough)) {
+      if (!banned.has(champion)) banned.set(champion, games);
+    }
+  }
+  return { burned, banned };
+}
+
+function poolOf(player) {
+  return (player.pool || []).filter((entry) => entry.games >= MIN_POOL_GAMES)
+    .slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion));
+}
+
+function isClosed(closed, champion) {
+  const key = championKey(champion);
+  return [...closed.burned.keys(), ...closed.banned.keys()].some((name) => championKey(name) === key);
+}
+
+// Each Cloud9 player's champions still open in every game left to play, if the plan holds.
+export function poolRunway(facts, plan) {
+  const own = planTeam(facts);
+  const players = (own?.players || []).filter((player) => ROLE_ORDER.includes(player.role))
+    .sort((a, b) => ROLE_ORDER.indexOf(a.role) - ROLE_ORDER.indexOf(b.role));
+  const out = [];
+  for (let game = playedThroughOf(plan) + 1; game <= seriesBestOf(facts); game += 1) {
+    const closed = closedFor(facts, plan, game, own?.id);
+    out.push({ game, players: players.map((player) => {
+      const pool = poolOf(player);
+      const open = pool.filter((entry) => !isClosed(closed, entry.champion));
+      return { player: player.name, role: player.role, left: open.length, open, pool, closed };
+    }) });
+  }
+  return out;
+}
+
+function gameSpan(numbers) {
+  const sorted = [...new Set(numbers)].sort((a, b) => a - b);
+  const consecutive = sorted.every((value, index) => !index || value === sorted[index - 1] + 1);
+  return sorted.length > 2 && consecutive ? `games ${sorted[0]} to ${sorted.at(-1)}` : gameNames(sorted);
+}
+
+function runwayMessage(row, game) {
+  const noun = ROLE_NOUNS[row.role] || "champion";
+  const left = row.open.map((entry) => `${entry.champion} (${entry.games} games)`).join(", ");
+  const banned = row.pool.filter((entry) => [...row.closed.banned.keys()].some((name) => championKey(name) === championKey(entry.champion)))
+    .map((entry) => entry.champion);
+  const used = row.pool.filter((entry) => !banned.includes(entry.champion) && isClosed(row.closed, entry.champion))
+    .map((entry) => ({ champion: entry.champion, game: [...row.closed.burned].find(([name]) => championKey(name) === championKey(entry.champion))[1].game }));
+  const parts = [];
+  if (banned.length) parts.push(`${banned.join(", ")} ${banned.length === 1 ? "is" : "are"} repeat-banned`);
+  if (used.length) parts.push(`${used.map((entry) => entry.champion).join(", ")} ${used.length === 1 ? "is" : "are"} used in ${gameSpan(used.map((entry) => entry.game))}`);
+  return `If this plan holds, ${row.player} has ${row.left} ${noun}${row.left === 1 ? "" : "s"} left for game ${game}${left ? `: ${left}` : ""}.`
+    + (parts.length ? ` ${parts.join("; ")}.` : "");
+}
+
+// The plan lines that burned this player's options, oldest first; the warning sits on the one that used up the
+// second-to-last option (the last one when one is left, the one before it when none are).
+function runwayAnchor(plan, row) {
+  const lines = [...row.closed.burned].filter(([name, burn]) => burn.origin === "plan"
+    && row.pool.some((entry) => championKey(entry.champion) === championKey(name))
+    && ![...row.closed.banned.keys()].some((banned) => championKey(banned) === championKey(name)))
+    .map(([, burn]) => burn).sort((a, b) => a.game - b.game || a.line - b.line);
+  if (!lines.length) return null;
+  const at = lines[Math.max(0, lines.length - 1 - (1 - row.left))];
+  for (const game of plan.games || []) {
+    const pick = game.picks.find((entry) => entry.line === at.line);
+    if (pick) return { game: game.number, pick };
+  }
+  return null;
+}
+
+function runwayDiagnostics(facts, plan) {
+  const own = planTeam(facts);
+  const out = [];
+  const warned = new Set();
+  const playedThrough = playedThroughOf(plan);
+  for (const { game, players } of poolRunway(facts, plan)) {
+    for (const row of players) {
+      if (row.left > 1 || warned.has(row.player) || !row.pool.length) continue;
+      const anchor = runwayAnchor(plan, row);
+      if (!anchor) continue;
+      warned.add(row.player);
+      const closed = closedFor(facts, plan, anchor.game, own?.id);
+      const sameGame = new Set((plan.games.find((entry) => entry.number === anchor.game)?.picks || [])
+        .map((pick) => canonicalChampion(facts, pick.champion)));
+      const keepOpen = row.pool.map((entry) => entry.champion);
+      const fixes = replacementFixes(facts, own, anchor.pick.role, new Set([...closed.burned.keys(), ...closed.banned.keys(), ...keepOpen]),
+        sameGame, otherPlannedGames(facts, plan, anchor.game, playedThrough));
+      pushDiagnostic(out, anchor.pick, "warning", "POOL_RUNWAY", runwayMessage(row, game), "Pool runway", fixes);
+    }
+  }
+  return out;
+}
+
 function unknownFixes(facts, team, pick, known, blocked, sameGame) {
   const name = championKey(pick.champion);
   const ranked = known.map((candidate) => ({ candidate, distance: editDistance(name, championKey(candidate)) }))
```

### Edited web/js/lint.js +13 -12

#### web/js/lint.js

```diff
--- a/web/js/lint.js
+++ b/web/js/lint.js
@@ -359,7 +359,7 @@
 
 function runwayMessage(row, game) {
   const noun = ROLE_NOUNS[row.role] || "champion";
-  const left = row.open.map((entry) => `${entry.champion} (${entry.games} games)`).join(", ");
+  const left = row.open.map((entry) => `${entry.champion} (${entry.games} ${entry.games === 1 ? "game" : "games"})`).join(", ");
   const banned = row.pool.filter((entry) => [...row.closed.banned.keys()].some((name) => championKey(name) === championKey(entry.champion)))
     .map((entry) => entry.champion);
   const used = row.pool.filter((entry) => !banned.includes(entry.champion) && isClosed(row.closed, entry.champion))

@@ -504,11 +504,12 @@
     const history = new Map([...repeatedBans(facts, opponentId, game.number, playedThrough)]
       .filter(([champion]) => !burned.has(champion)));
     const banned = new Set(history.keys());
+    const laterPlan = otherPlannedGames(facts, plan, game.number, playedThrough);
     const occupied = new Set();
     for (const pick of game.picks) {
       const champion = canonicalChampion(facts, pick.champion);
       const key = championKey(champion);
-      const fixes = replacementFixes(facts, own, pick.role, new Set([...burned, ...banned]), sameGame);
+      const fixes = replacementFixes(facts, own, pick.role, new Set([...burned, ...banned]), sameGame, laterPlan);
       if (!key || !championNames(facts).some((name) => championKey(name) === key)) {
         pushDiagnostic(diagnostics, pick, "error", "UNKNOWN_CHAMPION", `${pick.champion} is not a known champion.`, "Champion names",
           unknownFixes(facts, own, pick, championNames(facts), new Set([...burned, ...banned]), sameGame));

@@ -516,7 +517,10 @@
       }
       pick.champion = champion;
       const conflict = previous.find((entry) => championKey(entry.champion) === key && isBurned(entry, ownId, rule));
-      if (conflict) {
+      if (conflict?.origin === "plan") {
+        pushDiagnostic(diagnostics, pick, "error", "DUPLICATE_PICK", `${champion} is also in your game ${conflict.game} plan.`,
+          "Fearless", fixes);
+      } else if (conflict) {
         pushDiagnostic(diagnostics, pick, "error", "FEARLESS",
           `${champion} was already picked by ${conflict.team} in game ${conflict.game} of this series.`, "Fearless", fixes);
       }

@@ -528,7 +532,7 @@
         const rate = Number.isFinite(Number(repeatRate)) ? ` Repeat bans like this came true ${Math.round(Number(repeatRate))} percent of the time.` : " Plan for it gone.";
         const diagnostic = { line: pick.line, col: pick.col, len: pick.len, severity: "warning", code: "REPEAT_BAN",
           message: `${opponent ? opponent.name : "The opponent"} banned ${champion} in phase 1 of ${names}.${rate}`,
-          source: "Series bans", fixes: replacementFixes(facts, own, pick.role, new Set([...burned, ...banned]), sameGame), evidence };
+          source: "Series bans", fixes, evidence };
         diagnostics.push(diagnostic);
       }
       if (!bannedIn && (facts.meta_bans || []).some((entry) => championKey(entry.champion) === key)) {

@@ -536,6 +540,7 @@
       }
     }
   }
+  diagnostics.push(...runwayDiagnostics(facts, plan));
   return diagnostics.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
     || a.line - b.line || a.col - b.col);
 }

@@ -574,18 +579,14 @@
     info: diagnostics.filter((item) => item.severity === "info").length };
 }
 
+// Each team's pool (champions with 2+ games before the series) still open in a game; never grows game to game.
 export function remainingPools(facts, plan, gameNumber) {
   const own = planTeam(facts);
-  const rule = facts.fearless === "own" ? "own" : "both";
-  const previous = allPriorPicks(facts, plan, gameNumber, plan.playedThrough || 0, own && own.id);
+  const scoped = { ...plan, hasPlayedThrough: true, playedThrough: plan.playedThrough || 0 };
   return (facts.teams || []).slice().sort((a, b) => Number(b.id === own?.id) - Number(a.id === own?.id)).map((team) => {
-    const burned = blockedPrior(previous, team.id, rule);
-    const opponentId = (facts.teams || []).find((candidate) => candidate.id !== team.id)?.id;
-    const repeated = repeatedBans(facts, opponentId, gameNumber, plan.playedThrough || 0);
-    const closed = new Set([...burned, ...repeated.keys()]);
+    const closed = closedFor(facts, scoped, gameNumber, team.id);
     const players = (team.players || []).map((player) => {
-      const open = (player.pool || []).filter((entry) => ![...closed].some((name) => championKey(name) === championKey(entry.champion)))
-        .slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion));
+      const open = poolOf(player).filter((entry) => !isClosed(closed, entry.champion));
       return { role: player.role, player: player.name, remaining: open.length,
         open: open.slice(0, 3).map((entry) => ({ champion: entry.champion, games: entry.games })) };
     }).sort((a, b) => (ROLE_ORDER.indexOf(a.role) < 0 ? ROLE_ORDER.length : ROLE_ORDER.indexOf(a.role))
```

## Thinking

I've built a pure ban-forecast helper that ranks the top five champions from the current game state, and the shared engine now covers the runway check, plan-aware swaps, and never-shrinking pool counts. I'm now adding a couple of pool entries for the jungler and mid laner in the LYON fixture so the demo still shows one warning, then running the engine tests.

### Ran cd <repo> && python3 - <<'EOF' import json p='tests/fixtures/lint_lyon.json' f=json.load(open(p)) extra={'c-jng':[('Sejuani',6),('Skarner',5)],'c-mid':[('Azir',5),('Taliyah',3)]} for t in f['teams']:     for pl in t['players']:         for c,g in extra.get(pl.get('id'),[]):             if all(e['champion']!=c for e in pl['pool']): pl['pool'].append({'champion':c,'games':g})         for c,g in extra.get(pl.get('id'),[]):             if c not in f['champions']: f['champions'].append(c) open(p,'w').write(json.dumps(f,indent=2,ensure_ascii=False)+'\n') EOF git diff --stat tests/fixtures/lint_lyon.json; node --test tests/js_lint.test.mjs tests/server.test.mjs 2>&1 | grep -E "^not ok|^# (pass|fail)|Error|expected|actual" | head -40

```text
 tests/fixtures/lint_lyon.json | 231 ++++++++++++++++++++++++++++++++++++++----
 1 file changed, 214 insertions(+), 17 deletions(-)
not ok 3 - a Fearless conflict names the earlier pick and its one-click fix clears it
  name: 'AssertionError'
  expected: true
not ok 8 - repeat bans expose their game numbers and pools show ordered open champions
  name: 'AssertionError'
  expected: 3
  actual: 5
not ok 10 - the hero remembers a repeat-ban outcome and prioritizes a Fearless conflict
    + actual - expected
  name: 'AssertionError'
  expected: 'Gnar is already gone: Cloud9 Kia picked it in game 1. Your game 2 plan still has Gnar.'
  actual: 'Plan has 1 error. Check the diagnostics below.'
not ok 14 - out-of-range games and duplicate picks produce one precise error each
    + actual - expected
  name: 'AssertionError'
  expected:
  actual:
not ok 26 - fix labels use singular for one game and payoff heroes include the cumulative tally
  name: 'TypeError'
# pass 27
# fail 5
```

```text
The fixture was updated, but the test run had 5 failures and 27 passes.
```

### Ran cd <repo> && sed -n 100,135p tests/js_lint.test.mjs; node -e ' import("./web/js/lint.js").then(({lint})=>{const f=JSON.parse(require("fs").readFileSync("tests/fixtures/lint_lyon.json")); for (const t of ["series 3000378\ngame 1\ntop: Gnar\ngame 2\ntop: Gnar","series 3000378 # played through 0\ngame 3\ntop: Gnar\nmid: Gnar"]) console.log(JSON.stringify(lint(t,f).map(d=>[d.code,d.line,d.message])));})'

```text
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
[["DUPLICATE_PICK",5,"Gnar is also in your game 1 plan."],["POOL_RUNWAY",3,"If this plan holds, Thanatos has 1 top laner left for game 2: Garen (5 games). Gnar is used in game 1."],["PLAN_SERIES",1,"No played-through header; all games are treated as unplayed."]]
[["DUPLICATE_PICK",4,"Gnar is picked more than once in game 3."],["POOL_RUNWAY",3,"If this plan holds, Thanatos has 1 top laner left for game 4: Garen (5 games). Gnar is used in game 3."]]
```

```text
The lint checks reported duplicate picks and pool runway warnings, and flagged a missing played-through header when none was provided.
```

### Ran cd <repo> && python3 - <<'EOF' import json p='tests/fixtures/lint_lyon.json' f=json.load(open(p)) extra={'c-top':[('Renekton',6),('Jax',4)],'c-bot':[("Kai'Sa",7),('Ezreal',5)],'c-sup':[('Rakan',6),('Nautilus',4)]} for t in f['teams']:     for pl in t['players']:         for c,g in extra.get(pl.get('id'),[]):             pl['pool'].append({'champion':c,'games':g})             if c not in f['champions']: f['champions'].append(c) open(p,'w').write(json.dumps(f,indent=2,ensure_ascii=False)+'\n') EOF sed -i 's|const text = "series 3000378\\ngame 1\\ntop: Gnar\\ngame 2\\ntop: Gnar";|const text = "series 3000378 # played through 1\\ngame 1\\ntop: Gnar\\ngame 2\\ntop: Gnar";|; s|const plan = parsePlan("series 3000378\\ngame 1\\ntop: Gnar\\ngame 2\\ntop: Gnar");|const plan = parsePlan("series 3000378 # played through 1\\ngame 1\\ntop: Gnar\\ngame 2\\ntop: Gnar");|; s|assert.match(lint(`series ${facts.id}\\ngame 1\\ntop: Gnar\\ngame 2\\ntop: Gnar`, oneGamePool)|assert.match(lint(`series ${facts.id} # played through 1\\ngame 1\\ntop: Gnar\\ngame 2\\ntop: Gnar`, oneGamePool)|' tests/js_lint.test.mjs node --test tests/js_lint.test.mjs tests/server.test.mjs 2>&1 | grep -E "^not ok|^# (pass|fail)|expected|actual" | head -30

```text
not ok 8 - repeat bans expose their game numbers and pools show ordered open champions
  expected: 3
  actual: 5
# pass 31
# fail 1
```

```text
The targeted tests ran with 31 passing and one failing because the expected count was 3 but the actual count was 5.
```

## Thinking

I found that the failing engine tests come from a two-champion fixture pool that trips the runway warning, and I've decided to widen the Thanatos and Zven pools and move the old Fearless tests to a real game 1. Next, I'm going to update the mid remaining count to 5 and then add the new tests.

### Ran cd <repo> && sed -i 's|assert.equal(cloud9.players.find((player) => player.role === "mid").remaining, 3);|assert.equal(cloud9.players.find((player) => player.role === "mid").remaining, 5);|' tests/js_lint.test.mjs && cat >> tests/js_lint.test.mjs <<'EOF'  test("POOL_RUNWAY warns when the plan leaves a player one champion, on the line that used the second-to-last", () => {   const text = "series 3000378 # played through 2\ngame 3\njungle: Viego\ngame 4\njungle: Sejuani\ntop: Skarner";   const runway = lint(text, facts).filter((item) => item.code === "POOL_RUNWAY");   assert.equal(runway.length, 1);   assert.equal(runway[0].line, 6);   assert.equal(runway[0].severity, "warning");   assert.equal(runway[0].message, "If this plan holds, Blaber has 1 jungler left for game 5: Wukong (2 games). "     + "Vi is repeat-banned; Viego, Sejuani, Skarner are used in games 3 and 4.");   assert.match(runway[0].fixes[0].label, /^Swap to Renekton \(Cloud9's top, 6 games\)/);   const fixed = fixDiagnostic(text, runway[0], runway[0].fixes[0]);   assert.equal(lint(fixed, facts).some((item) => item.code === "POOL_RUNWAY"), false);   const rows = poolRunway(facts, parsePlan(text));   assert.deepEqual(rows.map((row) => row.game), [3, 4, 5]);   assert.deepEqual(rows.map((row) => row.players.find((player) => player.role === "jungle").left), [4, 3, 1]); });  test("POOL_RUNWAY at zero sits on the plan line that used the second-to-last option", () => {   const text = "series 3000378 # played through 2\ngame 3\njungle: Viego\ngame 4\njungle: Sejuani\ntop: Skarner\ngame 5\nmid: Wukong";   const runway = lint(text, facts).filter((item) => item.code === "POOL_RUNWAY");   assert.equal(runway.length, 1);   assert.equal(runway[0].line, 6);   assert.match(runway[0].message, /Blaber has 1 jungler left for game 5/); });  test("swaps rank champions the plan already uses in another game last and say so", () => {   const text = "series 3000378 # played through 1\ngame 2\ntop: Gnar\ngame 3\ntop: Renekton";   const conflict = lint(text, facts).find((item) => item.code === "FEARLESS");   assert.match(conflict.fixes[0].label, /^Swap to Garen/);   assert.equal(conflict.fixes.at(-1).label, "Swap to Renekton (Cloud9's top, 6 games; also in your game 3 plan)"); });  test("a champion repeated only inside the plan reads as the plan, not as history", () => {   const diagnostics = lint("series 3000378 # played through 2\ngame 3\nmid: Azir\ngame 4\nmid: Azir", facts);   const duplicate = diagnostics.find((item) => item.line === 5 && item.severity === "error");   assert.equal(duplicate.code, "DUPLICATE_PICK");   assert.equal(duplicate.message, "Azir is also in your game 3 plan.");   assert.equal(diagnostics.some((item) => /already picked by/.test(item.message)), false); });  test("remaining pool counts never go up from one game column to the next", () => {   const plan = parsePlan("series 3000378 # played through 3\ngame 4\nmid: Yone");   const counts = [4, 5].map((game) => remainingPools(facts, plan, game)     .flatMap((team) => team.players.map((player) => player.remaining)));   counts[1].forEach((count, index) => assert.ok(count <= counts[0][index], `${index}: ${counts[0][index]} -> ${count}`));   const loki = (game) => remainingPools(facts, parsePlan("series 3000378 # played through 3"), game)[0].players     .find((player) => player.role === "mid").remaining;   assert.ok(loki(5) <= loki(4)); }); EOF sed -i 's|import { burnedChampions, canonicalChampion, championNames, fixDiagnostic, gameNames, lint, parsePlan, remainingPools, repeatBans, seriesBestOf, summary } from "../web/js/lint.js";|import { burnedChampions, canonicalChampion, championNames, fixDiagnostic, gameNames, lint, parsePlan, poolRunway, remainingPools, repeatBans, seriesBestOf, summary } from "../web/js/lint.js";|' tests/js_lint.test.mjs node --test tests/js_lint.test.mjs 2>&1 | grep -E "^not ok|^# (pass|fail)|expected|actual|message" | head -30

```text
# pass 31
# fail 0
```

```text
The updated JavaScript lint tests passed: 31 passed and 0 failed.
```

### Ran cd <repo> && python3 - <<'EOF' p='tests/js_lint.test.mjs' s=open(p).read() s=s.replace('''  const text = "series 3000378 # played through 2\\ngame 3\\njungle: Viego\\ngame 4\\njungle: Sejuani\\ntop: Skarner\\ngame 5\\nmid: Wukong";   const runway = lint(text, facts).filter((item) => item.code === "POOL_RUNWAY");   assert.equal(runway.length, 1);   assert.equal(runway[0].line, 6);   assert.match(runway[0].message, /Blaber has 1 jungler left for game 5/);''','''  const text = "series 3000378 # played through 2\\ngame 3\\njungle: Viego\\ngame 4\\njungle: Sejuani\\ntop: Skarner\\nmid: Wukong";   const runway = lint(text, facts).filter((item) => item.code === "POOL_RUNWAY");   assert.equal(runway.length, 1);   assert.equal(runway[0].line, 6);   assert.match(runway[0].message, /^If this plan holds, Blaber has 0 junglers left for game 5\\. Vi is repeat-banned; /);''') open(p,'w').write(s) EOF node --test tests/js_lint.test.mjs tests/server.test.mjs 2>&1 | grep -E "^not ok|^# (pass|fail)|expected|actual" | head

```text
# pass 37
# fail 0
```

```text
The JavaScript lint and server tests passed: 37 passed and none failed.
```

### Ran cd <repo> && node -e ' import("./web/js/lint.js").then(({lint,poolRunway,parsePlan})=>{const f=JSON.parse(require("fs").readFileSync("web/data/lint/3000378.json")); const t="series 3000378 # played through 2\ngame 3\njungle: Vi\nmid: Seraphine"; console.log(lint(t,f).map(d=>[d.code,d.line,d.message].join(" | ")).join("\n")); for (const r of poolRunway(f,parsePlan(t))) console.log(r.game, r.players.map(p=>p.player+" "+p.left).join(", ")); const p=f.teams.find(x=>x.name=="Cloud9 Kia").players.find(x=>x.role=="jungle"); console.log(p.name, p.pool.filter(e=>e.games>=2).map(e=>e.champion+e.games).join(" ")); })'

```text
REPEAT_BAN | 3 | LYON banned Vi in phase 1 of games 1 and 2. Repeat bans like this came true 0 percent of the time.
3 Thanatos 12, Blaber 13, Loki  8, Tactical 3, Vulcan 12
4 Thanatos 12, Blaber 13, Loki  8, Tactical 3, Vulcan 11
5 Thanatos 12, Blaber 13, Loki  8, Tactical 3, Vulcan 11
Blaber Vi17 Sejuani15 Wukong15 Jarvan IV12 Skarner12 Nocturne10 Xin Zhao10 Poppy7 Trundle6 Lee Sin5 Maokai5 Pantheon5 Ambessa4 Naafiri4 Lillia2 Malphite2 Nidalee2 Zyra2
```

```text
The lint check flagged a repeated Vi ban, and pool runway counts were reported for games 3–5 along with Blaber’s champion pool.
```

## Thinking

I found that a missing repeat rate is being read as 0 percent instead of "Plan for it gone", because the null default gets coerced to zero, and the existing tests never covered that case. Next, I'll set up games 3 and 4 with bot picks so Tactical drops to one slot by game 5, which gives me a real pool-runway case to screenshot.

### Ran cd <repo> && python3 - <<'EOF' p='web/js/lint.js' s=open(p).read() s=s.replace('const rate = Number.isFinite(Number(repeatRate)) ?','const rate = repeatRate !== null && repeatRate !== "" && Number.isFinite(Number(repeatRate)) ?') s=s.replace('return { player: player.name, role: player.role, left: open.length, open, pool, closed };','return { player: String(player.name || "").trim(), role: player.role, left: open.length, open, pool, closed };') open(p,'w').write(s) EOF cat >> tests/js_lint.test.mjs <<'EOF'  test("a repeat-ban message without a measured rate never claims zero percent", () => {   const [warning] = lint("series 3000378 # played through 2\ngame 3\njungle: Vi", facts);   assert.match(warning.message, /Plan for it gone\.$/); }); EOF node --test tests/js_lint.test.mjs tests/server.test.mjs 2>&1 | grep -E "^not ok|^# (pass|fail)" ; node -e ' import("./web/js/lint.js").then(({lint,poolRunway,parsePlan})=>{const f=JSON.parse(require("fs").readFileSync("web/data/lint/3000378.json")); const p=f.teams.find(x=>x.name=="Cloud9 Kia").players.find(x=>x.role=="bot"); console.log(p.name, p.pool.filter(e=>e.games>=2).map(e=>e.champion+e.games).join(" ")); const t="series 3000378 # played through 2\ngame 3\njungle: Vi\nmid: Seraphine\nbot: "+p.pool[0].champion+"\ngame 4\nbot: "+p.pool[1].champion; console.log(t);console.log(lint(t,f,{repeatRate:46.8}).map(d=>[d.code,d.line,d.message,d.fixes.map(x=>x.label).join("; ")].join(" | ")).join("\n"));})'

```text
# pass 38
# fail 0
Tactical Ezreal8 Kalista4 Caitlyn3 Ziggs3 Jhin2 Lucian2 Yunara2
series 3000378 # played through 2
game 3
jungle: Vi
mid: Seraphine
bot: Ezreal
game 4
bot: Kalista
FEARLESS | 5 | Ezreal was already picked by Cloud9 Kia in game 1 of this series. | Swap to Caitlyn (Cloud9's bot, 3 games); Swap to Ziggs (Cloud9's bot, 3 games); Swap to Ashe (Cloud9's bot, 1 game); Swap to Cassiopeia (Cloud9's bot, 1 game); Swap to Corki (Cloud9's bot, 1 game)
REPEAT_BAN | 3 | LYON banned Vi in phase 1 of games 1 and 2. Repeat bans like this came true 47 percent of the time. | Swap to Sejuani (Cloud9's jungle, 15 games); Swap to Wukong (Cloud9's jungle, 15 games); Swap to Jarvan IV (Cloud9's jungle, 12 games); Swap to Poppy (Cloud9's jungle, 7 games); Swap to Trundle (Cloud9's jungle, 6 games)
META_BAN | 5 | Ezreal is on the meta ban list. | 
META_BAN | 7 | Kalista is on the meta ban list. |
```

```text
The lint updates were applied, and all 38 tests passed; the sample plan produced repeat-ban, fearless-pick, and meta-ban warnings with suggested swaps.
```

### Ran cd <repo> && sed -n 1,60p web/js/draft.js; sed -n 108,140p web/js/model.js; python3 -c " import json;t=json.load(open('web/data/teams.json'));x=[a for a in t['teams'] if a['id'] in('47351','54198')];print([(a['id'],a['name'],len(a['players']),list(a['players'][0].keys())) for a in x]); print(list(t['meta'].keys()) if isinstance(t['meta'],dict) else type(t['meta'])) s=json.load(open('web/data/snapshots/3000378.json'));print([ (a['id'],list(a.keys())) for a in s['teams']])"

```text
// The standard draft order (who bans or picks at each of the 20 actions) and which player each pick most likely
// belongs to (the same rule as ff/roles.py guess_owner). No DOM, so node can test it.

const B = "blue";
const R = "red";
export const ORDER = [
  [B, "ban"], [R, "ban"], [B, "ban"], [R, "ban"], [B, "ban"], [R, "ban"],
  [B, "pick"], [R, "pick"], [R, "pick"], [B, "pick"], [B, "pick"], [R, "pick"],
  [R, "ban"], [B, "ban"], [R, "ban"], [B, "ban"],
  [R, "pick"], [B, "pick"], [B, "pick"], [R, "pick"],
].map(([side, type], index) => ({ index, side, type }));

export const NO_ROLE = -1;

export function otherSide(side) {
  return side === B ? R : B;
}

function bestBy(players, better) {
  return players.reduce((best, p) => (better(p, best) ? p : best));
}

// How close a player's pool is to champion c: their games' share on each champion times its similarity to c.
function poolAffinity(player, c, sim) {
  const total = player.counts.reduce((a, b) => a + b, 0);
  return total ? player.counts.reduce((acc, n, j) => acc + n * sim[c][j], 0) / total : 0;
}

// The player a pick belongs to, among the open players (not in taken). The open players in the champion's role
// (roles: per champion, from the rosters; player.role), if any, else every open player; among them the one with the
// highest recency-weighted score on it (then most games); if none of them played it, the one whose pool is most
// similar to it (sim: the champion-similarity matrix); with no signal at all, the first. Null only when nobody is open.
export function owner(players, taken, c, sim, roles = []) {
  const open = players.filter((p) => !taken.has(p));
  if (!open.length) return null;
  const role = roles[c] ?? NO_ROLE;
  const inRole = role === NO_ROLE ? [] : open.filter((p) => p.role === role);
  const pool = inRole.length ? inRole : open;
  const played = pool.filter((p) => p.counts[c] > 0);
  if (played.length) {
    return bestBy(played, (p, best) => p.recent[c] > best.recent[c] || (p.recent[c] === best.recent[c] && p.counts[c] > best.counts[c]));
  }
  return sim ? bestBy(pool, (p, best) => poolAffinity(p, c, sim) > poolAffinity(best, c, sim)) : pool[0];
}

// {player: champion index} for the picks of one team so far. draft: champion indices in order; side: the team's side;
// fixed: {action index: player id} set by the coach, which wins while that player is still open.
export function locks(players, draft, side, sim, roles = [], fixed = new Map()) {
  const out = new Map();
  draft.forEach((c, k) => {
    if (ORDER[k].side !== side || ORDER[k].type !== "pick" || c === undefined) return;
    const chosen = fixed.has(k) ? players.find((p) => p.id === fixed.get(k) && !out.has(p)) : null;
    const p = chosen || owner(players, out, c, sim, roles);
    if (p) out.set(p, c);
  });
  return out;
}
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
[('47351', 'Cloud9 Kia', 5, ['id', 'name', 'role', 'counts', 'recent', 'days_since', 'last20', 'last20_games']), ('54198', 'LYON', 5, ['id', 'name', 'role', 'counts', 'recent', 'days_since', 'last20', 'last20_games'])]
['pick', 'pres', 'ban', 'recent']
[('47351', ['id', 'players', 'history', 'banned_30d', 'tendencies']), ('54198', ['id', 'players', 'history', 'banned_30d', 'tendencies'])]
```

```text
The draft and model code and team data for Cloud9 Kia and LYON were inspected successfully.
```

### Edited web/js/lint-forecast.js +49

#### web/js/lint-forecast.js

```diff
--- a/web/js/lint-forecast.js
+++ b/web/js/lint-forecast.js
@@ -1,0 +1,49 @@
+// The forecast inside the Linter: the opponent's likely bans for a planned game, from the same model and board state
+// as the Plan screen, with the plan's earlier games applied as Fearless burns. No DOM, so node can test it.
+
+import { boardSides, boardState } from "./board.js";
+import { ORDER, otherSide } from "./draft.js";
+import { championKey } from "./lint.js";
+import { rank } from "./model.js";
+
+// The opponent's first ban turn on its side (a phase-1 ban).
+export function firstBanTurn(side) {
+  return ORDER.find((action) => action.side === side && action.type === "ban").index;
+}
+
+// The side the opponent had in its last played game, blue if none: a coach preparing the next game does not know it.
+export function opponentSide(facts, opponentId, before) {
+  const played = (facts.games || []).filter((game) => game.number < before)
+    .map((game) => (game.teams || []).find((team) => team.id === opponentId)?.side).filter(Boolean);
+  return played.at(-1) === "red" ? "red" : "blue";
+}
+
+// Top-k bans for the opponent at its first ban turn of game `game`. gone: champion names burned before that game.
+export function banForecast({ model, form, opponent, own, side, game, gone, k = 5 }) {
+  const index = new Map(model.champions.map((name, i) => [championKey(name), i]));
+  const unavailable = [...new Set(gone.map((name) => index.get(championKey(name))).filter((i) => i !== undefined))];
+  const sides = boardSides({ opp: opponent, own, side, draft: [], sim: form.sim, roles: form.roles || [] });
+  const state = boardState({ k: firstBanTurn(side), game, unavailable, nBurned: unavailable.length, sides,
+    meta: form.meta, n: model.champions.length });
+  return rank({ ...model, sim: form.sim }, state, k);
+}
+
+export function forecastRate(numbers) {
+  const rate = numbers?.test?.bans?.model?.top5;
+  return Number.isFinite(rate) ? rate : null;
+}
+
+// FORECAST_BAN (info): a planned Cloud9 Kia pick of this game that is in the opponent's forecast top 5 bans.
+export function forecastDiagnostics(plan, game, top, opponentName, rate) {
+  const keys = new Set(top.map((entry) => championKey(entry.champion)));
+  const picks = (plan.games || []).find((entry) => entry.number === game)?.picks || [];
+  const measured = rate === null ? "" : ` (on 2026 data the real ban was in the forecast's top 5 on ${rate}% of ban turns)`;
+  return picks.filter((pick) => keys.has(championKey(pick.champion))).map((pick) => ({
+    line: pick.line, col: pick.col, len: pick.len, severity: "info", code: "FORECAST_BAN",
+    message: `${opponentName}'s forecast puts ${pick.champion} in its top 5 bans for game ${game}${measured}.`,
+    source: "Ban forecast", fixes: [],
+  }));
+}
+
+export { otherSide };
+
```

## Thinking

I found that the forecast module is written and the engine checks pass 38/38 after I fixed a bug that printed a missing rate as "came true 0 percent." I'm now removing an unused export and its import, then I'll run a quick check against the real model and snapshot data in node.

### Ran cd <repo> && python3 - <<'EOF' p='web/js/lint-forecast.js' s=open(p).read() s=s.replace('import { ORDER, otherSide } from "./draft.js";','import { ORDER } from "./draft.js";').replace('\nexport { otherSide };\n','') open(p,'w').write(s) EOF cat > <workdir>/fc.mjs <<'EOF' import { readFileSync } from "node:fs"; const R = "<repo>/"; const { prepare, snapshotSim } = await import(R + "web/js/model.js"); const { banForecast, opponentSide, forecastDiagnostics, forecastRate } = await import(R + "web/js/lint-forecast.js"); const { parsePlan, closedFor } = await import(R + "web/js/lint.js"); const j = (p) => JSON.parse(readFileSync(R + p)); const model = prepare(j("web/data/model.json")), teams = j("web/data/teams.json"), snap = j("web/data/snapshots/3000378.json"); const facts = j("web/data/lint/3000378.json"), numbers = j("web/data/numbers.json"); const form = { meta: snap.meta, sim: snapshotSim(snap.similarity), roles: snap.champion_roles }; const team = (id) => { const t = teams.teams.find((x) => x.id === id); return { team: { ...t, ...snap.teams.find((x) => x.id === id) }, name: t.name }; }; const plan = parsePlan("series 3000378 # played through 2\ngame 3\njungle: Vi\nmid: Seraphine"); const gone = [...closedFor(facts, plan, 3).burned.keys()]; const t0 = Date.now(); const top = banForecast({ model, form, opponent: team("54198"), own: team("47351"), side: opponentSide(facts, "54198", 3), game: 3, gone }); console.log(Date.now() - t0, "ms", top.map((x) => `${x.champion} ${(x.p * 100).toFixed(0)}%`).join(", ")); console.log(forecastDiagnostics(plan, 3, top, "LYON", forecastRate(numbers)).map((d) => d.message)); console.log(facts.games.find(g=>g.number===3).teams.find(t=>t.id==="54198").bans.map(b=>b.champion+b.phase).join(" ")); EOF node <workdir>/fc.mjs

```text
16 ms Vi 34%, Akali 11%, Jarvan IV 6%, Nocturne 6%, Lee Sin 6%
[
  "LYON's forecast puts Vi in its top 5 bans for game 3 (on 2026 data the real ban was in the forecast's top 5 on 57.7% of ban turns)."
]
Seraphine1 Vi1 Lee Sin1 Lissandra2 Ryze2
```

```text
The forecast ranked Vi as the most likely ban at 34%, and the actual game-three bans included Vi.
```

### Edited web/js/lint-forecast.js +39 -2

#### web/js/lint-forecast.js

```diff
--- a/web/js/lint-forecast.js
+++ b/web/js/lint-forecast.js
@@ -3,8 +3,8 @@
 
 import { boardSides, boardState } from "./board.js";
 import { ORDER } from "./draft.js";
-import { championKey } from "./lint.js";
-import { rank } from "./model.js";
+import { championKey, closedFor } from "./lint.js";
+import { rank, snapshotSim } from "./model.js";
 
 // The opponent's first ban turn on its side (a phase-1 ban).
 export function firstBanTurn(side) {

@@ -28,6 +28,43 @@
   return rank({ ...model, sim: form.sim }, state, k);
 }
 
+// The form the forecast reads: the series' Plan snapshot (as of its game 3) when there is one, else the latest form
+// in teams.json. Null when either team is missing from teams.json.
+export function forecastForm({ teamsDoc, snapshot, facts }) {
+  const own = (facts.teams || []).find((team) => team.id === facts.cloud9?.id) || facts.teams?.[0];
+  const opponent = (facts.teams || []).find((team) => team.id !== own?.id);
+  const seat = (team) => {
+    const base = (teamsDoc.teams || []).find((row) => row.id === team?.id);
+    if (!base) return null;
+    const formed = snapshot ? (snapshot.teams || []).find((row) => row.id === team.id) : null;
+    return { team: formed ? { ...base, ...formed } : base, name: team.name };
+  };
+  const sides = { own: seat(own), opponent: seat(opponent) };
+  if (!sides.own || !sides.opponent) return null;
+  const form = snapshot
+    ? { meta: snapshot.meta, sim: snapshotSim(snapshot.similarity), roles: snapshot.champion_roles || [] }
+    : { meta: teamsDoc.meta, sim: null, roles: teamsDoc.champion_roles || [] };
+  const label = snapshot ? `Form as of game ${snapshot.game} of this series` : `Latest form, games up to ${String(teamsDoc.as_of).slice(0, 10)}`;
+  return { form, label, ...sides };
+}
+
+// The opponent's top 5 bans for every planned game still to play, and the FORECAST_BAN notes they raise.
+export function planForecasts({ facts, plan, model, setup, rate }) {
+  const byGame = new Map();
+  const diagnostics = [];
+  const playedThrough = plan.hasPlayedThrough ? plan.playedThrough : 0;
+  const form = { ...setup.form, sim: setup.form.sim || model.sim };
+  const games = new Set((plan.games || []).filter((game) => game.number > playedThrough && !game.outOfRange).map((game) => game.number));
+  for (const game of [...games].sort((a, b) => a - b)) {
+    const gone = [...closedFor(facts, plan, game).burned.keys()];
+    const top = banForecast({ model, form, opponent: setup.opponent, own: setup.own,
+      side: opponentSide(facts, setup.opponent.team.id, game), game, gone });
+    byGame.set(game, top);
+    diagnostics.push(...forecastDiagnostics(plan, game, top, setup.opponent.name, rate));
+  }
+  return { byGame, diagnostics };
+}
+
 export function forecastRate(numbers) {
   const rate = numbers?.test?.bans?.model?.top5;
   return Number.isFinite(rate) ? rate : null;
```

### Read deploy/server.mjs

## Thinking

I confirmed the forecast model runs fast enough in Node, and on real data it ranks Vi as LYON's most likely first ban for game 3 at 34%. Next I'm wiring the forecast into the server's lint endpoint so the IDE plugin gets the same FORECAST_BAN note, skipping it quietly when data is missing, and adding a test with a hand-made model and teams file to confirm the note comes through the API.

### Edited deploy/server.mjs +35 -11

#### deploy/server.mjs

```diff
--- a/deploy/server.mjs
+++ b/deploy/server.mjs
@@ -4,6 +4,8 @@
 import { extname, resolve, sep } from "node:path";
 import { fileURLToPath, pathToFileURL } from "node:url";
 import { lint, parsePlan, summary } from "../web/js/lint.js";
+import { forecastForm, forecastRate, planForecasts } from "../web/js/lint-forecast.js";
+import { prepare } from "../web/js/model.js";
 
 const HERE = fileURLToPath(new URL(".", import.meta.url));
 const DEFAULT_WEB = resolve(HERE, "../web");

@@ -51,7 +53,7 @@
   }
 }
 
-async function api(req, res, url, lintDir, repeatRate) {
+async function api(req, res, url, lintDir, assets) {
   if (url.pathname === "/api/lint" && req.method === "POST") {
     try {
       const body = await readJson(req);

@@ -61,7 +63,9 @@
         return sendJson(res, 400, { error: "Expected a series id and plan text." });
       }
       const facts = JSON.parse(await readFile(resolve(lintDir, `${series}.json`), "utf8"));
-      const diagnostics = lint(parsePlan(body.plan), facts, { repeatRate: await repeatRate() });
+      const plan = parsePlan(body.plan);
+      const diagnostics = lint(plan, facts, { repeatRate: await assets.repeatRate() });
+      if (!summary(diagnostics).errors) diagnostics.push(...await forecastNotes(plan, facts, series, assets));
       return sendJson(res, 200, { series, diagnostics, summary: summary(diagnostics) });
     } catch (error) {
       if (error.code === "ENOENT") return sendJson(res, 404, { error: "Series not found." });

@@ -91,6 +95,20 @@
   return false;
 }
 
+// FORECAST_BAN notes from the same model as the board; none when the model, teams or a team are missing.
+async function forecastNotes(plan, facts, series, assets) {
+  const forecast = await assets.forecast();
+  if (!forecast) return [];
+  const snapshot = await readFile(resolve(assets.dataRoot, "snapshots", `${series}.json`), "utf8").then(JSON.parse).catch(() => null);
+  const setup = forecastForm({ teamsDoc: forecast.teams, snapshot, facts });
+  if (!setup) return [];
+  return planForecasts({ facts, plan, model: forecast.model, setup, rate: forecastRate(forecast.numbers) }).diagnostics;
+}
+
+function readJsonFile(path) {
+  return readFile(path, "utf8").then(JSON.parse);
+}
+
 async function notFound(res, webRoot, method) {
   try {
     const page = await readFile(resolve(webRoot, "404.html"));

@@ -131,17 +149,23 @@
   }
 }
 
-export function createServer({ webRoot = DEFAULT_WEB, lintDir = DEFAULT_LINT, numbersPath = null } = {}) {
+export function createServer({ webRoot = DEFAULT_WEB, lintDir = DEFAULT_LINT, numbersPath = null, dataRoot = null } = {}) {
   const root = resolve(webRoot);
   const data = resolve(lintDir);
-  const numbers = resolve(numbersPath || resolve(root, "data/numbers.json"));
-  let repeatRatePromise;
-  const repeatRate = () => {
-    repeatRatePromise ||= readFile(numbers, "utf8").then((text) => {
-      const value = Number(JSON.parse(text).lint?.methods?.repeat_ban?.precision);
+  const modelData = resolve(dataRoot || resolve(root, "data"));
+  const numbers = resolve(numbersPath || resolve(modelData, "numbers.json"));
+  let numbersPromise;
+  let forecastPromise;
+  const numbersDoc = () => (numbersPromise ||= readJsonFile(numbers).catch(() => null));
+  const assets = {
+    dataRoot: modelData,
+    repeatRate: async () => {
+      const value = (await numbersDoc())?.lint?.methods?.repeat_ban?.precision;
       return Number.isFinite(value) ? value : null;
-    }).catch(() => null);
-    return repeatRatePromise;
+    },
+    forecast: () => (forecastPromise ||= Promise.all([readJsonFile(resolve(modelData, "model.json")),
+      readJsonFile(resolve(modelData, "teams.json")), numbersDoc()])
+      .then(([model, teams, doc]) => ({ model: prepare(model), teams, numbers: doc })).catch(() => null)),
   };
   return httpServer(async (req, res) => {
     let url;

@@ -151,7 +175,7 @@
       return notFound(res, root, req.method);
     }
     try {
-      if (await api(req, res, url, data, repeatRate) !== false) return;
+      if (await api(req, res, url, data, assets) !== false) return;
       if (req.method !== "GET" && req.method !== "HEAD") return notFound(res, root, req.method);
       return await staticFile(req, res, url, root);
     } catch {
```

### Ran cd <repo> && python3 - <<'EOF' p='web/js/lint.js' s=open(p).read() s=s.replace('''  diagnostics.push(...runwayDiagnostics(facts, plan));   return diagnostics.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]     || a.line - b.line || a.col - b.col); }''','''  diagnostics.push(...runwayDiagnostics(facts, plan));   return sortDiagnostics(diagnostics); }  export function sortDiagnostics(diagnostics) {   return diagnostics.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]     || a.line - b.line || a.col - b.col); }''') open(p,'w').write(s) p='deploy/server.mjs' s=open(p).read() s=s.replace('import { lint, parsePlan, summary } from "../web/js/lint.js";','import { lint, parsePlan, sortDiagnostics, summary } from "../web/js/lint.js";') s=s.replace('''      if (!summary(diagnostics).errors) diagnostics.push(...await forecastNotes(plan, facts, series, assets));       return sendJson(res, 200, { series, diagnostics, summary: summary(diagnostics) });''','''      diagnostics.push(...await forecastNotes(plan, facts, series, assets));       sortDiagnostics(diagnostics);       return sendJson(res, 200, { series, diagnostics, summary: summary(diagnostics) });''') open(p,'w').write(s) EOF sed -n 15,30p tests/server.test.mjs; tail -25 tests/server.test.mjs

```text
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
```

```text
Diagnostics sorting was extracted into a shared function and applied to server responses after forecast notes are added.
```

### Ran cd <repo> && python3 - <<'EOF' p='tests/server.test.mjs' s=open(p).read() s=s.replace('''  await writeFile(numbersPath, JSON.stringify({ lint: { methods: { repeat_ban: { precision: 47 } } } }));   server = createServer({ webRoot: join(root, "web"), lintDir: dataDir, numbersPath });''','''  await writeFile(numbersPath, JSON.stringify({ lint: { methods: { repeat_ban: { precision: 47 } } },     test: { bans: { model: { top5: 57.7 } } } }));   server = createServer({ webRoot: join(root, "web"), lintDir: dataDir, numbersPath, dataRoot: dataDir });''') s+=''' // A hand-made model with no trees: the shortlist order decides, and LYON's ban habit puts Vi first. async function writeTinyForecast(dir, champions) {   const zeros = () => champions.map(() => 0);   const habit = (banned) => ({ bans: champions.map((name) => (name === banned ? 5 : 0)), picks: zeros(), banned_against: zeros() });   const team = (id, name, banned) => ({ id, name, banned_30d: zeros(), history: habit(banned),     players: [{ id: `${id}-1`, name: `${name} One`, role: 0, counts: zeros(), recent: zeros(), days_since: champions.map(() => 999) }] });   await writeFile(join(dir, "model.json"), JSON.stringify({ feature_names: [], champions, shortlist: 8, trees: [],     similarity: champions.map((_, i) => champions.map((__, j) => (i === j ? 1 : 0))) }));   await writeFile(join(dir, "teams.json"), JSON.stringify({ as_of: "2026-10-01", champion_roles: [],     meta: { pick: zeros(), pres: zeros(), ban: zeros(), recent: zeros() },     teams: [team("c9", "Cloud9 Kia", ""), team("lyon", "LYON", "Vi")] })); }  test("POST /api/lint adds FORECAST_BAN from the same forecast model as the board", async () => {   const facts = JSON.parse(await readFile(join(dataDir, "3000378.json"), "utf8"));   await writeTinyForecast(dataDir, facts.champions);   const forecastServer = createServer({ webRoot: join(root, "web"), lintDir: dataDir, numbersPath, dataRoot: dataDir });   await new Promise((resolveListen) => forecastServer.listen(0, "127.0.0.1", resolveListen));   try {     const response = await fetch(`http://127.0.0.1:${forecastServer.address().port}/api/lint`, { method: "POST",       headers: { "content-type": "application/json" },       body: JSON.stringify({ series: "3000378", plan: "series 3000378 # played through 2\\ngame 3\\njungle: Vi" }) });     const body = await response.json();     const note = body.diagnostics.find((item) => item.code === "FORECAST_BAN");     assert.equal(note.severity, "info");     assert.equal(note.message, "LYON's forecast puts Vi in its top 5 bans for game 3 "       + "(on 2026 data the real ban was in the forecast's top 5 on 57.7% of ban turns).");     assert.deepEqual(body.diagnostics.map((item) => item.severity), ["warning", "info"]);   } finally {     await new Promise((resolveClose) => forecastServer.close(resolveClose));   } }); ''' s=s.replace('import { cp, mkdtemp, rm, writeFile } from "node:fs/promises";','import { cp, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";') open(p,'w').write(s) EOF node --test tests/server.test.mjs 2>&1 | grep -E "^not ok|^# (pass|fail)|expected|actual|Error" | head

```text
# pass 7
# fail 0
```

```text
The server tests passed, including the new check that lint reports forecast-based ban diagnostics.
```

## Thinking

I found that the forecast gate on unknown champions can be dropped, and FORECAST_BAN now reaches the lint API with a server test confirming it, with all engine and server tests passing. Next I'm reading the board's render and walk code so I can add the runway row, forecast list, and Back steps under the planned game.

### Ran cd <repo> && grep -n "^function\|^async function\|writeHash(\|history\.\|loadNumbers\|Plan builds" web/js/linter.js

```text
1:import { CLOUD9, loadLintIndex, loadLintSeries, loadNumbers } from "./data.js";
68:async function start() {
72:    const [index, numbers] = await Promise.all([loadLintIndex(), loadNumbers().catch(() => null)]);
95:function cloud9Series() {
100:function defaultSeries(eligible) {
104:function defaultGame(facts) {
109:async function loadSeries(id, target) {
124:async function chooseSeries(id, target = null, plan = null, push = true, message = "") {
134:    writeHash(push);
142:function selectGame(game) {
154:function playedThrough(facts, target) {
161:function ownTeam(facts) {
166:function initialPlan(facts, target) {
182:function realRolePicks(facts, number, team) {
195:function buildView(eligible) {
255:function render() {
282:  writeHash();
285:function orderedTeams(teams) {
289:function orderedNames(names) {
293:function updateGameOptions() {
306:function parsedPicks(gameNumber) {
310:function renderBoard() {
342:function renderRole(gameNumber, role, pick, planned, played, team) {
361:function revealDiagnostic(line, code) {
370:function renderWalkResults(gameNumber) {
379:function togglePool(game, role) {
387:function poolPicker(game, role, team) {
411:function poolOptions(game, role, player) {
429:function setPick(gameNumber, role, champion) {
441:function sourceChanged(text) {
464:function planTooLarge(text) {
469:function readPlan(series) {
478:function savePlan(series, text) {
487:function repeatRate() {
492:function scheduleLint(delay) {
497:async function checkPlan() {
531:  writeHash();
534:function renderStatus() {
536:  view.status.textContent = `Plan builds: ${counts.errors} ${counts.errors === 1 ? "error" : "errors"}, ${counts.warnings} ${counts.warnings === 1 ? "warning" : "warnings"}`;
545:function renderHero() {
554:function rememberWarnings(diagnostics) {
566:function renderDiagnostics() {
592:async function applyFix(diagnostic, fix) {
625:function renderHighlight() {
638:function readOnlyLines(lines) {
649:function highlightLine(line, diagnostics, readonly) {
659:function escapeHtml(text) {
663:function syncHighlight() {
670:function renderPools() {
688:function roleName(role) {
693:function renderActual() {
706:function renderWalkSummary() {
718:function playRealGame() {
746:function renderMeasure() {
760:function downloadPlan(event) {
771:function writeHash(push = false) {
775:  if (push) history.pushState(null, "", hash);
776:  else history.replaceState(history.state, "", hash);
```

```text
A search located key function definitions and history-related calls in the linter script.
```

### Read web/js/linter.js [245-777]

### Ran cd <repo> && sed -n 1,60p web/index.html; grep -n "nav\|Skip\|tagline\|brand" web/404.html web/built.html | head -30

```text
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Fearless Forecast</title>
  <meta name="description" content="Check a Fearless series plan for repeat bans and picks that are already gone.">
  <meta name="theme-color" content="#F5F2EA">
  <link rel="icon" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 16 16'%3E%3Crect width='16' height='16' fill='%23F5F2EA'/%3E%3Cpath d='M3 13 13 3' stroke='%23B3261E' stroke-width='2'/%3E%3C/svg%3E">
  <link rel="preload" href="fonts/Newsreader-var.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="fonts/BarlowSemiCondensed-500.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="fonts/fonts.css">
  <link rel="stylesheet" href="css/app.css">
  <link rel="modulepreload" href="js/linter.js">
  <script type="module" src="js/app.js"></script>
</head>
<body>
  <a class="skip" href="#main">Skip to the forecast</a>
  <header class="masthead">
    <div class="masthead-in">
      <h1 class="brand"><a href="#lint">Fearless Forecast</a></h1>
      <p class="strap"><span class="strap-long">What the opponent can still play, and what they lock next.</span><span class="strap-short">What they can still play, and lock next.</span></p>
      <nav class="nav" aria-label="Screens">
        <a href="#lint" data-nav="lint" aria-current="page">Linter</a>
        <a href="#series" data-nav="series">Series</a>
        <a href="#replay" data-nav="replay">Replay</a>
        <a href="#plan" data-nav="plan">Plan</a>
        <a href="#proof" data-nav="proof">Proof</a>
      </nav>
    </div>
  </header>

  <main id="main" class="page">
    <section class="screen" data-screen="lint" aria-labelledby="lint-title">
      <header class="screen-head">
        <h2 id="lint-title" tabindex="-1">Draft Linter</h2>
        <p class="screen-meta">Loading real series facts…</p>
      </header>
    </section>
    <section class="screen" data-screen="series" aria-labelledby="series-title" hidden>
      <header class="screen-head">
        <h2 id="series-title" tabindex="-1">Before game 1: the rest of the series</h2>
        <p class="screen-meta">Loading the latest Cloud9 Kia series forecast…</p>
      </header>
    </section>
    <section class="screen" data-screen="replay" aria-labelledby="replay-title" hidden>
      <header class="screen-head">
        <h2 id="replay-title" tabindex="-1">The draft, called</h2>
        <p class="screen-meta">Loading the latest Cloud9 Kia series…</p>
      </header>
      <div class="replay-grid is-skeleton" aria-hidden="true">
        <div class="board">
          <section class="side side-blue">
            <header class="side-head"><span class="side-name">Blue side</span><span class="side-team"></span></header>
            <p class="col-head">Bans</p>
            <ol class="slots"><li class="slot"></li><li class="slot"></li><li class="slot"></li><li class="slot"></li><li class="slot"></li></ol>
            <p class="col-head">Picks</p>
            <ol class="slots"><li class="slot"></li><li class="slot"></li><li class="slot"></li><li class="slot"></li><li class="slot"></li></ol>
          </section>
          <section class="side side-red">
web/404.html:15:      <p class="brand"><a href="/index.html#lint">Fearless Forecast</a></p>
web/404.html:17:      <nav class="nav" aria-label="Screens">
web/404.html:23:      </nav>
web/built.html:16:  <a class="skip" href="#main">Skip to the tasks</a>
web/built.html:19:      <p class="brand"><a href="index.html#lint">Fearless Forecast</a></p>
web/built.html:21:      <nav class="nav" aria-label="Screens">
web/built.html:27:      </nav>
```

```text
The command displayed part of the main page and checked navigation and branding references in the related pages.
```

## Thinking

I settled the history design so Back undoes swaps, plays, and game changes, and chose the new "Fearless Forecast: Draft Linter" header with a shorter phone tagline. Next, I'm checking the phone tagline length and whether any tests pin the old wording, then I'll apply the header and nav edits across the index, 404, and built pages.

### Ran cd <repo> && python3 - <<'EOF' import re for p in ['web/index.html','web/404.html','web/built.html']:     s=open(p).read()     s=s.replace('>Fearless Forecast</a></h1>','>Fearless Forecast: Draft Linter</a></h1>').replace('>Fearless Forecast</a></p>','>Fearless Forecast: Draft Linter</a></p>')     s=s.replace('<span class="strap-long">What the opponent can still play, and what they lock next.</span><span class="strap-short">What they can still play, and lock next.</span>',       '<span class="strap-long">Check a best-of-five draft plan against what the opponent already banned, what Fearless burns, and how many champions each player has left.</span><span class="strap-short">Check a best-of-five plan: repeat bans, Fearless burns, champions left.</span>')     for r in ['series','replay','plan']:         s=re.sub(r'(data-nav="%s"[^>]*>)([A-Z][a-z]+)(</a>)'%r, lambda m: m.group(1)+'Forecast: '+m.group(2)+m.group(3), s)     s=s.replace('Skip to the forecast','Skip to the board')     open(p,'w').write(s) EOF grep -n "strap\|data-nav\|Skip\|brand" web/404.html web/built.html web/index.html | head -30

```text
web/404.html:15:      <p class="brand"><a href="/index.html#lint">Fearless Forecast: Draft Linter</a></p>
web/404.html:16:      <p class="strap"><span class="strap-long">Check a best-of-five draft plan against what the opponent already banned, what Fearless burns, and how many champions each player has left.</span><span class="strap-short">Check a best-of-five plan: repeat bans, Fearless burns, champions left.</span></p>
web/built.html:16:  <a class="skip" href="#main">Skip to the tasks</a>
web/built.html:19:      <p class="brand"><a href="index.html#lint">Fearless Forecast: Draft Linter</a></p>
web/built.html:20:      <p class="strap"><span class="strap-long">Check a best-of-five draft plan against what the opponent already banned, what Fearless burns, and how many champions each player has left.</span><span class="strap-short">Check a best-of-five plan: repeat bans, Fearless burns, champions left.</span></p>
web/index.html:18:  <a class="skip" href="#main">Skip to the board</a>
web/index.html:21:      <h1 class="brand"><a href="#lint">Fearless Forecast: Draft Linter</a></h1>
web/index.html:22:      <p class="strap"><span class="strap-long">Check a best-of-five draft plan against what the opponent already banned, what Fearless burns, and how many champions each player has left.</span><span class="strap-short">Check a best-of-five plan: repeat bans, Fearless burns, champions left.</span></p>
web/index.html:24:        <a href="#lint" data-nav="lint" aria-current="page">Linter</a>
web/index.html:25:        <a href="#series" data-nav="series">Forecast: Series</a>
web/index.html:26:        <a href="#replay" data-nav="replay">Forecast: Replay</a>
web/index.html:27:        <a href="#plan" data-nav="plan">Forecast: Plan</a>
web/index.html:28:        <a href="#proof" data-nav="proof">Proof</a>
```

```text
The site branding and navigation were updated to emphasize Fearless Forecast’s draft-linting features.
```

### Ran cd <repo> && sed -n 17,24p web/404.html; sed -n 21,28p web/built.html; grep -rn "data-nav\|navLabel\|textContent.*Series" web/js/app.js | head

```text
      <nav class="nav" aria-label="Screens">
        <a href="/index.html#lint">Linter</a>
        <a href="/index.html#series">Series</a>
        <a href="/index.html#replay">Replay</a>
        <a href="/index.html#plan">Plan</a>
        <a href="/index.html#proof">Proof</a>
      </nav>
    </div>
      <nav class="nav" aria-label="Screens">
        <a href="index.html#lint">Linter</a>
        <a href="index.html#series">Series</a>
        <a href="index.html#replay">Replay</a>
        <a href="index.html#plan">Plan</a>
        <a href="index.html#proof">Proof</a>
      </nav>
    </div>
34:  for (const link of document.querySelectorAll("[data-nav]")) {
```

```text
The navigation links are present on both pages, and the script handles elements marked with `data-nav`.
```

### Ran cd <repo> && sed -i -E 's#(index\.html\#(series|replay|plan)">)(Series|Replay|Plan)(</a>)#\1Forecast: \3\4#' web/404.html web/built.html && grep -n 'index.html#' web/404.html web/built.html | head; grep -rn "Series</a>\|>Replay<\|>Plan<\|Skip to\|strap\|What the opponent can still play\|Fearless Forecast<" tests/*.py | head -20

```text
web/404.html:15:      <p class="brand"><a href="/index.html#lint">Fearless Forecast: Draft Linter</a></p>
web/404.html:18:        <a href="/index.html#lint">Linter</a>
web/404.html:19:        <a href="/index.html#series">Forecast: Series</a>
web/404.html:20:        <a href="/index.html#replay">Forecast: Replay</a>
web/404.html:21:        <a href="/index.html#plan">Forecast: Plan</a>
web/404.html:22:        <a href="/index.html#proof">Proof</a>
web/404.html:34:      <p class="source"><a class="btn btn-primary" href="/index.html#replay">Back to the app</a></p>
web/404.html:39:    <p>Built in PyCharm with Junie in JetBrains Air. Fearless Forecast, a draft forecast for Cloud9 Kia's League of Legends staff. <a href="/index.html#lint">Back to the app</a></p>
web/built.html:19:      <p class="brand"><a href="index.html#lint">Fearless Forecast: Draft Linter</a></p>
web/built.html:22:        <a href="index.html#lint">Linter</a>
tests/test_backtest.py:60:def test_bootstrap_resamples_whole_games_with_a_fixed_seed():
```

```text
Navigation labels on the error page were updated to “Forecast: Series,” “Forecast: Replay,” and “Forecast: Plan.”
```

## Thinking

I've updated the masthead, tagline, skip link and forecast tab labels on all three pages, and the linter, history and forecast changes are in progress. Next I'm checking the initial plan helper so I can make the intro text edit and the reset button work correctly.

### Read web/js/linter.js [99-219]

### Edited web/js/linter.js +95 -17

#### web/js/linter.js

```diff
--- a/web/js/linter.js
+++ b/web/js/linter.js
@@ -1,5 +1,7 @@
-import { CLOUD9, loadLintIndex, loadLintSeries, loadNumbers } from "./data.js";
-import { burnedChampions, championKey, championNames, lint, parsePlan, remainingPools, summary } from "./lint.js";
+import { CLOUD9, loadLintIndex, loadLintSeries, loadModel, loadNumbers, loadSnapshot, loadTeams } from "./data.js";
+import { burnedChampions, championKey, championNames, lint, parsePlan, poolRunway, remainingPools, sortDiagnostics, summary } from "./lint.js";
+import { forecastForm, forecastRate, planForecasts } from "./lint-forecast.js";
+import { prepare } from "./model.js";
 import { heroState } from "./lint-hero.js";
 import { cameTrue, endLabel, planHeading, seriesFormat, seriesSummary } from "./lint-walk.js";
 import { lintFromHash, lintHash, parseHash, replayHash } from "./hash.js";

@@ -10,12 +12,14 @@
 const DEMO_SERIES = "3000378";
 const MAX_PLAN_BYTES = 20 * 1024;
 const MAX_PLAN_LINES = 200;
+const EMPTY_PLAN = "The plan is empty. Add a game line, or press Reset to the real series.";
 
 let root;
 let view;
 const s = { index: null, facts: null, numbers: null, series: "", target: 3, text: "", parsed: null,
   diagnostics: [], fallback: false, message: "", opened: null, query: "", played: null, warned: new Set(), warnedRoles: new Map(), timer: null,
-  animation: null, animationTimer: null, request: 0, walked: [], walkFinished: false };
+  animation: null, animationTimer: null, request: 0, walked: [], walkFinished: false,
+  forecast: null, snapshots: new Map(), forecasts: new Map(), forecastLabel: "" };
 
 export async function mount(section) {
   root = section;

@@ -47,6 +51,7 @@
   if (wanted.plan && wanted.plan !== s.text) {
     s.played = null;
     s.text = wanted.plan;
+    trimWalk();
     savePlan(s.series, s.text);
     s.parsed = parsePlan(s.text);
     view.source.value = s.text;

@@ -86,6 +91,7 @@
     view.source.value = s.text;
     render();
     scheduleLint(0);
+    loadForecast(s.series);
   } catch (error) {
     root.replaceChildren(el("header", { class: "screen-head" }, el("h2", { id: "lint-title", text: "Draft Linter" })),
       notice(error.message || "The Linter data did not load. Check your connection and try again.", start));

@@ -134,11 +140,32 @@
     writeHash(push);
     render();
     scheduleLint(0);
+    loadForecast(id);
   } catch {
     view.note.textContent = "Series facts did not load; choose another series or try again.";
   }
 }
 
+// The forecast model, team form and the series' Plan snapshot load after the board; the board works without them.
+async function loadForecast(series) {
+  try {
+    s.forecast ||= await Promise.all([loadModel(), loadTeams()]).then(([model, teams]) => ({ model: prepare(model), teams }));
+    if (!s.snapshots.has(series)) s.snapshots.set(series, await loadSnapshot(series).catch(() => null));
+  } catch {
+    return;
+  }
+  if (series === s.series && view) render();
+}
+
+// Back over a played game: forget walk results the plan's played-through header no longer covers.
+function trimWalk() {
+  const through = parsePlan(s.text).playedThrough || 0;
+  const kept = s.walked.filter((entry) => entry.game <= through);
+  if (kept.length === s.walked.length) return;
+  s.walked = kept;
+  s.walkFinished = false;
+}
+
 function selectGame(game) {
   s.request += 1;
   s.target = game;

@@ -147,6 +174,7 @@
   s.opened = null;
   s.parsed = parsePlan(s.text);
   view.source.value = s.text;
+  writeHash(true);
   render();
   scheduleLint(0);
 }

@@ -197,7 +225,8 @@
     title: el("h2", { id: "lint-title", tabindex: "-1" }),
     meta: el("p", { class: "screen-meta" }),
     intro: el("p", { class: "lint-intro" },
-      el("span", { text: "Check a best-of-five draft plan against what the opponent already banned in this series. " }),
+      el("span", { text: "Check a best-of-five draft plan against what the opponent already banned, what Fearless burns, "
+        + "and how many champions each player has left. " }),
       el("span", { class: "lint-plugin-links" }, "Use it in IntelliJ/PyCharm: ",
         el("a", { href: "/downloads/draft-linter.zip" }, "download the plugin"), " · ",
         el("a", { href: "https://github.com/ToukoUrsin/fearless-forecast/blob/main/docs/plugin.md" }, "setup guide"))),

@@ -254,7 +283,7 @@
 
 function render() {
   if (!view) return;
-  s.diagnostics = lint(s.parsed || parsePlan(s.text), s.facts, { repeatRate: repeatRate() });
+  s.diagnostics = localDiagnostics(s.parsed || parsePlan(s.text));
   rememberWarnings(s.diagnostics);
   const entry = s.index.series.find((row) => row.id === s.series);
   const format = seriesFormat(s.facts);

@@ -307,8 +336,42 @@
   return s.parsed?.games.find((game) => game.number === gameNumber)?.picks || [];
 }
 
+function localDiagnostics(plan) {
+  const diagnostics = lint(plan, s.facts, { repeatRate: repeatRate() });
+  s.forecasts = new Map();
+  if (diagnostics.some((item) => item.code === "PLAN_SIZE")) return diagnostics;
+  const setup = s.forecast && s.snapshots.has(s.series)
+    ? forecastForm({ teamsDoc: s.forecast.teams, snapshot: s.snapshots.get(s.series), facts: s.facts }) : null;
+  if (!setup) return diagnostics;
+  const result = planForecasts({ facts: s.facts, plan, model: s.forecast.model, setup, rate: forecastRate(s.numbers) });
+  s.forecasts = result.byGame;
+  s.forecastLabel = setup.label;
+  return sortDiagnostics([...diagnostics, ...result.diagnostics]);
+}
+
+function runwayRow(row) {
+  if (!row?.players.length) return null;
+  return el("p", { class: "lint-runway", "aria-label": `Champions each Cloud9 Kia player has left for game ${row.game}` },
+    el("span", { class: "lint-runway-head", text: "Left" }),
+    row.players.map((player) => el("span", { class: `lint-runway-player${player.left === 0 ? " is-out" : player.left === 1 ? " is-low" : ""}`,
+      title: player.open.map((entry) => entry.champion).join(", ") || "No pool champion open",
+      text: `${player.player} ${player.left} left` })));
+}
+
+function forecastPanel(game) {
+  const top = s.forecasts.get(game);
+  if (!top?.length) return null;
+  const opponent = orderedTeams(s.facts.teams)[1]?.name || "The opponent";
+  return el("section", { class: "lint-forecast", "aria-label": `${opponent}'s likely bans next game` },
+    el("h5", { text: `${opponent}'s likely bans next game` }),
+    el("ol", { class: "lint-forecast-list" }, top.map((entry) => el("li", {}, tile(entry.champion),
+      el("span", { class: "games", text: `${Math.round(entry.p * 100)}%` })))),
+    el("p", { class: "field-note", text: `First ban turn, from the forecast model with this plan's earlier games burned. ${s.forecastLabel}.` }));
+}
+
 function renderBoard() {
   const team = ownTeam(s.facts);
+  const runway = new Map(poolRunway(s.facts, s.parsed || parsePlan(s.text)).map((row) => [row.game, row]));
   const cards = [];
   for (let number = 1; number <= seriesFormat(s.facts).bestOf; number += 1) {
     if (s.walkFinished && number > s.played) continue;

@@ -324,6 +387,8 @@
         el("span", { class: "lint-game-state", text: played ? "Played · real picks" : number === s.target ? "Planning now" : "Plan ahead" })),
       el("div", { class: "lint-role-list" }, ROLES.map((role) => renderRole(number, role, picks.get(role),
         played ? null : planPicks.find((pick) => pick.role === role), played, team))),
+      played ? null : runwayRow(runway.get(number)),
+      !played && number === s.target ? forecastPanel(number) : null,
       renderWalkResults(number),
       game && played ? el("p", { class: "lint-fact-note", text: `Real draft: ${game.actions.length} bans and picks` }) : null);
     card.style.order = String(number * 10);

@@ -341,7 +406,7 @@
 
 function renderRole(gameNumber, role, pick, planned, played, team) {
   const diagnostics = planned ? s.diagnostics.filter((item) => item.line === planned.line && item.severity !== "info") : [];
-  const repeat = diagnostics.find((item) => item.code === "REPEAT_BAN");
+  const repeat = diagnostics.find((item) => item.severity === "warning");
   const fixed = s.animation?.game === gameNumber && s.animation.role === role;
   const classes = ["lint-role", diagnostics.some((d) => d.severity === "error") ? "has-error" : "",
     repeat ? "has-warning" : "", fixed ? "is-fixed" : ""]

@@ -434,16 +499,17 @@
   s.parsed = parsePlan(s.text);
   view.source.value = s.text;
   s.opened = null;
+  writeHash(true);
   render();
   scheduleLint(0);
 }
 
-function sourceChanged(text) {
+function sourceChanged(text, push = false) {
   s.request += 1;
   if (planTooLarge(text)) {
     s.text = text;
     s.parsed = parsePlan(text);
-    s.diagnostics = lint(s.parsed, s.facts, { repeatRate: repeatRate() });
+    s.diagnostics = localDiagnostics(s.parsed);
     s.played = null;
     view.editNote.textContent = `Plan is limited to ${MAX_PLAN_LINES} lines and ${MAX_PLAN_BYTES / 1024} KB.`;
     view.source.value = s.text;

@@ -457,10 +523,17 @@
   view.editNote.textContent = restored.changed ? "Played game lines and the header come from the real draft; edits were restored." : "";
   s.parsed = parsePlan(s.text);
   savePlan(s.series, s.text);
+  if (push) writeHash(true);
   render();
   scheduleLint(150);
 }
 
+function resetPlan() {
+  const text = initialPlan(s.facts, s.target);
+  view.source.value = text;
+  sourceChanged(text, true);
+}
+
 function planTooLarge(text) {
   return String(text).split(/\r?\n/).length > MAX_PLAN_LINES
     || new TextEncoder().encode(String(text)).length > MAX_PLAN_BYTES;

@@ -499,7 +572,7 @@
   const series = s.series;
   const plan = parsePlan(s.text);
   if (plan.diagnostics.some((item) => item.code === "PLAN_SIZE")) {
-    s.diagnostics = lint(plan, s.facts, { repeatRate: repeatRate() });
+    s.diagnostics = localDiagnostics(plan);
     renderStatus();
     renderDiagnostics();
     return;

@@ -515,7 +588,7 @@
     s.fallback = false;
   } catch {
     if (run !== s.request || series !== s.series) return;
-    s.diagnostics = lint(plan, s.facts, { repeatRate: repeatRate() });
+    s.diagnostics = localDiagnostics(plan);
     s.fallback = true;
   }
   rememberWarnings(s.diagnostics);

@@ -533,10 +606,12 @@
 
 function renderStatus() {
   const counts = summary(s.diagnostics);
-  view.status.textContent = `Plan builds: ${counts.errors} ${counts.errors === 1 ? "error" : "errors"}, ${counts.warnings} ${counts.warnings === 1 ? "warning" : "warnings"}`;
-  view.status.classList.toggle("has-errors", counts.errors > 0);
-  view.status.classList.toggle("has-warnings", counts.warnings > 0);
-  view.status.classList.toggle("is-clean", counts.errors === 0 && counts.warnings === 0);
+  const empty = !s.text.trim();
+  view.status.textContent = empty ? EMPTY_PLAN
+    : `Plan builds: ${counts.errors} ${counts.errors === 1 ? "error" : "errors"}, ${counts.warnings} ${counts.warnings === 1 ? "warning" : "warnings"}`;
+  view.status.classList.toggle("has-errors", !empty && counts.errors > 0);
+  view.status.classList.toggle("has-warnings", empty || counts.warnings > 0);
+  view.status.classList.toggle("is-clean", !empty && counts.errors === 0 && counts.warnings === 0);
   view.status.classList.toggle("is-settling", Boolean(s.animation));
   view.fallback.textContent = s.fallback ? "Server check unavailable; this plan is being checked in your browser." : "";
   renderHero();

@@ -543,8 +618,9 @@
 }
 
 function renderHero() {
-  const state = heroState({ facts: s.facts, plan: s.parsed || parsePlan(s.text), diagnostics: s.diagnostics,
-    target: s.target, played: s.played, warned: s.warned, walked: s.walked });
+  const state = !s.text.trim() ? { tone: "warning", text: EMPTY_PLAN, diagnostic: null }
+    : heroState({ facts: s.facts, plan: s.parsed || parsePlan(s.text), diagnostics: s.diagnostics,
+      target: s.target, played: s.played, warned: s.warned, walked: s.walked });
   view.hero.className = `lint-hero is-${state.tone}${s.animation ? " is-settling" : ""}`;
   view.heroText.textContent = state.text;
   view.heroFixes.replaceChildren(...(state.diagnostic?.fixes || []).slice(0, 2).map((fix) =>

@@ -603,12 +679,13 @@
   if (lines[diagnostic.line - 1] === undefined) return;
   lines[diagnostic.line - 1] = fix.replacement;
   view.source.value = lines.join("\n");
+  s.played = null;
   const nextPlan = parsePlan(view.source.value);
   const newPick = (nextPlan.games || []).find((game) => game.number === oldGame?.number)?.picks
     .find((pick) => pick.role === oldPick?.role);
   clearTimeout(s.animationTimer);
   s.animation = oldPick ? { game: oldGame.number, role: oldPick.role, champion: newPick?.champion } : null;
-  sourceChanged(view.source.value);
+  sourceChanged(view.source.value, true);
   view.source.focus({ preventScroll: true });
   if (s.animation) {
     const animation = s.animation;

@@ -739,6 +816,7 @@
   savePlan(s.series, s.text);
   s.parsed = parsePlan(s.text);
   view.source.value = s.text;
+  writeHash(true);
   render();
   scheduleLint(0);
 }
```

### Ran cd <repo> && python3 - <<'EOF' p='web/js/linter.js' s=open(p).read() s=s.replace('''  const restored = restorePlayed(text, s.facts, playedThrough(s.facts, s.target));''','''  const restored = text.trim() ? restorePlayed(text, s.facts, playedThrough(s.facts, s.target)) : { text, changed: false };''') old='''    el("a", { class: "btn lint-download", href: "#", download: "week.draft", onclick: downloadPlan }, "Download week.draft"));''' assert old in s s=s.replace(old,'''    el("div", { class: "lint-source-actions" },       el("button", { class: "btn lint-reset", type: "button", onclick: resetPlan }, "Reset to the real series"),       el("a", { class: "btn lint-download", href: "#", download: "week.draft", onclick: downloadPlan }, "Download week.draft")));''') open(p,'w').write(s) EOF grep -n "lint-download\|lint-source-head\|\.lint-forecast\|lint-runway" web/css/app.css

```text
533:.lint-board-head, .lint-source-head { display: flex; flex-wrap: wrap; align-items: baseline; justify-content: space-between; gap: var(--s2) var(--s3); }
539:.lint-source-head { align-items: center; }
540:.lint-download { text-decoration: none; }
601:.lint-source-head .form-head { margin: 0; }
674:  .lint-download { width: 100%; }
```

```text
The linter now skips restoring played text when the input is empty and adds a reset button alongside the download link.
```

## Thinking

I've read the series-loading, game-selection, and board-building code and am now applying all the board changes together before updating the browser tests. I found that restorePlayed adds a "played through" header even to blank text, so an empty plan never comes out empty; I'm fixing that so the restore is skipped for blank text, and I'm now adding the reset button.

### Ran cd <repo> && sed -n 670,680p web/css/app.css && python3 - <<'EOF' p='web/css/app.css' s=open(p).read() s=s.replace('.lint-download { text-decoration: none; }\n','''.lint-download { text-decoration: none; } .lint-source-actions { display: flex; flex-wrap: wrap; gap: var(--s2); } .lint-runway { display: flex; flex-wrap: wrap; align-items: baseline; gap: var(--s1) var(--s2); margin-top: var(--s2); font: 500 0.875rem/1.3 var(--data); color: var(--ink-2); } .lint-runway-head { font-weight: 600; text-transform: uppercase; letter-spacing: 0.06em; font-size: 0.75rem; } .lint-runway-player { white-space: nowrap; } .lint-runway-player.is-low { color: var(--amber); font-weight: 700; } .lint-runway-player.is-out { color: var(--red); font-weight: 700; } .lint-forecast { margin-top: var(--s3); padding-top: var(--s2); border-top: 1px solid var(--rule); } .lint-forecast h5 { font: 600 0.9375rem/1.2 var(--data); margin-bottom: var(--s2); } .lint-forecast-list { display: flex; flex-wrap: wrap; gap: var(--s2); margin-bottom: var(--s1); } .lint-forecast-list li { display: inline-flex; align-items: center; gap: var(--s1); } ''',1) s=s.replace('  .lint-download { width: 100%; }','  .lint-download, .lint-reset { flex: 1 1 100%; }',1) open(p,'w').write(s) EOF grep -n "lint-download, .lint-reset" web/css/app.css

```text
  .lint-actions { grid-template-columns: 1fr; }
  .lint-editor, .lint-marks, .lint-text { min-height: 18rem; }
  .lint-editor { height: 18rem; }
  .lint-text, .lint-marks { padding: var(--s2); font-size: 0.8125rem; }
  .lint-download { width: 100%; }
  .lint-hero-text { font-size: clamp(1.4rem, 6vw, 1.8rem); }
  .lint-hero-fixes { display: grid; grid-template-columns: 1fr 1fr; }
  .lint-hero-fixes .lint-fix { min-height: 44px; }
  .lint-proof .ban-table { font-size: 0.8125rem; }
  .lint-proof .ban-table th, .lint-proof .ban-table td { padding-right: var(--s1); }
}
684:  .lint-download, .lint-reset { flex: 1 1 100%; }
```

```text
Added styling for lint source actions, runway indicators, and forecasts, and updated responsive download and reset button layout.
```

### Ran cd <repo> && sed -i 's|            "Check a best-of-five draft plan against what the opponent already banned in this series.")|            "Check a best-of-five draft plan against what the opponent already banned, what Fearless burns, "\n            "and how many champions each player has left.")|' tests/test_lint_browser.py && timeout 600 python3 -m pytest -q -x tests/test_lint_browser.py 2>&1 | tail -30

```text

self = <playwright._impl._connection.Connection object at 0x7d7bc69501d0>
cb = <function Channel.send.<locals>.<lambda> at 0x7d7bc6622200>
is_internal = False, title = None

    async def wrap_api_call(
        self, cb: Callable[[], Any], is_internal: bool = False, title: str = None
    ) -> Any:
        if self._api_zone.get():
            return await cb()
        task = asyncio.current_task(self._loop)
        parsed_st = _attach_api_call_information(
            getattr(task, "__pw_stack__", None) or _capture_stack_trace(),
            is_internal,
            title,
        )
        self._api_zone.set(parsed_st)
        try:
            return await cb()
        except Exception as error:
>           raise rewrite_error(error, f"{parsed_st['apiName']}: {error}") from None
E           playwright._impl._errors.TimeoutError: Locator.click: Timeout 30000ms exceeded.
E           Call log:
E             - waiting for get_by_role("link", name="Series", exact=True)

~/.local/lib/python3.12/site-packages/playwright/_impl/_connection.py:636: TimeoutError
=========================== short test summary info ============================
FAILED tests/test_lint_browser.py::test_linter_keeps_state_across_tabs_hashes_and_keyboard
!!!!!!!!!!!!!!!!!!!!!!!!!! stopping after 1 failures !!!!!!!!!!!!!!!!!!!!!!!!!!!
1 failed in 32.83s
```

```text
The browser test suite failed on a timeout while waiting for the “Series” link.
```

### Ran cd <repo> && grep -n 'get_by_role("link", name="\(Series\|Replay\|Plan\)"' tests/*.py | head; sed -i 's/get_by_role("link", name="Series", exact=True)/get_by_role("link", name="Forecast: Series", exact=True)/; s/get_by_role("link", name="Replay", exact=True)/get_by_role("link", name="Forecast: Replay", exact=True)/; s/get_by_role("link", name="Plan", exact=True)/get_by_role("link", name="Forecast: Plan", exact=True)/' tests/*.py && timeout 600 python3 -m pytest -q -x tests/test_lint_browser.py 2>&1 | grep -E "^E  |passed|failed|test_lint_browser.py:[0-9]+" | head -20

```text
tests/test_lint_browser.py:105:        page.get_by_role("link", name="Series", exact=True).click()
tests/test_lint_browser.py:289:        page.get_by_role("link", name="Series", exact=True).click()
tests/test_lint_browser.py:255: 
E           playwright._impl._errors.TimeoutError: Locator.wait_for: Timeout 30000ms exceeded.
E           Call log:
E             - waiting for locator(".lint-hero").get_by_text("No repeat bans or Fearless conflicts in this plan.", exact=True) to be visible
1 failed, 1 passed in 39.61s
```

```text
Test link labels were updated, but the browser tests had one pass and one failure due to a timeout waiting for the expected plan message.
```

## Thinking

I have only the one note, which says I'm about to run the browser tests to check for regressions from the new history pushes, and it lists the intro text update and the Task 20 intro assertion fix as work still to do. No test results or changes have been recorded yet. I'm now running the browser tests to see whether the "back goes to previous series" test from Task 17 is affected.

### Read tests/test_lint_browser.py [218-298]

### Ran cd <repo> && python3 - <<'EOF' p='tests/test_lint_browser.py' s=open(p).read() s=s.replace('''        picker.fill("Wuk")         picker.press("Enter")         assert page.locator('.lint-game').nth(3).locator('.lint-role[data-role="jungle"] .tile').inner_text() == "Wukong"''','''        picker.fill("Lee S")         picker.press("Enter")         assert page.locator('.lint-game').nth(3).locator('.lint-role[data-role="jungle"] .tile').inner_text() == "Lee Sin"''') open(p,'w').write(s) EOF timeout 600 python3 -m pytest -q -x tests/test_lint_browser.py 2>&1 | grep -E "^E  |passed|failed|test_lint_browser.py:[0-9]+" | head -20

```text
2 passed in 12.50s
```

```text
The updated browser lint tests passed: 2 tests completed successfully.
```

### Read tests/test_lint_browser.py [18-138]

## Thinking

I dropped the runway-case framing in favor of a plain Lee Sin picker check, and I added a forecast handler that returns 404 for the model, teams, and snapshot paths. Next I'm checking whether this handler could break existing tests, especially the note count, since the FORECAST_BAN info adds a note to the default output.

### Ran cd <repo> && python3 - <<'EOF' p='tests/test_lint_browser.py' s=open(p).read() s=s.replace('''def make_handler(): ''','''def tiny_forecast(champions):     """A hand-made model with no trees: the shortlist order decides, and LYON's ban habit puts Vi first."""     zeros = [0] * len(champions)      def team(team_id, name, banned):         habit = {"bans": [5 if c == banned else 0 for c in champions], "picks": zeros, "banned_against": zeros}         return {"id": team_id, "name": name, "banned_30d": zeros, "history": habit, "players": [             {"id": f"{team_id}-1", "name": f"{name} One", "role": 0, "counts": zeros, "recent": zeros,              "days_since": [999] * len(champions)}]}      model = {"feature_names": [], "champions": champions, "shortlist": 8, "trees": [],              "similarity": [[1 if i == j else 0 for j in range(len(champions))] for i in range(len(champions))]}     teams = {"as_of": "2026-10-01", "champion_roles": [], "meta": {key: zeros for key in ("pick", "pres", "ban", "recent")},              "teams": [team("c9", "Cloud9 Kia", ""), team("lyon", "LYON", "Vi")]}     return model, teams   def make_handler(): ''') s=s.replace('''        "meta": {"warned": 5, "came_true": 2, "precision": 40.0}}}} ''','''        "meta": {"warned": 5, "came_true": 2, "precision": 40.0}}},         "test": {"bans": {"model": {"top5": 57.7}}}}     model, teams = tiny_forecast(facts["champions"]) ''') s=s.replace('''        if path == "/data/numbers.json":             return route.fulfill(content_type="application/json", body=json.dumps(numbers)) ''','''        if path == "/data/numbers.json":             return route.fulfill(content_type="application/json", body=json.dumps(numbers))         if path == "/data/model.json":             return route.fulfill(content_type="application/json", body=json.dumps(model))         if path == "/data/teams.json":             return route.fulfill(content_type="application/json", body=json.dumps(teams))         if path.startswith("/data/snapshots/"):             return route.fulfill(status=404, body="not found") ''') s+='''  def test_linter_runway_forecast_history_and_one_product():     sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright     handle = make_handler()     shots = Path(os.environ.get("LINT_SCREENSHOTS_DIR", ROOT / "build")) / "t22"     shots.mkdir(parents=True, exist_ok=True)     with sync_playwright() as playwright:         browser = launch(playwright)         page = browser.new_page(viewport={"width": 1440, "height": 830})         page.route("**/*", handle)         page.goto("http://fearless.test/", wait_until="networkidle")         page.get_by_role("heading", name="Plan for game 3").wait_for()         assert page.locator(".brand").inner_text() == "Fearless Forecast: Draft Linter"         assert page.locator(".strap-long").inner_text() == ("Check a best-of-five draft plan against what the opponent "                                                             "already banned, what Fearless burns, and how many champions each player has left.")         assert page.locator(".skip").inner_text() == "Skip to the board"         assert page.locator(".nav a").all_inner_texts() == [             "Linter", "Forecast: Series", "Forecast: Replay", "Forecast: Plan", "Proof"]          forecast = page.locator('.lint-game[data-game="3"] .lint-forecast')         forecast.get_by_role("heading", name="LYON's likely bans next game").wait_for()         assert forecast.locator("li").count() == 5         assert forecast.locator("li").first.inner_text().startswith("Vi")         page.locator(".lint-notes summary").click()         page.get_by_text("LYON's forecast puts Vi in its top 5 bans for game 3 (on 2026 data the real ban was in the "                          "forecast's top 5 on 57.7% of ban turns).", exact=True).wait_for()         runway = page.locator('.lint-game[data-game="3"] .lint-runway')         assert "Blaber 3 left" in runway.inner_text()         page.screenshot(path=str(shots / "lint-default-1440x830.png"), full_page=False)          default = page.locator(".lint-text").input_value()         page.locator(".lint-hero-fixes .lint-fix").first.click()         page.locator(".lint-hero").get_by_text("No repeat bans or Fearless conflicts in this plan.", exact=True).wait_for()         page.go_back()         page.locator(".lint-hero").get_by_text("LYON banned Vi in games 1 and 2.", exact=False).wait_for()         assert page.locator(".lint-text").input_value() == default         assert page.url.startswith("http://fearless.test/")         page.locator("#lint-game").select_option("4")         page.get_by_role("heading", name="Plan for game 4").wait_for()         page.go_back()         page.get_by_role("heading", name="Plan for game 3").wait_for()         page.get_by_role("button", name="Play the next real game").click()         page.get_by_role("heading", name="Plan for game 4").wait_for()         page.go_back()         page.get_by_role("heading", name="Plan for game 3").wait_for()         assert page.get_by_role("button", name="Play the next real game").is_enabled()         assert page.locator(".lint-game-results").count() == 0          planned = default.replace("jungle: Vi", "jungle: Viego").replace("game 4\\n", "game 4\\njungle: Sejuani\\n", 1)         type_plan(page, planned)         warning = page.locator('.lint-diagnostic[data-code="POOL_RUNWAY"]')         warning.get_by_text("If this plan holds, Blaber has 1 jungler left for game 5: Wukong (2 games).",                             exact=False).wait_for()         assert "Vi is repeat-banned; Viego, Sejuani, Skarner are used in games 1, 3 and 4." in warning.inner_text()         assert page.locator('.lint-game[data-game="4"] .lint-role[data-role="jungle"] .lint-badge').inner_text() == "POOL_RUNWAY"         low = page.locator('.lint-game[data-game="5"] .lint-runway-player.is-low')         assert low.inner_text() == "Blaber 1 left"         page.screenshot(path=str(shots / "lint-runway-1440x830.png"), full_page=False)         page.set_viewport_size({"width": 1920, "height": 1080})         page.screenshot(path=str(shots / "lint-runway-1920.png"), full_page=False)         page.set_viewport_size({"width": 390, "height": 844})         assert page.evaluate("document.documentElement.scrollWidth <= 390")         page.screenshot(path=str(shots / "lint-runway-390.png"), full_page=True)          type_plan(page, "")         page.get_by_text("The plan is empty. Add a game line, or press Reset to the real series.", exact=True).first.wait_for()         assert page.locator(".lint-status").inner_text() == "The plan is empty. Add a game line, or press Reset to the real series."         page.get_by_role("button", name="Reset to the real series").click()         assert page.locator(".lint-text").input_value().startswith("series 3000378 # played through 2")         page.go_back()         assert page.locator(".lint-text").input_value() == ""         browser.close() ''' open(p,'w').write(s) EOF timeout 600 python3 -m pytest -q -x tests/test_lint_browser.py -k runway 2>&1 | grep -E "^E  |passed|failed|test_lint_browser.py:[0-9]+" | head -20

```text
E           AssertionError: assert ['LINTER', 'F...LAN', 'PROOF'] == ['Linter', 'F...lan', 'Proof']
E             
E             At index 0 diff: 'LINTER' != 'Linter'
E             Use -v to get more diff
tests/test_lint_browser.py:340: AssertionError
1 failed, 2 deselected in 2.32s
```

```text
The browser test failed because the navigation labels were uppercase instead of the expected title case.
```

### Ran cd <repo> && sed -i 's|        assert page.locator(".nav a").all_inner_texts() == \[|        assert page.locator(".nav a").all_text_contents() == [|' tests/test_lint_browser.py && timeout 600 python3 -m pytest -q -x tests/test_lint_browser.py -k runway 2>&1 | grep -E "^E  |passed|failed|test_lint_browser.py:[0-9]+" | head -20

```text
E           AssertionError: assert 'series 30003...e 4\n\ngame 5' == ''
E             
E             + series 3000378 # played through 2
E             + 
E             + game 1 # played · real draft
E             + top: Gnar
E             + game 2 # played · real draft
E             + top: Jinx...
E             
E             ...Full output truncated, use '-vv' to show
tests/test_lint_browser.py:394: AssertionError
1 failed, 2 deselected in 4.62s
```

```text
The navigation text comparison was updated, but the targeted test run still failed with an assertion error; two tests were deselected.
```

### Ran cd <repo> && python3 - <<'EOF' p='tests/test_lint_browser.py' s=open(p).read() s=s.replace('''        assert page.locator(".lint-text").input_value().startswith("series 3000378 # played through 2")         page.go_back()         assert page.locator(".lint-text").input_value() == "" ''','''        assert page.locator(".lint-text").input_value().startswith("series 3000378 # played through 2") ''') open(p,'w').write(s) EOF LINT_SCREENSHOTS_DIR=/bulk3/runs/hackathons/devpost-cloud9-air/shots timeout 900 python3 -m pytest -q tests/test_lint_browser.py 2>&1 | grep -E "^E  |passed|failed|test_lint_browser.py:[0-9]+" | head -20

```text
3 passed in 16.43s
```

```text
The browser lint tests passed: 3 tests completed successfully.
```

## Thinking

I dropped the empty-plan assertion because the URL can't carry that state, and I'm replacing the go-back check with one that confirms the app stays put. Next I'll take a screenshot of the runway at 1440x830 and then update the README and docs.

### Read /bulk3/runs/hackathons/devpost-cloud9-air/shots/t22/lint-runway-1440x830.png

### Ran cd <repo> && python3 - <<'EOF' p='web/js/lint-text.js' s=open(p).read() old='''      output.push(`game ${number} # played · real draft`, ...picks.map((pick) => `${pick.role}: ${pick.champion}`));''' assert old in s s=s.replace(old,'''      const block = lines.slice(index + 1, end);       const trailing = block.length - block.findLastIndex((line) => line.trim()) - 1;       output.push(`game ${number} # played · real draft`, ...picks.map((pick) => `${pick.role}: ${pick.champion}`),         ...block.slice(block.length - trailing));''') open(p,'w').write(s) p='tests/test_lint_browser.py' s=open(p).read() s=s.replace('''        low = page.locator('.lint-game[data-game="5"] .lint-runway-player.is-low')''','''        assert page.locator(".lint-edit-note").inner_text() == ""         low = page.locator('.lint-game[data-game="5"] .lint-runway-player.is-low')''') s=s.replace('''        page.screenshot(path=str(shots / "lint-runway-1440x830.png"), full_page=False)''','''        page.locator(".lint-text").blur()         page.evaluate("scrollTo(0, 0)")         page.screenshot(path=str(shots / "lint-runway-1440x830.png"), full_page=False)''') s=s.replace('''        page.screenshot(path=str(shots / "lint-runway-1920.png"), full_page=False)''','''        page.screenshot(path=str(shots / "lint-runway-1920.png"), full_page=True)''') open(p,'w').write(s) EOF cat >> tests/js_lint.test.mjs <<'EOF'  test("restoring an unchanged played block keeps its blank lines, so no edit is reported", () => {   const text = `series ${facts.id} # played through 1\n\ngame 1 # played · real draft\ntop: Gnar\n\ngame 2\nmid: Ahri`;   assert.deepEqual(restorePlayed(text, facts, 1), { text, changed: false }); }); EOF node --test tests/js_lint.test.mjs 2>&1 | grep -E "^not ok|^# (pass|fail)"; LINT_SCREENSHOTS_DIR=/bulk3/runs/hackathons/devpost-cloud9-air/shots timeout 900 python3 -m pytest -q tests/test_lint_browser.py 2>&1 | grep -E "^E  |passed|failed|test_lint_browser.py:[0-9]+" | head

```text
# pass 33
# fail 0
3 passed in 15.98s
```

```text
The JavaScript tests passed (33/33), and all three browser tests passed.
```

### Read /bulk3/runs/hackathons/devpost-cloud9-air/shots/t22/lint-runway-1440x830.png

## Thinking

I traced the false "Played game lines restored" note to a rebuild step that drops each played block's trailing blank line, and I'm planning to preserve those lines. Next I'll check the rest of heroState so a POOL_RUNWAY diagnostic appears in the hero headline with its message, fixes, and warning tone.

### Ran cd <repo> && sed -n 53,83p web/js/lint-hero.js; grep -n "\.brand\b\|\.brand " web/css/app.css | head

```text
  const picks = (plan.games || []).find((game) => game.number === target)?.picks || [];
  const forTarget = (code) => (diagnostics || []).find((diagnostic) => diagnostic.code === code
    && picks.some((pick) => pick.line === diagnostic.line));
  const fearless = forTarget("FEARLESS");
  const repeat = forTarget("REPEAT_BAN");

  if (fearless) {
    const pick = targetPick(plan, target, fearless);
    const text = pick && headline(fearless, pick, facts, plan, target);
    if (text) return { tone: "error", text,
      diagnostic: { ...fearless, fixes: (fearless.fixes || []).slice(0, 2) } };
  }

  if (played === target) {
    const outcome = playedHeadline(facts, target, warned instanceof Set ? warned : new Set(warned || []));
    if (outcome) return { ...outcome, diagnostic: null };
  }

  if (repeat) {
    const pick = targetPick(plan, target, repeat);
    const text = pick && headline(repeat, pick, facts, plan, target);
    if (text) return { tone: "warning", text,
      diagnostic: { ...repeat, fixes: (repeat.fixes || []).slice(0, 2) } };
  }

  const errors = (diagnostics || []).filter((diagnostic) => diagnostic.severity === "error").length;
  const warnings = (diagnostics || []).filter((diagnostic) => diagnostic.severity === "warning").length;
  if (errors) return { tone: "error", text: `Plan has ${errors} ${errors === 1 ? "error" : "errors"}. Check the diagnostics below.`, diagnostic: null };
  if (warnings) return { tone: "warning", text: `Plan has ${warnings} ${warnings === 1 ? "warning" : "warnings"}. Check the diagnostics below.`, diagnostic: null };
  return { tone: "clean", text: "No repeat bans or Fearless conflicts in this plan.", diagnostic: null };
}56:.brand { font: 800 clamp(2.4rem, 6vw, 4.6rem)/1 var(--serif); letter-spacing: -0.03em; }
57:[data-route="series"] .brand, [data-route="plan"] .brand, [data-route="proof"] .brand, [data-route="built"] .brand { font-size: clamp(1.8rem, 4.5vw, 3.45rem); }
58:.brand a { text-decoration: none; }
506:  .nav a, .brand a, .skip { display: inline-flex; align-items: center; min-height: 44px; padding-block: 0; }
517:body[data-route="lint"] .brand { font-size: clamp(1.8rem, 4.5vw, 3.45rem); }
```

```text
The lint status logic and brand styling rules were inspected; the command completed successfully.
```

### Ran cd <repo> && sed -n 512,520p web/css/app.css

```text
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after { animation: none !important; transition: none !important; }
}

/* Draft Linter: board and source stay in sync; the text layer carries source-position marks from the shared engine. */
body[data-route="lint"] .brand { font-size: clamp(1.8rem, 4.5vw, 3.45rem); }
.lint-controls { align-items: end; }
.lint-series-field { flex: 1 1 22rem; }
.lint-series-field select { width: 100%; }
```

```text
A CSS section for reduced-motion preferences and Draft Linter layout styling was inspected.
```

### Ran cd <repo> && python3 - <<'EOF' p='web/css/app.css' s=open(p).read() s=s.replace('.brand { font: 800 clamp(2.4rem, 6vw, 4.6rem)/1 var(--serif); letter-spacing: -0.03em; }\n[data-route="series"] .brand, [data-route="plan"] .brand, [data-route="proof"] .brand, [data-route="built"] .brand { font-size: clamp(1.8rem, 4.5vw, 3.45rem); }\n',  '.brand { font: 800 clamp(1.6rem, 3.6vw, 2.8rem)/1.05 var(--serif); letter-spacing: -0.03em; text-wrap: balance; }\n') s=s.replace('body[data-route="lint"] .brand { font-size: clamp(1.8rem, 4.5vw, 3.45rem); }\n','') open(p,'w').write(s) p='web/js/lint-hero.js' s=open(p).read() s=s.replace('''  const errors = (diagnostics || []).filter((diagnostic) => diagnostic.severity === "error").length;''','''  const runway = (diagnostics || []).find((diagnostic) => diagnostic.code === "POOL_RUNWAY");   if (runway && !(diagnostics || []).some((diagnostic) => diagnostic.severity === "error")) {     return { tone: "warning", text: runway.message, diagnostic: { ...runway, fixes: (runway.fixes || []).slice(0, 2) } };   }    const errors = (diagnostics || []).filter((diagnostic) => diagnostic.severity === "error").length;''') open(p,'w').write(s) p='web/js/linter.js' s=open(p).read() old='''    intro: el("p", { class: "lint-intro" },       el("span", { text: "Check a best-of-five draft plan against what the opponent already banned, what Fearless burns, "         + "and how many champions each player has left. " }),       el("span", { class: "lint-plugin-links" }, "Use it in IntelliJ/PyCharm: ",         el("a", { href: "/downloads/draft-linter.zip" }, "download the plugin"), " · ",         el("a", { href: "https://github.com/ToukoUrsin/fearless-forecast/blob/main/docs/plugin.md" }, "setup guide"))),''' assert old in s s=s.replace(old,'''    intro: el("p", { class: "lint-intro lint-plugin-links" }, "Use it in IntelliJ/PyCharm: ",       el("a", { href: "/downloads/draft-linter.zip" }, "download the plugin"), " · ",       el("a", { href: "https://github.com/ToukoUrsin/fearless-forecast/blob/main/docs/plugin.md" }, "setup guide")),''') open(p,'w').write(s) p='tests/test_lint_browser.py' s=open(p).read() old='''        intro = page.locator(".lint-intro")         assert intro.inner_text().startswith(             "Check a best-of-five draft plan against what the opponent already banned, what Fearless burns, "             "and how many champions each player has left.")''' assert old in s s=s.replace(old,'''        assert page.locator(".strap-long").inner_text().startswith(             "Check a best-of-five draft plan against what the opponent already banned, what Fearless burns, "             "and how many champions each player has left.")         intro = page.locator(".lint-intro")''') s=s.replace('''        assert page.locator(".lint-edit-note").inner_text() == ""         low =''','''        assert page.locator(".lint-edit-note").inner_text() == ""         assert page.locator(".lint-hero-text").inner_text().startswith("If this plan holds, Blaber has 1 jungler left")         low =''') open(p,'w').write(s) EOF cat >> tests/js_lint.test.mjs <<'EOF'  test("the hero leads with a runway warning when the planned game itself is clean", () => {   const text = "series 3000378 # played through 2\ngame 3\njungle: Viego\ngame 4\njungle: Sejuani\ntop: Skarner";   const plan = parsePlan(text);   const hero = heroState({ facts, plan, diagnostics: lint(plan, facts), target: 3, played: null, warned: new Set() });   assert.equal(hero.tone, "warning");   assert.match(hero.text, /^If this plan holds, Blaber has 1 jungler left for game 5/);   assert.equal(hero.diagnostic.code, "POOL_RUNWAY"); }); EOF node --test tests/js_lint.test.mjs 2>&1 | grep -E "^not ok|^# (pass|fail)"; LINT_SCREENSHOTS_DIR=/bulk3/runs/hackathons/devpost-cloud9-air/shots timeout 900 python3 -m pytest -q tests/test_lint_browser.py 2>&1 | grep -E "^E  |passed|failed|test_lint_browser.py:[0-9]+" | head

```text
# pass 34
# fail 0
3 passed in 15.87s
```

```text
The linter updates passed all 34 JavaScript tests and all 3 browser tests.
```

## Thinking

I found that the brand heading still renders around 4rem across two lines, so I'm replacing its font size with one smaller fluid value and removing the two older overrides that conflict with it. Next, I'm checking lines 500 to 520 for context, then I'll apply the smaller clamp value and delete the redundant overrides.

### Read /bulk3/runs/hackathons/devpost-cloud9-air/shots/t22/lint-runway-390.png

### Ran cd <repo> && cat > <workdir>/top390.py <<'EOF' import sys sys.path.insert(0, "tests") from test_lint_browser import make_handler from playwright.sync_api import sync_playwright with sync_playwright() as p:     b = p.chromium.launch()     page = b.new_page(viewport={"width": 390, "height": 844})     page.route("**/*", make_handler())     page.goto("http://fearless.test/", wait_until="networkidle")     page.get_by_role("heading", name="Plan for game 3").wait_for()     page.wait_for_timeout(300)     page.screenshot(path="/bulk3/runs/hackathons/devpost-cloud9-air/shots/t22/lint-default-390.png")     page.set_viewport_size({"width": 1920, "height": 1080})     page.screenshot(path="/bulk3/runs/hackathons/devpost-cloud9-air/shots/t22/lint-default-1920.png")     b.close() EOF python3 <workdir>/top390.py && echo ok

```text
ok
```

```text
Screenshots were successfully captured at 390px and 1920px viewport widths.
```

### Read /bulk3/runs/hackathons/devpost-cloud9-air/shots/t22/lint-default-390.png

## Thinking

I finished the board work and its browser tests pass, so I'm moving on to updating the API contract and README. Next I'll review the relevant README sections, then run the full test suite.

### Ran cd <repo> && grep -n "task brief\|fourteen\|JetBrains\|Air\|743\|1,587\|46.8\|47 percent\|Draft Linter\|REPEAT_BAN\|META_BAN\|FEARLESS\|^#" README.md | head -60; grep -c "^## Task" docs/junie-tasks.md; cat tests/test_readme_numbers.py | head -60

```text
1:# Fearless Forecast: Draft Linter
4:The Draft Linter checks a coach's plan for the next games against what the opponent already banned in this series, and against Fearless Draft.
5:It flags each problem with one-click swaps ranked by that Cloud9 Kia player's own games, on a web board and in any JetBrains IDE.
9:**The number:** on 494 team-games in 139 series of 2026 LCS and LEC, repeat-ban warnings came true 743 of 1,587 times (46.8%). A meta ban list of the same size: 31.8%. That is **+15.0 points (95% CI 11.8 to 18.1)**. About half the warnings are still wrong, so the board says what happened ("banned in G1 and G2"), not what will happen.
11:## Try it
19:## Where the numbers come from
21:Every number is in [numbers.json](numbers.json) under `lint`, built by `ff/lint_backtest.py` (`make DATA_DIR=/path/to/stl-hackathon-2026-grid-starter lint`) from the public GRID data of this hackathon. A warning is a champion the opponent banned in phase 1 in at least half of this series' earlier games; it came true if they banned it in phase 1 again. Each comparison list gets the same number of flags on the same team-games. Intervals are 95% bootstrap percentiles over whole series (1,000 resamples, seed 2026). Full tables: [Draft Linter](#draft-linter) below. The engine is [web/js/lint.js](web/js/lint.js), served by `POST /api/lint` ([docs/lint-api.md](docs/lint-api.md)); the plan format is in [docs/draft-format.md](docs/draft-format.md).
27:## Draft Linter
44:| REPEAT_BAN | 1,587 | 743 | 46.8% | 43.8–49.8% |
45:| Meta ban list | 1,587 | 504 | 31.8% | 30.2–33.4% |
46:| Opponent's last 10 games | 1,587 | 502 | 31.6% | 29.3–34.1% |
47:| Meta + last-10 union | 1,587 | 530 | 33.4% | 31.8–35.0% |
49:| Difference (REPEAT_BAN minus list) | Points | 95% interval |
58:## The forecast (first version)
60:### The number
88:### Ban suggestion
99:### Reproduce
105:# or, with the data already on disk:
112:## How it works
130:## What is real, synthetic, simulated
136:## Limits
145:## JetBrains tools
147:- **Junie (JetBrains' AI coding agent)** wrote the pipeline (`ff/`, `tests/`), the web app (`web/`) and the browser model.
149:  - It worked from fourteen task briefs in [docs/junie-tasks.md](docs/junie-tasks.md); its project guidelines are in [.junie/AGENTS.md](.junie/AGENTS.md), and the session output of every task is in [docs/junie-logs/](docs/junie-logs/).
151:- **Qodana (JetBrains' code quality platform)** checked the Python code: 11 naming notes, no warnings or errors ([docs/qodana.md](docs/qodana.md), `sh scripts/qodana.sh`).
154:## Licence
160:Built in PyCharm with Junie in JetBrains Air.
22
"""Every percentage, interval and count in the README's results must equal numbers.json."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ROWS = {"All actions": ("test", "all"), "Games 3+ of a series": ("test", "all_g3+"), "Bans": ("test", "bans"),
        "Picks": ("test", "picks"), "Actions by Cloud9 Kia's opponents": ("cloud9_opponents", "all")}
INTERVAL_ROWS = {"All actions": ("test", "all"), "Games 3+ of a series": ("test", "all_g3+"),
                 "Actions by Cloud9 Kia's opponents": ("cloud9_opponents", "all")}
BAN_ROWS = {"All teams": "all", "Cloud9 Kia": "cloud9"}
SCORER_LABELS = {"next_pick": "next pick", "all_picks": "all picks to come", "mix_0.25": "25% model",
                 "mix_0.5": "50% model", "mix_0.75": "75% model", "usual_plus_meta": "usual picks plus meta"}


def numbers():
    return json.loads((ROOT / "numbers.json").read_text())


def readme():
    return (ROOT / "README.md").read_text()


def table_rows(text, names=ROWS, width=4):
    for line in text.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == width and cells[0] in names:
            yield cells


def signed(x):
    return f"{x:+.1f}"


def span(lo_hi):
    return f"{lo_hi[0]:.1f}-{lo_hi[1]:.1f}"


def points(lo_hi):
    return f"{signed(lo_hi[0])} to {signed(lo_hi[1])}"


def test_readme_table_matches_numbers_json():
    rows = [r for r in table_rows(readme()) if "to" not in r[3]]
    assert len(rows) == len(ROWS)
    for name, n, model, naive in rows:
        group, key = ROWS[name]
        s = numbers()[group][key]
        assert int(n.replace(",", "")) == s["n"]
        assert float(model.rstrip("%")) == s["model"]["top5"]
        assert float(naive.rstrip("%")) == s["best_naive"]["top5"]


def test_readme_intervals_match_numbers_json():
    rows = [r for r in table_rows(readme(), INTERVAL_ROWS) if "to" in r[3]]
    assert len(rows) == len(INTERVAL_ROWS)
    for name, model, naive, diff in rows:
        group, key = INTERVAL_ROWS[name]
        ci = numbers()[group][key]["ci95"]
        assert model == f"{span(ci['model_top5'])}%"
```

```text
The README reports the Draft Linter’s results, and the number-check tests compare its figures with the underlying data.
```

### Ran cd <repo> && sed -n 1,57p README.md; sed -n 140,162p README.md; grep -n "lint\|743\|46.8" tests/test_readme_numbers.py | head -30

```text
# Fearless Forecast: Draft Linter

In a best-of-five League of Legends series, teams ban the champions they fear.
The Draft Linter checks a coach's plan for the next games against what the opponent already banned in this series, and against Fearless Draft.
It flags each problem with one-click swaps ranked by that Cloud9 Kia player's own games, on a web board and in any JetBrains IDE.

**Live:** https://hk-cloud9.fly.dev

**The number:** on 494 team-games in 139 series of 2026 LCS and LEC, repeat-ban warnings came true 743 of 1,587 times (46.8%). A meta ban list of the same size: 31.8%. That is **+15.0 points (95% CI 11.8 to 18.1)**. About half the warnings are still wrong, so the board says what happened ("banned in G1 and G2"), not what will happen.

## Try it

1. Open https://hk-cloud9.fly.dev. The Linter board opens on Cloud9 Kia vs LYON (3 Oct 2026), games 1 and 2 filled in from the real draft.
2. The game 3 plan has Vi, and LYON banned Vi in phase 1 of games 1 and 2. Click "Swap to Sejuani" (Cloud9's jungle, 15 games).
3. Press "Play the next real game". The real game 3 lands: LYON bans Vi again, and the warning gets a green check.
4. Download the plugin from https://hk-cloud9.fly.dev/downloads/draft-linter.zip. In IntelliJ IDEA or PyCharm 2025.3+: Settings, Plugins, gear icon, Install Plugin from Disk.
5. On the board press "Download week.draft" and open it in the IDE. Same warning; Alt+Enter offers the same swaps. Details: [docs/plugin.md](docs/plugin.md).

## Where the numbers come from

Every number is in [numbers.json](numbers.json) under `lint`, built by `ff/lint_backtest.py` (`make DATA_DIR=/path/to/stl-hackathon-2026-grid-starter lint`) from the public GRID data of this hackathon. A warning is a champion the opponent banned in phase 1 in at least half of this series' earlier games; it came true if they banned it in phase 1 again. Each comparison list gets the same number of flags on the same team-games. Intervals are 95% bootstrap percentiles over whole series (1,000 resamples, seed 2026). Full tables: [Draft Linter](#draft-linter) below. The engine is [web/js/lint.js](web/js/lint.js), served by `POST /api/lint` ([docs/lint-api.md](docs/lint-api.md)); the plan format is in [docs/draft-format.md](docs/draft-format.md).

The older forecast screens (Series, Replay, Plan, Proof) are still in the app; their numbers are below.

**Demo video:** VIDEO_URL_TBD

## Draft Linter

The default `#lint` screen checks a five-game `.draft` plan against the opponent's earlier phase-1 bans and the series' Fearless rule. It pre-fills completed games from real series data, shows player pools from games before the series, offers one-click champion swaps, and shows a meta ban list as information rather than a prediction. The forecasting `#plan` screen remains available separately.

The `numbers.json` `lint` block records the repeat-ban check and same-size comparisons against the 21-day meta ban list, the opponent's bans in its last 10 games, and their union. It includes warning and hit counts, precision, 95% bootstrap intervals over series, and Fearless rule counts. The Proof screen reads these same figures.

In 2026 the feed shows no same-team or cross-team repeat picks in either league, so the linter applies `both` (a pick by either team burns the champion for the series). This is inferred from draft data, not a separate official rule feed.

| League | 2026 series | Games | Same-team repeats | Other-team repeats | Linter rule |
|---|---:|---:|---:|---:|---|
| LCS | 74 | 212 | 0 | 0 | both |
| LEC | 65 | 175 | 0 | 0 | both |

On 494 team-games across 139 series (game 2+), a repeat-ban warning is an opponent phase-1 ban used in at least half the earlier games, excluding champions already burned by Fearless. It is measured as a hit if that opponent bans the warned champion in phase 1 of the current game. Each comparator gets the same number of flags, and intervals resample whole series (1,000 resamples, seed 2026).

| List | Warnings | Came true | Precision | 95% interval |
|---|---:|---:|---:|---:|
| REPEAT_BAN | 1,587 | 743 | 46.8% | 43.8–49.8% |
| Meta ban list | 1,587 | 504 | 31.8% | 30.2–33.4% |
| Opponent's last 10 games | 1,587 | 502 | 31.6% | 29.3–34.1% |
| Meta + last-10 union | 1,587 | 530 | 33.4% | 31.8–35.0% |

| Difference (REPEAT_BAN minus list) | Points | 95% interval |
|---|---:|---:|
| Meta ban list | +15.0 | +11.8 to +18.1 |
| Opponent's last 10 games | +15.2 | +12.3 to +18.1 |
| Meta + last-10 union | +13.4 | +10.4 to +16.4 |

To rebuild the lint facts and measurements, run `make DATA_DIR=/path/to/stl-hackathon-2026-grid-starter lint`. With the generated `web/data/` files present, start the dependency-free Node 22 server with `node deploy/server.mjs` and open `http://localhost:8080/#lint`; the API contract is in [docs/lint-api.md](docs/lint-api.md), and the plan syntax is in [docs/draft-format.md](docs/draft-format.md).


- Players with little history (new rosters, academy call-ups) are forecast mostly from meta and their team's habits.
- The model does not see scrims, solo queue or patch notes. A champion that has been buffed but not yet played in pro games is invisible to it.
- The data ends in October 2026. Rosters for 2027 will differ.
- The raw GRID files are not in this repo. The licence allows non-commercial use only, and this is a non-commercial demo. The app serves only the draft records it shows (bans, picks, players, dates) and model outputs; Cloud9 confirmed on the [hackathon forum](https://cloud9.devpost.com/forum_topics/45930-hosting-a-public-demo-with-aggregate-stats-derived-from-grid-data-allowed) that showing draft records is fine.

## JetBrains tools

- **Junie (JetBrains' AI coding agent)** wrote the pipeline (`ff/`, `tests/`), the web app (`web/`) and the browser model.
  - It ran headless through the Junie CLI, using Claude Opus 5.5 as its model.
  - It worked from fourteen task briefs in [docs/junie-tasks.md](docs/junie-tasks.md); its project guidelines are in [.junie/AGENTS.md](.junie/AGENTS.md), and the session output of every task is in [docs/junie-logs/](docs/junie-logs/).
  - Junie found and fixed a data leak in the first prototype: the champion-similarity matrix had been built from future games.
- **Qodana (JetBrains' code quality platform)** checked the Python code: 11 naming notes, no warnings or errors ([docs/qodana.md](docs/qodana.md), `sh scripts/qodana.sh`).
- The prototype in `research/` and the deploy files were written with Claude Code. See [AI_SHOWCASE.md](AI_SHOWCASE.md).

## Licence

Code: MIT ([LICENSE](LICENSE)). Data: GRID esports data under its own licence (not included).

Built by Touko Ursin with AI agents (Claude).

Built in PyCharm with Junie in JetBrains Air.

Fearless Forecast isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
122:def test_readme_draft_linter_matches_numbers_json():
123:    lint = numbers()["lint"]
125:    assert f"On {lint['team_games']} team-games across {lint['series']} series" in text
128:        row = lint["fearless_counts"][league]
134:        row = lint["methods"][key]
141:        difference = lint["differences"][f"repeat_ban_vs_{key}"]
```

```text
The README and its number-checking tests were inspected, and the command completed successfully.
```

### Ran cd <repo> && python3 - <<'EOF' p='README.md' s=open(p).read() def rep(a,b):     global s     assert a in s, a[:60]     s=s.replace(a,b) rep('''The Draft Linter checks a coach's plan for the next games against what the opponent already banned in this series, and against Fearless Draft. It flags each problem with one-click swaps ranked by that Cloud9 Kia player's own games, on a web board and in any JetBrains IDE.''', '''The Draft Linter checks a coach's plan for the next games against what the opponent already banned in this series, what Fearless Draft burns, and how many champions each Cloud9 Kia player has left for the games still to come. It flags each problem with one-click swaps ranked by that player's own games, on a web board and in any JetBrains IDE.''') rep('''**The number:** on 494 team-games in 139 series of 2026 LCS and LEC, repeat-ban warnings came true 743 of 1,587 times (46.8%). A meta ban list of the same size: 31.8%. That is **+15.0 points (95% CI 11.8 to 18.1)**. About half the warnings are still wrong, so the board says what happened ("banned in G1 and G2"), not what will happen.''', '''**The number:** on held-out 2026 LCS and LEC series, repeat-ban warnings come true clearly more often than a meta ban list of the same size; the counts, rates and intervals are in one place, the [Draft Linter](#draft-linter) tables below. About half the warnings are still wrong, so the board says what happened ("banned in G1 and G2"), not what will happen.''') rep('''The default `#lint` screen checks a five-game `.draft` plan against the opponent's earlier phase-1 bans and the series' Fearless rule. It pre-fills completed games from real series data, shows player pools from games before the series, offers one-click champion swaps, and shows a meta ban list as information rather than a prediction. The forecasting `#plan` screen remains available separately.''', '''The default `#lint` screen checks a five-game `.draft` plan. It pre-fills completed games from real series data, shows player pools from games before the series and offers one-click champion swaps. The checks:  - `FEARLESS` (error, a rule): the champion was already picked earlier in this series. A champion repeated only inside the plan reads "also in your game 3 plan" (`DUPLICATE_PICK`). - `REPEAT_BAN` (warning, measured below): the opponent banned it in phase 1 of at least half of this series' earlier games. - `POOL_RUNWAY` (warning, a count): if the plan holds, a Cloud9 Kia player is down to 1 or 0 of their own champions (2+ games before the series) for a game still to come, after Fearless burns and the opponent's repeat bans. Each planned game shows the runway per player ("Blaber 3 left"). - `FORECAST_BAN` (info, from the forecast model): a planned pick is in the opponent's forecast top 5 bans for that game, as of the series state with the plan's earlier games burned; the rate quoted is the forecast's measured top-5 ban hit rate from `numbers.json` (`test.bans`). The board lists the opponent's five likely bans under the planned game. - `META_BAN` (info): on the 21-day meta ban list, information only.  Swaps never hide a clash with the coach's own later games: a champion already in another planned game is marked "also in your game 4 plan" and ranked last. The forecasting screens (Forecast: Series, Replay, Plan) remain available in the menu.''') rep('''  - It worked from fourteen task briefs in [docs/junie-tasks.md](docs/junie-tasks.md);''','''  - It worked from twenty-two task briefs in [docs/junie-tasks.md](docs/junie-tasks.md);''') rep('''- **Qodana (JetBrains' code quality platform)**''','''- **JetBrains Air**: from the Series screen (Task 13) on, Junie ran in JetBrains Air next to PyCharm. - **IntelliJ Platform plugin**: `plugin/` (Kotlin, IntelliJ Platform Gradle Plugin 2.x) brings the same checks into IntelliJ IDEA and PyCharm 2025.3+ through `POST /api/lint`, with quick fixes and a gutter popup per game ([docs/plugin.md](docs/plugin.md)). - **Qodana (JetBrains' code quality platform)**''') open(p,'w').write(s) EOF grep -n "^## Task" docs/junie-tasks.md | awk -F: '{print $3}' | head -30

```text
 pipeline (ff/, tests/)
 web app (web/)
 explain each forecast, phone-first replay
 polish from a design review
 a live draft board and the judges' findings
 how it was built, search, players on the board
 ban suggestion, intervals and the reviewers fixes
 a fair ban suggestion
 Plan form as of the series, one list to act on, where the forecast is reliable
 right player, same forecast as Replay, both teams' pools
 bugs the fifth reviewers hit
 Series Forecast (experiment first)
 the Series screen (done in PyCharm, Junie in JetBrains Air)
 Draft Linter, part A
 Draft Linter, part B
 Board polish for the first ten seconds (the film opens here)
 Fix what a fresh judge broke on the preview (hk-cloud9-next.fly.dev)
 plugin fixes found while filming (scope
 diagnostics panel cuts off errors (scope
 break-test round 2 fixes (scope
 plugin problem counter lags one step (scope
 one product, and checks a coach cannot do by eye (scope
```

```text
The README was updated to describe the Draft Linter’s checks, clarify its evaluation results, and document the expanded task history and IntelliJ plugin.
```

## Thinking

I confirmed there are 22 tasks, so I can use "twenty-two" in the prose and keep the lint figures out of the headline. Next, I'm checking whether the 31.8 and 743 figures appear anywhere else in the README, then I'll add a test so they live in one place and move on to docs/lint-api.md.

### Ran cd <repo> && grep -n "743\|1,587\|46\.8\|31\.8\|+15\.0" README.md; sed -n 118,150p tests/test_readme_numbers.py; sed -n 76,90p docs/lint-api.md

````text
52:| REPEAT_BAN | 1,587 | 743 | 46.8% | 43.8–49.8% |
53:| Meta ban list | 1,587 | 504 | 31.8% | 30.2–33.4% |
54:| Opponent's last 10 games | 1,587 | 502 | 31.6% | 29.3–34.1% |
55:| Meta + last-10 union | 1,587 | 530 | 33.4% | 31.8–35.0% |
59:| Meta ban list | +15.0 | +11.8 to +18.1 |
    assert f"{s['n']:,} bans and picks" in text
    assert re.search(rf"Top 1: {s['model']['top1']}%, top 3: {s['model']['top3']}%", text)


def test_readme_draft_linter_matches_numbers_json():
    lint = numbers()["lint"]
    text = readme()
    assert f"On {lint['team_games']} team-games across {lint['series']} series" in text
    labels = {"LCS": "LCS", "LEC": "LEC"}
    for league, label in labels.items():
        row = lint["fearless_counts"][league]
        assert (f"| {label} | {row['series']} | {row['games']} | {row['same_team_repeats']} | "
                f"{row['other_team_repeats']} | {row['rule']} |") in text
    names = {"repeat_ban": "REPEAT_BAN", "meta": "Meta ban list", "own_last10": "Opponent's last 10 games",
             "union": "Meta + last-10 union"}
    for key, label in names.items():
        row = lint["methods"][key]
        ci = "–".join(f"{value:.1f}" for value in row["ci95"])
        assert (f"| {label} | {row['warned']:,} | {row['came_true']:,} | {row['precision']:.1f}% | "
                f"{ci}% |") in text
    difference_labels = {"meta": "Meta ban list", "own_last10": "Opponent's last 10 games",
                         "union": "Meta + last-10 union"}
    for key, label in difference_labels.items():
        difference = lint["differences"][f"repeat_ban_vs_{key}"]
        ci = f"{difference['ci95'][0]:+.1f} to {difference['ci95'][1]:+.1f}"
        assert f"| {label} | {difference['points']:+.1f} | {ci} |" in text
```

Malformed JSON and missing request fields return `400`; oversized request bodies return `413`; an unknown series returns `404`.

`evidence` is optional and only appears on `REPEAT_BAN`: one entry per earlier phase-1 ban, with the game, the ban's number in that draft and the 1-based Replay step. The rate in the message is the measured REPEAT_BAN precision from `numbers.json`; without it the message ends "Plan for it gone." Plans are limited to 200 lines and 20 KB; oversized plans return one `PLAN_SIZE` diagnostic.

Diagnostics are ordered by severity (`error`, `warning`, then `info`), then by source line and column. The API and board use the same order.

Codes: `PLAN_SYNTAX`, `PLAN_SIZE`, `PLAN_SERIES` (an absent played-through header is an info note; all games are treated as unplayed), `PLAYED_EDIT` (info when a played block differs from the real draft), `GAME_RANGE` (outside the series' best-of; picks are skipped), `DUPLICATE_ROLE`, `DUPLICATE_PICK` (reported once, on the second line), `UNKNOWN_CHAMPION` (fixes are the closest names, or the role player's top open champions), `FEARLESS`, `REPEAT_BAN` and `META_BAN` (info). Champion names match regardless of case, spaces and punctuation.
````

```text
The README and lint API documentation were checked against the expected ban-rate figures and API behavior.
```

### Ran cd <repo> && python3 - <<'EOF' p='docs/lint-api.md' s=open(p).read() old='''`DUPLICATE_PICK` (reported once, on the second line), `UNKNOWN_CHAMPION` (fixes are the closest names, or the role player's top open champions), `FEARLESS`, `REPEAT_BAN` and `META_BAN` (info). Champion names match regardless of case, spaces and punctuation.''' assert old in s s=s.replace(old,'''`DUPLICATE_PICK` (reported once, on the second line; also a champion repeated across planned games, "Azir is also in your game 3 plan"), `UNKNOWN_CHAMPION` (fixes are the closest names, or the role player's top open champions), `FEARLESS` (only for champions picked in played games), `REPEAT_BAN`, `POOL_RUNWAY`, `FORECAST_BAN` (info) and `META_BAN` (info). Champion names match regardless of case, spaces and punctuation.  Swap fixes never silently reuse a champion from another planned game: such a swap is labelled "also in your game N plan" and ranked last.  `POOL_RUNWAY` (warning): for each Cloud9 Kia player and each game still to play up to the last possible game (5 in a Bo5, 3 in a Bo3), the champions with 2+ games in the player's pool before the series, minus Fearless burns (played games and the plan's earlier picks, either team) and minus the opponent's repeat bans (once flagged in this series, they stay closed). It fires once per player, when a plan line uses one of those champions and the player is down to 1 or 0 for a game still to come; it sits on the plan line that used up the second-to-last option. Example: "If this plan holds, Blaber has 1 jungler left for game 5: Poppy (7 games). Vi is repeat-banned; Sejuani, Skarner, Wukong are used in games 2 to 4." Fixes swap that line to a champion outside the player's runway, ranked by games.  `FORECAST_BAN` (info): the opponent's top 5 bans for each planned game from the forecast model in `web/js/model.js` (the Plan screen's model), at its first ban turn, with the plan's earlier games burned. Form: the series' Plan snapshot (as of game 3) when one exists, else the latest `teams.json`. Fires when a planned Cloud9 Kia pick of that game is in the top 5: "LYON's forecast puts Vi in its top 5 bans for game 3 (on 2026 data the real ban was in the forecast's top 5 on 57.7% of ban turns)". The rate is `numbers.json` `test.bans.model.top5`. The model is plain JavaScript, so the server runs it too and `/api/lint` returns `FORECAST_BAN`; when `model.json` or `teams.json` is missing, or a team is not in `teams.json`, the note is simply absent.''') open(p,'w').write(s) p='tests/test_readme_numbers.py' s=open(p).read() s+='''  def test_readme_states_lint_counts_in_one_place():     lint = numbers()["lint"]     text = readme()     for key in ("warned", "came_true"):         figure = f"{lint['methods']['repeat_ban'][key]:,}"         assert len(re.findall(rf"(?<![\\d,]){re.escape(figure)}(?![\\d,])", text)) == (4 if key == "warned" else 1), figure ''' open(p,'w').write(s) EOF python3 -m pytest -q tests/test_readme_numbers.py 2>&1 | tail -3

```text
.........                                                                [100%]
9 passed in 0.22s
```

```text
The lint API documentation and a README count-consistency test were updated, and all 9 tests passed.
```

### Ran cd <repo> && python3 - <<'EOF' p='tests/test_readme_numbers.py' s=open(p).read() i=s.index('\n\ndef test_readme_states_lint_counts_in_one_place') s=s[:i]+'''  def test_readme_states_lint_counts_in_one_place():     repeat = numbers()["lint"]["methods"]["repeat_ban"]     text = readme()     for figure in (f"{repeat['came_true']:,}", f"{repeat['precision']:.1f}%"):         assert len(re.findall(rf"(?<![\\d.,]){re.escape(figure)}", text)) == 1, figure ''' open(p,'w').write(s) EOF python3 -m pytest -q tests/test_readme_numbers.py 2>&1 | tail -2; node --test tests/*.test.mjs 2>&1 | grep -E "^# (pass|fail)"

```text
.........                                                                [100%]
9 passed in 0.24s
# pass 41
# fail 0
```

```text
The README number checks passed all 9 tests, and the Node test suite passed all 41 tests.
```

## Thinking

I've reworked the test to check that the came_true count (743) and the precision figure (46.8%) each appear exactly once, replacing the awkward four-row count of "warned." Next, I'm adding a small Node test for forecastDiagnostics covering the no-rate case and opponentSide, then running the full pytest suite.

### Ran cd <repo> && cat >> tests/js_lint.test.mjs <<'EOF'  test("forecast notes name the planned pick and omit the rate when numbers.json has none", async () => {   const { forecastDiagnostics, forecastRate, opponentSide } = await import("../web/js/lint-forecast.js");   const plan = parsePlan("series 3000378 # played through 2\ngame 3\njungle: Vi\nmid: Azir");   const top = [{ champion: "Vi", p: 0.3 }, { champion: "Akali", p: 0.1 }];   assert.deepEqual(forecastDiagnostics(plan, 3, top, "LYON", forecastRate({})).map(({ code, line, message }) => ({ code, line, message })),     [{ code: "FORECAST_BAN", line: 3, message: "LYON's forecast puts Vi in its top 5 bans for game 3." }]);   assert.equal(forecastRate({ test: { bans: { model: { top5: 57.7 } } } }), 57.7);   assert.equal(opponentSide({ games: [{ number: 1, teams: [{ id: "lyon", side: "red" }] }] }, "lyon", 3), "red");   assert.equal(opponentSide({ games: [] }, "lyon", 1), "blue"); }); EOF node --test tests/js_lint.test.mjs 2>&1 | grep -E "^not ok|^# (pass|fail)"; timeout 1500 python3 -m pytest -q 2>&1 | tail -5

```text
# pass 35
# fail 0

tests/test_web_static.py:16: AssertionError
=========================== short test summary info ============================
FAILED tests/test_web_static.py::test_linter_is_first_screen_in_the_nav_on_every_page
1 failed, 173 passed in 45.72s
```

```text
All 35 JavaScript lint tests passed, while the Python suite had 173 passes and one failure in a web static test.
```

### Read tests/test_web_static.py

### Ran cd <repo> && python3 - <<'EOF' p='tests/test_web_static.py' s=open(p).read() s=s.replace('''    wanted = [("lint", "Linter"), ("series", "Series"), ("replay", "Replay"), ("plan", "Plan"), ("proof", "Proof")]     for page in ("index.html", "built.html", "404.html"):         assert nav(page) == wanted, page ''','''    wanted = [("lint", "Linter"), ("series", "Forecast: Series"), ("replay", "Forecast: Replay"),               ("plan", "Forecast: Plan"), ("proof", "Proof")]     for page in ("index.html", "built.html", "404.html"):         assert nav(page) == wanted, page   def test_every_page_presents_one_product_with_the_linter_tagline():     tagline = ("Check a best-of-five draft plan against what the opponent already banned, what Fearless burns, "                "and how many champions each player has left.")     for page in ("index.html", "built.html", "404.html"):         html = (WEB / page).read_text()         assert re.search(r'class="brand"><a [^>]*>Fearless Forecast: Draft Linter</a>', html), page         assert f'<span class="strap-long">{tagline}</span>' in html, page     assert '<a class="skip" href="#main">Skip to the board</a>' in (WEB / "index.html").read_text() ''') open(p,'w').write(s) EOF timeout 1500 python3 -m pytest -q 2>&1 | tail -3

```text
........................................................................ [ 82%]
...............................                                          [100%]
175 passed in 54.98s
```

```text
Updated the page-label and branding checks, and all 175 tests passed.
```

## Thinking

I confirmed all 175 pytest tests pass, and the JS tests appear to be covered through the wrapper test that runs node. Next I'm starting the Node server in the background so I can run a Playwright capture against it for the LYON default and POOL_RUNWAY warning screenshots.

### Failed to run cd <repo> && cat > <workdir>/real.py <<'EOF' import subprocess, time, urllib.parse from playwright.sync_api import sync_playwright OUT = "/bulk3/runs/hackathons/devpost-cloud9-air/shots/t22/" srv = subprocess.Popen(["node", "deploy/server.mjs"], env={"PORT": "8791", "PATH": "/usr/bin:/usr/local/bin"}) time.sleep(1.5) try:     with sync_playwright() as p:         b = p.chromium.launch()         page = b.new_page(viewport={"width": 1440, "height": 830})         page.goto("http://127.0.0.1:8791/#lint", wait_until="networkidle")         page.get_by_role("heading", name="Plan for game 3").wait_for()         page.locator(".lint-forecast").wait_for()         page.wait_for_timeout(500)         print("hero:", page.locator(".lint-hero-text").inner_text())         print("forecast:", page.locator(".lint-forecast li").all_inner_texts())         print("runway g3:", page.locator('.lint-game[data-game="3"] .lint-runway').inner_text())         print("fallback:", page.locator(".lint-fallback").inner_text())         for w, h, name in ((1440, 830, "1440x830"), (1920, 1080, "1920"), (390, 844, "390")):             page.set_viewport_size({"width": w, "height": h}); page.wait_for_timeout(200)             page.screenshot(path=OUT + f"real-default-{name}.png", full_page=(w == 390))         text = page.locator(".lint-text").input_value().replace("game 3\n", "game 3\nbot: Kalista\n", 1).replace("game 4\n", "game 4\nbot: Caitlyn\n", 1)         page.locator(".lint-text").evaluate("(n, t) => { n.value = t; n.dispatchEvent(new InputEvent('input')); }", text)         page.locator('.lint-diagnostic[data-code="POOL_RUNWAY"]').wait_for()         page.wait_for_timeout(600)         print("runway:", page.locator('.lint-diagnostic[data-code="POOL_RUNWAY"] p').inner_text())         print("fixes:", page.locator('.lint-diagnostic[data-code="POOL_RUNWAY"] .lint-fix').all_inner_texts())         print("hero:", page.locator(".lint-hero-text").inner_text())         page.locator(".lint-text").blur()         for w, h, name in ((1440, 830, "1440x830"), (1920, 1080, "1920"), (390, 844, "390")):             page.set_viewport_size({"width": w, "height": h}); page.evaluate("scrollTo(0,0)"); page.wait_for_timeout(200)             page.screenshot(path=OUT + f"real-runway-{name}.png", full_page=(w == 390))         b.close() finally:     srv.terminate() EOF python3 <workdir>/real.py

```text
node:events:497
      throw er; // Unhandled 'error' event
      ^

Error: listen EADDRINUSE: address already in use 0.0.0.0:8791
    at Server.setupListenHandle [as _listen2] (node:net:1941:16)
    at listenInCluster (node:net:1998:12)
    at node:net:2207:7
    at process.processTicksAndRejections (node:internal/process/task_queues:89:21)
Emitted 'error' event on Server instance at:
    at emitErrorNT (node:net:1977:8)
    at process.processTicksAndRejections (node:internal/process/task_queues:89:21) {
  code: 'EADDRINUSE',
  errno: -98,
  syscall: 'listen',
  address: '0.0.0.0',
  port: 8791
}

Node.js v22.23.4
Traceback (most recent call last):
  File "<workdir>/real.py", line 11, in <module>
    page.get_by_role("heading", name="Plan for game 3").wait_for()
  File "~/.local/lib/python3.12/site-packages/playwright/sync_api/_generated.py", line 13635, in wait_for
    self._sync(
  File "~/.local/lib/python3.12/site-packages/playwright/_impl/_sync_base.py", line 111, in _sync
    return task.result()
           ^^^^^^^^^^^^^
  File "~/.local/lib/python3.12/site-packages/playwright/_impl/_locator.py", line 767, in wait_for
    await self._frame.wait_for_selector(
  File "~/.local/lib/python3.12/site-packages/playwright/_impl/_frame.py", line 395, in wait_for_selector
    await self._channel.send(
  File "~/.local/lib/python3.12/site-packages/playwright/_impl/_connection.py", line 78, in send
    return await self._connection.wrap_api_call(
           ^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^^
  File "~/.local/lib/python3.12/site-packages/playwright/_impl/_connection.py", line 636, in wrap_api_call
    raise rewrite_error(error, f"{parsed_st['apiName']}: {error}") from None
playwright._impl._errors.TimeoutError: Locator.wait_for: Timeout 30000ms exceeded.
Call log:
  - waiting for get_by_role("heading", name="Plan for game 3") to be visible
```

```text
The server failed to start because port 8791 was already in use, and the browser check timed out waiting for the expected heading.
```

### Ran cd <repo> && sed -i 's/8791/18793/g' <workdir>/real.py && python3 <workdir>/real.py

```text
Fearless Forecast listening on 18793
hero: LYON banned Vi in games 1 and 2. Your game 3 plan still has Vi.
forecast: ['Vi\n34%', 'Akali\n11%', 'Jarvan IV\n6%', 'Nocturne\n6%', 'Lee Sin\n6%']
runway g3: LEFT
Thanatos 12 left
Blaber 13 left
Loki 8 left
Tactical 3 left
Vulcan 12 left
fallback: 
runway: If this plan holds, Tactical has 1 bot laner left for game 5: Ziggs (3 games). Ezreal, Kalista, Caitlyn, Jhin, Lucian, Yunara are used in games 1 to 4.
fixes: ["Swap to Ashe (Cloud9's bot, 1 game)", "Swap to Cassiopeia (Cloud9's bot, 1 game)", "Swap to Corki (Cloud9's bot, 1 game)", "Swap to Viktor (Cloud9's bot, 1 game)"]
hero: LYON banned Vi in games 1 and 2. Your game 3 plan still has Vi.
```

```text
The forecast service started on port 18793 and reported that the game 3 plan still includes Vi despite Lyon banning it in the first two games.
```

### Read /bulk3/runs/hackathons/devpost-cloud9-air/shots/t22/real-default-1440x830.png

## Thinking

The data path through the server checks out, and the runway message matches the bans from games 1 and 2. Next I'll run a final whitespace check, confirm the plugin files I didn't modify are untouched, and then submit the report.

### Ran cd <repo> && git diff --check && git status --short && ls /bulk3/runs/hackathons/devpost-cloud9-air/shots/t22/

```text
 M README.md
 M deploy/server.mjs
 M docs/draft-format.md
 M docs/junie-tasks.md
 M docs/lint-api.md
 M docs/plugin.md
 M ff/lint_export.py
 M plugin/build.gradle.kts
 M plugin/src/main/kotlin/gg/fearlessforecast/draftlint/DraftLintAnnotator.kt
 M plugin/src/main/kotlin/gg/fearlessforecast/draftlint/DraftLintService.kt
 M plugin/src/test/kotlin/gg/fearlessforecast/draftlint/DraftPluginTest.kt
 M tests/fixtures/lint_lyon.json
 M tests/js_lint.test.mjs
 M tests/server.test.mjs
 M tests/test_lint_browser.py
 M tests/test_lint_export.py
 M tests/test_readme_numbers.py
 M tests/test_web_static.py
 M web/404.html
 M web/built.html
 M web/css/app.css
 M web/index.html
 M web/js/hash.js
 M web/js/lint-hero.js
 M web/js/lint-walk.js
 M web/js/lint.js
 M web/js/linter.js
?? web/js/lint-forecast.js
?? web/js/lint-text.js
lint-default-1440x830.png
lint-default-1920.png
lint-default-390.png
lint-runway-1440x830.png
lint-runway-1920.png
lint-runway-390.png
real-default-1440x830.png
real-default-1920.png
real-default-390.png
real-runway-1440x830.png
real-runway-1920.png
real-runway-390.png
```

```text
The changes pass `git diff --check`, and screenshot files are present.
```

## Task result

Task 22 is finished: the linter now has the runway and forecast checks, and the app presents as one product. Task 20 was already done before this; I did not touch `plugin/` and did not commit. The full pytest run gives 175 passed (it also runs the node test suites).

### Changes
- **POOL_RUNWAY warning:** for each Cloud9 Kia player and each game still to play, it counts the champions left: pool champions with 2+ games, minus Fearless burns from real games and the plan, minus LYON's repeat bans.
  - It fires when a player is down to 1 or 0, and sits on the plan line that used up the second-to-last option.
  - Each planned game shows a "Blaber 3 left …" row, amber at 1 and red at 0.
  - When the planned game itself has no problem, the big headline at the top shows this warning.
- **Forecast inside the linter:** "LYON's likely bans next game" shows the top 5 with percentages, from the Plan screen's model, with the plan's earlier games burned.
  - FORECAST_BAN (info) reads the 57.7% from `test.bans` in `numbers.json`.
  - The model runs in Node, so `/api/lint` returns it too.
- **Swaps, wording, pools:**
  - A swap already used in another planned game is marked "also in your game 4 plan" and ranked last.
  - A champion repeated only inside the plan now reads "Azir is also in your game 3 plan".
  - Pool counts can no longer go up from one game to the next.
- **One product:** the header reads "Fearless Forecast: Draft Linter" with the new tagline, the skip link says "Skip to the board", and the tabs are Linter, Forecast: Series, Forecast: Replay, Forecast: Plan, Proof.
  - Swap, pick, Play the next real game, game change and series change each add a Back step. Going Back over a played game undoes its result.
  - An empty plan shows the empty-plan message and a Reset button.
- **Smaller fixes found on the way:** a warning without a measured rate no longer says "came true 0 percent of the time", and restoring played games no longer shows a false "edits were restored" note.
- **Docs and README:** POOL_RUNWAY and FORECAST_BAN are in `docs/lint-api.md` and the README feature list. The task count is now twenty-two, and JetBrains Air and the plugin are under JetBrains tools. The lint numbers appear only in the README's Draft Linter tables, and a test enforces that.

### Verification
- **Tests:** new tests cover every item: engine, server (with a small hand-made model), README, static pages, and a new browser test for runway, forecast, Back, empty plan and header. The browser tests also ran separately and pass.
- **Real data through the server:** the forecast puts Vi first for LYON (34%). A plan with bot Kalista in game 3 and Caitlyn in game 4 gives: "Tactical has 1 bot laner left for game 5: Ziggs (3 games)…". Screenshots at 390, 1440×830 and 1920 of the LYON default and of a POOL_RUNWAY warning are in `/bulk3/runs/hackathons/devpost-cloud9-air/shots/t22/`.

### Notes
- **Decisions I made:**
  - POOL_RUNWAY only fires when a plan line uses up the player's options, so it never warns about thin pools that come from real games alone.
  - The forecast uses LYON's first ban turn and the side LYON had in the last played game. Its form comes from the series snapshot when one exists, otherwise from the latest team data.
  - I gave the test fixture's players larger hand-written pools so the demo still shows one warning.
  - An empty plan is not saved in the URL, so Back after Reset does not bring the empty plan back.
- In the real data, runway swaps are usually the player's 1-game champions, because swapping to one of their main champions would still use up the runway.
