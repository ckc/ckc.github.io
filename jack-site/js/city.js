import * as THREE from "three";

const CITIES = {
  toronto: {
    clear: 0x05080f,
    fog: 0x071018,
    fogDensity: 0.0095,
    water: 0x0a1824,
    signal: 0x5eb8e8,
    ground: 0x0a0c10,
    facadeDark: 0x121820,
    facadeMid: 0x1c2838,
    facadeGlass: 0x2a4058,
    facadeWhite: 0xd8dde6,
    facadeBlack: 0x0e1014,
    windowWarm: "#ffd6a0",
    windowCool: "#9ecfff",
    windowGap: "#0a0e14",
  },
  hongkong: {
    clear: 0x08050a,
    fog: 0x120814,
    fogDensity: 0.0105,
    water: 0x081018,
    signal: 0xff5c21,
    ground: 0x0b090e,
    facadeDark: 0x161018,
    facadeMid: 0x2a2030,
    facadeGlass: 0x3a3048,
    facadeWhite: 0xe8dcc8,
    facadeBlack: 0x100c12,
    windowWarm: "#ffb060",
    windowCool: "#ff8a4a",
    windowGap: "#0c0810",
  },
};

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexMat(color, extras = {}) {
  return new THREE.MeshStandardMaterial({
    color,
    roughness: extras.roughness ?? 0.55,
    metalness: extras.metalness ?? 0.25,
    emissive: extras.emissive ?? 0x000000,
    emissiveIntensity: extras.emissiveIntensity ?? 0,
    ...extras,
  });
}

/** Smooth glass curtain-wall texture (not chunky nearest-neighbor pixels). */
function makeFacadeTexture(theme, { cols = 14, rows = 22, litChance = 0.62 } = {}) {
  const w = 256;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");

  // Base glass body
  const grad = ctx.createLinearGradient(0, 0, w, h);
  grad.addColorStop(0, "#15202c");
  grad.addColorStop(1, "#0c121a");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);

  const cw = w / cols;
  const ch = h / rows;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const lit = Math.random() < litChance;
      if (!lit) {
        ctx.fillStyle = theme.windowGap;
        ctx.globalAlpha = 0.55;
        ctx.fillRect(x * cw + 1, y * ch + 1, cw - 2, ch - 2);
        ctx.globalAlpha = 1;
        continue;
      }
      const warm = Math.random() > 0.42;
      ctx.fillStyle = warm ? theme.windowWarm : theme.windowCool;
      ctx.globalAlpha = 0.35 + Math.random() * 0.5;
      // inset pane with soft edge
      ctx.fillRect(x * cw + 2, y * ch + 2, cw - 4, ch - 4);
      ctx.globalAlpha = 1;
    }
  }

  // Mullion grid
  ctx.strokeStyle = "rgba(255,255,255,0.06)";
  ctx.lineWidth = 1;
  for (let x = 0; x <= cols; x++) {
    ctx.beginPath();
    ctx.moveTo(x * cw, 0);
    ctx.lineTo(x * cw, h);
    ctx.stroke();
  }
  for (let y = 0; y <= rows; y++) {
    ctx.beginPath();
    ctx.moveTo(0, y * ch);
    ctx.lineTo(w, y * ch);
    ctx.stroke();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.anisotropy = 4;
  tex.needsUpdate = true;
  return tex;
}

function glassMat(theme, tex, repeatX = 1, repeatY = 2) {
  const map = tex.clone();
  map.repeat.set(repeatX, repeatY);
  map.needsUpdate = true;
  return new THREE.MeshStandardMaterial({
    color: theme.facadeGlass,
    map,
    emissiveMap: map,
    emissive: new THREE.Color(theme.windowCool),
    emissiveIntensity: 0.55,
    roughness: 0.35,
    metalness: 0.55,
  });
}

function addBox(group, w, h, d, x, y, z, mat) {
  const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
  mesh.position.set(x, y + h / 2, z);
  group.add(mesh);
  return mesh;
}

