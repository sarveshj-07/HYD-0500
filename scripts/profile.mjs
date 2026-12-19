// Local Chromium profiling with Node built-ins. A private DevTools pipe avoids
// opening a debugging port or accessing the user's real browser profile.
import {spawn} from 'node:child_process'
import {mkdtemp,rm} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {setTimeout as wait} from 'node:timers/promises'
import {once} from 'node:events'
import {lab,detail,performanceBudget} from '../src/config.mjs'

const [mode='auto',origin='http://127.0.0.1:4173/',...flags]=process.argv.slice(2)
const url=new URL(origin)
if(!['localhost','127.0.0.1','[::1]'].includes(url.hostname)||url.protocol!=='http:') throw Error('Use the local preview URL.')
if(!['auto','high','mobile','pan','startup'].includes(mode)) throw Error('Use auto, high, mobile, pan or startup.')
const pan=mode==='pan',mobile=mode==='mobile',startup=mode==='startup'
if(!startup) url.searchParams.set('profile','hitec')
const dir=await mkdtemp(join(tmpdir(),'hyd-lab-'))
const chrome=spawn(process.env.CHROME_PATH||'chromium',[
  '--headless','--no-first-run','--no-default-browser-check','--disable-dev-shm-usage',
  '--user-data-dir='+dir,'--remote-debugging-pipe',...flags,'about:blank'
],{stdio:['ignore','ignore','ignore','pipe','pipe']})
const pending=new Map()
let serial=0,sessionId,buffer=''
function fail(error) {
  for(const task of pending.values()) task.reject(error)
  pending.clear()
}
chrome.on('error',fail)
chrome.on('exit',()=>fail(Error('Chromium exited. Check CHROME_PATH and browser flags.')))
chrome.stdio[4].setEncoding('utf8')
chrome.stdio[4].on('data',chunk=>{
  buffer+=chunk
  let end
  while((end=buffer.indexOf('\0'))>=0) {
    const {id,error,result}=JSON.parse(buffer.slice(0,end))
    buffer=buffer.slice(end+1)
    const task=pending.get(id)
    if(task) {
      pending.delete(id)
      if(error) task.reject(Error(error.message))
      else task.resolve(result)
    }
  }
})
async function send(method,params={}) {
  const id=++serial
  const message=JSON.stringify({method,params,id,sessionId})
  const timeout=setTimeout(()=>pending.get(id)?.reject(Error(method+' timed out')),performanceBudget.loadTimeout)
  try {
    return await new Promise((resolve,reject)=>{
      pending.set(id,{resolve,reject})
      chrome.stdio[3].write(message+'\0')
    })
  } finally {clearTimeout(timeout);pending.delete(id)}
}
async function evaluate(expression) {
  const {result,exceptionDetails}=await send('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true})
  if(exceptionDetails) throw Error(exceptionDetails.exception?.description??exceptionDetails.text)
  return result.value
}
async function until(expression) {
  const start=Date.now()
  while(!await evaluate(expression)) {
    if(Date.now()-start>performanceBudget.loadTimeout) throw Error('Timed out waiting for '+expression)
    await wait(100)
  }
}

function instrument() {
  window.tasks=[]
  new PerformanceObserver(list=>{
    for(const entry of list.getEntries()) window.tasks.push(Math.round(entry.duration))
  }).observe({entryTypes:['longtask']})
}
// Independent frame sampling also works on the previous version, where
// the profiler omitted frame timing for the mobile default (Clean).
function countPaints() {
  let seen=false,start=0
  window.intervals=[]
  const proto=WebGL2RenderingContext.prototype,draw=proto.drawElements
  proto.drawElements=function(...args) {
    if(!seen) {
      seen=true
      const now=performance.now()
      if(start) window.intervals.push(now-start)
      start=now
      requestAnimationFrame(()=>{seen=false})
    }
    return draw.apply(this,args)
  }
}
function measured() {
  const values=window.intervals.slice(1).sort((a,b)=>a-b)
  if(!values.length) return null
  const n=values.length
  return {n,fps:1000*n/values.reduce((sum,v)=>sum+v,0),
    medianMs:values[Math.floor(n*.5)],p95Ms:values[Math.floor(n*.95)]}
}
function countResources() {
  const proto=WebGL2RenderingContext.prototype
  window.live={Buffer:0,Texture:0,Program:0,VertexArray:0}
  for(const key in window.live) for(const prefix of ['create','delete']) {
    const name=prefix+key,original=proto[name]
    proto[name]=function(...args) {
      const result=original.apply(this,args)
      if(prefix==='create'?result:args[0]) window.live[key]+=prefix==='create'?1:-1
      return result
    }
  }
}
async function soak() {
  const {center:[lng,lat],zoom,pitch,bearing}=detail.benchmark
  function move(i) {
    const n=Math.min(i%lab.period,lab.period-i%lab.period)
    return evaluate('hydProfile.position(['+(lng+n*lab.dx)+','+(lat+n*lab.dy)+'],'+[zoom,pitch,bearing].join(',')+')')
  }
  async function snapshot(minute) {
    await send('HeapProfiler.collectGarbage')
    const {usedSize,backingStorageSize}=await send('Runtime.getHeapUsage')
    const {nodes,jsEventListeners}=await send('Memory.getDOMCounters')
    const data=await evaluate('({live:window.live,buildings:hydProfile.report().buildings})')
    console.log(JSON.stringify({minute,usedSize,backingStorageSize,nodes,jsEventListeners,...data}))
  }
  for(let i=1;i<=lab.warmMoves;i++) {await move(i);await wait(lab.warmStep)}
  await wait(1500)
  await snapshot(0)
  const start=Date.now(),perMinute=60000/lab.panStep
  for(let i=1;i<=lab.minutes*perMinute;i++) {
    await move(i)
    await wait(Math.max(1,start+i*lab.panStep-Date.now()))
    if(i%perMinute===0) await snapshot(i/perMinute)
  }
}
async function run() {
  const {targetId}=await send('Target.createTarget',{url:'about:blank'})
  sessionId=(await send('Target.attachToTarget',{targetId,flatten:true})).sessionId
  const [width,height]=pan?lab.pan:mobile?lab.mobile:lab.frames
  await send('Emulation.setDeviceMetricsOverride',{width,height,mobile,deviceScaleFactor:mobile?lab.mobileRatio:1})
  if(mobile) await send('Emulation.setTouchEmulationEnabled',{enabled:true})
  if(pan) await send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]})
  if(startup) {
    await send('Network.enable')
    await send('Network.emulateNetworkConditions',{offline:false,connectionType:'cellular4g',...lab.fast4g})
  }
  await send('Page.enable')
  await send('Page.addScriptToEvaluateOnNewDocument',{source:
    '('+(pan?countResources:instrument).toString()+')();'+(mode==='high'?'localStorage.setItem("hyd.quality","High")':'')})
  if(mobile) await send('Page.addScriptToEvaluateOnNewDocument',{source:'('+countPaints.toString()+')()'})
  await send('Page.navigate',{url:url.href})
  if(startup) {
    await until('performance.getEntriesByName("hyd:complete").length')
    await wait(350)
    console.log(await evaluate('({tasks,marks:performance.getEntriesByType("mark").map(e=>[e.name,Math.round(e.startTime)])})'))
    return
  }
  await until('window.hydProfile?.report().buildings?.waiting===0')
  if(pan) return soak()
  await evaluate(`document.getElementById('tool-time').click()
    const slider=document.getElementById('sun-time')
    slider.value=${lab.minute}
    slider.dispatchEvent(new Event('input'))`)
  await wait(250)
  await evaluate("document.getElementById('traffic-on').click()")
  await until("document.getElementById('agent-count').textContent.includes('cars')")
  await evaluate("document.getElementById('close-analysis').click()")
  await wait(lab.settle)
  await evaluate('hydProfile.reset();window.tasks=[];window.intervals=[]')
  await wait(lab.measure)
  if(mobile) console.log('Indexed paints',await evaluate('('+measured.toString()+')()'))
  console.log(await evaluate(`({tasks,agents:document.getElementById('agent-count').textContent,
    quality:document.getElementById('quality')?.dataset.level,...hydProfile.report()})`))
}
try {await run()} finally {
  if(chrome.pid && chrome.exitCode===null && !chrome.signalCode) {
    const done=once(chrome,'exit')
    chrome.kill()
    await done
  }
  await rm(dir,{recursive:true,force:true,maxRetries:3})
}
