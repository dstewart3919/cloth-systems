// Cloth mesh, constraints and every CPU solver in Cloth Systems.
// Units are SI: metres, kilograms, seconds, newtons.
'use strict';

const T_STRETCH = 0, T_SHEAR = 1, T_BEND = 2, T_SEAM = 3;

const FABRICS = {
  nylon:  { name: 'Nylon flag', rho: .075, ks: 1200, kg: 260, B: 3e-6,  mu: .25, sheen: .25, gloss: .45, rough: .42, trans: .55, weave: 1.0, aniso: 0,  porous: .02 },
  cotton: { name: 'Cotton',     rho: .15,  ks: 1800, kg: 320, B: 1e-5,  mu: .45, sheen: .45, gloss: .08, rough: .85, trans: .32, weave: 1.2, aniso: 0,  porous: .08 },
  silk:   { name: 'Silk',       rho: .065, ks: 1300, kg: 120, B: 1.2e-6,mu: .18, sheen: .25, gloss: .95, rough: .30, trans: .38, weave: .35, aniso: .75, porous: .03 },
  denim:  { name: 'Denim',      rho: .40,  ks: 4200, kg: 1400,B: 7e-5,  mu: .55, sheen: .30, gloss: .06, rough: .9,  trans: .02, weave: 2.4, aniso: 0,  porous: .02 },
  wool:   { name: 'Wool',       rho: .28,  ks: 1400, kg: 420, B: 3e-5,  mu: .6,  sheen: .85, gloss: .02, rough: .95, trans: .10, weave: 2.6, aniso: 0,  porous: .15 },
  velvet: { name: 'Velvet',     rho: .30,  ks: 1700, kg: 500, B: 2.4e-5,mu: .6,  sheen: 1.7, gloss: .03, rough: .8,  trans: .02, weave: .3,  aniso: 0,  porous: .03 },
  canvas: { name: 'Sailcloth',  rho: .33,  ks: 5000, kg: 1800,B: 2.2e-4,mu: .5,  sheen: .2,  gloss: .15, rough: .7,  trans: .14, weave: 1.7, aniso: 0,  porous: .01 },
  leather:{ name: 'Leather',    rho: .80,  ks: 5200, kg: 3000,B: 6e-4,  mu: .6,  sheen: .1,  gloss: .5,  rough: .45, trans: 0,   weave: .15, aniso: 0,  porous: 0 },
  latex:  { name: 'Rubber',     rho: .45,  ks: 70,   kg: 45,  B: 2e-5,  mu: .9,  sheen: .05, gloss: .9,  rough: .25, trans: .25, weave: 0,   aniso: 0,  porous: 0 }
};

// Give each piece the weight of its own fabric, as a multiple of the one picked in the panel
function mixWeights(c, base, on) { c.vrho = null; if (on && c.parts.some(p => p.fab)) { c.vrho = new Float64Array(c.cap || c.P.length / 3).fill(1); for (const p of c.parts) if (p.fab) for (let v = p.v0; v < p.v1; v++) c.vrho[v] = FABRICS[p.fab].rho / FABRICS[base].rho; } }

class Cloth {
  constructor() {
    this.P = []; this.R = []; this.U = []; this.G = [];   // build-time position, rest, uv, grid index
    this.cells = []; this.seams = []; this.parts = [];
    this.fixedSet = new Map();                            // vertex -> pin position function or null
    this.origin = [0, 0, 0];
    this.topo = 0; this.rt = 0; this.sweep = 0; this.noArm = 0; this.pinVersion = 0; this.torn = false; this.maps = {}; this.vf = []; this.massMode = 'density';
  }

  // A panel is a mapped grid. pos/rest/uv take (u,v) in 0..1. mask drops cells.
  addPanel(cols, rows, o) {
    const base = this.P.length / 3, part = this.parts.length;
    const id = new Int32Array((cols + 1) * (rows + 1)).fill(-1);
    const at = (i, j) => j * (cols + 1) + i;
    const keep = [];
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
      if (o.mask && !o.mask((i + .5) / cols, (j + .5) / rows)) continue;
      keep.push([i, j]);
      for (const [a, b] of [[i, j], [i + 1, j], [i + 1, j + 1], [i, j + 1]]) id[at(a, b)] = -2;
    }
    let n = base;
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) if (id[at(i, j)] === -2) {
      const u = i / cols, v = j / rows, p = o.pos(u, v), r = (o.rest || o.pos)(u, v), t = o.uv ? o.uv(u, v) : [u, v];
      this.P.push(p[0], p[1], p[2]); this.R.push(r[0], r[1], r[2]); this.U.push(t[0], t[1]); this.G.push(i, j);
      id[at(i, j)] = n++;
    }
    const c0 = this.cells.length;
    for (const [i, j] of keep) this.cells.push([id[at(i, j)], id[at(i + 1, j)], id[at(i + 1, j + 1)], id[at(i, j + 1)], j & 1, part]);
    this.parts.push(Object.assign({ c0, c1: this.cells.length, v0: base, v1: n, cols, rows, flat: o.flat !== false }, o.look || {}));
    return { id: (i, j) => id[at(i, j)], cols, rows, part };
  }
  // Loose points and links make ropes, cords and hanging loads. They run through the same solvers as the cloth.
  addPoint(p, mass) { const v = this.P.length / 3; this.P.push(...p); this.R.push(...p); this.U.push(0, 0); this.extra = this.extra || []; this.G.push((this.extra.length % 110) * 8 + 1, 1 + this.extra.length); this.extra.push([v, mass]); const l = this.parts[this.parts.length - 1]; if (l && l.cord) l.v1 = v + 1; else this.parts.push({ cord: true, flat: false, v0: v, v1: v + 1, c0: 0, c1: 0, cols: 0, rows: 0 }); return v; }
  addLink(a, b, len) { (this.links = this.links || []).push([a, b, len]); }
  pin(v, fn) { if (v >= 0) this.fixedSet.set(v, fn || null); }
  sew(a, b) { if (a >= 0 && b >= 0 && a !== b) this.seams.push([a, b]); }

  build(rho) {
    const n = this.n = this.P.length / 3, cap = this.cap = Math.ceil(n * 1.7) + 64;
    const F = (k, src) => { const a = new Float64Array(cap * k); if (src) a.set(src); return a; };
    this.x = F(3, this.P); this.rest = F(3, this.R); this.uv = F(2, this.U); this.g = new Int32Array(cap * 2); this.g.set(this.G);
    this.prev = F(3, this.P); this.v = F(3); this.f = F(3); this.wind = F(3); this.xs = F(3); this.tmp = F(3); this.tmp2 = F(3);
    this.x0 = F(3, this.P);
    this.m = F(1); this.w = F(1); this.fixed = new Uint8Array(cap);
    this.pinA = F(3, this.P); this.pinB = F(3, this.P);
    this.partOf = new Int32Array(cap); this.dbg = new Float32Array(cap * 4);
    this.skin = null; this.maxD = null; this.skinN = null; this.skinP = F(3, this.P); this.skinT = F(3, this.P);
    this.parts.forEach((p, k) => { for (let i = p.v0; i < p.v1; i++) this.partOf[i] = k; });
    for (const v of this.fixedSet.keys()) this.fixed[v] = 1;
    this.rho = rho; this.grab = null;
    this.rebuild();
  }

  restDist(a, b) { const r = this.rest; return Math.hypot(r[a * 3] - r[b * 3], r[a * 3 + 1] - r[b * 3 + 1], r[a * 3 + 2] - r[b * 3 + 2]); }

  // Diagonals flip every row, so every inner vertex touches six triangles and gets equal mass and wind.
  // Derive springs, triangles, hinges, masses and orderings from the cell list.
  rebuild() {
    const { cells, cap } = this, R = this.rest, n = this.n;
    const tri = [], triCell = [];
    for (const c of cells) {
      const [a, b, cc, d, f] = c;
      if (f) tri.push(a, b, cc, a, cc, d); else tri.push(a, b, d, b, cc, d);
      triCell.push(c, c);
    }
    const T = this.nt = tri.length / 3; this.tri = Int32Array.from(tri);
    // Triangle rest data: 2D material frame aligned with the weave (warp = grid i direction).
    this.tInv = new Float64Array(T * 4); this.tArea = new Float64Array(T);
    this.m.fill(0);
    const sub = (a, b) => [R[a * 3] - R[b * 3], R[a * 3 + 1] - R[b * 3 + 1], R[a * 3 + 2] - R[b * 3 + 2]];
    const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
    const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
    const unit = a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
    for (let t = 0; t < T; t++) {
      const i0 = tri[t * 3], i1 = tri[t * 3 + 1], i2 = tri[t * 3 + 2], c = triCell[t];
      const e1 = sub(i1, i0), e2 = sub(i2, i0), N = unit(cross(e1, e2));
      let U = sub(c[1], c[0]); const k = dot(U, N); U = unit([U[0] - k * N[0], U[1] - k * N[1], U[2] - k * N[2]]);
      const V = cross(N, U);
      const a = dot(e1, U), b = dot(e2, U), cc = dot(e1, V), d = dot(e2, V), det = (a * d - b * cc) || 1e-12;
      this.tInv[t * 4] = d / det; this.tInv[t * 4 + 1] = -b / det; this.tInv[t * 4 + 2] = -cc / det; this.tInv[t * 4 + 3] = a / det;
      const A = this.tArea[t] = Math.abs(det) / 2;
      for (const i of [i0, i1, i2]) this.m[i] += A * (this.vrho ? this.rho * (this.vrho[i] || 1) : this.rho) / 3;
    }
    if (this.massMode !== 'density') { let M = 0; for (let i = 0; i < n; i++) M += this.m[i]; for (let i = 0; i < n; i++) this.m[i] = M / n; }
    if (this.extra) for (const [v, q] of this.extra) this.m[v] = q;
    // Springs
    const seen = new Set(), S = [[], [], [], []];
    const add = (a, b, type, len) => { const k = a < b ? a * cap + b : b * cap + a; if (a === b || seen.has(k) || !this.m[a] || !this.m[b]) return; seen.add(k); S[type].push(a, b, len === undefined ? this.restDist(a, b) : len); };
    for (const c of cells) { add(c[0], c[1], 0); add(c[1], c[2], 0); add(c[3], c[2], 0); add(c[0], c[3], 0); }
    const G = this.g; this.nThread = S[0].length / 3; if (this.links) for (const [a, b, l] of this.links) add(a, b, 0, l);
    for (const c of cells) { add(c[0], c[2], 1); add(c[1], c[3], 1); }
    // Skip-one flexion springs: walk across every shared cell side
    const side = new Map(), sk = (a, b) => a < b ? a * cap + b : b * cap + a;
    for (const c of cells) for (let e = 0; e < 4; e++) {
      const a = c[e], b = c[(e + 1) & 3], p = c[(e + 3) & 3], q = c[(e + 2) & 3], k = sk(a, b), o = side.get(k);
      if (!o) side.set(k, [a, p, b, q]);
      else { const pa = o[0] === a ? o[1] : o[3], pb = o[0] === a ? o[3] : o[1]; add(p, pa, 2); add(q, pb, 2); }
    }
    for (const s of this.seams) add(s[0], s[1], 3, s[2] || 0);
    const all = S[0].concat(S[1], S[2], S[3]), ns = this.ns = all.length / 3;
    this.twin = new Int32Array(cap).fill(-1); for (const [a, b] of this.seams) { this.twin[a] = b; this.twin[b] = a; }
    this.s0 = [0, S[0].length / 3, (S[0].length + S[1].length) / 3, (S[0].length + S[1].length + S[2].length) / 3, ns];
    this.sa = new Int32Array(ns); this.sb = new Int32Array(ns); this.sl = new Float64Array(ns); this.st = new Uint8Array(ns);
    for (let s = 0; s < ns; s++) { this.sa[s] = all[s * 3]; this.sb[s] = all[s * 3 + 1]; this.sl[s] = all[s * 3 + 2]; }
    for (let k = 0; k < 4; k++) for (let s = this.s0[k]; s < this.s0[k + 1]; s++) this.st[s] = k;
    this.sdir = new Uint8Array(ns); for (let s = 0; s < this.s0[1]; s++) this.sdir[s] = G[this.sa[s] * 2] === G[this.sb[s] * 2] ? 1 : 0;      // 0 warp, 1 weft
    this.sk = new Float64Array(ns); this.lam = new Float64Array(ns); this.avL = new Float64Array(ns); this.avK = new Float64Array(ns);
    // Hinges: triangle pairs sharing an edge -> (edge0, edge1, opposite0, opposite1)
    const em = new Map(), H = [];
    for (let t = 0; t < T; t++) for (let e = 0; e < 3; e++) {
      const a = tri[t * 3 + e], b = tri[t * 3 + (e + 1) % 3], o = tri[t * 3 + (e + 2) % 3], k = sk(a, b), q = em.get(k);
      if (!q) em.set(k, [a, b, o]); else { H.push(q[0], q[1], q[2], o); q[3] = o; }
    }
    const nh = this.nh = H.length / 4, oh = this.hi, op = this.pl; this.hi = Int32Array.from(H); this.pl = new Float64Array(nh);
    if (op && op.some(v => v)) { const M = new Map(); for (let h = 0; h < op.length; h++) if (op[h]) M.set(sk(oh[h * 4], oh[h * 4 + 1]), op[h]); for (let h = 0; h < nh; h++) this.pl[h] = M.get(sk(H[h * 4], H[h * 4 + 1])) || 0; }
    this.hK = new Float64Array(nh * 4); this.hc = new Float64Array(nh); this.hd = new Float64Array(nh); this.lamH = new Float64Array(nh);
    this.hg = new Float64Array(nh * 12); this.hth = new Float64Array(nh);
    this.hc0 = new Float64Array(nh); this.hd0 = new Float64Array(nh); this.hs = new Float64Array(nh).fill(1); this.hdir = new Uint8Array(nh); this.ra = new Float64Array(nh); this.raK = this.raK || 0;
    const EL = [...em.values()], ne = this.ne = EL.length; this.ed = new Int32Array(ne * 4); EL.forEach((e, i) => { this.ed[i * 4] = e[0]; this.ed[i * 4 + 1] = e[1]; this.ed[i * 4 + 2] = e[2]; this.ed[i * 4 + 3] = e[3] === undefined ? -1 : e[3]; });
    const cot = (a, b) => dot(a, b) / (Math.hypot(...cross(a, b)) || 1e-12);
    for (let h = 0; h < nh; h++) {
      const [a, b, c, d] = H.slice(h * 4, h * 4 + 4);
      const e0 = sub(b, a), e1 = sub(c, a), e2 = sub(d, a), e3 = sub(c, b), e4 = sub(d, b), me = [-e0[0], -e0[1], -e0[2]];
      const c01 = cot(e0, e1), c02 = cot(e0, e2), c03 = cot(me, e3), c04 = cot(me, e4);
      const A = (Math.hypot(...cross(e0, e1)) + Math.hypot(...cross(e0, e2))) / 2;
      this.hK.set([c03 + c04, c01 + c02, -c01 - c03, -c02 - c04], h * 4);
      this.hc[h] = 3 / A;                        // quadratic (isometric) bending weight, times B
      this.hd[h] = 3 * dot(e0, e0) / A;          // dihedral weight, times B
      this.hc0[h] = this.hc[h]; this.hd0[h] = this.hd[h]; const gi = G[a * 2] !== G[b * 2], gj = G[a * 2 + 1] !== G[b * 2 + 1]; this.hdir[h] = gi && gj ? 2 : gi ? 1 : 0; this.ra[h] = hingeAngle(this.x0, a, b, c, d, HG, 0);
    }
    // Vertex -> spring / hinge lists, and a greedy colouring for Vertex Block Descent
    this.vs = this.csr(n, ns, [this.sa, this.sb]);
    const hc = [0, 1, 2, 3].map(k => Int32Array.from({ length: nh }, (_, h) => H[h * 4 + k]));
    this.vh = this.csr(n, nh, hc);
    this.color = new Int32Array(cap).fill(-1); let nc = 0; const used = new Int32Array(64).fill(-1);
    for (let i = 0; i < n; i++) {
      const mark = j => { if (j !== i && this.color[j] >= 0) used[this.color[j]] = i; };
      for (let q = this.vs.p[i]; q < this.vs.p[i + 1]; q++) { const s = this.vs.i[q]; mark(this.sa[s]); mark(this.sb[s]); }
      for (let q = this.vh.p[i]; q < this.vh.p[i + 1]; q++) { const h = this.vh.i[q]; for (let k = 0; k < 4; k++) mark(H[h * 4 + k]); }
      let c = 0; while (used[c] === i) c++; this.color[i] = c; nc = Math.max(nc, c + 1);
    }
    this.nColors = nc;
    this.order = Int32Array.from({ length: n }, (_, i) => i).sort((a, b) => this.color[a] - this.color[b] || a - b);
    for (let i = 0; i < n; i++) this.w[i] = this.fixed[i] || !this.m[i] ? 0 : 1 / this.m[i];
    if (this.grab) for (const g of this.grab.v) this.w[g.i] = 0;
    // Mean spacing of the weave, used for contact thickness
    let L = 0; for (let s = 0; s < this.nThread; s++) L += this.sl[s]; this.h0 = L / Math.max(1, this.nThread) || this.h0 || (this.links && this.links[0] ? this.links[0][2] : .05);
    this.buildTethers(); this.levels = null; this.chol = null; this.topo++;
  }

  csr(n, m, cols) {
    const p = new Int32Array(n + 1); for (const c of cols) for (let k = 0; k < m; k++) p[c[k] + 1]++;
    for (let i = 0; i < n; i++) p[i + 1] += p[i];
    const o = p.slice(), idx = new Int32Array(p[n]);
    for (let k = 0; k < m; k++) for (const c of cols) idx[o[c[k]]++] = k;
    return { p, i: idx };
  }

  // Long Range Attachments: nearest pinned point and the rest distance to it (flat panels only)
  buildTethers() {
    this.tTo = null; if (this.torn) return;
    const pins = [...this.fixedSet.keys()].filter(v => this.fixed[v]); if (!pins.length) return;
    this.tTo = new Int32Array(this.cap).fill(-1); this.tL = new Float64Array(this.cap);
    for (let i = 0; i < this.n; i++) {
      if (this.fixed[i] || !this.parts[this.partOf[i]].flat) continue; let b = 1e9, q = -1;
      for (const p of pins) if (this.partOf[p] === this.partOf[i]) { const d = this.restDist(i, p); if (d < b) { b = d; q = p; } }
      this.tTo[i] = q; this.tL[i] = b;
    }
  }

  // Coarse levels for hierarchical PBD: every 2^k-th grid point, long constraints, bilinear prolongation
  buildLevels() {
    const L = [], n = this.n, G = this.g, map = new Map(), key = (p, i, j) => p * 1e6 + i * 1000 + j;
    for (let v = 0; v < n; v++) map.set(key(this.partOf[v], G[v * 2], G[v * 2 + 1]), v);
    if (!this.torn) for (const st of [8, 4, 2]) {
      const sp = [], wi = new Int32Array(n * 4).fill(-1), ww = new Float64Array(n * 4);
      const coarse = v => G[v * 2] % st === 0 && G[v * 2 + 1] % st === 0;
      for (let v = 0; v < n; v++) {
        const p = this.partOf[v], i = G[v * 2], j = G[v * 2 + 1];
        if (coarse(v)) for (const [a, b] of [[st, 0], [0, st], [st, st], [st, -st]]) { const q = map.get(key(p, i + a, j + b)); if (q !== undefined && (st === 2 || this.parts[p].flat) && map.has(key(p, i + a / 2, j + b / 2)) && map.has(key(p, i + a, j)) && map.has(key(p, i, j + b))) sp.push(v, q, this.restDist(v, q)); }
        const i0 = i - i % st, j0 = j - j % st, fu = (i % st) / st, fv = (j % st) / st; let s = 0;
        [[i0, j0, (1 - fu) * (1 - fv)], [i0 + st, j0, fu * (1 - fv)], [i0, j0 + st, (1 - fu) * fv], [i0 + st, j0 + st, fu * fv]].forEach(([a, b, w], k) => {
          const q = map.get(key(p, a, b)); if (q !== undefined && w > 0) { wi[v * 4 + k] = q; ww[v * 4 + k] = w; s += w; }
        });
        if (s > 0) for (let k = 0; k < 4; k++) ww[v * 4 + k] /= s;
      }
      if (sp.length) L.push({ sp, wi, ww });
    }
    this.levels = L;
  }

  // Split a vertex by the plane through it with normal d. Cells on the positive side get a copy.
  split(v, d) {
    if (this.n >= this.cap - 1) return false;
    const X = this.rest, near = this.cells.filter(c => c[0] === v || c[1] === v || c[2] === v || c[3] === v);
    if (near.length < 2) return false;
    const x = this.x, pos = [], neg = [];
    for (const c of near) {
      let s = 0; for (let k = 0; k < 3; k++) s += ((x[c[0] * 3 + k] + x[c[1] * 3 + k] + x[c[2] * 3 + k] + x[c[3] * 3 + k]) / 4 - x[v * 3 + k]) * d[k];
      (s > 0 ? pos : neg).push(c);
    }
    if (!pos.length || !neg.length) return false;
    const q = this.n++;
    for (const A of [this.x, this.prev, this.v, this.rest, this.x0, this.skinP, this.skinT, this.wind, this.xs, this.pinA, this.pinB]) for (let k = 0; k < 3; k++) A[q * 3 + k] = A[v * 3 + k];
    for (const A of [this.uv, this.g]) for (let k = 0; k < 2; k++) A[q * 2 + k] = A[v * 2 + k];
    if (this.skin) for (let k = 0; k < 3; k++) this.skin[q * 3 + k] = this.skin[v * 3 + k];
    if (this.maxD) this.maxD[q] = Infinity;
    if (this.skinN) for (let k = 0; k < 3; k++) this.skinN[q * 3 + k] = this.skinN[v * 3 + k]; for (const k in this.maps) this.maps[k][q] = this.maps[k][v]; for (const k of ['heat', 'char', 'wet']) if (this[k]) this[k][q] = this[k][v];
    this.partOf[q] = this.partOf[v]; this.fixed[q] = 0;
    for (const c of pos) for (let k = 0; k < 4; k++) if (c[k] === v) c[k] = q;
    this.torn = true; this.dirty = true; this.rt++;
    return true;
  }
  tear(limit) {
    const { sa, sb, sl, x } = this, bad = [];
    for (let s = 0; s < this.nThread; s++) {
      const a = sa[s] * 3, b = sb[s] * 3, l = Math.hypot(x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]);
      if (l > sl[s] * (1 + limit)) bad.push([l / sl[s], s]);
    }
    if (!bad.length) return 0;
    bad.sort((p, q) => q[0] - p[0]); let k = 0;
    for (const [, s] of bad.slice(0, 10)) {
      const a = sa[s], b = sb[s], d = [x[b * 3] - x[a * 3], x[b * 3 + 1] - x[a * 3 + 1], x[b * 3 + 2] - x[a * 3 + 2]], m = [-d[0], -d[1], -d[2]];
      if (this.split(a, d) || this.split(b, m)) k++;
    }
    if (k) this.rebuild();
    return k;
  }

  stats() {
    let mx = 0, sum = 0, c = 0; const { sa, sb, sl, x } = this;
    for (let s = 0; s < this.s0[1]; s++) {
      const a = sa[s] * 3, b = sb[s] * 3, e = Math.hypot(x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]) / sl[s] - 1;
      sum += Math.abs(e); c++; if (e > mx) mx = e;
    }
    return { mean: sum / c, max: mx };
  }
  bad() { const x = this.x; for (let i = 0; i < this.n * 3; i += 7) if (!(Math.abs(x[i]) < 200)) return true; return false; }
}

