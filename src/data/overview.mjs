// Regenerate the north-up reference image and short traffic preview from
// the same unsimplified OSM geometry and graph snapshot as the application.
import {readFileSync,writeFileSync,createReadStream} from 'node:fs'
import {createInterface} from 'node:readline'
import {crc32,deflateSync,gunzipSync,gzipSync} from 'node:zlib'
import {hud,camera,palette,visual} from '../config.mjs'
import {overview,width,height} from '../utils/overview.mjs'
import {project} from '../utils/space.mjs'
import {Network} from '../workers/network.ts'
import {journeys} from '../workers/agents.ts'

const factor=hud.overviewSample,W=width*factor,H=height*factor
const keys=['ground','park','water','collector','secondary','primary','arterial','rail']
const colors=keys.map(key=>Buffer.from(palette[key].slice(1),'hex'))
const raster=new Uint8Array(W*H)
const pixel=p=>{const [x,y]=overview(p);return [W*x,H*y]}
// A higher index always wins. The result is independent of the order in
// which osmium emits overlapping areas and split road ways.
function line(coords,kind) {
  const ink={secondary:3,primary:4,trunk:5,motorway:6,rail:7}[kind]
  if(!ink) return
  const r=hud.overview[kind]*factor/2
  let [x,y]=pixel(coords[0])
  for(let i=1;i<coords.length;i++) {
    const [a,b]=pixel(coords[i]),dx=a-x,dy=b-y,steps=Math.max(1,Math.ceil(Math.hypot(dx,dy)))
    for(let j=0;j<=steps;j++) {
      const u=x+dx*j/steps,v=y+dy*j/steps
      for(let t=Math.max(0,Math.ceil(v-r));t<=v+r && t<H;t++)
        for(let s=Math.max(0,Math.ceil(u-r));s<=u+r && s<W;s++) if((s-u)**2+(t-v)**2<=r*r) {
          const k=t*W+s
          raster[k]=Math.max(ink,raster[k])
        }
    }
    x=a;y=b
  }
}
function area(rings,ink) {
  // Even-odd scanline fill preserves islands and polygon holes.
  const rows=new Map()
  for(const ring of rings) {
    let [x,y]=pixel(ring.at(-1))
    for(const p of ring) {
      const [a,b]=pixel(p)
      for(let j=Math.max(0,Math.ceil(Math.min(y,b)));j<Math.max(y,b) && j<H;j++) {
        if(!rows.has(j)) rows.set(j,[])
        rows.get(j).push(x+(a-x)*(j-y)/(b-y))
      }
      x=a;y=b
    }
  }
  for(const [y,xs] of rows) {
    xs.sort((a,b)=>a-b)
    for(let j=1;j<xs.length;j+=2)
      for(let x=Math.max(0,Math.ceil(xs[j-1]));x<xs[j] && x<W;x++) raster[y*W+x]=Math.max(ink,raster[y*W+x])
  }
}
const input=createInterface({input:createReadStream('work/city.geojsonl')})
for await(const row of input) {
  const {geometry:{type,coordinates:c},properties:p,tippecanoe:{layer}}=JSON.parse(row)
  if(type==='LineString') {
    if(layer==='roads') line(c,p.highway)
    if(layer==='rail' && visual.metro.includes(p.railway)) line(c,'rail')
  }
  if(layer!=='water' && !(layer==='landuse' && p.park)) continue
  const ink=layer==='water'?2:1
  if(type==='Polygon') area(c,ink)
  if(type==='MultiPolygon') for(const part of c) area(part,ink)
}
if(!raster.includes(6) || !raster.includes(7) || !raster.includes(2)) throw Error('Incomplete overview')
// PNG truecolor, filter type 0 per row. Average subpixels before deflating.
const raw=Buffer.alloc((width*3+1)*height)
for(let y=0;y<height;y++) for(let x=0;x<width;x++) for(let k=0;k<3;k++) {
  let sum=0
  for(let dy=0;dy<factor;dy++) for(let dx=0;dx<factor;dx++)
    sum+=colors[raster[(y*factor+dy)*W+x*factor+dx]][k]
  raw[y*(width*3+1)+1+x*3+k]=Math.round(sum/(factor*factor))
}
function word(n) {const b=Buffer.alloc(4);b.writeUInt32BE(n);return b}
function chunk(tag,bytes) {
  const content=Buffer.concat([Buffer.from(tag),bytes])
  return Buffer.concat([word(bytes.length),content,word(crc32(content))])
}
const header=Buffer.concat([word(width),word(height),Buffer.from([8,2,0,0,0])])
const png=Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(raw)),chunk('IEND',Buffer.alloc(0))])
writeFileSync('data/overview.png',png)

// Preserve the regular simulation's allowed directions and timings without
// fetching the two citywide graphs when someone only watches the intro.
const cfg=hud.intro
let seed=cfg.seed
const random=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/2**32)
function network(bytes){return new Network(bytes.buffer.slice(bytes.byteOffset,bytes.byteOffset+bytes.length))}
const drive=network(readFileSync('data/snapshot/roads.bin.0'))
const walk=network(gunzipSync(readFileSync('data/walk.bin')))
const [x,y]=project([camera.longitude,camera.latitude])
const result=journeys(drive,walk,[x-cfg.halfWidth,y-cfg.halfHeight,x+cfg.halfWidth,y+cfg.halfHeight],cfg.count,random)
if(!result.cars || !result.people) throw Error('Missing preview journeys')
const preview=gzipSync(Buffer.concat([word(result.cars),word(result.people),Buffer.from(result.paths.buffer)]))
writeFileSync('data/intro.bin',preview)
console.log('Overview',width,height,png.length,'bytes. Simulated journeys',result.cars,result.people,preview.length,'bytes.')
