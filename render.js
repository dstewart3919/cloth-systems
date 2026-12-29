// WebGL2 renderer: fabric shading, shadows, sky, smooth render mesh, debug views, wind streaks
'use strict';
const M4 = {
  mul(a, b) { const o = new Float32Array(16); for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + j] * b[i * 4 + k]; o[i * 4 + j] = s; } return o; },
  persp(f, a, n, r) { const t = 1 / Math.tan(f / 2), o = new Float32Array(16); o[0] = t / a; o[5] = t; o[10] = (r + n) / (n - r); o[11] = -1; o[14] = 2 * r * n / (n - r); return o; },
  ortho(s, n, r) { const o = new Float32Array(16); o[0] = 1 / s; o[5] = 1 / s; o[10] = -2 / (r - n); o[14] = -(r + n) / (r - n); o[15] = 1; return o; },
  look(e, t, u) { const z = V.norm(V.sub(e, t)), x = V.norm(V.cross(u, z)), y = V.cross(z, x); return new Float32Array([x[0], y[0], z[0], 0, x[1], y[1], z[1], 0, x[2], y[2], z[2], 0, -V.dot(x, e), -V.dot(y, e), -V.dot(z, e), 1]); },
  inv(m) { const o = new Float32Array(16), a = m, b = []; const s0 = a[0] * a[5] - a[4] * a[1], s1 = a[0] * a[6] - a[4] * a[2], s2 = a[0] * a[7] - a[4] * a[3], s3 = a[1] * a[6] - a[5] * a[2], s4 = a[1] * a[7] - a[5] * a[3], s5 = a[2] * a[7] - a[6] * a[3], c5 = a[10] * a[15] - a[14] * a[11], c4 = a[9] * a[15] - a[13] * a[11], c3 = a[9] * a[14] - a[13] * a[10], c2 = a[8] * a[15] - a[12] * a[11], c1 = a[8] * a[14] - a[12] * a[10], c0 = a[8] * a[13] - a[12] * a[9], d = 1 / (s0 * c5 - s1 * c4 + s2 * c3 + s3 * c2 - s4 * c1 + s5 * c0);
    o[0] = (a[5] * c5 - a[6] * c4 + a[7] * c3) * d; o[1] = (-a[1] * c5 + a[2] * c4 - a[3] * c3) * d; o[2] = (a[13] * s5 - a[14] * s4 + a[15] * s3) * d; o[3] = (-a[9] * s5 + a[10] * s4 - a[11] * s3) * d; o[4] = (-a[4] * c5 + a[6] * c2 - a[7] * c1) * d; o[5] = (a[0] * c5 - a[2] * c2 + a[3] * c1) * d; o[6] = (-a[12] * s5 + a[14] * s2 - a[15] * s1) * d; o[7] = (a[8] * s5 - a[10] * s2 + a[11] * s1) * d; o[8] = (a[4] * c4 - a[5] * c2 + a[7] * c0) * d; o[9] = (-a[0] * c4 + a[1] * c2 - a[3] * c0) * d; o[10] = (a[12] * s4 - a[13] * s2 + a[15] * s0) * d; o[11] = (-a[8] * s4 + a[9] * s2 - a[11] * s0) * d; o[12] = (-a[4] * c3 + a[5] * c1 - a[6] * c0) * d; o[13] = (a[0] * c3 - a[1] * c1 + a[2] * c0) * d; o[14] = (-a[12] * s3 + a[13] * s1 - a[14] * s0) * d; o[15] = (a[8] * s3 - a[9] * s1 + a[10] * s0) * d; return o; }
};
const V = { sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], add: (a, b, s = 1) => [a[0] + b[0] * s, a[1] + b[1] * s, a[2] + b[2] * s], dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len: a => Math.hypot(a[0], a[1], a[2]), norm: a => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; } };

