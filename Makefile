PYTHON ?= python3
DATA_DIR ?= /bulk2/runs/hackathons-pipeline/events/devpost-cloud9/data/stl-hackathon-2026-grid-starter
export DATA_DIR

PIPELINE = ff/__init__.py ff/data.py ff/features.py ff/metrics.py

.PHONY: all data train backtest export test

all: data train backtest export

data: build/drafts.jsonl
train: build/model.txt
backtest: build/numbers.json
export: web/data/model.json

build/drafts.jsonl: ff/data.py
	rm -f $@
	$(PYTHON) -m ff.data

build/model.txt: build/drafts.jsonl $(PIPELINE) ff/train.py
	$(PYTHON) -m ff.train

build/numbers.json: build/model.txt $(PIPELINE) ff/train.py ff/backtest.py
	$(PYTHON) -m ff.backtest

web/data/model.json: build/model.txt numbers.json $(PIPELINE) ff/train.py ff/export.py
	$(PYTHON) -m ff.export

test:
	$(PYTHON) -m pytest -q
