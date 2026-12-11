/* ORACLE Ω — restrained low-opacity particle field. No cursor, scroll or content-triggered effects. */
'use strict';
(function(){
  var canvas=document.querySelector('.nebula');
  if(!canvas||!canvas.getContext)return;
  if(window.matchMedia&&window.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
  var ctx=canvas.getContext('2d');if(!ctx)return;
  var dpr=Math.min(window.devicePixelRatio||1,1.25),w=0,h=0,particles=[],raf=0,last=0;
  var rgb='84,224,255';
  function resize(){
    w=window.innerWidth;h=window.innerHeight;
    canvas.width=Math.round(w*dpr);canvas.height=Math.round(h*dpr);
    ctx.setTransform(dpr,0,0,dpr,0,0);
    var count=Math.min(64,Math.max(18,Math.round(w*h/30000)));
    particles=Array.from({length:count},function(){
      var z=.25+Math.random()*.75;
      return {x:Math.random()*w,y:Math.random()*h,z:z,r:.5+Math.random()*1.3*z,a:.018+Math.random()*.045*z,dx:(Math.random()-.5)*.006*z,dy:(Math.random()-.5)*.006*z,phase:Math.random()*Math.PI*2,speed:.00004+Math.random()*.00006};
    });
  }
  function frame(t){
    raf=requestAnimationFrame(frame);
    var dt=Math.min(48,t-last||16);last=t;
    ctx.clearRect(0,0,w,h);
    for(var i=0;i<particles.length;i++){
      var p=particles[i];p.phase+=p.speed*dt;p.x+=p.dx*dt;p.y+=p.dy*dt;
      if(p.x<0)p.x=w;if(p.x>w)p.x=0;if(p.y<0)p.y=h;if(p.y>h)p.y=0;
      var alpha=p.a*(.82+.18*Math.sin(p.phase));
      ctx.beginPath();ctx.fillStyle='rgba('+rgb+','+alpha.toFixed(4)+')';ctx.arc(p.x,p.y,p.r,0,Math.PI*2);ctx.fill();
    }
  }
  function pause(){if(raf){cancelAnimationFrame(raf);raf=0;}}
  function resume(){if(!document.hidden&&!raf){last=performance.now();raf=requestAnimationFrame(frame);}}
  window.addEventListener('resize',resize,{passive:true});
  document.addEventListener('visibilitychange',function(){if(document.hidden)pause();else resume();});
  resize();resume();
})();
