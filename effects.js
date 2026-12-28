// Things that change the cloth itself: creases that stay, water soaking in, fire eating through
'use strict';

// Plastic creases: past a yield angle, part of a fold becomes the new rest angle
function creaseStep(c, P, dt) {
  const { hi, nh, x, ra, raK, pl } = c, y = 1 - .85 * P.crease, k = Math.min(1, dt * 7);
  for (let h = 0; h < nh; h++) { const o = h * 4, t = hingeAngle(x, hi[o], hi[o + 1], hi[o + 2], hi[o + 3], HG, 0) - raK * ra[h] - pl[h], e = Math.abs(t) - y; if (e > 0) pl[h] = Math.max(-2.3, Math.min(2.3, pl[h] + Math.sign(t) * e * k)); }
}
const field = (c, k) => c[k] || (c[k] = new Float32Array(c.cap));

// Wetness: rain and water soak in, it wicks along the threads, drains down and dries in the wind
function wetStep(c, o, w, dt, rain) {
  const W = field(c, 'wet'), { x, sa, sb, n } = c, e = c.s0[1], dry = dt * (.03 + .012 * w.speed); let sum = 0;
  if (o.water) for (let i = 0; i < n; i++) if (x[i * 3 + 1] < o.waterY) W[i] = 1; if (rain) for (let i = 0; i < n; i++) if (Math.random() < .5) W[i] = Math.min(1, W[i] + dt * .34 * rain);
  for (let s = 0; s < e; s++) { const a = sa[s], b = sb[s], up = x[a * 3 + 1] > x[b * 3 + 1] ? 1 : -1, f = ((W[a] - W[b]) * 1.1 + up * .28 * Math.min(1, (up > 0 ? W[a] : W[b]) * 1.4)) * dt; const q = Math.max(-W[b], Math.min(W[a], f)); if (W[a] - q <= 1 && W[b] + q <= 1) { W[a] -= q; W[b] += q; } }
  for (let i = 0; i < n; i++) { W[i] = Math.max(0, W[i] - dry); sum += W[i]; } c.wetSum = sum / n; if (sum === 0 && !rain && !o.water) c.wet = null;
}
// Fire: heat jumps along threads, faster upwards and downwind, chars the cloth, and burnt cells are removed
function fireStep(c, o, w, dt) {
  const H = c.heat, C = c.char, W = c.wet, { x, sa, sb, n, m } = c, e = c.s0[1], [dx, dz] = w.dir(), fuel = .11 / Math.max(.05, c.rho), wd = Math.min(1.2, w.speed * .16); let live = 0, dead = 0;
  for (let s = 0; s < e; s++) for (const [a, b] of [[sa[s], sb[s]], [sb[s], sa[s]]]) {
    if (H[a] < .35 || C[b] > .5 || (W && W[b] > .3)) continue; const p = a * 3, q = b * 3, X = x[q] - x[p], Y = x[q + 1] - x[p + 1], Z = x[q + 2] - x[p + 2], l = Math.sqrt(X * X + Y * Y + Z * Z) || 1; const r = .75 + 1.5 * Math.max(-.35, Y / l) + wd * (X * dx + Z * dz) / l; if (r > 0) H[b] = Math.min(1, H[b] + H[a] * r * dt * (.7 + 1.1 * hash1(b)));
  }
  for (let i = 0; i < n; i++) {
    if (!m[i]) continue; if ((o.water && x[i * 3 + 1] < o.waterY) || (W && W[i] > .55)) H[i] *= Math.exp(-dt * 9); if (H[i] > .35 && C[i] < .6) H[i] = Math.min(1, H[i] + dt); if (H[i] > .12) { C[i] = Math.min(1, C[i] + dt * H[i] * .62 * Math.sqrt(fuel) * (.6 + .8 * hash1(i + 7))); live++; if (C[i] > .78) H[i] = Math.max(.13, H[i] - dt * .55); } if (C[i] >= .985) { H[i] = 0; dead++; }
  }
  if (c.links && c.fireT % 14 === 0) { const L = c.links.length; c.links = c.links.filter(([a, b]) => C[a] < .985 || C[b] < .985); if (c.links.length !== L) { splitRopes(c); c.rebuild(); } }
  c.fireT = (c.fireT || 0) + 1; c.burning = live;
  if (dead && c.fireT % 14 === 0) { const k = c.cells.length; c.cells = c.cells.filter(q => C[q[0]] < .985 || C[q[1]] < .985 || C[q[2]] < .985 || C[q[3]] < .985); if (c.cells.length !== k) { c.torn = true; c.rebuild(); for (let i = 0; i < n; i++) if (!m[i]) for (let d = 0; d < 3; d++) { c.pinA[i * 3 + d] = c.pinB[i * 3 + d] = x[i * 3 + d]; c.v[i * 3 + d] = 0; } } }
}
const hash1 = i => { const s = Math.sin(i * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };
function ignite(c, i, r) { const H = field(c, 'heat'), X = c.x; field(c, 'char'); for (let j = 0; j < c.n; j++) if (c.m[j] && Math.hypot(X[j * 3] - X[i * 3], X[j * 3 + 1] - X[i * 3 + 1], X[j * 3 + 2] - X[i * 3 + 2]) < r) H[j] = Math.max(H[j], .8); }

// Flames, smoke, drips and raindrops, shared by all cloths in the scene
class Sparks {
  constructor() { this.f = []; this.d = []; this.r = []; this.o = [0, 0, 0]; }
  step(sim, dt, focus) {
    const { o, wind: w } = sim, W = this.o;
    for (const c of sim.cloths) {
      if (c.burning) { let tries = Math.min(9, 2 + c.burning * .05); while (tries-- > 0 && this.f.length < 230) { for (let q = 0; q < 30; q++) { const i = (Math.random() * c.n) | 0; if (c.heat[i] > .3 && c.m[i]) { const p = [c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]], sm = Math.random() < .16; this.f.push({ p, v: [c.v[i * 3] * .4, .5, c.v[i * 3 + 2] * .4], a: 0, L: sm ? 1.8 : .4 + Math.random() * .4, s: sm ? .10 : .07 + .10 * Math.random() * c.heat[i], q: Math.random() + (sm ? 10 : 0) }); break; } } } }
      if (c.wet && c.wetSum > .25) for (let k = 0; k < 3; k++) { const i = (Math.random() * c.n) | 0; if (c.wet[i] < .55 || !c.m[i] || this.d.length > 90 || (o.water && c.x[i * 3 + 1] < o.waterY)) continue; let low = true; for (let q = c.vs.p[i]; q < c.vs.p[i + 1]; q++) { const s = c.vs.i[q], j = c.sa[s] === i ? c.sb[s] : c.sa[s]; if (c.x[j * 3 + 1] < c.x[i * 3 + 1] - .004) { low = false; break; } } if (low) this.d.push({ p: [c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]], v: [c.v[i * 3], c.v[i * 3 + 1], c.v[i * 3 + 2]] }); }
    }
    for (const q of this.f) { q.a += dt; w.at3(...q.p, W); const k = Math.min(1, dt * 4); q.v[0] += (W[0] * .55 - q.v[0]) * k; q.v[1] += (1.35 - q.v[1]) * k; q.v[2] += (W[2] * .55 - q.v[2]) * k; for (let d = 0; d < 3; d++) q.p[d] += q.v[d] * dt; } this.f = this.f.filter(q => q.a < q.L);
    const fl = o.water ? o.waterY : 0; for (const q of this.d) { q.v[1] -= 9.81 * dt; for (let d = 0; d < 3; d++) q.p[d] += q.v[d] * dt; } this.d = this.d.filter(q => q.p[1] > fl);
    if (o.rain) { const [dx, dz] = w.dir(), vx = dx * w.speed * .7, vz = dz * w.speed * .7; while (this.r.length < 240 * o.rain) this.r.push({ p: [focus[0] + (Math.random() - .5) * 5, focus[1] + Math.random() * 5 - 1.5, focus[2] + (Math.random() - .5) * 4] }); this.rv = [vx, -7.5, vz]; for (const q of this.r) { for (let d = 0; d < 3; d++) q.p[d] += this.rv[d] * dt; if (q.p[1] < Math.max(fl, focus[1] - 2.2) || Math.abs(q.p[0] - focus[0]) > 4) q.p = [focus[0] + (Math.random() - .5) * 5 - vx * .3, focus[1] + 2.6 + Math.random(), focus[2] + (Math.random() - .5) * 4 - vz * .3]; } if (this.r.length > 240 * o.rain) this.r.length = Math.round(240 * o.rain); } else this.r.length = 0;
  }
}

