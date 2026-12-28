import {feature} from 'topojson-client';
import atlasURL from 'world-atlas/land-50m.json?url';
import {createTerrain,nightPoints} from './terrain.js';
import {sunlight} from './sun.js';
import stationViews from './iss.webp';

const rad = Math.PI/180;
const tau = Math.PI*2;
const canvas = document.querySelector('#earth');
const ctx = canvas.getContext('2d');
const tip = document.querySelector('.marker-label');
const spin = document.querySelector('#spin');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const pause=document.querySelector('.pause');
export const madrid = {lat:40.4168, lon:-3.7038, label:'Madrid', color:'#72ffce'};
const home={lon:31,lat:27};
let longitude=home.lon, latitude=home.lat, zoom=1, goal, selection, dragging, visible=false;
let sites=[], station, path=[], frame=0, radius, hits=[];
const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));

function vector(lon,lat) {
  const scale=Math.cos(lat*rad);
  return [Math.sin(lon*rad)*scale,Math.sin(lat*rad),Math.cos(lon*rad)*scale];
}

// Keep successive vertices near each other across the date line. Draw
// the clipped part again at the opposite edge of the cylindrical map.
function coast(g,ring){
  let prev=ring[0][0],west=prev,east=prev;
  const points=ring.map(([lon,lat])=>{
    const x=lon+360*Math.round((prev-lon)/360);
    prev=x;
    west=Math.min(west,x);east=Math.max(east,x);
    return [x,lat];
  });
  if(Math.abs(prev-points[0][0])>180){
    const pole=points[0][1]>0?90:-90;
    points.push([prev,pole],[points[0][0],pole]);
  }
  for(let offset=west < -180 ? 360 : 0;offset>=(east>180?-360:0);offset-=360){
    points.forEach(([lon,lat],i)=>g[i?'lineTo':'moveTo']((180+lon+offset)*6,(90-lat)*6));
    g.closePath();
  }
}

// Sample the Natural Earth coastlines once. Equally spaced parallels are
// thinned toward the poles so a dot occupies roughly the same surface area.
function continents(atlas){
  const map=document.createElement('canvas');
  map.width=2160;
  map.height=1080;
  const g=map.getContext('2d',{willReadFrequently:true});
  for(const land of feature(atlas,atlas.objects.land).features){
    for(const polygon of land.geometry.coordinates){
      g.beginPath();
      for(const ring of polygon)coast(g,ring);
      g.fill('evenodd');
    }
  }
  const pixels=g.getImageData(0,0,map.width,map.height).data;
  const points=[];
  for(let lat=-89.5;lat<=89.5;lat+=.86){
    const step=360/Math.ceil(420*Math.cos(lat*rad));
    for(let lon=-180;lon<180;lon+=step){
      const offset=(Math.floor((90-lat)*6)*2160+Math.floor((lon+180)*6))*4+3;
      if(pixels[offset]>90) points.push(...vector(lon,lat));
    }
  }
  return new Float32Array(points);
}
const terrain=document.querySelector('#terrain');
let land,drawTerrain,night;
async function fallback(){
  if(land)return;
  try{
    const atlas=await fetch(atlasURL);
    land=continents(await atlas.json());
    dirty=true;paint();
  }catch{console.warn('Fallback coastlines unavailable')}
  if(!drawTerrain){
    night=await nightPoints(vector).catch(()=>null);
    dirty=true;paint();
  }
}
async function initTerrain(){
  const timer=setTimeout(fallback,1700);
  try{
    drawTerrain=await createTerrain(terrain);
    dirty=true;paint();
  }catch(error){
    console.warn('Using fallback globe',error);
    fallback();
  }finally{clearTimeout(timer)}
}
terrain.addEventListener('webglcontextlost',event=>{
  event.preventDefault();
  drawTerrain=null;terrain.hidden=true;dirty=true;paint();fallback();
});
terrain.addEventListener('webglcontextrestored',initTerrain);
const ocean=document.createElement('canvas');
const surface=ocean.getContext('2d');
let dirty=true;
let sl,cl,sp,cp;
function project([x,y,z]){
  const depth=sl*x+cl*z;
  return [(cl*x-sl*z)*radius,(sp*depth-cp*y)*radius,cp*depth+sp*y];
}

