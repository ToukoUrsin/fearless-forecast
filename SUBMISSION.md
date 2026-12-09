# Submission text (Devpost)

Committed so the form and the repo say the same thing.

## Project name
Fearless Forecast


## Elevator pitch
Spell-checks a best-of-five draft plan under Fearless Draft: warns when the opponent will likely ban your pick, with one-click swaps. Its 5-name ban list beats the series' ban sheet by 8.2 points.

## Description

In a best-of-five League of Legends series under Fearless Draft, a champion (character) picked once is gone for both teams for the rest of the series, and teams keep banning what they fear. Between games an analyst keeps a ban sheet (who the opponent banned so far) next to a plan for the next game, often in a spreadsheet. Fearless Forecast: Draft Linter checks that plan like a spell-checker and tells the coach which planned champion will likely be banned before the draft starts.

Live: https://hk-cloud9.fly.dev

A real example: Cloud9 Kia vs LYON, 3 Oct 2026, after game 2. A demo game 3 plan has Vi in the jungle. The linter: "LYON likely bans Vi in phase 1 of game 3 (rank 2 of 5); banned in phase 1 of G1, G2. Held out: rank-2 names were banned 50% (n=494)." One click swaps in Sejuani (Cloud9's jungler, 15 games). Press "Play the next real game": in the real game 3, LYON banned Vi.

Does it beat a ban sheet built from the series so far? The likely-ban list comes from a ban reranker: a LightGBM model trained on 2025 drafts only, reading draft records (the series' bans so far, the opponent's bans before the series, the 21-day meta, and which candidates belong to the players they would be banned against). On 494 held-out 2026 LCS and LEC team-games (139 series, 1,482 phase-1 bans), its 5-name ban list named 65.2% of the opponent's real phase-1 bans; the series' own ban sheet (their earlier bans in the series, phase-1 first) named 57.0%: +8.2 points (95% CI 6.3 to 10.0). At 3 names they tie (+1.6, CI -0.3 to 3.4): the gain is in names 4 and 5. Each one quotes how often names at its rank were really banned (rank 1: 53.8%, rank 5: 20.4%), so it is a ranking, not a promise; ranks 1-3 are warnings, ranks 4-5 notes (a warning when the opponent already banned it in this series).

The linter also flags:
- a champion already picked earlier in the series (Fearless), duplicate picks and unknown names (nicknames like MF, TF, J4 and role short names like jg, adc, supp work)
- a plan that runs a player dry: if games 3 and 4 go as planned, who is left with one champion for game 5 (pools come from stage games; a coach adds scrim pools with one line, e.g. "pool Tactical: Jinx, Xayah")
- Cloud9's own bans (a `bans:` line per game): a ban on a champion Fearless has already burned is wasted
- a repeat ban: the opponent banned it in phase 1 in at least half of this series' earlier games

Each pick warning comes with one-click swaps from that Cloud9 player's own games, then from champions the league plays in that role, never one of the five likely bans. For a series that has not started, pick "Next series vs" and a team (G2, FNC and other tags work). On matchday the analyst records each finished game by hand between games ("game 1 # played", "LYON bans: Vi, Seraphine, Rakan"), so the checks work mid-series with no data feed.

The analyst opens the same plan as a .draft file in IntelliJ IDEA or PyCharm 2025.3 or later: a real IntelliJ plugin (PSI parser, inspection, Alt+Enter fixes, platform tests) on the same engine; the Vi warning shows as a squiggle with the same swaps. Junie wrote the engine, board and plugin in JetBrains Air alongside PyCharm (task briefs 13 to 22; the session transcripts are in the repo); tasks 23 to 29 were done with Claude Code after our Junie credits ran out, the last one being the ban reranker.

More measured checks: a repeat-ban warning came true 743 of 1,587 times (46.8%), +13.4 points over the best same-size list from outside the series (meta bans plus the opponent's last 10 games; CI 10.4 to 16.4), but only +0.6 over every ban the opponent made earlier in the series (CI 0.2 to 1.1). Players the linter would have warned on pool runway went off-pool 66 of 84 times (79%), everyone else 28%. Teams that put a player on a champion that player had not played on stage in our 2025-26 data won 45.7% of games, against 55.3% for teams that did not (908 team-games; an association, not proof that the pick caused the loss). Full tables and intervals are on the Proof page and in the README.

Built by AI agents (Claude) run by Touko Ursin, with Junie and Claude Code.

## Category
Category 2 (LoL)

## New or existing
New. First commit 2026-12-03; everything was built during the submission period.

## Repository
https://github.com/ToukoUrsin/fearless-forecast (MIT)

## Live demo
https://hk-cloud9.fly.dev

## Testing instructions
Open the link; no login. The bare link always opens the demo (a "Resume your last plan" link brings back your own edits). The Linter board opens on Cloud9 Kia vs LYON (3 Oct 2026), with games 1 and 2 filled in from the real draft.
1. A demo game 3 plan has Vi. The banner says "LYON will likely ban Vi in game 3: they banned it in games 1 and 2." The diagnostic under it gives the rank (2 of 5) and how often rank-2 names were really banned in phase 1 on held-out 2026 games (50%, n=494). Under game 3 are LYON's five likely first bans, by rank, with each rank's held-out rate in one line.
2. Press "Play the next real game". The real game 3 lands and LYON bans Vi in phase 1; the board says in green that the ban warning came true. The browser Back button returns to the game 3 plan.
3. Click "Swap to Sejuani". The warning goes away and the status line says the plan builds: 0 errors, 0 warnings.
4. In game 3 pick Kalista for bot, and in game 4 pick Caitlyn. The linter warns that Tactical would have one bot laner left for game 5, and offers swaps. Add the line "pool Tactical: Jinx, Xayah" to the plan text (a scrim pool the data cannot see): the warning goes away. Below the board, a games 3-5 panel shows what each player can still play after Fearless.
5. In the plan text, put "jungle: Skarner" in game 4. Cloud9 picked Skarner in game 2, so you get a Fearless error with swaps.
6. Pick "Next series vs" LYON: the plan starts at game 1 with no real games, and under every planned game the board shows LYON's first bans in that game of their earlier 2026 series (labelled "Not a forecast"). Press "Record game 1" (or type "game 1 # played" with "LYON bans: Vi, Seraphine, Rakan" and the picks): plan Vi for game 2 and the likely-ban warning fires, with LYON's game 1 ban as its evidence. A "bans:" line with a champion already played is flagged as a wasted ban.
7. The plugin: download https://hk-cloud9.fly.dev/downloads/draft-linter.zip. In IntelliJ IDEA or PyCharm 2025.3 or later: Settings, Plugins, the gear icon, Install Plugin from Disk. On the board press "Download week.draft" and open the file in the IDE. Same warning, and Alt+Enter offers the same swaps in the same order. The plugin sends the plan to the same POST /api/lint as the board, so it needs network access to the demo server.
Proof (top menu) shows how often each check came true, by evidence; the earlier forecast screens are linked at its bottom. To rebuild every number: `sh scripts/ci.sh` in the repo. To build and test the plugin: `cd plugin && ./gradlew test buildPlugin verifyPlugin`.

## How the project meets the technology requirement
Two ways: JetBrains tools built it, and part of the product runs inside JetBrains IDEs.
The Draft Linter was built with Junie, JetBrains' AI coding agent, in JetBrains Air alongside PyCharm, from written task briefs (docs/junie-tasks.md, tasks 13 to 22, with the Air session transcripts in docs/junie-logs/; tasks 23 to 29 were done with Claude Code after the Junie credits ran out) and project rules (.junie/AGENTS.md). The .junie and .idea folders are committed. Junie wrote the lint engine (web/js/lint.js), the Node server with POST /api/lint, the web board, the repeat-ban backtest and the IntelliJ Platform plugin (tasks 13 to 22); Claude Code measured and reworked pool runway, and added bans lines, next-series and matchday mode, the forecast-vs-ban-sheet check and the ban reranker behind LIKELY_BAN (tasks 23 to 29). The plugin is Kotlin on the IntelliJ Platform Gradle Plugin: a .draft language with a hand-written lexer and PSI parser, highlighting, completion, a structure view, an external annotator that calls the same engine, Alt+Enter quick fixes in the engine's order, gutter icons with the games already played, and BasePlatformTestCase tests.
The earlier forecast and the series simulator (tasks 1 to 12) were built by Junie running headless through the Junie CLI with Claude Opus 5.5 as its model; its session logs are in docs/junie-logs/. It wrote the Python pipeline, the tests and the in-browser model, and it found and fixed a future-data leak in my prototype. Claude Code wrote the research prototype, reviewed each Junie result and deployed it. Qodana (Python Community linter) checked the Python code: 11 naming notes, no warnings or errors (docs/qodana.md; run on 4 Dec, before the linter code).

## JetBrains tools
Junie (AI coding agent) in JetBrains Air and PyCharm, and the Junie CLI; IntelliJ Platform (plugin SDK, IntelliJ Platform Gradle Plugin); Qodana (code quality). Junie use: Yes, extensively.

## Methodology
Likely bans (LIKELY_BAN). Before each game, the ban reranker reorders a candidate set (the ban sheet's first 40 names plus the pool champions of the team being banned against, Fearless burns left out) with a LightGBM model on draft records only. Trained on 2025 games only (185 trees, 84,143 candidate rows from 1,482 team-games), never tuned on 2026. Compared on every 2026 LCS and LEC team-game from game 2 on (494 team-games, 139 series, 1,482 phase-1 bans) with the ban sheet an analyst keeps (the opponent's earlier bans in the series, most phase-1 bans first, then most bans, then the latest, padded from their last 10 games and the 21-day meta). Share of real phase-1 bans named: 5 names, reranker 966 (65.2%, CI 62.6 to 67.8) vs sheet 845 (57.0%, CI 54.1 to 60.0), +8.2 points (6.3 to 10.0); 3 names, 726 (49.0%) vs 703 (47.4%), +1.6 (-0.3 to 3.4), a tie. Games 3 and later (216 team-games): +3.9 at 5 names (1.6 to 6.0). Paired 95% bootstrap intervals over whole series (2,000 resamples). Held-out rate by rank: 53.8, 49.8, 43.3, 28.1, 20.4% (n=494 each); each warning quotes its rank's rate. The earlier forecast's ban list (tasks 22 to 28) is 5.3 points below the reranker at 5 names (3.3 to 7.2).
Draft Linter. The check is a rule, not a model: warn on a champion the opponent banned in phase 1 (the first 6 bans) in at least half of this series' earlier games, leaving out champions already burned by Fearless. To test it I took every 2026 LCS and LEC team-game from game 2 on (494 team-games, 139 series). A warning came true if the opponent banned that champion in phase 1 of that game. Each comparison list got the same number of flags in the same team-games. Results: repeat-ban warnings 743 of 1,587 (46.8%, 95% CI 43.8 to 49.8). A 21-day meta ban list: 504 (31.8%). The opponent's own bans in its last 10 games: 502 (31.6%). The union of the two: 530 (33.4%). Differences: +15.0 points vs meta (11.8 to 18.1), +15.2 vs the last 10 games (12.3 to 18.1), +13.4 vs the union (10.4 to 16.4). Intervals are 95% bootstrap percentiles over whole series (1,000 resamples, seed 2026). About half the warnings are wrong, so the board states the past bans and the measured rate, not a prediction. The Fearless rule was read from the data: in 2026 no champion was picked twice in a series by either team (LCS: 74 series, 212 games; LEC: 65 series, 175 games), so a pick by either team burns it for both. REPEAT_BAN was also compared with lists built from the series itself, at the same number of flags: only the opponent's previous game, 44.0% (+2.8 points for the rule, CI 1.5 to 4.1; in games 3 and later +5.8, CI 3.2 to 8.4); every earlier opponent ban in both phases, 46.2% (+0.6, CI 0.2 to 1.1, small). So most of the value is the rule spelled out and checked on every line of the plan, before the draft. Swaps are the same Cloud9 player's champions in that role, ranked by games played before the series, then champions with 3+ games in that role league-wide, minus everything blocked.
Pool runway, with the protocol fixed before the run (ff/runway_backtest.py): on 2,470 player-games (both teams, same 139 series, game 2+), a warning is a player with 1 or 0 pool champions (2+ stage games before the series) left after Fearless burns and the opponent's repeat bans; a hit is an off-pool pick. Warned: 66 of 84 off-pool (78.6%, CI 70.5 to 87.0); not warned: 670 of 2,386 (28.1%). Same-size lists: latest game in the series 46.4% (runway +32.2, CI 10.9 to 50.9); smallest pool 100% (runway -21.4, CI -29.5 to -13.0), so a win over simple lists is not shown and we do not claim one. Off-pool and results (protocol in numbers.json lint.off_pool_cost): on 908 team-games in 207 series of 2026 with a recorded winner, teams with any player on a champion with 0 earlier stage games won 230 of 503 (45.7%), others 224 of 405 (55.3%); gap -9.6 points (CI -15.7 to -3.3). For players down to 1 or 0 pool champions the gap is not shown (+3.7, CI -15.5 to 23.0, n=84).
Forecast screens. Before each of the 20 bans and picks, a LightGBM ranking model ranks the champions still open to the acting team, using player pools, team habits, patch meta and the Fearless burns, replayed game by game. Trained on 2025, scored once on every 2026 LEC and LCS action (9,032). Top 5: 54.7% vs 45.5% for the best of five simple rankings (95% CI of the difference 8.2 to 10.1 points).
Data: GRID LoL data from the hackathon starter. Every number comes from one numbers.json that one script rebuilds.

## Bonus: AI-powered workflow story
Yes: https://github.com/ToukoUrsin/fearless-forecast/blob/main/AI_SHOWCASE.md

## AI tools used
Junie (JetBrains) in JetBrains Air alongside PyCharm (mainly Claude Opus 5.5 and GPT-6 Luna, with Claude Haiku 5.5, as each session log records) and through the Junie CLI with Claude Opus 5.5; Claude Code (Claude Opus 5.5). No LLM runs in the app.

## Video

https://youtu.be/soi2LkOwmPk
