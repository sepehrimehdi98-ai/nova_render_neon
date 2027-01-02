// Text effects. These stay in the DOM instead of a shader: real text keeps its
// selection, its screen-reader output and its font metrics, and none of these
// four need a fragment pass to look right.

const CSS_ID = 'aura-text-styles';
const CSS = `
aura-text{display:inline-block;position:relative}
aura-text[effect="shimmer"] .aura-t{
  --aura-base:#8b8b99;--aura-hi:#ffffff;
  background-image:linear-gradient(100deg,var(--aura-base) 0%,var(--aura-base) 38%,var(--aura-hi) 50%,var(--aura-base) 62%,var(--aura-base) 100%);
  background-size:280% 100%;
  -webkit-background-clip:text;background-clip:text;color:transparent;
  animation:aura-sweep var(--aura-dur,3s) linear infinite;
}
@keyframes aura-sweep{from{background-position:180% 0}to{background-position:-80% 0}}
aura-text[effect="glitch"]{--aura-gx:0px}
aura-text[effect="glitch"] .aura-t{position:relative;display:inline-block}
aura-text[effect="glitch"] .aura-t::before,
aura-text[effect="glitch"] .aura-t::after{
  content:attr(data-t);position:absolute;inset:0;pointer-events:none;
  clip-path:inset(var(--aura-c1,0) 0 var(--aura-c2,0) 0);
}
aura-text[effect="glitch"] .aura-t::before{color:var(--aura-r,#ff2d55);transform:translate(var(--aura-gx),-1px)}
aura-text[effect="glitch"] .aura-t::after{color:var(--aura-b,#00e5ff);transform:translate(calc(-1 * var(--aura-gx)),1px)}
aura-text[effect="wave"] .aura-c{display:inline-block;will-change:transform,opacity}
@media (prefers-reduced-motion:reduce){
  aura-text .aura-t{animation:none!important}
  aura-text[effect="glitch"] .aura-t::before,
  aura-text[effect="glitch"] .aura-t::after{display:none}
}
`;

function injectCss(){
  if (document.getElementById(CSS_ID)) return;
  const s = document.createElement('style');
  s.id = CSS_ID;
  s.textContent = CSS;
  document.head.appendChild(s);
}

const reduced = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

const SCRAMBLE_CHARS = '!<>-_\\/[]{}—=+*^?#________ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789';

export const textEffects = {
  shimmer: {
    title: 'Text shimmer',
    group: 'Text',
    blurb: 'A light sweep across live, selectable text. No canvas, no layout shift.',
  },
  scramble: {
    title: 'Text scramble',
    group: 'Text',
    blurb: 'Decodes character by character. Retriggers on hover or on demand.',
  },
  glitch: {
    title: 'Text glitch',
    group: 'Text',
    blurb: 'RGB split with random slice offsets. Reserved width, no jitter.',
  },
  wave: {
    title: 'Text wave',
    group: 'Text',
    blurb: 'Per-character 3D wave with perspective. Words keep wrapping normally.',
  },
};

export const textEffectIds = Object.keys(textEffects);

export class TextInstance {
  constructor(host, effect, opts = {}){
    injectCss();
    this.host = host;
    this.effect = textEffects[effect] ? effect : 'shimmer';
    this.text = (opts.text != null ? opts.text : host.textContent).trim();
    this.speed = Number(opts.speed) || 1;
    this.reduced = reduced();
    this.raf = null;
    this.build();
  }

  build(){
    const h = this.host;
    h.setAttribute('effect', this.effect);
    h.innerHTML = '';
    h.style.setProperty('--aura-dur', `${(3 / Math.max(this.speed, 0.05)).toFixed(2)}s`);

    if (this.effect === 'wave') {
      // Split on words first so wrapping still works, then on characters.
      const frag = document.createDocumentFragment();
      let i = 0;
      for (const word of this.text.split(/(\s+)/)) {
        if (/^\s+$/.test(word)) { frag.appendChild(document.createTextNode(word)); continue; }
        const w = document.createElement('span');
        w.style.display = 'inline-block';
        w.style.whiteSpace = 'nowrap';
        for (const ch of word) {
          const s = document.createElement('span');
          s.className = 'aura-c';
          s.textContent = ch;
          s.dataset.i = String(i++);
          w.appendChild(s);
        }
        frag.appendChild(w);
      }
      h.appendChild(frag);
      this.chars = [...h.querySelectorAll('.aura-c')];
      h.style.perspective = '420px';
      if (!this.reduced) this.animateWave();
      return;
    }

    const span = document.createElement('span');
    span.className = 'aura-t';
    span.textContent = this.text;
    span.dataset.t = this.text;
    h.appendChild(span);
    this.span = span;

    if (this.effect === 'scramble') {
      this.host.style.setProperty('min-width', '0');
      this.scramble();
      this._onEnter = () => this.scramble();
      h.addEventListener('pointerenter', this._onEnter);
    }
    if (this.effect === 'glitch' && !this.reduced) this.animateGlitch();
  }

  animateWave(){
    const step = () => {
      const t = performance.now() / 1000 * this.speed;
      for (const c of this.chars) {
        const i = Number(c.dataset.i);
        const ph = t * 2.4 - i * 0.32;
        const y = Math.sin(ph) * 5;
        const rx = Math.sin(ph) * 26;
        c.style.transform = `translateY(${y.toFixed(2)}px) rotateX(${rx.toFixed(1)}deg)`;
        c.style.opacity = (0.72 + 0.28 * (Math.cos(ph) * 0.5 + 0.5)).toFixed(3);
      }
      this.raf = requestAnimationFrame(step);
    };
    this.raf = requestAnimationFrame(step);
  }

  animateGlitch(){
    const tick = () => {
      const burst = Math.random() < 0.14;
      const h = this.host;
      if (burst) {
        h.style.setProperty('--aura-gx', `${(Math.random() * 5 - 2.5).toFixed(2)}px`);
        h.style.setProperty('--aura-c1', `${Math.floor(Math.random() * 60)}%`);
        h.style.setProperty('--aura-c2', `${Math.floor(Math.random() * 55)}%`);
      } else {
        h.style.setProperty('--aura-gx', '0px');
        h.style.setProperty('--aura-c1', '0%');
        h.style.setProperty('--aura-c2', '0%');
      }
      this.timer = setTimeout(tick, burst ? 60 + Math.random() * 90 : 240 + Math.random() * 700);
    };
    tick();
  }

  scramble(){
    if (this.reduced) { this.span.textContent = this.text; return; }
    cancelAnimationFrame(this.raf);
    const target = this.text;
    const queue = [...target].map((ch, i) => ({
      ch,
      start: Math.floor(Math.random() * 18 / this.speed) + i,
      end: Math.floor(Math.random() * 22 / this.speed) + i + 10,
    }));
    let frame = 0;
    const step = () => {
      let out = '';
      let done = 0;
      for (const q of queue) {
        if (frame >= q.end) { out += q.ch; done++; }
        else if (frame >= q.start) {
          if (!q.r || Math.random() < 0.3) q.r = SCRAMBLE_CHARS[Math.floor(Math.random() * SCRAMBLE_CHARS.length)];
          out += q.r;
        } else out += q.ch === ' ' ? ' ' : '';
      }
      this.span.textContent = out;
      frame++;
      if (done < queue.length) this.raf = requestAnimationFrame(step);
      else this.span.textContent = target;
    };
    step();
  }

  destroy(){
    if (this.raf) cancelAnimationFrame(this.raf);
    if (this.timer) clearTimeout(this.timer);
    if (this._onEnter) this.host.removeEventListener('pointerenter', this._onEnter);
  }
}
