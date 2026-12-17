// Google Photorealistic 3D Tiles of San Francisco, flown by scroll from golden hour into blue hour.
// Runs only when config.json has googleMapsKey. If the tiles fail to load, the original scene takes over.
// Google's rules: show "Google Maps" (or the logo) plus the data credits for what is on screen; no caching.
import * as THREE from 'three';
import { Sky } from 'three/addons/objects/Sky.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { TilesRenderer } from 'https://cdn.jsdelivr.net/npm/3d-tiles-renderer@0.5.5/build/index.three.js';
import { GoogleCloudAuthPlugin, ReorientationPlugin, GLTFExtensionsPlugin, TileCompressionPlugin, TilesFadePlugin } from 'https://cdn.jsdelivr.net/npm/3d-tiles-renderer@0.5.5/build/index.plugins.js';

const canvas = document.getElementById('scene');
const KEY = canvas.dataset.gkey;
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const mobile = innerWidth < 760 || matchMedia('(pointer: coarse)').matches;
const D = THREE.MathUtils.DEG2RAD;

function fallback() {
  // hand over to the original hand-built scene on a fresh canvas
  try { renderer.setAnimationLoop(null); tiles.dispose(); renderer.dispose(); } catch (e) {}
  const fresh = canvas.cloneNode(false);
  delete fresh.dataset.gkey;
  canvas.replaceWith(fresh);
  document.getElementById('map-credit')?.remove();
  import('/assets/scene.js');
}

const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.25 : 1.6));
renderer.setSize(innerWidth, innerHeight, false);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 0.55;

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(mobile ? 58 : 42, innerWidth / innerHeight, 2, 400000);
scene.fog = new THREE.FogExp2(0xd9a98f, 0.000055);

// sky
const sky = new Sky();
sky.scale.setScalar(300000);
const su = sky.material.uniforms;
su.turbidity.value = 5; su.rayleigh.value = 2; su.mieCoefficient.value = 0.005; su.mieDirectionalG.value = 0.85;
sky.material.fog = false;
scene.add(sky);
const sunVec = new THREE.Vector3();

// Google tiles, centered on Aquatic Park near the office so +Y is up and units are meters
const HOME = { lat: 37.8072, lon: -122.4215 };
const tiles = new TilesRenderer();
tiles.registerPlugin(new GoogleCloudAuthPlugin({ apiToken: KEY, autoRefreshToken: true }));
const draco = new DRACOLoader().setDecoderPath('https://cdn.jsdelivr.net/npm/three@0.170.0/examples/jsm/libs/draco/gltf/');
tiles.registerPlugin(new GLTFExtensionsPlugin({ dracoLoader: draco }));
tiles.registerPlugin(new TileCompressionPlugin());
tiles.registerPlugin(new TilesFadePlugin());
tiles.registerPlugin(new ReorientationPlugin({ lat: HOME.lat * D, lon: HOME.lon * D, height: 0, recenter: true }));
tiles.setCamera(camera);
tiles.setResolutionFromRenderer(camera, renderer);
scene.add(tiles.group);

// photo textures are already "lit", so keep them out of tone mapping and tint them for the hour
const tint = new THREE.Color(1, 1, 1), lastTint = new THREE.Color(-1, -1, -1);
const mats = new Set();
tiles.addEventListener('load-model', ({ scene: s }) => {
  s.traverse(o => { if (o.material) { o.material.toneMapped = false; o.material.color.copy(tint); mats.add(o.material); } });
});
tiles.addEventListener('dispose-model', ({ scene: s }) => s.traverse(o => o.material && mats.delete(o.material)));
let loaded = false, failed = false;
tiles.addEventListener('load-error', e => {
  if (!loaded && !failed) { failed = true; console.warn('3D tiles failed, using the built scene', e.error); fallback(); }
});
tiles.addEventListener('tiles-load-end', () => {
  if (!loaded) { loaded = true; document.documentElement.classList.add('webgl-ready'); }
});
setTimeout(() => document.documentElement.classList.add('webgl-ready'), 9000);

// real places, in lat, lon, meters above the ellipsoid (sea level here is about -32 m)
const P = (lat, lon, h) => ({ lat, lon, h });
const camGeo = [
  P(37.8390, -122.4300, 520),  // over the bay, looking back at the city
  P(37.8135, -122.4440, 150),  // off the Marina and Fort Mason
  P(37.8040, -122.4120, 520),  // above North Beach toward downtown
  P(37.8125, -122.4625, 170),  // Crissy Field, the bridge ahead
  P(37.8480, -122.4700, 380),  // toward Sausalito
  P(37.8330, -122.3980, 950),  // high over the bay, Bay Bridge and skyline
].map(p => ({ ...p, h: p.h - 32 }));
const lookGeo = [
  P(37.8020, -122.4180, 60),   // Aquatic Park and Russian Hill
  P(37.8030, -122.4400, 20),   // Marina homes and the harbor
  P(37.7900, -122.3970, 150),  // Salesforce Tower and the Financial District
  P(37.8199, -122.4783, 120),  // Golden Gate Bridge
  P(37.8590, -122.4850, 20),   // Sausalito waterfront
  P(37.7960, -122.3800, 60),   // Bay Bridge west span
].map(p => ({ ...p, h: p.h - 32 }));

