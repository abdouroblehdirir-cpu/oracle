/* ============ ORACLE 5D — Multi-model quantitative ensemble ============
   Ten statistical paradigms, computed from real league-table data:
   M1 Poisson (shrunk attack/defence strengths)      M2 Dixon-Coles adjusted Poisson
   M3 Elo-proxy logistic (points-per-game based)     M4 Negative-binomial dispersion
   M5 Form-weighted Poisson (real last-5 strings)    M6 Heavy-Bayesian shrinkage Poisson
   M7 Bivariate Poisson (Karlis–Ntzoufras covariance)  M8 Skellam goal-difference first
   M9 Gaussian score approximation                  M10 Davidson Bradley–Terry pairwise
   Final markets come from the weighted-consensus score matrix; a stacking meta-learner
   (trained hourly on the resolved ledger to minimize log-loss/Brier) reweights the
   paradigm outputs on top. No invented data: any market is shown only when the model
   inputs (real standings + real form) exist. The ten paradigms share the same real
   inputs, so they are structurally distinct but not statistically independent.  */
const MAXG = 9;
const FACT = (()=>{const f=[1];for(let i=1;i<=40;i++)f[i]=f[i-1]*i;return f;})();
const LGAMMA=[0.99999999999980993,676.5203681218851,-1259.1392167224028,771.32342877765313,-176.61502916214059,12.507343278686905,-0.13857109526572012,9.9843695780195716e-6,1.5056327351493116e-7];
function lgamma(z){
  if(z<0.5) return Math.log(Math.PI/Math.sin(Math.PI*z))-lgamma(1-z);
  z-=1; let x=LGAMMA[0];
  for(let i=1;i<9;i++) x+=LGAMMA[i]/(z+i);
  const t=z+7.5;
  return 0.5*Math.log(2*Math.PI)+(z+0.5)*Math.log(t)-t+Math.log(x);
}
function pois(l,k){ return Math.exp(-l)*Math.pow(l,k)/FACT[k]; }

