#!/usr/bin/env node
/* ORACLE — continuous walk-forward back-test.
   Re-scores every locked, archived, resolved forecast against the retrieved final
   result, on every pipeline run. Published forecasts only: nothing is re-predicted
   with hindsight, so no future information can leak into the evaluated numbers. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const DATA=path.join(ROOT,'data');
const auditPath=path.join(DATA,'audit.json');
const outPath=path.join(DATA,'backtest.json');

if(!fs.existsSync(auditPath)){
  console.log('No audit ledger yet; back-test skipped.');
  process.exit(0);
}

let audit;
try{ audit=JSON.parse(fs.readFileSync(auditPath,'utf8')); }
catch{ console.log('Audit ledger unreadable; back-test skipped.'); process.exit(0); }

const rows=Object.values(audit.marketPicks||{}).flatMap(rs=>(rs||[])).filter(r=>r&&r.resolved!==null&&r.resolved!==undefined&&Number.isFinite(Number(r.p)));
if(!rows.length){
  console.log('No resolved forecasts yet; back-test skipped.');
  process.exit(0);
}

const groupOf=key=>{
  const k=String(key||'');
  if(k==='H'||k==='D'||k==='A') return '1X2 Result';
  if(k==='1X'||k==='X2'||k==='12') return 'Double Chance';
  if(k==='BttsY'||k==='BttsN') return 'BTTS';
  if(/^[HA][OU]/.test(k)) return 'Team Totals';
  if(/^(O|U)[\d.]+H[12]$/.test(k)) return 'Half Totals';
  if(/^(O|U)[\d.]+$/.test(k)) return 'Total Goals';
  if(k.startsWith('CS')) return 'Correct Score';
  return 'Other';
};
const tierOf=p=>p>=0.70?'LOW':p>=0.55?'MEDIUM':'HIGH VARIANCE';

const stats=arr=>{
  const n=arr.length;
  if(!n) return null;
  let hits=0,sumP=0,brier=0,ll=0;
  arr.forEach(r=>{
    const p=Math.min(1,Math.max(1e-9,Number(r.p))),y=r.resolved?1:0;
    hits+=y; sumP+=p; brier+=(p-y)**2; ll+=-(y*Math.log(p)+(1-y)*Math.log(1-p));
  });
  const meanP=sumP/n;
  const bins=Array.from({length:5},(_,i)=>({band:i*20+'-'+(i+1)*20+'%',n:0,sumP:0,hits:0}));
  arr.forEach(r=>{const p=Math.min(0.9999,Math.max(0,Number(r.p)));const b=bins[Math.min(4,Math.floor(p*5))];b.n++;b.sumP+=p;b.hits+=r.resolved?1:0;});
  let ece=0;
  bins.forEach(b=>{ if(b.n){ ece+=(b.n/n)*Math.abs(b.sumP/b.n-b.hits/b.n); b.meanProbability=+(b.sumP/b.n).toFixed(4); b.observedRate=+(b.hits/b.n).toFixed(4); } delete b.sumP; });
  return { n, hits, hitRate:+(hits/n).toFixed(4), meanProbability:+meanP.toFixed(4), brier:+(brier/n).toFixed(4), logLoss:+(ll/n).toFixed(4), ece:+ece.toFixed(4), bins };
};

const overall=stats(rows);

const collect=(keyFn)=>{
  const map=new Map();
  rows.forEach(r=>{ const k=keyFn(r); (map.get(k)||map.set(k,[]).get(k)).push(r); });
  return [...map.entries()].map(([k,arr])=>({ group:k, ...stats(arr) }))
    .sort((a,b)=>b.n-a.n);
};

const byMarketGroup=collect(r=>groupOf(r.key));
const byRiskTier=collect(r=>tierOf(Number(r.p))).map(t=>({ tier:t.group, ...Object.fromEntries(Object.entries(t).filter(([k])=>k!=='group')) }));
const byEngineVersion=collect(r=>String(r.modelVersion||'unknown')+' / '+String(r.marketsVersion||'unknown')).map(v=>({ version:v.group, ...Object.fromEntries(Object.entries(v).filter(([k])=>k!=='group')) }));

const ordered=[...rows].sort((a,b)=>Date.parse(a.forecastAt||0)-Date.parse(b.forecastAt||0));
const trend=[];
const byDay=new Map();
ordered.forEach(r=>{
  const day=(String(r.forecastAt||'').slice(0,10))||'unknown';
  if(!byDay.has(day)) byDay.set(day,[]);
  byDay.get(day).push(r);
});
let running=[];
for(const [day,arr] of byDay){
  running=running.concat(arr).slice(-30);
  const s=stats(arr), roll=stats(running);
  trend.push({ date:day, n:s.n, hitRate:s.hitRate, meanProbability:s.meanProbability, rolling30:{ n:roll.n, hitRate:roll.hitRate } });
}

const backtest={
  generatedAt:new Date().toISOString(),
  methodology:'continuous-walk-forward-backtest-v1',
  note:'Every locked, archived, published forecast is re-scored against the retrieved final result on each pipeline run. Nothing is re-predicted with hindsight; samples are small and sample-dependent. A calibrated engine realizes roughly its mean stated probability.',
  window:{ forecasts:rows.length, from:ordered[0].forecastAt||null, to:ordered[ordered.length-1].forecastAt||null },
  overall,
  byMarketGroup,
  byRiskTier,
  byEngineVersion,
  trend
};

fs.writeFileSync(outPath,JSON.stringify(backtest,null,2)+'\n');
console.log('Back-test: '+overall.n+' resolved forecasts \u00b7 hit rate '+overall.hitRate+' vs mean p '+overall.meanProbability+' \u00b7 Brier '+overall.brier+' \u00b7 log loss '+overall.logLoss+' \u00b7 ECE '+overall.ece);
console.log('Groups: '+byMarketGroup.map(g=>g.group+' '+g.n+'/'+g.hits).join(' \u00b7 '));
