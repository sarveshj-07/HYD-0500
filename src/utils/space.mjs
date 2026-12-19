import {graph, style, visual} from '../config.mjs'

const rad=Math.PI/180
const world=(lat)=>Math.asinh(Math.tan(lat*rad))
const [lon,lat]=visual.origin
const radius=graph.earthRadius*Math.cos(lat*rad)
const north=world(lat)
export const metresPerWorld=2*Math.PI*radius
export const origin=[(lon+180)/360,(1-north/Math.PI)/2]

/** Local x points east, y south, z up. Subtract in doubles before storing floats.
 * @param {readonly number[]} coordinates
 * @returns {[number,number]} */
export function project(coordinates) {
  return [(coordinates[0]-lon)*rad*radius,(north-world(coordinates[1]))*radius]
}

/** @param {string} kind */
export function roadIndex(kind) {
  const i=style.roads.findIndex(r=>r.kinds.some(k=>k===kind))
  return i<0?style.roads.length-1:i
}

/** @param {readonly number[]} widths @param {number} zoom */
export function interpolate(widths,zoom) {
  const stops=style.zooms
  if (zoom<=stops[0]) return widths[0]
  for(let i=1;i<stops.length;i++) {
    if (zoom>stops[i]) continue
    const t=(style.widthBase**(zoom-stops[i-1])-1)/(style.widthBase**(stops[i]-stops[i-1])-1)
    return widths[i-1]+t*(widths[i]-widths[i-1])
  }
  return widths[widths.length-1]
}

/** Compute joined normals in ground space. Limit the miter on sharp bends.
 * @param {number[][]} line @param {number} index
 * @returns {[number,number]} */
export function normal(line,index) {
  const [x,y]=line[index]
  const [ax,ay]=line[index-1]??line[index]
  const [bx,by]=line[index+1]??line[index]
  const a=Math.hypot(x-ax,y-ay)||1,b=Math.hypot(bx-x,by-y)||1
  const nx=(ay-y)/a+(y-by)/b,ny=(x-ax)/a+(bx-x)/b
  const length=Math.hypot(nx,ny)
  if(!length) return [(ay-y)/a,(x-ax)/a]
  const scale=(index===0||index===line.length-1?1:Math.min(visual.road.miterLimit,2/length))/length
  return [nx*scale,ny*scale]
}

/** Invert the local Mercator offset without rounding screen positions.
 * @param {number} x @param {number} y @returns {[number,number]} */
export function geographic(x,y) {
  return [lon+x/(radius*rad),Math.atan(Math.sinh(north-y/radius))/rad]
}
