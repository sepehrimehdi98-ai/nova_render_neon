/*! aura-fx (MIT), Copyright (c) 2026 Bles Software. Source pinned 464b3de894b27be4e0a1af2fcd0399c8847302a5. Full license: /licenses/aura-fx-MIT.txt. Nova adaptation: visibility, still-frame wake/stop, context recovery and DPR cap. */
// aura-fx core.
//
// One shared WebGL2 context drives every instance on the page. Browsers cap live
// GL contexts at ~16, and a component library is expected to survive a page with
// 30 of them, so each instance owns a cheap 2D canvas and the renderer blits into
// it. Cost is one drawImage per visible instance per frame.

export const PRELUDE = `#version 300 es
precision highp float;
out vec4 O;

uniform vec2  u_res;     // pixels
uniform float u_t;       // seconds, already scaled by speed
uniform vec2  u_mouse;   // 0..1, y up, smoothed
uniform float u_hover;   // 0..1, smoothed
uniform float u_prog;    // 0..1, caller supplied
uniform float u_amp;     // intensity, 1.0 = default
uniform float u_seed;
uniform vec3  u_c1, u_c2, u_c3;

#define PI  3.14159265359
#define TAU 6.28318530718

mat2 rot(float a){ float s=sin(a), c=cos(a); return mat2(c,-s,s,c); }

float hash11(float p){ p=fract(p*0.1031); p*=p+33.33; p*=p+p; return fract(p); }
float hash21(vec2 p){ vec3 q=fract(vec3(p.xyx)*0.1031); q+=dot(q,q.yzx+33.33); return fract((q.x+q.y)*q.z); }
vec2  hash22(vec2 p){ vec3 q=fract(vec3(p.xyx)*vec3(0.1031,0.1030,0.0973)); q+=dot(q,q.yzx+33.33); return fract((q.xx+q.yz)*q.zy); }
float hash31(vec3 p){ p=fract(p*0.3183099+0.1); p*=17.0; return fract(p.x*p.y*p.z*(p.x+p.y+p.z)); }

float noise(vec3 x){
  vec3 i=floor(x), f=fract(x);
  f=f*f*(3.0-2.0*f);
  return mix(mix(mix(hash31(i+vec3(0,0,0)),hash31(i+vec3(1,0,0)),f.x),
                 mix(hash31(i+vec3(0,1,0)),hash31(i+vec3(1,1,0)),f.x),f.y),
             mix(mix(hash31(i+vec3(0,0,1)),hash31(i+vec3(1,0,1)),f.x),
                 mix(hash31(i+vec3(0,1,1)),hash31(i+vec3(1,1,1)),f.x),f.y),f.z);
}
float noise2(vec2 x){ return noise(vec3(x,0.0)); }

float fbm(vec3 p){
  float a=0.5, s=0.0;
  for(int i=0;i<5;i++){ s+=a*noise(p); p*=2.02; a*=0.5; }
  return s;
}
float fbm2(vec2 p){ return fbm(vec3(p,0.0)); }
// 3 octaves: enough shape for a raymarch loop, a third of the cost of fbm().
float fbm3(vec3 p){ float a=0.5,s=0.0; for(int i=0;i<3;i++){ s+=a*noise(p); p*=2.03; a*=0.5; } return s; }

// Inigo Quilez cosine palette.
vec3 pal(float t, vec3 a, vec3 b, vec3 c, vec3 d){ return a+b*cos(TAU*(c*t+d)); }

float sdSphere(vec3 p, float r){ return length(p)-r; }
float sdBox(vec3 p, vec3 b){ vec3 q=abs(p)-b; return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0); }
float sdTorus(vec3 p, vec2 t){ vec2 q=vec2(length(p.xz)-t.x,p.y); return length(q)-t.y; }
float sdRoundBox(vec3 p, vec3 b, float r){ vec3 q=abs(p)-b+r; return length(max(q,0.0))+min(max(q.x,max(q.y,q.z)),0.0)-r; }
float sdRoundRect(vec2 p, vec2 b, float r){ vec2 q=abs(p)-b+r; return length(max(q,0.0))+min(max(q.x,q.y),0.0)-r; }

float smin(float a, float b, float k){ float h=clamp(0.5+0.5*(b-a)/k,0.0,1.0); return mix(b,a,h)-k*h*(1.0-h); }

// sRGB-ish tonemap so bright shader output does not clip to flat white.
vec3 tone(vec3 c){ c=max(c,0.0); c=c/(1.0+c); return pow(c,vec3(0.4545)); }
`;

