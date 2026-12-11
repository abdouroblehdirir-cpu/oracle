/* ============================================================
   ORACLE Ω — shared verified-data layer (rebuild 600)
   Reads only committed repository data (archives, research
   ledger, integrity report, standings, vault, odds snapshot).
   Every displayed timestamp is East Africa Time
   (Africa/Djibouti, UTC+3). Missing data stays missing.
   ============================================================ */
'use strict';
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
function fairDecimal(p){ return (1/Math.max(Number(p)||1e-9,1e-9)).toFixed(2); }

/* ---------- East Africa Time formatting ---------- */
const _eatDT = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',day:'2-digit',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:false});
const _eatT  = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',hour:'2-digit',minute:'2-digit',hour12:false});
const _eatD  = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',day:'2-digit',month:'short',year:'numeric'});
const _eatKey= new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Djibouti',year:'numeric',month:'2-digit',day:'2-digit'});
function eatStamp(v){ const t=Date.parse(v); return Number.isFinite(t)?_eatDT.format(new Date(t))+' EAT':'—'; }
function eatTime(v){ const t=Date.parse(v); return Number.isFinite(t)?_eatT.format(new Date(t))+' EAT':'—'; }
function eatDate(v){ const t=Date.parse(v); return Number.isFinite(t)?_eatD.format(new Date(t)):'—'; }
function eatKey(offset){
  const d = new Date(Date.now() + (offset||0)*86400000);
  try{ return _eatKey.format(d); }catch(e){ return null; }
}

/* ---------- loaders ---------- */
async function loadAudit(){ try{ return await oj('data/audit.json'); }catch(e){ return null; } }
async function loadResearch(){ try{ return await oj('data/research-history.json'); }catch(e){ return null; } }
async function loadIntegrity(){ try{ return await oj('data/integrity.json'); }catch(e){ return null; } }
async function loadBacktest(){ try{ return await oj('data/backtest.json'); }catch(e){ return null; } }
async function loadStandingsData(){ try{ return await oj('data/standings.json'); }catch(e){ return null; } }
async function loadVault(){ try{ return await oj('data/vault/latest-verification.json'); }catch(e){ return null; } }

const _dayCache = new Map();
async function loadDayArchive(offset){
  const key = eatKey(offset);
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
/* newest archive file that actually exists (walk back up to 10 EAT days) */
async function loadLatestArchive(){
  for(let i=0;i<10;i++){
    const a = await loadDayArchive(-i);
    if(a) return a;
  }
  return null;
}

/* ---------- probability bands (labels, not safety grades) ---------- */
function bandLabel(p){
  if(p>=0.70) return 'Band A · ≥70%';
  if(p>=0.55) return 'Band B · 55–70%';
  return 'Band C · <55%';
}

/* ---------- paradigm spread from the persisted per-paradigm ledger ----------
   Archives persist the ten paradigm probabilities for a subset of market keys
   (H, D, A, O2.5, BttsY, ...). The min–max across those paradigms is the only
   spread we can show; markets without a persisted ledger get an honest “—”. */
function paradigmSpread(m, key){
  const s = m && m.stack && m.stack[key];
  if(!s) return null;
  const vals = Object.values(s).filter(v=>Number.isFinite(v));
  if(vals.length<2) return null;
  return { min:Math.min(...vals), max:Math.max(...vals), paradigms:vals.length };
}
function spreadText(sp){
  return sp ? pct(sp.min,0)+'–'+pct(sp.max,0) : '—';
}

/* ---------- price eligibility (the only rule that puts a number in the price cell) ----------
   Eligible means: OddFeeds snapshot, full-time period, not in-play, a named bookmaker,
   a valid decimal price, and a quote timestamp at or before the forecast moment and
   within the 15-minute freshness window. Anything else is “no eligible price”. */
function eligibleQuote(mk, m){
  const o = mk && mk.odds;
  if(!o || typeof o!=='object') return null;
  const named = o.provider==='OddFeeds' && o.bookmaker && String(o.bookmaker).trim();
  if(!named || o.period!=='FT' || o.inplay) return null;
  if(!(Number(o.price)>1)) return null;
  if(o.freshAtForecast===true) return o;
  /* fall back to recomputing freshness from the persisted quote time (UTC) */
  const raw = String(o.datetime||'');
  const ts = Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(raw)?raw:raw+'Z');
  const fa = Date.parse((m&&m.forecastAt)||o.snapshotAt||'');
  if(Number.isFinite(ts) && Number.isFinite(fa) && ts<=fa && (fa-ts)<=15*60*1000) return o;
  return null;
}
function priceCell(mk, m){
  const q = eligibleQuote(mk, m);
  if(q) return '<b>'+Number(q.price).toFixed(2)+'</b>';
  return '<span class="note-sm">no eligible price</span>';
}

