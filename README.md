# ORACLE 5D — Football Prediction Intelligence

A fully static, self-contained football prediction web app. No server, no API key,
no build step, no database — it runs entirely in the browser and pulls **real data**
from ESPN's public soccer API (fixtures, live scores, standings, news).

## What is real vs. what is estimated

- **Real (never simulated):** all fixtures, kick-off times, live scores & clocks,
  in-play stats, league tables, last-5 form strings, team records, news wire.
- **Model output (transparent, not guaranteed):** all probabilities come from six
  published quantitative models computed in `js/models.js` from the real table data.
  Football is stochastic — no engine, AI or otherwise, can guarantee hit rates.

## The 6-model consensus engine

| # | Model | Weight |
|---|-------|--------|
| M1 | Bivariate Poisson (Bayesian-shrunk attack/defence strengths) | 22% |
| M2 | Dixon-Coles low-score adjusted Poisson (ρ = -0.06) | 18% |
| M3 | Elo-proxy logistic (points-per-game rating + home advantage) | 12% |
| M4 | Negative-binomial dispersion model (r = 9) | 14% |
| M5 | Form-weighted Poisson (real last-5 W/D/L strings) | 18% |
| M6 | Heavy-Bayesian shrinkage Poisson | 16% |

Markets: 1X2, double chance, over/under 1.5–3.5, BTTS, correct scores, fair odds,
risk grading, per-model consensus, full score-probability matrix.

## Features

- **Dashboard** — live pulse, safe/value pick boards, risk distribution donut
- **Fixtures & picks** — date navigation, league/risk filters, ~25 competitions
- **Live tracker** — in-play matches with your pick vs the real score, 60s refresh
- **Acca builder** — ≥5-leg safe accumulator with combined probability & fair odds
- **Audit** — every day's picks archived in localStorage and auto-scored against
  real final results; rolling hit rate + **self-calibration** (confidence scale
  adjusts from realised outcomes, Brier-scored)
- **Backtest** — engine re-predicts real completed matches and is scored
- **Model matrix** — per-model consensus view
- **News** — live headline feed
- **EN / FR** toggle, dark glassmorphism UI, fully responsive, auto-refresh

## Run

Open `index.html` in any browser, or serve statically:

```bash
npx serve .          # or: python3 -m http.server
```

## Data source

ESPN public site API (`site.api.espn.com`) — no key required. If a league endpoint
is temporarily unavailable it is skipped gracefully; the UI shows whatever real
matches are returned. Nothing is invented client-side.

18+. Predictions are statistical estimates, not betting advice.
