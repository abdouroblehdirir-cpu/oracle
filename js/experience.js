/* ============================================================
   ORACLE ÆTHER v2 — Singularity experience engine.
   Layer 1: nebula vortex + warp field (full clear).
   Layer 2: 4D tesseract, double-plane rotation (XW+YZ),
            projected 4D → 3D → 2D, with motion trails and
            vertex flares.
   Plus: boot sequence, cursor aura, card sheen, magnetic
   controls, hero letter cascade, scroll parallax.
   Purely decorative — never reads or alters forecast data.
   ============================================================ */
(function(){
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;

  /* ============================================================
     BOOT SEQUENCE — once per session, ~1s, skipped for reduced motion.
     ============================================================ */
  function boot(){
    if(reduce) return;
    try{ if(sessionStorage.getItem('o5d.booted')) return; sessionStorage.setItem('o5d.booted','1'); }catch(e){}
    var ov=document.createElement('div');
    ov.className='o5-boot';
    ov.setAttribute('aria-hidden','true');
    ov.innerHTML='<div class="o5-boot-ring"></div><div class="o5-boot-mark">O5</div>'
      +'<div class="o5-boot-line"><i></i></div><div class="o5-boot-label">CALIBRATING 5D ENGINE</div>';
    document.body.appendChild(ov);
    var done=false;
    function dismiss(){
      if(done) return; done=true;
      ov.classList.add('out');
      setTimeout(function(){ if(ov.parentNode) ov.remove(); },700);
    }
    setTimeout(dismiss,950);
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
     5D CANVAS ENGINE — two layers.
     ============================================================ */
  if(reduce) return;
  if(document.querySelector('.nx5d')) return;

  var far=document.createElement('canvas');   /* nebula + warp  */
  var near=document.createElement('canvas');  /* tesseract      */
  far.className='nx5d';
  near.className='nx5d nx5d-core';
  far.setAttribute('aria-hidden','true');
  near.setAttribute('aria-hidden','true');
  document.body.appendChild(far);
  document.body.appendChild(near);
  var fc=far.getContext('2d'), nc=near.getContext('2d');
  if(!fc||!nc) return;

  /* 4D hypercube geometry */
  var V=[];
  for(var i=0;i<16;i++) V.push([(i&1)?1:-1,(i&2)?1:-1,(i&4)?1:-1,(i&8)?1:-1]);
  var E=[];
  for(var a=0;a<16;a++) for(var b=a+1;b<16;b++){
    var diff=0,bit=0;
    for(var d=0;d<4;d++){ if(V[a][d]!==V[b][d]){diff++;bit=d;} }
    if(diff===1) E.push([a,b,bit]);
  }
  var EDGE_HUE={0:'94,242,255',1:'72,255,184',2:'139,123,255',3:'255,94,207'};

  var W=0,H=0,DPR=1,visible=true,raf=0,last=0;
  var angXW=0,angYZ=0,angXY=0;
  var px=0,py=0,tx=0,ty=0;

  var stars=[],STARS=110,streaks=[];
  function seed(){
    stars=[];
    for(var i=0;i<STARS;i++) stars.push({
      x:Math.random()*W,y:Math.random()*H,z:Math.random()*.9+.1,
      r:Math.random()*1.35+.3,s:Math.random()*.3+.07,
      c:Math.random()<.5?'94,242,255':(Math.random()<.5?'139,123,255':'255,255,255')});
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

  function rotate4(v,ax,ay){
    var x=v[0],y=v[1],z=v[2],w=v[3];
    var cx=Math.cos(ax),sx=Math.sin(ax);
    var x1=x*cx-w*sx,w1=x*sx+w*cx;
    var cy=Math.cos(ay),sy=Math.sin(ay);
    var y1=y*cy-z*sy,z1=y*sy+z*cy;
    return [x1,y1,z1,w1];
  }

  function drawFar(time){
    fc.clearRect(0,0,W,H);
    /* nebula haze */
    var g=fc.createRadialGradient(W*.8+px*40,H*.24+py*30,0,W*.8+px*40,H*.24+py*30,Math.min(W,H)*.55);
    g.addColorStop(0,'rgba(139,123,255,.05)');
    g.addColorStop(1,'rgba(139,123,255,0)');
    fc.fillStyle=g;fc.fillRect(0,0,W,H);
    g=fc.createRadialGradient(W*.1+px*30,H*.8+py*24,0,W*.1+px*30,H*.8+py*24,Math.min(W,H)*.5);
    g.addColorStop(0,'rgba(72,255,184,.04)');
    g.addColorStop(1,'rgba(72,255,184,0)');
    fc.fillStyle=g;fc.fillRect(0,0,W,H);
    /* starfield */
    for(var i=0;i<stars.length;i++){
      var s=stars[i];
      s.y+=s.s*s.z*2.4;
      if(s.y>H+4){s.y=-4;s.x=Math.random()*W;}
      var depth=.25+.75*s.z;
      fc.beginPath();
      fc.arc(s.x+px*16*s.z,s.y+py*10*s.z,s.r*depth,0,6.2832);
      fc.fillStyle='rgba('+s.c+','+(.14+.42*s.z).toFixed(3)+')';
      fc.fill();
    }
    /* warp streaks */
    if(Math.random()<.02 && streaks.length<7){
      streaks.push({x:Math.random()*W,y:-20,len:60+Math.random()*140,v:5+Math.random()*7,a:.25+Math.random()*.3,
        c:Math.random()<.5?'94,242,255':'139,123,255'});
    }
    for(var j=streaks.length-1;j>=0;j--){
      var st=streaks[j];
      st.y+=st.v;
      var grad=fc.createLinearGradient(st.x,st.y,st.x,st.y-st.len);
      grad.addColorStop(0,'rgba('+st.c+','+st.a+')');
      grad.addColorStop(1,'rgba('+st.c+',0)');
      fc.strokeStyle=grad;fc.lineWidth=1.4;
      fc.beginPath();fc.moveTo(st.x,st.y);fc.lineTo(st.x,st.y-st.len);fc.stroke();
      if(st.y-st.len>H) streaks.splice(j,1);
    }
  }

  function drawNear(){
    /* motion trails: fade previous frame toward transparency */
    nc.globalCompositeOperation='destination-out';
    nc.fillStyle='rgba(0,0,0,'+(0.42).toFixed(2)+')';
    nc.fillRect(0,0,W,H);
    nc.globalCompositeOperation='source-over';
    angXW+=.0038; angYZ+=.0023; angXY+=.0013;
    var scale=Math.min(W,H)*.115;
    var cx0=W*.84+px*26, cy0=H*.3+py*18;
    var proj=[],k;
    for(k=0;k<16;k++){
      var r=rotate4(V[k],angXW,angYZ);
      var d4=1/(2.6-r[3]*.9);
      var x3=r[0]*d4,y3=r[1]*d4,z3=r[2]*d4;
      var cxy=Math.cos(angXY),sxy=Math.sin(angXY);
      var x2=x3*cxy-y3*sxy,y2=x3*sxy+y3*cxy;
      var d3=1/(1+z3*.35);
      proj[k]={x:cx0+x2*scale*d3,y:cy0+y2*scale*d3,w:r[3]};
    }
    nc.lineCap='round';
    for(k=0;k<E.length;k++){
      var e=E[k],p1=proj[e[0]],p2=proj[e[1]];
      var depth=(p1.w+p2.w)/2;
      var alpha=.12+.34*(depth+1)/2;
      var hue=EDGE_HUE[e[2]]||'94,242,255';
      nc.strokeStyle='rgba('+hue+','+alpha.toFixed(3)+')';
      nc.lineWidth=depth>0?1.6:1;
      nc.beginPath();nc.moveTo(p1.x,p1.y);nc.lineTo(p2.x,p2.y);nc.stroke();
    }
    for(k=0;k<16;k++){
      var p=proj[k];
      var va=.22+.55*(p.w+1)/2;
      if(p.w>.55){
        var gl=nc.createRadialGradient(p.x,p.y,0,p.x,p.y,9);
        gl.addColorStop(0,'rgba(220,250,255,'+(va*.5).toFixed(3)+')');
        gl.addColorStop(1,'rgba(220,250,255,0)');
        nc.fillStyle=gl;
        nc.beginPath();nc.arc(p.x,p.y,9,0,6.2832);nc.fill();
      }
      nc.beginPath();nc.arc(p.x,p.y,p.w>0?2.3:1.4,0,6.2832);
      nc.fillStyle='rgba(230,250,255,'+va.toFixed(3)+')';
      nc.fill();
    }
  }

  function loop(t){
    if(t-last<22){ raf=requestAnimationFrame(loop); return; }
    last=t;
    if(!visible) { raf=0; return; }
    px+=(tx-px)*.04; py+=(ty-py)*.04;
    drawFar(t);
    drawNear();
    raf=requestAnimationFrame(loop);
  }
  function start(){ if(!raf) raf=requestAnimationFrame(loop); }
  function stop(){ if(raf){ cancelAnimationFrame(raf); raf=0; } }

  window.addEventListener('resize',resize,{passive:true});
  document.addEventListener('visibilitychange',function(){ document.hidden?stop():start(); });
  if(window.IntersectionObserver){
    new IntersectionObserver(function(es){
      visible=!!es[0]&&es[0].isIntersecting;
      visible?start():stop();
    },{threshold:0}).observe(document.documentElement);
  }
  if(!coarse){
    window.addEventListener('pointermove',function(e){
      if(e.pointerType!=='mouse') return;
      tx=e.clientX/Math.max(1,window.innerWidth)-.5;
      ty=e.clientY/Math.max(1,window.innerHeight)-.5;
    },{passive:true});
  }
  resize();
  start();
})();
