import type {Map as CityMap} from 'maplibre-gl'
import {camera, palette, style} from '../config.mjs'

export function element<T extends HTMLElement=HTMLElement>(id:string):T {
  const node=document.getElementById(id)
  if (!node) throw new Error('Missing element '+id)
  return node as T
}

export function setDrawer(name?:'layers'|'info') {
  for(const key of ['layers','info']) {
    element(key+'-button').setAttribute('aria-expanded',String(key===name))
    element(key+'-panel').hidden=key!==name
  }
}

export function setupShell() {
  const root=document.documentElement
  for (const [token,value] of Object.entries(palette)) root.style.setProperty('--'+token,value)
  root.style.setProperty('--splash-grid',style.grid+'px')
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
    if (document.fullscreenElement) await document.exitFullscreen()
    else await root.requestFullscreen()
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

const coordinate = (n:number) => n.toFixed(style.shell.coordinateDigits)+'°'
const set = (node:HTMLElement,text:string) => { if (node.textContent!==text) node.textContent=text }

export function homeCenter():[number,number] {
  return [innerWidth<camera.compactWidth?camera.compactLongitude:camera.longitude,camera.latitude]
}

export function setupNavigation(map:CityMap) {
  const motion=window.matchMedia('(prefers-reduced-motion: reduce)')
  const duration=()=>motion.matches ? 0 : camera.duration
  const zoomIn=element<HTMLButtonElement>('zin')
  const zoomOut=element<HTMLButtonElement>('zout')
  const compass=document.querySelector<SVGSVGElement>('#dial')!
  const lat=element('lat'),lon=element('lon'),zoom=element('zoom'),pitch=element('pitch'),bearing=element('bearing')
  const ruler=element('ruler'), distance=element('distance')
  zoomIn.onclick=()=>map.zoomTo(map.getZoom()+camera.zoomStep,{duration:duration()})
  zoomOut.onclick=()=>map.zoomTo(map.getZoom()-camera.zoomStep,{duration:duration()})
  element('home').onclick=()=>map.easeTo({
    center:homeCenter(),pitch:camera.pitch,bearing:camera.bearing,
    zoom:camera.zoom,duration:duration()
  })
  element('north').onclick=()=>map.resetNorthPitch({duration:duration()})
  // The ruler is anchored to the viewport. Cache its row at layout changes to
  // avoid forcing layout in the middle of every camera move.
  let rulerY=0
  function measure() {
    rulerY=ruler.getBoundingClientRect().bottom-map.getContainer().getBoundingClientRect().top
    update()
  }
  function update() {
    const position=map.getCenter()
    set(lat,coordinate(position.lat)+' N')
    set(lon,coordinate(position.lng)+' E')
    set(zoom,map.getZoom().toFixed(2))
    set(pitch,Math.round(map.getPitch())+'°')
    set(bearing,String((Math.round(map.getBearing())+360)%360).padStart(3,'0')+'°')
    compass.style.transform='rotate('+(-map.getBearing())+'deg)'
    zoomIn.disabled=map.getZoom()>=map.getMaxZoom()
    zoomOut.disabled=map.getZoom()<=map.getMinZoom()
    // Sample the ground at the ruler's row so perspective and bearing are included.
    const pixels=style.shell.scalePixels
    const meters=map.unproject([0,rulerY]).distanceTo(map.unproject([pixels,rulerY]))
    const power=10**Math.floor(Math.log10(meters))
    const length=power*(meters>=5*power?5:meters>=2*power?2:1)
    set(distance,length>=1000?length/1000+' km':length+' m')
    ruler.style.width=(length/meters)*pixels+'px'
  }
  map.on('move',update)
  map.on('resize',measure)
  measure()
}
