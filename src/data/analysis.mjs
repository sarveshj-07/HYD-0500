import {createReadStream,readFileSync,writeFileSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {gzipSync} from 'node:zlib'
import {tools,analysis,bbox} from '../config.mjs'
import {run} from '../utils/io.mjs'
import {RoadGraph,clip} from './graph.mjs'

const pbf='work/hyderabad.osm.pbf'
const lines=file=>createInterface({input:createReadStream('work/'+file+'.geojsonl')})
const pack=(file,bytes)=>writeFileSync('data/'+file+'.bin',gzipSync(bytes))

// Read foot access and foot-specific directions from the original cut. These
// decisions cannot be recovered from simplified tiles or the driving graph.
const walk=new RoadGraph(true)
writeFileSync('work/foot.json',JSON.stringify({
  attributes:{id:true,way_nodes:true},linear_tags:['highway'],area_tags:false,
  include_tags:['highway','foot','access','area','oneway:foot']
}))
run(tools.osmium,['export',pbf,'--config','work/foot.json','-f','geojsonseq','-x','print_record_separator=false',
  '--overwrite','-o','work/foot.geojsonl'])
for await(const line of lines('foot')) {
  if(!line.includes('"highway"')) continue
  const {properties:t,geometry:g}=JSON.parse(line)
  if(g.type==='LineString') walk.addWay(t['@id'],t,g.coordinates,t['@way_nodes'])
}
walk.save('work/walk.bin')
const bytes=readFileSync('work/walk.bin')
pack('walk',bytes)
console.log('Walking nodes',bytes.readUInt32LE(8),'segments',bytes.readUInt32LE(12))

// Keep the order and direction of members of each public transport relation.
// Stop positions differ between directions. Each sequence has its own onboard
// nodes, so transferring requires alighting and paying a new boarding penalty.
const routes=run(tools.osmium,['tags-filter',pbf,'r/route=subway','-R','-f','opl'],{capture:true})
  .trim().split('\n').filter(s=>s.includes('network=Hyderabad%20%Metro')).map(row=>{
    const stops=[...row.matchAll(/n(\d+)@stop(?:_entry_only|_exit_only)?(?=,|$)/g)].map(m=>'n'+m[1])
    if(stops.length<2) throw Error('Missing ordered stop members')
    return {relation:+row.match(/^r(\d+)/)[1],stops}
  })
if(!routes.length) throw Error('No Hyderabad Metro relations')
const positions=new Map()
const ids=[...new Set(routes.flatMap(r=>r.stops))]
const nodes=run(tools.osmium,['getid',pbf,...ids,'-f','opl'],{capture:true})
for(const row of nodes.trim().split('\n')) {
  const [,id,x,y]=row.match(/^(n\d+).* x([\d.]+) y([\d.]+)/)
  positions.set(id,[+x,+y])
}
for(const r of routes) r.stops=r.stops.map(id=>{
  if(!positions.has(id)) throw Error('Missing metro stop '+id)
  return positions.get(id)
})
writeFileSync('data/metro.json',JSON.stringify(routes)+'\n')
console.log('Metro directional routes',routes.map(r=>[r.relation,r.stops.length]))

const {duplicates}=JSON.parse(readFileSync('data/platforms.json'))
const points=[],roads=[]
for(const file of ['city','points']) for await(const line of lines(file)) {
  const {geometry:g,properties:p,id,tippecanoe:{layer}}=JSON.parse(line)
  if(layer==='roads' && (p.lanes>0 || (p.bridge && p.bridge!=='no'))) {
    // A complete way can leave and re-enter the box. Retain separate parts
    // for display but a single count and a single set of tags for the query.
    const parts=[]
    let part
    for(let i=1;i<g.coordinates.length;i++) {
      const pair=clip(g.coordinates[i-1],g.coordinates[i])
      if(!pair) {part=undefined;continue}
      if(!part || pair[0]!==g.coordinates[i-1]) parts.push(part=[pair[0]])
      part.push(pair[1])
    }
    if(parts.length) roads.push([p.lanes??0,Number(Boolean(p.bridge && p.bridge!=='no')),parts])
  }
  if(g.type!=='Point') continue
  const [x,y]=g.coordinates
  if(x<bbox[0] || x>bbox[2] || y<bbox[1] || y>bbox[3]) continue
  const kind=layer==='rail' && p.metro && p.railway==='station' && !duplicates.includes(id) && !/u\/c/i.test(p.name??'')
    ?'metro':layer==='pois'?p.amenity:null
  if(Object.hasOwn(analysis.query.categories,kind)) points.push([kind,x,y])
}
pack('query',JSON.stringify({roads,points}))
console.log('Indexed point features',points.length,'tagged roads',roads.length)
