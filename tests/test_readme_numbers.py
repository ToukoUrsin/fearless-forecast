"""Every percentage, interval and count in the README's results (and docs/forecast.md) must equal numbers.json."""
import json
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
ROWS = {"All actions": ("test", "all"), "Games 3+ of a series": ("test", "all_g3+"), "Bans": ("test", "bans"),
        "Picks": ("test", "picks"), "Actions by Cloud9 Kia's opponents": ("cloud9_opponents", "all")}
INTERVAL_ROWS = {"All actions": ("test", "all"), "Games 3+ of a series": ("test", "all_g3+"),
                 "Actions by Cloud9 Kia's opponents": ("cloud9_opponents", "all")}
BAN_ROWS = {"All teams": "all", "Cloud9 Kia": "cloud9"}
SCORER_LABELS = {"next_pick": "next pick", "all_picks": "all picks to come", "mix_0.25": "25% model",
                 "mix_0.5": "50% model", "mix_0.75": "75% model", "usual_plus_meta": "usual picks plus meta"}


def numbers():
    return json.loads((ROOT / "numbers.json").read_text())


def readme():
    return (ROOT / "README.md").read_text()


def forecast_doc():
    """The forecast's full results moved to docs/forecast.md; the README keeps one short paragraph."""
    return (ROOT / "docs" / "forecast.md").read_text()


def table_rows(text, names=ROWS, width=4):
    for line in text.splitlines():
        cells = [c.strip() for c in line.strip().strip("|").split("|")]
        if len(cells) == width and cells[0] in names:
            yield cells


def signed(x):
    return f"{x:+.1f}"


def span(lo_hi):
    return f"{lo_hi[0]:.1f}-{lo_hi[1]:.1f}"


def points(lo_hi):
    return f"{signed(lo_hi[0])} to {signed(lo_hi[1])}"


def test_readme_table_matches_numbers_json():
    rows = [r for r in table_rows(forecast_doc()) if "to" not in r[3]]
    assert len(rows) == len(ROWS)
    for name, n, model, naive in rows:
        group, key = ROWS[name]
        s = numbers()[group][key]
        assert int(n.replace(",", "")) == s["n"]
        assert float(model.rstrip("%")) == s["model"]["top5"]
        assert float(naive.rstrip("%")) == s["best_naive"]["top5"]


def test_readme_intervals_match_numbers_json():
    rows = [r for r in table_rows(forecast_doc(), INTERVAL_ROWS) if "to" in r[3]]
    assert len(rows) == len(INTERVAL_ROWS)
    for name, model, naive, diff in rows:
        group, key = INTERVAL_ROWS[name]
        ci = numbers()[group][key]["ci95"]
        assert model == f"{span(ci['model_top5'])}%"
        assert naive == f"{span(ci['best_naive_top5'])}%"
        assert diff == points(ci["difference_top5"])


def test_readme_data_counts_match_numbers_json():
    feed = numbers()["data"]["feed"]
    skipped = feed["all"]["skipped"]
    assert (f"{feed['all']['games_read']:,} games read from the feed; {skipped['fewer_than_18_actions']} skipped for "
            f"fewer than 18 draft actions and {skipped['unknown_team']} for an unknown team; "
            f"{feed['all']['games_used']:,} used. In 2026: {feed['test']['games_read']} read, "
            f"{feed['test']['games_used']} used.") in forecast_doc()


def test_readme_ban_suggestion_matches_numbers_json():
    bans = numbers()["ban_suggestion"]
    text = forecast_doc()
    rows = list(table_rows(text, BAN_ROWS, 5))
    assert len(rows) == len(BAN_ROWS)
    for name, n, ours, simple, presence in rows:
        b = bans[BAN_ROWS[name]]
        assert int(n.replace(",", "")) == b["n"]
        for cell, key in ((ours, "model"), (simple, "best_simple"), (presence, "recent_presence")):
            assert cell == f"{b[key]['rate']:.1f}% ({span(b[key]['ci95'])})"
    a, c = bans["all"], bans["cloud9"]
    assert (f"{a['difference']['points']:.1f} points (95% interval {points(a['difference']['ci95'])}) for all teams "
            f"and {c['difference']['points']:.1f} points ({points(c['difference']['ci95'])}) for Cloud9 Kia") in text
    assert (f"in our 3 on {a['real_ban_in_top3']['rate']:.1f}% of ban turns "
            f"(Cloud9 Kia: {c['real_ban_in_top3']['rate']:.1f}%)") in text


