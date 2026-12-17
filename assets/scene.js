// Bay at golden hour into night. three.js r170 with physical sky, reflective water and film post-processing.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { Water } from 'three/addons/objects/Water.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';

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
const DPR = Math.min(devicePixelRatio, mobile ? 1.25 : 1.6);
renderer.setPixelRatio(DPR);
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.5;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2(0xb98a7a, 0.0016);
const camera = new THREE.PerspectiveCamera(mobile ? 60 : 46, innerWidth / innerHeight, 0.5, 20000);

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
su.turbidity.value = 6;
su.rayleigh.value = 2.2;
su.mieCoefficient.value = 0.006;
su.mieDirectionalG.value = 0.86;
scene.add(sky);
const sunVec = new THREE.Vector3();
const pmrem = new THREE.PMREMGenerator(renderer);
const envScene = new THREE.Scene();
const envSky = new Sky();
envSky.scale.setScalar(9000);
envScene.add(envSky);
let envRT = null, lastEnvElev = 99;
function setSun(elevDeg, azDeg) {
  sunVec.setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - elevDeg), THREE.MathUtils.degToRad(azDeg));
  su.sunPosition.value.copy(sunVec);
  if (Math.abs(elevDeg - lastEnvElev) > 0.6) {
    lastEnvElev = elevDeg;
    const eu = envSky.material.uniforms;
    for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG']) eu[k].value = su[k].value;
    eu.sunPosition.value.copy(sunVec);
    if (envRT) envRT.dispose();
    envRT = pmrem.fromScene(envScene);
    scene.environment = envRT.texture;
  }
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
  textureWidth: mobile ? 512 : 1024, textureHeight: mobile ? 512 : 1024,
  waterNormals: waterNormals(), sunDirection: new THREE.Vector3(), sunColor: 0xffd2a8,
  waterColor: 0x0d2230, distortionScale: 2.6, fog: true
});
water.rotation.x = -Math.PI / 2;
water.material.uniforms.size.value = 1.6;
scene.add(water);

// ---------- headlands and hills (noise terrain) ----------
const rock = new THREE.Color(0x4a4036), grass = new THREE.Color(0x5b5a36), dry = new THREE.Color(0x8a7148), dark = new THREE.Color(0x26261f);
function hill(cx, cz, w, d, h, s, opts = {}) {
  const res = mobile ? 70 : 110;
  const g = new THREE.PlaneGeometry(w, d, res, res);
  g.rotateX(-Math.PI / 2);
  const pos = g.attributes.position, col = [];
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i);
    const r = Math.hypot(x / (w / 2), z / (d / 2));
    const fall = Math.max(0, 1 - r * r);
    const n = fbm(x * 0.012 + s, z * 0.012 - s, 6);
    const ridge = 1 - Math.abs(fbm(x * 0.02 + s * 2, z * 0.02, 4) * 2 - 1);
    const y = (fall * (0.55 + n * 0.9) + ridge * 0.18 * fall) * h - 6 * (1 - fall);
    pos.setY(i, y);
    const t = Math.min(1, Math.max(0, y / h));
    c.copy(rock).lerp(opts.green ? grass : dry, Math.min(1, t * 1.6)).lerp(dark, fbm(x * 0.05, z * 0.05, 3) * 0.55);
    col.push(c.r, c.g, c.b);
  }
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, envMapIntensity: 0.6 }));
  m.position.set(cx, 0, cz);
  scene.add(m);
  return m;
}
hill(260, -360, 420, 300, 95, 3.1, { green: true });   // headlands beyond the bridge
hill(470, -180, 360, 380, 120, 8.4, { green: true });
hill(-40, -760, 900, 360, 110, 1.7);                   // far ridge
hill(-640, -260, 520, 700, 150, 5.2);                  // hills behind the city
hill(-520, 260, 420, 380, 70, 9.9);

