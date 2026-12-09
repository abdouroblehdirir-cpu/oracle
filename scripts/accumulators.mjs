#!/usr/bin/env node
/* ==========================================================================
   ORACLE 5D — Safest accumulator lock & audit
   1. Reads every non-retro data/archive-<date>.json.
   2. For leg sizes [6,7,8,10,15,20], builds the highest-confidence accumulator
      from the archive's unsettled, still-prospective engine picks (one leg per
      fixture, sorted by pick probability), and LOCKS it with a SHA-256 digest
      so the exact legs can be audited after settlement.
   3. Re-audits every already-locked accumulator against archived results:
      a leg hits when resolvePick(pick, match) === true; a settled accumulator
      is HIT only when every leg hit. Status: PENDING / HIT / MISS.
   4. Writes data/accumulators.json. Runs on the daily workflow cadence so
      audits refresh automatically; accumulators are never re-locked once a
      size exists for a date (prospective integrity).
   ========================================================================== */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const DATA = path.join(ROOT, 'data');
const read = f => fs.readFileSync(path.join(ROOT, 'js', f), 'utf8');
(0, eval)(read('models.js'));

const ENGINE = 'oracle5d-100-config-v2';
const LEG_SIZES = [6, 7, 8, 10, 15, 20];

function stableJSON(value){
  if(Array.isArray(value)) return '['+value.map(v=>v===undefined?'null':stableJSON(v)).join(',')+']';
  if(value && typeof value==='object') return '{'+Object.keys(value).filter(k=>value[k]!==undefined).sort().map(k=>JSON.stringify(k)+':'+stableJSON(value[k])).join(',')+'}';
  return JSON.stringify(value) ?? 'null';
}

function accDigest(acc){
  const payload = {
    date: acc.date,
    legs: acc.legList.map(l=>({ id:l.id, key:l.key, sel:l.sel, p:l.p })),
    combinedP: acc.combinedP
  };
  return createHash('sha256').update(stableJSON(payload)).digest('hex');
}

function auditAgainstArchive(acc, arch){
  if(!arch || !Array.isArray(arch.matches)) return;
  const byId = new Map(arch.matches.map(m=>[String(m.id), m]));
  let settled = 0, hits = 0, unresolved = 0;
  for(const leg of acc.legList){
    const m = byId.get(String(leg.id));
    const r = (m && m.pick) ? resolvePick(m.pick, m) : null;
    if(r === null){ unresolved++; continue; }
    settled++;
    if(r) hits++;
  }
  acc.settled = settled;
  acc.legsSettled = settled;
  acc.hits = hits;
  acc.status = unresolved === 0 ? (settled > 0 && hits === settled ? 'HIT' : 'MISS') : 'PENDING';
}

/* ---------- load previous accumulators (for re-audit + idempotence) ---------- */
const accPath = path.join(DATA, 'accumulators.json');
let previous = { generated:null, engine:ENGINE, legSizes:LEG_SIZES, accumulators:[] };
try{ previous = JSON.parse(fs.readFileSync(accPath,'utf8')); }catch(e){}
if(!Array.isArray(previous.accumulators)) previous.accumulators = [];

/* ---------- load archives ---------- */
const archives = fs.readdirSync(DATA)
  .map(n=>n.match(/^archive-(\d{4}-\d{2}-\d{2})\.json$/))
  .filter(Boolean).map(m=>m[1]).sort()
  .map(d=>{
    try{
      const a = JSON.parse(fs.readFileSync(path.join(DATA,'archive-'+d+'.json'),'utf8'));
      return a.retro ? null : a;
    }catch(e){ return null; }
  })
  .filter(Boolean);
const byDate = new Map(archives.map(a=>[a.date, a]));

const now = new Date();
const generatedAt = now.toISOString();

/* ---------- re-audit everything already locked ---------- */
for(const acc of previous.accumulators){
  auditAgainstArchive(acc, byDate.get(acc.date));
}

/* ---------- lock any missing leg size per date (prospective only) ---------- */
let locked = 0;
for(const arch of archives){
  const eligible = (arch.matches || [])
    .filter(m => m.pick && !m.completed && m.state!=='post'
      && Number.isFinite(Date.parse(m.kickoff)) && Date.parse(m.kickoff) > now.getTime())
    .sort((a,b)=>b.pick.p - a.pick.p);
  for(const N of LEG_SIZES){
    if(previous.accumulators.some(a=>a.date===arch.date && a.legs===N)) continue;
    if(eligible.length < N) continue;
    const legs = eligible.slice(0, N).map(m=>({
      id: String(m.id),
      home: m.home.name, away: m.away.name,
      league: m.league, kickoff: m.kickoff,
      key: m.pick.key, sel: m.pick.sel,
      p: Math.round(m.pick.p * 1e6) / 1e6
    }));
    const combinedP = Math.round(legs.reduce((s,l)=>s*l.p, 1) * 1e6) / 1e6;
    const acc = {
      date: arch.date,
      builtAt: generatedAt,
      engine: ENGINE,
      legs: N,
      mode: 'prospective',
      combinedP,
      fairOdds: combinedP > 0 ? Math.round((1/combinedP) * 1e4) / 1e4 : null,
      settled: 0,
      hits: 0,
      status: 'PENDING',
      legList: legs
    };
    acc.digest = accDigest(acc);
    previous.accumulators.push(acc);
    locked++;
  }
}

/* ---------- settle (retire) fully-audited entries? No: keep for the record. ---------- */
previous.generated = generatedAt;
previous.engine = ENGINE;
previous.legSizes = LEG_SIZES;
previous.summary = {
  total: previous.accumulators.length,
  pending: previous.accumulators.filter(a=>a.status==='PENDING').length,
  hit: previous.accumulators.filter(a=>a.status==='HIT').length,
  miss: previous.accumulators.filter(a=>a.status==='MISS').length,
  newlyLocked: locked
};
previous.accumulators.sort((a,b)=> a.date===b.date ? a.legs-b.legs : (a.date<b.date?1:-1));

fs.writeFileSync(accPath, JSON.stringify(previous, null, 2) + '\n');
console.log('accumulators:', previous.summary.total, 'entries |', locked, 'newly locked |',
  previous.summary.hit+' HIT /', previous.summary.miss+' MISS /', previous.summary.pending+' PENDING');
