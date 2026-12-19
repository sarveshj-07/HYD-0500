import {hud} from '../config.mjs'
import {element,setDrawer} from './shell'

export function setupSheet(signal:AbortSignal) {
  const grip=element('sheet-grip'),panel=element('info-panel')
  const small=matchMedia('(max-width:'+hud.compact+'px), (max-height:510px) and (pointer:coarse)')
  function fold(down:boolean) {
    panel.classList.toggle('folded',down)
    grip.setAttribute('aria-expanded',String(!down))
    grip.setAttribute('aria-label',down?'Expand map info':'Collapse map info')
  }
  let y=0
  grip.onpointerdown=e=>{
    if(e.button!==0) return
    y=e.clientY
    grip.setPointerCapture(e.pointerId)
  }
  grip.onpointerup=e=>{
    if(!grip.hasPointerCapture(e.pointerId)) return
    const delta=e.clientY-y
    if(Math.abs(delta)<hud.sheetThreshold) {
      fold(!panel.classList.contains('folded'))
      return
    }
    if(delta>0 && panel.classList.contains('folded')) {setDrawer();element('info-button').focus()}
    else fold(delta>0)
  }
  // Suppress emulated mouse events that would otherwise hit whatever
  // moved underneath the finger after the sheet changed height.
  grip.addEventListener('touchend',e=>e.preventDefault(),{passive:false,signal})
  grip.onclick=e=>{
    // Keyboard and assistive activation have no pointerup event.
    if(!e.detail) fold(!panel.classList.contains('folded'))
  }
  small.addEventListener('change',()=>fold(false),{signal})
  document.addEventListener('hyd:sheet',()=>fold(false),{signal})
}