function line(g,points,color,width=1){
  g.beginPath();
  let active=false;
  for(const point of points){
    const [x,y,z]=project(point);
    if(z>0) g[active?'lineTo':'moveTo'](x,y);
    active=z>0;
  }
  g.lineWidth=width;g.strokeStyle=color;g.stroke();
}
const grid=[];
for(let lat=-75;lat<=75;lat+=15) grid.push(Array.from({length:181},(_,i)=>vector(i*2,lat)));
for(let lon=0;lon<360;lon+=15){
  const end=lon%30===0?75:60;
  grid.push(Array.from({length:end+1},(_,i)=>vector(lon,i*2-end)));
}

function renderSurface(){
  const g=surface, w=ocean.width, mid=w/2;
  const scale=w/520;
  radius=w*.445;
  sl=Math.sin(longitude*rad);cl=Math.cos(longitude*rad);
  sp=Math.sin(latitude*rad);cp=Math.cos(latitude*rad);
  g.setTransform(1,0,0,1,mid,mid);
  g.clearRect(-mid,-mid,w,w);
  const sun=sunlight(Date.now());
  if(drawTerrain){
    drawTerrain(w,radius/mid,[cl,-sp*sl,cp*sl, 0,cp,sp, -sl,-sp*cl,cp*cl],sun);
    terrain.hidden=false;
    for(const points of grid)line(g,points,'#dae9ec14',.52*scale);
    dirty=false;
    return;
  }
  const grad=g.createRadialGradient(0,0,0,0,0,radius);
  for(const [p,c] of [[0,'#05101d'],[.7,'#061c30'],[.91,'#083852'],[.98,'#09657a'],[1,'#52d3e2']])grad.addColorStop(p,c);
  g.beginPath();g.arc(0,0,radius,0,tau);
  g.shadowColor='#12dffd';g.shadowBlur=15*scale;
  g.fillStyle=grad;g.fill();
  g.shadowBlur=0;g.strokeStyle='#acffff';g.lineWidth=1.2*scale;g.stroke();
  for(const points of grid) line(g,points,'#69cede38',.68*scale);
  const dot=Math.max(1.25,radius*.0095);
  const palette=['#3c7bcb','#409cd6','#51bde6','#50d2e8','#5de4e4','#76f8e0','#acfff0'];
  for(let i=0;i<(land?.length??0);i+=3){
    const x=land[i], y=land[i+1], z=land[i+2];
    const d=sl*x+cl*z;
    const depth=cp*d+sp*y;
    if(depth<=0) continue;
    const px=cl*x-sl*z, py=sp*d-cp*y;
    const light=x*sun[0]+y*sun[1]+z*sun[2];
    const tone=clamp(Math.floor(2+5*light+.6*Math.sin(i)),0,6);
    g.globalAlpha=clamp(.5+light*2,.24,1);
    g.fillStyle=palette[tone];
    g.fillRect(px*radius-dot/2,py*radius-dot/2,dot,dot);
  }
  g.fillStyle='#ffcb84';
  for(let i=0;i<(night?.length??0);i+=4){
    const x=night[i],y=night[i+1],z=night[i+2];
    const depth=sl*x+cl*z,light=x*sun[0]+y*sun[1]+z*sun[2];
    if(cp*depth+sp*y<=0||light>0)continue;
    g.globalAlpha=night[i+3]*Math.min(1,-light*8);
    g.fillRect((cl*x-sl*z)*radius,(sp*depth-cp*y)*radius,scale,scale);
  }
  g.globalAlpha=1;
  dirty=false;
}

const craft=document.querySelector('#station');
const hull=craft.getContext('2d');
const views=new Image();
views.onload=()=>paint();
views.src=stationViews;
let lastPose;

