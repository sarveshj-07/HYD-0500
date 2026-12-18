import { mkdirSync, readFileSync } from 'node:fs'
import { bbox, budget, credit, sources, tools, zoom } from '../config.mjs'
import { checksum, run } from '../utils/io.mjs'
import { processOsm } from './osm.mjs'
import { makeBuildings } from './buildings.mjs'
import { publish } from './release.mjs'
import { india, overture } from './sources.mjs'

const output = 'work/generated'

function tile(name, inputs) {
  const buildings = name === 'buildings'
  console.log('Tiling',name)
  const args = [
    '--force','--output='+output+'/'+name+'.pmtiles',
    '--name=HYD-0500 '+name,'--attribution='+credit[name],
    '--minimum-zoom='+(buildings ? zoom.building : zoom.min),'--maximum-zoom='+zoom.max,
    '--maximum-tile-bytes='+budget.tileBytes,'--clip-bounding-box='+bbox.join(','),
    '--buffer='+budget.buffer,'--simplification='+budget.simplification,
    '--low-detail='+budget.detail,'--full-detail='+budget.detail,
    '--simplify-only-low-zooms','--drop-rate=1','--read-parallel',
    '--temporary-directory=work','--no-progress-indicator',
    ...(buildings ? ['--layer=buildings','--drop-smallest-as-needed',
      '--no-tiny-polygon-reduction-at-maximum-zoom'] : ['--drop-densest-as-needed']),
    ...inputs
  ]
  run(tools.tippecanoe,args,{env:{TIPPECANOE_MAX_THREADS:String(budget.threads)}})
}

mkdirSync(output,{recursive:true})
const inputs = JSON.parse(readFileSync('work/inputs.json','utf8'))
if (inputs.indiaSHA256 !== sources.indiaSHA256 || inputs.indiaSHA256 !== await checksum(india) || inputs.release !== sources.release ||
    inputs.overtureSHA256 !== await checksum(overture) || String(inputs.bbox)!==String(bbox))
  throw Error('Input changed. Run npm run data:fetch again.')
await processOsm(output)
tile('city',['work/city.geojsonl','work/points.geojsonl'])
const heights=makeBuildings()
tile('buildings',['work/buildings.geojsonl'])
await publish(output,heights,{indiaSHA256: inputs.indiaSHA256, partitions:sources.partsSHA256})
