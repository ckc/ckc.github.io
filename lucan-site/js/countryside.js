import * as THREE from "three";

/**
 * Rural point-cloud engine for Whalen Corners / Lucan Biddulph.
 * Concession grid + farm fabric + heritage landmarks + road/tour transit.
 */

const THEME = {
  clear: 0x050506,
  fogNear: 45,
  fogFar: 260,
  base: new THREE.Color(0xe8e4dc),
  signal: new THREE.Color(0xc9a05a),
  label: "WHALEN CORNERS",
};

/** Scene origin: 35489 Mitchell Line, Lucan Biddulph */
const ORIGIN = { lat: 43.2622483, lon: -81.3613619 };
/** Metres → scene units (compressed so Lucan ~10 km stays in frame) */
const M_PER_UNIT = 85;

const TYPE = { structure: 0, window: 1, ground: 2, water: 3, tree: 4, horizon: 5, landmark: 6 };

function toXZ(lat, lon) {
  const cos = Math.cos((ORIGIN.lat * Math.PI) / 180);
  const x = ((lon - ORIGIN.lon) * 111320 * cos) / M_PER_UNIT;
  const z = (-(lat - ORIGIN.lat) * 111320) / M_PER_UNIT;
  return { x, z };
}

/** Real nearby landmarks (WGS84 → scene). */
const PLACES = {
  whalen: { ...toXZ(43.2622483, -81.3613619), name: "Whalen Corners", h: 14 },
  donnelly: { ...toXZ(43.2336873, -81.3811306), name: "Donnelly Homestead", h: 12 },
  stPatrick: { ...toXZ(43.17396, -81.36976), name: "St Patrick’s Church", h: 28 },
  museum: { ...toXZ(43.18799, -81.40388), name: "Donnelly Museum", h: 16 },
  arena: { ...toXZ(43.19088, -81.4114), name: "Lucan Arena", h: 18 },
  granton: { ...toXZ(43.21798, -81.30137), name: "Granton", h: 22 },
};

function transitRoutes() {
  const w = PLACES.whalen;
  const d = PLACES.donnelly;
  const m = PLACES.museum;
  const g = PLACES.granton;
  const a = PLACES.arena;
  return [
    {
      // Mitchell Line — east–west past Whalen toward Granton
      name: "Mitchell Line",
      speed: 0.07,
      cars: 2,
      pts: [
        [w.x - 70, 0.45, w.z + 2],
        [w.x - 25, 0.45, w.z + 0.5],
        [w.x, 0.5, w.z],
        [w.x + 30, 0.45, w.z - 1],
        [g.x - 8, 0.5, g.z + 2],
        [g.x + 15, 0.45, g.z],
      ],
    },
    {
      // Heritage tour — Whalen → Donnelly → Lucan museum/arena
      name: "Heritage Tour",
      speed: 0.055,
      cars: 1,
      pts: [
        [w.x, 0.55, w.z],
        [w.x - 4, 0.55, w.z + 18],
        [d.x + 2, 0.55, d.z - 6],
        [d.x, 0.6, d.z],
        [d.x - 6, 0.55, d.z + 22],
        [m.x + 4, 0.55, m.z - 8],
        [m.x, 0.6, m.z],
        [a.x, 0.55, a.z],
      ],
    },
    {
      // Richmond Street / village loop vibe through Lucan
      name: "Lucan Main",
      speed: 0.09,
      cars: 2,
      pts: [
        [PLACES.stPatrick.x + 18, 0.5, PLACES.stPatrick.z - 12],
        [PLACES.stPatrick.x + 4, 0.5, PLACES.stPatrick.z],
        [m.x + 8, 0.5, m.z + 4],
        [m.x, 0.5, m.z],
        [a.x + 2, 0.5, a.z + 2],
        [a.x - 10, 0.5, a.z - 4],
      ],
    },
  ];
}

function samplePolyline(pts, spacing = 1.2) {
  const out = [];
  let distAcc = 0;
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i];
    const b = pts[i + 1];
    const seg = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) || 0.001;
    const n = Math.max(1, Math.round(seg / spacing));
    for (let k = 0; k < n; k++) {
      const t = k / n;
      out.push({
        x: a[0] + (b[0] - a[0]) * t,
        y: a[1] + (b[1] - a[1]) * t,
        z: a[2] + (b[2] - a[2]) * t,
        t: distAcc + seg * t,
      });
    }
    distAcc += seg;
  }
  const last = pts[pts.length - 1];
  out.push({ x: last[0], y: last[1], z: last[2], t: distAcc });
  return { samples: out, length: distAcc };
}

