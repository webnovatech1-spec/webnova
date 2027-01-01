/*
 * mascot.js — Nova, Web Nova's planet buddy (1.12).
 *
 * A small violet planet with a cyan ring, a face, little arms and legs,
 * drawn in SVG (no image files) and moved by a small physics loop.
 *
 *   todayBuddy(app)  — Nova lives in the greeting card on Today, next to
 *                      "Ask Nova". It is alive:
 *                        - runs after the mouse (a soft spring: it overshoots
 *                          a little and settles), jumps for it, and is glad
 *                          when it catches it ("Gotcha!");
 *                        - can be poked (a tip), petted (move the mouse
 *                          back and forth over it), picked up and thrown
 *                          (it bounces, and gets dizzy if thrown hard);
 *                        - left alone it looks around, wanders, has a
 *                          thought now and then, and falls asleep (zZz);
 *                          it wakes with a start when the mouse comes back;
 *                        - looks where the mouse left the window, and is
 *                          surprised when it comes back on the other side;
 *                        - watches and nods while you type;
 *                        - cheers when you start your day, finish a task,
 *                          take a break or wrap up.
 *                      On phones: tap the card and Nova runs there; drag
 *                      and throw it; tap it for a tip.
 *   cornerBuddy(app) — a larger Nova at the bottom left of every other tab
 *                      (under the tab menu on a computer). It breathes,
 *                      blinks, watches the mouse, waves on hover, dozes
 *                      when left alone; a tap opens the AI chat.
 *   planetSvg(size)  — the still picture (chat avatar).
 *
 * Light on purpose: the loop runs only while Nova can be seen, nothing runs
 * once the screen is left, and under the device's "reduce motion" setting
 * Nova stands still (a tap still gives a tip). Nothing typed is read: Nova
 * only notices that typing happens. Anyone can turn Nova off on their
 * device (Me → Appearance, or Settings → Account for the manager).
 */
import { h, chips } from './ui.js';
import { store } from './store.js';
import { serverNow } from './api.js';
import { openChat } from './views/chat.js';
import { previewParty } from './party.js';

const NS = 'http://www.w3.org/2000/svg';
let uid = 0;

