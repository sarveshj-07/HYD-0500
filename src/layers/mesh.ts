import {BufferAttribute,BufferGeometry,InterleavedBuffer,InterleavedBufferAttribute} from 'three'
import {bbox,visual} from '../config.mjs'
import type {LngLatBounds} from 'maplibre-gl'
import type {Batch,Prepared} from '../workers/mesh'
import {project} from '../utils/space.mjs'

export const bounds=[...project([bbox[0],bbox[3]]),...project([bbox[2],bbox[1]])]

export function surface(xy:Float32Array,index:Uint32Array) {
  return new BufferGeometry().setAttribute('position',new BufferAttribute(xy,2)).setIndex(new BufferAttribute(index,1))
}

export function plane([left,top,right,bottom]:number[]) {
  return surface(new Float32Array([left!,top!,right!,top!,left!,bottom!,right!,bottom!]),new Uint32Array([0,1,2,2,1,3]))
}

export function ribbon(vertices:Float32Array,indices:Uint32Array) {
  const data=new InterleavedBuffer(vertices,8)
  return new BufferGeometry().setIndex(new BufferAttribute(indices,1))
    .setAttribute('position',new InterleavedBufferAttribute(data,3,0))
    .setAttribute('miter',new InterleavedBufferAttribute(data,2,3))
    .setAttribute('info',new InterleavedBufferAttribute(data,3,5))
}

export function geometry(prepared:Prepared) {
  const batches:((left:number,top:number,right:number,bottom:number)=>void)[]=[]
  function batch({vertices,indices,boxes}:Batch,stride=8) {
    const visible=new Uint32Array(indices.length)
    const buffer=new BufferAttribute(visible,1)
    const mesh=(stride===2?surface:ribbon)(vertices,visible).setIndex(buffer)
    batches.push((left,top,right,bottom)=>{
      let count=0
      for(let k=0;k<boxes.length;k+=6) {
        if(boxes[k]!>right || boxes[k+2]!<left || boxes[k+1]!>bottom || boxes[k+3]!<top) continue
        for(let i=boxes[k+4]!;i<boxes[k+5]!;i++) visible[count++]=indices[i]!
      }
      mesh.setDrawRange(0,count)
      buffer.clearUpdateRanges()
      if(count) {
        buffer.addUpdateRange(0,count)
        buffer.needsUpdate=true
      }
    })
    return mesh
  }
  const water=batch(prepared.water,2),decks=batch(prepared.decks)
  const piers=batch(prepared.piers),pulse=batch(prepared.pulse)
  const {vertices}=prepared.decks
  function update(view:LngLatBounds) {
    const [left,top]=project(view.getNorthWest().toArray())
    const [right,bottom]=project(view.getSouthEast().toArray())
    // Pad for raised geometry visible beyond the ground footprint at high pitch.
    const pad=Math.max(visual.cull.marginMetres,visual.cull.padding*Math.max(right-left,bottom-top))
    for(const cull of batches) cull(left-pad,top-pad,right+pad,bottom+pad)
  }
  return {water,decks,vertices,piers,pulse,picks:prepared.picks,update}
}
