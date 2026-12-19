import {setupAnalysis} from './analysis'
import type {Map as CityMap} from 'maplibre-gl'
import type {Directory} from '../core/features'
import {setupCamera} from './camera'
import {setupSearch} from './search'
import {setupDetails} from './details'
import {element} from './shell'

async function loadDirectory(signal:AbortSignal):Promise<Directory> {
  const response=await fetch(new URL('../../data/interaction.bin',import.meta.url),{signal})
  if(!response.ok || !response.body) throw Error('Road directory unavailable')
  return new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json()
}
export function setupInteractions(map:CityMap,signal:AbortSignal) {
  const details=setupDetails(map)
  setupAnalysis(map,details,signal)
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
  return {details,directory:loadDirectory(signal)}
}
