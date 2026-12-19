import type {Map as CityMap} from 'maplibre-gl'
import {hud} from '../config.mjs'
import type {Scene} from '../core/analysis'
import {encodeView,groups} from '../utils/view'
import {element} from './shell'
import {clearStatus,status} from './feedback'

export function setupShare(map:CityMap,scene:Scene,signal:AbortSignal) {
  const share=element<HTMLButtonElement>('share'),dialog=element<HTMLDialogElement>('share-dialog')
  const input=element<HTMLInputElement>('share-url'),windows=element<HTMLSelectElement>('windows')
  const layers=groups.map(key=>[element<HTMLInputElement>('show-'+key),element<HTMLInputElement>('alpha-'+key)] as const)
  let timer=0
  function save() {
    clearTimeout(timer)
    timer=0
    const cam={center:map.getCenter().toArray(),zoom:map.getZoom(),bearing:map.getBearing(),pitch:map.getPitch()}
    const hash=encodeView(cam,{
      minute:scene.solar.minutes,windows:windows.value,playing:scene.playing,
      layers:layers.map(([a,b])=>({enabled:a.checked,opacity:b.valueAsNumber})),
      selection:scene.selection,overlay:scene.job
    },document.documentElement.dataset.mode==='cinematic')
    const url=new URL(location.href)
    url.hash=hash
    if(url.hash!==location.hash) {
      try {history.replaceState(history.state,'',url)}
      catch {status('address','Could not update the address bar. Share still works.','error')}
    }
    return url
  }
  function schedule() {
    if(!timer) timer=window.setTimeout(save,hud.shareDelay)
  }
  share.disabled=false
  share.onclick=async()=>{
    const url=save()
    url.searchParams.delete('profile')
    url.searchParams.delete('debug')
    share.disabled=true
    share.setAttribute('aria-busy','true')
    status('share','Copying link…')
    try {
      await navigator.clipboard.writeText(url.href)
      if(!signal.aborted) status('share','Map link copied','ok')
    } catch {
      clearStatus('share')
      if(!signal.aborted) {
        input.value=url.href
        dialog.showModal()
        input.select()
      }
    } finally {
      share.disabled=false
      share.removeAttribute('aria-busy')
    }
  }
  input.onclick=()=>input.select()
  map.on('moveend',schedule)
  document.addEventListener('hyd:tool',schedule,{signal})
  document.addEventListener('hyd:view',schedule,{signal})
  document.addEventListener('input',e=>{
    if((e.target as HTMLElement).closest('#layers-panel,#time-settings')) schedule()
  },{signal})
  // replaceState does not fire hashchange. A pasted same-document link or
  // history navigation should start a fresh restore, including worker jobs.
  window.addEventListener('hashchange',()=>location.reload(),{signal})
  signal.addEventListener('abort',()=>{clearTimeout(timer);map.off('moveend',schedule)})
}
