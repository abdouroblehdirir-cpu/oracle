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

This build intentionally distinguishes model probabilities from bookmaker prices. The browser app can display the scheduled OddFeeds bookmaker snapshot when available. It does not treat model-implied fair odds as bookmaker prices, and its EV estimate is restricted to fresh pre-match full-time 1X2 quotes. The 24 parameterized configurations are statistical calculations across six correlated families, not 24 independent models, separately hosted AI agents, or a 12-frontier-model consensus. Accumulator combined probabilities are illustrative products of leg probabilities and assume independence; correlated selections can invalidate that assumption. The ESPN feed list is a configured coverage list, not proof of complete global fixture coverage. Missing or unavailable competitions are not filled with synthetic fixtures.

The daily archive workflow runs every six hours and can also be started manually from the repository's Actions tab. The in-browser live refresh remains provider-dependent and is not a guarantee of uninterrupted real-time service.


## External AI model evaluation (browser-local)

The optional 24–48 external-model runner archives each successful model's individual market probabilities locally **only when the fixture is still pre-match and its kickoff timestamp is in the future**. It does not archive live or post-kickoff model calls as prospective forecasts. Duplicate model/market records are ignored. The browser-local history is limited to the most recent 12,000 model-market observations and is not uploaded to GitHub or synchronized across devices.

When the same fixture is later available in the browser with ESPN status marked completed and valid home/away scores, supported binary markets are settled from the final score (1X2, double chance, goal totals and BTTS). Unsupported markets remain unsettled rather than being guessed. Each model is evaluated separately using Brier score and log loss, alongside hit rate and mean forecast probability. Lower Brier and log loss are better. The panel reports the number of settled model-market observations and warns that small samples do not support dependable rankings.

This evaluation is **browser-local and incremental**: the browser must revisit the fixture after its final result is available for settlement. Clearing browser storage, changing devices or using private browsing can remove or separate the history. These are retrospective diagnostics, not proof of future performance; correlated markets from the same match are not independent observations. Model scores are not mixed into ORACLE's statistical engine or treated as verified betting value.

## Chronological walk-forward evaluation

The browser-local AI panel includes a strict prequential walk-forward diagnostic for each exact model-market series. A forecast is tested only against earlier settled fixtures; the baseline is the exact market's historical outcome prevalence computed from distinct earlier fixtures only. At least 30 prior settled model fixtures and 30 prior market-baseline fixtures are required before an observation enters the test sample. Fixtures with the same kickoff timestamp are not allowed to train one another. Imported backups, missing/invalid timestamps and forecasts recorded at or after kickoff are excluded.

The panel reports model and baseline Brier score and log loss, Brier skill score, and hit rates over eligible later observations. Positive Brier skill means the model's Brier loss was lower than the expanding historical-prevalence baseline on this test subset; negative means it was worse. This is a chronological evaluation of already-recorded forecasts, not a model-training or retraining pipeline. Small test samples and correlated football outcomes can make results unstable. Because history is browser-local and only reconciled when the fixture is revisited after completion, this panel may remain empty until enough prospective forecasts have been settled in that browser.

## Operations and integrity centre

The Intelligence → Audit view includes an operations monitor combining the latest server audit timestamp, browser-visible ESPN feed status, OddFeeds snapshot availability, unresolved settlement counts, missing forecast-time prices and duplicate fixture/market-key checks within prospective archive files. The server scan also reports the reasons recorded when a forecast-time odds quote was unavailable. A loaded odds snapshot is not proof of complete market coverage, and a stale audit/feed warning is an operational signal rather than evidence that a prediction lost.

Duplicate checks are limited to duplicate fixture IDs and market keys inside each scanned archive file; they do not certify uniqueness across every provider or historical dataset. Freshness thresholds are basic diagnostics. Unknown means a source did not provide a measurable timestamp. The monitor does not automatically repair records, backfill missing prices, or convert missing data into settled outcomes.

## Probability diagnostics