function stationPose(half){
  if(!station||!views.naturalWidth)return;
  const up=vector(station.lon,station.lat);
  const [x,y,z]=project(up);
  const orbitScale=1+station.height/6371;
  const sx=x*orbitScale,sy=y*orbitScale;
  const pixels=canvas.width/canvas.clientWidth;
  const span=clamp(canvas.clientWidth*.145,52,115);
  const focus=selection===station?clamp((z-.85)/.15,0,1):0;
  const size=(span+focus*(clamp(canvas.clientWidth*.32,106,218)-span))*pixels;
  if(z<0&&Math.hypot(sx,sy)+size*.58<radius)return;

  // Transport the forward direction into the view plane. This keeps the
  // truss across the flight path even when approaching the limb head-on.
  const next=vector(station.heading.lon,station.heading.lat);
  const [dx,dy,dz]=project(next.map((v,i)=>v-up[i]));
  const angle=Math.atan2(dy-y*dz/(1+z),dx-x*dz/(1+z))+Math.PI/2;
  const sun=sunlight(Date.now());
  const dot=up.reduce((sum,v,i)=>sum+v*sun[i],0);
  const eclipse=clamp((Math.sqrt(1-1/orbitScale**2)+dot)*24+.5,0,1);
  return {x:sx,y:sy,z,size,angle,eclipse,site:station,hitRadius:size*.49,
    left:50+sx*50/half,top:50+sy*50/half};
}

function drawStation(pose){
  craft.toggleAttribute('hidden',!pose);
  if(!pose)return;
  hits.push(pose);
  const {x,y,z,size,angle,eclipse,left,top}=pose;
  // Earthquake pulses repaint the overlay much more often than the ISS moves.
  if(lastPose&&lastPose.x===x&&lastPose.y===y&&lastPose.size===size&&lastPose.angle===angle&&lastPose.eclipse===eclipse)return;
  lastPose=pose;
  const dim=Math.ceil(size*1.26);
  if(craft.width!==dim)craft.width=craft.height=dim;
  craft.style.width=100*dim/canvas.width+'%';
  craft.style.left=left+'%';
  craft.style.top=top+'%';
  craft.style.setProperty('--light',1.06+.35*eclipse);
  hull.save();
  hull.clearRect(0,0,dim,dim);
  hull.translate(dim/2,dim/2);
  if(z<0){
    hull.beginPath();
    hull.rect(-dim/2,-dim/2,dim,dim);
    hull.moveTo(radius-x,-y);
    hull.arc(-x,-y,radius,0,tau);
    hull.clip('evenodd');
  }
  hull.rotate(angle);
  hull.imageSmoothingQuality='high';
  // The atlas runs from a grazing view to an overhead view.
  const frame=clamp(z*8,0,8),side=views.naturalWidth/3;
  const draw=i=>hull.drawImage(views,(i%3)*side,Math.floor(i/3)*side,side,side,-size/2,-size/2,size,size);
  const a=Math.floor(frame);
  hull.globalAlpha=1-(frame-a);
  draw(a);
  if(frame>a){
    hull.globalCompositeOperation='lighter';
    hull.globalAlpha=frame-a;
    draw(a+1);
  }
  hull.restore();
}

