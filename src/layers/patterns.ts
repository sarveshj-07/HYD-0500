import type {Map as CityMap} from 'maplibre-gl'
import {palette,style} from '../config.mjs'

// Native park pattern and area icons stay crisp above the custom layers.
export function addPatterns(map:CityMap) {
  function image(id:string,size:number,draw:(ctx:CanvasRenderingContext2D)=>void) {
    const canvas=document.createElement('canvas')
    const ratio=2
    canvas.width=canvas.height=size*ratio
    const ctx=canvas.getContext('2d')!
    ctx.scale(ratio,ratio)
    draw(ctx)
    map.addImage(id,ctx.getImageData(0,0,canvas.width,canvas.height),{pixelRatio:ratio})
  }
  const size=style.textureTile
  image('tree-cover',size,ctx=>{
    ctx.fillStyle=palette.park
    ctx.fillRect(0,0,size,size)
    ctx.fillStyle=palette.parkEdge
    ctx.globalAlpha=style.parkAlphaDots
    for (let y=2;y<size;y+=4) for(let x=y%8;x<size;x+=8) ctx.fillRect(x,y,1.6,1.6)
  })
  image('trees',24,ctx=>{
    ctx.strokeStyle=palette.parkText
    ctx.lineWidth=1.5
    ctx.lineJoin='round'
    ctx.beginPath()
    ctx.moveTo(12,4)
    for (const [x,y] of [[18,12],[15,12],[20,18],[4,18],[9,12],[6,12]] as const) ctx.lineTo(x,y)
    ctx.closePath()
    ctx.moveTo(12,18)
    ctx.lineTo(12,22)
    ctx.stroke()
  })
  image('waves',24,ctx=>{
    ctx.strokeStyle=palette.waterText
    ctx.lineWidth=1.55
    ctx.lineCap='round'
    ctx.beginPath()
    for (const y of [7,12,17]) {
      ctx.moveTo(2,y)
      for (const x of [2,12]) ctx.bezierCurveTo(x+3,y-5,x+7,y+5,x+10,y)
    }
    ctx.stroke()
  })
}