The browser audit calculates Brier score, log loss, and expected calibration error (ECE) from archived binary picks that have a resolved outcome. It also groups predictions into five probability bands and compares each band's mean forecast probability with its observed hit rate. These are retrospective diagnostics over the available prospective archive, not a recalibration procedure or proof of future accuracy. Results can be unstable with small samples; always inspect the resolved-pick count and the band-level sample sizes. Unresolved picks and retrospective archives are excluded.

## Prospective evaluation integrity

The daily workflow archives predictions on the day they are generated. Retrospective archives are marked and excluded from evaluation because applying current standings to past matches would introduce look-ahead leakage. The evaluation panel scores only picks saved before kickoff and later matched to retrieved final scores. A zero resolved sample is displayed as zero rather than being padded with reconstructed historical predictions.

## Verified bookmaker odds integration (OddFeeds)

The optional odds collector is in scripts/odds.mjs and runs through .github/workflows/odds.yml. It uses the OddFeeds API from GitHub Actions only; the API key is never placed in browser JavaScript or committed to the repository. The free key currently advertises all covered football bookmakers and pre-match/in-play prices, 1,000 requests/month, an 8 requests/minute API limit in the detailed docs, and permission to display prices in your own software. Raw-feed redistribution/resale is not permitted without written consent.

The collector selects up to 100 covered matches starting within its rolling time window, fetches full-time 1X2, double-chance, goals, corners and cards market quotes, and publishes a static data/odds.json snapshot. It is scheduled every six hours (four runs/day); at the 100-match cap this is estimated at no more than about 868 requests in a 31-day month, within the 1,000-request free quota. This is not a real-time odds stream. Prices are displayed only when the home/away team names match exactly after normalization and kickoff is within four hours. The model EV display is model probability × best listed decimal odds − 1, restricted to pre-match full-time 1X2 quotes whose bookmaker timestamp is no more than 15 minutes old and whose odds exceed 1.50. It is explicitly an estimate, not a guarantee. In-play prices are labelled as in-play at the snapshot time, not as currently executable live prices. Each displayed quote carries its update timestamp and a freshness label. A missing price remains missing; the app must not substitute model-implied fair odds for bookmaker odds.

### Enable the free odds feed

1. Create a free account at https://oddfeeds.com/ and confirm your email.
2. Copy the API key shown in your OddFeeds account.
3. In GitHub, open this repository → Settings → Secrets and variables → Actions → New repository secret.
4. Set the secret name to ODDFEEDS_API_KEY and paste the key into the secret value. Do not paste the key into chat, source files, or a public issue.
5. Open Actions → Odds snapshot (OddFeeds) → Run workflow once. The scheduled workflow then runs twice daily.

Without that secret, the workflow safely skips collection and the site continues using its existing ESPN feed. The first successful run is required before bookmaker prices can appear. The free tier is capped at 1,000 monthly requests; the collector caps each run at 100 matches and estimates request usage in its output. The schedule is every six hours (four runs/day), not a real-time feed. Match and market availability still depends on OddFeeds coverage.

## Market-by-market prospective evaluation

The daily workflow now refreshes the current day's archive every six hours, adds newly listed fixtures only while they are still pre-match, and preserves each previously archived forecast unchanged. For each eligible fixture with real standings inputs, it stores the 14 modeled non-correct-score markets separately: 1X2, double chance, goal totals and both-teams-to-score. The evaluator retries every unresolved prospective archive, oldest first, processing up to seven pending archive dates per scheduled run and querying only the competitions present in each archive. This prevents delayed or temporarily missing final results from silently aging out of a fixed seven-day window. It scores each market selection against retrieved final scores and reports its own sample size, hit rate, mean probability, Brier score, log loss and five-bin ECE. No retrospective forecasts are added to the sample. The double-chance 12 outcome is correctly resolved as either team winning (not a draw). Market samples are correlated and must not be combined into a single accuracy claim. ROI is intentionally not reported until the exact bookmaker quote, bookmaker, market line and quote timestamp are captured alongside the forecast; the six-hour odds snapshot alone is not enough to reconstruct an executable entry price.


