// Production cloth features found in Unreal's Chaos Cloth. Each one is a pass that works with any solver.
'use strict';

// Bending weights per hinge, refreshed every frame: warp and weft ratio, painted stiffness, buckling
function hingeWeights(c, P) {
  const { nh, hi, hc, hd, hc0, hd0, hdir, x, ra } = c, mp = c.maps.bend, buck = P.buckR < 1 && P.solver !== 'pd'; c.raK = 1 - P.flat;
  if (!mp && !buck && !(P.crease > 0)) { const s1 = P.weftB, s2 = Math.sqrt(P.weftB), key = s1 + '/' + c.topo; if (c.hwKey === key) return; c.hwKey = key; for (let h = 0; h < nh; h++) { const s = hdir[h] === 1 ? s1 : hdir[h] === 2 ? s2 : 1; c.hs[h] = s; hc[h] = hc0[h] * s; hd[h] = hd0[h] * s; } return; } c.hwKey = '';
  for (let h = 0; h < nh; h++) {
    const o = h * 4; let s = hdir[h] === 1 ? P.weftB : hdir[h] === 2 ? Math.sqrt(P.weftB) : 1;
    if (mp) s *= 1 + 40 * (mp[hi[o]] + mp[hi[o + 1]] + mp[hi[o + 2]] + mp[hi[o + 3]]) / 4;
    // once a fold is sharper than the ratio it has buckled, and a crease is easier to fold further than flat cloth
    if (buck) { const t = hingeAngle(x, hi[o], hi[o + 1], hi[o + 2], hi[o + 3], HG, 0) - c.raK * ra[h] - c.pl[h]; if (Math.abs(t) > P.buckR * Math.PI) s *= P.buckK; }
    if (P.crease > 0 && c.pl[h]) s *= 1 + 14 * Math.min(1, Math.abs(c.pl[h]));      // a pressed crease holds its line
    c.hs[h] = s; hc[h] = hc0[h] * s; hd[h] = hd0[h] * s;
  }
}
// Area constraint per triangle: resists shrinking and growing without caring about shape
function areaPass(c, P) {
  const { x, w, tri, tArea, nt } = c, k = P.area;
  for (let t = 0; t < nt; t++) {
    const i = tri[t * 3], j = tri[t * 3 + 1], l = tri[t * 3 + 2], a = i * 3, b = j * 3, d = l * 3, ux = x[b] - x[a], uy = x[b + 1] - x[a + 1], uz = x[b + 2] - x[a + 2], vx = x[d] - x[a], vy = x[d + 1] - x[a + 1], vz = x[d + 2] - x[a + 2];
    let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const L = Math.sqrt(nx * nx + ny * ny + nz * nz); if (L < 1e-10) continue; nx /= 2 * L; ny /= 2 * L; nz /= 2 * L; const C = L / 2 - tArea[t];
    const gx = uy * nz - uz * ny, gy = uz * nx - ux * nz, gz = ux * ny - uy * nx, hx = ny * vz - nz * vy, hy = nz * vx - nx * vz, hz = nx * vy - ny * vx;      // dA/dx of the third and second corner
    const g2 = -gx, W = w[l] * (gx * gx + gy * gy + gz * gz) + w[j] * (hx * hx + hy * hy + hz * hz) + w[i] * ((gx + hx) ** 2 + (gy + hy) ** 2 + (gz + hz) ** 2); if (W < 1e-12) continue; const s = k * Math.max(-1, Math.min(1, C / (tArea[t] * .5))) * tArea[t] * .5 / W;
    // the corner derivatives are n x edge; signs follow from the triangle's own winding
    x[d] += s * w[l] * gx; x[d + 1] += s * w[l] * gy; x[d + 2] += s * w[l] * gz; x[b] += s * w[j] * hx; x[b + 1] += s * w[j] * hy; x[b + 2] += s * w[j] * hz; x[a] -= s * w[i] * (gx + hx); x[a + 1] -= s * w[i] * (gy + hy); x[a + 2] -= s * w[i] * (gz + hz);
  }
}
// One global constraint keeps the air volume of a closed, sewn shape
function volumeOf(c) { const { x, tri, nt } = c; let V = 0; for (let t = 0; t < nt; t++) { const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, d = tri[t * 3 + 2] * 3; V += x[a] * (x[b + 1] * x[d + 2] - x[b + 2] * x[d + 1]) + x[a + 1] * (x[b + 2] * x[d] - x[b] * x[d + 2]) + x[a + 2] * (x[b] * x[d + 1] - x[b + 1] * x[d]); } return V / 6; }
function volumePass(c, P) {
  const { x, w, tri, nt, n } = c, G = c.tmp; G.fill(0); const ox = x[0], oy = x[1], oz = x[2]; let V = 0;
  for (let t = 0; t < nt; t++) {
    const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, d = tri[t * 3 + 2] * 3, ax = x[a] - ox, ay = x[a + 1] - oy, az = x[a + 2] - oz, bx = x[b] - ox, by = x[b + 1] - oy, bz = x[b + 2] - oz, dx = x[d] - ox, dy = x[d + 1] - oy, dz = x[d + 2] - oz;
    const px = by * dz - bz * dy, py = bz * dx - bx * dz, pz = bx * dy - by * dx; V += ax * px + ay * py + az * pz; G[a] += px; G[a + 1] += py; G[a + 2] += pz; G[b] += dy * az - dz * ay; G[b + 1] += dz * ax - dx * az; G[b + 2] += dx * ay - dy * ax; G[d] += ay * bz - az * by; G[d + 1] += az * bx - ax * bz; G[d + 2] += ax * by - ay * bx;
  }
  V /= 6; const C = V - c.vol0 * P.fill; let W = 0; for (let i = 0; i < n; i++) W += w[i] * (G[i * 3] ** 2 + G[i * 3 + 1] ** 2 + G[i * 3 + 2] ** 2) / 36; if (W < 1e-12) return; c.volNow = V;
  let s = -.6 * C / W / 6, mx = 0; for (let i = 0; i < n * 3; i++) mx = Math.max(mx, Math.abs(s * w[(i / 3) | 0] * G[i])); if (mx > .004) s *= .004 / mx; for (let i = 0; i < n; i++) for (let k = 0; k < 3; k++) x[i * 3 + k] += s * w[i] * G[i * 3 + k];
}
// Animation drive: a soft pull towards the animated (or starting) shape, with its own damping
function skinNow(c, t) { const { skin, skinP, skinT } = c, n = c.n * 3; for (let i = 0; i < n; i++) skinT[i] = skinP[i] + (skin[i] - skinP[i]) * t; }
function drivePass(c, P, h) { const { x, w, skinT, n } = c, m = c.maps.drive, a = 1 - Math.exp(-P.drive * P.drive * 60 * h); for (let i = 0; i < n; i++) { if (!w[i]) continue; const q = m ? 1 - Math.pow(1 - a, m[i]) : a; for (let k = i * 3; k < i * 3 + 3; k++) x[k] += (skinT[k] - x[k]) * q; } }
function driveDamp(c, P, h, dt) { const { v, w, skin, skinP, n } = c, a = 1 - Math.exp(-P.driveD * 30 * h); for (let i = 0; i < n; i++) if (w[i]) for (let k = i * 3; k < i * 3 + 3; k++) v[k] += ((skin[k] - skinP[k]) / dt - v[k]) * a; }
// Cloth-to-cloth springs: a point tied to a spot inside a triangle, with separate stiffness for pull and push
function faceSprings(c, P, h) {
  const { x, w } = c, h2 = h * h;
  for (const s of c.vf) {
    const [p, i, j, k, u, v, L, ke, kc] = s, z = 1 - u - v, P3 = p * 3, a = i * 3, b = j * 3, d = k * 3; const dx = x[P3] - z * x[a] - u * x[b] - v * x[d], dy = x[P3 + 1] - z * x[a + 1] - u * x[b + 1] - v * x[d + 1], dz = x[P3 + 2] - z * x[a + 2] - u * x[b + 2] - v * x[d + 2], l = Math.sqrt(dx * dx + dy * dy + dz * dz); if (l < 1e-8) continue;
    const st = l > L ? ke : kc; if (!st) continue; const W = w[p] + w[i] * z * z + w[j] * u * u + w[k] * v * v; if (W < 1e-9) continue; const q = -(l - L) / l / (W + 1 / (st * h2));
    for (let m = 0; m < 3; m++) { const D = q * (m === 0 ? dx : m === 1 ? dy : dz); x[P3 + m] += w[p] * D; x[a + m] -= w[i] * z * D; x[b + m] -= w[j] * u * D; x[d + m] -= w[k] * v * D; }
  }
}
// Vertices next to a wildly overstretched thread go back to the animated shape, or to the middle of their neighbours
function rescue(c, ratio) {
  const { sa, sb, sl, x, v, w, prev } = c; let k = 0;
  for (let s = 0; s < c.s0[1]; s++) { const a = sa[s] * 3, b = sb[s] * 3; if (Math.hypot(x[b] - x[a], x[b + 1] - x[a + 1], x[b + 2] - x[a + 2]) < ratio * sl[s]) continue; for (const [i, o] of [[sa[s], sb[s]], [sb[s], sa[s]]]) { if (!w[i]) continue; k++; for (let d = 0; d < 3; d++) { const q = i * 3 + d; x[q] = prev[q] = c.skin && c.body ? c.skin[q] : (x[q] + x[o * 3 + d]) / 2; v[q] = 0; } } }
  c.rescued = k;
}
// Untangling by intersection contour minimisation (Volino & Magnenat-Thalmann 2006): where an edge pierces a face, slide both so the crossing line gets shorter
class Untangler {
  run(c, P) {
    const { x, tri, nt, ed, ne, w, twin } = c, cs = c.h0 * 1.6, inv = 1 / cs, H = 8192, st = (this.st || (this.st = new Int32Array(H + 1))).fill(0); if (!this.mk || this.mk.length < nt) { this.mk = new Int32Array(nt + 500); this.id = 0; } if (!this.D || this.D.length < c.cap * 4) this.D = new Float64Array(c.cap * 4); this.D.fill(0);
    const F = Math.floor, M = H - 1, nt6 = nt * 6; if (!this.bb || this.bb.length < nt6) this.bb = new Int32Array(nt6 + 3000); const bb = this.bb;
    for (let t = 0; t < nt; t++) {
      const i = tri[t * 3] * 3, j = tri[t * 3 + 1] * 3, k = tri[t * 3 + 2] * 3, o = t * 6, a = F(Math.min(x[i], x[j], x[k]) * inv), b = F(Math.min(x[i + 1], x[j + 1], x[k + 1]) * inv), d = F(Math.min(x[i + 2], x[j + 2], x[k + 2]) * inv), A = Math.min(a + 4, F(Math.max(x[i], x[j], x[k]) * inv)), B = Math.min(b + 4, F(Math.max(x[i + 1], x[j + 1], x[k + 1]) * inv)), E = Math.min(d + 4, F(Math.max(x[i + 2], x[j + 2], x[k + 2]) * inv));
      bb[o] = a; bb[o + 1] = b; bb[o + 2] = d; bb[o + 3] = A; bb[o + 4] = B; bb[o + 5] = E; for (let u = a; u <= A; u++) for (let v = b; v <= B; v++) for (let z = d; z <= E; z++) st[((u * 73856093) ^ (v * 19349663) ^ (z * 83492791)) & M]++;
    }
    let s = 0; for (let q = 0; q < H; q++) { s += st[q]; st[q] = s; } st[H] = s; if (!this.en || this.en.length < s) this.en = new Int32Array(s * 2); const en = this.en, mk = this.mk;
    for (let t = 0; t < nt; t++) { const o = t * 6, A = bb[o + 3], B = bb[o + 4], E = bb[o + 5]; for (let u = bb[o]; u <= A; u++) for (let v = bb[o + 1]; v <= B; v++) for (let z = bb[o + 2]; z <= E; z++) en[--st[((u * 73856093) ^ (v * 19349663) ^ (z * 83492791)) & M]] = t; }
    let hits = 0; const D = this.D, tg = c.tg && c.tg.length === c.cap ? c.tg.fill(0) : (c.tg = new Uint8Array(c.cap));
    for (let e = 0; e < ne; e++) {
      const p = ed[e * 4], q = ed[e * 4 + 1], id = ++this.id, px = x[p * 3], py = x[p * 3 + 1], pz = x[p * 3 + 2], ex = x[q * 3] - px, ey = x[q * 3 + 1] - py, ez = x[q * 3 + 2] - pz;
      const x1 = x[q * 3], y1 = x[q * 3 + 1], z1 = x[q * 3 + 2], ca = F(Math.min(px, x1) * inv), cb = F(Math.min(py, y1) * inv), cd = F(Math.min(pz, z1) * inv), cA = Math.min(ca + 4, F(Math.max(px, x1) * inv)), cB = Math.min(cb + 4, F(Math.max(py, y1) * inv)), cE = Math.min(cd + 4, F(Math.max(pz, z1) * inv)), tp = twin[p], tq = twin[q];
      for (let c1 = ca; c1 <= cA; c1++) for (let c2 = cb; c2 <= cB; c2++) for (let c3 = cd; c3 <= cE; c3++) {
        const b = ((c1 * 73856093) ^ (c2 * 19349663) ^ (c3 * 83492791)) & M;
        for (let u = st[b], end = st[b + 1]; u < end; u++) {
          const t = en[u]; if (mk[t] === id) continue; mk[t] = id; const i = tri[t * 3], j = tri[t * 3 + 1], k = tri[t * 3 + 2]; if (p === i || p === j || p === k || q === i || q === j || q === k || (tp >= 0 && (tp === i || tp === j || tp === k)) || (tq >= 0 && (tq === i || tq === j || tq === k))) continue;
          const a = i * 3, ux = x[j * 3] - x[a], uy = x[j * 3 + 1] - x[a + 1], uz = x[j * 3 + 2] - x[a + 2], vx = x[k * 3] - x[a], vy = x[k * 3 + 1] - x[a + 1], vz = x[k * 3 + 2] - x[a + 2], hx = ey * vz - ez * vy, hy = ez * vx - ex * vz, hz = ex * vy - ey * vx, det = ux * hx + uy * hy + uz * hz; if (Math.abs(det) < 1e-14) continue;
          const f = 1 / det, sx = px - x[a], sy = py - x[a + 1], sz = pz - x[a + 2], U = f * (sx * hx + sy * hy + sz * hz); if (U < 0 || U > 1) continue; const qx = sy * uz - sz * uy, qy = sz * ux - sx * uz, qz = sx * uy - sy * ux, W = f * (ex * qx + ey * qy + ez * qz); if (W < 0 || U + W > 1) continue; const T = f * (vx * qx + vy * qy + vz * qz); if (T < 0 || T > 1) continue;
          let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= l; ny /= l; nz /= l; const el = Math.sqrt(ex * ex + ey * ey + ez * ez) || 1, Ex = ex / el, Ey = ey / el, Ez = ez / el, en2 = Ex * nx + Ey * ny + Ez * nz; hits++; tg[p] = tg[q] = tg[i] = tg[j] = tg[k] = 1; if (Math.abs(en2) < .08) continue;
          let gx = 0, gy = 0, gz = 0;
          for (let m = 2; m < 4; m++) { const o = ed[e * 4 + m]; if (o < 0) continue; const ox = x[o * 3] - px, oy = x[o * 3 + 1] - py, oz = x[o * 3 + 2] - pz, fx = ey * oz - ez * oy, fy = ez * ox - ex * oz, fz = ex * oy - ey * ox; let rx = fy * nz - fz * ny, ry = fz * nx - fx * nz, rz = fx * ny - fy * nx; const rl = Math.sqrt(rx * rx + ry * ry + rz * rz); if (rl < 1e-12) continue; const eo = ox * Ex + oy * Ey + oz * Ez, sg = (rx * (ox - eo * Ex) + ry * (oy - eo * Ey) + rz * (oz - eo * Ez)) < 0 ? -1 / rl : 1 / rl; rx *= sg; ry *= sg; rz *= sg; const z = 2 * (Ex * rx + Ey * ry + Ez * rz) / en2; gx += rx - z * nx; gy += ry - z * ny; gz += rz - z * nz; }
          const gl = Math.sqrt(gx * gx + gy * gy + gz * gz); if (gl < 1e-6) continue; const amt = c.h0 * UT.a / Math.sqrt(gl * gl + 1), put = (i, k) => { if (!w[i]) return; D[i * 4] += gx * k; D[i * 4 + 1] += gy * k; D[i * 4 + 2] += gz * k; D[i * 4 + 3]++; }; put(p, amt * (1 - T)); put(q, amt * T); put(i, -amt * (1 - U - W)); put(j, -amt * U); put(k, -amt * W);
        }
      }
    }
    for (let i = 0; i < c.n; i++) if (D[i * 4 + 3]) for (let k = 0; k < 3; k++) { const m = D[i * 4 + k] / Math.sqrt(D[i * 4 + 3]); x[i * 3 + k] += m; c.prev[i * 3 + k] += m; }
    c.crossings = hits; return hits;
  }
}
// Geodesic tethers: rest distance measured along the cloth with Dijkstra, so tubes, holes and tears stay correct
function geodesic(c) {
  const n = c.n, d = new Float64Array(n).fill(1e9), to = new Int32Array(n).fill(-1), hp = [], push = (k, v) => { hp.push([k, v]); let i = hp.length - 1; while (i) { const p = (i - 1) >> 1; if (hp[p][0] <= hp[i][0]) break; [hp[p], hp[i]] = [hp[i], hp[p]]; i = p; } }, pop = () => { const r = hp[0], l = hp.pop(); if (hp.length) { hp[0] = l; let i = 0; for (;;) { let m = i; for (const q of [2 * i + 1, 2 * i + 2]) if (q < hp.length && hp[q][0] < hp[m][0]) m = q; if (m === i) break; [hp[m], hp[i]] = [hp[i], hp[m]]; i = m; } } return r; };
  for (let i = 0; i < n; i++) if (c.fixed[i]) { d[i] = 0; to[i] = i; push(0, i); }
  while (hp.length) { const [k, v] = pop(); if (k > d[v]) continue; for (let q = c.vs.p[v]; q < c.vs.p[v + 1]; q++) { const s = c.vs.i[q]; if (c.st[s] === T_BEND && c.torn) continue; const o = c.sa[s] === v ? c.sb[s] : c.sa[s], e = k + (c.st[s] === T_SEAM ? 0 : c.sl[s]); if (e < d[o] - 1e-9) { d[o] = e; to[o] = to[v]; push(e, o); } } }
  c.gTo = new Int32Array(c.cap).fill(-1); c.gL = new Float64Array(c.cap); for (let i = 0; i < n; i++) if (!c.fixed[i]) { c.gTo[i] = to[i]; c.gL[i] = d[i]; } c.gTopo = c.topo;
}

