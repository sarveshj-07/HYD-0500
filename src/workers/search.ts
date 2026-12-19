import {indexPlaces,search} from '../utils/search'

async function load() {
  const response=await fetch(new URL('../../data/search.bin',import.meta.url))
  if(!response.ok || !response.body) throw Error('Place names unavailable')
  return indexPlaces(await new Response(response.body.pipeThrough(new DecompressionStream('gzip'))).json())
}
const index=load()
self.onmessage=async({data:query}:MessageEvent<string>)=>{
  try {self.postMessage({query,items:search(await index,query)})}
  catch {self.postMessage({query,items:[],error:true})}
}
