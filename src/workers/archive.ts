import {Protocol} from 'pmtiles'
import type {Reply, Request} from './messages'

const protocol = new Protocol()
const warm = new Map<string,ReturnType<typeof protocol.tilev4>>()
const active = new Map<number, AbortController>()
const send = (message:Reply, transfer:Transferable[] = []) => self.postMessage(message, {transfer})

self.onmessage = async ({data: request}:MessageEvent<Request>) => {
  if ('warm' in request) {
    warm.clear()
    for (const url of request.warm) {
      const read=protocol.tilev4({url,type:'arrayBuffer'},new AbortController())
      warm.set(url,read)
      // On a failed prefetch the normal request can still retry.
      void read.catch(()=>warm.delete(url))
    }
    return
  }
  const {id} = request
  if ('cancel' in request) {
    active.get(id)?.abort()
    return
  }
  const controller = new AbortController()
  active.set(id,controller)
  try {
    const cached=warm.get(request.url)
    warm.delete(request.url)
    const {data} = await (cached ?? protocol.tilev4({
      url:request.url, type:request.header ? 'json' : 'arrayBuffer'
    },controller))
    // Transfer ownership once. The worker retains directory indexes, never individual MVT payloads.
    if (!controller.signal.aborted) send({id,data},data instanceof Uint8Array ? [data.buffer] : [])
  } catch (error) {
    if (!controller.signal.aborted) send({id,error:String(error)})
  } finally {
    active.delete(id)
  }
}
