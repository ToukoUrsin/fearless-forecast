# Qodana

JetBrains Qodana (Python Community linter, Qodana for Python 263.8792, run with `sh scripts/qodana.sh`) was run on `ff/` and `tests/` on 4 Dec 2026, at commit adcbb73, the code that is deployed.

Result: 11 problems, all of level "note" and all one inspection, PyPep8Naming: upper-case names for matrices (`X`, `P`) in ff/bans.py, ff/features.py and ff/train.py. They follow the numpy and scikit-learn convention, so they were kept. No warnings or errors. Every finding is listed in [qodana-report.json](qodana-report.json).

An earlier run at commit cc8a561 found 8 of the same notes.