/** Is Nova switched on for this device? */
export function buddyOn() { return store.get('buddy') !== 'off'; }
export function setBuddy(on) { store.set('buddy', on ? 'on' : 'off'); }

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
const hasMouse = () => matchMedia('(hover: hover) and (pointer: fine)').matches;
const pick = (list) => list[Math.floor(Math.random() * list.length)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** An SVG element with attributes. */
export { s as svgEl };
function s(tag, attrs, ...kids) {
  const el = document.createElementNS(NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) el.setAttribute(k, String(v));
  kids.forEach((k) => k && el.appendChild(k));
  return el;
}
const INK = '#160b33';
const stroke = (w) => ({ fill: 'none', stroke: INK, 'stroke-width': w, 'stroke-linecap': 'round', 'stroke-linejoin': 'round' });

/**
 * Draws Nova. full: with arms and legs (the living one); otherwise the
 * still planet for the chat avatar. Returns the svg and its moving parts.
 * Coordinates (viewBox 120 x 120): planet centre 60,56, radius 34; the
 * floor is at y 114.
 */
export function drawNova(size, full) {
  const id = 'nova' + (++uid);
  const p = {};
  const eye = (cx) => {
    const open = s('g', null,
      s('ellipse', { cx: 0, cy: 0, rx: 5, ry: 6.6, fill: INK }),
      s('circle', { cx: 1.7, cy: -2.5, r: 1.8, fill: '#fff' }),
      s('circle', { cx: -1.6, cy: 2.2, r: 0.8, fill: '#fff', opacity: '.7' }));
    const happy = s('path', { d: 'M-5 2 Q0 -5.5 5 2', ...stroke(2.8) });
    const closed = s('path', { d: 'M-5 -0.5 Q0 4 5 -0.5', ...stroke(2.6) });
    const dizzy = s('path', { d: 'M0 0 m-1 0 a1 1 0 1 1 2 0 a2.6 2.6 0 1 1 -5.2 0 a4.2 4.2 0 1 1 8.4 0', ...stroke(1.7) });
    const g = s('g', { transform: `translate(${cx} 52)` }, open, happy, closed, dizzy);
    return { g, open, happy, closed, dizzy };
  };
  const eL = eye(49), eR = eye(71);
  p.eyes = [eL, eR];
  p.mouths = {
    smile: s('path', { d: 'M54 64 Q60 69.5 66 64', ...stroke(2.4) }),
    talk: s('path', { d: 'M53.5 63 Q60 73 66.5 63 Z', fill: INK, stroke: INK, 'stroke-width': 1.6, 'stroke-linejoin': 'round' }),
    oh: s('ellipse', { cx: 60, cy: 66, rx: 3.2, ry: 3.8, fill: INK }),
    wavy: s('path', { d: 'M53 66 q3.5 -2.6 7 0 t7 0', ...stroke(2.2) }),
    sleep: s('ellipse', { cx: 60, cy: 66, rx: 2.2, ry: 1.6, fill: INK })
  };
  p.cheeks = s('g', { opacity: '.3' },
    s('ellipse', { cx: 39.5, cy: 61, rx: 5.6, ry: 3.3, fill: '#ff8fb8' }),
    s('ellipse', { cx: 80.5, cy: 61, rx: 5.6, ry: 3.3, fill: '#ff8fb8' }));
  p.face = s('g', null, p.cheeks, eL.g, eR.g, ...Object.values(p.mouths));
  const ring = (front) => s('path', {
    d: front ? 'M6 58 A54 14 0 0 0 114 58' : 'M6 58 A54 14 0 0 1 114 58',
    fill: 'none', stroke: `url(#${id}r)`, 'stroke-width': 5, 'stroke-linecap': 'round', opacity: front ? '1' : '.7' });
  p.ringB = s('g', { transform: 'rotate(-14 60 58)' }, ring(false));
  p.ringF = s('g', { transform: 'rotate(-14 60 58)' }, ring(true));
  const limb = (x, y, dx, dy, w, color, end) => s('g', { transform: `translate(${x} ${y})` },
    s('path', { d: `M0 0 L${dx} ${dy}`, fill: 'none', stroke: color, 'stroke-width': w, 'stroke-linecap': 'round' }), end);
  if (full) {
    p.armL = limb(30, 62, -12, 8, 7, '#6d28d9', s('circle', { cx: -12, cy: 8, r: 4.8, fill: '#a78bfa' }));
    p.armR = limb(90, 62, 12, 8, 7, '#6d28d9', s('circle', { cx: 12, cy: 8, r: 4.8, fill: '#a78bfa' }));
    p.legL = limb(51, 86, 0, 18, 7, '#5b21b6', s('ellipse', { cx: -1.5, cy: 20, rx: 6.2, ry: 3.6, fill: '#3b0f80' }));
    p.legR = limb(69, 86, 0, 18, 7, '#5b21b6', s('ellipse', { cx: 1.5, cy: 20, rx: 6.2, ry: 3.6, fill: '#3b0f80' }));
  }
  p.body = s('g', null,
    p.armL || null, p.armR || null, p.ringB,
    s('circle', { cx: 60, cy: 56, r: 34, fill: `url(#${id}p)` }),
    s('circle', { cx: 60, cy: 56, r: 34, fill: `url(#${id}s)` }),
    s('circle', { cx: 43, cy: 37, r: 4, fill: '#ddd6fe', opacity: '.45' }),
    s('circle', { cx: 80, cy: 72, r: 5, fill: '#4c1d95', opacity: '.3' }),
    s('circle', { cx: 73, cy: 32, r: 2.4, fill: '#ddd6fe', opacity: '.4' }),
    p.face, p.ringF);
  p.shadow = s('ellipse', { cx: 60, cy: full ? 115 : 104, rx: 24, ry: 3.6, fill: 'rgba(18,11,46,.22)' });
  const svg = s('svg', { viewBox: full ? '0 0 120 120' : '0 0 120 110', width: size, height: full ? size : Math.round(size * 110 / 120),
    class: 'nova-svg', 'aria-hidden': 'true', focusable: 'false' },
    s('defs', null,
      s('radialGradient', { id: id + 'p', cx: '38%', cy: '30%', r: '78%' },
        s('stop', { offset: '0%', 'stop-color': '#d4c8ff' }),
        s('stop', { offset: '50%', 'stop-color': '#8b5cf6' }),
        s('stop', { offset: '100%', 'stop-color': '#4c1d95' })),
      // A soft rim of cyan light on the lower right, like a planet lit from behind.
      s('radialGradient', { id: id + 's', cx: '78%', cy: '86%', r: '55%' },
        s('stop', { offset: '0%', 'stop-color': '#67e8f9', 'stop-opacity': '.35' }),
        s('stop', { offset: '100%', 'stop-color': '#67e8f9', 'stop-opacity': '0' })),
      s('linearGradient', { id: id + 'r', x1: '0', y1: '0', x2: '1', y2: '0' },
        s('stop', { offset: '0%', 'stop-color': '#22d3ee', 'stop-opacity': '.35' }),
        s('stop', { offset: '50%', 'stop-color': '#a5f3fc' }),
        s('stop', { offset: '100%', 'stop-color': '#22d3ee', 'stop-opacity': '.35' }))),
    p.shadow, p.legL || null, p.legR || null, p.body);
  p.svg = svg;
  setFace(p, 'normal', 'smile');
  return p;
}

/** Shows one look: eyes 'normal' | 'happy' | 'closed' | 'dizzy', and a mouth. */
export function setFace(p, eyes, mouth) {
  if (p._eyes === eyes && p._mouth === mouth) return;
  p._eyes = eyes; p._mouth = mouth;
  for (const e of p.eyes) {
    e.open.setAttribute('display', eyes === 'normal' || eyes === 'wide' ? 'inline' : 'none');
    e.happy.setAttribute('display', eyes === 'happy' ? 'inline' : 'none');
    e.closed.setAttribute('display', eyes === 'closed' ? 'inline' : 'none');
    e.dizzy.setAttribute('display', eyes === 'dizzy' ? 'inline' : 'none');
  }
  for (const [k, el] of Object.entries(p.mouths)) el.setAttribute('display', k === mouth ? 'inline' : 'none');
}

/** The still planet (chat avatar). size in px. */
export function planetSvg(size) { return drawNova(size, false).svg; }

/* ---- What Nova says -------------------------------------------------------------- */
const CHEERS = {
  done: ['Nice! One more done.', 'Done and dusted!', 'That\'s a win. On to the next one!'],
  checkin: ['Let\'s go! Pick your Top 3 first.', 'Day started. You\'ve got this!'],
  wrapup: ['Great day! See you tomorrow.', 'All wrapped up. Rest well!'],
  break: ['Enjoy your break. I\'ll keep your place.'],
  namaz: ['Take your time.'],
  announce: ['New announcement from your manager! It\'s at the top.']
};
const TIPS = [
  'Tap "Ask Nova" any time you need help with the app.',
  'Finishing one task beats starting three.',
  'Stuck? Add a blocker with the + button so it gets seen.',
  'A short break helps you focus. The Break button keeps your place.',
  'Big task? Split it into smaller ones with their own estimates.',
  'Write your outcome right after you finish, while it\'s fresh.',
  'Ask me "What should I do next?" and I\'ll look at your plan.'
];
const SAYS = {
  hello: ['Oh, hi there!', 'Hello again!', 'Hey, you!'],
  caught: ['Gotcha!', 'Caught you!', 'Hehe, got you!'],
  chase: ['Wait for me!', 'I\'ll catch you!', 'Too fast!'],
  wake: ['Huh?! I wasn\'t sleeping!', 'Wha... I\'m up, I\'m up!', 'Just resting my eyes...'],
  held: ['Whoa! Where are we going?', 'Hey, put me down!', 'I can see my house from here!'],
  land: ['Ta-da!', 'Again! Again!', 'Ten out of ten landing.'],
  dizzy: ['Ow... the room is spinning.', 'Whoa... I see stars.'],
  pokes: ['Hey! Too many pokes!', 'Okay, okay, I\'m listening!'],
  pet: ['Hehe, that\'s nice.', 'Mmm, more please.'],
  other: ['How did you get over there?', 'Wait, weren\'t you on the other side?'],
  same: ['There you are!', 'You\'re back!'],
  typing: ['Ooh, go on!', 'Writing something good?', 'I\'m reading along... just kidding, I\'m not.', 'Nice, keep going!'],
  walk: ['On my way!', 'Coming!'],
  mind: ['What are we working on today?', 'Hmm, what\'s next on your list?', 'I like it here.', 'I have a good feeling about today.',
    'Is someone watching me?', 'Psst. Try poking me.', 'Did you know you can throw me? Gently.'],
  drowsy: ['So sleepy...', 'Yaaawn...']
};

function greeting(app) {
  const first = String(app.me?.name || '').split(' ')[0];
  const hr = serverNow().getHours(); // same clock as the Today header
  const part = hr < 12 ? 'Good morning' : hr < 17 ? 'Good afternoon' : 'Good evening';
  return `${part}${first ? ', ' + first : ''}! I'm Nova.`;
}

/** Cheer on app events; stops listening once Nova leaves the screen. */
function listen(el, onEvent) {
  const fn = (e) => {
    if (!el.isConnected) { window.removeEventListener('nova', fn); return; }
    onEvent(e.detail && e.detail.type);
  };
  window.addEventListener('nova', fn);
}

/** Little things that fly off Nova: sparkles, hearts, stars. */
function burst(layer, x, y, kind, n) {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * 360 + Math.random() * 30;
    const el = h('span', { class: 'nv-fx nv-' + kind, 'aria-hidden': 'true',
      style: { '--a': `${a}deg`, '--d': `${30 + Math.random() * 26}px`, left: `${x}px`, top: `${y}px` } }, kind === 'heart' ? '♥' : '');
    layer.append(el);
    setTimeout(() => el.remove(), 1000);
  }
}