// ---------- suspension bridge with deck lights ----------
const bridgeMat = new THREE.MeshStandardMaterial({ color: 0xb2341f, roughness: 0.55, metalness: 0.35, envMapIntensity: 0.9 });
const bridge = new THREE.Group();
const BZ = -240, deckY = 22, towerH = 84, half = 300;
function box(w, h, d, x, y, z, mat = bridgeMat) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); bridge.add(m); return m; }
for (const tx of [-85, 85]) {
  for (const dz of [-5.5, 5.5]) {
    const leg = new THREE.Mesh(new THREE.CylinderGeometry(1.4, 2.1, towerH, 4, 1), bridgeMat);
    leg.rotation.y = Math.PI / 4; leg.position.set(tx, towerH / 2, BZ + dz); bridge.add(leg);
  }
  for (const y of [deckY + 8, 46, 62, towerH - 3]) box(2.4, 3.2, 12, tx, y, BZ);
  box(9, 6, 18, tx, 2, BZ, new THREE.MeshStandardMaterial({ color: 0x6d6a66, roughness: 0.9 }));
}
box(half * 2, 1.6, 12, 0, deckY, BZ);
box(half * 2, 3.2, 0.6, 0, deckY - 2, BZ - 6);
box(half * 2, 3.2, 0.6, 0, deckY - 2, BZ + 6);
const cableY = x => {
  const ax = Math.abs(x);
  if (ax <= 85) return deckY + 5 + (towerH - deckY - 5) * Math.pow(x / 85, 2);
  const k = (ax - 85) / (half - 85);
  return towerH - (towerH - deckY - 1) * k + Math.sin(k * Math.PI) * -5;
};
const hangers = [];
for (const dz of [-5.5, 5.5]) {
  const pts = [];
  for (let x = -half; x <= half; x += 4) {
    const y = cableY(x);
    pts.push(new THREE.Vector3(x, y, BZ + dz));
    if (x % 8 === 0 && y > deckY + 1.5) hangers.push(x, y, BZ + dz, x, deckY, BZ + dz);
  }
  bridge.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 220, 0.55, 8), bridgeMat));
}
const hg = new THREE.BufferGeometry();
hg.setAttribute('position', new THREE.Float32BufferAttribute(hangers, 3));
bridge.add(new THREE.LineSegments(hg, new THREE.LineBasicMaterial({ color: 0x8e2a1b, transparent: true, opacity: 0.8 })));
// warm sodium lights along the deck and red beacons on the towers
const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0) });
const lampWarm = new THREE.Color(9, 5.2, 2.2);
const lampGeo = new THREE.SphereGeometry(0.45, 6, 6);
const lamps = new THREE.InstancedMesh(lampGeo, lampMat, Math.floor(half * 2 / 12) * 2);
let li = 0;
const m4 = new THREE.Matrix4();
for (let x = -half + 6; x < half; x += 12) for (const dz of [-6.2, 6.2]) { m4.makeTranslation(x, deckY + 3, BZ + dz); lamps.setMatrixAt(li++, m4); }
lamps.count = li;
bridge.add(lamps);
const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 0.6, 0.3) });
for (const tx of [-85, 85]) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 8), beaconMat); b.position.set(tx, towerH + 1.3, BZ); bridge.add(b); }
scene.add(bridge);

// ---------- city skyline ----------
function windowsTex() {
  const W = 64, H = 256, data = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const cx = Math.floor(x / 4), cy = Math.floor(y / 6);
    const inWin = x % 4 !== 0 && y % 6 > 1;
    const lit = hash(cx, cy) < 0.42;
    const tint = hash(cy, cx + 9);
    const o = (y * W + x) * 4;
    if (inWin && lit) { data[o] = 255; data[o + 1] = tint < 0.8 ? 205 : 230; data[o + 2] = tint < 0.8 ? 140 : 255; }
    data[o + 3] = 255;
  }
  const t = new THREE.DataTexture(data, W, H, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace;
  t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}
