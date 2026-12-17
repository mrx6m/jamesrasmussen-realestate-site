// San Francisco waterfront for the 3D scroll, laid out from real map positions.
// 1 unit = 3 m. Origin at Ghirardelli Square, x points east, z points south.
// THREE is passed in, so this file also runs in node for layout checks.

// Camera route along the north waterfront: Treasure Island view of the Bay Bridge and skyline,
// past the Ferry Building, Coit Tower and Pier 39 (Alcatraz offshore), Ghirardelli Square at mid scroll,
// the Marina and the windsurfers off Crissy Field, ending at the Golden Gate Bridge at night.
export const CAMPATH = {
  cam: [[1480, 36, -175], [1190, 24, 60], [800, 15, -80], [260, 15, -440], [90, 16, -215], [30, 13, -110], [-430, 13, -185], [-990, 9, -165], [-1390, 24, -275]],
  look: [[880, 34, 470], [850, 20, 395], [500, 30, 126], [-10, 10, -760], [20, 14, 12], [19, 15, 16], [-900, 6, -70], [-1600, 40, -400], [-1640, 52, -480]]
};
export const SUN_AZ = 298; // three.js spherical angle (x east, z south): points to about 242 degrees from north, west-southwest, where the sun sets over SF in December

export function buildWorld({ THREE, scene, mobile = false, canvasTex = () => null, merge, season = null }) {
  // ---------- helpers ----------
  let seed = 11;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;
  const hash = (x, y) => { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); };
  function vnoise(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
    const a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1);
    return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
  }
  function fbm(x, y, o = 5) { let s = 0, a = 0.5, f = 1; for (let i = 0; i < o; i++) { s += a * vnoise(x * f, y * f); f *= 2.03; a *= 0.5; } return s; }
  const smooth = (x, a, b) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  const dummy = new THREE.Object3D();
  function M(x = 0, y = 0, z = 0, ry = 0, sx = 1, sy = 1, sz = 1, rx = 0, rz = 0) {
    dummy.position.set(x, y, z); dummy.rotation.set(rx, ry, rz, 'YXZ'); dummy.scale.set(sx, sy, sz); dummy.updateMatrix();
    return dummy.matrix.clone();
  }
  const BOX = new THREE.BoxGeometry(1, 1, 1);
  const BOX0 = new THREE.BoxGeometry(1, 1, 1).translate(0, 0.5, 0); // base at y = 0
  // merges many parts that share a material into one draw call
  function batch() {
    const parts = new Map();
    return {
      add(geo, mat, matrix) {
        const g = geo.index ? geo.toNonIndexed() : geo.clone();
        g.clearGroups();
        for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
        if (!g.attributes.normal) g.computeVertexNormals();
        if (matrix) g.applyMatrix4(matrix);
        if (!parts.has(mat)) parts.set(mat, []);
        parts.get(mat).push(g);
        return this;
      },
      into(parent) { for (const [mat, list] of parts) parent.add(new THREE.Mesh(merge(list, false), mat)); parts.clear(); return parent; }
    };
  }
  function lines(pts, color, opacity = 1) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color, transparent: opacity < 1, opacity }));
  }
  function points(pts, mat) {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    return new THREE.Points(g, mat);
  }
  const glowPts = (color, size, opacity = 0) => new THREE.PointsMaterial({ color, size, sizeAttenuation: true, transparent: true, opacity, depthWrite: false });
  // Holiday lights (James, Dec 17): warm white strings and a lit tree, only when scene.js passes a season
  // (by the visitor's own date, Dec 1 to Jan 2). Warm white only, no colored bulbs, so it stays in the site's palette.
  const holidayA = glowPts(new THREE.Color(5.0, 3.5, 1.7), 0.5), holidayB = glowPts(new THREE.Color(5.4, 4.0, 2.2), 0.42);
  const treeStarMat = glowPts(new THREE.Color(9, 7, 3.2), 1.6);
  // a string of lights from a to b, one bulb every `step`, sagging by `sag` in the middle of each span of `span`
  function strand(out, a, b, step, sag = 0, span = 0) {
    const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dy, dz), N = Math.max(1, Math.round(L / step));
    for (let i = 0; i <= N; i++) {
      const f = i / N, d = f * L, g = span > 0 ? (d % span) / span : f;
      out[i & 1].push(a[0] + dx * f, a[1] + dy * f - sag * 4 * g * (1 - g), a[2] + dz * f);
    }
  }
  const holidayPts = () => [[], []];
  const holidayAdd = (parent, pp) => { if (pp[0].length) parent.add(detail(points(pp[0], holidayA))); if (pp[1].length) parent.add(detail(points(pp[1], holidayB))); };

  // Lit windows drawn in the shader from world position, so every building gets windows at a real floor height.
  function windowify(mat, { floor = 1.15, bay = 1.1, wx = 0.6, wy = 0.55, lit = 0.42, glass = 0.55 } = {}) {
    const f = v => Number(v).toFixed(4);
    mat.onBeforeCompile = sh => {
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; varying vec2 vSeed;')
        .replace('#include <worldpos_vertex>', `#include <worldpos_vertex>
  { vec4 wp = vec4(transformed, 1.0); mat3 nm = mat3(modelMatrix); vSeed = vec2(0.0);
  #ifdef USE_INSTANCING
    wp = instanceMatrix * wp; nm = nm * mat3(instanceMatrix); vSeed = instanceMatrix[3].xz;
  #endif
    vWP = (modelMatrix * wp).xyz; vWN = normalize(nm * objectNormal); }`);
      sh.fragmentShader = sh.fragmentShader
        .replace('#include <common>', `#include <common>
varying vec3 vWP; varying vec3 vWN; varying vec2 vSeed;
float wHash(vec2 p) { p = mod(p, 289.0); return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
        .replace('#include <emissivemap_fragment>', `
  { vec3 an = abs(vWN);
    float side = 1.0 - step(0.5, an.y);
    vec2 cc = vec2((an.x > an.z ? vWP.z : vWP.x) / ${f(bay)}, vWP.y / ${f(floor)});
    vec2 cell = floor(cc), fr = fract(cc), fw = fwidth(cc) + 0.001;
    float aa = clamp(1.0 - max(fw.x, fw.y) * 1.4, 0.0, 1.0);
    vec2 hw = vec2(${f(wx / 2)}, ${f(wy / 2)});
    vec2 m2 = smoothstep(0.5 - hw - fw, 0.5 - hw + fw, fr) * (1.0 - smoothstep(0.5 + hw - fw, 0.5 + hw + fw, fr));
    float win = m2.x * m2.y;
    float on = step(wHash(cell + vSeed * 0.37), ${f(lit)});
    float winA = mix(${f(wx * wy)}, win, aa) * side;
    float litA = mix(${f(wx * wy * lit)}, win * on, aa) * side;
    diffuseColor.rgb *= 1.0 - winA * ${f(glass)};
    totalEmissiveRadiance *= litA * (0.65 + 0.7 * wHash(cell.yx + vSeed));
  }`);
    };
    mat.customProgramCacheKey = () => ['win', floor, bay, wx, wy, lit, glass].join(':');
    return mat;
  }
  const nightMats = []; // [material, day, night] emissive intensity
  // Small detail goes on layer 1: the main camera sees it, the water's reflection pass skips it.
  const DETAIL = 1;
  const detail = (...objs) => { for (const o of objs) o.traverse(c => c.layers.set(DETAIL)); return objs[0]; };

  // ---------- coastline and land ----------
  // San Francisco's shoreline from Lands End round the north waterfront to Mission Bay (land lies to the south and west).
  const SHORE = [[-2700, 780], [-2400, 690], [-2100, 520], [-1790, 440], [-1700, 250], [-1640, 60], [-1612, -70], [-1585, -98], [-1545, -66], [-1450, -24], [-1300, -8],
    [-1000, -2], [-820, -8], [-760, -30], [-700, -58], [-600, -66], [-520, -58], [-470, -72], [-400, -58], [-320, -52], [-260, -60], [-180, -56], [-120, -44], [-95, -30],
    [-60, -26], [0, -30], [40, -36], [70, -56], [140, -66], [250, -72], [330, -76], [400, -80], [470, -62], [555, -30], [610, 10], [680, 128], [760, 258], [830, 362],
    [880, 432], [960, 522], [1020, 622], [1060, 760], [1100, 900], [1130, 1100], [1150, 1400], [1200, 1900], [1320, 2400]];
  const POLY = SHORE.concat([[1320, 6000], [-2700, 6000]]);
  function inside(x, z) {
    let c = false;
    for (let i = 0, j = POLY.length - 1; i < POLY.length; j = i++) {
      const [xi, zi] = POLY[i], [xj, zj] = POLY[j];
      if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c;
    }
    return c;
  }
  function shoreDist(x, z) {
    let d = 1e9;
    for (let i = 0; i < SHORE.length - 1; i++) {
      const [ax, az] = SHORE[i], [bx, bz] = SHORE[i + 1];
      const vx = bx - ax, vz = bz - az, t = Math.max(0, Math.min(1, ((x - ax) * vx + (z - az) * vz) / (vx * vx + vz * vz)));
      d = Math.min(d, Math.hypot(x - ax - vx * t, z - az - vz * t));
    }
    return inside(x, z) ? d : -d;
  }
  // city hills: [x, z, height, radius]
  const HILLS = [[480, 130, 26, 75], [90, 190, 30, 120], [430, 470, 34, 150], [-200, 400, 34, 180], [-560, 420, 30, 170], [-1250, 260, 30, 280],
    [-1650, 380, 22, 220], [-2200, 820, 30, 260], [-80, 980, 30, 300], [-450, 1750, 85, 330], [-880, 1880, 70, 260], [400, 1500, 30, 260]];
  function hillsH(x, z) { let h = 0; for (const [cx, cz, a, r] of HILLS) { const dx = x - cx, dz = z - cz; h += a * Math.exp(-(dx * dx + dz * dz) / (r * r)); } return h; }
  function landH(x, z, d = shoreDist(x, z)) {
    if (d < 0) return Math.max(-9, d * 0.4);
    return Math.min(2.6, 0.4 + d * 0.35) + (hillsH(x, z) + (fbm(x * 0.008, z * 0.008, 3) - 0.5) * 6) * smooth(d, 0, 110);
  }
  {
    const X0 = -2650, X1 = 1350, Z0 = -180, Z1 = 2300, res = mobile ? 26 : 18;
    const nx = Math.round((X1 - X0) / res), nz = Math.round((Z1 - Z0) / res);
    const pos = new Float32Array((nx + 1) * (nz + 1) * 3), colors = new Float32Array((nx + 1) * (nz + 1) * 3), dry = new Uint8Array((nx + 1) * (nz + 1));
    const c = new THREE.Color(), cCity = new THREE.Color(0x58544e), cCity2 = new THREE.Color(0x6c665d), cPark = new THREE.Color(0x3b4a2c), cForest = new THREE.Color(0x24301f),
      cSand = new THREE.Color(0xc2b190), cWet = new THREE.Color(0x4b443b);
    for (let j = 0; j <= nz; j++) for (let i = 0; i <= nx; i++) {
      const k = j * (nx + 1) + i, x = X0 + i * res, z = Z0 + j * res, d = shoreDist(x, z), y = landH(x, z, d);
      pos[k * 3] = x; pos[k * 3 + 1] = y; pos[k * 3 + 2] = z;
      dry[k] = y > -3 ? 1 : 0;
      const beach = (x > -1420 && x < -800) || (x > -70 && x < 45) || x < -1690;
      if (d < 0) c.copy(cWet);
      else if (beach && d < 9) c.copy(cSand);
      else if (x < -820) c.copy(cPark).lerp(cForest, smooth(fbm(x * 0.02, z * 0.02, 3), 0.35, 0.65));
      else if ((x > -720 && x < -560 && d < 30) || (x > -300 && x < -140 && d > 8 && d < 70)) c.copy(cPark);
      else c.copy(cCity).lerp(cCity2, fbm(x * 0.03, z * 0.03, 3));
      colors[k * 3] = c.r; colors[k * 3 + 1] = c.g; colors[k * 3 + 2] = c.b;
    }
    const idx = [];
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
      const a = j * (nx + 1) + i, b = a + 1, cc = a + nx + 1, dd = cc + 1;
      if (dry[a] || dry[b] || dry[cc] || dry[dd]) idx.push(a, cc, b, b, cc, dd);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    g.setIndex(idx); g.computeVertexNormals();
    scene.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, metalness: 0, envMapIntensity: 0.5 })));
  }

  // other shores: Marin Headlands, Sausalito, Angel Island, Yerba Buena Island, the East Bay hills
  const rock = new THREE.Color(0x4a4036), grass = new THREE.Color(0x56573a), dryGrass = new THREE.Color(0x8a7148), dark = new THREE.Color(0x26261f);
  function hill(cx, cz, w, d, h, s, { green = false, res = mobile ? 60 : 100, rot = 0 } = {}) {
    const g = new THREE.PlaneGeometry(w, d, res, res);
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = [], c = new THREE.Color();
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const r = Math.hypot(x / (w / 2), z / (d / 2)) * (1 + (fbm(x * 0.006 + s, z * 0.006, 3) - 0.5) * 0.4);
      const fall = Math.max(0, 1 - r * r);
      const n = fbm(x * 0.012 + s, z * 0.012 - s, 6);
      const ridge = 1 - Math.abs(fbm(x * 0.02 + s * 2, z * 0.02, 4) * 2 - 1);
      const y = (fall * (0.55 + n * 0.9) + ridge * 0.18 * fall) * h - 8 * (1 - fall);
      pos.setY(i, y);
      const t = Math.min(1, Math.max(0, y / h));
      c.copy(rock).lerp(green ? grass : dryGrass, Math.min(1, t * 1.6)).lerp(dark, fbm(x * 0.05, z * 0.05, 3) * 0.55);
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, metalness: 0, envMapIntensity: 0.6 }));
    m.position.set(cx, 0, cz); m.rotation.y = rot;
    scene.add(m);
    return m;
  }
  hill(-1980, -1090, 1050, 720, 92, 3.1, { green: true });            // Marin Headlands
  hill(-1250, -1620, 900, 560, 74, 8.4, { green: true, res: 50 });     // Sausalito
  hill(-260, -2120, 820, 700, 86, 1.7, { green: true, res: 50 });      // Angel Island
  hill(-760, -2700, 900, 500, 62, 5.2, { res: 40 });                   // Tiburon and Belvedere
  hill(1765, -115, 360, 300, 36, 9.9, { green: true, res: 50 });       // Yerba Buena Island
  hill(3600, -900, 1800, 3600, 140, 6.6, { res: 50 });                 // Berkeley and Oakland hills
  {
    const ti = new THREE.Mesh(new THREE.BoxGeometry(320, 3, 300), new THREE.MeshStandardMaterial({ color: 0x55514a, roughness: 1 }));
    ti.position.set(1735, 0, -470); ti.rotation.y = 0.1; scene.add(ti); // Treasure Island
  }

  // ---------- shared materials for lights ----------
  const homeLightMat = glowPts(new THREE.Color(6, 4, 2), 0.9);
  const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0) });
  const lampWarm = new THREE.Color(9, 5.2, 2.2);
  const carHeadMat = glowPts(new THREE.Color(8, 6.5, 4.5), 1.3);
  const carTailMat = glowPts(new THREE.Color(7, 0.5, 0.3), 1.1);
  const ggTraffic = [];
  const beaconMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(14, 0.6, 0.3) });
  const whiteBeacon = new THREE.MeshBasicMaterial({ color: new THREE.Color(1, 1, 1) });
  const concrete = new THREE.MeshStandardMaterial({ color: 0x77736c, roughness: 0.9 });

  // ---------- Golden Gate Bridge ----------
  const intlOrange = new THREE.MeshStandardMaterial({ color: 0xb3361f, roughness: 0.55, metalness: 0.3, envMapIntensity: 0.9, emissive: 0xff6a3a, emissiveIntensity: 0 });
  nightMats.push([intlOrange, 0, 0.22]);
  const gg = new THREE.Group();
  {
    const b = batch(), half = 330, TX = 213, H = 82, DY = 22;
    const box = (w, h, d, x, y, z, mat = intlOrange) => b.add(BOX, mat, M(x, y, z, 0, w, h, d));
    for (const tx of [-TX, TX]) {
      for (const dz of [-6.2, 6.2]) {
        box(4.4, H * 0.5, 3.6, tx, H * 0.25, dz);
        box(3.6, H * 0.42, 3.0, tx, H * 0.7, dz);
        box(2.9, H * 0.12, 2.5, tx, H * 0.95, dz);
      }
      for (const y of [DY + 9, 46, 62, H - 2]) box(3.2, 3.8, 14.5, tx, y, 0);
      box(11, 7, 24, tx, 1.5, 0, concrete);
    }
    box(half * 2 + 150, 1.8, 13, 0, DY, 0);
    for (const dz of [-6.6, 6.6]) box(half * 2 + 150, 3.4, 0.6, 0, DY - 2, dz);
    for (const sx of [-1, 1]) {
      box(18, DY + 6, 22, sx * half, (DY - 6) / 2, 0, concrete);
      for (let x = half + 22; x < half + 76; x += 18) box(2.6, DY + 8, 10, sx * x, (DY - 8) / 2, 0, concrete);
    }
    const cableY = x => {
      const ax = Math.abs(x);
      if (ax <= TX) return DY + 4 + (H - DY - 4) * (x / TX) ** 2;
      const k = Math.min(1, (ax - TX) / (half - TX));
      return H - (H - DY - 2) * k - Math.sin(k * Math.PI) * 4;
    };
    const hangers = [];
    for (const dz of [-6.2, 6.2]) {
      const pts = [];
      for (let x = -half; x <= half; x += 4) { const y = cableY(x); pts.push(new THREE.Vector3(x, y, dz)); if (x % 8 === 0 && y > DY + 1.5) hangers.push(x, y, dz, x, DY, dz); }
      b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 200, 0.7, 6), intlOrange);
    }
    b.into(gg);
    gg.add(detail(lines(hangers, 0x8e2a1b, 0.85)));
    const lamps = new THREE.InstancedMesh(new THREE.SphereGeometry(0.5, 6, 6), lampMat, Math.ceil((half * 2 + 140) / 12) * 2);
    let li = 0;
    for (let x = -half - 70; x < half + 70; x += 12) for (const dz of [-6.8, 6.8]) lamps.setMatrixAt(li++, M(x, DY + 3, dz));
    lamps.count = li; gg.add(lamps);
    // Traffic on the Golden Gate (James, Dec 17: he liked the lights that "looked like cars passing through").
    // Warm headlights run one way and red taillights the other, along the deck; they fade in with the dusk
    // and glow at night. Two small point clouds on the detail layer, moved in update().
    for (const [dir, mat, lanes] of [[1, carHeadMat, [-3.6, -1.4]], [-1, carTailMat, [1.4, 3.6]]]) {
      const cars = [];
      for (const dz of lanes) for (let k = 0; k < 18; k++) cars.push({ x0: rnd() * 800 - 400, v: 10 + rnd() * 4, dz });
      const g = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(cars.length * 3), 3));
      const pts = new THREE.Points(g, mat);
      pts.frustumCulled = false;
      gg.add(detail(pts));
      ggTraffic.push({ cars, dir, attr: g.attributes.position, y: DY + 1.4 });
    }
    for (const tx of [-TX, TX]) for (const dz of [-6.2, 6.2]) { const bc = new THREE.Mesh(new THREE.SphereGeometry(0.9, 8, 8), beaconMat); bc.position.set(tx, H + 1.4, dz); gg.add(bc); }
  }
  gg.rotation.y = 1.676; // runs north from Fort Point to the Marin Headlands
  gg.position.set(-1615, 0, -420);
  scene.add(gg);

  // ---------- Bay Bridge, western suspension spans from Rincon Hill to Yerba Buena Island ----------
  const steel = new THREE.MeshStandardMaterial({ color: 0x8f989e, roughness: 0.45, metalness: 0.6, envMapIntensity: 1 });
  const steelDark = new THREE.MeshStandardMaterial({ color: 0x4e555a, roughness: 0.6, metalness: 0.5 });
  const bayLightMat = glowPts(new THREE.Color(5, 5, 5.5), 0.7);
  const bb = new THREE.Group();
  {
    const b = batch(), L = 958, C = 479, DY = 20, TH = 55;
    b.add(BOX, steel, M(L / 2, DY, 0, 0, L + 40, 2.2, 12));
    b.add(BOX, steelDark, M(L / 2, DY - 3, 0, 0, L + 40, 4.2, 11));
    for (const dz of [-6, 6]) b.add(BOX, steel, M(L / 2, DY - 1.6, dz, 0, L + 40, 6.2, 0.5));
    for (const s of [120, 360, 598, 838]) {
      for (const dz of [-6.8, 6.8]) b.add(BOX, steel, M(s, TH / 2, dz, 0, 2.8, TH, 2.4));
      for (const y of [DY + 3, TH - 1]) b.add(BOX, steel, M(s, y, 0, 0, 1.8, 2.2, 13.6));
      for (let k = 0; k < 3; k++) {
        const y0 = DY + 5 + k * 9.5;
        for (const sgn of [-1, 1]) b.add(BOX, steel, M(s, y0 + 4.75, 0, 0, 0.9, 16.4, 0.7, sgn * 0.96));
      }
      b.add(BOX, concrete, M(s, 0, 0, 0, 9, 8, 20));
    }
    b.add(BOX0, concrete, M(C, -2, 0, 0, 20, 21, 10));               // center anchorage
    b.add(BOX0, concrete, M(C, 19, 0, 0, 7, 13, 9));
    b.add(BOX, concrete, M(0, 12, 0, 0, 24, 26, 22));
    for (let s = -20; s > -90; s -= 22) b.add(BOX, concrete, M(s, 9, 0, 0, 3, 22, 10));
    const cab = s => {
      const h = s > C ? L - s : s;
      if (h < 120) { const k = h / 120; return DY + 6 + (TH - DY - 6) * k - Math.sin(k * Math.PI) * 3; }
      if (h < 360) { const k = (h - 240) / 120; return DY + 3 + (TH - DY - 3) * k * k; }
      const k = (h - 360) / (C - 360); return TH - (TH - 31) * k - Math.sin(k * Math.PI) * 2.5;
    };
    const susp = [], lightsB = [];
    for (const dz of [-6.4, 6.4]) {
      for (const [a0, a1] of [[0, C], [C, L]]) {
        const pts = [];
        for (let s = a0; s <= a1; s += 6) pts.push(new THREE.Vector3(s, cab(s), dz));
        b.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 120, 0.45, 5), steel);
      }
      for (let s = 6; s < L; s += 6) {
        const y = cab(s);
        if (y < DY + 2 || Math.abs(s - C) < 20) continue;
        susp.push(s, y, dz, s, DY + 1, dz);
        if (dz < 0) for (let yy = DY + 2; yy < y; yy += 2.6) lightsB.push(s, yy, dz - 0.5); // The Bay Lights face the city
      }
    }
    b.into(bb);
    bb.add(detail(lines(susp, 0x6f777c, 0.8)));
    bb.add(points(lightsB, bayLightMat));
    const deckLights = [];
    for (let s = -60; s < L; s += 10) deckLights.push(s, DY + 1.8, -6.2, s, DY + 1.8, 6.2);
    bb.add(points(deckLights, homeLightMat));
    for (const s of [120, 360, 598, 838]) for (const dz of [-6.8, 6.8]) { const bc = new THREE.Mesh(new THREE.SphereGeometry(0.8, 8, 8), beaconMat); bc.position.set(s, TH + 1, dz); bb.add(bc); }
  }
  bb.rotation.y = 0.8193; // heads northeast from Rincon Hill to Yerba Buena Island
  bb.position.set(1023, 0, 633);
  scene.add(bb);

  // ---------- Alcatraz ----------
  const alcBeacon = new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0) });
  {
    const alc = new THREE.Group(), w = 176, d = 64, h = 13, res = mobile ? 50 : 80;
    const g = new THREE.PlaneGeometry(w * 1.25, d * 1.5, res, Math.round(res * 0.5));
    g.rotateX(-Math.PI / 2);
    const pos = g.attributes.position, col = [], c = new THREE.Color(), cliff = new THREE.Color(0x7d6d5a), top = new THREE.Color(0x77754f), scrub = new THREE.Color(0x3d4a2e);
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i), z = pos.getZ(i);
      const r = Math.hypot(x / (w / 2), z / (d / 2)) * (1 + (fbm(x * 0.05 + 4, z * 0.05, 3) - 0.5) * 0.35);
      const e = 1 - r;
      const y = e > 0 ? h * smooth(e, 0.0, 0.2) * (0.88 + 0.2 * fbm(x * 0.04, z * 0.04, 3)) - 1 : -1 + e * 30;
      pos.setY(i, y);
      c.copy(cliff).lerp(top, smooth(e, 0.12, 0.22)).lerp(scrub, smooth(fbm(x * 0.09, z * 0.09, 3), 0.5, 0.7) * smooth(e, 0.15, 0.25));
      col.push(c.r, c.g, c.b);
    }
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.computeVertexNormals();
    alc.add(new THREE.Mesh(g, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, envMapIntensity: 0.6 })));
    const cell = windowify(new THREE.MeshStandardMaterial({ color: 0xd9d3c4, roughness: 0.85, emissive: 0xffe2b4 }), { floor: 1.3, bay: 0.9, wx: 0.35, wy: 0.6, lit: 0.18, glass: 0.6 });
    nightMats.push([cell, 0.02, 1.4]);
    const roof = new THREE.MeshStandardMaterial({ color: 0x6f6b64, roughness: 0.8 });
    const b = batch();
    b.add(BOX0, cell, M(-4, h - 1.5, 2, 0, 34, 6.5, 11));          // cellhouse
    b.add(BOX0, roof, M(-4, h + 5, 2, 0, 34.4, 0.5, 11.4));
    b.add(BOX0, cell, M(16, h - 1.5, 2, 0, 8, 4.5, 14));           // administration wing
    b.add(BOX0, cell, M(-54, 0, 15, 0.15, 22, 6, 6));              // Building 64 by the dock
    b.add(BOX0, cell, M(40, h - 4, -16, 0, 14, 4.5, 8));           // ruins of the warden's house
    const white = new THREE.MeshStandardMaterial({ color: 0xf0ede4, roughness: 0.6 });
    b.add(new THREE.CylinderGeometry(0.9, 1.4, 9, 8).translate(0, 4.5, 0), white, M(-25, h - 1, -6));   // lighthouse
    b.add(new THREE.CylinderGeometry(1.0, 1.0, 1.5, 8).translate(0, 0.75, 0), steelDark, M(-25, h + 8, -6));
    b.add(new THREE.ConeGeometry(1.2, 1.4, 8).translate(0, 0.7, 0), steelDark, M(-25, h + 9.5, -6));
    for (const [lx, lz] of [[-2, -2], [2, -2], [-2, 2], [2, 2]]) b.add(BOX0, steelDark, M(56 + lx, h - 3, 6 + lz, 0, 0.35, 8, 0.35)); // water tower
    b.add(new THREE.CylinderGeometry(3, 3, 4, 14).translate(0, 2, 0), new THREE.MeshStandardMaterial({ color: 0x8c8379, roughness: 0.8 }), M(56, h + 5, 6));
    b.into(alc);
    const bc = new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 8), alcBeacon); bc.position.set(-25, h + 8.8, -6); alc.add(bc);
    alc.add(points([-4, h + 6, -4.5, 6, h + 6, -4.5, -14, h + 6, -4.5, -60, 7.5, 18, -48, 7.5, 18, 16, h + 3.5, -5.5], homeLightMat));
    alc.rotation.y = 2.36; // long axis runs northwest to southeast
    alc.position.set(-5, 0, -775);
    scene.add(alc);
  }

  // ---------- the city: low pastel buildings, downtown towers ----------
  const FIDI = (x, z) => Math.exp(-(((x - 720) / 190) ** 2 + ((z - 470) / 160) ** 2)) + 0.55 * Math.exp(-(((x - 960) / 110) ** 2 + ((z - 720) / 110) ** 2));
  const KEEP_CLEAR = [[20, 22, 44], [501, 126, 24], [589, 392, 16], [754, 596, 18], [858, 392, 34], [-215, -20, 75], [-640, -40, 40], [720, 345, 0]];
  const blocked = (x, z) => KEEP_CLEAR.some(([cx, cz, r]) => Math.hypot(x - cx, z - cz) < r) || (x > 620 && x < 820 && z > 318 && z < 372) || (x > -30 && x < 66 && z > -40 && z < 42);
  // south of Market the street grid turns 45 degrees
  const somaSide = (x, z) => (x - 856) * 0.57 - (z - 381) * -0.82 > 0;
  const lowMat = windowify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, metalness: 0.02, emissive: 0xffcf96, envMapIntensity: 0.7 }), { floor: 1.1, bay: 1.15, wx: 0.6, wy: 0.52, lit: 0.4, glass: 0.6 });
  const towerMat = windowify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25, metalness: 0.55, emissive: 0xffe2b8, envMapIntensity: 1.2 }), { floor: 1.3, bay: 1.0, wx: 0.82, wy: 0.7, lit: 0.5, glass: 0.45 });
  nightMats.push([lowMat, 0.03, 2.8], [towerMat, 0.04, 2.6]);
  const LOWPAL = [0xe8e2d6, 0xd9d2c4, 0xf0ebe3, 0xcfc6b6, 0xe3d5c3, 0xc9cfd2, 0xe6dccb, 0xbfb5a8, 0xded3c0, 0xd8c8b5, 0xe7d3c2, 0xd4dbd6].map(h => new THREE.Color(h));
  const TOWPAL = [0x5e6873, 0x7d868f, 0x4c545c, 0x9aa1a6, 0xb8b0a4, 0x6b7680, 0xc9c3b8].map(h => new THREE.Color(h));
  const NL = mobile ? 1400 : 2600, NT = mobile ? 45 : 70;
  const low = new THREE.InstancedMesh(BOX0, lowMat, NL), tall = new THREE.InstancedMesh(BOX0, towerMat, NT + 4), caps = new THREE.InstancedMesh(BOX0, towerMat, NT);
  let nl = 0, nt = 0, nc = 0;
  for (let tries = 0; tries < NL * 8 && nl < NL; tries++) {
    const x = -810 + rnd() * 1960, z = -90 + rnd() * 1500;
    const d = shoreDist(x, z);
    if (d < 9 || blocked(x, z)) continue;
    if (rnd() > Math.exp(-d / 360) + 0.22 + FIDI(x, z) * 0.6) continue;
    const y = landH(x, z, d), fx = 6 + rnd() * 7, fz = 6 + rnd() * 8;
    const hgt = 3 + rnd() * 3.5 + (rnd() < 0.08 ? 4 + rnd() * 9 : 0) + FIDI(x, z) * 8;
    low.setMatrixAt(nl, M(x, y - 2.5, z, somaSide(x, z) ? 0.785 + (rnd() - 0.5) * 0.04 : (rnd() - 0.5) * 0.05, fx, hgt + 2.5, fz));
    low.setColorAt(nl++, LOWPAL[Math.floor(rnd() * LOWPAL.length)]);
  }
  for (let tries = 0; tries < NT * 30 && nt < NT; tries++) {
    const x = 540 + rnd() * 540, z = 240 + rnd() * 620, f = FIDI(x, z);
    if (rnd() > f || shoreDist(x, z) < 16 || blocked(x, z)) continue;
    const y = landH(x, z), hgt = 14 + f * 42 * (0.3 + rnd() * 0.7), fw = 8 + rnd() * 6, fd = fw * (0.8 + rnd() * 0.5);
    const ry = somaSide(x, z) ? 0.785 : (rnd() - 0.5) * 0.06, pc = TOWPAL[Math.floor(rnd() * TOWPAL.length)];
    tall.setMatrixAt(nt, M(x, y - 2.5, z, ry, fw, hgt + 2.5, fd));
    tall.setColorAt(nt++, pc);
    // setbacks and rooftop crowns, so the towers don't read as plain boxes
    if (hgt > 28 && rnd() < 0.7 && nc < NT) {
      const k = 0.55 + rnd() * 0.25, ch = 4 + rnd() * 10;
      caps.setMatrixAt(nc, M(x, y + hgt, z, ry, fw * k, ch, fd * k));
      caps.setColorAt(nc++, pc.clone().multiplyScalar(0.9 + rnd() * 0.2));
      if (rnd() < 0.35 && nc < NT) { caps.setMatrixAt(nc, M(x, y + hgt + ch, z, ry, fw * k * 0.5, 2 + rnd() * 4, fd * k * 0.5)); caps.setColorAt(nc++, pc); }
    }
  }
  // Embarcadero Center: four slab towers behind the Ferry Building, outlined in lights at night
  const ecEdges = [];
  for (const [x, hgt] of [[650, 58], [700, 43], [750, 43], [800, 46]]) {
    const y = landH(x, 345);
    tall.setMatrixAt(nt, M(x, y - 2.5, 345, 0, 22, hgt + 2.5, 10));
    tall.setColorAt(nt++, new THREE.Color(0xcfc8bb));
    const e = new THREE.EdgesGeometry(new THREE.BoxGeometry(22.2, hgt, 10.2)).translate(x, y + hgt / 2, 345).attributes.position.array;
    for (const v of e) ecEdges.push(v);
  }
  low.count = nl; tall.count = nt; caps.count = nc;
  scene.add(low, tall, caps);
  const ecLineMat = new THREE.LineBasicMaterial({ color: new THREE.Color(0, 0, 0) });
  { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(ecEdges, 3)); scene.add(new THREE.LineSegments(g, ecLineMat)); }

  // ---------- landmarks ----------
  // Coit Tower on Telegraph Hill
  const coitMat = new THREE.MeshStandardMaterial({ color: 0xe9e1cf, roughness: 0.7, emissive: 0xfff2dc, emissiveIntensity: 0 });
  nightMats.push([coitMat, 0, 0.55]);
  {
    const x = 501, z = 126, y = landH(x, z), b = batch();
    const shaft = new THREE.CylinderGeometry(2.3, 2.45, 19, 32, 1, false);
    const p = shaft.attributes.position;
    for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getZ(i), p.getX(i)), k = 1 - 0.05 * (0.5 + 0.5 * Math.cos(a * 16)); if (Math.hypot(p.getX(i), p.getZ(i)) > 0.1) { p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); } }
    shaft.computeVertexNormals();
    b.add(shaft, coitMat, M(x, y + 9.5, z));
    b.add(new THREE.CylinderGeometry(2.55, 2.4, 2.4, 24), coitMat, M(x, y + 20.2, z));
    b.add(new THREE.CylinderGeometry(2.6, 2.6, 1.1, 24), new THREE.MeshStandardMaterial({ color: 0x3a3630, roughness: 0.9 }), M(x, y + 20.1, z));
    b.add(new THREE.CylinderGeometry(2.0, 2.65, 0.7, 24), coitMat, M(x, y + 21.7, z));
    b.add(new THREE.CylinderGeometry(4.6, 5.2, 2.4, 20), coitMat, M(x, y + 0.6, z));
    b.into(scene);
  }
  // Transamerica Pyramid
  const taMat = windowify(new THREE.MeshStandardMaterial({ color: 0xece7dc, roughness: 0.55, metalness: 0.1, emissive: 0xffe6c0 }), { floor: 1.05, bay: 0.9, wx: 0.45, wy: 0.5, lit: 0.55, glass: 0.4 });
  nightMats.push([taMat, 0.03, 2.4]);
  {
    const x = 589, z = 392, y = landH(x, z), b = batch();
    b.add(new THREE.ConeGeometry(12.4, 88, 4, 8).translate(0, 44, 0), taMat, M(x, y - 1, z, Math.PI / 4));
    for (const sx of [-1, 1]) b.add(BOX0, taMat, M(x + sx * 4.6, y + 26, z, 0, 3.2, 36, 6.5));
    b.into(scene);
    const bc = new THREE.Mesh(new THREE.SphereGeometry(0.6, 8, 8), whiteBeacon); bc.position.set(x, y + 87.5, z); scene.add(bc);
  }
  // Salesforce Tower: rounded square, gently tapered, with a crown that lights up at night
  const sfMat = windowify(new THREE.MeshStandardMaterial({ color: 0xa9b1b8, roughness: 0.18, metalness: 0.7, emissive: 0xffe9cc, envMapIntensity: 1.3 }), { floor: 1.25, bay: 0.8, wx: 0.85, wy: 0.75, lit: 0.55, glass: 0.35 });
  const crownMat = new THREE.MeshStandardMaterial({ color: 0xc8ced3, roughness: 0.4, metalness: 0.5, emissive: 0xeaf3ff, emissiveIntensity: 0, transparent: true, opacity: 0.92 });
  nightMats.push([sfMat, 0.03, 2.4]);
  {
    const x = 754, z = 596, y = landH(x, z) - 1, HT = 109, CR = 94;
    const sh = new THREE.Shape(), r = 3, a = 8.6;
    sh.moveTo(-a + r, -a); sh.lineTo(a - r, -a); sh.quadraticCurveTo(a, -a, a, -a + r); sh.lineTo(a, a - r); sh.quadraticCurveTo(a, a, a - r, a);
    sh.lineTo(-a + r, a); sh.quadraticCurveTo(-a, a, -a, a - r); sh.lineTo(-a, -a + r); sh.quadraticCurveTo(-a, -a, -a + r, -a);
    const part = (y0, y1, steps) => {
      const g = new THREE.ExtrudeGeometry(sh, { depth: y1 - y0, steps, bevelEnabled: false, curveSegments: 4 });
      g.rotateX(-Math.PI / 2); g.translate(0, y0, 0);
      const p = g.attributes.position;
      for (let i = 0; i < p.count; i++) {
        const yy = p.getY(i); let s = 1 - 0.17 * yy / HT;
        if (yy > 98) s *= Math.sqrt(Math.max(0.04, 1 - ((yy - 98) / 12) ** 2));
        p.setX(i, p.getX(i) * s); p.setZ(i, p.getZ(i) * s);
      }
      g.computeVertexNormals();
      return g;
    };
    const body = new THREE.Mesh(part(0, CR, 12), sfMat); body.position.set(x, y, z); scene.add(body);
    const crown = new THREE.Mesh(part(CR, HT, 8), crownMat); crown.position.set(x, y, z); scene.add(crown);
  }
  // 181 Fremont: square glass tower with diagonal bracing and a sloped, faceted crown
  {
    const x = 792, z = 574, y = landH(x, z) - 1, b = batch(), ry = 0.785;
    const fm = windowify(new THREE.MeshStandardMaterial({ color: 0x8e979e, roughness: 0.2, metalness: 0.65, emissive: 0xffe6c4, envMapIntensity: 1.2 }), { floor: 1.2, bay: 0.9, wx: 0.8, wy: 0.7, lit: 0.5, glass: 0.4 });
    nightMats.push([fm, 0.03, 2.3]);
    b.add(BOX0, fm, M(x, y, z, ry, 10, 64, 10));
    b.add(new THREE.CylinderGeometry(1.2, 7.07, 10, 4, 1).translate(0, 5, 0), fm, M(x, y + 64, z, ry + Math.PI / 4, 1, 1, 1, 0.12));
    b.add(new THREE.CylinderGeometry(0.12, 0.3, 8, 5).translate(0, 4, 0), steelDark, M(x, y + 73, z));
    b.into(scene);
    const br = [], hw = 5.05;
    for (let k = 0; k < 4; k++) {
      const a = ry + k * Math.PI / 2, cx = Math.cos(a), cz = -Math.sin(a), ex = -cz, ez = cx;
      for (let yy = 0; yy < 64; yy += 16) for (const s of [-1, 1]) {
        br.push(x + cx * hw + ex * hw * s, y + yy, z + cz * hw + ez * hw * s, x + cx * hw - ex * hw * s, y + yy + 16, z + cz * hw - ez * hw * s);
      }
    }
    scene.add(detail(lines(br, 0x3c4247, 0.9)));
  }
  // Ferry Building with its clock tower, on the Embarcadero at the foot of Market Street
  const fbMat = new THREE.MeshStandardMaterial({ color: 0xd9d2c3, roughness: 0.75, emissive: 0xffe0b0, emissiveIntensity: 0 });
  nightMats.push([fbMat, 0, 0.35]);
  const clockTex = canvasTex(128, 128, (c) => {
    c.fillStyle = '#f2ead8'; c.beginPath(); c.arc(64, 64, 62, 0, 7); c.fill();
    c.strokeStyle = '#2a2420'; c.lineWidth = 5; c.stroke();
    c.lineWidth = 3; for (let i = 0; i < 12; i++) { const a = i * Math.PI / 6; c.beginPath(); c.moveTo(64 + Math.cos(a) * 48, 64 + Math.sin(a) * 48); c.lineTo(64 + Math.cos(a) * 56, 64 + Math.sin(a) * 56); c.stroke(); }
    c.lineWidth = 6; c.beginPath(); c.moveTo(64, 64); c.lineTo(64, 26); c.stroke();
    c.lineWidth = 4; c.beginPath(); c.moveTo(64, 64); c.lineTo(94, 72); c.stroke();
  });
  const clockMat = new THREE.MeshBasicMaterial({ map: clockTex, transparent: true, color: new THREE.Color(0.8, 0.8, 0.8) });
  {
    const fb = new THREE.Group(), b = batch(), roofM = new THREE.MeshStandardMaterial({ color: 0x5d5a55, roughness: 0.7 });
    b.add(BOX0, fbMat, M(0, 0, 0, 0, 68, 5.5, 14));
    b.add(BOX0, roofM, M(0, 5.5, 0, 0, 68.6, 0.8, 14.6));
    b.add(BOX0, fbMat, M(0, 0, 0, 0, 5, 18, 5));
    b.add(BOX0, fbMat, M(0, 18, 0, 0, 5.8, 3.2, 5.8));
    b.add(BOX0, fbMat, M(0, 21.2, 0, 0, 4.2, 2.6, 4.2));
    b.add(new THREE.ConeGeometry(3.0, 3.2, 4).translate(0, 1.6, 0), roofM, M(0, 23.8, 0, Math.PI / 4));
    b.add(new THREE.CylinderGeometry(0.06, 0.06, 3, 4).translate(0, 1.5, 0), steelDark, M(0, 26.8, 0));
    b.into(fb);
    for (const [dx, dz, ry] of [[2.95, 0, Math.PI / 2], [0, 2.95, 0], [0, -2.95, Math.PI], [-2.95, 0, -Math.PI / 2]]) {
      const f = new THREE.Mesh(new THREE.CircleGeometry(1.9, 24), clockMat); f.position.set(dx, 19.6, dz); f.rotation.y = ry; fb.add(f);
    }
    const outline = [];
    for (let k = -33; k <= 33; k += 1.5) outline.push(k, 6.3, -7.4, k, 6.3, 7.4);
    fb.add(points(outline, homeLightMat));
    // along the shoreline, facing the bay
    const t = [0.57, 0.82], n = [0.82, -0.57];
    fb.rotation.y = Math.atan2(-t[1], t[0]);
    fb.position.set(855 + n[0] * 4, 2.4, 392 + n[1] * 4);
    scene.add(fb);
  }

  // ---------- piers ----------
  const pierMat = new THREE.MeshStandardMaterial({ color: 0x6d655b, roughness: 0.95 });
  const shedMat = windowify(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, emissive: 0xffd9a8 }), { floor: 1.6, bay: 1.8, wx: 0.5, wy: 0.5, lit: 0.25, glass: 0.5 });
  nightMats.push([shedMat, 0.02, 1.6]);
  const piers = [];   // [x, z, nx, nz, length, width, shed]
  {
    // Embarcadero piers from Pier 35 to the Bay Bridge, square to the seawall
    let acc = 0;
    for (let i = SHORE.findIndex(p => p[0] === 470); i < SHORE.findIndex(p => p[0] === 1020); i++) {
      const [ax, az] = SHORE[i], [bx, bz] = SHORE[i + 1], len = Math.hypot(bx - ax, bz - az), tx = (bx - ax) / len, tz = (bz - az) / len;
      for (let s = (46 - acc) % 46; s < len; s += 46) {
        const x = ax + tx * s, z = az + tz * s;
        if (Math.hypot(x - 858, z - 395) < 50) continue;
        piers.push([x, z, tz, -tx, 70 + rnd() * 25, 15, 1]);
      }
      acc = (acc + len) % 46;
    }
    piers.push([384, -78, 0, -1, 95, 28, 0], [150, -66, 0, -1, 72, 18, 1], [240, -70, 0, -1, 40, 14, 1], [72, -56, 0, -1, 70, 7, 0]);
    for (const x of [-280, -245, -210]) piers.push([x, -58, 0, -1, 56, 14, 1]);
  }
  const pierDeck = new THREE.InstancedMesh(BOX0, pierMat, piers.length), sheds = new THREE.InstancedMesh(BOX0, shedMat, piers.length);
  let ns = 0;
  piers.forEach(([x, z, nx, nz, L, W, shed], i) => {
    const ry = Math.atan2(-nz, nx), cx = x + nx * (L / 2 - 3), cz = z + nz * (L / 2 - 3);
    pierDeck.setMatrixAt(i, M(cx, -1, cz, ry, L, 2.8, W));
    if (shed) { sheds.setMatrixAt(ns, M(cx - nx * 2, 1.8, cz - nz * 2, ry, L * 0.84, 4.2, W * 0.82)); sheds.setColorAt(ns++, new THREE.Color(rnd() < 0.5 ? 0xd9cfbe : 0xcac0ae)); }
  });
  sheds.count = ns;
  scene.add(detail(pierDeck, sheds));
  {
    const b = batch(), wood = new THREE.MeshStandardMaterial({ color: 0x8a6e50, roughness: 0.85 }), ltPts = [];
    // Pier 39 shops
    for (let k = 0; k < 9; k++) b.add(BOX0, wood, M(374 + (k % 3) * 9 - 9, 1.8, -100 - Math.floor(k / 3) * 22, 0, 7, 3.4 + (k % 2), 12));
    // Municipal Pier curving round Aquatic Park
    const curve = new THREE.CatmullRomCurve3([[-100, 1.6, -35], [-103, 1.6, -110], [-92, 1.6, -165], [-62, 1.6, -196], [-25, 1.6, -204]].map(a => new THREE.Vector3(...a)));
    const N = 46;
    for (let k = 0; k < N; k++) {
      const p = curve.getPointAt(k / N), q2 = curve.getPointAt((k + 1) / N);
      b.add(BOX, pierMat, M((p.x + q2.x) / 2, 1.4, (p.z + q2.z) / 2, Math.atan2(-(q2.z - p.z), q2.x - p.x), p.distanceTo(q2) + 0.4, 1.4, 3.4));
      if (k % 3 === 0) ltPts.push(p.x, 3.6, p.z);
    }
    if (season) {
      const pp = holidayPts(), L = curve.getLength(), q = new THREE.Vector3();
      // a sagging string along the pier rail, hung from post to post
      for (let d = 0; d < L; d += 1.4) {
        curve.getPointAt(d / L, q); const g = (d % 9) / 9;
        pp[Math.round(d / 1.4) & 1].push(q.x, 3.2 - 0.6 * 4 * g * (1 - g), q.z);
      }
      // the Balclutha dressed overall: bow up over the three mastheads and down to the stern
      const ship = [[82, 3.4, -114], [82, 19.4, -108], [82, 21.4, -100], [82, 17.4, -92], [82, 3.4, -86]];
      for (let i = 0; i < ship.length - 1; i++) strand(pp, ship[i], ship[i + 1], 0.75, i === 0 || i === ship.length - 2 ? 0 : 1.1);
      holidayAdd(scene, pp);
    }
    // Balclutha, the square-rigger at Hyde Street Pier
    const hullDark = new THREE.MeshStandardMaterial({ color: 0x1d1c1b, roughness: 0.6 });
    b.add(BOX, hullDark, M(82, 1.2, -100, Math.PI / 2, 26, 3, 4.6));
    for (const [k, hm] of [[-8, 17], [0, 19], [8, 15]]) {
      b.add(new THREE.CylinderGeometry(0.12, 0.18, hm, 5).translate(0, hm / 2, 0), steelDark, M(82, 2.6, -100 + k));
      for (let yy = 7; yy < hm; yy += 3.5) b.add(BOX, steelDark, M(82, 2.6 + yy, -100 + k, 0, 7 - yy * 0.25, 0.18, 0.18));
    }
    // Marina breakwater and the St. Francis Yacht Club
    b.add(BOX, pierMat, M(-520, 0.6, -112, 0, 170, 2.4, 6));
    b.add(BOX0, new THREE.MeshStandardMaterial({ color: 0xe5dccb, roughness: 0.8 }), M(-735, 1.5, -46, 0.1, 18, 4.5, 10));
    b.into(scene);
    scene.add(points(ltPts, homeLightMat));
  }
  // small boats in the Marina and at Pier 39
  {
    const slips = [];
    for (let k = 0; k < (mobile ? 30 : 50); k++) {
      const m = k % 3 === 0;
      slips.push(m ? [345 + (k % 2) * 76, -96 - Math.floor(k / 6) * 7] : [-590 + (k % 15) * 9.5, -78 - Math.floor(k / 15) * 7]);
    }
    const hulls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2).scale(2.2, -0.7, 0.75).translate(0, 0.45, 0),
      new THREE.MeshStandardMaterial({ color: 0xf3f2ee, roughness: 0.3 }), slips.length);
    const masts = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.06, 0.06, 1, 4).translate(0, 0.5, 0), steelDark, slips.length);
    slips.forEach(([x, z], i) => { hulls.setMatrixAt(i, M(x, 0, z, Math.PI / 2)); masts.setMatrixAt(i, M(x, 0.5, z, 0, 1, 3.2 + rnd() * 2.4, 1)); });
    scene.add(detail(hulls, masts));
  }
  // trees across the Presidio
  {
    const NTR = mobile ? 160 : 300, trees = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 0), new THREE.MeshStandardMaterial({ color: 0x23311f, roughness: 1, flatShading: true }), NTR);
    let nn = 0;
    for (let k = 0; k < NTR * 6 && nn < NTR; k++) {
      const x = -1560 + rnd() * 760, z = 40 + rnd() * 520, d = shoreDist(x, z);
      if (d < 40 || fbm(x * 0.01, z * 0.01, 2) < 0.45) continue;
      const s = 4 + rnd() * 4;
      trees.setMatrixAt(nn++, M(x, landH(x, z, d) + s * 0.6, z, rnd() * 3, s, s * (1.3 + rnd() * 0.6), s));
    }
    trees.count = nn; scene.add(detail(trees));
  }

  // ---------- Ghirardelli Square: brick blocks, clock tower and the lit rooftop sign ----------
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
  const ghiB = batch(), ghiCap = new THREE.MeshStandardMaterial({ color: 0xcfc2ab, roughness: 0.8 });
  function brickBlock(parent, w, h, d, x, y, z) {
    let map = null, em = null;
    if (brickMap) {
      map = brickMap.clone(); em = brickGlow.clone();
      for (const t of [map, em]) { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(Math.max(1, Math.round(d / 9)), Math.max(1, Math.round(h / 8))); t.needsUpdate = true; }
    }
    const m = new THREE.MeshStandardMaterial({ map, color: map ? 0xffffff : 0x8a3a2a, emissiveMap: em, emissive: em ? 0xffc77e : 0x000000, emissiveIntensity: 0.05, roughness: 0.88, metalness: 0, envMapIntensity: 0.5 });
    ghiMats.push(m);
    const bk = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m); bk.position.set(x, y + h / 2, z); parent.add(bk);
    ghiB.add(BOX, ghiCap, M(x, y + h + 0.3, z, 0, w + 0.6, 0.6, d + 0.6));
  }
  const signTex = canvasTex(1024, 160, (c, w, h) => {
    c.clearRect(0, 0, w, h); c.fillStyle = '#fff';
    c.font = 'bold 132px Georgia, "Times New Roman", serif'; c.textAlign = 'center'; c.textBaseline = 'middle';
    if ('letterSpacing' in c) c.letterSpacing = '6px';
    c.fillText('GHIRARDELLI', w / 2, h / 2 + 6, w - 20);
  });
  // loaded from the site's own files (the module sits in assets/), only in a browser
  const logoTex = typeof document !== 'undefined' ? new THREE.TextureLoader().load(new URL('./brand/compass-wordmark.png', import.meta.url).href, t => { t.needsUpdate = true; }) : null;
  if (logoTex) { logoTex.colorSpace = THREE.SRGBColorSpace; logoTex.anisotropy = 8; }
  const logoMat = new THREE.MeshBasicMaterial({ map: logoTex, transparent: true, depthWrite: false, color: new THREE.Color(0.9, 0.9, 0.9) });
  const signMat = new THREE.MeshBasicMaterial({ map: signTex, transparent: true, depthWrite: false, side: THREE.DoubleSide, color: new THREE.Color(1.2, 1.2, 1.2), visible: !!signTex });
  {
    const ghi = new THREE.Group();
    const slate = new THREE.MeshStandardMaterial({ color: 0x3a3d40, roughness: 0.6, metalness: 0.3 });
    const trim = new THREE.MeshStandardMaterial({ color: 0xd6c9b1, roughness: 0.75 });
    brickBlock(ghi, 13, 15, 46, 0, 0, 0);
    brickBlock(ghi, 14, 19, 40, -17, 0, -4);
    brickBlock(ghi, 12, 11, 16, -2, 0, 31);
    brickBlock(ghi, 16, 13, 18, -16, 0, 30);
    brickBlock(ghi, 8, 30, 8, -3, 0, 31);
    ghiB.add(BOX, trim, M(-3, 32.3, 31, 0, 8.8, 4.2, 8.8));
    ghiB.add(new THREE.ConeGeometry(6.6, 9, 4), slate, M(-3, 38.9, 31, Math.PI / 4));
    ghiB.add(new THREE.CylinderGeometry(0.08, 0.25, 4, 6), slate, M(-3, 45.4, 31));
    for (const [dx, dz, ry] of [[4.45, 0, Math.PI / 2], [0, 4.45, 0], [0, -4.45, Math.PI], [-4.45, 0, -Math.PI / 2]]) {
      const f = new THREE.Mesh(new THREE.CircleGeometry(2.4, 32), clockMat); f.position.set(-3 + dx, 25.5, 31 + dz); f.rotation.y = ry; ghi.add(f);
    }
    const frameMat = new THREE.MeshStandardMaterial({ color: 0x1c1d1f, roughness: 0.6, metalness: 0.6 });
    const SY = 15.6;
    for (let z = -21; z <= 21; z += 3.5) ghiB.add(BOX, frameMat, M(3.2, SY + 4.5, z, 0, 0.25, 9, 0.25));
    for (const y of [SY + 0.6, SY + 2.8]) ghiB.add(BOX, frameMat, M(3.2, y, 0, 0, 0.25, 0.25, 44));
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(42, 6.6), signMat);
    sign.rotation.y = Math.PI / 2; sign.position.set(3.45, SY + 5.6, 0); ghi.add(sign);
    // Compass sign (James, Dec 17): the Compass Beach Street office, lower right third of the front as seen from Aquatic Park.
    // Official white wordmark (assets/brand/compass-wordmark.png, not recolored) on a slim dark fascia panel.
    // One extra draw call, kept on the detail layer so the water reflection skips it; brighter at night like a lit sign.
    if (logoTex) {
      const LW = 11, LH = LW * 69 / 458, LZ = -15.3, LY = 4.6;
      ghiB.add(BOX, frameMat, M(6.6, LY, LZ, 0, 0.24, LH + 0.6, LW + 1.2));
      const logo = new THREE.Mesh(new THREE.PlaneGeometry(LW, LH), logoMat);
      logo.rotation.y = Math.PI / 2; logo.position.set(6.76, LY, LZ); ghi.add(detail(logo));
    }
    const lampsG = [];
    for (let z = -24; z <= 40; z += 4) lampsG.push(8.5, 3.4, z);
    ghi.add(points(lampsG, homeLightMat));
    if (season) {
      const pp = holidayPts();
      // along the top of each brick block, just under the stone cap
      for (const [w, h, d, x, z] of [[13, 15, 46, 0, 0], [14, 19, 40, -17, -4], [12, 11, 16, -2, 31], [16, 13, 18, -16, 30]]) {
        const X0 = x - w / 2 - 0.35, X1 = x + w / 2 + 0.35, Z0 = z - d / 2 - 0.35, Z1 = z + d / 2 + 0.35, y = h - 0.15;
        strand(pp, [X1, y, Z0], [X1, y, Z1], 0.9);
        strand(pp, [X0, y, Z0], [X1, y, Z0], 0.9);
        strand(pp, [X0, y, Z1], [X1, y, Z1], 0.9);
      }
      // clock tower: round the belfry and down the four corners of the roof
      for (const y of [30.15, 34.45]) {
        const c = [[-7.6, 26.4], [1.6, 26.4], [1.6, 35.6], [-7.6, 35.6]];
        for (let i = 0; i < 4; i++) strand(pp, [c[i][0], y, c[i][1]], [c[(i + 1) % 4][0], y, c[(i + 1) % 4][1]], 0.8);
      }
      for (const [sx, sz] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) strand(pp, [-3 + sx * 4.67, 34.5, 31 + sz * 4.67], [-3, 43.3, 31], 0.8);
      // swags between the plaza lamps along the front
      strand(pp, [8.5, 3.3, -24], [8.5, 3.3, 40], 0.7, 0.7, 4);
      // the tree in front of the clock tower: dark green tiers wrapped in a spiral of lights, a gold star on top
      const TX = 6.8, TZ = 30, TB = 1.2, TH = 9, TR = 2.3;
      const green = new THREE.MeshStandardMaterial({ color: 0x1d3527, roughness: 0.9 });
      for (const [r, h, y] of [[TR, 4.2, TB + 2.1], [TR * 0.78, 3.6, TB + 4.4], [TR * 0.52, 3.2, TB + 6.6]]) ghiB.add(new THREE.ConeGeometry(r, h, 14), green, M(TX, y, TZ));
      ghiB.add(new THREE.CylinderGeometry(0.25, 0.3, 0.8, 6), frameMat, M(TX, TB + 0.4, TZ));
      for (let i = 0; i < 150; i++) {
        const f = i / 150, a = f * Math.PI * 2 * 7 + (hash(i, 3.7) - 0.5) * 0.5, r = TR * (1 - f) * 1.03 + 0.12;
        pp[i & 1].push(TX + Math.cos(a) * r, TB + 0.6 + f * (TH - 1.2), TZ + Math.sin(a) * r);
      }
      ghi.add(detail(points([TX, TB + TH - 0.1, TZ], treeStarMat)));
      holidayAdd(ghi, pp);
    }
    const plaza = new THREE.Mesh(new THREE.BoxGeometry(22, 8, 78), new THREE.MeshStandardMaterial({ color: 0x5b554d, roughness: 0.95 }));
    plaza.position.set(-1, -2.8, 8); ghi.add(plaza);
    ghiB.into(ghi);
    ghi.scale.setScalar(1.0);
    ghi.rotation.y = Math.PI / 2; // the sign faces north over Aquatic Park
    ghi.position.set(12, landH(12, 14), 14);
    scene.add(ghi);
  }

  // ---------- boats ----------
  // Lofted hull: length along x with the bow at +x, beam along z, sheer rising toward the bow.
  function loftHull({ L, B, sheerAft, sheerBow, depth, transom = 0.7, maxAt = 0.42, p = 0.8, rake = 0, NS = 24, NR = 10, water = 0.25, top = 0xffffff, bottom = 0x1b2a3a }) {
    const pos = [], col = [], idx = [], deck = [];
    const cT = new THREE.Color(top), cB = new THREE.Color(bottom);
    for (let i = 0; i <= NS; i++) {
      const t = i / NS, x0 = -L / 2 + t * L;
      const hb = Math.max(0.002, B / 2 * (t < maxAt ? transom + (1 - transom) * Math.sin(t / maxAt * Math.PI / 2) : Math.pow(Math.cos((t - maxAt) / (1 - maxAt) * Math.PI / 2), 0.75)));
      const sy = sheerAft + (sheerBow - sheerAft) * t * t;
      const by = -depth * (0.45 + 0.55 * Math.sin(Math.min(1, t) * Math.PI)) * (t > 0.82 ? 1 - (t - 0.82) / 0.18 * 0.9 : 1);
      for (let j = 0; j <= NR; j++) {
        const ph = -Math.PI / 2 + j / NR * Math.PI;
        const y = sy - (sy - by) * Math.pow(Math.cos(ph), p);
        const x = x0 + rake * ((y - by) / Math.max(0.01, sy - by)) * smooth(t, 0.75, 1);
        pos.push(x, y, hb * Math.sin(ph));
        const c = y < water ? cB : cT; col.push(c.r, c.g, c.b);
      }
      deck.push([x0 + rake * smooth(t, 0.75, 1), sy, hb]);
    }
    const R = NR + 1;
    for (let i = 0; i < NS; i++) for (let j = 0; j < NR; j++) { const a = i * R + j, b = a + R, c = b + 1, d = a + 1; idx.push(a, d, b, b, d, c); }
    // transom
    const ci = pos.length / 3; pos.push(-L / 2, (sheerAft - depth * 0.45) / 2, 0); col.push(cT.r, cT.g, cT.b);
    for (let j = 0; j < NR; j++) idx.push(ci, j + 1, j);
    const hull = new THREE.BufferGeometry();
    hull.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); hull.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    hull.setIndex(idx); hull.computeVertexNormals();
    const dp = [], di = [];
    deck.forEach(([x, y, hb], i) => { dp.push(x, y - 0.02, -hb * 0.98, x, y - 0.02, hb * 0.98); if (i) { const a = (i - 1) * 2; di.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } });
    const dg = new THREE.BufferGeometry(); dg.setAttribute('position', new THREE.Float32BufferAttribute(dp, 3)); dg.setIndex(di); dg.computeVertexNormals();
    return { hull, deck: dg, deckEdge: deck };
  }
  // cambered sail between tack, head and clew (local x/y), curving toward +z
  function sailGeo(tack, head, clew, camber, roach = 0.08, nu = 6, nv = 9) {
    const p = [], idx = [];
    for (let j = 0; j <= nv; j++) {
      const v = j / nv;
      const lx = tack[0] + (head[0] - tack[0]) * v, ly = tack[1] + (head[1] - tack[1]) * v;
      let rx = clew[0] + (head[0] - clew[0]) * v, ry = clew[1] + (head[1] - clew[1]) * v;
      const chord = Math.hypot(rx - lx, ry - ly), bulge = roach * Math.sin(Math.PI * v) * chord;
      rx += (rx - lx) / (chord || 1) * bulge;
      for (let i = 0; i <= nu; i++) {
        const s = i / nu;
        p.push(lx + (rx - lx) * s, ly + (ry - ly) * s, camber * chord * Math.sin(Math.PI * Math.pow(s, 0.8)) * (1 - v * 0.4));
      }
    }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + nu + 1; idx.push(a, b, a + 1, a + 1, b, b + 1); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setIndex(idx); g.computeVertexNormals();
    return g;
  }
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xf3efe6, roughness: 0.85, side: THREE.DoubleSide });
  const sailMat2 = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.6, metalness: 0.1, side: THREE.DoubleSide });
  const hullMats = new Map();
  const hullMat = c => { if (!hullMats.has(c)) hullMats.set(c, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.22, clearcoat: 0.8, clearcoatRoughness: 0.1, envMapIntensity: 1.1 })); return hullMats.get(c); };
  const deckMat = new THREE.MeshStandardMaterial({ color: 0xe9e4d8, roughness: 0.6 });
  const teak = new THREE.MeshStandardMaterial({ color: 0x9b7653, roughness: 0.7 });
  const mastLight = new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0) });
  const rigMat = new THREE.LineBasicMaterial({ color: 0x2a2c2e, transparent: true, opacity: 0.85 });
  const sbGeo = {};
  for (const hc of [0xffffff, 0x1f2c44, 0x23402f]) sbGeo[hc] = loftHull({ L: 13, B: 4, sheerAft: 1.0, sheerBow: 1.35, depth: 0.75, transom: 0.72, rake: 0.6, top: hc, bottom: hc === 0xffffff ? 0x1b2a3a : 0x8a2a1f, water: 0.2 });
  const MAIN = sailGeo([0, 2.35], [0, 17.6], [-5.4, 2.45], 0.08, 0.1);
  const JIB = sailGeo([5.9, 1.5], [1.9, 15.2], [0.2, 1.7], 0.09, 0.02);
  function sailboat(hc = 0xffffff, sails = sailMat) {
    const g = new THREE.Group(), hg = sbGeo[hc];
    g.add(new THREE.Mesh(hg.hull, hullMat(hc)), new THREE.Mesh(hg.deck, deckMat));
    const b = batch();
    b.add(BOX0, deckMat, M(0.6, 1.0, 0, 0, 4.4, 0.6, 2.5));       // cabin top
    b.add(BOX, steelDark, M(0.6, 1.4, 0, 0, 3.6, 0.22, 2.56));   // cabin ports
    b.add(BOX0, teak, M(-3.6, 1.0, 0, 0, 3.2, 0.08, 2.2));       // cockpit
    b.add(new THREE.CylinderGeometry(0.08, 0.11, 17, 8).translate(0, 8.5, 0), deckMat, M(1.0, 1.1, 0));
    b.add(BOX, deckMat, M(1.0, 10.5, 0, 0, 0.1, 0.06, 2.4));     // spreaders
    b.into(g);
    // rigging and lifelines
    const r = [], mh = 18.1, edge = hg.deckEdge;
    r.push(6.25, 1.35, 0, 1.0, mh * 0.94, 0, -6.4, 1.0, 0, 1.0, mh, 0);
    for (const s of [-1, 1]) r.push(1.0, 1.15, s * 1.85, 1.0, 10.5, s * 1.2, 1.0, 10.5, s * 1.2, 1.0, mh * 0.94, 0, 1.0, 1.15, s * 1.85, 1.0, mh * 0.6, 0);
    for (let i = 1; i < edge.length; i++) for (const s of [-1, 1]) { const [x0, y0, b0] = edge[i - 1], [x1, y1, b1] = edge[i]; r.push(x0, y0 + 0.7, s * b0, x1, y1 + 0.7, s * b1); }
    g.add(detail(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(r, 3)), rigMat)));
    const boom = new THREE.Group(); boom.position.set(1.0, 0, 0);
    const bm = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 5.6, 6), deckMat); bm.rotation.z = Math.PI / 2; bm.position.set(-2.8, 2.35, 0);
    const main = new THREE.Mesh(MAIN, sails);
    boom.add(bm, main);
    const jibP = new THREE.Group(); jibP.position.set(5.9, 0, 0);
    const jib = new THREE.Mesh(JIB, sails); jib.position.x = -5.9; jibP.add(jib);
    const ml = new THREE.Mesh(new THREE.SphereGeometry(0.16, 6, 6), mastLight); ml.position.set(1.0, mh + 0.2, 0);
    g.add(boom, jibP, ml);
    g.rotation.order = 'YXZ';
    g.scale.setScalar(0.47);
    scene.add(g);
    return { g, boom, main, jibP, jib, side: 1 };
  }
  // reaching back and forth across the westerly wind on long ellipses: [x, z, along, across, speed, phase, hull, sails]
  const SAIL_COURSES = [[1300, -40, 90, 22, 0.011, 0], [960, -150, 110, 26, -0.009, 2], [700, -260, 120, 24, 0.010, 4], [520, -420, 90, 20, -0.012, 1],
    [220, -330, 100, 20, 0.010, 3.4], [-140, -300, 120, 25, -0.009, 5], [-330, -260, 80, 18, 0.012, 0.7], [-700, -300, 120, 24, 0.010, 2.6],
    [-1200, -330, 110, 22, -0.010, 4.2], [-1460, -560, 120, 26, 0.009, 1.5], [180, -560, 140, 30, 0.008, 3]];
  // The fleet (James, Dec 17: "just a few" more, after asking for fewer earlier). Every boat sits where the scroll camera
  // actually sees it, spread along the route so no shot is crowded: two off the Embarcadero in the opening shot
  // (north of the Bay Bridge, clear of the piers), one west of Alcatraz (off to the side, never in front of the island),
  // two off Aquatic Park and Crissy Field, one toward the Golden Gate in the last shots. Phones get the first three.
  // The last two hide as soon as the automatic quality drop starts (level 1, also older laptops from the start), so a
  // slower machine keeps full sharpness and bloom with the same 4 boats as before (see setQuality). [course, hull, sails]
  const FLEET = [
    [[950, 120, 60, 16, 0.011, 1.2], 0xffffff, sailMat],            // off the Embarcadero, opening shot
    [[-300, -690, 90, 20, -0.010, 2.2], 0x1f2c44, sailMat],         // west of Alcatraz
    [SAIL_COURSES[8], 0xffffff, sailMat],                           // off Crissy Field
    [SAIL_COURSES[5], 0xffffff, sailMat2],                          // off Aquatic Park and Fort Mason
    [[1100, 250, 50, 14, -0.012, 3.1], 0x23402f, sailMat],          // toward the Bay Bridge, opening shot
    [SAIL_COURSES[9], 0xffffff, sailMat]                            // toward the Golden Gate, last shots
  ];
  const sailboats = FLEET.slice(0, mobile ? 3 : FLEET.length).map(([c, hc, sm]) => ({ ...sailboat(hc, sm), c }));
  const EXTRA_BOATS = 4; // boats from this index on are the first to go on a struggling machine

  // luxury motor yacht
  const yWhite = new THREE.MeshPhysicalMaterial({ color: 0xf7f7f5, roughness: 0.18, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.2 });
  const yGlass = new THREE.MeshStandardMaterial({ color: 0x0c1117, roughness: 0.04, metalness: 0.95, emissive: 0xffd2a0, emissiveIntensity: 0.02, envMapIntensity: 1.6 });
  const yNavy = new THREE.MeshStandardMaterial({ color: 0x14202e, roughness: 0.3, metalness: 0.2 });
  function sideProfile(pts, depth, bevel = 0.15) {
    const s = new THREE.Shape(); s.moveTo(pts[0][0], pts[0][1]); for (const [x, y] of pts.slice(1)) s.lineTo(x, y);
    const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 12, steps: 1 });
    g.translate(0, 0, -depth / 2);
    return g;
  }
  const yacht = new THREE.Group(), yLights = [], navLights = [];
  {
    const hg = loftHull({ L: 46, B: 9.2, sheerAft: 3.1, sheerBow: 4.9, depth: 2.6, transom: 0.86, maxAt: 0.38, p: 0.45, rake: 3.2, NS: 32, NR: 12, water: -0.62, top: 0xf7f7f5, bottom: 0x14202e });
    yacht.add(new THREE.Mesh(hg.hull, new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06, envMapIntensity: 1.25 })));
    yacht.add(new THREE.Mesh(hg.deck, teak));
    const b = batch();
    b.add(sideProfile([[-15, 3.0], [-15, 6.0], [5, 6.0], [11.5, 3.0]], 8.0), yWhite);
    b.add(sideProfile([[-11, 6.0], [-11, 8.7], [2.6, 8.7], [7.4, 6.0]], 7.2), yWhite);
    b.add(sideProfile([[-8, 8.7], [-8, 10.9], [-1, 10.9], [2.4, 8.7]], 6.0, 0.1), yWhite);
    b.add(BOX, yWhite, M(-12.5, 8.85, 0, 0, 7, 0.3, 7.4));                          // aft overhang of the upper deck
    b.add(BOX, yWhite, M(-6, 12.9, 0, 0, 10, 0.25, 6.4));                           // flybridge hardtop
    for (const [px, pz] of [[-10.6, -2.9], [-10.6, 2.9], [-1.6, -2.9], [-1.6, 2.9]]) b.add(BOX, yWhite, M(px, 11.9, pz, 0, 0.2, 2, 0.2));
    b.add(BOX, yWhite, M(-4.4, 13.9, 0, 0, 1.4, 2.0, 3.4, 0, 0.2));                 // radar arch
    for (const z of [-1.0, 1.0]) b.add(new THREE.SphereGeometry(0.6, 14, 10), yWhite, M(-4.6, 15.2, z));
    b.add(BOX, teak, M(-23.6, -0.4, 0, 0, 2.6, 0.35, 7.8));                          // swim platform
    b.add(sideProfile([[-14.4, 3.8], [-14.4, 5.4], [5.6, 5.4], [10.4, 3.8]], 8.3, 0), yGlass);
    b.add(sideProfile([[-10.4, 6.6], [-10.4, 8.1], [3.0, 8.1], [6.3, 6.6]], 7.5, 0), yGlass);
    b.add(sideProfile([[-7.5, 9.3], [-7.5, 10.4], [-0.8, 10.4], [1.6, 9.3]], 6.3, 0), yGlass);
    for (const s of [-1, 1]) for (const x of [-13, -6, 1]) b.add(BOX, yGlass, M(x, 1.9, s * 4.55, 0, 5.2, 0.55, 0.06)); // hull windows
    const tender = loftHull({ L: 5, B: 2, sheerAft: 0.5, sheerBow: 0.6, depth: 0.35, transom: 0.85, NS: 10, NR: 6, top: 0xe8e8e6, bottom: 0x2a2a2a });
    b.into(yacht);
    const tm = new THREE.Mesh(tender.hull, hullMat(0xe8e8e6)); tm.position.set(-13.5, 9.1, 0); yacht.add(tm);
    const rail = [], edge = hg.deckEdge;
    for (let i = 1; i < edge.length; i++) for (const s of [-1, 1]) { const [x0, y0, b0] = edge[i - 1], [x1, y1, b1] = edge[i]; rail.push(x0, y0 + 1.0, s * b0 * 0.97, x1, y1 + 1.0, s * b1 * 0.97); }
    for (const s of [-1, 1]) rail.push(-11, 9.8, s * 3.5, 2.6, 9.8, s * 3.5);
    yacht.add(new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(rail, 3)), new THREE.LineBasicMaterial({ color: 0xc9ccd0 })));
    for (let x = -14; x <= 8; x += 2) yLights.push(x, 3.3, 4.3, x, 3.3, -4.3);
    yLights.push(-4.6, 16, 0);
    yacht.add(points(yLights, homeLightMat));
    for (const [z, c] of [[-4.5, new THREE.Color(9, 0.4, 0.3)], [4.5, new THREE.Color(0.3, 9, 0.8)]]) {
      const m = new THREE.MeshBasicMaterial({ color: new THREE.Color(0, 0, 0) }); navLights.push([m, c]);
      const s = new THREE.Mesh(new THREE.SphereGeometry(0.22, 6, 6), m); s.position.set(5.5, 6.2, z); yacht.add(s);
    }
    // soft white wake and the blue glow of the underwater lights
    const wakeTex = canvasTex(128, 256, (c, w, h) => {
      const gr = c.createLinearGradient(0, 0, 0, h); gr.addColorStop(0, 'rgba(255,255,255,0.85)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = gr; c.beginPath(); c.moveTo(w * 0.32, 0); c.lineTo(w * 0.68, 0); c.lineTo(w, h); c.lineTo(0, h); c.fill();
      c.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 260; i++) { c.fillStyle = `rgba(0,0,0,${hash(i, 1) * 0.6})`; c.fillRect(hash(i, 2) * w, hash(i, 3) * h, 3 + hash(i, 4) * 6, 2 + hash(i, 5) * 5); }
    }, false);
    if (wakeTex) {
      const wake = new THREE.Mesh(new THREE.PlaneGeometry(13, 70), new THREE.MeshBasicMaterial({ map: wakeTex, transparent: true, depthWrite: false, opacity: 0.62, color: 0xdfe6ea }));
      wake.rotation.x = -Math.PI / 2; wake.rotation.z = -Math.PI / 2; wake.position.set(-58, -0.9, 0); yacht.add(wake);
    }
  }
  const glowTex = canvasTex(64, 64, (c, w, h) => { const gr = c.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = gr; c.fillRect(0, 0, w, h); }, false);
  const uwMat = new THREE.MeshBasicMaterial({ map: glowTex, color: new THREE.Color(0, 0, 0), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, visible: !!glowTex });
  { const uw = new THREE.Mesh(new THREE.PlaneGeometry(20, 14), uwMat); uw.rotation.x = -Math.PI / 2; uw.position.set(-22, -0.95, 0); yacht.add(uw); }
  yacht.rotation.order = 'YXZ';
  yacht.scale.setScalar(0.52);
  scene.add(yacht);

  // windsurfers off Crissy Field
  const WS_COLORS = [0xe8402a, 0xf2c230, 0x1aa6a0, 0xd6337c, 0xf07c1e, 0x3b6fd8];
  const boardMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f2, roughness: 0.3 });
  const wetsuit = new THREE.MeshStandardMaterial({ color: 0x1b1e24, roughness: 0.7 });
  const WSAIL = sailGeo([0, 0.5], [0, 4.8], [-2.5, 1.9], 0.07, 0.12);
  function windsurfer(i) {
    const g = new THREE.Group();
    const board = new THREE.Mesh(new THREE.SphereGeometry(1, 14, 6).scale(1.35, 0.07, 0.34), boardMat); board.position.y = 0.06; g.add(board);
    const rig = new THREE.Group(); rig.position.set(0.25, 0.1, 0);
    const sm = new THREE.MeshStandardMaterial({ color: WS_COLORS[i % WS_COLORS.length], roughness: 0.5, side: THREE.DoubleSide, transparent: true, opacity: 0.95 });
    const sail = new THREE.Mesh(WSAIL, sm);
    const mast = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.05, 4.8, 5).translate(0, 2.4, 0), deckMat);
    const boom = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 2.5, 5), wetsuit); boom.rotation.z = Math.PI / 2 + 0.05; boom.position.set(-1.25, 1.8, 0);
    rig.add(sail, mast, boom);
    const sailor = new THREE.Group(); sailor.position.set(-0.45, 0.1, 0);
    const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.17, 1.0, 4, 8), wetsuit); body.position.y = 0.85; sailor.add(body);
    const headM = new THREE.Mesh(new THREE.SphereGeometry(0.13, 8, 6), wetsuit); headM.position.y = 1.62; sailor.add(headM);
    g.add(rig, sailor);
    g.rotation.order = 'YXZ';
    g.scale.setScalar(0.62);
    scene.add(detail(g));
    return { g, rig, sail, sailor, side: 1 };
  }
  const WS_COURSES = [[-1150, -110, 70, 12, 0.034, 0], [-1040, -170, 80, 10, -0.03, 2], [-950, -95, 60, 10, 0.038, 4], [-880, -210, 75, 12, -0.032, 1],
    [-1260, -200, 70, 12, 0.03, 3], [-1010, -270, 80, 14, -0.028, 5]];
  const surfers = WS_COURSES.slice(0, mobile ? 0 : 3).map((c, i) => ({ ...windsurfer(i), c }));

  // ---------- city lights ----------
  const streetMat = glowPts(new THREE.Color(5, 3.2, 1.6), 1.1);
  {
    const pts = [];
    for (let k = 0, n = 0; k < 20000 && n < (mobile ? 1400 : 2600); k++) {
      const x = -1500 + rnd() * 2650, z = -80 + rnd() * 1900, d = shoreDist(x, z);
      if (d < 4 || rnd() > Math.exp(-d / 500) + 0.15) continue;
      pts.push(x, landH(x, z, d) + 1.2, z); n++;
    }
    for (let i = SHORE.findIndex(p => p[0] === -820); i < SHORE.findIndex(p => p[0] === 1100); i++) {
      const [ax, az] = SHORE[i], [bx, bz] = SHORE[i + 1], len = Math.hypot(bx - ax, bz - az);
      for (let s = 0; s < len; s += 5) { const x = ax + (bx - ax) * s / len, z = az + (bz - az) * s / len; pts.push(x - (bz - az) / len * 4, 3.6, z + (bx - ax) / len * 4); }
    }
    for (let k = 0; k < (mobile ? 500 : 900); k++) pts.push(2350 + rnd() * 900, 2 + rnd() * 6, -1800 + rnd() * 3200); // Oakland and Berkeley across the bay
    for (let k = 0; k < (mobile ? 120 : 220); k++) pts.push(-1450 + rnd() * 600, 3 + rnd() * 25, -1500 - rnd() * 250); // Sausalito
    scene.add(points(pts, streetMat));
  }

  // ---------- animation ----------
  const tmp = new THREE.Vector3();
  function sail(o, cx, cz, A, Bw, sp, ph, t, dt, y0 = 0.15, heelMax = 0.2) {
    const a = ph + t * sp;
    const x = cx + Bw * Math.sin(a), z = cz + A * Math.cos(a);
    const dx = Bw * Math.cos(a) * Math.sign(sp), dz = -A * Math.sin(a) * Math.sign(sp);
    const th = Math.atan2(-dz, dx);
    const target = Math.sin(th) >= 0 ? 1 : -1;         // wind from the west: leeward side in boat terms
    o.side += (target - o.side) * Math.min(1, dt * 0.8);
    o.g.position.set(x, y0 + Math.sin(t * 1.3 + ph) * 0.06, z);
    o.g.rotation.y = th;
    o.g.rotation.x = o.side * heelMax + Math.sin(t * 0.9 + ph) * 0.02;
    o.g.rotation.z = Math.sin(t * 0.7 + ph) * 0.015;
    return o.side;
  }
  function update(t, n, dt = 0.016) {
    for (const [m, day, nite] of nightMats) m.emissiveIntensity = day + (nite - day) * n;
    lampMat.color.copy(lampWarm).multiplyScalar(0.15 + n * 0.85);
    carHeadMat.opacity = carTailMat.opacity = Math.min(1, Math.max(0, n * 1.6 - 0.1));
    if (carHeadMat.opacity > 0) for (const { cars, dir, attr, y } of ggTraffic) {
      cars.forEach((c, i) => {
        const x = ((((c.x0 + dir * c.v * t) + 400) % 800) + 800) % 800 - 400; // wraps from one end of the bridge to the other
        attr.setXYZ(i, x, y, c.dz);
      });
      attr.needsUpdate = true;
    }
    beaconMat.color.setRGB(Math.sin(t * 2.6) > -0.3 ? 14 : 0.4, 0.6, 0.3);
    whiteBeacon.color.setScalar(Math.sin(t * 1.7) > 0 ? 3 + n * 9 : 0.5);
    alcBeacon.color.setScalar((t % 5) < 0.3 ? 4 + n * 16 : 0.2 * n);
    homeLightMat.opacity = Math.min(1, n * 1.5);
    if (season) {
      const on = 0.18 + 0.82 * Math.min(1, n * 1.6); // faint in the golden-hour opening, full once the sky goes dark
      holidayA.opacity = on * (0.88 + 0.12 * Math.sin(t * 1.3));
      holidayB.opacity = on * (0.88 + 0.12 * Math.sin(t * 1.3 + 2.1));
      treeStarMat.opacity = on * (0.9 + 0.1 * Math.sin(t * 2.4));
    }
    streetMat.opacity = Math.min(1, n * 1.3);
    bayLightMat.opacity = Math.min(1, n * 1.4) * (0.75 + 0.25 * Math.sin(t * 2.1));
    ecLineMat.color.setScalar(n * 5);
    crownMat.emissiveIntensity = n * (2.2 + 0.6 * Math.sin(t * 0.8));
    mastLight.color.setScalar(n * 8);
    signMat.color.setScalar(1.1 + n * 5.5);
    logoMat.color.setScalar(0.9 + n * 2.6);
    clockMat.color.setScalar(0.8 + n * 1.6);
    for (const m of ghiMats) m.emissiveIntensity = 0.05 + n * 2.2;
    yGlass.emissiveIntensity = 0.02 + n * 1.4;
    uwMat.color.setRGB(0.1 * n, 0.9 * n, 2.4 * n);
    for (const [m, c] of navLights) m.color.copy(c).multiplyScalar(n);
    for (const b of sailboats) {
      if (!b.g.visible) continue;
      const [cx, cz, A, Bw, sp, ph] = b.c, s = sail(b, cx, cz, A, Bw, sp, ph, t, dt, 0.12, 0.2);
      b.boom.rotation.y = s * 0.38; b.main.scale.z = s; b.jibP.rotation.y = s * 0.22; b.jib.scale.z = s;
    }
    for (const w of surfers) {
      const [cx, cz, A, Bw, sp, ph] = w.c, s = sail(w, cx, cz, A, Bw, sp, ph, t, dt, 0.05, 0.04);
      w.rig.rotation.set(-s * 0.32, s * 0.55, 0.12, 'YXZ'); w.sail.scale.z = s;
      w.sailor.position.z = -s * 0.22; w.sailor.rotation.x = -s * 0.5;
    }
    {
      const a = 0.4 + t * 0.03, A = 14, Bw = 5; // slow loop in Aquatic Park, framed with Ghirardelli
      const x = 15 + A * Math.cos(a), z = -62 + Bw * Math.sin(a), dx = -A * Math.sin(a), dz = Bw * Math.cos(a);
      yacht.position.set(x, 0.55 + Math.sin(t * 0.9) * 0.03, z); // waterline sits about 1 hull unit up the white topsides
      yacht.rotation.set(Math.sin(t * 0.7) * 0.01, Math.atan2(-dz, dx), Math.sin(t * 0.55) * 0.012, 'YXZ');
    }
  }
  // called by scene.js when the automatic quality drop steps down; any step leaves the extra boats out
  function setQuality(level) { sailboats.forEach((b, i) => { b.g.visible = !(level >= 1 && i >= EXTRA_BOATS); }); }
  return { update, landH, shoreDist, DETAIL, setQuality };
}
