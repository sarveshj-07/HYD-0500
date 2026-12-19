import {timing} from '../core/telemetry'
import type {Place} from '../core/features'
import {human} from '../core/features'
import {hud,interaction} from '../config.mjs'
import bookmarks from '../../data/bookmarks.json'
import {element,setDrawer} from './shell'

export function setupSearch(fly:(place:Place)=>void,signal:AbortSignal) {
  const input=element<HTMLInputElement>('search'),panel=element('results'),list=element('choices')
  const heading=element('result-title'),saved=element('bookmarks'),container=element('finder')
  const clear=element('clear-query')
  let sent=0,queued=false,timer=0,deadline=0,cursor=-1,items:Place[]=[],worker:Worker|undefined
  input.maxLength=interaction.search.maxLength
  function close(){
    queued=false
    clearTimeout(timer);clearTimeout(deadline)
    panel.hidden=true
    input.setAttribute('aria-expanded','false')
    saved.setAttribute('aria-expanded','false')
    input.removeAttribute('aria-activedescendant')
  }
  function choose(i:number) {
    const place=items[i]
    if(!place) return
    input.value=''
    clear.hidden=true
    close()
    input.blur()
    fly(place)
  }
  function mark(i:number) {
    if(!items.length) return
    list.children[cursor]?.setAttribute('aria-selected','false')
    cursor=(i+items.length)%items.length
    const row=list.children[cursor]!
    row.setAttribute('aria-selected','true')
    input.setAttribute('aria-activedescendant',row.id)
    row.scrollIntoView({block:'nearest'})
  }
  function show(rows:Place[],title:string) {
    cursor=-1
    items=rows
    input.removeAttribute('aria-activedescendant')
    list.replaceChildren(...items.map(({name,kind},i)=>{
      const row=document.createElement('li')
      row.setAttribute('role','option')
      row.setAttribute('aria-selected','false')
      row.id='place-'+i
      const label=document.createElement('span'),type=document.createElement('small')
      label.textContent=name
      type.textContent=human(kind)
      row.innerHTML='<svg class="icon" aria-hidden="true"><use href="#'+(input.value?'pin':'saved')+'"/></svg>'
      row.append(label,type)
      row.onclick=()=>choose(i)
      return row
    }))
    heading.textContent=title
    list.scrollTop=0
  }
  function failed(){
    clearTimeout(deadline)
    worker?.terminate()
    worker=undefined
    if(!panel.hidden && input.value.trim()) show([],'Search unavailable. Type again to retry or use bookmarks.')
  }
  function open() {
    setDrawer()
    const text=input.value.trim()
    panel.hidden=false
    input.setAttribute('aria-expanded','true')
    saved.setAttribute('aria-expanded',String(!text))
    clear.hidden=!input.value
    queued=false
    clearTimeout(timer);clearTimeout(deadline)
    if(!text) return show(bookmarks as Place[],'Bookmarks')
    show([],'Searching…')
    timer=window.setTimeout(()=>{
      if(!worker) {
        try {worker=new Worker(new URL('../workers/search.ts',import.meta.url),{type:'module',name:'hyd-search'})}
        catch {failed();return}
        worker.onerror=failed
        worker.onmessage=({data}:{data:{query:string,items:Place[],error?:boolean}})=>{
          if(input.value.trim()!==data.query || panel.hidden) return
          timing('Search',performance.now()-sent)
          clearTimeout(deadline)
          if(data.error) return failed()
          show(data.items,data.items.length?'Search results':'No matches in Hyderabad')
          if(queued) choose(0)
        }
      }
      deadline=window.setTimeout(failed,hud.requestMs)
      sent=performance.now()
      worker.postMessage(text)
    },interaction.search.delay)
  }
  function focus(savedOnly=false) {
    if(savedOnly) input.value=''
    input.focus()
    input.select()
    open()
  }
  input.oninput=input.onfocus=open
  input.onclick=()=>{if(panel.hidden) open()}
  clear.onclick=()=>focus(true)
  saved.onclick=()=>{if(!panel.hidden && !input.value) close();else focus(true)}
  input.onkeydown=e=>{
    if(e.isComposing) return
    if(e.key==='Escape') {
      close()
      input.blur()
    } else if(e.key==='Enter') {
      if(!items.length && input.value.trim()) queued=true
      else choose(Math.max(cursor,0))
    }
    else if(e.key==='ArrowDown' || e.key==='ArrowUp') {
      if(panel.hidden) open()
      mark(e.key==='ArrowDown'?cursor+1:cursor===-1?items.length-1:cursor-1)
    } else if(cursor>=0 && ['Home','End'].includes(e.key)) mark(e.key==='Home'?0:items.length-1)
    else return
    e.preventDefault()
    e.stopPropagation()
  }
  function outside(e:Event) {if(!container.contains(e.target as Node)) close()}
  document.addEventListener('pointerdown',outside,{signal})
  document.addEventListener('focusin',outside,{signal})
  document.addEventListener('keydown',e=>{if(e.key==='Escape') close()},{signal})
  signal.addEventListener('abort',()=>{clearTimeout(timer);clearTimeout(deadline);worker?.terminate()})
  return {focus,close}
}
