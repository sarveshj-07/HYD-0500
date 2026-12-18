precision highp float;
in vec2 position;
uniform mat4 projectionMatrix;
out vec2 metres;
void main() {
  metres = position;
  gl_Position = projectionMatrix * vec4(position,0.,1.);
}
