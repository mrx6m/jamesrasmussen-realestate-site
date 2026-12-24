// The scroll ride: a film of ready-made pictures from the Bay Bridge at golden hour to the Golden Gate at night, played by
// scroll. Each picture has a small depth map, so neighbouring pictures are lined up before they are blended and 121 of them
// move like many more. The water keeps moving while the page is still. The pictures are plain; holiday lights, fireworks,
// bridge traffic and beacons are drawn live on top (hidden behind whatever stands in front of them), so the date decides
// what shows and nothing has to be rendered again.
(function () {
  const root = document.documentElement, base = document.getElementById('scene').dataset.ride || '/assets/ride/';
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, touch = matchMedia('(pointer: coarse)').matches;
  // Android covers everything from very slow phones to very fast ones, so those start at the pictures' own sharpness and adjust from there.
  const droid = /Android/.test(navigator.userAgent) || (touch && !/iP(hone|ad|od)|Mac/.test(navigator.userAgent) && !/Windows/.test(navigator.userAgent)), weak = droid && ((navigator.deviceMemory || 4) <= 4 || (navigator.hardwareConcurrency || 8) <= 4);
  // On a page where the ride is only one part (canvas data-from, 0 to 1), it begins there, waits until it is near, and rests while out of sight.
  const FROM = +document.getElementById('scene').dataset.from || 0, part = FROM ? document.getElementById('ride') : null; let near = !part, seen = !part, nudge = () => {};
  let set = innerHeight > innerWidth ? 'p' : 'l', stop = () => {}, losses = 0, gaveUp = false;
  const net = navigator.connection || {}, thrifty = !!net.saveData || /(^|-)(2g|3g)$/.test(net.effectiveType || '');
  const season = root.dataset.season || '';
  // What each holiday looks like. w: colours of the string lights, in turn. tree: the lit tree by the clock tower. fire: firework colours.
  // drift: what floats across the view (petal, leaf, lantern) and its colours. Nothing here is a picture, so nothing is downloaded for it.
  const WARM = [1, 0.7, 0.36], LOOKS = {
    xmas: { w: [WARM], tree: 1, drift: ['glow', [[1, 0.8, 0.45], [1, 0.9, 0.7]]] },
    newyear: { w: [WARM], tree: 1, drift: ['glow', [[1, 0.8, 0.42], [1, 0.92, 0.75]]], fire: [[1, 0.77, 0.37], [1, 0.82, 0.5], [0.95, 0.95, 0.9], [1, 0.65, 0.25], [0.48, 0.72, 1]] },
    lunar: { w: [[1, 0.13, 0.06], [1, 0.13, 0.06], [1, 0.62, 0.2]], big: 1.7, drift: ['lantern', [[1, 0.36, 0.12], [1, 0.5, 0.18], [1, 0.24, 0.1]]] },
    love: { w: [[1, 0.3, 0.36], [1, 0.62, 0.5]], drift: ['petal', [[0.62, 0.05, 0.1], [0.78, 0.12, 0.18], [0.9, 0.42, 0.45]]] },
    clover: { w: [[0.12, 0.95, 0.38], [0.55, 1, 0.5], [1, 0.8, 0.42]], drift: ['glow', [[0.3, 1, 0.5], [0.6, 1, 0.55], [1, 0.84, 0.45]]] },
    spring: { w: [[1, 0.72, 0.8], [1, 0.9, 0.7], [0.72, 0.84, 1]], drift: ['petal', [[1, 0.8, 0.85], [1, 0.9, 0.92], [0.98, 0.7, 0.78]]] },
    flag: { w: [[1, 0.14, 0.1], [0.92, 0.92, 1], [0.2, 0.36, 1]] },
    july4: { w: [[1, 0.14, 0.1], [0.92, 0.92, 1], [0.2, 0.36, 1]], fire: [[1, 0.22, 0.16], [0.95, 0.95, 1], [0.3, 0.48, 1], [1, 0.8, 0.45], [0.95, 0.95, 1]] },
    fleet: { w: [[0.92, 0.94, 1], [1, 0.45, 0.16]], jets: 1 },
    hallow: { w: [[1, 0.42, 0.05], [1, 0.42, 0.05], [0.55, 0.22, 1]], big: 1.25, drift: ['leaf', [[0.85, 0.32, 0.04], [0.5, 0.16, 0.04], [0.16, 0.08, 0.1]]] },
    thanks: { w: [[1, 0.52, 0.12], [1, 0.72, 0.32], [1, 0.34, 0.08]], drift: ['leaf', [[0.72, 0.24, 0.05], [0.82, 0.46, 0.08], [0.5, 0.12, 0.05]]] },
  };
  const look = LOOKS[season] || (season ? LOOKS.xmas : null), jets = root.dataset.jets === '1' || !!(look && look.jets);
  // Where each view sits on the ride. The home page has a clear stretch (data-view) for each, with nothing over the picture.
  const VIEWS = { baybridge: 0.075, skyline: 0.205, alcatraz: 0.535, wheel: 0.69, ghirardelli: 0.762, goldengate: 0.955 };
  // Without WebGL (or while the phone has taken the graphics chip away), the five views fade in as plain pictures while the page scrolls.
  let failed = false, plain = null;
  const back = () => { failed = false; root.classList.remove('no-webgl'); if (plain) { plain(); plain = null; } };
  const fail = () => {
    if (failed) return; failed = true; root.classList.add('no-webgl', 'webgl-ready');
    const box = document.getElementById('poster'), views = [...document.querySelectorAll('[data-view]')]; if (!box || !views.length) return;
    let gone = false, layers = [], show = () => {}; plain = () => { gone = true; removeEventListener('scroll', show); layers.forEach(i => i.remove()); };
    get(set + '.json', 'json').then(ride => {
      if (gone) return;
      layers = views.map(el => { const i = document.createElement('i'), k = ride.t.indexOf(VIEWS[el.dataset.view]); i.dataset.src = `url(${base}${set}/${String(k).padStart(3, '0')}.webp)`; box.append(i); return i; });
      show = () => { let on = -1; views.forEach((el, j) => { if (el.getBoundingClientRect().top < innerHeight * 0.9) on = j; }); layers.forEach((i, j) => { if (j === on && !i.style.backgroundImage) i.style.backgroundImage = i.dataset.src; i.classList.toggle('on', j === on); }); };
      addEventListener('scroll', show, { passive: true }); show();
    }).catch(() => {});
  };
  // Files are kept once fetched, so starting again never downloads them twice.
  const got = new Map(), get = (f, as) => { if (!got.has(f)) got.set(f, fetch(base + f).then(r => { if (!r.ok) throw new Error(f); return r[as](); }).catch(e => { got.delete(f); throw e; })); return got.get(f); };

  function start() {
  const cv = document.getElementById('scene'), phone = set === 'p';
  let dead = false; const ends = [], on = (el, e, f, o) => { el.addEventListener(e, f, o); ends.push(() => el.removeEventListener(e, f, o)); };
  stop = () => { dead = true; ends.forEach(f => { try { f(); } catch (e) { /* already gone */ } }); };
  const gl = cv.getContext('webgl', { antialias: false, alpha: false, powerPreference: 'high-performance' });
  if (!gl) { fail(); return; }
  // Phones take the graphics chip back when memory runs short or the page has been in the background. The ride waits, then starts again where the visitor is.
  on(cv, 'webglcontextlost', e => { e.preventDefault(); stop(); fail(); if (++losses < 5) cv.addEventListener('webglcontextrestored', () => { if (!gaveUp) start(); }, { once: true }); });

  const LIB = `uniform highp sampler2D D,E;uniform vec3 O[4],P[4],Q[4];uniform vec2 kO,kP,kQ,cp,cq,grid;uniform float nP,nQ,rd;
vec2 proj(vec3 p,vec3 r,vec3 u,vec3 b,vec2 k){return vec2(dot(p,r),dot(p,u))/(max(1e-3,-dot(p,b))*k)+.5;}
vec2 at(vec2 u,vec2 cell){return (clamp(vec2(u.x,1.-u.y),.002,.998)+cell)/grid;}`;
  const FIND = `float dep(float w,vec2 u){return w<.5?texture2D(D,u).r:texture2D(E,u).r;}
vec4 find(float w,vec3 d,vec3 p,vec3 r,vec3 u,vec3 b,vec2 k,float nr,vec2 cell,inout float z){float e=0.,ok=0.;vec2 a,c;float sea=d.z<-.0005?-O[0].z/d.z:1e5;
 for(int i=0;i<STEPS;i++){if(i==HALF)z=e>.985?nr:min(sea,2e4);a=proj(O[0]+d*z-p,r,u,b,k);e=dep(w,at(a,cell));
  if(e>.985){bool same=abs(z-min(sea,2e4))<.03*z;z=sea;c=proj(O[0]+d*z-p,r,u,b,k);ok=same?1.:step(.985,dep(w,at(c,cell)));}
  else{vec3 q=p+((a.x-.5)*k.x*r+(a.y-.5)*k.y*u-b)*(nr/max(e*1.02823,.0008));z=max(8.,-dot(q-O[0],O[3]));c=proj(O[0]+d*z-p,r,u,b,k);ok=1.-smoothstep(.0008,.005,length(c-a));}
  if(ok>.8)break;}
 if(ok<.3){z=rd;return vec4(proj(O[0]+d*rd-p,r,u,b,k),0.,.03);} // hidden in this picture: the other one fills in
 if(e>.985){vec2 f=proj(O[0]+d*rd-p,r,u,b,k);float y=c.y-f.y;f.y+=y/(1.+abs(y)/.05);vec2 h=vec2(.004,0.);if(min(dep(w,at(f-h,cell)),dep(w,at(f+h,cell)))<.985)f=c;return vec4(f,1.,.03+ok);}
 return vec4(c,0.,.03+ok);}
float edge(vec2 u){vec2 e=min(u,1.-u);return smoothstep(-.001,.07,min(e.x,e.y));}
`;
  // O = the view on screen, P and Q = the two pictures either side of it (camera position, right, up, back)
  // The grid of points finds roughly how far away everything is; each pixel then only has to confirm it, a fraction of the work.
  const FV = `#define STEPS 8
#define HALF 4
precision highp float;attribute vec2 p;varying vec2 v,far;uniform float m;uniform vec2 fit;${LIB}
${FIND}void main(){v=(p*.5)*fit+.5;gl_Position=vec4(p,0.,1.);vec3 d=(v.x-.5)*kO.x*O[1]+(v.y-.5)*kO.y*O[2]-O[3];
 float za=rd,zb;vec4 a=find(0.,d,P[0],P[1],P[2],P[3],kP,nP,cp,za);zb=za;if(m>0.)a=find(1.,d,Q[0],Q[1],Q[2],Q[3],kQ,nQ,cq,zb);far=1./vec2(clamp(za,8.,2e4),clamp(zb,8.,2e4));}`;
  const FS = `#define STEPS 5
#define HALF 2
precision highp float;varying vec2 v,far;uniform sampler2D A,B,S;uniform float m,s,t,calm,glow,cut,thru;${LIB}
${FIND}float hash(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float noise(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
vec3 tex(sampler2D T,vec2 u){return texture2D(T,vec2(u.x,1.-u.y)).rgb;}
void main(){vec2 q=v,o=vec2(0.);vec3 d=(q.x-.5)*kO.x*O[1]+(q.y-.5)*kO.y*O[2]-O[3];
 float za=1./far.x,zb=1./far.y;vec4 a=find(0.,d,P[0],P[1],P[2],P[3],kP,nP,cp,za),b=a;if(m>0.)b=find(1.,d,Q[0],Q[1],Q[2],Q[3],kQ,nQ,cq,zb);
 if(cut<.5&&m>0.&&a.w>.8&&b.w>.8){if(zb<za*.95)a.w=.03;else if(za<zb*.95)b.w=.03;} // the nearer surface hides the farther one
 float w=mix(a.z,b.z,m),k=m;
 if(w>.01){float l1=d.z<-.0005?-O[0].z/d.z:1e4;vec2 g=vec2(d.x*O[3].y-d.y*O[3].x,1.)*l1;
  float r1=noise(g*vec2(.10,.34)+vec2(t*.35,t*.8))-.5,r2=noise(g*vec2(.31,.9)+vec2(-t*.5,t*1.3))-.5;
  o=vec2((r1+r2)*.0035,r1*.011+r2*.006)*w*calm*min(1.,55./l1);
  float n=noise(vec2(q.x*kO.x*150.,q.y*kO.y*560.)+7.);k=mix(m,smoothstep(n-.5,n+.5,m*2.-.5),w*.75);} // ripples turn over a few at a time instead of all fading together, so the water keeps its texture while it moves
 float ma=(1.-k)*edge(a.xy)*a.w+1e-4,mb=k*edge(b.xy)*b.w;vec3 c=(tex(A,a.xy+o)*ma+tex(B,b.xy+o)*mb)/(ma+mb);if(s>0.)c=mix(c,tex(S,q+o),s);
 if(glow>0.){float l=dot(c,vec3(.3,.6,.1));if(l>.62){float tw=noise(q*vec2(420.,236.)+floor(t*7.)*17.);c*=1.+calm*glow*(tw-.5)*.12*smoothstep(.62,.95,l)*(1.-w*.4);}}
 c*=1.-dot(q-.5,q-.5)*.42;gl_FragColor=vec4(c,1.-thru);}`; // the darker corners belong to the screen, not the pictures, so no edge shows as they slide
  // Points of light. Each is checked against the depth maps, so a bulb behind a tower stays hidden. mir draws the reflections.
  const LV = `precision highp float;attribute vec3 p,v,c;attribute vec4 z;varying vec3 col;varying float core;uniform float T,m,mir,H,on;uniform vec2 fit;${LIB}
float see(float w,vec3 x,vec3 p,vec3 r,vec3 u,vec3 b,vec2 k,float nr,vec2 cell){vec3 q=x-p;float d=-dot(q,b);vec2 a=proj(q,r,u,b,k);float e=w<.5?texture2D(D,at(a,cell)).r:texture2D(E,at(a,cell)).r;
 if(mir>0.)return step(.985,e);return e>.985?1.:step(e*1.02823/nr,1.09/d+.006/nr);}
void main(){vec3 x=p;float a=1.,g=1.;
 if(z.y>=0.){float y=T-z.y;if(y<0.||y>3.4)a=0.;x+=v*(1.-exp(-1.4*y))/1.4-vec3(0.,0.,5.*y*y);float f=clamp(y/3.4,0.,1.);a*=pow(1.-f,1.5)*(.75+.25*sin(y*31.+z.y*7.))*(1.+2.*exp(-y*9.));}
 else if(z.w>0.)a*=.8+.2*sin(T*(1.2+fract(z.w)*1.6)+z.w*6.28);
 if(mir>0.)x.z=-x.z;vec3 q=x-O[0];float d=-dot(q,O[3]);vec2 s=(proj(q,O[1],O[2],O[3],kO)-.5)/fit;
 if(mir>0.){s+=vec2(sin(T*2.1+z.w*9.+p.z)*.0018,sin(p.x*2.7+p.y*1.9+p.z*3.1+T*.9)*.012);a*=.15;}
 a*=mix(see(0.,x,P[0],P[1],P[2],P[3],kP,nP,cp),see(1.,x,Q[0],Q[1],Q[2],Q[3],kQ,nQ,cq),m)*on;
 float px=z.x*H/(kO.y*fit.y*d),big=max(px,z.z*H/900.);a*=min(1.,.32+px/big);if(mir>0.)big*=3.4;
 if(d<4.||a<.004||abs(s.x)>.55||abs(s.y)>.55){gl_Position=vec4(2.,2.,2.,1.);gl_PointSize=0.;}else{gl_Position=vec4(s*2.,0.,1.);gl_PointSize=min(big,64.);}
 col=c*a;core=mir;}`;
  const LF = 'precision mediump float;varying vec3 col;varying float core;void main(){vec2 q=gl_PointCoord-.5;if(core>.5)q.x*=4.;float d=length(q)*2.;float g=max(0.,1.-d);gl_FragColor=vec4(col*(core>.5?g:g*g*.55+smoothstep(.42,.12,d)),1.);}';
  // Petals, leaves or lanterns floating past, close to the visitor. They slide a little with the page and turn as they fall.
  const DV = `precision highp float;attribute vec4 p;attribute vec3 c;varying vec3 col;varying vec2 rot;varying float thin,al;uniform float T,H,sh,kind,night;
void main(){float z=.35+.65*p.z,t=T*(.028+.03*p.w)*(kind>1.5?-.55:1.)*(.6+z*.7);vec2 q=vec2(fract(p.x+T*.011*(1.+p.w)*(kind>1.5?.3:1.)+sin(T*.35+p.w*40.)*.02),fract(p.y-t+sh*.35*z));q=q*1.16-.08;
 q.x+=sin(T*(.5+p.w*.5)+p.x*30.)*.02;float a=T*(.7+p.w*1.3)+p.w*50.;rot=kind>1.5?vec2(0.,1.):vec2(sin(a*.6),cos(a*.6));thin=kind>1.5?.8:.35+.65*abs(sin(a));
 al=smoothstep(-.06,.06,q.y)*smoothstep(1.06,.9,q.y);if(kind>2.5)al*=(.35+.65*p.z)*(.55+.45*sin(T*(.5+p.w)+p.x*40.))*mix(.8,.55,night);else if(kind>1.5)al*=smoothstep(.40,.56,q.y)*(.25+.75*night);col=c*(kind>1.5?1.:.34+.66*thin)*(kind>1.5?1.:mix(1.,.55,night));
 gl_Position=vec4(q*2.-1.,0.,1.);gl_PointSize=min(60.,H*(kind>1.5?.030:.021)*(kind>1.5?.35+.9*p.z*p.z:.45+.75*z*z));}`;
  const DF = `precision mediump float;varying vec3 col;varying vec2 rot;varying float thin,al;uniform highp float kind;
void main(){vec2 q=(gl_PointCoord-.5)*2.;if(kind>2.5){float l=length(q),v=(smoothstep(1.,.0,l)*.35+smoothstep(.34,.08,l)*.75)*al;gl_FragColor=vec4(col*v,v*.35);return;}if(kind>1.5){q.y=-q.y;float b=smoothstep(.36,.26,abs(q.x)*(1.+.25*q.y))*smoothstep(.44,.36,abs(q.y)),g=max(0.,1.-length(q));float v=(b*(.62+.5*smoothstep(.4,-.5,q.y))+g*g*.55)*al;gl_FragColor=vec4(col*v,b*al*.5);return;}
 q=vec2(q.x*rot.y-q.y*rot.x,q.x*rot.x+q.y*rot.y);q.x/=thin;if(kind<.5)q.x*=1.5+.35*q.y;float e,l=length(q);if(kind<.5){float n=atan(q.x,-q.y);e=.62+.24*cos(n)-.12*exp(-n*n*30.);}else{float n=atan(q.x,-q.y);e=(.46+.30*abs(cos(n*2.5)))*(.82+.10*cos(n*15.))*(1.-.25*smoothstep(2.2,3.1,abs(n)));}
 float a=smoothstep(e,e-.16,l)*al*.9;gl_FragColor=vec4(col*(.86+.28*(1.-l))*a,a);}`;
  const make = (vs, fs) => {
    const p = gl.createProgram();
    for (const [k, src] of [[gl.VERTEX_SHADER, vs], [gl.FRAGMENT_SHADER, fs]]) { const x = gl.createShader(k); gl.shaderSource(x, src); gl.compileShader(x); if (!gl.getShaderParameter(x, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(x)); gl.attachShader(p, x); }
    gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(p));
    const u = {}; return { p, u: n => (n in u ? u[n] : (u[n] = gl.getUniformLocation(p, n))) };
  };
  if (gl.getParameter(gl.MAX_VERTEX_TEXTURE_IMAGE_UNITS) < 2) { fail(); return; }
  let film, lamp; try { film = make(FV, FS); } catch (e) { fail(); return; }
  try { lamp = make(LV, LF); } catch (e) { lamp = null; } // the ride works without the extra lights
  let drift = null; if (look && look.drift && !calm) { try { drift = make(DV, DF); drift.n = weak ? 16 : phone ? 26 : 44; drift.kind = { petal: 0, leaf: 1, lantern: 2, glow: 3 }[look.drift[0]]; const D = []; for (let i = 0; i < drift.n; i++) { const h = k => { const x = Math.sin((i + 1) * k) * 43758.5453; return x - Math.floor(x); }; D.push(h(12.9), h(78.2), h(37.7), h(4.1), ...look.drift[1][i % look.drift[1].length]); } drift.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, drift.buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(D), gl.STATIC_DRAW); } catch (e) { drift = null; } }
  const NX = phone ? 72 : 192, NY = phone ? 128 : 108, grid = gl.createBuffer(), tris = gl.createBuffer(), NT = NX * NY * 6;
  { const P = new Float32Array((NX + 1) * (NY + 1) * 2), T = new Uint16Array(NT); let k = 0; for (let y = 0; y <= NY; y++) for (let x = 0; x <= NX; x++) { P[k++] = x / NX * 2 - 1; P[k++] = y / NY * 2 - 1; }
    k = 0; for (let y = 0; y < NY; y++) for (let x = 0; x < NX; x++) { const a = y * (NX + 1) + x, b = a + NX + 1; T[k++] = a; T[k++] = a + 1; T[k++] = b; T[k++] = b; T[k++] = a + 1; T[k++] = b + 1; }
    gl.bindBuffer(gl.ARRAY_BUFFER, grid); gl.bufferData(gl.ARRAY_BUFFER, P, gl.STATIC_DRAW); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tris); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, T, gl.STATIC_DRAW); }
  const texture = (f = gl.LINEAR) => { const x = gl.createTexture(); gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, x); for (const [a, b] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, f], [gl.TEXTURE_MAG_FILTER, f]]) gl.texParameteri(gl.TEXTURE_2D, a, b); return x; };
  // Pictures are unpacked on a separate thread and handed over as plain pixels, because unpacking them on the page's own
  // thread is what makes a phone stutter. Without that thread the page falls back to doing it itself.
  let unpacker = null; const waiting = new Map(); let ticket = 0;
  try {
    const job = () => { let cv, cx; onmessage = async e => { const { id, blob, one } = e.data; try { const b = await createImageBitmap(blob), w = b.width, h = b.height; if (!cv || cv.width !== w || cv.height !== h) { cv = new OffscreenCanvas(w, h); cx = cv.getContext('2d', { willReadFrequently: true }); } cx.drawImage(b, 0, 0); b.close && b.close(); let px = cx.getImageData(0, 0, w, h).data; if (one) { const o = new Uint8Array(w * h); for (let i = 0; i < o.length; i++) o[i] = px[i * 4]; px = o; } postMessage({ id, w, h, px }, [px.buffer]); } catch (err) { postMessage({ id, bad: 1 }); } }; };
    if (typeof Worker === 'function') { unpacker = new Worker(URL.createObjectURL(new Blob(['(' + job + ')()'], { type: 'text/javascript' }))); unpacker.onmessage = e => { const w = waiting.get(e.data.id); waiting.delete(e.data.id); if (e.data.bad) { unpacker = null; w && w(null); } else w && w(e.data); }; ends.push(() => unpacker && unpacker.terminate()); unpacker.onerror = () => { unpacker = null; for (const w of waiting.values()) w(null); waiting.clear(); }; }
  } catch (e) { unpacker = null; }
  // -> { w, h, px } or { w, h, bmp }
  const unpack = async (blob, one) => { if (unpacker) { const d = await new Promise(ok => { waiting.set(++ticket, ok); unpacker.postMessage({ id: ticket, blob, one }); }); if (d) return d; } const bmp = await createImageBitmap(blob); return { w: bmp.width, h: bmp.height, bmp }; };
  gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); const none = texture(gl.NEAREST); gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, 1, 1, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, new Uint8Array([0]));

  function glide(xs, ys) { // smooth curve that never overshoots its points
    const n = xs.length, s = [], g = [];
    for (let i = 0; i < n - 1; i++) s.push((ys[i + 1] - ys[i]) / (xs[i + 1] - xs[i]));
    for (let i = 0; i < n; i++) {
      if (i === 0 || i === n - 1) g.push(s[Math.min(i, n - 2)]);
      else { const a = s[i - 1], b = s[i], h0 = xs[i] - xs[i - 1], h1 = xs[i + 1] - xs[i], w1 = 2 * h1 + h0, w2 = h1 + 2 * h0; g.push(a * b <= 0 ? 0 : (w1 + w2) / (w1 / a + w2 / b)); }
    }
    return x => {
      if (x <= xs[0]) return ys[0]; if (x >= xs[n - 1]) return ys[n - 1];
      let i = 0; while (x > xs[i + 1]) i++;
      const h = xs[i + 1] - xs[i], t = (x - xs[i]) / h, u = 1 - t;
      return (1 + 2 * t) * u * u * ys[i] + t * u * u * h * g[i] + t * t * (3 - 2 * t) * ys[i + 1] - t * t * u * h * g[i + 1];
    };
  }

  get(set + '.json', 'json').then(ride => {
    if (dead) return;
    const cams = ride.cams, n = cams.length, ts = ride.t, GX = ride.grid[0], GY = ride.grid[1], per = GX * GY;
    const stat = { bytes: 0, first: 0, loaded: 0, frames: 0, set, thrifty }; window.rideStat = stat;
    // ride.s is how much the picture has moved by each frame, so equal scrolling gives equal movement on the screen
    const len = ride.s, home = Object.fromEntries(Object.entries(VIEWS).map(([k, v]) => [k, ts.reduce((a, t, i) => (Math.abs(t - v) < Math.abs(ts[a] - v) ? i : a), 0)]));
    const toFrame = x => { if (x <= 0) return 0; for (let i = 1; i < n; i++) if (x <= len[i]) return i - 1 + (x - len[i - 1]) / (len[i] - len[i - 1]); return n - 1; };
    const k0 = FROM ? ts.reduce((a, t, i) => (Math.abs(t - FROM) < Math.abs(ts[a] - FROM) ? i : a), 0) : 0;
    // The screen's size is read once and again only when its width changes: a phone's address bar sliding away must not move the ride.
    let screenW = cv.clientWidth || innerWidth, screenH = cv.clientHeight || innerHeight, pageH = 0;
    let along = () => 0, target = 0; const gaps = {};
    // Ties the ride to the page: each view arrives as its clear stretch reaches the middle of the screen, whatever the screen size.
    function layoutRide() {
      const VH = screenH, y0 = part ? Math.max(0, part.getBoundingClientRect().top + scrollY - VH) : 0, end = root.scrollHeight - VH, max = Math.max(y0 + 1, part ? Math.min(end, part.getBoundingClientRect().bottom + scrollY - VH) : end), at = [[y0, len[k0]]], xs = [y0], ys = [len[k0]];
      for (const el of document.querySelectorAll('[data-view]')) { const b = el.getBoundingClientRect(); gaps[el.dataset.view] = [b.top + scrollY, b.height]; const y = b.top + scrollY + b.height / 2 - 0.65 * VH, v = len[home[el.dataset.view]]; if (y > at[at.length - 1][0] + 40 && y < max - 40 && v > at[at.length - 1][1]) at.push([y, v]); }
      at.push([max, len[n - 1]]);
      for (let i = 1; i < at.length; i++) { // a gentle slow-down while each view is clear
        if (i < at.length - 1) { const [y, v] = at[i], a = (v - at[i - 1][1]) / (y - at[i - 1][0]), b = (at[i + 1][1] - v) / (at[i + 1][0] - y), d = Math.min(0.2 * VH, (y - at[i - 1][0]) / 3, (at[i + 1][0] - y) / 3), g = Math.min(a, b) * 0.5 * d; xs.push(y - d, y + d); ys.push(v - g, v + g); }
        else { xs.push(max); ys.push(len[n - 1]); }
      }
      along = glide(xs, ys);
    }
    // While the page moves, the ride follows it continuously; once the page has been still for a moment it drifts onto the
    // nearest picture (or the view it is in), so a still page is a sharp page and a moving one never goes in steps.
    const follow = y => toFrame(along(y)), settle = y => { const f = follow(y); for (const k in home) if (Math.abs(f - home[k]) < 1.6) return home[k]; return Math.round(f); };
    const lite = !phone && !droid && (navigator.hardwareConcurrency || 8) <= 4; let full = false, half = 0.5;
    let cur = 0, vel = 0, dir = 1, last = 0, clock = 0, sharp = 0, room = (weak ? 0.75e6 : droid && phone ? 1e6 : droid ? 1.3e6 : phone ? 1.4e6 : 2.6e6) * Math.pow(0.7, losses), held = 0, tried = 0, avg = 1 / 60, slow = 0, restFor = 0, seenY = scrollY, quiet = 1, asleep = false, resize = true;
    const wake = () => { if (asleep) { asleep = false; requestAnimationFrame(draw); } };
    const relayout = () => { const h = root.scrollHeight; if (Math.abs(h - pageH) < 2) return; pageH = h; layoutRide(); wake(); };
    on(window, 'resize', () => { const w = cv.clientWidth || innerWidth, h = cv.clientHeight || innerHeight; if (w === screenW && h < screenH && /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || '')) return; // the keyboard, not the screen
      if (w === screenW && Math.abs(h - screenH) < 160) return; screenW = w; screenH = h; resize = true; pageH = 0; relayout(); });
    layoutRide(); pageH = root.scrollHeight; cur = target = settle(scrollY);

    // Pictures arrive rough to fine, those ahead of the visitor first. Until the page is touched only every 8th is fetched,
    // then the first stretch once the page is quiet. On a slow connection or with data saving on, every 4th is all there is.
    const BUFS = weak || losses ? 8 : phone ? 10 : 13, blobs = new Array(n), ready = new Map(), busy = new Set(), raw = new Map(), asked = new Set(), sheets = [], stills = new Map(), spare = [];
    let stage = scrollY > 40 ? 2 : 0, pulling = 0, load = null; const cur0 = target;
    const level = i => (i === n - 1 || i % 8 === 0 ? 0 : i % 4 === 0 ? 1 : i % 2 === 0 ? 2 : 3);
    const wanted = i => i >= k0 && (i === cur0 || level(i) === 0 || (stage > 0 && level(i) <= 1) || (!thrifty && (stage > 1 || (stage > 0 && i < 16))));
    const rank = i => { if (i === cur0) return -1000; const d = (i - cur) * dir; return (d > -3 ? Math.abs(d) : 24 - d * 1.5) + level(i) * 7; };
    const pick = () => { let b = -1, br = 1e9; for (let i = 0; i < n; i++) if (!asked.has(i) && wanted(i)) { const r = rank(i); if (r < br) { br = r; b = i; } } return b; };
    async function pull() { pulling++; for (let i; (i = pick()) >= 0;) { asked.add(i); try { const b = await get(`${set}/${String(i).padStart(3, '0')}.webp`, 'blob'); blobs[i] = b; stat.bytes += b.size; stat.loaded++; wake(); } catch (e) { /* the neighbours cover for it */ } } pulling--; }
    const more = to => { stage = Math.max(stage, to); for (let k = pulling; k < (thrifty ? 2 : 8) && pick() >= 0; k++) pull(); };
    const sheet = i => { const k = Math.floor(i / per); if (sheets[k] === undefined && k * per < n) { sheets[k] = null; get(`${set}d${k}.webp`, 'blob').then(b => { stat.bytes += b.size; return unpack(b, true); }).then(d => { d.tex = texture(gl.NEAREST); d.row = 0; d.k = k; d.fmt = gl.LUMINANCE; d.bytes = 1; gl.texImage2D(gl.TEXTURE_2D, 0, gl.LUMINANCE, d.w, d.h, 0, gl.LUMINANCE, gl.UNSIGNED_BYTE, null); jobs.push(d); wake(); }).catch(() => { sheets[k] = undefined; }); } return sheets[k] || none; };
    const cell = i => [i % per % GX, Math.floor(i % per / GX)], jobs = [];
    pull(); sheet(cur0); setTimeout(() => more(stage), 80); setTimeout(() => { for (let k = Math.floor(k0 / per); k * per < n; k++) sheet(k * per); more(1); }, 1500);
    const go = () => { if (stage < 2) more(2); }; for (const e of ['touchstart', 'wheel', 'keydown']) on(window, e, go, { passive: true, once: true });
    on(window, 'scroll', () => { wake(); if (stage < 2 && scrollY > 40) go(); }, { passive: true });
    const ro = new ResizeObserver(relayout); ro.observe(document.body); ends.push(() => ro.disconnect && ro.disconnect());

    // Which pictures to have in hand: the two either side, the next few on the way (further apart the faster the page moves),
    // and always a coarse one beyond them, so there is something to move towards even in a hard flick.
    let need = [];
    function want(f) {
      const v = Math.abs(vel), k = v < 14 ? 1 : v < 28 ? 2 : v < 60 ? 4 : 8, up = dir > 0, b0 = up ? Math.floor(f / k) * k : Math.ceil(f / k) * k, L = [b0, b0 + dir * k];
      const c1 = up ? Math.floor(f / 8) * 8 + 8 : Math.ceil(f / 8) * 8 - 8; L.push(b0 + dir * 2 * k, b0 + dir * 3 * k, Math.min(n - 1, c1), b0 + dir * 4 * k, Math.min(n - 1, c1 + dir * 8), b0 - dir * k);
      if (v < 1) L.push(Math.floor(f), Math.ceil(f));
      if (droid && quiet > 0.05 && v < 32) { const g = Math.round(target); L.unshift(g, g - dir); } // the finger has let go: have the place it will stop at ready first
      let near = -1; for (let i = 0; i < n; i++) if (blobs[i] && (near < 0 || Math.abs(i - f) < Math.abs(near - f))) near = i;
      need = [...new Set([...L.map(i => Math.max(k0, Math.min(n - 1, i))), near])].filter(i => i >= 0).slice(0, BUFS - 1);
      for (const i of need) if (blobs[i] && !ready.has(i) && !raw.has(i) && !busy.has(i) && !(load && load.i === i) && busy.size + raw.size < 3) { busy.add(i); unpack(blobs[i]).then(d => { busy.delete(i); raw.set(i, d); wake(); }).catch(() => { busy.delete(i); blobs[i] = undefined; }); }
      for (const [i, d] of raw) if (!need.includes(i) && raw.size > 1) { d.bmp && d.bmp.close && d.bmp.close(); raw.delete(i); }
    }
    // A texture to load into: a new one until there are enough, then the one furthest from where the visitor is.
    function buffer(w, h, f, a, b) {
      if (spare.length) return spare.pop();
      if (ready.size < BUFS) { const x = texture(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); return x; }
      let far = -1, fd = -1; for (const i of ready.keys()) if (i !== a && i !== b) { const d = Math.abs(i - f) * ((i - f) * dir < 0 ? 2 : 1) + (need.includes(i) ? 0 : 100); if (d > fd) { fd = d; far = i; } }
      const x = ready.get(far); ready.delete(far); return x;
    }
    // Pictures go to the graphics chip in slices, a couple of milliseconds a frame, so no single frame has to wait for a whole one.
    let pa = -1, pb = -1;
    function feed(f, dt) {
      const t0 = performance.now(); let left = stat.first ? Math.max(1, Math.round(dt * 120)) : 99;
      while (left > 0 && (left === 99 || performance.now() - t0 < 4)) {
        if (!load) { let i = need.find(i => raw.has(i)); if (i === undefined) i = raw.keys().next().value; if (jobs.length && (i === undefined || sheets[Math.floor(Math.max(0, f) / per)] === null)) load = jobs.shift(); else if (i !== undefined) { load = raw.get(i); raw.delete(i); load.i = i; load.row = 0; load.fmt = gl.RGBA; load.bytes = 4; load.tex = buffer(load.w, load.h, f, pa, pb); } else return; }
        const d = load; gl.activeTexture(gl.TEXTURE3); gl.bindTexture(gl.TEXTURE_2D, d.tex);
        if (d.bmp) { gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, d.fmt, gl.UNSIGNED_BYTE, d.bmp); d.bmp.close && d.bmp.close(); d.row = d.h; }
        else { const rows = Math.min(d.h - d.row, Math.ceil(9e5 / (d.w * d.bytes))), from = d.row * d.w * d.bytes; gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, d.row, d.w, rows, d.fmt, gl.UNSIGNED_BYTE, new Uint8Array(d.px.buffer, from, rows * d.w * d.bytes)); d.row += rows; }
        if (!(d.row < d.h)) { if (d.done) d.done(); else if (d.k !== undefined) sheets[d.k] = d.tex; else if (d.still) { stills.set(d.still, d.tex); } else ready.set(d.i, d.tex); load = null; }
        if (left < 99) left--; else if (!load && (pa >= 0 || ready.size)) left = 0;
      }
    }

    // ---------- lights drawn live ----------
    const L = ride.lights, STR = 13; let pack = null, count = 0, carAt = 0, fireAt = 0, fires = 0, nextFire = 1.2, slot = 0;
    const SL = look && look.fire && !calm ? (phone ? 5 : 7) : 0, SP = phone ? 60 : 96, TAIL = 7, SN = SP * TAIL + 1, CARS = 18;
    if (lamp && L) {
      const a = [], add = (P, c, size, min, tw) => { for (let i = 0; i < P.length; i += 3) a.push(P[i], P[i + 1], P[i + 2], 0, 0, 0, ...c, size, -1, min, tw ? 0.01 + ((i * 7.13) % 1) + i % 17 : 0); };
      if (look) { const k = look.w.length, g = look.big || 1; for (let j = 0; j < k; j++) add(k > 1 ? L.w.filter((_, i) => Math.floor(i / 3) % k === j) : L.w, look.w[j], 1.5 * g, 2.6 * g, 1); if (look.tree) { add(L.tree, [1, 0.76, 0.42], 1.3, 2.4, 1); add(L.star, [1, 0.86, 0.5], 5, 7, 0); } }
      const fixed = a.length / STR; add(L.beacon, [1, 0.16, 0.1], 3.4, 4, 0); add(L.light, [1, 0.94, 0.8], 7, 8, 0);
      carAt = a.length / STR; for (let i = 0; i < CARS * 4; i++) a.push(0, 0, -99, 0, 0, 0, ...(i < CARS * 2 ? [1, 0.9, 0.7] : [1, 0.14, 0.08]), 1.7, -1, 2.6, 0);
      fireAt = a.length / STR; for (let i = 0; i < SL * SN; i++) a.push(0, 0, 0, 0, 0, 0, 0, 0, 0, 5, 1e6, 2.4, 0);
      pack = new Float32Array(a); count = pack.length / STR; stat.lights = count; lamp.fixed = fixed; lamp.buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, lamp.buf); gl.bufferData(gl.ARRAY_BUFFER, pack, gl.DYNAMIC_DRAW);
      lamp.cars = Array.from({ length: CARS * 4 }, (_, i) => [(i * 0.6180339 + (i % 5) * 0.031) % 1, 21 + (i * 7 % 9)]);
    }
    function lights(R, night) {
      const G = L.gg, ux = Math.cos(G.ang), uy = Math.sin(G.ang), len = G.x1 - G.x0, bl = lamp.fixed, up = (from, to) => gl.bufferSubData(gl.ARRAY_BUFFER, from * STR * 4, pack.subarray(from * STR, to * STR));
      gl.bindBuffer(gl.ARRAY_BUFFER, lamp.buf);
      if (ride.t[Math.round(cur)] > 0.4) { // moving headlights one way over the Golden Gate, tail lights the other
        lamp.cars.forEach(([p0, sp], i) => { const go = i < CARS * 2 ? -1 : 1, y = go * (3.4 + (i % 2) * 3.4), x = G.x0 + (((p0 + go * clock * sp / len) % 1) + 1) % 1 * len, o = (carAt + i) * STR; pack[o] = G.o[0] + x * ux - y * uy; pack[o + 1] = G.o[1] + x * uy + y * ux; pack[o + 2] = G.z; });
        up(carAt, carAt + CARS * 4);
      }
      const blink = calm ? 1 : Math.pow(0.5 + 0.5 * Math.sin(clock * 2.6), 2), beam = calm ? 0.5 : Math.pow(Math.max(0, Math.cos(clock * 6.283 / 5)), 40), nb = L.beacon.length / 3;
      for (let i = 0; i < nb; i++) { const o = (bl + i) * STR; pack[o + 6] = 0.25 + blink; pack[o + 7] = 0.04 + blink * 0.12; pack[o + 8] = 0.03 + blink * 0.08; } { const o = (bl + nb) * STR; pack[o + 6] = 0.3 + 1.9 * beam; pack[o + 7] = 0.28 + 1.8 * beam; pack[o + 8] = 0.24 + 1.5 * beam; } up(bl, bl + nb + 1);
      if (SL && clock > nextFire) { // a new shell over the water ahead, it stays where it burst as the camera glides on
        nextFire = clock + 0.9 + Math.random() * 1.1; const f = [-R[9], -R[10], -R[11]], D = 850 + Math.random() * 650, sd = (Math.random() - 0.5) * 0.86 * R[12] * D, el = (0.16 + Math.random() * 0.24) * R[13] * D, sp = R[13] * D * (0.2 + Math.random() * 0.1);
        const ox = R[0] + f[0] * D + R[3] * sd, oy = R[1] + f[1] * D + R[4] * sd, oz = R[2] + f[2] * D + el, pal = look.fire, c = pal[Math.random() < 0.15 ? 4 : Math.floor(Math.random() * 4)], c2 = Math.random() < 0.35 ? pal[2] : c;
        for (let i = 0; i < SP; i++) { // every spark drags a short fading tail
          const z = Math.random() * 2 - 1, a = Math.random() * 6.2832, r = Math.sqrt(1 - z * z), v = sp * (0.72 + Math.random() * 0.28), k = i & 1 ? c : c2, t0 = clock + Math.random() * 0.05;
          for (let j = 0; j < TAIL; j++) { const l = 1.25 * Math.pow(1 - j / TAIL, 1.5); pack.set([ox, oy, oz, r * Math.cos(a) * v, r * Math.sin(a) * v, z * v * 0.9, k[0] * l, k[1] * l, k[2] * l, D * 0.0042 * (1 - j * 0.07), t0 + j * 0.045, 2.2, 0], (fireAt + slot * SN + i * TAIL + j) * STR); }
        }
        pack.set([ox, oy, oz, 0, 0, 0, c[0] * 0.1, c[1] * 0.1, c[2] * 0.1, D * 0.05, clock, 40, 0], (fireAt + (slot + 1) * SN - 1) * STR); // the flash
        up(fireAt + slot * SN, fireAt + (slot + 1) * SN); slot = (slot + 1) % SL;
      }
      let at = 0; for (const [nm, k] of [['p', 3], ['v', 3], ['c', 3], ['z', 4]]) { const l = gl.getAttribLocation(lamp.p, nm); if (l >= 0) { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, STR * 4, at * 4); } at += k; }
      gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); gl.uniform1f(lamp.u('T'), clock); gl.uniform1f(lamp.u('H'), cv.height);
      for (const mir of [0, 1]) { gl.uniform1f(lamp.u('mir'), mir); gl.uniform1f(lamp.u('on'), 0.22 + 0.78 * Math.min(1, night / 0.6)); gl.drawArrays(gl.POINTS, 0, count); }
      gl.disable(gl.BLEND);
    }

    // Android: when frames come late, draw fewer points; if that doesn't help, the phone is holding the pace down itself (battery
    // saver), so go back to the sharper picture. A phone that still can't move the ride gets the five views as plain pictures.
    function pace(dt, still) {
      if (still || dt > 0.25 || !stat.first) return;
      avg += (dt - avg) * 0.06; slow = avg > 1 / 42 ? slow + dt : Math.max(0, slow - dt);
      if (slow < 1 || (avg < 1 / 26 && quiet === 0)) return; // a small change waits for a pause in the scrolling
      slow = 0;
      const gain = held && avg < held * 0.88;
      if (held && !gain && avg < 1 / 26 && room < tried * 0.6) { room = tried; held = 0; slow = -1e9; } // two cuts and no faster than before
      else if (room > 3.3e5) { if (!held || gain) { held = avg; tried = room; } room = Math.max(3.2e5, room * (avg > 1 / 22 ? 0.55 : 0.72)); }
      else if (avg > 1 / 18) { gaveUp = true; stop(); fail(); return; }
      resize = true; stat.room = room;
    }

    const mix = (a, b, m) => a.map((x, j) => x + (b[j] - x) * m);
    function draw(now) {
      if (dead || gl.isContextLost()) return;
      if (!seen) { asleep = true; last = 0; return; }
      const y = scrollY, dt0 = last ? (now - last) / 1000 : 0.016; // read here, once a frame: phones report scrolling late and unevenly
      if (Math.abs(y - seenY) > 0.4) { seenY = y; quiet = 0; } else quiet += last ? Math.min(0.1, dt0) : 0;
      const parked = quiet > 0.16, still = parked && Math.abs(target - cur) < 0.004 && Math.abs(vel) < 0.05;
      if (calm && still && restFor > 3 && !raw.size && !busy.size && !load && !jobs.length) { asleep = true; last = 0; restFor = 0; return; } // reduced motion: nothing moves unless the page does
      requestAnimationFrame(draw);
      if (weak && last && dt0 < 1 / 95) return; // a slow phone with a fast screen: an even 60 looks better than an uneven 90
      if (still && !(fleet && fleet.busy) && stat.first && dt0 < 0.03 && sharp === (sharpWant ? 1 : 0)) return; // at rest, 30 pictures a second are plenty for the water
      const dt = Math.min(0.05, dt0); last = now; clock += dt; restFor = still ? restFor + 1 : 0;
      // A machine that can't keep up draws fewer points. Phones saving battery run at a steady 30 a second, which is not the same thing, and the change waits until the page is still.
      if (droid) { pace(dt0, still); if (dead) return; } else if (!still && dt0 < 0.2) { avg += (dt0 - avg) * 0.05; slow = avg > 1 / 24 || (!phone && avg > 1 / 48) ? slow + dt : Math.max(0, slow - dt); } if (!droid && slow > 1.2 && lite && half > 0.25) { half *= 0.75; slow = 0; avg = 1 / 60; resize = true; } else if (!droid && !lite && still && slow > 1.2 && room > 8e5) { room *= 0.7; slow = 0; avg = 1 / 60; resize = true; stat.room = room; }
      target = calm || parked ? settle(y) : follow(y);
      if (calm) cur = target; else { // the camera follows the page like a heavy dolly, and has a top speed so a hard flick stays a ride
        const w = parked ? 5 : 8, x = w * dt, e = 1 / (1 + x + .48 * x * x + .235 * x * x * x), gap = cur - target, q = (vel + w * gap) * dt, c0 = cur, top = 48; vel = (vel - w * q) * e; cur = target + (gap + q) * e;
        if (Math.abs(cur - c0) > top * dt) { cur = c0 + Math.sign(cur - c0) * top * dt; vel = Math.sign(cur - c0) * top; }
        if (parked && Math.abs(target - cur) < 0.004 && Math.abs(vel) < 0.05) { cur = target; vel = 0; }
      }
      if (Math.abs(vel) > 0.3) dir = vel > 0 ? 1 : -1;
      let f = Math.min(n - 1, Math.max(0, cur));
      want(f); feed(f, dt);
      let a = -1, b = -1; for (const i of ready.keys()) { if (i <= f && i > a) a = i; if (i >= f && (b < 0 || i < b)) b = i; }
      if (a < 0) a = b; if (b < 0) b = a; if (a < 0) return; pa = a; pb = b;
      if (a === b) f = Math.min(a + 0.4, Math.max(a - 0.4, f)); // in a hard flick only one picture may be ready: stay close to it, because bending it further tears it
      const i0 = Math.floor(f), gap = b - a, m0 = gap > 0 ? (f - a) / gap : 0;
      // Pictures far apart (a fast flick before the ones between have arrived) can't be lined up, so they dissolve like a film cut instead.
      const cut = gap > 7 || (gap > 5 && Math.abs(vel) < 24), m = cut ? (parked ? Math.round(m0) : Math.min(1, Math.max(0, (m0 - 0.3) / 0.4))) : m0, R = cut ? [...cams[m < 0.5 ? a : b]] : mix(cams[i0], cams[Math.min(n - 1, i0 + 1)], f - i0), night = ride.night[i0], A = cut ? R : cams[a], B = cut ? R : cams[b];
      for (const o of [3, 6, 9]) { const l = Math.hypot(R[o], R[o + 1], R[o + 2]); R[o] /= l; R[o + 1] /= l; R[o + 2] /= l; }
      const stop = ride.stills && ride.stills[target]; sharpWant = false;
      if (stop && still && restFor > 6 && !thrifty && !phone && !stills.has(target)) { const k = target; stills.set(k, null); get(stop, 'blob').then(x => { stat.bytes += x.size; return unpack(x); }).then(d => { for (const [j, y] of stills) if (y && j !== k) { gl.deleteTexture(y); stills.delete(j); } d.tex = texture(); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, d.w, d.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null); d.still = k; d.fmt = gl.RGBA; d.bytes = 4; d.row = 0; jobs.push(d); }).catch(() => {}); }
      const S = still && stills.get(target); if (S) sharpWant = true; if (S || sharp) { sharp = Math.min(1, Math.max(0, sharp + (S ? 1 : -1) * dt * 3)); if (S) shown = S; if (!gl.isTexture(shown)) sharp = 0; }
      const big = !lite || (still && restFor > 18); if (big !== full) { full = big; resize = true; } // an older laptop draws half the points while the page moves and all of them once it rests
      if (resize) { resize = false; const px = Math.min(devicePixelRatio || 1, Math.sqrt(room * (full ? 1 : half) / (screenW * screenH || 1))); cv.width = Math.round(screenW * px); cv.height = Math.round(screenH * px); }
      const W = cv.width, H = cv.height;
      const va = W / H, asp = ride.aspect, zm = .985, fit = [(va > asp ? 1 : va / asp) * zm, (va > asp ? asp / va : 1) * zm];
      const bind = (u, x) => { gl.activeTexture(gl.TEXTURE0 + u); gl.bindTexture(gl.TEXTURE_2D, x); }, da = sheet(a), db = sheet(b);
      bind(0, ready.get(a)); bind(1, ready.get(b)); bind(2, sharp ? shown : ready.get(b)); bind(4, da); bind(5, db); gl.viewport(0, 0, W, H);
      const common = g => { gl.useProgram(g.p); gl.uniform1i(g.u('D'), 4); gl.uniform1i(g.u('E'), 5); for (const [k, C] of [['O', R], ['P', A], ['Q', B]]) { gl.uniform3fv(g.u(k + '[0]'), C.slice(0, 12)); gl.uniform2f(g.u('k' + k), C[12], C[13]); } gl.uniform2fv(g.u('cp'), cell(a)); gl.uniform2fv(g.u('cq'), cell(b)); gl.uniform2f(g.u('grid'), GX, GY); gl.uniform1f(g.u('nP'), A[14]); gl.uniform1f(g.u('nQ'), B[14]); gl.uniform1f(g.u('rd'), R[15]); gl.uniform1f(g.u('m'), m); gl.uniform2fv(g.u('fit'), fit); };
      const hid = fleet && fleet.full; // the jets' opening picture covers the whole screen: no need to draw the ride under it
      common(film); gl.uniform1i(film.u('A'), 0); gl.uniform1i(film.u('B'), 1); gl.uniform1i(film.u('S'), 2); gl.uniform1f(film.u('s'), sharp * sharp * (3 - 2 * sharp)); gl.uniform1f(film.u('t'), clock % 1000); gl.uniform1f(film.u('calm'), calm ? 0 : 1); gl.uniform1f(film.u('cut'), cut ? 1 : 0); gl.uniform1f(film.u('thru'), 0); gl.uniform1f(film.u('glow'), Math.min(1, night / 0.5));
      gl.bindBuffer(gl.ARRAY_BUFFER, grid); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tris); for (let i = 0; i < 4; i++) gl.disableVertexAttribArray(i); const l = gl.getAttribLocation(film.p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); if (!hid) gl.drawElements(gl.TRIANGLES, NT, gl.UNSIGNED_SHORT, 0);
      if (!hid && pack && da !== none && db !== none) { common(lamp); lights(R, night); }
      if (fleet) {
        const pass = (C, col, dep, k) => { // a still picture with living water, laid over the ride at strength k
          bind(0, col); bind(1, col); bind(4, dep); bind(5, dep); gl.useProgram(film.p); for (const q of ['O', 'P', 'Q']) { gl.uniform3fv(film.u(q + '[0]'), C.slice(0, 12)); gl.uniform2f(film.u('k' + q), C[12], C[13]); } gl.uniform2f(film.u('cp'), 0, 0); gl.uniform2f(film.u('cq'), 0, 0); gl.uniform2f(film.u('grid'), 1, 1); gl.uniform1f(film.u('nP'), C[14]); gl.uniform1f(film.u('nQ'), C[14]); gl.uniform1f(film.u('rd'), C[15]); gl.uniform1f(film.u('m'), 0); gl.uniform1f(film.u('s'), 0); gl.uniform1f(film.u('glow'), 0);
          for (let i = 0; i < 4; i++) gl.disableVertexAttribArray(i); gl.bindBuffer(gl.ARRAY_BUFFER, grid); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, tris); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); if (k < 1) { gl.uniform1f(film.u('thru'), 1 - k); gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA); } gl.drawElements(gl.TRIANGLES, NT, gl.UNSIGNED_SHORT, 0); gl.disable(gl.BLEND);
        };
        const near = k => { const d = Math.abs(cur - home[k === 'delta' ? 'skyline' : 'alcatraz']); return Math.max(0, Math.min(1, (13 - d) / 3)); };
        // where a clear stretch of the page is now: its top and bottom edge in screens from the top of the screen, and where its top was before any scrolling
        const gap = k => { const g = gaps[k]; return g ? [(g[0] - y) / screenH, (g[0] + g[1] - y) / screenH, g[0] / screenH] : [9, 9, 9]; };
        fleet({ R, fit, asp: W / H, H, clock, dt, y: y / screenH, near, gap, film: pass, moving: stage > 1, gg: L && L.gg });
      }
      if (drift) {
        gl.useProgram(drift.p); gl.bindBuffer(gl.ARRAY_BUFFER, drift.buf); for (let i = 0; i < 4; i++) gl.disableVertexAttribArray(i); for (const [nm, k, o] of [['p', 4, 0], ['c', 3, 4]]) { const l = gl.getAttribLocation(drift.p, nm); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 28, o * 4); }
        for (const [nm, v] of [['T', clock], ['H', H], ['sh', along(seenY) / len[n - 1] * 3], ['kind', drift.kind], ['night', Math.min(1, night / 0.6)]]) gl.uniform1f(drift.u(nm), v); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.drawArrays(gl.POINTS, 0, drift.n); gl.disable(gl.BLEND);
      }
      stat.frames++; if (!stat.first) { stat.first = performance.now(); root.classList.add('webgl-ready'); if (failed) back(); }
    }
    let sharpWant = false, shown = none, fleet = null;
    // The jets are fetched only once the page has opened and its first picture is up, so they never hold the page back.
    if (jets && !calm && !thrifty && !weak) { const go = () => { if (dead) return; if (!stat.first || document.readyState !== 'complete') { later = setTimeout(go, 120); return; } const s = document.createElement('script'); s.src = document.querySelector('script[src*="ride.js"]').src.replace(/ride\.js.*/, 'fleet.js'); s.onload = () => window.rideFleet({ gl, make, texture, get, unpack, set, dir: 'f/', jobs, dead: () => dead }).then(f => { fleet = f; }).catch(() => {}); document.head.append(s); }; let later = setTimeout(go, 60); }
    window.rideAt = () => ({ cur, target, sharp, vel, a: pa, b: pb, have: ready.size, night: ride.night[Math.round(cur)] });
    nudge = () => { wake(); };
    requestAnimationFrame(draw);
  }).catch(() => { if (!dead) fail(); });
  }
  if (!part) start(); else {
    new IntersectionObserver((es, o) => { if (near || !es.some(e => e.isIntersecting)) return; near = true; o.disconnect(); start(); }, { rootMargin: '160% 0px 160% 0px' }).observe(part);
    new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; if (seen) nudge(); }, { rootMargin: '10% 0px' }).observe(part);
  }
  // Turning a phone or opening a folding one: switch to the pictures made for that shape.
  if (touch) { let wait = 0; addEventListener('resize', () => { clearTimeout(wait); wait = setTimeout(() => { const w = innerWidth, h = innerHeight, now = h > w ? 'p' : 'l'; if (now === set || gaveUp || !near || (now === 'l' && /^(INPUT|TEXTAREA|SELECT)$/.test((document.activeElement || {}).tagName || ''))) return; const old = document.getElementById('scene'), cv = old.cloneNode(false), gl = old.getContext('webgl'), x = gl && gl.getExtension('WEBGL_lose_context'); set = now; stop(); fail(); old.replaceWith(cv); x && x.loseContext(); start(); }, 250); }); }
})();
