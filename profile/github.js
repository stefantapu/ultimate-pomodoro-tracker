import baseline from './github-weeks.json' with {type:'json'};

const day=86400000;
const date=ms=>new Date(ms).toISOString().slice(0,10);
export const weekEnd=start=>date(Date.parse(start)+6*day);
export const query=range=>'is:pr is:public created:'+range;

export async function countPullRequests(range){
  const url=new URL('https://api.github.com/search/issues');
  url.searchParams.set('q',query(range));
  url.searchParams.set('per_page','1');
  const response=await fetch(url,{signal:AbortSignal.timeout(5000),referrerPolicy:'no-referrer'});
  if(!response.ok)throw Error('GitHub search unavailable');
  const {total_count,incomplete_results}=await response.json();
  if(incomplete_results!==false||!Number.isSafeInteger(total_count)||total_count<0)
    throw Error('Incomplete GitHub search');
  return total_count;
}

// Only completed Monday–Sunday UTC weeks. Never plot failed requests as zero.
export function weeklyActivity(now,updates=[]){
  const today=new Date(now);
  const monday=Date.parse(date(now))-(today.getUTCDay()+6)%7*day;
  const starts=Array.from({length:52},(_,i)=>date(monday-(52-i)*7*day));
  const counts=new Map([...baseline,...updates]);
  const missing=starts.filter(start=>!counts.has(start));
  const weeks=[];
  for(const start of starts.reverse()){
    if(!counts.has(start))break;
    weeks.unshift([start,counts.get(start)]);
  }
  return {weeks:weeks.length>=2?weeks:baseline,missing};
}
