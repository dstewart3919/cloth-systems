// Scenes, garments, the walking mannequin, and the methods that are not physics solvers at all.
'use strict';
const cone = (ra, rb, look) => ({ t: 'cone', a: [0, 0, 0], b: [0, 0, 0], pa: [0, 0, 0], pb: [0, 0, 0], ra, rb, look: look || 'wood' });
const lerp = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => x < a ? a : x > b ? b : x, smooth = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };

class Mannequin {
  constructor() {
    this.home = 0;
    const S = this.S = {}; const add = (k, ra, rb) => S[k] = cone(ra, rb);
    add('hips', .115, .115); add('belly', .106, .09); add('ribs', .09, .1); add('chest', .1, .1); add('bar', .05, .05); add('neck', .042, .042); add('head', .072, .094);
    for (const s of ['L', 'R']) { add('thigh' + s, .066, .053); add('shin' + s, .054, .037); add('foot' + s, .04, .032); add('arm' + s, .043, .036); add('fore' + s, .035, .027); add('hand' + s, .032, .03); for (const k of ['arm', 'fore', 'hand']) S[k + s].arm = true; }
    this.shapes = Object.values(S); for (const k in S) S[k].k = k; for (const s of this.shapes) { s.ra0 = s.ra; s.rb0 = s.rb; } this.root = [0, 0]; this.dRoot = [0, 0]; this.dYaw = 0; this.g = 1; this.ph = 0; this.yaw = 0; this.tp = 0; this.walk = 1; this.arms = 0; this.pel = { o: [0, .95, 0], y: 0 }; this.che = { o: [0, .95, 0], y: 0 };
    this.pose(0, 'walk'); for (const s of this.shapes) { s.pa = [...s.a]; s.pb = [...s.b]; }
  }
  frame(F, l, o) { const c = Math.cos(F.y), s = Math.sin(F.y); o = o || [0, 0, 0]; o[0] = F.o[0] + c * l[0] + s * l[2]; o[1] = F.o[1] + l[1]; o[2] = F.o[2] - s * l[0] + c * l[2]; return o; }
  girth(g) { this.g = g; for (const k in this.S) { const s = this.S[k], q = /neck|head|hand|foot/.test(k) ? 1 : g; s.ra = s.ra0 * q; s.rb = s.rb0 * q; } }
  pose(dt, move) {
    const S = this.S, r0 = this.root.slice(), y0 = this.yaw; this.dt_ = (this.dt_ || 0) + (move === 'dash' ? dt : 0);
    if (move === 'dash') this.root[0] = this.home + .5 * Math.sin(this.dt_ * 4.6); else this.root[0] += (this.home - this.root[0]) * Math.min(1, dt * 4); for (const s of this.shapes) { s.pa = s.a.slice(); s.pb = s.b.slice(); }
    const wk = move === 'walk' ? 1 : 0, sp = move === 'twirl' ? 1 : 0; this.walk += (wk - this.walk) * Math.min(1, dt * 3); this.arms += ((sp ? .55 : 0) - this.arms) * Math.min(1, dt * 3);
    this.t = (this.t || 0) + dt; this.ph += dt * 5.4 * (.15 + .85 * this.walk); this.spin = (this.spin || 0) + ((sp ? 4.6 * Math.sin(this.t * 1.1) : 0) - (this.spin || 0)) * Math.min(1, dt * 4); this.yaw += dt * this.spin;
    if (!sp) this.yaw += -Math.atan2(Math.sin(this.yaw), Math.cos(this.yaw)) * Math.min(1, dt * 2);
    this.dRoot = [this.root[0] - r0[0], this.root[1] - r0[1]]; this.dYaw = this.yaw - y0; const gz = this.g, [RX, RZ] = this.root;
    const p = this.ph, W = this.walk, br = Math.sin(this.t * 1.7) * .004, A = .42 * W, hipY = this.yaw + .13 * W * Math.sin(p), cheY = this.yaw - .15 * W * Math.sin(p);
    const leg = (q) => { const th = A * Math.sin(q) + .04 * W, kn = .1 * W + .95 * W * Math.pow(Math.max(0, Math.cos(q)), 1.6); return [th, th - kn]; };
    const L = leg(p), R = leg(p + Math.PI), drop = a => .42 * Math.cos(a[0]) + .42 * Math.cos(a[1]); const H = Math.max(drop(L), drop(R)) + .045;
    const P = this.pel; P.o = [RX + .018 * W * Math.sin(p), H + .02, RZ]; P.y = hipY; const C = this.che; C.o = [RX + (P.o[0] - RX) * .4, P.o[1], RZ + .012 * W]; C.y = cheY;
    const set = (k, F, a, b) => { this.frame(F, a, S[k].a); this.frame(F, b, S[k].b); };
    set('hips', P, [-.072, 0, 0], [.072, 0, 0]); set('belly', P, [0, .03, 0], [0, .19, 0]); set('ribs', C, [0, .19, 0], [0, .36, 0]); set('chest', C, [-.05, .37 + br, .004], [.05, .37 + br, .004]); set('bar', C, [-.142, .5 + br, 0], [.142, .5 + br, 0]); set('neck', C, [0, .5, 0], [0, .62, .01]); set('head', C, [0, .67, .02], [0, .765, .005]);
    for (const [s, x, a] of [['L', 1, L], ['R', -1, R]]) {
      const hip = [x * .083, -.02, 0], kn = [x * .087, hip[1] - .42 * Math.cos(a[0]), .42 * Math.sin(a[0])], an = [x * .082, kn[1] - .42 * Math.cos(a[1]), kn[2] + .42 * Math.sin(a[1])], ft = a[1] * .6; const Q = { o: P.o, y: this.yaw + (hipY - this.yaw) * .5 };
      set('thigh' + s, Q, hip, kn); set('shin' + s, Q, kn, an); set('foot' + s, Q, [an[0], an[1] - .015, an[2] - .02], [an[0] + x * .01, an[1] - .02 - .11 * Math.sin(-ft), an[2] + .13 * Math.cos(ft)]);
      const sw = -.5 * W * Math.sin(p + (x < 0 ? Math.PI : 0)), up = lerp(.21 + this.arms, Math.PI / 2, this.tp), sh = [x * (.178 + (gz - 1) * .1), .5 + br, 0], bend = lerp(.35 + .2 * W, .02, this.tp), cy = Math.cos(up), sx = Math.sin(up), s1 = sw * (1 - this.tp);
      const el = [sh[0] + x * .27 * sx, sh[1] - .27 * cy * Math.cos(s1), .27 * cy * Math.sin(s1)], s2 = s1 + bend, wr = [el[0] + x * .24 * sx, el[1] - .24 * cy * Math.cos(s2), el[2] + .24 * cy * Math.sin(s2)], d = [wr[0] - el[0], wr[1] - el[1], wr[2] - el[2]];
      set('arm' + s, C, sh, el); set('fore' + s, C, el, wr); set('hand' + s, C, wr, [wr[0] + d[0] * .32, wr[1] + d[1] * .32, wr[2] + d[2] * .32]);
    }
  }
}

