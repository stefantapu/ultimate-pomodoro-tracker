import {twoline2satrec,propagate,eciToGeodetic,gstime} from 'satellite.js';
import {earthquakes,locate,orbit} from './globe.js';
import projections from './world-population.json';
import {countPullRequests,query,weekEnd,weeklyActivity} from './github.js';

const $=id=>document.getElementById(id);
const minute=60000, hour=60*minute, day=24*hour;
const jobs=[], streams={}, history={}, statuses={}, urls={
  "quakes": "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_day.geojson",
  "weather": "https://api.open-meteo.com/v1/forecast?latitude=40.4168&longitude=-3.7038&current=temperature_2m,relative_humidity_2m,is_day,weather_code,wind_speed_10m&daily=sunrise,sunset&forecast_days=1&timezone=Europe%2FMadrid&timeformat=unixtime",
  "kp": "https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json",
  "tle": "https://celestrak.org/NORAD/elements/gp.php?CATNR=25544&FORMAT=TLE",
  "btc": "https://api.kraken.com/0/public/OHLC?pair=XBTUSD&interval=5",
  "eth": "https://api.kraken.com/0/public/OHLC?pair=ETHUSD&interval=5",
  "gold": "https://api.gold-api.com/price/XAU",
  "births": "https://api.worldbank.org/v2/country/WLD/indicator/SP.DYN.CBRT.IN?format=json&mrnev=1",
  "deaths": "https://api.worldbank.org/v2/country/WLD/indicator/SP.DYN.CDRT.IN?format=json&mrnev=1",
  "git": "https://github.com/search?type=pullrequests&q=is%3Apr+is%3Apublic",
  "forecast": "https://services.swpc.noaa.gov/text/3-day-solar-geomag-predictions.txt",
  "grid": "https://services.swpc.noaa.gov/products/noaa-scales.json",
  "sun": $('sun').href,
  "spots": "https://services.swpc.noaa.gov/json/solar-cycle/observed-solar-cycle-indices.json",
  "wind": "https://services.swpc.noaa.gov/products/summary/solar-wind-speed.json"
};
const format=(value,digits=0)=>value.toLocaleString('en-US',{maximumFractionDigits:digits,minimumFractionDigits:digits});
const madridClock=new Intl.DateTimeFormat('en-GB',{timeZone:'Europe/Madrid',hour:'2-digit',minute:'2-digit'});
const orbitFeeds=[
  ['AMSAT','https://www.amsat.org/tle/current/nasabare.txt','/api/pulse?id=tle'],
  ['CelesTrak',urls.tle],
  ['Where the ISS at','https://api.wheretheiss.at/v1/satellites/25544/tles?format=text']
];
const utc=ms=>new Date(ms).toISOString().slice(11,16);
const stamp=ms=>new Date(ms).toISOString().slice(0,16).replace('T',' ');
function requireData(ok){ if(!ok) throw Error('Invalid or stale feed'); }
function fresh(ms,age){ requireData(Number.isFinite(ms)&&ms<Date.now()+minute*20&&Date.now()-ms<age) }
function signal(detail){window.dispatchEvent(new CustomEvent('pulse-change',{detail}))}
// Reuse recent orbital elements across reloads. Never cache coordinates.
async function request(id){
  if(id==='git'){
    const now=Date.now();
    let weeks=weeklyActivity(now).weeks;
    try{
      const response=await fetch('/api/pulse?id=git',{signal:AbortSignal.timeout(7000)});
      requireData(response.ok);
      const data=await response.json();
      if(data.weeks?.length>=2)weeks=data.weeks;
      if(Number.isSafeInteger(data.today)&&dateKey(data.asOf)===dateKey(now))return data;
    }catch{ /* The direct request below uses a separate public quota. */ }
    const today=await countPullRequests(dateKey(now)).catch(()=>null);
    return {today,asOf:now,weeks};
  }
  if(id==='tle'){
    let saved;
    try {
      const cached=JSON.parse(localStorage.getItem('pulse-orbit'));
      if(cached&&cached.received<=Date.now()){
        saved=parseOrbit(cached);
        if(Date.now()-cached.received<4*hour)return saved;
      }
    } catch { /* Storage is optional. */ }
    for(const [provider,url,proxy] of orbitFeeds){
      try{
        const response=await fetch(proxy??url,{signal:AbortSignal.timeout(6500),referrerPolicy:'no-referrer'});
        requireData(response.ok);
        const result=parseOrbit({data:await response.text(),provider,received:Date.now()});
        return saved&&saved.epoch>result.epoch?saved:result;
      }catch{ /* Try the alternate TLE provider. */ }
    }
    if(saved)return saved;
    throw Error('Orbital elements unavailable');
  }
  const response=await fetch(urls[id],{signal:AbortSignal.timeout(12000),referrerPolicy:'no-referrer'});
  requireData(response.ok);
  if(id==='forecast')return response.text();
  if(id==='sun')return response.blob();
  return response.json();
}
function text(parent,tag,value){
  const el=document.createElement(tag);el.textContent=value;parent.append(el);return el;
}
function chart(values,color){
  const low=Math.min(...values),range=Math.max(...values)-low;
  const points=values.map((n,i)=>[100*i/(values.length-1),range ? 29-26*(n-low)/range : 16]);
  return '<svg class="chart" viewBox="0 0 100 32" preserveAspectRatio="none" aria-hidden="true"><polygon points="0,32 '+points.join(' ')+' 100,32" stroke="none" fill="'+color+'" opacity=".10"/><polyline points="'+points.join(' ')+'" stroke="'+color+'" vector-effect="non-scaling-stroke" stroke-width="1.7"/></svg>';
}
function feed(id,name,period,render,source=urls[id]){
  const line=document.createElement('div'), anchor=text(line,'a',name+' ↗'), status=text(line,'span','Loading…');
  statuses[id]=status;
  anchor.href=source;anchor.target='_blank';anchor.rel='noopener';
  $('feed-status').append(line);
  const job={due:0,run:async()=>{
    if(job.busy||document.hidden)return;
    job.busy=true;
    try{
      const data=await request(id);
      const when=await render(data);
      status.textContent=when;
      const root=$(id==='tle'?'iss':id);
      root.title=name+' · '+when;
      job.due=Date.now()+period;
      job.failed=false;
    } catch {
      job.failed=true;job.due=Date.now()+Math.min(period,5*minute);
      if(history[id])delete history[id];
      status.textContent='Unavailable';
      const root=$(id==='tle'?'iss':id);
      root.removeAttribute('title');
      root.textContent=name+' unavailable';
      if(id==='quakes')earthquakes([]);
      if(id==='kp')signal({kp:0});
      if(id==='weather')signal({night:0});
      if(id==='btc')signal({btc:0});
      if(id==='tle'){
        sat=null;orbit(null,[]);$('track').disabled=true;
        try{localStorage.removeItem('pulse-orbit')}catch{ /* Storage is optional. */ }
      }
    } finally {
      job.busy=false;
      $('retry').hidden=!jobs.some(j=>j.failed);
    }
  }};
  jobs.push(job);
}
$('sources-open').onclick=()=>$('credits').showModal();
$('retry').onclick=()=>jobs.filter(job=>job.failed).forEach(job=>job.run());
const conditions=[
  [[0],'Clear'],[[1],'Mostly clear'],[[2],'Partly cloudy'],[[3],'Overcast'],
  [[45,48],'Fog'],[[51,53,55,56,57],'Drizzle'],[[61,63,65,66,67,80,81,82],'Rain'],
  [[71,73,75,77,85,86],'Snow'],[[95,96,99],'Thunderstorms']
];
feed('weather','Open-Meteo',15*minute,({current:c,daily})=>{
  fresh(c.time*1000,90*minute);
  const rise=daily.sunrise[0]*1000,set=daily.sunset[0]*1000;
  requireData([daily.sunrise[0],daily.sunset[0],c.temperature_2m,c.relative_humidity_2m,c.wind_speed_10m,c.weather_code,c.is_day].every(Number.isFinite));
  signal({night:c.is_day?0:1});
  const season=['Winter','Spring','Summer','Autumn'][Math.floor(((new Date(c.time*1000).getUTCMonth()+1)%12)/3)];
  const icon=c.weather_code>1?'<path d="M6 19a5 5 0 0 1-1-10 7 7 0 0 1 13 1 4.5 4.5 0 0 1 0 9Z"/>':
    c.is_day?'<circle cx="12" cy="12" r="5"/><path d="M12 1v3m0 16v3M1 12h3m16 0h3M4 4l2 2m12 12 2 2M4 20l2-2M18 6l2-2"/>':'<path d="M21 14A9 9 0 0 1 10 3a9 9 0 1 0 11 11Z"/>';
  $('weather').innerHTML=`
    <div class="sky"><svg viewBox="0 0 24 24">${icon}</svg><strong class="num">${Math.round(c.temperature_2m)}°C</strong></div>
    <div class="info">${conditions.find(([codes])=>codes.includes(c.weather_code))?.[1]??'Weather code '+c.weather_code} · ${c.relative_humidity_2m}% humidity</div>
    <div class="measure"><span>Wind <strong>${Math.round(c.wind_speed_10m)} km/h</strong></span><span>${c.is_day?'Sunset':'Sunrise'} <strong>${madridClock.format(c.is_day?set:rise)}</strong></span></div>
    <a class="credit" href="https://open-meteo.com/">Open-Meteo ↗</a><span class="season">${season}</span>`;
  return 'Model · '+madridClock.format(c.time*1000)+' Madrid';
},'https://open-meteo.com/');
function quote(id,prices,period,change,label=id.toUpperCase(),unit='$'){
  requireData(prices.length>1&&prices.every(v=>Number.isFinite(v)&&v>0));
  const price=prices.at(-1),delta=change??100*(price/prices[0]-1);
  const up=delta>=0;
  $(id).innerHTML=`<span><b>${label}</b><br>${period}</span>
    ${chart(prices,up?'#69f5d4':'#ff917e')}
    <span><strong>${unit}${format(price,2)}</strong><span class="${up?'up':'down'}">${up?'+':''}${delta.toFixed(2)}%</span></span>`;
  return delta;
}
function showCrypto(id){
  const {prices,start}=history[id];
  const live=streams[id];
  const current=live && Date.now()-live.received<minute;
  const values=current?[...prices.slice(0,-1),live.last]:prices;
  const change=quote(id,values,'24h',current?live.change_pct:undefined);
  if(id==='btc')signal({btc:change});
  return current?'Stream · '+stamp(live.received):'5 min candle · '+stamp(start);
}
for(const id of ['btc','eth']){
  feed(id,'Kraken · '+id.toUpperCase(),minute,({result})=>{
    const rows=Object.values(result).find(Array.isArray);
    const start=rows.at(-1)[0]*1000;
    fresh(start,15*minute);
    const prices=rows.slice(-289).filter((_,i)=>i%6===0).map(row=>Number(row[4]));
    requireData(prices.length===49);
    history[id]={prices,start};
    return showCrypto(id);
  });
}
// Public trade updates augment the REST charts. Polling still works if
// the exchange or the visitor's network blocks web sockets.
let socket, reconnect;
function connect(){
  if(document.hidden||socket)return;
  const ws=new WebSocket('wss://ws.kraken.com/v2');
  socket=ws;
  ws.onopen=()=>ws.send(JSON.stringify({method:'subscribe',params:{channel:'ticker',symbol:['BTC/USD','ETH/USD']}}));
  ws.onmessage=event=>{
    const message=JSON.parse(event.data);
    if(message.channel!=='ticker')return;
    for(const trade of message.data){
      const id={'BTC/USD':'btc','ETH/USD':'eth'}[trade.symbol];
      if(!id||!Number.isFinite(trade.last)||trade.last<=0||!Number.isFinite(trade.change_pct))continue;
      streams[id]={...trade,received:Date.now()};
      if(history[id]){
        const label=showCrypto(id);
        statuses[id].textContent=label;
        $(id).title='Kraken · '+label;
      }
    }
  };
  ws.onclose=()=>{
    socket=null;
    if(!document.hidden)reconnect=setTimeout(connect,minute);
  };
}
document.addEventListener('visibilitychange',()=>{
  clearTimeout(reconnect);
  if(document.hidden)socket?.close();
  else connect();
});
function dateKey(ms){return new Date(ms).toISOString().slice(0,10)}
const indices={sp500:['S&P 500','GSPC'],euro50:['EURO STOXX 50','STOXX50E'],nikkei:['Nikkei 225','N225']};
for(const [id,[label,ticker]] of Object.entries(indices)){
  urls[id]='/api/pulse?id='+id;
  feed(id,label,10*minute,({prices,asOf})=>{
    fresh(asOf,8*day);
    quote(id,prices,'1mo · pts',undefined,label,'');
    return 'Delayed · '+stamp(asOf);
  },'https://finance.yahoo.com/quote/%5E'+ticker+'/history/');
}
let goldHistory;
feed('gold','Gold API',5*minute,async ({symbol,currency,price,updatedAt})=>{
  requireData(symbol==='XAU'&&currency==='USD'&&Number.isFinite(price)&&price>0);
  fresh(Date.parse(updatedAt),5*day);
  const date=dateKey(Date.parse(updatedAt));
  if(goldHistory?.date!==date){
    const from=dateKey(Date.parse(date)-day*30);
    const response=await fetch('https://api.frankfurter.dev/v2/rates?base=XAU&quotes=USD&from='+from+'&to='+date,{signal:AbortSignal.timeout(10000)});
    requireData(response.ok);
    const rows=(await response.json()).filter(row=>row.base==='XAU'&&row.quote==='USD'&&row.date<date);
    rows.sort((a,b)=>a.date.localeCompare(b.date));
    requireData(rows.length>=15);
    goldHistory={date,prices:rows.map(row=>row.rate)};
  }
  quote('gold',[...goldHistory.prices,price],'30d',undefined,'Gold / oz');
  return stamp(Date.parse(updatedAt));
});
let previous;
feed('quakes','USGS · M4.5+',minute,({features,metadata})=>{
  fresh(metadata.generated,10*minute);
  const list=features.filter(f=>f.properties.type==='earthquake'&&f.properties.mag>=4.5&&f.properties.time>Date.now()-day)
    .map(({properties:p,geometry:g,id})=>({
      lon:g.coordinates[0],lat:g.coordinates[1],mag:p.mag,time:p.time,id,
      place:p.place,label:'M'+p.mag.toFixed(1)+' · '+p.place,color:'#ff894e'
    })).sort((a,b)=>b.time-a.time);
  requireData(list.every(q=>[q.lon,q.lat,q.mag,q.time].every(Number.isFinite)));
  const recent=list.find(q=>previous&&!previous.has(q.id));
  if(recent)signal({quake:recent.mag});
  previous=new Set(list.map(q=>q.id));
  earthquakes(list);
  $('quakes').innerHTML=`<div class="row"><strong class="num">${list.length}</strong><span>Worldwide · M4.5+</span></div>`;
  for(const q of list.slice(0,4)){
    const row=text($('quakes'),'button','');row.className='event';
    text(row,'b','M'+q.mag.toFixed(1));
    text(row,'span',q.place);
    text(row,'time',utc(q.time));
    row.title=q.label+' · '+stamp(q.time)+' UTC';
    row.onclick=()=>locate(q);
  }
  return '24 h · '+stamp(metadata.generated);
});
feed('kp','NOAA SWPC',15*minute,data=>{
  const rows=data.slice(-24).map(row=>({n:parseFloat(row.Kp??row[1]),time:Date.parse((row.time_tag??row[0])+'Z')}));
  const last=rows.at(-1);
  fresh(last.time,9*hour);
  requireData(rows.length>1&&rows.every(row=>row.n>=0&&row.n<=9));
  signal({kp:last.n});
  $('kp').innerHTML=`<div class="row"><strong class="num">Kp ${last.n.toFixed(2)}</strong><span>${last.n>=5?'Storm':last.n>=4?'Active':last.n>=3?'Unsettled':'Quiet'}</span></div>
     ${chart(rows.map(row=>row.n),'#ffbc64')}<div class="info">Kp · 72h / 3h steps</div>`;
  return '3 h period · '+stamp(last.time);
});
feed('wind','NOAA · solar wind',15*minute,([reading])=>{
  const ms=Date.parse(reading.time_tag);
  fresh(ms,6*hour);
  requireData(Number.isFinite(reading.proton_speed)&&reading.proton_speed>0);
  $('wind').innerHTML='<span>Solar wind</span><strong>'+Math.round(reading.proton_speed)+' km/s</strong>';
  return stamp(ms);
});
feed('spots','NOAA · solar cycle',day,rows=>{
  const [before,last]=rows.filter(row=>Number.isFinite(row.ssn)&&row.ssn>=0).slice(-2);
  const month=Date.parse(last['time-tag']+'-01T00:00:00Z');
  fresh(month,100*day);
  const label=new Date(month).toLocaleDateString('en-GB',{month:'short',timeZone:'UTC'});
  const trend=last.ssn>before.ssn?'↑':last.ssn<before.ssn?'↓':'→';
  $('spots').innerHTML='<span>Sunspot number · '+label+'</span><strong>'+last.ssn+' '+trend+'</strong>';
  return last['time-tag']+' · Monthly';
});
let imageUrl;
feed('sun','NOAA · SUVI 304 Å',15*minute,async blob=>{
  const img=new Image();
  img.alt='Solar disk and corona in extreme ultraviolet';
  img.src=URL.createObjectURL(blob);
  try{await img.decode()}catch(error){URL.revokeObjectURL(img.src);throw error}
  if(imageUrl)URL.revokeObjectURL(imageUrl);
  imageUrl=img.src;
  $('sun').replaceChildren(img);
  return 'Retrieved · '+stamp(Date.now());
});
const shortDate=ms=>new Date(ms).toLocaleDateString('en-GB',{month:'short',day:'numeric',timeZone:'UTC'});
feed('forecast','NOAA · storm odds',hour,report=>{
  const dates=report.match(/^:Prediction_dates:([^\n]+)/m)?.[1].match(/\d{4}\s+\w{3}\s+\d{1,2}/g);
  const odds=report.match(/^Mid\/Major-Severe_Storm[ \t]+([\d \t]+)/m)?.[1].trim().split(/\s+/).map(Number);
  requireData(dates?.length===3&&odds?.length===3&&odds.every(n=>n>=0&&n<=100));
  const times=dates.map(date=>Date.parse(date+' 00:00 UTC'));
  requireData(times[0]<Date.now()+day&&times[2]+day>Date.now());
  $('forecast').innerHTML='<div>Major / severe storm · mid latitudes</div><div class="odds">'+times.map((ms,i)=>
    '<span>'+shortDate(ms)+' <b>'+odds[i]+'%</b></span>').join('')+'</div>';
  return shortDate(times[0])+' – '+shortDate(times[2]);
});
const gridEffects=['Below storm level','Weak fluctuations possible','High-latitude voltage alarms possible',
  'Voltage corrections may be needed','Voltage control problems possible','Blackouts possible'];
