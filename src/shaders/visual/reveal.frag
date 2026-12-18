precision highp float;
in vec2 uv;
uniform sampler2D frame;
uniform vec2 viewport;
uniform vec3 cyan, seed;
uniform vec4 scan; // stripe height, scan period, contrast, band width
uniform vec4 glitch; // RGB separation, horizontal jitter, stripe cutoff, highlight
uniform float progress, rate;
out vec4 pixel;
void main() {
  // Sweep one band north to south. No frame history survives the transition.
  float y = uv.y*viewport.y;
  float phase = (1.+2.*scan.w)*progress-scan.w;
  float band = 1.-smoothstep(0.,scan.w,abs(1.-uv.y-phase));
  float stripe = floor(y/scan.x);
  float noise = fract(sin(dot(vec2(stripe,floor(rate*progress)),seed.xy))*seed.z);
  float offset = step(glitch.z,noise)*(noise-.5)*glitch.y*band;
  vec2 p = uv+vec2(offset/viewport.x,0.);
  vec2 fringe = vec2(glitch.x*band/viewport.x,0.);
  vec3 rgb = vec3(texture(frame,p+fringe).r,texture(frame,p).g,texture(frame,p-fringe).b);
  float line = .5+.5*cos(y*6.28318530718/scan.y);
  pixel = vec4(rgb*(1.-band*line*scan.z)+cyan*glitch.w*band*band,1.);
}
