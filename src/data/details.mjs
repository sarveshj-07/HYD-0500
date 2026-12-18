import {createReadStream,writeFileSync} from 'node:fs'
import {createInterface} from 'node:readline'
import {bbox,detail,visual} from '../config.mjs'
import {project} from '../utils/space.mjs'
import {sql} from '../utils/io.mjs'

// Only named OSM polygons qualify. Exclude look-alike bus stops, road names
// and construction sites. Using point-on-surface keeps the pin inside the site.
const rows=sql(`
 WITH raw AS (
   SELECT properties->>'name' AS name, (properties->>'@id')::BIGINT AS id,
     properties->>'@type' AS kind, properties->>'building' AS building,
     properties->>'landuse' AS landuse, ST_GeomFromGeoJSON(geometry) AS g
   FROM read_json('work/osm.geojsonl',format='newline_delimited',
     columns={properties:'JSON',geometry:'JSON'})
   WHERE (geometry->>'type') IN ('MultiPolygon','Polygon') AND (properties->>'name') IS NOT NULL
 ), sites AS (
   SELECT *, CASE
     WHEN name IN ('Charminar','Golconda Fort','Birla Mandir','Mecca Masjid','Shilparamam',
        'Rajiv Gandhi International Cricket Stadium','Hyderabad International Convention Centre',
        'Ramoji Film City','Nehru Zoological Park','Inorbit Mall Cyberabad','Osmania University')
       THEN 'landmark'
     WHEN (landuse='commercial' OR building IS NOT NULL)
       AND (regexp_matches(name,'\\b(tech|technology|IT) park\\b','i') OR name='Cyber Gateway') THEN 'tech'
     END AS symbol
   FROM raw WHERE coalesce(landuse,'')!='construction'
 ), positions AS (
   SELECT *, ST_PointOnSurface(g) AS pt FROM sites WHERE symbol IS NOT NULL
   QUALIFY row_number() OVER(PARTITION BY name ORDER BY ST_Area(g) DESC, id)=1
 )
 SELECT name,id,kind,symbol,round(ST_X(pt),7) AS x,round(ST_Y(pt),7) AS y
 FROM positions WHERE ST_Within(pt,ST_MakeEnvelope(${bbox})) ORDER BY name;
`,{json:true})
const features=rows.map(({id,name,kind,symbol,x,y})=>({
  type:'Feature',id:4*id+(kind==='way'?1:2),properties:{name,symbol},geometry:{type:'Point',coordinates:[x,y]}
}))
if(!features.some(f=>f.properties.symbol==='tech')) throw Error('No tech park anchors')
writeFileSync('data/sites.geojson',JSON.stringify({type:'FeatureCollection',features})+'\n')

// Most metro stops have no surveyed platform outline. Construct a schematic
// platform marker along the closest mapped viaduct, never on a bus or rail stop.
const tracks=[],stops=[]
for(const file of ['work/city.geojsonl','work/points.geojsonl']) {
  for await(const line of createInterface({input:createReadStream(file)})) {
    if(!line.includes('"layer":"rail"')) continue
    const {geometry:g,properties:p,id}=JSON.parse(line)
    if(g.type==='LineString' && visual.metro.includes(p.railway) && p.offset_m>0) {
      const points=g.coordinates.map(project)
      for(let i=1;i<points.length;i++) tracks.push([points[i-1],points[i],p.offset_m])
    } else if(g.type==='Point' && p.metro && p.railway==='station' && !/u\/c/i.test(p.name??'')) {
      stops.push([id,...project(g.coordinates),p.name?.toLowerCase().replace(/ metro$/,'')])
    }
  }
}
// The same station may be tagged as both a point and a polygon. Prefer
// the latter, and keep separately named lines at interchange stations.
const platforms=[],chosen=[],duplicates=[]
stops.sort(([a],[b])=>(b%4)-(a%4)||a-b)
for(const [id,x,y,name] of stops) {
  if(name && chosen.some(s=>name===s.name && Math.hypot(x-s.x,y-s.y)<detail.platform.duplicateRadius)) {
    duplicates.push(id)
    continue
  }
  chosen.push({name,x,y})
  let best=detail.platform.alignmentRadius,match
  for(const [[ax,ay],[bx,by],height] of tracks) {
    const dx=bx-ax,dy=by-ay,len=Math.hypot(dx,dy)
    if(!len) continue
    const t=Math.max(0,Math.min(1,((x-ax)*dx+(y-ay)*dy)/(len*len)))
    const px=ax+t*dx,py=ay+t*dy,d=Math.hypot(x-px,y-py)
    if(d<best) {
      best=d
      match={id,x:px,y:py,ux:dx/len,uy:dy/len,height}
    }
  }
  if(match) platforms.push(match)
}
if(!platforms.length) throw Error('No metro station alignments')
writeFileSync('data/platforms.json',JSON.stringify({platforms,duplicates})+'\n')
console.log(features.length,'site anchors and',platforms.length,'schematic platforms from',stops.length,'station records')
