precision highp float;
attribute vec4 seed;
uniform vec3 screen, weights;
uniform vec2 hole;
uniform vec3 origin;
uniform vec4 readings;
uniform float time,gravity;
uniform vec4 burst; // origin, seconds since release, charge
varying vec4 tint;

mat2 turn(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }

vec2 infall(vec2 d,float charge,out float capture) {
  float dist=length(d);
  float field=charge*exp(-.54*dist*dist);
  capture=charge*(1.-smoothstep(.42,1.8,dist));
  float spin=field*(2.5+.55*sin(time*2.7+6.*dist)+.35*seed.z);
  float contracted=mix(dist,.184+.025*seed.z,.92*capture);
  return turn(spin)*d*(contracted/max(dist,.001));
}

void main(){
  float w=screen.x, h=screen.y;
  vec2 center=origin.xy;
  float unit=origin.z;
  float t=time*.29;
  float u=seed.x, v=seed.y, z=seed.z, r=seed.w;
  float angle=u*6.2831853;
  float side=v*2.-1.;
  float haze=pow(r,6.);
  float spread=(z-.5)*(.045+1.35*haze);
  float a=angle+t*(.65+.38*v);

  // Fold a broad stream into a tilted, corrugated ring.
  float phi=2.*a-t*.65+side*1.65;
  float radius=1.+.38*side+.19*sin(phi)+.085*cos(3.*a+side+t)+spread;
  vec2 orbit=vec2(cos(a),sin(a)*.67)*radius;
  orbit.y+=.23*cos(phi+.5*side)+.09*sin(3.*a+t);
  orbit=turn(-.54+.09*sin(t))*orbit;
  float light=.52+.48*cos(phi+.6);

  // Long standing waves, with moving crests and a fine spray above them.
  float x=fract(u+.025*t)*4.6-2.3;
  float waveY=.47*sin(2.4*x+t+side*1.65)+.39*side+.16*cos(x*4.1-t*.7+side);
  vec2 wave=turn(-.43)*vec2(x,waveY+spread);

  // Three dimensional shell, rippled along its latitude.
  float b=acos(clamp(side,-1.,1.));
  float shell=1.+.095*sin(b*10.+a*3.+t)+.05*sin(a*7.-t+b*3.)+spread*.55;
  vec3 globe=vec3(sin(b)*cos(a),cos(b),sin(b)*sin(a))*shell;
  globe.yz=turn(.35*sin(t))*globe.yz;
  vec2 sphere=turn(-.48)*globe.xy*.88;

  vec2 p=orbit*weights.x+wave*weights.y+sphere*weights.z;
  // Kp increases local turbulence. Only a new USGS event creates a wave.
  p+=readings.y*.17*vec2(sin(9.*p.y+time),cos(8.*p.x-time));
  p*=1.+readings.z*.28;
  // p is relative to Earth in globe-scaled units. Keep the original
  // centered hover field here even when there is no pointer on the page.
  vec2 base=p;
  float repulsion=(1.-gravity)*exp(-5.*dot(p,p));
  p+=repulsion*(p*1.7+vec2(-p.y,p.x)*.9);
  float capture=0.;
  if(gravity>.001){
    vec2 cursor=(hole-center)*screen.xy/unit;
    p=mix(p,cursor+infall(base-cursor,gravity,capture),min(1.,gravity*4.));
  }
  float heat=0.;
  if(burst.w>0.){
    vec2 origin=(burst.xy-center)*screen.xy/unit;
    float age=burst.z;
    float caught;
    vec2 start=infall(base-origin,burst.w,caught);
    // Independent launch speeds and delayed returns keep the cloud from
    // collapsing into a single ring. Two narrow jets follow the disc axis.
    float speed=fract(37.1*u+53.3*z+19.7*r);
    float scatter=fract(73.7*v+31.5*r+13.9*z);
    float jet=step(.87,scatter);
    float outflow=1.-exp(-5.4*age);
    float returnToFlow=smoothstep(.48+.42*speed,1.75+.65*speed,age);
    vec2 radial=turn((r-.5)*1.6+.32*age)*start/max(length(start),.001);
    vec2 axis=turn(-.28+(z-.5)*.24)*vec2(0.,sign(v-.5));
    vec2 velocity=mix(radial,axis,jet)*(.22+speed*speed*1.78+jet*.64);
    float envelope=(1.-returnToFlow)*smoothstep(0.,.75,burst.w);
    p=mix(p,origin+start+velocity*(caught*outflow),envelope);
    capture+=caught*envelope*exp(-6.*age);
    heat=caught*envelope*exp(-1.65*age)*(.65+.85*jet);
  }
  vec2 pos=center+p*unit/screen.xy;

  float band=weights.x*(.5+.47*sin(a+side*1.55-t*.18))+
             weights.y*(.5+.5*sin(x*1.6+side+t))+
             weights.z*(.5+.5*globe.z);
  vec3 aqua=mix(vec3(.015,.46,.39),vec3(.21,1.,.79),smoothstep(.0,.48,band));
  vec3 blue=mix(vec3(.025,.43,1.),vec3(.56,.27,1.),smoothstep(.65,1.,band));
  vec3 color=mix(aqua,blue,smoothstep(.48,.79,band+.15*readings.w));
  color=mix(color,readings.x<0.?vec3(.69,.33,1.):vec3(.04,1.,.52),abs(readings.x)*.58);
  color=mix(color,vec3(1.,.49,.18),abs(readings.z));
  float alpha=(.23+.46*z)*(.64+.46*light);
  float size=.85+1.04*z;
  if(r>.895){
    color=mix(color,vec3(.9,1.,1.),.76);
    size=.8+1.45*u;
    alpha=.28+.64*z;
  }
  if(r>.973){
    pos=vec2(u,fract(v+time*.008*z));
    color=vec3(.7,.92,1.);
    size=.65+1.15*z;
    alpha=.08+.46*pow(z,4.)*(.55+.45*sin(t*4.+u*93.));
  }
  color=mix(color,vec3(.56,1.,.94),capture*.65);
  if(r<=.973){
    color=mix(color,vec3(.58,.88,1.),min(heat,1.));
    alpha/=1.+1.45*heat;
    size+=.22*heat;
  }
  tint=vec4(color,(alpha+repulsion*.2)*(1.-.85*capture));
  gl_PointSize=screen.z*size;
  gl_Position=vec4(pos*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}
