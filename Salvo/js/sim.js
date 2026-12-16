// Salvo: the rules of the tank duel, with nothing about the screen in them. The ground, the tanks, their
// guns and abilities, what a shell does from the muzzle until everything has stopped exploding, whose turn
// is next, and the computer's gunner. x runs right and y runs down, so "up" is a smaller y.

export const W = 1600, H = 800, COL = 4, NC = W / COL + 1, GRAV = 520, MUZZLE = 900;
export const clamp = (x, a, b) => Math.max(a, Math.min(b, x));
// Random numbers kept in the game's own state, so a game can be handed from phone to phone.
export function rand(S) { S.seed = (S.seed + 0x6D2B79F5) | 0; let t = Math.imul(S.seed ^ (S.seed >>> 15), 1 | S.seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }
const hash = s => { let h = 2166136261; for (const c of String(s)) h = Math.imul(h ^ c.charCodeAt(0), 16777619); return h | 0; };

// ---- tanks, guns, maps ----
// A tank's ability is either done at once ('now') or loaded into the next shell ('next'). `cd` is how many
// of its own turns pass before it can be used again. `fuel` is how far it can drive in a turn.
export const TANKS = [
  { id: 'bulldog', fuel: 100, name: 'Bulldog', hp: 130, abil: 'Brace', kind: 'now', cd: 4, what: 'Heavy armour. Brace: take half damage until your next turn.', look: { w: 44, h: 16, dome: 11, barrel: 24, thick: 7 } },
  { id: 'hornet', fuel: 220, name: 'Hornet', hp: 85, abil: 'Dash', kind: 'now', cd: 3, what: 'Light and quick. Dash: a quick 15 m left or right, whatever the slope.', look: { w: 32, h: 11, dome: 8, barrel: 24, thick: 4 } },
  { id: 'bertha', fuel: 120, name: 'Bertha', hp: 105, abil: 'Cluster', kind: 'next', cd: 3, what: 'A mortar carrier. Cluster: the next shell splits into three at the top of its arc.', look: { w: 40, h: 14, dome: 9, barrel: 18, thick: 9 } },
  { id: 'longbow', fuel: 150, name: 'Longbow', hp: 95, abil: 'Sight', kind: 'now', cd: 3, what: 'A marksman. Sight: see the whole path of this shot before you let go.', look: { w: 38, h: 12, dome: 8, barrel: 36, thick: 3.5 } },
  { id: 'patch', fuel: 150, name: 'Patch', hp: 100, abil: 'Repair', kind: 'now', cd: 4, what: 'A field workshop. Repair: mend 25 armour, and still fire.', look: { w: 38, h: 17, dome: 10, barrel: 22, thick: 5 } },
  { id: 'ember', fuel: 150, name: 'Ember', hp: 100, abil: 'Napalm', kind: 'next', cd: 3, what: 'A flame tank. Napalm: the next shell leaves the ground burning where it lands.', look: { w: 40, h: 13, dome: 10, barrel: 26, thick: 6 } },
];
// What comes out of the barrel.
export const GUNS = [
  { id: 'cannon', name: 'Cannon', dmg: 36, r: 46, what: 'A plain, honest shell.' },
  { id: 'howitzer', name: 'Howitzer', dmg: 50, r: 62, speed: .86, what: 'A heavy shell: a bigger bang that does not carry as far.' },
  { id: 'twin', name: 'Twin gun', dmg: 21, r: 34, count: 2, what: 'Two smaller shells, one just behind the other.' },
  { id: 'bouncer', name: 'Bouncer', dmg: 33, r: 44, bounce: 1, what: 'Skips off the ground once before it goes off.' },
  { id: 'driller', name: 'Driller', dmg: 24, r: 74, dig: 26, what: 'Burrows in first: a huge crater, a lighter blow.' },
  { id: 'rail', name: 'Railgun', dmg: 30, r: 26, speed: 1.3, flat: .3, what: 'Fast and nearly flat. Wind and gravity hardly touch it, but hills do.' },
  { id: 'scatter', name: 'Scatter', dmg: 16, r: 32, fan: 3, spread: .1, what: 'Three shells in a fan: one near, one far, one between.' },
  { id: 'grape', name: 'Grapeshot', dmg: 10, r: 22, fan: 6, spread: .045, speed: .95, what: 'Six pellets in a tight spray. Fearsome up close.' },
  { id: 'flak', name: 'Flak', dmg: 30, r: 42, split: 5, what: 'Bursts into five at the top of its arc and rains down.' },
  { id: 'block', name: 'Blockbuster', dmg: 62, r: 84, speed: .7, what: 'Slow, short and enormous. Do not drop it near yourself.' },
  { id: 'needle', name: 'Needle', dmg: 44, r: 14, speed: 1.1, what: 'A terrible blow on a direct hit, and next to nothing for a near miss.' },
  { id: 'fire', name: 'Firebomb', dmg: 14, r: 38, fire: true, tint: '#ff7a1a', what: 'A small bang that leaves the ground burning.' },
  { id: 'mud', name: 'Mudslinger', dmg: 12, r: 52, mound: 70, tint: '#8a5a2b', what: 'Throws up a hill where it lands instead of a hole.' },
  { id: 'roller', name: 'Roller', dmg: 32, r: 44, roll: 3.5, what: 'Lands, then rolls downhill until it meets a tank or runs out of slope.' },
  { id: 'jack', name: 'Jackhammer', dmg: 17, r: 34, thump: 2, what: 'Goes off three times, hopping on between.' },
  { id: 'pop', name: 'Popcorn', dmg: 18, r: 34, burst: 4, tint: '#ffd23f', what: 'Bursts where it lands and throws four bomblets out around it.' },
  { id: 'strike', name: 'Air strike', dmg: 8, r: 22, strike: 4, tint: '#ff4fd0', what: 'A flare: four bombs fall from the sky where it lands.' },
  { id: 'seeker', name: 'Seeker', dmg: 26, r: 38, seek: 420, tint: '#ff5a4f', what: 'Steers towards the nearest enemy on the way down.' },
  { id: 'piercer', name: 'Piercer', dmg: 30, r: 34, speed: 1.1, pierce: 150, what: 'Bores through a good 15 m of hill before it goes off.' },
  { id: 'thumper', name: 'Thumper', dmg: 14, r: 70, push: 120, what: 'A light blow that shoves tanks away: off a ledge, or into the lava.' },
  { id: 'leech', name: 'Leech', dmg: 26, r: 40, leech: .6, tint: '#b06cff', what: 'Mends your own armour by over half the damage it does.' },
  { id: 'emp', name: 'Jammer', dmg: 12, r: 62, jam: true, tint: '#4fd8ff', what: 'Tanks caught in it cannot drive or use their trick next turn.' },
  { id: 'acid', name: 'Corroder', dmg: 10, r: 44, rot: 3, tint: '#7be07b', what: 'A light blow, then armour eats away for three turns.' },
  { id: 'jump', name: 'Jump jet', dmg: 16, r: 30, warp: true, what: 'A light blow, and your tank arrives where it lands.' },
];
// A map is a ground line and the things on it. `ground(x, r)` gives the height of the ground at x; r is a
// random number generator for that map. Blocks are steel: nothing dents them. `ice` is a stretch shells skip off.
const wave = (r, n) => { const ph = Array.from({ length: n }, () => r() * 7); return (x, k, a) => ph.reduce((s, p, i) => s + Math.sin(x * k * (i + 1) + p) * a / (i + 1), 0); };
export const MAPS = [
  { id: 'hills', name: 'Green Hills', what: 'Rolling country and a light breeze.', wind: 60, sky: ['#6db7ee', '#d9eefb'], soil: ['#4d9a4a', '#6b4a2f'],
    make: r => { const w = wave(r, 3); return x => 560 + w(x, .006, 46); } },
  { id: 'canyon', name: 'The Pillar', what: 'A tower of rock stands between you. Go over it, or go through it.', wind: 50, sky: ['#f1b473', '#fbe6c4'], soil: ['#c0703d', '#7d3f22'],
    make: r => { const w = wave(r, 2); return x => 610 + w(x, .008, 18) - 260 * Math.exp(-(((x - 800) / 95) ** 4)); } },
  { id: 'scrap', name: 'Scrapyard', what: 'Steel walls that nothing dents, and fuel drums that go up when hit.', wind: 70, sky: ['#8d98a8', '#d5d9df'], soil: ['#7a756b', '#4a4640'],
    blocks: [[610, 430, 26, 170], [964, 430, 26, 170], [760, 330, 80, 20]], barrels: [330, 470, 700, 790, 900, 1130, 1270],
    make: r => { const w = wave(r, 2); return x => 590 + w(x, .01, 12) + (x > 680 && x < 920 ? -30 : 0); } },
  { id: 'lake', name: 'Frozen Lake', what: 'Shells skip off the ice, and the wind is fierce.', wind: 130, sky: ['#9fc4e6', '#eef5fb'], soil: ['#e8eef4', '#8d9aa8'], ice: [430, 1170],
    make: r => { const w = wave(r, 2); return x => { const e = clamp((Math.abs(x - 800) - 370) / 160, 0, 1); return 625 - e * e * (3 - 2 * e) * 95 + w(x, .012, 9) * e; }; } },
  { id: 'moon', name: 'The Moon', what: 'Low gravity, no wind at all, and rocks hanging in the sky.', wind: 0, grav: .45, sky: ['#0b0d1c', '#232845'], soil: ['#9a9aa6', '#55556a'],
    blocks: [[500, 330, 120, 26], [980, 300, 120, 26], [740, 430, 120, 24]],
    make: r => { const w = wave(r, 3), pits = Array.from({ length: 5 }, () => [250 + r() * 1100, 40 + r() * 40]); return x => 590 + w(x, .005, 26) + pits.reduce((s, [c, d]) => s + 26 * Math.exp(-(((x - c) / d) ** 2)), 0); } },
  { id: 'volcano', name: 'The Volcano', what: 'Pools of lava to stay out of, and rocks falling from the sky.', wind: 70, sky: ['#3a1620', '#c4502c'], soil: ['#3b3038', '#1f191e'], lava: 668, meteors: .45,
    make: r => { const w = wave(r, 2); return x => 615 + w(x, .009, 14) - 250 * Math.exp(-(((x - 800) / 170) ** 2)) + 75 * (Math.exp(-(((x - 410) / 70) ** 2)) + Math.exp(-(((x - 1190) / 70) ** 2))); } },
];

// ---- a game ----
// picks: [{ name, tank, gun }], one for each player. The same seed and picks make the same game.
export function newGame(mapNo, picks, seed) {
  const map = MAPS[mapNo], S = { map: mapNo, seed: hash(seed + ':' + mapNo), ground: [], tanks: [], barrels: [], fires: [], turn: 0, wind: 0, over: null };
  let s = hash('ground:' + seed + ':' + mapNo);
  const r = () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const f = map.make(r);
  for (let c = 0; c < NC; c++) S.ground.push(clamp(f(c * COL), 120, H - 40));
  const n = picks.length;
  picks.forEach((p, i) => {
    const x = Math.round(n === 1 ? W / 2 : 150 + i * (W - 300) / (n - 1)), c0 = Math.round(x / COL), level = S.ground[c0];
    for (let c = c0 - 7; c <= c0 + 7; c++) S.ground[c] = level; // a level stand for each tank
    S.tanks.push({ name: p.name, tank: p.tank, gun: p.gun, x, hp: TANKS[p.tank].hp, max: TANKS[p.tank].hp, cd: 0, brace: false, sight: false, armed: null, alive: true, fuel: TANKS[p.tank].fuel, jam: false, rot: 0 });
  });
  S.barrels = (map.barrels || []).map(x => ({ x, alive: true }));
  S.wind = Math.round((rand(S) * 2 - 1) * map.wind);
  return S;
}
export function groundAt(S, x) {
  const u = clamp(x / COL, 0, NC - 1), c = Math.min(NC - 2, Math.floor(u)), t = u - c;
  return S.ground[c] * (1 - t) + S.ground[c + 1] * t;
}
// The middle of a tank's hull, where shells have to land to count as a direct hit.
export const tankAt = (S, t) => [t.x, groundAt(S, t.x) - 13];
const blocks = S => MAPS[S.map].blocks || [];
const inBlock = (S, x, y) => blocks(S).some(([bx, by, bw, bh]) => x >= bx && x <= bx + bw && y >= by && y <= by + bh);
// Blow a round hole in the ground.
function crater(S, x, y, r) {
  for (let c = Math.max(0, Math.ceil((x - r) / COL)); c <= Math.min(NC - 1, Math.floor((x + r) / COL)); c++) {
    const d = Math.sqrt(r * r - (c * COL - x) ** 2), gone = Math.min(2 * d, y + d - S.ground[c]);
    if (gone > 0) S.ground[c] = Math.min(H - 40, S.ground[c] + gone);
  }
}
// Heap earth up instead.
function mound(S, x, r, h) {
  for (let c = Math.max(0, Math.ceil((x - r) / COL)); c <= Math.min(NC - 1, Math.floor((x + r) / COL)); c++) S.ground[c] = Math.max(120, S.ground[c] - h * (Math.cos(Math.PI * (c * COL - x) / r) + 1) / 2);
}
// Move a tank up to `dist` along the ground. The edge of the map, steel and other tanks stop it, and so does
// a bank steeper than `climb` (if given). Returns how far it went.
function shove(S, t, dir, dist, climb) {
  let x = t.x, gone = 0;
  while (gone < dist - 1e-9) {
    const step = Math.min(2, dist - gone), nx = x + dir * step;
    if (nx < 40 || nx > W - 40 || inBlock(S, nx + dir * 20, groundAt(S, nx) - 10) || S.tanks.some(o => o !== t && o.alive && Math.abs(o.x - nx) < 44 && Math.abs(o.x - nx) < Math.abs(o.x - x))) break;
    if (climb && groundAt(S, nx) - groundAt(S, nx + dir * 8) > climb) break;
    x = nx; gone += step;
  }
  t.x = x;
  return gone;
}
// Drive tank i left (-1) or right (1) on its fuel for this turn. Returns how far it went.
export function drive(S, i, dir, dist) {
  const t = S.tanks[i], gone = shove(S, t, dir, Math.min(dist, t.fuel), 14);
  t.fuel = Math.max(0, t.fuel - gone);
  return gone;
}
function hurt(S, i, dmg, ev) {
  const t = S.tanks[i];
  if (!t.alive) return 0;
  const d = Math.max(1, Math.round(t.brace ? dmg / 2 : dmg));
  t.hp = Math.max(0, t.hp - d);
  if (!t.hp) t.alive = false;
  ev.push({ e: 'hurt', i, d, dead: !t.alive });
  return d;
}

// ---- a shot ----
// Aim is an angle (0 points right, negative is upwards) and a power from 0 to 1.
export function muzzle(S, i, angle) { const t = S.tanks[i], [x, y] = tankAt(S, t), b = TANKS[t.tank].look.barrel; return [x + Math.cos(angle) * b, y - 9 + Math.sin(angle) * b]; }
// Shell k of n fired at once in a fan. `g` is its gun, for what it does when it lands.
function shell(S, i, angle, power, delay, k = 0, n = 1) {
  const t = S.tanks[i], gun = GUNS[t.gun], a = angle + (k - (n - 1) / 2) * (gun.spread || 0), [x, y] = muzzle(S, i, a);
  const v = power * MUZZLE * (gun.speed || 1) * (delay ? .95 : 1) * (n > 3 ? 1 - .04 * (k % 3) : 1);
  return { x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, dmg: gun.dmg, r: gun.r, bounce: gun.bounce || 0, dig: gun.dig || 0, flat: gun.flat || 1, by: i, delay, age: 0, g: gun,
    split: (t.armed === 'Cluster' ? 3 : 0) + (gun.split || 0), fire: t.armed === 'Napalm' || !!gun.fire, pierce: gun.pierce || 0, thump: gun.thump || 0, skipped: false };
}
export function startShot(S, i, angle, power) {
  const gun = GUNS[S.tanks[i].gun], shot = { by: i, ps: [], later: [], t: 0, done: false };
  for (let k = 0; k < (gun.count || 1); k++) for (let j = 0; j < (gun.fan || 1); j++) shot.ps.push(shell(S, i, angle, power, k * .22, j, gun.fan || 1));
  S.tanks[i].armed = null;
  return shot;
}
// A rock out of the sky, on maps that have them: nobody's shot.
export function startMeteor(S) {
  const x = 120 + rand(S) * (W - 240), vx = (rand(S) - .5) * 260;
  return { by: -1, ps: [{ x: x - vx * 1.2, y: -60, vx, vy: 420, dmg: 30, r: 54, bounce: 0, dig: 0, flat: 0, by: -1, delay: 0, age: 0, rock: true }], later: [], t: 0, done: false };
}
function boom(S, shot, p, x, y, ev) {
  const g = p.g || {}, reach = p.r + 16, caught = [];
  let dealt = 0;
  ev.push({ e: 'boom', x, y, r: p.r });
  S.tanks.forEach((t, i) => { // before the ground goes from under them
    if (!t.alive) return;
    const [tx, ty] = tankAt(S, t), d = Math.hypot(tx - x, ty - y);
    if (d >= reach) return;
    const took = hurt(S, i, p.dmg * (d < 21 ? 1.15 : Math.max(.2, 1 - d / reach)), ev);
    if (i !== p.by) dealt += took;
    if (!t.alive) return;
    caught.push([t, tx === x ? Math.sign(p.vx || 1) : Math.sign(tx - x), 1 - d / reach]);
    if (g.jam && !t.jam) { t.jam = true; ev.push({ e: 'note', i, text: 'Jammed' }); }
    if (g.rot) { t.rot = g.rot; ev.push({ e: 'note', i, text: 'Corroding' }); }
  });
  const me = S.tanks[p.by];
  if (g.leech && dealt && me && me.alive) { const d = Math.min(Math.round(dealt * g.leech), me.max - me.hp); me.hp += d; if (d) ev.push({ e: 'mend', i: p.by, d }); }
  if (!inBlock(S, x, y)) g.mound ? mound(S, x, p.r, g.mound) : crater(S, x, y, p.r);
  if (g.push) for (const [t, dir, k] of caught) shove(S, t, dir, g.push * (.35 + .65 * k));
  for (const b of S.barrels) if (b.alive && Math.hypot(b.x - x, groundAt(S, b.x) - 12 - y) < p.r + 14) { b.alive = false; shot.later.push({ wait: .16, x: b.x, r: 62, dmg: 30 }); }
  if (p.fire) { S.fires.push({ x, r: p.r + 10, turns: 2 * S.tanks.length }); ev.push({ e: 'fire', x }); }
  const bit = { by: p.by, bounce: 0, dig: 0, delay: 0, age: 1, skipped: true };
  for (let k = 0; k < (g.burst || 0); k++) shot.ps.push({ ...bit, x, y: Math.min(y, groundAt(S, x)) - 8, vx: (k - (g.burst - 1) / 2) * 110, vy: -330, dmg: p.dmg * .6, r: p.r * .8, flat: 1 });
  for (let k = 0; k < (g.strike || 0); k++) shot.ps.push({ ...bit, x: x + (k - (g.strike - 1) / 2) * 44, y: -80 - ((k * 2) % g.strike) * 70, vx: 0, vy: 560, dmg: 17, r: 36, flat: 0 });
  if (g.warp && me && me.alive) for (const off of [0, 46, -46, 92, -92]) { // beside whoever is already there
    const nx = clamp(x + off, 40, W - 40);
    if (S.tanks.some(o => o !== me && o.alive && Math.abs(o.x - nx) < 44) || inBlock(S, nx, groundAt(S, nx) - 10)) continue;
    me.x = nx; ev.push({ e: 'warp', i: p.by }); break;
  }
}
// What pushes a shell along for dt seconds: wind, gravity, and a seeker's steering on the way down.
function fly(S, p, dt) {
  p.vx += S.wind * p.flat * dt; p.vy += GRAV * (MAPS[S.map].grav || 1) * p.flat * dt;
  if (p.g && p.g.seek && p.vy > 0) {
    const foe = S.tanks.filter((t, i) => t.alive && i !== p.by).sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
    if (foe) p.vx += clamp((foe.x - p.x) / 60, -1, 1) * p.g.seek * dt;
  }
  p.x += p.vx * dt; p.y += p.vy * dt;
}
// Move a shot on by dt seconds. Returns what happened: boom, hurt, mend, fire, skip (a bounce), split, warp, note.
export function tickShot(S, shot, dt) {
  const ev = [], map = MAPS[S.map];
  shot.t += dt;
  for (const l of shot.later) l.wait -= dt;
  for (const l of shot.later.filter(l => l.wait <= 0)) { shot.later.splice(shot.later.indexOf(l), 1); boom(S, shot, l, l.x, groundAt(S, l.x) - 12, ev); } // a drum going up
  for (const p of shot.ps.slice()) {
    if (p.delay > 0) { p.delay -= dt; continue; }
    const drop = () => shot.ps.splice(shot.ps.indexOf(p), 1);
    p.age += dt;
    const g = p.g || {}, hits = () => S.tanks.some((t, i) => { if (!t.alive || (i === p.by && p.age < .35)) return false; const [tx, ty] = tankAt(S, t); return Math.hypot(tx - p.x, ty - p.y) < 19; });
    if (p.rolling > 0) { // along the ground, downhill, until something stops it
      const slope = groundAt(S, p.x + 4) - groundAt(S, p.x - 4);
      p.vx = clamp((p.vx + slope * 110 * dt) * (1 - .5 * dt), -500, 500); p.x += p.vx * dt; p.rolling -= dt;
      if (p.x < 0 || p.x > W) { drop(); continue; }
      p.y = groundAt(S, p.x) - 4;
      if (hits() || inBlock(S, p.x + Math.sign(p.vx) * 5, p.y - 2) || p.rolling <= 0 || (Math.abs(p.vx) < 14 && g.roll - p.rolling > .5)) { drop(); boom(S, shot, p, p.x, p.y + 4, ev); }
      continue;
    }
    fly(S, p, dt);
    if (p.split && p.vy >= 0) { // the top of the arc
      drop(); ev.push({ e: 'split', x: p.x, y: p.y });
      const n = p.split;
      for (let k = 0; k < n; k++) shot.ps.push({ ...p, split: 0, vx: p.vx + (k - (n - 1) / 2) * 210 / n, vy: p.vy - 20, dmg: p.dmg * 1.86 / n, r: p.r * .8 });
      continue;
    }
    if (p.x < -300 || p.x > W + 300 || p.y > H + 50 || p.age > 14) { drop(); continue; }
    if (hits() || inBlock(S, p.x, p.y)) { drop(); boom(S, shot, p, p.x, p.y, ev); continue; }
    if (p.x >= 0 && p.x <= W && p.y >= groundAt(S, p.x)) {
      const onIce = map.ice && p.x > map.ice[0] && p.x < map.ice[1] && !p.skipped && !p.rock;
      if (p.pierce > 0) { // boring through
        crater(S, p.x, p.y, 13); p.pierce -= Math.hypot(p.vx, p.vy) * dt;
        if (p.pierce <= 0) { drop(); boom(S, shot, p, p.x, p.y, ev); }
      } else if (p.bounce > 0 || onIce) {
        if (onIce && !p.bounce) p.skipped = true; else p.bounce--;
        p.y = groundAt(S, p.x) - 1; p.vy = -Math.abs(p.vy) * .55; p.vx *= .82; ev.push({ e: 'skip', x: p.x, y: p.y });
      } else if (p.thump > 0) { // goes off, and hops on
        p.thump--; boom(S, shot, p, p.x, groundAt(S, p.x), ev);
        p.y = groundAt(S, p.x) - 1; p.vy = -Math.max(240, Math.abs(p.vy) * .6); p.vx *= .8;
      } else if (g.roll && !p.rolled) { p.rolled = true; p.rolling = g.roll; p.vx *= .6; p.y = groundAt(S, p.x) - 4; ev.push({ e: 'skip', x: p.x, y: p.y }); }
      else { drop(); boom(S, shot, p, p.x, groundAt(S, p.x) + p.dig, ev); }
    }
  }
  shot.done = !shot.ps.length && !shot.later.length;
  return ev;
}
// The first second or so of where a shell would go (all of it with `far`), for the dotted line while aiming.
export function preview(S, i, angle, power, far) {
  const p = shell(S, i, angle, power, 0), pts = [];
  for (let k = 0; k < (far ? 900 : 34); k++) {
    fly(S, p, 1 / 60);
    if (p.x < -100 || p.x > W + 100 || p.y > H || (p.x >= 0 && p.x <= W && p.y >= groundAt(S, p.x)) || inBlock(S, p.x, p.y)) break;
    if (k % 3 === 2) pts.push([p.x, p.y]);
  }
  return pts;
}

// ---- abilities and turns ----
export const canUse = (S, i) => S.tanks[i].cd === 0;
// Use tank i's ability. `dir` is -1 or 1 for a dash. Returns what happened, for the screen.
export function useAbility(S, i, dir) {
  const t = S.tanks[i], kind = TANKS[t.tank];
  if (t.cd) return [];
  t.cd = kind.cd;
  if (kind.abil === 'Brace') t.brace = true;
  else if (kind.abil === 'Repair') { const d = Math.min(25, t.max - t.hp); t.hp += d; return [{ e: 'mend', i, d }]; }
  else if (kind.abil === 'Sight') t.sight = true;
  else if (kind.abil === 'Dash') {
    shove(S, t, dir, 150);
  } else t.armed = kind.abil;
  return [{ e: 'abil', i, name: kind.abil }];
}
// Pass the turn on. Fire, lava and corrosion hurt the tank whose turn begins; a tank they finish off is passed
// over. It gets its fuel back, unless it was jammed.
export function endTurn(S) {
  const ev = [], n = S.tanks.length, map = MAPS[S.map];
  for (let step = 0; step < n; step++) {
    const alive = S.tanks.filter(t => t.alive);
    if (alive.length < 2) { S.over = alive.length ? S.tanks.indexOf(alive[0]) : -1; return ev; }
    do S.turn = (S.turn + 1) % n; while (!S.tanks[S.turn].alive);
    const t = S.tanks[S.turn];
    t.brace = false; t.sight = false; t.cd = Math.max(0, t.cd - 1);
    t.fuel = t.jam ? 0 : TANKS[t.tank].fuel;
    if (t.jam) { t.cd = Math.max(t.cd, 1); t.jam = false; }
    if (t.rot) { t.rot--; hurt(S, S.turn, 7, ev); }
    for (const f of S.fires) f.turns--;
    S.fires = S.fires.filter(f => f.turns > 0);
    if (S.fires.some(f => Math.abs(f.x - t.x) < f.r)) hurt(S, S.turn, 10, ev);
    if (map.lava && groundAt(S, t.x) >= map.lava - 2) hurt(S, S.turn, 14, ev);
    if (t.alive) break;
  }
  const alive = S.tanks.filter(t => t.alive);
  if (alive.length < 2) { S.over = alive.length ? S.tanks.indexOf(alive[0]) : -1; return ev; }
  S.wind = Math.round((rand(S) * 2 - 1) * map.wind);
  return ev;
}
// Take a player out of the game (they left).
export function retire(S, i) { const t = S.tanks[i]; t.alive = false; t.hp = 0; const alive = S.tanks.filter(o => o.alive); if (alive.length < 2) S.over = alive.length ? S.tanks.indexOf(alive[0]) : -1; }

// ---- handing a game on ----
// Everything that changes during a game, small enough to send after every turn.
export const snapshot = S => ({ ground: S.ground.map(v => Math.round(v * 10) / 10), tanks: S.tanks.map(t => [t.x, t.hp, t.cd, t.brace, t.alive, t.armed, t.sight, t.fuel, t.jam, t.rot]), barrels: S.barrels.map(b => b.alive), fires: S.fires, turn: S.turn, wind: S.wind, seed: S.seed, over: S.over });
export function restore(S, n) {
  S.ground = n.ground.slice();
  n.tanks.forEach((v, i) => { const t = S.tanks[i]; if (t) [t.x, t.hp, t.cd, t.brace, t.alive, t.armed, t.sight, t.fuel = 0, t.jam = false, t.rot = 0] = v; });
  n.barrels.forEach((a, i) => { if (S.barrels[i]) S.barrels[i].alive = a; });
  S.fires = n.fires.map(f => ({ ...f })); S.turn = n.turn; S.wind = n.wind; S.seed = n.seed; S.over = n.over;
}
const copy = S => ({ ...S, ground: S.ground.slice(), tanks: S.tanks.map(t => ({ ...t })), barrels: S.barrels.map(b => ({ ...b })), fires: S.fires.map(f => ({ ...f })) });
// Fire a shot in a copy of the game and see what it would do: the damage to each tank, and where it first lands.
export function tryShot(S, i, angle, power) {
  const T = copy(S), shot = startShot(T, i, angle, power), dealt = S.tanks.map(() => 0);
  let first = null;
  while (!shot.done && shot.t < 12) for (const e of tickShot(T, shot, 1 / 50)) { if (e.e === 'hurt') dealt[e.i] += e.d; if (e.e === 'boom' && !first) first = [e.x, e.y]; }
  return { dealt, first };
}

// ---- the computer's gunner ----
// It tries a spread of shots in its head and takes the best, then its hand shakes by an amount that depends
// on `level` (0 easy, 1 normal, 2 hard). It drives out of fire or lava first. Returns { angle, power, ability,
// dir, move }: do the move (-1 or 1, as far as the fuel goes), then the ability, then fire.
export function plan(S, i, level, r = Math.random) {
  const me = S.tanks[i], kind = TANKS[me.tank];
  const foes = S.tanks.map((t, k) => k).filter(k => k !== i && S.tanks[k].alive);
  const foe = foes.sort((a, b) => Math.abs(S.tanks[a].x - me.x) - Math.abs(S.tanks[b].x - me.x))[0], side = S.tanks[foe].x > me.x ? 1 : -1;
  let ability = false, dir = -side;
  if (canUse(S, i) && r() < [.5, .8, 1][level]) ability = kind.abil === 'Repair' ? me.hp <= me.max - 20 : kind.abil === 'Dash' ? me.hp < me.max * .6 : true;
  const T = copy(S), hot = G => G.fires.some(f => Math.abs(f.x - G.tanks[i].x) < f.r) || (MAPS[S.map].lava && groundAt(G, G.tanks[i].x) >= MAPS[S.map].lava - 2);
  let move = 0;
  if (hot(S)) for (const d of [-side, side]) { const C = copy(S); drive(C, i, d, me.fuel); if (!hot(C)) { move = d; break; } }
  if (move) drive(T, i, move, me.fuel);
  if (ability) useAbility(T, i, dir);
  let best = null;
  for (let pw = .4; pw <= 1.001; pw += .05) for (let el = 12; el <= 84; el += 4) {
    const angle = side > 0 ? -el * Math.PI / 180 : Math.PI + el * Math.PI / 180, res = tryShot(T, i, angle, pw);
    const [fx, fy] = tankAt(S, S.tanks[foe]), miss = res.first ? Math.hypot(res.first[0] - fx, res.first[1] - fy) : 2000;
    const score = foes.reduce((s, k) => s + res.dealt[k], 0) * 10 - res.dealt[i] * 25 - miss * .05;
    if (!best || score > best.score) best = { score, angle, power: pw };
  }
  const shake = [.11, .05, .012][level], g = () => (r() + r() + r() - 1.5) / 1.5;
  return { angle: best.angle + g() * shake, power: clamp(best.power * (1 + g() * shake * 1.2), .15, 1), ability, dir, move };
}