function addCylinder(group, rTop, rBot, h, x, y, z, mat, radial = 16) {
  const mesh = new THREE.Mesh(new THREE.CylinderGeometry(rTop, rBot, h, radial), mat);
  mesh.position.set(x, y + h / 2, z);
  group.add(mesh);
  return mesh;
}

/** Stepped office tower (Toronto financial / HK podium style). */
function makeSetbackTower(theme, tex, { width, depth, tiers, x, z, matKind = "glass" }) {
  const g = new THREE.Group();
  let y = 0;
  let w = width;
  let d = depth;
  tiers.forEach((tier, i) => {
    const mat =
      matKind === "white"
        ? hexMat(theme.facadeWhite, { roughness: 0.4, metalness: 0.15, emissive: 0xffffff, emissiveIntensity: 0.04 })
        : matKind === "black"
          ? hexMat(theme.facadeBlack, { roughness: 0.45, metalness: 0.4, emissive: theme.signal, emissiveIntensity: 0.05 })
          : glassMat(theme, tex, 1 + i * 0.15, tier.h / 12);
    addBox(g, w, tier.h, d, 0, y, 0, mat);
    y += tier.h;
    w *= tier.shrink ?? 0.88;
    d *= tier.shrink ?? 0.88;
  });
  // antenna / crown
  addCylinder(g, 0.12, 0.22, 4 + Math.random() * 6, 0, y, 0, hexMat(theme.signal, { emissive: theme.signal, emissiveIntensity: 0.8 }), 6);
  g.position.set(x, 0, z);
  return g;
}

