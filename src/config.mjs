// All coordinates are WGS84 longitude, latitude. Speeds and vertical offsets are model inputs.
/** @type {[number,number,number,number]} */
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
const env = typeof process === "undefined" ? {} : process.env
export const tools = {
  osmium: env.OSMIUM || 'osmium',
  duckdb: env.DUCKDB || 'duckdb',
  tippecanoe: env.TIPPECANOE || 'tippecanoe'
}
export const budget = {
  threads: 4, duckdbMemory: '4GB', tileBytes: 500_000, directoryEntries: 1024,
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

// Browser settings share the data pipeline's bounding box, archive zoom limits and road classes.
// CSS receives the palette before the first paint. Layer paint and GLSL use the same values.
export const palette = {
  reachNear:'#ff9cd9',reachMid:'#ed63c1',reachFar:'#be69ce',shadow:'#010712',
  blockLow:'#1c394e', blockMid:'#3a6984', blockHigh:'#6599ac', window:'#9adbea', poi:'#a1c6dc',
  ground:'#07131e', bar:'#060e18', surface:'#091622', edge:'#293d4b',
  text:'#f3f8fc', quiet:'#a1b5c5', cyan:'#41e3fa', selected:'#ff58c3',
  arterial:'#6cf4ff', primary:'#28d3f7', secondary:'#139fc7',
  collector:'#13688a', local:'#154361', path:'#102e41',
  rail:'#ffae42', railLight:'#ffd088', park:'#074139', parkEdge:'#147461', parkText:'#8be4cb',
  water:'#092e63', haze:'#153348', shore:'#1860ac', grid:'#285573', waterText:'#98c9ff'
}
export const performanceBudget = {
  gzip:250000, mobileFps:30, desktopFps:60, mapMs:2000, taskMs:50,
  revealFraction:0.6, warmRadius:0.35, warmTiles:9, tileWorkers:2, pixelRatio:2, tileCache:96, loadTimeout:30000
}
export const camera = {
  longitude:78.4652, compactLongitude:78.474, compactWidth:760, latitude:17.417, zoom:13.03, pitch:25, bearing:0,
  maxPitch:68, maxZoom:20, duration:300, zoomStep:1, northSnap:5
}

export const style = /** @type {const} */ ({
  zooms:[10,13,16,19],
  roads:[
    {name:'arterial', kinds:['motorway','trunk'], width:[1.1,2.55,6.3,19], opacity:1},
    {name:'primary', kinds:['primary','motorway_link','trunk_link'], width:[0.85,2,5.5,16], opacity:0.98},
    {name:'secondary', kinds:['secondary','primary_link'], width:[0.65,1.55,4.5,14], opacity:0.95},
    {name:'collector', kinds:['tertiary','secondary_link','tertiary_link'], width:[0.5,1.2,3.4,12], opacity:0.95},
    {name:'local', kinds:['residential','unclassified','living_street','service'], width:[0.3,0.86,2.4,9], opacity:1},
    {name:'path', kinds:[], width:[0.2,0.6,1.25,4], opacity:0.95}
  ],
  widthBase:1.4, casing:1.6,
  metro:[0.7,2.1,4,8], train:[0.5,1.15,2.8,5], sleepers:[2.8,2.5], stations:[1,3,5,7],
  stationStroke:1.5, stationZoom:12, parkAlpha:0.9, shoreWidth:1.6,
  river:[1,2.5,6,14], stream:[0.5,1,2,5], grid:96, textureTile:16, parkAlphaDots:0.54,
  labels:{city:17, suburb:13, small:12, water:13, waterArea:220000, parkArea:800000, waterZoom:12, waterTracking:0.15, spacing:0.09,
    neighbourhood:14.5, roads:15, halo:2, gap:12, majorGap:20},
  shell:{progressFade:150, clockZone:'Asia/Kolkata', coordinateDigits:5, scalePixels:112}
})

// Shader values are CSS pixels, seconds, and local Mercator metres unless stated.
// The geometry origin and pier spacing also feed the offline mesh compiler.
export const visual = /** @type {const} */ ({
  origin:[(bbox[0]+bbox[2])/2,(bbox[1]+bbox[3])/2],
  metro:['subway','light_rail','monorail'],
  major:['motorway','trunk','primary'],
  grid:{spacing:1000, subdivision:10, width:1.15, tick:4, alpha:0.37, tickAlpha:0.62,
    fadeIn:[10,12], finer:[14,16], fadeOut:[17,19]},
  fog:{near:1.04, far:2.6, alpha:0.7, pitch:[5,48], lowPitch:0.32},
  water:{wavelength:86, secondary:0.35, travel:0.58, cross:0.12, distortion:0.56,
    crest:0.86, shimmer:0.28, weave:0.11, zoomFade:[11,13], nearFade:[15,18], fineScale:0.12},
  road:{aa:0.78, depthBias:0.000001, miterLimit:2.2, pickRadius:3, touchRadius:9, selectionWidth:2.4,
    glow:10, glowAlpha:0.56, falloff:3.8, pulsePeriod:1560, pulseFraction:0.16,
    pulseSpeed:132, pulseGain:0.35, pulseExpand:0.85, pulseFade:[11,12.8]},
  deck:{exaggeration:1.35, edge:1.35, rim:0.65, rimLight:0.40, shadow:2.1, shadowAlpha:0.60,
    pierEvery:46, pierWidth:2.4, pierZoom:[15.4,16.8], pierOpacity:0.82, ramp:34},
  reveal:{durationMs:800, split:3.5, glitch:5, stripeHeight:11, scanStep:4, scanDepth:0.16,
    band:0.23, flash:0.15, rate:19, seed:[12.9898,78.233,43758.55], cutoff:0.74},
  cull:{maxTriangles:32, marginMetres:180, padding:0.1},
  profile:{samples:240, pending:64, warmup:6}
})

// Detail controls. The same local coordinate frame is used for the OSM transport
// mesh and the building tile worker. Height and floor spacing are in metres.
// Vite supplies resolved URLs for every reader, including shared-link lookups.
// Node-side geometry and snapshot tests only need stable archive identifiers.
const tilePaths=typeof __HYD_ARCHIVES__==='undefined'?{city:'city',buildings:'buildings'}:__HYD_ARCHIVES__
export const detail = /** @type {const} */ ({
  blocks:{
    archive:tilePaths.buildings, concurrent:3,
    maxHeight:220, near:16, boxArea:[1800,480,110,0], tall:30, minHeight:0.4,
    // Display colors interpolate at these height stops. Source heights stay unscaled.
    ramp:[4,25,90], districtZoom:[13,15.5], districtGain:[0.64,1],
    wallAmbient:0.56, wallLight:0.36, baseShade:0.66,
    roofGain:1.02, nightGain:0.88, trimWidth:0.39, trimGain:0.32, trimPixels:0.9, roofVariation:0.13,
    clockInterval:60000,
    windowZoom:[15.6,17], pane:2.9, margin:[0.19,0.25], softness:0.07,
    litFraction:0.41, lightGain:0.71, seed:[12.9898,78.233,43758.55],
    windowFade:[0.4,1.2], maxSeed:4096
  },
  names:{
    arterial:13.6, primary:14.3, secondary:15, tertiary:15.5, local:16.4, spacing:370,
    roads:13, landmark:14, station:14, poi:13, halo:1.7, tracking:0.025, padding:5,
    maxWidth:13, maxChars:38, maxAngle:25, gap:1.15, labelDistance:1.35,
    metroIcon:12.5, metroName:13.55, railIcon:14.2, railName:15.3,
    landmarkZoom:12.6, techZoom:13.5, poiName:15.8, minorName:17.1
  },
  categories:[
    ['school',['university','college','school'],14.5,'Education'],
    ['temple',['place_of_worship'],15,'Temple'],['bus',['bus_station'],15,'Bus station'],
    ['landmark',['arts_centre','theatre','cinema','library'],15.5,'Landmark'],
    ['pharmacy',['clinic','pharmacy','health_post'],16,'Health'],['fuel',['fuel'],16,'Fuel'],
    ['cafe',['cafe'],16.5,'Café'],['food',['restaurant','fast_food'],17,'Dining']
  ],
  sprite:{cell:28,ratio:3,small:0.82,large:1.05,zoom:[14,17]},
  platform:{minZoom:14.6, halfLength:65, width:17, alignmentRadius:90, duplicateRadius:150, thickness:1.6,
    base:0.28, track:0.38, lineWidth:0.085, end:2, tickStep:6, tickWidth:0.32, tickGain:0.18},
  ui:{mobileWidth:760, compactHeight:640, updateMs:250},
  benchmark:{center:[78.383232,17.448967],zoom:16.55,pitch:55,bearing:-32}
})

// Distances in local metres, input tolerances in CSS pixels, camera times in ms.
export const interaction = /** @type {const} */ ({
  bookmarkZoom:[16.1,15,13.7,17.5],
  hoverMs:75, cell:48, deckCell:240, indexBytesPerRecord:256, cursorStep:20, fineStep:2,
  buildingTint:0.86, roadPage:512, opacityStep:1,
  search:{delay:90, limit:7, maxLength:72, edits:2, minFuzzy:4, secondEdit:7},
  flight:{duration:1800,curve:1.5,pitch:44,bearing:-24,place:15.6,site:17,park:15},
  views:{duration:900,isoPitch:53,isoBearing:-35,streetPitch:68,streetZoom:19.2,
    orbitPitch:56,orbitSpeed:6,orbitDistance:120,orbitStep:30},
  presets:{
    'Transit':[0.24,1,0,0.65,0.35,0,1],
    'Roads only':[1,0,0,0,0,0,0],
    'Full city':[1,1,1,1,1,1,1]
  }
})

// Analysis uses local Mercator metres, seconds and km/h. Speeds, time costs
// and traffic weights are model parameters, never measurements of live service.
export const analysis = /** @type {const} */ ({
  graph:{cell:180,snapLimit:1250,walk:4.8,stairs:2.4,metro:34,transfer:180,
    metroAccess:520,driveFile:'data/roads.bin',idleMs:120000},
  walkClasses:['primary','secondary','tertiary','unclassified','residential','living_street','service',
    'primary_link','secondary_link','tertiary_link','pedestrian','track','path','footway','steps','road','corridor'],
  field:{minutes:[5,10,20],resolution:512,minCell:12,walkBuffer:110,driveBuffer:260,edgePixels:1.3,
    fill:[0.32,0.24,0.17],outline:0.94},
  query:{cell:350,distances:[100,250,500,1000,2000,5000],lanes:[1,2,3,4,5,6,8],
    categories:{hospital:'Hospitals',metro:'Metro stations',school:'Schools',college:'Colleges',pharmacy:'Pharmacies',
      clinic:'Clinics',place_of_worship:'Places of worship',restaurant:'Restaurants',bus_station:'Bus stations',fuel:'Fuel stations'}},
  vision:{fade:0.74,point:12,width:2.45,roadWidth:1.65,halo:5.1,period:320,flow:71,core:1,soft:0.21,
    pathEdge:0.7,pulse:[0.02,0.24],ring:[0.44,0.035,0.12],dot:[0.15,0.25,0.23,2]},
  sun:{latitude:17.385,longitude:78.4867,zoneMinutes:330,timeStep:5,twilight:[-6,8],minAltitude:12,
    shadowAlpha:0.52,shadowZoom:14.5,nightAmbient:0.78,roofAmbient:0.82,roofSun:0.28},
  simulation:{base:0.12,peaks:[[9,2.15,0.72],[13,2.6,0.27],[18.5,2.35,0.85]],
    counts:[90,260,550],cores:[4,8],memory:[4,8],peopleShare:0.31,period:42,maxSegments:88,
    streetSpeed:0.64,minZoom:12.5,carWidth:3.8,carLength:8.4,personRadius:2.35,fade:1.8,opacity:0.94,
    rim:[0.53,0.78],corner:[0.68,0.38,1.55],windshield:[0.17,0.32,0.72]},
  ui:{maxPoints:6,dragDelay:95,fitDuration:700,fitMaxZoom:17,pinZoom:14,pad:60,panelWidth:330,phonePanel:265,step:16,fine:2},
  targets:{route:300,reach:1000}
})

// Screen sizes are CSS pixels. The overview raster is produced offline at
// higher resolution so the main map never needs a second WebGL context.
export const hud = /** @type {const} */ ({
  cityArchive:tilePaths.city,updateMs:64, altitude:[10,100000], overviewWidth:448, overviewSample:3,
  overview:{motorway:2.1,trunk:1.8,primary:1.35,secondary:0.94,rail:1.65},
  overviewStep:0.05, compact:760, sheetThreshold:54, mobilePixelRatio:1.5,
  shareDelay:220, maxLink:2200, coordinateDigits:7, cameraDigits:4,
  noticeDelay:260, noticeMs:4600, requestMs:30000,
  intro:{railMs:850,roadMs:850,buildingMs:1100,trafficMs:2200,fadeMs:400,maxMs:10500,
    dim:0.13,count:220,halfWidth:4750,halfHeight:2850,seed:500}
})

// Adaptive graphics. The projected shadows use the *same* backing surface
// as the base map. Its linear scale controls shadow resolution as well.
export const quality = /** @type {const} */ ({
  levels:[
    {name:'Low',scale:0.72,agents:0.35,shadows:false,atmosphere:false,motion:false},
    {name:'Medium',scale:0.86,agents:0.65,shadows:true,atmosphere:false,motion:true},
    {name:'High',scale:1,agents:1,shadows:true,atmosphere:true,motion:true}
  ],
  sampleMs:890, minFrames:8, gapMs:360, slow:1.13, fast:1.035, drops:2, raises:5,
  debugMs:500
})

export const delivery = {
  cacheSeconds:31536000, maxRanges:384, trimRanges:32, concurrentWrites:24, maxRangeBytes:524288,
  brotliQuality:9, minCompress:256, probeBytes:1024, probeTimeoutMs:30000
}

// Reproducible lab workloads for scripts/profile.mjs. Time is in ms.
export const lab = /** @type {const} */ ({
  frames:[1280,800],pan:[834,560],mobile:[390,844],mobileRatio:2,minute:510,settle:5300,measure:6500,
  warmMoves:60,warmStep:420,panStep:1000,period:30,minutes:10,dx:0.002,dy:-0.0006,
  fast4g:{latency:50,downloadThroughput:9e6/8,uploadThroughput:1.5e6/8}
})