const GL_LIB = `#version 300 es
precision highp float; precision highp int; precision highp sampler2DShadow;
uniform vec3 uEye,uSun; uniform float uDusk; uniform mat4 uSh; uniform sampler2DShadow uSM;
vec3 sunCol(){return mix(vec3(3.5,3.15,2.6),vec3(3.1,2.05,1.35),uDusk);}
vec3 skyCol(vec3 d){float y=max(d.y,0.);vec3 z=mix(vec3(.055,.21,.60),vec3(.03,.06,.19),uDusk),h=mix(vec3(.50,.69,.90),vec3(.66,.38,.27),uDusk);vec3 c=mix(h,z,min(1.,pow(y,mix(.42,.30,uDusk))*1.05));float s=max(dot(d,uSun),0.);return c+sunCol()*(.05*pow(s,6.)+.10*pow(s,60.));}
vec3 amb(vec3 n){return mix(mix(vec3(.42,.38,.32),vec3(.20,.16,.15),uDusk),mix(vec3(.52,.66,.86),vec3(.26,.32,.52),uDusk),n.y*.5+.5);}
float shadow(vec3 p){vec4 q=uSh*vec4(p,1.);vec3 c=q.xyz*.5+.5;if(c.x<.01||c.y<.01||c.x>.99||c.y>.99||c.z>1.)return 1.;float s=0.,t=1./2048.;for(int i=0;i<9;i++){vec2 o=vec2(i%3-1,i/3-1)*t*1.4;s+=texture(uSM,vec3(c.xy+o,c.z-.0012));}return s/9.;}
vec3 tone(vec3 c){c*=.72;c=(c*(2.51*c+.03))/(c*(2.43*c+.59)+.14);return pow(clamp(c,0.,1.),vec3(1./2.2));}
float h21(vec2 p){p=fract(p*vec2(123.34,456.21));p+=dot(p,p+45.32);return fract(p.x*p.y);}
float vn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h21(i),h21(i+vec2(1,0)),f.x),mix(h21(i+vec2(0,1)),h21(i+1.),f.x),f.y);}
float fbm(vec2 p){float s=0.,a=.5;for(int i=0;i<5;i++){s+=a*vn(p);p=p*2.03+7.1;a*=.5;}return s;}
`;
const GRID_V = `
uniform highp sampler2D uPos; uniform ivec2 uN; uniform vec2 uSize;
vec3 gp(ivec2 c){return texelFetch(uPos,clamp(c,ivec2(0),uN-1),0).xyz;}
void grid(out vec3 p,out vec3 n,out vec2 uv,out vec2 mt,out vec4 db){ivec2 c=ivec2(gl_VertexID%uN.x,gl_VertexID/uN.x);p=gp(c);vec3 a=gp(c+ivec2(1,0))-gp(c-ivec2(1,0)),b=gp(c+ivec2(0,1))-gp(c-ivec2(0,1));n=normalize(cross(a,b)+1e-9);uv=vec2(c)/vec2(uN-1);mt=uv*uSize;float d=(c.x==0||c.x==uN.x-1)?1.:2.;float e=length(a)/(d*uSize.x/float(uN.x-1))-1.;db=vec4(clamp(e*8.,0.,1.),.25,clamp(-e*8.,0.,1.),clamp(-e*3.,0.,1.));}`;
const CLOTH_V = g => GL_LIB + (g ? GRID_V : `layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec4 aD;layout(location=3)in vec2 aU;layout(location=4)in vec2 aM;`) + `
uniform mat4 uVP; out vec3 vP,vN; out vec2 vU,vM; out vec4 vD;` + (g ? '' : `
// last touch before drawing: any part of the smoothed mesh that still dips into a pill is lifted just clear of it
uniform vec4 uPill[38];uniform float uPn,uLift;
vec3 lift(vec3 p){for(int i=0;i<19;i++){if(float(i)>=uPn)break;vec4 a=uPill[i*2],b=uPill[i*2+1];vec3 d=b.xyz-a.xyz,q=p-a.xyz;float t=clamp(dot(q,d)/max(dot(d,d),1e-8),0.,1.);q-=d*t;float l=length(q),r=mix(a.w,b.w,t)+uLift;if(l<r&&l>1e-5)p+=q*(r/l-1.);}return p;}`) + `
void main(){vec3 p,n;vec2 u,m;vec4 d;` + (g ? 'grid(p,n,u,m,d);' : 'p=lift(aP);n=aN;u=aU;m=aM;d=aD;') + `vP=p;vN=n;vU=u;vM=m;vD=d;gl_Position=uVP*vec4(p,1.);}`;
const CHAR = `uniform float uFx;float charAt(vec2 m,float b){return b+(vn(m*31.)*.6+vn(m*83.)*.4-.5)*.42*smoothstep(0.,.12,b);}`;
// how much of a see-through cloth is thread: holes close up, then blend to an average with distance, and it looks denser at a slant
const OPEN = `float openAt(vec2 m,float nv,float op,float pat){vec2 q=m*(pat>3.5?165.:pat>2.5?60.:420.);float f=smoothstep(.25,.7,max(length(dFdx(q)),length(dFdy(q))));vec2 g=abs(fract(pat>3.5?vec2(q.x+q.y,q.x-q.y)*.7:q)-.5)*2.;float t=max(smoothstep(op-.12,op+.12,g.x),smoothstep(op-.12,op+.12,g.y)),av=1.-op*op;return 1.-pow(1.-mix(t,av,f)*.98,1./nv);}
`;
const CLOTH_F = GL_LIB + CHAR + OPEN + `in vec3 vP,vN; in vec2 vU,vM; in vec4 vD; out vec4 o; uniform sampler2D uTex; uniform vec4 uMat0,uMat2; uniform vec3 uBack; uniform float uDbg,uWr,uBackOn;
// uMat: sheen, gloss, roughness, transmission.  uMat2: weave, anisotropy, wrinkles
void main(){
  vec4 uMat=uMat0;float ch=0.,wt=0.;if(uFx>.5){ch=charAt(vM,vD.b);if(ch>.84)discard;wt=vD.r;uMat.y=mix(uMat.y,.95,wt*.8);uMat.z=mix(uMat.z,.32,wt*.8);uMat.x*=1.-.8*wt;}
  vec3 V=normalize(uEye-vP),N=normalize(vN);bool bk=dot(N,V)<0.;if(bk)N=-N;
  vec3 a=texture(uTex,vU).rgb;if(bk&&uBackOn>.5)a=uBack;a=pow(a,vec3(2.2));a*=mix(1.,.40,wt);a=mix(a,vec3(.012,.010,.009),smoothstep(.12,.55,ch));
  vec3 dx=dFdx(vP),dy=dFdy(vP);vec2 ux=dFdx(vM),uy=dFdy(vM);vec3 T=dx*uy.y-dy*ux.y;T=normalize(T-N*dot(N,T)+1e-7);vec3 B=cross(N,T);
  float pat=uMat2.z,cov=1.;vec2 w=vM*(pat>2.5&&pat<3.5?60.:330.);float fw=max(length(dFdx(w)),length(dFdy(w))),k=uMat2.x*(1.-smoothstep(.12,.42,fw));
  vec2 s=sin(w*6.2832);float over=step(0.,s.x*s.y);N=normalize(N+k*.16*(mix(T*s.x,B*s.y,over)));a*=1.-k*.10*(1.-abs(s.x*s.y));
  if(pat>.5&&pat<1.5){vec2 q=vM*vec2(62.,56.);float f=1.-smoothstep(.2,.6,length(fwidth(q))),c=fract(q.x)-.5,y=fract(q.y+abs(c)*1.15),b=smoothstep(.0,.22,y)*smoothstep(1.,.78,y)*smoothstep(.5,.36,abs(c));a*=mix(1.,.55+.55*b,f);N=normalize(N+f*.45*(T*c*1.6+B*(y-.5)));}      // knitted loops
  if(pat>1.5&&pat<2.5){vec2 q=vM*120.;float f=1.-smoothstep(.25,.9,length(fwidth(q)));vec2 g=vec2(vn(q),vn(q+17.3))-.5;N=normalize(N+f*.9*(T*g.x+B*g.y)+.10*(T*(vn(vM*42.)-.5)+B*(vn(vM*42.+9.)-.5)));a*=mix(.94,.62+.72*vn(q*1.3+4.),f);}      // towel loops
  if(pat>4.5){vec2 q=vM*11.;vec2 g=abs(fract(vec2(vn(q),vn(q+31.))*2.6)-.5)-.25+.35*(vec2(vn(q*3.),vn(q*3.+9.))-.5);N=normalize(N+1.3*(T*g.x+B*g.y));}      // crinkled foil
  if(uMat2.w>0.&&uDbg<.5)cov=openAt(vM,max(abs(dot(normalize(vN),V)),.12),uMat2.w,pat);
  a*=mix(1.,.93+.14*vn(vM*vec2(190.,14.)),step(.3,uMat2.x)*(1.-smoothstep(.2,.8,fw)));
  float c=vD.a*uWr;if(c>.004){vec2 q=vM*vec2(19.,16.)+2.*vec2(vn(vM*9.),vn(vM*9.+4.));float f1=1.-smoothstep(.2,.8,length(fwidth(q)));N=normalize(N+c*f1*(.55*sin(q.x*6.28)*T*vn(vM*vec2(5.,16.))+.4*sin(q.y*6.28+1.)*B*vn(vM*vec2(17.,5.)+9.)));}
  vec3 L=uSun,H=normalize(L+V);float nl=dot(N,L),nv=max(dot(N,V),.03),nh=max(dot(N,H),0.),gl=dot(normalize(vN),L);
  float sh=shadow(vP+normalize(vN)*sign(gl)*.012);
  float wr=.18,df=max(0.,(nl+wr)/((1.+wr)*(1.+wr)));vec3 S=sunCol();
  vec3 col=a*S*df*sh*.34;
  float ia=1./clamp(uMat.z,.25,1.),D=(2.+ia)*pow(max(1.-nh*nh,1e-4),ia*.5)/6.2832,Vi=1./(4.*(max(nl,0.)+nv-max(nl,0.)*nv)+.05);
  col+=mix(vec3(1.),a,.55)*uMat.x*D*Vi*max(nl,0.)*sh*S*.5;                                   // Charlie sheen (Estevez & Kulla 2017)
  float r2=uMat.z*uMat.z,at=max(.03,r2*(1.+uMat2.y)),ab=max(.02,r2*(1.-uMat2.y*.85)),th=dot(T,H)/at,bh=dot(B,H)/ab,g=th*th+bh*bh+nh*nh,GG=1./(3.1416*at*ab*g*g);
  float F=.04+.96*pow(1.-max(dot(V,H),0.),5.);col+=mix(vec3(1.),a*2.,.35)*uMat.y*min(GG,30.)*F*max(nl,0.)*sh*S*.32/(nv+.4);     // anisotropic GGX
  if(pat>4.5)col*=.45;
  col+=pow(a,vec3(1.35))*uMat.w*max(-nl*.9+.1,0.)*sh*S*.62;                                   // light through the weave
  col+=a*amb(N)*.62;col+=a*uMat.w*amb(-N)*.18;float fr=pow(1.-nv,3.);vec3 R=reflect(-V,N);R.y=abs(R.y);
  col+=fr*uMat.x*.22*mix(vec3(1.),a,.5)*amb(N)+skyCol(R)*uMat.y*(.04+.5*fr)*.5;if(pat>4.5){vec3 G=R.y>.0?skyCol(R):amb(N);col+=mix(a,vec3(.9),.12)*G*.62;}
  if(uFx>.5&&vD.b>.01){float g=smoothstep(.60,.83,ch)*(.35+.65*vD.g*2.)+.5*smoothstep(.3,.6,vD.g)*smoothstep(.2,.5,ch)*vn(vM*60.);col+=vec3(3.2,.75,.08)*g;}
  if(uDbg>.5)col=pow(vD.rgb,vec3(2.2))*(.55+.6*max(nl,0.)*sh+.25*N.y)*1.25;
  o=vec4(tone(col),cov);}`;