function createTransitLayer(theme) {
  const routes = transitRoutes();
  const positions = [];
  const pathT = [];
  const routeId = [];
  const kind = [];

  routes.forEach((route, ri) => {
    const { samples, length } = samplePolyline(route.pts, 1.15);
    samples.forEach((s) => {
      positions.push(s.x, s.y, s.z);
      pathT.push(length > 0 ? s.t / length : 0);
      routeId.push(ri);
      kind.push(0);
    });
    const beads = samplePolyline(route.pts, 0.6).samples;
    beads.forEach((s) => {
      positions.push(s.x, s.y + 0.15, s.z);
      pathT.push(length > 0 ? s.t / length : 0);
      routeId.push(ri);
      kind.push(1);
    });
  });

  const speeds = routes.map((r) => r.speed);
  const cars = routes.map((r) => r.cars);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute("aPathT", new THREE.Float32BufferAttribute(pathT, 1));
  geo.setAttribute("aRoute", new THREE.Float32BufferAttribute(routeId, 1));
  geo.setAttribute("aKind", new THREE.Float32BufferAttribute(kind, 1));

  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uSignal: { value: theme.signal.clone() },
      uIntro: { value: 0 },
      uSpeed0: { value: speeds[0] || 0.08 },
      uSpeed1: { value: speeds[1] || 0.08 },
      uSpeed2: { value: speeds[2] || 0.08 },
      uCars0: { value: cars[0] || 2 },
      uCars1: { value: cars[1] || 1 },
      uCars2: { value: cars[2] || 2 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      uniform vec3 uSignal;
      uniform float uIntro;
      uniform float uSpeed0;
      uniform float uSpeed1;
      uniform float uSpeed2;
      uniform float uCars0;
      uniform float uCars1;
      uniform float uCars2;
      attribute float aPathT;
      attribute float aRoute;
      attribute float aKind;
      varying vec3 vColor;
      varying float vAlpha;

      float routeSpeed() {
        if (aRoute < 0.5) return uSpeed0;
        if (aRoute < 1.5) return uSpeed1;
        return uSpeed2;
      }
      float routeCars() {
        if (aRoute < 0.5) return uCars0;
        if (aRoute < 1.5) return uCars1;
        return uCars2;
      }

      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * mv;
        float speed = routeSpeed();
        float nCars = routeCars();
        float carPhase = fract(aPathT * nCars - uTime * speed * nCars);
        bool isTrack = aKind < 0.5;
        float head = 1.0 - smoothstep(0.0, 0.045, carPhase);
        float body = (1.0 - smoothstep(0.0, 0.12, carPhase)) * (1.0 - head);
        float trail = (1.0 - smoothstep(0.05, 0.38, carPhase)) * 0.55;
        float pulse = head * 1.0 + body * 0.75 + trail * 0.35;
        float ping = 1.0 - smoothstep(0.0, 0.08, abs(fract(aPathT * 0.5 + uTime * 0.08) - 0.5) * 2.0);
        ping *= 0.35;
        if (isTrack) {
          vColor = mix(vec3(0.35), uSignal, 0.4);
          vAlpha = 0.14 * uIntro;
          gl_PointSize = clamp(1.15 * uPixelRatio, 0.8, 3.5);
        } else {
          vColor = mix(uSignal, vec3(1.0, 0.94, 0.82), head * 0.65);
          vAlpha = clamp((pulse + ping) * uIntro, 0.0, 1.0);
          gl_PointSize = clamp((2.2 + head * 3.5 + trail * 1.2) * uPixelRatio, 1.2, 11.0);
        }
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if (r > 0.5) discard;
        float a = smoothstep(0.5, 0.1, r);
        a *= a;
        gl_FragColor = vec4(vColor, vAlpha * a);
      }
    `,
  });

  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  return { points, material: mat };
}

class PointBuilder {
  constructor(density = 1) {
    this.density = density;
    this.positions = [];
    this.types = [];
    this.rands = [];
    this.delays = [];
  }

  push(x, y, z, type = 0) {
    if (![x, y, z].every(Number.isFinite)) return;
    this.positions.push(x, y, z);
    this.types.push(type);
    this.rands.push(Math.random());
    const d = Math.hypot(x, z);
    this.delays.push(Math.min(0.85, Number.isFinite(d) ? d / 160 : 0));
  }

  line(x0, y0, z0, x1, y1, z1, spacing, type) {
    const dx = x1 - x0;
    const dy = y1 - y0;
    const dz = z1 - z0;
    const len = Math.hypot(dx, dy, dz) || 0.001;
    const n = Math.max(1, Math.round(len / Math.max(0.35, spacing)));
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      this.push(x0 + dx * t, y0 + dy * t, z0 + dz * t, type);
    }
  }

  building(ring, h, { windows = true, scatter = 0.12, landmark = false } = {}) {
    const dens = this.density;
    const pts = ring.length >= 3 ? ring : null;
    if (!pts) return;
    const typeStruct = landmark ? TYPE.landmark : TYPE.structure;
    const typeWin = landmark ? TYPE.landmark : TYPE.window;
    const edgeStep = (landmark ? 0.28 : 0.55) / dens;
    const floorStep = (landmark ? 0.7 : 1.2) / dens;

    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      this.line(a[0], 0, a[1], a[0], h, a[1], edgeStep, typeStruct);
      if (landmark) {
        this.line(a[0] + 0.04, 0, a[1] + 0.04, a[0] + 0.04, h, a[1] + 0.04, edgeStep * 1.1, typeStruct);
      }
      this.line(a[0], h, a[1], b[0], h, b[1], edgeStep, typeStruct);
      if (h > (landmark ? 8 : 12)) {
        const floors = landmark ? 2.8 : 4.5;
        for (let y = floors; y < h - 0.6; y += floors) {
          this.line(a[0], y, a[1], b[0], y, b[1], floorStep, TYPE.structure);
        }
      }
      const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (windows && edgeLen > (landmark ? 1.8 : 2.6)) {
        const cols = Math.max(1, Math.round(edgeLen / (landmark ? 1.8 : 2.8)));
        for (let c = 1; c < cols; c++) {
          const t = c / cols;
          const x = a[0] + (b[0] - a[0]) * t;
          const z = a[1] + (b[1] - a[1]) * t;
          this.line(x, 1.2, z, x, h - 1.0, z, (landmark ? 1.3 : 2.0) / dens, typeWin);
        }
      }
      const count = Math.round(edgeLen * h * scatter * dens * (landmark ? 1 : 0.65));
      for (let k = 0; k < count; k++) {
        const t = Math.random();
        const y = Math.random() * h;
        const isWin = windows && y > 3 && Math.random() > (landmark ? 0.7 : 0.84);
        this.push(a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t, isWin ? typeWin : typeStruct);
      }
    }

    const xs = pts.map((p) => p[0]);
    const zs = pts.map((p) => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const roofN = Math.round((maxX - minX) * (maxZ - minZ) * (landmark ? 0.05 : 0.03) * dens);
    for (let i = 0; i < roofN; i++) {
      this.push(minX + Math.random() * (maxX - minX), h, minZ + Math.random() * (maxZ - minZ), typeStruct);
    }
  }

  /** Ontario concession grid — long E–W lines + N–S sideroads. */
  concessionGrid(extent, majorStep, minorStep) {
    for (let z = -extent; z <= extent; z += majorStep) {
      this.line(-extent, 0.03, z, extent, 0.03, z, 1.4, TYPE.ground);
    }
    for (let x = -extent; x <= extent; x += majorStep) {
      this.line(x, 0.03, -extent, x, 0.03, extent, 1.4, TYPE.ground);
    }
    for (let z = -extent; z <= extent; z += minorStep) {
      if (Math.abs(z % majorStep) < 0.01) continue;
      this.line(-extent * 0.85, 0.02, z, extent * 0.85, 0.02, z, 2.2, TYPE.ground);
    }
  }

  fieldDots(cx, cz, w, d, n) {
    for (let i = 0; i < n; i++) {
      this.push(cx + (Math.random() - 0.5) * w, 0.08 + Math.random() * 0.15, cz + (Math.random() - 0.5) * d, TYPE.ground);
    }
  }

  treeCluster(cx, cz, count, spread) {
    for (let i = 0; i < count; i++) {
      const ang = Math.random() * Math.PI * 2;
      const r = Math.random() * spread;
      const x = cx + Math.cos(ang) * r;
      const z = cz + Math.sin(ang) * r;
      const h = 4 + Math.random() * 7;
      this.line(x, 0, z, x, h, z, 0.55, TYPE.tree);
      const crown = 3 + Math.floor(Math.random() * 5);
      for (let k = 0; k < crown; k++) {
        const a = (k / crown) * Math.PI * 2;
        this.push(x + Math.cos(a) * 1.2, h * 0.75, z + Math.sin(a) * 1.2, TYPE.tree);
      }
    }
  }

  farmstead(x, z, scale = 1) {
    const s = scale;
    const house = [
      [x - 2.2 * s, z - 1.6 * s],
      [x + 2.2 * s, z - 1.6 * s],
      [x + 2.2 * s, z + 1.6 * s],
      [x - 2.2 * s, z + 1.6 * s],
    ];
    this.building(house, 6 + Math.random() * 3, { windows: true, scatter: 0.1, landmark: false });
    const barn = [
      [x + 5 * s, z - 2.5 * s],
      [x + 10 * s, z - 2.5 * s],
      [x + 10 * s, z + 2.5 * s],
      [x + 5 * s, z + 2.5 * s],
    ];
    this.building(barn, 8 + Math.random() * 4, { windows: false, scatter: 0.08, landmark: false });
    this.treeCluster(x - 6 * s, z + 4 * s, 3 + Math.floor(Math.random() * 3), 4);
  }

  silo(x, z, h = 18) {
    const L = TYPE.landmark;
    const rings = Math.round(10 * this.density);
    const rows = Math.round(h * 1.4 * this.density);
    for (let i = 0; i <= rows; i++) {
      const y = (h * i) / rows;
      const rad = 1.6 - (y / h) * 0.15;
      for (let k = 0; k < rings; k++) {
        const a = (k / rings) * Math.PI * 2;
        this.push(x + Math.cos(a) * rad, y, z + Math.sin(a) * rad, L);
      }
    }
    this.line(x, h, z, x, h + 3, z, 0.35, L);
  }

  steeple(x, z, baseH = 18) {
    const L = TYPE.landmark;
    const nave = [
      [x - 4, z - 6],
      [x + 4, z - 6],
      [x + 4, z + 6],
      [x - 4, z + 6],
    ];
    this.building(nave, baseH, { windows: true, scatter: 0.14, landmark: true });
    const tower = [
      [x - 2.2, z - 7.5],
      [x + 2.2, z - 7.5],
      [x + 2.2, z - 4.5],
      [x - 2.2, z - 4.5],
    ];
    this.building(tower, baseH + 10, { windows: true, scatter: 0.12, landmark: true });
    this.line(x, baseH + 10, z - 6, x, baseH + 18, z - 6, 0.3, L);
  }

  arenaHall(x, z) {
    const hall = [
      [x - 9, z - 14],
      [x + 9, z - 14],
      [x + 9, z + 14],
      [x - 9, z + 14],
    ];
    this.building(hall, 14, { windows: true, scatter: 0.1, landmark: true });
  }

  horizon(radius, count) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const y = 4 + Math.random() * 14;
      this.push(Math.cos(a) * radius, y, Math.sin(a) * radius, TYPE.horizon);
    }
  }

  toGeometry() {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute("position", new THREE.Float32BufferAttribute(this.positions, 3));
    geo.setAttribute("aType", new THREE.Float32BufferAttribute(this.types, 1));
    geo.setAttribute("aRand", new THREE.Float32BufferAttribute(this.rands, 1));
    geo.setAttribute("aDelay", new THREE.Float32BufferAttribute(this.delays, 1));
    geo.computeBoundingSphere();
    if (geo.boundingSphere && !Number.isFinite(geo.boundingSphere.radius)) {
      geo.boundingSphere.center.set(0, 20, 40);
      geo.boundingSphere.radius = 280;
    }
    return geo;
  }
}

function createPointMaterial(theme) {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    uniforms: {
      uTime: { value: 0 },
      uPixelRatio: { value: Math.min(window.devicePixelRatio || 1, 2) },
      uFogNear: { value: theme.fogNear },
      uFogFar: { value: theme.fogFar },
      uBase: { value: theme.base.clone() },
      uSignal: { value: theme.signal.clone() },
      uIntro: { value: 0 },
      uSize: { value: 1.5 },
      uPointer: { value: new THREE.Vector2(10, 10) },
      uGlow: { value: 0 },
      uAspect: { value: 1 },
      uHover: { value: new THREE.Vector4(0, 0, -999, 0) },
      uHoverAmt: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uPixelRatio;
      uniform float uFogNear;
      uniform float uFogFar;
      uniform vec3 uBase;
      uniform vec3 uSignal;
      uniform float uIntro;
      uniform float uSize;
      uniform vec2 uPointer;
      uniform float uGlow;
      uniform float uAspect;
      uniform vec4 uHover;
      uniform float uHoverAmt;
      attribute float aType;
      attribute float aRand;
      attribute float aDelay;
      varying vec3 vColor;
      varying float vAlpha;

      float fogFactor(float depth) {
        return 1.0 - smoothstep(uFogNear, uFogFar, depth) * 0.78;
      }

      void main() {
        vec3 p = position;
        float k = clamp((uIntro - aDelay) / 0.4, 0.0, 1.0);
        k = 1.0 - pow(1.0 - k, 3.0);
        p.y *= k;

        bool isWater = aType > 2.5 && aType < 3.5;
        bool isTree = aType > 3.5 && aType < 4.5;
        bool isHorizon = aType > 4.5 && aType < 5.5;
        bool isLandmark = aType > 5.5;
        bool isWindow = aType > 0.5 && aType < 1.5;
        bool isGround = aType > 1.5 && aType < 2.5;
        bool isFabric = aType < 0.5;

        float hover = 0.0;
        if (uHoverAmt > 0.01) {
          float hd = distance(p.xz, uHover.xy);
          hover = (1.0 - smoothstep(0.0, uHover.z, hd)) * uHoverAmt;
          if (p.y < uHover.w) hover *= 0.35 + 0.65 * (p.y / max(uHover.w, 1.0));
        }

        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        gl_Position = projectionMatrix * mv;
        float depth = -mv.z;
        vec2 sp = gl_Position.xy / max(gl_Position.w, 0.0001);
        float glow = (1.0 - smoothstep(0.0, 0.1, length((sp - uPointer) * vec2(uAspect, 1.0)))) * uGlow;

        float baseA =
          isLandmark ? 0.98 :
          isFabric ? 0.5 :
          isWindow ? 0.28 + 0.1 * sin(uTime * 1.2 + aRand * 28.0) :
          isGround ? 0.22 :
          isTree ? 0.38 :
          isWater ? 0.14 :
          isHorizon ? 0.1 : 0.4;

        vec3 col = uBase;
        if (isFabric) col = mix(uBase, vec3(0.76, 0.78, 0.82), 0.25);
        if (isWindow) col = mix(vec3(0.72, 0.74, 0.78), uSignal, 0.4 + 0.2 * aRand);
        if (isLandmark) col = mix(uBase, vec3(1.0), 0.55);
        if (isGround) col = mix(uBase, vec3(0.55, 0.58, 0.5), 0.3);
        if (isTree) col = mix(uBase, vec3(0.55, 0.65, 0.48), 0.35);
        col = mix(col, uSignal, clamp(glow * 0.75 + hover * 0.7, 0.0, 1.0));

        float gain = isLandmark ? 1.15 : mix(1.0, 1.35, smoothstep(80.0, 300.0, depth));
        vColor = col * (0.75 + 0.28 * fogFactor(depth)) * gain;
        vAlpha = clamp(baseA * fogFactor(depth) * k + glow * 0.25 + hover * 0.3, 0.0, 1.0);

        float size = uSize * uPixelRatio;
        if (isLandmark) size *= 1.55;
        else if (isFabric) size *= 1.0;
        else if (isTree) size *= 0.95;
        else if (isWindow) size *= 0.82;
        else size *= 0.62;
        size *= mix(1.2, 0.68, smoothstep(30.0, 220.0, depth));
        gl_PointSize = clamp(size, isLandmark ? 1.1 : 0.75, isLandmark ? 11.0 : 7.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if (r > 0.48) discard;
        float a = smoothstep(0.48, 0.12, r);
        a *= a;
        gl_FragColor = vec4(vColor, vAlpha * a);
      }
    `,
  });
}

