"""Export the facts the Draft Linter needs, with every pool and role snapshot cut off before its series."""
import collections
import datetime as dt
import json
from pathlib import Path

from ff.data import BAN, CLOUD9, ROOT, data_dir, day_to_iso, load_all, load_game_rows, series_games
from ff.features import draft_sequence, draft_sides
from ff.roles import NO_ROLE, infer_roles

ROLE_NAMES = ("top", "jungle", "mid", "bot", "support")
WINDOW_DAYS = 21
META_TOP = 10
WEB_LINT = ROOT / "web" / "data" / "lint"


def year_of(days):
    return dt.datetime.fromtimestamp(days * 86400, dt.timezone.utc).year


def is_2026(series):
    return "2026" in series.get("event", "")


def league_of(event):
    return event.split()[0] if event else "Unknown"


def role_label(role):
    return ROLE_NAMES[role] if 0 <= role < len(ROLE_NAMES) else "flex"


def history_roles(games, champs, before):
    """Infer player and champion roles from lineups strictly earlier than the series being exported."""
    index = {name: i for i, name in enumerate(champs) if name}
    lineups = []
    for game in games:
        if game.t >= before:
            break
        by_team = collections.defaultdict(list)
        for row in game.roster:
            if row["character_name"] in index:
                by_team[row["team_id"]].append(row)
        for rows in by_team.values():
            if len(rows) == 5:
                lineups.append(([row["player_id"] for row in rows],
                                [index[row["character_name"]] for row in rows]))
    return infer_roles(lineups, len(champs))


def pool_counts(games, before):
    pools = collections.defaultdict(collections.Counter)
    for game in games:
        if game.t >= before:
            break
        for row in game.roster:
            if row["character_name"]:
                pools[row["player_id"]][row["character_name"]] += 1
    return pools


def pool_years(games, before):
    """The first and last year of the stage games every pool and role count is built from (all before the series)."""
    years = [year_of(game.t) for game in games if game.t < before]
    return {"from": min(years), "to": max(years)} if years else None


def champion_role_counts(games, before, player_roles, year=None):
    """{champion: {role: games}} from stage games before the series (only those of `year` when given); each pick takes
    its player's inferred role."""
    counts = collections.defaultdict(collections.Counter)
    for game in games:
        if game.t >= before:
            break
        if year is not None and year_of(game.t) != year:
            continue
        for row in game.roster:
            role = player_roles.get(row["player_id"], NO_ROLE)
            if row["character_name"] and role != NO_ROLE:
                counts[row["character_name"]][role_label(role)] += 1
    return {champ: dict(sorted(roles.items())) for champ, roles in sorted(counts.items())}


def meta_bans(games, before):
    counts = collections.Counter()
    for game in games:
        if game.t >= before:
            break
        if before - game.t > WINDOW_DAYS:
            continue
        counts.update(a["champ"] for a in game.actions if a["type"] == BAN and a.get("champ"))
    return [{"champion": champ, "games": n} for champ, n in
            sorted(counts.items(), key=lambda item: (-item[1], item[0]))[:META_TOP]]


def fearless_counts(games, by_series):
    """Count cross-team repeat picks; their presence identifies leagues where Fearless is team-only."""
    counts = collections.defaultdict(lambda: {"series": 0, "games": 0, "same_team_repeats": 0,
                                               "other_team_repeats": 0})
    for series_id, rows in by_series.items():
        if len(rows) < 2 or year_of(rows[0].t) != 2026:
            continue
        league = league_of(rows[0].event)
        stats = counts[league]
        stats["series"] += 1
        stats["games"] += len(rows)
        prior = {}
        for game in rows:
            for row in game.roster:
                champ = row["character_name"]
                if not champ:
                    continue
                if champ in prior:
                    key = "same_team_repeats" if prior[champ] == row["team_id"] else "other_team_repeats"
                    stats[key] += 1
            for row in game.roster:
                champ = row["character_name"]
                if champ:
                    prior[champ] = row["team_id"]
    rules = {league: ("own" if stats["other_team_repeats"] else "both") for league, stats in counts.items()}
    return {"counts": {league: {**stats, "rule": rules[league]} for league, stats in sorted(counts.items())},
            "rules": rules}


HABIT_TOP = 5


def phase1_team_bans(game, team_id):
    """team_id's bans among the first six bans of the game (phase 1)."""
    out, seen = [], 0
    for action in game.actions:
        if action["type"] != BAN:
            continue
        seen += 1
        if seen <= 6 and action["team"] == team_id and action.get("champ"):
            out.append(action["champ"])
    return out


