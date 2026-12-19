precision highp float;
in vec3 position;
in vec4 facade; // height, distance along this wall, normal angle (-1 for roof), feature seed
uniform mat4 projectionMatrix;
uniform vec3 sunlight;
out vec2 wall;
flat out vec3 surface;
void main() {
  wall = vec2(facade.y, position.z);
  // Local x increases east, y south. Negative normals denote a roof.
  float angle=(facade.z-.5)*6.28318530718;
  float light=max(0.,dot(vec2(cos(angle),sin(angle)),sunlight.xy));
  surface = vec3(facade.x,facade.z<0.?-1.:light,facade.w);
  gl_Position = projectionMatrix * vec4(position,1.);
}
