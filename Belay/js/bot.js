// A simple climber for the picture behind the menu and for the tests: the lowest climber jumps for the
// highest hold it can reach while the others hold on, and anyone in the air grabs whatever comes by.
import { G, ROW, T_MOVE, act, setReach, pick, ready, holdX, jumpOf } from './sim.js';

export function makeBot() { return { wait: [], air: [] }; }

export function botStep(s, mem, dt, picks = true) {
  if (s.over) return;
  if (s.camp) { if (picks) for (const p of s.players) { pick(s, p, 0); ready(s, p); } return; }
  const cs = s.climbers, n = cs.length;
  const allOn = cs.every(c => c.hold >= 0);
  for (let i = 0; i < n; i++) {
    const c = cs[i];
    mem.wait[i] = (mem.wait[i] || 0) - dt;
    if (c.hold >= 0) { mem.air[i] = 0; continue; }
    // Reach only when a hold is about to come into range, which is what makes a catch clean.
    if (!c.reach && nearest(s, c, i, s.reachR + Math.hypot(c.vx, c.vy) * .08)) setReach(s, i, true);
    mem.air[i] = (mem.air[i] || 0) + dt;
    if (mem.air[i] > .9 && c.kickCd <= 0 && c.st >= 15) {
      const h = nearest(s, c, i, 260);
      if (h) { const d = Math.hypot(h.x - c.x, h.y - c.y) || 1; act(s, i, (h.x - c.x) / d, (h.y - c.y) / d + .35); }
    }
  }
  if (!allOn) return;
  // The lowest climber who has somewhere to go moves; the rope can leave the very lowest with no move at all.
  const order = cs.map((c, i) => i).sort((a, b) => cs[a].y - cs[b].y || a - b);
  for (const i of order) {
    if (mem.wait[i] > 0) return;
    const c = cs[i], j = aim(s, c, i);
    if (!j) continue;
    const v = jumpOf(s, c); act(s, i, j.vx / v, j.vy / v);
    mem.wait[i] = .3;
    return;
  }
}

const roped = (s, i, h) => [i - 1, i + 1].every(j => { const o = s.climbers[j]; return !o || o.hold < 0 || Math.hypot(o.x - h.x, o.y - h.y) <= s.L - (h.t === T_MOVE ? 70 : 8); });

function nearest(s, c, i, far) {
  let best = null, bd = far;
  for (let r = Math.floor((c.y - far) / ROW); r <= Math.ceil((c.y + far) / ROW); r++) {
    for (const h of s.world.row(r)) {
      const d = Math.hypot(holdX(h, s.t) - c.x, h.y - c.y);
      if (d < bd && !s.broken.has(h.id) && h.y > s.stormY + 20 && roped(s, i, h)) { best = h; bd = d; }
    }
  }
  return best;
}

// The jump that tops out just above the highest hold within reach. With nothing above in reach, a hop
// sideways or down towards the next row's sure hold, which the wall promises can be reached from this row's.
function aim(s, c, i) {
  let best = null;
  const r0 = Math.round(c.y / ROW);
  for (let r = r0 + 3; r >= r0 && !best; r--) {
    for (const h of s.world.row(r)) {
      const dx = holdX(h, s.t) - c.x, dy = h.y - c.y;
      if (h.id === c.hold || dy < 20 || h.t === T_MOVE || s.broken.has(h.id) || !roped(s, i, h)) continue;
      const vy = Math.sqrt(2 * G * (dy + 12)), vx = dx / (vy / G);
      if (Math.hypot(vx, vy) > jumpOf(s, c) * .98) continue;
      const score = h.y - Math.abs(dx) * .2 - (h.t === 1 ? 60 : 0);
      if (!best || score > best.score) best = { vx, vy, score };
    }
  }
  if (best) return best;
  const goal = s.world.row(r0 + 1)[0], far = h => Math.hypot(h.x - goal.x, h.y - goal.y);
  let bd = far(c) - 20;
  for (let r = r0 - 1; r <= r0; r++) {
    for (const h of s.world.row(r)) {
      const dx = holdX(h, s.t) - c.x, dy = h.y - c.y;
      if (h.id === c.hold || h.t === T_MOVE || s.broken.has(h.id) || h.y < s.stormY + 60 || !roped(s, i, h) || far(h) >= bd) continue;
      const vy = Math.sqrt(2 * G * Math.max(dy + 12, 30)), vx = dx / ((vy + Math.sqrt(Math.max(0, vy * vy - 2 * G * dy))) / G);
      if (Math.hypot(vx, vy) > jumpOf(s, c) * .98) continue;
      best = { vx, vy }; bd = far(h);
    }
  }
  return best;
}
