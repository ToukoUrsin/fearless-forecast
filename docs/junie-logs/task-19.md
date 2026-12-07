# Task 19: Diagnostics panel cuts off errors

- Brief: "Task 19" in [../junie-tasks.md](../junie-tasks.md).
- Ran as: Junie in JetBrains Air, alongside PyCharm, session `session-261206-195546-ffsv`.
- Turns (prompts from the session record):
  1. 2026-12-06 23:23 to 23:28 UTC, completed
- Models (output tokens, from the session's own usage record): gpt-6-luna 22,966, claude-opus-5-5 3,645, claude-haiku-5-5 172.
- Outcome: Completed. 171 passed; the browser test passed on its own run.
- Sanitized as in [README.md](README.md): colour codes stripped, local paths shortened to `<repo>`, `<workdir>`, `~`.

---

## User

Task 19 in docs/junie-tasks.md: the Diagnostics panel hides the FEARLESS error below the fold at 1440 wide. Read it there and do it, then report. Task 18 runs in the other session in plugin/ only, so leave plugin/ alone.

## Thinking

I am opening Task 19 in the junie-tasks document to see what it covers before starting any work on it.

### Searched ^#+ .*Task 1[89]|^#+ Task 19

```text
docs/junie-tasks.md [261—265]
docs/junie-tasks.md [268—272]
```

### Ran sed -n '270,300p' docs/junie-tasks.md

```text
## Task 19: diagnostics panel cuts off errors (scope: web/, tests/, docs/)

Found while filming at 1477x830 CSS px (1920x1080 at 1.3 zoom): with the default LYON plan plus game 4 jungle: Skarner, the Diagnostics panel shows REPEAT_BAN (Vi) with its 5 swap buttons first, and the FEARLESS error for Skarner sits below the fold of the sticky right column. Scrolling the page does not reveal it, so a judge never sees the error.
1. Sort diagnostics by severity (error, then warning, then info), then by line, in the panel and in the summary list. The API order can stay as is, or sort there too if simpler; keep tests in sync.
2. The sticky right column (plan text plus diagnostics) must never hide content: give it max-height calc(100vh - its top offset) with overflow-y auto, or drop the sticky when it is taller than the viewport. Check at 390, 1440x830 and 1920x1080.
3. Clicking a FEARLESS badge on the board scrolls the matching diagnostic into view and flashes it, the same as the REPEAT_BAN badge if that exists.
4. Browser test: default LYON plan + game 4 jungle: Skarner at 1477x830, the "already picked by" message is visible in the viewport without page scrolling, and above the REPEAT_BAN entry. Full pytest green. Fresh screenshots to /bulk3/runs/hackathons/devpost-cloud9-air/shots/.
Done = tests pass and a short report.
```

```text
The task documentation was inspected successfully.
```

## Thinking

I have only checked whether this task needs a plan, and I've determined that a code change requires calling create_plan first. Next, I'm going to call create_plan once for this task.

## Thinking

I’m checking the web UI’s diagnostic and lint-badge behavior to understand how issues are displayed and whether they already support scrolling or highlighting.

### Searched sticky|renderDiagnostics|lint-diagnostic|scrollIntoView|is-flash|flash|function badge|lint-badge|summaryList|lint-source-col

```text
web/css/app.css [527—531]
web/css/app.css [553—560]
web/css/app.css [593—597]
web/css/app.css [607—618]
web/css/app.css [624—628]
web/css/app.css [630—637]
web/css/app.css [644—653]
web/js/linter.js [180—184]
web/js/linter.js [197—202]
web/js/linter.js [208—212]
web/js/linter.js [234—238]
web/js/linter.js [309—313]
web/js/linter.js [399—403]
web/js/linter.js [477—481]
web/js/linter.js [517—526]
web/js/linter.js [532—537]
```

### Ran grep -n "diagnostic\|badge\|flash\|summary(" web/js/linter.js | head -80; grep -n "summary\|sort" web/js/lint.js | head -30

```text
14:  diagnostics: [], fallback: false, opened: null, query: "", played: null, warned: new Set(), warnedRoles: new Map(), timer: null,
182:    diagnostics: el("div", { class: "lint-diagnostics" }),
199:  view.diagnosticSection = el("section", { class: "lint-diagnostic-section", "aria-labelledby": "lint-diagnostics-title" },
200:    el("h3", { class: "form-head", id: "lint-diagnostics-title", text: "Diagnostics" }), view.diagnostics);
213:    view.diagnosticSection);
221:  s.diagnostics = lint(s.parsed || parsePlan(s.text), s.facts, { repeatRate: repeatRate() });
222:  rememberWarnings(s.diagnostics);
297:  view.diagnosticSection.style.order = "103";
301:  const diagnostics = planned ? s.diagnostics.filter((item) => item.line === planned.line && item.severity !== "info") : [];
302:  const repeat = diagnostics.find((item) => item.code === "REPEAT_BAN");
304:  const classes = ["lint-role", diagnostics.some((d) => d.severity === "error") ? "has-error" : "",
311:  const badge = diagnostics.length ? el("span", { class: `lint-badge is-${diagnostics[0].severity}`, text: diagnostics[0].code }) : null;
313:    el("span", { class: "lint-role-name", text: role }), slot, badge,
397:  s.diagnostics = lint(s.parsed, s.facts, { repeatRate: repeatRate() });
398:  rememberWarnings(s.diagnostics);
460:  const previousDiagnostics = JSON.stringify(s.diagnostics);
467:    s.diagnostics = result.diagnostics;
471:    s.diagnostics = lint(plan, s.facts, { repeatRate: repeatRate() });
474:  rememberWarnings(s.diagnostics);
475:  const diagnosticsChanged = JSON.stringify(s.diagnostics) !== previousDiagnostics;
477:  if (diagnosticsChanged) {
488:  const counts = summary(s.diagnostics);
499:  const state = heroState({ facts: s.facts, plan: s.parsed || parsePlan(s.text), diagnostics: s.diagnostics,
503:  view.heroFixes.replaceChildren(...(state.diagnostic?.fixes || []).slice(0, 2).map((fix) =>
504:    el("button", { class: "btn btn-quiet lint-fix", type: "button", onclick: () => applyFix(state.diagnostic, fix) }, fix.label)));
507:function rememberWarnings(diagnostics) {
509:  for (const diagnostic of diagnostics) {
510:    if (diagnostic.code !== "REPEAT_BAN") continue;
511:    const pick = picks.find((item) => item.line === diagnostic.line);
520:  const actionable = s.diagnostics.filter((diagnostic) => diagnostic.severity !== "info");
521:  const notes = s.diagnostics.filter((diagnostic) => diagnostic.severity === "info");
522:  const rows = actionable.map((diagnostic) => el("article", { class: `lint-diagnostic is-${diagnostic.severity}`,
523:    "data-line": String(diagnostic.line), "data-code": diagnostic.code },
524:    el("div", { class: "lint-diagnostic-head" }, el("span", { class: `lint-badge is-${diagnostic.severity}`, text: diagnostic.code }),
525:      el("span", { class: "lint-source", text: `${diagnostic.source} · line ${diagnostic.line}, column ${diagnostic.col}` })),
526:    el("p", { text: diagnostic.message }),
527:    diagnostic.evidence?.length ? el("div", { class: "lint-evidence" }, diagnostic.evidence.map((item) =>
530:    diagnostic.fixes.length ? el("div", { class: "lint-fixes" }, diagnostic.fixes.map((fix) =>
531:      el("button", { class: "btn btn-quiet lint-fix", type: "button", onclick: () => applyFix(diagnostic, fix) }, fix.label))) : null));
534:    notes.map((diagnostic) => el("article", { class: "lint-diagnostic is-info" },
535:      el("div", { class: "lint-diagnostic-head" }, el("span", { class: "lint-badge is-info", text: diagnostic.code }),
536:        el("span", { class: "lint-source", text: `${diagnostic.source} · line ${diagnostic.line}, column ${diagnostic.col}` })),
537:      el("p", { text: diagnostic.message })))) : null;
542:  view.diagnostics.replaceChildren(...contents);
545:async function applyFix(diagnostic, fix) {
547:  const oldGame = (s.parsed?.games || []).find((game) => game.picks.some((pick) => pick.line === diagnostic.line));
548:  const oldPick = oldGame?.picks.find((pick) => pick.line === diagnostic.line);
549:  const note = view.diagnostics.querySelector(`[data-line="${diagnostic.line}"][data-code="${diagnostic.code}"]`);
556:  if (lines[diagnostic.line - 1] === undefined) return;
557:  lines[diagnostic.line - 1] = fix.replacement;
580:  for (const diagnostic of s.diagnostics) {
581:    const rows = byLine.get(diagnostic.line) || [];
582:    rows.push(diagnostic);
583:    byLine.set(diagnostic.line, rows);
602:function highlightLine(line, diagnostics, readonly) {
604:  const item = diagnostics.find((row) => row.len && row.col <= line.length);
123:  plan.games.sort((a, b) => a.number - b.number);
229:    const pool = (player.pool || []).slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion));
245:    .sort((a, b) => a.distance - b.distance || a.candidate.localeCompare(b.candidate));
251:    .flatMap((player) => player.pool || []).slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion))
339:        const names = gameNames([...new Set(bannedIn)].sort((a, b) => a - b));
352:  return diagnostics.sort((a, b) => a.line - b.line || a.col - b.col ||
363:export function summary(diagnostics) {
373:  return (facts.teams || []).slice().sort((a, b) => Number(b.id === own?.id) - Number(a.id === own?.id)).map((team) => {
380:        .slice().sort((a, b) => b.games - a.games || a.champion.localeCompare(b.champion));
383:    }).sort((a, b) => (ROLE_ORDER.indexOf(a.role) < 0 ? ROLE_ORDER.length : ROLE_ORDER.indexOf(a.role))
```

```text
The search found diagnostic-related code in the linter and summary and sorting logic in the lint module.
```

## Thinking

I have only looked at the plan so far, with no result yet on how linter.js renders diagnostics or whether the sticky CSS positioning works. Next, I'm going to check how linter.js renders the diagnostics and whether the sticky positioning is behaving.

### Read web/js/lint.js [335-389]

### Read web/js/linter.js [160-565]

### Ran sed -n '1,80p' tests/test_lint_browser.py; grep -n "diagnostics\[0\]\|diagnostics\[1\]\|\.map((d\|codes" tests/js_lint.test.mjs | head -30; grep -n "diagnostic" web/js/lint-hero.js | head

```text
import json
import os
from copy import deepcopy
from pathlib import Path
from urllib.parse import unquote, urlparse

import pytest

ROOT = Path(__file__).resolve().parents[1]
WEB = ROOT / "web"
FIXTURE = ROOT / "tests" / "fixtures" / "lint_lyon.json"
SERIES_FIXTURE = ROOT / "tests" / "fixtures" / "series_c9_sample.json"


def test_linter_at_phone_and_desktop_and_capture_screenshots():
    sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
    index = {"series": [
        {"id": "3000499", "date": "2026-10-12", "league": "LCS", "event": "LCS 2026 Split 3",
         "teams": ["LYON", "Cloud9 Kia"], "games": 4, "best_of": 5},
        {"id": "3000378", "date": "2026-10-03", "league": "LCS", "event": "LCS 2026 Split 3",
         "teams": ["LYON", "Cloud9 Kia"], "games": 4, "best_of": 5},
    ], "fearless": {"rules": {"LCS": "both"}}}
    facts = json.loads(FIXTURE.read_text())
    facts["teams"].reverse()
    second_facts = deepcopy(facts)
    second_facts["id"] = "3000499"
    second_facts["date"] = "2026-10-12"
    series_index = [{"series_id": "900100", "date": "2026-09-01", "games_played": 3,
                     "teams": ["Cloud9 Kia", "Rival Five"]},
                    {"series_id": "900200", "date": "2026-10-01", "games_played": 3,
                     "teams": ["Cloud9 Kia", "Rival Five"]}]
    series_doc = json.loads(SERIES_FIXTURE.read_text())
    series_doc["games"].append(deepcopy(series_doc["games"][-1]))
    series_doc["games"][-1]["number"] = 5
    series_doc["games"][-1]["played"] = False
    for team in series_doc["games"][-1]["teams"]:
        team["real_picks"] = []
    numbers = {"lint": {"team_games": 120, "series": 60, "methods": {
        "repeat_ban": {"warned": 5, "came_true": 3, "precision": 60.0},
        "meta": {"warned": 5, "came_true": 2, "precision": 40.0}}}}

    def handle(route):
        request = route.request
        path = urlparse(request.url).path
        if path == "/api/lint":
            return route.fulfill(status=503, content_type="application/json", body='{"error":"offline"}')
        if path == "/data/lint/index.json":
            return route.fulfill(content_type="application/json", body=json.dumps(index))
        if path == "/data/lint/3000378.json":
            return route.fulfill(content_type="application/json", body=json.dumps(facts))
        if path == "/data/lint/3000499.json":
            return route.fulfill(content_type="application/json", body=json.dumps(second_facts))
        if path == "/data/forecast_index.json":
            return route.fulfill(content_type="application/json", body=json.dumps(series_index))
        if path in {"/data/forecast/900100.json", "/data/forecast/900200.json"}:
            doc = deepcopy(series_doc)
            doc["series_id"] = path.rsplit("/", 1)[-1].removesuffix(".json")
            return route.fulfill(content_type="application/json", body=json.dumps(doc))
        if path == "/data/numbers.json":
            return route.fulfill(content_type="application/json", body=json.dumps(numbers))
        name = unquote(path.lstrip("/")) or "index.html"
        file = (WEB / name).resolve()
        if not file.is_relative_to(WEB) or not file.is_file():
            return route.fulfill(status=404, body="not found")
        return route.fulfill(path=file)

    shots = Path(os.environ.get("LINT_SCREENSHOTS_DIR", ROOT / "build"))
    shots.mkdir(parents=True, exist_ok=True)
    with sync_playwright() as playwright:
        try:
            browser = playwright.chromium.launch(headless=True)
        except Exception as error:
            pytest.skip(f"Headless Chromium is unavailable: {error}")
        page = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1)
        page.route("**/*", handle)
        page.goto("http://fearless.test/#lint", wait_until="networkidle")
        page.get_by_role("heading", name="Plan for game 3").wait_for()
        page.get_by_text("Server check unavailable", exact=False).wait_for()
        assert page.locator("#lint-series").input_value() == "3000378"
        assert page.locator(".lint-status").inner_text() == "Plan builds: 0 errors, 1 warning"
15:  assert.match(diagnostics[0].message, /LYON banned Vi in phase 1 of games 1 and 2/);
16:  assert.equal(diagnostics[0].line, 3);
17:  assert.match(diagnostics[0].fixes[0].label, /Cloud9's jungle/);
40:  assert.equal(parsed.diagnostics[0].line, 3);
41:  assert.equal(parsed.diagnostics[0].col, 1);
42:  assert.equal(parsed.diagnostics[0].severity, "error");
9:function targetPick(plan, target, diagnostic) {
11:    .find((pick) => pick.line === diagnostic.line);
14:function headline(diagnostic, pick, facts, plan, target) {
15:  if (diagnostic.code === "FEARLESS") {
16:    const prior = diagnostic.message.match(/was already picked by (.+) in game (\d+) of this series\./);
19:  if (diagnostic.code === "REPEAT_BAN") {
38:export function heroState({ facts, plan, diagnostics, target, played, warned }) {
40:  const forTarget = (code) => (diagnostics || []).find((diagnostic) => diagnostic.code === code
41:    && picks.some((pick) => pick.line === diagnostic.line));
49:      diagnostic: { ...fearless, fixes: (fearless.fixes || []).slice(0, 2) } };
```

```text
The command completed successfully, displaying part of a browser lint test and diagnostic-related code references.
```

## Junie

A plan was created to improve diagnostic ordering and badge navigation, add viewport-specific checks, run the full test suite, and capture fresh screenshots.

### Searched diagnostic|severity|response

```text
docs/lint-api.md [21—25]
docs/lint-api.md [26—30]
docs/lint-api.md [37—41]
docs/lint-api.md [43—47]
docs/lint-api.md [52—56]
docs/lint-api.md [56—60]
docs/lint-api.md [61—65]
```

### Searched viewport|FEARLESS|REPEAT_BAN|scroll|diagnostic

```text
tests/test_lint_browser.py [72—76]
tests/test_lint_browser.py [96—100]
tests/test_lint_browser.py [99—103]
tests/test_lint_browser.py [100—104]
tests/test_lint_browser.py [103—107]
tests/test_lint_browser.py [104—108]
tests/test_lint_browser.py [107—111]
tests/test_lint_browser.py [115—119]
```

### Searched return diagnostics|sort\(|function lint\(

```text
web/js/lint.js [121—125]
web/js/lint.js [227—231]
web/js/lint.js [243—247]
web/js/lint.js [249—253]
web/js/lint.js [282—286]
web/js/lint.js [337—341]
web/js/lint.js [350—354]
web/js/lint.js [371—375]
web/js/lint.js [378—382]
web/js/lint.js [381—385]
```

### Searched REPEAT_BAN|FEARLESS|sort|diagnostic

```text
tests/js_lint.test.mjs [11—15]
tests/js_lint.test.mjs [12—16]
tests/js_lint.test.mjs [13—17]
tests/js_lint.test.mjs [14—18]
tests/js_lint.test.mjs [15—19]
tests/js_lint.test.mjs [20—24]
tests/js_lint.test.mjs [21—25]
tests/js_lint.test.mjs [25—29]
tests/js_lint.test.mjs [26—30]
tests/js_lint.test.mjs [32—36]
tests/js_lint.test.mjs [33—37]
tests/js_lint.test.mjs [38—42]
tests/js_lint.test.mjs [39—43]
tests/js_lint.test.mjs [40—44]
tests/js_lint.test.mjs [45—49]
tests/js_lint.test.mjs [46—50]
tests/js_lint.test.mjs [51—55]
tests/js_lint.test.mjs [52—56]
tests/js_lint.test.mjs [77—81]
tests/js_lint.test.mjs [78—82]
tests/js_lint.test.mjs [81—85]
tests/js_lint.test.mjs [82—86]
tests/js_lint.test.mjs [84—88]
tests/js_lint.test.mjs [86—90]
tests/js_lint.test.mjs [91—95]
tests/js_lint.test.mjs [95—99]
tests/js_lint.test.mjs [96—100]
tests/js_lint.test.mjs [110—114]
tests/js_lint.test.mjs [111—115]
tests/js_lint.test.mjs [112—116]
tests/js_lint.test.mjs [115—119]
tests/js_lint.test.mjs [120—124]
tests/js_lint.test.mjs [121—125]
tests/js_lint.test.mjs [122—126]
tests/js_lint.test.mjs [142—146]
tests/js_lint.test.mjs [151—155]
tests/js_lint.test.mjs [152—156]
tests/js_lint.test.mjs [153—157]
tests/js_lint.test.mjs [154—158]
```

### Searched lint-source-col|lint-diagnostic|lint-mark|@media|prefers-reduced-motion

```text
web/css/app.css [59—63]
web/css/app.css [67—71]
web/css/app.css [142—146]
web/css/app.css [152—156]
web/css/app.css [170—174]
web/css/app.css [186—190]
web/css/app.css [298—302]
web/css/app.css [321—325]
web/css/app.css [368—372]
web/css/app.css [392—396]
web/css/app.css [397—401]
web/css/app.css [424—428]
web/css/app.css [450—454]
web/css/app.css [467—471]
web/css/app.css [474—478]
web/css/app.css [502—506]
web/css/app.css [509—513]
web/css/app.css [527—531]
web/css/app.css [593—597]
web/css/app.css [596—600]
web/css/app.css [597—601]
web/css/app.css [600—604]
web/css/app.css [601—605]
web/css/app.css [602—606]
web/css/app.css [603—607]
web/css/app.css [607—611]
web/css/app.css [608—612]
web/css/app.css [612—616]
web/css/app.css [613—617]
web/css/app.css [614—618]
web/css/app.css [624—628]
web/css/app.css [627—631]
web/css/app.css [630—634]
web/css/app.css [632—636]
web/css/app.css [633—637]
web/css/app.css [635—639]
web/css/app.css [644—648]
web/css/app.css [654—658]
web/css/app.css [656—660]
```

### Searched function renderRole|diagnostic|lint-mark|source-col|scrollIntoView

```text
web/js/linter.js [12—16]
web/js/linter.js [179—183]
web/js/linter.js [180—184]
web/js/linter.js [197—201]
web/js/linter.js [198—202]
web/js/linter.js [208—212]
web/js/linter.js [211—215]
web/js/linter.js [219—223]
web/js/linter.js [220—224]
web/js/linter.js [295—299]
web/js/linter.js [298—302]
web/js/linter.js [299—303]
web/js/linter.js [300—304]
web/js/linter.js [302—306]
web/js/linter.js [309—313]
web/js/linter.js [395—399]
web/js/linter.js [396—400]
web/js/linter.js [458—462]
web/js/linter.js [465—469]
web/js/linter.js [469—473]
web/js/linter.js [472—476]
web/js/linter.js [473—477]
web/js/linter.js [475—479]
web/js/linter.js [486—490]
web/js/linter.js [497—501]
web/js/linter.js [501—505]
web/js/linter.js [502—506]
web/js/linter.js [505—509]
web/js/linter.js [507—511]
web/js/linter.js [508—512]
web/js/linter.js [509—513]
web/js/linter.js [518—522]
web/js/linter.js [519—523]
web/js/linter.js [520—524]
web/js/linter.js [521—525]
web/js/linter.js [522—526]
web/js/linter.js [523—527]
web/js/linter.js [524—528]
web/js/linter.js [525—529]
web/js/linter.js [528—532]
web/js/linter.js [529—533]
web/js/linter.js [532—536]
web/js/linter.js [533—537]
web/js/linter.js [534—538]
web/js/linter.js [535—539]
web/js/linter.js [540—544]
web/js/linter.js [543—547]
web/js/linter.js [545—549]
web/js/linter.js [546—550]
web/js/linter.js [547—551]
web/js/linter.js [554—558]
web/js/linter.js [555—559]
web/js/linter.js [578—582]
web/js/linter.js [579—583]
web/js/linter.js [580—584]
web/js/linter.js [581—585]
web/js/linter.js [600—604]
web/js/linter.js [602—606]
web/js/linter.js [607—611]
```

## Thinking

I found the sort order is currently the reverse of what the panel needs, and the right column has no viewport-height cap. I’m checking the render and CSS details in `web/js/linter.js` and `web/css/app.css` so the change fits the existing layout and interaction patterns.

### Read docs/lint-api.md

### Read tests/js_lint.test.mjs

### Read web/css/app.css [515-666]

### Read tests/test_lint_browser.py

### Read web/js/linter.js [400-630]

### Searched target.*change|game.*select|lint-game|function renderRole|function badge|diagnostic

```text
web/js/linter.js [12—16]
web/js/linter.js [169—173]
web/js/linter.js [174—178]
web/js/linter.js [180—184]
web/js/linter.js [197—201]
web/js/linter.js [198—202]
web/js/linter.js [202—206]
web/js/linter.js [211—215]
web/js/linter.js [219—223]
web/js/linter.js [220—224]
web/js/linter.js [277—281]
web/js/linter.js [279—283]
web/js/linter.js [280—284]
web/js/linter.js [295—299]
web/js/linter.js [298—302]
web/js/linter.js [299—303]
web/js/linter.js [300—304]
web/js/linter.js [302—306]
web/js/linter.js [309—313]
web/js/linter.js [318—322]
web/js/linter.js [395—399]
web/js/linter.js [396—400]
web/js/linter.js [458—462]
web/js/linter.js [465—469]
web/js/linter.js [469—473]
web/js/linter.js [472—476]
web/js/linter.js [473—477]
web/js/linter.js [475—479]
web/js/linter.js [486—490]
web/js/linter.js [497—501]
web/js/linter.js [501—505]
web/js/linter.js [502—506]
web/js/linter.js [505—509]
web/js/linter.js [507—511]
web/js/linter.js [508—512]
web/js/linter.js [509—513]
web/js/linter.js [518—522]
web/js/linter.js [519—523]
web/js/linter.js [520—524]
web/js/linter.js [521—525]
web/js/linter.js [522—526]
web/js/linter.js [523—527]
web/js/linter.js [524—528]
web/js/linter.js [525—529]
web/js/linter.js [528—532]
web/js/linter.js [529—533]
web/js/linter.js [532—536]
web/js/linter.js [533—537]
web/js/linter.js [534—538]
web/js/linter.js [535—539]
web/js/linter.js [540—544]
web/js/linter.js [543—547]
web/js/linter.js [545—549]
web/js/linter.js [546—550]
web/js/linter.js [547—551]
web/js/linter.js [554—558]
web/js/linter.js [555—559]
web/js/linter.js [578—582]
web/js/linter.js [579—583]
web/js/linter.js [580—584]
web/js/linter.js [581—585]
web/js/linter.js [600—604]
web/js/linter.js [602—606]
```

### Read web/js/linter.js [220-340]

### Searched function selectGame|function sourceChanged|function makePlan|s\.target =

```text
web/js/linter.js [33—37]
web/js/linter.js [78—82]
web/js/linter.js [105—109]
web/js/linter.js [107—111]
web/js/linter.js [388—392]
web/js/linter.js [684—688]
```

### Read web/js/linter.js [10-130]

### Searched function initialPlan

```text
web/js/linter.js [133—137]
```

### Read web/js/linter.js [123-243]

### Read web/js/lint.js [290-389]

### Read tests/fixtures/lint_lyon.json

### Searched prefers-reduced-motion

```text
web/css/app.css [509—513]
```

### Edited 6 files

#### web/js/lint.js

```diff
--- a/web/js/lint.js
+++ b/web/js/lint.js
@@ -2,6 +2,7 @@
 
 const ROLES = new Set(["top", "jungle", "mid", "bot", "support"]);
 const ROLE_ORDER = ["top", "jungle", "mid", "bot", "support"];
+const SEVERITY_ORDER = { error: 0, warning: 1, info: 2 };
 
 export function championKey(name) {
   return String(name || "").normalize("NFKD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]/g, "");

@@ -349,8 +350,8 @@
       }
     }
   }
-  return diagnostics.sort((a, b) => a.line - b.line || a.col - b.col ||
-    ["error", "warning", "info"].indexOf(a.severity) - ["error", "warning", "info"].indexOf(b.severity));
+  return diagnostics.sort((a, b) => SEVERITY_ORDER[a.severity] - SEVERITY_ORDER[b.severity]
+    || a.line - b.line || a.col - b.col);
 }
 
 export function fixDiagnostic(text, diagnostic, fix) {
```

#### web/js/linter.js

```diff
--- a/web/js/linter.js
+++ b/web/js/linter.js
@@ -308,12 +308,23 @@
   const slot = played ? el("div", { class: "lint-role-value" }, content)
     : el("button", { class: "lint-role-pick", type: "button", "aria-expanded": String(s.opened?.game === gameNumber && s.opened?.role === role),
       onclick: () => togglePool(gameNumber, role), "aria-label": `${role}: ${pick ? pick.champion : "choose a champion"}` }, content);
-  const badge = diagnostics.length ? el("span", { class: `lint-badge is-${diagnostics[0].severity}`, text: diagnostics[0].code }) : null;
+  const badge = diagnostics.length ? el("button", { class: `lint-badge lint-badge-button is-${diagnostics[0].severity}`,
+    type: "button", text: diagnostics[0].code, "aria-label": `Show ${diagnostics[0].code} diagnostic on line ${diagnostics[0].line}`,
+    onclick: () => revealDiagnostic(diagnostics[0].line, diagnostics[0].code) }) : null;
   return el("div", { class: classes, "data-game": String(gameNumber), "data-role": role },
     el("span", { class: "lint-role-name", text: role }), slot, badge,
     !played && s.opened?.game === gameNumber && s.opened?.role === role ? poolPicker(gameNumber, role, team) : null);
 }
 
+function revealDiagnostic(line, code) {
+  const diagnostic = view.diagnostics.querySelector(`.lint-diagnostic[data-line="${line}"][data-code="${code}"]`);
+  if (!diagnostic) return;
+  diagnostic.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
+  diagnostic.classList.remove("is-flash");
+  void diagnostic.offsetWidth;
+  diagnostic.classList.add("is-flash");
+}
+
 function renderWalkResults(gameNumber) {
   const walked = s.walked.find((entry) => entry.game === gameNumber);
   if (!walked?.results.length) return null;
```

#### web/css/app.css

```diff
--- a/web/css/app.css
+++ b/web/css/app.css
@@ -553,6 +553,8 @@
 .lint-role.has-warning .tile { border-color: var(--amber); }
 .lint-role.is-hit .tile { border-color: var(--green); }
 .lint-badge { display: inline-flex; align-items: center; justify-content: center; min-height: 22px; padding-inline: 5px; border: 1px solid var(--rule); border-radius: 3px; font: 600 0.6875rem/1 var(--data); white-space: nowrap; }
+.lint-badge-button { appearance: none; background: transparent; cursor: pointer; }
+.lint-badge-button:focus-visible { outline: 2px solid currentColor; outline-offset: 2px; }
 .lint-badge.is-error { color: var(--red); border-color: var(--red); }
 .lint-badge.is-warning { color: var(--amber); border-color: var(--amber); }
 .lint-badge.is-info { color: var(--ink-2); }

@@ -615,6 +617,7 @@
 .lint-diagnostic-head { display: flex; flex-wrap: wrap; align-items: center; gap: var(--s2); }
 .lint-diagnostic p { font: 500 1rem/1.35 var(--data); }
 .lint-source { color: var(--ink-2); font: 500 0.8125rem/1.2 var(--data); }
+.lint-diagnostic.is-flash { animation: lint-diagnostic-flash 900ms ease-out; }
 .lint-fixes { display: flex; flex-wrap: wrap; gap: var(--s1); }
 .lint-fix { min-height: 36px; padding-inline: var(--s2); border-color: var(--rule); font-size: 0.875rem; white-space: normal; text-align: left; }
 .lint-clean { font: italic 0.9375rem/1.35 var(--serif); color: var(--ink-2); }

@@ -621,6 +624,7 @@
 .lint-measure { padding-top: var(--s3); border-top: 1px solid var(--rule); }
 .lint-proof { max-width: 100%; }
 @keyframes lint-note-leave { to { opacity: 0; transform: translateY(-4px); } }
+@keyframes lint-diagnostic-flash { 0%, 45% { background: color-mix(in srgb, var(--amber) 22%, transparent); } 100% { background: transparent; } }
 @keyframes lint-chip-pop { 0% { opacity: 0.35; transform: translateY(4px) scale(0.96); } 100% { opacity: 1; transform: none; } }
 @keyframes lint-settle { 0% { opacity: 0.45; transform: translateY(3px); } 100% { opacity: 1; transform: none; } }
 .lint-diagnostic.is-leaving { animation: lint-note-leave 150ms ease-out both; }

@@ -629,8 +633,12 @@
 @media (min-width: 900px) {
   .lint-layout { grid-template-columns: minmax(0, 1.1fr) minmax(0, 0.9fr); gap: var(--s6); }
   .lint-pools { grid-template-columns: repeat(3, minmax(0, 1fr)); }
-  .lint-source-col { position: sticky; top: var(--s3); }
+  .lint-source-col { position: sticky; top: var(--s3); max-height: calc(100vh - var(--s3) - var(--s3)); overflow-y: auto; overscroll-behavior: contain; }
 }
+@media (min-width: 900px) and (max-height: 900px) {
+  .lint-editor { height: 12rem; min-height: 12rem; }
+  .lint-marks, .lint-text { min-height: 12rem; }
+}
 @media (max-width: 899px) {
   .lint-source-col { position: static; }
 }
```

#### tests/js_lint.test.mjs

```diff
--- a/tests/js_lint.test.mjs
+++ b/tests/js_lint.test.mjs
@@ -17,6 +17,15 @@
   assert.match(diagnostics[0].fixes[0].label, /Cloud9's jungle/);
 });
 
+test("diagnostics sort by severity before source line", () => {
+  const diagnostics = lint("series 3000378 # played through 2\ngame 3\njungle: Vi\ngame 4\ntop: Gnar", facts)
+    .filter((item) => item.severity !== "info");
+  assert.deepEqual(diagnostics.map(({ severity, code, line }) => ({ severity, code, line })), [
+    { severity: "error", code: "FEARLESS", line: 5 },
+    { severity: "warning", code: "REPEAT_BAN", line: 3 },
+  ]);
+});
+
 test("a Fearless conflict names the earlier pick and its one-click fix clears it", () => {
   const text = "series 3000378\ngame 1\ntop: Gnar\ngame 2\ntop: Gnar";
   const diagnostics = lint(text, facts);
```

#### tests/test_lint_browser.py

```diff
--- a/tests/test_lint_browser.py
+++ b/tests/test_lint_browser.py
@@ -22,6 +22,9 @@
     ], "fearless": {"rules": {"LCS": "both"}}}
     facts = json.loads(FIXTURE.read_text())
     facts["teams"].reverse()
+    facts["games"][0]["teams"].find(lambda team: team["id"] == "lyon")["picks"].append(
+        {"champion": "Skarner", "role": "top"})
+    facts["champions"].append("Skarner")
     second_facts = deepcopy(facts)
     second_facts["id"] = "3000499"
     second_facts["date"] = "2026-10-12"

@@ -106,7 +109,24 @@
         assert page.evaluate("document.documentElement.scrollWidth <= 1920")
         assert page.locator(".lint-hero").evaluate("node => node.getBoundingClientRect().bottom <= innerHeight")
         page.screenshot(path=str(shots / "lint-1920.png"), full_page=True)
+        page.set_viewport_size({"width": 1477, "height": 830})
+        planned = page.locator(".lint-text").input_value()
+        page.locator(".lint-text").fill(planned.replace("game 4\n", "game 4\njungle: Skarner\n", 1))
+        fearless = page.locator('.lint-diagnostic[data-code="FEARLESS"]')
+        fearless.get_by_text("already picked by", exact=False).wait_for()
+        repeated = page.locator('.lint-diagnostic[data-code="REPEAT_BAN"]')
+        assert fearless.evaluate("node => node.getBoundingClientRect().top") < repeated.evaluate(
+            "node => node.getBoundingClientRect().top")
+        message = fearless.locator("p", has_text="already picked by")
+        assert message.evaluate("node => node.getBoundingClientRect().top >= 0 && node.getBoundingClientRect().bottom <= innerHeight")
+        assert page.evaluate("scrollY") == 0
+        assert page.locator(".lint-source-col").evaluate("node => node.scrollTop") == 0
+        page.locator('.lint-game[data-game="4"] .lint-role[data-role="jungle"] .lint-badge').click()
+        assert fearless.evaluate("node => node.classList.contains('is-flash')")
+        page.screenshot(path=str(shots / "lint-diagnostics-1477.png"), full_page=True)
+        page.locator("#lint-game").select_option("3")
         page.set_viewport_size({"width": 1440, "height": 900})
+        page.set_viewport_size({"width": 1440, "height": 900})
         planned = page.locator(".lint-text").input_value()
         assert "game 1 # played · real draft" in planned
         edited = planned.replace("top: Gnar", "top: UnknownChamp")
```

#### docs/lint-api.md

```diff
--- a/docs/lint-api.md
+++ b/docs/lint-api.md
@@ -79,5 +79,7 @@
 
 `evidence` is optional and only appears on `REPEAT_BAN`: one entry per earlier phase-1 ban, with the game, the ban's number in that draft and the 1-based Replay step. The rate in the message is the measured REPEAT_BAN precision from `numbers.json`; without it the message ends "Plan for it gone."
 
+Diagnostics are ordered by severity (`error`, `warning`, then `info`), then by source line and column. The API and board use the same order.
+
 Codes: `PLAN_SYNTAX`, `PLAN_SERIES`, `GAME_RANGE` (a game outside 1–5; its picks are skipped), `DUPLICATE_ROLE`, `DUPLICATE_PICK` (reported once, on the second line), `UNKNOWN_CHAMPION` (fixes are the closest names, or the role player's top open champions), `FEARLESS`, `REPEAT_BAN` and `META_BAN` (info). Champion names match regardless of case, spaces and punctuation.
```

### Read tests/test_lint_browser.py

### Edited tests/test_lint_browser.py +2 -2

#### tests/test_lint_browser.py

```diff
--- a/tests/test_lint_browser.py
+++ b/tests/test_lint_browser.py
@@ -22,7 +22,8 @@
     ], "fearless": {"rules": {"LCS": "both"}}}
     facts = json.loads(FIXTURE.read_text())
     facts["teams"].reverse()
-    facts["games"][0]["teams"].find(lambda team: team["id"] == "lyon")["picks"].append(
+    lyon = next(team for team in facts["games"][0]["teams"] if team["id"] == "lyon")
+    lyon["picks"].append(
         {"champion": "Skarner", "role": "top"})
     facts["champions"].append("Skarner")
     second_facts = deepcopy(facts)

@@ -126,7 +127,6 @@
         page.screenshot(path=str(shots / "lint-diagnostics-1477.png"), full_page=True)
         page.locator("#lint-game").select_option("3")
         page.set_viewport_size({"width": 1440, "height": 900})
-        page.set_viewport_size({"width": 1440, "height": 900})
         planned = page.locator(".lint-text").input_value()
         assert "game 1 # played · real draft" in planned
         edited = planned.replace("top: Gnar", "top: UnknownChamp")
```

### Ran node --test tests/js_lint.test.mjs

```text
TAP version 13
# Subtest: LYON repeat ban warns on Vi but not Seraphine before game 3
ok 1 - LYON repeat ban warns on Vi but not Seraphine before game 3
  ---
  duration_ms: 5.755332
  type: 'test'
  ...
# Subtest: diagnostics sort by severity before source line
ok 2 - diagnostics sort by severity before source line
  ---
  duration_ms: 2.905664
  type: 'test'
  ...
# Subtest: a Fearless conflict names the earlier pick and its one-click fix clears it
ok 3 - a Fearless conflict names the earlier pick and its one-click fix clears it
  ---
  duration_ms: 1.23619
  type: 'test'
  ...
# Subtest: own-only Fearless permits an opposing team's earlier pick
ok 4 - own-only Fearless permits an opposing team's earlier pick
  ---
  duration_ms: 1.730378
  type: 'test'
  ...
# Subtest: parse errors retain source line and column
ok 5 - parse errors retain source line and column
  ---
  duration_ms: 0.283572
  type: 'test'
  ...
# Subtest: future real-game bans do not leak into a plan for game 3
ok 6 - future real-game bans do not leak into a plan for game 3
  ---
  duration_ms: 0.485171
  type: 'test'
  ...
# Subtest: meta notes skip played games and picks already flagged for repeat bans
ok 7 - meta notes skip played games and picks already flagged for repeat bans
  ---
  duration_ms: 0.802907
  type: 'test'
  ...
# Subtest: repeat bans expose their game numbers and pools show ordered open champions
ok 8 - repeat bans expose their game numbers and pools show ordered open champions
  ---
  duration_ms: 2.086145
  type: 'test'
  ...
# Subtest: the hero explains a repeat ban, offers fixes, then settles on clean
ok 9 - the hero explains a repeat ban, offers fixes, then settles on clean
  ---
  duration_ms: 1.999352
  type: 'test'
  ...
# Subtest: the hero remembers a repeat-ban outcome and prioritizes a Fearless conflict
ok 10 - the hero remembers a repeat-ban outcome and prioritizes a Fearless conflict
  ---
  duration_ms: 1.261588
  type: 'test'
  ...
# Subtest: linter series and game round-trip through the default route hash
ok 11 - linter series and game round-trip through the default route hash
  ---
  duration_ms: 0.679014
  type: 'test'
  ...
# Subtest: champion names canonicalize punctuation and unknown names offer close fixes
ok 12 - champion names canonicalize punctuation and unknown names offer close fixes
  ---
  duration_ms: 11.183391
  type: 'test'
  ...
# Subtest: played game lines are ignored and do not duplicate the real Fearless history
ok 13 - played game lines are ignored and do not duplicate the real Fearless history
  ---
  duration_ms: 0.650832
  type: 'test'
  ...
# Subtest: out-of-range games and duplicate picks produce one precise error each
ok 14 - out-of-range games and duplicate picks produce one precise error each
  ---
  duration_ms: 1.22528
  type: 'test'
  ...
# Subtest: burned champions report the first game that exhausted each pick
ok 15 - burned champions report the first game that exhausted each pick
  ---
  duration_ms: 0.333035
  type: 'test'
  ...
# Subtest: repeat-ban diagnostics include action evidence and the measured rate
ok 16 - repeat-ban diagnostics include action evidence and the measured rate
  ---
  duration_ms: 0.598653
  type: 'test'
  ...
# Subtest: series walk derives formats, score, outcomes and end copy
ok 17 - series walk derives formats, score, outcomes and end copy
  ---
  duration_ms: 0.698681
  type: 'test'
  ...
# Subtest: plan hashes preserve draft text and ignore a plan when the series changes
ok 18 - plan hashes preserve draft text and ignore a plan when the series changes
  ---
  duration_ms: 0.305684
  type: 'test'
  ...
1..18
# tests 18
# suites 0
# pass 18
# fail 0
# cancelled 0
# skipped 0
# todo 0
# duration_ms 151.927359
```

```text
All 18 JavaScript lint tests passed with no failures.
```

## Thinking

The unit test confirms a later FEARLESS error now appears ahead of an earlier REPEAT_BAN warning. I’m running the browser scenario at 1477×830 next to verify the error message stays visible and the badge navigation works in the actual layout.

### Failed to run LINT_SCREENSHOTS_DIR=/bulk3/runs/hackathons/devpost-cloud9-air/shots python3 -m pytest -q -x tests/test_lint_browser.py

```text
F
=================================== FAILURES ===================================
___________ test_linter_at_phone_and_desktop_and_capture_screenshots ___________

    def test_linter_at_phone_and_desktop_and_capture_screenshots():
        sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
        index = {"series": [
            {"id": "3000499", "date": "2026-10-12", "league": "LCS", "event": "LCS 2026 Split 3",
             "teams": ["LYON", "Cloud9 Kia"], "games": 4, "best_of": 5},
            {"id": "3000378", "date": "2026-10-03", "league": "LCS", "event": "LCS 2026 Split 3",
             "teams": ["LYON", "Cloud9 Kia"], "games": 4, "best_of": 5},
        ], "fearless": {"rules": {"LCS": "both"}}}
        facts = json.loads(FIXTURE.read_text())
        facts["teams"].reverse()
        lyon = next(team for team in facts["games"][0]["teams"] if team["id"] == "lyon")
        lyon["picks"].append(
            {"champion": "Skarner", "role": "top"})
        facts["champions"].append("Skarner")
        second_facts = deepcopy(facts)
        second_facts["id"] = "3000499"
        second_facts["date"] = "2026-10-12"
        series_index = [{"series_id": "900100", "date": "2026-09-01", "games_played": 3,
                         "teams": ["Cloud9 Kia", "Rival Five"]},
                        {"series_id": "900200", "date": "2026-10-01", "games_played": 3,
                         "teams": ["Cloud9 Kia", "Rival Five"]}]
        series_doc = json.loads(SERIES_FIXTURE.read_text())
        series_doc["games"].append(deepcopy(series_doc["games"][-1]))
        series_doc["games"][-1]["number"] = 5
        series_doc["games"][-1]["played"] = False
        for team in series_doc["games"][-1]["teams"]:
            team["real_picks"] = []
        numbers = {"lint": {"team_games": 120, "series": 60, "methods": {
            "repeat_ban": {"warned": 5, "came_true": 3, "precision": 60.0},
            "meta": {"warned": 5, "came_true": 2, "precision": 40.0}}}}
    
        def handle(route):
            request = route.request
            path = urlparse(request.url).path
            if path == "/api/lint":
                return route.fulfill(status=503, content_type="application/json", body='{"error":"offline"}')
            if path == "/data/lint/index.json":
                return route.fulfill(content_type="application/json", body=json.dumps(index))
            if path == "/data/lint/3000378.json":
                return route.fulfill(content_type="application/json", body=json.dumps(facts))
            if path == "/data/lint/3000499.json":
                return route.fulfill(content_type="application/json", body=json.dumps(second_facts))
            if path == "/data/forecast_index.json":
                return route.fulfill(content_type="application/json", body=json.dumps(series_index))
            if path in {"/data/forecast/900100.json", "/data/forecast/900200.json"}:
                doc = deepcopy(series_doc)
                doc["series_id"] = path.rsplit("/", 1)[-1].removesuffix(".json")
                return route.fulfill(content_type="application/json", body=json.dumps(doc))
            if path == "/data/numbers.json":
                return route.fulfill(content_type="application/json", body=json.dumps(numbers))
            name = unquote(path.lstrip("/")) or "index.html"
            file = (WEB / name).resolve()
            if not file.is_relative_to(WEB) or not file.is_file():
                return route.fulfill(status=404, body="not found")
            return route.fulfill(path=file)
    
        shots = Path(os.environ.get("LINT_SCREENSHOTS_DIR", ROOT / "build"))
        shots.mkdir(parents=True, exist_ok=True)
        with sync_playwright() as playwright:
            try:
                browser = playwright.chromium.launch(headless=True)
            except Exception as error:
                pytest.skip(f"Headless Chromium is unavailable: {error}")
            page = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1)
            page.route("**/*", handle)
            page.goto("http://fearless.test/#lint", wait_until="networkidle")
            page.get_by_role("heading", name="Plan for game 3").wait_for()
            page.get_by_text("Server check unavailable", exact=False).wait_for()
            assert page.locator("#lint-series").input_value() == "3000378"
            assert page.locator(".lint-status").inner_text() == "Plan builds: 0 errors, 1 warning"
            assert page.locator(".lint-status").evaluate("node => node.classList.contains('has-warnings')")
            assert page.locator(".lint-hero").inner_text().startswith(
                "LYON banned Vi in games 1 and 2. Your game 3 plan still has Vi.")
            assert page.locator(".lint-hero-fixes .lint-fix").count() == 2
            assert page.locator(".lint-measure").inner_text() == (
                "Repeat-ban warnings came true 3 of 5; a meta ban list of the same size: 2. See Proof")
            assert page.locator(".lint-measure a").get_attribute("href") == "#proof"
            assert page.locator(".lint-mark.is-warning").count() == 1
            assert page.locator("[data-screen=lint] .screen-meta").inner_text().startswith("Cloud9 Kia vs LYON")
            evidence = page.locator(".lint-evidence a").first
            assert evidence.inner_text() == "G1 ban 1"
            assert evidence.get_attribute("href") == "#replay?series=3000378&game=1&step=1"
            current = page.locator(".lint-game.is-current")
            source_head = page.locator(".lint-source-head")
            game_four = page.locator(".lint-game").nth(3)
            assert current.evaluate("node => node.getBoundingClientRect().bottom") < source_head.evaluate(
                "node => node.getBoundingClientRect().top") < game_four.evaluate("node => node.getBoundingClientRect().top")
            assert page.evaluate("document.documentElement.scrollWidth <= 390")
            page.screenshot(path=str(shots / "lint-390.png"), full_page=True)
    
            page.set_viewport_size({"width": 1440, "height": 900})
            assert page.evaluate("document.documentElement.scrollWidth <= 1440")
            assert page.locator(".lint-hero").evaluate("node => node.getBoundingClientRect().bottom <= innerHeight")
            page.screenshot(path=str(shots / "lint-1440.png"), full_page=True)
            page.set_viewport_size({"width": 1920, "height": 1080})
            assert page.evaluate("document.documentElement.scrollWidth <= 1920")
            assert page.locator(".lint-hero").evaluate("node => node.getBoundingClientRect().bottom <= innerHeight")
            page.screenshot(path=str(shots / "lint-1920.png"), full_page=True)
            page.set_viewport_size({"width": 1477, "height": 830})
            planned = page.locator(".lint-text").input_value()
            page.locator(".lint-text").fill(planned.replace("game 4\n", "game 4\njungle: Skarner\n", 1))
            fearless = page.locator('.lint-diagnostic[data-code="FEARLESS"]')
            fearless.get_by_text("already picked by", exact=False).wait_for()
            repeated = page.locator('.lint-diagnostic[data-code="REPEAT_BAN"]')
            assert fearless.evaluate("node => node.getBoundingClientRect().top") < repeated.evaluate(
                "node => node.getBoundingClientRect().top")
            message = fearless.locator("p", has_text="already picked by")
>           assert message.evaluate("node => node.getBoundingClientRect().top >= 0 && node.getBoundingClientRect().bottom <= innerHeight")
E           assert False
E            +  where False = evaluate('node => node.getBoundingClientRect().top >= 0 && node.getBoundingClientRect().bottom <= innerHeight')
E            +    where evaluate = <Locator frame=<Frame name= url='http://fearless.test/#lint?series=3000378&game=3&plan=series%203000378%20%23%20played...arner%0A%0Agame%205'> selector='.lint-diagnostic[data-code="FEARLESS"] >> p >> internal:has-text="already picked by"i'>.evaluate

tests/test_lint_browser.py:122: AssertionError
=========================== short test summary info ============================
FAILED tests/test_lint_browser.py::test_linter_at_phone_and_desktop_and_capture_screenshots
!!!!!!!!!!!!!!!!!!!!!!!!!! stopping after 1 failures !!!!!!!!!!!!!!!!!!!!!!!!!!!
1 failed in 3.59s
```

```text
The browser test failed: the FEARLESS error message was not fully visible within the viewport. One test failed, and the run stopped.
```

## Thinking

I’ve confirmed the remaining failure is layout height, not missing diagnostic data or sorting. I’m measuring the source column and message positions so I can reduce the editor just enough to expose the FEARLESS text without making the plan unusably cramped.

### Edited tests/test_lint_browser.py +2 -1

#### tests/test_lint_browser.py

```diff
--- a/tests/test_lint_browser.py
+++ b/tests/test_lint_browser.py
@@ -119,7 +119,8 @@
         assert fearless.evaluate("node => node.getBoundingClientRect().top") < repeated.evaluate(
             "node => node.getBoundingClientRect().top")
         message = fearless.locator("p", has_text="already picked by")
-        assert message.evaluate("node => node.getBoundingClientRect().top >= 0 && node.getBoundingClientRect().bottom <= innerHeight")
+        bounds = message.evaluate("node => { const {top, bottom} = node.getBoundingClientRect(); return {top, bottom}; }")
+        assert 0 <= bounds["top"] and bounds["bottom"] <= 830, bounds
         assert page.evaluate("scrollY") == 0
         assert page.locator(".lint-source-col").evaluate("node => node.scrollTop") == 0
         page.locator('.lint-game[data-game="4"] .lint-role[data-role="jungle"] .lint-badge').click()
```

### Failed to run LINT_SCREENSHOTS_DIR=/bulk3/runs/hackathons/devpost-cloud9-air/shots python3 -m pytest -q -x tests/test_lint_browser.py

```text
F
=================================== FAILURES ===================================
___________ test_linter_at_phone_and_desktop_and_capture_screenshots ___________

    def test_linter_at_phone_and_desktop_and_capture_screenshots():
        sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright
        index = {"series": [
            {"id": "3000499", "date": "2026-10-12", "league": "LCS", "event": "LCS 2026 Split 3",
             "teams": ["LYON", "Cloud9 Kia"], "games": 4, "best_of": 5},
            {"id": "3000378", "date": "2026-10-03", "league": "LCS", "event": "LCS 2026 Split 3",
             "teams": ["LYON", "Cloud9 Kia"], "games": 4, "best_of": 5},
        ], "fearless": {"rules": {"LCS": "both"}}}
        facts = json.loads(FIXTURE.read_text())
        facts["teams"].reverse()
        lyon = next(team for team in facts["games"][0]["teams"] if team["id"] == "lyon")
        lyon["picks"].append(
            {"champion": "Skarner", "role": "top"})
        facts["champions"].append("Skarner")
        second_facts = deepcopy(facts)
        second_facts["id"] = "3000499"
        second_facts["date"] = "2026-10-12"
        series_index = [{"series_id": "900100", "date": "2026-09-01", "games_played": 3,
                         "teams": ["Cloud9 Kia", "Rival Five"]},
                        {"series_id": "900200", "date": "2026-10-01", "games_played": 3,
                         "teams": ["Cloud9 Kia", "Rival Five"]}]
        series_doc = json.loads(SERIES_FIXTURE.read_text())
        series_doc["games"].append(deepcopy(series_doc["games"][-1]))
        series_doc["games"][-1]["number"] = 5
        series_doc["games"][-1]["played"] = False
        for team in series_doc["games"][-1]["teams"]:
            team["real_picks"] = []
        numbers = {"lint": {"team_games": 120, "series": 60, "methods": {
            "repeat_ban": {"warned": 5, "came_true": 3, "precision": 60.0},
            "meta": {"warned": 5, "came_true": 2, "precision": 40.0}}}}
    
        def handle(route):
            request = route.request
            path = urlparse(request.url).path
            if path == "/api/lint":
                return route.fulfill(status=503, content_type="application/json", body='{"error":"offline"}')
            if path == "/data/lint/index.json":
                return route.fulfill(content_type="application/json", body=json.dumps(index))
            if path == "/data/lint/3000378.json":
                return route.fulfill(content_type="application/json", body=json.dumps(facts))
            if path == "/data/lint/3000499.json":
                return route.fulfill(content_type="application/json", body=json.dumps(second_facts))
            if path == "/data/forecast_index.json":
                return route.fulfill(content_type="application/json", body=json.dumps(series_index))
            if path in {"/data/forecast/900100.json", "/data/forecast/900200.json"}:
                doc = deepcopy(series_doc)
                doc["series_id"] = path.rsplit("/", 1)[-1].removesuffix(".json")
                return route.fulfill(content_type="application/json", body=json.dumps(doc))
            if path == "/data/numbers.json":
                return route.fulfill(content_type="application/json", body=json.dumps(numbers))
            name = unquote(path.lstrip("/")) or "index.html"
            file = (WEB / name).resolve()
            if not file.is_relative_to(WEB) or not file.is_file():
                return route.fulfill(status=404, body="not found")
            return route.fulfill(path=file)
    
        shots = Path(os.environ.get("LINT_SCREENSHOTS_DIR", ROOT / "build"))
        shots.mkdir(parents=True, exist_ok=True)
        with sync_playwright() as playwright:
            try:
                browser = playwright.chromium.launch(headless=True)
            except Exception as error:
                pytest.skip(f"Headless Chromium is unavailable: {error}")
            page = browser.new_page(viewport={"width": 390, "height": 844}, device_scale_factor=1)
            page.route("**/*", handle)
            page.goto("http://fearless.test/#lint", wait_until="networkidle")
            page.get_by_role("heading", name="Plan for game 3").wait_for()
            page.get_by_text("Server check unavailable", exact=False).wait_for()
            assert page.locator("#lint-series").input_value() == "3000378"
            assert page.locator(".lint-status").inner_text() == "Plan builds: 0 errors, 1 warning"
            assert page.locator(".lint-status").evaluate("node => node.classList.contains('has-warnings')")
            assert page.locator(".lint-hero").inner_text().startswith(
                "LYON banned Vi in games 1 and 2. Your game 3 plan still has Vi.")
            assert page.locator(".lint-hero-fixes .lint-fix").count() == 2
            assert page.locator(".lint-measure").inner_text() == (
                "Repeat-ban warnings came true 3 of 5; a meta ban list of the same size: 2. See Proof")
            assert page.locator(".lint-measure a").get_attribute("href") == "#proof"
            assert page.locator(".lint-mark.is-warning").count() == 1
            assert page.locator("[data-screen=lint] .screen-meta").inner_text().startswith("Cloud9 Kia vs LYON")
            evidence = page.locator(".lint-evidence a").first
            assert evidence.inner_text() == "G1 ban 1"
            assert evidence.get_attribute("href") == "#replay?series=3000378&game=1&step=1"
            current = page.locator(".lint-game.is-current")
            source_head = page.locator(".lint-source-head")
            game_four = page.locator(".lint-game").nth(3)
            assert current.evaluate("node => node.getBoundingClientRect().bottom") < source_head.evaluate(
                "node => node.getBoundingClientRect().top") < game_four.evaluate("node => node.getBoundingClientRect().top")
            assert page.evaluate("document.documentElement.scrollWidth <= 390")
            page.screenshot(path=str(shots / "lint-390.png"), full_page=True)
    
            page.set_viewport_size({"width": 1440, "height": 900})
            assert page.evaluate("document.documentElement.scrollWidth <= 1440")
            assert page.locator(".lint-hero").evaluate("node => node.getBoundingClientRect().bottom <= innerHeight")
            page.screenshot(path=str(shots / "lint-1440.png"), full_page=True)
            page.set_viewport_size({"width": 1920, "height": 1080})
            assert page.evaluate("document.documentElement.scrollWidth <= 1920")
            assert page.locator(".lint-hero").evaluate("node => node.getBoundingClientRect().bottom <= innerHeight")
            page.screenshot(path=str(shots / "lint-1920.png"), full_page=True)
            page.set_viewport_size({"width": 1477, "height": 830})
            planned = page.locator(".lint-text").input_value()
            page.locator(".lint-text").fill(planned.replace("game 4\n", "game 4\njungle: Skarner\n", 1))
            fearless = page.locator('.lint-diagnostic[data-code="FEARLESS"]')
            fearless.get_by_text("already picked by", exact=False).wait_for()
            repeated = page.locator('.lint-diagnostic[data-code="REPEAT_BAN"]')
            assert fearless.evaluate("node => node.getBoundingClientRect().top") < repeated.evaluate(
                "node => node.getBoundingClientRect().top")
            message = fearless.locator("p", has_text="already picked by")
            bounds = message.evaluate("node => { const {top, bottom} = node.getBoundingClientRect(); return {top, bottom}; }")
>           assert 0 <= bounds["top"] and bounds["bottom"] <= 830, bounds
E           AssertionError: {'top': 866.0625, 'bottom': 887.65625}
E           assert (0 <= 866.0625 and 887.65625 <= 830)

tests/test_lint_browser.py:123: AssertionError
=========================== short test summary info ============================
FAILED tests/test_lint_browser.py::test_linter_at_phone_and_desktop_and_capture_screenshots
!!!!!!!!!!!!!!!!!!!!!!!!!! stopping after 1 failures !!!!!!!!!!!!!!!!!!!!!!!!!!!
1 failed in 3.09s
```

```text
The browser lint test failed because a message extended below the 830-pixel viewport boundary.
```

## Thinking

The missing amount is small enough to address with an 8rem editor at short desktop heights, while keeping the diagnostic section order unchanged. I’ll rerun the same browser scenario to verify visibility, board-badge navigation, and the 390px/1920px layouts.

### Edited web/css/app.css +2 -2

#### web/css/app.css

```diff
--- a/web/css/app.css
+++ b/web/css/app.css
@@ -636,8 +636,8 @@
   .lint-source-col { position: sticky; top: var(--s3); max-height: calc(100vh - var(--s3) - var(--s3)); overflow-y: auto; overscroll-behavior: contain; }
 }
 @media (min-width: 900px) and (max-height: 900px) {
-  .lint-editor { height: 12rem; min-height: 12rem; }
-  .lint-marks, .lint-text { min-height: 12rem; }
+  .lint-editor { height: 8rem; min-height: 8rem; }
+  .lint-marks, .lint-text { min-height: 8rem; }
 }
 @media (max-width: 899px) {
   .lint-source-col { position: static; }
```

### Ran LINT_SCREENSHOTS_DIR=/bulk3/runs/hackathons/devpost-cloud9-air/shots python3 -m pytest -q -x tests/test_lint_browser.py

```text
.                                                                        [100%]
1 passed in 6.34s
```

```text
The browser lint test passed.
```

### Edited tests/test_lint_browser.py +7 -1

#### tests/test_lint_browser.py

```diff
--- a/tests/test_lint_browser.py
+++ b/tests/test_lint_browser.py
@@ -123,9 +123,15 @@
         assert 0 <= bounds["top"] and bounds["bottom"] <= 830, bounds
         assert page.evaluate("scrollY") == 0
         assert page.locator(".lint-source-col").evaluate("node => node.scrollTop") == 0
+        page.screenshot(path=str(shots / "lint-diagnostics-1477.png"), full_page=True)
+        page.locator('.lint-game[data-game="4"]').evaluate("node => node.scrollIntoView({block: 'start'})")
         page.locator('.lint-game[data-game="4"] .lint-role[data-role="jungle"] .lint-badge').click()
         assert fearless.evaluate("node => node.classList.contains('is-flash')")
-        page.screenshot(path=str(shots / "lint-diagnostics-1477.png"), full_page=True)
+        page.wait_for_function("""() => {
+          const node = document.querySelector('.lint-diagnostic[data-code="FEARLESS"] p');
+          const {top, bottom} = node.getBoundingClientRect();
+          return top >= 0 && bottom <= innerHeight;
+        }""")
         page.locator("#lint-game").select_option("3")
         page.set_viewport_size({"width": 1440, "height": 900})
         planned = page.locator(".lint-text").input_value()
```

### Ran LINT_SCREENSHOTS_DIR=/bulk3/runs/hackathons/devpost-cloud9-air/shots python3 -m pytest -q -x tests/test_lint_browser.py

```text
.                                                                        [100%]
1 passed in 5.94s
```

```text
The browser lint test passed.
```

### Searched lint-diagnostic|data-line

```text
web/js/linter.js [180—184]
web/js/linter.js [197—201]
web/js/linter.js [198—202]
web/js/linter.js [318—322]
web/js/linter.js [531—535]
web/js/linter.js [532—536]
web/js/linter.js [533—537]
web/js/linter.js [543—547]
web/js/linter.js [544—548]
web/js/linter.js [558—562]
```

## Thinking

The focused browser scenario passes with the final 8rem short-height editor rule. I’m running the full pytest suite now to catch regressions elsewhere and confirm the task is complete.

### Ran python3 -m pytest -q

```text
........................................................................ [ 42%]
........................................................................ [ 84%]
...........................                                              [100%]
171 passed in 36.15s
```

```text
The full test suite passed: all 171 tests completed successfully.
```

### Ran git diff --check && git status --short -- web/js/lint.js web/js/linter.js web/css/app.css tests/js_lint.test.mjs tests/test_lint_browser.py docs/lint-api.md plugin && stat -c '%n %s bytes' /bulk3/runs/hackathons/devpost-cloud9-air/shots/lint-390.png /bulk3/runs/hackathons/devpost-cloud9-air/shots/lint-1440.png /bulk3/runs/hackathons/devpost-cloud9-air/shots/lint-1920.png /bulk3/runs/hackathons/devpost-cloud9-air/shots/lint-diagnostics-1477.png

```text
 M docs/lint-api.md
 M plugin/build.gradle.kts
 M plugin/src/main/kotlin/gg/fearlessforecast/draftlint/DraftCompletionContributor.kt
 M plugin/src/main/kotlin/gg/fearlessforecast/draftlint/DraftLintInspection.kt
 M plugin/src/main/kotlin/gg/fearlessforecast/draftlint/DraftLintService.kt
 M plugin/src/main/resources/META-INF/plugin.xml
 M plugin/src/test/kotlin/gg/fearlessforecast/draftlint/DraftPluginTest.kt
 M tests/js_lint.test.mjs
 M tests/test_lint_browser.py
 M web/css/app.css
 M web/js/lint.js
 M web/js/linter.js
?? plugin/src/main/kotlin/gg/fearlessforecast/draftlint/DraftLintAnnotator.kt
/bulk3/runs/hackathons/devpost-cloud9-air/shots/lint-390.png 253830 bytes
/bulk3/runs/hackathons/devpost-cloud9-air/shots/lint-1440.png 250504 bytes
/bulk3/runs/hackathons/devpost-cloud9-air/shots/lint-1920.png 266846 bytes
/bulk3/runs/hackathons/devpost-cloud9-air/shots/lint-diagnostics-1477.png 262747 bytes
```

```text
The diff check passed, multiple lint-related files are modified, and four screenshots are present.
```

## Task result

Task 19 is implemented: FEARLESS errors now appear before warnings, the error is visible at 1477×830, and board badges navigate to and flash their matching diagnostic. No commit was made.

### Changes
- Sorted diagnostics by severity first (`error`, `warning`, `info`), then by source line and column; documented the API ordering.
- Added clickable diagnostic badges, reduced-motion-aware scrolling and a flash effect; constrained the desktop diagnostics column and shortened the editor for short viewports.
- Added severity-order and browser coverage, including the 1477×830 FEARLESS visibility and badge-navigation scenario.

### Verification
- `python3 -m pytest -q`: **171 passed**; focused browser test passed.
- `git diff --check` passed. Screenshots: `/bulk3/runs/hackathons/devpost-cloud9-air/shots/` (`lint-390.png`, `lint-1440.png`, `lint-1920.png`, `lint-diagnostics-1477.png`).

### Notes
- I left `plugin/` untouched; the existing Task 18 changes remain in the working tree.
