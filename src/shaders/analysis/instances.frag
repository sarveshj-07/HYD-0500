precision highp float;
in vec2 local;
flat in vec4 parameters;
uniform float clock, period, alpha;
uniform vec3 tint,secondary;
uniform vec4 stroke;
uniform vec2 ink,rimStyle;
uniform vec3 corner,windshield,ringStyle,lineStyle;
uniform vec4 dotStyle;
out vec4 pixel;
void main() {
#ifdef VEIL
  pixel=vec4(tint,alpha);
#elif defined(AGENTS)
  bool person=parameters.x>.5;
  float edge=person?length(local):length(max(abs(local)-corner.xy,vec2(0.)))*corner.z;
  float window=person?0.:step(abs(local.x-windshield.x),windshield.y)*step(abs(local.y),windshield.z);
  // A dark rim separates an agent from bright arterial roads at any zoom.
  float rim=smoothstep(rimStyle.x,rimStyle.y,person?edge:max(abs(local.y),abs(local.x)));
  pixel=vec4(mix(tint,secondary,max(window,rim)),alpha*parameters.y*(1.-smoothstep(rimStyle.y,1.,edge)));
#elif defined(DOTS)
  float d=length(local);
  float ring=1.-smoothstep(ringStyle.y,ringStyle.z,abs(d-ringStyle.x));
  float dotAlpha=1.-smoothstep(dotStyle.x,dotStyle.y,d);
  float glow=stroke.y>0.?ink.y*pow(1.-smoothstep(dotStyle.z,1.,d),dotStyle.w):0.;
  pixel=vec4(tint,max(max(dotAlpha,ring),glow));
#else
  // Round caps meet across separately drawn graph edges. Accumulated road
  // distance keeps the animated band continuous at changes of direction.
  float u=clamp(local.x/parameters.x,0.,1.);
  float d=length(vec2(local.x-u*parameters.x,local.y));
  float core=1.-smoothstep(stroke.x-lineStyle.x,stroke.x+lineStyle.x,d);
  float glow=stroke.y>0.?ink.y*(1.-smoothstep(stroke.x,stroke.x+stroke.y,d)):0.;
  float t=fract((parameters.y+u*parameters.z-clock*stroke.w)/period);
  float band=stroke.w>0.?1.-smoothstep(lineStyle.y,lineStyle.z,min(t,1.-t)):0.;
  pixel=vec4(mix(tint,secondary,band),max(core*mix(ink.x,1.,band),glow));
#endif
}
