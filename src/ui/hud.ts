import type {Map as CityMap} from 'maplibre-gl'
import {camera,hud,style} from '../config.mjs'
import {element,homeCenter} from './shell'
import {altitudeFraction} from '../utils/overview.mjs'
import {setupMinimap} from './minimap'
import {clearFeedback,status} from './feedback'

function set(node:HTMLElement,value:string) {
  if(node.textContent!==value) node.textContent=value
}
export function setupHud(map:CityMap,signal:AbortSignal) {
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  const duration=()=>motion.matches?0:camera.duration
  const plus=element<HTMLButtonElement>('zin'),minus=element<HTMLButtonElement>('zout')
  const dial=document.querySelector<SVGSVGElement>('#dial')!
  const lat=element('lat'),lon=element('lon'),zoom=element('zoom'),pitch=element('pitch')
  const bearing=element('bearing'),fov=element('fov'),altitude=element('altitude'),meter=element('altimeter')
  const ruler=element('ruler'),distance=element('distance')
  const overview=setupMinimap(map,signal)
  meter.title='Altitude above map · logarithmic scale from '+hud.altitude[0]+' m to '+hud.altitude[1]/1000+' km'
  meter.setAttribute('aria-valuemin',String(hud.altitude[0]))
  meter.setAttribute('aria-valuemax',String(hud.altitude[1]))
  plus.onclick=()=>map.zoomTo(map.getZoom()+camera.zoomStep,{duration:duration()})
  minus.onclick=()=>map.zoomTo(map.getZoom()-camera.zoomStep,{duration:duration()})
  element('home').onclick=()=>map.easeTo({center:homeCenter(),pitch:camera.pitch,bearing:camera.bearing,
    zoom:camera.zoom,duration:duration()})
  element('north').onclick=()=>map.resetNorthPitch({duration:duration()})

  let last=-Infinity,timer=0,x=0,y=0
  function paint() {
    clearTimeout(timer);timer=0
    last=performance.now()
    const center=map.getCenter(),z=map.getZoom(),angle=map.getBearing()
    set(lat,center.lat.toFixed(style.shell.coordinateDigits)+'° N')
    set(lon,center.lng.toFixed(style.shell.coordinateDigits)+'° E')
    set(zoom,z.toFixed(2))
    set(pitch,Math.round(map.getPitch())+'°')
    set(bearing,String((Math.round(angle)+360)%360).padStart(3,'0')+'°')
    set(fov,map.getVerticalFieldOfView().toFixed(1)+'°')
    dial.style.transform='rotate('+(-angle)+'deg)'
    plus.disabled=z>=map.getMaxZoom()
    minus.disabled=z<=map.getMinZoom()
    // MapLibre's vertical position already accounts for FOV, pitch, local
    // metres per pixel and viewport height. Remove the target plane elevation.
    const metres=map.transform.getCameraAltitude()-map.getCameraTargetElevation()
    const label=metres>=1000?(metres/1000).toFixed(2)+' km':Math.round(metres)+' m'
    set(altitude,label)
    meter.style.setProperty('--level',altitudeFraction(metres)*100+'%')
    meter.setAttribute('aria-valuenow',String(Math.round(Math.max(hud.altitude[0],Math.min(hud.altitude[1],metres)))))
    meter.setAttribute('aria-valuetext',label)
    // Use the bar's actual row. A scale at screen centre misrepresents
    // distances near the camera when the view is tilted.
    const pixels=style.shell.scalePixels
    const m=map.unproject([x,y]).distanceTo(map.unproject([x+pixels,y]))
    const base=10**Math.floor(Math.log10(m))
    const length=base*(m>=5*base?5:m>=2*base?2:1)
    set(distance,length>=1000?length/1000+' km':length+' m')
    ruler.style.width=length/m*pixels+'px'
    overview()
  }
  function schedule() {
    if(timer) return
    const delay=hud.updateMs-(performance.now()-last)
    if(delay<=0) paint()
    else timer=window.setTimeout(paint,delay)
  }
  function resize() {
    const box=ruler.parentElement!.getBoundingClientRect(),view=map.getContainer().getBoundingClientRect()
    x=box.left-view.left
    y=box.bottom-view.top
    paint()
  }
  const observer=new ResizeObserver(resize)
  observer.observe(map.getContainer())
  observer.observe(ruler.parentElement!)
  map.on('move',schedule)
  map.on('moveend',paint)
  map.on('resize',resize)
  document.addEventListener('hyd:fullscreen-error',()=>status('screen','Fullscreen is unavailable in this browser.','error'),{signal})
  resize()
  signal.addEventListener('abort',()=>{
    map.off('move',schedule);map.off('moveend',paint);map.off('resize',resize)
    observer.disconnect()
    clearTimeout(timer)
    clearFeedback()
  })
}