// ---------------------------------------------------------------- shared maths

// Signed dihedral angle and its gradient (Bridson 2003 / Grinspun 2003). Writes 12 numbers to g at o.
function hingeAngle(x, a, b, c, d, g, o) {
  a *= 3; b *= 3; c *= 3; d *= 3;
  const ex = x[b] - x[a], ey = x[b + 1] - x[a + 1], ez = x[b + 2] - x[a + 2], el = Math.sqrt(ex * ex + ey * ey + ez * ez);
  const ax = x[c] - x[a], ay = x[c + 1] - x[a + 1], az = x[c + 2] - x[a + 2], bx = x[c] - x[b], by = x[c + 1] - x[b + 1], bz = x[c + 2] - x[b + 2];
  const cx = x[d] - x[a], cy = x[d + 1] - x[a + 1], cz = x[d + 2] - x[a + 2], dx = x[d] - x[b], dy = x[d + 1] - x[b + 1], dz = x[d + 2] - x[b + 2];
  const n1x = ay * bz - az * by, n1y = az * bx - ax * bz, n1z = ax * by - ay * bx;      // (c-a)x(c-b)
  const n2x = dy * cz - dz * cy, n2y = dz * cx - dx * cz, n2z = dx * cy - dy * cx;      // (d-b)x(d-a)
  const q1 = n1x * n1x + n1y * n1y + n1z * n1z, q2 = n2x * n2x + n2y * n2y + n2z * n2z;
  if (q1 < 1e-18 || q2 < 1e-18 || el < 1e-9) { for (let k = 0; k < 12; k++) g[o + k] = 0; return 0; }
  const co = n1x * n2x + n1y * n2y + n1z * n2z, sx = n1y * n2z - n1z * n2y, sy = n1z * n2x - n1x * n2z, sz = n1x * n2y - n1y * n2x;
  const th = -Math.atan2((sx * ex + sy * ey + sz * ez) / el, co);
  const p = el / q1, q = el / q2;
  const t1 = (bx * ex + by * ey + bz * ez) / el / q1, t2 = (dx * ex + dy * ey + dz * ez) / el / q2;
  const t3 = -(ax * ex + ay * ey + az * ez) / el / q1, t4 = -(cx * ex + cy * ey + cz * ez) / el / q2;
  g[o] = t1 * n1x + t2 * n2x; g[o + 1] = t1 * n1y + t2 * n2y; g[o + 2] = t1 * n1z + t2 * n2z;
  g[o + 3] = t3 * n1x + t4 * n2x; g[o + 4] = t3 * n1y + t4 * n2y; g[o + 5] = t3 * n1z + t4 * n2z;
  g[o + 6] = p * n1x; g[o + 7] = p * n1y; g[o + 8] = p * n1z;
  g[o + 9] = q * n2x; g[o + 10] = q * n2y; g[o + 11] = q * n2z;
  return th;
}

const Solve = {};
const HG = new Float64Array(12);

function setStiffness(c, P) {
  const k = [P.ks, P.kg, P.bend === 'spring' ? P.B * 160 / (c.h0 * c.h0) : 0, Math.max(P.ks, 800)];
  for (let s = 0; s < c.ns; s++) c.sk[s] = k[c.st[s]] * (c.sdir[s] ? P.weft : 1);
  hingeWeights(c, P);
}

function predict(c, h) {
  const { x, v, f, w, prev, pinA, pinB, n } = c, al = c.subT; c.sweep = -1;   // always start forward: flipping between steps pumps energy in
  for (let i = 0; i < n; i++) {
    const j = i * 3; prev[j] = x[j]; prev[j + 1] = x[j + 1]; prev[j + 2] = x[j + 2];
    if (w[i] === 0) { for (let k = 0; k < 3; k++) { x[j + k] = pinA[j + k] + (pinB[j + k] - pinA[j + k]) * al; v[j + k] = (x[j + k] - prev[j + k]) / h; } }
    else { const q = h * w[i]; for (let k = 0; k < 3; k++) { v[j + k] += f[j + k] * q; x[j + k] += v[j + k] * h; } }
  }
}
function velFromPos(c, h) { const { x, v, prev } = c, n = c.n * 3, q = 1 / h; for (let i = 0; i < n; i++) v[i] = (x[i] - prev[i]) * q; }

