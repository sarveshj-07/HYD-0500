import {preference,levelIndex,qualityKey,ratio} from './resolution.ts'
import {performanceBudget as budget,quality as q,hud} from '../config.mjs'
import type {Map as CityMap} from 'maplibre-gl'
import {element} from '../ui/shell.ts'

// Compare sustained frame intervals to the display budget, allowing vsync
// jitter. Isolated paints and time spent in a background tab are not frames.
export function controller() {
  let frames=0,total=0,slow=0,fast=0
  function reset() {frames=total=slow=fast=0}
  function sample(delta:number,target:number) {
    if(delta<=0 || delta>q.gapMs) {reset();return 0}
    frames++
    total+=delta
    if(total<q.sampleMs || frames<q.minFrames) return 0
    const ratio=total/frames*target/1000
    frames=total=0
    slow=ratio>q.slow?slow+1:0
    fast=ratio<q.fast?fast+1:0
    const change=slow>=q.drops?-1:fast>=q.raises?1:0
    if(change) reset()
    return change
  }
  return {reset,sample}
}

export function setupQuality(map:CityMap,signal:AbortSignal) {
  const mobile=matchMedia('(max-width:'+hud.compact+'px), (pointer:coarse)')
  const select=element<HTMLSelectElement>('quality')
  const meter=controller()
  const high=q.levels.length-1
  let index=high,last=0,pending=0
  const label=element('quality-live')
  for(const level of q.levels) select.add(new Option(level.name,level.name))
  select.value=preference()
  if(!select.value) select.value='auto'
  function reset() {last=0;meter.reset();cancelAnimationFrame(pending);pending=0}
  function apply(next:number) {
    reset()
    const changed=next!==index
    index=next
    const level=q.levels[index]!
    label.textContent=select.value==='auto'?' · '+level.name:''
    select.dataset.level=level.name
    const pixels=ratio(mobile.matches,index)
    if(map.getPixelRatio()!==pixels) map.setPixelRatio(pixels)
    if(changed) {
      document.dispatchEvent(new Event('hyd:quality'))
      map.triggerRepaint()
    }
  }
  function choose() {
    apply(levelIndex(mobile.matches,select.value))
  }
  select.addEventListener('change',()=>{
    try {localStorage.setItem(qualityKey,select.value)} catch { /* Tab-local setting. */ }
    choose()
  },{signal})
  choose()
  mobile.addEventListener('change',choose,{signal})
  document.addEventListener('visibilitychange',reset,{signal})
  signal.addEventListener('abort',reset)
  return {
    get level(){return q.levels[index]!},
    frame(now:number,active:boolean) {
      if(select.value!=='auto'||pending) return
      if(!active || document.hidden) {reset();return}
      const step=last?meter.sample(now-last,mobile.matches?budget.mobileFps:budget.desktopFps):0
      last=now
      const next=Math.max(0,Math.min(high,index+step))
      // Resizing the shared framebuffer during a custom render pass is unsafe.
      if(next!==index) pending=requestAnimationFrame(()=>apply(next))
    }
  }
}