function createTorontoLandmarks(theme, tex) {
  const g = new THREE.Group();
  const steel = hexMat(0xc5cdd8, { metalness: 0.65, roughness: 0.3, emissive: theme.signal, emissiveIntensity: 0.12 });
  const white = hexMat(theme.facadeWhite, { roughness: 0.38, metalness: 0.12 });
  const black = hexMat(theme.facadeBlack, { metalness: 0.5, roughness: 0.4 });
  const concrete = hexMat(0x8a9098, { roughness: 0.85, metalness: 0.05 });

  // --- CN Tower (west-center, defining silhouette) ---
  const cn = new THREE.Group();
  // tripod legs
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 - Math.PI / 6;
    const leg = new THREE.Mesh(
      new THREE.CylinderGeometry(0.45, 1.1, 18, 8),
      steel
    );
    leg.position.set(Math.cos(ang) * 3.2, 9, Math.sin(ang) * 3.2);
    leg.rotation.z = Math.cos(ang) * 0.22;
    leg.rotation.x = Math.sin(ang) * 0.22;
    cn.add(leg);
  }
  addCylinder(cn, 1.0, 1.6, 28, 0, 14, 0, steel, 10);
  // main pod (Skypod)
  const pod = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.8, 3.2, 24), hexMat(0xe8eef5, { metalness: 0.4, roughness: 0.25, emissive: theme.signal, emissiveIntensity: 0.25 }));
  pod.position.y = 44;
  cn.add(pod);
  const podGlass = new THREE.Mesh(new THREE.CylinderGeometry(4.5, 4.5, 1.6, 24, 1, true), glassMat(theme, tex, 3, 1));
  podGlass.position.y = 44;
  cn.add(podGlass);
  addCylinder(cn, 0.35, 0.85, 12, 0, 46, 0, steel, 8);
  // SkyPod upper / Space Deck ring
  const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.35, 8, 24), hexMat(0xd0d8e4, { emissive: theme.signal, emissiveIntensity: 0.35 }));
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 52;
  cn.add(ring);
  addCylinder(cn, 0.08, 0.28, 22, 0, 56, 0, hexMat(0xf2f5fa, { emissive: theme.signal, emissiveIntensity: 0.55 }), 6);
  cn.position.set(-22, 0, -6);
  g.add(cn);

  // --- First Canadian Place (white slab, financial peak) ---
  const fcp = makeSetbackTower(theme, tex, {
    width: 12,
    depth: 12,
    x: 8,
    z: -18,
    matKind: "white",
    tiers: [
      { h: 18, shrink: 1 },
      { h: 22, shrink: 0.95 },
      { h: 20, shrink: 0.92 },
      { h: 12, shrink: 0.9 },
    ],
  });
  // flat crown bar (BMO sign suggestion)
  addBox(fcp, 8, 1.2, 8, 0, 72, 0, hexMat(theme.signal, { emissive: theme.signal, emissiveIntensity: 0.45 }));
  g.add(fcp);

  // --- TD Centre black Mies towers ---
  [[-2, -28, 38], [6, -32, 32], [0, -36, 26]].forEach(([x, z, h], i) => {
    const t = new THREE.Group();
    addBox(t, 9 - i, h, 9 - i, 0, 0, 0, black);
    // subtle glass strip
    addBox(t, 9.05 - i, h * 0.9, 0.15, 0, h * 0.05, 4.6 - i * 0.4, glassMat(theme, tex, 1, h / 10));
    t.position.set(x, 0, z);
    g.add(t);
  });

  // --- Scotia Plaza-ish stepped red-brown tower ---
  const scotia = makeSetbackTower(theme, tex, {
    width: 10,
    depth: 10,
    x: 20,
    z: -22,
    tiers: [
      { h: 14, shrink: 0.95 },
      { h: 18, shrink: 0.9 },
      { h: 16, shrink: 0.88 },
      { h: 10, shrink: 0.85 },
    ],
  });
  scotia.traverse((o) => {
    if (o.isMesh && o.material && o.material.color) {
      o.material = hexMat(0x4a3030, { metalness: 0.3, roughness: 0.45, map: glassMat(theme, tex).map, emissive: 0x402018, emissiveIntensity: 0.15 });
    }
  });
  g.add(scotia);

  // --- City Hall twin curved towers + saucer ---
  const hall = new THREE.Group();
  const curveMat = concrete;
  const left = new THREE.Mesh(new THREE.CylinderGeometry(3.5, 4.2, 22, 16, 1, false, 0, Math.PI * 0.85), curveMat);
  left.position.set(-5, 11, 0);
  left.rotation.y = 0.4;
  const right = new THREE.Mesh(new THREE.CylinderGeometry(2.8, 3.4, 18, 16, 1, false, 0, Math.PI * 0.85), curveMat);
  right.position.set(5, 9, 1);
  right.rotation.y = -0.5;
  const saucer = new THREE.Mesh(new THREE.CylinderGeometry(5, 5.5, 1.4, 24), hexMat(0xb8c0c8, { roughness: 0.5 }));
  saucer.position.set(0, 3, 2);
  hall.add(left, right, saucer);
  hall.position.set(28, 0, -8);
  g.add(hall);

  // --- Rogers Centre dome (west of CN) ---
  const dome = new THREE.Mesh(
    new THREE.SphereGeometry(14, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.48),
    hexMat(0x9aa3ae, { metalness: 0.55, roughness: 0.35, emissive: 0x223040, emissiveIntensity: 0.08 })
  );
  dome.position.set(-38, 0.2, 8);
  g.add(dome);
  addBox(g, 22, 4, 22, -38, 0, 8, concrete);

  return g;
}

