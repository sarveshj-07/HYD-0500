import {createReadStream,readFileSync,writeFileSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {gzipSync} from 'node:zlib'
import {interaction as cfg,bbox} from '../config.mjs'
import {roadIndex} from '../utils/space.mjs'

const records=[],parents=new Map(),junctions=new Map(),decks={},stations={},places=[]
const {duplicates}=JSON.parse(readFileSync('data/platforms.json'))
function root(id) {
  let p=id
  while(parents.has(p)) p=parents.get(p)
  if(p!==id) parents.set(id,p)
  return p
}
// Union only identically named ways that share an actual OSM coordinate.
// Spatial proximity alone could merge parallel streets or a grade crossing.
function road({id,properties:p,geometry:g}) {
  if(g.type!=='LineString') throw Error('Unexpected OSM road shape')
  if(p.offset_m>0) decks[id]=p
  records.push([id,roadIndex(p.highway),p.offset_m>0?[]:g.coordinates])
  if(!p.name) return
  for(const point of g.coordinates) {
    const key=p.name.trim().toLowerCase()+'|'+point
    if(junctions.has(key)) {
      const a=root(junctions.get(key)),b=root(id)
      if(a!==b) parents.set(Math.max(a,b),Math.min(a,b))
    } else junctions.set(key,id)
  }
}
function add(name,kind,[lon,lat],zoom=cfg.flight.site) {
  if(!name || lon<bbox[0] || lon>bbox[2] || lat<bbox[1] || lat>bbox[3]) return
  places.push({name,kind,center:[+lon.toFixed(7),+lat.toFixed(7)],zoom})
}
for(const file of ['work/city.geojsonl','work/points.geojsonl']) {
  for await(const line of createInterface({input:createReadStream(file)})) {
    const f=JSON.parse(line),{id,geometry:g,properties:p,tippecanoe:{layer}}=f
    if(layer==='roads') road(f)
    if(g.type!=='Point') continue
    if(layer==='places') add(p.name,'Area',g.coordinates,cfg.flight.place)
    if(layer==='rail' && ['station','halt','tram_stop'].includes(p.railway)) {
      stations[id]=p
      if(!duplicates.includes(id)) add(p.name,p.metro?'Metro station':'Rail station',g.coordinates)
    }
    if(layer==='pois' && p.amenity && p.amenity!=='fixme') add(p.name,p.amenity.replaceAll('_',' '),g.coordinates)
  }
}
for(const file of ['areas','sites']) {
  for(const {properties:p,geometry:g} of JSON.parse(readFileSync('data/'+file+'.geojson')).features)
    add(p.name,p.symbol==='tech'?'Tech park':p.symbol?'Landmark':p.lake?'Lake':'Park',g.coordinates,p.symbol?cfg.flight.site:cfg.flight.park)
}
const saved=[['HITEC City','Area'],['Durgam Cheruvu','Lake'],['Hussain Sagar','Lake'],['Charminar','Landmark']]
const bookmarks=saved.map(([name,kind],i)=>{
  const item=places.find(p=>p.name===name && p.kind===kind)
  if(!item) throw Error('Missing OSM bookmark '+name)
  return {...item,zoom:cfg.bookmarkZoom[i]}
})
const unique=new Map(places.map(p=>[[p.name,p.kind,...p.center].join('|'),p]))
writeFileSync('data/search.bin',gzipSync(JSON.stringify([...unique.values()])))
// A small directory maps each way to its connected component and byte range.
// Individual gzip members are independently addressable, even on static hosts.
const groups=new Map(),links={}
for(const entry of records) {
  const id=root(entry[0])
  if(id!==entry[0]) links[entry[0]]=id
  if(!groups.has(id)) groups.set(id,[])
  groups.get(id).push(entry)
}
const pages=[],chunks=[],ids=[...groups.keys()].sort((a,b)=>a-b)
let offset=0
for(let i=0;i<ids.length;i+=cfg.roadPage) {
  const entries=ids.slice(i,i+cfg.roadPage).map(id=>[id,groups.get(id)])
  const data=gzipSync(JSON.stringify(Object.fromEntries(entries)))
  chunks.push(data)
  pages.push([ids[i],offset,data.length])
  offset+=data.length
}
writeFileSync('data/street-pages.bin',Buffer.concat(chunks))
writeFileSync('data/interaction.bin',gzipSync(JSON.stringify({links,pages,decks,stations})))
writeFileSync('data/bookmarks.json',JSON.stringify(bookmarks,null,2)+'\n')
console.log(unique.size,'search entries,',records.length,'OSM ways in',groups.size,'road groups and',pages.length,'pages')
