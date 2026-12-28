// Air: turbulence models that say how the wind moves, and force models that say how it pushes cloth.
'use strict';
const RHO_AIR = 1.2;

// Gradient noise with analytic derivatives -> curl noise (Bridson 2007)
const PERM = (() => { const p = new Uint8Array(512); let s = 1234567; const r = () => (s = (s * 16807) % 2147483647) / 2147483647; const a = Array.from({ length: 256 }, (_, i) => i); for (let i = 255; i > 0; i--) { const j = (r() * (i + 1)) | 0; [a[i], a[j]] = [a[j], a[i]]; } for (let i = 0; i < 512; i++) p[i] = a[i & 255]; return p; })();
const GX = [1, -1, 1, -1, 1, -1, 1, -1, 0, 0, 0, 0], GY = [1, 1, -1, -1, 0, 0, 0, 0, 1, -1, 1, -1], GZ = [0, 0, 0, 0, 1, 1, -1, -1, 1, 1, -1, -1];
const ND = [0, 0, 0];
function noiseD(x, y, z) {
  const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z), u = x - i, v = y - j, w = z - k;
  const A = t => t * t * t * (t * (t * 6 - 15) + 10), B = t => 30 * t * t * (t * (t - 2) + 1), a = A(u), b = A(v), c = A(w), da = B(u), db = B(v), dc = B(w);
  let dx = 0, dy = 0, dz = 0;
  for (let n = 0; n < 8; n++) {
    const p = n & 1, q = (n >> 1) & 1, r = n >> 2, g = PERM[PERM[PERM[(i + p) & 255] + ((j + q) & 255)] + ((k + r) & 255)] % 12;
    const d = GX[g] * (u - p) + GY[g] * (v - q) + GZ[g] * (w - r), wa = p ? a : 1 - a, wb = q ? b : 1 - b, wc = r ? c : 1 - c;
    dx += (p ? da : -da) * wb * wc * d + wa * wb * wc * GX[g]; dy += wa * (q ? db : -db) * wc * d + wa * wb * wc * GY[g]; dz += wa * wb * (r ? dc : -dc) * d + wa * wb * wc * GZ[g];
  }
  ND[0] = dx; ND[1] = dy; ND[2] = dz;
}
function curl(x, y, z, o) {
  noiseD(x, y, z); const a1 = ND[1], a2 = ND[2]; noiseD(x + 31.4, y + 17.7, z - 9.2); const b0 = ND[0], b2 = ND[2]; noiseD(x - 12.9, y + 71.3, z + 44.6); const c0 = ND[0], c1 = ND[1];
  o[0] = c1 - b2; o[1] = a2 - c0; o[2] = b0 - a1;
}

