// USNO approximate solar coordinates and Greenwich mean sidereal time.
// https://aa.usno.navy.mil/faq/sun_approx · https://aa.usno.navy.mil/faq/GAST
const rad=Math.PI/180;
const epoch=Date.UTC(2000,0,1,12);
export function sunlight(ms){
  const days=(ms-epoch)/86400000;
  const anomaly=(357.529+.98560028*days)*rad;
  const ecliptic=(280.459+.98564736*days+1.915*Math.sin(anomaly)+.020*Math.sin(2*anomaly))*rad;
  const tilt=(23.439-.00000036*days)*rad;
  const sidereal=(18.697375+24.065709824279*days)*15*rad;
  const ascension=Math.atan2(Math.cos(tilt)*Math.sin(ecliptic),Math.cos(ecliptic));
  const lon=ascension-sidereal;
  const y=Math.sin(tilt)*Math.sin(ecliptic);
  const scale=Math.sqrt(1-y*y);
  // Earth-fixed axes match the marker projection in globe.js.
  return [scale*Math.sin(lon),y,scale*Math.cos(lon)];
}