/* ---------- market rows ---------- */
function whyOf(mk){
  return mk && mk.reason ? esc(mk.reason) : 'Consensus of the 1,100-configuration ensemble';
}
function marketRow(m, mk){
  const sp = paradigmSpread(m, mk.key);
  return '<tr>'
    +'<td><b>'+esc(mk.sel)+'</b></td>'
    +'<td class="num">'+pct(mk.p)+'</td>'
    +'<td class="num">'+fairDecimal(mk.p)+'</td>'
    +'<td class="num">'+spreadText(sp)+'</td>'
    +'<td>'+esc(bandLabel(mk.p))+'</td>'
    +'<td class="why-cell">'+whyOf(mk)+'</td>'
    +'<td class="num">'+priceCell(mk, m)+'</td>'
    +'</tr>';
}
function marketBoard(m, keys){
  let rows = (m.markets||[]);
  if(keys) rows = rows.filter(mk=>keys.includes(mk.key));
  if(!rows.length) return '<p class="note-sm">No market rows stored for this fixture.</p>';
  return '<div class="tblwrap"><table class="tbl">'
    +'<thead><tr><th>Market</th><th class="num">Prob.</th><th class="num">Fair (1/p)</th><th class="num">Paradigm spread</th><th>Band</th><th>Why</th><th class="num">Book price</th></tr></thead>'
    +'<tbody>'+rows.map(mk=>marketRow(m,mk)).join('')+'</tbody></table></div>';
}
function priceFootnote(){
  return 'A “book price” appears only when a named bookmaker quoted full-time, pre-match, at or before the forecast moment and within 15 minutes. Any other gap between a quote and the model fair price is a difference of numbers, not expected value. No price means EV is unavailable — not zero.';
}

/* ---------- 1X2 helpers ---------- */
function x12FromMatch(m){
  if(m && m.x12 && Number.isFinite(m.x12.h)) return m.x12;
  const out = {h:null,d:null,a:null};
  (m&&m.markets||[]).forEach(mk=>{
    if(mk.key==='H') out.h=mk.p;
    else if(mk.key==='D') out.d=mk.p;
    else if(mk.key==='A') out.a=mk.p;
  });
  return out;
}
function topScorelines(m, n){
  return (m&&m.markets||[]).filter(mk=>/^CS\d{2}$/.test(mk.key||'')).sort((a,b)=>b.p-a.p).slice(0,n||3);
}

/* ---------- ESPN decimal 1X2 (only when home, draw AND away all exist) ---------- */
function espnOdds1x2(m){
  const list = (m && (m.espnOdds || m.odds)) || [];
  const o = list[0];
  if(!o) return {absent:true};
  const h = Number(o.homeTeamOdds && o.homeTeamOdds.moneyLine);
  const d = Number(o.drawOdds && o.drawOdds.moneyLine);
  const a = Number(o.awayTeamOdds && o.awayTeamOdds.moneyLine);
  if([h,d,a].every(v=>Number.isFinite(v)&&v>1)) return {h,d,a,providedBy:o.provider && o.provider.name ? o.provider.name : 'ESPN'};
  return {absent:true};
}

/* ---------- fixture card ----------
   Rules encoded here:
   - If either club is missing from the standings table (or no locked market
     rows exist), the card says “no estimate” and renders nothing else.
   - Score is hidden until the match has started.
   - ESPN decimal 1X2 shows only when the feed supplies home, draw and away. */