// Sound made live from what the cloth is doing: wind, snaps of the free edge, rain and crackling
class LabSound {
  constructor() { this.on = false; this.e = 0; this.avg = .3; }
  start() {
    const A = this.a = this.a || new (window.AudioContext || window.webkitAudioContext)(), r = A.sampleRate; A.resume(); if (this.src) { this.on = true; return; }
    const b = this.b = A.createBuffer(1, r * 3, r), d = b.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; this.src = A.createBufferSource(); this.src.buffer = b; this.src.loop = true; const M = this.m = A.createGain(); M.gain.value = .5; M.connect(A.destination);
    const ch = (t, f, q) => { const F = A.createBiquadFilter(), g = A.createGain(); F.type = t; F.frequency.value = f; F.Q.value = q; g.gain.value = 0; this.src.connect(F); F.connect(g); g.connect(M); return [g, F]; }; [this.w, this.wf] = ch('lowpass', 320, .6); [this.c] = ch('bandpass', 650, .9); [this.r] = ch('highpass', 2600, .4); this.src.start(); this.on = true;
  }
  stop() { this.on = false; if (this.a) this.a.suspend(); }
  pop(f, q, g, t) { const A = this.a, s = A.createBufferSource(), F = A.createBiquadFilter(), G = A.createGain(), n = A.currentTime; s.buffer = this.b; F.type = 'bandpass'; F.frequency.value = f; F.Q.value = q; G.gain.setValueAtTime(0, n); G.gain.linearRampToValueAtTime(g, n + .004); G.gain.exponentialRampToValueAtTime(.0008, n + t); s.connect(F); F.connect(G); G.connect(this.m); s.start(n, Math.random() * 2); s.stop(n + t + .02); }
  update(sim, paused) {
    if (!this.on || !this.a) return; const A = this.a, n = A.currentTime, c = sim.cloths[0], U = sim.wind.speed, set = (g, v) => g.gain.setTargetAtTime(paused ? 0 : v, n, .08); set(this.w, .05 * Math.min(1.6, U / 7)); this.wf.frequency.setTargetAtTime(180 + 45 * U, n, .3); set(this.r, .10 * sim.o.rain);
    if (!c || paused) { set(this.c, 0); return; } const m = 40, st = Math.max(1, Math.floor(c.n / m)); if (!this.p || this.p.length !== m * 3) this.p = new Float32Array(m * 3); let a = 0; for (let k = 0; k < m; k++) { const i = ((k * st) % c.n) * 3; for (let d = 0; d < 3; d++) { a += Math.min(40, (c.v[i + d] - this.p[k * 3 + d]) ** 2); this.p[k * 3 + d] = c.v[i + d]; } } a = Math.sqrt(a / m); this.avg += (a - this.avg) * .03;
    const dry = 1 - .6 * (c.wetSum || 0); set(this.c, Math.min(.22, a * .10) * dry); if (a > this.avg * 1.45 && a > .35 && n > (this.t0 || 0)) { this.t0 = n + .07; this.pop(420 + 700 * Math.random() * dry, 1.2, Math.min(.8, a * .32) * dry, .09 + .06 * Math.random()); }
    if (c.burning && Math.random() < Math.min(.5, c.burning / 160)) this.pop(1800 + 2600 * Math.random(), 3, .12 + .3 * Math.random(), .02 + .03 * Math.random());
  }
}
