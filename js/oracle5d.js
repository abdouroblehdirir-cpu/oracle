/* ============================================================
   ORACLE Ω · QUANTUM 5D — spatial experience engine (build 514)
   Purely cosmetic. Never touches prediction data. Pauses for
   prefers-reduced-motion and hidden tabs.
   - Living spatial field: drifting particles + perspective grid
   - 5D tesseract renderer (5D→4D→3D→2D projection), drag to rotate
   - Pointer-tracked glass glow, scroll reveal, EAT clock, theme
   ============================================================ */
(function(){
'use strict';
const RM = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
constTheme();
function constTheme(){
  try{
    var saved = localStorage.getItem('o5d.theme');
    if(saved === 'light' || (saved===null && window.matchMedia && window.matchMedia('(prefers-color-scheme: light)').matches && false)) document.documentElement.classList.add('light');
  }catch(e){}
}
window.o5dToggleTheme = function(){
  var el = document.documentElement, light = el.classList.toggle('light');
  try{ localStorage.setItem('o5d.theme', light ? 'light' : 'dark'); }catch(e){}
  var btn = document.getElementById('themeBtn'); if(btn) btn.querySelector('span').textContent = light ? 'DARK' : 'LIGHT';
};

/* ---------- pointer glow on glass surfaces ---------- */
document.addEventListener('pointermove', function(e){
  var els = document.querySelectorAll('.glass5d');
  for(var i=0;i<els.length;i++){
    var r = els[i].getBoundingClientRect();
    if(e.clientX>=r.left-60&&e.clientX<=r.right+60&&e.clientY>=r.top-60&&e.clientY<=r.bottom+60){
      els[i].style.setProperty('--mx', ((e.clientX-r.left)/r.width*100).toFixed(1)+'%');
      els[i].style.setProperty('--my', ((e.clientY-r.top)/r.height*100).toFixed(1)+'%');
    }
  }
}, {passive:true});

/* ---------- scroll reveal ---------- */
function reveal(){
  var io = new IntersectionObserver(function(entries){
    entries.forEach(function(en){ if(en.isIntersecting){ en.target.classList.add('in'); io.unobserve(en.target);} });
  },{threshold:.08});
  document.querySelectorAll('.rv').forEach(function(el,i){ el.style.transitionDelay = Math.min(i%6*60,300)+'ms'; io.observe(el); });
}
window.o5dReveal = reveal;

/* ---------- EAT clock (Africa/Djibouti, UTC+3) ---------- */
function tickClock(){
  var el = document.getElementById('eatClock');
  if(!el) return;
  try{
    var now = new Date();
    var d = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',weekday:'short',day:'2-digit',month:'short'}).format(now);
    var tm = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',hour:'2-digit',minute:'2-digit',second:'2-digit',hour12:false}).format(now);
    el.textContent = d+' · '+tm+' EAT';
  }catch(e){ el.textContent='--:-- EAT · UTC+3'; }
}
window.o5dEat = function(iso){
  if(!iso) return '—';
  try{
    var d = new Date(iso);
    if(!Number.isFinite(d.getTime())) return String(iso);
    return new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',day:'2-digit',month:'short',hour:'2-digit',minute:'2-digit',hour12:false}).format(d)+' EAT';
  }catch(e){ return String(iso); }
};
setInterval(tickClock,1000); tickClock();

/* ---------- toasts ---------- */
window.o5dToast = function(msg){
  var c = document.getElementById('toasts'); if(!c) return;
  var t = document.createElement('div'); t.className='toast'; t.textContent=msg;
  c.appendChild(t); setTimeout(function(){ t.style.opacity='0'; t.style.transition='opacity .4s'; setTimeout(function(){t.remove();},420); }, 3400);
};

/* ---------- depth modes ---------- */
var DEPTHS=['CALM','HYPER','QUANTUM'], depthIx=1;
window.o5dCycleDepth = function(){
  depthIx=(depthIx+1)%DEPTHS.length;
  var lbl=document.getElementById('depthLabel'); if(lbl) lbl.textContent=DEPTHS[depthIx];
  if(window.__o5dField) window.__o5dField.setDepth(depthIx);
  var dot=document.getElementById('depthDot');
  if(dot) dot.style.background = depthIx===0?'var(--sky)':depthIx===1?'var(--violet)':'var(--crimson)';
};

/* ---------- spatial field background ---------- */
function field(){
  var cv=document.getElementById('bg5d'); if(!cv) return;
  var ctx=cv.getContext('2d'), W,H,ps=[],depth=depthIx, t=0, px=.5, py=.5, visible=!document.hidden, raf;
  function size(){ W=cv.width=innerWidth*devicePixelRatio; H=cv.height=innerHeight*devicePixelRatio; cv.style.width=innerWidth+'px'; cv.style.height=innerHeight+'px'; }
  function seed(){
    ps=[]; var n=Math.min(150,Math.round(innerWidth*innerHeight/16000));
    for(var i=0;i<n;i++) ps.push({x:Math.random(),y:Math.random(),z:Math.random()*.9+.1,s:Math.random()*1.6+.4,hue:Math.random()});
  }
  function light(){ return document.documentElement.classList.contains('light'); }
  function frame(){
    raf=requestAnimationFrame(frame);
    if(!visible) return;
    t+=.004*(depth+1);
    ctx.clearRect(0,0,W,H);
    var base = light()? '11,18,32':'226,255,250';
    var alphaK = light()? .5 : 1;
    /* perspective grid */
    var horizon=H*.42, gx, gy, step=W/9;
    ctx.lineWidth=1*devicePixelRatio;
    for(gx=-10;gx<=10;gx++){
      ctx.beginPath(); ctx.strokeStyle='rgba('+base+','+(0.05*alphaK*(depth*.5+.6))+')';
      ctx.moveTo(W/2+gx*step*1.6 + (px-.5)*40*devicePixelRatio, H+40);
      ctx.lineTo(W/2+gx*step*.28 + (px-.5)*10*devicePixelRatio, horizon + (py-.5)*30*devicePixelRatio);
      ctx.stroke();
    }
    var rows=14;
    for(var r=0;r<rows;r++){
      var f=r/rows, f2=(r+Math.floor((t*8)%1))/rows;
      var y=horizon+(H-horizon)*Math.pow(f2,2.2);
      ctx.beginPath(); ctx.strokeStyle='rgba('+base+','+(0.045*alphaK*(depth*.5+.6))+')';
      ctx.moveTo(0,y); ctx.lineTo(W,y); ctx.stroke();
    }
    /* particles */
    for(var i=0;i<ps.length;i++){
      var p=ps[i];
      p.y-= .00035*(depth+1)*p.z; p.x+= Math.sin(t*3+i)*.00012;
      if(p.y<-.05){p.y=1.05;p.x=Math.random();}
      var sx=(p.x + (px-.5)*.03*p.z)*W, sy=(p.y + (py-.5)*.03*p.z)*H;
      var sz=p.s*p.z*devicePixelRatio*(depth*.4+.8);
      var col = p.hue<.55? 'rgba(0,245,212,' : p.hue<.8? 'rgba(139,92,246,' : 'rgba(255,42,109,';
      ctx.beginPath(); ctx.fillStyle=col+(p.z*.55*alphaK)+')';
      ctx.arc(sx,sy,Math.max(sz,.4),0,6.283); ctx.fill();
      if(p.z>.8 && depth>0){
        ctx.beginPath(); ctx.strokeStyle=col+(0.12*alphaK)+')'; ctx.lineWidth=1;
        ctx.arc(sx,sy,sz*3.2,0,6.283); ctx.stroke();
      }
    }
  }
  size(); seed(); 
  addEventListener('resize',function(){size();seed();});
  document.addEventListener('visibilitychange',function(){visible=!document.hidden;});
  if(!RM) frame(); else { /* single static frame */ t=2; visible=true; }
  addEventListener('pointermove',function(e){ px=e.clientX/innerWidth; py=e.clientY/innerHeight; },{passive:true});
  window.__o5dField={ setDepth:function(d){depth=d;} };
}

/* ---------- 5D tesseract (5D→4D→3D→2D) ---------- */
function tesseract(cv){
  if(!cv) return null;
  var ctx=cv.getContext('2d');
  var V5=[]; for(var i=0;i<32;i++){ var v=[]; for(var b=0;b<5;b++) v.push((i>>b&1)?1:-1); V5.push(v); }
  var EDGES=[]; for(i=0;i<32;i++) for(var j=i+1;j<32;j++){ var d=0; for(var b2=0;b2<5;b2++) if(V5[i][b2]!==V5[j][b2]) d++; if(d===1) EDGES.push([i,j]); }
  var ang=[.4,.6,.3,.2,.1], drag=null, auto=!RM, light=false;
  function size(){ var r=cv.getBoundingClientRect(); cv.width=r.width*devicePixelRatio; cv.height=r.height*devicePixelRatio; }
  function rot(v){
    var a=ang.slice();
    for(var p=0;p<4;p++){ var x=v[p],y=v[p+1],c=Math.cos(a[p]),s=Math.sin(a[p]); v[p]=x*c-y*s; v[p+1]=x*s+y*c; }
    return v;
  }
  function proj(v){
    var w = 1/(2.6 - v[4]*.55), x4=v[0]*w, y4=v[1]*w, z4=v[2]*w, u4=v[3]*w;
    var wf = 1/(2.2 - u4*.5), x=x4*wf, y=y4*wf, z=z4*wf;
    var f = 3.2/(3.2 - z*.9);
    return {x:x*f, y:y*f, z:z, d:w};
  }
  function frame(){
    if(auto){ ang[0]+=.004; ang[1]+=.003; ang[2]+=.002; ang[3]+=.0016; }
    var r=cv.getBoundingClientRect();
    if(r.width===0){ requestAnimationFrame(frame); return; }
    ctx.clearRect(0,0,cv.width,cv.height);
    light=document.documentElement.classList.contains('light');
    var cx=cv.width/2, cy=cv.height/2, S=Math.min(cv.width,cv.height)*.30;
    var P=V5.map(function(v){ return proj(rot(v.slice())); });
    var order=EDGES.map(function(e,idx){
      var z=(P[e[0]].z+P[e[1]].z)/2; return {e:e,z:z,idx:idx};
    }).sort(function(a,b){return b.z-a.z;});
    order.forEach(function(o){
      var a=P[o.e[0]], b=P[o.e[1]];
      var depth=(o.z+1.6)/3.2; depth=Math.max(.12,Math.min(1,depth));
      var col = o.idx%3===0? [0,245,212] : o.idx%3===1? [139,92,246] : [255,42,109];
      if(light) col = o.idx%3===0? [10,158,139] : o.idx%3===1? [109,77,224] : [225,29,95];
      ctx.beginPath();
      ctx.moveTo(cx+a.x*S, cy+a.y*S); ctx.lineTo(cx+b.x*S, cy+b.y*S);
      ctx.strokeStyle='rgba('+col[0]+','+col[1]+','+col[2]+','+(depth*.85)+')';
      ctx.lineWidth=(depth*2.2+.3)*devicePixelRatio;
      ctx.stroke();
    });
    P.forEach(function(p){
      ctx.beginPath(); ctx.fillStyle=light?'rgba(10,158,139,.9)':'rgba(0,245,212,.9)';
      ctx.arc(cx+p.x*S, cy+p.y*S, 1.6*devicePixelRatio,0,6.283); ctx.fill();
    });
    requestAnimationFrame(frame);
  }
  size(); addEventListener('resize',size);
  cv.addEventListener('pointerdown',function(e){drag={x:e.clientX,y:e.clientY,a:ang.slice()};auto=false;cv.setPointerCapture(e.pointerId);});
  cv.addEventListener('pointermove',function(e){
    if(!drag) return;
    ang[0]=drag.a[0]+(e.clientY-drag.y)*.005; ang[1]=drag.a[1]+(e.clientX-drag.x)*.005;
  });
  cv.addEventListener('pointerup',function(){drag=null;auto=!RM;});
  if(!RM) requestAnimationFrame(frame); else { ang=[.5,.8,.3,.2]; var r=cv.getBoundingClientRect(); if(r.width){ ctx.clearRect(0,0,cv.width,cv.height);} }
  return {};
}

window.o5dTesseract = tesseract;

/* ---------- boot ---------- */
function boot(){
  field();
  reveal();
  tesseract(document.getElementById('tesseract5d'));
  var b=document.getElementById('boot');
  if(b){ setTimeout(function(){ b.classList.add('off'); setTimeout(function(){b.remove();},700); }, RM?80:520); }
  var tb=document.getElementById('depthBtn'); if(tb) tb.addEventListener('click',window.o5dCycleDepth);
  var th=document.getElementById('themeBtn'); if(th) th.addEventListener('click',window.o5dToggleTheme);
  document.querySelectorAll('.mclose').forEach(function(m){
    m.addEventListener('click',function(){ var mo=m.closest('.modal'); if(mo) mo.classList.remove('open'); });
  });
  document.querySelectorAll('.modal').forEach(function(mo){
    mo.addEventListener('click',function(e){ if(e.target===mo) mo.classList.remove('open'); });
  });
}
if(document.readyState==='loading') document.addEventListener('DOMContentLoaded',boot); else boot();
})();