## Forecast-time bookmaker prices and realized ROI

The daily archive now attaches a matching OddFeeds full-time quote to each supported modeled market when a quote is available at forecast creation. The stored record includes bookmaker, decimal price, quote timestamp, snapshot timestamp, and quote age at forecast time. Matching requires the same normalized home/away team names, kickoff within four hours, exact market type and goal line, and a pre-match quote.

Realized flat-stake ROI is computed only for settled prospective selections with a recorded OddFeeds FT quote above 1.50 that was no more than 15 minutes old when the forecast was created. A win returns price minus one unit; a loss returns minus one unit. Missing, stale, live, unsupported, or mismatched prices are excluded—not estimated. ROI is a historical accounting metric, not a guarantee or recommendation. Existing forecasts remain immutable; the price archive begins with new forecasts after this feature is deployed.


## Missing-odds diagnostics

Each new prospective market archive records an `oddsAudit` status for every market. Missing prices are classified as snapshot missing/invalid, provider/schema mismatch, fixture not present or ambiguous in the snapshot, invalid fixture identity, unsupported market mapping, quote unavailable, prematch quote unavailable, in-play-only quote, invalid quote timestamp, or quote timestamp later than the forecast. The archive-wide data-quality report aggregates these reasons under `dataQuality.oddsMissingReasons`. Legacy archives without a reason are counted as `legacy_unclassified`. These diagnostics explain coverage gaps; they do not relax the pre-forecast timestamp rule or make a missing price eligible for ROI/CLV.


## Same-bookmaker price movement (CLV)

The odds workflow retains the best quote per bookmaker, market, period, line and pre-match/in-play state. After each six-hour OddFeeds snapshot, `scripts/clv.mjs` updates still-auditable prospective archives using only the **same bookmaker**, exact FT market/handicap, matching fixture and a quote timestamp later than the archived forecast but no later than kickoff. Entry quotes must have been fresh at forecast time and above 1.50.

The audit stores the latest available pre-kickoff snapshot quote and calculates raw implied-probability movement in percentage points:

`CLV (pp) = (1 / latest_pre_kickoff_price - 1 / forecast_price) × 100`

Positive values mean the same bookmaker's implied probability shortened after the forecast price; negative values mean it drifted. This is not de-vigged and is **not a guaranteed true closing line**: OddFeeds is polled every six hours, so the value is explicitly labelled “latest pre-kickoff snapshot”. Missing, mismatched, stale-at-entry, in-play, or post-kickoff quotes are not imputed. Existing forecast probabilities and timestamps remain immutable. The audit refreshes CLV metadata without rewriting settled outcomes.


## 24+ model external AI market consensus

The match-detail panel includes an optional external AI market-consensus runner with **24 model slots by default** and support for up to 48. It connects to Google Gemini API, Groq, OpenRouter and NVIDIA NIM. The owner must enter exact provider-supported model IDs; each distinct provider/model pair is counted once. The runner requires at least 24 unique configured models and executes requests in batches of four to reduce request bursts.

A model vote is counted only when that model returns a valid probability for every supported non-correct-score market. The panel shows per-market mean, median, valid vote count and each model's response/error. A full consensus requires at least 24 valid distinct responses **and** a valid response from every configured unique model. If more than 24 models are configured, a partial response set is not labelled a complete consensus. Duplicate provider/model slots are ignored.

The historical model panel also reports Brier score, log loss, hit rate, mean predicted probability, and five-band confidence calibration for each model. Calibration bins under 20 observations are flagged as sparse. Model-level sample labels are <30 (very small), 30–99 (preliminary), and 100+ (larger but still monitored). Calibration currently pools binary outcomes across supported markets as a broad diagnostic; same-fixture market observations are correlated and are not independent fixtures.

