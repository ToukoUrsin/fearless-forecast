# The series forecast (earlier work)

Before the Draft Linter, this project was a series forecast: a LightGBM model that ranks the next ban or pick of a Fearless draft. Its screens (Series, Replay, Plan) are still in the app, reached from the last link on the Proof screen ("Earlier work: the series forecast") and by their old addresses (`#series`, `#replay`, `#plan`). Until Task 29 the Linter's "likely bans next game" and its `FORECAST_BAN` notes used this model; `LIKELY_BAN` now comes from the ban reranker (`ff/ban_rerank.py`, see the README). Every figure below is in [numbers.json](../numbers.json).

## The number

On every 2026 LEC and LCS draft action, including LCS Promotion (9,032 bans and picks in 452 games, none seen in training), the champion the team actually chose was in the forecast's top 5 **54.7%** of the time. The best simple ranking we could build scored **45.5%**. That ranking is the team's usual bans or its players' most-played champions, blended with what has been picked or banned across all leagues in the last 14 days.

| Slice (2026, held out) | n | Forecast top 5 | Best simple ranking top 5 |
|---|---:|---:|---:|
| All actions | 9,032 | 54.7% | 45.5% |
| Games 3+ of a series | 2,160 | 55.7% | 45.6% |
| Bans | 4,512 | 57.7% | 47.7% |
| Picks | 4,520 | 51.7% | 43.3% |
| Actions by Cloud9 Kia's opponents | 779 | 51.2% | 40.4% |

Top 1: 18.5%, top 3: 41.1% (all actions). Each simple ranking is scored on its own, and for every row and every k we report the best of the five. Choosing the best after seeing the results favours the baselines. The full slices are in [numbers.json](../numbers.json).

**95% intervals** (1,000 bootstrap resamples of whole games, fixed seed):

| Slice (2026, held out) | Forecast top 5 | Best simple ranking top 5 | Difference, points |
|---|---:|---:|---:|
| All actions | 53.5-55.7% | 44.4-46.5% | +8.2 to +10.1 |
| Games 3+ of a series | 53.9-57.6% | 43.5-47.6% | +8.4 to +11.9 |
| Actions by Cloud9 Kia's opponents | 47.4-55.0% | 36.5-44.2% | +7.2 to +14.5 |

**Where it is reliable:** at top 1, 3 and 5, the forecast beats the best simple ranking in every draft phase and beyond the staples (actions whose champion was not among the 10 most present of the last 14 days), with the 95% interval of the gap above zero each time. The edge is smallest on first bans (top 5 62.4% vs 59.3%, +1.6 to +4.7 points), and beyond the staples it is right in the top 5 only 40.0% of the time (vs 31.4%). The table is on the Proof screen and in numbers.json under "reliability".

**Players guessed live:** the backtest uses the player who really took each pick. In Plan the app has to guess: a pick goes to the open player in the champion's role (roles learned from earlier rosters), else to the open player who played it most recently, else to the closest pool. Scored again with that guess, the 2026 top 5 rate is **53.3%** (95% interval 52.1-54.5) instead of 54.7%, and the guess named the right player for 91.6% of 4,520 picks. The coach can move any pick to another player. In numbers.json under "live_assignment".

**Data counts:** 1,736 games read from the feed; 5 skipped for fewer than 18 draft actions and 0 for an unknown team; 1,731 used. In 2026: 455 read, 452 used.

## Ban suggestion

On a ban turn, the app suggests 3 champions to take away from the opponent. Six ways to rank them competed: the model's forecast of the opponent's next pick; that forecast summed over all of the opponent's picks still to come in the game; three mixes of that sum with the opponent's usual picks plus the meta (25%, 50% or 75% model); and the usual picks plus the meta alone (the open players' recent picks and the last 14 days' picks and bans). The choice was made on the 2025 validation games only, with a model trained on the earlier 2025 months, as in the settings search. Hit rate on 3,945 validation ban turns: next pick 45.1%, all picks to come 46.0%, 25% model 48.6%, 50% model 47.0%, 75% model 46.2%, usual picks plus meta 49.5%. The simple list won, so the app's suggestion is the opponent's usual picks plus the current meta, and the model is not part of it. Only that choice was then scored once on the held-out 2026 games. A ban turn counts as a hit when the opponent picked one of the 3 later in that game.

| Ban turns (2026) | n | Our 3 | Best simple 3 | 3 most present, last 14 days |
|---|---:|---:|---:|---:|
| All teams | 4,512 | 47.0% (44.7-49.3) | 47.0% (44.7-49.3) | 35.6% (33.5-37.6) |
| Cloud9 Kia | 388 | 45.9% (37.3-53.6) | 45.9% (37.3-53.6) | 33.2% (25.8-39.9) |

Because the chosen suggestion is that simple list, it ties the best simple one by construction: the difference is 0.0 points (95% interval +0.0 to +0.0) for all teams and 0.0 points (+0.0 to +0.0) for Cloud9 Kia. Both clearly beat the 14-day presence list. The team's real ban was in our 3 on 31.4% of ban turns (Cloud9 Kia: 25.8%).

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


## Simulated

On the Plan screen you choose which champions are burned. Its forecasts are computed for that hypothetical state using each team's form as of the last game in the data (October 2026), or, after loading games 1-2 of a real series, as of that series' start.

## Limits of the forecast

- The forecast is right about half the time in the top 5, not always. It is a shortlist for preparation, not an oracle.
- Players with little history (new rosters, academy call-ups) are forecast mostly from meta and their team's habits.
- The model does not see scrims, solo queue or patch notes. A champion that has been buffed but not yet played in pro games is invisible to it.
