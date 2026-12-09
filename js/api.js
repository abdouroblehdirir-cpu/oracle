/* ============ ORACLE 5D — Real data layer (public ESPN soccer API, no key) ============ */
const O5D_LEAGUES = [
  {slug:'eng.1',n:'Premier League',c:'🏴󠁧󠁢󠁥󠁮󠁧󠁿'},{slug:'eng.2',n:'Championship',c:'🏴󠁧󠁢󠁥󠁮󠁧󠁿'},
  {slug:'esp.1',n:'LaLiga',c:'🇪🇸'},{slug:'esp.2',n:'LaLiga 2',c:'🇪🇸'},
  {slug:'ita.1',n:'Serie A',c:'🇮🇹'},{slug:'ita.2',n:'Serie B',c:'🇮🇹'},
  {slug:'ger.1',n:'Bundesliga',c:'🇩🇪'},{slug:'ger.2',n:'2. Bundesliga',c:'🇩🇪'},
  {slug:'fra.1',n:'Ligue 1',c:'🇫🇷'},{slug:'fra.2',n:'Ligue 2',c:'🇫🇷'},
  {slug:'ned.1',n:'Eredivisie',c:'🇳🇱'},{slug:'por.1',n:'Primeira Liga',c:'🇵🇹'},
  {slug:'tur.1',n:'Süper Lig',c:'🇹🇷'},{slug:'bel.1',n:'Pro League',c:'🇧🇪'},
  {slug:'sco.1',n:'Scottish Premiership',c:'🏴󠁧󠁢󠁳󠁣󠁴󠁿'},{slug:'gre.1',n:'Super League Greece',c:'🇬🇷'},
  {slug:'den.1',n:'Superliga',c:'🇩🇰'},{slug:'swe.1',n:'Allsvenskan',c:'🇸🇪'},
  {slug:'nor.1',n:'Eliteserien',c:'🇳🇴'},{slug:'usa.1',n:'MLS',c:'🇺🇸'},
  {slug:'bra.1',n:'Brasileirão',c:'🇧🇷'},{slug:'mex.1',n:'Liga MX',c:'🇲🇽'},
  {slug:'arg.1',n:'Liga Profesional',c:'🇦🇷'},{slug:'jpn.1',n:'J1 League',c:'🇯🇵'},
  {slug:'ksa.1',n:'Saudi Pro League',c:'🇸🇦'},{slug:'aus.1',n:'A-League',c:'🇦🇺'},
  {slug:'chi.1',n:'Chilean Primera División',c:'🇨🇱'},{slug:'col.1',n:'Primera A',c:'🇨🇴'},
  {slug:'uru.1',n:'Primera División',c:'🇺🇾'},{slug:'rus.1',n:'Russian Premier League',c:'🇷🇺'},
  {slug:'aut.1',n:'Austrian Bundesliga',c:'🇦🇹'},{slug:'sui.1',n:'Swiss Super League',c:'🇨🇭'},
  {slug:'cze.1',n:'Czech Liga',c:'🇨🇿'},{slug:'irl.1',n:'League of Ireland',c:'🇮🇪'},
  {slug:'eng.3',n:'League One',c:'🏴󠁧󠁢󠁥󠁮󠁧󠁿'},{slug:'eng.4',n:'League Two',c:'🏴󠁧󠁢󠁥󠁮󠁧󠁿'},
  {slug:'bra.2',n:'Serie B',c:'🇧🇷'},{slug:'arg.2',n:'Primera Nacional',c:'🇦🇷'},
  {slug:'mex.2',n:'Liga de Expansión',c:'🇲🇽'},{slug:'ned.2',n:'Eerste Divisie',c:'🇳🇱'},
  {slug:'ind.1',n:'Indian Super League',c:'🇮🇳'},{slug:'chn.1',n:'Chinese Super League',c:'🇨🇳'},
  {slug:'rsa.1',n:'PSL',c:'🇿🇦'},
  {slug:'uefa.champions',n:'Champions League',c:'⭐'},{slug:'uefa.europa',n:'Europa League',c:'⭐'},
  {slug:'uefa.europa.conf',n:'Conference League',c:'⭐'}
];
const SB_BASE = 'https://site.api.espn.com/apis/site/v2/sports/soccer/';
const ST_BASE = 'https://site.api.espn.com/apis/v2/sports/soccer/';
const NEWS_URL = 'https://site.api.espn.com/apis/site/v2/sports/soccer/eng.1/news';

