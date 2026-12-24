// Jets in motion, on every day without a holiday look and in Fleet Week. ride.js loads this once the page has opened. Each jet
// scene is a short run of see-through pictures of the real 3D jets along their flight, placed where they belong in the view and
// moved smoothly between pictures. The two passes under the Golden Gate (by day at the top, by night at the end) also move with
// the scroll, so even a quick swipe sees them go by.
window.rideFleet = async ({ gl, make, texture, get, unpack, set, dir, jobs, dead }) => {
  const F = await get(dir + 'f.json', 'json'); if (dead()) return null;
  const SV = `precision highp float;attribute vec2 p;varying vec2 u;uniform vec4 box;uniform float flip;void main(){u=p*.5+.5;gl_Position=vec4(box.xy+p*box.zw*vec2(1.,flip),0.,1.);}`;
  const SF = `precision highp float;varying vec2 u;uniform sampler2D A;uniform vec4 ra;uniform vec2 oa;uniform float k,T,mir,soft;
vec4 s(sampler2D t,vec4 r,vec2 o,vec2 q){vec2 a=r.xy+vec2(q.x,1.-q.y)*r.zw;return vec4(texture2D(t,a).rgb,texture2D(t,a+o).r);}
void main(){vec2 q=u;if(mir>.5){q.x+=sin(q.y*46.+T*3.1)*.006+sin(q.y*21.-T*2.)*.006;}q=clamp(q,.004,.996);vec4 c=s(A,ra,oa,q);if(soft>0.)c*=smoothstep(0.,.13,u.x)*smoothstep(1.,.95,mir>.5?1.-u.y:u.y);if(mir>.5)c*=vec4(.62,.66,.74,.72)*.62*smoothstep(1.,.25,u.y);gl_FragColor=c*k;}`;
  const TV = `precision highp float;attribute vec2 p;varying vec2 u;uniform vec2 a,b;uniform vec2 n;uniform vec2 wd;void main(){u=vec2(p.x*.5+.5,p.y);vec2 c=mix(a,b,u.x);gl_Position=vec4(c+n*p.y*mix(wd.x,wd.y,sqrt(u.x)),0.,1.);}`;
  const TF = `precision highp float;varying vec2 u;uniform vec3 col;uniform float k,s0,len;float h(vec2 p){p=fract(p*vec2(123.34,345.45));p+=dot(p,p+34.345);return fract(p.x*p.y);}
float n(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(h(i),h(i+vec2(1,0)),f.x),mix(h(i+vec2(0,1)),h(i+1.),f.x),f.y);}
void main(){float x=s0-u.x*len,q=n(vec2(x*.16,u.y*1.6+3.))*.6+n(vec2(x*.45,u.y*3.+9.))*.4,e=1.-u.y*u.y;float a=e*e*(.55+.75*q)*smoothstep(0.,.015,u.x)*pow(1.-u.x,1.3)*.62*k;gl_FragColor=vec4(col*(.86+.2*u.y+.12*q)*a,a);}`;
  // Engine glow: a soft light round each engine, and its long reflection on the water.
  const GV = `precision highp float;attribute vec2 p;varying vec2 u;uniform vec4 box;void main(){u=p;gl_Position=vec4(box.xy+p*box.zw,0.,1.);}`;
  const GF = `precision highp float;varying vec2 u;uniform vec3 col;uniform float wet,T;void main(){float x=u.x;if(wet>.5)x+=sin(u.y*34.+T*4.)*.22+sin(u.y*13.-T*2.3)*.16;float d=length(vec2(x,u.y)),g=max(0.,1.-d);g=wet>.5?g*g*(.7+.3*sin(u.y*60.+T*6.)):g*g*g*.6+smoothstep(.2,.04,d);gl_FragColor=vec4(col*g,0.);}`;
  const spr = make(SV, SF), rib = make(TV, TF), glo = make(GV, GF), quad = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, quad); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
  // Pictures join the same careful queue as the ride's own, so they never cause a hitch.
  const pic = (name, grey) => { const o = { tex: null }; o.go = () => { if (o.asked) return; o.asked = 1; get(dir + name, 'blob').then(b => unpack(b, grey)).then(d => { if (dead()) return; d.tex = texture(grey ? gl.NEAREST : gl.LINEAR); d.fmt = grey ? gl.LUMINANCE : gl.RGBA; d.bytes = grey ? 1 : 4; gl.texImage2D(gl.TEXTURE_2D, 0, d.fmt, d.w, d.h, 0, d.fmt, gl.UNSIGNED_BYTE, null); d.row = 0; d.done = () => { o.tex = d.tex; }; jobs.push(d); }).catch(() => {}); }; return o; };
  const plate = pic(set + '.webp'), depth = pic(set + 'd.webp', true), run = {}; for (const k in F.runs) run[k] = { ...F.runs[k], pics: F.runs[k].sheets.map(n => pic(n)), t: -1, wait: 0.15 };
  for (const k in run) { const r = run[k], m = r.at && r.at[set]; if (!m) continue; const turn = v => [v[0] * m[3] + v[1] * m[4], v[1] * m[3] - v[0] * m[4], v[2]]; r.f = r.f.map(q => { const w = turn([q[0] - r.C[0], q[1] - r.C[1], q[2] - r.C[2]]); return [w[0] + m[0], w[1] + m[1], w[2] + m[2], ...q.slice(3)]; }); r.p0 = turn(r.p0.map((v, i) => v - r.C[i])).map((v, i) => v + m[i]); r.dir = turn(r.dir); r.tails = r.tails.map(turn); }
  const dot = (a, b, i) => a[0] * b[i] + a[1] * b[i + 1] + a[2] * b[i + 2], ready = r => r.pics.every(p => p.tex);
  const at = (R, fit, W) => { const q = [W[0] - R[0], W[1] - R[1], W[2] - R[2]], d = -dot(q, R, 9); return d < 6 ? null : [dot(q, R, 3) / (d * R[12]) / fit[0] * 2, dot(q, R, 6) / (d * R[13]) / fit[1] * 2, d]; };
  const attr = g => { gl.useProgram(g.p); gl.bindBuffer(gl.ARRAY_BUFFER, quad); for (let i = 0; i < 4; i++) gl.disableVertexAttribArray(i); const l = gl.getAttribLocation(g.p, 'p'); gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, 2, gl.FLOAT, false, 0, 0); };
  // one jet or formation at place s on its flight, moved sideways by off
  function sprite(r, s, off, R, fit, k, T, mir, to) {
    // the nearest picture, slid along the flight to exactly where the jet is now, so nothing is ever drawn double
    const S = r.s, last = S[S.length - 1]; if (!to && (s < S[0] || s > last)) return false; let i = 0; while (i < S.length - 1 && s > (S[i] + S[i + 1]) / 2) i++; const a = r.f[i], go = s - S[i];
    // a = [centre x y z, half width, half height in metres, distance, sheet, x, y, w, h in the sheet, alpha offset]
    const W = to ? to(a, go) : [a[0] + r.dir[0] * go + off[0], a[1] + r.dir[1] * go + off[1], a[2] + r.dir[2] * go + off[2]]; if (mir) W[2] = -W[2]; const c = at(R, fit, W); if (!c) return false; const hx = a[3] / c[2] / R[12] / fit[0] * 2, hy = a[4] / c[2] / R[13] / fit[1] * 2; if (c[0] - hx > 1 || c[0] + hx < -1 || c[1] - hy > 1 || c[1] + hy < -1) return false; if (k <= 0) return true;
    attr(spr); gl.uniform1i(spr.u('A'), 0); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, r.pics[a[6]].tex);
    gl.uniform4f(spr.u('box'), c[0], c[1], hx, hy); gl.uniform4fv(spr.u('ra'), a.slice(7, 11)); gl.uniform2f(spr.u('oa'), 0, a[11]);
    gl.uniform1f(spr.u('k'), to ? k : k * Math.min(1, (s - S[0]) / 60, (last - s) / 4 + (r.hard ? 1 : 0))); gl.uniform1f(spr.u('soft'), r.hard ? 1 : 0); gl.uniform1f(spr.u('T'), T); gl.uniform1f(spr.u('mir'), mir ? 1 : 0); gl.uniform1f(spr.u('flip'), mir ? -1 : 1); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4); return true;
  }
  function trails(r, s, R, fit, k, asp) {
    attr(rib); gl.uniform3fv(rib.u('col'), r.smoke); const f = r.dir, go = Math.max(0, s - r.s[0]), len = Math.min(230, go + 40); let i = 0; while (i < r.s.length - 2 && s > r.s[i + 1]) i++; 
    for (const q of r.tails) {
      const A = [r.p0[0] + f[0] * s + q[0], r.p0[1] + f[1] * s + q[1], r.p0[2] + f[2] * s + q[2]], B = [A[0] - f[0] * len, A[1] - f[1] * len, A[2] - f[2] * len], a = at(R, fit, A), b = at(R, fit, B); if (!a || !b) continue;
      let nx = -(b[1] - a[1]), ny = (b[0] - a[0]) * asp; const m = Math.hypot(nx, ny) || 1; nx /= m; ny /= m; const u = 2 / R[13] / fit[1];
      gl.uniform2f(rib.u('a'), a[0], a[1]); gl.uniform2f(rib.u('b'), b[0], b[1]); gl.uniform2f(rib.u('n'), nx / asp, ny); gl.uniform2f(rib.u('wd'), 0.55 / a[2] * u, 3.4 / b[2] * u); gl.uniform1f(rib.u('k'), k); gl.uniform1f(rib.u('s0'), s); gl.uniform1f(rib.u('len'), len); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
  }
  const has = k => !!document.querySelector(`[data-view=${k}]`), DAY = has('baybridge'), ON = { delta: has('skyline'), diamond: has('alcatraz'), night: has('goldengate') };
  if (DAY) { plate.go(); depth.go(); }
  // The first pass starts a moment's flight away instead of far out over the bay; later ones come in from further off.
  const NEAR = 20, FAR = -300, PAST = run.low.s[run.low.s.length - 1], mid = 658, lerp = (a, b, k) => a + (b - a) * k, clip = x => Math.min(1, Math.max(0, x));
  let seen = 0, ls = null, lowWait = 0, pass = -1, passed = false, rest = 0, lastY = 0, gone = 0, held = 0;
  const drawLow = (P, fit, k, clock) => { const r = run.low, J = [[-118, 24], [-56, -21], [0, 0]].map(([bk, sd]) => [ls + bk, [r.side[0] * sd, r.side[1] * sd, 0]]); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); for (const mir of [true, false]) for (const [q, o] of J) sprite(r, q, o, P, fit, k, clock, mir); gl.disable(gl.BLEND); };
  // near(k): how close the visitor is to that stop, 1 to 0. gap(k): where a clear stretch of the page is on the screen. y: how far the page has moved, in screens.
  const draw = ({ R, fit, asp, H, clock, dt, y, near, gap, film, moving, gg }) => {
    draw.full = draw.busy = false; const moved = Math.abs(y - lastY) > 0.0005, down = y > lastY + 0.0005; lastY = y;
    if (y > 0.05 || clock > 6) for (const k of ['delta', 'diamond', 'night']) if (run[k] && ON[k] && (moving || clock > 9)) run[k].pics.forEach(p => p.go());
    // The opening pass takes the most memory: hand it back once the visitor is well down the page, and unpack it again (no new download) if they return.
    if (y > 3) run.low.pics.forEach(p => { if (p.tex) { gl.deleteTexture(p.tex); p.tex = null; p.asked = 0; } }); else if (y < 2.4 && DAY) run.low.pics.forEach(p => p.go());
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    for (const k of ['delta', 'diamond']) {
      const r = run[k]; if (!r || !ready(r)) continue; const v = near(k), end = r.s[r.s.length - 1]; if (v <= 0) { r.t = -1; r.wait = 0.15; continue; }
      draw.busy = true;
      if (r.t < 0) { r.wait -= dt; if (r.wait > 0) continue; r.t = 0; r.from = r.s[0]; while (r.from < 0 && !sprite(r, r.from, [0, 0, 0], R, fit, 0, clock, false)) r.from += 12; r.from = Math.max(r.s[0], r.from - 30); } // start just outside the picture, not far away from it
      r.t += dt; const s = r.from + r.t * r.speed; if (s > end + 200) { r.t = -1; r.wait = 4; continue; }
      trails(r, s, R, fit, v, asp); sprite(r, s, [0, 0, 0], R, fit, v, clock, false);
    }
    gl.disable(gl.BLEND);
    night(R, fit, H, clock, dt, gap('goldengate'), gg, moved);
    // The day pass: the opening picture stays until the first clear stretch is well up the screen, then gives way to the Bay Bridge.
    if (!DAY) return;
    const [top, , top0] = gap('baybridge'), want = 1 - clip((top - 0.42) / 0.36), swipe = clip((top0 - top) / Math.max(0.25, top0 - 0.78));
    // While jets are in the air a swipe can't hurry the picture away: it waits up to a second for them to go by.
    const wait = want > gone && ls !== null && ls < 290 && held < 1.1 && seen > 0; if (wait) held += dt; else gone += Math.max(-dt / 0.4, Math.min(dt / 0.4, want - gone)); if (want < 0.05) held = 0;
    if (!plate.tex || !depth.tex || gone >= 1) { ls = null; lowWait = 0; return; }
    if (seen === 0 && swipe > 0.35) { gone = want; return; } // too late to change the picture under a moving visitor
    seen = Math.min(1, seen + dt / 0.6); const P = F.plate[set], k = seen * seen * (3 - 2 * seen) * (1 - gone); film(P, plate.tex, depth.tex, k); draw.full = k >= 1; draw.busy = true;
    if (!ready(run.low)) return;
    if (ls === null) { lowWait -= dt; if (swipe > 0.02 && down) lowWait = 0; if (lowWait > 0) return; ls = passed && swipe < 0.02 ? FAR : NEAR; passed = true; }
    const pull = swipe > 0.02 ? lerp(NEAR, 300, Math.pow(swipe, 0.8)) : -1e9, step = run.low.speed * dt; ls = Math.max(ls + step, Math.min(pull, ls + step * 2.4)); // the scroll carries the jets along, so a quick swipe still sees them pass
    if (ls > PAST + 130) { ls = null; lowWait = 6; return; }
    drawLow(P, fit, k, clock);
  };
  // The night pass: three jets overhead, away from the visitor, under the middle of the bridge and out to sea, engines lit.
  // The way is measured from the camera, so the jets stay ahead of it while the ride glides towards the bridge.
  function night(R, fit, H, T, dt, [top, bottom], gg, moved) {
    const r = run.night; if (!r || !gg) return; if (top > 1.15 || bottom < 0.02) { pass = -1; rest = 0.05; return; } if (!ready(r)) return;
    const tx = gg.o[0] + mid * Math.cos(gg.ang) - R[0], ty = gg.o[1] + mid * Math.sin(gg.ang) - R[1], D = Math.hypot(tx, ty), fx = tx / D, fy = ty / D;
    const way = clip((0.8 - top) / 1.05); // how far the clear stretch has come through
    if (pass < 0) { if (top > 0.82 || -(fx * R[9] + fy * R[10]) < 0.93) return; // not before the ride has turned to the bridge
      rest -= dt; if (rest > 0 || bottom < 0.55) return; pass = 0; }
    pass = Math.max(pass + dt / 7.2, moved ? Math.min(way * way * 0.9, pass + dt / 2.4) : 0); if (pass > 1.5) { pass = -1; rest = 7; return; }
    const S = r.s, s = S[0] + (D - S[0]) * Math.pow(pass, 2.9), fade = clip((1.5 - pass) / 0.3) * clip(pass / 0.02);
    draw.busy = true; const put = (a, go) => [R[0] + fy * a[0] + fx * (a[1] + go), R[1] - fx * a[0] + fy * (a[1] + go), a[2]];
    let i = 0; while (i < S.length - 1 && s > (S[i] + S[i + 1]) / 2) i++; const go = s - S[i];
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); sprite(r, s, null, R, fit, fade, T, false, put);
    attr(glo); gl.uniform1f(glo.u('T'), T); const u = 2 / R[13] / fit[1], u2 = 2 / R[12] / fit[0];
    for (const wet of [1, 0]) for (const [j, q] of r.noz.entries()) {
      const W = put([q[0], q[1] + S[i], q[2]], go), c = at(R, fit, wet ? [W[0], W[1], -W[2]] : W); if (!c) continue; const flick = 0.9 + 0.1 * Math.sin(T * 47 + j * 2) * Math.sin(T * 31 + j), size = Math.max((wet ? 3.2 : 5.2) / c[2] * u, (wet ? 0.012 : 0.022) * (1 - 0.4 * clip((s - 900) / 2600)));
      const g = fade * flick * (wet ? 0.5 : 0.62) * clip(s / 160); gl.uniform1f(glo.u('wet'), wet); gl.uniform3f(glo.u('col'), 1 * g, 0.5 * g, 0.2 * g); gl.uniform4f(glo.u('box'), c[0], c[1] - (wet ? size * 2.6 : 0), size * u2 / u * (wet ? 0.7 : 1), size * (wet ? 4 : 1)); gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
    }
    gl.disable(gl.BLEND);
  }
  return draw;
};
