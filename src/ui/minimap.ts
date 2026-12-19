import type {Map as CityMap} from 'maplibre-gl'
import {hud,detail} from '../config.mjs'
import {overview,fromOverview,width,height} from '../utils/overview.mjs'
import {element} from './shell'

export function setupMinimap(map:CityMap,signal:AbortSignal) {
  const root=element('overview'),toggle=element('overview-toggle')
  const jump=element<HTMLButtonElement>('overview-jump'),image=element<HTMLImageElement>('overview-image')
  const note=element('overview-note'),frame=element('overview-frame')
  const shape=element('footprint'),sight=element('sight'),aim=element('aim')
  const compact=matchMedia('(max-width:'+detail.ui.mobileWidth+'px), (max-height:'+detail.ui.compactHeight+'px)')
  let cursor:[number,number]|undefined
  frame.setAttribute('viewBox','0 0 '+width+' '+height)
  jump.style.aspectRatio=width+'/'+height
  function paint() {
    if(jump.hidden) return
    const {width:w,height:h}=map.transform
    const points=([[0,0],[w,0],[w,h],[0,h]] as [number,number][]).map(p=>{
      const [x,y]=overview(map.unproject(p).toArray())
      return (x*width).toFixed(2)+','+(y*height).toFixed(2)
    })
    shape.setAttribute('points',points.join(' '))
    const [x,y]=overview(map.getCenter().toArray())
    sight.setAttribute('transform','translate('+x*width+' '+y*height+') rotate('+map.getBearing()+')')
  }
  function reset() {cursor=undefined;aim.setAttribute('visibility','hidden')}
  function move(x:number,y:number) {
    reset()
    map.jumpTo({center:fromOverview(x,y)})
    element('notice').textContent='Map centered at '+element('lat').textContent+', '+element('lon').textContent
  }
  function expand(open:boolean) {
    jump.hidden=!open
    toggle.setAttribute('aria-expanded',String(open))
    if(open) {
      if(!image.getAttribute('src')) image.src=new URL('../../data/overview.png',import.meta.url).href
      paint()
    }
  }
  image.onload=()=>{note.hidden=true;jump.disabled=false}
  image.onerror=()=>{
    note.hidden=false;note.textContent='Overview unavailable. Tap to retry.'
    jump.disabled=false
  }
  function layout(){expand(!compact.matches)}
  compact.addEventListener('change',layout,{signal})
  toggle.onclick=()=>expand(!!jump.hidden)
  jump.onblur=reset
  jump.onkeydown=e=>{
    if(e.key==='Escape') {reset();toggle.focus();return}
    if(!e.key.startsWith('Arrow')) return
    e.preventDefault()
    const s=hud.overviewStep
    const [x,y]=cursor??overview(map.getCenter().toArray())
    const clamp=(v:number)=>Math.max(0,Math.min(1,v))
    cursor=[clamp(x+(e.key==='ArrowRight'?s:e.key==='ArrowLeft'?-s:0)),
      clamp(y+(e.key==='ArrowDown'?s:e.key==='ArrowUp'?-s:0))]
    aim.setAttribute('transform','translate('+cursor[0]*width+' '+cursor[1]*height+')')
    aim.setAttribute('visibility','visible')
  }
  jump.onclick=e=>{
    if(!note.hidden) {note.textContent='Loading overview…';jump.disabled=true;image.src=image.src;return}
    if(!e.detail) {move(...(cursor??[0.5,0.5] as const));return}
    const r=jump.getBoundingClientRect()
    move((e.clientX-r.left)/r.width,(e.clientY-r.top)/r.height)
  }
  root.hidden=false
  jump.disabled=true
  layout()
  return paint
}
