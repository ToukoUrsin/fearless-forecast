# Fearless Forecast: Draft Linter

In a best-of-five League of Legends series, teams ban the champions they fear.
The Draft Linter checks a coach's plan for the next games against what the opponent already banned in this series, what Fearless Draft burns, and how many champions each Cloud9 Kia player has left for the games still to come.
It flags each problem with one-click swaps ranked by that player's own games, on a web board and in any JetBrains IDE.

**Live:** https://hk-cloud9.fly.dev

**The number:** on held-out 2026 LCS and LEC series, repeat-ban warnings come true clearly more often than a meta ban list of the same size; the counts, rates and intervals are in one place, the [Draft Linter](#draft-linter) tables below. About half the warnings are still wrong, so the board says what happened ("banned in G1 and G2"), not what will happen.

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

The default `#lint` screen checks a five-game `.draft` plan. It pre-fills completed games from real series data, shows player pools from games before the series and offers one-click champion swaps. The checks:

- `FEARLESS` (error, a rule): the champion was already picked earlier in this series. A champion repeated only inside the plan reads "also in your game 3 plan" (`DUPLICATE_PICK`).
- `REPEAT_BAN` (warning, measured below): the opponent banned it in phase 1 of at least half of this series' earlier games.
- `POOL_RUNWAY` (warning, a count): if the plan holds, a Cloud9 Kia player is down to 1 or 0 of their own champions (2+ games before the series) for a game still to come, after Fearless burns and the opponent's repeat bans. Each planned game shows the runway per player ("Blaber 3 left").
- `FORECAST_BAN` (info, from the forecast model): a planned pick is in the opponent's forecast top 5 bans for that game, as of the series state with the plan's earlier games burned; the rate quoted is the forecast's measured top-5 ban hit rate from `numbers.json` (`test.bans`). The board lists the opponent's five likely bans under the planned game.
- `META_BAN` (info): on the 21-day meta ban list, information only.

Swaps never hide a clash with the coach's own later games: a champion already in another planned game is marked "also in your game 4 plan" and ranked last. The forecasting screens (Forecast: Series, Replay, Plan) remain available in the menu.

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


## The forecast (first version)

### The number

On every 2026 LEC and LCS draft action, including LCS Promotion (9,032 bans and picks in 452 games, none seen in training), the champion the team actually chose was in the forecast's top 5 **54.7%** of the time. The best simple ranking we could build scored **45.5%**. That ranking is the team's usual bans or its players' most-played champions, blended with what has been picked or banned across all leagues in the last 14 days.

| Slice (2026, held out) | n | Forecast top 5 | Best simple ranking top 5 |
|---|---:|---:|---:|
| All actions | 9,032 | 54.7% | 45.5% |
| Games 3+ of a series | 2,160 | 55.7% | 45.6% |
| Bans | 4,512 | 57.7% | 47.7% |
| Picks | 4,520 | 51.7% | 43.3% |
| Actions by Cloud9 Kia's opponents | 779 | 51.2% | 40.4% |

Top 1: 18.5%, top 3: 41.1% (all actions). Each simple ranking is scored on its own, and for every row and every k we report the best of the five. Choosing the best after seeing the results favours the baselines. The full slices are in [numbers.json](numbers.json).

**95% intervals** (1,000 bootstrap resamples of whole games, fixed seed):

| Slice (2026, held out) | Forecast top 5 | Best simple ranking top 5 | Difference, points |
|---|---:|---:|---:|
| All actions | 53.5-55.7% | 44.4-46.5% | +8.2 to +10.1 |
| Games 3+ of a series | 53.9-57.6% | 43.5-47.6% | +8.4 to +11.9 |
| Actions by Cloud9 Kia's opponents | 47.4-55.0% | 36.5-44.2% | +7.2 to +14.5 |

**Where it is reliable:** at top 1, 3 and 5, the forecast beats the best simple ranking in every draft phase and beyond the staples (actions whose champion was not among the 10 most present of the last 14 days), with the 95% interval of the gap above zero each time. The edge is smallest on first bans (top 5 62.4% vs 59.3%, +1.6 to +4.7 points), and beyond the staples it is right in the top 5 only 40.0% of the time (vs 31.4%). The table is on the Proof screen and in numbers.json under "reliability".

**Players guessed live:** the backtest uses the player who really took each pick. In Plan the app has to guess: a pick goes to the open player in the champion's role (roles learned from earlier rosters), else to the open player who played it most recently, else to the closest pool. Scored again with that guess, the 2026 top 5 rate is **53.3%** (95% interval 52.1-54.5) instead of 54.7%, and the guess named the right player for 91.6% of 4,520 picks. The coach can move any pick to another player. In numbers.json under "live_assignment".

**Data counts:** 1,736 games read from the feed; 5 skipped for fewer than 18 draft actions and 0 for an unknown team; 1,731 used. In 2026: 455 read, 452 used.

### Ban suggestion

On a ban turn, the app suggests 3 champions to take away from the opponent. Six ways to rank them competed: the model's forecast of the opponent's next pick; that forecast summed over all of the opponent's picks still to come in the game; three mixes of that sum with the opponent's usual picks plus the meta (25%, 50% or 75% model); and the usual picks plus the meta alone (the open players' recent picks and the last 14 days' picks and bans). The choice was made on the 2025 validation games only, with a model trained on the earlier 2025 months, as in the settings search. Hit rate on 3,945 validation ban turns: next pick 45.1%, all picks to come 46.0%, 25% model 48.6%, 50% model 47.0%, 75% model 46.2%, usual picks plus meta 49.5%. The simple list won, so the app's suggestion is the opponent's usual picks plus the current meta, and the model is not part of it. Only that choice was then scored once on the held-out 2026 games. A ban turn counts as a hit when the opponent picked one of the 3 later in that game.

| Ban turns (2026) | n | Our 3 | Best simple 3 | 3 most present, last 14 days |
|---|---:|---:|---:|---:|
| All teams | 4,512 | 47.0% (44.7-49.3) | 47.0% (44.7-49.3) | 35.6% (33.5-37.6) |
| Cloud9 Kia | 388 | 45.9% (37.3-53.6) | 45.9% (37.3-53.6) | 33.2% (25.8-39.9) |

Because the chosen suggestion is that simple list, it ties the best simple one by construction: the difference is 0.0 points (95% interval +0.0 to +0.0) for all teams and 0.0 points (+0.0 to +0.0) for Cloud9 Kia. Both clearly beat the 14-day presence list. The team's real ban was in our 3 on 31.4% of ban turns (Cloud9 Kia: 25.8%).

### Reproduce

```sh
git clone https://github.com/ToukoUrsin/fearless-forecast && cd fearless-forecast
sh scripts/ci.sh          # clones the public GRID starter data, installs pinned deps, rebuilds, runs the tests
                          # (on a machine without .git, run sh scripts/stamp.sh first so numbers.json records the commit)
# or, with the data already on disk:
pip install -r requirements.txt
make DATA_DIR=/path/to/stl-hackathon-2026-grid-starter all   # writes numbers.json and web/data/
```

A full rebuild takes a few minutes on 4 CPUs. Training is deterministic, so a second run produces the same numbers.json apart from its timestamp.

## How it works

1. **Draft actions** (`ff/data.py`) are read from the GRID event feed (`team-banned-character` and `team-picked-character`, in feed order). Each champion is matched to its player through the GRID rosters.
2. **Online history** (`ff/features.py`) is replayed game by game, so each forecast only uses games that started earlier:
   - each player's champion pool, weighted toward recent games (45-day half-life)
   - team ban and pick habits, and what opponents ban against the team (30-day half-life)
   - pick, ban and presence rates on the current patch across all leagues
   - champion-to-champion similarity learned from player pools, used as a stand-in for role
   - the Fearless burn list for the series
3. **The forecast** (`ff/train.py`) is a LightGBM ranking model. Before each of the 20 draft actions it ranks a 60-champion shortlist of what is still available (in 2026 the real choice was on the shortlist 97.4% of the time). It knows which players on each team have not picked yet.
   - Settings were chosen on 2025-08..12 drafts, after training on 2025-04..07. The final model was trained on all 2025 drafts.
   - It was tested once on all 2026 drafts (`ff/backtest.py`).
4. **The app** (`web/`) is static HTML, CSS and JavaScript with no framework, served by a dependency-free Node 22 server on Fly.io.
   - The trees are exported to JSON (`ff/export.py`) and evaluated in the browser (`web/js/model.js`).
   - A parity test checks that the browser's top 5 matches Python's on 50 held-out states.
   - Screens: **Linter** is the default and checks `.draft` plans for repeat bans and Fearless conflicts. **Series** shows forecasts across a real series. **Replay** plays a real Cloud9 Kia series and marks each call. **Plan** is the original live forecast board for the next game: enter the 20 bans and picks as they happen and see the top 5 before each one. **Proof** shows the measurement.
   - Plan's state lives in the URL, so a prep board can be shared as a link.

## What is real, synthetic, simulated

- **Real:** all drafts, rosters and results come from the GRID data released for this hackathon (LCK, LEC and LTA 2025; LEC and LCS 2026). Every percentage is measured on real 2026 drafts the model never trained on.
- **Synthetic:** the unit-test fixtures in `tests/fixtures` are hand-written and are not GRID data.
- **Simulated:** on the Plan screen you choose which champions are burned. Its forecasts are computed for that hypothetical state using each team's form as of the last game in the data (October 2026), or, after loading games 1-2 of a real series, as of that series' start.

## Limits

- Draft order is taken from the order of the event feed. In 10 of 1,741 games the drafted champions do not match the roster. Games with fewer than 18 draft actions in the feed are skipped; numbers.json lists how many games were read, skipped and used.
- The forecast is right about half the time in the top 5, not always. It is a shortlist for preparation, not an oracle.
- Players with little history (new rosters, academy call-ups) are forecast mostly from meta and their team's habits.
- The model does not see scrims, solo queue or patch notes. A champion that has been buffed but not yet played in pro games is invisible to it.
- The data ends in October 2026. Rosters for 2027 will differ.
- The raw GRID files are not in this repo. The licence allows non-commercial use only, and this is a non-commercial demo. The app serves only the draft records it shows (bans, picks, players, dates) and model outputs; Cloud9 confirmed on the [hackathon forum](https://cloud9.devpost.com/forum_topics/45930-hosting-a-public-demo-with-aggregate-stats-derived-from-grid-data-allowed) that showing draft records is fine.

## JetBrains tools

- **Junie (JetBrains' AI coding agent)** wrote the pipeline (`ff/`, `tests/`), the web app (`web/`) and the browser model.
  - It ran headless through the Junie CLI, using Claude Opus 5.5 as its model.
  - It worked from twenty-two task briefs in [docs/junie-tasks.md](docs/junie-tasks.md); its project guidelines are in [.junie/AGENTS.md](.junie/AGENTS.md), and the session output of every task is in [docs/junie-logs/](docs/junie-logs/).
  - Junie found and fixed a data leak in the first prototype: the champion-similarity matrix had been built from future games.
- **JetBrains Air**: from the Series screen (Task 13) on, Junie ran in JetBrains Air next to PyCharm.
- **IntelliJ Platform plugin**: `plugin/` (Kotlin, IntelliJ Platform Gradle Plugin 2.x) brings the same checks into IntelliJ IDEA and PyCharm 2025.3+ through `POST /api/lint`, with quick fixes and a gutter popup per game ([docs/plugin.md](docs/plugin.md)).
- **Qodana (JetBrains' code quality platform)** checked the Python code: 11 naming notes, no warnings or errors ([docs/qodana.md](docs/qodana.md), `sh scripts/qodana.sh`).
- The prototype in `research/` and the deploy files were written with Claude Code. See [AI_SHOWCASE.md](AI_SHOWCASE.md).

## Licence

Code: MIT ([LICENSE](LICENSE)). Data: GRID esports data under its own licence (not included).

Built by Touko Ursin with AI agents (Claude).

Built in PyCharm with Junie in JetBrains Air.

Fearless Forecast isn't endorsed by Riot Games and doesn't reflect the views or opinions of Riot Games or anyone officially involved in producing or managing Riot Games properties. Riot Games, and all associated properties are trademarks or registered trademarks of Riot Games, Inc.