function scoreMatrix(lh, la, max){
  const M=[];
  for(let h=0;h<=max;h++){ M.push([]); for(let a=0;a<=max;a++) M[h][a]=pois(lh,h)*pois(la,a); }
  return normMatrix(M);
}
function dcAdjust(M, rho, lh, la){
  const max=M.length-1, N=[];
  for(let h=0;h<=max;h++){ N.push([]); for(let a=0;a<=max;a++){ let p=M[h][a];
    if(h===0&&a===0) p*= 1 - lh*la*rho;
    else if(h===0&&a===1) p*= 1 + lh*rho;
    else if(h===1&&a===0) p*= 1 + la*rho;
    else if(h===1&&a===1) p*= 1 - rho;
    N[h][a]=Math.max(p,1e-9); } }
  return normMatrix(N);
}
function normMatrix(M){
  let s=0; M.forEach(r=>r.forEach(v=>s+=v));
  return M.map(r=>r.map(v=>v/s));
}
function matrixTotals(M){
  let h=0,d=0,a=0,o05=0,o15=0,o25=0,o35=0,o45=0,btts=0;
  const cs=[],mh=new Array(M.length).fill(0),ma=new Array(M.length).fill(0);
  for(let i=0;i<M.length;i++)for(let j=0;j<M.length;j++){
    const p=M[i][j];
    if(i>j)h+=p; else if(i===j)d+=p; else a+=p;
    if(i+j>0.5)o05+=p; if(i+j>1.5)o15+=p; if(i+j>2.5)o25+=p; if(i+j>3.5)o35+=p; if(i+j>4.5)o45+=p;
    if(i>0&&j>0)btts+=p;
    mh[i]+=p; ma[j]+=p;
    cs.push({h:i,a:j,p});
  }
  cs.sort((x,y)=>y.p-x.p);
  return {h,d,a,o05,u05:1-o05,o15,u15:1-o15,o25,u25:1-o25,o35,u35:1-o35,o45,u45:1-o45,btts,noBtts:1-btts,
    hO05:1-mh[0],hU05:mh[0],hO15:1-mh[0]-mh[1],hU15:mh[0]+mh[1],
    aO05:1-ma[0],aU05:ma[0],aO15:1-ma[0]-ma[1],aU15:ma[0]+ma[1],cs:cs.slice(0,5),M};
}
function teamFromStandings(standings, id){
  return standings.find(s=>String(s.id)===String(id)) || null;
}
function leagueContext(standings){
  let gp=0,gf=0,ga=0,n=0;
  standings.forEach(s=>{ if(s.gp>0){gp+=s.gp;gf+=s.gf;ga+=s.ga;n++;} });
  if(!gp) return null;
  /* Empirical league draw rate from real completed standings (sum of draws over sum of
     team-games). Used only as a bounded empirical-Bayes calibration prior — never a
     substitute for missing data. */
  let drw=0, played=0;
  standings.forEach(s=>{ if(s.gp>0){ drw += (Number(s.d)||0); played += s.gp; } });
  const drawRate = played>=100 ? drw/played : null;
  return { avgGoals: (gf+ga)/(2*gp), avgGA: ga/gp, avgGF: gf/gp, teams: n, drawRate, drawSample: played };
}
function strengths(team, ctx){
  const gp = Math.max(team.gp,1);
  const rawAtk = (team.gf/gp)/Math.max(ctx.avgGF,0.2);
  const rawDef = (team.ga/gp)/Math.max(ctx.avgGA,0.2);
  const w = gp/(gp+4);                                  // Bayesian shrinkage toward 1
  return { atk: 1+(rawAtk-1)*w, def: 1+(rawDef-1)*w, ppg: team.pts/gp, gp, gd: (team.gf-team.ga)/gp };
}
function formFactor(form){
  if(!form) return 1;
  let pts=0; for(const ch of form){ pts += ch==='W'?3: ch==='D'?1:0; }
  const x = pts/Math.max(form.length*3,1);              // 0..1
  return 0.94 + 0.12*x;                                  // 0.94..1.06
}
function eloProbs(sh, sa, homeAdv=110, scale=260){
  const gdEdge = (Number.isFinite(sh.gd)&&Number.isFinite(sa.gd))
    ? Math.max(-22,Math.min(22,22*Math.tanh((sh.gd-sa.gd)*1.4))) : 0;
  const dH = (sh.ppg - sa.ppg)*scale + homeAdv + gdEdge;
  const eH = 1/(1+Math.pow(10,-dH/400));
  const dA = (sa.ppg - sh.ppg)*scale - gdEdge;
  const eA = 1/(1+Math.pow(10,-dA/400));
  const pD = Math.max(0.16, 0.30 - 0.16*Math.abs(eH-0.5));
  let pH = eH - pD/2, pA = eA - pD/2;
  const s = pH+pD+pA;
  return {h:pH/s, d:pD/s, a:pA/s};
}
function bivPoissonMatrix(lh, la, l3, max){
  const l1=Math.max(lh-l3,1e-4), l2=Math.max(la-l3,1e-4);
  const M=[];
  for(let h=0;h<=max;h++){ M.push([]);
    for(let a=0;a<=max;a++){
      let s=0;
      for(let k=0;k<=Math.min(h,a);k++)
        s+=Math.pow(l1,h-k)/FACT[h-k]*Math.pow(l2,a-k)/FACT[a-k]*Math.pow(l3,k)/FACT[k];
      M[h][a]=s;
    } }
  return normMatrix(M.map(r=>r.map(v=>v*Math.exp(-(l1+l2+l3)))));
}
function skellamMatrix(lh, la, nu, max){
  const l1=lh/nu, l2=la/nu;
  const diag=[];
  for(let d=-max;d<=max;d++){
    let s=0; for(let k=0;k<=40;k++){ const i=k+d; if(i>=0&&i<=40) s+=pois(l1,i)*pois(l2,k); }
    diag[d+max]=s;
  }
  const M=[];
  for(let h=0;h<=max;h++){ M.push(new Array(max+1).fill(0)); }
  for(let d=-max;d<=max;d++){
    const cells=[];
    for(let h=0;h<=max;h++){ const a=h-d; if(a>=0&&a<=max){ const w=pois(l1,h)*pois(l2,a); cells.push([h,a,w]); } }
    const wsum=cells.reduce((s,c)=>s+c[2],0);
    cells.forEach(([h,a,w])=>{ M[h][a]=diag[d+max]*(wsum?w/wsum:0); });
  }
  return normMatrix(M);
}
const ncdf=z=>{ const t=1/(1+0.2316419*Math.abs(z)); const d=0.3989423*Math.exp(-z*z/2);
  const p=d*t*(0.319381530+t*(-0.356563782+t*(1.781477937+t*(-1.821255978+t*1.330274429))));
  return z>0?1-p:p; };
