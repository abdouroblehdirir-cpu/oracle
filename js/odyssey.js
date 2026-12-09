/* ORACLE ODYSSEY — shared navigation and interaction polish. No forecast/data mutation. */
(function(){
 'use strict';
 var reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
 var links=[
  {label:'Overview',view:'dashboard',href:'?view=dashboard'},
  {label:'Fixtures',view:'picks',href:'?view=picks'},
  {label:'Performance',view:'performance',href:'?view=performance'},
  {label:'Intelligence',view:'intel',href:'?view=intel'},
  {label:'Research',view:'research',href:'?view=research'},
  {label:'Guide',href:'guide/'},{label:'Methodology',href:'methodology/'},
  {label:'Execution audit',href:'execution/'},{label:'Verification',href:'verify/'},
  {label:'Accountability',href:'compare/'},{label:'Historical lab',href:'history/'}
 ];
 function basePath(){
  var p=location.pathname;
  var dirs=['overview','fixtures','intelligence','performance','research','guide','methodology','execution','verify','compare','history'];
  for(var i=0;i<dirs.length;i++){var re=new RegExp('/'+dirs[i]+'/$');if(re.test(p))return p.replace(re,'/');}
  return p.endsWith('/')?p:p.slice(0,p.lastIndexOf('/')+1);
 }
 function mountRail(){
  if(document.querySelector('.odyssey-rail'))return;
  var header=document.querySelector('body>header');
  var sub=document.querySelector('body>.research-subnav');
  if(sub)return; /* Standalone evidence pages already have their own full navigation. */
  if(!header)return;
  var rail=document.createElement('nav');rail.className='odyssey-rail';rail.setAttribute('aria-label','ORACLE workspaces');
  var label=document.createElement('span');label.className='rail-label';label.textContent='WORKSPACES';rail.appendChild(label);
  var root=basePath();
  links.forEach(function(item){
   var a=document.createElement('a');
   a.textContent=item.label;
   if(item.view){
    a.href=root+item.href;
    var current=new URLSearchParams(location.search).get('view')||'dashboard';
    var routeMap={marketlab:'intel',models:'intel',stats:'intel',matrix:'intel',news:'intel',matches:'picks',acca:'picks',tracker:'dashboard',audit:'performance'};
    var active=(routeMap[current]||current)===item.view;
    if(active)a.setAttribute('aria-current','page');
    a.addEventListener('click',function(e){
     if(typeof window.go==='function'){e.preventDefault();window.go(item.view);}
    });
   }else{
    a.href=root+item.href;
    if(location.pathname===a.pathname)a.setAttribute('aria-current','page');
   }
   rail.appendChild(a);
  });
  header.insertAdjacentElement('afterend',rail);
 }
 function mountChrome(){
  if(!document.querySelector('.odyssey-progress')){
   var bar=document.createElement('div');bar.className='odyssey-progress';bar.setAttribute('aria-hidden','true');document.body.appendChild(bar);
  }
  if(!document.querySelector('.odyssey-top')){
   var top=document.createElement('button');top.type='button';top.className='odyssey-top';top.setAttribute('aria-label','Back to top');top.title='Back to top';top.textContent='↑';
   top.addEventListener('click',function(){window.scrollTo({top:0,behavior:reduce?'auto':'smooth'});});
   document.body.appendChild(top);
  }
 }
 function update(){
  var h=document.documentElement, max=h.scrollHeight-window.innerHeight;
  var bar=document.querySelector('.odyssey-progress');
  if(bar)bar.style.width=(max>0?Math.max(0,Math.min(100,window.scrollY/max*100)):0)+'%';
  var top=document.querySelector('.odyssey-top');
  if(top)top.classList.toggle('is-visible',window.scrollY>420);
 }
 function init(){
  mountRail();mountChrome();update();
  window.addEventListener('scroll',update,{passive:true});
  window.addEventListener('resize',update,{passive:true});
  if(typeof window.go==='function'){
   var original=window.go;
   if(!original.__odysseyWrapped){
    var wrapped=function(v,o){var result=original.call(this,v,o);var rail=document.querySelector('.odyssey-rail');if(rail){rail.querySelectorAll('[aria-current="page"]').forEach(function(n){n.removeAttribute('aria-current');});var routeMap={marketlab:'intel',models:'intel',stats:'intel',matrix:'intel',news:'intel',matches:'picks',acca:'picks',tracker:'dashboard',audit:'performance'};var route=routeMap[v]||v;var target=rail.querySelector('a[href*="view='+route+'"]');if(target)target.setAttribute('aria-current','page');}return result;};
    wrapped.__odysseyWrapped=true;window.go=wrapped;
   }
  }
 }
 if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',init,{once:true});else init();
})();