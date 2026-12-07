"""Per-game form for the Draft Linter's ban forecast (task 28): web/data/lint/form/{series_id}-{game}.json for every
game of each 2026 Cloud9 Kia series the board offers, each built from the games before that game only (the shape of
ff.export.snapshot_doc, values rounded to 4 digits), and form/index.json listing them ({series_id: [games]}).

Planning game N of a past series, the board and POST /api/lint forecast from the form as of game N, never from the
latest form in teams.json, which holds games played after it. Run by `make lint` after ff.lint_export."""
import collections
import json

from ff.data import CLOUD9, load_all, series_games
from ff.export import snapshot_doc, write_json
from ff.features import History
from ff.lint_export import WEB_LINT, is_2026, year_of

FORM_DIGITS = 4


def board_series(games):
    """The past series the Linter board offers: 2026 series with 2+ games and Cloud9 Kia in them (ff.lint_export's
    filter for its series files, narrowed to Cloud9 Kia)."""
    out = set()
    for series_id, rows in series_games(games).items():
        first = rows[0]
        if (len(rows) >= 2 and year_of(first.t) == 2026 and is_2026({"event": first.event})
                and any((first.team_name(team) or "").strip() == CLOUD9 for team in first.teams())):
            out.add(series_id)
    return out


def write_forms(games, champs, ids, out_dir=WEB_LINT, digits=FORM_DIGITS):
    """form/{series_id}-{game}.json for every game of the series in ids, each from the history before that game (the
    series' earlier games included, the game itself and everything after it left out), and form/index.json."""
    form_dir = out_dir / "form"
    form_dir.mkdir(parents=True, exist_ok=True)
    for old in form_dir.glob("*.json"):
        old.unlink()
    by_series, history = series_games(games), History(champs)
    index = collections.defaultdict(list)
    for i, game in enumerate(games):
        if game.series_id in ids:
            doc = snapshot_doc(history, games[:i], by_series[game.series_id], game, digits)
            write_json(form_dir / f"{game.series_id}-{game.number}.json", doc)
            index[game.series_id].append(game.number)
        history.update(game)
    (form_dir / "index.json").write_text(json.dumps({sid: sorted(numbers) for sid, numbers in sorted(index.items())},
                                                    indent=2) + "\n")
    return dict(index)


def main():
    games, champs = load_all()
    write_forms(games, champs, board_series(games))


if __name__ == "__main__":
    main()
