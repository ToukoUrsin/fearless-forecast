# Product

<!-- impeccable:product-schema 1 -->
<!-- All facts below are inferred from the hackathon brief (no interview: the owner asked not to be asked). -->

## Platform

web

## Stack
Static HTML/CSS/vanilla JS modules, no build step (inferred from brief: fast cold start on Fly, model runs in the browser). Python offline pipeline produces the data.

## Users and job
Cloud9 Kia's League of Legends coaching staff (head coach, analysts) preparing a best-of-3/5 under Fearless Draft, usually the night before or between games, on a laptop or a phone. Job: know what the opponent can still play after champions are burned in earlier games, and what they will most likely ban or pick next.
Secondary audience: hackathon judges (Cloud9 coaches/engineers, JetBrains engineers and marketing) who may only watch the video.

## What it makes possible
A draft forecast that knows Fearless: every earlier game burns champions for both teams, players' pools shrink, and the forecast updates. Backtested on held-out 2026 LCS/LEC series against naive baselines; every percentage is measured and shows its sample size.

## Constraints and evidence
- Data: GRID esports data (licence: no redistribution, non-commercial). Only derived drafts, aggregates and model outputs are shown.
- No Riot art: champions appear as names in tiles.
- Every number on screen comes from numbers.json.
- Name on public pages: Touko Ursin only.

## Voice
Plain coaching language: "burned", "pool", "runs dry", "called it". No ML jargon in the main view.
