import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import test from 'node:test'
import {runInNewContext} from 'node:vm'
import {delivery} from '../src/config.mjs'
import {compileQueue} from '../src/core/compile.ts'
import {immutable,resolveTiles} from '../scripts/delivery.mjs'

function worker(path='data/tiles/a/city.pmtiles') {
  const scope='https://example.org/hyd/'
  const file=new URL(path,scope).href
  const events={},entries=new Map(),deleted=[]
  const cache={
    async put(k,v){assert.equal(v.status,200);entries.set(k,v)},
    async keys(){return [...entries.keys()]},
    async delete(k){return entries.delete(k)},
    async match(k){return entries.get(k)?.clone()}
  }
  const name='hyd-ranges:'+scope+':'
  const caches={open:async()=>cache,keys:async()=>[name+'a',name+'old','elsewhere'],delete:async k=>deleted.push(k)}
  let calls=0
  const respond=(start,end)=>new Response(Uint8Array.of(start,end),{status:206,headers:{
    'Content-Range':'bytes '+start+'-'+end+'/128',ETag:'"snapshot"'
  }})
  const network={answer:respond}
  const fetch=async r=>{
    calls++
    const [start,end]=r.headers.get('range').slice(6).split('-').map(Number)
    return network.answer(start,end)
  }
  const self={registration:{scope},addEventListener(key,value){events[key]=value},clients:{claim:async()=>{}}}
  runInNewContext(readFileSync('src/workers/ranges.js','utf8'),{
    self,caches,fetch,Headers,Response,URL,settings:{...delivery,paths:[path],version:'a',maxRanges:3,trimRanges:1}
  })
  async function request(range,options={},url=file) {
    const waits=[]
    let result
    events.fetch({request:new Request(url,{headers:{range},...options}),waitUntil:job=>waits.push(job),respondWith:job=>{result=job}})
    const response=await result
    await Promise.all(waits)
    return response
  }
  return {file,request,caches,entries,network,deleted,name,events,get calls(){return calls}}
}

test('visited tile ranges replay with exact 206 bytes, validator and length, and evict oldest entries',async()=>{
  const w=worker()
  for(const n of [0,2,0]) {
    const r=await w.request('bytes='+n+'-'+(n+1))
    assert.equal(r.status,206)
    assert.equal(r.headers.get('ETag'),'"snapshot"')
    assert.equal(r.headers.get('Content-Range'),'bytes '+n+'-'+(n+1)+'/128')
    assert.deepEqual([...new Uint8Array(await r.arrayBuffer())],[n,n+1])
  }
  assert.equal(w.calls,2)
  for(const n of [4,6]) await w.request('bytes='+n+'-'+(n+1))
  assert.equal(w.entries.size,2)
  assert.equal((await w.request('bytes=4-5')).headers.get('content-length'),'2')
  assert.equal(w.calls,4)
  await w.request('bytes=0-1')
  assert.equal(w.calls,5)
  let activation
  w.events.activate({waitUntil:p=>{activation=p}})
  await activation
  assert.deepEqual(w.deleted,[w.name+'old'])
})

test('worker bypasses unrelated requests, unavailable storage, incomplete ranges and non-206 responses',async()=>{
  const w=worker(),r='bytes=0-1'
  for(const range of ['bytes=1-','bytes=4-2','bytes=0-1,10-12','bytes=0-9999999']) assert.equal(await w.request(range),undefined)
  assert.equal(await w.request(r,{},w.file+'?other'),undefined)
  assert.equal(await w.request(r,{cache:'reload'}),undefined)
  assert.equal(await w.request(r,{headers:{range:r,'If-Range':'"old"'}}),undefined)
  for(const res of [new Response('ok'),new Response('a',{status:206,headers:{'Content-Range':'bytes 0-1/5'}}),
    new Response('ab',{status:206,headers:{'Content-Range':'bytes 1-2/5'}}),
    new Response('ab',{status:206,headers:{'Content-Range':'bytes 0-1/5','Cache-Control':'private'}})]) {
    w.network.answer=()=>res
    assert.equal(await w.request(r),res)
  }
  assert.equal(w.entries.size,0)
  w.caches.open=()=>{throw Error('Denied')}
  w.network.answer=()=>new Response('normal network')
  assert.equal(await (await w.request(r)).text(),'normal network')
})

