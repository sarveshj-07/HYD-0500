precision highp float;
in vec3 position;
uniform mat4 projectionMatrix;
uniform vec2 shadowVector;
void main() {
  // Project each wall and roof along the sun ray onto the ground plane.
  // shadowVector is the opposite sun bearing divided by tan(solar elevation).
  gl_Position=projectionMatrix*vec4(position.xy+position.z*shadowVector,0.,1.);
}
