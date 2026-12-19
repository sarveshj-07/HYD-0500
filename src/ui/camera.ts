import type {Map as CityMap} from 'maplibre-gl'
import type {Place} from '../core/features'
import {interaction} from '../config.mjs'
import {element,setDrawer} from './shell'

export function setupCamera(map:CityMap,signal:AbortSignal) {
  const cfg=interaction.views
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const buttons=element('views').querySelectorAll('button')
  let orbit=false,leg=0
  const draw=(active:number)=>buttons.forEach((b,i)=>b.setAttribute('aria-pressed',String(i===active)))
  function stop() {
    if(!orbit) return
    orbit=false
    cancelAnimationFrame(leg)
    map.stop()
    draw(-1)
  }
  function rotate() {
    if(!orbit) return
    // Bounded bearing increments cross north without reversing direction.
    map.easeTo({bearing:map.getBearing()+cfg.orbitDistance,duration:1000*cfg.orbitDistance/cfg.orbitSpeed,
      easing:t=>t},{orbit:true})
  }
  function view(i:number) {
    const toggle=orbit && i===3
    stop()
    setDrawer()
    if(toggle) return
    const pitch=[0,cfg.isoPitch,cfg.streetPitch,cfg.orbitPitch][i]!
    const bearing=i===0?0:i===1?cfg.isoBearing:map.getBearing()+(i===3 && reduced.matches?cfg.orbitStep:0)
    const zoom=i===2?cfg.streetZoom:Math.min(map.getZoom(),interaction.flight.site)
    orbit=i===3 && !reduced.matches
    map.easeTo({pitch,bearing,zoom,duration:reduced.matches?0:cfg.duration},{preset:true,orbit})
    draw(i)
  }
  function fly(place:Place) {
    stop()
    setDrawer()
    const {pitch,bearing,duration,curve}=interaction.flight
    const target={center:place.center,zoom:place.zoom,pitch,bearing}
    if(reduced.matches) map.jumpTo(target)
    else map.flyTo({...target,duration,curve})
    element('notice').textContent='Map centered on '+place.name
  }
  function start(e:{preset?:boolean,orbit?:boolean}) {
    if(e.orbit || e.preset) return
    orbit=false
    cancelAnimationFrame(leg)
    draw(-1)
  }
  function end(e:{orbit?:boolean}) {
    if(orbit && e.orbit) leg=requestAnimationFrame(rotate)
  }
  map.on('movestart',start)
  map.on('moveend',end)
  buttons.forEach((button,i)=>button.onclick=()=>view(i))
  for(const name of ['pointerdown','wheel']) map.getCanvas().addEventListener(name,stop,{signal})
  document.addEventListener('visibilitychange',stop,{signal})
  reduced.addEventListener('change',()=>{if(reduced.matches) {stop();map.stop()}},{signal})
  signal.addEventListener('abort',()=>{stop();map.off('movestart',start);map.off('moveend',end)})
  return {view,fly,stop}
}
