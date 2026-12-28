// Everything that is not a flag or a garment: washing, ribbons, ropes, nets, sails, bunting and more.
// Each entry holds its name, builder, usual fabric, usual wind [speed, direction, gusts] and camera [target, turn, tilt, half width, half height].
'use strict';

// A rope is a chain of points with a real thickness. It bends stiffly, holds its length and is drawn as a twisted tube.
function addRope(c, pts, o) {
  const ids = pts.map(p => typeof p === 'number' ? p : c.addPoint(p, o.mass || .003)), P = c.P, seg = o.seg; for (let i = 1; i < ids.length; i++) c.addLink(ids[i - 1], ids[i], seg || Math.hypot(...[0, 1, 2].map(k => P[ids[i] * 3 + k] - P[ids[i - 1] * 3 + k])) * (o.slack || 1));
  (c.ropes = c.ropes || []).push({ v: ids, r: o.r, col: o.col || [.86, .76, .56], bend: o.bend === undefined ? 1 : o.bend, seg }); return ids;
}
const along = (n, f) => Array.from({ length: n + 1 }, (_, i) => f(i / n));
function ropeSetup(c, scale) { // contact radius for every rope point, and the rest distance to the nearest fixed end
  c.rad = new Float64Array(c.cap); c.radMax = 0; for (const r of c.ropes) for (const v of r.v) { c.rad[v] = Math.max(c.rad[v], r.r * scale); c.radMax = Math.max(c.radMax, c.rad[v]); } for (const b of c.balls || []) { c.rad[b.v] = b.r; c.radMax = Math.max(c.radMax, b.r); } ropeLeash(c);
}
function ropeLeash(c) {
  const len = new Map(); for (const [a, b, l] of c.links || []) { len.set(a * 1e6 + b, l); len.set(b * 1e6 + a, l); } for (const r of c.ropes) { const d = [0]; for (let i = 1; i < r.v.length; i++) d.push(d[i - 1] + (len.get(r.v[i - 1] * 1e6 + r.v[i]) || 0)); r.d = d; }
}
// After a cut or a burn, a rope that lost a link becomes two ropes
function splitRopes(c) {
  if (!c.ropes) return; const has = new Set((c.links || []).flatMap(([a, b]) => [a * 1e6 + b, b * 1e6 + a])), out = []; for (const r of c.ropes) { let run = [r.v[0]]; for (let i = 1; i < r.v.length; i++) { if (has.has(r.v[i - 1] * 1e6 + r.v[i])) run.push(r.v[i]); else { if (run.length > 1) out.push({ ...r, v: run }); run = [r.v[i]]; } } if (run.length > 1) out.push({ ...r, v: run }); } c.ropes = out; ropeLeash(c);
}
function ropePass(c, P) {
  const { x, w, prev, fixed } = c, s0 = .9 * P.ropeB * P.ropeB;
  for (const R of c.ropes) {
    const v = R.v, n = v.length, s = s0 * R.bend;
    if (s > 0) for (let k = 1; k < n - 1; k++) { // pull each point towards the middle of its neighbours
      const i = v[k - 1], j = v[k], l = v[k + 1], W = w[j] + (w[i] + w[l]) * .25; if (!W) continue; const a = i * 3, b = j * 3, d = l * 3, q = s / W;
      for (let e = 0; e < 3; e++) { const D = ((x[a + e] + x[d + e]) / 2 - x[b + e]) * q; x[b + e] += D * w[j]; x[a + e] -= D * w[i] * .5; x[d + e] -= D * w[l] * .5; }
    }
    const f0 = fixed[v[0]], f1 = fixed[v[n - 1]], T = R.d[n - 1]; if (f0 || f1) for (let k = 0; k < n; k++) { // never further from a fixed end than the rope between them
      const i = v[k]; if (!w[i]) continue; const near0 = f0 && (!f1 || R.d[k] < T / 2), p = near0 ? v[0] : v[n - 1], L = (near0 ? R.d[k] : T - R.d[k]) * 1.008, a = i * 3, b = p * 3, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l > L) { const q = L / l; x[a] = x[b] + dx * q; x[a + 1] = x[b + 1] + dy * q; x[a + 2] = x[b + 2] + dz * q; }
    }
  }
  if (!c.ropeSelf) return; const A = c.ropes, rad = c.rad;      // rope against rope: touching beads with friction
  for (let p = 0; p < A.length; p++) for (let q = p; q < A.length; q++) { const U = A[p].v, V = A[q].v; for (let k = 0; k < U.length; k++) { const i = U[k], a = i * 3, X = x[a], Y = x[a + 1], Z = x[a + 2]; for (let l = p === q ? k + 3 : 0; l < V.length; l++) {
    const j = V[l], b = j * 3, D = rad[i] + rad[j], dy = x[b + 1] - Y; if (dy > D || dy < -D) continue; const dx = x[b] - X, dz = x[b + 2] - Z, d2 = dx * dx + dy * dy + dz * dz; if (d2 >= D * D || d2 < 1e-12) continue; const W = w[i] + w[j]; if (!W) continue; const d = Math.sqrt(d2), t = Math.min(D - d, .004) / d / W;
    x[a] -= dx * t * w[i]; x[a + 1] -= dy * t * w[i]; x[a + 2] -= dz * t * w[i]; x[b] += dx * t * w[j]; x[b + 1] += dy * t * w[j]; x[b + 2] += dz * t * w[j];
    for (let e = 0; e < 3; e++) { const m = ((x[a + e] - prev[a + e]) - (x[b + e] - prev[b + e])) * .3 / W; x[a + e] -= m * w[i]; x[b + e] += m * w[j]; }
  } } }
}
function ropeWind(c, w, h) { // drag on a thin cylinder, for every rope point
  const { x, v, f, m, wind } = c, o = [0, 0, 0]; for (const R of c.ropes) { const A = .5 * RHO_AIR * 1.1 * 2 * R.r * .035; for (const i of R.v) { const a = i * 3; if (w.tun) w.at3(x[a], x[a + 1], x[a + 2], o); else { o[0] = wind[a]; o[1] = wind[a + 1]; o[2] = wind[a + 2]; } const ux = o[0] - v[a], uy = o[1] - v[a + 1], uz = o[2] - v[a + 2], k = A * Math.sqrt(ux * ux + uy * uy + uz * uz), s = k / (1 + k * h / m[i]); f[a] += s * ux; f[a + 1] += s * uy; f[a + 2] += s * uz; } }
}

