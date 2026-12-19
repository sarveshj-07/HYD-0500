import test from 'node:test'
import assert from 'node:assert/strict'
import {closeSync,mkdtempSync,openSync,readFileSync,readSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {gzipSync} from 'node:zlib'
import {join} from 'node:path'
import {writeArchive} from '../src/data/combine.mjs'
import {PMTiles,zxyToTileId} from 'pmtiles'
import {bbox,detail,partBytes,zoom} from '../src/config.mjs'
import {metresPerWorld,origin} from '../src/utils/space.mjs'
import {buildTile} from '../src/workers/footprints.ts'
import {drawCounts} from '../src/core/draws.ts'

// Read the real snapshot before Vite assembles dist. A range may cross a part.
const archive=new PMTiles({
  getKey:()=>detail.blocks.archive,
  async getBytes(offset,length) {
    const data=new ArrayBuffer(length)
    let written=0
    while(written<length) {
      const pos=offset+written,index=Math.floor(pos/partBytes)
      const fd=openSync('data/snapshot/buildings.pmtiles.'+index,'r')
      try {
        const n=readSync(fd,new Uint8Array(data),written,length-written,pos%partBytes)
        assert(n>0)
        written+=n
      } finally {closeSync(fd)}
    }
    return {data}
  }
})

for(const z of [zoom.building,zoom.max]) test('HITEC City z'+z+' has indexed, clipped and height-accurate geometry',async()=>{
  const [lng,lat]=detail.benchmark.center,n=2**z
  const x=Math.floor((lng+180)/360*n),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n)
  const tile=await archive.getZxy(z,x,y)
  const {vertices,indices,footprints,maxHeight,records,grid,byId}=buildTile({x,y,z},new Uint8Array(tile.data))
  assert(footprints>0 && maxHeight>0 && maxHeight<=detail.blocks.maxHeight)
  assert.equal(records.length,footprints)
  assert.equal(new Set([...grid.values()].flat()).size,footprints)
  let offset=0
  for(const record of records) {
    assert(byId.get(record.id).includes(record))
    assert.equal(record.first,offset)
    assert(record.tags.height>0)
    assert(['default','overture','osm','levels'].includes(record.tags.height_source))
    offset+=record.count
  }
  assert.equal(offset,indices.length)
  assert(vertices.every(Number.isFinite))
  assert.equal(indices.length%3,0)
  assert(indices.every(i=>i<vertices.length/7))
  const width=metresPerWorld/n,left=(x/n-origin[0])*metresPerWorld,top=(y/n-origin[1])*metresPerWorld
  let roofs=0,walls=0,tallest=0
  for(let i=0;i<vertices.length;i+=7) {
    const [px,py,h,height,,light]=vertices.subarray(i,i+6)
    assert(px>=left-.01 && px<=left+width+.01)
    assert(py>=top-.01 && py<=top+width+.01)
    assert(height>0 && (h===0 || h===height))
    if(light===-1) {
      assert.equal(h,height)
      tallest=Math.max(tallest,h)
      roofs++
    } else {
      assert(light>=0 && light<=1)
      walls++
    }
  }
  assert(Math.abs(tallest-maxHeight)<.01)
  assert(roofs>=3*footprints && walls>0)
})

test('empty tiles, missing geometry and malformed commands cannot create buildings',()=>{
  const tile={x:0,y:0,z:zoom.max}
  const empty=buildTile(tile,new Uint8Array())
  assert.equal(empty.indices.length+empty.vertices.length+empty.footprints,0)
  assert.throws(()=>buildTile(tile,Uint8Array.of(26,64)),/Truncated/)
})

test('site and platform anchors are distinct with valid coordinates and track tangents',()=>{
  const sites=JSON.parse(readFileSync('data/sites.geojson','utf8')).features
  assert(new Set(sites.map(s=>s.id)).size===sites.length)
  assert(sites.some(s=>s.properties.name==='Charminar'))
  assert(sites.some(s=>s.properties.symbol==='tech'))
  for(const {geometry:{coordinates:[x,y]}} of sites) assert(x>=bbox[0]&&x<=bbox[2]&&y>=bbox[1]&&y<=bbox[3])
  const {platforms,duplicates}=JSON.parse(readFileSync('data/platforms.json','utf8'))
  assert(platforms.length>0)
  for(const p of platforms) {
    assert(!duplicates.includes(p.id))
    assert(p.height>0 && Math.abs(Math.hypot(p.ux,p.uy)-1)<1e-6)
  }
})

test('profiling counts a complete GL frame, resets and releases instrumentation',()=>{
  let close
  const map={on(_event,callback){close=callback},off(_event,callback){assert.equal(callback,close);close=undefined}}
  let calls=0
  const draw=()=>{calls++}
  const gl={TRIANGLES:4,TRIANGLE_STRIP:5,TRIANGLE_FAN:6,drawArrays:draw,drawElements:draw,drawArraysInstanced:draw,drawElementsInstanced:draw}
  const counts=drawCounts(gl,map)
  gl.drawElements(4,12,0,0)
  gl.drawArrays(5,0,8)
  gl.drawArraysInstanced(4,0,3,5)
  gl.drawElementsInstanced(6,5,0,0,3)
  close()
  assert.equal(calls,4)
  assert.deepEqual(counts.frame,{drawCalls:4,triangles:24})
  close()
  assert.deepEqual(counts.frame,{drawCalls:0,triangles:0})
  counts.dispose()
  assert.equal(gl.drawElements,draw)
  assert.equal(close,undefined)
})

test('standard PMTiles reader recovers both original HITEC layers and the city-only zoom',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'hyd-archive-'))
  t.after(()=>rmSync(dir,{recursive:true,force:true}))
  const file=join(dir,'combined.pmtiles')
  const read=(key,bytes)=>new PMTiles({
    getKey:()=>key,
    getBytes:async(offset,length)=>({data:Uint8Array.from(bytes.subarray(offset,offset+length)).buffer})
  })
  const input=readFileSync('data/snapshot/city.pmtiles.0')
  const city=read('city',input)
  const metadata=await city.getMetadata()
  metadata.vector_layers.push(...(await archive.getMetadata()).vector_layers)
  const samples=[],tiles=new Map()
  for(const z of [zoom.min,zoom.building,zoom.max]) {
    const [lon,lat]=detail.benchmark.center,n=2**z
    const x=Math.floor((lon+180)/360*n),y=Math.floor((1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)/2*n)
    const parts=[Buffer.from((await city.getZxy(z,x,y)).data)]
    if(z>=zoom.building) parts.push(Buffer.from((await archive.getZxy(z,x,y)).data))
    samples.push({z,x,y,expected:Buffer.concat(parts)})
    tiles.set(zxyToTileId(z,x,y),parts.map(data=>gzipSync(data)))
  }
  writeArchive(file,input.subarray(0,127),metadata,tiles)
  const combined=read('combined',readFileSync(file))
  assert.equal((await combined.getMetadata()).vector_layers.length,7)
  for(const {z,x,y,expected} of samples) {
    assert.deepEqual(Buffer.from((await combined.getZxy(z,x,y)).data),expected)
  }
})
