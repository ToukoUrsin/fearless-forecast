"""Task 29: the board's reranker (web/js/ban-rerank.js) gives the same top 5 as ff/ban_rerank.py on held-out 2026
team-games, rebuilt the way the board builds them (facts file + rerank table, played through the game before)."""
import json
import shutil
import subprocess
from pathlib import Path

import pytest

from ff.ban_rerank import PARITY_PATH, WEB_MODEL, WEB_TABLES

ROOT = Path(__file__).resolve().parents[1]
NODE = shutil.which("node")
SCRIPT = Path(__file__).parent / "ban_rerank_parity.mjs"
FIXTURE = Path(__file__).parent / "fixtures" / "ban_rerank_parity.json"
MIN_SAME = 0.99
pytestmark = pytest.mark.skipif(NODE is None or not WEB_MODEL.exists() or not WEB_TABLES.is_dir(),
                                reason="needs node and the built reranker (make ban-rerank)")


def js_tables(parity):
    out = subprocess.run([NODE, str(SCRIPT), "tables", WEB_MODEL, WEB_TABLES.parent, parity],
                         capture_output=True, text=True, check=True, timeout=600)
    return json.loads(out.stdout)


def test_js_matches_python_on_the_held_out_team_games():
    if not PARITY_PATH.exists():
        pytest.skip("build/ban_rerank_parity.json is missing")
    result = js_tables(PARITY_PATH)
    assert result["total"] >= 400 and result["missing"] == 0, result
    assert result["same"] / result["total"] >= MIN_SAME, result


def test_committed_fixture_still_matches():
    """tests/fixtures/ban_rerank_parity.json: series and team ids, game numbers and top-5 names only."""
    rows = json.loads(FIXTURE.read_text())
    assert rows and set(rows[0]) == {"series", "game", "team", "top"}
    result = js_tables(FIXTURE)
    assert result["missing"] == 0, result
    assert result["same"] / result["total"] >= MIN_SAME, result
