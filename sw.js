// GameHill service worker v7: soubory her se vydávají z balíčků na vyžádání.
// Nic se nestahuje předem celé (77 MB se na starší iPhony do mezipaměti nevešlo
// a obrázky pak chyběly všude). Obrázky/písma/skripty se po prvním použití
// uloží do mezipaměti, zvuky se vydávají rovnou z balíčku s podporou Range,
// aby hrály i v iOS Safari.
const CACHE = 'gamehill-v5';
const TYPES = {png:'image/png',jpg:'image/jpeg',jpeg:'image/jpeg',webp:'image/webp',mp3:'audio/mpeg',m4a:'audio/mp4',woff2:'font/woff2',svg:'image/svg+xml',json:'application/json',txt:'text/plain',js:'text/javascript',css:'text/css',html:'text/html',wav:'audio/wav',ogg:'audio/ogg'};

function b64ToBytes(b64){
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return bytes;
}

let manifestPromise = null;
function getManifest(){
  if (!manifestPromise){
    manifestPromise = fetch('packs/manifest.json', {cache:'no-cache'})
      .then(r => { if (!r.ok) throw new Error('manifest ' + r.status); return r.json(); })
      .catch(err => { manifestPromise = null; throw err; });
  }
  return manifestPromise;
}

// Text balíčku si krátce pamatujeme, aby se při načítání mnoha obrázků
// ze stejného balíčku nestahoval opakovaně.
const packTexts = new Map();
function getPackText(index){
  if (!packTexts.has(index)){
    const p = fetch('packs/pack-' + String(index).padStart(2,'0') + '.txt')
      .then(r => { if (!r.ok) throw new Error('pack ' + r.status); return r.text(); })
      .catch(err => { packTexts.delete(index); throw err; });
    packTexts.set(index, p);
    if (packTexts.size > 4){
      const oldest = packTexts.keys().next().value;
      if (oldest !== index) packTexts.delete(oldest);
    }
  }
  return packTexts.get(index);
}

async function extractFromPack(path){
  const man = await getManifest();
  const index = man.map ? man.map[path] : undefined;
  if (index === undefined) return null;
  const text = await getPackText(index);
  const prefix = path + '\t';
  let start = text.startsWith(prefix) ? 0 : text.indexOf('\n' + prefix);
  if (start < 0) return null;
  if (start > 0) start += 1;
  const lineStart = start + prefix.length;
  let lineEnd = text.indexOf('\n', lineStart);
  if (lineEnd < 0) lineEnd = text.length;
  return b64ToBytes(text.slice(lineStart, lineEnd));
}

self.addEventListener('install', e => { e.waitUntil(self.skipWaiting()); });

self.addEventListener('activate', e => {
  e.waitUntil((async () => {
    const names = await caches.keys();
    await Promise.all(names.filter(n => n !== CACHE).map(n => caches.delete(n)));
    await self.clients.claim();
  })());
});

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || !url.pathname.includes('/assets/')) return;
  e.respondWith((async () => {
    const scopePath = new URL(self.registration.scope).pathname;
    let path = decodeURIComponent(url.pathname);
    if (path.startsWith(scopePath)) path = path.slice(scopePath.length);
    const ext = path.split('.').pop().toLowerCase();
    const type = TYPES[ext] || 'application/octet-stream';
    const isAudio = ext === 'mp3' || ext === 'm4a' || ext === 'wav' || ext === 'ogg';

    let blob = null;
    const cache = await caches.open(CACHE);
    const hit = await cache.match(e.request.url, {ignoreSearch:true});
    if (hit) blob = await hit.blob();

    if (!blob){
      let bytes = null;
      try { bytes = await extractFromPack(path); } catch (err) { bytes = null; }
      if (!bytes) return fetch(e.request);
      blob = new Blob([bytes], {type:type});
      if (!isAudio){
        // Uložení je jen urychlení; když se do mezipaměti nevejde, soubor
        // se příště znovu vydá z balíčku.
        try {
          await cache.put(new URL(path, self.registration.scope).href,
            new Response(blob, {headers:{'Content-Type':type,'Content-Length':String(blob.size),'Accept-Ranges':'bytes'}}));
        } catch (err) {}
      }
    }

    const range = e.request.headers.get('range');
    if (range){
      const m = /bytes=(\d*)-(\d*)/.exec(range);
      if (m){
        let start = m[1] === '' ? null : parseInt(m[1], 10);
        let end = m[2] === '' ? null : parseInt(m[2], 10);
        if (start === null){ start = Math.max(0, blob.size - (end || 0)); end = blob.size - 1; }
        if (end === null || end >= blob.size) end = blob.size - 1;
        if (start > end || start >= blob.size){
          return new Response(null, {status:416, headers:{'Content-Range':'bytes */' + blob.size, 'Accept-Ranges':'bytes'}});
        }
        const part = blob.slice(start, end + 1, type);
        return new Response(e.request.method === 'HEAD' ? null : part, {status:206, headers:{
          'Content-Type': type,
          'Content-Range': 'bytes ' + start + '-' + end + '/' + blob.size,
          'Content-Length': String(end - start + 1),
          'Accept-Ranges': 'bytes'
        }});
      }
    }
    return new Response(e.request.method === 'HEAD' ? null : blob, {status:200, headers:{
      'Content-Type': type,
      'Content-Length': String(blob.size),
      'Accept-Ranges': 'bytes'
    }});
  })());
});
