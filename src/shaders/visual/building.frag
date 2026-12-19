precision highp float;
in vec2 wall;
flat in vec3 surface;
uniform vec3 accent,sunlight;
uniform float tintStrength, opacity;
uniform vec3 low, middle, high, stops, windowColor, seed;
uniform vec4 shade; // ambient, directional, base falloff, roof brightness
uniform vec4 style; // zoom gain, night gain, cornice depth, cornice brightness
uniform vec4 glass; // brightness, lit fraction, edge softness, zoom fade
uniform vec2 finish; // trim width in pixels, per-building roof variation
uniform vec2 moduleSize, margin, distanceFade;
out vec4 pixel;

void main() {
  float h=surface.x;
  vec3 tint = mix(low,middle,smoothstep(stops.x,stops.y,h));
  tint = mix(tint,high,smoothstep(stops.y,stops.z,h));
  tint = mix(tint*style.x*style.y,accent,tintStrength);
  if(surface.y<0.) {
    float tone = fract(sin(surface.z)*seed.z)-.5;
    pixel = vec4(tint*(shade.w*sunlight.z+finish.y*tone),opacity);
    return;
  }

  float light = (shade.x+surface.y*shade.y)*mix(shade.z,1.,wall.y/h);
  // Keep a subpixel cornice visible at oblique viewing angles.
  float trim = 1.-smoothstep(0.,max(style.z,fwidth(wall.y)*finish.x),h-wall.y);
  vec3 color = tint*(light+trim*style.w);
  if(glass.w>0.) {
    // Each facade carries dimensions in metres. The occupancy hash stays
    // fixed to the way and floor even when the tile or camera changes.
    vec2 coord = wall/moduleSize;
    vec2 footprint = fwidth(coord);
    float fade = 1.-smoothstep(distanceFade.x,distanceFade.y,max(footprint.x,footprint.y));
    vec2 cell = floor(coord)+surface.z;
    float random = fract(sin(dot(cell,seed.xy))*seed.z);
    vec2 d = abs(fract(coord)-.5);
    vec2 border = .5-margin;
    vec2 aa = max(footprint*.5,vec2(glass.z));
    vec2 aperture = 1.-smoothstep(border-aa,border+aa,d);
    float lit = step(random,glass.y)*aperture.x*aperture.y;
    color = mix(color,windowColor,glass.x*glass.w*fade*lit);
  }
  pixel = vec4(color,opacity);
}