test('startup shader queue drains without blocking and releases fences on cancellation',()=>{
  let polls=0,live=0,compiled=0
  const gl={TIMEOUT_EXPIRED:1,fenceSync(){live++;return {}},deleteSync(){live--},flush(){},
    clientWaitSync(_f,_bits,delay){assert.equal(delay,0);return polls++?2:1}}
  const control=new AbortController(),canvas={getContext:()=>gl}
  const queue=compileQueue(canvas,control.signal)
  canvas.hydLinks.push(()=>compiled++)
  assert(queue.waiting())
  assert(queue.waiting())
  assert.equal(compiled,0)
  assert(queue.waiting())
  assert(!queue.waiting())
  assert.equal(compiled,1)
  canvas.hydLinks.push(()=>compiled++)
  queue.waiting()
  control.abort()
  assert.equal(live,0)
  assert.equal(canvas.hydLinks,undefined)
})

test('Vercel build, security and cache headers match the production assets',()=>{
  const config=JSON.parse(readFileSync('vercel.json','utf8'))
  assert.equal(config.framework,'vite')
  assert.equal(config.buildCommand,'npm run build')
  assert.equal(config.outputDirectory,'dist')
  const headers=path=>Object.fromEntries(config.headers
    .filter(rule=>new RegExp('^'+rule.source+'$').test(path))
    .flatMap(rule=>rule.headers.map(h=>[h.key,h.value])))
  for(const path of ['/','/index.html','/sw.js','/data/roads.bin','/assets/app-abcd.js']) {
    const h=headers(path)
    assert.equal(h['X-Content-Type-Options'],'nosniff')
    assert.equal(h['Referrer-Policy'],'strict-origin-when-cross-origin')
    assert.equal(h['Cache-Control'],path.startsWith('/assets/')?immutable:'no-cache')
  }
})

test('public tile URLs override every reader and rotate the cache by filename',async()=>{
  const v1='https://tiles.example.org/hyd-v1.pmtiles'
  const v2=v1.replace('v1','v2')
  const a=resolveTiles(v1,true,true),b=resolveTiles(v2,true,true)
  assert.deepEqual(a.paths,{city:v1,buildings:v1})
  assert.deepEqual(resolveTiles(' '+v2+' ',false,false).paths,b.paths)
  assert.notEqual(a.revision,b.revision)
  const w=worker(v2),range='bytes=2-3'
  assert.equal(await w.request(range,{},v1),undefined)
  for(let i=0;i<2;i++) assert.equal((await w.request(range)).status,206)
  assert.equal(w.calls,1)
  assert.deepEqual([...w.entries.keys()],[v2+'?range=2-3'])
})

test('missing or unsafe Vercel settings fail before publishing, local builds work offline',()=>{
  for(const value of [undefined,'','  ','./city.pmtiles','https://tiles.example.org/',
    'http://localhost:4190/x.pmtiles','https://user:password@example.org/x.pmtiles',
    'https://example.org/x.pmtiles?token=secret','https://example.org/x.pmtiles#frag']) {
    assert.throws(()=>resolveTiles(value,true,true),/VITE_PMTILES_URL/)
  }
  assert.deepEqual(resolveTiles('',false,false).paths,{city:'data/city.pmtiles',buildings:'data/buildings.pmtiles'})
  assert.match(resolveTiles(undefined,true,false).paths.city,/^data\/tiles\/[a-f0-9]{20}\/city\.pmtiles$/)
})
