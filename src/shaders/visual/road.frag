precision highp float;
in vec2 world;
in float arc;
in float across;
flat in vec4 paint;
uniform vec4 bounds;
uniform vec4 deck;
uniform vec4 pulse; // spatial period, duty cycle, speed, strength
uniform vec4 halo; // selection width, glow radius, opacity, decay
uniform vec3 asphalt, magenta;
uniform float feather, seconds, expand, intensity;
out vec4 pixel;
float stroke(float d) {
  return 1.-smoothstep(-feather,feather,d);
}
void main() {
  if(any(lessThan(world,bounds.xy)) || any(greaterThan(world,bounds.zw))) discard;
  float d = abs(across)-paint.a;
#ifdef HIGHLIGHT
  // A bounded falloff prevents an always-on bloom pass across the whole map.
  float edge = d-halo.x;
  float r = max(0.,edge)/halo.y;
  float glow = halo.z*exp(-halo.w*r*r)*(1.-smoothstep(0.,1.,r));
  pixel = vec4(magenta,max(stroke(edge),glow));
#elif defined(PULSE)
  // Evaluate in metres along each OSM way, not screen coordinates or tile UVs.
  float tail = fract((seconds*pulse.z-arc)/pulse.x);
  float strength = 1.-smoothstep(0.,pulse.y,min(tail,1.-tail));
  pixel = vec4(vec3(paint.r*(1.+pulse.w),min(paint.gb*(1.+pulse.w),vec2(1.))),strength*stroke(d-expand)*intensity);
#elif defined(SHADOW)
  pixel = vec4(asphalt,stroke(d-expand)*intensity);
#elif defined(PIER)
  pixel = vec4(mix(asphalt,paint.rgb,deck.w),stroke(d-expand)*intensity);
#else
  float rim = stroke(d-deck.z);
  vec3 face = mix(asphalt,paint.rgb,deck.w*rim);
  pixel = vec4(mix(face,paint.rgb,stroke(d)),stroke(d-deck.y));
#endif
}
