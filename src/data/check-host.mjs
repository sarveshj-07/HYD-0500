import assert from 'node:assert/strict'
import { open, readFile } from 'node:fs/promises'
import { archives,delivery } from '../config.mjs'
import { version } from '../../scripts/delivery.mjs'

const base=process.argv[2]
if (!base || !/^https?:\/\//.test(base)) throw Error('Pass the URL of the hosted data directory')
const url=file=>new URL(file,base.replace(/\/?$/,'/'))
const local=JSON.parse(await readFile('dist/data/metadata.json','utf8'))
const remote=await fetch(url('metadata.json'))
assert.equal(remote.status,200)
assert.deepEqual(await remote.json(),local,'Hosted metadata differs from the current build')

for (const name of Object.keys(archives)) {
  const file=name+'.pmtiles'
  const fd=await open('dist/data/'+file,'r')
  try {
    const size=local.files[file].bytes
    // Test a nonzero offset too. Some hosts return the first bytes for all ranges.
    const paths=[file]
    if(process.argv.includes('--production')) paths.push('tiles/'+version+'/'+file)
    for(const path of paths) for (const start of [0,Math.floor(size/2)]) {
      const end=start+126
      const response=await fetch(url(path),{headers:{Range:`bytes=${start}-${end}`,'Accept-Encoding':'identity'}})
      assert.equal(response.status,206,'Host must honor Range and return HTTP 206')
      assert.equal(response.headers.get('content-range'),`bytes ${start}-${end}/${size}`)
      assert(['identity',null].includes(response.headers.get('content-encoding')),'Disable PMTiles recompression')
      if(path!==file) {
        const policy=response.headers.get('cache-control')??''
        assert(policy.includes('immutable') && policy.includes('max-age='+delivery.cacheSeconds),'Expected immutable cache policy')
      }
      const {buffer}=await fd.read(Buffer.alloc(127),0,127,start)
      assert.deepEqual(Buffer.from(await response.arrayBuffer()),buffer)
    }
    console.log(paths.join(', '),'HTTP ranges OK')
  } finally { await fd.close() }
}