// ---------------------------------------------------------------- colliders built from a mesh
// A trefoil knot: no set of capsules or convex shapes fits it, so it needs a level set or its real triangles
function makeKnot() {
  const S = 84, K = 10, R = .105, C = [], cen = t => [.21 * (Math.sin(t) + 1.25 * Math.sin(2 * t)), .13 * -Math.sin(3 * t), .21 * (Math.cos(t) - 1.25 * Math.cos(2 * t))]; for (let i = 0; i < S; i++) C.push(cen(i / S * 6.283185));
  const nor = (a, b) => { const l = Math.hypot(...a) || 1; return a.map(v => v / l); }, cr = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], X = [], N = [], T = []; let u = [0, 1, 0]; const fr = [];
  for (let i = 0; i < S; i++) { const p = C[(i + S - 1) % S], q = C[(i + 1) % S], t = nor([q[0] - p[0], q[1] - p[1], q[2] - p[2]]), d = u[0] * t[0] + u[1] * t[1] + u[2] * t[2]; u = nor([u[0] - d * t[0], u[1] - d * t[1], u[2] - d * t[2]]); fr.push([u, cr(t, u)]); }
  const a0 = fr[0], e = fr[S - 1], tw = Math.atan2(e[0][0] * a0[1][0] + e[0][1] * a0[1][1] + e[0][2] * a0[1][2], e[0][0] * a0[0][0] + e[0][1] * a0[0][1] + e[0][2] * a0[0][2]);
  for (let i = 0; i < S; i++) for (let k = 0; k < K; k++) { const g = k / K * 6.283185 - tw * i / S, cs = Math.cos(g), sn = Math.sin(g), [a, b] = fr[i], n = [0, 1, 2].map(m => a[m] * cs + b[m] * sn); N.push(...n); X.push(...[0, 1, 2].map(m => C[i][m] + R * n[m])); const q = ((i + 1) % S) * K, r = i * K, k2 = (k + 1) % K; T.push(r + k, q + k, q + k2, r + k, q + k2, r + k2); }
  const m = { t: 'mesh', X: Float64Array.from(X), N, T: Int32Array.from(T), c: [0, .34, 0], yaw: 0, pyaw: 0, spin: 0, R: .68, look: 'clay', mode: 'lsv' };
  // level set: signed distance sampled on a grid, read back with trilinear interpolation
  const G = m.G = { h: .032, o: [-.7, -.3, -.7], n: [45, 20, 45] }; G.d = new Float32Array(G.n[0] * G.n[1] * G.n[2]); const Q = C.map((p, i) => { const q = C[(i + 1) % S]; return [...p, q[0] - p[0], q[1] - p[1], q[2] - p[2]]; }); let o = 0;
  for (let k = 0; k < G.n[2]; k++) for (let j = 0; j < G.n[1]; j++) for (let i = 0; i < G.n[0]; i++) { const x = G.o[0] + i * G.h, y = G.o[1] + j * G.h, z = G.o[2] + k * G.h; let b = 1e9; for (const s of Q) { const ax = x - s[0], ay = y - s[1], az = z - s[2]; let t = (ax * s[3] + ay * s[4] + az * s[5]) / (s[3] * s[3] + s[4] * s[4] + s[5] * s[5]); t = t < 0 ? 0 : t > 1 ? 1 : t; const d = (ax - t * s[3]) ** 2 + (ay - t * s[4]) ** 2 + (az - t * s[5]) ** 2; if (d < b) b = d; } G.d[o++] = Math.sqrt(b) - R; }
  // triangle bins for the exact mesh collider
  const B = m.B = { h: .04, m: new Map() }, key = (a, b, d) => (a + 64) * 16384 + (b + 64) * 128 + d + 64; m.key = key; for (let t = 0; t < T.length; t += 3) { const lo = [9, 9, 9], hi = [-9, -9, -9]; for (let k = 0; k < 3; k++) for (let d = 0; d < 3; d++) { const v = X[T[t + k] * 3 + d]; lo[d] = Math.min(lo[d], v); hi[d] = Math.max(hi[d], v); } const f = (v, s) => Math.floor((v + s) / B.h); for (let a = f(lo[0], -.028); a <= f(hi[0], .028); a++) for (let b = f(lo[1], -.028); b <= f(hi[1], .028); b++) for (let d = f(lo[2], -.028); d <= f(hi[2], .028); d++) { const q = key(a, b, d); if (!B.m.has(q)) B.m.set(q, []); B.m.get(q).push(t); } }
  return m;
}
function lsv(G, x, y, z, out) {
  const a = (x - G.o[0]) / G.h, b = (y - G.o[1]) / G.h, c = (z - G.o[2]) / G.h, [nx, ny, nz] = G.n; if (a < 0 || b < 0 || c < 0 || a >= nx - 1 || b >= ny - 1 || c >= nz - 1) return 1; const i = a | 0, j = b | 0, k = c | 0, u = a - i, v = b - j, w = c - k, q = i + nx * (j + ny * k), D = G.d, Y = nx, Z = nx * ny;
  const c00 = D[q] + (D[q + 1] - D[q]) * u, c10 = D[q + Y] + (D[q + Y + 1] - D[q + Y]) * u, c01 = D[q + Z] + (D[q + Z + 1] - D[q + Z]) * u, c11 = D[q + Y + Z] + (D[q + Y + Z + 1] - D[q + Y + Z]) * u;
  const gx = ((D[q + 1] - D[q]) * (1 - v) + (D[q + Y + 1] - D[q + Y]) * v) * (1 - w) + ((D[q + Z + 1] - D[q + Z]) * (1 - v) + (D[q + Y + Z + 1] - D[q + Y + Z]) * v) * w, gy = (c10 - c00) * (1 - w) + (c11 - c01) * w, gz = (c01 - c00) * (1 - v) + (c11 - c10) * v, l = Math.sqrt(gx * gx + gy * gy + gz * gz) || 1; out[0] = gx / l; out[1] = gy / l; out[2] = gz / l; return (c00 + (c10 - c00) * v) * (1 - w) + (c01 + (c11 - c01) * v) * w;
}
function triDist(m, x, y, z, out) {        // closest triangle, signed by its normal (Ericson 2005)
  const L = m.B.m.get(m.key(Math.floor(x / m.B.h), Math.floor(y / m.B.h), Math.floor(z / m.B.h))); if (!L) return 1; const { X, T } = m; let best = 1e9, bx = 0, by = 0, bz = 0, bt = 0;
  for (const t of L) {
    const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, abx = X[b] - X[a], aby = X[b + 1] - X[a + 1], abz = X[b + 2] - X[a + 2], acx = X[c] - X[a], acy = X[c + 1] - X[a + 1], acz = X[c + 2] - X[a + 2], px = x - X[a], py = y - X[a + 1], pz = z - X[a + 2], d1 = abx * px + aby * py + abz * pz, d2 = acx * px + acy * py + acz * pz, A = abx * abx + aby * aby + abz * abz, B = abx * acx + aby * acy + abz * acz, C = acx * acx + acy * acy + acz * acz, D = A * C - B * B; let u = (C * d1 - B * d2) / D, v = (A * d2 - B * d1) / D;
    if (u < 0 || v < 0 || u + v > 1) { const c1 = Math.max(0, Math.min(1, d1 / A)), c2 = Math.max(0, Math.min(1, d2 / C)), ex = acx - abx, ey = acy - aby, ez = acz - abz, c3 = Math.max(0, Math.min(1, ((px - abx) * ex + (py - aby) * ey + (pz - abz) * ez) / (ex * ex + ey * ey + ez * ez))); let m0 = 1e9; for (const [p, q] of [[c1, 0], [0, c2], [1 - c3, c3]]) { const e = (px - p * abx - q * acx) ** 2 + (py - p * aby - q * acy) ** 2 + (pz - p * abz - q * acz) ** 2; if (e < m0) { m0 = e; u = p; v = q; } } }
    const qx = px - u * abx - v * acx, qy = py - u * aby - v * acy, qz = pz - u * abz - v * acz, e = qx * qx + qy * qy + qz * qz; if (e < best) { best = e; bx = qx; by = qy; bz = qz; bt = t; }
  }
  const a = T[bt], b = T[bt + 1], c = T[bt + 2], N = m.N; let nx = N[a * 3] + N[b * 3] + N[c * 3], ny = N[a * 3 + 1] + N[b * 3 + 1] + N[c * 3 + 1], nz = N[a * 3 + 2] + N[b * 3 + 2] + N[c * 3 + 2]; const nl = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1; nx /= nl; ny /= nl; nz /= nl; const l = Math.sqrt(best), sg = bx * nx + by * ny + bz * nz < 0 ? -1 : 1; if (l > 1e-5) { out[0] = sg * bx / l; out[1] = sg * by / l; out[2] = sg * bz / l; } else { out[0] = nx; out[1] = ny; out[2] = nz; } return sg * l;
}
function meshCollide(c, P, s, h, hN) {
  const { x, prev, w, n } = c, th = P.skin, yaw = s.pyaw + (s.yaw - s.pyaw) * c.subT, dy = (s.yaw - s.pyaw) / hN, co = Math.cos(yaw), si = Math.sin(yaw), out = NO; let hits = 0;
  for (let i = 0; i < n; i++) {
    if (!w[i]) continue; const a = i * 3, X = x[a] - s.c[0], Y = x[a + 1] - s.c[1], Z = x[a + 2] - s.c[2]; if (X * X + Y * Y + Z * Z > s.R * s.R) continue; const lx = X * co - Z * si, lz = X * si + Z * co, d = (s.mode === 'lsv' ? lsv(s.G, lx, Y, lz, out) : triDist(s, lx, Y, lz, out)) - th; if (d >= 0) continue; hits++;
    const nx = out[0] * co + out[2] * si, ny = out[1], nz = -out[0] * si + out[2] * co; x[a] -= d * nx; x[a + 1] -= d * ny; x[a + 2] -= d * nz;
    let rx = x[a] - prev[a] - dy * Z, ry = x[a + 1] - prev[a + 1], rz = x[a + 2] - prev[a + 2] + dy * X; const rn = rx * nx + ry * ny + rz * nz; rx -= rn * nx; ry -= rn * ny; rz -= rn * nz; const l = Math.sqrt(rx * rx + ry * ry + rz * rz), q = l > 1e-9 ? Math.min(1, P.mu * -d / l) : 0; x[a] -= rx * q; x[a + 1] -= ry * q; x[a + 2] -= rz * q;
  }
  c.hits += hits;
}
// Velocity scale: the part of the character's own movement that the cloth should not feel is applied to it rigidly
function carry(c, K, N) {
  if (!K) return; const { x, v, w, n } = c, a = K.a / N, co = Math.cos(a), si = Math.sin(a), dx = K.x / N, dz = K.z / N, cx = K.cx, cz = K.cz; if (!a && !dx && !dz) return;
  for (let i = 0; i < n; i++) if (w[i]) { const q = i * 3, X = x[q] - cx, Z = x[q + 2] - cz; x[q] = cx + co * X + si * Z + dx; x[q + 2] = cz - si * X + co * Z + dz; const vx = v[q], vz = v[q + 2]; v[q] = co * vx + si * vz; v[q + 2] = -si * vx + co * vz; }
}