AI history can be exported as a versioned JSON backup and merged into another browser. The backup contains model-market forecast and settlement records only; it excludes provider API keys and model configuration. Imports are size-limited, schema-checked, deduplicated by record ID, and merged without overwriting existing rows. Imported backup content is user-supplied and is not independently authenticated; keep backups private and do not treat an imported record as independently verified.

Model evaluation also includes a market-specific view grouped by provider, model, and exact market key. Brier score, log loss, hit rate, mean predicted probability, and five-band calibration are computed separately for each model-market pair. Sample warnings remain visible for every row; comparisons are descriptive because models may have different fixture coverage and the same fixture can contribute correlated market observations.

This is an optional browser-side integration, not an active 24-model service out of the box. The owner must create provider accounts, obtain API keys and enter exact model IDs in Intelligence → Models. Existing 12-slot browser configuration is migrated locally and padded to 24 slots; provider keys remain in the same local browser storage. The code does not provision keys, guarantee provider availability, or bypass quotas. Provider free tiers, model availability, geographic access, rate limits and CORS policies can change. A provider may reject browser-origin requests; if so, that provider cannot be counted until a secure server-side integration is configured.

**Strict cost limitation:** ORACLE never intentionally routes to a paid fallback, but it cannot inspect or control billing settings on external provider accounts. To keep usage at $0, use only models explicitly included in each provider's standing free tier, disable billing/auto top-ups where the provider allows it, and stop when free quotas are exhausted. Do not use paid-only models or enter keys attached to an account that can automatically charge for overages. No software can guarantee that a third-party provider will preserve a free tier forever.

API keys are stored in the current browser's local storage and are not committed to GitHub. Anyone with access to that browser profile may be able to inspect them; do not use a shared device. AI responses are kept in the current page session only. They are uncalibrated model opinions and must not be described as verified accuracy or betting certainty. The original six-family quantitative ensemble remains separate and is not counted among the external AI votes.


## Market performance and calibration audit

The Intelligence → Audit view reports only prospective market forecasts archived before kick-off and settled against the ESPN result feed after the fixture is marked complete and the home/away provider IDs match the archived fixture. It separates each market selection; multiple markets from one match are not independent matches.

The dashboard includes:
- Market-level hit rate, mean forecast probability, Brier score, log loss and expected calibration error.
- A 95% Wilson interval for each market's observed hit rate.
- Confidence calibration in five fixed probability bands (0–20%, …, 80–100%), with sparse bins flagged below 20 observations.
- Monthly trends calculated from the immutable settled rows.
- Flat one-unit ROI only when the archived OddFeeds quote was full-time, pre-match, fresh at forecast time, and above decimal 1.50. ROI is shown only for the subset with eligible prices; it is not inferred for unpriced picks and does not include exchange commission, bookmaker limits, or stake constraints.
- Same-bookmaker pre-kickoff price movement where the Odds workflow captured a later quote before kick-off. The displayed CLV figure is explicitly a **raw implied-probability movement proxy** (1/price), not de-vigged closing-line value or proof of profitability. Odds snapshots are collected on a six-hour schedule; the last observation is not guaranteed to be the true closing line.

Sample labels are descriptive, not quality grades. Under 30 settled selections per market is a very small sample; calibration bins under 20 are sparse. Confidence intervals reflect sampling uncertainty and do not fix selection bias, dependence between markets on the same match, or model drift. A positive ROI or CLV estimate from a small sample is not evidence of a repeatable edge. No historical backfill is treated as a prospective record.


The market-level model selection panel ranks only within the same exact market key and uses native browser-origin settled records. Imported backup rows are excluded from selection because their provenance cannot be independently authenticated. Fewer than 30 distinct fixtures are withheld; 30–99 are provisional and not selectable; at least 100 distinct fixtures qualify as a research candidate, ranked by Brier score. This gate reduces tiny-sample ranking noise but does not establish future profitability or causal model superiority.

## Automated anomaly watch

