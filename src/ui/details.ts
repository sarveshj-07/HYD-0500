import {setupQuality} from '../core/quality'
import type {Map as CityMap} from 'maplibre-gl'
import type {View} from '../utils/view'
import {status,clearStatus} from './feedback'
import type {Scene} from '../core/analysis'
import {sunlight,localMinute} from '../utils/daylight'
import {roadOpacity} from '../layers/base'
import {detail,style,zoom,interaction,hud} from '../config.mjs'
import {element} from './shell'
import type {Metrics} from '../layers/buildings'

const titles={roads:'Roads',rail:'Rail & metro',blocks:'3D buildings',water:'Water',parks:'Parks',poi:'Points of interest',labels:'Labels'}
type Group=keyof typeof titles
const groups=Object.keys(titles) as Group[]
const n=detail.names
const icon=(id:string)=>'<i class="key-icon" style="background-position-x:var(--icon-'+id+')"></i>'
const swatch=(id:string)=>'<i class="sample '+id+'"></i>'

export function setupDetails(map:CityMap,view:View,opening:boolean,signal:AbortSignal) {
  const scene:Scene={solar:sunlight(localMinute()),playing:!matchMedia('(prefers-reduced-motion: reduce)').matches,alpha:1}
  scene.selection=view.selection
  const active={roads:true,rail:true,blocks:true,water:true,parks:true,poi:true,labels:true}
  const opacity={roads:1,rail:1,blocks:1,water:1,parks:1,poi:1,labels:1}
  const drawer=element('layers-panel'),info=element('metrics')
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
  const presets=Object.entries(interaction.presets)
  drawer.innerHTML='<label class="lighting"><span>Quality<span id="quality-live"></span></span><select id="quality" aria-label="Graphics quality"><option value="auto">Auto</option></select></label>'+
    '<div id="presets" role="group" aria-label="Layer presets">'+presets.map(([label])=>
    '<button aria-pressed="false">'+label+'</button>').join('')+'</div>'+
    groups.map(key=>`<div class="layer-row"><label class="layer-option">${swatch(key)}${titles[key]}
    <input id="show-${key}" type="checkbox" role="switch" checked></label>
    <div class="opacity"><input id="alpha-${key}" type="range" min="0" max="100" step="${interaction.opacityStep}" value="100"
      aria-label="${titles[key]} opacity"><span id="value-${key}">100%</span></div></div>`).join('')+
    `<div class="layer-row"><label class="layer-option">${swatch('roads')}Simulated traffic<input id="show-traffic" type="checkbox" role="switch"></label>
    <div class="opacity"><input id="alpha-traffic" type="range" min="0" max="100" value="100" aria-label="Simulated traffic opacity" disabled><span id="value-traffic">100%</span></div></div>
    <label class="lighting">Windows<select id="windows" aria-label="Building window lighting"><option value="auto">Auto · IST</option><option value="day">Day</option><option value="night">Night</option></select></label>`
  const quality=setupQuality(map,signal)
  info.innerHTML=`<h2>Building layer</h2><dl>${['Detail','Tiles','Footprints','Draw calls','Triangles','Windows'].map(
    (label,i)=>'<div><dt>'+label+'</dt><dd id="metric-'+i+'">—</dd></div>').join('')}</dl>
    <p>Most heights are estimated from the building type. Platform markers and lit windows are schematic.</p>`
  const loading=document.createElement('p')
  loading.setAttribute('role','status')
  loading.textContent='Preparing building details…'
  info.prepend(loading)
  const fields=Array.from(info.querySelectorAll('dd'))
  const all=document.createElement('section')
  all.innerHTML='<h2>Full frame</h2><dl><div><dt>Draw calls</dt><dd></dd></div><div><dt>Triangles</dt><dd></dd></div></dl>'
  all.hidden=true
  info.insertBefore(all,info.querySelector('p:last-of-type'))
  const frameFields=all.querySelectorAll('dd')
  const lighting=element<HTMLSelectElement>('windows')
  if(view.windows) lighting.value=view.windows
  function updateNight() {
    night=lighting.value==='auto'?scene.solar.day<0.5:lighting.value==='night'
    last=-Infinity
    map.triggerRepaint()
  }
  updateNight()
  lighting.onchange=updateNight
  function setTime(minutes:number) {
    scene.solar=sunlight(minutes)
    updateNight()
  }
  let traffic=false
  function showTraffic(on:boolean) {
    if(traffic===on) return
    traffic=on
    legendRows()
  }
  function legendRows() {
    const z=map.getZoom()
    const entries:string[]=[]
    const row=(i:string,name:string)=>entries.push('<span>'+i+name+'</span>')
    if(active.roads) row(swatch('roads'),'Roads')
    if(traffic) row(swatch('agents'),'Simulated traffic')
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
  for(const id of ['station-markers','poi-markers','site-markers'])
    labelFields.set(id,map.getLayoutProperty(id,'text-field'))
  const presetButtons=element('presets').querySelectorAll('button')
  const switches=groups.map(id=>element<HTMLInputElement>('show-'+id))
  const sliders=groups.map(id=>element<HTMLInputElement>('alpha-'+id))
  groups.forEach((_,i)=>{
    const choice=view.layers?.[i]
    if(choice) {switches[i]!.checked=choice.enabled;sliders[i]!.value=String(choice.opacity)}
  })
  let elevated=false,frame=0,roadGain:number=opening?hud.intro.dim:1
  const previousAlpha={...opacity}
  function apply(force=false) {
    frame=0
    const changed=new Set<Group>()
    groups.forEach((id,i)=>{
      const slider=sliders[i]!,input=switches[i]!
      const value=slider.valueAsNumber
      const disabled=!input.checked || input.disabled
      if(slider.disabled!==disabled) slider.disabled=disabled
      if(slider.getAttribute('aria-valuetext')!==value+'%') {
        slider.setAttribute('aria-valuetext',value+'%')
        element('value-'+id).textContent=value+'%'
      }
      const amount=slider.disabled?0:value/100
      if(amount!==opacity[id]) changed.add(id)
      opacity[id]=amount
      active[id]=amount>0
    })
    presets.forEach(([,values],i)=>presetButtons[i]!.setAttribute('aria-pressed',String(
      groups.every((key,j)=>opacity[key]===values[j]))))
    if(!force && !changed.size) return
    if(changed.size) document.dispatchEvent(new Event('hyd:view'))
    if(!Object.values(active).some(Boolean)) status('layers','All map layers are off. Choose Full city in Layers.','empty')
    else clearStatus('layers')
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
    if(active.labels!==(previousAlpha.labels>0)) for(const [id,text] of labelFields)
      map.setLayoutProperty(id,'text-field',active.labels?text:'')
    if(active.water!==(previousAlpha.water>0) || active.parks!==(previousAlpha.parks>0))
      map.setFilter('area-labels',active.parks===active.water?null:['==',['get','lake'],active.water])
    // Keep zoom expressions outermost and apply each opacity exactly once.
    const paint=(id:string,key:string,value:unknown)=>map.setPaintProperty(id,key+'-opacity',value)
    const {roads,rail,labels,parks,water,poi}=opacity
    if(force || changed.has('roads') || changed.has('rail')) {
      for(const id of ['roads','rail-casing','rail','metro']) {
        const amount=id==='roads'?['*',roads*roadGain,roadOpacity()]:rail
        paint(id,'line',elevated?['case',['>', ['get','offset_m'],0],0,amount]:amount)
      }
    }
    if(changed.has('rail')) {
      const dot=['step',['zoom'],rail,n.metroIcon,['case',['==',['get','metro'],true],0,rail],n.railIcon,0]
      paint('stations','circle',dot)
      paint('stations','circle-stroke',dot)
    }
    if(changed.has('parks')) paint('parks','fill',style.parkAlpha*parks)
    if(changed.has('water')) {
      paint('water','fill',water)
      for(const id of ['shore','rivers','streams']) paint(id,'line',water)
    }
    const relabel=changed.has('labels')
    if(relabel) paint('areas','text',labels)
    if(relabel || changed.has('roads')) paint('road-names','text',roads*labels)
    for(const id of ['station-markers','poi-markers','site-markers']) {
      const key=id==='station-markers'?'rail':'poi',alpha=key==='rail'?rail:poi
      if(relabel || changed.has(key)) paint(id,'text',labels*alpha)
      if(changed.has(key)) paint(id,'icon',alpha)
    }
    if(relabel || changed.has('water') || changed.has('parks'))
      for(const key of ['text','icon']) paint('area-labels',key,['case',['get','lake'],water*labels,parks*labels])
    Object.assign(previousAlpha,opacity)
    lighting.disabled=!active.blocks || failed
    legendRows()
    drawer.dispatchEvent(new Event('hyd:layers'))
    last=-Infinity
    map.triggerRepaint()
  }
  function schedule() {
    if(!frame) frame=requestAnimationFrame(()=>apply())
  }
  presetButtons.forEach((button,i)=>button.onclick=()=>{
    const trafficSwitch=element<HTMLInputElement>('show-traffic')
    if(trafficSwitch.checked && presets[i]![0]!=='Full city') trafficSwitch.click()
    groups.forEach((_id,j)=>{
      const amount=presets[i]![1][j]!
      switches[j]!.checked=amount>0 && !switches[j]!.disabled
      sliders[j]!.value=String((amount || 1)*100)
    })
    schedule()
  })
  groups.forEach((_id,i)=>{
    const input=switches[i]!,slider=sliders[i]!
    input.onchange=()=>{if(input.checked && !slider.valueAsNumber) slider.value='100';schedule()}
    slider.oninput=schedule
  })
  apply()
  function failure() {
    failed=true
    element<HTMLInputElement>('show-blocks').disabled=true
    element<HTMLInputElement>('show-blocks').checked=false
    lighting.disabled=true
    schedule()
    clearStatus('buildings')
    loading.textContent='Building tiles unavailable. Reload to retry.'
    loading.hidden=false
    status('building-error',loading.textContent,'error')
    legendRows()
  }
  let lastSummary='',buildingPending=false,metricsTimer=0
  const formatter=new Intl.NumberFormat('en-US')
  function metrics(values:Metrics,submitted?:Submitted,force=false) {
    if(buildingPending!==Boolean(values.waiting)) {
      buildingPending=Boolean(values.waiting)
      if(buildingPending) status('buildings','Loading buildings…')
      else clearStatus('buildings')
    }
    previous=values
    previousFrame=submitted
    if(info.hidden || element('info-panel').hidden) return
    const remaining=detail.ui.updateMs-(performance.now()-last)
    if(!force && remaining>0) {
      // Flush the last sample even when the renderer goes idle mid-interval.
      if(!metricsTimer) metricsTimer=window.setTimeout(()=>{metricsTimer=0;showInfo()},remaining)
      return
    }
    clearTimeout(metricsTimer)
    metricsTimer=0
    if(submitted) {
      if(all.hidden) all.hidden=false
      for(const [i,count] of [submitted.drawCalls,submitted.triangles].entries()) {
        const text=formatter.format(count)
        if(frameFields[i]!.textContent!==text) frameFields[i]!.textContent=text
      }
    }
    last=performance.now()
    const state=failed?'Building tiles unavailable. Reload to retry.':!active.blocks?'Buildings are hidden in Layers.':
      map.getZoom()<zoom.building?'Zoom in to see buildings.':values.waiting?'Loading building tiles…':
      !values.footprints?'No visible buildings at this zoom.':''
    if(loading.textContent!==state) {loading.textContent=state;loading.hidden=!state}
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
  function revealRoads() {
    if(roadGain===1) return
    roadGain=1
    cancelAnimationFrame(frame)
    apply(true)
  }
  return {quality,active,opacity,scene,revealRoads,get roadGain(){return roadGain},setTime,showTraffic,raise(){elevated=true;cancelAnimationFrame(frame);apply(true)},get night(){return lighting.value==='auto'?1-scene.solar.day:Number(night)},failure,metrics,dispose() {
    cancelAnimationFrame(frame)
    clearTimeout(metricsTimer)
    element('info-button').removeEventListener('click',showInfo)
    map.off('zoom',legendRows)
    reduced.removeEventListener('change',resize)
  }}
}
