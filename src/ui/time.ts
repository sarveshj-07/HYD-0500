import type {Map as CityMap} from 'maplibre-gl'
import {analysis as cfg,detail,palette} from '../config.mjs'
import type {View} from '../utils/view'
import {status,clearStatus} from './feedback'
import type {Client} from '../core/compute'
import type {setupDetails} from './details'
import {localMinute} from '../utils/daylight'
import {project} from '../utils/space.mjs'
import {element} from './shell'
import {rgb} from '../layers/shader'

const {sun,simulation:s}=cfg
const pad=(n:number)=>String(n).padStart(2,'0')
const device=navigator as Navigator & {deviceMemory?:number}
function capacity() {
  const cores=navigator.hardwareConcurrency||s.cores[0],memory=device.deviceMemory??s.memory[0]
  const level=cores>=s.cores[1] && memory>=s.memory[1]?2:cores>=s.cores[0] && memory>=s.memory[0]?1:0
  return s.counts[level]
}
export function setupTime(map:CityMap,details:ReturnType<typeof setupDetails>,client:Client,signal:AbortSignal,view:View) {
  const scene=details.scene
  const slider=element<HTMLInputElement>('sun-time'),live=element<HTMLButtonElement>('live-clock')
  const enabled=element<HTMLInputElement>('traffic-on'),play=element('play-traffic')
  const count=element('agent-count')
  const layer=element<HTMLInputElement>('show-traffic'),opacity=element<HTMLInputElement>('alpha-traffic')
  const day=rgb(palette.ground),night=rgb(palette.shadow)
  let previousDay=1
  const motion=matchMedia('(prefers-reduced-motion: reduce)')
  let automatic=view.minute===undefined,frame=0,pending=0
  slider.max=String(1440-sun.timeStep)
  slider.step=String(sun.timeStep)
  function request() {
    clearTimeout(pending)
    client.cancel('traffic')
    clearStatus('traffic')
    if(!enabled.checked || scene.alpha===0 || map.getZoom()<s.minZoom) {
      scene.agents=undefined
      count.textContent=scene.alpha===0?'Traffic opacity is zero.':'Zoom in to see simulated traffic.'
      if(enabled.checked) status('traffic',count.textContent,'empty')
      map.triggerRepaint()
      return
    }
    const bounds=map.getBounds()
    const [x,y]=project(bounds.getNorthWest().toArray()),[u,v]=project(bounds.getSouthEast().toArray())
    const limit=Math.round(capacity()*scene.solar.density*details.quality.level.agents)
    count.textContent='Sampling local streets…'
    status('traffic','Preparing simulated traffic…')
    client.send('traffic',{type:'agents',bounds:[x,y,u,v],limit},({answer})=>{
      clearStatus('traffic')
      if(answer.type==='error') {
        status('traffic',answer.message,'error')
        count.textContent=answer.message
        scene.agents=undefined
      } else if(answer.type==='agents') {
        scene.agents=answer
        count.textContent=answer.paths.length?answer.cars+' cars · '+answer.people+' pedestrians':'No connected streets in this view.'
        if(!answer.paths.length) status('traffic',count.textContent,'empty')
      }
      map.triggerRepaint()
    })
  }
  function refresh() {
    if(!enabled.checked) return
    clearTimeout(pending)
    pending=window.setTimeout(request,cfg.ui.dragDelay)
  }
  function toggle(on:boolean) {
    layer.checked=enabled.checked=on
    opacity.disabled=!on
    if(on && !scene.alpha) {
      opacity.value='100'
      opacity.dispatchEvent(new Event('input'))
      element('simulation-controls').hidden=false
      return
    }
    element('simulation-controls').hidden=!on
    details.showTraffic(on && scene.alpha>0)
    request()
  }
  enabled.onchange=()=>toggle(enabled.checked)
  layer.onchange=()=>toggle(layer.checked)
  opacity.oninput=()=>{
    const wasHidden=scene.alpha===0
    scene.alpha=opacity.valueAsNumber/100
    element('value-traffic').textContent=opacity.value+'%'
    opacity.setAttribute('aria-valuetext',opacity.value+'%')
    details.showTraffic(enabled.checked && scene.alpha>0)
    if(wasHidden || scene.alpha===0) request()
    map.triggerRepaint()
  }
  function playback(on:boolean) {
    scene.playing=on
    document.dispatchEvent(new Event('hyd:view'))
    play.textContent=on?'Pause simulation':'Play simulation'
    map.triggerRepaint()
  }
  playback(!motion.matches && (view.playing??true))
  play.onclick=()=>playback(!scene.playing)
  motion.addEventListener('change',()=>playback(!motion.matches),{signal})
  function update(initial?:number) {
    frame=0
    const minutes=initial??(automatic?localMinute():slider.valueAsNumber)
    details.setTime(minutes)
    const {altitude,azimuth,density,day:brightness}=scene.solar
    if(previousDay!==brightness) {
      const levels=day.map((value,i)=>Math.round(255*(value*brightness+night[i]!*(1-brightness))))
      map.setPaintProperty('ground','background-color','rgb('+levels.join(',')+')')
      previousDay=brightness
    }
    slider.value=String(minutes)
    live.disabled=automatic
    const text=pad(Math.floor(minutes/60))+':'+pad(minutes%60)+' IST'
    element('time-value').textContent=text
    slider.setAttribute('aria-valuetext',text)
    element('sun-alt').textContent=altitude.toFixed(1)+'°'
    element('sun-az').textContent=azimuth.toFixed(1)+'°'
    const pct=Math.round(density*100)+'%'
    element('traffic-bar').style.width=pct
    element('traffic-caption').textContent=pct+' modeled density · No live traffic data'
    refresh()
    document.dispatchEvent(new Event('hyd:view'))
  }
  live.onclick=()=>{automatic=true;update()}
  slider.oninput=()=>{automatic=false;if(!frame) frame=requestAnimationFrame(()=>update())}
  update(view.minute)
  const savedTraffic=view.layers?.at(-1)
  if(savedTraffic) {
    opacity.value=String(savedTraffic.opacity)
    toggle(savedTraffic.enabled)
    opacity.dispatchEvent(new Event('input'))
  }
  const tick=window.setInterval(()=>{if(automatic) update()},detail.blocks.clockInterval)
  document.addEventListener('hyd:quality',refresh,{signal})
  map.on('moveend',refresh)
  signal.addEventListener('abort',()=>{
    clearInterval(tick);clearTimeout(pending);cancelAnimationFrame(frame)
    map.off('moveend',refresh)
  })
}
