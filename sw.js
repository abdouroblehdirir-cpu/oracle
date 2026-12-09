/* ORACLE 5D — service worker: versioned shell, network-first app updates. */
const V='oq-v209-atlas';
const SHELL=['./','index.html','build.txt','css/style.css','css/premium.css','css/creative.css','css/nexus-pages.css','css/vision.css','css/odyssey.css','css/atlas.css','js/i18n.js','js/api.js','js/models.js','js/odds.js','js/app.js','js/market-lab.js','js/quality.js','js/ai-consensus.js','js/creative.js','js/experience.js','js/odyssey.js','js/atlas.js','manifest.json','icon.svg','guide/index.html','methodology/index.html','execution/index.html','verify/index.html','compare/index.html','history/index.html','overview/index.html','fixtures/index.html','performance/index.html','intelligence/index.html','research/index.html','data/integrity.json'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(V).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==V).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const request=event.request,url=new URL(request.url);
  if(url.origin!==location.origin||request.method!=='GET')return;
  event.respondWith(fetch(request).then(response=>{
    if(response.ok){const copy=response.clone();caches.open(V).then(cache=>cache.put(request,copy));}
    return response;
  }).catch(()=>caches.match(request).then(cached=>cached||caches.match('./'))));
});
