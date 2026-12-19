import {hud} from '../config.mjs'
import {parseView} from '../utils/view'
import {setupShare} from './share'
import {setupSheet} from './sheet'
import {setupHud} from './hud'
import {intro} from './intro'
import {status,clearStatus} from './feedback'
import {setupAnalysis} from './analysis'
import type {Map as CityMap} from 'maplibre-gl'
import type {Directory} from '../core/features'
import {setupCamera} from './camera'
import {setupSearch} from './search'
import {setupDetails} from './details'
import {element} from './shell'

async function loadDirectory(signal:AbortSignal):Promise<Directory> {
  const response=await fetch(new URL('../../data/interaction.bin',import.meta.url),{signal:AbortSignal.any([signal,AbortSignal.timeout(hud.requestMs)])})
  if(!response.ok || !response.body) throw Error('Road directory unavailable')
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json()
}
export function setupInteractions(map:CityMap,signal:AbortSignal,opening?:AbortController) {
  const view=parseView(location.hash)
  element('controls-status').hidden=true
  setupHud(map,signal)
  setupSheet(signal)
  const details=setupDetails(map,view,!!opening,signal)
  setupAnalysis(map,details,signal,view)
  setupShare(map,details.scene,signal)
  const reveal=opening?intro(map,details,opening):undefined
  if(view.invalid) status('view','Some link settings were invalid. Using available map data.','error')
  status('visual','Loading 3D and feature details…')
  const tiles=()=>status('tiles','Loading map tiles…')
  const loaded=()=>{if(map.isSourceLoaded('city')) clearStatus('tiles')}
  map.on('sourcedataloading',tiles)
  map.on('sourcedata',loaded)
  map.on('idle',loaded)
  signal.addEventListener('abort',()=>{
    map.off('sourcedataloading',tiles);map.off('sourcedata',loaded);map.off('idle',loaded)
  })
  document.addEventListener('hyd:tile-error',()=>{
    clearStatus('tiles')
    status('tile-error','Some map data is unavailable. Move the map or reload to retry.','error')
  },{signal})
  function ready() {clearStatus('visual');reveal?.()}
  function failure() {
    clearStatus('visual')
    details.failure()
    element('metrics').textContent='3D and feature inspection unavailable. Reload to retry.'
    status('visual','3D and feature inspection unavailable. Reload to retry.','error')
  }
  // Opening another tool while Three is still loading supersedes a
  // pending shared selection, just as it would an existing feature card.
  document.addEventListener('hyd:tool',()=>{details.scene.selection=undefined},{signal})
  const camera=setupCamera(map,signal)
  const search=setupSearch(camera.fly,signal)
  signal.addEventListener('abort',details.dispose)
  document.addEventListener('keydown',event=>{
    if(event.defaultPrevented || event.ctrlKey || event.metaKey || event.altKey || document.querySelector('dialog[open]')) return
    const target=event.target as HTMLElement,key=event.key.toLowerCase()
    if(key==='escape') camera.stop()
    if(target.matches('input,select,textarea') || target.isContentEditable) return
    if(key==='/' || key==='b') search.focus(key==='b')
    else if(key==='l' || key==='i') {
      const button=element(key==='l'?'layers-button':'info-button')
      button.focus()
      button.click()
    } else if(/^[1-4]$/.test(key)) {
      search.close()
      camera.view(Number(key)-1)
    } else return
    event.preventDefault()
  },{signal})
  const directory=loadDirectory(signal)
  // The fetch can fail while the native map is still completing.
  void directory.catch(()=>{})
  return {details,directory,ready,failure}
}
