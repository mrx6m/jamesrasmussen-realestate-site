// San Francisco's north waterfront at golden hour into night. three.js r170 with physical sky, reflective water and film post-processing.
// The city, bridges, Alcatraz and the boats are built in bay-world.js.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildWorld, SUN_AZ } from './bay-world.js';

const canvas = document.getElementById('scene');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = innerWidth < 760 || matchMedia('(pointer: coarse)').matches;
// The canvas is as tall as the largest viewport (see #scene in style.css), so a phone's address bar sliding away never resizes it.
let W = canvas.clientWidth || innerWidth, H = canvas.clientHeight || innerHeight;
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  document.documentElement.classList.add('no-webgl');
  throw e;
}
let DPR = Math.min(devicePixelRatio, mobile ? 1.75 : 1.5); // phones have small, very sharp screens, so they can carry more
// older laptops (few cores or little memory) get lighter settings from the start, chosen once here. iPhones report few
// cores but are quick, so phones go by memory alone.
const lowEnd = (!mobile && (navigator.hardwareConcurrency || 8) <= 4) || (navigator.deviceMemory || 8) <= 4;
renderer.setPixelRatio(DPR);
renderer.setSize(W, H, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.5;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xb98a7a, 0.0006);
const camera = new THREE.PerspectiveCamera(mobile ? 60 : 46, W / H, 1, 20000);

// ---------- small noise helpers (deterministic) ----------
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
function hash(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) {
  const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
  const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
  const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
function fbm(x, y, o = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }

// ---------- sky and environment light ----------
// Dec 17 (James: "still way too bright and washing out the website"): the sun disc is drawn smaller and far
// less intense than the stock sky shader (which paints it 19000x brighter than the sky), so it stops blowing
// out and blooming. Same sun position, no extra haze.
function softSun(s) {
  s.material.fragmentShader = s.material.fragmentShader
    .replace('vSunE * 19000.0 * Fex', 'vSunE * 2600.0 * Fex')
    .replace('sunAngularDiameterCos = 0.999956676946448443553574619906976478926848692873900859324', 'sunAngularDiameterCos = 0.99997');
  // The glow round the sun rolls off into gold instead of clipping to a white disc. After sunset the stock shader turns a
  // muddy brown, so it blends into a violet-blue dusk with a warm band where the sun went, then a deep blue night
  // (night goes 0 to 1 with the light of the ride).
  s.material.uniforms.night = { value: 0 };
  s.material.fragmentShader = 'uniform float night;\n' + s.material.fragmentShader.replace('gl_FragColor = vec4( retColor, 1.0 );', `
    float up01 = clamp( direction.y, 0.0, 1.0 ), low = exp( -up01 * 9.0 );
    float west = max( 0.0, dot( normalize( direction.xz + 1e-5 ), normalize( vSunDirection.xz ) ) );
    float lum = dot( retColor, vec3( 0.2126, 0.7152, 0.0722 ) );
    retColor *= mix( vec3( 1.0 ), vec3( 1.0, 0.84, 0.62 ), smoothstep( 0.5, 2.5, lum ) ) / ( 1.0 + 0.45 * max( 0.0, lum - 0.35 ) );
    vec3 blue = mix( vec3( 0.055, 0.085, 0.200 ), vec3( 0.240, 0.170, 0.270 ), low ) + vec3( 0.620, 0.230, 0.060 ) * pow( west, 2.5 ) * exp( -up01 * 9.0 );
    vec3 dark = mix( vec3( 0.010, 0.018, 0.046 ), vec3( 0.040, 0.056, 0.110 ), low ) + vec3( 0.150, 0.060, 0.022 ) * pow( west, 3.0 ) * exp( -up01 * 14.0 );
    gl_FragColor = vec4( mix( retColor, mix( blue, dark, smoothstep( 0.55, 1.0, night ) ), smoothstep( 0.0, 0.6, night ) ), 1.0 );`);
  s.material.needsUpdate = true;
  return s;
}
const sky = softSun(new Sky());
sky.scale.setScalar(9000);
const su = sky.material.uniforms;
su.turbidity.value = 4.0; // a little less haze for a deeper, clearer sky
su.rayleigh.value = 2.2;
su.mieCoefficient.value = 0.0032; // less glow around the sun and less bright sky along the horizon
su.mieDirectionalG.value = 0.88; // what glow is left stays close to the sun instead of spreading
scene.add(sky);
const sunVec = new THREE.Vector3();
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
const envSky = softSun(new Sky());
envSky.scale.setScalar(9000);
envScene.add(envSky);
// Environment lighting is baked once per degree of sun height and kept, so scrolling never stalls to rebuild it.
const envCache = new Map();
const envVec = new THREE.Vector3();
function envFor(bucket, azDeg) {
  if (!envCache.has(bucket)) {
    const eu = envSky.material.uniforms;
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) eu[k].value = su[k].value;
    eu.sunPosition.value.copy(envVec.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - bucket), THREE.MathUtils.degToRad(azDeg)));
    envCache.set(bucket, pmrem.fromScene(envScene).texture);
  }
  return envCache.get(bucket);
}
// Average brightness of the sky dome by sun height (from the sky shader, sampled every half degree from -5 to 5).
const LUM = [0.078, 0.078, 0.078, 0.078, 0.078, 0.078, 0.088, 0.12, 0.157, 0.194, 0.231, 0.269, 0.304, 0.337, 0.367, 0.395, 0.421, 0.444, 0.466, 0.487, 0.506];
function skyLum(e) { const x = Math.min(LUM.length - 1.001, Math.max(0, (e + 5) * 2)), i = Math.floor(x); return LUM[i] + (LUM[i + 1] - LUM[i]) * (x - i); }
function setSun(elevDeg, azDeg) {
  sunVec.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevDeg), THREE.MathUtils.degToRad(azDeg));
  su.sunPosition.value.copy(sunVec);
  const b = Math.round(elevDeg);
  scene.environment = envFor(b, azDeg);
  scene.environmentIntensity = skyLum(elevDeg) / skyLum(b); // the baked light changes once a degree; this keeps it from stepping
}

