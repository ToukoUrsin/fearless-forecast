import json
import shutil
import subprocess
from pathlib import Path

import numpy as np
import pytest

from ff.export import ACTIONS, PARITY_PATH, PARITY_STATES, WEB_DATA, first_states, model_doc, parity_doc, write_json
from ff.features import build_rows

NODE = shutil.which("node")
SCRIPT = Path(__file__).parent / "js_parity.mjs"
pytestmark = pytest.mark.skipif(NODE is None, reason="node is not installed")


def js_top5(model_path, parity_path):
    out = subprocess.run([NODE, str(SCRIPT), str(model_path), str(parity_path)],
                         capture_output=True, text=True, check=True, timeout=120)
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
    assert js_top5(tmp_path / "model.json", tmp_path / "parity.json") == [s["top5"] for s in parity["states"]]


@pytest.mark.skipif(not (PARITY_PATH.exists() and (WEB_DATA / "model.json").exists()),
                    reason="run the pipeline (make all) to export the test states")
def test_js_ranks_exported_test_states_like_python():
    parity = json.loads(PARITY_PATH.read_text())
    expected = [s["top5"] for s in parity["states"]]
    assert len(expected) == PARITY_STATES and positions(parity) == set(range(ACTIONS))
    assert js_top5(WEB_DATA / "model.json", PARITY_PATH) == expected
