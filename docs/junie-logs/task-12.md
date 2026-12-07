# Task 12: Series Forecast (experiment first)

- Brief: "Task 12" in [../junie-tasks.md](../junie-tasks.md).
- Ran as: headless Junie CLI run (the CLI keeps the same session transcript; it does not record the prompt, which was the Task 12 brief), session `session-261206-165307-94pw`.
- Turns:
  1. 2026-12-06 16:53 to 17:59 UTC, completed
- Models (output tokens, from the session's own usage record): claude-opus-5-5 96,266, claude-haiku-5-5 5,191.
- Outcome: Completed. Junie reports 141 tests passing on the remote 8-CPU machine; at 15 champions for games 3+ the series forecast ties the best simple list (25.6% vs 26.2%, difference -0.6, 95% interval -3.6 to +2.4).
- Sanitized as in [README.md](README.md): colour codes stripped, local paths shortened to `<repo>`, `<workdir>`, `~`.
- Redacted: 5 × `FLY_…` (a command-line placeholder in the `drun --help` output), shown as [redacted].

---

# Session transcript

### Read skill compute

```text
compute
```

### Read SPEC.md

### Ran ls ff tests tests/fixtures scripts docs build 2>&1 | head -80; wc -l ff/*.py tests/*.py; git status --short | head; git log --oneline | head -5; cat scripts/ci.sh; cat Makefile

```text
build:
drafts.jsonl
model.txt
numbers.json
parity.json
settings.json

docs:
junie-logs
junie-tasks.md
qodana.md
qodana-report.json

ff:
backtest.py
bans.py
data.py
export.py
features.py
__init__.py
metrics.py
__pycache__
roles.py
train.py

scripts:
ci.sh
qodana.sh
stamp.sh

tests:
conftest.py
fixtures
js_parity.mjs
js_plan.mjs
js_ui.mjs
__pycache__
test_backtest.py
test_bans.py
test_data.py
test_export.py
test_features.py
test_js_parity.py
test_js_plan.py
test_js_ui.py
test_metrics.py
test_readme_numbers.py

tests/fixtures:
events_900001.ndjson
grid
mini_league.json
   242 ff/backtest.py
   172 ff/bans.py
   168 ff/data.py
   539 ff/export.py
   315 ff/features.py
     1 ff/__init__.py
    87 ff/metrics.py
   101 ff/roles.py
   105 ff/train.py
    69 tests/conftest.py
   168 tests/test_backtest.py
   128 tests/test_bans.py
    45 tests/test_data.py
   301 tests/test_export.py
   101 tests/test_features.py
    58 tests/test_js_parity.py
   168 tests/test_js_plan.py
   477 tests/test_js_ui.py
    45 tests/test_metrics.py
   119 tests/test_readme_numbers.py
  3409 total
a727563 Link the demo video
21094f7 numbers.json measured on ae0f354
ae0f354 Task 11 (Junie): next-game number, no marks on Cloud9 Kia own actions, Enter takes first hit, confirmations, Replay URL
9d178bf numbers.json measured on 7df2005
7df2005 Task 10 (Junie): role rule for pick owners with reassign, live-assignment backtest, Plan form as of the game, Cloud9 Kia pool, game control, input feedback
#!/bin/sh
# Full rebuild + tests on a clean machine: fetch the public GRID starter data, install pinned deps, run the pipeline.
set -e
GRID=${GRID:-/tmp/grid}
[ -d "$GRID/lol" ] || git clone -q --depth 1 https://github.com/cloud9esports/stl-hackathon-2026-grid-starter "$GRID"
[ -x /tmp/v/bin/python ] || { python3 -m venv /tmp/v && /tmp/v/bin/pip install -q -r requirements.txt; }
make PYTHON=/tmp/v/bin/python DATA_DIR="$GRID" ${1:-all}
/tmp/v/bin/python -m pytest -q
PYTHON ?= python3
DATA_DIR ?= ../stl-hackathon-2026-grid-starter
export DATA_DIR

PIPELINE = ff/__init__.py ff/data.py ff/features.py ff/metrics.py ff/roles.py

.PHONY: all data train backtest export test

all: data train backtest export

data: build/drafts.jsonl
train: build/model.txt
backtest: build/numbers.json
export: web/data/model.json

build/drafts.jsonl: ff/data.py
	rm -f $@
	$(PYTHON) -m ff.data

build/model.txt: build/drafts.jsonl $(PIPELINE) ff/train.py
	$(PYTHON) -m ff.train

build/numbers.json: build/model.txt $(PIPELINE) ff/train.py ff/bans.py ff/backtest.py
	$(PYTHON) -m ff.backtest

web/data/model.json: build/model.txt numbers.json $(PIPELINE) ff/train.py ff/bans.py ff/export.py
	$(PYTHON) -m ff.export

test:
	$(PYTHON) -m pytest -q
```

```text
The command ran successfully, listing project directories and showing git status, recent commits, and the CI script and Makefile, though part of the output was truncated.
```

### Read ff/features.py

### Read ff/backtest.py

### Read ff/train.py

### Read ff/metrics.py

### Read ff/roles.py

### Read ff/data.py

### Read docs/junie-tasks.md

### Read ff/bans.py

### Read tests/conftest.py

### Ran cat tests/fixtures/mini_league.json | head -80; ls tests/fixtures/grid; ls ../stl-hackathon-2026-grid-starter 2>&1 | head; echo $DATA_DIR; which drun; nproc

```text
{
  "start": "2026-02-01T18:00:00Z",
  "event": "LCS - Split 1 2026",
  "teams": {
    "T1": {"name": "Cloud9 Kia", "players": ["a1", "a2", "a3", "a4", "a5"]},
    "T2": {"name": "Team B", "players": ["b1", "b2", "b3", "b4", "b5"]},
    "T3": {"name": "Team C", "players": ["c1", "c2", "c3", "c4", "c5"]}
  },
  "games": [
    {"series": "s1", "number": 1, "day": 0, "patch": "26.1", "blue": "T1", "red": "T2",
     "picks": {"T1": ["Ahri", "Braum", "Corki", "Darius", "Ezreal"], "T2": ["Fiora", "Garen", "Hecarim", "Irelia", "Jinx"]},
     "bans": {"T1": ["Karma", "Lux", "Maokai", "Nami", "Orianna"], "T2": ["Poppy", "Quinn", "Rell", "Sion", "Teemo"]}},
    {"series": "s1", "number": 2, "day": 0.05, "patch": "26.1", "blue": "T2", "red": "T1",
     "picks": {"T1": ["Udyr", "Vi", "Wukong", "Xayah", "Yasuo"], "T2": ["Zed", "Annie", "Brand", "Caitlyn", "Diana"]},
     "bans": {"T1": ["Karma", "Lux", "Maokai", "Nami", "Orianna"], "T2": ["Poppy", "Quinn", "Rell", "Sion", "Teemo"]}},
    {"series": "s2", "number": 1, "day": 3, "patch": "26.1", "blue": "T1", "red": "T2",
     "picks": {"T1": ["Ahri", "Braum", "Corki", "Darius", "Ezreal"], "T2": ["Fiora", "Garen", "Hecarim", "Irelia", "Jinx"]},
     "bans": {"T1": ["Udyr", "Vi", "Wukong", "Xayah", "Yasuo"], "T2": ["Zed", "Annie", "Brand", "Caitlyn", "Diana"]}},
    {"series": "s3", "number": 1, "day": 10, "patch": "26.2", "blue": "T2", "red": "T1",
     "picks": {"T1": ["Fiora", "Garen", "Hecarim", "Irelia", "Jinx"], "T2": ["Ahri", "Braum", "Corki", "Darius", "Ezreal"]},
     "bans": {"T1": ["Karma", "Lux", "Maokai", "Nami", "Orianna"], "T2": ["Poppy", "Quinn", "Rell", "Sion", "Teemo"]}},
    {"series": "s4", "number": 1, "day": 12, "patch": "26.2", "blue": "T2", "red": "T3",
     "picks": {"T2": ["Zed", "Annie", "Brand", "Caitlyn", "Diana"], "T3": ["Udyr", "Vi", "Wukong", "Xayah", "Yasuo"]},
     "bans": {"T2": ["Karma", "Lux", "Maokai", "Nami", "Orianna"], "T3": ["Poppy", "Quinn", "Rell", "Sion", "Teemo"]}}
  ]
}
lol
meta
ls: cannot access '../stl-hackathon-2026-grid-starter': No such file or directory
/bulk2/runs/hackathons-pipeline/events/devpost-cloud9/data/stl-hackathon-2026-grid-starter
~/.local/bin/drun
80
```

```text
The command succeeded, showing the opening of a league fixture file, confirming the data directory variable is set, locating the `drun` tool, and reporting 80 CPU cores, though one expected directory was not found.
```

### Ran ls $DATA_DIR 2>&1 | head -3; drun --help 2>&1 | head -40; cat scripts/stamp.sh; cat .gitignore; cat requirements.txt

```text
AGENTS.md
LICENSE.md
README.md
usage: drun [-h] [--with-deps] [--setup SETUP] [--fly-setup [redacted]]
            [--no-fetch] [--snapshot SNAPSHOT] [--guest GUEST] [--keep]
            [--timeout TIMEOUT] [--ttl TTL]
            ...

positional arguments:
  cmd

options:
  -h, --help            show this help message and exit
  --with-deps           also upload node_modules/.venv/dist/build (default:
                        skip, reinstall in --setup)
  --setup SETUP         shell run before CMD, e.g. "sudo apt-get install -y
                        ffmpeg" or "npm ci"
  --fly-setup [redacted]
                        shell that makes a bare Fly machine stand in for a
                        custom --snapshot (installs what the snapshot has):
                        with it drun overflows to Fly for that snapshot too,
                        on a daytona-large guest, running this before --setup
  --no-fetch            do not copy changed files back
  --snapshot SNAPSHOT   Daytona snapshot (default daytona-large: 4 vCPU / 8
                        GiB; env DRUN_SNAPSHOT); daytona-small is 1 vCPU / 1
                        GiB
  --guest GUEST         Fly guest for this run, e.g. p1-6g (1 performance vCPU
                        / 6 GB; env DRUN_GUEST): a fresh machine, not the pool
  --keep                keep the sandbox for debugging: Daytona stops it after
                        30 min idle and archives it --ttl later; Fly destroys
                        it after --ttl
  --timeout TIMEOUT     minutes before the run is stopped (env DRUN_TIMEOUT);
                        default 60 for checks (tests, type check, lint,
                        build), 240 for other commands, and never under the
                        command's own `timeout N` + 10 min
  --ttl TTL             minutes a --keep sandbox lives before archive
                        (Daytona) / destroy (Fly); default 60
#!/bin/sh
# Record the commit being measured, for CI machines that get the tree without .git.
# Usage: sh scripts/stamp.sh && drun -- sh scripts/ci.sh
cd "$(dirname "$0")/.." || exit 1
state=clean
[ -z "$(git status --porcelain -- . ':!.commit' ':!numbers.json')" ] || state=dirty
echo "$(git rev-parse HEAD) $state" > .commit
cat .commit
# GRID data licence: never commit data or derived extracts
*.zst
*.jsonl
*.parquet
*.sqlite
*.duckdb
*.pkl
*.lgb
data/
build/
web/data/
!web/data/.keep
__pycache__/
.venv/
node_modules/
.idea/workspace.xml
.idea/shelf/
.commit
qodana-results/
numpy==2.5.4
lightgbm==3.3.5
zstandard==0.25.0
pytest
```

```text
The bash command ran successfully, listing the top-level project files, displaying the `drun` help text, and printing the contents of a stamp script, a `.gitignore`, and a `requirements.txt`, though part of the output was truncated.
```

### Read tests/test_backtest.py

### Failed to run cat build/settings.json | head -30; grep -c "^Tree=" build/model.txt; awk -F, 'NR>1{print substr($4,1,7)}' $DATA_DIR/lol/series.csv | sort | uniq -c | tail -30; head -3 $DATA_DIR/lol/series.csv

```text
{
  "num_leaves": 15,
  "learning_rate": 0.05,
  "iterations": 300,
  "validation": [
    {
      "num_leaves": 15,
      "best_iteration": 300,
      "top1": 19.6,
      "top3": 42.9,
      "top5": 57.7
    },
    {
      "num_leaves": 31,
      "best_iteration": 223,
      "top1": 19.6,
      "top3": 42.2,
      "top5": 57.6
    },
    {
      "num_leaves": 63,
      "best_iteration": 187,
      "top1": 19.4,
      "top3": 42.7,
      "top5": 57.1
    }
  ],
  "ban_selection": {
    "chosen": "usual_plus_meta",
    "n": 3945,
300
awk: fatal: cannot open file `/bulk2/runs/hackathons-pipeline/events/devpost-cloud9/data/stl-hackathon-2026-grid-starter/lol/series.csv' for reading: No such file or directory
head: cannot open '/bulk2/runs/hackathons-pipeline/events/devpost-cloud9/data/stl-hackathon-2026-grid-starter/lol/series.csv' for reading: No such file or directory
```

### Ran python3 -c " import json;d=json.load(open('numbers.json'));print(json.dumps(d['data'],indent=1));print(d['cloud9_opponents']['all']['n'], d['test']['all_g3+']['n'], d['test']['all_g2']['n'], d['test']['all_g1']['n'])"; python3 -c "import lightgbm, numpy; print(lightgbm.__version__, numpy.__version__)"

```text
{
 "series": 745,
 "games": 1736,
 "forecast_games": {
  "train": 600,
  "validation": 395,
  "test": 452
 },
 "actions": {
  "train": 11991,
  "validation": 7895,
  "test": 9032
 },
 "feed": {
  "all": {
   "games_read": 1736,
   "skipped": {
    "fewer_than_18_actions": 5,
    "unknown_team": 0
   },
   "games_used": 1731
  },
  "test": {
   "games_read": 455,
   "skipped": {
    "fewer_than_18_actions": 3,
    "unknown_team": 0
   },
   "games_used": 452
  }
 }
}
779 2160 2779 4093
3.3.5 2.5.4
```

```text
The command ran successfully, printing data from a JSON file and reporting the installed LightGBM and NumPy versions.
```

### Searched side|\.commit|series_c9|SERIES

```text
ff/__init__.py [1—1]
ff/backtest.py [37—41]
ff/backtest.py [46—50]
ff/backtest.py [107—111]
ff/data.py [1—3]
ff/data.py [27—31]
ff/data.py [39—44]
ff/data.py [55—60]
ff/data.py [64—75]
ff/data.py [78—82]
ff/data.py [112—117]
ff/data.py [128—148]
ff/data.py [161—165]
ff/export.py [1—4]
ff/export.py [24—28]
ff/export.py [34—38]
ff/export.py [160—178]
ff/export.py [193—197]
ff/export.py [209—217]
ff/export.py [227—240]
ff/export.py [244—274]
ff/export.py [356—364]
ff/export.py [372—378]
ff/export.py [380—393]
ff/export.py [427—435]
ff/export.py [442—457]
ff/export.py [469—478]
ff/export.py [525—529]
ff/features.py [56—60]
ff/features.py [165—169]
ff/features.py [207—211]
ff/features.py [227—231]
ff/features.py [233—237]
ff/features.py [250—254]
ff/features.py [295—299]
ff/metrics.py [28—32]
```

### Read ff/export.py [140-260]

### Searched def draft_sides|def write_json|def rounded|

```text
ff/export.py [37—41]
ff/export.py [174—178]
ff/export.py [356—360]
ff/export.py [361—365]
ff/export.py [383—387]
ff/export.py [437—441]
```

### Read ff/export.py [1-111]

### Searched draft_sides|series_games

```text
ff/export.py [34—38]
ff/export.py [161—178]
ff/export.py [209—213]
ff/export.py [231—235]
ff/export.py [247—254]
ff/export.py [257—261]
ff/export.py [356—360]
ff/export.py [380—384]
ff/export.py [445—449]
tests/conftest.py [44—48]
tests/test_export.py [6—10]
tests/test_export.py [118—123]
tests/test_export.py [214—219]
tests/test_export.py [237—272]
tests/test_export.py [297—301]
tests/test_js_plan.py [68—73]
tests/test_js_plan.py [141—146]
tests/test_js_ui.py [289—297]
tests/test_js_ui.py [302—306]
```

### Read ff/export.py [340-460]

### Edited ff/export.py +1 -7

#### ff/export.py

```diff
--- a/ff/export.py
+++ b/ff/export.py
@@ -13,7 +13,7 @@
 from ff.bans import later_picks, ranked, suggest
 from ff.data import BAN, BUILD, CLOUD9, PICK, ROOT, day_to_iso, load_all, team_ids
 from ff.features import (FEATURES, PLAYER_HALF_LIFE, SHORTLIST, TEAM_HALF_LIFE, History, action_states, build_rows,
-                         draft_sequence, make_row)
+                         draft_sequence, draft_sides, make_row)
 from ff.roles import NO_ROLE
 from ff.train import MODEL_PATH, SETTINGS_PATH, TEST_START, predict
 

