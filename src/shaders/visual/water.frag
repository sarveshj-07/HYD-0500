precision highp float;
in vec2 metres;
uniform vec4 bounds;
uniform vec4 wave; // wavelength, second frequency, speed and crossing angle
uniform vec4 sparkle; // distortion, crest threshold, shimmer strength, weave
uniform vec3 shoreColor;
uniform float seconds, waterFade;
out vec4 pixel;
void main() {
  if(any(lessThan(metres,bounds.xy)) || any(greaterThan(metres,bounds.zw))) discard;
  // Superimpose two oblique wave trains anchored to lake geometry. Only the
  // narrow crests reflect light. Minification fades them before they alias.
  vec2 p = metres / wave.x * 6.28318530718;
  float t = seconds*wave.z;
  float swell = sin(p.x*wave.y-p.y*wave.w-t);
  float interference = cos(p.y*wave.y+p.x*wave.w+t*wave.y);
  float reflection = sin(p.y+p.x*wave.w+t+(swell+interference)*sparkle.x);
  float crest = smoothstep(sparkle.y,1.,reflection);
  float light = sparkle.w*(.5+.5*swell) + sparkle.z*crest*(.5-.5*swell)*(.5+.5*interference);
  pixel = vec4(shoreColor,light*waterFade);
}
