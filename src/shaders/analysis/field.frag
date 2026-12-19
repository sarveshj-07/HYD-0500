precision highp float;
in vec2 uv;
uniform sampler2D travel;
uniform vec3 stops, nearColor, midColor, farColor, fill;
uniform vec2 edge;
out vec4 pixel;
void main(){
  float t=texture(travel,uv).r;
  // The sentinel 255 is outside. Use derivatives to stabilize contours when
  // the camera pitches or the travel-time grid is magnified.
  float width=max(fwidth(t),.5/255.);
  if(t>=1.) discard;
  vec3 d=abs(stops-t)/width;
  float line=1.-smoothstep(.0,edge.x,min(d.x,min(d.y,d.z)));
  vec3 color=t<=stops.x?nearColor:(t<=stops.y?midColor:farColor);
  float alpha=t<=stops.x?fill.x:(t<=stops.y?fill.y:fill.z);
  pixel=vec4(color,mix(alpha,edge.y,line));
}
