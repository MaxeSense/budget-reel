// Garde seulement les fichiers de l'app (jamais les données) pour qu'elle s'ouvre même sans réseau.
const CACHE='budget-reel-app';
const FILES=['./','index.html','style.css','config.js','engine.js','releve.js','echeances.js','app.js','preuves.js','rappels.js','taches.js','flux.js','script-google.txt','store.js','banques.js','vendor/supabase-2.121.0.js','manifest.webmanifest','icons/icon-192.png','icons/icon-512.png','icons/apple-touch-icon.png'];
self.addEventListener('install',e=>{e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>e.waitUntil(self.clients.claim()));
self.addEventListener('fetch',e=>{
  if(e.request.method!=='GET'||new URL(e.request.url).origin!==location.origin)return;// Supabase : toujours en direct
  e.respondWith(fetch(e.request,{cache:'no-cache'}).then(r=>{if(r.ok&&!new URL(e.request.url).search){const copy=r.clone();caches.open(CACHE).then(c=>c.put(e.request,copy));}return r;})
    .catch(()=>caches.match(e.request,{ignoreSearch:true}).then(r=>r||(e.request.mode==='navigate'?caches.match('index.html'):Response.error()))));
});
