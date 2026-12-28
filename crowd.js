// Cheap flags for the distance. Seven ways to draw one, and an automatic mode that picks by size on screen.
'use strict';
const CROWDS = {
  auto:   { n: 'Automatic', t: 0, how: 'Picks one of the systems below for each flag by how tall it is on screen, and dissolves between them. Flags outside the view or lost in the haze are skipped.' },
  wave:   { n: 'Waves', t: 252, how: 'Every vertex is a formula of time. The most detailed of the formula flags.' },
  ribbon: { n: 'Ribbon', t: 16, how: 'Eight segments bend, and the folds between them are worked out for each pixel, so the lighting stays as smooth as the full mesh.' },
  baked:  { n: 'Baked simulation', t: 252, how: 'A real simulation recorded once as a texture of positions. Every flag plays it from a different moment.' },
  echo:   { n: 'Delayed copy', t: 252, how: 'Every flag replays the simulated flag in front with its own delay of up to a second. Grab that flag and the pull travels through the crowd.' },
  card:   { n: 'Shaded card', t: 2, how: 'One flat rectangle. The pixel shader cuts the waving outline and paints the folds.' },
  book:   { n: 'Flipbook', t: 2, how: 'Pre-drawn from 16 directions and 12 moments. The picture stores cloth position and light instead of colour, so one small atlas serves every design.' },
  dot:    { n: 'Dots', t: 0, how: 'A single point for each flag, sized to match and showing a tiny copy of its design. For flags a few pixels tall.' }
};
const CR_LIB = GL_LIB + `uniform mat4 uVP;uniform float uT,uU,uFlat,uFog,uPx;uniform vec2 uDir;
layout(location=0)in vec4 aB;layout(location=1)in float aF;
out vec3 vP;out vec2 vU;flat out float vK,vF;
float ph(float k){return fract(k*.61803)*40.;}
vec4 wv(){float g=.82+.18*sin(uT*.7-dot(aB.xz,uDir)*.35),U=max(uU*g,.3);return vec4(.11*smoothstep(.5,7.,U),7.6*U*.42*(uT+ph(aB.w)),atan(18./(U*U+.5))*.95,U);}
vec3 put(vec3 p){return aB.xyz+vec3(uDir.x*p.x-uDir.y*p.z,p.y,uDir.y*p.x+uDir.x*p.z);}
vec3 fl(vec3 p){return uFlat>.5?vec3(p.x-uSun.x*p.y/uSun.y,.004,p.z-uSun.z*p.y/uSun.y):p;}
void done(vec3 p,vec2 u){vP=p;vU=u;vK=mod(aB.w,14.);vF=aF;gl_Position=uVP*vec4(fl(p),1.);}
`;
const CR_WAVE = `uniform vec2 uH;float zz(float r,float y,float T){return sin(7.6*r-T+y)+.35*sin(14.4*r-uH.x*T-y*1.6)+.14*sin(28.*r-uH.y*T+y*3.);}
float dz(float r,float y,float T,float A){float u=max(r/.9,.02),e=A*pow(u,.8);return e*(7.6*cos(7.6*r-T+y)+5.04*cos(14.4*r-uH.x*T-y*1.6)+3.92*cos(28.*r-uH.y*T+y*3.))+A*.8/.9*pow(u,-.2)*zz(r,y,T);}
`;
const CR_FRAG = GL_LIB + `precision highp sampler2DArray;in vec3 vP;in vec2 vU;flat in float vK,vF;out vec4 o;uniform sampler2DArray uA;uniform float uFlat,uFog;uniform vec2 uDir;
// screen-door dissolve: two systems share the pixels while one hands over to the other
void fade(){if(vF>=1.)return;float n=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));if(vF>=0.?n>=vF:n<-vF)discard;}
bool dark(){if(uFlat<.5)return false;o=vec4(.03,.04,.07,.42*exp(-length(vP-uEye)*.05));return true;}
void lit(vec3 a,float k,vec3 am){vec3 V=normalize(uEye-vP),c=a*(sunCol()*k+am*.62);float d=length(vP-uEye);c=mix(c,skyCol(normalize(vec3(-V.x,0.,-V.z))),1.-exp(-d*d*uFog));o=vec4(tone(c),1.);}
void cloth(vec3 a,vec3 N){vec3 V=normalize(uEye-vP);if(dot(N,V)<0.)N=-N;float nl=dot(N,uSun);lit(a,max(nl,0.)*.34+max(-nl,0.)*.17,amb(N));}
vec3 dye(vec2 u){return pow(texture(uA,vec3(u,vK)).rgb,vec3(2.2));}
vec3 wld(vec3 n){return normalize(vec3(uDir.x*n.x-uDir.y*n.z,n.y,uDir.y*n.x+uDir.x*n.z));}
`;
const CR = {
  wave: [CR_LIB + CR_WAVE + `out vec3 vN;vec3 w(vec2 q,vec4 W){float r=q.x*.9;return vec3(r*.95*cos(W.z),-q.y*.6-r*.95*sin(W.z),W.x*pow(q.x,.8)*zz(r,q.y,W.y));}
void main(){vec2 q=vec2(gl_VertexID%15,gl_VertexID/15)/vec2(14.,9.);vec4 W=wv();vec3 p=w(q,W),a=w(q+vec2(.03,0),W)-p,c=w(q+vec2(0,.03),W)-p,n=normalize(cross(a,c));vN=vec3(uDir.x*n.x-uDir.y*n.z,n.y,uDir.y*n.x+uDir.x*n.z);done(put(p),q);}`,
  CR_FRAG + `in vec3 vN;void main(){fade();if(dark())return;cloth(dye(vU),normalize(vN));}`],
  ribbon: [CR_LIB + CR_WAVE + `flat out vec4 vW;void main(){vec2 q=vec2(float(gl_VertexID/2)/8.,gl_VertexID%2);vec4 W=wv();float r=q.x*.9;vW=W;done(put(vec3(r*.95*cos(W.z),-q.y*.6-r*.95*sin(W.z),W.x*pow(q.x,.8)*zz(r,q.y,W.y))),q);}`,
  CR_FRAG + CR_WAVE + `flat in vec4 vW;void main(){fade();if(dark())return;cloth(dye(vU),wld(vec3(dz(vU.x*.9,vU.y,vW.y,vW.x),0.,-.95*cos(vW.z))));}`],
  card: [CR_LIB + `flat out vec4 vW;out vec2 vQ;void main(){vec4 W=wv();W.z=min(W.z,1.3);vec2 q=vec2(gl_VertexID%2,gl_VertexID/2);float X=.855*cos(W.z),D=.855*sin(W.z);vQ=vec2(q.x*X,.05-q.y*(.70+D));vW=W;done(put(vec3(vQ,0.)),q);}`,
  CR_FRAG + CR_WAVE + `flat in vec4 vW;in vec2 vQ;void main(){fade();float r=vQ.x/(.95*cos(vW.z)),T=vW.y,y=(-vQ.y-r*.95*sin(vW.z)+.24*vW.x*pow(max(r/.9,0.),.8)*sin(7.6*r-T+.6))/.6;if(y<0.||y>1.)discard;if(dark())return;vec2 u=vec2(r/.9,y);cloth(pow(textureGrad(uA,vec3(u,vK),dFdx(vQ)*vec2(1.1,1.6),dFdy(vQ)*vec2(1.1,1.6)).rgb,vec3(2.2)),wld(vec3(dz(r,y,T,vW.x),0.,-.95*cos(vW.z))));}`],
  frames: [CR_LIB + `uniform highp sampler2D uX;uniform int uHead,uLen;uniform float uLoop;out vec3 vN;vec3 P(int i,int j,int f){return texelFetch(uX,ivec2(clamp(i,0,14),clamp(j,0,9)+10*f),0).xyz;}
void main(){int i=gl_VertexID%15,j=gl_VertexID/15,L=uLen,d=int(fract(aB.w*.61803)*float(uLoop>.5?L:L-3)),f=uLoop>.5?(uHead+d)%L:(uHead-d+2*L)%L;vec3 p=P(i,j,f);vN=cross(P(i+1,j,f)-P(i-1,j,f),P(i,j+1,f)-P(i,j-1,f));done(aB.xyz+p,vec2(i,j)/vec2(14.,9.));}`,
  CR_FRAG + `in vec3 vN;void main(){fade();if(dark())return;cloth(dye(vU),normalize(vN+1e-9));}`],
  // the atlas has 16 directions across and 12 moments down; red and green hold the place on the cloth, blue the light
  bake: [`#version 300 es
precision highp float;uniform vec2 uR;uniform float uPh,uA0,uDr;uniform vec3 uS;out vec2 vU;out vec3 vN;out vec3 vV;
float zz(float r,float y,float T){return sin(7.6*r-T+y)+.35*sin(14.4*r-2.*T-y*1.6)+.14*sin(28.*r-3.*T+y*3.);}vec3 w(vec2 q){float r=q.x*.9;return vec3(r*.95*cos(uDr),-q.y*.6-r*.95*sin(uDr),uA0*pow(q.x,.8)*zz(r,q.y,uPh));}
void main(){vec2 q=vec2(gl_VertexID%15,gl_VertexID/15)/vec2(14.,9.);vec3 p=w(q);vN=cross(w(q+vec2(.03,0))-p,w(q+vec2(0,.03))-p);vec2 f=vec2(uR.y,-uR.x);vV=vec3(-f.x,0.,-f.y);vU=q;gl_Position=vec4((dot(p.xz,uR)-.43*uR.x)/.6,(p.y+.72)/.82,dot(p.xz,f)*.5,1.);}`,
  `#version 300 es
precision highp float;in vec2 vU;in vec3 vN,vV;uniform vec3 uS;out vec4 o;void main(){vec3 N=normalize(vN);if(dot(N,vV)<0.)N=-N;float nl=dot(N,uS);o=vec4(vU,max(nl,0.)+max(-nl,0.)*.5,1.);}`],
  book: [CR_LIB + `out vec2 vT;flat out float vL;void main(){vec2 q=vec2(gl_VertexID%2,gl_VertexID/2);vec3 f=aB.xyz+vec3(uDir.x,0.,uDir.y)*.4-uEye;f.y=0.;f=normalize(f);vec3 r=vec3(-f.z,0.,f.x);vec2 R=vec2(dot(r.xz,uDir),dot(r.xz,vec2(-uDir.y,uDir.x)));float a=mod(floor(atan(R.y,R.x)/6.283185*16.+.5)+16.,16.),m=mod(floor(wv().y/6.283185*12.),12.);vT=(vec2(a,m)+vec2(q.x,1.-q.y))/vec2(16.,12.);vL=log2(max(1.,192./(uPx*.9/length(aB.xyz-uEye))));
done(aB.xyz+r*(.43*R.x+(q.x*2.-1.)*.6)+vec3(0.,.10-q.y*1.64,0.),q);}`,
  CR_FRAG + `uniform sampler2D uAt;in vec2 vT;flat in float vL;void main(){fade();vec4 s=texture(uAt,vT);if(s.a<.5)discard;s.rgb/=s.a;lit(pow(textureLod(uA,vec3(s.xy,vK),vL).rgb,vec3(2.2)),s.b*.34,amb(vec3(0.)));}`],
  dot: [CR_LIB + `flat out vec4 vQ;void main(){vec4 W=wv();float X=.43*cos(W.z);vec3 p=aB.xyz+vec3(uDir.x*X,-.3-.43*sin(W.z),uDir.y*X);float D=length(p-uEye),px=uPx/D;vec3 f=normalize(vec3(p.x-uEye.x,0.,p.z-uEye.z));float c=dot(vec2(-f.z,f.x),uDir)*cos(W.z),s=max(px*.9,1.5);done(p,vec2(0));gl_PointSize=s;vQ=vec4(max(abs(c),1.6/s),max(.67,1.2/s),sign(c),log2(max(1.,192./s)));}`,
  CR_FRAG + `uniform float uT;flat in vec4 vQ;void main(){fade();vec2 c=gl_PointCoord-.5;if(abs(c.x)>vQ.x*.5||abs(c.y)>vQ.y*.5)discard;vec2 u=vec2(c.x/vQ.x*vQ.z,c.y/vQ.y)+.5;lit(pow(textureLod(uA,vec3(u,vK),vQ.w).rgb,vec3(2.2)),.13+.05*sin(uT*9.+vP.x*7.+vP.z*3.),amb(vec3(0.)));}`],
  pole: [CR_LIB + `void main(){float s=float(gl_VertexID%2)*2.-1.,t=float(gl_VertexID/2);vec3 v=normalize(cross(vec3(0,1,0),uFlat>.5?uSun:uEye-aB.xyz));done(vec3(aB.x,(aB.y+.05)*t,aB.z)+v*s*.012,vec2(0));}`,
  CR_FRAG + `void main(){if(dark())return;vec3 N=normalize(uEye-vP);lit(vec3(.85*.85),max(dot(N,uSun),0.)*.34,amb(N));}`]
};

