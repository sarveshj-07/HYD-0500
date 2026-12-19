import {bbox,camera,zoom} from '../config.mjs'
import type {Location} from '../core/features'
import type {CameraState} from './view'

export const within=(v:unknown,lo:number,hi:number):v is number=>typeof v==='number' && Number.isFinite(v) && v>=lo && v<=hi
export function locationInCity(p:unknown):p is Location {
  return Array.isArray(p) && p.length===2 && within(p[0],bbox[0],bbox[2]) && within(p[1],bbox[1],bbox[3])
}
export const numbers=(value:string|null)=>value?.split(',').map(v=>v.trim()===''?NaN:Number(v))??[]

export function readCamera(params:URLSearchParams):CameraState|undefined {
  if(params.get('v')!=='1') return
  const raw=numbers(params.get('cam'))
  const location=raw.slice(0,2),[, ,z,p,b]=raw
  if(raw.length===5 && locationInCity(location) && within(z,zoom.min,camera.maxZoom) &&
    within(p,0,camera.maxPitch) && within(b,-180,180))
    return {center:location,zoom:z,pitch:p,bearing:b}
}