function pulsing(){
  return sites.length && !reduced.matches && !pause.classList.contains('stopped');
}
function paint(){
  if(!visible) return;
  if(dirty) renderSurface();
  const half=canvas.width/2, scale=canvas.width/520;
  ctx.setTransform(1,0,0,1,half,half);
  ctx.clearRect(-half,-half,2*half,2*half);
  ctx.drawImage(ocean,-half,-half);
  const pose=stationPose(half);
  ctx.save();
  if(pose&&pose.z>=0){
    ctx.beginPath();
    ctx.rect(-half,-half,half*2,half*2);
    ctx.moveTo(pose.x+pose.size*.48,pose.y);
    ctx.arc(pose.x,pose.y,pose.size*.48,0,tau);
    ctx.clip('evenodd');
  }
  ctx.setLineDash([5*scale,5*scale]);
  line(ctx,path,'#fffad3af',1.25*scale);
  ctx.restore();
  hits=[];
  for(const site of [...sites,madrid]){
    const [x,y,z]=project(vector(site.lon,site.lat));
    if(z<0 || Math.hypot(x,y)>half) continue;
    const strength=clamp((site.mag-4.5)/3,0,1);
    const size=scale*(site===selection?6:site.mag ? 3.2+strength*2 : 5);
    ctx.strokeStyle=site.color;
    ctx.fillStyle=site.color;
    if(site.mag && pulsing()){
      const period=2500-strength*1500;
      const phase=((performance.now()+site.time%period)%period)/period;
      ctx.globalAlpha=(1-phase)*(.66+strength*.34);
      ctx.lineWidth=scale*(1.4+strength*1.6);
      ctx.beginPath();
      ctx.arc(x,y,size*2+phase*scale*(12+strength*31),0,tau);
      ctx.stroke();
      ctx.globalAlpha=1;
    }
    ctx.beginPath();ctx.arc(x,y,size*2.15,0,tau);
    ctx.lineWidth=scale*1.35;ctx.stroke();
    ctx.shadowColor=site.color;ctx.shadowBlur=scale*9;
    ctx.beginPath();ctx.arc(x,y,size,0,tau);ctx.fill();
    ctx.shadowBlur=0;
    ctx.strokeStyle='#fff';ctx.stroke();
    hits.push({x,y,site});
  }
  drawStation(pose);
  const focus=hits.find(item=>item.site===selection);
  tip.hidden=!focus;
  if(focus){
    tip.textContent=focus.site.label;
    tip.style.left=clamp(50+focus.x*50/half,24,76)+'%';
    tip.style.top=clamp(50+focus.y*50/half-(focus.size?focus.size*27/half:3),14,96)+'%';
  }
}
let painted=0;
function animate(now){
  frame=0;
  if(!visible)return;
  if(goal){
    dirty=true;
    const delta=((goal.lon-longitude)%360+540)%360-180;
    const f=reduced.matches?1:.115;
    longitude+=delta*f;
    latitude+=(goal.lat-latitude)*f;
    if(Math.abs(delta)+Math.abs(goal.lat-latitude)<.05 || reduced.matches) goal=null;
  } else if(spin.ariaPressed==='true') {longitude+=.10;dirty=true}
  if(dirty||now-painted>32||!pulsing()){paint();painted=now}
  if(goal||spin.ariaPressed==='true'||pulsing())wake();
}
function wake(){if(!frame) frame=requestAnimationFrame(animate)}
new MutationObserver(wake).observe(pause,{attributes:true,attributeFilter:['class']});
reduced.addEventListener('change',wake);
function stop(){
  goal=null;selection=null;spin.ariaPressed='false';
}
export function locate(site){
  if(!site)return;
  stop();selection=site;goal=site;wake();
  if(canvas.getBoundingClientRect().bottom<canvas.clientHeight*.65 || canvas.getBoundingClientRect().top>innerHeight-canvas.clientHeight*.65)
    canvas.scrollIntoView({block:'center',behavior:reduced.matches?'instant':'smooth'});
}
export function earthquakes(list){
  if(selection?.mag) selection=list.find(q=>q.id===selection.id);
  sites=list;paint();wake();
}
export function orbit(now,track){
  if(station && selection===station) selection=now;
  station=now;
  if(track) path=track.map(p=>vector(p.lon,p.lat));
  paint();
}
const stage=document.querySelector('.instruments');
const rails=[...stage.querySelectorAll('.rail')];
function layout(animate=false,factor=1){
  const width=document.documentElement.clientWidth;
  const rail=clamp(width*.21,236,315);
  const normal=stage.parentElement.clientWidth;
  const available=Math.min(width*.98,normal+140);
  const limit=available-2*rail-16;
  const base=width<=950?Math.min(width*.82,540):Math.min(clamp(width*.375,468,600),limit-44);
  const max=Math.min(2.4,width*.98/base);
  // Give narrow desktops a first stop with the cards at the edges.
  const stopAtEdge=width>950&&base*zoom<limit-30&&base*zoom*factor>limit;
  zoom=clamp(stopAtEdge?limit/base:zoom*factor,.75,max);
  const size=base*zoom;
  const stacked=width<=950||size>limit+.5;
  const moving=animate&&!reduced.matches&&stacked!==stage.classList.contains('stacked');
  const previous=moving?rails.map(el=>el.getBoundingClientRect()):[];
  const spread=normal+Math.max(0,size-base)*.6;
  const span=stacked?normal:Math.min(available,Math.max(spread,size+2*rail+16));
  stage.style.setProperty('--diameter',size+'px');
  stage.style.setProperty('--rail',rail+'px');
  stage.style.setProperty('--span',span+'px');
  stage.classList.toggle('stacked',stacked);
  document.querySelector('.scene').style.setProperty('--extent',size+400+'px');
  document.querySelector('#in').disabled=zoom>=max;
  document.querySelector('#out').disabled=zoom<=.75;
  if(moving)rails.forEach((el,i)=>{
    const from=previous[i],to=el.getBoundingClientRect();
    el.animate([{transform:'translate('+(from.x-to.x)+'px,'+(from.y-to.y)+'px) scaleX('+from.width/to.width+')',opacity:.35},
      {transform:'none',opacity:1}],{duration:420,easing:'ease-out'});
  });
}
layout();
window.addEventListener('resize',()=>layout());
function magnify(factor){
  layout(true,factor);
}
function reset(){
  stop();zoom=1;layout(true);goal=home;wake();
}
document.querySelector('#in').onclick=()=>magnify(1.22);
document.querySelector('#out').onclick=()=>magnify(1/1.22);
document.querySelector('#reset').onclick=reset;
document.querySelector('#track').onclick=()=>locate(station);
document.querySelector('#madrid').onclick=()=>locate(madrid);
spin.onclick=()=>{
  const moving=spin.ariaPressed==='true';
  stop();spin.ariaPressed=String(!moving);wake();
};
canvas.onpointerdown=e=>{
  if(!e.isPrimary || e.button!==0) return;
  canvas.setPointerCapture(e.pointerId);
  dragging={x:e.clientX,y:e.clientY,lon:longitude,lat:latitude};
};
canvas.onpointermove=e=>{
  if(!dragging||!e.isPrimary)return;
  const dx=e.clientX-dragging.x,dy=e.clientY-dragging.y;
  if(Math.abs(dx)+Math.abs(dy)<4&&!dragging.moved)return;
  dragging.moved=true;stop();
  const rate=150/canvas.clientWidth;
  longitude=dragging.lon-dx*rate;
  latitude=clamp(dragging.lat+dy*rate,-89,89);
  dirty=true;wake();
};
canvas.onpointerup=e=>{
  if(!dragging||!e.isPrimary)return;
  if(!dragging.moved){
    const rect=canvas.getBoundingClientRect();
    const scale=canvas.width/rect.width;
    const x=(e.clientX-rect.left)*scale-canvas.width/2, y=(e.clientY-rect.top)*scale-canvas.width/2;
    const hit=hits.filter(p=>Math.hypot(x-p.x,y-p.y)<(p.hitRadius??17*scale)).sort((a,b)=>Math.hypot(x-a.x,y-a.y)-Math.hypot(x-b.x,y-b.y))[0];
    if(hit)locate(hit.site);
    else {selection=null;paint()}
  }
  dragging=null;
};
canvas.onpointercancel=()=>{dragging=null};
let lastZoom=-Infinity;
canvas.addEventListener('wheel',event=>{
  if(event.ctrlKey||event.metaKey||!event.deltaY)return;
  const rect=canvas.getBoundingClientRect();
  const distance=Math.hypot(event.clientX-rect.left-rect.width/2,event.clientY-rect.top-rect.height/2);
  if(distance>rect.width*.445)return;
  // Absorb trackpad momentum at a limit, then let a fresh gesture scroll the page.
  const atLimit=document.querySelector(event.deltaY<0?'#in':'#out').disabled;
  if(atLimit&&event.timeStamp-lastZoom>200)return;
  lastZoom=event.timeStamp;
  const unit=event.deltaMode===1?16:event.deltaMode===2?rect.height:1;
  event.preventDefault();
  if(!atLimit)magnify(Math.exp(clamp(-event.deltaY*unit*.0018,-.22,.22)));
},{passive:false});
canvas.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Home','+','=','-'].includes(e.key))return;
  e.preventDefault();stop();
  if(e.key==='Home')return reset();
  if(e.key==='-'||e.key==='+'||e.key==='=')return magnify(e.key==='-'?.85:1.18);
  longitude+=e.key==='ArrowLeft'?-10:e.key==='ArrowRight'?10:0;
  latitude=clamp(latitude+(e.key==='ArrowUp'?10:e.key==='ArrowDown'?-10:0),-89,89);dirty=true;wake();
};
new ResizeObserver(()=>{
  const size=Math.round(canvas.clientWidth*Math.min(2,Math.max(1.5,devicePixelRatio)));
  canvas.width=canvas.height=ocean.width=ocean.height=size;
  dirty=true;paint();
}).observe(canvas);
function refreshSun(){dirty=true;if(visible&&!document.hidden)wake()}
setInterval(refreshSun,10000);
document.addEventListener('visibilitychange',refreshSun);
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)refreshSun()}).observe(canvas);
initTerrain();
