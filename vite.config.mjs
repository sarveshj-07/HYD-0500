import {engine} from './scripts/engine.mjs'
import {readFileSync} from 'node:fs'
import {preview,tileDelivery} from './scripts/delivery.mjs'
import {defineConfig} from 'vite'
import {resolve} from 'node:path'
import {shaderAssets} from './src/shaders/pack.mjs'

// MapLibre initializes typed-array views in its base constructor. Its uninitialized
// TypeScript declarations must not overwrite these views in either Vite transform.
const fields={typescript:{removeClassFieldsWithoutInitializer:true},assumptions:{setPublicClassFields:true}}

export default defineConfig(({mode})=>({
  base:'./',
  define:{
    "import.meta.env.HYD_ANALYTICS":JSON.stringify(process.env.VERCEL_ENV==="production"),
    __HYD_ARCHIVES__:JSON.stringify(tileDelivery(mode).paths),
    __HYD_DUPLICATES__:JSON.stringify(JSON.parse(readFileSync('data/platforms.json','utf8')).duplicates)
  },
  oxc:fields,
  optimizeDeps:{rolldownOptions:{transform:fields}},
  resolve:{alias:[{find:/^maplibre-gl$/,replacement:resolve('node_modules/maplibre-gl/src/index.ts')}]},
  plugins:[
    engine(),
    shaderAssets(),
    {
      name:'hyd-map-preload',
      apply:'build',
      // Fetch the two map assets in parallel with the shell. Worker scripts remain on demand.
      transformIndexHtml(_,ctx) {
        const assets=Object.values(ctx.bundle)
        const engine=assets.find(item=>item.type==='chunk' && item.facadeModuleId?.endsWith('/core/map.ts'))
        const glsl=assets.find(item=>item.fileName.endsWith('.json') && item.fileName.includes('maplibre.glsl'))
        return [
          {tag:'link',attrs:{rel:'modulepreload',href:'./'+engine.fileName,crossorigin:true}},
          {tag:'link',attrs:{rel:'preload',href:'./'+glsl.fileName,as:'fetch',crossorigin:true}}
        ]
      }
    },
    {
      name:'hyd-local-archives',
      configurePreviewServer:preview,
      configureServer(server) {
        // Vite's static middleware implements byte ranges. Limit this rewrite to the public dataset.
        server.middlewares.use((request,_,next)=>{
          if (/^\/data\/(?:city\.pmtiles|buildings\.pmtiles|metadata\.json|roads\.bin)$/.test(request.url)) {
            request.url='/dist'+request.url
          }
          next()
        })
      }
    }
  ],
  build:{target:'es2022',license:{fileName:'licenses.md'},manifest:true,chunkSizeWarningLimit:1000,assetsInlineLimit:0},
  worker:{format:'es'}
}))
