precision highp float;
in vec3 position;
in vec4 facade; // height, distance along this wall, sun cosine (-1 for roof), feature seed
uniform mat4 projectionMatrix;
out vec2 wall;
flat out vec3 surface;
void main() {
  wall = vec2(facade.y, position.z);
  surface = facade.xzw;
  gl_Position = projectionMatrix * vec4(position,1.);
}