const WHITE = [.93, .91, .85], HEMP = [.80, .66, .43], bar = (p, q, r, look) => ({ k: 'bar', p, q, r, look: look || 'wood' }), stand = (x, y, z, r) => [bar([x, 0, z], [x, y, z], r || .024), { k: 'foot', p: [x, .025, z] }];
// Outlines for laundry, given as a yes or no for each spot on the cloth
const CUTS = { tee: (u, v) => (v < .36 || (u > .21 && u < .79)) && !(v < .09 && Math.abs(u - .5) < .13), vest: (u, v) => (u > .1 && u < .9) && (v > .3 || Math.abs(u - .5) > .17 && u > .17 && u < .83) && true, jeans: (u, v) => v < .3 || Math.abs(u - .5) > .05, sock: (u, v) => u < .52 || v > .7 };
function hung(c, line, x0, o) { // one piece of washing pegged to a line
  const a = o.n || Math.max(4, Math.round(o.w / .045)), b = Math.max(4, Math.round(o.h / (o.w / a))), { X, y, z, ids } = line, wd = v => 1 + (o.flare || 0) * v, g = c.addPanel(a, b, { mask: o.cut && CUTS[o.cut], rest: (u, v) => [(u - .5) * o.w * wd(v), -v * o.h, 0], pos: (u, v) => { const x = x0 + (u - .5) * o.w; return [x0 + (u - .5) * o.w * wd(v), y(x) - v * o.h, z + wig(u, v) * .6]; }, look: { tex: o.tex, fab: o.fab } });
  for (const u of o.pegs) { const i = Math.round(u * a), v = g.id(i, 0), x = x0 + (i / a - .5) * o.w; c.sew(v, ids[Math.round((x / X + 1) / 2 * (ids.length - 1))]); c.pegs.push(v); }
}
function washLine(c, z, X, Y, sag, N) { const y = x => Y - sag * (1 - (x / X) ** 2), L = { X, y, z, ids: addRope(c, along(N, t => { const x = (t * 2 - 1) * X; return [x, y(x), z]; }), { r: .005, mass: .012, col: WHITE, slack: 1.003, bend: .2 }) }; c.pin(L.ids[0]); c.pin(L.ids[N]); return L; }

