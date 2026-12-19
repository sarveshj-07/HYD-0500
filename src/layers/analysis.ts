import {JourneyPool} from './journeys'
import {BufferAttribute,DynamicDrawUsage,DataTexture,DoubleSide,GLSL3,InstancedBufferGeometry,InstancedInterleavedBuffer,
  InterleavedBufferAttribute,LinearFilter,Mesh,RawShaderMaterial,RedFormat,type Camera,type WebGLRenderer} from 'three'
import type {Scene} from '../core/analysis'
import {analysis as cfg,palette} from '../config.mjs'
import {plane} from './mesh'
import {rgb,uniform} from './shader'
import vertex from '../shaders/analysis/instances.vert?raw'
import fragment from '../shaders/analysis/instances.frag?raw'
import fieldVertex from '../shaders/analysis/field.vert?raw'
import fieldFragment from '../shaders/analysis/field.frag?raw'

const {simulation:s,vision:v,field:f}=cfg
type Pass='DOTS'|'LINES'|'AGENTS'|'VEIL'|'FIELD'
function quad(array:Float32Array,pass:Pass) {
  const dots=pass==='DOTS',agents=pass==='AGENTS'
  const stride=dots?2:agents?8:6
  const buffer=new InstancedInterleavedBuffer(array,stride)
  const geometry=new InstancedBufferGeometry()
  geometry.instanceCount=array.length/stride
  geometry.setIndex([0,1,2,2,1,3])
    .setAttribute('position',new BufferAttribute(new Float32Array([-1,-1,1,-1,-1,1,1,1]),2))
    .setAttribute(dots?'center':'segment',new InterleavedBufferAttribute(buffer,dots?2:4,0))
  if(!dots) geometry.setAttribute(agents?'timing':'metric',new InterleavedBufferAttribute(buffer,agents?4:2,4))
  return geometry
}

export function analysisLayers(scene:Scene,camera:Camera,viewport:{value:number[]}) {
  const u={
    viewport,clock:uniform(0),period:uniform(v.period),alpha:uniform(1),
    tint:uniform(rgb(palette.selected)),secondary:uniform(rgb(palette.reachNear)),
    stroke:uniform<number[]>([v.width,v.halo,v.point,v.flow]),ink:uniform([v.core,v.soft]),
    lineStyle:uniform([v.pathEdge,...v.pulse]),ringStyle:uniform([...v.ring]),dotStyle:uniform([...v.dot]),
    rimStyle:uniform([...s.rim]),corner:uniform([...s.corner]),windshield:uniform([...s.windshield]),
    body:uniform([s.carLength,s.carWidth,s.personRadius,s.period]),fadeTime:uniform(s.fade),
    travel:uniform<DataTexture|null>(null),extent:uniform<number[]>([]),
    stops:uniform(f.minutes.map(n=>n/f.minutes[2]*254/255)),edge:uniform([f.edgePixels,f.outline]),fill:uniform([...f.fill]),
    nearColor:uniform(rgb(palette.reachNear)),midColor:uniform(rgb(palette.reachMid)),farColor:uniform(rgb(palette.reachFar))
  }
  const magenta=rgb(palette.selected),light=rgb(palette.reachNear),ground=rgb(palette.ground)
  const car=rgb(palette.arterial)
  const materials=new Map<Pass,RawShaderMaterial>()
  function mesh(pass:Pass,geometry:Mesh['geometry']) {
    let material=materials.get(pass)
    if(!material) {
      material=new RawShaderMaterial({vertexShader:pass==='FIELD'?fieldVertex:vertex,fragmentShader:pass==='FIELD'?fieldFragment:fragment,
        uniforms:u,defines:{[pass]:1},side:DoubleSide,glslVersion:GLSL3,transparent:true,
        depthTest:false,depthWrite:false,forceSinglePass:true})
      materials.set(pass,material)
    }
    const m=new Mesh(geometry,material)
    m.frustumCulled=false
    return m
  }
  let overlay:Scene['overlay'],agents:Scene['agents'],shape:Mesh|undefined,traffic:Mesh|undefined
  let pool:JourneyPool|undefined
  let stream:InstancedInterleavedBuffer|undefined
  let elapsed=0,last=0
  const veil=mesh('VEIL',plane([-1,-1,1,1]))
  function sync() {
    if(overlay!==scene.overlay) {
      shape?.geometry.dispose()
      u.travel.value?.dispose()
      u.travel.value=null
      shape=undefined
      overlay=scene.overlay
      if(overlay?.type==='reach') {
        const texture=new DataTexture(overlay.pixels,f.resolution,f.resolution,RedFormat)
        texture.minFilter=texture.magFilter=LinearFilter
        texture.needsUpdate=true
        u.travel.value=texture
        u.extent.value=overlay.extent
        shape=mesh('FIELD',plane(overlay.extent))
      } else if(overlay?.segments.length) shape=mesh('LINES',quad(overlay.segments,'LINES'))
      else if(overlay?.type==='query' && overlay.centers.length) shape=mesh('DOTS',quad(overlay.centers,'DOTS'))
    }
    if(agents!==scene.agents) {
      agents=scene.agents
      const count=agents?agents.cars+agents.people:0
      if(count && (!pool || count>pool.capacity)) {
        traffic?.geometry.dispose()
        pool=new JourneyPool(Math.max(...s.counts,count))
        const geometry=quad(pool.slots,'AGENTS')
        stream=(geometry.getAttribute('segment') as InterleavedBufferAttribute).data as InstancedInterleavedBuffer
        stream.setUsage(DynamicDrawUsage)
        traffic=mesh('AGENTS',geometry)
      }
      pool?.assign(agents)
      if(traffic) (traffic.geometry as InstancedBufferGeometry).instanceCount=pool!.count
    }
  }
  function draw(renderer:WebGLRenderer,cinematic:boolean,seconds:number) {
    sync()
    const moving=!!pool?.count && scene.alpha>0
    const playing=moving && scene.playing
    if(playing) elapsed+=seconds-last
    last=seconds
    const flow=cinematic && overlay?.type==='route'
    if(!shape && !moving && !overlay) return false
    renderer.resetState()
    if(traffic && moving) {
      if(pool!.update(elapsed)) {
        stream!.clearUpdateRanges()
        stream!.addUpdateRange(0,pool!.count*8)
        stream!.needsUpdate=true
      }
      u.clock.value=elapsed
      u.alpha.value=s.opacity*scene.alpha
      u.tint.value=car
      u.secondary.value=ground
      renderer.render(traffic,camera)
    }
    if(overlay?.type==='query') {
      u.alpha.value=v.fade
      u.tint.value=ground
      renderer.render(veil,camera)
    }
    if(shape) {
      u.tint.value=magenta;u.secondary.value=light
      u.clock.value=seconds
      u.stroke.value[0]=overlay?.type==='route'?v.width:v.roadWidth
      u.stroke.value[1]=cinematic?v.halo:0
      u.stroke.value[3]=flow?v.flow:0
      renderer.render(shape,camera)
    }
    return playing || flow
  }
  return {draw,dispose() {
    for(const m of materials.values()) m.dispose()
    veil.geometry.dispose()
    u.travel.value?.dispose()
    shape?.geometry.dispose()
    traffic?.geometry.dispose()
  }}
}
