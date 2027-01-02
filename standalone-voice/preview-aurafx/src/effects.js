// The 26 WebGL effects. Each entry is a GLSL fragment that ends in
//   vec4 fx(vec2 uv, vec2 p)
// uv is 0..1 with y up, p is centred and aspect-corrected on the short edge.
// core.js supplies the version header, uniforms, noise/SDF helpers and main().

export const effects = {

// ── Agent orbs ──────────────────────────────────────────────────────────────

'plasma-orb': {
  title: 'Plasma orb',
  group: 'Orbs',
  blurb: 'Raymarched noise sphere. The thinking state for an agent.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
float mp(vec3 q){
  return length(q) - (0.92 + 0.22*u_amp*(fbm3(q*1.9 + vec3(0.0,0.0,u_t*0.45))-0.5));
}
vec3 nrm(vec3 q){
  vec2 e=vec2(0.004,0.0);
  return normalize(vec3(mp(q+e.xyy)-mp(q-e.xyy), mp(q+e.yxy)-mp(q-e.yxy), mp(q+e.yyx)-mp(q-e.yyx)));
}
vec4 fx(vec2 uv, vec2 p){
  float yaw = 0.6*(u_mouse.x-0.5)*u_hover;
  vec3 ro = vec3(0.0,0.0,-3.0), rd = normalize(vec3(p*1.30, 1.9));
  ro.xz *= rot(yaw); rd.xz *= rot(yaw);
  float t = 1.4, glow = 0.0; bool hit = false;
  for(int i=0;i<52;i++){
    vec3 q = ro+rd*t;
    float d = mp(q);
    glow += 0.010/(0.06+abs(d));
    if(d<0.003){ hit=true; break; }
    t += d*0.8;
    if(t>5.2) break;
  }
  vec3 col = vec3(0.0); float a = 0.0;
  if(hit){
    vec3 q = ro+rd*t, n = nrm(q);
    float fres = pow(1.0-max(dot(n,-rd),0.0), 2.6);
    float lam  = max(dot(n, normalize(vec3(0.55,0.75,-0.65))), 0.0);
    float core = fbm3(q*3.2 - vec3(0.0,0.0,u_t*0.7));
    col = mix(u_c2, u_c3, smoothstep(0.22,0.78,core));
    col *= 0.35 + 1.5*core;
    col = col*(0.18+1.05*lam) + u_c1*fres*1.6;
    a = 1.0;
  }
  vec3 halo = mix(u_c2,u_c3,0.5)*glow*0.42*u_amp;
  col += halo;
  return vec4(tone(col), max(a, min(glow*0.34, 0.9)));
}`
},

'neural-orb': {
  title: 'Neural orb',
  group: 'Orbs',
  blurb: 'A Fibonacci point cloud on a rotating sphere, lit by a travelling pulse.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  p *= 1.35;
  float yaw = u_t*0.35 + 0.9*(u_mouse.x-0.5)*u_hover;
  float pit = 0.25 + 0.5*(u_mouse.y-0.5)*u_hover;
  vec3 col = vec3(0.0); float a = 0.0;
  const int N = 56;
  float ga = PI*(3.0-sqrt(5.0));
  for(int i=0;i<N;i++){
    float fi = float(i);
    float y = 1.0 - 2.0*fi/float(N-1);
    float r = sqrt(max(0.0,1.0-y*y));
    float th = ga*fi;
    vec3 q = vec3(cos(th)*r, y, sin(th)*r);
    q.xz *= rot(yaw); q.yz *= rot(pit);
    float depth = q.z*0.5+0.5;
    vec2 sp = q.xy*(0.85+0.15*depth);
    float d = length(p-sp);
    // A pulse sweeps the sphere so it reads as thinking, not as a static dot ball.
    float pulse = smoothstep(0.55,1.0,sin(u_t*2.2 - fi*0.22)*0.5+0.5);
    float size = (0.014+0.020*depth)*(1.0+0.9*pulse*u_amp);
    float g = exp(-d*d/(size*size));
    vec3 c = mix(u_c2, u_c1, pulse);
    col += c*g*(0.35+0.9*depth)*(0.8+1.4*pulse);
    a += g*(0.4+0.6*depth);
  }
  float ring = smoothstep(0.02,0.0,abs(length(p)-1.02))*0.35*u_amp;
  col += u_c3*ring; a += ring;
  return vec4(tone(col), clamp(a,0.0,1.0));
}`
},

'liquid-orb': {
  title: 'Liquid orb',
  group: 'Orbs',
  blurb: 'Four metaballs melting into a chrome sphere. Raymarched, reflective.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
float mp(vec3 q){
  float d = sdSphere(q, 0.70);
  for(int i=0;i<4;i++){
    float f = float(i)*1.7 + u_seed;
    vec3 o = 0.52*vec3(sin(u_t*0.7+f), cos(u_t*0.55+f*1.3), sin(u_t*0.62+f*0.7));
    d = smin(d, sdSphere(q-o, 0.30+0.06*sin(u_t+f)), 0.34*u_amp);
  }
  return d;
}
vec3 nrm(vec3 q){ vec2 e=vec2(0.003,0.0);
  return normalize(vec3(mp(q+e.xyy)-mp(q-e.xyy), mp(q+e.yxy)-mp(q-e.yxy), mp(q+e.yyx)-mp(q-e.yyx))); }
vec3 env(vec3 r){
  float b = smoothstep(-0.6, 0.9, r.y);
  vec3 sky = mix(u_c2*0.30, mix(u_c3, u_c1, 0.35)*1.15, b);
  float band = smoothstep(0.975, 1.0, sin(r.y*9.0 + u_t*0.4)*0.5+0.5);
  return sky + u_c3*band*0.9 + pow(max(dot(r, normalize(vec3(0.5,0.7,-0.5))),0.0), 24.0)*2.0;
}
vec4 fx(vec2 uv, vec2 p){
  vec3 ro = vec3(0.0,0.0,-3.1), rd = normalize(vec3(p*1.25, 2.0));
  float yaw = 0.7*(u_mouse.x-0.5)*u_hover;
  ro.xz *= rot(yaw); rd.xz *= rot(yaw);
  float t = 1.3; bool hit = false;
  for(int i=0;i<64;i++){
    float d = mp(ro+rd*t);
    if(d<0.002){ hit=true; break; }
    t += d*0.85;
    if(t>5.0) break;
  }
  if(!hit) return vec4(0.0);
  vec3 q = ro+rd*t, n = nrm(q);
  vec3 r = reflect(rd, n);
  float fres = pow(1.0-max(dot(n,-rd),0.0), 3.0);
  vec3 col = env(r)*(0.35+0.65*fres) + u_c1*fres*0.5;
  col *= 0.9 + 0.35*max(dot(n, normalize(vec3(0.4,0.9,-0.3))), 0.0);
  return vec4(tone(col), 1.0);
}`
},

'voice-orb': {
  title: 'Voice orb',
  group: 'Orbs',
  blurb: 'Latitude rings that swell with level. Drive progress from your analyser.',
  defaults: { speed: 1, intensity: 1, progress: 0.55 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  p *= 1.3;
  float lvl = mix(0.25 + 0.25*(sin(u_t*3.1)*0.5+0.5), u_prog, step(0.001, u_prog));
  float r = length(p), ang = atan(p.y, p.x);
  vec3 col = vec3(0.0); float a = 0.0;
  for(int i=0;i<9;i++){
    float fi = float(i)/8.0;
    float base = 0.30 + fi*0.62;
    float wob = 0.055*u_amp*lvl*sin(ang*(2.0+fi*5.0) + u_t*(1.6+fi*2.2) + fi*7.0);
    float rr = base + wob;
    float w = 0.012 + 0.020*(1.0-fi);
    float line = smoothstep(w, 0.0, abs(r-rr));
    // Rings fade outward so the orb keeps a solid core instead of reading as noise.
    float fade = (1.0-fi*0.72)*(0.35+0.9*lvl);
    vec3 c = mix(u_c1, mix(u_c2,u_c3,fi), fi);
    col += c*line*fade;
    a += line*fade;
  }
  float core = smoothstep(0.30, 0.0, r);
  col += u_c1*core*(0.30+0.85*lvl); a += core*(0.4+0.6*lvl);
  return vec4(tone(col), clamp(a,0.0,1.0));
}`
},

// ── Backgrounds ─────────────────────────────────────────────────────────────

'aurora': {
  title: 'Aurora',
  group: 'Backgrounds',
  blurb: 'Curtains with vertical rays, not a blurred gradient. Resolution independent.',
  defaults: { speed: 0.6, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  float t = u_t*0.55;
  vec3 col = vec3(0.0); float a = 0.0;
  for(int i=0;i<4;i++){
    float fi = float(i);
    // Everything keys off uv, not p, so a 200px card and a 2000px hero get the
    // same curtain shape instead of one of them turning into smoke.
    float w = sin(uv.x*4.0 + t*0.70 + fi*2.3)*0.10
            + sin(uv.x*9.0 - t*0.50 + fi*4.1)*0.05
            + (fbm2(vec2(uv.x*3.0 + fi*7.0, t*0.25))-0.5)*0.40;
    float cy = 0.66 - fi*0.11 + w;
    float d = uv.y - cy;
    float thick = (0.085 + 0.045*fi)*mix(0.7, 1.4, clamp(u_amp*0.5,0.0,1.0));
    float band = exp(-d*d/(thick*thick));
    band *= 0.30 + 0.95*fbm2(vec2(uv.x*24.0 + fi*13.0, t*0.6));   // vertical rays
    band *= smoothstep(0.0, 0.30, uv.y);
    col += mix(u_c2, u_c3, fi/3.0)*band*1.6*u_amp;
    a += band;
  }
  col += u_c1*pow(clamp(a,0.0,1.0), 5.0)*0.30;
  return vec4(tone(col), clamp(a*1.25, 0.0, 1.0));
}`
},

'starfield': {
  title: 'Starfield',
  group: 'Backgrounds',
  blurb: 'Depth-layered warp field. Cursor steers it.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  vec2 drift = (u_mouse-0.5)*0.6*u_hover;
  vec3 col = vec3(0.0); float a = 0.0;
  for(int L=0;L<5;L++){
    float fl = float(L);
    float z = fract(u_t*0.06*(0.5+fl*0.28) + fl*0.31);
    float scale = mix(9.0, 2.2, z);
    vec2 g = (p + drift*(0.3+fl*0.25))*scale + vec2(fl*17.3, fl*31.7);
    vec2 cell = floor(g), f = fract(g)-0.5;
    for(int oy=-1;oy<=1;oy++) for(int ox=-1;ox<=1;ox++){
      vec2 o = vec2(float(ox), float(oy));
      vec2 rnd = hash22(cell+o+fl*11.0);
      if(rnd.x < 0.62) continue;
      vec2 sp = o + (rnd-0.5)*0.75 - f;
      float d = length(sp);
      float bright = (1.0-z)*(0.35+0.65*rnd.y)*u_amp;
      float tw = 0.72 + 0.28*sin(u_t*2.4 + rnd.x*40.0);
      float g2 = exp(-d*d*mix(260.0, 70.0, z))*bright*tw;
      vec3 c = mix(u_c1, mix(u_c2,u_c3,rnd.y), 0.45*rnd.x);
      col += c*g2; a += g2;
    }
  }
  return vec4(tone(col*3.0), clamp(a*2.8,0.0,1.0));
}`
},

'grid-tunnel': {
  title: 'Grid tunnel',
  group: 'Backgrounds',
  blurb: 'Infinite perspective floor with a horizon glow. Costs one raycast.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
float lines(vec2 g, float w){
  vec2 d = abs(fract(g)-0.5);
  vec2 f = fwidth(g)*1.2;
  vec2 l = smoothstep(w+f, w-f, d);
  return max(l.x, l.y);
}
vec4 fx(vec2 uv, vec2 p){
  p.y += 0.42;
  float horizon = 0.001;
  vec3 col = vec3(0.0); float a = 0.0;
  if(p.y < -horizon){
    float z = 1.0/(-p.y);
    vec2 g = vec2(p.x*z*1.1 + (u_mouse.x-0.5)*u_hover*2.0, z*1.1 - u_t*0.9);
    float grid = lines(g, 0.46);
    float fog = exp(-z*0.16);
    col += mix(u_c2, u_c1, 0.22)*grid*fog*2.0*u_amp;
    a += grid*fog*1.5;
    col += u_c3*fog*0.22; a += fog*0.18;
  }
  float glowY = smoothstep(0.55, 0.0, abs(p.y));
  col += mix(u_c3,u_c2,0.35)*glowY*glowY*1.15*u_amp;
  a += glowY*glowY*0.6;
  return vec4(tone(col), clamp(a,0.0,1.0));
}`
},

'volumetric-fog': {
  title: 'Volumetric fog',
  group: 'Backgrounds',
  blurb: 'Real raymarched density, not a blurred PNG. Light shafts included.',
  defaults: { speed: 0.7, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  vec3 ro = vec3(0.0,0.0,-2.5), rd = normalize(vec3(p, 1.6));
  vec3 lp = vec3(1.1*sin(u_t*0.25), 0.75, 0.4);
  float acc = 0.0; vec3 col = vec3(0.0);
  float t = 0.4;
  for(int i=0;i<28;i++){
    vec3 q = ro+rd*t;
    float dens = fbm3(q*1.25 + vec3(0.0, u_t*0.12, u_t*0.20)) - 0.42;
    if(dens > 0.0){
      float d = dens*0.13*u_amp;
      float lit = 1.0/(0.35+length(q-lp)*0.9);
      col += mix(u_c2, mix(u_c3, u_c1, 0.5), clamp(lit*0.45,0.0,1.0))*d*lit*4.6;
      acc += d*2.2;
    }
    t += 0.13;
    if(acc>1.0) break;
  }
  col += u_c3*pow(max(0.0, 1.0-length(p-(u_mouse*2.0-1.0))*0.9), 3.0)*0.35*u_amp;
  return vec4(tone(col), clamp(acc*1.1, 0.0, 1.0));
}`
},

'silk': {
  title: 'Silk',
  group: 'Backgrounds',
  blurb: 'Thin-film iridescence over a flowing surface. Every frame is a different colour.',
  defaults: { speed: 0.7, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  vec2 q = p*1.15;
  float w = fbm2(q*1.3 + vec2(u_t*0.10, -u_t*0.07));
  q += (vec2(w, fbm2(q*1.3+31.7 - vec2(u_t*0.08,0.0)))-0.5)*1.3*u_amp;
  float h = sin(q.x*3.1 + q.y*2.2 + u_t*0.6 + w*4.0);
  vec2 e = vec2(0.012, 0.0);
  float hx = sin((q.x+e.x)*3.1 + q.y*2.2 + u_t*0.6 + w*4.0) - h;
  float hy = sin(q.x*3.1 + (q.y+e.x)*2.2 + u_t*0.6 + w*4.0) - h;
  vec3 n = normalize(vec3(-hx, -hy, e.x*3.0));
  vec3 v = normalize(vec3(0.0,0.0,1.0));
  float fres = pow(1.0-abs(dot(n,v)), 2.0);
  // Thin-film: phase shift by view angle gives the oil-slick colour ramp.
  float film = fres*7.0 + h*0.6 + u_t*0.05;
  vec3 irid = pal(film, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.0,0.33,0.67));
  vec3 col = mix(u_c2*0.35, irid*u_c1, clamp(fres*1.6,0.0,1.0));
  col += u_c3*pow(fres,3.0)*0.8;
  return vec4(tone(col*1.25), 1.0);
}`
},

'dot-wave': {
  title: 'Dot wave',
  group: 'Backgrounds',
  blurb: 'A dot matrix on a 3D wave. Reads as depth, costs a grid lookup.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  vec3 col = vec3(0.0); float a = 0.0;
  vec2 g = p*7.0;
  vec2 cell = floor(g), f = fract(g)-0.5;
  for(int oy=-1;oy<=1;oy++) for(int ox=-1;ox<=1;ox++){
    vec2 o = vec2(float(ox),float(oy));
    vec2 c = cell+o;
    float wave = sin(length(c - (u_mouse*2.0-1.0)*7.0)*0.55 - u_t*2.0)*0.5+0.5;
    float lift = wave*0.34*u_amp;
    vec2 sp = o - f + vec2(0.0, lift);
    float d = length(sp);
    float rad = 0.055 + 0.10*wave;
    float dot_ = smoothstep(rad, rad*0.35, d);
    vec3 cc = mix(u_c2, u_c1, wave);
    col += cc*dot_*(0.55+2.0*wave);
    a += dot_*(0.5+1.2*wave);
  }
  return vec4(tone(col), clamp(a,0.0,1.0));
}`
},

