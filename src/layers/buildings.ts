import {timing} from '../core/telemetry'
import type {Map as CityMap} from 'maplibre-gl'
import {Box3,DynamicDrawUsage,BufferAttribute,BufferGeometry,BackSide,Frustum,GLSL3,InterleavedBuffer,
  InterleavedBufferAttribute,Mesh,RawShaderMaterial,type Camera,type WebGLRenderer} from 'three'
import {candidates,intersection} from '../utils/spatial.mjs'
import type {Feature,Ray} from '../core/features'
import shadowVertex from '../shaders/visual/shadow.vert?raw'
import shadowFragment from '../shaders/visual/shadow.frag?raw'
import type {Solar} from '../core/analysis'
import {analysis,building,interaction,detail,palette,zoom} from '../config.mjs'
import {metresPerWorld,origin,project,geographic} from '../utils/space.mjs'
import type {Request,Result} from '../workers/buildings'
import type {Tile,Payload} from '../workers/footprints'
import vertexShader from '../shaders/visual/building.vert?raw'
import fragmentShader from '../shaders/visual/building.frag?raw'
import {fade,rgb,uniform} from './shader'

const cfg=detail.blocks
type Job={key:string,tile:Tile,distance:number}
type Cached={data:Payload,mesh?:Mesh,bytes:number,indices:BufferAttribute,triangles:number,footprints:number,maxHeight:number}
export type Metrics={bytes:number,tiles:number,footprints:number,triangles:number,drawCalls:number,waiting:number,lod:string}
export function buildingTiles(map:CityMap,camera:Camera,failed:()=>void) {
  const light=analysis.sun
  const u={
    sunlight:uniform([0,0,1]),shadowVector:uniform([0,0]),darkness:uniform(0),shadowColor:uniform(rgb(palette.shadow)),
    accent:uniform(rgb(palette.selected)),tintStrength:uniform(0),opacity:uniform(1),
    low:uniform(rgb(palette.blockLow)),middle:uniform(rgb(palette.blockMid)),high:uniform(rgb(palette.blockHigh)),
    stops:uniform([...cfg.ramp]),windowColor:uniform(rgb(palette.window)),seed:uniform([...cfg.seed]),
    shade:uniform([cfg.wallAmbient,cfg.wallLight,cfg.baseShade,cfg.roofGain]),
    style:uniform([1,1,cfg.trimWidth,cfg.trimGain]),glass:uniform([cfg.lightGain,cfg.litFraction,cfg.softness,0]),
    finish:uniform([cfg.trimPixels,cfg.roofVariation]),
    margin:uniform([...cfg.margin]),moduleSize:uniform([cfg.pane,building.floorMetres]),distanceFade:uniform([...cfg.windowFade])
  }
  const material=new RawShaderMaterial({vertexShader,fragmentShader,uniforms:u,defines:{},
    // The south-positive Mercator Y axis flips MVT triangle winding.
    side:BackSide,glslVersion:GLSL3,depthTest:true,depthWrite:true,transparent:true,forceSinglePass:true})
  const shadows=new RawShaderMaterial({vertexShader:shadowVertex,fragmentShader:shadowFragment,uniforms:u,defines:{},
    side:BackSide,glslVersion:GLSL3,depthTest:false,depthWrite:false,transparent:true,forceSinglePass:true})
  const cache=new Map<string,Cached>(),wanted=new Set<string>(),inFlight=new Map<string,number>()
  // Some edge tiles intersect the assumed 220 m prism, then fall outside
  // when real heights arrive. Remember the rejected keys for this camera
  // so each new worker result cannot request the same empty tiles again.
  const outside=new Set<string>()
  const frustum=new Frustum(),box=new Box3()
  const stats:Metrics={bytes:0,tiles:0,footprints:0,triangles:0,drawCalls:0,waiting:0,lod:'Off'}
  let worker:Worker|undefined,bytes=0,jobs:Job[]=[],dirty=true,broken=false
  const send=(request:Request)=>worker!.postMessage(request)
  const changed=()=>{dirty=true;outside.clear()}
  map.on('move',changed)
  function cacheEntry(data:Payload) {
    const {vertices,indices,footprints,maxHeight}=data
    // Preserve source indices for picking. Repack only the visible triangles
    // into one reusable draw buffer per tile when the camera changes.
    const draw=new BufferAttribute(vertices.length/7<=65536?new Uint16Array(indices.length):new Uint32Array(indices.length),1)
    draw.setUsage(DynamicDrawUsage)
    const entry:Cached={data,indices:draw,triangles:0,footprints:0,maxHeight,
      bytes:vertices.byteLength+indices.byteLength+data.bounds.byteLength+draw.array.byteLength+footprints*interaction.indexBytesPerRecord}
    if(indices.length) {
      const array=new InterleavedBuffer(vertices,7)
      const geometry=new BufferGeometry().setIndex(draw)
        .setAttribute('position',new InterleavedBufferAttribute(array,3,0))
        .setAttribute('facade',new InterleavedBufferAttribute(array,4,3))
      entry.mesh=new Mesh(geometry,material)
      // Visibility is computed against the actual tile bounds before scheduling.
      entry.mesh.frustumCulled=false
    }
    return entry
  }
  function prune() {
    for(const [key,tile] of cache) {
      if(wanted.has(key)) continue
      cache.delete(key)
      bytes-=tile.bytes
      tile.mesh?.geometry.dispose()
    }
  }
  function fail(error:unknown) {
    console.error('Building tiles unavailable',error)
    broken=true
    worker?.terminate()
    worker=undefined
    inFlight.clear()
    failed()
    map.triggerRepaint()
  }
  function receive({data}:MessageEvent<Result>) {
    const started=inFlight.get(data.key)
    if(started===undefined) return
    timing('Building',performance.now()-started)
    inFlight.delete(data.key)
    if('error' in data) {fail(data.error);return}
    if(wanted.has(data.key) && !cache.has(data.key)) {
      const tile=cacheEntry(data.payload)
      cache.set(data.key,tile)
      dirty=true
      bytes+=tile.bytes
      map.triggerRepaint()
    }
    pump()
  }
  function pump() {
    if(broken || !jobs.length) return
    if(!worker) {
      worker=new Worker(new URL('../workers/buildings.ts',import.meta.url),{type:'module',name:'hyd-buildings'})
      worker.onmessage=receive
      worker.onerror=e=>fail(e.message)
      send({init:new URL(cfg.archive,document.baseURI).href})
    }
    while(jobs.length && inFlight.size<cfg.concurrent) {
      const {key,tile}=jobs.pop()!
      inFlight.set(key,performance.now())
      send({key,tile})
    }
  }
  function cover(z:number,active:boolean) {
    wanted.clear()
    jobs.length=0
    if(active) {
      frustum.setFromProjectionMatrix(camera.projectionMatrix)
      const view=map.getBounds(),n=2**z,span=metresPerWorld/n
      const [west,north]=project(view.getNorthWest().toArray())
      const [east,south]=project(view.getSouthEast().toArray())
      const [cx,cy]=project(map.getCenter().toArray())
      const pad=cfg.maxHeight*Math.tan(map.getPitch()*Math.PI/180)
      // Invert the local-metre transform to find the conservative XYZ cover.
      // Test the entire vertical prism to retain towers with offscreen bases.
      const x0=Math.floor((west-pad)/span+origin[0]!*n),x1=Math.floor((east+pad)/span+origin[0]!*n)
      const y0=Math.floor((north-pad)/span+origin[1]!*n),y1=Math.floor((south+pad)/span+origin[1]!*n)
      for(let x=x0;x<=x1;x++) for(let y=y0;y<=y1;y++) {
        const key=z+'/'+x+'/'+y,entry=cache.get(key)
        if(outside.has(key)) continue
        const left=(x-origin[0]!*n)*span,top=(y-origin[1]!*n)*span
        box.min.set(left,top,0)
        box.max.set(left+span,top+span,entry?.maxHeight??cfg.maxHeight)
        if(!frustum.intersectsBox(box)) {if(entry) outside.add(key);continue}
        wanted.add(key)
        if(!entry && !inFlight.has(key)) jobs.push({key,tile:{x,y,z},distance:(left+span/2-cx)**2+(top+span/2-cy)**2})
      }
      jobs.sort((a,b)=>b.distance-a.distance)
    }
    for(const key of inFlight.keys()) if(!wanted.has(key)) {
      send({cancel:key})
      inFlight.delete(key)
    }
    prune()
    pump()
  }
  function cull(entry:Cached,sx:number,sy:number) {
    if(!entry.mesh) return
    const {indices,records,bounds}=entry.data
    const draw=entry.indices
    let end=0,visible=0,changed=false
    for(let i=0;i<records.length;i++) {
      const record=records[i]!,k=i*5,h=bounds[k+4]!
      // The conservative prism includes the facade and its ground shadow.
      box.min.set(bounds[k]!+Math.min(0,h*sx),bounds[k+1]!+Math.min(0,h*sy),0)
      box.max.set(bounds[k+2]!+Math.max(0,h*sx),bounds[k+3]!+Math.max(0,h*sy),h)
      if(!frustum.intersectsBox(box)) {record.offset=-1;continue}
      if(record.offset!==end) {
        record.offset=end
        changed=true
        for(let j=0;j<record.count;j++) draw.array[end+j]=indices[record.first+j]!
      }
      end+=record.count
      visible++
    }
    entry.triangles=end/3
    entry.footprints=visible
    entry.mesh.geometry.setDrawRange(0,end)
    if(changed) {
      draw.clearUpdateRanges()
      draw.addUpdateRange(0,end)
      draw.needsUpdate=true
    }
  }
  let wasActive=false,lastX=0,lastY=0
  function pick(ray:Ray) {
    let best:Feature|undefined
    for(const key of wanted) {
      const data=cache.get(key)?.data
      if(!data?.footprints) continue
      for(const i of candidates(data.grid,interaction.cell,ray,Math.min(data.maxHeight,ray.ceiling))) {
        const record=data.records[i]!
        const z=intersection(data,record,ray)
        if(z>=0 && (!best || z>best.z)) best={kind:'building',id:record.id,tags:record.tags,
          center:geographic(ray.x+z*ray.dx,ray.y+z*ray.dy),z}
      }
    }
    return best
  }
  function draw(renderer:WebGLRenderer,opacity:number,night:number,solar:Solar,highlights:Set<number>,shading:boolean) {
    const enabled=opacity>0
    u.opacity.value=opacity
    const level=map.getZoom(),z=Math.min(zoom.max,Math.floor(level))
    const active=enabled && !broken && z>=zoom.building
    const refresh=dirty || active!==wasActive
    if(refresh) {
      cover(z,active)
      wasActive=active
      dirty=false
    }
    stats.bytes=bytes
    stats.lod=active?(z>=cfg.near?'Footprints':'Boxes'):'Off'
    stats.tiles=stats.drawCalls=stats.triangles=stats.footprints=stats.waiting=0
    if(!active) return
    const [lo,hi]=cfg.districtGain
    u.style.value[0]=lo+(hi-lo)*fade(cfg.districtZoom,level)
    u.style.value[1]=(1-night*(1-cfg.nightGain))*(light.nightAmbient+solar.day*(1-light.nightAmbient))
    u.glass.value[3]=night*fade(cfg.windowZoom,level)
    // SunCalc v2 reports degrees clockwise from north. Mercator Y is south.
    const az=solar.azimuth*Math.PI/180,alt=Math.max(0,solar.altitude)*Math.PI/180
    const sx=Math.sin(az),sy=-Math.cos(az)
    const horizontal=solar.day*Math.cos(alt)
    u.sunlight.value[0]=sx*horizontal
    u.sunlight.value[1]=sy*horizontal
    u.sunlight.value[2]=light.roofAmbient+light.roofSun*Math.sin(alt)
    const shadow=shading && level>=light.shadowZoom && solar.altitude>0
    const slope=shadow?1/Math.tan(Math.max(light.minAltitude,solar.altitude)*Math.PI/180):0
    if(refresh || lastX!==-sx*slope || lastY!==-sy*slope) {
      lastX=-sx*slope
      lastY=-sy*slope
      for(const tile of cache.values()) cull(tile,lastX,lastY)
    }
    if(shadow) {
      u.shadowVector.value[0]=-sx*slope;u.shadowVector.value[1]=-sy*slope
      u.darkness.value=light.shadowAlpha*opacity*Math.min(1,solar.altitude/light.minAltitude)
      // Draw all projections first, keeping the existing shared depth buffer.
      for(const key of wanted) {
        const tile=cache.get(key)
        if(!tile?.mesh || !tile.triangles) continue
        tile.mesh.material=shadows
        renderer.render(tile.mesh,camera)
        tile.mesh.material=material
        stats.drawCalls++
        stats.triangles+=tile.triangles
      }
    }
    for(const key of wanted) {
      const tile=cache.get(key)
      if(!tile) {stats.waiting++;continue}
      stats.tiles++
      if(!tile.mesh || !tile.triangles) continue
      renderer.render(tile.mesh,camera)
      stats.drawCalls++
      stats.footprints+=tile.footprints
      stats.triangles+=tile.triangles
      // Reuse the resident mesh. Only the matching index ranges are resubmitted.
      for(const id of highlights) {
        const ranges=tile.data.byId.get(id)
        if(!ranges) continue
        u.tintStrength.value=interaction.buildingTint
        for(const {offset:first,count} of ranges) {
          if(first<0) continue
          tile.mesh.geometry.setDrawRange(first,count)
          renderer.render(tile.mesh,camera)
          stats.drawCalls++
          stats.triangles+=count/3
        }
        tile.mesh.geometry.setDrawRange(0,tile.triangles*3)
        u.tintStrength.value=0
      }
    }
  }
  return {draw,pick,stats,dispose() {
    map.off('move',changed)
    worker?.terminate()
    for(const entry of cache.values()) entry.mesh?.geometry.dispose()
    cache.clear()
    outside.clear()
    shadows.dispose()
    material.dispose()
  }}
}
