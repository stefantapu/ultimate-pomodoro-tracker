import { getCache } from '@vercel/functions';
import { countPullRequests, weeklyActivity, weekEnd } from '../profile/github.js';

const symbols = {sp500:'^GSPC',euro50:'^STOXX50E',nikkei:'^N225'};

// Fixed destinations only. Cache public quotes at the edge for all visitors.
async function index(symbol){
  const response=await fetch('https://query1.finance.yahoo.com/v8/finance/chart/'+encodeURIComponent(symbol)+'?range=1mo&interval=1d',{
    signal:AbortSignal.timeout(7000)
  });
  if(!response.ok)throw Error('Quote unavailable');
  const {meta,indicators,timestamp}=(await response.json()).chart.result[0];
  const values=indicators.quote[0].close;
  if(meta.symbol!==symbol || timestamp.length!==values.length)throw Error('Unexpected quote');
  const prices=values.filter(n=>Number.isFinite(n)&&n>0);
  if(prices.length<2 || !(meta.regularMarketPrice>0))throw Error('No price history');
  prices[prices.length-1]=meta.regularMarketPrice;
  return {prices,asOf:meta.regularMarketTime*1000};
}

async function activity(){
  const now=Date.now(),date=new Date(now).toISOString().slice(0,10);
  const cache=getCache({namespace:'forgetimer-github'});
  const key='public-pr-weeks-v1';
  const stored=await cache.get(key).catch(()=>null)??[];
  const {missing}=weeklyActivity(now,stored);
  // Limit backfill after eviction so one page view can't exhaust Search quotas.
  const [today,...newWeeks]=await Promise.all([
    countPullRequests(date).catch(()=>null),
    ...missing.slice(-3).map(async start=>{
      const count=await countPullRequests(start+'..'+weekEnd(start)).catch(()=>null);
      return count===null?null:[start,count];
    })
  ]);
  const updates=[...stored,...newWeeks.filter(Boolean)].sort(([a],[b])=>a.localeCompare(b)).slice(-52);
  if(newWeeks.some(Boolean))await cache.set(key,updates,{ttl:90*86400}).catch(()=>{});
  return {today,asOf:now,weeks:weeklyActivity(now,updates).weeks};
}

async function stationElements(){
  const response=await fetch('https://www.amsat.org/tle/current/nasabare.txt',{signal:AbortSignal.timeout(6000)});
  if(!response.ok)throw Error('Orbit unavailable');
  const pair=(await response.text()).match(/^1 25544[^\r\n]*\r?\n2 25544[^\r\n]*/m);
  if(!pair)throw Error('Missing ISS elements');
  return pair[0];
}

export default async function handle(req,res){
  const id=new URL(req.url,'http://localhost').searchParams.get('id');
  if(req.method!=='GET'||(!Object.hasOwn(symbols,id)&&id!=='git'&&id!=='tle')){
    res.statusCode=404;
    return res.end();
  }
  res.setHeader('Content-Type','application/json');
  try{
    if(id==='tle'){
      const pair=await stationElements();
      res.setHeader('Content-Type','text/plain; charset=utf-8');
      res.setHeader('Cache-Control','public, s-maxage=7200, stale-while-revalidate=14400');
      return res.end(pair);
    }
    const data=await (id==='git'?activity():index(symbols[id]));
    res.setHeader('Cache-Control',id==='git'?'public, s-maxage=300, stale-while-revalidate=60':'public, s-maxage=600, stale-while-revalidate=1800');
    res.end(JSON.stringify(data));
  }catch{
    res.statusCode=503;
    res.end(JSON.stringify({error:'Source unavailable'}));
  }
}
