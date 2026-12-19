// While the loading screen is present, the production MapLibre transform
// queues link diagnostics and location lookups here. A zero-timeout fence
// poll yields to the browser instead of blocking JS behind earlier GL work.
// Only expose a map frame after every required program is ready.
type StartupCanvas=HTMLCanvasElement & {hydLinks?:(()=>void)[]}
export function compileQueue(canvas:StartupCanvas,signal:AbortSignal) {
  const gl=canvas.getContext('webgl2')!
  const jobs:NonNullable<StartupCanvas['hydLinks']>=[]
  let fence:WebGLSync|null=null
  canvas.hydLinks=jobs
  function close() {
    if(fence) gl.deleteSync(fence)
    fence=null
    jobs.length=0
    delete canvas.hydLinks
  }
  signal.addEventListener('abort',close,{once:true})
  let submitted=0
  return {close,waiting() {
    if(!jobs.length) return false
    if(fence) {
      if(gl.clientWaitSync(fence,0,0)===gl.TIMEOUT_EXPIRED) return true
      gl.deleteSync(fence)
      fence=null
      for(const finish of jobs.splice(0,submitted)) finish()
    }
    if(jobs.length) {
      submitted=jobs.length
      fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0)
      if(fence) gl.flush()
      else for(const finish of jobs.splice(0)) finish()
    }
    // Even if the queue just drained, the current frame omitted these draws.
    return true
  }}
}
