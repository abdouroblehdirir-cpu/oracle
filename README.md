# ORACLE Ω · QUANTUM 5D — Football Prediction Intelligence

A static, football intelligence workspace running on GitHub Pages. Live fixtures, scores, standings and results come from ESPN's public soccer feeds; optional verified bookmaker prices come from OddFeeds captured in GitHub Actions only. No app server, no API key in the browser, no fees.

## Quantum 5D presentation layer (build 500)

The entire site was rebuilt top-to-bottom into six standalone pages sharing one futuristic design system:

- `css/oracle.css` — Quantum 5D design system: liquid-glass kinetic surfaces with pointer-tracked glow, animated spatial field (canvas particles + perspective grid), chromatic telemetry, cyan/violet/amber/crimson palette, Syne + Space Grotesk + Inter + JetBrains Mono, dark-native with a solar light theme, full responsive layout and `prefers-reduced-motion` support.
- `js/oracle5d.js` — the spatial experience engine: living background field with three depth modes (CALM / HYPER / QUANTUM), an interactive 5D tesseract projected 5D→4D→3D→2D (drag to rotate), EAT clock, scroll reveal, toasts and theme toggle. Purely cosmetic — it never touches prediction data, pauses for hidden tabs.
- Pages: **Overview** (`index.html`), **Fixtures** (`fixtures/`), **Performance** (`performance/`), **Intelligence** (`intelligence/` with a live in-browser fixture simulator), **Methodology** (`methodology/`), **Verification** (`verify/`).
- `js/data.js` — shared verified-data layer; every displayed timestamp is East Africa Time (`Africa/Djibouti`, UTC+3), including kickoff, archive dates and audit stamps on all pages. Also ships a live freshness watcher (build 514): every page polls the audit ledger every 2 minutes and offers a one-click reload pill the moment a newer hourly run lands.
- `404.html` (build 514) — branded Quantum 5D error page with card links back to all six pages.

## Preserved foundations (untouched logic)

