import {analysis,bbox,visual} from '../config.mjs'
import {project,geographic} from '../utils/space.mjs'
import type {Location} from '../core/features'
import type {Bounds,Path} from '../core/analysis'

const cfg=analysis.graph
const [west,north]=project([bbox[0],bbox[3]])
const [east,south]=project([bbox[2],bbox[1]])
const cols=Math.ceil((east-west)/cfg.cell)+1,rows=Math.ceil((south-north)/cfg.cell)+1
// Scale Mercator chords down by the smallest metres/unit across the box.
// This is a lower bound on distance. Dividing by the maximum speed gives
// a lower bound on time, even on a graph with mixed road classes.
const shrink=Math.cos(bbox[3]*Math.PI/180)/Math.cos(visual.origin[1]*Math.PI/180)
type Ride={node:number,seconds:number}
type Line={stops:number[][]}
export class Network {
  readonly walk:boolean
  readonly x:Float32Array
  readonly y:Float32Array
  readonly head:Int32Array
  readonly next:Int32Array
  readonly to:Uint32Array
  readonly length:Float32Array
  readonly speed:Uint8Array
  readonly grid=new Int32Array(rows*cols).fill(-1)
  readonly links:Int32Array
  readonly transit=new Map<number,Ride[]>()
  readonly costs:Float64Array
  readonly settled:Uint32Array
  readonly parent:Int32Array
  private readonly priority:Float64Array
  private readonly position:Int32Array
  private readonly heap:Uint32Array
  private size=0
  private readonly timeFactor:number
  private readonly maxSpeed:number
  private readonly lowerBound:number
  connected=0
  constructor(buffer:ArrayBuffer,lines:Line[]=[]) {
    const header=new DataView(buffer)
    const magic=header.getUint32(0)
    this.walk=magic===0x48594457
    this.timeFactor=this.walk?36:3.6
    const nodes=header.getUint32(8,true),edges=header.getUint32(12,true),scale=header.getUint32(16,true)
    if((!this.walk && magic!==0x48594447) || header.getUint16(4,true)!==1 || header.getUint16(6,true)!==24 ||
      !nodes || !scale || header.getUint16(20,true)!==8 || header.getUint16(22,true)!==20 ||
      24+8*nodes+20*edges!==buffer.byteLength) throw Error('Invalid HYD graph')
    const x=this.x=new Float32Array(nodes),y=this.y=new Float32Array(nodes)
    for(let i=0;i<nodes;i++) {
      const offset=24+8*i
      const point=project([header.getInt32(offset,true)/scale,header.getInt32(offset+4,true)/scale])
      x[i]=point[0];y[i]=point[1]
    }
    // Opposite arcs occupy consecutive slots. An unavailable direction
    // has zero speed, but is still useful for the reverse connectivity pass.
    const head=this.head=new Int32Array(nodes).fill(-1)
    const next=this.next=new Int32Array(edges*2),to=this.to=new Uint32Array(edges*2)
    const length=this.length=new Float32Array(edges),speed=this.speed=new Uint8Array(edges*2)
    let fastest=0,bound=shrink
    for(let i=0,offset=24+nodes*8;i<edges;i++,offset+=20) {
      const u=header.getUint32(offset,true),v=header.getUint32(offset+4,true),a=2*i
      length[i]=header.getFloat32(offset+8,true)
      speed[a]=header.getUint8(offset+17)
      if(u>=nodes || v>=nodes || !speed[a] || !(length[i]!>0)) throw Error('Invalid street segment')
      if(!header.getUint8(offset+18)) speed[a+1]=speed[a]!
      // Quantization of very short edges can change their endpoint distance.
      // Cap the heuristic by the smallest stored length / chord ratio too.
      const dx=x[u]!-x[v]!,dy=y[u]!-y[v]!
      bound=Math.min(bound,length[i]!/Math.sqrt(dx*dx+dy*dy))
      fastest=Math.max(fastest,speed[a]!)
      to[a]=v;to[a+1]=u
      next[a]=head[u]!;head[u]=a
      next[a+1]=head[v]!;head[v]=a+1
    }
    this.lowerBound=bound
    this.maxSpeed=fastest/this.timeFactor
    const capacity=nodes+lines.reduce((n,l)=>n+l.stops.length,0)
    this.links=new Int32Array(nodes)
    this.settled=new Uint32Array(capacity)
    this.costs=new Float64Array(capacity)
    this.priority=new Float64Array(capacity)
    this.parent=new Int32Array(capacity)
    this.position=new Int32Array(capacity)
    this.heap=new Uint32Array(capacity+1)
    this.index()
    this.addStops(lines)
  }

