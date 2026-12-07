// The page: menus, the HUD, touch controls and the game loop. The game itself is in sim.js; this file only
// turns taps into commands (act) and what happened (s.ev) into pictures, sounds and words.
import { T, N, C, TREE, JOBS, CREW, BUILD_R, HQX, HQY, GX, GY, RES, BUILD, POI, CAR, CARUP, BAND, AMMO, MEND, PLAYER, ZOM, WEAPON, THROW, THROW_R, RADIO, DAY, REGION, KIT, NEST } from './data.js';
import { create, step, act, missing, used, tileFree, bldAt, repairCost, hurtBlds, sellValue, left, upkeep, feastCost, garageOf, rifles, fireMul, todName, bossOf, within, atBench, region, waveMul, slots, nests, EDGES, DT } from './sim.js';
import { snap, apply, ease, slim } from './sync.js';
import { hostRoom, joinRoom, makeCode } from './net.js';
import { makeChat, clean, tooSoon } from './chat.js';
import { S as SPR, bldIcon, initSprites } from './sprites.js';
import * as R from './render.js';
import { sfx, unlock, setSound } from './audio.js';

const $ = id => document.getElementById(id), cv = $('c'), ctx = cv.getContext('2d');
const store = { get: k => { try { return localStorage.getItem('holdout-' + k); } catch { return null; } }, set: (k, v) => { try { localStorage.setItem('holdout-' + k, v); } catch { } } };
let s = null, paused = true, speed = 2, acc = 0, last = 0, time = 0, flash = 0, nextFlash = 5;
let panel = '', build = '', sel = null, drive = false, follow = false, garage = false, hover = null, demo = null, aim = null, slow = 0;
// Playing together: net is '' alone, 'host' on the phone that runs the game, 'guest' on the others.
let names = [];
let net = '', room = null, conn = null, code = '', lobby = [], players = [], nextId = 1, me = 0, started = false, evOut = [], lastSnap = 0, sentLast = {}, sentFull = -1e9, inBy = 0;
let sound = store.get('sound') !== '0';
setSound(sound);

// ---- little helpers for the DOM ----
initSprites();
{ // resource icons as CSS classes, so words and buttons can show them
  const css = Object.keys(SPR.icon).map(k => `.ic.${k}{background-image:url(${SPR.icon[k].toDataURL()})}`).join('');
  document.head.appendChild(Object.assign(document.createElement('style'), { textContent: css }));
}
const ic = k => `<i class="ic ${k}"></i>`;
const costH = cost => Object.entries(cost).map(([k, v]) => ic(k) + v).join(' ');
// Write to the page only when the words have changed.
let cache = new WeakMap();
function set(el, html, prop = 'innerHTML') { if (cache.get(el) !== html) { cache.set(el, html); el[prop] = html; } }
let toastT = 0, bannerT = 0;
let heardTold = false;
function toast(msg, bad) { const t = $('toast'); t.textContent = msg; t.className = bad ? 'bad' : ''; t.hidden = false; toastT = 2.2; }
function banner(title, sub, bad, secs = 2.6) { const b = $('banner'); b.firstElementChild.textContent = title; b.lastElementChild.textContent = sub || ''; b.className = bad ? 'bad' : ''; b.hidden = true; void b.offsetWidth; b.hidden = false; bannerT = secs; }
// Everything a player does goes through here. A guest tries it on their own copy first, so a plain "no" is
// instant, and then asks the host, whose word is final.
function cmd(c, quiet) {
  const e = act(s, c, me);
  if (net === 'guest') { s.ev.length = 0; if (!e && conn) conn.send({ k: 'c', c }); }
  if (e && !quiet) { toast(e, true); sfx('err'); }
  return !e;
}

