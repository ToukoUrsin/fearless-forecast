# Draft plan format

A `.draft` file is plain UTF-8 text. It contains one `series` header, optional comments, optional `pool` lines, and `game N` blocks. Each pick is one line with a role followed by a champion name. The five role names are `top`, `jungle`, `mid`, `bot`, and `support`.

```text
series 3000378 # played through 2
pool Zven: Xayah, Varus

game 3
jungle: Vi
mid: Seraphine

game 4
mid: Ahri
```

Blank lines are ignored. A `#` starts a comment; `# played through N` (or `series <id> played through N` without the `#`) tells the shared linter which real games in this series are already complete, so later game results cannot affect an earlier plan. The board writes this header only on Reset, a series change and "Play the next real game"; typing or pasting never adds or rewrites it, so diagnostic line numbers always match the text as typed. The linter reports source line and column positions and offers replacement lines for picks that are blocked.

Lines in played games (up to `played through N`) are real draft facts: the linter skips them and uses the real picks and bans instead, and the board marks them `# played · real draft` and puts the real pick lines back if they are edited (other lines in the block, such as comments and pool lines, stay). If the header is absent, games are treated as unplayed and the linter adds a `NO_SERIES_STATE` warning on line 1; an edited played block gets a `PLAYED_EDIT` note. A `game N` outside the series' best-of is one `GAME_RANGE` error and its picks are ignored. Plans are limited to 200 lines and 20 KB. Champion names match regardless of case, spaces and punctuation (`ksante`, `K'Sante` and `k sante` are the same champion); a name that matches nothing is an `UNKNOWN_CHAMPION` error with did-you-mean fixes.

## Pool lines

`pool <player>: Champion, Champion, ...` on any line adds champions to that Cloud9 Kia player's pool, for example scrim champions the stage data does not show:

```text
pool Tactical: Jinx, Xayah, Kai'Sa
```

The built-in pools are every stage game in the data before the series (2+ games counts as pool). Listed champions count toward the player's pool runway (`POOL_RUNWAY`) and are offered first in swap fixes. Player and champion names match regardless of case and punctuation; an unknown name is a `PLAN_SYNTAX` error with a did-you-mean fix.