// ── Surfaces ────────────────────────────────────────────────────────────────

'liquid-metal': {
  title: 'Liquid metal',
  group: 'Surfaces',
  blurb: 'Flowing chrome with an environment reflection. Wrap a card or a button.',
  defaults: { speed: 0.8, intensity: 1 },
  glsl: `
vec3 env(vec3 r){
  float b = smoothstep(-0.8, 1.0, r.y);
  vec3 c = mix(u_c2*0.40, mix(u_c3, u_c1, 0.42)*1.2, b);
  c += u_c3*smoothstep(0.95,1.0, sin(r.y*7.0+u_t*0.3)*0.5+0.5)*1.1;
  c += pow(max(dot(r, normalize(vec3(0.35,0.85,0.4))),0.0), 40.0)*2.2;
  return c;
}
vec4 fx(vec2 uv, vec2 p){
  vec2 q = p*1.2 + vec2(u_t*0.05, 0.0);
  float h = fbm2(q*0.85 + vec2(0.0, u_t*0.18));
  h = h + 0.40*fbm2(q*1.9 - vec2(u_t*0.13, 0.0));
  vec2 e = vec2(0.014, 0.0);
  float hx = fbm2((q+e.xy)*0.85 + vec2(0.0,u_t*0.18)) + 0.40*fbm2((q+e.xy)*1.9 - vec2(u_t*0.13,0.0)) - h;
  float hy = fbm2((q+e.yx)*0.85 + vec2(0.0,u_t*0.18)) + 0.40*fbm2((q+e.yx)*1.9 - vec2(u_t*0.13,0.0)) - h;
  vec3 n = normalize(vec3(-hx*u_amp*9.0, -hy*u_amp*9.0, 1.0));
  vec3 v = normalize(vec3(p*0.4, -1.0));
  vec3 r = reflect(v, n);
  float fres = pow(1.0-abs(dot(n, -v)), 2.2);
  vec3 col = env(r)*(0.55+0.75*fres);
  col += vec3(1.0)*pow(max(r.y,0.0), 18.0)*0.6;
  return vec4(tone(col*1.05), 1.0);
}`
},

