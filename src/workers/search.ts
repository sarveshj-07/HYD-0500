import {indexPlaces,search} from '../utils/search'

async function load() {
  const response=await fetch(new URL('../../data/search.bin',import.meta.url))
  if(!response.ok || !response.body) throw Error('Place names unavailable')
  return indexPlaces(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json())
}
let index:ReturnType<typeof load>|undefined
self.onmessage=async({data:query}:MessageEvent<string>)=>{
  try {index??=load();self.postMessage({query,items:search(await index,query)})}
  catch {index=undefined;self.postMessage({query,items:[],error:true})}
}
