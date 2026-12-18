precision highp float;
in vec3 position;
in vec2 miter;
in vec3 info; // arc length (m), style index, minimum zoom
uniform mat4 projectionMatrix;
uniform vec2 viewport;
uniform vec4 widths[CLASS_COUNT]; // rgb and half-width in CSS pixels
uniform vec4 deck; // vertical exaggeration, casing, rim, rim light
uniform float zoom, feather, expand, metresPerPixel, depthBias;
out vec2 world;
out float arc;
out float across;
flat out vec4 paint;
void main() {
  world = position.xy;
  arc = info.x;
  paint = widths[int(info.y)];
  vec3 point = position;
  point.z *= deck.x;
#ifdef SHADOW
  point.z = 0.;
#endif
#ifdef PIER
  paint.a = 0.;
#endif
  float radius = paint.a+expand+feather;
  // A strip uses opposite normals on each side. Offset it in ground metres
  // like MapLibre's lines, so pitch foreshortens the width and the pavement
  // participates in the depth test all the way to its outer edge.
  across = ((gl_VertexID & 1)==0 ? -radius : radius);
#ifdef PIER
  vec4 clip = projectionMatrix*vec4(point,1.);
  clip.xy += miter*radius*2.*clip.w/viewport;
#else
  point.xy += miter*radius*metresPerPixel;
  vec4 clip = projectionMatrix*vec4(point,1.);
#endif
#if defined(HIGHLIGHT) || defined(PULSE)
  // Prevent coplanar overlays from flickering against their parent deck.
  clip.z -= depthBias*clip.w;
#endif
  gl_Position = zoom < info.z ? vec4(2.,2.,2.,1.) : clip;
}
