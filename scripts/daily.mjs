#!/usr/bin/env node
/* ORACLE 5D — daily automation (GitHub Actions or local):
   1. Ensures engine-pick archives exist for D-2, D-1 and today (real ESPN fixtures).
   2. Scores the previous days' archived picks against the real final results.
   3. Writes data/archive-<date>.json + data/audit.json (all-time stats and source-concordance diagnostics the site reads). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
fs.mkdirSync(DATA, { recursive: true });

globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const read = f => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
(0, eval)(read('models.js'));

const LEAGUES = ['eng.1','eng.2','esp.1','esp.2','ita.1','ita.2','ger.1','ger.2','fra.1','fra.2',
  'ned.1','por.1','tur.1','bel.1','sco.1','gre.1','den.1','swe.1','nor.1','usa.1',
  'bra.1','mex.1','arg.1','jpn.1','ksa.1','aus.1',
  'chi.1','col.1','uru.1','rus.1','aut.1','sui.1','irl.1','eng.3','eng.4',
  'bra.2','arg.2','mex.2','ned.2','ind.1','chn.1','rsa.1','eng.5','eng.w.1',
  'uefa.champions','uefa.europa','uefa.europa.conf'];
const SB = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
const ST = 'https://site.api.espn.com/apis/v2/sports/soccer/';

const TEAM_SCHED_CACHE = new Map();
async function pool(items, size, fn){ const out=new Array(items.length); let i=0;
  await Promise.all(Array.from({length:Math.max(1,Math.min(size,items.length))},async()=>{
    while(i<items.length){ const idx=i++; try{ out[idx]=await fn(items[idx]); }catch(e){ out[idx]=null; } }
  }));
  return out;
}
async function fetchTeamSchedule(league, teamId){
  const key=league+':'+String(teamId);
  if(TEAM_SCHED_CACHE.has(key)) return TEAM_SCHED_CACHE.get(key);
  let sched={results:null,h2h:[]};
  try{
    const r=await fetch(SB+league+'/teams/'+teamId+'/schedule',{signal:AbortSignal.timeout(15000)});
    if(r.ok){
      const j=await r.json();
      const done=(j.events||[]).filter(e=>e.competitions&&e.competitions[0]&&e.competitions[0].status
        &&e.competitions[0].status.type&&e.competitions[0].status.type.completed)
        .sort((a,b)=>String(b.date).localeCompare(String(a.date)));
      const results=[]; let gf=0,ga=0; const h2h=[]; const recent=[];
      for(const e of done){
        const c=e.competitions[0];
        const me=(c.competitors||[]).find(t=>String(t.team.id)===String(teamId));
        const op=(c.competitors||[]).find(t=>t!==me);
        if(!me||!op) continue;
        const s=me.score&&me.score.value!=null?Number(me.score.value):null;
        const o=op.score&&op.score.value!=null?Number(op.score.value):null;
        if(s==null||o==null) continue;
        gf+=s; ga+=o;
        results.push(s>o?'W':(s===o?'D':'L'));
        h2h.push({date:e.date,opponentId:String(op.team.id),ownerGoals:s,opponentGoals:o,ownerHome:me.homeAway==='home'});
        if(recent.length<5) recent.push({date:e.date,gf:s,ga:o,op:String(op.team.id)});
      }
      if(results.length){
        const splits={home:{gp:0,gf:0,ga:0},away:{gp:0,gf:0,ga:0}};
        for(const e of h2h){const b=e.ownerHome?splits.home:splits.away;b.gp++;b.gf+=e.ownerGoals;b.ga+=e.opponentGoals;}
        sched={results:{last5:results.join(''),gp:results.length,gf,ga,splits,recent},h2h};
      }
    }
  }catch(e){}
  TEAM_SCHED_CACHE.set(key,sched);
  return sched;
}
function buildFixtureIntel(homeSched, awaySched, homeId, awayId){
  let h2h=null;
  const meet=[]; const seenDates=new Set();
  for(const e of (homeSched.h2h||[])) if(e.opponentId===String(awayId) && !seenDates.has(e.date)){
    seenDates.add(e.date);
    meet.push({date:e.date, homeGoals:e.ownerHome?e.ownerGoals:e.opponentGoals, awayGoals:e.ownerHome?e.opponentGoals:e.ownerGoals, fixtureHomeWasEventHome:e.ownerHome});
  }
  for(const e of (awaySched.h2h||[])) if(e.opponentId===String(homeId) && !seenDates.has(e.date)){
    seenDates.add(e.date);
    meet.push({date:e.date, homeGoals:e.ownerHome?e.ownerGoals:e.opponentGoals, awayGoals:e.ownerHome?e.opponentGoals:e.ownerGoals, fixtureHomeWasEventHome:!e.ownerHome});
  }
  if(meet.length){
    meet.sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    const last=meet.slice(0,5); let gf=0,ga=0,w=0,d=0,l=0;
    for(const m of last){
      const fg=m.fixtureHomeWasEventHome?m.homeGoals:m.awayGoals;
      const ag=m.fixtureHomeWasEventHome?m.awayGoals:m.homeGoals;
      gf+=fg; ga+=ag; if(fg>ag)w++; else if(fg===ag)d++; else l++;
    }
    h2h={n:last.length, homeW:w, draws:d, awayW:l, gf, ga};
  }
  return {home:homeSched.results, away:awaySched.results, h2h};
}
const SOURCE_CALLS={espnScoreboard:{attempts:0,successes:0,failures:0,events:0},espnStandings:{attempts:0,successes:0,empty:0,failures:0,seasonFallbacks:0}};

const ymd = d => d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0');
const compact = d => ymd(d).replace(/-/g,'');
const eatDateParts = () => Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Djibouti',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));
const dayUTC = () => { const p=eatDateParts(); return new Date(Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day))); };
const addDays = (d,n) => { const x = new Date(d); x.setUTCDate(x.getUTCDate()+n); return x; };

async function getJSON(url){
  const c = new AbortController();
  const t = setTimeout(()=>c.abort(), 20000);
  try{
    const r = await fetch(url, { signal: c.signal });
    if(!r.ok) throw new Error('HTTP '+r.status);
    return await r.json();
  } finally { clearTimeout(t); }
}
function seasonYear(){ const p=eatDateParts(),year=Number(p.year),month=Number(p.month)-1; return month>=6?year:year-1; }

async function scoreboard(slug, day){
  SOURCE_CALLS.espnScoreboard.attempts++;
  let j;
  try{j=await getJSON(`${SB}${slug}/scoreboard?dates=${compact(day)}`);SOURCE_CALLS.espnScoreboard.successes++;}
  catch(error){SOURCE_CALLS.espnScoreboard.failures++;throw error;}
  const events=((j && j.events) || []);
  SOURCE_CALLS.espnScoreboard.events+=events.length;
  return events.map(ev=>{
    const c = (ev.competitions && ev.competitions[0]) || {};
    const h = (c.competitors||[]).find(x=>x.homeAway==='home') || {};
    const a = (c.competitors||[]).find(x=>x.homeAway==='away') || {};
    const st = (c.status || ev.status || {}).type || {};
    return { id:String(ev.id), league:slug, kickoff:ev.date,
      state: st.state||'pre', completed: !!st.completed,
      home:{ id:String(h.team&&h.team.id||''), name:(h.team&&h.team.displayName)||'?', form:h.form||'', score:h.score!=null?String(h.score):null },
      away:{ id:String(a.team&&a.team.id||''), name:(a.team&&a.team.displayName)||'?', form:a.form||'', score:a.score!=null?String(a.score):null } };
  }).filter(m=>m.home.id && m.away.id);
}
function parseStandings(j){
  const out = [];
  const walk = node=>{
    if(!node) return;
    if(node.standings && Array.isArray(node.standings.entries)){
      node.standings.entries.forEach(en=>{
        const st = {}; (en.stats||[]).forEach(s=>{ st[s.name] = s.value!=null ? s.value : (parseFloat(s.displayValue)||0); });
        out.push({ id:String(en.team&&en.team.id), name:(en.team&&(en.team.displayName||en.team.name))||'?',
          gp:st.gamesPlayed||0, w:st.wins||0, d:st.ties||0, l:st.losses||0,
          gf:st.pointsFor||0, ga:st.pointsAgainst||0, pts:st.points||0, rank:st.rank||0 });
      });
    }
    if(Array.isArray(node.children)) node.children.forEach(walk);
  };
  walk(j);
  return out.filter(x=>x.id && x.gp>0);
}
async function standings(slug, season){
  SOURCE_CALLS.espnStandings.attempts++;
  try{
    let rows=parseStandings(await getJSON(`${ST}${slug}/standings?season=${season}`));
    if(!rows.length){ try{ rows=parseStandings(await getJSON(`${ST}${slug}/standings?season=${season}&seasontype=1`)); }catch{ } }
    if(rows.length)SOURCE_CALLS.espnStandings.successes++;else SOURCE_CALLS.espnStandings.empty++;
    return rows;
  }catch{SOURCE_CALLS.espnStandings.failures++;return [];}
}
async function tablesFor(leagues){
  const season = seasonYear(), tables = {};
  await Promise.all(leagues.map(async lg=>{
    let rows = await standings(lg, season);
    if(!rows.length){ rows = await standings(lg, season-1); if(rows.length)SOURCE_CALLS.espnStandings.seasonFallbacks++; }
    tables[lg] = rows;
  }));
  return tables;
}
/* Standings snapshot for the site's offline fallback (standings change slowly). */
async function exportStandingsSnapshot(){
  const tables = await tablesFor(LEAGUES);
  const withRows = Object.entries(tables).filter(([,r])=>r.length);
  fs.writeFileSync(path.join(DATA,'standings.json'), JSON.stringify({
    generated: new Date().toISOString(), leagues: withRows.length, tables
  }));
  console.log('standings snapshot:', withRows.length+'/'+LEAGUES.length, 'leagues');
  return tables;
}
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
function providerTime(value){
  const raw=String(value||'').trim();
  if(!raw) return NaN;
  const zoned=/(?:Z|[+-]\d{2}:?\d{2})$/i.test(raw);
  return Date.parse(zoned?raw:raw+'Z');
}
/* Locate the fixture in the current odds snapshot once; shared by the single-price
   lookup and the multi-bookmaker consensus so both always see the same identity checks. */
function oddsItemFor(match){
  const file=path.join(DATA,'odds.json');
  if(!fs.existsSync(file)) return {fail:'snapshot_missing'};
  let snap; try{snap=JSON.parse(fs.readFileSync(file,'utf8'));}catch{return {fail:'snapshot_invalid'};}
  if(snap.provider!=='OddFeeds'||!Array.isArray(snap.matches)) return {fail:'provider_or_schema_mismatch'};
  const h=oddsNorm(match.home.name), a=oddsNorm(match.away.name), kick=Date.parse(match.kickoff);
  if(!h||!a||!Number.isFinite(kick)) return {fail:'fixture_identity_invalid'};
  const candidates=snap.matches.map(x=>{
    const providerHome=x.teams&&x.teams.home,providerAway=x.teams&&x.teams.away;
    const homeScore=oddsNameSimilarity(match.home.name,providerHome);
    const awayScore=oddsNameSimilarity(match.away.name,providerAway);
    return {item:x,delta:Math.abs(providerTime(x.start)-kick),homeScore,awayScore,
      exact:homeScore===1&&awayScore===1,alias:homeScore>=0.92&&awayScore>=0.92};
  }).filter(x=>Number.isFinite(x.delta)&&x.delta<=4*60*60*1000&&(x.exact||x.alias))
    .sort((x,y)=>Number(y.exact)-Number(x.exact)||Math.min(y.homeScore,y.awayScore)-Math.min(x.homeScore,x.awayScore)||x.delta-y.delta);
  if(!candidates.length) return {fail:'fixture_not_in_snapshot'};
  if(candidates[1]&&Math.abs(candidates[1].delta-candidates[0].delta)<60*1000&&
     Math.abs(Math.min(candidates[1].homeScore,candidates[1].awayScore)-Math.min(candidates[0].homeScore,candidates[0].awayScore))<0.02)
    return {fail:'ambiguous_fixture_match'};
  const identity={matchType:candidates[0].exact?'exact':'high_confidence_alias',
    homeSimilarity:+candidates[0].homeScore.toFixed(3),awaySimilarity:+candidates[0].awayScore.toFixed(3),
    kickoffDifferenceMinutes:+(candidates[0].delta/60000).toFixed(1)};
  return {snap,item:candidates[0].item,identity};
}
function archivedOddsFor(match, market, forecastAt){
  const o=oddsItemFor(match); if(o.fail) return {odds:null,reason:o.fail};
  const item=o.item, identity=o.identity, snap=o.snap;
  const map={H:[2,0],D:[3,0],A:[4,0],'1X':[5,0],'12':[6,0],X2:[7,0],BttsY:[10,0],BttsN:[11,0],
    'O1.5':[8,1.5],'U1.5':[9,1.5],'O2.5':[8,2.5],'U2.5':[9,2.5],'O3.5':[8,3.5],'U3.5':[9,3.5]};
  const spec=map[market.key]; if(!spec) return {odds:null,reason:'market_not_mapped'};
  const all=(item.quotes||[]).filter(x=>Number(x.period_id)===1&&Number(x.type_id)===spec[0]
    &&Math.abs(Number(x.hc||0)-spec[1])<0.001&&Number(x.price)>1);
  const prematch=all.filter(x=>!x.inplay);
  const dated=prematch.map(x=>({...x,_ts:providerTime(x.datetime)})).filter(x=>Number.isFinite(x._ts));
  const eligible=dated.filter(x=>x._ts<=Date.parse(forecastAt))
    .sort((x,y)=>y._ts-x._ts||Number(y.price)-Number(x.price));
  const q=eligible[0];
  if(!q){
    if(all.some(x=>x.inplay)&&!prematch.length) return {odds:null,reason:'inplay_only_quote'};
    if(!all.length) return {odds:null,reason:'market_quote_unavailable'};
    if(!prematch.length) return {odds:null,reason:'prematch_quote_unavailable'};
    if(!dated.length) return {odds:null,reason:'quote_timestamp_invalid'};
    return {odds:null,reason:'quote_after_forecast'};
  }
  const quoteTs=q._ts, forecastTs=Date.parse(forecastAt);
  return {reason:'matched',identity,odds:{provider:'OddFeeds',bookmaker:q.bookmaker&&q.bookmaker.name||'Unknown',
    price:Number(q.price),datetime:q.datetime,snapshotAt:snap.generatedAt,
    ageAtForecastMs:Math.max(0,forecastTs-quoteTs),freshAtForecast:forecastTs-quoteTs<=15*60*1000,
    period:'FT',inplay:false}};
}

