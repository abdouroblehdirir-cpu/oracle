/* ============================================================
   ORACLE Ω — offline service worker (build 900)
   The whole terminal works offline after first load:
   - shell documents: stale-while-revalidate (instant, self-updating)
   - data/*.json ledgers: network-first with cache fallback, so the
     freshest committed data wins and offline still shows the last
     snapshot — never a blank page, never a fabricated number
   - fonts and static assets: stale-while-revalidate
   No analytics, no third-party calls, nothing to pay for.
   ============================================================ */
'use strict';
var CACHE = 'oracle-v923';
var SHELL = [
  './',
  '404.html',
  'fixtures/',
  'performance/',
  'intelligence/',
  'methodology/',
  'verify/',
  'css/oracle.css',
  'js/api.js',
  'js/models.js',
  'js/data.js',
  'js/ui.js',
  'js/field.js',
  'icon.svg',
  'manifest.json',
  'data/live-feed.json',\n  'data/research-history.json'
];

self.addEventListener('install', function(e){
  e.waitUntil(
    caches.open(CACHE).then(function(c){
      return Promise.all(SHELL.map(function(u){
        return c.add(new Request(u, {cache:'reload'})).catch(function(){});
      }));
    }).then(function(){ return self.skipWaiting(); })
  );
});

self.addEventListener('activate', function(e){
  e.waitUntil(
    caches.keys().then(function(keys){
      return Promise.all(keys.filter(function(k){ return k !== CACHE; })
        .map(function(k){ return caches.delete(k); }));
    }).then(function(){ return self.clients.claim(); })
  );
});

self.addEventListener('fetch', function(e){
  var req = e.request;
  if(req.method !== 'GET') return;
  var url = new URL(req.url);
  if(url.origin !== location.origin){
    if(!/fonts\.(googleapis|gstatic)\.com/.test(url.hostname)) return;
    e.respondWith(swr(req));
    return;
  }
  if(req.mode === 'navigate' || (url.pathname.endsWith('.html') || url.pathname.endsWith('/'))){
    e.respondWith(networkFirst(req));
    return;
  }
  if(url.pathname.includes('/data/')){
    e.respondWith(networkFirst(req));
    return;
  }
  e.respondWith(swr(req));
});

function swr(req){
  return caches.open(CACHE).then(function(c){
    return c.match(req).then(function(hit){
      var net = fetch(req).then(function(res){
        if(res && (res.ok || res.type === 'opaque')) c.put(req, res.clone());
        return res;
      }).catch(function(){ return hit; });
      return hit || net;
    });
  });
}

function networkFirst(req){
  return caches.open(CACHE).then(function(c){
    return fetch(req).then(function(res){
      if(res && res.ok) c.put(req, res.clone());
      return res;
    }).catch(function(){
      return c.match(req).then(function(hit){
        return hit || c.match('./').then(function(home){
          return home || new Response('Offline — nothing cached for this request.',
            {status:503, headers:{'Content-Type':'text/plain'}});
        });
      });
    });
  });
}
