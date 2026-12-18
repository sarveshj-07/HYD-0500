import {BufferAttribute,BufferGeometry,InterleavedBuffer,InterleavedBufferAttribute} from 'three'
import {bbox,visual} from '../config.mjs'
import type {LngLatBounds} from 'maplibre-gl'
import {chunks,decode} from '../utils/mesh.mjs'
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

export function geometry(bytes:ArrayBuffer) {
  const header=new Uint32Array(bytes,0,10)
  if(header[0]!==0x33445948 || header.subarray(1).reduce((a,b)=>a+b,header.length)*4!==bytes.byteLength)
    throw Error('Invalid HYD3 geometry')
  let offset=header.byteLength
  function take<T extends Float32Array|Uint32Array>(ctor:new(data:ArrayBuffer,offset:number,n:number)=>T,i:number) {
    const data=new ctor(bytes,offset,header[i]!)
    offset+=data.byteLength
    return data
  }
  const batches:((left:number,top:number,right:number,bottom:number)=>void)[]=[]
  function batch(vertices:Float32Array,indices:Uint32Array,stride=8) {
    const boxes=chunks(vertices,decode(indices),stride)
    const visible=new Uint32Array(indices.length)
    const buffer=new BufferAttribute(visible,1)
    const mesh=(stride===2?surface:ribbon)(vertices,visible).setIndex(buffer)
    batches.push((left,top,right,bottom)=>{
      let count=0
      for(const b of boxes) {
        if(b.x0>right || b.x1<left || b.y0>bottom || b.y1<top) continue
        for(let i=b.start;i<b.end;i++) visible[count++]=indices[i]!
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
  const water=batch(take(Float32Array,1),take(Uint32Array,2),2)
  const vertices=take(Float32Array,3)
  const decks=batch(vertices,take(Uint32Array,4))
  const piers=batch(take(Float32Array,5),take(Uint32Array,6))
  const pulse=batch(take(Float32Array,7),take(Uint32Array,8))
  function update(view:LngLatBounds) {
    const [left,top]=project(view.getNorthWest().toArray())
    const [right,bottom]=project(view.getSouthEast().toArray())
    // Pad for raised geometry visible beyond the ground footprint at high pitch.
    const pad=Math.max(visual.cull.marginMetres,visual.cull.padding*Math.max(right-left,bottom-top))
    for(const cull of batches) cull(left-pad,top-pad,right+pad,bottom+pad)
  }
  return {water,decks,vertices,piers,pulse,picks:take(Uint32Array,9),update}
}
