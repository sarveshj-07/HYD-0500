precision highp float;
in vec2 metres;
uniform vec3 gridColor;
uniform vec4 gridShape; // major spacing, subdivision, stroke and tick in pixels
uniform vec4 gridStrength; // minor mix, zoom fade, line alpha, intersection alpha
uniform float pixelRatio;
out vec4 pixel;
float lattice(vec2 p) {
  // Screenspace distance to each world line keeps the strokes subpixel at pitch.
  vec2 d = abs(fract(p+.5)-.5) / (fwidth(p)*pixelRatio);
  float axis = min(d.x,d.y);
  float tick = 1.-smoothstep(gridShape.w-1.,gridShape.w,max(d.x,d.y));
  float alpha = mix(gridStrength.z,gridStrength.w,tick);
  return alpha*(1.-smoothstep(0.,gridShape.z*(1.+tick),axis));
}
void main() {
  vec2 p = metres/gridShape.x;
  float a = gridStrength.x < 1. ? lattice(p) : 0.;
  if (gridStrength.x>0.) a = mix(a,lattice(p*gridShape.y),gridStrength.x);
  pixel = vec4(gridColor,a*gridStrength.y);
}
