import { bbox, building } from '../config.mjs'
import { literal, sql } from '../utils/io.mjs'
import { overture } from './sources.mjs'

const defaults = Object.entries(building.defaultMetres)
  .map(([kind,m]) => `WHEN ${literal(kind)} THEN ${m}`).join('\n')

// Source values outrank estimates. Keep the provenance even when the numbers coincide.
export const heightSQL = `
  CASE WHEN om_height > 0 THEN om_height
       WHEN osm_height > 0 THEN osm_height
       WHEN levels > 0 THEN levels * ${building.floorMetres}
       ELSE CASE kind ${defaults} ELSE ${building.defaultMetres.other} END
       END AS height,
  CASE WHEN om_height > 0 THEN 'overture'
       WHEN osm_height > 0 THEN 'osm'
       WHEN levels > 0 THEN 'levels'
       ELSE 'default' END AS height_source
`

export function makeBuildings() {
  console.log('Matching OSM and Overture building records')
  const [stats] = sql(`
    CREATE VIEW om AS SELECT * FROM read_parquet('${overture}');
    CREATE TEMP TABLE osm AS
      WITH data AS (
        SELECT * EXCLUDE(geometry), ST_GeomFromGeoJSON(geometry) AS shape
        FROM read_json('work/osm-buildings.jsonl', format='newline_delimited',
          columns={osm_id:'VARCHAR',name:'VARCHAR',kind:'VARCHAR',height:'DOUBLE',
            levels:'DOUBLE',geometry:'JSON'})
      ), valid AS (
        SELECT * EXCLUDE(shape), IF(ST_IsValid(shape),shape,ST_MakeValid(shape)) AS g
        FROM data
      ), clipped AS (
        SELECT * EXCLUDE(g), ST_CollectionExtract(
          IF(ST_Within(g,ST_MakeEnvelope(${bbox})),g,
             ST_Intersection(g,ST_MakeEnvelope(${bbox}))),3) AS geom
        FROM valid
      )
      SELECT * FROM clipped WHERE ST_Area(geom)>0;

    -- Overture includes OSM. Join by way/relation before trying a spatial comparison.
    -- Only unmatched OSM footprints enter the spatial index. This avoids a city-wide
    -- many-to-many geometric join between near-identical sources.
    CREATE TEMP TABLE extras AS SELECT osm.* FROM osm ANTI JOIN om USING(osm_id);
    CREATE TEMP TABLE matches AS
      WITH pairs AS (
        SELECT om.id, extras.osm_id,
          ST_Area(ST_Intersection(om.geom,extras.geom)) /
             greatest(ST_Area(om.geom),ST_Area(extras.geom)) AS score
        FROM om JOIN extras ON ST_Intersects(om.geom,extras.geom)
      )
      SELECT * FROM pairs WHERE score >= ${building.minOverlap};

    CREATE TEMP TABLE blend AS
    WITH best AS (
      SELECT id, osm_id FROM matches
      QUALIFY row_number() OVER (PARTITION BY id ORDER BY score DESC, osm_id) = 1
    ), combined AS (
      SELECT om.id AS key, om.geom, coalesce(om.name,osm.name,fallback.name) AS name,
        coalesce(nullif(osm.kind,'yes'),om.kind,nullif(fallback.kind,'yes'),'yes') AS kind,
        om.height AS om_height, coalesce(osm.height,fallback.height) AS osm_height,
        coalesce(IF(osm.levels>0,osm.levels,NULL),IF(fallback.levels>0,fallback.levels,NULL),om.num_floors) AS levels
      FROM om LEFT JOIN best ON om.id=best.id
        LEFT JOIN osm ON om.osm_id=osm.osm_id
        LEFT JOIN extras AS fallback ON best.osm_id=fallback.osm_id
      UNION ALL
      SELECT osm_id,geom,name,kind,NULL,height,levels FROM extras ANTI JOIN matches USING(osm_id)
    )
    SELECT hash(key) % 4503599627370496 AS fid, geom, name, kind, levels, ${heightSQL}
    FROM combined;

    COPY (
      SELECT 'Feature' AS type, fid AS id,
        json_merge_patch('{}',json_object('name',name,'building',kind,
          'building:levels',levels,'height',height,'height_source',height_source)) AS properties,
        ST_AsGeoJSON(geom) AS geometry
      FROM blend ORDER BY fid
    ) TO 'work/buildings.geojsonl' (FORMAT JSON);

    SELECT count(*) AS total, count(distinct fid) AS unique_ids,
      count(*) FILTER (height_source='overture') AS overture,
      count(*) FILTER (height_source='osm') AS osm,
      count(*) FILTER (height_source='levels') AS levels,
      count(*) FILTER (height_source='default') AS estimated_default,
      (SELECT count(*) FROM extras) AS unmatched_by_id,
      (SELECT count(distinct osm_id) FROM matches) AS matched_by_geometry
    FROM blend;
  `, {json:true})
  if (!stats.total || stats.total !== stats.unique_ids) throw Error('Invalid building count or ID collision')
  console.log('Buildings',stats)
  return stats
}
