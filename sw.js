/* ORACLE 5D — service worker: offline app shell, network-first data */
const V = 'o5d-v1';
const SHELL = ['./','index.html','css/style.css','js/i18n.js','js/api.js','js/models.js','js/app.js','manifest.json','icon.svg'];
self.addEventListener('install', e=>{
  e.waitUntil(caches.open(V).then(c=>c.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate', e=>{
  e.waitUntil(caches.keys().then(ks=>Promise.all(ks.filter(k=>k!==V).map(k=>caches.delete(k)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch', e=>{
  const u = new URL(e.request.url);
  if(u.origin !== location.origin || e.request.method !== 'GET') return;
  e.respondWith(
    caches.match(e.request).then(hit=>{
      const net = fetch(e.request).then(r=>{
        if(r && r.ok) caches.open(V).then(c=>c.put(e.request, r.clone()));
        return r;
      }).catch(()=>hit);
      return hit || net;
    })
  );
});
