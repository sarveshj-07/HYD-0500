import type {Map as CityMap} from 'maplibre-gl'
import type {Location,Origin} from '../core/features'
import type {Overlay,View} from '../utils/view'
import type {Criteria,Mode} from '../core/analysis'
import {analysis as cfg,detail} from '../config.mjs'
import {compute} from '../core/compute'
import {geographic} from '../utils/space.mjs'
import {element,setDrawer} from './shell'
import {pins} from './pins'
import {setupTime} from './time'
import type {setupDetails} from './details'
import template from './analysis.html?raw'
import './analysis.css'

const titles={route:'Route planner',reach:'Isochrones',query:'Spatial query',time:'Light & traffic'}
type Tool=keyof typeof titles
const names=Object.keys(titles) as Tool[]
const button=(id:string)=>element<HTMLButtonElement>(id)
const select=(id:string)=>element<HTMLSelectElement>(id)
const letter=(i:number)=>String.fromCharCode(65+i)
const pressed=(node:HTMLElement,state:boolean)=>node.setAttribute('aria-pressed',String(state))
const distance=(d:number)=>d>=1000?(d/1000).toFixed(2)+' km':Math.round(d)+' m'
function duration(seconds:number) {
  const minutes=Math.max(1,Math.round(seconds/60))
  return (minutes>=60?Math.floor(minutes/60)+' h ':'')+minutes%60+' min'
}
export function setupAnalysis(map:CityMap,details:ReturnType<typeof setupDetails>,signal:AbortSignal,view:View) {
  const root=element('analysis'),client=compute(signal),scene=details.scene
  root.innerHTML=template
  root.hidden=false
  setupTime(map,details,client,signal,view)
  const body=element('analysis-body'),content=element('tool-content'),help=element('travel-help')
  const result=element('analysis-result'),summary=element('analysis-summary'),timing=element('analysis-timing')
  const fold=button('collapse-analysis'),center=button('use-center'),fit=button('fit-result')
  const modes=element('travel-modes').querySelectorAll('button')
  const reduced=matchMedia('(prefers-reduced-motion: reduce)')
  const compact=()=>innerWidth<=detail.ui.mobileWidth || innerHeight<=detail.ui.compactHeight
  const points:Location[]=[]
  let current:Tool|undefined,mode:Mode='drive',fastest=true,editing=0,adding=false
  const paintPins=pins(map,points,(i,point,commit)=>{
    points[i]=point
    paintPins(current==='reach')
    if(commit) {
      editing=points.length;adding=false
      refresh();calculate()
    } else clear()
  },signal)

  function collapse(collapsed:boolean) {
    content.hidden=collapsed
    fold.setAttribute('aria-expanded',String(!collapsed))
    fold.title=collapsed?'Expand controls':'Minimize controls'
    fold.setAttribute('aria-label',fold.title)
  }
  fold.onclick=()=>collapse(!content.hidden)
  const retry=button('retry-analysis')
  function status(text:string,meta='',canFit=false) {
    retry.hidden=true
    summary.hidden=!text
    result.textContent=text
    timing.textContent=meta
    fit.hidden=!canFit
  }
  function clear() {
    root.setAttribute('aria-busy','false')
    client.cancel('map')
    if(scene.job) {scene.job=undefined;document.dispatchEvent(new Event('hyd:view'))}
    if(scene.overlay) {scene.overlay=undefined;map.triggerRepaint()}
    status('')
  }
  function failure(message:string) {
    status(message)
    retry.hidden=false
    retry.onclick=()=>{
      const job=scene.job
      if(job) run(job)
      else {status('');warm()}
    }
  }
  function warm() {
    root.dataset.network='loading'
    element('network-status').hidden=false
    client.send('warm',{type:'prepare',mode},({answer})=>{
      element('network-status').hidden=true
      if(answer.type==='error') {
        root.dataset.network='error'
        failure(answer.message)
      } else root.dataset.network='ready'
    })
  }
  function run(job:Overlay) {
    clear()
    scene.job=job
    document.dispatchEvent(new Event('hyd:view'))
    root.setAttribute('aria-busy','true')
    status(job.type==='query'?'Searching Hyderabad…':root.dataset.network==='loading'?'Loading street network…':'Calculating…')
    client.send('map',job,({answer,compute,load},elapsed)=>{
      root.setAttribute('aria-busy','false')
      if(answer.type==='error') {
        if(/load|unavailable|worker|timed out|fetch|network error/i.test(answer.message)) failure(answer.message)
        else status(answer.message)
        return
      }
      if(job.type!=='query') root.dataset.network='ready'
      if(answer.type==='prepare' || answer.type==='agents') return
      scene.overlay=answer
      // Time includes queueing, worker processing and transfer to the UI.
      const ms=Math.round(elapsed)
      root.dataset.response=String(ms)
      root.dataset.compute=compute.toFixed(1)
      root.dataset.load=load.toFixed(1)
      const metric=ms+' ms'+(load>1?' incl. load':'')
      if(answer.type==='route') {
        points.splice(0,points.length,...answer.points)
        status(distance(answer.metres)+' · '+duration(answer.seconds),'Estimated · '+metric,true)
        refresh()
      } else if(answer.type==='reach') {
        points[0]=answer.origin
        status(answer.visited.toLocaleString('en-US')+' street nodes','Within '+cfg.field.minutes[2]+' min · '+metric,true)
        refresh()
      } else {
        status(!answer.count?'0 matches. Adjust your filters.':answer.count.toLocaleString('en-US')+(answer.count===1?' match':' matches'),'Citywide · '+metric)
      }
      document.dispatchEvent(new Event('hyd:view'))
      map.triggerRepaint()
    })
  }
  function calculate() {
    if(current==='route' && mode!=='metro' && points.length>1) run({type:'route',mode,points,fastest})
    else if(current==='reach' && points[0]) run({type:'reach',mode,center:points[0]})
    else clear()
  }
  function refresh() {
    const reach=current==='reach'
    paintPins(reach)
    for(const b of modes) {
      b.hidden=b.dataset.mode==='metro' && !reach
      pressed(b,b.dataset.mode===mode)
    }
    element('metro-note').hidden=mode!=='metro'
    pressed(button('fastest'),fastest);pressed(button('shortest'),!fastest)
    const full=points.length>=2
    button('via').disabled=!full || points.length>=cfg.ui.maxPoints
    button('reverse').disabled=!full
    button('reset-route').disabled=!points.length
    center.hidden=full && editing>=points.length && !adding
    const message=adding?'Choose the new stop on the map.':!points.length?'Choose a start point on the map.':
      reach?'Drag the origin or choose another point.':editing<points.length?'Choose a new location for '+letter(editing)+'.':
      !full?'Choose the destination on the map.':'Drag a pin or select its coordinates to move it.'
    help.textContent=message+' Pins snap to connected streets.'
    if(reach) return
    const rows=points.map(([x,y],i)=>{
      const row=document.createElement('div')
      const item=document.createElement('button')
      item.textContent=letter(i)+'   '+y.toFixed(5)+' N, '+x.toFixed(5)+' E'
      item.title='Locate or move point '+letter(i)
      pressed(item,editing===i && !adding)
      item.onclick=()=>{
        adding=false;editing=i
        refresh()
        // The city bounds limit zoom-out. On very long routes either end
        // can be outside the viewport even at the largest possible extent.
        map.easeTo({center:[x,y],zoom:Math.max(cfg.ui.pinZoom,map.getZoom()),
          duration:reduced.matches?0:cfg.ui.fitDuration})
        if(compact()) {collapse(true);fold.focus()}
        else center.focus()
      }
      row.append(item)
      if(i>0 && i<points.length-1) {
        const remove=document.createElement('button')
        remove.textContent='×'
        remove.setAttribute('aria-label','Remove stop '+letter(i))
        remove.onclick=()=>{points.splice(i,1);editing=points.length;adding=false;refresh();calculate()}
        row.append(remove)
      }
      return row
    })
    element('endpoints').replaceChildren(...rows)
  }
  function choose(location:Location) {
    if(current==='reach') points[0]=location
    else if(adding) points.splice(points.length-1,0,location)
    else if(editing<points.length) points[editing]=location
    else if(points.length<2) points.push(location)
    else points[points.length-1]=location
    adding=false
    editing=points.length
    refresh();calculate()
  }
  // Map clicks are ready before the deferred 3D layer finishes loading.
  const place=(e:{lngLat:{toArray():Location}})=>scene.capture?.(e.lngLat.toArray())
  map.on('click',place)
  signal.addEventListener('abort',()=>{map.off('click',place)})
  center.onclick=()=>choose(map.getCenter().toArray())
  button('via').onclick=()=>{adding=!adding;refresh();if(adding) center.focus()}
  button('reverse').onclick=()=>{points.reverse();editing=points.length;adding=false;refresh();calculate()}
  button('reset-route').onclick=()=>{points.length=editing=0;adding=false;clear();refresh()}
  for(const b of modes) b.onclick=()=>{
    mode=b.dataset.mode as Mode
    refresh()
    warm()
    calculate()
  }
  for(const id of ['fastest','shortest']) button(id).onclick=()=>{
    fastest=id==='fastest';refresh();calculate()
  }
  fit.onclick=()=>{
    const data=scene.overlay
    if(!data || data.type==='query') return
    const [left,top,right,bottom]=data.extent
    const small=compact()
    if(small) collapse(true)
    const pad=cfg.ui.pad
    map.fitBounds([geographic(left,bottom),geographic(right,top)],{
      padding:{top:small?Math.min(cfg.ui.phonePanel,innerHeight/3):pad,left:small?pad:cfg.ui.panelWidth+pad,right:pad,bottom:pad},
      maxZoom:cfg.ui.fitMaxZoom,duration:reduced.matches?0:cfg.ui.fitDuration
    })
  }
  element('metro-note').textContent='Approximate metro · '+cfg.graph.metro+' km/h with '+cfg.graph.transfer/60+' min per boarding, including transfers.'
  element('bands').replaceChildren(...cfg.field.minutes.map(minutes=>{
    const band=document.createElement('span')
    band.textContent=minutes+' min'
    return band
  }))
  const kind=select('query-kind')
  for(const [id,name] of Object.entries(cfg.query.categories))
    for(const field of ['category','near']) select(field).add(new Option(name,id))
  for(const d of cfg.query.distances) select('radius').add(new Option(d+' m',String(d)))
  for(const lanes of cfg.query.lanes) select('lanes').add(new Option(lanes+' lanes',String(lanes)))
  select('near').value='metro';select('radius').value='500';select('lanes').value='4'
  function configure() {
    clear()
    element('near-options').hidden=kind.value!=='near'
    element('lane-options').hidden=kind.value!=='lanes'
    element('query-help').textContent=kind.value==='near'?'Straight-line distance between mapped points.':'Counts OSM ways with explicit tags.'
  }
  element('query-settings').onchange=configure
  button('run-query').onclick=()=>{
    const criteria:Criteria=kind.value==='near'?{type:'near',from:select('category').value,near:select('near').value,distance:+select('radius').value}:
      kind.value==='lanes'?{type:'lanes',min:+select('lanes').value}:{type:'bridge'}
    run({type:'query',criteria})
  }
  function open(tool?:Tool,origin?:Location) {
    clear()
    client.cancel('warm')
    element('network-status').hidden=true
    current=tool
    points.length=editing=0;adding=false
    paintPins(false)
    const travel=tool==='route' || tool==='reach'
    scene.capture=travel?choose:undefined
    root.dataset.tool=tool??''
    body.hidden=!tool
    for(const id of names) button('tool-'+id).setAttribute('aria-expanded',String(id===tool))
    map.getCanvas().classList.toggle('placing',travel)
    if(!tool) return
    setDrawer()
    document.dispatchEvent(new Event('hyd:tool'))
    content.scrollTop=0
    collapse(false)
    element('analysis-title').textContent=titles[tool]
    element('travel').hidden=!travel
    element('route-settings').hidden=tool!=='route'
    element('reach-settings').hidden=tool!=='reach'
    element('query-settings').hidden=tool!=='query'
    element('time-settings').hidden=tool!=='time'
    if(travel) {
      if(tool==='route' && mode==='metro') mode='walk'
      warm()
      if(origin) choose(origin)
      else refresh()
    }
    if(tool==='query') configure()
  }
  const saved=view.overlay
  if(saved?.type==='query') {
    open('query')
    const c=saved.criteria
    kind.value=c.type
    if(c.type==='near') {
      select('category').value=c.from
      select('near').value=c.near
      select('radius').value=String(c.distance)
    } else if(c.type==='lanes') select('lanes').value=String(c.min)
    configure()
    run(saved)
  } else if(saved) {
    mode=saved.mode
    open(saved.type)
    if(saved.type==='route') {fastest=saved.fastest;points.push(...saved.points)}
    else points.push(saved.center)
    editing=points.length
    refresh();calculate()
    if(compact()) collapse(true)
  }
  function close() {
    if(!current) return
    const trigger=button('tool-'+current)
    const inside=root.contains(document.activeElement) || element('waypoints').contains(document.activeElement)
    open()
    if(inside) trigger.focus()
  }
  for(const id of names) button('tool-'+id).onclick=()=>{if(current===id) close();else open(id)}
  button('close-analysis').onclick=close
  document.addEventListener('hyd:origin',e=>{
    const {mode,center}= (e as CustomEvent<Origin>).detail
    const tool=mode==='isochrone'?'reach':'route'
    open(tool,center)
    button('tool-'+tool).focus({preventScroll:true})
  },{signal})
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented || e.ctrlKey || e.altKey || e.metaKey || document.querySelector('dialog[open]')) return
    if(e.key==='Escape') {close();return}
    const target=e.target as HTMLElement
    if(target.matches('input,select,textarea') || target.isContentEditable) return
    const i=['r','g','q','t'].indexOf(e.key.toLowerCase())
    if(i<0) return
    e.preventDefault()
    const trigger=button('tool-'+names[i])
    trigger.focus()
    trigger.click()
  },{signal})
}
