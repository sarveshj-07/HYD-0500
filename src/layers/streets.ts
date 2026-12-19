import {hud} from '../config.mjs'
import {normal,project,roadIndex} from '../utils/space.mjs'
import type {Location,Directory} from '../core/features'
import type {Hit} from './picking'
import {ribbon,type geometry} from './mesh'

type Way=[number,number,Location[]]
export function streets({vertices,picks}:ReturnType<typeof geometry>,directory:Directory,decks:Map<number,number>) {
  const url=new URL('../../data/street-pages.bin',import.meta.url)
  function build(ways:Way[]) {
    const v:number[]=[],indices:number[]=[]
    for(const [id,kind,line] of ways) {
      const base=v.length/8
      const offset=decks.get(id)
      if(offset!==undefined) {
        const first=picks[offset+1]!*8
        for(let i=first;i<first+16*picks[offset+2]!;i++) v.push(i%8===7?0:vertices[i]!)
      } else {
        const points=line.map(project)
        for(let i=0;i<points.length;i++) {
          const [nx,ny]=normal(points,i)
          for(const side of [-1,1]) v.push(...points[i]!,0,nx*side,ny*side,0,kind,0)
        }
      }
      for(let i=base;i<v.length/8-2;i+=2) indices.push(i,i+1,i+2,i+2,i+1,i+3)
    }
    if(indices.length) return ribbon(new Float32Array(v),new Uint32Array(indices))
  }
  function fragment(hit:Hit) {
    const g=hit.fragment?.geometry
    const lines:number[][][]=g?.type==='LineString'?[g.coordinates]:g?.type==='MultiLineString'?g.coordinates:[[]]
    return build(lines.map(line=>[hit.id,roadIndex(String(hit.tags.highway)),line as Location[]]))
  }
  async function full(id:number,signal:AbortSignal) {
    const group=directory.links[id]??id
    const page=directory.pages.slice().reverse().find(([first])=>first<=group)
    if(!page) throw Error('No road page')
    const [,offset,size]=page
    const request=await fetch(url,{headers:{Range:'bytes='+offset+'-'+(offset+size-1)},signal:AbortSignal.any([signal,AbortSignal.timeout(hud.requestMs)])})
    if(!request.ok) throw Error('Street data unavailable')
    const data=await request.blob()
    const part=request.status===206?data:data.slice(offset,offset+size)
    const table:Record<number,Way[]>=await new Response(part.stream().pipeThrough(new DecompressionStream('gzip'))).json()
    if(!table[group]) throw Error('No entry for road '+id)
    return build(table[group])
  }
  return {fragment,full}
}
