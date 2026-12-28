#version 300 es
precision highp float;
uniform mat3 camera;
uniform vec3 sun;
uniform sampler2D elevation,albedo,lights,bathymetry;
in vec2 uv;
in vec3 position;
out vec4 color;

// Choose the mip level in spherical space. Near the poles a pixel spans
// many longitudes, so average across that axis only, preserving latitude.
vec3 sampleMap(sampler2D source,float level,float span){
  if(span<.00075)return textureLod(source,uv,level).rgb;
  vec2 stepU=vec2(span*.125,0.);
  return .25*(textureLod(source,uv-3.*stepU,level).rgb+
              textureLod(source,uv-stepU,level).rgb+
              textureLod(source,uv+stepU,level).rgb+
              textureLod(source,uv+3.*stepU,level).rgb);
}

// Small variations in the glint follow the water as Earth rotates.
float ripples(vec3 p){
  vec3 q=fract(p*vec3(.1031,.1030,.0973));
  q+=dot(q,q.yzx+33.33);
  return fract((q.x+q.y)*q.z);
}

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
  float arc=max(length(dFdx(n)),length(dFdy(n)))/6.2831853;
  float cosLat=max(length(n.xz),.025);
  float span=min(arc/cosLat,.03);
  float lod=clamp(log2(arc/texel.x)-.35,0.,2.8);
  vec2 delta=texel*exp2(lod)/vec2(cosLat,1.);
  vec2 slope=slopes(delta,lod)*4.8+slopes(delta*2.8,lod+1.5)*.8;
  slope*=smoothstep(.0,.04,length(n.xz));
  vec3 normal=normalize(n-east*slope.x-north*slope.y);
  float height=sampleMap(elevation,lod,span).r;
  vec3 map=sampleMap(albedo,lod,span);
  float floorLevel=sampleMap(bathymetry,lod,span).r;
  float land=smoothstep(.04,.115,max(map.r,map.g-.42*map.b)+height*.5);
  // The extreme north of Blue Marble contains isolated bright scan streaks.
  land*=1.-smoothstep(.985,.999,n.y)*(1.-smoothstep(.94,.995,floorLevel));
  float ice=smoothstep(.48,.92,map.b);
  float relief=dot(normal,sun);
  float solar=dot(n,sun);
  float daylight=smoothstep(-.125,.19,solar);
  float rim=1.-clamp(view.z,0.,1.);
  float light=daylight*(.34+.66*sqrt(max(0.,solar)));
  float value=dot(map,vec3(.31,.56,.13));
  vec3 stone=vec3(.195,.215,.21)+.52*value+.33*map;
  stone+=height*.18;
  stone=mix(stone,vec3(.81,.825,.835)+.13*(value-.7),ice);
  float shadow=clamp(1.+(relief-solar)*1.2,.36,1.7);
  shadow=mix(shadow,clamp(shadow,.67,1.22),ice);
  vec3 landColor=stone*shadow*(vec3(.135,.15,.17)+light*.90);
  landColor+=vec3(.018,.021,.026)*(1.-daylight);

  // GEBCO is brighter in shallower water. Let submerged ridges and
  // shelves show through with a much softer contrast than dry terrain.
  float deepSample=textureLod(bathymetry,uv,lod+2.4).r;
  float shelf=pow(mix(floorLevel,deepSample,.36),5.);
  float shoal=smoothstep(.09,.42,map.b);
  float detail=floorLevel-deepSample;
  vec3 sea=mix(vec3(.011,.046,.078),vec3(.057,.163,.216),floorLevel);
  sea+=vec3(.038,.076,.064)*shelf+vec3(.04,.24,.20)*shoal;
  sea+=vec3(.06,.16,.18)*detail;
  sea*=.29+.98*light;
  float shine=max(0.,(camera*reflect(-sun,n)).z);
  float glint=pow(shine,32.)*daylight;
  sea+=vec3(.17,.18,.165)*glint*(.17+.83*pow(ripples(n*440.),3.));
  vec3 surface=mix(sea,landColor,land);

  // Black Marble has a dim blue basemap. Isolate point lights in the
  // red channel, with a second, coarser sample for the city glow.
  float night=1.-smoothstep(-.14,.085,solar);
  float lightLod=log2(arc*float(textureSize(lights,0).x));
  float core=sampleMap(lights,lightLod-.45,span).r;
  float glow=sampleMap(lights,lightLod+1.25,span).r;
  float lamps=smoothstep(.18,.78,core);
  surface+=night*(vec3(1.35,.76,.32)*pow(lamps,.52)+vec3(.91,.42,.13)*smoothstep(.155,.54,glow));
  surface+=night*vec3(.13,.41,.62)*pow(lamps,4.);
  float sunset=exp(-abs(solar)*17.);
  surface+=vec3(.17,.066,.015)*sunset*(.22+rim);
  vec3 air=mix(vec3(.04,.23,.43),vec3(.31,.8,1.),smoothstep(-.45,.32,solar));
  surface+=air*(.18*pow(rim,7.)+.82*pow(rim,17.));
  color=vec4(surface,1.);
}