def test_readme_ban_selection_matches_numbers_json():
    selection = numbers()["ban_suggestion"]["selection"]
    rates = ", ".join(f"{SCORER_LABELS[k]} {v:.1f}%" for k, v in selection["rates"].items())
    assert f"Hit rate on {selection['n']:,} validation ban turns: {rates}." in forecast_doc()
    assert selection["chosen"] == numbers()["ban_suggestion"]["scorer"]
    if selection["chosen"] == "usual_plus_meta":
        assert "the app's suggestion is the opponent's usual picks plus the current meta" in forecast_doc()


def test_readme_reliability_line_matches_numbers_json():
    slices = numbers()["reliability"]["slices"]
    first, beyond = slices["first_bans"], slices["beyond_staples"]
    assert all(v == "wins" for s in slices.values() for v in s["verdict"].values())
    assert min(slices, key=lambda name: slices[name]["difference"]["top5"]) == "first_bans"
    text = forecast_doc()
    assert "beats the best simple ranking in every draft phase and beyond the staples" in text
    assert (f"(top 5 {first['model']['top5']:.1f}% vs {first['best_simple']['top5']:.1f}%, "
            f"{points(first['ci95']['difference']['top5'])} points)") in text
    assert (f"right in the top 5 only {beyond['model']['top5']:.1f}% of the time "
            f"(vs {beyond['best_simple']['top5']:.1f}%)") in text


def test_readme_headline_matches_numbers_json():
    text = readme()
    s = numbers()["test"]["all"]
    assert f"**{s['model']['top5']}%**" in text
    assert f"**{s['best_naive']['top5']}%**" in text
    assert f"{s['n']:,} bans and picks" in text
    assert re.search(rf"Top 1: {s['model']['top1']}%, top 3: {s['model']['top3']}%", text)


def test_readme_draft_linter_matches_numbers_json():
    lint = numbers()["lint"]
    text = readme()
    assert f"On {lint['team_games']} team-games across {lint['series']} series" in text
    labels = {"LCS": "LCS", "LEC": "LEC"}
    for league, label in labels.items():
        row = lint["fearless_counts"][league]
        assert (f"| {label} | {row['series']} | {row['games']} | {row['same_team_repeats']} | "
                f"{row['other_team_repeats']} | {row['rule']} |") in text
    names = {"repeat_ban": "REPEAT_BAN", "meta": "Meta ban list", "own_last10": "Opponent's last 10 games",
             "union": "Meta + last-10 union"}
    for key, label in names.items():
        row = lint["methods"][key]
        ci = "–".join(f"{value:.1f}" for value in row["ci95"])
        assert (f"| {label} | {row['warned']:,} | {row['came_true']:,} | {row['precision']:.1f}% | "
                f"{ci}% |") in text
    difference_labels = {"meta": "Meta ban list", "own_last10": "Opponent's last 10 games",
                         "union": "Meta + last-10 union"}
    for key, label in difference_labels.items():
        difference = lint["differences"][f"repeat_ban_vs_{key}"]
        ci = f"{difference['ci95'][0]:+.1f} to {difference['ci95'][1]:+.1f}"
        assert f"| {label} | {difference['points']:+.1f} | {ci} |" in text


def test_readme_number_is_the_gap_to_the_best_simple_list():
    lint = numbers()["lint"]
    simple = {"meta": "meta ban list", "own_last10": "opponent's last 10 games", "union": "meta + last-10 union"}
    best = max(simple, key=lambda key: lint["methods"][key]["precision"])
    gap = lint["differences"][f"repeat_ban_vs_{best}"]
    assert (f"repeat-ban warnings come true {gap['points']:+.1f} points more often than the best simple list of the same "
            f"size, the {simple[best]} (95% interval {points(gap['ci95'])})") in readme()