const winTex = windowsTex();
const glass = new THREE.MeshStandardMaterial({ color: 0x59616d, roughness: 0.22, metalness: 0.75, emissive: 0xffd7a0, emissiveMap: winTex, emissiveIntensity: 0.15, envMapIntensity: 1.1 });
const stone = new THREE.MeshStandardMaterial({ color: 0xb8aa98, roughness: 0.8, metalness: 0.05, emissive: 0xffd7a0, emissiveMap: winTex, emissiveIntensity: 0.15 });
const ground = new THREE.Mesh(new THREE.BoxGeometry(340, 4, 360), new THREE.MeshStandardMaterial({ color: 0x2c2a29, roughness: 1 }));
ground.position.set(-300, 0, -120);
scene.add(ground);
const NB = mobile ? 150 : 240;
const towersA = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), glass, NB);
const towersB = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), stone, NB);
const q = new THREE.Quaternion(), sc = new THREE.Vector3(), pv = new THREE.Vector3();
let na = 0, nb = 0;
const tops = [];
for (let i = 0; i < NB * 1.6; i++) {
  const x = -150 - rnd() * 290, z = 30 - rnd() * 320;
  const near = Math.max(0, 1 - Math.hypot(x + 240, z + 130) / 170);
  const h = 8 + rnd() * 16 + near * near * near * 120 * (0.4 + rnd() * 0.6);
  sc.set(6 + rnd() * 9, h, 6 + rnd() * 9);
  pv.set(x, h / 2 + 2, z);
  q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), (rnd() - 0.5) * 0.15);
  m4.compose(pv, q, sc);
  if (h > 45 && na < NB) { towersA.setMatrixAt(na++, m4); if (h > 80) tops.push([x, h + 2, z]); }
  else if (nb < NB) towersB.setMatrixAt(nb++, m4);
}
towersA.count = na; towersB.count = nb;
scene.add(towersA, towersB);
const spire = new THREE.Mesh(new THREE.ConeGeometry(8, 110, 4), new THREE.MeshStandardMaterial({ color: 0xe8e2d8, roughness: 0.5, metalness: 0.2, emissive: 0xffd7a0, emissiveMap: winTex, emissiveIntensity: 0.1 }));
spire.position.set(-245, 57, -140);
scene.add(spire);
tops.push([-245, 113, -140]);
for (const [x, y, z] of tops) { const b = new THREE.Mesh(new THREE.SphereGeometry(0.7, 6, 6), beaconMat); b.position.set(x, y, z); scene.add(b); }
// street and shoreline lights as glowing points
const glowPts = [];
for (let i = 0; i < (mobile ? 900 : 1600); i++) glowPts.push(-140 - rnd() * 300, 3 + rnd() * 2, 40 - rnd() * 330);
for (let z = 40; z > -290; z -= 3) glowPts.push(-131 + rnd(), 3.2, z);
const glowGeo = new THREE.BufferGeometry();
glowGeo.setAttribute('position', new THREE.Float32BufferAttribute(glowPts, 3));
const glowMat = new THREE.PointsMaterial({ color: new THREE.Color(5, 3.2, 1.6), size: 1.1, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
scene.add(new THREE.Points(glowGeo, glowMat));

// ---------- modern waterfront homes with docks ----------
const shore = new THREE.Mesh(new THREE.BoxGeometry(70, 3, 230), new THREE.MeshStandardMaterial({ color: 0x3b3a33, roughness: 1 }));
shore.position.set(-130, 0, 25);
scene.add(shore);
const wall = new THREE.MeshStandardMaterial({ color: 0xece6dc, roughness: 0.65 });
const wallDark = new THREE.MeshStandardMaterial({ color: 0x2f2c29, roughness: 0.5, metalness: 0.3 });
const glassHouse = new THREE.MeshStandardMaterial({ color: 0x1a2229, roughness: 0.05, metalness: 0.9, emissive: new THREE.Color(0xffc488), emissiveIntensity: 0.05, envMapIntensity: 1.4 });
const wood = new THREE.MeshStandardMaterial({ color: 0x6a5040, roughness: 0.85 });
const lawn = new THREE.MeshStandardMaterial({ color: 0x3f4a2c, roughness: 1 });
const homeLights = [];
for (let i = 0; i < 9; i++) {
  const z = 110 - i * 24, w = 13 + rnd() * 5;
  const g = new THREE.Group();
  const lot = new THREE.Mesh(new THREE.BoxGeometry(24, 0.6, 20), lawn); lot.position.set(-6, 0.3, 0); g.add(lot);
  const a = new THREE.Mesh(new THREE.BoxGeometry(14, 5, w), i % 3 === 1 ? wallDark : wall); a.position.set(-8, 3.1, 0); g.add(a);
  const b = new THREE.Mesh(new THREE.BoxGeometry(10, 4.4, w * 0.75), wall); b.position.set(-5, 7.8, -w * 0.1); g.add(b);
  const roof = new THREE.Mesh(new THREE.BoxGeometry(12.5, 0.5, w * 0.95), wallDark); roof.position.set(-5, 10.2, -w * 0.1); g.add(roof);
  const gl1 = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.85, 3.8), glassHouse); gl1.rotation.y = Math.PI / 2; gl1.position.set(-0.95, 3.1, 0); g.add(gl1);
  const gl2 = new THREE.Mesh(new THREE.PlaneGeometry(w * 0.6, 3.2), glassHouse); gl2.rotation.y = Math.PI / 2; gl2.position.set(0.05, 7.8, -w * 0.1); g.add(gl2);
  const deck = new THREE.Mesh(new THREE.BoxGeometry(6, 0.4, w * 0.9), wood); deck.position.set(2, 0.8, 0); g.add(deck);
  g.position.set(-112, 1.5, z);
  scene.add(g);
  const dock = new THREE.Mesh(new THREE.BoxGeometry(26, 0.5, 2.6), wood); dock.position.set(-84, 1.3, z + 5); scene.add(dock);
  for (const px of [-95, -85, -74]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 4, 8), wood); p.position.set(px, 0, z + 6.5); scene.add(p); }
  homeLights.push(-72, 2.4, z + 5, -100, 2.4, z + 5);
}
const hl = new THREE.BufferGeometry();
hl.setAttribute('position', new THREE.Float32BufferAttribute(homeLights, 3));
const homeLightMat = new THREE.PointsMaterial({ color: new THREE.Color(6, 4, 2), size: 0.9, sizeAttenuation: true, transparent: true, opacity: 0, depthWrite: false });
scene.add(new THREE.Points(hl, homeLightMat));

