// Flag and fabric designs, all drawn in code
'use strict';
const INK = { r: '#d3222a', y: '#f7c21a', b: '#1746a2', w: '#f4f2ea', k: '#15171c' };
const cv = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
// Maritime signal-flag layouts, one per solver in the line-up
const SIG = [
  (g, R) => { R('w', 0, 0, .5, 1); R('b', .5, 0, .5, 1); }, (g, R) => { R('y', 0, 0, 1, 1); R('b', 0, .333, 1, .334); }, (g, R) => { R('b', 0, 0, 1, 1); R('w', 0, .2, 1, .6); R('r', 0, .4, 1, .2); }, (g, R) => { R('b', 0, 0, 1, 1); R('w', .25, .25, .5, .5); },
  (g, R) => { for (let i = 0; i < 6; i++) R(i & 1 ? 'b' : 'y', i / 6, 0, 1 / 6, 1); }, (g, R) => { R('r', 0, 0, 1, 1); R('y', .4, 0, .2, 1); R('y', 0, .38, 1, .24); }, (g, R) => { R('y', 0, 0, .5, 1); R('k', .5, 0, .5, 1); }, (g, R) => { R('r', 0, 0, 1, 1); R('w', .25, .25, .5, .5); },
  (g, R) => { for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) R((i + j) & 1 ? 'w' : 'b', i / 4, j / 4, .25, .25); }, (g, R, w, h) => { R('y', 0, 0, 1, 1); g.fillStyle = INK.r; g.beginPath(); g.moveTo(w, 0); g.lineTo(w, h); g.lineTo(0, h); g.fill(); }, (g, R) => { R('w', 0, 0, 1, 1); R('r', .4, 0, .2, 1); R('r', 0, .38, 1, .24); },
  (g, R, w, h) => { R('w', 0, 0, 1, 1); g.fillStyle = INK.r; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w, h / 2); g.lineTo(w / 2, h); g.lineTo(0, h / 2); g.fill(); }, (g, R) => { R('r', 0, 0, .34, 1); R('w', .333, 0, .334, 1); R('b', .667, 0, .333, 1); }, (g, R, w, h) => { R('b', 0, 0, 1, 1); g.strokeStyle = INK.w; g.lineWidth = h * .2; g.beginPath(); g.moveTo(0, 0); g.lineTo(w, h); g.moveTo(w, 0); g.lineTo(0, h); g.stroke(); }
];
function signal(k, w = 384, h = 256) { const [c, g] = cv(w, h); SIG[k % SIG.length](g, (q, x, y, a, b) => { g.fillStyle = INK[q]; g.fillRect(x * w - .5, y * h - .5, a * w + 1, b * h + 1); }, w, h); hem(g, w, h); return c; }
function hem(g, w, h) { g.strokeStyle = 'rgba(0,0,0,.16)'; g.lineWidth = 2; g.setLineDash([7, 4]); g.strokeRect(w * .012, h * .018, w * .976, h * .964); g.setLineDash([]); g.fillStyle = 'rgba(250,248,240,.92)'; g.fillRect(0, 0, w * .022, h); }
const FLAGS = {
  tide: ['Tide', () => { const [c, g] = cv(1024, 683), w = 1024, h = 683; g.fillStyle = INK.r; g.fillRect(0, 0, w, h); const W = (y, a, col) => { g.fillStyle = col; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 8) g.lineTo(x, y + a * Math.sin(x / w * 6.283 * 1.5 + y * .01)); g.lineTo(w, h); g.fill(); }; g.fillStyle = INK.y; g.beginPath(); g.arc(w * .34, h * .47, h * .23, 0, 7); g.fill(); W(h * .56, 34, INK.w); W(h * .70, 34, INK.b); hem(g, w, h); return c; }],
  cross: ['Signal', () => signal(5, 1024, 683)], stripes: ['Stripes', () => signal(4, 1024, 683)], diamond: ['Diamond', () => signal(11, 1024, 683)],
  race: ['Race', () => { const [c, g] = cv(1024, 683); for (let i = 0; i < 9; i++) for (let j = 0; j < 6; j++) { g.fillStyle = (i + j) & 1 ? INK.w : INK.k; g.fillRect(i * 113.8, j * 113.8, 114.5, 114.5); } return c; }]
};
const DYES = { red: ['Red', '#c9252b', '#8f1419'], blue: ['Blue', '#1c4fa8', '#e9e4d6'], yellow: ['Yellow', '#f2b81c', '#d3222a'], white: ['White', '#f1eee4', '#1746a2'], black: ['Black', '#22242b', '#f2b81c'], green: ['Green', '#1f7a56', '#f1eee4'] };
const PATTERNS = { plain: 'Plain', stripe: 'Stripe', check: 'Gingham', dots: 'Dots' };
function dyed(kind, dye, pat) {
  const S = 1024, [c, g] = cv(S, S), [, a, b] = DYES[dye], base = a; g.fillStyle = base; g.fillRect(0, 0, S, S); const nx = kind === 'dress' ? 14 : kind === 'shirt' ? 26 : 16, ny = kind === 'dress' ? 14 : kind === 'shirt' ? 18 : 16, sx = S / nx, sy = S / ny;
  if (pat === 'stripe') { g.fillStyle = b; if (kind === 'shirt' || kind === 'dress') for (let i = 0; i < ny; i++) g.fillRect(0, i * sy + sy * .3, S, sy * .34); else for (let i = 0; i < nx; i++) g.fillRect(i * sx + sx * .3, 0, sx * .34, S); }
  if (pat === 'check') { g.fillStyle = b; g.globalAlpha = .5; for (let i = 0; i < nx; i++) g.fillRect(i * sx, 0, sx / 2, S); for (let i = 0; i < ny; i++) g.fillRect(0, i * sy, S, sy / 2); g.globalAlpha = 1; }
  if (pat === 'dots') { g.fillStyle = b; for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) { g.beginPath(); g.ellipse((i + (j & 1 ? .75 : .25)) * sx, (j + .5) * sy, sx * .17, sy * .17, 0, 0, 7); g.fill(); } }
  if (kind === 'dress') { g.fillStyle = b; g.fillRect(0, S * .93, S, S * .035); g.fillRect(0, 0, S, S * .018); g.fillRect(0, S * .285, S, S * .03); }
  if (kind === 'coat') { g.fillStyle = b; for (const x of [.455, .535]) for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(S * x, S * (.2 + i * .13), S * .011, S * .012, 0, 0, 7); g.fill(); } }
  if (kind === 'cape' || kind === 'cloth') { g.strokeStyle = b; g.lineWidth = S * .012; g.strokeRect(S * .035, S * .035, S * .93, S * .93); }
  return c;
}