'glass-refract': {
  title: 'Glass refract',
  group: 'Surfaces',
  blurb: 'A rounded slab that actually bends what is behind it, with edge dispersion.',
  defaults: { speed: 0.5, intensity: 1 },
  glsl: `
vec3 back(vec2 q){
  float g = fbm2(q*2.1 + vec2(u_t*0.10, u_t*0.06));
  vec3 c = mix(u_c2*0.5, u_c3*0.9, g);
  c += u_c1*smoothstep(0.75,1.0,fbm2(q*4.0 - u_t*0.08))*0.5;
  return c*0.55;
}
vec4 fx(vec2 uv, vec2 p){
  vec2 b = vec2(0.72, 0.42);
  float d = sdRoundRect(p, b, 0.24);
  float inside = smoothstep(0.004, -0.004, d);
  // Height field of the slab: a dome that flattens in the middle, so refraction
  // concentrates at the rim the way real glass does.
  float hgt = sqrt(max(0.0, 1.0 - pow(clamp(-d/0.30, 0.0, 1.0)-1.0, 2.0)));
  vec2 grad = normalize(vec2(
    sdRoundRect(p+vec2(0.004,0.0), b, 0.24) - sdRoundRect(p-vec2(0.004,0.0), b, 0.24),
    sdRoundRect(p+vec2(0.0,0.004), b, 0.24) - sdRoundRect(p-vec2(0.0,0.004), b, 0.24)) + 1e-6);
  vec2 off = grad*(1.0-hgt)*0.30*u_amp;
  vec3 col = back(p);
  vec3 g1 = back(p + off*0.92);
  vec3 g2 = back(p + off*1.00);
  vec3 g3 = back(p + off*1.08);
  vec3 refr = vec3(g1.r, g2.g, g3.b)*1.35 + 0.06;
  float rim = smoothstep(0.055, 0.0, abs(d))*1.0;
  float sheen = pow(max(0.0, dot(normalize(vec2(0.6,0.8)), grad)), 3.0)*rim;
  col = mix(col, refr, inside);
  col += u_c1*(rim*0.30 + sheen*0.9)*inside;
  col += u_c1*rim*0.22;
  return vec4(tone(col), 1.0);
}`
},

