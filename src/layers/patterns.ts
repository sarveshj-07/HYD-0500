import type {Map as CityMap} from 'maplibre-gl'
import {palette,style} from '../config.mjs'

// Native fill patterns follow the map surface as the camera moves. Drawing a single
// repeat tile keeps the grid out of the road data and costs no per-frame DOM work.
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
  const tile=style.groundTile
  image('ground-grid',tile,ctx=>{
    const mid=tile/2
    ctx.fillStyle=palette.ground
    ctx.fillRect(0,0,tile,tile)
    ctx.fillStyle=palette.grid
    ctx.globalAlpha=style.gridAlpha
    ctx.fillRect(0,mid,tile,1)
    ctx.fillRect(mid,0,1,tile)
    ctx.globalAlpha=style.gridAlpha*2.5
    ctx.fillRect(mid-4,mid,9,1)
    ctx.fillRect(mid,mid-4,1,9)
  })
  const size=style.textureTile
  image('ripples',size,ctx=>{
    ctx.fillStyle=palette.water
    ctx.fillRect(0,0,size,size)
    ctx.strokeStyle=palette.shore
    ctx.globalAlpha=style.waterAlpha
    ctx.lineWidth=0.65
    ctx.beginPath()
    for(let x=-size;x<size;x+=size/2) {
      ctx.moveTo(x,size)
      ctx.lineTo(x+size,0)
    }
    ctx.stroke()
  })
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
