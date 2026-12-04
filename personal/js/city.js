import * as THREE from "three";

/**
 * Point-cloud city engine (ethanmckanna.com style):
 * real OSM footprints → façade/edge point samples → soft circular point shader.
 */

const THEMES = {
  toronto: {
    clear: 0x05070c,
    fogNear: 40,
    fogFar: 280,
    base: new THREE.Color(0x8fa4bc),
    signal: new THREE.Color(0x5eb8e8),
    water: 0x0a1520,
    dataUrl: "./data/toronto.json",
  },
  hongkong: {
    clear: 0x08050a,
    fogNear: 35,
    fogFar: 260,
    base: new THREE.Color(0xc4a890),
    signal: new THREE.Color(0xff5c21),
    water: 0x0a0e16,
    dataUrl: "./data/hongkong.json",
  },
};

const TYPE = { structure: 0, window: 1, ground: 2, water: 3, tree: 4, horizon: 5, landmark: 6 };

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
    this.positions.push(x, y, z);
    this.types.push(type);
    this.rands.push(Math.random());
    // downtown rises first
    const d = Math.hypot(x, z);
    this.delays.push(Math.min(0.85, d / 140));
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

  /** Extrude a building footprint like Ethan's façade sampler. */
  building(ring, h, { windows = true, scatter = 0.22, landmark = false } = {}) {
    const rand = Math.random;
    const dens = this.density;
    const pts = ring.length >= 3 ? ring : null;
    if (!pts) return;

    const typeStruct = landmark ? TYPE.landmark : TYPE.structure;
    const typeWin = landmark ? TYPE.landmark : TYPE.window;

    // vertical edges + roof ring + floor rings
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i];
      const b = pts[(i + 1) % pts.length];
      this.line(a[0], 0, a[1], a[0], h, a[1], 0.55 / dens, typeStruct);
      this.line(a[0], h, a[1], b[0], h, b[1], 0.7 / dens, typeStruct);
      if (h > 12) {
        const floors = h > 40 ? 4.2 : 3.5;
        for (let y = floors; y < h - 1; y += floors) {
          this.line(a[0], y, a[1], b[0], y, b[1], 1.1 / dens, TYPE.structure);
        }
      }
      // window columns
      const edgeLen = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (windows && edgeLen > 2) {
        const cols = Math.max(2, Math.round(edgeLen / 1.7));
        for (let c = 1; c < cols; c++) {
          const t = c / cols;
          const x = a[0] + (b[0] - a[0]) * t;
          const z = a[1] + (b[1] - a[1]) * t;
          this.line(x, 1.2, z, x, h - 1, z, 1.25 / dens, typeWin);
        }
      }
      // scatter points on façade face
      const count = Math.round(edgeLen * h * scatter * dens);
      for (let k = 0; k < count; k++) {
        const t = rand();
        const y = rand() * h;
        this.push(a[0] + (b[0] - a[0]) * t, y, a[1] + (b[1] - a[1]) * t, y > 3 && windows ? typeWin : typeStruct);
      }
    }

    // roof fill
    const xs = pts.map((p) => p[0]);
    const zs = pts.map((p) => p[1]);
    const minX = Math.min(...xs);
    const maxX = Math.max(...xs);
    const minZ = Math.min(...zs);
    const maxZ = Math.max(...zs);
    const roofN = Math.round((maxX - minX) * (maxZ - minZ) * 0.08 * dens);
    for (let i = 0; i < roofN; i++) {
      this.push(minX + rand() * (maxX - minX), h, minZ + rand() * (maxZ - minZ), typeStruct);
    }
    // antenna on tall buildings
    if (h > 70 && rand() > 0.45) {
      const cx = (minX + maxX) / 2;
      const cz = (minZ + maxZ) / 2;
      this.line(cx, h, cz, cx, h + 5 + rand() * 10, cz, 0.45 / dens, TYPE.landmark);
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
      uSize: { value: 1.15 },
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
        return 1.0 - smoothstep(uFogNear, uFogFar, depth);
      }
      float distanceGain(float depth) {
        return mix(1.0, 1.75, smoothstep(120.0, 420.0, depth));
      }

      void main() {
        vec3 p = position;
        float k = clamp((uIntro - aDelay) / 0.45, 0.0, 1.0);
        k = 1.0 - pow(1.0 - k, 3.0);
        p.y *= k;

        bool isWater = aType > 2.5 && aType < 3.5;
        bool isHorizon = aType > 4.5 && aType < 5.5;
        bool isLandmark = aType > 5.5;
        bool isWindow = aType > 0.5 && aType < 1.5;

        if (isWater) {
          p.y += sin(p.x * 0.2 + uTime * 1.05) * 0.2
               + sin(p.z * 0.45 - uTime * 0.65) * 0.16;
        }

        // hover highlight near selected building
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
          aType < 0.5 ? 0.72 :
          isWindow ? 0.28 + 0.12 * sin(uTime * 1.3 + aRand * 30.0) :
          aType < 2.5 ? 0.22 :
          isWater ? 0.14 + 0.1 * sin(uTime * 2.0 + aRand * 40.0) :
          isHorizon ? 0.12 :
          isLandmark ? 0.85 : 0.35;

        vec3 col = uBase;
        if (isWindow) col = mix(uBase, uSignal, 0.55 + 0.35 * aRand);
        if (isLandmark) col = mix(uBase, uSignal, 0.75);
        if (isWater) col = mix(uBase, vec3(0.35, 0.55, 0.75), 0.5);
        col = mix(col, uSignal, clamp(glow * 0.9 + hover * 0.85, 0.0, 1.0));

        vColor = col * (0.55 + 0.45 * fogFactor(depth)) * distanceGain(depth);
        vAlpha = baseA * fogFactor(depth) * k;
        vAlpha = clamp(vAlpha + glow * 0.35 + hover * 0.4, 0.0, 1.0);

        float size = uSize * uPixelRatio * (isLandmark ? 1.35 : isWindow ? 1.05 : 0.95);
        size *= mix(1.2, 0.55, smoothstep(30.0, 220.0, depth));
        gl_PointSize = clamp(size, 0.6, 9.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vAlpha;
      void main() {
        vec2 c = gl_PointCoord - 0.5;
        float r = length(c);
        if (r > 0.5) discard;
        float a = smoothstep(0.5, 0.08, r);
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

function isLandmarkName(name = "") {
  const n = name.toLowerCase();
  return (
    n.includes("cn tower") ||
    n.includes("first canadian") ||
    n.includes("scotia plaza") ||
    n.includes("international finance") ||
    n.includes("bank of china") ||
    n.includes("中銀") ||
    n.includes("金融中心") ||
    n.includes("central plaza") ||
    n.includes("中環廣場") ||
    n.includes("the center") ||
    n.includes("中環中心")
  );
}

async function buildCityPoints(city, mobile) {
  const theme = THEMES[city];
  const dens = mobile ? 0.55 : 1;
  const res = await fetch(theme.dataUrl);
  if (!res.ok) throw new Error(`Failed to load ${theme.dataUrl}`);
  const data = await res.json();

  const builder = new PointBuilder(dens);
  builder.groundGrid(95, mobile ? 10 : 7);
  builder.waterPlane(55, 105, 200, dens);
  builder.horizon(160, mobile ? 80 : 140);

  const beacons = [];
  const buildings = data.buildings || [];

  for (const b of buildings) {
    const ring = ringFromBuilding(b);
    const landmark = isLandmarkName(b.name) || b.h > 110;
    builder.building(ring, b.h, {
      windows: b.h > 18,
      scatter: landmark ? 0.16 : b.h > 40 ? 0.2 : 0.28,
      landmark,
    });
  }

  // Pick beacon anchors: tallest named
  const named = buildings.filter((b) => b.name).sort((a, b) => b.h - a.h);
  for (const b of named) {
    if (beacons.length >= 3) break;
    const cx = (b.x0 + b.x1) / 2;
    const cz = (b.z0 + b.z1) / 2;
    if (beacons.some((p) => Math.hypot(p.x - cx, p.z - cz) < 18)) continue;
    beacons.push({ x: cx, y: b.h + 2, z: cz, name: b.name, h: b.h });
  }
  while (beacons.length < 3 && buildings[beacons.length]) {
    const b = buildings[beacons.length];
    beacons.push({ x: (b.x0 + b.x1) / 2, y: b.h + 2, z: (b.z0 + b.z1) / 2, name: b.name || "Tower", h: b.h });
  }

  return { geometry: builder.toGeometry(), beacons, count: builder.types.length };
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

export function createEngine({ root, canvas, reducedMotion = false, mobile = false, city = "toronto" }) {
  let theme = THEMES[city] || THEMES.toronto;
  let disposed = false;
  let activeProject = -1;
  let currentCity = city;
  let pointer = { x: 0, y: 0, active: false };
  let beaconAnchors = [];
  let intro = reducedMotion ? 1 : 0;
  let points = null;
  let material = null;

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
  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.5, 800);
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
    renderer.setClearColor(theme.clear, 1);

    while (cityRoot.children.length) {
      const c = cityRoot.children.pop();
      c.geometry?.dispose?.();
      c.material?.dispose?.();
    }

    material = createPointMaterial(theme);
    material.uniforms.uAspect.value = window.innerWidth / window.innerHeight;
    material.uniforms.uPixelRatio.value = Math.min(window.devicePixelRatio || 1, 2);
    intro = reducedMotion ? 1 : 0;

    const built = await buildCityPoints(nextCity, mobile);
    beaconAnchors = built.beacons.map((b) => new THREE.Vector3(b.x, b.y, b.z));

    // Update beacon label text from real building names
    built.beacons.forEach((b, i) => {
      const el = root.querySelectorAll("[data-beacon-text]")[i];
      if (el && b.name) {
        // Shorten bilingual names
        const short = b.name.split(" ").slice(0, 4).join(" ").replace(/國際金融中心二期\s*/, "IFC Two · ").replace(/中銀大廈\s*/, "");
        el.textContent = short.length > 28 ? short.slice(0, 26) + "…" : short;
      }
    });

    points = new THREE.Points(built.geometry, material);
    cityRoot.add(points);
    root.dataset.ready = "true";
    delete root.dataset.fallback;
  }

  const boot = rebuildCity(city).catch((err) => {
    console.warn(err);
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
  const clock = new THREE.Clock();

  function updateCamera(t) {
    const p = smoothstep(t);
    const angle = lerp(-0.7, 2.0, p);
    const radius = lerp(118, 55, p);
    const height = lerp(22, 72, p);
    const lookY = lerp(14, 36, p);
    const cx = Math.sin(angle) * radius;
    const cz = Math.cos(angle) * radius;
    const mouseX = pointer.active ? (pointer.x / window.innerWidth - 0.5) * 8 : 0;
    const mouseY = pointer.active ? (pointer.y / window.innerHeight - 0.5) * 5 : 0;
    camera.position.set(cx + mouseX * 0.4, height - mouseY * 0.3, cz);
    camera.lookAt(mouseX * 0.15, lookY, -8);
    cityRoot.rotation.y = lerp(0, 0.1, p);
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
      if (material && on) {
        material.uniforms.uHover.value.set(anchor.x, anchor.z, 14, anchor.y);
        material.uniforms.uHoverAmt.value = 1;
      }
    });
    if (material && activeProject < 0) material.uniforms.uHoverAmt.value *= 0.9;
    projectRows().forEach((row, i) => row.classList.toggle("is-scene-active", activeProject === i));
  }

  function updateReticle() {
    if (!reticle || !pointer.active || mobile) {
      if (reticle) reticle.style.opacity = "0";
      return;
    }
    reticle.style.transform = `translate3d(${pointer.x}px, ${pointer.y}px, 0)`;
    reticle.dataset.state = "building";
    reticle.style.opacity = "0.55";
    if (reticleTag) reticleTag.textContent = currentCity === "hongkong" ? "Hong Kong" : "Toronto";
    if (material) {
      const ndcX = (pointer.x / window.innerWidth) * 2 - 1;
      const ndcY = -(pointer.y / window.innerHeight) * 2 + 1;
      material.uniforms.uPointer.value.set(ndcX, ndcY);
      material.uniforms.uGlow.value = 0.85;
    }
  }

  function frame() {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const dt = clock.getDelta();
    const t = clock.elapsedTime;
    if (!reducedMotion) intro = Math.min(1, intro + dt * 0.45);
    else intro = 1;

    const target = sectionProgress();
    smooth += (target - smooth) * (reducedMotion ? 1 : 0.07);
    updateCamera(smooth);
    updateBeacons();
    updateReticle();

    if (material) {
      material.uniforms.uTime.value = t;
      material.uniforms.uIntro.value = intro;
      if (!pointer.active) material.uniforms.uGlow.value *= 0.92;
    }
    renderer.render(scene, camera);
  }

  frame();

  return {
    setCity(next) {
      return rebuildCity(next);
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      while (cityRoot.children.length) {
        const c = cityRoot.children.pop();
        c.geometry?.dispose?.();
        c.material?.dispose?.();
      }
      renderer.dispose();
      delete root.dataset.ready;
    },
    ready: boot,
  };
}
