#!/bin/sh
# Full rebuild + tests on a clean machine: fetch the public GRID starter data, install pinned deps, run the pipeline.
set -e
GRID=${GRID:-/tmp/grid}
[ -d "$GRID/lol" ] || git clone -q --depth 1 https://github.com/cloud9esports/stl-hackathon-2026-grid-starter "$GRID"
[ -x /tmp/v/bin/python ] || { python3 -m venv /tmp/v && /tmp/v/bin/pip install -q -r requirements.txt; }
make PYTHON=/tmp/v/bin/python DATA_DIR="$GRID" ${1:-all lint}
/tmp/v/bin/python -m pytest -q
