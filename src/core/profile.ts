import {debug} from './telemetry'
import {debugPanel} from '../ui/debug'
import type {Map as CityMap} from 'maplibre-gl'
import type {Metrics} from '../layers/buildings'
import {drawCounts} from './draws'
import {visual,detail} from '../config.mjs'

const {samples,pending,warmup}=visual.profile

function stats(list:number[]) {
  const sorted=[...list].sort((a,b)=>a-b)
  const quantile=(q:number)=>sorted[Math.ceil(sorted.length*q)-1]??null
  return {n:list.length,medianMs:quantile(.5),p95Ms:quantile(.95)}
}

// Opt in with ?profile=1. Query once per pass, never wait for the GPU or
// read back pixels. A clock discontinuity invalidates every outstanding query.
export function profile(gl:WebGL2RenderingContext,map:CityMap) {
  const counts=drawCounts(gl,map)
  let buildings:Metrics|undefined
  const remove=debug?debugPanel(map,counts,()=>buildings):undefined
  const ext=new URLSearchParams(location.search).has('profile')?gl.getExtension('EXT_disjoint_timer_query_webgl2'):null
  const info=gl.getExtension('WEBGL_debug_renderer_info')
  const renderer=gl.getParameter(info?.UNMASKED_RENDERER_WEBGL??gl.RENDERER) as string
  const queue:{name:string,q:WebGLQuery}[]=[]
  const times=new Map<string,number[]>()
  const frames:number[]=[]
  let disjoint=0,last=0,count=0
  const drain=()=>{
    for(const {q} of queue) gl.deleteQuery(q)
    queue.length=0
  }
  function record(values:number[],value:number) {
    if(values.length>=samples) values.shift()
    values.push(value)
  }
  const api={
    hitec() {
      const {center,zoom,pitch,bearing}=detail.benchmark
      map.jumpTo({center:[...center],zoom,pitch,bearing})
    },
    position(center:[number,number],zoom:number,pitch:number,bearing:number) {map.jumpTo({center,zoom,pitch,bearing})},
    reset() {
      drain()
      frames.length=0
      times.clear()
      last=count=disjoint=0
    },
    report() {
      const elapsed=frames.reduce((sum,v)=>sum+v,0)
      return {renderer,submitted:{...counts.frame},buildings:buildings?{...buildings}:undefined,timer:Boolean(ext),disjoint,width:gl.drawingBufferWidth,height:gl.drawingBufferHeight,
        fps:elapsed?1000*frames.length/elapsed:null,frame:stats(frames),
        effects:Object.fromEntries([...times].map(([name,list])=>[name,stats(list)]))}
    }
  }
  Object.assign(window,{hydProfile:api})
  return {
    counts,
    buildings(values:Metrics) {buildings=values},
    frame(now:number,continuous:boolean) {
      if(continuous && last && count++>=warmup) record(frames,now-last)
      last=continuous?now:0
      if(!ext || !queue.length) return
      if(gl.getParameter(ext.GPU_DISJOINT_EXT)) {
        disjoint++
        drain()
        return
      }
      while(queue.length && gl.getQueryParameter(queue[0]!.q,gl.QUERY_RESULT_AVAILABLE)) {
        const {name,q}=queue.shift()!
        const ms=Number(gl.getQueryParameter(q,gl.QUERY_RESULT))/1e6
        gl.deleteQuery(q)
        if(!times.has(name)) times.set(name,[])
        record(times.get(name)!,ms)
      }
    },
    start(name:string) {
      if(!ext || queue.length>=pending) return false
      const q=gl.createQuery()
      if(!q) return false
      gl.beginQuery(ext.TIME_ELAPSED_EXT,q)
      queue.push({name,q})
      return true
    },
    end() {gl.endQuery(ext.TIME_ELAPSED_EXT)},
    dispose() {remove?.();counts.dispose();drain(); Reflect.deleteProperty(window,'hydProfile')}
  }
}
