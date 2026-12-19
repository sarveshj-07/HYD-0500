// Run on the committed snapshot, independent of Vite, GPU, or network speed.
// Include message delivery and transfer of the actual route or field buffer.
import {isMainThread,parentPort,Worker} from 'node:worker_threads'
import {once} from 'node:events'
import {readFileSync} from 'node:fs'
import {gunzipSync} from 'node:zlib'
import {Network} from '../src/workers/network.ts'
import {reach} from '../src/workers/field.ts'
import {analysis} from '../src/config.mjs'

const pairs=[
  [[78.30,17.50],[78.58,17.32]],
  [[78.30,17.35],[78.60,17.50]],
  [[78.25,17.25],[78.65,17.55]]
]
const centers=[[78.38323,17.449],[78.47464,17.3616],[78.443,17.422]]
const repeat=3
if(isMainThread) {
  const worker=new Worker(new URL(import.meta.url))
  async function time(job) {
    const start=performance.now()
    worker.postMessage(job)
    const [reply]=await once(worker,'message')
    if(!reply) throw Error('Empty reply')
    return performance.now()-start
  }
  async function measure(label,jobs,target) {
    const samples=[]
    for(let i=0;i<repeat;i++) for(const job of jobs) samples.push(await time(job))
    samples.sort((a,b)=>a-b)
    const peak=samples.at(-1)
    console.log(label+' ('+samples.length+') · median',samples[Math.floor(samples.length/2)].toFixed(1),
      'ms · max',peak.toFixed(1),'ms · target <',target,'ms',peak<target?'PASS':'MISS')
    if(peak>=target) process.exitCode=1
  }
  try {
    for(const mode of ['drive','walk']) {
      console.log(mode,'local read and index',Math.round(await time({mode})),'ms')
      for(const fastest of [true,false]) await measure(mode+(fastest?' fastest':' shortest'),
        pairs.map(points=>({points,fastest})),analysis.targets.route)
      for(const metro of mode==='walk'?[false,true]:[false])
        await measure((metro?'metro':mode)+' 20 min',centers.map(center=>({center,metro})),analysis.targets.reach)
    }
  } finally {await worker.terminate()}
} else {
  let network
  parentPort.on('message',({mode,points,fastest,center,metro})=>{
    if(mode) {
      const driving=mode==='drive'
      const raw=driving?readFileSync('data/snapshot/roads.bin.0'):gunzipSync(readFileSync('data/walk.bin'))
      const lines=driving?[]:JSON.parse(readFileSync('data/metro.json'))
      network=new Network(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength),lines)
      parentPort.postMessage(network.connected)
    } else if(points) {
      const result=network.route(points,fastest)
      parentPort.postMessage(result,[result.segments.buffer])
    } else {
      const result=reach(network,center,metro)
      parentPort.postMessage(result,[result.pixels.buffer])
    }
  })
}