/**
 * The speech bubble: two small dots from Nova's head, then the words, typed
 * out. It hangs on Nova and follows it with a little lag, like something on
 * a string. think: a thought (dotted cloud) rather than speech.
 */
function makeBubble(layer) {
  const words = h('span', { class: 'nv-words', 'aria-live': 'polite' });
  const el = h('div', { class: 'nv-say', hidden: true, 'aria-hidden': 'false' }, words);
  const dots = [h('i', { class: 'nv-dot', hidden: true }), h('i', { class: 'nv-dot nv-dot2', hidden: true })];
  layer.append(dots[0], dots[1], el);
  let typing = 0, hide = 0, until = 0, bx = null, by = null;
  return {
    get talking() { return performance.now() < until; },
    get open() { return !el.hidden; },
    say(line, ms = 2600, think = false) {
      clearInterval(typing); clearTimeout(hide);
      el.hidden = false; dots.forEach((d) => { d.hidden = false; });
      el.classList.toggle('nv-think', think);
      el.classList.remove('nv-pop'); void el.offsetWidth; el.classList.add('nv-pop');
      if (reduced()) { words.textContent = line; until = 0; } else {
        let i = 0; words.textContent = '';
        until = think ? 0 : performance.now() + line.length * 24 + 200;
        typing = setInterval(() => { words.textContent = line.slice(0, ++i); if (i >= line.length) clearInterval(typing); }, 24);
      }
      hide = setTimeout(() => this.hush(), ms + line.length * 24);
    },
    hush() { clearInterval(typing); clearTimeout(hide); el.hidden = true; dots.forEach((d) => { d.hidden = true; }); until = 0; },
    /** Place it by Nova's head (hx, hy) inside a box of width w; left limit lo. */
    place(hx, hy, w, lo, dt, beside) {
      if (el.hidden) { bx = null; return; }
      const bw = el.offsetWidth, bh = el.offsetHeight;
      // Above Nova; or beside it when the greeting is right above (narrow card).
      const right = beside ? hx < w / 2 : hx + 26 + bw < w - 6;
      let tx = beside ? (right ? hx + beside * 0.5 + 8 : hx - beside * 0.5 - 8 - bw) : right ? hx + 22 : hx - 22 - bw;
      tx = clamp(tx, Math.max(6, lo), Math.max(6, w - bw - 6));
      const ty = beside ? hy + beside * 0.3 - bh / 2 : hy - bh - 18;
      if (bx === null) { bx = tx; by = ty; }
      const k = Math.min(1, dt * 10);
      bx += (tx - bx) * k; by += (ty - by) * k;
      el.style.setProperty('transform', `translate(${bx.toFixed(1)}px, ${by.toFixed(1)}px)`);
      const sx = right ? 1 : -1;
      const d0 = beside ? [hx + sx * beside * 0.36, hy + beside * 0.22] : [hx + sx * 14, hy - 6];
      const d1 = beside ? [hx + sx * (beside * 0.36 + 7), hy + beside * 0.14] : [hx + sx * 20, hy - 14];
      dots[0].style.setProperty('transform', `translate(${d0[0].toFixed(1)}px, ${d0[1].toFixed(1)}px)`);
      dots[1].style.setProperty('transform', `translate(${d1[0].toFixed(1)}px, ${d1[1].toFixed(1)}px)`);
    }
  };
}

/* ---- Nova on Today ---------------------------------------------------------------- */

/**
 * Today: Nova lives in the greeting card (the card is its stage; it stays on
 * the free side, right of the greeting, next to "Ask Nova"). Returns the
 * stage element to put inside the greeting card, or null when Nova is off.
 */