// 2D stable-fluids tunnel (Stam 1999) on a horizontal slice, coupled both ways to the cloth
class Tunnel {
  constructor() { this.nx = 96; this.nz = 54; const n = this.nx * this.nz; for (const k of ['u', 'w', 'u0', 'w0', 'p', 'd', 'sn', 'sx', 'sz', 'su', 'sw', 'om', 'solid']) this[k] = new Float32Array(n); this.setup([0, 0, 0], 1, 0, 1); }
  setup(o, cx, cz, s) { this.o = o; this.cx = cx; this.cz = cz; this.h = .046 * s; this.x0 = -16 * this.h; this.z0 = -this.nz / 2 * this.h; this.fresh = true; }
  // world -> tunnel axes (x runs with the wind)
  local(x, z) { const a = x - this.o[0], b = z - this.o[2]; return [a * this.cx + b * this.cz, -a * this.cz + b * this.cx]; }
  bil(f, gx, gz) { const { nx, nz } = this; gx = Math.max(.5, Math.min(nx - 1.5, gx)); gz = Math.max(.5, Math.min(nz - 1.5, gz)); const i = gx | 0, j = gz | 0, a = gx - i, b = gz - j, k = j * nx + i; return (f[k] * (1 - a) + f[k + 1] * a) * (1 - b) + (f[k + nx] * (1 - a) + f[k + nx + 1] * a) * b; }
  step(U, dt, cloth, poleR) {
    const { nx, nz, h, u, w, u0, w0, p, d, sn, sx, sz, su, sw, om } = this, N = nx * nz;
    if (this.fresh) { u.fill(U); w.fill(0); this.fresh = false; }
    // rasterise the cloth: each triangle leaves its normal, speed and coverage in the cells it touches
    sn.fill(0); sx.fill(0); sz.fill(0); su.fill(0); sw.fill(0);
    if (cloth) {
      const { x, v, tri, nt } = cloth; let lo = 1e9, hi = -1e9; for (let i = 0; i < cloth.n; i++) { const y = x[i * 3 + 1]; if (y < lo) lo = y; if (y > hi) hi = y; } const inv = 1 / (h * Math.max(.2, hi - lo));
      for (let t = 0; t < nt; t++) {
        const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, c = tri[t * 3 + 2] * 3, X = (x[a] + x[b] + x[c]) / 3, Z = (x[a + 2] + x[b + 2] + x[c + 2]) / 3, [lx, lz] = this.local(X, Z), gx = (lx - this.x0) / h, gz = (lz - this.z0) / h;
        if (gx < 1 || gz < 1 || gx > nx - 2 || gz > nz - 2) continue;
        const e1x = x[b] - x[a], e1y = x[b + 1] - x[a + 1], e1z = x[b + 2] - x[a + 2], e2x = x[c] - x[a], e2y = x[c + 1] - x[a + 1], e2z = x[c + 2] - x[a + 2], nX = (e1y * e2z - e1z * e2y) / 2, nZ = (e1x * e2y - e1y * e2x) / 2;
        const vx = (v[a] + v[b] + v[c]) / 3, vz = (v[a + 2] + v[b + 2] + v[c + 2]) / 3, A = Math.hypot(nX, nZ); let lnx = nX * this.cx + nZ * this.cz, lnz = -nX * this.cz + nZ * this.cx; if (lnz < 0) { lnx = -lnx; lnz = -lnz; }
        const lu = vx * this.cx + vz * this.cz, lw = -vx * this.cz + vz * this.cx, i = gx | 0, j = gz | 0, fa = gx - i, fb = gz - j;
        for (let q = 0; q < 4; q++) { const wt = ((q & 1) ? fa : 1 - fa) * ((q >> 1) ? fb : 1 - fb), k = (j + (q >> 1)) * nx + i + (q & 1); sn[k] += wt * A * inv; sx[k] += wt * lnx; sz[k] += wt * lnz; su[k] += wt * A * lu; sw[k] += wt * A * lw; }
        this._A = A;
      }
      for (let k = 0; k < N; k++) if (sn[k] > 0) { const q = Math.hypot(sx[k], sz[k]) || 1, A = sn[k] / inv; sx[k] /= q; sz[k] /= q; su[k] /= A; sw[k] /= A; }
    }
    // advect
    u0.set(u); w0.set(w); const q = dt / h;
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i, X = i - u0[k] * q, Z = j - w0[k] * q; u[k] = this.bil(u0, X, Z); w[k] = this.bil(w0, X, Z); }
    // vorticity confinement puts back the small eddies that advection smears out
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; om[k] = (w[k + 1] - w[k - 1] - u[k + nx] + u[k - nx]) / (2 * h); }
    for (let j = 2; j < nz - 2; j++) for (let i = 2; i < nx - 2; i++) { const k = j * nx + i, a = Math.abs(om[k + 1]) - Math.abs(om[k - 1]), b = Math.abs(om[k + nx]) - Math.abs(om[k - nx]), l = Math.hypot(a, b) + 1e-4, e = .22 * h * dt * om[k]; u[k] += b / l * e; w[k] -= a / l * e; }
    // immersed boundary: no flow through the cloth, no flow inside the pole
    const pr = poleR / h;
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) {
      const k = j * nx + i;
      if (sn[k] > .02) { const b = Math.min(.92, sn[k] * 1.1), r = ((u[k] - su[k]) * sx[k] + (w[k] - sw[k]) * sz[k]) * b; u[k] -= r * sx[k]; w[k] -= r * sz[k]; }
      const X = i + this.x0 / h, Z = j + this.z0 / h; if (X * X + Z * Z < pr * pr) { u[k] = 0; w[k] = 0; }
    }
    for (let j = 0; j < nz; j++) { u[j * nx] = u[j * nx + 1] = U; w[j * nx] = 0; w[j * nx + 1] = (Math.sin(this.t = (this.t || 0) + dt * .02) * .02 + (Math.random() - .5) * .04) * U; const k = j * nx + nx - 1; u[k] = Math.max(0, u[k - 1]); w[k] = w[k - 1]; }
    for (let i = 0; i < nx; i++) { u[i] = u[i + nx]; u[(nz - 1) * nx + i] = u[(nz - 2) * nx + i]; w[i] = w[(nz - 1) * nx + i] = 0; }
    // pressure projection, red-black Gauss-Seidel with over-relaxation, warm started
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; d[k] = .5 * h * (u[k + 1] - u[k - 1] + w[k + nx] - w[k - nx]); }
    for (let it = 0; it < 14; it++) for (let c = 0; c < 2; c++) for (let j = 1; j < nz - 1; j++) for (let i = 1 + ((j + c) & 1); i < nx - 1; i += 2) { const k = j * nx + i; p[k] += 1.6 * ((p[k - 1] + p[k + 1] + p[k - nx] + p[k + nx] - d[k]) * .25 - p[k]); }
    for (let j = 0; j < nz; j++) { p[j * nx] = p[j * nx + 1]; p[j * nx + nx - 1] = 0; }
    for (let i = 0; i < nx; i++) { p[i] = p[i + nx]; p[(nz - 1) * nx + i] = p[(nz - 2) * nx + i]; }
    for (let j = 1; j < nz - 1; j++) for (let i = 1; i < nx - 1; i++) { const k = j * nx + i; u[k] -= (p[k + 1] - p[k - 1]) / (2 * h); w[k] -= (p[k + nx] - p[k - nx]) / (2 * h); }
    const mx = 3.5 * U + 1; for (let k = 0; k < N; k++) { u[k] = Math.max(-mx, Math.min(mx, u[k])); w[k] = Math.max(-mx, Math.min(mx, w[k])); }
    this.dt = dt;
  }
}