- **1000-configuration prediction architecture** — `js/models.js`: six statistical families (Poisson, Dixon–Coles, Elo-proxy, negative-binomial, form-weighted Poisson, Bayesian shrinkage) split into 1000 parameter variants carrying a uniform 0.1% ensemble weight each, weighted-consensus score matrix. Real league tables + real form inputs only; no synthetic fixtures. The Intelligence page runs the exact production `predictMatch` engine live in the browser.
- **Verified fixtures, odds, markets and history** — `data/` (daily archives, `odds.json`, `audit.json`, `integrity.json`, research history, verification vault), `js/api.js` (ESPN), `js/odds.js` (OddFeeds snapshot helpers).
- **Expanded market board (build 509)** — every pre-match fixture gets a full board of 39 consensus markets: 1X2, double chance, totals O/U 0.5–4.5, BTTS, per-team totals (each side O/U 0.5 & 1.5), half splits (1st/2nd-half O/U 0.5 & 1.5) and top correct scores — each with probability, a short evidence-based reason, fair odds and a risk tier. The fixture inspector groups them into Safe Value (≥70%), High Value (≥55%) and the Full Board. Corners/cards markets are deliberately not offered (no free verified per-team averages feed exists). Coverage widened to 47 ESPN leagues with live standings data (build 519: Switzerland fixed via a seasontype fallback, the dead Czech feed replaced with the National League and the Women's Super League; leagues returning only stale prior-season tables are excluded rather than guessed with).
- **Team intel (build 510)** — before forecasting, each eligible fixture's teams are pulled from ESPN's public team-schedule API: real last-5 results with goals scored/conceded, recency-weighted last-5 results with real per-match goals (the most recent match counts double, still bounded ±5%), real home/away role splits (each side's goal difference in its fixture-day role, bounded ±5% with a 3-game minimum), a bounded −2% congestion adjustment on ≤3 days' rest, a strength-of-schedule adjustment (recent opponents looked up in the real league table, bounded ±4% with a 2-opponent minimum), plus a verified head-to-head record derived from both teams' full completed schedules. H2H shifts expected goals by at most ±6%; role splits by ±5%; rest by −2%; strength of schedule by ±4%; every intel input is persisted inside the forecast for audit. When teams never met in the scanned schedule, H2H stays `null`.
- **Continuous walk-forward back-test (build 512)** — `scripts/backtest.mjs` re-scores every locked, archived forecast against the retrieved final result on each pipeline run into `data/backtest.json`: overall hit rate vs mean p, Brier, log loss, ECE, five probability bands, breakdowns by market group / risk tier / engine version and a rolling-30 trend. Published forecasts only — nothing is re-predicted with hindsight.
- **Audit-grade settlement (build 520)** — calibration groups are now exact: per-team totals and half markets learn in their own closed-loop cells instead of being mis-binned into 1X2/O-U. Half markets (1st/2nd-half O/U) settle only from the provider's verified half-time linescores, fetched per completed fixture within a bounded per-run budget — missing half-time data leaves a market unscored rather than guessed.
- **Closed-loop auto-calibration (build 513)** — the back-test feeds back: band-wise corrections learned from the resolved ledger (observed ÷ predicted per probability band, bounded ±10% and shrunk by sample size) reshape every new forecast's market probabilities on the next run; three correction layers — band-wise, market-group × band, and exact market-key (n ≥ 20, shrunk harder) — with the combined correction clamped to ±15%; the learned factor tables are published in archive meta (`autoCalibration.bandCalibration`, `autoCalibration.groupBandCalibration`, `autoCalibration.keyCalibration`). Locked forecasts stay immutable. The loop converges probabilities toward realized frequencies — it can never reach (and never pretends to reach) a 100% hit rate, which is mathematically unattainable for football.
- **Key-level calibration layer (build 521)** — a third closed-loop correction layer learns an adjustment per exact market key (n ≥ 20, shrunk by n/(n+40), bounded ±10%) and publishes it in `autoCalibration.keyCalibration`.
- **Automated market consensus benchmark (build 522)** — for every forecast market, archived multi-bookmaker quotes captured before kickoff are de-vigged and merged into a median consensus probability (persisted as `mkt` and shown beside each market in the fixture inspector). Only quotes timestamped at or before the forecast moment are used — no look-ahead. Scraping other prediction sites is deliberately refused; the benchmark is real prices, not other people's picks.
- **1000-configuration meta-ensemble (build 523)** — the ensemble grid is densified from 100 to exactly 1000 parameterized specifications across the same six correlated families (Poisson 220, Dixon–Coles 180, Elo 120, negative-binomial 140, form-weighted 180, Bayesian shrinkage 160), each carrying a uniform 0.1% weight that preserves the family weights. This is a denser deterministic integration over the same bounded parameter ranges — not 1000 independent models and not AI agents. Lambda values are unchanged; blended probabilities shift only marginally. The negative-binomial grid now uses a proper log-gamma function so fractional dispersion parameters are exact.
- **Prediction integrity & transparency** — SHA-256 forecast provenance, prospective-only evaluation (no look-ahead leakage), missing-data-remains-missing policy, Brier/log-loss/ECE calibration diagnostics, sample-size evidence tiers, anomaly watch.
- **Performance dashboard & forecast audit** — market-by-market prospective evaluation, continuous back-test panel, CLV (same-bookmaker pre-kickoff snapshot proxy), realized flat-stake ROI on eligible archived prices.
- **Accumulator lock & audit** — `scripts/accumulators.mjs` locks the safest 6/7/8/10/15/20-leg accumulators (highest-probability unsettled picks, one leg per fixture) with a SHA-256 digest before each day's first kickoff into `data/accumulators.json`, then re-audits every locked entry against archived results (HIT only when every leg resolves true).
- **East Africa Time (EAT, UTC+3)** — every displayed timestamp across all six pages.

## Operations

- Daily archive/audit: `.github/workflows/daily.yml` (every hour, manual run available) — also locks and re-audits accumulators each run.
- Odds snapshot: `.github/workflows/odds.yml` (every hour, twenty minutes before the forecast run; freshness guard prevents duplicate provider spend) — requires the `ODDFEEDS_API_KEY` repository secret; without it the workflow safely skips and the site keeps working on ESPN data alone.
- JavaScript and Node scripts are syntax-validated on push/PR (`.github/workflows/javascript-check.yml`).

## Model honesty

The 1000 configurations are parameterized statistical calculations across six correlated families sharing the same inputs — not 1000 independent models, 1000 AI agents, or outputs of GPT/Gemini or any frontier model. Percentages are estimates with visible uncertainty, not guarantees or betting advice. Football is uncertain; accumulator probabilities assume independent legs. 18+.

## Data provider

ESPN public site API (`site.api.espn.com`), without a key. Optional verified bookmaker prices use OddFeeds from GitHub Actions only; the key is never committed or exposed to the browser.

## Deployment

GitHub Pages serves this repository as static files (`.nojekyll`). Any static host works, e.g. `python3 -m http.server`.