// ---- panels above the bottom bar. Each is built once when opened; `ups` keeps its numbers fresh. ----
const mine = () => null;                               // there is no other screen inside a place any more
let ups = [], tab = 'camp', thrSel = 'molotov', duskFor = -1, packSel = -1, bGroup = 'walls', selBack = '', chopAt = null, tick = null;
// The build sheet: three short rows of cards instead of one long list.
const GROUPS = { walls: ['WALLS', ['wall', 'gate', 'wire', 'mine']], guns: ['TOWERS', ['gun', 'sniper', 'flame', 'light']], camp: ['CAMP', ['fire', 'shop', 'garage']] };
const LAY = { wall: 1, gate: 1, wire: 1, mine: 1 };      // these are laid in a line by dragging
const TABS = { camp: 'CAMP', bench: 'BENCH' };      // behind the card in the top right corner
const P = $('panel');
// A press that works with another finger already on the screen: phones send no "click" then, so a button is
// fired by its own finger going down and coming up on it, and the click that may follow is ignored.
let pressAt = -1e9;                                    // shared: a sheet that changes shape under the finger must not hand the late click to a neighbour
function press(e, fn) {
  let id = null, x = 0, y = 0;
  e.addEventListener('pointerdown', ev => { id = ev.pointerId; x = ev.clientX; y = ev.clientY; });
  e.addEventListener('pointerup', ev => { if (ev.pointerId !== id) return; id = null; if (ev.pointerType !== 'mouse' && Math.hypot(ev.clientX - x, ev.clientY - y) < 14 && !e.disabled) { pressAt = performance.now(); fn(ev); } });
  e.addEventListener('pointercancel', () => { id = null; });
  e.addEventListener('click', ev => { if (performance.now() - pressAt > 700) fn(ev); });
}
function el(tag, cls, html, parent = P) { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; parent.appendChild(e); return e; }
function btn(parent, html, fn, fresh) { const b = el('button', '', html, parent); press(b, () => { unlock(); sfx('tap'); fn(b); refresh(); }); if (fresh) ups.push(() => fresh(b)); return b; }
function head(title, back = '') { const h = el('h3', '', `<span>${title}</span>`); btn(h, 'X', () => open(back)); return h.firstChild; }
function refresh() { for (const f of ups) f(); }
function open(name, keep) {
  if (mine(s) && name !== 'in') { if (name) toast('COME OUT OF THE BUILDING FIRST'); return; }
  panel = name; ups = []; tick = null; P.innerHTML = ''; P.hidden = !name;
  if (name !== 'build') build = '';
  if (name !== 'sel') sel = null;
  hover = null;
  if (TABS[name]) {                                      // the camp's own sheet: what it is doing, the workbench, the truck
    tab = name;
    const tb = el('div', 'tabs');
    for (const k in TABS) btn(tb, TABS[k], () => open(k)).classList.toggle('on', k === name);
  }
  if (name === 'build') {
    const tb = el('div', 'tabs');
    for (const k in GROUPS) btn(tb, GROUPS[k][0], () => { bGroup = k; build = ''; open('build'); }).classList.toggle('on', k === bGroup);
    btn(tb, '', () => { if (cmd({ k: 'repairall' })) sfx('up'); }, x => { const l = hurtBlds(s), c = l.reduce((n, b) => n + repairCost(b).scrap, 0); x.innerHTML = l.length ? `REPAIR ALL ${costH({ scrap: c })}` : 'NOTHING TO REPAIR'; x.classList.toggle('no', !l.length); }).classList.add('wide');
    btn(tb, 'X', () => open('')).classList.add('x');
    const g = el('div', 'grid strip'), p = el('p');
    for (const type of GROUPS[bGroup][1]) {
      const d = BUILD[type], state = () => d.needs && !s.shop ? 'lock' : d.one && (s.blds.some(b => b.type === type) || (type === 'shop' && s.shop)) ? 'have' : '';
      const b = btn(g, '', () => { const st = state(); if (st === 'lock') { toast('BUILD A WORKSHOP FIRST: IT IS UNDER CAMP', true); sfx('err'); return; } if (st === 'have') { toast('ONE IS ENOUGH'); return; } build = build === type ? '' : type; hover = null; },
        b => { const st = state(); b.classList.toggle('on', build === type); b.classList.toggle('no', build !== type && (!!st || !!missing(s, d.cost))); set(b.lastElementChild, st === 'lock' ? 'NEEDS WORKSHOP' : st === 'have' ? 'BUILT' : costH(d.cost)); });
      b.appendChild(bldIcon(type)); el('span', '', d.name, b); el('small', '', '', b);
    }
    ups.push(() => { const d = BUILD[build]; set(p, d ? `<b>${d.name}.</b> ${d.desc} ${LAY[build] ? '<b>Tap the ground, or drag to lay a line.</b>' : d.range ? '<b>Tap the ground to see its reach, tap again to place it.</b>' : '<b>Tap the ground inside the ring.</b>'}` : 'Pick a card, then tap inside the ring. Stand by what you place until it is built. <b>Tap anything built</b> to upgrade, repair or remove it.'); });
  } else if (name === 'sel') {
    const b = sel, d = BUILD[b.type], back = selBack, t = head('', back), g = el('div', 'grid three');
    btn(g, '', () => cmd({ k: 'up', x: b.tx, y: b.ty }), x => { const max = b.lv >= d.up.length; x.innerHTML = max ? 'FULLY<br>UPGRADED' : `${b.type === 'wall' ? 'REINFORCE' : 'UPGRADE'}<small>${costH(d.up[b.lv])}</small>`; x.classList.toggle('no', max || !!missing(s, d.up[b.lv])); });
    btn(g, '', () => cmd({ k: 'repair', x: b.tx, y: b.ty }), x => { const ok = b.hp < b.max; x.innerHTML = ok ? `REPAIR<small>${costH(repairCost(b))}</small>` : 'NOT<br>DAMAGED'; x.classList.toggle('no', !ok || !!missing(s, repairCost(b))); });
    btn(g, `REMOVE<small>+${costH(sellValue(b))}</small>`, () => { cmd({ k: 'sell', x: b.tx, y: b.ty }); open(back); });
    const p = el('p'); p.textContent = d.desc;
    ups.push(() => { if (bldAt(s, b.tx, b.ty) !== b) return open(back); set(t, `${(d.names ? d.names[b.lv] : d.name)}${d.names || !d.up.length ? '' : ' LV' + (b.lv + 1)} · ${Math.ceil(b.hp)}/${b.max}`, 'textContent'); });
  } else if (name === 'chop') {
    // An axe to a tree: swing while the mark crosses the green. Three clean swings bring it down.
    head('CHOP THE TREE'); const p = el('p'), bar = el('div', 'chop'), zone = el('i', '', '', bar), mark = el('b', '', '', bar), g = el('div', 'grid');
    const [cx, cy] = chopAt, i = cx + cy * N;
    let pos = 0, dir = 1, w = .3, z0 = .35, hits = 0;
    const lay = () => { zone.style.left = z0 * 100 + '%'; zone.style.width = w * 100 + '%'; }; lay();
    const sw = btn(g, 'SWING', () => {
      const good = pos >= z0 && pos <= z0 + w;
      if (!cmd({ k: 'chop', x: cx, y: cy, q: good ? 1 : 0 })) return;
      sfx(good ? 'up' : 'err'); bar.classList.remove('hit', 'miss'); void bar.offsetWidth; bar.classList.add(good ? 'hit' : 'miss');
      if (good) { hits++; w = Math.max(.15, w - .06); z0 = .08 + Math.random() * (.84 - w); lay(); }
    }); sw.classList.add('go');
    tick = dt => { pos += dir * dt * (1.15 + hits * .25); if (pos > 1) { pos = 1; dir = -1; } if (pos < 0) { pos = 0; dir = 1; } mark.style.left = pos * 100 + '%'; };
    ups.push(() => {
      const a = s.ps[me]; if (s.map[i] !== 3 || !a || a.st !== 'foot') return open('');
      set(p, `Swing while the mark is in the green. <b>${Math.min(99, Math.round((s.chops[i] || 0) / TREE.hits * 100))}% through.</b> A tree is ${TREE.scrap} scrap, and <b>chopping is loud</b>.`);
    });
  } else if (name === 'garage') {
    // Tap the garage: build the truck there, then fit it out. It is fuelled where it stands, out of what the camp has brought home.
    const t = head(''), p = el('p'), g = el('div', 'grid two');
    if (!s.car) btn(g, '', () => { if (cmd({ k: 'buycar' })) { sfx('up'); open('garage'); } }, x => { x.innerHTML = `BUILD THE TRUCK<em>Carries far more than your pack, and brings survivors home</em><small>${costH(CAR.cost)}</small>`; x.classList.toggle('no', !!missing(s, CAR.cost)); x.classList.toggle('go', !missing(s, CAR.cost)); });
    else for (const k in CARUP) { const d = CARUP[k], c = s.car; btn(g, '', () => { if (cmd({ k: 'carup', u: k })) sfx('up'); }, x => { const lv = c.up[k], max = lv >= d.cost.length; x.innerHTML = `${d.name}${d.cost.length > 1 ? ' ' + lv + '/' + d.cost.length : ''}<em>${d.desc}</em><small>${max ? 'FITTED' : costH(d.cost[lv])}</small>`; x.classList.toggle('no', max || c.state !== 'home' || !!missing(s, d.cost[lv])); }); }
    ups.push(() => {
      if (!garageOf(s)) return open('');
      const c = s.car, cans = Math.floor(s.res.fuel || 0);
      set(t, c ? `GARAGE · HULL ${Math.ceil(c.hp)}/${c.max} · TANK ${Math.round(c.fuel)}/${c.tank} · ${ic('fuel')}${cans} IN STORE` : `GARAGE · ${ic('fuel')}${cans} FUEL IN STORE`);
      set(p, !c ? 'No truck yet. Build it here and it stands in front of the garage. <b>Tap the truck to get in, tap it again to get out.</b>'
        : c.state === 'wreck' ? '<b>Wrecked.</b> It is being towed back; the cargo is lost.'
        : c.state !== 'home' ? '<b>The truck is out.</b> Bring it back here to fuel it and fit upgrades.'
        : c.fuel >= c.tank ? '<b>The tank is full.</b> Upgrades are fitted while it stands here.'
        : cans > 0 ? '<b>Filling the tank…</b> It takes a little while. Upgrades are fitted while it stands here.'
        : '<b>No fuel in store.</b> Bring cans home: the gas station has the most. A dry truck only crawls.');
    });
  } else if (name === 'pack') {
    // Eight slots. Tap one to see what can be done with it; at the bunker the stash is underneath.
    const t = head(''), a = s.ps[me], g = el('div', 'slots'), info = el('p'), acts = el('div', 'grid two'), st = el('div', 'stash'), cells = [];
    const items = () => {
      const o = []; for (const k of a.guns) o.push({ t: 'gun', k, n: 1 });
      const stack = (k, n) => { for (; n > 0; n -= PLAYER.stack) o.push({ t: k === 'band' ? 'band' : 'thr', k, n: Math.min(n, PLAYER.stack) }); };
      stack('band', a.band); for (const k in THROW) stack(k, a.thr[k] || 0);
      for (const k of a.bag) o.push({ t: 'bag', k, n: 1 });
      return o;
    };
    const face = it => it.t === 'gun' ? `${ic('gun')}${WSHORT[it.k] || WEAPON[it.k].name}` : it.t === 'band' ? `${ic('band')}BANDAGE<b>${it.n}</b>` : it.t === 'thr' ? `${ic(it.k)}${THROW[it.k].name}<b>${it.n}</b>` : it.k === 'part' ? `${ic('radio')}RADIO PART` : it.k === '+' ? '···' : `${ic(it.k)}${it.k.toUpperCase()}`;
    for (let i = 0; i < slots(s); i++) cells.push(btn(g, '', () => { packSel = packSel === i ? -1 : i; }));
    const one = (parent, html, fn, no) => { const b = btn(parent, html, fn); b.classList.toggle('no', !!no); return b; };
    let sig = '';
    ups.push(() => {
      const list = items(), home = atBench(s, a);
      set(t, `YOUR PACK · ${used(a)}/${slots(s)} · ${Math.floor(a.ammo)} ROUNDS IN YOUR POCKETS`, 'textContent');
      if (packSel >= list.length) packSel = -1;
      cells.forEach((c, i) => { const it = list[i]; set(c, it ? face(it) : ''); c.classList.toggle('empty', !it); c.classList.toggle('on', i === packSel); c.classList.toggle('held', !!it && ((it.t === 'gun' && a.w === it.k) || (it.t === 'thr' && inHand() === it.k))); });
      const now = JSON.stringify([list, packSel, home, a.w, thrSel, s.own, s.band, s.thr]); if (now === sig) return; sig = now;
      acts.innerHTML = ''; st.innerHTML = '';
      const it = list[packSel];
      if (!it) set(info, list.length < slots(s) ? 'Tap a thing to use it or put it away. A weapon or a crate of loot takes a slot; so do every three of one small thing.' : '<b>Your pack is full.</b> Carry the loot home, or leave something in the stash at the bunker.');
      else if (it.t === 'gun') {
        const d = WEAPON[it.k], per = d.noise * d.rate; set(info, `<b>${d.name}.</b> ${d.desc} ${!per ? 'Silent.' : per < .6 ? 'Quiet.' : per < 1.3 ? 'Loud.' : 'Very loud.'}${d.use ? '' : ' Needs no ammo.'}`);
        one(acts, a.w === it.k ? 'IN YOUR HANDS' : 'TAKE IN HAND', () => { if (cmd({ k: 'arm', w: it.k })) sfx('build'); }, a.w === it.k);
        one(acts, 'PUT IN THE STASH', () => cmd({ k: 'stow', what: it.k }), !home || a.guns.length < 2);
      } else if (it.t === 'band') {
        set(info, `<b>Bandage.</b> Closes a wound and gives back ${BAND.heal} health.`);
        one(acts, 'USE ONE', () => { if (cmd({ k: 'band' })) sfx('up'); }, !(a.bleed || a.hp < a.max));
        one(acts, 'PUT ONE IN THE STASH', () => cmd({ k: 'stow', what: 'band' }), !home);
      } else if (it.t === 'thr') {
        set(info, `<b>${THROW[it.k].name}.</b> ${THROW[it.k].desc}`);
        one(acts, inHand() === it.k ? 'READY TO THROW' : 'MAKE IT THE ONE YOU THROW', () => { thrSel = it.k; }, inHand() === it.k);
        one(acts, 'PUT ONE IN THE STASH', () => cmd({ k: 'stow', what: it.k }), !home);
      } else set(info, it.k === 'part' || it.k === '+' ? '<b>A radio part.</b> Heavy: it fills your arms. Get it home.' : `<b>A crate of ${it.k}.</b> It goes into the camp's stores when you carry it home or load it on the truck.`);
      if (!home) { el('h4', '', 'THE STASH IS AT THE BUNKER: SWAP THINGS THERE', st); return; }
      el('h4', '', 'STASH · TAP TO TAKE', st); const sg = el('div', 'grid', null, st); let n = 0;
      for (const k in WEAPON) if (s.own[k] && !a.guns.includes(k)) { n++; one(sg, `${ic('gun')}${WSHORT[k] || WEAPON[k].name}`, () => cmd({ k: 'take', what: k })); }
      if (s.band > 0) { n++; one(sg, `${ic('band')}BANDAGE ×${s.band}`, () => cmd({ k: 'take', what: 'band' })); }
      for (const k in THROW) if (s.thr[k] > 0) { n++; one(sg, `${ic(k)}${THROW[k].name} ×${s.thr[k]}`, () => cmd({ k: 'take', what: k })); }
      if (!n) { sg.remove(); el('p', '', 'Nothing in the stash. Make things at the BENCH: tap the stores card in the top right corner.', st); }
    });
  } else if (name === 'bench') {
    const t = head(''), a = s.ps[me], g = el('div', 'grid three'), near = () => atBench(s, a);
    const make = (html, c, cost, why) => btn(g, '', () => { if (cmd(c)) sfx('build'); }, x => { const w = why ? why() : ''; x.innerHTML = html() + `<small>${w || costH(cost)}</small>`; x.classList.toggle('no', !near() || !!w || !!missing(s, cost)); });
    make(() => `${ic('ammo')}${AMMO.n} BULLETS<em>For the stores and your pockets</em>`, { k: 'craft', what: 'ammo' }, AMMO.cost);
    make(() => `${ic('band')}BANDAGE ×${s.band + a.band}<em>+${BAND.heal} health, anywhere</em>`, { k: 'craft', what: 'band' }, BAND.cost, () => s.band + a.band >= 9 ? 'PLENTY' : '');
    for (const k in THROW) { const d = THROW[k]; make(() => `${ic(k)}${d.name} ×${s.thr[k] + (a.thr[k] || 0)}<em>${d.desc}</em>`, { k: 'buythr', t: k }, d.cost, () => s.thr[k] + (a.thr[k] || 0) >= 9 ? 'PLENTY' : ''); }
    for (const k in WEAPON) { const d = WEAPON[k]; if (d.cost) make(() => `${d.name}<em>${d.desc}${d.use ? '' : ' Needs no ammo.'}</em>`, { k: 'arm', w: k }, d.cost, () => s.own[k] ? 'MADE' : d.needs && !s.shop ? 'NEEDS A WORKSHOP' : ''); }
    for (const k in KIT) { const d = KIT[k]; make(() => `${d.name}<em>${d.desc}. For everybody.</em>`, { k: 'kit', what: k }, d.cost, () => s.kit[k] ? 'MADE' : ''); }
    const p = el('p');
    ups.push(() => { const n = near(); set(t, n ? 'WORKBENCH' : 'WORKBENCH · NOT IN REACH', 'textContent'); t.style.color = n ? '' : '#ef7d57'; set(p, n ? `Everything here is made out of <b>scrap</b>; the best of it needs ${ic('gear')}<b>gears</b> too, and those are only found out there: in yellow crates, supply drops and nests. What you make goes in your pack, or in the stash if the pack is full.` + (s.shop ? '' : ' <b>Build a WORKSHOP</b> for the bigger weapons.') : '<b>The workbench is at the bunker.</b> Walk home to make things.'); });
  } else if (name === 'camp') {
    const t = head(''), g = el('div', 'grid two'), p = el('p');
    btn(g, '', () => { if (cmd({ k: 'radio' })) open(''); }, x => {
      x.innerHTML = s.radio ? 'THE RADIO IS UP<em>Hold out one last night</em>' : s.endless ? 'NO MORE RESCUES<em>You chose to stay</em>' : s.parts < RADIO.parts ? `RADIO TOWER<em>Bring home ${RADIO.parts} radio parts from the places marked on the map</em><small>${s.parts}/${RADIO.parts} PARTS</small>` : `BUILD THE RADIO<em>Calls the helicopter. One last night follows, from every side.</em><small>${costH(RADIO.cost)}</small>`;
      x.classList.toggle('no', !!s.radio || s.endless || s.parts < RADIO.parts || !!missing(s, RADIO.cost)); x.classList.toggle('go', !s.radio && !s.endless && s.parts >= RADIO.parts && !missing(s, RADIO.cost));
    });
    btn(g, '', () => { if (cmd({ k: 'start' })) open(''); }, x => { x.innerHTML = s.phase === 'build' ? 'WAIT FOR NIGHT<em>Skip what is left of the day</em>' : 'IT IS NIGHT<em>Hold on until morning</em>'; x.classList.toggle('no', s.phase !== 'build'); });
    const fo = el('p', 'fore'); ups.push(() => set(fo, foreText()));
    btn(g, '', () => { if (cmd({ k: 'feast' })) sfx('up'); }, x => { x.innerHTML = s.feast ? 'FEASTING<em>+30% fire rate, repairs x2 this round</em>' : `FEAST<em>+30% fire rate, repairs x2 for a round</em><small>${costH({ food: feastCost(s) })}</small>`; x.classList.toggle('no', s.feast || !!missing(s, { food: feastCost(s) })); });
    btn(g, '', () => { if (cmd({ k: 'mend' })) sfx('up'); }, x => { x.innerHTML = `PATCH THE BUNKER<em>Mends it by ${MEND.heal}</em><small>${costH(MEND.cost)}</small>`; x.classList.toggle('no', s.hq.hp >= s.hq.max || !!missing(s, MEND.cost)); });
    // the people: one card each, a tap gives them other work
    const ph = el('h4', '', 'THE PEOPLE <small>tap one to change their work</small>'), ppl = el('div', 'grid two people'); let sig = ''; P.insertBefore(ppl, g); P.insertBefore(ph, ppl);      // the people come first on the sheet
    ups.push(() => {
      const now = s.crew.map(m => m.id + m.job + m.st).join();
      if (now === sig) return; sig = now; ppl.innerHTML = '';
      for (const m of s.crew) {
        const d = JOBS[m.job], order = Object.keys(JOBS), b = el('button', m.st === 'down' ? 'no' : m.job, `SURVIVOR ${m.n}<em>${m.st === 'down' ? 'DOWN: somebody has to get to them' : d.desc}</em><small>${m.st === 'down' ? 'DOWN' : d.name}</small>`, ppl);
        press(b, () => { unlock(); if (cmd({ k: 'job', id: m.id, job: order[(order.indexOf(m.job) + 1) % order.length] })) sfx('tap'); refresh(); });
      }
    });
    ups.push(() => {
      set(t, `CAMP · ${s.surv} SURVIVOR${s.surv === 1 ? '' : 'S'} · ${rifles(s)} RIFLE${rifles(s) === 1 ? '' : 'S'}`, 'textContent');
      const food = s.fed > 0 ? '<b>Well fed:</b> towers fire 15% faster, repairs are half as fast again and the bunker mends itself.' : s.fed < 0 ? '<b>Starving:</b> towers fire 25% slower, repairs crawl and people may leave.' : '<b>Fed.</b> Keep twice a round\'s food in store after the meal to be well fed.';
      const m = `${food} The camp eats ${upkeep(s)} food a round. Builders and cooks work outside and can be pulled down: <b>stand by them to get them up.</b> More people wait at the places marked SOS.`;
      if (p.innerHTML !== m) p.innerHTML = m;
    });
  }
  refresh();
}

