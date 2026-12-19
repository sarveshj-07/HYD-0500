import {linkSync,copyFileSync,mkdirSync,readFileSync,readdirSync,writeFileSync} from 'node:fs'
import {brotliCompressSync,constants} from 'node:zlib'
import {delivery,archives,palette,style} from '../src/config.mjs'
import {version,immutable} from './delivery.mjs'

const dir='dist/data/tiles/'+version+'/'
mkdirSync(dir,{recursive:true})
const paths=[]
for(const id of Object.keys(archives)) {
  const file=id+'.pmtiles'
  // Canonical names remain available for archive checks and standalone GIS use.
  try {linkSync('dist/data/'+file,dir+file)}
  catch {copyFileSync('dist/data/'+file,dir+file)}
  paths.push(dir.slice(5)+file)
}
const {maxRanges,trimRanges,concurrentWrites,maxRangeBytes}=delivery
const settings={version,paths,maxRanges,trimRanges,concurrentWrites,maxRangeBytes}
writeFileSync('dist/sw.js','const settings='+JSON.stringify(settings)+'\n'+readFileSync('src/workers/ranges.js','utf8'))
writeFileSync('dist/_headers',`/assets/*
  Cache-Control: ${immutable}
/data/tiles/*
  Cache-Control: ${immutable}, no-transform
  Content-Type: application/vnd.pmtiles
/sw.js
  Cache-Control: no-cache
/index.html
  Cache-Control: no-cache
/data/metadata.json
  Cache-Control: no-cache
`)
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
