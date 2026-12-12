/* ORACLE Ω live feed collector — public endpoints only; no credentials. */
import fs from 'node:fs/promises';

const LEAGUES = [
'eng.1','eng.2','eng.3','eng.4','esp.1','esp.2','ita.1','ita.2','ger.1','ger.2','fra.1','fra.2',
'ned.1','por.1','tur.1','bel.1','sco.1','gre.1','den.1','swe.1','nor.1','usa.1','bra.1','mex.1',
'arg.1','jpn.1','ksa.1','aus.1','chi.1','col.1','uru.1','rus.1','aut.1','sui.1','cze.1','irl.1',
'bra.2','arg.2','mex.2','ned.2','ind.1','chn.1','rsa.1','uefa.champions','uefa.europa','uefa.europa.conf'
];
const now = new Date();
const date = new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Djibouti',year:'numeric',month:'2-digit',day:'2-digit'}).format(now);
const timeout = 12000;
async function getJSON(url, headers={}) {
  const controller = new AbortController();
  const timer = setTimeout(()=>controller.abort(), timeout);
  try {
    const r = await fetch(url,{signal:controller.signal,headers:{'accept':'application/json','user-agent':'ORACLE-Omega-Static-Research/1.0',...headers}});
    if(!r.ok) throw new Error('HTTP '+r.status);
    return await r.json();
  } finally { clearTimeout(timer); }
}
function espEvent(ev, league) {
  const comp=ev.competitions?.[0]||{};
  const home=comp.competitors?.find(x=>x.homeAway==='home')||{};
  const away=comp.competitors?.find(x=>x.homeAway==='away')||{};
  if(!home.team?.id||!away.team?.id) return null;
  const status=(comp.status||ev.status||{}).type||{};
  return {id:String(ev.id),source:'ESPN',league,leagueName:ev.season?.name||league,kickoff:ev.date,
    status:status.state||'unknown',completed:!!status.completed,detail:status.shortDetail||status.description||'',
    home:{id:String(home.team.id),name:home.team.displayName||home.team.name,score:home.score??null},
    away:{id:String(away.team.id),name:away.team.displayName||away.team.name,score:away.score??null},
    venue:comp.venue?.fullName||null};
}
async function pool(items, limit, fn) {
  let i=0; const out=[];
  await Promise.all(Array.from({length:limit},async()=>{while(i<items.length){const n=i++;try{out.push(await fn(items[n]));}catch(e){out.push({error:String(e),item:items[n]});}}}));
  return out;
}
const espResults=await pool(LEAGUES,8,async league=>{
  const j=await getJSON('https://site.api.espn.com/apis/site/v2/sports/soccer/'+league+'/scoreboard?dates='+date.replaceAll('-',''));
  return {league,events:(j.events||[]).map(e=>espEvent(e,league)).filter(Boolean)};
});
const espOK=espResults.filter(x=>x&&!x.error);
const espFails=espResults.filter(x=>x?.error);
let sofa={ok:false,events:[],error:null};
try {
  /* SofaScore rejects datacenter user agents; use browser-like headers and one retry. */
  let j=null,lastErr=null;
  for(let attempt=0;attempt<2;attempt++){
    try{
      j=await getJSON('https://www.sofascore.com/api/v1/sport/football/scheduled-events/'+date,
        {'referer':'https://www.sofascore.com/','accept-language':'en-US,en;q=0.9',
         'user-agent':'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'});
      break;
    }catch(err){ lastErr=err; if(attempt===0) await new Promise(r=>setTimeout(r,2500)); }
  }
  if(!j) throw lastErr||new Error('SofaScore unreachable after retry');
  const events=(j.events||[]).map(e=>{
    if(!e.homeTeam||!e.awayTeam) return null;
    return {id:String(e.id),source:'SofaScore',league:e.tournament?.name||e.tournament?.uniqueTournament?.name||'Football',
      kickoff:e.startTimestamp?new Date(e.startTimestamp*1000).toISOString():null,
      status:e.status?.type||'unknown',completed:['finished','afterextra','afterpenalties'].includes(e.status?.type),
      detail:e.status?.description||'',home:{id:String(e.homeTeam.id),name:e.homeTeam.name,score:e.homeScore?.current??null},
      away:{id:String(e.awayTeam.id),name:e.awayTeam.name,score:e.awayScore?.current??null},venue:e.venue?.stadium?.name||null};
  }).filter(Boolean);
  sofa={ok:true,events,error:null};
} catch(e) { sofa={ok:false,events:[],error:String(e?.message||e)}; }
const espEvents=espOK.flatMap(x=>x.events);
const all=[...espEvents,...sofa.events];
const dedup=new Map();
for(const e of all){const k=e.id;const old=dedup.get(k);if(!old||e.source==='ESPN')dedup.set(k,e);}
const events=[...dedup.values()].sort((a,b)=>String(a.kickoff||'').localeCompare(String(b.kickoff||'')));
const healthy=espOK.length>0||sofa.ok;
const status=!healthy?'degraded':(espFails.length||!sofa.ok?'degraded':'healthy');
const result={schema:'oracle-live-feed-v1',generatedAt:now.toISOString(),dateEAT:date,timezone:'Africa/Djibouti (UTC+3)',
  status,sourceStatus:{espn:{status:espOK.length?'ok':'failed',competitionsAttempted:LEAGUES.length,competitionsSucceeded:espOK.length,competitionsFailed:espFails.length,errors:espFails.slice(0,8).map(x=>({league:x.item,error:x.error}))},
    sofascore:{status:sofa.ok?'ok':'failed',error:sofa.error}},
  counts:{events:events.length,espn:espEvents.length,sofascore:sofa.events.length,finished:events.filter(e=>e.completed).length},
  events,notice:'Public feeds are best-effort and may be delayed, rate-limited, changed or unavailable. Missing events are not interpreted as zero events.'};
await fs.mkdir('data',{recursive:true});
await fs.writeFile('data/live-feed.json',JSON.stringify(result,null,2)+'\n');
console.log(JSON.stringify({status,counts:result.counts,sourceStatus:result.sourceStatus}));
