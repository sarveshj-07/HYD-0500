// MapLibre writes sRGB bytes. Raw materials write matching display values
// directly, bypassing Three's normal linear-light to display conversion.
export const rgb=(hex:string)=>[1,3,5].map(i=>parseInt(hex.slice(i,i+2),16)/255)
export const uniform=<T>(value:T)=>({value})
export function fade(stops:readonly [number,number],x:number) {
  const k=Math.max(0,Math.min(1,(x-stops[0])/(stops[1]-stops[0])))
  return k*k*(3-2*k)
}
