/*
 * party.js - Nova's special days (1.15).
 *
 * The first time someone opens the app on a special day, Nova takes over the
 * whole screen for 7 to 10 seconds, then the app carries on:
 *   New Year (1 to 3 January, once)  countdown, fireworks, party hat
 *   23 March and 14 August           flag and green confetti
 *   Monday                           rocket Nova and a line that changes weekly
 *   Saturday (the last working day)  dancing Nova with sunglasses
 * At most one a day on each device. A tap or any key skips it. It never opens
 * over a form or while someone is typing, and not when Nova is switched off.
 * Under the device's "reduce motion" setting it is a still card.
 * Days are Karachi days; Monday and Saturday start at 5 am, so a night shift
 * that runs past midnight doesn't get tomorrow's greeting.
 *
 * To add a day: add it to eventsFor() and, for a new look, to LOOKS and app.css.
 */
import { h } from './ui.js';
import { store } from './store.js';
import { serverNow } from './api.js';
import { dateKey, hhmmOf } from './fmt.js';
import { buddyOn, drawNova, setFace, svgEl } from './mascot.js';

const KEY = 'party'; // { day: the last day one was shown, ids: the last few shown }
const MONDAY = [
  'New week, fresh start. Pick your Top 3 and go!',
  'Small steps today, big wins by Saturday.',
  'Start with the hardest one. The rest will feel easy.',
  'You don\'t have to do it all. Just start.',
  'Last week is done. This one is yours.',
  'Focus on one thing at a time. That\'s the superpower.',
  'Great weeks start with one finished task.',
  'Your best work is still ahead of you.'
];
const WEEKEND = [
  'Last day of the week. Finish strong, you\'ve earned your Sunday!',
  'Look how much you got done this week!',
  'One more good push, then a well-earned rest.',
  'Good work, good people, good weekend vibes.'
];
const LOOKS = {
  newyear: { ms: 9800, colors: ['#fbbf24', '#f472b6', '#22d3ee', '#a78bfa', '#ffffff'] },
  green: { ms: 8000, colors: ['#22c55e', '#ffffff', '#86efac', '#15803d'] },
  monday: { ms: 7500, colors: ['#a5f3fc', '#ffffff', '#c4b5fd'] },
  weekend: { ms: 7500, colors: ['#fbbf24', '#f472b6', '#22d3ee', '#a78bfa', '#34d399'] }
};

/** The special days that fit this moment, the most special first. */
export function eventsFor(now) {
  const day = dateKey(now), [y, , d] = day.split('-').map(Number), md = day.slice(5);
  const noon = new Date(day + 'T12:00:00+05:00'), wd = noon.getUTCDay(), week = Math.floor(noon.getTime() / 604800000);
  const out = [];
  if (md.startsWith('01-') && d <= 3) {
    out.push({ id: 'newyear-' + y, look: 'newyear', kicker: String(y), title: (n) => `Happy New Year${n}!`, line: `New year, new wins. Let's make ${y} our best one yet.` });
  }
  if (md === '03-23') out.push({ id: 'pakday-' + y, look: 'green', kicker: '23 March', title: (n) => `Happy Pakistan Day${n}!`, line: 'Proud of where we come from, and of what we build together.' });
  if (md === '08-14') out.push({ id: 'indday-' + y, look: 'green', kicker: '14 August', title: (n) => `Happy Independence Day${n}!`, line: 'Pakistan Zindabad! Enjoy the day.' });
  if (hhmmOf(now) >= '05:00') {
    if (wd === 1) out.push({ id: 'mon-' + day, look: 'monday', kicker: 'Motivated Monday', title: (n) => `Let's go${n}!`, line: MONDAY[week % MONDAY.length] });
    if (wd === 6) out.push({ id: 'sat-' + day, look: 'weekend', kicker: 'Almost weekend!', title: (n) => `Happy Saturday${n}!`, line: WEEKEND[week % WEEKEND.length] });
  }
  return out;
}

/** What to show now, or null: nothing special, or this device already had one today. */
export function dueParty(now) {
  const seen = store.get(KEY) || {};
  if (seen.day === dateKey(now)) return null;
  return eventsFor(now).find((e) => !(seen.ids || []).includes(e.id)) || null;
}

