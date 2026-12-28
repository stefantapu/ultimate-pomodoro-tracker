#version 300 es
precision highp float;
uniform mat3 camera;
uniform vec3 sun;
uniform sampler2D elevation,albedo,lights;
in vec2 uv;
in vec3 position;
out vec4 color;

// Two scales of slopes keep mountain ridges visible as the globe is enlarged.
vec2 slopes(vec2 delta,float lod){
  float x=textureLod(elevation,uv+vec2(delta.x,0),lod).r
         -textureLod(elevation,uv-vec2(delta.x,0),lod).r;
  float y=textureLod(elevation,uv-vec2(0,delta.y),lod).r
         -textureLod(elevation,uv+vec2(0,delta.y),lod).r;
  return vec2(x,y);
}

void main(){
  vec3 n=normalize(position);
  vec3 view=camera*n;
  vec3 east=normalize(vec3(n.z,0.0,-n.x)+vec3(0.000001,0,0));
  vec3 north=cross(n,east);
  vec2 texel=1.0/vec2(textureSize(elevation,0));
  float lod=clamp(log2(max(length(dFdx(uv)/texel),length(dFdy(uv)/texel))),0.,3.);
  vec2 slope=slopes(texel*exp2(lod),lod)*5.2+slopes(texel*exp2(lod+1.5),lod+1.5)*.8;
  vec3 normal=normalize(n-east*slope.x-north*slope.y);
  float height=texture(elevation,uv).r;
  vec3 map=texture(albedo,uv).rgb;
  float land=smoothstep(.04,.115,max(map.r,map.g-.42*map.b)+height*.5);
  float ice=smoothstep(.48,.92,map.b);
  float relief=dot(normal,sun);
  float solar=dot(n,sun);
  float daylight=smoothstep(-.125,.19,solar);
  float rim=1.-clamp(view.z,0.,1.);
  float light=daylight*(.34+.66*sqrt(max(0.,solar)));
  float value=dot(map,vec3(.31,.56,.13));
  vec3 stone=mix(vec3(.18,.34,.39),vec3(.77,.8,.76),smoothstep(.085,.78,value));
  stone+=height*vec3(.23,.23,.22);
  stone=mix(stone,vec3(.86,.95,1.),ice);
  float shadow=clamp(1.+(relief-solar)*1.14,.32,1.75);
  vec3 landColor=stone*(vec3(.075,.145,.215)+light*vec3(.95,.94,.93))*shadow;
  landColor+=vec3(.023,.055,.077)*(1.-daylight);
  vec3 sea=vec3(.008,.037,.072)+vec3(.025,.12,.19)*light;
  sea+=vec3(.03,.24,.25)*light*smoothstep(.08,.47,map.b);
  float shine=max(0.,(camera*reflect(-sun,n)).z);
  sea+=vec3(.15,.26,.28)*pow(shine,14.)*daylight;
  vec3 surface=mix(sea,landColor,land);

  // Black Marble has a dim blue basemap. Isolate point lights in the
  // red channel, with a second, coarser sample for the city glow.
  float night=1.-smoothstep(-.14,.085,solar);
  float core=texture(lights,uv,-.45).r;
  float glow=texture(lights,uv,1.25).r;
  float lamps=smoothstep(.18,.78,core);
  surface+=night*(vec3(1.35,.76,.32)*pow(lamps,.52)+vec3(.91,.42,.13)*smoothstep(.155,.54,glow));
  surface+=night*vec3(.13,.41,.62)*pow(lamps,4.);
  float sunset=exp(-abs(solar)*17.);
  surface+=vec3(.17,.066,.015)*sunset*(.22+rim);
  vec3 air=mix(vec3(.04,.23,.43),vec3(.31,.8,1.),smoothstep(-.45,.32,solar));
  surface+=air*(.37*pow(rim,2.4)+.94*pow(rim,10.));
  color=vec4(surface,1.);
}
