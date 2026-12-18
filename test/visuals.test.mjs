import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {style,visual,zoom} from '../src/config.mjs'
import {metresPerWorld,origin,project,roadIndex,normal,interpolate} from '../src/utils/space.mjs'
import {encode,decode,chunks} from '../src/utils/mesh.mjs'

test('local metres map back to normalized Mercator at street precision',()=>{
  const [lng,lat]=[78.407036,17.432]
  const [x,y]=project([lng,lat])
  assert.deepEqual(project(visual.origin),[0,0])
  const scale=512*2**19
  const mx=(lng+180)/360
  const my=(1-Math.log(Math.tan(Math.PI/4+Math.PI*lat/360))/Math.PI)/2
  assert(Math.abs(origin[0]+Math.fround(x)/metresPerWorld-mx)*scale<.01)
  assert(Math.abs(origin[1]+Math.fround(y)/metresPerWorld-my)*scale<.01)
})

test('ribbon normals are bounded and match the map hierarchy',()=>{
  const road=[[0,0],[5,0],[5,5],[5.01,0]]
  assert.deepEqual(normal(road,0),[0,1])
  assert.deepEqual(normal(road,1).map(Math.round),[-1,1])
  for(let i=0;i<road.length;i++) assert(Math.hypot(...normal(road,i))<=visual.road.miterLimit+1e-6)
  for(const [i,c] of style.roads.entries()) {
    for(const k of c.kinds) assert.equal(roadIndex(k),i)
    for(const [j,z] of style.zooms.entries()) assert(Math.abs(interpolate(c.width,z)-c.width[j])<1e-10)
  }
  assert.equal(roadIndex('footway'),style.roads.length-1)
  assert(visual.reveal.durationMs>0 && visual.reveal.durationMs<1200)
})

test('mesh index codec handles negative deltas and repeated indices',()=>{
  const indices=Uint32Array.of(0,1,2,2,1,3,8352,601,500000,0)
  assert.deepEqual(decode(encode(indices.slice())),indices)
})

test('all shipped OSM mesh arrays are valid and spatial blocks cover every triangle',()=>{
  const {buffer}=gunzipSync(readFileSync('data/visual.bin'))
  const header=new Uint32Array(buffer,0,10)
  assert.equal(header[0],0x33445948)
  let offset=header.byteLength
  const parts=Array.from(header.slice(1),(size,i)=>{
    const Type=i%2===1||i===8?Uint32Array:Float32Array
    const array=new Type(buffer,offset,size)
    offset+=array.byteLength
    assert(size>0 && array.every(Number.isFinite))
    return i%2===1?decode(array):array
  })
  assert.equal(offset,buffer.byteLength)
  for(const i of [0,2,4,6]) {
    const stride=i?8:2
    const vertices=parts[i],indices=parts[i+1]
    assert.equal(vertices.length%stride,0)
    assert.equal(indices.length%3,0)
    assert(indices.every(n=>n<vertices.length/stride))
    let cursor=0
    for(const b of chunks(vertices,indices,stride)) {
      assert.equal(b.start,cursor)
      assert(b.end-b.start<=3*visual.cull.maxTriangles)
      for(;cursor<b.end;cursor++) {
        const index=indices[cursor]*stride
        assert(b.x0<=vertices[index] && vertices[index]<=b.x1)
        assert(b.y0<=vertices[index+1] && vertices[index+1]<=b.y1)
      }
    }
    assert.equal(cursor,indices.length)
  }
  const decks=parts[2],picks=parts[8]
  let hasMetro=false,hasFlyover=false
  for(let j=0;j<decks.length;j+=8) {
    assert(decks[j+2]>=0)
    assert(decks[j+7]>=zoom.min && decks[j+7]<=zoom.max)
    if(decks[j+2]>0 && decks[j+6]===style.roads.length) hasMetro=true
    if(decks[j+2]>0 && decks[j+6]===roadIndex('motorway')) hasFlyover=true
  }
  assert(hasMetro && hasFlyover)
  assert.equal(picks.length%3,0)
  for(let j=0;j<picks.length;j+=3) {
    assert(picks[j]>0 && picks[j+2]>1)
    assert(picks[j+1]+picks[j+2]*2<=decks.length/8)
    assert(decks[picks[j+1]*8+6]<style.roads.length)
  }
})
