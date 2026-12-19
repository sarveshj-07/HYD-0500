import type {Agents} from '../core/analysis'
import {analysis} from '../config.mjs'

const {period}=analysis.simulation
// One reusable instance slot per trip. Segments arrive in departure order
// with a new trip starting at elapsed=0. The shader still interpolates each
// trip every frame, but only its currently active edge reaches the GPU.
export class JourneyPool {
  readonly slots:Float32Array
  private readonly first:Uint32Array
  private readonly current:Int32Array
  private paths=new Float32Array(0) as Float32Array
  count=0
  readonly capacity:number
  constructor(capacity:number) {
    this.capacity=capacity
    this.slots=new Float32Array(capacity*8)
    this.first=new Uint32Array(capacity+1)
    this.current=new Int32Array(capacity)
  }
  assign(agents?:Agents) {
    this.count=0
    this.current.fill(-1)
    if(!agents) {this.paths=new Float32Array(0);return}
    this.paths=agents.paths
    for(let i=0;i<this.paths.length;i+=8) {
      if(this.paths[i+4]===0) this.first[this.count++]=i
    }
    this.first[this.count]=this.paths.length
  }
  update(seconds:number) {
    const data=this.paths
    let dirty=false
    for(let i=0;i<this.count;i++) {
      const start=this.first[i]!,end=this.first[i+1]!
      const phase=(seconds+data[start+6]!)%period
      let k=this.current[i]!
      if(k<0 || data[k+4]!>phase) k=start
      while(k+8<end && data[k+12]!<=phase) k+=8
      if(k===this.current[i]) continue
      dirty=true
      this.current[i]=k
      for(let j=0;j<8;j++) this.slots[i*8+j]=data[k+j]!
    }
    return dirty
  }
}
