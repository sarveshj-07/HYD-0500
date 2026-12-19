import type {Map as CityMap} from 'maplibre-gl'
import {hud} from '../config.mjs'
import type {Agents} from '../core/analysis'
import type {setupDetails} from './details'
import {status} from './feedback'
import {element} from './shell'

const cfg=hud.intro
async function sample(signal:AbortSignal):Promise<Agents> {
  const res=await fetch(new URL('../../data/intro.bin',import.meta.url),{signal})
  if(!res.ok || !res.body) throw Error('Missing intro journeys')
  const data=await new Response(res.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()
  const header=new DataView(data)
  if(data.byteLength<=8 || (data.byteLength-8)%32!==0) throw Error('Invalid journey sample')
  return {cars:header.getUint32(0),people:header.getUint32(4),paths:new Float32Array(data,8)}
}

// Only temporary render gains change. At no point does the intro take
// ownership of gestures, move the camera or edit the user's layer settings.
export function intro(map:CityMap,details:ReturnType<typeof setupDetails>,control:AbortController) {
  const {signal}=control
  const panel=element('intro'),stage=element('intro-stage'),counter=element('intro-count')
  const {scene}=details
  let timer=0,frame=0,ready=false,waiting=false,traffic:Agents|undefined
  if(signal.aborted) {details.revealRoads();return ()=>{}}
  const end=()=>control.abort()
  element('skip-intro').onclick=end
  const deadline=window.setTimeout(end,cfg.maxMs)
  const preference=matchMedia('(prefers-reduced-motion: reduce)')
  preference.addEventListener('change',end,{signal})
  map.on('movestart',end)
  signal.addEventListener('abort',()=>{
    map.off('movestart',end)
    clearTimeout(timer);clearTimeout(deadline)
    cancelAnimationFrame(frame)
    panel.hidden=true
    if(scene.agents===traffic) scene.agents=undefined
    scene.alpha=1
    scene.opening=undefined
    details.revealRoads()
    map.triggerRepaint()
  },{once:true})
  function show(index:number,title:string) {
    panel.hidden=false
    counter.textContent='0'+index+' / 04'
    stage.textContent=title
    panel.style.setProperty('--step',String(index/4))
    panel.dataset.step=String(index)
  }
  function fade(write:(amount:number)=>void) {
    const start=performance.now()
    function tick() {
      if(signal.aborted) return
      const t=Math.min(1,(performance.now()-start)/cfg.fadeMs)
      write(t*t*(3-2*t))
      map.triggerRepaint()
      if(t<1) frame=requestAnimationFrame(tick)
    }
    tick()
  }
  function simulate() {
    if(!traffic) {status('intro','Traffic preview unavailable. Use Time to simulate traffic.','error');end();return}
    show(4,'People and cars · simulated')
    scene.agents=traffic
    fade(t=>{scene.alpha=t})
    timer=window.setTimeout(()=>{
      fade(t=>{scene.alpha=1-t})
      timer=window.setTimeout(end,cfg.fadeMs)
    },cfg.trafficMs-cfg.fadeMs)
  }
  function buildings() {
    if(!ready) {waiting=true;return}
    show(3,'Buildings')
    fade(t=>{scene.opening=t})
    timer=window.setTimeout(simulate,cfg.buildingMs)
  }
  scene.opening=0
  show(1,'Rails')
  sample(signal).then(result=>{traffic=result}).catch(()=>{
    if(!signal.aborted) status('intro','Traffic preview unavailable. Use Time to simulate traffic.','error')
  })
  timer=window.setTimeout(()=>{
    show(2,'Roads')
    details.revealRoads()
    timer=window.setTimeout(buildings,cfg.roadMs)
  },cfg.railMs)
  return ()=>{
    ready=true
    if(!signal.aborted && waiting) buildings()
  }
}
