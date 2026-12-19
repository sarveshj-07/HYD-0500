precision highp float;
in vec2 world;
in float arc;
in float across;
flat in vec4 paint;
flat in float alpha;
uniform vec4 bounds;
uniform vec4 deck;
uniform vec4 pulse; // spatial period, duty cycle, speed, strength
uniform vec4 halo; // selection width, glow radius, opacity, decay
uniform vec3 platformEdge, platformTicks;
uniform vec4 trackStyle;
uniform vec3 asphalt, magenta;
uniform float platformTint, selectedRoad;
uniform float feather, seconds, expand, intensity;
out vec4 pixel;
float stroke(float d) {
  return 1.-smoothstep(-feather,feather,d);
}
void main() {
  if(any(lessThan(world,bounds.xy)) || any(greaterThan(world,bounds.zw))) discard;
  float d = abs(across)-paint.a;
#ifdef PLATFORM
  // Schematic rail pair, cross ties and an illuminated edge at both ends.
  float distanceToTrack = abs(abs(across)-paint.a*trackStyle.y);
  float tracks = stroke(distanceToTrack-paint.a*trackStyle.z);
  float ties = step(fract(arc/platformTicks.x),platformTicks.y);
  float interior = trackStyle.x+ties*platformTicks.z*stroke(abs(across)-paint.a*trackStyle.y);
  vec3 face = mix(paint.rgb,magenta,platformTint);
  vec3 center = mix(mix(asphalt,face,interior),face,tracks);
  float inset = stroke(d+deck.y)*step(abs(arc),trackStyle.w);
  pixel = vec4(mix(mix(platformEdge,magenta,platformTint),center,inset),stroke(d));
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
  // The selection shares the compiled deck program. A uniform branch
  // avoids a new shader compilation during the first road hover.
  if(selectedRoad>0.) {
    // A bounded falloff prevents an always-on bloom pass across the whole map.
    float edge = d-halo.x;
    float r = max(0.,edge)/halo.y;
    float glow = halo.z*exp(-halo.w*r*r)*(1.-smoothstep(0.,1.,r));
    pixel = vec4(magenta,max(stroke(edge),glow));
  } else {
    float rim = stroke(d-deck.z);
    vec3 face = mix(asphalt,paint.rgb,deck.w*rim);
    pixel = vec4(mix(face,paint.rgb,stroke(d)),stroke(d-deck.y));
  }
#endif
  pixel.a *= alpha;
}
