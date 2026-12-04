import * as THREE from "three";

/**
 * Point-cloud city engine (ethanmckanna.com style):
 * real OSM footprints → façade/edge point samples → soft circular point shader.
 */

const THEMES = {
  toronto: {
    clear: 0x050506,
    // Ethan-like depth fade — city readable, edges soft (not a hard island cut)
    fogNear: 60,
    fogFar: 280,
    base: new THREE.Color(0xe6e8ec),
    signal: new THREE.Color(0xff5c21),
    water: 0x0a1520,
    dataUrl: "./data/toronto.json",
    label: "TORONTO",
  },
  hongkong: {
    clear: 0x050506,
    fogNear: 60,
    fogFar: 280,
    base: new THREE.Color(0xe8e4de),
    signal: new THREE.Color(0xff5c21),
    water: 0x0a0e16,
    dataUrl: "./data/hongkong.json",
    label: "HONG KONG",
  },
};

const TYPE = { structure: 0, window: 1, ground: 2, water: 3, tree: 4, horizon: 5, landmark: 6 };

/** Transit / radar routes — Ethan Waymo-style moving pings (GO / tram / ferry). */
function transitRoutes(city) {
  if (city === "hongkong") {
    return [
      {
        // harbour ferry — surface only
        name: "Star Ferry",
        speed: 0.11,
        cars: 2,
        pts: [
          [-40, 0.4, 42],
          [-10, 0.4, 38],
          [15, 0.4, 32],
          [38, 0.4, 28],
        ],
      },
      {
        // HK Tramways — Island north shore (Kennedy → Causeway)
        name: "HK Tram West",
        speed: 0.09,
        cars: 2,
        pts: [
          [-58, 0.55, -6],
          [-35, 0.55, -4],
          [-12, 0.55, -2],
          [8, 0.55, -3],
          [28, 0.55, -6],
        ],
      },
      {
        // HK Tramways — east toward North Point
        name: "HK Tram East",
        speed: 0.08,
        cars: 2,
        pts: [
          [10, 0.55, -4],
          [28, 0.55, -8],
          [45, 0.55, -14],
          [62, 0.55, -22],
        ],
      },
    ];
  }
  return [
    {
      // Lakeshore GO — east–west along waterfront
      name: "GO Lakeshore",
      speed: 0.14,
      cars: 3,
      pts: [
        [-70, 0.45, 28],
        [-40, 0.45, 22],
        [-10, 0.45, 18],
        [20, 0.45, 16],
        [50, 0.45, 20],
        [75, 0.45, 26],
      ],
    },
    {
      // Union → north corridor (GO Barrie / Richmond Hill vibe)
      name: "GO North",
      speed: 0.16,
      cars: 2,
      pts: [
        [-8, 0.5, 20],
        [-12, 0.5, 0],
        [-18, 0.5, -25],
        [-22, 0.5, -50],
        [-28, 0.5, -75],
      ],
    },
    {
      // east corridor past Distillery / beach
      name: "GO East",
      speed: 0.13,
      cars: 2,
      pts: [
        [5, 0.45, 12],
        [25, 0.45, 8],
        [48, 0.45, 2],
        [70, 0.45, -8],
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

function createTransitLayer(city, theme) {
  const routes = transitRoutes(city);
  const positions = [];
  const pathT = [];
  const routeId = [];
  const kind = []; // 0 track, 1 vehicle/radar

  routes.forEach((route, ri) => {
    const { samples, length } = samplePolyline(route.pts, 1.1);
    // faint track
    samples.forEach((s) => {
      positions.push(s.x, s.y, s.z);
      pathT.push(length > 0 ? s.t / length : 0);
      routeId.push(ri);
      kind.push(0);
    });
    // denser radar beads for moving trains
    const beads = samplePolyline(route.pts, 0.55).samples;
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
      uSpeed0: { value: speeds[0] || 0.14 },
      uSpeed1: { value: speeds[1] || 0.14 },
      uSpeed2: { value: speeds[2] || 0.14 },
      uCars0: { value: cars[0] || 2 },
      uCars1: { value: cars[1] || 2 },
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
        // moving head + short radar trail (Waymo-like ping)
        float phase = fract(aPathT - uTime * speed);
        // multi-car: fold path into nCars slots
        float carPhase = fract(aPathT * nCars - uTime * speed * nCars);

        bool isTrack = aKind < 0.5;
        float head = 1.0 - smoothstep(0.0, 0.045, carPhase);
        float body = (1.0 - smoothstep(0.0, 0.12, carPhase)) * (1.0 - head);
        float trail = (1.0 - smoothstep(0.05, 0.38, carPhase)) * 0.55;
        float pulse = head * 1.0 + body * 0.75 + trail * 0.35;
        // soft radar ring every few seconds along route
        float ping = 1.0 - smoothstep(0.0, 0.08, abs(fract(aPathT * 0.5 + uTime * 0.08) - 0.5) * 2.0);
        ping *= 0.35;

        if (isTrack) {
          vColor = mix(vec3(0.35), uSignal, 0.35);
          vAlpha = 0.12 * uIntro;
          gl_PointSize = clamp(1.1 * uPixelRatio, 0.8, 3.5);
        } else {
          vColor = mix(uSignal, vec3(1.0, 0.92, 0.85), head * 0.65);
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

function mulberry32(a) {
  return function () {
    let t = (a += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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
    // downtown rises first
    const d = Math.hypot(x, z);
    this.delays.push(Math.min(0.85, Number.isFinite(d) ? d / 140 : 0));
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

  /** Extrude a building footprint — landmarks dense/bright; fabric sparse/faint. */
  building(ring, h, { windows = true, scatter = 0.12, landmark = false } = {}) {
    const rand = Math.random;
    const dens = this.density;
    const pts = ring.length >= 3 ? ring : null;
    if (!pts) return;

    const typeStruct = landmark ? TYPE.landmark : TYPE.structure;
    const typeWin = landmark ? TYPE.landmark : TYPE.window;
    // landmarks densest; fabric clear enough to read, still secondary
    const edgeStep = (landmark ? 0.3 : 0.5) / dens;
    const floorStep = (landmark ? 0.8 : 1.1) / dens;

    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      this.line(a[0], 0, a[1], a[0], h, a[1], edgeStep, typeStruct);
      if (landmark) {
        this.line(a[0] + 0.04, 0, a[1] + 0.04, a[0] + 0.04, h, a[1] + 0.04, edgeStep * 1.1, typeStruct);
      }
      this.line(a[0], h, a[1], b[0], h, b[1], edgeStep, typeStruct);
      if (h > (landmark ? 10 : 16)) {
        const floors = landmark ? (h > 40 ? 4.0 : 3.2) : h > 40 ? 6.5 : 5.2;
        for (let y = floors; y < h - 0.8; y += floors) {
          this.line(a[0], y, a[1], b[0], y, b[1], floorStep, TYPE.structure);
        }
      }
      const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (windows && edgeLen > (landmark ? 2.2 : 2.8)) {
        const cols = Math.max(1, Math.round(edgeLen / (landmark ? 2.0 : 2.8)));
        for (let c = 1; c < cols; c++) {
          const t = c / cols;
          const x = a[0] + (b[0] - a[0]) * t;
          const z = a[1] + (b[1] - a[1]) * t;
          this.line(x, 1.4, z, x, h - 1.2, z, (landmark ? 1.5 : 2.0) / dens, typeWin);
        }
      }
      const count = Math.round(edgeLen * h * scatter * dens * (landmark ? 1 : 0.7));
      for (let k = 0; k < count; k++) {
        const t = rand();
        const y = rand() * h;
        const isWin = windows && y > 4 && rand() > (landmark ? 0.72 : 0.82);
        this.push(a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t, isWin ? typeWin : typeStruct);
      }
    }

    const xs = pts.map((p) => p[0]);
    const zs = pts.map((p) => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const roofN = Math.round((maxX - minX) * (maxZ - minZ) * (landmark ? 0.045 : 0.028) * dens);
    for (let i = 0; i < roofN; i++) {
      this.push(minX + rand() * (maxX - minX), h, minZ + rand() * (maxZ - minZ), typeStruct);
    }
    if (landmark && h > 70 && rand() > 0.4) {
      const cx = (minX + maxX) / 2;
      const cz = (minZ + maxZ) / 2;
      this.line(cx, h, cz, cx, h + 5 + rand() * 10, cz, 0.3 / dens, TYPE.landmark);
    }
  }

  waterPlane(z0, z1, xSpan, dens) {
    const rand = Math.random;
    const n = Math.round(1800 * dens);
    for (let i = 0; i < n; i++) {
      this.push((rand() - 0.5) * xSpan, 0.15 + rand() * 0.4, z0 + rand() * (z1 - z0), TYPE.water);
    }
  }

  groundGrid(extent, step) {
    for (let x = -extent; x <= extent; x += step) {
      this.line(x, 0.02, -extent, x, 0.02, extent, step * 0.9, TYPE.ground);
    }
    for (let z = -extent; z <= extent; z += step) {
      this.line(-extent, 0.02, z, extent, 0.02, z, step * 0.9, TYPE.ground);
    }
  }

  horizon(radius, count) {
    for (let i = 0; i < count; i++) {
      const a = (i / count) * Math.PI * 2;
      const y = 8 + Math.random() * 22;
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
      geo.boundingSphere.center.set(0, 40, 0);
      geo.boundingSphere.radius = 250;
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
      uSize: { value: 1.45 },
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
      float distanceGain(float depth) {
        return mix(1.1, 1.75, smoothstep(100.0, 360.0, depth));
      }

      void main() {
        vec3 p = position;
        float k = clamp((uIntro - aDelay) / 0.4, 0.0, 1.0);
        k = 1.0 - pow(1.0 - k, 3.0);
        p.y *= k;

        bool isWater = aType > 2.5 && aType < 3.5;
        bool isHorizon = aType > 4.5 && aType < 5.5;
        bool isLandmark = aType > 5.5;
        bool isWindow = aType > 0.5 && aType < 1.5;
        bool isGround = aType > 1.5 && aType < 2.5;
        bool isFabric = aType < 0.5; // minor structure only — not landmarks

        if (isWater) {
          p.y += sin(p.x * 0.2 + uTime * 1.05) * 0.16
               + sin(p.z * 0.45 - uTime * 0.65) * 0.12;
        }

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

        // fabric clearer; landmarks still brighter / larger (不喧賓奪主)
        float baseA =
          isLandmark ? 0.98 :
          isFabric ? 0.55 :
          isWindow ? 0.28 + 0.1 * sin(uTime * 1.2 + aRand * 28.0) :
          isGround ? 0.28 :
          isWater ? 0.14 + 0.06 * sin(uTime * 2.0 + aRand * 40.0) :
          isHorizon ? 0.12 : 0.4;

        vec3 col = uBase;
        if (isFabric) col = mix(uBase, vec3(0.78, 0.80, 0.86), 0.28); // clearer but cooler than landmarks
        if (isWindow) col = mix(vec3(0.72, 0.74, 0.80), uSignal, 0.35 + 0.2 * aRand);
        if (isLandmark) col = mix(uBase, vec3(1.0), 0.55); // brightest white
        if (isWater) col = mix(uBase, vec3(0.45, 0.55, 0.7), 0.3);
        if (isGround) col = mix(uBase, vec3(0.5), 0.25);
        col = mix(col, uSignal, clamp(glow * 0.75 + hover * 0.7, 0.0, 1.0));

        float gain = isLandmark ? distanceGain(depth) * 1.08 : mix(1.0, 1.4, smoothstep(100.0, 360.0, depth));
        vColor = col * (0.75 + 0.28 * fogFactor(depth)) * gain;
        vAlpha = clamp(baseA * fogFactor(depth) * k + glow * 0.25 + hover * 0.3, 0.0, 1.0);

        float size = uSize * uPixelRatio;
        if (isLandmark) size *= 1.55;
        else if (isFabric) size *= 1.0;
        else if (isWindow) size *= 0.82;
        else size *= 0.65;
        size *= mix(1.22, 0.7, smoothstep(35.0, 240.0, depth));
        gl_PointSize = clamp(size, isLandmark ? 1.1 : 0.8, isLandmark ? 11.0 : 7.5);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if (r > 0.48) discard;
        // tighter core = clearer lines, less blurry haze
        float a = smoothstep(0.48, 0.12, r);
        a *= a;
        gl_FragColor = vec4(vColor, vAlpha * a);
      }
    `,
  });
}

function ringFromBuilding(b) {
  if (b.ring && b.ring.length >= 3) return b.ring;
  return [
    [b.x0, b.z0],
    [b.x1, b.z0],
    [b.x1, b.z1],
    [b.x0, b.z1],
  ];
}

/** Dense cylinder of points (shaft / pod). */
function pointCylinder(builder, x, z, y0, y1, radius, type, dens, rings = 10) {
  const h = y1 - y0;
  const rows = Math.max(8, Math.round(h * 1.6 * dens));
  for (let i = 0; i <= rows; i++) {
    const y = y0 + (h * i) / rows;
    const n = Math.max(6, Math.round(rings * dens * (0.7 + radius)));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      builder.push(x + Math.cos(a) * radius, y, z + Math.sin(a) * radius, type);
    }
  }
}

function pointBox(builder, x, z, y0, y1, w, d, type, dens, scatter = 0.2) {
  const ring = [
    [x - w / 2, z - d / 2],
    [x + w / 2, z - d / 2],
    [x + w / 2, z + d / 2],
    [x - w / 2, z + d / 2],
  ];
  builder.building(ring, y1 - y0, { windows: true, scatter, landmark: type === TYPE.landmark });
  // lift if y0 > 0 by rewriting last points — easier: draw elevated manually
  if (y0 > 0.5) {
    // add elevated copy edges
    for (let i = 0; i < 4; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % 4];
      builder.line(a[0], y0, a[1], a[0], y1, a[1], 0.5 / dens, type);
      builder.line(a[0], y1, a[1], b[0], y1, b[1], 0.6 / dens, type);
    }
  }
}

/** Unmistakable CN Tower — legs + fat Skypod + thin antenna (must read at a glance). */
function addCNTower(builder, dens, x = -18, z = 8) {
  const L = TYPE.landmark;
  const d = Math.max(0.85, dens);

  // concrete tripod legs (wide splay — classic base)
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * Math.PI * 2 + 0.2;
    const lx = x + Math.cos(ang) * 9.5;
    const lz = z + Math.sin(ang) * 9.5;
    // thick leg as tapered tube of rings
    const steps = Math.round(36 * d);
    for (let s = 0; s <= steps; s++) {
      const u = s / steps;
      const y = 28 * u;
      const rLeg = 1.35 * (1 - u * 0.55);
      const px = lx + (x - lx) * u;
      const pz = lz + (z - lz) * u;
      const n = Math.max(8, Math.round(10 * d));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        builder.push(px + Math.cos(a) * rLeg, y, pz + Math.sin(a) * rLeg, L);
      }
    }
    builder.line(lx, 0, lz, x, 28, z, 0.28 / d, L);
  }

  // hex-ish main shaft (tapers upward)
  const shaftBottom = 26;
  const shaftTop = 98;
  const shaftRows = Math.round(95 * d);
  for (let i = 0; i <= shaftRows; i++) {
    const u = i / shaftRows;
    const y = shaftBottom + (shaftTop - shaftBottom) * u;
    const r = 1.55 - u * 0.55;
    const n = Math.max(10, Math.round(14 * d));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      builder.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r, L);
    }
  }

  // —— MAIN SKYPOD (the silhouette giveaway) ——
  // stacked discs: wide saucer mid-height on tower
  const podY0 = 98;
  const podY1 = 112;
  const podLayers = [
    { y: podY0, r: 4.2 },
    { y: podY0 + 2.2, r: 7.8 },
    { y: podY0 + 4.5, r: 8.6 }, // widest ring
    { y: podY0 + 6.8, r: 7.4 },
    { y: podY0 + 9.0, r: 5.2 },
    { y: podY1, r: 3.4 },
  ];
  for (const layer of podLayers) {
    for (let r = 1.2; r <= layer.r; r += 0.38 / d) {
      const n = Math.max(16, Math.round(14 + r * 7 * d));
      for (let k = 0; k < n; k++) {
        const a = (k / n) * Math.PI * 2;
        builder.push(x + Math.cos(a) * r, layer.y, z + Math.sin(a) * r, L);
      }
    }
    // rim outline (extra bright edge)
    const rim = Math.max(24, Math.round(28 * d));
    for (let k = 0; k < rim; k++) {
      const a = (k / rim) * Math.PI * 2;
      builder.push(x + Math.cos(a) * layer.r, layer.y, z + Math.sin(a) * layer.r, L);
    }
  }
  // vertical ribs on pod (reads as volume)
  for (let i = 0; i < 12; i++) {
    const a = (i / 12) * Math.PI * 2;
    builder.line(
      x + Math.cos(a) * 7.5,
      podY0 + 2,
      z + Math.sin(a) * 7.5,
      x + Math.cos(a) * 4.5,
      podY1,
      z + Math.sin(a) * 4.5,
      0.35 / d,
      L
    );
  }

  // upper decks + antenna needle
  pointCylinder(builder, x, z, 112, 124, 1.35, L, dens, 12);
  pointCylinder(builder, x, z, 124, 132, 0.85, L, dens, 10);
  // long thin mast
  const tip = 188;
  const mastRows = Math.round(70 * d);
  for (let i = 0; i <= mastRows; i++) {
    const u = i / mastRows;
    const y = 132 + (tip - 132) * u;
    const r = 0.38 - u * 0.18;
    const n = Math.max(6, Math.round(8 * d));
    for (let k = 0; k < n; k++) {
      const a = (k / n) * Math.PI * 2;
      builder.push(x + Math.cos(a) * r, y, z + Math.sin(a) * r, L);
    }
  }
  builder.line(x, tip, z, x, tip + 8, z, 0.25 / d, L);
  return { x, y: tip + 8, z, name: "CN Tower", h: tip + 8 };
}

function addRogersDome(builder, dens, x = -36, z = 18) {
  const L = TYPE.landmark;
  // hemisphere dome points
  for (let i = 0; i < 900 * dens; i++) {
    const u = Math.random();
    const v = Math.random();
    const theta = u * Math.PI * 2;
    const phi = v * Math.PI * 0.5;
    const r = 12;
    builder.push(
      x + Math.cos(theta) * Math.sin(phi) * r,
      Math.cos(phi) * r * 0.85,
      z + Math.sin(theta) * Math.sin(phi) * r,
      L
    );
  }
  return { x, y: 14, z, name: "Rogers Centre", h: 14 };
}

function addFirstCanadianPlace(builder, dens, x = 10, z = -14) {
  const L = TYPE.landmark;
  // tall white slab — Toronto's classic flat-top bank tower
  const w = 11;
  const d = 11;
  const h = 118;
  const ring = [
    [x - w / 2, z - d / 2],
    [x + w / 2, z - d / 2],
    [x + w / 2, z + d / 2],
    [x - w / 2, z + d / 2],
  ];
  builder.building(ring, h, { windows: true, scatter: 0.14, landmark: true });
  // crown bar
  for (let i = 0; i < 80 * dens; i++) {
    builder.push(x + (Math.random() - 0.5) * 9, h + 1 + Math.random() * 2, z + (Math.random() - 0.5) * 9, L);
  }
  return { x, y: h + 4, z, name: "First Canadian Place", h };
}

function addTDCentre(builder, dens) {
  const towers = [
    [ -4, -28, 78, 9 ],
    [ 6, -34, 64, 8 ],
    [ -10, -36, 52, 7 ],
  ];
  towers.forEach(([x, z, h, w]) => {
    builder.building(
      [
        [x - w / 2, z - w / 2],
        [x + w / 2, z - w / 2],
        [x + w / 2, z + w / 2],
        [x - w / 2, z + w / 2],
      ],
      h,
      { windows: true, scatter: 0.12, landmark: true }
    );
  });
  const [x, z, h] = towers[0];
  return { x, y: h * 0.7, z, name: "TD Centre", h };
}

function addIFC(builder, dens) {
  // Twin IFC — taller Two with mast + shorter One (Central signature pair)
  const L = TYPE.landmark;
  const d = Math.max(0.85, dens);
  const towers = [
    { x: -18, z: -10, w: 11, d: 11, h: 168, mast: 22, name: "IFC Two" },
    { x: -2, z: -3, w: 8.5, d: 8.5, h: 132, mast: 10, name: "IFC One" },
  ];
  const beacons = [];
  for (const t of towers) {
    const ring = [
      [t.x - t.w / 2, t.z - t.d / 2],
      [t.x + t.w / 2, t.z - t.d / 2],
      [t.x + t.w / 2, t.z + t.d / 2],
      [t.x - t.w / 2, t.z + t.d / 2],
    ];
    builder.building(ring, t.h, { windows: true, scatter: 0.1, landmark: true });
    // stepped crown belts
    for (let y = t.h - 14; y < t.h; y += 2.2 / d) {
      for (let i = 0; i < 4; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % 4];
        builder.line(a[0], y, a[1], b[0], y, b[1], 0.4 / d, L);
      }
    }
    // antenna / mast
    pointCylinder(builder, t.x, t.z, t.h, t.h + t.mast * 0.7, 0.45, L, dens, 10);
    pointCylinder(builder, t.x, t.z, t.h + t.mast * 0.7, t.h + t.mast, 0.22, L, dens, 7);
    builder.line(t.x, t.h + t.mast, t.z, t.x, t.h + t.mast + 6, t.z, 0.28 / d, L);
    beacons.push({ x: t.x, y: t.h + t.mast + 6, z: t.z, name: t.name, h: t.h + t.mast });
  }
  return beacons;
}

function addBankOfChina(builder, dens, x = 20, z = -16) {
  const L = TYPE.landmark;
  const d = Math.max(0.85, dens);
  // I.M. Pei faceted prism stages + dense X braces — unmistakable BoC
  const stages = [
    { y: 0, w: 18, h: 32 },
    { y: 32, w: 14.5, h: 30 },
    { y: 62, w: 11, h: 28 },
    { y: 90, w: 7.5, h: 24 },
    { y: 114, w: 4.8, h: 20 },
  ];
  stages.forEach((s, si) => {
    const ring = [
      [x - s.w / 2, z - s.w / 2],
      [x + s.w / 2, z - s.w / 2],
      [x + s.w / 2, z + s.w / 2],
      [x - s.w / 2, z + s.w / 2],
    ];
    for (let i = 0; i < 4; i++) {
      const a = ring[i];
      const b = ring[(i + 1) % 4];
      builder.line(a[0], s.y, a[1], a[0], s.y + s.h, a[1], 0.32 / d, L);
      builder.line(a[0], s.y + s.h, a[1], b[0], s.y + s.h, b[1], 0.35 / d, L);
      // floor belts
      for (let y = s.y + 3; y < s.y + s.h; y += 4.2) {
        builder.line(a[0], y, a[1], b[0], y, b[1], 0.7 / d, L);
      }
      const edge = Math.hypot(b[0] - a[0], b[1] - a[1]);
      const n = Math.round(edge * s.h * 0.16 * d);
      for (let k = 0; k < n; k++) {
        const t = Math.random();
        builder.push(a[0] + (b[0] - a[0]) * t, s.y + Math.random() * s.h, a[1] + (b[1] - a[1]) * t, L);
      }
    }
    // diagonal face brace per stage (Pei X)
    const half = s.w / 2;
    const y0 = s.y + 2;
    const y1 = s.y + s.h - 2;
    builder.line(x - half, y0, z - half, x + half, y1, z + half, 0.3 / d, L);
    builder.line(x + half, y0, z - half, x - half, y1, z + half, 0.3 / d, L);
    builder.line(x - half, y0, z + half, x + half, y1, z - half, 0.3 / d, L);
    builder.line(x + half, y0, z + half, x - half, y1, z - half, 0.3 / d, L);
    if (si < stages.length - 1) {
      // stage ledge ring (reads as stepped taper)
      for (let i = 0; i < 4; i++) {
        const a = ring[i];
        const b = ring[(i + 1) % 4];
        builder.line(a[0], s.y + s.h, a[1], b[0], s.y + s.h, b[1], 0.28 / d, L);
      }
    }
  });
  // twin masts
  pointCylinder(builder, x - 1.2, z, 134, 152, 0.28, L, dens, 7);
  pointCylinder(builder, x + 1.2, z, 134, 152, 0.28, L, dens, 7);
  builder.line(x - 1.2, 152, z, x - 1.2, 158, z, 0.25 / d, L);
  builder.line(x + 1.2, 152, z, x + 1.2, 158, z, 0.25 / d, L);
  return { x, y: 158, z, name: "Bank of China Tower", h: 158 };
}

/** ICC — West Kowloon tallest; stepped crown is the giveaway. */
function addICC(builder, dens, x = 32, z = 34) {
  const L = TYPE.landmark;
  const d = Math.max(0.85, dens);
  const w = 13;
  const depth = 13;
  const h = 178;
  const ring = [
    [x - w / 2, z - depth / 2],
    [x + w / 2, z - depth / 2],
    [x + w / 2, z + depth / 2],
    [x - w / 2, z + depth / 2],
  ];
  builder.building(ring, h, { windows: true, scatter: 0.09, landmark: true });
  // geometric crown: tapering cube steps
  const crowns = [
    { y: h, w: 11, hh: 8 },
    { y: h + 8, w: 8.5, dz: 7 },
    { y: h + 15, w: 6, dz: 6 },
    { y: h + 21, w: 3.5, dz: 5 },
  ];
  for (const c of crowns) {
    const cr = [
      [x - c.w / 2, z - c.w / 2],
      [x + c.w / 2, z - c.w / 2],
      [x + c.w / 2, z + c.w / 2],
      [x - c.w / 2, z + c.w / 2],
    ];
    for (let i = 0; i < 4; i++) {
      const a = cr[i];
      const b = cr[(i + 1) % 4];
      builder.line(a[0], c.y, a[1], a[0], c.y + c.dz, a[1], 0.3 / d, L);
      builder.line(a[0], c.y + c.dz, a[1], b[0], c.y + c.dz, b[1], 0.32 / d, L);
      builder.line(a[0], c.y, a[1], b[0], c.y, b[1], 0.32 / d, L);
    }
    // fill crown faces lightly
    for (let k = 0; k < 40 * d; k++) {
      builder.push(
        x + (Math.random() - 0.5) * c.w,
        c.y + Math.random() * c.dz,
        z + (Math.random() - 0.5) * c.w,
        L
      );
    }
  }
  builder.line(x, h + 26, z, x, h + 34, z, 0.28 / d, L);
  return { x, y: h + 34, z, name: "ICC", h: h + 34 };
}

function addHKRidge(builder, dens) {
  // mountain silhouette behind the harbour
  for (let i = 0; i < 700 * dens; i++) {
    const x = (Math.random() - 0.5) * 160;
    const z = -78 - Math.random() * 25;
    const y = 6 + Math.random() * 28 * Math.exp(-(x * x) / 5000);
    builder.push(x, y, z, TYPE.horizon);
  }
}

function addCityHall(builder, dens, x = 32, z = -6) {
  // twin curved slabs + saucer
  const L = TYPE.landmark;
  for (const side of [-1, 1]) {
    for (let i = 0; i < 220 * dens; i++) {
      const a = Math.random() * Math.PI * 0.9 - 0.2;
      const r = 4 + Math.random() * 1.2;
      const y = Math.random() * (side < 0 ? 28 : 22);
      builder.push(x + side * 3 + Math.cos(a) * r, y, z + Math.sin(a) * r * 0.7, L);
    }
  }
  for (let i = 0; i < 120 * dens; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.random() * 5;
    builder.push(x + Math.cos(a) * r, 2 + Math.random() * 1.5, z + 3 + Math.sin(a) * r, L);
  }
  return { x, y: 22, z, name: "City Hall", h: 28 };
}

async function buildCityPoints(city, mobile) {
  const theme = THEMES[city];
  const dens = mobile ? 0.6 : 1.05;
  const res = await fetch(theme.dataUrl);
  if (!res.ok) throw new Error(`Failed to load ${theme.dataUrl}`);
  const data = await res.json();

  const builder = new PointBuilder(dens);
  // Ethan-scale downtown core (~55–70% of frame when FOV≈48)
  const FIT = 0.55;
  const MAX_R = 95;

  // denser street grid near camera so ground reads as part of the view
  builder.groundGrid(120, mobile ? 10 : 7);
  if (city === "toronto") {
    builder.waterPlane(48, 110, 200, dens); // Lake Ontario south
  } else {
    builder.waterPlane(45, 105, 200, dens); // Victoria Harbour band
    addHKRidge(builder, dens);
  }
  builder.horizon(170, mobile ? 80 : 130);

  // --- Hand-built icons first (readable silhouettes) ---
  let beacons = [];
  let hoverTargets = [];
  if (city === "toronto") {
    const cn = addCNTower(builder, dens);
    const fcp = addFirstCanadianPlace(builder, dens);
    const rogers = addRogersDome(builder, dens);
    const td = addTDCentre(builder, dens);
    const hall = addCityHall(builder, dens);
    hoverTargets = [cn, fcp, rogers, td, hall];
    beacons = [cn, fcp, td];
  } else {
    const ifc = addIFC(builder, dens);
    const boc = addBankOfChina(builder, dens);
    const icc = addICC(builder, dens);
    hoverTargets = [ifc[0], ifc[1], boc, icc];
    beacons = [ifc[0], boc, icc];
  }

  // Clear exclusion zones around icons so OSM doesn't blur them
  const exclude =
    city === "toronto"
      ? [
          [-18, 8, 22],
          [10, -14, 14],
          [-36, 18, 16],
          [-4, -30, 18],
        ]
      : [
          [-18, -10, 18],
          [-2, -3, 14],
          [20, -16, 20],
          [32, 34, 20],
        ];

  const buildings = data.buildings || [];
  for (const b of buildings) {
    const cx = ((b.x0 + b.x1) / 2) * FIT;
    const cz = ((b.z0 + b.z1) / 2) * FIT;
    if (Math.hypot(cx, cz) > MAX_R) continue;
    if (exclude.some(([ex, ez, r]) => Math.hypot(cx - ex, cz - ez) < r)) continue;
    const h = Math.min(b.h * FIT * 1.08, city === "toronto" ? 68 : 72);
    if (h < 8) continue;
    // thin out only the shortest unnamed boxes (~half), keep mid/tall fabric
    if (!b.name && h < 18 && Math.random() > 0.5) continue;
    const ring = ringFromBuilding(b).map(([x, z]) => [x * FIT, z * FIT]);
    builder.building(ring, h, {
      windows: h > 18,
      scatter: 0.075,
      landmark: false,
    });
  }

  // Moderate procedural fill for realism — still secondary to landmarks
  {
    const rand = mulberry32(city === "hongkong" ? 99 : 42);
    const cols = mobile ? 5 : 7;
    const rows = mobile ? 4 : 5;
    const pitch = 16;
    for (let bx = -cols; bx <= cols; bx++) {
      for (let bz = -rows; bz <= rows; bz++) {
        if (rand() > 0.78) continue;
        const x = bx * pitch + (rand() - 0.5) * 4;
        const z = bz * pitch + (rand() - 0.5) * 4;
        if (exclude.some(([ex, ez, r]) => Math.hypot(x - ex, z - ez) < r + 5)) continue;
        if (city === "toronto" && z > 52) continue;
        if (city === "hongkong" && z > 38 && Math.abs(x) < 16) continue;
        const dist = Math.hypot(bx, bz);
        const w = 4 + rand() * 6.5;
        const depth = 4 + rand() * 5.5;
        const h = 16 + rand() * (dist < 3 ? 52 : 32);
        builder.building(
          [
            [x - w / 2, z - depth / 2],
            [x + w / 2, z - depth / 2],
            [x + w / 2, z + depth / 2],
            [x - w / 2, z + depth / 2],
          ],
          h,
          { windows: h > 22, scatter: 0.06, landmark: false }
        );
      }
    }
  }

  beacons = beacons.slice(0, 3);
  // mid-height anchors + hit radii for mouse hover (Ethan-style name tooltip)
  hoverTargets = hoverTargets.map((t) => ({
    x: t.x,
    y: Math.max(8, (t.h || t.y) * 0.55),
    z: t.z,
    name: t.name,
    h: t.h || t.y,
    hitPx: Math.min(110, Math.max(48, (t.h || 40) * 0.35)),
  }));
  return { geometry: builder.toGeometry(), beacons, hoverTargets, count: builder.types.length };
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

/**
 * Three canonical city angles (like ethanmckanna.com), keyed to scroll sections:
 * 0 Intro  — street / three-quarter skyline
 * 1 Work   — mid orbit past landmarks + beacons
 * 2 Contact — high isometric / bird's-eye
 */
function cityShots(city) {
  // Shots 0–1: street + full towers; shot 2 (Contact): Ethan 高空俯視 bird's-eye
  if (city === "hongkong") {
    return [
      {
        pos: new THREE.Vector3(128, 48, 178),
        look: new THREE.Vector3(6, 62, 8),
        fov: 52,
      },
      {
        pos: new THREE.Vector3(-132, 52, 122),
        look: new THREE.Vector3(10, 58, 6),
        fov: 50,
      },
      {
        // Contact — 高空俯視 like Ethan: steep look-down onto harbour blocks + streets
        pos: new THREE.Vector3(120, 280, 160),
        look: new THREE.Vector3(0, 0, 4),
        fov: 44,
      },
    ];
  }
  return [
    {
      pos: new THREE.Vector3(128, 46, 182),
      look: new THREE.Vector3(-14, 68, 10),
      fov: 52,
    },
    {
      pos: new THREE.Vector3(-132, 50, 122),
      look: new THREE.Vector3(-6, 62, 6),
      fov: 50,
    },
    {
      // Contact — 高空俯視 like Ethan: steep look-down onto downtown grid + streets
      pos: new THREE.Vector3(110, 285, 155),
      look: new THREE.Vector3(-6, 0, 4),
      fov: 44,
    },
  ];
}

/** Map scroll to continuous progress across 3 shots (0 → 2). */
function scrollShotProgress() {
  const sections = Array.from(document.querySelectorAll("[data-scene]"));
  if (!sections.length) {
    const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
    return maxScroll <= 0 ? 0 : Math.min(1, Math.max(0, window.scrollY / maxScroll)) * 2;
  }
  // Use Intro (0), Work (2), Contact (last) as the three angle anchors
  const anchors = [];
  const intro = sections.find((s) => s.id === "index") || sections[0];
  const work = sections.find((s) => s.id === "work") || sections[Math.min(2, sections.length - 1)];
  const contact = sections.find((s) => s.id === "contact") || sections[sections.length - 1];
  [intro, work, contact].forEach((el) => {
    const top = el.getBoundingClientRect().top + window.scrollY;
    anchors.push(top);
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

export function createEngine({ root, canvas, reducedMotion = false, mobile = false, city = "toronto" }) {
  let theme = THEMES[city] || THEMES.toronto;
  let disposed = false;
  let activeProject = -1;
  let currentCity = city;
  let pointer = { x: 0, y: 0, active: false };
  let beaconAnchors = [];
  let hoverLandmarks = []; // { pos, name, h, hitPx }
  let hoveredLandmark = null;
  let intro = reducedMotion ? 1 : 0;
  let points = null;
  let material = null;
  let transit = null;
  let transitMat = null;
  let shots = cityShots(city);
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
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 1200);
  const cityRoot = new THREE.Group();
  scene.add(cityRoot);

  const beacons = Array.from(root.querySelectorAll("[data-beacon-label]"));
  const reticle = root.querySelector("[data-reticle]");
  const reticleTag = root.querySelector("[data-reticle-tag]");
  const projectRows = () => Array.from(document.querySelectorAll("[data-project-row]"));
  const _v = new THREE.Vector3();

  async function rebuildCity(nextCity) {
    currentCity = nextCity;
    theme = THEMES[nextCity] || THEMES.toronto;
    shots = cityShots(nextCity);
    renderer.setClearColor(theme.clear, 1);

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

    const built = await buildCityPoints(nextCity, mobile);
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
    if (coord) {
      coord.textContent =
        nextCity === "hongkong" ? "22.2819°N 114.1589°E" : "43.6426°N 79.3871°W";
    }
    const cityName = document.querySelector("[data-city-nameplate]");
    if (cityName) cityName.textContent = theme.label;

    points = new THREE.Points(built.geometry, material);
    cityRoot.add(points);

    const layer = createTransitLayer(nextCity, theme);
    transit = layer.points;
    transitMat = layer.material;
    transitMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    cityRoot.add(transit);

    cityRoot.scale.setScalar(1);
    cityRoot.updateMatrixWorld(true);
    root.dataset.ready = "true";
    delete root.dataset.fallback;
  }

  const boot = rebuildCity(city).catch((err) => {
    console.warn("City rebuild failed:", err?.message || String(err), err);
    root.dataset.fallback = "true";
  });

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
    if (transitMat) {
      transitMat.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    }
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
    // less mouse sway on aerial so 俯視 stays stable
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
      // sample base / mid / tip so tall towers stay pickable
      const samples = [lm.base, lm.pos, lm.tip];
      for (const s of samples) {
        cityRoot.localToWorld(tmp.copy(s));
        tmp.project(camera);
        if (tmp.z > 1) continue;
        const sx = (tmp.x * 0.5 + 0.5) * window.innerWidth;
        const sy = (-tmp.y * 0.5 + 0.5) * window.innerHeight;
        const d = Math.hypot(sx - pointer.x, sy - pointer.y);
        const thresh = lm.hitPx;
        if (d < thresh && d < bestDist) {
          bestDist = d;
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
      // Ethan-like: labels appear on hover / project focus, not always on
      el.style.opacity = visible && on ? "1" : "0";
      if (material && activeProject === i) {
        const wp = cityRoot.localToWorld(anchor.clone());
        material.uniforms.uHover.value.set(wp.x, wp.z, 16, wp.y);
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
          Math.max(14, hoveredLandmark.h * 0.12 * cityRoot.scale.x),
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
    // settle faster into Contact 俯視 so it doesn't linger on the mid street shot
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
    setCity(next) {
      return rebuildCity(next);
    },
    /** Screen-space landmark hits for QA / browse simulation */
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
    ready: boot,
  };
}