function normalMatrix(lh, la, k, max){
  const sh=k*Math.sqrt(Math.max(lh,1e-4)), sa=k*Math.sqrt(Math.max(la,1e-4));
  const marg=(mu,s)=>{ const m=[]; for(let g=0;g<=max;g++)
    m[g]=g===0?ncdf((0.5-mu)/s):ncdf((g+0.5-mu)/s)-ncdf((g-0.5-mu)/s); return m; };
  const mh=marg(lh,sh), ma=marg(la,sa);
  const M=[];
  for(let h=0;h<=max;h++){ M.push([]); for(let a=0;a<=max;a++) M[h][a]=mh[h]*ma[a]; }
  return normMatrix(M);
}
function davidsonProbs(sh, sa, beta, nu){
  const muH=Math.pow(Math.max(sh.ppg,0.01),beta)*Math.max(sh.atk,0.05);
  const muA=Math.pow(Math.max(sa.ppg,0.01),beta)*Math.max(sa.atk,0.05);
  const dr=nu*Math.sqrt(muH*muA), Z=muH+muA+dr;
  return {h:muH/Z, d:dr/Z, a:muA/Z};
}
function negBinMatrix(lh, la, r){
  const q = r/(r+lh), p = r/(r+la);
  const nb=(k,q)=>{ // P(k) for NB with r successes, prob q (failures ~ goals)
    const c=Math.exp(lgamma(k+r)-lgamma(k+1)-lgamma(r));
    return c*Math.pow(q,r)*Math.pow(1-q,k);
  };
  const M=[];
  for(let h=0;h<=MAXG;h++){ M.push([]); for(let a=0;a<=MAXG;a++) M[h][a]=nb(h,q)*nb(a,p); }
  return normMatrix(M);
}
/* Build full ensemble for one match; returns null when real inputs are missing */
function predictMatch(match,standings,intel){
 const th=teamFromStandings(standings,match.home.id),ta=teamFromStandings(standings,match.away.id),ctx=leagueContext(standings);
 if(!th||!ta||!ctx||ctx.avgGoals<=0)return null;
 const sh=strengths(th,ctx),sa=strengths(ta,ctx);
 const clamp=(v,lo,hi)=>Math.min(hi,Math.max(lo,v));
 /* Goal-based form from real last-5 results (ESPN team schedules) when available;
    falls back to the W/D/L form string otherwise. */
 const h5=(intel&&intel.home&&intel.home.gp>0)?intel.home:null;
 const a5=(intel&&intel.away&&intel.away.gp>0)?intel.away:null;
 const goalEdge=t5=>clamp(1+0.05*((t5.gf-t5.ga)/Math.max(t5.gf+t5.ga,1)),0.95,1.05);
 /* Recency-weighted form: with real per-match last-5 goals, the most recent match counts
    double the next (0.5^i decay) — still bounded to the same ±5% expected-goals shift. */
 const recencyEdge=t=>{ if(!t||!Array.isArray(t.recent)||!t.recent.length) return null;
   let w=0,wgf=0,wga=0;
   t.recent.forEach((m,i)=>{ const k=Math.pow(0.5,i); w+=k; wgf+=k*m.gf; wga+=k*m.ga; });
   return clamp(1+0.05*((wgf-wga)/Math.max(wgf+wga,1)),0.95,1.05); };
 const hEdge=h5?(recencyEdge(h5)||goalEdge(h5)):null;
 const aEdge=a5?(recencyEdge(a5)||goalEdge(a5)):null;
 const fh=h5?formFactor(h5.last5)*hEdge:formFactor(match.home.form);
 const fa=a5?formFactor(a5.last5)*aEdge:formFactor(match.away.form);
 /* Congestion edge from real last-match dates: a side playing on ≤3 days' rest since its
    previous completed match gets a bounded −2% expected-goals shift; no bonus for long breaks. */
 const restEdge=(t,kick)=>{ const r=t&&Array.isArray(t.recent)&&t.recent[0]; if(!r||!kick) return 0;
   const days=(Date.parse(kick)-Date.parse(r.date))/86400000;
   return (Number.isFinite(days)&&days>=0&&days<=3)?-0.02:0; };
 const hRest=restEdge(h5,match.kickoff), aRest=restEdge(a5,match.kickoff);
 /* Strength of schedule from real opponents: each side's recent opponents are looked up in
    the real league table; a recent run against stronger-than-average opposition lifts the
    expected-goals prior, bounded to ±4% and requiring at least 2 findable opponents
    (cup/European opponents are excluded rather than guessed). */
 const leagueAvgPPG=(()=>{ let p=0,n=0; standings.forEach(s=>{ if(s.gp>0){ p+=s.pts/s.gp; n++; } }); return n?p/n:0; })();
 const sosEdge=t=>{ if(!t||!Array.isArray(t.recent)||!leagueAvgPPG) return 0;
   let w=0,acc=0,found=0;
   t.recent.forEach((m,i)=>{ const o=teamFromStandings(standings,m.op); if(!o||!o.gp) return;
     const k=Math.pow(0.5,i); w+=k; acc+=k*(o.pts/o.gp)/leagueAvgPPG; found++; });
   if(found<2||!w) return 0;
   return clamp(0.04*(acc/w-1),-0.04,0.04); };
 const hSos=sosEdge(h5), aSos=sosEdge(a5);
 /* Verified head-to-head prior from real meetings: bounded to a ±6% expected-goals shift. */
 const hh=(intel&&intel.h2h&&intel.h2h.n>=2)?intel.h2h:null;
 const h2hShift=hh?clamp((hh.gf-hh.ga)/hh.n*0.06,-0.06,0.06):0;
 /* Home/away role splits from real completed schedules: each side's goal difference
    in its fixture-day role, bounded to a ±5% expected-goals shift (min 3 games). */
 const roleEdge=(rp)=>(!rp||rp.gp<3)?0:clamp((rp.gf-rp.ga)/rp.gp*0.05,-0.05,0.05);
 const hRole=intel&&intel.home&&intel.home.splits?roleEdge(intel.home.splits.home):0;
 const aRole=intel&&intel.away&&intel.away.splits?roleEdge(intel.away.splits.away):0;
 /* Empirical per-league home advantage from real completed home/away matches (intel.homeAdv):
    the realized home/away goal ratio is blended with the 1.13/0.95 prior ratio (1.189),
    shrunk by sample size (n/(n+80)) and bounded ±8%. The two lambdas are scaled inversely
    (sqrt), so the expected-goal ratio moves while the total stays within ~1% at the bound. */
 const haRaw=(intel&&intel.homeAdv&&Number.isFinite(intel.homeAdv.ratio)&&intel.homeAdv.ratio>0)?intel.homeAdv.ratio:null;
 const haN=(intel&&intel.homeAdv&&Number.isFinite(intel.homeAdv.n))?intel.homeAdv.n:0;
 const haW=haN>0?haN/(haN+80):0;
 const haCorr=(haRaw==null||!haN)?1:Math.min(1.08,Math.max(0.92,1+haW*(haRaw/1.1895-1)));
 const haG=Math.sqrt(haCorr);
 /* Shot-pressure edge from the verified shot ledger (intel.shots): the team's average
    shots on target over its recent completed matches relative to its league's average,
    square-root damped, shrunk by sample size (n/(n+12), minimum 6 shot matches) and
    bounded ±4%. Applied to the team's own expected goals — shot volume on target is a
    more stable attacking signal than goals alone. */
 const shotEdge=t=>{ if(!t||!Number.isFinite(t.sot)||!Number.isFinite(t.leagueSot)||t.leagueSot<=0||!t.n||t.n<6) return 1;
   const raw=t.sot/t.leagueSot; if(!Number.isFinite(raw)||raw<=0) return 1;
   const w=t.n/(t.n+12);
   return Math.min(1.04,Math.max(0.96,1+w*(Math.sqrt(raw)-1))); };
 const hShot=shotEdge(intel&&intel.shots&&intel.shots.home);
 const aShot=shotEdge(intel&&intel.shots&&intel.shots.away);
 /* Defensive shot pressure: shots on target a side CONCEDES versus the league average
    shift the opponent's expected goals the same bounded way (a leaky defence lifts the
    opposing attack, a stingy one suppresses it). Same ±4% bound, sqrt damping and
    n/(n+12) shrink, gated at 6 scored matches with verified against-statistics. */
 const shotDefEdge=t=>{ if(!t||!Number.isFinite(t.aSot)||!Number.isFinite(t.leagueSot)||t.leagueSot<=0||!t.aN||t.aN<6) return 1;
   const raw=t.aSot/t.leagueSot; if(!Number.isFinite(raw)||raw<=0) return 1;
   const w=t.aN/(t.aN+12);
   return Math.min(1.04,Math.max(0.96,1+w*(Math.sqrt(raw)-1))); };
 const hDefEdge=shotDefEdge(intel&&intel.shots&&intel.shots.home);
 const aDefEdge=shotDefEdge(intel&&intel.shots&&intel.shots.away);
 const bH=sh.atk*sa.def*ctx.avgGoals*1.13*Math.sqrt(fh/fa)*(1+h2hShift)*(1+hRole)*(1+hRest)*(1+hSos)*haG*hShot*aDefEdge;
 const bA=sa.atk*sh.def*ctx.avgGoals*0.95*Math.sqrt(fa/fh)*(1-h2hShift)*(1+aRole)*(1+aRest)*(1+aSos)/haG*aShot*hDefEdge;
 /* Expected-goals sanity bounds: no specification can publish an absurd goal rate. */
 const baseH=Math.min(4.2,Math.max(0.15,bH)), baseA=Math.min(4.2,Math.max(0.15,bA));
 /* Weights: the six established families scaled to share 90% of the ensemble, the four
    newer paradigms (distinct mathematical constructions) hold the remaining 10% as a
    bounded prior — the stacking meta-learner refines these weights from real outcomes. */
 const models=[],familyWeights={POI:.198,DC:.162,ELO:.108,NB:.126,FORM:.162,BAY:.144,BVP:.04,SKM:.025,NRM:.025,DBT:.01};
 const familyCounts={POI:220,DC:180,ELO:120,NB:140,FORM:180,BAY:160,BVP:30,SKM:20,NRM:20,DBT:30};
 const add=(family,index,name,M,x12=null)=>models.push({key:family+String(index).padStart(2,'0'),family,name,weight:familyWeights[family]/familyCounts[family],M,x12});
 /* 1100 parameterized specifications across ten statistical paradigms — a denser
    integration grid (1000) over the six established families plus exactly 100 configs
    across four structurally distinct new paradigms. Not independent agents: all
    specifications share the same real inputs, deterministic and range-bounded. */
 const lin=(n,a,b)=>Array.from({length:n},(_,i)=>a+(b-a)*i/(n-1));
 const hfs=lin(20,1.05,1.26),afs=lin(11,0.896,0.98);
 let pi=0; for(const hv of hfs) for(const av of afs){ pi++; add('POI',pi,'Poisson · home/away prior '+pi,scoreMatrix(baseH*hv/1.13,baseA*av/.95,MAXG)); }
 const rho=lin(180,0.01,0.095).map(v=>-+v.toFixed(5)),baseM=scoreMatrix(baseH,baseA,MAXG);
 for(let i=0;i<180;i++)add('DC',i+1,'Dixon–Coles · ρ '+rho[i].toFixed(4),dcAdjust(baseM,rho[i],baseH,baseA));
 const has=lin(12,60,170),scs=lin(10,200,310);
 let ei=0; for(const ha of has) for(const sc of scs){ ei++; add('ELO',ei,'Elo proxy · HA '+ha.toFixed(0)+' / scale '+sc.toFixed(0),null,eloProbs(sh,sa,ha,sc)); }
 const rs=lin(140,3,16).map(v=>+v.toFixed(3));
 for(let i=0;i<140;i++)add('NB',i+1,'Negative binomial · r '+rs[i],negBinMatrix(baseH,baseA,rs[i]));
 const fs=lin(180,0.25,1.10).map(v=>+v.toFixed(4));
 for(let i=0;i<180;i++){const s=fs[i];add('FORM',i+1,'Form-weighted Poisson · sensitivity '+s.toFixed(3),scoreMatrix(baseH*(1+(fh/fa-1)*s),baseA*(1+(fa/fh-1)*s),MAXG));}
 const ws=lin(160,0.70,1.00).map(v=>+v.toFixed(4));
 for(let i=0;i<160;i++){const w=ws[i];add('BAY',i+1,'Bayesian shrinkage · prior weight '+w.toFixed(3),scoreMatrix(baseH*w+ctx.avgGoals*(1-w),baseA*w+ctx.avgGoals*(1-w),MAXG));}
 const l3s=lin(30,0.005,0.15).map(v=>+v.toFixed(4));
 for(let i=0;i<30;i++)add('BVP',i+1,'Bivariate Poisson · covariance λ₃ '+l3s[i].toFixed(3),bivPoissonMatrix(baseH,baseA,l3s[i],MAXG));
 const nus=lin(20,0.75,1.35).map(v=>+v.toFixed(3));
 for(let i=0;i<20;i++)add('SKM',i+1,'Skellam goal-difference · variance ×'+nus[i].toFixed(2),skellamMatrix(baseH,baseA,nus[i],MAXG));
 const ks=lin(20,0.90,1.70).map(v=>+v.toFixed(3));
 for(let i=0;i<20;i++)add('NRM',i+1,'Gaussian score approx · σ scale '+ks[i].toFixed(2),normalMatrix(baseH,baseA,ks[i],MAXG));
 const bts=lin(10,1.5,4.5).map(v=>+v.toFixed(2)),nuds=lin(3,0.8,1.4).map(v=>+v.toFixed(2));
 let di=0; for(const bt of bts) for(const nd of nuds){ di++; add('DBT',di,'Davidson Bradley–Terry · β '+bt.toFixed(2)+' / draw ν '+nd.toFixed(2),null,davidsonProbs(sh,sa,bt,nd)); }
 const mm=models.filter(m=>m.M),mw=mm.reduce((s,m)=>s+m.weight,0),E=[];
 for(let h=0;h<=MAXG;h++){E.push([]);for(let a=0;a<=MAXG;a++)E[h][a]=mm.reduce((s,m)=>s+m.weight*m.M[h][a],0)/mw;}
 const EM=normMatrix(E),sumW=models.reduce((s,m)=>s+m.weight,0),x12={h:0,d:0,a:0};
 models.forEach(m=>{const p=m.M?(()=>{const z=matrixTotals(m.M);return {h:z.h,d:z.d,a:z.a};})():m.x12;x12.h+=m.weight*p.h/sumW;x12.d+=m.weight*p.d/sumW;x12.a+=m.weight*p.a/sumW;});
 const x=norm3(x12);
 /* Empirical-Bayes draw calibration (Revision 2.1): nudge the consensus draw probability
    up to 30% of the way toward the league's real completed-season draw frequency.
    Fires only when ≥100 real team-games exist and the empirical rate is within 14%–40%. */
 const dr=ctx.drawRate;
 const drawCal=(dr&&Number.isFinite(dr)&&dr>=0.14&&dr<=0.40)?{rate:+dr.toFixed(4),weight:0.30,drawSample:ctx.drawSample}:null;
 if(drawCal){ x.d=x.d+drawCal.weight*(drawCal.rate-x.d); const s3=x.h+x.d+x.a; x.h/=s3;x.d/=s3;x.a/=s3; }
 const blended=blendMatrixWithX12(EM,x),totals=matrixTotals(blended.M);
 /* Per-paradigm aggregates feed the stacking meta-learner (trained on the resolved ledger). */
 const paradigms={};
 for(const f of Object.keys(familyCounts)){
   const ms=models.filter(m=>m.family===f), mms=ms.filter(m=>m.M), wsum=ms.reduce((s,m)=>s+m.weight,0);
   const agg={h:0,d:0,a:0,o25:null,btts:null};
   if(mms.length){
     const wm=mms.reduce((s,m)=>s+m.weight,0),F=[];
     for(let h=0;h<=MAXG;h++){F.push([]);for(let a=0;a<=MAXG;a++)F[h][a]=mms.reduce((s,m)=>s+m.weight*m.M[h][a],0)/wm;}
     const t=matrixTotals(normMatrix(F)); agg.h=t.h;agg.d=t.d;agg.a=t.a;agg.o25=t.o25;agg.btts=t.btts;
   } else {
     ms.forEach(m=>{agg.h+=m.weight*m.x12.h/wsum;agg.d+=m.weight*m.x12.d/wsum;agg.a+=m.weight*m.x12.a/wsum;});
   }
   paradigms[f]={h:+agg.h.toFixed(4),d:+agg.d.toFixed(4),a:+agg.a.toFixed(4),o25:agg.o25!=null?+agg.o25.toFixed(4):null,btts:agg.btts!=null?+agg.btts.toFixed(4):null};
 }
 const lt=baseH+baseA,l1=0.45*lt,l2=0.55*lt;
 totals.h1o05=1-Math.exp(-l1); totals.h1u05=1-totals.h1o05;
 totals.h1o15=1-Math.exp(-l1)*(1+l1); totals.h1u15=1-totals.h1o15;
 totals.h2o05=1-Math.exp(-l2); totals.h2u05=1-totals.h2o05;
 totals.h2o15=1-Math.exp(-l2)*(1+l2); totals.h2u15=1-totals.h2o15;
 const intelInputs={home:h5?{last5:h5.last5,gp:h5.gp,gf:h5.gf,ga:h5.ga,recent:h5.recent||null}:null,away:a5?{last5:a5.last5,gp:a5.gp,gf:a5.gf,ga:a5.ga,recent:a5.recent||null}:null,h2h:hh,h2hShift:+h2hShift.toFixed(4),roleShifts:{home:+hRole.toFixed(4),away:+aRole.toFixed(4)},restShifts:{home:+hRest.toFixed(4),away:+aRest.toFixed(4)},sosShifts:{home:+hSos.toFixed(4),away:+aSos.toFixed(4)},shotShifts:{home:+(hShot-1).toFixed(4),away:+(aShot-1).toFixed(4)},shotDefShifts:{home:+(aDefEdge-1).toFixed(4),away:+(hDefEdge-1).toFixed(4)},homeAdvShift:+(haG-1).toFixed(4),homeAdvSample:haRaw!=null?{ratio:haRaw,n:haN}:null,drawCalibration:drawCal};
 return {lamH:baseH,lamA:baseA,models,modelCount:1100,familyCount:10,paradigms,matrix:blended.M,totals,x12:x,inputs:{th,ta,sh,sa,ctx,fh,fa,intel:intelInputs}};
}
function norm3(o){ const s=o.h+o.d+o.a; return {h:o.h/s, d:o.d/s, a:o.a/s}; }
function blendMatrixWithX12(M, x12){
  let t = matrixTotals(M);
  const adj = { h: (x12.h - t.h), d: (x12.d - t.d), a: (x12.a - t.a) };
  const N=[];
  for(let h=0;h<=MAXG;h++){ N.push([]); for(let a=0;a<=MAXG;a++){
    let p = M[h][a];
    if(h>a) p = Math.max(1e-7, p + adj.h*M[h][a]/Math.max(t.h,1e-6));
    else if(h===a) p = Math.max(1e-7, p + adj.d*M[h][a]/Math.max(t.d,1e-6));
    else p = Math.max(1e-7, p + adj.a*M[h][a]/Math.max(t.a,1e-6));
    N[h][a]=p;
  } }
  return { M: normMatrix(N) };
}
/* ---------- markets & picks ---------- */
const MARKETS = [
  {key:'H',   label:'mk_home',  get:T=>T.x.h, sel:(m)=>m.home.name},
  {key:'D',   label:'mk_draw',  get:T=>T.x.d, sel:()=>'—'},
  {key:'A',   label:'mk_away',  get:T=>T.x.a, sel:(m)=>m.away.name},
  {key:'1X',  label:'mk_dc1x',  get:T=>T.x.h+T.x.d, sel:(m)=>m.home.name+' / Draw'},
  {key:'X2',  label:'mk_dcx2',  get:T=>T.x.d+T.x.a, sel:(m)=>'Draw / '+m.away.name},
  {key:'12',  label:'mk_dc12',  get:T=>T.x.h+T.x.a, sel:(m)=>m.home.name+' or '+m.away.name},
  {key:'O0.5',label:'mk_o05',   get:T=>T.o05, sel:()=>'Over 0.5'},
  {key:'U0.5',label:'mk_u05',   get:T=>T.u05, sel:()=>'Under 0.5'},
  {key:'O1.5',label:'mk_o15',   get:T=>T.o15, sel:()=>'Over 1.5'},
  {key:'U1.5',label:'mk_u15',   get:T=>T.u15, sel:()=>'Under 1.5'},
  {key:'O2.5',label:'mk_o25',   get:T=>T.o25, sel:()=>'Over 2.5'},
  {key:'U2.5',label:'mk_u25',   get:T=>T.u25, sel:()=>'Under 2.5'},
  {key:'O3.5',label:'mk_o35',   get:T=>T.o35, sel:()=>'Over 3.5'},
  {key:'U3.5',label:'mk_u35',   get:T=>T.u35, sel:()=>'Under 3.5'},
  {key:'O4.5',label:'mk_o45',   get:T=>T.o45, sel:()=>'Over 4.5'},
  {key:'U4.5',label:'mk_u45',   get:T=>T.u45, sel:()=>'Under 4.5'},
  {key:'BttsY',label:'mk_bttsy',get:T=>T.btts, sel:()=>'BTTS — Yes'},
  {key:'BttsN',label:'mk_bttsn',get:T=>T.noBtts, sel:()=>'BTTS — No'},
  {key:'HO0.5',label:'mk_ho05', get:T=>T.hO05, sel:(m)=>m.home.name+' Over 0.5 goals'},
  {key:'HU0.5',label:'mk_hu05', get:T=>T.hU05, sel:(m)=>m.home.name+' Under 0.5 goals'},
  {key:'HO1.5',label:'mk_ho15', get:T=>T.hO15, sel:(m)=>m.home.name+' Over 1.5 goals'},
  {key:'HU1.5',label:'mk_hu15', get:T=>T.hU15, sel:(m)=>m.home.name+' Under 1.5 goals'},
  {key:'AO0.5',label:'mk_ao05', get:T=>T.aO05, sel:(m)=>m.away.name+' Over 0.5 goals'},
  {key:'AU0.5',label:'mk_au05', get:T=>T.aU05, sel:(m)=>m.away.name+' Under 0.5 goals'},
  {key:'AO1.5',label:'mk_ao15', get:T=>T.aO15, sel:(m)=>m.away.name+' Over 1.5 goals'},
  {key:'AU1.5',label:'mk_au15', get:T=>T.aU15, sel:(m)=>m.away.name+' Under 1.5 goals'},
  {key:'O0.5H1',label:'mk_h1o05',get:T=>T.h1o05, sel:()=>'1st Half Over 0.5'},
  {key:'U0.5H1',label:'mk_h1u05',get:T=>T.h1u05, sel:()=>'1st Half Under 0.5'},
  {key:'O1.5H1',label:'mk_h1o15',get:T=>T.h1o15, sel:()=>'1st Half Over 1.5'},
  {key:'U1.5H1',label:'mk_h1u15',get:T=>T.h1u15, sel:()=>'1st Half Under 1.5'},
  {key:'O0.5H2',label:'mk_h2o05',get:T=>T.h2o05, sel:()=>'2nd Half Over 0.5'},
  {key:'U0.5H2',label:'mk_h2u05',get:T=>T.h2u05, sel:()=>'2nd Half Under 0.5'},
  {key:'O1.5H2',label:'mk_h2o15',get:T=>T.h2o15, sel:()=>'2nd Half Over 1.5'},
  {key:'U1.5H2',label:'mk_h2u15',get:T=>T.h2u15, sel:()=>'2nd Half Under 1.5'},
];
function riskOf(p, calib){
  const c = Math.min(1, Math.max(0, p * (calib||1)));
  if(c>=0.70) return 'low';
  if(c>=0.55) return 'med';
  return 'high';
}
/* Plain-language evidence labels used by both the browser and the Node archive runner.
   Keep this local: the prediction engine must not depend on a page-only translation global. */