let timer = null, open = null;
/** Called whenever a screen is shown or the app comes back to the front (main.js). ok(): nothing open or being typed. */
export function checkParty(app, ok) {
  clearTimeout(timer);
  if (open || !buddyOn() || !dueParty(serverNow())) return;
  timer = setTimeout(() => {
    const me = app.me, now = serverNow(), ev = dueParty(now);
    if (!ev || open || document.hidden || !me || me.status !== 'active' || !store.get('token') || !buddyOn() || !ok()) return;
    const seen = store.get(KEY) || {};
    store.set(KEY, { day: dateKey(now), ids: (seen.ids || []).concat(ev.id).slice(-12) });
    showParty(ev, me.name);
  }, 1200);
}

/** The manager can look at each one at any time (Settings, Account). It doesn't count as shown. */
export function previewParty(look, name) {
  const at = { newyear: '2027-01-01', green: '2027-08-14', monday: '2027-01-04', weekend: '2027-01-09' }[look];
  let ev = eventsFor(new Date(at + 'T09:00:00+05:00'))[0];
  if (look === 'newyear') { const y = Number(dateKey(new Date(serverNow().getTime() + 300 * 86400000)).slice(0, 4)); ev = eventsFor(new Date(y + '-01-01T09:00:00+05:00'))[0]; }
  showParty(ev, name);
}

export function showParty(ev, name) {
  if (open) return;
  const still = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const look = LOOKS[ev.look], first = String(name || '').trim().split(' ')[0];
  const count = ev.look === 'newyear' && !still ? 2100 : 0; // the 3, 2, 1
  const canvas = h('canvas', { class: 'party-fx', 'aria-hidden': 'true' });
  const nova = makeNova(ev.look);
  const stage = h('div', { class: 'party-nova', 'aria-hidden': 'true' }, nova.svg);
  const title = ev.title(first ? ', ' + first : '');
  const words = h('div', { class: 'party-words', role: 'status' },
    h('p', { class: 'party-kicker' }, ev.kicker), h('h2', { class: 'party-title' }, title), h('p', { class: 'party-line' }, ev.line));
  const skip = h('button', { type: 'button', class: 'party-skip' }, 'Tap to skip');
  const box = h('div', { class: `party party-${ev.look}` + (still ? ' party-still' : ''), role: 'dialog', 'aria-modal': 'true', 'aria-label': title },
    canvas, count ? h('div', { class: 'party-count', 'aria-hidden': 'true' }, ['3', '2', '1'].map((n, i) => h('span', { style: { '--i': String(i) } }, n))) : null,
    h('div', { class: 'party-in' }, stage, words), skip);
  box.style.setProperty('--wait', count + 'ms');
  const before = document.activeElement;
  let raf = 0, done = false;
  function close() {
    if (done) return;
    done = true;
    box.classList.add('party-out');
    document.removeEventListener('keydown', onKey, true);
    setTimeout(() => { cancelAnimationFrame(raf); box.remove(); open = null; if (before && before.isConnected && before.focus) before.focus({ preventScroll: true }); }, still ? 0 : 450);
  }
  const onKey = (e) => { if (['Shift', 'Control', 'Alt', 'Meta'].includes(e.key)) return; e.preventDefault(); e.stopPropagation(); close(); };
  box.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  document.body.append(box);
  open = box;
  skip.focus({ preventScroll: true });
  setTimeout(close, look.ms - 450);
  if (still) { nova.frame(0, stage, true); return; }

  // ---- the moving part
  const fx = makeFx(canvas, ev.look, look.colors);
  const t0 = performance.now(); let last = t0;
  const step = (now) => {
    const t = (now - t0 - count) / 1000, dt = Math.min(0.04, (now - last) / 1000); last = now;
    nova.frame(t, stage, false);
    fx(t, dt, t > (look.ms - count) / 1000 - 1.6);
    raf = requestAnimationFrame(step);
  };
  raf = requestAnimationFrame(step);
}

