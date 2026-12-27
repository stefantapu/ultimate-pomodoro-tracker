precision highp float;
varying vec2 uv;
uniform float power,phase;
uniform vec2 flare;

void main() {
  if(flare.y>0.){
    float age=flare.x;
    float radius=length(uv);
    vec2 axis=mat2(.96,-.28,.28,.96)*uv;
    float front=.15+.82*(1.-exp(-4.3*age));
    float shock=exp(-abs(radius-front)*70.)*exp(-age*5.);
    float jets=exp(-abs(axis.x)/(.009+.065*abs(axis.y)))*exp(-1.4*radius);
    float glow=exp(-radius*7.)*exp(-age*6.);
    vec3 flash=vec3(.36,.78,1.)*(shock+jets*exp(-age*4.)*2.6)
              +vec3(.85,.96,1.)*glow*4.;
    gl_FragColor=vec4(flash*flare.y*(1.-smoothstep(.74,.99,radius))*(1.-smoothstep(.5,.8,age)),0.);
    return;
  }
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
