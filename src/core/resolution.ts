import {performanceBudget,hud,quality} from '../config.mjs'

export const qualityKey='hyd.quality'
export function preference() {
  try {return localStorage.getItem(qualityKey)??'auto'} catch {return 'auto'}
}
export function levelIndex(mobile:boolean,value:string) {
  const index=quality.levels.findIndex(level=>level.name===value)
  return index<0?(mobile?1:quality.levels.length-1):index
}
export function ratio(mobile:boolean,index:number) {
  const base=Math.min(devicePixelRatio,mobile?hud.mobilePixelRatio:performanceBudget.pixelRatio)
  return base*quality.levels[index]!.scale
}
