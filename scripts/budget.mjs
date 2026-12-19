import {readFileSync,existsSync,statSync} from 'node:fs'
import {gzipSync} from 'node:zlib'
import {performanceBudget} from '../src/config.mjs'

const manifest=JSON.parse(readFileSync('dist/.vite/manifest.json','utf8'))
const size=path=>gzipSync(readFileSync('dist/'+path)).length
const visited=new Set()
function mainBytes(key) {
  if (visited.has(key)) return 0
  visited.add(key)
  const chunk=manifest[key]
  if (!chunk || chunk.isWorker) throw Error('Unexpected main-thread chunk '+key)
  return size(chunk.file)+(chunk.imports??[]).reduce((total,item)=>total+mainBytes(item),0)
}
// Include the automatic map import even though it is asynchronous. Sum separate
// gzip streams as served over HTTP, counting shared static imports exactly once.
const shell=mainBytes('index.html')
const engine=mainBytes('src/core/map.ts')
const main=shell+engine
console.log(`Initial JS (gzip): ${shell} B shell + ${engine} B map = ${main} B / ${performanceBudget.gzip} B`)
const initial=[...visited].map(key=>'dist/'+manifest[key].file)
if(initial.some(file=>existsSync(file+'.br'))) {
  const br=initial.reduce((n,file)=>n+statSync(existsSync(file+'.br')?file+'.br':file).size,0)
  console.log('Initial JS with Brotli negotiation:',br,'B')
}
console.log('Deferred controls:',mainBytes('src/ui/interactions.ts'),'B gzip')
const lazy=mainBytes("src/layers/visuals.ts")
console.log("Deferred Three.js and visual passes:",lazy,"B gzip")
let workers=0
for(const [key,item] of Object.entries(manifest)) {
  if(item.isWorker || key.endsWith('/maplibre-gl-csp-worker.js')) {
    const bytes=size(item.file)
    if(item.isWorker && item.src!=='src/workers/archive.ts') {
      console.log('Deferred worker:',item.file,bytes,'B gzip')
      continue
    }
    workers+=bytes
    console.log('Separate worker:',item.file,bytes,'B gzip')
  }
  if (key.endsWith('.glsl.json')) console.log('Static GLSL data:',size(item.file),'B gzip')
}
console.log('Startup main and worker JS combined:',main+workers,'B gzip')
if(main>=performanceBudget.gzip) throw Error('Initial JavaScript exceeded its gzip budget')
