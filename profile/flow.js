import vertex from "./flow.vert?raw";
import horizon from "./horizon.frag?raw";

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

function link(gl,vert,frag) {
  const program = gl.createProgram();
  function attach(type, source) {
    const shader = gl.createShader(type);
    gl.shaderSource(shader, source);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
    gl.attachShader(program,shader);
    gl.deleteShader(shader);
  }
  attach(gl.VERTEX_SHADER,vert);
  attach(gl.FRAGMENT_SHADER,frag);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  return program;
}

function start(gl) {
  const program = link(gl,vertex,fragment);
  const lens = link(gl,`
    attribute vec2 corner;
    uniform vec2 center, extent;
    varying vec2 uv;
    void main() {
      uv=corner;
      gl_Position=vec4(center+corner*extent,0.,1.);
    }`,horizon);
  const lensCenter=gl.getUniformLocation(lens,"center");
  const extent=gl.getUniformLocation(lens,"extent");
  const power=gl.getUniformLocation(lens,"power");
  const phase=gl.getUniformLocation(lens,"phase");
  const flare=gl.getUniformLocation(lens,"flare");
  const quad=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,quad);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const corner=gl.getAttribLocation(lens,"corner");
  gl.enableVertexAttribArray(corner);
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
  const loc = name => gl.getUniformLocation(program,name);
  const gravity = loc("gravity");
  const burst = loc("burst");
  const readings = loc("readings");
  const origin = loc("origin");
  const earth = document.querySelector("#earth");
  const data = [0,0,0,0];
  const desired = [0,0,0,0];
  let quakeAt=-Infinity;
  window.addEventListener("pulse-change",({detail})=>{
    if(Number.isFinite(detail.btc)) desired[0]=Math.tanh(detail.btc/4);
    if(Number.isFinite(detail.kp)) desired[1]=Math.min(1,detail.kp/9);
    if(Number.isFinite(detail.night)) desired[3]=detail.night;
    if(detail.quake && !paused && visible && !document.hidden){
      quakeAt=clock;
      desired[2]=Math.min(1,detail.quake/7);
    }
  });
  const screen = loc("screen"), pointer = loc("pointer"), time = loc("time"), weights = loc("weights");
  let visible = false, paused = reduced.matches, frame = 0, last = 0, clock = 0, count;
  let mode=0, changed=0, transition=0, force=0, held=false, pulseUntil=0;
  // Keep the explosion anchored to the last rendered hole, even if the pointer moves.
  let releasePending=false, released=-Infinity, interrupted=-Infinity;
  const blast=[0,0,0,0];
  const mix = [1,0,0], target = [.74,.45,0], mouse = [...target];
  const from = [...mix];

  function morph(index,seconds) {
    mode=index;
    changed=clock;
    transition=seconds;
    modes.forEach((b,i)=>{
      b.setAttribute("aria-pressed",String(index===i));
      from[i]=mix[i];
      if (!seconds) mix[i]=Number(i===index);
    });
  }

  function draw() {
    gl.useProgram(program);
    gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
    gl.vertexAttribPointer(a,4,gl.UNSIGNED_SHORT,true,0,0);
    gl.uniform1f(gravity,force);
    gl.uniform4fv(burst,blast);
    gl.uniform4fv(readings,data);
    gl.uniform1f(time,clock);
    gl.uniform3fv(pointer,mouse);
    gl.uniform3fv(weights,mix);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.drawArrays(gl.POINTS,0,count);
    const flashing=blast[3]>0 && blast[2]<.8 && !held;
    if (force>.001 || flashing) {
      gl.useProgram(lens);
      gl.bindBuffer(gl.ARRAY_BUFFER,quad);
      gl.vertexAttribPointer(corner,2,gl.FLOAT,false,0,0);
      const center=flashing ? blast : mouse;
      gl.uniform2f(lensCenter,center[0]*2-1,1-center[1]*2);
      gl.uniform2f(flare,blast[2],flashing ? blast[3] : 0);
      gl.uniform1f(power,force);
      gl.uniform1f(phase,clock);
      gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
      gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE);
    }
  }
  function tick(now) {
    frame = requestAnimationFrame(tick);
    if (now-last < 1000/60-1) return;
    const dt = Math.min((now-last)/1000,.06);
    clock += dt;
    last = now;
    if (clock-changed >= transition+5) morph((mode+1)%modes.length,4);
    const progress=transition ? Math.min(1,(clock-changed)/transition) : 1;
    const blend=progress*progress*(3-2*progress);
    if (releasePending && clock>=pulseUntil) {
      releasePending=false;
      released=clock;
      interrupted=Infinity;
      blast[0]=mouse[0];
      blast[1]=mouse[1];
      blast[3]=force;
      force=0;
    }
    if (blast[3]>0) {
      blast[2]=clock-released;
      if (blast[2]>=2.4 || clock-interrupted>.3) blast[3]=0;
      else if (clock>interrupted) blast[3]*=Math.exp(-dt*17);
    }
    const pressed=held || releasePending;
    for(let i=0;i<4;i++) data[i]+=(desired[i]-data[i])*(1-Math.exp(-dt*1.5));
    const age=clock-quakeAt;
    data[2]=age<3 ? desired[2]*Math.sin(age*5)*Math.exp(-age*1.4) : 0;
    force+=(Number(pressed)-force)*(1-Math.exp(-dt*(pressed?12:5)));
    for (let i=0;i<3;i++) {
      if (!releasePending) mouse[i] += (target[i]-mouse[i])*(1-Math.exp(-dt*(pressed?19:7)));
      mix[i] = from[i]+(Number(i===mode)-from[i])*blend;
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
    if(canvas.width!==Math.round(w*ratio))canvas.width=Math.round(w*ratio);
    if(canvas.height!==Math.round(h*ratio))canvas.height=Math.round(h*ratio);
    gl.viewport(0,0,canvas.width,canvas.height);
    const rect=earth.getBoundingClientRect();
    const unit=rect.width*.66;
    gl.useProgram(lens);
    gl.uniform2f(extent,unit*2/w,unit*2/h);
    gl.useProgram(program);
    gl.uniform3f(origin,.5,(rect.top+rect.height/2-canvas.getBoundingClientRect().top)/h,unit);
    gl.uniform3f(screen,w,h,ratio);
    count = Math.min(limit, Math.round(Math.min(w/1440,h/740)**1.55 * 215000 + 9000));
    draw();
  }
  new ResizeObserver(resize).observe(canvas);
  new ResizeObserver(resize).observe(earth);
  new ResizeObserver(resize).observe(document.querySelector('.instruments'));
  new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;update()}).observe(canvas);
  document.addEventListener("visibilitychange",update);
  reduced.onchange = () => {paused=reduced.matches;update()};
  pause.onclick = () => {paused=!paused;update()};
  modes.forEach((button,index)=>button.onclick=()=>{
    morph(index,paused?0:1.6);
    if (paused) draw();
  });
  function move(e) {
    if (paused || !visible || !e.isPrimary) return;
    const rect=canvas.getBoundingClientRect();
    target[0]=e.clientX/rect.width;
    target[1]=(e.clientY-rect.top)/rect.height;
    target[2]=target[1]>=0 && target[1]<1 ? 1 : 0;
  }
  window.addEventListener("pointermove",move,{passive:true});
  window.addEventListener("pointerdown",e=>{
    if (paused || !visible || !e.isPrimary || e.button!==0 ||
        e.target.closest("a,button,select,article,dialog,#earth,#activity")) return;
    move(e);
    if (!target[2]) return;
    held=true;
    releasePending=false;
    interrupted=clock;
    pulseUntil=clock+.22;
    if (force<.05) { mouse[0]=target[0]; mouse[1]=target[1]; }
  },{passive:true});
  function reset() { held=false; releasePending=false; target[2]=0; }
  document.addEventListener("pointerleave",e=>{if(e.pointerType==="mouse") reset()});
  window.addEventListener("blur",reset);
  window.addEventListener("pointerup",e=>{
    if (!e.isPrimary || !held) return;
    held=false;
    releasePending=true;
    if(e.pointerType!=="mouse") target[2]=0;
  });
  window.addEventListener("pointercancel",reset);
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