function buildCountryside(mobile = false) {
  const dens = mobile ? 0.65 : 1;
  const builder = new PointBuilder(dens);
  const hoverTargets = [];
  const beacons = [];

  // Concession fabric
  builder.concessionGrid(130, 22, 11);
  builder.horizon(200, mobile ? 80 : 140);

  // Field texture blocks
  for (let i = 0; i < (mobile ? 28 : 48); i++) {
    const fx = (Math.random() - 0.5) * 200;
    const fz = (Math.random() - 0.35) * 180;
    builder.fieldDots(fx, fz, 14 + Math.random() * 18, 10 + Math.random() * 14, Math.round(40 * dens));
  }

  // Scattered farmsteads on the grid
  const farms = [
    [18, -12], [-28, 14], [42, 28], [-48, -20], [22, 48], [-16, 62],
    [55, -35], [-62, 40], [8, -40], [-38, 78], [70, 50], [-20, 100],
    [35, 90], [-55, 110], [12, 30], [-70, -8],
  ];
  farms.forEach(([x, z], i) => {
    if (mobile && i > 9) return;
    builder.farmstead(x, z, 0.85 + Math.random() * 0.35);
  });

  // Tree lines along sideroads
  for (let t = 0; t < (mobile ? 8 : 14); t++) {
    const tx = (Math.random() - 0.5) * 160;
    const tz = Math.random() * 140;
    builder.treeCluster(tx, tz, 5 + Math.floor(Math.random() * 6), 8);
  }

  // —— Landmarks ——
  const w = PLACES.whalen;
  builder.farmstead(w.x, w.z, 1.15);
  builder.silo(w.x + 12, w.z - 3, 20);
  builder.treeCluster(w.x - 8, w.z + 6, 6, 5);
  hoverTargets.push({ x: w.x, y: w.h * 0.55, z: w.z, name: w.name, h: w.h, hitPx: 56 });
  beacons.push({ x: w.x, y: w.h + 4, z: w.z, name: w.name });

  const d = PLACES.donnelly;
  builder.farmstead(d.x, d.z, 1.05);
  builder.building(
    [
      [d.x - 3, d.z - 4],
      [d.x + 3, d.z - 4],
      [d.x + 3, d.z + 4],
      [d.x - 3, d.z + 4],
    ],
    10,
    { windows: true, scatter: 0.14, landmark: true }
  );
  builder.treeCluster(d.x + 8, d.z, 8, 7);
  hoverTargets.push({ x: d.x, y: d.h * 0.55, z: d.z, name: d.name, h: d.h, hitPx: 52 });
  beacons.push({ x: d.x, y: d.h + 4, z: d.z, name: d.name });

  const sp = PLACES.stPatrick;
  builder.steeple(sp.x, sp.z, 16);
  hoverTargets.push({ x: sp.x, y: sp.h * 0.55, z: sp.z, name: sp.name, h: sp.h, hitPx: 58 });
  beacons.push({ x: sp.x, y: sp.h + 6, z: sp.z, name: sp.name });

  const mu = PLACES.museum;
  builder.building(
    [
      [mu.x - 5, mu.z - 4],
      [mu.x + 5, mu.z - 4],
      [mu.x + 5, mu.z + 4],
      [mu.x - 5, mu.z + 4],
    ],
    14,
    { windows: true, scatter: 0.13, landmark: true }
  );
  hoverTargets.push({ x: mu.x, y: mu.h * 0.55, z: mu.z, name: mu.name, h: mu.h, hitPx: 50 });

  const ar = PLACES.arena;
  builder.arenaHall(ar.x, ar.z);
  hoverTargets.push({ x: ar.x, y: ar.h * 0.55, z: ar.z, name: ar.name, h: ar.h, hitPx: 54 });

  const g = PLACES.granton;
  builder.farmstead(g.x - 6, g.z, 0.95);
  builder.silo(g.x, g.z, 24);
  builder.silo(g.x + 5, g.z + 2, 20);
  builder.building(
    [
      [g.x - 4, g.z + 8],
      [g.x + 8, g.z + 8],
      [g.x + 8, g.z + 14],
      [g.x - 4, g.z + 14],
    ],
    12,
    { windows: true, scatter: 0.1, landmark: true }
  );
  hoverTargets.push({ x: g.x, y: g.h * 0.55, z: g.z, name: g.name, h: g.h, hitPx: 50 });

  // Lucan village fabric near museum / church
  for (let i = 0; i < (mobile ? 10 : 18); i++) {
    const lx = mu.x + (Math.random() - 0.4) * 36;
    const lz = mu.z + (Math.random() - 0.5) * 28;
    const ring = [
      [lx - 1.8, lz - 1.4],
      [lx + 1.8, lz - 1.4],
      [lx + 1.8, lz + 1.4],
      [lx - 1.8, lz + 1.4],
    ];
    builder.building(ring, 5 + Math.random() * 6, { windows: true, scatter: 0.08, landmark: false });
  }

  return {
    geometry: builder.toGeometry(),
    beacons,
    hoverTargets,
    count: builder.types.length,
  };
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}
function smoothstep(t) {
  return t * t * (3 - 2 * t);
}
function lerpVec3(a, b, t) {
  return new THREE.Vector3(lerp(a.x, b.x, t), lerp(a.y, b.y, t), lerp(a.z, b.z, t));
}

