// libraries and icons are served from the cache: bump C whenever one of them changes
const C='stashly-v8',F=['./','index.html','manifest.webmanifest','xlsx.full.min.js','pdf.min.js','pdf.worker.min.js','icon-192.png','icon-512.png','apple-touch-icon.png','import/parse-table.js','import/verify.js','import/preview.js'];
const STATIC=/\.(min\.js|png)$/;
self.addEventListener('install',e=>{e.waitUntil(caches.open(C).then(c=>c.addAll(F.map(f=>new Request(f,{cache:'reload'})))));self.skipWaiting()});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const q=e.request,u=new URL(q.url);if(q.method!=='GET'||u.origin!==location.origin||q.headers.has('x-fresh'))return;
e.respondWith((async()=>{const cache=await caches.open(C),hit=await cache.match(q,{ignoreSearch:true});
if(hit&&STATIC.test(u.pathname))return hit;
const net=fetch(q).then(r=>{if(r.ok&&r.type==='basic')cache.put(q,r.clone());return r});
if(!hit)return net.catch(async()=>(q.mode==='navigate'&&await cache.match('index.html'))||Response.error());
e.waitUntil(net.catch(()=>{}));
return Promise.race([net.catch(()=>hit),new Promise(ok=>setTimeout(ok,4000,hit))])})())});
