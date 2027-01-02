// aura-fx public API.
//
//   <aura-fx effect="plasma-orb" size="120"></aura-fx>
//   <aura-text effect="scramble">Deploying</aura-text>
//
// Custom elements work as-is in plain HTML, Vue, Svelte, Astro and React 19.
// React 18 and older should use the <AuraFX> wrapper in react.js.

import { Instance, webgl2Supported, getRenderer, PRELUDE, EPILOGUE } from './core.js';
import { effects, effectIds } from './effects.js';
import { TextInstance, textEffects, textEffectIds } from './text.js';

// PRELUDE/EPILOGUE are exported so you can write your own effect: add
// `{ glsl: '...vec4 fx(vec2 uv, vec2 p){...}' }` to `effects` before first paint.
export { effects, effectIds, textEffects, textEffectIds, webgl2Supported, getRenderer, PRELUDE, EPILOGUE };

export const catalog = [
  ...effectIds.map(id => ({ id, kind: 'fx', ...effects[id] })),
  ...textEffectIds.map(id => ({ id, kind: 'text', ...textEffects[id] })),
];

const NUM_ATTRS = ['speed', 'intensity', 'progress', 'seed'];
const COLOR_ATTRS = ['color', 'color2', 'color3'];

class AuraFX extends HTMLElement {
  static get observedAttributes(){
    return ['effect', 'size', 'paused', ...NUM_ATTRS, ...COLOR_ATTRS];
  }

  connectedCallback(){
    if (this._root) { this.mount(); return; }
    this._root = this.attachShadow({ mode: 'open' });
    const style = document.createElement('style');
    style.textContent = `
      :host{display:block;position:relative;line-height:0;contain:layout paint}
      :host([hidden]){display:none}
      .fallback{position:absolute;inset:0;border-radius:inherit;
        background:radial-gradient(60% 60% at 50% 45%, var(--aura-c1,#fff) 0%, transparent 70%),
                   linear-gradient(135deg, var(--aura-c2,#6c7bff), var(--aura-c3,#ff59bf));
        opacity:.55}
    `;
    this._root.appendChild(style);
    this.mount();
  }

  disconnectedCallback(){
    if (this._inst) { this._inst.destroy(); this._inst = null; }
    if (this._canvas) { this._canvas.remove(); this._canvas = null; }
  }

  attributeChangedCallback(name, oldV, newV){
    // Attributes present at parse time fire before connectedCallback builds the
    // shadow root, so there is nothing to update yet.
    if (oldV === newV || !this._root) return;
    if (name === 'size') { this.applySize(); return; }
    if (name === 'effect') { this.remount(); return; }
    if (this._inst) this._inst.set(this.opts());
  }

  opts(){
    const o = {};
    for (const a of NUM_ATTRS) if (this.hasAttribute(a)) o[a] = this.getAttribute(a);
    for (const a of COLOR_ATTRS) if (this.hasAttribute(a)) o[a] = this.getAttribute(a);
    if (this.hasAttribute('paused')) o.paused = true;
    return o;
  }

  applySize(){
    const s = this.getAttribute('size');
    if (!s) return;
    const px = /^\d+(\.\d+)?$/.test(s) ? `${s}px` : s;
    this.style.width = px;
    this.style.height = px;
  }

  remount(){
    if (this._inst) { this._inst.destroy(); this._inst = null; }
    if (this._canvas) { this._canvas.remove(); this._canvas = null; }
    this.mount();
  }

  mount(){
    this.applySize();
    const id = this.getAttribute('effect') || 'plasma-orb';
    const def = effects[id];
    if (!def) { console.warn(`aura-fx: unknown effect "${id}"`); return; }
    if (!webgl2Supported()) { this.fallback(); return; }
    try {
      this._inst = new Instance(this, id, def.glsl, { ...def.defaults, ...this.opts() });
      this._canvas = this._inst.canvas;
      this._root.appendChild(this._canvas);
    } catch (err) {
      console.error('aura-fx:', err);
      this.fallback();
    }
  }

  fallback(){
    if (this._root.querySelector('.fallback')) return;
    const d = document.createElement('div');
    d.className = 'fallback';
    this._root.appendChild(d);
  }

  // Imperative escape hatch: el.update({ progress: 0.4 })
  update(opts){ if (this._inst) this._inst.set(opts); }
}

class AuraText extends HTMLElement {
  static get observedAttributes(){ return ['effect', 'speed']; }

  connectedCallback(){
    if (!this._text) this._text = this.textContent.trim();
    this.mount();
  }

  disconnectedCallback(){ if (this._inst) { this._inst.destroy(); this._inst = null; } }

  attributeChangedCallback(){ if (this._inst) this.mount(); }

  mount(){
    if (this._inst) this._inst.destroy();
    this._inst = new TextInstance(this, this.getAttribute('effect') || 'shimmer', {
      text: this._text,
      speed: this.getAttribute('speed') || 1,
    });
  }

  // Replay a one-shot effect (scramble) on demand.
  replay(){ if (this._inst && this._inst.scramble) this._inst.scramble(); }
}

export function define(prefix = 'aura'){
  if (typeof customElements === 'undefined') return;
  if (!customElements.get(`${prefix}-fx`)) customElements.define(`${prefix}-fx`, AuraFX);
  if (!customElements.get(`${prefix}-text`)) customElements.define(`${prefix}-text`, AuraText);
}

export { AuraFX, AuraText };

if (typeof document !== 'undefined') define();
