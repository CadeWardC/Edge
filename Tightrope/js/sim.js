// The show: the ropes, what is on them, and how a walker keeps (or loses) their balance.
// No DOM, no network. Every number that sets the difficulty is here.
//
// A show is five acts. Each act is a race along four ropes strung side by side, and what is on the rope
// (wind, birds, slack stretches) is the same for all four. A walker's balance depends only on that walker's
// own input and the act's clock, so every phone runs its own walker and only tells the others where it is.

export const DT = 1 / 60;
export const ROPES = 4;
export const ACTS = 5;
export const POST = 25;          // metres between the posts a fallen walker climbs back up at
export const SPEED = 4.2;        // metres a second, walking upright
export const FALL_T = 2.2;       // seconds from falling to being back on the rope
export const GRACE = 1.2;        // seconds nothing pushes a walker who has just climbed back
export const BIRD_T = 3;         // seconds a bird sits on the pole
export const WARN = 1.2;         // seconds of warning before a gust
export const LEAD = 3.5;         // countdown before an act
export const WAIT = 20;          // seconds the others get once the first walker is across
export const CAP = 200;          // an act never runs longer than this
export const POINTS = [5, 3, 2, 1];
export const PUSH = 6;           // how hard a walker's own weight shift turns them
const TIP = 2.1, TIP_HARD = .5;  // how fast a lean grows by itself: first act, and what the last act adds
const SLOW = .6;                 // share of walking speed lost at the very edge of falling

export const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
export function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
export const mix = (a, b) => (Math.imul(a ^ 0x9E3779B9, 0x85EBCA6B) ^ Math.imul(b + 0x7F4A7C15, 0xC2B2AE35)) >>> 0;

// Where an act is set decides what the rope throws at you. The last entry is always the finale.
export const VENUES = [
  { id: 'bigtop', name: 'The Big Top', wind: 0, birds: .5, slack: 1.6 },
  { id: 'canyon', name: 'Red Canyon', wind: 1.5, birds: .4, slack: .3 },
  { id: 'roofs', name: 'Rooftops', wind: .6, birds: 1.7, slack: .3 },
  { id: 'harbour', name: 'The Harbour', wind: .9, birds: .8, slack: 1 },
  { id: 'falls', name: 'The Falls', wind: .7, birds: .3, slack: 1.3 },
  { id: 'storm', name: 'The Storm', wind: 1.4, birds: .9, slack: 1 },
];
// Four of the five ordinary venues in a shuffled order, then the storm.
export function showPlan(seed) {
  const r = rng(mix(seed, 11)), v = [0, 1, 2, 3, 4];
  for (let i = v.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [v[i], v[j]] = [v[j], v[i]]; }
  return [...v.slice(0, ACTS - 1), VENUES.length - 1];
}

// `ease`: a walker shared by several thumbs tips a little more slowly.
export function makeCourse(seed, n, ease = false) {
  const venue = VENUES[showPlan(seed)[n]], r = rng(mix(seed, 101 + n)), hard = n / (ACTS - 1);
  const C = { n, venue, L: 120 + n * 30, A: (TIP + TIP_HARD * hard) * (ease ? .85 : 1), wob: .9 + .5 * hard, gusts: [], birds: [], slack: [], finale: n === ACTS - 1 };
  if (venue.wind > 0) {
    for (let t = 4 + r() * 3; t < CAP;) {
      const dur = 1.3 + r() * 1.2;
      C.gusts.push({ t0: t, dur, dir: r() < .5 ? -1 : 1, str: (1.3 + 1.2 * hard) * (.8 + .4 * r()) });
      t += dur + (3.5 + r() * 5) / venue.wind * (1 - .25 * hard);
    }
  }
  const dense = (venue.birds + venue.slack) * (.7 + .6 * hard) / 1.8;
  for (let d = 14 + r() * 6; d < C.L - 10;) {
    if (r() * (venue.birds + venue.slack) < venue.birds) {
      C.birds.push({ d, s: r() < .5 ? -1 : 1, w: 1.2 + hard });
      d += (8 + r() * 9) / dense;
    } else {
      const len = Math.min(8 + r() * 6, C.L - 8 - d);
      C.slack.push({ d0: d, d1: d + len, amp: 1.3 + 1.1 * hard, f: 1.8 + r() * 1.2 });
      d += len + (8 + r() * 9) / dense;
    }
  }
  return C;
}

