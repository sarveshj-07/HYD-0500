import {camera, palette, style} from '../config.mjs'

export function element<T extends HTMLElement=HTMLElement>(id:string):T {
  const node=document.getElementById(id)
  if (!node) throw new Error('Missing element '+id)
  return node as T
}

export function setDrawer(name?:'layers'|'info') {
  if(name==='info') document.dispatchEvent(new Event('hyd:sheet'))
  for(const key of ['layers','info']) {
    element(key+'-button').setAttribute('aria-expanded',String(key===name))
    element(key+'-panel').hidden=key!==name
  }
}

export function setupShell() {
  const root=document.documentElement
  for (const [token,value] of Object.entries(palette)) root.style.setProperty('--'+token,value)
  root.style.setProperty('--splash-grid',style.grid+'px')
  root.style.setProperty('--scale-width',style.shell.scalePixels+'px')
  const time=element('time')
  const formatter=new Intl.DateTimeFormat('en-GB',{timeZone:style.shell.clockZone,timeStyle:'medium',hourCycle:'h23'})
  const tick=()=>{time.textContent=formatter.format(new Date())}
  tick()
  const timer=window.setInterval(tick,1000)
  const dialog=element<HTMLDialogElement>('help')
  const shortcuts=element('shortcuts')
  shortcuts.onclick=()=>dialog.showModal()
  element('close').onclick=()=>dialog.close()
  dialog.onclick=e=>{
    if (e.target!==dialog) return
    const rect=dialog.getBoundingClientRect()
    if (e.clientX<rect.left || e.clientX>rect.right || e.clientY<rect.top || e.clientY>rect.bottom) dialog.close()
  }

  const full=element('fullscreen')
  full.hidden=!document.fullscreenEnabled
  full.onclick=async()=>{
    full.setAttribute('aria-busy','true')
    full.setAttribute('disabled','')
    try {
      if (document.fullscreenElement) await document.exitFullscreen()
      else await root.requestFullscreen()
    } catch {
      element('notice').textContent='Fullscreen unavailable in this browser'
      document.dispatchEvent(new Event('hyd:fullscreen-error'))
    } finally {full.removeAttribute('aria-busy');full.removeAttribute('disabled')}
  }
  const events=new AbortController()
  const {signal}=events
  document.addEventListener('fullscreenchange',()=>{
    const active=Boolean(document.fullscreenElement)
    full.querySelector('use')?.setAttribute('href',active?'#shrink':'#expand')
    full.title=active?'Exit fullscreen':'Enter fullscreen'
    full.setAttribute('aria-label',full.title)
  },{signal})

  for(const name of ['layers','info'] as const) {
    const button=element(name+'-button')
    button.onclick=()=>setDrawer(button.getAttribute('aria-expanded')==='true'?undefined:name)
  }
  document.addEventListener('pointerdown',e=>{
    if (!(e.target as Element).closest('.drawer')) setDrawer()
  },{signal})
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || document.querySelector('dialog[open]')) return
    const target=e.target as HTMLElement
    if(e.key==='Escape') {
      target.closest('.drawer')?.querySelector<HTMLElement>('.toggle')?.focus()
      setDrawer()
    }
    if(target.matches('input,textarea,select') || target.isContentEditable) return
    if(e.key==='?') dialog.showModal()
    if(e.key==='Home') {
      e.preventDefault()
      element('home').click()
    }
  },{signal})
  return ()=>{events.abort();window.clearInterval(timer)}
}

export function homeCenter():[number,number] {
  return [innerWidth<camera.compactWidth?camera.compactLongitude:camera.longitude,camera.latitude]
}