function createHongKongLandmarks(theme, tex) {
  const g = new THREE.Group();
  const glass = () => glassMat(theme, tex, 1.2, 2.4);
  const warmGlass = hexMat(0x3a2a28, { metalness: 0.5, roughness: 0.3, emissive: theme.signal, emissiveIntensity: 0.2, map: tex.clone() });

  // --- IFC-like twin towers (Central) ---
  const ifc1 = makeSetbackTower(theme, tex, {
    width: 11,
    depth: 11,
    x: -10,
    z: -12,
    tiers: [
      { h: 16, shrink: 0.97 },
      { h: 20, shrink: 0.94 },
      { h: 22, shrink: 0.9 },
      { h: 18, shrink: 0.86 },
      { h: 10, shrink: 0.8 },
    ],
  });
  g.add(ifc1);
  const ifc2 = makeSetbackTower(theme, tex, {
    width: 9,
    depth: 9,
    x: 2,
    z: -8,
    tiers: [
      { h: 14, shrink: 0.96 },
      { h: 18, shrink: 0.92 },
      { h: 16, shrink: 0.88 },
      { h: 12, shrink: 0.84 },
    ],
  });
  g.add(ifc2);

  // --- Bank of China-inspired faceted tower ---
  const boc = new THREE.Group();
  const bocMat = hexMat(0xd8e0ea, { metalness: 0.45, roughness: 0.32, emissive: 0x406080, emissiveIntensity: 0.12 });
  // stacked truncated pyramids / tapering boxes with diagonal feel
  const stages = [
    { y: 0, w: 14, h: 14 },
    { y: 14, w: 12, h: 14 },
    { y: 28, w: 10, h: 14 },
    { y: 42, w: 8, h: 12 },
    { y: 54, w: 5.5, h: 10 },
  ];
  stages.forEach((s, i) => {
    const box = addBox(boc, s.w, s.h, s.w, 0, s.y, 0, bocMat);
    box.rotation.y = (i % 2) * 0.12;
  });
  // X-bracing suggestion with thin bars
  const braceMat = hexMat(theme.signal, { emissive: theme.signal, emissiveIntensity: 0.55 });
  for (let i = 0; i < 4; i++) {
    const bar = new THREE.Mesh(new THREE.BoxGeometry(0.25, 58, 0.25), braceMat);
    bar.position.set((i < 2 ? -1 : 1) * 3, 29, (i % 2 ? -1 : 1) * 3);
    bar.rotation.z = (i < 2 ? 1 : -1) * 0.18;
    boc.add(bar);
  }
  boc.position.set(18, 0, -16);
  g.add(boc);

  // --- ICC-like massive block (Kowloon side, across water feel → south) ---
  const icc = makeSetbackTower(theme, tex, {
    width: 16,
    depth: 12,
    x: -6,
    z: 28,
    tiers: [
      { h: 20, shrink: 0.98 },
      { h: 24, shrink: 0.95 },
      { h: 22, shrink: 0.92 },
      { h: 16, shrink: 0.88 },
      { h: 8, shrink: 0.85 },
    ],
  });
  g.add(icc);

  // --- Center + notch tower (SWFC-ish bottle opener) ---
  const notch = new THREE.Group();
  addBox(notch, 10, 48, 10, 0, 0, 0, glass());
  // carved notch near top
  addBox(notch, 10.2, 8, 3, 0, 40, 4, hexMat(theme.clear, { transparent: true, opacity: 0, depth: false }));
  const hole = new THREE.Mesh(new THREE.BoxGeometry(12, 7, 4), hexMat(0x050508));
  hole.position.set(0, 44, 5);
  notch.add(hole);
  addCylinder(notch, 0.15, 0.4, 14, 0, 48, 0, hexMat(theme.signal, { emissive: theme.signal, emissiveIntensity: 0.7 }), 6);
  notch.position.set(32, 0, -4);
  g.add(notch);

  // --- The Center / circular office ---
  const round = new THREE.Group();
  addCylinder(round, 5.5, 6.2, 36, 0, 0, 0, glass(), 20);
  addCylinder(round, 0.2, 0.5, 8, 0, 36, 0, hexMat(theme.signal, { emissive: theme.signal, emissiveIntensity: 0.6 }), 6);
  round.position.set(-28, 0, -4);
  g.add(round);

  return g;
}