// ---------- sailboats ----------
const hullMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.25, metalness: 0.1 });
const sailMat = new THREE.MeshStandardMaterial({ color: 0xf3eee4, roughness: 0.85, side: THREE.DoubleSide, transparent: true, opacity: 0.97 });
const mastLight = new THREE.MeshBasicMaterial({ color: new THREE.Color(8, 8, 7) });
function sailboat(scale) {
  const g = new THREE.Group();
  const hs = new THREE.Shape();
  hs.moveTo(-5, 0.5); hs.bezierCurveTo(-4.6, -1.2, 2, -1.6, 6.2, 0.6); hs.lineTo(-5, 0.6);
  const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(hs, { depth: 2.2, bevelEnabled: true, bevelThickness: 0.3, bevelSize: 0.3, bevelSegments: 3, curveSegments: 16 }), hullMat);
  hull.position.z = -1.1;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.11, 14, 8), hullMat); mast.position.set(0.5, 7.4, 0);
  const sm = new THREE.Shape(); sm.moveTo(0, 0); sm.quadraticCurveTo(-2.8, 6, 0, 12.8); sm.lineTo(-4.4, 0); sm.lineTo(0, 0);
  const main = new THREE.Mesh(new THREE.ShapeGeometry(sm, 12), sailMat); main.position.set(0.42, 1.2, 0.02);
  const sj = new THREE.Shape(); sj.moveTo(0, 0); sj.lineTo(0, 11.5); sj.quadraticCurveTo(3, 5, 5.2, 0); sj.lineTo(0, 0);
  const jib = new THREE.Mesh(new THREE.ShapeGeometry(sj, 12), sailMat); jib.position.set(0.65, 1.1, -0.03);
  const ml = new THREE.Mesh(new THREE.SphereGeometry(0.18, 6, 6), mastLight); ml.position.set(0.5, 14.5, 0);
  g.add(hull, mast, main, jib, ml);
  g.scale.setScalar(scale);
  scene.add(g);
  return g;
}
const boats = [
  { g: sailboat(1.1), cx: 40, cz: -110, r: 28, sp: 0.04, ph: 0 },
  { g: sailboat(0.9), cx: -10, cz: -160, r: 42, sp: -0.028, ph: 2 },
  { g: sailboat(1.0), cx: 30, cz: 10, r: 36, sp: 0.032, ph: 4 },
  { g: sailboat(0.8), cx: 140, cz: -60, r: 50, sp: 0.022, ph: 1 }
];