function t(key){
  const labels={
    why_even:'balanced points-per-game profile',
    why_strong:'home-side edge from the available table inputs',
    why_away:'away-side edge from the available table inputs',
    why_cagey:'lower-scoring profile in the current goal model',
    why_goals:'goal expectation supports a higher-scoring profile',
    why_elo:'rating-based matchup signal',
    why_form:'recent form and league-table inputs',
    heat_note:'uncertainty reflects model disagreement and calibration; this is not a certainty grade'
  };
  return labels[key] || 'evidence summary unavailable';
}
function reasonFor(pred, match, key){
  const I = pred.inputs;
  const hh = I.intel && I.intel.h2h;
  const h2hBit = hh ? ' · H2H '+hh.homeW+'W-'+hh.draws+'D-'+hh.awayW+'L' : '';
  if(key==='D') return I.sh.ppg.toFixed(2)+' vs '+I.sa.ppg.toFixed(2)+' ppg — ' + t('why_even');
  if(['H','1X'].includes(key)) return t('why_strong') + h2hBit + ' ('+I.th.gf+'⇢'+I.th.gp+' | '+I.ta.ga+'⇢'+I.ta.gp+')';
  if(['A','X2'].includes(key)) return t('why_away') + h2hBit + ' ('+I.sa.ppg.toFixed(2)+' ppg, form '+match.away.form+')';
  if(key==='12') return t('why_cagey');
  if(['O1.5','O2.5','O3.5','O4.5','BttsY'].includes(key)) return t('why_goals') + ' (λ '+pred.lamH.toFixed(2)+' / '+pred.lamA.toFixed(2)+')';
  if(['U1.5','U2.5','U3.5','U4.5','BttsN'].includes(key)) return t('why_cagey') + ' (λ '+pred.lamH.toFixed(2)+' / '+pred.lamA.toFixed(2)+')';
  if(key==='O0.5') return t('why_goals') + ' (λ '+(pred.lamH+pred.lamA).toFixed(2)+' combined)';
  if(key==='U0.5') return t('why_cagey') + ' (λ '+(pred.lamH+pred.lamA).toFixed(2)+' combined)';
  if(key.startsWith('HO')) return t('why_strong') + ' (home λ '+pred.lamH.toFixed(2)+')';
  if(key.startsWith('HU')) return t('why_cagey') + ' (home λ '+pred.lamH.toFixed(2)+')';
  if(key.startsWith('AO')) return t('why_away') + ' (away λ '+pred.lamA.toFixed(2)+')';
  if(key.startsWith('AU')) return t('why_cagey') + ' (away λ '+pred.lamA.toFixed(2)+')';
  if(/^(O|U)\d(\.5)?H[12]$/.test(key)) return t('why_goals') + ' (half split of λ '+(pred.lamH+pred.lamA).toFixed(2)+')';
  if(I.elo) return t('why_elo');
  return t('why_form');
}
function buildMarkets(pred, match, calib){
  const T = pred.totals;
  const x12 = pred.x12;
  const mk = [];
  const px = {H:x12.h, D:x12.d, A:x12.a, '1X':x12.h+x12.d, 'X2':x12.d+x12.a, '12':x12.h+x12.a};
  MARKETS.forEach(m=>{
    const p = (px[m.key]!=null) ? px[m.key] : m.get(T);
    if(p<=0) return;
    mk.push({ key:m.key, label:m.label, sel:m.sel(match), p,
      risk:riskOf(p,calib), reason:reasonFor(pred,match,m.key), fair:1/Math.max(p,0.001) });
  });
  T.cs.forEach(c=>mk.push({ key:'CS'+c.h+c.a, label:'mk_cs', sel:c.h+'-'+c.a, p:c.p,
    risk:riskOf(c.p,calib), reason:t('heat_note'), fair:1/Math.max(c.p,0.001) }));
  mk.sort((a,b)=>b.p-a.p);
  return mk;
}
function resolvePick(pick, m){
  if(!m || !m.completed) return null;
  const h = parseInt(m.home.score,10), a = parseInt(m.away.score,10);
  if(isNaN(h)||isNaN(a)) return null;
  const tot = h+a, k = pick.key;
  if(k==='H') return h>a; if(k==='A') return a>h; if(k==='D') return h===a;
  if(k==='1X') return h>=a; if(k==='X2') return a>=h; if(k==='12') return h!==a;
  if(k==='O0.5') return tot>0; if(k==='U0.5') return tot===0;
  if(k==='O1.5') return tot>1.5; if(k==='U1.5') return tot<1.5;
  if(k==='O2.5') return tot>2.5; if(k==='U2.5') return tot<2.5;
  if(k==='O3.5') return tot>3.5; if(k==='U3.5') return tot<3.5;
  if(k==='O4.5') return tot>4.5; if(k==='U4.5') return tot<4.5;
  if(k==='HO0.5') return h>0; if(k==='HU0.5') return h===0;
  if(k==='HO1.5') return h>1.5; if(k==='HU1.5') return h<1.5;
  if(k==='AO0.5') return a>0; if(k==='AU0.5') return a===0;
  if(k==='AO1.5') return a>1.5; if(k==='AU1.5') return a<1.5;
  if(k==='BttsY') return h>0&&a>0; if(k==='BttsN') return h===0||a===0;
  const hm=k&&k.match(/^(O|U)(\d(?:\.5)?)H([12])$/);
  if(hm){ const h1h=Number(m.home.h1), h1a=Number(m.away.h1);
    if(!Number.isFinite(h1h)||!Number.isFinite(h1a)) return null;
    const seg=hm[3]==='1' ? h1h+h1a : tot-(h1h+h1a), line=parseFloat(hm[2]);
    return hm[1]==='O' ? seg>line : seg<line; }
  if(k && k.startsWith('CS')){ const mm=k.slice(2).match(/^(\d+)(\d+)$/); return mm && +mm[1]===h && +mm[2]===a; }
  return null;
}