const Build = {};
const wig = (u, v) => .012 * Math.sin(u * 17 + v * 5) + .008 * Math.sin(v * 23 - u * 7);
Build.flag = (o) => {
  const c = new Cloth(), W = o.W, H = o.H, [X, Y, Z] = o.at, sh = o.shape || 'rect';
  const r = (u, v) => { let x = u * W, y = -v * H; if (sh === 'pennant') y = -H * (.5 + (v - .5) * (1 - .82 * u)); if (sh === 'swallow') x = u * (W - .3 * W * (1 - Math.abs(2 * v - 1))); return [x, y, 0]; };
  const g = c.addPanel(o.cols, o.rows, { rest: r, pos: (u, v) => { const q = r(u, v); return [X + q[0] * .97, Y + q[1], Z + .1 * u * Math.sin(u * 7 + v) + wig(u, v)]; }, look: { tex: 'flag' } });
  for (let j = 0; j <= o.rows; j++) c.pin(g.id(0, j)); c.kind = 'flag'; c.tip = g.id(o.cols, o.rows >> 1); c.origin = o.origin || [0, 0, 0]; c.W = W; c.H = H; c.base = o.at; return c;
};
Build.drape = (o) => {
  const c = new Cloth(), n = o.cols, S = 1.75, y = o.over === 'table' ? 1.12 : 1.3;
  c.addPanel(n, n, { rest: (u, v) => [(u - .5) * S, 0, (v - .5) * S], pos: (u, v) => [(u - .5) * S, y + wig(u, v) * .5, (v - .5) * S], look: { tex: 'cloth' } }); c.kind = 'drape'; return c;
};
Build.curtain = (o) => {
  const c = new Cloth(), n = o.cols, m = Math.round(n * .82), W = 2.5, H = 1.95, w = 1.75, Y = 2.3;
  const g = c.addPanel(n, m, { rest: (u, v) => [(u - .5) * W, -v * H, 0], pos: (u, v) => [(u - .5) * w, Y - v * H, .06 * Math.sin(u * Math.PI * 16) + wig(u, v)], look: { tex: 'cloth' } });
  const st = Math.max(2, Math.round(n / 16)); for (let i = 0; i <= n; i += st) c.pin(g.id(i, 0)); if (n % st) c.pin(g.id(n, 0)); c.kind = 'curtain'; return c;
};
// Dress: an open tube of cloth closed by a sewn side seam, fitted to the bust and flaring from the waist
Build.dress = (o, M) => {
  const q0 = o.garment === 'layers' ? .78 : 1, c = new Cloth(), n = Math.round(o.cols * 1.25 * q0), m = Math.round(o.cols * .74 * q0), top = .455, len = .3 + .68, F = M.che, Pf = M.pel, B = o.resize ? o.girth : 1;
  const prof0 = s => s < .3 ? [lerp(.166, .112, smooth(0, .3, s)), lerp(.118, .11, s / .3)] : (() => { const k = s - .3; return [.112 + k * .56, .11 + k * .56]; })();
  const prof = s => { const p = prof0(s), k = 1 + (B - 1) * (1 - smooth(.35, .8, s)); return [p[0] * k, p[1] * k]; };
  const ys = [top], yr = [0]; for (let j = 1; j <= m; j++) { const s = j / m * len, a = prof(s - len / m), b = prof(s), ds = len / m; ys.push(ys[j - 1] - Math.sqrt(Math.max(1e-6, ds * ds - (b[0] - a[0]) ** 2))); }
  const FL = o.flare, full = s => 1 + FL * smooth(.3, len, s); for (let j = 1; j <= m; j++) { const s = j / m * len, a = prof(s - len / m)[0] * full(s - len / m), b = prof(s)[0] * full(s), ds = len / m; yr.push(yr[j - 1] - Math.sqrt(Math.max(ds * ds * .05, ds * ds - (b - a) ** 2))); }
  const local = (u, v, rest) => { const s = v * len, j = Math.round(v * m), a = u * Math.PI * 2, [rx, rz] = prof(s), k = rest ? full(s) : 1 + .1 * smooth(.35, len, s) * Math.cos(a * 9); return [Math.sin(a) * rx * k, rest ? yr[j] : ys[j], Math.cos(a) * rz * k * (rest ? 1 : 1)]; };
  c.loc = []; const g = c.addPanel(n, m, { flat: false, rest: (u, v) => local(u, v, true), pos: (u, v) => { const l = local(u, v, false), s = v * len; c.loc.push([l, smooth(.22, .36, s), s]); return M.frame(s < .3 ? F : Pf, l); }, uv: (u, v) => [u * 3, v], look: { tex: 'dress', layer: 0, out: -1 } }); c.nDress = c.loc.length;
  for (let j = 0; j <= m; j++) c.sew(g.id(0, j), g.id(n, j)); for (let i = 0; i <= n; i++) c.pin(g.id(i, 0)); c.kind = 'dress'; c.noArm = g.id(0, Math.round(.3 / len * m));
  c.afterBuild = () => {
    c.skin = new Float64Array(c.cap * 3); c.skinN = new Float64Array(c.cap * 3); c.maxD = new Float64Array(c.cap).fill(Infinity);
    c.loc.forEach(([, , s], i) => { c.maxD[i] = s < .3 ? .004 + .012 * smooth(0, .3, s) : s < .55 ? .016 + 1.1 * Math.pow((s - .3) / .25, 2.2) * .3 : Infinity; });
  };
  c.follow = () => { const a = [0, 0, 0], b = [0, 0, 0]; c.loc.forEach(([l, w], i) => { M.frame(F, l, a); M.frame(Pf, l, b); const q = i * 3; for (let k = 0; k < 3; k++) { c.skin[q + k] = lerp(a[k], b[k], w); } const cx = lerp(F.o[0], Pf.o[0], w), cz = lerp(F.o[2], Pf.o[2], w), nx = c.skin[q] - cx, nz = c.skin[q + 2] - cz, L = Math.hypot(nx, nz) || 1; c.skinN[q] = nx / L; c.skinN[q + 1] = 0; c.skinN[q + 2] = nz / L; if (c.fixed[i]) for (let k = 0; k < 3; k++) c.pinB[q + k] = c.skin[q + k]; }); };
  return c;
};
Build.cape = (o, M, onto) => {
  const q0 = onto ? .76 : 1, c = onto || new Cloth(), n = Math.round(o.cols * .85 * q0), m = Math.round(o.cols * .95 * q0), L = 1.18, loc = [], v00 = c.P.length / 3, F = M.che, neck = u => { const a = (u - .5) * 3.9; return [.158 * Math.sin(a), .565 - .02 * Math.cos(a) ** 2, -.012 - .078 * Math.cos(a)]; };
  let arc = 0; for (let i = 0; i < 40; i++) { const a = neck(i / 40), b = neck((i + 1) / 40); arc += Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]); }
  const w = v => lerp(arc, 1.5, Math.pow(v, .8)), g = c.addPanel(n, m, { rest: (u, v) => [(u - .5) * w(v), -v * L, 0], pos: (u, v) => { const q = neck(u), k = smooth(0, .25, v), a = (u - .5) * 2.6, l = [lerp(q[0], .33 * Math.sin(a) * (1 + .5 * v), k), q[1] - v * L * .96 - .02 * k, lerp(q[2], -.2 * Math.cos(a) - .06 - .22 * v, k) + .015 * Math.sin(u * 40) * v]; loc.push(l); return M.frame(F, l); }, look: { tex: 'cape', layer: 1, out: 1 } });
  const pins = []; for (let i = 0; i <= n; i++) { const v = g.id(i, 0); c.pin(v); pins.push([v, neck(i / n)]); } if (!onto) c.kind = 'cape'; const f0 = onto && c.follow, a0 = onto && c.afterBuild;
  c.afterBuild = () => { a0 && a0(); if (!c.skin) { c.skin = new Float64Array(c.x); c.skinN = new Float64Array(c.cap * 3); } };
  c.follow = dt => { f0 && f0(dt); const a = [0, 0, 0]; loc.forEach((l, i) => { M.frame(F, l, a); const q = (v00 + i) * 3; for (let k = 0; k < 3; k++) c.skin[q + k] = a[k]; }); for (const [v, l] of pins) { M.frame(F, l, a); for (let k = 0; k < 3; k++) c.pinB[v * 3 + k] = a[k]; } }; return c;
};
// Layered outfit: the cape is layer 1, the dress layer 0, so contact always keeps the cape outside. Springs can tack them together.
Build.layers = (o, M) => {
  const c = Build.dress(o, M); Build.cape(o, M, c); const f = c.afterBuild; c.kind = 'layers';
  c.afterBuild = () => {
    f(); c.layer = [0, 1]; c.vf = []; if (!o.tack) return;
    const p = c.parts[1], cc = p.cols + 1, row = Math.round(p.rows * .4); for (const u of [.36, .5, .64]) { const v = p.v0 + row * cc + Math.round(u * p.cols); let b = 1e9, bt = 0; for (let t = 0; t < c.nt; t++) if (c.partOf[c.tri[t * 3]] === 0) { let d = 0; for (let k = 0; k < 3; k++) d += ((c.x[c.tri[t * 3] * 3 + k] + c.x[c.tri[t * 3 + 1] * 3 + k] + c.x[c.tri[t * 3 + 2] * 3 + k]) / 3 - c.x[v * 3 + k]) ** 2; if (d < b) { b = d; bt = t; } } c.vf.push([v, c.tri[bt * 3], c.tri[bt * 3 + 1], c.tri[bt * 3 + 2], 1 / 3, 1 / 3, .02, 400, 0]); }
  };
  return c;
};
// Cushion: two squares sewn all the way round, held open by its own air volume
Build.cushion = o => {
  const c = new Cloth(), n = Math.round(o.cols * .62), S = .8, y = 1.0, mk = s => c.addPanel(n, n, { rest: (u, v) => [(u - .5) * S * s, 0, (v - .5) * S], pos: (u, v) => [(u - .5) * S * s, y + s * (.012 + .05 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)), (v - .5) * S], look: { tex: 'cloth', out: -1 } }), A = mk(1), B = mk(-1);
  for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) if (i === 0 || j === 0 || i === n || j === n) c.sew(A.id(i, j), B.id(n - i, j)); c.kind = 'cushion'; c.afterBuild = () => { c.vol0 = volumeOf(c) < 0 ? -.2 * S * S * S : .2 * S * S * S; }; return c;
};
// Transfer skin weights: tie every vertex to its nearest one or two bones, so a free garment also gets an animated shape
function bindSkin(c, M, skip = /neck|head/) {
  const inv = (p, y) => { const co = Math.cos(y), s = Math.sin(y); return [co * p[0] - s * p[2], p[1], s * p[0] + co * p[2]]; }, B = [], dir = S => { const d = V3.sub(S.b, S.a), l = V3.len(d); return l > 1e-5 ? d.map(e => e / l) : [0, 1, 0]; };
  for (let i = 0; i < c.n; i++) { const p = [c.x[i * 3], c.x[i * 3 + 1], c.x[i * 3 + 2]], L = M.shapes.filter(s => !skip.test(s.k)).map(s => [sdCone(p[0], p[1], p[2], s, s.a, s.b, NO), s]).sort((a, b) => a[0] - b[0]).slice(0, 2); const w0 = 1 / (.02 + Math.max(0, L[0][0])) ** 3, w1 = 1 / (.02 + Math.max(0, L[1][0])) ** 3; B.push(L.map(([, s], k) => ({ s, w: (k ? w1 : w0) / (w0 + w1), o: inv(V3.sub(p, s.a), M.yaw), d: inv(dir(s), M.yaw) }))); }
  c.bind = B; c.bindFollow = () => { const co = Math.cos(M.yaw), si = Math.sin(M.yaw); for (let i = 0; i < c.n; i++) { const b = B[i]; if (!b) continue; let X = 0, Y = 0, Z = 0; for (const e of b) { const d1 = inv(dir(e.s), M.yaw), d0 = e.d, a = V3.cross(d0, d1), k = V3.dot(d0, d1), q = V3.dot(a, e.o) / (1 + k + 1e-6), r = V3.cross(a, e.o), o0 = e.o[0] * k + r[0] + a[0] * q, o1 = e.o[1] * k + r[1] + a[1] * q, o2 = e.o[2] * k + r[2] + a[2] * q; X += e.w * (e.s.a[0] + co * o0 + si * o2); Y += e.w * (e.s.a[1] + o1); Z += e.w * (e.s.a[2] - si * o0 + co * o2); } c.skin[i * 3] = X; c.skin[i * 3 + 1] = Y; c.skin[i * 3 + 2] = Z; } };
}
const V3 = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], len: a => Math.hypot(a[0], a[1], a[2]), cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]] };
// T-shirt: two flat pieces, front and back, pulled together by seams that shrink to zero length around the body
Build.tshirt = (o, M) => {
  const c = new Cloth(), n = Math.round(o.cols * 1.02) & ~1, W = 1.2, s = W / n, m = Math.round(.70 / s), iL = Math.round(n * .28), js = Math.round(.25 / s), H = m * s, top = M.che.o[1] + .635, nk = Math.round(.115 / s), mid = n / 2;
  const mask = (u, v) => { const i = Math.floor(u * n), j = Math.floor(v * m); return j < js || (i >= iL && i < n - iL); };
  const mk = z => c.addPanel(n, m, { mask, rest: (u, v) => [(u - .5) * W, -v * H, 0], pos: (u, v) => [(u - .5) * W, top - v * H, z], uv: (u, v) => [u, v], look: { tex: 'shirt' } }), A = mk(.165), B = mk(-.165);
  const sew = (i, j) => c.sew(A.id(i, j), B.id(i, j)); for (let i = 0; i <= n; i++) if (Math.abs(i - mid) >= nk) sew(i, 0);
  for (let i = 0; i <= iL; i++) { sew(i, js); sew(n - i, js); } for (let j = js + 1; j <= m; j++) { sew(iL, j); sew(n - iL, j); }
  sewUp(c, M); c.kind = 'tshirt'; return c;
};
Build.scarf = (o, M) => {
  const c = new Cloth(), n = 8, m = Math.round(o.cols * 1.1), F = M.che, top = u => [(u - .5) * .2, .585, -.07 - .015 * Math.cos((u - .5) * 3)];
  const g = c.addPanel(n, m, { rest: (u, v) => [(u - .5) * .22, -v * 1.15, 0], pos: (u, v) => { const q = top(u); return M.frame(F, [q[0], q[1] - v * .95, q[2] - .05 - v * .3]); }, look: { tex: 'cape' } }), pins = []; for (let i = 0; i <= n; i++) { c.pin(g.id(i, 0)); pins.push([g.id(i, 0), top(i / n)]); }
  c.kind = 'scarf'; c.follow = () => { const a = [0, 0, 0]; for (const [v, l] of pins) { M.frame(F, l, a); for (let k = 0; k < 3; k++) c.pinB[v * 3 + k] = a[k]; } }; return c;
};

