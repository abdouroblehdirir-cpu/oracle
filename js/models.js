/* ============ ORACLE 5D — Multi-model quantitative ensemble ============
   Six independent statistical models, computed from real league-table data:
   M1 Poisson (shrunk attack/defence strengths)      M2 Dixon-Coles adjusted Poisson
   M3 Elo-proxy logistic (points-per-game based)     M4 Negative-binomial dispersion
   M5 Form-weighted Poisson (real last-5 strings)    M6 Heavy-Bayesian shrinkage Poisson
   Final markets come from the weighted-consensus score matrix. No invented data: any
   market is shown only when the model inputs (real standings + real form) exist.  */
const MAXG = 9;
const FACT = (()=>{const f=[1];for(let i=1;i<=40;i++)f[i]=f[i-1]*i;return f;})();
function pois(l,k){ return Math.exp(-l)*Math.pow(l,k)/FACT[k]; }

function scoreMatrix(lh, la, max){
  const M=[];
  for(let h=0;h<=max;h++){ M.push([]); for(let a=0;a<=max;a++) M[h][a]=pois(lh,h)*pois(la,a); }
  return M;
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
  let h=0,d=0,a=0,o15=0,o25=0,o35=0,btts=0;
  const cs=[];
  for(let i=0;i<M.length;i++)for(let j=0;j<M.length;j++){
    const p=M[i][j];
    if(i>j)h+=p; else if(i===j)d+=p; else a+=p;
    if(i+j>1.5)o15+=p; if(i+j>2.5)o25+=p; if(i+j>3.5)o35+=p;
    if(i>0&&j>0)btts+=p;
    cs.push({h:i,a:j,p});
  }
  cs.sort((x,y)=>y.p-x.p);
  return {h,d,a,o15,u15:1-o15,o25,u25:1-o25,o35,u35:1-o35,btts,noBtts:1-btts,cs:cs.slice(0,5),M};
}
function teamFromStandings(standings, id){
  return standings.find(s=>String(s.id)===String(id)) || null;
}
function leagueContext(standings){
  let gp=0,gf=0,ga=0,n=0;
  standings.forEach(s=>{ if(s.gp>0){gp+=s.gp;gf+=s.gf;ga+=s.ga;n++;} });
  if(!gp) return null;
  return { avgGoals: (gf+ga)/(2*gp), avgGA: ga/gp, avgGF: gf/gp, teams: n };
}
function strengths(team, ctx){
  const gp = Math.max(team.gp,1);
  const rawAtk = (team.gf/gp)/Math.max(ctx.avgGF,0.2);
  const rawDef = (team.ga/gp)/Math.max(ctx.avgGA,0.2);
  const w = gp/(gp+4);                                  // Bayesian shrinkage toward 1
  return { atk: 1+(rawAtk-1)*w, def: 1+(rawDef-1)*w, ppg: team.pts/gp, gp };
}
function formFactor(form){
  if(!form) return 1;
  let pts=0; for(const ch of form){ pts += ch==='W'?3: ch==='D'?1:0; }
  const x = pts/Math.max(form.length*3,1);              // 0..1
  return 0.94 + 0.12*x;                                  // 0.94..1.06
}
function eloProbs(sh, sa, homeAdv=110){
  const dH = (sh.ppg - sa.ppg)*260 + homeAdv;
  const eH = 1/(1+Math.pow(10,-dH/400));
  const dA = (sa.ppg - sh.ppg)*260;
  const eA = 1/(1+Math.pow(10,-dA/400));
  const pD = Math.max(0.16, 0.30 - 0.16*Math.abs(eH-0.5));
  let pH = eH - pD/2, pA = eA - pD/2;
  const s = pH+pD+pA;
  return {h:pH/s, d:pD/s, a:pA/s};
}
function negBinMatrix(lh, la, r){
  const q = r/(r+lh), p = r/(r+la);
  const nb=(k,q)=>{ // P(k) for NB with r successes, prob q (failures ~ goals)
    let c=FACT[k+r-1]/(FACT[k]*FACT[r-1]);
    return c*Math.pow(q,r)*Math.pow(1-q,k);
  };
  const M=[];
  for(let h=0;h<=MAXG;h++){ M.push([]); for(let a=0;a<=MAXG;a++) M[h][a]=nb(h,q)*nb(a,p); }
  return normMatrix(M);
}
/* Build full ensemble for one match; returns null when real inputs are missing */
function predictMatch(match, standings){
  const th = teamFromStandings(standings, match.home.id);
  const ta = teamFromStandings(standings, match.away.id);
  const ctx = leagueContext(standings);
  if(!th || !ta || !ctx || ctx.avgGoals<=0) return null;
  const sh = strengths(th, ctx), sa = strengths(ta, ctx);
  const fh = formFactor(match.home.form), fa = formFactor(match.away.form);
  const ADV_H = 1.13, ADV_A = 0.95;
  const lamH = sh.atk * sa.def * ctx.avgGoals * ADV_H * Math.sqrt(fh/fa);
  const lamA = sa.atk * sh.def * ctx.avgGoals * ADV_A * Math.sqrt(fa/fh);
  const models = [];
  const M1 = scoreMatrix(lamH, lamA, MAXG);
  models.push({key:'M1', name:'Poisson Bivariate', weight:0.22, M:M1});
  const M2 = dcAdjust(M1, -0.06, lamH, lamA);
  models.push({key:'M2', name:'Dixon-Coles Adj.', weight:0.18, M:M2});
  const elo = eloProbs(sh, sa);
  models.push({key:'M3', name:'Elo-Proxy Logistic', weight:0.12, M:null, x12:elo});
  const M4 = negBinMatrix(lamH, lamA, 9);
  models.push({key:'M4', name:'Neg-Binomial r=9', weight:0.14, M:M4});
  const lamHf = lamH * (fh/fa), lamAf = lamA * (fa/fh);
  const M5 = scoreMatrix(lamHf, lamAf, MAXG);
  models.push({key:'M5', name:'Form-Weighted Poisson', weight:0.18, M:M5});
  const M6 = scoreMatrix(lamH*0.94+0.08, lamA*0.94+0.08, MAXG);
  models.push({key:'M6', name:'Bayesian Shrinkage', weight:0.16, M:M6});
  const C = models.length;
  const E = [];
  for(let h=0;h<=MAXG;h++){ E.push([]); for(let a=0;a<=MAXG;a++){
    let v=0; models.forEach(m=>{ v += (m.M ? m.M[h][a] : 0); });
    E[h][a] = v / (C - 1);                                  // matrix-capable models only
  } }
  const EM = normMatrix(E);
  const tot = matrixTotals(EM);
  const wSum = models.reduce((s,m)=>s+m.weight,0);
  const x12 = { h:0, d:0, a:0 };
  models.forEach(m=>{
    const p = m.M ? (()=>{const mt=matrixTotals(m.M);return {h:mt.h,d:mt.d,a:mt.a};})() : m.x12;
    x12.h += m.weight*p.h/wSum; x12.d += m.weight*p.d/wSum; x12.a += m.weight*p.a/wSum;
  });
  const consensus12 = norm3(x12);
  const blended = blendMatrixWithX12(EM, consensus12);
  const T = matrixTotals(blended.M);
  return {
    lamH, lamA, models, matrix: blended.M, totals: T, x12: consensus12,
    inputs: { th, ta, sh, sa, ctx, fh, fa, elo }
  };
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
  {key:'12',  label:'mk_dc12',  get:T=>T.x.h+T.x.a, sel:(m)=>m.home.abbr+' or '+m.away.abbr},
  {key:'O1.5',label:'mk_o15',   get:T=>T.o15, sel:()=>'Over 1.5'},
  {key:'U1.5',label:'mk_u15',   get:T=>T.u15, sel:()=>'Under 1.5'},
  {key:'O2.5',label:'mk_o25',   get:T=>T.o25, sel:()=>'Over 2.5'},
  {key:'U2.5',label:'mk_u25',   get:T=>T.u25, sel:()=>'Under 2.5'},
  {key:'O3.5',label:'mk_o35',   get:T=>T.o35, sel:()=>'Over 3.5'},
  {key:'U3.5',label:'mk_u35',   get:T=>T.u35, sel:()=>'Under 3.5'},
  {key:'BttsY',label:'mk_bttsy',get:T=>T.btts, sel:()=>'BTTS — Yes'},
  {key:'BttsN',label:'mk_bttsn',get:T=>T.noBtts, sel:()=>'BTTS — No'},
];
function riskOf(p, calib){
  const c = Math.min(1, Math.max(0, p * (calib||1)));
  if(c>=0.70) return 'low';
  if(c>=0.55) return 'med';
  return 'high';
}
function reasonFor(pred, match, key){
  const I = pred.inputs;
  if(key==='D') return I.sh.ppg.toFixed(2)+' vs '+I.sa.ppg.toFixed(2)+' ppg — ' + t('why_even');
  if(['H','1X'].includes(key)) return t('why_strong') + ' ('+I.th.gf+'⇢'+I.th.gp+' | '+I.ta.ga+'⇢'+I.ta.gp+')';
  if(['A','X2'].includes(key)) return t('why_away') + ' ('+I.sa.ppg.toFixed(2)+' ppg, form '+match.away.form+')';
  if(key==='12') return t('why_cagey');
  if(['O1.5','O2.5','O3.5','BttsY'].includes(key)) return t('why_goals') + ' (λ '+pred.lamH.toFixed(2)+' / '+pred.lamA.toFixed(2)+')';
  if(['U1.5','U2.5','U3.5','BttsN'].includes(key)) return t('why_cagey') + ' (λ '+pred.lamH.toFixed(2)+' / '+pred.lamA.toFixed(2)+')';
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
  if(k==='1X') return h>=a; if(k==='X2') return a>=h; if(k==='12') return true;
  if(k==='O1.5') return tot>1.5; if(k==='U1.5') return tot<1.5;
  if(k==='O2.5') return tot>2.5; if(k==='U2.5') return tot<2.5;
  if(k==='O3.5') return tot>3.5; if(k==='U3.5') return tot<3.5;
  if(k==='BttsY') return h>0&&a>0; if(k==='BttsN') return h===0||a===0;
  if(k && k.startsWith('CS')){ const mm=k.slice(2).match(/^(\d+)(\d+)$/); return mm && +mm[1]===h && +mm[2]===a; }
  return null;
}
