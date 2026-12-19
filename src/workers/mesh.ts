import {chunks,decode} from '../utils/mesh.mjs'

export type Batch={vertices:Float32Array,indices:Uint32Array,boxes:Float32Array}
export type Prepared={water:Batch,decks:Batch,piers:Batch,pulse:Batch,picks:Uint32Array}

self.onmessage=({data:bytes}:MessageEvent<ArrayBuffer>)=>{
  const header=new Uint32Array(bytes,0,10)
  if(header[0]!==0x33445948 || header.subarray(1).reduce((a,b)=>a+b,header.length)*4!==bytes.byteLength)
    throw Error('Invalid HYD3 geometry')
  const transfer:ArrayBuffer[]=[bytes]
  let offset=header.byteLength
  function take<T extends Float32Array|Uint32Array>(ctor:new(data:ArrayBuffer,offset:number,n:number)=>T,i:number) {
    const data=new ctor(bytes,offset,header[i]!)
    offset+=data.byteLength
    return data
  }
  function batch(i:number,stride=8) {
    const vertices=take(Float32Array,i),indices=decode(take(Uint32Array,i+1))
    // Send six packed scalars per block, not thousands of cloned JS objects.
    // Float32 exactly represents integer offsets through 2^24.
    if(indices.length>2**24) throw Error('Mesh block offset overflow')
    const cells=chunks(vertices,indices,stride)
    const boxes=new Float32Array(cells.length*6)
    for(let j=0;j<cells.length;j++) {
      const {x0,x1,y0,y1,start,end}=cells[j]!,k=j*6
      boxes[k]=x0;boxes[k+1]=y0;boxes[k+2]=x1;boxes[k+3]=y1;boxes[k+4]=start;boxes[k+5]=end
    }
    transfer.push(boxes.buffer)
    return {vertices,indices,boxes}
  }
  const payload:Prepared={water:batch(1,2),decks:batch(3),piers:batch(5),pulse:batch(7),picks:take(Uint32Array,9)}
  self.postMessage(payload,{transfer})
}
