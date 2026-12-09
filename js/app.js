/* ============ ORACLE 5D — application ============ */
const S = {
  view:'dashboard', date: todayUTC(), matches:[], byId:{}, preds:{}, markets:{},
  standings:{}, loading:false, lastUpdate:null, liveCount:0,
  acca: o5dStorageJSON('o5d.acca',[]),
  savedAccas: o5dStorageJSON('o5d.accasaved',[]),
  audit: o5dStorageJSON('o5d.audit',{picks:{},stats:{n:0,hits:0,sumP:0,brier:0}}),
  calib: parseFloat(o5dStorageGet('o5d.calib','1')) || 1,
  news:[], bt:null, filters:{league:'all',risk:'all',fav:false,state:'all',sort:'kickoff',q:''}, newsLoaded:false,
  serverAudit:null, serverVault:null, _arch:{},
  statsReady:false, statsLeague:'all', statSort:{key:'pts',dir:-1},
  mxLeague:'all', mxSort:'H', intelTab:'models', _autoAccas:[],
  favs: o5dStorageJSON('o5d.favs',{})
};
// Recover safely from older or partially written browser-local state.
// Never erase saved selections: normalize only the structures the renderer requires.
S.acca = Array.isArray(S.acca) ? S.acca : [];
S.savedAccas = Array.isArray(S.savedAccas) ? S.savedAccas.filter(x=>x&&Array.isArray(x.legs)) : [];
S.audit = S.audit && typeof S.audit==='object' && !Array.isArray(S.audit) ? S.audit : {};
S.audit.picks = S.audit.picks && typeof S.audit.picks==='object' && !Array.isArray(S.audit.picks) ? S.audit.picks : {};
S.audit.stats = S.audit.stats && typeof S.audit.stats==='object' ? S.audit.stats : {};
['n','hits','sumP','brier'].forEach(k=>{ const n=Number(S.audit.stats[k]); S.audit.stats[k]=Number.isFinite(n)&&n>=0?n:0; });
S.favs = S.favs && typeof S.favs==='object' && !Array.isArray(S.favs) ? S.favs : {};
function saveAudit(){ o5dStorageSet('o5d.audit', JSON.stringify(S.audit)); }
function saveCalib(){ o5dStorageSet('o5d.calib', String(S.calib)); }
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function pct(p, adj){ const v=Math.min(1,Math.max(0,p*(adj?S.calib:1))); return Math.round(v*100)+'%'; }
function pctn(p){ return Math.round(p*100); }
const PAGE_OF = {dashboard:'dashboard',picks:'picks',performance:'performance',intel:'intel',research:'research',marketlab:'intel',matches:'picks',acca:'picks',tracker:'dashboard',news:'intel',models:'intel',stats:'intel',matrix:'intel',audit:'performance'};
function go(v, options={}){
  const requested=PAGE_OF[v]?v:'dashboard';
  const page=PAGE_OF[requested];
  if(page==='intel'&&requested!=='intel')S.intelTab=requested;
  S.view=page;
  if(!options.skipHistory){
    const url=new URL(location.href);
    url.searchParams.set('view',requested);
    history.pushState({oracleView:requested},'',url.pathname+url.search+url.hash);
  }
  document.querySelectorAll('#nav button').forEach(b=>{const active=b.dataset.v===page;b.classList.toggle('on',active);if(active)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
  document.querySelectorAll('.page').forEach(el=>el.classList.toggle('on',el.id==='pg-'+page));
  renderAll();
  window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'});
}
window.addEventListener('popstate',()=>{
  const requested=new URLSearchParams(location.search).get('view')||'dashboard';
  go(requested,{skipHistory:true});
});
const VIEW_TITLE = {dashboard:'nav_overview',picks:'nav_fixtures',performance:'nav_performance',intel:'nav_intelligence',research:'nav_research',marketlab:'nav_intelligence'};
function renderAll(){ applyLang(); renderView(); renderClock(); syncTitle(); footStatus(); }
function syncTitle(){
  try{ document.title = 'ORACLE 5D — '+t(VIEW_TITLE[S.view] || 'nav_overview'); }catch(e){}
}

/* ================= data pipeline ================= */
async function loadServerAudit(){
  try{
    const r = await fetch('data/audit.json');
    if(r.ok) S.serverAudit = await r.json();
  }catch(e){ /* no server archive yet */ }
  try{ const v=await fetch('data/vault/latest-verification.json',{cache:'no-store'}); if(v.ok) S.serverVault=await v.json(); }catch(e){ /* evidence vault report unavailable */ }
  const dates = [...new Set(S.savedAccas.flatMap(a=>a.legs.map(l=>l.date)))];
  await Promise.all(dates.map(async d=>{
    if(S._arch[d]) return;
    try{
      const r2 = await fetch('data/archive-'+d+'.json');
      if(r2.ok){ const j = await r2.json(); S._arch[d] = {}; j.matches.forEach(m=>{ S._arch[d][m.id]=m; }); }
    }catch(e){ /* archive not generated yet */ }
  }));
  renderView();
}
async function loadAll(){
  S.loading = true;
  renderView();
  const progress = (d,n)=>{ const el=document.getElementById('loadProg'); if(el) el.textContent = t('autoscan')+' '+d+'/'+n+' '+t('leagues'); };
  let matches = [];
  try{ matches = await fetchAllFixtures(S.date, progress); }
  catch(e){ matches = []; }
  S.matches = matches;
  S.byId = {}; matches.forEach(m=>S.byId[m.id]=m);
  S.loading = false; S.lastUpdate = new Date();
  S.liveCount = matches.filter(m=>m.state==='in').length;
  if(typeof loadOddsSnapshot==='function') await loadOddsSnapshot();

  const season = currentSeasonYear();
  const leaguesWith = [...new Set(matches.map(m=>m.league))];
  await Promise.all(leaguesWith.map(async lg=>{
    let rows = [];
    try{ rows = await fetchStandings(lg, season); }catch(e){}
    if(!rows.length){ try{ rows = await fetchStandings(lg, season-1); }catch(e){} }
    S.standings[lg] = rows;
  }));
  let okLeagues = leaguesWith.filter(lg=>(S.standings[lg]||[]).length).length;
  let fbUsed = false;
  if(okLeagues < leaguesWith.length){
    try{
      const r = await fetch('data/standings.json', {cache:'no-store'});
      if(r.ok){
        const snap = await r.json();
        if(snap && snap.tables){
          leaguesWith.forEach(lg=>{
            if(!(S.standings[lg]||[]).length && Array.isArray(snap.tables[lg]) && snap.tables[lg].length){
              S.standings[lg] = snap.tables[lg]; fbUsed = true;
            }
          });
        }
      }
    }catch(e){ /* standings snapshot unavailable */ }
    okLeagues = leaguesWith.filter(lg=>(S.standings[lg]||[]).length).length;
  }
  S.standingsHealth = { ok: okLeagues, total: leaguesWith.length, fallback: fbUsed };

  matches.forEach(m=>{
    try{
      const rows = S.standings[m.league] || [];
      const p = predictMatch(m, rows);
      if(p){ S.preds[m.id] = p; S.markets[m.id] = buildMarkets(p, m, S.calib); }
    }catch(e){ /* one malformed match must not kill the board */ }
  });
  try{ archiveTodayPicks(); }catch(e){}
  if(S.date.getTime()===todayUTC().getTime()){ try{ auditPast(2); }catch(e){} }
  S.newsLoaded = false; // Rebuild the news shortlist against the refreshed daily picks.
  renderAll();
  try{
    const mp = new URLSearchParams(location.search).get('match');
    if(mp && S.byId[mp] && !document.getElementById('modal').classList.contains('on')) openMatch(mp);
  }catch(e){}
}
function pushRecent(mid){
  try{
    let ids = JSON.parse(o5dStorageGet('o5d.recent','[]'));
    if(!Array.isArray(ids)) ids = [];
    ids = [mid].concat(ids.filter(x=>x!==mid)).slice(0,8);
    o5dStorageSet('o5d.recent', JSON.stringify(ids));
  }catch(e){}
}
function recentStrip(){
  let ids = [];
  try{ ids = JSON.parse(o5dStorageGet('o5d.recent','[]')); }catch(e){}
  ids = (Array.isArray(ids)?ids:[]).filter(id=>S.byId[id]).slice(0,6);
  if(ids.length<2) return '';
  return '<h2 class="sec">'+t('rc_title')+'</h2><div class="recent-strip" data-rv>'
  + ids.map(id=>{ const m=S.byId[id]; return '<span class="chip rc-chip" onclick="openMatch(\''+id+'\')">'+esc(m.home.abbr||m.home.name)+' \u2013 '+esc(m.away.abbr||m.away.name)+'</span>'; }).join('')
  + '</div>';
}
function setMatchParam(mid){
  try{
    const u = new URL(location.href);
    if(mid) u.searchParams.set('match', mid); else u.searchParams.delete('match');
    const q = u.searchParams.toString();
    history.replaceState({}, '', u.pathname + (q ? '?'+q : '') + u.hash);
  }catch(e){}
}
function shareMatch(mid){
  const m = S.byId[mid], b = bestPick(mid);
  if(!m) return;
  const url = location.href.split('#')[0];
  const txt = 'ORACLE 5D \u2014 '+m.home.name+' v '+m.away.name+' ('+m.leagueName+')'+(b?': '+b.sel+' \u00b7 '+pct(b.p,true):'');
  if(navigator.share){ navigator.share({title:'ORACLE 5D', text:txt, url}).catch(()=>{}); }
  else if(navigator.clipboard){ navigator.clipboard.writeText(txt+' \u2192 '+url).then(()=>toast('\u2713 '+t('copied'))).catch(()=>{}); }
}
function bestPick(mid){
  const mk = S.markets[mid];
  return mk && mk.length ? mk[0] : null;
}
/* ---- self-archiving audit trail ---- */
function archiveTodayPicks(){
  const d = ymd(S.date);
  const existing = new Set((S.audit.picks[d]||[]).map(p=>p.id));
  const add = [];
  S.matches.forEach(m=>{
    if(m.completed) return;
    const b = bestPick(m.id);
    if(b && b.p>=0.5){
      const id = d+'-'+m.id+'-'+b.key;
      if(!existing.has(id)){
        add.push({id, date:d, matchId:m.id, league:m.league, matchName:m.home.abbr+' v '+m.away.abbr,
          home:m.home.name, away:m.away.name, key:b.key, label:b.label, sel:b.sel, p:b.p});
      }
    }
  });
  if(add.length){ S.audit.picks[d] = (S.audit.picks[d]||[]).concat(add); saveAudit(); }
}
async function auditPast(daysBack){
  const stats = S.audit.stats;
  let changed = false;
  for(let i=1;i<=daysBack;i++){
    const dObj = addDays(todayUTC(), -i), d = ymd(dObj);
    const picks = S.audit.picks[d] || [];
    if(!picks.length) continue;
    let boards;
    try{ boards = await fetchAllFixtures(dObj); }catch(e){ continue; }
    const bById = {}; boards.forEach(m=>bById[m.id]=m);
    picks.forEach(p=>{
      if(p.resolved!=null) return;
      const r = resolvePick(p, bById[p.matchId]);
      if(r!=null){ p.resolved = r; changed = true;
        stats.n++; stats.hits += r?1:0; stats.sumP += p.p; stats.brier += Math.pow(p.p-(r?1:0),2);
      }
    });
  }
  if(changed){
    if(stats.n >= 10){
      const hitRate = stats.hits/stats.n, meanP = stats.sumP/stats.n;
      S.calib = Math.min(1.1, Math.max(0.9, 1 + (hitRate-meanP)*0.5));
      saveCalib();
    }
    saveAudit(); renderAll();
  }
}
/* ---- live rolling backtest over real completed fixtures ---- */
async function runBacktest(){
 const perMarket={},rows=[];let n=0,hits=0,sumP=0,skippedRetro=0;
 for(let i=1;i<=2;i++){
  const dObj=addDays(todayUTC(),-i),d=ymd(dObj);let archive;
  try{const r=await fetch('data/archive-'+d+'.json',{cache:'no-store'});if(!r.ok)continue;archive=await r.json();}catch(e){continue;}
  if(archive.retro){skippedRetro++;continue;}
  let results=[];try{results=await fetchAllFixtures(dObj);}catch(e){continue;}
  const byId={};results.forEach(m=>byId[String(m.id)]=m);
  for(const saved of (archive.matches||[])){
   if(!saved.pick)continue;const result=byId[String(saved.id)];if(!result||!result.completed)continue;
   const hit=resolvePick(saved.pick,result);if(hit==null)continue;
   n++;hits+=hit?1:0;sumP+=saved.pick.p;
   const k=saved.pick.key,g=['H','D','A'].includes(k)?'1X2':['1X','X2','12'].includes(k)?'DC':k.startsWith('Btts')?'BTTS':k.includes('.')?'O/U':'Other';
   perMarket[g]=perMarket[g]||{n:0,h:0};perMarket[g].n++;perMarket[g].h+=hit?1:0;
   rows.push({d,match:saved.home.name+' '+result.home.score+'-'+result.away.score+' '+saved.away.name,league:saved.league,key:k,label:k,sel:saved.pick.sel,p:saved.pick.p,hit});
  }
 }
 S.bt={n,hits,rate:n?hits/n:null,meanP:n?sumP/n:null,perMarket,rows:rows.slice(0,60),skippedRetro,source:'prospective-archives-only'};renderView();
}

/* ================= render: shell ================= */
function renderClock(){
  const el = document.getElementById('utcClock');
  if(el){ const p=eatParts(new Date()); el.textContent=p.hour+':'+p.minute+' EAT · UTC+3'; }
}
function riskChip(r){ return '<span class="riskchip risk '+r+'">'+t('r_'+ (r==='low'?'low':r==='med'?'med':'high'))+'</span>'; }
function skels(n){ let s=''; for(let i=0;i<n;i++) s+='<div class="skel"></div>'; return s; }
function renderResearchHub(){
  const el=document.getElementById('v-research');if(!el)return;
  el.innerHTML='<div class="research-head"><div><p class="eyebrow">ORACLE RESEARCH NETWORK · EAT / UTC+3</p><h2 class="sec">Research &amp; Verification</h2><p class="note">Independent evidence tools for inspecting archived forecasts, understanding the methodology, comparing outcomes and studying performance across dates.</p></div><span class="tag cy">EVIDENCE WORKSPACE</span></div>'
  +'<div class="research-grid">'
  +'<a class="glass research-card lift" href="guide/"><span class="research-icon">⌘</span><span class="research-kicker">01 / ONBOARDING</span><h3>Platform Guide</h3><p>Learn the fastest route through daily fixtures, performance, intelligence and evidence tools.</p><span class="research-link">OPEN PLATFORM GUIDE ↗</span></a>'
  +'<a class="glass research-card lift" href="methodology/"><span class="research-icon">∑</span><span class="research-kicker">02 / GOVERNANCE</span><h3>Methodology &amp; Evidence Standards</h3><p>Understand forecast probabilities, model families, price eligibility, calibration and sample-size safeguards.</p><span class="research-link">READ METHODOLOGY ↗</span></a>'
  +'<a class="glass research-card research-card-next" href="execution/"><span class="research-icon">◈</span><span class="research-kicker">03 / INTEGRITY CONTROL</span><h3>Forecast Integrity &amp; Execution Audit</h3><p>Inspect quote provenance, timestamp eligibility, duplicate/conflict signals and bookmaker coverage.</p><span class="research-link">OPEN EXECUTION AUDIT ↗</span></a>'
  +'<a class="glass research-card lift" href="verify/"><span class="research-icon">⌁</span><span class="research-kicker">04 / PROVENANCE</span><h3>Public Forecast Verification</h3><p>Inspect archived forecast records, timestamps and SHA-256 provenance fingerprints.</p><span class="research-link">OPEN VERIFICATION ↗</span></a>'
  +'<a class="glass research-card lift" href="compare/"><span class="research-icon">⇄</span><span class="research-kicker">05 / ACCOUNTABILITY</span><h3>Forecast Accountability</h3><p>Compare archived forecasts with settled outcomes and review market-level calibration.</p><span class="research-link">OPEN COMPARISON ↗</span></a>'
  +'<a class="glass research-card lift" href="history/"><span class="research-icon">⌗</span><span class="research-kicker">06 / LONGITUDINAL</span><h3>Historical Research Lab</h3><p>Explore cross-date market performance, calibration, baselines and evidence coverage.</p><span class="research-link">OPEN RESEARCH LAB ↗</span></a>'
  +'</div>'
  + researchFAQ()
  +'<div class="glass panel research-method"><h3 class="sub">Evidence before interpretation</h3><p class="note">ORACLE separates prospective forecasts, retrieved outcomes and archived bookmaker quotes. A missing quote remains missing; later market prices are not backfilled as if they were available at forecast time. Sample size, data provenance and market definitions must be reviewed before interpreting performance.</p><div class="research-actions"><button class="btn" onclick="go(\'performance\')">OPEN PERFORMANCE CENTRE</button><button class="btn ghost" onclick="go(\'intel\')">EXPLORE INTELLIGENCE</button></div></div>';
}
function researchFAQ(){
  const qa = [
    ['faq_1q','faq_1a'],['faq_2q','faq_2a'],['faq_3q','faq_3a'],
    ['faq_4q','faq_4a'],['faq_5q','faq_5a']
  ];
  return '<h2 class="sec" data-rv>'+t('faq_t')+'</h2><div class="research-faq" data-rv>'
  + qa.map((x,i)=>'<details class="glass lift faq-item"'+(i===0?' open':'')+'><summary>'+t(x[0])+'</summary><p class="note">'+t(x[1])+'</p></details>').join('')
  + '</div>';
}
function renderView(){
  if(S.view==='dashboard') renderDashboard();
  else if(S.view==='picks') renderPicks();
  else if(S.view==='performance') renderAudit();
  else if(S.view==='intel') renderIntel();
  else if(S.view==='research') renderResearchHub();
  revealScan();
}
/* ================= page 1 · fixtures & picks ================= */
function renderPicks(){
  renderAccasOfDay();
  renderMatches();
  renderAcca();
}
function autoAccas(){
  const cands = [];
  S.matches.forEach(m=>{ if(m.state==='post') return;
    (S.markets[m.id]||[]).forEach(b=>{ if(b.risk!=='high' && b.p>=0.5) cands.push({m,b}); });
  });
  cands.sort((a,b)=>b.b.p-a.b.p);
  const perMatch = {};
  const pool = cands.filter(c=>{ perMatch[c.m.id]=(perMatch[c.m.id]||0)+1; return perMatch[c.m.id]<=2; });
  const used = new Set();
  const take = (fl,n)=>{ const out=[];
    for(const c of pool){ if(out.length>=n) break;
      if(used.has(c.m.id+'-'+c.b.key) || !fl(c)) continue;
      out.push(c); used.add(c.m.id+'-'+c.b.key); }
    return out; };
  const mk = arr=>arr.map(({m,b})=>({id:m.id+'-'+b.key, matchId:m.id, date:ymd(S.date),
    matchName:m.home.abbr+' v '+m.away.abbr, home:m.home.name, away:m.away.name, league:m.league,
    key:b.key, label:b.label, sel:b.sel, p:b.p}));
  const topUp = (arr,n)=>{ if(arr.length>=n) return arr;
    for(const c of cands){ if(arr.length>=n) break;
      if(arr.some(x=>x.m.id===c.m.id && x.b.key===c.b.key) || used.has(c.m.id+'-'+c.b.key)) continue;
      arr.push(c); used.add(c.m.id+'-'+c.b.key); }
    return arr; };
  let a1 = take(c=>c.b.risk==='low',5); if(a1.length<5) a1 = a1.concat(take(c=>c.b.p>=0.65, 5-a1.length)); a1 = topUp(a1,5);
  let a2 = take(c=>c.b.risk!=='high',5); if(a2.length<5) a2 = a2.concat(take(()=>true, 5-a2.length)); a2 = topUp(a2,5);
  const a3 = take(()=>true,5); a3.splice(5);
  return [
    {id:'auto1', name:t('aod_safest'),   legs:mk(a1)},
    {id:'auto2', name:t('aod_balanced'), legs:mk(a2)},
    {id:'auto3', name:t('aod_value'),    legs:mk(a3)}
  ].filter(a=>a.legs.length>=5);
}
function renderAccasOfDay(){
  const el = document.getElementById('v-accas'); if(!el) return;
  if(S.loading || !S.matches.length){ el.innerHTML=''; S._autoAccas=[]; return; }
  const accas = autoAccas();
  S._autoAccas = accas;
  el.innerHTML = '<h2 class="sec">'+t('aod_title')+'</h2><p class="note" style="margin-bottom:12px">'+t('aod_sub')+'</p>'
  + (accas.length? '<div class="grid3">'+accas.map(a=>{
      const st = accaStats(a.legs);
      return '<div class="glass panel acca-card"><div class="aod-head"><h4 class="sub" style="margin:0">'+esc(a.name)+'</h4>'+riskChip(st.risk)+'</div>'
      + '<div class="aod-nums">'
      + '<div><span class="k">'+t('acca_legs')+'</span><b>'+a.legs.length+'</b></div>'
      + '<div><span class="k">'+t('acca_prob')+'</span><b>'+pct(st.p,true)+'</b></div>'
      + '<div><span class="k">'+t('acca_odds')+'</span><b>'+st.fair.toFixed(2)+'</b></div></div>'
      + a.legs.map(l=>'<div class="acca-leg"><span class="tag">'+esc(l.matchName)+'</span><b>'+esc(l.sel)+'</b><span class="mpc">'+pct(l.p,true)+'</span></div>').join('')
      + '<button class="btn" style="width:100%;margin-top:10px" onclick="loadAutoAcca(\''+a.id+'\')">\u21e9 '+t('aod_load')+'</button></div>';
    }).join('')+'</div>' : '<div class="glass empty"><div class="ic">\ud83e\uddee</div>\u2014</div>');
}
function loadAutoAcca(id){
  const a = (S._autoAccas||[]).find(x=>x.id===id); if(!a) return;
  S.acca = a.legs.map(l=>({...l}));
  o5dStorageSet('o5d.acca', JSON.stringify(S.acca));
  toast('\u2713 '+t('aod_loaded'));
  renderPicks();
}
/* ================= page 2 · intelligence ================= */
function renderIntel(){
  const tabs = [['models','nav_models'],['marketlab','MARKET LAB'],['stats','nav_stats'],['matrix','nav_matrix'],['news','tab_news']];
  const bar = document.getElementById('intelTabs');
  if(bar) bar.innerHTML = tabs.map(x=>'<button class="itab'+(S.intelTab===x[0]?' on':'')+'" onclick="go(\''+x[0]+'\')">'+t(x[1])+'</button>').join('');
  ['models','marketlab','stats','matrix','news'].forEach(p=>{
    const el = document.getElementById('v-'+p); if(!el) return;
    el.classList.toggle('on', p===S.intelTab);
  });
  if(S.intelTab==='models') renderModels();
  else if(S.intelTab==='marketlab') renderMarketLab();
  else if(S.intelTab==='stats') renderStats();
  else if(S.intelTab==='matrix') renderMatrix();
  else renderNews();
}

/* ================= dashboard ================= */
function argmax3(o){ return (o.h>=o.d && o.h>=o.a) ? 'H' : (o.a>=o.d ? 'A' : 'D'); }
function consensusOf(mid){
  const p = S.preds[mid]; if(!p || !p.models) return null;
  const top = argmax3(p.x12); let n = 0;
  p.models.forEach(mo=>{ const pr = mo.M ? matrixTotals(mo.M) : mo.x12; if(argmax3(pr)===top) n++; });
  return {n, total:p.models.length};
}
function agreeChip(mid){
  const c = consensusOf(mid); if(!c) return '';
  const pctv = Math.round(c.n/c.total*100);
  return '<span class="agree aring '+(c.n>=18?'hot':c.n>=12?'':'dim')+'" style="--pct:'+pctv+'" title="'+c.n+'/'+c.total+' '+t('agree_sub')+'"><b>'+c.n+'</b><small>/'+c.total+'</small></span>';
}
function animateStats(){
  if(typeof requestAnimationFrame==='undefined') return;
  document.querySelectorAll('.stat .v').forEach(el=>{
    if(el.dataset.an) return; el.dataset.an = '1';
    const m = (el.textContent||'').match(/^(\d+(?:\.\d+)?)(.*)$/); if(!m) return;
    const end = parseFloat(m[1]), suf = m[2], dec = (m[1].split('.')[1]||'').length;
    const t0 = performance.now(), D = 550;
    const step = t=>{ const k = Math.min(1,(t-t0)/D), e = 1-Math.pow(1-k,3);
      el.textContent = (end*e).toFixed(dec)+suf;
      if(k<1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  });
}
let _rvObs = null;
function revealScan(){
  let els;
  try{ els = document.querySelectorAll('[data-rv]:not(.rvin)'); }catch(e){ return; }
  if(!els || !els.length) return;
  if(typeof IntersectionObserver!=='function'){
    els.forEach(el=>{ if(el.classList) el.classList.add('rvin'); }); return;
  }
  if(!_rvObs){
    _rvObs = new IntersectionObserver(es=>{ es.forEach(e=>{ if(e.isIntersecting){ e.target.classList.add('rvin'); _rvObs.unobserve(e.target); } }); },{threshold:.08});
  }
  let vh = 900; try{ vh = window.innerHeight||900; }catch(e){}
  els.forEach(el=>{
    if(!el.classList) return;
    let top = 0; try{ const r = el.getBoundingClientRect(); top = r ? r.top : 0; }catch(e){}
    if(top < vh*0.92) el.classList.add('rvin'); else _rvObs.observe(el);
  });
}
function resultsStrip(){
  const done = S.matches.filter(m=>m.state==='post' && m.completed)
    .map(m=>{ const b = bestPick(m.id); if(!b) return null; const hit = resolvePick(b, m); return hit==null ? null : {m, b, hit}; })
    .filter(Boolean).slice(0,4);
  if(!done.length) return '';
  return deckH('06', 'd_results')+'<div class="grid3 res-grid">'
  + done.map(({m,b,hit})=>'<div class="glass lift res-card '+(hit?'win':'lose')+'" onclick="openMatch(\''+m.id+'\')">'
    + '<div class="rc-top"><span class="tag">'+esc(m.leagueName)+'</span>'+(hit?'<span class="hit">✓ '+t('hits')+'</span>':'<span class="miss">✗</span>')+'</div>'
    + '<div class="rc-teams"><span>'+esc(m.home.abbr||m.home.name)+'</span><b class="rc-score">'+esc(m.home.score)+'–'+esc(m.away.score)+'</b><span>'+esc(m.away.abbr||m.away.name)+'</span></div>'
    + '<div class="rc-pick">'+esc(b.sel)+' · '+pct(b.p,true)+'</div></div>').join('')+'</div>';
}
function matchCard(m, compact){
  const b = bestPick(m.id);
  const live = m.state==='in';
  const estimate = b ? Math.max(0,Math.min(100,Math.round(b.p*S.calib*100))) : 0;
  const state = m.state==='in' ? 'live' : m.state==='post' ? 'finished' : 'upcoming';
  return '<div class="glass lift mcard'+(live?' live':'')+'" data-state="'+state+'"'+(b?' data-risk="'+esc(b.risk)+'"':'')+' onclick="openMatch(\''+m.id+'\')">'
    + '<div class="lg"><span class="dot"></span>'+esc(m.flag+' '+m.leagueName)+(m.headline?'<span class="mcard-headline">'+esc(m.headline)+'</span>':'')+'</div>'
    + '<div class="teams">'
    + trow(m.home, live||m.completed)
    + trow(m.away, live||m.completed)
    + '</div>'
    + '<div class="meta"><span class="tm">'+hm(m.kickoff)+'</span>'+cdSpan(m)
    + '<span class="st '+m.state+'">'+stLabel(m)+'</span></div>'
    + (b ? '<div class="pickbar"><span class="lab">'+t('m_pick')+'</span><span class="sel">'+esc(b.sel)+'</span>'
        + '<span class="pp">'+pct(b.p,true)+'</span>'+riskChip(b.risk)+'</div>'
        + '<div class="mcard-estimate" role="group" aria-label="Calibrated model probability">'
        + '<div class="mcard-estimate-label"><span>MODEL ESTIMATE</span><b>'+pct(b.p,true)+'</b></div>'
        + '<div class="mcard-meter" role="progressbar" aria-label="Calibrated model probability" aria-valuemin="0" aria-valuemax="100" aria-valuenow="'+estimate+'"><span style="width:'+estimate+'%"></span></div>'
        + '<div class="mcard-estimate-foot"><span>Calibrated probability</span><span>Not a certainty</span></div></div>' : '')
    + (b ? '<div class="agree-row"><span class="lab">'+t('lb_title').split('—')[0].trim()+'</span>'+agreeChip(m.id)+'</div>' : '')
    + '</div>';
}
function trow(c, scored){
  const sc = c.score!=null && scored ? '<span class="sc'+(c.winner?' win':'')+'">'+esc(c.score)+'</span>' : '';
  return '<div class="trow"><img src="'+esc(c.logo)+'" alt="" loading="lazy" onerror="this.style.visibility=\'hidden\'">'
    + '<span class="nm">'+esc(c.name)+'</span>'+sc+'</div>';
}
function stLabel(m){
  if(m.state==='in') return t('status_in')+(m.clock?' '+m.clock:'');
  if(m.state==='post') return t('status_post')+' · '+m.detail;
  return hm(m.kickoff);
}
function eatParts(d){return Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Djibouti',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date(d)).filter(x=>x.type!=='literal').map(x=>[x.type,x.value]));}
function ymdEAT(d){const p=eatParts(d);return p.year+'-'+p.month+'-'+p.day;}
function eatDateTime(d){const p=eatParts(d);return p.year+'-'+p.month+'-'+p.day+' '+p.hour+':'+p.minute+':'+p.second+' EAT';}
function hm(d){return new Intl.DateTimeFormat(undefined,{timeZone:'Africa/Djibouti',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(d));}
function cdText(ts){
  let s = Math.floor((ts - Date.now())/1000);
  if(s <= 0) return null;
  const d = Math.floor(s/86400); s -= d*86400;
  const h = Math.floor(s/3600); s -= h*3600;
  const m = Math.floor(s/60); s -= m*60;
  if(d) return d+'d '+String(h).padStart(2,'0')+'h';
  if(h) return String(h).padStart(2,'0')+'h '+String(m).padStart(2,'0')+'m';
  return String(m).padStart(2,'0')+'m '+String(s).padStart(2,'0')+'s';
}
function cdSpan(m){ return m.state==='pre' && m.kickoff ? '<span class="mcd" data-cd="'+m.kickoff.getTime()+'">'+(cdText(m.kickoff.getTime())||'')+'</span>' : ''; }
function tickCountdowns(){
  document.querySelectorAll('[data-cd]').forEach(el=>{
    const txt = cdText(+el.dataset.cd);
    if(!txt) el.classList.add('gone'); else el.textContent = txt;
  });
}
setInterval(tickCountdowns, 1000);
function dataHealthHTML(){
  const fs = typeof O5D_FEED_STATUS!=='undefined' ? O5D_FEED_STATUS : null;
  const odds = typeof O5D_ODDS_SNAPSHOT!=='undefined' ? O5D_ODDS_SNAPSHOT : null;
  const attempted = fs ? Number(fs.attempted||0) : 0;
  const succeeded = fs ? Number(fs.succeeded||0) : 0;
  const failed = fs ? Number(fs.failed||0) : 0;
  const feedLabel = attempted ? (succeeded+'/'+attempted+' competition feeds OK · '+failed+' failed') : 'Fixture feed status pending';
  let oddsLabel = 'Odds snapshot unavailable';
  let oddsTone = 'var(--rd)';
  if(odds && odds.generatedAt){
    const ts = Date.parse(odds.generatedAt);
    if(Number.isFinite(ts)){
      const age = Math.max(0,Date.now()-ts);
      const ageText = typeof oddsAgeText==='function' ? oddsAgeText(age) : Math.floor(age/60000)+'m';
      const stale = age>60*60*1000;
      const aging = age>15*60*1000;
      oddsLabel = 'OddFeeds snapshot '+(stale?'STALE':aging?'AGING':'FRESH')+' · '+ageText+' old';
      oddsTone = stale?'var(--rd)':aging?'var(--gold)':'var(--gr)';
    }else{
      oddsLabel = 'OddFeeds snapshot timestamp invalid';
    }
  }
  const failedNames = fs && Array.isArray(fs.failures) && fs.failures.length
    ? ' · '+fs.failures.slice(0,3).map(x=>esc(x.league)).join(', ')
    : '';
  return '<div class="refresh-row" style="display:flex;flex-wrap:wrap;gap:8px 16px;margin-top:-6px">'
    + '<span>FEEDS · '+esc(feedLabel)+esc(failedNames)+'</span>'
    + '<span style="color:'+oddsTone+'">ODDS · '+esc(oddsLabel)+'</span>'
    + '<span class="note">Prices are historical snapshots; quote-level timestamps govern EV eligibility.</span>'
    + '</div>';
}
function serverMarketMetrics(){
  const rows = Object.values(S.serverAudit && S.serverAudit.marketStats || {})
    .filter(r=>Number.isFinite(Number(r.n)) && Number(r.n)>0);
  const n = rows.reduce((a,r)=>a+Number(r.n),0);
  if(!n) return null;
  return {
    n,
    hits: rows.reduce((a,r)=>a+Number(r.hits||0),0),
    brier: rows.reduce((a,r)=>a+Number(r.brier||0)*Number(r.n),0)/n,
    logLoss: rows.reduce((a,r)=>a+Number(r.logLoss||0)*Number(r.n),0)/n
  };
}
function renderDashboard(){
  const el = document.getElementById('v-dashboard');
  const total = S.matches.length;
  const live = S.matches.filter(m=>m.state==='in');
  const upcoming = S.matches.filter(m=>m.state==='pre').slice(0,6);
  const stats = S.audit.stats;
  const serverMetrics = serverMarketMetrics();
  const localMetrics = auditMetrics();
  const perfN = serverMetrics ? serverMetrics.n : stats.n;
  const perfHits = serverMetrics ? serverMetrics.hits : stats.hits;
  const hitRate = perfN ? (perfHits/perfN*100).toFixed(1)+'%' : '—';
  const perfBrier = serverMetrics ? serverMetrics.brier : localMetrics.brier;
  const perfLogLoss = serverMetrics ? serverMetrics.logLoss : localMetrics.logLoss;
  const safe=[], value=[];
  S.matches.forEach(m=>{
    const b = bestPick(m.id); if(!b) return;
    if(b.risk==='low') safe.push({m,b});
    else if(b.risk==='med') value.push({m,b});
  });
  safe.sort((a,b)=>b.b.p-a.b.p); value.sort((a,b)=>b.b.p-a.b.p);
  const riskDist = {low:safe.length, med:value.length, high:0};
  S.matches.forEach(m=>{ const b=bestPick(m.id); if(b&&b.risk==='high') riskDist.high++; });

  el.innerHTML =
  '<div class="hero5d"><div class="globe3d" aria-hidden="true"><i></i><i></i><i></i><i></i><i></i><b class="g3-core"></b></div><p class="hero-kicker"><span class="hk-dot" aria-hidden="true"></span>'+t('hero_kicker')+'</p><h2 class="hero-title">'+t('hero_title')+'</h2><p class="hero-sub">'+t('hero_sub')+'</p>'
  + '<div class="hero-dims" aria-hidden="true">'+dimsRail()+'</div>'
  + '<div class="hero-actions"><button class="btn" onclick="go(\'picks\')">EXPLORE FIXTURES <span aria-hidden="true">↗</span></button><button class="btn ghost" onclick="go(\'performance\')">VIEW PERFORMANCE <span aria-hidden="true">→</span></button></div>'
  + '<div class="hero-chips"><span class="tag gr">24 CONFIGURATIONS</span><span class="tag cy">'+O5D_LEAGUES.length+' '+t('leagues')+'</span><span class="tag">'+t('audit_title')+'</span><span class="tag pk">100% FREE</span></div>'
  + '<div class="trust-strip">'+[['🔓','tr_1'],['💸','tr_2'],['🔍','tr_3'],['🌐','tr_4']].map(x=>'<span class="tr-item"><i>'+x[0]+'</i>'+t(x[1])+'</span>').join('')+'</div>'
  + '<div class="hero-ed"><span class="ed-date">'+esc(ymdEAT(new Date()))+' \u00b7 EAT</span><span class="rotw"><b>'+t('rot_a')+'</b><b>'+t('rot_b').replace('{n}', String((serverMarketMetrics()||{}).n || auditMetrics().n || stats.n || 0))+'</b><b>'+t('rot_c')+'</b></span></div></div>'
  + deckH('01', 'dims_title')
  + '<p class="note" data-rv style="margin:-4px 0 12px">'+t('dims_sub')+'</p>'
  + '<div class="grid3 nx-dims" data-rv>'+dimsDeck()+'</div>'
  + deckH('02', 'dk_core', (S.loading?'':'<span class="tag gr">'+t('dk_online')+'</span>'))
  + '<div class="nx-core" data-rv>'
  + '<div class="hero">'
  + stat(t('s_fixtures'), total, O5D_LEAGUES.length+' '+t('leagues'))
  + stat(t('s_live'), S.liveCount, t('v_liveok')+' · ESPN')
  + stat(t('s_models'), 24, t('s_markets').replace(/^\D*/,MARKETS.length))
  + stat(t('s_hit'), hitRate, perfN?perfN+' settled markets':'No settled outcomes yet')
  + stat(t('mm_brier'), perfN?perfBrier.toFixed(3):'—', perfN?'Market-level · '+perfN+' outcomes':'Awaiting settled outcomes')
  + stat(t('mm_logloss'), perfN?perfLogLoss.toFixed(3):'—', perfN?'Market-level · '+perfN+' outcomes':'Awaiting settled outcomes')
  + '</div>'
  + tickerHTML()
  + '<div class="refresh-row"><span class="pulse-dot"></span>'+t('s_autoref')+': 60s '+t('nav_tracker').toLowerCase()+' / 5min fixtures'
  + ' · '+t('v_upd')+': '+(S.lastUpdate?hm(S.lastUpdate):t('c_never'))
  + (S.loading?' · <b id="loadProg">'+t('autoscan')+'…</b>':'')
  + (S.standingsHealth && S.standingsHealth.total && S.standingsHealth.ok<S.standingsHealth.total
      ? ' · '+t('st_standings')+': '+S.standingsHealth.ok+'/'+S.standingsHealth.total+(S.standingsHealth.fallback?' · snapshot':'') : '')+'</div>'
  + dataHealthHTML()
  + '</div>'
  + (S.loading ? skels(6) :
    (live.length? deckH('03', 'd_live')+'<div class="grid3">'+live.slice(0,6).map(m=>matchCard(m)).join('')+'</div>' : '')
  + deckH('04', 'd_picks')
  + '<div class="grid2" style="margin-bottom:14px" data-rv>'
  +   panelBoard(t('d_safe'), safe.slice(0,8), 'cy')
  +   panelBoard(t('d_value'), value.slice(0,8), '')
  + '</div>'
  + recentStrip()
  + spotlightPick()
  + resultsStrip()
  + deckH('07', 'dk_risk')
  + '<div class="grid2" data-rv>'
  +   '<div class="glass panel"><h4 class="sub">'+t('d_riskdist')+'</h4><canvas class="chart" id="riskDonut"></canvas>'
  +     '<div class="legend"><span><b>'+t('r_low')+'</b> ≥70%</span><span><b>'+t('r_med')+'</b> 55–69%</span><span><b>'+t('r_high')+'</b> &lt;55%</span></div></div>'
  +   '<div class="glass panel"><h4 class="sub">'+t('soon')+'</h4>'
  +     (upcoming.length? upcoming.map(m=>'<div class="mrow" style="cursor:pointer" onclick="openMatch(\''+m.id+'\')"><span class="mn">'+esc(hm(m.kickoff))+' · '+esc(m.leagueName)+'</span><span class="msel">'+esc(m.home.name)+' — '+esc(m.away.name)+'</span>'+cdSpan(m)+(bestPick(m.id)?'<span class="mpc">'+pct(bestPick(m.id).p,true)+'</span>':'')+'</div>').join('') : '<div class="empty"><div class="ic">🗓️</div>—</div>')
  +   '</div>'
  + '</div>'
  + deckH('08', 'news_title', '<button class="btn ghost" style="font-size:12px;padding:2px 10px" onclick="go(\'news\')">'+t('view_all')+' →</button>')+'<div id="dashNews">'+(S.news.length? newsList(4) : skels(3))+'</div>'
  + howItWorks()
  + '<div class="nx-disclaimer" data-rv><span class="nd-ic" aria-hidden="true">ⓘ</span><p class="note">'+t('disp_rule')+'</p></div>')
  + '<canvas id="dashTrigger" hidden></canvas>';
  S._riskSegs = [{label:t('r_low'),v:riskDist.low,c:'#00ffa3'},{label:t('r_med'),v:riskDist.med,c:'#ffb547'},{label:t('r_high'),v:riskDist.high,c:'#ff3d71'}];
  drawDonut('riskDonut', S._riskSegs);
  animateStats();
  revealScan();
  if(!S.newsLoaded){
    fetchNews(S.matches.filter(m=>m.state!=='post' && bestPick(m.id))).then(arts=>{ S.news=arts; S.newsLoaded=true;
      if(S.view==='dashboard'){ const dn=document.getElementById('dashNews'); if(dn) dn.innerHTML = newsList(4); }
      if(document.getElementById('modal').classList.contains('on') && S._lastMatch) openMatch(S._lastMatch);
    }).catch(()=>{});
  }
}
function spotlightPick(){
  const cands = [];
  S.matches.forEach(m=>{ if(m.state!=='pre') return; const b = bestPick(m.id); if(b && b.p>=0.7) cands.push({m,b}); });
  cands.sort((a,b)=>b.b.p-a.b.p);
  if(!cands.length) return '';
  const {m,b} = cands[0];
  const pctv = (b.p*100).toFixed(1);
  return deckH('05', 'sp_title')
  + '<div class="glass lift spotlight" data-rv onclick="openMatch(\''+m.id+'\')">'
  + '<div class="aring spot-ring" style="--pct:'+pctv+'"><b>'+pctv+'</b><small>%</small></div>'
  + '<div class="spot-main"><span class="tag cy">'+esc(m.flag+' '+m.leagueName)+'</span>'
  + '<div class="spot-teams">'+esc(m.home.name)+' <b>vs</b> '+esc(m.away.name)+'</div>'
  + '<div class="note">'+esc(hm(m.kickoff))+' EAT · '+cdSpan(m)+'</div></div>'
  + '<div class="spot-pick"><span class="lab">'+t('m_pick')+'</span><b class="spot-sel">'+esc(b.sel)+'</b>'+riskChip(b.risk)
  + (b.reason?'<p class="note">'+esc(String(b.reason).slice(0,130))+'</p>':'')+'</div></div>';
}
function howItWorks(){
  const steps = [
    ['hw_1t','hw_1d','∑'],
    ['hw_2t','hw_2d','◈'],
    ['hw_3t','hw_3d','⟳']
  ];
  return deckH('09', 'hw_t')+'<div class="grid3 hw-grid" data-rv>'
  + steps.map((s,i)=>'<div class="glass hw-card"><span class="hw-step">0'+(i+1)+'</span><span class="hw-ic">'+s[2]+'</span>'
    + '<h3 class="hw-h">'+t(s[0])+'</h3><p class="note hw-d">'+t(s[1])+'</p></div>').join('')+'</div>';
}
function formChips(f){
  if(!f) return '';
  return '<span class="fchips">'+String(f).slice(-5).split('').map(ch=>'<i class="f'+ch+'">'+esc(ch)+'</i>').join('')+'</span>';
}
function lbPanel(){
  const per = {};
  S.matches.forEach(m=>{ const p = S.preds[m.id]; if(!p || !p.models) return;
    const top = argmax3(p.x12);
    p.models.forEach(mo=>{ const pr = mo.M ? matrixTotals(mo.M) : mo.x12;
      const row = per[mo.key] = per[mo.key] || {key:mo.key, family:mo.family, n:0, agree:0};
      row.n++; if(argmax3(pr)===top) row.agree++;
    });
  });
  const rows = Object.values(per).filter(x=>x.n).sort((a,b)=>(b.agree/b.n)-(a.agree/a.n));
  if(!rows.length) return S.loading ? skels(4) : '<div class="glass empty">'+t('nores')+'</div>';
  const MEDALS = ['🥇','🥈','🥉'];
  return '<div class="glass panel" style="padding:10px"><table class="tbl">'
  + '<tr><th>CONFIG</th><th>FAMILY</th><th class="num">'+t('mm_n')+'</th></tr>'
  + rows.map((r,i)=>{ const rate = Math.round(r.agree/r.n*100);
    return '<tr'+(i<3?' class="podium"':'')+'><td><b class="mono">'+(i<3?MEDALS[i]+' ':'')+esc(r.key)+'</b></td><td>'+esc(r.family)+'</td>'
    + '<td><div style="display:flex;align-items:center;gap:8px"><div class="cb" style="flex:1;height:7px;background:rgba(255,255,255,.05);border-radius:4px;overflow:hidden"><i style="display:block;height:100%;width:'+rate+'%;background:linear-gradient(90deg,var(--gr),var(--cy));border-radius:4px"></i></div><span class="cv" style="font-family:var(--mono);color:var(--gr);font-size:12px;min-width:38px;text-align:right">'+r.agree+'/'+r.n+'</span></div></td></tr>';
  }).join('') + '</table></div>';
}
function tickerHTML(){
  const picks = S.matches.filter(m=>m.state!=='post')
    .map(m=>({m, b:bestPick(m.id)}))
    .filter(x=>x.b && x.b.p>=0.55)
    .sort((a,b)=>b.b.p-a.b.p).slice(0,14);
  if(!picks.length) return '';
  const chip = x=>'<span class="tk-chip" onclick="openMatch(\''+x.m.id+'\')">'
    + '<b>'+esc(x.m.home.abbr||x.m.home.name)+' v '+esc(x.m.away.abbr||x.m.away.name)+'</b> '
    + esc(x.b.sel)+' <i>'+pct(x.b.p,true)+'</i></span>';
  const run = picks.map(chip).join('<span class="tk-sep">◆</span>') + '<span class="tk-sep">◆</span>';
  return '<div class="ticker"><div class="tk-track">'
    + '<span class="tk-lab">'+t('tk_title')+'</span><span class="tk-sep">◆</span>'+run+run
    + '</div></div>';
}
function newsContextHTML(a){
  const teams = a.relatedTeams&&a.relatedTeams.length ? '<b>DAILY PICKS · '+esc(a.relatedTeams.join(', '))+'</b>' : '';
  const fixtures = a.relatedMatches&&a.relatedMatches.length
    ? '<div class="nt">MATCH CONTEXT · '+a.relatedMatches.map(m=>esc(m.matchup)).join(' · ')+'</div>' : '';
  return '<div class="nt">'+teams+(teams?' · ':'')+'CONTEXT ONLY · not automatically used to change model probabilities · '+esc(a.published?a.published.slice(0,16).replace('T',' · '):'')+'</div>'+fixtures;
}
function matchNewsHTML(m){
  const relevant = S.news.filter(a=>Array.isArray(a.relatedMatches) && a.relatedMatches.some(x=>String(x.id)===String(m.id))).slice(0,4);
  const heading = '<h4 class="sub">TEAM NEWS & MATCH CONTEXT</h4>';
  if(!S.newsLoaded) return heading+'<p class="note">Loading verified team-linked news for today\'s picks…</p>';
  if(!relevant.length) return heading+'<p class="note">No verified article currently matched to either team in this fixture. This is not evidence that no team news exists.</p>';
  return heading+'<div class="glass panel">'+relevant.map(a=>'<div style="padding:9px 0;border-bottom:1px solid var(--line)">'
    +'<a href="'+esc(a.link)+'" style="color:var(--tx);font-weight:700">'+esc(a.headline)+'</a>'
    +(a.desc?'<div class="note" style="margin-top:4px">'+esc(a.desc)+'</div>':'')
    +'<div class="nt">CONTEXT ONLY · '+esc(a.published?a.published.slice(0,16).replace('T',' · '):'Publication time unavailable')+'</div></div>').join('')
    +'<p class="note" style="margin:10px 0 0">News is contextual evidence only; it does not automatically change model probabilities. Check the linked report and official team announcements.</p></div>';
}
function newsList(n){
  return S.news.slice(0,n).map(a=>'<div class="glass lift news"><a href="'+esc(a.link)+'">'
    + (a.img?'<img src="'+esc(a.img)+'" loading="lazy">':'')
    + '<div><div class="nh">'+esc(a.headline)+'</div><div class="nd">'+esc(a.desc)+'</div>'+newsContextHTML(a)+'</div></a></div>').join('')
    || '<div class="glass empty"><div class="ic">📰</div>No verified news directly related to today\'s picks yet</div>';
}
function stat(k,v,s){ return '<div class="glass panel stat"><div class="k">'+k+'</div><div class="v">'+v+'</div><div class="s">'+s+'</div></div>'; }
function dimsRail(){
  const names=[t('dim1t'),t('dim2t'),t('dim3t'),t('dim4t'),t('dim5t')];
  return names.map((n,i)=>'<span class="hd-item"><span class="hd-k">D'+(i+1)+'</span><span class="hd-l">'+esc(n)+'</span><span class="hd-bar"><i></i></span></span>').join('');
}
function dimsDeck(){
  const dims=[[t('dim1t'),t('dim1d')],[t('dim2t'),t('dim2d')],[t('dim3t'),t('dim3d')],[t('dim4t'),t('dim4d')],[t('dim5t'),t('dim5d')]];
  return dims.map((d,i)=>'<div class="glass nx-dim"><span class="nd-num">D'+(i+1)+'</span><h3 class="hw-h">'+esc(d[0])+'</h3><p class="note">'+esc(d[1])+'</p></div>').join('');
}
function deckH(num, key, extra){
  return '<div class="deck-h" data-rv><span class="dh-num">'+num+'</span><h2 class="dh-t">'+t(key)+'</h2><span class="dh-line" aria-hidden="true"></span>'+(extra||'')+'</div>';
}
function panelBoard(title, arr, cls){
  return '<div class="glass panel"><h4 class="sub" style="margin-top:0">'+title+' <span class="tag '+cls+'">'+arr.length+'</span></h4>'
  + (arr.length? arr.map(({m,b})=>'<div class="mrow"><span class="mn">'+esc(m.home.abbr+' v '+m.away.abbr)+'</span>'
      + '<span class="msel" style="cursor:pointer" onclick="event.stopPropagation();openMatch(\''+m.id+'\')">'+esc(b.sel)+'</span>'
      + '<span class="mpc">'+pct(b.p,true)+'</span>'
      + '<button class="addbtn" onclick="event.stopPropagation();addAcca(\''+m.id+'\',\''+b.key+'\')" title="'+t('add')+'">+</button></div>').join('')
    : '<div class="empty"><div class="ic">🛡️</div>—</div>') + '</div>';
}

/* ================= matches ================= */
function renderMatches(){
  const el = document.getElementById('v-matches');
  const leagues = [...new Set(S.matches.map(m=>m.league))];
  const f = S.filters;
  let list = S.matches.filter(m=>{
    const b = bestPick(m.id);
    if(f.q){ const q=f.q.toLowerCase(); if(!(m.home.name+' '+m.away.name).toLowerCase().includes(q)) return false; }
    if(f.league!=='all' && m.league!==f.league) return false;
    if(f.risk!=='all'){ if(!b || b.risk!==f.risk) return false; }
    if(f.fav && !(S.favs[m.home.id]||S.favs[m.away.id])) return false;
    if(f.state!=='all' && m.state!==f.state) return false;
    return true;
  });
  const sorters = {
    kickoff:(a,b)=>(a.kickoff||0)-(b.kickoff||0),
    probability:(a,b)=>(bestPick(b.id)?.p||0)-(bestPick(a.id)?.p||0),
    league:(a,b)=>String(a.leagueName||'').localeCompare(String(b.leagueName||'')) || (a.kickoff||0)-(b.kickoff||0),
    risk:(a,b)=>({low:0,med:1,high:2}[bestPick(a.id)?.risk||'high']-({low:0,med:1,high:2}[bestPick(b.id)?.risk||'high'])) || (a.kickoff||0)-(b.kickoff||0)
  };
  list.sort(sorters[f.sort]||sorters.kickoff);
  el.innerHTML =
   '<div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-bottom:6px">'
   + '<button class="btn ghost" onclick="shiftDate(-1)">←</button>'
   + '<span class="tag cy">'+ymd(S.date)+'</span>'
   + '<button class="btn ghost" onclick="shiftDate(1)">→</button>'
   + '<button class="btn ghost" onclick="S.date=todayUTC();loadAll()">↺</button>'
   + '<span class="chip'+(f.fav?' on':'')+'" onclick="S.filters.fav=!S.filters.fav;renderView()">★ '+t('favs')+'</span>'
   + '<span style="flex:1"></span>'
   + '<button class="btn ghost" onclick="exportCSV()">⇩ '+t('csv')+'</button>'
   + '<span class="tag gr">'+list.length+' '+t('matches')+'</span></div>'
   + '<div class="filters"><span class="chip" style="cursor:default">'+t('flt')+':</span>'
   + '<span class="chip'+(f.state==='all'?' on':'')+'" onclick="setMatchState(\'all\')">ALL STATES</span>'
   + '<span class="chip'+(f.state==='pre'?' on':'')+'" onclick="setMatchState(\'pre\')">UPCOMING</span>'
   + '<span class="chip'+(f.state==='in'?' on':'')+'" onclick="setMatchState(\'in\')">LIVE</span>'
   + '<span class="chip'+(f.state==='post'?' on':'')+'" onclick="setMatchState(\'post\')">FINISHED</span>'
   + '<span class="chip'+(f.risk==='all'?' on':'')+'" onclick="setRisk(\'all\')">'+t('t_all')+'</span>'
   + '<span class="chip'+(f.risk==='low'?' on':'')+'" onclick="setRisk(\'low\')">'+t('t_low')+'</span>'
   + '<span class="chip'+(f.risk==='med'?' on':'')+'" onclick="setRisk(\'med\')">'+t('t_med')+'</span>'
   + '<span class="chip'+(f.risk==='high'?' on':'')+'" onclick="setRisk(\'high\')">'+t('t_high')+'</span>'
   + '<select class="sel" onchange="S.filters.league=this.value;renderView()">'
   + '<option value="all">'+t('t_all')+'</option>'
   + leagues.map(l=>'<option value="'+l+'"'+(f.league===l?' selected':'')+'>'+esc(l)+'</option>').join('')
   + '</select>'
   + '<select class="sel" aria-label="Sort fixtures" onchange="S.filters.sort=this.value;renderView()">'
   + '<option value="kickoff"'+(f.sort==='kickoff'?' selected':'')+'>Sort: Kick-off</option>'
   + '<option value="probability"'+(f.sort==='probability'?' selected':'')+'>Sort: Model probability</option>'
   + '<option value="risk"'+(f.sort==='risk'?' selected':'')+'>Sort: Risk level</option>'
   + '<option value="league"'+(f.sort==='league'?' selected':'')+'>Sort: Competition</option></select>'
   + '<input class="inp" style="width:min(220px,60vw);padding:7px 10px" placeholder="'+t('srch')+'" value="'+esc(f.q||'')+'" oninput="setQ(this.value)"></div>'
   + (S.loading? skels(8) : kickoffRail(list)
      + (list.length? '<div class="grid3">'+list.map(m=>matchCard(m)).join('')+'</div>'
      : '<div class="glass empty"><div class="ic">⚽</div>'+(S.lastUpdate?t('nores'):'…')+'</div>'));
}
function kickoffRail(list){
  const ms = list.filter(m=>m.kickoff).sort((a,b)=>a.kickoff-b.kickoff);
  if(ms.length<3) return '';
  const t0 = ms[0].kickoff, t1 = ms[ms.length-1].kickoff;
  const span = Math.max(t1-t0, 1);
  const now = Date.now();
  const dots = ms.map(m=>{
    const b = bestPick(m.id);
    const cls = m.state==='in' ? ' rl-live' : (b&&b.risk==='low' ? ' rl-low' : b&&b.risk==='med' ? ' rl-med' : '');
    const left = ((m.kickoff-t0)/span*100).toFixed(2);
    return '<i class="rl-dot'+cls+'" style="left:'+left+'%" title="'+esc(m.home.name+' v '+m.away.name+' \u00b7 '+hm(m.kickoff))+'" onclick="openMatch(\''+m.id+'\')"></i>';
  }).join('');
  const nowL = (now>=t0 && now<=t1) ? '<b class="rl-now" style="left:'+((now-t0)/span*100).toFixed(2)+'%" title="'+t('rl_now')+'"></b>' : '';
  return '<div class="glass panel kickoff-rail" data-rv><h4 class="sub">'+t('rl_title')+'</h4>'
  + '<div class="rl-track">'+nowL+dots+'</div>'
  + '<div class="note rl-ends">'+esc(hm(t0))+' — '+esc(hm(t1))+' EAT \u00b7 '+ms.length+' '+t('matches')+'</div></div>';
}
function setRisk(r){ S.filters.risk=r; renderView(); }
function setMatchState(state){ S.filters.state=state; renderView(); }
function setQ(v){
  S.filters.q = v; renderView();
  const inp = document.querySelector('#v-matches input.inp');
  if(inp){ try{ inp.focus(); if(inp.setSelectionRange) inp.setSelectionRange(v.length, v.length); }catch(e){} }
}
function gradedBeads(){
  const rows = [];
  Object.keys(S.audit.picks).sort().forEach(d=>(S.audit.picks[d]||[]).forEach(p=>{
    if(p.resolved!=null) rows.push({d, hit:p.resolved, p:p.p});
  }));
  const last = rows.slice(-14);
  if(!last.length) return '';
  const hits = last.filter(x=>x.hit).length;
  let streak = 0;
  for(let i = rows.length-1; i >= 0; i--){ if(rows[i].hit === rows[rows.length-1].hit) streak++; else break; }
  const onWin = rows[rows.length-1].hit;
  return '<div class="glass panel" style="margin-bottom:16px"><h4 class="sub" style="margin-top:0">'+t('beads_title')
  + ' <span class="tag gr">'+hits+'/'+last.length+'</span>'
  + ' <span class="tag '+(onWin?'gr':'')+'" style="'+(onWin?'':'color:var(--rd);border-color:rgba(255,51,85,.4)')+'">'+(onWin?'▲ ':'▼ ')+t('streak')+' '+streak+'</span></h4>'
  + '<div class="beads">'+last.map(x=>'<i class="'+(x.hit?'on':'off')+'" title="'+x.d+' · '+pct(x.p,true)+'"></i>').join('')+'</div></div>';
}
function shiftDate(n){ S.date = addDays(S.date, n); loadAll(); }

/* ================= live tracker ================= */
function liveEval(m, pick){
  if(!pick) return null;
  if(m.state==='pre') return 'pend';
  const tmp = {completed:false};
  const cur = {key:pick.key};
  const h=parseInt(m.home.score,10), a=parseInt(m.away.score,10);
  if(isNaN(h)||isNaN(a)) return null;
  const k=pick.key; let st;
  if(k==='H') st=h>a?'win':h===a?'even':'lose';
  else if(k==='A') st=a>h?'win':h===a?'even':'lose';
  else if(k==='D') st=h===a?'win':'even';
  else if(k==='1X') st=h>=a?'win':'even';
  else if(k==='X2') st=a>=h?'win':'even';
  else if(k==='12') st='win';
  else { const tot=h+a;
    if(k==='O1.5')st=tot>1.5?'win':'even'; else if(k==='U1.5')st=tot<1.5?'win':'even';
    else if(k==='O2.5')st=tot>2.5?'win':'even'; else if(k==='U2.5')st=tot<2.5?'win':'even';
    else if(k==='O3.5')st=tot>3.5?'win':'even'; else if(k==='U3.5')st=tot<3.5?'win':'even';
    else if(k==='BttsY')st=(h>0&&a>0)?'win':'even'; else if(k==='BttsN')st=(h===0||a===0)?'win':'even';
    else st='even';
  }
  return st;
}
function renderTracker(){
  const el = document.getElementById('v-tracker');
  const live = S.matches.filter(m=>m.state==='in');
  el.innerHTML = '<h2 class="sec">'+t('live_tracker')+'</h2><p class="note" style="margin-bottom:14px">'+t('live_sub')+'</p>'
   + (typeof Notification!=='undefined' && Notification.permission==='default' ? '<div style="margin-bottom:12px"><button class="btn ghost" onclick="enableAlerts()">🔔 '+t('alerts')+'</button></div>' : '')
   + (live.length? live.map(m=>{
      const b = bestPick(m.id), st = b?liveEval(m,b):null;
      const stTxt = {win:['tracker_win','gr'],lose:['tracker_lose','miss'],even:['tracker_even',''],pend:['tracker_pend','']}[st]||null;
      const stEl = st? '<span class="'+(stTxt[1]==='gr'?'hit':'miss')+'">'+t(stTxt[0])+'</span>' : '';
      const pp = m.home.stats.find(s=>s.abbr==='PP'), pa = m.away.stats.find(s=>s.abbr==='PP');
      return '<div class="glass lift mcard live" style="margin-bottom:12px" onclick="openMatch(\''+m.id+'\')">'
      + '<div class="lg"><span class="dot"></span>'+esc(m.flag+' '+m.leagueName)+'<span style="margin-left:auto" class="st in">'+t('status_in')+' '+esc(m.clock)+'</span></div>'
      + '<div class="teams">'+trow(m.home,true)+trow(m.away,true)+'</div>'
      + (b? '<div class="pickbar"><span class="lab">'+t('m_pick')+'</span><span class="sel">'+esc(b.sel)+'</span><span class="pp">'+pct(b.p,true)+'</span>'+riskChip(b.risk)+'</div>' : '')
      + '<div class="meta"><span class="tm">'+(pp&&pa? 'Poss. '+pp.val+'–'+pa.val : '')+'</span>'+stEl+'</div></div>';
    }).join('') : '<div class="glass empty"><div class="ic">📡</div>'+t('no_live')+'<div style="margin-top:12px"><button class="btn ghost" onclick="go(\'picks\')">'+t('nav_fixtures')+' →</button></div></div>')
   + '<h2 class="sec">'+t('soon')+'</h2><div class="grid3">'+S.matches.filter(m=>m.state==='pre').slice(0,6).map(m=>matchCard(m)).join('')+'</div>';
}

/* ================= acca builder ================= */
function addAcca(mid, key){
  const m = S.byId[mid]; const mk = S.markets[mid];
  if(!m || !mk) return;
  const b = mk.find(x=>x.key===key); if(!b) return;
  if(S.acca.some(x=>x.id===mid+'-'+key)) return;
  S.acca.push({id:mid+'-'+key, matchId:mid, date:ymd(S.date), matchName:m.home.abbr+' v '+m.away.abbr,
    home:m.home.name, away:m.away.name, league:m.league, key:b.key, label:b.label, sel:b.sel, p:b.p});
  o5dStorageSet('o5d.acca', JSON.stringify(S.acca));
  if(S.view==='picks') renderAcca();
}
function removeAcca(i){ S.acca.splice(i,1); o5dStorageSet('o5d.acca', JSON.stringify(S.acca)); renderAcca(); }
function accaStats(legs){
  const p = legs.reduce((s,l)=>s*l.p,1);
  return {p, fair:1/Math.max(p,0.001), risk: p>=0.35?'low': p>=0.18?'med':'high'};
}
function renderAcca(){
  const el = document.getElementById('v-acca');
  const st = accaStats(S.acca);
  el.innerHTML = '<h2 class="sec">'+t('acca_title')+'</h2><p class="note" style="margin-bottom:14px">'+t('acca_sub')+'</p>'
  + '<div class="grid2"><div class="glass panel">'
  + (S.acca.length? S.acca.map((l,i)=>'<div class="acca-leg"><span class="tag">'+esc(l.matchName)+'</span><b>'+esc(l.sel)+'</b><span class="mpc">'+pct(l.p,true)+'</span><button class="x" onclick="removeAcca('+i+')">✕</button></div>').join('')
    : '<div class="empty"><div class="ic">🧩</div>'+t('acca_empty')+'</div>')
  + '<div class="acca-sum">'
  +   accaStat(t('acca_legs'), S.acca.length+'/'+t('legs_needed'))
  +   accaStat(t('acca_prob'), S.acca.length?pct(st.p,true):'—')
  +   accaStat(t('acca_odds'), S.acca.length?st.fair.toFixed(2):'—')
  +   accaStat(t('acca_risk'), S.acca.length?riskChip(st.risk):'—')
  + '</div>'
  + '<div style="display:flex;gap:10px;margin-top:16px;flex-wrap:wrap">'
  +   '<button class="btn" '+(S.acca.length>=5?'':'disabled')+' onclick="saveAcca()">'+t('acca_build')+'</button>'
  +   '<button class="btn ghost" onclick="S.acca=[];o5dStorageRemove(\'o5d.acca\');renderAcca()">'+t('acca_clear')+'</button>'
  + '</div>'
  + (S.acca.length<5? '<p class="note" style="margin-top:10px">'+t('acca_need')+'</p>':'')
  + '</div>'
  + '<div class="glass panel"><h4 class="sub" style="margin-top:0">'+t('acca_saved')+'</h4>'
  + (S.savedAccas.length? S.savedAccas.map((a,i)=>{
      const stt = accaStats(a.legs);
      let res = null, allDone = true;
      a.legs.forEach(l=>{ const m = S.byId[l.matchId] || (S._arch[l.date] && S._arch[l.date][l.matchId]);
        if(m && m.completed){ const r=resolvePick(l,m); if(res!==false) res = (res===null)?r:(res&&r); } else allDone=false; });
      return '<div class="acca-leg"><span class="tag">'+ymdEAT(a.created)+'</span><span style="flex:1">'+a.legs.map(l=>esc(l.matchName+' '+l.sel)).join(' · ')+'</span>'
      + '<span class="mpc">'+pct(stt.p,true)+'</span>'
      + (res===true?'<span class="hit">✓</span>': res===false?'<span class="miss">✗</span>':'<span class="tag">'+t('nores')+'</span>')
      + '</div>';
    }).join('') : '<div class="empty"><div class="ic">🎟️</div>'+t('acca_saved_empty')+'</div>')
  + '</div></div>';
}
function accaStat(k,v){ return '<div class="glass" style="padding:12px"><div class="k" style="font-size:10px;letter-spacing:1.2px;color:var(--dim);text-transform:uppercase;font-weight:700">'+k+'</div><div style="font-weight:900;font-size:17px;margin-top:4px">'+v+'</div></div>'; }
function saveAcca(){
  if(S.acca.length<5) return;
  S.savedAccas.unshift({created:Date.now(), legs:S.acca.map(l=>({...l}))});
  S.savedAccas = S.savedAccas.slice(0,20);
  o5dStorageSet('o5d.accasaved', JSON.stringify(S.savedAccas));
  S.acca = []; o5dStorageRemove('o5d.acca');
  renderAcca();
}

/* Prospective binary-pick diagnostics. These describe archived picks only; they do not recalibrate predictions. */
function calibrationTable(){
  const m=auditMetrics();
  const bins=m.n?m.bins:Array.from({length:5},(_,i)=>({lo:i*0.2,hi:(i+1)*0.2,n:0,meanP:null,rate:null}));
  return '<h4 class="sub">'+t('calib_title')+'</h4><p class="note">'+t('calib_note')+'</p>'
    + (m.n?'':'<p class="note">'+t('calib_empty')+'</p>')
    + '<table class="tbl"><tr><th>'+t('calib_bin')+'</th><th>'+t('mm_n')+'</th><th>'+t('calib_pred')+'</th><th>'+t('calib_actual')+'</th><th style="width:26%"></th></tr>'
    + bins.map(b=>'<tr><td>'+Math.round(b.lo*100)+'–'+Math.round(b.hi*100)+'%</td><td class="num">'+b.n+'</td><td class="num">'+(b.meanP==null?'—':(b.meanP*100).toFixed(1)+'%')+'</td><td class="num">'+(b.rate==null?'—':(b.rate*100).toFixed(1)+'%')+'</td>'
      + '<td>'+(b.meanP==null?'':'<div class="cal-pred" style="width:'+(b.meanP*100).toFixed(1)+'%"></div>')+(b.rate==null?'':'<div class="cal-act" style="width:'+(b.rate*100).toFixed(1)+'%"></div>')+'</td></tr>').join('')
    + '</table>';
}

function auditMetrics(){
  const rows=[];
  Object.values(S.audit.picks||{}).forEach(day=>(day||[]).forEach(p=>{
    if(p.resolved==null || !Number.isFinite(Number(p.p))) return;
    const prob=Math.min(1,Math.max(0,Number(p.p)));
    rows.push({p:prob,y:p.resolved?1:0});
  }));
  const n=rows.length;
  if(!n) return {n:0,hits:0,brier:null,logLoss:null,ece:null,bins:[]};
  let brier=0,logLoss=0;
  const bins=Array.from({length:5},(_,i)=>({lo:i*0.2,hi:(i+1)*0.2,n:0,sumP:0,hits:0}));
  rows.forEach(r=>{
    brier+=(r.p-r.y)**2;
    const q=Math.min(1-1e-15,Math.max(1e-15,r.p));
    logLoss-=r.y*Math.log(q)+(1-r.y)*Math.log(1-q);
    const idx=Math.min(4,Math.floor(r.p*5)),b=bins[idx];
    b.n++;b.sumP+=r.p;b.hits+=r.y;
  });
  let ece=0;
  bins.forEach(b=>{if(b.n){b.meanP=b.sumP/b.n;b.rate=b.hits/b.n;ece+=(b.n/n)*Math.abs(b.meanP-b.rate);}});
  return {n,hits:rows.reduce((sum,r)=>sum+r.y,0),brier:brier/n,logLoss:logLoss/n,ece,bins:bins.filter(b=>b.n)};
}

/* ================= audit & backtest ================= */
function integrityCoverageHTML(){
  const v=S.serverVault;
  if(!v||!v.audit||!v.snapshot) return '<section class="odyssey-integrity glass panel" aria-label="Forecast pricing integrity"><div class="oi-head"><span class="oi-kicker">FORECAST INTEGRITY</span><span class="oi-state oi-unknown">VERIFICATION REPORT UNAVAILABLE</span></div><p class="note">The latest integrity report could not be loaded. Pricing coverage is not assumed.</p></section>';
  const a=v.audit, ar=v.prospectiveArchive||{}, s=v.snapshot;
  const pct=(n,d)=>d>0?(100*n/d).toFixed(1)+'%':'—';
  const count=(x)=>Number.isFinite(Number(x))?Number(x).toLocaleString('en-US'):'—';
  const attached=Number(a.recordsWithAttachedOdds||0), records=Number(a.records||0), eligible=Number(a.eligibleForecastTimeQuotes||0);
  const archiveAttached=Number(ar.recordsWithAttachedOdds||0), archiveRecords=Number(ar.marketRows||0), links=Number(s.linkedOracleFixtures||0), targets=Number(s.targetOracleFixtures||0);
  const stamp=s.generatedAt?new Date(s.generatedAt):null;
  const stampText=stamp&&!Number.isNaN(stamp.getTime())?stamp.toLocaleString('en-GB',{timeZone:'Africa/Djibouti',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',timeZoneName:'short'}):'Timestamp unavailable';
  const complete=records>0&&eligible>0;
  return '<section class="odyssey-integrity glass panel" aria-label="Forecast pricing integrity">'
   +'<div class="oi-head"><span class="oi-kicker">FORECAST INTEGRITY / PRICE EVIDENCE</span><span class="oi-state '+(complete?'oi-good':'oi-warning')+'">'+(complete?'ELIGIBLE PRICE EVIDENCE PRESENT':'PRICE ATTACHMENT GAP')+'</span></div>'
   +'<p class="oi-lead">'+(complete?'Forecast-time bookmaker evidence is attached to published records.':'The provider snapshot is available, but verified snapshot quotes are not currently attached to published forecast records. Expected value and ROI must remain unavailable until eligible prices are archived.')+'</p>'
   +'<div class="oi-grid">'
   +'<div class="oi-metric"><small>Published audit records with odds</small><b>'+count(attached)+' / '+count(records)+'</b><span>'+pct(attached,records)+' attached</span></div>'
   +'<div class="oi-metric"><small>Eligible forecast-time quotes</small><b>'+count(eligible)+'</b><span>Fresh, pre-match and time-valid</span></div>'
   +'<div class="oi-metric"><small>Archive records with odds</small><b>'+count(archiveAttached)+' / '+count(archiveRecords)+'</b><span>'+pct(archiveAttached,archiveRecords)+' attached</span></div>'
   +'<div class="oi-metric"><small>Latest snapshot fixture links</small><b>'+count(links)+' / '+count(targets)+'</b><span>'+count(s.quoteRows)+' quote rows · '+count(s.uniqueBookmakers)+' bookmakers</span></div>'
   +'</div>'
   +'<div class="oi-foot"><span>Snapshot generated: '+esc(stampText)+' · '+esc(s.provider||'Provider unknown')+'</span><span>Snapshot quotes are not forecast-time attached prices.</span></div>'
   +'</section>';
}

function renderAudit(){
  const el = document.getElementById('v-audit');
  const dates = Object.keys(S.audit.picks).sort().reverse().slice(0,4);
  const stats = S.audit.stats;
  el.innerHTML = '<section class="oi-performance-hero"><span class="oi-kicker">ORACLE PERFORMANCE CENTRE / SETTLED EVIDENCE</span><h2>Performance &amp; Audit</h2><p>'+t('audit_sub')+'</p><div class="oi-hero-tags"><span>PROSPECTIVE RECORDS</span><span>CALIBRATION</span><span>MARKET-BY-MARKET</span><span>PRICE EVIDENCE</span></div></section>'
  + integrityCoverageHTML()
  + '<div class="hero" style="margin-bottom:16px">'
  + stat(t('mm_n'), auditMetrics().n, '—')
  + stat(t('hits'), auditMetrics().n?auditMetrics().hits:'—', t('ft_aud'))
  + stat(t('mm_brier'), auditMetrics().n?auditMetrics().brier.toFixed(3):'—', '—')
  + stat(t('mm_logloss'), auditMetrics().n?auditMetrics().logLoss.toFixed(3):'—', t('mm_ece')+': '+(auditMetrics().n?auditMetrics().ece.toFixed(3):'—'))
  + '</div>'
  + gradedBeads()
  + '<div class="glass panel" style="margin-bottom:16px">'+calibrationTable()+'</div>'
  + (dates.length? dates.map(d=>{
      const picks = S.audit.picks[d];
      const done = picks.filter(p=>p.resolved!=null);
      const h = done.filter(p=>p.resolved).length;
      return '<div class="glass panel" style="margin-bottom:14px"><h4 class="sub" style="margin-top:0">'+t('day')+' '+d
      + ' <span class="tag gr">'+done.length+'/'+picks.length+' · '+(done.length?((h/done.length)*100).toFixed(0)+'%':'—')+'</span></h4>'
      + '<table class="tbl"><tr><th>'+t('match')+'</th><th>'+t('market')+'</th><th>'+t('pick')+'</th><th>'+t('pred')+'</th><th>'+t('act')+'</th></tr>'
      + picks.map(p=>'<tr><td>'+esc(p.matchName)+'</td><td>'+esc(t(p.label))+'</td><td>'+esc(p.sel)+'</td><td class="num">'+pct(p.p,true)+'</td>'
        + '<td>'+(p.resolved==null?'<span class="tag">'+t('nores')+'</span>': p.resolved?'<span class="hit">✓ '+t('hits')+'</span>':'<span class="miss">✗</span>')+'</td></tr>').join('')
      + '</table></div>';
    }).join('') : '<div class="glass empty"><div class="ic">🗂️</div>'+t('audit_none')+'</div>')
  + '<h2 class="sec">'+t('bt_title')+'</h2><p class="note" style="margin-bottom:12px">'+t('bt_sub')+' — '+t('bt_note')+'</p>'
  + '<button class="btn" onclick="runBacktest()">▶ '+t('bt_title')+'</button>'
  + (S.bt? btPanel(S.bt) : '')
  + srvPanel(S.serverAudit || {methodology:'prospective-market-v1',marketStats:{},marketPicks:{},dates:[]});
}
function srvPanel(sv){
  if(sv.marketStats){
    const rows=Object.values(sv.marketStats).sort((a,b)=>a.key.localeCompare(b.key));
    const total=rows.reduce((n,r)=>n+r.n,0);
    const uniqueFixtures=new Set(Object.values(sv.marketPicks||{}).flat().map(p=>String(p.matchId||p.id||''))).size;
    const recent=(sv.dates||[]).slice(-5).reverse().flatMap(d=>(sv.marketPicks[d]||[]).map(p=>({d,...p}))).slice(0,30);
    const fixturesByMarket = {}, pricedFixturesByMarket = {}, clvFixturesByMarket = {};
    Object.values(sv.marketPicks||{}).flat().forEach(p=>{
      if(!p||!p.key) return;
      const key=String(p.key),id=String(p.matchId||p.id||'');
      (fixturesByMarket[key]||(fixturesByMarket[key]=new Set())).add(id);
      if(p.odds&&p.odds.provider==='OddFeeds'&&p.odds.period==='FT'&&!p.odds.inplay
        &&p.odds.freshAtForecast===true&&Number(p.odds.price)>1.5)
        (pricedFixturesByMarket[key]||(pricedFixturesByMarket[key]=new Set())).add(id);
      if(p.clv&&p.clv.provider==='OddFeeds'&&p.clv.status==='latest-pre-kickoff-snapshot'
        &&Number.isFinite(Number(p.clv.deltaPp)))
        (clvFixturesByMarket[key]||(clvFixturesByMarket[key]=new Set())).add(id);
    });
    const maxMarketFixtures = rows.reduce((n,r)=>Math.max(n,(fixturesByMarket[r.key]||new Set()).size),0);
    const sampleTier = n => n < 30 ? 'VERY SMALL' : n < 100 ? 'LIMITED' : n < 500 ? 'DEVELOPING' : 'LARGER SAMPLE';
    const evidenceNote = maxMarketFixtures < 30
      ? '<p class="note" role="note" style="border-left:3px solid var(--warn);padding:10px 12px;margin:0 0 12px">LOW-SAMPLE WARNING: every market has fewer than 30 distinct settled fixtures. Multiple observations from one fixture do not increase the fixture sample. Hit rates and calibration metrics are exploratory only; they are not reliable evidence of long-run predictive performance.</p>'
      : '<p class="note" role="note" style="margin:0 0 12px">Observation counts include multiple markets from the same fixture. Evidence tiers use distinct fixtures per market, not raw observation totals. Gross ROI is before fees or exchange commission; ROI and CLV use only eligible priced records. Their sample counts must be checked before interpreting results.</p>';
    return '<h2 class="sec">'+t('mktperf_title')+'</h2><p class="note" style="margin-bottom:12px">'+t('mktperf_note')
      +(sv.updated?' · '+t('v_upd')+': '+sv.updated.slice(0,16).replace('T',' '):'')+'</p>'
      +evidenceNote
      +'<p class="note">ROI and CLV evidence tiers are based on distinct fixtures with eligible price records, not on total market observations. A displayed metric without a meaningful priced-fixture sample is exploratory only.</p>'
      +'<div class="glass panel" style="margin-bottom:14px"><div class="hero" style="margin-bottom:12px">'
      +stat(t('mkt_count'),rows.length,'—')+stat(t('mkt_observations'),total,'Settled market outcomes')+stat('Distinct fixtures',uniqueFixtures,'Across all markets')+'</div>'
      +'<div style="overflow-x:auto"><table class="tbl"><tr><th>'+t('market')+'</th><th>Observations / fixtures</th><th>Evidence</th><th>'+t('hits')+'</th><th>'+t('mkt_rate')+'</th><th>'+t('mkt_meanp')+'</th><th>'+t('mm_brier')+'</th><th>'+t('mm_logloss')+'</th><th>'+t('mkt_ece')+'</th><th>Priced n / fixtures</th><th>Gross ROI (1u)</th><th>ROI evidence</th><th>CLV proxy (pp; n)</th><th>CLV evidence</th></tr>'
        +(rows.length?rows.map(r=>{const fixtureN=(fixturesByMarket[r.key]||new Set()).size,pricedFixtureN=(pricedFixturesByMarket[r.key]||new Set()).size,clvFixtureN=(clvFixturesByMarket[r.key]||new Set()).size,pricedN=Number(r.pricedN||0),clvN=Number(r.clvN||0);return '<tr><td><b>'+esc(t(r.label||r.key))+'</b></td><td class="num">'+r.n+' / '+fixtureN+'</td><td><span class="tag">'+sampleTier(fixtureN)+'</span></td><td class="num">'+r.hits+'</td><td class="num">'+(r.hitRate*100).toFixed(1)+'%</td><td class="num">'+(r.meanP*100).toFixed(1)+'%</td><td class="num">'+r.brier.toFixed(3)+'</td><td class="num">'+r.logLoss.toFixed(3)+'</td><td class="num">'+r.ece.toFixed(3)+'</td><td class="num">'+pricedN+' / '+pricedFixtureN+'</td><td class="num">'+(r.roi==null?'—':(r.roi*100).toFixed(1)+'%')+'</td><td><span class="tag">'+(pricedN?sampleTier(pricedFixtureN):'NO DATA')+'</span></td><td class="num">'+(r.meanClvPp==null?'—':(r.meanClvPp>0?'+':'')+r.meanClvPp.toFixed(2)+' pp · n='+clvN)+'</td><td><span class="tag">'+(clvN?sampleTier(clvFixtureN):'NO DATA')+'</span></td></tr>';}).join(''):'<tr><td colspan="14">'+t('mkt_empty')+'</td></tr>')
        +'</table></div>'
      +'</div>'
      +(recent.length?'<div class="glass panel"><h4 class="sub">'+t('mkt_recent')+'</h4><div style="overflow-x:auto"><table class="tbl"><tr><th>'+t('day')+'</th><th>'+t('match')+'</th><th>'+t('market')+'</th><th>'+t('pick')+'</th><th>'+t('pred')+'</th><th>'+t('act')+'</th></tr>'
        +recent.map(p=>'<tr><td>'+p.d.slice(5)+'</td><td>'+esc(p.match)+'</td><td>'+esc(t(p.label||p.key))+'</td><td>'+esc(p.sel)+'</td><td class="num">'+(p.p*100).toFixed(1)+'%</td><td>'+(p.resolved?'<span class="hit">✓</span>':'<span class="miss">✗</span>')+'</td></tr>').join('')
        +'</table></div></div>':'')
      + marketHistoryHTML(sv);
  }
  /* Backward-compatible display for an older server audit file. */
  const s = sv.stats;
  return '<h2 class="sec">'+t('srv_title')+'</h2><p class="note" style="margin-bottom:12px">'+t('srv_sub')
  + (sv.updated?' · '+t('v_upd')+': '+sv.updated.slice(0,16).replace('T',' '):'')+'</p>'
  + '<div class="glass panel" style="margin-bottom:14px"><div class="hero" style="margin-bottom:12px">'
  + stat(t('mm_n'), s.n, t('srv_auto')) + stat(t('hits'), s.hits, '—')
  + stat(t('rate'), s.n?(s.hits/s.n*100).toFixed(1)+'%':'—', t('mm_hitr'))
  + stat(t('mm_brier'), s.n?(s.brier/s.n).toFixed(3):'—', '—')+'</div>'
  + '<table class="tbl"><tr><th>'+t('market')+'</th><th>'+t('results')+'</th><th>'+t('hits')+'</th><th>'+t('rate')+'</th></tr>'
  + Object.entries(sv.byMarket||{}).map(([k,v])=>'<tr><td><b>'+esc(k)+'</b></td><td class="num">'+v.n+'</td><td class="num">'+v.h+'</td><td class="num">'+((v.h/v.n)*100).toFixed(1)+'%</td></tr>').join('')
  + '</table></div>';
}

function wilsonInterval(hits,n){
  if(!n)return null;
  const z=1.96,p=hits/n,den=1+z*z/n,center=(p+z*z/(2*n))/den,half=z*Math.sqrt((p*(1-p)+z*z/(4*n))/n)/den;
  return [Math.max(0,center-half),Math.min(1,center+half)];
}

function anomalyWatchHTML(sv){
 const watch=sv.anomalyWatch||{},items=Array.isArray(watch.anomalies)?watch.anomalies:[];
 const state=(v)=>{const label=String(v||'unknown').replace(/_/g,' ').toUpperCase();const tone=v==='alert'||v==='degradation_signal'||v==='review_signal'?'warning':v==='no_signal'||v==='no_degradation_signal'||v==='no_large_change'?'healthy':'unknown';return '<span class="om-status" data-state="'+tone+'">'+esc(label)+'</span>';};
 const rows=items.map(x=>'<div class="aw-row"><div><b>'+esc(String(x.id||'').replace(/_/g,' '))+'</b>'+state(x.status)+'</div><p class="note">'+esc(x.message||'No diagnostic message')+'</p><small class="note">Evidence n: '+esc(x.sample==null?'N/A':String(x.sample))+(x.baselineN==null?'':' · baseline scans: '+esc(String(x.baselineN)))+(Number.isFinite(x.currentRate)?' · current missing rate: '+(x.currentRate*100).toFixed(1)+'%':'')+(Number.isFinite(x.baselineRate)?' · baseline: '+(x.baselineRate*100).toFixed(1)+'%':'')+'</small></div>').join('');
 const source=sv.sourceReliability||{},sourceHistory=Array.isArray(sv.sourceReliabilityHistory)?sv.sourceReliabilityHistory:[];
 const sourceTone=source.coverageAlert?'review_signal':source.status==='current'?'no_large_change':['low_fixture_sample','no_overlap','partial_overlap','stale_snapshot'].includes(source.status)?'insufficient_sample':'unknown';
 const sourcePanel='<div class="aw-drift"><b>INDEPENDENT SOURCE CONCORDANCE · ESPN × ODDFEEDS</b><p class="note">'+esc(source.note||'Cross-provider concordance has not yet been measured.')+'</p><div class="om-grid"><div class="om-row"><b>Cross-check status</b>'+state(sourceTone)+'</div><div class="om-row"><b>OddFeeds snapshot age</b><span>'+(Number.isFinite(source.oddsSnapshotAgeMinutes)?(source.oddsSnapshotAgeMinutes/60).toFixed(1)+' h':'N/A')+'</span></div><div class="om-row"><b>ESPN fixtures in window</b><span>'+esc(String(source.eligibleESPNFixtures==null?'N/A':source.eligibleESPNFixtures))+'</span></div><div class="om-row"><b>Exact identity matches</b><span>'+esc(String(source.exactIdentityMatches==null?'N/A':source.exactIdentityMatches))+'</span></div><div class="om-row"><b>Exact / alias-adjusted match rate</b><span>'+(Number.isFinite(source.exactMatchRate)?(source.exactMatchRate*100).toFixed(1)+'%':'N/A')+' / '+(Number.isFinite(source.identityMatchRate)?(source.identityMatchRate*100).toFixed(1)+'%':'N/A')+'</span></div><div class="om-row"><b>Kickoff median difference</b><span>'+(Number.isFinite(source.medianKickoffDifferenceMinutes)?Number(source.medianKickoffDifferenceMinutes).toFixed(1)+' min':'N/A')+'</span></div><div class="om-row"><b>Reversed home/away</b><span>'+esc(String(source.reversedHomeAway||0))+'</span></div><div class="om-row"><b>Probable aliases / partial names / unmatched / ambiguous</b><span>'+esc(String(source.probableAliasMatches||0))+' / '+esc(String(source.partialNameMatches||0))+' / '+esc(String(source.unmatchedFixtures||0))+' / '+esc(String(source.ambiguousMatches||0))+'</span></div><div class="om-row"><b>ESPN scoreboard requests</b><span>'+esc(String(source.sourceCalls&&source.sourceCalls.espnScoreboard.successes||0))+'/'+esc(String(source.sourceCalls&&source.sourceCalls.espnScoreboard.attempts||0))+' successful</span></div><div class="om-row"><b>ESPN standings requests</b><span>'+esc(String(source.sourceCalls&&source.sourceCalls.espnStandings.successes||0))+'/'+esc(String(source.sourceCalls&&source.sourceCalls.espnStandings.attempts||0))+' with rows</span></div><div class="om-row"><b>Coverage baseline snapshots</b><span>'+esc(String(source.baseline&&source.baseline.comparableSnapshots||0))+'</span></div><div class="om-row"><b>Coverage change alert</b>'+state(source.coverageAlert?'review_signal':source.status==='current'?'no_large_change':'insufficient_sample')+'</div></div><p class="note">OddFeeds catalogue / priced rows: '+esc(String(source.oddFeedsCatalogueFixtureRows==null?'N/A':source.oddFeedsCatalogueFixtureRows))+' / '+esc(String(source.oddFeedsPricedFixtureRows||0))+' · probable alias examples: '+esc(String((source.aliasExamples||[]).length))+' · provider-selected matches: '+esc(String(source.oddFeedsCoverage&&source.oddFeedsCoverage.selectedMatches||'N/A'))+' · ORACLE targets prioritized: '+esc(String(source.oddFeedsCoverage&&source.oddFeedsCoverage.oracleTargetExactMatches||0))+' exact / '+esc(String(source.oddFeedsCoverage&&source.oddFeedsCoverage.oracleTargetAliasMatches||0))+' alias of '+esc(String(source.oddFeedsCoverage&&source.oddFeedsCoverage.oracleTargetFixtureCount||0))+' · snapshot status: '+esc(String(source.oddsSnapshotStatus||'not reported'))+'. This measures overlapping fixture identity coverage, not source truth or independent result agreement.</p></div>';
 const identityCompetition=Array.isArray(source.identityByCompetition)?source.identityByCompetition:[];
 const identityCompetitionRows=identityCompetition.map(x=>'<tr><td>'+esc(x.competition)+'</td><td class="num">'+x.fixtures+'</td><td class="num">'+x.exact+'</td><td class="num">'+x.aliases+'</td><td class="num">'+x.partial+'</td><td class="num">'+x.unmatched+'</td><td class="num">'+x.ambiguous+'</td><td class="num">'+(x.matchedWithQuotes||0)+'</td><td class="num">'+(x.freshQuoteFixtures||0)+'</td><td class="num">'+(x.staleQuoteFixtures||0)+'</td><td class="num">'+(x.unknownQuoteFreshness||0)+'</td><td>'+Object.entries(x.marketAvailability||{}).map(([k,v])=>k.replace(/_/g,' ')+': '+v).join(' · ')+'</td></tr>').join('');
 const identityExamples=[...(source.partialNameExamples||[]).map(x=>({...x,kind:'Partial'})),...(source.unmatchedExamples||[]).map(x=>({...x,kind:'Unmatched'}))];
 const competitionWindowRows=(source.competitionCoverageWindows||[]).map(x=>{
  const w=x.windows||{},cell=k=>{const v=w[k]||{};return (v.status||'insufficient_sample')+' · '+(v.snapshots||0)+' scans · '+(Number.isFinite(v.quoteCoverageRate)?(v.quoteCoverageRate*100).toFixed(1)+'% quote coverage':'N/A');};
  return '<tr><td>'+esc(x.competition)+'</td><td>'+esc(cell('7d'))+'</td><td>'+esc(cell('14d'))+'</td><td>'+esc(cell('30d'))+'</td></tr>';
}).join('');
 const identityExampleRows=identityExamples.map(x=>'<tr><td>'+esc(x.kind)+'</td><td>'+esc(x.espnHome+' v '+x.espnAway)+'</td><td>'+esc((x.oddFeedsHome||x.bestCandidateHome||'—')+' v '+(x.oddFeedsAway||x.bestCandidateAway||'—'))+'</td><td class="num">'+(Number.isFinite(x.similarity)?x.similarity:(Number.isFinite(x.homeSimilarity)&&Number.isFinite(x.awaySimilarity)?Math.min(x.homeSimilarity,x.awaySimilarity):'—'))+'</td><td class="num">'+esc(String(x.kickoffDifferenceMinutes??'—'))+'</td></tr>').join('');
 const providerAlerts=Array.isArray(source.competitionProviderAlerts)?source.competitionProviderAlerts:[];
 const pctDelta=v=>Number.isFinite(v)?(v>0?'+':'')+(v*100).toFixed(1)+' pp':'N/A';
 const providerAlertRows=providerAlerts.map(x=>'<tr><td>'+esc(x.competition)+'</td><td>'+esc(String(x.status||'insufficient_sample').replace(/_/g,' '))+'</td><td class="num">'+esc(String(x.current&&x.current.fixtures||0))+'</td><td class="num">'+esc(String(x.baseline&&x.baseline.snapshots||0))+'</td><td class="num">'+esc(String(x.baseline&&x.baseline.fixtures||0))+'</td><td class="num">'+pctDelta(x.deltaRates&&x.deltaRates.identity)+'</td><td class="num">'+pctDelta(x.deltaRates&&x.deltaRates.quotes)+'</td><td class="num">'+pctDelta(x.deltaRates&&x.deltaRates.freshness)+'</td></tr>').join('');
 const alertSummary=source.competitionProviderAlertSummary||{};
 const providerAlertPanel='<div class="aw-table-wrap"><p class="note">Competition deterioration alerts compare the current scan with up to 30 days of prior distinct UTC dates. A signal requires at least 7 baseline days, 20 baseline fixtures, 5 current fixtures and 5 current identity matches; declines of 20 percentage points trigger an alert and declines of 10 points trigger review. Missing history is labelled insufficient sample, never zero.</p><p class="note">Baseline dates: '+esc(String(alertSummary.baselineDays||0))+' / 7 minimum · degradation alerts: '+esc(String(alertSummary.alerts||0))+' · review signals: '+esc(String(alertSummary.reviewSignals||0))+' · insufficient samples: '+esc(String(alertSummary.insufficient||0))+'</p><table class="tbl"><tr><th>Competition</th><th>Status</th><th>Current fixtures</th><th>Baseline days</th><th>Baseline fixtures</th><th>Identity Δ</th><th>Quote Δ</th><th>Freshness Δ</th></tr>'+providerAlertRows+'</table></div>';
 const identityEvidencePanel='<div class="aw-drift"><b>PROVIDER IDENTITY & COMPETITION QUOTE INTELLIGENCE</b><p class="note">Alias matches are admitted to price matching only when both team-name similarities are at least 0.92, the kickoff is within four hours, and the best candidate is not materially tied. Quote availability is counted only for exact or probable-alias fixture identities; freshness is measured against the snapshot timestamp, with a 15-minute threshold. Market columns count matched fixtures with at least one FT pre-match quote in that market family.</p><div class="aw-table-wrap"><table class="tbl"><tr><th>Competition</th><th>Fixtures</th><th>Exact</th><th>Aliases</th><th>Partial</th><th>Unmatched</th><th>Ambiguous</th><th>Quoted</th><th>Fresh</th><th>Stale</th><th>Unknown age</th><th>FT market availability · fixtures</th></tr>'+identityCompetitionRows+'</table></div>'+providerAlertPanel+'<div class="aw-table-wrap"><table class="tbl"><tr><th>Competition</th><th>7-day window</th><th>14-day window</th><th>30-day window</th></tr>'+competitionWindowRows+'</table></div><div class="aw-table-wrap"><table class="tbl"><tr><th>Match class</th><th>ESPN fixture</th><th>Closest OddFeeds candidate</th><th>Similarity</th><th>Kickoff Δ min</th></tr>'+identityExampleRows+'</table></div></div>';
 const marketCoverage=Array.isArray(source.marketCoverage)?source.marketCoverage:[];
 const marketNames={H:'Home win',D:'Draw',A:'Away win','1X':'Home or draw','12':'Home or away',X2:'Draw or away',BttsY:'Both teams to score — yes',BttsN:'Both teams to score — no','O1.5':'Over 1.5 goals','U1.5':'Under 1.5 goals','O2.5':'Over 2.5 goals','U2.5':'Under 2.5 goals','O3.5':'Over 3.5 goals','U3.5':'Under 3.5 goals'};
 const coverageRows=marketCoverage.map(x=>'<tr><td><b>'+esc(marketNames[x.key]||x.key)+'</b><small class="note">'+esc(x.key)+'</small></td><td class="num">'+esc(String(x.snapshots||0))+'</td><td class="num">'+esc(String(x.priced||0))+'</td><td class="num">'+esc(String(x.exactIdentityMatches||0))+'</td><td class="num">'+esc(String(x.aliasIdentityMatches||0))+'</td><td class="num">'+esc(String(x.unknownIdentityMatches||0))+'</td><td class="num">'+esc(String(x.fresh||0))+'</td><td class="num">'+esc(String(x.stale||0))+'</td><td class="num">'+(x.snapshots?(100*x.priced/x.snapshots).toFixed(1)+'%':'—')+'</td><td>'+esc(Object.entries(x.missingReasons||{}).map(([k,v])=>k.replace(/_/g,' ')+' '+v).join(' · ')||'—')+'</td></tr>').join('');
 const marketCoveragePanel='<div class="aw-drift"><b>ODDS COVERAGE BY MARKET · PROSPECTIVE ARCHIVES</b><p class="note">'+esc(source.marketCoverageNote||'Market-level archive coverage has not yet been measured.')+' Archive dates: '+esc(String(source.marketCoverageArchiveDays||0))+' · Unique market snapshots: '+esc(String(source.marketCoverageSnapshots||0))+'</p><div class="aw-table-wrap"><table class="tbl"><tr><th>Market</th><th>Snapshots</th><th>Priced</th><th>Exact identity</th><th>Alias identity</th><th>Unknown identity</th><th>Fresh at forecast</th><th>Stale</th><th>Priced coverage</th><th>Missing-quote reasons</th></tr>'+coverageRows+'</table></div><p class="note">Missing quotes remain missing; this table does not fill prices or infer coverage for markets absent from archived forecasts.</p></div>';
 const perf=watch.performance||{},drift=Array.isArray(perf.drift)?perf.drift:[];
 const driftRows=drift.map(x=>'<tr><td><b>'+esc(x.market)+'</b><small class="note">'+esc(x.engine)+' · '+esc(x.marketsVersion)+'</small></td><td class="num">'+esc(String(x.baseline.n))+'</td><td class="num">'+(x.baseline.brier==null?'—':Number(x.baseline.brier).toFixed(3))+'</td><td class="num">'+esc(String(x.recent.n))+'</td><td class="num">'+(x.recent.brier==null?'—':Number(x.recent.brier).toFixed(3))+'</td><td class="num">'+(x.brierDelta==null?'—':(x.brierDelta>0?'+':'')+Number(x.brierDelta).toFixed(3))+'</td><td>'+state(x.brierStatus)+'</td><td>'+state(x.roi.status)+'<small class="note">n '+x.roi.baselineN+'/'+x.roi.recentN+'</small></td><td>'+state(x.clv.status)+'<small class="note">n '+x.clv.baselineN+'/'+x.clv.recentN+'</small></td></tr>').join('');
 const driftPanel=drift.length?'<div class="aw-drift"><b>CHRONOLOGICAL MARKET DRIFT · EXACT MARKET + ENGINE</b><p class="note">Previous 30 distinct settled fixtures vs latest 30. Positive Brier delta means the recent window is worse. ROI and CLV require 100 eligible observations in each window.</p><div class="aw-table-wrap"><table class="tbl"><tr><th>Market / engine</th><th>Prior n</th><th>Prior Brier</th><th>Recent n</th><th>Recent Brier</th><th>Δ Brier</th><th>Brier test</th><th>ROI</th><th>CLV</th></tr>'+driftRows+'</table></div></div>':'<div class="aw-drift"><b>CHRONOLOGICAL MARKET DRIFT</b><p class="note">No settled market/engine series are available yet. The laboratory will populate as prospective fixtures settle.</p></div>';
 const regime=sv.regimeWatch||watch.regime||{},regimeGroups=Array.isArray(regime.groups)?regime.groups:[];
 const regimeState=regime.summary&&regime.summary.status||'insufficient_sample';
 const regimeRows=regimeGroups.filter(x=>x.status!=='insufficient_sample').slice(0,60).map(x=>'<tr><td><b>'+esc(x.scope==='competition_market_engine'?(x.league||'Competition')+' · '+x.market:x.market)+'</b><small class="note">'+esc(x.engine)+' · '+esc(x.marketsVersion)+' · '+esc(x.scope)+'</small></td><td class="num">'+esc(String(x.baseline&&x.baseline.fixtures||'—'))+'</td><td class="num">'+esc(String(x.recent&&x.recent.fixtures||'—'))+'</td><td class="num">'+(Number.isFinite(x.distributionPSI)?Number(x.distributionPSI).toFixed(3):'—')+'</td><td class="num">'+(Number.isFinite(x.meanProbabilityDelta)?(x.meanProbabilityDelta>0?'+':'')+(x.meanProbabilityDelta*100).toFixed(1)+' pp':'—')+'</td><td class="num">'+(Number.isFinite(x.baseline&&x.baseline.calibrationGap)?(x.baseline.calibrationGap*100).toFixed(1)+'%':'—')+' → '+(Number.isFinite(x.recent&&x.recent.calibrationGap)?(x.recent.calibrationGap*100).toFixed(1)+'%':'—')+'</td><td>'+state(x.status)+'</td></tr>').join('');
 const regimePanel='<div class="aw-drift"><b>MARKET REGIME & CALIBRATION SHIFT</b><p class="note">'+esc(regime.note||'Regime diagnostics are awaiting sufficient chronological history.')+'</p><div class="om-grid"><div class="om-row"><b>Regime status</b>'+state(regimeState)+'</div><div class="om-row"><b>Eligible cohorts</b><span>'+esc(String(regime.summary&&regime.summary.eligible||0))+'</span></div><div class="om-row"><b>Review signals</b><span>'+esc(String(regime.summary&&regime.summary.reviewSignals||0))+'</span></div><div class="om-row"><b>All cohorts</b><span>'+esc(String(regime.summary&&regime.summary.groups||0))+'</span></div></div><div class="aw-table-wrap"><table class="tbl"><tr><th>Market / cohort</th><th>Prior fixtures</th><th>Recent fixtures</th><th>PSI</th><th>Mean probability Δ</th><th>Calibration gap prior → recent</th><th>Status</th></tr>'+regimeRows+'</table></div><p class="note">PSI ≥ 0.25 is a distribution-shift review trigger. Calibration review requires an absolute recent gap ≥ 10 percentage points and worsening ≥ 8 points. Each window requires 30 distinct fixtures. Insufficient cohorts are withheld, not labelled healthy.</p></div>';
 const input=sv.inputDrift||{},inputGroups=Array.isArray(input.groups)?input.groups:[];
 const inputStatus=input.summary&&input.summary.status||'insufficient_sample';
 const inputFeatureRows=inputGroups.flatMap(g=>(g.features||[]).filter(x=>x.status!=='insufficient_sample').map(x=>'<tr><td><b>'+esc(gscope(g.scope))+' · '+esc(x.key)+'</b></td><td class="num">'+esc(String(x.baselineN))+'</td><td class="num">'+esc(String(x.recentN))+'</td><td class="num">'+(Number.isFinite(x.baselineMean)?Number(x.baselineMean).toFixed(3):'—')+'</td><td class="num">'+(Number.isFinite(x.recentMean)?Number(x.recentMean).toFixed(3):'—')+'</td><td class="num">'+(Number.isFinite(x.standardizedShift)?(x.standardizedShift>0?'+':'')+Number(x.standardizedShift).toFixed(2):'—')+'</td><td>'+state(x.status)+'</td></tr>'));
 const inputPanel='<div class="aw-drift"><b>INPUT-DATA DRIFT LAB · FORECAST-TIME FEATURES</b><p class="note">'+esc(input.note||'Input-data diagnostics are awaiting new prospective feature snapshots.')+'</p><div class="om-grid"><div class="om-row"><b>Input drift status</b>'+state(inputStatus)+'</div><div class="om-row"><b>Prospective feature snapshots</b><span>'+esc(String(input.coverage&&input.coverage.forecasts||0))+'</span></div><div class="om-row"><b>Legacy without feature vectors</b><span>'+esc(String(input.coverage&&input.coverage.legacyWithoutFeatureVector||0))+'</span></div><div class="om-row"><b>Form fully available</b><span>'+esc(String(input.coverage&&input.coverage.formComplete||0))+'</span></div><div class="om-row"><b>Form partial / missing</b><span>'+esc(String(input.coverage&&input.coverage.formPartial||0))+'</span></div><div class="om-row"><b>Review signals</b><span>'+esc(String(input.summary&&input.summary.reviewSignals||0))+'</span></div></div><div class="aw-table-wrap"><table class="tbl"><tr><th>Scope · feature</th><th>Prior n</th><th>Recent n</th><th>Prior mean</th><th>Recent mean</th><th>Shift (SD)</th><th>Status</th></tr>'+inputFeatureRows.join('')+'</table></div><p class="note">Feature windows require 30 distinct fixtures each and 25 valid values per feature. Absolute shift ≥1.5 baseline SD is an investigation prompt. Source freshness is unverified where the provider supplies no source timestamp; do not interpret that as fresh data.</p></div>';
 function gscope(v){return v==='global'?'All competitions':v;}
 const integrity=sv.forecastIntegrity||{};
 const integrityState=integrity.status==='integrity_failure'?'warning':Number(integrity.verified)>0?'healthy':'unknown';
 const integrityPanel='<div class="glass panel aw-integrity"><h4 class="sub">FORECAST PROVENANCE · SHA-256 VERIFICATION</h4><div class="om-grid"><div class="om-row"><b>Verified forecast hashes</b><span>'+esc(String(integrity.verified==null?'N/A':integrity.verified))+'</span></div><div class="om-row"><b>Hash mismatches</b><span>'+esc(String(integrity.failed==null?'N/A':integrity.failed))+'</span></div><div class="om-row"><b>Legacy forecasts without hashes</b><span>'+esc(String(integrity.legacyWithoutHash==null?'N/A':integrity.legacyWithoutHash))+'</span></div><div class="om-row"><b>Verification status</b>'+state(integrity.status||'not_reported')+'</div></div><p class="note">'+esc(integrity.note||'No server-side forecast hash report is available yet.')+'</p><small class="note">Last verification: '+esc(integrity.generatedAt?eatDateTime(integrity.generatedAt):'Not reported')+'</small></div>';
 return integrityPanel+'<div class="glass panel aw-panel"><h4 class="sub">ANOMALY WATCH · CONSERVATIVE DRIFT DETECTION</h4><p class="note">Operational changes are compared with rolling audit history. Insufficient history is reported as unknown, never as healthy.</p>'+(rows||'<p class="note">No operational anomaly diagnostics are available yet.</p>')+sourcePanel+identityEvidencePanel+marketCoveragePanel+driftPanel+regimePanel+inputPanel+'<div class="aw-performance"><b>Prediction-performance drift</b> '+state(perf.status)+'<p class="note">'+esc(perf.note||'Performance anomaly checks are awaiting sufficient verified history.')+'</p><small class="note">Markets with 100+ distinct settled fixtures: '+esc(String(perf.marketsEligible||0))+' · Market/engine series: '+drift.length+'</small></div><p class="note">ROI, hit rate, Brier and CLV are not treated as betting signals. Alerts are investigation prompts, not proof of model degradation.</p><small class="note">Last evaluated: '+esc(watch.generatedAt?eatDateTime(watch.generatedAt):'Not reported')+'</small></div>';
}
function operationalMonitorHTML(sv){
 const dq=sv.dataQuality||{};
 const vault=S.serverVault||null;
 const vaultPanel='<div class="glass panel om-panel"><h4 class="sub">EVIDENCE VAULT · HASH-CHAIN VERIFICATION</h4><div class="om-grid">'+[['Manifest chain',vault?vault.chainStatus.toUpperCase():'Not reported'],['Manifest count',vault?String(vault.manifests):'N/A'],['Latest manifest',vault?(vault.latestManifest||'N/A'):'N/A'],['Current-file drift',vault?(vault.driftStatus||'N/A'):'N/A'],['Evidence files checked',vault?String(vault.currentEvidenceFiles):'N/A']].map(x=>'<div class="om-row"><b>'+esc(x[0])+'</b><span>'+esc(x[1])+'</span></div>').join('')+'</div><p class="note">'+esc(vault&&vault.note||'The Evidence Vault has not published a verification report yet.')+'</p><p class="note">This chain detects broken links and changes against the latest manifest. Git history is the revision timeline; neither is an externally anchored signature or WORM storage.</p></div>';
 const feed=(typeof O5D_FEED_STATUS!=='undefined')?O5D_FEED_STATUS:null;
 const odds=(typeof O5D_ODDS_STATUS!=='undefined')?O5D_ODDS_STATUS:'unknown';
 const stamp=Date.parse(sv.updated||dq.generatedAt||'');
 const age=Number.isFinite(stamp)?Math.max(0,Math.floor((Date.now()-stamp)/60000)):null;
 const fs=feed&&feed.updatedAt?Date.parse(feed.updatedAt):NaN;
 const feedAge=Number.isFinite(fs)?Math.max(0,Math.floor((Date.now()-fs)/60000)):null;
 const state=(v)=>'<span class="om-status" data-state="'+v+'">'+v.toUpperCase()+'</span>';
 const items=[
  ['Server audit freshness',age===null?'Not reported':age+' min ago',age===null?'unknown':age>1440?'critical':age>480?'warning':'healthy','Audit timestamp: '+(sv.updated||dq.generatedAt?eatDateTime(sv.updated||dq.generatedAt):'N/A')],
  ['ESPN fixture feed',feed?(String(feed.succeeded||0)+'/'+String(feed.attempted||0)+' competitions'):'Not reported',!feed||!feed.attempted?'unknown':feed.failed||(feedAge!==null&&feedAge>30)?'warning':'healthy','Fixtures received: '+(feed?feed.fixtureCount:'N/A')+' · Last update: '+(feed&&feed.updatedAt||'N/A')],
  ['OddFeeds snapshot',odds==='ready'?'Loaded in browser':'Unavailable / not loaded',odds==='ready'?'healthy':'unknown','Loaded does not guarantee complete bookmaker or market coverage'],
  ['Settlement queue',String(dq.completedAwaitingSettlement==null?'N/A':dq.completedAwaitingSettlement),Number(dq.oldUnresolvedResults)>0?'critical':Number(dq.completedAwaitingSettlement)>0?'warning':dq.completedAwaitingSettlement==null?'unknown':'healthy','Older than 24h: '+(dq.oldUnresolvedResults==null?'N/A':dq.oldUnresolvedResults)],
  ['Forecast / market attribution',String(dq.fixturesMissingMarketsVersion==null?'N/A':dq.fixturesMissingMarketsVersion)+' fixtures missing market version',dq.fixturesMissingMarketsVersion==null?'unknown':Number(dq.fixturesMissingMarketsVersion)>0?'warning':'healthy','Missing provenance is not inferred from current engine settings'],
  ['Invalid market probabilities',String(dq.selectionsInvalidProbability==null?'N/A':dq.selectionsInvalidProbability),dq.selectionsInvalidProbability==null?'unknown':Number(dq.selectionsInvalidProbability)>0?'critical':'healthy','Every stored market probability must be numeric and within 0–1'],
  ['Missing odds-source audit',String(dq.selectionsMissingOddsAudit==null?'N/A':dq.selectionsMissingOddsAudit),dq.selectionsMissingOddsAudit==null?'unknown':Number(dq.selectionsMissingOddsAudit)>0?'warning':'healthy','A missing quote must have an explicit provider coverage / reason record'],
  ['Missing forecast-time odds',String(dq.selectionsMissingOdds==null?'N/A':dq.selectionsMissingOdds),dq.selectionsMissingOdds==null?'unknown':Number(dq.selectionsMissingOdds)>0?'warning':'healthy','Never backfill with post-forecast prices'],
  ['Duplicate archive records',String(dq.duplicateFixtureIds==null?'N/A':dq.duplicateFixtureIds)+' fixtures / '+String(dq.duplicateMarketKeys==null?'N/A':dq.duplicateMarketKeys)+' markets',(Number(dq.duplicateFixtureIds)||Number(dq.duplicateMarketKeys))?'critical':dq.duplicateFixtureIds==null?'unknown':'healthy','Measured within each prospective archive file'],
  ['Fixture repeats across archives',String(dq.crossArchiveFixtureRepeats==null?'N/A':dq.crossArchiveFixtureRepeats),dq.crossArchiveFixtureRepeats==null?'unknown':Number(dq.crossArchiveFixtureRepeats)>0?'warning':'healthy','Repeated fixture identity is informational; forecasts at different timestamps remain valid separate snapshots'],
  ['Identical forecast-market snapshots across archives',String(dq.crossArchiveDuplicateForecastMarkets==null?'N/A':dq.crossArchiveDuplicateForecastMarkets),dq.crossArchiveDuplicateForecastMarkets==null?'unknown':Number(dq.crossArchiveDuplicateForecastMarkets)>0?'critical':'healthy','Same fixture, kickoff, forecast timestamp and market key repeated across archive files']
 ];
 const rows=items.map(x=>'<div class="om-row"><div class="om-main"><b>'+esc(x[0])+'</b><span>'+esc(x[1])+'</span></div>'+state(x[2])+'<p class="note">'+esc(x[3])+'</p></div>').join('');
 const reasons=Object.entries(dq.oddsMissingReasons||{}).sort((x,y)=>y[1]-x[1]);
 const reasonHTML=reasons.length?'<div class="om-reasons"><b>ODDS COVERAGE DIAGNOSTICS</b>'+reasons.map(x=>'<span>'+esc(x[0].replace(/_/g,' '))+' <strong>'+Number(x[1])+'</strong></span>').join('')+'</div>':'';
 return vaultPanel+anomalyWatchHTML(sv)+'<div class="glass panel om-panel"><h4 class="sub">ORACLE OPERATIONS & INTEGRITY CENTRE</h4><p class="note">Live browser status and latest server-audit evidence. These checks do not certify provider completeness or prediction quality.</p><div class="om-grid">'+rows+'</div>'+reasonHTML+'<p class="note">Healthy means the basic check passed. Unknown means no measurement was supplied. Warnings require inspection; they do not mean a prediction lost.</p></div>';
}
function marketHistoryHTML(sv){
  const dq=sv.dataQuality||{};
  const dqRows=[
    ['Prospective archives scanned',dq.archives],
    ['Fixtures with archived markets',dq.fixtures],
    ['Missing competition IDs',dq.fixturesMissingLeague],
    ['Missing/invalid kickoff timestamps',dq.fixturesMissingKickoff],
    ['Missing forecast timestamps',dq.fixturesMissingForecastAt],
    ['Missing engine identifiers',dq.fixturesMissingEngine],
    ['Missing market-version attribution',dq.fixturesMissingMarketsVersion],
    ['Selections missing market keys',dq.selectionsMissingMarketKey],
    ['Selections missing labels',dq.selectionsMissingLabel],
    ['Invalid / out-of-range probabilities',dq.selectionsInvalidProbability],
    ['Selections without odds-source audit',dq.selectionsMissingOddsAudit],
    ['Selections without verified odds',dq.selectionsMissingOdds],
    ['Selections explicitly marked stale odds',dq.selectionsMarkedStaleOdds],
    ['Selections without CLV snapshots',dq.selectionsMissingCLV],
    ['Cross-archive repeated fixture identities',dq.crossArchiveFixtureRepeats],
    ['Identical cross-archive forecast-market snapshots',dq.crossArchiveDuplicateForecastMarkets],
    ['Completed fixtures awaiting settlement',dq.completedAwaitingSettlement],
    ['Unsettled results older than 24 hours',dq.oldUnresolvedResults]
  ];
  const dqPanel='<div class="glass panel mh-panel"><h4 class="sub">DATA QUALITY & EVIDENCE MONITOR</h4><p class="note">Counts are scanned from prospective archives. Missing odds or CLV means unavailable evidence, not a failed prediction. Unsettled results are not scored until provider completion and fixture identity are verified.</p><div class="mh-scroll"><table class="tbl"><tr><th>Integrity check</th><th>Count</th><th>Status</th></tr>'+dqRows.map(([label,value])=>{const n=Number(value)||0,missing=/Missing|without|awaiting|Unsettled|stale/i.test(label);return '<tr><td>'+esc(label)+'</td><td class="num">'+(value==null?'—':n)+'</td><td>'+(value==null?'NOT REPORTED':n===0?'CLEAR':missing?'REVIEW':'TRACKED')+'</td></tr>';}).join('')+'</table></div><p class="note">Last scan: '+esc(dq.generatedAt?eatDateTime(dq.generatedAt):'Not yet reported')+'. A zero means no issue was detected by this specific check, not that the feed is complete.</p></div>';
  const raw=Object.entries(sv.marketPicks||{}).flatMap(([date,rows])=>(rows||[]).map(p=>({...p,date}))).filter(p=>p&&p.resolved!=null&&Number.isFinite(Number(p.p)));
  /* Deduplicate only identical forecast snapshots. A later forecast for the same fixture/market is a distinct prospective observation. Legacy rows without forecastAt are scoped to their archive date; within-archive duplicates are rejected by the audit pipeline. */
  const seenForecastMarkets=new Set();
  const all=raw.filter(p=>{const snapshot=String(p.forecastAt||p.date||'legacy-date-missing');const id=String(p.matchId||p.id)+'|'+String(p.key||'')+'|'+snapshot;if(seenForecastMarkets.has(id))return false;seenForecastMarkets.add(id);return true;});
  const uniqueFixtures=new Set(all.map(p=>String(p.matchId||p.id))).size;
  /* Model-level evaluation uses one latest prospective forecast per model/fixture/market.
     This is separate from market trend history, which intentionally retains later forecast snapshots. */
  const latestModelRows=new Map();
  raw.slice().sort((a,b)=>String(b.forecastAt||b.date||'').localeCompare(String(a.forecastAt||a.date||''))).forEach(p=>{
    const model=String(p.modelVersion||'legacy-unattributed'),fixture=String(p.matchId||p.id),market=String(p.key||'');
    const id=model+'|'+fixture+'|'+market;
    if(!latestModelRows.has(id))latestModelRows.set(id,p);
  });
  const modelEvaluationRows=Array.from(latestModelRows.values());
  if(!all.length)return operationalMonitorHTML(sv)+dqPanel+'<div class="glass panel"><h4 class="sub">HISTORICAL MARKET TRENDS</h4><p class="note">No independently settled prospective market records yet. Trends appear after archived pre-kickoff forecasts receive verified final results.</p></div>';
  const keys=[...new Set(all.map(p=>p.key))].sort(),bins=[];
  keys.forEach(key=>{const rows=all.filter(p=>p.key===key);for(let b=0;b<5;b++){const lo=b*.2,hi=(b+1)*.2,g=rows.filter(p=>Number(p.p)>=lo&&(b===4?Number(p.p)<=1:Number(p.p)<hi));if(!g.length)continue;const n=g.length,h=g.filter(p=>p.resolved===true).length,mean=g.reduce((s,p)=>s+Number(p.p),0)/n;bins.push({key,lo,hi,n,h,mean,rate:h/n,ci:wilsonInterval(h,n)});}});
  const months={};
  all.forEach(p=>{const d=String(p.date||''),month=d.length>=7?d.slice(0,7):'Unknown',k=month+'|'+p.key,s=months[k]||(months[k]={month,key:p.key,n:0,h:0,sumP:0,brier:0,pricedN:0,stake:0,profit:0,clvN:0,clvSum:0}),prob=Math.min(1,Math.max(0,Number(p.p))),y=p.resolved?1:0;s.n++;s.h+=y;s.sumP+=prob;s.brier+=(prob-y)**2;
    if(p.odds&&p.odds.provider==='OddFeeds'&&p.odds.period==='FT'&&!p.odds.inplay&&p.odds.freshAtForecast===true&&Number(p.odds.price)>1.5){s.pricedN++;s.stake++;s.profit+=y?Number(p.odds.price)-1:-1;}
    if(p.clv&&p.clv.provider==='OddFeeds'&&p.clv.status==='latest-pre-kickoff-snapshot'&&Number.isFinite(Number(p.clv.deltaPp))){s.clvN++;s.clvSum+=Number(p.clv.deltaPp);}
  });
  const monthRows=Object.values(months).sort((a,b)=>b.month.localeCompare(a.month)||a.key.localeCompare(b.key)).slice(0,84);
  const marketSummary=keys.map(key=>{const r=all.filter(p=>p.key===key),n=r.length,h=r.filter(p=>p.resolved===true).length,ci=wilsonInterval(h,n),priced=r.filter(p=>p.odds&&p.odds.provider==='OddFeeds'&&p.odds.period==='FT'&&!p.odds.inplay&&p.odds.freshAtForecast===true&&Number(p.odds.price)>1.5),profit=priced.reduce((s,p)=>s+(p.resolved?Number(p.odds.price)-1:-1),0),clv=r.filter(p=>p.clv&&p.clv.provider==='OddFeeds'&&p.clv.status==='latest-pre-kickoff-snapshot'&&Number.isFinite(Number(p.clv.deltaPp))),meanP=r.reduce((s,p)=>s+Number(p.p),0)/n,brier=r.reduce((s,p)=>s+(Number(p.p)-(p.resolved?1:0))**2,0)/n;
    const fixtureN=new Set(r.map(p=>String(p.matchId||p.id))).size,pricedFixtureN=new Set(priced.map(p=>String(p.matchId||p.id))).size,clvFixtureN=new Set(clv.map(p=>String(p.matchId||p.id))).size;
    const evidenceTier=count=>count<30?'VERY SMALL':count<100?'LIMITED':'100+ FIXTURES';
    return '<tr><td><b>'+esc(t(r[0].label||key))+'</b></td><td class="num">'+n+'</td><td class="num">'+fixtureN+'</td><td class="num">'+(h/n*100).toFixed(1)+'%</td><td class="num">'+(ci[0]*100).toFixed(1)+'–'+(ci[1]*100).toFixed(1)+'%</td><td class="num">'+(meanP*100).toFixed(1)+'%</td><td class="num">'+brier.toFixed(3)+'</td><td>' + evidenceTier(fixtureN) + '</td><td class="num">'+priced.length+' / '+pricedFixtureN+'</td><td class="num">'+(priced.length?(profit/priced.length*100).toFixed(1)+'%':'—')+'</td><td><span class="tag">'+(priced.length?evidenceTier(pricedFixtureN):'NO DATA')+'</span></td><td class="num">'+clv.length+' / '+clvFixtureN+'</td><td class="num">'+(clv.length?(clv.reduce((s,p)=>s+Number(p.clv.deltaPp),0)/clv.length).toFixed(2)+' pp':'—')+'</td><td><span class="tag">'+(clv.length?evidenceTier(clvFixtureN):'NO DATA')+'</span></td></tr>';
  }).join('');
  const calibration=bins.map(b=>'<tr><td>'+esc(t((all.find(p=>p.key===b.key)||{}).label||b.key))+'</td><td>'+(b.lo*100)+'–'+(b.hi*100)+'%</td><td class="num">'+b.n+'</td><td class="num">'+(b.mean*100).toFixed(1)+'%</td><td class="num">'+(b.rate*100).toFixed(1)+'%</td><td class="num">'+(b.ci[0]*100).toFixed(1)+'–'+(b.ci[1]*100).toFixed(1)+'%</td><td class="num">'+((b.rate-b.mean)*100>0?'+':'')+((b.rate-b.mean)*100).toFixed(1)+' pp</td><td><span class="tag">'+(b.n<20?'SPARSE':'BUILDING')+'</span></td></tr>').join('');
  const trend=monthRows.map(r=>'<tr><td>'+esc(r.month)+'</td><td>'+esc(t((all.find(p=>p.key===r.key)||{}).label||r.key))+'</td><td class="num">'+r.n+'</td><td class="num">'+(r.h/r.n*100).toFixed(1)+'%</td><td class="num">'+(r.sumP/r.n*100).toFixed(1)+'%</td><td class="num">'+(r.brier/r.n).toFixed(3)+'</td><td class="num">'+r.pricedN+'</td><td class="num">'+(r.pricedN?(r.profit/r.stake*100).toFixed(1)+'%':'—')+'</td><td class="num">'+r.clvN+'</td><td class="num">'+(r.clvN?(r.clvSum/r.clvN).toFixed(2)+' pp':'—')+'</td></tr>').join('');
  const grouped={};
  all.forEach(p=>{const league=String(p.league||'Unattributed / legacy'),key=league+'|'+p.key,g=grouped[key]||(grouped[key]={league,key:p.key,n:0,h:0,sumP:0,brier:0,fixtures:new Set(),models:new Set()});const prob=Math.min(1,Math.max(0,Number(p.p))),y=p.resolved?1:0;g.n++;g.h+=y;g.sumP+=prob;g.brier+=(prob-y)**2;g.fixtures.add(String(p.matchId||p.id));if(p.modelVersion)g.models.add(p.modelVersion);});
  const leagueRows=Object.values(grouped).sort((a,b)=>a.league.localeCompare(b.league)||a.key.localeCompare(b.key));
  const leagueTable=leagueRows.map(r=>'<tr><td>'+esc(r.league)+'</td><td>'+esc(t((all.find(p=>p.key===r.key)||{}).label||r.key))+'</td><td class="num">'+r.n+'</td><td class="num">'+r.fixtures.size+'</td><td class="num">'+(r.h/r.n*100).toFixed(1)+'%</td><td class="num">'+(r.sumP/r.n*100).toFixed(1)+'%</td><td class="num">'+(r.brier/r.n).toFixed(3)+'</td><td>'+(r.fixtures.size<30?'VERY SMALL':r.fixtures.size<100?'LIMITED':'DEVELOPING')+'</td></tr>').join('');
  const modelGroups={};
  all.forEach(p=>{const model=String(p.modelVersion||'legacy-unattributed'),g=modelGroups[model]||(modelGroups[model]={model,n:0,h:0,sumP:0,brier:0,fixtures:new Set()});const prob=Math.min(1,Math.max(0,Number(p.p))),y=p.resolved?1:0;g.n++;g.h+=y;g.sumP+=prob;g.brier+=(prob-y)**2;g.fixtures.add(String(p.matchId||p.id));});
  const modelRows=Object.values(modelGroups).sort((a,b)=>a.model.localeCompare(b.model)).map(r=>'<tr><td>'+esc(r.model)+'</td><td class="num">'+r.n+'</td><td class="num">'+r.fixtures.size+'</td><td class="num">'+(r.h/r.n*100).toFixed(1)+'%</td><td class="num">'+(r.sumP/r.n*100).toFixed(1)+'%</td><td class="num">'+(r.brier/r.n).toFixed(3)+'</td><td>'+(r.fixtures.size<30?'VERY SMALL':r.fixtures.size<100?'LIMITED':'DEVELOPING')+'</td></tr>').join('');
  /* Reliability diagnostics and paired model evaluation use latest per-model fixture-market forecasts only. */
  const modelReliability={};
  modelEvaluationRows.forEach(p=>{
    const model=String(p.modelVersion||'legacy-unattributed'),g=modelReliability[model]||(modelReliability[model]={model,n:0,h:0,sumP:0,brier:0,logLoss:0,fixtures:new Set(),bins:Array.from({length:10},()=>({n:0,p:0,y:0}))});
    const prob=Math.min(1-1e-12,Math.max(1e-12,Number(p.p))),y=p.resolved===true?1:0,bin=Math.min(9,Math.floor(prob*10));
    g.n++;g.h+=y;g.sumP+=prob;g.brier+=(prob-y)**2;g.logLoss+=-(y*Math.log(prob)+(1-y)*Math.log(1-prob));g.fixtures.add(String(p.matchId||p.id));
    g.bins[bin].n++;g.bins[bin].p+=prob;g.bins[bin].y+=y;
  });
  const reliabilityRows=Object.values(modelReliability).sort((a,b)=>a.model.localeCompare(b.model)).map(g=>{
    const ece=g.bins.reduce((sum,b)=>sum+(b.n/g.n)*(b.n?Math.abs(b.y/b.n-b.p/b.n):0),0);
    const tier=g.fixtures.size<30?'VERY SMALL':g.fixtures.size<100?'LIMITED':'LARGER SAMPLE';
    return '<tr><td>'+esc(g.model)+'</td><td class="num">'+g.n+'</td><td class="num">'+g.fixtures.size+'</td><td class="num">'+(g.brier/g.n).toFixed(4)+'</td><td class="num">'+(g.logLoss/g.n).toFixed(4)+'</td><td class="num">'+(ece*100).toFixed(2)+' pp</td><td class="num">'+(g.sumP/g.n*100).toFixed(1)+'%</td><td class="num">'+(g.h/g.n*100).toFixed(1)+'%</td><td><span class="tag">'+tier+'</span></td></tr>';
  }).join('');
  const bmGroups=new Map();
  const bmFamily=k=>['H','D','A'].includes(k)?['1X2',['H','D','A']]:['BttsY','BttsN'].includes(k)?['BTTS',['BttsY','BttsN']]:((m=>m?['TOTALS '+m[2],['O'+m[2],'U'+m[2]]]:null)(String(k).match(/^([OU])(\d+(?:\.\d+)?)$/)));
  modelEvaluationRows.forEach(p=>{
    const f=bmFamily(String(p.key||'')),o=p.odds,ft=Date.parse(p.forecastAt||''),qt=o&&Date.parse(o.datetime||'');
    if(!f||!o||o.provider!=='OddFeeds'||o.period!=='FT'||o.inplay!==false||o.freshAtForecast!==true||!Number.isFinite(ft)||!Number.isFinite(qt)||qt>ft||ft-qt>900000||Number(o.price)<=1||!o.bookmaker||o.bookmaker==='Unknown'||!o.snapshotAt)return;
    const id=[String(p.matchId||p.id),p.forecastAt,f[0],o.bookmaker,o.snapshotAt].join('|');
    const g=bmGroups.get(id)||{fixture:String(p.matchId||p.id),family:f[0],keys:f[1],book:o.bookmaker,rows:[],times:[]};
    g.rows.push(p);g.times.push(qt);bmGroups.set(id,g);
  });
  const bmLatest=new Map();
  bmGroups.forEach(g=>{
    const map=new Map();g.rows.forEach(p=>{if(!map.has(p.key))map.set(p.key,p);});
    if(g.rows.length!==g.keys.length||g.keys.some(k=>!map.has(k))||Math.max(...g.times)-Math.min(...g.times)>300000)return;
    const y=g.keys.map(k=>map.get(k).resolved===true?1:0);if(y.reduce((a,b)=>a+b,0)!==1)return;
    const prices=g.keys.map(k=>Number(map.get(k).odds.price)),raw=prices.map(x=>1/x),sum=raw.reduce((a,b)=>a+b,0),op=g.keys.map(k=>Number(map.get(k).p)),mp=raw.map(x=>x/sum);
    if(!Number.isFinite(sum)||sum<=0||op.some(x=>!Number.isFinite(x)||x<0||x>1))return;
    const actual=y.indexOf(1),q1=Math.min(1-1e-15,Math.max(1e-15,op[actual])),q2=Math.min(1-1e-15,Math.max(1e-15,mp[actual]));
    const item={fixture:g.fixture,family:g.family,book:g.book,quoteAt:Math.max(...g.times),ob:op.reduce((a,x,i)=>a+(x-y[i])**2,0),mb:mp.reduce((a,x,i)=>a+(x-y[i])**2,0),ol:-Math.log(q1),ml:-Math.log(q2),oc:op.map((p,i)=>({p,y:y[i]})),mc:mp.map((p,i)=>({p,y:y[i]}))};
    item.delta=item.ob-item.mb;const key=g.fixture+'|'+g.family,old=bmLatest.get(key);if(!old||item.quoteAt>old.quoteAt)bmLatest.set(key,item);
  });
  const bmAgg={};bmLatest.forEach(x=>{const g=bmAgg[x.family]||(bmAgg[x.family]={family:x.family,rows:[],oc:[],mc:[]});g.rows.push(x);g.oc.push(...x.oc);g.mc.push(...x.mc);});
  const bmECE=a=>{const b=Array.from({length:10},()=>({n:0,p:0,y:0}));a.forEach(x=>{const z=b[Math.min(9,Math.floor(x.p*10))];z.n++;z.p+=x.p;z.y+=x.y;});return b.reduce((s,x)=>s+x.n/Math.max(1,a.length)*(x.n?Math.abs(x.p/x.n-x.y/x.n):0),0);};
  const bmRows=Object.values(bmAgg).sort((a,b)=>a.family.localeCompare(b.family)).map(g=>{const n=g.rows.length,d=g.rows.map(x=>x.delta),mean=d.reduce((a,b)=>a+b,0)/n,v=n>1?d.reduce((a,x)=>a+(x-mean)**2,0)/(n-1):0,se=n>1?Math.sqrt(v/n):0;return '<tr><td>'+esc(g.family)+'</td><td>'+n+'</td><td>'+g.rows.map(x=>x.book).filter((x,i,a)=>a.indexOf(x)===i).length+'</td><td>'+(g.rows.reduce((a,x)=>a+x.ob,0)/n).toFixed(4)+'</td><td>'+(g.rows.reduce((a,x)=>a+x.mb,0)/n).toFixed(4)+'</td><td>'+mean.toFixed(4)+'</td><td>'+(mean-1.96*se).toFixed(4)+' to '+(mean+1.96*se).toFixed(4)+'</td><td>'+(g.rows.reduce((a,x)=>a+x.ol,0)/n).toFixed(4)+'</td><td>'+(g.rows.reduce((a,x)=>a+x.ml,0)/n).toFixed(4)+'</td><td>'+(bmECE(g.oc)*100).toFixed(2)+' pp</td><td>'+(bmECE(g.mc)*100).toFixed(2)+' pp</td><td>'+(n<30?'VERY SMALL':n<100?'LIMITED':'LARGER SAMPLE')+'</td></tr>';}).join('');
  const pairedBuckets=new Map();
  modelEvaluationRows.forEach(p=>{
    const fixture=String(p.matchId||p.id),key=String(p.key||''),id=fixture+'|'+key,group=pairedBuckets.get(id)||[];
    group.push({model:String(p.modelVersion||'legacy-unattributed'),fixture,key,p});pairedBuckets.set(id,group);
  });
  const pairedComparisons=new Map();let pairedOutcomeMismatches=0;
  pairedBuckets.forEach(group=>{
    if(group.length<2)return;
    const outcomes=new Set(group.map(x=>x.p.resolved===true?1:0));
    if(outcomes.size!==1){pairedOutcomeMismatches++;return;}
    group.sort((a,b)=>a.model.localeCompare(b.model));
    for(let i=0;i<group.length;i++)for(let j=i+1;j<group.length;j++){
      const a=group[i],b=group[j],probA=Math.min(1,Math.max(0,Number(a.p.p))),probB=Math.min(1,Math.max(0,Number(b.p.p))),y=a.p.resolved===true?1:0;
      const delta=(probA-y)**2-(probB-y)**2,id=a.key+'|'+a.model+'|'+b.model;
      const acc=pairedComparisons.get(id)||{key:a.key,modelA:a.model,modelB:b.model,n:0,sum:0,sumSq:0,fixtures:new Set()};
      if(acc.fixtures.has(a.fixture))continue;
      acc.fixtures.add(a.fixture);acc.n++;acc.sum+=delta;acc.sumSq+=delta*delta;pairedComparisons.set(id,acc);
    }
  });
  const pairedRows=Array.from(pairedComparisons.values()).sort((a,b)=>a.key.localeCompare(b.key)||a.modelA.localeCompare(b.modelA)||a.modelB.localeCompare(b.modelB)).map(r=>{
    const mean=r.sum/r.n,variance=r.n>1?Math.max(0,(r.sumSq-r.sum*r.sum/r.n)/(r.n-1)):0,se=r.n>1?Math.sqrt(variance/r.n):0,lo=mean-1.96*se,hi=mean+1.96*se;
    const tier=r.n<30?'VERY SMALL':r.n<100?'LIMITED':'LARGER SAMPLE';
    return '<tr><td>'+esc(t((all.find(p=>p.key===r.key)||{}).label||r.key))+'</td><td>'+esc(r.modelA)+'</td><td>'+esc(r.modelB)+'</td><td class="num">'+r.n+'</td><td class="num">'+mean.toFixed(4)+'</td><td class="num">'+lo.toFixed(4)+' to '+hi.toFixed(4)+'</td><td><span class="tag">'+tier+'</span></td></tr>';
  }).join('');

  return operationalMonitorHTML(sv)+dqPanel+'<div class="glass panel mh-panel"><h4 class="sub">MARKET-BY-MARKET PERFORMANCE & UNCERTAINTY</h4><p class="note">Settled unique fixtures: '+uniqueFixtures+' · settled fixture/market observations: '+all.length+'. Hit-rate intervals are 95% Wilson intervals. Forecast, ROI and CLV evidence tiers use their own distinct-fixture denominators: fewer than 30 = VERY SMALL, 30–99 = LIMITED, 100+ = LARGER SAMPLE. Price metrics include only eligible archived OddFeeds full-time pre-match quotes above 1.50; ROI is gross flat-stake 1u before fees. CLV is a same-bookmaker raw implied-probability movement proxy, not de-vigged closing-line value. Tiers quantify sample size only and do not correct for model selection, league shifts or correlated markets. Duplicate fixture/market snapshots are removed before scoring.</p><div class="mh-scroll"><table class="tbl"><tr><th>Market</th><th>Selections</th><th>Fixtures</th><th>Hit rate</th><th>95% interval</th><th>Mean forecast</th><th>Brier</th><th>Forecast evidence</th><th>Priced bets / fixtures</th><th>Gross ROI (1u)</th><th>ROI evidence</th><th>CLV observations / fixtures</th><th>Mean CLV proxy</th><th>CLV evidence</th></tr>'+marketSummary+'</table></div></div>'
  +'<div class="glass panel mh-panel"><h4 class="sub">CONFIDENCE CALIBRATION BY MARKET</h4><p class="note">Observed hit frequency is compared with mean forecast probability in 20-point confidence bands. Bins with fewer than 20 observations are marked sparse; do not interpret them as stable calibration estimates.</p><div class="mh-scroll"><table class="tbl"><tr><th>Market</th><th>Forecast band</th><th>n</th><th>Mean forecast</th><th>Observed</th><th>95% observed interval</th><th>Gap</th><th>Evidence</th></tr>'+calibration+'</table></div></div>'
  +'<div class="glass panel mh-panel"><h4 class="sub">HISTORICAL MONTHLY TRENDS</h4><p class="note">Only prospective forecasts settled against verified provider results are included. ROI uses a flat one-unit stake at the archived, fresh, pre-match quote above 1.50. CLV is a same-bookmaker raw implied-probability movement proxy from the latest captured pre-kickoff quote—not a de-vigged official closing line.</p><div class="mh-scroll"><table class="tbl"><tr><th>Month</th><th>Market</th><th>n</th><th>Hit rate</th><th>Mean forecast</th><th>Brier</th><th>Priced n</th><th>ROI</th><th>CLV n</th><th>Mean CLV proxy</th></tr>'+trend+'</table></div></div>'

  +'<div class="glass panel mh-panel"><h4 class="sub">LEAGUE × MARKET PERFORMANCE</h4><p class="note">Grouped by competition code stored with the original prospective forecast. Fixture count is shown separately because multiple markets from one match are correlated. Legacy records without provenance remain unattributed.</p><div class="mh-scroll"><table class="tbl"><tr><th>League code</th><th>Market</th><th>Market n</th><th>Fixtures</th><th>Hit rate</th><th>Mean forecast</th><th>Brier</th><th>Evidence</th></tr>'+leagueTable+'</table></div></div>'
  +'<div class="glass panel mh-panel"><h4 class="sub">PREDICTION ENGINE VERSION TRACKING</h4><p class="note">Version labels come from immutable forecast provenance captured before kickoff. Older rows are marked legacy/unattributed rather than guessed. These are recorded engine-version labels, not proof of independently trained models.</p><div class="mh-scroll"><table class="tbl"><tr><th>Engine version</th><th>Market n</th><th>Fixtures</th><th>Hit rate</th><th>Mean forecast</th><th>Brier</th><th>Evidence</th></tr>'+modelRows+'</table></div></div>'
  +'<div class="glass panel mh-panel"><h4 class="sub">MODEL RELIABILITY & CALIBRATION CENTRE</h4><p class="note">One latest archived prospective forecast per model, fixture and market is evaluated. Brier and log-loss are proper scoring rules (lower is better). ECE is the 10-bin expected calibration error; lower is better but binning-sensitive. Mean forecast and observed rate expose systematic over- or under-confidence. Sample tiers use distinct fixtures, not raw snapshots.</p><div class="mh-scroll"><table class="tbl"><tr><th>Engine version</th><th>Market n</th><th>Fixtures</th><th>Brier ↓</th><th>Log-loss ↓</th><th>ECE ↓</th><th>Mean forecast</th><th>Observed</th><th>Evidence</th></tr>'+(reliabilityRows||'<tr><td colspan="9">NO SETTLED MODEL-VERSION FORECASTS AVAILABLE.</td></tr>')+'</table></div></div>'
  +'<div class="glass panel mh-panel"><h4 class="sub">PAIRED MODEL-VERSION COMPARISON</h4><p class="note">Brier-score differences use only the same settled fixture and market predicted by both recorded versions, with one latest forecast per model/fixture/market. Δ Brier = Version A minus Version B: negative favours A; positive favours B. Intervals are approximate paired 95% normal intervals and remain descriptive, especially at small sample sizes. Pairs with conflicting settled outcomes are excluded ('+pairedOutcomeMismatches+' excluded groups). No pair is fabricated when versions do not overlap.</p><div class="mh-scroll"><table class="tbl"><tr><th>Market</th><th>Version A</th><th>Version B</th><th>Paired fixtures</th><th>Δ Brier (A−B)</th><th>Approx. 95% interval</th><th>Evidence</th></tr>'+(pairedRows||'<tr><td colspan="7">NO PAIRED MODEL-VERSION FIXTURES YET — comparison requires two recorded versions on the same settled fixture and market.</td></tr>')+'</table></div></div>'
  +'<div class="glass panel mh-panel"><h4 class="sub">MARKET vs ORACLE — PAIRED BENCHMARK</h4><p class="note">Settled prospective fixtures only. Complete 1X2, BTTS and totals outcome sets are required. Quotes must share bookmaker and snapshot, be pre-match, no later than forecast time, no more than 15 minutes old, and within five minutes of each other. Odds are normalized to remove overround. Double chance is excluded because outcomes overlap. Delta Brier = ORACLE minus bookmaker; negative favours ORACLE. ECE uses ten bins. No retrospective odds are used.</p><div class="mh-scroll"><table class="tbl"><tr><th>Market</th><th>Fixtures</th><th>Bookmakers</th><th>ORACLE Brier</th><th>Market Brier</th><th>Delta Brier</th><th>95% interval</th><th>ORACLE log-loss</th><th>Market log-loss</th><th>ORACLE ECE</th><th>Market ECE</th><th>Evidence</th></tr>'+(bmRows||'<tr><td colspan="12">NO ELIGIBLE PAIRED FIXTURE-MARKETS YET.</td></tr>')+'</table></div></div>';
}
function btPanel(bt){
  return '<div class="glass panel" style="margin-top:14px"><p class="note">Prospective-only evaluation: forecasts must be archived before kickoff. Retrospective archives are excluded. Valid resolved sample: '+bt.n+' · retrospective archives skipped: '+(bt.skippedRetro||0)+'</p>'
  + '<div class="hero" style="margin-bottom:12px">'
  + stat(t('results'), bt.n, t('ft_bt'))
  + stat(t('hits'), bt.hits, '—')
  + stat(t('rate'), bt.rate!=null?(bt.rate*100).toFixed(1)+'%':'—', t('mm_hitr'))
  + stat(t('mm_meanp'), bt.meanP!=null?pct(bt.meanP):'—','—')
  + '</div>'
  + '<table class="tbl"><tr><th>'+t('market')+'</th><th>'+t('results')+'</th><th>'+t('hits')+'</th><th>'+t('rate')+'</th></tr>'
  + Object.entries(bt.perMarket).map(([k,v])=>'<tr><td><b>'+esc(k)+'</b></td><td class="num">'+v.n+'</td><td class="num">'+v.h+'</td><td class="num '+(v.h/v.n>=0.5?'hit':'miss')+'">'+((v.h/v.n)*100).toFixed(1)+'%</td></tr>').join('')
  + '</table>'
  + '<h4 class="sub">'+t('day')+'-by-'+t('day')+'</h4>'
  + '<table class="tbl"><tr><th>'+t('day')+'</th><th>'+t('match')+'</th><th>'+t('market')+'</th><th>'+t('pick')+'</th><th>'+t('pred')+'</th><th>'+t('ft_bt')+'</th></tr>'
  + bt.rows.map(r=>'<tr><td>'+r.d.slice(5)+'</td><td>'+esc(r.match)+'</td><td>'+esc(t(r.label))+'</td><td>'+esc(r.sel)+'</td><td class="num">'+pct(r.p)+'</td><td>'+(r.hit?'<span class="hit">✓</span>':'<span class="miss">✗</span>')+'</td></tr>').join('')
  + '</table></div>';
}

/* ================= model matrix ================= */
function modelFamilyWorkspace(sample){
  const families=[
    {key:'POI',name:'Poisson',desc:'Goal-count baseline with adjusted attack and defence strengths.',weight:.22},
    {key:'DC',name:'Dixon–Coles',desc:'Low-score dependence adjustment for draw and narrow-score behaviour.',weight:.18},
    {key:'ELO',name:'Elo proxy',desc:'Relative team-strength probabilities with home-advantage sensitivity.',weight:.12},
    {key:'NB',name:'Negative binomial',desc:'Goal-count model with over-dispersion sensitivity.',weight:.14},
    {key:'FORM',name:'Form-weighted',desc:'Recent form sensitivity applied to the scoring intensities.',weight:.18},
    {key:'BAY',name:'Bayesian shrinkage',desc:'Team rates partially pooled toward the league scoring baseline.',weight:.16}
  ];
  const active=sample.filter(m=>S.preds[m.id]&&Array.isArray(S.preds[m.id].models));
  const count=active.length;
  const cards=families.map(f=>{
    const rows=active.flatMap(m=>{
      const p=S.preds[m.id];
      const models=(p.models||[]).filter(x=>x.family===f.key);
      return models.map(mo=>{
        const z=mo.M?matrixTotals(mo.M):mo.x12;
        return z?{h:z.h,d:z.d,a:z.a}:null;
      }).filter(Boolean);
    });
    const avg=k=>rows.length?rows.reduce((n,r)=>n+r[k],0)/rows.length:null;
    const fixtureRows=active.map(m=>(S.preds[m.id].models||[]).filter(x=>x.family===f.key).map(mo=>{
      const z=mo.M?matrixTotals(mo.M):mo.x12;
      return z?{h:z.h,d:z.d,a:z.a}:null;
    }).filter(Boolean));
    const vals=['h','d','a'].map(k=>{
      const ranges=fixtureRows.filter(x=>x.length>1).map(x=>Math.max(...x.map(r=>r[k]))-Math.min(...x.map(r=>r[k])));
      return ranges.length?ranges.reduce((n,v)=>n+v,0)/ranges.length:null;
    });
    const spread=vals.some(Number.isFinite)?Math.max(...vals.filter(Number.isFinite)):null;
    return '<article class="oi-family"><div class="oi-family-top"><span class="oi-family-code">'+f.key+'</span><span class="oi-family-weight">'+(f.weight*100).toFixed(0)+'% ensemble weight</span></div>'
      +'<h3>'+f.name+'</h3><p>'+f.desc+'</p><div class="oi-family-meta"><b>'+(count?rows.length/(count*4)*100:0).toFixed(0)+'%</b><span>specification coverage</span><b>'+rows.length+'</b><span>active outputs</span></div>'
      +(rows.length?'<div class="oi-family-bars">'+[['HOME',avg('h')],['DRAW',avg('d')],['AWAY',avg('a')]].map(x=>'<div><span>'+x[0]+'</span><i><em style="width:'+(x[1]*100).toFixed(1)+'%"></em></i><b>'+(x[1]*100).toFixed(1)+'%</b></div>').join('')+'</div><div class="oi-family-foot">Mean within-fixture sensitivity range: '+(spread*100).toFixed(1)+' pp</div>':'<div class="oi-family-foot">No current fixture outputs available.</div>')
      +'</article>';
  }).join('');
  return '<section class="oi-model-workspace"><div class="oi-section-head"><div><span class="oi-kicker">MODEL ARCHITECTURE / LIVE COVERAGE</span><h3>Six model families · 24 specifications</h3><p>Family-level averages are calculated from the currently available fixture outputs shown below. Coverage is not a measure of predictive accuracy.</p></div><div class="oi-model-count"><b>'+count+'</b><span>sampled fixtures with model output</span></div></div>'
    +'<div class="oi-family-grid">'+cards+'</div>'
    +'<p class="oi-model-caveat">Architecture note: each family contains four parameter variants. These specifications are related statistical configurations—not 24 independent AI agents. Their agreement is descriptive consensus, not proof of calibration or accuracy.</p></section>';
}
function renderModels(){
  const el = document.getElementById('v-models');
  const sample = S.matches.filter(m=>S.preds[m.id]).slice(0,10);
  el.innerHTML = '<h2 class="sec">'+t('mm_title')+'</h2><p class="note" style="margin-bottom:14px">'+t('mm_sub')+'</p>'
  + modelFamilyWorkspace(sample)
  + '<div class="grid2">'
  + '<div class="glass panel"><h4 class="sub" style="margin-top:0">'+t('mm_calib')+'</h4><p class="note">'+t('mm_calib_sub')+'</p>'
  + '<div class="hero" style="grid-template-columns:1fr 1fr;margin-top:12px">'
  + stat(t('mm_n'), auditMetrics().n,'—') + stat(t('mm_brier'), auditMetrics().n?auditMetrics().brier.toFixed(3):'—','—')
  + stat(t('mm_logloss'), auditMetrics().n?auditMetrics().logLoss.toFixed(3):'—','—')
  + stat(t('mm_ece'), auditMetrics().n?auditMetrics().ece.toFixed(3):'—','—')
  + '</div></div></div>'
  + '<h2 class="sec">'+t('lb_title')+'</h2><p class="note" style="margin-bottom:12px">'+t('lb_sub')+'</p>'
  + lbPanel()
  + '<h2 class="sec">'+t('cons_title')+'</h2>'
  + (sample.length? '<div class="grid2">'+sample.map(m=>{
      const p = S.preds[m.id];
      return '<div class="glass panel"><div style="font-weight:800;margin-bottom:4px;cursor:pointer" onclick="openMatch(\\''+m.id+'\\')">'+esc(m.home.name)+' — '+esc(m.away.name)+'</div>'
      + '<div class="note" style="margin-bottom:8px">'+esc(m.leagueName)+' · λ '+p.lamH.toFixed(2)+' / '+p.lamA.toFixed(2)+'</div>'
      + p.models.map(mo=>{
        const pr = mo.M ? (()=>{const mt=matrixTotals(mo.M);return {h:mt.h,d:mt.d,a:mt.a};})() : mo.x12;
        return '<div class="consrow"><span class="cm">'+mo.key+'</span><div class="cb"><i style="width:'+(pr.h*100)+'%;background:linear-gradient(90deg,var(--cy),var(--gr))"></i></div><span class="cv">'+pctn(pr.h)+'%</span></div>';
      }).join('')
      + '<div class="consrow" style="border-top:1px solid var(--stroke);padding-top:8px"><span class="cm" style="color:var(--cy)">Σ</span><div class="cb"><i style="width:'+(p.x12.h*100)+'%"></i></div><span class="cv" style="color:var(--cy)">'+pctn(p.x12.h)+'%</span></div></div>';
    }).join('')+'</div>' : (S.loading?skels(4):'<div class="glass empty">'+t('nores')+'</div>'));
  el.innerHTML += typeof renderAIConsensusPanel==='function' ? renderAIConsensusPanel() : '';
}

/* ================= statistics panel ================= */
async function renderStats(){
  const el = document.getElementById('v-stats');
  if(!S.statsReady){
    el.innerHTML = '<h2 class="sec">'+t('st_title')+'</h2>'+skels(6);
    await Promise.all(O5D_LEAGUES.map(l=>fetchStandings(l.slug, currentSeasonYear())));
    S.statsReady = true;
    renderView();
    return;
  }
  const sel = S.statsLeague || 'all';
  const chips = '<div class="filters"><span class="chip'+(sel==='all'?' on':'')+'" onclick="S.statsLeague=\'all\';renderView()">'+t('t_all')+'</span>'
    + O5D_LEAGUES.filter(l=>(S.standings[l.slug]||[]).length).map(l=>
      '<span class="chip'+(sel===l.slug?' on':'')+'" onclick="S.statsLeague=\''+l.slug+'\';renderView()">'+esc(l.n)+'</span>').join('')
    + '</div>';
  let body = '';
  if(sel==='all'){
    const agg = O5D_LEAGUES.map(l=>{
      const rows = S.standings[l.slug]||[];
      if(!rows.length) return null;
      const gp = rows.reduce((s,r)=>s+r.gp,0), gf = rows.reduce((s,r)=>s+r.gf,0), ga = rows.reduce((s,r)=>s+r.ga,0);
      const best = rows.slice().sort((a,b)=>(b.pts/b.gp)-(a.pts/a.gp))[0];
      const bAtk = rows.slice().sort((a,b)=>(b.gf/b.gp)-(a.gf/a.gp))[0];
      const bDef = rows.slice().sort((a,b)=>(a.ga/a.gp)-(b.ga/b.gp))[0];
      return {slug:l.slug, name:l.n, flag:l.c, n:rows.length, gp, avg: gp?((gf+ga)/(2*gp)).toFixed(2):'—', best, bAtk, bDef};
    }).filter(Boolean).sort((a,b)=>b.avg-a.avg);
    body = '<div class="glass panel"><h4 class="sub" style="margin-top:0">'+t('st_pulse')+'</h4>'
    + '<table class="tbl sortable"><tr><th>'+t('ph_league')+'</th><th class="num">'+t('st_teams')+'</th><th class="num">'+t('st_gp')+'</th><th class="num">'+t('st_avg')+'</th><th>'+t('st_best')+'</th><th>'+t('st_attack')+'</th><th>'+t('st_defense')+'</th></tr>'
    + agg.map(x=>'<tr style="cursor:pointer" onclick="S.statsLeague=\''+x.slug+'\'"><td>'+x.flag+' <b>'+esc(x.name)+'</b></td><td class="num">'+x.n+'</td><td class="num">'+x.gp+'</td><td class="num" style="color:var(--pk)">'+x.avg+'</td><td>'+esc(x.best.name)+' <span class="note">'+(x.best.pts/x.best.gp).toFixed(2)+'</span></td><td>'+esc(x.bAtk.name)+' <span class="note">'+(x.bAtk.gf/x.bAtk.gp).toFixed(1)+'/g</span></td><td>'+esc(x.bDef.name)+' <span class="note">'+(x.bDef.ga/x.bDef.gp).toFixed(1)+'/g</span></td></tr>').join('')
    + '</table></div>';
  } else {
    const lg = O5D_LEAGUES.find(l=>l.slug===sel) || {n:sel};
    const rows = (S.standings[sel]||[]).map(r=>({ ...r, gd:r.gf-r.ga, ppg:+(r.gp?(r.pts/r.gp):0).toFixed(2) }));
    const k = S.statSort.key, dir = S.statSort.dir;
    rows.sort((a,b)=>(a[k]-b[k])*dir || a.name.localeCompare(b.name));
    const th = (key,label)=>'<th class="num sortable" onclick="sortStats(\''+key+'\')">'+label+(S.statSort.key===key?(dir<0?' ▼':' ▲'):'')+'</th>';
    body = '<div class="glass panel"><h4 class="sub" style="margin-top:0">'+esc(lg.n)+' — '+t('st_standings')+'</h4>'
    + '<table class="tbl sortable"><tr><th>#</th><th>Team</th>'
    + th('gp','P')+th('w','W')+th('d','D')+th('l','L')+th('gf','GF')+th('ga','GA')+th('gd','GD')+th('pts','Pts')+th('ppg','PPG')
    + '</tr>'
    + rows.map((r,i)=>'<tr><td class="num">'+(i+1)+'</td><td>'+(r.logo?'<img src="'+esc(r.logo)+'" style="width:18px;height:18px;vertical-align:-3px;margin-right:7px" loading="lazy">':'')+esc(r.name)+'</td>'
      + ['gp','w','d','l','gf','ga','gd','pts','ppg'].map(kk=>'<td class="num'+(kk==='pts'||kk==='ppg'?'" style="color:var(--pk)':'')+'">'+(typeof r[kk]==='number'?r[kk]:r[kk])+'</td>').join('')+'</tr>').join('')
    + '</table></div>';
    if(rows.length && rows.some(r=>r.gp>0)){
      const nT = rows.length, totG = Math.max(0, 2*(nT-1));
      const fc = rows.map(r=>{
        const gp = r.gp||0, ppg = gp ? r.pts/gp : 0;
        return {r, gp, ppg, proj: r.pts + ppg*Math.max(0, totG-gp)};
      }).sort((a,b)=>b.proj-a.proj || b.r.pts-a.r.pts);
      const maxP = Math.max.apply(null, fc.map(x=>x.proj)) || 1;
      const curRank = {}; rows.forEach(r=>{ curRank[r.name] = r.rank; });
      body += '<div class="glass panel" data-rv style="margin-top:14px"><h4 class="sub" style="margin-top:0">'+t('fc_t')+'</h4>'
      + '<table class="tbl"><tr><th>#</th><th>Team</th><th class="num">'+t('fc_now')+'</th><th class="num">'+t('fc_proj')+'</th><th style="width:32%"></th><th>'+t('fc_mv')+'</th></tr>'
      + fc.map((x,i)=>{
        const d = (curRank[x.r.name]||0) - (i+1);
        const mv = d>0 ? '<span class="fc-up">▲'+d+'</span>' : d<0 ? '<span class="fc-dn">▼'+(-d)+'</span>' : '<span class="note">—</span>';
        return '<tr><td class="num">'+(i+1)+'</td><td>'+esc(x.r.name)+'</td><td class="num">'+x.r.pts+'</td>'
          + '<td class="num" style="color:var(--pk)">'+x.proj.toFixed(1)+'</td>'
          + '<td><div class="fbar" style="width:'+Math.max(2, x.proj/maxP*100).toFixed(1)+'%"></div></td><td>'+mv+'</td></tr>';
      }).join('')
      + '</table><p class="note">'+t('fc_sub')+'</p></div>';
    }
  }
  el.innerHTML = '<h2 class="sec">'+t('st_title')+'</h2><p class="note" style="margin-bottom:10px">'+t('st_sub')+'</p>'+chips+body;
  revealScan();
}
function sortStats(key){
  if(S.statSort.key===key) S.statSort.dir*=-1; else S.statSort={key, dir:-1};
  renderView();
}
/* ================= data matrix ================= */
const MX_COLS = [
  {k:'H',lab:'1'},{k:'D',lab:'X'},{k:'A',lab:'2'},{k:'1X',lab:'1X'},{k:'X2',lab:'X2'},
  {k:'O2.5',lab:'O2.5'},{k:'U2.5',lab:'U2.5'},{k:'BttsY',lab:'BTTS'},{k:'BttsN',lab:'N-BTTS'}
];
function renderMatrix(){
  const el = document.getElementById('v-matrix');
  const leagues = [...new Set(S.matches.filter(m=>S.markets[m.id]).map(m=>m.league))];
  const f = S.mxLeague;
  const rows = S.matches
    .filter(m=>S.markets[m.id] && (f==='all'||m.league===f))
    .map(m=>{
      const mk = {}; S.markets[m.id].forEach(x=>mk[x.key]=x);
      return {m, mk};
    })
    .filter(r=>r.mk[S.mxSort])
    .sort((a,b)=>(b.mk[S.mxSort].p)-(a.mk[S.mxSort].p));
  const chips = '<div class="filters"><span class="chip'+(f==='all'?' on':'')+'" onclick="S.mxLeague=\'all\';renderView()">'+t('t_all')+'</span>'
    + leagues.map(l=>'<span class="chip'+(f===l?' on':'')+'" onclick="S.mxLeague=\''+l+'\';renderView()">'+esc(l)+'</span>').join('')+'</div>';
  const cell = (r,c)=>{
    const x = r.mk[c.k]; if(!x) return '<td class="mx-cell" style="background:rgba(255,255,255,.03);color:var(--dim2)">—</td>';
    const L = 12 + Math.min(1, x.p*1.35)*62;
    const dark = x.p>0.55;
    return '<td class="mx-cell" style="background:hsla(150,80%,'+L.toFixed(0)+'%,'+(0.22+x.p*0.75).toFixed(2)+');color:'+(dark?'#03121c':'var(--gr)')+'" title="'+esc(x.sel)+' · '+Math.round(x.p*100)+'%" onclick="openMatch(\''+r.m.id+'\')">'+Math.round(x.p*100)+'</td>';
  };
  el.innerHTML = '<h2 class="sec">'+t('mx_title')+'</h2><p class="note" style="margin-bottom:10px">'+t('mx_sub')+'</p>'+chips
  + (rows.length ? '<div class="glass panel" style="overflow-x:auto;padding:10px"><table class="tbl mx">'
    + '<tr><th style="min-width:210px">'+t('match')+'</th>' + MX_COLS.map(c=>
      '<th class="num sortable'+(S.mxSort===c.k?' on':'')+'" onclick="S.mxSort=\''+c.k+'\';renderView()">'+c.lab+'</th>').join('') + '</tr>'
    + rows.map(r=>'<tr><td class="mx-match" onclick="openMatch(\''+r.m.id+'\')"><b>'+esc(r.m.home.abbr||r.m.home.name)+'</b> v <b>'+esc(r.m.away.abbr||r.m.away.name)+'</b>'
      + '<span class="note">'+esc(r.m.leagueName)+' · '+hm(r.m.kickoff)+(r.m.state==='in'?' · <span style="color:var(--rd)">'+t('livenow')+'</span>':'')+'</span></td>'
      + MX_COLS.map(c=>cell(r,c)).join('')+'</tr>').join('')
    + '</table></div>' : '<div class="glass empty"><div class="ic">🧮</div>'+t('no_matrix')+'</div>');
}
/* ================= news ================= */
async function renderNews(){
  const el = document.getElementById('v-news');
  if(!el) return;
  if(!S.newsLoaded){
    el.innerHTML = '<h2 class="sec">'+t('news_title')+'</h2><p class="note" style="margin-bottom:14px">'+t('news_sub')+'</p>'+skels(4);
    try{ S.news = await fetchNews(S.matches.filter(m=>m.state!=='post' && bestPick(m.id))); }catch(e){}
    S.newsLoaded = true;
    if(document.getElementById('modal').classList.contains('on') && S._lastMatch) openMatch(S._lastMatch);
  }
  const q = (S.newsQ||'').toLowerCase();
  const list = S.news.filter(a=>!q || (a.headline+' '+a.desc).toLowerCase().includes(q));
  el.innerHTML = '<h2 class="sec">'+t('news_title')+'</h2><p class="note" style="margin-bottom:14px">'+t('news_sub')+'</p>'
  + '<div class="filters"><input class="inp" style="width:min(320px,70vw)" placeholder="'+t('news_search')+'" value="'+esc(S.newsQ||'')+'" oninput="S.newsQ=this.value;renderNews()">'
  + '<span class="tag gr">'+list.length+'</span></div>'
  + (list.length? list.map(a=>'<div class="glass lift news"><a href="'+esc(a.link)+'">'
    + (a.img?'<img src="'+esc(a.img)+'" loading="lazy">':'')
    + '<div><div class="nh">'+esc(a.headline)+'</div><div class="nd">'+esc(a.desc)+'</div>'+newsContextHTML(a)+'</div></a></div>').join('')
    : '<div class="glass empty"><div class="ic">📰</div>'+t('news_none')+'</div>');
}

/* ================= match modal ================= */
function matchIntelWorkspace(m,p,mk){
  if(!p) return '<section class="miw miw-empty"><div><span class="miw-kicker">MATCH INTELLIGENCE</span><h3>Forecast workspace</h3><p class="note">Model output is not available for this fixture yet. No probability or market estimate is inferred.</p></div></section>';
  const x=p.x12||{h:0,d:0,a:0};
  const outcomes=[{k:'1',n:'HOME',v:x.h},{k:'X',n:'DRAW',v:x.d},{k:'2',n:'AWAY',v:x.a}];
  const consensus=consensusOf(m.id);
  const risks={low:0,med:0,high:0};
  (mk||[]).forEach(v=>{if(risks[v.risk]!==undefined)risks[v.risk]++;});
  const marketCount=(mk||[]).length;
  const agreement=consensus?consensus.n+'/'+consensus.total+' models':'Not available';
  return '<section class="miw" aria-label="Match intelligence summary">'
    + '<div class="miw-top"><div><span class="miw-kicker">MATCH INTELLIGENCE / 01</span><h3>Forecast workspace</h3><p class="note">'+esc(m.leagueName)+' · '+esc(ymdEAT(m.kickoff))+' · '+esc(hm(m.kickoff))+' EAT</p></div>'
    + '<span class="miw-state">'+esc(stLabel(m))+'</span></div>'
    + '<div class="miw-outcomes">'+outcomes.map(o=>'<div class="miw-outcome"><span>'+o.n+'</span><b>'+pctn(o.v)+'%</b><i><em style="width:'+Math.max(0,Math.min(100,pctn(o.v)))+'%"></em></i></div>').join('')+'</div>'
    + '<div class="miw-metrics"><div><span>MODEL AGREEMENT</span><b>'+agreement+'</b><small>Agreement on the leading 1X2 outcome</small></div>'
    + '<div><span>MARKET ESTIMATES</span><b>'+marketCount+'</b><small>Available model-generated market rows</small></div>'
    + '<div><span>RISK MIX</span><b>'+risks.low+' / '+risks.med+' / '+risks.high+'</b><small>Low / medium / high across listed rows</small></div></div>'
    + '<p class="miw-disclaimer">Probabilities are model estimates, not guarantees. Model agreement is not independent confirmation; market rows may share underlying inputs.</p>'
    + '</section>';
}
function openMatch(mid){
  const m = S.byId[mid]; if(!m) return;
  S._lastMatch = mid;
  pushRecent(mid);
  const p = S.preds[mid], mk = S.markets[mid]||[];
  const box = document.getElementById('mbox');
  let heat='';
  if(p){
    const cells=[];
    for(let h=0;h<=5;h++)for(let a=0;a<=5;a++){
      const q = p.matrix[h][a];
      const L = Math.max(0, Math.min(1, q*22));
      cells.push('<div class="cell" style="background:hsla('+Math.round(250-160*L)+',80%,'+(8+34*L)+'%,1);color:'+(L>0.45?'#040814':'#9fb0d8')+'" title="'+(h+'-'+a)+': '+(q*100).toFixed(2)+'%">'+(q>0.012?(q*100).toFixed(0):'')+'</div>');
    }
    heat = '<h4 class="sub">'+t('heat_title')+' <small class="note">'+t('heat_note')+'</small></h4>'
      + '<div class="heat" style="grid-template-columns:repeat(6,1fr);max-width:340px">'+cells.join('')+'</div>';
  }
  box.innerHTML =
   '<div class="mhead"><span class="tag cy">'+esc(m.leagueName)+'</span><span class="tag">'+esc(ymdEAT(m.kickoff))+' · '+esc(hm(m.kickoff))+'</span>'
   + (m.venue?'<span class="tag">'+esc(m.venue)+'</span>':'')
   + '<button class="mclose star" style="width:auto;border-radius:20px;padding:0 12px;font-size:13px" onclick="toggleFav(\''+m.home.id+'\')">'+(S.favs[m.home.id]?'★':'☆')+'</button>'
   + '<button class="mclose star" style="width:auto;border-radius:20px;padding:0 12px;font-size:13px" onclick="toggleFav(\''+m.away.id+'\')">'+(S.favs[m.away.id]?'★':'☆')+'</button>'
   + '<button class="mclose star" style="width:auto;border-radius:20px;padding:0 12px;font-size:10.5px;letter-spacing:1px" onclick="copyPick(\''+m.id+'\')">⧉ '+t('copy_pick')+'</button>'
   + '<button class="mclose star" style="width:auto;border-radius:20px;padding:0 12px;font-size:10.5px;letter-spacing:1px" title="'+t('share')+'" onclick="shareMatch(\''+m.id+'\')">⤤ '+t('share')+'</button>'
   + '<button class="mclose" onclick="closeModal()">✕</button></div>'
   + '<div class="mscore"><div><img src="'+esc(m.home.logo)+'" style="width:52px" onerror="this.style.visibility=\'hidden\'"><div class="tn">'+esc(m.home.name)+'</div><div class="note">'+esc(m.home.record)+' '+formChips(m.home.form)+'</div></div>'
   + '<div class="big">'+(m.home.score!=null? esc(m.home.score)+' : '+esc(m.away.score) : 'vs')+'</div>'
   + '<div><img src="'+esc(m.away.logo)+'" style="width:52px" onerror="this.style.visibility=\'hidden\'"><div class="tn">'+esc(m.away.name)+'</div><div class="note">'+esc(m.away.record)+' '+formChips(m.away.form)+'</div></div></div>'
   + '<div style="text-align:center" class="st '+m.state+'">'+stLabel(m)+'</div>'
   + leagueCtx(m)
   + matchIntelWorkspace(m,p,mk)
   + dist12(p)
   + (p? '' : '<p class="note" style="margin-top:12px">'+t('nores')+'</p>')
   + (p? '<h4 class="sub">λ '+p.lamH.toFixed(2)+' / '+p.lamA.toFixed(2)+' · '+t('mk_fairodds')+'</h4>'
        + '<div>' + mk.slice(0,12).map(x=>mrowHTML(mid,x)).join('') + '</div>' : '')
   + (p? '<h4 class="sub">'+t('mk_cs')+'</h4><div>' + mk.filter(x=>x.key.startsWith('CS')).slice(0,5).map(x=>mrowHTML(mid,x)).join('') + '</div>' : '')
   + heat
   + (typeof renderOddsPanel==='function' ? renderOddsPanel(m) : '')
   + matchNewsHTML(m)
   + (typeof renderAIConsensusMatch==='function' ? renderAIConsensusMatch(m,mk) : '')
   + (p? '<h4 class="sub">'+t('cons_title')+'</h4>'+p.models.map(mo=>{
        const pr = mo.M? (()=>{const mt=matrixTotals(mo.M);return {h:mt.h,d:mt.d,a:mt.a};})() : mo.x12;
        return '<div class="consrow"><span class="cm">'+mo.key+' · '+mo.name+'</span><div class="cb"><i style="width:'+(pr.h*100)+'%"></i></div><span class="cv">'+pctn(pr.h)+'%</span>'
        + '<span class="note">D '+pctn(pr.d)+'% · A '+pctn(pr.a)+'%</span></div>';
      }).join('') : '');
  document.getElementById('modal').classList.add('on');
  try{ if(new URLSearchParams(location.search).get('match') !== mid) setMatchParam(mid); }catch(e){}
}
function dist12(p){
  if(!p || !p.x12) return '';
  const seg = (v,cls)=>'<div class="d12-seg '+cls+'" style="width:'+(v*100).toFixed(1)+'%">'
    + (v>=0.08 ? '<span>'+pctn(v)+'%</span>' : '') + '</div>';
  return '<div class="dist12">'+seg(p.x12.h,'dH')+seg(p.x12.d,'dD')+seg(p.x12.a,'dA')+'</div>'
  + '<div class="note" style="text-align:center;letter-spacing:2px;margin:2px 0 10px">1 \u00b7 X \u00b7 2</div>';
}
function footStatus(){
  const el = document.getElementById('footStatus'); if(!el) return;
  const sh = S.standingsHealth;
  const parts = ['<span><i class="fdot on"></i>'+t('fs_engine')+': 24 \u00b7 6</span>'];
  if(sh && sh.total) parts.push('<span><i class="fdot '+(sh.ok===sh.total?'on':'warn')+'"></i>'+t('st_standings')+': '+sh.ok+'/'+sh.total+'</span>');
  if(S.serverAudit && S.serverAudit.updated) parts.push('<span><i class="fdot on"></i>'+t('audit_title')+': '+esc(String(S.serverAudit.updated).slice(0,10))+'</span>');
  if(S.lastUpdate) parts.push('<span><i class="fdot on"></i>'+t('v_upd')+': '+hm(S.lastUpdate)+'</span>');
  el.innerHTML = parts.join('');
}
function updateToast(){
  let d = document.getElementById('swToast');
  if(!d){
    d = document.createElement('div'); d.id='swToast'; d.className='sw-toast';
    document.body.appendChild(d);
  }
  if(!d.innerHTML){
    d.innerHTML = '<span>'+t('sw_new')+'</span><button class="btn" onclick="location.reload()">'+t('sw_refresh')+'</button>';
  }
  setTimeout(()=>{ try{ d.classList.add('on'); }catch(e){} }, 60);
}
function leagueCtx(m){
  const rows = S.standings[m.league]||[];
  if(!rows.length) return '';
  const eq = (a,b)=>String(a).trim().toLowerCase()===String(b).trim().toLowerCase();
  const rh = rows.find(r=>eq(r.name, m.home.name));
  const ra = rows.find(r=>eq(r.name, m.away.name));
  if(!rh || !ra) return '';
  const ppg = r=>r.gp ? (r.pts/r.gp) : 0;
  const row = (lab,va,vb,best)=>'<tr><td class="num'+(va===best?' ctx-win':'')+'">'+va+'</td><td class="ctx-lab">'+lab+'</td><td class="num'+(vb===best?' ctx-win':'')+'">'+vb+'</td></tr>';
  return '<h4 class="sub">'+t('ctx_title')+' <small class="note">'+esc(m.leagueName)+'</small></h4>'
  + '<table class="tbl ctx"><tr><th class="num">'+esc(m.home.abbr||m.home.name)+'</th><th></th><th class="num">'+esc(m.away.abbr||m.away.name)+'</th></tr>'
  + row(t('ctx_pos'), '#'+rh.rank, '#'+ra.rank, null)
  + row(t('ctx_pts'), rh.pts, ra.pts, Math.max(rh.pts,ra.pts))
  + row(t('ctx_ppg'), ppg(rh).toFixed(2), ppg(ra).toFixed(2), Math.max(ppg(rh),ppg(ra)))
  + row(t('ctx_gf'), (rh.gf/rh.gp).toFixed(1), (ra.gf/ra.gp).toFixed(1), Math.max(rh.gf/rh.gp,ra.gf/ra.gp))
  + row(t('ctx_ga'), (rh.ga/rh.gp).toFixed(1), (ra.ga/ra.gp).toFixed(1), Math.min(rh.ga/rh.gp,ra.ga/ra.gp))
  + row(t('ctx_gd'), rh.gf-rh.ga, ra.gf-ra.ga, Math.max(rh.gf-rh.ga,ra.gf-ra.ga))
  + '</table>';
}
function mrowHTML(mid,x){
  const added = S.acca.some(a=>a.id===mid+'-'+x.key);
  return '<div class="mrow"><span class="mn">'+esc(t(x.label))+'</span><span class="msel">'+esc(x.sel)+'</span>'
  + '<span class="note">'+esc(x.reason.slice(0,60))+'</span>'
  + '<div class="mbar"><i style="width:'+pctn(x.p)+'%"></i></div>'
  + '<span class="mpc">'+pct(x.p,true)+'</span>'
  + '<span class="note">'+x.fair.toFixed(2)+'</span>'+riskChip(x.risk)
  + '<button class="addbtn" '+(added?'disabled':'')+' onclick="addAcca(\''+mid+'\',\''+x.key+'\');openMatch(\''+mid+'\')">'+(added?'✓':'+')+'</button></div>';
}
function closeModal(){
  document.getElementById('modal').classList.remove('on');
  try{ if(new URLSearchParams(location.search).get('match')) setMatchParam(null); }catch(e){}
}

/* ================= charts ================= */
function drawDonut(id, segs){
  const cv = document.getElementById(id); if(!cv) return;
  const dpr = window.devicePixelRatio||1;
  const w = cv.clientWidth||300, h = 190;
  cv.width = w*dpr; cv.height = h*dpr;
  const x = cv.getContext('2d'); x.scale(dpr,dpr);
  const tot = segs.reduce((s,g)=>s+g.v,0);
  const cx=w/2, cy=h/2, r=Math.min(w,h)/2-14;
  let ang=-Math.PI/2;
  segs.forEach(g=>{
    const frac = tot? g.v/tot : 0;
    if(frac<=0) return;
    x.beginPath(); x.arc(cx,cy,r,ang,ang+frac*2*Math.PI);
    x.strokeStyle=g.c; x.lineWidth=17; x.lineCap='butt'; x.stroke();
    ang += frac*2*Math.PI;
  });
  x.textAlign='center'; x.textBaseline='middle';
  if(!tot){
    x.beginPath(); x.arc(cx,cy,r,0,2*Math.PI);
    x.strokeStyle='rgba(132,147,178,.22)'; x.lineWidth=17; x.stroke();
    x.fillStyle='#e8ecf8'; x.font='800 13px '+getComputedStyle(document.body).fontFamily;
    x.fillText('NO CLASSIFIED PICKS',cx,cy-5);
    x.fillStyle='#8493b2'; x.font='600 10px '+getComputedStyle(document.body).fontFamily;
    x.fillText('WAITING FOR VERIFIED FIXTURES',cx,cy+14);
    return;
  }
  x.fillStyle='#e8ecf8'; x.font='900 22px '+getComputedStyle(document.body).fontFamily;
  x.fillText(tot, cx, cy-8);
  x.fillStyle='#8b93ab'; x.font='600 10px '+getComputedStyle(document.body).fontFamily;
  x.fillText(t('matches').toUpperCase(), cx, cy+12);
}

/* ================= premium layer: toasts · alerts · favorites · CSV · palette ================= */
function toast(msg, ms){
  let c = document.getElementById('toasts');
  if(!c){ c = document.createElement('div'); c.id='toasts'; document.body.appendChild(c); }
  const el = document.createElement('div');
  el.className='toast glass'; el.innerHTML = msg;
  c.appendChild(el);
  setTimeout(()=>{ el.classList.add('out'); setTimeout(()=>el.remove(), 400); }, ms||6000);
}
function teamName(id){
  for(const k in S.byId){ const m=S.byId[k]; if(String(m.home.id)===String(id)) return m.home.name; if(String(m.away.id)===String(id)) return m.away.name; }
  return '';
}
function toggleFav(teamId){
  teamId = String(teamId);
  if(S.favs[teamId]) delete S.favs[teamId]; else S.favs[teamId] = teamName(teamId) || teamId;
  o5dStorageSet('o5d.favs', JSON.stringify(S.favs));
  if(document.getElementById('modal').classList.contains('on') && S._lastMatch) openMatch(S._lastMatch);
  renderView();
}
function copyPick(mid){
  const m = S.byId[mid], b = bestPick(mid);
  if(!m || !b) return;
  const txt = 'ORACLE 5D — '+m.home.name+' v '+m.away.name+' ('+m.leagueName+'): '+b.sel+' · '+pct(b.p,true)+' · '+b.risk.toUpperCase()+' risk';
  if(navigator.clipboard) navigator.clipboard.writeText(txt).then(()=>toast('✓ '+t('copied')));
}
function exportCSV(){
  const rows = [['date_eat','league','kickoff_eat','home','away','pick','probability_pct','risk','fair_odds']];
  S.matches.forEach(m=>{ const b=bestPick(m.id); if(b) rows.push([ymd(S.date), m.leagueName, eatDateTime(m.kickoff), m.home.name, m.away.name, b.sel, Math.round(b.p*(S.calib||1)*100), b.risk, b.fair.toFixed(2)]); });
  const csv = rows.map(r=>r.map(x=>'"'+String(x).replace(/"/g,'""')+'"').join(',')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([csv], {type:'text/csv'}));
  a.download = 'oracle5d-'+ymd(S.date)+'.csv'; a.click(); URL.revokeObjectURL(a.href);
}
function enableAlerts(){
  if(typeof Notification==='undefined') return;
  Notification.requestPermission().then(p=>{ if(p==='granted'){ toast('🔔 '+t('alerts_on')); renderView(); } });
}
function notifyScoreChanges(oldScores, matches){
  matches.forEach(m=>{
    if(m.state!=='in' || m.home.score==null) return;
    const key = m.home.score+':'+m.away.score;
    if(oldScores[m.id] && oldScores[m.id]!==key){
      toast('⚽ <b>GOAL</b> — '+esc(m.home.name)+' '+m.home.score+'-'+m.away.score+' '+esc(m.away.name));
      if(typeof Notification!=='undefined' && Notification.permission==='granted'){
        try{ new Notification('ORACLE 5D — GOAL', { body: m.home.name+' '+m.home.score+'-'+m.away.score+' '+m.away.name }); }catch(e){}
      }
    }
  });
}
/* ---- command palette (Ctrl+K) ---- */
const K = { open:false, sel:0, items:[], q:'', returnFocus:null };
function cmdkItems(q){
  q = (q||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase().trim();
  const views = ['dashboard','picks','intel']
    .map(v=>({label:t(v==='picks'?'nav_matches':v), sub:t('pal_views'), run:()=>go(v)}));
  const acts = [
    {label:LANG==='en'?'Français':'English', sub:t('pal_actions'), run:toggleLang},
    {label:t('csv'), sub:t('pal_actions'), run:exportCSV},
    {label:t('nav_stats')+' · '+t('st_standings'), sub:t('pal_actions'), run:()=>go('stats')},
    {label:t('nav_matrix'), sub:t('pal_actions'), run:()=>go('matrix')},
    {label:t('nav_audit'), sub:t('pal_actions'), run:()=>go('audit')}
  ];
  const ms = S.matches.map(m=>({label:m.home.name+' — '+m.away.name,
    sub:m.leagueName+' · '+hm(m.kickoff)+(m.state==='in'?' · '+t('livenow'):''), run:()=>{ go('picks'); openMatch(m.id); }}));
  const norm = v=>(v||'').normalize('NFD').replace(/[\\u0300-\\u036f]/g,'').toLowerCase();
  return [...views,...acts,...ms].filter(x=>!q || norm(x.label+' '+x.sub).includes(q));
}
function cmdkRender(){
  const box = document.getElementById('cmdkList');
  K.items = cmdkItems(K.q);
  K.sel = Math.min(K.sel, Math.max(K.items.length-1,0));
  box.innerHTML = K.items.slice(0,12).map((x,i)=>'<div class="ck-item'+(i===K.sel?' on':'')+'" data-i="'+i+'" id="oracle-cmd-option-'+i+'" role="option" aria-selected="'+(i===K.sel?'true':'false')+'" tabindex="-1"><b>'+esc(x.label)+'</b><span>'+esc(x.sub)+'</span></div>').join('')
    || '<div class="cmdk-empty" role="status">No matching pages, tools or fixtures. Try another search.</div>';
  box.querySelectorAll('.ck-item').forEach(el=>el.onclick=()=>{ K.sel=+el.dataset.i; cmdkRun(); });
}
function cmdkRun(){ const it=K.items[K.sel]; if(it){ closeCmdk(); it.run(); } }
function openCmdk(){
  K.returnFocus=document.activeElement;
  K.open=true; K.q=''; K.sel=0;
  document.getElementById('cmdk').classList.add('on');
  const inp = document.getElementById('cmdkInp'); inp.value=''; setTimeout(()=>inp.focus(),30);
  cmdkRender();
}
function closeCmdk(){
  K.open=false;
  const modal=document.getElementById('cmdk'); if(modal)modal.classList.remove('on');
  const target=K.returnFocus; K.returnFocus=null;
  if(target&&target.isConnected&&typeof target.focus==='function')target.focus();
}
function buildCmdk(){
  if(document.getElementById('cmdk')) return;
  const d = document.createElement('div'); d.id='cmdk'; d.className='modal';
  d.setAttribute('role','dialog'); d.setAttribute('aria-modal','true'); d.setAttribute('aria-label','ORACLE quick navigation');
  d.innerHTML = '<div class="mbox glass" style="max-width:560px;padding:14px">'
    + '<label class="sr-only" for="cmdkInp">Search ORACLE pages, tools and fixtures</label>'
    + '<input id="cmdkInp" class="inp" style="width:100%" placeholder="'+t('pal_hint')+'" aria-controls="cmdkList" aria-autocomplete="list" autocomplete="off">'
    + '<div id="cmdkList" role="listbox" aria-label="Search results" aria-live="polite" style="margin-top:10px;max-height:50vh;overflow-y:auto"></div></div>';
  d.onclick = e=>{ if(e.target===d) closeCmdk(); };
  document.body.appendChild(d);
  const inp = document.getElementById('cmdkInp');
  inp.oninput = ()=>{ K.q=inp.value; K.sel=0; cmdkRender(); };
  inp.onkeydown = e=>{
    if(e.key==='ArrowDown'&&K.items.length){ K.sel=Math.min(K.sel+1,Math.min(K.items.length,12)-1); cmdkRender(); e.preventDefault(); }
    else if(e.key==='ArrowUp'&&K.items.length){ K.sel=Math.max(K.sel-1,0); cmdkRender(); e.preventDefault(); }
    else if(e.key==='Home'&&K.items.length){ K.sel=0; cmdkRender(); e.preventDefault(); }
    else if(e.key==='End'&&K.items.length){ K.sel=Math.min(K.items.length,12)-1; cmdkRender(); e.preventDefault(); }
    else if(e.key==='Enter'){ cmdkRun(); }
    else if(e.key==='Escape'){ closeCmdk(); }
    else if(e.key==='Tab'){ e.preventDefault(); inp.focus(); }
  };
}
document.addEventListener('keydown', e=>{
  if((e.ctrlKey||e.metaKey) && e.key.toLowerCase()==='k'){ e.preventDefault(); K.open?closeCmdk():openCmdk(); }
  else if(e.key==='/' && !K.open && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName)){ e.preventDefault(); openCmdk(); }
  else if(e.key==='Escape' && K.open){ closeCmdk(); }
  else if(e.key==='Escape'){ closeShelp(); }
  else if(['1','2','3','4','5'].includes(e.key) && !K.open && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !e.ctrlKey && !e.metaKey && !e.altKey){
    go(['dashboard','picks','performance','intel','research'][+e.key-1]);
  }
  else if(e.key==='n' && !K.open && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !e.ctrlKey && !e.metaKey && !e.altKey){ go('news'); }
  else if(e.key==='?' && !K.open && !/INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName) && !e.ctrlKey && !e.metaKey && !e.altKey){ e.preventDefault(); openShelp(); }
});
function openShelp(){
  let d = document.getElementById('shelp');
  if(!d){
    d = document.createElement('div'); d.id='shelp'; d.className='modal';
    d.onclick = function(ev){ if(ev.target===d) closeShelp(); };
    document.body.appendChild(d);
  }
  if(!d.innerHTML){
    d.innerHTML = '<div class="mbox shbox"><div class="mhead"><span class="tag cy">⌨</span><h4 class="sub" style="margin:0">'+t('sh_title')+'</h4><button class="mclose" onclick="closeShelp()">✕</button></div>'
    + [['1–5','sh_views'],['N','sh_news'],['Ctrl + K','sh_cmd'],['/','sh_search'],['?','sh_help'],['Esc','sh_esc']]
      .map(x=>'<div class="sh-row"><kbd>'+x[0]+'</kbd><span>'+t(x[1])+'</span></div>').join('')
    + '</div>';
  }
  d.classList.add('on');
}
function closeShelp(){ const el=document.getElementById('shelp'); if(el) el.classList.remove('on'); }

/* ================= boot ================= */
document.querySelectorAll('#nav button').forEach(b=>b.onclick=()=>go(b.dataset.v));
const logoControl=document.querySelector('.logo[role="button"]');
if(logoControl)logoControl.addEventListener('keydown',event=>{
  if(event.key==='Enter'||event.key===' '){event.preventDefault();go('dashboard');}
});
if(!o5dStorageGet('o5d.lang') && (navigator.language||'').toLowerCase().indexOf('fr')===0) LANG='fr';
applyLang();
renderAll();
const initialView = new URLSearchParams(location.search).get('view');
if(initialView && PAGE_OF[initialView]) go(initialView,{skipHistory:true});
if(initialView==='research' && location.hash==='#integrity'){
  setTimeout(()=>{ const target=document.getElementById('v-integrity'); if(target) target.scrollIntoView({behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'}); },1600);
}
loadAll();
loadServerAudit();
buildCmdk();
if('serviceWorker' in navigator && location.protocol==='https:') navigator.serviceWorker.register('sw.js').then(reg=>{
  try{
    reg.addEventListener('updatefound', ()=>{
      const nw = reg.installing; if(!nw) return;
      nw.addEventListener('statechange', ()=>{ if(nw.state==='installed' && navigator.serviceWorker.controller) updateToast(); });
    });
  }catch(e){}
}).catch(()=>{});
(function scrollProgress(){
  const bar = document.createElement('div'); bar.id='sprog'; document.body.appendChild(bar);
  const sync = ()=>{
    const max = document.documentElement.scrollHeight - window.innerHeight;
    bar.style.transform = 'scaleX('+(max>0 ? Math.min(1, window.scrollY/max) : 0)+')';
  };
  window.addEventListener('scroll', sync, {passive:true});
  window.addEventListener('resize', sync); sync();
})();
(function installPromo(){
  let evt = null;
  try{
    const b = document.createElement('button');
    b.id='installBtn'; b.className='installbtn'; b.textContent='\u2935 '+t('install');
    b.onclick=()=>{ if(evt){ evt.prompt(); evt=null; b.classList.remove('on'); } };
    document.body.appendChild(b);
    window.addEventListener('beforeinstallprompt', e=>{ try{ e.preventDefault(); evt=e; b.classList.add('on'); }catch(err){} });
  }catch(e){}
})();
(function tilt3d(){
  if(typeof window.matchMedia==='function'){
    try{
      if(!window.matchMedia('(pointer:fine)').matches) return;
      if(window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    }catch(e){ return; }
  }
  let raf = 0, mx = 0, my = 0;
  const apply = ()=>{
    raf = 0;
    document.querySelectorAll('.mcard,.spotlight,#v-dashboard .hero .stat').forEach(el=>{
      const r = el.getBoundingClientRect ? el.getBoundingClientRect() : null;
      if(!r) return;
      if(mx < r.left-40 || mx > r.right+40 || my < r.top-40 || my > r.bottom+40){
        if(el.dataset.tl){ el.style.transform=''; delete el.dataset.tl; }
        return;
      }
      const dx = (mx-(r.left+r.width/2))/r.width, dy = (my-(r.top+r.height/2))/r.height;
      el.style.transform = 'perspective(800px) rotateY('+(dx*7).toFixed(2)+'deg) rotateX('+(-dy*6).toFixed(2)+'deg) translateY(-2px)';
      el.dataset.tl = '1';
    });
    document.querySelectorAll('.orb').forEach((o,i)=>{
      const f = (i+1)*10;
      o.style.translate = (dx2(mx)*f)+'px '+(dy2(my)*f)+'px';
    });
  };
  const dx2 = x => (x/window.innerWidth-0.5)*2;
  const dy2 = y => (y/window.innerHeight-0.5)*2;
  document.addEventListener('pointermove', e=>{
    mx = e.clientX; my = e.clientY;
    if(!raf) raf = requestAnimationFrame(apply);
  }, {passive:true});
})();
(function auroraLayer(){
  try{ const d=document.createElement('div'); d.className='aurora5d'; document.body.appendChild(d); }catch(e){}
})();
(function backToTop(){
  const b = document.createElement('button');
  b.id='totop'; b.className='totop'; b.title='Back to top';
  b.textContent='↑ '+t('tt_top');
  b.onclick=()=>window.scrollTo({top:0,behavior:'smooth'});
  document.body.appendChild(b);
  const sync=()=>b.classList.toggle('on', window.scrollY>500);
  window.addEventListener('scroll', sync, {passive:true}); sync();
})();
setInterval(()=>{ if(S.view==='dashboard'||S.view==='picks'){ const oldScores={}; S.matches.forEach(m=>{ if(m.state==='in') oldScores[m.id]=m.home.score+':'+m.away.score; });
  fetchAllFixtures(S.date).then(ms=>{
    if(S.date.getTime()!==todayUTC().getTime()) return;
    S.matches = ms; S.byId={}; ms.forEach(m=>S.byId[m.id]=m);
    S.liveCount = ms.filter(m=>m.state==='in').length;
    ms.forEach(m=>{ if(S.preds[m.id]===undefined){ const p=predictMatch(m, S.standings[m.league]||[]); if(p){ S.preds[m.id]=p; S.markets[m.id]=buildMarkets(p,m,S.calib);} } });
    renderView();
    notifyScoreChanges(oldScores, ms);
  }).catch(()=>{});
}}, 60000);
setInterval(()=>{ if(!S.loading) loadAll(); }, 5*60*1000);
setInterval(renderClock, 30000);
window.addEventListener('resize', ()=>{ if(S.view==='dashboard' && S._riskSegs) drawDonut('riskDonut', S._riskSegs); });
