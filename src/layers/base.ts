import type {ExpressionSpecification as Expr, LayerSpecification, StyleSpecification} from 'maplibre-gl'
import {markers,roadNames} from './labels'
import sites from '../../data/sites.geojson?url'
import areaPoints from '../../data/areas.geojson?url'
import {palette as p, style as s, visual, detail} from '../config.mjs'

const lineLayout = {'line-cap':'round','line-join':'round'} as const
const geometry = ['geometry-type'] satisfies Expr
const lines = ['==',geometry,'LineString'] satisfies Expr
const areas = ['==',geometry,'Polygon'] satisfies Expr
const points = ['==',geometry,'Point'] satisfies Expr
const source = 'city'

function width(values:readonly number[]):Expr {
  return ['interpolate',['exponential',s.widthBase],['zoom'],...s.zooms.flatMap((z,i)=>[z,values[i]!])]
}

function roadClass(property:(road:typeof s.roads[number])=>string|number):Expr {
  const [first, ...rest] = s.roads
  const cases = rest.slice(0,-1).flatMap(road=>[[...road.kinds],property(road)])
  return ['match',['get','highway'],[...first.kinds],property(first),...cases,property(s.roads[5])]
}

// A zoom expression must be outermost in MapLibre. Class matching happens at each stop.
function roadWidth():Expr {
  return ['interpolate',['exponential',s.widthBase],['zoom'],...s.zooms.flatMap((z,i)=>[
    z,roadClass(road=>road.width[i]!)
  ])]
}
export function roadOpacity():Expr {return roadClass(road=>road.opacity)}
function roadLayers(gain:number):LayerSpecification[] {
  const road = {source,'source-layer':'roads',type:'line',layout:lineLayout} as const
  return [
    {...road,id:'roads',layout:{...lineLayout,'line-sort-key':roadClass(road=>road.width[1])},
      paint:{'line-color':roadClass(road=>p[road.name]),'line-opacity':['*',gain,roadOpacity()],
        'line-width':roadWidth()}}
  ]
}
function railLayers():LayerSpecification[] {
  const rail = {source,'source-layer':'rail'} as const
  const track = {...rail,type:'line',layout:lineLayout} as const
  const metro:Expr = ['in',['get','railway'],['literal',[...visual.metro]]]
  const dot:Expr=['step',['zoom'],1,detail.names.metroIcon,['case',['==',['get','metro'],true],0,1],detail.names.railIcon,0]
  const station:Expr = ['all',points,['in',['get','railway'],['literal',['station','halt','tram_stop']]]]
  return [
    {...track,id:'rail-casing',filter:lines,paint:{
      'line-width':width(s.metro.map(v=>v+s.casing)),'line-color':p.ground
    }},
    {...track,id:'rail',filter:['all',lines,['!',metro]],paint:{
      'line-color':p.rail,'line-width':width(s.train),'line-dasharray':[...s.sleepers]
    }},
    {...track,id:'metro',filter:['all',lines,metro],paint:{'line-color':p.rail,'line-width':width(s.metro)}},
    {...rail,id:'stations',type:'circle',filter:station,minzoom:s.stationZoom,paint:{
      'circle-opacity':dot,'circle-stroke-opacity':dot,'circle-color':p.ground,'circle-radius':width(s.stations),'circle-stroke-color':p.railLight,
      'circle-stroke-width':s.stationStroke
    }}
  ]
}

function labels():LayerSpecification[] {
  const {labels:l}=s
  const paint={'text-color':p.text,'text-halo-color':p.ground,'text-halo-width':l.halo}
  const rank:Expr=['get','rank']
  const [poi,sites,stations]=markers()
  const bold=['Arial Bold','Arial','sans-serif']
  const lake:Expr=['get','lake']
  return [
    poi!,roadNames(),
    sites!,
    {id:'areas',type:'symbol',source,'source-layer':'places',
      layout:{'text-field':['upcase',['get','name']],'text-font':bold,'text-letter-spacing':l.spacing,
        'text-size':['case',['<=',rank,1],l.city,['<=',rank,2],l.suburb,l.small],
        'symbol-sort-key':rank,'text-padding':['step',['zoom'],l.majorGap,l.neighbourhood,l.gap],
        'text-optional':false},
      paint:{...paint,'text-color':['case',['<=',rank,2],p.text,p.quiet]},
      filter:['any',['<=',rank,2],['>=',['zoom'],l.neighbourhood]]},
    stations!,
    {id:'area-labels',type:'symbol',source:'anchors',minzoom:l.waterZoom,
      layout:{'icon-image':['case',lake,'waves','trees'],'icon-offset':[0,-12],'text-field':['upcase',['match',['get','name'],'Kasu Brahmananda Reddy National Park','KBR National Park',['get','name']]],
        'text-font':bold,'text-letter-spacing':l.waterTracking,'text-size':l.water,
        'text-offset':[0,1],'text-padding':l.gap,'text-max-width':14},
      paint:{...paint,'text-color':['case',lake,p.waterText,p.parkText],'text-halo-color':['case',lake,p.water,p.park]}}
  ]
}

export function baseStyle(url:string,gain=1):StyleSpecification {
  return {
    version:8,transition:{duration:0,delay:0},
    sources:{sites:{type:'geojson',data:sites},anchors:{type:'geojson',data:areaPoints},[source]:{type:'vector',url:'pmtiles://'+url}},
    layers:[
      {id:'ground',type:'background',paint:{'background-color':p.ground}},
      {id:'parks',type:'fill',source,'source-layer':'landuse',filter:['==',['get','park'],true],
        paint:{'fill-color':p.park,'fill-pattern':'tree-cover','fill-opacity':s.parkAlpha,'fill-outline-color':p.parkEdge}},
      {id:'water',source,'source-layer':'water',type:'fill',filter:areas,paint:{'fill-color':p.water}},
      {id:'shore',source,'source-layer':'water',type:'line',filter:areas,
        paint:{'line-color':p.shore,'line-width':s.shoreWidth}},
      {id:'rivers',source,'source-layer':'water',type:'line',filter:['all',lines,['==',['get','waterway'],'river']],
        paint:{'line-color':p.water,'line-width':width(s.river)}},
      {id:'streams',source,'source-layer':'water',type:'line',filter:['all',lines,['!=',['get','waterway'],'river']],
        paint:{'line-color':p.water,'line-width':width(s.stream)}},
      ...roadLayers(gain),...railLayers(),...labels()
    ]
  }
}
