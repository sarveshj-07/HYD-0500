import {bbox,hud} from '../config.mjs'
import {project,geographic} from './space.mjs'

// Both the offline raster and the live viewport use north-up Mercator.
// Normalized coordinates intentionally extend beyond 0..1 when pitched.
const [left,top]=project([bbox[0],bbox[3]])
const [right,bottom]=project([bbox[2],bbox[1]])
export const width=hud.overviewWidth
export const height=Math.round(width*(bottom-top)/(right-left))
/** @param {readonly number[]} location @returns {[number,number]} */
export function overview(location) {
  const [x,y]=project(location)
  return [(x-left)/(right-left),(y-top)/(bottom-top)]
}
/** @param {number} x @param {number} y @returns {[number,number]} */
export function fromOverview(x,y) {
  const clamp=n=>Math.max(0,Math.min(1,n))
  return geographic(left+clamp(x)*(right-left),top+clamp(y)*(bottom-top))
}
/** @param {number} metres */
export function altitudeFraction(metres) {
  const [lo,hi]=hud.altitude
  return Math.max(0,Math.min(1,Math.log(metres/lo)/Math.log(hi/lo)))
}
