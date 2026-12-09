# Draft plan format

A `.draft` file is plain UTF-8 text. It contains one `series` header, optional comments, optional `pool` lines, and `game N` blocks. Each pick is one line with a role followed by a champion name. The five role names are `top`, `jungle`, `mid`, `bot`, and `support`; the short names `jg`, `jng`, `middle`, `adc`, `ad`, `bottom`, `sup` and `supp` read as those roles. A role line with no champion (`top:`) is a `PLAN_SYNTAX` error that says which champion is missing. A game block can also have one `bans:` line with Cloud9 Kia's bans for that game.

```text
series 3000378 # played through 2
pool Tactical: Jinx, Xayah

game 3
bans: Seraphine, Lissandra
jungle: Vi
mid: Azir

game 4
mid: Ahri
```

Blank lines are ignored. A `#` starts a comment; `# played through N` (or `series <id> played through N` without the `#`) tells the shared linter which real games in this series are already complete, so later game results cannot affect an earlier plan. The board writes this header only on Reset, a series change and "Play the next real game"; typing or pasting never adds or rewrites it, so diagnostic line numbers always match the text as typed. The linter reports source line and column positions and offers replacement lines for picks that are blocked.

Lines in played games (up to `played through N`) are real draft facts: the linter skips them and uses the real picks and bans instead, and the board marks them `# played · real draft` and puts the real pick lines back if they are edited (other lines in the block, such as comments and pool lines, stay). If the header is absent, games are treated as unplayed and the linter reports one `PLAN_SYNTAX` error on line 1 ("No series header: add 'series <id> # played through N' on line 1."), with a fix that writes the header; a header without `played through` gets a `NO_SERIES_STATE` warning instead; an edited played block gets a `PLAYED_EDIT` note. A `game N` outside the series' best-of is one `GAME_RANGE` error and its picks are ignored. Plans are limited to 200 lines and 20 KB. Champion names match regardless of case, spaces and punctuation (`ksante`, `K'Sante` and `k sante` are the same champion), and common short names work too: `MF`, `TF`, `ASol`, `Kaisa`, `Kog`, `Reksai`, `Cho`, `Velkoz`, `Khazix`, `Belveth`, `Nunu`, `Monkey King` (Wukong), `Jarvan` or `J4`, `Lee`, `Xin`, `Mundo`, `Tahm`, `Renata` and others. A name that matches nothing is an `UNKNOWN_CHAMPION` error with did-you-mean fixes, closest first (`Vii` suggests Vi).

## Pool lines

`pool <player>: Champion, Champion, ...` on any line adds champions to that Cloud9 Kia player's pool, for example scrim champions the stage data does not show:

```text
pool Tactical: Jinx, Xayah, Kai'Sa
```

The built-in pools are every stage game in the data before the series (2+ games counts as pool). Listed champions count toward the player's pool runway (`POOL_RUNWAY`) and are offered first in swap fixes. Player and champion names match regardless of case and punctuation; an unknown name is a `PLAN_SYNTAX` error with a did-you-mean fix.

## Bans lines

`bans: Champion, Champion, ...` (or `ban:`) inside a game block lists Cloud9 Kia's bans for that game. The opponent's bans in played games come from the data. The checks:

- `WASTED_BAN` (warning): the champion is already out of the series for the opponent, because either team picked it in an earlier game or the plan picks it in an earlier game. Fearless keeps it out, so the ban takes nothing away. Fixes swap in an opponent player's open pool champion, last pool champions first, labelled like "Ban <champion> instead (<team>'s <role> <player>, N games, last pool champion)".
- `DUPLICATE_BAN` (error): the same champion twice on the line; the fix removes the second one.
- `UNKNOWN_CHAMPION` (error): a name that matches no champion, with did-you-mean fixes.
- `TOO_MANY_BANS` (error): more than 5 bans in one game.
- `BAN_PICK` (error): the game's plan both bans and picks the champion.
- `PRESSURE_BAN` (info): an opponent player has 1 pool champion left for that game (pool: 2+ stage games before the series, minus Fearless burns from both teams and the plan, minus Cloud9 Kia's repeat bans). The message reads "Ban <champion> in game N: <team>'s <role> <player> has 1 pool champion left for game N, <champion> (K games)." and says which pool champions are used or banned. The fix adds it to the game's bans line, or writes a `bans:` line under the game header. A player with 0 left gets a note without a fix. When numbers.json has enough cases, the message ends with the measured rates (see [lint-api.md](lint-api.md)).

## Upcoming series

`series next vs <team>` plans a series that has not been played yet, against any LCS or LEC team with 2026 data (`series next vs LYON`, `series next vs Team Liquid Alienware bo3`; best-of-five unless `bo3` is written). Team names match regardless of case and punctuation, a prefix of 3+ letters is enough, and team tags work (`G2`, `FNC`, `TL`, `KC`, `MKOI`); an unknown name is a `PLAN_SERIES` error with a did-you-mean fix when a team name is close ("No 2026 team called LYNO; did you mean LYON?"), and without one when none is ("No 2026 team called T1."). No game is played, so there is no played-through header and no `NO_SERIES_STATE` warning. Both teams' pools are every stage game in the data, the opponent's lineup is the one from its latest 2026 game, and every check above runs on the plan, including `PRESSURE_BAN`. The board's "Next series vs" select writes this header.

## Matchday: games recorded by hand

During a series the data lags behind the stage. Type in the games already played and the checks treat them like real games: their picks burn champions under Fearless (`FEARLESS`), the opponent's bans count toward `REPEAT_BAN`, and both teams' picks count toward `POOL_RUNWAY` and `PRESSURE_BAN` in the games still to plan. It works in any plan, an upcoming series (`series next vs LYON`) or a real one whose data stops before the game just played.

```text
series next vs LYON # played through 1

