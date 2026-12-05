# Submission text (Devpost)

Committed so the form and the repo say the same thing. Video URL is added after upload.

## Project name
Fearless Forecast

## Elevator pitch
Ranks what the opponent bans or picks next in a Fearless series: 54.7% top 5 vs 45.5% for the best simple ranking.

## Description (1982 characters)

Fearless Forecast ranks what the opponent will ban or pick next in a Fearless series, after every champion burned in earlier games. On all 9,032 bans and picks of 2026 LEC and LCS drafts, none seen in training, the real choice was in its top 5 54.7% of the time. The best simple ranking we could build scored 45.5%. Live: https://hk-cloud9.fly.dev

It is for Cloud9 Kia's coaches preparing a series:
- Replay plays a real Cloud9 Kia series action by action. Before each opponent ban or pick it shows the top 5 with a one-line reason ("Banned against Cloud9 Kia 6 times in 30 days"), then marks the real one as called or missed. A running tally counts the calls.
- Plan is a live draft board for the next game. Scratch the burned champions, enter bans and picks as they happen, and get the top 5 before each one. It shows both teams' comfort picks still open, who is running dry, and how the draft shifts in games 3-5. On Cloud9's ban turns it suggests 3 bans.
- Proof shows the measurement by game number and draft phase, for all teams and for Cloud9 Kia's opponents (51.2% vs 40.4%). It beats the best simple ranking in every phase, and on champions outside the 10 most present it is in the top 5 40.0% of the time vs 31.4%.

How it works: a LightGBM ranking model over 25 features replayed game by game from the GRID data: each player's recent champion pool, team ban and pick habits, patch meta across leagues, and the Fearless burn list. It was trained on 2025, tuned on late 2025 and tested once on 2026. The trees run in the browser.

JetBrains tools: Junie, JetBrains' coding agent, wrote the pipeline, 124 tests, the web app and the browser model from eleven task briefs in the repo, with its session logs. Junie also found a data leak in my prototype (a feature built from future games) and fixed it. Qodana checked the Python code.

Every number comes from one numbers.json that one script rebuilds from the public GRID data.

Built by Touko Ursin with AI agents (Claude).

## Category
Category 2 (LoL)

## New or existing
New. First commit 2026-12-03; everything was built during the submission period.

## Repository
https://github.com/ToukoUrsin/fearless-forecast (MIT)

## Live demo
https://hk-cloud9.fly.dev

## Testing instructions
Open the link; no login. Replay starts on its own (space pauses, arrow keys step). Plan: choose an opponent, press "Load games 1-2 of a real series" (or type champions and press Enter to scratch them), then enter the draft one ban or pick at a time by typing or tapping a forecast; the link in the address bar restores the board. Proof shows the measurement. To rebuild every number: `sh scripts/ci.sh` in the repo.

## How the project meets the technology requirement
Junie, JetBrains' AI coding agent, built most of the project. It ran headless through the Junie CLI with Claude Opus 5.5 as its model, from eleven task briefs (docs/junie-tasks.md, session logs in docs/junie-logs/) and project rules (.junie/AGENTS.md). It wrote the Python pipeline (data, features, training, backtest, export), the 124 tests, the static web app with its three screens and the live draft board, and the in-browser LightGBM evaluator with a parity test against Python. It found and fixed a future-data leak in the prototype and a tie-scoring bug, and ran the full test suite on a clean remote machine after every task. Claude Code wrote the research prototype, reviewed each Junie result and deployed it. Qodana (Python Community linter) checked the shipped code: 11 naming notes, no warnings or errors (docs/qodana.md).

## JetBrains tools
Junie (AI coding agent), Qodana (code quality). Junie use: Yes, extensively.

## Methodology
Task: before each of the 20 bans and picks of a draft, rank every champion still available to the acting team, after the Fearless burns of earlier games in the series. Data: GRID LoL data from the hackathon starter (LCK, LEC, LTA 2025; LEC, LCS 2026), draft order from the event feed, players from the rosters. Features are replayed game by game so each forecast only sees earlier games: each open player's recency-weighted pool, team ban and pick habits, what opponents ban against the team, patch presence across leagues, and a champion similarity learned from player pools. A LightGBM lambdarank model ranks a 60-champion shortlist. Settings were chosen on Aug-Dec 2025 after training on Apr-Jul 2025, the final model was trained on all of 2025, and it was scored once on every 2026 LEC and LCS action (9,032). Five simple rankings are scored the same way and the best one per slice is reported. Top 5: 54.7% vs 45.5% overall, 55.7% vs 45.6% in games 3+, 51.2% vs 40.4% for Cloud9 Kia's opponents. Top 1, 3 and 5 are also reported by draft phase and for champions beyond the 10 most present of the last 14 days, each with a 95% bootstrap interval; the forecast leads on every slice. In Plan, a loaded real series uses form as of the start of the game being drafted, as Replay does. Plan has to guess which player took each pick; a role rule learned from the rosters names the right player 91.6% of the time, and with that guess in place of the real players the top 5 rate is 53.3% (52.1-54.5). The coach can move a pick to another player.

## Bonus: AI-powered workflow story
Yes: https://github.com/ToukoUrsin/fearless-forecast/blob/main/AI_SHOWCASE.md

## AI tools used
Junie CLI (JetBrains) driving Claude Opus 5.5; Claude Code (Claude Opus 5.5). No LLM runs in the app.

## Video

https://www.youtube.com/watch?v=YTKUOYZRNaQ (public, 2:02)
