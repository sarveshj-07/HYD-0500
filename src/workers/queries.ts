import {analysis,graph} from '../config.mjs'
import {project} from '../utils/space.mjs'
import type {Criteria,Matches} from '../core/analysis'
import type {Location} from '../core/features'

type Item=[string,number,number]
type Roads=[number,number,Location[][]][]
const cell=analysis.query.cell
type Point={x:number,y:number,lon:number,lat:number}
const key=(x:number,y:number)=>x+y*65536
// Exact great-circle test after coarse bucket rejection.
const rad=Math.PI/180
function within(a:Point,b:Point,distance:number) {
  const dLat=(a.lat-b.lat)*rad/2,dLon=(a.lon-b.lon)*rad/2
  return Math.sin(dLat)**2+Math.cos(a.lat*rad)*Math.cos(b.lat*rad)*Math.sin(dLon)**2<=Math.sin(distance/(2*graph.earthRadius))**2
}

export function queryIndex({points,roads}:{points:Item[],roads:Roads}) {
  const grid=new Map<string,Map<number,Point[]>>()
  for(const [category,lon,lat] of points) {
    let cells=grid.get(category)
    if(!cells) grid.set(category,cells=new Map())
    const [x,y]=project([lon,lat]),id=key(Math.floor(x/cell),Math.floor(y/cell))
    const list=cells.get(id)??[]
    list.push({x,y,lon,lat})
    cells.set(id,list)
  }
  return function execute(criteria:Criteria):Matches {
    let count=0
    const centers:number[]=[],segments:number[]=[]
    if(criteria.type==='near') {
      const {from,near,distance}=criteria
      const source=grid.get(from),targets=grid.get(near)
      // One extra cell accommodates the Mercator scale variation in Hyderabad.
      const n=Math.ceil(distance/cell)+1
      if(source && targets) for(const list of source.values()) sourcePoint:for(const pt of list) {
        const col=Math.floor(pt.x/cell),row=Math.floor(pt.y/cell)
        for(let y=row-n;y<=row+n;y++) for(let x=col-n;x<=col+n;x++) {
          const bucket=targets.get(key(x,y))
          if(!bucket) continue
          for(const other of bucket) if(pt!==other && within(pt,other,distance)) {
            centers.push(pt.x,pt.y);count++
            continue sourcePoint
          }
        }
      }
    } else for(const [lanes,bridge,parts] of roads) {
      if(criteria.type==='lanes'?lanes<criteria.min:!bridge) continue
      count++
      for(const line of parts) {
        let [x,y]=project(line[0]!),arc=0
        for(let i=1;i<line.length;i++) {
          const [u,v]=project(line[i]!),length=Math.hypot(u-x,v-y)
          if(length) segments.push(x,y,u,v,arc,length)
          x=u;y=v;arc+=length
        }
      }
    }
    return {count,centers:new Float32Array(centers),segments:new Float32Array(segments)}
  }
}
