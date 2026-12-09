# ORACLE Ω · NEBULA 5D — Football Prediction Intelligence

A static, bilingual (English/French) football intelligence workspace running on GitHub Pages. Live fixtures, scores, standings and news come from ESPN's public soccer feeds. No app server, no API key, no fees.

## What was rebuilt (Nebula 5D, build 300)

The entire presentation layer was rebuilt into a single futuristic design system:

- `css/oracle.css` — one unified design system (nebula palette, animated aurora/hypergrid backdrop, glass panels, animated gradients, reveal-on-scroll, full responsive + reduced-motion support). Replaces seven legacy stylesheets.
- `js/hyper5d.js` — the Nebula 5D experience engine: canvas starfield, a rotating 5D hypercube projected 5D→4D→3D→2D, pointer parallax, boot sequence, scroll progress and custom cursor. Replaces four legacy decorative scripts. Purely cosmetic — it never touches prediction data, pauses for `prefers-reduced-motion` and hidden tabs.
- Consolidated structure: four minimal SPA views (Overview, Fixtures, Performance, Intelligence) plus two focused portals (methodology, verification) on the same design system; redundant portals removed.

## Preserved foundations (untouched logic)

- **24-model prediction architecture** — `js/models.js`: six statistical families (Poisson, Dixon–Coles, Elo-proxy, negative-binomial, form-weighted Poisson, Bayesian shrinkage) × four parameter variants, weighted-consensus score matrix. Real league tables + real form inputs only; no synthetic fixtures.
- **Verified fixtures, odds, markets and history** — `data/` (daily archives, `odds.json`, `audit.json`, `integrity.json`, research history, verification vault), `js/api.js` (ESPN), `js/odds.js` (OddFeeds snapshot display), `js/market-lab.js`, `js/quality.js`, `js/ai-consensus.js`.
- **Prediction integrity & transparency** — SHA-256 forecast provenance, prospective-only evaluation (no look-ahead leakage), missing-data-remains-missing policy, Brier/log-loss/ECE calibration diagnostics, sample-size evidence tiers, anomaly watch.
- **Performance dashboard & forecast audit** — market-by-market prospective evaluation, CLV (same-bookmaker pre-kickoff snapshot proxy), realized flat-stake ROI on eligible archived prices, walk-forward browser-local diagnostics.
- **East Africa Time (EAT, UTC+3)** — every displayed timestamp, archive date, kickoff and audit stamp uses `Africa/Djibouti` (UTC+3), including all portal pages.

## Operations

- Daily archive/audit: `.github/workflows/daily.yml` (every six hours, manual run available).
- Odds snapshot: `.github/workflows/odds.yml` — requires the `ODDFEEDS_API_KEY` repository secret; without it the workflow safely skips and the site keeps working on ESPN data alone.
- JavaScript and Node scripts are syntax-validated on push/PR (`.github/workflows/javascript-check.yml`).

## Model honesty

The 24 configurations are parameterized statistical calculations across six correlated families sharing the same inputs — not 24 independent models, 24 AI agents, or outputs of GPT/Gemini or any frontier model. Percentages are estimates with visible uncertainty, not guarantees or betting advice. Football is uncertain; accumulator probabilities assume independent legs. 18+.

## Data provider

ESPN public site API (`site.api.espn.com`), without a key. Optional verified bookmaker prices use OddFeeds from GitHub Actions only; the key is never committed or exposed to the browser.

## Deployment

GitHub Pages serves this repository as static files (`.nojekyll`). Any static host works, e.g. `python3 -m http.server`.
