import {element} from './shell'

export function setupMode() {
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
  }
  function system() {update(!preference.matches && saved!=='clean')}
  function choose(enabled:boolean) {
    if(active===enabled) return
    saved=enabled?'cinematic':'clean'
    try {localStorage.setItem(key,saved)} catch { /* The choice still applies in this tab. */ }
    update(enabled)
  }
  system()
  preference.addEventListener('change',system)
  cinematic.onclick=()=>choose(true)
  clean.onclick=()=>choose(false)
  return {
    connect(listener:typeof notify) {notify=listener; notify(active)},
    dispose() {
      preference.removeEventListener('change',system)
      cinematic.onclick=clean.onclick=null
    }
  }
}
