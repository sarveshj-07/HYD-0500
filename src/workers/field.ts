import {analysis} from '../config.mjs'
import type {Location} from '../core/features'
import type {Reach} from '../core/analysis'
import type {Network} from './network'

const {field:f,graph}=analysis
export const limit=f.minutes[2]*60

export function reach(network:Network,center:Location,metro:boolean):Reach {
  const start=network.snap(center)
  const visited=network.search(start,-1,true,limit,metro)
  const {x,y,head,next,speed,length,to,costs,settled}=network
  let left=Infinity,right=-Infinity,top=Infinity,bottom=-Infinity
  for(let i=0;i<visited;i++) {
    const u=settled[i]!
    left=Math.min(left,x[u]!);right=Math.max(right,x[u]!)
    top=Math.min(top,y[u]!);bottom=Math.max(bottom,y[u]!)
  }
  // Rasterize time on the network first. Include partial edges at the cap.
  // Onboard metro states never seed pixels between stations.
  const size=f.resolution,buffer=network.walk?f.walkBuffer:f.driveBuffer
  const span=Math.max(size*f.minCell,Math.max(right-left,bottom-top)+4*buffer)
  const cell=span/size
  left=(left+right-span)/2;top=(top+bottom-span)/2
  const seed=new Float32Array(size*size).fill(Infinity)
  for(let i=0;i<visited;i++) {
    const u=settled[i]!,cost=costs[u]!,ax=(x[u]!-left)/cell,ay=(y[u]!-top)/cell
    const idx=Math.floor(ay)*size+Math.floor(ax)
    seed[idx]=Math.min(cost,seed[idx]!)
    for(let a=head[u]!;a>=0;a=next[a]!) {
      if(!speed[a] || length[a>>1]!<cell/2) continue
      const v=to[a]!,time=network.seconds(a),dx=(x[v]!-x[u]!)/cell,dy=(y[v]!-y[u]!)/cell
      const steps=Math.ceil(Math.max(Math.abs(dx),Math.abs(dy))*2)
      for(let j=1;j<steps;j++) {
        const k=j/steps,t=cost+time*k
        if(t>limit) break
        const px=Math.floor(ax+dx*k),py=Math.floor(ay+dy*k)
        if(px<0||py<0||px>=size||py>=size) break
        const key=py*size+px
        if(t<seed[key]!) seed[key]=t
      }
    }
  }
  // Bounded final walking connection prevents a convex hull from filling
  // entire lakes and empty districts. The last byte value means unreachable.
  const pixels=new Uint8Array(size*size).fill(255)
  const radius=Math.ceil(buffer/cell)
  const offsets:number[]=[],penalty:number[]=[]
  for(let dy=-radius;dy<=radius;dy++) for(let dx=-radius;dx<=radius;dx++) {
    const metres=Math.hypot(dx,dy)*cell
    if(metres>buffer) continue
    offsets.push(dy*size+dx);penalty.push(metres*3.6/graph.walk)
  }
  for(let i=0;i<seed.length;i++) {
    const base=seed[i]!
    if(!Number.isFinite(base) || i%size<radius || i%size>=size-radius) continue
    for(let j=0;j<offsets.length;j++) {
      const k=i+offsets[j]!,total=base+penalty[j]!
      if(total>limit) continue
      const value=Math.round(total*254/limit)
      if(value<pixels[k]!) pixels[k]=value
    }
  }
  return {pixels,extent:[left,top,left+span,top+span],origin:network.coordinate(start),visited}
}
