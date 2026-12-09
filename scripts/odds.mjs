#!/usr/bin/env node
/* ORACLE — OddFeeds snapshot collector. Pre-match fixtures are selected before live fixtures so the capped snapshot serves prospective forecasts first.
   Requires ODDFEEDS_API_KEY in the GitHub Actions environment.
   Free-tier budget: max 100 matches per run (ODDFEEDS_MAX_MATCHES can lower it); odds requests are charged per 25 IDs.
   The hourly schedule pairs with the hourly forecast run; a freshness guard skips
   collection when the published snapshot is under 40 minutes old (FORCE_ODDS=1 overrides),
   so overlapping triggers never double-spend the provider budget. */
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
/* Freshness guard: never re-spend the provider budget on an already-fresh snapshot. */
(function(){
  let existing=null;
  try{ existing=JSON.parse(fs.readFileSync(OUT,'utf8')); }catch{}
  const lastAt=existing&&existing.generatedAt?Date.parse(existing.generatedAt):NaN;
  if(!process.env.FORCE_ODDS && Number.isFinite(lastAt) && Date.now()-lastAt < 40*60*1000){
    console.log('Existing OddFeeds snapshot is under 40 minutes old; skipping collection (FORCE_ODDS=1 overrides).');
    process.exit(0);
  }
})();
const ENDPOINT = 'https://oddfeeds.com/api/v1/feeds';
const MAX_MATCHES = Math.min(100, Math.max(20, Number(process.env.ODDFEEDS_MAX_MATCHES) || 100));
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
/* Read ORACLE's latest prospective archive so the capped provider catalogue
   reserves capacity for fixtures the prediction engine is actually evaluating. */
