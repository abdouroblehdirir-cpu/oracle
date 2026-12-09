/* ============================================================
   ORACLE 5D - PENTERACT experience engine (build 210).
   Layer 1: hyperspace warp starfield + quantum dust, scroll-reactive.
   Layer 2: true 5D penteract - 32 vertices / 80 edges, triple
            plane rotation, projected 5D -> 4D -> 3D -> 2D with
            depth-shaded edges and travelling energy pulses.
   Plus: boot calibration, cursor aura, card sheen, magnetic
   controls, hero letter cascade, scroll reveal, EAT clocks.
   Purely decorative - never reads or alters forecast data.
   ============================================================ */
(function(){
'use strict';
var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
var coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
var RM = 'rgba(62,242,197,', RV = 'rgba(143,123,255,', RG = 'rgba(45,255,174,';

/* ============ PENTERACT MATH ============ */
function penteractEdges(){
  var V = [];
  for(var i=0;i<32;i++) V.push([i&1?1:-1, i&2?1:-1, i&4?1:-1, i&8?1:-1, i&16?1:-1]);
  var E = [];
  for(var a=0;a<32;a++) for(var b=a+1;b<32;b++){
    var d=0;
    for(var k=0;k<5;k++) if(V[a][k]!==V[b][k]) d++;
    if(d===1) E.push([a,b]);
  }
  return {V:V,E:E};
}
function rotate5(p, ax, ay, az, t){
  var x=p[0],y=p[1],z=p[2],u=p[3],v=p[4];
  var c,s,q;
  c=Math.cos(t*0.31+ax); s=Math.sin(t*0.31+ax); q=y; y=c*q-s*z; z=s*q+c*z;
  c=Math.cos(t*0.23+ay); s=Math.sin(t*0.23+ay); q=x; x=c*q-s*u; u=s*q+c*u;
  c=Math.cos(t*0.17+az); s=Math.sin(t*0.17+az); q=z; z=c*q-s*v; v=s*q+c*z;
  return [x,y,z,u,v];
}
function project5(p, w, h, t){
  var d4 = 3.2/(3.2-p[3]*0.55);
  var x4=p[0]*d4, y4=p[1]*d4, z4=p[2]*d4;
  var d3 = 3.4/(3.4-z4*0.5);
  var x3=x4*d3, y3=y4*d3, z3=z4*d3;
  var d2 = 3.6/(3.6-z3*0.4);
  var sc = Math.min(w,h)*0.24;
  return {x:w/2+x3*d2*sc, y:h/2+y3*d2*sc, depth:d2*d3*d4};
}

/* ============ MAIN HYPERFIELD CANVAS ============ */
function hyperfield(){
  var cv = document.createElement('canvas');
  cv.className = 'nx5d nx-warp';
  cv.setAttribute('aria-hidden','true');
  document.body.appendChild(cv);
  var ctx = cv.getContext('2d');
  var W, H, dpr;
  var penta = penteractEdges();
  var stars = [], dust = [];
  var scrollY = 0, px = 0.5, py = 0.5, tpx = 0.5, tpy = 0.5;

  function resize(){
    dpr = Math.min(window.devicePixelRatio||1, 1.6);
    W = cv.width = Math.floor(innerWidth*dpr);
    H = cv.height = Math.floor(innerHeight*dpr);
    cv.style.width = innerWidth+'px';
    cv.style.height = innerHeight+'px';
    stars = [];
    var n = coarse ? 90 : 170;
    for(var i=0;i<n;i++) stars.push({x:Math.random(),y:Math.random(),z:Math.random()*0.9+0.1,hue:Math.random()});
    dust = [];
    var m = coarse ? 26 : 48;
    for(var j=0;j<m;j++) dust.push({x:Math.random(),y:Math.random(),r:Math.random()*1.6+0.5,s:Math.random()*0.0006+0.0002,hue:Math.random()});
  }
  resize();
  window.addEventListener('resize', resize, {passive:true});
  window.addEventListener('scroll', function(){ scrollY = window.scrollY; }, {passive:true});
  if(!coarse) window.addEventListener('pointermove', function(e){
    tpx = e.clientX/innerWidth; tpy = e.clientY/innerHeight;
  }, {passive:true});

  function draw(t){
    requestAnimationFrame(draw);
    px += (tpx-px)*0.04; py += (tpy-py)*0.04;
    ctx.clearRect(0,0,W,H);

    /* warp starfield */
    var i, s, z;
    for(i=0;i<stars.length;i++){
      s = stars[i];
      z = s.z + ((t*0.00002*(0.5+s.z))%1);
      if(z>1) z-=1;
      var sp = (z*z)*dpr*22;
      var sx = ((s.x-0.5)*(1+z*2.4)+px*(z*0.7-0.35))*W + W/2;
      var sy = ((s.y-0.5)*(1+z*2.4)+py*(z*0.7-0.35))*H + ((scrollY*dpr*0.06*(0.3+z))%H) + H/2;
      if(sy<-40||sy>H+40) continue;
      var a = z*0.55;
      var col = s.hue<0.55 ? RM+a+')' : (s.hue<0.8 ? RV+a+')' : RG+a+')');
      ctx.strokeStyle = col;
      ctx.lineWidth = z*1.4*dpr;
      ctx.beginPath();
      ctx.moveTo(sx, sy);
      var dx = (sx-(W/2+(px-0.5)*W))*(z*z*0.055);
      var dy = (sy-(H/2+(py-0.5)*H))*(z*z*0.055);
      ctx.lineTo(sx-dx, sy-dy);
      ctx.stroke();
    }

    /* quantum dust */
    for(i=0;i<dust.length;i++){
      var dd = dust[i];
      var dy2 = ((dd.y + t*dd.s)%1)*H;
      var dx2 = (dd.x + Math.sin(t*0.0003+i)*0.01)*W;
      ctx.fillStyle = dd.hue<0.5 ? RM+'0.5)' : RV+'0.5)';
      ctx.beginPath();
      ctx.arc(dx2, dy2, dd.r*dpr, 0, 6.283);
      ctx.fill();
    }

    /* 5D penteract */
    var scale = Math.min(W,H);
    var cx = W*0.82 + (px-0.5)*W*0.03;
    var cy = H*0.30 + (py-0.5)*H*0.03 + Math.sin(t*0.0004)*scale*0.01;
    var alpha = Math.max(0.10, 0.30 - Math.min(0.2, scrollY/9000));
    var P = [];
    var k;
    for(k=0;k<penta.V.length;k++){
      var rp = rotate5(penta.V[k], 1.1, 0.7, 0.4, t*0.001);
      var pr = project5(rp, scale, scale, t);
      P.push({x:cx+(pr.x-scale/2)*0.8, y:cy+(pr.y-scale/2)*0.8, d:pr.depth});
    }
    ctx.lineCap = 'round';
    for(k=0;k<penta.E.length;k++){
      var e = penta.E[k];
      var A = P[e[0]], B = P[e[1]];
      var dep = (A.d+B.d)/2;
      var ea = alpha*Math.min(1, dep/1.6);
      var pul = 0.5+0.5*Math.sin(t*0.0016 + k*0.7);
      ctx.strokeStyle = (k%3===0 ? RV : RM) + (ea*(0.45+pul*0.55)).toFixed(3)+')';
      ctx.lineWidth = Math.max(0.5, dep*0.9*dpr);
      ctx.beginPath();
      ctx.moveTo(A.x, A.y);
      ctx.lineTo(B.x, B.y);
      ctx.stroke();
    }
    /* vertex glow */
    for(k=0;k<P.length;k++){
      var g = P[k];
      if(g.d<1.15) continue;
      var ga = alpha*0.9*Math.min(1,(g.d-1.15));
      ctx.fillStyle = RG+ga.toFixed(3)+')';
      ctx.beginPath();
      ctx.arc(g.x, g.y, 1.6*dpr, 0, 6.283);
      ctx.fill();
    }
  }
  requestAnimationFrame(draw);
}

/* ============ HERO SIGNAL FIELDS ============ */
function signalFields(){
  var hosts = document.querySelectorAll('.hero5d');
  hosts.forEach(function(host){
    if(host.querySelector('.nx-signal-field')) return;
    var cv = document.createElement('canvas');
    cv.className = 'nx-signal-field';
    cv.setAttribute('aria-hidden','true');
    host.insertBefore(cv, host.firstChild);
    var ctx = cv.getContext('2d');
    var W, H, dpr;
    function fit(){
      var r = host.getBoundingClientRect();
      dpr = Math.min(window.devicePixelRatio||1, 1.4);
      W = cv.width = Math.max(1, Math.floor(r.width*dpr));
      H = cv.height = Math.max(1, Math.floor(r.height*dpr));
    }
    fit();
    window.addEventListener('resize', fit, {passive:true});
    var bars = [];
    for(var i=0;i<64;i++) bars.push({p:Math.random(),s:Math.random()*0.004+0.001,h:Math.random()});
    function loop(t){
      requestAnimationFrame(loop);
      ctx.clearRect(0,0,W,H);
      for(var i=0;i<bars.length;i++){
        var b = bars[i];
        b.p = (b.p + b.s)%1;
        var x = b.p*W;
        var bh = H*(0.14+0.5*Math.abs(Math.sin(t*0.0006+b.p*9+b.h*7)));
        var g = ctx.createLinearGradient(0,H,0,H-bh);
        g.addColorStop(0, RM+'0.02)');
        g.addColorStop(1, (b.h<0.5?RM:RG)+'0.20)');
        ctx.fillStyle = g;
        ctx.fillRect(x, H-bh, Math.max(1,W/160), bh);
      }
      var wg = ctx.createLinearGradient(0,0,W,0);
      wg.addColorStop(0,'transparent');
      wg.addColorStop(0.5, RM+'0.08)');
      wg.addColorStop(1,'transparent');
      ctx.fillStyle = wg;
      var wy = H*0.5 + Math.sin(t*0.0008)*H*0.22;
      ctx.fillRect(0, wy, W, 1*dpr);
    }
    requestAnimationFrame(loop);
  });
}

function boot(){
  try{
    if(reduce) return;
    if(sessionStorage.getItem('oq.booted')) return;
    sessionStorage.setItem('oq.booted','1');
    var b=document.createElement('div');
    b.className='o5-boot';
    b.innerHTML='<div class="o5-boot-ring"></div>'+
      '<div class="o5-boot-mark">&#937;</div>'+
      '<div class="o5-boot-line"><i></i></div>'+
      '<div class="o5-boot-label">CALIBRATING PENTERACT</div>';
    document.body.appendChild(b);
    var dims=['D1 SPATIAL','D2 BIO-LOAD','D3 LIQUIDITY','D4 TEMPORAL','D5 ENTROPY'];
    var i=0;
    var tm=setInterval(function(){
      var l=b.querySelector('.o5-boot-label');
      if(!l){clearInterval(tm);return;}
      if(i<dims.length){l.textContent='CALIBRATING \u00b7 '+dims[i];i++;}
      else{clearInterval(tm);}
    },190);
    setTimeout(function(){
      b.classList.add('out');
      setTimeout(function(){ if(b.parentNode) b.parentNode.removeChild(b); },700);
    },1150);
  }catch(e){}
}

function aura(){
  try{
    if(reduce||coarse) return;
    var a=document.createElement('div');
    a.className='o5-aura';
    document.body.appendChild(a);
    var px=-100,py=-100,tx=-100,ty=-100;
    document.addEventListener('pointermove',function(e){
      tx=e.clientX;ty=e.clientY;
    },{passive:true});
    document.addEventListener('pointerdown',function(){a.classList.add('press');},{passive:true});
    document.addEventListener('pointerup',function(){a.classList.remove('press');},{passive:true});
    (function drift(){
      px+=(tx-px)*0.18; py+=(ty-py)*0.18;
      a.style.transform='translate('+(px-110)+'px,'+(py-110)+'px)';
      requestAnimationFrame(drift);
    })();
  }catch(e){}
}

function sheen(){
  try{
    var sel='.mcard,.stat,.spotlight,.research-card,.hw-card';
    document.addEventListener('pointermove',function(e){
      var t=e.target && e.target.closest ? e.target.closest(sel) : null;
      if(!t) return;
      var r=t.getBoundingClientRect();
      t.style.setProperty('--mx',(((e.clientX-r.left)/r.width)*100).toFixed(2)+'%');
      t.style.setProperty('--my',(((e.clientY-r.top)/r.height)*100).toFixed(2)+'%');
    },{passive:true});
  }catch(e){}
}

function magnetic(){
  try{
    if(reduce||coarse) return;
    var sel='.btn,#nav button,.addbtn,.lang-btn';
    document.addEventListener('pointermove',function(e){
      var t=e.target && e.target.closest ? e.target.closest(sel) : null;
      document.querySelectorAll('.o5-mg').forEach(function(m){m.classList.remove('o5-mg');});
      if(!t) return;
      var r=t.getBoundingClientRect();
      var dx=((e.clientX-(r.left+r.width/2))/r.width)*6;
      var dy=((e.clientY-(r.top+r.height/2))/r.height)*6;
      dx=Math.max(-3,Math.min(3,dx));
      dy=Math.max(-3,Math.min(3,dy));
      t.classList.add('o5-mg');
      t.style.setProperty('--mgx',dx.toFixed(2)+'px');
      t.style.setProperty('--mgy',dy.toFixed(2)+'px');
    },{passive:true});
  }catch(e){}
}

function cascade(){
  try{
    document.querySelectorAll('.hero-title').forEach(function(el){
      if(el.dataset.o5casc) return;
      el.dataset.o5casc='1';
      var n=0;
      Array.prototype.slice.call(el.childNodes).forEach(function(node){
        if(node.nodeType!==3) return;
        var frag=document.createDocumentFragment();
        var txt=node.textContent;
        for(var i=0;i<txt.length;i++){
          var ch=txt[i];
          var s=document.createElement('span');
          s.className='o5-ch'+(ch===' '?' o5-ch-sp':'');
          s.textContent=ch;
          s.style.setProperty('--ci',String(n++));
          frag.appendChild(s);
        }
        el.replaceChild(frag,node);
      });
    });
  }catch(e){}
}

function reveal(){
  try{
    var els=document.querySelectorAll('[data-rv]');
    if(reduce||!('IntersectionObserver' in window)){
      els.forEach(function(el){el.classList.add('rvin');});
      return;
    }
    var io=new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        if(en.isIntersecting){
          en.target.classList.add('rvin');
          io.unobserve(en.target);
        }
      });
    },{threshold:0.12,rootMargin:'0px 0px -6% 0px'});
    els.forEach(function(el){io.observe(el);});
  }catch(e){}
}