const OBJECTS = {
  curtain: {
    curtain: { n: 'Curtain' },
    line: { n: 'Washing line', fab: 'cotton', wind: [1.5, 90, .9], cam: [[0, 1.22, -.35], .2, .07, 2.05, 1.3], make(o) {
      const c = new Cloth(); c.pegs = []; const F = washLine(c, 0, 1.55, 1.92, .07, 52), B = washLine(c, -.85, 1.55, 2.12, .08, 52);
      hung(c, F, -1.08, { w: .66, h: .66, tex: 'shirt', cut: 'tee', fab: 'cotton', pegs: [.24, .76] }); hung(c, F, -.24, { w: .48, h: .95, tex: 's_blue', cut: 'jeans', fab: 'denim', pegs: [.05, .95] }); hung(c, F, .28, { w: .17, h: .34, n: 6, tex: 's_red', cut: 'sock', fab: 'knit', pegs: [.18] }); hung(c, F, .52, { w: .17, h: .34, n: 6, tex: 's_yellow', cut: 'sock', fab: 'knit', pegs: [.18] }); hung(c, F, 1.06, { w: .5, h: .74, tex: 'towel', fab: 'terry', pegs: [0, 1] });
      hung(c, B, -.72, { w: 1.1, h: 1.15, tex: 'cloth', n: 20, fab: 'linen', pegs: [0, .35, .65, 1] }); hung(c, B, .3, { w: .46, h: .62, tex: 's_white', cut: 'vest', fab: 'knit', pegs: [.24, .76] }); hung(c, B, .98, { w: .5, h: .72, flare: .7, tex: 's_green', fab: 'satin', pegs: [.05, .95] });
      c.kind = 'line'; c.props = [...stand(-1.55, 2.2, 0), ...stand(1.55, 2.2, 0), ...stand(-1.55, 2.2, -.85), ...stand(1.55, 2.2, -.85)]; return c; } },
    bunting: { n: 'Bunting', fab: 'cotton', wind: [2, 90, .9], cam: [[0, 1.62, -.3], .2, -.02, 1.95, .95], make() {
      const c = new Cloth(), D = ['red', 'yellow', 'blue', 'white', 'green'], row = (z, Y, sag, k0) => { const X = 1.45, N = 48, y = x => Y - sag * (1 - (x / X) ** 2), ids = addRope(c, along(N, t => { const x = (t * 2 - 1) * X; return [x, y(x), z]; }), { r: .006, mass: .008, col: WHITE, slack: 1.002, bend: .2 }); c.pin(ids[0]); c.pin(ids[N]);
        for (let k = 0; k < 9; k++) { const m = 4 + k * 5, x0 = (m / N * 2 - 1) * X, W = 4 / N * 2 * X, g = c.addPanel(4, 6, { rest: (u, v) => [(u - .5) * W * (1 - .9 * v), -v * .33, 0], pos: (u, v) => { const x = x0 + (u - .5) * W * (1 - .9 * v); return [x, y(x0 + (u - .5) * W) - v * .33, z + wig(u + k, v) * .5]; }, look: { tex: 's_' + D[(k + k0) % 5] } }); for (let i = 0; i <= 4; i++) c.sew(g.id(i, 0), ids[m - 2 + i]); } };
      row(0, 1.95, .26, 0); row(-.8, 2.2, .2, 2); c.kind = 'bunting'; c.props = [...stand(-1.45, 2.28, 0), ...stand(1.45, 2.28, 0), ...stand(-1.45, 2.28, -.8), ...stand(1.45, 2.28, -.8)]; return c; } },
    sock: { n: 'Windsock', fab: 'nylon', wind: [6, 0, .6], cam: [[.35, 1.95, 0], .35, .03, 1.02, .85], make(o) {
      const c = new Cloth(), n = Math.round(o.cols * .62), m = Math.round(o.cols * .8), L = 1.35, X = -.32, Y = 2.3, f = (u, v) => { const a = u * 6.28319, r = lerp(.19, .10, v); return [X + v * L, Y + r * Math.cos(a), r * Math.sin(a)]; }, g = c.addPanel(n, m, { flat: false, rest: f, pos: f, look: { tex: 'sock', out: 1 } });
      for (let j = 0; j <= m; j++) c.sew(g.id(0, j), g.id(n, j)); for (let i = 0; i <= n; i++) c.pin(g.id(i, 0)); c.scoop = .75; c.kind = 'sock'; const R = []; for (let i = 0; i < 16; i++) { const a = i / 16 * 6.28319, b = (i + 1) / 16 * 6.28319; R.push(bar([X, Y + .192 * Math.cos(a), .192 * Math.sin(a)], [X, Y + .192 * Math.cos(b), .192 * Math.sin(b)], .008, 'pole')); }
      c.props = [{ k: 'pole', p: [X - .05, 0, 0], h: 2.62, r: .02 }, bar([X - .05, Y, 0], [X, Y + .19, 0], .007, 'pole'), bar([X - .05, Y, 0], [X, Y - .19, 0], .007, 'pole'), ...R]; return c; } },
    sail: { n: 'Sail', sub: 24, fab: 'canvas', wind: [5, 65, .45], cam: [[.05, 1.3, 0], .5, .05, 1.15, 1.5], make(o) {
      const c = new Cloth(), n = Math.round(o.cols * .45), m = Math.round(o.cols * .85), W = 1.55, H = 1.95, wd = v => W * (.17 + .83 * v), g = c.addPanel(n, m, { rest: (u, v) => [u * wd(v) * 1.05, -v * H, 0], pos: (u, v) => [-.76 + u * wd(v), 2.52 - v * H, .10 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI)], look: { tex: 'sail' } });
      for (let j = 0; j <= m; j++) c.pin(g.id(0, j)); c.pin(g.id(n, m)); c.kind = 'sail'; c.props = [bar([-.79, 0, 0], [-.79, 2.68, 0], .026), bar([-.79, .5, 0], [.9, .5, 0], .02), { k: 'foot', p: [-.79, .025, 0] }, bar([.79, .5, 0], [.79, .57, 0], .006, 'pole')]; return c; } },
    hammock: { n: 'Hammock', fab: 'canvas', wind: [1, 90, .6], self: 'off', cam: [[0, .85, 0], .5, .22, 1.85, .95], make(o) {
      const c = new Cloth(), n = Math.round(o.cols * 1.05), m = Math.round(o.cols * .55), L = 1.75, W = .95, sag = u => .95 - .30 * Math.sin(u * Math.PI), g = c.addPanel(n, m, { rest: (u, v) => [(u - .5) * L, 0, (v - .5) * W], pos: (u, v) => [(u - .5) * L * .93, sag(u) + .17 * Math.abs(2 * v - 1) ** 2, (v - .5) * W * .82], look: { tex: 'cloth' } });
      for (const s of [-1, 1]) { const hub = c.addPoint([s * 1.42, 1.42, 0], .02); c.pin(hub); for (let k = 0; k <= 8; k++) { const i = g.id(s < 0 ? 0 : n, Math.round(k / 8 * m)), p = [0, 1, 2].map(e => c.P[i * 3 + e]), q = [s * 1.42, 1.42, 0], M = 5, D = Math.hypot(...p.map((a, d) => a - q[d])) / M * (1.035 - .055 * Math.abs(k / 4 - 1)); addRope(c, [i, ...Array.from({ length: M - 1 }, (_, e) => p.map((a, d) => lerp(a, q[d], (e + 1) / M))), hub], { r: .005, mass: .004, col: WHITE, bend: .1, seg: D }); } }
      c.kind = 'hammock'; c.drop = { p: [.03, .9, 0], r: .19, M: 1.1 }; c.props = [...stand(-1.45, 1.55, 0, .035), ...stand(1.45, 1.55, 0, .035)]; return c; } },
    chute: { n: 'Parachute' }
  },
  rope: {
    ribbons: { n: 'Ribbons', fab: 'satin', wind: [1.9, 80, .9], cam: [[.12, 1.42, .1], .42, .04, 1.45, 1.2], make(o) {
      const c = new Cloth(), D = ['red', 'white', 'blue', 'yellow', 'green', 'red', 'white', 'blue', 'yellow'], L = 1.75, W = .075, m = Math.round(o.cols * 1.1); D.forEach((d, k) => { const x0 = (k - 4) * .235, g = c.addPanel(2, m, { rest: (u, v) => [(u - .5) * W, -v * L, 0], pos: (u, v) => { const t = v * 5 + k; return [x0 + (u - .5) * W * Math.cos(t * .3), 2.27 - v * L * .97, (u - .5) * W * Math.sin(t * .3) + .05 * v * Math.sin(v * 9 + k)]; }, look: { tex: 's_' + d } }); for (let i = 0; i <= 2; i++) c.pin(g.id(i, 0)); }); c.kind = 'ribbons'; c.props = [{ k: 'rod', p: [-1.12, 2.3, 0], q: [1.12, 2.3, 0], r: .018 }]; return c; } },
    wand: { n: 'Ribbon wand', fab: 'silk', wind: [0, 90, .2], cam: [[0, 1.3, 0], .55, .1, 1.55, 1.45], make(o) {
      const c = new Cloth(), m = Math.round(o.cols * 2.6), L = 3.4, W = .07, cx = t => .28 * Math.sin(t * .9), tip = t => { const a = t * 12.5, b = t * 6.5, k = smooth(.4, .6, .5 + .5 * Math.sin(t * .45)); return [cx(t) + lerp(.44 * Math.cos(a), .85 * Math.sin(b), k), 1.74 + .42 * lerp(Math.sin(a), Math.sin(2 * b), k), .3 * Math.cos(t * .9)]; };
      const g = c.addPanel(2, m, { rest: (u, v) => [(u - .5) * W, -v * L, 0], pos: (u, v) => { const q = tip(-v * .85); return [q[0], q[1], q[2] + (u - .5) * W]; }, look: { tex: 's_red' } }); for (let i = 0; i <= 2; i++) c.pin(g.id(i, 0));
      const hand = t => [cx(t) * .8, 1.25, .3 * Math.cos(t * .9)]; c.t = 0; c.stick = { k: 'bar', p: hand(0), q: tip(0), r: .010, look: 'ball' }; c.follow = dt => { c.t += dt; const q = tip(c.t), h = hand(c.t), d = V3.sub(q, h), l = V3.len(d); c.stick.q = q; c.stick.p = q.map((e, k) => e - d[k] / l * .55); for (let i = 0; i <= 2; i++) { const v = g.id(i, 0) * 3; c.pinB[v] = q[0]; c.pinB[v + 1] = q[1]; c.pinB[v + 2] = q[2] + (i / 2 - .5) * W; } }; c.kind = 'wand'; c.props = [c.stick]; return c; } },
    rope: { n: 'Rope', fab: 'burlap', wind: [1, 90, .5], cam: [[-.1, 1.12, 0], .3, .1, 1.75, 1.45], make(o) {
      const c = new Cloth(), r = .017 * o.ropeR, s = .035, m = .0042; let N = 42; const a = addRope(c, along(N, t => [-.72 - t * 1.0, 2.33 - t * 1.05, 0]), { r, mass: m, col: HEMP, seg: s }); c.pin(a[0]); const b = c.addPoint([-1.76, 1.2, 0], 1.6); c.addLink(a[N], b, .13); c.balls = [{ v: b, r: .13, look: 'ball' }]; c.ropes[0].v.push(b);
      N = 84; addRope(c, along(N, t => { const L = N * s, d = t * L, up = L * .53 - .09, A = Math.PI * .062; return d < up ? [.02, 2.35 - (up - d), .062] : d < up + A ? [.02, 2.35 + .062 * Math.sin((d - up) / .062), .062 * Math.cos((d - up) / .062)] : [.02, 2.35 - (d - up - A), -.062]; }), { r, mass: m, col: [.90, .86, .76], seg: s });
      N = 105; addRope(c, along(N, t => { const q = t * N * s / .15; return [.78 + .15 * Math.cos(q), .25 + t * 2.0, .15 * Math.sin(q)]; }), { r, mass: m, col: [.78, .16, .14], seg: s }); c.ropeSelf = true; c.kind = 'rope'; const B = cone(.038, .038, 'wood'); B.a = B.pa = [-1.2, 2.35, 0]; B.b = B.pb = [1.2, 2.35, 0]; c.solids = [B]; c.props = [...stand(-1.2, 2.35, 0, .03), ...stand(1.2, 2.35, 0, .03)]; return c; } },
    net: { n: 'Net', fab: 'burlap', wind: [2, 90, .7], cam: [[0, 1.3, 0], .4, .06, 1.25, 1.1], make(o) {
      const c = new Cloth(), A = 17, B = 15, s = .11, G = []; for (let j = 0; j <= B; j++) for (let i = 0; i <= A; i++) G.push(c.addPoint([(i - A / 2) * s * .985, 2.15 - j * s - .05 * Math.sin(i / A * Math.PI) * (1 - j / B), .01 * Math.sin(i * 1.7 + j)], .004)); const at = (i, j) => G[j * (A + 1) + i], q = (r, col, v) => addRope(c, v, { r: r * o.ropeR, col, seg: s, bend: .15 });
      for (let j = 0; j <= B; j++) q(j === 0 || j === B ? .010 : .0045, j === 0 || j === B ? [.12, .29, .62] : WHITE, Array.from({ length: A + 1 }, (_, i) => at(i, j))); for (let i = 0; i <= A; i++) q(i === 0 || i === A ? .010 : .0045, i === 0 || i === A ? [.12, .29, .62] : WHITE, Array.from({ length: B + 1 }, (_, j) => at(i, j))); for (const i of [0, A]) c.pin(at(i, 0)); for (let i = 3; i < A; i += 4) c.pin(at(i, 0)); c.kind = 'net'; c.props = [{ k: 'rod', p: [-1.02, 2.17, 0], q: [1.02, 2.17, 0], r: .02 }]; return c; } },
    bridge: { n: 'Rope bridge', fab: 'burlap', wind: [1.5, 90, .6], cam: [[0, .98, 0], .62, .2, 2.05, 1.0], make(o) {
      const c = new Cloth(), X = 1.6, N = 36, r = .012 * o.ropeR, S = {}, mk = (y, z, sag, m) => { const v = addRope(c, along(N, t => { const x = (t * 2 - 1) * X; return [x, y - sag * (1 - (x / X) ** 2), z]; }), { r, mass: m, col: HEMP, slack: 1.004 }); c.pin(v[0]); c.pin(v[N]); return v; };
      for (const z of [-1, 1]) { S['d' + z] = mk(1.0, z * .27, .30, .03); S['h' + z] = mk(1.62, z * .36, .26, .012); } c.planks = []; for (let k = 1; k < N; k += 2) { const a = S['d-1'][k], b = S.d1[k]; c.addLink(a, b, .54); c.planks.push([a, b, S['d-1'][k + 1], S['d-1'][k - 1]]); c.extra.forEach(e => { if (e[0] === a || e[0] === b) e[1] = .14; }); }
      for (const z of [-1, 1]) for (let k = 3; k < N; k += 5) addRope(c, [S['d' + z][k], ...[.33, .67].map(t => [0, 1, 2].map(e => lerp(c.P[S['d' + z][k] * 3 + e], c.P[S['h' + z][k] * 3 + e], t))), S['h' + z][k]], { r: r * .6, mass: .004, col: HEMP, bend: .2 }); c.kind = 'bridge'; c.props = [-1, 1].flatMap(s => [-1, 1].flatMap(z => stand(s * X, 1.72, z * .33, .035))); return c; } }
  },
  drape: {
    sphere: { n: 'Ball' }, table: { n: 'Table' }, knot: { n: 'Knot' }, cushion: { n: 'Cushion' },
    laundry: { n: 'Laundry pile', fab: 'terry', wind: [0, 0, .3], self: 'vt', cam: [[0, .22, 0], .6, .5, .95, .75], make() {
      const c = new Cloth(), put = (w, h, y, turn, x, z, tex, fab, cut) => { const a = Math.round(w / .05), b = Math.round(h / .05), C = Math.cos(turn), S = Math.sin(turn); c.addPanel(a, b, { mask: cut && CUTS[cut], rest: (u, v) => [(u - .5) * w, 0, (v - .5) * h], pos: (u, v) => { const p = (u - .5) * w, q = (v - .5) * h, k = tex === 's_white' ? .8 : .52; return [x + (p * C - q * S) * k, y + (tex === 's_white' ? .05 : .11) * Math.sin(p * 13 + turn) * Math.cos(q * 11 + turn), z + (p * S + q * C) * k]; }, look: { tex, fab } }); };
      put(.9, .9, .3, .3, 0, 0, 's_white', 'cotton'); put(.5, .95, .62, 1.1, .08, -.05, 's_blue', 'denim', 'jeans'); put(.72, .7, .94, -.5, -.06, .06, 'shirt', 'cotton', 'tee'); put(.5, .8, 1.26, 2.1, .04, 0, 'towel', 'terry'); put(.42, .42, 1.55, .7, -.04, .03, 's_yellow', 'knit'); c.kind = 'laundry'; return c; } }
  }
};
// Which object is showing, whatever the scene keeps it under
const objectOf = o => ({ curtain: o.hang, rope: o.cord, drape: o.over }), objectNow = sim => { const k = objectOf(sim.o)[sim.scene], g = OBJECTS[sim.scene]; return g && Object.hasOwn(g, k) && g[k].make ? g[k] : null; };

