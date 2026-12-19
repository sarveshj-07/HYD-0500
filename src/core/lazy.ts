import type {Prepared} from '../workers/mesh'
import {timing} from './telemetry'
import {hud} from '../config.mjs'

// No worker or WebGL renderer is constructed while evaluating this module.
export const loadMap = () => import('./map')
export const loadVisuals = () => import('../layers/visuals')
export const openArchiveWorker = () => new Worker(new URL('../workers/archive.ts', import.meta.url), {
  type:'module', name:'hyd-pmtiles'
})

export async function loadMesh(signal:AbortSignal) {
  const response=await fetch(new URL('../../data/visual.bin',import.meta.url),{signal:AbortSignal.any([signal,AbortSignal.timeout(hud.requestMs)])})
  if(!response.ok || !response.body) throw Error('The local OSM mesh could not be loaded')
  const stream=response.body.pipeThrough(new DecompressionStream('gzip'))
  const bytes=await new Response(stream).arrayBuffer()
  signal.throwIfAborted()
  const start=performance.now()
  const worker=new Worker(new URL('../workers/mesh.ts',import.meta.url),{type:'module',name:'hyd-mesh'})
  const lifetime=AbortSignal.any([signal,AbortSignal.timeout(hud.requestMs)])
  try {
    const result=await new Promise<Prepared>((resolve,reject)=>{
      lifetime.onabort=()=>reject(lifetime.reason)
      worker.onmessage=({data})=>resolve(data)
      worker.onerror=()=>reject(Error('OSM mesh preparation failed'))
      worker.postMessage(bytes,[bytes])
    })
    timing('Mesh',performance.now()-start)
    return result
  } finally {
    lifetime.onabort=null
    worker.terminate()
  }
}