function createFillerDistrict(theme, tex, city, landmarksFootprint) {
  const g = new THREE.Group();
  const rand = mulberry32(city === "hongkong" ? 90 : 21);
  const beaconAnchors = [];

  const isToronto = city === "toronto";
  // Grid denser for HK, waterfront-biased heights
  const xMin = -55;
  const xMax = 55;
  const zMin = isToronto ? -48 : -40;
  const zMax = isToronto ? 40 : 50;
  const step = isToronto ? 9.5 : 7.2;

  const occupied = (x, z) => landmarksFootprint.some(([lx, lz, r]) => Math.hypot(x - lx, z - lz) < r);

  for (let x = xMin; x <= xMax; x += step) {
    for (let z = zMin; z <= zMax; z += step) {
      if (occupied(x, z)) continue;
      // leave harbor band emptier
      if (z > 55) continue;
      const chance = isToronto ? 0.55 : 0.78;
      if (rand() > chance) continue;

      const waterfront = z > 15;
      const core = Math.hypot(x, z + 10) < 28;
      let h;
      if (isToronto) {
        h = core ? 18 + rand() * 28 : waterfront ? 10 + rand() * 16 : 6 + rand() * 14;
      } else {
        h = core ? 28 + rand() * 36 : waterfront ? 22 + rand() * 30 : 12 + rand() * 22;
      }

      const w = 3.5 + rand() * (isToronto ? 5 : 4);
      const d = 3.5 + rand() * (isToronto ? 5 : 4);
      const px = x + (rand() - 0.5) * 2;
      const pz = z + (rand() - 0.5) * 2;

      const style = rand();
      let building;
      if (style > 0.72 && h > 20) {
        building = makeSetbackTower(theme, tex, {
          width: w,
          depth: d,
          x: px,
          z: pz,
          tiers: [
            { h: h * 0.28, shrink: 0.96 },
            { h: h * 0.32, shrink: 0.92 },
            { h: h * 0.26, shrink: 0.88 },
            { h: h * 0.14, shrink: 0.85 },
          ],
        });
      } else if (style > 0.45) {
        building = new THREE.Group();
        addBox(building, w, h, d, 0, 0, 0, glassMat(theme, tex, w / 6, h / 10));
        if (rand() > 0.5) addCylinder(building, 0.1, 0.2, 2 + rand() * 5, 0, h, 0, hexMat(theme.signal, { emissive: theme.signal, emissiveIntensity: 0.5 }), 5);
        building.position.set(px, 0, pz);
      } else {
        // podium + tower (very HK / condo)
        building = new THREE.Group();
        addBox(building, w * 1.35, Math.min(6, h * 0.2), d * 1.35, 0, 0, 0, hexMat(theme.facadeMid, { roughness: 0.7 }));
        addBox(building, w * 0.85, h, d * 0.85, 0, Math.min(6, h * 0.2), 0, glassMat(theme, tex, 1, h / 11));
        building.position.set(px, 0, pz);
      }
      g.add(building);

      if (h > (isToronto ? 30 : 40) && beaconAnchors.length < 3) {
        beaconAnchors.push(new THREE.Vector3(px, h + 3, pz));
      }
    }
  }

  // Ensure 3 beacons
  while (beaconAnchors.length < 3) {
    beaconAnchors.push(new THREE.Vector3((rand() - 0.5) * 40, 35 + rand() * 20, -10 + rand() * 20));
  }

  return { group: g, beaconAnchors };
}

function createGround(theme, city) {
  const group = new THREE.Group();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(340, 340),
    hexMat(theme.ground, { roughness: 1, metalness: 0 })
  );
  ground.rotation.x = -Math.PI / 2;
  group.add(ground);

  // Harbor / lake Ontario south
  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(340, city === "hongkong" ? 100 : 110),
    new THREE.MeshStandardMaterial({
      color: theme.water,
      metalness: 0.82,
      roughness: 0.22,
      emissive: theme.water,
      emissiveIntensity: 0.18,
    })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0.04, city === "hongkong" ? 78 : 88);
  group.add(water);

  // Pier / harbour edge strip
  const quay = new THREE.Mesh(
    new THREE.BoxGeometry(280, 0.6, 4),
    hexMat(0x2a3038, { roughness: 0.9 })
  );
  quay.position.set(0, 0.3, city === "hongkong" ? 52 : 58);
  group.add(quay);

  // HK: ridge / mountain silhouette behind
  if (city === "hongkong") {
    const ridge = new THREE.Mesh(
      new THREE.BoxGeometry(200, 28, 18),
      hexMat(0x0a060c, { roughness: 1 })
    );
    ridge.position.set(0, 8, -70);
    group.add(ridge);
  }

  return group;
}

function createStars() {
  const count = 900;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 190 + Math.random() * 140;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(Math.random()) * 0.55;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) + 25;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(
    geo,
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.5, sizeAttenuation: true, transparent: true, opacity: 0.7, depthWrite: false })
  );
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}
function smoothstep(t) {
  return t * t * (3 - 2 * t);
}
function sectionProgress() {
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  if (maxScroll <= 0) return 0;
  return Math.min(1, Math.max(0, window.scrollY / maxScroll));
}

