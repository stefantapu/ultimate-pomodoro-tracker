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

async function additions(){
  const response=await fetch('https://api.github.com/repos/stefantapu/ultimate-pomodoro-tracker/stats/code_frequency',{
    signal:AbortSignal.timeout(7000),headers:{'User-Agent':'WorldPulse-Activity','Accept':'application/vnd.github+json'}
  });
  if(response.status!==200)throw Error('Code statistics unavailable');
  const rows=await response.json();
  if(!Array.isArray(rows)||!rows.length)throw Error('No statistics');
  return rows.slice(-52);
}

export default async function handle(req,res){
  const id=new URL(req.url,'http://localhost').searchParams.get('id');
  if(req.method!=='GET'||(!Object.hasOwn(symbols,id)&&id!=='git')){
    res.statusCode=404;
    return res.end();
  }
  res.setHeader('Content-Type','application/json');
  try{
    const data=await (id==='git'?additions():index(symbols[id]));
    res.setHeader('Cache-Control',id==='git'?'public, s-maxage=1800, stale-while-revalidate=3600':'public, s-maxage=600, stale-while-revalidate=1800');
    res.end(JSON.stringify(data));
  }catch{
    res.statusCode=503;
    res.end(JSON.stringify({error:'Source unavailable'}));
  }
}
