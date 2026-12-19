precision highp float;
uniform vec3 shadowColor;
uniform float darkness;
out vec4 pixel;
void main() {
  pixel=vec4(shadowColor,darkness);
}
