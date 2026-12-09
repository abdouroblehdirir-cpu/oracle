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
    const TAU=2*Math.PI, RR=7, CIRC=(TAU*RR).toFixed(1);
    function ring(done,total){
      const frac=total?done/total:0;
      return '<svg class="fh-ring" viewBox="0 0 18 18" aria-hidden="true"><circle class="fh-ring-bg" cx="9" cy="9" r="'+RR+'"/><circle class="fh-ring-fg" cx="9" cy="9" r="'+RR+'" stroke-dasharray="'+(frac*TAU*RR).toFixed(1)+' '+CIRC+'"/></svg>';
    }
    if(!f.attempted||!f.updatedAt){
      chip.innerHTML='<span class="fh-dot" aria-hidden="true"></span><b class="fh-label">'+(LANG==='fr'?'ANALYSE DES FLUX':'SCANNING FEEDS')+'</b>'
        +(f.attempted?'<span class="fh-seg">'+f.succeeded+'/'+f.attempted+'</span>':'');
      chip.dataset.state='pending';
      chip.title=LANG==='fr'?'Le relevé des compétitions est toujours en cours':'Competition scan is still running; do not treat this as an online or offline result';
      return;
    }
    const ok=f.succeeded,total=f.attempted,failed=f.failed;
    const updated=new Intl.DateTimeFormat(undefined,{timeZone:'Africa/Djibouti',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(f.updatedAt));
    const state=ok===0?'critical':failed>0?'partial':'online';
    const label=state==='critical'?(LANG==='fr'?'INDISPONIBLE':'UNAVAILABLE'):state==='partial'?(LANG==='fr'?'PARTIEL':'PARTIAL'):(LANG==='fr'?'EN LIGNE':'ONLINE');
    chip.innerHTML='<span class="fh-dot" aria-hidden="true"></span><b class="fh-label">'+label+'</b>'
      +'<span class="fh-seg">'+ring(ok,total)+ok+'/'+total+'</span>'
      +'<span class="fh-seg fh-seg2">'+f.fixtureCount+' '+(LANG==='fr'?'matchs':'fixtures')+'</span>';
    chip.setAttribute('aria-label',label+' · '+ok+'/'+total+' · '+f.fixtureCount);
    chip.dataset.state=state;
    chip.title=(LANG==='fr'?'Compétitions avec réponse valide':'Competitions with valid response')+': '+ok+'/'+total+' | '+(LANG==='fr'?'Matchs reçus':'Fixtures received')+': '+f.fixtureCount+' | '+(LANG==='fr'?'Dernière mise à jour':'Last update')+': '+updated+' EAT | '+(LANG==='fr'?'Date demandée':'Requested date')+': '+(f.requestedDate||'—')+(failed?' | '+f.failures.map(x=>x.league+': '+x.error).join('; '):'');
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
    note.innerHTML='<span class="in-ic" aria-hidden="true">🛡️</span><div class="in-body">'+(LANG==='fr'
      ? '<strong>TRANSPARENCE DES DONNÉES</strong><span>Flux ESPN disponibles uniquement · 24 configurations paramétrées dans 6 familles statistiques · pas de consensus IA externe · '+(O5D_ODDS_STATUS==='ready'?'instantané de cotes OddFeeds chargé ; couverture variable.':'aucun instantané bookmaker vérifié ; EV indisponible.')+' Les probabilités ne garantissent aucun résultat.</span>'
      : '<strong>DATA INTEGRITY</strong><span>Available ESPN feeds only · 24 parameterized configurations across 6 statistical families · no external AI consensus · '+(O5D_ODDS_STATUS==='ready'?'OddFeeds bookmaker snapshot available; price coverage varies.':'no verified bookmaker snapshot loaded; EV unavailable.')+' Probabilities do not guarantee outcomes.</span>')+'</div>';
  }
  syncIntegrityNotice();
  setInterval(syncIntegrityNotice,5000);
  window.addEventListener('focus',syncIntegrityNotice);
})();


/* Boot resilience: surface startup/render failures without depending on app globals. */
(function(){
  const originalRenderView=window.renderView;
  function currentTarget(){
    const active=document.querySelector('.page.on');
    if(active){
      const inner=active.querySelector('[id^="v-"]');
      if(inner)return inner;
    }
    return document.getElementById('v-dashboard')||document.querySelector('main');
  }
  function showBootError(error, title){
    const target=currentTarget();
    if(!target)return;
    let panel=document.getElementById('o5dBootDiagnostic');
    if(!panel){
      panel=document.createElement('section');
      panel.id='o5dBootDiagnostic';
      panel.className='glass panel';
      panel.setAttribute('role','alert');
      panel.setAttribute('aria-live','assertive');
      panel.style.cssText='margin:18px 0;padding:22px;border:1px solid rgba(255,90,110,.5);border-radius:14px';
      target.prepend(panel);
    }
    const heading=document.createElement('h2');
    heading.className='sec';
    heading.style.color='#ff6d92';
    heading.textContent=title||'ORACLE needs a recovery';
    const copy=document.createElement('p');
    copy.className='note';
    copy.textContent='The page is online, but the application did not complete this operation. Check your connection and retry. Your saved selections are not intentionally cleared.';
    const details=document.createElement('details');
    const summary=document.createElement('summary');
    summary.textContent='Technical detail';
    const code=document.createElement('code');
    code.style.cssText='display:block;white-space:pre-wrap;overflow-wrap:anywhere;margin-top:8px';
    code.textContent=String(error&&error.stack||error&&error.message||error||'No technical detail was provided');
    details.append(summary,code);
    const retry=document.createElement('button');
    retry.className='btn';
    retry.type='button';
    retry.textContent='Retry dashboard';
    retry.addEventListener('click',()=>{
      if(typeof window.loadAll==='function'){
        retry.disabled=true;retry.textContent='Retrying…';
        Promise.resolve(window.loadAll()).catch(e=>showBootError(e,'Retry failed')).finally(()=>{retry.disabled=false;retry.textContent='Retry dashboard';});
      }else{
        window.location.reload();
      }
    });
    panel.replaceChildren(heading,copy,details,retry);
  }
  if(typeof originalRenderView==='function'){
    window.renderView=function(){
      try{
        const panel=document.getElementById('o5dBootDiagnostic');
        if(panel)panel.remove();
        return originalRenderView();
      }catch(error){
        console.error('[ORACLE render]',error);
        showBootError(error,'ORACLE could not finish rendering this view');
      }
    };
  }else{
    showBootError(new Error('The main application render function was not defined.'),'ORACLE application did not initialize');
  }
  window.addEventListener('error',event=>{
    console.error('[ORACLE runtime]',event.error||event.message);
    const dash=document.getElementById('v-dashboard');
    if(!dash||!dash.textContent.trim())showBootError(event.error||event.message,'ORACLE runtime error');
  });
  window.addEventListener('unhandledrejection',event=>{
    console.error('[ORACLE async]',event.reason);
    const dash=document.getElementById('v-dashboard');
    if(!dash||!dash.textContent.trim())showBootError(event.reason,'ORACLE data request failed');
  });
  /* Detect an app script that loaded but never initialized its clock or first view. */
  window.setTimeout(()=>{
    const clock=document.getElementById('utcClock');
    const dash=document.getElementById('v-dashboard');
    if(clock&&clock.textContent.trim()==='--:-- UTC'&&(!dash||!dash.textContent.trim())){
      showBootError(new Error('The application startup watchdog expired before the first dashboard render.'),'ORACLE startup timed out');
    }
  },12000);
  try{
    if(typeof window.renderView==='function')window.renderView();
  }catch(error){showBootError(error);}
})();
