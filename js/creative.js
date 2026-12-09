/* ORACLE 5D creative layer — extend the existing native command palette. */
(function(){
  'use strict';
  if(typeof window.cmdkItems!=='function'||typeof window.openCmdk!=='function') return;

  const baseItems=window.cmdkItems;
  const researchItems=[
    {label:'Performance centre',sub:'Forecast calibration, results and market performance',run:()=>go('performance')},
    {label:'Research hub',sub:'Verification, methodology and evidence workspace',run:()=>go('research')},
    {label:'Platform guide',sub:'Navigation and feature guide',run:()=>location.href='guide/'},
    {label:'Methodology & evidence standards',sub:'Forecast methods, probability and evidence rules',run:()=>location.href='methodology/'},
    {label:'Forecast integrity & execution audit',sub:'Quote provenance, timestamps and market integrity',run:()=>location.href='execution/'},
    {label:'Public forecast verification',sub:'Archived records and SHA-256 fingerprints',run:()=>location.href='verify/'},
    {label:'Forecast accountability',sub:'Compare archived forecasts with settled outcomes',run:()=>location.href='compare/'},
    {label:'Historical research lab',sub:'Longitudinal performance and calibration',run:()=>location.href='history/'}
  ];
  window.cmdkItems=function(q){
    const query=String(q||'').trim().toLowerCase();
    const existing=baseItems(query);
    const known=new Set(existing.map(x=>x.label.toLowerCase()));
    const extra=researchItems.filter(x=>(!query||(x.label+' '+x.sub).toLowerCase().includes(query))&&!known.has(x.label.toLowerCase()));
    return existing.concat(extra);
  };

  const root=document.getElementById('cmdk');
  if(root){
    root.setAttribute('role','dialog');
    root.setAttribute('aria-modal','true');
    root.setAttribute('aria-label','ORACLE quick navigation');
    const input=root.querySelector('#cmdkInp');
    const list=root.querySelector('#cmdkList');
    if(input){input.setAttribute('aria-label','Search ORACLE pages, matches and tools');input.setAttribute('aria-controls','cmdkList');}
    if(list){list.setAttribute('role','listbox');list.setAttribute('aria-label','Search results');}
  }

  const render=window.cmdkRender;
  if(typeof render==='function'){
    window.cmdkRender=function(){
      render();
      const list=document.getElementById('cmdkList');
      if(!list)return;
      list.querySelectorAll('.ck-item').forEach((item,index)=>{
        item.setAttribute('role','option');
        item.setAttribute('aria-selected',item.classList.contains('on')?'true':'false');
        item.id='oracle-cmd-option-'+index;
      });
      const selected=list.querySelector('.ck-item.on');
      const input=document.getElementById('cmdkInp');
      if(input&&selected)input.setAttribute('aria-activedescendant',selected.id);
      else if(input)input.removeAttribute('aria-activedescendant');
    };
  }
})();


/* ORACLE NEXUS motion layer: dynamic, reduced-motion aware and pointer-safe. */
(function(){
  'use strict';
  const reduce=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce)return;
  let active=null;
  document.addEventListener('pointermove',e=>{
    if(e.pointerType!=='mouse')return;
    const hero=e.target&&e.target.closest?e.target.closest('.hero5d'):null;
    if(active&&active!==hero){active.style.removeProperty('--pointer-x');active.style.removeProperty('--pointer-y');}
    active=hero;
    if(!hero)return;
    const r=hero.getBoundingClientRect();
    const x=(e.clientX-r.left)/Math.max(1,r.width);
    const y=(e.clientY-r.top)/Math.max(1,r.height);
    hero.style.setProperty('--pointer-x',(x*100).toFixed(1)+'%');
    hero.style.setProperty('--pointer-y',(y*100).toFixed(1)+'%');
  },{passive:true});
  document.addEventListener('pointerout',e=>{
    if(active&&(!e.relatedTarget||!active.contains(e.relatedTarget))){
      active.style.removeProperty('--pointer-x');active.style.removeProperty('--pointer-y');active=null;
    }
  },{passive:true});
  const style=document.createElement('style');
  style.textContent='.hero5d{background-image:radial-gradient(circle 360px at var(--pointer-x,82%) var(--pointer-y,42%),rgba(111,173,255,.12),transparent 70%),radial-gradient(ellipse 45% 75% at 83% 40%,rgba(101,131,255,.2),transparent 72%),radial-gradient(ellipse 45% 80% at 10% 100%,rgba(63,229,191,.12),transparent 68%),linear-gradient(118deg,rgba(14,23,46,.96),rgba(10,17,36,.78) 55%,rgba(17,20,49,.92))}';
  document.head.appendChild(style);
})();

/* ORACLE NEXUS: lightweight 3D-feel signal field for the live dashboard hero.
   Canvas is decorative only; it never reads or alters forecast data. */