'holo-foil': {
  title: 'Holo foil',
  group: 'Surfaces',
  blurb: 'Trading-card holographic foil. Tilts to the cursor, rainbow follows.',
  defaults: { speed: 0.6, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  vec2 m = (u_mouse-0.5)*2.0;
  vec2 tilt = m*mix(0.25, 1.0, u_hover);
  float ang = dot(normalize(p - tilt*0.8 + 1e-5), normalize(vec2(0.8,0.6)));
  float band = ang*3.2 + length(p-tilt)*2.0 + u_t*0.25;
  vec3 rainbow = pal(band, vec3(0.5), vec3(0.5), vec3(1.0), vec3(0.0,0.33,0.67));
  // Micro-scratch layer: without it foil looks like a plain gradient.
  float scr = fbm2(vec2(p.x*40.0 + p.y*6.0, p.y*90.0))*0.5 + fbm2(p*120.0)*0.5;
  float sparkle = smoothstep(0.80, 0.98, hash21(floor(p*160.0)) * (0.6+0.4*sin(u_t*3.0+hash21(floor(p*160.0))*30.0)));
  float sheen = pow(max(0.0, 1.0-length(p-tilt)*0.85), 2.4);
  vec3 col = mix(u_c2*0.25, rainbow*u_c1, clamp(sheen*u_amp,0.0,1.0));
  col *= 0.72 + 0.55*scr;
  col += vec3(1.0)*sparkle*sheen*1.1;
  col += u_c3*pow(sheen,4.0)*0.5;
  return vec4(tone(col*1.2), 1.0);
}`
},

'beam-border': {
  title: 'Beam border',
  group: 'Surfaces',
  blurb: 'A light beam running the perimeter of a rounded rect. Any radius, any size.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  vec2 b = vec2(0.90, 0.58);
  float rad = 0.22;
  float d = abs(sdRoundRect(p, b, rad));
  float w = 0.020;
  float edge = smoothstep(w, 0.0, d);
  // Perimeter parameter: angle around the box is close enough for a beam and
  // costs nothing next to an arc-length solve.
  float ang = atan(p.y/max(b.y,1e-4), p.x/max(b.x,1e-4));
  float s = ang/TAU + 0.5;
  vec3 col = vec3(0.0); float a = 0.0;
  for(int i=0;i<2;i++){
    float head = fract(u_t*0.28 + float(i)*0.5);
    float dist = fract(s - head + 1.0);
    float beam = pow(1.0 - dist, 16.0/max(u_amp,0.2));
    vec3 c = mix(u_c2, u_c3, float(i));
    col += c*edge*beam*4.2;
    a += edge*beam*1.4;
    float halo = smoothstep(0.12, 0.0, d)*beam*0.9;
    col += c*halo; a += halo*0.7;
  }
  col += u_c1*edge*0.26; a += edge*0.30;
  return vec4(tone(col), clamp(a,0.0,1.0));
}`
},

