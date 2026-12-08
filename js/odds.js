/* ORACLE — public bookmaker-odds presentation layer.
   Reads a scheduled OddFeeds snapshot; never exposes the API key in the browser.
   Snapshot quotes are historical observations, not guaranteed executable/live prices. */
let O5D_ODDS_SNAPSHOT = null;
let O5D_ODDS_STATUS = 'loading';
let O5D_ODDS_FETCHED_AT = 0;
const O5D_ODDS_CLIENT_CACHE_MS = 30 * 60 * 1000;

async function loadOddsSnapshot(){
  if(O5D_ODDS_SNAPSHOT && Date.now() - O5D_ODDS_FETCHED_AT < O5D_ODDS_CLIENT_CACHE_MS){
    return O5D_ODDS_SNAPSHOT;
  }
  try{
    const r = await fetch('data/odds.json?ts='+Date.now(), {cache:'no-store'});
    if(!r.ok) throw new Error('No odds snapshot');
    const data = await r.json();
    if(data.provider !== 'OddFeeds' || !Array.isArray(data.matches)) throw new Error('Invalid odds snapshot');
    O5D_ODDS_SNAPSHOT = data;
    O5D_ODDS_FETCHED_AT = Date.now();
    O5D_ODDS_STATUS = 'ready';
  }catch(e){
    O5D_ODDS_STATUS = 'unavailable';
    O5D_ODDS_SNAPSHOT = null;
  }
}
function oddsNormName(s){
  return String(s||'').normalize('NFD').replace(/[\u0300-\u036f]/g,'')
    .toLowerCase().replace(/\b(fc|cf|afc|sc|club|deportivo|football|soccer)\b/g,'')
    .replace(/[^a-z0-9]/g,'');
}
function oddsForFixture(m){
  if(!O5D_ODDS_SNAPSHOT || !Array.isArray(O5D_ODDS_SNAPSHOT.matches)) return null;
  const h=oddsNormName(m.home.name), a=oddsNormName(m.away.name);
  const kick=+new Date(m.kickoff);
  if(!h||!a||!Number.isFinite(kick)) return null;
  let best=null, bestDiff=Infinity;
  for(const item of O5D_ODDS_SNAPSHOT.matches){
    const ih=oddsNormName(item.teams&&item.teams.home), ia=oddsNormName(item.teams&&item.teams.away);
    if(ih!==h || ia!==a) continue;
    const raw=String(item.start||'');
    const ts=Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(raw)?raw:raw+'Z');
    const diff=Math.abs(ts-kick);
    if(Number.isFinite(diff)&&diff<=4*60*60*1000&&diff<bestDiff){best=item;bestDiff=diff;}
  }
  return best;
}
function oddsTimestamp(value){
  const raw=String(value||'');
  const ts=Date.parse(/[zZ]|[+-]\d\d:\d\d$/.test(raw)?raw:raw+'Z');
  return Number.isFinite(ts)?ts:null;
}
function oddsQuoteAge(q){
  const ts=oddsTimestamp(q.datetime);
  return ts!=null ? Math.max(0,Date.now()-ts) : null;
}
function oddsFreshness(q){
  const age=oddsQuoteAge(q);
  if(age==null) return {label:LANG==='fr'?'HEURE INCONNUE':'TIME UNKNOWN',age:null};
  if(age<=15*60*1000) return {label:LANG==='fr'?'RÉCENT':'FRESH',age};
  if(age<=60*60*1000) return {label:LANG==='fr'?'À SURVEILLER':'AGING',age};
  return {label:LANG==='fr'?'PÉRIMÉ':'STALE',age};
}
function oddsAgeText(age){
  if(age==null) return '';
  const mins=Math.floor(age/60000);
  if(mins<1) return LANG==='fr'?'à l’instant':'just now';
  if(mins<60) return mins+'m';
  const hrs=Math.floor(mins/60), rem=mins%60;
  return hrs+'h '+rem+'m';
}
function renderOddsPanel(m){
  const item=oddsForFixture(m);
  if(!item){
    const msg=O5D_ODDS_STATUS==='ready'
      ? (LANG==='fr'?'Aucune cote vérifiée disponible pour ce match.':'No verified bookmaker price is available for this match.')
      : (LANG==='fr'?'Flux de cotes non configuré ou snapshot indisponible.':'Odds feed is not configured or its snapshot is unavailable.');
    return '<h4 class="sub">'+(LANG==='fr'?'COTES BOOKMAKERS':'BOOKMAKER ODDS')+'</h4><p class="note">'+msg+'</p>';
  }
  const quotes=item.quotes||[];
  const labels={2:'1 · Home',3:'X · Draw',4:'2 · Away',5:'1X',6:'12',7:'X2',8:'Over',9:'Under',10:'BTTS Yes',11:'BTTS No',29:'Corners Over',30:'Corners Under',46:'Cards Over',47:'Cards Under'};
  const rows=quotes.filter(q=>[0,1,6].includes(Number(q.period_id)) && labels[Number(q.type_id)] && Number(q.price)>1
    && (![2,3,4,5,6,7].includes(Number(q.type_id)) || Number(q.hc||0)===0))
    .sort((a,b)=>Number(a.type_id)-Number(b.type_id) || (a.hc||0)-(b.hc||0) || Number(!!a.inplay)-Number(!!b.inplay) || Number(b.price)-Number(a.price));
  if(!rows.length) return '<h4 class="sub">'+(LANG==='fr'?'COTES BOOKMAKERS':'BOOKMAKER ODDS')+'</h4><p class="note">'+(LANG==='fr'?'Aucun marché principal disponible.':'No supported market prices returned.')+'</p>';
  const groups={};
  rows.forEach(q=>{const k=Number(q.type_id)+'|'+(q.hc||0)+'|'+Number(q.period_id)+'|'+(q.inplay?'LIVE':'PRE');(groups[k]=groups[k]||[]).push(q);});
  const pred=S.preds[m.id], probByType={2:pred&&pred.x12.h,3:pred&&pred.x12.d,4:pred&&pred.x12.a};
  const body=Object.entries(groups).map(([k,arr])=>{
    const [type,line,period,mode]=k.split('|');
    const best=arr.reduce((x,y)=>Number(y.price)>Number(x.price)?y:x);
    const freshness=oddsFreshness(best);
    const prob=probByType[type];
    /* EV is intentionally restricted to fresh, pre-match, full-time 1X2 prices. */
    const ev=mode==='PRE' && Number(period)===1 && [2,3,4].includes(Number(type))
      && prob!=null && freshness.age!=null && freshness.age<=15*60*1000
      ? ((prob*Number(best.price)-1)*100) : null;
    const periodLabel=({0:'1H',1:'FT',6:'2H'})[period]||period;
    const modeLabel=mode==='LIVE'
      ? (LANG==='fr'?'EN DIRECT AU RELEVÉ':'IN-PLAY AT SNAPSHOT')
      : (LANG==='fr'?'AVANT MATCH':'PRE-MATCH');
    const market=labels[type]+([8,9,29,30,46,47].includes(Number(type))?' '+(line||''):'')+' · '+periodLabel+' · '+modeLabel;
    let val;
    if(ev!=null && Number(best.price)>1.5){
      val='<span class="'+(ev>0?'hit':'miss')+'">'+(ev>0?'+':'')+ev.toFixed(1)+'% EV*</span>';
    }else if(Number(best.price)<=1.5){
      val='<span class="note">Below 1.50 threshold</span>';
    }else if(mode==='LIVE'){
      val='<span class="note">'+(LANG==='fr'?'Pas d’EV en direct':'No in-play EV')+'</span>';
    }else if(freshness.age==null || freshness.age>15*60*1000){
      val='<span class="note">'+(LANG==='fr'?'Cote trop ancienne pour EV':'Quote too old for EV')+'</span>';
    }else{
      val='<span class="note">—</span>';
    }
    const updated=(best.datetime||'—')+' · '+freshness.label+(freshness.age==null?'':' ('+oddsAgeText(freshness.age)+')');
    return '<tr><td>'+esc(market)+'</td><td>'+esc(best.bookmaker&&best.bookmaker.name||'—')+'</td><td class="num"><b>'+Number(best.price).toFixed(2)+'</b></td><td>'+val+'</td><td class="note">'+esc(updated)+'</td></tr>';
  }).join('');
  const snapAge=Date.parse(String(O5D_ODDS_SNAPSHOT.generatedAt||''));
  const snapAgeText=Number.isFinite(snapAge)?oddsAgeText(Math.max(0,Date.now()-snapAge)):'—';
  return '<h4 class="sub">'+(LANG==='fr'?'COTES BOOKMAKERS VÉRIFIÉES':'VERIFIED BOOKMAKER ODDS')+'</h4>'
    +'<p class="note" style="margin-bottom:8px">OddFeeds · '+quotes.length+' '+(LANG==='fr'?'prix':'prices')+' · snapshot '+esc(O5D_ODDS_SNAPSHOT.generatedAt||'')+' ('+esc(snapAgeText)+')</p>'
    +'<div style="overflow-x:auto"><table class="tbl"><tr><th>Market</th><th>Best book</th><th>Odds</th><th>Model EV*</th><th>Price updated (UTC) · age</th></tr>'+body+'</table></div>'
    +'<p class="note" style="margin-top:8px">*EV = model probability × best listed decimal price − 1. Shown only for pre-match full-time 1X2 quotes updated within the last 15 minutes and odds above 1.50. Historical snapshot prices are not guaranteed executable prices; in-play quotes are marked “IN-PLAY AT SNAPSHOT” and never receive an EV estimate. '+(LANG==='fr'?'La collecte est planifiée toutes les six heures ; vérifiez l’heure de chaque cote.':'Collection runs every six hours; check each quote timestamp before interpreting a price.')+'</p>';
}
