import vertex from "./flow.vert?raw";

const canvas = document.querySelector(".scene canvas");
const controls = document.querySelector(".motion");
const pause = controls.querySelector(".pause");
const reduced = matchMedia("(prefers-reduced-motion: reduce)");
const modes = [...controls.querySelectorAll("[data-mode]")];
const fragment = `
precision mediump float;
varying vec4 tint;
void main() { gl_FragColor=tint; }
`;

function start(gl) {
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER,vertex);
  attach(gl.FRAGMENT_SHADER,fragment);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA,gl.ONE);

  const limit = 260000;
  const particles = new Uint16Array(limit*4);
  let seed = 134298;
  for (let i=0;i<particles.length;i++) {
    seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
    particles[i] = seed >>> 16;
  }
  const buffer = gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,particles,gl.STATIC_DRAW);
  const a = gl.getAttribLocation(program,"seed");
  gl.enableVertexAttribArray(a);
  gl.vertexAttribPointer(a,4,gl.UNSIGNED_SHORT,true,0,0);
  const loc = name => gl.getUniformLocation(program,name);
  const screen = loc("screen"), pointer = loc("pointer"), time = loc("time"), weights = loc("weights");
  let visible = false, paused = reduced.matches, frame = 0, last = 0, clock = 0, count;
  let mode = 0;
  const mix = [1,0,0], target = [.74,.45,0], mouse = [...target];

  function draw() {
    gl.uniform1f(time,clock);
    gl.uniform3fv(pointer,mouse);
    gl.uniform3fv(weights,mix);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS,0,count);
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now-last < 1000/60-1) return;
    const dt = Math.min((now-last)/1000,.06);
    clock += dt;
    last = now;
    for (let i=0;i<3;i++) {
      mouse[i] += (target[i]-mouse[i])*(1-Math.exp(-dt*7));
      mix[i] += (Number(i===mode)-mix[i])*(1-Math.exp(-dt*4));
    }
    draw();
  }
  function update() {
    cancelAnimationFrame(frame);
    if (visible && !document.hidden && !paused && !canvas.hidden) frame = requestAnimationFrame(tick);
    pause.setAttribute("aria-label", paused ? "Play animation" : "Pause animation");
    pause.title = pause.getAttribute("aria-label");
    pause.classList.toggle("stopped",paused);
  }
  function resize() {
    const w=canvas.clientWidth, h=canvas.clientHeight, ratio=Math.min(devicePixelRatio,1.6);
    canvas.width=Math.round(w*ratio);
    canvas.height=Math.round(h*ratio);
    gl.viewport(0,0,canvas.width,canvas.height);
    gl.uniform3f(screen,w,h,ratio);
    count = Math.min(limit, Math.round(Math.min(w/1440,h/740)**1.55 * 215000 + 9000));
    draw();
  }
  new ResizeObserver(resize).observe(canvas);
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;update()}).observe(canvas);
  document.addEventListener("visibilitychange",update);
  reduced.onchange = () => {paused=reduced.matches;update()};
  pause.onclick = () => {paused=!paused;update()};
  modes.forEach((button,index)=>button.onclick=()=>{
    mode=index;
    modes.forEach((b,i)=>b.setAttribute("aria-pressed",String(index===i)));
    if (paused) {
      mix.forEach((_,i)=>mix[i]=Number(i===mode));
      draw();
    }
  });
  function move(e) {
    if (paused || !visible) return;
    const rect=canvas.getBoundingClientRect();
    target[0]=e.clientX/rect.width;
    target[1]=(e.clientY-rect.top)/rect.height;
    target[2]=target[1]<1 ? 1 : 0;
  }
  window.addEventListener("pointermove",move,{passive:true});
  window.addEventListener("pointerdown",move,{passive:true});
  document.addEventListener("pointerleave",()=>target[2]=0);
  window.addEventListener("pointerup",e=>{if(e.pointerType!=="mouse")target[2]=0});
  window.addEventListener("pointercancel",()=>target[2]=0);
  canvas.addEventListener("webglcontextlost",()=>{
    cancelAnimationFrame(frame);
    fallback();
  });
  resize();
  update();
  controls.hidden=false;
  canvas.classList.add("ready");
}

function fallback() {
  controls.hidden=true;
  canvas.hidden=true;
  canvas.parentElement.classList.add("fallback");
}

try {
  const gl=canvas.getContext("webgl",{alpha:false,antialias:false,depth:false,powerPreference:"low-power"});
  if (gl) start(gl);
  else fallback();
} catch(error) {
  fallback();
  console.warn("Particle background unavailable",error);
}
