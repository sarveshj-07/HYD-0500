precision highp float;
in vec2 position;
uniform mat4 projectionMatrix;
uniform vec4 extent;
out vec2 uv;
void main(){
  // Raster row zero is north, matching the positive-south local coordinates.
  uv=(position-extent.xy)/(extent.zw-extent.xy);
  gl_Position=projectionMatrix*vec4(position,0.,1.);
}