// Elastic forces of springs + bending. scale limits stiffness per element for explicit stability.
function elastic(c, P, x, v, F, lim) {
  const { sa, sb, sl, sk, ns, m, w } = c, kd = P.kd;
  let capd = 0, tot = 0;
  for (let s = 0; s < ns; s++) {
    let k = sk[s]; if (k === 0) continue;
    const ia = sa[s], ib = sb[s], a = ia * 3, b = ib * 3;
    if (lim) { const q = lim * Math.min(w[ia] ? m[ia] : 1e9, w[ib] ? m[ib] : 1e9); tot++; if (k > q) { k = q; capd++; } }
    const dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l < 1e-9) continue;
    const nx = dx / l, ny = dy / l, nz = dz / l;
    const rv = (v[b] - v[a]) * nx + (v[b + 1] - v[a + 1]) * ny + (v[b + 2] - v[a + 2]) * nz;
    const q = k * (l - sl[s]) + k * kd * rv;
    F[a] += q * nx; F[a + 1] += q * ny; F[a + 2] += q * nz; F[b] -= q * nx; F[b + 1] -= q * ny; F[b + 2] -= q * nz;
  }
  if (P.bend === 'iso' || P.bend === 'dihedral') bendForce(c, P, x, F, lim);
  c.limited = tot ? capd / tot : 0;
}
function bendForce(c, P, x, F, lim) {
  const { hi, hK, hc, hd, nh, m } = c;
  for (let h = 0; h < nh; h++) {
    const o = h * 4, a = hi[o], b = hi[o + 1], p = hi[o + 2], q = hi[o + 3];
    if (P.bend === 'dihedral') {
      const th = hingeAngle(x, a, b, p, q, HG, 0) - c.raK * c.ra[h] - c.pl[h]; let k = P.B * hd[h] * th;
      if (lim) { const g2 = HG[6] ** 2 + HG[7] ** 2 + HG[8] ** 2, mm = Math.min(m[p], m[q]); const kk = P.B * hd[h], mx = lim * .2 * mm / (g2 + 1e-9); if (kk > mx) k = mx * th; }
      for (let j = 0; j < 4; j++) { const i = hi[o + j] * 3; F[i] -= k * HG[j * 3]; F[i + 1] -= k * HG[j * 3 + 1]; F[i + 2] -= k * HG[j * 3 + 2]; }
    } else {
      let k = P.B * hc[h]; const K0 = hK[o], K1 = hK[o + 1], K2 = hK[o + 2], K3 = hK[o + 3];
      if (lim) k = Math.min(k, lim * .25 * Math.min(m[a], m[b], m[p], m[q]) / (K0 * K0 + K1 * K1 + K2 * K2 + K3 * K3));
      for (let d = 0; d < 3; d++) {
        const S = k * (K0 * x[a * 3 + d] + K1 * x[b * 3 + d] + K2 * x[p * 3 + d] + K3 * x[q * 3 + d]);
        F[a * 3 + d] -= K0 * S; F[b * 3 + d] -= K1 * S; F[p * 3 + d] -= K2 * S; F[q * 3 + d] -= K3 * S;
      }
    }
  }
}

// ---------------------------------------------------------------- 1. symplectic Euler mass-spring
Solve.euler = (c, P, h) => {
  const { x, v, f, w, n } = c, F = c.tmp; F.set(f);
  elastic(c, P, x, v, F, P.unsafe ? 0 : .13 / (h * h));
  for (let i = 0; i < n * 3; i++) f[i] = F[i];
  predict(c, h);
};
// ---------------------------------------------------------------- 2. Runge-Kutta 4 mass-spring
Solve.rk4 = (c, P, h) => {
  const { x, v, f, w, n } = c, N = n * 3, lim = P.unsafe ? 0 : .3 / (h * h);
  const R = c.rk && c.rk.n === c.cap ? c.rk : (c.rk = { n: c.cap, x: new Float64Array(c.cap * 3), v: new Float64Array(c.cap * 3), F: new Float64Array(c.cap * 3), sx: new Float64Array(c.cap * 3), sv: new Float64Array(c.cap * 3) });
  R.sx.fill(0); R.sv.fill(0);
  const st = [0, .5, .5, 1], wt = [1, 2, 2, 1];
  c.prev.set(x);
  for (let s = 0; s < 4; s++) {
    for (let i = 0; i < N; i++) {
      const q = w[(i / 3) | 0] ? 1 : 0;
      if (s === 0) { R.x[i] = x[i]; R.v[i] = v[i]; }
      else { const a = st[s] * h; const nv = v[i] + a * R.F[i] * q; R.x[i] = x[i] + a * R.v[i] * q; R.v[i] = nv; }
    }
    R.F.set(f); elastic(c, P, R.x, R.v, R.F, lim);
    for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) { const j = i * 3 + k; R.F[j] *= w[i]; R.sx[j] += wt[s] * R.v[j]; R.sv[j] += wt[s] * R.F[j]; }
  }
  for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) {
    const j = i * 3 + k;
    if (w[i]) { x[j] += h / 6 * R.sx[j]; v[j] += h / 6 * R.sv[j]; }
    else { x[j] = c.pinA[j] + (c.pinB[j] - c.pinA[j]) * c.subT; v[j] = (x[j] - c.prev[j]) / h; }
  }
};
// ---------------------------------------------------------------- distance projections
function project(c, s0, s1, stiff) {
  const { x, w, sa, sb, sl } = c, back = c.sweep & 1;
  for (let e = s0; e < s1; e++) {
    const s = back ? s0 + s1 - 1 - e : e, ia = sa[s], ib = sb[s], W = w[ia] + w[ib]; if (W === 0) continue;
    const a = ia * 3, b = ib * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l < 1e-9) continue;
    const q = stiff * (l - sl[s]) / l / W, p = q * w[ia], r = q * w[ib];
    x[a] += dx * p; x[a + 1] += dy * p; x[a + 2] += dz * p; x[b] -= dx * r; x[b + 1] -= dy * r; x[b + 2] -= dz * r;
  }
}
function projectAll(c, P, it) {
  c.sweep++;                                             // alternate direction so corrections travel both ways
  const S = c.s0, e = k => 1 - Math.pow(1 - k, 1 / it);
  project(c, S[0], S[1], 1); project(c, S[3], S[4], 1); project(c, S[1], S[2], e(Math.min(.95, P.kg / (P.kg + 60))));
  const kb = P.B / (P.B + 4e-5);
  if (P.bend === 'spring') project(c, S[2], S[3], e(kb * .5));
  else if (P.bend !== 'none') hingeProject(c, P, 0, e(kb * .6));
}
// ---------------------------------------------------------------- 3. Verlet + relaxation (Jakobsen)
Solve.verlet = (c, P, h) => {
  // position Verlet: the velocity only ever exists as the difference of two positions
  predict(c, h);
  for (let k = 0; k < P.iters; k++) projectAll(c, P, P.iters);
};
// ---------------------------------------------------------------- 4. PBD
Solve.pbd = (c, P, h) => { predict(c, h); for (let k = 0; k < P.iters; k++) projectAll(c, P, P.iters); };

