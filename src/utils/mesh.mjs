import {visual} from '../config.mjs'

// The repeated 0,1,2,2,1,3 pattern of triangle strips compresses exceptionally
// well as first differences. Unsigned wraparound also handles negative deltas.
/** @param {Uint32Array} indices */
export function encode(indices) {
  for(let i=indices.length-1;i>0;i--) indices[i]-=indices[i-1]
  return indices
}

/** @param {Uint32Array} indices */
export function decode(indices) {
  for(let i=1;i<indices.length;i++) indices[i]+=indices[i-1]
  return indices
}

/**
 * Keep one GPU index buffer per effect. Consecutive triangles share vertices,
 * so stop a block at the end of each strip or the configured size limit.
 * @param {Float32Array} vertices @param {Uint32Array} indices @param {number} stride
 */
export function chunks(vertices,indices,stride) {
  const boxes=[]
  for(let i=0;i<indices.length;) {
    const start=i
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
    const end=Math.min(indices.length,i+3*visual.cull.maxTriangles)
    while(i<end) {
      if(stride===8 && i>start && i%6===0 && indices[i]!==indices[i-1]-1) break
      for(let j=0;j<3;j++) {
        const offset=stride*indices[i++],x=vertices[offset],y=vertices[offset+1]
        x0=Math.min(x0,x); y0=Math.min(y0,y)
        x1=Math.max(x1,x); y1=Math.max(y1,y)
      }
    }
    boxes.push({x0,y0,x1,y1,start,end:i})
  }
  return boxes
}
