import {analysis} from '../config.mjs'
import type {Bounds,Agents} from '../core/analysis'
import type {Network} from './network'

const cfg=analysis.simulation
// Each instance represents a time interval of one journey. Interpolating
// between adjacent graph nodes on the GPU avoids a CPU update per frame.
export function journeys(drive:Network,walk:Network,bounds:Bounds,limit:number,random=Math.random):Agents {
  const paths:number[]=[]
  function sample(g:Network,count:number) {
    const candidates:number[]=[]
    const {x,y,to,head,next,speed}=g
    const [west,north,east,south]=bounds
    g.nearby(bounds,i=>{
      if(x[i]!>=west && x[i]!<=east && y[i]!>=north && y[i]!<=south) candidates.push(i)
    })
    if(!candidates.length) return 0
    let total=0
    for(let i=0;i<count;i++) {
      let u=candidates[Math.floor(random()*candidates.length)]!,prev=-1,elapsed=0
      const phase=random()*cfg.period
      for(let n=0;n<cfg.maxSegments && elapsed<cfg.period;n++) {
        let chosen=-1,options=0
        for(let a=head[u]!;a>=0;a=next[a]!) {
          if(speed[a] && to[a]!==prev && random()*++options<1) chosen=a
        }
        if(chosen<0) for(let a=head[u]!;a>=0;a=next[a]!) if(speed[a]) {chosen=a;break}
        if(chosen<0) break
        const v=to[chosen]!,duration=g.seconds(chosen)/(g.walk?1:cfg.streetSpeed)
        paths.push(x[u]!,y[u]!,x[v]!,y[v]!,elapsed,duration,phase,Number(g.walk))
        prev=u;u=v;elapsed+=duration
      }
      if(elapsed>0) total++
    }
    return total
  }
  const people=Math.round(limit*cfg.peopleShare)
  const cars=sample(drive,limit-people),walkers=sample(walk,people)
  return {paths:new Float32Array(paths),cars,people:walkers}
}
