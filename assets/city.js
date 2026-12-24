// The city explorer: one picture of San Francisco at dusk per neighborhood, relit in the browser.
// Each view is three small files: a = the city in the last daylight, b = its lights, m = which streets belong
// to the neighborhood, how far they are from its middle, and how near everything is.
// The opening is the skyline from the bay: the last light goes down, the lights come on, and the water keeps moving for a
// while. After that, and in every neighborhood, nothing is drawn while nothing moves.
{
const D = JSON.parse(document.getElementById('views').textContent), $ = s => document.querySelector(s);
const hero = $('#city'), cv = $('#view'), pinsEl = $('#pins'), rail = $('#rail'), say = $('#say'), card = $('#sale'), ring = $('#ring'), guide = $('#guide');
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
function fit(e) { // fill the screen, keep the horizon and the neighborhood in view
  const sa = W / H, pa = e.w / e.h, z = .97; let w = z, h = z; if (sa > pa) h = z * pa / sa; else w = z * sa / pa;
  const cx = shape === 'p' ? .5 : .5, top = sa > pa ? (1 - h) * .42 : (1 - h) / 2; return [cx - w / 2, top, w, h];
}
const ease = t => 1 - Math.pow(1 - Math.min(1, Math.max(0, t)), 3), io = t => { t = Math.min(1, Math.max(0, t)); return t * t * (3 - 2 * t); };
const stateOf = (e, now) => { const t = now - e.start, city = e.i === 0 ? 1 : 0; return [calm ? 1 : ease(t / (city ? 9000 : PUSH)) * (city ? .8 : 1) + (e === old ? .9 * io((now - cur.start) / FADE) : 0), calm ? 2 : city ? 1.5 * io((t - 900) / CITYLIT) : .02 + 1.45 * io((t - 180) / LIT), .55, city]; };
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
const usd = n => '$' + n.toLocaleString('en-US'), short = n => n >= 1e6 ? '$' + String(Math.round(n / 1e4) / 100) + 'M' : '$' + Math.round(n / 1000) + 'K';
const el = (t, c, x) => { const e = document.createElement(t); if (c) e.className = c; if (x != null) e.textContent = x; return e; };
function place(e) { // sales stand where the homes stand
  pinsEl.textContent = ''; card.hidden = true; const v = D.views[e.i], f = fit(e), taken = [], keep = say.getBoundingClientRect(), R = hero.getBoundingClientRect(), at = (x, y, n) => { const z = gl ? 1 - (.03 + .13 * n) : 1; return [(.5 + (x - .5) / z - f[0]) / f[2] * W, (.52 + (y - .52) / z - f[1]) / f[3] * H]; }; // n: how near, as in the shader
  const c = v.c && v.c[shape]; const mark = c && shape === 'l' && W >= 900; ring.hidden = !mark; guide.toggleAttribute('hidden', !mark);
  if (mark) { const [x, y] = at(c[0], c[1], c[2]), b = rail.children[e.i], q = b.getBoundingClientRect(), y1 = q.top - R.top + q.height / 2, x1 = q.left - R.left - 6; const s = $('#guide path'); { s.setAttribute('d', `M${x1} ${y1}H${Math.max(x + 30, x1 - 70)}L${x} ${y}`); ring.style.transform = `translate(${x}px,${y}px)`; } }
  const box = keep.right - R.left + 16, boty = keep.bottom - R.top + 10, ask = (W < 900 ? $('#pick') : $('#ask')).getBoundingClientRect().top - R.top - 14, right = W - (W < 900 ? 12 : 190);
  for (const p of v.pins ? v.pins[shape] : []) {
    const [x, y] = at(p[1], p[2], p[3]), s = D.sales[p[0]], lift = shape === 'p' ? 34 : 46; if (x < 14 || x > right || y > ask || y - lift < 90 || (x < box && y - lift < boty)) continue;
    const label = !taken.some(q => Math.abs(q[0] - x) < 76 && Math.abs(q[1] - y) < 38) && x > 38 && x < right - (W < 900 ? 26 : 40); if (label) taken.push([x, y]); else if (taken.some(q => Math.abs(q[0] - x) < 16 && Math.abs(q[1] - y) < 16)) continue;
    const b = el('button', label ? 'pin' : 'pin dot'); b.type = 'button'; b.style.transform = `translate(${x}px,${y}px)`; b.style.setProperty('--h', lift + 'px'); b.append(el('i'), el('span', '', short(s.p))); b.setAttribute('aria-label', `${s.a}, sold for ${usd(s.p)} by the Minchen Team`); b.onclick = () => sale(p[0], b); pinsEl.append(b); taken.push([x, y]);
  }
}
function sale(k, b) {
  const s = D.sales[k]; pinsEl.querySelectorAll('.on').forEach(x => x.classList.remove('on')); b.classList.add('on'); card.textContent = '';
  if (s.t) { const i = el('img'); i.src = `${SALE}${s.t}.jpg`; i.alt = ''; i.width = 480; i.height = 320; card.append(i); }
  const d = el('div'); d.append(el('strong', '', usd(s.p)), el('span', '', s.a), el('small', '', 'Sold by the Minchen Team')); const x = el('button', 'x', 'Close'); x.type = 'button'; x.onclick = () => { card.hidden = true; b.classList.remove('on'); b.focus(); }; card.append(d, x); card.hidden = false;
}
function words(i) {
  const v = D.views[i]; say.classList.toggle('start', i === 0); hero.classList.toggle('at', i > 0); $('#name').textContent = v.h || v.n; $('#name').classList.toggle('long', v.n.length > 13);
  $('#intro').textContent = v.t || ''; const n = $('#sold'); n.textContent = ''; 
  if (i && v.count) n.append(el('strong', '', v.count === 1 ? '1 home sold here' : `${v.count} homes sold here`), el('span', '', `by the Minchen Team, up to ${usd(v.max)}`));
  const g = $('#more'); g.hidden = !v.g; if (v.g) { g.href = v.g; g.textContent = `${v.n} guide`; }
  $('#go').textContent = i ? 'What would mine bring?' : 'Get my free valuation'; $('#address').placeholder = i && v.n.length < 15 && W > 480 ? `Your ${v.n} address` : W < 480 ? 'Your address' : 'Your home\'s address';
  $('#list').firstChild.textContent = i ? v.n : 'Pick a neighborhood'; [...rail.children].forEach((b, j) => b.setAttribute('aria-pressed', j === i));
}
async function show(i, first) {
  let shown = false; want = i; words(i); pinsEl.textContent = ''; card.hidden = true; ring.hidden = true; guide.toggleAttribute('hidden', true); hero.classList.add('wait');
  if (!gl) return still(i); clearTimeout(show.t); show.t = setTimeout(() => { if (hero.classList.contains('wait')) hero.classList.add('late'); }, 350);
  try { const e = load(i); await e.ready; if (want !== i || e.shape !== shape) return; if (lost) return; shown = true; await upload(e); if (want !== i || !e.tex || e.shape !== shape) return; hero.classList.remove('wait', 'late'); if (cur !== e) { old = first ? null : cur; cur = e; } e.start = performance.now(); frame.last = 0; liveTo = i ? 0 : e.start + 26000; kick(); setTimeout(() => { if (want === i && cur === e) place(e); }, calm ? 0 : first ? 1500 : 1100); if (i) soon(i); }
  catch (x) { hero.classList.remove('wait', 'late'); if (want === i && shown) { gl = null; still(i); } }
}
// without WebGL: the same pictures, laid over each other by the browser
function still(i) { const s = $('#still'), b = `${DIR}${shape}/${D.views[i].s}-`; hero.classList.remove('wait', 'late'); s.style.backgroundImage = `url(${b}b.webp),url(${b}a.webp)`; s.hidden = false; const m = new Image(); m.onload = () => { if (want === i) place({ i, w: m.naturalWidth, h: m.naturalHeight }); }; m.src = b + 'a.webp'; }

// on phones the arrows and a swipe go to the next neighborhood, so the next one is fetched ahead
const thrifty = (navigator.connection || {}).saveData, soon = i => { if (shape === 'p' && gl && !thrifty) setTimeout(() => { if (want === i) load(i % (D.views.length - 1) + 1); }, 1200); };
const sheet = open => { hero.classList.toggle('open', open); $('#list').setAttribute('aria-expanded', open); if (open) (rail.children[want] || rail.children[0]).focus({ preventScroll: true }); };
const step = d => { const n = D.views.length; show((want + d + n) % n); };
rail.addEventListener('click', e => { const b = e.target.closest('button'); if (b) { const was = hero.classList.contains('open'); sheet(false); show([...rail.children].indexOf(b)); if (was) $('#list').focus({ preventScroll: true }); } });
$('#list').onclick = () => sheet(!hero.classList.contains('open')); $('#prev').onclick = () => step(-1); $('#next').onclick = () => step(1);
hero.addEventListener('click', e => { if (hero.classList.contains('open') && !e.target.closest('#rail,#pick')) sheet(false); });
const mnav = document.querySelector('.mnav'); if (mnav) mnav.addEventListener('toggle', () => { if (mnav.open) hero.classList.remove('open'), $('#list').setAttribute('aria-expanded', false); });
{ let x0 = 0, y0 = 0, on = false; hero.addEventListener('touchstart', e => { on = e.touches.length === 1 && !e.target.closest('#rail,#ask,#sale'); x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; rouse(8000); }, { passive: true }); hero.addEventListener('touchend', e => { if (!on) return; on = false; const t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; if (Math.abs(dx) > 56 && Math.abs(dx) > Math.abs(dy) * 1.8) step(dx < 0 ? 1 : -1); }, { passive: true }); }
if (hover) { let h; rail.addEventListener('pointerover', e => { const b = e.target.closest('button'); clearTimeout(h); if (b && gl) h = setTimeout(() => load([...rail.children].indexOf(b)), 90); }); hero.addEventListener('pointermove', e => { if (calm || !cur) return; const r = hero.getBoundingClientRect(); mx = e.clientX / W - .5; my = (e.clientY - r.top) / H - .5; rouse(9000); kick(); }); }
hero.addEventListener('keydown', e => { if (e.key === 'Escape' && hero.classList.contains('open')) { sheet(false); $('#list').focus(); return; } const d = { ArrowDown: 1, ArrowRight: 1, ArrowUp: -1, ArrowLeft: -1 }[e.key]; if (!d || !e.target.closest('#rail')) return; e.preventDefault(); const n = (want + d + D.views.length) % D.views.length; rail.children[n].focus({ preventScroll: true }); show(n); });
new IntersectionObserver(es => { seen = es[es.length - 1].isIntersecting; if (seen) { rouse(9000); kick(); } }).observe(hero);
let rs; const resized = () => { clearTimeout(rs); rs = setTimeout(() => { const w = W, h = H, r = hero.getBoundingClientRect(); if (Math.abs(r.width - w) < 1 && Math.abs(r.height - h) < 1) return; if (size()) return show(want, true); if (cur) { kick(); place(cur); } }, 120); };
addEventListener('resize', resized); document.addEventListener('visibilitychange', () => { if (!document.hidden) kick(); });
cv.addEventListener('webglcontextlost', e => { e.preventDefault(); lost = true; if (jets) jets.lost(); hero.classList.remove('drawn'); });
cv.addEventListener('webglcontextrestored', () => { lost = false; for (const e of cache.values()) e.tex = null; try { setup(); size(); show(want, true); } catch (x) { gl = null; still(want); } });
if (self.ResizeObserver) { const o = new ResizeObserver(() => hero.style.setProperty('--foot', hero.querySelector('.c-foot').offsetHeight + 'px')); o.observe(hero.querySelector('.c-foot')); }
size(); try { setup(); size(); callJets(); } catch (x) { gl = null; }
const h0 = byId[location.hash.slice(1)]; show(h0 || 0, true);
addEventListener('hashchange', () => { const i = byId[location.hash.slice(1)]; if (i !== undefined && i !== want) { hero.scrollIntoView(); show(i); } });
}
