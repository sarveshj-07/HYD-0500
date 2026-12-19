precision highp float;
in vec2 position;
uniform vec2 viewport;
uniform mat4 projectionMatrix;
uniform float clock;
uniform vec4 stroke; // stroke radius, halo, dot radius, flow speed
uniform vec4 body;   // car length and width, person radius, journey period
uniform float fadeTime;
out vec2 local;
flat out vec4 parameters;
#if defined(DOTS)
in vec2 center;
#elif !defined(VEIL)
in vec4 segment;
#ifdef AGENTS
in vec4 timing;
#else
in vec2 metric;
#endif
#endif
void main(){
  local=position;
  parameters=vec4(0.);
#ifdef VEIL
  gl_Position=vec4(position,0.,1.);
#else
  vec2 origin;
#ifdef DOTS
  vec4 point=projectionMatrix*vec4(center,0.,1.);
  if(point.w<=0.) {gl_Position=vec4(2.);return;}
  origin=point.xy/point.w+2.*position*stroke.z/viewport;
#else
  vec4 a=projectionMatrix*vec4(segment.xy,0.,1.);
  vec4 b=projectionMatrix*vec4(segment.zw,0.,1.);
  if(min(a.w,b.w)<=0.) {gl_Position=vec4(2.,2.,2.,1.);return;}
  // Extrude instanced quads in CSS pixels so thin paths and simulated
  // vehicles remain legible at oblique camera angles.
  vec2 delta=.5*viewport*(b.xy/b.w-a.xy/a.w);
  float len=max(length(delta),.001);
  vec2 tangent=delta/len,normal=vec2(-tangent.y,tangent.x);
#ifdef AGENTS
  float phase=mod(clock+timing.z,body.w);
  float k=(phase-timing.x)/timing.y;
  if(k<0. || k>=1.) {gl_Position=vec4(2.,2.,2.,1.);return;}
  vec4 point=mix(a,b,k);
  vec2 size=mix(body.xy*.5,body.zz,timing.w);
  origin=point.xy/point.w+2.*(tangent*position.x*size.x+normal*position.y*size.y)/viewport;
  parameters=vec4(timing.w,smoothstep(0.,fadeTime,min(phase,body.w-phase)),0.,0.);
#else
  float radius=stroke.x+stroke.y;
  local=vec2((.5+.5*position.x)*(len+2.*radius)-radius,position.y*radius);
  parameters=vec4(len,metric,0.);
  origin=a.xy/a.w+2.*(tangent*local.x+normal*local.y)/viewport;
#endif
#endif
  gl_Position=vec4(origin,0.,1.);
#endif
}