game 1 # played
bans: Ahri, Kalista, Nautilus
LYON bans: Vi, Seraphine, Rakan, phase 2: Lulu, Jax
top: Renekton
jungle: Viego
mid: Azir
LYON picks: Orianna, K'Sante, Xin Zhao, Ezreal, Braum

game 2
jungle: Vi
```

- `game N # played` (or `game N played`) marks a game as played. In an upcoming series, `played through N` on the header also marks games 1 to N. In a real series, only games after the data's last game can be recorded; earlier games come from the data.
- Cloud9 Kia's side is written as in a plan: role lines for its picks (so each pick has its player) and `bans:` for its bans.
- `<team> bans: ...` lists the opponent's bans in pick order. The first 3 are phase 1 and the rest phase 2; `phase 2:` inside the list starts phase 2 early, and `none` or `-` holds a skipped slot. `<team> picks: ...` lists the opponent's picks. The team is the opponent's name (any case, a 3+ letter prefix, or its initials such as `TL`), or `opponent`/`them`. An empty list is allowed while the draft is still being typed in, but it is a `RECORD_INCOMPLETE` warning on that line ("LYON's bans for game 1 are empty: repeat-ban checks cannot use this game. Type them after 'LYON bans:' (the first 3 are phase 1)."), as is a played game with no `<team> bans:` line at all; the warning's range is right after the colon, where the champions go.
- Recorded games are checked as drafts: an unknown champion or team is an error with did-you-mean fixes; a champion banned or picked twice in the game (`DUPLICATE_BAN`, `DUPLICATE_PICK`), banned and picked (`BAN_PICK`), a sixth ban (`TOO_MANY_BANS`), the same role twice (`DUPLICATE_ROLE`) or a Fearless repeat of an earlier game (`FEARLESS`) are errors.
- Games are recorded in order: `game 3 # played` with game 2 neither in the data nor recorded is a `PLAYED_GAP` error. A team line in a game that is not played is a `PLAN_SYNTAX` error ("LYON bans count only in a played game: write 'game 2 # played' on its header.").
- `series next vs LYON played through 1` (no `#`) works too; the suffix is never read as part of the team name.

On the board, typing a `series next vs <team>` header over a past series opens that upcoming series with the typed plan (and a past series id typed over an upcoming one opens that series). The game after the last played one has a "Record game N" button: it writes `game N # played`, empty `<team> bans:` and `<team> picks:` lines and the played-through header, puts the cursor on the bans line and moves the plan to game N+1. Recorded games show on the board as "Played · recorded by hand" and stay editable.

A `played through N` header larger than the series' real games and the games recorded by hand (for example 5 on a 4-game series with no game 5 recorded, or any N on an upcoming series with no recorded games) is a `PLAYED_THROUGH` error with a fix to the real count; until it is fixed the linter reads the plan as played through the real and recorded games.
