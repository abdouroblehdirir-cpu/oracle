#!/usr/bin/env node
/* ORACLE — same-bookmaker pre-kickoff price movement tracker.
   Records the latest available pre-kickoff snapshot, not a guaranteed true closing line.
   Requires odds.json to retain bookmaker-specific quotes. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const oddsPath = path.join(DATA, 'odds.json');
if (!fs.existsSync(oddsPath)) {
  console.log('No OddFeeds snapshot; CLV update skipped.');
  process.exit(0);
}
let snapshot;
try { snapshot = JSON.parse(fs.readFileSync(oddsPath, 'utf8')); }
catch { console.log('Invalid odds snapshot; CLV update skipped.'); process.exit(0); }
if (snapshot.provider !== 'OddFeeds' || !Array.isArray(snapshot.matches)) {
  console.log('Unrecognized odds snapshot; CLV update skipped.');
  process.exit(0);
}
const norm = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase().replace(/\b(fc|cf|afc|sc|club|deportivo|football|soccer)\b/g, '').replace(/[^a-z0-9]/g, '');
const ts = value => {
  const raw = String(value || '');
  const parsed = Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(raw) ? raw : raw + 'Z');
  return Number.isFinite(parsed) ? parsed : null;
};
const marketMap = {
  H:[2,0], D:[3,0], A:[4,0], '1X':[5,0], '12':[6,0], X2:[7,0],
  BttsY:[10,0], BttsN:[11,0],
  'O1.5':[8,1.5], 'U1.5':[9,1.5], 'O2.5':[8,2.5], 'U2.5':[9,2.5],
  'O3.5':[8,3.5], 'U3.5':[9,3.5]
};
const matches = snapshot.matches;
/* Prefer the collector's verified ORACLE fixture-ID link. This preserves
   high-confidence provider aliases without weakening the kickoff guard.
   Exact normalized team-name matching remains a fallback for older snapshots. */
const byOracleFixtureId = new Map(matches
  .filter(x => x && x.oracleTargetMatch && x.oracleTargetMatch.fixtureId != null)
  .map(x => [String(x.oracleTargetMatch.fixtureId), x]));
let filesChanged = 0, quotesUpdated = 0;
for (const name of fs.readdirSync(DATA)) {
  if (!/^archive-\d{4}-\d{2}-\d{2}\.json$/.test(name)) continue;
  const file = path.join(DATA, name);
  let archive;
  try { archive = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { continue; }
  if (archive.retro || !Array.isArray(archive.matches)) continue;
  let changed = false;
  for (const fixture of archive.matches) {
    if (!fixture.forecastAt || !Array.isArray(fixture.markets) || !fixture.markets.length) continue;
    const forecastMs = ts(fixture.forecastAt), kickoffMs = ts(fixture.kickoff);
    if (forecastMs == null || kickoffMs == null) continue;
    const h = norm(fixture.home && fixture.home.name), a = norm(fixture.away && fixture.away.name);
    const linked = byOracleFixtureId.get(String(fixture.id));
    const item = linked
      ? (Math.abs((ts(linked.start) ?? Infinity) - kickoffMs) <= 4 * 60 * 60 * 1000 ? linked : null)
      : matches.find(x => norm(x.teams && x.teams.home) === h && norm(x.teams && x.teams.away) === a
          && Math.abs((ts(x.start) ?? Infinity) - kickoffMs) <= 4 * 60 * 60 * 1000);
    if (!item) continue;
    for (const market of fixture.markets) {
      const entry = market.odds;
      const spec = marketMap[market.key];
      if (!entry || entry.provider !== 'OddFeeds' || entry.period !== 'FT' || entry.inplay
        || entry.freshAtForecast !== true || Number(entry.price) <= 1.5 || !spec) continue;
      const entryMs = ts(entry.datetime);
      if (entryMs == null || entryMs > forecastMs) continue;
      const bookmaker = String(entry.bookmaker || '').trim();
      if (!bookmaker || bookmaker === 'Unknown') continue;
      const candidates = (item.quotes || []).filter(q =>
        Number(q.period_id) === 1 && Number(q.type_id) === spec[0]
        && Math.abs(Number(q.hc || 0) - spec[1]) < 0.001 && !q.inplay
        && String(q.bookmaker && q.bookmaker.name || '').trim() === bookmaker
        && Number(q.price) > 1
      ).map(q => ({ q, time: ts(q.datetime) }))
        .filter(x => x.time != null && x.time > forecastMs && x.time <= kickoffMs)
        .sort((x,y) => y.time - x.time);
      if (!candidates.length) continue;
      const latest = candidates[0], previous = market.clv;
      if (previous && ts(previous.observedAt) != null && latest.time <= ts(previous.observedAt)) continue;
      const entryPrice = Number(entry.price), latestPrice = Number(latest.q.price);
      market.clv = {
        provider: 'OddFeeds',
        method: 'same-bookmaker-raw-implied-probability-delta',
        status: 'latest-pre-kickoff-snapshot',
        bookmaker,
        entryPrice,
        latestPrice,
        entryDatetime: entry.datetime,
        observedAt: latest.q.datetime,
        snapshotAt: snapshot.generatedAt || null,
        entryImpliedProbability: 1 / entryPrice,
        latestImpliedProbability: 1 / latestPrice,
        deltaPp: (1 / latestPrice - 1 / entryPrice) * 100
      };
      changed = true;
      quotesUpdated++;
    }
  }
  if (changed) {
    fs.writeFileSync(file, JSON.stringify(archive));
    filesChanged++;
  }
}
console.log('Same-bookmaker latest pre-kickoff quote movement:', JSON.stringify({
  filesChanged, quotesUpdated, snapshotAt: snapshot.generatedAt || null,
  definition: 'raw implied-probability delta in percentage points; not de-vigged true closing-line value'
}));
