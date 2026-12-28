// More clothes, and cloth that hangs from real ropes
'use strict';

// Trousers, cut like real ones: each leg is one panel wrapped round and closed by its inseam, and the two are joined by the front and back rise
Build.trousers = (o, M) => {
  const c = new Cloth(), n = Math.round(o.cols * .62) & ~1, m = Math.round(o.cols * .8), top = .135, len = .96, F = M.pel, g = o.resize ? o.girth : 1, G = [];
  const crotch = .285, jc = Math.round(crotch / len * m);
  const pos = (s, u, v, ease) => {
    const y = top - v * len, d = v * len, a = u * Math.PI * 2, b = u * Math.PI, k = smooth(crotch - .13, crotch + .02, d), cx = s * .085;
    const ro = lerp(lerp(.092, .078, smooth(crotch, .6, d)), .098, smooth(.62, len, d)) * g * ease, ri = Math.min(ro, .079), lx = cx - s * (Math.cos(a) > 0 ? ri : ro) * Math.cos(a), lz = ro * Math.sin(a);
    const rx = lerp(.122, .2, smooth(0, .14, d)) * g * ease, rz = lerp(.121, .134, smooth(0, .14, d)) * g * ease, tx = s * rx * Math.sin(b), tz = rz * Math.cos(b); return [lerp(tx, lx, k), y, lerp(tz, lz, k)];
  };
  for (const s of [1, -1]) G.push(c.addPanel(n, m, { flat: false, rest: (u, v) => pos(s, u, v, 1.05), pos: (u, v) => M.frame(F, pos(s, u, v, 1)), uv: (u, v) => [u * 1.5, v], look: { tex: 'shirt', out: s } }));
  const [L, R] = G; for (let j = 0; j <= m; j++) { if (j <= jc) { c.sew(L.id(0, j), R.id(0, j)); c.sew(L.id(n, j), R.id(n, j)); } else { c.sew(L.id(0, j), L.id(n, j)); c.sew(R.id(0, j), R.id(n, j)); } }
  for (const q of G) for (let i = 0; i <= n; i++) c.pin(q.id(i, 0)); c.kind = 'trousers'; const top2 = Math.round(.17 / len * m);
  c.afterBuild = () => { c.skin = new Float64Array(c.x); c.skinN = new Float64Array(c.cap * 3); c.maxD = new Float64Array(c.cap).fill(Infinity); bindSkin(c, M, /neck|head|arm|fore|hand|chest|bar/); c.bindFollow(); c.noArm = c.n; for (let i = 0; i < c.n; i++) { const d = c.g[i * 2 + 1] / m * len; c.maxD[i] = d < .17 ? .004 + .1 * d : d < .4 ? .03 + (d - .17) * .4 : .16; const w = c.uv[i * 2] / 1.5 * Math.PI, s = c.partOf[i] ? -1 : 1; c.skinN[i * 3] = s * Math.sin(w); c.skinN[i * 3 + 2] = Math.cos(w); } };
  c.follow = () => { c.bindFollow(); for (let i = 0; i < c.n; i++) if (c.fixed[i]) for (let k = 0; k < 3; k++) c.pinB[i * 3 + k] = c.skin[i * 3 + k]; }; return c;
};
// Long coat: three flat pieces, back and two fronts, sewn round the body from a T pose and left open down the middle
Build.coat = (o, M) => {
  const c = new Cloth(), n = Math.round(o.cols * .95) & ~1, W = 1.26, s = W / n, m = Math.round(1.12 / s), iL = Math.round(n * .27), js = Math.round(.26 / s), H = m * s, top = M.che.o[1] + .64, nk = Math.round(.1 / s), mid = n / 2;
  const mk = (z, side) => { const mask = (u, v) => { const i = Math.floor(u * n), j = Math.floor(v * m); if (side === 1 && i >= mid || side === 2 && i < mid) return false; return j < js || (i >= iL && i < n - iL); }, fl = (u, v) => (u - .5) * W * (1 + .55 * smooth(.45, 1.1, v * H)); return c.addPanel(n, m, { mask, rest: (u, v) => [fl(u, v), -v * H, 0], pos: (u, v) => [fl(u, v), top - v * H, z + (side ? .02 : -.02) * smooth(.4, 1, v)], uv: (u, v) => [side ? u : u * .35, v], look: { tex: 'coat' } }); };
  const A1 = mk(.17, 1), A2 = mk(.17, 2), B = mk(-.17, 0), fr = i => i < mid ? A1 : A2, sew = (i, j) => c.sew(fr(i).id(i, j), B.id(i, j)); for (let i = 0; i <= n; i++) if (Math.abs(i - mid) >= nk) sew(i, 0);
  for (let i = 0; i <= iL; i++) { sew(i, js); sew(n - i, js); } for (let j = js + 1; j <= m; j++) { sew(iL, j); sew(n - iL, j); }
  sewUp(c, M); c.kind = 'coat'; return c;
};
// Parachute: a flat round canopy, sixteen lines and a basket. It starts closed and the air opens it
Build.chute = o => {
  const c = new Cloth(), n = Math.round(o.cols * .72) & ~1, R = .98, Y = 24, map = (u, v) => { const a = u * 2 - 1, b = v * 2 - 1; return [a * Math.sqrt(1 - b * b / 2) * R, b * Math.sqrt(1 - a * a / 2) * R]; };
  const g = c.addPanel(n, n, { rest: (u, v) => { const p = map(u, v); return [p[0], 0, p[1]]; }, pos: (u, v) => { const p = map(u, v), r = Math.hypot(...p), k = .36 * (1 + .18 * Math.cos(8 * Math.atan2(p[1], p[0]))); return [p[0] * k, Y - r * .92, p[1] * k]; }, look: { tex: 'chute', out: -1 } });
  const load = c.addPoint([0, Y - 2.45, 0], 1.1), rim = []; for (let i = 0; i <= n; i++) for (let j = 0; j <= n; j++) if (i === 0 || j === 0 || i === n || j === n) { const p = map(i / n, j / n); rim.push([Math.atan2(p[1], p[0]), g.id(i, j)]); }
  for (let k = 0; k < 16; k++) { const a = (k + .5) / 16 * 6.2832 - 3.1416; let b = 9, q = 0; for (const [t, v] of rim) { const d = Math.abs(Math.atan2(Math.sin(t - a), Math.cos(t - a))); if (d < b) { b = d; q = v; } } c.addLink(q, load, 1.72); }
  c.load = load; c.loadR = .27; c.kind = 'chute'; return c;
};
// The collar and the top of the shoulders stay close to the body, as a cut neckline does. The hold fades out within a hand's width
function collar(c) {
  c.maxD = new Float64Array(c.cap).fill(Infinity); for (let i = 0; i < c.n; i++) { const r = Math.hypot(Math.max(0, Math.abs(c.rest[i * 3]) - .125), -c.rest[i * 3 + 1]); if (r < .15) c.maxD[i] = .010 + .16 * Math.pow(Math.max(0, r - .025) / .125, 2); }
}
// Shared by the T-shirt and the coat: seams start at their real gap and shrink to nothing
function sewUp(c, M) {
  c.sewT = 0; c.sewn = true; c.afterBuild = () => { c.seam0 = []; for (let k = c.s0[3]; k < c.s0[4]; k++) c.seam0.push(c.sl[k] = Math.hypot(...[0, 1, 2].map(d => c.x[c.sa[k] * 3 + d] - c.x[c.sb[k] * 3 + d]))); };
  c.follow = dt => { c.sewT += dt; if (c.sewT > 1.1 && !c.skin && !c.torn) { c.skin = new Float64Array(c.x); c.skinN = new Float64Array(c.cap * 3); bindSkin(c, M); c.bindFollow(); c.skinP.set(c.skin); collar(c); } if (c.bind) c.bindFollow(); if (c.torn) return; const q = 1 - smooth(0, .7, c.sewT); for (let k = 0; k < c.seam0.length; k++) c.sl[c.s0[3] + k] = c.seam0[k] * q; };
}
