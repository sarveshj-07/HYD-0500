import {hud} from '../config.mjs'
import {element} from './shell'

type Notice={node:HTMLElement,timer:number}
const pending=new Map<string,Notice>()

// Keep a single message per operation. Fast tile/worker reads never flash
// a loader, and a delayed completion cannot clear another operation's error.
export function clearStatus(key:string) {
  const previous=pending.get(key)
  if(!previous) return
  clearTimeout(previous.timer)
  previous.node.remove()
  pending.delete(key)
}
export function status(key:string,message:string,kind:'busy'|'error'|'empty'|'ok'='busy') {
  const current=pending.get(key)
  if(current?.node.textContent===message && current.node.className===kind) return
  clearStatus(key)
  const node=document.createElement('div')
  node.className=kind
  node.textContent=message
  const entry={node,timer:0}
  pending.set(key,entry)
  const display=()=>element('feedback').append(node)
  if(kind==='busy') entry.timer=window.setTimeout(display,hud.noticeDelay)
  else {
    display()
    entry.timer=window.setTimeout(()=>clearStatus(key),hud.noticeMs)
  }
}
export function clearFeedback() {
  for(const key of pending.keys()) clearStatus(key)
}
