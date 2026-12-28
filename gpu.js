// Cloth solved entirely in fragment shaders: positions live in a float texture and never visit the CPU
'use strict';
const GP_V = `#version 300 es
void main(){gl_Position=vec4(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.,0.,1.);}`;
const GP_LIB = `#version 300 es
precision highp float;precision highp int;precision highp sampler2D;uniform sampler2D uX,uP,uVl;uniform ivec2 uN;uniform vec2 uD;uniform float h;out vec4 o;
vec4 X(sampler2D s,ivec2 c){return texelFetch(s,c,0);}bool in_(ivec2 c){return c.x>=0&&c.y>=0&&c.x<uN.x&&c.y<uN.y;}`;
const GP_PRED = GP_LIB + `uniform float uRho,uT,uU,uG,uDrag,uGrav;uniform vec2 uDir;uniform vec4 uK[8];uniform vec3 uA[8];uniform vec4 uGrab;uniform vec3 uGrabP;
vec3 wind(vec3 p){vec3 q=p-vec3(uDir.x,0,uDir.y)*uU*uT,s=vec3(0);for(int i=0;i<8;i++)s+=uA[i]*cos(dot(uK[i].xyz,q)+uK[i].w);return vec3(uDir.x,0,uDir.y)*uU+s*uU*uG*.8;}
void main(){ivec2 c=ivec2(gl_FragCoord.xy);vec4 x=X(uX,c);vec3 v=X(uVl,c).xyz;if(x.w==0.){o=x;return;}
 ivec2 m=uN-1;vec3 a=X(uX,min(c+ivec2(1,0),m)).xyz-X(uX,max(c-ivec2(1,0),ivec2(0))).xyz,b=X(uX,min(c+ivec2(0,1),m)).xyz-X(uX,max(c-ivec2(0,1),ivec2(0))).xyz,n=normalize(cross(a,b)+1e-9);
 vec3 u=wind(x.xyz)-v;float s=length(u)+1e-5,un=dot(u,n),ct=abs(un)/s,k=.6*s,D=k*(1.1*ct+.06),L=k*.9*ct*sign(un);vec3 f=(D*u+L*s*(n-un*u/(s*s)))/(1.+(D+abs(L))*h/uRho);
 v+=h*(vec3(0,-uGrav,0)+f/uRho);v*=exp(-uDrag*h);
 // neighbour average of velocity acts as internal friction
 vec3 av=vec3(0);float w=0.;for(int i=0;i<4;i++){ivec2 d=c+ivec2(i==0?1:i==1?-1:0,i==2?1:i==3?-1:0);if(in_(d)){av+=X(uVl,d).xyz;w+=1.;}}v=mix(v,av/w,.22);
 o=vec4(x.xyz+h*v,1.);}`;
