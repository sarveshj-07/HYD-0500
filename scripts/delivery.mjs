import {readFileSync,existsSync,createReadStream,statSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve,extname} from 'node:path'
import {delivery} from '../src/config.mjs'

export const version=createHash('sha256').update(readFileSync('data/snapshot/metadata.json')).digest('hex').slice(0,20)
export const immutable='public, max-age='+delivery.cacheSeconds+', immutable'
const types={'.js':'text/javascript','.html':'text/html','.json':'application/json','.geojson':'application/geo+json','.css':'text/css','.svg':'image/svg+xml'}

// Vite's native send handles unencoded byte ranges. Never send precompressed
// bytes to a client that didn't negotiate Brotli or requested a byte offset.
export function preview(server) {
  const root=resolve(server.config.root,server.config.build.outDir)
  server.middlewares.use((req,res,next)=>{
    if(!['HEAD','GET'].includes(req.method)) return next()
    const path=req.url.split('?')[0]
    const asset=/^\/assets\/[\w.-]+$/.test(path)
    const tile=/^\/data\/tiles\/[a-f0-9]{20}\/(city|buildings)\.pmtiles$/.test(path)
    if(!asset && !tile && !['/','/index.html','/sw.js','/data/metadata.json'].includes(path)) return next()
    const file=resolve(root,path==='/'?'index.html':path.slice(1))
    if(!existsSync(file)) return next()
    res.setHeader('Cache-Control',asset||tile?immutable:'no-cache')
    if(tile) res.setHeader('Content-Type','application/vnd.pmtiles')
    const type=types[extname(file)]
    if(!type || !existsSync(file+'.br')) return next()
    res.setHeader('Vary','Accept-Encoding, Origin')
    const brotli=req.headers['accept-encoding']?.split(',').some(item=>{
      const [encoding,weight]=item.trim().split(/\s*;\s*q=/i)
      return encoding==='br' && (weight===undefined || Number(weight)>0)
    })
    if(!brotli || req.headers.range) return next()
    res.setHeader('Content-Type',type+'; charset=utf-8')
    res.setHeader('Content-Encoding','br')
    res.setHeader('Content-Length',statSync(file+'.br').size)
    if(req.method==='HEAD') return res.end()
    createReadStream(file+'.br').on('error',next).pipe(res)
  })
}
