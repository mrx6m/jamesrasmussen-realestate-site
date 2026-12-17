import * as THREE from 'three';

const canvas = document.getElementById('scene');
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = innerWidth < 760;
let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: !mobile, powerPreference: 'high-performance' });
} catch (e) {
  document.documentElement.classList.add('no-webgl');
  throw e;
}
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75));
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;

const scene = new THREE.Scene();
scene.fog = new THREE.FogExp2('#c77a68', 0.0028);
const fogColor = scene.fog.color;
const camera = new THREE.PerspectiveCamera(mobile ? 68 : 55, innerWidth / innerHeight, 0.1, 2500);
const sunDir = new THREE.Vector3(0.08, 0.05, -1).normalize();

// ---------- sky ----------
const skyU = {
  top: { value: new THREE.Color('#13224a') }, mid: { value: new THREE.Color('#6a4f86') },
  horizon: { value: new THREE.Color('#ff9a5c') }, sunDir: { value: sunDir }, night: { value: 0 }
};
const sky = new THREE.Mesh(new THREE.SphereGeometry(1200, 32, 16), new THREE.ShaderMaterial({
  side: THREE.BackSide, depthWrite: false, fog: false, uniforms: skyU,
  vertexShader: 'varying vec3 vP;void main(){vP=normalize(position);gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `uniform vec3 top,mid,horizon,sunDir;uniform float night;varying vec3 vP;
  void main(){float h=max(vP.y,0.0);vec3 c=mix(horizon,mid,smoothstep(0.0,0.22,h));c=mix(c,top,smoothstep(0.18,0.75,h));
  float s=max(dot(vP,sunDir),0.0);c+=(vec3(1.0,0.55,0.25)*pow(s,30.0)*0.8+vec3(1.0,0.8,0.55)*pow(s,900.0)*4.0)*(1.0-night);
  c=mix(c,vec3(0.02,0.04,0.09)+horizon*0.08*(1.0-h),night*smoothstep(0.0,0.5,h+0.1));
  if(vP.y<0.0)c=horizon*0.5;gl_FragColor=vec4(c,1.0);}`
}));
sky.renderOrder = -1;
scene.add(sky);

// ---------- stars ----------
const starGeo = new THREE.BufferGeometry();
const sp = [];
for (let i = 0; i < 1400; i++) {
  const th = Math.random() * Math.PI * 2, ph = Math.acos(Math.random() * 0.92);
  sp.push(1100 * Math.sin(ph) * Math.cos(th), 1100 * Math.cos(ph), 1100 * Math.sin(ph) * Math.sin(th));
}
starGeo.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
const starMat = new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false });
const stars = new THREE.Points(starGeo, starMat);
scene.add(stars);

// ---------- light ----------
const hemi = new THREE.HemisphereLight('#9fb0e8', '#40263a', 1.1);
scene.add(hemi);
const sun = new THREE.DirectionalLight('#ffb07a', 2.4);
sun.position.copy(sunDir).multiplyScalar(500);
scene.add(sun);

// ---------- water ----------
const seg = mobile ? 140 : 260;
const waterGeo = new THREE.PlaneGeometry(2400, 2400, seg, seg);
waterGeo.rotateX(-Math.PI / 2);
const waterU = {
  t: { value: 0 }, sunDir: { value: sunDir }, deep: { value: new THREE.Color('#0c2236') },
  skyc: { value: new THREE.Color('#e88a63') }, fogColor: { value: fogColor }, fogDensity: { value: 0.0028 }, night: { value: 0 }
};
const water = new THREE.Mesh(waterGeo, new THREE.ShaderMaterial({
  uniforms: waterU,
  vertexShader: `uniform float t;varying vec3 vW;varying vec3 vN;
  float wv(vec2 p,vec2 d,float f,float a,float s){return sin(dot(p,d)*f+t*s)*a;}
  float H(vec2 p){return wv(p,vec2(1.0,0.2),0.06,0.55,1.1)+wv(p,vec2(-0.3,1.0),0.11,0.3,1.7)+wv(p,vec2(0.7,0.7),0.21,0.14,2.3)+wv(p,vec2(-0.8,0.4),0.37,0.07,3.1);}
  void main(){vec3 p=(modelMatrix*vec4(position,1.0)).xyz;float e=0.6;float h=H(p.xz);
  vN=normalize(vec3(H(p.xz-vec2(e,0.0))-H(p.xz+vec2(e,0.0)),2.0*e,H(p.xz-vec2(0.0,e))-H(p.xz+vec2(0.0,e))));
  p.y+=h;vW=p;gl_Position=projectionMatrix*viewMatrix*vec4(p,1.0);}`,
  fragmentShader: `uniform vec3 sunDir,deep,skyc,fogColor;uniform float fogDensity,night;varying vec3 vW;varying vec3 vN;
  void main(){vec3 v=normalize(cameraPosition-vW);vec3 n=normalize(vN);float fr=pow(1.0-max(dot(n,v),0.0),3.0);
  vec3 c=mix(deep,skyc,0.15+fr*0.75);vec3 r=reflect(-v,n);float s=max(dot(r,sunDir),0.0);
  c+=vec3(1.0,0.7,0.45)*(pow(s,180.0)*3.0+pow(s,18.0)*0.25)*(1.0-night);
  c=mix(c,c*0.35+vec3(0.0,0.02,0.05),night*0.8);
  float d=length(cameraPosition-vW);float f=1.0-exp(-fogDensity*fogDensity*d*d);gl_FragColor=vec4(mix(c,fogColor,f),1.0);}`
}));
scene.add(water);

// ---------- helpers ----------
const std = (color, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.05, flatShading: true, ...extra });
function hill(x, z, r, h, color = '#2b2340') {
  const m = new THREE.Mesh(new THREE.ConeGeometry(r, h, 7, 1), std(color));
  m.position.set(x, h / 2 - 2, z);
  m.rotation.y = Math.random() * 3;
  m.scale.z = 0.7 + Math.random() * 0.5;
  scene.add(m);
}
// Marin headlands (right of the bridge) and far ridges
[[190, -300, 90, 55], [290, -330, 120, 80], [140, -380, 80, 40], [380, -260, 110, 60], [60, -520, 140, 45], [-120, -560, 160, 50]].forEach(a => hill(...a));
// East side hills behind the city
[[-420, -60, 140, 70, '#30264a'], [-520, -220, 170, 90, '#30264a'], [-360, 120, 120, 45, '#30264a']].forEach(a => hill(...a));

// ---------- the bridge (a generic suspension bridge) ----------
const orange = std('#c4402f', { roughness: 0.55, emissive: '#3a0a05', emissiveIntensity: 0.4 });
const bridge = new THREE.Group();
const BZ = -230, deckY = 22, towerH = 80;
for (const tx of [-75, 75]) {
  for (const dz of [-5, 5]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(3.2, towerH, 3.2), orange);
    leg.position.set(tx, towerH / 2, BZ + dz);
    bridge.add(leg);
  }
  for (const y of [deckY + 6, 45, 62, towerH - 2]) {
    const beam = new THREE.Mesh(new THREE.BoxGeometry(2.6, 3, 10), orange);
    beam.position.set(tx, y, BZ);
    bridge.add(beam);
  }
  const lamp = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 8), new THREE.MeshBasicMaterial({ color: '#ff3b2f', fog: false }));
  lamp.position.set(tx, towerH + 1.2, BZ);
  lamp.userData.blink = true;
  bridge.add(lamp);
}
const deck = new THREE.Mesh(new THREE.BoxGeometry(520, 2.2, 11), orange);
deck.position.set(0, deckY, BZ);
bridge.add(deck);
const susp = [];
for (const dz of [-5, 5]) {
  const pts = [];
  for (let x = -260; x <= 260; x += 5) {
    let y;
    if (Math.abs(x) <= 75) y = deckY + 6 + (towerH - deckY - 6) * Math.pow(x / 75, 2);
    else { const k = (Math.abs(x) - 75) / 185; y = towerH - (towerH - deckY - 2) * k + Math.sin(k * Math.PI) * -4; }
    pts.push(new THREE.Vector3(x, y, BZ + dz));
    if (x % 10 === 0 && y > deckY + 2) susp.push(x, y, BZ + dz, x, deckY, BZ + dz);
  }
  const cable = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 160, 0.6, 6), orange);
  bridge.add(cable);
}
const suspGeo = new THREE.BufferGeometry();
suspGeo.setAttribute('position', new THREE.Float32BufferAttribute(susp, 3));
bridge.add(new THREE.LineSegments(suspGeo, new THREE.LineBasicMaterial({ color: '#b5402f' })));
scene.add(bridge);

// ---------- city skyline with lit windows ----------
function windowTexture() {
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const g = c.getContext('2d');
  g.fillStyle = '#000'; g.fillRect(0, 0, 64, 128);
  for (let y = 4; y < 128; y += 8) for (let x = 4; x < 64; x += 8) {
    if (Math.random() < 0.45) { g.fillStyle = Math.random() < 0.8 ? '#ffd9a0' : '#bfe0ff'; g.fillRect(x, y, 4, 4); }
  }
  const t = new THREE.CanvasTexture(c);
  t.magFilter = THREE.NearestFilter;
  return t;
}
const winTex = windowTexture();
const cityMat = new THREE.MeshStandardMaterial({ color: '#2e3550', roughness: 0.7, emissive: '#ffffff', emissiveMap: winTex, emissiveIntensity: 0.25 });
const land = new THREE.Mesh(new THREE.BoxGeometry(300, 4, 320), std('#231f33'));
land.position.set(-290, 0, -120);
scene.add(land);
const N = mobile ? 120 : 200;
const city = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), cityMat, N);
const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), s = new THREE.Vector3(), p = new THREE.Vector3();
for (let i = 0; i < N; i++) {
  const x = -170 - Math.random() * 230, z = -10 - Math.random() * 250;
  const near = Math.max(0, 1 - Math.hypot(x + 230, z + 140) / 160);
  const h = 6 + Math.random() * 18 + near * near * 70 * Math.random();
  s.set(5 + Math.random() * 7, h, 5 + Math.random() * 7);
  p.set(x, h / 2 + 2, z);
  m4.compose(p, q, s);
  city.setMatrixAt(i, m4);
}
scene.add(city);
const pyramid = new THREE.Mesh(new THREE.ConeGeometry(7, 95, 4), cityMat);
pyramid.position.set(-235, 49, -135);
scene.add(pyramid);

// ---------- waterfront homes with docks ----------
const shore = new THREE.Mesh(new THREE.BoxGeometry(60, 4, 200), std('#2c2a3a'));
shore.position.set(-125, 0, 20);
scene.add(shore);
const pastel = ['#e8d3b9', '#cfe0e8', '#f0c9b5', '#d9e5c9', '#efe4cf', '#c9cde8'];
const winMat = new THREE.MeshBasicMaterial({ color: '#ffd08a' });
const wood = std('#5b4636');
for (let i = 0; i < 9; i++) {
  const z = 95 - i * 21, w = 9 + Math.random() * 4, h = 7 + Math.random() * 5;
  const house = new THREE.Group();
  const body = new THREE.Mesh(new THREE.BoxGeometry(12, h, w), std(pastel[i % pastel.length]));
  body.position.y = h / 2;
  const roof = new THREE.Mesh(new THREE.ConeGeometry(Math.max(12, w) * 0.78, 5, 4), std('#4a3b4f'));
  roof.position.y = h + 2.4; roof.rotation.y = Math.PI / 4; roof.scale.set(1, 1, w / 12);
  house.add(body, roof);
  for (let k = 0; k < 2; k++) for (let j = -1; j <= 1; j += 2) {
    const win = new THREE.Mesh(new THREE.PlaneGeometry(2, 2.2), winMat);
    win.position.set(6.05, h * (0.35 + k * 0.35), j * w * 0.22);
    win.rotation.y = Math.PI / 2;
    house.add(win);
  }
  house.position.set(-110, 2, z);
  scene.add(house);
  const dock = new THREE.Mesh(new THREE.BoxGeometry(22, 0.6, 3), wood);
  dock.position.set(-85, 1.4, z + 4);
  scene.add(dock);
  for (const px of [-92, -80, -75]) {
    const pile = new THREE.Mesh(new THREE.CylinderGeometry(0.35, 0.35, 5, 6), wood);
    pile.position.set(px, 0.5, z + 5.6);
    scene.add(pile);
  }
}

// ---------- sailboats ----------
function sailboat(scale = 1, sailColor = '#f5efe4') {
  const g = new THREE.Group();
  const hs = new THREE.Shape();
  hs.moveTo(-5, 0); hs.quadraticCurveTo(-4, -1.6, 0, -1.7); hs.quadraticCurveTo(4.5, -1.5, 6, 0.4); hs.lineTo(-5, 0.4); hs.lineTo(-5, 0);
  const hull = new THREE.Mesh(new THREE.ExtrudeGeometry(hs, { depth: 2.6, bevelEnabled: false }), std('#f2f2f2', { roughness: 0.4 }));
  hull.position.z = -1.3;
  const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 13, 6), std('#ddd'));
  mast.position.set(0.5, 6.8, 0);
  const sm = new THREE.Shape(); sm.moveTo(0, 0); sm.lineTo(0, 12); sm.lineTo(-4.6, 0); sm.lineTo(0, 0);
  const main = new THREE.Mesh(new THREE.ShapeGeometry(sm), new THREE.MeshStandardMaterial({ color: sailColor, side: THREE.DoubleSide, roughness: 0.9 }));
  main.position.set(0.45, 0.8, 0.02);
  const sj = new THREE.Shape(); sj.moveTo(0, 0); sj.lineTo(0, 11); sj.lineTo(5, 0); sj.lineTo(0, 0);
  const jib = new THREE.Mesh(new THREE.ShapeGeometry(sj), main.material);
  jib.position.set(0.6, 0.9, -0.02);
  g.add(hull, mast, main, jib);
  g.scale.setScalar(scale);
  scene.add(g);
  return g;
}
const boats = [
  { g: sailboat(1.1), cx: 40, cz: -105, r: 26, sp: 0.045, ph: 0 },
  { g: sailboat(0.9, '#ffe3cf'), cx: -10, cz: -150, r: 40, sp: -0.03, ph: 2 },
  { g: sailboat(1.0), cx: 30, cz: 10, r: 35, sp: 0.035, ph: 4 }
];

// ---------- camera path ----------
const camPts = [
  [0, 9, 165], [-28, 7, 70], [-15, 48, -10], [22, 5, -62], [2, 13, -185], [30, 34, -310]
].map(a => new THREE.Vector3(...a));
const lookPts = [
  [0, 22, -230], [-90, 7, 15], [-210, 22, -130], [40, 6, -112], [0, 45, -300], [-120, 18, -140]
].map(a => new THREE.Vector3(...a));
const camCurve = new THREE.CatmullRomCurve3(camPts, false, 'centripetal');
const lookCurve = new THREE.CatmullRomCurve3(lookPts, false, 'centripetal');

let target = 0, cur = 0, mx = 0, my = 0;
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
  readScroll();
});
readScroll();
cur = target;

const dusk = { top: new THREE.Color('#13224a'), mid: new THREE.Color('#6a4f86'), hor: new THREE.Color('#ff9a5c'), fog: new THREE.Color('#c77a68') };
const nightC = { top: new THREE.Color('#040814'), mid: new THREE.Color('#141c3a'), hor: new THREE.Color('#3b2f55'), fog: new THREE.Color('#1a1b2e') };
const look = new THREE.Vector3(), pos = new THREE.Vector3(), clock = new THREE.Clock();

function frame() {
  const t = reduce ? 0 : clock.getElapsedTime();
  cur += (target - cur) * (reduce ? 1 : 0.055);
  const u = Math.min(0.9999, Math.max(0.0001, cur));
  camCurve.getPointAt(u, pos);
  lookCurve.getPointAt(u, look);
  camera.position.set(pos.x + mx * 4, pos.y - my * 2, pos.z);
  camera.lookAt(look);
  sky.position.copy(camera.position);
  stars.position.copy(camera.position);

  const n = THREE.MathUtils.smoothstep(cur, 0.45, 0.95);
  skyU.night.value = n;
  skyU.top.value.copy(dusk.top).lerp(nightC.top, n);
  skyU.mid.value.copy(dusk.mid).lerp(nightC.mid, n);
  skyU.horizon.value.copy(dusk.hor).lerp(nightC.hor, n);
  fogColor.copy(dusk.fog).lerp(nightC.fog, n);
  waterU.skyc.value.copy(dusk.hor).lerp(nightC.mid, n);
  waterU.night.value = n;
  waterU.t.value = t;
  starMat.opacity = n;
  sun.intensity = 2.4 * (1 - n) + 0.2;
  hemi.intensity = 1.1 - n * 0.7;
  cityMat.emissiveIntensity = 0.25 + n * 1.3;

  for (const b of boats) {
    const a = b.ph + t * b.sp;
    b.g.position.set(b.cx + Math.cos(a) * b.r, 0.3 + Math.sin(t * 1.3 + b.ph) * 0.25, b.cz + Math.sin(a) * b.r);
    b.g.rotation.y = -a + (b.sp > 0 ? 0 : Math.PI);
    b.g.rotation.x = Math.sin(t * 0.9 + b.ph) * 0.05 + 0.12;
  }
  bridge.children.forEach(c => { if (c.userData.blink) c.visible = Math.sin(t * 3) > -0.2; });
  renderer.render(scene, camera);
  if (!reduce) requestAnimationFrame(frame);
}
frame();
if (reduce) addEventListener('scroll', () => requestAnimationFrame(frame), { passive: true });
document.documentElement.classList.add('webgl-ready');
