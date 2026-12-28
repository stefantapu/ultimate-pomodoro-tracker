#version 300 es
precision highp float;
uniform sampler2D elevation;
uniform mat3 camera;
uniform int columns;
uniform float diameter;
out vec2 uv;
out vec3 position;
const float PI=3.14159265359;
void main(){
  int stride=columns+1;
  uv=vec2(gl_VertexID%stride, gl_VertexID/stride)/vec2(columns,columns/2);
  vec2 angle=(uv-0.5)*vec2(2.0*PI,-PI);
  float c=cos(angle.y);
  position=vec3(c*sin(angle.x),sin(angle.y),c*cos(angle.x));
  // Filter sub-grid peaks to avoid spikes at grazing angles.
  float altitude=textureLod(elevation,uv,1.35).r;
  vec3 view=camera*position*(1.0+altitude*0.022);
  gl_Position=vec4(view.xy*diameter,-view.z*0.9,1.0);
}
