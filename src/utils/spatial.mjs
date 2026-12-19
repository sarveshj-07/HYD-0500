// City-local uniform grid. Integer keys pair signed cell coordinates without
// allocating a string for each lookup. A tile and its grid are evicted together.
/** @template T
 * @param {Map<number,T[]>} grid @param {number} size
 * @param {number} x0 @param {number} y0 @param {number} x1 @param {number} y1 @param {T} index */
export function insert(grid,size,x0,y0,x1,y1,index) {
  for(let y=Math.floor(y0/size);y<=Math.floor(y1/size);y++)
    for(let x=Math.floor(x0/size);x<=Math.floor(x1/size);x++) {
      const key=65536*y+x
      const list=grid.get(key)
      if(list) list.push(index)
      else grid.set(key,[index])
    }
}

/** @template T
 * @param {Map<number,T[]>} grid @param {number} size
 * @param {ReturnType<typeof screenRay>} ray @param {number} height @param {number} pad */
export function candidates(grid,size,ray,height,pad=0) {
  const {x,y,dx,dy}=ray
  const endX=x+dx*height,endY=y+dy*height
  const found=/** @type {Set<T>} */ (new Set())
  for(let j=Math.floor((Math.min(y,endY)-pad)/size);j<=Math.floor((Math.max(y,endY)+pad)/size);j++)
    for(let i=Math.floor((Math.min(x,endX)-pad)/size);i<=Math.floor((Math.max(x,endX)+pad)/size);i++) {
      const cell=grid.get(65536*j+i)
      if(cell) for(const index of cell) found.add(index)
    }
  return found
}

// Intersect the two homogeneous clip equations X=sW, Y=tW. With Z as
// parameter the local ray is (x+dx*Z, y+dy*Z, Z), even under perspective.
/** @param {ArrayLike<number>} m @param {number} px @param {number} py @param {number} width @param {number} height */
export function screenRay(m,px,py,width,height) {
  const s=2*px/width-1,t=1-2*py/height
  const a=m[0]-s*m[3],b=m[4]-s*m[7],c=m[1]-t*m[3],d=m[5]-t*m[7]
  const r=s*m[15]-m[12],u=t*m[15]-m[13],v=s*m[11]-m[8],w=t*m[11]-m[9]
  const det=a*d-b*c
  const x=(r*d-b*u)/det,y=(a*u-r*c)/det,dx=(v*d-b*w)/det,dy=(a*w-v*c)/det
  const clip=m[3]*x+m[7]*y+m[15],slope=m[3]*dx+m[7]*dy+m[11]
  return {x,y,dx,dy,ceiling:slope<0?-clip/slope:Infinity}
}

// Shear only the candidate triangles along the ray so it passes through
// (0,0). Barycentric interpolation then gives the true wall or roof height.
/** @param {{vertices:Float32Array,indices:Uint32Array}} geometry
 * @param {{first:number,count:number}} range @param {ReturnType<typeof screenRay>} ray */
export function intersection({vertices:v,indices},{first,count},ray) {
  const {x,y,dx,dy,ceiling}=ray
  let best=-Infinity
  for(let i=first;i<first+count;i+=3) {
    const a=indices[i]*7,b=indices[i+1]*7,c=indices[i+2]*7
    const za=v[a+2],zb=v[b+2],zc=v[c+2]
    const ax=v[a]-x-za*dx,ay=v[a+1]-y-za*dy
    const bx=v[b]-x-zb*dx,by=v[b+1]-y-zb*dy
    const cx=v[c]-x-zc*dx,cy=v[c+1]-y-zc*dy
    const u=bx*cy-by*cx,w=ax*by-ay*bx,t=cx*ay-cy*ax
    if(Math.min(u,w,t)<0 && Math.max(u,w,t)>0) continue
    const z=(u*za+t*zb+w*zc)/(u+t+w)
    if(z>best && z<ceiling) best=z
  }
  return best
}
