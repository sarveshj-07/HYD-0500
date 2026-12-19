import assert from 'node:assert/strict'
import {open,readFile} from 'node:fs/promises'
import {archives,delivery} from '../config.mjs'
import {version} from '../../scripts/delivery.mjs'

const {probeBytes,probeTimeoutMs}=delivery
const [base,file,origin]=process.argv.slice(2)
if(!base || !/^https?:\/\//.test(base)) throw Error('Pass the public .pmtiles URL or a local data directory URL')

// Check a nonzero offset too. Some hosts return the first bytes for every range.
async function verify(url,path,{immutable=false,site}={}) {
  const fd=await open(path,'r')
  try {
    const {size}=await fd.stat()
    for(const start of [0,Math.floor(size/2)]) {
      const end=start+probeBytes-1
      const headers={Range:'bytes='+start+'-'+end,'Accept-Encoding':'identity'}
      if(site) headers.Origin=site
      const response=await fetch(url,{headers,redirect:'error',signal:AbortSignal.timeout(probeTimeoutMs)})
      const get=key=>response.headers.get(key)
      if(response.status!==206) {
        await response.body?.cancel()
        throw Error('Expected HTTP 206 for Range, received '+response.status)
      }
      assert.equal(get('content-range'),'bytes '+start+'-'+end+'/'+size)
      assert([null,'identity'].includes(get('content-encoding')),'Disable PMTiles recompression')
      if(immutable) {
        const policy=get('cache-control')??''
        assert(policy.includes('immutable') && policy.includes('max-age='+delivery.cacheSeconds),'Expected immutable cache policy')
      }
      if(site) {
        assert.equal(get('access-control-allow-origin'),site,'Check the exact app origin in R2 CORS')
        const exposed=(get('access-control-expose-headers')??'').toLowerCase().split(/,\s*/)
        for(const field of ['etag','content-length','content-range']) assert(exposed.includes(field),'Expose '+field+' in R2 CORS')
        assert(get('etag'),'Missing ETag')
        assert.equal(get('content-length'),String(probeBytes))
      }
      const {buffer}=await fd.read(Buffer.alloc(probeBytes),0,probeBytes,start)
      assert.deepEqual(Buffer.from(await response.arrayBuffer()),buffer)
    }
    console.log(String(url),'HTTP ranges and sample bytes OK'+(site?', CORS OK for '+site:''))
  } finally {await fd.close()}
}

if(new URL(base).pathname.endsWith('.pmtiles')) {
  if(!file || !origin || new URL(origin).origin!==origin) {
    throw Error('Pass the remote .pmtiles URL, local file path and app origin without a trailing slash')
  }
  await verify(base,file,{site:origin})
} else {
  const url=path=>new URL(path,base.replace(/\/?$/,'/'))
  const local=JSON.parse(await readFile('dist/data/metadata.json','utf8'))
  const remote=await fetch(url('metadata.json'))
  assert.equal(remote.status,200)
  assert.deepEqual(await remote.json(),local,'Hosted metadata differs from the current build')
  for(const name of Object.keys(archives)) {
    const path=name+'.pmtiles'
    await verify(url(path),'dist/data/'+path)
    if(file==='--production') await verify(url('tiles/'+version+'/'+path),'dist/data/'+path,{immutable:true})
  }
}