function oddsNorm(s){return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase().replace(/\b(fc|cf|afc|sc|club|deportivo|football|soccer)\b/g,'').replace(/[^a-z0-9]/g,'');}
function oddsNameSimilarity(left,right){
  const x=oddsNorm(left),y=oddsNorm(right);
  if(!x||!y)return 0;
  if(x===y)return 1;
  if(x.includes(y)||y.includes(x))return Math.min(0.96,Math.min(x.length,y.length)/Math.max(x.length,y.length)+0.12);
  const grams=v=>{const out=new Set();for(let i=0;i<v.length-1;i++)out.add(v.slice(i,i+2));return out;};
  const gx=grams(x),gy=grams(y),common=[...gx].filter(v=>gy.has(v)).length;
  return gx.size+gy.size?2*common/(gx.size+gy.size):0;
}
const archiveFiles=fs.readdirSync(path.join(ROOT,'data')).filter(n=>/^archive-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort();
/* Search every current archive, not only the lexicographically latest date.
   A future-dated archive can otherwise hide today's forecast fixtures and
   silently leave the provider snapshot with zero ORACLE target links. */
const targetById=new Map();
for(const archiveName of archiveFiles){
  let archive;
  try{archive=JSON.parse(fs.readFileSync(path.join(ROOT,'data',archiveName),'utf8'));}
  catch(error){console.warn('Could not read ORACLE archive',archiveName,'for provider prioritization:',error.message);continue;}
  if(archive.retro||!Array.isArray(archive.matches))continue;
  for(const fixture of archive.matches){
    const kickoff=Date.parse(fixture&&fixture.kickoff),forecastAt=Date.parse(fixture&&fixture.forecastAt);
    if(!fixture||fixture.state!=='pre'||!fixture.forecastAt||!Number.isFinite(kickoff)||
      kickoff<=now||kickoff>to||!Number.isFinite(forecastAt)||forecastAt>now||
      !fixture.home?.name||!fixture.away?.name)continue;
    const id=String(fixture.id||'');
    if(!id)continue;
    const previous=targetById.get(id);
    if(!previous||Date.parse(previous.forecastAt)<forecastAt)targetById.set(id,fixture);
  }
}
const targetFixtures=[...targetById.values()];
function targetMatchFor(providerMatch){
  const ph=providerMatch.teams&&providerMatch.teams.home,pa=providerMatch.teams&&providerMatch.teams.away,pt=Date.parse(providerMatch.start);
  if(!ph||!pa||!Number.isFinite(pt))return null;
  const candidates=targetFixtures.map(f=>{
    const fh=oddsNameSimilarity(f.home.name,ph),fa=oddsNameSimilarity(f.away.name,pa);
    const delta=Math.abs(Date.parse(f.kickoff)-pt);
    return {fixture:f,homeSimilarity:fh,awaySimilarity:fa,delta,exact:fh===1&&fa===1,alias:fh>=0.92&&fa>=0.92};
  }).filter(x=>Number.isFinite(x.delta)&&x.delta<=4*60*60*1000&&(x.exact||x.alias))
    .sort((a,b)=>Number(b.exact)-Number(a.exact)||Math.min(b.homeSimilarity,b.awaySimilarity)-Math.min(a.homeSimilarity,a.awaySimilarity)||a.delta-b.delta);
  const best=candidates[0];
  if(!best)return null;
  if(candidates[1]&&Math.abs(candidates[1].delta-best.delta)<60000&&
    Math.abs(Math.min(candidates[1].homeSimilarity,candidates[1].awaySimilarity)-Math.min(best.homeSimilarity,best.awaySimilarity))<0.02)return null;
  return {matchType:best.exact?'exact':'high_confidence_alias',fixtureId:String(best.fixture.id),competition:String(best.fixture.league||'unknown'),
    homeSimilarity:+best.homeSimilarity.toFixed(3),awaySimilarity:+best.awaySimilarity.toFixed(3),kickoffDifferenceMinutes:+(best.delta/60000).toFixed(1)};
}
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
const selected = (allMatches || [])
  .filter(m => m && m.id && m.teams && m.teams.home && m.teams.away && m.start)
  .filter(m => {
    const t = Date.parse(m.start);
    return Number.isFinite(t) && t >= from && t <= to;
  })
  .map(m=>({...m,oracleTargetMatch:targetMatchFor(m)}))
  /* Keep a target fixture in the catalogue even when OddFeeds currently has no
     active market for it. This distinguishes fixture coverage from quote coverage.
     Non-target matches still require an active pre-match or in-play market. */
  .filter(m=>(m.active&&((m.active.prematch===1)||(m.active.inplay===1)))||m.oracleTargetMatch)
  /* Upcoming fixtures are the primary evidence for pre-kickoff forecasts.
     Live fixtures use capacity left after all available prematch fixtures. */
  .sort((a,b) => {
    const priority=x=>x.oracleTargetMatch?(x.oracleTargetMatch.matchType==='exact'?0:1):2;
    const targetPriority=priority(a)-priority(b);
    if(targetPriority)return targetPriority;
    const ap = a.active && a.active.prematch === 1 ? 0 : 1;
    const bp = b.active && b.active.prematch === 1 ? 0 : 1;
    return ap - bp || Date.parse(a.start) - Date.parse(b.start);
  }).slice(0, MAX_MATCHES);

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
const selectedById=new Map(selected.map(m=>[String(m.id),m]));
const matches = [...byMatch.values()]
  .map(m => ({ id: String(m.id), league_id: m.league_id || null, teams: m.teams, start: m.start, quotes: m.quotes,
    oracleTargetMatch:(selectedById.get(String(m.id))||{}).oracleTargetMatch||null }));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
const snapshot = {
  provider: 'OddFeeds', generatedAt: new Date().toISOString(),
  coverage: { tournaments: tournamentIds.length, leagues: leagueIds.length, selectedMatches: selected.length,
    prematchSelected: selected.filter(m=>m.active&&m.active.prematch===1).length,
    liveSelected: selected.filter(m=>m.active&&m.active.inplay===1).length,
    oracleTargetExactMatches:selected.filter(m=>m.oracleTargetMatch&&m.oracleTargetMatch.matchType==='exact').length,
    oracleTargetAliasMatches:selected.filter(m=>m.oracleTargetMatch&&m.oracleTargetMatch.matchType==='high_confidence_alias').length,
    oracleTargetFixtureCount:targetFixtures.length,
    pricedMatches: matches.filter(m => m.quotes.length).length },
  requestBudgetEstimate: 3 + Math.ceil(selected.length / 25),
  freeTierMonthlyLimit: 1000,
  matches
};
fs.writeFileSync(OUT, JSON.stringify(snapshot));
console.log('OddFeeds snapshot:', JSON.stringify(snapshot.coverage), 'estimated requests:', snapshot.requestBudgetEstimate);