def test_readme_pool_runway_matches_numbers_json():
    runway = numbers()["lint"]["runway"]
    text = readme()
    assert f"on {runway['n_player_games']:,} player-games (both teams, {runway['n_series']} series, game 2+)" in text
    rows = {"POOL_RUNWAY": (runway["warned"], runway["off_pool"], runway["precision"], runway["ci95"]),
            "Smallest pool": tuple(runway["lists"]["smallest_pool"][key] for key in ("warned", "off_pool", "precision", "ci95")),
            "Latest game": tuple(runway["lists"]["latest_game"][key] for key in ("warned", "off_pool", "precision", "ci95")),
            "Not warned": tuple(runway["not_warned"][key] for key in ("n", "off_pool", "rate", "ci95"))}
    for label, (n, hits, rate, ci) in rows.items():
        assert f"| {label} | {n:,} | {hits:,} | {rate:.1f}% | {ci[0]:.1f}–{ci[1]:.1f}% |" in text, label
    latest = runway["differences"]["runway_vs_latest_game"]
    smallest = runway["differences"]["runway_vs_smallest_pool"]
    lift = runway["lift"]
    assert (f"POOL_RUNWAY minus latest game: {latest['points']:+.1f} points (95% interval {points(latest['ci95'])}); "
            f"minus smallest pool: {smallest['points']:+.1f} points ({points(smallest['ci95'])}); "
            f"warned minus not warned: {lift['points']:+.1f} points ({points(lift['ci95'])}).") in text
    if runway["warned"] < runway["min_warnings"]:
        assert "fewer than 30 warnings" in text
    elif not runway["win_shown"]:
        assert "A win over the simple lists is not shown" in text
        assert "POOL_RUNWAY" not in text.split("## Try it")[0]  # "The number" claims only real wins


def test_readme_states_lint_counts_in_one_place():
    repeat = numbers()["lint"]["methods"]["repeat_ban"]
    text = readme()
    for figure in (f"{repeat['came_true']:,}", f"{repeat['precision']:.1f}%"):
        assert len(re.findall(rf"(?<![\d.,]){re.escape(figure)}", text)) == 1, figure


def test_readme_counts_the_task_briefs():
    briefs = len(re.findall(r"^## Task ", (ROOT / "docs" / "junie-tasks.md").read_text(), re.M))
    words = {22: "twenty-two", 23: "twenty-three", 24: "twenty-four", 25: "twenty-five", 26: "twenty-six", 27: "twenty-seven",
             28: "twenty-eight", 29: "twenty-nine"}
    assert f"from {words[briefs]} task briefs" in readme()


def test_readme_links_point_at_the_live_app():
    text = readme()
    assert "**Live:** https://hk-cloud9.fly.dev" in text
    assert "https://hk-cloud9.fly.dev/downloads/draft-linter.zip" in text
    assert "Demo video: see the Devpost page" in text
    assert "VIDEO_URL_TBD" not in text



RERANK_ROWS = (("rerank", "Ban reranker (LIKELY_BAN)"), ("sheet", "Ban sheet (the series' own bans)"),
               ("forecast", "Old ban forecast (Tasks 22-28)"))


def rerank_headline(block):
    """web/js/ban-rerank.js rerankHeadline(): the sentence the board, Proof and the README share."""
    five, three = block["by_k"]["5"], block["by_k"]["3"]
    d5, d3 = five["differences"]["rerank_vs_sheet"], three["differences"]["rerank_vs_sheet"]

    def bracket(ci):
        return f"[{ci[0]:.1f}, {ci[1]:.1f}]"

    main = (f"5-name ban list: {five['lists']['rerank']['recall']:.1f}% of the opponent's real phase-1 bans vs "
            f"{five['lists']['sheet']['recall']:.1f}% for the series' own ban sheet ({signed(d5['recall_points'])} points "
            f"{bracket(d5['recall_ci95'])}, {block['team_games']:,} held-out 2026 team-games, {block['series']:,} series).")
    at3 = f"{signed(d3['recall_points'])} {bracket(d3['recall_ci95'])}"
    tie = d3["recall_ci95"][0] <= 0 <= d3["recall_ci95"][1]
    return main + (f" At 3 names they tie ({at3})." if tie else f" At 3 names: {at3} points.")


