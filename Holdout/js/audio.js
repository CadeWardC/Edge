// Sound, made on the spot with the Web Audio API: no files. Each effect is a short tone or a burst of noise.
let ac = null, out = null, on = true, buf = null;
const last = {};
export function setSound(v) { on = v; if (out) out.gain.value = v ? .5 : 0; }
// Browsers only let sound start from a tap, so this is called from every button and the first touch.
export function unlock() {
  if (!ac) {
    const A = window.AudioContext || window.webkitAudioContext;
    if (!A) return;
    ac = new A(); out = ac.createGain(); out.gain.value = on ? .5 : 0; out.connect(ac.destination);
    buf = ac.createBuffer(1, ac.sampleRate, ac.sampleRate);
    const d = buf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  }
  if (ac.state === 'suspended') ac.resume().catch(() => { });
}
function tone(type, f0, f1, dur, vol, at = 0) {
  const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + .02);
}
function noise(f0, f1, dur, vol, q = 1, at = 0) {
  const t = ac.currentTime + at, n = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
  n.buffer = buf; n.loop = true; f.type = 'bandpass'; f.Q.value = q;
  f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(30, f1), t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.001, t + dur);
  n.connect(f); f.connect(g); g.connect(out); n.start(t, Math.random() * .5); n.stop(t + dur + .02);
}
// name: [the least time between two of them, what to play]
const SFX = {
  gun: [.07, () => { noise(1800, 500, .07, .28, .8); tone('square', 220, 70, .05, .12); }],
  hq: [.1, () => noise(1400, 500, .06, .16, .8)],
  pistol: [.08, () => { noise(1700, 500, .07, .24, .8); tone('square', 240, 80, .05, .1); }],
  rifle: [.05, () => { noise(2200, 400, .09, .42, .7); tone('square', 180, 55, .07, .2); }],
  crossbow: [.1, () => { tone('triangle', 900, 300, .09, .16); noise(3000, 1500, .05, .08, 2); }],
  shotgun: [.2, () => { noise(700, 60, .34, .8, .4); tone('sine', 130, 34, .3, .5); tone('square', 90, 40, .12, .25); }],
  swing: [.1, () => noise(500, 1800, .1, .16, 1.2)],
  pick: [.04, () => { tone('square', 1047, 1047, .04, .1); tone('square', 1568, 1568, .08, .1, .04); }],
  fire: [.2, () => { noise(400, 1400, .5, .4, .5); tone('sine', 90, 40, .3, .3); }],
  beep: [.2, () => { tone('square', 1400, 1400, .07, .12); tone('square', 1400, 1400, .07, .12, .14); }],
  flare: [.2, () => noise(3000, 800, .5, .2, 1.5)],
  rage: [.5, () => [220, 330, 440, 660].forEach((f, i) => tone('sawtooth', f, f * 1.5, .12, .2, i * .05))],
  sniper: [.1, () => { noise(900, 200, .22, .4, .6); tone('sawtooth', 160, 40, .16, .2); }],
  flame: [.12, () => noise(700, 1600, .16, .12, .5)],
  die: [.06, () => { noise(500, 150, .1, .18, 1.5); tone('sawtooth', 130, 50, .12, .08); }],
  boom: [.1, () => { noise(300, 40, .5, .7, .4); tone('sine', 110, 30, .4, .5); }],
  thud: [.12, () => tone('square', 90, 50, .07, .16)],
  hurt: [.25, () => { tone('sawtooth', 200, 90, .2, .22); tone('square', 80, 50, .2, .2); }],
  build: [.05, () => { tone('square', 180, 120, .06, .2); tone('square', 260, 200, .06, .16, .06); }],
  up: [.05, () => [330, 440, 660].forEach((f, i) => tone('square', f, f, .08, .16, i * .07))],
  coin: [.05, () => { tone('square', 880, 880, .05, .14); tone('square', 1320, 1320, .12, .14, .05); }],
  loot: [.04, () => { tone('triangle', 520, 780, .09, .28); }],
  err: [.15, () => tone('square', 140, 100, .14, .16)],
  tap: [.03, () => tone('square', 500, 400, .03, .08)],
  horn: [.5, () => { tone('sawtooth', 196, 196, .5, .2); tone('sawtooth', 147, 147, .5, .2); tone('sawtooth', 196, 190, .7, .2, .55); }],
  roar: [1, () => { tone('sawtooth', 110, 38, 1.3, .45); noise(260, 70, 1.3, .5, 2); tone('square', 55, 30, 1.3, .3); }],
  clear: [.5, () => [392, 494, 587, 784].forEach((f, i) => tone('square', f, f, .14, .16, i * .1))],
  lose: [1, () => [392, 330, 262, 196, 131].forEach((f, i) => tone('sawtooth', f, f * .97, .3, .2, i * .22))],
  win: [1, () => [392, 523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone('square', f, f, .16, .18, i * .13))],
  thunder: [1, () => noise(200, 40, 1.6, .5, .3)],
  crash: [.2, () => { noise(1200, 200, .16, .35, .7); tone('square', 120, 60, .1, .2); }],
  engine: [.3, () => tone('sawtooth', 70, 95, .25, .07)],
};
export function sfx(name) {
  if (!on || !ac || ac.state !== 'running') return;
  const e = SFX[name]; if (!e) return;
  if (ac.currentTime - (last[name] || -9) < e[0]) return;
  last[name] = ac.currentTime; e[1]();
}