// ---- the HUD ----
const KIND = { wave: 'WAVE', boss: 'BOSS', scav: 'SCAVENGE', final: 'THE LAST NIGHT' }, WHY = { breach: ' · THEY REMEMBER THE WAY IN', scav: ' · IT FOLLOWED THE TRUCK', '': '' }, WX = { clear: '', rain: ' · RAIN', fog: ' · FOG', storm: ' · STORM' };
const mmss = n => `${Math.floor(n / 60)}:${String(Math.floor(n % 60)).padStart(2, '0')}`;
function foreText() {
  const nm = Math.round((waveMul(s) - 1) * 100), noise = `NOISE: ${nm > 0 ? '<s>+' + nm + '% MORE OF THEM</s>' : nm < 0 ? '<u>' + -nm + '% FEWER OF THEM</u>' : 'AS EXPECTED'}`;
  const buff = (s.feast ? '<u>FEAST</u> ' : '') + (s.fed > 0 ? '<u>WELL FED +15% FIRE</u>' : s.fed < 0 ? '<s>STARVING -25% FIRE</s>' : '');
  const nn = nests(s), nest = nn ? `<s>${nn} NEST${nn === 1 ? '' : 'S'}: +${Math.round(nn * NEST.each / NEST.base * 100)}% MORE OF THEM</s>` : '<u>NO NESTS LEFT</u>';
  const radio = s.endless ? '' : s.radio ? '<u>THE RADIO IS UP</u>' : s.parts >= RADIO.parts ? '<u>RADIO READY TO BUILD</u>' : `RADIO PARTS ${s.parts}/${RADIO.parts}`;
  if (s.phase !== 'build') return [s.kind === 'final' ? `<em>HOLD ON.</em> THE HELICOPTER IS ${Math.ceil(s.timer)} SECONDS OUT` : `THEY COME FROM <s>${s.edges.map(e => EDGES[e][0]).join(' + ')}</s>`, nest, radio, buff].filter(Boolean).join(' · ');
  const f = s.next;
  return [`TONIGHT: <em>${f.kind === 'boss' ? ZOM[bossOf(f.round)].boss : KIND[f.kind]}</em>${WX[f.wx]} · FROM <s>${f.kind === 'final' ? 'EVERY SIDE' : f.edges.map(e => EDGES[e][0]).join(' + ')}${WHY[f.why || '']}</s>`, noise, nest, radio, buff].filter(Boolean).join(' · ');
}
let regNow = -1, pin = null, told = false;
press($('chipHp'), () => { if (s && !demo) { sfx('tap'); open(TABS[panel] ? '' : tab); } });
function hud() {
  const a = s.ps[me], I = mine(s), day = $('chipDay'), hp = $('chipHp');
  { const r = region(s, a.x, a.y); if (r !== regNow) { regNow = r; if (s.t > 2) toast(r < 0 ? 'THE CAMP' : REGION[r].name); } }
  if (s.phase === 'build') {
    const f = Math.max(0, Math.min(1, 1 - s.timer / DAY.secs)), mins = Math.floor((6 + f * 14) * 60 / 10) * 10;      // six in the morning to eight at night
    set(day, `DAY ${s.round + 1} · ${Math.floor(mins / 60)}:${String(mins % 60).padStart(2, '0')}`, 'textContent');
    if (s.timer < DAY.dusk && duskFor !== s.round && !demo) { duskFor = s.round; const n = s.next; banner('NIGHT IS COMING', n.kind === 'final' ? 'From every side' : `${n.kind === 'boss' ? ZOM[bossOf(n.round)].boss + ' · ' : ''}From the ${n.edges.map(e => EDGES[e][0]).join(' and ')}`, n.kind === 'boss' || n.kind === 'final', 3.2); }
  } else set(day, s.kind === 'final' ? `RESCUE IN ${mmss(s.timer)}` : s.kind === 'scav' ? `QUIET NIGHT ${s.round} · ${mmss(s.timer)}` : left(s) ? `NIGHT ${s.round} · ${mmss(s.timer)} · ${left(s)} LEFT` : `NIGHT ${s.round} · DAWN IN ${Math.ceil(s.timer)}`, 'textContent');
  day.className = 'chip' + (s.phase !== 'build' ? ' night' : s.timer < DAY.dusk ? ' dusk' : '');
  const h = I ? I.me.hp : a ? a.hp : 0, mx = I ? I.me.max : a ? a.max : 1;
  const wp = a && WEAPON[a.w], am = a ? Math.floor(a.ammo) : 0;
  { const v = k => Math.floor(s.res[k]);                // you, then the camp: health and the rounds in your pockets; scrap, food and people
    set(hp, `<span>${ic('med')}${a && a.st === 'down' ? 'DOWN' : Math.max(0, Math.ceil(h))}</span>${wp && wp.use ? `<span class="${am < 8 ? 'low' : ''}">${ic('ammo')}${am}<small>+${v('ammo')}</small></span>` : ''}<u></u><span>${ic('scrap')}${v('scrap')}</span><span>${ic('gear')}${v('gear') || 0}</span><span class="${v('food') < upkeep(s) ? 'low' : ''}">${ic('food')}${v('food')}</span><span>${ic('surv')}${s.surv}</span>`);
    hp.className = 'chip' + (h < mx * .35 ? ' low' : '') + (a && a.bleed ? ' bleed' : ''); }
  { const c = s.car, cc = $('chipCar'), inIt = !!c && !!a && a.st === 'car'; cc.hidden = !inIt; if (inIt) set(cc, `<span>${ic('truck')}${Math.ceil(c.hp)}</span><span class="${c.fuel < c.tank * .25 ? 'low' : ''}">${ic('fuel')}${Math.round(c.fuel)}</span><span>${ic('bag')}${c.cargo.length}/${c.cap}</span>`); }
  const boss = s.zs.find(z => ZOM[z.type].boss), bb = $('bossBar');
  bb.hidden = !boss;
  if (boss) { bb.firstElementChild.style.width = Math.max(0, boss.hp / boss.max * 100).toFixed(0) + '%'; set($('bossTxt'), ZOM[boss.type].boss, 'textContent'); }
  { const k = inHand(), b = $('bThr'); set(b.firstElementChild, 'ic ' + (k || thrSel), 'className'); set(b.lastElementChild, String(k ? a.thr[k] : 0), 'textContent'); b.classList.toggle('no', !k); }
  { const b = $('bBuild'), near = !!a && a.st === 'foot' && Math.hypot(a.x - HQX, a.y - HQY) < (BUILD_R + 1.5) * T; b.hidden = !near && panel !== 'build'; b.classList.toggle('on', panel === 'build'); }
  if (a) set($('bWpn'), `${ic('gun')}${WSHORT[a.w] || WEAPON[a.w].name}`);
  { const b = $('bBand'), hurt = a && (a.bleed || h < mx); const n = a ? a.band : 0; set(b.lastElementChild, String(n), 'textContent'); b.classList.toggle('no', !n); b.classList.toggle('want', !!hurt && n > 0 && (a.bleed || h < mx * .5)); }
  $('bPack').classList.toggle('fury', !!a && a.fury > 0);
}