// Bending as a constraint. stiff>0: PBD fraction; otherwise XPBD with compliance.
function hingeProject(c, P, h2, stiff) {
  const { x, w, hi, hK, hc, hd, nh, lamH } = c, iso = P.bend === 'iso';
  if (iso) for (let h = 0; h < nh; h++) {
    const o = h * 4, a = hi[o], b = hi[o + 1], p = hi[o + 2], q = hi[o + 3];
    let W, k;
    {
      const K0 = hK[o], K1 = hK[o + 1], K2 = hK[o + 2], K3 = hK[o + 3], A = a * 3, B = b * 3, D = p * 3, E = q * 3;
      const sx = K0 * x[A] + K1 * x[B] + K2 * x[D] + K3 * x[E], sy = K0 * x[A + 1] + K1 * x[B + 1] + K2 * x[D + 1] + K3 * x[E + 1], sz = K0 * x[A + 2] + K1 * x[B + 2] + K2 * x[D + 2] + K3 * x[E + 2];
      // Energy k/2 |S|^2 is quadratic, so solve all three axes at once: S is the constraint vector
      W = w[a] * K0 * K0 + w[b] * K1 * K1 + w[p] * K2 * K2 + w[q] * K3 * K3; if (W === 0) continue;
      k = P.B * hc[h]; const g = stiff > 0 ? Math.min(1, stiff * c.hs[h]) / W : 1 / (W + 1 / (k * h2));
      const ga = g * w[a] * K0, gb = g * w[b] * K1, gp = g * w[p] * K2, gq = g * w[q] * K3;
      x[A] -= ga * sx; x[A + 1] -= ga * sy; x[A + 2] -= ga * sz; x[B] -= gb * sx; x[B + 1] -= gb * sy; x[B + 2] -= gb * sz;
      x[D] -= gp * sx; x[D + 1] -= gp * sy; x[D + 2] -= gp * sz; x[E] -= gq * sx; x[E + 1] -= gq * sy; x[E + 2] -= gq * sz;
    }
  }
  if (!iso) dihedralProject(c, P, h2, stiff);
}
// hingeAngle and its constraint solve written out in locals: the same arithmetic in the same order, without a scratch array
function dihedralProject(c, P, h2, stiff) {
  const { x, w, hi, hd, hs, nh, lamH, ra, pl } = c, raK = c.raK, B = P.B;
  for (let h = 0; h < nh; h++) {
    const o = h * 4, i0 = hi[o], i1 = hi[o + 1], i2 = hi[o + 2], i3 = hi[o + 3], a = i0 * 3, b = i1 * 3, p = i2 * 3, q = i3 * 3;
    const xa = x[a], ya = x[a + 1], za = x[a + 2], xb = x[b], yb = x[b + 1], zb = x[b + 2], xp = x[p], yp = x[p + 1], zp = x[p + 2], xq = x[q], yq = x[q + 1], zq = x[q + 2];
    const ex = xb - xa, ey = yb - ya, ez = zb - za, el = Math.sqrt(ex * ex + ey * ey + ez * ez);
    const ax = xp - xa, ay = yp - ya, az = zp - za, bx = xp - xb, by = yp - yb, bz = zp - zb, cx = xq - xa, cy = yq - ya, cz = zq - za, dx = xq - xb, dy = yq - yb, dz = zq - zb;
    const n1x = ay * bz - az * by, n1y = az * bx - ax * bz, n1z = ax * by - ay * bx, n2x = dy * cz - dz * cy, n2y = dz * cx - dx * cz, n2z = dx * cy - dy * cx;
    const q1 = n1x * n1x + n1y * n1y + n1z * n1z, q2 = n2x * n2x + n2y * n2y + n2z * n2z; if (q1 < 1e-18 || q2 < 1e-18 || el < 1e-9) continue;
    const co = n1x * n2x + n1y * n2y + n1z * n2z, sx = n1y * n2z - n1z * n2y, sy = n1z * n2x - n1x * n2z, sz = n1x * n2y - n1y * n2x;
    const C = -Math.atan2((sx * ex + sy * ey + sz * ez) / el, co) - raK * ra[h] - pl[h]; if (Math.abs(C) < 1e-4) continue;
    const e1 = el / q1, e2 = el / q2, t1 = (bx * ex + by * ey + bz * ez) / el / q1, t2 = (dx * ex + dy * ey + dz * ez) / el / q2, t3 = -(ax * ex + ay * ey + az * ez) / el / q1, t4 = -(cx * ex + cy * ey + cz * ez) / el / q2;
    const g0 = t1 * n1x + t2 * n2x, g1 = t1 * n1y + t2 * n2y, g2 = t1 * n1z + t2 * n2z, g3 = t3 * n1x + t4 * n2x, g4 = t3 * n1y + t4 * n2y, g5 = t3 * n1z + t4 * n2z, g6 = e1 * n1x, g7 = e1 * n1y, g8 = e1 * n1z, g9 = e2 * n2x, g10 = e2 * n2y, g11 = e2 * n2z;
    const w0 = w[i0], w1 = w[i1], w2 = w[i2], w3 = w[i3], W = w0 * (g0 * g0 + g1 * g1 + g2 * g2) + w1 * (g3 * g3 + g4 * g4 + g5 * g5) + w2 * (g6 * g6 + g7 * g7 + g8 * g8) + w3 * (g9 * g9 + g10 * g10 + g11 * g11); if (W < 1e-9) continue;
    let dl; if (stiff > 0) dl = -Math.min(1, stiff * hs[h]) * C / W; else { const al = 1 / (B * hd[h] * h2), la = lamH[h]; dl = (-C - al * la) / (W + al); lamH[h] = la + dl; }
    const r0 = dl * w0, r1 = dl * w1, r2 = dl * w2, r3 = dl * w3;
    x[a] = xa + r0 * g0; x[a + 1] = ya + r0 * g1; x[a + 2] = za + r0 * g2; x[b] = xb + r1 * g3; x[b + 1] = yb + r1 * g4; x[b + 2] = zb + r1 * g5; x[p] = xp + r2 * g6; x[p + 1] = yp + r2 * g7; x[p + 2] = zp + r2 * g8; x[q] = xq + r3 * g9; x[q + 1] = yq + r3 * g10; x[q + 2] = zq + r3 * g11;
  }
}
// ---------------------------------------------------------------- 5/6. XPBD, small steps
function xpbdSprings(c, h2, s0, s1) {
  const { x, w, sa, sb, sl, sk, lam } = c, back = c.sweep & 1;
  for (let e = s0; e < s1; e++) {
    const s = back ? s0 + s1 - 1 - e : e, k = sk[s]; if (k === 0) continue;
    const ia = sa[s], ib = sb[s], W = w[ia] + w[ib]; if (W === 0) continue;
    const a = ia * 3, b = ib * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz);
    if (l < 1e-9) continue;
    const al = 1 / (k * h2), dl = (-(l - sl[s]) - al * lam[s]) / (W + al); lam[s] += dl;
    const p = -dl * w[ia] / l, r = -dl * w[ib] / l;
    x[a] += dx * p; x[a + 1] += dy * p; x[a + 2] += dz * p; x[b] -= dx * r; x[b + 1] -= dy * r; x[b + 2] -= dz * r;
  }
}
Solve.xpbd = (c, P, h) => {
  predict(c, h); c.lam.fill(0); c.lamH.fill(0); const h2 = h * h;
  for (let k = 0; k < P.iters; k++) { c.sweep++; xpbdSprings(c, h2, 0, c.ns); if (P.bend === 'iso' || P.bend === 'dihedral') hingeProject(c, P, h2, 0); }
};
Solve.small = Solve.xpbd;
// ---------------------------------------------------------------- 7. Hierarchical PBD
Solve.hpbd = (c, P, h) => {
  predict(c, h); if (!c.levels) c.buildLevels();
  const { x, w, n } = c, D = c.tmp;
  for (const L of c.levels) for (let it = 0; it < 2; it++) {
    D.fill(0);
    for (let s = 0; s < L.sp.length; s += 3) {
      const ia = L.sp[s], ib = L.sp[s + 1], W = w[ia] + w[ib]; if (W === 0) continue;
      const a = ia * 3, b = ib * 3, dx = x[b] + D[b] - x[a] - D[a], dy = x[b + 1] + D[b + 1] - x[a + 1] - D[a + 1], dz = x[b + 2] + D[b + 2] - x[a + 2] - D[a + 2];
      const l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l <= L.sp[s + 2]) continue;       // unilateral: coarse links only stop stretch
      const q = .9 * (l - L.sp[s + 2]) / l / W, p = q * w[ia], r = q * w[ib];
      D[a] += dx * p; D[a + 1] += dy * p; D[a + 2] += dz * p; D[b] -= dx * r; D[b + 1] -= dy * r; D[b + 2] -= dz * r;
    }
    for (let v = 0; v < n; v++) if (w[v]) for (let k = 0; k < 4; k++) {
      const q = L.wi[v * 4 + k]; if (q < 0) continue; const u = L.ww[v * 4 + k];
      x[v * 3] += u * D[q * 3]; x[v * 3 + 1] += u * D[q * 3 + 1]; x[v * 3 + 2] += u * D[q * 3 + 2];
    }
  }
  for (let k = 0; k < P.iters; k++) projectAll(c, P, P.iters);
};
// ---------------------------------------------------------------- 8. Implicit Euler (Baraff-Witkin) with PCG
function linearize(c, P, x) {          // spring Jacobian: alpha along the spring, beta across it
  const { sa, sb, sl, sk, ns, nh, hi } = c;
  if (!c.jn || c.jn.length < ns * 5) c.jn = new Float64Array(ns * 5);
  const J = c.jn;
  for (let s = 0; s < ns; s++) {
    const a = sa[s] * 3, b = sb[s] * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, k = sk[s];
    J[s * 5] = dx / l; J[s * 5 + 1] = dy / l; J[s * 5 + 2] = dz / l;
    const be = k * Math.max(0, 1 - sl[s] / l); J[s * 5 + 4] = be; J[s * 5 + 3] = k - be;
  }
  if (P.bend === 'dihedral') for (let h = 0; h < nh; h++) c.hth[h] = hingeAngle(x, hi[h * 4], hi[h * 4 + 1], hi[h * 4 + 2], hi[h * 4 + 3], c.hg, h * 12);
}
function mulK(c, P, p, y, sc) {        // y += sc * K p   (K positive semi-definite)
  const { sa, sb, ns, sk, jn: J, nh, hi, hK, hc, hd, hg } = c;
  for (let s = 0; s < ns; s++) {
    if (sk[s] === 0) continue; const a = sa[s] * 3, b = sb[s] * 3, o = s * 5;
    const dx = p[a] - p[b], dy = p[a + 1] - p[b + 1], dz = p[a + 2] - p[b + 2];
    const q = J[o + 3] * (dx * J[o] + dy * J[o + 1] + dz * J[o + 2]), be = J[o + 4];
    const fx = sc * (be * dx + q * J[o]), fy = sc * (be * dy + q * J[o + 1]), fz = sc * (be * dz + q * J[o + 2]);
    y[a] += fx; y[a + 1] += fy; y[a + 2] += fz; y[b] -= fx; y[b + 1] -= fy; y[b + 2] -= fz;
  }
  if (P.bend === 'iso') for (let h = 0; h < nh; h++) {
    const o = h * 4, a = hi[o] * 3, b = hi[o + 1] * 3, e = hi[o + 2] * 3, g = hi[o + 3] * 3, k = sc * P.B * hc[h], K0 = hK[o], K1 = hK[o + 1], K2 = hK[o + 2], K3 = hK[o + 3];
    for (let d = 0; d < 3; d++) { const S = k * (K0 * p[a + d] + K1 * p[b + d] + K2 * p[e + d] + K3 * p[g + d]); y[a + d] += K0 * S; y[b + d] += K1 * S; y[e + d] += K2 * S; y[g + d] += K3 * S; }
  } else if (P.bend === 'dihedral') for (let h = 0; h < nh; h++) {
    const o = h * 12, a = hi[h * 4] * 3, b = hi[h * 4 + 1] * 3, e = hi[h * 4 + 2] * 3, g = hi[h * 4 + 3] * 3, g0 = hg[o], g1 = hg[o + 1], g2 = hg[o + 2], g3 = hg[o + 3], g4 = hg[o + 4], g5 = hg[o + 5], g6 = hg[o + 6], g7 = hg[o + 7], g8 = hg[o + 8], g9 = hg[o + 9], g10 = hg[o + 10], g11 = hg[o + 11];
    let S = g0 * p[a] + g1 * p[a + 1] + g2 * p[a + 2]; S += g3 * p[b] + g4 * p[b + 1] + g5 * p[b + 2]; S += g6 * p[e] + g7 * p[e + 1] + g8 * p[e + 2]; S += g9 * p[g] + g10 * p[g + 1] + g11 * p[g + 2]; S *= sc * P.B * hd[h];
    y[a] += S * g0; y[a + 1] += S * g1; y[a + 2] += S * g2; y[b] += S * g3; y[b + 1] += S * g4; y[b + 2] += S * g5; y[e] += S * g6; y[e + 1] += S * g7; y[e + 2] += S * g8; y[g] += S * g9; y[g + 1] += S * g10; y[g + 2] += S * g11;
  }
}
function pcg(c, P, ms, ks, rhs, dx, iters, tol) {       // (ms*M + ks*K) dx = rhs, pinned rows filtered out
  const nv = c.n, N = nv * 3, { w, m, sa, sb, ns, sk, jn: J, nh, hi, hK, hc, hd, hg } = c;
  const G = c.cg && c.cg.n >= N ? c.cg : (c.cg = { n: c.cap * 3, r: new Float64Array(c.cap * 3), z: new Float64Array(c.cap * 3), p: new Float64Array(c.cap * 3), q: new Float64Array(c.cap * 3), d: new Float64Array(c.cap * 3) });
  const { r, z, p, q, d } = G;
  for (let i = 0; i < c.n; i++) d[i * 3] = d[i * 3 + 1] = d[i * 3 + 2] = ms * m[i];
  for (let s = 0; s < ns; s++) { if (sk[s] === 0) continue; const o = s * 5; for (let k = 0; k < 3; k++) { const t = ks * (J[o + 4] + J[o + 3] * J[o + k] * J[o + k]); d[sa[s] * 3 + k] += t; d[sb[s] * 3 + k] += t; } }
  if (P.bend === 'iso') for (let h = 0; h < nh; h++) for (let j = 0; j < 4; j++) { const t = ks * P.B * hc[h] * hK[h * 4 + j] ** 2, i = hi[h * 4 + j] * 3; d[i] += t; d[i + 1] += t; d[i + 2] += t; }
  if (P.bend === 'dihedral') for (let h = 0; h < nh; h++) for (let j = 0; j < 12; j++) d[hi[h * 4 + ((j / 3) | 0)] * 3 + j % 3] += ks * P.B * hd[h] * hg[h * 12 + j] ** 2;
  let rz = 0, r0 = 0;
  for (let i = 0; i < N; i++) { const fr = w[(i / 3) | 0]; dx[i] = 0; r[i] = fr ? rhs[i] : 0; z[i] = r[i] / d[i]; p[i] = z[i]; rz += r[i] * z[i]; }
  r0 = rz; let it = 0;
  for (; it < iters && rz > tol * tol * r0 && rz > 1e-24; it++) {
    for (let i = 0; i < nv; i++) { const j = i * 3, k = ms * m[i]; q[j] = k * p[j]; q[j + 1] = k * p[j + 1]; q[j + 2] = k * p[j + 2]; }
    mulK(c, P, p, q, ks);
    let pq = 0; for (let i = 0; i < nv; i++) if (w[i]) { const j = i * 3; pq += p[j] * q[j]; pq += p[j + 1] * q[j + 1]; pq += p[j + 2] * q[j + 2]; }
    const a = rz / pq; let nz = 0;
    for (let i = 0; i < nv; i++) if (w[i]) for (let j = i * 3, e = j + 3; j < e; j++) { dx[j] += a * p[j]; const R = r[j] - a * q[j], Z = R / d[j]; r[j] = R; z[j] = Z; nz += R * Z; }
    const b = nz / rz; rz = nz; for (let i = 0; i < nv; i++) { const j = i * 3; if (w[i]) { p[j] = z[j] + b * p[j]; p[j + 1] = z[j + 1] + b * p[j + 1]; p[j + 2] = z[j + 2] + b * p[j + 2]; } else p[j] = p[j + 1] = p[j + 2] = 0; }
  }
  c.cgIters = it; return it;
}
Solve.implicit = (c, P, h) => {
  const { x, v, f, w, n, prev } = c, N = n * 3, F = c.tmp, dv = c.tmp2;
  prev.set(x);
  for (let i = 0; i < n; i++) if (!w[i]) for (let k = 0; k < 3; k++) { const j = i * 3 + k, t = c.pinA[j] + (c.pinB[j] - c.pinA[j]) * c.subT; v[j] = (t - x[j]) / h; }
  linearize(c, P, x);
  F.set(f); const kd = P.kd; P.kd = 0; elastic(c, P, x, v, F, 0); P.kd = kd;
  // rhs = h (f + h K v): the velocity term predicts how the force will change over the step
  for (let i = 0; i < N; i++) F[i] *= h;
  mulK(c, P, v, F, -h * h);
  pcg(c, P, 1, h * h, F, dv, P.iters * 3, 1e-3);
  for (let i = 0; i < N; i++) { v[i] += dv[i]; x[i] += h * v[i]; }
};
// ---------------------------------------------------------------- 9. Projected Newton on the incremental potential
function energy(c, P, x, y, ih2) {
  const { sa, sb, sl, sk, ns, nh, hi, hK, hc, hd, m, w } = c; let E = 0;
  for (let i = 0; i < c.n; i++) if (w[i]) { const a = i * 3; E += .5 * ih2 * m[i] * ((x[a] - y[a]) ** 2 + (x[a + 1] - y[a + 1]) ** 2 + (x[a + 2] - y[a + 2]) ** 2); }
  for (let s = 0; s < ns; s++) if (sk[s]) { const a = sa[s] * 3, b = sb[s] * 3, l = Math.sqrt((x[b] - x[a]) ** 2 + (x[b + 1] - x[a + 1]) ** 2 + (x[b + 2] - x[a + 2]) ** 2) - sl[s]; E += .5 * sk[s] * l * l; }
  if (P.bend === 'iso') for (let h = 0; h < nh; h++) { let q = 0; for (let d = 0; d < 3; d++) { let S = 0; for (let j = 0; j < 4; j++) S += hK[h * 4 + j] * x[hi[h * 4 + j] * 3 + d]; q += S * S; } E += .5 * P.B * hc[h] * q; }
  if (P.bend === 'dihedral') for (let h = 0; h < nh; h++) { const t = hingeAngle(x, hi[h * 4], hi[h * 4 + 1], hi[h * 4 + 2], hi[h * 4 + 3], HG, 0) - c.raK * c.ra[h] - c.pl[h]; E += .5 * P.B * hd[h] * t * t; }
  return E;
}
Solve.newton = (c, P, h) => {
  predict(c, h);
  const { x, n, w, m } = c, N = n * 3, ih2 = 1 / (h * h), F = c.tmp, dx = c.tmp2;
  const y = c.ny && c.ny.length === c.cap * 3 ? c.ny : (c.ny = new Float64Array(c.cap * 3)), xt = c.nx && c.nx.length === c.cap * 3 ? c.nx : (c.nx = new Float64Array(c.cap * 3));
  y.set(x); const kd = P.kd; P.kd = 0;
  let E = energy(c, P, x, y, ih2);
  for (let it = 0; it < Math.max(2, Math.round(P.iters / 5)); it++) {
    linearize(c, P, x); F.fill(0); elastic(c, P, x, c.v, F, 0);
    for (let i = 0; i < N; i++) F[i] += ih2 * m[(i / 3) | 0] * (y[i] - x[i]);
    pcg(c, P, ih2, 1, F, dx, 60, 1e-2);
    let t = 1, ok = false;
    for (let k = 0; k < 8; k++, t *= .5) { for (let i = 0; i < N; i++) xt[i] = x[i] + t * dx[i]; const e = energy(c, P, xt, y, ih2); if (e < E) { E = e; ok = true; break; } }
    if (!ok) break;
    x.set(xt.subarray(0, N)); let mx = 0; for (let i = 0; i < N; i++) mx = Math.max(mx, Math.abs(t * dx[i])); if (mx < 1e-5) break;
  }
  P.kd = kd;
};
// ---------------------------------------------------------------- 10. Projective Dynamics with a prefactored Cholesky
class Skyline {
  constructor(n, pairs, diag) {
    // Reverse Cuthill-McKee ordering keeps the envelope narrow
    const adj = Array.from({ length: n }, () => []); for (const [k] of pairs) { const a = Math.floor(k / n), b = k % n; adj[a].push(b); adj[b].push(a); }
    const seen = new Uint8Array(n), ord = [];
    const bfs = s => { const q = [s]; seen[s] = 1; for (let i = 0; i < q.length; i++) { const nb = adj[q[i]].filter(j => !seen[j]).sort((a, b) => adj[a].length - adj[b].length); for (const j of nb) { seen[j] = 1; q.push(j); } } return q; };
    for (;;) { let s = -1; for (let i = 0; i < n; i++) if (!seen[i] && (s < 0 || adj[i].length < adj[s].length)) s = i; if (s < 0) break; ord.push(...bfs(s)); }
    ord.reverse(); this.n = n; this.ord = Int32Array.from(ord); const inv = this.inv = new Int32Array(n); ord.forEach((v, i) => inv[v] = i);
    const first = this.first = Int32Array.from({ length: n }, (_, i) => i);
    for (const [k] of pairs) { const a = inv[Math.floor(k / n)], b = inv[k % n], lo = Math.min(a, b), hi = Math.max(a, b); if (lo < first[hi]) first[hi] = lo; }
    const p = this.p = new Int32Array(n + 1); for (let i = 0; i < n; i++) p[i + 1] = p[i] + i - first[i] + 1;
    const L = this.L = new Float64Array(p[n]);
    for (let i = 0; i < n; i++) L[p[i + 1] - 1] = diag[ord[i]];
    for (const [k, val] of pairs) { const a = inv[Math.floor(k / n)], b = inv[k % n], lo = Math.min(a, b), hi = Math.max(a, b); L[p[hi] + lo - first[hi]] = val; }
    for (let i = 0; i < n; i++) {
      const pi = p[i] - first[i];
      for (let j = first[i]; j <= i; j++) {
        const pj = p[j] - first[j]; let s = L[pi + j]; for (let k = Math.max(first[i], first[j]); k < j; k++) s -= L[pi + k] * L[pj + k];
        if (i === j) L[pi + j] = Math.sqrt(Math.max(s, 1e-12)); else L[pi + j] = s / L[pj + j];
      }
    }
    this.y = new Float64Array(n);
  }
  solve(b, x) {                                          // three right-hand sides, stored interleaved
    const { n, ord, first, p, L, y } = this;
    for (let d = 0; d < 3; d++) {
      for (let i = 0; i < n; i++) { const pi = p[i] - first[i]; let s = b[ord[i] * 3 + d]; for (let k = first[i]; k < i; k++) s -= L[pi + k] * y[k]; y[i] = s / L[pi + i]; }
      for (let i = n - 1; i >= 0; i--) { const pi = p[i] - first[i], q = y[i] /= L[pi + i]; for (let k = first[i]; k < i; k++) y[k] -= L[pi + k] * q; }
      for (let i = 0; i < n; i++) x[ord[i] * 3 + d] = y[i];
    }
  }
}
function factorPD(c, P, h) {
  const n = c.n, diag = new Float64Array(n), off = new Map(), ih2 = 1 / (h * h);
  const add = (a, b, k) => { const q = a < b ? a * n + b : b * n + a; off.set(q, (off.get(q) || 0) + k); };
  for (let i = 0; i < n; i++) diag[i] = c.m[i] * ih2 * (c.w[i] ? 1 : 1e7);
  for (let s = 0; s < c.ns; s++) if (c.sk[s]) { const a = c.sa[s], b = c.sb[s], k = c.sk[s]; diag[a] += k; diag[b] += k; add(a, b, -k); }
  if (P.bend === 'iso' || P.bend === 'dihedral') for (let e = 0; e < c.nh; e++) for (let i = 0; i < 4; i++) for (let j = i; j < 4; j++) {
    const k = P.B * c.hc[e] * c.hK[e * 4 + i] * c.hK[e * 4 + j], a = c.hi[e * 4 + i], b = c.hi[e * 4 + j]; if (i === j) diag[a] += k; else add(a, b, k);
  }
  c.chol = new Skyline(n, off, diag); c.cholDiag = diag;
}
const pdKey = (c, P, h) => [c.topo, c.pinVersion, P.ks, P.kg, P.B, P.bend, h.toFixed(6), c.rho, P.weft, P.weftB, c.mapVer || 0].join();
Solve.pd = (c, P, h) => {
  const key = pdKey(c, P, h); if (!c.chol || c.cholKey !== key) { factorPD(c, P, h); c.cholKey = key; }
  predict(c, h);
  const { x, n, m, w, sa, sb, sl, sk, ns } = c, y = c.tmp2, b = c.tmp, ih2 = 1 / (h * h); y.set(x);
  for (let it = 0; it < P.iters; it++) {
    for (let i = 0; i < n; i++) { const q = m[i] * ih2 * (w[i] ? 1 : 1e7); b[i * 3] = q * y[i * 3]; b[i * 3 + 1] = q * y[i * 3 + 1]; b[i * 3 + 2] = q * y[i * 3 + 2]; }
    // local step: every spring picks its closest rest-length vector; global step: one constant linear solve
    for (let s = 0; s < ns; s++) {
      if (sk[s] === 0) continue; const i = sa[s] * 3, j = sb[s] * 3, dx = x[j] - x[i], dy = x[j + 1] - x[i + 1], dz = x[j + 2] - x[i + 2], q = sk[s] * sl[s] / (Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9);
      b[i] -= q * dx; b[i + 1] -= q * dy; b[i + 2] -= q * dz; b[j] += q * dx; b[j + 1] += q * dy; b[j + 2] += q * dz;
    }
    c.chol.solve(b, x);
  }
};
// ---------------------------------------------------------------- 11. Chebyshev-accelerated Jacobi (Wang 2015)
Solve.cheb = (c, P, h) => {
  predict(c, h);
  const { x, n, m, w, sa, sb, ns, sk, nh, hi, hK, hc } = c, N = n * 3, ih2 = 1 / (h * h), y = c.tmp2, F = c.tmp;
  const X1 = c.cx && c.cx.length === c.cap * 3 ? c.cx : (c.cx = new Float64Array(c.cap * 3)), D = c.cd && c.cd.length === c.cap ? c.cd : (c.cd = new Float64Array(c.cap));
  y.set(x); X1.set(x); const Q = Object.assign({}, P, { kd: 0, bend: P.bend === 'dihedral' ? 'iso' : P.bend });
  for (let i = 0; i < n; i++) D[i] = m[i] * ih2;
  for (let s = 0; s < ns; s++) { D[sa[s]] += sk[s]; D[sb[s]] += sk[s]; }
  if (Q.bend === 'iso') for (let e = 0; e < nh; e++) { const o = e * 4, sum = Math.abs(hK[o]) + Math.abs(hK[o + 1]) + Math.abs(hK[o + 2]) + Math.abs(hK[o + 3]); for (let j = 0; j < 4; j++) D[hi[o + j]] += .5 * P.B * hc[e] * Math.abs(hK[o + j]) * sum; }
  let om = 1; const rho = .992, gam = .9;
  for (let it = 0; it < P.iters * 2; it++) {
    F.fill(0); elastic(c, Q, x, c.v, F, 0);
    om = it < 8 ? 1 : it === 8 ? 2 / (2 - rho * rho) : 4 / (4 - rho * rho * om);
    for (let i = 0; i < N; i++) {
      const k = (i / 3) | 0; if (!w[k]) continue;
      const g = (F[i] + ih2 * m[k] * (y[i] - x[i])) / D[k], old = x[i];
      x[i] = om * (gam * g + old - X1[i]) + X1[i]; X1[i] = old;
    }
  }
};
// ---------------------------------------------------------------- 12. Vertex Block Descent, 13. augmented
function vbd(c, P, h, aug) {
  predict(c, h);
  const { x, prev, v, f, n, m, w, sa, sb, sl, sk, st, vs, vh, hi, hK, hc, order, avL, avK } = c, ih2 = 1 / (h * h), y = c.tmp2; y.set(x);
  const iso = P.bend === 'iso' || P.bend === 'dihedral', S = c.s0;
  const dk = c.avG === undefined ? .75 : c.avG; if (aug) for (let s = 0; s < c.ns; s++) { avL[s] *= dk; avK[s] = Math.min(Math.max(avK[s] * .97, sk[s] * .25), sk[s] * 3); }
  for (let it = 0; it < P.iters; it++) {
    for (let o = 0; o < n; o++) {
      const i = order[o]; if (!w[i]) continue; const a = i * 3, M = m[i] * ih2, X = x[a], Y = x[a + 1], Z = x[a + 2];
      let gx = M * (y[a] - X), gy = M * (y[a + 1] - Y), gz = M * (y[a + 2] - Z), xx = M, yy = M, zz = M, xy = 0, xz = 0, yz = 0;
      for (let q = vs.p[i]; q < vs.p[i + 1]; q++) {
        const s = vs.i[q]; let k = sk[s], la = 0; if (k === 0) continue; if (aug && (st[s] === 0 || st[s] === 3)) { k = avK[s]; la = avL[s]; }
        const b = (sa[s] === i ? sb[s] : sa[s]) * 3, dx = x[b] - X, dy = x[b + 1] - Y, dz = x[b + 2] - Z, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, nx = dx / l, ny = dy / l, nz = dz / l;
        const F = k * (l - sl[s]) + la, be = Math.max(0, F / l), al = k - Math.min(be, k);
        gx += F * nx; gy += F * ny; gz += F * nz;
        xx += be + al * nx * nx; yy += be + al * ny * ny; zz += be + al * nz * nz; xy += al * nx * ny; xz += al * nx * nz; yz += al * ny * nz;
      }
      if (iso) for (let q = vh.p[i]; q < vh.p[i + 1]; q++) {
        const e = vh.i[q], o4 = e * 4; let Ki = 0, sx = 0, sy = 0, sz = 0;
        for (let j = 0; j < 4; j++) { const t = hi[o4 + j], K = hK[o4 + j]; if (t === i) Ki = K; sx += K * x[t * 3]; sy += K * x[t * 3 + 1]; sz += K * x[t * 3 + 2]; }
        const k = P.B * hc[e] * Ki; gx -= k * sx; gy -= k * sy; gz -= k * sz; const d = k * Ki; xx += d; yy += d; zz += d;
      }
      // 3x3 symmetric solve
      const A = yy * zz - yz * yz, B = xz * yz - xy * zz, C = xy * yz - xz * yy, det = xx * A + xy * B + xz * C; if (!(Math.abs(det) > 1e-20)) continue;
      const E = xx * zz - xz * xz, G = xy * xz - xx * yz, H = xx * yy - xy * xy;
      x[a] = X + (A * gx + B * gy + C * gz) / det; x[a + 1] = Y + (B * gx + E * gy + G * gz) / det; x[a + 2] = Z + (C * gx + G * gy + H * gz) / det;
    }
    if (aug) for (let k = 0; k < 4; k += 3) for (let s = S[k]; s < S[k + 1]; s++) {       // dual update
      const a = sa[s] * 3, b = sb[s] * 3, C = Math.sqrt((x[b] - x[a]) ** 2 + (x[b + 1] - x[a + 1]) ** 2 + (x[b + 2] - x[a + 2]) ** 2) - sl[s];
      avL[s] = Math.max(-1e3, Math.min(1e3, avL[s] + avK[s] * C)); avK[s] = Math.min(avK[s] + 2e5 * Math.abs(C), sk[s] * 3);
    }
  }
}
Solve.vbd = (c, P, h) => vbd(c, P, h, false);
Solve.avbd = (c, P, h) => vbd(c, P, h, true);
// ---------------------------------------------------------------- 14. Triangle FEM strain constraints, orthotropic
Solve.fem = (c, P, h) => {
  predict(c, h); const { x, w, tri, tInv, tArea, nt } = c, h2 = h * h; c.lamH.fill(0); c.lam.fill(0);
  if (!c.lamT || c.lamT.length < nt * 3) c.lamT = new Float64Array(nt * 3 + 300); const L = c.lamT; L.fill(0);
  const S = c.s0;
  for (let it = 0; it < P.iters; it++) {
    for (let t = 0; t < nt; t++) {
      const i0 = tri[t * 3], i1 = tri[t * 3 + 1], i2 = tri[t * 3 + 2], a = i0 * 3, b = i1 * 3, d = i2 * 3, w0 = w[i0], w1 = w[i1], w2 = w[i2]; if (w0 + w1 + w2 === 0) continue;
      const p = tInv[t * 4], q = tInv[t * 4 + 1], r = tInv[t * 4 + 2], s = tInv[t * 4 + 3];
      for (let k = 0; k < 3; k++) {
        const ax = x[b] - x[a], ay = x[b + 1] - x[a + 1], az = x[b + 2] - x[a + 2], bx = x[d] - x[a], by = x[d + 1] - x[a + 1], bz = x[d + 2] - x[a + 2];
        const ux = ax * p + bx * r, uy = ay * p + by * r, uz = az * p + bz * r, vx = ax * q + bx * s, vy = ay * q + by * s, vz = az * q + bz * s;   // F columns: warp, weft
        let C, g1x, g1y, g1z, g2x, g2y, g2z, K;
        if (k === 0) { const l = Math.sqrt(ux * ux + uy * uy + uz * uz) || 1e-9; C = l - 1; g1x = ux / l * p; g1y = uy / l * p; g1z = uz / l * p; g2x = ux / l * r; g2y = uy / l * r; g2z = uz / l * r; K = P.ks; }
        else if (k === 1) { const l = Math.sqrt(vx * vx + vy * vy + vz * vz) || 1e-9; C = l - 1; g1x = vx / l * q; g1y = vy / l * q; g1z = vz / l * q; g2x = vx / l * s; g2y = vy / l * s; g2z = vz / l * s; K = P.ks * P.weft; }
        else { C = ux * vx + uy * vy + uz * vz; g1x = vx * p + ux * q; g1y = vy * p + uy * q; g1z = vz * p + uz * q; g2x = vx * r + ux * s; g2y = vy * r + uy * s; g2z = vz * r + uz * s; K = P.kg; }
        const g0x = -g1x - g2x, g0y = -g1y - g2y, g0z = -g1z - g2z;
        const W = w0 * (g0x * g0x + g0y * g0y + g0z * g0z) + w1 * (g1x * g1x + g1y * g1y + g1z * g1z) + w2 * (g2x * g2x + g2y * g2y + g2z * g2z); if (W < 1e-12) continue;
        const al = 1 / (K * tArea[t] * h2), o = t * 3 + k, dl = (-C - al * L[o]) / (W + al); L[o] += dl;
        x[a] += dl * w0 * g0x; x[a + 1] += dl * w0 * g0y; x[a + 2] += dl * w0 * g0z; x[b] += dl * w1 * g1x; x[b + 1] += dl * w1 * g1y; x[b + 2] += dl * w1 * g1z; x[d] += dl * w2 * g2x; x[d + 1] += dl * w2 * g2y; x[d + 2] += dl * w2 * g2z;
      }
    }
    if (c.links) xpbdSprings(c, h2, c.nThread, S[1]);
    xpbdSprings(c, h2, S[2], S[4]);
    if (P.bend === 'iso' || P.bend === 'dihedral') hingeProject(c, P, h2, 0);
  }
};

