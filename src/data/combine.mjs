// Build a single standard PMTiles v3 archive from the two verified snapshot
// archives. No GIS installation, cloud account or network access is needed.
import assert from 'node:assert/strict'
import {mkdirSync,mkdtempSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {gunzipSync,gzipSync} from 'node:zlib'
import {archives,budget,credit} from '../config.mjs'
import {checksum,size} from '../utils/io.mjs'
import {assemble} from './release.mjs'
import {inspectArchive,readArchive} from './verify.mjs'

// v3 directories store one varint column at a time. Entries are contiguous,
// so only the first offset in each directory needs an explicit value.
function directory(rows,run) {
  const bytes=[]
  function put(value) {
    while(value>=128) {
      bytes.push(128+value%128)
      value=Math.floor(value/128)
    }
    bytes.push(value)
  }
  put(rows.length)
  let previous=0
  for(const {id} of rows) { put(id-previous); previous=id }
  for(const _ of rows) put(run)
  for(const {length} of rows) put(length)
  for(let i=0;i<rows.length;i++) put(i===0?rows[i].offset+1:0)
  return gzipSync(Buffer.from(bytes))
}

export function writeArchive(file,template,metadata,tiles) {
  const contents=[],rows=[]
  let offset=0
  for(const id of [...tiles.keys()].sort((a,b)=>a-b)) {
    const parts=tiles.get(id)
    // The MVT top-level message contains repeated layer fields. Concatenating
    // disjoint layer messages preserves geometry, IDs and attribute tables.
    const data=parts.length===1?parts[0]:gzipSync(Buffer.concat(parts.map(part=>gunzipSync(part))))
    assert(data.length<=budget.tileBytes,'Merged tile exceeds the byte budget at tile ID '+id)
    rows.push({id,offset,length:data.length})
    contents.push(data)
    offset+=data.length
  }
  const leaves=[],pointers=[]
  let leafOffset=0
  for(let i=0;i<rows.length;i+=budget.directoryEntries) {
    const block=directory(rows.slice(i,i+budget.directoryEntries),1)
    pointers.push({id:rows[i].id,offset:leafOffset,length:block.length})
    leaves.push(block)
    leafOffset+=block.length
  }
  const root=directory(pointers,0)
  // Copy format, zoom limits, bounds and center from the wider city archive.
  // All sections use absolute byte offsets in the 127-byte v3 header.
  const header=Buffer.from(template)
  assert(header.length+root.length<=16384,'PMTiles root must fit in the initial 16 KiB')
  const sections=[root,gzipSync(JSON.stringify(metadata)),Buffer.concat(leaves),Buffer.concat(contents)]
  let position=header.length
  for(const [i,section] of sections.entries()) {
    header.writeBigUInt64LE(BigInt(position),8+i*16)
    header.writeBigUInt64LE(BigInt(section.length),16+i*16)
    position+=section.length
  }
  // One addressed tile, directory entry and content record per Hilbert ID.
  for(const field of [72,80,88]) header.writeBigUInt64LE(BigInt(rows.length),field)
  header[96]=1
  writeFileSync(file,header)
  for(const section of sections) writeFileSync(file,section,{flag:'a'})
}

function combine(dir,file) {
  const tiles=new Map()
  const sources=Object.keys(archives).map(name=>readArchive(dir+'/'+name+'.pmtiles',name,(entry,data)=>{
    // A run may need different companion layers at each coordinate.
    for(let id=entry.id;id<entry.id+entry.run;id++) {
      const parts=tiles.get(id)??[]
      parts.push(data)
      tiles.set(id,parts)
    }
  }))
  const city=sources[0]
  const {format,type,version}=city.metadata
  const metadata={name:'HYD-0500',description:'Hyderabad city and buildings',format,type,version,
    attribution:credit.buildings,vector_layers:sources.flatMap(source=>source.metadata.vector_layers)}
  writeArchive(file,city.header,metadata,tiles)
}

if(import.meta.main) {
  mkdirSync('work/r2',{recursive:true})
  const dir=mkdtempSync('work/r2/build-')
  try {
    await assemble(dir,Object.keys(archives).map(name=>name+'.pmtiles'))
    const file=dir+'/combined.pmtiles'
    combine(dir,file)
    console.log('Checking all combined tiles and layer attributes…')
    const {tiles,maxTileBytes,layers}=inspectArchive(file,'combined')
    const digest=await checksum(file)
    const target='work/r2/hyd-'+digest.slice(0,16)+'.pmtiles'
    renameSync(file,target)
    console.log(layers.map(layer=>layer.id).join(', '))
    console.log(tiles,'tiles, largest',maxTileBytes,'bytes. SHA-256',digest)
    console.log('Upload to R2:',target,'('+size(target)+' bytes)')
  } finally { rmSync(dir,{recursive:true,force:true}) }
}