// ---- what the simulation said happened ----
function events() {
  if (net === 'host') for (const e of s.ev) { const o = {}; for (const k in e) o[k] = typeof e[k] === 'number' ? Math.round(e[k]) : e[k]; evOut.push(o); }
  for (const e of s.ev) {
    if (e.k === 'enter') inBy = e.by || 0;
    if (e.in && (e.by ?? inBy) !== me) {                           // somebody else is in a building: only the news of it
      const who = nameOf(e.by ?? inBy), place = e.poi != null && s.pois[e.poi] ? POI[s.pois[e.poi].type].name : '';
      if (e.k === 'enter') toast(`${who} WENT INTO THE ${place}`);
      else if (e.k === 'out') toast(e.n ? `${who} IS OUT WITH ${e.n} IN THE BAG` : `${who} CAME OUT EMPTY-HANDED`);
      else if (e.k === 'ko') toast(`${who} WAS DRIVEN OUT OF THE ${place}`, true);
      continue;
    }
    R.fx(s, e);
    switch (e.k) {
      case 'shot': sfx(e.w); break;
      case 'swing': sfx('swing'); break;
      case 'blast': sfx('shotgun'); break;
      case 'coin': if (e.by === me) sfx('pick'); break;
      case 'throw': sfx('swing'); break;
      case 'land': sfx(e.w === 'molotov' ? 'fire' : e.w === 'decoy' ? 'beep' : 'flare'); break;
      case 'ping': sfx('beep'); break;
      case 'bought': if (e.by === me) sfx('coin'); break;
      case 'unlock': sfx('up'); banner(e.what === 'shop' ? 'WORKSHOP BUILT' : 'GARAGE BUILT', e.what === 'shop' ? 'Snipers, flamers, searchlights, mines and the bigger weapons' : 'Tap it to build the truck', false); break;
      case 'rage': if (demo) break; sfx('rage'); if (e.by === me) { toast('RAGE! FASTER FEET, FASTER TRIGGER'); buzz(40); } break;
      case 'alarm': sfx('roar'); if (e.by === me) banner('GOT IT. IT IS HEAVY', e.guard ? 'And the warden heard you. Get it out!' : 'Everything in here heard that. Get it out!', true, 3); break;
      case 'radio': if (demo) break; sfx('win'); banner('THE RADIO IS UP', 'A helicopter answers. One last night first: tap START when the camp is ready', false, 5); break;
      case 'flame': sfx('flame'); break;
      case 'die': sfx(e.boss ? 'boom' : 'die'); if (e.boss && !demo) { slow = .5; banner('BOSS DOWN', s.kind === 'final' ? 'Keep holding!' : '+2 gears. Fresh crates and survivors are out there', false); } break;
      case 'boom': sfx('boom'); break;
      case 'bhit': sfx('thud'); break;
      case 'broke': sfx('crash'); break;
      case 'hqhit': sfx('hurt'); break;
      case 'built': sfx('build'); if (!told) { told = true; toast('STAND BY IT WHILE IT GOES UP'); } break;
      case 'done': if (e.by === me) sfx('up'); break;
      case 'sold': sfx('coin'); break;
      case 'up': sfx('up'); break;
      case 'ram': case 'carhit': sfx('thud'); break;
      case 'loot': sfx('loot'); break;
      case 'find': if (e.by === me) sfx('pick'); break;
      case 'spot': if (e.by === me) sfx('die'); break;
      case 'scream': sfx('roar'); if (e.by === me) toast('A SCREAMER SAW YOU: THEY ARE ALL COMING', true); break;
      case 'burst': sfx('boom'); break;
      case 'heard': if (e.by === me && !heardTold) { heardTold = true; toast('THEY HEARD THAT SHOT. A BLADE IS QUIET', true); } break;
      case 'bleed': if (e.by === me) toast(s.ps[me].band ? 'YOU ARE BLEEDING. TAP THE BANDAGE BETWEEN THE STICKS' : 'YOU ARE BLEEDING AND OUT OF BANDAGES. GET TO A FIRE'); break;
      case 'met': sfx('loot'); if (e.by === me) toast('SOMEBODY ALIVE. LEAD THEM BACK TO THE CAMP'); break;
      case 'lost': if (e.by === me) toast('THEY STAYED BEHIND'); break;
      case 'joined': sfx('coin'); toast('ONE MORE AT THE CAMP'); break;
      case 'full': if (e.by === me) { toast(e.part ? 'A RADIO PART FILLS THE WHOLE BAG: EMPTY IT FIRST' : s.car && s.car.state === 'out' ? 'THE BAG IS FULL: PUT IT IN THE TRUCK' : 'THE BAG IS FULL: CARRY IT HOME', !!e.part); sfx('err'); } break;
      case 'stow': if (e.by === me) { sfx('coin'); toast(e.left ? 'THE TRUCK IS FULL' : `${e.n} INTO THE BACK OF THE TRUCK`); } break;
      case 'ihit': sfx('hurt'); break;
      case 'phit': if (e.by === me) { sfx('hurt'); buzz(25); } break;
      case 'pdown': sfx('lose'); if (demo) break; if (e.by === me) { buzz(120); banner('YOU ARE DOWN', net ? 'Crawl to a friend to be picked up. You can still throw, and tap to call out a target' : 'You can still crawl and throw. Back on your feet at the camp in a moment', true, 3.4); } else toast(`${nameOf(e.by)} IS DOWN: STAND OVER THEM`, true); break;
      case 'pup': if (e.by === me && !demo) { sfx('up'); follow = true; if (e.friend != null) toast(`${nameOf(e.friend)} GOT YOU UP`); } break;
      case 'growl': sfx('die'); break;
      case 'cdown': if (!demo) { banner('SURVIVOR DOWN', 'Stand by them to get them up', true, 2.2); sfx('err'); } break;
      case 'clost': if (!demo) { toast('A SURVIVOR IS LOST', true); sfx('err'); } break;
      case 'cup': if (!demo) { toast('BACK ON THEIR FEET'); sfx('up'); } break;
      case 'drop': if (demo) break; sfx('beep'); { const r = region(s, e.x, e.y); banner('SUPPLY DROP', `It came down ${r < 0 ? 'near the camp' : 'in ' + REGION[r].name}. Gears, ammo and food, and it is gone by dark. The dead saw it too`, false, 5); } break;
      case 'gotdrop': sfx('win'); if (!demo) toast(e.by === me ? 'THE SUPPLY DROP IS YOURS: +3 GEARS, AMMO, SCRAP AND FOOD' : `${nameOf(e.by)} GOT THE SUPPLY DROP`); break;
      case 'nest': sfx('boom'); if (!demo) banner('NEST BURNT OUT', e.left ? `+${e.n} gears, and smaller nights. ${e.left} more out there` : `+${e.n} gears. That was the last of them`, false, 3.4); break;
      case 'scout': if (demo) break; { const g = Object.keys(e.got).map(k => `+${e.got[k]} ${k}`); toast(g.length ? `THE SCOUT${e.n > 1 ? 'S ARE' : ' IS'} BACK: ${g.join(', ')}` : `THE SCOUT${e.n > 1 ? 'S CAME' : ' CAME'} BACK EMPTY-HANDED`, !g.length); } break;
      case 'fell': if (!demo && e.by === me) { toast(`TREE DOWN: +${e.n} SCRAP`); sfx('up'); } break;
      case 'parked': if (!demo) { toast(`AT THE ${POI[s.pois[e.poi].type].name}: GET OUT AND WALK IN`); sfx('up'); } break;
      case 'enter': sfx('build'); break;
      case 'out': sfx('coin'); toast(e.n ? (e.foot ? `OUT WITH ${e.n} IN THE BAG. CARRY IT TO THE BUNKER` : `OUT WITH ${e.n} IN THE BAG. HEADING HOME`) : 'OUT EMPTY-HANDED'); break;
      case 'cant': if (e.by === me) toast(e.why); break;
      case 'spill': if (e.by === me && e.n) toast('YOUR BAG LIES WHERE YOU FELL. GO BACK FOR IT'); break;
      case 'pickbag': if (e.by === me) { sfx('loot'); toast('GOT THE BAG BACK'); } break;
      case 'dry': if (e.by === me) { sfx('err'); toast('OUT OF AMMO: DOWN TO THE KNIFE', true); } break;
      case 'reload': if (e.by === me) { sfx('loot'); toast('BROKE OPEN A BOX OF AMMO'); } break;
      case 'band': if (e.by === me) sfx('up'); break;
      case 'ko': sfx('lose'); banner('DRIVEN OUT', e.why === 'truck' ? 'The truck was wrecked' : e.n ? 'The bag was lost. Tap the place to try again.' : 'Tap the place to try again.', true); break;
      case 'wreck': sfx('boom'); if (!demo) banner('TRUCK WRECKED', 'The cargo is lost. It is being towed home.', true); break;
      case 'unload': {
        sfx('coin');
        const g = e.got, parts = Object.keys(g).filter(k => k !== 'surv').map(k => `+${g[k]} ${k}`);
        if (g.surv) parts.unshift(`${g.surv} survivor${g.surv > 1 ? 's' : ''} joined`);
        if (g.part && !demo) { sfx('win'); if (s.parts >= RADIO.parts) banner('ALL THREE PARTS', 'Build the radio under CAMP when you are ready for the last night', false, 4.5); else banner(`RADIO PART ${s.parts} OF ${RADIO.parts}`, 'The warden had friends. They know where it went', false, 3); R.pop(GX, GY - 30, '+RADIO PART', '#73eff7'); }
        if (!demo) toast('UNLOADED: ' + parts.join(', '));
        if (g.surv) R.pop(GX, GY - 20, '+SURVIVOR', '#73eff7');
        break;
      }
      case 'round':
        if (demo) break;
        if (e.kind === 'final') { sfx('roar'); banner('THE LAST NIGHT', 'They come from every side. Hold until the helicopter lands', true, 4.5); }
        else if (e.kind === 'boss') { sfx('roar'); banner(`NIGHT ${e.round}: BOSS`, e.boss + ' is coming', true, 3.4); }
        else if (e.kind === 'scav') { sfx('clear'); banner(`A QUIET NIGHT`, s.car ? 'Few zombies. Take the truck out!' : 'Few zombies. Go look for supplies!', false, 3.4); }
        else { sfx('horn'); banner(`NIGHT ${e.round}`, e.loud >= 112 ? 'The noise drew more of them' : e.why === 'breach' ? 'They remember the way in' : `${todName(s.night)}${WX[s.wx]}`, e.loud >= 112, 2.2); }
        break;
      case 'boss': sfx('roar'); break;
      case 'clear':
        if (demo) break;
        sfx('clear');
        toast(`MORNING. YOU LIVED THROUGH NIGHT ${e.round}: +${e.cash} SCRAP FROM THE WRECKAGE` + (e.left ? ' · A HUNGRY SURVIVOR LEFT' : e.fed < 0 ? ' · THE CAMP IS STARVING' : ''), e.fed < 0);
        break;
      case 'over': if (!demo) end(false); break;
      case 'won': if (!demo) end(true); break;
    }
  }
  s.ev.length = 0;
}