The Operations & Integrity Centre includes an anomaly watch based on a bounded history of up to 60 server audit snapshots. The operational comparison uses the latest prospective archive in each audit run and a rolling baseline of up to 14 preceding snapshots; it requires at least seven earlier scans and at least 20 selections in the current archive for odds-coverage rate checks, and applies a conservative deviation threshold (at least 15 percentage points or three historical standard deviations). Duplicate archive keys and unresolved completed results older than 24 hours are surfaced as investigation alerts.

The history is bounded and stored in `data/audit.json`; it is not a complete immutable telemetry system. Repeated scans are correlated and daily fixture/market composition can change, so anomaly labels are operational prompts rather than formal statistical proof. Missing odds and CLV are coverage gaps, not prediction losses. Performance alerts for accuracy, Brier score, ROI and CLV remain deliberately withheld until a market has at least 100 distinct settled fixtures and a separate recent evaluation window is implemented; no small-sample ROI spike is treated as an edge.


## Chronological prediction-drift laboratory

The server audit now evaluates each exact market separately within its model engine and market-version cohort. For each cohort it orders settled prospective fixtures by forecast timestamp, compares the latest 30 distinct fixtures with the preceding 30, and reports Brier-score change with a conservative review threshold of the larger of 0.05 or two standard errors. A positive delta means recent Brier loss is worse. Cohorts without 30 fixtures in both windows remain explicitly insufficient.

ROI and CLV comparisons are displayed with eligible observation counts but are not considered for review until both chronological windows contain at least 100 qualifying observations. ROI uses only archived fresh full-time pre-match OddFeeds prices above 1.50; CLV remains the same-bookmaker raw implied-probability movement proxy. No post-forecast odds are backfilled. The drift laboratory is diagnostic, not a betting signal: chronological windows can still differ in competition mix, opponent strength, market availability and season context, and the standard-error threshold is not a causal test.


## SHA-256 forecast provenance verification

New prospective forecasts now carry a deterministic SHA-256 digest over their immutable forecast identity and evidence snapshot: fixture and team IDs, competition and kickoff, forecast timestamp, source label, engine and market-version identifiers, input-quality snapshot, 1X2 probability vector, primary pick key/probability/risk, and each archived market key/probability. Object keys are canonicalized before hashing so verification is stable across JSON property ordering. Mutable bookmaker odds/CLV observations and display-only selection labels are excluded so later odds updates or harmless display repairs do not invalidate the forecast digest.

The daily audit recomputes every available digest and reports verified hashes, mismatches, and legacy forecasts created before hash support. Legacy rows are classified as unhashed rather than falsely reported as failures. A mismatch is an integrity warning and the affected forecast should be investigated; it is not automatically deleted or silently repaired. The check does not authenticate the source feed, prove that the original input data were true, or protect against an actor who can rewrite both a forecast and its digest. Git commit history provides a separate change timeline, but this is not a cryptographic signature, externally anchored append-only ledger, or legal-grade audit system.


## Evidence Vault and manifest verification

The daily archive workflow runs `scripts/vault.mjs` after generating the daily audit. It creates a timestamped manifest under `data/vault/` containing SHA-256 digests and byte sizes for the current archive JSON files, audit, standings snapshot, and available odds snapshot. Each manifest includes the previous manifest digest, creating a verifiable hash-linked sequence. `data/vault/latest-verification.json` reports chain-link/hash failures and whether current evidence files have drifted from the latest manifest. Run `node scripts/vault.mjs --verify` to verify the committed manifest chain and compare the latest manifest with current evidence files.

The daily workflow repeats manifest generation after a rebase/rebuild so the published manifest describes the final regenerated data. The audit page fetches and displays the latest verification report. Manifests are committed to Git alongside data; Git commit history supplies a separate revision timeline. This design detects accidental edits, missing files, broken manifest links and changes since the latest manifest. It is not a digital signature, externally anchored timestamp, access-control boundary, or immutable WORM vault: a person able to rewrite repository history and all manifests could rewrite the chain. For stronger assurance, periodically export manifest digests to an independently controlled storage or signing service.


