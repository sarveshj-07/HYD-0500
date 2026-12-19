import type {PickRef,Overlay} from '../utils/view'
import type {Location} from './features'

export type Mode='walk'|'drive'|'metro'
export type Bounds=[number,number,number,number]
export type Path={extent:Bounds,segments:Float32Array,points:Location[],metres:number,seconds:number}
export type Reach={pixels:Uint8Array,extent:Bounds,origin:Location,visited:number}
export type Matches={segments:Float32Array,centers:Float32Array,count:number}
export type Agents={paths:Float32Array,cars:number,people:number}
export type Criteria={type:'near',from:string,near:string,distance:number}|{type:'lanes',min:number}|{type:'bridge'}
export type Job=
  |{type:'prepare',mode:Mode}
  |{type:'route',mode:Exclude<Mode,'metro'>,points:Location[],fastest:boolean}
  |{type:'reach',mode:Mode,center:Location}
  |{type:'query',criteria:Criteria}
  |{type:'agents',bounds:Bounds,limit:number}
export type Answer=
  |{type:'prepare',mode:Mode}
  |({type:'route'} & Path)
  |({type:'reach'} & Reach)
  |({type:'query'} & Matches)
  |({type:'agents'} & Agents)
  |{type:'error',message:string}
export type Request={id:number,job:Job,driveURL:string}
export type Result={id:number,answer:Answer,load:number,compute:number}

export type Solar={minutes:number,altitude:number,azimuth:number,day:number,density:number}
export type Scene={
  selection?:PickRef
  job?:Overlay
  opening?:number
  capture?:(point:Location)=>void
  solar:Solar
  overlay?:Extract<Answer,{type:'route'|'reach'|'query'}>
  agents?:Agents
  playing:boolean
  alpha:number
}
