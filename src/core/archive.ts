import {timing} from './telemetry'
import type {AddProtocolAction} from 'maplibre-gl'
import type {Request, Reply} from '../workers/messages'
import {openArchiveWorker} from './lazy'
import {camera,performanceBudget,hud} from '../config.mjs'

export function archiveProtocol(url:string) {
  let worker: Worker | undefined
  let serial = 0
  const pending = new Map<number, (reply:Reply) => void>()
  const send = (request: Request) => worker?.postMessage(request)
  function stop(message = 'Map closed') {
    worker?.terminate()
    worker = undefined
    for (const [id, finish] of pending) finish({id,error:message})
    pending.clear()
  }
  function connect() {
    if (!worker) {
      worker = openArchiveWorker()
      worker.onmessage = ({data}:MessageEvent<Reply>)=>pending.get(data.id)?.(data)
      worker.onerror = event => stop(event.message || 'Could not start the PMTiles reader')
    }
  }
  function warm([lng,lat]:[number,number],width:number,height:number) {
    connect()
    // Web Mercator in XYZ tile units. Prefetch only the inner part of the north-up
    // starting viewport. MapLibre decides the exact visible cover once initialized.
    const z=Math.floor(camera.zoom)
    const count=2**z
    const x=(lng+180)/360*count
    const y=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*count/2
    const radius=performanceBudget.warmRadius/(512*2**(camera.zoom-z))
    const keys:string[]=[]
    for(let i=Math.floor(x-width*radius);i<=x+width*radius;i++)
      for(let j=Math.floor(y-height*radius);j<=y+height*radius;j++)
        keys.push('pmtiles://'+url+'/'+z+'/'+i+'/'+j)
    send({warm:keys.slice(0,performanceBudget.warmTiles)})
  }
  const tile:AddProtocolAction = ({url,type}, {signal}) => new Promise((resolve,reject)=>{
    signal.throwIfAborted()
    connect()
    const id = serial++, sent=performance.now()
    const timeout=window.setTimeout(()=>{
      pending.delete(id)
      signal.removeEventListener('abort',cancel)
      send({id,cancel:true})
      reject(Error('Tile request timed out'))
    },hud.requestMs)
    const cancel = () => {
      clearTimeout(timeout)
      pending.delete(id)
      send({id,cancel:true})
      reject(signal.reason)
    }
    pending.set(id,reply=>{
      timing('City',performance.now()-sent)
      clearTimeout(timeout)
      pending.delete(id)
      signal.removeEventListener('abort',cancel)
      if ('error' in reply) reject(new Error(reply.error))
      else resolve({data:reply.data})
    })
    signal.addEventListener('abort',cancel,{once:true})
    send({id,url,header:type === 'json'})
  })
  return {url,tile,stop,warm,clear:()=>send({warm:[]})}
}