feed('grid','NOAA · grid outlook',30*minute,data=>{
  const days=[data[1],data[2],data[3]];
  const peak=Math.max(...days.map(d=>parseInt(d.G.Scale,10)));
  requireData(days.some(d=>d.DateStamp===dateKey(Date.now()))&&gridEffects[peak]);
  $('grid').innerHTML='<b>Power grid · G'+peak+'</b> '+gridEffects[peak];
  $('grid').classList.toggle('alert',peak>0);
  return days[0].DateStamp+' – '+days[2].DateStamp;
});
const broadcast=$('broadcast');
function watch(camera){
  const id=camera.dataset.video;
  const frame=document.createElement('iframe');
  frame.title=camera.textContent+' · Live from the ISS';
  frame.allow='autoplay; encrypted-media; picture-in-picture; fullscreen';
  frame.referrerPolicy='strict-origin-when-cross-origin';
  frame.src='https://www.youtube-nocookie.com/embed/'+id+'?autoplay=1&mute=1&playsinline=1';
  $('player').replaceChildren(frame);
  broadcast.querySelector('a').href='https://www.youtube.com/watch?v='+id;
  for(const button of broadcast.querySelectorAll('[data-video]'))button.ariaPressed=String(button===camera);
}
$('watch').onclick=()=>{
  broadcast.showModal();
  watch(broadcast.querySelector('[aria-pressed=true]'));
};
for(const camera of broadcast.querySelectorAll('[data-video]'))camera.onclick=()=>watch(camera);
broadcast.onclose=()=>$('player').replaceChildren();
let sat, lastTrack=0;
function position(ms){
  const date=new Date(ms),{position,velocity}=propagate(sat,date);
  const {latitude,longitude,height}=eciToGeodetic(position,gstime(date));
  const speed=Math.hypot(velocity.x,velocity.y,velocity.z);
  requireData([latitude,longitude,height,speed].every(Number.isFinite));
  return {lat:latitude*180/Math.PI,lon:longitude*180/Math.PI,height,speed,color:'#fff49a',label:'ISS · '+Math.round(height)+' km'};
}
function updateStation(){
  const now=Date.now();
  const pos=position(now);
  const ahead=position(now+10000);
  pos.heading={lon:ahead.lon,lat:ahead.lat};
  let track;
  if(now-lastTrack>30000){
    track=Array.from({length:181},(_,i)=>position(now+(i-90)*30000));
    lastTrack=now;
  }
  orbit(pos,track);
  const coordinate=(deg,pos,neg)=>Math.abs(deg).toFixed(2)+'°'+(deg>=0?pos:neg);
  $('iss').innerHTML=`<strong class="num">${coordinate(pos.lat,'N','S')} &nbsp;${coordinate(pos.lon,'E','W')}</strong>
    <div class="info">Orbit estimate · ${Math.round(pos.height)} km · ${pos.speed.toFixed(2)} km/s</div>`;
}
function parseOrbit(record){
  const lines=record.data.trim().split(/\r?\n/);
  const a=lines.find(s=>s.startsWith('1 25544')),b=lines.find(s=>s.startsWith('2 25544'));
  requireData(a&&b);
  const model=twoline2satrec(a,b);
  const epoch=(model.jdsatepoch-2440587.5)*day;
  fresh(epoch,7*day);
  return {model,epoch,record};
}
$('track').disabled=true;
feed('tle','ISS orbit',4*hour,({model,epoch,record})=>{
  sat=model;lastTrack=0;updateStation();$('track').disabled=false;
  try{localStorage.setItem('pulse-orbit',JSON.stringify(record))}catch{ /* Storage is optional. */ }
  const anchor=statuses.tle.previousElementSibling;
  const [name,url]=orbitFeeds.find(([name])=>name===record.provider)??orbitFeeds[record.backup?2:1];
  anchor.href=url;
  anchor.textContent=name+' ↗';
  return 'Orbit epoch · '+stamp(epoch);
});
const source=text($('feed-status'),'div','');
const un=text(source,'a','UN via Our World in Data ↗');
un.href='https://ourworldindata.org/grapher/population-and-demography?age=all&country=~OWID_WRL&indicator=population&sex=all&variant=medium';
un.target='_blank';un.rel='noopener';
text(source,'span','WPP 2024 · Medium');
function population(now){
  const date=new Date(now);
  const year=date.getUTCFullYear()-(date.getUTCMonth()<6?1:0);
  const start=Date.UTC(year,6,1),end=Date.UTC(year+1,6,1);
  const value=projections[year]+(projections[year+1]-projections[year])*(now-start)/(end-start);
  $('population').querySelector('strong').textContent=Number.isFinite(value)?format(value):'Unavailable';
}
for(const id of ['births','deaths']){
  feed(id,'World Bank · '+id,day,([,rows])=>{
    const {value,date}=rows[0];
    requireData(Number.isFinite(value)&&/^\d{4}$/.test(date));
    $(id).textContent=format(value,2)+' '+id+' per 1,000 · '+date;
    return date+' · Annual rate';
  });
}
feed('git','GitHub · public pull requests',5*minute,({weeks,today,asOf})=>{
  const values=weeks.map(([,count])=>count);
  requireData(values.every(n=>Number.isSafeInteger(n)&&n>=0));
  const last=weeks.length-1,latest=weekEnd(weeks[last][0]);
  const metric=today===null?values[last]:today;
  const period=today===null?'week to '+shortDate(latest):'today';
  const git=$('git');
  const focused=git.querySelector('input')===document.activeElement;
  const selected=focused?git.querySelector('input').valueAsNumber:last;
  git.innerHTML=`<div class="row"><strong class="num">${format(metric)}</strong><span>public PRs · ${period}</span></div>
    <div class="timeline">${chart(values,'#69f5d4')}<input type="range" min="0" max="${last}" value="${last}" aria-label="Public pull requests opened per week"></div>
    <div class="row"><span>${weeks.length} weeks</span><a target="_blank" rel="noopener"><output></output> ↗</a></div>`;
  const timeline=git.querySelector('.timeline'),slider=git.querySelector('input');
  function select(index){
    const [start,count]=weeks[index],end=weekEnd(start);
    const value=shortDate(start)+' – '+shortDate(end)+' · '+format(count);
    slider.value=index;
    slider.ariaValueText=value+' pull requests';
    timeline.style.setProperty('--cursor',index*100/last+'%');
    git.querySelector('output').textContent=value;
    git.querySelector('a').title='View public pull requests · '+start+' – '+end;
    git.querySelector('a').href='https://github.com/search?type=pullrequests&q='+encodeURIComponent(query(start+'..'+end));
  }
  slider.oninput=()=>select(slider.valueAsNumber);
  slider.onpointermove=e=>{
    if(e.pointerType==='mouse')select(Math.round(last*Math.min(1,Math.max(0,e.offsetX/slider.clientWidth))));
  };
  slider.onpointerleave=()=>{if(document.activeElement!==slider)select(last)};
  slider.onblur=()=>select(last);
  select(Math.min(selected,last));
  if(focused)slider.focus({preventScroll:true});
  return today===null?'Weekly through '+latest:'Checked · '+stamp(asOf);
});
function tick(){
  if(document.hidden)return;
  const now=Date.now();
  population(now);
  $('utc').textContent=new Date(now).toISOString().slice(11,19)+' UTC';
  $('local').textContent=madridClock.format(now);
  jobs.forEach(job=>{if(job.due<=now)job.run()});
  if(sat)updateStation();
}
tick();
setInterval(tick,1000);
document.addEventListener('visibilitychange',tick);
connect();