/* External consensus, the only kind that is real and verifiable: the multi-bookmaker
   market itself. Per market, median pre-kickoff prices across bookmakers are de-vigged
   (three-way for 1X2, two-way for paired sides, double chance derived from the de-vigged
   1X2). No external prediction-site or 'AI consensus' feed is scraped — none is free,
   verifiable and licensed at hourly volume, and the engine never invents inputs. */
function marketConsensusFor(match, market, forecastAt){
  const o=oddsItemFor(match); if(o.fail) return null;
  const collect=(tid,line)=>(o.item.quotes||[])
    .filter(x=>Number(x.period_id)===1&&Number(x.type_id)===tid
      &&Math.abs(Number(x.hc||0)-line)<0.001&&Number(x.price)>1&&!x.inplay)
    .map(x=>({...x,_ts:providerTime(x.datetime)}))
    .filter(x=>Number.isFinite(x._ts)&&x._ts<=Date.parse(forecastAt));
  const med=arr=>{const p=arr.map(x=>Number(x.price)).sort((x,y)=>x-y);return p[Math.floor(p.length/2)];};
  const books=arr=>new Set(arr.map(x=>x.bookmaker&&x.bookmaker.name).filter(Boolean)).size;
  const threeWay=()=>{
    const q=[collect(2,0),collect(3,0),collect(4,0)];
    if(q.some(x=>!x.length)) return null;
    const imp=q.map(x=>1/med(x)),s=imp[0]+imp[1]+imp[2];
    return {imp:imp.map(v=>v/s),books:Math.min(...q.map(books))};
  };
  const mk=market.key;
  if(mk==='H'||mk==='D'||mk==='A'){
    const t=threeWay(); if(!t) return null;
    return {p:+t.imp[mk==='H'?0:mk==='D'?1:2].toFixed(4),books:t.books,devig:'three-way-1x2'};
  }
  const pair={'O1.5':[8,1.5,9,1.5],'U1.5':[9,1.5,8,1.5],'O2.5':[8,2.5,9,2.5],'U2.5':[9,2.5,8,2.5],
    'O3.5':[8,3.5,9,3.5],'U3.5':[9,3.5,8,3.5],'BttsY':[10,0,11,0],'BttsN':[11,0,10,0]}[mk];
  if(pair){
    const a=collect(pair[0],pair[1]),b=collect(pair[2],pair[3]);
    if(!a.length||!b.length) return null;
    const ia=1/med(a);
    return {p:+(ia/(ia+1/med(b))).toFixed(4),books:Math.min(books(a),books(b)),devig:'two-way'};
  }
  if(mk==='1X'||mk==='12'||mk==='X2'){
    const t=threeWay(); if(!t) return null;
    const [pH,pD,pA]=t.imp;
    const p=mk==='1X'?pH+pD:mk==='12'?pH+pA:pD+pA;
    return {p:+p.toFixed(4),books:t.books,devig:'from-three-way-1x2'};
  }
  return null;
}

function stableJSON(value){
  if(Array.isArray(value)) return '['+value.map(v=>v===undefined?'null':stableJSON(v)).join(',')+']';
  if(value&&typeof value==='object') return '{'+Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stableJSON(value[k])).join(',')+'}';
  return JSON.stringify(value);
}
function forecastIntegrityPayload(fixture){
  const p=fixture.forecastIntegrity||{};
  return {schema:'oracle-forecast-v1',fixture:{id:String(fixture.id),league:String(fixture.league),kickoff:String(fixture.kickoff),homeId:String(fixture.home&&fixture.home.id),awayId:String(fixture.away&&fixture.away.id)},
    forecastAt:fixture.forecastAt||p.capturedAt||null,capturedAt:p.capturedAt||null,source:p.source||null,model:p.model||null,
    marketsVersion:p.marketsVersion||null,quality:p.quality||null,x12:fixture.x12||null,
    pick:fixture.pick?{key:fixture.pick.key,p:fixture.pick.p,risk:fixture.pick.risk||null}:null,
    markets:(fixture.markets||[]).map(m=>({key:m.key,p:m.p})).sort((a,b)=>String(a.key).localeCompare(String(b.key)))};
}
function forecastDigest(fixture){return createHash('sha256').update(stableJSON(forecastIntegrityPayload(fixture))).digest('hex');}
function assertForecastIntegritySelfTest(){
  const sample={id:'self-test',league:'test.league',kickoff:'2026-12-09T12:00:00Z',home:{id:'1'},away:{id:'2'},
    forecastAt:'2026-12-08T12:00:00Z',x12:{h:0.4,d:0.3,a:0.3},pick:{key:'H',p:0.4,risk:'medium'},
    markets:[{key:'H',p:0.4},{key:'D',p:0.3}],forecastIntegrity:{capturedAt:'2026-12-08T12:00:00Z',source:'self-test',model:'test-v1',marketsVersion:'test-v1',quality:{eligible:true,missing:[]}}};
  const digest=forecastDigest(sample);
  if(!/^[a-f0-9]{64}$/.test(digest)) throw new Error('Forecast SHA-256 self-test produced an invalid digest');
  sample.markets[0].p=0.41;
  if(forecastDigest(sample)===digest) throw new Error('Forecast SHA-256 self-test failed to detect a modified probability');
}
assertForecastIntegritySelfTest();

