// The city explorer: one picture of San Francisco at dusk per neighborhood, relit in the browser.
// Each view is three small files: a = the city in the last daylight, b = its lights, m = which streets belong
// to the neighborhood, how far they are from its middle, and how near everything is.
// The opening is the skyline from the bay: the last light goes down, the lights come on, and the water keeps moving for a
// while. After that, and in every neighborhood, nothing is drawn while nothing moves.
{
const D = JSON.parse(document.getElementById('views').textContent), $ = s => document.querySelector(s);
const hero = $('#city'), cv = $('#view'), pinsEl = $('#pins'), rail = $('#rail'), say = $('#say'), card = $('#sale'), panel = $('#homes'), ring = $('#ring'), guide = $('#guide');
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches, hover = matchMedia('(hover: hover) and (pointer: fine)').matches;
const byId = Object.fromEntries(D.views.map((v, i) => [v.s, i]));
const DIR = hero.dataset.dir, SALE = hero.dataset.sales, season = document.documentElement.dataset.season || '';
let gl, prog, U, cur = null, old = null, want = 0, raf = 0, W = 0, H = 0, shape = '', t0 = 0, mx = 0, my = 0, tx = 0, ty = 0, slow = 0, scale = 1, lost = false;
// ordinary days: jets over the skyline, see city-jets.js. pass: when the current one began, air: how far
// it has come, in seconds (a visitor who scrolls hurries it along, so they still see it); three at most while the opening stays in view
let jets = null, pass = 0, air = 99, air0 = 0, airAt = 0, flown = 0, jetsAsked = document.documentElement.dataset.jets !== '1' || calm || !!(navigator.connection && navigator.connection.saveData);
const LIT = 2600, FADE = 850, PUSH = 3600, CITYLIT = 4600; // a view's lights, the fade between views, the slow push in, the opening's nightfall
let seen = true, liveTo = 0, wob = 0, tired = false; const FIRE = { newyear: [[1, .74, .32], [1, .86, .58], [.95, .95, .92], [.45, .7, 1]], july4: [[1, .2, .14], [.95, .95, 1], [.3, .48, 1]] }[season];

const VS = 'attribute vec2 p;varying vec2 v;void main(){v=vec2(p.x*.5+.5,.5-p.y*.5);gl_Position=vec4(p,0.,1.);}';
const FS = `precision highp float;varying vec2 v;
uniform sampler2D a0,b0,m0,a1,b1,m1;uniform vec4 f0,f1;uniform vec4 s0,s1;uniform vec2 px;uniform vec2 q0,q1;uniform float mixv,T,wob;
// f: where the screen sits in the picture (x,y,w,h). s: push-in, light-up radius, resting light, opening view. q: nightfall, city lights
vec3 dec(vec3 c){c=pow(c,vec3(2.2));return .6*c/(1.004-c);}
vec3 look(sampler2D A,sampler2D B,sampler2D M,vec4 f,vec4 s,vec2 q){
  vec2 u=f.xy+v*f.zw;
  float n=texture2D(M,vec2(u.x,(u.y+2.)/3.)).r;
  vec2 c=vec2(.5,.52);
  u=c+(u-c)*(1.-s.x*(.03+.13*n))+px*(n-.12);
  u=clamp(u,vec2(.001),vec2(.999));
  float y3=clamp(u.y,.004,.996),m=texture2D(M,vec2(u.x,y3/3.)).r,d=texture2D(M,vec2(u.x,(y3+1.)/3.)).r;
  float on=1.-smoothstep(s.y-.22,s.y,d);
  if(s.w>.5){ // the opening: in this view the mask is the water
    float k=m*m*wob;
    vec2 r=vec2(sin(u.y*410.+T*1.7)+sin(u.y*167.-T*1.05+u.x*31.)+.6*sin(u.y*733.+T*2.6-u.x*57.),sin(u.x*83.+u.y*290.+T*2.)+.7*sin(u.x*41.-u.y*510.-T*1.4))*vec2(.0007,.0005)*k;
    u=clamp(u+r,vec2(.001),vec2(.999));
    vec3 day=dec(texture2D(A,u).rgb)*mix(vec3(1.34,1.2,1.1),vec3(.90,.98,1.10),q.x),lit=dec(texture2D(B,u).rgb);
    return day+lit*(.10+.98*on);
  }
  float edge=smoothstep(s.y-.30,s.y-.12,d)*on*(1.-smoothstep(1.,1.3,s.y));
  float hit=m*on,L=s.z+(1.28-s.z)*hit*(1.+.45*edge);
  return dec(texture2D(A,u).rgb)*mix(.86,1.06,max(hit,1.-smoothstep(.03,.09,n)))+dec(texture2D(B,u).rgb)*L;
}
void main(){
  vec3 c=look(a0,b0,m0,f0,s0,q0);
  if(mixv<.999)c=mix(look(a1,b1,m1,f1,s1,q1),c,mixv);
  c=clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.);c=pow(c,vec3(1./2.2));c=max(vec3(0.),mix(vec3(dot(c,vec3(.3,.59,.11))),c,1.1));
  vec2 q=v-.5;c*=1.-.2*dot(q,q);
  c+=(fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453)-.5)/150.;
  gl_FragColor=vec4(c,1.);
}`;
// Fireworks over the bay (New Year and the Fourth of July): points of light, each with its reflection. No pictures, no download.
const PV = `precision highp float;attribute vec4 o;attribute vec4 c;attribute float z;varying vec3 k;uniform vec4 f;uniform float T,hor,mir,H,asp;
void main(){float a=mod(T-c.w,15.),g=clamp(a/2.6,0.,1.),e=(1.-exp(-1.9*a))/1.9;vec2 p=o.xy+o.zw*e+vec2(0.,.011*a*a);float l=pow(1.-g,1.7)*step(a,2.6)*(1.+2.5*exp(-a*7.))*(.8+.2*sin(a*37.+c.w*50.+z*20.));
if(mir>0.){p.y=2.*hor-p.y;p.x+=sin(p.y*330.+T*3.)*.0022;l*=.17*smoothstep(hor,hor+.03,p.y);}p=.5+(p-.5)/.97;vec2 s=(p-f.xy)/f.zw;gl_Position=vec4(s.x*2.-1.,1.-s.y*2.,0.,1.);gl_PointSize=max(1.5,z*H*(mir>0.?.0105:.0072));k=c.rgb*l;if(l<.004||(mir<.5&&p.y>hor-.05))gl_Position=vec4(2.,2.,2.,1.);}`;
const PF = 'precision mediump float;varying vec3 k;void main(){float d=length(gl_PointCoord-.5)*2.;gl_FragColor=vec4(k*(max(0.,1.-d)*max(0.,1.-d)*.7+smoothstep(.45,.1,d)),1.);}';
let sparks = null;
function shells() {
  const p = gl.createProgram(); gl.attachShader(p, sh(gl.VERTEX_SHADER, PV)); gl.attachShader(p, sh(gl.FRAGMENT_SHADER, PF)); gl.linkProgram(p); if (!gl.getProgramParameter(p, gl.LINK_STATUS)) return null;
  const a = [], N = 9, K = 150, at = shape === 'p' ? [.12, .76] : [.5, .28], pa = shape === 'p' ? 2 : 9 / 16; // where they burst: over the water and downtown, clear of the words
  for (let j = 0; j < N; j++) { const x = at[0] + at[1] * ((j * .618) % 1), y = (shape === 'p' ? .32 : .17) + .10 * ((j * .37) % 1), t = j * 15 / N + (j % 2) * .5, A = FIRE[j % FIRE.length], B = FIRE[(j + 1) % FIRE.length], R = (shape === 'p' ? .11 : .17) * (.8 + .4 * ((j * .77) % 1));
    for (let i = 0; i < K; i++) { const z = Math.random() * 2 - 1, w = Math.random() * 6.283, q = Math.sqrt(1 - z * z), v = R * (.7 + .3 * Math.random()) * 1.9, C = i % 4 ? A : B; for (let h = 0; h < 4; h++) { const l = 1 - h / 4.4; a.push(x, y, q * Math.cos(w) * v * pa, z * v, C[0] * l, C[1] * l, C[2] * l, t + h * .05, 1 - h * .14); } } }
  const buf = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(a), gl.STATIC_DRAW); const u = {}; for (const n of ['f', 'T', 'hor', 'mir', 'H', 'asp']) u[n] = gl.getUniformLocation(p, n);
  return { p, buf, u, n: a.length / 9, shape };
}
function fire(now) {
  if (!sparks || sparks.shape !== shape) sparks = shells(); if (!sparks) return; const S = sparks; gl.useProgram(S.p); gl.bindBuffer(gl.ARRAY_BUFFER, S.buf);
  for (const [n, k, o] of [['o', 4, 0], ['c', 4, 4], ['z', 1, 8]]) { const l = gl.getAttribLocation(S.p, n); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, k, gl.FLOAT, false, 36, o * 4); }
  gl.uniform4fv(S.u.f, fit(cur)); gl.uniform1f(S.u.T, (now - cur.start) / 1000 - 3.4); gl.uniform1f(S.u.hor, D.views[0].hor[shape]); gl.uniform1f(S.u.H, cv.height); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE);
  for (const m of [0, 1]) { gl.uniform1f(S.u.mir, m); gl.drawArrays(gl.POINTS, 0, S.n); } gl.disable(gl.BLEND); for (let i = 0; i < 3; i++) gl.disableVertexAttribArray(i);
}
const sh = (t, s) => { const o = gl.createShader(t); gl.shaderSource(o, s); gl.compileShader(o); if (!gl.getShaderParameter(o, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(o)); return o; };
function setup() {
  gl = cv.getContext('webgl', { alpha: false, antialias: false, depth: false, powerPreference: 'low-power' });
  if (!gl) throw Error('no webgl');
  prog = gl.createProgram(); gl.attachShader(prog, sh(gl.VERTEX_SHADER, VS)); gl.attachShader(prog, sh(gl.FRAGMENT_SHADER, FS)); gl.linkProgram(prog);
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw Error('link');
  gl.useProgram(prog); sparks = null; gl.bindBuffer(gl.ARRAY_BUFFER, setup.tri = gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    U = {}; for (const n of ['a0', 'b0', 'm0', 'a1', 'b1', 'm1', 'f0', 'f1', 's0', 's1', 'px', 'mixv', 'q0', 'q1', 'T', 'wob']) U[n] = gl.getUniformLocation(prog, n);
  ['a0', 'b0', 'm0', 'a1', 'b1', 'm1'].forEach((n, i) => gl.uniform1i(U[n], i));
}
// ---------- loading: three pictures a view, kept for the last few views ----------
const cache = new Map();
// read as data first, so the drawing code may always use the picture
// and unpacked away from the page's own thread where the browser can, so a new view never makes the page stutter
const pic = (src, plain) => fetch(src).then(r => { if (!r.ok) throw Error(r.status); return r.blob(); }).then(b => !plain && self.createImageBitmap ? createImageBitmap(b, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }).catch(() => viaImg(b)) : viaImg(b)).catch(() => img(src));
const viaImg = b => Promise.resolve(b).then(b => URL.createObjectURL(b)).then(u => img(u).finally(() => URL.revokeObjectURL(u)));
const img = src => new Promise((ok, no) => { const i = new Image(); i.decoding = 'async'; i.onload = () => (i.decode ? i.decode().catch(() => {}) : Promise.resolve()).then(() => ok(i)); i.onerror = no; i.src = src; });
function load(i) {
  const k = shape + i; if (cache.has(k)) { const v = cache.get(k); cache.delete(k); cache.set(k, v); return v; }
  const base = `${DIR}${shape}/${D.views[i].s}-`;
  const e = { k, i, shape, tex: null, w: 1, h: 1 };
  e.ready = Promise.all(['a', 'b', 'm'].map(x => pic(base + x + '.webp'))).then(p => { e.p = p; e.w = p[0].naturalWidth || p[0].width; e.h = p[0].naturalHeight || p[0].height; return e; });
  e.ready.catch(() => cache.delete(k)); cache.set(k, e);
  for (const [q, o] of cache) { if (cache.size <= 4) break; if (o !== cur && o !== old && o !== e) { if (o.tex) o.tex.forEach(t => gl.deleteTexture(t)); cache.delete(q); } }
  return e;
}
async function upload(e) { // one picture per frame
  if (e.tex) return; const T = []; for (const im of e.p) {
    if (T.length && cur) await new Promise(requestAnimationFrame); if (lost) return;
    const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, t); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGB, gl.RGB, gl.UNSIGNED_BYTE, im); T.push(t);
  }
  if (e.tex) T.forEach(t => gl.deleteTexture(t)); else e.tex = T;
}
// ---------- drawing ----------
const near1 = (n, p = 1) => 1 - p * (.03 + .13 * n); // how much the slow push in enlarges the picture, n: how near, as in the shader
function fit(e) { // fill the screen, keep the horizon and the neighborhood in view
  const sa = W / H, pa = e.w / e.h, z = .97; let w = z, h = z; if (sa > pa) h = z * pa / sa; else w = z * sa / pa;
  const b = D.views[e.i].box; if (b) { // the map of the whole city: every home between the words, the list of neighborhoods and the address box
    const [x0, y0, x1, y1] = room(true), [bx0, by0, bx1, by1] = b[shape], k = gl ? near1(.12) : 1, q = sa / pa, mw = Math.min(z, z * q), W1 = (bx1 - bx0) / k * W / Math.max(60, x1 - x0), H1 = (by1 - by0) / k * H / Math.max(60, y1 - y0);
    w = Math.min(mw, Math.max(W1, H1 * q, .3)); h = w / q; const c = v => .5 + (v - .5) / k, d = v => .52 + (v - .52) / k, m = (v, s) => Math.min(1 - .015 - s, Math.max(.015, v));
    return [m(c((bx0 + bx1) / 2) - (x0 + x1) / 2 / W * w, w), m(d((by0 + by1) / 2) - (y0 + y1) / 2 / H * h, h), w, h];
  }
  const slack = (s, a, d) => Math.min(1 - .005 - s, Math.max(.005, a + d)), [, dx, dy] = e.aim || [1, 0, 0];
  return [slack(w, .5 - w / 2, dx), slack(h, sa > pa ? (1 - h) * .42 : (1 - h) / 2, dy), w, h];
}
const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3), io = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const stateOf = (e, now) => { const t = now - e.start, city = e.i === 0 ? 1 : 0; return [calm ? 1 : ease(t / (city ? 9000 : PUSH)) * (city ? .8 : (e.aim || [1])[0]) + (e === old ? .9 * io((now - cur.start) / FADE) : 0), calm ? 2 : city ? 1.5 * io((t - 900) / CITYLIT) : .02 + 1.45 * io((t - 180) / LIT), .55, city]; };
const night = (e, now) => [calm ? .85 : io((now - e.start - 300) / CITYLIT), 1];
const rouse = ms => { if (calm || tired) return; liveTo = Math.max(liveTo, performance.now() + ms); if (want === 0 && seen) kick(); };
function frame(now) {
  raf = 0; if (lost || !cur || !seen) { frame.last = 0; return; }
  const age = now - cur.start, busy = age < (cur.i === 0 ? 9200 : Math.max(LIT + 400, PUSH)), up = jets && cur.i === 0 && air < jets.S, alive = cur.i === 0 && !calm && !tired && (up || now < liveTo || (FIRE && now < cur.start + 60000));
  tx += (mx - tx) * .09; ty += (my - ty) * .09; const drift = Math.abs(mx - tx) + Math.abs(my - ty) > .0004;
  wob += ((alive || (busy && cur.i === 0) ? 1 : 0) - wob) * .05; if (!alive && wob < .01) wob = 0;
  if (!busy && !drift && !old && !up && now - (frame.drew || 0) < 30) return kick(); // only the water is moving: 30 pictures a second are plenty
  // a machine that can't keep up gets a slightly smaller picture, then a still one
  if (frame.last) { const d = now - frame.last; if (d < 200) slow = slow * .85 + (d > (busy || up ? 30 : 48) ? 1 : 0) * .15; if (slow > .7) { if (scale > .6) { scale *= .8; size(); } else if (!busy) tired = true; slow = 0; } }
  const mixv = old ? Math.min(1, age / FADE) : 1, bind = (e, o) => e.tex.forEach((t, j) => { gl.activeTexture(gl.TEXTURE0 + o + j); gl.bindTexture(gl.TEXTURE_2D, t); });
  bind(cur, 0); bind(old || cur, 3); gl.useProgram(prog); gl.bindBuffer(gl.ARRAY_BUFFER, setup.tri); const p = gl.getAttribLocation(prog, 'p'); gl.enableVertexAttribArray(p); gl.vertexAttribPointer(p, 2, gl.FLOAT, false, 0, 0);
  gl.uniform4fv(U.f0, fit(cur)); gl.uniform4fv(U.s0, stateOf(cur, now)); gl.uniform2fv(U.q0, night(cur, now)); if (old) { gl.uniform4fv(U.f1, fit(old)); gl.uniform4fv(U.s1, stateOf(old, now)); gl.uniform2fv(U.q1, night(old, now)); }
  gl.uniform2f(U.px, tx * .014, ty * .008); gl.uniform1f(U.mixv, calm ? 1 : io(mixv)); gl.uniform1f(U.T, (now % 628318) / 1000); gl.uniform1f(U.wob, wob);
  gl.drawArrays(gl.TRIANGLES, 0, 3);
  if (FIRE && cur.i === 0 && !old && !calm && (alive || busy)) fire(now);
  const go = old && old.i === 0 && jets && air < jets.S; if (up || go) { air += Math.min(.1, (now - airAt) / 1000) * (scrollY > H * .03 ? 2.2 : 1); jets.draw(air, W / H, shape === 'p', (go ? 1 - mixv : 1) * Math.min(1, (air - air0) / .35)); } airAt = now;
  if (cur.i === 0 && !old) fly(now);
  if (!hero.classList.contains('drawn')) hero.classList.add('drawn');
  if (mixv >= 1) old = null;
  frame.last = busy || alive ? now : 0; frame.drew = now;
  if (busy || drift || old || alive || wob) kick();
}
function callJets() { if (jetsAsked || !gl) return; jetsAsked = true; const s = el('script'); s.src = hero.dataset.jets + '.js'; s.onload = () => cityJets(gl, hero.dataset.jets + '.webp', pic).then(j => { jets = j; if (cur && cur.i === 0) kick(); }).catch(() => {}); document.head.append(s); }
function fly(now) {
  if (!jets || tired || scale < .7 || flown > 2 || (pass && now - pass < 20000)) return;
  // the first pass is already in the picture when the page opens, so nobody scrolls past before the jets arrive
  air = air0 = flown ? 0 : shape === 'p' ? 2 : 1.55; airAt = pass = now; flown++; if (flown < 3) setTimeout(() => { if (cur && cur.i === 0) rouse(4000); }, 20100);
}
const kick = () => { if (!raf && seen && !document.hidden) raf = requestAnimationFrame(frame); };
function size() {
  const r = hero.getBoundingClientRect(); W = r.width; H = r.height; const s = W / H < .85 ? 'p' : 'l';
  const cap = (s === 'p' ? 1.3e6 : 2.4e6) * scale, dpr = Math.min(devicePixelRatio || 1, s === 'p' ? 2.5 : 2, Math.sqrt(cap / (W * H)));
  cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); if (gl) gl.viewport(0, 0, cv.width, cv.height);
  const turned = shape && s !== shape; shape = s; return turned;
}
// ---------- the words and the marks on the picture ----------
const usd = n => '$' + n.toLocaleString('en-US'), short = n => n >= 999500 ? '$' + String(Math.round(n / 1e4) / 100) + 'M' : '$' + Math.round(n / 1000) + 'K';
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
// where marks may stand: clear of the header, the words, the neighborhoods and the address box
function room(map) {
  const R = hero.getBoundingClientRect(), S = say.getBoundingClientRect(), slim = W < 900, foot = (slim ? $('#pick') : $('#ask')).getBoundingClientRect().top - R.top;
  if (map) return slim ? [26, Math.min(S.bottom - R.top + 22, foot - 200), W - 26, foot - 26] : [Math.max(W * .3, 420), 104, rail.getBoundingClientRect().left - R.left - 34, Math.max(foot - 24, 300)];
  // the words themselves, line by line, not the box around them
  const T = []; for (const n of say.querySelectorAll('h1,p,strong,span,a,button')) { if (n.hidden || n.closest('[hidden]') || !n.textContent || n.querySelector('strong,span')) continue; const g = document.createRange(); g.selectNodeContents(n); for (const q of g.getClientRects ? g.getClientRects() : [n.getBoundingClientRect()]) if (q.width) T.push([q.left - R.left - 10, q.top - R.top - 8, q.right - R.left + 10, q.bottom - R.top + 8]); }
  return { T, foot: foot - 14, right: slim ? W - 12 : rail.getBoundingClientRect().left - R.left - 6 };
}
const clear = (x, y, r) => x >= 12 && x <= r.right && y <= r.foot && y >= 96 && !r.T.some(t => x > t[0] - 8 && x < t[2] + 8 && y > t[1] - 8 && y < t[3] + 8);
const at = (f, x, y, n, p) => { const z = gl ? near1(n, p) : 1; return [(.5 + (x - .5) / z - f[0]) / f[2] * W, (.52 + (y - .52) / z - f[1]) / f[3] * H]; }; // a point of the picture on the screen
// a neighborhood is shown with as many of its homes as this screen can hold clear of the words: a gentler push in, or the picture a little to one side
function aim(e) {
  const v = D.views[e.i]; e.aim = null; if (v.box || !v.pins) return; const r = room(), P = v.pins[shape]; let best = -1, a = null;
  for (const [p, dx, dy] of aim.t) { e.aim = [p, dx, dy]; const f = fit(e), n = P.filter(q => clear(...at(f, q[1], q[2], q[3], p), r)).length - (1 - p) * .2 - (Math.abs(dx) + Math.abs(dy)) * 2; if (n > best) { best = n; a = e.aim; } }
  e.aim = a;
}
aim.t = []; for (const p of [1, .7, .4, .15, 0]) for (const dx of [0, .04, -.04, .08, -.08, .13, -.13]) for (const dy of [0, .04, -.04, .08, -.08]) aim.t.push([p, dx, dy]);
const many = (n, w) => n === 1 ? `1 ${w}` : `${n} ${w}s`;
function place(e) { // sales stand where the homes stand, and homes too close to tell apart share one mark that opens a list
  pinsEl.textContent = ''; const v = D.views[e.i], map = !!v.box, f = fit(e), R = hero.getBoundingClientRect(), p1 = (e.aim || [1])[0], to = (x, y, n) => at(f, x, y, n, p1);
  const c = v.c && v.c[shape]; const mark = c && shape === 'l' && W >= 900; ring.hidden = !mark; guide.toggleAttribute('hidden', !mark);
  if (mark) { const [x, y] = to(c[0], c[1], c[2]), b = rail.children[e.i], q = b.getBoundingClientRect(), y1 = q.top - R.top + q.height / 2, x1 = q.left - R.left - 6; const s = $('#guide path'); { s.setAttribute('d', `M${x1} ${y1}H${Math.max(x + 30, x1 - 70)}L${x} ${y}`); ring.style.transform = `translate(${x}px,${y}px)`; } }
  if (!v.pins) return;
  const slim = W < 900, size = n => map ? 11 + 2.1 * Math.sqrt(Math.min(n, 20)) : 15, lift = shape === 'p' ? 34 : 46, r = room(); let g = [];
  for (const p of v.pins[shape]) { let [x, y] = to(p[1], p[2], p[3]); if (map) { x = Math.min(W - 14, Math.max(14, x)); y = Math.min(r.foot, Math.max(76, y)); } else if (!clear(x, y, r)) continue; g.push({ x, y, k: [p[0]] }); }
  for (;;) { // join the two nearest marks until every one can be tapped by itself
    let best = map ? 2 : 0, i1 = -1, j1 = -1; for (let i = 0; i < g.length; i++) for (let j = i + 1; j < g.length; j++) { const d = Math.hypot(g[i].x - g[j].x, g[i].y - g[j].y) - size(g[i].k.length) - size(g[j].k.length); if (d < best) { best = d; i1 = i; j1 = j; } }
    if (i1 < 0) break; const a = g[i1], b = g[j1], n = a.k.length, m = b.k.length; a.x = (a.x * n + b.x * m) / (n + m); a.y = (a.y * n + b.y * m) / (n + m); a.k = a.k.concat(b.k).sort((q, w) => q - w); g.splice(j1, 1);
  }
  const lab = [], half = q => q.k.length > 1 ? 34 : 31, hits = (q, l) => { const a = [q.x - half(q) - 5, q.y - l - 34, q.x + half(q) + 5, q.y - l + 4]; return a[0] < 4 || a[2] > r.right + (slim ? 8 : 0) || a[1] < 78 || r.T.some(t => a[0] < t[2] && a[2] > t[0] && a[1] < t[3] && a[3] + l - 4 > t[1]) || lab.some(b => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1]) || g.some(o => o !== q && o.x > a[0] - 9 && o.x < a[2] + 9 && o.y > a[1] - 9 && o.y < a[3] + 9); };
  g.sort((a, b) => a.k[0] - b.k[0]);
  for (const q of g) {
    const n = q.k.length, s = D.sales[q.k[0]]; let b;
    if (map) { b = el('button', n > 1 ? 'spot' : 'spot one'); b.style.setProperty('--d', Math.round(2 * size(n)) + 'px'); b.append(el('i', '', n > 1 ? n : '')); }
    else { const l = [lift, lift + 30, lift - 16, lift + 60].find(l => !hits(q, l)); b = el('button', l ? 'pin' : 'pin dot'); if (l) lab.push([q.x - half(q) - 5, q.y - l - 34, q.x + half(q) + 5, q.y - l + 4]); b.style.setProperty('--h', (l || lift) + 'px'); b.append(el('i'), el('span', '', n > 1 ? many(n, 'sale') : short(s.p))); }
    b.type = 'button'; b.dataset.k = q.k; b.style.transform = `translate(${q.x}px,${q.y}px)`; b.setAttribute('aria-label', n > 1 ? `${many(n, 'sale')} by the Minchen Team here, see the list` : `${s.a}, sold for ${usd(s.p)} by the Minchen Team`); b.onclick = () => n > 1 ? homes(q.k, b) : sale(q.k[0], b); pinsEl.append(b);
  }
}
const pinOf = k => [...pinsEl.children].find(b => b.dataset.k.split(',').includes(String(k))), dim = () => pinsEl.querySelectorAll('.on').forEach(x => x.classList.remove('on'));
let from = null; // what opened the panel, so closing it goes back there
const shut = back => { card.hidden = panel.hidden = true; hero.classList.remove('listing', 'facts'); dim(); if (back) back.focus({ preventScroll: true }); };
function sale(k, b) {
  const s = D.sales[k]; shut(); if (b) b.classList.add('on'); card.textContent = '';
  if (s.t) { const i = el('img'); i.src = `${SALE}${s.t}.jpg`; i.alt = ''; i.width = 480; i.height = 320; card.append(i); }
  const d = el('div'); d.append(el('strong', '', usd(s.p)), el('span', '', s.a), el('small', '', 'Sold by the Minchen Team')); const x = el('button', 'x', 'Close'); x.type = 'button'; x.onclick = () => shut(b || $('#all')); card.append(d, x); card.hidden = false;
}
// a list of homes: a mark that stands for several, or everything sold in this view
function homes(ks, b) {
  shut(); from = b; panel.setAttribute('aria-label', 'Homes sold by the Minchen Team'); if (b) b.classList.add('on'); const v = D.views[want], every = ks.length === (v.ids || []).length, h = el('h2', '', every ? (v.box ? `${ks.length} San Francisco homes sold` : `${many(ks.length, 'home')} sold in ${v.n}`) : `${many(ks.length, 'sale')} here`), x = el('button', 'x', 'Close'), u = el('ul');
  x.type = 'button'; x.onclick = () => shut(b || $('#all')); h.tabIndex = -1;
  for (const k of ks) { const s = D.sales[k], li = el('li'), o = el('button'), t = el('span', 't'); o.type = 'button'; if (s.t) { const i = el('img'); i.loading = 'lazy'; i.decoding = 'async'; i.width = 480; i.height = 320; i.alt = ''; i.src = `${SALE}${s.t}.jpg`; t.append(i); } const d = el('span', 'd'); d.append(el('strong', '', usd(s.p)), el('span', '', s.a)); if (v.box) d.append(el('small', '', D.views[s.v].n)); o.append(t, d); o.onclick = () => { if (v.box) show(s.v, false, k); else sale(k, pinOf(k)); }; li.append(o); u.append(li); }
  panel.textContent = ''; const top = el('div', 'h'); top.append(h, x); panel.append(top, el('p', '', 'Sold by the Minchen Team at Compass'), u); panel.hidden = false; panel.scrollTop = 0; hero.classList.add('listing'); h.focus({ preventScroll: true });
}
// the public schools closest to the middle of a neighborhood, and its weather: the same facts, in the same order, everywhere
const out = (href, x) => { const a = el('a', '', x); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return a; };
function facts() {
  const v = D.views[want], f = v.info; if (!f) return; shut(); from = $('#facts'); panel.setAttribute('aria-label', `Schools and weather in ${v.n}`); panel.textContent = '';
  const top = el('div', 'h'), h = el('h2', '', 'Schools and weather'), x = el('button', 'x', 'Close'), p = (c, ...n) => { const e = el('p', c); e.append(...n); return e; }; h.tabIndex = -1; x.type = 'button'; x.onclick = () => shut(from); top.append(h, x);
  const u = el('ul', 'sch'); for (const [n, code, mi, gr, e, m] of f.schools) {
    const li = el('li'), t = p('n', e ? out(`https://www.caschooldashboard.org/reports/3868478${code}/2026`, n) : el('b', '', n), el('small', '', `${gr}, ${mi < .1 ? 'under 0.1' : mi} mi`)), r = p('r');
    if (e) for (const [s, c] of [['English', e], ['Math', m]]) { const q = el('span', '', `${s}: ${c}`); q.prepend(el('i', c)); r.append(q); } else r.append('Opened in August 2026, so no state rating yet');
    li.append(t, r); u.append(li);
  }
  const w = el('dl'), row = (a, b) => { const d = el('div'); d.append(el('dt', '', a), el('dd', '', b)); w.append(d); };
  row('Average summer high (Jun-Aug)', `${f.hi[0]}\u00b0F`); row('Average fall high (Sep-Oct)', `${f.hi[1]}\u00b0F`); row('Winter high / low (Dec-Feb)', `${f.hi[2]}\u00b0F / ${f.lo}\u00b0F`); row('Summer fog (Jun-Sep)', `about ${f.fog} hours a day`);
  panel.append(top, p('', v.n), el('h3', '', 'Closest public elementary schools'), p('', 'State ratings for 2026. The colors run from red (lowest) through orange, yellow and green to blue (highest), and count both this year\u2019s test results and the change from last year.'), u,
    p('note', 'Living nearby doesn\u2019t guarantee a seat. San Francisco Unified gives a tiebreaker at one school by address, and K-8 and language immersion schools have no attendance area. The district plans to move to neighborhood-based assignment for fall 2028. ', out('https://www.sfusd.edu/schools/enroll/apply', 'How enrollment works')),
    el('h3', '', 'Microclimate'), w, p('', `Across the neighborhoods on this map, summer fog runs from about ${lohi[0]} to ${lohi[1]} hours a day, counting low cloud, day and night. In general, summer afternoons are windier, when the sea breeze comes in, and hills shelter some blocks and not others. I haven\u2019t found measured wind averages by neighborhood, so visit a home in the afternoon and feel it for yourself.`),
    p('src', 'The three schools are the closest to the middle of the neighborhood in a straight line, chosen the same way everywhere. Charter and private schools aren\u2019t included. Ratings: ', out('https://www.caschooldashboard.org/reports/38684780000000/2026', 'California School Dashboard'), ', California Department of Education, released October 2026. Temperatures: 1991-2020 averages, ', out('https://prism.oregonstate.edu', 'PRISM Group, Oregon State University, prism.oregonstate.edu'), ', accessed December 24, 2026. Fog: June to September 1999-2009, read from a map by the ', out('https://www.usgs.gov/media/images/fog-and-low-cloud-cover-flcc-map-san-francisco-bay-area', 'U.S. Geological Survey'), '. A single block can differ.'));
  panel.hidden = false; panel.scrollTop = 0; hero.classList.add('listing', 'facts'); h.focus({ preventScroll: true });
}
const lohi = (a => [Math.min(...a), Math.max(...a)])(D.views.filter(v => v.info).map(v => v.info.fog));
function words(i) {
  const v = D.views[i]; say.classList.toggle('start', i === 0); hero.classList.toggle('at', i > 0); $('#name').textContent = v.h || v.n; $('#name').classList.toggle('long', v.n.length > 13);
  $('#intro').textContent = v.t || ''; const n = $('#sold'); n.textContent = ''; 
  const c = (v.ids || []).length; if (v.box) n.append(el('span', '', v.sum)); else if (c) n.append(el('strong', '', `${many(c, 'home')} sold here`), el('span', '', `by the Minchen Team${c > 1 ? ', up to' : ' for'} ${usd(D.sales[v.ids[0]].p)}`));
  const a = $('#all'); a.hidden = i && !c; a.textContent = !i ? `See all ${D.sales.length} homes on the map` : v.box ? 'See the full list' : c === 1 ? 'See the home' : c === 2 ? 'See both' : `See all ${c}`;
  $('#facts').hidden = !v.info; const g = $('#more'); g.hidden = !v.g; if (v.g) { const t = `${v.gn || v.n} guide`; g.href = v.g; g.textContent = W < 560 ? 'Guide' : t.length > 20 ? 'Neighborhood guide' : t; g.setAttribute('aria-label', t); }
  $('#go').textContent = i && !v.box ? 'What would mine bring?' : 'Get my free valuation'; $('#address').placeholder = i && !v.box && v.n.length < 15 && W > 480 ? `Your ${v.n} address` : W < 480 ? 'Your address' : 'Your home\'s address';
  $('#list').firstChild.textContent = i ? v.r || v.n : 'Pick a neighborhood'; [...rail.children].forEach((b, j) => b.setAttribute('aria-pressed', j === i));
}
const put = (e, k) => { place(e); const b = k !== undefined && !card.hidden && pinOf(k); if (b) b.classList.add('on'); };
async function show(i, first, k) { // k: a home to point out once its neighborhood is up
  let shown = false; want = i; shut(); words(i); pinsEl.textContent = ''; if (k !== undefined) sale(k); ring.hidden = true; guide.toggleAttribute('hidden', true); hero.classList.add('wait');
  if (!gl) return still(i, k); clearTimeout(show.t); show.t = setTimeout(() => { if (hero.classList.contains('wait')) hero.classList.add('late'); }, 350);
  try { const e = load(i); await e.ready; if (want !== i || e.shape !== shape) return; if (lost) return; shown = true; await upload(e); if (want !== i || !e.tex || e.shape !== shape) return; hero.classList.remove('wait', 'late'); aim(e); if (cur !== e) { old = first ? null : cur; cur = e; } e.start = performance.now(); frame.last = 0; liveTo = i ? 0 : e.start + 26000; kick(); setTimeout(() => { if (want === i && cur === e) put(e, k); }, calm ? 0 : first ? 1500 : 1100); if (i) soon(i); }
  catch (x) { hero.classList.remove('wait', 'late'); if (want === i && shown) { gl = null; still(i); } }
}
// without WebGL: the same pictures, laid over each other by the browser
function still(i, k) { const s = $('#still'), b = `${DIR}${shape}/${D.views[i].s}-`; hero.classList.remove('wait', 'late'); s.style.backgroundImage = `url(${b}b.webp),url(${b}a.webp)`; s.hidden = false; const m = new Image(); m.onload = () => { if (want !== i) return; const e = { i, w: m.naturalWidth, h: m.naturalHeight }; aim(e); const f = fit(e); s.style.backgroundSize = `${W / f[2]}px ${H / f[3]}px`; s.style.backgroundPosition = `${-f[0] / f[2] * W}px ${-f[1] / f[3] * H}px`; put(e, k); }; m.src = b + 'a.webp'; }

