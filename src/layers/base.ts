import type {ExpressionSpecification as Expr, LayerSpecification, StyleSpecification} from 'maplibre-gl'
import areaPoints from '../../data/areas.geojson?url'
import {palette as p, style as s} from '../config.mjs'

const lineLayout = {'line-cap':'round','line-join':'round'} as const
const geometry = ['geometry-type'] satisfies Expr
const lines = ['==',geometry,'LineString'] satisfies Expr
const areas = ['==',geometry,'Polygon'] satisfies Expr
const points = ['==',geometry,'Point'] satisfies Expr
const source = 'city'

function width(values:readonly number[]):Expr {
  return ['interpolate',['exponential',1.4],['zoom'],...s.zooms.flatMap((z,i)=>[z,values[i]!])]
}

function roadClass(property:(road:typeof s.roads[number])=>string|number):Expr {
  const [first, ...rest] = s.roads
  const cases = rest.slice(0,-1).flatMap(road=>[[...road.kinds],property(road)])
  return ['match',['get','highway'],[...first.kinds],property(first),...cases,property(s.roads[5])]
}

// A zoom expression must be outermost in MapLibre. Class matching happens at each stop.
function roadWidth(extra=0):Expr {
  return ['interpolate',['exponential',1.4],['zoom'],...s.zooms.flatMap((z,i)=>[
    z,roadClass(road=>road.width[i]!+extra)
  ])]
}
function roadLayers():LayerSpecification[] {
  const road = {source,'source-layer':'roads',type:'line',layout:lineLayout} as const
  const major:Expr = ['in',['get','highway'],['literal',['motorway','trunk','primary']]]
  return [
    {...road,id:'arterial-halo',filter:major,paint:{
      'line-color':p.cyan,'line-opacity':s.glowAlpha,'line-blur':s.roadBlur,'line-width':roadWidth(s.roadBlur)
    }},
    {...road,id:'roads',layout:{...lineLayout,'line-sort-key':roadClass(road=>road.width[1])},
      paint:{'line-color':roadClass(road=>p[road.name]),'line-opacity':roadClass(road=>road.opacity),
        'line-width':roadWidth()}}
  ]
}
function railLayers():LayerSpecification[] {
  const rail = {source,'source-layer':'rail'} as const
  const track = {...rail,type:'line',layout:lineLayout} as const
  const metro:Expr = ['in',['get','railway'],['literal',['subway','light_rail','monorail']]]
  const station:Expr = ['all',points,['!=',['get','railway'],'subway_entrance']]
  return [
    {...track,id:'rail-casing',filter:lines,paint:{
      'line-width':width(s.metro.map(v=>v+s.casing)),'line-color':p.ground
    }},
    {...track,id:'rail',filter:['all',lines,['!',metro]],paint:{
      'line-color':p.rail,'line-width':width(s.train),'line-dasharray':[...s.sleepers]
    }},
    {...track,id:'metro',filter:['all',lines,metro],paint:{'line-color':p.rail,'line-width':width(s.metro)}},
    {...rail,id:'stations',type:'circle',filter:station,minzoom:s.stationZoom,paint:{
      'circle-color':p.ground,'circle-radius':width(s.stations),'circle-stroke-color':p.railLight,
      'circle-stroke-width':s.stationStroke
    }}
  ]
}

function labels():LayerSpecification[] {
  const {labels:l}=s
  const paint={'text-color':p.text,'text-halo-color':p.ground,'text-halo-width':l.halo}
  const rank:Expr=['get','rank']
  const named:Expr=['has','name']
  const bold=['Arial Bold','Arial','sans-serif']
  const lake:Expr=['get','lake']
  return [
    {id:'road-names',type:'symbol',source,'source-layer':'roads',minzoom:l.roads,
      filter:['all',named,['in',['get','highway'],['literal',['primary','secondary','trunk','motorway']]]],
      layout:{'text-field':['get','name'],'symbol-placement':'line','text-font':bold,
        'text-size':l.small,'text-padding':l.gap},paint},
    {id:'areas',type:'symbol',source,'source-layer':'places',
      layout:{'text-field':['upcase',['get','name']],'text-font':bold,'text-letter-spacing':l.spacing,
        'text-size':['case',['<=',rank,1],l.city,['<=',rank,2],l.suburb,l.small],
        'symbol-sort-key':rank,'text-padding':['step',['zoom'],l.majorGap,l.neighbourhood,l.gap],
        'text-optional':false},
      paint:{...paint,'text-color':['case',['<=',rank,2],p.text,p.quiet]},
      filter:['any',['<=',rank,2],['>=',['zoom'],l.neighbourhood]]},
    {id:'area-labels',type:'symbol',source:'anchors',minzoom:l.waterZoom,
      layout:{'icon-image':['case',lake,'waves','trees'],'icon-offset':[0,-12],'text-field':['upcase',['match',['get','name'],'Kasu Brahmananda Reddy National Park','KBR National Park',['get','name']]],
        'text-font':bold,'text-letter-spacing':l.waterTracking,'text-size':l.water,
        'text-offset':[0,1],'text-padding':l.gap,'text-max-width':14},
      paint:{...paint,'text-color':['case',lake,p.waterText,p.parkText],'text-halo-color':['case',lake,p.water,p.park]}}
  ]
}

export function baseStyle(url:string):StyleSpecification {
  return {
    version:8,transition:{duration:0,delay:0},
    sources:{anchors:{type:'geojson',data:areaPoints},[source]:{type:'vector',url:'pmtiles://'+url}},
    layers:[
      {id:'ground',type:'background',paint:{'background-color':p.ground,'background-pattern':'ground-grid'}},
      {id:'parks',type:'fill',source,'source-layer':'landuse',filter:['==',['get','park'],true],
        paint:{'fill-color':p.park,'fill-pattern':'tree-cover','fill-opacity':s.parkAlpha,'fill-outline-color':p.parkEdge}},
      {id:'water',source,'source-layer':'water',type:'fill',filter:areas,paint:{'fill-color':p.water,'fill-pattern':'ripples'}},
      {id:'shore',source,'source-layer':'water',type:'line',filter:areas,
        paint:{'line-color':p.shore,'line-width':s.shoreWidth}},
      {id:'rivers',source,'source-layer':'water',type:'line',filter:['all',lines,['==',['get','waterway'],'river']],
        paint:{'line-color':p.water,'line-width':width(s.river)}},
      {id:'streams',source,'source-layer':'water',type:'line',filter:['all',lines,['!=',['get','waterway'],'river']],
        paint:{'line-color':p.water,'line-width':width(s.stream)}},
      ...roadLayers(),...railLayers(),...labels()
    ]
  }
}
