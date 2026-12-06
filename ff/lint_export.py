"""Export the facts the Draft Linter needs, with every pool and role snapshot cut off before its series."""
import collections
import datetime as dt
import json
from pathlib import Path

from ff.data import BAN, CLOUD9, ROOT, day_to_iso, load_all, series_games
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


def game_doc(game, champs, rules, player_roles, champ_roles):
    seq = draft_sequence(game, {name: i for i, name in enumerate(champs) if name})
    sides = draft_sides(game, seq)
    teams = []
    champ_index = {name: i for i, name in enumerate(champs) if name}
    roster_by_pick = {(row["team_id"], row["character_name"]): row for row in game.roster}
    for team_id in game.teams():
        rows = [row for row in game.roster if row["team_id"] == team_id]
        picks = [pick_doc(row, player_roles, champ_roles, champ_index) for row in rows if row["character_name"]]
        teams.append({"id": team_id, "name": game.team_name(team_id), "side": sides[team_id], "picks": picks,
                      "bans": []})
    team_docs = {team["id"]: team for team in teams}
    actions, ban_n = [], 0
    for action in seq:
        team_id = action["team"]
        team = team_docs[team_id]
        champion = action["champ"]
        if action["type"] == BAN:
            ban_n += 1
            phase = 1 if ban_n <= 6 else 2
            item = {"champion": champion, "phase": phase}
            team["bans"].append(item)
            actions.append({"team_id": team_id, "team": team["name"], "side": team["side"],
                            "type": "ban", **item})
        else:
            player = roster_by_pick.get((team_id, champion))
            pick = pick_doc(player, player_roles, champ_roles, champ_index) if player else {
                "champion": champion, "player_id": "", "player": "", "role": "flex"}
            actions.append({"team_id": team_id, "team": team["name"], "side": team["side"], "type": "pick", **pick})
    return {"number": game.number, "game_id": game.game_id, "date": day_to_iso(game.t)[:10], "teams": teams,
            "actions": actions, "fearless": rules}


def series_doc(series_id, rows, games, champs, rules):
    start = min(game.t for game in rows)
    player_roles, champ_roles = history_roles(games, champs, start)
    pools = pool_counts(games, start)
    first = rows[0]
    seen = set()
    teams = []
    for row in first.roster:
        team_id = row["team_id"]
        if team_id in seen:
            continue
        seen.add(team_id)
        roster = [item for item in first.roster if item["team_id"] == team_id]
        teams.append({"id": team_id, "name": row["team_name"],
                      "players": [player_doc(item, player_roles, pools) for item in roster]})
    league = league_of(first.event)
    return {"id": series_id, "date": day_to_iso(start)[:10], "league": league, "event": first.event,
            "champions": [name for name in champs if name],
            "teams": teams, "cloud9": next((t for t in teams if t["name"] == CLOUD9), None),
            "fearless": rules["rules"].get(league, "both"), "meta_bans": meta_bans(games, start),
            "games": [game_doc(g, champs, rules["rules"].get(league, "both"), player_roles, champ_roles)
                      for g in rows]}


def export_lint(games, champs, out_dir=WEB_LINT):
    """Write the 2026 series index and per-series lint facts. No pool or role snapshot sees its own series."""
    by_series = series_games(games)
    rules = fearless_counts(games, by_series)
    index = {"series": [], "fearless": rules}
    out_dir = Path(out_dir)
    out_dir.mkdir(parents=True, exist_ok=True)
    for series_id, rows in sorted(by_series.items(), key=lambda item: (item[1][0].t, item[0])):
        if len(rows) < 2 or year_of(rows[0].t) != 2026 or not is_2026({"event": rows[0].event}):
            continue
        doc = series_doc(series_id, rows, games, champs, rules)
        (out_dir / f"{series_id}.json").write_text(json.dumps(doc, ensure_ascii=False, indent=2) + "\n")
        index["series"].append({"id": series_id, "date": doc["date"], "league": doc["league"], "event": doc["event"],
                                "teams": [t["name"] for t in doc["teams"]], "games": len(rows)})
    (out_dir / "index.json").write_text(json.dumps(index, ensure_ascii=False, indent=2) + "\n")
    return index


def main():
    games, champs = load_all()
    export_lint(games, champs)


if __name__ == "__main__":
    main()