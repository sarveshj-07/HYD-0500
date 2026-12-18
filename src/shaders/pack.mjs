import {mkdirSync, readFileSync, readdirSync, writeFileSync} from 'node:fs'
import {basename, resolve} from 'node:path'

// The pinned MapLibre package includes its own minified shader modules. Pack the exact
// GLSL strings into one cacheable asset, without shipping source code as executable JS.
export function shaderAssets() {
  const dir = resolve('node_modules/maplibre-gl/src/shaders/glsl')
  const shaders = {}
  for (const name of readdirSync(dir).sort().filter(name => name.endsWith('.glsl.g.ts'))) {
    const source = readFileSync(resolve(dir,name),'utf8')
    const glsl = source.match(/export default '([^']+)';/u)?.[1]
    if (!glsl || /\\[^n]/.test(glsl)) throw Error('Check MapLibre GLSL format for '+name)
    shaders[name] = glsl.replaceAll('\\n','\n')
  }
  mkdirSync('work',{recursive:true})
  writeFileSync('work/maplibre.glsl.json',JSON.stringify(shaders))
  return {
    name:'hyd-maplibre-shaders',
    apply:'build',
    enforce:'pre',
    transform(_,id) {
      if (id.includes('/maplibre-gl/src/shaders/glsl/') && id.endsWith('.glsl.g.ts')) {
        const name = basename(id)
        if (!shaders[name]) throw Error('Missing shader '+name)
        return `import pack from "/src/shaders/library.ts"; export default pack[${JSON.stringify(name)}]`
      }
    }
  }
}
