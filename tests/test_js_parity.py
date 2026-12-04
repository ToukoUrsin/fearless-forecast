import dataclasses
import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from ff.bans import SCORERS, suggest
from ff.export import ACTIONS, PARITY_PATH, PARITY_STATES, WEB_DATA, first_states, model_doc, parity_doc, write_json
from ff.features import build_rows, draft_sequence

NODE = shutil.which("node")
SCRIPT = Path(__file__).parent / "js_parity.mjs"
pytestmark = pytest.mark.skipif(NODE is None, reason="node is not installed")


def js_run(*args):
    out = subprocess.run([NODE, str(SCRIPT), *map(str, args)], capture_output=True, text=True, check=True, timeout=120)
    return json.loads(out.stdout)


def positions(parity):
    return {s["state"]["k"] for s in parity["states"]}


def test_js_ranks_synthetic_states_like_python(mini_games, mini_champs, tiny_model, tmp_path):
    _, history = build_rows(mini_games, mini_champs)
    doc = model_doc(tiny_model, mini_champs, history.similarity())
    states = first_states(mini_games, mini_champs, -np.inf)
    parity = parity_doc(states, tiny_model, np.array(doc["similarity"]))
    write_json(tmp_path / "model.json", doc)
    write_json(tmp_path / "parity.json", parity)
    assert len(parity["states"]) == PARITY_STATES and positions(parity) == set(range(ACTIONS))
    assert js_run(tmp_path / "model.json", tmp_path / "parity.json") == [s["top5"] for s in parity["states"]]


def test_js_suggests_the_same_bans_as_python_for_every_scorer(mini_games, mini_champs, tiny_model, tmp_path):
    _, history = build_rows(mini_games, mini_champs)
    doc = model_doc(tiny_model, mini_champs, history.similarity())
    sim = np.array(doc["similarity"])
    bans = [dataclasses.replace(s, sim=sim) for s in first_states(mini_games, mini_champs, -np.inf) if s.kind == "b"]
    write_json(tmp_path / "model.json", doc)
    write_json(tmp_path / "parity.json", parity_doc(bans, tiny_model, sim))
    expected = [{name: suggest(tiny_model, s, draft_sequence(s.game, history.index), name)[1] for name in SCORERS}
                for s in bans]
    assert len(bans) >= 6
    assert js_run(tmp_path / "model.json", tmp_path / "parity.json", json.dumps(SCORERS)) == expected


@pytest.mark.skipif(not (PARITY_PATH.exists() and (WEB_DATA / "model.json").exists()),
                    reason="run the pipeline (make all) to export the test states")
def test_js_ranks_exported_test_states_like_python():
    parity = json.loads(PARITY_PATH.read_text())
    expected = [s["top5"] for s in parity["states"]]
    assert len(expected) == PARITY_STATES and positions(parity) == set(range(ACTIONS))
    assert js_run(WEB_DATA / "model.json", PARITY_PATH) == expected
