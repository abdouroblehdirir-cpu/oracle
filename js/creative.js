/* ORACLE 5D Creative Navigation — local command palette, no third-party dependency. */
(function(){
  'use strict';
  if(document.getElementById('o5-command-palette')) return;
  const items = [
    {label:'Overview',group:'WORKSPACE',detail:'Dashboard and daily intelligence',action:()=>window.go&&go('dashboard')},
    {label:'Fixtures',group:'WORKSPACE',detail:'Search matches, dates and predictions',action:()=>window.go&&go('picks')},
    {label:'Performance',group:'WORKSPACE',detail:'Calibration, ROI and forecast audits',action:()=>window.go&&go('performance')},
    {label:'Intelligence',group:'WORKSPACE',detail:'Models, statistics, matrix and news',action:()=>window.go&&go('intel')},
    {label:'Research hub',group:'WORKSPACE',detail:'Evidence tools and research resources',action:()=>window.go&&go('research')},
    {label:'Platform guide',group:'RESEARCH',detail:'How to navigate ORACLE',href:'guide/'},
    {label:'Methodology',group:'RESEARCH',detail:'Models, probabilities and evidence standards',href:'methodology/'},
    {label:'Execution audit',group:'RESEARCH',detail:'Market integrity and quote provenance',href:'execution/'},
    {label:'Forecast verification',group:'RESEARCH',detail:'Archived records and fingerprints',href:'verify/'},
    {label:'Accountability',group:'RESEARCH',detail:'Forecasts versus settled outcomes',href:'compare/'},
    {label:'Historical lab',group:'RESEARCH',detail:'Longitudinal performance research',href:'history/'}
  ];
  let active=0, visible=[], previousFocus=null;
  const root=document.createElement('div');
  root.id='o5-command-palette';
  root.className='o5-cmd-backdrop';
  root.hidden=true;
  root.innerHTML='<section class="o5-cmd" role="dialog" aria-modal="true" aria-labelledby="o5-cmd-title">'
    +'<div class="o5-cmd-head"><div><span class="o5-cmd-kicker">ORACLE 5D · QUICK NAVIGATION</span><h2 id="o5-cmd-title">Command centre</h2></div><button class="o5-cmd-close" type="button" aria-label="Close command centre">ESC</button></div>'
    +'<label class="o5-cmd-search"><span aria-hidden="true">⌕</span><input id="o5-cmd-input" type="search" autocomplete="off" spellcheck="false" placeholder="Search pages, tools and research…"><kbd> / </kbd></label>'
    +'<div class="o5-cmd-results" id="o5-cmd-results" role="listbox" aria-label="Navigation results"></div>'
    +'<div class="o5-cmd-foot"><span><kbd>↑</kbd><kbd>↓</kbd> Navigate</span><span><kbd>↵</kbd> Open</span><span><kbd>esc</kbd> Close</span></div>'
    +'</section>';
  document.body.appendChild(root);
  const input=root.querySelector('#o5-cmd-input'), results=root.querySelector('#o5-cmd-results');
  function render(){
    const q=input.value.trim().toLowerCase();
    visible=items.filter(x=>(x.label+' '+x.group+' '+x.detail).toLowerCase().includes(q));
    active=Math.max(0,Math.min(active,visible.length-1));
    if(!visible.length){results.innerHTML='<div class="o5-cmd-empty">No matching destination. Try “fixtures”, “audit” or “methodology”.</div>';return;}
    let last='';
    results.innerHTML=visible.map((x,i)=>{
      const group=x.group!==last?'<div class="o5-cmd-group">'+(last=x.group)+'</div>':'';
      return group+'<button class="o5-cmd-item'+(i===active?' is-active':'')+'" type="button" role="option" aria-selected="'+(i===active)+'" data-index="'+i+'"><span class="o5-cmd-item-icon">'+(x.href?'↗':'⌘')+'</span><span class="o5-cmd-item-copy"><b>'+x.label+'</b><small>'+x.detail+'</small></span><span class="o5-cmd-enter">↵</span></button>';
    }).join('');
  }
  function open(){
    if(!root.hidden)return;
    previousFocus=document.activeElement;
    root.hidden=false;document.body.classList.add('o5-cmd-open');
    input.value='';active=0;render();
    requestAnimationFrame(()=>input.focus());
  }
  function close(){
    if(root.hidden)return;
    root.hidden=true;document.body.classList.remove('o5-cmd-open');
    if(previousFocus&&typeof previousFocus.focus==='function')previousFocus.focus();
  }
  function choose(index){
    const item=visible[index];if(!item)return;
    close();
    if(item.href)location.href=item.href;else if(item.action)item.action();
  }
  root.querySelector('.o5-cmd-close').addEventListener('click',close);
  root.addEventListener('click',e=>{if(e.target===root)close();});
  input.addEventListener('input',()=>{active=0;render();});
  results.addEventListener('click',e=>{const b=e.target.closest('[data-index]');if(b)choose(Number(b.dataset.index));});
  root.addEventListener('keydown',e=>{
    if(e.key==='Escape'){e.preventDefault();close();}
    else if(e.key==='ArrowDown'&&visible.length){e.preventDefault();active=(active+1)%visible.length;render();const b=results.querySelector('[data-index="'+active+'"]');if(b)b.scrollIntoView({block:'nearest'});}
    else if(e.key==='ArrowUp'&&visible.length){e.preventDefault();active=(active-1+visible.length)%visible.length;render();const b=results.querySelector('[data-index="'+active+'"]');if(b)b.scrollIntoView({block:'nearest'});}
    else if(e.key==='Enter'){e.preventDefault();choose(active);}
    else if(e.key==='Tab'){e.preventDefault();input.focus();}
  });
  document.addEventListener('keydown',e=>{
    const tag=(e.target&&e.target.tagName||'').toLowerCase();
    const editing=tag==='input'||tag==='textarea'||tag==='select'||(e.target&&e.target.isContentEditable);
    if(e.key==='Escape'&&!root.hidden){close();return;}
    if(!editing&&!e.altKey&&(e.key==='/'||((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==='k'))){
      e.preventDefault();open();
    }
  });
  window.ORACLECommandPalette={open,close};
  const trigger=document.createElement('button');
  trigger.type='button';trigger.className='o5-cmd-trigger';trigger.innerHTML='<span aria-hidden="true">⌕</span><span>Quick jump</span><kbd>/</kbd>';
  trigger.setAttribute('aria-label','Open quick navigation');
  trigger.addEventListener('click',open);
  const nav=document.getElementById('nav');
  if(nav&&nav.parentNode)nav.parentNode.insertBefore(trigger,nav.nextSibling);
})();
