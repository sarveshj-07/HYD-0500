import type {Map as CityMap} from 'maplibre-gl'
import {style,camera} from '../config.mjs'
import {featureName,featureType,human,type Feature,type Location,type Origin} from '../core/features'
import {element,setDrawer} from './shell'

export function position(node:HTMLElement,x:number,y:number) {
  node.style.transform='translate3d('+x+'px,'+y+'px,0)'
}
export function mark(map:CityMap,node:HTMLElement,center?:Location) {
  node.hidden=!center
  if(center) {
    const {x,y}=map.project(center)
    position(node,x,y)
  }
}
export function setupCard(map:CityMap,clear:()=>void,signal:AbortSignal) {
  const card=element('feature'),metrics=element('metrics'),name=element('feature-name')
  const pin=element('start-mark'),status=element('origin'),notice=element('notice')
  const start=element('locate-start')
  let current:Feature|undefined,origin:Origin|undefined
  const place=()=>mark(map,pin,origin?.center)
  map.on('move',place)
  signal.addEventListener('abort',()=>map.off('move',place))
  function updateOrigin(mode?:Origin['mode']) {
    origin=current && mode?{mode,center:current.center,name:featureName(current)}:undefined
    status.hidden=!origin
    place()
    const text=origin?human(origin.mode)+' origin · '+origin.name:'Origin cleared'
    element('origin-name').textContent=notice.textContent=text
    start.setAttribute('aria-label','Center on '+text)
    // A session-only point, shared with future analysis tools via this event.
    document.dispatchEvent(new CustomEvent('hyd:origin',{detail:origin??null}))
    if(origin) {setDrawer();start.focus({preventScroll:true})}
    else map.getCanvas().focus()
  }
  start.onclick=()=>{
    if(origin) map.easeTo({center:origin.center,duration:matchMedia('(prefers-reduced-motion: reduce)').matches?0:camera.duration})
  }
  element('remove-start').onclick=()=>updateOrigin()
  element('route-from').onclick=()=>updateOrigin('route')
  element('iso-from').onclick=()=>updateOrigin('isochrone')
  element('deselect').onclick=()=>{clear();map.getCanvas().focus()}
  function show(hit?:Feature,keyboard=false) {
    current=hit
    element('info-button').setAttribute('aria-label',hit?'Map info, '+featureName(hit):'Map info')
    card.hidden=!hit
    metrics.hidden=Boolean(hit)
    if(!hit) {
      if(!element('info-panel').hidden) setDrawer()
      return
    }
    const p=hit.tags
    element('kind').textContent=hit.kind==='poi'?'Point of interest':human(hit.kind)
    name.textContent=featureName(hit)
    const fields=element('attributes')
    const rows:HTMLElement[]=[]
    function row(label:string,value:unknown) {
      if(value==null || value==='') return
      const item=document.createElement('div'),key=document.createElement('dt'),text=document.createElement('dd')
      key.textContent=label
      text.textContent=String(value)
      item.append(key,text)
      rows.push(item)
    }
    if(p.name) row('Type',featureType(hit))
    if(hit.kind==='road') {
      row('Lanes',p.lanes)
      row('Bridge',p.bridge && human(p.bridge))
      row('Layer',p.layer)
      if(Number(p.offset_m)>0) row('Modeled rise',p.offset_m+' m')
      row('OSM way',hit.id)
    } else if(hit.kind==='building') {
      row('Height',Number(Number(p.height).toFixed(2))+' m')
      row('Levels',p['building:levels'])
      const source:Record<string,string>={overture:'Overture',osm:'OpenStreetMap',default:'Type estimate',levels:'Floor estimate'}
      row('Height source',source[String(p.height_source)])
    } else if(hit.kind==='station') {
      row('Railway',p.railway && human(p.railway))
      row('Public transport',p.public_transport && human(p.public_transport))
    }
    const [lng,lat]=hit.center.map(n=>n.toFixed(style.shell.coordinateDigits))
    row('Latitude',lat+'° N')
    row('Longitude',lng+'° E')
    fields.replaceChildren(...rows)
    setDrawer('info')
    element('info-panel').scrollTop=0
    notice.textContent='Selected '+name.textContent
    if(keyboard) name.focus({preventScroll:true})
  }
  return show
}