const _cache = new Map();
async function fetchJSON(url, ttlMs){
  const hit = _cache.get(url);
  if (hit && Date.now() - hit.at < (ttlMs||60000)) return hit.data;
  const ctrl = new AbortController();
  const timer = setTimeout(()=>ctrl.abort(), 15000);
  try{
    const r = await fetch(url, {signal: ctrl.signal});
    if(!r.ok) throw new Error('HTTP '+r.status);
    const data = await r.json();
    _cache.set(url, {at: Date.now(), data});
    return data;
  } finally { clearTimeout(timer); }
}
function ymd(d){ return d.getUTCFullYear()+'-'+String(d.getUTCMonth()+1).padStart(2,'0')+'-'+String(d.getUTCDate()).padStart(2,'0'); }
function ymdCompact(d){ return ymd(d).replace(/-/g,''); }
function todayUTC(){ const p=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:'Africa/Djibouti',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date()).filter(x=>x.type!=='literal').map(x=>[x.type,x.value])); return new Date(Date.UTC(Number(p.year),Number(p.month)-1,Number(p.day))); }
function addDays(d,n){ const x=new Date(d); x.setUTCDate(x.getUTCDate()+n); return x; }

function normTeam(c){
  const tm = c.team || {};
  return {
    id: tm.id, name: tm.displayName || tm.name || '?', abbr: tm.abbreviation || '',
    logo: tm.logo || (tm.logos && tm.logos[0] && tm.logos[0].href) || '',
    score: c.score != null ? String(c.score) : null,
    winner: !!c.winner,
    form: c.form || '',
    record: (c.records && c.records[0] && c.records[0].summary) || '',
    stats: (c.statistics||[]).map(s=>({name:s.name,abbr:s.abbreviation,val:s.displayValue}))
  };
}
function normEvent(ev, league){
  const comp = (ev.competitions && ev.competitions[0]) || {};
  const home = (comp.competitors||[]).find(c=>c.homeAway==='home') || {};
  const away = (comp.competitors||[]).find(c=>c.homeAway==='away') || {};
  const st = (comp.status || ev.status || {}).type || {};
  const stat = (comp.status || ev.status) || {};
  return {
    id: ev.id, league: league.slug, leagueName: league.n, flag: league.c,
    kickoff: new Date(ev.date),
    state: st.state || 'pre', completed: !!st.completed, detail: st.shortDetail || st.description || '',
    clock: stat.displayClock || '', period: stat.period || 0,
    home: normTeam(home), away: normTeam(away),
    venue: (comp.venue && (comp.venue.fullName||'')) || '',
    odds: Array.isArray(comp.odds) ? comp.odds.filter(o=>o) : [],
    headline: (comp.headlines && comp.headlines[0] && comp.headlines[0].shortLinkText) || ''
  };
}
async function fetchLeagueScoreboard(slug, day){
  const url = SB_BASE + slug + '/scoreboard?dates=' + ymdCompact(day);
  const j = await fetchJSON(url, 45000);
  const lg = O5D_LEAGUES.find(l=>l.slug===slug) || {slug, n:slug, c:''};
  const evs = (j && j.events) || [];
  return evs.map(ev=>normEvent(ev, lg)).filter(m=>m.home.id && m.away.id);
}
const O5D_FEED_STATUS = { attempted:0, succeeded:0, failed:0, fixtureCount:0, updatedAt:null, failures:[] };
async function fetchAllFixtures(day, onProgress){
  const results = [];
  let done = 0, cursor = 0;
  O5D_FEED_STATUS.attempted = O5D_LEAGUES.length;
  O5D_FEED_STATUS.requestedDate = ymd(day);
  O5D_FEED_STATUS.succeeded = 0;
  O5D_FEED_STATUS.failed = 0;
  O5D_FEED_STATUS.fixtureCount = 0;
  O5D_FEED_STATUS.failures = [];
  /* A small worker pool avoids launching every competition request at once,
     which is more reliable on mobile networks and less likely to trigger throttling. */
  const concurrency = Math.min(6, O5D_LEAGUES.length);
  async function worker(){
    while(cursor < O5D_LEAGUES.length){
      const index = cursor++;
      const lg = O5D_LEAGUES[index];
      try{
        const ms = await fetchLeagueScoreboard(lg.slug, day);
        O5D_FEED_STATUS.succeeded++;
        results.push(...ms);
      }catch(e){
        O5D_FEED_STATUS.failed++;
        O5D_FEED_STATUS.failures.push({ league:lg.slug, error:String(e && e.message || e) });
      }finally{
        done++;
        if(onProgress){ try{ onProgress(done, O5D_LEAGUES.length); }catch(e){} }
      }
    }
  }
  await Promise.all(Array.from({length:concurrency},()=>worker()));
  results.sort((a,b)=>a.kickoff-b.kickoff);
  O5D_FEED_STATUS.fixtureCount = results.length;
  O5D_FEED_STATUS.updatedAt = new Date().toISOString();
  return results;
}
function parseStandings(j){
  const out = [];
  const walk = node=>{
    if(!node) return;
    if(node.standings && Array.isArray(node.standings.entries)){
      node.standings.entries.forEach(en=>{
        const st = {}; (en.stats||[]).forEach(s=>{ st[s.name] = (s.value!=null?s.value:(parseFloat(s.displayValue)||0)); });
        out.push({
          id: String(en.team && en.team.id), name: (en.team && (en.team.displayName||en.team.name)) || '?',
          logo: en.team && en.team.logos && en.team.logos[0] ? en.team.logos[0].href : '',
          gp: st.gamesPlayed||0, w: st.wins||0, d: st.ties||0, l: st.losses||0,
          gf: st.pointsFor||0, ga: st.pointsAgainst||0, pts: st.points||0,
          rank: st.rank||0
        });
      });
    }
    if(Array.isArray(node.children)) node.children.forEach(walk);
  };
  walk(j);
  return out.filter(x=>x.id && x.gp>0);
}
const standingsCache = new Map();
async function fetchStandings(slug, season){
  const key = slug+':'+season;
  const hit = standingsCache.get(key);
  if(hit && Date.now()-hit.at < 6*3600*1000) return hit.data;
  try{
    const j = await fetchJSON(ST_BASE + slug + '/standings?season=' + season, 6*3600*1000);
    const rows = parseStandings(j);
    standingsCache.set(key, {at:Date.now(), data:rows});
    return rows;
  }catch(e){ return []; }
}
function currentSeasonYear(){ const now=todayUTC(),y=now.getUTCFullYear(); return now.getUTCMonth()>=6?y:y-1; // European season: Aug–Jul, EAT calendar
}
async function fetchNews(dailyMatches){
  const matches = Array.isArray(dailyMatches) ? dailyMatches : [];
  const targets = matches.filter(m=>m && m.state!=='post').slice(0,40);
  if(!targets.length) return [];
  const leagues = [...new Set(targets.map(m=>m.league).filter(Boolean))].slice(0,10);
  const feeds = await Promise.all(leagues.map(async slug=>{
    try{
      const j = await fetchJSON(SB_BASE+encodeURIComponent(slug)+'/news?limit=50',5*60*1000);
      return Array.isArray(j.articles)?j.articles:[];
    }catch(e){ return []; }
  }));
  const targetTeams = new Map();
  targets.forEach(m=>[m.home,m.away].forEach(team=>{
    if(team&&team.id!=null) targetTeams.set(String(team.id),{id:String(team.id),name:team.name||team.displayName||''});
  }));
  const seen=new Set(), ranked=[];
  feeds.flat().forEach(a=>{
    if(!a||!a.headline) return;
    const id=String(a.id||a.headline); if(seen.has(id)) return; seen.add(id);
    const cats=Array.isArray(a.categories)?a.categories:[];
    const articleTeamIds=new Set(cats.filter(c=>c&&c.type==='team'&&c.teamId!=null).map(c=>String(c.teamId)));
    const hay=(a.headline+' '+(a.description||'')).toLowerCase();
    const related=[];
    targetTeams.forEach(team=>{
      const name=String(team.name||'').toLowerCase().trim();
      if(articleTeamIds.has(team.id)||(name.length>2&&hay.includes(name))) related.push(team.name);
    });
    if(!related.length) return;
    const published=a.published||a.lastModified||'', stamp=Date.parse(published);
    const age=Number.isFinite(stamp)?Math.max(0,Date.now()-stamp):Infinity;
    const recency=Number.isFinite(age)?Math.max(0,72-age/3600000):0;
    const relatedNames = new Set(related);
    const relatedMatches = targets.filter(m=>{
      const homeName = m.home && (m.home.name||m.home.displayName);
      const awayName = m.away && (m.away.name||m.away.displayName);
      return (homeName && relatedNames.has(homeName)) || (awayName && relatedNames.has(awayName));
    }).map(m=>({
      id:String(m.id),
      matchup:(m.home.name||m.home.displayName||'?')+' vs '+(m.away.name||m.away.displayName||'?'),
      league:m.leagueName||m.league||''
    })).slice(0,4);
    ranked.push({headline:a.headline,desc:a.description||'',published,
      link:(a.links&&a.links.web&&a.links.web.href)||'#',
      img:(a.images&&a.images[0]&&a.images[0].url)||'',
      relatedTeams:[...new Set(related)],relatedMatches,relevance:related.length*10+recency/100});
  });
  return ranked.sort((a,b)=>b.relevance-a.relevance).slice(0,24);
}
