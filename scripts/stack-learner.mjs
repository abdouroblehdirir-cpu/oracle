#!/usr/bin/env node
/* ORACLE — stacking meta-learner.
   Combines the per-paradigm outputs of the ten statistical paradigms into calibrated
   market probabilities. For each stacked market key, an L2-regularized logistic model
   is fitted on the resolved ledger: features are the per-paradigm probabilities stored
   prospectively inside each forecast (`stack`), the target is the settled outcome.
   Training minimizes log-loss (the logistic objective); Brier is reported alongside.
   Honest bounds: keys need n >= 30 resolved samples before a model is published;
   coefficients are clipped; metrics are in-sample until enough out-of-sample history
   accumulates. With fewer samples than the threshold the learner stays silent and the
   static ensemble weight prior is used unchanged. */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'..');
const DATA=path.join(ROOT,'data');
const outPath=path.join(DATA,'stack.json');
const PARAS=['POI','DC','ELO','NB','FORM','BAY','BVP','SKM','NRM','DBT'];
const KEYS=['H','D','A','1X','X2','O2.5','U2.5','BttsY','BttsN'];
const MIN_N=30, L2=0.02, ITERS=2000, LR=0.3, WCLIP=2.5;

const logit=p=>{ p=Math.min(0.999,Math.max(0.001,p)); return Math.log(p/(1-p)); };
const sig=z=>1/(1+Math.exp(-z));

let audit;
try{ audit=JSON.parse(fs.readFileSync(path.join(DATA,'audit.json'),'utf8')); }
catch{ console.log('Audit ledger unreadable; stacking skipped.'); process.exit(0); }
const byId=new Map();
Object.values(audit.marketPicks||{}).forEach(rows=>(rows||[]).forEach(r=>{ if(r&&r.id) byId.set(r.id,r); }));

const samples={}; KEYS.forEach(k=>samples[k]=[]);
let archives=0, fixtures=0;
for(const name of fs.readdirSync(DATA).filter(n=>/^archive-\d{4}-\d{2}-\d{2}\.json$/.test(n)).sort()){
  let arch; try{ arch=JSON.parse(fs.readFileSync(path.join(DATA,name),'utf8')); }catch{ continue; }
  if(arch.retro) continue;
  archives++;
  for(const m of arch.matches||[]){
    if(!m.stack) continue;
    fixtures++;
    for(const key of KEYS){
      const f=m.stack[key];
      if(!f) continue;
      const row=byId.get(String(m.id)+'-'+key);
      if(!row||row.resolved===null||row.resolved===undefined||!Number.isFinite(Number(row.p))) continue;
      /* Feature vector = the paradigm subset stored with the forecast (1X2: all ten;
         O/U and BTTS: the eight score-matrix paradigms). */
      const paras=PARAS.filter(pa=>{ const v=f[pa]; return v!=null&&Number.isFinite(v); });
      if(paras.length<5) continue;
      const xs=paras.map(pa=>logit(f[pa]));
      samples[key].push({xs, paras, y:row.resolved?1:0, pBase:Number(row.p), league:String(m.league||'')});
    }
  }
}

const fit=(rows)=>{
  const d=rows[0].xs.length, w=new Array(d).fill(0); let b=0;
  for(let it=0;it<ITERS;it++){
    const gw=new Array(d).fill(0); let gb=0;
    for(const r of rows){
      let z=b; for(let i=0;i<d;i++) z+=w[i]*r.xs[i];
      const e=sig(z)-r.y;
      gb+=e; for(let i=0;i<d;i++) gw[i]+=e*r.xs[i];
    }
    const n=rows.length;
    b-=LR*(gb/n);
    for(let i=0;i<d;i++) w[i]=Math.max(-WCLIP,Math.min(WCLIP,w[i]-LR*(gw[i]/n+L2*w[i])));
  }
  return {w,b};
};
const predict=(model,xs)=>{ let z=model.b; for(let i=0;i<xs.length;i++) z+=model.w[i]*xs[i]; return sig(z); };

const keys={};
for(const key of KEYS){
  const rows=samples[key];
  if(rows.length<MIN_N){ keys[key]={n:rows.length, published:false}; continue; }
  const model=fit(rows);
  let llB=0,llS=0,brB=0,brS=0;
  for(const r of rows){
    const pS=Math.min(0.999,Math.max(0.001,predict(model,r.xs)));
    llB+=-(r.y*Math.log(Math.max(r.pBase,1e-9))+(1-r.y)*Math.log(Math.max(1-r.pBase,1e-9)));
    llS+=-(r.y*Math.log(pS)+(1-r.y)*Math.log(1-pS));
    brB+=(r.pBase-r.y)**2; brS+=(pS-r.y)**2;
  }
  const n=rows.length;
  /* Publish gate: a stacked model goes live only when it strictly beats the base
     ensemble on log-loss AND does not degrade Brier beyond a small tolerance.
     Otherwise the static ensemble prior stays in charge for that key. */
  const llBm=llB/n, llSm=llS/n, brBm=brB/n, brSm=brS/n;
  const improves = llSm < llBm && brSm <= brBm + 0.002;
  const w={}; rows[0].paras.forEach((pa,i)=>w[pa]=+model.w[i].toFixed(4));
  keys[key]= improves
    ? { n, published:true, intercept:+model.b.toFixed(4), weights:w,
        loglossBase:+llBm.toFixed(4), loglossStack:+llSm.toFixed(4),
        brierBase:+brBm.toFixed(4), brierStack:+brSm.toFixed(4) }
    : { n, published:false, reason:'no_improvement_over_base',
        loglossBase:+llBm.toFixed(4), loglossStack:+llSm.toFixed(4),
        brierBase:+brBm.toFixed(4), brierStack:+brSm.toFixed(4) };
}

const out={ generatedAt:new Date().toISOString(), engine:'oracle5d-1100-stacked-v4',
  minSample:MIN_N, note:'Stacking meta-learner over ten paradigm outputs (L2 logistic, trained on the resolved ledger to minimize log-loss; Brier reported). In-sample metrics until out-of-sample history accumulates. A model is published only when it strictly beats the base ensemble on log-loss without degrading Brier beyond a 0.002 tolerance; unpublished keys fall back to the static ensemble prior.',
  keys };
fs.writeFileSync(outPath, JSON.stringify(out,null,2)+'\n');

const published=Object.entries(keys).filter(([,v])=>v.published);
console.log(`Stacking meta-learner: ${archives} archives, ${fixtures} fixtures with paradigm features`);
for(const key of KEYS){
  const v=keys[key];
  console.log(v.published
    ? `  ${key}: n=${v.n} logloss ${v.loglossBase} -> ${v.loglossStack} · brier ${v.brierBase} -> ${v.brierStack}`
    : `  ${key}: n=${v.n} < ${MIN_N}, not published (static prior in use)`);
}
