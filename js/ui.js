/* ============================================================
   ORACLE Ω — kinetic UI layer (rebuild 800)
   Local-only, instant, honest:
   1. East Africa Time clock on every page;
   2. density preference (comfortable / compact);
   3. reveal choreography — sections and cards settle in as they
      enter the viewport, and each one pulses the nebula so data
      changes are visible in the field itself;
   4. count-up on the record and stat figures — the final value
      rendered is byte-identical to the static HTML number;
   5. physics tilt on fixture cards (fine pointers only).
   Everything here is skipped under prefers-reduced-motion, and
   without JavaScript the pages are complete and readable.
   ============================================================ */
'use strict';
(function(){
  var docEl = document.documentElement;
  docEl.classList.add('js');
  var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ---------- 0. offline shell (service worker, build 900) ---------- */
  if('serviceWorker' in navigator && /^https?:$/.test(location.protocol)){
    try{
      var swBase = document.documentElement.getAttribute('data-base');
      if(swBase === null){
        var mo2 = location.pathname.match(/^(.*\/oracle\/)/);
        swBase = mo2 ? mo2[1].slice(location.origin.length) : './';
      }
      navigator.serviceWorker.register(swBase + 'sw.js').catch(function(){});
    }catch(e){}
  }

  /* ---------- 1. EAT clock ---------- */
  function fmt(){
    var now = new Date();
    try{
      var t = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',hour:'2-digit',minute:'2-digit',hour12:false}).format(now);
      var d = new Intl.DateTimeFormat('en-GB',{timeZone:'Africa/Djibouti',day:'2-digit',month:'2-digit',year:'numeric'}).format(now);
      return d + ' ' + t + ' EAT';
    }catch(e){ return '--:-- EAT'; }
  }
  function tick(){
    document.querySelectorAll('[data-eat-clock]').forEach(function(el){ el.textContent = fmt(); });
  }
  if(document.readyState==='loading') document.addEventListener('DOMContentLoaded', tick);
  else tick();
  setInterval(tick, 30000);

  /* ---------- 2. density ---------- */
  var KEY = 'oracle-density';
  function apply(mode){
    docEl.setAttribute('data-density', mode);
    document.querySelectorAll('[data-density-toggle]').forEach(function(btn){
      btn.setAttribute('aria-pressed', String(mode === 'compact'));
      btn.textContent = mode === 'compact' ? 'density: compact' : 'density: comfy';
    });
  }
  var saved = 'default';
  try{ saved = localStorage.getItem(KEY) || 'default'; }catch(e){}
  apply(saved === 'compact' ? 'compact' : 'default');
  document.addEventListener('click', function(e){
    var btn = e.target && e.target.closest ? e.target.closest('[data-density-toggle]') : null;
    if(!btn) return;
    var next = docEl.getAttribute('data-density') === 'compact' ? 'default' : 'compact';
    apply(next);
    try{ localStorage.setItem(KEY, next); }catch(e2){}
  });

  /* ---------- 3. reveal + pulse ---------- */
  var lastPulse = 0;
  function pulse(el){
    if(reduce || !window.CustomEvent) return;
    var now = Date.now();
    if(now - lastPulse < 260) return;
    lastPulse = now;
    var r = el.getBoundingClientRect();
    try{
      document.dispatchEvent(new CustomEvent('oracle-pulse', {detail:{
        x: r.left + r.width / 2,
        y: Math.max(0, Math.min(window.innerHeight, r.top + Math.min(r.height, 160) / 2))
      }}));
    }catch(err){}
  }

  var REVEAL_SEL = '.panel,.definition,.callout,.band,.fam,.stat,.sec-head';
  var io = ('IntersectionObserver' in window) && !reduce ? new IntersectionObserver(function(entries){
    entries.forEach(function(en){
      if(!en.isIntersecting) return;
      en.target.classList.add('in');
      io.unobserve(en.target);
      pulse(en.target);
    });
  }, {rootMargin:'0px 0px -8% 0px', threshold:0.05}) : null;

  function register(root){
    var els = (root || document).querySelectorAll(REVEAL_SEL);
    Array.prototype.forEach.call(els, function(el){
      if(el.classList.contains('reveal') || el.classList.contains('in')) return;
      el.classList.add('reveal');
      if(io){ io.observe(el); } else { el.classList.add('in'); }
    });
  }
  register(document);

  var mo = 'MutationObserver' in window && !reduce ? new MutationObserver(function(muts){
    for(var i = 0; i < muts.length; i++){
      var added = muts[i].addedNodes;
      for(var j = 0; j < added.length; j++){
        var n = added[j];
        if(n.nodeType !== 1) continue;
        if(n.matches && n.matches(REVEAL_SEL + ',.fcard')) register(n.parentElement || document);
      }
    }
  }) : null;
  if(mo) mo.observe(document.body, {childList:true, subtree:true});

  /* ---------- 4. count-up (final value always exact) ---------- */
  function countUp(el){
    if(el.dataset.counted) return;
    el.dataset.counted = '1';
    var final = el.textContent;
    var m = final.match(/^([0-9]+(?:\.[0-9]+)?)(.*)$/);
    if(!m) return;
    var target = parseFloat(m[1]), suffix = m[2] || '';
    var decimals = (m[1].indexOf('.') >= 0) ? m[1].split('.')[1].length : 0;
    var t0 = null, DUR = 950;
    function step(ts){
      if(t0 === null) t0 = ts;
      var k = Math.min(1, (ts - t0) / DUR);
      k = 1 - Math.pow(1 - k, 3); /* easeOutCubic */
      el.textContent = (target * k).toFixed(decimals) + suffix;
      if(k < 1) requestAnimationFrame(step);
      else el.textContent = final;
    }
    requestAnimationFrame(step);
  }
  if(!reduce && 'IntersectionObserver' in window){
    var cio = new IntersectionObserver(function(entries){
      entries.forEach(function(en){
        if(!en.isIntersecting) return;
        countUp(en.target);
        cio.unobserve(en.target);
      });
    }, {threshold:0.4});
    document.querySelectorAll('.record .rec-grid .v,.stat .v').forEach(function(el){ cio.observe(el); });
  }

  /* ---------- 5. card tilt (fine pointers only) ---------- */
  if(!reduce && window.matchMedia && window.matchMedia('(hover:hover) and (pointer:fine)').matches){
    var MAX = 3.2;
    document.addEventListener('pointermove', function(e){
      var card = e.target && e.target.closest ? e.target.closest('.fcard') : null;
      if(!card) return;
      if(!card._tilt){
        card._tilt = {rx:0, ry:0, tx:0, ty:0, raf:0};
        card.addEventListener('pointerleave', function(){
          card._tilt.tx = 0; card._tilt.ty = 0;
        });
      }
      var r = card.getBoundingClientRect();
      var st = card._tilt;
      st.tx = ((e.clientY - r.top) / r.height - 0.5) * -2 * MAX;
      st.ty = ((e.clientX - r.left) / r.width - 0.5) * 2 * MAX;
      if(!st.raf){
        st.raf = requestAnimationFrame(function loop(){
          st.rx += (st.tx - st.rx) * 0.14;
          st.ry += (st.ty - st.ry) * 0.14;
          card.style.transform = 'perspective(900px) rotateX(' + st.rx.toFixed(3) + 'deg) rotateY(' + st.ry.toFixed(3) + 'deg) translateY(-2px)';
          if(Math.abs(st.tx - st.rx) > 0.01 || Math.abs(st.ty - st.ry) > 0.01 || (st.tx === 0 && Math.abs(st.rx) > 0.01)){
            st.raf = requestAnimationFrame(loop);
          } else {
            st.raf = 0;
            if(st.tx === 0 && st.ty === 0) card.style.transform = '';
          }
        });
      }
    });
  }
})();