def test_readme_ban_rerank_matches_numbers_json():
    """Task 29: the ban reranker behind LIKELY_BAN against the series' own ban sheet (lint.ban_rerank)."""
    block = numbers()["lint"]["ban_rerank"]
    text = readme()
    assert rerank_headline(block) in text.split("## Try it")[0]
    flat = text.replace("–", "-")
    assert (f"On {block['team_games']:,} held-out team-games from {block['series']} series (2026 LCS and LEC games 2+, both "
            f"teams; {block['phase1_bans']:,} phase-1 bans)") in text
    for key, label in RERANK_ROWS:
        three, five = (block["by_k"][k]["lists"][key] for k in ("3", "5"))
        assert (f"| {label} | {three['recall']:.1f}% ({span(three['recall_ci95'])}%) | "
                f"{five['recall']:.1f}% ({span(five['recall_ci95'])}%) |") in flat, label
    diff = {k: block["by_k"][k]["differences"] for k in ("3", "5")}
    for key, label in (("rerank_vs_sheet", "Reranker minus sheet"), ("rerank_vs_forecast", "Reranker minus old forecast"),
                       ("forecast_vs_sheet", "Old forecast minus sheet")):
        three, five = diff["3"][key], diff["5"][key]
        assert (f"{label}: top 3 {three['recall_points']:+.1f} points (95% interval {points(three['recall_ci95'])}), "
                f"top 5 {five['recall_points']:+.1f} points ({points(five['recall_ci95'])})") in text, label
    ranks = ", ".join(f"rank {r['rank']} {r['rate']:.1f}% (n={r['n']:,})" for r in block["by_rank"])
    assert f"Held-out share of names at each rank that were banned in phase 1: {ranks}." in text
    assert "+6.5" not in text  # the task 27 forecast-vs-sheet margin is re-worded, not repeated


def test_readme_in_series_off_pool_and_pressure_match_numbers_json():
    lint = numbers()["lint"]
    text = readme()
    series = lint["in_series"]
    for key, label in (("previous_game", "Opponent's previous game only"),
                       ("all_bans", "Every earlier opponent ban, both phases")):
        row = series["methods"][key]
        assert (f"| {label} | {row['warned']:,} | {row['came_true']:,} | {row['precision']:.1f}% | "
                f"{row['ci95'][0]:.1f}–{row['ci95'][1]:.1f}% |") in text
    previous, every = (series["differences"][f"repeat_ban_vs_{key}"] for key in ("previous_game", "all_bans"))
    assert (f"REPEAT_BAN minus previous game: {previous['points']:+.1f} points (95% interval {points(previous['ci95'])}); "
            f"minus every earlier ban: {every['points']:+.1f} points ({points(every['ci95'])}).") in text
    assert all(series["shown"].values()) == ("Both intervals exclude zero" in text)
    cost = lint["off_pool_cost"]
    any_player, down = cost["any_player"], cost["down_to_one_or_zero"]
    assert (f"won {any_player['with']['hits']} of {any_player['with']['n']} ({any_player['with']['rate']:.1f}%, "
            f"{span(any_player['with']['ci95'])}%)") in text.replace("–", "-")
    assert f"a gap of {any_player['difference']['points']:+.1f} points ({points(any_player['difference']['ci95'])})" in text
    assert "That is an association, not a measured cost of the pick" in text
    assert f"{down['difference']['points']:+.1f} points ({points(down['difference']['ci95'])})" in text
    assert down["shown"] is False and "so a difference is not shown" in text
    pressure = lint["pressure"]
    one = pressure["one_left"]
    assert (f"in {one['n']} player-games where a player had exactly 1 pool champion left, that champion was banned "
            f"{one['banned']['hits']} times ({one['banned']['rate']:.1f}%, {span(one['banned']['ci95'])}%)") in text.replace("–", "-")
    zero = pressure["zero_left"]
    assert f"With 0 left, {zero['hits']} of {zero['n']} went off-pool ({zero['rate']:.1f}%" in text
    assert one["off_pool_by_ban"]["shown"] is False and "Whether the ban pushes the player off-pool is not shown" in text
