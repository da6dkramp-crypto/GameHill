// GameHill service worker v3: Range podpora pro zvuky na iOS Safari + přírůstkové stahování nových souborů (manifest.added)
const CACHE='gamehill-v1';
const TYPES={webp:'image/webp',mp3:'audio/mpeg',m4a:'audio/mp4',woff2:'font/woff2',png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',svg:'image/svg+xml',json:'application/json',txt:'text/plain',js:'text/javascript',css:'text/css',html:'text/html',wav:'audio/wav',ogg:'audio/ogg'};
function b64ToBytes(b64){const bin=atob(b64);const bytes=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)bytes[i]=bin.charCodeAt(i);return bytes;}
let populating=null;
function populate(){
 if(populating)return populating;
 populating=(async()=>{
  const cache=await caches.open(CACHE);
  const man=await (await fetch('packs/manifest.json',{cache:'no-cache'})).json();
  const existing=new Set((await cache.keys()).map(r=>r.url));
  if(existing.size>=man.files)return;
  // Když zařízení už má vše kromě nově přidaných souborů, stáhnout jen jejich balíčky.
  const added=man.added||{};
  const missingAdded=Object.keys(added).filter(p=>!existing.has(new URL(p,self.registration.scope).href));
  let packIdx;
  if(missingAdded.length&&existing.size>=man.files-missingAdded.length){
   packIdx=[...new Set(missingAdded.map(p=>added[p]))];
  }else{
   packIdx=Array.from({length:man.packs},(_,i)=>i);
  }
  for(const i of packIdx){
   const text=await (await fetch('packs/pack-'+String(i).padStart(2,'0')+'.txt')).text();
   for(const line of text.split('\n')){
    if(!line)continue;
    const tab=line.indexOf('\t');const path=line.slice(0,tab);const b64=line.slice(tab+1);
    const url=new URL(path,self.registration.scope).href;
    if(existing.has(url))continue;
    const ext=path.split('.').pop().toLowerCase();
    const bytes=b64ToBytes(b64);
    await cache.put(url,new Response(bytes,{headers:{'Content-Type':TYPES[ext]||'application/octet-stream','Content-Length':String(bytes.length),'Accept-Ranges':'bytes'}}));
   }
  }
 })();
 populating.catch(()=>{populating=null;});
 return populating;
}
self.addEventListener('install',e=>{e.waitUntil(populate().then(()=>self.skipWaiting()));});
self.addEventListener('activate',e=>{e.waitUntil((async()=>{
 const names=await caches.keys();
 await Promise.all(names.filter(n=>n!==CACHE).map(n=>caches.delete(n)));
 await self.clients.claim();
})());});
self.addEventListener('fetch',e=>{
 const url=new URL(e.request.url);
 if(!url.pathname.includes('/assets/'))return;
 e.respondWith((async()=>{
  const cache=await caches.open(CACHE);
  let hit=await cache.match(e.request.url,{ignoreSearch:true});
  if(!hit){
   try{await populate();}catch(err){}
   hit=await cache.match(e.request.url,{ignoreSearch:true});
  }
  if(!hit)return fetch(e.request);
  const blob=await hit.blob();
  const ext=url.pathname.split('.').pop().toLowerCase();
  const type=blob.type||TYPES[ext]||'application/octet-stream';
  const range=e.request.headers.get('range');
  if(range){
   const m=/bytes=(\d*)-(\d*)/.exec(range);
   if(m){
    let start=m[1]===''?null:parseInt(m[1],10);
    let end=m[2]===''?null:parseInt(m[2],10);
    if(start===null){start=Math.max(0,blob.size-(end||0));end=blob.size-1;}
    if(end===null||end>=blob.size)end=blob.size-1;
    if(start>end||start>=blob.size){
     return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+blob.size,'Accept-Ranges':'bytes'}});
    }
    const part=blob.slice(start,end+1,type);
    return new Response(e.request.method==='HEAD'?null:part,{status:206,headers:{
     'Content-Type':type,
     'Content-Range':'bytes '+start+'-'+end+'/'+blob.size,
     'Content-Length':String(end-start+1),
     'Accept-Ranges':'bytes'
    }});
   }
  }
  return new Response(e.request.method==='HEAD'?null:blob,{status:200,headers:{
   'Content-Type':type,
   'Content-Length':String(blob.size),
   'Accept-Ranges':'bytes'
  }});
 })());
});
