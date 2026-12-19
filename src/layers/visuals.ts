import type {Prepared} from '../workers/mesh'
import type {setupDetails} from '../ui/details'
import {analysisLayers} from './analysis'
import {platforms} from './platforms'
import {buildingTiles} from './buildings'
import {fade,rgb,uniform} from './shader'
import {Camera, DoubleSide, FramebufferTexture, GLSL3, Matrix4, Mesh, RawShaderMaterial, WebGLRenderer,
  type BufferGeometry} from 'three'
import type {Map as CityMap, CustomLayerInterface,CustomRenderMethodInput} from 'maplibre-gl'
import {visual,style,palette,detail} from '../config.mjs'
import {metresPerWorld,origin,interpolate} from '../utils/space.mjs'
import type {profile} from '../core/profile'
import type {Directory} from '../core/features'
import {bounds,geometry,plane} from './mesh'
import {highlights} from './highlight'
import type {setupMode} from '../ui/mode'
import groundVertex from '../shaders/visual/ground.vert?raw'
import gridFragment from '../shaders/visual/grid.frag?raw'
import waterFragment from '../shaders/visual/water.frag?raw'
import fogFragment from '../shaders/visual/fog.frag?raw'
import roadVertex from '../shaders/visual/road.vert?raw'
import roadFragment from '../shaders/visual/road.frag?raw'
import screenVertex from '../shaders/visual/screen.vert?raw'
import revealFragment from '../shaders/visual/reveal.frag?raw'