def ban_habit(by_series, team_id, before, year):
    """The team's phase-1 bans by game number in its series of `year` played before `before` (never the series itself):
    {series, by_game: [{game, games, bans: [{champion, count}]}]}, the most frequent first."""
    counts = collections.defaultdict(collections.Counter)
    played = collections.Counter()
    seen = set()
    for series_id, rows in by_series.items():
        for game in rows:
            if game.t >= before or year_of(game.t) != year or team_id not in game.teams():
                continue
            seen.add(series_id)
            played[game.number] += 1
            counts[game.number].update(set(phase1_team_bans(game, team_id)))
    return {"series": len(seen), "by_game": [
        {"game": number, "games": played[number],
         "bans": [{"champion": champ, "count": n} for champ, n in
                  sorted(counts[number].items(), key=lambda item: (-item[1], item[0]))[:HABIT_TOP]]}
        for number in sorted(played)]}


def next_doc(games, champs, rules, by_series):
    """Facts for an upcoming series: every team with 2026 games, its latest lineup, pools from every stage game in the
    data, and its phase-1 ban habit by game number in its 2026 series. The board and /api/lint pair Cloud9 Kia with one
    of them (lint.js nextSeriesFacts)."""
    end = max(game.t for game in games) + 1e-6
    player_roles, _ = history_roles(games, champs, end)
    pools = pool_counts(games, end)
    latest = {}
    series_of = collections.defaultdict(set)
    for game in games:
        if year_of(game.t) != 2026:
            continue
        for team_id in game.teams():
            name = game.team_name(team_id)
            latest[name] = (game, team_id)
            series_of[name].add(game.series_id)
    teams = []
    for name, (game, team_id) in sorted(latest.items(), key=lambda item: (league_of(item[1][0].event), item[0].lower())):
        roster = [row for row in game.roster if row["team_id"] == team_id]
        teams.append({"id": team_id, "name": name, "league": league_of(game.event), "series": len(series_of[name]),
                      "last_game": day_to_iso(game.t)[:10],
                      "players": [player_doc(row, player_roles, pools) for row in roster],
                      "habit": ban_habit(by_series, team_id, end, 2026)})
    cloud9 = next((team for team in teams if team["name"] == CLOUD9), None)
    return {"id": "next", "date": day_to_iso(end)[:10], "league": cloud9["league"] if cloud9 else "LCS",
            "champions": [name for name in champs if name], "fearless": rules["rules"].get("LCS", "both"),
            "meta_bans": meta_bans(games, end), "pool_years": pool_years(games, end),
            "champion_roles": champion_role_counts(games, end, player_roles),
            "role_meta": {"year": 2026, "counts": champion_role_counts(games, end, player_roles, 2026)},
            "cloud9": cloud9["id"] if cloud9 else None, "teams": teams}


def player_doc(row, roles, pools):
    role = roles.get(row["player_id"], NO_ROLE)
    counts = pools[row["player_id"]]
    pool = [{"champion": champ, "games": n} for champ, n in sorted(counts.items(), key=lambda item: (-item[1], item[0]))]
    return {"id": row["player_id"], "name": row["player_name"], "role": role_label(role), "pool": pool}


def pick_doc(row, player_roles, champ_roles, champ_index):
    champ = row["character_name"]
    player_role = player_roles.get(row["player_id"], NO_ROLE)
    main_role = int(champ_roles[champ_index[champ]])
    role = player_role if player_role != NO_ROLE else main_role
    return {"champion": champ, "player_id": row["player_id"], "player": row["player_name"],
            "role": role_label(role)}


def game_doc(game, champs, rules, player_roles, champ_roles, game_rows):
    seq = draft_sequence(game, {name: i for i, name in enumerate(champs) if name})
    sides = draft_sides(game, seq)
    teams = []
    champ_index = {name: i for i, name in enumerate(champs) if name}
    roster_by_pick = {(row["team_id"], row["character_name"]): row for row in game.roster}
    game_teams = game.teams()
    c9_id = next((team_id for team_id in game_teams if game.team_name(team_id) == CLOUD9), game_teams[0])
    ordered_teams = [c9_id, *(team_id for team_id in game_teams if team_id != c9_id)]
    for team_id in ordered_teams:
        rows = [row for row in game.roster if row["team_id"] == team_id]
        picks = [pick_doc(row, player_roles, champ_roles, champ_index) for row in rows if row["character_name"]]
        teams.append({"id": team_id, "name": game.team_name(team_id), "side": sides[team_id], "picks": picks,
                      "bans": []})
    team_docs = {team["id"]: team for team in teams}
    actions, ban_n = [], 0
    for step, action in enumerate(seq, 1):
        team_id = action["team"]
        team = team_docs[team_id]
        champion = action["champ"]
        if action["type"] == BAN:
            ban_n += 1
            phase = 1 if ban_n <= 6 else 2
            item = {"champion": champion, "phase": phase, "ban": ban_n, "step": step}
            team["bans"].append(item)
            actions.append({"team_id": team_id, "team": team["name"], "side": team["side"],
                            "type": "ban", **item})
        else:
            player = roster_by_pick.get((team_id, champion))
            pick = pick_doc(player, player_roles, champ_roles, champ_index) if player else {
                "champion": champion, "player_id": "", "player": "", "role": "flex"}
            actions.append({"team_id": team_id, "team": team["name"], "side": team["side"], "type": "pick", "step": step, **pick})
    winner = game_rows.get(game.game_id, {}).get("winner_team_id")
    return {"number": game.number, "game_id": game.game_id, "date": day_to_iso(game.t)[:10], "winner": winner or None, "teams": teams,
            "actions": actions, "fearless": rules}