function forecastInputQuality(match, standings, retrievedAt){
  const rows=Array.isArray(standings)?standings:[];
  const byId=id=>rows.find(r=>String(r.id)===String(id))||null;
  const home=byId(match.home.id), away=byId(match.away.id);
  const validTeam=row=>!!row && ['gp','gf','ga','pts'].every(k=>Number.isFinite(Number(row[k]))) &&
    Number(row.gp)>0 && Number(row.gf)>=0 && Number(row.ga)>=0 && Number(row.pts)>=0;
  const validRows=rows.filter(r=>Number(r.gp)>0 &&
    ['gp','gf','ga','pts'].every(k=>Number.isFinite(Number(r[k]))));
  const totalGp=validRows.reduce((n,r)=>n+Number(r.gp),0);
  const totalGoals=validRows.reduce((n,r)=>n+Number(r.gf)+Number(r.ga),0);
  const required={
    fixtureId:!!match.id, league:!!match.league,
    kickoff:Number.isFinite(Date.parse(match.kickoff)),
    homeTeamId:!!match.home.id, awayTeamId:!!match.away.id,
    homeStandings:validTeam(home), awayStandings:validTeam(away),
    leagueGoalBaseline:totalGp>0 && totalGoals>0
  };
  const missing=Object.keys(required).filter(k=>!required[k]);
  const formAvailable={home:typeof match.home.form==='string'&&match.home.form.length>0,
    away:typeof match.away.form==='string'&&match.away.form.length>0};
  const eligible=missing.length===0;
  return {
    eligibility:eligible?(formAvailable.home&&formAvailable.away?'ELIGIBLE':'ELIGIBLE_WITH_FORM_FALLBACK'):'INSUFFICIENT_DATA',
    requiredInputs:required, missingInputs:missing,
    completeness:{available:Object.values(required).filter(Boolean).length,total:Object.keys(required).length},
    standings:{provider:'ESPN standings',retrievedAt,sourceUpdatedAt:null,sourceFreshness:'UNVERIFIED',
      validTeamRows:validRows.length,homeGames:home&&Number(home.gp)||null,awayGames:away&&Number(away.gp)||null},
    featureVector:{
      homeGoalsForPerGame:validTeam(home)?Number(home.gf)/Number(home.gp):null,
      homeGoalsAgainstPerGame:validTeam(home)?Number(home.ga)/Number(home.gp):null,
      homePointsPerGame:validTeam(home)?Number(home.pts)/Number(home.gp):null,
      awayGoalsForPerGame:validTeam(away)?Number(away.gf)/Number(away.gp):null,
      awayGoalsAgainstPerGame:validTeam(away)?Number(away.ga)/Number(away.gp):null,
      awayPointsPerGame:validTeam(away)?Number(away.pts)/Number(away.gp):null,
      homeGamesPlayed:validTeam(home)?Number(home.gp):null,
      awayGamesPlayed:validTeam(away)?Number(away.gp):null,
      leagueGoalsPerTeamGame:totalGp>0?totalGoals/(2*totalGp):null,
      standingsCoverage:validRows.length,
      formCoverage:(formAvailable.home?1:0)+(formAvailable.away?1:0)
    },
    formAvailable
  };
}
async function buildArchive(day, retro=false){
  const d = ymd(day), archivePath = path.join(DATA, `archive-${d}.json`);
  /* Refresh today's board on each run, but never overwrite a forecast already saved before kickoff. */
  const previous = !retro && fs.existsSync(archivePath) ? JSON.parse(fs.readFileSync(archivePath, 'utf8')) : null;
  const previousById = new Map((previous && previous.matches || []).map(m=>[String(m.id),m]));
  const generatedAt = new Date();
  const boards = await Promise.all(LEAGUES.map(async s=>{ try{ return await scoreboard(s, day); }catch{ return []; } }));
  const matches = boards.flat().sort((a,b)=>String(a.kickoff).localeCompare(String(b.kickoff)));
  const tables = await tablesFor([...new Set(matches.map(m=>m.league))]);
  const standingsRetrievedAt = new Date().toISOString();
  /* Team intel: real last-5 results with goals + verified H2H from ESPN team schedules. */
  const eligiblePre = matches.filter(m=>!retro && m.state==='pre' && Number.isFinite(Date.parse(m.kickoff)) && Date.parse(m.kickoff)>generatedAt.getTime());
  const teamIds=[...new Set(eligiblePre.flatMap(m=>[String(m.home.id),String(m.away.id)].map(id=>m.league+':'+id)))];
  await pool(teamIds, 6, async key=>{
    const [lg,id]=key.split(':');
    await fetchTeamSchedule(lg,id);
    return null;
  });
  /* Empirical per-league home advantage from the real completed home/away matches already
     fetched for team intel: home goals ÷ away goals across each fixture team's schedule.
     The engine blends this with its 1.13/0.95 prior ratio, shrunk by sample size and
     bounded ±8%; leagues without enough scored matches keep the global prior. */
  const leagueHomeAdv=new Map();
  for(const lg of [...new Set(eligiblePre.map(m=>m.league))]){
    let hg=0, ag=0, n=0;
    for(const [key,val] of TEAM_SCHED_CACHE.entries()){
      if(!key.startsWith(lg+':')||!val||!Array.isArray(val.h2h)) continue;
      for(const e of val.h2h){
        const hs=e.ownerHome?e.ownerGoals:e.opponentGoals, as=e.ownerHome?e.opponentGoals:e.ownerGoals;
        if(!Number.isFinite(hs)||!Number.isFinite(as)) continue;
        hg+=hs; ag+=as; n++;
      }
    }
    if(n>=40&&hg>0&&ag>0) leagueHomeAdv.set(lg,{n, homeGoals:hg, awayGoals:ag, ratio:+(hg/ag).toFixed(4)});
  }
  const intelMap=new Map();
  for(const m of eligiblePre){
    const intel=buildFixtureIntel(
      TEAM_SCHED_CACHE.get(m.league+':'+String(m.home.id))||{results:null,h2h:[]},
      TEAM_SCHED_CACHE.get(m.league+':'+String(m.away.id))||{results:null,h2h:[]},
      m.home.id, m.away.id);
    intel.homeAdv=leagueHomeAdv.get(m.league)||null;
    intelMap.set(String(m.id), intel);
  }
  /* Shot-pressure intel from the accumulated shot ledger: per team the average shots on
     target over its most recent scored-stat matches, and the league's average per
     team-match. The engine converts the ratio into a bounded ±4% expected-goals shift
     (square-root damped, n/(n+12) shrink, minimum 6 shot matches). Teams or leagues
     without enough harvested matches keep no shot shift — missing data stays missing. */
  let shotStore={teams:{}};
  try{ const parsed=JSON.parse(fs.readFileSync(path.join(DATA,'team-shots.json'),'utf8')); if(parsed&&parsed.teams) shotStore=parsed; }catch(e){}
  const leagueSot=new Map();
  for(const lg of [...new Set(eligiblePre.map(m=>m.league))]){
    let sum=0,n=0;
    for(const [key,list] of Object.entries(shotStore.teams)){
      if(!key.startsWith(lg+':')||!Array.isArray(list)) continue;
      for(const e of list){ if(Number.isFinite(e.sot)&&e.sot>=0){ sum+=e.sot; n++; } }
    }
    if(n>=80&&sum>0) leagueSot.set(lg,{sot:sum/n,n});
  }
  const teamSot=(lg,teamId)=>{
    const list=shotStore.teams[lg+':'+String(teamId)];
    if(!Array.isArray(list)) return null;
    const recent=list.filter(e=>Number.isFinite(e.sot)&&e.sot>=0).slice(0,8);
    if(recent.length<6) return null;
    const faced=list.filter(e=>Number.isFinite(e.aSot)&&e.aSot>=0).slice(0,8);
    const out={ sot:recent.reduce((s2,e)=>s2+e.sot,0)/recent.length, n:recent.length };
    if(faced.length>=6){ out.aSot=faced.reduce((s2,e)=>s2+e.aSot,0)/faced.length; out.aN=faced.length; }
    return out;
  };
  for(const m of eligiblePre){
    const intel=intelMap.get(String(m.id));
    if(!intel) continue;
    const l=leagueSot.get(m.league)||null;
    const h=teamSot(m.league,m.home.id), a=teamSot(m.league,m.away.id);
    if(l&&h&&a) intel.shots={home:h,away:a,leagueSot:l.sot};
  }
  /* Auto-calibration: bounded risk-tier adjustment from the most recent 30 resolved forecasts. */
  let autoCalib=1, autoCalibMeta=null;
  try{
    const prevAudit=JSON.parse(fs.readFileSync(path.join(DATA,'audit.json'),'utf8'));
    const rows=[]; Object.values(prevAudit.marketPicks||{}).forEach(rs=>rows.push(...(rs||[])));
    rows.sort((a,b)=>String(b.forecastAt||'').localeCompare(String(a.forecastAt||'')));
    const recent=rows.filter(r=>r.resolved!==null&&r.resolved!==undefined).slice(0,30);
    if(recent.length>=20){
      const meanP=recent.reduce((s2,r)=>s2+Number(r.p),0)/recent.length;
      const hitRate=recent.filter(r=>r.resolved===true).length/recent.length;
      autoCalib=Math.min(1.1,Math.max(0.9,1+(hitRate-meanP)));
      autoCalibMeta={sample:recent.length,meanProbability:+meanP.toFixed(4),realizedHitRate:+hitRate.toFixed(4),riskTierFactor:+autoCalib.toFixed(3),note:'Bounded ±10% risk-tier adjustment; probabilities themselves are never inflated.'};
    }
  }catch(e){}
  /* Closed loop: band-wise corrections learned from the resolved ledger (the same
     rows the continuous back-test scores) are applied to every new forecast.
     Bounded ±10%, shrunk by sample size; locked forecasts stay immutable. */
  let bandCalib=[]; let groupCalibCache=[]; let keyCalibCache=[]; let logitCalibCache=[];
  try{
    const prevAudit2=JSON.parse(fs.readFileSync(path.join(DATA,'audit.json'),'utf8'));
    const rows2=[]; Object.values(prevAudit2.marketPicks||{}).forEach(rs=>rows2.push(...(rs||[])));
    const resolved=rows2.filter(r=>r.resolved!==null&&r.resolved!==undefined&&Number.isFinite(Number(r.p)));
    const bins=Array.from({length:5},()=>({n:0,sumP:0,hits:0}));
    resolved.forEach(r=>{const pr=Math.min(0.9999,Math.max(0,Number(r.p)));const b=bins[Math.min(4,Math.floor(pr*5))];b.n++;b.sumP+=pr;b.hits+=r.resolved?1:0;});
    bandCalib=bins.map((b,i)=>{
      if(b.n<10||!b.sumP) return {band:(i*20)+'-'+((i+1)*20)+'%',n:b.n,factor:1};
      const meanP=b.sumP/b.n, observed=b.hits/b.n;
      const raw=Math.min(1.2,Math.max(0.8,observed/meanP));
      const w=b.n/(b.n+30);
      const factor=Math.min(1.1,Math.max(0.9,1+w*(raw-1)));
      return {band:(i*20)+'-'+((i+1)*20)+'%',n:b.n,meanProbability:+meanP.toFixed(4),observedRate:+observed.toFixed(4),factor:+factor.toFixed(4)};
    });
    if(autoCalibMeta) autoCalibMeta.bandCalibration={bins:bandCalib,note:'Band-wise corrections learned from the resolved ledger (back-test closed loop); bounded ±10% and shrunk by sample size.'};
    /* Market-group corrections: the same closed loop, per market family × band cell. */
    const cells=new Map();
    for(const r of resolved){
      const g=grpOf(r.key);
      const bi=Math.min(4,Math.floor(Math.min(0.9999,Math.max(0,Number(r.p)))*5));
      const ck=g+'|'+bi;
      if(!cells.has(ck)) cells.set(ck,{group:g,band:bandCalib[bi].band,n:0,sumP:0,hits:0});
      const c=cells.get(ck); c.n++; c.sumP+=Number(r.p); c.hits+=r.resolved?1:0;
    }
    let groupCalib=[];
    for(const c of cells.values()){
      if(c.n<15||!c.sumP) continue;
      const meanP=c.sumP/c.n, observed=c.hits/c.n;
      const raw=Math.min(1.2,Math.max(0.8,observed/meanP));
      const w=c.n/(c.n+30);
      const factor=Math.min(1.1,Math.max(0.9,1+w*(raw-1)));
      groupCalib.push({group:c.group,band:c.band,n:c.n,meanProbability:+meanP.toFixed(4),observedRate:+observed.toFixed(4),factor:+factor.toFixed(4)});
    }
    groupCalib.sort((a,b)=>b.n-a.n);
    groupCalibCache=groupCalib;
    if(autoCalibMeta) autoCalibMeta.groupBandCalibration={cells:groupCalib.slice(0,12),note:'Market-group × band corrections from the resolved ledger; each bounded ±10% and shrunk by sample size; combined with band factors and clamped to ±15% total.'};
    /* Key-level corrections: the finest loop layer, per exact market key (12, D, O2.5, …).
       Requires n ≥ 20 per key, bounded ±10% and shrunk harder (n/(n+40)) because per-key
       samples grow slowly; combined effect with band and group factors stays clamped ±15%. */
    const keyCells=new Map();
    for(const r of resolved){
      const ck=String(r.key);
      if(!keyCells.has(ck)) keyCells.set(ck,{n:0,sumP:0,hits:0});
      const c=keyCells.get(ck); c.n++; c.sumP+=Number(r.p); c.hits+=r.resolved?1:0;
    }
    const keyCalib=[];
    for(const [k,c] of keyCells.entries()){
      if(c.n<20||!c.sumP) continue;
      const meanP=c.sumP/c.n, observed=c.hits/c.n;
      const raw=Math.min(1.2,Math.max(0.8,observed/meanP));
      const w=c.n/(c.n+40);
      const factor=Math.min(1.1,Math.max(0.9,1+w*(raw-1)));
      keyCalib.push({key:k,n:c.n,meanProbability:+meanP.toFixed(4),observedRate:+observed.toFixed(4),factor:+factor.toFixed(4)});
    }
    keyCalib.sort((a,b)=>b.n-a.n);
    keyCalibCache=keyCalib;
    if(autoCalibMeta) autoCalibMeta.keyCalibration={cells:keyCalib,note:'Per-key corrections from the resolved ledger; n ≥ 20, bounded ±10% and shrunk (n/(n+40)); combined with band and group factors, total clamped ±15%.'};
    /* Logit-space recalibration (Platt-style): the multiplicative layers above are bounded
       and saturate exactly where miscalibration is largest (extreme favorites/longshots).
       A per-group affine map in log-odds — z' = A·logit(p)+B, fitted by gradient descent on
       the full resolved ledger — corrects overconfidence smoothly and monotonically.
       Shrunk toward identity by sample size (n/(n+60), both classes ≥15 required), applied
       shift bounded |Δlogit| ≤ 0.8; in-sample log-loss before/after is published for audit.
       Applied after the band/group/key layers; the market anchor blends on top. */
    const logitCells=new Map();
    for(const r of resolved){
      const g=grpOf(String(r.key));
      if(!logitCells.has(g)) logitCells.set(g,{n:0,zs:[],ys:[]});
      const c=logitCells.get(g);
      const pr=Number(r.p);
      if(!Number.isFinite(pr)||pr<=0.0005||pr>=0.9995) continue;
      c.n++; c.zs.push(Math.log(pr/(1-pr))); c.ys.push(r.resolved?1:0);
    }
    const logitCalib=[];
    for(const [g,c] of logitCells.entries()){
      const hits=c.ys.reduce((s2,y)=>s2+y,0), misses=c.n-hits;
      if(c.n<60||hits<15||misses<15) continue;
      let A=1,B=0; const LR=0.1,ITERS=600,L2=0.02;
      for(let it=0;it<ITERS;it++){
        let gA=0,gB=0;
        for(let i=0;i<c.zs.length;i++){ const d=1/(1+Math.exp(-(A*c.zs[i]+B)))-c.ys[i]; gA+=d*c.zs[i]; gB+=d; }
        gA/=c.zs.length; gB/=c.zs.length;
        A-=LR*(gA+L2*(A-1)); B-=LR*(gB+L2*B);
      }
      if(!Number.isFinite(A)||!Number.isFinite(B)) continue;
      const w=c.n/(c.n+60);
      const A2=Math.min(2.5,Math.max(0.4,1+w*(A-1))), B2=w*B;
      const sig=z2=>1/(1+Math.exp(-z2));
      let llB=0,llA=0;
      for(let i=0;i<c.zs.length;i++){
        const p0=sig(c.zs[i]);
        let z2=A2*c.zs[i]+B2; z2=Math.min(c.zs[i]+0.8,Math.max(c.zs[i]-0.8,z2));
        const p1=sig(z2);
        llB-=c.ys[i]?Math.log(Math.max(1e-12,p0)):Math.log(Math.max(1e-12,1-p0));
        llA-=c.ys[i]?Math.log(Math.max(1e-12,p1)):Math.log(Math.max(1e-12,1-p1));
      }
      llB/=c.zs.length; llA/=c.zs.length;
      logitCalib.push({group:g,n:c.n,A:+A2.toFixed(4),B:+B2.toFixed(4),loglossBefore:+llB.toFixed(4),loglossAfter:+llA.toFixed(4)});
    }
    logitCalib.sort((a,b)=>b.n-a.n);
    logitCalibCache=logitCalib;
    if(autoCalibMeta) autoCalibMeta.logitCalibration={cells:logitCalib.slice(0,10),note:"Per-group logit-space recalibration (z' = A·logit(p)+B) fitted on the full resolved ledger; shrunk toward identity by n/(n+60), both classes ≥15 required, applied shift bounded |Δlogit| ≤ 0.8; log-loss before/after is in-sample on the fitting ledger. Applied after the band/group/key layers, before the market anchor."};
  }catch(e){}
  const bandFactor=p2=>{ const b=bandCalib[Math.min(4,Math.floor(Math.min(0.9999,Math.max(0,p2))*5))]; return b&&b.factor?b.factor:1; };
  const groupFactor=(key,p2)=>{ const g=grpOf(key); const bi=Math.min(4,Math.floor(Math.min(0.9999,Math.max(0,p2))*5)); const c=groupCalibCache.find(x=>x.group===g&&x.band===bandCalib[bi].band); return c&&c.factor?c.factor:1; };
  const keyFactor=key=>{ const c=keyCalibCache.find(x=>x.key===key); return c&&c.factor?c.factor:1; };
  const logitApply=(key,p2)=>{ const g=grpOf(key); const c=logitCalibCache.find(x=>x.group===g); if(!c) return p2;
    const p0=Math.min(0.9995,Math.max(0.0005,p2)); const z=Math.log(p0/(1-p0));
    let z2=c.A*z+c.B; z2=Math.min(z+0.8,Math.max(z-0.8,z2));
    const p3=1/(1+Math.exp(-z2)); return Math.abs(p3-p2)<1e-9?p2:p3; };
  /* Stacking meta-learner: L2-logistic models over the ten per-paradigm probabilities,
     trained hourly on the resolved ledger to minimize log-loss. Applied only to keys
     with a published model (n >= 30), blended by sample size, bounded ±10%. */
  let stackModel=null;
  try{ stackModel=JSON.parse(fs.readFileSync(path.join(DATA,'stack.json'),'utf8')); }catch(e){}
  /* 1X2 features come from all ten paradigms; O/U and BTTS only from the eight
     score-matrix paradigms (Elo and Davidson emit no goal-level distribution). */
  const X12_PARAS=['POI','DC','ELO','NB','FORM','BAY','BVP','SKM','NRM','DBT'];
  const MATRIX_PARAS=['POI','DC','NB','FORM','BAY','BVP','SKM','NRM'];
  const stackFeat=(p,key)=>{ const pg=p.paradigms||{};
    const v=pa=>key==='H'?pg[pa]&&pg[pa].h
      :key==='D'?pg[pa]&&pg[pa].d
      :key==='A'?pg[pa]&&pg[pa].a
      :key==='1X'?(Number.isFinite(pg[pa]&&pg[pa].h)&&Number.isFinite(pg[pa]&&pg[pa].d)?pg[pa].h+pg[pa].d:null)
      :key==='X2'?(Number.isFinite(pg[pa]&&pg[pa].d)&&Number.isFinite(pg[pa]&&pg[pa].a)?pg[pa].d+pg[pa].a:null)
      :key==='O2.5'?pg[pa]&&pg[pa].o25
      :key==='U2.5'?(Number.isFinite(pg[pa]&&pg[pa].o25)?1-pg[pa].o25:null)
      :key==='BttsY'?pg[pa]&&pg[pa].btts
      :key==='BttsN'?(Number.isFinite(pg[pa]&&pg[pa].btts)?1-pg[pa].btts:null)
      :null;
    const list=(key==='H'||key==='D'||key==='A'||key==='1X'||key==='X2')?X12_PARAS:MATRIX_PARAS;
    const vals=list.map(pa=>{ const x=v(pa); return (x==null||!Number.isFinite(x))?null:x; });
    return {list, vals}; };
  const stackFactor=(key,p2)=>{
    const km=stackModel&&stackModel.keys&&stackModel.keys[key];
    if(!km||!km.published||!km.weights) return 1;
    const {list,vals}=stackFeat(p2,key);
    if(vals.some(v=>v===null)) return 1;
    const wlist=Object.keys(km.weights);
    let z=km.intercept;
    wlist.forEach(pa=>{ const i=list.indexOf(pa); if(i<0) return; const c=Math.min(0.999,Math.max(0.001,vals[i])); z+=km.weights[pa]*Math.log(c/(1-c)); });
    const pStack=1/(1+Math.exp(-z));
    const w=km.n/(km.n+50);
    return Math.min(1.1,Math.max(0.9,1+w*(pStack/p2-1)));
  };
  const out = matches.map(m=>{
    const prior = previousById.get(String(m.id));
    const base = { id:m.id, league:m.league, kickoff:m.kickoff, state:m.state, completed:m.completed,
      home:{ id:m.home.id, name:m.home.name, form:m.home.form, score:m.home.score },
      away:{ id:m.away.id, name:m.away.name, form:m.away.form, score:m.away.score }, pick:null, markets:[] };
    /* Existing forecasts are immutable; update only the real match status/score fields. */
    if(prior && ((Array.isArray(prior.markets)&&prior.markets.length) || prior.pick)){
      /* Repair display-only selection text for the 12 market; probabilities and forecast time stay immutable. */
      const fixedSel = m.home.name+' or '+m.away.name;
      const priorMarkets = (prior.markets||[]).map(saved =>
        saved.key==='12' ? { ...saved, sel:fixedSel } : saved);
      const priorPick = prior.pick
        ? { ...prior.pick, sel:prior.pick.key==='12' ? fixedSel : prior.pick.sel }
        : null;
      return { ...prior, pick:priorPick, markets:priorMarkets, state:m.state, completed:m.completed,
        home:{ ...prior.home, score:m.home.score }, away:{ ...prior.away, score:m.away.score } };
    }
    const kickoffMs = Date.parse(m.kickoff);
    const eligible = !retro && m.state==='pre' && Number.isFinite(kickoffMs) && kickoffMs>generatedAt.getTime();
    const intel = intelMap.get(String(m.id)) || null;
    if(eligible){
      const p = predictMatch(m, tables[m.league]||[], intel);
      if(p){
        if(intel && (intel.home||intel.away||intel.h2h)) base.teamIntel = intel;
        const stack={}; ['H','D','A','1X','X2','O2.5','U2.5','BttsY','BttsN'].forEach(key=>{ const {list,vals}=stackFeat(p,key); if(!vals.some(v=>v===null)){ const o={}; list.forEach((pa,i)=>o[pa]=+vals[i].toFixed(4)); stack[key]=o; } });
        if(Object.keys(stack).length) base.stack = stack;
        let mk = buildMarkets(p, m, autoCalib).filter(x=>!x.key.startsWith('CS'));
        if(bandCalib.some(b=>b.factor!==1)||groupCalibCache.length||keyCalibCache.length) mk = mk.map(x=>{ let f=bandFactor(x.p)*groupFactor(x.key,x.p)*keyFactor(x.key)*stackFactor(x.key,p); f=Math.min(1.15,Math.max(0.85,f)); if(Math.abs(f-1)<1e-9) return x; const p2=Math.min(0.995,Math.max(0.005,x.p*f)); return { ...x, p:p2, risk:riskOf(p2,autoCalib), fair:1/p2 }; });
        if(logitCalibCache.length) mk = mk.map(x=>{ const p2=logitApply(x.key,x.p); if(p2===x.p) return x; return { ...x, p:p2, risk:riskOf(p2,autoCalib), fair:1/p2 }; });
        /* Market-anchored blending: where a pre-kickoff de-vigged consensus from ≥2 real
           bookmakers exists, the engine probability is pulled toward it — weight scales
           with book count (α up to 0.25 at 20+ books) and the shift is clamped ±10%.
           Quotes are ≤ forecastAt (no look-ahead); the consensus probability and the exact
           α used are persisted for audit. Markets without a consensus are unchanged. */
        base.markets = mk.map(x=>{ const oddsResult=archivedOddsFor(m,{key:x.key},generatedAt.toISOString()); const mkt=marketConsensusFor(m,{key:x.key},generatedAt.toISOString());
          let p3=x.p, mktBlend;
          if(mkt&&Number.isFinite(mkt.p)&&mkt.p>0&&Number.isFinite(mkt.books)&&mkt.books>=2){
            const alpha=Math.min(0.25,0.5*Math.min(1,mkt.books/40));
            const raw=x.p*(1-alpha)+mkt.p*alpha;
            p3=Math.min(x.p*1.10,Math.max(x.p*0.90,raw));
            if(Math.abs(p3-x.p)>1e-9) mktBlend={p:+mkt.p.toFixed(4),books:mkt.books,alpha:+alpha.toFixed(3)};
          }
          return { key:x.key, label:x.label, sel:x.sel, p:+p3.toFixed(6), risk:riskOf(p3,autoCalib), reason:x.reason, fair:+(1/p3).toFixed(2), odds:oddsResult.odds, mkt:mkt||undefined, mktBlend, oddsAudit:{provider:'OddFeeds',reason:oddsResult.reason,identity:oddsResult.identity||null,checkedAt:generatedAt.toISOString()} }; });
        const CORE_PICK_KEYS = ['H','D','A','1X','X2','12','O1.5','U1.5','O2.5','U2.5','O3.5','U3.5','BttsY','BttsN'];
        const primary = mk.find(x=>CORE_PICK_KEYS.includes(x.key));
        if(primary && primary.p >= 0.5) base.pick = { key:primary.key, label:primary.label, sel:primary.sel, p:+primary.p.toFixed(6), risk:primary.risk, reason:primary.reason };
        base.x12 = { h:+p.x12.h.toFixed(6), d:+p.x12.d.toFixed(6), a:+p.x12.a.toFixed(6) };
        base.forecastAt = generatedAt.toISOString();
        base.forecastIntegrity = {
          id: m.league+':'+m.id+':'+m.kickoff,
          capturedAt: generatedAt.toISOString(),
          fixture: { id:m.id, league:m.league, kickoff:m.kickoff,
            homeId:m.home.id, awayId:m.away.id },
          source: 'ESPN scoreboard',
          model: 'oracle5d-1100-stacked-v4',
          marketsVersion: 'prospective-market-v2',
          quality: forecastInputQuality(m, tables[m.league]||[], standingsRetrievedAt)
        };
        base.forecastIntegrity.hashAlgorithm='SHA-256';
        base.forecastIntegrity.digest=forecastDigest(base);
      }
    }
    return base;
  });
  /* Keep archived forecasts if a provider temporarily omits that fixture on a later refresh. */
  const present = new Set(out.map(m=>String(m.id)));
  if(previous) for(const prior of previous.matches||[]){
    if((prior.pick || (Array.isArray(prior.markets)&&prior.markets.length)) && !present.has(String(prior.id))) out.push(prior);
  }
  out.sort((a,b)=>String(a.kickoff).localeCompare(String(b.kickoff)));
  const archive = { date:d, generated:previous&&previous.generated||generatedAt.toISOString(),
    updated:generatedAt.toISOString(), retro, engine:'oracle5d-1100-stacked-v4', marketsVersion:'prospective-market-v2', autoCalibration:autoCalibMeta, stackLearner:stackModel?{generatedAt:stackModel.generatedAt,published:Object.entries(stackModel.keys).filter(([,v])=>v.published).map(([k,v])=>({key:k,n:v.n}))}:null, matches:out };
  fs.writeFileSync(archivePath, JSON.stringify(archive));
  return archive;
}
const grpOf = k => ['H','D','A'].includes(k) ? '1X2' : ['1X','X2','12'].includes(k) ? 'DC'
  : k.startsWith('Btts') ? 'BTTS' : /^(O|U)\d(\.5)?H[12]$/.test(k) ? 'Half O/U'
  : /^(H|A)[OU]/.test(k) ? 'Team Totals' : k.includes('.') ? 'O/U' : k.startsWith('CS') ? 'CS' : '1X2';
