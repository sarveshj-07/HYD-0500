import url from '../../work/maplibre.glsl.json?url&no-inline'

const response = await fetch(url)
if (!response.ok) throw new Error('The local shader library could not be loaded.')
const pack: Record<string, string> = await response.json()
export default pack
