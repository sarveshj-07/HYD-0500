import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {bbox,interaction,style} from '../src/config.mjs'
import {geographic,project} from '../src/utils/space.mjs'
import {insert,candidates,intersection,screenRay} from '../src/utils/spatial.mjs'
import {indexPlaces,search} from '../src/utils/search.ts'

const read=(name)=>readFileSync('data/'+name)
const unpack=(name)=>JSON.parse(gunzipSync(read(name+'.bin')))
const directory=unpack('interaction')
const bookmarks=JSON.parse(read('bookmarks.json'))

test('bookmarks point to real indexed areas, lakes and landmarks',()=>{
  const index=indexPlaces(unpack('search'))
  assert.deepEqual(bookmarks.map(p=>p.name),['HITEC City','Durgam Cheruvu','Hussain Sagar','Charminar'])
  for(const {name,kind,center} of bookmarks) {
    const item=search(index,name)[0]
    assert.equal(item.kind,kind)
    assert.deepEqual(item.center,center)
    const [x,y]=center
    assert(x>=bbox[0] && y>=bbox[1] && x<=bbox[2] && y<=bbox[3])
    const [lng,lat]=geographic(...project(center))
    assert(Math.abs(lng-x)<1e-8 && Math.abs(lat-y)<1e-8)
  }
  for(const [q,expected] of [['hitech city',0],['hi-TEC ctiy',0],['duragm cheruvu',1],['husain sagar',2],['charminr',3]]) {
    const result=search(index,q)
    assert.equal(result[0]?.name,bookmarks[expected].name)
    assert(result.length<=interaction.search.limit)
  }
  assert.deepEqual(search(index,'   '),[])
  assert.equal(search(index,'hitec city').filter(p=>p.name==='HITEC City' && p.kind==='Metro station').length,1)
})

test('every road range independently inflates and links back to its component',()=>{
  const bytes=read('street-pages.bin'),seen=new Set(),groups=new Set()
  const {links,pages,decks}=directory
  let next=0
  for(const [first,start,size] of pages) {
    assert.equal(start,next)
    next+=size
    const table=JSON.parse(gunzipSync(bytes.subarray(start,next)))
    assert.equal(Math.min(...Object.keys(table).map(Number)),first)
    for(const [id,ways] of Object.entries(table)) {
      groups.add(Number(id))
      for(const [way,kind,coordinates] of ways) {
        assert.equal(links[way]??way,Number(id))
        assert(!seen.has(way))
        seen.add(way)
        assert(kind>=0 && kind<style.roads.length)
        if(way in decks) assert.equal(coordinates.length,0)
        else assert(coordinates.length>=2)
      }
    }
  }
  assert.equal(next,bytes.byteLength)
  assert(seen.size>groups.size)
  assert.equal(seen.size-groups.size,Object.keys(links).length)
  for(const id of Object.keys(decks)) assert(seen.has(Number(id)))
  for(const {id} of JSON.parse(read('platforms.json')).platforms) assert(directory.stations[id]?.metro)
})

test('grid deduplicates candidates across cells and excludes distant geometry',()=>{
  const grid=new Map()
  insert(grid,10,-12,-5,10,30,1)
  insert(grid,10,55,60,70,80,2)
  const ray={x:-10,y:0,dx:1,dy:1,ceiling:Infinity}
  assert.deepEqual([...candidates(grid,10,ray,28)],[1])
  assert.deepEqual([...candidates(grid,10,ray,70)],[1,2])
})

test('pitched picking intersects a facade and respects the camera plane',()=>{
  // Orthographic test projection x' = x - z, y' = y.
  const ray=screenRay([1,0,0,0,0,1,0,0,-1,0,1,0,0,0,0,1],50,50,100,100)
  const vertices=new Float32Array([4,-2,0,0,0,0,0, 4,2,0,0,0,0,0, 4,0,12,0,0,0,0])
  const face={vertices,indices:new Uint32Array([0,1,2])},range={first:0,count:3}
  assert.equal(intersection(face,range,ray),4)
  assert.equal(intersection(face,range,{...ray,ceiling:3}),-Infinity)
  assert.equal(intersection(face,range,{...ray,y:8}),-Infinity)
})
