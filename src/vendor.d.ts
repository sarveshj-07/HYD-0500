// Narrow surface used by HYD, pinned to Three r187. Three ships JavaScript, so
// keep this contract local without bringing in a separate type package.
declare module 'three' {
  export class Vector2 {
    constructor(x:number,y:number)
    x:number
    y:number
    clone():Vector2
    lerp(other:Vector2,t:number):Vector2
  }
  export const ShapeUtils:{area(ring:Vector2[]):number,triangulateShape(ring:Vector2[],holes:Vector2[][]):number[][]}
  export const DynamicDrawUsage:number, BackSide:number, DoubleSide:number, GLSL3:string
  export class Matrix4 {
    elements:number[]
    fromArray(data:ArrayLike<number>):this
    makeScale(x:number,y:number,z:number):this
    setPosition(x:number,y:number,z:number):this
    multiply(other:Matrix4):this
  }
  export class Vector3 {set(x:number,y:number,z:number):this}
  export class Box3 {min:Vector3;max:Vector3}
  export class Frustum {
    setFromProjectionMatrix(matrix:Matrix4):this
    intersectsBox(bounds:Box3):boolean
  }
  export class Camera {projectionMatrix:Matrix4}
  export class BufferAttribute {constructor(array:Float32Array|Uint16Array|Uint32Array,size:number)
    array:Float32Array|Uint16Array|Uint32Array
    setUsage(value:number):this
    needsUpdate:boolean
    clearUpdateRanges():void
    addUpdateRange(start:number,count:number):void
  }
  export class InterleavedBuffer {constructor(array:Float32Array,stride:number)
    setUsage(value:number):this
    needsUpdate:boolean
    clearUpdateRanges():void
    addUpdateRange(start:number,count:number):void
  }
  export class InterleavedBufferAttribute {constructor(data:InterleavedBuffer,size:number,offset:number);data:InterleavedBuffer}
  export class BufferGeometry {
    drawRange:{start:number,count:number}
    getAttribute(name:string):BufferAttribute|InterleavedBufferAttribute
    setAttribute(name:string,data:BufferAttribute|InterleavedBufferAttribute):this
    setDrawRange(start:number,count:number):void
    setIndex(index:BufferAttribute|number[]):this
    dispose():void
  }
  export class InstancedBufferGeometry extends BufferGeometry {instanceCount:number}
  export class InstancedInterleavedBuffer extends InterleavedBuffer {}
  export const RedFormat:number,LinearFilter:number
  export class DataTexture {
    constructor(data:Uint8Array,width:number,height:number,format:number)
    minFilter:number
    magFilter:number
    needsUpdate:boolean
    dispose():void
  }
  export class FramebufferTexture {
    constructor(width:number,height:number)
    image:{width:number,height:number}
    dispose():void
  }
  export class RawShaderMaterial {
    constructor(parameters:{
      vertexShader:string, fragmentShader:string, glslVersion:string, defines:Record<string,number>,
      uniforms:Record<string,{value:unknown}>,side:number,transparent:boolean,forceSinglePass:boolean,
      depthTest:boolean,depthWrite:boolean
    })
    dispose():void
  }
  export class Mesh {
    constructor(geometry:BufferGeometry,material:RawShaderMaterial)
    geometry:BufferGeometry
    material:RawShaderMaterial
    frustumCulled:boolean
  }
  export class WebGLRenderer {
    constructor(parameters:{canvas:HTMLCanvasElement,context:WebGL2RenderingContext})
    autoClear:boolean
    sortObjects:boolean
    render(mesh:Mesh,camera:Camera):void
    resetState():void
    copyFramebufferToTexture(texture:FramebufferTexture):void
    dispose():void
  }
}
