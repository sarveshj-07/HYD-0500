import {hud} from '../config.mjs'
import {element} from './shell'

export function setupMode(linked?:string|null) {
  const mobile=matchMedia('(max-width:'+hud.compact+'px), (pointer:coarse)')
  const preference=matchMedia('(prefers-reduced-motion: reduce)')
  const key='hyd.visual'
  const cinematic=element('cinematic'),clean=element('clean')
  let saved:string|null=null
  try {saved=localStorage.getItem(key)} catch { /* Storage is optional. */ }
  let active=false
  let notify:(enabled:boolean)=>void=()=>{}
  function update(enabled:boolean) {
    active=enabled
    document.documentElement.dataset.mode=enabled?'cinematic':'clean'
    cinematic.setAttribute('aria-pressed',String(enabled))
    clean.setAttribute('aria-pressed',String(!enabled))
    notify(enabled)
    document.dispatchEvent(new Event('hyd:view'))
  }
  function system() {
    const requested=linked!=null?linked==='1':saved!==null?saved==='cinematic':!mobile.matches
    update(!preference.matches && requested)
  }
  function choose(enabled:boolean) {
    if(active===enabled) return
    linked=undefined
    saved=enabled?'cinematic':'clean'
    try {localStorage.setItem(key,saved)} catch { /* The choice still applies in this tab. */ }
    update(enabled)
  }
  system()
  preference.addEventListener('change',system)
  mobile.addEventListener('change',system)
  cinematic.onclick=()=>choose(true)
  clean.onclick=()=>choose(false)
  return {
    connect(listener:typeof notify) {notify=listener; notify(active)},
    dispose() {
      mobile.removeEventListener('change',system)
      preference.removeEventListener('change',system)
      cinematic.onclick=clean.onclick=null
    }
  }
}