'caustics': {
  title: 'Caustics',
  group: 'Surfaces',
  blurb: 'Pool-floor light. Cheap, hypnotic, tiles forever.',
  defaults: { speed: 0.8, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  // The large constant offset is load-bearing: it puts the iteration into the
  // region where the reciprocal lengths interfere instead of saturating.
  vec2 q = mod(uv*TAU*3.0, TAU) - 250.0;
  vec2 i = q;
  float c = 1.0;
  float inten = 0.005;
  const int ITER = 5;
  for(int n=0;n<ITER;n++){
    float t = u_t*0.45*(1.0 - 3.5/float(n+1));
    i = q + vec2(cos(t - i.x) + sin(t + i.y), sin(t - i.y) + cos(t + i.x));
    c += 1.0/length(vec2(q.x/(sin(i.x+t)/inten), q.y/(cos(i.y+t)/inten)));
  }
  c /= float(ITER);
  c = 1.17 - pow(c, 1.4);
  float g = pow(abs(c), 8.0)*u_amp;
  vec3 col = u_c2*0.22 + mix(u_c2, u_c1, clamp(g*1.4,0.0,1.0))*g*2.2;
  col += u_c3*pow(abs(c), 15.0)*2.0;
  return vec4(tone(col*1.5), 1.0);
}`
},

// ── Interaction ─────────────────────────────────────────────────────────────

'magnet-glow': {
  title: 'Magnet glow',
  group: 'Interaction',
  blurb: 'A light that is pulled toward the cursor and lags behind it. Hover targets.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  vec2 m = (u_mouse-0.5)*2.0;
  vec2 aim = m*mix(0.0, 1.0, u_hover);
  float d = length(p-aim);
  float core = exp(-d*d*7.0/max(u_amp,0.2));
  float ring = smoothstep(0.05,0.0,abs(d-0.34-0.05*sin(u_t*2.0)))*0.5*u_hover;
  vec3 col = u_c1*core*1.5 + mix(u_c2,u_c3,0.5)*(core*core*1.6 + ring);
  float grain = (hash21(p*420.0 + u_t)-0.5)*0.05;
  col += grain;
  float a = clamp(core*1.2 + ring, 0.0, 1.0);
  return vec4(tone(col), a);
}`
},