const {road:r,deck:d,water:w,grid:g,fog:f,reveal:t}=visual
const platformStyle=detail.platform
export function install(map:CityMap,mode:ReturnType<typeof setupMode>,details:ReturnType<typeof setupDetails>,bytes:Prepared,directory:Directory,profiler?:typeof profile) {
  const data=geometry(bytes)
  let dirty=true
  const moved=()=>{dirty=true}
  map.on('move',moved)
  const canvas=map.getCanvas()
  const gl=canvas.getContext('webgl2')!
  const timer=profiler?.(gl,map)
  const quality=details.quality
  const camera=new Camera()
  const blocks=buildingTiles(map,camera,details.failure)
  // Report the completed frame, including labels and any transition pass.
  const reportMetrics=()=>details.metrics(blocks.stats,timer?.counts.frame)
  map.on('render',reportMetrics)
  const stations=platforms()
  const unit=1/metresPerWorld
  // Compose the normalized Mercator transform in double precision. Geometry
  // stays near the city origin in local metres, avoiding z19 float jitter.
  const local=new Matrix4().makeScale(unit,unit,unit).setPosition(origin[0]!,origin[1]!,0)
  const widthStops=[...style.roads.map(c=>c.width),style.metro,style.train]
  const widths=new Float32Array(widthStops.length*4)
  style.roads.forEach((c,i)=>widths.set(rgb(palette[c.name]).map(x=>x*c.opacity),4*i))
  for(let i=style.roads.length;i<widthStops.length;i++) widths.set(rgb(palette.rail),i*4)
  const selection=highlights(map,data,camera.projectionMatrix,widths,details,directory,blocks)
  const ground=plane(bounds)
  const screen=plane([-1,-1,1,1])
  const u={
    viewport:uniform([0,0]),pixelRatio:uniform(1),zoom:uniform(0),bounds:uniform(bounds),
    seconds:uniform(0),gridColor:uniform(rgb(palette.grid)),gridShape:uniform([g.spacing,g.subdivision,g.width,g.tick]),
    gridStrength:uniform([0,0,g.alpha,g.tickAlpha]),haze:uniform(rgb(palette.haze)),depth:uniform([0,f.near,f.far,0]),
    shoreColor:uniform(rgb(palette.shore)),wave:uniform<number[]>([w.wavelength,w.secondary,w.travel,w.cross]),
    sparkle:uniform([w.distortion,w.crest,w.shimmer,w.weave]),waterFade:uniform(0),
    trackStyle:uniform([platformStyle.base,platformStyle.track,platformStyle.lineWidth,platformStyle.halfLength-platformStyle.end]),
    platformTicks:uniform([platformStyle.tickStep,platformStyle.tickWidth,platformStyle.tickGain]),
    selectedRoad:uniform(0),platformTint:uniform(0),visible:uniform([1,1]),platformWidth:uniform(detail.platform.width),platformEdge:uniform(rgb(palette.railLight)),
    widths:uniform(widths),deck:uniform([d.exaggeration,d.edge,d.rim,d.rimLight]),feather:uniform(r.aa),
    metresPerPixel:uniform(1),depthBias:uniform(r.depthBias),
    expand:uniform(0),intensity:uniform(1),pulse:uniform([r.pulsePeriod,r.pulseFraction,r.pulseSpeed,r.pulseGain]),
    halo:uniform<number[]>([r.selectionWidth,r.glow,r.glowAlpha,r.falloff]),asphalt:uniform(rgb(palette.ground)),
    magenta:uniform(rgb(palette.selected)),cyan:uniform(rgb(palette.cyan)),
    frame:uniform<FramebufferTexture|null>(null),progress:uniform(1),rate:uniform(t.rate),seed:uniform([...t.seed]),
    scan:uniform([t.stripeHeight,t.scanStep,t.scanDepth,t.band]),glitch:uniform([t.split,t.glitch,t.cutoff,t.flash])
  }
  const analysis=analysisLayers(details.scene,camera,u.viewport)
  const materials=new Set<RawShaderMaterial>()
  function pass(buffer:BufferGeometry,vertexShader:string,fragmentShader:string,define='',test=false,write=false) {
    const material=new RawShaderMaterial({
      vertexShader,fragmentShader,uniforms:u,glslVersion:GLSL3,
      defines:define?{CLASS_COUNT:widthStops.length,RAIL_CLASS:style.roads.length,[define]:1}:{},
      depthTest:test,depthWrite:write,side:DoubleSide,forceSinglePass:true,transparent:buffer!==screen
    })
    materials.add(material)
    const mesh=new Mesh(buffer,material)
    // The combined projection includes the view. Mesh windows already cull
    // the geometry, so skip a second traversal and sphere calculation.
    mesh.frustumCulled=false
    return mesh
  }
  const grid=pass(ground,groundVertex,gridFragment)
  const water=pass(data.water,groundVertex,waterFragment)
  const fog=pass(ground,groundVertex,fogFragment)
  const shadow=pass(data.decks,roadVertex,roadFragment,'SHADOW')
  const piers=pass(data.piers,roadVertex,roadFragment,'PIER',true,false)
  const deck=pass(data.decks,roadVertex,roadFragment,'DECK',true,true)
  const platform=pass(stations,roadVertex,roadFragment,'PLATFORM',true,true)
  const pulse=pass(data.pulse,roadVertex,roadFragment,'PULSE',true)
  const highlight=pass(data.decks,roadVertex,roadFragment,'DECK',true)
  const reveal=pass(screen,screenVertex,revealFragment)
  let renderer:WebGLRenderer|undefined
  let effects=false,animated=false,continuous=false,cinematic=false,ready=false,start=-Infinity,lastZoom=-1
  const stamp=performance.now()
  function beginFrame(args:CustomRenderMethodInput) {
    if(!renderer) {
      renderer=new WebGLRenderer({canvas,context:gl})
      renderer.autoClear=false
      renderer.sortObjects=false
    }
    const now=performance.now()
    if(dirty) {
      data.update(map.getBounds())
      dirty=false
    }
    u.waterFade.value=details.opacity.water*fade(w.zoomFade,map.getZoom())
    effects=cinematic && quality.level.atmosphere
    animated=cinematic && quality.level.motion
    const active=continuous || map.isMoving()
    timer?.frame(now,active)
    if(details.scene.opening===undefined) quality.frame(now,active)
    if(effects && start===Infinity) {
      start=now
      performance.clearMarks('hyd:reveal')
      performance.mark('hyd:reveal')
    }
    const zoom=map.getZoom(),height=canvas.height/map.getPixelRatio()
    camera.projectionMatrix.fromArray(args.defaultProjectionData.mainMatrix).multiply(local)
    u.viewport.value[0]=canvas.width/map.getPixelRatio()
    u.viewport.value[1]=height
    u.pixelRatio.value=map.getPixelRatio()
    u.depth.value[0]=height/(2*Math.tan(args.fov/2))
    u.depth.value[3]=f.alpha*(f.lowPitch+(1-f.lowPitch)*fade(f.pitch,map.getPitch()))
    u.seconds.value=(now-stamp)/1000
    if(zoom!==lastZoom) {
      lastZoom=u.zoom.value=zoom
      // A complete MapLibre world is 512 CSS pixels wide at zoom zero.
      u.metresPerPixel.value=metresPerWorld/(512*2**zoom)
      widthStops.forEach((stops,i)=>{widths[4*i+3]=interpolate(stops,zoom)!/2})
      u.gridStrength.value[0]=fade(g.finer,zoom)
      u.gridStrength.value[1]=fade(g.fadeIn,zoom)*(1-fade(g.fadeOut,zoom))
      u.wave.value[0]=w.wavelength*(1-(1-w.fineScale)*fade(w.nearFade,zoom))
    }
    renderer.resetState()
    if(effects && u.gridStrength.value[1]) draw('grid',grid)
  }
  function draw(name:string,mesh:Mesh,expand=0,intensity=1) {
    if(!mesh.geometry.drawRange.count) return
    u.expand.value=expand
    u.intensity.value=intensity
    const measure=timer?.start(name)
    if(mesh===reveal) renderer!.copyFramebufferToTexture(u.frame.value!)
    renderer!.render(mesh,camera)
    if(measure) timer!.end()
  }
  function surface() {
    if(!data.water.drawRange.count || !details.active.water || !animated || !u.waterFade.value) return
    renderer!.resetState()
    draw('water',water)
  }
  function transport() {
    renderer!.resetState()
    const zoom=u.zoom.value
    const {rail,roads}=details.active
    u.visible.value[0]=details.opacity.roads*details.roadGain
    u.visible.value[1]=details.opacity.rail
    if(quality.level.shadows && (roads||rail)) draw('shadows',shadow,d.shadow,d.shadowAlpha)
    const measure=timer?.start('buildings')
    blocks.draw(renderer!,details.opacity.blocks*(details.scene.opening??1),details.night,details.scene.solar,selection.buildings,quality.level.shadows)
    if(measure) timer!.end()
    timer?.buildings(blocks.stats)
    const pillars=fade(d.pierZoom,zoom)
    if((roads||rail) && pillars) draw('piers',piers,d.pierWidth/2,pillars*d.pierOpacity)
    if(roads||rail) draw('decks',deck,d.edge)
    if(rail && zoom>=detail.platform.minZoom) {
      draw('platforms',platform)
      if(selection.platformRanges.size) {
        u.platformTint.value=1
        for(const start of selection.platformRanges) {
          stations.setDrawRange(start,6)
          draw('station-highlight',platform)
        }
        u.platformTint.value=0
        stations.setDrawRange(0,Infinity)
      }
    }
    const strength=fade(r.pulseFade,zoom)
    if(animated && roads && strength && details.roadGain===1) draw('pulse',pulse,r.pulseExpand,strength)
    if(roads) for(const shape of selection.shapes) {
      u.selectedRoad.value=1
      highlight.geometry=shape
      u.halo.value[2]=cinematic?r.glowAlpha:0
      draw('highlight',highlight,r.selectionWidth+(cinematic?r.glow:0))
      u.selectedRoad.value=0
    }
    if(effects && map.getPitch()>0) draw('fog',fog)
  }
  function releaseFrame() {
    u.frame.value?.dispose()
    u.frame.value=null
  }
  function finish() {
    const measure=(details.scene.overlay || details.scene.agents) && timer?.start('analysis')
    const moving=analysis.draw(renderer!,cinematic,u.seconds.value)
    if(measure) timer!.end()
    const elapsed=performance.now()-start
    if(effects && elapsed<t.durationMs) {
      renderer!.resetState()
      const {width,height}=canvas
      if(u.frame.value?.image.width!==width || u.frame.value.image.height!==height) {
        releaseFrame()
        u.frame.value=new FramebufferTexture(width,height)
      }
      u.progress.value=elapsed/t.durationMs
      draw('reveal',reveal)
    } else if(start!==-Infinity || u.frame.value) {
      start=-Infinity
      releaseFrame()
      performance.clearMarks('hyd:settled')
      performance.mark('hyd:settled')
    }
    if(!ready) {
      ready=true
      performance.mark('hyd:visuals')
    }
    continuous=moving || start!==-Infinity || (animated && Boolean(
      (data.water.drawRange.count && u.waterFade.value) ||
      (data.pulse.drawRange.count && u.visible.value[0] && details.roadGain===1 && u.zoom.value>r.pulseFade[0])))
    if(continuous) map.triggerRepaint()
  }
  mode.connect(enabled=>{
    cinematic=enabled
    start=enabled?Infinity:-Infinity
    map.triggerRepaint()
  })

  // The first 3D layer establishes MapLibre's shared depth range. Keep all
  // four insertion points on one GL context, camera, depth buffer and clock.
  const layers:string[]=[]
  function layer(id:string,render:(args:CustomRenderMethodInput)=>void,before?:string,renderingMode:CustomLayerInterface['renderingMode']='3d') {
    map.addLayer({id,type:'custom',renderingMode,render:(_,args)=>{if(!document.hidden) render(args)}},before)
    layers.push(id)
  }
  layer('metric-grid',beginFrame,'parks')
  layer('water-surface',surface,'shore','2d')
  layer('transport-3d',transport,'stations')
  layer('layer-reveal',finish,undefined,'2d')
  // Retain the native fallback until the complete local mesh is available.
  details.raise()

  return ()=>{
    map.off('move',moved)
    // MapLibre destroys its style before emitting webglcontextlost.
    if(!gl.isContextLost()) for(const id of layers.reverse()) if(map.getLayer(id)) map.removeLayer(id)
    map.off('render',reportMetrics)
    timer?.dispose()
    analysis.dispose()
    blocks.dispose()
    stations.dispose()
    selection.dispose()
    releaseFrame()
    for(const geo of [ground,screen,data.decks,data.water,data.pulse,data.piers]) geo.dispose()
    for(const material of materials) material.dispose()
    renderer?.dispose()
  }
}