/* ---- Nova, dressed for the day ----------------------------------------------------- */
function makeNova(look) {
  const p = drawNova(220, true), s = svgEl;
  p.shadow.setAttribute('display', 'none');
  let flame = null, flag = null;
  if (look === 'newyear') {
    p.body.append(s('g', { transform: 'rotate(10 60 24)' },
      s('path', { d: 'M44 27 L60 -10 L76 27 Q60 33 44 27 Z', fill: '#f472b6' }),
      s('path', { d: 'M50 13 L70 13 L73 20 L47 20 Z', fill: '#fbbf24' }), s('path', { d: 'M55 1 L65 1 L67 7 L53 7 Z', fill: '#22d3ee' }),
      s('circle', { cx: 60, cy: -11, r: 5, fill: '#fff' })));
  }
  if (look === 'weekend') {
    p.face.append(s('path', { d: 'M38 46 H82', stroke: '#160b33', 'stroke-width': 3, 'stroke-linecap': 'round' }),
      s('path', { d: 'M39 46 h18 v5 a9 9 0 0 1 -18 0 Z', fill: '#160b33' }), s('path', { d: 'M63 46 h18 v5 a9 9 0 0 1 -18 0 Z', fill: '#160b33' }),
      s('path', { d: 'M43 49 l5 6 M67 49 l5 6', stroke: '#67e8f9', 'stroke-width': 2, 'stroke-linecap': 'round', opacity: '.8' }));
  }
  if (look === 'monday') {
    flame = [51, 69].map((x) => { const g = s('g', { transform: `translate(${x} 110)` }, s('path', { d: 'M-6 0 Q0 34 6 0 Z', fill: '#f97316' }), s('path', { d: 'M-3 0 Q0 20 3 0 Z', fill: '#fde68a' })); p.svg.append(g); return g; });
    p.body.append(s('path', { d: 'M27.5 45 Q60 33 92.5 45 L91 37 Q60 25 29 37 Z', fill: '#f43f5e' }), s('path', { d: 'M91 40 l12 -5 l-3 7 l7 4 Z', fill: '#f43f5e' }));
  }
  if (look === 'green') {
    flag = s('g', { transform: 'translate(12 8)' }, s('path', { d: 'M0 4 V-44', stroke: '#e5e7eb', 'stroke-width': 2.5, 'stroke-linecap': 'round' }),
      s('path', { d: 'M1 -44 H9 V-22 H1 Z', fill: '#fff' }), s('path', { d: 'M9 -44 H36 V-22 H9 Z', fill: '#0b5d2a' }), s('path', { d: 'M1 -44 H36 V-22 H1 Z', fill: 'none', stroke: '#f0fdf4', 'stroke-width': 1.6, 'stroke-linejoin': 'round' }),
      s('path', { d: 'M25 -39.5 a7 7 0 1 0 3 9 a5.6 5.6 0 1 1 -3 -9 Z', fill: '#fff' }), s('circle', { cx: 27.5, cy: -36.5, r: 1.6, fill: '#fff' }));
    p.armR.append(flag);
  }
  const limb = (el, x, y, a) => el.setAttribute('transform', `translate(${x} ${y}) rotate(${a.toFixed(1)})`);
  return { svg: p.svg, frame(t, stage, still) {
    let x = 0, y = 0, rot = 0, aL = 135, aR = -135, lL = 0, lR = 0, sq = 0, mouth = 'talk', eyes = 'happy';
    const S = Math.sin;
    if (look === 'newyear' && t < 0) { // the countdown: wide-eyed, bouncing on its toes
      eyes = 'normal'; mouth = 'oh'; y = 30 - Math.abs(S(t * 5.2)) * 10; aL = 20; aR = -20;
    } else if (look === 'newyear') {
      const j = (t % 0.95) / 0.95, up = S(j * Math.PI); y = -up * 62; sq = j < 0.1 ? 0.12 : -up * 0.05;
      rot = Math.floor(t / 0.95) % 4 === 3 ? j * 360 : S(t * 3) * 6; aL = 140 + S(t * 16) * 16; aR = -140 + S(t * 16) * 16; lL = up * 24; lR = -lL;
    } else if (look === 'monday') {
      const k = Math.min(1, Math.max(0, t / 1.3)), ease = 1 - Math.pow(1 - k, 3), out = Math.max(0, t - 6.3);
      y = (1 - ease) * (innerHeight * 0.9) + S(t * 2.6) * 12 - out * out * 1500; x = S(t * 1.7) * 14; rot = S(t * 1.7) * 7;
      aL = 14; aR = -112 + S(t * 9) * 7; eyes = t < 1 ? 'normal' : 'happy';
    } else if (look === 'weekend') {
      const b = t * 5.6; x = S(b / 2) * 42; y = -Math.abs(S(b)) * 20; rot = S(b / 2) * 13; aL = 95 + S(b) * 55; aR = -95 + S(b) * 55; lL = S(b) * 20; lR = S(b) * 20; mouth = 'smile';
    } else {
      const j = (t % 1.3) / 1.3; y = -S(j * Math.PI) * 26; rot = S(t * 2.4) * 5; aL = 120 + S(t * 8) * 18; aR = -62 + S(t * 6) * 20;
    }
    if (still) { x = 0; y = 0; rot = 0; sq = 0; eyes = 'happy'; mouth = 'talk'; }
    stage.style.setProperty('transform', `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) rotate(${rot.toFixed(1)}deg)`);
    p.body.setAttribute('transform', `translate(60 92) scale(${(1 + sq).toFixed(3)} ${(1 - sq).toFixed(3)}) translate(-60 -92)`);
    limb(p.armL, 30, 62, aL); limb(p.armR, 90, 62, aR); limb(p.legL, 51, 86, lL); limb(p.legR, 69, 86, lR);
    if (flag) flag.setAttribute('transform', `translate(12 8) rotate(${(-aR + S(t * 7) * 6).toFixed(1)})`); // the pole stays upright
    if (flame) flame.forEach((g, i) => g.setAttribute('transform', `translate(${i ? 69 : 51} 110) scale(1 ${(1 + S(t * 40 + i * 2) * 0.25).toFixed(2)})`));
    setFace(p, eyes, mouth); p.cheeks.setAttribute('opacity', '.9');
  } };
}

