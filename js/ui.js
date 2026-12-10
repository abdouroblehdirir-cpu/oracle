/* ============================================================
   ORACLE Ω — minimal UI layer (rebuild 600)
   One job: keep the East Africa Time clock honest on every page.
   The 5D corner mark is a static SVG animated in CSS and frozen
   by prefers-reduced-motion. No background canvas, no telemetry.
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
})();
