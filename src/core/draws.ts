import type {Map as CityMap} from 'maplibre-gl'

// Opt-in instrumentation covers MapLibre and Three on the shared context.
// Count submitted primitives, including clipping masks, before rasterization.
export function drawCounts(gl:WebGL2RenderingContext,map:CityMap) {
  let drawCalls=0,triangles=0,frame={drawCalls,triangles}
  function submit(mode:number,count:number,instances=1) {
    drawCalls++
    if(mode===gl.TRIANGLES) triangles+=Math.floor(count/3)*instances
    else if(mode===gl.TRIANGLE_STRIP||mode===gl.TRIANGLE_FAN) triangles+=Math.max(0,count-2)*instances
  }
  const {drawArrays,drawElements,drawArraysInstanced,drawElementsInstanced}=gl
  gl.drawArrays=(mode,first,count)=>{
    submit(mode,count);drawArrays.call(gl,mode,first,count)
  }
  gl.drawElements=(mode,count,type,offset)=>{
    submit(mode,count);drawElements.call(gl,mode,count,type,offset)
  }
  gl.drawArraysInstanced=(mode,first,count,n)=>{
    submit(mode,count,n);drawArraysInstanced.call(gl,mode,first,count,n)
  }
  gl.drawElementsInstanced=(mode,count,type,offset,n)=>{
    submit(mode,count,n);drawElementsInstanced.call(gl,mode,count,type,offset,n)
  }
  function close() {
    frame.drawCalls=drawCalls
    frame.triangles=triangles
    drawCalls=triangles=0
  }
  map.on('render',close)
  return {get frame(){return frame},dispose(){
    map.off('render',close)
    Object.assign(gl,{drawArrays,drawElements,drawArraysInstanced,drawElementsInstanced})
  }}
}
