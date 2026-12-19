import {timing} from './telemetry.ts'
import {analysis,hud} from '../config.mjs'
import type {Job,Request,Result} from './analysis'

type Channel='map'|'traffic'|'warm'
type Pending={id:number,job:Job,receive:(result:Result,elapsed:number)=>void,start:number}

// Allow at most one in-flight request and one replaceable request per consumer.
// Repeated placement, camera movements and mode changes cannot build an
// unbounded worker queue or replace the current overlay with a stale answer.
export function compute(signal:AbortSignal) {
  const pending=new Map<Channel,Pending>()
  const posted=new Map<Channel,number>()
  const driveURL=new URL(analysis.graph.driveFile,document.baseURI).href
  const timeouts=new Map<Channel,number>()
  let worker:Worker|undefined,serial=0,idle=0
  function release() {
    clearTimeout(idle)
    worker?.terminate()
    worker=undefined
    for(const timer of timeouts.values()) clearTimeout(timer)
    timeouts.clear()
    pending.clear()
    posted.clear()
  }
  signal.addEventListener('abort',release)
  function failed(message:string) {
    const jobs=[...pending.values()]
    release()
    for(const {id,receive} of jobs) receive({id,load:0,compute:0,answer:{type:'error',message}},0)
  }
  function post(channel:Channel,task:Pending) {
    timeouts.set(channel,window.setTimeout(()=>failed('Analysis timed out. Retry to reload the local data.'),hud.requestMs))
    posted.set(channel,task.id)
    worker!.postMessage({job:task.job,id:task.id,driveURL} satisfies Request)
  }
  function send(channel:Channel,job:Job,receive:Pending['receive']) {
    clearTimeout(idle)
    const task={id:++serial,job,receive,start:performance.now()}
    pending.set(channel,task)
    if(!worker) {
      try {worker=new Worker(new URL('../workers/analysis.ts',import.meta.url),{type:'module',name:'hyd-analysis'})}
      catch {failed('Analysis unavailable. Reopen the tool to retry.');return}
      worker.onmessage=({data}:MessageEvent<Result>)=>{
        for(const [key,id] of posted) if(id===data.id) {
          clearTimeout(timeouts.get(key))
          timeouts.delete(key)
          posted.delete(key)
          const task=pending.get(key)
          if(task?.id===id) {
            timing('Analysis',data.compute)
            timing('Data load',data.load)
            pending.delete(key)
            task.receive(data,performance.now()-task.start)
          } else if(task) post(key,task)
          break
        }
        if(!posted.size) idle=window.setTimeout(release,analysis.graph.idleMs)
      }
      worker.onerror=()=>failed('Analysis worker failed. Retry to reload.')
    }
    if(!posted.has(channel)) post(channel,task)
  }
  return {send,cancel:(channel:Channel)=>pending.delete(channel)}
}
export type Client=ReturnType<typeof compute>
