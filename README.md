# ORACLE 5D — Football Prediction Intelligence

A static, bilingual (English/French) football dashboard. It runs on GitHub Pages and fetches available fixtures, live scores, standings and news from ESPN's public soccer feeds. It needs no app server or API key; browser access to the data provider and an internet connection are required for live information.

## Real data and model estimates

- Fixtures, kickoff times, scores and standings are fetched from ESPN. Coverage and availability depend on that public feed; the app does not invent missing matches or guarantee a minimum number of daily fixtures.
- Predictions are estimates from 24 parameterized configurations across six correlated statistical families in `js/models.js`, based on season tables and available form. They are not outputs from GPT, Gemini, other frontier AI models, deep-web research, or a verified 24-model ensemble.
- Percentages and risk labels are not guarantees of winning or financial safety. Football is uncertain; accumulator probabilities are especially sensitive to assumptions and dependence between matches. This app is informational, not betting advice.

## Models and markets

The engine runs four parameter variants in each of six statistical families: Poisson, Dixon–Coles, Elo-proxy, negative-binomial, form-weighted Poisson and Bayesian-shrinkage. These share source inputs and are correlated configurations, not 24 independent models or 24 AI agents. Available markets include 1X2, double chance, totals, both-teams-to-score and correct score. Model estimates may be unavailable when the required real league inputs cannot be retrieved.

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


## Market-data integrity (December 2026)

This build intentionally distinguishes model probabilities from bookmaker prices. The browser app does not currently ingest verified bookmaker odds, so it cannot calculate real expected value (EV), confirm decimal-odds thresholds, or label a selection as a genuine market-value bet. The 24 parameterized configurations are statistical calculations across six correlated families, not 24 independent models, separately hosted AI agents, or a 12-frontier-model consensus. Accumulator combined probabilities are illustrative products of leg probabilities and assume independence; correlated selections can invalidate that assumption. The ESPN feed list is a configured coverage list, not proof of complete global fixture coverage. Missing or unavailable competitions are not filled with synthetic fixtures.

The daily archive workflow runs every six hours and can also be started manually from the repository's Actions tab. The in-browser live refresh remains provider-dependent and is not a guarantee of uninterrupted real-time service.


## Prospective evaluation integrity

The daily workflow archives predictions on the day they are generated. Retrospective archives are marked and excluded from evaluation because applying current standings to past matches would introduce look-ahead leakage. The evaluation panel scores only picks saved before kickoff and later matched to retrieved final scores. A zero resolved sample is displayed as zero rather than being padded with reconstructed historical predictions.
