import {Network} from './network'
import type {queryIndex} from './queries'
import routes from '../../data/metro.json'
import type {Answer,Mode,Request,Result} from '../core/analysis'

const cache=new Map<string,Promise<Network>>()
let queries:Promise<ReturnType<typeof queryIndex>>|undefined
async function read(url:URL|string,compressed=true) {
  const res=await fetch(url)
  if(!res.ok || !res.body) throw Error('Analysis data unavailable. Check the local snapshot.')
  return compressed?new Response(res.body.pipeThrough(new DecompressionStream('gzip'))):res
}
function network(mode:Mode,url:string) {
  const key=mode==='drive'?'drive':'walk'
  let pending=cache.get(key)
  if(!pending) {
    const drive=key==='drive'
    pending=read(drive?url:new URL('../../data/walk.bin',import.meta.url),!drive)
      .then(res=>res.arrayBuffer()).then(bytes=>new Network(bytes,drive?[]:routes))
      .catch(error=>{cache.delete(key);throw error})
    cache.set(key,pending)
  }
  return pending
}

self.onmessage=async({data:{job,id,driveURL}}:MessageEvent<Request>)=>{
  const start=performance.now()
  let answer:Answer,ready=start
  const transfer:ArrayBuffer[]=[]
  try {
    if(job.type==='query') {
      queries??=Promise.all([read(new URL('../../data/query.bin',import.meta.url)).then(res=>res.json()),import('./queries')])
        .then(([data,module])=>module.queryIndex(data)).catch(error=>{queries=undefined;throw error})
      const run=await queries
      ready=performance.now()
      answer={type:'query',...run(job.criteria)}
      transfer.push(answer.centers.buffer as ArrayBuffer,answer.segments.buffer as ArrayBuffer)
    } else if(job.type==='agents') {
      const [drive,walk,{journeys}]=await Promise.all([network('drive',driveURL),network('walk',driveURL),import('./agents')])
      ready=performance.now()
      answer={type:'agents',...journeys(drive,walk,job.bounds,job.limit)}
      transfer.push(answer.paths.buffer as ArrayBuffer)
    } else {
      const g=await network(job.mode,driveURL)
      ready=performance.now()
      if(job.type==='route') {
        answer={type:'route',...g.route(job.points,job.fastest)}
        transfer.push(answer.segments.buffer as ArrayBuffer)
      } else if(job.type==='reach') {
        const {reach}=await import('./field')
        answer={type:'reach',...reach(g,job.center,job.mode==='metro')}
        transfer.push(answer.pixels.buffer as ArrayBuffer)
      } else answer=job
    }
  } catch(error) {answer={type:'error',message:error instanceof Error?error.message:String(error)}}
  self.postMessage({id,answer,load:ready-start,compute:performance.now()-ready} satisfies Result,{transfer})
}
