precision highp float;
varying vec2 uv;
uniform float power,phase;

void main() {
  vec2 p=uv/(.46+.54*power);
  float r=length(p);
  float edge=abs(r-.165);
  vec2 q=mat2(.96,-.28,.28,.96)*p;
  float angle=atan(q.y,q.x+.00001);
  float core=1.-smoothstep(.15,.168,r);
  float beam=exp(-edge*210.)+.42*exp(-edge*40.);
  float halo=exp(-edge*10.);
  // Edge-on disc, with a bright approaching side and a lensed upper arc.
  float arc=.143*exp(-21.*q.x*q.x);
  float y=q.y-arc;
  float streak=abs(y)/(.006+.028*abs(q.x));
  float ripples=.78+.22*sin(155.*y+phase*4.+angle*3.);
  float disc=exp(-streak)*exp(-3.9*abs(q.x))*ripples;
  float glint=.75+.25*cos(angle*3.-phase*2.);
  vec3 light=vec3(.17,.61,1.)*halo*.51
            +vec3(.75,1.,.92)*beam*glint*1.9
            +vec3(.38,1.,.91)*disc*(3.-2.*q.x);
  light*=1.-smoothstep(.67,.99,r);
  gl_FragColor=vec4(light*(1.-core)*power,power*max(core,.6*halo));
}