/* Shot ledger store: per league:team a capped list of verified per-match shot entries
   (totalShots / shotsOnTarget from ESPN event summaries). Deduplicated by event id,
   newest first, capped at 20 entries per team; missing file starts empty. */
function mergeShotLedger(batch){
  const sp=path.join(DATA,'team-shots.json');
  let store={teams:{}};
  try{ const parsed=JSON.parse(fs.readFileSync(sp,'utf8')); if(parsed&&parsed.teams) store=parsed; }catch(e){}
  if(!store.teams) store.teams={};
  for(const e of batch){
    if(!store.teams[e.key]) store.teams[e.key]=[];
    const list=store.teams[e.key];
    const ex=list.find(x=>x.eid===e.eid);
    if(ex){ if(ex.aSot==null&&e.aSot!=null){ ex.aShots=e.aShots; ex.aSot=e.aSot; } continue; }
    list.push(e.aSot!=null?{date:e.date,eid:e.eid,shots:e.shots,sot:e.sot,aShots:e.aShots,aSot:e.aSot}:{date:e.date,eid:e.eid,shots:e.shots,sot:e.sot});
  }
  for(const k of Object.keys(store.teams)){
    store.teams[k].sort((a,b)=>String(b.date).localeCompare(String(a.date)));
    store.teams[k]=store.teams[k].slice(0,20);
    if(!store.teams[k].length) delete store.teams[k];
  }
  store.updatedAt=new Date().toISOString();
  fs.writeFileSync(sp, JSON.stringify(store));
}

/* Bootstrap the shot ledger from the most recent settled archives: fetch verified shot
   statistics for completed fixtures that are not yet in the ledger (deduplicated by
   event id), bounded per run — steady-state cost is only genuinely new matches. */
async function bootstrapShotLedger(maxCalls=40){
  const sp=path.join(DATA,'team-shots.json');
  let store={teams:{}};
  try{ const parsed=JSON.parse(fs.readFileSync(sp,'utf8')); if(parsed&&parsed.teams) store=parsed; }catch(e){}
  if(!store.teams) store.teams={};
  const seen=new Set(), complete=new Set();
  for(const list of Object.values(store.teams)) for(const e of (list||[])){
    seen.add(String(e.eid));
    if(e.aSot!=null) complete.add(String(e.eid));
  }
  const dates=fs.readdirSync(DATA).map(name=>name.match(/^archive-(\d{4}-\d{2}-\d{2})\.json$/)).filter(Boolean).map(m=>m[1]).sort().reverse();
  const targets=[];
  for(const d of dates){
    if(targets.length>=maxCalls) break;
    try{
      const arch=JSON.parse(fs.readFileSync(path.join(DATA,'archive-'+d+'.json'),'utf8'));
      for(const m of arch.matches||[]){
        if(targets.length>=maxCalls) break;
        if(seen.has(String(m.id))&&complete.has(String(m.id))) continue;
        if(m.state!=='post'||!m.completed) continue;
        targets.push({league:m.league,id:String(m.id),kickoff:m.kickoff});
      }
    }catch(e){}
  }
  if(!targets.length) return;
  const batch=[];
  await Promise.all(targets.map(async m=>{
    try{
      const j=await getJSON(`${SB}${m.league}/summary?event=${m.id}`);
      const statOf=(t,name)=>{ const st=(t.statistics||[]).find(x=>x.name===name); const v=st?parseFloat(st.displayValue):NaN; return Number.isFinite(v)?v:null; };
      const box=(j.boxscore&&j.boxscore.teams)||[];
      const stats=box.map(t=>({tid:t.team&&t.team.id,shots:statOf(t,'totalShots'),sot:statOf(t,'shotsOnTarget')}));
      for(const t of box){
        const tid=t.team&&t.team.id; if(!tid) continue;
        const mine=stats.find(x=>x.tid===tid);
        const opp=stats.find(x=>x.tid!==tid&&x.shots!=null&&x.sot!=null);
        if(!mine||mine.shots==null||mine.sot==null) continue;
        batch.push({ key:m.league+':'+String(tid), date:String(m.kickoff).slice(0,10), eid:m.id, shots:mine.shots, sot:mine.sot, aShots:opp?opp.shots:null, aSot:opp?opp.sot:null });
      }
    }catch(e){}
  }));
  if(batch.length) mergeShotLedger(batch);
}

/* Bake the verified track record into index.html at build time so the first
   thing visitors and crawlers see is real evidence, not dashes: the block
   between TRACK-RECORD markers is rewritten from data/research-history.json
   (with an explicit no-data fallback), then the page script re-renders it live. */
function updateTrackRecordBlock(){
  const hp=path.join(ROOT,'index.html');
  let html=fs.readFileSync(hp,'utf8');
  const start=html.indexOf('<!-- TRACK-RECORD:START -->');
  const end=html.indexOf('<!-- TRACK-RECORD:END -->');
  if(start<0||end<0) return;
  let rh=null;
  try{ rh=JSON.parse(fs.readFileSync(path.join(DATA,'research-history.json'),'utf8')); }catch(e){}
  const o=rh&&rh.overall;
  const spark='<svg id="spark" class="float" width="140" height="42" viewBox="0 0 160 40" aria-hidden="true">\n            <defs><linearGradient id="sparkGrad" x1="0" y1="0" x2="1" y2="0">\n              <stop offset="0%" stop-color="#8b5cf6"/><stop offset="100%" stop-color="#00f5d4"/>\n            </linearGradient></defs>\n            <path id="sparkPath" d="M 0 32 Q 25 28, 45 22 T 90 16 T 130 9 T 160 4" fill="none" stroke="url(#sparkGrad)" stroke-width="2.5" stroke-linecap="round"/>\n            <circle id="sparkDot" cx="160" cy="4" r="3.5" fill="#00f5d4"/>\n          </svg>';
  let inner;
  if(o&&Number.isFinite(o.n)&&o.n>0){
    const asof=rh.generatedAt?String(rh.generatedAt).slice(0,10):'';
    inner=`<div class="grid" style="grid-template-columns:1fr 1fr;gap:12px">
          <div class="kpi"><small>RESOLVED FORECASTS</small><div class="val" id="kN">${o.n}</div><div class="sub" id="kFix">${o.fixtures} fixtures settled</div></div>
          <div class="kpi accent"><small>REALISED HIT RATE</small><div class="val" id="kHit">${(o.hitRate*100).toFixed(1)}%</div><div class="sub" id="kMean">mean p ${(o.meanProbability*100).toFixed(1)}%</div></div>
        </div>
        <div class="panel-vice" style="margin-top:12px;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px">
          <div>
            <small class="note">BRIER · LOG LOSS</small>
            <div class="mono" style="font-weight:700" id="kScores">${o.brier.toFixed(3)} · ${o.logLoss.toFixed(3)}</div>
          </div>
          ${spark}
        </div>
        <p class="note" style="margin-top:10px">Verified through ${asof} · computed prospectively, locked pre-kickoff, settled against real results. Full breakdown on the Performance page.</p>`;
  }else{
    inner=`<div class="grid" style="grid-template-columns:1fr 1fr;gap:12px">
          <div class="kpi"><small>RESOLVED FORECASTS</small><div class="val" id="kN">0</div><div class="sub" id="kFix">no settled forecasts yet</div></div>
          <div class="kpi accent"><small>REALISED HIT RATE</small><div class="val" id="kHit">—</div><div class="sub" id="kMean">record populates as matches resolve</div></div>
        </div>
        <div class="panel-vice" style="margin-top:12px;padding:12px 14px;display:flex;align-items:center;justify-content:space-between;gap:12px">
          <div>
            <small class="note">BRIER · LOG LOSS</small>
            <div class="mono" style="font-weight:700" id="kScores">—</div>
          </div>
          ${spark}
        </div>`;
  }
  html=html.slice(0,start)+'<!-- TRACK-RECORD:START -->\n        '+inner+'\n        '+html.slice(end);
  fs.writeFileSync(hp,html);
}