const DEPTH_F = `#version 300 es
precision mediump float;void main(){}`;
const CLOTH_DF = GL_LIB + CHAR + `in vec2 vM;in vec4 vD;uniform float uOp;void main(){if(uFx>.5&&charAt(vM,vD.b)>.84)discard;if(uOp>0.&&fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))))>1.-uOp*uOp)discard;}`;
const OBJ_V = GL_LIB + `layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;uniform mat4 uVP,uM;out vec3 vP,vN,vL;void main(){vec4 p=uM*vec4(aP,1.);vP=p.xyz;vL=aP;vN=mat3(uM)*aN;gl_Position=uVP*p;}`;
const OBJ_F = GL_LIB + `in vec3 vP,vN,vL;out vec4 o;uniform vec3 uCol;uniform float uGl,uWood;void main(){vec3 N=normalize(vN),V=normalize(uEye-vP),L=uSun,H=normalize(L+V);vec3 a=uCol;if(uWood>.5){float g=vn(vec2(vL.x*90.+vL.z*80.,vL.y*6.)+.8*vn(vL.xy*9.));a*=.93+.11*g;}a=pow(a,vec3(2.2));float nl=max(dot(N,L),0.),sh=shadow(vP+N*.012),f=pow(1.-max(dot(N,V),0.),5.);vec3 c=a*(sunCol()*nl*sh*.34+amb(N)*.62);c+=sunCol()*sh*nl*uGl*pow(max(dot(N,H),0.),90.)*1.4;vec3 R=reflect(-V,N);c+=skyCol(vec3(R.x,abs(R.y),R.z))*uGl*(.05+.7*f);o=vec4(tone(c),1.);}`;
const SKY_V = `#version 300 es
out vec2 q;void main(){q=vec2(gl_VertexID==1?3.:-1.,gl_VertexID==2?3.:-1.);gl_Position=vec4(q,.99999,1.);}`;
const SKY_F = GL_LIB + `in vec2 q;out vec4 o;uniform mat4 uIV;uniform float uT,uSlide;
void main(){vec4 a=uIV*vec4(q,1.,1.);vec3 d=normalize(a.xyz/a.w-uEye);
  if(d.y>=0.){vec3 c=skyCol(d);vec2 p=d.xz/(d.y+.16);float f=fbm(p*1.15+vec2(uT*.006,0.)),k=smoothstep(.46,.70,f)*smoothstep(.02,.20,d.y);float l=fbm(p*1.15+uSun.xz*.22+vec2(uT*.006,0.));c=mix(c,mix(vec3(1.25,1.2,1.14),vec3(.62,.40,.40),uDusk)*(1.-.45*smoothstep(.0,.35,l-f+.18)),k*.72);o=vec4(tone(c),1.);gl_FragDepth=.99999;return;}
  float t=-uEye.y/d.y;vec3 p=uEye+d*t;vec2 g=p.xz;g.y-=uSlide;float r=length(p.xz);
  vec3 b=mix(vec3(.66,.60,.50),vec3(.40,.375,.36),uDusk);vec2 e=abs(fract(g/1.2+.5)-.5)*1.2,fw=fwidth(g)+.0008;float line=1.-min(smoothstep(.004,.004+fw.x*1.5,e.x),smoothstep(.004,.004+fw.y*1.5,e.y));b*=.93+.10*fbm(g*2.3)+.05*h21(floor(g/1.2+.5));b*=1.-.30*line*exp(-t*.10);
  b=pow(b,vec3(1.8));float sh=mix(1.,shadow(p),1.-smoothstep(3.5,5.,r));vec3 c=b*(sunCol()*uSun.y*sh*.34+amb(vec3(0,1,0))*.62);c=mix(c,skyCol(normalize(vec3(d.x,.0,d.z))),1.-exp(-t*t*.0016));o=vec4(tone(c),1.);gl_FragDepth=.99998;}`;
const LINE_V = GL_LIB + `layout(location=0)in vec3 aP;layout(location=1)in vec4 aC;uniform mat4 uVP;uniform float uBias;out vec4 c;void main(){c=aC;gl_Position=uVP*vec4(aP,1.);gl_Position.z-=uBias*gl_Position.w;}`;
const LINE_F = `#version 300 es
precision mediump float;in vec4 c;out vec4 o;uniform vec4 uC;void main(){o=c*uC;}`;
const SLICE_F = `#version 300 es
precision highp float;in vec4 c;out vec4 o;uniform sampler2D uTex;void main(){o=texture(uTex,c.xy);o.a*=min(1.,8.*min(min(c.x,1.-c.x),min(c.y,1.-c.y)));}`;

const ROPE_V = GL_LIB + `layout(location=0)in vec3 aP;layout(location=1)in vec3 aN;layout(location=2)in vec4 aU;layout(location=3)in vec3 aC;uniform mat4 uVP;out vec3 vP,vN,vC;out vec3 vU;void main(){vP=aP;vN=aN;vU=aU.xyz;vC=aC;gl_Position=uVP*vec4(aP,1.);}`;
const ROPE_F = GL_LIB + `in vec3 vP,vN,vC,vU;out vec4 o;void main(){vec3 N=normalize(vN),V=normalize(uEye-vP);float r=max(vU.z,.003),q=vU.x/(r*7.5)+vU.y,g=fract(q*3.),f=1.-smoothstep(.25,.9,fwidth(q*3.)),b=sin(g*3.1416);vec3 T=normalize(cross(N,vec3(.3,.9,.2)));N=normalize(N+T*(g-.5)*-.7*f);vec3 a=pow(vC*mix(.86,.52+.5*pow(b,.6),f)*(.93+.14*vn(vec2(vU.x*900.,vU.y*20.))),vec3(2.2));float nl=max(dot(N,uSun),0.),sh=shadow(vP+N*.01);vec3 c=a*(sunCol()*nl*sh*.34+amb(N)*.62);c+=a*pow(1.-max(dot(N,V),0.),3.)*amb(N)*.35;o=vec4(tone(c),1.);}`;
const FLAME_F = GL_LIB + `in vec4 c;out vec4 o;void main(){vec2 q=c.xy*2.-1.;float g=c.z,s=c.w;float n=vn(q*1.7+vec2(fract(s)*37.,-g*5.+fract(s)*11.));if(s>=10.){float d=length(q)+(n-.5)*.9;float a=smoothstep(1.,.1,d)*(1.-g)*min(1.,g*6.)*.22;o=vec4(vec3(.10,.10,.11)*a,a);return;}float w=1.15+.75*max(q.y,-.4),d=length(vec2(q.x*w,q.y))+(n-.5)*1.05;float f=smoothstep(.95,.12,d)*(1.-g*g)*min(1.,g*8.+.3);vec3 k=mix(vec3(1.,.16,.01),vec3(1.,.82,.34),smoothstep(.25,.95,f*(1.1-g*.7)));o=vec4(k*f*1.15,f*.62);}`;
const WATER_V = GL_LIB + `uniform mat4 uVP;uniform float uY;out vec3 vP;void main(){vec2 q=vec2(gl_VertexID%2,gl_VertexID/2)*2.-1.;vP=vec3(q.x*40.,uY,q.y*40.);gl_Position=uVP*vec4(vP,1.);}`;
const WATER_F = GL_LIB + `in vec3 vP;out vec4 o;uniform float uT;void main(){vec2 p=vP.xz*2.2;float e=.05,t=uT*.35;vec2 q=p+vec2(t,t*.6);float a=vn(q)+.5*vn(q*2.3-t*1.7),bx=vn(q+vec2(e,0))+.5*vn((q+vec2(e,0))*2.3-t*1.7),bz=vn(q+vec2(0,e))+.5*vn((q+vec2(0,e))*2.3-t*1.7);vec3 n=normalize(vec3((a-bx)/e*.10,1.,(a-bz)/e*.10)),V=normalize(uEye-vP);if(V.y<0.)n=-n;float f=.03+.97*pow(1.-max(dot(n,V),0.),5.);vec3 R=reflect(-V,n);R.y=abs(R.y);
  vec3 deep=mix(vec3(.02,.20,.26),vec3(.02,.07,.12),uDusk);vec3 c=mix(deep*1.3,skyCol(R),f);c+=sunCol()*pow(max(dot(normalize(uSun+V),n),0.),400.)*.8;float d=length(vP-uEye);c=mix(c,skyCol(normalize(vec3(-V.x,0.,-V.z))),1.-exp(-d*d*.0016));o=vec4(tone(c),mix(.42,.96,max(f,1.-exp(-d*.05))));}`;

function program(gl, v, f) {
  const p = gl.createProgram(); for (const [t, s] of [[gl.VERTEX_SHADER, v], [gl.FRAGMENT_SHADER, f]]) { const h = gl.createShader(t); gl.shaderSource(h, s); gl.compileShader(h); if (!gl.getShaderParameter(h, gl.COMPILE_STATUS) && !gl.isContextLost()) throw new Error(gl.getShaderInfoLog(h)); gl.attachShader(p, h); }
  gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS) && !gl.isContextLost()) throw new Error(gl.getProgramInfoLog(p));
  const u = {}; const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS); for (let i = 0; i < n; i++) { const a = gl.getActiveUniform(p, i).name; u[a.replace('[0]', '')] = gl.getUniformLocation(p, a); } return { p, u };
}

