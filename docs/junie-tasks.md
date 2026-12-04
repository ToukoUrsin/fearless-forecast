# Junie task briefs

Each task was run headless with the Junie CLI 26.11.4 (`junie --model custom:claude-opus-5-5 --share-anonymous-statistics=false --trust-project "<task>"`) in this repository. Junie read SPEC.md, DESIGN.md and .junie/AGENTS.md, wrote the code, ran the tests on a clean remote machine and reported back. Claude Code reviewed each result before committing it.

## Task 1: pipeline (ff/, tests/)

Read SPEC.md and .junie/AGENTS.md. Build the Python pipeline described there as a package "ff/" with these modules and a Makefile:
- ff/data.py: load series, games, rosters, and draft actions (port research/drafts.py; cache the draft-action extract at build/drafts.jsonl so it runs once).
- ff/features.py: online history state and per-(action, candidate) feature rows exactly as in research/draft_ex.py + research/draft_lgb.py feats(), with named features.
- ff/train.py: fixed time splits from SPEC.md, choose settings on validation, retrain on train+validation, save build/model.txt.
- ff/backtest.py: evaluate on the 2026 test window with all slices and all naive baselines from SPEC.md (including the Cloud9 Kia opponents slice), write build/numbers.json and copy it to ./numbers.json (include the git commit hash).
- ff/export.py: write web/data/model.json, web/data/teams.json and web/data/series/*.json as SPEC.md describes.
- Makefile targets: data, train, backtest, export, all, test.
- tests/: pytest unit tests with tiny hand-written fixtures: draft parsing (game id from last game in state, reversals ignored), Fearless burn set, no future leakage (feature for a game ignores later games), hit-rate metric, baseline ranking, export schema.
DATA_DIR is set in the environment. Run make all and the tests, fix until both pass, and report the final numbers.json test slices for "all", "all_g3+", "picks" and "bans" (model vs best naive top-5). Do not change the evaluation protocol. Do not write the JS app yet. Do not git commit.

## Task 2: web app (web/)

Read SPEC.md (section "Web app"), DESIGN.md (binding visual direction "The Form Guide": tokens, fonts, screens, motion) and PRODUCT.md. Build the static web app in web/ (index.html, css/app.css, js/*.js as ES modules, fonts already in web/fonts/fonts.css). The data files exist in web/data/ (model.json, teams.json, series_index.json, series/*.json, written by ff/export.py) and numbers.json at repo root (copy it to web/data/numbers.json in ff/export.py).

Must have:
1. #replay (default route, first screen): loads the most recent Cloud9 Kia series that has a game 3 (fall back to latest) and auto-plays its draft at ~1.1 s per action: the board (blue side / red side; 5 bans + 5 picks per side in draft order), a "Scratched" strip with champions burned in earlier games (red strike-through), and the forecast column "Next: <team> <ban|pick>" listing the top-5 runners with % and a thin ink bar; when the real champion lands it gets a green "called" or red "missed" mark and the runner rows rerank in place (FLIP). Running tally "Called x of y opponent actions in the top 5" for Cloud9's opponent only. Controls: play/pause, step back/forward, game tabs (Game 1..n), series picker (opponent + date). Keyboard: space, arrow keys. Respect prefers-reduced-motion.
2. #plan: opponent picker (LCS 2026 + LEC 2026 teams from teams.json), champion search box + tap to scratch/unscratch, a button "Load games 1-2 of a real series" (from series files with that opponent), each opponent player's deck (champions by recency, scratched ones struck, "runs dry" when fewer than 3 recent champions remain), and the opponent's first-phase bans (actions 0-5) and first pick forecast computed in the browser by js/model.js from model.json + teams.json (same features as ff/features.py; acting team = opponent vs Cloud9 Kia).
3. #proof: horizontal bar chart (SVG, no library) top-5 hit rate, model vs best naive baseline, for game 1, game 2, games 3+ and all, with n on each row, from numbers.json; then 3 short plain paragraphs: what was predicted, how it was tested (trained on 2025, tested on every 2026 LEC/LCS draft action, never seen in training), what the baselines are. Link "How it works / source" to the GitHub repo https://github.com/ToukoUrsin/fearless-forecast.
4. Masthead with "Fearless Forecast", strap "What the opponent can still play, and what they lock next.", nav Replay · Plan · Proof; footer "Built by Touko Ursin with AI agents (Claude). Data: GRID esports data, provided for the Cloud9 x JetBrains hackathon; non-commercial demo."
5. js/model.js: evaluate the LightGBM trees from model.json; add a Python test file tests/test_js_parity.py that, when node is available, runs a node script scoring 50 exported test states and compares top-5 with Python (skip if node missing).
6. Performance: index.html must render the masthead and a skeleton board without waiting for data; total first-load JS+CSS under 120 KB excluding data; lazy-load series files.
7. Works at 390 px (single column: board stacks above the forecast) and 1440 px (board left, forecast right). Empty states: no series, no search results. Errors: data failed to load → a plain sentence and a retry button.
No frameworks, no CDN, no emoji as icons (use small inline SVG), no code/JSON/logs in the main view. Add a tiny static server for local checks only: python3 -m http.server is fine (do not leave it running). Run the full test suite on a clean remote machine with: drun -- sh scripts/ci.sh (it rebuilds data and runs all tests; about 4 minutes; heavy commands must not run on this box directly) and fix until green. Do not git commit.

## Task 3: explain each forecast, phone-first replay

Read DESIGN.md and the web app in web/. Improve the Replay and Plan screens (keep the visual direction; edit ff/export.py, web/js, web/css only):
1. Each forecast runner (Replay and Plan) gets one short "why" line in Ink-2 small text under the name, built from that champion's features at that moment, choosing the 1-2 strongest of: "<player name> played it <n> times, last <d> days ago" (acting team's open player with the highest recency for this champion; needs player names in the export), "in <x>% of drafts on patch <p>" (patch presence), "banned against <team> <n> times in 30 days", "<opponent player> plays it" (for bans). Plain words, max ~60 characters, no jargon. Export what is needed per runner in series/*.json; compute it in model.js for Plan.
2. Move the running tally ("Called x of y opponent actions in the top 5") up next to the screen title at all widths, and make it update live as a large figure (Newsreader 800) like a scoreboard; keep the line under it naming the team and game.
3. At widths below 900 px put the "Next" forecast block directly below the game controls and above the Scratched strip and the board, so the moving result is on the first phone screen.
4. Plan screen: show the scratched count and a one-line summary at the top of "What they can still play", e.g. "2 of 5 players are running dry" when it applies.
Run the full test suite with: drun -- sh scripts/ci.sh and fix until green. Check the pages at 390 px and 1440 px in a headless browser (intercept requests to serve web/ from disk; do not start a server on a fixed port). Do not git commit.

## Task 4: polish from a design review

Read DESIGN.md and the web app in web/. Polish pass from a design review of the live screenshots at 1440 px and 390 px. Keep the visual direction ("The Form Guide"), edit web/ only (and ff/export.py only if truly needed):
1. Replay, "Scratched before game N" strip: chips there must be neutral (paper/rule border, Ink-2 text, no pastel fill) with one thin red strike line, so 20 names read calmly; on desktop it should fit in about two tidy lines; on phones collapse it to "N scratched" with a show/hide toggle (button, keyboard accessible).
2. Champion chips everywhere: the pastel fills currently carry no meaning. Use one neutral chip style; keep colour only for meaning (green called, red missed/scratched, blue/red side rules).
3. Replay board: empty rows (actions not yet taken) show a faint em dash placeholder; tighten row height (about 32-34 px) so all 5 bans and 5 picks of both sides fit above the fold at 1440x900 together with the controls if possible.
4. Replay header: the big tally and its caption must read as one unit with the "The draft, called" title (align baselines/tops; caption about 15 px). At 390 px stack the tally under the title, left aligned, full width, so neither the title nor the caption wraps awkwardly ("top 5" must not sit alone on a line).
5. Proof: chart spans the full content width at all widths; add 0/25/50/75% axis tick labels; add a headline figure in the display numerals at the top of the screen: "+<diff> points" over the best simple ranking (top 5, all actions), computed from numbers.json (never hard-coded); at 390 px the two toggles become one full-width two-segment control.
6. Plan 1440: align the Opponent, Opponent side and Real games controls to one baseline; widen the scratch search input to the row width. Player deck game counts (e.g. "10g") darker (Ink-2, not lighter) for contrast.
7. Masthead: about 25% smaller wordmark on the Plan and Proof routes (Replay keeps the big one); at 390 px the strap line fits on one line (shorten strap at narrow widths to "What they can still play, and lock next." only below 480 px).
Check contrast stays WCAG AA. Run the full test suite with: drun -- sh scripts/ci.sh and fix until green. Check all three screens at 390 px and 1440 px in a headless browser (intercept requests to serve web/ from disk; do not start a server on a fixed port) and look at the screenshots yourself before finishing. Do not git commit.