const GP_SOLVE = GP_LIB + `uniform float uKs,uKb;uniform int uMode;uniform float uPin;uniform vec4 uSph[2];uniform vec3 uSphV[2];uniform vec4 uDisc;uniform vec4 uGrab;uniform vec3 uGrabP;
void main(){ivec2 c=ivec2(gl_FragCoord.xy);vec4 p=X(uP,c);if(p.w==0.){o=p;return;}
 vec3 s=vec3(0);float w=0.;ivec2 O[12]=ivec2[12](ivec2(1,0),ivec2(-1,0),ivec2(0,1),ivec2(0,-1),ivec2(1,1),ivec2(-1,1),ivec2(1,-1),ivec2(-1,-1),ivec2(2,0),ivec2(-2,0),ivec2(0,2),ivec2(0,-2));
 for(int i=0;i<12;i++){ivec2 q=c+O[i];if(!in_(q))continue;vec4 y=X(uP,q);float L=length(vec2(O[i])*uD),k=i<4?1.:i<8?uKs:uKb;vec3 d=y.xyz-p.xyz;float l=length(d)+1e-9;s+=k*(1./(1.+y.w))*(l-L)*d/l;w+=k;}
 vec3 x=p.xyz+1.35*s/w;
 // long unilateral links, as in hierarchical PBD, carry stretch across the dense mesh quickly
 s=vec3(0);w=0.;for(int i=0;i<8;i++){ivec2 q=c+(i<4?4:16)*ivec2(i%4==0?1:i%4==1?-1:0,i%4==2?1:i%4==3?-1:0);if(!in_(q))continue;vec4 y=X(uP,q);float L=length(vec2(q-c)*uD)*1.006;vec3 d=y.xyz-p.xyz;float l=length(d);if(l>L){s+=(1./(1.+y.w))*(l-L)*d/l;w+=1.;}}if(w>0.)x+=.55*s/max(w,2.);
 // long range attachment: never further from the pin than the cloth between them allows
 if(uMode==0){for(int i=0;i<3;i++){ivec2 e=ivec2(0,i==0?0:i==1?uN.y-1:c.y);vec3 a=X(uP,e).xyz,d=x-a;float l=length(d),m=length(vec2(c-e)*uD)*1.012;if(l>m)x=a+d*m/l;}}
 if(uMode==2){int g=int(floor(float(c.x)/uPin+.5)*uPin);g=min(g,uN.x-1);vec3 a=X(uP,ivec2(g,0)).xyz,d=x-a;float l=length(d),m=length(vec2(c-ivec2(g,0))*uD)*1.01;if(l>m)x=a+d*m/l;}
 vec3 pr=X(uX,c).xyz;
 for(int i=0;i<2;i++)if(uSph[i].w>0.){vec3 d=x-uSph[i].xyz;float l=length(d),r=uSph[i].w+.008;if(l<r){vec3 n=d/l;x=uSph[i].xyz+n*r;vec3 t=x-pr-uSphV[i]*h;t-=n*dot(n,t);float q=length(t);if(q>1e-7)x-=t*min(1.,.45*(r-l)/q);}}
 if(uDisc.w>0.){vec3 d=x-uDisc.xyz;float r=length(d.xz),rr=.03,qx=r-uDisc.w+rr,qy=abs(d.y)-.15+rr;if(qx<rr&&qy<rr){float k=length(max(vec2(qx,qy),0.))+min(max(qx,qy),0.)-rr-.008;if(k<0.){vec3 n=(qx>0.&&qy>0.)?normalize(vec3(d.x/r*qx,qy*sign(d.y),d.z/r*qx)):qx>qy?vec3(d.x/r,0,d.z/r):vec3(0,sign(d.y),0);x-=n*k;vec3 t=x-pr;t-=n*dot(n,t);float q=length(t);if(q>1e-7)x-=t*min(1.,.45*-k/q);}}}
 if(x.y<.008){float k=.008-x.y;x.y=.008;vec2 t=x.xz-pr.xz;float q=length(t);if(q>1e-7)x.xz-=t*min(1.,.5*k/q);}
 if(uGrab.z>0.){float r=length((vec2(c)-uGrab.xy)*uD);if(r<uGrab.z)x=mix(x,uGrabP+(x-X(uP,ivec2(uGrab.xy)).xyz),1.);if(ivec2(uGrab.xy)==c)x=uGrabP;}
 o=vec4(x,1.);}`;
