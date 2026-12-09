# Draft Linter for IntelliJ

The Draft Linter plugin brings the web board's plan linter into JetBrains IDEs (2025.3 and later, build 253+).
Open a `.draft` file (format: [draft-format.md](draft-format.md)) and the plugin highlights the same problems the
web board shows: Fearless repeats, repeated bans and meta bans, each with the engine's one-click fixes.

Download: [`web/downloads/draft-linter.zip`](../web/downloads/draft-linter.zip). In the IDE, open
Settings → Plugins → ⚙ → Install Plugin from Disk… and pick the zip.

## What it does

| Feature | Details |
| --- | --- |
| `.draft` language | Hand-written lexer and PSI parser: `series <id>` or `series next vs <team>` header (optionally `played through N`), `game N` blocks (optionally `game N played`), `role: Champion` lines, `bans: Champion, ...` lines, `<team> bans:` / `<team> picks:` lines in games recorded by hand, `pool <player>: Champion, ...` lines, `#` comments. Malformed lines get parse errors (`Expected ':'`, `Expected 'series <id>', 'game N', 'role: Champion' or 'bans: Champion, ...'`). |
| Highlighting | Keywords, numbers, roles, champions and comments; colours under Settings → Editor → Color Scheme → Draft plan. |
| Lint inspection | Sends the whole plan to `POST /api/lint` ([lint-api.md](lint-api.md)) through an external annotator, outside the IDE's read action. `error` → error, `warning` → warning, `info` → information: no squiggle or colour in the text, only the tooltip on hover and the quick fixes. Every engine fix becomes a quick fix (Alt+Enter) that replaces the line, in the engine's order. |
| Offline | If the service cannot be reached (5 s timeout) the file gets one weak warning, "Draft Linter service unreachable", and nothing else. |
| Completion | Champion names after `role:` from `GET /api/series/{id}`. Names with spaces (Aurelion Sol) complete whole. |
| Gutter icons | An icon on every `game N` line. Click it to see the picks and bans of the games already played. A `# played through N` comment hides later games, so the popup never shows the future. |
| Structure view | File → games → picks. |

Settings → Tools → Draft Linter sets the service URL (default `https://hk-cloud9.fly.dev`). The JVM property
`-Ddraftlint.baseUrl=…` overrides it; `DRAFTLINT_BASE_URL=http://127.0.0.1:8080 ./gradlew runIde` passes that to
the sandbox IDE, for use with a local `node deploy/server.mjs`.

Answers are cached by a SHA-256 of the service URL and plan text (64 entries), so re-highlighting an unchanged file
makes no request.

## Version 1.0.4

Info diagnostics (`META_BAN`, `OFF_ROLE`, `PRESSURE_BAN`, `PLAYED_EDIT`) are now `HighlightSeverity.INFORMATION` with no text attributes, so they draw no squiggle: a note on a planned pick no longer looks like a problem. (`FORECAST_BAN` was one of them until Task 29; its successor `LIKELY_BAN` is a warning for ranks 1-3 and arrives like any other, and an info note for ranks 4-5, so those draw no squiggle; plugin unchanged.) Their message still shows on hover and their fixes stay on Alt+Enter. Errors and warnings are unchanged, and the new `RECORD_INCOMPLETE` warning (an empty `LYON bans:` or `LYON picks:` line in a game recorded by hand) arrives like any other. The quick fixes are the API's, so the IDE and the web board offer the same swaps for `plugin/demo/week.draft`, in the same order.

## Version 1.0.3

Matchday lines are no longer parse errors: `game N played` (as well as `game N # played`), `series <id> played through N` without the `#`, and the team lines of a game recorded by hand, `LYON bans: Vi, Ahri, Rakan, phase 2: Lulu` and `LYON picks: Orianna` (an empty list is allowed). The engine reads recorded games as played ([draft-format.md](draft-format.md#matchday-games-recorded-by-hand)), so `FEARLESS`, `REPEAT_BAN`, `POOL_RUNWAY`, `PRESSURE_BAN` and the recorded-game errors (`PLAYED_GAP`, unknown team, a team line in a game not marked played) arrive as ordinary diagnostics. The gutter popup's played-through limit also reads the header without `#`.

## Version 1.0.2

The grammar knows `bans:` lines, `pool` lines and the upcoming-series header `series next vs <team>`, so they are no
longer parse errors; the engine's bans checks (`WASTED_BAN`, `DUPLICATE_BAN`, `TOO_MANY_BANS`, `BAN_PICK`), `PLAYED_THROUGH`
and `PRESSURE_BAN` arrive as ordinary diagnostics with their quick fixes. For an upcoming series the plugin sends the
series id `next` and the server lints against that team; completion and gutter popups need a numeric series id and stay
off for upcoming plans.

## Version 1.0.1

Lint requests now run outside read actions, avoiding the IU-253 network-access assertion. Quick fixes keep the engine's
ranking in the intention list, and champion completion uses cached facts or fetches them in the background.

## Build and test

Requires JDK 21. Gradle 9.9.2 comes through the wrapper; the IntelliJ Platform Gradle Plugin 2.20.1 downloads IntelliJ IDEA 2025.3.2.

```
cd plugin
./gradlew test buildPlugin verifyPlugin
cp build/distributions/draft-linter-1.0.4.zip ../web/downloads/draft-linter.zip
```

The platform tests (`BasePlatformTestCase`) run against a fake client that replays answers recorded from the real
engine (`web/js/lint.js`) on the LYON series 3000378 (`src/test/testData`). They cover parsing and parse errors (including bans, pool, upcoming-series and matchday lines),
lexer and highlighter tokens, diagnostics with their severity and range (info notes draw no squiggle), range clamping, the Vi repeat-ban fix
(the result matches `week-fixed.draft`, and the warning is gone after the re-lint), the Gnar Fearless fixes, the
offline warning, the cache, completion, the structure view, gutter icons, played-through filtering, linting outside
read actions and on a background thread, and engine-ordered quick fixes.

## Screenshots

`plugin/demo/shoot.sh` starts a local lint server, runs the sandbox IDE under Xvfb on `plugin/demo/week.draft`,
and saves screenshots to `plugin/demo/shots/`. The sandbox IDE first shows the JetBrains User Agreement, which you
must accept yourself once (`./gradlew runIde`). After that, the script runs on its own.
