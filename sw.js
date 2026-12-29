// Offline copy. Always asks the network first, so a new version shows up on the next open;
// falls back to the saved files when there is no connection.
const CACHE='table-skirmish-v3';
const FILES=['./','manifest.webmanifest','game.js','map.json','table.jpg','props.webp','desk/desk.json','desk/desk.jpg','desk/objects.jpg','soldier/soldier.json','soldier/color.jpg','soldier/normal.jpg',
  'lib/three.module.js','lib/three.core.js','lib/jsm/utils/BufferGeometryUtils.js','lib/jsm/geometries/RoundedBoxGeometry.js','lib/jsm/environments/RoomEnvironment.js',
  'lib/fonts/barlow-semi-condensed-latin-500-normal.woff2','lib/fonts/barlow-semi-condensed-latin-600-normal.woff2','lib/fonts/barlow-semi-condensed-latin-700-normal.woff2','icons/icon-192.png','icons/icon-512.png'];
self.addEventListener('install',e=>e.waitUntil(caches.open(CACHE).then(c=>c.addAll(FILES)).then(()=>self.skipWaiting())));
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(n=>n.startsWith('table-skirmish-')&&n!==CACHE).map(n=>caches.delete(n)))).then(()=>self.clients.claim())));
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET'||new URL(r.url).origin!==location.origin)return;
  e.respondWith(fetch(r).then(n=>{if(n.ok){const c=n.clone();e.waitUntil(caches.open(CACHE).then(k=>k.put(r,c)))}return n}).catch(()=>caches.match(r,{ignoreSearch:true}).then(m=>m||(r.mode==='navigate'?caches.match('./'):Response.error()))))});
