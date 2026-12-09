/* ============================================================
   ORACLE ÆTHER — 5D experience engine.
   Renders a rotating 4D hypercube (tesseract) with an independent
   double-plane rotation (XW + YZ), projected 4D → 3D → 2D, plus a
   warp particle field and pointer parallax. Purely decorative:
   it never reads or alters forecast data.
   ============================================================ */
(function(){
  'use strict';
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  if(reduce) return;

  var existing = document.querySelector('.nx5d');
  if(existing) return;

  var canvas = document.createElement('canvas');
  canvas.className = 'nx5d';
  canvas.setAttribute('aria-hidden','true');
  document.body.appendChild(canvas);
  var ctx = canvas.getContext('2d');
  if(!ctx) return;

  /* ---- 4D hypercube geometry: 16 vertices, 32 edges ---- */
  var V = [];
  for(var i=0;i<16;i++){
    V.push([(i&1)?1:-1, (i&2)?1:-1, (i&4)?1:-1, (i&8)?1:-1]);
  }
  var E = [];
  for(var a=0;a<16;a++){
    for(var b=a+1;b<16;b++){
      var diff=0,bit=0;
      for(var d=0;d<4;d++){ if(V[a][d]!==V[b][d]){diff++;bit=d;} }
      if(diff===1) E.push([a,b,bit]);
    }
  }
  var EDGE_HUE = {0:'94,242,255',1:'72,255,184',2:'139,123,255',3:'255,94,207'};

  var W=0,H=0,DPR=1, visible=true, raf=0, last=0;
  var angXW=0, angYZ=0, angXY=0;
  var px=0, py=0, tx=0, ty=0;

  /* ---- warp particles ---- */
  var stars=[], STAR_N=90;
  function seedStars(){
    stars=[];
    for(var i=0;i<STAR_N;i++){
      stars.push({x:Math.random()*W, y:Math.random()*H, z:Math.random()*.9+.1,
        r:Math.random()*1.3+.3, s:Math.random()*.28+.06,
        c:Math.random()<.5?'94,242,255':(Math.random()<.5?'139,123,255':'255,255,255')});
    }
  }

  function resize(){
    DPR=Math.min(window.devicePixelRatio||1,1.75);
    W=window.innerWidth; H=window.innerHeight;
    canvas.width=Math.round(W*DPR); canvas.height=Math.round(H*DPR);
    canvas.style.width=W+'px'; canvas.style.height=H+'px';
    ctx.setTransform(DPR,0,0,DPR,0,0);
    seedStars();
  }

  function rotate4(v,ax,ay){
    var x=v[0],y=v[1],z=v[2],w=v[3];
    /* XW plane */
    var cx=Math.cos(ax),sx=Math.sin(ax);
    var x1=x*cx - w*sx, w1=x*sx + w*cx;
    /* YZ plane */
    var cy=Math.cos(ay),sy=Math.sin(ay);
    var y1=y*cy - z*sy, z1=y*sy + z*cy;
    return [x1,y1,z1,w1];
  }

  function draw(time){
    if(!visible){ raf=0; return; }
    if(!document.body || !canvas.isConnected){ stop(); return; }
    ctx.clearRect(0,0,W,H);

    /* ---- warp field ---- */
    for(var i=0;i<stars.length;i++){
      var s=stars[i];
      s.y+=s.s*s.z*2.2;
      if(s.y>H+4){ s.y=-4; s.x=Math.random()*W; }
      var depth=.25+.75*s.z;
      var ox=px*14*s.z, oy=py*9*s.z;
      ctx.beginPath();
      ctx.arc(s.x+ox, s.y+oy, s.r*depth, 0, 6.2832);
      ctx.fillStyle='rgba('+s.c+','+(.14+.4*s.z)+')';
      ctx.fill();
    }

    /* ---- tesseract ---- */
    angXW += .0035; angYZ += .0021; angXY += .0012;
    var scale = Math.min(W,H)*.11;
    var cx0 = W*.82, cy0 = H*.30;
    var proj=[], k;
    for(k=0;k<16;k++){
      var r=rotate4(V[k],angXW,angYZ);
      var d4=1/(2.6 - r[3]*.9);                    /* 4D → 3D perspective */
      var x3=r[0]*d4, y3=r[1]*d4, z3=r[2]*d4;
      var cxy=Math.cos(angXY), sxy=Math.sin(angXY);
      var x2=x3*cxy - y3*sxy, y2=x3*sxy + y3*cxy;  /* slow 3D roll */
      var d3=1/(1+ z3*.35);                        /* 3D → 2D perspective */
      proj[k]={x:cx0+px*26 + x2*scale*d3, y:cy0+py*16 + y2*scale*d3, w:r[3]};
    }
    ctx.lineCap='round';
    for(k=0;k<E.length;k++){
      var e=E[k], p1=proj[e[0]], p2=proj[e[1]];
      var depth=(p1.w+p2.w)/2;                     /* -1 far … +1 near */
      var alpha=.10+.30*(depth+1)/2;
      var hue=EDGE_HUE[e[2]]||'94,242,255';
      ctx.strokeStyle='rgba('+hue+','+alpha.toFixed(3)+')';
      ctx.lineWidth=depth>0?1.5:1;
      ctx.beginPath(); ctx.moveTo(p1.x,p1.y); ctx.lineTo(p2.x,p2.y); ctx.stroke();
    }
    /* vertices */
    for(k=0;k<16;k++){
      var p=proj[k];
      var va=.2+.5*(p.w+1)/2;
      ctx.beginPath(); ctx.arc(p.x,p.y,p.w>0?2.2:1.4,0,6.2832);
      ctx.fillStyle='rgba(220,250,255,'+va.toFixed(3)+')';
      ctx.fill();
    }

  }
  /* throttled loop */
  function loop(t){
    if(t-last<24){ raf=requestAnimationFrame(loop); return; }
    last=t; draw(t);
  }

  function start(){
    if(!raf) raf=requestAnimationFrame(loop);
  }
  function stop(){
    if(raf){ cancelAnimationFrame(raf); raf=0; }
  }

  window.addEventListener('resize',resize,{passive:true});
  document.addEventListener('visibilitychange',function(){
    if(document.hidden) stop(); else start();
  });
  if(window.IntersectionObserver){
    new IntersectionObserver(function(es){
      visible=!!es[0] && es[0].isIntersecting;
      if(visible) start(); else stop();
    },{threshold:0}).observe(document.documentElement);
  }
  window.addEventListener('pointermove',function(e){
    if(e.pointerType!=='mouse') return;
    tx=(e.clientX/Math.max(1,window.innerWidth)-.5);
    ty=(e.clientY/Math.max(1,window.innerHeight)-.5);
  },{passive:true});
  (function drift(){
    px+=(tx-px)*.03; py+=(ty-py)*.03;
    requestAnimationFrame(drift);
  })();

  resize();
  start();

  /* ============================================================
     Gentle 3D tilt on interactive cards (pointer-fine devices only).
     ============================================================ */
  var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  if(coarse) return;
  var tiltEl=null;
  document.addEventListener('pointermove',function(e){
    if(e.pointerType!=='mouse') return;
    var el=e.target && e.target.closest ? e.target.closest('.mcard,.spotlight') : null;
    if(tiltEl && tiltEl!==el){ tiltEl.style.removeProperty('--tx'); tiltEl.style.removeProperty('--ty'); tiltEl=null; }
    tiltEl=el;
    if(!el) return;
    var r=el.getBoundingClientRect();
    var rx=((e.clientY-r.top)/Math.max(1,r.height)-.5)*-3.2;
    var ry=((e.clientX-r.left)/Math.max(1,r.width)-.5)*3.6;
    el.style.transform='perspective(900px) rotateX('+rx.toFixed(2)+'deg) rotateY('+ry.toFixed(2)+'deg) translateY(-2px)';
  },{passive:true});
  document.addEventListener('pointerout',function(e){
    if(tiltEl && (!e.relatedTarget || !tiltEl.contains(e.relatedTarget))){
      tiltEl.style.removeProperty('--tx'); tiltEl.style.removeProperty('--ty');
      tiltEl.style.removeProperty('transform'); tiltEl=null;
    }
  },{passive:true});
})();