// Air scooped up by a falling canopy piles up inside it: stagnation pressure, half rho v squared, pushing outwards
function ramAir(c, w) { let vy = 0, k = 0; for (let i = 0; i < c.n; i += 5) if (i !== c.load) { vy += c.v[i * 3 + 1]; k++; } vy = Math.max(0, -vy / k); return .5 * RHO_AIR * vy * vy * .85; }

class Wind {
  constructor() {
    this.speed = 7; this.angle = 0; this.gust = .35; this.model = 'fourier'; this.aero = 'liftdrag'; this.t = 0; this.g = 9.81; this.amb = 1;
    this.cd = 1.1; this.cl = .9; this.cf = .03; this.vort = []; this.nextShed = 0; this.side = 1; this.tunnel = new Tunnel(); this.tun = false; this.poleR = .03; this.at = [0, 0, 0];
    // random Fourier modes with a Kolmogorov -5/3 spectrum (Kraichnan 1970): every mode is divergence-free
    let s = 99; const r = () => (s = (s * 16807) % 2147483647) / 2147483647;
    this.modes = Array.from({ length: 14 }, (_, i) => { const k = 1.1 * Math.pow(1.32, i), th = Math.acos(2 * r() - 1), ph = 6.283 * r(), d = [Math.sin(th) * Math.cos(ph), Math.cos(th), Math.sin(th) * Math.sin(ph)], q = [r() - .5, r() - .5, r() - .5], z = [d[1] * q[2] - d[2] * q[1], d[2] * q[0] - d[0] * q[2], d[0] * q[1] - d[1] * q[0]], l = Math.hypot(...z), a = Math.pow(k, -1 / 3); return { k: d.map(e => e * k), a: z.map(e => e / l * a), p: 6.283 * r(), o: .4 * Math.pow(k, 2 / 3) }; });
    const e = Math.sqrt(this.modes.reduce((q, m) => q + (m.a[0] ** 2 + m.a[1] ** 2 + m.a[2] ** 2) / 2, 0) / 3); this.modes.forEach(m => m.a = m.a.map(v => v / e));
    this.gm = Array.from({ length: 9 }, (_, i) => ({ f: .11 * Math.pow(1.62, i), a: Math.pow(1.62, -i / 3), p: 6.28 * r() }));
    const ge = Math.sqrt(this.gm.reduce((q, m) => q + m.a * m.a / 2, 0)); this.gm.forEach(m => m.a /= ge);
  }
  dir() { return [Math.cos(this.angle), Math.sin(this.angle)]; }
  setup(at, poleR, scale) { this.at = at; this.poleR = poleR; this.scale = scale || 1; this.vort = []; const [c, s] = this.dir(); this.tunnel.setup(at, c, s, this.scale); }
  gustNow(t) { let g = 0; for (const m of this.gm) g += m.a * Math.sin(6.283 * m.f * t + m.p); return g; }
  tick(dt, cloth) {
    this.t += dt; const U = this.speed, [c, s] = this.dir();
    if (this.model === 'street') {
      const D = .22 * (this.scale || 1); this.nextShed -= dt * .21 * U / D * 2;                       // Strouhal number 0.21, two vortices per cycle
      if (this.nextShed <= 0 && U > .3) { this.nextShed = 1; this.side = -this.side; this.vort.push({ x: .02, z: this.side * D * .32, g: this.side * U * D * 1.7, a: 0 }); }
      for (const v of this.vort) { v.x += .82 * U * dt; v.a += dt; } this.vort = this.vort.filter(v => v.x < 5 * (this.scale || 1));
    }
    if (this.model === 'tunnel') {
      const T = this.tunnel; if (T.cx !== c || T.cz !== s) T.setup(this.at, c, s, this.scale); T.step(U, dt, cloth, Math.max(this.poleR, .07));
    }
  }
  at3(x, y, z, o) {                                       // wind velocity at a world point
    const U = this.speed, G = this.gust, [c, s] = this.dir(), t = this.t; let a = U, b = 0, up = 0;       // along, across, up
    if (this.model === 'uniform') { }
    else if (this.model === 'gusts') { const d = (x * c + z * s) / Math.max(U, 1), g = this.gustNow(t - d); a = U * Math.max(0, 1 + G * g); b = U * G * .45 * this.gustNow(t * .8 - d + 50); up = U * G * .15 * this.gustNow(t - d + 90); }
    else if (this.model === 'fourier') {
      const X = x - U * c * t, Z = z - U * s * t, S = this.scale || 1; let ox = 0, oy = 0, oz = 0;           // frozen turbulence: eddies ride downwind (Taylor)
      for (const m of this.modes) { const q = Math.cos((m.k[0] * X + m.k[1] * y + m.k[2] * Z) / S + m.o * t + m.p); ox += m.a[0] * q; oy += m.a[1] * q; oz += m.a[2] * q; }
      const k = U * G * .75, g = U * (1 + G * .4 * this.gustNow(t)); o[0] = g * c + k * ox; o[1] = k * .7 * oy; o[2] = g * s + k * oz; return o;
    } else if (this.model === 'curl') {
      const S = this.scale || 1, X = (x - U * c * t * .9) / S, Z = (z - U * s * t * .9) / S; curl(X * 1.3, y / S * 1.3, Z * 1.3 + t * .15, o); const p = o[0], q = o[1], r = o[2]; curl(X * 2.9 + 7, y / S * 2.9, Z * 2.9, o);
      const k = U * G * .9; o[0] = U * c + k * (p + .5 * o[0]); o[1] = k * .7 * (q + .5 * o[1]); o[2] = U * s + k * (r + .5 * o[2]); return o;
    } else if (this.model === 'street') {
      const X = x - this.at[0], Z = z - this.at[2], lx = X * c + Z * s, lz = -X * s + Z * c, rc = .1 * (this.scale || 1);
      for (const v of this.vort) { const dx = lx - v.x, dz = lz - v.z, r2 = dx * dx + dz * dz + 1e-6, q = v.g / (6.283 * r2) * (1 - Math.exp(-r2 / (rc * rc + .02 * v.a))); a += -dz * q; b += dx * q; }
    } else if (this.model === 'tunnel') {
      const T = this.tunnel, [lx, lz] = T.local(x, z), gx = (lx - T.x0) / T.h, gz = (lz - T.z0) / T.h; if (gx > 0 && gz > 0 && gx < T.nx - 1 && gz < T.nz - 1) { a = T.bil(T.u, gx, gz); b = T.bil(T.w, gx, gz); }
    }
    o[0] = a * c - b * s; o[1] = up; o[2] = a * s + b * c; return o;
  }
  sample(c, P) {                                          // once per frame, at every vertex
    const o = this._o = this._o || [0, 0, 0], { x, wind, n, origin: O } = c; if (this.model === 'tunnel') { this.tun = true; return; } this.tun = false;
    for (let i = 0; i < n; i++) { this.at3(x[i * 3] - O[0], x[i * 3 + 1] - O[1], x[i * 3 + 2] - O[2], o); wind[i * 3] = o[0]; wind[i * 3 + 1] = o[1]; wind[i * 3 + 2] = o[2]; }
  }
  force(c, P, h) {                                        // every substep, per triangle
    const { x, v, f, m, n, tri, tArea, nt, wind } = c, g = this.g, T = this.tunnel, tun = this.tun, full = this.aero === 'added', simple = this.aero === 'normal', q = .5 * RHO_AIR * (1 - (P.porous || 0)), o = [0, 0, 0], wet = P.water, lvl = P.waterY, buoy = 1000 / P.waterRho, om2 = P.swirl, dm = c.maps.drag, pm = c.maps.press, ram = c.load === undefined ? 0 : ramAir(c, this), prs = P.pressure + ram + (c.scoop ? .5 * RHO_AIR * this.speed * this.speed * c.scoop : 0), [wdx, wdz] = this.dir();
    for (let i = 0; i < n; i++) {
      f[i * 3] = 0; f[i * 3 + 1] = -g * m[i] * (wet && x[i * 3 + 1] < lvl ? 1 - buoy : c.wet ? 1 + 1.2 * c.wet[i] : 1) + (c.heat ? c.heat[i] * m[i] * 5 : 0); f[i * 3 + 2] = 0;
      if (om2) { f[i * 3] += m[i] * om2 * (x[i * 3] - P.cx); f[i * 3 + 2] += m[i] * om2 * (x[i * 3 + 2] - P.cz); }      // extra centrifugal pull while turning
    }
    if (c.ropes) ropeWind(c, this, h);
    if (!tun && !simple && !wet && !prs && !dm && P.outer === 1) {          // the everyday case, with every switch settled before the loop
      const tr = P.turb, l1 = (1 - tr) * 1, cd = this.cd, cf = this.cf * 2, cl = this.cl, rho = P.rho;
      for (let t = 0; t < nt; t++) {
        const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, d = tri[t * 3 + 2] * 3, xa = x[a], ya = x[a + 1], za = x[a + 2], e1x = x[b] - xa, e1y = x[b + 1] - ya, e1z = x[b + 2] - za, e2x = x[d] - xa, e2y = x[d + 1] - ya, e2z = x[d + 2] - za;
        let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; const l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l < 1e-12) continue; nx /= l; ny /= l; nz /= l;
        const A = l / 2, ux = (wind[a] + wind[b] + wind[d]) / 3 - (v[a] + v[b] + v[d]) / 3, uy = (wind[a + 1] + wind[b + 1] + wind[d + 1]) / 3 - (v[a + 1] + v[b + 1] + v[d + 1]) / 3, uz = (wind[a + 2] + wind[b + 2] + wind[d + 2]) / 3 - (v[a + 2] + v[b + 2] + v[d + 2]) / 3, u = Math.sqrt(ux * ux + uy * uy + uz * uz); if (u < 1e-5) continue;
        const un = ux * nx + uy * ny + uz * nz, M = rho * tArea[t], ct = Math.abs(un) / u, k = q * A * (tr * u + l1), D = k * (cd * ct + cf), L = k * cl * ct * (un < 0 ? -1 : 1), cu = un / u, sc = 1 / (1 + (D + Math.abs(L)) * h / M), Lu = L * u;
        let fx = sc * (D * ux + Lu * (nx - cu * ux / u)), fy = sc * (D * uy + Lu * (ny - cu * uy / u)), fz = sc * (D * uz + Lu * (nz - cu * uz / u));
        if (full) { const ma = RHO_AIR * .09 * A, fn = (fx * nx + fy * ny + fz * nz) * (1 - M / (M + ma)); fx -= fn * nx; fy -= fn * ny; fz -= fn * nz; }
        fx /= 3; fy /= 3; fz /= 3; f[a] += fx; f[a + 1] += fy; f[a + 2] += fz; f[b] += fx; f[b + 1] += fy; f[b + 2] += fz; f[d] += fx; f[d + 1] += fy; f[d + 2] += fz;
      }
      return;
    }
    for (let t = 0; t < nt; t++) {
      const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, d = tri[t * 3 + 2] * 3, e1x = x[b] - x[a], e1y = x[b + 1] - x[a + 1], e1z = x[b + 2] - x[a + 2], e2x = x[d] - x[a], e2y = x[d + 1] - x[a + 1], e2z = x[d + 2] - x[a + 2];
      let nx = e1y * e2z - e1z * e2y, ny = e1z * e2x - e1x * e2z, nz = e1x * e2y - e1y * e2x; const l = Math.sqrt(nx * nx + ny * ny + nz * nz); if (l < 1e-12) continue; nx /= l; ny /= l; nz /= l; const A = l / 2;
      let wx, wy, wz, jump = 0;
      if (tun) {                                           // look at the flow a little way off both faces, and at the pressure jump between them
        const X = (x[a] + x[b] + x[d]) / 3, Y = (x[a + 1] + x[b + 1] + x[d + 1]) / 3, Z = (x[a + 2] + x[b + 2] + x[d + 2]) / 3, s = T.h * 1.6; this.at3(X + nx * s, Y, Z + nz * s, o); wx = o[0]; wz = o[2]; this.at3(X - nx * s, Y, Z - nz * s, o); wx = (wx + o[0]) / 2; wz = (wz + o[2]) / 2; wy = 0;
        const [p1x, p1z] = T.local(X + nx * s, Z + nz * s), [p2x, p2z] = T.local(X - nx * s, Z - nz * s); jump = (T.bil(T.p, (p2x - T.x0) / T.h, (p2z - T.z0) / T.h) - T.bil(T.p, (p1x - T.x0) / T.h, (p1z - T.z0) / T.h)) * RHO_AIR / (T.dt || .016); const mx = RHO_AIR * this.speed * this.speed * .8 + .2; jump = Math.max(-mx, Math.min(mx, jump * .55));
      } else { wx = (wind[a] + wind[b] + wind[d]) / 3; wy = (wind[a + 1] + wind[b + 1] + wind[d + 1]) / 3; wz = (wind[a + 2] + wind[b + 2] + wind[d + 2]) / 3; }
      const i0 = tri[t * 3], i1 = tri[t * 3 + 1], i2 = tri[t * 3 + 2], face = c.parts[c.partOf[i0]].out || 1, under = wet && (x[a + 1] + x[b + 1] + x[d + 1]) / 3 < lvl;
      if (under) { const cu = .06 * this.speed; wx = wdx * cu; wy = 0; wz = wdz * cu; jump = 0; }
      if (prs) { const s = prs * A * face * (pm ? (pm[i0] + pm[i1] + pm[i2]) / 3 : 1) / 3; for (const e of [a, b, d]) { f[e] += s * nx; f[e + 1] += s * ny; f[e + 2] += s * nz; } }
      const ux = wx - (v[a] + v[b] + v[d]) / 3, uy = wy - (v[a + 1] + v[b + 1] + v[d + 1]) / 3, uz = wz - (v[a + 2] + v[b + 2] + v[d + 2]) / 3, u = Math.sqrt(ux * ux + uy * uy + uz * uz); if (u < 1e-5) continue;
      const un = ux * nx + uy * ny + uz * nz; let fx, fy, fz;
      // turbulent drag grows with speed squared, laminar drag only with speed; the back of the cloth can catch more air than the front
      const Q = q * (un * face < 0 ? P.outer : 1) * (under ? 1000 / RHO_AIR : 1) * (dm ? .1 + 6 * (dm[i0] + dm[i1] + dm[i2]) / 3 : 1), tr = under ? 0 : P.turb, lin = under ? .25 : 1; const M = P.rho * tArea[t];
      if (simple) { const k = Q * A * (tr * Math.abs(un) + (1 - tr) * lin) * this.cd, s = k * un / (1 + k * h / M); fx = s * nx; fy = s * ny; fz = s * nz; }
      else {
        const ct = Math.abs(un) / u, k = Q * A * (tr * u + (1 - tr) * lin), D = k * (this.cd * ct + this.cf * 2), L = k * this.cl * ct * (un < 0 ? -1 : 1), cu = un / u, sc = 1 / (1 + (D + Math.abs(L)) * h / M);
        fx = sc * (D * ux + L * u * (nx - cu * ux / u)); fy = sc * (D * uy + L * u * (ny - cu * uy / u)); fz = sc * (D * uz + L * u * (nz - cu * uz / u));
      }
      if (jump) { const s = jump * A; fx += s * nx; fy += s * ny; fz += s * nz; }
      if (full) { const ma = RHO_AIR * .09 * A, fn = (fx * nx + fy * ny + fz * nz) * (1 - M / (M + ma)); fx -= fn * nx; fy -= fn * ny; fz -= fn * nz; }
      fx /= 3; fy /= 3; fz /= 3; f[a] += fx; f[a + 1] += fy; f[a + 2] += fz; f[b] += fx; f[b + 1] += fy; f[b + 2] += fz; f[d] += fx; f[d + 1] += fy; f[d + 2] += fz;
    }
  }
}
if (typeof module !== 'undefined') module.exports = { Wind, Tunnel, noiseD, curl };
