import type {Map as CityMap, MapMouseEvent, Point, MapSourceDataEvent} from 'maplibre-gl'
import {Matrix4} from 'three'
import {visual} from '../config.mjs'
import {normal,project,roadIndex} from '../utils/space.mjs'
import {ribbon,type geometry} from './mesh'

type Data=ReturnType<typeof geometry>
type Hit={id:number,start?:number,length?:number}
export function highlights(map:CityMap,{vertices,picks}:Data,matrix:Matrix4,widths:Float32Array,enabled:()=>boolean) {
  const canvas=map.getCanvas()
  let current:Hit|undefined, pinned=false
  let shape:ReturnType<typeof ribbon>|undefined
  let frame=0
  let previous:Point|undefined

  // MapLibre's line hit test is at z=0. Pick raised decks in their actual
  // projected position using the same matrix and altitude scale as the shader.
  function pickRaised(p:Point,r:number) {
    const m=matrix.elements, w=canvas.clientWidth/2,h=canvas.clientHeight/2,zoom=map.getZoom()
    let best:Hit|undefined,nearest=Infinity
    for(let i=0;i<picks.length;i+=3) {
      const start=picks[i+1]!,length=picks[i+2]!
      if(vertices[start*8+7]!>zoom) continue
      const radius=r+widths[vertices[start*8+6]!*4+3]!
      let ax=0,ay=0
      for(let j=0;j<length;j++) {
        const v=start*8+j*16
        const x=vertices[v]!,y=vertices[v+1]!,z=vertices[v+2]!*visual.deck.exaggeration
        const cw=m[3]!*x+m[7]!*y+m[11]!*z+m[15]!
        const bx=(1+(m[0]!*x+m[4]!*y+m[8]!*z+m[12]!)/cw)*w-p.x
        const by=(1-(m[1]!*x+m[5]!*y+m[9]!*z+m[13]!)/cw)*h-p.y
        if(j && cw>0) {
          const dx=bx-ax,dy=by-ay
          const t=Math.max(0,Math.min(1,-(ax*dx+ay*dy)/(dx*dx+dy*dy||1)))
          const d=(ax+t*dx)**2+(ay+t*dy)**2
          if(d<=radius*radius && d<nearest) {
            best={id:picks[i]!,start,length}
            nearest=d
          }
        }
        ax=bx
        ay=by
      }
    }
    return best
  }
  function pick(point:Point,touch:boolean) {
    if(!enabled()) return
    const {x,y}=point
    const r=touch?visual.road.touchRadius:visual.road.pickRadius
    const elevated=pickRaised(point,r)
    if(elevated) return elevated
    const opts={layers:['roads']}
    const ground=(f:{properties:Record<string,unknown>})=>!(Number(f.properties.offset_m)>0)
    const hit=map.queryRenderedFeatures(point,opts).find(ground)??
      map.queryRenderedFeatures([[x-r,y-r],[x+r,y+r]],opts).find(ground)
    if(typeof hit?.id==='number') return {id:hit.id}
  }
  function mesh(hit:Hit) {
    const v:number[]=[],indices:number[]=[]
    function strip(base:number,count:number) {
      for(let i=base;i<base+2*(count-1);i+=2) indices.push(i,i+1,i+2,i+2,i+1,i+3)
    }
    if(hit.start!==undefined && hit.length!==undefined) {
      strip(0,hit.length)
      return ribbon(vertices.subarray(hit.start*8,(hit.start+2*hit.length)*8),new Uint32Array(indices))
    }
    // Cover every visible tile fragment of the selected native OSM way.
    const features=map.queryRenderedFeatures(undefined,{layers:['roads'],filter:['==',['id'],hit.id]})
    for(const {geometry:g,properties} of features) {
      const kind=roadIndex(String(properties.highway))
      const lines=g.type==='LineString'?[g.coordinates]:g.type==='MultiLineString'?g.coordinates:[]
      for(const line of lines) {
        const points=line.map(project)
        strip(v.length/8,points.length)
        for(let i=0;i<points.length;i++) {
          const [nx,ny]=normal(points,i)
          for(const side of [-1,1]) v.push(...points[i]!,0,nx*side,ny*side,0,kind,0)
        }
      }
    }
    if(indices.length) return ribbon(new Float32Array(v),new Uint32Array(indices))
  }
  function select(hit?:Hit,force=false) {
    if(!force && current?.id===hit?.id) return
    shape?.dispose()
    current=hit
    shape=hit?mesh(hit):undefined
    canvas.style.cursor=shape?'pointer':''
    map.triggerRepaint()
  }
  function hover(event:MapMouseEvent) {
    if(pinned || map.isMoving()) return
    previous=event.point
    if(!frame) frame=requestAnimationFrame(()=>{
      frame=0
      if(previous && !pinned && !map.isMoving()) select(pick(previous,false))
    })
  }
  function click(event:MapMouseEvent) {
    const hit=pick(event.point,matchMedia('(pointer: coarse)').matches)
    pinned=Boolean(hit && (!pinned || hit.id!==current?.id))
    select(pinned?hit:undefined)
  }
  function leave() {previous=undefined; if(!pinned) select()}
  function refresh() {if(pinned && current && current.start===undefined) select(current,true)}
  function loaded(e:MapSourceDataEvent) {
    if(e.sourceId==='city' && e.isSourceLoaded && e.tile) refresh()
  }
  function clear(e:KeyboardEvent) {if(e.key==='Escape') {pinned=false; leave()}}
  document.addEventListener('keydown',clear)
  map.on('mousemove',hover)
  map.on('click',click)
  map.on('mouseout',leave)
  map.on('movestart',leave)
  map.on('moveend',refresh)
  map.on('sourcedata',loaded)
  return {
    get shape(){return shape},
    dispose() {
      cancelAnimationFrame(frame)
      document.removeEventListener('keydown',clear)
      map.off('mousemove',hover)
      map.off('click',click)
      map.off('mouseout',leave)
      map.off('movestart',leave)
      map.off('moveend',refresh)
      map.off('sourcedata',loaded)
      canvas.style.cursor=''
      shape?.dispose()
    }
  }
}
