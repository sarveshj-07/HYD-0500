import {PMTiles} from 'pmtiles'
import type {Attributes} from '../core/features'
import type {PickRef} from '../utils/view'
import {recordsInLayer} from '../utils/tile'
import {zoom} from '../config.mjs'

type Request={url:string,ref:PickRef}
export type Lookup={tags?:Attributes,error?:boolean}
const names={road:'roads',poi:'pois',building:'buildings',station:'rail'}
async function lookup({url,ref}:Request):Promise<Lookup> {
  const archive=new PMTiles(url)
  const [lon,lat]=ref.center
  for(const z of new Set([ref.tileZoom,zoom.max])) {
    // The saved location can lie just outside a clipped feature. Only
    // inspect adjacent tiles when close to an XYZ boundary.
    const n=2**z,x=(lon+180)*n/360,y=(1-Math.asinh(Math.tan(lat*Math.PI/180))/Math.PI)*n/2
    function near(v:number) {
      const k=Math.floor(v),offset=v-k
      return offset<.06?[k,k-1]:offset>.94?[k,k+1]:[k]
    }
    for(const col of near(x)) for(const row of near(y)) {
      const tile=await archive.getZxy(z,col,row)
      if(!tile) continue
      for(const {attrs} of recordsInLayer(new Uint8Array(tile.data),names[ref.kind],ref.id)) return {tags:attrs}
    }
  }
  if(ref.kind==='poi') {
    const sites=await fetch(new URL('../../data/sites.geojson',import.meta.url))
    if(!sites.ok) throw Error('Site data unavailable')
    const data=await sites.json() as {features:{id:number,properties:Attributes}[]}
    return {tags:data.features.find(item=>item.id===ref.id)?.properties}
  }
  return {}
}
self.onmessage=async({data}:MessageEvent<Request>)=>{
  try {self.postMessage(await lookup(data))}
  catch {self.postMessage({error:true} satisfies Lookup)}
}