// Smooth render mesh: repeated midpoint subdivision with Phong tessellation (Boubekeur & Alexa 2008)
class RenderMesh {
  constructor(gl, c, lv) {
    this.gl = gl; this.c = c; this.topo = c.rt; this.lv = lv; let n = c.n, quads = c.cells.map(q => [q[0], q[1], q[2], q[3], q[5]]); this.L = [];
    for (let l = 0; l < lv; l++) {
      const em = new Map(), E = [], Q = [], nq = [], base = n, key = (a, b) => a < b ? a * 1e6 + b : b * 1e6 + a, mid = (a, b) => { const k = key(a, b); let v = em.get(k); if (v === undefined) { v = base + E.length / 2; em.set(k, v); E.push(a, b); } return v; };
      const ms = quads.map(q => [mid(q[0], q[1]), mid(q[1], q[2]), mid(q[2], q[3]), mid(q[3], q[0])]); const cb = base + E.length / 2;
      quads.forEach((q, i) => { const m = ms[i], o = cb + i; Q.push(q[0], q[1], q[2], q[3]); nq.push([q[0], m[0], o, m[3], q[4]], [m[0], q[1], m[1], o, q[4]], [o, m[1], q[2], m[2], q[4]], [m[3], o, m[2], q[3], q[4]]); });
      this.L.push({ base, E: Int32Array.from(E), Q: Int32Array.from(Q), cb }); n = cb + quads.length; quads = nq;
    }
    this.n = n; this.A = new Float32Array(n * 10); const S = new Float32Array(n * 4); for (let i = 0; i < c.n; i++) { S[i * 4] = c.uv[i * 2]; S[i * 4 + 1] = c.uv[i * 2 + 1]; S[i * 4 + 2] = c.g[i * 2] * c.h0; S[i * 4 + 3] = c.g[i * 2 + 1] * c.h0; }
    for (const L of this.L) { for (let i = 0; i < L.E.length / 2; i++) for (let k = 0; k < 4; k++) S[(L.base + i) * 4 + k] = (S[L.E[i * 2] * 4 + k] + S[L.E[i * 2 + 1] * 4 + k]) / 2; for (let i = 0; i < L.Q.length / 4; i++) for (let k = 0; k < 4; k++) S[(L.cb + i) * 4 + k] = (S[L.Q[i * 4] * 4 + k] + S[L.Q[i * 4 + 1] * 4 + k] + S[L.Q[i * 4 + 2] * 4 + k] + S[L.Q[i * 4 + 3] * 4 + k]) / 4; }
    quads.sort((a, b) => a[4] - b[4]); const I = new Uint32Array(quads.length * 6); this.ranges = []; quads.forEach((q, i) => { I.set([q[0], q[1], q[2], q[0], q[2], q[3]], i * 6); const r = this.ranges[this.ranges.length - 1]; if (!r || r.part !== q[4]) this.ranges.push({ part: q[4], a: i * 6, n: 6 }); else r.n += 6; });
    this.vao = gl.createVertexArray(); gl.bindVertexArray(this.vao); this.vb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferData(gl.ARRAY_BUFFER, this.A.byteLength, gl.DYNAMIC_DRAW); [[0, 3, 0], [1, 3, 12], [2, 4, 24]].forEach(([l, s, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 40, o); });
    this.sb = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, this.sb); gl.bufferData(gl.ARRAY_BUFFER, S, gl.STATIC_DRAW); [[3, 2, 0], [4, 2, 8]].forEach(([l, s, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 16, o); });
    this.ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); gl.bindVertexArray(null); this.N = new Float64Array(c.cap * 3);
  }
  update(view) {
    const { gl, c, A, N } = this, { x, tri, nt, n } = c; N.fill(0);
    for (let t = 0; t < nt; t++) { const a = tri[t * 3] * 3, b = tri[t * 3 + 1] * 3, d = tri[t * 3 + 2] * 3, ax = x[b] - x[a], ay = x[b + 1] - x[a + 1], az = x[b + 2] - x[a + 2], bx = x[d] - x[a], by = x[d + 1] - x[a + 1], bz = x[d + 2] - x[a + 2], nx = ay * bz - az * by, ny = az * bx - ax * bz, nz = ax * by - ay * bx; N[a] += nx; N[a + 1] += ny; N[a + 2] += nz; N[b] += nx; N[b + 1] += ny; N[b + 2] += nz; N[d] += nx; N[d + 1] += ny; N[d + 2] += nz; }
    for (let i = 0; i < n; i++) { const a = i * 3, o = i * 10, l = Math.hypot(N[a], N[a + 1], N[a + 2]) || 1; A[o] = x[a]; A[o + 1] = x[a + 1]; A[o + 2] = x[a + 2]; A[o + 3] = N[a] / l; A[o + 4] = N[a + 1] / l; A[o + 5] = N[a + 2] / l; }
    // sewn vertices share one position and one normal, so seams do not open or crack in the light
    const flipSeam = !!c.sewn; for (let s = c.s0[3]; s < c.s0[4]; s++) if (c.sl[s] < 1e-3) { const a = c.sa[s] * 10, b = c.sb[s] * 10; for (let k = 0; k < 3; k++) A[a + k] = A[b + k] = (A[a + k] + A[b + k]) / 2; if (!flipSeam) { let l = 0; for (let k = 3; k < 6; k++) { A[a + k] = A[b + k] = A[a + k] + A[b + k]; l += A[a + k] ** 2; } l = Math.sqrt(l) || 1; for (let k = 3; k < 6; k++) A[a + k] = A[b + k] = A[a + k] / l; } }
    this.debug(view);
    const PH = .7;
    for (const L of this.L) {
      const E = L.E, Q = L.Q; let o = L.base * 10;
      for (let i = 0; i < E.length; i += 2, o += 10) {                       // edge midpoints
        const a = E[i] * 10, b = E[i + 1] * 10, ax = A[a], ay = A[a + 1], az = A[a + 2], an = A[a + 3], am = A[a + 4], ao = A[a + 5], bx = A[b], by = A[b + 1], bz = A[b + 2], bn = A[b + 3], bm = A[b + 4], bo = A[b + 5];
        const x = Math.fround((ax + bx) / 2), y = Math.fround((ay + by) / 2), z = Math.fround((az + bz) / 2), d = (x - ax) * an + (y - ay) * am + (z - az) * ao, e = (x - bx) * bn + (y - by) * bm + (z - bz) * bo;
        A[o] = x - PH * (d * an + e * bn) / 2; A[o + 1] = y - PH * (d * am + e * bm) / 2; A[o + 2] = z - PH * (d * ao + e * bo) / 2;
        const n = Math.fround((an + bn) / 2), m = Math.fround((am + bm) / 2), k = Math.fround((ao + bo) / 2), l = Math.sqrt(n * n + m * m + k * k) || 1; A[o + 3] = n / l; A[o + 4] = m / l; A[o + 5] = k / l;
        A[o + 6] = (A[a + 6] + A[b + 6]) / 2; A[o + 7] = (A[a + 7] + A[b + 7]) / 2; A[o + 8] = (A[a + 8] + A[b + 8]) / 2; A[o + 9] = (A[a + 9] + A[b + 9]) / 2;
      }
      for (let i = 0; i < Q.length; i += 4, o += 10) {                       // cell centres
        const a = Q[i] * 10, b = Q[i + 1] * 10, c = Q[i + 2] * 10, g = Q[i + 3] * 10, an = A[a + 3], am = A[a + 4], ao = A[a + 5], bn = A[b + 3], bm = A[b + 4], bo = A[b + 5], cn = A[c + 3], cm = A[c + 4], co = A[c + 5], gn = A[g + 3], gm = A[g + 4], go = A[g + 5];
        const x = Math.fround((A[a] + A[b] + A[c] + A[g]) / 4), y = Math.fround((A[a + 1] + A[b + 1] + A[c + 1] + A[g + 1]) / 4), z = Math.fround((A[a + 2] + A[b + 2] + A[c + 2] + A[g + 2]) / 4);
        const d = (x - A[a]) * an + (y - A[a + 1]) * am + (z - A[a + 2]) * ao, e = (x - A[b]) * bn + (y - A[b + 1]) * bm + (z - A[b + 2]) * bo, f = (x - A[c]) * cn + (y - A[c + 1]) * cm + (z - A[c + 2]) * co, h = (x - A[g]) * gn + (y - A[g + 1]) * gm + (z - A[g + 2]) * go;
        A[o] = x - PH * (d * an + e * bn + f * cn + h * gn) / 4; A[o + 1] = y - PH * (d * am + e * bm + f * cm + h * gm) / 4; A[o + 2] = z - PH * (d * ao + e * bo + f * co + h * go) / 4;
        const n = Math.fround((an + bn + cn + gn) / 4), m = Math.fround((am + bm + cm + gm) / 4), k = Math.fround((ao + bo + co + go) / 4), l = Math.sqrt(n * n + m * m + k * k) || 1; A[o + 3] = n / l; A[o + 4] = m / l; A[o + 5] = k / l;
        A[o + 6] = (A[a + 6] + A[b + 6] + A[c + 6] + A[g + 6]) / 4; A[o + 7] = (A[a + 7] + A[b + 7] + A[c + 7] + A[g + 7]) / 4; A[o + 8] = (A[a + 8] + A[b + 8] + A[c + 8] + A[g + 8]) / 4; A[o + 9] = (A[a + 9] + A[b + 9] + A[c + 9] + A[g + 9]) / 4;
      }
    }
    gl.bindBuffer(gl.ARRAY_BUFFER, this.vb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, A);
  }
  debug(view) {
    const { c, A } = this, n = c.n, s = this.st && this.st.length >= n ? this.st : (this.st = new Float32Array(c.cap)), q = this.cp && this.cp.length >= n ? this.cp : (this.cp = new Float32Array(c.cap)); s.fill(0); q.fill(0);
    const { sa, sb, sl, x } = c; for (let i = 0; i < c.s0[1]; i++) { const a = sa[i], b = sb[i], e = Math.hypot(x[b * 3] - x[a * 3], x[b * 3 + 1] - x[a * 3 + 1], x[b * 3 + 2] - x[a * 3 + 2]) / sl[i] - 1; if (Math.abs(e) > Math.abs(s[a])) s[a] = e; if (Math.abs(e) > Math.abs(s[b])) s[b] = e; if (e < 0) { q[a] -= e; q[b] -= e; } }
    const PAL = [[.86, .15, .12], [.98, .78, .1], [.1, .3, .75], [.95, .95, .92], [.12, .13, .16], [.2, .6, .5], [.9, .45, .15], [.55, .35, .7], [.5, .75, .9], [.75, .6, .4], [.95, .6, .7], [.4, .5, .2]];
    for (let i = 0; i < n; i++) {
      const o = i * 10; A[o + 9] = Math.max(0, Math.min(1, (q[i] - .05) * 7)); let r = 0, g = 0, b = 0;
      if (view === 'shaded' || view === 'wire' || view === 'springs') { if (c.wet) r = c.wet[i]; if (c.heat) { g = c.heat[i]; b = c.char[i]; } }
      if (view === 'strain') { const e = Math.max(-1, Math.min(1, s[i] / .12)); if (e > 0) { r = .95; g = .93 - .8 * e; b = .9 - .82 * e; } else { r = .95 + .85 * e; g = .93 + .6 * e; b = .9 + .1 * e; } }
      else if (view === 'velocity') { const v = Math.min(1, Math.hypot(c.v[i * 3], c.v[i * 3 + 1], c.v[i * 3 + 2]) / 7); r = .08 + 1.4 * v * v; g = .12 + .85 * v; b = .35 + .3 * v - .4 * v * v; }
      else if (view === 'force') { const m = c.m[i] || 1, f = Math.min(1, Math.hypot(c.f[i * 3], c.f[i * 3 + 1] + 9.81 * m, c.f[i * 3 + 2]) / m / 260); const e = Math.sqrt(f); r = .1 + e; g = .1 + .75 * e * e; b = .28 - .15 * e; }
      else if (view === 'normals') { r = A[o + 3] * .5 + .5; g = A[o + 4] * .5 + .5; b = A[o + 5] * .5 + .5; }
      else if (view === 'paint') { const m = c.maps[c.showMap], v = m ? m[i] : 0; r = .82 + .08 * v; g = .82 - .66 * v; b = .80 - .68 * v; }
      else if (view === 'colors') { [r, g, b] = PAL[c.color[i] % 12]; }
      A[o + 6] = r; A[o + 7] = g; A[o + 8] = b;
    }
  }
  free() { const g = this.gl; g.deleteBuffer(this.vb); g.deleteBuffer(this.sb); g.deleteBuffer(this.ib); g.deleteVertexArray(this.vao); }
}

