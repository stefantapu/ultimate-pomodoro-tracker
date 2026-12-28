import {afterEach,expect,it,vi} from 'vitest';
import {weeklyActivity,weekEnd,countPullRequests} from './github.js';
import baseline from './github-weeks.json';

const week=7*86400000;
const start=Date.parse(baseline.at(-1)[0])+week;
const monday=new Date(start).toISOString().slice(0,10);

afterEach(()=>vi.unstubAllGlobals());

it('rolls over only at Monday 00:00 UTC and keeps 52 completed weeks',()=>{
  expect(new Date(start).getUTCDay()).toBe(1);
  expect(weeklyActivity(start+week-1)).toEqual({weeks:baseline,missing:[]});
  expect(baseline).toHaveLength(52);
  expect(weeklyActivity(start+week).missing).toEqual([monday]);
  const next=[monday,123];
  expect(weeklyActivity(start+week,[next]).weeks).toEqual([...baseline.slice(1),next]);
  expect(weekEnd('2026-12-28')).toBe('2027-01-03');
});

it('does not fill missing weeks with zeros',()=>{
  expect(weeklyActivity(start+week).weeks).toEqual(baseline);
});

it('searches only public PRs and rejects incomplete counts',async()=>{
  const fetch=vi.fn().mockResolvedValue({
    ok:true,json:async()=>({total_count:42,incomplete_results:true})
  });
  vi.stubGlobal('fetch',fetch);
  await expect(countPullRequests(monday)).rejects.toThrow('Incomplete');
  expect(fetch.mock.calls[0][0].searchParams.get('q')).toBe('is:pr is:public created:'+monday);
});
