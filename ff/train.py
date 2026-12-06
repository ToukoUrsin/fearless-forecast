"""Fixed time splits from SPEC.md, settings and ban scorer chosen on validation, final model retrained on
train+validation."""
import json

import lightgbm as lgb
import numpy as np

from ff.bans import SCORERS, ban_turns, choose_scorer
from ff.data import BUILD, load_all, to_days
from ff.features import build_rows
from ff.metrics import hit_rates, shortlist_counts

TRAIN_START = to_days("2025-04-01T00:00:00Z")
VALIDATION_START = to_days("2025-08-01T00:00:00Z")
TEST_START = to_days("2026-01-01T00:00:00Z")
NUM_LEAVES = (15, 31, 63)
LEARNING_RATE = 0.05
MAX_ROUNDS = 600
EARLY_STOPPING = 40
MIN_ROUNDS = 50
PARAMS = {"objective": "lambdarank", "learning_rate": LEARNING_RATE, "min_data_in_leaf": 50,
          "bagging_fraction": 0.8, "bagging_freq": 1, "feature_fraction": 0.8, "verbose": -1,
          "num_threads": 8, "seed": 0, "deterministic": True}
MODEL_PATH = BUILD / "model.txt"
VALIDATION_MODEL_PATH = BUILD / "validation_model.txt"
SETTINGS_PATH = BUILD / "settings.json"


def split_of(t):
    if t < VALIDATION_START:
        return "train"
    return "validation" if t < TEST_START else "test"


def rows_in(rows, *splits):
    return [r for r in rows if split_of(r.t) in splits]


def dataset(rows):
    X = np.concatenate([r.X for r in rows])
    y = np.concatenate([(r.shortlist == r.target).astype(np.float32) for r in rows])
    group = np.array([len(r.shortlist) for r in rows], np.int32)
    return lgb.Dataset(X, y, group=group, free_raw_data=False)


def predict(model, rows, num_iteration=None):
    """Model scores over each row's shortlist."""
    scores = model.predict(np.concatenate([r.X for r in rows]), num_iteration=num_iteration)
    return np.split(scores, np.cumsum([len(r.shortlist) for r in rows])[:-1])


def model_counts(model, rows, num_iteration=None):
    return [shortlist_counts(s, r.shortlist, r.target) for s, r in zip(predict(model, rows, num_iteration), rows)]


def fit_candidate(num_leaves, train_rows, validation_rows):
    params = {**PARAMS, "num_leaves": num_leaves, "metric": "ndcg", "eval_at": [5]}
    model = lgb.train(params, dataset(train_rows), MAX_ROUNDS, valid_sets=[dataset(validation_rows)],
                      callbacks=[lgb.early_stopping(EARLY_STOPPING, verbose=False)])
    rates = hit_rates(model_counts(model, validation_rows, model.best_iteration))
    return {"num_leaves": num_leaves, "best_iteration": model.best_iteration, **rates}


def choose_settings(train_rows, validation_rows):
    """num_leaves with the best validation top-5 hit rate; iterations from early stopping on NDCG@5."""
    tried = [fit_candidate(n, train_rows, validation_rows) for n in NUM_LEAVES]
    best = max(tried, key=lambda c: c["top5"])
    return {"num_leaves": best["num_leaves"], "learning_rate": LEARNING_RATE,
            "iterations": max(best["best_iteration"], MIN_ROUNDS), "validation": tried}


def fit_final(rows, settings):
    params = {**PARAMS, "num_leaves": settings["num_leaves"], "learning_rate": settings["learning_rate"]}
    return lgb.train(params, dataset(rows), settings["iterations"])


def validation_model(train_rows, settings):
    """The settings search's model for the chosen num_leaves: training months only, its early-stopped rounds."""
    chosen = next(c for c in settings["validation"] if c["num_leaves"] == settings["num_leaves"])
    return fit_final(train_rows, {**settings, "iterations": chosen["best_iteration"]})


def choose_ban_scorer(games, champs, model):
    """Every ban scorer on every ban turn of a validation game, and the one with the best hit rate."""
    turns = []

    def visit(history, game, states):
        turns.extend(ban_turns(model, history, game, states, SCORERS))

    build_rows(games, champs, VALIDATION_START, TEST_START, visit=visit)
    return choose_scorer(turns)


def main():
    games, champs = load_all()
    rows, _ = build_rows(games, champs, TRAIN_START, TEST_START)
    settings = choose_settings(rows_in(rows, "train"), rows_in(rows, "validation"))
    model = validation_model(rows_in(rows, "train"), settings)
    settings["ban_selection"] = choose_ban_scorer(games, champs, model)
    MODEL_PATH.parent.mkdir(parents=True, exist_ok=True)
    model.save_model(str(VALIDATION_MODEL_PATH))
    fit_final(rows, settings).save_model(str(MODEL_PATH))
    SETTINGS_PATH.write_text(json.dumps(settings, indent=2))


if __name__ == "__main__":
    main()
