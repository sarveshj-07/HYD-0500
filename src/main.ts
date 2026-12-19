import {loadMap} from './core/lazy'
import {archiveProtocol} from './core/archive'
import {element, homeCenter, setupShell} from './ui/shell'
import {performanceBudget, style, hud} from './config.mjs'

const closeShell=setupShell()
const splash=element('splash')
const viewport=element('viewport')
const progress=element<HTMLProgressElement>('progress')
const message=element('message')
const problem=element('problem')
const overlays=element('overlays')
const archive=archiveProtocol(new URL(hud.cityArchive,document.baseURI).href)
const unsupported='This map needs WebGL 2. Enable graphics acceleration in your browser or open the map on a supported device.'
let failed=false
let dispose:(()=>void)|undefined
const timeout=window.setTimeout(()=>fail('The map took too long to respond. Check your connection and try again.'),performanceBudget.loadTimeout)

function fail(reason:string) {
  if (failed) return
  failed=true
  window.clearTimeout(timeout)
  splash.getAnimations().forEach(animation=>animation.cancel())
  viewport.setAttribute('aria-busy','false')
  overlays.hidden=true
  splash.hidden=false
  splash.style.pointerEvents='auto'
  message.textContent=reason===unsupported?'WebGL 2 is unavailable':'Map unavailable'
  progress.parentElement!.hidden=true
  problem.textContent=reason
  problem.hidden=false
  const retry=element('retry')
  retry.hidden=false
  retry.onclick=()=>location.reload()
  // Let MapLibre finish dispatching the error before destroying the event source.
  queueMicrotask(()=>{dispose?.(); dispose=undefined; archive.stop()})
}

function report(value:number,label:string) {
  if (failed || value<progress.value) return
  message.textContent=label
  progress.value=value
  element('percent').textContent=value+'%'
  if (value===100) {
    window.clearTimeout(timeout)
    viewport.setAttribute('aria-busy','false')
    overlays.hidden=false
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) splash.hidden=true
    else {
      const fade=splash.animate([{opacity:1},{opacity:0}],style.shell.progressFade)
      fade.onfinish=()=>{splash.hidden=true}
      splash.style.pointerEvents='none'
    }
  }
}

async function start() {
  if (!window.WebGL2RenderingContext) return fail(unsupported)
  report(15,'Loading map engine')
  const engine=loadMap()
  if(!location.hash && new URLSearchParams(location.search).get('profile')!=='hitec') archive.warm(homeCenter(),viewport.clientWidth,viewport.clientHeight)
  const {openMap}=await engine
  if (failed) return
  report(40,'Opening city archive')
  dispose=openMap(archive,report,fail)
}
start().catch(error=>{
  if (/webgl/i.test(String(error))) return fail(unsupported)
  console.error(error)
  fail('The map engine could not start. Reload the page and check your connection.')
})
window.addEventListener('pagehide',event=>{
  if (event.persisted) return
  window.clearTimeout(timeout)
  dispose?.()
  archive.stop()
  closeShell()
})

// Shared map URLs can contain route endpoints and selections. Count the page
// without sending the query string or the map state stored in the fragment.
if (import.meta.env.HYD_ANALYTICS) {
  void import('@vercel/analytics').then(({inject})=>inject({
    mode:'production',
    beforeSend:event=>({...event,url:location.origin+location.pathname})
  })).catch(()=>{ /* Analytics blockers must never interrupt the map. */ })
}
