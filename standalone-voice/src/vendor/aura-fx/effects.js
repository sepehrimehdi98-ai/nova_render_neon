/*! aura-fx Aurora shader, MIT Copyright (c) 2026 Bles Software. Source pinned 464b3de894b27be4e0a1af2fcd0399c8847302a5. Full license: /licenses/aura-fx-MIT.txt. shader unchanged. */
export const effects = {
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
}
};
