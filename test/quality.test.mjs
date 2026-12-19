import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {controller} from '../src/core/quality.ts'
import {levelIndex} from '../src/core/resolution.ts'
import {JourneyPool} from '../src/layers/journeys.ts'
import {performanceBudget,quality,analysis} from '../src/config.mjs'

test('Auto requires sustained pressure and longer sustained headroom at both targets',()=>{
  for(const target of [performanceBudget.desktopFps,performanceBudget.mobileFps]) {
    const meter=controller()
    const sample=(ratio,n)=>{
      const dt=ratio*1000/target
      const frames=Math.max(quality.minFrames,Math.ceil(quality.sampleMs/dt))
      let result=0
      for(let i=0;i<frames*n;i++) result+=meter.sample(dt,target)
      return result
    }
    assert.equal(sample(1.5,quality.drops-1),0)
    assert.equal(meter.sample(quality.gapMs+1,target),0)
    assert.equal(sample(1.5,quality.drops-1),0)
    assert.equal(sample(1.5,1),-1)
    assert.equal(sample(1,quality.raises-1),0)
    assert.equal(sample(1.08,1),0)
    assert.equal(sample(1,quality.raises),1)
    meter.reset()
    assert.equal(meter.sample(0,target),0)
  }
})

test('manual settings override device defaults and all levels monotonically scale load',()=>{
  assert.equal(levelIndex(false,'auto'),2)
  assert.equal(levelIndex(true,'unknown'),1)
  for(const [i,v] of quality.levels.entries()) {
    for(const mobile of [true,false]) assert.equal(levelIndex(mobile,v.name),i)
    if(i) {
      const prior=quality.levels[i-1]
      assert(v.scale>prior.scale && v.agents>prior.agents)
    }
  }
})

test('pooled trip slots reproduce the active intervals of the shipped simulated journeys',()=>{
  const bytes=gunzipSync(readFileSync('data/intro.bin'))
  const cars=bytes.readUInt32BE(0),people=bytes.readUInt32BE(4)
  const paths=new Float32Array(bytes.buffer,bytes.byteOffset+8,(bytes.length-8)/4)
  const pool=new JourneyPool(cars+people)
  const slots=pool.slots
  const period=analysis.simulation.period
  pool.assign({cars,people,paths})
  assert.equal(pool.count,cars+people)
  const active=(data,t)=>{
    const result=[]
    for(let i=0;i<data.length;i+=8) {
      const phase=(t+data[i+6])%period-data[i+4]
      if(phase>=0 && phase<data[i+5]) result.push(...data.slice(i,i+8))
    }
    return result
  }
  for(const time of [0,1,8,14,period-.1,period+.1,period*3+8,0]) {
    pool.update(time)
    assert.deepEqual(active(slots,time),active(paths,time))
    assert.equal(pool.update(time),false)
  }
  pool.assign()
  assert.equal(pool.count,0)
  pool.assign({cars,people,paths})
  assert.equal(pool.slots,slots)
  assert.equal(pool.update(0),true)
})
