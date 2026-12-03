"""Every percentage and count in the README's results table must equal numbers.json."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ROWS = {"All actions": ("test", "all"), "Games 3+ of a series": ("test", "all_g3+"), "Bans": ("test", "bans"),
        "Picks": ("test", "picks"), "Actions by Cloud9 Kia's opponents": ("cloud9_opponents", "all")}


def table_rows(text):
    for line in text.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == 4 and cells[0] in ROWS:
            yield cells


def test_readme_table_matches_numbers_json():
    numbers = json.loads((ROOT / "numbers.json").read_text())
    rows = list(table_rows((ROOT / "README.md").read_text()))
    assert len(rows) == len(ROWS)
    for name, n, model, naive in rows:
        group, key = ROWS[name]
        s = numbers[group][key]
        assert int(n.replace(",", "")) == s["n"]
        assert float(model.rstrip("%")) == s["model"]["top5"]
        assert float(naive.rstrip("%")) == s["best_naive"]["top5"]


def test_readme_headline_matches_numbers_json():
    numbers = json.loads((ROOT / "numbers.json").read_text())
    text = (ROOT / "README.md").read_text()
    s = numbers["test"]["all"]
    assert f"**{s['model']['top5']}%**" in text
    assert f"**{s['best_naive']['top5']}%**" in text
    assert f"{s['n']:,} bans and picks" in text
    assert re.search(rf"Top 1: {s['model']['top1']}%, top 3: {s['model']['top3']}%", text)