'ripple': {
  title: 'Ripple',
  group: 'Interaction',
  blurb: 'Concentric rings from the pointer. Drop it over any surface.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  vec2 m = (u_mouse-0.5)*2.0;
  float d = length(p-m);
  vec3 col = vec3(0.0); float a = 0.0;
  for(int i=0;i<3;i++){
    float ph = fract(u_t*0.55 + float(i)/3.0);
    float r = ph*1.5;
    float fade = (1.0-ph)*(1.0-ph);
    float ring = smoothstep(0.055*u_amp, 0.0, abs(d-r))*fade;
    vec3 c = mix(u_c2, u_c3, float(i)/2.0);
    col += mix(c, u_c1, 0.25)*ring*3.0;
    a += ring;
  }
  float pt = exp(-d*d*70.0)*0.9;
  col += u_c1*pt; a += pt;
  a *= 0.85 + 0.15*u_hover;
  col *= 0.85 + 0.15*u_hover;
  return vec4(tone(col), clamp(a,0.0,1.0));
}`
},

'shimmer': {
  title: 'Shimmer',
  group: 'Interaction',
  blurb: 'A single sheen crossing a surface. The skeleton loader that does not look cheap.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  float s = dot(p, normalize(vec2(1.0,0.45)));
  float head = fract(u_t*0.32)*3.0 - 1.5;
  float band = exp(-pow((s-head)*3.2/max(u_amp,0.2), 2.0));
  float band2 = exp(-pow((s-head+0.16)*7.0, 2.0))*0.5;
  vec3 col = u_c1*(band*0.9 + band2) + mix(u_c2,u_c3,0.5)*band*0.55;
  float base = 0.055;
  col += u_c2*base;
  return vec4(tone(col), clamp(band*0.85 + band2 + base, 0.0, 1.0));
}`
},

'gooey': {
  title: 'Gooey',
  group: 'Interaction',
  blurb: 'Metaballs that merge and split in 2D. Nav indicators, toggles, loaders.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  float f = 0.0;
  vec2 m = (u_mouse-0.5)*2.0;
  for(int i=0;i<5;i++){
    float fi = float(i)*1.9 + u_seed;
    vec2 c = vec2(sin(u_t*0.7+fi)*0.55, cos(u_t*0.53+fi*1.4)*0.30);
    c = mix(c, m, 0.55*u_hover*step(float(i), 0.5));
    float r = 0.20 + 0.06*sin(u_t*1.3+fi);
    f += r*r/max(dot(p-c,p-c), 1e-4);
  }
  float k = 1.0 + 0.7*(u_amp-1.0);
  float edge = smoothstep(0.95*k, 1.15*k, f);
  float rim  = smoothstep(0.85*k, 1.02*k, f) - edge;
  vec3 col = mix(u_c2, u_c3, clamp(f*0.35,0.0,1.0))*edge + u_c1*rim*1.4;
  return vec4(tone(col), clamp(edge + rim*0.9, 0.0, 1.0));
}`
},

'spotlight': {
  title: 'Spotlight',
  group: 'Interaction',
  blurb: 'A soft cursor light with film grain. Sits over cards and reveals them.',
  defaults: { speed: 0.6, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  vec2 m = (u_mouse-0.5)*2.0;
  float d = length((p-m)*vec2(1.0, 1.25));
  float light = exp(-d*d*1.9/max(u_amp,0.2));
  float breathe = 0.92 + 0.08*sin(u_t*1.1);
  light *= breathe*(0.62 + 0.38*u_hover);
  float grain = (hash21(p*640.0 + floor(u_t*24.0))-0.5)*0.045;
  vec3 col = mix(u_c2, u_c1, 0.55)*light + u_c3*light*light*0.55 + grain;
  return vec4(tone(col), clamp(light*1.25 + abs(grain), 0.0, 1.0));
}`
},