// Per-solver starting settings, tuned so each one shows itself fairly at 60 steps a second
// On a moving body the same work goes into more, smaller steps, so a limb never jumps past the cloth between two contact checks
const WORN = { hpbd: [6, 2], pd: [6, 4], implicit: [5, 5], xpbd: [5, 5], pbd: [5, 4], verlet: [5, 5], cheb: [4, 7], newton: [3, 7], avbd: [6, 6], vbd: [6, 4] };
const TUNE = { euler: [24, 1], rk4: [10, 1], verlet: [2, 12], pbd: [2, 10], xpbd: [2, 12], small: [16, 1], hpbd: [1, 6], implicit: [2, 12], newton: [1, 20], pd: [2, 10], cheb: [1, 24], vbd: [4, 6], avbd: [4, 6], fem: [14, 1], wave: [1, 1], bones: [1, 1], vat: [1, 1], gpu: [12, 3] };
const CPU = ['euler', 'rk4', 'verlet', 'pbd', 'xpbd', 'small', 'hpbd', 'implicit', 'newton', 'pd', 'cheb', 'vbd', 'avbd', 'fem'];

class Sim {
  constructor() {
    this.wind = new Wind(); this.ease = 1; this.fx = new Sparks(); this.scene = 'flag'; this.cloths = []; this.shapes = []; this.props = []; this.t = 0; this.ball = null; this.wantBall = 0;
    this.o = { solver: 'small', substeps: 16, iters: 1, cols: 36, fabric: 'nylon', stiff: 1, bendK: 1, bend: 'dihedral', limit: 'lra', limitAt: .05, self: 'off', ccd: false, tear: 0, tearOn: false, drag: .15, inner: .06, maxDist: true, edges: true, backstop: false, move: 'walk', over: 'sphere', flagShape: 'rect', garment: 'dress', unsafe: false, weft: .8, weftB: 1, area: 0, buckR: 1, buckK: .1, flat: 1, massMode: 'density', pressure: 0, fill: .8, turb: 1, outer: 1, water: false, waterY: 1.1, waterRho: 1000, drive: 0, driveD: 0, tether: 1, ring: 3, selfMu: .2, thick: .012, untangle: false, tack: true, vLin: 1, vAng: 1, vFict: 0, vMax: 8, tele: 'keep', girth: 1, resize: true, flare: .75, rescue: 5, lsv: 'lsv', knotSpin: false, lod: false, hang: 'curtain', cord: 'ribbons', mixed: true, ropeB: .35, ropeR: 1, crowd: false, crowdM: 'auto', crowdN: 1000, crease: 0, rain: 0, guard: true, lineCols: 2, dens: 1 };
  }
  params(solver) {
    const o = this.o, f = FABRICS[o.fabric], sc = this.scene === 'lineup'; const [ds, di] = TUNE[solver || o.solver];
    const P = { solver: solver || o.solver, substeps: sc ? ds : o.substeps, iters: sc ? di : o.iters, ks: f.ks * o.stiff, kg: f.kg * o.stiff, B: f.B * o.bendK, rho: f.rho * o.dens, mu: f.mu, porous: f.porous, bend: o.bend, limit: sc ? 'none' : this.scene === 'wear' && o.limit === 'lra' ? 'both' : o.limit, limitAt: o.limitAt, self: o.self, ccd: o.ccd, tear: o.tearOn ? o.tear : 0, drag: o.drag, inner: o.inner, maxDist: o.maxDist, backstop: o.backstop, kd: 4e-4, unsafe: o.unsafe, ground: true, skin: .009 };
    if (['wave', 'bones', 'vat', 'gpu'].includes(P.solver)) { P.solver = 'small'; P.substeps = 8; P.iters = 1; }
    if (['pd', 'cheb', 'vbd', 'avbd'].includes(P.solver) && P.bend === 'dihedral') P.bend = 'iso';
    if (P.solver === 'verlet' && P.bend !== 'none') P.bend = 'spring';
    for (const k of ['weft', 'weftB', 'area', 'buckR', 'buckK', 'flat', 'pressure', 'fill', 'turb', 'outer', 'water', 'waterY', 'waterRho', 'drive', 'driveD', 'tether', 'ring', 'selfMu', 'thick', 'untangle', 'rescue', 'crease', 'ropeB', 'edges']) P[k] = o[k];
    if (o.guard && this.ease < 1 && this.scene !== 'lineup') { if (P.substeps > 4) P.substeps = Math.max(4, Math.round(P.substeps * this.ease)); else P.iters = Math.max(4, Math.round(P.iters * this.ease)); }
    P.geo = P.limit === 'geo'; if (this.scene === 'lineup') P.self = 'off'; P.swirl = 0; P.cx = P.cz = 0; const M = this.body; if (M) { P.cx = M.root[0]; P.cz = M.root[1]; P.swirl = o.vFict * M.spin * M.spin; } return P;
  }
  load(scene) {
    if (scene) this.scene = scene; const o = this.o, s = this.scene; this.cloths = []; this.shapes = []; this.props = []; this.body = null; this.ball = null; this.vat = null; this.bones = null; this.tipLog = []; this.t = 0; this.pegs = null; this.fx = new Sparks(); const rho = FABRICS[o.fabric].rho * o.dens;
    const add = (c, solver) => { c.massMode = o.massMode; c.build(rho); c.afterBuild && c.afterBuild(); c.solver = solver; this.cloths.push(c); return c; }; let at = [0, 0, 0], pr = .03, sc = 1;
    if (s === 'flag') { add(Build.flag({ W: 1.8, H: 1.2, cols: o.cols, rows: Math.round(o.cols * .66), at: [.035, 2.75, 0], shape: o.flagShape })); this.props.push({ k: 'pole', p: [0, 0, 0], h: 2.95, r: .026 }); }
    else if (s === 'lineup') {
      const C = o.lineCols, R = Math.ceil(CPU.length / C), dx = 1.26, dy = .94; sc = .55; CPU.forEach((m, k) => { const i = k % C, j = (k / C) | 0, x = (i - C / 2) * dx + .06, y = (R - j) * dy + .1; const c = add(Build.flag({ W: .9, H: .6, cols: 18, rows: 12, at: [x + .015, y, 0], origin: [x, y - 2.7, 0] }), m); c.label = m; c.anchor = [x, y + .1, 0]; });
      for (let i = 0; i < C; i++) this.props.push({ k: 'pole', p: [(i - C / 2) * dx + .06, 0, 0], h: R * dy + .22, r: .013 });
    } else if (objectNow(this)) {
      const k = objectNow(this).make(o); mixWeights(k, o.fabric, o.mixed); const c = add(k); this.props.push(...c.props || []); this.shapes.push(...c.solids || []); if (c.ropes) ropeSetup(c, 1); c.avG = .4; pr = s === 'drape' ? .03 : 0;
      if (c.drop) { const b = this.ball = cone(c.drop.r, c.drop.r, 'clay'); b.a = [...c.drop.p]; b.b = [...b.a]; b.pa = [...b.a]; b.pb = [...b.a]; b.v = [0, 0, 0]; b.M = c.drop.M; this.shapes.push(b); }
    } else if (s === 'drape') {
      add(o.over === 'cushion' ? Build.cushion(o) : Build.drape({ cols: Math.round(o.cols * 1.05), over: o.over })); if (o.over === 'knot') { const k = this.knot = this.knot || makeKnot(); k.mode = o.lsv; k.yaw = k.pyaw = 0; this.shapes.push(k); } else if (o.over === 'cushion') { } else if (o.over === 'table') { this.shapes.push({ t: 'disc', c: [0, .595, 0], R: .52, hh: .15, rr: .02, vis: .025, look: 'wood' }); this.props.push({ k: 'post', p: [0, 0, 0], h: .7, r: .05 }); }
      else { const b = cone(.42, .42, 'clay'); b.a = [0, .46, 0]; b.b = [0, .46, 0]; b.pa = [...b.a]; b.pb = [...b.b]; this.shapes.push(b); }
    }
    else if (s === 'curtain' && o.hang === 'chute') { add(Build.chute(o)); pr = 0; }
    else if (s === 'curtain') { add(Build.curtain({ cols: Math.round(o.cols * 1.05) })); this.props.push({ k: 'rod', p: [-1.05, 2.33, 0], q: [1.05, 2.33, 0], r: .018 }); }
    else { const M = this.body = new Mannequin(); M.girth(o.girth); if (/tshirt|coat|trousers/.test(o.garment)) { M.tp = o.garment === 'trousers' ? 0 : 1; M.walk = 0; } M.pose(0, 'idle'); M.pose(0, 'idle'); this.shapes.push(...M.shapes); add(Build[o.garment](o, M)); at = [0, 1, 0]; pr = .15; }
    this.wind.setup(at, pr, sc); if (this.body) for (const c of this.cloths) if (c.follow) { c.follow(0); c.pinA.set(c.pinB); if (c.skin) c.skinP.set(c.skin); }
    if (!this.body && this.scene !== 'lineup') for (const c of this.cloths) if (this.scene !== 'drape') { c.skin = new Float64Array(c.x0); c.skinP.set(c.skin); }
    this.retune(o.solver, true);
  }
  tuned(m) { return this.scene === 'wear' && WORN[m] || TUNE[m]; }
  retune(m, keep) { const o = this.o; if (o.solver !== m || !keep) { o.solver = m; [o.substeps, o.iters] = this.tuned(m); } this.vat = null; this.bones = null; }
  throwBall() { if (this.ball && this.ball.ra !== .13) { this.shapes.splice(this.shapes.indexOf(this.ball), 1); this.ball = null; } const b = this.ball || cone(.13, .13, 'ball'), side = this.throwSide = -(this.throwSide || 1), T = { flag: [.95, 2.1, 0], lineup: [0, 3, 0], drape: [0, .8, 0], curtain: this.o.hang === 'chute' ? this.focus().map((v, k) => k === 1 ? v + .6 : v) : [(Math.random() - .5) * .8, 1.3, 0], wear: [0, .75, 0], rope: [0, this.o.cord === 'bridge' ? 1.0 : 1.4, 0] }[this.scene]; b.a = [T[0] - .2, T[1] - .25, side * 1.9]; b.b = [...b.a]; b.pa = [...b.a]; b.pb = [...b.a]; b.v = [.6, 2.0, -side * 6.4]; b.M = .28; if (!this.ball) this.shapes.push(b); this.ball = b; }
  step(dt) {
    this.t += dt; const o = this.o, w = this.wind, c0 = this.cloths[0]; w.tick(dt, this.scene === 'lineup' ? null : c0);
    if (this.body) { const M = this.body, ts = c0.sewn && c0.sewT < 3.2; if (c0.sewn) M.tp = 1 - smooth(1.2, 3.2, c0.sewT); M.pose(dt, ts ? 'idle' : o.move); }
    const kn = this.shapes.find(s => s.t === 'mesh'); if (kn) { kn.mode = o.lsv; kn.pyaw = kn.yaw; kn.spin += ((o.knotSpin ? 1.6 : 0) - kn.spin) * Math.min(1, dt * 2); kn.yaw += kn.spin * dt; }
    const b = this.ball; if (b) { b.pa = [...b.a]; b.pb = [...b.a]; b.v[1] -= 9.81 * dt; for (let k = 0; k < 3; k++) b.a[k] += b.v[k] * dt; if (b.a[1] < b.ra) { b.a[1] = b.ra; b.v[1] = Math.abs(b.v[1]) * .45; b.v[0] *= .98; b.v[2] *= .98; } b.b = [...b.a]; if (Math.hypot(b.a[0], b.a[2]) > 6) { this.shapes.splice(this.shapes.indexOf(b), 1); this.ball = null; } }
    const env = { wind: w, shapes: this.shapes, carry: null };
    if (this.body) {                                       // velocity scale: what share of the body's own motion reaches the cloth
      const M = this.body, sp = Math.hypot(...M.dRoot) / dt, l = Math.min(o.vLin, sp > 1e-6 ? o.vMax / sp : 1), an = Math.abs(M.dYaw) / dt, a = Math.min(o.vAng, an > 1e-6 ? o.vMax * 1.5 / an : 1); if (l < 1 || a < 1) env.carry = { x: M.dRoot[0] * (1 - l), z: M.dRoot[1] * (1 - l), a: M.dYaw * (1 - a), cx: M.root[0] - M.dRoot[0], cz: M.root[1] - M.dRoot[1] };
    }
    for (const c of this.cloths) {
      if (this.body && c.avG === undefined) c.avG = 0; if (c.follow) c.follow(dt); if (c.held) for (const [j, d] of c.held) for (let k = 0; k < 3; k++) c.pinB[j * 3 + k] = c.skin[j * 3 + k] + d[k]; c.body = !!this.body; if (c.grab) for (const g of c.grab.v) for (let k = 0; k < 3; k++) c.pinB[g.i * 3 + k] = c.grab.p[k] + g.d[k];
      const t0 = performance.now(), dressing = c.sewn && c.sewT < 1.2 && !c.torn, m = dressing ? 'small' : c.solver || o.solver; const P = this.params(m); P.rho = c.rho; if (dressing) { P.substeps = 14; P.iters = 1; }      // sewn on with the steady method, then handed to the chosen one
     
      const sewing = c.sewn && c.sewT < .75, wg = w.g, ws = w.speed; if (sewing) { w.g = 0; w.speed = 0; }      // no weight or wind until the seams meet
      if (m === 'wave') waveFlag(c, w, this.t); else if (m === 'bones') this.boneStep(c, dt); else if (m === 'vat') this.vatStep(c, P, dt, env); else stepCloth(c, P, dt, env);
      if (sewing) { w.g = wg; w.speed = ws; c.v.fill(0); }
      c.ms = lerp(c.ms || 0, performance.now() - t0, .06); c.P = P;
      if (c.bad() || (P.unsafe && c.stats().max > 5)) { c.x.set(c.x0); c.prev.set(c.x0); c.v.fill(0); if (c.sewn && !c.torn) { c.sewT = 0; c.skin = c.maxD = c.bind = null; } c.blown = (c.blown || 0) + 1; c.blowT = this.t; }
    }
    for (const c of this.cloths) { if (c.label) break; if (o.rain || o.water || c.wet) wetStep(c, o, w, dt, o.rain); if (c.heat) fireStep(c, o, w, dt); } this.fx.step(this, dt, this.focus());
    const c = c0; if (c && c.tip !== undefined) { this.tipLog.push([this.t, c.x[c.tip * 3 + 2]]); if (this.tipLog.length > 300) this.tipLog.shift(); }
  }
  flap() { // flapping frequency and amplitude of the fly end -> Strouhal number
    const L = this.tipLog; if (!L || L.length < 90) return null; let m = 0, lo = 9, hi = -9; for (const q of L) { m += q[1] / L.length; lo = Math.min(lo, q[1]); hi = Math.max(hi, q[1]); } let z = 0, s = 0; const e = (hi - lo) * .08; for (const q of L) { const v = q[1] - m; if (v > e && s <= 0) { if (s < 0) z++; s = 1; } else if (v < -e && s >= 0) { if (s > 0) z++; s = -1; } }
    const T = L[L.length - 1][0] - L[0][0], f = z / 2 / T; return { f, A: hi - lo };
  }
  focus() { const c = this.cloths[0]; if (c && c.load !== undefined) return [c.x[c.load * 3], c.x[c.load * 3 + 1] + 1.15, c.x[c.load * 3 + 2]]; return this.body ? [this.body.root[0], 1, 0] : this.scene === 'flag' ? [.8, 2, 0] : [0, 1.2, 0]; }
  // Teleport: move the body in one frame. keep = cloth comes along, reset = cloth also snaps to its animated shape, none = cloth is left behind
  teleport() {
    const M = this.body; if (!M) return 0; const o = this.o, d = (M.home > 0 ? -1 : 1) * 1.6; M.home += d; M.root[0] += d; const dt0 = M.dRoot; M.pose(0, 'idle'); M.dRoot = dt0; if (o.tele !== 'none') { for (const s of M.shapes) { s.pa = s.a.slice(); s.pb = s.b.slice(); } }
    for (const c of this.cloths) { if (o.tele === 'none') continue; for (let i = 0; i < c.n; i++) for (const A of [c.x, c.prev, c.pinA, c.pinB, c.skinP]) A[i * 3] += d; if (c.follow) c.follow(0); if (o.tele === 'reset' && c.skin) { c.x.set(c.skin); c.prev.set(c.skin); c.v.fill(0); } }
    return d;
  }
  // Simulation LOD: rebuild at another density and copy the moving state across
  relod(cols) {
    const old = this.cloths[0], keep = this.o.cols; if (!old || old.torn || old.grab || this.scene === 'wear' && !/dress|cape|scarf|layers/.test(this.o.garment) || this.scene === 'curtain' && this.o.hang !== 'curtain' || this.scene === 'rope' || this.o.over === 'laundry' && this.scene === 'drape' || old.heat) return; const M = this.body, sh = this.shapes, ball = this.ball, pr = this.props, t = this.t; this.o.cols = cols; const S = this.scene, o = this.o; let c;
    if (S === 'flag') c = Build.flag({ W: 1.8, H: 1.2, cols, rows: Math.round(cols * .66), at: [.035, 2.75, 0], shape: o.flagShape }); else if (S === 'curtain') c = Build.curtain({ cols: Math.round(cols * 1.05) }); else if (S === 'drape') c = o.over === 'cushion' ? Build.cushion(o) : Build.drape({ cols: Math.round(cols * 1.05), over: o.over }); else if (S === 'wear') c = Build[o.garment](o, M); this.o.cols = keep; if (!c) return;
    c.massMode = o.massMode; c.build(old.rho); c.afterBuild && c.afterBuild(); c.solver = old.solver; if (c.follow) c.follow(0); else if (old.skin) { c.skin = new Float64Array(c.x0); }
    c.parts.forEach((p, k) => { const q = old.parts[k]; for (let j = 0; j <= p.rows; j++) for (let i = 0; i <= p.cols; i++) { const v = p.v0 + j * (p.cols + 1) + i, a = i / p.cols * q.cols, b = j / p.rows * q.rows, i0 = Math.min(q.cols - 1, a | 0), j0 = Math.min(q.rows - 1, b | 0), u = a - i0, w = b - j0, id = (x, y) => (q.v0 + y * (q.cols + 1) + x) * 3; for (const N of ['x', 'v']) for (let d = 0; d < 3; d++) { const O = old[N]; c[N][v * 3 + d] = (O[id(i0, j0) + d] * (1 - u) + O[id(i0 + 1, j0) + d] * u) * (1 - w) + (O[id(i0, j0 + 1) + d] * (1 - u) + O[id(i0 + 1, j0 + 1) + d] * u) * w; } } });
    if (!c.follow) for (let i = 0; i < c.n; i++) if (c.fixed[i]) for (let d = 0; d < 3; d++) c.x[i * 3 + d] = c.x0[i * 3 + d]; if (c.follow) c.pinA.set(c.pinB); if (c.skin) c.skinP.set(c.skin); c.prev.set(c.x); c.lodCols = cols; this.cloths = [c]; this.tipLog = [];
  }
  paintFx(c, name, i, r, val) { if (name === 'fire') { if (val) ignite(c, i, Math.max(r, .06)); else if (c.heat) for (let j = 0; j < c.n; j++) if (Math.hypot(c.x[j * 3] - c.x[i * 3], c.x[j * 3 + 1] - c.x[i * 3 + 1], c.x[j * 3 + 2] - c.x[i * 3 + 2]) < r * 1.5) c.heat[j] = 0; } else { const W = field(c, 'wet'); for (let j = 0; j < c.n; j++) if (Math.hypot(c.x[j * 3] - c.x[i * 3], c.x[j * 3 + 1] - c.x[i * 3 + 1], c.x[j * 3 + 2] - c.x[i * 3 + 2]) < r) W[j] = val; } }
  // Weight maps, painted on the cloth: hold, bend, press, drag, drive
  paintMap(c, name, i, r, val) {
    const X = c.x, m = c.maps[name] || (c.maps[name] = new Float64Array(c.cap)); let k = 0; for (let j = 0; j < c.n; j++) if (Math.hypot(X[j * 3] - X[i * 3], X[j * 3 + 1] - X[i * 3 + 1], X[j * 3 + 2] - X[i * 3 + 2]) < r) { m[j] = val; k++; if (name === 'hold') { const was = c.fixed[j]; if (!c.fixedSet.has(j)) { c.fixed[j] = val; c.w[j] = val ? 0 : 1 / c.m[j]; if (val && !was) { for (let d = 0; d < 3; d++) c.pinA[j * 3 + d] = c.pinB[j * 3 + d] = X[j * 3 + d]; c.held = c.held || new Map(); if (c.skin && this.body) c.held.set(j, [0, 1, 2].map(d => X[j * 3 + d] - c.skin[j * 3 + d])); } if (!val && c.held) c.held.delete(j); } } }
    c.mapVer = (c.mapVer || 0) + 1; if (name === 'hold') { c.pinVersion++; c.gTopo = -1; } return k;
  }
  setGrab(c, i, p) { const v = [], X = c.x, r = c.h0 * 1.25; for (let j = 0; j < c.n; j++) { const d = [X[j * 3] - X[i * 3], X[j * 3 + 1] - X[i * 3 + 1], X[j * 3 + 2] - X[i * 3 + 2]]; if (!c.fixed[j] && Math.hypot(...d) < r) { v.push({ i: j, d }); c.w[j] = 0; for (let k = 0; k < 3; k++) c.pinA[j * 3 + k] = c.pinB[j * 3 + k] = X[j * 3 + k]; } } c.grab = { v, p: [...p] }; c.pinVersion++; }
  drop(c) { if (!c.grab) return; for (const g of c.grab.v) if (!c.fixed[g.i]) c.w[g.i] = 1 / c.m[g.i]; c.grab = null; c.pinVersion++; }

