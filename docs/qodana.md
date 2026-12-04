# Qodana

JetBrains Qodana (Python Community linter, `jetbrains/qodana-python-community:2025.3`, run with `sh scripts/qodana.sh`) was run on `ff/` and `tests/` on 4 Dec 2026, at commit cc8a561.

Result: 8 problems, all of level "note" and all one inspection, PyPep8Naming: upper-case names for matrices (`X`, `P`) in ff/bans.py, ff/features.py and ff/train.py. They follow the numpy and scikit-learn convention, so they were kept. No warnings or errors.
