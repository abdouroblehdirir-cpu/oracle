#!/usr/bin/env node
/* ORACLE Ω — deterministic release gate for the public forecast ledger.
   Read-only: validates published data and never edits forecasts or metrics. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const errors = [];
const warnings = [];
const pass = message => console.log('PASS  ' + message);
const fail = message => errors.push(message);
const warn = message => warnings.push(message);
const readJson = name => {
  const file = path.join(DATA, name);
  if (!fs.existsSync(file)) throw new Error(name + ' is missing');
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (error) { throw new Error(name + ' is invalid JSON: ' + error.message); }
};
const finite = Number.isFinite;
const in01 = value => finite(value) && value >= 0 && value <= 1;
const interval = (value, label, bounded = false) => {
  if (!value || !finite(value.low) || !finite(value.high) || value.low > value.high ||
      (bounded && (value.low < 0 || value.high > 1))) fail(label + ' interval is invalid');
};

let history, stack;
try { history = readJson('research-history.json'); }
catch (error) { fail(error.message); }
try { stack = readJson('stack.json'); }
catch (error) { fail(error.message); }

if (history) {
  if (history.schema !== 'oracle-historical-research-v2') fail('Unexpected research-history schema');
  if (history.methodology !== 'prospective-deduplicated-market-v1') fail('Unexpected history methodology');
  if (!finite(Date.parse(history.generatedAt))) fail('Research history has no valid generation timestamp');
  const c = history.coverage || {};
  for (const key of ['duplicatesSkipped', 'invalidProbabilities', 'invalidKickoffOrForecastTime',
                     'postKickoffForecastsExcluded', 'hashFailed']) {
    if (!finite(c[key]) || c[key] !== 0) fail('Coverage gate failed: ' + key + '=' + c[key]);
  }
  if (!finite(c.archives) || c.archives < 1) fail('No archive coverage is recorded');
  if (!finite(c.settledMarkets) || !finite(c.settledFixtures)) fail('Settled sample counts are missing');
  const o = history.overall || {};
  if (!finite(o.n) || o.n !== c.settledMarkets) fail('Overall n does not match settled-market coverage');
  if (!finite(o.fixtures) || o.fixtures !== c.settledFixtures) fail('Fixture count does not match settled coverage');
  if (!finite(o.hits) || o.hits < 0 || o.hits > o.n) fail('Hit count is outside the settled sample');
  if (!in01(o.hitRate) || !in01(o.meanProbability) || !in01(o.brier) ||
      !finite(o.logLoss) || o.logLoss < 0 || !in01(o.ece)) fail('One or more overall metrics are invalid');
  if (o.n > 0 && Math.abs(o.hitRate - o.hits / o.n) > 1e-9) fail('Hit rate does not reconcile to hits / n');
  const u = o.uncertainty || {};
  if (u.status !== 'cluster_bootstrap_95' || u.clusters !== o.fixtures ||
      !finite(u.iterations) || u.iterations < 1000) fail('95% fixture-cluster uncertainty metadata is incomplete');
  interval(u.hitRate, 'Hit-rate', true);
  interval(u.meanProbability, 'Mean-probability', true);
  interval(u.brier, 'Brier', true);
  interval(u.logLoss, 'Log-loss');
  interval(u.ece, 'ECE', true);
  if (o.pricedN === 0 || c.eligiblePricedMarkets === 0) {
    if (o.roi !== null && o.roi !== undefined) fail('ROI must remain unavailable when no eligible priced sample exists');
    warn('No eligible timestamped bookmaker prices: ROI / CLV / EV claims remain unavailable');
  }
  pass('Prospective ledger: n=' + o.n + ' market rows across ' + o.fixtures + ' fixture clusters');
  pass('Forecast chronology, probability validity, duplicate and hash-failure counters are clean');
  pass('Calibration metrics and 95% fixture-cluster intervals reconcile');
}

if (stack) {
  if (!stack.engine || !finite(stack.minSample) || stack.minSample < 1) fail('Stack learner metadata is incomplete');
  const entries = Object.entries(stack.keys || {});
  if (!entries.length) fail('Stack learner contains no market keys');
  for (const [key, model] of entries) {
    if (!finite(model.n) || model.n < 0) fail('Stack sample count invalid for ' + key);
    if (model.published) {
      if (model.n < stack.minSample || !finite(model.intercept)) fail('Published stack model lacks minimum sample / intercept: ' + key);
      for (const [name, weight] of Object.entries(model.weights || {})) {
        if (!finite(weight) || Math.abs(weight) > 2.500001) fail('Invalid clipped stack coefficient: ' + key + '/' + name);
      }
      for (const metric of ['loglossBase', 'loglossStack', 'brierBase', 'brierStack']) {
        if (!finite(model[metric]) || model[metric] < 0) fail('Invalid stack diagnostic: ' + key + '/' + metric);
      }
    }
  }
  if (String(stack.note || '').toLowerCase().includes('in-sample')) {
    warn('Stack diagnostics are explicitly in-sample; they are not out-of-sample proof of improvement');
  }
  pass('Stack learner schema and published coefficients validated (' + entries.length + ' markets)');
}

const archiveNames = fs.readdirSync(DATA).filter(name => /^archive-\\d{4}-\\d{2}-\\d{2}\\.json$/.test(name)).sort();
let fixtures = 0, marketRows = 0, badMarkets = 0, badTimes = 0, duplicateMarkets = 0;
for (const name of archiveNames) {
  let archive;
  try { archive = readJson(name); }
  catch (error) { fail(error.message); continue; }
  if (archive.retro || !Array.isArray(archive.matches)) continue;
  const seen = new Set();
  for (const fixture of archive.matches) {
    fixtures++;
    const markets = Array.isArray(fixture.markets) ? fixture.markets : [];
    if (!markets.length) continue;
    const kickoff = Date.parse(fixture.kickoff || '');
    const forecastAt = Date.parse(fixture.forecastAt || (fixture.forecastIntegrity || {}).capturedAt || '');
    if (!finite(kickoff) || !finite(forecastAt) || forecastAt >= kickoff) badTimes++;
    for (const market of markets) {
      marketRows++;
      const key = String(fixture.id) + '|' + String(market.key);
      if (seen.has(key)) duplicateMarkets++;
      seen.add(key);
      if (!in01(market.p)) badMarkets++;
    }
  }
}
if (!archiveNames.length) fail('No dated forecast archives found');
if (badTimes) fail(badTimes + ' archive fixtures have missing or post-kickoff forecast timestamps');
if (badMarkets) fail(badMarkets + ' archive market probabilities are outside [0,1] or non-numeric');
if (duplicateMarkets) fail(duplicateMarkets + ' duplicate fixture-market rows exist within archives');
if (archiveNames.length && !badTimes && !badMarkets && !duplicateMarkets) {
  pass('Archive sweep: ' + archiveNames.length + ' dated archives, ' + fixtures + ' fixtures, ' + marketRows + ' market rows');
}

if (warnings.length) for (const message of warnings) console.log('WARN  ' + message);
if (errors.length) {
  for (const message of errors) console.error('FAIL  ' + message);
  console.error('ORACLE release gate failed with ' + errors.length + ' error(s).');
  process.exitCode = 1;
} else {
  console.log('ORACLE release gate passed. No forecast, ledger or model data was modified.');
}
