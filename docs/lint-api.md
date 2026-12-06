# Draft Linter API contract

The web board and the JetBrains IDE plugin use the same pure engine in `web/js/lint.js`. The server has no runtime dependencies beyond Node.js 22.

## `GET /api/series/{id}`

Returns the exported facts document for one 2026 series. Unknown ids return `404`.

## `POST /api/lint`

Request:

```json
{"series":"3000378","plan":"series 3000378 # played through 2\ngame 3\njungle: Vi"}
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
      "message": "LYON banned Vi in phase 1 of games 1 and 2. Repeat bans like this came true 47 percent of the time.",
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

`evidence` is optional and only appears on `REPEAT_BAN`: one entry per earlier phase-1 ban, with the game, the ban's number in that draft and the 1-based Replay step. The rate in the message is the measured REPEAT_BAN precision from `numbers.json`; without it the message ends "Plan for it gone."

Diagnostics are ordered by severity (`error`, `warning`, then `info`), then by source line and column. The API and board use the same order.

Codes: `PLAN_SYNTAX`, `PLAN_SERIES`, `GAME_RANGE` (a game outside 1–5; its picks are skipped), `DUPLICATE_ROLE`, `DUPLICATE_PICK` (reported once, on the second line), `UNKNOWN_CHAMPION` (fixes are the closest names, or the role player's top open champions), `FEARLESS`, `REPEAT_BAN` and `META_BAN` (info). Champion names match regardless of case, spaces and punctuation.
