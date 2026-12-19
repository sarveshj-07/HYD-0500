import {Cursor} from './protobuf.mjs'
import type {Attributes} from '../core/features'

const decoder=new TextDecoder()
function value(bytes:Uint8Array) {
  const cursor=new Cursor(bytes)
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.length)
  switch(cursor.number()>>3) {
    case 1: return decoder.decode(cursor.block())
    case 2: return view.getFloat32(cursor.pos,true)
    case 3: return view.getFloat64(cursor.pos,true)
    case 4: case 5: return cursor.number()
    case 6: {const n=cursor.number();return n%2?-(n+1)/2:n/2}
    case 7: return Boolean(cursor.number())
    default:throw Error('Invalid MVT attribute')
  }
}

// A shared link carries only a numeric ID and coordinates. Read the original
// MVT dictionaries to obtain the name and attributes, including for an
// offscreen selection. Skip decoding geometry when looking up a single ID.
export function* recordsInLayer(bytes:Uint8Array,source:string,wanted?:number) {
  const tile=new Cursor(bytes)
  while(!tile.done) {
    const field=tile.number()
    if(field!==26) {tile.skip(field&7);continue}
    const layer=new Cursor(tile.block())
    let name='',extent=4096
    const keys:string[]=[],values:(string|number|boolean)[]=[],features:Uint8Array[]=[]
    while(!layer.done) {
      const tag=layer.number()
      if(tag===10) {
        name=decoder.decode(layer.block())
        if(name!==source) break
      }
      else if(tag===18) features.push(layer.block())
      else if(tag===26) keys.push(decoder.decode(layer.block()))
      else if(tag===34) values.push(value(layer.block()))
      else if(tag===40) extent=layer.number()
      else layer.skip(tag&7)
    }
    if(name!==source) continue
    for(const bytes of features) {
      const feature=new Cursor(bytes)
      let id=0,path:Uint8Array|undefined,fields:Uint8Array|undefined
      while(!feature.done) {
        const tag=feature.number()
        if(tag===8) {id=feature.number();if(wanted!==undefined && id!==wanted) break}
        else if(tag===18) fields=feature.block()
        else if(tag===34) path=feature.block()
        else feature.skip(tag&7)
      }
      if(!fields || !path || (wanted!==undefined && id!==wanted)) continue
      const attrs:Attributes={}
      const tags=new Cursor(fields)
      while(!tags.done) {
        const key=keys[tags.number()],v=values[tags.number()]
        if(key===undefined || v===undefined) throw Error('Missing MVT attribute')
        attrs[key]=v
      }
      yield {id,attrs,path,extent}
    }
  }
}
