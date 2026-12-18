import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { gunzipSync } from 'node:zlib'
import { archives, bbox, budget, graph, osmTags, zoom } from '../config.mjs'
import { classes, edgeBytes, headerBytes, nodeBytes } from './graph.mjs'
import { roadMinZoom } from './osm.mjs'

export function inspectGraph(path) {
  const b = readFileSync(path)
  assert.equal(b.toString('ascii',0,4), 'HYDG')
  assert.equal(b.readUInt16LE(4), 1)
  assert.equal(b.readUInt16LE(6), headerBytes)
  const nodes = b.readUInt32LE(8), edges = b.readUInt32LE(12)
  assert(nodes > 1 && edges > 0)
  assert.equal(b.readUInt32LE(16), graph.precision)
  assert.equal(b.readUInt16LE(20), nodeBytes)
  assert.equal(b.readUInt16LE(22), edgeBytes)
  const start = headerBytes + nodes*nodeBytes
  assert.equal(b.length, start+edges*edgeBytes)
  for (let offset=headerBytes; offset<start; offset+=nodeBytes) {
    const x = b.readInt32LE(offset)/graph.precision, y = b.readInt32LE(offset+4)/graph.precision
    assert(x>=bbox[0] && x<=bbox[2] && y>=bbox[1] && y<=bbox[3], 'Node outside bbox')
  }
  let oneway = 0
  for (let off=start; off<b.length; off+=edgeBytes) {
    const u=b.readUInt32LE(off), v=b.readUInt32LE(off+4), length=b.readFloatLE(off+8)
    assert(u<nodes && v<nodes && u!==v)
    assert(Number.isFinite(length) && length>0 && b.readUInt32LE(off+12)>0)
    assert.equal(b[off+17],graph.speedKmh[classes[b[off+16]]])
    assert(b[off+18] <= 1 && b[off+19] === 0)
    oneway += b[off+18]
  }
  return {nodes,edges,oneway,precision:graph.precision,classes,speedKmh:graph.speedKmh}
}

// PMTiles v3 directories and protobuf fields both use unsigned base-128 varints.
class Cursor {
  pos = 0
  constructor(bytes) { this.bytes = bytes }
  get done() { return this.pos === this.bytes.length }
  number() {
    let value=0, scale=1
    while (this.pos < this.bytes.length && scale <= 2**49) {
      const byte = this.bytes[this.pos++]
      value += (byte & 127)*scale
      if (byte < 128) return value
      scale *= 128
    }
    throw Error('Invalid varint')
  }
  block() {
    const length=this.number(), start=this.pos
    this.pos += length
    if (this.pos > this.bytes.length) throw Error('Truncated data')
    return this.bytes.subarray(start,this.pos)
  }
  skip(wire) {
    if (wire===0) this.number()
    else if (wire===1) this.pos+=8
    else if (wire===2) { const n = this.number(); this.pos+=n }
    else if (wire===5) this.pos+=4
    else throw Error('Unknown wire type')
  }
}

function directory(data) {
  const input = new Cursor(gunzipSync(data))
  const count = input.number()
  let id=0, end=0
  const rows = Array.from({length:count}, () => ({id:id+=input.number()}))
  for (const r of rows) r.run = input.number()
  for (const r of rows) r.length = input.number()
  for (const r of rows) {
    const value = input.number()
    r.offset = value === 0 ? end : value-1
    end = r.offset+r.length
  }
  assert(input.done)
  return rows
}