const GP_VEL = GP_LIB + `void main(){ivec2 c=ivec2(gl_FragCoord.xy);o=vec4((X(uP,c).xyz-X(uX,c).xyz)/h,1.);float l=length(o.xyz);if(l>25.)o.xyz*=25./l;}`;
class GpuCloth {
  constructor(gl, c, mul) {
    this.gl = gl; this.kind = c.kind; const p = c.parts[0], k = mul; this.nx = Math.min(256, p.cols * k + 1); this.ny = Math.min(256, p.rows * k + 1); const { nx, ny } = this; this.k = k;
    const R = (i, j) => { const v = p.v0 + j * (p.cols + 1) + i; return [c.rest[v * 3], c.rest[v * 3 + 1], c.rest[v * 3 + 2]]; }; this.W = V.len(V.sub(R(p.cols, 0), R(0, 0))); this.H = V.len(V.sub(R(0, p.rows), R(0, 0)));
    const D = new Float32Array(nx * ny * 4); for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const a = i / (nx - 1) * p.cols, b = j / (ny - 1) * p.rows, i0 = Math.min(p.cols - 1, a | 0), j0 = Math.min(p.rows - 1, b | 0), u = a - i0, v = b - j0, at = (x, y) => (p.v0 + y * (p.cols + 1) + x) * 3, o = (j * nx + i) * 4; for (let d = 0; d < 3; d++) D[o + d] = (c.x[at(i0, j0) + d] * (1 - u) + c.x[at(i0 + 1, j0) + d] * u) * (1 - v) + (c.x[at(i0, j0 + 1) + d] * (1 - u) + c.x[at(i0 + 1, j0 + 1) + d] * u) * v; D[o + 3] = 1; if (c.kind === 'flag' && i === 0) D[o + 3] = 0; }
    this.pin = 1; if (c.kind === 'curtain') { this.pin = Math.max(2, Math.round(p.cols / 16)) * k; for (let i = 0; i < nx; i++) if (i % this.pin === 0 || i === nx - 1) D[i * 4 + 3] = 0; }
    const mk = d => { const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA32F, nx, ny, 0, gl.RGBA, gl.FLOAT, d || null); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, t, 0); return { t, f }; };
    this.X = mk(D); this.P = mk(D); this.Q = mk(D); this.V = mk(new Float32Array(nx * ny * 4)); this.ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE; gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.pp = program(gl, GP_V, GP_PRED); this.ps = program(gl, GP_V, GP_SOLVE); this.pv = program(gl, GP_V, GP_VEL); this.quad = gl.createVertexArray();
    const I = new Uint32Array((nx - 1) * (ny - 1) * 6); let q = 0; for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx - 1; i++) { const a = j * nx + i; I.set([a, a + 1, a + nx + 1, a, a + nx + 1, a + nx], q); q += 6; } this.count = q; this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null); this.grab = null;
  }
  pos() { return this.X.t; }
  run(p, out, set) { const gl = this.gl; gl.useProgram(p.p); gl.bindFramebuffer(gl.FRAMEBUFFER, out.f); [[p.u.uX, this.X], [p.u.uP, this.P], [p.u.uVl, this.V]].forEach(([u, t], i) => { if (u) { gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t.t); gl.uniform1i(u, i); } }); gl.uniform2i(p.u.uN, this.nx, this.ny); if (p.u.uD) gl.uniform2f(p.u.uD, this.W / (this.nx - 1), this.H / (this.ny - 1)); gl.uniform1f(p.u.h, this.h); set && set(p.u); gl.drawArrays(gl.TRIANGLES, 0, 3); }
  step(sim, dt) {
    const gl = this.gl, o = sim.o, f = FABRICS[o.fabric], w = sim.wind, N = o.substeps, it = Math.max(1, o.iters), [dx, dz] = w.dir(); this.h = dt / N; gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND); gl.viewport(0, 0, this.nx, this.ny); gl.bindVertexArray(this.quad);
    const md = w.modes.slice(0, 8), gs = w.model === 'gusts' ? 1 + w.gust * w.gustNow(w.t) : 1, tb = w.model === 'uniform' ? 0 : w.model === 'gusts' ? .25 * w.gust : w.gust, S = [], SV = []; for (const s of sim.shapes) if (s.t === 'cone' && S.length < 8) { S.push(...s.a, s.ra); SV.push((s.a[0] - s.pa[0]) / dt, (s.a[1] - s.pa[1]) / dt, (s.a[2] - s.pa[2]) / dt); } while (S.length < 8) S.push(0, 0, 0, 0); while (SV.length < 6) SV.push(0); const disc = sim.shapes.find(s => s.t === 'disc'), g = this.grab;
    for (let s = 0; s < N; s++) {
      const a = (s + 1) / N, SS = S.slice(); for (let i = 0; i < 2; i++) for (let k = 0; k < 3; k++) SS[i * 4 + k] -= SV[i * 3 + k] * dt * (1 - a);
      this.run(this.pp, this.P, u => { gl.uniform1f(u.uRho, f.rho * o.dens); gl.uniform1f(u.uT, w.t); gl.uniform1f(u.uU, w.speed * gs); gl.uniform1f(u.uG, tb); gl.uniform1f(u.uDrag, o.drag); gl.uniform1f(u.uGrav, w.g); gl.uniform2f(u.uDir, dx, dz); gl.uniform4fv(u.uK, md.flatMap(m => [...m.k, m.p + m.o * w.t])); gl.uniform3fv(u.uA, md.flatMap(m => m.a)); });
      for (let i = 0; i < it; i++) { this.run(this.ps, this.Q, u => { gl.uniform1f(u.uKs, Math.min(1, f.kg / f.ks * 1.5 + .1)); gl.uniform1f(u.uKb, Math.min(.8, .16 + Math.sqrt(f.B * o.bendK) * 22)); gl.uniform1i(u.uMode, this.kind === 'flag' ? 0 : this.kind === 'curtain' ? 2 : 1); gl.uniform1f(u.uPin, this.pin); gl.uniform4fv(u.uSph, SS); gl.uniform3fv(u.uSphV, SV.slice(0, 6)); gl.uniform4f(u.uDisc, ...(disc ? [...disc.c, disc.R] : [0, 0, 0, 0])); gl.uniform4f(u.uGrab, ...(g ? [g.i, g.j, .05, 0] : [0, 0, 0, 0])); if (g) gl.uniform3fv(u.uGrabP, g.p); }); [this.P, this.Q] = [this.Q, this.P]; }
      this.run(this.pv, this.Q, null); const v = this.V; this.V = this.Q; const x = this.X; this.X = this.P; this.P = x; this.Q = v;
    }
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  }
  read() { const gl = this.gl, D = new Float32Array(this.nx * this.ny * 4); gl.bindFramebuffer(gl.FRAMEBUFFER, this.X.f); gl.readPixels(0, 0, this.nx, this.ny, gl.RGBA, gl.FLOAT, D); gl.bindFramebuffer(gl.FRAMEBUFFER, null); return D; }
  free() { const g = this.gl; for (const b of [this.X, this.P, this.Q, this.V]) { g.deleteTexture(b.t); g.deleteFramebuffer(b.f); } g.deleteBuffer(this.ib); g.deleteVertexArray(this.vao); g.deleteVertexArray(this.quad); for (const p of [this.pp, this.ps, this.pv]) g.deleteProgram(p.p); }
}
