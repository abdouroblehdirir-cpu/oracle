/* ============================================================
   ORACLE Ω — HYPERFIELD experience engine.
   Layer 1: hyperspace warp starfield, scroll-reactive.
   Layer 2: true 5D penteract — 32 vertices / 80 edges, triple
            plane rotation (X·U, Y·V, Z·U), projected
            5D → 4D → 3D → 2D with depth-shaded edges.
   Plus: boot calibration sequence, cursor aura, card sheen,
   magnetic controls, hero letter cascade, orb parallax.
   Purely decorative — never reads or alters forecast data.
   ============================================================ */
(function(){
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

  /* ============================================================
     BOOT SEQUENCE — once per session, ~1.1s, skipped for reduced motion.
     ============================================================ */
  function boot(){
    if(reduce) return;
    try{ if(sessionStorage.getItem('oq.booted')) return; sessionStorage.setItem('oq.booted','1'); }catch(e){}
    var ov=document.createElement('div');
    ov.className='o5-boot';
    ov.setAttribute('aria-hidden','true');
    ov.innerHTML='<div class="o5-boot-ring"></div><div class="o5-boot-mark">Ω</div>'
      +'<div class="o5-boot-line"><i></i></div><div class="o5-boot-label">CALIBRATING 5D HYPERFIELD</div>';
    document.body.appendChild(ov);
    var dims=['D1 SPATIAL','D2 BIO-LOAD','D3 LIQUIDITY','D4 TEMPORAL','D5 ENTROPY'];
    var lbl=ov.querySelector('.o5-boot-label');
    var di=0;
    var tick=setInterval(function(){
      di++;
      if(lbl && di<dims.length) lbl.textContent='CALIBRATING '+dims[di];
    },190);
    var done=false;
    function dismiss(){
      if(done) return; done=true;
      clearInterval(tick);
      ov.classList.add('out');
      setTimeout(function(){ if(ov.parentNode) ov.remove(); },700);
    }
    setTimeout(dismiss,1150);
    window.addEventListener('load',dismiss);
  }
  if(document.body) boot(); else document.addEventListener('DOMContentLoaded',boot,{once:true});

  /* ============================================================
     CURSOR AURA — glowing orb that trails the pointer (fine pointers).
     ============================================================ */
  var aura=null, ax=-100, ay=-100, atx=-100, aty=-100;
  if(!reduce && !coarse){
    aura=document.createElement('div');
    aura.className='o5-aura';
    aura.setAttribute('aria-hidden','true');
    document.body.appendChild(aura);
    window.addEventListener('pointermove',function(e){
      if(e.pointerType!=='mouse') return;
      atx=e.clientX; aty=e.clientY;
    },{passive:true});
    (function auraLoop(){
      ax+=(atx-ax)*.14; ay+=(aty-ay)*.14;
      if(aura){ aura.style.transform='translate('+ax.toFixed(1)+'px,'+ay.toFixed(1)+'px)'; }
      requestAnimationFrame(auraLoop);
    })();
    document.addEventListener('pointerdown',function(){ aura&&aura.classList.add('press'); },{passive:true});
    document.addEventListener('pointerup',function(){ aura&&aura.classList.remove('press'); },{passive:true});
  }

  /* ============================================================
     CARD SHEEN — cursor-tracked highlight on glass surfaces.
     ============================================================ */
  if(!coarse){
    var sheenEl=null;
    document.addEventListener('pointermove',function(e){
      if(e.pointerType!=='mouse') return;
      var el=e.target && e.target.closest ? e.target.closest('.mcard,.stat,.spotlight,.research-card,.hw-card') : null;
      if(el!==sheenEl && sheenEl){ sheenEl.style.removeProperty('--mx'); sheenEl.style.removeProperty('--my'); }
      sheenEl=el;
      if(!el) return;
      var r=el.getBoundingClientRect();
      el.style.setProperty('--mx',(((e.clientX-r.left)/Math.max(1,r.width))*100).toFixed(1)+'%');
      el.style.setProperty('--my',(((e.clientY-r.top)/Math.max(1,r.height))*100).toFixed(1)+'%');
    },{passive:true});
  }

  /* ============================================================
     MAGNETIC CONTROLS — subtle pull toward the cursor.
     ============================================================ */
  if(!reduce && !coarse){
    var magEl=null;
    document.addEventListener('pointermove',function(e){
      if(e.pointerType!=='mouse') return;
      var el=e.target && e.target.closest ? e.target.closest('.btn,.addbtn,.lang-btn,.o5-cmd-trigger') : null;
      if(magEl && magEl!==el){ magEl.style.removeProperty('--mgx'); magEl.style.removeProperty('--mgy'); }
      magEl=el;
      if(!el) return;
      var r=el.getBoundingClientRect();
      el.style.setProperty('--mgx',(((e.clientX-r.left)/Math.max(1,r.width)-.5)*4).toFixed(2)+'px');
      el.style.setProperty('--mgy',(((e.clientY-r.top)/Math.max(1,r.height)-.5)*3).toFixed(2)+'px');
    },{passive:true});
  }

  /* ============================================================
     HERO LETTER CASCADE — reveal hero title letter by letter.
     ============================================================ */
  function cascade(el){
    if(!el || el.dataset.cascaded) return;
    el.dataset.cascaded='1';
    var text=el.textContent;
    el.setAttribute('aria-label',text.replace(/\s+/g,' ').trim());
    el.textContent='';
    for(var i=0;i<text.length;i++){
      var ch=text[i];
      var s=document.createElement('span');
      s.className='o5-ch';
      if(ch===' '){ s.innerHTML='&nbsp;'; s.className='o5-ch sp'; }
      else s.textContent=ch;
      s.style.animationDelay=(i*14)+'ms';
      el.appendChild(s);
    }
  }
  function scanCascade(){
    document.querySelectorAll('.hero-title:not([data-cascaded])').forEach(cascade);
  }
  if(!reduce){
    if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',scanCascade,{once:true});
    else scanCascade();
    new MutationObserver(scanCascade).observe(document.documentElement,{childList:true,subtree:true});
  }

  /* ============================================================
     SCROLL PARALLAX — nebula orbs drift at different rates.
     ============================================================ */
  if(!reduce){
    var orbs=[];
    var collect=function(){ orbs=[].slice.call(document.querySelectorAll('.orb')); };
    if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',collect,{once:true}); else collect();
    var lastY=-1;
    window.addEventListener('scroll',function(){
      var y=window.scrollY;
      if(y===lastY) return; lastY=y;
      for(var i=0;i<orbs.length;i++){
        var d=(i+1)*.045;
        orbs[i].style.marginTop=(y*d*-1).toFixed(1)+'px';
      }
    },{passive:true});
  }

  /* ============================================================
     HYPERFIELD CANVAS ENGINE — two layers.
     ============================================================ */
  if(reduce) return;
  if(document.querySelector('.nx5d')) return;

  var far=document.createElement('canvas');   /* nebula + warp   */
  var near=document.createElement('canvas');  /* 5D penteract    */
  far.className='nx5d nx-warp';
  near.className='nx5d nx5d-core';
  far.setAttribute('aria-hidden','true');
  near.setAttribute('aria-hidden','true');
  document.body.appendChild(far);
  document.body.appendChild(near);
  var fc=far.getContext('2d'), nc=near.getContext('2d');
  if(!fc||!nc) return;

  var W=0,H=0,DPR=1,raf=0,last=0;
  var px=0,py=0,tx=0,ty=0;
  var warp=0;               /* 0..1 extra thrust from scrolling */
  var visible=true;

  /* ---------- 5D penteract geometry: 32 vertices, 80 edges ---------- */
  var V=[];
  for(var vi=0;vi<32;vi++){
    V.push([(vi&1)?1:-1,(vi&2)?1:-1,(vi&4)?1:-1,(vi&8)?1:-1,(vi&16)?1:-1]);
  }
  var E=[];
  for(var a=0;a<32;a++){
    for(var b=a+1;b<32;b++){
      var diff=-1,dc=0;
      for(var d=0;d<5;d++){
        if(V[a][d]!==V[b][d]){ dc++; diff=d; }
      }
      if(dc===1) E.push([a,b,diff]);
    }
  }
  var AXIIS=5;
  var AXIS_HUE=['255,200,97','79,255,196','157,139,255','255,110,169','255,217,138'];

  function rot2(v,i,j,ang){
    var c=Math.cos(ang),s=Math.sin(ang);
    var a=v[i],b=v[j];
    v[i]=a*c-b*s; v[j]=a*s+b*c;
  }

  /* rotate in planes (0,4)=X·U, (1,3)=Y·V, (2,4)=Z·U, (0,3)=X·V */
  function rotate5(p,t){
    var v=[p[0],p[1],p[2],p[3],p[4]];
    rot2(v,0,4,t*.31);
    rot2(v,1,3,t*.23);
    rot2(v,2,4,t*.17);
    rot2(v,0,3,t*.11);
    return v;
  }

  /* project 5D→4D→3D→2D with perspective at each hop */
  function project(v,cx,cy,scale){
    var w=1/(1.9-v[4]*.55);
    var x4=v[0]*w, y4=v[1]*w, z4=v[2]*w, u4=v[3]*w;
    var u=1/(1.9-u4*.55);
    var x3=x4*u, y3=y4*u, z3=z4*u;
    var z=1/(2.6-z3*.7);
    return {
      x:cx+x3*z*scale+px*26,
      y:cy+y3*z*scale+py*18,
      d:z
    };
  }

  /* ---------- starfield ---------- */
  var stars=[];
  function seed(){
    stars=[];
    var n=Math.min(150,Math.max(70,Math.round(W*H/16000)));
    for(var i=0;i<n;i++) stars.push({
      x:(Math.random()*2-1),
      y:(Math.random()*2-1),
      z:Math.random()*.92+.08,
      c:Math.random()<.4?'255,200,97':(Math.random()<.5?'157,139,255':'255,244,225')
    });
  }
  function resize(){
    DPR=Math.min(window.devicePixelRatio||1,1.75);
    W=window.innerWidth;H=window.innerHeight;
    [far,near].forEach(function(c){
      c.width=Math.round(W*DPR);c.height=Math.round(H*DPR);
      c.style.width=W+'px';c.style.height=H+'px';
    });
    fc.setTransform(DPR,0,0,DPR,0,0);
    nc.setTransform(DPR,0,0,DPR,0,0);
    seed();
  }

  function drawFar(){
    fc.clearRect(0,0,W,H);
    var g=fc.createRadialGradient(W*.84+px*40,H*.2+py*30,0,W*.84+px*40,H*.2+py*30,Math.min(W,H)*.55);
    g.addColorStop(0,'rgba(255,178,70,.05)');
    g.addColorStop(1,'rgba(255,178,70,0)');
    fc.fillStyle=g;fc.fillRect(0,0,W,H);
    g=fc.createRadialGradient(W*.08+px*30,H*.82+py*24,0,W*.08+px*30,H*.82+py*24,Math.min(W,H)*.5);
    g.addColorStop(0,'rgba(157,139,255,.05)');
    g.addColorStop(1,'rgba(157,139,255,0)');
    fc.fillStyle=g;fc.fillRect(0,0,W,H);
    /* hyperspace warp starfield */
    var cx=W*.5, cy=H*.42;
    var base=.05+warp*.55;
    for(var i=0;i<stars.length;i++){
      var s=stars[i];
      s.z-=base*s.z*.05;
      if(s.z<=.04){ s.x=Math.random()*2-1; s.y=Math.random()*2-1; s.z=1; }
      var f=380*s.z;
      var sx=cx+s.x*f+px*14*s.z;
      var sy=cy+s.y*f+py*10*s.z;
      if(sx<-40||sx>W+40||sy<-40||sy>H+40){ s.x=Math.random()*2-1; s.y=Math.random()*2-1; s.z=1; continue; }
      var f2=380*Math.max(.04,s.z-(warp*.05+.012));
      var tx2=cx+s.x*f2, ty2=cy+s.y*f2;
      var alpha=.18+.7*s.z;
      fc.strokeStyle='rgba('+s.c+','+alpha.toFixed(3)+')';
      fc.lineWidth=Math.max(.5,1.6*s.z);
      fc.beginPath();
      fc.moveTo(tx2,ty2);
      fc.lineTo(sx,sy);
      fc.stroke();
    }
    warp*=.92;
  }

  function drawNear(time){
    nc.clearRect(0,0,W,H);
    var cx=W*.78, cy=H*.34;
    if(W<900){ cx=W*.5; cy=H*.26; }
    var scale=Math.min(W,H)*.155;
    var t=time*.001;
    var pts=[];
    for(var i=0;i<V.length;i++) pts[i]=project(rotate5(V[i],t),cx,cy,scale);
    for(var e=0;e<E.length;e++){
      var ed=E[e];
      var p1=pts[ed[0]], p2=pts[ed[1]];
      var depth=(p1.d+p2.d)/2;
      var alpha=Math.min(.5,Math.max(.05,(depth-.16)*.75));
      nc.strokeStyle='rgba('+AXIS_HUE[ed[2]%AXIIS]+','+alpha.toFixed(3)+')';
      nc.lineWidth=Math.max(.4,1.5*(depth-.1));
      nc.beginPath();
      nc.moveTo(p1.x,p1.y);
      nc.lineTo(p2.x,p2.y);
      nc.stroke();
    }
    for(var v2=0;v2<pts.length;v2++){
      var p=pts[v2];
      var r=Math.max(.8,2.4*(p.d-.14));
      nc.fillStyle='rgba(255,217,138,'+Math.min(.8,Math.max(.1,(p.d-.15)*1.5)).toFixed(3)+')';
      nc.beginPath();
      nc.arc(p.x,p.y,r,0,6.2832);
      nc.fill();
    }
  }

  function loop(time){
    raf=requestAnimationFrame(loop);
    if(!visible) return;
    if(time-last<33) return;
    last=time;
    drawFar();
    drawNear(time);
  }

  document.addEventListener('visibilitychange',function(){
    visible=!document.hidden;
    if(visible){ last=0; }
  });
  window.addEventListener('pointermove',function(e){
    if(e.pointerType!=='mouse') return;
    tx=(e.clientX/W-.5)*2;
    ty=(e.clientY/H-.5)*2;
  },{passive:true});
  var ly=window.scrollY;
  window.addEventListener('scroll',function(){
    var dy=Math.abs(window.scrollY-ly); ly=window.scrollY;
    warp=Math.min(1,warp+dy/900);
  },{passive:true});
  window.addEventListener('resize',resize);
  resize();
  (function smooth(){
    px+=(tx-px)*.06; py+=(ty-py)*.06;
    requestAnimationFrame(smooth);
  })();
  raf=requestAnimationFrame(loop);
})();