// ---- screens ----
const show = (id, v) => { $(id).hidden = !v; };
function soundLabel() { for (const id of ['mSound', 'pSound']) $(id).textContent = sound ? 'Sound on' : 'Sound off'; }
const buzz = ms => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch { } };
function best() { const b = +store.get('best') || 0, w = +store.get('wins') || 0; $('mBest').innerHTML = w ? `Flown out <b>${w}</b> time${w === 1 ? '' : 's'}. Longest stand: <b>${b}</b> rounds.` : b ? `Longest stand: <b>${b}</b> round${b === 1 ? '' : 's'}. Nobody has been flown out yet.` : 'Find three radio parts, call the helicopter, hold the last night. About 20 minutes.'; }
function start(seed = (Math.random() * 2 ** 31) | 0, n = 1) { duskFor = -1;
  demo = null; s = create(seed, n); s.me = me; inBy = 0; evOut = []; sent = { x: 0, y: 0, at: 0 }; shot = { x: 0, y: 0, at: 0 }; aim = null; slow = 0;
  $('oAgain').hidden = net === 'guest';
  R.setWorld(s); R.cam.sc = R.cam.def; follow = true; pin = null;
  speed = 2; acc = 0; paused = false; cache = new WeakMap();
  for (const id of ['menu', 'lobby', 'over', 'pause', 'help']) show(id, false);
  show('hud', true); document.body.classList.add('playing');
  open('');
  banner('HOLD THE CAMP', (n > 1 ? n + ' of you, one camp. ' : 'Find 3 radio parts to call for rescue, and gears to build with. ') + 'Tonight they come from the ' + EDGES[s.next.edges[0]][0].toLowerCase(), false, 4);
}
function end(won) {
  const done = won ? s.round : s.round - 1, b = Math.max(+store.get('best') || 0, done);
  store.set('best', b); if (won) store.set('wins', (+store.get('wins') || 0) + 1);
  sfx(won ? 'win' : 'lose');
  $('oTitle').textContent = won ? 'Flown out!' : 'The camp fell';
  $('oText').innerHTML = won ? `The helicopter lifted <b>${s.surv}</b> survivor${s.surv === 1 ? '' : 's'} out after <b>${s.round}</b> round${s.round === 1 ? '' : 's'} and <b>${s.kills}</b> zombies. Or wave it off and stay for as long as the walls stand.` : `In round <b>${s.round}</b>, after <b>${s.kills}</b> zombies. Best: <b>${b}</b> rounds held.`;
  show('oMore', won); show('over', true); paused = true; open('');
}
function menu() {
  leave();
  show('hud', false); for (const id of ['over', 'pause', 'help', 'lobby']) show(id, false);
  show('menu', true); document.body.classList.remove('playing'); best(); soundLabel();
  backdrop();
}
function backdrop() {                                  // behind the menu, a camp plays by itself
  demo = true; s = create(20261204); paused = false; speed = 1;
  s.res.scrap = 2000;
  for (const [type, x, y] of [['gun', 26, 21], ['gun', 21, 26], ['sniper', 21, 21], ['flame', 27, 26], ['light', 24, 20], ['gun', 27, 23]]) act(s, { k: 'build', type, x: x + C - 24, y: y + C - 24 });
  for (let i = 19; i <= 28; i++) for (const [x, y] of [[i, 18], [i, 29], [18, i], [29, i]]) act(s, { k: 'build', type: i % 5 === 3 ? 'wire' : 'wall', x: x + C - 24, y: y + C - 24 });
  R.setWorld(s, true);
}
const click = (id, fn) => press($(id), () => { unlock(); sfx('tap'); fn(); });
click('mPlay', () => start()); click('oAgain', () => net === 'host' ? hostStart() : start()); click('oMenu', menu);
click('oMore', () => { cmd({ k: 'endless' }); show('over', false); paused = false; });
let helpFrom = 'menu';
click('mHelp', () => { helpFrom = 'menu'; show('menu', false); show('help', true); });
click('pHelp', () => { helpFrom = 'pause'; show('pause', false); show('help', true); });
click('hClose', () => { show('help', false); show(helpFrom, true); });
const toggleSound = () => { sound = !sound; setSound(sound); store.set('sound', sound ? '1' : '0'); soundLabel(); };
click('mSound', toggleSound); click('pSound', toggleSound);
// With others in the game the clock does not stop for anybody: the menu just lies over the camp.
function pause() {
  if (demo || paused || !$('pause').hidden || !$('over').hidden) return;
  paused = !net; soundLabel(); show('pause', true);
  $('pTitle').textContent = net ? 'The fight goes on' : 'Paused'; $('pQuit').textContent = net ? 'Leave the game' : 'Give up the run';
}
click('chipDay', pause); click('pResume', () => { show('pause', false); paused = false; }); click('pQuit', menu);
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
function mapView() { const c = R.cam; c.sc = c.sc > c.min * 1.05 ? c.min : c.def; if (c.sc === c.min) { c.x = HQX; c.y = HQY; follow = false; } else follow = true; }
click('bPack', () => open(panel === 'pack' ? '' : 'pack'));
press($('chipMap'), () => { if (s && !demo) { sfx('tap'); open(''); mapView(); } });
press($('bBuild'), () => { if (s && !demo) { sfx('tap'); open(panel === 'build' ? '' : 'build'); } });

// ---- touch: drag to look around, pinch to zoom, tap to do things ----
const pts = new Map();
let drag = null, pinch = null;
cv.addEventListener('pointerdown', e => {
  unlock();
  try { cv.setPointerCapture(e.pointerId); } catch { }
  pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pts.size === 1) drag = { id: e.pointerId, x: e.clientX, y: e.clientY, cx: R.cam.x, cy: R.cam.y, moved: false, lay: panel === 'build' && !!LAY[build] && !demo && !paused, last: null };
  else if (pts.size === 2) { const [a, b] = [...pts.values()]; pinch = { d: Math.hypot(a.x - b.x, a.y - b.y) || 1, sc: R.cam.sc }; drag = null; }
});
cv.addEventListener('pointermove', e => {
  if (pts.has(e.pointerId)) pts.set(e.pointerId, { x: e.clientX, y: e.clientY });
  if (pinch && pts.size === 2) { const [a, b] = [...pts.values()]; R.cam.sc = Math.max(R.cam.min, Math.min(R.cam.max, pinch.sc * Math.hypot(a.x - b.x, a.y - b.y) / pinch.d)); follow = false; return; }
  if (drag && drag.id === e.pointerId) {
    const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
    if (!drag.moved && Math.hypot(dx, dy) > 9) { drag.moved = true; if (!drag.lay) follow = false; }
    if (drag.moved && drag.lay) {                        // a finger drawn across the ground lays a line of whatever is in hand
      const tile = (x, y) => { const [wx, wy] = R.toWorld(x, y); return [Math.floor(wx / T), Math.floor(wy / T)]; };
      const to = tile(e.clientX, e.clientY), from = drag.last || tile(drag.x, drag.y), n = Math.max(Math.abs(to[0] - from[0]), Math.abs(to[1] - from[1]));
      for (let i = drag.last ? 1 : 0; i <= n; i++) { const tx = Math.round(from[0] + (to[0] - from[0]) * (n ? i / n : 0)), ty = Math.round(from[1] + (to[1] - from[1]) * (n ? i / n : 0)); if (!tileFree(s, tx, ty) && !cmd({ k: 'build', type: build, x: tx, y: ty }, true)) { if (missing(s, BUILD[build].cost)) { toast('NOT ENOUGH SCRAP', true); drag.lay = false; } break; } }
      drag.last = to; refresh();
    } else if (drag.moved) { R.cam.x = drag.cx - dx * R.cam.dpr / R.cam.sc; R.cam.y = drag.cy - dy * R.cam.dpr / R.cam.sc; }
  } else if (e.pointerType === 'mouse' && build && !demo) { const [wx, wy] = R.toWorld(e.clientX, e.clientY); hover = [Math.floor(wx / T), Math.floor(wy / T)]; }
});
const up = e => {
  pts.delete(e.pointerId);
  if (pts.size < 2) pinch = null;
  if (drag && drag.id === e.pointerId) { if (!drag.moved && e.type === 'pointerup' && !demo && !paused) tap(e.clientX, e.clientY, e.pointerType); drag = null; }
};
cv.addEventListener('pointerup', up); cv.addEventListener('pointercancel', up);
cv.addEventListener('wheel', e => { e.preventDefault(); R.cam.sc = Math.max(R.cam.min, Math.min(R.cam.max, R.cam.sc * (e.deltaY < 0 ? 1.12 : 1 / 1.12))); }, { passive: false });
addEventListener('keydown', e => { if (e.key === 'Escape') { if (panel) open(''); else pause(); } if (e.key === ' ' && s && !demo && s.phase === 'build') cmd({ k: 'start' }); });

