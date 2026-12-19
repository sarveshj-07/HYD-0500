import {linkSync,copyFileSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {brotliCompressSync,constants} from 'node:zlib'
import {delivery,palette,style} from '../src/config.mjs'
import {tileDelivery} from './delivery.mjs'
import {build} from '../src/data/release.mjs'

const {remote,paths:urls,revision:version}=tileDelivery('production')
// The app still serves the routing graph. Only local builds ship PMTiles bytes.
await build(Boolean(remote))
const paths=[...new Set(Object.values(urls))]
if(!remote) {
  mkdirSync('dist/data/tiles/'+version,{recursive:true})
  for(const [id,path] of Object.entries(urls)) {
    const file='dist/data/'+id+'.pmtiles'
    try {linkSync(file,'dist/'+path)}
    catch {copyFileSync(file,'dist/'+path)}
  }
}
const {maxRanges,trimRanges,concurrentWrites,maxRangeBytes}=delivery
const settings={version,paths,maxRanges,trimRanges,concurrentWrites,maxRangeBytes}
writeFileSync('dist/sw.js','const settings='+JSON.stringify(settings)+'\n'+readFileSync('src/workers/ranges.js','utf8'))
// Inline the small static layout so the loading UI can paint in the HTML
// response. Lazy feature styles remain independently cacheable.
const file='dist/index.html'
const tokens=Object.entries(palette).map(([k,v])=>'--'+k+':'+v).join(';')
const html=readFileSync(file,'utf8').replace(/<link rel="stylesheet" crossorigin href="\.\/(assets\/index-[\w-]+\.css)">/,(_,path)=>{
  const css=readFileSync('dist/'+path,'utf8')
  return '<style>:root{'+tokens+';--splash-grid:'+style.grid+'px}'+css+'</style>'
})
if(!html.includes('<style>:root')) throw Error('Missing critical CSS')
writeFileSync(file,html)
let total=0,compressed=0
for(const file of readdirSync('dist',{recursive:true})) {
  if(!/\.(?:html|css|js|json|geojson|svg)$/.test(file) || file.startsWith('.')) continue
  const data=readFileSync('dist/'+file)
  if(data.length<delivery.minCompress) continue
  const br=brotliCompressSync(data,{params:{[constants.BROTLI_PARAM_QUALITY]:delivery.brotliQuality}})
  if(br.length>=data.length) continue
  writeFileSync('dist/'+file+'.br',br)
  total+=data.length
  compressed+=br.length
}
console.log('Brotli sidecars:',total,'→',compressed,'bytes. Tile revision',version)