function stateOf(m){
  if(m.state==='in') return 'live';
  if(m.state==='post' || m.completed) return 'final';
  return 'pre';
}
function stateChip(m){
  const s = stateOf(m);
  if(s==='live') return '<span class="chip live"><span class="dot"></span>LIVE</span>';
  if(s==='final') return '<span class="chip dim">FINAL</span>';
  return '<span class="chip ion">PRE-MATCH</span>';
}
function topPicks(m){
  const mks = (m && m.markets || []).filter(mk => Number.isFinite(mk.p) && mk.p > 0);
  const x = x12FromMatch(m);
  const homeName = (m.home && m.home.name) || 'Home';
  const awayName = (m.away && m.away.name) || 'Away';
  const result = [
    {sel:'1 ' + homeName, p:x.h, key:'H'},
    {sel:'X Draw',        p:x.d, key:'D'},
    {sel:'2 ' + awayName, p:x.a, key:'A'}
  ].filter(o => Number.isFinite(o.p)).sort((a, b) => b.p - a.p)[0] || null;
  const goals = mks
    .filter(mk => /^[OU]\d+(\.\d+)?$/.test(mk.key || ''))
    .sort((a, b) => b.p - a.p)[0] || null;
  const btts = ['BttsY','BttsN']
    .map(k => mks.find(mk => mk.key === k))
    .filter(Boolean).sort((a, b) => b.p - a.p)[0] || null;
  const fam = [['Result', result], ['Goals', goals], ['Both score', btts]]
    .filter(f => f[1]);
  if(!fam.length) return '';
  return '<div class="top-picks">'
    + '<span class="tp-kick">Engine read · best estimate per family</span>'
    + '<div class="tp-row">'
    + fam.map(f => {
        const mk = f[1];
        const sp = paradigmSpread(m, mk.key);
        return '<span class="tp"><small class="tp-fam">' + esc(f[0]) + '</small>'
          + '<b>' + esc(mk.sel || f[0]) + '</b>'
          + '<span class="mono tp-p">' + pct(mk.p, 0) + '</span>'
          + '<span class="mono tp-fair">fair ' + fairDecimal(mk.p) + '</span>'
          + (sp ? '<span class="mono tp-spread">spread ' + esc(spreadText(sp)) + '</span>' : '')
          + '</span>';
      }).join('')
    + '</div>'
    + '<span class="tp-note">one best estimate per family (result / goals / both score) · families read the same match — not an accumulator tip</span>'
    + '</div>';
}
function fixtureCard(m, opts){
  opts = opts || {};
  const lg = (typeof O5D_LEAGUES!=='undefined') ? O5D_LEAGUES.find(l=>l.slug===m.league) : null;
  const comp = m.leagueName || (lg&&lg.n) || m.league || '';
  const s = stateOf(m);
  const started = s!=='pre';
  const ko = eatTime(m.kickoff);
  const hasMarkets = Array.isArray(m.markets) && m.markets.length>0;
  const haveLam = opts.lambda && Number.isFinite(opts.lambda.lamH);
  let mid;
  if(started && m.home && m.home.score!=null && m.away && m.away.score!=null){
    mid = '<span class="score">'+esc(m.home.score)+'–'+esc(m.away.score)+'</span><span class="ko">'+ko+'</span>';
  }else{
    mid = s==='live'
      ? '<span class="ko" style="color:var(--ember)">'+esc(m.clock||'LIVE')+'</span>'
      : '<span class="ko">'+ko+'</span>';
  }
  let body;
  if(!hasMarkets){
    body = '<div class="noest">No estimate — '+(m.noEstimateReason
      ? esc(m.noEstimateReason)
      : 'this fixture has no locked pre-match market rows in the archive.')+'</div>';
  }else{
    const x = x12FromMatch(m);
    const cell = (label,v,key)=>{
      const sp = paradigmSpread(m,key);
      return '<div class="mk-row"><span class="sel">'+label+'</span>'
        +'<span class="p">'+(v!=null?pct(v,0):'—')+'</span>'
        +'<span class="fair">'+(v!=null?fairDecimal(v):'—')+'</span>'
        +'<span class="why">'+(v!=null?('fair 1/p · spread '+spreadText(sp)):'no estimate')+'</span></div>';
    };
    const lam = haveLam
      ? '<div class="mk-row"><span class="sel">Expected goals λ</span><span class="p">'+opts.lambda.lamH.toFixed(2)+' / '+opts.lambda.lamA.toFixed(2)+'</span><span class="fair"></span><span class="why">home / away, from the current league table</span></div>'
      : '';
    const o25 = (m.markets||[]).find(mk=>mk.key==='O2.5');
    const btts = (m.markets||[]).find(mk=>mk.key==='BttsY');
    const cs = opts.scorelines && opts.scorelines.length ? opts.scorelines : topScorelines(m,3);
    const csRow = cs.length
      ? '<div class="mk-row"><span class="sel">Top scorelines</span><span class="p"></span><span class="fair"></span><span class="why">'+cs.map(c=>esc(String(c.sel).replace(/^CS/,'').replace(/^(\d)(\d)$/,'$1-$2'))+' ('+pct(c.p,0)+')').join(' · ')+'</span></div>'
      : '';
    const eo = espnOdds1x2(m);
    const eoRow = !eo.absent
      ? '<div class="mk-row"><span class="sel">ESPN decimal 1X2</span><span class="p"></span><span class="fair"></span><span class="why">'+Number(eo.h).toFixed(2)+' / '+Number(eo.d).toFixed(2)+' / '+Number(eo.a).toFixed(2)+' (home/draw/away, '+esc(eo.providedBy)+' feed)</span></div>'
      : '<div class="mk-row"><span class="sel">ESPN decimal 1X2</span><span class="p"></span><span class="fair"></span><span class="why">no listed price — the feed does not supply home, draw and away together</span></div>';
    body = topPicks(m)
      + '<div class="mk-rows">'
      + cell('1 '+esc(m.home.name), x.h, 'H')
      + cell('X Draw', x.d, 'D')
      + cell('2 '+esc(m.away.name), x.a, 'A')
      + lam
      + cell('Over 2.5', o25?o25.p:null, 'O2.5')
      + cell('BTTS yes', btts?btts.p:null, 'BttsY')
      + csRow + eoRow
      + '</div>'
      + (opts.expand? '<details class="more"><summary>Full market board with fair decimals, spreads and reasons</summary><div class="inner">'+marketBoard(m)+priceFootnote()+'</div></details>':'');
  }
  return '<article class="fcard panel" data-id="'+esc(String(m.id))+'">'
    +'<div class="top"><span class="comp">'+esc(comp)+'</span>'+stateChip(m)+'</div>'
    +'<div class="vs"><div class="team">'+esc(m.home.name)+'</div><div class="mid">'+mid+'</div><div class="team away">'+esc(m.away.name)+'</div></div>'
    + body
    +'</article>';
}
