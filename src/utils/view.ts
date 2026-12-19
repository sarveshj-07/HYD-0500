import {analysis,bbox,camera,hud,zoom} from '../config.mjs'
import type {Location,Feature} from '../core/features'
import type {Criteria,Job} from '../core/analysis'

export type CameraState={center:Location,zoom:number,pitch:number,bearing:number}
export type PickRef=Pick<Feature,'kind'|'id'|'center'> & {tileZoom:number}
export type Overlay=Extract<Job,{type:'reach'|'route'|'query'}>
export type LayerChoice={enabled:boolean,opacity:number}
export const groups=['roads','rail','blocks','water','parks','poi','labels','traffic'] as const
export type View={
  layers?:LayerChoice[],minute?:number,windows?:string,playing?:boolean,
  selection?:PickRef,overlay?:Overlay,invalid?:boolean
}

const within=(v:unknown,lo:number,hi:number):v is number=>typeof v==='number' && Number.isFinite(v) && v>=lo && v<=hi
function locationInCity(p:unknown):p is Location {
  return Array.isArray(p) && p.length===2 && within(p[0],bbox[0],bbox[2]) && within(p[1],bbox[1],bbox[3])
}
const numbers=(value:string|null)=>value?.split(',').map(v=>v.trim()===''?NaN:Number(v))??[]

export function readCamera(params:URLSearchParams):CameraState|undefined {
  if(params.get('v')!=='1') return
  const raw=numbers(params.get('cam'))
  const location=raw.slice(0,2),[, ,z,p,b]=raw
  if(raw.length===5 && locationInCity(location) && within(z,zoom.min,camera.maxZoom) &&
    within(p,0,camera.maxPitch) && within(b,-180,180))
    return {center:location,zoom:z,pitch:p,bearing:b}
}

function criteriaOK(c:Criteria) {
  const q=analysis.query
  if(c.type==='bridge') return true
  if(c.type==='lanes') return q.lanes.some(n=>n===c.min)
  return c.type==='near' && typeof c.from==='string' && typeof c.near==='string' &&
    Object.hasOwn(q.categories,c.from) && Object.hasOwn(q.categories,c.near) && q.distances.some(n=>n===c.distance)
}
// Never pass an arbitrary job from the URL into a worker. Rebuild only
// the supported public operations with bounded inputs and well-formed points.
function parseOverlay(text:string):Overlay|undefined {
  try {
    const job=JSON.parse(text) as Overlay
    if(job.type==='query' && criteriaOK(job.criteria)) return {type:'query',criteria:job.criteria}
    if(job.type==='query') return
    const {mode}=job
    if(!['walk','drive','metro'].includes(mode)) return
    if(job.type==='reach' && locationInCity(job.center)) return {type:'reach',mode,center:job.center}
    if(job.type==='route' && mode!=='metro' && typeof job.fastest==='boolean' && Array.isArray(job.points) &&
       job.points.length>=2 && job.points.length<=analysis.ui.maxPoints && job.points.every(locationInCity))
      return {type:'route',mode,fastest:job.fastest,points:job.points}
  } catch {return}
}
export function parseView(hash:string):View {
  if(!hash || hash==='#') return {}
  if(hash.length>hud.maxLink) return {invalid:true}
  const params=new URLSearchParams(hash.slice(1))
  if(!readCamera(params)) return {invalid:true}
  const view:View={}
  const values=numbers(params.get('layers'))
  // Disabled layers keep their last slider setting via -(value+1).
  if(values.length===groups.length && values.every(n=>Number.isInteger(n) && within(n,-101,100)))
    view.layers=values.map(n=>({enabled:n>=0,opacity:n>=0?n:-n-1}))
  else if(params.has('layers')) view.invalid=true
  const t=params.get('time'),w=params.get('windows')
  if(t && /^\d+$/.test(t) && +t<1440) view.minute=+t
  else if(t!==null) view.invalid=true
  if(w && ['auto','day','night'].includes(w)) view.windows=w
  else if(w!==null) view.invalid=true
  if(params.has('play')) view.playing=params.get('play')==='1'
  const sel=params.get('sel')
  if(sel) {
    const [kind,...rest]=sel.split(',')
    const [id,tileZoom,...center]=numbers(rest.join(','))
    if((kind==='road'||kind==='station'||kind==='poi'||kind==='building') &&
       id!==undefined && Number.isSafeInteger(id) && id>0 && within(tileZoom,zoom.min,zoom.max) &&
       Number.isInteger(tileZoom) && locationInCity(center)) view.selection={kind,id,tileZoom,center}
    else view.invalid=true
  }
  const job=params.get('a')
  if(job) {
    view.overlay=parseOverlay(job)
    if(!view.overlay) view.invalid=true
  }
  return view
}
export function encodeView(cam:CameraState,view:View,cinematic:boolean) {
  const p=new URLSearchParams({v:'1'})
  const coords=(point:Location)=>point.map(n=>n.toFixed(hud.coordinateDigits))
  p.set('cam',[...coords(cam.center),...[cam.zoom,cam.pitch,cam.bearing].map(v=>v.toFixed(hud.cameraDigits))].join(','))
  if(view.layers) p.set('layers',view.layers.map(l=>l.enabled?l.opacity:-1-l.opacity).join(','))
  if(view.minute!==undefined) p.set('time',String(view.minute))
  if(view.windows) p.set('windows',view.windows)
  p.set('fx',cinematic?'1':'0')
  p.set('play',view.playing?'1':'0')
  const pick=view.selection
  if(pick) p.set('sel',[pick.kind,pick.id,pick.tileZoom,...coords(pick.center)].join(','))
  if(view.overlay) p.set('a',JSON.stringify(view.overlay))
  return '#'+p.toString().replaceAll('%2C',',')
}
