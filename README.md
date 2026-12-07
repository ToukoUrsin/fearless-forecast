# Fearless Forecast: Draft Linter

In a best-of-three or best-of-five League of Legends series, teams ban the champions they fear.
The Draft Linter checks a coach's plan for the next games against what the opponent already banned in this series, what Fearless Draft burns, and how many champions each Cloud9 Kia player has left for the games still to come.
It flags each problem with one-click swaps ranked by that player's own games, on a web board and in any JetBrains IDE.

**Live:** https://hk-cloud9.fly.dev

**The number:** on held-out 2026 LCS and LEC series, repeat-ban warnings come true +13.4 points more often than the best simple list of the same size, the meta + last-10 union (95% interval +10.4 to +16.4); the counts and rates are in the [Draft Linter](#draft-linter) tables below. About half the warnings are still wrong, so the board says what happened ("banned in G1 and G2"), not what will happen.

## Try it

1. Open https://hk-cloud9.fly.dev. The Linter board opens on Cloud9 Kia vs LYON (3 Oct 2026), games 1 and 2 filled in from the real draft.
2. The game 3 plan has Vi, and LYON banned Vi in phase 1 of games 1 and 2. Click "Swap to Sejuani" (Cloud9's jungle, 15 games).
3. Press "Play the next real game". The real game 3 lands: LYON bans Vi again, and the warning gets a green check.
4. Download the plugin from https://hk-cloud9.fly.dev/downloads/draft-linter.zip. In IntelliJ IDEA or PyCharm 2025.3+: Settings, Plugins, gear icon, Install Plugin from Disk.
5. On the board press "Download week.draft" and open it in the IDE. Same warning; Alt+Enter offers the same swaps. Details: [docs/plugin.md](docs/plugin.md).

## Where the numbers come from

Every number is in [numbers.json](numbers.json) under `lint`, built by `ff/lint_backtest.py` (`make DATA_DIR=/path/to/stl-hackathon-2026-grid-starter lint`) from the public GRID data of this hackathon. A warning is a champion the opponent banned in phase 1 in at least half of this series' earlier games; it came true if they banned it in phase 1 again. Each comparison list gets the same number of flags on the same team-games. Intervals are 95% bootstrap percentiles over whole series (1,000 resamples, seed 2026). Full tables: [Draft Linter](#draft-linter) below. The engine is [web/js/lint.js](web/js/lint.js), served by `POST /api/lint` ([docs/lint-api.md](docs/lint-api.md)); the plan format is in [docs/draft-format.md](docs/draft-format.md).

Demo video: see the Devpost page

## Draft Linter

The default `#lint` screen checks a `.draft` plan for the rest of a best-of-three or best-of-five series. It pre-fills completed games from real series data, shows player pools from every stage game in the data before the series and offers one-click champion swaps. The checks:

- `FEARLESS` (error, a rule): the champion was already picked earlier in this series. A champion repeated only inside the plan reads "also in your game 3 plan" (`DUPLICATE_PICK`).
- `REPEAT_BAN` (warning, measured below): the opponent banned it in phase 1 of at least half of this series' earlier games.
- `REPEAT_BAN_P2` (info, not measured): the same for phase-2 bans ("LYON banned Akali in phase 2 of 2 games"). The repeat-ban rule and its measured rate cover phase-1 bans only, so this is a note, but the board lists it with the warnings and the banner then reads "No phase-1 repeat bans or Fearless conflicts; 1 note".
- `POOL_RUNWAY` (warning, measured below): if the plan holds, a Cloud9 Kia player is down to 1 or 0 of their own champions (2+ stage games before the series, plus any `pool Tactical: Jinx, Xayah, Kai'Sa` line in the plan for scrim pools) for a game still to come, after Fearless burns and the opponent's repeat bans. Each planned game shows the runway per player ("Blaber 3 left").
- `FORECAST_BAN` (info, from the forecast model): a planned pick is in the opponent's forecast top 5 bans for that game, as of the series state with the plan's earlier games burned; the rate quoted is the forecast's measured top-5 ban hit rate from `numbers.json` (`test.bans`). In a past series the forecast uses the form as of that game (`ff/form_export.py`, the games before it only), never the latest form; with no such form the board says the forecast is hidden. The board lists the opponent's five likely bans under every planned game; without the model it shows their first bans by game number from their earlier 2026 series.
- Bans lines (`bans: Vi, Nocturne` in a game block): `WASTED_BAN` (warning) when the champion is already burned by Fearless, so the ban takes nothing away, with swaps to an opponent player's open pool champion; `DUPLICATE_BAN`, `TOO_MANY_BANS` (more than 5), `BAN_PICK` and `UNKNOWN_CHAMPION` with did-you-mean (errors).
- `PRESSURE_BAN` (info, measured below): an opponent player is down to 1 pool champion for a planned game after Fearless burns and Cloud9 Kia's repeat bans; the fix adds it to that game's bans. Each planned game lists these ban targets.
- `PLAYED_THROUGH` (error): the plan says more games are played than the series really has; the fix writes the real count.
- `META_BAN` (info): on the 21-day meta ban list, information only.
- `OFF_ROLE` (info): the champion has fewer than 2 stage games in the planned role for any player ("Kalista has 0 support games in the data").
- `NO_SERIES_STATE` (warning): the series header has no `played through`, so every game is read as planned and real bans and Fearless picks are not checked. A `played through` past the series' games gets only its own error (`PLAN_SYNTAX` past the best-of, `PLAYED_THROUGH` past the real games), not a second `NO_SERIES_STATE`. A plan with no series header at all gets one `PLAN_SYNTAX` error instead, whose fix writes the header (`series 3000378 # played through 2`, plus `game N` when the plan has none).
- `RECORD_INCOMPLETE` (warning): a game recorded by hand has an empty `LYON bans:` line (or none) or an empty `<team> picks:` line, so repeat-ban checks or Fearless burns cannot use it; the cursor lands after the colon, where the champions go.

Upcoming series: `series next vs LYON` (or the board's "Next series vs" select) plans a series not yet played against any LCS or LEC team with 2026 data, from both teams' pools and the opponent's latest lineup; a mistyped team name gets a did-you-mean fix. Typing that header over a past series switches the board to the upcoming series. A past series other than the curated demo opens on the real decision: the plan for the next game holds the picks Cloud9 Kia really played in it (`game 4 # real picks`), so the checks show what the board would have said about them; a game never played gets the auto-fill below. Choosing a game on the board without a curated plan fills each role with the player's most-played champion that adds no diagnostic of its own: not burned, repeat-banned, used in another planned game, a meta ban or a forecast ban, and not one that leaves the player a runway warning. A role with no such champion stays empty.

Above the plan for the next game, a series-state panel lists the opponent's bans so far with counts, phase 1 and phase 2 apart ("LYON banned · phase 1: Vi ×2, …") and the champions Fearless has burned for each team. The bare URL always opens the curated demo (LYON, 3 Oct 2026, the game 3 plan with Vi); the board's state lives in the URL hash, so Back and reload keep it, and a plan you edited earlier is offered as "Resume your last plan".

Matchday: during a series the data lags behind the stage, so the games already played can be typed in by hand, in any plan. `game 1 # played` marks a game played; Cloud9 Kia's side is its role lines and `bans:`, the opponent's is `LYON bans: Vi, Seraphine, Rakan, phase 2: Lulu, Jax` (first 3 are phase 1) and `LYON picks: Orianna, K'Sante`. Recorded games count like real ones for `FEARLESS`, `REPEAT_BAN`, `POOL_RUNWAY` and `PRESSURE_BAN`, so the warnings for game 2 fire before the data has game 1. The board's "Record game N" button writes the block and moves the plan on, and `RECORD_INCOMPLETE` points at each line still to fill; the syntax is in [docs/draft-format.md](docs/draft-format.md#matchday-games-recorded-by-hand). Common short champion names work (`MF`, `TF`, `Kaisa`, `Jarvan`, `Monkey King`), and a typo gets the closest name first (`Vii`: did you mean Vi?).

Swaps are role-correct: first the player's pool in that role (2+ stage games or a pool line), by games, then champions with 3+ stage games in that role league-wide that year, labelled like "(0 stage games for Tactical; N bot games league-wide in 2026)". A champion with fewer than 3 role games league-wide is never offered unless it is in the player's pool. Swaps never hide a clash with the coach's own later games: a champion already in another planned game is marked "also in your game 4 plan" and ranked last.

The `numbers.json` `lint` block records the repeat-ban check and same-size comparisons against the 21-day meta ban list, the opponent's bans in its last 10 games, and their union. It includes warning and hit counts, precision, 95% bootstrap intervals over series, the came-true rate per k-of-n evidence bucket (`by_evidence`, which each warning quotes when its bucket has 30+ warnings) and Fearless rule counts. The Proof screen reads these same figures.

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

POOL_RUNWAY was measured with a protocol fixed before the run (`ff/runway_backtest.py`, `numbers.json` `lint.runway`): on 2,470 player-games (both teams, 139 series, game 2+), a warning is a player with 1 or 0 pool champions left after Fearless burns and the opponent's repeat-ban set, and a hit is an off-pool pick (fewer than 2 stage games for that player before the series). Each list flags the same number of player-games.

| List | Warnings | Off-pool | Rate | 95% interval |
|---|---:|---:|---:|---:|
| POOL_RUNWAY | 84 | 66 | 78.6% | 70.5–87.0% |
| Smallest pool | 84 | 84 | 100.0% | 100.0–100.0% |
| Latest game | 84 | 39 | 46.4% | 29.3–65.3% |
| Not warned | 2,386 | 670 | 28.1% | 25.0–31.6% |

POOL_RUNWAY minus latest game: +32.2 points (95% interval +10.9 to +50.9); minus smallest pool: -21.4 points (-29.5 to -13.0); warned minus not warned: +50.5 points (+42.3 to +59.7). A win over the simple lists is not shown: the smallest-pool list, which mostly flags players with no stage pool at all, is off-pool more often. Players down to 1 or 0 do go off-pool far more often than everyone else, and each warning quotes that rate.

REPEAT_BAN was also measured against lists built from this series alone (`ff/series_checks.py`, `lint.in_series`), on the same team-games with the same number of flags:

| In-series list | Warnings | Came true | Precision | 95% interval |
|---|---:|---:|---:|---:|
| Opponent's previous game only | 1,587 | 699 | 44.0% | 40.5–47.6% |
| Every earlier opponent ban, both phases | 1,587 | 733 | 46.2% | 43.2–49.2% |

REPEAT_BAN minus previous game: +2.8 points (95% interval +1.5 to +4.1); minus every earlier ban: +0.6 points (+0.2 to +1.1). Both intervals exclude zero, but the margin over the coach's own list of the series' bans is small. In games 3+ (216 team-games, 83 series, 753 warnings) REPEAT_BAN came true 42.6% of the time, against 36.8% and 41.3%: +5.8 points (+3.2 to +8.4) and +1.3 points (+0.5 to +2.2).

Off-pool picks and results (`lint.off_pool_cost`, 908 team-games, 207 series): teams with any player on a champion they had 0 stage games on before the series won 230 of 503 (45.7%, 43.1–48.6%); teams without won 224 of 405 (55.3%, 51.8–58.8%), a gap of -9.6 points (-15.7 to -3.3). That is an association, not a measured cost of the pick: weaker teams may also go off-pool more. For the 84 player-games down to 1 or 0 pool champions, going off-pool won 12 of 35 (34.3%) and the others 15 of 49 (30.6%): +3.7 points (-15.5 to +23.0), so a difference is not shown.

`PRESSURE_BAN` (`lint.pressure`): in 58 player-games where a player had exactly 1 pool champion left, that champion was banned 7 times (12.1%, 4.7–20.7%), 3 of them by the team facing the player (5.2%, 0.0–10.9%). The player picked it 13 times (22.4%, 11.8–33.3%), or 31.7% of the 41 games where it was still open (17.8–50.0%). With 0 left, 24 of 26 went off-pool (92.3%, 78.9–100.0%). Whether the ban pushes the player off-pool is not shown: only 7 of these last champions were banned, too few for an interval.

The ban forecast against the coach's ban sheet (`ff/forecast_sheet.py`, `lint.forecast_vs_sheet`, protocol written to `numbers.json` before the run): before each game, did the forecast's top k name more of the opponent's phase-1 bans than the sheet of champions that opponent banned earlier in the series (most often first, then the latest, then by name; Fearless-burned champions left out)? On 494 team-games from 139 series (2026 LCS and LEC games 2+, both teams; 1,482 phase-1 bans), with the model trained on 2025 only and each forecast using only earlier games:

| List | Top 3 recall (95% interval) | Top 5 recall (95% interval) |
|---|---:|---:|
| Ban forecast | 44.7% (42.2–47.2%) | 59.9% (57.3–62.6%) |
| Ban sheet (their earlier bans in the series) | 34.0% (31.4–36.5%) | 53.4% (50.3–56.6%) |
| Ban sheet, padded from their last 10 games | 34.0% (31.4–36.5%) | 53.5% (50.4–56.6%) |
| Sheet and forecast together (up to 6 / 10 names) | 56.1% (53.3–59.0%) | 70.9% (68.5–73.2%) |

Forecast minus sheet: top 3 +10.7 points (95% interval +8.1 to +13.3), top 5 +6.5 points (+3.8 to +9.2); minus the padded sheet: +10.7 (+8.1 to +13.3) and +6.4 (+3.8 to +9.1). The pre-registered rule (both intervals above zero on 30+ team-games) holds at top 3 and top 5, so the board quotes the top-5 result under the opponent's likely bans. Games 3+ (216 team-games, 83 series): +7.8 points (+3.8 to +11.9) and +7.7 points (+3.3 to +12.1). Part of the win comes from the registered sheet's tie-break: a champion banned once in phase 2 ranks level with one banned once in phase 1. Against a sheet that lists phase-1 bans first (a check added after the first run, not part of the rule), no difference is shown at top 3 (-2.1 points, -4.7 to +1.0) and the forecast is ahead at top 5 (+3.2 points, +0.8 to +5.8); in games 3+ no difference is shown at either k (+2.7, -1.7 to +6.9 at top 3; +0.3, -3.7 to +4.1 at top 5). Filling the sheet with the forecast adds almost nothing (the sheet nearly always has k names already); listing both (up to 6 or 10 names) names 56.1% and 70.9%.

To rebuild the lint facts and measurements, run `make DATA_DIR=/path/to/stl-hackathon-2026-grid-starter lint`. With the generated `web/data/` files present, start the dependency-free Node 22 server with `node deploy/server.mjs` and open `http://localhost:8080/#lint`; the API contract is in [docs/lint-api.md](docs/lint-api.md), and the plan syntax is in [docs/draft-format.md](docs/draft-format.md).

## JetBrains tools

- **Junie (JetBrains' AI coding agent)** wrote the pipeline (`ff/`, `tests/`), the web app (`web/`), the browser model, and the first versions of the Draft Linter engine, board and IntelliJ plugin.
  - Tasks 1-12 ran headless through the Junie CLI, using Claude Opus 5.5 as its model.
  - The project was built from twenty-eight task briefs in [docs/junie-tasks.md](docs/junie-tasks.md): Junie did Tasks 1-22 (its Task 21 plugin patch was reverted), and Claude Code did Tasks 23-28 after the Junie credits ran out. Junie's project guidelines are in [.junie/AGENTS.md](.junie/AGENTS.md), and the logs of Tasks 1-22 are in [docs/junie-logs/](docs/junie-logs/).
  - Junie found and fixed a data leak in the first prototype: the champion-similarity matrix had been built from future games.
- **JetBrains Air**: from the Series screen (Task 13) to Task 22, Junie ran in JetBrains Air, alongside PyCharm; those sessions used Claude Opus 5.5 and GPT-6 Luna, and each log lists its model usage.
- **IntelliJ Platform plugin**: `plugin/` (Kotlin, IntelliJ Platform Gradle Plugin 2.x) brings the same checks into IntelliJ IDEA and PyCharm 2025.3+ through `POST /api/lint`, with quick fixes and a gutter popup per game ([docs/plugin.md](docs/plugin.md)).
- **Qodana (JetBrains' code quality platform)** checked the Python code: 11 naming notes, no warnings or errors ([docs/qodana.md](docs/qodana.md), `sh scripts/qodana.sh`).
- The prototype in `research/` and the deploy files were written with Claude Code. See [AI_SHOWCASE.md](AI_SHOWCASE.md).

## Reproduce

```sh
git clone https://github.com/ToukoUrsin/fearless-forecast && cd fearless-forecast
sh scripts/ci.sh          # clones the public GRID starter data, installs pinned deps, rebuilds, runs the tests
                          # (on a machine without .git, run sh scripts/stamp.sh first so numbers.json records the commit)
# or, with the data already on disk:
pip install -r requirements.txt
make DATA_DIR=/path/to/stl-hackathon-2026-grid-starter all   # writes numbers.json and web/data/
```

A full rebuild takes a few minutes on 4 CPUs. Training is deterministic, so a second run produces the same numbers.json apart from its timestamp.

## What is real, synthetic, simulated

- **Real:** all drafts, rosters and results come from the GRID data released for this hackathon (LCK, LEC and LTA 2025; LEC and LCS 2026). Every percentage is measured on real 2026 drafts the checks and the model never saw.
- **Synthetic:** the unit-test fixtures in `tests/fixtures` are hand-written and are not GRID data.
- **Simulated:** the forecast's Plan screen computes forecasts for a hypothetical burn list ([docs/forecast.md](docs/forecast.md)).

## Limits

- Draft order is taken from the order of the event feed. In 10 of 1,741 games the drafted champions do not match the roster. Games with fewer than 18 draft actions in the feed are skipped; numbers.json lists how many games were read, skipped and used.
- About half the repeat-ban warnings do not come true; the board says what happened, not what will happen.
- Pools only see stage games. A player with few stage games in the data (Tactical has one split of LCS 2026) has a thin pool until the coach adds a `pool` line with scrim champions.
- The data ends in October 2026. Rosters for 2027 will differ.
- The raw GRID files are not in this repo. The licence allows non-commercial use only, and this is a non-commercial demo. The app serves only the draft records it shows (bans, picks, players, dates) and model outputs; Cloud9 confirmed on the [hackathon forum](https://cloud9.devpost.com/forum_topics/45930-hosting-a-public-demo-with-aggregate-stats-derived-from-grid-data-allowed) that showing draft records is fine.

## The forecast (earlier work)

Before the linter, this project was a series forecast: a LightGBM model that ranks the next ban or pick. On 9,032 bans and picks of held-out 2026 drafts the real choice was in its top 5 **54.7%** of the time, against **45.5%** for the best simple ranking (Top 1: 18.5%, top 3: 41.1%). The Linter's "likely bans next game" comes from it; its own screens (Series, Replay, Plan) are reached from the last link on Proof. Results, ban suggestion, method and limits: [docs/forecast.md](docs/forecast.md).

## Licence

Code: MIT ([LICENSE](LICENSE)). Data: GRID esports data under its own licence (not included).

Built by Touko Ursin with AI agents (Claude).

Built with Junie (the Junie CLI for Tasks 1-12, then Tasks 13-22 in JetBrains Air, alongside PyCharm) and Claude Code (Tasks 23-28).

Fearless Forecast isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
