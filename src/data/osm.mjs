import { createReadStream, closeSync, openSync, writeFileSync } from 'node:fs'
import { createInterface } from 'node:readline'
import { bbox, inputOnly, levelMetres, osmTags, parks, tools, transit, waters, zoom } from '../config.mjs'
import { run, sql } from '../utils/io.mjs'
import { RoadGraph } from './graph.mjs'
import { india } from './sources.mjs'

const clip = 'work/hyderabad.osm.pbf'
const features = 'work/osm.geojsonl'
const city = 'work/city.geojsonl'
const polygons = 'work/areas.jsonl'
const footprints = 'work/osm-buildings.jsonl'

export function metresTag(text) {
  if (!text) return
  const value = String(text).trim().toLowerCase().replace(',', '.')
  const metric = value.match(/^([+-]?\d+(?:\.\d+)?)\s*(?:m|meters?|metres?)?$/)
  if (metric) return Number(metric[1])
  const imperial = value.match(/^(\d+(?:\.\d+)?)\s*(?:ft|feet|')\s*(?:(\d+(?:\.\d+)?)\s*(?:in|"))?$/)
  if (imperial) return Number(((+imperial[1] + (Number(imperial[2]) || 0)/12)*0.3048).toFixed(3))
}
export function roadMinZoom(highway) {
  const base = highway?.replace(/_link$/, '')
  if (!Object.hasOwn(zoom.road, base)) return
  return base === highway ? zoom.road[base] : Math.max(zoom.linkMin,zoom.road[base])
}
export function grade(tags) {
  const layer = /^-?\d+$/.test(tags.layer) ? Number(tags.layer) : undefined
  const bridge = tags.bridge && tags.bridge !== 'no'
  const tunnel = tags.tunnel && tags.tunnel !== 'no'
  // Relative rendering offset in metres, separate from any surveyed elevation above sea level.
  const level = layer ?? (bridge ? 1 : tunnel ? -1 : 0)
  return {layer, offset_m: level*levelMetres, elevation_m: metresTag(tags.ele)}
}
function attributes(tags) {
  const out = {}
  for (const key of osmTags) if (tags[key]) out[key] = tags[key]
  for (const key of ['lanes','layer','building:levels']) {
    if (/^-?\d+(\.\d+)?$/.test(out[key])) out[key] = Number(out[key])
    else delete out[key]
  }
  out.height = metresTag(out.height)
  return out
}

function extract() {
  console.log('Extracting OSM ways and multipolygons')
  run(tools.osmium, ['extract','--bbox',bbox.join(','),'--strategy','smart','-S','types=multipolygon',
    '--set-bounds','--overwrite','-o',clip,india])
  writeFileSync('work/export.json', JSON.stringify({
    attributes: {type: true, id: true, way_nodes: true},
    include_tags: [...osmTags, ...inputOnly],
    linear_tags: ['highway','railway','waterway'],
    area_tags: ['building','leisure','natural','landuse','amenity','public_transport',
      'waterway=riverbank','railway=station']
  }))
  run(tools.osmium, ['export','--config','work/export.json','-f','geojsonseq',
    '-x','print_record_separator=false','--overwrite','-o',features,clip])
}

// Stream newline-delimited features. The graph, unlike the tile geometry, uses unsimplified ways.
export async function processOsm(output) {
  extract()
  const graph = new RoadGraph()
  const counts = {}
  const streets = openSync(city,'w'), areas = openSync(polygons,'w'), buildings = openSync(footprints,'w')
  const lines = createInterface({input: createReadStream(features), crlfDelay: Infinity})
  try {
    for await (const line of lines) {
      const {geometry, properties:t} = JSON.parse(line)
      const id = t['@id'], type = t['@type']
      const isPoint = geometry.type === 'Point'
      const isLine = geometry.type === 'LineString'
      const isArea = geometry.type.endsWith('Polygon')
      if (!isArea && !isLine && !isPoint) continue
      const props = attributes(t)
      const emit = (layer, minzoom, extra = {}, asPoint = false) => {
        // Roads use the original way ID for joining graph edges. Separate ID spaces
        // for node/way/relation avoid collisions in mixed-geometry layers.
        const fid = layer === 'roads' ? id : 4*id + ['node','way','relation'].indexOf(type)
        const feature = {type:'Feature', id:fid, properties:{...props,...extra},
          tippecanoe:{layer,minzoom}, geometry}
        writeFileSync(asPoint ? areas : streets, JSON.stringify(feature)+'\n')
        counts[layer] = (counts[layer] || 0)+1
      }
      if (isLine) {
        const minzoom = roadMinZoom(t.highway)
        if (minzoom && t.area !== 'yes') {
          emit('roads', minzoom, grade(t))
          graph.addWay(id,t,geometry.coordinates,t['@way_nodes'])
        }
        if (transit.includes(t.railway)) emit('rail',zoom.rail,grade(t))
        if (['river','stream','canal','drain','ditch'].includes(t.waterway))
          emit('water', t.waterway === 'river' ? zoom.water : zoom.stream)
        continue
      }
      if (isArea) {
        if (t.building && t.building !== 'no') {
          writeFileSync(buildings, JSON.stringify({osm_id:type[0]+id, name:t.name,
            kind:t.building, height:props.height, levels:props['building:levels'], geometry})+'\n')
        }
        if (waters.includes(t.natural) || t.waterway === 'riverbank' ||
            ['reservoir','basin'].includes(t.landuse)) emit('water',zoom.water)
        else if (parks.includes(t.leisure) || ['wood','grassland','scrub','wetland'].includes(t.natural))
          emit('landuse',zoom.park,{park:true})
        else if (t.landuse) emit('landuse',zoom.landuse,
          {park:['forest','grass','meadow','recreation_ground','village_green'].includes(t.landuse)})
      }
      const station = ['station','halt','tram_stop','subway_entrance'].includes(t.railway) ||
        t.public_transport === 'station'
      if (station) {
        emit('rail',zoom.station,{...grade(t), metro:t.station === 'subway' ||
          t.railway === 'subway_entrance' || /\bmetro\b/i.test(t.name ?? '')},isArea)
      }
      if (t.amenity || t.public_transport || t.highway === 'bus_stop' || station)
        emit('pois',station ? zoom.station : zoom.poi,{},isArea)
      if (isPoint && t.name && Object.hasOwn(zoom.place,t.place))
        emit('places',zoom.place[t.place],{rank:zoom.place[t.place]-zoom.min})
    }
  } finally {
    for (const file of [streets,areas,buildings]) closeSync(file)
  }
  graph.save(output+'/roads.bin')
  console.log('OSM features before final clipping',counts)
  // A point on the surface stays inside a concave polygon and outside its holes.
  sql(`
    COPY (
      SELECT 'Feature' AS type, id, properties, tippecanoe,
        ST_AsGeoJSON(ST_PointOnSurface(ST_GeomFromGeoJSON(geometry))) AS geometry
      FROM read_json('${polygons}',format='newline_delimited',
        columns={id:'BIGINT',properties:'JSON',tippecanoe:'JSON',geometry:'JSON'})
    ) TO 'work/points.geojsonl' (FORMAT JSON);
  `)
}
