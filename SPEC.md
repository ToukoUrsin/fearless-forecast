# Fearless Forecast — spec

One line: in a Fearless series, see what each opponent player can still play and what the opponent will most likely ban or pick next, after every champion burned in earlier games.

Audience: Cloud9 Kia's League of Legends coaching staff preparing for a best-of-3/5 under Fearless Draft (a champion picked in any earlier game of the series cannot be picked again by either team).

## Data (GRID starter, read-only, outside the repo)
- $DATA_DIR/lol/series.csv: series_id,event,stage,scheduled_start,teams,file
- $DATA_DIR/meta/games.csv (title=lol): series_id,game_id,game_number,patch,started_at,team1/2 ids, names, sides, winner_team_id
- $DATA_DIR/meta/rosters.csv (title=lol, participation_status=active): game_id, team_id, team_name, side, player_id, player_name, character_name. 10 rows per normal game. This is the ground truth for which PLAYER played which champion.
- $DATA_DIR/lol/events_{series}_grid.jsonl.zst: event envelopes. Draft actions are events of type team-banned-character / team-picked-character (actor.id = team id, target.stateDelta.name = champion). File order = draft order. The game id of an action is the id of the LAST game in event.seriesState.games. Reference implementation: research/drafts.py (writes one JSON line per action). Ignore reversal types containing "!".
- research/draft_ex.py and research/draft_lgb.py are the working prototype (written while exploring). Productionise them; keep their logic unless a test shows a bug.

## Task: next draft action forecast
For every draft action in a game (20 per game: bans and picks, in order), before it happens, rank all champions still available (not burned in earlier games of the series, not already banned or picked in this game) by how likely the acting team is to choose it.

Features per (action, candidate champion) — see research/draft_lgb.py feats():
- acting team's players who have not picked yet in this game ("open" players; a picked champion's player is known from rosters): max recency-weighted play count (half-life 45 days), max pool share, min days since last played, max role affinity (champion-champion cosine similarity of player pools, applied to the player's pool), sum of recency counts
- same for the opposing team's open players (relevant for bans and denies)
- patch meta so far: pick rate, pick+ban presence, ban rate on this patch across all leagues (games before this one)
- team history (decayed, half-life 30 days): champions this team banned, picked; champions opponents banned against this team; same three for the opponent
- interactions: own_aff × presence, opp_aff × presence
- context: action index 0-19, is_ban, game number, champions burned so far, number of open players
Model: LightGBM lambdarank over a candidate set (top 60 by the cheap score in the prototype; record candidate recall).

## Evaluation protocol (fixed; do not change after seeing test numbers)
- Feature history: all games before the current one (online).
- Train: actions in games from 2025-04-01 to 2025-07-31 UTC. Validation (choose num_leaves in {15,31,63} and iteration count by early stopping on NDCG@5): 2025-08-01 to 2025-12-31. Final model: retrain on train+validation with the chosen settings.
- Test (held out, reported): every action in games starting 2026-01-01 or later (LEC 2026, LCS 2026 incl. Promotion).
- Metric: top-1 / top-3 / top-5 hit rate = share of actions where the real champion is ranked within the first k among available champions. Report with counts (n) for slices: all, picks, bans, game 1, game 2, games 3+, and picks/bans × games 3+, plus the same for actions by opponents of Cloud9 Kia only.
- Naive baselines (rank available champions by):
  1. patch presence (pick+ban rate on this patch so far)
  2. acting team's own recent ban history (bans) / open players' recency-weighted play count (picks) = "what they usually do"
  3. opposing open players' recency-weighted play count (ban what the other side plays)
  For each slice report every baseline and "best naive" = the highest baseline for that slice and k (chosen per slice after the fact, which favours the baseline).
- Output build/numbers.json (committed copy at numbers.json in repo root): {commit, generated_at, data: {series, games, actions by split}, test: {slice: {n, model: {top1,top3,top5}, baselines: {...}, best_naive: {...}}}, cloud9_opponents: {...}, candidate_recall, shortlist_recall (share of 2026 test actions whose real champion is on the 60-champion shortlist), settings}. All percentages rounded to 0.1.

## App data export (build step, output to web/data/, gitignored)
- model.json: LightGBM dump_model() trees (only what the JS evaluator needs) + feature names + champion list + champion similarity matrix (float, 3 decimals).
- teams.json: for each team in LCS 2026 and LEC 2026: team name, latest 5 players (by most recent game; players whose name matches /test/i or with fewer than 3 games in 2026 are left out), and for each player a snapshot as of the last game in the data: champion counts, recency-weighted counts, days since last played, champion counts over the player's own last 20 games (last20, last20_games); team ban/pick history vectors; tendencies from the team's 2026 drafts (top 5 bans and picks with game counts; the 3 champions whose ban-or-pick rate rises most and falls most from game 1 to games 3+, with counts); current patch meta vectors (latest patch).
- Why lines give absolute dates: series facts carry last_on (YYYY-MM-DD), shown as "last on 3 Oct".
- series/{series_id}.json for every 2026 series involving Cloud9 Kia (and the 10 most recent other LCS series): games, draft actions in order with the model's top-5 (champion, probability as softmax of scores over available champions, rank of the real champion) computed by the FINAL model with features as of that moment, plus the burned list before each game.
- js/model.js must reproduce Python's ranking for the same state: add a parity test (node script run from pytest if node is available) comparing top-5 for 50 test states, covering all 20 action positions.

## Web app (web/, static)
Screens (one thing per screen, light, phone-friendly):
1. Replay (first screen, moves on load): a real held-out 2026 Cloud9 Kia series draft plays step by step. Board: blue side vs red side, 5 bans + 5 picks each, burned champions from earlier games greyed in a strip at the top. Before each opponent action, the top-5 forecast appears as chips with %; then the real champion lands and the chip shows "in top 5" or "missed". A small running counter: "x of y opponent actions called in top 5". Series picker (Cloud9 Kia 2026 series) and game tabs. About 2.4 s per action (the forecast shows about 1.6 s before the real champion lands), 1x/2x speed. On Cloud9 Kia's own turns the forecast is shown "as an opponent would see it" and not counted. URL: #replay?series=<id>&game=<n>.
2. Plan (live draft board for the next game): choose opponent team and its side (Cloud9 Kia takes the other); scratch burned champions (Enter only adds; tap a scratched chip to remove it; or "load games 1-2 of a real series"); then enter the 20 actions in standard draft order by typing a champion or tapping a forecast runner. Before every action "Next: <team> <ban|pick>" shows the top 5 from js/model.js for that exact state, with why lines. Undo last, Reset game. Each opponent player's deck: comfort picks (played at least twice in their own last 20 games, with those counts) first, other champions after; "runs dry" when 2 or fewer comfort picks are still open. Opponent tendencies: what they ban and pick most, and how their draft shifts in games 3+. Switching opponent clears the burn list and the board. URL: #plan?team=<id>&side=<blue|red>&burn=<names>&draft=<names in order>.
3. Proof: hit rate chart (top-5, model vs best naive, by game 1/2/3+) from numbers.json with n on every bar, plus how it was measured in plain words.
No code, JSON or logs in the main view. All numbers shown come from numbers.json. Champion shown as name text in a rounded tile with a colour from a hash (no Riot art).