export const EPILOGUE = `
void main(){
  vec2 uv = gl_FragCoord.xy / u_res;
  vec2 p  = (gl_FragCoord.xy*2.0 - u_res) / min(u_res.x, u_res.y);
  vec4 c  = fx(uv, p);
  O = vec4(clamp(c.rgb, 0.0, 1.0), clamp(c.a, 0.0, 1.0));
}
`;

const VERT = `#version 300 es
void main(){
  vec2 v = vec2((gl_VertexID<<1)&2, gl_VertexID&2);
  gl_Position = vec4(v*2.0-1.0, 0.0, 1.0);
}`;

const UNIFORMS = ['u_res','u_t','u_mouse','u_hover','u_prog','u_amp','u_seed','u_c1','u_c2','u_c3'];

function hexToRgb(h){
  h = String(h || '').trim().replace('#','');
  if (h.length === 3) h = h.split('').map(c => c + c).join('');
  if (!/^[0-9a-fA-F]{6}$/.test(h)) return null;
  return [parseInt(h.slice(0,2),16)/255, parseInt(h.slice(2,4),16)/255, parseInt(h.slice(4,6),16)/255];
}

class Renderer {
  constructor(){
    this.canvas = document.createElement('canvas');
    this.canvas.width = this.canvas.height = 2;
    this.gl = this.canvas.getContext('webgl2', {
      alpha: true, antialias: false, premultipliedAlpha: false,
      preserveDrawingBuffer: true, powerPreference: 'high-performance',
      failIfMajorPerformanceCaveat: false,
    });
    this.programs = new Map();
    this.instances = new Set();
    this.running = false;
    this.frames = 0;
    this.t0 = null;
    this.lost = !this.gl;
    if (this.gl) {
      this.canvas.addEventListener('webglcontextlost', e => { e.preventDefault(); this.lost = true; this.stop(); for(const inst of this.instances) inst.host.dataset.auraContextLost='true'; });
      this.canvas.addEventListener('webglcontextrestored', () => { this.programs.clear(); this.lost = false; this.gl.enable(this.gl.BLEND); this.gl.blendFuncSeparate(this.gl.SRC_ALPHA,this.gl.ONE_MINUS_SRC_ALPHA,this.gl.ONE,this.gl.ONE_MINUS_SRC_ALPHA); for(const inst of this.instances){delete inst.host.dataset.auraContextLost;inst.painted=false;} this.start(); });
      this.gl.enable(this.gl.BLEND);
      document.addEventListener('visibilitychange',()=>{if(document.hidden)this.stop();else this.start();});
      this.gl.blendFuncSeparate(this.gl.SRC_ALPHA, this.gl.ONE_MINUS_SRC_ALPHA, this.gl.ONE, this.gl.ONE_MINUS_SRC_ALPHA);
    }
  }

