"""Task 24 screenshots and facts: / at 1440 and 390 px, the default board's POOL_RUNWAY diagnostic with its swaps, and the
same plan through POST /api/lint. Run from the repo root after the build (web/data present):
    python scripts/t24_shots.py OUT_DIR
Writes OUT_DIR/*.png and OUT_DIR/report.json (failed requests per load, diagnostics, API output, Proof's runway text)."""
import json
import os
import re
import socket
import subprocess
import sys
import time
import urllib.request

from playwright.sync_api import sync_playwright

OUT = sys.argv[1] if len(sys.argv) > 1 else "build/t24_shots"
PORT = int(os.environ.get("SHOTS_PORT", "8765"))
BASE = f"http://127.0.0.1:{PORT}/"


def watch(page, sink):
    page.on("response", lambda res: res.status >= 400 and sink.append(f"{res.status} {res.url}"))
    page.on("requestfailed", lambda req: sink.append(f"failed {req.url} {req.failure}"))
    page.on("console", lambda msg: msg.type == "error" and sink.append(f"console {msg.text}"))


def api(series, plan):
    request = urllib.request.Request(BASE + "api/lint", data=json.dumps({"series": series, "plan": plan}).encode(),
                                     headers={"Content-Type": "application/json"}, method="POST")
    return json.loads(urllib.request.urlopen(request).read())


def diagnostics(page):
    return page.locator(".lint-diagnostic").evaluate_all("""nodes => nodes.map(node => ({
        code: node.dataset.code || null, line: node.dataset.line || null, text: node.innerText,
        fixes: [...node.querySelectorAll('.lint-fix')].map(fix => fix.innerText)}))""")


def open_board(browser, width, height, sink):
    page = browser.new_context(viewport={"width": width, "height": height}, device_scale_factor=1).new_page()
    watch(page, sink)
    page.goto(BASE, wait_until="networkidle")
    page.locator(".lint-game").first.wait_for()
    page.wait_for_timeout(2000)
    return page


def main():
    os.makedirs(OUT, exist_ok=True)
    server = subprocess.Popen(["node", "deploy/server.mjs"], env={**os.environ, "PORT": str(PORT)})
    report = {"loads": {}}
    try:
        for _ in range(100):
            try:
                socket.create_connection(("127.0.0.1", PORT), timeout=0.2).close()
                break
            except OSError:
                time.sleep(0.1)
        with sync_playwright() as playwright:
            browser = playwright.chromium.launch(headless=True)
            for width, height in ((1440, 900), (390, 844)):
                sink = []
                page = open_board(browser, width, height, sink)
                report["loads"][f"/@{width}"] = list(sink)
                report[f"scroll_width_{width}"] = page.evaluate("document.documentElement.scrollWidth")
                page.screenshot(path=f"{OUT}/home-{width}.png", full_page=True)
                page.context.close()
            sink = []
            page = open_board(browser, 1440, 900, sink)
            plan = page.locator(".lint-text, textarea").first.input_value()
            series = re.search(r"series (\d+)", plan).group(1)
            report["default_plan"] = plan
            report["default_board_diagnostics"] = diagnostics(page)
            report["default_api_diagnostics"] = api(series, plan)["diagnostics"]
            runway = page.locator('.lint-diagnostic[data-code="POOL_RUNWAY"]')
            if runway.count():
                runway.first.scroll_into_view_if_needed()
                page.wait_for_timeout(300)
                runway.first.screenshot(path=f"{OUT}/pool-runway-diagnostic-1440.png")
                page.locator(".lint-source-col").screenshot(path=f"{OUT}/pool-runway-diagnostics-column-1440.png")
            page.evaluate("location.hash = '#proof'")
            page.locator(".proof-runway").wait_for()
            report["proof_runway"] = page.locator(".proof-runway").inner_text()
            page.locator(".proof-runway").screenshot(path=f"{OUT}/proof-runway-1440.png")
            report["loads"]["proof"] = list(sink)
            browser.close()
    finally:
        server.terminate()
        server.wait(timeout=10)
        with open(f"{OUT}/report.json", "w") as handle:
            json.dump(report, handle, indent=2)


if __name__ == "__main__":
    main()
