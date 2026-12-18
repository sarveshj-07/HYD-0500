import {Map as MapLibreMap, MercatorCoordinate, addProtocol, removeProtocol, setWorkerUrl, setWorkerCount} from 'maplibre-gl'
import {loadVisuals,loadMesh} from './lazy'
import {setupDetails} from '../ui/details'
import {setupMode} from '../ui/mode'
import workerUrl from 'maplibre-gl/dist/maplibre-gl-csp-worker.js?url'
import type {archiveProtocol} from './archive'
import {bbox, camera, detail, performanceBudget as budget, zoom} from '../config.mjs'
import {addAtlas} from '../layers/atlas'
import {addPatterns} from '../layers/patterns'
import {baseStyle} from '../layers/base'
import {element,setupNavigation,homeCenter} from '../ui/shell'

type Progress = (amount:number,label:string)=>void
export function openMap(protocol:ReturnType<typeof archiveProtocol>,progress:Progress,fail:(message:string)=>void) {
  addProtocol('pmtiles',protocol.tile)
  setWorkerCount(budget.tileWorkers)
  setWorkerUrl(workerUrl)
  const bench=new URLSearchParams(location.search).get('profile')==='hitec'?detail.benchmark:null
  const map=new MapLibreMap({
    container:element('map'),style:baseStyle(protocol.url),canvasContextAttributes:{contextType:"webgl2"},maxBounds:bbox,
    center:bench?[...bench.center]:homeCenter(),zoom:bench?.zoom??camera.zoom,
    pitch:bench?.pitch??camera.pitch,bearing:bench?.bearing??camera.bearing,
    maxZoom:camera.maxZoom,minZoom:zoom.min,maxPitch:camera.maxPitch,bearingSnap:camera.northSnap,
    dragRotate:true,pitchWithRotate:true,touchPitch:true,touchZoomRotate:true,keyboard:true,
    attributionControl:false,renderWorldCopies:false,fadeDuration:0,
    pixelRatio:Math.min(window.devicePixelRatio,budget.pixelRatio),maxTileCacheSize:budget.tileCache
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
  const mode=setupMode()
  let details:ReturnType<typeof setupDetails>|undefined
  const loading=new AbortController()
  let closeVisuals:(()=>void)|undefined
  const dispose=()=>{
    loading.abort()
    mode.dispose()
    details?.dispose()
    closeVisuals?.()
    map.remove()
    removeProtocol('pmtiles')
  }
  map.on('error',event=>{
    console.error(event.error)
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
    setupNavigation(map)
    details=setupDetails(map)
    performance.mark('hyd:map')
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
    Promise.all([loadVisuals(),loadMesh(signal)]).then(([module,bytes])=>{
      if(!signal.aborted) closeVisuals=module.install(map,mode,details!,bytes)
    }).catch(error=>{
      if(signal.aborted) return
      console.error(error)
      mode.dispose()
      details?.failure()
      const controls=document.querySelector<HTMLElement>('.modes')!
      controls.textContent='Visual effects unavailable'
      controls.setAttribute('role','status')
      document.documentElement.dataset.mode='clean'
    })
  })
  return dispose
}
