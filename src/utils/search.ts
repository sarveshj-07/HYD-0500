import type {Place} from '../core/features'
import {interaction} from '../config.mjs'

const cfg=interaction.search
const normalize=(text:string)=>text.toLowerCase().normalize('NFKD').replace(/\p{M}/gu,'')
  .replace(/[^\p{L}\p{N}]+/gu,' ').trim()
export function indexPlaces(list:Place[]) {
  return list.map(place=>{
    const name=normalize(place.name)
    return {place,name,compact:name.replaceAll(' ',''),words:name.split(' ')}
  })
}

// Bounded edit distance on prefixes. A missing character or adjacent-key
// transposition should still find a name before the user finishes typing it.
function distance(query:string,name:string,bound:number) {
  const end=Math.min(name.length,query.length+bound)
  if(end<query.length-bound) return Infinity
  let prev=Array.from({length:end+1},(_,i)=>i),prior=prev
  for(let i=1;i<=query.length;i++) {
    const next=[i]
    let best=i
    for(let j=1;j<=end;j++) {
      let v=Math.min(prev[j]!+1,next[j-1]!+1,prev[j-1]!+Number(query[i-1]!==name[j-1]))
      if(i>1 && j>1 && query[i-1]===name[j-2] && query[i-2]===name[j-1]) v=Math.min(v,prior[j-2]!+1)
      next.push(v)
      best=Math.min(best,v)
    }
    if(best>bound) return Infinity
    prior=prev
    prev=next
  }
  return Math.min(...prev.slice(query.length-bound))
}
export function search(index:ReturnType<typeof indexPlaces>,text:string) {
  const query=normalize(text.slice(0,cfg.maxLength)).replaceAll(' ','')
  if(!query) return []
  const limit=query.length>=cfg.secondEdit?cfg.edits:1
  const results:{place:Place,score:number}[]=[]
  for(const {place,compact,words} of index) {
    let rank=compact===query?0:compact.startsWith(query)?1:words.some(w=>w.startsWith(query))?2:compact.includes(query)?3:Infinity
    if(rank>1 && query.length>=cfg.minFuzzy) {
      const edits=distance(query,compact,limit)
      // Similar whole names outrank an incidental substring in a long name.
      if(edits<=limit) rank=Math.min(rank,Math.abs(compact.length-query.length)<=limit?1+edits/3:3+edits)
    }
    if(!Number.isFinite(rank)) continue
    const priority=['Area','Lake','Landmark','Park','Tech park','Metro station','Rail station'].indexOf(place.kind)
    results.push({place,score:rank*10000+(priority<0?10:priority)*100+compact.length})
  }
  return results.sort((a,b)=>a.score-b.score || a.place.name.localeCompare(b.place.name)).slice(0,cfg.limit).map(r=>r.place)
}
