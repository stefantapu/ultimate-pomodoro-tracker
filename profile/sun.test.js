import {expect,it} from 'vitest';
import {sunlight} from './sun.js';

it('keeps sunlight normalized and reverses the lit hemisphere over 12 hours at the equinox',()=>{
  const noon=Date.parse('2026-03-20T12:00Z');
  const [x,y,z]=sunlight(noon);
  expect(Math.hypot(x,y,z)).toBeCloseTo(1,10);
  expect(Math.abs(y)).toBeLessThan(.01);
  expect(z).toBeGreaterThan(.999);
  expect(sunlight(noon+12*3600000)[2]).toBeLessThan(-.999);
});

it('lights the eastern hemisphere first and follows the axial tilt at each solstice',()=>{
  expect(sunlight(Date.parse('2026-03-20T06:00Z'))[0]).toBeGreaterThan(.999);
  expect(sunlight(Date.parse('2026-03-20T18:00Z'))[0]).toBeLessThan(-.999);
  const declination=date=>Math.asin(sunlight(Date.parse(date))[1])*180/Math.PI;
  expect(declination('2026-06-21T12:00Z')).toBeCloseTo(23.44,1);
  expect(declination('2026-12-21T12:00Z')).toBeCloseTo(-23.44,1);
});
