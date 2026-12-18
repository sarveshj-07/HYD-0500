import {platforms as locations} from '../../data/platforms.json'
import {style,detail} from '../config.mjs'
import {ribbon} from './mesh'

// One indexed strip batch. Each platform follows its nearest OSM track tangent.
export function platforms() {
  const vertices:number[]=[],indices:number[]=[]
  const {halfLength,thickness,minZoom}=detail.platform
  for(const {x,y,ux,uy,height} of locations) {
    const i=vertices.length/8
    for(const d of [-halfLength,halfLength]) for(const side of [-1,1]) {
      vertices.push(x+d*ux,y+d*uy,height+thickness,-uy*side,ux*side,d,style.roads.length,minZoom)
    }
    indices.push(i,i+1,i+2,i+2,i+1,i+3)
  }
  return ribbon(new Float32Array(vertices),new Uint32Array(indices))
}
