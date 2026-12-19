import {recordsInLayer} from '../utils/tile.ts'
import {ShapeUtils,Vector2} from 'three'
import {Cursor} from '../utils/protobuf.mjs'
import {insert} from '../utils/spatial.mjs'
import type {Attributes} from '../core/features'
import {detail,zoom,interaction} from '../config.mjs'
import {origin,metresPerWorld} from '../utils/space.mjs'

const c=detail.blocks
type Ring=Vector2[]
export type Tile={z:number,x:number,y:number}
type RecordRange={first:number,count:number,id:number,tags:Attributes,offset:number}
export type Payload={bounds:Float32Array,records:RecordRange[],grid:Map<number,number[]>,byId:Map<number,RecordRange[]>,vertices:Float32Array,indices:Uint32Array,footprints:number,maxHeight:number}

function signed(n:number) {return (n>>>1)^-(n&1)}

// MVT MoveTo and LineTo deltas span all rings of a feature. In tile coordinates
// y increases southward, so positive signed area denotes an outer ring.
function polygons(bytes:Uint8Array) {
  const path=new Cursor(bytes)
  let x=0,y=0
  const result:Ring[][]=[]
  let ring:Ring=[]
  while(!path.done) {
    const command=path.number(),op=command&7
    if(op===7) {
      if(ring.length>=3) {
        if(ShapeUtils.area(ring)>0) result.push([ring])
        else result.at(-1)?.push(ring)
      }
      ring=[]
    } else if(op===1 || op===2) {
      for(let i=command>>>3;i>0;i--) {
        x+=signed(path.number()); y+=signed(path.number())
        ring.push(new Vector2(x,y))
      }
    } else throw Error('Invalid footprint command')
  }
  return result
}

// Keep the axis of the longest wall. Axis-aligned boxes would obscure diagonal
// streets. Shapes touching a tile boundary keep their actual footprint.
function box(ring:Ring) {
  let longest=0,u=1,v=0,prior=ring.at(-1)!
  for(const p of ring) {
    const dx=p.x-prior.x,dy=p.y-prior.y,d=dx*dx+dy*dy
    if(d>longest) {
      longest=d
      u=dx/Math.sqrt(d); v=dy/Math.sqrt(d)
    }
    prior=p
  }
  let a=Infinity,b=-Infinity,h=Infinity,k=-Infinity
  for(const p of ring) {
    const x=p.x*u+p.y*v,y=p.y*u-p.x*v
    a=Math.min(a,x); b=Math.max(b,x)
    h=Math.min(h,y); k=Math.max(k,y)
  }
  const at=(x:number,y:number)=>new Vector2(x*u-y*v,y*u+x*v)
  return [at(a,h),at(b,h),at(b,k),at(a,k)]
}

// Remove the tippecanoe tile buffer with four half-plane cuts. Walls on a cut
// are omitted below so a shared edge never creates a facade inside a building.
function clip(input:Ring,extent:number) {
  for(const axis of ['x','y'] as const) for(const edge of [0,extent]) {
    if(!input.length) return input
    const output:Ring=[]
    let a=input.at(-1)!
    for(const b of input) {
      const insideA=edge?a[axis]<=edge:a[axis]>=edge
      const insideB=edge?b[axis]<=edge:b[axis]>=edge
      if(insideA!==insideB) {
        const p=a.clone().lerp(b,(edge-a[axis])/(b[axis]-a[axis]))
        p[axis]=edge
        output.push(p)
      }
      if(insideB) output.push(b)
      a=b
    }
    input=output
  }
  return input
}

