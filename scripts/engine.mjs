// Narrow build-time adaptations for the pinned MapLibre source distribution.
// Fail on source drift instead of producing a partially patched renderer.
export function engine() {
  return {
    name:'hyd-gl-scheduling',enforce:'pre',apply:'build',
    transform(code,id) {
      if(id.endsWith('/maplibre-gl/src/ui/map.ts')) {
        for(const dimension of ['width','height']) {
          const target='this._canvas.'+dimension
          const value='Math.floor(pixelRatio * '+dimension+')'
          const assignment=target+' = '+value+';'
          if(!code.includes(assignment)) throw Error('MapLibre canvas sizing changed')
          // Assigning even the same size invalidates the WebGL backing store.
          code=code.replace(assignment,'if ('+target+' !== '+value+') '+assignment)
        }
        return code
      }
      if(id.endsWith('/maplibre-gl/src/webgl/program.ts')) {
        // A successful link requires both stages to compile. Only synchronize
        // on individual stage diagnostics if linking actually fails.
        const checks=[]
        for(const stage of ['fragment','vertex']) {
          const start=code.indexOf('if (!gl.getShaderParameter('+stage+'Shader, gl.COMPILE_STATUS)) {')
          const end=code.indexOf('\n        }',start)+10
          if(start<0 || end<=start) throw Error('MapLibre compiler diagnostics changed')
          checks.push(code.slice(start,end))
          code=code.slice(0,start)+code.slice(end)
        }
        const link='if (!gl.getProgramParameter(this.program, gl.LINK_STATUS)) {'
        if(!code.includes(link)) throw Error('MapLibre linker changed')
        code=code.replace(link,link+'\n'+checks.join('\n'))
        // Queue only the location lookups and link checks on the first paint.
        // Keep normal synchronous behavior after startup and on other canvases.
        const start=code.indexOf(link)
        const end=code.indexOf('\n    }\n\n    draw(',start)
        const guard='if (this.failedToCreate) return;'
        if(end<0 || !code.includes(guard)) throw Error('MapLibre program layout changed')
        return (code.slice(0,start)+`
          const finish=()=>{
            ${code.slice(start,end)}
            this.hydPending=false
          }
          if(gl.canvas.hydLinks) {
            this.hydPending=true
            gl.canvas.hydLinks.push(finish)
          } else finish()
        `+code.slice(end)).replace(guard,'if (this.failedToCreate || this.hydPending) return;')
      }
    }
  }
}