function disposeObject(root) {
  root.traverse((obj) => {
    if (obj.geometry) obj.geometry.dispose?.();
    const mats = obj.material ? (Array.isArray(obj.material) ? obj.material : [obj.material]) : [];
    mats.forEach((m) => {
      m.map?.dispose?.();
      m.emissiveMap?.dispose?.();
      m.dispose?.();
    });
  });
}

export function createEngine({ root, canvas, reducedMotion = false, mobile = false, city = "toronto" }) {
  let theme = CITIES[city] || CITIES.toronto;
  let disposed = false;
  let activeProject = -1;
  let currentCity = city;
  let pointer = { x: 0, y: 0, active: false };

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: !mobile,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(theme.clear, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.35 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(theme.fog, theme.fogDensity);

  const camera = new THREE.PerspectiveCamera(40, window.innerWidth / window.innerHeight, 0.1, 520);

  const hemi = new THREE.HemisphereLight(0xb8d4ff, 0x0a0a10, 0.5);
  const key = new THREE.DirectionalLight(0xffffff, 0.65);
  key.position.set(50, 90, 30);
  const fill = new THREE.DirectionalLight(0x8899aa, 0.25);
  fill.position.set(-40, 30, 40);
  const rim = new THREE.DirectionalLight(theme.signal, 0.4);
  rim.position.set(-25, 50, -50);
  scene.add(hemi, key, fill, rim);

  const cityRoot = new THREE.Group();
  scene.add(cityRoot);
  const stars = createStars();
  scene.add(stars);

  let beaconAnchors = [];
  let pickMeshes = [];

  function rebuildCity(nextCity) {
    currentCity = nextCity;
    theme = CITIES[nextCity] || CITIES.toronto;
    renderer.setClearColor(theme.clear, 1);
    scene.fog.color.setHex(theme.fog);
    scene.fog.density = theme.fogDensity;
    rim.color.setHex(theme.signal);

    while (cityRoot.children.length) {
      const child = cityRoot.children.pop();
      disposeObject(child);
    }
    pickMeshes = [];

    const tex = makeFacadeTexture(theme, {
      cols: nextCity === "hongkong" ? 16 : 12,
      rows: nextCity === "hongkong" ? 28 : 22,
      litChance: nextCity === "hongkong" ? 0.7 : 0.58,
    });

    cityRoot.add(createGround(theme, nextCity));

    const footprints =
      nextCity === "toronto"
        ? [
            [-22, -6, 16],
            [8, -18, 14],
            [-2, -30, 14],
            [20, -22, 12],
            [28, -8, 12],
            [-38, 8, 18],
          ]
        : [
            [-10, -12, 16],
            [2, -8, 12],
            [18, -16, 16],
            [-6, 28, 18],
            [32, -4, 12],
            [-28, -4, 12],
          ];

    const landmarks =
      nextCity === "toronto" ? createTorontoLandmarks(theme, tex) : createHongKongLandmarks(theme, tex);
    cityRoot.add(landmarks);

    const filler = createFillerDistrict(theme, tex, nextCity, footprints);
    cityRoot.add(filler.group);
    beaconAnchors = filler.beaconAnchors;

    // Prefer landmark tops as beacons
    if (nextCity === "toronto") {
      beaconAnchors = [
        new THREE.Vector3(-22, 72, -6), // CN
        new THREE.Vector3(8, 74, -18), // FCP
        new THREE.Vector3(20, 58, -22), // Scotia-ish
      ];
    } else {
      beaconAnchors = [
        new THREE.Vector3(-10, 86, -12), // IFC
        new THREE.Vector3(18, 66, -16), // BoC
        new THREE.Vector3(-6, 90, 28), // ICC
      ];
    }

    landmarks.traverse((o) => {
      if (o.isMesh) pickMeshes.push(o);
    });
    filler.group.traverse((o) => {
      if (o.isMesh) pickMeshes.push(o);
    });
  }

  rebuildCity(city);

  const beacons = Array.from(root.querySelectorAll("[data-beacon-label]"));
  const reticle = root.querySelector("[data-reticle]");
  const reticleTag = root.querySelector("[data-reticle-tag]");
  const projectRows = () => Array.from(document.querySelectorAll("[data-project-row]"));

  const raycaster = new THREE.Raycaster();
  const ndc = new THREE.Vector2();
  const _v = new THREE.Vector3();

  function onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
  }
  function onPointerMove(e) {
    pointer.x = e.clientX;
    pointer.y = e.clientY;
    pointer.active = true;
  }
  function onPointerLeave() {
    pointer.active = false;
    if (reticle) reticle.style.opacity = "0";
  }

  window.addEventListener("resize", onResize);
  window.addEventListener("pointermove", onPointerMove, { passive: true });
  window.addEventListener("pointerleave", onPointerLeave);

  document.addEventListener("pointerover", (e) => {
    const row = e.target.closest?.("[data-project-row]");
    if (row) activeProject = Number(row.dataset.projectIndex ?? -1);
  });
  document.addEventListener("pointerout", (e) => {
    if (e.target.closest?.("[data-project-row]")) activeProject = -1;
  });

  let smooth = 0;
  let raf = 0;

  function updateCamera(t) {
    const p = smoothstep(t);
    const angle = lerp(-0.65, 1.95, p);
    const radius = lerp(105, 52, p);
    const height = lerp(16, 58, p);
    const lookY = lerp(12, 28, p);
    const cx = Math.sin(angle) * radius;
    const cz = Math.cos(angle) * radius;
    const mouseX = pointer.active ? (pointer.x / window.innerWidth - 0.5) * 6 : 0;
    const mouseY = pointer.active ? (pointer.y / window.innerHeight - 0.5) * 4 : 0;
    camera.position.set(cx + mouseX * 0.35, height - mouseY * 0.25, cz);
    camera.lookAt(mouseX * 0.12, lookY, currentCity === "hongkong" ? -6 : -10);
    cityRoot.rotation.y = lerp(0, 0.12, p);
  }

  function updateBeacons() {
    beacons.forEach((el, i) => {
      const anchor = beaconAnchors[i];
      if (!anchor) {
        el.style.opacity = "0";
        return;
      }
      _v.copy(anchor).project(camera);
      const visible = _v.z < 1 && Math.abs(_v.x) < 1.2 && Math.abs(_v.y) < 1.2;
      const x = (_v.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-_v.y * 0.5 + 0.5) * window.innerHeight;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      const on = activeProject === i;
      el.dataset.active = on ? "true" : "false";
      el.style.opacity = visible ? (on ? "1" : "0.55") : "0";
    });
    projectRows().forEach((row, i) => row.classList.toggle("is-scene-active", activeProject === i));
  }

  function updateReticle() {
    if (!reticle || !pointer.active || mobile) {
      if (reticle) reticle.style.opacity = "0";
      return;
    }
    ndc.x = (pointer.x / window.innerWidth) * 2 - 1;
    ndc.y = -(pointer.y / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = raycaster.intersectObjects(pickMeshes, false);
    reticle.style.transform = `translate3d(${pointer.x}px, ${pointer.y}px, 0)`;
    if (hits.length) {
      reticle.dataset.state = "building";
      reticle.style.opacity = "1";
      if (reticleTag) {
        reticleTag.textContent = currentCity === "hongkong" ? "Hong Kong tower" : "Toronto tower";
      }
    } else {
      reticle.dataset.state = "idle";
      reticle.style.opacity = "0.3";
      if (reticleTag) reticleTag.textContent = "";
    }
  }

  function frame() {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const target = sectionProgress();
    smooth += (target - smooth) * (reducedMotion ? 1 : 0.07);
    updateCamera(smooth);
    updateBeacons();
    updateReticle();
    stars.rotation.y += 0.00012;
    renderer.render(scene, camera);
  }

  root.dataset.ready = "true";
  frame();

  return {
    setCity(next) {
      rebuildCity(next);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      disposeObject(cityRoot);
      renderer.dispose();
      delete root.dataset.ready;
    },
  };
}
