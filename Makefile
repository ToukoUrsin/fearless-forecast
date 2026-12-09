PYTHON ?= python3
DATA_DIR ?= ../stl-hackathon-2026-grid-starter
export DATA_DIR

PIPELINE = ff/__init__.py ff/data.py ff/features.py ff/metrics.py ff/roles.py

.PHONY: all data train series backtest export lint forecast-sheet ban-rerank test

all: data train series backtest export

data: build/drafts.jsonl
train: build/model.txt
series: build/series.json
backtest: build/numbers.json
export: web/data/model.json web/data/forecast_index.json

lint: data
	$(PYTHON) -m ff.lint_export
	$(PYTHON) -m ff.form_export
	$(PYTHON) -m ff.lint_backtest
	$(MAKE) forecast-sheet
	$(MAKE) ban-rerank
	$(PYTHON) -m pytest -q tests/test_ban_rerank.py tests/test_ban_rerank_parity.py tests/test_lint_export.py tests/test_form_export.py tests/test_lint_backtest.py tests/test_runway_backtest.py tests/test_series_checks.py tests/test_forecast_sheet.py tests/test_js_lint.py tests/test_server.py tests/test_lint_browser.py tests/test_web_static.py

# Task 27: the ban forecast against the coach's in-series ban sheet (lint.forecast_vs_sheet). Runs after
# ff.lint_backtest, which rewrites numbers.json's lint block; trains build/model.txt first only when it is missing.
forecast-sheet: data
	[ -f build/model.txt ] || $(PYTHON) -m ff.train
	$(PYTHON) -m ff.forecast_sheet

# Task 29: the ban reranker (lint.ban_rerank, web/data/ban_rerank.json, web/data/lint/rerank/). Runs after
# forecast-sheet, whose forecast lists (build/forecast_lists.json) it is measured against.
ban-rerank: data
	$(PYTHON) -m ff.ban_rerank

build/drafts.jsonl: ff/data.py
	rm -f $@
	$(PYTHON) -m ff.data

build/model.txt: build/drafts.jsonl $(PIPELINE) ff/train.py
	$(PYTHON) -m ff.train

build/series.json: build/model.txt $(PIPELINE) ff/train.py ff/backtest.py ff/series.py ff/series_backtest.py
	$(PYTHON) -m ff.series_backtest

build/numbers.json: build/model.txt build/series.json $(PIPELINE) ff/train.py ff/bans.py ff/backtest.py
	$(PYTHON) -m ff.backtest

web/data/model.json: build/model.txt numbers.json $(PIPELINE) ff/train.py ff/bans.py ff/export.py
	$(PYTHON) -m ff.export

web/data/forecast_index.json: build/series.json web/data/model.json ff/forecast_export.py
	$(PYTHON) -m ff.forecast_export

test:
	$(PYTHON) -m pytest -q
