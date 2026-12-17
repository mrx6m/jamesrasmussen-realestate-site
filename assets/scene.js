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
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { buildWorld, CAMPATH, SUN_AZ } from './bay-world.js';

const canvas = document.getElementById('scene');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = innerWidth < 760 || matchMedia('(pointer: coarse)').matches;
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
} catch (e) {
  document.documentElement.classList.add('no-webgl');
  throw e;
}
let DPR = Math.min(devicePixelRatio, mobile ? 1.25 : 1.5);
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.5;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xb98a7a, 0.0006);
const camera = new THREE.PerspectiveCamera(mobile ? 60 : 46, innerWidth / innerHeight, 1, 20000);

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
const sky = new Sky();
sky.scale.setScalar(9000);
const su = sky.material.uniforms;
su.turbidity.value = 4.6; // a little less haze for a deeper, clearer sky
su.rayleigh.value = 2.2;
su.mieCoefficient.value = 0.0048;
su.mieDirectionalG.value = 0.86;
scene.add(sky);
const sunVec = new THREE.Vector3();
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
const envSky = new Sky();
envSky.scale.setScalar(9000);
envScene.add(envSky);
// Environment lighting is baked once per 2 degrees of sun height and kept, so scrolling never stalls to rebuild it.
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
function setSun(elevDeg, azDeg) {
  sunVec.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevDeg), THREE.MathUtils.degToRad(azDeg));
  su.sunPosition.value.copy(sunVec);
  scene.environment = envFor(Math.round(elevDeg / 2) * 2, azDeg);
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
  textureWidth: mobile ? 256 : 512, textureHeight: mobile ? 256 : 512,
  waterNormals: waterNormals(), sunDirection: new THREE.Vector3(), sunColor: 0xffd2a8,
  waterColor: 0x0d2230, distortionScale: 2.6, fog: true
});
water.rotation.x = -Math.PI / 2;
water.material.uniforms.size.value = 3.0;
scene.add(water);


// ---------- the bay: city, bridges, Alcatraz, boats ----------
function canvasTex(w, h, draw, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
let world;
try {
  world = buildWorld({ THREE, scene, mobile, canvasTex, merge: mergeGeometries });
} catch (e) {
  document.documentElement.classList.add('no-webgl');
  throw e;
}
camera.layers.enable(world.DETAIL); // the water's reflection pass leaves this small detail out

// ---------- post-processing: bloom, filmic grade, grain, vignette ----------
const composerRT = new THREE.WebGLRenderTarget(Math.floor(innerWidth * DPR), Math.floor(innerHeight * DPR), { type: THREE.HalfFloatType, samples: mobile || DPR >= 1.5 ? 0 : 2 });
const composer = new EffectComposer(renderer, composerRT);
composer.setPixelRatio(DPR);
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.55, 0.6, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());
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
  c+=(h(vUv*1000.0+time)-0.5)*0.028;
  gl_FragColor=vec4(c,1.0);}`
});
composer.addPass(grade);

// ---------- camera path driven by scroll ----------
const camPts = CAMPATH.cam.map(a => new THREE.Vector3(...a));
const lookPts = CAMPATH.look.map(a => new THREE.Vector3(...a));
const camCurve = new THREE.CatmullRomCurve3(camPts, false, 'centripetal');
const lookCurve = new THREE.CatmullRomCurve3(lookPts, false, 'centripetal');
let target = 0, cur = 0, mx = 0, my = 0, sx = 0, sy = 0;
function readScroll() {
  const max = document.documentElement.scrollHeight - innerHeight;
  target = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
}
addEventListener('scroll', readScroll, { passive: true });
addEventListener('pointermove', e => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false);
  composer.setSize(innerWidth, innerHeight);
  readScroll();
});
readScroll();
cur = target;

const duskFog = new THREE.Color(0xc39282), nightFog = new THREE.Color(0x141826);
const look = new THREE.Vector3(), pos = new THREE.Vector3(), clock = new THREE.Clock();
// Automatic quality: if frames run slow for a couple of seconds, step down once at a time and never back up.
let level = 0, slow = 0, avg = 1 / 60, tick = 0, warm = 0;
const waterReflect = water.onBeforeRender;
water.onBeforeRender = function (...a) { if (level < 3 || (tick & 1) === 0) waterReflect.apply(this, a); };
function stepDown() {
  level++;
  if (level === 1) DPR = Math.min(DPR, 1.1);
  if (level === 2) { DPR = Math.min(DPR, 0.85); bloom.enabled = false; }
  renderer.setPixelRatio(DPR); composer.setPixelRatio(DPR);
  renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight);
  slow = 0;
}
// Older laptops (few cores or little memory) start one step down, so the first seconds are smooth too.
if ((navigator.hardwareConcurrency || 8) <= 4 || (navigator.deviceMemory || 8) <= 4) stepDown();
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
    if (slow > 2 && level < 3) stepDown();
  }
  const t = reduce ? 0 : clock.elapsedTime;
  // frame-rate independent easing, so the glide feels the same at 60 Hz and 120 Hz
  cur += (target - cur) * (reduce ? 1 : 1 - Math.exp(-dt * 2.6));
  const k = 1 - Math.exp(-dt * 2.2);
  sx += (mx - sx) * k; sy += (my - sy) * k;
  const u = Math.min(0.9999, Math.max(0.0001, cur));
  // both curves are read at the same parameter, so each camera point keeps its own view target
  camCurve.getPoint(u, pos);
  lookCurve.getPoint(u, look);
  camera.position.set(pos.x + sx * 8 + Math.sin(t * 0.21) * 0.5, pos.y - sy * 3 + Math.sin(t * 0.33) * 0.3, pos.z);
  camera.lookAt(look);

  // golden hour at the top of the page, blue hour and city lights by the end
  const n = THREE.MathUtils.smoothstep(cur, 0.35, 0.9);
  // the opening shot looks into the low sun, so it gets less exposure and haze and a richer grade
  const o = 1 - THREE.MathUtils.smoothstep(cur, 0.0, 0.3);
  const elev = 3.2 - n * 7.5;
  setSun(elev, SUN_AZ);
  sunLight.position.copy(sunVec).multiplyScalar(2000);
  sunLight.intensity = 2.4 * Math.max(0, 1 - n * 1.4) + 0.05;
  hemi.intensity = 0.35 - n * 0.2;
  water.material.uniforms.sunDirection.value.copy(sunVec).normalize();
  water.material.uniforms.time.value = t * 0.6;
  renderer.toneMappingExposure = 0.5 + n * 0.35 - o * 0.1;
  scene.fog.color.copy(duskFog).lerp(nightFog, n);
  scene.fog.density = (0.00055 + n * 0.00025) * (1 - o * 0.35);
  starMat.opacity = Math.max(0, n * 1.2 - 0.2);
  stars.position.copy(camera.position);
  bloom.strength = 0.45 + n * 0.5 - o * 0.15;
  grade.uniforms.rich.value = o;
  world.update(t, n, dt);

  grade.uniforms.time.value = t % 100;
  composer.render();
}
frame();
if (reduce) addEventListener('scroll', () => requestAnimationFrame(frame), { passive: true });
document.documentElement.classList.add('webgl-ready');
