#!/usr/bin/env node
/* ORACLE — OddFeeds snapshot collector. Pre-match fixtures are selected before live fixtures so the capped snapshot serves prospective forecasts first.
   Requires ODDFEEDS_API_KEY in the GitHub Actions environment.
   Free-tier budget: max 100 matches per run; odds requests are charged per 25 IDs.
   Six-hour scheduled runs stay within the configured request budget; verify the provider's current quota before increasing frequency. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'odds.json');
const KEY = process.env.ODDFEEDS_API_KEY;
if (!KEY) {
  console.log('ODDFEEDS_API_KEY is not configured; skipping odds snapshot without changing existing data.');
  process.exit(0);
}
const ENDPOINT = 'https://oddfeeds.com/api/v1/feeds';
const MAX_MATCHES = 100;
const TYPE_IDS = [2,3,4,5,6,7,8,9,10,11,29,30,46,47];
const PERIOD_IDS = [0, 1, 6];

async function api(body) {
  for (let attempt = 0; attempt < 3; attempt++) {
    const response = await fetch(ENDPOINT, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + KEY, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(30000)
    });
    const json = await response.json();
    if (response.status === 429 && attempt < 2) {
      const retryAfter = Number(response.headers.get('retry-after')) * 1000;
      const waitMs = Math.max(65000, Number.isFinite(retryAfter) ? retryAfter : 0);
      console.warn('OddFeeds rate limit reached; retrying after', Math.ceil(waitMs / 1000), 'seconds.');
      await new Promise(resolve => setTimeout(resolve, waitMs));
      continue;
    }
    if (!response.ok || json.status === 'error') {
      throw new Error('OddFeeds HTTP ' + response.status + ': ' + (json.error || 'request failed'));
    }
    return json.data;
  }
  throw new Error('OddFeeds rate limit persisted after two backoff retries.');
}
const now = Date.now();
const from = now - 2 * 60 * 60 * 1000;
const to = now + 36 * 60 * 60 * 1000;
const tournaments = await api({ prematch: true, inplay: true });
const tournamentIds = (tournaments || [])
  .filter(x => (x.prematch_leagues_cnt || 0) + (x.inplay_leagues_cnt || 0) > 0)
  .sort((a,b) => ((b.prematch_leagues_cnt||0)+(b.inplay_leagues_cnt||0))-((a.prematch_leagues_cnt||0)+(a.inplay_leagues_cnt||0)))
  .map(x => x.id).filter(Number.isInteger).slice(0, 100);
if (!tournamentIds.length) throw new Error('OddFeeds returned no covered tournaments.');
const leagues = await api({ scope: 'leagues', tournament_ids: tournamentIds, prematch: true, inplay: true });
const leagueIds = (leagues || [])
  .filter(x => (x.prematch_matches_cnt || 0) + (x.inplay_matches_cnt || 0) > 0)
  .sort((a,b) => ((b.prematch_matches_cnt||0)+(b.inplay_matches_cnt||0))-((a.prematch_matches_cnt||0)+(a.inplay_matches_cnt||0)))
  .map(x => x.id).filter(Number.isInteger).slice(0, 100);
if (!leagueIds.length) throw new Error('OddFeeds returned no covered leagues.');
const allMatches = await api({ scope: 'matches', league_ids: leagueIds, prematch: true, inplay: true });
const candidates = (allMatches || [])
  .filter(m => m && m.id && m.teams && m.teams.home && m.teams.away && m.start)
  .filter(m => {
    const t = Date.parse(m.start);
    return Number.isFinite(t) && t >= from && t <= to &&
      ((m.active && m.active.prematch === 1) || (m.active && m.active.inplay === 1));
  });
const byKickoff=(a,b)=>Date.parse(a.start)-Date.parse(b.start);
const prematchCandidates=candidates.filter(m=>m.active&&m.active.prematch===1).sort(byKickoff);
const liveCandidates=candidates.filter(m=>m.active&&m.active.inplay===1).sort(byKickoff);
/* Reserve up to 80 slots for upcoming fixtures and 20 for live fixtures.
   If either pool is short, fill the remaining capacity from the other pool. */