  private index() {
    const {x,y,head,next,to,speed,settled,grid,links}=this
    // Iterative Kosaraju, reusing the search buffers as the DFS stack and
    // finish order. Only snap to the largest mutually reachable component.
    const {position,heap}=this
    const seen=new Uint8Array(x.length)
    let done=0
    for(let start=0;start<x.length;start++) {
      if(seen[start]) continue
      let top=0
      heap[top]=start;seen[start]=1;position[start]=head[start]!
      while(top>=0) {
        const u=heap[top]!,a=position[u]!
        if(a<0) {settled[done++]=u;top--;continue}
        position[u]=next[a]!
        const v=to[a]!
        if(speed[a] && !seen[v]) {
          seen[v]=1;position[v]=head[v]!;heap[++top]=v
        }
      }
    }
    let biggest=0,root=-1
    while(done>0) {
      const start=settled[--done]!
      if(!seen[start]) continue
      let n=1
      heap[0]=start;seen[start]=0
      for(let i=0;i<n;i++) {
        const u=heap[i]!
        links[u]=start
        for(let a=head[u]!;a>=0;a=next[a]!) {
          const v=to[a]!
          if(!speed[a^1] || !seen[v]) continue
          seen[v]=0;heap[n++]=v
        }
      }
      if(n>biggest) {biggest=n;root=start}
    }
    for(let i=0;i<x.length;i++) {
      if(links[i]!==root) continue
      const key=Math.floor((x[i]!-west)/cfg.cell)+Math.floor((y[i]!-north)/cfg.cell)*cols
      links[i]=grid[key]!
      grid[key]=i
      this.connected++
    }
    if(!this.connected) throw Error('No connected street network')
  }

  nearby([left,top,right,bottom]:Bounds,visit:(index:number)=>void) {
    const a=Math.max(0,Math.floor((left-west)/cfg.cell)),b=Math.min(cols-1,Math.floor((right-west)/cfg.cell))
    const c=Math.max(0,Math.floor((top-north)/cfg.cell)),d=Math.min(rows-1,Math.floor((bottom-north)/cfg.cell))
    for(let j=c;j<=d;j++) for(let i=a;i<=b;i++)
      for(let n=this.grid[j*cols+i]!;n>=0;n=this.links[n]!) visit(n)
  }

  nearest(point:readonly number[],limit:number=cfg.snapLimit) {
    const [x,y]=project(point)
    let best=limit*limit,id=-1
    this.nearby([x-limit,y-limit,x+limit,y+limit],n=>{
      const d=(this.x[n]!-x)**2+(this.y[n]!-y)**2
      if(d<best) {best=d;id=n}
    })
    return {id,distance:Math.sqrt(best)}
  }
  snap(point:Location) {
    const {id}=this.nearest(point)
    if(id<0) throw Error('No connected street nearby. Choose a point closer to the network.')
    return id
  }
  coordinate(i:number):Location {return geographic(this.x[i]!,this.y[i]!)}
  seconds(a:number) {return this.length[a>>1]!*this.timeFactor/this.speed[a]!}

  private addStops(lines:Line[]) {
    let id=this.x.length
    const connect=(from:number,node:number,seconds:number)=>{
      const list=this.transit.get(from)??[]
      list.push({node,seconds})
      this.transit.set(from,list)
    }
    for(const line of lines) {
      let previous:Location|undefined
      for(const stop of line.stops) {
        const {id:street,distance}=this.nearest(stop,cfg.metroAccess)
        if(street>=0) {
          const access=distance*3.6/cfg.walk
          connect(street,id,access+cfg.transfer)
          connect(id,street,access)
        }
        const current=project(stop)
        if(previous) connect(id-1,id,Math.hypot(current[0]-previous[0],current[1]-previous[1])*3.6/cfg.metro)
        previous=current
        id++
      }
    }
  }