export function todayBuddy(app) {
  if (!buddyOn()) return null;
  const phone = !hasMouse();
  const W = phone ? 74 : 100; // Nova's size in px (bigger on Today, the card stays slim)
  const p = drawNova(W, true);
  const me = h('button', { type: 'button', class: 'nv', 'aria-label': 'Nova, the planet buddy. Tap for a tip.' }, p.svg);
  me.style.setProperty('width', W + 'px'); me.style.setProperty('height', W + 'px');
  const zz = h('span', { class: 'nv-zz', 'aria-hidden': 'true', hidden: true }, h('i', null, 'z'), h('i', null, 'z'), h('i', null, 'Z'));
  const stars = h('span', { class: 'nv-stars', 'aria-hidden': 'true', hidden: true }, h('i'), h('i'), h('i'));
  const ask = h('button', { type: 'button', class: 'btn btn-primary btn-small nova-ask', onclick: () => openChat(app) }, 'Ask Nova');
  const stage = h('div', { class: 'nova-stage' }, me, zz, stars);
  const bub = makeBubble(stage);
  const wrap = h('div', { class: 'nova-home' }, stage, ask);

  // ---- state (px; x = middle of Nova from the stage's left, y = height above the floor)
  const st = { x: -1, y: 0, vx: 0, vy: 0, tx: null, lean: 0, ring: -14, ringV: 0, sq: 0, sqV: 0, phase: 0,
    lookX: 0, lookY: 0, look: [0, 0], blinkAt: 0, blink: 0 };
  let box = { w: 0, h: 0, floor: 0, lo: 0, hi: 0, left: 0, top: 0, textR: 0 };
  let ptr = null;            // last mouse position (client px) and when
  let lastAct = performance.now(), napAfter = 15000, asleep = false;
  let mood = { until: 0, next: performance.now() + 4000 }, lastThought = 0, lastSaid = 0;
  let caught = false, caughtN = 0, held = null, flying = false, maxImpact = 0;
  let dizzyUntil = 0, joyUntil = 0, cheerUntil = 0, surpriseUntil = 0, wake = 0;
  let pokes = [], pets = [], petDir = 0, petX = null, lastPet = 0;
  let typed = 0, lastTypeTalk = 0, nodUntil = 0, typeLook = null, outSide = null, outAt = 0;
  let raf = 0, last = 0, running = false, dead = false, measuredAt = 0, chaseSaid = 0, heroEl = null;

  const say = (line, ms, think) => { lastSaid = performance.now(); bub.say(line, ms, think); };
  const now = () => performance.now();

  /** The stage, the greeting text and the button: where Nova may stand. */
  function measure() {
    const hero = wrap.parentElement;
    if (!hero) return false;
    const r = stage.getBoundingClientRect();
    if (!r.width) return false;
    const text = hero.firstElementChild && hero.firstElementChild !== wrap ? hero.firstElementChild : null;
    let textR = 0;
    if (text) { const rg = document.createRange(); rg.selectNodeContents(text); for (const q of rg.getClientRects()) textR = Math.max(textR, q.right); }
    const a = ask.getBoundingClientRect();
    const room = a.left - textR;
    // Wide card: Nova stays right of the greeting. Narrow: the card grows a floor under the greeting.
    const band = room < W * 2.6 + 40;
    hero.classList.toggle('nova-band', band);
    const r2 = stage.getBoundingClientRect();
    if (hero !== heroEl) { if (heroEl) heroEl.removeEventListener('pointerup', onStageTap); heroEl = hero; hero.addEventListener('pointerup', onStageTap); }
    box = { band, w: r2.width, h: r2.height, left: r2.left, top: r2.top, floor: r2.height - 8,
      lo: band ? W / 2 + 6 : textR - r2.left + W / 2 + 18, hi: a.left - r2.left - W * 0.72 - 10, textR: band ? 0 : textR - r2.left };
    if (box.hi < box.lo) box.hi = box.lo;
    if (st.x < 0) st.x = box.hi;
    measuredAt = now();
    return true;
  }

  // ---- input
  const rel = (e) => [e.clientX - box.left, e.clientY - box.top];
  const head = () => [st.x, box.floor - st.y - W * 0.5];
  const near = (x, y, pad) => x > -pad && x < box.w + pad && y > -pad && y < box.h + pad;

  function activity() { lastAct = now(); }
  function onMove(e) {
    activity();
    if (e.pointerType === 'touch') return;
    if (outSide) { // the mouse came back into the window
      const side = e.clientX < innerWidth / 2 ? 'L' : 'R';
      if (!asleep && now() - outAt > 1200 && now() - lastSaid > 4000) {
        if (side !== outSide) { surpriseUntil = now() + 900; say(pick(SAYS.other), 2200); } else say(pick(SAYS.same), 1500);
      }
      outSide = null;
    }
    ptr = { cx: e.clientX, cy: e.clientY, t: now() };
    const [x, y] = rel(e);
    if (asleep && near(x, y, 60)) wakeUp(true);
    if (held) {
      held.pts.push([x, y, now()]); if (held.pts.length > 6) held.pts.shift();
      if (!held.moved && Math.hypot(x - held.x0, y - held.y0) > 6) { held.moved = true; say(pick(SAYS.held), 2000); }
      return;
    }
    // Petting: the mouse moves back and forth over Nova.
    const [hx, hy] = head();
    if (Math.hypot(x - hx, y - hy) < W * 0.42) {
      if (petX !== null) { const d = Math.sign(x - petX); if (d && d !== petDir) { petDir = d; pets.push(now()); } }
      petX = x; pets = pets.filter((t) => now() - t < 1400);
      if (pets.length >= 4 && now() - lastPet > 5000) { lastPet = now(); pets = []; joyUntil = now() + 1800; burst(stage, hx, hy - 10, 'heart', 4); say(pick(SAYS.pet), 1800); }
    } else petX = null;
  }
  function onOut(e) { if (!e.relatedTarget && ptr) { outSide = e.clientX < innerWidth / 2 ? 'L' : 'R'; outAt = now(); ptr = null; } }
  function onDown(e) {
    if (reduced()) return;
    e.preventDefault();
    activity();
    measure();
    const [x, y] = rel(e);
    held = { x0: x, y0: y, pts: [[x, y, now()]], moved: false, id: e.pointerId };
    try { me.setPointerCapture(e.pointerId); } catch (_) { /* old browser */ }
  }
  function onUp(e) {
    if (!held) return;
    const h0 = held; held = null;
    if (!h0.moved) { tap(); return; }
    // Thrown: speed from the last few points.
    const a = h0.pts[0], b = h0.pts[h0.pts.length - 1];
    const dt = Math.max(16, b[2] - a[2]) / 1000;
    st.vx = clamp((b[0] - a[0]) / dt, -2600, 2600);
    st.vy = clamp(-(b[1] - a[1]) / dt, -2600, 2600);
    flying = true; maxImpact = 0;
  }
  function tap() {
    activity();
    if (reduced()) { say(TIPS[tipN++ % TIPS.length], 4000); return; }
    if (asleep) { wakeUp(true); return; }
    pokes = pokes.filter((t) => now() - t < 2500); pokes.push(now());
    st.sq = 0.5; st.vy = Math.max(st.vy, 260);
    const [hx, hy] = head();
    if (pokes.length >= 4) { pokes = []; dizzyUntil = now() + 1600; say(pick(SAYS.pokes), 1800); return; }
    joyUntil = now() + 1200; burst(stage, hx, hy, 'spark', 6);
    say(TIPS[tipN++ % TIPS.length], 3600);
  }
  let tipN = Math.floor(Math.random() * TIPS.length);
  // Phones: tap the card and Nova runs there.
  function onStageTap(e) {
    if (e.pointerType === 'mouse' || held || e.target.closest('button, a, input, textarea, select')) return;
    measure();
    const [x] = rel(e);
    activity();
    if (asleep) { wakeUp(true); return; }
    st.tx = clamp(x, box.lo, box.hi); mood.until = now() + 3000;
    if (now() - lastSaid > 5000) say(pick(SAYS.walk), 1200);
  }
  function onType(e) {
    const t = e.target;
    if (!t || !t.matches || !t.matches('input:not([type=password]), textarea') || t.closest('.sheet')) return;
    activity();
    if (asleep) wakeUp(false);
    nodUntil = now() + 240; typed++;
    const r = t.getBoundingClientRect(); typeLook = { x: r.left + r.width / 2, y: r.top + r.height / 2, t: now() };
    if (typed % 16 === 0 && now() - lastTypeTalk > 12000 && !bub.open) { lastTypeTalk = now(); say(pick(SAYS.typing), 1800); }
  }
  function wakeUp(startle) {
    asleep = false; zz.hidden = true; activity();
    napAfter = Math.min(napAfter * 1.6, 120000); // each nap comes later
    if (startle) { st.vy = 620; st.sq = -0.3; dizzyUntil = now() + 900; wake = now(); say(pick(SAYS.wake), 2200); }
  }
  listen(wrap, (type) => {
    if (!CHEERS[type]) return;
    if (asleep) wakeUp(false);
    activity();
    const big = !(type === 'break' || type === 'namaz' || type === 'announce');
    st.vy = big ? 820 : 420; cheerUntil = now() + (big ? 1400 : 600); joyUntil = now() + 1600;
    if (big) setTimeout(() => burst(stage, st.x, head()[1], 'spark', 8), 250);
    say(pick(CHEERS[type]), 3200);
  });

  // ---- the loop
  function step(t) {
    raf = 0;
    if (dead) return;
    if (!wrap.isConnected) { running = false; setTimeout(() => { if (!wrap.isConnected) stop(); else start(); }, 1200); return; }
    const dt = Math.min(0.033, last ? (t - last) / 1000 : 0.016); last = t;
    if (t - measuredAt > 1500 || !box.w || wrap.parentElement !== heroEl) measure();
    const G = 2600;
    const ground = st.y <= 0.01 && st.vy <= 0;
    const mouseIn = ptr && t - ptr.t < 4000 && near(ptr.cx - box.left, ptr.cy - box.top, 70);
    const [px, py] = ptr ? [ptr.cx - box.left, ptr.cy - box.top] : [0, 0];

    // Falling asleep when nothing has happened for a while.
    if (!asleep && !held && !flying && ground && t - lastAct > napAfter && !bub.talking) {
      asleep = true; zz.hidden = false; say(pick(SAYS.drowsy), 1400, true);
    }

    if (held) {
      const q = held.pts[held.pts.length - 1];
      const gx = clamp(q[0], W / 2, box.w - W / 2), gy = clamp(box.floor - q[1] - W * 0.45, 0, box.h + 120);
      st.vx = (gx - st.x) / Math.max(dt, 0.001); st.vy = (gy - st.y) / Math.max(dt, 0.001);
      st.x += (gx - st.x) * Math.min(1, dt * 22); st.y += (gy - st.y) * Math.min(1, dt * 22);
    } else {
      // Where to go.
      if (!asleep && !flying && t > dizzyUntil) {
        if (mouseIn && !phone) {
          st.tx = clamp(px, box.lo, box.hi);
          if (Math.abs(px - st.x) > 160 && t - chaseSaid > 9000 && t - lastSaid > 4000) { chaseSaid = t; say(pick(SAYS.chase), 1400); }
          // Jump for the mouse when it is above Nova's head.
          const above = box.floor - st.y - W - py;
          if (ground && above > 10 && Math.abs(px - st.x) < 70 && t > (st.jumpAt || 0)) {
            st.vy = Math.sqrt(2 * G * clamp(above + W * 0.3, 60, 170)); st.jumpAt = t + 650; st.sq = -0.25;
          }
        } else if (t > mood.next && ground && !bub.talking) {
          idleMood(t);
        }
      }
      // Sideways: a soft spring on the ground; free flight in the air.
      if (ground && flying) { st.vx *= Math.pow(0.03, dt); if (Math.abs(st.vx) < 40) landed(t); }
      else if (ground) {
        if (st.tx !== null && !asleep && t > dizzyUntil) {
          const ax = 70 * (st.tx - st.x) - 13 * st.vx;
          st.vx = clamp(st.vx + ax * dt, -700, 700);
        } else st.vx *= Math.pow(0.0005, dt);
      } else st.vx *= Math.pow(0.6, dt);
      st.x += st.vx * dt;
      // Up and down.
      if (!ground || st.vy > 0) {
        st.vy -= G * dt; st.y += st.vy * dt;
        if (st.y <= 0) {
          const impact = -st.vy; st.y = 0;
          maxImpact = Math.max(maxImpact, impact);
          if (impact > 700) { st.vy = impact * 0.42; st.sq = Math.min(0.6, impact / 2600); }
          else { st.vy = 0; st.sq = Math.min(0.45, impact / 2000); if (flying) landed(t); }
        }
      }
      // Walls: the stage edges; it bounces off them when thrown.
      const lo = flying ? W / 2 : Math.min(box.lo, st.x), hi = flying ? box.w - W / 2 : Math.max(box.hi, st.x);
      if (st.x < lo) { st.x = lo; st.vx = flying ? -st.vx * 0.5 : 0; }
      if (st.x > hi) { st.x = hi; st.vx = flying ? -st.vx * 0.5 : 0; }
      if (!flying && (st.x < box.lo - 1 || st.x > box.hi + 1) && ground && st.tx === null) st.tx = clamp(st.x, box.lo, box.hi);
      if (st.y > box.floor + 60) { st.y = box.floor + 60; st.vy = Math.min(st.vy, 0); }
    }

    // Caught: the mouse is right on Nova.
    const [hx, hy] = head();
    const on = !!(ptr && !phone && !held && Math.hypot(px - hx, py - hy) < W * 0.4);
    if (on && !caught && !asleep) {
      caughtN++; joyUntil = t + 900;
      if ([1, 5, 10, 25, 50].includes(caughtN) && t - wake > 2000) say(caughtN === 1 ? pick(SAYS.caught) : `Gotcha! That's ${caughtN}.`, 1600);
    }
    caught = on;

    render(t, dt, ground, px, py, mouseIn);
    bub.place(hx, hy - W * 0.3, box.w, box.textR, dt, W); // beside Nova, so the card can stay slim
    schedule();
  }

  function landed(t) {
    flying = false; st.vx *= 0.3;
    if (maxImpact > 1500) { dizzyUntil = t + 2200; setTimeout(() => say(pick(SAYS.dizzy), 2200), 150); }
    else say(pick(SAYS.land), 1500);
    st.tx = clamp(st.x, box.lo, box.hi); mood.next = t + 3500;
  }

  /** Left alone, Nova goes through small moods. */
  function idleMood(t) {
    mood.next = t + 3500 + Math.random() * 4000;
    const r = Math.random();
    if (r < 0.32 && box.hi - box.lo > 40) { st.tx = box.lo + Math.random() * (box.hi - box.lo); }
    else if (r < 0.52) { st.look = [pick([-1, 1]) * (0.6 + Math.random() * 0.4), -0.2 + Math.random() * 0.5]; mood.until = t + 1800; }
    else if (r < 0.64) { st.vy = 360; st.sq = -0.2; }
    else if (r < 0.82 && t - lastThought > 14000) { lastThought = t; say(pick(SAYS.mind), 2600, true); }
    else if (t - lastThought > 30000) { lastThought = t; say(TIPS[tipN++ % TIPS.length], 3600); }
  }

  function render(t, dt, ground, px, py, mouseIn) {
    const dizzy = t < dizzyUntil, joy = t < joyUntil || caught, cheer = t < cheerUntil;
    const speed = Math.abs(st.vx);
    const run = ground && !held ? clamp(speed / 240, 0, 1) : 0;
    st.phase += dt * (5 + speed * 0.035);
    // Squash and stretch: a spring back to round.
    st.sqV += (-260 * st.sq - 16 * st.sqV) * dt; st.sq += st.sqV * dt;
    const stretch = !ground ? clamp(Math.abs(st.vy) / 2600, 0, 0.14) : 0;
    const sx = 1 + st.sq * 0.28 - stretch * 0.5, sy = 1 - st.sq * 0.28 + stretch;
    // Lean with speed; the ring wobbles behind the body.
    const leanT = held ? Math.sin(t / 90) * 10 : clamp(st.vx * 0.028, -15, 15);
    st.lean += (leanT - st.lean) * Math.min(1, dt * 10);
    st.ringV += (-120 * (st.ring - (-14 - st.vx * 0.018)) - 7 * st.ringV) * dt; st.ring += st.ringV * dt;
    const breathe = asleep ? Math.sin(t / 700) * 1.6 : Math.sin(t / 420) * 0.9;
    const bob = run ? -Math.abs(Math.sin(st.phase)) * 4 : breathe;
    const nod = t < nodUntil ? 2.5 : 0;
    p.body.setAttribute('transform',
      `translate(60 ${92 + bob + nod}) rotate(${st.lean.toFixed(2)}) scale(${sx.toFixed(3)} ${sy.toFixed(3)}) translate(-60 -92)`);
    p.ringB.setAttribute('transform', `rotate(${st.ring.toFixed(2)} 60 58)`);
    p.ringF.setAttribute('transform', `rotate(${st.ring.toFixed(2)} 60 58)`);
    // Legs: run, tuck in the air, dangle when held.
    let lL = 0, lR = 0;
    if (held) { lL = Math.sin(t / 70) * 26; lR = -lL; }
    else if (!ground) { lL = st.vy > 0 ? 22 : -10; lR = -lL; }
    else { lL = Math.sin(st.phase) * 34 * run; lR = -lL; }
    p.legL.setAttribute('transform', `translate(51 ${86 + bob * 0.4}) rotate(${lL.toFixed(1)})`);
    p.legR.setAttribute('transform', `translate(69 ${86 + bob * 0.4}) rotate(${lR.toFixed(1)})`);
    // Arms: swing when running, reach for the mouse, wave when talking, up when happy.
    let aL = -Math.sin(st.phase) * 24 * run, aR = Math.sin(st.phase) * 24 * run;
    const reach = mouseIn && !phone && py < box.floor - st.y - W * 0.8 && Math.abs(px - st.x) < 120;
    if (asleep) { aL = -12; aR = -12; }
    else if (held || dizzy) { aL = 95 + Math.sin(t / 60) * 35; aR = 95 + Math.cos(t / 60) * 35; }
    else if (cheer || caught) { aL = 140 + Math.sin(t / 80) * 12; aR = 140 + Math.cos(t / 80) * 12; }
    else if (reach) { aL = 115; aR = 115; }
    else if (bub.talking) { aR = 70 + Math.sin(t / 110) * 28; }
    p.armL.setAttribute('transform', `translate(30 62) rotate(${aL.toFixed(1)})`);
    p.armR.setAttribute('transform', `translate(90 62) rotate(${(-aR).toFixed(1)})`);
    // Where Nova looks: the mouse, the box being typed in, or around.
    let lx = 0, ly = 0;
    const [hx, hy] = head();
    const target = typeLook && t - typeLook.t < 1500 ? [typeLook.x - box.left, typeLook.y - box.top] : ptr && t - ptr.t < 6000 ? [px, py] : null;
    if (target && !asleep) { const dx = target[0] - hx, dy = target[1] - hy, d = Math.max(1, Math.hypot(dx, dy)); lx = (dx / d) * Math.min(1, d / 90); ly = (dy / d) * Math.min(1, d / 90); }
    else if (outSide && !asleep) lx = outSide === 'L' ? -1 : 1;
    else if (t < mood.until) [lx, ly] = st.look;
    else if (!asleep && Math.abs(st.vx) > 30) lx = Math.sign(st.vx) * 0.7;
    st.lookX += (lx - st.lookX) * Math.min(1, dt * 9); st.lookY += (ly - st.lookY) * Math.min(1, dt * 9);
    p.face.setAttribute('transform', `translate(${(st.lookX * 4.5).toFixed(2)} ${(st.lookY * 3).toFixed(2)})`);
    // Blink now and then.
    if (t > st.blinkAt) { st.blink = t; st.blinkAt = t + 2200 + Math.random() * 3800; }
    const bl = t - st.blink < 130 ? 0.12 : 1;
    const wide = t < surpriseUntil || held || t - wake < 700;
    for (const e of p.eyes) e.open.setAttribute('transform', `translate(${(st.lookX * 1.6).toFixed(2)} ${(st.lookY * 1.4).toFixed(2)}) scale(${wide ? 1.18 : 1} ${(wide ? 1.18 : 1) * bl})`);
    // The face.
    const talkOpen = bub.talking && Math.floor(t / 110) % 2 === 0;
    if (dizzy) setFace(p, 'dizzy', 'wavy');
    else if (held || t < surpriseUntil) setFace(p, 'normal', 'oh');
    else if (asleep) setFace(p, 'closed', 'sleep');
    else if (joy || cheer) setFace(p, 'happy', talkOpen || cheer ? 'talk' : 'smile');
    else setFace(p, 'normal', talkOpen ? 'talk' : 'smile');
    p.cheeks.setAttribute('opacity', joy || cheer ? '.9' : '.3');
    // The shadow shrinks as Nova goes up.
    const sh = clamp(1 - st.y / 220, 0.35, 1);
    p.shadow.setAttribute('transform', `translate(60 ${115 + st.y * (120 / W)}) scale(${sh.toFixed(3)} 1) translate(-60 -115)`);
    p.shadow.setAttribute('opacity', (0.4 + sh * 0.6).toFixed(2));
    // Place Nova (the floor is at 95% of the drawing).
    const left = st.x - W / 2, top = box.floor - W * 0.96 - st.y;
    me.style.setProperty('transform', `translate(${left.toFixed(1)}px, ${top.toFixed(1)}px)`);
    zz.style.setProperty('transform', `translate(${(hx + W * 0.25).toFixed(1)}px, ${(hy - W * 0.45).toFixed(1)}px)`);
    stars.hidden = !dizzy;
    if (dizzy) stars.style.setProperty('transform', `translate(${hx.toFixed(1)}px, ${(hy - W * 0.42).toFixed(1)}px)`);
  }

  function schedule() { if (running && !raf && !dead) raf = requestAnimationFrame(step); }
  function start() { if (dead || reduced()) return; running = true; last = 0; schedule(); }
  function pause() { running = false; if (raf) cancelAnimationFrame(raf); raf = 0; }
  function stop() {
    dead = true; pause(); bub.hush();
    window.removeEventListener('pointermove', onMove); document.removeEventListener('mouseout', onOut);
    document.removeEventListener('input', onType, true); window.removeEventListener('keydown', activity);
    window.removeEventListener('scroll', activity); document.removeEventListener('visibilitychange', onVis);
    if (io) io.disconnect();
    if (ro) ro.disconnect();
  }
  function onVis() { if (document.hidden) pause(); else start(); }

  window.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('mouseout', onOut);
  document.addEventListener('input', onType, true);
  window.addEventListener('keydown', activity);
  window.addEventListener('scroll', activity, { passive: true });
  document.addEventListener('visibilitychange', onVis);
  me.addEventListener('pointerdown', onDown);
  me.addEventListener('pointerup', onUp);
  me.addEventListener('pointercancel', () => { held = null; });
  me.addEventListener('click', (e) => { if (e.detail === 0 || reduced()) tap(); }); // keyboard Enter / Space; still Nova
  me.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse' && !asleep && now() - lastSaid > 9000) say(pick(SAYS.hello), 1500); });
  const io = 'IntersectionObserver' in window ? new IntersectionObserver((en) => { if (en[0].isIntersecting) start(); else pause(); }) : null;
  if (io) io.observe(stage);
  // Measure again whenever the card changes size (fonts loading, a turned phone).
  const ro = 'ResizeObserver' in window ? new ResizeObserver(() => { if (wrap.isConnected) { measure(); if (reduced()) render(now(), 0.016, true, 0, 0, false); } }) : null;
  if (ro) ro.observe(stage);

  // First frame once it is on the page, then the greeting.
  requestAnimationFrame(() => {
    if (!measure()) return;
    if (reduced()) render(now(), 0.016, true, 0, 0, false);
    // Nova comes running in from the right.
    if (!reduced()) { st.x = box.hi + 60; st.tx = box.hi; }
    start();
    setTimeout(() => { if (wrap.isConnected) say(greeting(app), 3200); }, 700);
  });
  return wrap;
}

