const endpoint = "https://pmzvjimjnmejjxkpzcvs.supabase.co/rest/v1/pc_daily";
const apikey = "sb_publishable_fKui_BBcDFL3PXMiJR3b7w_KpNXQVdw";
const plot = document.querySelector("#plot");
const summary = document.querySelector("#summary");
const detail = document.querySelector("#detail");
const ranges = document.querySelectorAll("[data-range]");
const levels = ["#1b303a","#195253","#21877b","#36b79e","#6df4d4"];
const source = document.querySelector("#source");
const records = {active:new Map(),screen:new Map(),focus:new Map()};
const names = {active:"Active PC",screen:"Est. screen",focus:"Pomodoro"};
const sources = Object.keys(records);
function entries(date) {
  const day = key(date);
  return (source.value === "all" ? sources : [source.value])
    .filter(id => records[id].has(day))
    .map(id => ({name:names[id],minutes:records[id].get(day)}));
}
const dayMs = 86400000;
const madrid = new Intl.DateTimeFormat("sv-SE", {timeZone:"Europe/Madrid"});
const label = (date,options) => date.toLocaleDateString("en-GB",{timeZone:"UTC", ...options});
const key = date => date.toISOString().slice(0,10);
const duration = n => Math.floor(n/60)+"h "+(n%60)+"m";
const color = n => levels[!n ? 0 : Math.min(4,1+Math.floor(n/180))];
let range = 365;
let loading = false;
let failed = [];
let today;

function add(parent,tag,text="") {
  const node = document.createElement(tag);
  node.textContent = text;
  parent.append(node);
  return node;
}

function render() {
  plot.replaceChildren();
  detail.textContent = source.value === "all" ? "Active PC → estimated screen → Pomodoro · First available per day" : "Completed days only";
  const dates = Array.from({length:range},(_,i) => new Date(today-(range-i)*dayMs));
  const days = dates.map(entries);
  const values = days.map(day => day[0]?.minutes).filter(n => n !== undefined);
  const total = values.reduce((a,b) => a+b,0);
  const peak = Math.max(60,...values);
  if (loading) summary.textContent = "Loading daily totals…";
  else if (failed.length) {
    summary.textContent = failed.join(" and ")+" unavailable. ";
    add(summary,"button","Retry").onclick = load;
  } else summary.textContent = values.length
    ? source.value === "all" && new Set(days.flat().map(item => item.name)).size > 1
      ? values.length+" days recorded · Select a day for details"
      : duration(total)+" total · "+duration(Math.round(total/values.length))+" per recorded day"
    : "No records for this period.";

  const year = range === 365;
  const grid = add(plot,"div");
  grid.className = year ? "calendar" : "bars";
  const offset = (dates[0].getUTCDay()+6)%7;
  if (year) {
    grid.style.gridTemplateColumns = "34px repeat("+Math.ceil((range+offset)/7)+",minmax(0,1fr))";
    ["Mon","Wed","Fri"].forEach((day,i) => {
      const weekday = add(grid,"span",day);
      weekday.className = "weekday";
      weekday.style.gridArea = (2+i*2)+" / 1";
    });
  }
  dates.forEach((date,i) => {
    const n = days[i][0]?.minutes;
    const text = label(date,{day:"numeric",month:"short",year:"numeric"})+" · "+
      (days[i].map(item => item.name+" "+duration(item.minutes)).join(" · ") || "No record");
    const btn = add(grid,"button");
    btn.setAttribute("aria-label",text);
    btn.title = text;
    btn.onmouseenter = btn.onfocus = btn.onclick = () => { detail.textContent = text; };
    btn.style.setProperty("--level", color(n));
    if (year) {
      const col = 2+Math.floor((i+offset)/7);
      btn.className = "cell";
      btn.style.gridArea = ((i+offset)%7+2)+" / "+col;
      btn.tabIndex = i === range-1 ? 0 : -1;
      if (date.getUTCDate() === 1 && i < range-10)
        add(grid,"span",label(date,{month:"short"})).style.gridArea = "1 / "+col;
    } else {
      add(btn,"i").style.height = 80*(n||0)/peak+"%";
      add(btn,"span",range === 7 ? label(date,{weekday:"short"}) : i%5 === 0 ? String(date.getUTCDate()) : " ");
    }
  });
  const buttons = [...grid.querySelectorAll("button")];
  grid.onkeydown = e => {
    const step = {ArrowLeft:year?-7:-1,ArrowRight:year?7:1,ArrowDown:1,ArrowUp:-1}[e.key];
    if (!step) return;
    e.preventDefault();
    const next = buttons[buttons.indexOf(e.target)+step];
    if (!next) return;
    if (year) { e.target.tabIndex = -1; next.tabIndex = 0; }
    next.focus();
  };
  plot.scrollLeft = plot.scrollWidth;
}

async function fetchRows(table,columns) {
  const url = new URL(table,endpoint);
  url.searchParams.set("select","day,"+columns);
  url.searchParams.set("day","gte."+key(new Date(today-365*dayMs)));
  const response = await fetch(url,{headers:{apikey},signal:AbortSignal.timeout(10000),cache:"no-store"});
  if (!response.ok) throw new Error();
  return response.json();
}

async function load() {
  if (loading) return;
  today = Date.parse(madrid.format(new Date())+"T00:00:00Z");
  loading = true;
  render();
  try {
    const [active,history] = await Promise.allSettled([
      fetchRows("pc_daily","minutes"),fetchRows("pc_history","screen_minutes,focus_minutes")
    ]);
    failed = [];
    if (active.status === "fulfilled") {
      records.active = new Map(active.value.map(row => [row.day,row.minutes]));
    } else failed.push("Active time");
    if (history.status === "fulfilled") {
      records.screen.clear();
      records.focus.clear();
      for (const {day,screen_minutes,focus_minutes} of history.value) {
        if (screen_minutes != null) records.screen.set(day,screen_minutes);
        if (focus_minutes != null) records.focus.set(day,focus_minutes);
      }
    } else failed.push("History");
  } finally {
    loading = false;
    render();
  }
}

source.onchange = render;
ranges.forEach(btn => btn.onclick = () => {
  range = Number(btn.dataset.range);
  ranges.forEach(item => item.setAttribute("aria-pressed", String(item === btn)));
  render();
});
document.querySelectorAll(".legend i").forEach((el,i) => {
  el.style.background = levels[i];
  el.title = ["No time recorded","Under 3 hours","3–6 hours","6–9 hours","9+ hours"][i];
});
const stars = document.querySelector(".stars");
for (let i=0;i<60;i++) {
  const star = add(stars,"i");
  star.style.cssText = "top:"+Math.random()*27+"%;left:"+Math.random()*100+"%;animation-delay:-"+Math.random()*8+"s";
}
load();
new ResizeObserver(() => { plot.scrollLeft = plot.scrollWidth; }).observe(plot);
document.addEventListener("visibilitychange",() => {
  if (!document.hidden && (failed.length || key(new Date(today)) !== madrid.format(new Date()))) load();
});
