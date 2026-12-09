/* ORACLE 5D — service worker: versioned shell, network-first app updates. */
const V='oq-v210-penteract';
const SHELL=['./','index.html','build.txt','css/style.css','css/oracle5d.css','js/i18n.js','js/api.js','js/models.js','js/odds.js','js/app.js','js/market-lab.js','js/quality.js','js/ai-consensus.js','js/quantum.js','manifest.json','icon.svg','guide/index.html','methodology/index.html','execution/index.html','verify/index.html','compare/index.html','history/index.html','overview/index.html','fixtures/index.html','performance/index.html','intelligence/index.html','research/index.html','data/integrity.json'];
self.addEventListener('install',event=>{
  event.waitUntil(caches.open(V).then(cache=>cache.addAll(SHELL)).then(()=>self.skipWaiting()));
});
self.addEventListener('activate',event=>{
  event.waitUntil(caches.keys().then(keys=>Promise.all(keys.filter(key=>key!==V).map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
self.addEventListener('fetch',event=>{
  const url=new URL(event.request.url);
  if(event.request.method!=='GET'||url.origin!==location.origin)return;
  if(url.pathname.endsWith('/build.txt')){
    event.respondWith(fetch(event.request,{cache:'no-store'}).catch(()=>caches.match(event.request)));
    return;
  }
  event.respondWith(
    fetch(event.request).then(res=>{
      const copy=res.clone();
      caches.open(V).then(cache=>cache.put(event.request,copy)).catch(()=>{});
      return res;
    }).catch(()=>caches.match(event.request).then(hit=>hit||caches.match('./')))
  );
});
