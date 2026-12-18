import {encode} from '../utils/mesh.mjs'
import {createReadStream, writeFileSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {gzipSync} from 'node:zlib'
import {ShapeUtils, Vector2} from 'three'
import {style,visual} from '../config.mjs'
import {normal,project,roadIndex} from '../utils/space.mjs'

// Clip fragments to the city in GLSL. Full ways retain arc length and joins across
// MVT seams. No stations, graph data or building footprints enter the effect mesh.
const deck=[], pulse=[], piers=[], water=[], faces=[], picks=[]
const ways=[], ends=new Map()
const key=(pt,rail)=>[rail,...pt].join('/')
for await (const line of createInterface({input:createReadStream('work/city.geojsonl')})) {
  const {id,tippecanoe:{layer,minzoom},geometry:g,properties:p}=JSON.parse(line)
  if(layer==='water' && g.type.endsWith('Polygon')) {
    for(const poly of g.type==='Polygon'?[g.coordinates]:g.coordinates) {
      const rings=poly.map(r=>r.map(pt=>new Vector2(...project(pt))))
      // Three removes duplicate closing vertices during triangulation.
      const triangles=ShapeUtils.triangulateShape(rings[0],rings.slice(1))
      const start=water.length/2
      for(const r of rings) for(const v of r) water.push(v.x,v.y)
      for(const t of triangles) faces.push(...t.map(i=>start+i))
    }
    continue
  }
  const rail=layer==='rail'
  if((!rail && layer!=='roads') || g.type!=='LineString') continue
  const height=Math.max(0,p.offset_m??0)
  const major=!rail && visual.major.includes(p.highway)
  if(!height && !major) continue
  const points=g.coordinates.map(project)
  const kind=rail?style.roads.length+Number(!visual.metro.includes(p.railway)):roadIndex(p.highway)
  const keys=[key(points[0],rail),key(points.at(-1),rail)]
  if(height) for(const k of keys) {
    const levels=ends.get(k)??[]
    levels.push(height)
    ends.set(k,levels)
  }
  ways.push({id,points,height,major,kind,minzoom,keys,rail})
}

// Adjacent elevated ways share their endpoint height. Ease isolated endpoints
// down to the surface, including short two-point bridges without interior nodes.
function joint(k) {
  const heights=ends.get(k)
  return heights?.length>1?heights.reduce((a,b)=>a+b,0)/heights.length:0
}
// Carry phase through connected ways. Disconnected components start at a
// geographic phase so short roads in different neighborhoods don't flash in sync.
const arcs=new Map(),strips=[]
for(const {id,points,height,major,kind,minzoom,keys,rail} of ways) {
  const path=[[...points[0],0]]
  let length=0
  for(const [x,y] of points.slice(1)) {
    const [ax,ay]=path.at(-1)
    const d=Math.hypot(x-ax,y-ay)
    if(!d) continue
    length+=d
    path.push([x,y,length])
  }
  if(!length) continue
  const ramp=Math.min(length/3,visual.deck.ramp)
  const start=joint(keys[0]),end=joint(keys[1])
  const altitude=d=>!height?0:height+(start-height)*Math.max(0,1-d/ramp)+(end-height)*Math.max(0,1-(length-d)/ramp)
  const curve=[path[0]]
  let pier=visual.deck.pierEvery/2
  for(let i=1;i<path.length;i++) {
    const [ax,ay,a]=path[i-1],[x,y,b]=path[i]
    const at=d=>[ax+(x-ax)*(d-a)/(b-a),ay+(y-ay)*(d-a)/(b-a),d]
    if(height) {
      for(const d of [ramp,length-ramp]) if(d>a && d<b) curve.push(at(d))
      while(pier<b) {
        const [px,py]=at(pier)
        for(const z of [0,altitude(pier)]) for(const side of [-1,1])
          piers.push(px,py,z,side,0,0,kind,minzoom)
        pier+=visual.deck.pierEvery
      }
    }
    curve.push(path[i])
  }
  if(major) {
    const strip={keys,length,first:pulse.length}
    strips.push(strip)
    for(const k of keys) {
      if(!arcs.has(k)) arcs.set(k,[])
      arcs.get(k).push(strip)
    }
  }
  if(height && !rail) picks.push(id,deck.length/8,curve.length)
  for(let i=0;i<curve.length;i++) {
    const [x,y,d]=curve[i], [nx,ny]=normal(curve,i)
    for(const side of [-1,1]) {
      const v=[x,y,altitude(d),nx*side,ny*side,d,kind,minzoom]
      if(height) deck.push(...v)
      if(major) pulse.push(...v)
    }
  }
}
// Each ribbon is two vertices per section. Arc length resets at a way boundary.
function indices(data,columns=false) {
  const indices=[]
  for(let i=2;i<data.length/8;i+=2) {
    if(columns ? i%4===0 : data[i*8+5]===0) continue
    indices.push(i-2,i-1,i,i,i-1,i+1)
  }
  return indices
}
const pulseIndices=indices(pulse)
const phases=new Map()
for(const {keys:[root],first} of strips) {
  if(phases.has(root)) continue
  phases.set(root,pulse[first]+pulse[first+1])
  const queue=[root]
  for(const key of queue) {
    for(const {keys:[a,b],length} of arcs.get(key)) {
      const other=key===a?b:a
      if(phases.has(other)) continue
      phases.set(other,phases.get(key)+(key===a?length:-length))
      queue.push(other)
    }
  }
}
for(let i=0;i<strips.length;i++) {
  const {first,keys:[key]}=strips[i]
  const stop=strips[i+1]?.first??pulse.length
  for(let j=first+5;j<stop;j+=8) pulse[j]+=phases.get(key)
}
const arrays=[new Float32Array(water),new Uint32Array(faces),new Float32Array(deck),new Uint32Array(indices(deck)),
  new Float32Array(piers),new Uint32Array(indices(piers,true)),new Float32Array(pulse),new Uint32Array(pulseIndices),new Uint32Array(picks)]
for(const i of [1,3,5,7]) encode(arrays[i])
const header=new Uint32Array([0x33445948,...arrays.map(a=>a.length)]) // HYD3
const file=gzipSync(Buffer.concat([header,...arrays].map(a=>Buffer.from(a.buffer))),{level:9})
writeFileSync('data/visual.bin',file)
console.log('Compiled OSM mesh',{bytes:file.length,deckWays:ways.filter(w=>w.height).length,
  triangles:faces.length/3,majorWays:ways.filter(w=>w.major).length})