// on phones the arrows and a swipe go to the next neighborhood, so the next one is fetched ahead
const thrifty = (navigator.connection || {}).saveData, soon = i => { if (shape === 'p' && gl && !thrifty) setTimeout(() => { if (want === i) load(i % (D.views.length - 1) + 1); }, 1200); };
const sheet = open => { if (open) shut(); hero.classList.toggle('open', open); $('#list').setAttribute('aria-expanded', open); if (open) (rail.children[want] || rail.children[0]).focus({ preventScroll: true }); };
const step = d => { const n = D.views.length; show((want + d + n) % n); };
rail.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { const was = hero.classList.contains('open'); sheet(false); show([...rail.children].indexOf(b)); if (was) $('#list').focus({ preventScroll: true }); } });
$('#list').onclick = () => sheet(!hero.classList.contains('open')); $('#prev').onclick = () => step(-1); $('#next').onclick = () => step(1);
hero.addEventListener('click', e => { if (hero.classList.contains('open') && !e.target.closest('#rail,#pick')) sheet(false); });
$('#facts').onclick = facts; $('#all').onclick = () => want ? homes(D.views[want].ids) : show(1);
const mnav = document.querySelector('.mnav'); if (mnav) mnav.addEventListener('toggle', () => { if (mnav.open) hero.classList.remove('open'), $('#list').setAttribute('aria-expanded', false); });
{ let x0 = 0, y0 = 0, on = false; hero.addEventListener('touchstart', e => { on = e.touches.length === 1 && !e.target.closest('#rail,#ask,#sale,#homes'); x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; rouse(8000); }, { passive: true }); hero.addEventListener('touchend', e => { if (!on) return; on = false; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.8) step(dx < 0 ? 1 : -1); }, { passive: true }); }
if (hover) { let h; rail.addEventListener('pointerover', e => { const b = e.target.closest('button'); clearTimeout(h); if (b && gl) h = setTimeout(() => load([...rail.children].indexOf(b)), 90); }); hero.addEventListener('pointermove', e => { if (calm || !cur) return; const r = hero.getBoundingClientRect(); mx = e.clientX / W - .5; my = (e.clientY - r.top) / H - .5; rouse(9000); kick(); }); }
hero.addEventListener('keydown', e => { if (e.key === 'Escape') { if (hero.classList.contains('open')) { sheet(false); $('#list').focus(); return; } if (!panel.hidden || !card.hidden) { shut(pinsEl.querySelector('.on') || (hero.classList.contains('facts') ? from : $('#all'))); return; } } const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d || !e.target.closest('#rail')) return; e.preventDefault(); const n = (want + d + D.views.length) % D.views.length; rail.children[n].focus({ preventScroll: true }); show(n); });
new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; if (seen) { rouse(9000); kick(); } }).observe(hero);
let rs; const resized = () => { clearTimeout(rs); rs = setTimeout(() => { const w = W, h = H, r = hero.getBoundingClientRect(); if (Math.abs(r.width - w) < 1 && Math.abs(r.height - h) < 1) return; if (size()) return show(want, true); if (cur) { shut(); aim(cur); kick(); place(cur); } }, 120); };
addEventListener('resize', resized); document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; if (jets) jets.lost(); hero.classList.remove('drawn'); });
cv.addEventListener('webglcontextrestored', () => { lost = false; for (const e of cache.values()) e.tex = null; try { setup(); size(); show(want, true); } catch (x) { gl = null; still(want); } });
if (self.ResizeObserver) { const o = new ResizeObserver(() => hero.style.setProperty('--foot', hero.querySelector('.c-foot').offsetHeight + 'px')); o.observe(hero.querySelector('.c-foot')); }
size(); try { setup(); size(); callJets(); } catch (x) { gl = null; }
const h0 = byId[location.hash.slice(1)]; show(h0 || 0, true);
addEventListener('hashchange', () => { const i = byId[location.hash.slice(1)]; if (i !== undefined && i !== want) { hero.scrollIntoView(); show(i); } });
}