@@ -355,12 +355,6 @@
     return {"top5": top, "rank": rank}
 
 
-def draft_sides(game, seq):
-    """{team_id: side}. Blue always bans first, so the draft order decides; the roster's side label often
-    disagrees with it in the GRID data and is only the fallback for games without a draft."""
-    if not seq or seq[0]["team"] not in game.teams():
-        return {tm: game.side(tm) for tm in game.teams()}
-    return {tm: "blue" if tm == seq[0]["team"] else "red" for tm in game.teams()}
 
 
 def pick_player(game, action):
```

### Edited ff/export.py -2

#### ff/export.py

```diff
--- a/ff/export.py
+++ b/ff/export.py
@@ -355,8 +355,6 @@
     return {"top5": top, "rank": rank}
 
 
-
-
 def pick_player(game, action):
     """The name of the player who played a picked champion, from the game's roster; None for bans or if unknown."""
     if action["type"] != PICK:
```

### Edited ff/features.py +8

#### ff/features.py

```diff
--- a/ff/features.py
+++ b/ff/features.py
@@ -94,6 +94,14 @@
     return skip_reason(game, seq) is None
 
 
+def draft_sides(game, seq):
+    """{team_id: side}. Blue always bans first, so the draft order decides; the roster's side label often
+    disagrees with it in the GRID data and is only the fallback for games without a draft."""
+    if not seq or seq[0]["team"] not in game.teams():
+        return {tm: game.side(tm) for tm in game.teams()}
+    return {tm: "blue" if tm == seq[0]["team"] else "red" for tm in game.teams()}
+
+
 class History:
     """Everything known before the next game: player pools, team habits, patch meta, Fearless burns."""
```

### Edited ff/export.py +1 -6

#### ff/export.py

```diff
--- a/ff/export.py
+++ b/ff/export.py
@@ -11,7 +11,7 @@
 import numpy as np
 
 from ff.bans import later_picks, ranked, suggest
-from ff.data import BAN, BUILD, CLOUD9, PICK, ROOT, day_to_iso, load_all, team_ids
+from ff.data import BAN, BUILD, CLOUD9, PICK, ROOT, day_to_iso, load_all, series_games, team_ids
 from ff.features import (FEATURES, PLAYER_HALF_LIFE, SHORTLIST, TEAM_HALF_LIFE, History, action_states, build_rows,
                          draft_sequence, draft_sides, make_row)
 from ff.roles import NO_ROLE

@@ -208,11 +208,6 @@
                       for tid, lg in sorted(league_teams(games).items())]}
 
 
-def series_games(games):
-    by_series = collections.defaultdict(list)
-    for g in games:
-        by_series[g.series_id].append(g)
-    return by_series
 
 
 def similarity_columns(sim, players, digits=3):
```

### Edited ff/export.py -2

#### ff/export.py

```diff
--- a/ff/export.py
+++ b/ff/export.py
@@ -208,8 +208,6 @@
                       for tid, lg in sorted(league_teams(games).items())]}
 
 
-
-
 def similarity_columns(sim, players, digits=3):
     """The similarity matrix's columns for the champions in these players' pools: every entry the browser's pool
     affinity reads for them (a player's share is 0 on any other champion)."""
```

### Edited ff/data.py +8

#### ff/data.py

```diff
--- a/ff/data.py
+++ b/ff/data.py
@@ -147,6 +147,14 @@
     return games
 
 
+def series_games(games):
+    """{series_id: its games}, each list in the order given (start time for build_games' output)."""
+    by_series = collections.defaultdict(list)
+    for g in games:
+        by_series[g.series_id].append(g)
+    return by_series
+
+
 def team_ids(games, name):
     return {r["team_id"] for g in games for r in g.roster if r["team_name"] == name}