export function buildTile({x,y,z}:Tile,bytes:Uint8Array):Payload {
  const world=2**z
  const left=(x/world-origin[0]!)*metresPerWorld
  const top=(y/world-origin[1]!)*metresPerWorld
  const far=z<c.near, minArea=c.boxArea[z-zoom.building]??0
  const v:number[]=[],idx:number[]=[],bounds:number[]=[]
  let footprints=0,maxHeight=0

  const records:RecordRange[]=[],grid=new Map<number,number[]>(),byId=new Map<number,RecordRange[]>()
  function extrude(rings:Ring[],extent:number,height:number,id:number,tags:Attributes) {
    const seed=id%c.maxSeed,first=idx.length
    const scale=metresPerWorld/(extent*world)
    const outer=rings[0]!
    if(height<c.tall && ShapeUtils.area(outer)*scale*scale<minArea) return
    const border=(p:Vector2)=>p.x<=0||p.y<=0||p.x>=extent||p.y>=extent
    const touches=outer.some(border)
    if(touches) {
      if(outer.every(p=>p.x<=0)||outer.every(p=>p.y<=0)||outer.every(p=>p.x>=extent)||outer.every(p=>p.y>=extent)) return
      const roof=clip(outer,extent)
      if(roof.length<3 || ShapeUtils.area(roof)<=0) return
      rings=[roof,...rings.slice(1).map(r=>clip(r,extent)).filter(r=>r.length>=3)]
    } else if(far && rings.length===1) {
      const simple=box(outer)
      if(!simple.some(border)) rings=[simple]
    }
    const roof=rings[0]!
    const triangles=rings.length===1 && roof.length===4 && far && !touches
      ? [[0,1,2],[0,2,3]] : ShapeUtils.triangulateShape(roof,rings.slice(1))
    if(!triangles.length) return
    const base=v.length/7
    for(const ring of rings) for(const p of ring) v.push(left+p.x*scale,top+p.y*scale,height,height,0,-1,seed)
    for(const t of triangles) idx.push(base+t[0]!,base+t[1]!,base+t[2]!)
    for(const ring of rings) {
      let a=ring.at(-1)!
      for(const b of ring) {
        const dx=b.x-a.x,dy=b.y-a.y,len=Math.hypot(dx,dy)
        const seam=touches && ((dx===0&&(a.x===0||a.x===extent))||(dy===0&&(a.y===0||a.y===extent)))
        if(len && !seam) {
          // The right-hand normal in south-positive tile space points outwards.
          // Encode outward wall direction in one float. The shader can move
          // the sun without rebuilding or re-uploading the merged tile.
          const light=Math.atan2(-dx,dy)/(2*Math.PI)+0.5
          const i=v.length/7
          const ax=left+a.x*scale,ay=top+a.y*scale,bx=left+b.x*scale,by=top+b.y*scale
          v.push(ax,ay,0,height,0,light,seed, bx,by,0,height,len*scale,light,seed,
            ax,ay,height,height,0,light,seed, bx,by,height,height,len*scale,light,seed)
          idx.push(i,i+1,i+2,i+2,i+1,i+3)
        }
        a=b
      }
    }
    const record={id,first,count:idx.length-first,tags,offset:-1}
    let x0=Infinity,y0=Infinity,x1=-Infinity,y1=-Infinity
    for(const p of roof) {
      const px=left+p.x*scale,py=top+p.y*scale
      x0=Math.min(x0,px);y0=Math.min(y0,py);x1=Math.max(x1,px);y1=Math.max(y1,py)
    }
    bounds.push(x0,y0,x1,y1,height)
    insert(grid,interaction.cell,x0,y0,x1,y1,records.length)
    records.push(record)
    const ranges=byId.get(id)
    if(ranges) ranges.push(record)
    else byId.set(id,[record])
    footprints++
    maxHeight=Math.max(maxHeight,height)
  }

  for(const {id,attrs,path,extent} of recordsInLayer(bytes,'buildings')) {
    const height=Number(attrs.height)
    if(Number.isFinite(height) && height>=c.minHeight)
      for(const polygon of polygons(path)) extrude(polygon,extent,height,id,attrs)
  }
  return {records,grid,byId,bounds:new Float32Array(bounds),vertices:new Float32Array(v),indices:new Uint32Array(idx),footprints,maxHeight}
}
