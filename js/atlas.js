/* ORACLE ATLAS shared page polish — presentation only. */
(function(){
 'use strict';
 var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 function clock(){
  var nodes=document.querySelectorAll('.research-subnav > span');
  if(!nodes.length)return;
  var value=new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).format(new Date())+' EAT · UTC+3';
  nodes.forEach(function(node){node.textContent=value;node.setAttribute('aria-label','East Africa Time, UTC plus 3');});
 }
 function pointer(e){
  if(reduce||!e||e.pointerType!=='mouse')return;
  var target=e.target&&e.target.closest?e.target.closest('.hero5d,.info-hero,.exec-hero'):null;
  if(!target)return;
  var r=target.getBoundingClientRect();
  target.style.setProperty('--pointer-x',((e.clientX-r.left)/Math.max(1,r.width)*100).toFixed(1)+'%');
  target.style.setProperty('--pointer-y',((e.clientY-r.top)/Math.max(1,r.height)*100).toFixed(1)+'%');
 }
 clock();window.setInterval(clock,1000);
 if(!reduce)document.addEventListener('pointermove',pointer,{passive:true});
})();