const MOREFAB = {
  satin:  { name: 'Satin',      rho: .11,  ks: 1500, kg: 160, B: 3e-6,  mu: .15, sheen: .15, gloss: 1.2, rough: .24, trans: .16, weave: .15, aniso: .85, porous: .01 },
  chiffon:{ name: 'Chiffon',    rho: .035, ks: 700,  kg: 70,  B: 5e-7,  mu: .2,  sheen: .3,  gloss: .15, rough: .55, trans: .7,  weave: .3,  aniso: 0,   porous: .25, open: .42 },
  tulle:  { name: 'Tulle net',  rho: .02,  ks: 500,  kg: 90,  B: 3e-6,  mu: .3,  sheen: .2,  gloss: .1,  rough: .6,  trans: .5,  weave: 0,   aniso: 0,   porous: .7,  open: .7, pat: 4 },
  linen:  { name: 'Linen',      rho: .19,  ks: 2600, kg: 420, B: 2.4e-5,mu: .5,  sheen: .35, gloss: .08, rough: .85, trans: .28, weave: 1.6, aniso: 0,   porous: .12, pat: 3 },
  knit:   { name: 'Knit',       rho: .32,  ks: 260,  kg: 110, B: 1.2e-5,mu: .6,  sheen: .8,  gloss: .02, rough: .95, trans: .12, weave: 1,   aniso: 0,   porous: .3,  pat: 1 },
  terry:  { name: 'Towelling',  rho: .42,  ks: 1100, kg: 380, B: 2.6e-5,mu: .7,  sheen: 1.0, gloss: 0,   rough: 1,   trans: .04, weave: 1,   aniso: 0,   porous: .1,  pat: 2 },
  burlap: { name: 'Burlap',     rho: .34,  ks: 3200, kg: 500, B: 1e-4,  mu: .7,  sheen: .2,  gloss: .02, rough: 1,   trans: .15, weave: 2,   aniso: 0,   porous: .3,  pat: 3, open: .14 },
  tarp:   { name: 'Tarpaulin',  rho: .20,  ks: 6000, kg: 2600,B: 2e-4,  mu: .3,  sheen: .05, gloss: .8,  rough: .34, trans: .22, weave: .8,  aniso: 0,   porous: 0 },
  foil:   { name: 'Foil',       rho: .05,  ks: 6500, kg: 3800,B: 6e-5,  mu: .2,  sheen: 0,   gloss: 2.4, rough: .2,  trans: 0,   weave: 0,   aniso: 0,   porous: 0, pat: 5 }
};
Object.assign(FABRICS, MOREFAB);
const FABINFO = { nylon: 'Flags, kites, windsocks. Light and springy.', cotton: 'Shirts, sheets, curtains. The everyday middle ground.', silk: 'Scarves, blouses. Thin, slippery, shines along the thread.', denim: 'Jeans, jackets. Heavy with stiff folds.', wool: 'Coats, blankets. Thick and soft with a fuzzy edge.', velvet: 'Stage curtains, evening wear. Heavy, with a bright rim.', canvas: 'Sails, hammocks, tents. Very stiff.', leather: 'Jackets, aprons. Heaviest, folds in big curves.', latex: 'Stretchy sheet. Pull it and let go.', satin: 'Ribbons, linings. Smooth with a strong shine.', chiffon: 'Veils, summer scarves. Almost weightless and see-through.', tulle: 'Tutus, veils. A fine open net that holds its shape.', linen: 'Table linen, summer clothes. Crisp with uneven threads.', knit: 'Jumpers, socks. Stretches and hugs.', terry: 'Towels, bathrobes. Thick loops, no shine.', burlap: 'Sacks, rope wrap. Coarse, open and stiff.', tarp: 'Covers, banners. Stiff plastic that rattles.', foil: 'Emergency blankets. Crinkly and mirror-like.' };
