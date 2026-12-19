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
  return new Response(stream).arrayBuffer()
}