const FORCE_BASED = { euler: 1, rk4: 1, implicit: 1 };      // these carry velocity themselves; the rest derive it from positions

const UT = { n: 2, a: .3, old: .8 };
const LATE_CONTACT = { implicit: 1, newton: 1, pd: 1, cheb: 1, vbd: 1, avbd: 1 };

// ---------------------------------------------------------------- stretch control that any solver can add
function strainLimit(c, lim, it) {
  const { x, w, sa, sb, sl } = c, e = c.s0[1];
  for (let k = 0; k < it; k++) for (let s = 0; s < e; s++) {
    const a = sa[s] * 3, b = sb[s] * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l2 = dx * dx + dy * dy + dz * dz, L = sl[s] * (1 + lim); if (l2 < L * L * .999999) continue;      // clearly short enough, no square root needed
    const l = Math.sqrt(l2); if (l <= L) continue; const ia = sa[s], ib = sb[s], W = w[ia] + w[ib]; if (!W) continue; const q = (l - L) / l / W, p = q * w[ia], r = q * w[ib];
    x[a] += dx * p; x[a + 1] += dy * p; x[a + 2] += dz * p; x[b] -= dx * r; x[b + 1] -= dy * r; x[b + 2] -= dz * r;
  }
}
function tethers(c, P) {
  if (P.geo && c.gTopo !== c.topo) geodesic(c);
  const { x, w, n } = c, tTo = P.geo ? c.gTo : c.tTo, tL = P.geo ? c.gL : c.tL; if (!tTo) return;
  for (let i = 0; i < n; i++) {
    const p = tTo[i]; if (p < 0 || !w[i]) continue; const a = i * 3, b = p * 3, dx = x[a] - x[b], dy = x[a + 1] - x[b + 1], dz = x[a + 2] - x[b + 2], l2 = dx * dx + dy * dy + dz * dz, L = tL[i] * 1.01 * P.tether; if (l2 < L * L * .999999) continue; const l = Math.sqrt(l2);
    if (l > L) { const q = L / l; x[a] = x[b] + dx * q; x[a + 1] = x[b + 1] + dy * q; x[a + 2] = x[b + 2] + dz * q; }
  }
}
function skinLimits(c, P) {
  const { x, w, skinT: skin, skinN, maxD, n } = c; if (!c.skin || !maxD) return;
  for (let i = 0; i < n; i++) {
    if (!w[i]) continue; const a = i * 3; let dx = x[a] - skin[a], dy = x[a + 1] - skin[a + 1], dz = x[a + 2] - skin[a + 2];
    if (P.maxDist) { const l = Math.sqrt(dx * dx + dy * dy + dz * dz), m = maxD[i]; if (l > m) { const q = m / l; x[a] = skin[a] + dx * q; x[a + 1] = skin[a + 1] + dy * q; x[a + 2] = skin[a + 2] + dz * q; } }
    if (P.backstop && maxD[i] < 1) {       // sphere parked behind the skinned point: the cloth can never sink into the body
      const R = .25, off = .02, bx = skin[a] - skinN[a] * (R + off), by = skin[a + 1] - skinN[a + 1] * (R + off), bz = skin[a + 2] - skinN[a + 2] * (R + off);
      dx = x[a] - bx; dy = x[a + 1] - by; dz = x[a + 2] - bz; const l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l < R && l > 1e-6) { const q = R / l; x[a] = bx + dx * q; x[a + 1] = by + dy * q; x[a + 2] = bz + dz * q; }
    }
  }
}

