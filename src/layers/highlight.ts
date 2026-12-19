import type {Map as CityMap,MapMouseEvent} from 'maplibre-gl'
import type {BufferGeometry,Matrix4} from 'three'
import {interaction as cfg} from '../config.mjs'
import {platforms} from '../../data/platforms.json'
import {featureName,type Directory} from '../core/features'
import {setupCard,mark,position} from '../ui/card'
import {element} from '../ui/shell'
import type {setupDetails} from '../ui/details'
import type {geometry} from './mesh'
import type {buildingTiles} from './buildings'
import {createPicker,type Hit} from './picking'
import {streets} from './streets'

type Point={x:number,y:number}
export function highlights(map:CityMap,data:ReturnType<typeof geometry>,matrix:Matrix4,widths:Float32Array,
  details:ReturnType<typeof setupDetails>,directory:Directory,blocks:ReturnType<typeof buildingTiles>) {
  const canvas=map.getCanvas(),tip=element('tip'),cross=element('crosshair')
  const events=new AbortController(),{signal}=events
  const hoverMark=element('hover-mark'),selectedMark=element('selected-mark')
  const {pick,decks}=createPicker(map,data,matrix,widths,details,directory,blocks.pick)
  const paths=streets(data,directory,decks)
  const buildings=new Set<number>()
  const platformRanges=new Set<number>()
  const stations=new Map(platforms.map(({id},i)=>[id,i*6]))
  const shapes=new Set<BufferGeometry>()
  let hovered:Hit|undefined,selected:Hit|undefined,keyboard:Point|undefined
  let preview:BufferGeometry|undefined,pinned:BufferGeometry|undefined
  let pending:AbortController|undefined,timer=0
  const width=()=>canvas.width/map.getPixelRatio(),height=()=>canvas.height/map.getPixelRatio()
  const showCard=setupCard(map,()=>select(),signal)
  const pointFeature=(f?:Hit)=>f?.kind==='poi' || f?.kind==='station'?f.center:undefined
  function markers() {
    if(hovered) mark(map,hoverMark,pointFeature(hovered))
    if(selected) mark(map,selectedMark,pointFeature(selected))
  }
  function update() {
    buildings.clear()
    platformRanges.clear()
    shapes.clear()
    for(const f of [selected,hovered]) {
      if(f?.kind==='building') buildings.add(f.id)
      if(f?.kind==='station' && stations.has(f.id)) platformRanges.add(stations.get(f.id)!)
    }
    if(pinned) shapes.add(pinned)
    if(preview) shapes.add(preview)
    hoverMark.hidden=!hovered
    selectedMark.hidden=!selected
    markers()
    map.triggerRepaint()
  }
  function resetHover() {
    clearTimeout(timer)
    if(!hovered) return
    hovered=undefined
    tip.hidden=true
    canvas.style.cursor=''
    preview?.dispose()
    preview=undefined
    update()
  }
  function inspect(point:Point,keys=false) {
    clearTimeout(timer)
    timer=window.setTimeout(()=>{
      if(map.isMoving()) return
      const hit=pick(point)
      if(!hit) {
        if(keys) element('notice').textContent='No feature at cursor'
        resetHover()
        return
      }
      if(hit.id!==hovered?.id || hit.kind!==hovered.kind) {
        hovered=hit
        preview?.dispose()
        preview=hit.kind==='road' && (selected?.kind!=='road' || selected.id!==hit.id)?paths.fragment(hit):undefined
        tip.textContent=featureName(hit)
        canvas.style.cursor='pointer'
        if(keys) element('notice').textContent=tip.textContent
        update()
      }
      tip.hidden=false
      tip.classList.toggle('reverse',point.x>width()/2)
      tip.classList.toggle('below',point.y<height()/2)
      position(tip,point.x,point.y)
    },cfg.hoverMs)
  }
  function select(hit?:Hit,keys=false) {
    resetHover()
    pending?.abort()
    pinned?.dispose()
    selected=hit
    pinned=hit?.kind==='road'?paths.fragment(hit):undefined
    showCard(hit,keys)
    update()
    if(hit?.kind!=='road') return
    const load=pending=new AbortController()
    paths.full(hit.id,load.signal).then(shape=>{
      if(load.signal.aborted || !shape) {shape?.dispose();return}
      pinned?.dispose()
      pinned=shape
      update()
    }).catch(error=>{
      if(load.signal.aborted) return
      console.error(error)
      element('notice').textContent='Full street unavailable. Showing the picked segment.'
    })
  }
  function click(e:MapMouseEvent) {
    if(details.scene.capture) return
    const touch=matchMedia('(pointer: coarse)').matches
    select(pick(e.point,touch))
  }
  function hover(e:MapMouseEvent) {
    if(!details.scene.capture && !map.isMoving() && !e.originalEvent.buttons) inspect(e.point)
  }
  function moveCursor(dx=0,dy=0) {
    const w=width(),h=height()
    keyboard={x:Math.max(0,Math.min(w,(keyboard?.x??w/2)+dx)),y:Math.max(0,Math.min(h,(keyboard?.y??h/2)+dy))}
    cross.hidden=false
    position(cross,keyboard.x,keyboard.y)
    if(!details.scene.capture) inspect(keyboard,true)
  }
  function hideCursor() {keyboard=undefined;cross.hidden=true;resetHover()}
  function refresh() {if(keyboard) moveCursor()}
  canvas.setAttribute('aria-label','Hyderabad map. Arrows pan, Shift and arrows rotate or tilt. W A S D move cursor, Enter inspects or places an analysis point. Press ? for help.')
  canvas.setAttribute('aria-keyshortcuts','ArrowUp ArrowDown ArrowLeft ArrowRight Home W A S D Enter')
  canvas.addEventListener('focus',()=>{if(canvas.matches(':focus-visible')) moveCursor()},{signal})
  canvas.addEventListener('pointerdown',hideCursor,{signal})
  canvas.addEventListener('blur',hideCursor,{signal})
  canvas.addEventListener('keydown',e=>{
    if(e.ctrlKey || e.altKey || e.metaKey) return
    const key=e.key.toLowerCase(),step=e.shiftKey?cfg.fineStep:cfg.cursorStep
    if(key==='enter') {
      const p=keyboard??{x:width()/2,y:height()/2}
      if(details.scene.capture) details.scene.capture(map.unproject([p.x,p.y]).toArray())
      else select(pick(p),true)
    }
    else if(['w','a','s','d'].includes(key)) moveCursor(key==='a'?-step:key==='d'?step:0,key==='w'?-step:key==='s'?step:0)
    else return
    e.preventDefault()
  },{signal})
  document.addEventListener('keydown',e=>{
    if(e.key==='Escape' && !document.querySelector('dialog[open]')) {
      const restore=document.activeElement?.closest('#feature')
      select()
      if(restore) canvas.focus()
      hideCursor()
    }
  },{signal})
  document.addEventListener('hyd:tool',()=>{hideCursor();if(selected) select()},{signal})
  element('layers-panel').addEventListener('hyd:layers',()=>{
    resetHover()
    if(selected && !details.active[({road:'roads',building:'blocks',station:'rail',poi:'poi'} as const)[selected.kind]]) select()
  },{signal})
  map.on('mousemove',hover)
  map.on('click',click)
  map.on('mouseout',resetHover)
  map.on('movestart',resetHover)
  map.on('move',markers)
  map.on('moveend',refresh)
  return {shapes,buildings,platformRanges,dispose() {
    clearTimeout(timer)
    events.abort()
    pending?.abort()
    map.off('mousemove',hover)
    map.off('click',click)
    map.off('mouseout',resetHover)
    map.off('movestart',resetHover)
    map.off('move',markers)
    map.off('moveend',refresh)
    canvas.style.cursor=''
    pinned?.dispose()
    preview?.dispose()
  }}
}