let camCurve = null, lookCurve = null;
const v = new THREE.Vector3();
function geoToLocal(p, out) {
  tiles.ellipsoid.getCartographicToPosition(p.lat * D, p.lon * D, p.h, out);
  return out.applyMatrix4(tiles.group.matrixWorld);
}
function buildPath() {
  tiles.group.updateMatrixWorld(true);
  camCurve = new THREE.CatmullRomCurve3(camGeo.map(p => geoToLocal(p, new THREE.Vector3())), false, 'centripetal');
  lookCurve = new THREE.CatmullRomCurve3(lookGeo.map(p => geoToLocal(p, new THREE.Vector3())), false, 'centripetal');
}
tiles.addEventListener('load-root-tileset', buildPath);
buildPath();

// film finish: same grade as the built scene, lighter grain
const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: mobile ? 0 : 4 }));
composer.addPass(new RenderPass(scene, camera));
composer.addPass(new OutputPass());
const grade = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, time: { value: 0 }, vig: { value: 0.32 } },
  vertexShader: 'varying vec2 vUv;void main(){vUv=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.0);}',
  fragmentShader: `uniform sampler2D tDiffuse;uniform float time;uniform float vig;varying vec2 vUv;
  float h(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}
  void main(){vec3 c=texture2D(tDiffuse,vUv).rgb;float r=length(vUv-0.5);
  c*=1.0-r*r*vig*2.0;c+=(h(vUv*1000.0+time)-0.5)*0.018;gl_FragColor=vec4(c,1.0);}`
});
composer.addPass(grade);

// scroll and pointer
let target = 0, cur = 0, mx = 0, my = 0, sx = 0, sy = 0;
function readScroll() {
  const max = document.documentElement.scrollHeight - innerHeight;
  target = max > 0 ? Math.min(1, Math.max(0, scrollY / max)) : 0;
}
addEventListener('scroll', readScroll, { passive: true });
addEventListener('pointermove', e => { mx = e.clientX / innerWidth - 0.5; my = e.clientY / innerHeight - 0.5; }, { passive: true });
addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight, false); composer.setSize(innerWidth, innerHeight);
  tiles.setResolutionFromRenderer(camera, renderer); readScroll();
});
readScroll(); cur = target;

// required credit line: "Google Maps" plus the data sources for what is on screen
const credit = document.createElement('div');
credit.id = 'map-credit';
credit.innerHTML = '<span class="g">Google Maps</span><span class="d"></span>';
document.body.appendChild(credit);
const creditData = credit.querySelector('.d');
let creditTimer = 0;
function updateCredit() {
  const parts = tiles.getAttributions().filter(a => a.type === 'string' && a.value).map(a => a.value);
  creditData.textContent = parts.join('; ');
}

const dusk = new THREE.Color(0xd9a98f), blue = new THREE.Color(0x2a3550);
const warm = new THREE.Color(1.0, 0.93, 0.84), cool = new THREE.Color(0.42, 0.47, 0.62);
const look = new THREE.Vector3(), pos = new THREE.Vector3(), clock = new THREE.Clock();
renderer.setAnimationLoop(() => {
  const dt = Math.min(0.1, clock.getDelta());
  const t = clock.elapsedTime;
  cur += (target - cur) * (reduce ? 1 : 1 - Math.exp(-dt * 2.2));
  const k = 1 - Math.exp(-dt * 2); sx += (mx - sx) * k; sy += (my - sy) * k;
  const u = Math.min(0.9999, Math.max(0.0001, cur));
  camCurve.getPointAt(u, pos); lookCurve.getPointAt(u, look);
  camera.position.set(pos.x + sx * 14 + (reduce ? 0 : Math.sin(t * 0.2) * 1.5), pos.y - sy * 6, pos.z);
  camera.lookAt(look);
  sky.position.copy(camera.position);

  // late golden hour at the top, blue hour by the end (photo tiles can't show real city lights, so no full night)
  const n = THREE.MathUtils.smoothstep(cur, 0.3, 0.95);
  sunVec.setFromSphericalCoords(1, (90 - (4 - n * 7)) * D, 250 * D); // sun low in the west, off to the side
  su.sunPosition.value.copy(sunVec);
  renderer.toneMappingExposure = 0.55 - n * 0.2;
  scene.fog.color.copy(dusk).lerp(blue, n);
  tint.copy(warm).lerp(cool, n);
  if (Math.abs(tint.r - lastTint.r) + Math.abs(tint.b - lastTint.b) > 0.004) {
    lastTint.copy(tint);
    for (const m of mats) m.color.copy(tint);
  }

  camera.updateMatrixWorld();
  tiles.update();
  grade.uniforms.time.value = t % 100;
  composer.render();
  if ((creditTimer += dt) > 1) { creditTimer = 0; updateCredit(); }
});