// ---------------------------------------------------------------- collisions with solid shapes
// Shapes: {t:'cone', a,b,ra,rb, pa,pb} (sphere, capsule, tapered capsule), {t:'disc', c,R,hh,rr} (round table), ground y=0
function sdCone(px, py, pz, s, A, B, out) {
  const bx = B[0] - A[0], by = B[1] - A[1], bz = B[2] - A[2], L2 = bx * bx + by * by + bz * bz; let t = 0;
  const qx = px - A[0], qy = py - A[1], qz = pz - A[2];
  if (L2 > 1e-10) { t = (qx * bx + qy * by + qz * bz) / L2; if (s.ra !== s.rb) { const L = Math.sqrt(L2), k = (s.rb - s.ra) / L, d = Math.sqrt(Math.max(0, qx * qx + qy * qy + qz * qz - t * t * L2)); t += d * k / Math.sqrt(Math.max(.05, 1 - k * k)) / L; } t = t < 0 ? 0 : t > 1 ? 1 : t; }
  const dx = qx - t * bx, dy = qy - t * by, dz = qz - t * bz, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9;
  out[0] = dx / l; out[1] = dy / l; out[2] = dz / l; out[3] = t; return l - (s.ra + (s.rb - s.ra) * t);
}
function sdDisc(px, py, pz, s, out) {
  const x = px - s.c[0], y = py - s.c[1], z = pz - s.c[2], r = Math.hypot(x, z) || 1e-9, qx = r - s.R + s.rr, qy = Math.abs(y) - s.hh + s.rr, sy = y < 0 ? -1 : 1; let nr, ny, d;
  if (qx > 0 && qy > 0) { const l = Math.hypot(qx, qy); nr = qx / l; ny = qy / l; d = l - s.rr; } else if (qx > qy) { nr = 1; ny = 0; d = qx - s.rr; } else { nr = 0; ny = 1; d = qy - s.rr; }
  out[0] = x / r * nr; out[1] = ny * sy; out[2] = z / r * nr; out[3] = 0; return d;
}
const NO = new Float64Array(4), PA = [0, 0, 0], PB = [0, 0, 0], QA = [0, 0, 0], QB = [0, 0, 0];
// The common case of collide(): a tapered capsule without swept contact. Same arithmetic, with the shape's constants taken out of the loop
function coneContact(c, s, cx, cy, cz, R, th, mu) {
  const { x, prev, w, n, wet, rad } = c, R2 = R * R, Ax = QA[0], Ay = QA[1], Az = QA[2], bx = QB[0] - Ax, by = QB[1] - Ay, bz = QB[2] - Az, L2 = bx * bx + by * by + bz * bz, long = L2 > 1e-10, taper = s.ra !== s.rb, L = Math.sqrt(L2), k = (s.rb - s.ra) / L, den = Math.sqrt(Math.max(.05, 1 - k * k)), ra = s.ra, dr = s.rb - s.ra;
  const mAx = QA[0] - PA[0], mAy = QA[1] - PA[1], mAz = QA[2] - PA[2], mBx = QB[0] - PB[0], mBy = QB[1] - PB[1], mBz = QB[2] - PB[2]; let hits = 0;
  for (let i = s.arm ? c.noArm : 0; i < n; i++) {
    if (!w[i]) continue; const a = i * 3, X = x[a], Y = x[a + 1], Z = x[a + 2], ox = X - cx, oy = Y - cy, oz = Z - cz; if (ox * ox + oy * oy + oz * oz > R2) continue;
    const qx = X - Ax, qy = Y - Ay, qz = Z - Az; let t = 0; if (long) { t = (qx * bx + qy * by + qz * bz) / L2; if (taper) t += Math.sqrt(Math.max(0, qx * qx + qy * qy + qz * qz - t * t * L2)) * k / den / L; t = t < 0 ? 0 : t > 1 ? 1 : t; }
    const dx = qx - t * bx, dy = qy - t * by, dz = qz - t * bz, l = Math.sqrt(dx * dx + dy * dy + dz * dz) || 1e-9, d = l - (ra + dr * t) - (rad ? th + rad[i] : th);
    if (d >= 0) { if (wet && d < .011 * wet[i]) { const e = d * .05; x[a] = X - e * (dx / l); x[a + 1] = Y - e * (dy / l); x[a + 2] = Z - e * (dz / l); } continue; }      // wet cloth clings
    const nx = dx / l, ny = dy / l, nz = dz / l; hits++; const X1 = X - d * nx, Y1 = Y - d * ny, Z1 = Z - d * nz, u = 1 - t, sx = mAx * u + mBx * t, sy = mAy * u + mBy * t, sz = mAz * u + mBz * t;
    let rx = X1 - prev[a] - sx, ry = Y1 - prev[a + 1] - sy, rz = Z1 - prev[a + 2] - sz; const rn = rx * nx + ry * ny + rz * nz; rx -= rn * nx; ry -= rn * ny; rz -= rn * nz;      // Coulomb friction, relative to the moving surface
    const m = Math.sqrt(rx * rx + ry * ry + rz * rz), q = m > 1e-9 ? Math.min(1, mu * -d / m) : 0; x[a] = X1 - rx * q; x[a + 1] = Y1 - ry * q; x[a + 2] = Z1 - rz * q;
  }
  return hits;
}
function collide(c, P, shapes, h, hN) {
  const { x, prev, w, n } = c, th = P.skin, t1 = c.subT, t0 = t1 - 1 / hN, mu = P.mu; let hits = 0; c.hits = 0;
  if (P.ground) for (let i = 0; i < n; i++) if (w[i]) { const a = i * 3, tg = i === c.load ? c.loadR : c.rad ? th + c.rad[i] : th; if (x[a + 1] < tg) { const d = tg - x[a + 1]; x[a + 1] = tg; const tx = x[a] - prev[a], tz = x[a + 2] - prev[a + 2], l = Math.hypot(tx, tz), q = l > 1e-9 ? Math.min(1, mu * d / l) : 0; x[a] -= tx * q; x[a + 2] -= tz * q; hits++; } }
  for (const s of shapes) {
    let cx, cy, cz, R;
    if (s.t === 'cone') {
      for (let k = 0; k < 3; k++) { PA[k] = s.pa[k] + (s.a[k] - s.pa[k]) * t0; PB[k] = s.pb[k] + (s.b[k] - s.pb[k]) * t0; QA[k] = s.pa[k] + (s.a[k] - s.pa[k]) * t1; QB[k] = s.pb[k] + (s.b[k] - s.pb[k]) * t1; }
      cx = (QA[0] + QB[0]) / 2; cy = (QA[1] + QB[1]) / 2; cz = (QA[2] + QB[2]) / 2; R = Math.hypot(QB[0] - QA[0], QB[1] - QA[1], QB[2] - QA[2]) / 2 + Math.max(s.ra, s.rb) + th;
    } else if (s.t === 'mesh') { meshCollide(c, P, s, h, hN); hits += c.hits - hits; continue; } else { cx = s.c[0]; cy = s.c[1]; cz = s.c[2]; R = Math.hypot(s.R, s.hh) + th; }
    if (c.rad) R += c.radMax;
    if (s.t === 'cone' && !P.ccd && !s.M) { hits += coneContact(c, s, cx, cy, cz, R, th, mu); continue; }
    let ix = 0, iy = 0, iz = 0;
    for (let i = 0; i < n; i++) {
      if (!w[i] || (s.arm && i < c.noArm)) continue; const a = i * 3, dx = x[a] - cx, dy = x[a + 1] - cy, dz = x[a + 2] - cz;
      if (P.ccd && s.t === 'cone') {
        // conservative advancement: walk the vertex along its path in the shape's own frame, never further than the distance to the surface
        const mx = (QA[0] - PA[0] + QB[0] - PB[0]) / 2, my = (QA[1] - PA[1] + QB[1] - PB[1]) / 2, mz = (QA[2] - PA[2] + QB[2] - PB[2]) / 2;
        const ox = prev[a] + mx, oy = prev[a + 1] + my, oz = prev[a + 2] + mz, vx = x[a] - ox, vy = x[a + 1] - oy, vz = x[a + 2] - oz, L = Math.sqrt(vx * vx + vy * vy + vz * vz);
        if (L > 1e-6 && dx * dx + dy * dy + dz * dz < (R + L) * (R + L)) {
          let t = 0, d = sdCone(ox, oy, oz, s, QA, QB, NO) - th, hit = false;
          if (d > 0) { for (let k = 0; k < 12 && t < 1; k++) { if (d < 2e-4) { hit = true; break; } t += d / L; if (t >= 1) break; d = sdCone(ox + vx * t, oy + vy * t, oz + vz * t, s, QA, QB, NO) - th; }
            if (hit) { const vn = vx * NO[0] + vy * NO[1] + vz * NO[2]; if (vn < 0) { const r = (1 - t) * vn; x[a] = ox + vx - r * NO[0]; x[a + 1] = oy + vy - r * NO[1]; x[a + 2] = oz + vz - r * NO[2]; if (s.M) { const q = c.m[i]; ix += q * r * NO[0]; iy += q * r * NO[1]; iz += q * r * NO[2]; } } } }
        }
      } else if (dx * dx + dy * dy + dz * dz > R * R) continue;
      const d = (s.t === 'cone' ? sdCone(x[a], x[a + 1], x[a + 2], s, QA, QB, NO) : sdDisc(x[a], x[a + 1], x[a + 2], s, NO)) - (c.rad ? th + c.rad[i] : th);
      if (d >= 0) { if (c.wet && s.t === 'cone' && d < .011 * c.wet[i]) { const k = d * .05; x[a] -= k * NO[0]; x[a + 1] -= k * NO[1]; x[a + 2] -= k * NO[2]; } continue; }      // wet cloth clings
      const nx = NO[0], ny = NO[1], nz = NO[2], t = NO[3]; hits++;
      x[a] -= d * nx; x[a + 1] -= d * ny; x[a + 2] -= d * nz;
      // Coulomb friction, relative to the moving surface
      let sx = 0, sy = 0, sz = 0; if (s.t === 'cone') { sx = (QA[0] - PA[0]) * (1 - t) + (QB[0] - PB[0]) * t; sy = (QA[1] - PA[1]) * (1 - t) + (QB[1] - PB[1]) * t; sz = (QA[2] - PA[2]) * (1 - t) + (QB[2] - PB[2]) * t; }
      let rx = x[a] - prev[a] - sx, ry = x[a + 1] - prev[a + 1] - sy, rz = x[a + 2] - prev[a + 2] - sz; const rn = rx * nx + ry * ny + rz * nz; rx -= rn * nx; ry -= rn * ny; rz -= rn * nz;
      const l = Math.sqrt(rx * rx + ry * ry + rz * rz), q = l > 1e-9 ? Math.min(1, mu * -d / l) : 0; x[a] -= rx * q; x[a + 1] -= ry * q; x[a + 2] -= rz * q;
      if (s.M) { const k = c.m[i]; ix += k * (d * nx + rx * q); iy += k * (d * ny + ry * q); iz += k * (d * nz + rz * q); }
    }
    if (s.M && (ix || iy || iz)) { const k = 1 / (s.M * h); s.v[0] += ix * k; s.v[1] += iy * k; s.v[2] += iz * k; s.touched = true; }
  }
  c.hits = hits;
}

