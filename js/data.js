/* ============================================================
   ORACLE Ω · QUANTUM 5D — shared data layer (build 527)
   Reads only verified repository data (archives, audit,
   research history, standings, integrity, vault, odds).
   Every displayed timestamp is East Africa Time (UTC+3).
   ============================================================ */
'use strict';
if (typeof window.renderAll !== 'function') { window.renderAll = function(){}; }

window.O5D_BASE = (document.documentElement.getAttribute('data-base') || '');
const _ojCache = new Map();
async function oj(url){
  url = window.O5D_BASE + url;
  if(_ojCache.has(url)) return _ojCache.get(url);
  const r = await fetch(url, {cache:'no-store'});
  if(!r.ok) throw new Error('HTTP '+r.status+' for '+url);
  const data = await r.json();
  _ojCache.set(url, data);
  return data;
}
function esc(s){ return String(s==null?'':s).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
function pct(p, dp){ return (p*100).toFixed(dp==null?1:dp)+'%'; }
function riskTag(p){
  if(p>=0.70) return '<span class="tag low">LOW RISK</span>';
  if(p>=0.55) return '<span class="tag med">MEDIUM</span>';
  return '<span class="tag high">HIGH VARIANCE</span>';
}
function leagueMeta(slug){
  const lg = (typeof O5D_LEAGUES !== 'undefined') ? O5D_LEAGUES.find(l=>l.slug===slug) : null;
  return lg || {slug, n: slug, c:'🏆'};
}
function marketDisplayName(m){
  return m && m.sel ? m.sel : (m && m.key ? m.key : '—');
}

async function loadAudit(){ try{ return await oj('data/audit.json'); }catch(e){ return null; } }
async function loadResearch(){ try{ return await oj('data/research-history.json'); }catch(e){ return null; } }
async function loadIntegrity(){ try{ return await oj('data/integrity.json'); }catch(e){ return null; } }
async function loadBacktest(){ try{ return await oj('data/backtest.json'); }catch(e){ return null; } }
async function loadStandingsData(){ try{ return await oj('data/standings.json'); }catch(e){ return null; } }
async function loadVault(){ try{ return await oj('data/vault/latest-verification.json'); }catch(e){ return null; } }
async function loadOdds(){ if(typeof loadOddsSnapshot==='function'){ await loadOddsSnapshot(); return O5D_ODDS_SNAPSHOT; } return null; }

/* Latest archive discovery: TODAY'S EAT deck first (the daily workflow also
   publishes the next-day deck ahead of time, so "newest file" is not the same
   as "today"), then walk backwards; audit dates are only a last resort. */
async function loadLatestArchive(){
  const audit = await loadAudit();
  const candidates = [];
  const now = new Date();
  for(let i=0;i<10;i++){
    const d = new Date(now.getTime() - i*86400000);
    try{
      const key = new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Djibouti',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
      candidates.push(key);
    }catch(e){}
  }
  if(audit && Array.isArray(audit.dates)) audit.dates.slice().reverse().forEach(d=>candidates.push(d));
  if(audit && audit.anomalyWatch && audit.anomalyWatch.archive && audit.anomalyWatch.archive.archiveDate)
    candidates.push(audit.anomalyWatch.archive.archiveDate);
  if(audit && audit.marketPicks) Object.keys(audit.marketPicks).sort().reverse().forEach(d=>candidates.push(d));
  const seen = new Set();
  for(const date of candidates){
    if(!date || seen.has(date)) continue;
    seen.add(date);
    try{
      const arch = await oj('data/archive-'+date+'.json');
      if(arch && Array.isArray(arch.matches) && arch.matches.length) return arch;
    }catch(e){}
  }
  return null;
}

/* ---------- shared day navigation (previous · today · upcoming) ----------
   Every page gets the same three-chip toggle. Archives are probed by EAT date
   and cached; TODAY falls back to the latest available deck when the current
   EAT day has no archive yet (e.g. early morning before the workflow run). */
const _dayCache = new Map();
function o5dEatKey(offset){
  const base = (typeof todayUTC==='function') ? todayUTC() : new Date();
  const d = new Date(base.getTime() + (offset||0)*86400000);
  try{
    return new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Djibouti',year:'numeric',month:'2-digit',day:'2-digit'}).format(d);
  }catch(e){ return null; }
}
async function loadDayArchive(offset){
  const key = o5dEatKey(offset);
  if(!key) return null;
  if(_dayCache.has(key)) return _dayCache.get(key);
  let arch = null;
  try{
    const a = await oj('data/archive-'+key+'.json');
    if(a && Array.isArray(a.matches) && a.matches.length) arch = a;
  }catch(e){ arch = null; }
  _dayCache.set(key, arch);
  return arch;
}
async function renderDayBar(el, onPick){
  if(!el) return null;
  const days = { prev:null, today:0, next:null };
  el.classList.add('daybar');
  const chipHtml = (cls,off,label) => '<button type="button" class="daychip '+cls+'" data-off="'+off+'">'+label+'</button>';
  el.innerHTML = chipHtml('','prev','◀ PREVIOUS') + chipHtml('on','0','TODAY') + chipHtml('','next','UPCOMING ▶');
  /* probe neighbours in the background so chips can label/disable themselves */
  (async()=>{
    for(let i=1;i<=9;i++){ const a = await loadDayArchive(-i); if(a){ days.prev=-i; break; } }
    const prevChip = el.querySelector('[data-off="prev"]');
    if(prevChip){
      if(days.prev!=null){ prevChip.dataset.off = String(days.prev); prevChip.textContent = '◀ '+o5dEatKey(days.prev).slice(5).replace('-','/')+' PREVIOUS'; }
      else{ prevChip.classList.add('off'); prevChip.disabled = true; prevChip.textContent = '◀ NO PREVIOUS ARCHIVE'; }
    }
  })();
  (async()=>{
    for(let i=1;i<=3;i++){ const a = await loadDayArchive(i); if(a){ days.next=i; break; } }
    const nextChip = el.querySelector('[data-off="next"]');
    if(nextChip){
      if(days.next!=null){ nextChip.dataset.off = String(days.next); nextChip.textContent = 'UPCOMING '+o5dEatKey(days.next).slice(5).replace('-','/')+' ▶'; }
      else{ nextChip.classList.add('off'); nextChip.disabled = true; nextChip.textContent = 'NO UPCOMING DECK ▶'; }
    }
  })();
  (async()=>{
    const t = await loadDayArchive(0);
    const tChip = el.querySelector('[data-off="0"]');
    if(tChip && t) tChip.textContent = 'TODAY · '+o5dEatKey(0).slice(5).replace('-','/');
  })();
  el.addEventListener('click', e=>{
    const chip = e.target.closest('.daychip');
    if(!chip || chip.disabled || chip.classList.contains('on')) return;
    el.querySelectorAll('.daychip').forEach(x=>x.classList.remove('on'));
    chip.classList.add('on');
    const off = Number(chip.dataset.off);
    if(typeof onPick==='function') onPick(Number.isFinite(off)?off:0);
  });
  return days;
}

/* 1X2 cells from an archived match's market rows. */
function x12FromMatch(m){
  const out = {h:null,d:null,a:null};
  (m.markets||[]).forEach(mk=>{
    if(mk.key==='H') out.h=mk.p;
    else if(mk.key==='D') out.d=mk.p;
    else if(mk.key==='A') out.a=mk.p;
  });
  return out;
}
function topMarkets(m, n){
  const skip = {H:1,D:1,A:1,'O0.5':1,'U0.5':1,'O4.5':1,'U4.5':1};
  return (m.markets||[]).filter(mk=>!skip[mk.key] && !/^[HA][OU]/.test(mk.key||'') && !/H[12]$/.test(mk.key||'')).slice(0, n||4);
}
function stateChip(m){
  if(m.state==='in') return '<span class="tag miss"><span class="live-dot"></span>LIVE</span>';
  if(m.state==='post' || m.completed) return '<span class="tag ghost">FINAL</span>';
  return '<span class="tag cyan">PRE-MATCH</span>';
}
function fixtureCard(m, opts){
  opts = opts || {};
  const lg = leagueMeta(m.league);
  if(opts.minimal){
    const done = m.state==='post' || m.completed;
    const mid = done && m.home.score!=null
      ? '<span class="mp-score">'+esc(m.home.score)+' \u2013 '+esc(m.away.score)+'</span>'
      : (m.pick ? '<span class="mp-pick"><b>'+esc(m.pick.sel)+'</b><span>'+pct(m.pick.p)+'</span></span>' : '');
    return '<article class="fcard mini glass5d rv" data-id="'+esc(m.id)+'" onclick="openFixture(\''+esc(String(m.id))+'\')">'
      +'<div class="top"><span class="lg">'+lg.c+' '+esc(lg.n)+'</span><span class="mk">'+o5dEat(m.kickoff)+'</span></div>'
      +'<div class="mp-row"><b>'+esc(m.home.name)+'</b><span class="mx">vs</span><b>'+esc(m.away.name)+'</b>'+mid+'</div>'
      +'</article>';
  }
  const x = opts.x12 || x12FromMatch(m);
  const cells = [['1',x.h,'H'],['X',x.d,'D'],['2',x.a,'A']];
  const best = cells.reduce((b,c)=> (c[1]!=null && (b==null || c[1]>b[1])) ? c : b, null);
  const done = m.state==='post' || m.completed;
  const score = done && m.home.score!=null ? '<div class="score">'+esc(m.home.score)+' – '+esc(m.away.score)+'</div>'
    : '<div class="kick">⟶ '+o5dEat(m.kickoff)+'</div>';
  const top = topMarkets(m, 3);
  return '<article class="fcard glass5d rv" data-id="'+esc(m.id)+'" onclick="openFixture(\''+esc(String(m.id))+'\')">'
    +'<div class="top"><span class="lg">'+lg.c+' '+esc(lg.n)+'</span>'+stateChip(m)+'</div>'
    +'<div class="vs">'
    +'<div class="team"><b>'+esc(m.home.name)+'</b></div>'+score+'<div class="team"><b>'+esc(m.away.name)+'</b></div>'
    +'</div>'
    +(m.pick ? '<div class="pickline"><span style="font-family:var(--font-mono);font-size:10px;letter-spacing:.12em;color:var(--ink-3)">ENGINE PICK</span><b>'+esc(m.pick.sel)+'</b><span class="mono" style="color:var(--cyan);font-weight:700">'+pct(m.pick.p)+'</span></div>' : '')
    +'<div class="x12">'+cells.map(c=>{
        const v = c[1];
        return '<div class="cell'+(best && c[2]===best[2] ? ' top':'')+'"><small>'+c[0]+'</small><b>'+(v!=null?pct(v,0):'—')+'</b></div>';
      }).join('')+'</div>'
    +(opts.markets!==false && top.length ? '<div>'+top.map(mk=>
        '<div class="mkt"><span class="lbl">'+esc(mk.sel)+'</span><span class="pct">'+pct(mk.p)+'</span>'
        +'<div class="bar" style="grid-column:1/-1"><i data-w="'+(mk.p*100).toFixed(1)+'"></i></div></div>'
      ).join('')+'</div>' : '')
    +'</article>';
}
function animateBars(root){
  (root||document).querySelectorAll('.bar i[data-w]').forEach(el=>{
    requestAnimationFrame(()=>{ el.style.width = el.getAttribute('data-w')+'%'; });
  });
}
/* fixture inspector modal content (fixtures page + overview) */
function fixtureDetail(m){
  const lg = leagueMeta(m.league);
  const all = ((m.markets||[]).slice()).sort((a,b)=>b.p-a.p);
  const safe = all.filter(mk=>mk.p>=0.70);
  const value = all.filter(mk=>mk.p<0.70 && mk.p>=0.55);
  const rest = all.filter(mk=>mk.p<0.55);
  const reasonOf = mk => mk.reason ? esc(mk.reason) : 'Consensus of the 1100-configuration ensemble';
  const mktOf = mk => mk.mkt && Number.isFinite(mk.mkt.p)
    ? '<b>'+pct(mk.mkt.p)+'</b><span class="note"> · '+mk.mkt.books+'bk'+(mk.mktBlend&&mk.mktBlend.alpha!=null?' · anchored '+Math.round(mk.mktBlend.alpha*100)+'%':'')+'</span>'
    : '<span class="note">—</span>';
  const row = mk =>
    '<tr><td><b>'+esc(mk.sel)+'</b></td><td class="num">'+pct(mk.p)+'</td>'
    +'<td>'+reasonOf(mk)+'</td>'
    +'<td class="num">'+(mk.fair?Number(mk.fair).toFixed(2):(1/Math.max(mk.p,0.001)).toFixed(2))+'</td>'
    +'<td>'+(mk.odds!=null?'<b>'+Number(mk.odds).toFixed(2)+'</b>':'<span class="note">no verified price</span>')+'</td>'
    +'<td class="num">'+mktOf(mk)+'</td>'
    +'<td>'+riskTag(mk.p)+'</td></tr>';
  const board = (title,note,list)=> list.length
    ? '<p class="note" style="margin:14px 0 6px;font-family:var(--font-mono);font-size:10px;letter-spacing:.14em;color:var(--cyan);text-transform:uppercase">'+title+'</p>'
      +(note?'<p class="note" style="margin:0 0 8px">'+note+'</p>':'')
      +'<div class="tblwrap"><table class="tbl"><tr><th>Market</th><th class="num">Probability</th><th>Why this pick</th><th class="num">Fair odds</th><th class="num">Verified price</th><th class="num">Market consensus</th><th>Risk</th></tr>'+list.map(row).join('')+'</table></div>'
    : '';
  const ti = m.teamIntel || null;
  const intelBits = ti ? [
    ti.home ? '<span class="tag cyan">'+esc(ti.home.last5)+' · '+esc(m.home.name)+' '+esc(t('intel_last5'))+' GF '+ti.home.gf+' GA '+ti.home.ga+'</span>' : '',
    ti.away ? '<span class="tag violet">'+esc(ti.away.last5)+' · '+esc(m.away.name)+' '+esc(t('intel_last5'))+' GF '+ti.away.gf+' GA '+ti.away.ga+'</span>' : '',
    ti.h2h ? '<span class="tag">H2H ×'+ti.h2h.n+' · '+ti.h2h.homeW+'W '+ti.h2h.draws+'D '+ti.h2h.awayW+'L ('+esc(t('intel_h2h_home'))+') · goals '+ti.h2h.gf+'–'+ti.h2h.ga+'</span>' : ''
  ].filter(Boolean).join('') : '';
  const intelStrip = intelBits ? '<div style="display:flex;gap:8px;flex-wrap:wrap;margin:12px 0 0"><span class="kicker" style="font-size:9px">'+esc(t('intel_kicker'))+'</span>'+intelBits+'</div>' : '';
  const x = x12FromMatch(m);
  const eng = m.forecastAt || (m.oddsAudit && m.oddsAudit.checkedAt) || (m.generatedAt) || null;
  return '<div class="top" style="display:flex;justify-content:space-between;gap:10px;font-family:var(--font-mono);font-size:10.5px;color:var(--ink-3)">'
    +'<span>'+lg.c+' '+esc(lg.n)+' · '+esc(String(m.id))+'</span>'+stateChip(m)+'</div>'
    +'<h3 style="margin:12px 0 4px;font-size:22px">'+esc(m.home.name)+' <span style="color:var(--ink-4)">vs</span> '+esc(m.away.name)+'</h3>'
    +'<p class="note">Kickoff '+o5dEat(m.kickoff)+' · forecast locked '+o5dEat(eng)+' · engine '+esc(m.engine||'oracle5d-1100-stacked-v4')+'</p>'
    +intelStrip
    +'<div class="x12" style="margin:14px 0">'
    +'<div class="cell"><small>HOME 1</small><b>'+(x.h!=null?pct(x.h):'—')+'</b></div>'
    +'<div class="cell"><small>DRAW X</small><b>'+(x.d!=null?pct(x.d):'—')+'</b></div>'
    +'<div class="cell"><small>AWAY 2</small><b>'+(x.a!=null?pct(x.a):'—')+'</b></div></div>'
    +(all.length
      ? board(t('board_safe'),t('board_safe_note'),safe)
        + board(t('board_high'),t('board_high_note'),value)
        + board(t('board_full'),t('board_full_note'),rest)
      : '<p class="note">No market rows stored for this fixture.</p>')
    +'<p class="note" style="margin-top:12px">'+t('mkt_note')+'</p>'
    +'<p class="note">Probabilities are estimates from the 1100-configuration statistical ensemble with visible uncertainty — not guarantees and not betting advice. Prices are historical snapshot observations, never executable bets. Half-time markets settle only from verified half-time scores; missing data stays unscored, never guessed.</p>';
}
window.__o5dFixtures = {};
window.openFixture = function(id){
  const m = window.__o5dFixtures[id];
  const modal = document.getElementById('fixtureModal');
  if(!m || !modal) return;
  document.getElementById('fixtureModalBody').innerHTML = fixtureDetail(m);
  modal.classList.add('open');
};
window.closeFixture = function(){ const mo=document.getElementById('fixtureModal'); if(mo) mo.classList.remove('open'); };

/* Freshness watcher: the engine publishes a new run every hour. When a newer
   run lands while a visitor is reading, offer a one-click reload — never an
   auto-reload mid-read. */
(function(){
  let baseline=null;
  async function check(){
    try{
      const r=await fetch(window.O5D_BASE+'data/audit.json?fw='+Date.now(),{cache:'no-store'});
      if(!r.ok) return;
      const a=await r.json();
      const u=a&&a.updated;
      if(!u) return;
      if(baseline===null){ baseline=u; return; }
      if(u!==baseline){
        baseline=u;
        if(document.getElementById('o5d-fresh')) return;
        const b=document.createElement('button');
        b.id='o5d-fresh';
        b.type='button';
        b.setAttribute('aria-label','New engine run published — reload page');
        b.textContent=t('fresh_pill');
        b.addEventListener('click',function(){ location.reload(); });
        document.body.appendChild(b);
      }
    }catch(e){}
  }
  if(typeof window.O5D_BASE==='string' && typeof document!=='undefined'){
    check();
    setInterval(check,120000);
  }
})();