class Renderer {
  constructor(canvas) {
    const gl = this.gl = canvas.getContext('webgl2', { antialias: true, alpha: false, powerPreference: 'high-performance' }); if (!gl) throw new Error('nogl'); this.canvas = canvas;
    this.float = !!gl.getExtension('EXT_color_buffer_float');
    this.cloth = program(gl, CLOTH_V(false), CLOTH_F); this.clothD = program(gl, CLOTH_V(false), CLOTH_DF); this.grid = program(gl, CLOTH_V(true), CLOTH_F); this.gridD = program(gl, CLOTH_V(true), DEPTH_F); this.obj = program(gl, OBJ_V, OBJ_F); this.objD = program(gl, OBJ_V, DEPTH_F); this.sky = program(gl, SKY_V, SKY_F); this.line = program(gl, LINE_V, LINE_F); this.slice = program(gl, LINE_V, SLICE_F); this.water = program(gl, WATER_V, WATER_F); this.flame = program(gl, LINE_V, FLAME_F);
    this.sm = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.sm); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, 2048, 2048, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); for (const [k, v] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
    this.fb = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, this.sm, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    this.meshes = new Map(); this.geo = new Map(); this.tex = {}; this.empty = gl.createVertexArray(); this.cam = { t: [0, 1.5, 0], yaw: .4, pitch: .1, d: 5, fov: .7 };
    this.lb = gl.createBuffer(); this.lv = gl.createVertexArray(); gl.bindVertexArray(this.lv); gl.bindBuffer(gl.ARRAY_BUFFER, this.lb); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 28, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.FLOAT, false, 28, 12); gl.bindVertexArray(null);
    this.st = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.st); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    this.streaks = Array.from({ length: 150 }, () => ({ p: null, life: 0 })); this.dusk = 0; this.time = 0; this.slide = 0;
  }
  setCrowd(list) { if (!this.crowd) this.crowd = new Crowd(this, list()); }
  pills(u, sim, view) { // body pills for the cloth's vertex shader; arms are left out where the garment ignores them
    const gl = this.gl, M = sim.body; if (!M || view.lift === false) { gl.uniform1f(u.uPn, 0); return 0; } const no = sim.cloths[0].noArm > 0, S = M.shapes.filter(s => !(no && s.arm)), F = this.pillF = this.pillF || new Float32Array(152); S.forEach((s, i) => F.set([...s.a, s.ra, ...s.b, s.rb], i * 8)); gl.uniform4fv(u.uPill, F); gl.uniform1f(u.uPn, S.length); return S.length;
  }
  // Thick ropes: a tube swept along each chain with a frame that never flips, laid with twisted strands in the shader
  tubes(sim, sh) {
    const gl = this.gl; if (sh) { this.tN = 0; const S = 7, F = [], I = []; for (const c of sim.cloths) if (c.ropes) for (const R of c.ropes) {
      const v = R.v, n = v.length, x = c.x; let u = null, d = 0; const b0 = F.length / 13, r = R.r; for (let k = 0; k < n; k++) { const p = v[k] * 3, a = v[Math.max(0, k - 1)] * 3, b = v[Math.min(n - 1, k + 1)] * 3; let tx = x[b] - x[a], ty = x[b + 1] - x[a + 1], tz = x[b + 2] - x[a + 2]; const l = Math.sqrt(tx * tx + ty * ty + tz * tz) || 1; tx /= l; ty /= l; tz /= l; if (!u) u = Math.abs(ty) > .9 ? [1, 0, 0] : [0, 1, 0]; const q = u[0] * tx + u[1] * ty + u[2] * tz; u = V.norm([u[0] - q * tx, u[1] - q * ty, u[2] - q * tz]); const w = [ty * u[2] - tz * u[1], tz * u[0] - tx * u[2], tx * u[1] - ty * u[0]]; if (k) d += Math.hypot(x[p] - x[a], x[p + 1] - x[a + 1], x[p + 2] - x[a + 2]); const ch = c.char ? 1 - .92 * c.char[v[k]] : 1, wt = c.wet ? 1 - .5 * c.wet[v[k]] : 1, m = ch * wt;
        for (let s = 0; s <= S; s++) { const g = s / S * 6.283185, co = Math.cos(g), si = Math.sin(g), nx = u[0] * co + w[0] * si, ny = u[1] * co + w[1] * si, nz = u[2] * co + w[2] * si; F.push(x[p] + nx * r, x[p + 1] + ny * r, x[p + 2] + nz * r, nx, ny, nz, d, s / S, r, tx, R.col[0] * m, R.col[1] * m, R.col[2] * m); if (k && s) { const e = b0 + k * (S + 1) + s, f = e - S - 1; I.push(e, e - 1, f, e - 1, f - 1, f); } } } }
      if (!F.length) return; if (!this.tV) { this.rope = program(gl, ROPE_V, ROPE_F); this.ropeD = program(gl, ROPE_V, DEPTH_F); this.tV = gl.createVertexArray(); this.tB = gl.createBuffer(); this.tI = gl.createBuffer(); gl.bindVertexArray(this.tV); gl.bindBuffer(gl.ARRAY_BUFFER, this.tB); [[0, 3, 0], [1, 3, 12], [2, 4, 24], [3, 3, 40]].forEach(([l, s, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, s, gl.FLOAT, false, 52, o); }); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this.tI); }
      gl.bindVertexArray(this.tV); gl.bindBuffer(gl.ARRAY_BUFFER, this.tB); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(F), gl.DYNAMIC_DRAW); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(I), gl.DYNAMIC_DRAW); this.tN = I.length; }
    if (!this.tN) return; const p = sh ? this.ropeD : this.rope; gl.useProgram(p.p); this.common(p.u, sh ? this.SH : this.VP); gl.bindVertexArray(this.tV); gl.drawElements(gl.TRIANGLES, this.tN, gl.UNSIGNED_INT, 0); gl.bindVertexArray(null);
  }
  boxGeo() { if (this.geo.has('box')) return this.geo.get('box'); const gl = this.gl, F = [], I = []; for (let a = 0; a < 3; a++) for (const s of [-1, 1]) { const b = F.length / 6; for (const [p, q] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { const v = [0, 0, 0], n = [0, 0, 0]; v[a] = s * .5; v[(a + 1) % 3] = p * .5; v[(a + 2) % 3] = q * .5; n[a] = s; F.push(...v, ...n); } I.push(b, b + 1, b + 2, b, b + 2, b + 3); } const o = { vao: gl.createVertexArray(), n: I.length }; gl.bindVertexArray(o.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(F), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW); gl.bindVertexArray(null); this.geo.set('box', o); return o; }
  // Ropes are drawn as thin ribbons that face the camera
  ropes(sim) { const o = [], E = this.E; for (const c of sim.cloths) if (c.links && !c.ropes) for (const [a, b] of c.links) { const p = [c.x[a * 3], c.x[a * 3 + 1], c.x[a * 3 + 2]], q = [c.x[b * 3], c.x[b * 3 + 1], c.x[b * 3 + 2]], s = V.norm(V.cross(V.sub(q, p), V.sub(E, p))), r = .0035, k = this.dusk ? 1 : .9; for (const [z, m] of [[p, r], [p, -r], [q, r], [q, r], [p, -r], [q, -r]]) o.push(...V.add(z, s, m), k, k * .95, k * .84, 1); } if (o.length) this.lines(new Float32Array(o), this.gl.TRIANGLES, [1, 1, 1, 1]); }
  drops(sim) { const fx = sim.fx, E = this.E, o = [], add = (p, v, k, r, al) => { const a = V.add(p, v, -k), s = V.norm(V.cross(v, V.sub(E, p))); for (const [z, m, y] of [[a, r, 0], [a, -r, 0], [p, r, al], [p, r, al], [a, -r, 0], [p, -r, al]]) o.push(...V.add(z, s, m), .86, .93, 1, y); }; for (const q of fx.r) add(q.p, fx.rv, .035, .0016, .5); for (const q of fx.d) add(q.p, [q.v[0], Math.min(-.6, q.v[1]), q.v[2]], .02, .0028, .8); if (o.length) this.lines(new Float32Array(o), this.gl.TRIANGLES, [1, 1, 1, 1]); }
  flames(sim) {
    const gl = this.gl, L = sim.fx.f; if (!L.length) return; const f = V.norm(V.sub(this.cam.t, this.E)), rt = V.norm(V.cross(f, [0, 1, 0])), up = V.cross(rt, f), o = []; for (const q of [...L].sort((a, b) => V.dot(V.sub(b.p, a.p), f))) { const g = q.a / q.L, big = q.q >= 10, s = q.s * (big ? 1 + 2.6 * g : 1.1 - .45 * g), h = big ? s : s * 1.75, c = V.add(q.p, [0, big ? 0 : h * .55, 0]); for (const [x, y] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) o.push(...V.add(V.add(c, rt, x * s), up, y * h), x * .5 + .5, y * .5 + .5, g, q.q); }
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); this.lines(new Float32Array(o), gl.TRIANGLES, [1, 1, 1, 1], 0, this.flame); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
  }
  setTexture(k, cv) { const gl = this.gl, t = this.tex[k] || (this.tex[k] = gl.createTexture()); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, cv); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); const e = gl.getExtension('EXT_texture_filter_anisotropic'); if (e) gl.texParameterf(gl.TEXTURE_2D, e.TEXTURE_MAX_ANISOTROPY_EXT, 8); }
  // surface of revolution around y from a list of [radius, height, normalR, normalY]
  lathe(key, prof) {
    if (this.geo.has(key)) return this.geo.get(key); const gl = this.gl, P = prof(), S = 28, V2 = [], I = []; P.forEach(([r, y, nr, ny], j) => { for (let i = 0; i <= S; i++) { const a = i / S * 6.2832; V2.push(r * Math.cos(a), y, r * Math.sin(a), nr * Math.cos(a), ny, nr * Math.sin(a)); if (j && i) { const k = j * (S + 1) + i, q = k - S - 1; I.push(k, k - 1, q, k - 1, q - 1, q); } } });
    const o = { vao: gl.createVertexArray(), n: I.length }; gl.bindVertexArray(o.vao); const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(V2), gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); const e = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, e); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(I), gl.STATIC_DRAW); gl.bindVertexArray(null); this.geo.set(key, o); return o;
  }
  coneGeo(ra, rb, L) { L = Math.round(L * 500) / 500; return this.lathe(`c${ra},${rb},${L}`, () => { const s = L > 1e-4 ? Math.max(-1, Math.min(1, (ra - rb) / L)) : 0, t = Math.asin(s), P = []; for (let i = 0; i <= 10; i++) { const a = -Math.PI / 2 + (t + Math.PI / 2) * i / 10; P.push([ra * Math.cos(a), ra * Math.sin(a), Math.cos(a), Math.sin(a)]); } for (let i = 0; i <= 10; i++) { const a = t + (Math.PI / 2 - t) * i / 10; P.push([rb * Math.cos(a), L + rb * Math.sin(a), Math.cos(a), Math.sin(a)]); } return P; }); }
  meshGeo(s) {
    if (this.geo.has(s)) return this.geo.get(s); const gl = this.gl, V2 = new Float32Array(s.X.length * 2); for (let i = 0; i < s.X.length; i += 3) for (let k = 0; k < 3; k++) { V2[i * 2 + k] = s.X[i + k]; V2[i * 2 + 3 + k] = s.N[i + k]; }
    const o = { vao: gl.createVertexArray(), n: s.T.length }; gl.bindVertexArray(o.vao); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, V2, gl.STATIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 24, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 24, 12); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(s.T), gl.STATIC_DRAW); gl.bindVertexArray(null); this.geo.set(s, o); return o;
  }
  discGeo(R, h, rr) { return this.lathe(`d${R},${h},${rr}`, () => { const P = [[0, -h, 0, -1]]; for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + Math.PI / 2 * i / 6; P.push([R - rr + rr * Math.cos(a), -h + rr + rr * Math.sin(a), Math.cos(a), Math.sin(a)]); } for (let i = 0; i <= 6; i++) { const a = Math.PI / 2 * i / 6; P.push([R - rr + rr * Math.cos(a), h - rr + rr * Math.sin(a), Math.cos(a), Math.sin(a)]); } P.push([0, h, 0, 1]); return P; }); }
  frameTo(a, b) { let y = V.sub(b, a), l = V.len(y); y = l < 1e-6 ? [0, 1, 0] : [y[0] / l, y[1] / l, y[2] / l]; const h = Math.abs(y[1]) > .95 ? [1, 0, 0] : [0, 1, 0], x = V.norm(V.cross(h, y)), z = V.cross(x, y); return [new Float32Array([...x, 0, ...y, 0, ...z, 0, ...a, 1]), l]; }
  eye() { const c = this.cam, p = Math.cos(c.pitch); return [c.t[0] + c.d * p * Math.sin(c.yaw), c.t[1] + c.d * Math.sin(c.pitch), c.t[2] + c.d * p * Math.cos(c.yaw)]; }
  matrices() { const c = this.cam, w = this.canvas.width, h = this.canvas.height, e = this.eye(); if (e[1] < .08) e[1] = .08; this.E = e; this.VP = M4.mul(M4.persp(c.fov, w / h, .05, this.farZ || 80), M4.look(e, c.t, [0, 1, 0])); this.IV = M4.inv(this.VP); }
  ray(px, py) { const f = z => { const x = px * 2 - 1, y = 1 - py * 2, m = this.IV, w = m[3] * x + m[7] * y + m[11] * z + m[15]; return [0, 1, 2].map(k => (m[k] * x + m[4 + k] * y + m[8 + k] * z + m[12 + k]) / w); }; const a = f(-1), b = f(1); return [a, V.norm(V.sub(b, a))]; }
  screen(p) { const m = this.VP, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; return [((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w + 1) / 2, (1 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w) / 2, w]; }

  objects(sim, pr, shadow) {
    const gl = this.gl, C = { wood: [[.80, .60, .40], .28, 1], clay: [[.86, .83, .78], .12, 0], ball: [[.97, .74, .08], .5, 0], pole: [[.93, .93, .91], .55, 0] };
    const draw = (g, m, k) => { gl.uniformMatrix4fv(pr.u.uM, false, m); if (!shadow) { gl.uniform3fv(pr.u.uCol, C[k][0]); gl.uniform1f(pr.u.uGl, C[k][1]); gl.uniform1f(pr.u.uWood, C[k][2]); } gl.bindVertexArray(g.vao); gl.drawElements(gl.TRIANGLES, g.n, gl.UNSIGNED_SHORT, 0); };
    for (const s of sim.shapes) { if (s.t === 'cone') { const [m, l] = this.frameTo(s.a, s.b); draw(this.coneGeo(s.ra, s.rb, l), m, s.look); } else if (s.t === 'mesh') { const c = Math.cos(s.yaw), n = Math.sin(s.yaw); draw(this.meshGeo(s), new Float32Array([c, 0, -n, 0, 0, 1, 0, 0, n, 0, c, 0, ...s.c, 1]), s.look); } else { const v = s.vis || s.hh, m = this.frameTo([s.c[0], s.c[1] + s.hh - v, s.c[2]], [s.c[0], s.c[1] + 9, s.c[2]])[0]; draw(this.discGeo(s.R, v, s.rr), m, s.look); } }
    const c0 = sim.cloths[0]; if (c0 && c0.pegs) for (const v of c0.pegs) { const q = [c0.x[v * 3], c0.x[v * 3 + 1] - .035, c0.x[v * 3 + 2]]; draw(this.coneGeo(.010, .007, .06), this.frameTo(q, V.add(q, [0, .06, 0]))[0], 'ball'); }
    if (c0 && c0.load !== undefined) { const q = [c0.x[c0.load * 3], c0.x[c0.load * 3 + 1] - .13, c0.x[c0.load * 3 + 2]]; draw(this.discGeo(.17, .12, .03), this.frameTo(q, V.add(q, [0, 1, 0]))[0], 'wood'); draw(this.discGeo(.178, .02, .015), this.frameTo(V.add(q, [0, .11, 0]), V.add(q, [0, 1, 0]))[0], 'ball'); }
    const at = v => [c0.x[v * 3], c0.x[v * 3 + 1], c0.x[v * 3 + 2]]; if (c0 && c0.balls) for (const b of c0.balls) { const q = at(b.v); draw(this.coneGeo(b.r, b.r, 0), this.frameTo(q, V.add(q, [0, 1, 0]))[0], b.look); }
    if (c0 && c0.planks) for (const [a, b, e, f] of c0.planks) { const p = at(a), q = at(b), X = V.sub(q, p), L = V.len(X), x = V.norm(X), t = V.sub(at(e), at(f)), y = V.norm(V.cross(x, t)), z = V.cross(x, y), m = V.add(p, X, .5), H = .022, W = .125, l = L + .06; draw(this.boxGeo(), new Float32Array([x[0] * l, x[1] * l, x[2] * l, 0, y[0] * H, y[1] * H, y[2] * H, 0, z[0] * W, z[1] * W, z[2] * W, 0, ...m, 1]), 'wood'); }
    for (const p of sim.props) {
      if (p.k === 'bar') { const [m, l] = this.frameTo(p.p, p.q); draw(this.coneGeo(p.r, p.r, l), m, p.look); continue; } if (p.k === 'foot') { draw(this.discGeo(.13, .025, .012), this.frameTo(p.p, [p.p[0], 1, p.p[2]])[0], 'wood'); continue; }
      if (p.k === 'pole') { draw(this.coneGeo(p.r * 1.15, p.r * .8, p.h), this.frameTo(p.p, [p.p[0], p.h, p.p[2]])[0], 'pole'); draw(this.coneGeo(p.r * 2.1, p.r * 2.1, 0), this.frameTo([p.p[0], p.h + p.r * 1.8, p.p[2]], [p.p[0], p.h + 1, p.p[2]])[0], 'ball'); draw(this.discGeo(p.r * 6, .03, .01), this.frameTo([p.p[0], .03, p.p[2]], [p.p[0], 1, p.p[2]])[0], 'pole'); }
      else if (p.k === 'posts') { for (const e of [p.p, p.q]) { draw(this.coneGeo(p.r * 1.2, p.r, e[1] + .06), this.frameTo([e[0], 0, e[2]], [e[0], e[1] + .06, e[2]])[0], 'wood'); draw(this.discGeo(.13, .025, .012), this.frameTo([e[0], .025, e[2]], [e[0], 1, e[2]])[0], 'wood'); } }
      else if (p.k === 'post') { draw(this.coneGeo(p.r, p.r, p.h), this.frameTo(p.p, [p.p[0], p.h, p.p[2]])[0], 'wood'); draw(this.discGeo(.24, .02, .012), this.frameTo([p.p[0], .02, p.p[2]], [p.p[0], 1, p.p[2]])[0], 'wood'); }
      else if (p.k === 'rod') { const L = V.len(V.sub(p.q, p.p)); draw(this.coneGeo(p.r, p.r, L), this.frameTo(p.p, p.q)[0], 'wood'); for (const e of [p.p, p.q]) { draw(this.coneGeo(p.r * 2, p.r * 2, 0), this.frameTo(e, [e[0], e[1] + 1, e[2]])[0], 'wood'); draw(this.coneGeo(p.r * .8, p.r * .8, e[1]), this.frameTo([e[0], 0, e[2] - .0], e)[0], 'wood'); } }
    }
  }
  fabric(u, f, part, view, tex) {
    const gl = this.gl; gl.uniform1f(u.uFx, this.fxOn && !(view.mode !== 'shaded' && view.mode !== 'wire' && view.mode !== 'springs') ? 1 : 0); gl.uniform4f(u.uMat0, f.sheen, f.gloss, f.rough, f.trans); gl.uniform4f(u.uMat2, f.weave, f.aniso, f.pat || 0, f.open || 0); if (f.open && view.mode !== 'wire') gl.enable(gl.SAMPLE_ALPHA_TO_COVERAGE); gl.uniform1f(u.uDbg, view.mode !== 'shaded' && view.mode !== 'wire' && view.mode !== 'springs' ? 1 : 0); gl.uniform1f(u.uWr, view.wrinkle ? 1 : 0);
    const bk = view.back; gl.uniform1f(u.uBackOn, bk ? 1 : 0); if (bk) gl.uniform3fv(u.uBack, bk); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex); gl.uniform1i(u.uTex, 0);
  }
  common(u, vp) { const gl = this.gl; gl.uniformMatrix4fv(u.uVP, false, vp); if (u.uEye) gl.uniform3fv(u.uEye, this.E); if (u.uSun) gl.uniform3fv(u.uSun, this.sun); if (u.uDusk) gl.uniform1f(u.uDusk, this.dusk); if (u.uSh) gl.uniformMatrix4fv(u.uSh, false, this.SH); if (u.uSM) { gl.activeTexture(gl.TEXTURE1); gl.bindTexture(gl.TEXTURE_2D, this.sm); gl.uniform1i(u.uSM, 1); } }
  render(sim, view, fab, gpu, dt) {
    const gl = this.gl, W = this.canvas.width, H = this.canvas.height; this.matrices(); this.time += dt; this.sun = V.norm(this.dusk > .5 ? [-.62, .42, .66] : [-.50, .80, .52]); const R = sim.scene === 'lineup' ? (sim.o.lineCols > 3 ? 4.2 : 4.6) : 2.6, ct = sim.scene === 'lineup' ? [0, sim.o.lineCols > 3 ? 1.5 : 3.2, 0] : sim.cloths[0] && sim.cloths[0].load !== undefined ? sim.focus() : [sim.scene === 'flag' ? .6 : 0, 1.2, 0];
    this.SH = M4.mul(M4.ortho(R, .1, 24), M4.look(V.add(ct, this.sun, 12), ct, [0, 1, 0]));
    for (const c of sim.cloths) { let m = this.meshes.get(c); if (!m || m.topo !== c.rt || m.lv !== view.smooth) { m && m.free(); m = new RenderMesh(gl, c, sim.scene === 'lineup' ? Math.min(1, view.smooth) : view.smooth); m.lv = view.smooth; this.meshes.set(c, m); } if (!gpu) m.update(view.mode); } for (const [c, m] of this.meshes) if (!sim.cloths.includes(c)) { m.free(); this.meshes.delete(c); }
    const cr = sim.o.crowd && sim.scene === 'flag' && this.crowd; if (cr) this.crowd.prepare(sim, gpu); this.farZ = cr && sim.o.crowdN > 1500 ? 140 : 80;
    const drawCloth = (P, sh) => {
      if (gpu) { this.fxOn = false; const p = sh ? this.gridD : this.grid; gl.useProgram(p.p); this.common(p.u, sh ? this.SH : this.VP); gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, gpu.pos()); gl.uniform1i(p.u.uPos, 2); gl.uniform2i(p.u.uN, gpu.nx, gpu.ny); if (p.u.uSize) gl.uniform2f(p.u.uSize, gpu.W, gpu.H); if (!sh) this.fabric(p.u, fab, 0, view, this.tex[sim.cloths[0].parts[0].tex]); gl.bindVertexArray(gpu.vao); gl.drawElements(gl.TRIANGLES, gpu.count, gl.UNSIGNED_INT, 0); return; }
      const p = sh ? this.clothD : this.cloth; this.fxOn = true; gl.useProgram(p.p); this.common(p.u, sh ? this.SH : this.VP); if (sh) gl.uniform1f(p.u.uOp, fab.open || 0); if (sh) gl.uniform1f(p.u.uFx, view.mode === 'shaded' || view.mode === 'wire' || view.mode === 'springs' ? 1 : 0); const pn = this.pills(p.u, sim, view); sim.cloths.forEach((c, i) => { const m = this.meshes.get(c); gl.bindVertexArray(m.vao); for (const r of m.ranges) { if (pn) gl.uniform1f(p.u.uLift, .003 + .003 * (c.layer ? c.layer[r.part] : 0)); if (!sh) this.fabric(p.u, sim.o.mixed && c.parts[r.part].fab ? FABRICS[c.parts[r.part].fab] : fab, r.part, view, c.label ? this.tex['sig' + i] : this.tex[c.parts[r.part].tex]); gl.drawElements(gl.TRIANGLES, r.n, gl.UNSIGNED_INT, r.a * 4); } });
    };
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.fb); gl.viewport(0, 0, 2048, 2048); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 2); drawCloth(0, true); gl.useProgram(this.objD.p); gl.uniformMatrix4fv(this.objD.u.uVP, false, this.SH); this.objects(sim, this.objD, true); this.tubes(sim, true); gl.disable(gl.POLYGON_OFFSET_FILL);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(0, 0, W, H); gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
    gl.useProgram(this.obj.p); this.common(this.obj.u, this.VP); this.objects(sim, this.obj, false); drawCloth(0, false); gl.disable(gl.SAMPLE_ALPHA_TO_COVERAGE); this.ropes(sim); this.tubes(sim, false); if (cr) this.crowd.draw(sim, false);
    gl.useProgram(this.sky.p); this.common(this.sky.u, this.VP); gl.uniformMatrix4fv(this.sky.u.uIV, false, this.IV); gl.uniform1f(this.sky.u.uT, this.time); gl.uniform1f(this.sky.u.uSlide, this.slide); gl.bindVertexArray(this.empty); gl.depthFunc(gl.LEQUAL); gl.drawArrays(gl.TRIANGLES, 0, 3); gl.depthFunc(gl.LESS);
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); if (cr) this.crowd.draw(sim, true); gl.depthMask(false);
    if (sim.o.water && sim.scene !== 'lineup' && !gpu) { gl.useProgram(this.water.p); this.common(this.water.u, this.VP); gl.uniform1f(this.water.u.uY, sim.o.waterY); gl.uniform1f(this.water.u.uT, this.time); gl.bindVertexArray(this.empty); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); }
    if (!gpu && (view.mode === 'wire' || view.mode === 'springs')) this.wires(sim, view); if (sim.wind.model === 'tunnel' && sim.scene !== 'lineup' && view.streaks) this.tunnel(sim); else if (view.streaks) this.wind(sim, dt); this.drops(sim); this.flames(sim); gl.depthMask(true); gl.disable(gl.BLEND);
  }
  lines(F, mode, col, bias, prog) { const gl = this.gl, p = prog || this.line; gl.useProgram(p.p); gl.uniformMatrix4fv(p.u.uVP, false, this.VP); if (p.u.uC) gl.uniform4fv(p.u.uC, col); if (p.u.uBias) gl.uniform1f(p.u.uBias, bias || 0); gl.bindVertexArray(this.lv); gl.bindBuffer(gl.ARRAY_BUFFER, this.lb); gl.bufferData(gl.ARRAY_BUFFER, F, gl.DYNAMIC_DRAW); gl.drawArrays(mode, 0, F.length / 7); }
  wires(sim, view) { const C = [[1, 1, 1, .85], [1, .84, .2, .55], [.35, .8, 1, .5], [1, .3, .25, 1]], o = []; for (const c of sim.cloths) { const e = view.mode === 'wire' ? c.s0[1] : c.ns; for (let s = 0; s < e; s++) for (const v of [c.sa[s], c.sb[s]]) o.push(c.x[v * 3], c.x[v * 3 + 1], c.x[v * 3 + 2], ...C[c.st[s]]); } this.lines(new Float32Array(o), this.gl.LINES, [1, 1, 1, 1], .0006); }
  wind(sim, dt) {
    const o = [], w = sim.wind, big = sim.scene === 'lineup', B = big ? [3.2, 6, 1.1] : [2.6, 3, 1.3], [dx, dz] = w.dir(), q = [0, 0, 0], E = this.E; this.fy = sim.cloths[0] && sim.cloths[0].load !== undefined ? Math.max(0, sim.focus()[1] - 1.6) : 0; if (w.speed < .2) return;
    for (const s of this.streaks) { if (!s.p || s.life <= 0) { const a = (Math.random() - .5) * 2 * B[0], b = (Math.random() - .5) * 2 * B[2]; s.p = [a * dx - b * dz + (sim.scene === 'flag' ? .7 : 0), this.fy + .1 + Math.random() * B[1], a * dz + b * dx]; s.t = [s.p.slice()]; s.life = .5 + Math.random() * .9; s.L = s.life; } s.life -= dt; w.at3(...s.p, q); for (let k = 0; k < 3; k++) s.p[k] += q[k] * dt; if (dt > 0) s.t.push(s.p.slice()); if (s.t.length > 9) s.t.shift(); const T = s.t, n = T.length, f = Math.min(1, 4 * Math.min(s.life, s.L - s.life)) * .5; let pa, pb, al;
      for (let i = 0; i < n; i++) { const p = T[i], d = V.sub(T[Math.min(n - 1, i + 1)], T[Math.max(0, i - 1)]), v = V.sub(E, p), sd = V.norm(V.cross(d, v)), r = .0011 * V.len(v) * .75, a = f * i / n, l = V.add(p, sd, r), m = V.add(p, sd, -r); if (i) for (const [z, y] of [[pa, al], [pb, al], [l, a], [l, a], [pb, al], [m, a]]) o.push(...z, 1, 1, 1, y); pa = l; pb = m; al = a; } }
    this.lines(new Float32Array(o), this.gl.TRIANGLES, [1, 1, 1, this.dusk ? .6 : .85]);
  }
  tunnel(sim) {
    const gl = this.gl, T = sim.wind.tunnel, n = T.nx * T.nz, D = this.td || (this.td = new Uint8Array(n * 4)), U = sim.wind.speed + .5; for (let i = 0; i < n; i++) { const o = Math.max(-1, Math.min(1, T.om[i] * T.h / U * 1.5)), s = Math.hypot(T.u[i], T.w[i]) / U; D[i * 4] = o > 0 ? 235 : 40 + 120 * s; D[i * 4 + 1] = o > 0 ? 70 : 90 + 90 * s; D[i * 4 + 2] = o > 0 ? 40 : 230; D[i * 4 + 3] = 38 + 215 * Math.min(1, Math.abs(o) * 1.6); }
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, this.st); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, T.nx, T.nz, 0, gl.RGBA, gl.UNSIGNED_BYTE, D); const c = sim.cloths[0]; let y = 0; for (let i = 0; i < c.n; i++) y += c.x[i * 3 + 1] / c.n; this.sy = this.sy ? this.sy + (y - this.sy) * .05 : y; const o = [], P = (a, b) => { const x = T.x0 + a * T.nx * T.h, z = T.z0 + b * T.nz * T.h; o.push(T.o[0] + x * T.cx - z * T.cz, this.sy, T.o[2] + x * T.cz + z * T.cx, a, b, 0, 1); }; P(0, 0); P(1, 0); P(1, 1); P(0, 0); P(1, 1); P(0, 1);
    gl.useProgram(this.slice.p); gl.uniform1i(this.slice.u.uTex, 0); this.lines(new Float32Array(o), gl.TRIANGLES, [1, 1, 1, 1], 0, this.slice);
  }
}