async function auditPast(n=7){
  const auditPath = path.join(DATA, 'audit.json');
  let audit = fs.existsSync(auditPath)
    ? JSON.parse(fs.readFileSync(auditPath, 'utf8'))
    : null;
  /* A new market-level methodology starts clean; old single-pick summaries are not mixed into it. */
  if(!audit || audit.methodology !== 'prospective-market-v1'){
    audit = { updated:null, methodology:'prospective-market-v1', stats:{n:0,hits:0,sumP:0,brier:0},
      byMarket:{}, picks:{}, marketStats:{}, marketPicks:{} };
  }
  /* Retry every unresolved prospective archive, not just the latest seven calendar days.
     Process the oldest pending dates in bounded batches so delayed provider results are not lost forever. */
  const resolvedIds = new Set();
  Object.values(audit.marketPicks).forEach(rows=>(rows||[]).forEach(p=>resolvedIds.add(p.id)));
  const pendingDates = fs.readdirSync(DATA).map(name=>name.match(/^archive-(\d{4}-\d{2}-\d{2})\.json$/)).filter(Boolean).map(m=>m[1]).sort().filter(d=>{
    try{
      const arch=JSON.parse(fs.readFileSync(path.join(DATA,'archive-'+d+'.json'),'utf8'));
      if(arch.retro) return false;
      const existingRows = new Map((audit.marketPicks[d]||[]).map(p=>[p.id,p]));
      return (arch.matches||[]).some(m=>(m.markets||[]).some(saved=>{
        const id=String(m.id)+'-'+saved.key, row=existingRows.get(id);
        const unresolved=!resolvedIds.has(id);
        const savedAt=saved.clv&&Date.parse(saved.clv.observedAt), rowAt=row&&row.clv&&Date.parse(row.clv.observedAt);
        const newerClv=Number.isFinite(savedAt)&&(!Number.isFinite(rowAt)||savedAt>rowAt);
        const provenance=m.forecastIntegrity||{};
        const missingOddsAudit=!!(row&&!row.oddsAudit&&saved.oddsAudit);
        const missingOdds=!!(row&&row.odds==null&&saved.odds);
        const missingForecastAt=!!(row&&!Number.isFinite(Date.parse(row.forecastAt||''))&&(m.forecastAt||provenance.capturedAt));
        const missingModelVersion=!!(row&&!row.modelVersion&&(provenance.model||arch.engine));
        const missingMarketsVersion=!!(row&&!row.marketsVersion&&(provenance.marketsVersion||arch.marketsVersion));
        return unresolved||newerClv||missingOddsAudit||missingOdds||missingForecastAt||missingModelVersion||missingMarketsVersion;
      }));
    }catch{return false;}
  }).slice(0,Math.max(1,n));
  for(const d of pendingDates){
    const day = new Date(d+'T00:00:00Z');
    const ap = path.join(DATA,'archive-'+d+'.json');
    const arch = JSON.parse(fs.readFileSync(ap,'utf8'));
    const results = {};
    const archiveLeagues = [...new Set((arch.matches||[]).map(m=>m.league).filter(s=>LEAGUES.includes(s)))];
    await Promise.all(archiveLeagues.map(async s=>{ try{ (await scoreboard(s,day)).forEach(m=>{results[m.id]=m;}); }catch{} }));
    /* Half markets settle only from verified half-time linescores (ESPN event summary),
       bounded per run — leftovers settle on a later run, never guessed. */
    const HALF_CALL_BUDGET=40; let halfCalls=0;
    /* Shot ledger: the same ESPN event summaries also carry verified team shot statistics
       (totalShots / shotsOnTarget). Harvesting them here costs zero extra API calls and
       accumulates a real shot-pressure history per team for the engine's shot intel. */
    const shotsBatch=[];
    await Promise.all((arch.matches||[]).filter(m=>{
      const result=results[m.id];
      return result&&result.completed&&Array.isArray(m.markets)&&m.markets.some(s=>/^(O|U)\d(\.5)?H[12]$/.test(s.key));
    }).slice(0,HALF_CALL_BUDGET).map(async m=>{
      if(halfCalls>=HALF_CALL_BUDGET) return; halfCalls++;
      try{
        const j=await getJSON(`${SB}${m.league}/summary?event=${m.id}`);
        const comps=(j.header&&j.header.competitions&&j.header.competitions[0]&&j.header.competitions[0].competitors)||[];
        let valid=true;
        for(const c of comps){
          const ht=c.linescores&&c.linescores[0]&&parseFloat(c.linescores[0].displayValue);
          if(!Number.isFinite(ht)) { valid=false; continue; }
          const side=String(c.homeAway);
          if(side==='home') results[m.id].home.h1=ht; else if(side==='away') results[m.id].away.h1=ht;
        }
        const statOf=(t,name)=>{ const st=(t.statistics||[]).find(x=>x.name===name); const v=st?parseFloat(st.displayValue):NaN; return Number.isFinite(v)?v:null; };
        const box=(j.boxscore&&j.boxscore.teams)||[];
        const stats=box.map(t=>({tid:t.team&&t.team.id,shots:statOf(t,'totalShots'),sot:statOf(t,'shotsOnTarget')}));
        for(const t of box){
          const tid=t.team&&t.team.id; if(!tid) continue;
          const mine=stats.find(x=>x.tid===tid);
          const opp=stats.find(x=>x.tid!==tid&&x.shots!=null&&x.sot!=null);
          if(!mine||mine.shots==null||mine.sot==null||!valid) continue;
          shotsBatch.push({ key:m.league+':'+String(tid), date:String(m.kickoff).slice(0,10), eid:String(m.id), shots:mine.shots, sot:mine.sot, aShots:opp?opp.shots:null, aSot:opp?opp.sot:null });
        }
      }catch{}
    }));
    if(shotsBatch.length) mergeShotLedger(shotsBatch);
    const rows = audit.marketPicks[d] || [];
    const seen = new Set(rows.map(x=>x.id));
    const rowById = new Map(rows.map(x=>[x.id,x]));
    /* Pull forward newer CLV snapshots without changing archived forecasts or settled outcomes. */
    for(const fixture of arch.matches||[]) for(const saved of fixture.markets||[]){
      const row=rowById.get(String(fixture.id)+'-'+saved.key);
      const savedAt=saved.clv&&Date.parse(saved.clv.observedAt), rowAt=row&&row.clv&&Date.parse(row.clv.observedAt);
      const provenance=fixture.forecastIntegrity||{};
      /* Backfill only fields already present in the immutable archive; never invent a timestamp, price or outcome. */
      if(row && !row.oddsAudit && saved.oddsAudit) row.oddsAudit=saved.oddsAudit;
      if(row && row.odds==null && saved.odds) row.odds=saved.odds;
      if(row && !Number.isFinite(Date.parse(row.forecastAt||''))) row.forecastAt=fixture.forecastAt||provenance.capturedAt||row.forecastAt||null;
      if(row && !row.modelVersion) row.modelVersion=provenance.model||arch.engine||'legacy-unattributed';
      if(row && !row.marketsVersion) row.marketsVersion=provenance.marketsVersion||arch.marketsVersion||'legacy-unattributed';
      if(row && !row.quality && provenance.quality) row.quality=provenance.quality;
      if(row && !row.league) row.league=String(fixture.league||'');
      if(row && Number.isFinite(savedAt) && (!Number.isFinite(rowAt)||savedAt>rowAt)) row.clv=saved.clv;
    }
    for(const m of arch.matches||[]){
      if(!Array.isArray(m.markets)||!m.markets.length) continue;
      const result=results[m.id];
      if(!result||!result.completed) continue;
      /* Require provider result identity to match the archived fixture before settlement. */
      if(String(result.home.id)!==String(m.home.id)||String(result.away.id)!==String(m.away.id)) continue;
      /* New forecasts carry immutable provenance; reject any archive/forecast identity drift. */
      const provenance=m.forecastIntegrity;
      if(provenance){
        /* Hashed forecasts must verify before any result can be attached to them. */
        if(provenance.digest && (provenance.hashAlgorithm!=='SHA-256'||forecastDigest(m)!==provenance.digest)) continue;
        const f=provenance.fixture||{};
        if(provenance.id!==m.league+':'+m.id+':'+m.kickoff
          ||String(f.id)!==String(m.id)||String(f.league)!==String(m.league)
          ||String(f.kickoff)!==String(m.kickoff)
          ||String(f.homeId)!==String(m.home.id)||String(f.awayId)!==String(m.away.id)) continue;
      }
      for(const saved of m.markets){
        const id=String(m.id)+'-'+saved.key;
        if(seen.has(id)) continue;
        const resolved=resolvePick(saved,result);
        if(resolved==null) continue;
        const provenance=m.forecastIntegrity||{};
        rows.push({id,matchId:String(m.id),match:m.home.name+' v '+m.away.name,league:String(m.league||''),modelVersion:String(provenance.model||arch.engine||'legacy-unattributed'),marketsVersion:String(provenance.marketsVersion||arch.marketsVersion||'legacy-unattributed'),forecastAt:m.forecastAt||provenance.capturedAt||null,quality:provenance.quality||null,key:saved.key,label:saved.label,sel:saved.sel,p:saved.p,resolved,odds:saved.odds||null,oddsAudit:saved.oddsAudit||null,clv:saved.clv||null});
        seen.add(id);
      }
    }
    audit.marketPicks[d]=rows;
  }
  /* Recompute exact-market diagnostics from the immutable prospective rows. */
  const marketStats = {};
  Object.values(audit.marketPicks).forEach(rows=>(rows||[]).forEach(p=>{
    if(p.resolved==null || !Number.isFinite(Number(p.p))) return;
    const s = marketStats[p.key] || (marketStats[p.key]={ key:p.key, label:p.label, n:0, hits:0, sumP:0, brier:0, logLoss:0, bins:Array.from({length:5},(_,i)=>({n:0,sumP:0,hits:0})) });
    const prob = Math.min(1,Math.max(0,Number(p.p))), y = p.resolved?1:0;
    const q = Math.min(1-1e-15,Math.max(1e-15,prob));
    s.n++; s.hits+=y; s.sumP+=prob; s.brier+=(prob-y)**2;
    s.logLoss += -(y*Math.log(q)+(1-y)*Math.log(1-q));
    /* Flat 1-unit ROI only for exact FT quotes >1.50, fresh at forecast time. */
    if(p.odds && p.odds.provider==='OddFeeds' && p.odds.period==='FT' && !p.odds.inplay
      && p.odds.freshAtForecast===true && Number(p.odds.price)>1.5){
      s.pricedN=(s.pricedN||0)+1;
      s.stake=(s.stake||0)+1;
      s.profit=(s.profit||0)+(y?Number(p.odds.price)-1:-1);
    }
    if(p.clv && p.clv.provider==='OddFeeds' && p.clv.status==='latest-pre-kickoff-snapshot' && Number.isFinite(Number(p.clv.deltaPp))){
      s.clvN=(s.clvN||0)+1; s.clvSumPp=(s.clvSumPp||0)+Number(p.clv.deltaPp);
    }
    const bin=s.bins[Math.min(4,Math.floor(prob*5))]; bin.n++; bin.sumP+=prob; bin.hits+=y;
  }));
  Object.values(marketStats).forEach(s=>{
    let ece=0;
    s.bins.forEach(b=>{if(b.n) ece+=(b.n/s.n)*Math.abs(b.sumP/b.n-b.hits/b.n);});
    s.ece=ece; delete s.bins;
    s.meanP=s.sumP/s.n; s.hitRate=s.hits/s.n;
    s.brier=s.brier/s.n; s.logLoss=s.logLoss/s.n;
    s.pricedN=s.pricedN||0; s.stake=s.stake||0; s.profit=s.profit||0;
    s.roi=s.stake?s.profit/s.stake:null;
    s.clvN=s.clvN||0; s.meanClvPp=s.clvN?s.clvSumPp/s.clvN:null; delete s.clvSumPp;
  });
  audit.marketStats = marketStats;
  audit.methodology = 'prospective-market-v1';
  audit.updated = new Date().toISOString();
  audit.dates = Object.keys(audit.marketPicks).sort();
  /* Data-quality monitor across prospective archives; missing fields are counted, never inferred. */
  const dq = { archives:0, fixtures:0, fixturesMissingLeague:0, fixturesMissingKickoff:0,
    fixturesMissingForecastAt:0, fixturesMissingEngine:0, fixturesMissingMarketsVersion:0, selections:0,
    selectionsMissingOdds:0, selectionsMarkedStaleOdds:0, selectionsMissingCLV:0,
    selectionsMissingMarketKey:0, selectionsMissingLabel:0, selectionsInvalidProbability:0,
    selectionsMissingOddsAudit:0, completedAwaitingSettlement:0,
    oldUnresolvedResults:0, duplicateFixtureIds:0, duplicateMarketKeys:0,
    crossArchiveFixtureRepeats:0, crossArchiveDuplicateForecastMarkets:0, oddsMissingReasons:{},
    forecastHashesVerified:0, forecastHashesFailed:0, legacyForecastsWithoutHash:0, generatedAt:new Date().toISOString() };
  const settled = new Set(Object.values(audit.marketPicks).flatMap(rows=>(rows||[]).map(p=>p.id)));
  const crossArchiveFixtures=new Set(), crossArchiveForecastMarkets=new Set();
  const nowMs=Date.now();
  for(const name of fs.readdirSync(DATA)){
    const match=name.match(/^archive-(\d{4}-\d{2}-\d{2})\.json$/);
    if(!match) continue;
    try{
      const archive=JSON.parse(fs.readFileSync(path.join(DATA,name),'utf8'));
      if(archive.retro) continue;
      dq.archives++;
      const fixtureIds=new Set();
      for(const fixture of archive.matches||[]){
        const fixtureId=String(fixture.id||'');
        if(fixtureIds.has(fixtureId)) dq.duplicateFixtureIds++;
        fixtureIds.add(fixtureId);
        const crossFixtureKey=fixtureId+'|'+String(fixture.kickoff||'');
        if(crossArchiveFixtures.has(crossFixtureKey)) dq.crossArchiveFixtureRepeats++;
        else crossArchiveFixtures.add(crossFixtureKey);
        if(!Array.isArray(fixture.markets)||!fixture.markets.length) continue;
        const integrity=fixture.forecastIntegrity;
        if(integrity&&integrity.digest&&integrity.hashAlgorithm==='SHA-256'){
          if(forecastDigest(fixture)===integrity.digest) dq.forecastHashesVerified++;
          else dq.forecastHashesFailed++;
        }else dq.legacyForecastsWithoutHash++;
        const marketKeys=new Set();
        for(const market of fixture.markets){const marketKey=String(market.key||'');if(marketKeys.has(marketKey))dq.duplicateMarketKeys++;marketKeys.add(marketKey);}
        dq.fixtures++;
        if(!fixture.league) dq.fixturesMissingLeague++;
        if(!fixture.kickoff || !Number.isFinite(Date.parse(fixture.kickoff))) dq.fixturesMissingKickoff++;
        if(!fixture.forecastAt || !Number.isFinite(Date.parse(fixture.forecastAt))) dq.fixturesMissingForecastAt++;
        if(!(fixture.forecastIntegrity&&fixture.forecastIntegrity.model) && !archive.engine) dq.fixturesMissingEngine++;
        if(!(fixture.forecastIntegrity&&fixture.forecastIntegrity.marketsVersion) && !archive.marketsVersion) dq.fixturesMissingMarketsVersion++;
        const kickoffMs=Date.parse(fixture.kickoff||'');
        const awaiting=fixture.completed===true && fixture.markets.some(m=>!settled.has(String(fixture.id)+'-'+m.key));
        if(awaiting){dq.completedAwaitingSettlement++;if(Number.isFinite(kickoffMs)&&nowMs-kickoffMs>24*60*60*1000)dq.oldUnresolvedResults++;}
        for(const market of fixture.markets){
          const snapshotKey=fixtureId+'|'+String(fixture.kickoff||'')+'|'+String(fixture.forecastAt||'')+'|'+String(market.key||'');
          if(fixture.forecastAt && market.key){
            if(crossArchiveForecastMarkets.has(snapshotKey)) dq.crossArchiveDuplicateForecastMarkets++;
            else crossArchiveForecastMarkets.add(snapshotKey);
          }
          dq.selections++;
          if(!market.key) dq.selectionsMissingMarketKey++;
          if(!market.label) dq.selectionsMissingLabel++;
          const probability=market.p;
          if(probability==null || probability==='' || !Number.isFinite(Number(probability)) || Number(probability)<0 || Number(probability)>1) dq.selectionsInvalidProbability++;
          if(!market.oddsAudit && !market.odds) dq.selectionsMissingOddsAudit++;
          if(!market.odds){
            dq.selectionsMissingOdds++;
            const reason=market.oddsAudit&&market.oddsAudit.reason||'legacy_unclassified';
            dq.oddsMissingReasons[reason]=(dq.oddsMissingReasons[reason]||0)+1;
          }else if(market.odds.freshAtForecast===false) dq.selectionsMarkedStaleOdds++;
          if(!market.clv) dq.selectionsMissingCLV++;
        }
      }
    }catch(error){ console.warn('quality monitor skipped unreadable archive',name,error.message); }
  }
  /* Provider cross-check: ESPN fixtures are compared with the independently sourced OddFeeds fixture catalogue. This is coverage/identity concordance, not independent result verification. */
  const buildSourceReliability=()=>{
    const file=path.join(DATA,'odds.json');let snap=null,snapshotError=null;
    if(!fs.existsSync(file))snapshotError='snapshot_missing';
    else try{snap=JSON.parse(fs.readFileSync(file,'utf8'));}catch{snapshotError='snapshot_invalid';}
    const generated= snap&&Date.parse(snap.generatedAt),age=Number.isFinite(generated)?Math.max(0,(Date.now()-generated)/60000):null;
    const valid=snap&&snap.provider==='OddFeeds'&&Array.isArray(snap.matches);
    const current=!!valid&&age!==null&&age<=720;
    const archiveNames=fs.readdirSync(DATA).filter(name=>/^archive-\d{4}-\d{2}-\d{2}\.json$/.test(name)).sort();
    const fixtures=[];
    for(const name of archiveNames){try{const a=JSON.parse(fs.readFileSync(path.join(DATA,name),'utf8'));if(a.retro)continue;
      for(const m of a.matches||[])if(m&&m.state==='pre'&&m.kickoff&&Number.isFinite(Date.parse(m.kickoff)))fixtures.push(m);
    }catch{}}
    const oddsMatches=valid?snap.matches:[];
    const start=Number.isFinite(generated)?generated-2*60*60*1000:Date.now()-2*60*60*1000;
    const end=Number.isFinite(generated)?generated+36*60*60*1000:Date.now()+36*60*60*1000;
    const eligible=fixtures.filter(m=>{const t=Date.parse(m.kickoff);return t>=start&&t<=end&&m.state==='pre';});
    const exact=[],probableAliases=[],partialNameMatches=[],unmatched=[],ambiguous=[],aliasExamples=[],partialNameExamples=[],unmatchedExamples=[];
    const nameSimilarity=oddsNameSimilarity;
    for(const m of eligible){
      const h=m.home&&m.home.name,a=m.away&&m.away.name,kick=Date.parse(m.kickoff);
      const timed=oddsMatches.map(x=>({x,delta:Math.abs(providerTime(x.start)-kick)}))
        .filter(z=>Number.isFinite(z.delta)&&z.delta<=4*60*60*1000);
      const candidates=timed.map(z=>{
        const directHome=nameSimilarity(h,z.x.teams&&z.x.teams.home),directAway=nameSimilarity(a,z.x.teams&&z.x.teams.away);
        const reverseHome=nameSimilarity(h,z.x.teams&&z.x.teams.away),reverseAway=nameSimilarity(a,z.x.teams&&z.x.teams.home);
        const direct=(directHome+directAway)/2,reverse=(reverseHome+reverseAway)/2;
        return {...z,directHome,directAway,reverseHome,reverseAway,score:Math.max(direct,reverse),reversed:reverse>direct};
      }).sort((x,y)=>y.score-x.score||x.delta-y.delta);
      const best=candidates[0];
      if(!best){unmatched.push(m.id);continue;}
      const second=candidates[1];
      if(best.score>=0.80 && second && second.score>=0.80 && Math.abs(best.score-second.score)<0.03){
        ambiguous.push(m.id);continue;
      }
      if(best.score>=0.999 && best.directHome>=0.999 && best.directAway>=0.999){
        exact.push({id:m.id,competition:m.league,deltaMinutes:best.delta/60000,providerMatch:best.x});continue;
      }
      const sideA=best.reversed?best.reverseHome:best.directHome,sideB=best.reversed?best.reverseAway:best.directAway;
      if(sideA>=0.92&&sideB>=0.92){
        probableAliases.push({id:m.id,competition:m.league,deltaMinutes:best.delta/60000,providerMatch:best.x});
        if(aliasExamples.length<5)aliasExamples.push({espnHome:h,espnAway:a,oddFeedsHome:best.x.teams.home,oddFeedsAway:best.x.teams.away,similarity:+best.score.toFixed(3),kickoffDifferenceMinutes:+(best.delta/60000).toFixed(1),orientation:best.reversed?'reversed':'same'});
      }else if(Math.max(sideA,sideB)>=0.55){
        partialNameMatches.push(m.id);
        if(partialNameExamples.length<8)partialNameExamples.push({fixtureId:m.id,competition:m.league,espnHome:h,espnAway:a,oddFeedsHome:best.x.teams.home,oddFeedsAway:best.x.teams.away,homeSimilarity:+sideA.toFixed(3),awaySimilarity:+sideB.toFixed(3),kickoffDifferenceMinutes:+(best.delta/60000).toFixed(1),orientation:best.reversed?'reversed':'same'});
      }else{
        unmatched.push(m.id);
        if(unmatchedExamples.length<8)unmatchedExamples.push({fixtureId:m.id,competition:m.league,espnHome:h,espnAway:a,bestCandidateHome:best.x.teams.home,bestCandidateAway:best.x.teams.away,similarity:+best.score.toFixed(3),kickoffDifferenceMinutes:+(best.delta/60000).toFixed(1)});
      }
    }
    const exactRate=eligible.length?exact.length/eligible.length:null;
    const identityRate=eligible.length?(exact.length+probableAliases.length)/eligible.length:null;
    const identityStatusById=new Map();
    exact.forEach(x=>identityStatusById.set(String(x.id),'exact'));
    probableAliases.forEach(x=>identityStatusById.set(String(x.id),'alias'));
    partialNameMatches.forEach(id=>identityStatusById.set(String(id),'partial'));
    unmatched.forEach(id=>identityStatusById.set(String(id),'unmatched'));
    ambiguous.forEach(id=>identityStatusById.set(String(id),'ambiguous'));
    const identityByCompetition={};
    for(const fixture of eligible){
      const competition=String(fixture.league||'unknown');
      const row=identityByCompetition[competition]||(identityByCompetition[competition]={competition,fixtures:0,exact:0,aliases:0,partial:0,unmatched:0,ambiguous:0,matchedWithQuotes:0,freshQuoteFixtures:0,staleQuoteFixtures:0,unknownQuoteFreshness:0,ftPrematchQuoteRows:0,marketAvailability:{FT_1X2:0,DOUBLE_CHANCE:0,GOALS_TOTALS:0,BTTS:0}});
      row.fixtures++;
      const status=identityStatusById.get(String(fixture.id))||'unmatched';
      row[status==='alias'?'aliases':status]=(row[status==='alias'?'aliases':status]||0)+1;
      const providerMatch=[...exact,...probableAliases].find(x=>String(x.id)===String(fixture.id))?.providerMatch;
      if(providerMatch){
        const quotes=(providerMatch.quotes||[]).filter(q=>Number(q.period_id)===1&&!q.inplay);
        if(quotes.length){
          row.matchedWithQuotes++;
          row.ftPrematchQuoteRows+=quotes.length;
          const times=quotes.map(q=>providerTime(q.datetime)).filter(Number.isFinite);
          if(times.length){
            if(times.some(t=>Number.isFinite(generated)&&generated-t>=0&&generated-t<=15*60*1000)) row.freshQuoteFixtures++;
            else row.staleQuoteFixtures++;
          }else row.unknownQuoteFreshness++;
          const types=new Set(quotes.map(q=>Number(q.type_id)));
          if([2,3,4].some(t=>types.has(t))) row.marketAvailability.FT_1X2++;
          if([5,6,7].some(t=>types.has(t))) row.marketAvailability.DOUBLE_CHANCE++;
          if([8,9].some(t=>types.has(t))) row.marketAvailability.GOALS_TOTALS++;
          if([10,11].some(t=>types.has(t))) row.marketAvailability.BTTS++;
        }
      }
    }
    const history=Array.isArray(audit.sourceReliabilityHistory)?audit.sourceReliabilityHistory:[];
    const record={generatedAt:dq.generatedAt,identityThresholdVersion:'strict-0.92-v1',oddsSnapshotAt:valid?snap.generatedAt:null,oddsSnapshotAgeMinutes:age,
      oddsSnapshotStatus:!valid?(snapshotError||'provider_or_schema_mismatch'):age>720?'stale_snapshot':'current',
      oddFeedsCoverage:valid?(snap.coverage||null):null,oddFeedsCatalogueFixtureRows:oddsMatches.length,
      oddFeedsPricedFixtureRows:oddsMatches.filter(x=>Array.isArray(x.quotes)&&x.quotes.length>0).length,
      eligibleESPNFixtures:eligible.length,exactIdentityMatches:exact.length,probableAliasMatches:probableAliases.length,
      partialNameMatches:partialNameMatches.length,unmatchedFixtures:unmatched.length,ambiguousMatches:ambiguous.length,
      exactMatchRate:exactRate,identityMatchRate:identityRate,aliasExamples,partialNameExamples,unmatchedExamples,
      identityByCompetition:Object.values(identityByCompetition).sort((x,y)=>y.fixtures-x.fixtures||x.competition.localeCompare(y.competition)),
      medianKickoffDifferenceMinutes:[...exact,...probableAliases].length?[...exact,...probableAliases].map(x=>x.deltaMinutes).sort((a,b)=>a-b)[Math.floor(([...exact,...probableAliases].length-1)/2)]:null,
      sourceCalls:JSON.parse(JSON.stringify(SOURCE_CALLS)),
      status:!valid?'unavailable':age>720?'stale_snapshot':eligible.length<5?'low_fixture_sample':identityRate===0?'no_overlap':identityRate>=0.7?'current':identityRate>0?'partial_overlap':'no_overlap'};
    /* Aggregate forecast-time odds coverage by market across the latest 14 archive dates.
       Deduplicate exact forecast snapshots so copied archives do not inflate the denominator. */
    const archiveDates=fs.readdirSync(DATA).map(n=>n.match(/^archive-(\d{4}-\d{2}-\d{2})\.json$/)).filter(Boolean).map(x=>x[1]).sort().slice(-14);
    const coverageSeen=new Set(),coverageByMarket={};
    for(const date of archiveDates){
      try{
        const archived=JSON.parse(fs.readFileSync(path.join(DATA,'archive-'+date+'.json'),'utf8'));
        if(archived.retro) continue;
        for(const fixture of archived.matches||[]){
          if(!fixture.forecastAt||!Array.isArray(fixture.markets)) continue;
          for(const market of fixture.markets){
            const key=String(market.key||''); if(!key) continue;
            const snapshotKey=[fixture.id,fixture.kickoff,fixture.forecastAt,key].join('|');
            if(coverageSeen.has(snapshotKey)) continue;
            coverageSeen.add(snapshotKey);
            const row=coverageByMarket[key]||(coverageByMarket[key]={key,label:String(market.label||key),snapshots:0,priced:0,fresh:0,stale:0,exactIdentityMatches:0,aliasIdentityMatches:0,unknownIdentityMatches:0,missingReasons:{}});
            row.snapshots++;
            if(market.odds&&Number.isFinite(Number(market.odds.price))&&Number(market.odds.price)>1){
              row.priced++;
              const identityType=market.oddsAudit&&market.oddsAudit.identity&&market.oddsAudit.identity.matchType;
              if(identityType==='exact') row.exactIdentityMatches++;
              else if(identityType==='high_confidence_alias') row.aliasIdentityMatches++;
              else row.unknownIdentityMatches++;
              if(market.odds.freshAtForecast===true) row.fresh++;
              else if(market.odds.freshAtForecast===false) row.stale++;
            }else{
              const reason=String(market.oddsAudit&&market.oddsAudit.reason||'legacy_unclassified');
              row.missingReasons[reason]=(row.missingReasons[reason]||0)+1;
            }
          }
        }
      }catch{}
    }
    record.marketCoverage=Object.values(coverageByMarket).sort((x,y)=>x.key.localeCompare(y.key));
    record.marketCoverageArchiveDays=archiveDates.length;
    record.marketCoverageSnapshots=coverageSeen.size;
    record.marketCoverageNote='Forecast-market observations from up to 14 archive dates; exact fixture + kickoff + forecast timestamp + market key duplicates are counted once. Priced does not imply fresh or independently verified.';
    const comparable=history.filter(x=>x.identityThresholdVersion==='strict-0.92-v1'&&x.oddsSnapshotStatus==='current'&&x.eligibleESPNFixtures>=20&&Number.isFinite(x.identityMatchRate??x.exactMatchRate)).slice(-14);
    const baselineRates=comparable.map(x=>Number.isFinite(x.identityMatchRate)?x.identityMatchRate:x.exactMatchRate);
    const mean=baselineRates.length?baselineRates.reduce((s,x)=>s+x,0)/baselineRates.length:null;
    const sd=baselineRates.length>1?Math.sqrt(baselineRates.reduce((s,x)=>s+(x-mean)**2,0)/(baselineRates.length-1)):0;
    record.baseline={comparableSnapshots:comparable.length,meanIdentityMatchRate:mean};
    record.coverageAlert=comparable.length>=7&&eligible.length>=20&&identityRate!==null&&identityRate<mean-Math.max(.20,3*sd);
    if(!history.some(x=>x.generatedAt===record.generatedAt))history.push(record);
    const historyForWindows=history;
    const currentDate=String(dq.generatedAt).slice(0,10);
    const baselineCutoff=Date.parse(dq.generatedAt)-30*86400000;
    const priorDaily=new Map();
    historyForWindows.filter(x=>x.identityThresholdVersion==='strict-0.92-v1'&&x.oddsSnapshotStatus==='current'&&
      Number.isFinite(Date.parse(x.generatedAt))&&Date.parse(x.generatedAt)>=baselineCutoff&&
      String(x.generatedAt).slice(0,10)!==currentDate&&Array.isArray(x.identityByCompetition))
      .sort((a,b)=>Date.parse(a.generatedAt)-Date.parse(b.generatedAt))
      .forEach(x=>priorDaily.set(String(x.generatedAt).slice(0,10),x));
    const priorSnapshots=[...priorDaily.values()];
    record.competitionProviderAlerts=Object.values(identityByCompetition).map(current=>{
      const priorRows=priorSnapshots.map(x=>(x.identityByCompetition||[]).find(c=>c.competition===current.competition))
        .filter(x=>x&&Number.isFinite(x.matchedWithQuotes));
      const baselineFixtures=priorRows.reduce((n,x)=>n+Number(x.fixtures||0),0);
      const baselineMatched=priorRows.reduce((n,x)=>n+Number(x.exact||0)+Number(x.aliases||0),0);
      const baselineQuoted=priorRows.reduce((n,x)=>n+Number(x.matchedWithQuotes||0),0);
      const baselineFresh=priorRows.reduce((n,x)=>n+Number(x.freshQuoteFixtures||0),0);
      const currentMatched=Number(current.exact||0)+Number(current.aliases||0);
      const currentRates={identity:current.fixtures?currentMatched/current.fixtures:null,
        quotes:currentMatched?Number(current.matchedWithQuotes||0)/currentMatched:null,
        freshness:current.matchedWithQuotes?Number(current.freshQuoteFixtures||0)/current.matchedWithQuotes:null};
      const baselineRates={identity:baselineFixtures?baselineMatched/baselineFixtures:null,
        quotes:baselineMatched?baselineQuoted/baselineMatched:null,
        freshness:baselineQuoted?baselineFresh/baselineQuoted:null};
      const enough=priorSnapshots.length>=7&&baselineFixtures>=20&&current.fixtures>=5&&currentMatched>=5;
      const deltas={identity:currentRates.identity!==null&&baselineRates.identity!==null?currentRates.identity-baselineRates.identity:null,
        quotes:currentRates.quotes!==null&&baselineRates.quotes!==null?currentRates.quotes-baselineRates.quotes:null,
        freshness:currentRates.freshness!==null&&baselineRates.freshness!==null?currentRates.freshness-baselineRates.freshness:null};
      const declines=Object.entries(deltas).filter(([,v])=>Number.isFinite(v)&&v<=-0.20).map(([k])=>k);
      const review=Object.entries(deltas).some(([,v])=>Number.isFinite(v)&&v<=-0.10);
      return {competition:current.competition,status:!enough?'insufficient_sample':declines.length?'degradation_alert':review?'review_signal':'no_degradation_signal',
        baseline:{snapshots:priorSnapshots.length,fixtures:baselineFixtures,identityMatches:baselineMatched,quotedFixtures:baselineQuoted,rates:baselineRates},
        current:{fixtures:Number(current.fixtures||0),identityMatches:currentMatched,quotedFixtures:Number(current.matchedWithQuotes||0),rates:currentRates},
        deltaRates:deltas,triggeredMetrics:enough?declines:[],minimums:{baselineSnapshots:7,baselineFixtures:20,currentFixtures:5,currentIdentityMatches:5}};
    });
    record.competitionProviderAlertSummary={alerts:record.competitionProviderAlerts.filter(x=>x.status==='degradation_alert').length,
      reviewSignals:record.competitionProviderAlerts.filter(x=>x.status==='review_signal').length,
      insufficient:record.competitionProviderAlerts.filter(x=>x.status==='insufficient_sample').length,
      baselineDays:priorSnapshots.length,baselineWindowDays:30,method:'distinct UTC calendar days; strict identity threshold; current and baseline denominator safeguards'};
    record.competitionCoverageWindows=Object.values(identityByCompetition).map(current=>{
      const windows={};
      for(const days of [7,14,30]){
        const cutoff=Date.parse(dq.generatedAt)-days*86400000;
        const dailyObservations=new Map();
        historyForWindows.filter(x=>Number.isFinite(Date.parse(x.generatedAt))&&Date.parse(x.generatedAt)>=cutoff&&
          Array.isArray(x.identityByCompetition)&&x.identityByCompetition.some(c=>c.competition===current.competition&&Number.isFinite(c.matchedWithQuotes)))
          .sort((a,b)=>Date.parse(a.generatedAt)-Date.parse(b.generatedAt))
          .forEach(x=>dailyObservations.set(String(x.generatedAt).slice(0,10),x));
        const observations=[...dailyObservations.values()];
        const rows=observations.map(x=>x.identityByCompetition.find(c=>c.competition===current.competition));
        const fixtures=rows.reduce((n,x)=>n+Number(x.fixtures||0),0);
        const matched=rows.reduce((n,x)=>n+Number(x.exact||0)+Number(x.aliases||0),0);
        const quoted=rows.reduce((n,x)=>n+Number(x.matchedWithQuotes||0),0);
        const fresh=rows.reduce((n,x)=>n+Number(x.freshQuoteFixtures||0),0);
        const required=days===7?3:days===14?5:10;
        windows[days+'d']={snapshots:observations.length,fixtures,identityMatches:matched,quotedFixtures:quoted,
          freshQuoteFixtures:fresh,identityMatchRate:fixtures?matched/fixtures:null,quoteCoverageRate:matched?quoted/matched:null,
          freshQuoteRate:quoted?fresh/quoted:null,minimumSnapshots:required,status:observations.length>=required&&fixtures>=10?'measured':'insufficient_sample'};
      }
      return {competition:current.competition,windows};
    });
    audit.sourceReliabilityHistory=history.slice(-60);
    return {...record,historyCount:audit.sourceReliabilityHistory.length,
      note:'ESPN supplies fixtures/results and standings; OddFeeds independently cross-checks fixture identity and supplies odds. Exact normalized names count as exact matches; probable aliases require both team-name similarity scores >=0.92 and kickoff within four hours. Merely sharing a kickoff window is never counted as a name disagreement. No second independent result or standings source is currently integrated. Snapshots older than 12 hours are not treated as current.'};
  };
  audit.sourceReliability=buildSourceReliability();
  /* Persist bounded, comparable operations snapshots for conservative anomaly detection. */
  const archiveFiles=fs.readdirSync(DATA).map(name=>name.match(/^archive-(\d{4}-\d{2}-\d{2})\.json$/)).filter(Boolean).map(m=>m[1]).sort();
  const latestDate=archiveFiles.at(-1)||null;
  let latest={date:latestDate,selections:0,missingOdds:0,missingClv:0,staleOdds:0,duplicateFixtureIds:0,duplicateMarketKeys:0};
  if(latestDate){
    try{
      const a=JSON.parse(fs.readFileSync(path.join(DATA,'archive-'+latestDate+'.json'),'utf8'));
      if(!a.retro){
        const ids=new Set();
        for(const fixture of a.matches||[]){
          if(!Array.isArray(fixture.markets)||!fixture.markets.length) continue;
          const fid=String(fixture.id||''); if(ids.has(fid)) latest.duplicateFixtureIds++; ids.add(fid);
          const keys=new Set();
          for(const market of fixture.markets){
            latest.selections++;
            if(!market.odds) latest.missingOdds++;
            else if(market.odds.freshAtForecast===false) latest.staleOdds++;
            if(!market.clv) latest.missingClv++;
            const key=String(market.key||''); if(keys.has(key)) latest.duplicateMarketKeys++; keys.add(key);
          }
        }
      }
    }catch{}
  }
  const history=Array.isArray(audit.operationsHistory)?audit.operationsHistory:[];
  const snapshot={generatedAt:dq.generatedAt,archiveDate:latest.date,selections:latest.selections,
    missingOdds:latest.missingOdds,missingClv:latest.missingClv,staleOdds:latest.staleOdds,
    duplicateFixtureIds:latest.duplicateFixtureIds,duplicateMarketKeys:latest.duplicateMarketKeys,
    settlementBacklog:dq.completedAwaitingSettlement,oldUnresolved:dq.oldUnresolvedResults};
  const last=history.at(-1);
  if(!last || last.generatedAt!==snapshot.generatedAt) history.push(snapshot);
  audit.operationsHistory=history.slice(-60);
  const prior= audit.operationsHistory.slice(0,-1).slice(-14);
  const mean=arr=>arr.length?arr.reduce((s,x)=>s+x,0)/arr.length:null;
  const sd=arr=>{if(arr.length<2)return 0;const m=mean(arr);return Math.sqrt(arr.reduce((s,x)=>s+(x-m)**2,0)/(arr.length-1));};
  const prevOdds=prior.filter(x=>x.selections>=20).map(x=>x.missingOdds/x.selections).filter(Number.isFinite);
  const currentOddsRate=snapshot.selections>=20?snapshot.missingOdds/snapshot.selections:null;
  const oddsBaseline=mean(prevOdds), oddsSd=sd(prevOdds);
  const anomalies=[];
  if(snapshot.duplicateFixtureIds>0||snapshot.duplicateMarketKeys>0) anomalies.push({id:'duplicate_records',severity:'critical',status:'alert',message:'Duplicate fixture or market keys detected in the latest archive.',sample:snapshot.selections});
  if(snapshot.oldUnresolved>0) anomalies.push({id:'old_unresolved',severity:'warning',status:'alert',message:'One or more completed fixtures remain unresolved for over 24 hours.',sample:dq.completedAwaitingSettlement});
  if(prevOdds.length<7||currentOddsRate===null) anomalies.push({id:'odds_coverage',severity:'neutral',status:'insufficient_baseline',message:'Need at least 7 earlier comparable scans and 20 current selections before testing odds-coverage drift.',sample:prevOdds.length});
  else if(currentOddsRate>oddsBaseline+Math.max(0.15,3*oddsSd)) anomalies.push({id:'odds_coverage',severity:'warning',status:'alert',message:'Latest-archive missing-odds rate is materially above its rolling baseline.',sample:snapshot.selections,baselineN:prevOdds.length,currentRate:currentOddsRate,baselineRate:oddsBaseline});
  else anomalies.push({id:'odds_coverage',severity:'neutral',status:'no_signal',message:'No large odds-coverage deviation detected against the comparable baseline.',sample:snapshot.selections,baselineN:prevOdds.length,currentRate:currentOddsRate,baselineRate:oddsBaseline});
  const backlogValues=prior.map(x=>Number(x.settlementBacklog)).filter(Number.isFinite), backlogMean=mean(backlogValues), backlogSd=sd(backlogValues);
  if(backlogValues.length<7) anomalies.push({id:'settlement_backlog',severity:'neutral',status:'insufficient_baseline',message:'Settlement-backlog trend requires 7 earlier comparable audit runs.',sample:backlogValues.length});
  else if(snapshot.settlementBacklog>Math.max(2,(backlogMean||0)+3*backlogSd)) anomalies.push({id:'settlement_backlog',severity:'warning',status:'alert',message:'Settlement backlog is above its recent baseline.',sample:snapshot.settlementBacklog,baselineN:backlogValues.length,baseline:backlogMean});
  else anomalies.push({id:'settlement_backlog',severity:'neutral',status:'no_signal',message:'No large settlement-backlog deviation detected.',sample:snapshot.settlementBacklog,baselineN:backlogValues.length,baseline:backlogMean});
  const settledByMarket={};
  Object.values(audit.marketPicks).flat().forEach(p=>{if(p&&p.resolved!=null&&p.matchId) (settledByMarket[p.key]||(settledByMarket[p.key]=new Set())).add(String(p.matchId));});
  const performanceEligible=Object.entries(settledByMarket).filter(([,ids])=>ids.size>=100).length;
  /* Exact-market, exact-engine chronological drift checks. One outcome per fixture/key. */
  const driftGroups={};
  Object.values(audit.marketPicks).flat().forEach(p=>{
    if(!p||p.resolved==null||!p.matchId||!Number.isFinite(Number(p.p))) return;
    const market=String(p.key||''),engine=String(p.modelVersion||'legacy-unattributed'),version=String(p.marketsVersion||'legacy-unattributed');
    const id=engine+'|'+version+'|'+market;
    (driftGroups[id]||(driftGroups[id]={market,engine,version,rows:[]})).rows.push(p);
  });
  const meanOf=xs=>xs.length?xs.reduce((a,b)=>a+b,0)/xs.length:null;
  const varianceOf=xs=>{if(xs.length<2)return 0;const m=meanOf(xs);return xs.reduce((a,b)=>a+(b-m)**2,0)/(xs.length-1);};
  const performanceDrift=Object.values(driftGroups).map(g=>{
    const seen=new Set(),ordered=g.rows.filter(p=>!seen.has(String(p.matchId))&&seen.add(String(p.matchId)))
      .sort((a,b)=>String(a.forecastAt||'').localeCompare(String(b.forecastAt||'')));
    const prior=ordered.slice(-60,-30),recent=ordered.slice(-30);
    const brier=xs=>xs.map(p=>(Number(p.p)-(p.resolved?1:0))**2);
    const oldB=brier(prior),newB=brier(recent),oldMean=meanOf(oldB),newMean=meanOf(newB);
    const se=oldB.length&&newB.length?Math.sqrt(varianceOf(oldB)/oldB.length+varianceOf(newB)/newB.length):null;
    const threshold=se==null?null:Math.max(0.05,2*se);
    const oldPriced=prior.filter(p=>p.odds&&p.odds.provider==='OddFeeds'&&p.odds.period==='FT'&&!p.odds.inplay&&p.odds.freshAtForecast===true&&Number(p.odds.price)>1.5);
    const newPriced=recent.filter(p=>p.odds&&p.odds.provider==='OddFeeds'&&p.odds.period==='FT'&&!p.odds.inplay&&p.odds.freshAtForecast===true&&Number(p.odds.price)>1.5);
    const roi=xs=>xs.length?xs.reduce((sum,p)=>sum+(p.resolved?Number(p.odds.price)-1:-1),0)/xs.length:null;
    const oldClv=prior.filter(p=>p.clv&&p.clv.provider==='OddFeeds'&&p.clv.status==='latest-pre-kickoff-snapshot'&&Number.isFinite(Number(p.clv.deltaPp)));
    const newClv=recent.filter(p=>p.clv&&p.clv.provider==='OddFeeds'&&p.clv.status==='latest-pre-kickoff-snapshot'&&Number.isFinite(Number(p.clv.deltaPp)));
    const oldRoi=roi(oldPriced),newRoi=roi(newPriced),oldClvMean=meanOf(oldClv.map(p=>Number(p.clv.deltaPp))),newClvMean=meanOf(newClv.map(p=>Number(p.clv.deltaPp)));
    const brierStatus=prior.length<30||recent.length<30?'insufficient_sample':newMean-oldMean>threshold?'degradation_signal':'no_degradation_signal';
    return {market:g.market,engine:g.engine,marketsVersion:g.version,totalFixtures:ordered.length,
      baseline:{n:prior.length,brier:oldMean},recent:{n:recent.length,brier:newMean},
      brierDelta:oldMean==null||newMean==null?null:newMean-oldMean,brierThreshold:threshold,brierStatus,
      roi:{baselineN:oldPriced.length,recentN:newPriced.length,baseline:oldRoi,recent:newRoi,status:oldPriced.length<100||newPriced.length<100?'insufficient_sample':newRoi<oldRoi-0.10?'review_signal':'no_large_change'},
      clv:{baselineN:oldClv.length,recentN:newClv.length,baseline:oldClvMean,recent:newClvMean,status:oldClv.length<100||newClv.length<100?'insufficient_sample':newClvMean<oldClvMean-0.25?'review_signal':'no_large_change'}};
  }).sort((a,b)=>a.market.localeCompare(b.market)||a.engine.localeCompare(b.engine));
  const eligibleDrift=performanceDrift.filter(x=>x.brierStatus!=='insufficient_sample');
  /* Market-regime diagnostics: compare probability distributions and calibration in chronological, fixture-deduplicated windows. */
  const regimeGroups=new Map();
  Object.values(audit.marketPicks).flat().forEach(p=>{
    if(!p||p.resolved==null||!p.matchId||!Number.isFinite(Number(p.p))||!Number.isFinite(Date.parse(p.forecastAt||''))) return;
    const market=String(p.key||''),engine=String(p.modelVersion||'legacy-unattributed'),version=String(p.marketsVersion||'legacy-unattributed'),league=String(p.league||'unattributed');
    const fixture=league+'|'+String(p.matchId);
    for(const [scope,key] of [['market_engine',engine+'|'+version+'|'+market],['competition_market_engine',league+'|'+engine+'|'+version+'|'+market]]){
      const id=scope+'|'+key;
      if(!regimeGroups.has(id))regimeGroups.set(id,{scope,key,market,engine,version,league:scope==='competition_market_engine'?league:null,rows:[]});
      regimeGroups.get(id).rows.push({...p,_fixture:fixture,_prob:Math.max(0,Math.min(1,Number(p.p))),_y:p.resolved?1:0});
    }
  });
  const regimeMetrics=rows=>{
    const bins=Array.from({length:5},()=>({n:0,sumP:0,hits:0}));
    let sumP=0,sumY=0,brier=0;
    for(const r of rows){sumP+=r._prob;sumY+=r._y;brier+=(r._prob-r._y)**2;const b=bins[Math.min(4,Math.floor(r._prob*5))];b.n++;b.sumP+=r._prob;b.hits+=r._y;}
    const n=rows.length,meanP=sumP/n,outcomeRate=sumY/n,calibrationGap=meanP-outcomeRate;
    const ece=bins.reduce((s,b)=>s+(b.n/n)*(b.n?Math.abs(b.sumP/b.n-b.hits/b.n):0),0);
    return {n,fixtures:new Set(rows.map(x=>x._fixture)).size,meanProbability:meanP,outcomeRate,calibrationGap,ece,brier:brier/n,distribution:bins.map(b=>b.n/n)};
  };
  const psi=(base,recent)=>base.reduce((s,b,i)=>{const a=Math.max(.005,b),r=Math.max(.005,recent[i]);return s+(r-a)*Math.log(r/a);},0);
  const regimeDrift=[...regimeGroups.values()].map(g=>{
    const unique=new Map();
    g.rows.sort((a,b)=>Date.parse(a.forecastAt)-Date.parse(b.forecastAt)).forEach(r=>{if(!unique.has(r._fixture))unique.set(r._fixture,r);});
    const ordered=[...unique.values()],prior=ordered.slice(-60,-30),recent=ordered.slice(-30);
    const enough=prior.length>=30&&recent.length>=30;
    const baseline=enough?regimeMetrics(prior):null,current=enough?regimeMetrics(recent):null;
    const distributionPSI=enough?psi(baseline.distribution,current.distribution):null;
    const calibrationGapChange=enough?Math.abs(current.calibrationGap)-Math.abs(baseline.calibrationGap):null;
    const status=!enough?'insufficient_sample':distributionPSI>=.25?'review_signal':Math.abs(current.calibrationGap)>=.10&&calibrationGapChange>=.08?'review_signal':'no_large_change';
    return {scope:g.scope,key:g.key,market:g.market,engine:g.engine,marketsVersion:g.version,league:g.league,totalFixtures:ordered.length,
      baseline:baseline?{n:baseline.n,fixtures:baseline.fixtures,meanProbability:baseline.meanProbability,outcomeRate:baseline.outcomeRate,calibrationGap:baseline.calibrationGap,ece:baseline.ece,brier:baseline.brier,distribution:baseline.distribution}:null,
      recent:current?{n:current.n,fixtures:current.fixtures,meanProbability:current.meanProbability,outcomeRate:current.outcomeRate,calibrationGap:current.calibrationGap,ece:current.ece,brier:current.brier,distribution:current.distribution}:null,
      meanProbabilityDelta:enough?current.meanProbability-baseline.meanProbability:null,
      outcomeRateDelta:enough?current.outcomeRate-baseline.outcomeRate:null,
      distributionPSI,calibrationGapChange,status};
  }).sort((a,b)=>a.scope.localeCompare(b.scope)||a.key.localeCompare(b.key));
  const regimeEligible=regimeDrift.filter(x=>x.status!=='insufficient_sample');
  const regimeAlerts=regimeEligible.filter(x=>x.status==='review_signal');
  const regimeWatch={generatedAt:dq.generatedAt,minimumFixturesPerWindow:30,windowFixtures:30,distributionPSIReviewThreshold:.25,
    calibrationGapReviewThreshold:.10,calibrationGapWorseningThreshold:.08,groups:regimeDrift,
    summary:{groups:regimeDrift.length,eligible:regimeEligible.length,reviewSignals:regimeAlerts.length,
      status:regimeAlerts.length?'review_signal':regimeEligible.length?'no_large_change':'insufficient_sample'},
    note:'Compares the latest 30 distinct settled fixtures with the preceding 30, ordered by prospective forecast timestamp. PSI uses five fixed probability bands; values at or above 0.25 trigger review. Calibration review requires recent absolute mean-probability minus outcome-rate gap of at least 0.10 and worsening by at least 0.08. Signals are descriptive heuristics, not formal hypothesis tests or proof of model failure. Competition-specific cohorts are evaluated separately.'};
  audit.regimeWatch=regimeWatch;
  /* Input-data drift: inspect archived pre-kickoff feature snapshots only; never reconstruct missing historical inputs. */
  const inputRows=[],inputCoverage={archivesScanned:0,forecasts:0,legacyWithoutFeatureVector:0,invalidFeatureVectors:0,eligibility:{},formComplete:0,formPartial:0};
  for(const name of fs.readdirSync(DATA)){
    const m=name.match(/^archive-(\d{4}-\d{2}-\d{2})\.json$/);if(!m)continue;
    try{
      const arch=JSON.parse(fs.readFileSync(path.join(DATA,name),'utf8'));if(arch.retro)continue;
      inputCoverage.archivesScanned++;
      for(const fixture of arch.matches||[]){
        if(!fixture.forecastAt||!Number.isFinite(Date.parse(fixture.forecastAt))||Date.parse(fixture.forecastAt)>=Date.parse(fixture.kickoff||''))continue;
        if(!Array.isArray(fixture.markets)||!fixture.markets.length)continue;
        const q=fixture.forecastIntegrity&&fixture.forecastIntegrity.quality;
        if(!q||!q.featureVector){inputCoverage.legacyWithoutFeatureVector++;continue;}
        const v=q.featureVector,keys=['homeGoalsForPerGame','homeGoalsAgainstPerGame','homePointsPerGame','awayGoalsForPerGame','awayGoalsAgainstPerGame','awayPointsPerGame','homeGamesPlayed','awayGamesPlayed','leagueGoalsPerTeamGame','standingsCoverage','formCoverage'];
        if(keys.some(k=>v[k]!=null&&!Number.isFinite(Number(v[k])))){inputCoverage.invalidFeatureVectors++;continue;}
        inputCoverage.forecasts++;
        inputCoverage.eligibility[q.eligibility]=(inputCoverage.eligibility[q.eligibility]||0)+1;
        if(Number(v.formCoverage)===2)inputCoverage.formComplete++;else inputCoverage.formPartial++;
        inputRows.push({fixture:String(fixture.league)+'|'+String(fixture.id),league:String(fixture.league||'unknown'),at:Date.parse(fixture.forecastAt),v});
      }
    }catch(error){console.warn('input drift scan skipped',name,error.message);}
  }
  const featureKeys=['homeGoalsForPerGame','homeGoalsAgainstPerGame','homePointsPerGame','awayGoalsForPerGame','awayGoalsAgainstPerGame','awayPointsPerGame','homeGamesPlayed','awayGamesPlayed','leagueGoalsPerTeamGame','standingsCoverage','formCoverage'];
  const inputDriftGroups=[];
  for(const scope of ['global',...new Set(inputRows.map(x=>x.league))]){
    const unique=new Map();
    inputRows.filter(x=>scope==='global'||x.league===scope).sort((a,b)=>a.at-b.at).forEach(x=>{if(!unique.has(x.fixture))unique.set(x.fixture,x);});
    const ordered=[...unique.values()],prior=ordered.slice(-60,-30),recent=ordered.slice(-30);
    const enough=prior.length>=30&&recent.length>=30;
    const features=featureKeys.map(key=>{
      const vals=xs=>xs.map(x=>Number(x.v[key])).filter(Number.isFinite);
      const a=vals(prior),b=vals(recent);
      if(!enough||a.length<25||b.length<25)return {key,baselineN:a.length,recentN:b.length,status:'insufficient_sample'};
      const mean=x=>x.reduce((s,v)=>s+v,0)/x.length,sd=x=>{const m=mean(x);return Math.sqrt(x.reduce((s,v)=>s+(v-m)**2,0)/Math.max(1,x.length-1));};
      const am=mean(a),bm=mean(b),as=sd(a),z=as>1e-9?(bm-am)/as:(Math.abs(bm-am)<1e-9?0:Math.sign(bm-am)*Infinity);
      return {key,baselineN:a.length,recentN:b.length,baselineMean:am,recentMean:bm,delta:bm-am,baselineSd:as,standardizedShift:z,status:Math.abs(z)>=1.5?'review_signal':'no_large_shift'};
    });
    inputDriftGroups.push({scope,fixtures:ordered.length,baselineFixtures:prior.length,recentFixtures:recent.length,status:!enough?'insufficient_sample':features.some(x=>x.status==='review_signal')?'review_signal':'no_large_shift',features});
  }
  const inputDrift={generatedAt:dq.generatedAt,coverage:inputCoverage,groups:inputDriftGroups,
    summary:{status:inputDriftGroups.some(x=>x.status==='review_signal')?'review_signal':inputDriftGroups.some(x=>x.status==='no_large_shift')?'no_large_shift':'insufficient_sample',featureCount:featureKeys.length,cohorts:inputDriftGroups.length,reviewSignals:inputDriftGroups.filter(x=>x.status==='review_signal').length},
    note:'Uses only immutable pre-kickoff forecast-time feature snapshots. Numerical feature shifts compare the latest 30 distinct fixtures with the preceding 30; at least 30 fixtures per window and 25 non-missing values per feature are required. A shift of 1.5 baseline standard deviations is an investigation prompt, not proof of a source error or model failure. Legacy records without feature vectors are never backfilled.'};
  audit.inputDrift=inputDrift;
  audit.anomalyWatch={generatedAt:dq.generatedAt,archive:snapshot,anomalies,
    performance:{status:eligibleDrift.some(x=>x.brierStatus==='degradation_signal')?'review_signal':'insufficient_sample',marketsEligible:performanceEligible,drift:performanceDrift,
      note:'Chronological comparisons use the latest 30 distinct settled fixtures against the preceding 30 for each exact market and engine/version. Brier alerts require worsening greater than max(0.05, 2 standard errors). ROI and CLV comparisons require at least 100 eligible observations in each window. Signals require human review and are not proof of causation or future losses.'}};
  audit.dataQuality=dq;
  audit.forecastIntegrity={generatedAt:dq.generatedAt,algorithm:'SHA-256',verified:dq.forecastHashesVerified,
    failed:dq.forecastHashesFailed,legacyWithoutHash:dq.legacyForecastsWithoutHash,
    status:dq.forecastHashesFailed>0?'integrity_failure':dq.forecastHashesVerified>0?'verified_with_legacy_records':'no_hashed_forecasts',
    note:'Hashes cover immutable forecast identity, timestamp, engine/version, input-quality snapshot, score probabilities and market probabilities. Mutable odds/CLV and display-only labels are excluded. This detects changes against the stored digest; it is not a digital signature or protection against coordinated rewriting of both record and digest.'};
  fs.writeFileSync(auditPath, JSON.stringify(audit));
}
try{
  updateTrackRecordBlock(); console.log('track record block baked into index.html');
  for(let i=2;i>=1;i--){
    const d = ymd(addDays(dayUTC(), -i));
    if(!fs.existsSync(path.join(DATA, `archive-${d}.json`))){ await buildArchive(addDays(dayUTC(), -i), true); console.log('archive', d, '(retro)'); }
  }
  await buildArchive(dayUTC()); console.log('prospective market archive refreshed', ymd(dayUTC()));
  await buildArchive(addDays(dayUTC(),1)); console.log('next-day prospective archive refreshed', ymd(addDays(dayUTC(),1)));
  await bootstrapShotLedger(); console.log('shot ledger bootstrap checked (deduped, bounded)');
  await auditPast(7); console.log('pending prospective market archives audited (oldest seven dates per run)');
  await exportStandingsSnapshot();
}catch(e){ console.error(e); process.exit(1); }
