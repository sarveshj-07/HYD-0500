import type {Map as CityMap} from 'maplibre-gl'
import type {Metrics} from '../layers/buildings'
import type {drawCounts} from '../core/draws'
import {workers} from '../core/telemetry'
import {quality} from '../config.mjs'
import {element} from './shell'
import './debug.css'

const mb=(bytes?:number)=>bytes===undefined?'unavailable':(bytes/1048576).toFixed(1)+' MiB'
const format=new Intl.NumberFormat('en-US')
export function debugPanel(map:CityMap,counts:ReturnType<typeof drawCounts>,tiles:()=>Metrics|undefined) {
  const panel=document.createElement('details')
  panel.id='debug'
  panel.open=true
  const title=document.createElement('summary'),body=document.createElement('dl')
  title.textContent='Frame monitor'
  panel.append(title,body)
  element('viewport').append(panel)
  const entries=new Map<string,HTMLElement>()
  let start=performance.now(),frames=0,previous=0,total=0,intervals=0
  function record() {
    const now=performance.now()
    if(previous && now-previous<quality.gapMs) {total+=now-previous;intervals++}
    previous=now
    frames++
  }
  function row(name:string,value:string) {
    let field=entries.get(name)
    if(!field) {
      const label=document.createElement('dt')
      field=document.createElement('dd')
      label.textContent=name
      entries.set(name,field)
      body.append(label,field)
    }
    if(field.textContent!==value) field.textContent=value
  }
  function update() {
    const end=performance.now()
    if(!document.hidden && panel.open) {
      const memory=(performance as Performance & {memory?:{usedJSHeapSize:number}}).memory
      const level=element<HTMLSelectElement>('quality')
      row('Quality',level.dataset.level+' · '+map.getPixelRatio().toFixed(2)+'×')
      row('FPS',frames?(1000*frames/(end-start)).toFixed(1):'0 · idle')
      row('Frame time',intervals?(total/intervals).toFixed(1)+' ms':'—')
      row('Draw calls',format.format(counts.frame.drawCalls))
      row('Triangles',format.format(counts.frame.triangles))
      row('JS heap',mb(memory?.usedJSHeapSize))
      row('Tile data ≈',mb(tiles()?.bytes))
      for(const name of ['City','Building','Mesh','Search','Analysis','Data load']) {
        const ms=workers.get(name)
        row(name==='Data load'?name:name+' worker',ms===undefined?'—':ms.toFixed(1)+' ms')
      }
    }
    start=end
    frames=total=intervals=0
  }
  map.on('render',record)
  update()
  const timer=window.setInterval(update,quality.debugMs)
  return ()=>{clearInterval(timer);map.off('render',record);panel.remove()}
}