// Pills against the threads between the points. A thin limb can pass between two points without touching either, so every triangle edge
// is tested as a line against the pill's own line. The side each edge was on at the start of the step decides which way it is pushed.
class LimbContact {
  build(c) { // unique triangle edges, rebuilt when the mesh changes
    const seen = new Set(), E = [], K = c.cap; for (let t = 0; t < c.nt; t++) for (let k = 0; k < 3; k++) { let a = c.tri[t * 3 + k], b = c.tri[t * 3 + (k + 1) % 3]; if (a > b) [a, b] = [b, a]; const q = a * K + b; if (!seen.has(q)) { seen.add(q); E.push(a, b); } } this.E = new Int32Array(E); this.rt = c.rt; this.nt = c.nt; this.near = [];
  }
  gather(c, P, shapes, dt) { // once a frame: which edges could reach which pill
    if (!this.E || this.rt !== c.rt || this.nt !== c.nt) this.build(c); const { x, v } = c, E = this.E, n = E.length / 2; if (!this.mx || this.mx.length < n * 4) this.mx = new Float64Array(n * 4); const M = this.mx; if (!this.sp || this.sp.length < c.cap) this.sp = new Float64Array(c.cap); const sp = this.sp;
    for (let i = 0; i < c.n; i++) { const a = i * 3; sp[i] = Math.min(.08, Math.sqrt(v[a] * v[a] + v[a + 1] * v[a + 1] + v[a + 2] * v[a + 2]) * dt); }
    for (let e = 0; e < n; e++) { const a = E[e * 2] * 3, b = E[e * 2 + 1] * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2]; M[e * 4] = x[a] + dx / 2; M[e * 4 + 1] = x[a + 1] + dy / 2; M[e * 4 + 2] = x[a + 2] + dz / 2; M[e * 4 + 3] = Math.sqrt(dx * dx + dy * dy + dz * dz) / 2 + Math.max(sp[E[e * 2]], sp[E[e * 2 + 1]]); }
    const pad = P.skin + .012; this.list = []; for (const s of shapes) { if (s.t !== 'cone' || !s.k) continue; const L = [], ax = s.a[0], ay = s.a[1], az = s.a[2], bx = s.b[0] - ax, by = s.b[1] - ay, bz = s.b[2] - az, l2 = bx * bx + by * by + bz * bz, R = Math.max(s.ra, s.rb) + pad + Math.hypot(s.a[0] - s.pa[0], s.a[1] - s.pa[1], s.a[2] - s.pa[2]) + Math.hypot(s.b[0] - s.pb[0], s.b[1] - s.pb[1], s.b[2] - s.pb[2]);
      for (let e = 0; e < n; e++) { if (s.arm && E[e * 2] < c.noArm) continue; const m = e * 4, qx = M[m] - ax, qy = M[m + 1] - ay, qz = M[m + 2] - az; let t = l2 > 1e-10 ? (qx * bx + qy * by + qz * bz) / l2 : 0; t = t < 0 ? 0 : t > 1 ? 1 : t; const dx = qx - t * bx, dy = qy - t * by, dz = qz - t * bz, r = R + M[m + 3]; if (dx * dx + dy * dy + dz * dz < r * r) L.push(E[e * 2], E[e * 2 + 1]); }
      if (L.length) this.list.push([s, L]); }
  }
  solve(c, P, N) {
    const { x, prev, w } = c, th = P.skin * .5, t1 = c.subT, t0 = t1 - 1 / N, mu = P.mu, o = SEG; let hits = 0;
    for (const [s, L] of this.list) {
      for (let k = 0; k < 3; k++) { PA[k] = s.pa[k] + (s.a[k] - s.pa[k]) * t0; PB[k] = s.pb[k] + (s.b[k] - s.pb[k]) * t0; QA[k] = s.pa[k] + (s.a[k] - s.pa[k]) * t1; QB[k] = s.pb[k] + (s.b[k] - s.pb[k]) * t1; }
      const rm = Math.max(s.ra, s.rb) + th, dr = s.rb - s.ra;
      for (let e = 0; e < L.length; e += 2) {
        const i = L[e], j = L[e + 1], a = i * 3, b = j * 3, wi = w[i], wj = w[j]; if (!(wi + wj)) continue;
        segSeg(QA, QB, x, a, b); const t = o[0], u = o[1]; let nx = o[2], ny = o[3], nz = o[4], l = Math.sqrt(nx * nx + ny * ny + nz * nz); const R = s.ra + dr * t + th;
        // where the same two spots were at the start of the step: if they swapped sides, the limb went through and has to be pushed back
        const ox = prev[a] + (prev[b] - prev[a]) * u - PA[0] - (PB[0] - PA[0]) * t, oy = prev[a + 1] + (prev[b + 1] - prev[a + 1]) * u - PA[1] - (PB[1] - PA[1]) * t, oz = prev[a + 2] + (prev[b + 2] - prev[a + 2]) * u - PA[2] - (PB[2] - PA[2]) * t, dot = nx * ox + ny * oy + nz * oz;
        let d; if (dot < 0 && l < rm * 2 && t > 0 && t < 1) { nx = -nx; ny = -ny; nz = -nz; d = -l - R; } else { if (l >= R) continue; d = l - R; } if (l < 1e-6) { nx = ox; ny = oy; nz = oz; l = Math.sqrt(ox * ox + oy * oy + oz * oz) || 1e-9; }
        nx /= l; ny /= l; nz /= l; const v = 1 - u, W = wi * v * v + wj * u * u; if (W < 1e-9) continue; hits++; const q = -d / W, p = q * wi * v, r = q * wj * u; x[a] += nx * p; x[a + 1] += ny * p; x[a + 2] += nz * p; x[b] += nx * r; x[b + 1] += ny * r; x[b + 2] += nz * r;
        const sx = (QA[0] - PA[0]) * (1 - t) + (QB[0] - PB[0]) * t, sy = (QA[1] - PA[1]) * (1 - t) + (QB[1] - PB[1]) * t, sz = (QA[2] - PA[2]) * (1 - t) + (QB[2] - PB[2]) * t; let fx = (x[a] - prev[a]) * v + (x[b] - prev[b]) * u - sx, fy = (x[a + 1] - prev[a + 1]) * v + (x[b + 1] - prev[b + 1]) * u - sy, fz = (x[a + 2] - prev[a + 2]) * v + (x[b + 2] - prev[b + 2]) * u - sz; const fn = fx * nx + fy * ny + fz * nz; fx -= fn * nx; fy -= fn * ny; fz -= fn * nz;
        const m = Math.sqrt(fx * fx + fy * fy + fz * fz), f = m > 1e-9 ? Math.min(1, mu * -d / m) / W : 0, f0 = f * wi * v, f1 = f * wj * u; x[a] -= fx * f0; x[a + 1] -= fy * f0; x[a + 2] -= fz * f0; x[b] -= fx * f1; x[b + 1] -= fy * f1; x[b + 2] -= fz * f1;
      }
    }
    c.edgeHits = hits;
  }
}
const SEG = new Float64Array(5);
function segSeg(A, B, x, a, b) { // closest spots on the line A-B and the cloth edge a-b; leaves where they are and the gap between them
  const d1x = B[0] - A[0], d1y = B[1] - A[1], d1z = B[2] - A[2], d2x = x[b] - x[a], d2y = x[b + 1] - x[a + 1], d2z = x[b + 2] - x[a + 2], rx = A[0] - x[a], ry = A[1] - x[a + 1], rz = A[2] - x[a + 2];
  const p = d1x * d1x + d1y * d1y + d1z * d1z, e = d2x * d2x + d2y * d2y + d2z * d2z, f = d2x * rx + d2y * ry + d2z * rz; let s = 0, t = 0;
  if (e < 1e-12) { s = p > 1e-10 ? -(d1x * rx + d1y * ry + d1z * rz) / p : 0; s = s < 0 ? 0 : s > 1 ? 1 : s; } else if (p < 1e-10) { t = f / e; t = t < 0 ? 0 : t > 1 ? 1 : t; } else {
    const c = d1x * rx + d1y * ry + d1z * rz, g = d1x * d2x + d1y * d2y + d1z * d2z, D = p * e - g * g; s = D > 1e-12 ? (g * f - c * e) / D : 0; s = s < 0 ? 0 : s > 1 ? 1 : s; t = (g * s + f) / e; if (t < 0) { t = 0; s = -c / p; s = s < 0 ? 0 : s > 1 ? 1 : s; } else if (t > 1) { t = 1; s = (g - c) / p; s = s < 0 ? 0 : s > 1 ? 1 : s; } }
  SEG[0] = s; SEG[1] = t; SEG[2] = x[a] + d2x * t - A[0] - d1x * s; SEG[3] = x[a + 1] + d2y * t - A[1] - d1y * s; SEG[4] = x[a + 2] + d2z * t - A[2] - d1z * s;
}

