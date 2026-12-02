'use strict';
// Keys live only in memory. The page can restore its own session if the browser restarts this worker.
const sessions=new Map();
const chunkCache=new Map();
const pending=new Map();
self.addEventListener('install',event=>event.waitUntil(self.skipWaiting()));
self.addEventListener('activate',event=>event.waitUntil(clients.claim()));
self.addEventListener('message',event=>{
  const data=event.data;
  if (data?.type!=='unlock' || !/^[a-f0-9]{32}$/.test(data.token)) return;
  sessions.set(data.token,{key:data.key,assets:new Map(data.assets.map(a=>[a.file,a]))});
  event.ports[0]?.postMessage('ready');
  pending.get(data.token)?.();
});
async function sessionFor(token) {
  if (!sessions.has(token)) {
    const tabs=await clients.matchAll({type:'window',includeUncontrolled:true});
    await new Promise(resolve=>{
      const done=()=>{clearTimeout(timeout);pending.delete(token);resolve();};
      const timeout=setTimeout(done,3000);
      pending.set(token,done);
      for (const tab of tabs) tab.postMessage({type:'restore',token});
    });
  }
  return sessions.get(token);
}
async function chunk(asset,num,key) {
  const name=asset.file.slice(0,-4)+'.'+num+'.bin';
  if (chunkCache.has(name)) return chunkCache.get(name);
  const promise=(async()=>{
    const res=await fetch(new URL('memories/'+name,self.registration.scope));
    if (!res.ok) throw Error('Download failed');
    const bytes=new Uint8Array(await res.arrayBuffer());
    const data=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12)},key,bytes.subarray(12));
    return new Uint8Array(data);
  })();
  chunkCache.set(name,promise);
  if(chunkCache.size>5) chunkCache.delete(chunkCache.keys().next().value);
  try{return await promise;} catch(e){chunkCache.delete(name);throw e;}
}
async function serve(req,token,id) {
  const session=await sessionFor(token), asset=session?.assets.get(id);
  if (!asset) return new Response(null,{status:403});
  const size=asset.size, range=req.headers.get('Range');
  let start=0,end=size-1;
  if (range) {
    const m=/^bytes=(\d*)-(\d*)$/i.exec(range);
    if (!m || (!m[1]&&!m[2])) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
    start=m[1]?Number(m[1]):Math.max(0,size-Number(m[2]));
    end=m[1]&&m[2]?Math.min(Number(m[2]),size-1):size-1;
    if(start>end || start>=size) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+size}});
  }
  const headers={'Content-Type':asset.mime,'Content-Length':String(end-start+1),'Accept-Ranges':'bytes','Cache-Control':'no-store'};
  if(range) headers['Content-Range']='bytes '+start+'-'+end+'/'+size;
  let at=start;
  const stream=req.method==='HEAD'?null:new ReadableStream({
    async pull(controller){
      if(at>end){controller.close();return;}
      const n=Math.floor(at/asset.chunkSize);
      const bytes=await chunk(asset,n,session.key);
      const offset=at-n*asset.chunkSize;
      const count=Math.min(bytes.length-offset,end-at+1);
      if(count<=0)throw Error('Incomplete media');
      controller.enqueue(bytes.subarray(offset,offset+count));
      at+=count;
      if(at>end)controller.close();
    }
  });
  return new Response(stream,{status:range?206:200,headers});
}
self.addEventListener('fetch',event=>{
  const match=new URL(event.request.url).pathname.match(/\/listen\/([a-f0-9]{32})\/([a-f0-9]{24}\.bin)\.(?:m4a|mp4)$/);
  if (match) event.respondWith(serve(event.request,match[1],match[2]));
});
