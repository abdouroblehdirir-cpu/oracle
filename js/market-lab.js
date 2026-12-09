/* ORACLE Intelligence Studio — fixture-level model dispersion and market audit.
   Uses only current ORACLE model outputs and the existing verified odds snapshot.
   No synthetic quotes, sample sizes, historical movements or performance claims. */
function marketLabProbability(model){
  if(model && model.M && typeof matrixTotals==='function'){
    const t=matrixTotals(model.M);
    return t && [t.h,t.d,t.a].every(Number.isFinite) ? {h:t.h,d:t.d,a:t.a} : null;
  }
  const x=model && model.x12;
  return x && [x.h,x.d,x.a].every(Number.isFinite) ? x : null;
}
function marketLabStats(values){
  const xs=values.filter(Number.isFinite);
  if(!xs.length) return null;
  const mean=xs.reduce((a,b)=>a+b,0)/xs.length;
  const variance=xs.reduce((a,b)=>a+(b-mean)*(b-mean),0)/xs.length;
  return {n:xs.length,mean,min:Math.min(...xs),max:Math.max(...xs),sd:Math.sqrt(variance)};
}
function marketLabPct(v){return Number.isFinite(v)?(v*100).toFixed(1)+'%':'—';}
function renderMarketLab(){
  const el=document.getElementById('v-marketlab'); if(!el)return;
  const eligible=S.matches.filter(m=>S.preds[m.id]&&Array.isArray(S.preds[m.id].models)&&S.preds[m.id].models.length);
  if(!eligible.length){
    el.innerHTML='<h2 class="sec">ORACLE Market Lab</h2><div class="glass empty">No fixture currently has a complete model output. Market comparisons will appear when verified fixture inputs are available.</div>';
    return;
  }
  if(!S.marketLabMatch || !eligible.some(m=>m.id===S.marketLabMatch)) S.marketLabMatch=eligible[0].id;
  const m=eligible.find(x=>x.id===S.marketLabMatch), p=S.preds[m.id], models=p.models;
  const rows=models.map(mo=>({model:mo,prob:marketLabProbability(mo)})).filter(x=>x.prob);
  const outcomes=[['HOME','h'],['DRAW','d'],['AWAY','a']];
  const dispersion=outcomes.map(([label,key])=>{
    const s=marketLabStats(rows.map(x=>x.prob[key]));
    return s?{label,...s}:null;
  }).filter(Boolean);
  const consensus=p.x12||{};
  const modelBody=dispersion.map(s=>'<tr><td><b>'+s.label+'</b></td><td class="num">'+marketLabPct(consensus[s.label==='HOME'?'h':s.label==='DRAW'?'d':'a'])+'</td><td class="num">'+marketLabPct(s.min)+' – '+marketLabPct(s.max)+'</td><td class="num">'+(s.sd*100).toFixed(2)+' pp</td><td class="num">'+s.n+'/'+models.length+'</td></tr>').join('');
  const marketRows=(S.markets[m.id]||[]).filter(x=>!String(x.key).startsWith('CS'));
  const marketBody=marketRows.map(x=>{
    const w=Math.max(0,Math.min(100,x.p*100));
    return '<tr><td><b>'+esc(x.key)+'</b></td><td>'+esc(x.sel)+'</td><td class="num">'+marketLabPct(x.p)+'</td><td><div class="mlab-track"><i style="width:'+w.toFixed(1)+'%"></i></div></td><td class="num">'+(Number.isFinite(x.fair)?x.fair.toFixed(2):'—')+'</td></tr>';
  }).join('');
  const selected='<select class="sel mlab-select" aria-label="Select fixture for model comparison" onchange="S.marketLabMatch=this.value;renderMarketLab()">'+eligible.map(x=>'<option value="'+esc(x.id)+'"'+(x.id===m.id?' selected':'')+'>'+esc(x.home.name+' vs '+x.away.name+' · '+x.leagueName)+'</option>').join('')+'</select>';
  el.innerHTML='<div class="mlab-head"><div><p class="eyebrow">ORACLE INTELLIGENCE STUDIO · EAT / UTC+3</p><h2 class="sec">Market Lab</h2><p class="note">Inspect the spread between model outputs, the current ensemble market estimates, and any verified bookmaker snapshot available for this fixture.</p></div>'+selected+'</div>'
    +'<div class="glass panel mlab-fixture"><div><span class="tag cy">'+esc(m.leagueName)+'</span><h3>'+esc(m.home.name)+' <span>vs</span> '+esc(m.away.name)+'</h3><p class="note">'+esc(eatDateTime(m.kickoff))+' · '+esc(stLabel(m))+'</p></div><div class="mlab-modelcount"><b>'+rows.length+'/'+models.length+'</b><span>MODEL OUTPUTS</span></div></div>'
    +'<div class="glass panel"><h3 class="sub">1X2 model dispersion</h3><p class="note">Range and population standard deviation across the available model configurations. A wider spread means greater model disagreement; it is not a calibrated confidence interval.</p><div class="tablewrap"><table class="tbl"><thead><tr><th>Outcome</th><th class="num">Ensemble</th><th class="num">Model range</th><th class="num">Std. dev.</th><th class="num">Coverage</th></tr></thead><tbody>'+modelBody+'</tbody></table></div></div>'
    +'<div class="glass panel"><h3 class="sub">Available market estimates</h3><p class="note">These are ORACLE ensemble estimates for this fixture. Fair odds are the reciprocal of the unadjusted probability; they are not bookmaker prices or a value recommendation.</p><div class="tablewrap"><table class="tbl"><thead><tr><th>Market</th><th>Selection</th><th class="num">Estimate</th><th>Probability</th><th class="num">Fair odds</th></tr></thead><tbody>'+marketBody+'</tbody></table></div></div>'
    +'<div class="glass panel"><h3 class="sub">Verified bookmaker snapshot</h3>'+(typeof renderOddsPanel==='function'?renderOddsPanel(m):'<p class="note">Odds module unavailable.</p>')+'</div>'
    +'<p class="note mlab-foot">Integrity note: model agreement is not independent evidence. Missing prices, timestamps, historical quote movements and market-specific validation samples are deliberately left unavailable rather than inferred.</p>';
}
