import type {screenRay} from '../utils/spatial.mjs'

export type Ray=ReturnType<typeof screenRay>
export type Attributes=Record<string,string|number|boolean>
export type Location=[number,number]
export type Feature={
  id:number
  kind:'road'|'building'|'station'|'poi'
  tags:Attributes
  center:Location
  z:number
}
export type Directory={
  pages:[number,number,number][]
  links:Record<number,number>
  decks:Record<number,Attributes>
  stations:Record<number,Attributes>
}
export type Origin={mode:'route'|'isochrone',center:Location,name:string}
export type Place={name:string,kind:string,center:Location,zoom:number}

export function human(value:unknown) {
  const text=String(value).replaceAll('_',' ')
  return text.charAt(0).toUpperCase()+text.slice(1)
}
export function featureType({kind,tags:p}:Feature) {
  if(kind==='road') return human(p.highway??kind)+' road'
  if(kind==='station') return p.metro?'Metro station':'Rail station'
  if(kind==='poi') return p.symbol==='tech'?'Tech park':human(p.amenity??p.symbol??'Point of interest')
  return !p.building || p.building==='yes' || p.building==='other'?'Building':human(p.building)
}
export function featureName(f:Feature) {
  return String(f.tags.name || featureType(f))
}