  // Follow-the-leader bone chains, with the cloth skinned to them by Catmull-Rom
  boneStep(c, dt) {
    const flag = c.kind === 'flag', p = c.parts[0], C = p.cols, R = p.rows, nb = 8, nc = flag ? 4 : 7, id = (i, j) => p.v0 + j * (C + 1) + i;
    if (!this.bones || this.bones.c !== c) { const B = this.bones = { c, x: [], v: [], r: [], nb, nc }; for (let k = 0; k < nc; k++) for (let b = 0; b < nb; b++) { const a = b / (nb - 1), q = k / (nc - 1), v = flag ? id(Math.round(a * C), Math.round(q * R)) : id(Math.round(q * C), Math.round(a * R)); B.x.push([c.x[v * 3], c.x[v * 3 + 1], c.x[v * 3 + 2]]); B.r.push([c.rest[v * 3], c.rest[v * 3 + 1], c.rest[v * 3 + 2]]); B.v.push([0, 0, 0]); } }
    const B = this.bones, w = [0, 0, 0], D = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]), N = 4, h = dt / N, rho = c.rho;
    for (let s = 0; s < N; s++) {
      for (let k = 0; k < nc; k++) for (let b = 1; b < nb; b++) { const i = k * nb + b, x = B.x[i], v = B.v[i]; this.wind.at3(x[0], x[1], x[2], w); const pr = B.x[i - 1], t = [x[0] - pr[0], x[1] - pr[1], x[2] - pr[2]], L = Math.hypot(...t) || 1, u = [w[0] - v[0], w[1] - v[1], w[2] - v[2]], tu = (u[0] * t[0] + u[1] * t[1] + u[2] * t[2]) / L, sp = Math.hypot(...u), q = .6 * RHO_AIR * sp / rho; for (let d = 0; d < 3; d++) { const n = u[d] - tu * t[d] / L; v[d] += h * (q * n * .9 + q * .1 * u[d]) / (1 + q * h) - (d === 1 ? 9.81 * h : 0); } }
      const old = B.x.map(e => [...e]);
      for (let k = 0; k < nc; k++) { const root = flag ? id(0, Math.round(k / (nc - 1) * R)) : id(Math.round(k / (nc - 1) * C), 0); B.x[k * nb] = [c.pinB[root * 3], c.pinB[root * 3 + 1], c.pinB[root * 3 + 2]]; for (let b = 1; b < nb; b++) { const x = B.x[k * nb + b], v = B.v[k * nb + b]; for (let d = 0; d < 3; d++) x[d] += h * v[d]; } }
      for (let it = 0; it < 4; it++) { for (let k = 0; k + 1 < nc; k++) for (let b = 1; b < nb; b++) { const i = k * nb + b, x = B.x[i], y = B.x[i + nb], L = D(B.r[i], B.r[i + nb]), l = D(x, y) || 1, q = .5 * (l - L) / l; if (l > L || flag) for (let d = 0; d < 3; d++) { const e = (y[d] - x[d]) * q; x[d] += e; y[d] -= e; } } for (let k = 0; k < nc; k++) for (let b = 1; b < nb; b++) { const i = k * nb + b, x = B.x[i], y = B.x[i - 1], L = D(B.r[i], B.r[i - 1]), l = D(x, y) || 1; for (let d = 0; d < 3; d++) x[d] = y[d] + (x[d] - y[d]) * L / l; } }
      for (const S of this.shapes) if (S.t === 'cone') for (let i = 0; i < nb * nc; i++) if (i % nb) { const x = B.x[i], e = sdCone(x[0], x[1], x[2], S, S.a, S.b, NO) - .02; if (e < 0) for (let d = 0; d < 3; d++) x[d] -= e * NO[d]; }
      for (let i = 0; i < nb * nc; i++) for (let d = 0; d < 3; d++) B.v[i][d] = (B.x[i][d] - old[i][d]) / h * .998;
    }
    const cr = (a, b, d, e, t) => .5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t), g = (k, b, d) => { const kk = clamp(k, 0, nc - 1), bb = clamp(b, 0, nb - 1), v = B.x[kk * nb + bb][d]; return k !== kk ? 2 * v - B.x[clamp(2 * kk - k, 0, nc - 1) * nb + bb][d] : b !== bb ? 2 * v - B.x[kk * nb + clamp(2 * bb - b, 0, nb - 1)][d] : v; };
    for (let j = 0; j <= R; j++) for (let i = 0; i <= C; i++) { const a = (flag ? i / C : j / R) * (nb - 1), q = (flag ? j / R : i / C) * (nc - 1), b0 = Math.min(nb - 2, a | 0), k0 = Math.min(nc - 2, q | 0), fa = a - b0, fq = q - k0, v = id(i, j) * 3; for (let d = 0; d < 3; d++) { const r = []; for (let k = -1; k < 3; k++) r.push(cr(g(k0 + k, b0 - 1, d), g(k0 + k, b0, d), g(k0 + k, b0 + 1, d), g(k0 + k, b0 + 2, d), fa)); c.prev[v + d] = c.x[v + d]; c.x[v + d] = cr(...r, fq); c.v[v + d] = (c.x[v + d] - c.prev[v + d]) / dt; } }
  }
  // Vertex animation texture: simulate once, store every vertex of every frame, then play it back on a seamless loop
  vatStep(c, P, dt, env) {
    const N = 210, X = 40; if (!this.vat || this.vat.c !== c) this.vat = { c, f: [], k: 0, warm: 60 }; const V = this.vat, n = c.n * 3;
    if (V.f.length < N + X) { for (let q = 0; q < 5 && V.f.length < N + X; q++) { if (q) this.wind.tick(dt, c); stepCloth(c, P, dt, env); if (V.warm-- <= 0) V.f.push(Float32Array.from(c.x.subarray(0, n))); } V.p = V.f.length / (N + X); if (V.f.length === N + X) { V.bytes = (N * n * 2); } return; }
    V.p = 1; const k = V.k = (V.k + 1) % N, A = V.f[k + X], a = k >= N - X ? (k - (N - X) + 1) / X : 0, B = a ? V.f[k + X - N] : null; for (let i = 0; i < n; i++) c.x[i] = a ? A[i] + (B[i] - A[i]) * a : A[i];
  }
}
// Sum-of-sines flag: no simulation, every vertex is a formula of time
function waveFlag(c, w, t) {
  const { x, rest, n, base: b, W } = c, U = w.speed, dr = Math.atan(26 / (U * U + .5)) * .95, amp = .2 * smooth(.5, 7, U), k = 5.6, om = k * U * .42, cd = Math.cos(dr), sd = Math.sin(dr);
  for (let i = 0; i < n; i++) { const a = i * 3, r = rest[a], y = rest[a + 1], u = r / W, e = amp * Math.pow(u, .8), z = e * (Math.sin(k * r - om * t + y * 1.4) + .35 * Math.sin(k * 1.9 * r - om * 1.63 * t - y * 2.3) + .14 * Math.sin(k * 3.7 * r - om * 2.9 * t + y * 5)), sx = r * (1 - .28 * amp * 5 * .2) + .04 * u * Math.sin(2 * (k * r - om * t)); x[a] = b[0] + sx * cd; x[a + 1] = b[1] + y - sx * sd; x[a + 2] = b[2] + z; }
}
const SUPPORT = { wave: ['flag'], bones: ['flag', 'curtain', 'cape'], vat: ['flag', 'curtain'], gpu: ['flag', 'drape', 'curtain'] };
if (typeof module !== 'undefined') module.exports = { Sim, CPU, TUNE, Mannequin, Build };
