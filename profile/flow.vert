precision highp float;
attribute vec4 seed;
uniform vec3 screen, pointer, weights;
uniform float time,gravity;
varying vec4 tint;

mat2 turn(float a) { return mat2(cos(a),sin(a),-sin(a),cos(a)); }

void main(){
  float w=screen.x, h=screen.y;
  bool mobile=w<=760.;
  vec2 center=mobile ? vec2(.55,.43) : vec2(.758,.49);
  float unit=mobile ? min(w*.40,174.) : min(w*.205,h*.408);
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
  vec2 cursor=(pointer.xy-center)*screen.xy/unit;
  vec2 d=p-cursor;
  float pull=pointer.z*(1.-gravity)*exp(-5.*dot(d,d));
  p+=pull*(d*1.7+vec2(-d.y,d.x)*.9);
  p+=clamp(cursor,-1.,1.)*.042*pointer.z*(1.-gravity);
  float capture=0.;
  if(gravity>.001){
    float dist=length(d);
    float field=gravity*exp(-.54*dist*dist);
    capture=gravity*(1.-smoothstep(.42,1.8,dist));
    float spin=field*(2.5+.55*sin(time*2.7+6.*dist)+.35*z);
    float contracted=mix(dist,.184+.025*z,.92*capture);
    p=mix(p,cursor+turn(spin)*d*(contracted/max(dist,.001)),min(1.,gravity*4.));
  }
  vec2 pos=center+p*unit/screen.xy;

  float band=weights.x*(.5+.47*sin(a+side*1.55-t*.18))+
             weights.y*(.5+.5*sin(x*1.6+side+t))+
             weights.z*(.5+.5*globe.z);
  vec3 aqua=mix(vec3(.015,.46,.39),vec3(.21,1.,.79),smoothstep(.0,.48,band));
  vec3 blue=mix(vec3(.025,.43,1.),vec3(.56,.27,1.),smoothstep(.65,1.,band));
  vec3 color=mix(aqua,blue,smoothstep(.48,.79,band));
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
  tint=vec4(color,(alpha+pull*.2)*(1.-.85*capture));
  gl_PointSize=screen.z*size;
  gl_Position=vec4(pos*vec2(2.,-2.)+vec2(-1.,1.),0.,1.);
}