// The wind right now, from -1 (hard to the left) through 0 to 1, times the gust's strength.
export function windAt(C, t) {
  for (const g of C.gusts) { if (t < g.t0) break; if (t < g.t0 + g.dur) return g.dir * g.str * Math.sin(Math.PI * (t - g.t0) / g.dur); }
  return 0;
}
// The gust that is blowing or about to (within WARN seconds), for the warning on screen.
export function gustNear(C, t) {
  for (const g of C.gusts) { if (t < g.t0 - WARN) break; if (t < g.t0 + g.dur) return g; }
  return null;
}
export function slackAt(C, d) {
  for (const z of C.slack) { if (d < z.d0) break; if (d < z.d1) return z; }
  return null;
}

// Props a walker picks up between acts.
export const PERKS = {
  pole: { name: 'Long pole', desc: 'You tip over more slowly.', max: 3 },
  feet: { name: 'Light feet', desc: 'You walk 7% faster.', max: 3 },
  brolly: { name: 'Umbrella', desc: 'Gusts push you a third less.', max: 2 },
  hat: { name: 'Scarecrow hat', desc: 'Birds leave your pole twice as soon.', max: 2 },
  legs: { name: 'Sea legs', desc: 'A swaying rope throws you a third less.', max: 2 },
  line: { name: 'Safety line', desc: 'Once an act, a fall puts you back where you fell, not at the last post.', max: 2 },
  ladder: { name: 'Fast ladder', desc: 'You are back on the rope sooner after a fall.', max: 2 },
};
// What one walker is offered after act n: `count` different props they can still use.
export function offers(seed, n, id, perks, count = 3) {
  const r = rng(mix(mix(seed, 501 + n), id)), keys = Object.keys(PERKS).filter(k => (perks[k] || 0) < PERKS[k].max);
  for (let i = keys.length - 1; i > 0; i--) { const j = (r() * (i + 1)) | 0; [keys[i], keys[j]] = [keys[j], keys[i]]; }
  return keys.slice(0, count);
}
export function addPerk(w, k) {
  if (!PERKS[k] || (w.perks[k] || 0) >= PERKS[k].max) return false;
  w.perks[k] = (w.perks[k] || 0) + 1;
  return true;
}

// A walker. `th` is the lean: 0 upright, -1 or 1 is a fall. `om` is how fast the lean is changing.
export function makeWalker(id, seed) {
  return { id, perks: {}, r: rng(mix(seed, 9001 + id)), ev: [], ...fresh() };
}
const fresh = () => ({ d: 0, v: 0, th: 0, om: 0, st: 'walk', ft: 0, fs: 0, back: 0, grace: 0, bird: null, nb: 0, nz: 0, fin: 0, falls: 0, line: 0 });
export function resetWalker(w) { Object.assign(w, fresh()); w.line = w.perks.line || 0; w.ev.length = 0; }

const perk = (w, k) => w.perks[k] || 0;
// What is pushing this walker over right now, apart from their own lean and the wobble of walking.
export function push(w, C, t) {
  if (w.grace > 0) return 0;
  let q = windAt(C, t) * (1 - .33 * perk(w, 'brolly'));
  if (w.bird) q += w.bird.s * w.bird.w;
  const z = slackAt(C, w.d);
  if (z) q += z.amp * Math.sin(z.f * t) * (1 - .33 * perk(w, 'legs'));
  return q;
}