// Parachute gores in signal colours, laid out for the square-to-disc canopy
function gores() { const S = 1024, [c, g] = cv(S, S), K = ['r', 'w', 'b', 'y']; for (let y = 0; y < S; y += 2) for (let x = 0; x < S; x += 2) { const u = x / S * 2 - 1, v = y / S * 2 - 1, X = u * Math.sqrt(1 - v * v / 2), Y = v * Math.sqrt(1 - u * u / 2), t = (Math.atan2(Y, X) / 6.28318 + 1) * 16, r = Math.hypot(X, Y); g.fillStyle = r < .13 ? INK.w : INK[K[Math.floor(t) % 4]]; g.fillRect(x, y, 2, 2); } return c; }

const solid = d => { const [c, g] = cv(8, 8); g.fillStyle = DYES[d][1]; g.fillRect(0, 0, 8, 8); return c; };
const EXTRA = {
  towel: () => { const [c, g] = cv(256, 384); g.fillStyle = '#f3e9d4'; g.fillRect(0, 0, 256, 384); g.fillStyle = '#1c6f8a'; for (const y of [.08, .13, .84, .89]) g.fillRect(0, y * 384, 256, y === .08 || y === .89 ? 8 : 14); return c; },
  sock: () => { const [c, g] = cv(64, 512); for (let i = 0; i < 6; i++) { g.fillStyle = i & 1 ? '#f4f1e8' : '#e0431b'; g.fillRect(0, i * 512 / 6, 64, 87); } return c; },
  sail: () => { const [c, g] = cv(768, 1024); g.fillStyle = '#f2ead6'; g.fillRect(0, 0, 768, 1024); g.fillStyle = '#c9252b'; g.fillRect(0, 640, 768, 86); g.fillStyle = '#1c4fa8'; g.fillRect(0, 748, 768, 40); g.strokeStyle = 'rgba(90,70,40,.35)'; g.lineWidth = 3; for (let i = 1; i < 9; i++) { g.beginPath(); g.moveTo(0, i * 114); g.lineTo(768, i * 114); g.stroke(); } g.lineWidth = 22; g.strokeStyle = 'rgba(214,198,160,1)'; g.strokeRect(0, 0, 768, 1024); return c; }
};