/** Scroll cameras: farm three-quarter → orbit past Donnelly → bird's-eye over grid. */
function countrysideShots() {
  const w = PLACES.whalen;
  const d = PLACES.donnelly;
  return [
    {
      pos: new THREE.Vector3(w.x + 72, 28, w.z + 88),
      look: new THREE.Vector3(w.x - 4, 10, w.z + 8),
      fov: 50,
    },
    {
      pos: new THREE.Vector3(d.x - 55, 32, d.z + 70),
      look: new THREE.Vector3(d.x + 6, 12, d.z - 4),
      fov: 48,
    },
    {
      pos: new THREE.Vector3(w.x + 40, 210, w.z + 130),
      look: new THREE.Vector3(w.x - 10, 0, w.z + 45),
      fov: 44,
    },
  ];
}

function scrollShotProgress() {
  const sections = Array.from(document.querySelectorAll("[data-scene]"));
  if (!sections.length) {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    return maxScroll <= 0 ? 0 : Math.min(1, Math.max(0, window.scrollY / maxScroll)) * 2;
  }
  const intro = sections.find((s) => s.id === "index") || sections[0];
  const mid = sections.find((s) => s.id === "landmarks") || sections[Math.min(2, sections.length - 1)];
  const contact = sections.find((s) => s.id === "contact") || sections[sections.length - 1];
  const anchors = [];
  [intro, mid, contact].forEach((el) => {
    anchors.push(el.getBoundingClientRect().top + window.scrollY);
  });
  const y = window.scrollY + window.innerHeight * 0.35;
  if (y <= anchors[0]) return 0;
  if (y >= anchors[2]) return 2;
  if (y <= anchors[1]) {
    const t = (y - anchors[0]) / Math.max(1, anchors[1] - anchors[0]);
    return smoothstep(Math.min(1, Math.max(0, t)));
  }
  const t = (y - anchors[1]) / Math.max(1, anchors[2] - anchors[1]);
  return 1 + smoothstep(Math.min(1, Math.max(0, t)));
}

