const CACHE='gamehill-v1';
const TYPES={webp:'image/webp',mp3:'audio/mpeg',m4a:'audio/mp4',woff2:'font/woff2',png:'image/png',jpg:'image/jpeg',svg:'image/svg+xml',json:'application/json',txt:'text/plain',js:'text/javascript',css:'text/css',html:'text/html'};
function b64ToBytes(b64){const bin=atob(b64);const bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return bytes;}
self.addEventListener('install',e=>{e.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 const man=await (await fetch('packs/manifest.json')).json();
 for(let i=0;i<man.packs;i++){
  const text=await (await fetch('packs/pack-'+String(i).padStart(2,'0')+'.txt')).text();
  for(const line of text.split('\n')){
   if(!line)continue;
   const tab=line.indexOf('\t');const path=line.slice(0,tab);const b64=line.slice(tab+1);
   const ext=path.split('.').pop().toLowerCase();
   const url=new URL(path,self.registration.scope).href;
   await cache.put(url,new Response(b64ToBytes(b64),{headers:{'Content-Type':TYPES[ext]||'application/octet-stream'}}));
  }
 }
 await self.skipWaiting();
})());});
self.addEventListener('activate',e=>{e.waitUntil(self.clients.claim());});
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url);
 if(url.pathname.includes('/assets/')){
  e.respondWith((async()=>{
   const cache=await caches.open(CACHE);
   const hit=await cache.match(e.request.url,{ignoreSearch:true});
   if(hit)return hit;
   return fetch(e.request);
  })());
 }
});
