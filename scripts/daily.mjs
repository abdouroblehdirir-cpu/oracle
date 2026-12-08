#!/usr/bin/env node
/* ORACLE 5D — daily automation (GitHub Actions or local):
   1. Ensures engine-pick archives exist for D-2, D-1 and today (real ESPN fixtures).
   2. Scores the previous days' archived picks against the real final results.
   3. Writes data/archive-<date>.json + data/audit.json (all-time stats the site reads). */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
fs.mkdirSync(DATA, { recursive: true });

globalThis.localStorage = { getItem: () => null, setItem: () => {}, removeItem: () => {} };
const read = f => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
(0, eval)(read('i18n.js'));
(0, eval)(read('models.js'));

const LEAGUES = ['eng.1','eng.2','esp.1','esp.2','ita.1','ita.2','ger.1','ger.2','fra.1','fra.2',
  'ned.1','por.1','tur.1','bel.1','sco.1','gre.1','den.1','swe.1','nor.1','usa.1',
  'bra.1','mex.1','arg.1','jpn.1','ksa.1','aus.1','uefa.champions','uefa.europa','uefa.europa.conf'];
const SB = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
const ST = 'https://site.api.espn.com/apis/v2/sports/soccer/';

const ymd = d => d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0');
const compact = d => ymd(d).replace(/-/g,'');
const dayUTC = () => new Date(Date.UTC(new Date().getUTCFullYear(), new Date().getUTCMonth(), new Date().getUTCDate()));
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
function seasonYear(){ const n = new Date(); return n.getUTCMonth() >= 6 ? n.getUTCFullYear() : n.getUTCFullYear()-1; }

async function scoreboard(slug, day){
  const j = await getJSON(`${SB}${slug}/scoreboard?dates=${compact(day)}`);
  return ((j && j.events) || []).map(ev=>{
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
  try{ return parseStandings(await getJSON(`${ST}${slug}/standings?season=${season}`)); }
  catch{ return []; }
}
async function tablesFor(leagues){
  const season = seasonYear(), tables = {};
  await Promise.all(leagues.map(async lg=>{
    let rows = await standings(lg, season);
    if(!rows.length) rows = await standings(lg, season-1);
    tables[lg] = rows;
  }));
  return tables;
}
async function buildArchive(day, retro=false){
  const d = ymd(day);
  const boards = await Promise.all(LEAGUES.map(async s=>{ try{ return await scoreboard(s, day); }catch{ return []; } }));
  const matches = boards.flat().sort((a,b)=>String(a.kickoff).localeCompare(String(b.kickoff)));
  const tables = await tablesFor([...new Set(matches.map(m=>m.league))]);
  const out = matches.map(m=>{
    const base = { id:m.id, league:m.league, kickoff:m.kickoff, state:m.state, completed:m.completed,
      home:{ id:m.home.id, name:m.home.name, form:m.home.form, score:m.home.score },
      away:{ id:m.away.id, name:m.away.name, form:m.away.form, score:m.away.score }, pick:null };
    /* Never backfill predictions using today's standings for a past fixture. */
    if(!retro){
      const p = predictMatch(m, tables[m.league]||[]);
      if(p){
        const mk = buildMarkets(p, m).filter(x=>!x.key.startsWith('CS'));
        if(mk[0] && mk[0].p >= 0.5) base.pick = { key:mk[0].key, sel:mk[0].sel, p:+mk[0].p.toFixed(4), risk:mk[0].risk };
        base.x12 = { h:+p.x12.h.toFixed(4), d:+p.x12.d.toFixed(4), a:+p.x12.a.toFixed(4) };
      }
    }
    return base;
  });
  const archive = { date:d, generated:new Date().toISOString(), retro, engine:'oracle5d-24-config-v1', matches:out };
  fs.writeFileSync(path.join(DATA, `archive-${d}.json`), JSON.stringify(archive));
  return archive;
}
const grpOf = k => ['H','D','A'].includes(k) ? '1X2' : ['1X','X2','12'].includes(k) ? 'DC'
  : k.startsWith('Btts') ? 'BTTS' : k.includes('.') ? 'O/U' : k.startsWith('CS') ? 'CS' : '1X2';
async function auditPast(n=2){
  const auditPath = path.join(DATA, 'audit.json');
  let audit = fs.existsSync(auditPath)
    ? JSON.parse(fs.readFileSync(auditPath, 'utf8'))
    : { updated:null, stats:{n:0,hits:0,sumP:0,brier:0}, byMarket:{}, picks:{} };
  /* Start a clean prospective-only audit; older stats may include retrospective re-predictions. */
  if(audit.methodology !== 'prospective-v2'){
    audit = { updated:null, methodology:'prospective-v2',
      stats:{n:0,hits:0,sumP:0,brier:0}, byMarket:{}, picks:{} };
  }
  for(let i=1;i<=n;i++){
    const day = addDays(dayUTC(), -i), d = ymd(day);
    const ap = path.join(DATA, `archive-${d}.json`);
    if(!fs.existsSync(ap)) continue;
    const arch = JSON.parse(fs.readFileSync(ap, 'utf8'));
    if(arch.retro) continue;
    const results = {};
    await Promise.all(LEAGUES.map(async s=>{ try{ (await scoreboard(s, day)).forEach(m=>{ results[m.id]=m; }); }catch{} }));
    const rows = audit.picks[d] || [];
    for(const m of arch.matches){
      if(!m.pick || rows.some(x=>x.id===m.id)) continue;
      const r = results[m.id];
      if(!r || !r.completed) continue;
      const res = resolvePick(m.pick, r);
      if(res==null) continue;
      rows.push({ id:m.id, match:`${m.home.name} v ${m.away.name}`, key:m.pick.key, sel:m.pick.sel, p:m.pick.p, resolved:res });
      audit.stats.n++; audit.stats.hits += res?1:0; audit.stats.sumP += m.pick.p;
      audit.stats.brier += Math.pow(m.pick.p - (res?1:0), 2);
      const g = grpOf(m.pick.key);
      audit.byMarket[g] = audit.byMarket[g] || {n:0,h:0};
      audit.byMarket[g].n++; audit.byMarket[g].h += res?1:0;
    }
    audit.picks[d] = rows;
  }
  audit.methodology = 'prospective-v2';
  audit.updated = new Date().toISOString();
  audit.dates = Object.keys(audit.picks).sort();
  fs.writeFileSync(auditPath, JSON.stringify(audit));
}
try{
  for(let i=2;i>=1;i--){
    const d = ymd(addDays(dayUTC(), -i));
    if(!fs.existsSync(path.join(DATA, `archive-${d}.json`))){ await buildArchive(addDays(dayUTC(), -i), true); console.log('archive', d, '(retro)'); }
  }
  await auditPast(2); console.log('audit updated');
  await buildArchive(dayUTC()); console.log('archive', ymd(dayUTC()));
}catch(e){ console.error(e); process.exit(1); }