export function createEngine({ root, canvas, reducedMotion = false, mobile = false }) {
  const theme = THEME;
  let disposed = false;
  let activeProject = -1;
  let pointer = { x: 0, y: 0, active: false };
  let beaconAnchors = [];
  let hoverLandmarks = [];
  let hoveredLandmark = null;
  let intro = reducedMotion ? 1 : 0;
  let points = null;
  let material = null;
  let transit = null;
  let transitMat = null;
  const shots = countrysideShots();
  let smoothShot = 0;

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(theme.clear, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.5 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 1400);
  const cityRoot = new THREE.Group();
  scene.add(cityRoot);

  const beacons = Array.from(root.querySelectorAll("[data-beacon-label]"));
  const reticle = root.querySelector("[data-reticle]");
  const reticleTag = root.querySelector("[data-reticle-tag]");
  const projectRows = () => Array.from(document.querySelectorAll("[data-project-row]"));
  const _v = new THREE.Vector3();

  function rebuild() {
    while (cityRoot.children.length) {
      const c = cityRoot.children[0];
      cityRoot.remove(c);
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }

    material = createPointMaterial(theme);
    material.uniforms.uAspect.value = window.innerWidth / window.innerHeight;
    material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    intro = reducedMotion ? 1 : 0;

    const built = buildCountryside(mobile);
    beaconAnchors = built.beacons.map((b) => new THREE.Vector3(b.x, b.y, b.z));
    hoverLandmarks = (built.hoverTargets || []).map((t) => ({
      pos: new THREE.Vector3(t.x, t.y, t.z),
      name: t.name,
      h: t.h,
      hitPx: t.hitPx,
      base: new THREE.Vector3(t.x, 0, t.z),
      tip: new THREE.Vector3(t.x, t.h, t.z),
    }));
    hoveredLandmark = null;

    built.beacons.forEach((b, i) => {
      const el = root.querySelectorAll("[data-beacon-text]")[i];
      if (el && b.name) el.textContent = b.name;
    });

    const coord = document.querySelector("[data-city-coords]");
    if (coord) coord.textContent = "43.2622°N 81.3614°W";
    const cityName = document.querySelector("[data-city-nameplate]");
    if (cityName) cityName.textContent = theme.label;

    points = new THREE.Points(built.geometry, material);
    cityRoot.add(points);

    const layer = createTransitLayer(theme);
    transit = layer.points;
    transitMat = layer.material;
    transitMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    cityRoot.add(transit);

    cityRoot.updateMatrixWorld(true);
    root.dataset.ready = "true";
    delete root.dataset.fallback;
  }

  try {
    rebuild();
  } catch (err) {
    console.warn("Countryside rebuild failed:", err?.message || String(err), err);
    root.dataset.fallback = "true";
  }

  function onResize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    renderer.setSize(w, h, false);
    if (material) {
      material.uniforms.uAspect.value = w / h;
      material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    }
    if (transitMat) transitMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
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

  let raf = 0;
  const clock = new THREE.Clock();

  function updateCamera(shotT) {
    const clamped = Math.min(2, Math.max(0, shotT));
    const i0 = Math.min(1, Math.floor(clamped));
    const i1 = Math.min(2, i0 + 1);
    const local = smoothstep(clamped - i0);
    const a = shots[i0];
    const b = shots[i1];
    const mouseAmp = clamped > 1.55 ? 0.2 : 1;
    const mouseX = pointer.active ? (pointer.x / window.innerWidth - 0.5) * 5 * mouseAmp : 0;
    const mouseY = pointer.active ? (pointer.y / window.innerHeight - 0.5) * 3 * mouseAmp : 0;
    const pos = lerpVec3(a.pos, b.pos, local);
    const look = lerpVec3(a.look, b.look, local);
    pos.x += mouseX * 0.45;
    pos.y -= mouseY * 0.25;
    look.x += mouseX * 0.12;
    camera.fov = lerp(a.fov, b.fov, local);
    camera.updateProjectionMatrix();
    camera.position.copy(pos);
    camera.lookAt(look);
    root.dataset.shot = String(Math.round(clamped));
  }

  function pickLandmarkAtPointer() {
    if (!pointer.active || !hoverLandmarks.length) return null;
    let best = null;
    let bestDist = Infinity;
    const tmp = new THREE.Vector3();
    for (const lm of hoverLandmarks) {
      for (const s of [lm.base, lm.pos, lm.tip]) {
        cityRoot.localToWorld(tmp.copy(s));
        tmp.project(camera);
        if (tmp.z > 1) continue;
        const sx = (tmp.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-tmp.y * 0.5 + 0.5) * window.innerHeight;
        const dist = Math.hypot(sx - pointer.x, sy - pointer.y);
        if (dist < lm.hitPx && dist < bestDist) {
          bestDist = dist;
          best = lm;
        }
      }
    }
    return best;
  }

  function updateBeacons() {
    const hoverName = hoveredLandmark?.name || null;
    beacons.forEach((el, i) => {
      const anchor = beaconAnchors[i];
      if (!anchor) {
        el.style.opacity = "0";
        return;
      }
      cityRoot.localToWorld(_v.copy(anchor));
      _v.project(camera);
      const visible = _v.z < 1 && Math.abs(_v.x) < 1.2 && Math.abs(_v.y) < 1.2;
      const x = (_v.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-_v.y * 0.5 + 0.5) * window.innerHeight;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      const label = el.querySelector("[data-beacon-text]")?.textContent || "";
      const on = activeProject === i || (hoverName && label === hoverName);
      el.dataset.active = on ? "true" : "false";
      el.style.opacity = visible && on ? "1" : "0";
      if (material && activeProject === i) {
        const wp = cityRoot.localToWorld(anchor.clone());
        material.uniforms.uHover.value.set(wp.x, wp.z, 18, wp.y);
        material.uniforms.uHoverAmt.value = 1;
      }
    });
    projectRows().forEach((row, i) => row.classList.toggle("is-scene-active", activeProject === i));
  }

  function updateReticle() {
    if (!reticle || !pointer.active || mobile) {
      if (reticle) reticle.style.opacity = "0";
      hoveredLandmark = null;
      if (material && activeProject < 0) material.uniforms.uHoverAmt.value *= 0.88;
      return;
    }
    reticle.style.transform = `translate3d(${pointer.x}px, ${pointer.y}px, 0)`;
    hoveredLandmark = pickLandmarkAtPointer();
    if (hoveredLandmark) {
      reticle.dataset.state = "building";
      reticle.style.opacity = "1";
      if (reticleTag) reticleTag.textContent = hoveredLandmark.name;
      if (material) {
        const wp = cityRoot.localToWorld(hoveredLandmark.pos.clone());
        material.uniforms.uHover.value.set(
          wp.x,
          wp.z,
          Math.max(14, hoveredLandmark.h * 0.14 * cityRoot.scale.x),
          hoveredLandmark.h * cityRoot.scale.y
        );
        material.uniforms.uHoverAmt.value = 1;
      }
    } else {
      reticle.dataset.state = "idle";
      reticle.style.opacity = "0.35";
      if (reticleTag) reticleTag.textContent = "";
      if (material && activeProject < 0) material.uniforms.uHoverAmt.value *= 0.88;
    }
    if (material) {
      const ndcX = (pointer.x / window.innerWidth) * 2 - 1;
      const ndcY = -(pointer.y / window.innerHeight) * 2 + 1;
      material.uniforms.uPointer.value.set(ndcX, ndcY);
      material.uniforms.uGlow.value = hoveredLandmark ? 0.55 : 0.25;
    }
  }

  function frame() {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = clock.getDelta();
    const t = clock.elapsedTime;
    if (!reducedMotion) intro = Math.min(1, intro + dt * 0.45);
    else intro = 1;

    const target = scrollShotProgress();
    const ease = reducedMotion ? 1 : target >= 1.6 || smoothShot >= 1.6 ? 0.18 : 0.09;
    smoothShot += (target - smoothShot) * ease;
    if (target >= 1.92 && smoothShot > 1.7) smoothShot = Math.min(2, smoothShot + 0.04);
    updateCamera(smoothShot);
    updateBeacons();
    updateReticle();

    if (material) {
      material.uniforms.uTime.value = t;
      material.uniforms.uIntro.value = intro;
      if (!pointer.active) material.uniforms.uGlow.value *= 0.92;
    }
    if (transitMat) {
      transitMat.uniforms.uTime.value = reducedMotion ? 0 : t;
      transitMat.uniforms.uIntro.value = intro;
    }
    renderer.render(scene, camera);
  }

  frame();

  return {
    getHoverDebug() {
      return hoverLandmarks.map((lm) => {
        cityRoot.localToWorld(_v.copy(lm.pos));
        _v.project(camera);
        return {
          name: lm.name,
          x: (_v.x * 0.5 + 0.5) * window.innerWidth,
          y: (-_v.y * 0.5 + 0.5) * window.innerHeight,
          behind: _v.z > 1,
        };
      });
    },
    getCameraDebug() {
      return {
        shot: smoothShot,
        target: scrollShotProgress(),
        pos: camera.position.toArray(),
        fov: camera.fov,
        places: Object.fromEntries(
          Object.entries(PLACES).map(([k, v]) => [k, { x: v.x, z: v.z, name: v.name }])
        ),
      };
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      while (cityRoot.children.length) {
        const c = cityRoot.children[0];
        cityRoot.remove(c);
        c.geometry?.dispose?.();
        c.material?.dispose?.();
      }
      renderer.dispose();
      delete root.dataset.ready;
    },
  };
}
