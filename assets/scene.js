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
  if (x > -192 && z < -68 && z > -152) continue; // keep the Ghirardelli Square block clear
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
  { g: sailboat(0.8), cx: 140, cz: -60, r: 50, sp: 0.022, ph: 1 },
  { g: sailboat(0.95), cx: 26, cz: 104, r: 18, sp: 0.03, ph: 3 },
  { g: sailboat(0.85), cx: -44, cz: -14, r: 14, sp: -0.035, ph: 5 },
  { g: sailboat(1.05), cx: 92, cz: -208, r: 30, sp: 0.026, ph: 0.6 },
  { g: sailboat(0.9), cx: -58, cz: -186, r: 24, sp: -0.03, ph: 2.6 }
];

// ---------- Ghirardelli Square: brick blocks, clock tower and the lit rooftop sign ----------
function canvasTex(w, h, draw, srgb = true) {
  const cv = document.createElement('canvas'); cv.width = w; cv.height = h;
  draw(cv.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(cv);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
const WIN = [];
const brickMap = canvasTex(256, 256, (c, w, h) => {
  c.fillStyle = '#7e3426'; c.fillRect(0, 0, w, h);
  for (let y = 0; y < h; y += 6) for (let x = (y / 6) % 2 ? -6 : 0; x < w; x += 14) {
    const v = hash(x, y); c.fillStyle = `rgb(${120 + v * 40 | 0},${46 + v * 18 | 0},${34 + v * 12 | 0})`; c.fillRect(x + 1, y + 1, 12, 4);
  }
  for (let r = 0; r < 4; r++) for (let k = 0; k < 5; k++) {
    const x = 14 + k * 48, y = 22 + r * 62, ww = 22, hh = 34;
    WIN.push([x, y, ww, hh, hash(r * 7 + k, 3) < 0.55]);
    c.fillStyle = '#d9cbb3'; c.beginPath(); c.moveTo(x - 3, y + hh + 3); c.lineTo(x - 3, y + 8); c.arc(x + ww / 2, y + 8, ww / 2 + 3, Math.PI, 0); c.lineTo(x + ww + 3, y + hh + 3); c.fill();
    c.fillStyle = '#231d1b'; c.beginPath(); c.moveTo(x, y + hh); c.lineTo(x, y + 8); c.arc(x + ww / 2, y + 8, ww / 2, Math.PI, 0); c.lineTo(x + ww, y + hh); c.fill();
  }
});
const brickGlow = canvasTex(256, 256, (c, w, h) => {
  c.fillStyle = '#000'; c.fillRect(0, 0, w, h);
  for (const [x, y, ww, hh, lit] of WIN) if (lit) {
    c.fillStyle = '#ffc77e'; c.beginPath(); c.moveTo(x, y + hh); c.lineTo(x, y + 8); c.arc(x + ww / 2, y + 8, ww / 2, Math.PI, 0); c.lineTo(x + ww, y + hh); c.fill();
  }
});
const ghiMats = [];
function brickBlock(parent, w, h, d, x, y, z) {
  const map = brickMap.clone(), em = brickGlow.clone();
  for (const t of [map, em]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.max(1, Math.round(d / 9)), Math.max(1, Math.round(h / 8))); t.needsUpdate = true; }
  const m = new THREE.MeshStandardMaterial({ map, emissiveMap: em, emissive: 0xffc77e, emissiveIntensity: 0.05, roughness: 0.88, metalness: 0, envMapIntensity: 0.5 });
  ghiMats.push(m);
  const b = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); b.position.set(x, y + h / 2, z); parent.add(b);
  const cap = new THREE.Mesh(new THREE.BoxGeometry(w + 0.6, 0.6, d + 0.6), new THREE.MeshStandardMaterial({ color: 0xcfc2ab, roughness: 0.8 }));
  cap.position.set(x, y + h + 0.3, z); parent.add(cap);
  return b;
}
const ghi = new THREE.Group();
const slate = new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.6, metalness: 0.3 });
const trim = new THREE.MeshStandardMaterial({ color: 0xd6c9b1, roughness: 0.75 });
brickBlock(ghi, 13, 15, 46, 0, 0, 0);          // waterfront block that carries the sign
brickBlock(ghi, 14, 19, 40, -17, 0, -4);       // taller block behind it
brickBlock(ghi, 12, 11, 16, -2, 0, 31);        // low block at the foot of the tower
brickBlock(ghi, 16, 13, 18, -16, 0, 30);
// clock tower
brickBlock(ghi, 8, 30, 8, -3, 0, 31);
const belfry = new THREE.Mesh(new THREE.BoxGeometry(8.8, 4.2, 8.8), trim); belfry.position.set(-3, 32.3, 31); ghi.add(belfry);
const roofT = new THREE.Mesh(new THREE.ConeGeometry(6.6, 9, 4), slate); roofT.rotation.y = Math.PI / 4; roofT.position.set(-3, 38.9, 31); ghi.add(roofT);
const spireT = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.25, 4, 6), slate); spireT.position.set(-3, 45.4, 31); ghi.add(spireT);
const clockTex = canvasTex(128, 128, (c, w) => {
  c.fillStyle = '#f2ead8'; c.beginPath(); c.arc(64, 64, 62, 0, 7); c.fill();
  c.strokeStyle = '#2a2420'; c.lineWidth = 5; c.stroke();
  c.lineWidth = 3; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.beginPath(); c.moveTo(64 + Math.cos(a) * 48, 64 + Math.sin(a) * 48); c.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56); c.stroke(); }
  c.lineWidth = 6; c.beginPath(); c.moveTo(64, 64); c.lineTo(64, 26); c.stroke();
  c.lineWidth = 4; c.beginPath(); c.moveTo(64, 64); c.lineTo(94, 72); c.stroke();
});
const clockMat = new THREE.MeshBasicMaterial({ map: clockTex, transparent: true, color: new THREE.Color(0.8, 0.8, 0.8) });
for (const [dx, dz, ry] of [[4.45, 0, Math.PI / 2], [0, 4.45, 0], [0, -4.45, Math.PI], [-4.45, 0, -Math.PI / 2]]) {
  const f = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32), clockMat); f.position.set(-3 + dx, 25.5, 31 + dz); f.rotation.y = ry; ghi.add(f);
}
// steel frame and the big white letters, facing the bay
const frameMat = new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.6, metalness: 0.6 });
const SY = 15.6;
for (let z = -21; z <= 21; z += 3.5) { const p = new THREE.Mesh(new THREE.BoxGeometry(0.25, 9, 0.25), frameMat); p.position.set(3.2, SY + 4.5, z); ghi.add(p); }
for (const y of [SY + 0.6, SY + 2.8]) { const r = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.25, 44), frameMat); r.position.set(3.2, y, 0); ghi.add(r); }
const signTex = canvasTex(1024, 160, (c, w, h) => {
  c.clearRect(0, 0, w, h);
  c.fillStyle = '#fff';
  c.font = 'bold 132px Georgia, "Times New Roman", serif';
  c.textAlign = 'center'; c.textBaseline = 'middle';
  if ('letterSpacing' in c) c.letterSpacing = '6px';
  c.fillText('GHIRARDELLI', w / 2, h / 2 + 6, w - 20);
});
const signMat = new THREE.MeshBasicMaterial({ map: signTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: new THREE.Color(1.2, 1.2, 1.2) });
const sign = new THREE.Mesh(new THREE.PlaneGeometry(42, 6.6), signMat);
sign.rotation.y = Math.PI / 2; sign.position.set(3.45, SY + 5.6, 0); ghi.add(sign);
// plaza lamps along the waterfront
const ghiLamps = [];
for (let z = -24; z <= 40; z += 4) ghiLamps.push(8.5, 3.4, z);
const glg = new THREE.BufferGeometry(); glg.setAttribute('position', new THREE.Float32BufferAttribute(ghiLamps, 3));
ghi.add(new THREE.Points(glg, homeLightMat));
const plaza = new THREE.Mesh(new THREE.BoxGeometry(22, 2.2, 78), new THREE.MeshStandardMaterial({ color: 0x5b554d, roughness: 0.95 }));
plaza.position.set(-1, 1.1, 8); ghi.add(plaza);
ghi.position.set(-152, 2, -112);
scene.add(ghi);

