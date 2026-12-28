import {feature} from 'topojson-client';
import atlasURL from 'world-atlas/land-50m.json?url';

const rad = Math.PI/180;
const tau = Math.PI*2;
const canvas = document.querySelector('#earth');
const ctx = canvas.getContext('2d');
const tip = document.querySelector('.marker-label');
const spin = document.querySelector('#spin');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
export const madrid = {lat:40.4168, lon:-3.7038, label:'Madrid', color:'#72ffce'};
let longitude=19, latitude=20, zoom=1, goal, selection, dragging, visible=false;
let sites=[], station, path=[], frame=0, radius, hits=[];
const clamp=(v,min,max)=>Math.max(min,Math.min(v,max));

function vector(lon,lat) {
  const scale=Math.cos(lat*rad);
  return [Math.sin(lon*rad)*scale,Math.sin(lat*rad),Math.cos(lon*rad)*scale];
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
      for(const ring of polygon){
        ring.forEach(([lon,lat],i)=>g[i?'lineTo':'moveTo']((180+lon)*6,(90-lat)*6));
        g.closePath();
      }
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
let land=new Float32Array();
fetch(atlasURL).then(response=>response.json()).then(atlas=>{
  land=continents(atlas);
  dirty=true;
  paint();
}).catch(()=>{
  canvas.insertAdjacentText('afterend','Coastlines unavailable. Reload to retry.');
});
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
for(let lon=0;lon<360;lon+=15) grid.push(Array.from({length:91},(_,i)=>vector(lon,i*2-90)));

function renderSurface(){
  const g=surface, w=ocean.width, mid=w/2;
  const scale=w/520;
  radius=w*.445*zoom;
  sl=Math.sin(longitude*rad);cl=Math.cos(longitude*rad);
  sp=Math.sin(latitude*rad);cp=Math.cos(latitude*rad);
  g.setTransform(1,0,0,1,mid,mid);
  g.clearRect(-mid,-mid,w,w);
  const grad=g.createRadialGradient(0,0,0,0,0,radius);
  for(const [p,c] of [[0,'#05101d'],[.7,'#061c30'],[.91,'#083852'],[.98,'#09657a'],[1,'#52d3e2']])grad.addColorStop(p,c);
  g.beginPath();g.arc(0,0,radius,0,tau);
  g.shadowColor='#12dffd';g.shadowBlur=15*scale;
  g.fillStyle=grad;g.fill();
  g.shadowBlur=0;g.strokeStyle='#acffff';g.lineWidth=1.2*scale;g.stroke();
  for(const points of grid) line(g,points,'#69cede38',.68*scale);
  const dot=Math.max(1.25,radius*.0095);
  const palette=['#3c7bcb','#409cd6','#51bde6','#50d2e8','#5de4e4','#76f8e0','#acfff0'];
  for(let i=0;i<land.length;i+=3){
    const x=land[i], y=land[i+1], z=land[i+2];
    const d=sl*x+cl*z;
    const depth=cp*d+sp*y;
    if(depth<=0) continue;
    const px=cl*x-sl*z, py=sp*d-cp*y;
    const tone=clamp(Math.floor(3.2-2.7*py-1.6*px+.6*Math.sin(i)),0,6);
    g.fillStyle=palette[tone];
    g.fillRect(px*radius-dot/2,py*radius-dot/2,dot,dot);
  }
  dirty=false;
}

function paint(){
  if(!visible) return;
  if(dirty) renderSurface();
  const half=canvas.width/2, scale=canvas.width/520;
  ctx.setTransform(1,0,0,1,half,half);
  ctx.clearRect(-half,-half,2*half,2*half);
  ctx.drawImage(ocean,-half,-half);
  ctx.setLineDash([5*scale,5*scale]);
  line(ctx,path,'#fffad3af',1.25*scale);
  ctx.setLineDash([]);
  hits=[];
  for(const site of [...sites,madrid,station].filter(Boolean)){
    const [x,y,z]=project(vector(site.lon,site.lat));
    if(z<0 || Math.hypot(x,y)>half) continue;
    const size=scale*(site===selection?6:site.mag ? 3.6 : 5);
    ctx.strokeStyle=site.color;
    ctx.fillStyle=site.color;
    ctx.beginPath();ctx.arc(x,y,size*2.15,0,tau);
    ctx.lineWidth=scale*1.35;ctx.stroke();
    ctx.shadowColor=site.color;ctx.shadowBlur=scale*9;
    ctx.beginPath();ctx.arc(x,y,size,0,tau);ctx.fill();
    ctx.shadowBlur=0;
    ctx.strokeStyle='#fff';ctx.stroke();
    hits.push({x,y,site});
  }
  const focus=hits.find(item=>item.site===selection);
  tip.hidden=!focus;
  if(focus){
    tip.textContent=focus.site.label;
    tip.style.left=clamp(50+focus.x*50/half,24,76)+'%';
    tip.style.top=clamp(50+focus.y*50/half-3,18,96)+'%';
  }
}
function animate(){
  frame=0;
  if(!visible)return;
  if(goal){
    const delta=((goal.lon-longitude)%360+540)%360-180;
    const f=reduced.matches?1:.115;
    longitude+=delta*f;
    latitude+=(goal.lat-latitude)*f;
    if(Math.abs(delta)+Math.abs(goal.lat-latitude)<.05 || reduced.matches) goal=null;
  } else if(spin.ariaPressed==='true') longitude+=.10;
  dirty=true;paint();
  if(goal||spin.ariaPressed==='true') frame=requestAnimationFrame(animate);
}
function wake(){if(!frame) frame=requestAnimationFrame(animate)}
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
  sites=list;paint();
}
export function orbit(now,track){
  if(station && selection===station) selection=now;
  station=now;
  if(track) path=track.map(p=>vector(p.lon,p.lat));
  paint();
}
function magnify(factor){
  zoom=clamp(zoom*factor,.75,2.4);dirty=true;paint();
}
function reset(){
  stop();zoom=1;goal={lon:19,lat:20};wake();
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
  const rate=150/(zoom*canvas.clientWidth);
  longitude=dragging.lon-dx*rate;
  latitude=clamp(dragging.lat+dy*rate,-89,89);
  wake();
};
canvas.onpointerup=e=>{
  if(!dragging||!e.isPrimary)return;
  if(!dragging.moved){
    const rect=canvas.getBoundingClientRect();
    const scale=canvas.width/rect.width;
    const x=(e.clientX-rect.left)*scale-canvas.width/2, y=(e.clientY-rect.top)*scale-canvas.width/2;
    const hit=hits.filter(p=>Math.hypot(x-p.x,y-p.y)<17*scale).sort((a,b)=>Math.hypot(x-a.x,y-a.y)-Math.hypot(x-b.x,y-b.y))[0];
    if(hit)locate(hit.site);
    else {selection=null;paint()}
  }
  dragging=null;
};
canvas.onpointercancel=()=>{dragging=null};
canvas.addEventListener('wheel',event=>{
  if(!event.shiftKey)return;
  event.preventDefault();
  magnify(Math.exp(clamp(-event.deltaY*.002,-.25,.25)));
},{passive:false});
canvas.onkeydown=e=>{
  if(!['ArrowLeft','ArrowRight','ArrowDown','ArrowUp','Home','+','=','-'].includes(e.key))return;
  e.preventDefault();stop();
  if(e.key==='Home')return reset();
  if(e.key==='-'||e.key==='+'||e.key==='=')return magnify(e.key==='-'?.85:1.18);
  longitude+=e.key==='ArrowLeft'?-10:e.key==='ArrowRight'?10:0;
  latitude=clamp(latitude+(e.key==='ArrowUp'?10:e.key==='ArrowDown'?-10:0),-89,89);wake();
};
new ResizeObserver(()=>{
  const size=Math.round(canvas.clientWidth*Math.min(2,Math.max(1.5,devicePixelRatio)));
  canvas.width=canvas.height=ocean.width=ocean.height=size;
  dirty=true;paint();
}).observe(canvas);
new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;if(visible)wake()}).observe(canvas);
