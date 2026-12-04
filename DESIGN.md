# Design — "The Form Guide"

World: a race-day form guide printed on newsprint. Each upcoming draft action is a race; the available champions are the runners, ranked with their chance; the acting team's players are the trainers; champions burned by Fearless are SCRATCHED (struck through by a red rule, never removed). Coaches read it like a punter reads the form: dense, tabular, scannable, nothing decorative.

Why: the audience lives with odds, form lines and scratchings (esports broadcasts, sports betting culture, pick'em). "Scratched" is the exact meaning of a Fearless burn. Light paper fits the night-before prep at a desk and a phone on the bus.

Raise from the gate-board challenger (kept discipline): rows rerank IN PLACE. When the state changes (a champion lands, a burn is toggled) runner rows keep identity and slide to their new rank (FLIP animation, 380 ms, ease-out-expo); the row that changed holds the accent until the next change. No disappear/reappear.

## Tokens
- Paper #F5F2EA (ground), Paper-2 #ECE7DB (alternate rule band), Ink #16150F (text), Ink-2 #5B574C (secondary, 4.9:1 on paper), Rule #CFC8B8 (hairlines 1px).
- Accent red #B3261E: scratches (burn strike-through), "missed", live/changed state. Only red on the page.
- Called green #1E6B3A: "called it" marks (real champion was in the top 5).
- Sides: Blue side ink #1F4E8C, Red side ink #8C2F1F used only on side labels and the side rule above each team column.
- Fonts (self-hosted, web/fonts/fonts.css): Newsreader (display and headlines, 600-800, optical size auto; body copy 400), Barlow Semi Condensed (all data: runner names, percentages, form figures, tabs, buttons; tabular-nums).
- Type scale: display clamp(2.4rem, 6vw, 4.6rem)/1.0 Newsreader 800, tracking -0.03em; h2 1.6rem Newsreader 700; data 1rem/1.25 Barlow SC 500; small 0.8125rem Barlow SC 500 uppercase tracking 0.06em for column heads only.
- Rules not boxes: structure by 1px rules and whitespace. No cards, no shadows except the floating runner tooltip (0 6px 18px rgba(22,21,15,.14)). Radius 4px on chips/tiles, 999px only on small toggle pills.
- Spacing scale 4/8/12/16/24/32/48/72.
- Percent bars: a thin 3px ink bar under each runner, width = probability relative to the top runner. No gradients.
- Champion tile: name in Barlow SC 600 on a 4px-radius neutral tile (paper fill, 1px Rule border, ink text). Colour only carries meaning: green called, red missed or scratched. No Riot art.
- Selection ::selection background #B3261E color #F5F2EA; focus ring 2px Ink offset 2px; scrollbar thin, thumb Rule.

## Screens (one thing per screen)
1. Replay ("The draft, called") — first screen, moves on load.
2. Plan ("Game N draft") — live draft board for the next game: scratch burned champions, enter the 20 actions in order with the top 5 before each, see each opponent player's comfort picks and the opponent's tendencies.
3. Proof ("How often it calls it") — the measured chart from numbers.json.
Nav: three plain words in the masthead (Replay · Plan · Proof), hash routes (#replay?series=&game=, #plan?team=&side=&burn=&draft=, #proof). Masthead: product name in Newsreader 800, a one-line strap underneath. Footer line: "Built by Touko Ursin with AI agents (Claude). Code written with Junie, JetBrains' AI coding agent. Data: GRID esports data, provided for the Cloud9 x JetBrains hackathon; non-commercial demo. Not endorsed by Riot Games."

## Motion
One authored moment: on the Replay, each real champion "lands" on the board (tile drops 8px + fades in 220 ms), and the runner list reranks in place. Reduced motion: no slide, instant swap.
