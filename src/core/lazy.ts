// No worker or WebGL renderer is constructed while evaluating this module.
export const loadMap = () => import('./map')
export const loadThree = () => import('three')
export const openArchiveWorker = () => new Worker(new URL('../workers/archive.ts', import.meta.url), {
  type:'module', name:'hyd-pmtiles'
})