// ── Feedback ────────────────────────────────────────────────────────────────

'pulse-ring': {
  title: 'Pulse ring',
  group: 'Feedback',
  blurb: 'Live status. Three staggered rings and a solid centre.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  float d = length(p);
  vec3 col = vec3(0.0); float a = 0.0;
  for(int i=0;i<3;i++){
    float ph = fract(u_t*0.5 + float(i)/3.0);
    float r = 0.18 + ph*0.72*u_amp;
    float fade = pow(1.0-ph, 1.6);
    float ring = smoothstep(0.035, 0.0, abs(d-r))*fade;
    col += mix(u_c2,u_c3,ph)*ring*1.7; a += ring;
  }
  float dot_ = smoothstep(0.19, 0.15, d);
  col += u_c1*dot_*1.2; a += dot_;
  return vec4(tone(col), clamp(a,0.0,1.0));
}`
},

'progress-orb': {
  title: 'Progress orb',
  group: 'Feedback',
  blurb: 'A sphere filling with liquid. Bind progress, get a real gauge.',
  defaults: { speed: 1, intensity: 1, progress: 0.62 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  p *= 1.25;
  float r = length(p);
  float sph = smoothstep(0.005, -0.005, r-0.92);
  if(sph <= 0.0) {
    float halo = smoothstep(0.16, 0.0, abs(r-0.94))*0.25;
    return vec4(tone(u_c2*halo), halo);
  }
  float z = sqrt(max(0.0, 0.92*0.92 - r*r));
  vec3 n = normalize(vec3(p, z));
  float lvl = mix(-0.95, 0.95, u_prog);
  float wave = 0.035*u_amp*sin(p.x*7.0 + u_t*2.2) + 0.022*sin(p.x*13.0 - u_t*1.4);
  float fill = smoothstep(0.012, -0.012, p.y - (lvl + wave));
  vec3 liquid = mix(u_c2, u_c3, clamp(u_prog,0.0,1.0));
  vec3 shell = u_c1*0.10;
  vec3 col = mix(shell, liquid, fill);
  float surf = smoothstep(0.030, 0.0, abs(p.y - (lvl+wave)))*fill;
  col += u_c1*surf*0.9;
  float lam = max(dot(n, normalize(vec3(0.5,0.7,0.5))), 0.0);
  col *= 0.45 + 0.85*lam;
  float fres = pow(1.0 - n.z, 3.0);
  col += u_c1*fres*0.55;
  return vec4(tone(col), 1.0);
}`
},

'wave-bars': {
  title: 'Wave bars',
  group: 'Feedback',
  blurb: 'Level meter with real falloff. Bind progress to your analyser or let it idle.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  const float N = 15.0;
  float x = uv.x*N;
  float idx = floor(x);
  float fx_ = fract(x);
  float lvl = mix(0.55 + 0.45*sin(u_t*2.3), max(u_prog,0.05)*2.0-1.0, step(0.001,u_prog));
  float seedy = hash11(idx*7.3 + u_seed);
  float h = 0.10 + 0.42*u_amp*(0.55+0.45*lvl)*(0.35 + 0.65*abs(sin(u_t*(1.6+seedy*2.4) + idx*0.7)));
  float halfw = 0.30;
  float inBar = step(abs(fx_-0.5), halfw);
  float y = abs(uv.y-0.5);
  float body = smoothstep(h+0.012, h-0.012, y)*inBar;
  float cap  = smoothstep(0.020, 0.0, abs(y-h))*inBar;
  vec3 c = mix(u_c2, u_c3, (idx+0.5)/N);
  vec3 col = c*body*(0.55+0.9*(1.0-y/max(h,1e-3))) + u_c1*cap*1.3;
  return vec4(tone(col), clamp(body*0.95 + cap, 0.0, 1.0));
}`
},

'spark-line': {
  title: 'Spark line',
  group: 'Feedback',
  blurb: 'A glowing trend line with a travelling head. Drop it in a metric tile.',
  defaults: { speed: 0.8, intensity: 1 },
  glsl: `
