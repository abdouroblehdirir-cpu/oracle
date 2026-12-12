/* ORACLE Ω — minimal interface utilities: offline shell, EAT clock, persistent density. */
'use strict';
(function(){
  var root=document.documentElement;
  if('serviceWorker' in navigator && /^https?:$/.test(location.protocol)){
    try{
      var base=root.getAttribute('data-base');
      if(base===null){var match=location.pathname.match(/^(.*\/oracle\/)/);base=match?match[1].slice(location.origin.length):'./';}
      navigator.serviceWorker.register(base+'sw.js').catch(function(){});
    }catch(e){}
  }
  function eatClock(){
    var now=new Date();
    try{
      var time=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',hour:'2-digit',minute:'2-digit',hour12:false}).format(now);
      var date=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',day:'2-digit',month:'2-digit',year:'numeric'}).format(now);
      return date+' '+time+' EAT';
    }catch(e){return '--:-- EAT';}
  }
  function updateClock(){document.querySelectorAll('[data-eat-clock]').forEach(function(el){el.textContent=eatClock();});}
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',updateClock);else updateClock();
  setInterval(updateClock,30000);
  function setFeedStatus(state, title){
    document.querySelectorAll('[data-feed-status]').forEach(function(el){
      var pill=el.closest('.status');
      if(!pill)return;
      pill.dataset.state=state;
      pill.title=title;
      el.textContent=state==='healthy'?'feeds healthy'
        :state==='degraded'?'feeds degraded'
        :state==='stale'?'feed snapshot stale'
        :state==='checking'?'checking feeds'
        :'feeds unavailable';
    });
  }
  var feedBase=root.getAttribute('data-base');
  if(feedBase===null)feedBase='./';
  fetch(feedBase+'data/live-feed.json',{cache:'no-store'})
    .then(function(response){
      if(!response.ok)throw new Error('HTTP '+response.status);
      return response.json();
    })
    .then(function(feed){
      var generated=Date.parse(feed.generatedAt);
      var age=Date.now()-generated;
      var state=feed.status==='healthy'||feed.status==='degraded'?feed.status:'unavailable';
      if(!Number.isFinite(generated)||age < -5*60*1000||age > 30*60*1000)state='stale';
      setFeedStatus(state,'Public source-feed health only; it is not a forecast-accuracy signal. Snapshot: '+(feed.generatedAt||'timestamp unavailable'));
    })
    .catch(function(){
      setFeedStatus('unavailable','The public feed-health snapshot could not be loaded.');
    });
  var KEY='oracle-density';
  function apply(mode){
    root.setAttribute('data-density',mode);
    document.querySelectorAll('[data-density-toggle]').forEach(function(btn){
      btn.setAttribute('aria-pressed',String(mode==='compact'));
      btn.textContent=mode==='compact'?'density: compact':'density: comfy';
    });
  }
  var saved='default';
  try{saved=localStorage.getItem(KEY)||'default';}catch(e){}
  apply(saved==='compact'?'compact':'default');
  document.addEventListener('click',function(e){
    var btn=e.target&&e.target.closest?e.target.closest('[data-density-toggle]'):null;
    if(!btn)return;
    var next=root.getAttribute('data-density')==='compact'?'default':'compact';
    apply(next);
    try{localStorage.setItem(KEY,next);}catch(e2){}
  });
})();
