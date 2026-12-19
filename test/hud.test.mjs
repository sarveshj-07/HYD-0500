import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {PMTiles} from 'pmtiles'
import {bbox,detail,hud,zoom} from '../src/config.mjs'
import {altitudeFraction,fromOverview,overview,width,height} from '../src/utils/overview.mjs'
import {encodeView,groups,parseView,readCamera} from '../src/utils/view.ts'
import {recordsInLayer} from '../src/utils/tile.ts'

const cam={center:[...detail.benchmark.center],zoom:16.55,pitch:55,bearing:-32}
const view={minute:510,windows:'auto',playing:false,layers:groups.map((_,i)=>({enabled:i%2===0,opacity:100-i*10}))}
const camera=hash=>readCamera(new URLSearchParams(hash.slice(1)))

test('overview projection round-trips map corners and the camera target, with bounded jumps',()=>{
  assert.deepEqual(overview([bbox[0],bbox[3]]),[0,0])
  assert.deepEqual(overview([bbox[2],bbox[1]]),[1,1])
  for(const p of [cam.center,[bbox[0],bbox[1]],[bbox[2],bbox[3]]]) {
    const q=fromOverview(...overview(p))
    assert(Math.abs(q[0]-p[0])<1e-9 && Math.abs(q[1]-p[1])<1e-9)
  }
  assert.deepEqual(fromOverview(-1,2),fromOverview(0,1))
  const png=readFileSync('data/overview.png')
  assert.equal(png.readUInt32BE(16),width)
  assert.equal(png.readUInt32BE(20),height)
})

test('altitude ruler covers four equal logarithmic decades and clamps its marker',()=>{
  assert.equal(altitudeFraction(1),0)
  assert.equal(altitudeFraction(1e6),1)
  for(let i=0;i<=4;i++) assert(Math.abs(altitudeFraction(10**(i+1))-i/4)<1e-8)
})

test('intro contains finite timed segments for the configured simulated people and cars',()=>{
  const input=gunzipSync(readFileSync('data/intro.bin'))
  const cars=input.readUInt32BE(0),people=input.readUInt32BE(4)
  assert(cars>0 && people>0 && cars+people===hud.intro.count)
  const values=new Float32Array(input.buffer,input.byteOffset+8,(input.length-8)/4)
  assert.equal(values.length%8,0)
  assert(values.every(Number.isFinite))
  const counts=[0,0]
  for(let i=0;i<values.length;i+=8) {
    assert(values[i+5]>0)
    if(values[i+4]===0) counts[values[i+7]]++
  }
  assert.deepEqual(counts,[cars,people])
})

test('view links round-trip disabled opacity, time, all feature types and supported overlays',()=>{
  const jobs=[
    {type:'route',mode:'walk',fastest:false,points:[cam.center,[78.4,17.4]]},
    {type:'reach',mode:'metro',center:cam.center},
    {type:'query',criteria:{type:'near',from:'hospital',near:'metro',distance:500}},
    {type:'query',criteria:{type:'lanes',min:4}},{type:'query',criteria:{type:'bridge'}}
  ]
  for(const kind of ['road','station','building','poi']) for(const overlay of jobs) {
    const selection={kind,id:3160510256012428,center:cam.center,tileZoom:16}
    const state={...view,overlay,selection}
    const hash=encodeView(cam,state,false)
    assert(hash.length<hud.maxLink)
    assert.deepEqual(camera(hash),cam)
    assert.deepEqual(parseView(hash),state)
  }
})

test('invalid links cannot launch unbounded worker jobs or inject display attributes',()=>{
  assert.equal(camera('#v=1&cam=80,20,18,10,0'),undefined)
  assert.equal(camera('#v=1&cam=78.4,17.4,Infinity,0,0'),undefined)
  assert.equal(camera('#v=1&cam=78.4,17.4,12,90,0'),undefined)
  assert.equal(parseView('#'+'x'.repeat(hud.maxLink)).invalid,true)
  const base=encodeView(cam,{},true)
  for(const job of [{type:'agents'},{type:'route',points:[],mode:'drive',fastest:true},
    {type:'route',points:Array(7).fill(cam.center),mode:'drive',fastest:true},
    {type:'reach',mode:'walk',center:[0,0]},
    {type:'query',criteria:{type:'near',from:'toString',near:'metro',distance:500}},
    {type:'query',criteria:{type:'lanes',min:-2}}]) {
    const v=parseView(base+'&a='+encodeURIComponent(JSON.stringify(job)))
    assert(v.invalid && !v.overlay)
  }
  const bad=parseView(base+'&sel=poi,1,16,78.45,17.45,forged&layers=101,-900&time=1440')
  assert(bad.invalid && !bad.selection && !bad.layers && bad.minute===undefined)
})

test('a feature link id resolves against a real local city tile and preserves typed tags',async()=>{
  const file=readFileSync('data/snapshot/city.pmtiles.0')
  const archive=new PMTiles({getKey:()=>hud.cityArchive,async getBytes(start,length) {
    const p=file.byteOffset+start
    return {data:file.buffer.slice(p,p+length)}
  }})
  const [lon,lat]=cam.center,n=2**zoom.max
  const x=Math.floor((lon+180)*n/360),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*n/2)
  const {data}=await archive.getZxy(zoom.max,x,y)
  const bytes=new Uint8Array(data)
  for(const layer of ['rail','roads','pois']) {
    const records=[...recordsInLayer(bytes,layer)]
    assert(records.length)
    const feature=records.find(r=>r.attrs.name)??records[0]
    const [hit]=recordsInLayer(bytes,layer,feature.id)
    assert.deepEqual(hit.attrs,feature.attrs)
    assert.deepEqual([...recordsInLayer(bytes,layer,-1)],[])
  }
})
