import {Map as MapLibreMap, MercatorCoordinate, addProtocol, removeProtocol, setWorkerUrl, setWorkerCount} from 'maplibre-gl'
import {loadVisuals,loadMesh} from './lazy'
import type {setupInteractions} from '../ui/interactions'
import {setupMode} from '../ui/mode'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-csp-worker.js?url'
import type {archiveProtocol} from './archive'
import {bbox, camera, detail, hud, performanceBudget as budget, zoom} from '../config.mjs'
import {addAtlas} from '../layers/atlas'
import {addPatterns} from '../layers/patterns'
import {baseStyle} from '../layers/base'
import {readCamera} from '../utils/view'
import {element,homeCenter} from '../ui/shell'

type Progress = (amount:number,label:string)=>void
export function openMap(protocol:ReturnType<typeof archiveProtocol>,progress:Progress,fail:(message:string)=>void) {
  addProtocol('pmtiles',protocol.tile)
  setWorkerCount(budget.tileWorkers)
  setWorkerUrl(workerUrl)
  const bench=new URLSearchParams(location.search).get('profile')==='hitec'?detail.benchmark:null
  const params=new URLSearchParams(location.hash.length<=hud.maxLink?location.hash.slice(1):'')
  const linked=readCamera(params)
  const mode=setupMode(linked?params.get('fx'):undefined)
  const mobile=matchMedia('(max-width:'+hud.compact+'px), (pointer:coarse)').matches
  const opening=!location.hash && !new URLSearchParams(location.search).has('profile') &&
    !mobile && document.documentElement.dataset.mode==='cinematic'?new AbortController():undefined
  if(opening) for(const kind of ['pointerdown','wheel','keydown','touchstart'])
    window.addEventListener(kind,()=>opening.abort(),{capture:true,passive:true,signal:opening.signal})
  const map=new MapLibreMap({
    container:element('map'),style:baseStyle(protocol.url,opening?hud.intro.dim:1),canvasContextAttributes:{contextType:"webgl2"},maxBounds:bbox,
    center:linked?.center??(bench?[...bench.center]:homeCenter()),zoom:linked?.zoom??bench?.zoom??camera.zoom,
    pitch:linked?.pitch??bench?.pitch??camera.pitch,bearing:linked?.bearing??bench?.bearing??camera.bearing,
    maxZoom:camera.maxZoom,minZoom:zoom.min,maxPitch:camera.maxPitch,bearingSnap:camera.northSnap,
    dragRotate:true,pitchWithRotate:true,touchPitch:true,touchZoomRotate:true,keyboard:true,
    attributionControl:false,renderWorldCopies:false,fadeDuration:0,
    pixelRatio:Math.min(window.devicePixelRatio,mobile?hud.mobilePixelRatio:budget.pixelRatio),maxTileCacheSize:budget.tileCache
  })
  map.once('style.load',()=>{addPatterns(map);addAtlas(map)})
  const canvas=map.getCanvas()
  canvas.setAttribute('aria-label','Hyderabad map. Use arrow keys to pan and Shift with arrow keys to rotate or tilt.')
  canvas.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown ArrowLeft ArrowRight Home')
  let ready=false
  const center=MercatorCoordinate.fromLngLat(map.getCenter())
  let centerLoaded=false
  const requested=new Set<string>()
  const received=new Set<string>()
  let ui:Promise<ReturnType<typeof setupInteractions>|undefined>
  const loading=new AbortController()
  let closeVisuals:(()=>void)|undefined
  const dispose=()=>{
    opening?.abort()
    loading.abort()
    mode.dispose()
    closeVisuals?.()
    map.remove()
    removeProtocol('pmtiles')
  }
  map.on('error',event=>{
    console.error(event.error)
    if(ready) document.dispatchEvent(new Event('hyd:tile-error'))
    if (!ready) fail('The city map could not be loaded. Check that the data files are available and the host accepts byte ranges.')
  })
  map.on('webglcontextlost',()=>fail('The browser lost its graphics context. Reload to reconnect to WebGL.'))
  map.on('sourcedataloading',event=>{
    if(!ready && event.sourceId==='city' && event.tile) requested.add(event.tile.tileID.key)
  })
  map.on('sourcedata',event=>{
    if(ready || event.sourceId!=='city') return
    if (event.sourceDataType==='metadata') progress(55,'Reading Hyderabad tiles')
    if (event.tile) {
      const {x,y,z}=event.tile.tileID.canonical
      // A tile at level z spans 1 / 2^z of the normalized Mercator world.
      if (x===Math.floor(center.x*2**z) && y===Math.floor(center.y*2**z)) centerLoaded=true
      received.add(event.tile.tileID.key)
      progress(55+Math.round(40*received.size/Math.max(requested.size,received.size)),'Drawing the map')
    }
  })
  function reveal() {
    if (ready) return
    ready=true
    map.off('render',onFrame)
    progress(100,'Map ready')
    performance.mark('hyd:map')
    ui=import('../ui/interactions').then(module=>{
      if(!loading.signal.aborted) return module.setupInteractions(map,loading.signal,opening)
    }).catch(()=>{if(!loading.signal.aborted) fail('Map controls could not be loaded. Reload to retry.');return undefined})
  }
  // Release input only on an actual rendered frame with the center and most of
  // the initial tiles available. Peripheral tiles can finish in the background.
  function onFrame() {
    if(centerLoaded && received.size>=budget.revealFraction*requested.size) reveal()
  }
  map.on('render',onFrame)
  map.once('load',()=>{
    reveal()
    protocol.clear()
    performance.mark('hyd:complete')
    const {signal}=loading
    Promise.all([loadVisuals(),loadMesh(signal),ui,ui.then(api=>api?.directory)]).then(([module,bytes,api,directory])=>{
      if(!signal.aborted && api && directory) {
        closeVisuals=module.install(map,mode,api.details,bytes,directory)
        api.ready()
      }
    }).catch(error=>{
      if(signal.aborted) return
      console.error(error)
      mode.dispose()
      opening?.abort()
      void ui.then(api=>api?.failure())
      const controls=document.querySelector<HTMLElement>('.modes')!
      controls.textContent='Visual effects unavailable'
      controls.setAttribute('role','status')
      document.documentElement.dataset.mode='clean'
    })
  })
  return dispose
}
