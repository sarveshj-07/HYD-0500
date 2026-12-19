import assert from 'node:assert/strict'
import { createReadStream, createWriteStream, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync,
  writeFileSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { archives, bbox, credit, partBytes, sources } from '../config.mjs'
import { checksum, size } from '../utils/io.mjs'
import { inspectArchive, inspectGraph } from './verify.mjs'

const snapshot = 'data/snapshot'
const dist = 'dist/data'
const files = [...Object.keys(archives).map(name=>name+'.pmtiles'), 'roads.bin']
const metadataFile = 'metadata.json'
const json = value => JSON.stringify(value,null,2)+'\n'

function replaceDirectory(temp,destination) {
  const previous = temp+'-old'
  const backup = existsSync(destination)
  if (backup) renameSync(destination,previous)
  try { renameSync(temp,destination) }
  catch (err) {
    if (backup) renameSync(previous,destination)
    throw err
  }
  if (backup) rmSync(previous,{recursive:true})
}

async function inspect(dir) {
  const info={}
  for (const file of files) {
    console.log('Verifying',file)
    const path=dir+'/'+file
    const contents=file==='roads.bin' ? inspectGraph(path) : inspectArchive(path,file.split('.')[0])
    info[file]={bytes:size(path),sha256:await checksum(path),...contents}
  }
  return info
}

// Commit the verified byte stream in bounded parts. Runtime only sees whole files.
// This keeps the clean build independent of native GIS tools, network and release retention.
export async function publish(dir,heights,inputs) {
  const info=await inspect(dir)
  mkdirSync('data',{recursive:true})
  const staging=mkdtempSync('work/snapshot-')
  for (const file of files) {
    const bytes=readFileSync(dir+'/'+file)
    for (let start=0; start<bytes.length; start+=partBytes) {
      writeFileSync(staging+'/'+file+'.'+start/partBytes, bytes.subarray(start,start+partBytes))
    }
  }
  const metadata={
    name:'HYD-0500',bbox,crs:'OGC:CRS84',license:'ODbL-1.0',attribution:credit,
    sources:{geofabrik:sources.india, overture:sources.release, ...inputs},
    buildings:heights,files:info
  }
  writeFileSync(staging+'/'+metadataFile,json(metadata))
  replaceDirectory(staging,snapshot)
  console.log('Verified data/snapshot. Run npm run build to assemble dist/data.')
}

export async function assemble(staging,selection=files) {
  const metadata=JSON.parse(readFileSync(snapshot+'/'+metadataFile,'utf8'))
  assert.deepEqual(metadata.bbox,bbox)
  for (const file of selection) {
    const {bytes,sha256}=metadata.files[file]
    async function* chunks() {
      for (let i=0; i<Math.ceil(bytes/partBytes); i++) {
        yield* createReadStream(snapshot+'/'+file+'.'+i)
      }
    }
    const path=staging+'/'+file
    await pipeline(chunks(),createWriteStream(path))
    assert.equal(size(path),bytes)
    assert.equal(await checksum(path),sha256,file+' failed SHA-256 verification')
    console.log(file,bytes,'bytes, SHA-256 OK')
  }
  copyFileSync(snapshot+'/'+metadataFile,staging+'/'+metadataFile)
}

export async function build(remote=false) {
  mkdirSync('dist',{recursive:true})
  const staging=mkdtempSync('dist/.hyd-')
  try {
    await assemble(staging,remote?['roads.bin']:files)
    replaceDirectory(staging,dist)
  } catch (err) {
    rmSync(staging,{recursive:true,force:true})
    throw err
  }
}
if (import.meta.main) {
  if (process.argv[2]==='build') await build()
  else if (process.argv[2]==='verify') {
    const metadata=JSON.parse(readFileSync(dist+'/'+metadataFile,'utf8'))
    assert.deepEqual(metadata.bbox,bbox)
    // A remote build only publishes the graph. Verify the two input archives
    // outside dist so a later Vercel upload cannot accidentally include them.
    if (existsSync(dist+'/'+files[0])) assert.deepEqual(await inspect(dist),metadata.files)
    else {
      mkdirSync('work',{recursive:true})
      const staging=mkdtempSync('work/verify-')
      try {
        await assemble(staging,files.filter(file=>file.endsWith('.pmtiles')))
        copyFileSync(dist+'/roads.bin',staging+'/roads.bin')
        assert.deepEqual(await inspect(staging),metadata.files)
      } finally { rmSync(staging,{recursive:true,force:true}) }
    }
    console.log('All archives, vector tiles, graph records and checksums passed.')
  } else throw Error('Use npm run build or npm run data:verify')
}
