// All coordinates are WGS84 longitude, latitude. Speeds and vertical offsets are model inputs.
export const bbox = [78.20, 17.20, 78.70, 17.60]
export const sources = {
  india: 'https://download.geofabrik.de/asia/india/india-261201.osm.pbf',
  indiaSHA256: 'e9b2f0a39d1bf6931b0d15fe3f17e81af79a3dcb1e5d9b8b0577ade553ef02bb',
  release: '2026-12-16.0',
  indexSHA256: 'cf63b7771e2f65a46aa751c4b5f9c7e2fbebde568d18a3fb85e891e816c06549',
  partsSHA256: {
    '00298': 'd43c1f1d4aaa612006f7c27471dc3615da67f3f6da5647e4642d6ef01f434297'
  }
}
export const tools = {
  osmium: process.env.OSMIUM || 'osmium',
  duckdb: process.env.DUCKDB || 'duckdb',
  tippecanoe: process.env.TIPPECANOE || 'tippecanoe'
}
export const budget = {
  threads: 4, duckdbMemory: '4GB', tileBytes: 500_000,
  simplification: 1.4, detail: 12, buffer: 5,
  downloadAttempts: 4, timeoutMs: 30 * 60_000
}
export const zoom = {
  min: 9, max: 16, building: 13, rail: 10, station: 11,
  poi: 14, park: 12, landuse: 11, water: 9, stream: 13,
  road: {
    motorway: 9, trunk: 9, primary: 10, secondary: 11, tertiary: 12,
    unclassified: 13, residential: 13, living_street: 14, service: 15,
    pedestrian: 15, cycleway: 15, track: 15, footway: 16, steps: 16, path: 16
  },
  linkMin: 12,
  place: {city: 9, town: 10, suburb: 11, village: 12, quarter: 13,
    neighbourhood: 13, hamlet: 14, locality: 14, isolated_dwelling: 15}
}
export const archives = {
  city: ['roads', 'rail', 'water', 'landuse', 'pois', 'places'],
  buildings: ['buildings']
}
export const osmTags = ['highway', 'lanes', 'name', 'bridge', 'layer', 'railway',
  'building', 'height', 'building:levels', 'amenity', 'leisure', 'natural', 'landuse',
  'waterway', 'public_transport']
// Only consumed during classification and graph construction.
export const inputOnly = ['place', 'oneway', 'junction', 'access', 'motor_vehicle',
  'motorcar', 'vehicle', 'area', 'tunnel', 'station', 'ele']
export const transit = ['rail','light_rail','subway','tram','narrow_gauge','monorail']
export const waters = ['water','bay','strait']
export const parks = ['park','garden','nature_reserve','recreation_ground','playground','pitch','golf_course','common']
export const building = {
  floorMetres: 3.2,
  defaultMetres: {apartments: 16, commercial: 12, office: 16, industrial: 8,
    warehouse: 8, retail: 6, school: 9.6, hospital: 16, house: 6.4, residential: 6.4,
    garage: 3.2, shed: 3.2, roof: 3.2, other: 6.4},
  minOverlap: 0.6
}
export const levelMetres = 5.5
export const graph = {
  precision: 1e7, earthRadius: 6_371_008.8,
  // Index in this declaration is the byte stored on each edge.
  speedKmh: {motorway: 85, motorway_link: 40, trunk: 65, trunk_link: 35,
    primary: 45, primary_link: 30, secondary: 35, secondary_link: 25,
    tertiary: 30, tertiary_link: 20, unclassified: 25, residential: 20,
    living_street: 10, service: 12}
}

// Keep checked-in snapshot parts below common Git host per-file limits.
export const partBytes = 48 * 1024 * 1024
export const credit = {
  city: '© OpenStreetMap contributors (ODbL 1.0)',
  buildings: '© OpenStreetMap contributors · Overture Maps Foundation · Google Open Buildings (CC BY 4.0) · Microsoft Global ML Building Footprints · ODbL 1.0'
}