/* ---- Nova on the other tabs ------------------------------------------------------- */

/**
 * The larger Nova in the corner of the other tabs (bottom right on a computer,
 * bottom left on a phone). It breathes, blinks, watches the mouse, waves and
 * hops when the mouse comes near, dozes when left alone, and a tap opens the
 * AI chat. When you switch tabs it floats down from the top, swaying with its
 * arms up, lands with a squash and says a short line now and then.
 */
let cornerTab = null; // the tab Nova was last shown on (a new tab = the drop-in)
const LANDINGS = ['Wheee!', 'Made it!', 'Ta-da!', 'Coming through!', 'Nailed the landing.', 'Hi again!', 'Whoosh!'];
export function cornerBuddy(app, withFab, tab) {
  if (!buddyOn()) return null;
  const p = drawNova(84, true);
  const zz = h('span', { class: 'nv-zz nv-zz-corner', 'aria-hidden': 'true', hidden: true }, h('i', null, 'z'), h('i', null, 'z'), h('i', null, 'Z'));
  const box = h('button', { type: 'button', class: 'nova-corner' + (withFab ? ' nova-with-fab' : ''),
    'aria-label': 'Ask Nova (AI chat)', title: 'Ask Nova', onclick: () => { hop = performance.now(); setTimeout(() => openChat(app), 220); } },
    h('span', { class: 'nova-corner-pic' }, p.svg, zz), h('span', { class: 'nova-caption' }, 'Ask Nova'));
  if (!sessionStorage.getItem('wn:nova-hint')) {
    sessionStorage.setItem('wn:nova-hint', '1');
    const hint = h('span', { class: 'nova-hint', 'aria-hidden': 'true' }, 'Ask me anything!');
    box.append(hint);
    setTimeout(() => hint.remove(), 4200);
  }
  let ptr = null, lastAct = performance.now(), asleep = false, hover = false, hop = 0, joy = 0, lx = 0, ly = 0, blinkAt = 0, blink = 0, raf = 0, dead = false;
  // The drop-in: only when the tab changed (not on a redraw of the same tab), and not under "reduce motion".
  const DROP = 1700;
  let dropAt = tab && tab !== cornerTab && !reduced() ? -1 : 0, dropFrom = 0;
  cornerTab = tab || cornerTab;
  if (dropAt) box.classList.add('nova-dropping');
  const landLine = (text) => {
    const b = h('span', { class: 'nova-hint nova-land', 'aria-hidden': 'true' }, text);
    box.append(b); setTimeout(() => b.remove(), 1800);
  };
  const onMove = (e) => {
    lastAct = performance.now();
    if (e.pointerType !== 'mouse') return;
    ptr = [e.clientX, e.clientY];
    if (asleep) { const r = box.getBoundingClientRect(); if (Math.hypot(e.clientX - r.left - r.width / 2, e.clientY - r.top - r.height / 2) < 220) { asleep = false; zz.hidden = true; hop = performance.now(); } }
  };
  box.addEventListener('pointerenter', () => { hover = true; joy = performance.now(); hop = performance.now(); });
  box.addEventListener('pointerleave', () => { hover = false; });
  listen(box, (type) => { if (CHEERS[type]) { asleep = false; zz.hidden = true; hop = joy = performance.now(); } });
  function frame(t) {
    raf = 0;
    if (dead) return;
    if (!box.isConnected) { setTimeout(() => { if (!box.isConnected) { dead = true; window.removeEventListener('pointermove', onMove); } else go(); }, 1200); return; }
    if (dropAt) {
      if (dropAt < 0) { dropAt = t; const r = box.getBoundingClientRect(); dropFrom = -(r.top + r.height + 10); } // start just above the screen
      const k = Math.min(1, (t - dropAt) / DROP), left = 1 - k;
      const ease = 1 - Math.pow(1 - k, 3); // fast start, slow touchdown
      const sway = Math.sin(k * Math.PI * 3.2) * left * 26, tilt = Math.sin(k * Math.PI * 3.2 + 0.6) * left * 16;
      box.style.setProperty('transform', `translate(${sway.toFixed(1)}px, ${(dropFrom * (1 - ease)).toFixed(1)}px) rotate(${tilt.toFixed(1)}deg)`);
      p.armL.setAttribute('transform', `translate(30 62) rotate(${125 + Math.sin(t / 120) * 15})`);
      p.armR.setAttribute('transform', `translate(90 62) rotate(${-125 - Math.sin(t / 120) * 15})`);
      p.legL.setAttribute('transform', `translate(51 86) rotate(${Math.sin(t / 95) * 22})`);
      p.legR.setAttribute('transform', `translate(69 86) rotate(${-Math.sin(t / 95 + 1) * 22})`);
      p.body.setAttribute('transform', 'translate(0 0)');
      setFace(p, 'happy', 'oh');
      p.cheeks.setAttribute('opacity', '.9');
      if (k >= 1) { // touchdown: squash, smile, and sometimes a line
        dropAt = 0; box.style.removeProperty('transform'); box.classList.remove('nova-dropping');
        hop = t - 560; joy = t; lastAct = performance.now();
        if (Math.random() < 0.6) landLine(LANDINGS[Math.floor(Math.random() * LANDINGS.length)]);
      }
      go(); return;
    }
    if (!asleep && t - lastAct > 20000 && !hover) { asleep = true; zz.hidden = false; }
    const since = t - hop, jumping = since < 600;
    const jy = jumping ? -Math.sin((since / 600) * Math.PI) * 14 : 0;
    const sq = since > 560 && since < 760 ? Math.sin(((since - 560) / 200) * Math.PI) * 0.12 : 0;
    const breathe = asleep ? Math.sin(t / 700) * 1.6 : Math.sin(t / 420) * 0.9;
    p.body.setAttribute('transform', `translate(60 ${92 + breathe + jy}) scale(${1 + sq} ${1 - sq}) translate(-60 -92)`);
    const legs = jumping ? 18 : 0;
    p.legL.setAttribute('transform', `translate(51 ${86 + jy}) rotate(${legs})`);
    p.legR.setAttribute('transform', `translate(69 ${86 + jy}) rotate(${-legs})`);
    const wave = hover ? 110 + Math.sin(t / 110) * 30 : asleep ? -12 : 0;
    p.armL.setAttribute('transform', `translate(30 62) rotate(${asleep ? -12 : jumping ? 100 : 0})`);
    p.armR.setAttribute('transform', `translate(90 62) rotate(${-wave})`);
    let tx = 0, ty = 0;
    if (ptr && !asleep) { const r = box.getBoundingClientRect(); const dx = ptr[0] - r.left - r.width / 2, dy = ptr[1] - r.top - r.height * 0.35, d = Math.max(1, Math.hypot(dx, dy)); tx = (dx / d) * Math.min(1, d / 160); ty = (dy / d) * Math.min(1, d / 160); }
    lx += (tx - lx) * 0.15; ly += (ty - ly) * 0.15;
    p.face.setAttribute('transform', `translate(${(lx * 4.5).toFixed(2)} ${(ly * 3).toFixed(2)})`);
    if (t > blinkAt) { blink = t; blinkAt = t + 2400 + Math.random() * 3600; }
    const bl = t - blink < 130 ? 0.12 : 1;
    for (const e of p.eyes) e.open.setAttribute('transform', `translate(${(lx * 1.6).toFixed(2)} ${(ly * 1.4).toFixed(2)}) scale(1 ${bl})`);
    const happy = hover || t - joy < 1400;
    if (asleep) setFace(p, 'closed', 'sleep'); else setFace(p, happy ? 'happy' : 'normal', happy ? 'talk' : 'smile');
    p.cheeks.setAttribute('opacity', happy ? '.9' : '.3');
    go();
  }
  function go() { if (!raf && !dead && !document.hidden && !reduced()) raf = requestAnimationFrame(frame); }
  window.addEventListener('pointermove', onMove, { passive: true });
  document.addEventListener('visibilitychange', () => { if (!document.hidden) go(); });
  go();
  keepClear(box);
  return box;
}

