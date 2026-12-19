import { closeSync, openSync, writeFileSync } from 'node:fs'
import { bbox, graph, analysis } from '../config.mjs'

export const classes = Object.keys(graph.speedKmh)
export const headerBytes = 24, nodeBytes = 8, edgeBytes = 20

export function direction(tags) {
  const value = tags.oneway?.trim().toLowerCase()
  if (value === '-1' || value === 'reverse') return -1
  if (['no','false','0'].includes(value)) return 0
  if (['yes','true','1'].includes(value)) return 1
  return Number(tags.highway === 'motorway' || tags.junction === 'roundabout')
}

export function drivable(tags) {
  const access = tags.motorcar ?? tags.motor_vehicle ?? tags.vehicle ?? tags.access
  return Object.hasOwn(graph.speedKmh, tags.highway) && tags.area !== 'yes' &&
    !['no','private','agricultural','forestry','use_sidepath'].includes(access) &&
    !['reversible','alternating'].includes(tags.oneway)
}

export function metres([lon,lat], [x,y]) {
  const rad = Math.PI / 180
  const h = Math.sin((y-lat)*rad/2)**2 +
    Math.cos(lat*rad)*Math.cos(y*rad)*Math.sin((x-lon)*rad/2)**2
  return 2 * graph.earthRadius * Math.asin(Math.sqrt(Math.min(1,h)))
}

// Clip a segment parametrically against both coordinate intervals. This also retains
// a crossing segment whose endpoints both fall outside the box of a complete OSM way.
export function clip(a,b) {
  let lo = 0, hi = 1
  for (let k = 0; k < 2; k++) {
    const d = b[k]-a[k]
    if (d === 0) {
      if (a[k] < bbox[k] || a[k] > bbox[k+2]) return
    } else {
      const p = (bbox[k]-a[k])/d, q = (bbox[k+2]-a[k])/d
      lo = Math.max(lo, Math.min(p,q))
      hi = Math.min(hi, Math.max(p,q))
      if (lo >= hi) return
    }
  }
  const at = t => a.map((x,i) => x + t*(b[i]-x))
  return [lo === 0 ? a : at(lo), hi === 1 ? b : at(hi)]
}

// Fixed-size pages avoid keeping an object for every edge or copying an ever-growing array.
class Records {
  pages = []
  count = 0
  constructor(stride) { this.stride = stride }
  add(encode) {
    const index = this.count++
    const slot = index % 65536
    if (!slot) this.pages.push(Buffer.allocUnsafe(65536 * this.stride))
    encode(this.pages.at(-1), slot * this.stride)
    return index
  }
  write(fd) {
    let left = this.count * this.stride
    for (const page of this.pages) {
      writeFileSync(fd, page.subarray(0, left))
      left -= page.length
    }
  }
}

export function walkable(tags) {
  const access=tags.foot??tags.access
  if(tags.area==='yes' || ['no','private','agricultural','forestry','use_sidepath','customers'].includes(access)) return false
  return analysis.walkClasses.includes(tags.highway) ||
    (['trunk','trunk_link','cycleway','bridleway'].includes(tags.highway) && ['yes','permissive','designated'].includes(tags.foot))
}

export class RoadGraph {
  constructor(walk=false) { this.walk=walk }
  #ids = new Map()
  #nodes = new Records(nodeBytes)
  #edges = new Records(edgeBytes)
  #index(key, point) {
    // Use OSM node IDs, never coordinate equality. A bridge crossing is not a junction.
    if (key != null && this.#ids.has(key)) return this.#ids.get(key)
    const index = this.#nodes.add((buf, off) => {
      buf.writeInt32LE(Math.round(point[0]*graph.precision), off)
      buf.writeInt32LE(Math.round(point[1]*graph.precision), off+4)
    })
    if (key != null) this.#ids.set(key, index)
    return index
  }
  addWay(id, tags, coords, refs) {
    if (this.walk ? !walkable(tags) : !drivable(tags)) return
    if (!refs || refs.length !== coords.length) throw Error('Node/coordinate mismatch on way ' + id)
    const dir = this.walk ? direction({oneway:tags['oneway:foot']}) : direction(tags)
    for (let i=1; i<coords.length; i++) {
      const a = coords[i-1], b = coords[i]
      const segment = clip(a,b)
      if (!segment || refs[i-1] === refs[i]) continue
      const [p,q] = segment
      const length = metres(p,q)
      if (!length) continue
      const u = this.#index(p === a ? refs[i-1] : null, p)
      const v = this.#index(q === b ? refs[i] : null, q)
      this.#edges.add((buf, off) => {
        buf.writeUInt32LE(dir < 0 ? v : u, off)
        buf.writeUInt32LE(dir < 0 ? u : v, off+4)
        buf.writeFloatLE(length, off+8)
        buf.writeUInt32LE(id, off+12)
        buf[off+16] = this.walk ? Number(tags.highway==='steps') : classes.indexOf(tags.highway)
        buf[off+17] = this.walk ? Math.round(10*(tags.highway==='steps'?analysis.graph.stairs:analysis.graph.walk)) : graph.speedKmh[tags.highway]
        buf[off+18] = Math.abs(dir)
        buf[off+19] = 0
      })
    }
  }
  save(path) {
    const header = Buffer.alloc(headerBytes)
    header.write(this.walk?'HYDW':'HYDG')
    header.writeUInt16LE(1,4)
    header.writeUInt16LE(headerBytes,6)
    header.writeUInt32LE(this.#nodes.count,8)
    header.writeUInt32LE(this.#edges.count,12)
    header.writeUInt32LE(graph.precision,16)
    header.writeUInt16LE(nodeBytes,20)
    header.writeUInt16LE(edgeBytes,22)
    const fd = openSync(path, 'w')
    try {
      writeFileSync(fd, header)
      this.#nodes.write(fd)
      this.#edges.write(fd)
    } finally { closeSync(fd) }
    this.#ids.clear()
  }
}