// ---------- post-processing: bloom, filmic grade, grain, vignette ----------
const composerRT = new THREE.WebGLRenderTarget(Math.floor(innerWidth * DPR), Math.floor(innerHeight * DPR), { type: THREE.HalfFloatType, samples: mobile ? 0 : 4 });
const composer = new EffectComposer(renderer, composerRT);
composer.setPixelRatio(DPR);
composer.setSize(innerWidth, innerHeight);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.55, 0.6, 0.82);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vig: { value: 0.9 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float time,vig;varying vec2 vUv;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){vec2 d=vUv-0.5;float r=dot(d,d);
  vec3 c;c.r=texture2D(tDiffuse,vUv+d*0.0016).r;c.g=texture2D(tDiffuse,vUv).g;c.b=texture2D(tDiffuse,vUv-d*0.0016).b;
  float l=dot(c,vec3(0.299,0.587,0.114));c=mix(vec3(l),c,1.06);
  c=mix(c,c*vec3(1.03,1.0,0.96),0.6);
  c*=1.0-r*vig;
  c+=(h(vUv*1000.0+time)-0.5)*0.028;
  gl_FragColor=vec4(c,1.0);}`
});
composer.addPass(grade);

// ---------- camera path driven by scroll ----------
const camPts = [[0, 10, 170], [-30, 7, 72], [-14, 52, -6], [24, 5, -66], [4, 14, -190], [34, 38, -320]].map(a => new THREE.Vector3(...a));
const lookPts = [[0, 26, -240], [-95, 8, 15], [-215, 30, -130], [40, 7, -115], [0, 48, -320], [-130, 24, -140]].map(a => new THREE.Vector3(...a));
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
function frame() {
  const dt = Math.min(0.1, clock.getDelta());
  const t = reduce ? 0 : clock.elapsedTime;
  // frame-rate independent easing, so the glide feels the same at 60 Hz and 120 Hz
  cur += (target - cur) * (reduce ? 1 : 1 - Math.exp(-dt * 2.6));
  const k = 1 - Math.exp(-dt * 2.2);
  sx += (mx - sx) * k; sy += (my - sy) * k;
  const u = Math.min(0.9999, Math.max(0.0001, cur));
  camCurve.getPointAt(u, pos);
  lookCurve.getPointAt(u, look);
  camera.position.set(pos.x + sx * 5 + Math.sin(t * 0.21) * 0.4, pos.y - sy * 2 + Math.sin(t * 0.33) * 0.25, pos.z);
  camera.lookAt(look);

  // golden hour at the top of the page, blue hour and city lights by the end
  const n = THREE.MathUtils.smoothstep(cur, 0.35, 0.9);
  const elev = 3.2 - n * 7.5;
  setSun(elev, 162);
  sunLight.position.copy(sunVec).multiplyScalar(800);
  sunLight.intensity = 2.4 * Math.max(0, 1 - n * 1.4) + 0.05;
  hemi.intensity = 0.35 - n * 0.2;
  water.material.uniforms.sunDirection.value.copy(sunVec).normalize();
  water.material.uniforms.time.value = t * 0.6;
  renderer.toneMappingExposure = 0.5 + n * 0.35;
  scene.fog.color.copy(duskFog).lerp(nightFog, n);
  scene.fog.density = 0.0016 + n * 0.0004;
  starMat.opacity = Math.max(0, n * 1.2 - 0.2);
  stars.position.copy(camera.position);
  const lit = 0.12 + n * 2.6;
  glass.emissiveIntensity = lit; stone.emissiveIntensity = lit * 0.8; spire.material.emissiveIntensity = lit * 0.6;
  glassHouse.emissiveIntensity = 0.05 + n * 1.6;
  lampMat.color.copy(lampWarm).multiplyScalar(0.15 + n * 0.85);
  glowMat.opacity = Math.min(1, n * 1.3);
  homeLightMat.opacity = Math.min(1, n * 1.5);
  mastLight.color.setScalar(n * 8);
  beaconMat.color.setRGB(Math.sin(t * 2.6) > -0.3 ? 14 : 0.4, 0.6, 0.3);
  bloom.strength = 0.45 + n * 0.5;

  for (const b of boats) {
    const a = b.ph + t * b.sp;
    b.g.position.set(b.cx + Math.cos(a) * b.r, 0.2 + Math.sin(t * 1.2 + b.ph) * 0.2, b.cz + Math.sin(a) * b.r);
    b.g.rotation.y = -a + (b.sp > 0 ? 0 : Math.PI);
    b.g.rotation.x = Math.sin(t * 0.8 + b.ph) * 0.04 + 0.1;
    b.g.rotation.z = Math.sin(t * 0.6 + b.ph) * 0.03;
  }
  grade.uniforms.time.value = t % 100;
  composer.render();
  if (!reduce) requestAnimationFrame(frame);
}
frame();
if (reduce) addEventListener('scroll', () => requestAnimationFrame(frame), { passive: true });
document.documentElement.classList.add('webgl-ready');
