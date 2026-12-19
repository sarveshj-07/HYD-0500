import {analysis} from '../config.mjs'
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
  let worker:Worker|undefined,serial=0,idle=0
  function release() {
    clearTimeout(idle)
    worker?.terminate()
    worker=undefined
    pending.clear()
    posted.clear()
  }
  signal.addEventListener('abort',release)
  function post(channel:Channel,task:Pending) {
    posted.set(channel,task.id)
    worker!.postMessage({job:task.job,id:task.id,driveURL} satisfies Request)
  }
  function send(channel:Channel,job:Job,receive:Pending['receive']) {
    clearTimeout(idle)
    if(!worker) {
      worker=new Worker(new URL('../workers/analysis.ts',import.meta.url),{type:'module',name:'hyd-analysis'})
      worker.onmessage=({data}:MessageEvent<Result>)=>{
        for(const [key,id] of posted) if(id===data.id) {
          posted.delete(key)
          const task=pending.get(key)
          if(task?.id===id) {
            pending.delete(key)
            task.receive(data,performance.now()-task.start)
          } else if(task) post(key,task)
          break
        }
        if(!posted.size) idle=window.setTimeout(release,analysis.graph.idleMs)
      }
      worker.onerror=()=>{
        const failed=[...pending.values()]
        release()
        for(const {id,receive} of failed)
          receive({id,load:0,compute:0,answer:{type:'error',message:'Analysis worker failed. Retry to reload.'}},0)
      }
    }
    const task={id:++serial,job,receive,start:performance.now()}
    pending.set(channel,task)
    if(!posted.has(channel)) post(channel,task)
  }
  return {send,cancel:(channel:Channel)=>pending.delete(channel)}
}
export type Client=ReturnType<typeof compute>