/**
 * Nova never covers something you can tap (1.20): while a button, link or box
 * of the page is behind it, it steps aside to the edge of the screen and lets
 * taps through; it comes back when the place is free.
 */
function keepClear(box) {
  let wait = 0;
  const check = () => {
    wait = 0;
    if (!box.isConnected) return;
    if (box.classList.contains('nova-dropping')) { later(); return; }
    // Where Nova stands when it is not stepping aside.
    const tucked = box.classList.contains('nova-aside');
    const w = box.offsetWidth, hgt = box.offsetHeight, cs = getComputedStyle(box);
    const right = window.innerWidth - (parseFloat(cs.right) || 0), bottom = window.innerHeight - (parseFloat(cs.bottom) || 0);
    let hit = false;
    for (const fx of [0.05, 0.5, 0.95]) for (const fy of [0.05, 0.35, 0.65, 0.95]) {
      if (hit) break;
      hit = document.elementsFromPoint(right - w * fx, bottom - hgt * fy).some((e) => !box.contains(e) && !!e.closest('.main') && !!e.closest('button, a, input, select, textarea, summary, label'));
    }
    if (hit !== tucked) box.classList.toggle('nova-aside', hit);
  };
  const later = () => { if (!wait) wait = setTimeout(check, 180); };
  const stop = () => { if (!box.isConnected) { clearInterval(slow); window.removeEventListener('scroll', later); window.removeEventListener('resize', later); } };
  window.addEventListener('scroll', later, { passive: true });
  window.addEventListener('resize', later);
  const slow = setInterval(() => { stop(); if (!document.hidden) check(); }, 1500); // the page below may have changed
  later();
}

