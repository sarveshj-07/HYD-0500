import type {Map as CityMap} from 'maplibre-gl'
import {analysis} from '../config.mjs'
import type {Location} from '../core/features'
import {element} from './shell'
import {mark} from './card'

const {step,fine,dragDelay}=analysis.ui
export function pins(map:CityMap,points:Location[],move:(i:number,p:Location,commit:boolean)=>void,signal:AbortSignal) {
  const container=element('waypoints')
  let timer=0
  const items:HTMLButtonElement[]=[]
  function position() {
    items.forEach((button,i)=>mark(map,button,points[i]))
  }
  function create(i:number) {
    const pin=document.createElement('button')
    pin.className='map-pin'
    pin.title='Drag to move, or use arrow keys'
    let drag:{id:number,x:number,y:number}|undefined
    pin.onpointerdown=e=>{
      if(e.button!==0 || drag) return
      e.preventDefault()
      const p=map.project(points[i]!)
      drag={id:e.pointerId,x:e.clientX-p.x,y:e.clientY-p.y}
      pin.setPointerCapture(e.pointerId)
      pin.classList.add('moving')
    }
    pin.onpointermove=e=>{
      if(!drag || e.pointerId!==drag.id) return
      move(i,map.unproject([e.clientX-drag.x,e.clientY-drag.y]).toArray(),false)
    }
    pin.onlostpointercapture=()=>{
      drag=undefined
      pin.classList.remove('moving')
      if(points[i]) move(i,points[i]!,true)
    }
    pin.onkeydown=e=>{
      if(!['ArrowLeft','ArrowRight','ArrowUp','ArrowDown'].includes(e.key)) return
      e.preventDefault()
      const p=map.project(points[i]!),s=e.shiftKey?fine:step
      const x=p.x+(e.key==='ArrowLeft'?-s:e.key==='ArrowRight'?s:0)
      const y=p.y+(e.key==='ArrowUp'?-s:e.key==='ArrowDown'?s:0)
      move(i,map.unproject([x,y]).toArray(),false)
      clearTimeout(timer)
      timer=window.setTimeout(()=>{if(points[i]) move(i,points[i]!,true)},dragDelay)
    }
    container.append(pin)
    return pin
  }
  map.on('move',position)
  signal.addEventListener('abort',()=>{clearTimeout(timer);map.off('move',position)})
  return function refresh(reach:boolean) {
    while(items.length>points.length) items.pop()!.remove()
    points.forEach((_,i)=>{
      const button=items[i]??(items[i]=create(i))
      const label=reach?'Origin':i===0?'Start':i===points.length-1?'Destination':'Stop '+i
      button.textContent=reach?'A':String.fromCharCode(65+i)
      button.setAttribute('aria-label',label+' pin. Drag or move with arrows.')
    })
    position()
  }
}
