/* ============ ORACLE Ω · NEBULA 5D — hyperfield engine (build 300) ============
   Canvas starfield with depth + rotating 5D hypercube projection + pointer
   parallax + boot sequence + scroll progress + custom cursor.
   Purely decorative: pauses for reduced-motion, hidden tabs and coarse
   pointers; never touches prediction data or calculations. */
(function(){
  'use strict';
  var reduced = false, coarse = false;
  try{
    reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    coarse = window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
  }catch(e){}

  /* ---------- boot sequence ---------- */
  (function boot(){
    var d = document.createElement('div');
    d.className = 'o5-boot';
    d.innerHTML = '<div style="display:grid;place-items:center">'
      + '<div style="position:relative;width:104px;height:104px;display:grid;place-items:center">'
      + '<div class="o5-boot-ring"></div><span class="o5-boot-mark">Ω</span></div>'
      + '<div class="o5-boot-label">CALIBRATING 5D HYPERFIELD</div></div>';
    document.body.appendChild(d);
    var done = function(){ if(d && d.classList) d.classList.add('done'); setTimeout(function(){ if(d&&d.remove) d.remove(); }, 800); };
    if(reduced){ done(); return; }
    if(document.readyState === 'complete') setTimeout(done, 350);
    else window.addEventListener('load', function(){ setTimeout(done, 350); });
    setTimeout(done, 2200);
  })();

  /* ---------- scroll progress ---------- */
  (function progress(){
    var bar = document.createElement('div'); bar.id = 'o5progress';
    document.body.appendChild(bar);
    var sync = function(){
      var h = document.documentElement;
      var max = (h.scrollHeight - h.clientHeight) || 1;
      bar.style.width = ((h.scrollTop || document.body.scrollTop || 0) / max * 100) + '%';
    };
    window.addEventListener('scroll', sync, {passive:true});
    window.addEventListener('resize', sync); sync();
  })();

  /* ---------- custom cursor ---------- */
  (function cursor(){
    if(coarse || reduced) return;
    var el = document.createElement('div'); el.className = 'o5-cursor';
    el.setAttribute('aria-hidden','true');
    document.body.appendChild(el);
    var x = -100, y = -100, tx = -100, ty = -100, raf = 0;
    document.addEventListener('pointermove', function(e){
      tx = e.clientX; ty = e.clientY;
      var t = e.target;
      el.classList.toggle('hot', !!(t && t.closest && t.closest('a,button,.chip,.mcard,.tag,.itab,summary,select,input')));
      if(!raf) raf = requestAnimationFrame(step);
    }, {passive:true});
    function step(){
      raf = 0;
      x += (tx - x) * 0.22; y += (ty - y) * 0.22;
      el.style.left = x + 'px'; el.style.top = y + 'px';
      if(Math.abs(tx - x) > 0.3 || Math.abs(ty - y) > 0.3) raf = requestAnimationFrame(step);
    }
  })();

  /* ---------- hyperfield canvas: stars + 5D hypercube ---------- */
  var hypercube = null;
  try{ hypercube = buildHyperfield(); }catch(e){ hypercube = null; }

  function buildHyperfield(){
    var c = document.createElement('canvas');
    c.id = 'o5stars'; c.setAttribute('aria-hidden','true');
    document.body.appendChild(c);
    var ctx = c.getContext('2d');
    if(!ctx) return null;

    var W = 0, H = 0, dpr = 1;
    function resize(){
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = window.innerWidth; H = window.innerHeight;
      c.width = W * dpr; c.height = H * dpr;
      c.style.width = W + 'px'; c.style.height = H + 'px';
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    /* starfield: three depth shells */
    var stars = [];
    var COUNT = W < 640 ? 70 : 150;
    (function seed(){
      var i, cols = ['0,229,255','139,92,246','255,79,216','0,255,163','234,242,255'];
      for(i = 0; i < COUNT; i++){
        stars.push({
          x: Math.random() * W, y: Math.random() * H,
          z: 0.25 + Math.random() * 0.75,
          r: 0.5 + Math.random() * 1.5,
          vx: (Math.random() - 0.5) * 0.12,
          vy: (Math.random() - 0.5) * 0.12,
          tw: Math.random() * Math.PI * 2,
          col: cols[(Math.random() * cols.length) | 0]
        });
      }
    })();

    /* 5D hypercube: 32 vertices in R^5, projected 5D→4D→3D→2D */
    var V5 = [], EDGES = [];
    (function seedHyper(){
      var i, j;
      for(i = 0; i < 32; i++){
        V5.push([ (i & 1) ? 1 : -1, (i & 2) ? 1 : -1, (i & 4) ? 1 : -1, (i & 8) ? 1 : -1, (i & 16) ? 1 : -1 ]);
      }
      for(i = 0; i < 32; i++){
        for(j = i + 1; j < 32; j++){
          var diff = i ^ j;
          if(diff === 1 || diff === 2 || diff === 4 || diff === 8 || diff === 16) EDGES.push([i, j]);
        }
      }
    })();

    var ang = [0, 0, 0, 0]; /* rotation angles in 5 planes */
    var speeds = [0.0032, 0.0021, 0.0026, 0.0017];
    var px = 0.5, py = 0.5, tx = 0.5, ty = 0.5; /* pointer parallax */
    document.addEventListener('pointermove', function(e){
      tx = e.clientX / window.innerWidth; ty = e.clientY / window.innerHeight;
    }, {passive:true});

    function rot2(v, i, j, a){
      var s = Math.sin(a), co = Math.cos(a);
      var vi = v[i], vj = v[j];
      v[i] = vi * co - vj * s; v[j] = vi * s + vj * co;
    }

    var hue = 0, running = true, raf = 0;
    document.addEventListener('visibilitychange', function(){
      running = !document.hidden;
      if(running && !raf) raf = requestAnimationFrame(frame);
    });

    function frame(){
      raf = 0;
      if(!running) return;
      ctx.clearRect(0, 0, W, H);

      /* stars */
      var i, s;
      for(i = 0; i < stars.length; i++){
        s = stars[i];
        s.x += s.vx * s.z; s.y += s.vy * s.z; s.tw += 0.03;
        if(s.x < -4) s.x = W + 4; else if(s.x > W + 4) s.x = -4;
        if(s.y < -4) s.y = H + 4; else if(s.y > H + 4) s.y = -4;
        var a = 0.25 + 0.55 * s.z * (0.6 + 0.4 * Math.sin(s.tw));
        ctx.beginPath();
        ctx.arc(s.x, s.y, s.r * s.z + 0.3, 0, 6.2832);
        ctx.fillStyle = 'rgba(' + s.col + ',' + a.toFixed(3) + ')';
        ctx.fill();
      }

      /* hypercube */
      hue = (hue + 0.15) % 360;
      var k, e, cx = W * 0.82, cy = H * 0.24, R = Math.min(W, H) * 0.16;
      px += (tx - px) * 0.04; py += (ty - py) * 0.04;
      cx += (px - 0.5) * 30; cy += (py - 0.5) * 30;
      for(k = 0; k < 4; k++) ang[k] += speeds[k];
      var P = [];
      for(i = 0; i < 32; i++){
        var v = V5[i].slice();
        rot2(v, 2, 3, ang[0]);
        rot2(v, 1, 4, ang[1]);
        rot2(v, 0, 3, ang[2]);
        rot2(v, 0, 4, ang[3]);
        /* 5D→4D perspective */
        var w4 = 1 / (2.2 - v[4] * 0.6);
        var x4 = v[0] * w4, y4 = v[1] * w4, z4 = v[2] * w4, u4 = v[3] * w4;
        /* 4D→3D */
        var w3 = 1 / (2.2 - u4 * 0.6);
        var x3 = x4 * w3, y3 = y4 * w3, z3 = z4 * w3;
        /* 3D→2D */
        var w2 = 1 / (2.4 - z3 * 0.7);
        P.push({ x: cx + x3 * w2 * R, y: cy + y3 * w2 * R, d: w2 });
      }
      ctx.lineWidth = 1;
      for(i = 0; i < EDGES.length; i++){
        e = EDGES[i];
        var p1 = P[e[0]], p2 = P[e[1]];
        var al = 0.06 + 0.16 * ((p1.d + p2.d) / 2 - 0.3);
        if(al <= 0) continue;
        var g = ctx.createLinearGradient(p1.x, p1.y, p2.x, p2.y);
        g.addColorStop(0, 'hsla(' + hue + ',95%,62%,' + Math.min(al, 0.4).toFixed(3) + ')');
        g.addColorStop(1, 'hsla(' + ((hue + 90) % 360) + ',95%,66%,' + Math.min(al, 0.4).toFixed(3) + ')');
        ctx.strokeStyle = g;
        ctx.beginPath(); ctx.moveTo(p1.x, p1.y); ctx.lineTo(p2.x, p2.y); ctx.stroke();
      }
      for(i = 0; i < 32; i++){
        var p = P[i];
        ctx.beginPath();
        ctx.arc(p.x, p.y, 1.6 * p.d, 0, 6.2832);
        ctx.fillStyle = 'hsla(' + ((hue + 60) % 360) + ',95%,70%,' + Math.min(0.5 * p.d, 0.55).toFixed(3) + ')';
        ctx.fill();
      }

      raf = requestAnimationFrame(frame);
    }

    if(!reduced) raf = requestAnimationFrame(frame);
    else { /* static single paint */ running = true; try{ frame(); }catch(e){} running = false; }
    return { canvas: c };
  }
})();