// ---------------------------------------------------------------- self collision
// Broad phase once per frame (spatial hash), then narrow phase every substep on the cached pairs.
class Pairs {
  constructor() { this.pp = new Int32Array(60000); this.vt = new Int32Array(120000); this.np = 0; this.nv = 0; }
  build(c, P, dt) {
    const cross = P.self === 'off', lay = c.layer;      // with self collision off, only separate layers meet
    const { x, v, n, tri, nt } = c; let vm = 0; for (let i = 0; i < n; i++) { const s = v[i * 3] ** 2 + v[i * 3 + 1] ** 2 + v[i * 3 + 2] ** 2; if (s > vm) vm = s; }
    const th = P.thick, R = th + Math.min(c.h0 * .35, Math.sqrt(vm) * dt * .5), cs = Math.max(R, c.h0 * .8), H = this.H = 4096, inv = 1 / cs;
    if (!this.start) { this.start = new Int32Array(H + 1); } if (!this.ent || this.ent.length < n) { this.ent = new Int32Array(c.cap); this.key = new Int32Array(c.cap); }
    const st = this.start.fill(0), hk = (a, b, d) => ((a * 73856093) ^ (b * 19349663) ^ (d * 83492791)) & (H - 1);
    for (let i = 0; i < n; i++) { const k = this.key[i] = hk(Math.floor(x[i * 3] * inv), Math.floor(x[i * 3 + 1] * inv), Math.floor(x[i * 3 + 2] * inv)); st[k]++; }
    let s = 0; for (let k = 0; k < H; k++) { s += st[k]; st[k] = s; } st[H] = s; for (let i = 0; i < n; i++) this.ent[--st[this.key[i]]] = i;
    this.np = this.nv = 0; const G = c.g, pt = c.partOf, tw = c.twin, near = (a, b) => (cross && pt[a] === pt[b]) || near1(a, b) || (tw[a] >= 0 && (tw[a] === b || near1(tw[a], b))), near1 = (a, b) => !c.torn && pt[a] === pt[b] && Math.abs(G[a * 2] - G[b * 2]) < P.ring && Math.abs(G[a * 2 + 1] - G[b * 2 + 1]) < P.ring;
    if (P.self === 'points') {
      const D = this.D = Math.min(c.h0 * .95, Math.max(th, c.h0 * .85)), r2 = (D + R - th) ** 2;
      const q = Math.ceil((D + R - th) * inv);
      for (let i = 0; i < n; i++) {
        const X = x[i * 3], Y = x[i * 3 + 1], Z = x[i * 3 + 2], a = Math.floor(X * inv), b = Math.floor(Y * inv), d = Math.floor(Z * inv);
        for (let e = -q; e <= q; e++) for (let f = -q; f <= q; f++) for (let g = -q; g <= q; g++) { const k = hk(a + e, b + f, d + g); for (let u = st[k]; u < st[k + 1]; u++) { const j = this.ent[u]; if (j <= i || this.np > 29990) continue; const dx = x[j * 3] - X, dy = x[j * 3 + 1] - Y, dz = x[j * 3 + 2] - Z; if (dx * dx + dy * dy + dz * dz < r2 && !near(i, j)) { this.pp[this.np * 2] = i; this.pp[this.np * 2 + 1] = j; this.np++; } } }
      }
      return;
    }
    const ent = this.ent, vt = this.vt, ring = P.ring, whole = !c.torn, M = H - 1; let nv = 0;
    if (!this.cx || this.cx.length < n) { this.cx = new Int32Array(c.cap); this.cy = new Int32Array(c.cap); this.cz = new Int32Array(c.cap); } const { cx, cy, cz } = this; for (let i = 0; i < n; i++) { cx[i] = Math.floor(x[i * 3] * inv); cy[i] = Math.floor(x[i * 3 + 1] * inv); cz[i] = Math.floor(x[i * 3 + 2] * inv); }
    for (let t = 0; t < nt; t++) {
      const i = tri[t * 3], j = tri[t * 3 + 1], k = tri[t * 3 + 2], a = i * 3, b = j * 3, d = k * 3, x0 = x[a], y0 = x[a + 1], z0 = x[a + 2], x1 = x[b], y1 = x[b + 1], z1 = x[b + 2], x2 = x[d], y2 = x[d + 1], z2 = x[d + 2];
      const lx = Math.floor((Math.min(x0, x1, x2) - R) * inv), hx = Math.floor((Math.max(x0, x1, x2) + R) * inv), ly = Math.floor((Math.min(y0, y1, y2) - R) * inv), hy = Math.floor((Math.max(y0, y1, y2) + R) * inv), lz = Math.floor((Math.min(z0, z1, z2) - R) * inv), hz = Math.floor((Math.max(z0, z1, z2) + R) * inv); if (hx - lx > 6 || hy - ly > 6 || hz - lz > 6) continue;
      const ax = x1 - x0, ay = y1 - y0, az = z1 - z0, bx = x2 - x0, by = y2 - y0, bz = z2 - z0; let mx = ay * bz - az * by, my = az * bx - ax * bz, mz = ax * by - ay * bx; const ml = Math.sqrt(mx * mx + my * my + mz * mz) || 1; mx /= ml; my /= ml; mz /= ml; const m0 = mx * x0 + my * y0 + mz * z0, pi = pt[i], gi = G[i * 2], gj = G[i * 2 + 1];
      for (let e = lx; e <= hx; e++) for (let f = ly; f <= hy; f++) for (let g = lz; g <= hz; g++) {
        const q = ((e * 73856093) ^ (f * 19349663) ^ (g * 83492791)) & M;
        for (let u = st[q], end = st[q + 1]; u < end; u++) {
          const p = ent[u]; if (cx[p] !== e || cy[p] !== f || cz[p] !== g || p === i || p === j || p === k) continue; const P3 = p * 3; if (Math.abs(mx * x[P3] + my * x[P3 + 1] + mz * x[P3 + 2] - m0) > R) continue;
          if (pt[p] === pi && (cross || (whole && Math.abs(G[p * 2] - gi) < ring && Math.abs(G[p * 2 + 1] - gj) < ring))) continue;
          const w2 = tw[p]; if (w2 >= 0 && (w2 === i || (whole && pt[w2] === pi && Math.abs(G[w2 * 2] - gi) < ring && Math.abs(G[w2 * 2 + 1] - gj) < ring))) continue; if (nv > 59990) continue; vt[nv * 2] = p; vt[nv * 2 + 1] = t; nv++;
        }
      }
    }
    this.nv = nv;
  }
  solve(c, P) {
    const { x, prev, w, tri } = c; let hits = 0;
    if (P.self === 'points') {
      const D = this.D, pp = this.pp;
      for (let k = 0; k < this.np; k++) {
        const i = pp[k * 2], j = pp[k * 2 + 1], W = w[i] + w[j]; if (!W) continue; const a = i * 3, b = j * 3, dx = x[b] - x[a], dy = x[b + 1] - x[a + 1], dz = x[b + 2] - x[a + 2], l2 = dx * dx + dy * dy + dz * dz; if (l2 >= D * D || l2 < 1e-14) continue;
        const l = Math.sqrt(l2), q = .5 * (D - l) / l / W, p = q * w[i], r = q * w[j]; x[a] -= dx * p; x[a + 1] -= dy * p; x[a + 2] -= dz * p; x[b] += dx * r; x[b + 1] += dy * r; x[b + 2] += dz * r; hits++;
        // friction: average the two displacements a little
        for (let d = 0; d < 3; d++) { const va = x[a + d] - prev[a + d], vb = x[b + d] - prev[b + d], m = (va + vb) / 2; if (w[i]) x[a + d] += (m - va) * .05; if (w[j]) x[b + d] += (m - vb) * .05; }
      }
      c.selfHits = hits; return;
    }
    const th = P.thick, vt = this.vt, bound = P.self === 'bound', lay = c.layer, pt = c.partOf, mu = P.selfMu, tg = P.untangle ? c.tg : null, tArea = c.tArea, far = th * 3, oldK = UT.old;
    for (let k = 0; k < this.nv; k++) {
      const p = vt[k * 2], t = vt[k * 2 + 1] * 3, i = tri[t], j = tri[t + 1], l = tri[t + 2], P3 = p * 3, a = i * 3, b = j * 3, d = l * 3;
      const e1x = x[b] - x[a], e1y = x[b + 1] - x[a + 1], e1z = x[b + 2] - x[a + 2], e2x = x[d] - x[a], e2y = x[d + 1] - x[a + 1], e2z = x[d + 2] - x[a + 2];
      let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; const A2 = nx * nx + ny * ny + nz * nz; const ta = tArea[vt[k * 2 + 1]]; if (A2 < 1e-16 || A2 > 40 * ta * ta) continue; const il = 1 / Math.sqrt(A2); nx *= il; ny *= il; nz *= il;
      const qx = x[P3] - x[a], qy = x[P3 + 1] - x[a + 1], qz = x[P3 + 2] - x[a + 2], ds = qx * nx + qy * ny + qz * nz; if (Math.abs(ds) > far && !bound) continue;
      const cx = qy * e2z - qz * e2y, cy = qz * e2x - qx * e2z, cz = qx * e2y - qy * e2x, u = (cx * nx + cy * ny + cz * nz) * il;
      const hx = e1y * qz - e1z * qy, hy = e1z * qx - e1x * qz, hz = e1x * qy - e1y * qx, v = (hx * nx + hy * ny + hz * nz) * il, z = 1 - u - v; if (u < -.02 || v < -.02 || z < -.02) continue;
      // which side was the vertex on at the start of the step?
      const px = prev[b] - prev[a], py = prev[b + 1] - prev[a + 1], pz = prev[b + 2] - prev[a + 2], rx = prev[d] - prev[a], ry = prev[d + 1] - prev[a + 1], rz = prev[d + 2] - prev[a + 2];
      let mx = py * rz - pz * ry, my = pz * rx - px * rz, mz = px * ry - py * rx; const ml = Math.sqrt(mx * mx + my * my + mz * mz) || 1e-12; const dp = ((prev[P3] - prev[a]) * mx + (prev[P3 + 1] - prev[a + 1]) * my + (prev[P3 + 2] - prev[a + 2]) * mz) / ml;
      if (tg && tg[p] && !(lay && pt[p] !== pt[i])) continue;                      // crossed cloth has no reliable side, so leave it to the untangler
      let sg = dp >= 0 ? 1 : -1; const gap = Math.abs(dp), pa = pt[p], pb = pt[i], ordered = lay && pa !== pb && lay[pa] !== lay[pb];
      if (ordered && gap < th * 1.5) { const o = c.parts[pb].out || 1, rx = x[P3] - P.cx, rz = x[P3 + 2] - P.cz, up = (nx * rx + nz * rz) * o; if (up > .35 * Math.sqrt(rx * rx + rz * rz)) sg = o * (lay[pa] > lay[pb] ? 1 : -1); }       // layers know which side they belong on, wherever the cloth faces outwards
      let want = th, now = ds * sg;
      if (bound && !ordered) want = Math.max(Math.min(th, gap + th * .15), gap * .55);   // displacement bound: never close more than 45% of the gap in one step
      if (now >= want) continue; if (now < -th * (ordered ? 2 : 1) && !bound) continue;                      // already through: pushing harder only knots it up
      const W = w[p] + Math.abs(w[i] * z) + Math.abs(w[j] * u) + Math.abs(w[l] * v); if (W < 1e-9) continue; const s = Math.min((want - now) * .8, th * .4) * sg / W; hits++;
      if (mu > 0) {
        const f0 = x[P3] - prev[P3] - z * (x[a] - prev[a]) - u * (x[b] - prev[b]) - v * (x[d] - prev[d]), f1 = x[P3 + 1] - prev[P3 + 1] - z * (x[a + 1] - prev[a + 1]) - u * (x[b + 1] - prev[b + 1]) - v * (x[d + 1] - prev[d + 1]), f2 = x[P3 + 2] - prev[P3 + 2] - z * (x[a + 2] - prev[a + 2]) - u * (x[b + 2] - prev[b + 2]) - v * (x[d + 2] - prev[d + 2]);
        const qn = f0 * nx + f1 * ny + f2 * nz, a1 = f0 - qn * nx, b1 = f1 - qn * ny, c1 = f2 - qn * nz, ql = Math.sqrt(a1 * a1 + b1 * b1 + c1 * c1), r = ql > 1e-9 ? Math.min(1, mu * (want - now) / ql) * .5 / W : 0, t0 = r * a1, t1 = r * b1, t2 = r * c1, wp = w[p], wi = w[i], wj = w[j], wl = w[l];
        x[P3] -= t0 * wp; x[P3 + 1] -= t1 * wp; x[P3 + 2] -= t2 * wp; x[a] += t0 * wi * z; x[a + 1] += t1 * wi * z; x[a + 2] += t2 * wi * z; x[b] += t0 * wj * u; x[b + 1] += t1 * wj * u; x[b + 2] += t2 * wj * u; x[d] += t0 * wl * v; x[d + 1] += t1 * wl * v; x[d + 2] += t2 * wl * v;
      }
      const sp = s * w[p], si = s * w[i] * z, sj = s * w[j] * u, sl = s * w[l] * v;
      x[P3] += sp * nx; x[P3 + 1] += sp * ny; x[P3 + 2] += sp * nz; x[a] -= si * nx; x[a + 1] -= si * ny; x[a + 2] -= si * nz; x[b] -= sj * nx; x[b + 1] -= sj * ny; x[b + 2] -= sj * nz; x[d] -= sl * nx; x[d + 1] -= sl * ny; x[d + 2] -= sl * nz;
      // the part of the push that only undoes old overlap moves the past as well, so it adds no speed
      const old = Math.max(0, Math.min(1, (want - dp * sg) / Math.max(1e-9, want - now))); if (old > 0) { const T = old * oldK, q0 = nx * T, q1 = ny * T, q2 = nz * T; prev[P3] += sp * q0; prev[P3 + 1] += sp * q1; prev[P3 + 2] += sp * q2; prev[a] -= si * q0; prev[a + 1] -= si * q1; prev[a + 2] -= si * q2; prev[b] -= sj * q0; prev[b + 1] -= sj * q1; prev[b + 2] -= sj * q2; prev[d] -= sl * q0; prev[d + 1] -= sl * q1; prev[d + 2] -= sl * q2; }
    }
    c.selfHits = hits;
  }
}

// ---------------------------------------------------------------- one frame of one cloth
// Finished seams do not stretch: each stitched pair is drawn fully together before contact, so no limb can slip out between them
function stitch(c) {
  const { x, w, sa, sb, sl } = c; for (let s = c.s0[3]; s < c.s0[4]; s++) { const i = sa[s], j = sb[s], W = w[i] + w[j]; if (!W || sl[s] > 1e-3) continue; const a = i * 3, b = j * 3, p = w[i] / W, q = w[j] / W; for (let k = 0; k < 3; k++) { const d = x[b + k] - x[a + k]; x[a + k] += d * p; x[b + k] -= d * q; } }
}
function stepCloth(c, P, dt, env) {
  if (c.dirty) { c.dirty = false; c.rebuild(); }
  setStiffness(c, P);
  const N = P.substeps, h = dt / N, vel = FORCE_BASED[P.solver], fn = Solve[P.solver];
  env.wind.sample(c, P);
  const pairs = P.self !== 'off' || c.layer, drive = c.skin && P.drive > 0; if (pairs) { c.pairs = c.pairs || new Pairs(); c.pairs.build(c, P, dt); }
  const limb = P.edges && c.body ? c.limb || (c.limb = new LimbContact()) : null; if (limb) limb.gather(c, P, env.shapes, dt);
  if (P.untangle) for (let k = 0; k < UT.n; k++) if (!(c.unt = c.unt || new Untangler()).run(c, P)) break;
  for (let s = 0; s < N; s++) {
    c.subT = (s + 1) / N;
    carry(c, env.carry, N); if (c.skin) skinNow(c, c.subT);
    env.wind.force(c, P, h);
    fn(c, P, h);
    if (vel) c.xs.set(c.x);
    // solvers that finish before contact is known get a few clean-up rounds, so contact does not tear the shape apart
    const rounds = LATE_CONTACT[P.solver] && env.shapes.length ? 3 : 1;
    for (let r = 0; r < rounds; r++) {
      if (P.limit === 'provot' || P.limit === 'both') strainLimit(c, P.limitAt, 4);
      if (P.limit === 'lra' || P.limit === 'both' || P.limit === 'geo') tethers(c, P);
      if (P.area > 0) areaPass(c, P);
      if (c.vol0 && P.fill > 0) volumePass(c, P);
      if (drive && r === 0) drivePass(c, P, h);
      if (c.vf.length) faceSprings(c, P, h);
      if (c.ropes) ropePass(c, P);
      skinLimits(c, P);
      if (pairs) c.pairs.solve(c, P);
      if (limb) { if (c.sewn && c.sewT > .75) stitch(c); limb.solve(c, P, N); }
      collide(c, P, env.shapes, h, N);
    }
    const { x, v, xs, prev } = c, n3 = c.n * 3, ih = 1 / h;
    if (vel) for (let i = 0; i < n3; i++) v[i] += (x[i] - xs[i]) * ih; else for (let i = 0; i < n3; i++) v[i] = (x[i] - prev[i]) * ih;
    if (drive && P.driveD > 0) driveDamp(c, P, h, dt);
    // damping: air drag on everything, plus friction between neighbouring threads
    const da = Math.exp(-P.drag * h); if (da < 1) for (let i = 0; i < n3; i++) v[i] *= da;
    if (!P.unsafe) for (let i = 0; i < n3; i += 3) { const q = v[i] * v[i] + v[i + 1] * v[i + 1] + v[i + 2] * v[i + 2]; if (q > 484) { const k = 22 / Math.sqrt(q); v[i] *= k; v[i + 1] *= k; v[i + 2] *= k; } }
    if (P.inner > 0) innerDamp(c, Math.min(.45, P.inner * h * 60));
  }
  for (let i = 0; i < c.n * 3; i++) c.pinA[i] = c.pinB[i];
  if (c.skin) c.skinP.set(c.skin);
  if (P.crease > 0 && P.bend === 'dihedral') creaseStep(c, P, dt);
  if (P.tear > 0) c.tear(P.tear); else if (P.rescue > 0 && !P.unsafe) rescue(c, P.rescue);
}
function innerDamp(c, k) {
  const { v, w, sa, sb } = c, e = c.s0[2];
  for (let s = 0; s < e; s++) { const ia = sa[s], ib = sb[s], W = w[ia] + w[ib]; if (!W) continue; const a = ia * 3, b = ib * 3, p = k * .25 * w[ia] / W, q = k * .25 * w[ib] / W, r0 = v[b] - v[a], r1 = v[b + 1] - v[a + 1], r2 = v[b + 2] - v[a + 2]; v[a] += p * r0; v[b] -= q * r0; v[a + 1] += p * r1; v[b + 1] -= q * r1; v[a + 2] += p * r2; v[b + 2] -= q * r2; }
}

if (typeof module !== 'undefined') module.exports = { Cloth, Solve, FABRICS, stepCloth, hingeAngle, Skyline, Pairs, FORCE_BASED, setStiffness };