const selected=[
  ...prematchCandidates.slice(0,80),
  ...liveCandidates.slice(0,20)
];
if(selected.length<MAX_MATCHES){
  const selectedIds=new Set(selected.map(m=>String(m.id)));
  const fill=[...prematchCandidates.slice(80),...liveCandidates.slice(20)]
    .filter(m=>!selectedIds.has(String(m.id)));
  selected.push(...fill.slice(0,MAX_MATCHES-selected.length));
}

const quoteRows = [];
for (let i = 0; i < selected.length; i += 100) {
  const ids = selected.slice(i, i + 100).map(m => m.id);
  const odds = await api({ scope: 'odds', match_ids: ids, odd_type_ids: TYPE_IDS, odd_period_ids: PERIOD_IDS, prematch: true, inplay: true });
  // Preserve the provider response bucket as the authoritative market mode.
  for (const q of ((odds && odds.prematch) || [])) quoteRows.push({ ...q, __oracleMode: 'PRE' });
  for (const q of ((odds && odds.inplay) || [])) quoteRows.push({ ...q, __oracleMode: 'LIVE' });
}
const byMatch = new Map(selected.map(m => [String(m.id), {
  id: String(m.id), teams: m.teams, start: m.start, league_id: m.league_id,
  active: m.active || {}, quotes: []
}]));
for (const q of quoteRows) {
  const target = byMatch.get(String(q.match_id));
  if (!target || q.active !== 1 || !Number.isFinite(Number(q.price)) || Number(q.price) <= 1) continue;
  target.quotes.push({
    bookmaker: { name: q.bookmaker && q.bookmaker.name || 'Unknown' },
    datetime: q.datetime || null, period_id: q.period_id, type_id: q.type_id,
    hc: q.hc == null ? 0 : Number(q.hc), price: Number(q.price),
    inplay: q.__oracleMode === 'LIVE'
  });
}
/* Keep the freshest quote per bookmaker and market/period/mode.
   The UI compares retained quotes across books; stale high prices must not
   replace a newer quote from the same bookmaker. Missing timestamps rank last. */
function quoteTime(value) {
  const raw = String(value || '');
  const normalized = /[zZ]|[+-]\\d\\d:\\d\\d$/.test(raw) ? raw : raw + 'Z';
  const parsed = Date.parse(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}
for (const match of byMatch.values()) {
  const retained = new Map();
  for (const q of match.quotes) {
    const book = String(q.bookmaker && q.bookmaker.name || 'Unknown').trim().toLowerCase();
    const key = [q.period_id, q.type_id, q.hc, q.inplay ? 1 : 0, book].join('|');
    const old = retained.get(key);
    const nextTime = quoteTime(q.datetime);
    const oldTime = old ? quoteTime(old.datetime) : null;
    if (!old || (nextTime != null && (oldTime == null || nextTime > oldTime))
      || (nextTime === oldTime && q.price > old.price)) retained.set(key, q);
  }
  match.quotes = [...retained.values()];
}
/* Retain the selected fixture catalogue even when no market quote is returned.
   This lets source-concordance distinguish "fixture covered, price missing"
   from "fixture absent from this provider snapshot". */
const matches = [...byMatch.values()]
  .map(m => ({ teams: m.teams, start: m.start, quotes: m.quotes }));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const snapshot = {
  provider: 'OddFeeds', generatedAt: new Date().toISOString(),
  coverage: { tournaments: tournamentIds.length, leagues: leagueIds.length, selectedMatches: selected.length,
    prematchSelected: selected.filter(m=>m.active&&m.active.prematch===1).length,
    liveSelected: selected.filter(m=>m.active&&m.active.inplay===1).length,
    pricedMatches: matches.filter(m=>m.quotes.length).length },
  requestBudgetEstimate: 3 + Math.ceil(selected.length / 25),
  freeTierMonthlyLimit: 1000,
  matches
};
fs.writeFileSync(OUT, JSON.stringify(snapshot));
console.log('OddFeeds snapshot:', JSON.stringify(snapshot.coverage), 'estimated requests:', snapshot.requestBudgetEstimate);