def series_score(rows, game_rows):
    first = rows[0]
    teams = first.teams()
    c9 = next((team_id for team_id in teams if first.team_name(team_id) == CLOUD9), teams[0])
    opponent = next((team_id for team_id in teams if team_id != c9), None)
    score = {c9: 0, opponent: 0}
    for game in rows:
        winner = game_rows.get(game.game_id, {}).get("winner_team_id")
        if winner in score:
            score[winner] += 1
    return c9, opponent, score


def series_best_of(rows, game_rows, score):
    for game in rows:
        metadata = game_rows.get(game.game_id, {})
        for field in ("best_of", "series_best_of", "format_best_of"):
            try:
                value = int(metadata.get(field, ""))
            except (TypeError, ValueError):
                continue
            if value in (3, 5):
                return value
    wins = max(score.values(), default=0)
    if wins >= 3:
        return 5
    if wins >= 2:
        return 3
    return 3 if len(rows) <= 3 else 5


def series_doc(series_id, rows, games, champs, rules, game_rows, by_series=None):
    start = min(game.t for game in rows)
    player_roles, champ_roles = history_roles(games, champs, start)
    pools = pool_counts(games, start)
    first = rows[0]
    c9_id, opponent_id, score = series_score(rows, game_rows)
    teams = []
    for team_id in (c9_id, opponent_id):
        if not team_id:
            continue
        row = next(item for item in first.roster if item["team_id"] == team_id)
        roster = [item for item in first.roster if item["team_id"] == team_id]
        teams.append({"id": team_id, "name": row["team_name"],
                      "players": [player_doc(item, player_roles, pools) for item in roster]})
    league = league_of(first.event)
    best_of = series_best_of(rows, game_rows, score)
    return {"id": series_id, "date": day_to_iso(start)[:10], "league": league, "event": first.event,
            "best_of": best_of, "score": {"cloud9": score.get(c9_id, 0), "opponent": score.get(opponent_id, 0)},
            "champions": [name for name in champs if name],
            "teams": teams, "cloud9": next((t for t in teams if t["name"] == CLOUD9), None),
            "fearless": rules["rules"].get(league, "both"), "meta_bans": meta_bans(games, start),
            "pool_years": pool_years(games, start), "champion_roles": champion_role_counts(games, start, player_roles),
            "role_meta": {"year": year_of(start), "counts": champion_role_counts(games, start, player_roles, year_of(start))},
            "opponent_habit": ban_habit(by_series or series_games(games), opponent_id, start, year_of(start)) if opponent_id else None,
            "games": [game_doc(g, champs, rules["rules"].get(league, "both"), player_roles, champ_roles, game_rows)
                      for g in rows]}


def export_lint(games, champs, out_dir=WEB_LINT, game_rows=None):
    """Write the 2026 series index and per-series lint facts. No pool or role snapshot sees its own series."""
    by_series = series_games(games)
    rules = fearless_counts(games, by_series)
    index = {"series": [], "fearless": rules}
    game_rows = game_rows or {}
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for series_id, rows in sorted(by_series.items(), key=lambda item: (item[1][0].t, item[0])):
        if len(rows) < 2 or year_of(rows[0].t) != 2026 or not is_2026({"event": rows[0].event}):
            continue
        doc = series_doc(series_id, rows, games, champs, rules, game_rows, by_series)
        (out_dir / f"{series_id}.json").write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n")
        index["series"].append({"id": series_id, "date": doc["date"], "league": doc["league"], "event": doc["event"],
                                "teams": [t["name"] for t in doc["teams"]], "games": len(rows), "best_of": doc["best_of"],
                                "score": doc["score"]})
    nxt = next_doc(games, champs, rules, by_series)
    (out_dir / "next.json").write_text(json.dumps(nxt, ensure_ascii=False, indent=2) + "\n")
    index["next"] = [{"id": team["id"], "name": team["name"], "league": team["league"], "series": team["series"]}
                     for team in nxt["teams"] if team["id"] != nxt["cloud9"]] if nxt["cloud9"] else []
    (out_dir / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n")
    return index


def main():
    games, champs = load_all()
    export_lint(games, champs, game_rows=load_game_rows(data_dir()))


if __name__ == "__main__":
    main()