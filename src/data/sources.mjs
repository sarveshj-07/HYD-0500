import { basename } from 'node:path'
import { createWriteStream, mkdirSync, renameSync, unlinkSync, writeFileSync } from 'node:fs'
import { pipeline } from 'node:stream/promises'
import { setTimeout as sleep } from 'node:timers/promises'
import { bbox, budget, sources } from '../config.mjs'
import { checksum, literal, size, sql } from '../utils/io.mjs'

export const india = 'work/raw/' + basename(sources.india)
const folder = 'work/raw/' + sources.release
const index = folder + '/collections.parquet'
export const overture = 'work/hyderabad.parquet'
const [w,s,e,n] = bbox
const overlaps = `bbox.xmin <= ${e} AND bbox.xmax >= ${w}
                  AND bbox.ymin <= ${n} AND bbox.ymax >= ${s}`
const indexUrl = `https://stac.overturemaps.org/${sources.release}/collections.parquet`

// A cached file must still match its pin. Leave a bad user-supplied cache intact for inspection.
async function download(url, path, expected) {
  if (!expected) throw Error('Unpinned source: ' + url)
  if (size(path)) {
    if (await checksum(path) !== expected) throw Error('Checksum failed for ' + path)
    return
  }
  if (process.env.HYD_OFFLINE === '1') throw Error(`Offline: supply ${url} at ${path}`)
  const temp = path + '.part'
  console.log('Downloading', url)
  for (let attempt = 1; attempt <= budget.downloadAttempts; attempt++) {
    try {
      const start = size(temp)
      const response = await fetch(url, {
        headers: start ? {Range: `bytes=${start}-`} : {},
        signal: AbortSignal.timeout(budget.timeoutMs)
      })
      const append = response.status === 206 && response.headers.get('content-range')?.startsWith(`bytes ${start}-`)
      if (!append && response.status !== 200) {
        await response.body?.cancel()
        if (response.status === 416 && start) unlinkSync(temp)
        throw Error(`HTTP ${response.status} for ${url}`)
      }
      await pipeline(response.body, createWriteStream(temp, {flags: append ? 'a' : 'w'}))
      if (await checksum(temp) !== expected) {
        unlinkSync(temp)
        throw Error('Checksum failed for ' + url)
      }
      renameSync(temp, path)
      return
    } catch (err) {
      if (attempt === budget.downloadAttempts) throw err
      console.warn(err.message, 'Retrying', url)
      await sleep(1000 * 2 ** attempt)
    }
  }
}

export async function getOverture() {
  mkdirSync(folder, {recursive: true})
  await download(indexUrl, index, sources.indexSHA256)
  const parts = sql(`
    SELECT id, assets.aws.href AS url FROM read_parquet(${literal(index)})
    WHERE collection = 'building' AND ${overlaps} ORDER BY id;`, {json: true, spatial: false})
  if (!parts.length) throw Error('No building partitions intersect the bbox')
  const files = []
  for (const {id, url} of parts) {
    if (!/^\d+$/.test(id) || new URL(url).hostname !== 'overturemaps-us-west-2.s3.us-west-2.amazonaws.com')
      throw Error('Unexpected Overture index entry')
    const file = folder + '/' + id + '.parquet'
    await download(url, file, sources.partsSHA256[id])
    files.push(literal(file))
  }
  // Filter the STAC files, then Parquet row groups, then the actual polygon geometry.
  // Most footprints lie fully inside, so avoid millions of unnecessary GEOS intersections.
  console.log('Clipping Overture buildings')
  sql(`
    COPY (
      WITH candidates AS (
        SELECT id, names."primary" AS name, height, num_floors,
          coalesce("class",subtype) AS kind,
          split_part(list_filter(sources, x -> x.dataset='OpenStreetMap')[1].record_id,'@',1) AS osm_id,
          CASE WHEN ST_IsValid(geometry) THEN geometry ELSE ST_MakeValid(geometry) END AS geom,
          bbox.xmin >= ${w} AND bbox.xmax <= ${e} AND bbox.ymin >= ${s} AND bbox.ymax <= ${n} AS inside
        FROM read_parquet([${files}]) WHERE ${overlaps}
      ), clipped AS (
        SELECT * EXCLUDE (geom,inside), ST_CollectionExtract(
          CASE WHEN inside THEN geom ELSE ST_Intersection(geom, ST_MakeEnvelope(${bbox})) END,3) AS geom
        FROM candidates
      )
      SELECT * FROM clipped WHERE ST_Area(geom)>0
    ) TO '${overture}.part' (FORMAT PARQUET, COMPRESSION ZSTD);
  `)
  renameSync(overture + '.part', overture)
}
export async function getIndia() {
  mkdirSync('work/raw', {recursive: true})
  await download(sources.india, india, sources.indiaSHA256)
}
if (import.meta.main) {
  await Promise.all([getIndia(), getOverture()])
  writeFileSync("work/inputs.json",JSON.stringify({bbox,release:sources.release,
    indiaSHA256:sources.indiaSHA256,overtureSHA256:await checksum(overture)}))
  console.log('Pinned India PBF and clipped Overture data are ready.')
}
