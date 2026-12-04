# Fearless Forecast — guidelines for Junie

Project: a coaching tool for Cloud9's League of Legends staff. It forecasts the opponent's next ban/pick during a Fearless series and shows what each opponent player can still play. Read SPEC.md first; it is the source of truth.

Rules
- Python 3.12, numpy, lightgbm 3.3.x (use the native lgb.train API; pass group arrays as np.int32 numpy arrays; the sklearn wrapper is broken here). zstandard for .zst files. No pandas.
- GRID data lives OUTSIDE the repo at $DATA_DIR (default: ../stl-hackathon-2026-grid-starter, a clone of https://github.com/cloud9esports/stl-hackathon-2026-grid-starter). Never copy data, extracts, pickles or model files into git. Generated files go to build/ and web/data/ (both gitignored).
- Never leak the future: every feature for a game uses only games that started before it (plus earlier draft actions of the same game). Split by time exactly as SPEC.md says. Tune only on the validation window; the 2026 test window is touched once by backtest.
- Tests: pytest, small synthetic fixtures in tests/fixtures (hand-written, not GRID data). Run: python3 -m pytest -q.
- Web app: plain HTML/CSS/vanilla JS modules, no build step, no framework, no external CDN. Light theme. Must work at 390 px width.
- Keep functions small and named plainly. No dead code, no print debugging left behind.