/* ---- Fireworks, confetti and stars ------------------------------------------------- */
function makeFx(canvas, look, colors) {
  const g = canvas.getContext('2d'), rnd = (a, b) => a + Math.random() * (b - a), pick = () => colors[Math.floor(Math.random() * colors.length)];
  let W = 0, H = 0, next = 0, bits = [];
  const size = () => { const r = Math.min(2, devicePixelRatio || 1); if (canvas.width === Math.round(innerWidth * r) && canvas.height === Math.round(innerHeight * r)) return;
    W = innerWidth; H = innerHeight; canvas.width = Math.round(W * r); canvas.height = Math.round(H * r); g.setTransform(r, 0, 0, r, 0, 0); };
  const burst = (x, y) => { const c = pick(), c2 = pick(), n = W < 640 ? 34 : 54, v = rnd(170, 300);
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, k = v * rnd(0.55, 1); bits.push({ k: 'spark', x, y, vx: Math.cos(a) * k, vy: Math.sin(a) * k, life: rnd(0.9, 1.6), age: 0, c: i % 3 ? c : c2 }); } };
  const paper = () => bits.push({ k: 'paper', x: rnd(0, W), y: -14, vx: rnd(-30, 30), vy: rnd(110, 230), life: 9, age: 0, c: pick(), r: rnd(0, 6), s: rnd(6, 12), w: rnd(2, 7) });
  const star = (y) => bits.push({ k: 'star', x: rnd(0, W), y: y === undefined ? -40 : y, vx: 0, vy: rnd(420, 1100), life: 6, age: 0, c: pick() });
  return (t, dt, ending) => {
    size(); g.clearRect(0, 0, W, H);
    if (t >= 0 && !ending && bits.length < 420 && t >= next) {
      if (look === 'newyear') { burst(rnd(0.08, 0.92) * W, rnd(0.08, 0.5) * H); for (let i = 0; i < 6; i++) paper(); next = t + (t < 0.5 ? 0.16 : rnd(0.28, 0.5)); }
      else if (look === 'monday') { for (let i = 0; i < 3; i++) star(); next = t + 0.05; }
      else { for (let i = 0; i < (t < 0.4 ? 8 : 3); i++) paper(); next = t + 0.07; }
    }
    bits = bits.filter((b) => (b.age += dt) < b.life && b.y < H + 60);
    for (const b of bits) {
      if (b.k === 'spark') { b.vx *= Math.pow(0.25, dt); b.vy = b.vy * Math.pow(0.25, dt) + 150 * dt; }
      const px = b.x, py = b.y; b.x += (b.vx + (b.k === 'paper' ? Math.sin(b.age * b.w) * 40 : 0)) * dt; b.y += b.vy * dt;
      g.globalAlpha = b.k === 'spark' ? Math.max(0, 1 - b.age / b.life) : b.k === 'star' ? 0.55 : 1;
      if (b.k === 'paper') { g.save(); g.translate(b.x, b.y); g.rotate(b.r + b.age * b.w); g.scale(1, Math.cos(b.age * b.w * 1.3)); g.fillStyle = b.c; g.fillRect(-b.s / 2, -b.s / 3, b.s, b.s * 0.66); g.restore(); }
      else { const tail = b.k === 'star' ? 0.05 : 0.035; g.strokeStyle = b.c; g.lineWidth = b.k === 'star' ? 1.6 : 2.6; g.lineCap = 'round'; g.beginPath(); g.moveTo(px - b.vx * tail, py - b.vy * tail); g.lineTo(b.x, b.y); g.stroke(); }
    }
    g.globalAlpha = 1;
  };
}
