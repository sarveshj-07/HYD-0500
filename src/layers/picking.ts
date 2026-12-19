import type {Map as CityMap,MapGeoJSONFeature} from 'maplibre-gl'
import type {Matrix4} from 'three'
import {interaction,visual,detail} from '../config.mjs'
import {geographic,metresPerWorld} from '../utils/space.mjs'
import {candidates,insert,screenRay} from '../utils/spatial.mjs'
import {platforms} from '../../data/platforms.json'
import type {Directory,Feature,Ray,Location} from '../core/features'
import type {geometry} from './mesh'
import type {setupDetails} from '../ui/details'

type Point={x:number,y:number}
export type Hit=Feature & {fragment?:MapGeoJSONFeature}
export function createPicker(map:CityMap,{vertices:v,picks}:ReturnType<typeof geometry>,
    matrix:Matrix4,widths:Float32Array,details:ReturnType<typeof setupDetails>,directory:Directory,
    building:(ray:Ray)=>Feature|undefined) {
  const grid=new Map<number,[number,number][]>(),decks=new Map<number,number>()
  const {deckCell}=interaction
  const {exaggeration}=visual.deck
  let tallest=0
  // Index individual spans, including approach ramps, once per mesh.
  for(let i=0;i<picks.length;i+=3) {
    const first=picks[i+1]!*8
    decks.set(picks[i]!,i)
    for(let j=1;j<picks[i+2]!;j++) {
      const a=first+(j-1)*16,b=a+16
      const x=v[a]!,y=v[a+1]!,u=v[b]!,w=v[b+1]!
      tallest=Math.max(tallest,v[a+2]!*exaggeration,v[b+2]!*exaggeration)
      insert(grid,deckCell,Math.min(x,u),Math.min(y,w),Math.max(x,u),Math.max(y,w),[a,picks[i]!])
    }
  }
  const stationGrid=new Map<number,number[]>(),p=detail.platform
  for(const [i,s] of platforms.entries()) {
    const pad=p.halfLength+p.width
    insert(stationGrid,deckCell,s.x-pad,s.y-pad,s.x+pad,s.y+pad,i)
    tallest=Math.max(tallest,(s.height+p.thickness)*exaggeration)
  }
  const canvas=map.getCanvas()
  function pick(point:Point,touch=false):Hit|undefined {
    const {x,y}=point
    const r=touch?visual.road.touchRadius:visual.road.pickRadius
    const {active}=details,z=map.getZoom()
    const box:[Location,Location]=[[x-r,y-r],[x+r,y+r]]
    const layers=['station-markers','poi-markers','site-markers','stations']
    for(const f of map.queryRenderedFeatures(touch?box:[x,y],{layers})) {
      if(f.geometry.type!=='Point' || typeof f.id!=='number') continue
      const station=f.sourceLayer==='rail'
      if(!(station?active.rail:active.poi)) continue
      if(f.layer.id==='stations' && z>=(f.properties.metro?detail.names.metroIcon:detail.names.railIcon)) continue
      const [lng,lat]=f.geometry.coordinates
      return {id:f.id,kind:station?'station':'poi',tags:f.properties,center:[lng!,lat!],z:0}
    }
    const w=canvas.width/map.getPixelRatio(),h=canvas.height/map.getPixelRatio()
    const m=matrix.elements,ray=screenRay(m,x,y,w,h)
    if(!Number.isFinite(ray.x+ray.y)) return
    let best=active.blocks?building(ray):undefined
    const radius=Math.min(tallest,ray.ceiling)
    if(active.rail && z>=p.minZoom) {
      for(const i of candidates(stationGrid,deckCell,ray,radius)) {
        const s=platforms[i]!,height=(s.height+p.thickness)*exaggeration
        if(height>=ray.ceiling || (best && height<=best.z)) continue
        const dx=ray.x+ray.dx*height-s.x,dy=ray.y+ray.dy*height-s.y
        if(Math.abs(dx*s.ux+dy*s.uy)<=p.halfLength && Math.abs(dx*s.uy-dy*s.ux)<=p.width/2)
          best={kind:'station',id:s.id,tags:directory.stations[s.id]!,center:geographic(s.x,s.y),z:height}
      }
    }
    if(!active.roads) return best
    // Project just the grid candidates. Compare pixel distances to the actual
    // ribbon and interpolate altitude with perspective-correct weights.
    const pad=(r+visual.deck.edge+Math.max(...widths))*metresPerWorld/(512*2**z)
    let nearest=Infinity
    const project=(a:number)=>{
      const cx=v[a]!,cy=v[a+1]!,cz=v[a+2]!*exaggeration
      const div=m[3]!*cx+m[7]!*cy+m[11]!*cz+m[15]!
      return {x:(1+(m[0]!*cx+m[4]!*cy+m[8]!*cz+m[12]!)/div)*w/2-x,
        y:(1-(m[1]!*cx+m[5]!*cy+m[9]!*cz+m[13]!)/div)*h/2-y,div,cz}
    }
    for(const [a,id] of candidates(grid,deckCell,ray,radius,pad)) {
      if(v[a+7]!>z) continue
      const start=project(a),end=project(a+16)
      if(Math.min(start.div,end.div)<=0) continue
      const dx=end.x-start.x,dy=end.y-start.y
      const t=Math.max(0,Math.min(1,-(start.x*dx+start.y*dy)/(dx*dx+dy*dy||1)))
      const d=(start.x+t*dx)**2+(start.y+t*dy)**2
      if(d>(r+widths[4*v[a+6]!+3]!+visual.deck.edge)**2) continue
      const k=t*start.div/((1-t)*end.div+t*start.div)
      const height=start.cz+k*(end.cz-start.cz)
      if(best && (best.z>height || (best.z===height && d>=nearest))) continue
      nearest=d
      best={kind:'road',id,tags:directory.decks[id]!,z:height,
        center:geographic(v[a]!+k*(v[a+16]!-v[a]!),v[a+1]!+k*(v[a+17]!-v[a+1]!))}
    }
    if(best) return best
    const ground=(f:MapGeoJSONFeature)=>!(Number(f.properties.offset_m)>0)
    const opts={layers:['roads']}
    const f=map.queryRenderedFeatures([x,y],opts).find(ground)??map.queryRenderedFeatures(box,opts).find(ground)
    if(typeof f?.id==='number') return {id:f.id,kind:'road',tags:f.properties,center:map.unproject([x,y]).toArray(),z:0,fragment:f}
  }
  return {pick,decks}
}
