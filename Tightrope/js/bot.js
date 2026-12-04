// The computer's walkers: they fill the ropes nobody took, walk behind the menu, and cross every rope in the tests.
// `skill` runs from 0 (falls a lot) to 1 (rarely falls). A walker sees their own lean a moment late, knows
// roughly what is pushing them, and bends their knees when things get out of hand.
import { DT, PUSH, push, rng, clamp } from './sim.js';

const LAPSE = .4;   // lapses of attention a second, for a walker of no skill at all

export function makeBot(skill, seed) { return { skill, r: rng(seed), seen: [], drift: 0, rest: 0, nap: 0, u: 0 }; }

export function botInput(b, w, C, t) {
  if (w.st !== 'walk' || t < 0) { b.seen.length = 0; b.rest = 0; return { go: false, u: 0 }; }
  b.seen.push(w.th, w.om);
  const lag = Math.round((.3 - .2 * b.skill) / DT) * 2;
  while (b.seen.length > lag + 2) b.seen.splice(0, 2);
  const th = b.seen[0], om = b.seen[1];
  // A steadier hand wanders less.
  b.drift += -2 * b.drift * DT + (b.r() - .5) * (1 - b.skill) * 5 * Math.sqrt(DT);
  if (b.rest > 0) { b.rest -= DT; if (Math.abs(w.th) < .15 && Math.abs(w.om) < .3) b.rest = Math.min(b.rest, .1); return { go: false, u: 0 }; }
  if (Math.abs(w.th) > .62 + .25 * b.skill) { b.rest = .5 + b.r() * .5; return { go: false, u: 0 }; }
  // Now and then attention slips and the hands stay where they were.
  if (b.nap > 0) { b.nap -= DT; return { go: true, u: b.u }; }
  if (b.r() < (1 - b.skill) * LAPSE * DT) b.nap = .3 + b.r() * .5;
  b.u = clamp(-(1.3 * th + .45 * om) - push(w, C, t) / PUSH * (.3 + .6 * b.skill) + b.drift, -1, 1);
  return { go: true, u: b.u };
}