// ---- the stick: push it to walk, or to drive when you are at the wheel. Arrow keys and WASD do the same. ----
const stickEl = $('stick'), knob = stickEl.firstElementChild, keys = new Set();
let stick = { id: null, x: 0, y: 0 }, sent = { x: 0, y: 0, at: 0 };
function push(x, y) {
  const l = Math.hypot(x, y);
  if (l < .18) x = y = 0; else if (l > 1) { x /= l; y /= l; }
  stick.x = x; stick.y = y; knob.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
  if (x || y) { follow = true; if (R.cam.sc < R.cam.def * .7) R.cam.sc = R.cam.def; }      // moving brings the view back from the map
}
function stickAt(e) { const r = stickEl.getBoundingClientRect(); push((e.clientX - r.left - r.width / 2) / 44, (e.clientY - r.top - r.height / 2) / 44); }
// At the wheel one hand steers: turn it round the middle (two fingers work like two hands), or slide the hub sideways.
// The other hand has the pedals and the gear switch; `thrv` is how fast the truck is going, 0 to 1, and it rolls on a little with no foot down.
const hands = new Map(), pedal = { gas: false, brake: false };
let steer = 0, gear = 1, thrv = 0;
function wheel() {
  const r = stickEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let da = 0, base = 0;
  for (const h of hands.values()) { base = h.base; if (h.hub) { da += (h.x - h.x0) / 45; continue; } const d = Math.atan2(h.y - cy, h.x - cx) - h.a0; da += Math.atan2(Math.sin(d), Math.cos(d)) / 1.1; }
  steer = hands.size ? Math.max(-1, Math.min(1, base + da / hands.size)) : 0;
}
function grip() { const r = stickEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2; for (const h of hands.values()) { h.a0 = Math.atan2(h.y - cy, h.x - cx); h.x0 = h.x; h.hub = Math.hypot(h.x - cx, h.y - cy) < 24; h.base = steer; } }
stickEl.addEventListener('pointerdown', e => {
  unlock(); e.preventDefault(); try { stickEl.setPointerCapture(e.pointerId); } catch { }
  hands.set(e.pointerId, { x: e.clientX, y: e.clientY }); stick.id = e.pointerId;
  if (drive) { grip(); wheel(); } else stickAt(e);
});
stickEl.addEventListener('pointermove', e => {
  const h = hands.get(e.pointerId); if (!h) return;
  h.x = e.clientX; h.y = e.clientY;
  if (drive) wheel(); else if (e.pointerId === stick.id) stickAt(e);
});
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) stickEl.addEventListener(t, e => {
  if (!hands.delete(e.pointerId)) return;
  if (!hands.size) { stick.id = null; steer = 0; push(0, 0); }
  else if (drive) { grip(); wheel(); }
  else { const [id, h] = [...hands][hands.size - 1]; stick.id = id; stickAt({ clientX: h.x, clientY: h.y }); }
});
const KEY = { ArrowLeft: [-1, 0], a: [-1, 0], ArrowRight: [1, 0], d: [1, 0], ArrowUp: [0, -1], w: [0, -1], ArrowDown: [0, 1], s: [0, 1] };
function keyStick() { let x = 0, y = 0; for (const k of keys) { x += KEY[k][0]; y += KEY[k][1]; } if (drive) { steer = Math.sign(x); pedal.gas = y < 0; pedal.brake = y > 0; } else push(x, y); }      // at the wheel: left and right steer, up is the gas, down the brake, R the gear
function shift(g = -gear) { gear = g; thrv = 0; $('gear').classList.toggle('rev', gear < 0); }
addEventListener('keydown', e => { if (drive && !e.repeat && e.key.toLowerCase() === 'r') shift(); });
for (const [id, k] of [['gasp', 'gas'], ['brake', 'brake']]) {
  const b = $(id);
  b.addEventListener('pointerdown', e => { unlock(); e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { } pedal[k] = true; b.classList.add('on'); });
  for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) b.addEventListener(t, () => { pedal[k] = false; b.classList.remove('on'); });
}
$('gear').addEventListener('pointerdown', e => { unlock(); e.preventDefault(); sfx('tap'); shift(); });
addEventListener('keydown', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (KEY[k] && !e.repeat && s && !demo) { keys.add(k); keyStick(); e.preventDefault(); } });
addEventListener('keyup', e => { const k = e.key.length === 1 ? e.key.toLowerCase() : e.key; if (keys.delete(k)) keyStick(); });
addEventListener('blur', () => { keys.clear(); if (stick.id == null) push(0, 0); });
// The other stick, under the right thumb: push it to shoot that way. Left alone, nothing is fired.
const aimEl = $('stick2'), aimKnob = aimEl.firstElementChild;
let shoot = { id: null, x: 0, y: 0 }, shot = { x: 0, y: 0, at: 0 };
function aimAt(x, y) {
  const l = Math.hypot(x, y);
  if (l < .25) x = y = 0; else { x /= l; y /= l; }
  shoot.x = x; shoot.y = y; aimKnob.style.transform = `translate(${x * 34}px, ${y * 34}px)`;
}
function aimEv(e) { const r = aimEl.getBoundingClientRect(); aimAt((e.clientX - r.left - r.width / 2) / 44, (e.clientY - r.top - r.height / 2) / 44); }
aimEl.addEventListener('pointerdown', e => { unlock(); e.preventDefault(); shoot.id = e.pointerId; try { aimEl.setPointerCapture(e.pointerId); } catch { } aimEv(e); });
aimEl.addEventListener('pointermove', e => { if (e.pointerId === shoot.id) aimEv(e); });
for (const t of ['pointerup', 'pointercancel', 'lostpointercapture']) aimEl.addEventListener(t, e => { if (e.pointerId === shoot.id) { shoot.id = null; aimAt(0, 0); } });
// Tell the game where the stick is: at once when it stops or starts, a few times a second while it turns.
function sendStick(now) {
  const { x, y } = stick, moved = Math.hypot(x - sent.x, y - sent.y);
  if (!moved || (moved < .5 && (x || y) && (sent.x || sent.y) && now - sent.at < 90)) return;
  sent = { x, y, at: now }; cmd({ k: 'stick', x, y }, true);
}
function sendAim(now) {
  const { x, y } = shoot, moved = Math.hypot(x - shot.x, y - shot.y);
  if (!moved || (moved < .3 && (x || y) && (shot.x || shot.y) && now - shot.at < 90)) return;
  shot = { x, y, at: now }; cmd({ k: 'aim', x, y }, true);
}