function watchDynamic(){
  try{
    if(!('MutationObserver' in window)) return;
    var tm=null;
    var mo=new MutationObserver(function(){
      if(tm) return;
      tm=setTimeout(function(){
        tm=null;
        try{
          if(!reduce){cascade();signalFields();}
          reveal();
          cmdkA11y();
        }catch(e){}
      },160);
    });
    mo.observe(document.body,{childList:true,subtree:true});
  }catch(e){}
}

function heroParallax(){
  try{
    if(reduce||coarse) return;
    var sel='.hero5d,.info-hero,.exec-hero';
    document.addEventListener('pointermove',function(e){
      var t=e.target && e.target.closest ? e.target.closest(sel) : null;
      if(!t) return;
      var r=t.getBoundingClientRect();
      t.style.setProperty('--pointer-x',(((e.clientX-r.left)/r.width)*100).toFixed(2)+'%');
      t.style.setProperty('--pointer-y',(((e.clientY-r.top)/r.height)*100).toFixed(2)+'%');
    },{passive:true});
  }catch(e){}
}

function eatClocks(){
  try{
    var fmt=new Intl.DateTimeFormat('en-GB',{
      timeZone:'Africa/Djibouti',
      hour:'2-digit',minute:'2-digit',second:'2-digit',
      hourCycle:'h23'
    });
    function tick(){
      document.querySelectorAll('.research-subnav > span').forEach(function(sp){
        var txt=fmt.format(new Date())+' EAT \u00b7 UTC+3';
        if(sp.textContent!==txt){
          sp.textContent=txt;
          sp.setAttribute('aria-label','Current time in East Africa: '+txt);
        }
      });
    }
    tick();
    setInterval(tick,1000);
  }catch(e){}
}

