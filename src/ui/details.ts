import type {Map as CityMap} from 'maplibre-gl'
import {detail,style,zoom} from '../config.mjs'
import {element} from './shell'
import type {Metrics} from '../layers/buildings'

const titles={roads:'Roads',rail:'Rail & metro',blocks:'3D buildings',water:'Water',parks:'Parks',poi:'Points of interest',labels:'Labels'}
type Group=keyof typeof titles
const groups=Object.keys(titles) as Group[]
const n=detail.names
const icon=(id:string)=>'<i class="key-icon" style="background-position-x:var(--icon-'+id+')"></i>'
const swatch=(id:string)=>'<i class="sample '+id+'"></i>'

export function setupDetails(map:CityMap) {
  const active={roads:true,rail:true,blocks:true,water:true,parks:true,poi:true,labels:true}
  const drawer=element('layers-panel'),info=element('info-panel')
  const legend=element('legend'),toggle=element('legend-toggle'),body=element('legend-body')
  const reduced=matchMedia('(max-width:'+detail.ui.mobileWidth+'px), (max-height:'+detail.ui.compactHeight+'px)')
  let expanded=!reduced.matches,night=false,failed=false,rendered='',last=-Infinity
  type Submitted={drawCalls:number,triangles:number}
  let previous:Metrics|undefined,previousFrame:Submitted|undefined
  function layout() {
    body.hidden=!expanded
    toggle.setAttribute('aria-expanded',String(expanded))
  }
  function resize() {expanded=!reduced.matches;layout()}
  toggle.onclick=()=>{expanded=!expanded;layout()}
  layout()
  reduced.addEventListener('change',resize)
  element('credits').onclick=()=>element<HTMLDialogElement>('sources').showModal()
  drawer.innerHTML=groups.map(key=>`<label class="layer-option">${swatch(key)}${titles[key]}
    <input id="show-${key}" type="checkbox" role="switch" checked></label>`).join('')+
    `<label class="lighting">Windows<select id="windows" aria-label="Building window lighting"><option value="auto">Auto · IST</option><option value="day">Day</option><option value="night">Night</option></select></label>`
  info.innerHTML=`<h2>Building layer</h2><dl>${['Detail','Tiles','Footprints','Draw calls','Triangles','Windows'].map(
    (label,i)=>'<div><dt>'+label+'</dt><dd id="metric-'+i+'">—</dd></div>').join('')}</dl>
    <p>Most heights are estimated from the building type. Platform markers and lit windows are schematic.</p>`
  const fields=Array.from(info.querySelectorAll('dd'))
  const all=document.createElement('section')
  all.innerHTML='<h2>Full frame</h2><dl><div><dt>Draw calls</dt><dd></dd></div><div><dt>Triangles</dt><dd></dd></div></dl>'
  all.hidden=true
  info.insertBefore(all,info.querySelector('p'))
  const frameFields=all.querySelectorAll('dd')
  const lighting=element<HTMLSelectElement>('windows')
  const clock=new Intl.DateTimeFormat('en-GB',{timeZone:style.shell.clockZone,hour:'2-digit',minute:'2-digit',hourCycle:'h23'})
  function updateNight() {
    const parts=clock.format(new Date()).split(':').map(Number)
    const time=parts[0]!+parts[1]!/60
    const enabled=lighting.value==='auto'?(time>=detail.blocks.nightStart || time<detail.blocks.nightEnd):lighting.value==='night'
    if(night!==enabled) {night=enabled;last=-Infinity;map.triggerRepaint()}
  }
  updateNight()
  lighting.onchange=updateNight
  const interval=window.setInterval(updateNight,detail.blocks.clockInterval)
  function legendRows() {
    const z=map.getZoom()
    const entries:string[]=[]
    const row=(i:string,name:string)=>entries.push('<span>'+i+name+'</span>')
    if(active.roads) row(swatch('roads'),'Roads')
    if(active.rail && z>=zoom.rail) row(z>=n.metroIcon?icon('metro'):swatch('rail'),'Rail & metro')
    if(active.water) row(swatch('water'),'Water')
    if(active.parks && z>=zoom.park) row(swatch('parks'),'Parks')
    if(active.poi) {
      if(z>=n.landmarkZoom) row(icon('landmark'),'Landmark')
      if(z>=n.techZoom) row(icon('tech'),'Tech park')
      if(z>=zoom.poi) row(icon('hospital'),'Hospital')
      for(const [id,,min,label] of detail.categories) {
        if(z<min || id==='landmark') continue
        row(icon(id),label)
        if(id==='temple') row(icon('worship'),'Worship')
      }
    }
    const blocks=active.blocks && !failed && z>=zoom.building
    const [lo,mid,hi]=detail.blocks.ramp
    const html='<div class="keys">'+entries.join('')+'</div>'+(blocks?
      `<div class="height-key">Building height <small>Estimated</small><i></i><div><span>${lo} m</span><span>${mid} m</span><span>${hi}+ m</span></div></div>`:'')
    legend.hidden=entries.length===0 && !blocks
    if(html!==rendered) {body.innerHTML=html;rendered=html}
  }
  const labelFields=new Map<string,unknown>()
  function apply(group:Group) {
    const layers:Record<string,boolean>={
      roads:active.roads,'road-names':active.labels&&active.roads,
      'rail-casing':active.rail,rail:active.rail,metro:active.rail,stations:active.rail,
      'station-markers':active.rail,parks:active.parks,water:active.water,shore:active.water,
      rivers:active.water,streams:active.water,'poi-markers':active.poi,'site-markers':active.poi,
      areas:active.labels,'area-labels':active.labels&&(active.parks||active.water)
    }
    for(const [id,on] of Object.entries(layers)) {
      if((map.getLayoutProperty(id,'visibility')!=='none')!==on) map.setLayoutProperty(id,'visibility',on?'visible':'none')
    }
    if(group==='labels') for(const id of ['station-markers','poi-markers','site-markers']) {
      if(!labelFields.has(id)) labelFields.set(id,map.getLayoutProperty(id,'text-field'))
      map.setLayoutProperty(id,'text-field',active.labels?labelFields.get(id):'')
    }
    if(group==='water' || group==='parks')
      map.setFilter('area-labels',active.parks===active.water?null:['==',['get','lake'],active.water])
    lighting.disabled=!active.blocks || failed
    legendRows()
    last=-Infinity
    map.triggerRepaint()
  }
  for(const id of groups) {
    const input=element<HTMLInputElement>('show-'+id)
    input.onchange=()=>{active[id]=input.checked; apply(id)}
  }
  function failure() {
    failed=true
    element<HTMLInputElement>('show-blocks').disabled=true
    element<HTMLInputElement>('show-blocks').checked=false
    lighting.disabled=true
    const message=document.createElement('p')
    message.setAttribute('role','status')
    message.className='detail-warning'
    message.textContent='Building tiles unavailable. Reload to retry.'
    element('overlays').append(message)
    legendRows()
  }
  let lastSummary=''
  const formatter=new Intl.NumberFormat('en-US')
  function metrics(values:Metrics,submitted?:Submitted,force=false) {
    previous=values
    previousFrame=submitted
    if(info.hidden) return
    const settling=map.isMoving() || values.waiting>0
    if(!force && settling && performance.now()-last<detail.ui.updateMs) return
    if(submitted) {
      if(all.hidden) all.hidden=false
      for(const [i,count] of [submitted.drawCalls,submitted.triangles].entries()) {
        const text=formatter.format(count)
        if(frameFields[i]!.textContent!==text) frameFields[i]!.textContent=text
      }
    }
    last=performance.now()
    const data=[failed?'Unavailable':values.lod,values.tiles+(values.waiting?' + '+values.waiting+' loading':''),
      values.footprints,values.drawCalls,values.triangles,active.blocks&&night?'Night':'Off']
    if(lastSummary===data.join('/')) return
    lastSummary=data.join('/')
    data.forEach((x,i)=>{
      const text=typeof x==='number'?formatter.format(x):x
      if(fields[i]!.textContent!==text) fields[i]!.textContent=text
    })
  }
  function showInfo(){if(previous) metrics(previous,previousFrame,true)}
  element('info-button').addEventListener('click',showInfo)
  map.on('zoom',legendRows)
  legendRows()
  return {active,get night(){return night},failure,metrics,dispose() {
    element('info-button').removeEventListener('click',showInfo)
    map.off('zoom',legendRows)
    reduced.removeEventListener('change',resize)
    window.clearInterval(interval)
  }}
}
