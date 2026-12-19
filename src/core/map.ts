import {compileQueue} from './compile'
import {preference,levelIndex,ratio} from './resolution'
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
import {readCamera} from '../utils/camera'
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
    pixelRatio:ratio(mobile,levelIndex(mobile,preference())),maxTileCacheSize:budget.tileCache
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
  const links=compileQueue(canvas,loading.signal)
  let loaded=false
  // Gate the common scheduler, including tile completions while hidden. Browsers
  // suspend any already queued animation frame. Resume with one fresh paint.
  const repaint=map.triggerRepaint
  map.triggerRepaint=()=>{if(!document.hidden) repaint.call(map)}
  document.addEventListener('visibilitychange',()=>{
    if(document.hidden) map.stop()
    else map.triggerRepaint()
  },{signal:loading.signal})
  let closeVisuals:(()=>void)|undefined
  const dispose=()=>{
    opening?.abort()
    loading.abort()
    mode.dispose()
    closeVisuals?.()
    map.triggerRepaint=repaint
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
    links.close()
    progress(100,'Map ready')
    performance.mark('hyd:map')
    if(import.meta.env.PROD && 'serviceWorker' in navigator) {
      void navigator.serviceWorker.register('./sw.js',{updateViaCache:'none'}).catch(()=>{
        // Restricted webviews and private windows can still use direct ranges.
        console.warn('Visited tile caching unavailable.')
      })
    }
    ui=import('../ui/interactions').then(module=>{
      if(!loading.signal.aborted) return module.setupInteractions(map,loading.signal,opening)
    }).catch(()=>{if(!loading.signal.aborted) fail('Map controls could not be loaded. Reload to retry.');return undefined})
  }
  // Release input only on an actual rendered frame with the center and most of
  // the initial tiles available. Peripheral tiles can finish in the background.
  function onFrame() {
    if(!ready && links.waiting()) {map.triggerRepaint();return}
    if(loaded || (centerLoaded && received.size>=budget.revealFraction*requested.size)) reveal()
    if(loaded) complete()
  }
  map.on('render',onFrame)
  map.once('load',()=>{
    loaded=true
    if(ready) complete()
    else map.triggerRepaint()
  })
  function complete() {
    map.off('render',onFrame)
    protocol.clear()
    performance.mark('hyd:complete')
    const {signal}=loading
    const flags=new URLSearchParams(location.search)
    const profiler=flags.get('debug')==='1'||['1','hitec'].includes(flags.get('profile')??'')?import('./profile'):undefined
    Promise.all([loadVisuals(),loadMesh(signal),ui,ui.then(api=>api?.directory),profiler]).then(([module,bytes,api,directory,metrics])=>{
      if(!signal.aborted && api && directory) {
        closeVisuals=module.install(map,mode,api.details,bytes,directory,metrics?.profile)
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
  }
  return dispose
}
