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

  if(!document.querySelector('.o5-cmd-trigger')){
    const trigger=document.createElement('button');
    trigger.type='button';
    trigger.className='o5-cmd-trigger';
    trigger.innerHTML='<span aria-hidden="true">⌕</span><span>Quick jump</span><kbd>/</kbd>';
    trigger.setAttribute('aria-label','Open ORACLE quick navigation');
    trigger.setAttribute('aria-haspopup','dialog');
    trigger.addEventListener('click',()=>window.openCmdk());
    const nav=document.getElementById('nav');
    if(nav&&nav.parentNode)nav.parentNode.insertBefore(trigger,nav.nextSibling);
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
