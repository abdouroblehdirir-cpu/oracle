/* ============================================================
   ORACLE Ω — minimal UI layer (rebuild 700)
   Two jobs, both local and instant:
   1. keep the East Africa Time clock honest on every page;
   2. remember the density preference (comfortable / compact).
   No telemetry, no network. The nebula field lives in field.js
   and is frozen by prefers-reduced-motion.
   ============================================================ */
'use strict';
(function(){
  function fmt(){
    var now = new Date();
    try{
      var t = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',hour:'2-digit',minute:'2-digit',hour12:false}).format(now);
      var d = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',day:'2-digit',month:'2-digit',year:'numeric'}).format(now);
      return d + ' ' + t + ' EAT';
    }catch(e){ return '--:-- EAT'; }
  }
  function tick(){
    document.querySelectorAll('[data-eat-clock]').forEach(function(el){ el.textContent = fmt(); });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', tick);
  else tick();
  setInterval(tick, 30000);

  var KEY = 'oracle-density';
  function apply(mode){
    document.documentElement.setAttribute('data-density', mode);
    document.querySelectorAll('[data-density-toggle]').forEach(function(btn){
      btn.setAttribute('aria-pressed', String(mode === 'compact'));
      btn.textContent = mode === 'compact' ? 'density: compact' : 'density: comfy';
    });
  }
  var saved = 'default';
  try{ saved = localStorage.getItem(KEY) || 'default'; }catch(e){}
  apply(saved === 'compact' ? 'compact' : 'default');
  document.addEventListener('click', function(e){
    var btn = e.target && e.target.closest ? e.target.closest('[data-density-toggle]') : null;
    if(!btn) return;
    var next = document.documentElement.getAttribute('data-density') === 'compact' ? 'default' : 'compact';
    apply(next);
    try{ localStorage.setItem(KEY, next); }catch(e2){}
  });
})();
