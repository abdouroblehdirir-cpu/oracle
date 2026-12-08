/* ORACLE — public bookmaker-odds presentation layer.
   Reads the server-published OddFeeds snapshot; never exposes the API key in the browser. */
let O5D_ODDS_SNAPSHOT = null;
let O5D_ODDS_STATUS = 'loading';

async function loadOddsSnapshot(){
  try{
    const r = await fetch('data/odds.json?ts='+Date.now(), {cache:'no-store'});
    if(!r.ok) throw new Error('No odds snapshot');
    const data = await r.json();
    if(data.provider !== 'OddFeeds' || !Array.isArray(data.matches)) throw new Error('Invalid odds snapshot');
    O5D_ODDS_SNAPSHOT = data;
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
  const rows=quotes.filter(q=>[0,1,6].includes(q.period_id) && labels[q.type_id] && q.price>1
    && (![2,3,4,5,6,7].includes(q.type_id) || Number(q.hc||0)===0))
    .sort((a,b)=>a.type_id-b.type_id || (a.hc||0)-(b.hc||0) || Number(!!a.inplay)-Number(!!b.inplay) || b.price-a.price);
  if(!rows.length) return '<h4 class="sub">'+(LANG==='fr'?'COTES BOOKMAKERS':'BOOKMAKER ODDS')+'</h4><p class="note">'+(LANG==='fr'?'Aucun marché principal disponible.':'No supported full-time market prices returned.')+'</p>';
  const groups={};
  rows.forEach(q=>{const k=q.type_id+'|'+(q.hc||0)+'|'+q.period_id+'|'+(q.inplay?'LIVE':'PRE');(groups[k]=groups[k]||[]).push(q);});
  const pred=S.preds[m.id], probByType={2:pred&&pred.x12.h,3:pred&&pred.x12.d,4:pred&&pred.x12.a};
  const body=Object.entries(groups).map(([k,arr])=>{
    const [type,line,period,mode]=k.split('|');
    const best=arr.reduce((x,y)=>y.price>x.price?y:x);
    const prob=probByType[type];
    const ev=mode==='PRE' && Number(period)===1 && prob!=null?((prob*best.price-1)*100):null;
    const periodLabel=({0:'1H',1:'FT',6:'2H'})[period]||period;
    const market=labels[type]+([8,9,29,30,46,47].includes(type)?' '+(line||''):'')+' · '+periodLabel+' · '+mode;
    const val=ev!=null && best.price>1.5
      ? '<span class="'+(ev>0?'hit':'miss')+'">'+(ev>0?'+':'')+ev.toFixed(1)+'% EV*</span>'
      : '<span class="note">'+(best.price<=1.5?'Below 1.50 threshold':'—')+'</span>';
    return '<tr><td>'+esc(market)+'</td><td>'+esc(best.bookmaker&&best.bookmaker.name||'—')+'</td><td class="num"><b>'+best.price.toFixed(2)+'</b></td><td>'+val+'</td><td class="note">'+esc(best.datetime||'—')+'</td></tr>';
  }).join('');
  return '<h4 class="sub">'+(LANG==='fr'?'COTES BOOKMAKERS VÉRIFIÉES':'VERIFIED BOOKMAKER ODDS')+'</h4>'
    +'<p class="note" style="margin-bottom:8px">OddFeeds · '+quotes.length+' '+(LANG==='fr'?'prix':'prices')+' · '+esc(O5D_ODDS_SNAPSHOT.generatedAt||'')+'</p>'
    +'<div style="overflow-x:auto"><table class="tbl"><tr><th>Market</th><th>Best book</th><th>Odds</th><th>Model EV*</th><th>Price updated (UTC)</th></tr>'+body+'</table></div>'
    +'<p class="note" style="margin-top:8px">*EV = model probability × best listed decimal price − 1. This is an estimate, not a guarantee; prices may change and market coverage varies. Only displayed when odds exceed 1.50. '+(LANG==='fr'?'Cotes du marché complet uniquement dans ce tableau.':'Full-time prices only in this table.')+'</p>';
}
