import type {ExpressionSpecification as Expr,SymbolLayerSpecification as SymbolLayer} from 'maplibre-gl'
import {detail,palette as p,zoom} from '../config.mjs'
// Only four station IDs are needed at startup. Platform shapes stay with 3D.
declare const __HYD_DUPLICATES__:number[]
import type {Sprite} from './atlas'

const {names:n,sprite}=detail
const name:Expr=['coalesce',['get','name'],'']
const font=['Arial Bold','Arial','sans-serif']
const paint={'text-color':p.text,'text-halo-color':p.bar,'text-halo-width':n.halo}
const iconSize:Expr=['interpolate',['linear'],['zoom'],sprite.zoom[0],sprite.small,sprite.zoom[1],sprite.large]
const categories=detail.categories satisfies ReadonlyArray<readonly [Sprite,readonly string[],number,string]>
const amenity:Expr=['get','amenity']
const worship:Expr=['case',['any',...['temple','mandir','devasthanam'].map(token=>
  ['in',token,['downcase',name]] as Expr)],'poi-temple','poi-worship']
const kind:Expr=['match',amenity,'hospital','poi-hospital',...categories.flatMap(([type,values])=>[[...values],type==='temple'?worship:'poi-'+type]),'']
const minZoom:Expr=['match',amenity,'hospital',zoom.poi,...categories.flatMap(([,values,z])=>[[...values],z]),99]
const metro:Expr=['==',['get','metro'],true]
const text=([z,other]:[number,number],primary:Expr):Expr=>['step',['zoom'],'',z,['case',primary,name,''],other,name]

function marker(id:string,layer:string,filter:Expr,priority:Expr,icon:Expr,field:Expr,
  size:number,color:string,minzoom:number):SymbolLayer {
  return {id,type:'symbol',source:layer?'city':'sites',...(layer?{'source-layer':layer}:{}),filter,minzoom,
    layout:{'icon-image':icon,'icon-size':iconSize,'icon-padding':n.padding,'symbol-sort-key':priority,
      'text-field':field,'text-font':font,'text-size':size,'text-letter-spacing':n.tracking,
      'text-max-width':n.maxWidth,'text-padding':n.padding,'text-line-height':n.gap,
      'text-variable-anchor':['left','right','top','bottom'],'text-radial-offset':n.labelDistance,
      'text-justify':'auto','text-optional':true,'icon-optional':false,
      'icon-allow-overlap':false,'text-allow-overlap':false},
    paint:{...paint,'text-color':color}}
}

// MapLibre places higher layers first across sources, and lower sort keys
// first within a layer. Icon and text share one collision decision per site.
export function markers():SymbolLayer[] {
  const named:Expr=['all',['has','name'],['<=',['length',name],n.maxChars]]
  const landmark:Expr=['==',['get','symbol'],'landmark']
  const poiName:Expr=['case',named,name,'']
  return [
    marker('poi-markers','pois',['all',['==',['geometry-type'],'Point'],['>=',['zoom'],minZoom]],
      ['+',['*',minZoom,2],['case',named,0,1]],kind,
      ['step',['zoom'],'',n.poiName,['case',['<=',minZoom,n.secondary],poiName,''],n.minorName,poiName],
      n.poi,p.text,zoom.poi),
    marker('site-markers','',['any',landmark,['>=',['zoom'],n.techZoom]],['case',landmark,0,1],
      ['concat','poi-',['get','symbol']],name,n.landmark,p.text,n.landmarkZoom),
    marker('station-markers','rail',['all',['==',['geometry-type'],'Point'],
      ['in',['get','railway'],['literal',['station','halt','tram_stop']]],
      ['!', ['in',['id'],['literal',__HYD_DUPLICATES__]]],['any',metro,['>=',['zoom'],n.railIcon]]],['case',metro,0,1],
      ['case',metro,'poi-metro','poi-train'],text([n.metroName,n.railName],metro),
      n.station,p.railLight,n.metroIcon)
  ]
}

export function roadNames():SymbolLayer {
  const h:Expr=['get','highway']
  const rank:Expr=['match',h,['motorway','trunk'],0,'primary',1,'secondary',2,'tertiary',3,
    ['residential','unclassified','living_street'],4,5]
  return {id:'road-names',type:'symbol',source:'city','source-layer':'roads',minzoom:n.arterial,
    filter:['all',['has','name'],['<=',rank,['step',['zoom'],0,n.primary,1,n.secondary,2,
      n.tertiary,3,n.local,4]]],
    layout:{'text-field':name,'text-font':font,'text-size':n.roads,'text-max-angle':n.maxAngle,
      'text-pitch-alignment':'viewport','text-rotation-alignment':'map','text-keep-upright':true,
      'symbol-placement':'line','symbol-spacing':n.spacing,'symbol-sort-key':rank,'text-padding':n.padding},
    paint}
}
