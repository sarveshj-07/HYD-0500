import {writeFileSync} from 'node:fs'
import {bbox,style} from '../config.mjs'
import {sql} from '../utils/io.mjs'

// An MVT polygon is cut at every tile edge. Make one interior label point per large
// lake or park from the original OSM geometry instead of labeling every fragment.
// The spheroid function takes latitude first, unlike the source GeoJSON.
const rows=sql(`
  WITH areas AS (
    SELECT id, properties->>'name' AS name, (tippecanoe->>'layer')='water' AS lake,
      ST_GeomFromGeoJSON(geometry) AS geom
    FROM read_json('work/city.geojsonl',format='newline_delimited',
      columns={id:'BIGINT',properties:'JSON',tippecanoe:'JSON',geometry:'JSON'})
    WHERE ((tippecanoe->>'layer')='water' OR ((properties->>'park')='true'
      AND (properties->>'leisure') IN ('park','nature_reserve','garden')))
      AND (properties->>'name') IS NOT NULL
  ), shapes AS (
    SELECT id, name, lake, ST_PointOnSurface(geom) AS pt,
      ST_Area_Spheroid(ST_FlipCoordinates(geom)) AS area FROM areas
    WHERE ST_GeometryType(geom) IN ('POLYGON','MULTIPOLYGON')
  )
  SELECT id,name,lake,round(ST_X(pt),7) AS x,round(ST_Y(pt),7) AS y
  FROM shapes WHERE area>=IF(lake,${style.labels.waterArea},${style.labels.parkArea})
    AND ST_Within(pt,ST_MakeEnvelope(${bbox}))
  ORDER BY id;
`,{json:true})
if (!rows.length) throw Error('No area label anchors in this extract')
const features=rows.map(({id,name,lake,x,y})=>({
  type:'Feature',id,properties:{name,lake},geometry:{type:'Point',coordinates:[x,y]}
}))
writeFileSync('data/areas.geojson',JSON.stringify({type:'FeatureCollection',features})+'\n')