float curve(float x){
  return 0.5
    + 0.16*sin(x*4.1 + u_seed)
    + 0.10*sin(x*9.3 + 1.7 + u_seed*0.5)
    + 0.05*sin(x*17.0 + 0.4)
    + 0.10*(x-0.5);
}
vec4 fx(vec2 uv, vec2 p){
  float y = curve(uv.x);
  float dy = (curve(uv.x+0.004) - curve(uv.x-0.004))/0.008;
  float d = abs(uv.y - y)/sqrt(1.0+dy*dy);
  float line = smoothstep(0.012, 0.002, d);
  float glow = exp(-d*d*260.0/max(u_amp,0.2))*0.85;
  float head = fract(u_t*0.22);
  float hd = length(vec2((uv.x-head)*1.6, uv.y-curve(head)));
  float dot_ = exp(-hd*hd*900.0);
  float trail = smoothstep(0.30, 0.0, head-uv.x)*step(uv.x, head);
  float fillUnder = smoothstep(0.0, 0.14, y-uv.y)*step(uv.y, y)*0.22*trail;
  vec3 col = u_c1*(line + dot_*2.2) + mix(u_c2,u_c3,uv.x)*(glow*1.5 + fillUnder);
  float a = clamp(line + glow*0.8 + dot_*1.5 + fillUnder, 0.0, 1.0);
  return vec4(tone(col), a);
}`
},

'raymarch-cube': {
  title: 'Raymarch cube',
  group: 'Feedback',
  blurb: 'A rounded box with reflections and soft shadow. The loader that says engineering.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
float mp(vec3 q){
  q.xz *= rot(u_t*0.6);
  q.xy *= rot(u_t*0.42);
  float b = sdRoundBox(q, vec3(0.46), 0.10);
  // Intersected with a breathing sphere, so the silhouette swells between
  // cube and cushion instead of just spinning.
  float s = sdSphere(q, 0.60 + 0.06*sin(u_t*1.5));
  return max(b, s);
}
vec3 nrm(vec3 q){ vec2 e=vec2(0.003,0.0);
  return normalize(vec3(mp(q+e.xyy)-mp(q-e.xyy), mp(q+e.yxy)-mp(q-e.yxy), mp(q+e.yyx)-mp(q-e.yyx))); }
vec3 env(vec3 r){
  float b = smoothstep(-0.7,1.0,r.y);
  return mix(u_c2*0.45, mix(u_c3,u_c1,0.4), b) + u_c3*pow(max(dot(r,normalize(vec3(-0.5,0.4,-0.7))),0.0),8.0)*1.2;
}
vec4 fx(vec2 uv, vec2 p){
  vec3 ro = vec3(0.0,0.0,-2.6), rd = normalize(vec3(p*1.15, 2.0));
  float yaw = 0.5*(u_mouse.x-0.5)*u_hover;
  ro.xz *= rot(yaw); rd.xz *= rot(yaw);
  float t = 1.2; bool hit = false;
  for(int i=0;i<56;i++){
    float d = mp(ro+rd*t);
    if(d<0.002){ hit=true; break; }
    t += d*0.9;
    if(t>4.6) break;
  }
  if(!hit){
    float halo = exp(-dot(p,p)*3.0)*0.12*u_amp;
    return vec4(tone(u_c2*halo), halo);
  }
  vec3 q = ro+rd*t, n = nrm(q);
  vec3 r = reflect(rd, n);
  float fres = pow(1.0-max(dot(n,-rd),0.0), 3.0);
  float lam = max(dot(n, normalize(vec3(0.5,0.8,-0.4))), 0.0);
  vec3 col = mix(u_c2*0.30, env(r), 0.35+0.65*fres);
  col += u_c1*lam*0.55*u_amp;
  col += vec3(1.0)*pow(max(dot(r, normalize(vec3(0.5,0.8,-0.4))),0.0), 40.0)*1.1;
  return vec4(tone(col), 1.0);
}`
},

'particle-burst': {
  title: 'Particle burst',
  group: 'Feedback',
  blurb: 'Confetti physics on the GPU. Success states, no canvas library.',
  defaults: { speed: 1, intensity: 1 },
  glsl: `
vec4 fx(vec2 uv, vec2 p){
  vec3 col = vec3(0.0); float a = 0.0;
  const int N = 44;
  for(int i=0;i<N;i++){
    float fi = float(i);
    float rnd = hash11(fi*3.17 + u_seed);
    float rnd2 = hash11(fi*7.71 + u_seed*2.0);
    // Two interleaved waves, so the burst repeats without ever emptying the frame.
    float ph = fract(u_t*0.42 + rnd*0.30 + mod(fi, 2.0)*0.5);
    float ang = rnd*TAU;
    float spd = 0.55 + rnd2*0.85;
    vec2 pos = vec2(cos(ang), sin(ang))*spd*ph*u_amp;
    pos.y -= 1.15*ph*ph*spd;               // gravity
    float life = 1.0 - ph;
    float d = length(p-pos);
    float sz = mix(0.022, 0.052, rnd2)*(0.35+0.65*life);
    float g = exp(-d*d/max(sz*sz, 1e-6));
    vec3 c = mix(mix(u_c1,u_c2,rnd), u_c3, rnd2);
    col += c*g*life*2.6;
    a += g*life*1.6;
  }
  return vec4(tone(col), clamp(a,0.0,1.0));
}`
},

};

export const effectIds = Object.keys(effects);
