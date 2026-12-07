# Draft plan format

A `.draft` file is plain UTF-8 text. It contains one `series` header, optional comments, and `game N` blocks. Each pick is one line with a role followed by a champion name. The five role names are `top`, `jungle`, `mid`, `bot`, and `support`.

```text
series 3000378 # played through 2

game 3
jungle: Vi
mid: Seraphine

game 4
mid: Ahri
```

Blank lines are ignored. A `#` starts a comment; `# played through N` tells the shared linter which real games in this series are already complete, so later game results cannot affect an earlier plan. The board keeps played games prefilled and updates this marker as the coach advances. The linter reports source line and column positions and offers replacement lines for picks that are blocked.

Lines in played games (up to `played through N`) are real draft facts: the linter skips them and uses the real picks and bans instead, and the board marks them `# played · real draft` and puts them back if they are edited. If the header is absent, games are treated as unplayed and the linter adds an informational note; an edited played block gets a `PLAYED_EDIT` note. A `game N` outside the series' best-of is one `GAME_RANGE` error and its picks are ignored. Plans are limited to 200 lines and 20 KB. Champion names match regardless of case, spaces and punctuation (`ksante`, `K'Sante` and `k sante` are the same champion); a name that matches nothing is an `UNKNOWN_CHAMPION` error with did-you-mean fixes.