// One sixtieth of a second for one walker. inp.go: walking (a thumb is down). inp.u: weight shift, -1 to 1.
export function step(w, inp, C, t) {
  if (w.st === 'done') return;
  if (w.st === 'fall') {
    w.ft -= DT;
    if (w.ft <= 0) {
      Object.assign(w, { st: 'walk', d: w.back, th: 0, om: 0, v: 0, nz: 0, grace: GRACE, bird: null });
      w.nb = C.birds.findIndex(b => b.d > w.d); if (w.nb < 0) w.nb = C.birds.length;
      w.ev.push({ k: 'up' });
    }
    return;
  }
  if (t < 0) return;
  const go = !!(inp && inp.go), u = go ? clamp(+inp.u || 0, -1, 1) : 0;
  w.nz += -3 * w.nz * DT + (w.r() - .5) * 4.5 * Math.sqrt(DT);
  let q = push(w, C, t);
  if (w.grace > 0) w.grace -= DT; else q += w.nz * C.wob * (w.v / SPEED);
  if (w.bird && (w.bird.t -= DT) <= 0) { w.bird = null; w.ev.push({ k: 'flew' }); }
  // Walking, a lean feeds itself. Standing still with knees bent, the walker rights themself and little moves them.
  const acc = go ? C.A * (1 - .13 * perk(w, 'pole')) * w.th + PUSH * u + q - w.om : -5 * w.th + .4 * q - 4 * w.om;
  w.om += acc * DT; w.th += w.om * DT;
  const want = go ? SPEED * (1 + .07 * perk(w, 'feet')) * (1 - SLOW * Math.abs(w.th)) : 0;
  w.v += clamp(want - w.v, -14 * DT, 7 * DT);
  w.d += w.v * DT;
  while (w.nb < C.birds.length && C.birds[w.nb].d <= w.d) {
    const b = C.birds[w.nb++];
    if (w.grace <= 0) { w.bird = { s: b.s, w: b.w, t: BIRD_T / (1 + perk(w, 'hat')) }; w.ev.push({ k: 'bird' }); }
  }
  if (Math.abs(w.th) >= 1) {
    w.falls++; w.fs = Math.sign(w.th); w.st = 'fall'; w.ft = FALL_T * (1 - .3 * perk(w, 'ladder')); w.v = 0;
    if (w.line > 0) { w.line--; w.back = w.d; w.ev.push({ k: 'fall', line: true }); }
    else { w.back = Math.floor(w.d / POST) * POST; w.ev.push({ k: 'fall' }); }
  } else if (w.d >= C.L) { w.d = C.L; w.st = 'done'; w.fin = t; w.v = 0; w.th = 0; w.om = 0; w.bird = null; w.ev.push({ k: 'done' }); }
}

// Several players on one walker. They walk while at least half of them hold a thumb down, and their weight
// shift is the average of those who are holding. inputs: one { go, u } a player; a missing one is a lifted thumb.
export function together(inputs) {
  const on = inputs.filter(i => i && i.go);
  if (!on.length || on.length * 2 < inputs.length) return { go: false, u: 0 };
  return { go: true, u: on.reduce((s, i) => s + clamp(+i.u || 0, -1, 1), 0) / on.length };
}
// The prop a shared walker keeps: the one most players chose; between equals, the first on offer.
export function chosen(offer, votes) {
  let best = null, most = 0;
  for (const k of offer) { const n = votes.filter(v => v === k).length; if (n > most) { best = k; most = n; } }
  return best;
}

// Finishers by time, then everyone else by how far they got. Returns indexes into `ws`.
export function order(ws) {
  return ws.map((_, i) => i).sort((a, b) => {
    const x = ws[a], y = ws[b], dx = x.st === 'done', dy = y.st === 'done';
    return dx !== dy ? (dx ? -1 : 1) : dx ? x.fin - y.fin || a - b : y.d - x.d || a - b;
  });
}
// The act is over when everyone is across, WAIT seconds after the first, or at the cap.
export function actOver(ws, t) {
  let first = Infinity, all = true;
  for (const w of ws) { if (w.st === 'done') first = Math.min(first, w.fin); else all = false; }
  return all || t >= first + WAIT || t >= CAP;
}

// What another phone says about its own walker. Anything that is not a sensible report is thrown away.
export function report(m, C) {
  if (!m || typeof m !== 'object' || m.n !== C.n) return null;
  const d = +m.d, th = +m.th, fin = +m.fin, st = m.st === 1 ? 'fall' : m.st === 2 ? 'done' : 'walk';
  if (!isFinite(d) || !isFinite(th) || d < 0 || d > C.L + .01) return null;
  if (st === 'done' && !(isFinite(fin) && fin >= C.L / (SPEED * 1.3) && fin <= CAP + 1 && d >= C.L - .01)) return null;
  return { d, th: clamp(th, -1.2, 1.2), st, fin: st === 'done' ? fin : 0, bird: m.b === 1 || m.b === -1 ? m.b : 0, go: !!m.go };
}