  compile(id, source){
    if (this.programs.has(id)) return this.programs.get(id);
    const gl = this.gl;
    const mk = (type, src) => {
      const sh = gl.createShader(type);
      gl.shaderSource(sh, src);
      gl.compileShader(sh);
      if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) {
        const log = gl.getShaderInfoLog(sh);
        gl.deleteShader(sh);
        throw new Error(`aura-fx: shader "${id}" failed to compile (contextLost=${gl.isContextLost()})\n${log}`);
      }
      return sh;
    };
    const frag = PRELUDE + source + EPILOGUE;
    const vs = mk(gl.VERTEX_SHADER, VERT);
    const fs = mk(gl.FRAGMENT_SHADER, frag);
    const prog = gl.createProgram();
    gl.attachShader(prog, vs); gl.attachShader(prog, fs); gl.linkProgram(prog);
    gl.deleteShader(vs); gl.deleteShader(fs);
    if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) {
      const log = gl.getProgramInfoLog(prog);
      gl.deleteProgram(prog);
      throw new Error(`aura-fx: shader "${id}" failed to link\n${log}`);
    }
    const loc = {};
    for (const u of UNIFORMS) loc[u] = gl.getUniformLocation(prog, u);
    const entry = { prog, loc };
    this.programs.set(id, entry);
    return entry;
  }

  add(inst){ this.instances.add(inst); this.start(); }
  remove(inst){ this.instances.delete(inst); }

  start(){
    if (this.running || this.lost || document.hidden) return;
    this.running = true;
    const loop = (now) => {
      if (!this.running) return;
      if (this.t0 === null) this.t0 = now;
      this.frame((now - this.t0) / 1000);
      if(this.running) this._raf = requestAnimationFrame(loop);
    };
    this._raf = requestAnimationFrame(loop);
  }

  stop(){ this.running = false; if (this._raf) cancelAnimationFrame(this._raf); }

  fit(w, h){
    const c = this.canvas;
    if (c.width < w || c.height < h) {
      c.width = Math.max(c.width, w);
      c.height = Math.max(c.height, h);
    }
  }

  frame(time){
    const gl = this.gl;
    if (!gl || this.lost) return;
    let drew = 0;
    for (const inst of this.instances) {
      if (!inst.visible || inst.w < 2 || inst.h < 2) continue;
      if (inst.still && inst.painted) continue;
      let entry;
      try { entry = this.compile(inst.effectId, inst.source); }
      catch (err) { inst.fail(); continue; }

      this.fit(inst.w, inst.h);
      gl.viewport(0, 0, inst.w, inst.h);
      gl.useProgram(entry.prog);
      gl.disable(gl.SCISSOR_TEST);
      gl.enable(gl.SCISSOR_TEST);
      gl.scissor(0, 0, inst.w, inst.h);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);

      const L = entry.loc;
      const elapsed=inst.lastFrameTime == null ? 0 : Math.min(.055,Math.max(0,time-inst.lastFrameTime));
      inst.lastFrameTime=time;
      if(!inst.still) inst.frozenTime+=elapsed*inst.speed;
      const t=inst.frozenTime + inst.timeOffset;
      inst.tick();
      gl.uniform2f(L.u_res, inst.w, inst.h);
      gl.uniform1f(L.u_t, t);
      gl.uniform2f(L.u_mouse, inst.mx, inst.my);
      gl.uniform1f(L.u_hover, inst.hoverSmooth);
      gl.uniform1f(L.u_prog, inst.progress);
      gl.uniform1f(L.u_amp, inst.intensity);
      gl.uniform1f(L.u_seed, inst.seed);
      gl.uniform3fv(L.u_c1, inst.c1);
      gl.uniform3fv(L.u_c2, inst.c2);
      gl.uniform3fv(L.u_c3, inst.c3);
      gl.drawArrays(gl.TRIANGLES, 0, 3);

      inst.blit(this.canvas);
      drew++;
    }
    if (drew > 0) this.frames++;
    // Stop between inactive and reduced-motion frames; visible updates wake the renderer.
    if (![...this.instances].some(inst=>inst.visible&&!inst.failed&&inst.w>=2&&inst.h>=2&&(!inst.still||!inst.painted))) this.stop();
  }
}

let renderer = null;
export function getRenderer(){
  if (!renderer) renderer = new Renderer();
  return renderer;
}

export const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

