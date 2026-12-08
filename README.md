# ORACLE 5D — Football Prediction Intelligence

A static, bilingual (English/French) football dashboard. It runs on GitHub Pages and fetches available fixtures, live scores, standings and news from ESPN's public soccer feeds. It needs no app server or API key; browser access to the data provider and an internet connection are required for live information.

## Real data and model estimates

- Fixtures, kickoff times, scores and standings are fetched from ESPN. Coverage and availability depend on that public feed; the app does not invent missing matches or guarantee a minimum number of daily fixtures.
- Predictions are estimates from six quantitative statistical models in `js/models.js`, based on season tables and available form. They are not outputs from GPT, Gemini, other frontier AI models, deep-web research, or a verified 24-model ensemble.
- Percentages and risk labels are not guarantees of winning or financial safety. Football is uncertain; accumulator probabilities are especially sensitive to assumptions and dependence between matches. This app is informational, not betting advice.

## Models and markets

The engine combines Poisson, Dixon–Coles, Elo-proxy, negative-binomial, form-weighted Poisson and Bayesian-shrinkage calculations. Available markets include 1X2, double chance, totals, both-teams-to-score and correct score. Model estimates may be unavailable when the required real league inputs cannot be retrieved.

## Features

- Dashboard and live score tracker; fixture browsing, league/risk filters and match details
- Statistical picks, score probability matrix, standings, audit/backtest views
- Accumulator builder and CSV export
- English/French interface, responsive dark-glass styling, refresh, PWA shell
- Optional daily archive/audit workflow (`.github/workflows/daily.yml`)

## Deployment

The repository is configured for GitHub Pages. Commits to its configured publishing source deploy through GitHub Pages; check the repository's Pages settings and Actions for the current deployment status. The site can also be hosted as static files, for example with `python3 -m http.server`.

## Data provider

ESPN public site API (`site.api.espn.com`), without a key. Endpoint coverage, CORS, availability and response freshness are controlled by ESPN and can change. If a competition feed is unavailable, its fixtures may be absent.

18+. Statistical estimates only; no prediction is guaranteed.
