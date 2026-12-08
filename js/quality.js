/* Quality fixes layered on the existing app. Keep source data and predictions real. */
(function(){
  const originalStats=window.renderStats;
  window.renderStats=async function(){
    const el=document.getElementById('v-stats');
    if(!el)return;
    if(!S.statsReady){
      el.innerHTML='<h2 class="sec">'+t('st_title')+'</h2>'+skels(5);
      await Promise.all(O5D_LEAGUES.map(async lg=>{
        let rows=await fetchStandings(lg.slug,currentSeasonYear());
        if(!rows.length)rows=await fetchStandings(lg.slug,currentSeasonYear()-1);
        S.standings[lg.slug]=rows;
      }));
      S.statsReady=true;
      renderView();
      return;
    }
    return originalStats();
  };

  window.autoAccas=function(){
    const candidates=[];
    S.matches.forEach(m=>{
      if(m.state==='post'||m.completed)return;
      (S.markets[m.id]||[]).forEach(b=>{
        if(b.risk!=='high'&&b.p>=0.5)candidates.push({m,b});
      });
    });
    candidates.sort((a,b)=>b.b.p-a.b.p);
    function make(id,name,predicate){
      const usedMatches=new Set(),legs=[];
      for(const item of candidates){
        if(legs.length>=5)break;
        if(usedMatches.has(item.m.id)||!predicate(item))continue;
        usedMatches.add(item.m.id);
        const m=item.m,b=item.b;
        legs.push({id:m.id+'-'+b.key,matchId:m.id,date:ymd(S.date),matchName:m.home.abbr+' v '+m.away.abbr,
          home:m.home.name,away:m.away.name,league:m.league,key:b.key,label:b.label,sel:b.sel,p:b.p});
      }
      return {id,name:t(name),legs};
    }
    return [
      make('auto1','aod_safest',x=>x.b.risk==='low'),
      make('auto2','aod_balanced',x=>x.b.risk!=='high'),
      make('auto3','aod_value',()=>true)
    ].filter(a=>a.legs.length>=5);
  };
})();