// ---------- luxury motor yacht ----------
const yWhite = new THREE.MeshPhysicalMaterial({ color: 0xf7f7f5, roughness: 0.18, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2 });
const yGlass = new THREE.MeshStandardMaterial({ color: 0x0c1117, roughness: 0.04, metalness: 0.95, emissive: 0xffd2a0, emissiveIntensity: 0.02, envMapIntensity: 1.6 });
const yTeak = new THREE.MeshStandardMaterial({ color: 0x9b7653, roughness: 0.7 });
const yNavy = new THREE.MeshStandardMaterial({ color: 0x14202e, roughness: 0.3, metalness: 0.2 });
function taper(geo, from, len, amt) {
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const x = p.getX(i); if (x > from) { const k = Math.min(1, (x - from) / len); p.setZ(i, p.getZ(i) * (1 - Math.pow(k, 1.7) * amt)); } }
  geo.computeVertexNormals();
  return geo;
}
function sideProfile(pts, depth, mat, bevel = 0.15) {
  const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (const [x, y] of pts.slice(1)) s.lineTo(x, y);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 12, steps: 1 });
  g.translate(0, 0, -depth / 2);
  return new THREE.Mesh(g, mat);
}
const yacht = new THREE.Group();
{
  const hs = new THREE.Shape();
  hs.moveTo(-15, 2.6); hs.lineTo(-15.2, 0.2); hs.quadraticCurveTo(-14.6, -1.3, -12, -1.4); hs.lineTo(7, -1.4);
  hs.quadraticCurveTo(13, -1.1, 16.2, 3.2); hs.lineTo(-15, 2.9);
  const hg = new THREE.ExtrudeGeometry(hs, { depth: 7, bevelEnabled: true, bevelThickness: 0.4, bevelSize: 0.4, bevelSegments: 3, curveSegments: 18, steps: 6 });
  hg.translate(0, 0, -3.5);
  const hull = new THREE.Mesh(taper(hg, 3, 13.5, 0.94), yWhite); yacht.add(hull);
  const boot = new THREE.Mesh(taper(new THREE.BoxGeometry(24, 0.5, 8.0).translate(-3, 0, 0), 3, 13.5, 0.94), yNavy); boot.position.y = 0.05; yacht.add(boot);
  const deck = new THREE.Mesh(taper(new THREE.BoxGeometry(29, 0.25, 7.2).translate(0.3, 0, 0), 3, 12.6, 0.92), yTeak); deck.position.y = 3.45; yacht.add(deck);
  for (const z of [-3.95, 3.95]) { const hw = new THREE.Mesh(new THREE.BoxGeometry(11, 0.55, 0.05), yGlass); hw.position.set(-3, 1.9, z); yacht.add(hw); }
  const d1 = sideProfile([[-11.5, 3.1], [-11.5, 5.6], [4.2, 5.6], [8.5, 3.1]], 6.2, yWhite); yacht.add(d1);
  const d2 = sideProfile([[-8.5, 5.6], [-8.5, 7.8], [1.2, 7.8], [4.8, 5.6]], 5.4, yWhite); yacht.add(d2);
  const d3 = sideProfile([[-6, 7.8], [-6, 9.2], [-0.6, 9.2], [1.6, 7.8]], 4.4, yWhite, 0.1); yacht.add(d3);
  const w1 = sideProfile([[-10.8, 3.9], [-10.8, 5.0], [5.4, 5.0], [7.1, 3.9]], 6.5, yGlass, 0); yacht.add(w1);
  const w2 = sideProfile([[-7.8, 6.2], [-7.8, 7.3], [1.8, 7.3], [3.7, 6.2]], 5.7, yGlass, 0); yacht.add(w2);
  const w3 = sideProfile([[-5.4, 8.25], [-5.4, 8.9], [-0.4, 8.9], [0.9, 8.25]], 4.65, yGlass, 0); yacht.add(w3);
  const arch = new THREE.Mesh(new THREE.BoxGeometry(1.2, 2.4, 3.6), yWhite); arch.position.set(-3.6, 10.4, 0); arch.rotation.z = 0.18; yacht.add(arch);
  for (const z of [-1.1, 1.1]) { const dome = new THREE.Mesh(new THREE.SphereGeometry(0.55, 14, 10), yWhite); dome.position.set(-3.9, 12.0, z); yacht.add(dome); }
  const swim = new THREE.Mesh(new THREE.BoxGeometry(2.2, 0.3, 6.6), yTeak); swim.position.set(-16.2, 0.55, 0); yacht.add(swim);
}
const yLights = [];
for (let x = -10; x <= 6; x += 2) yLights.push(x, 3.4, 3.4, x, 3.4, -3.4);
yLights.push(-3.6, 11.9, 0);
const ylg = new THREE.BufferGeometry(); ylg.setAttribute('position', new THREE.Float32BufferAttribute(yLights, 3));
yacht.add(new THREE.Points(ylg, homeLightMat));
// soft white wake trailing the stern
const wakeTex = canvasTex(128, 256, (c, w, h) => {
  const g = c.createLinearGradient(0, 0, 0, h); g.addColorStop(0, 'rgba(255,255,255,0.85)'); g.addColorStop(1, 'rgba(255,255,255,0)');
  c.fillStyle = g; c.beginPath(); c.moveTo(w * 0.32, 0); c.lineTo(w * 0.68, 0); c.lineTo(w, h); c.lineTo(0, h); c.fill();
  c.globalCompositeOperation = 'destination-out';
  for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(0,0,0,${hash(i, 1) * 0.6})`; c.fillRect(hash(i, 2) * w, hash(i, 3) * h, 3 + hash(i, 4) * 6, 2 + hash(i, 5) * 5); }
}, false);
const wake = new THREE.Mesh(new THREE.PlaneGeometry(9, 46), new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, depthWrite: false, opacity: 0.55, color: 0xdfe6ea }));
wake.rotation.x = -Math.PI / 2; wake.rotation.z = -Math.PI / 2; wake.position.set(-38, 0.12, 0);
yacht.add(wake);
yacht.scale.setScalar(0.8);
scene.add(yacht);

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

  // Ghirardelli sign and windows come up with the city lights; the yacht cruises a slow loop off the waterfront
  signMat.color.setScalar(1.1 + n * 5.5);
  clockMat.color.setScalar(0.8 + n * 1.6);
  for (const m of ghiMats) m.emissiveIntensity = 0.05 + n * 2.2;
  yGlass.emissiveIntensity = 0.02 + n * 1.4;
  {
    const a = 0.8 + t * 0.011;
    const vx = -Math.sin(a), vz = Math.cos(a);
    yacht.position.set(-30 + Math.cos(a) * 28, 0.15 + Math.sin(t * 0.9) * 0.08, -88 + Math.sin(a) * 28);
    yacht.rotation.set(Math.sin(t * 0.7) * 0.012, Math.atan2(-vz, vx), Math.sin(t * 0.55) * 0.015);
  }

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