## Public forecast verification portal

The static read-only portal is published at `/verify/`. It accepts an archive date and exact fixture ID, loads `data/archive-YYYY-MM-DD.json`, displays the archived forecast provenance and market probabilities, and recomputes the forecast's SHA-256 digest in the browser using the same canonical payload as `scripts/daily.mjs`. A matching digest is an integrity check only; it does not validate the source provider, the model's quality, or the final match outcome. Forecasts archived before hash support, and any record without a stored SHA-256 digest, are explicitly shown as legacy/unhashed rather than retroactively certified. The portal is public and read-only. The main website links to it.


## Public forecast accountability portal

The static read-only portal is published at `/compare/` and linked from the home page. Select a UTC archive date to inspect completed fixtures from that archive, filter by supported market and competition, and compare archived probabilities with the final scores stored in that archive. It reports market-level observation counts, distinct fixtures, hit rate, Brier score, log loss, five probability calibration bands, engine/version coverage, eligible flat-stake ROI and the stored CLV proxy where available. It recomputes SHA-256 provenance for hashed forecasts in the browser; legacy forecasts without hashes remain separately labelled. Metrics are scoped to the selected archive and filters, not silently pooled across dates. Only completed fixtures with valid scores and supported market keys are included. ROI requires a fresh pre-forecast OddFeeds FT quote above 1.50; CLV requires the documented latest pre-kickoff snapshot proxy. Sparse samples and within-fixture correlation limit inference. This is descriptive accountability, not betting advice or a guarantee of performance.


## Cross-date historical research lab

The read-only research dashboard is published at `/history/` and linked from the home page. The scheduled daily workflow runs `scripts/research-history.mjs` after refreshing the daily archives and before publishing the Evidence Vault manifest. The script scans all available `archive-YYYY-MM-DD.json` files and writes `data/research-history.json`, which is included in the Evidence Vault manifest.

The index deduplicates by fixture ID and market key, retains the earliest valid pre-kickoff forecast, excludes forecasts timestamped at or after kickoff, and settles only completed fixtures with valid scores and supported market keys. It reports archive coverage, market and competition breakdowns, engine/version performance, Brier score, log loss, calibration, eligible ROI and the stored CLV proxy. SHA-256 digests are recomputed against the original forecast payload where available. Legacy unhashed records remain labelled as such.

Chronological walk-forward diagnostics compare each eligible engine-market forecast with the exact market's empirical outcome rate using only earlier settled fixtures. Both the engine-market history and baseline require at least 30 distinct prior fixtures; otherwise the evaluation is withheld as insufficient history. This is not automatic retraining. Rankings are descriptive, sample-size warnings are mandatory, and multiple markets from one fixture are correlated. CSV export contains the filtered settled observations. Missing odds or CLV are evidence gaps, not losses; ROI is N/A without eligible archived prices. The portal is not betting advice or a guarantee of predictive performance.


## Clustered uncertainty and time-stability diagnostics

The cross-date Historical Research Lab reports 95% percentile intervals from a deterministic, 1,000-replicate fixture-cluster bootstrap. The resampling unit is the fixture (competition + provider fixture ID), not each market row, so multiple markets from one match remain together in each resample. Hit-rate and Brier intervals are withheld below 20 distinct fixture clusters. The dashboard separately labels fewer than 30 fixtures as very small and fewer than 100 as preliminary; a larger sample is still monitored, not certified. These intervals describe sampling uncertainty under the observed archive and do not correct selection bias, source-feed errors, model drift, or future regime changes.

The monthly stability table groups settled observations by kickoff month and exact market, and reports the same cluster-bootstrap intervals. It is a descriptive stability check, not a significance test or a forecast of future performance. A month with fewer than 20 distinct fixture clusters has its interval withheld. ROI is only reported when eligible archived prices exist; a bootstrap ROI interval is not shown where the archive lacks a sufficient eligible price sample. Distinct fixtures, not the number of market rows, govern the minimum-sample warnings.


