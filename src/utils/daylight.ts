import {getPosition} from 'suncalc'
import {analysis} from '../config.mjs'
import type {Solar} from '../core/analysis'

const {sun,simulation}=analysis
const minuteMs=60000
const dayMs=1440*minuteMs

export function localMinute(now=Date.now()) {
  return Math.floor(now/minuteMs+sun.zoneMinutes)%1440
}
export function density(minutes:number) {
  let value:number=simulation.base
  for(const [hour,width,height] of simulation.peaks) {
    const dt=Math.abs(minutes/60-hour)
    value+=height*Math.exp(-0.5*(Math.min(dt,24-dt)/width)**2)
  }
  return Math.min(value,1)
}
export function sunlight(minutes:number,now=Date.now()):Solar {
  // Get the current calendar day in India regardless of browser time zone,
  // then convert the chosen local minute back to an absolute instant.
  const midnight=Math.floor((now+sun.zoneMinutes*minuteMs)/dayMs)*dayMs
  const date=new Date(midnight+(minutes-sun.zoneMinutes)*minuteMs)
  const {altitude,azimuth}=getPosition(date,sun.latitude,sun.longitude)
  const [low,high]=sun.twilight
  const t=Math.max(0,Math.min(1,(altitude-low)/(high-low)))
  return {minutes,altitude,azimuth,day:t*t*(3-2*t),density:density(minutes)}
}
