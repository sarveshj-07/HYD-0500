import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {gunzipSync} from 'node:zlib'
import {analysis,bbox} from '../src/config.mjs'
import {RoadGraph,walkable} from '../src/data/graph.mjs'
import {project} from '../src/utils/space.mjs'
import {density,sunlight,localMinute} from '../src/utils/daylight.ts'
import {Network} from '../src/workers/network.ts'
import {reach,limit} from '../src/workers/field.ts'
import {journeys} from '../src/workers/agents.ts'
import {queryIndex} from '../src/workers/queries.ts'

const bytes=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength)
const routes=JSON.parse(readFileSync('data/metro.json'))
const walk=new Network(bytes(gunzipSync(readFileSync('data/walk.bin'))),routes)
const drive=new Network(bytes(readFileSync('data/snapshot/roads.bin.0')))
const start=[78.38323,17.449],end=[78.47464,17.3616]

test('walking eligibility respects pedestrian access, directions and slower steps',t=>{
  assert(walkable({highway:'footway'}))
  assert(!walkable({highway:'motorway'}))
  assert(!walkable({highway:'footway',access:'private'}))
  assert(!walkable({highway:'residential',foot:'no'}))
  assert(walkable({highway:'path',access:'private',foot:'yes'}))
  const folder=mkdtempSync(join(tmpdir(),'hyd-graph-'))
  t.after(()=>rmSync(folder,{recursive:true,force:true}))
  const graph=new RoadGraph(true),file=join(folder,'foot.bin')
  graph.addWay(1,{highway:'residential',oneway:'yes'},[start,end],[1,2])
  graph.addWay(2,{highway:'steps','oneway:foot':'-1'},[start,end],[1,2])
  graph.save(file)
  const g=new Network(bytes(readFileSync(file)))
  assert.deepEqual([...g.speed],[48,48,24,0])
  assert.equal(g.to[2],g.snap(start))
  assert.throws(()=>new Network(new ArrayBuffer(24)),/Invalid HYD/)
})

test('A* agrees with exhaustive Dijkstra on the real drive and walk networks',()=>{
  for(const g of [drive,walk]) {
    assert(g.connected>0 && g.connected<=g.x.length)
    const times=[]
    for(const fastest of [true,false]) {
      const r=g.route([start,end],fastest)
      times.push(r)
      g.search(g.snap(start),-1,fastest)
      const cost=g.costs[g.snap(end)]
      assert(Math.abs((fastest?r.seconds:r.metres)-cost)<1e-5)
      assert(r.metres>0 && r.seconds>0)
      for(let i=6;i<r.segments.length;i+=6) {
        assert.equal(r.segments[i],r.segments[i-4])
        assert.equal(r.segments[i+1],r.segments[i-3])
      }
    }
    assert(times[0].seconds<=times[1].seconds && times[1].metres<=times[0].metres)
    assert.throws(()=>g.route([start,start],true),/same junction/)
    assert.throws(()=>g.snap([0,0]),/No connected street/)
  }
})

test('a via point joins two directed legs with cumulative distance',()=>{
  const via=[78.443,17.422]
  const r=drive.route([start,via,end],true)
  const a=drive.route([start,via],true),b=drive.route([via,end],true)
  assert.equal(r.points.length,3)
  assert(Math.abs(r.metres-a.metres-b.metres)<1e-5)
  assert.equal(r.segments[a.segments.length+4],Math.fround(a.metres))
})

test('reach field carries all three time bands and caps travel at 20 minutes',()=>{
  assert.deepEqual(analysis.field.minutes,[5,10,20])
  for(const g of [drive,walk]) {
    const field=reach(g,start,false)
    assert(field.visited>0)
    for(const n of g.settled.subarray(0,field.visited)) assert(g.costs[n]<=limit)
    assert.equal(field.pixels.length,analysis.field.resolution**2)
    assert(field.pixels.includes(0) && field.pixels.includes(255))
    assert(field.pixels.some(t=>t>63 && t<127))
    assert(field.pixels.some(t=>t>127 && t<255))
  }
})

test('mapped metro boardings incur a penalty and increase reachable streets at HITEC City',()=>{
  assert(routes.length && routes.every(line=>line.relation && line.stops.length>1))
  let count=0
  for(const [from,edges] of walk.transit) if(from<walk.x.length) for(const e of edges) {
    assert(e.node>=walk.x.length && e.seconds>=analysis.graph.transfer)
    count++
  }
  assert.equal(count,routes.reduce((total,line)=>total+line.stops.length,0))
  const base=reach(walk,start,false),metro=reach(walk,start,true)
  assert(metro.visited>base.visited)
})

