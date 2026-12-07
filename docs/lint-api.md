# Draft Linter API contract

The web board and the JetBrains IDE plugin use the same pure engine in `web/js/lint.js`. The server has no runtime dependencies beyond Node.js 22.

## `GET /api/series/{id}`

Returns the exported facts document for one 2026 series. Unknown ids return `404`. `GET /api/series/next` returns the upcoming-series document (`next.json`: every LCS and LEC team with 2026 data, its latest lineup, pools and phase-1 ban habit by game number).

## `POST /api/lint`

Request (`series` accepts a string or integer id):

```json
{"series":"3000378","plan":"series 3000378 # played through 2\ngame 3\njungle: Vi"}
```

`playedThrough` (optional integer, 0 to 5) says how many real games are complete when the plan has no played-through header. A header in the plan wins over the field. Any other value returns `400`.

```json
{"series":"3000378","plan":"game 3\njungle: Vi","playedThrough":2}
```

The header can be written `series 3000378 # played through 2` or `series 3000378 played through 2`.

Upcoming series: send `"series": "next"` (or `"next-<team id>"`, the board's id) with a plan whose header is `series next vs <team>` ([draft-format.md](draft-format.md#upcoming-series)). The server pairs Cloud9 Kia with that team from `next.json` and runs the same checks; an unknown team is one `PLAN_SERIES` error with a did-you-mean fix.

```json
{"series":"next","plan":"series next vs LYON\ngame 1\nbans: Vi\nmid: Azir"}
```

Response:

```json
{
  "series": "3000378",
  "summary": {"errors": 0, "warnings": 1, "info": 0},
  "diagnostics": [
    {
      "line": 3,
      "col": 9,
      "len": 2,
      "severity": "warning",
      "code": "REPEAT_BAN",
      "message": "LYON banned Vi in 2 of 2 games; on 2026 data that came true 54% of the time, n=240.",
      "source": "Series bans",
      "fixes": [{"label": "Swap to Viego (Cloud9's jungle, 8 games)", "replacement": "jungle: Viego"}],
      "evidence": [{"game": 1, "ban": 2, "step": 2}, {"game": 2, "ban": 1, "step": 1}]
    }
  ]
}
```

The response follows this JSON Schema (Draft 2020-12):

```json
{
  "$schema": "https://json-schema.org/draft/2020-12/schema",
  "type": "object",
  "required": ["series", "summary", "diagnostics"],
  "properties": {
    "series": {"type": "string"},
    "summary": {
      "type": "object",
      "required": ["errors", "warnings", "info"],
      "properties": {"errors": {"type": "integer"}, "warnings": {"type": "integer"}, "info": {"type": "integer"}},
      "additionalProperties": false
    },
    "diagnostics": {
      "type": "array",
      "items": {
        "type": "object",
        "required": ["line", "col", "len", "severity", "code", "message", "source", "fixes"],
        "properties": {
          "line": {"type": "integer", "minimum": 1},
          "col": {"type": "integer", "minimum": 1},
          "len": {"type": "integer", "minimum": 1},
          "severity": {"enum": ["error", "warning", "info"]},
          "code": {"type": "string"},
          "message": {"type": "string"},
          "source": {"type": "string"},
          "fixes": {"type": "array", "items": {"type": "object", "required": ["label", "replacement"], "properties": {"label": {"type": "string"}, "replacement": {"type": "string"}}, "additionalProperties": false}},
          "evidence": {"type": "array", "items": {"type": "object", "required": ["game", "ban", "step"], "properties": {"game": {"type": "integer", "minimum": 1}, "ban": {"type": "integer", "minimum": 1}, "step": {"type": "integer", "minimum": 1}}, "additionalProperties": false}}
        },
        "additionalProperties": false
      }
    }
  },
  "additionalProperties": false
}
```

Malformed JSON and missing request fields return `400`; oversized request bodies return `413`; an unknown series returns `404`.

`evidence` is optional and only appears on `REPEAT_BAN`: one entry per earlier phase-1 ban, with the game, the ban's number in that draft and the 1-based Replay step. The rate in the message is measured on 2026 data and read from `numbers.json` `lint`. A warning for a champion banned in k of n earlier games quotes its own k-of-n bucket (`lint.by_evidence`) when that bucket has at least `lint.by_evidence_min` (30) warnings: "LYON banned Vi in 2 of 2 games; on 2026 data that came true 54% of the time, n=240." Otherwise it quotes the overall REPEAT_BAN rate (`lint.methods.repeat_ban`): "…; on 2026 data repeat-ban warnings came true 47% of the time, n=1,587." Without either, the message ends "Plan for it gone." The figures in these examples come from the current `numbers.json`. Plans are limited to 200 lines and 20 KB; oversized plans return one `PLAN_SIZE` diagnostic.

Diagnostics are ordered by severity (`error`, `warning`, then `info`), then by source line and column. The API and board use the same order.

Codes: `PLAN_SYNTAX` (at most one per line: "hello world" gives one error, not two), `PLAN_SIZE`, `PLAN_SERIES` (the header names another series), `NO_SERIES_STATE` (warning on line 1 when there is no played-through header and no `playedThrough` field and the plan has at least one game block: "No 'played through' line: every game is read as planned, so real bans and Fearless picks are not checked. Add 'series <id> played through N'."), `PLAYED_EDIT` (info when a played block differs from the real draft), `GAME_RANGE` (outside the series' best-of; picks are skipped), `DUPLICATE_ROLE`, `DUPLICATE_PICK` (reported once, on the second line; also a champion repeated across planned games, "Azir is also in your game 3 plan"), `UNKNOWN_CHAMPION` (fixes are the closest names, or the role player's top open champions), `FEARLESS` (only for champions picked in played games), `REPEAT_BAN`, `POOL_RUNWAY`, `FORECAST_BAN` (info), `META_BAN` (info), `OFF_ROLE` (info), and from Task 25 `PLAYED_THROUGH` (error: a played-through header larger than the series' real games; the fix writes the real count, and the plan is read as played through the real games), `WASTED_BAN` (warning), `DUPLICATE_BAN`, `TOO_MANY_BANS` and `BAN_PICK` (errors), `UNKNOWN_CHAMPION` on a bans line, and `PRESSURE_BAN` (info). The bans checks are described in [draft-format.md](draft-format.md#bans-lines). Champion names match regardless of case, spaces and punctuation.

Swap fixes never silently reuse a champion from another planned game: such a swap is labelled "also in your game N plan" and ranked last.

`POOL_RUNWAY` (warning): for each Cloud9 Kia player and each game still to play up to the last possible game (5 in a Bo5, 3 in a Bo3), the champions with 2+ games in the player's pool before the series, minus Fearless burns (played games and the plan's earlier picks, either team) and minus the opponent's repeat bans (once flagged in this series, they stay closed). It fires once per player, when a plan line uses one of those champions and the player is down to 1 or 0 for a game still to come; it sits on the plan line that used up the second-to-last option. Example: "If this plan holds, Blaber has 1 jungler left for game 5: Poppy (7 games). Vi is repeat-banned; Sejuani, Skarner, Wukong are used in games 2 to 4." Fixes swap that line to a champion outside the player's runway. Once `numbers.json` `lint.runway` (the pre-registered backtest in `ff/runway_backtest.py`) has at least `lint.runway.min_warnings` (30) warnings, the message ends with the measured rate: "In 2026 games where a player was down to 1 or 0, they played off-pool N% of the time, n=M." (N is `lint.runway.precision` rounded, M is `lint.runway.warned`). The board, `/api/lint` and the Proof screen show the same sentence.

Pools are every stage game in the data before the series (the years are `pool_years` in the facts document; 2025-2026 today). A `pool <player>: Champion, Champion` line anywhere in the plan adds champions to that player's pool for `POOL_RUNWAY` and for swap fixes, for example `pool Tactical: Jinx, Xayah, Kai'Sa` for scrim champions. An unknown player or champion on a pool line is a `PLAN_SYNTAX` error with a did-you-mean fix ("Unknown champion Xaya in a pool line; did you mean Xayah?").

Swap fixes are role-correct. First the player's pool in that role (2+ stage games or listed on a pool line), by games: "Swap to Kai'Sa (Cloud9's bot, 7 games)". Then champions with 3+ stage games in that role league-wide in the series' year (the facts document's `role_meta`, `{"year": 2026, "counts": {"Ezreal": {"bot": 41}}}`, counted before the series), by those games: "Swap to Ezreal (0 games for Tactical; 41 bot games in 2026)". A champion with fewer than 3 role games league-wide is never offered unless it is in the player's pool, so a champion the player has played once appears only through the league-wide list. Burned and repeat-banned champions are never offered, and at most 5 swaps are listed.

`PRESSURE_BAN` (info): the runway logic applied to the opponent. For each planned game still to play, each opponent player's pool (2+ stage games before the series) minus Fearless burns (both teams' real picks and the plan's earlier picks) minus Cloud9 Kia's repeat bans. With exactly 1 left, and that champion not already in the game's bans or picks: "Ban <champion> in game N: <team>'s <role> <player> has 1 pool champion left for game N, <champion> (K games)." plus which pool champions are used or banned. The fix appends it to the game's `bans:` line, or replaces the game header with the header and a new `bans:` line. With 0 left the note has no fix. The message ends with the POOL_RUNWAY rate sentence (above) and, once `numbers.json` `lint.pressure.one_left.picked_it_when_open.n` reaches `lint.pressure.min_claim` (30): "With one pool champion left and it open, players picked it N% of the time, n=M." In the engine each diagnostic also carries `game`, `champion`, `player` and `role` for the board; `/api/lint` returns only the schema fields.

`OFF_ROLE` (info): a planned champion with 2+ stage games in the data but fewer than 2 in the planned role for any player, from the facts document's `champion_roles`: "Kalista has 0 support games in the data."

`FORECAST_BAN` (info): the opponent's top 5 bans for each planned game from the forecast model in `web/js/model.js` (the Plan screen's model), at its first ban turn, with the plan's earlier games burned. Form: the series' Plan snapshot (as of game 3) when one exists, else the latest `teams.json`. Fires when a planned Cloud9 Kia pick of that game is in the top 5: "LYON's forecast puts Vi in its top 5 bans for game 3 (on 2026 data the real ban was in the forecast's top 5 on 57.7% of ban turns)". The rate is `numbers.json` `test.bans.model.top5`. The model is plain JavaScript, so the server runs it too and `/api/lint` returns `FORECAST_BAN`; when `model.json` or `teams.json` is missing, or a team is not in `teams.json`, the note is simply absent.
