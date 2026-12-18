import type {Map as CityMap} from 'maplibre-gl'
import {detail,palette} from '../config.mjs'

// Hand-drawn strokes on a 24-unit grid. All symbols share one high-DPI sheet.
// MapLibre packs the registered subimages into its native symbol atlas.
const paths={
  hospital:'M9 4h6v5h5v6h-5v5H9v-5H4V9h5Z',
  metro:'M4 18V6l8 10 8-10v12',
  train:'M6 6q0-3 6-3t6 3v9q0 2-2 2H8q-2 0-2-2ZM6 11h12M9 14h.1M15 14h.1M9 17l-3 4M15 17l3 4',
  school:'M2 9l10-5 10 5-10 5ZM6 11v6q6 4 12 0v-6M21 10v6',
  tech:'M5 5h14v14H5ZM9 9h6v6H9ZM9 2v3m6-3v3M9 19v3m6-3v3M2 9h3m-3 6h3m14-6h3m-3 6h3',
  temple:'M12 2v3M9 8l3-3 3 3M7 11l5-3 5 3M5 14h14l-7-3ZM6 14v6m12-6v6M10 20v-4h4v4M4 20h16',
  worship:'M4 20h16M6 20v-9l6-6 6 6v9M12 5V2M10 20v-5q2-4 4 0v5',
  landmark:'M3 9l9-6 9 6ZM5 12v5m5-5v5m4-5v5m5-5v5M3 20h18',
  food:'M4 4v6q4 4 8 0V4M8 4v16M19 20V4q-5 3-4 10h4',
  cafe:'M4 8h12v5q0 5-6 5t-6-5ZM16 9h2q6 2 0 5h-2M5 21h12M8 3v2m5-2v2',
  fuel:'M4 20h12M6 20V4h9v16M6 11h9M15 14h2q1 0 1 2t3 1V8l-3-3',
  bus:'M5 6q0-2 2-2h10q2 0 2 2v12H5ZM5 12h14M8 15h.1m8 0h.1M7 18v2m10-2v2',
  pharmacy:'M5 12l7-7a5 5 0 0 1 7 7l-7 7a5 5 0 0 1-7-7ZM8 9l7 7'
}
export type Sprite=keyof typeof paths
export function addAtlas(map:CityMap) {
  const {cell,ratio}=detail.sprite,size=cell*ratio
  const sheet=document.createElement('canvas')
  sheet.width=size*Object.keys(paths).length
  sheet.height=size
  const ctx=sheet.getContext('2d',{willReadFrequently:true})!
  Object.entries(paths).forEach(([key,path],i)=>{
    const transit=['metro','bus','train'].includes(key)
    const ink=transit?palette.rail:palette.poi
    ctx.setTransform(ratio,0,0,ratio,i*size+size/2,size/2)
    ctx.beginPath()
    ctx.arc(0,0,cell/2-2,0,2*Math.PI)
    ctx.fillStyle=palette.bar
    ctx.fill()
    ctx.strokeStyle=palette.ground
    ctx.lineWidth=3
    ctx.stroke()
    ctx.strokeStyle=ink
    ctx.lineWidth=1.2
    ctx.globalAlpha=transit?1:0.69
    ctx.stroke()
    ctx.globalAlpha=1
    ctx.scale(.74,.74)
    ctx.translate(-12,-12)
    ctx.lineWidth=key==='metro'?3.2:2.1
    ctx.lineJoin=ctx.lineCap='round'
    ctx.stroke(new Path2D(path))
    map.addImage('poi-'+key,ctx.getImageData(i*size,0,size,size),{pixelRatio:ratio})
    document.documentElement.style.setProperty('--icon-'+key,100*i/(Object.keys(paths).length-1)+'%')
  })
  document.documentElement.style.setProperty('--poi-atlas','url('+sheet.toDataURL()+')')
}