// ---- the belt, between the sticks: the weapon in hand (tap for the next one), what to throw (tap or drag to throw, hold to change it) and a bandage ----
const WSHORT = { pistol: 'PISTOL', bat: 'BAT', crossbow: 'BOW', shotgun: 'SHOTGUN', rifle: 'RIFLE', flamer: 'FLAMER' };
const inHand = () => { const a = s && s.ps[me]; return a ? (a.thr[thrSel] ? thrSel : Object.keys(THROW).find(k => a.thr[k])) : undefined; };       // one thing in hand to throw, if there is anything
{
  const w = document.createElement('button'); w.id = 'bWpn'; w.className = 'thr'; w.setAttribute('aria-label', 'Change weapon'); $('thr').appendChild(w);
  press(w, () => {
    const a = s && s.ps[me]; if (!a) return;
    const have = a.guns, next = have[(have.indexOf(a.w) + 1) % have.length];
    if (have.length < 2) { toast('YOU CARRY ONE WEAPON: TAKE ANOTHER FROM THE STASH OR THE BENCH'); sfx('err'); return; }
    if (cmd({ k: 'arm', w: next })) { sfx('build'); toast(WEAPON[next].name); }
  });

  const b = document.createElement('button'); b.id = 'bThr'; b.className = 'thr'; b.setAttribute('aria-label', 'Throw. Hold to change what you throw'); b.innerHTML = `<i class="ic molotov"></i><b>0</b>`; $('thr').appendChild(b);
  const at = e => { const [x, y] = R.toWorld(e.clientX, e.clientY - 44); return { x, y }; };          // a little above the finger, so it can be seen
  let hold = 0;
  const swap = () => {                                 // held still: the next thing there is any of
    hold = 0; if (!aim || aim.moved || !s) return;
    const ks = Object.keys(THROW).filter(k => s.ps[me].thr[k]), cur = inHand(); aim = null; b.classList.remove('hold');
    if (ks.length < 2) { toast(ks.length ? 'NOTHING ELSE TO THROW' : 'NOTHING TO THROW', true); sfx('err'); return; }
    thrSel = ks[(ks.indexOf(cur) + 1) % ks.length]; sfx('tap'); toast(THROW[thrSel].name);
  };
  const drop = () => { clearTimeout(hold); hold = 0; b.classList.remove('hold'); };
  b.addEventListener('pointerdown', e => { unlock(); e.preventDefault(); if (!s || demo) return; if (!inHand()) { sfx('err'); toast('NOTHING TO THROW', true); return; } aim = { t: inHand(), id: e.pointerId, x0: e.clientX, y0: e.clientY, moved: false, x: 0, y: 0 }; b.classList.add('hold'); clearTimeout(hold); hold = setTimeout(swap, 450); try { b.setPointerCapture(e.pointerId); } catch { } });
  b.addEventListener('pointermove', e => { if (!aim || aim.id !== e.pointerId) return; if (!aim.moved && Math.hypot(e.clientX - aim.x0, e.clientY - aim.y0) > 12) { aim.moved = true; drop(); } if (aim.moved) Object.assign(aim, at(e)); });
  b.addEventListener('pointerup', e => {
    drop(); if (!aim || aim.id !== e.pointerId) return;
    const a = s.ps[me], k = aim.t; let { x, y } = aim;
    if (!k || !a.thr[k]) { aim = null; sfx('err'); toast('NOTHING TO THROW', true); return; }
    if (!aim.moved) {                                    // a tap: at the nearest zombie in reach, or a little way ahead
      let best = null, bd = THROW_R;
      for (const z of s.zs) { const d = Math.hypot(z.x - a.x, z.y - a.y); if (d < bd) { bd = d; best = z; } }
      x = best ? best.x : a.x + a.dir * 60; y = best ? best.y : a.y;
    }
    aim = null; if (cmd({ k: 'throw', t: k, x, y })) follow = true;
  });
  for (const t of ['pointercancel', 'lostpointercapture']) b.addEventListener(t, e => { drop(); if (aim && aim.id === e.pointerId) aim = null; });

  const h = document.createElement('button'); h.id = 'bBand'; h.className = 'thr'; h.setAttribute('aria-label', 'Use a bandage'); h.innerHTML = `${ic('band')}<b>0</b>`; $('thr').appendChild(h);
  press(h, () => { if (cmd({ k: 'band' })) sfx('up'); });
}


function tap(cx, cy, kind) {
  if (mine(s)) return;                                 // inside a place everything is done with the sticks
  const [wx, wy] = R.toWorld(cx, cy), tx = Math.floor(wx / T), ty = Math.floor(wy / T), c = s.car;
  if (s.ps[me] && s.ps[me].st === 'down' && !build) { cmd({ k: 'ping', x: wx, y: wy }, true); return; }       // down: all a tap can do is point
  const finger = Math.max(14, 24 * R.cam.dpr / R.cam.sc);                     // a fingertip, in world pixels
  if (panel === 'build') {
    const b = bldAt(s, tx, ty);
    if (b) { sel = b; selBack = 'build'; return open('sel'); }      // what is already built: upgrade, repair, remove
    if (!build) { toast('PICK A CARD FIRST'); return; }
    if (BUILD[build].range && kind !== 'mouse' && !(hover && hover[0] === tx && hover[1] === ty) && !tileFree(s, tx, ty)) { hover = [tx, ty]; toast('THAT IS ITS REACH. TAP AGAIN TO PLACE IT'); return; }      // first its reach, then the tower
    if (cmd({ k: 'build', type: build, x: tx, y: ty })) { if (kind !== 'mouse') hover = null; if (BUILD[build].one) build = ''; refresh(); }
    else if (kind !== 'mouse') hover = [tx, ty];
    return;
  }
  if (R.cam.sc < R.cam.def * .7) {                      // on the map a tap sets the pin, and a tap on the pin takes it away
    const h = within(s, wx, wy), q = h >= 0 && R.known(s.pois[h].tx, s.pois[h].ty) ? s.pois[h] : null;
    if (pin && Math.hypot(pin.x - wx, pin.y - wy) < finger * 1.6) { pin = null; toast('PIN REMOVED'); }
    else { pin = q ? { x: q.x, y: q.y + 14 } : { x: wx, y: wy }; sfx('up'); toast(q ? `PIN: ${POI[q.type].name}` : 'PIN SET. TAP IT AGAIN TO REMOVE'); }
    return;
  }
  let pi = -1, pd = finger + 14;
  pi = within(s, wx, wy); if (pi >= 0 && (!R.known(s.pois[pi].tx, s.pois[pi].ty) || within(s, s.ps[me].x, s.ps[me].y) === pi)) pi = -1;
  if (pi >= 0) {
    const p = s.pois[pi], name = POI[p.type].name;
    if (!p.crates.length && !p.surv) return toast(`${name}: EMPTY UNTIL THE NEXT BOSS FALLS`);
    toast(drive ? `${name}: PARK BY THE DOOR, GET OUT AND WALK IN` : `${name}: THE DOOR IS AT THE BOTTOM. WALK IN`);
    return;
  }
  if (c && c.state !== 'wreck' && Math.hypot(c.x - wx, c.y - wy) < finger) {      // the truck: a tap gets you in, another gets you out
    const a = s.ps[me]; if (!a) return;
    if (c.by === me || c.riders.includes(me)) { if (cmd({ k: 'exit' })) sfx('tap'); return; }
    if (a.st !== 'foot') return;
    if (Math.hypot(c.x - a.x, c.y - a.y) >= 30) { toast('WALK UP TO THE TRUCK TO GET IN'); return; }
    if (c.by >= 0 && c.riders.length >= CAR.seats - 1) { toast('EVERY SEAT IS TAKEN', true); return; }
    if (cmd({ k: 'board' })) { sfx('tap'); if (panel) open(''); }
    return;
  }
  const b = bldAt(s, tx, ty);
  if (!b) for (const [ax, ay] of [[tx, ty], [tx, ty + 1]]) if (s.map[ax + ay * N] === 3) {      // a tree: walk up to it and take an axe to it
    const a = s.ps[me]; if (!a || a.st !== 'foot') return;
    if (Math.hypot(ax * T + 8 - a.x, ay * T + 8 - a.y) > TREE.reach) { toast('WALK UP TO THE TREE TO CHOP IT'); return; }
    chopAt = [ax, ay]; return open('chop');
  }
  if (b && b.type === 'garage' && !b.site) return open(panel === 'garage' ? '' : 'garage');      // the garage has a sheet of its own
  if (b && panel !== 'sel') { sel = b; selBack = ''; return open('sel'); }
  if (!b && Math.abs(wx - HQX) < 16 && Math.abs(wy - HQY) < 16 && panel !== 'camp') return open('camp');
  if (panel) open('');                                 // anywhere else a tap does nothing: the sticks do the walking
}

// ---- the loop ----
function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min(.1, (now - last) / 1000 || 0); last = now; time += dt;
  R.fit(cv);
  if (net === 'guest' && !demo) ease(s, dt * speed, me);
  else if (!paused) {
    slow = Math.max(0, slow - dt);
    acc += dt * speed * (slow > 0 ? .3 : 1);            // the world holds its breath when a boss falls
    let n = 0;
    while (acc >= DT && n++ < 8) { step(s); acc -= DT; events(); if (paused) break; }
    if (acc > DT * 4) acc = 0;                          // a slow phone drops time rather than falling ever further behind
    if (demo && (s.phase === 'over' || s.round > 9)) backdrop();
  }
  if (net === 'host' && !demo && now - lastSnap >= 48) {      // twenty pictures a second, and small ones
    lastSnap = now;
    const full = now - sentFull > 2000; if (full) sentFull = now;
    const m = { k: 's', s: slim(snap(s), sentLast, full), ev: evOut }; evOut = [];
    for (const p of lobby) if (p.conn) p.conn.send(m);
  }
  if (!demo) {
    // somebody chose to keep holding out after the win
    if (net && !$('over').hidden && (s.phase === 'build' || s.phase === 'wave')) { show('over', false); paused = false; }
    if (mine(s) ? panel !== 'in' : panel === 'in') { const was = panel; panel = ''; open(mine(s) ? 'in' : '', true); }      // out of a place: no menu, just the map
    hud();
    if (tick && panel) tick(dt);
    if (panel && (now / 250 | 0) !== ((now - dt * 1000) / 250 | 0)) refresh();
    if (toastT > 0 && (toastT -= dt) <= 0) $('toast').hidden = true;
    if (bannerT > 0 && (bannerT -= dt) <= 0) $('banner').hidden = true;
    const a = s.ps[me];
    const was = drive; drive = !!(a && a.st === 'car' && s.car && s.car.by === me);
    if (drive !== was) { for (const id of hands.keys()) { try { stickEl.releasePointerCapture(id); } catch { } } hands.clear(); keys.clear(); stick.id = null; steer = 0; thrv = 0; pedal.gas = pedal.brake = false; push(0, 0); shift(1); }
    if (s.kind === 'final' && s.phase !== 'build' && s.timer < 7 && !mine(s)) { follow = false; R.cam.x += (HQX - R.cam.x) * Math.min(1, dt * 3); R.cam.y += (HQY - 20 - R.cam.y) * Math.min(1, dt * 3); }   // watch it land
    if (follow && a && a.st !== 'in') { R.cam.x += (a.x - R.cam.x) * Math.min(1, dt * 4); R.cam.y += (a.y - R.cam.y) * Math.min(1, dt * 4); }
    const noStick = !!panel || paused || !a || a.st === 'in' || !$('pause').hidden || !$('over').hidden;
    const inAim = !!mine(s) && panel === 'in' && !paused && $('pause').hidden && $('over').hidden, up = inAim ? Math.round(innerHeight - $('panel').getBoundingClientRect().top + 8) + 'px' : '';      // inside a place both sticks sit just above the panel
    if (noStick && !inAim && (stick.x || stick.y || thrv)) { stick.id = null; hands.clear(); keys.clear(); steer = 0; thrv = 0; pedal.gas = pedal.brake = false; push(0, 0); }
    if (drive && !noStick) {                             // the pedals: the gas winds it up, the brake stops it, and with neither it rolls to a halt
      thrv = pedal.brake ? Math.max(0, thrv - 4 * dt) : pedal.gas ? Math.min(1, thrv + 2.2 * dt) : Math.max(0, thrv - 1.3 * dt);
      stick.x = steer; stick.y = thrv > .16 ? -thrv * gear : 0; if (stick.y) follow = true;
    }
    $('pedals').hidden = !drive || noStick;
    stickEl.hidden = noStick && !inAim; stickEl.style.bottom = up; stickEl.classList.toggle('drive', drive);
    stickEl.style.transform = drive ? `rotate(${steer * 90}deg)` : ''; if (drive) knob.style.transform = '';      // at the wheel, the stick is a steering wheel
    $('acts').hidden = noStick; $('thr').hidden = noStick || !a || a.st === 'car';
    if (aim && (noStick || !a || a.st === 'car')) aim = null;
    const riding = a && a.st === 'car' && !drive && s.ps.filter(q => !q.gone).length > 1;      // riding along: the right stick shoots
    const noAim = inAim ? false : noStick || (a.st !== 'foot' && !riding);
    if (noAim) { if (shoot.x || shoot.y) { shoot.id = null; aimAt(0, 0); } }
    aimEl.hidden = noAim; aimEl.style.bottom = up;
    sendStick(now); sendAim(now);
    if (s.wx === 'storm' && !paused && (nextFlash -= dt) <= 0) { nextFlash = 4 + Math.random() * 7; flash = .22; sfx('thunder'); }
  } else { R.cam.x = HQX; R.cam.y = HQY - 20; }
  flash = Math.max(0, flash - dt);
  const top = demo ? 0 : $('top').offsetHeight, bottom = demo ? 0 : $('bottom').offsetHeight;
  R.cam.top += (top - R.cam.top) * Math.min(1, dt * 10); R.cam.bot += (bottom - R.cam.bot) * Math.min(1, dt * 10);
  R.draw(ctx, s, { dt: paused ? 0 : dt, time, build: demo ? '' : build, hover, hoverOk: !!(hover && build && !tileFree(s, hover[0], hover[1])), sel: demo ? null : sel, drive, flash, top, bottom, aim: aim && aim.moved ? aim : null, shoot: shoot.x || shoot.y ? shoot : null, nome: !!demo, names: net ? names : null, pin: demo ? null : pin });
}

