# How AI agents built Fearless Forecast

Fearless Forecast was built by one person, Touko Ursin, working with two AI agents:
- **Junie**, JetBrains' coding agent, wrote most of the code.
- **Claude Code** did the research prototype, the review and the deploy.

This is what each did and where it mattered.

## 1. Finding a number worth showing (Claude Code)

The first idea was to predict each opponent player's next champion before the draft starts. A quick prototype (`research/`) showed this barely beats "their most-played champion, weighted to recent games": about 3 points in the top 5. That is not enough for a coach to trust.

So the question changed to forecasting every ban and pick **during** the draft. At that point the board shows what is burned, banned and picked, and which players still have to pick. On the same held-out data that question had real headroom. The prototype is kept in `research/` as it was written.

## 2. Turning the prototype into a pipeline (Junie)

Junie got one brief ([docs/junie-tasks.md](docs/junie-tasks.md), task 1) plus the project rules in [.junie/AGENTS.md](.junie/AGENTS.md). From those it built `ff/` (data, features, train, backtest, export), a Makefile and 33 unit tests with hand-written fixtures (124 tests by task 11).

Two of its changes made the measurement honest:
- **A leak in the prototype.** The champion-similarity matrix was built once from every player pool before 2026, so 2025 training rows had seen later games. Junie rebuilt it game by game and added a test that fails on the old approach (39 of 60 fixture rows change when a later game is added).
- **Ties scored as hits.** The prototype counted a tie as a win. That gave the patch-meta baseline free hits at the start of every patch, when all its scores are zero. Junie switched to a fractional hit, which is the same as breaking ties at random. This one lowered a baseline, so the comparison became fair rather than kinder to us; that is why we then built stronger baselines (below).

We then added two stronger simple baselines: 14-day presence across leagues, and "their usual" blended with that presence. The model still leads by 9 to 11 points in the top 5 on every slice.

## 3. The app (Junie)

Task 2 asked for a static app with no framework. The design direction was pinned in DESIGN.md: a race-day form guide, where burned champions are "scratched" and the runners are ranked by chance.

Junie built the three screens and a LightGBM tree evaluator in plain JavaScript. It also wrote a parity test that runs the browser model in node and compares its top 5 with Python's on 50 held-out states.

It found one more data bug on its own: GRID's side label often disagrees with the draft order. It now puts the team that bans first on blue side, and a test covers that rule.

Task 3 added a "why" line under every forecast and moved the live result to the top on phones.

Task 4 was a polish pass from a design review of the live screenshots: neutral champion chips, a calmer burn strip, a tighter board and a headline figure on Proof.

## 4. Judges, then task 5 (Junie)

Two fresh AI reviewers (Claude agents, not real people) then judged the live app and the video, one prompted as a LoL head coach and one as a JetBrains architect. Both scored it 5 to 6 of 10. What they found became task 5:
- Plan only forecast the first bans. It is now a live draft board: enter the 20 bans and picks as they happen and the browser re-ranks the next one each time.
- "Running dry" was measured on calendar recency, so stale teams looked empty. It now uses each player's own last 20 games, and the definition is on screen.
- Pressing Enter on a burned champion un-burned it. Burns now only add, and switching opponent clears the board.
- The brief's two coaching questions now have their own panel: what the opponent bans and picks most, and what rises or falls in games 3+.
- Plan's state moved into the URL, Replay slowed down so the forecast can be read before the answer lands, and test accounts were dropped from the rosters.

Task 6 added a "How it was built" page (`web/built.html`) that quotes each Junie session, better champion search, and the player under every pick on the Replay board.

## 5. A second review, tasks 7 and 8 (Junie)

A second pair of AI reviewers asked first for advice, not only a forecast: what should Cloud9 ban? Task 7 added a ban suggestion with its own backtest and 95% bootstrap intervals on every headline number. It also fixed series loading for every opponent and player assignment, and added per-game call counts to Replay.

The first ban suggestion scored 45.6% against 47.0% for a simple list. Task 8 compared four scorers on 2025 validation games only. The simple list (the opponent's usual picks plus the current meta) won, 49.5% against 48.6% for the best mix with the model. So the app now says plainly that its suggested bans come from that simple list. We report that rather than tune on 2026.

## 5b. A third review, task 9 (Junie)

The third pair of reviewers found that Plan, on a loaded real series, used form from after that series, so a reason could mention a game the coach could not have known about. Task 9 gives every loadable series a snapshot of form as of its start date. It also put one ban list on Cloud9's turn, named the team of every player in a reason, and added "Where it is reliable": top 1, 3 and 5 by draft phase and for champions beyond the 10 most present. The forecast beats the best simple ranking on every slice; its smallest edge is first bans (62.4% vs 59.3% top 5). The whole session was recorded in a terminal and is in the film.

## 5c. A fourth review, task 10 (Junie)

The fourth pair of reviewers caught the board giving picks to the wrong player: Varus went to LYON's top laner, and the next forecasts were for the wrong role. They also asked what the 54.7% is worth when the app has to guess the players. Task 10 asked Junie for a role rule shared by Python and the browser, a way to move a pick, and a second backtest scored with the guess. Junie learned roles from the rosters (the data names no roles), then tested its own first rule on the 2025 validation games and found that giving every champion its main role was worse than only doing it for champions played 60% or more in one role (95.5% right player vs 95.1%). On 2026 the guess names the right player 91.6% of the time, and the top 5 rate with it is 53.3% instead of 54.7%. Plan now uses form as of the start of the game being drafted and gives the same top 5 as Replay on every action of LYON's game 3, once one flex pick (Cassiopeia, played by the ADC) is moved to the right player. It also added Cloud9 Kia's own pool panel, a game number control and clearer draft input messages. Junie stopped twice before the list was done; the same session was continued with two short prompts, which are in the brief file and the log. Task 11 then fixed seven bugs the fifth reviewers hit (the next-game number, marks on Cloud9 Kia's own actions in Replay, Enter on a partial name, confirmations before clearing the board, Replay links), with 124 tests.

## 6. Checks that kept it honest (both)

- Every test and rebuild runs on a clean remote machine through one script (`scripts/ci.sh`), which clones the public GRID starter data. The same script reproduces numbers.json.
- The app shows only numbers read from numbers.json. README numbers are checked against it by a test.
- Each step used fresh reviewers that had never seen the code. Three judge personas picked the idea from five one-pagers, and later reviewers scored the live app and the video.

## Tools

- Junie CLI 26.11.4, headless, with Claude Opus 5.5 as the model. Anonymous statistics were off. Session output of each task: [docs/junie-logs/](docs/junie-logs/).
- Claude Code with Claude Opus 5.5.
- Qodana (Python Community linter) for static analysis: [docs/qodana.md](docs/qodana.md).
- LightGBM, numpy, zstandard. nginx on Fly.io.
