import {readFileSync,existsSync,createReadStream,statSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {resolve,extname} from 'node:path'
import {loadEnv} from 'vite'
import {archives,delivery} from '../src/config.mjs'

export const version=createHash('sha256').update(readFileSync('data/snapshot/metadata.json')).digest('hex').slice(0,20)
// Use the same Vite env resolution for application code, dist/data and sw.js.
export function resolveTiles(value,production,vercel) {
  const input=value?.trim()
  if(!input && vercel) throw Error('Set VITE_PMTILES_URL in Vercel Project Settings > Environment Variables, then redeploy.')
  let remote
  if(input) {
    const url=URL.parse(input)
    const local=url?.protocol==='http:' && ['localhost','127.0.0.1','[::1]'].includes(url.hostname)
    if(!url || !(url.protocol==='https:' || (local && !vercel)) || url.username || url.password ||
       !url.pathname.endsWith('.pmtiles') || url.href.includes('?') || url.href.includes('#')) {
      throw Error('VITE_PMTILES_URL must be a public HTTPS .pmtiles file URL without credentials, query parameters or fragments.')
    }
    remote=url.href
  }
  const root=production?'data/tiles/'+version+'/':'data/'
  const paths=Object.fromEntries(Object.keys(archives).map(id=>[id,remote??root+id+'.pmtiles']))
  // Changing only the R2 filename also rotates the worker cache on activation.
  const revision=remote?createHash('sha256').update(remote).digest('hex').slice(0,20):version
  return {remote,paths,revision}
}

export function tileDelivery(mode) {
  const env=loadEnv(mode,process.cwd(),'VITE_PMTILES_URL')
  return resolveTiles(env.VITE_PMTILES_URL,mode==='production',process.env.VERCEL==='1')
}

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
