import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs'
import { bbox, graph, levelMetres, zoom } from '../src/config.mjs'
import { clip, direction, drivable, edgeBytes, headerBytes, metres, nodeBytes, RoadGraph } from '../src/data/graph.mjs'
import { grade, metresTag, roadMinZoom } from '../src/data/osm.mjs'
import { inspectGraph } from '../src/data/verify.mjs'

// Mathematical fixtures only. None of these records is part of the distributed dataset.
test('metres, feet and malformed heights', () => {
  assert.equal(metresTag('20.5 m'),20.5)
  assert.equal(metresTag('7,5 metres'),7.5)
  assert.equal(metresTag("10' 6\""),3.2)
  assert.equal(metresTag('10 ft'),3.048)
  assert.equal(metresTag('3;8'),undefined)
  assert.equal(metresTag('6 storeys'),undefined)
})
test('class and link priorities', () => {
  assert(roadMinZoom('motorway') < roadMinZoom('primary'))
  assert(roadMinZoom('primary') < roadMinZoom('residential'))
  assert.equal(roadMinZoom('motorway_link'),zoom.linkMin)
  assert.equal(roadMinZoom('raceway'),undefined)
})
test('structure layer and measured elevation are independent', () => {
  assert.equal(grade({bridge:'viaduct'}).offset_m,levelMetres)
  assert.equal(grade({bridge:'yes',layer:'0'}).offset_m,0)
  assert.equal(grade({bridge:'no'}).offset_m,0)
  assert.equal(grade({tunnel:'yes'}).offset_m,-levelMetres)
  assert.deepEqual(grade({layer:'2',ele:'515 m'}),{layer:2,offset_m:2*levelMetres,elevation_m:515})
})
test('motor access and explicit oneway override implicit rules', () => {
  assert.equal(direction({highway:'motorway'}),1)
  assert.equal(direction({junction:'roundabout'}),1)
  assert.equal(direction({junction:'roundabout',oneway:'no'}),0)
  assert.equal(direction({oneway:'-1'}),-1)
  assert(!drivable({highway:'footway'}))
  assert(!drivable({highway:'service',access:'private'}))
  assert(drivable({highway:'service',access:'no',motor_vehicle:'yes'}))
  assert(!drivable({highway:'primary',oneway:'reversible'}))
})
test('haversine metres and segment clipping', () => {
  assert(Math.abs(metres([0,0],[0,1])-111195.08)<0.1)
  const [w,s,e,n] = bbox
  assert.deepEqual(clip([w-1,s],[e+1,s]),[[w,s],[e,s]])
  assert.equal(clip([w-1,s],[w-1,n]),undefined)
  assert.deepEqual(clip([e,n+1],[e,s-1]),[[e,n],[e,s]])
})
test('graph preserves grade separation, directed reverse edges and shared junctions', t => {
  mkdirSync('work',{recursive:true})
  const dir=mkdtempSync('work/test-')
  t.after(()=>rmSync(dir,{recursive:true}))
  const path=dir+'/test.bin'
  const [x,y]=bbox
  const a=[x+0.01,y+0.01],b=[x+0.02,y+0.01],c=[x+0.03,y+0.01]
  const g = new RoadGraph()
  g.addWay(1,{highway:'primary',oneway:'-1'},[a,b],[10,11])
  g.addWay(2,{highway:'residential'},[b,c],[11,12])
  g.addWay(3,{highway:'motorway',bridge:'yes'},[a,b],[13,14])
  g.save(path)
  const {nodes,edges,oneway}=inspectGraph(path)
  assert.deepEqual([nodes,edges,oneway],[5,3,2])
  const bytes=readFileSync(path), start=headerBytes+nodeBytes*nodes
  assert.equal(bytes.readUInt32LE(start),1)
  assert.equal(bytes.readUInt32LE(start+4),0)
  assert.equal(bytes[start+17],graph.speedKmh.primary)
  assert.equal(bytes[start+edgeBytes+18],0)
  assert.throws(()=>g.addWay(2,{highway:'trunk'},[b,c],[1]))
})