## Market-regime and competition calibration watch

The scheduled server audit now writes `audit.regimeWatch` alongside the operational anomaly watch. It compares the latest 30 distinct settled fixtures against the preceding 30, ordered by the prospective forecast timestamp. Cohorts are evaluated separately by exact market + engine + market-version and by competition + exact market + engine + market-version. Fixture identities include competition and provider fixture ID to avoid cross-competition collisions.

For each eligible window the report measures the five-band forecast-probability distribution, population outcome rate, mean predicted probability, calibration gap (mean probability minus observed outcome rate), expected calibration error and Brier score. Population stability index (PSI) compares the recent five-band probability distribution with the baseline distribution; PSI ≥ 0.25 is a review prompt. A calibration review prompt requires the recent absolute calibration gap to be at least 10 percentage points and to have worsened by at least 8 points. Cohorts without 30 distinct fixtures in each window are marked insufficient; they are not labelled healthy.

These thresholds are conservative operational heuristics, not formal significance tests. They do not adjust for multiple comparisons, changing competition mix within a cohort, source-feed errors, or unobserved confounders. A regime alert means inspect the data and model inputs; it does not prove model failure or imply a future loss. The dashboard exposes PSI, mean-probability movement, calibration-gap movement, window sizes and cohort status. The report is refreshed with the daily audit and included in the Evidence Vault through `data/audit.json`.


## Forecast-time input-data drift laboratory

New prospective forecasts record a compact feature vector alongside the existing input-quality snapshot: home/away goals for and against per game, points per game, games played, league goals per team-game, standings-table coverage, and form coverage. The vector is part of the forecast SHA-256 payload, so it cannot be silently changed without a digest mismatch. The source timestamp for standings is not provided by the feed and is therefore labelled UNVERIFIED; retrieval time is recorded but is not misrepresented as the provider's data-update time.

The daily audit scans only immutable prospective forecasts captured before kickoff. It excludes retro archives, post-kickoff records, and legacy forecasts without a feature vector rather than reconstructing missing historical inputs. It compares the latest 30 distinct fixture snapshots with the preceding 30, globally and by competition. Per-feature comparisons require at least 30 fixtures in each window and 25 non-missing values in each window. A mean movement of at least 1.5 baseline standard deviations is a review prompt. Coverage counts separately report legacy records, invalid vectors, eligibility, and complete versus partial form availability.

These checks currently monitor the feature snapshots that ORACLE actually records; they do not yet include verified injury/suspension data, independent xG feeds, training-time feature parity, or source-level freshness SLAs. ESPN standings retrieval time is not evidence of when the underlying standings were last updated. Feature drift can reflect a legitimate change in teams, competition mix or season phase and is not proof of a provider error or model failure. Insufficient sample sizes remain explicitly withheld.


## Independent source concordance and provider reliability

The scheduled audit now records a source-reliability snapshot comparing prospective ESPN fixture records with the independently supplied OddFeeds fixture catalogue. It records ESPN scoreboard and standings request attempts, successful responses, failures, empty standings responses and season-fallback use; it also records OddFeeds snapshot timestamp/age and advertised coverage. Fixture cross-checking is deliberately strict: normalized home and away names must match in the same order and kickoff times must be within four hours. Reversed home/away, kickoff-nearby name disagreements, unmatched fixtures and ambiguous matches are counted separately rather than silently accepted.