function cmdkExtend(){
  try{
    if(typeof window.cmdkItems!=='function') return;
    if(window.cmdkItems.o5ext) return;
    var extra=[
      {label:'Performance centre',href:'performance/',hint:'audit'},
      {label:'Research hub',href:'research/',hint:'lab'},
      {label:'Platform guide',href:'guide/',hint:'help'},
      {label:'Methodology',href:'methodology/',hint:'docs'},
      {label:'Execution audit',href:'execution/',hint:'ops'},
      {label:'Verification',href:'verify/',hint:'trust'},
      {label:'Accountability',href:'compare/',hint:'audit'},
      {label:'Historical lab',href:'history/',hint:'data'}
    ];
    var base=window.cmdkItems;
    window.cmdkItems=function(){
      var items=base.apply(this,arguments);
      if(!Array.isArray(items)) return items;
      var seen={};
      items.forEach(function(it){ if(it&&it.label) seen[it.label]=1; });
      extra.forEach(function(x){
        if(!seen[x.label]) items.push(x);
      });
      return items;
    };
    window.cmdkItems.o5ext=true;
  }catch(e){}
}

function cmdkA11y(){
  try{
    var c=document.getElementById('cmdk');
    if(c){
      c.setAttribute('role','dialog');
      c.setAttribute('aria-modal','true');
      c.setAttribute('aria-label','ORACLE command palette');
    }
  }catch(e){}
}

function init(){
  boot();
  if(!reduce){
    hyperfield();
    signalFields();
    aura();
    sheen();
    magnetic();
    heroParallax();
    cascade();
  }
  reveal();
  watchDynamic();
  eatClocks();
  cmdkExtend();
  cmdkA11y();
  setTimeout(cmdkA11y,800);
}

if(document.readyState==='loading'){
  document.addEventListener('DOMContentLoaded',init);
}else{
  init();
}
})();