/** On/off for Nova on this device (Me → Appearance; Settings → Account for the manager). */
export function buddySwitch(app) {
  const c = chips({ label: 'Nova, the planet buddy', value: buddyOn() ? 'on' : 'off',
    options: [{ key: 'on', label: 'On' }, { key: 'off', label: 'Off' }],
    onChange: (v) => { setBuddy(v === 'on'); app.render(); } });
  // The manager can look at Nova's special days (party.js) at any time.
  const looks = app.me && app.me.is_manager && buddyOn() ? h('div', { class: 'field' }, h('p', { class: 'field-label' }, 'Nova\'s special days'),
    h('div', { class: 'chips' }, [['newyear', 'New Year'], ['monday', 'Monday'], ['weekend', 'Saturday'], ['green', '14 August']]
      .map(([k, label]) => h('button', { type: 'button', class: 'chip', onclick: () => previewParty(k, app.me.name) }, label))),
    h('p', { class: 'field-hint' }, 'Tap one to see it. Everyone gets it by itself the first time they open the app that day (also on 23 March).')) : null;
  return h('div', null, c.el, h('p', { class: 'field-hint' }, 'Nova cheers you on and opens the AI chat. This setting is for this device.'), looks);
}

/** Tell Nova something happened (used by day.js and wrapup.js). */
export function novaEvent(type) {
  window.dispatchEvent(new CustomEvent('nova', { detail: { type } }));
}