class Crowd {
  constructor(R, designs) {
    const gl = this.gl = R.gl; this.R = R; this.P = {}; this.N = 0; this.seen = 0; this.tris = 0; this.cnt = {}; this.head = 0; this.bakeKey = '';
    this.tex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex); gl.texImage3D(gl.TEXTURE_2D_ARRAY, 0, gl.RGBA, 192, 128, designs.length, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); designs.forEach((c, i) => gl.texSubImage3D(gl.TEXTURE_2D_ARRAY, 0, 0, 0, i, 192, 128, 1, gl.RGBA, gl.UNSIGNED_BYTE, c)); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D_ARRAY, an.TEXTURE_MAX_ANISOTROPY_EXT, 4);
    const I = []; for (let j = 0; j < 9; j++) for (let i = 0; i < 14; i++) { const a = j * 15 + i; I.push(a, a + 1, a + 16, a, a + 16, a + 15); } this.ib = gl.createBuffer(); this.nI = I.length; this.va = {}; this.bareVao = gl.createVertexArray(); gl.bindVertexArray(this.bareVao); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW); gl.bindVertexArray(null);
    const mk = L => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, 15, 10 * L, 0, gl.RGBA, gl.FLOAT, null); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST); return t; }; this.ring = mk(64); this.loop = mk(96); this.slab = new Float32Array(15 * 10 * 4); this.filled = false;
  }
  prog(k) { return this.P[k] || (this.P[k] = program(this.gl, CR[k][0], CR[k][1])); }
  layout(N) { // flags stand in loose rows, nearest first, so near ones hide far ones before they are shaded
    if (this.N === N) return; this.N = N; const C = Math.round(40 * Math.sqrt(N / 1000)), k1 = N > 1500 ? 1.3 : 1.75, k2 = N > 1500 ? 1.45 : 1.9, B = this.B = new Float32Array(N * 4), h = (i, s) => { const v = Math.sin(i * 12.9898 + s) * 43758.5453; return v - Math.floor(v); };
    for (let k = 0; k < N; k++) { const i = k % C, j = (k / C) | 0; B[k * 4] = (i - C / 2 + .5) * k1 + (h(k, 1) - .5) * .8 + .8; B[k * 4 + 1] = 1.75 + .7 * h(k, 2); B[k * 4 + 2] = -2.6 - j * k2 - h(k, 1) * .7; B[k * 4 + 3] = k; } this.fog = N > 1500 ? .00034 : .0009; this.far = Math.sqrt(5.6 / this.fog); this.bins = {};
  }
  // Sort every visible flag into the system that will draw it. px is the flag's height on screen in device pixels.
  cull(method) {
    const { B, N, R } = this, m = R.VP, E = R.E, H = R.canvas.height, k = this.px = H / (2 * Math.tan(R.cam.fov / 2)), far2 = this.far * this.far, use = {}, bin = n => { const b = this.bins[n] || (this.bins[n] = { d: new Float32Array(N * 5), n: 0 }); b.n = 0; use[n] = b; return b; }, put = (b, i, f) => { const o = b.n++ * 5; b.d[o] = B[i]; b.d[o + 1] = B[i + 1]; b.d[o + 2] = B[i + 2]; b.d[o + 3] = B[i + 3]; b.d[o + 4] = f; };
    let seen = 0; const pole = bin('pole'), sh = bin('shade'), T = method === 'auto' ? ['wave', 'ribbon', 'book', 'dot'].map(bin) : [bin(method)], cut = [84, 30, 8], pl = []; for (const [a, s] of [[0, 1], [0, -1], [1, 1], [1, -1]]) { const q = [0, 1, 2, 3].map(j => m[j * 4 + 3] + s * m[j * 4 + a]), l = Math.hypot(q[0], q[1], q[2]); pl.push(q.map(v => v / l)); }
    for (let i = 0; i < N * 4; i += 4) {
      const x = B[i], y = B[i + 1], z = B[i + 2], dx = x - E[0], dy = y - E[1], dz = z - E[2], d2 = dx * dx + dy * dy + dz * dz; if (d2 > far2) continue; let r = 9; for (const p of pl) { const v = p[0] * x + p[1] * (y - .8) + p[2] * z + p[3]; if (v < r) r = v; } if (r < -4.2) continue;
      if (d2 < 2025) put(sh, i, 1); if (r < -2) continue; seen++; put(pole, i, 1); if (T.length === 1) { put(T[0], i, 1); continue; }
      const h = .6 * k / Math.sqrt(d2); let t = 0; while (t < 3 && h < cut[t] * .94) t++; const f = t < 3 ? (h - cut[t] * .94) / (cut[t] * .12) : 1; if (f >= 1) put(T[t], i, 1); else { put(T[t], i, f); put(T[t + 1], i, -f || -1e-6); }
    }
    this.seen = seen; this.use = use; const gl = this.gl; for (const n in use) { const b = use[n]; if (!this.va[n]) { const v = this.va[n] = { v: gl.createVertexArray(), b: gl.createBuffer() }; gl.bindVertexArray(v.v); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib); gl.bindBuffer(gl.ARRAY_BUFFER, v.b); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 20, 0); gl.vertexAttribDivisor(0, 1); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 1, gl.FLOAT, false, 20, 16); gl.vertexAttribDivisor(1, 1); gl.bindVertexArray(null); } gl.bindBuffer(gl.ARRAY_BUFFER, this.va[n].b); gl.bufferData(gl.ARRAY_BUFFER, b.d.subarray(0, b.n * 5), gl.DYNAMIC_DRAW); }
  }
  slabOf(c) { // the simulated flag, thinned to 15 x 10 points and halved in size
    const p = c.parts[0], S = this.slab, b = c.base; for (let j = 0; j < 10; j++) for (let i = 0; i < 15; i++) { const v = (p.v0 + Math.round(j / 9 * p.rows) * (p.cols + 1) + Math.round(i / 14 * p.cols)) * 3, o = (j * 15 + i) * 4; for (let k = 0; k < 3; k++) S[o + k] = (c.x[v + k] - b[k]) * .5; } return S;
  }
  record(c) { const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.ring); const S = this.slabOf(c); if (!this.filled) { for (let f = 0; f < 64; f++) gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, f * 10, 15, 10, gl.RGBA, gl.FLOAT, S); this.filled = true; } this.head = (this.head + 1) % 64; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, this.head * 10, 15, 10, gl.RGBA, gl.FLOAT, S); }
  bakeLoop(sim) {
    const w = sim.wind, key = [Math.round(w.speed), w.angle.toFixed(1), sim.o.fabric].join(); if (key === this.loopKey) return; this.loopKey = key; const s = new Sim(); Object.assign(s.o, { fabric: sim.o.fabric, cols: 18, substeps: 8, solver: 'small', guard: false, limit: 'lra' }); for (const k of ['speed', 'angle', 'gust', 'aero', 'g']) s.wind[k] = w[k]; s.load('flag'); const N = 96, X = 20, F = []; for (let i = 0; i < 50 + N + X; i++) { s.step(1 / 60); if (i >= 50) F.push(Float32Array.from(this.slabOf(s.cloths[0]))); }
    const D = new Float32Array(N * 600); for (let f = 0; f < N; f++) { const A = F[f + X], a = f >= N - X ? (f - (N - X) + 1) / X : 0, C = a ? F[f + X - N] : null; for (let i = 0; i < 600; i++) D[f * 600 + i] = a ? A[i] + (C[i] - A[i]) * a : A[i]; } const gl = this.gl; gl.bindTexture(gl.TEXTURE_2D, this.loop); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 15, 10 * N, gl.RGBA, gl.FLOAT, D);
  }
  bakeBook(w) {
    const gl = this.gl, sun = this.R.sun, [dx, dz] = w.dir(), U = Math.round(Math.max(.3, w.speed * .92) * 2) / 2, key = [U, w.angle.toFixed(2), this.R.dusk].join(); if (key === this.bakeKey) return; this.bakeKey = key; const W = 1536, H = 1536;
    if (!this.atlas) { this.atlas = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.atlas); gl.texStorage2D(gl.TEXTURE_2D, 4, gl.RGBA8, W, H); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); this.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, this.atlas, 0); const d = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, d); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT16, W, H); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, d); }
    const p = this.prog('bake'), u = p.u; gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, W, H); gl.disable(gl.BLEND); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.useProgram(p.p); gl.bindVertexArray(this.bareVao); gl.uniform1f(u.uA0, .11 * Math.min(1, Math.max(0, (U - .5) / 6.5)) ** 2 * (3 - 2 * Math.min(1, Math.max(0, (U - .5) / 6.5)))); gl.uniform1f(u.uDr, Math.atan(18 / (U * U + .5)) * .95); gl.uniform3f(u.uS, sun[0] * dx + sun[2] * dz, sun[1], -sun[0] * dz + sun[2] * dx);
    for (let a = 0; a < 16; a++) for (let m = 0; m < 12; m++) { gl.viewport(a * 96 + 1, m * 128 + 1, 94, 126); const f = a / 16 * 2 * Math.PI; gl.uniform2f(u.uR, Math.cos(f), Math.sin(f)); gl.uniform1f(u.uPh, m / 12 * 2 * Math.PI); gl.drawElements(gl.TRIANGLES, this.nI, gl.UNSIGNED_SHORT, 0); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.bindTexture(gl.TEXTURE_2D, this.atlas); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAX_LEVEL, 3); gl.bindVertexArray(null);
  }
  prepare(sim, gpu) { // before the main picture: everything that needs its own render target or a recording
    const o = sim.o; this.layout(o.crowdN); let m = o.crowdM; if (m === 'echo' && gpu) m = 'baked'; this.m = m; if (m === 'baked') this.bakeLoop(sim); if (m === 'echo' && sim.t !== this.recT) { this.recT = sim.t; this.record(sim.cloths[0]); } if (m === 'book' || m === 'auto') this.bakeBook(sim.wind); this.cull(m);
  }
  one(n, bin, sim, flat) {
    const gl = this.gl, b = this.use[bin]; if (!b || !b.n) return; const k = n === 'baked' || n === 'echo' ? 'frames' : n, p = this.prog(k), u = p.u, d = sim.wind.dir(), v = this.va[bin]; gl.useProgram(p.p); this.R.common(u, this.R.VP); const f = (q, x) => { if (u[q]) gl.uniform1f(u[q], x); }; f('uT', sim.wind.t); f('uU', sim.wind.speed); f('uFlat', flat ? 1 : 0); f('uFog', this.fog); f('uPx', this.px); if (u.uDir) gl.uniform2f(u.uDir, d[0], d[1]); if (u.uH) { if (this.m === 'auto') gl.uniform2f(u.uH, 2, 3); else gl.uniform2f(u.uH, 1.63, 2.9); }      // whole multiples repeat, so the flipbook and the live waves stay in step
    if (u.uA) { gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D_ARRAY, this.tex); gl.uniform1i(u.uA, 3); } if (u.uAt) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, this.atlas); gl.uniform1i(u.uAt, 4); } if (u.uX) { gl.activeTexture(gl.TEXTURE4); gl.bindTexture(gl.TEXTURE_2D, n === 'echo' ? this.ring : this.loop); gl.uniform1i(u.uX, 4); gl.uniform1i(u.uHead, n === 'echo' ? this.head : Math.floor(sim.wind.t * 60) % 96); gl.uniform1i(u.uLen, n === 'echo' ? 64 : 96); f('uLoop', n === 'echo' ? 0 : 1); }
    gl.bindVertexArray(v.v); if (k === 'wave' || k === 'frames') gl.drawElementsInstanced(gl.TRIANGLES, this.nI, gl.UNSIGNED_SHORT, 0, b.n); else if (k === 'dot') gl.drawArraysInstanced(gl.POINTS, 0, 1, b.n); else gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, k === 'ribbon' ? 18 : 4, b.n); if (!flat && n !== 'pole') { this.cnt[n] = b.n; this.tris += b.n * CROWDS[n].t; } gl.activeTexture(gl.TEXTURE0);
  }
  draw(sim, flat) {
    if (flat) { this.one('pole', 'shade', sim, true); this.one({ auto: 'ribbon', book: 'card', dot: 'card' }[this.m] || this.m, 'shade', sim, true); this.gl.bindVertexArray(null); return; }
    this.tris = 0; this.cnt = {}; for (const n of this.m === 'auto' ? ['wave', 'ribbon', 'book', 'dot'] : [this.m]) this.one(n, n, sim, false); this.one('pole', 'pole', sim, false); this.gl.bindVertexArray(null);
  }
}