test('spatial query excludes self, deduplicates nearby matches and counts multipart ways once',()=>{
  const run=queryIndex({points:[['a',78.4,17.4],['b',78.4002,17.4],['b',78.4003,17.4],['a',78.5,17.5]],
    roads:[[4,1,[[start,end],[end,start]]],[2,0,[[start,end]]]]})
  const near={type:'near',from:'a',near:'b',distance:50}
  assert.equal(run(near).count,1)
  assert.equal(run({...near,distance:5}).count,0)
  assert.equal(run({...near,near:'a'}).count,0)
  assert.equal(run({type:'lanes',min:4}).count,1)
  const match=run({type:'bridge'})
  assert.equal(match.count,1)
  assert.equal(match.segments.length,12)
})

test('query snapshot has bounded geometry and indexed hospital and road matches',()=>{
  const data=JSON.parse(gunzipSync(readFileSync('data/query.bin')))
  const run=queryIndex(data)
  for(const [,,parts] of data.roads) for(const line of parts) for(const [x,y] of line)
    assert(x>=bbox[0] && x<=bbox[2] && y>=bbox[1] && y<=bbox[3])
  const places=run({type:'near',from:'hospital',near:'metro',distance:500})
  assert(places.count>0 && places.centers.length===2*places.count)
  assert.equal(run({type:'lanes',min:4}).count,data.roads.filter(r=>r[0]>=4).length)
  assert.equal(run({type:'bridge'}).count,data.roads.filter(r=>r[1]).length)
})

test('agents follow permitted graph arcs for both travel modes',()=>{
  const [x,y]=project(start)
  const {cars,people,paths}=journeys(drive,walk,[x-500,y-500,x+500,y+500],30)
  assert(cars>0 && people>0 && cars+people===30)
  assert(paths.length>=30*8)
  for(let i=0;i<paths.length;i+=8) {
    const [a,b,c,d,time,duration,phase,foot]=paths.subarray(i,i+8)
    const g=foot?walk:drive
    assert(time<analysis.simulation.period && phase<analysis.simulation.period && duration>0)
    let connected=false
    g.nearby([a,b,a,b],u=>{
      if(g.x[u]!==a || g.y[u]!==b) return
      for(let e=g.head[u];e>=0;e=g.next[e]) {
        const v=g.to[e]
        if(g.speed[e] && g.x[v]===c && g.y[v]===d) connected=true
      }
    })
    assert(connected)
  }
})

test('IST, north-based sun bearing, twilight and simulated peak demand',()=>{
  const day=Date.UTC(2026,2,21)
  assert.equal(localMinute(day),330)
  assert.equal(localMinute(day-330*60000),0)
  assert(sunlight(720,day).altitude>60)
  assert.equal(sunlight(720,day).day,1)
  assert.equal(sunlight(0,day).day,0)
  assert(sunlight(480,day).azimuth<180 && sunlight(960,day).azimuth>180)
  assert(density(540)>density(120) && density(1110)>density(120))
  assert.equal(density(1440),density(0))
})

test('busy worker coalesces obsolete route requests and ignores canceled results',async t=>{
  const {compute}=await import('../src/core/compute.ts')
  const saved={Worker:globalThis.Worker,document:globalThis.document,window:globalThis.window}
  const sent=[],received=[]
  let worker,terminated=false
  globalThis.window=globalThis
  globalThis.document={baseURI:'https://example.com/map/'}
  globalThis.Worker=class {
    constructor(){worker=this}
    postMessage(packet){sent.push(packet)}
    terminate(){terminated=true}
  }
  const control=new AbortController()
  t.after(()=>{control.abort();Object.assign(globalThis,saved)})
  const client=compute(control.signal)
  const ask=mode=>client.send('map',{type:'reach',center:start,mode},r=>received.push(r.id))
  ask('walk');ask('drive');ask('metro')
  assert.equal(sent.length,1)
  assert.equal(sent[0].driveURL,'https://example.com/map/data/roads.bin')
  worker.onmessage({data:{id:1}})
  assert.deepEqual(received,[])
  assert.deepEqual(sent.map(p=>p.job.mode),['walk','metro'])
  worker.onmessage({data:{id:3}})
  ask('walk')
  client.cancel('map')
  worker.onmessage({data:{id:4}})
  assert.deepEqual(received,[3])
  control.abort()
  assert(terminated)
})