// stars for the night end of the scroll
const starGeo = new THREE.BufferGeometry();
const sp = [];
for (let i = 0; i < 2200; i++) {
  const th = rnd() * Math.PI * 2, ph = Math.acos(0.08 + rnd() * 0.9);
  sp.push(4000 * Math.sin(ph) * Math.cos(th), 4000 * Math.cos(ph), 4000 * Math.sin(ph) * Math.sin(th));
}
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
const starMat = new THREE.PointsMaterial({ color: 0xdfe8ff, size: 1.3, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);

const sunLight = new THREE.DirectionalLight(0xffb98a, 2.2);
scene.add(sunLight);
const hemi = new THREE.HemisphereLight(0x8fa6d8, 0x2a2026, 0.35);
scene.add(hemi);

// ---------- water with real reflections ----------
function waterNormals(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const waves = [];
  for (let i = 0; i < 18; i++) {
    const kx = Math.round((rnd() - 0.5) * 2 * (2 + i)), ky = Math.round((rnd() - 0.5) * 2 * (2 + i)) || 1;
    waves.push([kx, ky, 0.9 / (1 + i * 0.6), rnd() * 6.283]);
  }
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    let dx = 0, dy = 0;
    for (const [kx, ky, a, p] of waves) {
      const ph = 6.283 * (kx * x + ky * y) / size + p;
      const c = Math.cos(ph) * a * 6.283 / size;
      dx += c * kx; dy += c * ky;
    }
    const n = new THREE.Vector3(-dx * 28, -dy * 28, 1).normalize();
    const o = (y * size + x) * 4;
    data[o] = (n.x * 0.5 + 0.5) * 255; data[o + 1] = (n.y * 0.5 + 0.5) * 255; data[o + 2] = (n.z * 0.5 + 0.5) * 255; data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
const water = new Water(new THREE.PlaneGeometry(12000, 12000), {
  // sharper reflections on capable machines (James, Dec 17: the 3D looked pixelated)
  textureWidth: mobile ? 256 : lowEnd ? 512 : 1024, textureHeight: mobile ? 256 : lowEnd ? 512 : 1024,
  waterNormals: waterNormals(), sunDirection: new THREE.Vector3(), sunColor: 0xb3937a,
  waterColor: 0x0d2230, distortionScale: 2.6, fog: true
});
water.rotation.x = -Math.PI / 2;
water.material.uniforms.size.value = 3.0;
// the stock water adds a constant gray to its reflections, which glows at night; this lets it fade with the light
water.material.uniforms.lift = { value: 0.1 };
water.material.fragmentShader = 'uniform float lift;\n' + water.material.fragmentShader.replace('vec3( 0.1 ) + reflectionSample', 'vec3( lift ) + reflectionSample')
  .replace('vec3( 1.5, 1.0, 1.5 )', 'vec3( 0.8, 1.0, 0.8 )'); // calmer ripples, less blotchy up close
scene.add(water);


// ---------- the bay: city, bridges, Alcatraz, boats ----------
function canvasTex(w, h, draw, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy()); // crisper building faces at low angles
  return t;
}
// Holiday touches by the visitor's own date, so no extra deploy is needed: warm lights and a tree from Dec 1,
// New Year's fireworks over the bay from Dec 26 to Jan 2, nothing from Jan 3. The home page sets data-season
// (see build.mjs); ?season=xmas, newyear or off in the address overrides it for a look ahead.
function holidaySeason() {
  const set = document.documentElement.dataset.season;
  if (set !== undefined) return set || null;
  const d = new Date(), m = d.getMonth(), day = d.getDate();
  return m === 11 && day <= 25 ? 'xmas' : (m === 11 && day >= 26) || (m === 0 && day <= 2) ? 'newyear' : null;
}
const season = holidaySeason();
let world;
try {
  world = buildWorld({ THREE, scene, mobile, canvasTex, merge: mergeGeometries, season });
} catch (e) {
  document.documentElement.classList.add('no-webgl');
  throw e;
}
camera.layers.enable(world.DETAIL); // the water's reflection pass leaves this small detail out

// ---------- post-processing: bloom, filmic grade, grain, vignette ----------
const composerRT = new THREE.WebGLRenderTarget(Math.floor(W * DPR), Math.floor(H * DPR), { type: THREE.HalfFloatType, samples: mobile || lowEnd ? 0 : DPR > 1.25 ? 2 : 4 });
// (Dec 24, measured on a 2-core laptop: multisampling took half of every frame, 50 ms against 26 without it at the
// same sharpness, so older laptops use the edge smoothing pass alone and now hold about 60 frames a second.)
const composer = new EffectComposer(renderer, composerRT);
composer.setPixelRatio(DPR);
composer.setSize(W, H);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.55, 0.45, 0.9);
bloom.highPassUniforms.smoothWidth.value = 0.5; // the glow fades in softly, so the sun's haze has no visible edge in the sky
composer.addPass(bloom);
composer.addPass(new OutputPass());
// edge smoothing on top of the multisampling above (phones and older laptops rely on it alone), so towers, bridges and masts don't look jagged
const fxaa = new ShaderPass(FXAAShader);
const setAA = () => fxaa.material.uniforms.resolution.value.set(1 / (W * DPR), 1 / (H * DPR));
setAA();
composer.addPass(fxaa);
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vig: { value: 0.9 }, rich: { value: 0 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float time,vig,rich;varying vec2 vUv;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){vec2 d=vUv-0.5;float r=dot(d,d);
  vec3 c;c.r=texture2D(tDiffuse,vUv+d*0.0016).r;c.g=texture2D(tDiffuse,vUv).g;c.b=texture2D(tDiffuse,vUv-d*0.0016).b;
  float l=dot(c,vec3(0.299,0.587,0.114));c=mix(vec3(l),c,1.06+rich*0.16);
  c=clamp(c,0.0,1.0);c=mix(c,c*c*(3.0-2.0*c),rich*0.3);
  c=mix(c,c*vec3(1.03,1.0,0.96),0.6);
  c*=1.0-r*vig;
  c+=(h(gl_FragCoord.xy+fract(time)*vec2(37.0,91.0))-0.5)*0.014;
  gl_FragColor=vec4(c,1.0);}`
});
composer.addPass(grade);

// ---------- New Year's fireworks over the bay (Dec 26 to Jan 2 only) ----------
// One small pool of sparks animated in the shader from each burst's start time, so the cost is one draw call and a
// few attribute writes per burst. Champagne, gold and white, with the odd soft ice-blue shell. Fewer on phones and
// older laptops, none for visitors who ask for reduced motion.
let fireworks = null;
if (season === 'newyear' && !reduce) {
  const SLOTS = mobile ? 4 : lowEnd ? 5 : 7, P = mobile ? 48 : lowEnd ? 64 : 96, N = SLOTS * P, LIFE = 2.6;
  const g = new THREE.BufferGeometry();
  const aO = new Float32Array(N * 3), aV = new Float32Array(N * 3), aC = new Float32Array(N * 3), aS = new Float32Array(N).fill(-100);
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(N * 3), 3));
  g.setAttribute('aOrigin', new THREE.BufferAttribute(aO, 3));
  g.setAttribute('aVel', new THREE.BufferAttribute(aV, 3));
  g.setAttribute('aColor', new THREE.BufferAttribute(aC, 3));
  g.setAttribute('aStart', new THREE.BufferAttribute(aS, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uVis: { value: 0 }, uScale: { value: innerHeight * DPR / 2 } },
    vertexShader: `uniform float uTime,uScale;attribute vec3 aOrigin,aVel,aColor;attribute float aStart;varying vec3 vC;varying float vA;
    void main(){float age=uTime-aStart;float L=${LIFE.toFixed(1)};
    if(age<0.0||age>L){gl_Position=vec4(2.0,2.0,2.0,1.0);gl_PointSize=0.0;vA=0.0;return;}
    vec3 p=aOrigin+aVel*(1.0-exp(-1.5*age))/1.5+vec3(0.0,-1.6*age*age,0.0);
    vec4 mv=modelViewMatrix*vec4(p,1.0);gl_Position=projectionMatrix*mv;
    float f=age/L;vA=pow(1.0-f,1.5)*(0.75+0.25*sin(age*31.0+aStart*7.0))*(1.0+2.5*exp(-age*9.0));
    vC=aColor;gl_PointSize=clamp(2.4*uScale/-mv.z,1.5,9.0);}`,
    fragmentShader: `uniform float uVis;varying vec3 vC;varying float vA;
    void main(){float d=length(gl_PointCoord-0.5);float a=smoothstep(0.5,0.05,d);gl_FragColor=vec4(vC*a*vA*uVis,1.0);}`,
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  scene.add(pts);
  const palette = [[7, 5.4, 2.6], [8, 6.6, 4], [7.5, 7.5, 7.2], [6.5, 4.2, 1.6], [3.6, 5.4, 8]];
  const fwd = new THREE.Vector3(), right = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0);
  let next = 1, slot = 0;
  fireworks = {
    mat,
    update(t) {
      mat.uniforms.uTime.value = t;
      if (t < next) return;
      next = t + (level >= 2 ? 1.9 : 0.9) + Math.random() * 1.1;
      // a new shell somewhere over the water ahead of the camera, it stays where it burst as the camera glides on
      camera.getWorldDirection(fwd); fwd.y = 0; fwd.normalize(); right.crossVectors(fwd, up);
      const D = 260 + Math.random() * 180, side = (Math.random() - 0.5) * 300;
      const ox = camera.position.x + fwd.x * D + right.x * side, oz = camera.position.z + fwd.z * D + right.z * side;
      const oy = 55 + Math.random() * 55, sp = 18 + Math.random() * 10;
      const c = palette[Math.random() < 0.15 ? 4 : Math.floor(Math.random() * 4)];
      const c2 = Math.random() < 0.35 ? palette[2] : c;
      for (let i = 0; i < P; i++) {
        const k = slot * P + i, z = Math.random() * 2 - 1, a = Math.random() * Math.PI * 2, r = Math.sqrt(1 - z * z), v = sp * (0.85 + Math.random() * 0.15);
        aO.set([ox, oy, oz], k * 3);
        aV.set([r * Math.cos(a) * v, z * v * 0.9, r * Math.sin(a) * v], k * 3);
        aC.set(i & 1 ? c : c2, k * 3);
        aS[k] = t + Math.random() * 0.05;
      }
      slot = (slot + 1) % SLOTS;
      for (const n of ['aOrigin', 'aVel', 'aColor', 'aStart']) g.attributes[n].needsUpdate = true;
    }
  };
  addEventListener('resize', () => { mat.uniforms.uScale.value = innerHeight * DPR / 2; });
}

// ---------- the ride: one unbroken camera move driven by scroll ----------
// James, Dec 23: "nice and fluid", day to night in one smooth change, past the Bay Bridge, the skyline, Alcatraz,
// Ghirardelli with the Compass office, and the Golden Gate. Each row: [place on the ride 0-1, x, y, z, compass heading,
// pitch, zoom]. The first quarter is the opening he settled Dec 17 (same route, heading and sun). Smooth splines run
// through the rows, so speed and turning never jump. Keep turns gentle: the old route whipped round 150 degrees a screen
// between Alcatraz and Ghirardelli; this one stays under about 80. Rows are for laptops; phones adjust them with PHONE.
const ROUTE = [
  [0,1480,36,-175,222.9,-0.1,1],
  [0.09,1338,29.7,-34,225,-0.35,1],
  [0.18,1160,23.3,58,226.4,-0.4,1],
  [0.27,975,18.5,8,230.5,0.6,1],
  [0.345,800,16.5,-135,242,1,0.95],
  [0.415,630,15.5,-345,258,0.5,0.85],
  [0.475,470,15,-575,275,-0.1,0.7],
  [0.53,345,15,-690,282,-0.2,0.62],
  [0.585,262,15,-650,270,-0.1,0.7],
  [0.635,192,15.5,-505,241,0.2,0.84],
  [0.69,112,16,-345,206,0.6,0.8],
  [0.735,38,15.5,-272,185,0.9,0.72],
  [0.78,-14,15,-256,179,0.9,0.68],
  [0.825,-85,14.5,-254,189,0.7,0.82],
  [0.87,-210,14,-264,216,0.8,0.9],
  [0.915,-385,14,-275,249.5,1.2,0.86],
  [0.957,-600,14,-291,275,1.8,0.74],
  [1,-800,15,-302,281,2.2,0.7]
];
// A tall phone screen sees less to the side, so phones get their own aim and zoom along the same route:
// [place on the ride, turn added to the heading, zoom, shift east]. They start on the Bay Bridge and pan to the skyline,
// and stop further from the Golden Gate so both towers fit.
const PHONE = [[0, -14, 1, 0], [0.09, -13, 1, 0], [0.18, -8, 1, 0], [0.27, -1, 1, 0], [0.4, 0, 0.95, 0], [0.53, -1, 0.8, 0], [0.62, 0, 0.92, 0],
  [0.7, -6, 0.9, 0], [0.77, -4, 0.82, 0], [0.84, 0, 0.95, 0], [0.93, 0, 1, 60], [1, -4, 1, 180]];
// Where each view sits on the ride. The home page has a clear stretch (data-view) for each, with nothing over the picture.
const VIEWS = { baybridge: 0.075, skyline: 0.205, alcatraz: 0.535, ghirardelli: 0.762, goldengate: 0.955 };
const DUSK = [[0, 0], [0.3, 0], [0.42, 0.09], [0.54, 0.26], [0.64, 0.47], [0.765, 0.63], [0.93, 0.96], [1, 1]]; // how far into the night, along the ride
function spline(ts, vs) { // natural cubic spline
  const n = ts.length, m = new Array(n).fill(0), c = new Array(n).fill(0), d = new Array(n).fill(0);
  for (let i = 1; i < n - 1; i++) {
    const h0 = ts[i] - ts[i - 1], h1 = ts[i + 1] - ts[i], q = 2 * (h0 + h1) - h0 * c[i - 1];
    c[i] = h1 / q; d[i] = (6 * ((vs[i + 1] - vs[i]) / h1 - (vs[i] - vs[i - 1]) / h0) - h0 * d[i - 1]) / q;
  }
  for (let i = n - 2; i > 0; i--) m[i] = d[i] - c[i] * m[i + 1];
  return t => {
    let i = 0; while (i < n - 2 && t > ts[i + 1]) i++;
    const h = ts[i + 1] - ts[i], a = (ts[i + 1] - t) / h, b = 1 - a;
    return a * vs[i] + b * vs[i + 1] + ((a * a * a - a) * m[i] + (b * b * b - b) * m[i + 1]) * h * h / 6;
  };
}
function glide(xs, ys) { // smooth curve that never overshoots its points (monotone cubic)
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
const col = k => spline(ROUTE.map(p => p[0]), ROUTE.map(p => p[k]));
const [rx, ry, rz, rYaw, rPitch, rZoom] = [1, 2, 3, 4, 5, 6].map(col);
const [pYaw, pZoom, pShift] = [1, 2, 3].map(k => glide(PHONE.map(p => p[0]), PHONE.map(p => p[k]))), dusk = glide(DUSK.map(p => p[0]), DUSK.map(p => p[1]));
const BASE_FOV = camera.fov;
let target = 0, cur = 0, vel = 0, mx = 0, my = 0, sx = 0, sy = 0, along = () => 0;
// Ties the ride to the page: each view arrives as its clear stretch reaches the middle of the screen, whatever the screen size.
function layoutRide() {
  const max = document.documentElement.scrollHeight - innerHeight, xs = [0], ys = [0];
  for (const el of document.querySelectorAll('[data-view]')) {
    const at = VIEWS[el.dataset.view], b = el.getBoundingClientRect(), y = b.top + scrollY + b.height / 2 - innerHeight / 2;
    for (const [dy, dt] of [[-0.35, -0.018], [0.05, 0.018]]) { // a gentle slow-down while the view is clear, a touch early because the camera trails the scroll
      const x = y + dy * innerHeight, v = Math.min(0.999, at + dt);
      if (x > xs[xs.length - 1] + 40 && x < max - 40 && v > ys[ys.length - 1]) { xs.push(x); ys.push(v); }
    }
  }
  xs.push(Math.max(max, xs[xs.length - 1] + 1)); ys.push(1);
  along = xs.length > 2 ? glide(xs, ys) : y => (max > 0 ? Math.min(1, Math.max(0, y / max)) : 0);
}
function readScroll() { target = along(scrollY); }
addEventListener('scroll', readScroll, { passive: true });
addEventListener('pointermove', e => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
function relayout() { layoutRide(); readScroll(); }
new ResizeObserver(relayout).observe(document.body); // fonts, photos and opened questions change the page's height
addEventListener('resize', () => {
  relayout();
  const w = canvas.clientWidth, h = canvas.clientHeight;
  if (!w || !h || (w === W && h === H)) return;
  W = w; H = h;
  camera.aspect = W / H;
  camera.updateProjectionMatrix();
  renderer.setSize(W, H, false);
  composer.setSize(W, H);
  setAA();
  if (reduce) requestAnimationFrame(frame);
});
relayout();
cur = target;

const duskFog = new THREE.Color(0xc39282), nightFog = new THREE.Color(0x0f1626);
const look = new THREE.Vector3(), clock = new THREE.Clock();
// Automatic quality: if frames run slow for a couple of seconds, step down once at a time and never back up.
let level = 0, slow = 0, avg = 1 / 60, tick = 0, warm = 0;
const waterReflect = water.onBeforeRender;
water.onBeforeRender = function (...a) { if (!(level > 2 || (lowEnd && !mobile)) || (tick & 1) === 0) waterReflect.apply(this, a); };
function stepDown() {
  level++;
  // gentler steps (James, Dec 17: pixelated): the first step only trims resolution a little and drops 2 boats;
  // the picture never goes below one pixel per screen point until the last step
  // The glow stays on until the last step: it costs almost nothing, and losing it mid-ride changes the look.
  if (level === 1) DPR = Math.min(DPR, 1.2);
  if (level === 2) DPR = Math.min(DPR, 1.0);
  if (level === 3) { DPR = Math.min(DPR, 0.85); bloom.enabled = false; }
  world.setQuality?.(level);
  renderer.setPixelRatio(DPR); composer.setPixelRatio(DPR);
  renderer.setSize(W, H, false); composer.setSize(W, H);
  setAA();
  slow = 0;
}
// Older laptops (few cores or little memory) start one step down, so the first seconds are smooth too.
if (lowEnd) stepDown();
function frame() {
  if (!reduce) requestAnimationFrame(frame);
  const raw = clock.getDelta(), dt = Math.min(0.1, raw);
  tick++;
  // when nothing is moving on a slower machine, draw every other frame to keep the laptop cool
  if (level > 0 && Math.abs(target - cur) < 0.0004 && (tick & 1)) return;
  if (warm++ > 30 && !document.hidden) {
    const r = Math.min(raw, 0.25); // a tab switch is not a slow frame
    avg += (r - avg) * 0.05;
    slow = avg > 1 / 38 ? slow + r : 0;
    // changing quality takes a blink, so wait for a pause in the scrolling when there is one
    if (slow > 2 && level < 3 && (slow > 5 || Math.abs(target - cur) < 0.0004)) stepDown();
  }
  const t = reduce ? 0 : clock.elapsedTime;
  // frame-rate independent easing, so the glide feels the same at 60 Hz and 120 Hz
  // The camera follows the scroll like a heavy dolly: it eases into motion as well as out of it.
  if (reduce) cur = target;
  else { const w = 6.5, x = w * dt, e = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x), gap = cur - target, q = (vel + w * gap) * dt; vel = (vel - w * q) * e; cur = target + (gap + q) * e; }
  const k = 1 - Math.exp(-dt * 2.2);
  sx += (mx - sx) * k; sy += (my - sy) * k;
  const u = Math.min(0.9999, Math.max(0.0001, cur));
  const zoom = mobile ? pZoom(u) : rZoom(u);
  const yaw = THREE.MathUtils.degToRad(rYaw(u) + (mobile ? pYaw(u) : 0)), pitch = THREE.MathUtils.degToRad(rPitch(u));
  const side = (sx * 8 + Math.sin(t * 0.21) * 0.5) * zoom;
  camera.position.set(rx(u) + (mobile ? pShift(u) : 0) + side * Math.cos(yaw), ry(u) - sy * 3 * zoom + Math.sin(t * 0.33) * 0.3, rz(u) + side * Math.sin(yaw));
  look.set(Math.sin(yaw), Math.tan(pitch), -Math.cos(yaw)).add(camera.position);
  camera.lookAt(look);
  const fov = BASE_FOV * zoom;
  if (Math.abs(fov - camera.fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }

  // golden hour at the top of the page, blue hour and city lights by the end
  const n = dusk(u);
  // the opening shot looks into the low sun, so it gets less exposure and haze and a richer grade
  const o = 1 - THREE.MathUtils.smoothstep(cur, 0.0, 0.3);
  // A sunset all the way down the page (James, Dec 17: it read as the sun rising). The sun sits in the
  // west-southwest (SUN_AZ, about 242 degrees from north, where it sets over San Francisco in December),
  // starts a little higher and sinks the whole time; the light only ever dims, nothing brightens on the way down.
  const elev = 4.6 - 1.4 * THREE.MathUtils.smoothstep(cur, 0.0, 0.35) - n * 7.5;
  // Dec 17 (James): back to the low golden sun ahead of the camera in the opening. The side-lit, cooler test
  // version read as flatter and less real to him, so the opening keeps only the lighter exposure, haze and bloom trims.
  setSun(elev, SUN_AZ);
  sunLight.position.copy(sunVec).multiplyScalar(2000);
  sunLight.intensity = 2.4 * Math.max(0, 1 - n * 1.4) + 0.05;
  hemi.intensity = 0.35 - n * 0.2;
  water.material.uniforms.sunDirection.value.copy(sunVec).normalize();
  water.material.uniforms.time.value = t * 0.6;
  renderer.toneMappingExposure = 0.4 + n * 0.45; // lower and steady through the golden part; rises only as the sky goes dark, for the city lights
  scene.fog.color.copy(duskFog).lerp(nightFog, n);
  scene.fog.density = (0.00055 + n * 0.0001) * (1 - o * 0.35) * (0.4 + 0.6 * zoom);
  su.night.value = THREE.MathUtils.smoothstep(n, 0.3, 1);
  water.material.uniforms.lift.value = 0.1 - 0.085 * n;
  starMat.opacity = Math.max(0, n * 1.2 - 0.2);
  stars.position.copy(camera.position);
  // much less glow around the sun in daylight; bloom only comes up for the city lights at night
  bloom.strength = 0.22 + n * 0.73;
  bloom.threshold = 0.9 - n * 0.08;
  bloom.radius = 0.45 + n * 0.15; // back to the live site's wider glow at night, for the bridge lamps, traffic and city lights
  grade.uniforms.rich.value = o;
  world.update(t, n, dt);
  if (fireworks) {
    fireworks.mat.uniforms.uVis.value = 0.45 + 0.55 * THREE.MathUtils.smoothstep(n, 0.1, 0.5); // brightest once it's dark
    fireworks.update(t);
  }

  grade.uniforms.time.value = t % 100;
  composer.render();
}
frame();
// Get everything ready while the opening is on screen, so nothing stalls the ride later: the light for each sun height,
// one per frame, and the materials that start out of sight.
if (!reduce) setTimeout(() => {
  try { renderer.setRenderTarget(composer.renderTarget1); renderer.compileAsync(scene, camera).catch(() => {}); renderer.setRenderTarget(null); } catch (e) { /* only a warm-up */ }
  let b = 5;
  const bake = () => { if (b >= -5) { envFor(b--, SUN_AZ); setTimeout(bake, 90); } };
  bake();
}, 1200);
if (reduce) addEventListener('scroll', () => requestAnimationFrame(frame), { passive: true });
document.documentElement.classList.add('webgl-ready');