(function(){
  'use strict';
  const reduced=window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse=window.matchMedia&&window.matchMedia('(pointer: coarse)').matches;
  const canvases=new WeakMap();
  const mounted=new Set();

  function mount(hero){
    if(!hero||canvases.has(hero))return;
    const canvas=document.createElement('canvas');
    canvas.className='nx-signal-field';
    canvas.setAttribute('aria-hidden','true');
    canvas.width=1;canvas.height=1;
    const ctx=canvas.getContext('2d',{alpha:true});
    if(!ctx)return;

    const state={hero,canvas,ctx,points:[],raf:0,visible:true,last:0,width:0,height:0,io:null,ro:null,resizeFallback:null,cleanup:null};
    canvases.set(hero,state);
    mounted.add(state);
    hero.prepend(canvas);

    function stop(){
      if(state.raf)cancelAnimationFrame(state.raf);
      state.raf=0;
    }
    function cleanup(){
      stop();
      if(state.io)state.io.disconnect();
      if(state.ro)state.ro.disconnect();
      if(state.resizeFallback)window.removeEventListener('resize',state.resizeFallback);
      if(canvas.parentNode)canvas.remove();
      canvases.delete(hero);
      mounted.delete(state);
    }
    state.cleanup=cleanup;

    function draw(time,staticFrame){
      if(!hero.isConnected){cleanup();return;}
      const w=state.width,h=state.height;
      ctx.clearRect(0,0,w,h);
      const pts=state.points;
      if(!staticFrame&&!reduced&&!coarse){
        pts.forEach(p=>{
          p.x+=p.vx;p.y+=p.vy;
          if(p.x<0||p.x>w)p.vx*=-1;
          if(p.y<0||p.y>h)p.vy*=-1;
        });
      }
      for(let i=0;i<pts.length;i++){
        const a=pts[i];
        for(let j=i+1;j<pts.length;j++){
          const b=pts[j],dx=a.x-b.x,dy=a.y-b.y,d=Math.hypot(dx,dy);
          if(d<112){
            ctx.strokeStyle='rgba(128,190,255,'+((1-d/112)*.19)+')';
            ctx.lineWidth=.65;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(b.x,b.y);ctx.stroke();
          }
        }
        const pulse=reduced||coarse?1:.72+.28*Math.sin((time||0)*.0007+a.phase);
        ctx.beginPath();ctx.arc(a.x,a.y,a.r*pulse,0,Math.PI*2);
        ctx.fillStyle='rgba(133,244,220,.62)';ctx.fill();
      }
      if(!staticFrame&&!reduced&&!coarse&&state.visible){
        state.raf=requestAnimationFrame(t=>{
          if(t-state.last<32){state.raf=requestAnimationFrame(next=>draw(next,false));return;}
          state.last=t;draw(t,false);
        });
      }
    }
    function resize(){
      if(!hero.isConnected){cleanup();return;}
      const rect=hero.getBoundingClientRect();
      const dpr=Math.min(window.devicePixelRatio||1,1.5);
      state.width=Math.max(1,rect.width);state.height=Math.max(1,rect.height);
      canvas.width=Math.round(state.width*dpr);canvas.height=Math.round(state.height*dpr);
      canvas.style.width=state.width+'px';canvas.style.height=state.height+'px';
      ctx.setTransform(dpr,0,0,dpr,0,0);
      const count=Math.max(24,Math.min(64,Math.round(state.width/17)));
      state.points=Array.from({length:count},(_,i)=>({
        x:Math.random()*state.width,y:Math.random()*state.height,
        vx:(Math.random()-.5)*.18,vy:(Math.random()-.5)*.18,
        r:.6+Math.random()*1.25,phase:i*.37
      }));
      draw(0,true);
      if(!reduced&&!coarse&&state.visible&&!state.raf)state.raf=requestAnimationFrame(t=>draw(t,false));
    }

    if(window.IntersectionObserver){
      state.io=new IntersectionObserver(entries=>{
        state.visible=!!entries[0]?.isIntersecting;
        if(state.visible&&!reduced&&!coarse&&!state.raf)state.raf=requestAnimationFrame(t=>draw(t,false));
        else if(!state.visible)stop();
      },{threshold:.02});
      state.io.observe(hero);
    }
    if(window.ResizeObserver){state.ro=new ResizeObserver(resize);state.ro.observe(hero);}
    else{state.resizeFallback=resize;window.addEventListener('resize',resize,{passive:true});}
    resize();
  }

  function scan(){
    document.querySelectorAll('.hero5d').forEach(mount);
    mounted.forEach(state=>{if(!state.hero.isConnected)state.cleanup();});
  }
  if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',scan,{once:true});else scan();
  const observer=new MutationObserver(scan);
  observer.observe(document.documentElement,{childList:true,subtree:true});
})();

/* ORACLE nav dropdown — single Overview toggle for all pages. */
(function(){
  'use strict';
  var btn=document.getElementById('navDropBtn'),menu=document.getElementById('navMenu');
  if(!btn||!menu)return;
  function setOpen(open){
    if(open)menu.removeAttribute('hidden');else menu.setAttribute('hidden','');
    btn.setAttribute('aria-expanded',open?'true':'false');
  }
  window.toggleNavMenu=function(e){
    if(e)e.stopPropagation();
    setOpen(menu.hasAttribute('hidden'));
  };
  document.addEventListener('click',function(e){
    if(menu.hasAttribute('hidden'))return;
    if(menu.contains(e.target)||btn.contains(e.target))return;
    setOpen(false);
  });
  document.addEventListener('keydown',function(e){
    if(e.key==='Escape'&&!menu.hasAttribute('hidden')){setOpen(false);btn.focus();}
  });
  menu.addEventListener('click',function(e){
    if(e.target.closest('button[data-v],a'))setOpen(false);
  });
})();