// ---- playing together: one phone hosts and runs the game, up to three more join with its four letters ----
const myName = () => (clean($('name').value, 12) || 'Player');
const nameOf = id => ((players.find(p => p.id === id) || {}).name || 'A FRIEND').toUpperCase();
const COLORS = ['#ffcd75', '#73eff7', '#a7f070', '#ef7d57'];
$('name').value = store.get('name') || '';
$('name').onchange = () => store.set('name', myName());
$('code').oninput = () => { $('code').value = $('code').value.toUpperCase().replace(/[^A-Z]/g, ''); };
const chat = makeChat({
  active: () => !!(conn || room),
  place: { top: 'calc(env(safe-area-inset-top, 0px) + 122px)', right: 'calc(env(safe-area-inset-right, 0px) + 6px)' },
  phrases: ['On it', 'Help at the wall!', 'I will take the truck', 'Need ammo', 'Start?', 'Nice!', 'Thanks', 'Again?'],
  send: text => { if (conn) conn.send({ k: 'chat', text }); else if (room && lobby[0]) said(lobby[0], text); },
});
function said(p, text) {
  text = clean(text);
  if (!text || tooSoon(p)) return;
  const m = { k: 'chat', name: p.name, c: COLORS[p.id % 4], text };
  for (const o of lobby) if (o.conn) o.conn.send(m);
  chat.got(m);
}
function leave() {
  if (conn) { const c = conn; conn = null; c.close(); }
  if (room) { for (const p of lobby) if (p.conn) p.conn.close(); room.close(); room = null; }
  net = ''; lobby = []; players = []; me = 0; started = false; chat.sync();
  $('oAgain').hidden = false;
}
async function host() {
  $('mMsg').textContent = 'Opening a room…';
  let r, c, err;
  for (let k = 0; k < 4 && !r; k++) { c = makeCode(); try { r = await hostRoom(c); } catch (e) { err = e; } }      // a word somebody else is using: try another
  if (!r) { $('mMsg').textContent = 'Could not open a room: ' + (err.message || err.type || err); return; }
  $('mMsg').textContent = '';
  room = r; code = c; net = 'host'; me = 0; started = false; nextId = 1;
  lobby = [{ id: 0, name: myName(), conn: null }];
  room.onconn = c => {
    if (started) { c.ondata = m => { if (m && m.k === 'name') rejoin(c, m); }; return; }      // mid-run: only somebody who was in it gets back in
    if (lobby.length >= 4) { c.send({ k: 'no', why: 'That camp is full.' }); setTimeout(() => c.close(), 300); return; }
    seat(c, nextId++, 'Player');
    sendLobby();
  };
  sendLobby(); show('menu', false); show('lobby', true);
}
// A player's place at the host: what they send is theirs, and when the line drops their survivor waits for them.
function seat(c, id, name) {
  const p = { id, name, conn: c };
  lobby.push(p);
  c.ondata = m => fromPlayer(p, m);
  c.onclose = () => {
    if (!lobby.includes(p)) return;
    lobby = lobby.filter(o => o !== p);
    if (started && s && !demo) { act(s, { k: 'bail' }, p.id); toast(p.name.toUpperCase() + ' DROPPED OUT. THE CODE LETS THEM BACK IN'); }
    sendLobby();
  };
  return p;
}
// Somebody whose phone froze or who left by mistake types the same code again: they get their own survivor back.
function rejoin(c, m) {
  const no = why => { c.send({ k: 'no', why }); setTimeout(() => c.close(), 300); };
  if (!s || demo || s.phase === 'over' || s.phase === 'won') return no('That run is over.');
  const name = clean(m.name, 12) || 'Player', free = id => id > 0 && id < s.np && s.ps[id].gone && !lobby.some(p => p.id === id), ids = s.ps.map(a => a.id);
  let id = m.seat | 0;
  const held = lobby.find(p => p.id === id && p.conn);      // their old line may still look alive to the host: the new one takes its place
  if (id > 0 && id < s.np && held && names[id] === name) { lobby = lobby.filter(o => o !== held); held.conn.close(); }
  else if (!free(id)) id = ids.find(i => free(i) && names[i] === name) ?? ids.find(free) ?? -1;
  if (id < 0) return no('That run has already started.');
  seat(c, id, name); act(s, { k: 'back' }, id);
  c.send({ k: 'start', seed: s.seed, n: s.np, you: id });
  sentFull = -1e9; sendLobby(); toast(name.toUpperCase() + ' IS BACK');
}
function fromPlayer(p, m) {
  if (!m || typeof m !== 'object') return;
  if (m.k === 'name') { p.name = clean(m.name, 12) || 'Player'; sendLobby(); return; }
  if (m.k === 'chat') { said(p, m.text); return; }
  if (m.k === 'c' && started && s && !demo) { const e = act(s, m.c, p.id); if (e) p.conn.send({ k: 'e', msg: e }); }
}
function sendLobby() {
  players = lobby.map(({ id, name }) => ({ id, name })); if (!started) names = []; for (const p of players) names[p.id] = p.name;
  for (const p of lobby) if (p.conn) p.conn.send({ k: 'lobby', players, you: p.id, code });
  if (!started) drawLobby(true);
}
function drawLobby(hosting) {
  $('lCode').textContent = code;
  $('lHint').textContent = hosting ? (players.length < 2 ? 'Share this code. Up to four can hold one camp.' : 'One camp, one truck, one purse. More of you, more of them.') : 'Waiting for the host to start.';
  $('lStart').hidden = !hosting;
  const box = $('lPlayers'); box.textContent = '';
  for (const p of players) {
    const d = document.createElement('div'), dot = document.createElement('i'), w = document.createElement('small');
    dot.style.background = COLORS[p.id % 4]; d.append(dot, p.name); w.textContent = p.id === 0 ? 'host' : p.id === me ? 'you' : ''; d.append(w); box.append(d);
  }
}
function hostStart() {
  const seed = (Math.random() * 2 ** 31) | 0, n = lobby.length;
  started = true;
  for (const p of lobby) if (p.conn) p.conn.send({ k: 'start', seed, n, you: p.id });
  start(seed, n);
}
async function join() {
  const c4 = $('code').value.trim().toUpperCase();
  if (c4.length !== 4) { $('mMsg').textContent = 'Type the 4-letter word from the host.'; return; }
  $('mMsg').textContent = 'Looking for room ' + c4 + '…';
  let c;
  try { c = await joinRoom(c4); } catch (e) { $('mMsg').textContent = e.message || 'Could not join.'; return; }
  $('mMsg').textContent = '';
  conn = c; code = c4; net = 'guest';
  c.ondata = m => {
    if (!m || typeof m !== 'object' || conn !== c) return;
    if (m.k === 'lobby') { me = m.you; players = m.players; names = []; for (const p of players) names[p.id] = clean(p.name, 12); if (demo) { drawLobby(false); show('menu', false); show('lobby', true); } }
    else if (m.k === 'no') { conn = null; c.close(); leave(); show('lobby', false); show('menu', true); $('mMsg').textContent = m.why; }
    else if (m.k === 'chat') chat.got(m);
    else if (m.k === 'start') { me = m.you; store.set('seat', c4 + ':' + m.you); start(m.seed, m.n); }
    else if (m.k === 'e') { toast(String(m.msg).slice(0, 60), true); sfx('err'); }
    else if (m.k === 's' && s && !demo) { apply(s, m.s, me); s.ev = Array.isArray(m.ev) ? m.ev : []; events(); }
  };
  c.onclose = () => { if (conn === c) { conn = null; menu(); $('code').value = c4; $('mMsg').textContent = 'Lost the camp. If the host is still playing, JOIN with ' + c4 + ' again to get your survivor back.'; } };
  const was = (store.get('seat') || '').split(':');
  c.send({ k: 'name', name: myName(), seat: was[0] === c4 ? +was[1] : -1 });
}
click('mHost', host); click('mJoin', join); click('lStart', hostStart);
click('lBack', () => { leave(); show('lobby', false); show('menu', true); });
addEventListener('pagehide', () => { if (conn) conn.close(); if (room) room.close(); });

if (/[?&]debug/.test(location.search)) window.holdout = { get s() { return s; }, get net() { return net; }, act: c => cmd(c, true), cam: R.cam };
menu();
requestAnimationFrame(frame);
