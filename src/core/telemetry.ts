// Single latest value per worker, with no event or history allocation on normal visits.
export const debug=new URLSearchParams(globalThis.location?.search).get('debug')==='1'
export const workers=new Map<string,number>()
export function timing(name:string,ms:number) {
  if(debug) workers.set(name,ms)
}
