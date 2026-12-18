precision highp float;
uniform vec3 haze;
uniform vec4 depth; // center distance, near ratio, far ratio, intensity
out vec4 pixel;
void main() {
  // W is distance along the view axis. Normalize against the focus plane
  // so a change of zoom or device resolution doesn't move the fog boundary.
  float distanceRatio = 1./(gl_FragCoord.w*depth.x);
  pixel = vec4(haze,depth.w*smoothstep(depth.y,depth.z,distanceRatio));
}