function value(bytes) {
  const cur=new Cursor(bytes)
  const tag=cur.number()
  switch (tag>>3) {
    case 1: return cur.block().toString()
    case 2: return bytes.readFloatLE(cur.pos)
    case 3: return bytes.readDoubleLE(cur.pos)
    case 4: case 5: return cur.number()
    case 6: { const n=cur.number(); return n%2 ? -(n+1)/2 : n/2 }
    case 7: return Boolean(cur.number())
    default: throw Error('Unsupported vector tile value')
  }
}
function checkFeatures(layer, features, keys, values, z) {
  // Skip packed coordinates. Read native IDs and the attributes that enforce zoom and height rules.
  for (const data of features) {
    const f=new Cursor(data)
    let id, tags, geometry=false
    while (!f.done) {
      const tag=f.number()
      if (tag===8) id=f.number()
      else if (tag===18) tags=new Cursor(f.block())
      else {
        if (tag===34) geometry=true
        f.skip(tag & 7)
      }
    }
    assert(geometry && Number.isSafeInteger(id) && tags, 'Missing MVT geometry, ID or tags')
    let height, source, highway
    while (!tags.done) {
      const key=keys[tags.number()], v=values[tags.number()]
      if (key===undefined || v===undefined) throw Error('Broken MVT tag reference')
      if (key==='height') height=v
      if (key==='height_source') source=v
      if (key==='highway') highway=v
    }
    if (layer==='buildings') {
      assert(z>=zoom.building && Number.isFinite(height) && height>0)
      assert(['overture','osm','levels','default'].includes(source))
    }
    if (layer==='roads') assert(z>=roadMinZoom(highway),'Road below minimum zoom')
  }
}

const allowed = new Set([...osmTags,'height_source','elevation_m','offset_m','park','rank','metro'])
function inspectTile(buffer, layers, z) {
  const tile = new Cursor(gunzipSync(buffer))
  while (!tile.done) {
    const tag=tile.number()
    if (tag!==26) { tile.skip(tag&7); continue }
    const layer=new Cursor(tile.block())
    let id
    const features=[], keys=[], values=[]
    while (!layer.done) {
      const field=layer.number()
      if (field===10) id=layer.block().toString()
      else if (field===18) features.push(layer.block())
      else if (field===26) keys.push(layer.block().toString())
      else if (field===34) values.push(value(layer.block()))
      else layer.skip(field&7)
    }
    const info=layers.get(id)
    assert(info && features.length, 'Unknown or empty layer '+id)
    info.minzoom=Math.min(info.minzoom,z)
    info.maxzoom=Math.max(info.maxzoom,z)
    for (const key of keys) assert(allowed.has(key), 'Unexpected tag '+key)
    checkFeatures(id,features,keys,values,z)
  }
}

const zoomOf = id => Math.floor(Math.log2(id * 3 + 1)/2)

export function inspectArchive(path, name) {
  const b=readFileSync(path)
  assert.equal(b.toString('ascii',0,7),'PMTiles')
  assert.equal(b[7],3)
  assert(b[97]===2 && b[98]===2 && b[99]===1,'Expected gzip-compressed MVT and directories')
  const uint = offset => Number(b.readBigUInt64LE(offset))
  const section = i => b.subarray(uint(i),uint(i)+uint(i+8))
  assert.equal(uint(56)+uint(64),b.length)
  const metadata=JSON.parse(gunzipSync(section(24)))
  const layers=new Map(metadata.vector_layers.map(({id,fields}) =>
    [id,{id,fields,minzoom:Infinity,maxzoom:-Infinity}]))
  assert.deepEqual([...layers.keys()].sort(),[...archives[name]].sort())
  let tiles=0, maxTileBytes=0
  const leaves=section(40), contents=section(56)
  function visit(dir,depth) {
    assert(depth<=4)
    for (const r of directory(dir)) {
      const end=r.offset+r.length
      if (!r.run) {
        assert(end<=leaves.length)
        visit(leaves.subarray(r.offset,end),depth+1)
        continue
      }
      assert(r.length>0 && r.length<=budget.tileBytes && end<=contents.length)
      maxTileBytes=Math.max(maxTileBytes,r.length)
      tiles+=r.run
      for (let z=zoomOf(r.id); z<=zoomOf(r.id+r.run-1); z++) {
        assert(z>=b[100] && z<=b[101])
        inspectTile(contents.subarray(r.offset,end),layers,z)
      }
    }
  }
  visit(section(8),0)
  assert.equal(tiles,uint(72))
  assert.equal(b[100], name==='buildings' ? zoom.building : zoom.min)
  assert.equal(b[101],zoom.max)
  for (const info of layers.values()) assert(info.minzoom<=info.maxzoom)
  return {tiles,maxTileBytes,minzoom:b[100],maxzoom:b[101],layers:[...layers.values()]}
}
