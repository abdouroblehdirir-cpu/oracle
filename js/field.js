/* ============================================================
   ORACLE Ω — living nebula field (rebuild 700)
   A quiet particle field behind the whole site: slow orbital
   drift, cursor parallax, scroll parallax. Depth is faked with
   three layers and size/alpha scaling. Purposeful motion only —
   prefers-reduced-motion hides the canvas entirely (CSS) and
   this script exits. Rendering pauses when the tab is hidden.
   ============================================================ */
'use strict';
(function(){
  var cv = document.querySelector('.nebula');
  if(!cv) return;
  if(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

  var ctx = cv.getContext('2d');
  if(!ctx) return;

  var DPR = Math.min(window.devicePixelRatio || 1, 1.5);
  var W = 0, H = 0, particles = [], sprites = {};

  var PALETTE = [
    [84, 224, 255],   /* ion cyan */
    [63, 232, 200],   /* teal */
    [157, 140, 255]   /* soft violet */
  ];

  function makeSprite(rgb){
    var s = document.createElement('canvas');
    var r = 64;
    s.width = s.height = r * 2;
    var g = s.getContext('2d');
    var grad = g.createRadialGradient(r, r, 0, r, r, r);
    grad.addColorStop(0,   'rgba(' + rgb + ',0.85)');
    grad.addColorStop(0.25,'rgba(' + rgb + ',0.28)');
    grad.addColorStop(1,   'rgba(' + rgb + ',0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, r * 2, r * 2);
    return s;
  }
  PALETTE.forEach(function(rgb, i){ sprites[i] = makeSprite(rgb.join(',')); });

  function resize(){
    W = window.innerWidth; H = window.innerHeight;
    cv.width = Math.round(W * DPR); cv.height = Math.round(H * DPR);
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    var target = Math.min(84, Math.round((W * H) / 22000));
    particles = [];
    for(var i = 0; i < target; i++){
      var depth = 0.25 + Math.random() * 0.75;          /* 0.25 far … 1 near */
      particles.push({
        x: Math.random() * W,
        y: Math.random() * H,
        z: depth,
        r: (1.1 + Math.random() * 3.4) * depth,          /* px radius of the sprite */
        a: 0.05 + Math.random() * 0.16 * depth,          /* base alpha */
        a0: 0,                                           /* set below — decay target */
        c: (Math.random() * 3) | 0,
        ph: Math.random() * Math.PI * 2,                 /* drift phase */
        sp: 0.00004 + Math.random() * 0.00012,           /* drift speed */
        dx: (Math.random() - 0.5) * 0.02 * depth,
        dy: (Math.random() - 0.5) * 0.02 * depth
      });
      particles[particles.length - 1].a0 = particles[particles.length - 1].a;
    }
  }

  var mx = 0, my = 0, cmx = 0, cmy = 0;                  /* cursor target + eased */
  var scrollN = 0, scrollE = 0, velN = 0, velE = 0;      /* scroll target + eased, velocity + eased */
  var lastY = 0, lastT = 0;
  window.addEventListener('pointermove', function(e){
    mx = (e.clientX / Math.max(1, W)) - 0.5;
    my = (e.clientY / Math.max(1, H)) - 0.5;
  }, {passive:true});
  window.addEventListener('scroll', function(){
    scrollN = (window.scrollY || 0) / Math.max(1, H);
    var now = performance.now(), dy = Math.abs((window.scrollY || 0) - lastY);
    if(now > lastT){ velN = Math.min(2.2, velN + dy / Math.max(1, now - lastT) * 0.9); }
    lastY = window.scrollY || 0; lastT = now;
  }, {passive:true});
  window.addEventListener('resize', resize, {passive:true});

  /* data pulses: rendered content broadcasts its position and the
     field answers with a radial impulse — data changes are visible */
  document.addEventListener('oracle-pulse', function(e){
    var d = e.detail || {}; var px = d.x, py = d.y;
    if(px == null){ px = W / 2; py = H / 2; }
    var R = 320;
    for(var i = 0; i < particles.length; i++){
      var p = particles[i];
      var dx = p.x - px, dy2 = p.y - py;
      var dist = Math.sqrt(dx * dx + dy2 * dy2);
      if(dist > R || dist < 0.001) continue;
      var k = (1 - dist / R) * 9 * p.z;
      p.dx += (dx / dist) * k * 0.012;
      p.dy += (dy2 / dist) * k * 0.012;
      p.a = Math.min(0.34, p.a + k * 0.004);
    }
  });

  document.addEventListener('visibilitychange', function(){
    if(!document.hidden){ last = performance.now(); raf = requestAnimationFrame(frame); }
    else if(raf){ cancelAnimationFrame(raf); raf = 0; }
  });

  var last = 0, raf = 0;
  function frame(t){
    raf = requestAnimationFrame(frame);
    var dt = Math.min(48, t - last); last = t;
    cmx += (mx - cmx) * 0.035;
    cmy += (my - cmy) * 0.035;
    scrollE += (scrollN - scrollE) * 0.06;
    velE += (velN - velE) * 0.05; velN *= 0.94;
    var boost = 1 + velE;

    ctx.clearRect(0, 0, W, H);
    ctx.globalCompositeOperation = 'lighter';

    for(var i = 0; i < particles.length; i++){
      var p = particles[i];
      p.ph += p.sp * dt * boost;
      p.x += p.dx * dt * boost; p.y += p.dy * dt * boost;
      p.dx *= 0.995; p.dy *= 0.995;
      p.a += (p.a0 - p.a) * 0.01;
      if(p.x < -30) p.x = W + 30; else if(p.x > W + 30) p.x = -30;
      if(p.y < -30) p.y = H + 30; else if(p.y > H + 30) p.y = -30;

      var wob = Math.sin(p.ph) * 6 * p.z;
      var px = p.x + wob - cmx * 46 * p.z;
      var py = p.y + Math.cos(p.ph * 0.9) * 5 * p.z - cmy * 30 * p.z - scrollE * 70 * p.z;
      py = ((py % (H + 60)) + (H + 60)) % (H + 60) - 30;

      var s = sprites[p.c];
      var d = p.r * 22;
      ctx.globalAlpha = p.a * (0.75 + 0.25 * Math.sin(p.ph * 1.7));
      ctx.drawImage(s, px - d / 2, py - d / 2, d, d);
    }
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
  }

  resize();
  raf = requestAnimationFrame(frame);
})();