The daily job now creates/refreshes prospective archives for both the current UTC date and the next UTC date, preserving existing forecast snapshots. This gives the cross-provider monitor an upcoming fixture horizon to compare against the OddFeeds catalogue even when the current day's fixtures have already started. These next-day forecasts remain timestamped before kickoff and are still subject to the same immutable archive and settlement rules.\n\nThe cross-check only evaluates ESPN fixtures within the OddFeeds snapshot's advertised time horizon and uses a snapshot no older than 12 hours as current. A bounded 60-entry history supports a coverage-decline investigation prompt only after at least seven comparable prior snapshots and at least 20 eligible fixtures in the current snapshot; the threshold is the larger of 20 percentage points or three historical standard deviations. This is an operational coverage metric, not a provider accuracy score. A missing match can reflect provider coverage, team-name aliases, scheduling changes, or an incomplete catalogue and is not automatically a source error. The status distinguishes no overlap and partial overlap from an actual investigation alert; neither is labelled a provider failure because the catalogue may not cover the same leagues or fixtures. A coverage-decline alert requires a sustained historical baseline and sufficient overlapping fixture samples.

Source roles remain explicit: ESPN currently supplies fixture, standings and result data; OddFeeds independently cross-checks fixture identity and supplies bookmaker odds. ORACLE does not yet have a second independent final-score or standings provider, so this feature must not be described as independent result verification or multi-provider truth consensus. The report is included in data/audit.json, which is already covered by the Evidence Vault manifest. The dashboard shows source freshness, exact-match coverage, kickoff differences, identity discrepancies and request-health counts.


## Independent source concordance and OddFeeds coverage priority

The scheduled OddFeeds collector prioritizes upcoming pre-match fixtures within its 100-fixture per-run cap; live fixtures use only capacity remaining after the pre-match catalogue is covered. On busy slates, this can mean no live odds rows in a snapshot. The separate ESPN live-score feed remains unaffected. The snapshot retains the selected fixture catalogue even when no bookmaker quote is returned, so ORACLE can distinguish a provider-listed fixture with missing prices from a fixture absent from the snapshot. Coverage reports selected pre-match/live fixtures separately from fixtures with at least one quote.

The daily source-reliability audit compares ESPN's prospective fixture identity with the OddFeeds catalogue using normalized home/away names and a four-hour kickoff tolerance. It reports exact matches, reversed home/away, kickoff-near name disagreements, unmatched fixtures and ambiguous candidates, plus snapshot age and a rolling coverage baseline. This is fixture-catalogue concordance only: it does not independently validate results, standings, team form or source truth. No second independent results/standings provider is currently integrated. A missing match may reflect provider coverage, aliases or schedule differences; it is not automatically a provider failure. Missing odds remain unpriced evidence, never a fabricated price.


The concordance rate separates exact-name matches from probable aliases. Alias candidates require both home and away team names to independently reach a conservative similarity threshold (0.80), with kickoff within four hours; candidates with close competing matches are marked ambiguous. A shared kickoff window alone is not treated as evidence of a team-name disagreement. Exact and alias-adjusted rates are both shown so name formatting differences are visible without silently converting weak matches into verified fixtures.


## 2026 site navigation and research surfaces

The main interface is organized into five primary destinations:

1. **Overview** — current fixture pool, model estimates and system status.
2. **Fixtures** — date selection, fixture filters, picks and accumulator tools.
3. **Performance** — settled forecast scoring, calibration, archive review and backtesting.
4. **Intelligence** — model configurations, standings, probability matrix and football news.
5. **Research** — public forecast verification, forecast accountability, historical research and the integrity audit.

The interface displays user-facing dates and times in East Africa Time (Africa/Djibouti, UTC+3). Stored timestamps remain ISO-8601 UTC values so they can be compared and audited consistently.

## Forecast integrity audit

`scripts/integrity.mjs` produces `data/integrity.json` from the prospective forecast ledger and the latest OddFeeds snapshot. It reports quote-time eligibility, fixture-link coverage, invalid or missing quote fields, duplicate rows, potential same-timestamp price conflicts, market coverage and SHA-256 fingerprints of the source files. The daily archive and odds workflows regenerate this report.

The audit keeps prices attached to immutable forecasts separate from the latest snapshot. A quote is eligible only when it is a named-bookmaker full-time pre-match quote, its timestamp is no later than the forecast, its decimal price is valid, and it is no more than 15 minutes old. Later odds are never backfilled into historical forecasts.
