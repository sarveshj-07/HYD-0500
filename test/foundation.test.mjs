import assert from 'node:assert/strict'
import test from 'node:test'
import {readFileSync} from 'node:fs'
import {bbox, camera, palette, style, zoom} from '../src/config.mjs'

function luminance(color) {
  const [r,g,b]=color.slice(1).match(/../g).map(hex=>{
    const c=parseInt(hex,16)/255
    return c<=0.04045 ? c/12.92 : ((c+0.055)/1.055)**2.4
  })
  return 0.2126*r+0.7152*g+0.0722*b
}

test('road widths and luminance decrease with class at every zoom stop',()=>{
  const classes=new Set()
  for(const [i,road] of style.roads.entries()) {
    assert.equal(road.width.length,style.zooms.length)
    for(const kind of road.kinds) {
      assert(!classes.has(kind))
      classes.add(kind)
    }
    if (!i) continue
    const higher=style.roads[i-1]
    assert(higher.width.every((w,j)=>w>road.width[j]))
    assert(luminance(palette[higher.name])*higher.opacity>luminance(palette[road.name])*road.opacity)
  }
  assert(classes.has('residential') && classes.has('trunk'))
})

test('shell and map labels meet AA text contrast against their surfaces',()=>{
  for(const [foreground,background] of [['text','bar'],['quiet','bar'],['text','surface'],['quiet','surface'],
    ['waterText','water'],['parkText','park'],['text','ground']]) {
    assert((luminance(palette[foreground])+0.05)/(luminance(palette[background])+0.05)>=4.5,foreground)
  }
  assert(style.labels.small>=12)
})

test('camera and label anchors are inside the Hyderabad archive',()=>{
  const inside=([x,y])=>bbox[0]<=x && x<=bbox[2] && bbox[1]<=y && y<=bbox[3]
  for(const x of [camera.longitude,camera.compactLongitude]) assert(inside([x,camera.latitude]))
  assert(camera.zoom>=zoom.min && camera.zoom<=zoom.max)
  const {features}=JSON.parse(readFileSync('data/areas.geojson','utf8'))
  assert.equal(features.filter(f=>f.properties.name==='Hussain Sagar').length,1)
  assert.equal(new Set(features.map(f=>f.id)).size,features.length)
  assert(features.every(f=>f.geometry.type==='Point' && inside(f.geometry.coordinates)))
})
