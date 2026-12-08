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
      if(m.state!=='pre'||m.completed)return;
      (S.markets[m.id]||[]).forEach(b=>{
        if(!b.key.startsWith('CS') && b.p>=0.50 && b.p<=1) candidates.push({m,b});
      });
    });
    const reservedMatches=new Set();
    function build(id,name,minP,maxP,target,sortMode){
      const eligible=candidates.filter(x=>!reservedMatches.has(x.m.id) && x.b.p>=minP && x.b.p<=maxP);
      eligible.sort((a,b)=>sortMode==='highest'
        ? b.b.p-a.b.p
        : Math.abs(a.b.p-target)-Math.abs(b.b.p-target));
      const legs=[];
      for(const item of eligible){
        if(legs.length>=5)break;
        if(reservedMatches.has(item.m.id))continue;
        reservedMatches.add(item.m.id);
        const m=item.m,b=item.b;
        legs.push({id:m.id+'-'+b.key,matchId:m.id,date:ymd(S.date),
          matchName:m.home.abbr+' v '+m.away.abbr,home:m.home.name,away:m.away.name,
          league:m.league,key:b.key,label:b.label,sel:b.sel,p:b.p});
      }
      return {id,name:t(name),legs,profile:{minP,maxP,target}};
    }
    /* Each profile uses five different fixtures; unavailable profiles are omitted, never padded with duplicates. */
    return [
      build('auto1','aod_safest',0.70,1.00,0.82,'highest'),
      build('auto2','aod_balanced',0.55,0.80,0.68,'target'),
      /* p <= 0.6667 implies model-implied fair odds >= 1.50, not verified bookmaker odds. */
      build('auto3','aod_value',0.50,0.6667,0.60,'target')
    ].filter(a=>a.legs.length>=5);
  };
})();


/* Live feed observability: report provider coverage instead of implying full-world coverage. */
(function(){
  function syncFeedHealth(){
    const clock=document.getElementById('utcClock');
    if(!clock || typeof O5D_FEED_STATUS==='undefined') return;
    let chip=document.getElementById('feedHealth');
    if(!chip){
      chip=document.createElement('span');
      chip.id='feedHealth';
      chip.className='feed-health';
      chip.setAttribute('role','status');
      chip.setAttribute('aria-live','polite');
      clock.insertAdjacentElement('afterend',chip);
    }
    const f=O5D_FEED_STATUS;
    if(!f.attempted){
      chip.textContent=LANG==='fr'?'FLUX · CONNEXION':'FEED · CONNECTING';
      chip.dataset.state='pending';
      chip.title=LANG==='fr'?'En attente du premier relevé ESPN':'Waiting for the first ESPN data scan';
      return;
    }
    const ok=f.succeeded, total=f.attempted, failed=f.failed;
    const updated=f.updatedAt?new Date(f.updatedAt).toLocaleTimeString([], {hour:'2-digit',minute:'2-digit'}):'—';
    chip.textContent=(failed? (LANG==='fr'?'PARTIEL':'PARTIAL'):(LANG==='fr'?'EN LIGNE':'ONLINE'))+' · '+ok+'/'+total+' · '+f.fixtureCount;
    chip.dataset.state=failed?'partial':'online';
    chip.title=(LANG==='fr'?'Compétitions avec réponse valide':'Competitions with valid response')+': '+ok+'/'+total+' | '+(LANG==='fr'?'Matchs reçus':'Fixtures received')+': '+f.fixtureCount+' | '+(LANG==='fr'?'Dernière mise à jour':'Last update')+': '+updated+' | '+(LANG==='fr'?'Date demandée':'Requested date')+': '+(f.requestedDate||'—')+(failed?' | '+f.failures.map(x=>x.league+': '+x.error).join('; '):'');
  }
  syncFeedHealth();
  setInterval(syncFeedHealth,8000);
  window.addEventListener('focus',syncFeedHealth);
})();


/* Persistent methodology notice: distinguish model estimates from verified betting markets. */
(function(){
  function syncIntegrityNotice(){
    const main=document.querySelector('main'); if(!main)return;
    let note=document.getElementById('integrityNotice');
    if(!note){
      note=document.createElement('aside'); note.id='integrityNotice'; note.className='integrity-notice';
      note.setAttribute('role','note'); note.setAttribute('aria-live','polite');
      main.insertBefore(note,main.firstChild);
    }
    note.innerHTML=LANG==='fr'
      ? '<strong>TRANSPARENCE DES DONNÉES</strong><span>Flux ESPN disponibles uniquement · 24 configurations paramétrées dans 6 familles statistiques · pas de consensus IA externe · '+(O5D_ODDS_STATUS==='ready'?'instantané de cotes OddFeeds chargé ; couverture variable.':'aucun instantané bookmaker vérifié ; EV indisponible.')+' Les probabilités ne garantissent aucun résultat.</span>'
      : '<strong>DATA INTEGRITY</strong><span>Available ESPN feeds only · 24 parameterized configurations across 6 statistical families · no external AI consensus · '+(O5D_ODDS_STATUS==='ready'?'OddFeeds bookmaker snapshot available; price coverage varies.':'no verified bookmaker snapshot loaded; EV unavailable.')+' Probabilities do not guarantee outcomes.</span>';
  }
  syncIntegrityNotice();
  setInterval(syncIntegrityNotice,5000);
  window.addEventListener('focus',syncIntegrityNotice);
})();


/* Boot resilience: never leave the primary dashboard silently blank after a render exception. */
(function(){
  const originalRenderView=window.renderView;
  function showBootError(error){
    const target=document.getElementById(S.view==='picks'?'v-matches':S.view==='intel'?'v-models':'v-dashboard');
    if(!target)return;
    const message=error&&error.message?String(error.message):'Unexpected application error';
    target.innerHTML='<section class="glass panel" role="alert" style="margin:18px 0;padding:22px;border:1px solid rgba(255,90,110,.45)">'
      +'<h2 class="sec" style="color:#ff7b8c">ORACLE could not finish rendering this view</h2>'
      +'<p class="note">The website is online, but part of the application did not initialize correctly. Your saved selections have not intentionally been cleared.</p>'
      +'<details style="margin:12px 0"><summary>Technical detail</summary><code style="display:block;white-space:pre-wrap;overflow-wrap:anywhere;margin-top:8px">'+esc(message)+'</code></details>'
      +'<button class="btn" onclick="loadAll()">Retry data and dashboard</button></section>';
  }
  window.renderView=function(){
    try{return originalRenderView();}
    catch(error){console.error('[ORACLE render]',error);showBootError(error);}
  };
  window.addEventListener('error',event=>{
    console.error('[ORACLE runtime]',event.error||event.message);
    if(!document.getElementById('v-dashboard')?.textContent?.trim())showBootError(event.error||new Error(event.message));
  });
  window.addEventListener('unhandledrejection',event=>{
    console.error('[ORACLE async]',event.reason);
    if(!document.getElementById('v-dashboard')?.textContent?.trim())showBootError(event.reason||new Error('Unhandled asynchronous error'));
  });
  /* Re-render once every script has loaded, including this resilience layer. */
  try{renderAll();}catch(error){showBootError(error);}
})();