  // Indexed binary heap. Each open vertex has one slot, even on decrease-key.
  private offer(v:number,cost:number,score:number,arc:number) {
    const {heap,position,priority}=this
    this.costs[v]=cost;this.parent[v]=arc;priority[v]=score
    let at=position[v] || ++this.size
    while(at>1) {
      const parent=heap[at>>1]!
      if(priority[parent]!<=score) break
      heap[at]=parent;position[parent]=at;at>>=1
    }
    heap[at]=v;position[v]=at
  }
  private pop() {
    const {heap,position,priority}=this
    const top=heap[1]!,last=heap[this.size--]!,score=priority[last]!
    let at=1
    while(at*2<=this.size) {
      let child=at*2
      if(child<this.size && priority[heap[child+1]!]!<priority[heap[child]!]!) child++
      const v=heap[child]!
      if(priority[v]!>=score) break
      heap[at]=v;position[v]=at;at=child
    }
    heap[at]=last;position[last]=at;position[top]=-1
    return top
  }
  // With no goal, the heuristic vanishes and this is time-capped Dijkstra.
  search(start:number,goal:number,fastest:boolean,cap=Infinity,metro=false) {
    const {head,next,to,x,y,costs,position,length,speed}=this
    const factor=this.lowerBound/(fastest?this.maxSpeed:1)
    costs.fill(Infinity);position.fill(0)
    this.size=0
    let count=0
    this.offer(start,0,0,-1)
    while(this.size) {
      const u=this.pop(),cost=costs[u]!
      if(u===goal) break
      if(u<x.length) {
        this.settled[count++]=u
        for(let a=head[u]!;a>=0;a=next[a]!) {
          const v=to[a]!
          if(!speed[a] || position[v]===-1) continue
          const total=cost+(fastest?this.seconds(a):length[a>>1]!)
          if(total>cap || total>=costs[v]!) continue
          let score=total
          if(goal>=0) {
            const dx=x[v]!-x[goal]!,dy=y[v]!-y[goal]!
            score+=Math.sqrt(dx*dx+dy*dy)*factor
          }
          this.offer(v,total,score,a)
        }
      }
      if(metro) {
        const rides=this.transit.get(u)
        if(rides) for(const {node,seconds} of rides) {
          const total=cost+seconds
          if(total<=cap && total<costs[node]!) this.offer(node,total,total,-1)
        }
      }
    }
    return count
  }
  route(points:Location[],fastest:boolean):Path {
    const nodes=points.map(p=>this.snap(p))
    if(nodes.length<2) throw Error('Choose two points')
    const arcs:number[]=[]
    for(let i=1;i<nodes.length;i++) {
      const start=nodes[i-1]!,end=nodes[i]!
      this.search(start,end,fastest)
      if(!Number.isFinite(this.costs[end])) throw Error('No connected route')
      const leg:number[]=[]
      for(let n=end;n!==start;) {
        const a=this.parent[n]!
        leg.push(a)
        n=this.to[a^1]!
      }
      for(let j=leg.length-1;j>=0;j--) arcs.push(leg[j]!)
    }
    if(!arcs.length) throw Error('Both points snap to the same junction. Move one pin.')
    const segments=new Float32Array(arcs.length*6)
    let metres=0,seconds=0,left=Infinity,top=Infinity,right=-Infinity,bottom=-Infinity
    for(let i=0;i<arcs.length;i++) {
      const a=arcs[i]!,u=this.to[a^1]!,v=this.to[a]!,d=this.length[a>>1]!
      segments.set([this.x[u]!,this.y[u]!,this.x[v]!,this.y[v]!,metres,d],6*i)
      left=Math.min(left,this.x[u]!,this.x[v]!);right=Math.max(right,this.x[u]!,this.x[v]!)
      top=Math.min(top,this.y[u]!,this.y[v]!);bottom=Math.max(bottom,this.y[u]!,this.y[v]!)
      metres+=d;seconds+=this.seconds(a)
    }
    return {extent:[left,top,right,bottom],segments,points:nodes.map(n=>this.coordinate(n)),metres,seconds}
  }
}
