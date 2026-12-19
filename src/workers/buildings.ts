import {hud} from '../config.mjs'
import {PMTiles} from 'pmtiles'
import {buildTile,type Tile,type Payload} from './footprints'

export type Request={init:string}|{key:string,tile:Tile}|{cancel:string}
export type Result={key:string,payload:Payload}|{key:string,error:string}
let archive:PMTiles
const pending=new Map<string,AbortController>()
self.onmessage=async({data}:MessageEvent<Request>)=>{
  if('init' in data) {archive=new PMTiles(data.init); return}
  if('cancel' in data) {
    pending.get(data.cancel)?.abort()
    return
  }
  const {key,tile}=data
  const controller=new AbortController()
  pending.set(key,controller)
  try {
    const entry=await archive.getZxy(tile.z,tile.x,tile.y,AbortSignal.any([controller.signal,AbortSignal.timeout(hud.requestMs)]))
    if(controller.signal.aborted) return
    const payload=buildTile(tile,new Uint8Array(entry?.data??new ArrayBuffer(0)))
    self.postMessage({key,payload} satisfies Result,{transfer:[payload.vertices.buffer,payload.indices.buffer,payload.bounds.buffer]})
  } catch(error) {
    if(!controller.signal.aborted) self.postMessage({key,error:String(error)} satisfies Result)
  } finally {
    if(pending.get(key)===controller) pending.delete(key)
  }
}