// One live effect bound to one host element.
export class Instance {
  constructor(host, effectId, source, opts = {}){
    this.host = host;
    this.effectId = effectId;
    this.source = source;
    this.canvas = document.createElement('canvas');
    this.canvas.style.cssText = 'display:block;width:100%;height:100%;';
    this.ctx = this.canvas.getContext('2d');
    this.w = this.h = 0;
    this.dpr = 1;
    this.visible = false;
    this.painted = false;
    this.failed = false;

    this.speed = 1;
    this.intensity = 1;
    this.progress = 0;
    this.seed = 0;
    this.timeOffset = 0;
    this.frozenTime = 2.2; this.lastFrameTime=null;
    this.still = reducedMotion();
    this.c1 = new Float32Array([1, 1, 1]);
    this.c2 = new Float32Array([0.45, 0.55, 1]);
    this.c3 = new Float32Array([1, 0.35, 0.75]);

    this.mx = 0.5; this.my = 0.5;
    this.mxT = 0.5; this.myT = 0.5;
    this.hover = 0; this.hoverSmooth = 0;

    this.set(opts);

    this._ro = new ResizeObserver(() => this.resize());
    this._ro.observe(host);
    this._io = new IntersectionObserver(entries => {
      this.visible = entries[entries.length - 1].isIntersecting;
      if (this.visible) getRenderer().start();
    }, { rootMargin: '120px' });
    this._io.observe(host);

    this._onMove = e => {
      const r = host.getBoundingClientRect();
      this.mxT = (e.clientX - r.left) / Math.max(r.width, 1);
      this.myT = 1 - (e.clientY - r.top) / Math.max(r.height, 1);
      this.painted = false;
    };
    this._onEnter = () => { this.hover = 1; this.painted = false; };
    this._onLeave = () => { this.hover = 0; this.painted = false; };
    host.addEventListener('pointermove', this._onMove, { passive: true });
    host.addEventListener('pointerenter', this._onEnter, { passive: true });
    host.addEventListener('pointerleave', this._onLeave, { passive: true });

    this.resize();
    getRenderer().add(this);
  }

  set(opts){
    if (opts.speed != null) this.speed = Number(opts.speed) || 0;
    if (opts.intensity != null) this.intensity = Number(opts.intensity);
    if (opts.progress != null) this.progress = Math.min(1, Math.max(0, Number(opts.progress)));
    if (opts.seed != null) this.seed = Number(opts.seed) || 0;
    for (const [key, slot] of [['color', 'c1'], ['color2', 'c2'], ['color3', 'c3']]) {
      if (opts[key] != null) {
        const rgb = hexToRgb(opts[key]);
        if (rgb) this[slot] = new Float32Array(rgb);
      }
    }
    if (opts.paused != null) { const next=!!opts.paused || reducedMotion(); if(next!==this.still)this.lastFrameTime=null; this.still=next; }
    this.painted = false;
    if (this.visible) getRenderer().start();
  }

  tick(){
    // Critically damped enough to feel physical without a spring library.
    const k = 0.12;
    this.mx += (this.mxT - this.mx) * k;
    this.my += (this.myT - this.my) * k;
    this.hoverSmooth += (this.hover - this.hoverSmooth) * k;
    this.painted = true;
  }

  resize(){
    const r = this.host.getBoundingClientRect();
    // Cap DPR: a 4x retina orb is invisible quality for 4x the fragments.
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    const w = Math.max(2, Math.round(r.width * this.dpr));
    const h = Math.max(2, Math.round(r.height * this.dpr));
    if (w === this.w && h === this.h) return;
    this.w = w; this.h = h;
    this.canvas.width = w; this.canvas.height = h;
    this.painted = false;
    if(this.visible) getRenderer().start();
  }

  blit(src){
    const H = src.height;
    this.ctx.clearRect(0, 0, this.w, this.h);
    // GL renders into the bottom-left of the shared canvas, which is already
    // y-flipped once the browser presents it, so this rect needs no flip.
    this.ctx.drawImage(src, 0, H - this.h, this.w, this.h, 0, 0, this.w, this.h);
  }

  fail(){
    this.failed = true;
    this.visible = false;
    this.host.setAttribute('data-aura-failed', '');
  }

  destroy(){
    getRenderer().remove(this);
    this._ro.disconnect();
    this._io.disconnect();
    this.host.removeEventListener('pointermove', this._onMove);
    this.host.removeEventListener('pointerenter', this._onEnter);
    this.host.removeEventListener('pointerleave', this._onLeave);
  }
}

// Deliberately reuses the shared renderer instead of probing with a throwaway
// canvas. Probing per element opens one GL context per call, and a page with 30
// elements blows past the browser's context cap, which reaps the shared context
// and takes every effect down with it.
export const webgl2Supported = () => !!getRenderer().gl;
