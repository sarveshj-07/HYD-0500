// The release script prepends the dataset revision, file allowlist and limits.
const prefix='hyd-ranges:'+self.registration.scope+':'
const name=prefix+settings.version
const files=new Set(settings.paths.map(path=>new URL(path,self.registration.scope).href))
let writes=Promise.resolve(),queued=0,count
self.addEventListener('activate',event=>{
  event.waitUntil((async()=>{
    try {
      for(const key of await caches.keys()) {
        if(key.startsWith(prefix) && key!==name) await caches.delete(key)
      }
    } catch { /* Storage can be disabled independently of workers. */ }
    await self.clients.claim()
  })())
})

// Cache Storage cannot store 206. Only store an exact validated slice as a
// synthetic 200 and reconstruct the HTTP response on every cache hit.
async function save(cache,key,response,range) {
  const data=await response.arrayBuffer()
  if(data.byteLength!==range.length) return
  const headers=new Headers()
  for(const field of ['content-type','content-range','etag','last-modified','cache-control']) {
    const value=response.headers.get(field)
    if(value) headers.set(field,value)
  }
  headers.set('Content-Length',String(range.length))
  headers.set('Accept-Ranges','bytes')
  // Serialize mutations so many simultaneously arriving tiles cannot blow
  // past the cap. Delete the oldest group to amortize cache maintenance.
  await cache.put(key,new Response(data,{headers}))
  // A duplicate write can only overestimate the number of distinct keys.
  if(count===undefined || ++count>settings.maxRanges) {
    const keys=await cache.keys()
    count=keys.length
    if(count>settings.maxRanges) {
      const excess=count-settings.maxRanges+settings.trimRanges
      await Promise.all(keys.slice(0,excess).map(k=>cache.delete(k)))
      count-=excess
    }
  }
}
async function serve(event,range) {
  // The full allowlisted URL includes the versioned R2 filename. Two releases
  // can have identical byte offsets with entirely different tile contents.
  const request=event.request,key=request.url+'?range='+range.start+'-'+range.end
  let cache
  try {
    cache=await caches.open(name)
    const hit=await cache.match(key)
    if(hit) return new Response(hit.body,{status:206,statusText:'Partial Content',headers:hit.headers})
  } catch {return fetch(request)}
  const response=await fetch(request)
  const header=response.headers.get('Content-Range')||''
  const match=/^bytes (\d+)-(\d+)\/(\d+)$/.exec(header)
  if(queued<settings.concurrentWrites && response.status===206 && match && Number(match[1])===range.start && Number(match[2])===range.end &&
    Number(match[3])>range.end && !response.redirected && !response.headers.has('Content-Encoding') &&
    !/no-store|private/i.test(response.headers.get('Cache-Control')||'')) {
    const copy=response.clone()
    queued++
    writes=writes.then(()=>save(cache,key,copy,range)).catch(()=>{count=undefined}).finally(()=>{queued--})
    event.waitUntil(writes)
  }
  return response
}
self.addEventListener('fetch',event=>{
  const {request:r}=event
  if(r.method!=='GET'||!files.has(r.url)||['reload','no-store','no-cache'].includes(r.cache)) return
  for(const field of ['if-range','if-match','if-none-match','if-modified-since','if-unmodified-since','authorization']) {
    if(r.headers.has(field)) return
  }
  const match=/^bytes=(\d+)-(\d+)$/i.exec(r.headers.get('range')||'')
  if(!match) return
  const start=Number(match[1]),end=Number(match[2]),length=end-start+1
  if(!Number.isSafeInteger(end)||length<1||length>settings.maxRangeBytes) return
  event.respondWith(serve(event,{start,end,length}))
})