```

### Edited ff/series.py +229

#### ff/series.py

```diff
--- a/ff/series.py
+++ b/ff/series.py
@@ -1,0 +1,229 @@
+"""Series forecast: before game 1 of a Fearless series, play the rest of the series many times with a policy drafting
+for both teams (the measured model, or the simple usual_plus_meta ranking), and count per game and team how often
+each champion was picked and how often it was already burned.
+
+Everything that does not change inside a series is read once from the history before game 1: player pools, team
+habits, patch meta, champion similarity and roles. All simulations of a series advance together, one draft action
+at a time, so the model scores every simulation's shortlist in one call."""
+import multiprocessing
+import os
+import types
+import zlib
+from dataclasses import dataclass
+
+import lightgbm as lgb
+import numpy as np
+
+from ff.features import (COL, SHORTLIST, UNAVAILABLE, ActionState, baseline_scores, cheap_score, draft_sequence,
+                         draft_sides, feature_matrix)
+from ff.metrics import SEED
+from ff.roles import NO_ROLE, guess_owner
+
+MAX_GAMES = 5
+BLUE, RED = 0, 1
+ORDER = ((("b", BLUE), ("b", RED)) * 3 + tuple(("p", s) for s in (BLUE, RED, RED, BLUE, BLUE, RED))
+         + (("b", RED), ("b", BLUE)) * 2 + tuple(("p", s) for s in (RED, BLUE, BLUE, RED)))
+USUAL = "usual_plus_meta"
+MASK_BASE = 1 << 10
+SIDE_RULE = ("game 1 on the sides really drafted in game 1, then the sides alternate (the real side choice is not "
+             "known before the series)")
+_worker = {}
+
+
+@dataclass
+class Setup:
+    """What a series' simulations need, fixed for the whole series. teams[0] drafted blue in game 1; players: per
+    team, [(player_id, role, PlayerState)] from game 1's roster in roster order."""
+    series_id: str
+    teams: tuple
+    players: tuple
+    team_state: tuple
+    meta: dict
+    sim: np.ndarray
+    champion_roles: np.ndarray
+
+
+@dataclass
+class SeriesForecast:
+    """picked[g, i]: share of simulations in which teams[i] picked each champion in game g + 1 (sums to 5).
+    burned[g]: share in which each champion was already burned before game g + 1 (the same for both teams)."""
+    series_id: str
+    teams: tuple
+    picked: np.ndarray
+    burned: np.ndarray
+
+
+@dataclass
+class Turn:
+    team: int
+    kind: str
+    k: int
+    game: int
+    n_burned: np.ndarray
+
+
+def prepare(history, series):
+    """The Setup of a series from the history before its game 1 (nothing from the series but game 1's rosters, side
+    and start)."""
+    first = series[0]
+    sides = draft_sides(first, draft_sequence(first, history.index))
+    teams = tuple(sorted(first.teams(), key=lambda tm: sides[tm] != "blue"))
+    player_roles, champion_roles = history.roles()
+    players = tuple([(r["player_id"], player_roles.get(r["player_id"], NO_ROLE), history.player(r["player_id"], first.t))
+                     for r in first.roster if r["team_id"] == tm] for tm in teams)
+    meta = {**history.meta(first.patch), "recent": history.recent_presence(first.t)}
+    return Setup(first.series_id, teams, players, tuple(history.team(tm, first.t) for tm in teams), meta,
+                 history.similarity(), champion_roles)
+
+
+class Board:
+    """Feature matrices of one series keyed by (acting team, its open players, the other team's open players), the
+    open players as bit masks over the roster; built on first use and shared by every simulation."""
+
+    def __init__(self, setup):
+        self.setup = setup
+        self.n = len(setup.sim)
+        self.full = tuple((1 << len(p)) - 1 for p in setup.players)
+        self._features, self._owners = {}, {}
+
+    def open_players(self, team, mask):
+        return [p for i, p in enumerate(self.setup.players[team]) if mask >> i & 1]
+
+    def features(self, team, own, opp):
+        """(feature_matrix for that board with slot, isban, game and nburn at 0, the cheap score)."""
+        key = (team, own, opp)
+        if key not in self._features:
+            s = self.setup
+            state = ActionState(types.SimpleNamespace(number=0), 0, "p", s.teams[team], s.teams[1 - team], -1, None,
+                                [p[2] for p in self.open_players(team, own)],
+                                [p[2] for p in self.open_players(1 - team, opp)],
+                                s.meta, s.team_state[team], s.team_state[1 - team], 0, s.sim)
+            F = feature_matrix(state)
+            self._features[key] = F, cheap_score(F, np.ones(self.n, bool))
+        return self._features[key]
+
+    def usual(self, team, kind, own, opp):
+        return baseline_scores(self.features(team, own, opp)[0], kind, self.setup.meta["recent"])[USUAL]
+
+    def owner(self, team, c, mask):
+        """Roster index of the open player a pick of c goes to by the app's live rule (ff/roles.py), -1 if none."""
+        key = (team, c, mask)
+        if key not in self._owners:
+            player = guess_owner(self.open_players(team, mask), c, self.setup.champion_roles, self.setup.sim)
+            ids = [p[0] for p in self.setup.players[team]]
+            self._owners[key] = ids.index(player) if player is not None else -1
+        return self._owners[key]
+
+
+class ModelPolicy:
+    """Probabilities softmax(model score / temperature) over each simulation's shortlist, built as the forecast
+    builds it (make_row); 0 for every other champion."""
+
+    def __init__(self, model, temperature):
+        self.model, self.temperature = model, temperature
+
+    def __call__(self, board, turn, groups, inverse, available):
+        F = np.stack([board.features(turn.team, *g)[0] for g in groups])
+        cheap = np.stack([board.features(turn.team, *g)[1] for g in groups])[inverse]
+        order = np.argsort(-np.where(available, cheap, UNAVAILABLE), axis=1, kind="stable")[:, :SHORTLIST]
+        valid = np.take_along_axis(available, order, 1)
+        X = F[inverse[:, None], order].astype(np.float32)
+        X[..., COL["slot"]] = turn.k
+        X[..., COL["isban"]] = turn.kind == "b"
+        X[..., COL["game"]] = turn.game
+        X[..., COL["nburn"]] = turn.n_burned[:, None]
+        scores = self.model.predict(X.reshape(-1, X.shape[-1]), num_threads=1).reshape(order.shape)
+        z = np.where(valid, scores / self.temperature, -np.inf)
+        p = np.exp(z - z.max(1, keepdims=True))
+        out = np.zeros(available.shape)
+        np.put_along_axis(out, order, p / p.sum(1, keepdims=True), 1)
+        return out
+
+
+def usual_policy(board, turn, groups, inverse, available):
+    """Probabilities proportional to the usual_plus_meta simple ranking over the available champions (uniform when
+    it is 0 for all of them)."""
+    scores = np.stack([board.usual(turn.team, turn.kind, *g) for g in groups])[inverse]
+    v = np.where(available, np.maximum(scores, 0.0), 0.0)
+    total = v.sum(1, keepdims=True)
+    return np.where(total > 0, v / np.maximum(total, 1e-12), available / available.sum(1, keepdims=True))
+
+
+def sample(probs, rng):
+    """One column per row, drawn with the row's probabilities."""
+    cum = probs.cumsum(1)
+    u = rng.random(len(probs)) * cum[:, -1]
+    return np.minimum((cum <= u[:, None]).sum(1), probs.shape[1] - 1)
+
+
+def assign(board, team, champs, masks):
+    """Each simulation's open-player mask after its pick of champs[i] goes to a player."""
+    owners = np.array([board.owner(team, int(c), int(m)) for c, m in zip(champs, masks)])
+    return np.where(owners >= 0, masks & ~np.left_shift(1, np.maximum(owners, 0)), masks)
+
+
+def play_game(board, policy, g, burned, rng):
+    """Game g (0-based) once per row of burned (champions picked in earlier simulated games); returns each team's
+    picks as (simulations, champions) masks."""
+    rows = np.arange(len(burned))
+    used, n_burned = burned.copy(), burned.sum(1)
+    masks = [np.full(len(burned), f) for f in board.full]
+    picks = [np.zeros_like(burned), np.zeros_like(burned)]
+    blue = g % 2
+    for k, (kind, side) in enumerate(ORDER):
+        team = blue if side == BLUE else 1 - blue
+        keys, inverse = np.unique(masks[team] * MASK_BASE + masks[1 - team], return_inverse=True)
+        groups = [(int(key) // MASK_BASE, int(key) % MASK_BASE) for key in keys]
+        c = sample(policy(board, Turn(team, kind, k, g + 1, n_burned), groups, inverse.reshape(-1), ~used), rng)
+        used[rows, c] = True
+        if kind == "p":
+            picks[team][rows, c] = True
+            masks[team] = assign(board, team, c, masks[team])
+    return picks
+
+
+def run(setup, policy, n_sims, rng, games=MAX_GAMES):
+    """The first `games` games of a series n_sims times; sides as SIDE_RULE says. Fearless: a champion picked in an
+    earlier simulated game is unavailable to both teams. Game g's numbers do not depend on how many games follow."""
+    board = Board(setup)
+    burned = np.zeros((n_sims, board.n), bool)
+    picked, burned_share = np.zeros((games, 2, board.n)), np.zeros((games, board.n))
+    for g in range(games):
+        burned_share[g] = burned.mean(0)
+        picks = play_game(board, policy, g, burned, rng)
+        picked[g] = [p.mean(0) for p in picks]
+        burned |= picks[0] | picks[1]
+    return SeriesForecast(setup.series_id, setup.teams, picked, burned_share)
+
+
+def simulate(history, series, model, n_sims, temperature, rng, games=MAX_GAMES):
+    """Forecast a series before its game 1 with the model drafting for both teams. history: everything known before
+    game 1 (as build_rows has it there); the teams and their 5 players come from game 1's rosters and play every
+    simulated game; game 1 is drafted on the real game 1 sides, then the sides alternate (the real side choice is not
+    known before the series). Each action samples an available champion with probability softmax(score /
+    temperature) over the forecast's shortlist; picks go to players by the app's live rule (ff/roles.py)."""
+    return run(prepare(history, series), ModelPolicy(model, temperature), n_sims, rng, games)
+
+
+def series_rng(series_id, seed=SEED):
+    """A random generator per series, the same whichever process runs it."""
+    return np.random.default_rng([seed, zlib.crc32(series_id.encode())])
+
+
+def _load_model(model_string):
+    _worker["model"] = lgb.Booster(model_str=model_string) if model_string else None
+
+
+def _run_job(job):
+    setup, games, n_sims, temperature = job
+    policy = usual_policy if temperature is None else ModelPolicy(_worker["model"], temperature)
+    return run(setup, policy, n_sims, series_rng(setup.series_id), games)
+
+
+def simulate_many(jobs, model_string, n_sims, temperature, workers=None):
+    """run() for each (setup, games) job in worker processes, in job order. temperature None: the usual_plus_meta
+    policy (no model needed)."""
+    context = multiprocessing.get_context("spawn")
+    with context.Pool(workers or os.cpu_count(), _load_model, (model_string,)) as pool:
+        return pool.map(_run_job, [(setup, games, n_sims, temperature) for setup, games in jobs], chunksize=1)
+
```

### Edited ff/series.py +2 -2

#### ff/series.py

```diff
--- a/ff/series.py
+++ b/ff/series.py
@@ -69,8 +69,8 @@
     sides = draft_sides(first, draft_sequence(first, history.index))
     teams = tuple(sorted(first.teams(), key=lambda tm: sides[tm] != "blue"))
     player_roles, champion_roles = history.roles()
-    players = tuple([(r["player_id"], player_roles.get(r["player_id"], NO_ROLE), history.player(r["player_id"], first.t))
-                     for r in first.roster if r["team_id"] == tm] for tm in teams)
+    players = tuple([(p, player_roles.get(p, NO_ROLE), history.player(p, first.t))
+                     for p in (r["player_id"] for r in first.roster if r["team_id"] == tm)] for tm in teams)
     meta = {**history.meta(first.patch), "recent": history.recent_presence(first.t)}
     return Setup(first.series_id, teams, players, tuple(history.team(tm, first.t) for tm in teams), meta,
                  history.similarity(), champion_roles)
```

### Read ff/features.py

### Read ff/roles.py

### Read ff/metrics.py

### Read ff/train.py

### Read ff/backtest.py

### Searched .

```text
scripts/ci.sh [1—8]
scripts/qodana.sh [1—7]
scripts/stamp.sh [1—8]
```

### Read Makefile

### Searched (?i)series forecast|Task 12|temperature|simulat

```text
README.md [77—85]
```

### Read SPEC.md

### Searched ^#+

```text
docs/junie-logs/README.md [1—3]
docs/junie-tasks.md [1—7]
docs/junie-tasks.md [15—19]
docs/junie-tasks.md [29—33]
docs/junie-tasks.md [38—42]
docs/junie-tasks.md [50—54]
docs/junie-tasks.md [67—71]
docs/junie-tasks.md [75—79]
docs/junie-tasks.md [100—104]
docs/junie-tasks.md [113—121]
docs/junie-tasks.md [131—135]
docs/junie-tasks.md [152—156]
docs/qodana.md [1—3]
```

### Edited ff/train.py +2

#### ff/train.py

```diff
--- a/ff/train.py
+++ b/ff/train.py
@@ -22,6 +22,7 @@
           "bagging_fraction": 0.8, "bagging_freq": 1, "feature_fraction": 0.8, "verbose": -1,
           "num_threads": 8, "seed": 0, "deterministic": True}
 MODEL_PATH = BUILD / "model.txt"
+VALIDATION_MODEL_PATH = BUILD / "validation_model.txt"
 SETTINGS_PATH = BUILD / "settings.json"
 
 

@@ -97,6 +98,7 @@
     model = validation_model(rows_in(rows, "train"), settings)
     settings["ban_selection"] = choose_ban_scorer(games, champs, model)
     MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
+    model.save_model(str(VALIDATION_MODEL_PATH))
     fit_final(rows, settings).save_model(str(MODEL_PATH))
     SETTINGS_PATH.write_text(json.dumps(settings, indent=2))
```

### Read ff/data.py

### Edited ff/series_backtest.py +269

#### ff/series_backtest.py

```diff
--- a/ff/series_backtest.py
+++ b/ff/series_backtest.py
@@ -1,0 +1,269 @@
+"""Series forecast backtest: before game 1 of each real series, simulate the series (ff/series.py) and score per game
+the K champions each team most likely picks against simple prep lists. The temperature is chosen on validation
+series with the train-window model; the final model forecasts the 2026 test series once. Writes build/series.json
+(merged into numbers.json by ff/backtest.py) and build/series_c9/{series_id}.json for Cloud9 Kia's test series."""
+import json
+import shutil
+import time
+from dataclasses import dataclass
+
+import lightgbm as lgb
+import numpy as np
+
+from ff.backtest import SERIES_PATH, verdict
+from ff.data import BUILD, CLOUD9, PICK, load_all, series_games, team_ids
+from ff.features import History, draft_sequence, is_forecastable
+from ff.metrics import RESAMPLES, SEED, interval, rank_counts, resample_rates
+from ff.roles import ROLES
+from ff.series import MAX_GAMES, SIDE_RULE, Board, Setup, prepare, simulate_many
+from ff.train import MODEL_PATH, TEST_START, VALIDATION_MODEL_PATH, VALIDATION_START
+
+C9_DIR = BUILD / "series_c9"
+N_SIMS = 500
+TEMPERATURES = (0.5, 0.75, 1.0, 1.5, 2.0)
+KS = (10, 15, 20)
+HEADLINE_K = 15
+MIN_GAMES = 2
+C9_TOP = 20
+CLIP = 1e-4
+FORECAST = "forecast"
+BASELINES = ("usual", "usual_meta", "simple_sim", "usual_burn")
+GAME_SLICES = {"g1": lambda g: g == 1, "g2": lambda g: g == 2, "g3+": lambda g: g >= 3, "all": lambda g: True}
+
+
+@dataclass
+class Case:
+    """A series to forecast: its Setup (history before game 1), each really played forecastable game's picks per
+    team ({number: [picks of teams[0], picks of teams[1]]}, champion indices), the team names, and which team index,
+    if any, is Cloud9 Kia."""
+    setup: Setup
+    played: dict
+    names: tuple
+    cloud9: int | None
+
+
+@dataclass
+class TeamGame:
+    """One team in one played game: its real picks and every method's score per champion (higher = on the list)."""
+    series_id: str
+    game: int
+    team: int
+    cloud9_opponent: bool
+    real: list
+    scores: dict
+
+
+def team_picks(seq, team_id):
+    return [a["champ"] for a in seq if a["type"] == PICK and a["team"] == team_id]
+
+
+def played_games(series, teams, index):
+    """{game number: picks per team} for the series' forecastable games 1-MAX_GAMES between game 1's teams."""
+    out = {}
+    for game in series:
+        seq = draft_sequence(game, index)
+        if game.number <= MAX_GAMES and tuple(sorted(teams)) == tuple(game.teams()) and is_forecastable(game, seq):
+            out[game.number] = [[index[c] for c in team_picks(seq, tm)] for tm in teams]
+    return out
+
+
+def full_lineups(game):
+    return all(sum(r["team_id"] == tm for r in game.roster) == ROLES for tm in game.teams()) and len(game.teams()) == 2
+
+
+def make_case(history, series, cloud9):
+    setup = prepare(history, series)
+    c9 = next((i for i, tm in enumerate(setup.teams) if tm in cloud9), None)
+    return Case(setup, played_games(series, setup.teams, history.index),
+                tuple(series[0].team_name(tm).strip() for tm in setup.teams), c9)
+
+
+def collect_cases(games, champs, start, end, keep):
+    """A Case for each series whose game 1 starts in [start, end), each from the history before its game 1; only
+    those keep(case) accepts."""
+    by_series, history, cases = series_games(games), History(champs), []
+    cloud9 = team_ids(games, CLOUD9)
+    for game in games:
+        if game.t >= end:
+            break
+        series = by_series[game.series_id]
+        if game.t >= start and game is series[0] and game.number == 1 and full_lineups(game):
+            case = make_case(history, series, cloud9)
+            if keep(case):
+                cases.append(case)
+        history.update(game)
+    return cases
+
+
+def enough_games(case):
+    return len(case.played) >= MIN_GAMES
+
+
+def test_case(case):
+    return enough_games(case) or (case.cloud9 is not None and case.played)
+
+
+def forecasts(cases, model, temperature):
+    """One SeriesForecast per case, simulated up to its last played game. model None: the simple_sim policy."""
+    jobs = [(c.setup, max(c.played)) for c in cases]
+    return simulate_many(jobs, model and model.model_to_string(), N_SIMS, temperature)
+
+
+def log_loss(shares, real):
+    """Mean binary log-loss of "was champion c picked" over every champion, shares clipped to [CLIP, 1 - CLIP]."""
+    y = np.zeros(len(shares))
+    y[real] = 1
+    p = np.clip(shares, CLIP, 1 - CLIP)
+    return float(-np.mean(y * np.log(p) + (1 - y) * np.log(1 - p)))
+
+
+def choose_temperature(cases, model):
+    """The temperature with the lowest mean log-loss over the cases' played team-games (ties: the earlier one)."""
+    losses = {}
+    for t in TEMPERATURES:
+        out = forecasts(cases, model, t)
+        losses[t] = float(np.mean([log_loss(f.picked[g - 1, i], picks[i])
+                                   for c, f in zip(cases, out) for g, picks in c.played.items() for i in (0, 1)]))
+    chosen = min(TEMPERATURES, key=lambda t: losses[t])
+    return {"chosen": chosen, "log_loss": {str(t): round(v, 5) for t, v in losses.items()}, "series": len(cases),
+            "team_games": 2 * sum(len(c.played) for c in cases)}
+
+
+def usual_scores(setup, team):
+    """The team's five players' recency-weighted play counts (own_rw), summed per champion."""
+    return sum(p[2].recent for p in setup.players[team])
+
+
+def usual_meta_scores(setup, team):
+    """The usual_plus_meta pick ranking at game 1: all five players open on both sides."""
+    board = Board(setup)
+    return board.usual(team, "p", *(board.full[team], board.full[1 - team]))
+
+
+def team_games(cases, model_out, simple_out):
+    out = []
+    for case, f, s in zip(cases, model_out, simple_out):
+        for i in (0, 1):
+            usual, meta = usual_scores(case.setup, i), usual_meta_scores(case.setup, i)
+            for g, picks in sorted(case.played.items()):
+                scores = {FORECAST: f.picked[g - 1, i], "usual": usual, "usual_meta": meta,
+                          "simple_sim": s.picked[g - 1, i], "usual_burn": usual * (1 - s.burned[g - 1])}
+                out.append(TeamGame(case.setup.series_id, g, i, case.cloud9 == 1 - i, picks[i], scores))
+    return out
+
+
+def list_hits(scores, real, k):
+    """Share of the real picks among the k highest scores; champions tied at the cut share the remaining places
+    (a random tie-break's expected value)."""
+    if not real:
+        return 0.0
+    cut = np.sort(scores)[::-1][k - 1]
+    above, tied = scores > cut, scores == cut
+    chance = np.where(above, 1.0, np.where(tied, (k - above.sum()) / tied.sum(), 0.0))
+    return float(chance[real].mean())
+
+
+def mean_rank(scores, real):
+    """Mean 1-based rank of the real picks (ties count half)."""
+    ranks = [g + 1 + e / 2 for g, e in (rank_counts(scores, c, np.ones(len(scores), bool)) for c in real)]
+    return float(np.mean(ranks)) if ranks else None
+
+
+def k_entry(items, k):
+    """Hit rates of the forecast and every baseline at k, the best baseline after the fact, and 95% intervals over
+    whole series for the forecast, the best baseline and their difference."""
+    hits = {m: [list_hits(t.scores[m], t.real, k) for t in items] for m in (FORECAST, *BASELINES)}
+    rates = {m: round(100 * float(np.mean(v)), 1) for m, v in hits.items()}
+    best = max(BASELINES, key=lambda m: rates[m])
+    diff = np.subtract(hits[FORECAST], hits[best])
+    samples = resample_rates([t.series_id for t in items], [hits[FORECAST], hits[best], diff])
+    spans = dict(zip((FORECAST, "best_baseline", "difference"), map(interval, samples)))
+    return {FORECAST: rates[FORECAST], "baselines": {m: rates[m] for m in BASELINES},
+            "best_baseline": {"name": best, "rate": rates[best]},
+            "difference": round(rates[FORECAST] - rates[best], 1), "ci95": spans, "verdict": verdict(spans["difference"])}
+
+
+def slice_entry(items):
+    if not items:
+        return {"n": 0, "series": 0}
+    entry = {"n": len(items), "series": len({t.series_id for t in items})}
+    entry.update({f"k{k}": k_entry(items, k) for k in KS})
+    entry["log_loss"] = {m: round(float(np.mean([log_loss(t.scores[m], t.real) for t in items])), 5)
+                         for m in (FORECAST, "simple_sim")}
+    entry["mean_rank"] = {m: round(float(np.mean([mean_rank(t.scores[m], t.real) for t in items if t.real])), 2)
+                          for m in (FORECAST, "simple_sim")}
+    return entry
+
+
+def report(items):
+    """Per game slice, for every team and for Cloud9 Kia's opponents only."""
+    return {"all_teams": {name: slice_entry([t for t in items if keep(t.game)]) for name, keep in GAME_SLICES.items()},
+            "cloud9_opponents": {name: slice_entry([t for t in items if keep(t.game) and t.cloud9_opponent])
+                                 for name, keep in GAME_SLICES.items()}}
+
+
+def top_doc(shares, burned, champs):
+    order = np.argsort(-shares, kind="stable")[:C9_TOP]
+    return [{"champion": champs[c], "share": round(float(shares[c]), 4), "burned_before": round(float(burned[c]), 4)}
+            for c in order]
+
+
+def c9_doc(case, f, champs, temperature):
+    """Per simulated game and team: the top C9_TOP champions by share with their burned-before shares, and the real
+    picks when the game was played."""
+    games = []
+    for g in range(1, len(f.picked) + 1):
+        played = case.played.get(g)
+        teams = [{"id": tm, "name": name, "top": top_doc(f.picked[g - 1, i], f.burned[g - 1], champs),
+                  "real_picks": [champs[c] for c in played[i]] if played else None}
+                 for i, (tm, name) in enumerate(zip(case.setup.teams, case.names))]
+        games.append({"number": g, "played": played is not None, "teams": teams})
+    return {"series_id": case.setup.series_id, "sims": N_SIMS, "temperature": temperature, "sides": SIDE_RULE,
+            "games": games}
+
+
+def write_c9(cases, out, champs, temperature):
+    for old in C9_DIR.glob("*.json"):
+        old.unlink()
+    C9_DIR.mkdir(parents=True, exist_ok=True)
+    for case, f in zip(cases, out):
+        if case.cloud9 is not None:
+            path = C9_DIR / f"{case.setup.series_id}.json"
+            path.write_text(json.dumps(c9_doc(case, f, champs, temperature), separators=(",", ":")))
+
+
+def series_numbers(games, champs, validation_model, model):
+    started = time.monotonic()
+    validation = collect_cases(games, champs, VALIDATION_START, TEST_START, enough_games)
+    selection = choose_temperature(validation, validation_model)
+    tuned = time.monotonic()
+    cases = collect_cases(games, champs, TEST_START, np.inf, test_case)
+    model_out = forecasts(cases, model, selection["chosen"])
+    simple_out = forecasts(cases, None, None)
+    write_c9(cases, model_out, champs, selection["chosen"])
+    scored = [(c, f, s) for c, f, s in zip(cases, model_out, simple_out) if enough_games(c)]
+    items = team_games(*map(list, zip(*scored))) if scored else []
+    return {"temperature": selection, "sims": N_SIMS, "k": list(KS), "headline_k": HEADLINE_K,
+            "sides": SIDE_RULE, "test": report(items),
+            "hit": "share of the team's real picks in game g that are on its top-K list made before game 1",
+            "baselines": {"usual": "the five players' recency-weighted pools summed, ignoring burns",
+                          "usual_meta": "usual_plus_meta at game 1, ignoring burns",
+                          "simple_sim": "the simulator with usual_plus_meta drafting (proportional), so with burns",
+                          "usual_burn": "usual times (1 - burned-before-g share from simple_sim)"},
+            "best_baseline": "the best baseline per slice and K, chosen after the fact",
+            "intervals": f"95% bootstrap percentile intervals, {RESAMPLES} resamples of whole series, seed {SEED}",
+            "run_seconds": {"validation": round(tuned - started), "test": round(time.monotonic() - tuned)}}
+
+
+def main():
+    games, champs = load_all()
+    doc = series_numbers(games, champs, lgb.Booster(model_file=str(VALIDATION_MODEL_PATH)),
+                         lgb.Booster(model_file=str(MODEL_PATH)))
+    tmp = SERIES_PATH.with_suffix(".tmp")
+    tmp.write_text(json.dumps(doc, indent=2) + "\n")
+    shutil.move(tmp, SERIES_PATH)
+
+
+if __name__ == "__main__":
+    main()
+
```

### Edited ff/series_backtest.py +6 -8

#### ff/series_backtest.py

```diff
--- a/ff/series_backtest.py
+++ b/ff/series_backtest.py
@@ -3,7 +3,6 @@
 series with the train-window model; the final model forecasts the 2026 test series once. Writes build/series.json
 (merged into numbers.json by ff/backtest.py) and build/series_c9/{series_id}.json for Cloud9 Kia's test series."""
 import json
-import shutil
 import time
 from dataclasses import dataclass
 

@@ -99,8 +98,9 @@
     return len(case.played) >= MIN_GAMES
 
 
-def test_case(case):
-    return enough_games(case) or (case.cloud9 is not None and case.played)
+def reported_or_cloud9(case):
+    """Scored when it has MIN_GAMES played games; exported for Cloud9 Kia with any played game."""
+    return enough_games(case) or (case.cloud9 is not None and bool(case.played))
 
 
 def forecasts(cases, model, temperature):

@@ -137,7 +137,7 @@
 def usual_meta_scores(setup, team):
     """The usual_plus_meta pick ranking at game 1: all five players open on both sides."""
     board = Board(setup)
-    return board.usual(team, "p", *(board.full[team], board.full[1 - team]))
+    return board.usual(team, "p", board.full[team], board.full[1 - team])
 
 
 def team_games(cases, model_out, simple_out):

@@ -237,7 +237,7 @@
     validation = collect_cases(games, champs, VALIDATION_START, TEST_START, enough_games)
     selection = choose_temperature(validation, validation_model)
     tuned = time.monotonic()
-    cases = collect_cases(games, champs, TEST_START, np.inf, test_case)
+    cases = collect_cases(games, champs, TEST_START, np.inf, reported_or_cloud9)
     model_out = forecasts(cases, model, selection["chosen"])
     simple_out = forecasts(cases, None, None)
     write_c9(cases, model_out, champs, selection["chosen"])

@@ -259,9 +259,7 @@
     games, champs = load_all()
     doc = series_numbers(games, champs, lgb.Booster(model_file=str(VALIDATION_MODEL_PATH)),
                          lgb.Booster(model_file=str(MODEL_PATH)))
-    tmp = SERIES_PATH.with_suffix(".tmp")
-    tmp.write_text(json.dumps(doc, indent=2) + "\n")
-    shutil.move(tmp, SERIES_PATH)
+    SERIES_PATH.write_text(json.dumps(doc, indent=2) + "\n")
 
 
 if __name__ == "__main__":
```

### Edited ff/series_backtest.py +4 -3

#### ff/series_backtest.py

```diff
--- a/ff/series_backtest.py
+++ b/ff/series_backtest.py
@@ -140,9 +140,10 @@
     return board.usual(team, "p", board.full[team], board.full[1 - team])
 
 
-def team_games(cases, model_out, simple_out):
+def team_games(scored):
+    """scored: [(case, its model SeriesForecast, its simple_sim SeriesForecast)]."""
     out = []
-    for case, f, s in zip(cases, model_out, simple_out):
+    for case, f, s in scored:
         for i in (0, 1):
             usual, meta = usual_scores(case.setup, i), usual_meta_scores(case.setup, i)
             for g, picks in sorted(case.played.items()):

@@ -242,7 +243,7 @@
     simple_out = forecasts(cases, None, None)
     write_c9(cases, model_out, champs, selection["chosen"])
     scored = [(c, f, s) for c, f, s in zip(cases, model_out, simple_out) if enough_games(c)]
-    items = team_games(*map(list, zip(*scored))) if scored else []
+    items = team_games(scored)
     return {"temperature": selection, "sims": N_SIMS, "k": list(KS), "headline_k": HEADLINE_K,
             "sides": SIDE_RULE, "test": report(items),
             "hit": "share of the team's real picks in game g that are on its top-K list made before game 1",
```

### Edited ff/backtest.py +3

#### ff/backtest.py

```diff
--- a/ff/backtest.py
+++ b/ff/backtest.py
@@ -17,6 +17,7 @@
 from ff.train import MODEL_PATH, SETTINGS_PATH, TRAIN_START, model_counts, split_of
 
 NUMBERS_PATH = BUILD / "numbers.json"
+SERIES_PATH = BUILD / "series.json"
 ROOT_NUMBERS = ROOT / "numbers.json"
 SPLITS = {"train": "2025-04-01 to 2025-07-31", "validation": "2025-08-01 to 2025-12-31", "test": "2026-01-01 onwards"}
 INTERVAL_SLICES = ("all", "all_g3+")

@@ -234,6 +235,8 @@
     settings = json.loads(SETTINGS_PATH.read_text())
     rows, turns, staples, live = forecast_rows(games, champs, model, settings["ban_selection"]["chosen"])
     result = numbers(games, rows, turns, staples, live, model, settings)
+    if SERIES_PATH.exists():
+        result["series"] = json.loads(SERIES_PATH.read_text())
     NUMBERS_PATH.write_text(json.dumps(result, indent=2) + "\n")
     shutil.copyfile(NUMBERS_PATH, ROOT_NUMBERS)
```

### Edited Makefile +7 -3

#### Makefile

```diff
--- a/Makefile
+++ b/Makefile
@@ -4,12 +4,13 @@
 
 PIPELINE = ff/__init__.py ff/data.py ff/features.py ff/metrics.py ff/roles.py
 
-.PHONY: all data train backtest export test
+.PHONY: all data train series backtest export test
 
-all: data train backtest export
+all: data train series backtest export
 
 data: build/drafts.jsonl
 train: build/model.txt
+series: build/series.json
 backtest: build/numbers.json
 export: web/data/model.json
 

@@ -20,7 +21,10 @@
 build/model.txt: build/drafts.jsonl $(PIPELINE) ff/train.py
 	$(PYTHON) -m ff.train
 
-build/numbers.json: build/model.txt $(PIPELINE) ff/train.py ff/bans.py ff/backtest.py
+build/series.json: build/model.txt $(PIPELINE) ff/train.py ff/backtest.py ff/series.py ff/series_backtest.py
+	$(PYTHON) -m ff.series_backtest
+
+build/numbers.json: build/model.txt build/series.json $(PIPELINE) ff/train.py ff/bans.py ff/backtest.py
 	$(PYTHON) -m ff.backtest
 
 web/data/model.json: build/model.txt numbers.json $(PIPELINE) ff/train.py ff/bans.py ff/export.py
```

### Read tests/fixtures/mini_league.json

### Edited tests/test_series.py +203

#### tests/test_series.py

```diff
--- a/tests/test_series.py
+++ b/tests/test_series.py
@@ -1,0 +1,203 @@
+import dataclasses
+from types import SimpleNamespace
+
+import numpy as np
+import pytest
+
+from ff.data import PICK
+from ff.features import History
+from ff.series import (MAX_GAMES, ORDER, Board, ModelPolicy, play_game, prepare, run, series_rng, simulate,
+                       simulate_many, usual_policy)
+from ff.series_backtest import (BASELINES, FORECAST, GAME_SLICES, KS, TeamGame, collect_cases, list_hits, log_loss,
+                                mean_rank, report, team_games, usual_scores)
+
+EXTRA = [f"Zz{i:02d}" for i in range(40)]
+
+
+@pytest.fixture
+def champs(mini_champs):
+    """The fixture's 30 champions are too few for five Fearless games; 40 never-played ones fill the pool."""
+    return mini_champs + EXTRA
+
+
+def history_before(games, champs, t):
+    history = History(champs)
+    for g in games:
+        if g.t < t:
+            history.update(g)
+    return history
+
+
+def s5(games):
+    return [g for g in games if g.series_id == "s5"]
+
+
+@pytest.fixture
+def s5_setup(late_series_games, champs):
+    series = s5(late_series_games)
+    return prepare(history_before(late_series_games, champs, series[0].t), series)
+
+
+def test_setup_takes_game_one_teams_side_and_players(s5_setup):
+    assert s5_setup.teams == ("T1", "T2")
+    assert [[p[0] for p in team] for team in s5_setup.players] == [["a1", "a2", "a3", "a4", "a5"],
+                                                                   ["b1", "b2", "b3", "b4", "b5"]]
+
+
+def test_order_is_the_real_draft_order():
+    assert len(ORDER) == 20
+    assert sum(1 for kind, side in ORDER if kind == "p" and side == 0) == 5
+    assert sum(1 for kind, side in ORDER if kind == "p" and side == 1) == 5
+    assert [kind for kind, _ in ORDER].count("b") == 10
+
+
+@pytest.mark.parametrize("seed", range(4))
+def test_no_champion_is_picked_twice_across_simulated_games(s5_setup, tiny_model, seed):
+    out = run(s5_setup, ModelPolicy(tiny_model, 1.0), 1, np.random.default_rng(seed))
+    times = out.picked.sum((0, 1))
+    assert set(np.unique(times)) <= {0.0, 1.0}
+    assert times.sum() == 10 * MAX_GAMES
+    for g in range(1, MAX_GAMES):
+        assert np.array_equal(out.burned[g], out.picked[:g].sum((0, 1)))
+    assert not out.burned[0].any()
+
+
+def test_a_game_never_uses_a_burned_champion(s5_setup, tiny_model):
+    board = Board(s5_setup)
+    burned = np.zeros((30, board.n), bool)
+    burned[:, :10] = True
+    burned[::2, 10:15] = True
+    for policy in (ModelPolicy(tiny_model, 0.75), usual_policy):
+        blue, red = play_game(board, policy, 2, burned, np.random.default_rng(1))
+        assert not (blue & burned).any() and not (red & burned).any() and not (blue & red).any()
+        assert (blue.sum(1) == 5).all() and (red.sum(1) == 5).all()
+
+
+def test_shares_sum_to_five_per_team_game(s5_setup, tiny_model):
+    for policy in (ModelPolicy(tiny_model, 1.5), usual_policy):
+        out = run(s5_setup, policy, 40, np.random.default_rng(3), games=3)
+        assert out.picked.shape == (3, 2, len(s5_setup.sim)) and out.burned.shape == (3, len(s5_setup.sim))
+        assert np.allclose(out.picked.sum(-1), 5)
+        assert (out.picked <= 1).all() and (out.burned <= 1).all()
+
+
+def test_simulation_is_deterministic_with_a_fixed_seed(late_series_games, champs, tiny_model):
+    series = s5(late_series_games)
+    history = history_before(late_series_games, champs, series[0].t)
+    first = simulate(history, series, tiny_model, 30, 1.0, np.random.default_rng(7), games=2)
+    again = simulate(history, series, tiny_model, 30, 1.0, np.random.default_rng(7), games=2)
+    other = simulate(history, series, tiny_model, 30, 1.0, np.random.default_rng(8), games=2)
+    assert np.array_equal(first.picked, again.picked) and np.array_equal(first.burned, again.burned)
+    assert not np.array_equal(first.picked, other.picked)
+    assert series_rng("s5").random() == series_rng("s5").random()
+
+
+def test_worker_processes_match_a_run_in_process(s5_setup, tiny_model):
+    model_string = tiny_model.model_to_string()
+    pooled = simulate_many([(s5_setup, 2), (s5_setup, 1)], model_string, 20, 1.0, workers=2)
+    local = run(s5_setup, ModelPolicy(tiny_model, 1.0), 20, series_rng("s5"), 2)
+    assert np.array_equal(pooled[0].picked, local.picked) and len(pooled[1].picked) == 1
+    simple, = simulate_many([(s5_setup, 2)], None, 20, None, workers=1)
+    assert np.array_equal(simple.picked, run(s5_setup, usual_policy, 20, series_rng("s5"), 2).picked)
+
+
+def rotated(game, champs, shift=7):
+    """The game with every champion swapped for another one: the same rosters and order, other drafts."""
+    swap = {c: champs[(i + shift) % len(champs)] for i, c in enumerate(champs)}
+    roster = [{**r, "character_name": swap[r["character_name"]]} for r in game.roster]
+    actions = [{**a, "champ": swap[a["champ"]]} for a in game.actions]
+    return dataclasses.replace(game, roster=roster, actions=actions)
+
+
+def test_nothing_from_the_series_reaches_its_forecast(late_series_games, mini_champs, champs, tiny_model):
+    changed = [rotated(g, mini_champs) if g.series_id == "s5" else g for g in late_series_games]
+    start = s5(late_series_games)[0].t
+    case, = collect_cases(late_series_games, champs, start, np.inf, lambda c: True)
+    other, = collect_cases(changed, champs, start, np.inf, lambda c: True)
+    assert case.setup.series_id == "s5" and sorted(case.played) == [1, 2, 3]
+    assert case.played != other.played and case.cloud9 == 0 and case.names == ("Cloud9 Kia", "Team B")
+    expected = history_before(late_series_games, champs, start)
+    for setup in (case.setup, other.setup):
+        for team in setup.players:
+            for player_id, _, state in team:
+                assert np.array_equal(state.counts, expected.pool_counts(player_id))
+        assert np.array_equal(setup.sim, expected.similarity())
+    a = run(case.setup, ModelPolicy(tiny_model, 1.0), 25, np.random.default_rng(0), 3)
+    b = run(other.setup, ModelPolicy(tiny_model, 1.0), 25, np.random.default_rng(0), 3)
+    assert np.array_equal(a.picked, b.picked)
+
+
+def test_played_games_hold_each_teams_real_picks(late_series_games, champs):
+    case, = collect_cases(late_series_games, champs, s5(late_series_games)[0].t, np.inf, lambda c: True)
+    index = {c: i for i, c in enumerate(champs)}
+    first = s5(late_series_games)[0]
+    for i, tm in enumerate(case.setup.teams):
+        real = [a["champ"] for a in first.actions if a["type"] == PICK and a["team"] == tm]
+        assert case.played[1][i] == [index[c] for c in real]
+
+
+def test_list_hits_counts_real_picks_in_the_top_k_with_ties():
+    scores = np.array([5.0, 4.0, 3.0, 3.0, 3.0, 0.0])
+    assert list_hits(scores, [0, 1], 2) == 1.0
+    assert list_hits(scores, [0, 5], 2) == 0.5
+    assert list_hits(scores, [2], 3) == pytest.approx(1 / 3)
+    assert list_hits(scores, [0, 2, 5], 4) == pytest.approx((1 + 2 / 3) / 3)
+    assert list_hits(scores, [], 2) == 0.0
+
+
+def test_mean_rank_and_log_loss():
+    scores = np.array([0.9, 0.5, 0.5, 0.0])
+    assert mean_rank(scores, [0]) == 1.0 and mean_rank(scores, [1]) == 2.5 and mean_rank(scores, [0, 3]) == 2.5
+    assert log_loss(np.array([1.0, 0.0]), [0]) < 1e-3 < log_loss(np.array([0.5, 0.5]), [0])
+
+
+def test_baselines_score_from_the_pre_series_pools(late_series_games, champs, tiny_model):
+    case, = collect_cases(late_series_games, champs, s5(late_series_games)[0].t, np.inf, lambda c: True)
+    f = run(case.setup, ModelPolicy(tiny_model, 1.0), 20, np.random.default_rng(0), 3)
+    s = run(case.setup, usual_policy, 20, np.random.default_rng(0), 3)
+    items = team_games([(case, f, s)])
+    assert [(t.game, t.team) for t in items] == [(1, 0), (2, 0), (3, 0), (1, 1), (2, 1), (3, 1)]
+    assert [t.cloud9_opponent for t in items] == [False] * 3 + [True] * 3
+    third = items[2]
+    usual = usual_scores(case.setup, 0)
+    assert np.array_equal(usual, sum(p[2].recent for p in case.setup.players[0]))
+    assert np.allclose(third.scores["usual_burn"], usual * (1 - s.burned[2]))
+    assert np.array_equal(third.scores[FORECAST], f.picked[2, 0]) and np.array_equal(third.scores["simple_sim"],
+                                                                                       s.picked[2, 0])
+    assert np.array_equal(items[0].scores["usual_meta"], items[2].scores["usual_meta"])
+    assert set(third.scores) == {FORECAST, *BASELINES}
+
+
+def team_game(series_id, game, forecast_hit, usual_hit, opponent=False):
+    """A team-game with one real pick (champion 0); each method ranks it first (hit) or last."""
+    def scores(hit):
+        return np.array([2.0, *[1.0] * 29]) if hit else np.array([0.0, *[1.0] * 29])
+    by_method = {m: scores(usual_hit) for m in BASELINES}
+    return TeamGame(series_id, game, 0, opponent, [0], {FORECAST: scores(forecast_hit), **by_method})
+
+
+def test_report_compares_with_the_best_baseline_per_slice_with_series_intervals():
+    items = ([team_game(f"s{i}", g, True, False, opponent=i < 3) for i in range(6) for g in (1, 2, 3)]
+             + [team_game("s9", 1, False, True)])
+    out = report(items)
+    assert set(out) == {"all_teams", "cloud9_opponents"} and set(out["all_teams"]) == set(GAME_SLICES)
+    g3 = out["all_teams"]["g3+"]
+    assert g3["n"] == 6 and g3["series"] == 6 and set(g3) >= {f"k{k}" for k in KS}
+    k15 = g3["k15"]
+    assert k15[FORECAST] == 100.0 and k15["best_baseline"]["rate"] == pytest.approx(100 * 14 / 29, abs=0.1)
+    assert k15["verdict"] == "wins" and set(k15["ci95"]) == {FORECAST, "best_baseline", "difference"}
+    assert out["all_teams"]["g1"]["n"] == 7 and out["cloud9_opponents"]["all"]["n"] == 9
+    assert out["all_teams"]["g1"]["mean_rank"][FORECAST] > 1.0
+    assert report([])["all_teams"]["all"] == {"n": 0, "series": 0}
+
+
+def test_usual_policy_spreads_over_available_champions(s5_setup):
+    board = Board(s5_setup)
+    available = np.ones((2, board.n), bool)
+    available[1, :] = False
+    available[1, 3] = True
+    turn = SimpleNamespace(team=0, kind="p", k=6, game=1, n_burned=np.zeros(2))
+    groups = [(board.full[0], board.full[1])]
+    probs = usual_policy(board, turn, groups, np.zeros(2, int), available)
+    assert np.allclose(probs.sum(1), 1) and probs[1, 3] == 1.0
+
```

### Edited tests/test_series.py +4 -3

#### tests/test_series.py

```diff
--- a/tests/test_series.py
+++ b/tests/test_series.py
@@ -169,9 +169,9 @@
 
 
 def team_game(series_id, game, forecast_hit, usual_hit, opponent=False):
-    """A team-game with one real pick (champion 0); each method ranks it first (hit) or last."""
+    """A team-game with one real pick (champion 0) among 30; each method ranks it first (hit) or ties all 30."""
     def scores(hit):
-        return np.array([2.0, *[1.0] * 29]) if hit else np.array([0.0, *[1.0] * 29])
+        return np.array([2.0, *[1.0] * 29]) if hit else np.ones(30)
     by_method = {m: scores(usual_hit) for m in BASELINES}
     return TeamGame(series_id, game, 0, opponent, [0], {FORECAST: scores(forecast_hit), **by_method})
 

@@ -184,7 +184,8 @@
     g3 = out["all_teams"]["g3+"]
     assert g3["n"] == 6 and g3["series"] == 6 and set(g3) >= {f"k{k}" for k in KS}
     k15 = g3["k15"]
-    assert k15[FORECAST] == 100.0 and k15["best_baseline"]["rate"] == pytest.approx(100 * 14 / 29, abs=0.1)
+    assert k15[FORECAST] == 100.0 and k15["best_baseline"]["rate"] == 50.0 and g3["k10"]["baselines"]["usual"] == 33.3
+    assert k15["difference"] == 50.0 and k15["ci95"]["difference"] == [50.0, 50.0]
     assert k15["verdict"] == "wins" and set(k15["ci95"]) == {FORECAST, "best_baseline", "difference"}
     assert out["all_teams"]["g1"]["n"] == 7 and out["cloud9_opponents"]["all"]["n"] == 9
     assert out["all_teams"]["g1"]["mean_rank"][FORECAST] > 1.0
```

### Ran drun --help 2>&1 | head -40

```text
usage: drun [-h] [--with-deps] [--setup SETUP] [--fly-setup [redacted]]
            [--no-fetch] [--snapshot SNAPSHOT] [--guest GUEST] [--keep]
            [--timeout TIMEOUT] [--ttl TTL]
            ...

positional arguments:
  cmd

options:
  -h, --help            show this help message and exit
  --with-deps           also upload node_modules/.venv/dist/build (default:
                        skip, reinstall in --setup)
  --setup SETUP         shell run before CMD, e.g. "sudo apt-get install -y
                        ffmpeg" or "npm ci"
  --fly-setup [redacted]
                        shell that makes a bare Fly machine stand in for a
                        custom --snapshot (installs what the snapshot has):
                        with it drun overflows to Fly for that snapshot too,
                        on a daytona-large guest, running this before --setup
  --no-fetch            do not copy changed files back
  --snapshot SNAPSHOT   Daytona snapshot (default daytona-large: 4 vCPU / 8
                        GiB; env DRUN_SNAPSHOT); daytona-small is 1 vCPU / 1
                        GiB
  --guest GUEST         Fly guest for this run, e.g. p1-6g (1 performance vCPU
                        / 6 GB; env DRUN_GUEST): a fresh machine, not the pool
  --keep                keep the sandbox for debugging: Daytona stops it after
                        30 min idle and archives it --ttl later; Fly destroys
                        it after --ttl
  --timeout TIMEOUT     minutes before the run is stopped (env DRUN_TIMEOUT);
                        default 60 for checks (tests, type check, lint,
                        build), 240 for other commands, and never under the
                        command's own `timeout N` + 10 min
  --ttl TTL             minutes a --keep sandbox lives before archive
                        (Daytona) / destroy (Fly); default 60
```

```text
The report test fix now ties all 30 champions, with missed picks at 50% at K=15 and 33.3% at K=10. The next step is running the tests remotely, and the agent displayed the `drun` help text to check its options.
```

### Ran drun --no-fetch --setup "python3 -m venv /tmp/v && /tmp/v/bin/pip install -q -r requirements.txt pytest" -- /tmp/v/bin/python -m pytest -q -x tests/test_series.py 2>&1 | tail -40

```text
drun: Fly machine 8d3dd0be273948 (ams, daytona-large, pool) up in 1 s, uploading 4.6 MB

[notice] A new release of pip is available: 26.2.2 -> 26.3
[notice] To update, run: /tmp/v/bin/python3 -m pip install --upgrade pip
.................                                                        [100%]
17 passed in 4.10s
drun: exit 0
```

```text
All 17 tests in tests/test_series.py passed in the remote run.
```

### Ran drun --guest performance-8x --timeout 180 -- sh scripts/ci.sh > <workdir>/ci.log 2>&1; echo exit $?; tail -30 <workdir>/ci.log

```text
exit 2
usage: drun [-h] [--with-deps] [--setup SETUP] [--fly-setup [redacted]]
            [--no-fetch] [--snapshot SNAPSHOT] [--guest GUEST] [--keep]
            [--timeout TIMEOUT] [--ttl TTL]
            ...
drun: error: --guest performance-8x: use p<cpus>-<GB>g or s<cpus>-<GB>g within Fly's bounds (performance 2-8 GB a vCPU), e.g. p1-6g
```

```text
The `drun` command failed with exit code 2 because the `--guest performance-8x` value was invalid, and the tool suggested a format like `p1-6g` instead.
```

### Ran drun --guest p8-16g --timeout 180 -- sh scripts/ci.sh > <workdir>/ci.log 2>&1; echo exit $?; tail -30 <workdir>/ci.log

```text
exit 0
drun: setup from the lockfile: uv pip install -q -r requirements.txt
drun: Fly machine 8003d0b6439348 (ams, p8-16g) up in 8 s, uploading 4.6 MB

[notice] A new release of pip is available: 26.2.2 -> 26.3
[notice] To update, run: /tmp/v/bin/python3.14 -m pip install --upgrade pip
rm -f build/drafts.jsonl
/tmp/v/bin/python -m ff.data
/tmp/v/bin/python -m ff.train
/tmp/v/bin/python -m ff.series_backtest
/tmp/v/bin/python -m ff.backtest
/tmp/v/bin/python -m ff.export
........................................................................ [ 51%]
.....................................................................    [100%]
141 passed in 17.93s
drun: exit 0
drun: fetched 64 changed files (1.7 MB)
```

```text
The CI script ran successfully on a remote 8 vCPU / 16 GB machine, with all 141 tests passing and 64 changed files fetched back.
```

### Ran python3 - <<'EOF' import json d=json.load(open("build/series.json")) print(d["temperature"], d["run_seconds"]) for grp in ("all_teams","cloud9_opponents"):     for s,e in d["test"][grp].items():         if not e["n"]: print(grp,s,e); continue         k=e["k15"]         print(grp,s,e["n"],e["series"],k["forecast"],k["baselines"],k["best_baseline"],k["difference"],k["ci95"],k["verdict"],e["log_loss"],e["mean_rank"]) EOF ls build/series_c9 | wc -l; git status --short

```text
Traceback (most recent call last):
  File "<stdin>", line 2, in <module>
FileNotFoundError: [Errno 2] No such file or directory: 'build/series.json'
ls: cannot access 'build/series_c9': No such file or directory
0
A  .idea/.gitignore
A  .idea/devpost-cloud9.iml
A  .idea/inspectionProfiles/profiles_settings.xml
A  .idea/modules.xml
A  .idea/vcs.xml
 M Makefile
 M docs/junie-tasks.md
 M ff/backtest.py
 M ff/data.py
 M ff/export.py
 M ff/features.py
 M ff/train.py
 M numbers.json
 M scripts/ci.sh
 M tests/js_plan.mjs
 M tests/test_js_plan.py
 M web/404.html
 M web/built.html
 M web/css/app.css
 M web/index.html
 M web/js/app.js
 M web/js/data.js
 M web/js/hash.js
 M web/js/proof.js
 M web/js/replay.js
?? ff/forecast_export.py
?? ff/series.py
?? ff/series_backtest.py
?? shots/
?? tests/fixtures/series_c9_sample.json
?? tests/js_series.mjs
?? tests/test_forecast_export.py
?? tests/test_js_series.py
?? tests/test_series.py
?? tests/test_web_static.py
?? web/js/forecast.js
?? web/js/handoff.js
?? web/js/prep.js
?? web/js/series.js
```

```text
The script could not find the expected data files (`build/series.json` and `build/series_c9`), so it printed no results, while the git status listing showed many staged and untracked project files.
```

### Ran ls -la --time-style=full-iso numbers.json scripts/ci.sh web/js/series.js web/js/prep.js ff/forecast_export.py web/index.html docs/junie-tasks.md ff/series.py | awk '{print $7, $9}'; git diff --stat | tail -3; cat scripts/ci.sh

```text
17:40:45.924309838 docs/junie-tasks.md
17:46:00.111840449 ff/forecast_export.py
17:04:32.266367698 ff/series.py
17:58:26.000000000 numbers.json
17:51:26.543405285 scripts/ci.sh
17:49:14.857176265 web/index.html
17:47:08.439957741 web/js/prep.js
17:59:07.699212063 web/js/series.js
 web/js/proof.js       |  31 ++
 web/js/replay.js      |  40 ++-
 20 files changed, 1112 insertions(+), 39 deletions(-)
#!/bin/sh
# Full rebuild + tests on a clean machine: fetch the public GRID starter data, install pinned deps, run the pipeline.
set -e
GRID=${GRID:-/tmp/grid}
[ -d "$GRID/lol" ] || git clone -q --depth 1 https://github.com/cloud9esports/stl-hackathon-2026-grid-starter "$GRID"
[ -x /tmp/v/bin/python ] || { python3 -m venv /tmp/v && /tmp/v/bin/pip install -q -r requirements.txt; }
make PYTHON=/tmp/v/bin/python DATA_DIR="$GRID" ${1:-all}
/tmp/v/bin/python -m ff.forecast_export
/tmp/v/bin/python -m pytest -q
```

```text
The command succeeded, showing modification times for the requested files, a git diff of 20 changed files (1,112 insertions, 39 deletions), and the CI script's contents.
```

### Ran python3 - <<'EOF' import json d=json.load(open("numbers.json"))["series"] print(d["temperature"], d["run_seconds"], d["sims"]) for grp in ("all_teams","cloud9_opponents"):     for s,e in d["test"][grp].items():         if not e["n"]: print(grp,s,e); continue         k=e["k15"]         print(grp,s,"n",e["n"],"series",e["series"],"F",k["forecast"],k["baselines"],k["best_baseline"],"diff",k["difference"],k["ci95"],k["verdict"],e["log_loss"],e["mean_rank"]) EOF

```text
{'chosen': 1.0, 'log_loss': {'0.5': 0.11934, '0.75': 0.11649, '1.0': 0.11605, '1.5': 0.11778, '2.0': 0.11885}, 'series': 133, 'team_games': 790} {'validation': 2154, 'test': 467} 500
all_teams g1 n 278 series 139 F 44.6 {'usual': 38.4, 'usual_meta': 41.6, 'simple_sim': 42.0, 'usual_burn': 38.4} {'name': 'simple_sim', 'rate': 42.0} diff 2.6 {'forecast': [42.5, 46.7], 'best_baseline': [39.7, 44.4], 'difference': [0.2, 5.0]} wins {'forecast': 0.11286, 'simple_sim': 0.11317} {'forecast': 24.53, 'simple_sim': 24.77}
all_teams g2 n 278 series 139 F 37.7 {'usual': 34.3, 'usual_meta': 34.5, 'simple_sim': 34.8, 'usual_burn': 33.7} {'name': 'simple_sim', 'rate': 34.8} diff 2.9 {'forecast': [35.5, 40.1], 'best_baseline': [32.4, 37.4], 'difference': [0.4, 5.7]} wins {'forecast': 0.11911, 'simple_sim': 0.11981} {'forecast': 29.27, 'simple_sim': 29.79}
all_teams g3+ n 216 series 83 F 25.6 {'usual': 24.6, 'usual_meta': 22.5, 'simple_sim': 26.2, 'usual_burn': 25.4} {'name': 'simple_sim', 'rate': 26.2} diff -0.6 {'forecast': [23.1, 28.1], 'best_baseline': [23.3, 29.3], 'difference': [-3.6, 2.4]} ties {'forecast': 0.12815, 'simple_sim': 0.13271} {'forecast': 38.68, 'simple_sim': 39.34}
all_teams all n 772 series 139 F 36.8 {'usual': 33.1, 'usual_meta': 33.7, 'simple_sim': 35.0, 'usual_burn': 33.1} {'name': 'simple_sim', 'rate': 35.0} diff 1.8 {'forecast': [35.1, 38.3], 'best_baseline': [33.4, 36.8], 'difference': [0.3, 3.3]} wins {'forecast': 0.11939, 'simple_sim': 0.12103} {'forecast': 30.2, 'simple_sim': 30.65}
cloud9_opponents g1 n 27 series 27 F 32.6 {'usual': 36.3, 'usual_meta': 34.8, 'simple_sim': 35.2, 'usual_burn': 36.3} {'name': 'usual', 'rate': 36.3} diff -3.7 {'forecast': [27.0, 38.9], 'best_baseline': [28.1, 45.9], 'difference': [-12.2, 4.8]} ties {'forecast': 0.12111, 'simple_sim': 0.12115} {'forecast': 29.72, 'simple_sim': 29.37}
cloud9_opponents g2 n 27 series 27 F 28.5 {'usual': 29.3, 'usual_meta': 31.9, 'simple_sim': 32.8, 'usual_burn': 28.9} {'name': 'simple_sim', 'rate': 32.8} diff -4.3 {'forecast': [21.5, 35.9], 'best_baseline': [24.6, 41.2], 'difference': [-12.9, 4.6]} ties {'forecast': 0.12123, 'simple_sim': 0.13024} {'forecast': 33.16, 'simple_sim': 35.6}
cloud9_opponents g3+ n 24 series 18 F 26.9 {'usual': 15.4, 'usual_meta': 20.0, 'simple_sim': 21.4, 'usual_burn': 15.8} {'name': 'simple_sim', 'rate': 21.4} diff 5.5 {'forecast': [21.0, 33.3], 'best_baseline': [13.6, 31.6], 'difference': [-5.2, 14.7]} ties {'forecast': 0.12666, 'simple_sim': 0.13163} {'forecast': 36.7, 'simple_sim': 40.0}
cloud9_opponents all n 78 series 27 F 29.4 {'usual': 27.4, 'usual_meta': 29.2, 'simple_sim': 30.1, 'usual_burn': 27.4} {'name': 'simple_sim', 'rate': 30.1} diff -0.7 {'forecast': [25.7, 33.2], 'best_baseline': [24.6, 36.2], 'difference': [-7.6, 5.8]} ties {'forecast': 0.12286, 'simple_sim': 0.12752} {'forecast': 33.06, 'simple_sim': 34.8}
```

```text
The script ran successfully and reported that the forecast beat the best baseline for all-teams groups 1 and 2 and overall, and tied in the remaining groups.
```

## Task result

I built the series forecast experiment and ran it once on the 2026 test window. At K=15 for games 3+ it ties the best baseline, simple_sim: 25.6% against 26.2%, n=216 team-games in 83 series. It wins on game 1, game 2 and all games together. The full pipeline and 141 tests (all passing) ran on the remote 8-CPU machine; nothing is committed and no web files were changed.

| K=15, games 3+ | hit % | 95% CI |
|---|---|---|
| **forecast** | **25.6** | [23.1, 28.1] |
| usual | 24.6 | |
| usual_meta | 22.5 | |
| simple_sim (best baseline) | 26.2 | [23.3, 29.3] |
| usual_burn | 25.4 | |
| difference vs best | −0.6 | [−3.6, +2.4] → **ties** |

### Changes
- **`ff/series.py`:**
  - `simulate()` plays up to 5 games for both teams with the real 20-action order, using game 1's rosters.
  - Picks are sampled from softmax(score / temperature) over the same shortlist the live forecast uses, and each pick goes to a player by the live rule in `ff/roles.py`.
  - Fearless burns apply across games. Game 1 uses the real sides, then sides alternate; the docstring says so.
  - For speed, everything fixed for a series is computed once, all simulations move together one action at a time, and series are spread over worker processes.
  - There is a second policy for simple_sim that samples in proportion to the usual_plus_meta scores.
- **`ff/series_backtest.py`:**
  - Temperature is chosen on validation series with the train-window model, which `ff/train.py` now saves as `build/validation_model.txt`. The final model then runs the test series once.
  - It scores the four baselines and the forecast, picks the best baseline after the fact, and uses series-level bootstrap intervals, verdicts, log-loss and mean rank.
  - It writes `build/series.json` and `build/series_c9/<id>.json`, and `ff/backtest.py` merges the first into `numbers.json` under "series".
- Other edits:
  - Moved `draft_sides` into `ff/features.py` and `series_games` into `ff/data.py` so they can be shared.
  - Added the `series` step to the Makefile.
- **Tests:** `tests/test_series.py` covers the Fearless rule, shares summing to 5 per team-game, no leakage from the series itself, fixed-seed determinism, worker processes matching an in-process run, and baseline scoring.

### Verification
- Ran `drun --guest p8-16g -- sh scripts/ci.sh`; the name `performance-8x` is no longer accepted, and `p8-16g` is the same 8-CPU size. The whole pipeline completed and 141 tests passed.
- **Temperature:** 1.0 was chosen. Validation log-loss by temperature was 0.5→0.1193, 0.75→0.1165, 1→0.1160, 1.5→0.1178, 2→0.1189, over 133 series and 790 team-games.
- **Run time:** the test-window run took 467 s (about 8 min), within the 30-minute target. Choosing the temperature (5 settings) took 2154 s (about 36 min).

### Notes
- **Other K=15 results:**
  - Game 1: forecast wins, +2.6 [0.2, 5.0].
  - Game 2: forecast wins, +2.9 [0.4, 5.7].
  - All games: forecast wins, +1.8 [0.3, 3.3].
  - Cloud9 Kia's opponents, games 3+: +5.5 but the interval [−5.2, 14.7] is wide, so it ties.
  - The forecast's log-loss and mean rank are better than simple_sim in every all-teams slice.
- **Another session edited this repo while I worked:** it changed `web/`, `scripts/ci.sh` (it now also runs `ff/forecast_export.py`) and `docs/junie-tasks.md`, and added `ff/forecast_export.py`. I left all of these alone, but my CI run included them. That `ci.sh` runs Python 3.14 on the remote machine, not the 3.12 the guidelines ask for.
- drun doesn't copy `build/` back, so `build/series_c9/` was written only on the remote machine; I could not inspect those files locally. They are rebuilt on the next run.
