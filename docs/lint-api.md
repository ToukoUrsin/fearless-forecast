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
      "message": "LYON banned Vi in phase 1 of games 1 and 2. Plan for it gone.",
      "source": "Series bans",
      "fixes": [{"label": "Swap to Viego (Cloud9's jungle, 8 games)", "replacement": "jungle: Viego"}]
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
          "fixes": {"type": "array", "items": {"type": "object", "required": ["label", "replacement"], "properties": {"label": {"type": "string"}, "replacement": {"type": "string"}}, "additionalProperties": false}}
        },
        "additionalProperties": false
      }
    }
  },
  "additionalProperties": false
}
```

Malformed JSON and missing request fields return `400`; oversized request bodies return `413`; an unknown series returns `404`.