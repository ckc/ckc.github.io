import * as THREE from "three";

const CITIES = {
  toronto: {
    clear: 0x05080f,
    fog: 0x071018,
    building: 0x1a2433,
    buildingLit: 0x2a3a4f,
    windowWarm: 0xffd9a0,
    windowCool: 0xa8d8ff,
    water: 0x0a1520,
    landmark: 0xc9d7e8,
    signal: 0x5eb8e8,
    density: 0.72,
    maxH: 42,
    landmarkKind: "cn",
  },
  hongkong: {
    clear: 0x07050a,
    fog: 0x100814,
    building: 0x1c1524,
    buildingLit: 0x3a2a38,
    windowWarm: 0xffb060,
    windowCool: 0xff7a3c,
    water: 0x0a0e18,
    landmark: 0xf0d2b0,
    signal: 0xff5c21,
    density: 1,
    maxH: 58,
    landmarkKind: "ifc",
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

function makeWindowTexture(theme) {
  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d");
  ctx.fillStyle = "#0b0d12";
  ctx.fillRect(0, 0, size, size);
  const cols = 8;
  const rows = 10;
  const cw = size / cols;
  const ch = size / rows;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      if (Math.random() < 0.28) continue;
      const warm = Math.random() > 0.45;
      const c = warm ? theme.windowWarm : theme.windowCool;
      const r = (c >> 16) & 255;
      const g = (c >> 8) & 255;
      const b = c & 255;
      const a = 0.35 + Math.random() * 0.65;
      ctx.fillStyle = `rgba(${r},${g},${b},${a})`;
      ctx.fillRect(x * cw + 1, y * ch + 1, cw - 2, ch - 2);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.NearestFilter;
  tex.minFilter = THREE.NearestFilter;
  return tex;
}

function createGround(theme) {
  const group = new THREE.Group();
  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(320, 320),
    new THREE.MeshStandardMaterial({ color: 0x080a0e, roughness: 1, roughnessMap: null })
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = 0;
  group.add(ground);

  const water = new THREE.Mesh(
    new THREE.PlaneGeometry(320, 90),
    new THREE.MeshStandardMaterial({
      color: theme.water,
      metalness: 0.7,
      roughness: 0.25,
      emissive: theme.water,
      emissiveIntensity: 0.15,
    })
  );
  water.rotation.x = -Math.PI / 2;
  water.position.set(0, 0.05, 95);
  group.add(water);
  return group;
}

function createLandmark(theme) {
  const g = new THREE.Group();
  if (theme.landmarkKind === "cn") {
    const shaft = new THREE.Mesh(
      new THREE.CylinderGeometry(0.55, 1.1, 48, 12),
      new THREE.MeshStandardMaterial({ color: theme.landmark, metalness: 0.4, roughness: 0.35, emissive: theme.signal, emissiveIntensity: 0.15 })
    );
    shaft.position.y = 24;
    const pod = new THREE.Mesh(
      new THREE.SphereGeometry(3.2, 20, 14),
      new THREE.MeshStandardMaterial({ color: 0xd8e6f5, metalness: 0.5, roughness: 0.25, emissive: theme.signal, emissiveIntensity: 0.35 })
    );
    pod.position.y = 34;
    const tip = new THREE.Mesh(
      new THREE.CylinderGeometry(0.12, 0.35, 14, 8),
      new THREE.MeshStandardMaterial({ color: theme.landmark, emissive: theme.signal, emissiveIntensity: 0.5 })
    );
    tip.position.y = 48;
    g.add(shaft, pod, tip);
  } else {
    // Dense twin towers + needle (HK vibe)
    const mat = new THREE.MeshStandardMaterial({
      color: theme.landmark,
      metalness: 0.55,
      roughness: 0.28,
      emissive: theme.signal,
      emissiveIntensity: 0.22,
    });
    const a = new THREE.Mesh(new THREE.BoxGeometry(6, 62, 6), mat);
    a.position.set(-5, 31, 0);
    const b = new THREE.Mesh(new THREE.BoxGeometry(5.2, 54, 5.2), mat.clone());
    b.position.set(5, 27, 2);
    const spire = new THREE.Mesh(
      new THREE.CylinderGeometry(0.2, 0.8, 18, 8),
      new THREE.MeshStandardMaterial({ color: 0xffd0a8, emissive: theme.signal, emissiveIntensity: 0.55 })
    );
    spire.position.set(-5, 71, 0);
    g.add(a, b, spire);
  }
  g.position.set(0, 0, -8);
  return g;
}

function buildCityBlocks(theme, seed) {
  const rand = mulberry32(seed);
  const boxes = [];
  const beaconAnchors = [];

  const half = 70;
  const step = theme.density > 0.9 ? 7.5 : 9.5;

  for (let x = -half; x <= half; x += step) {
    for (let z = -half; z <= 55; z += step) {
      if (Math.hypot(x, z + 8) < 14) continue; // leave plaza for landmark
      if (z > 70) continue;
      if (rand() > theme.density) continue;

      const w = 3.2 + rand() * 5.5;
      const d = 3.2 + rand() * 5.5;
      const h = 4 + Math.pow(rand(), 1.35) * theme.maxH * (z < 10 ? 1.15 : 0.85);
      const px = x + (rand() - 0.5) * 2.2;
      const pz = z + (rand() - 0.5) * 2.2;
      boxes.push({ x: px, z: pz, w, d, h });
    }
  }

  // Pick 3 tall buildings as beacon anchors
  const tall = [...boxes].sort((a, b) => b.h - a.h).slice(0, 8);
  for (let i = 0; i < 3; i++) {
    const b = tall[i * 2] || tall[i];
    if (!b) continue;
    beaconAnchors.push(new THREE.Vector3(b.x, b.h + 2, b.z));
  }

  const geo = new THREE.BoxGeometry(1, 1, 1);
  geo.translate(0, 0.5, 0);
  const windowTex = makeWindowTexture(theme);
  const mat = new THREE.MeshStandardMaterial({
    color: theme.buildingLit,
    roughness: 0.72,
    metalness: 0.18,
    emissive: theme.windowCool,
    emissiveMap: windowTex,
    emissiveIntensity: 0.85,
  });

  const mesh = new THREE.InstancedMesh(geo, mat, boxes.length);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  const dummy = new THREE.Object3D();
  boxes.forEach((b, i) => {
    dummy.position.set(b.x, 0, b.z);
    dummy.scale.set(b.w, b.h, b.d);
    dummy.updateMatrix();
    mesh.setMatrixAt(i, dummy.matrix);
  });
  mesh.instanceMatrix.needsUpdate = true;
  mesh.castShadow = false;
  mesh.receiveShadow = false;

  // UV repeat variation via material — keep simple
  windowTex.repeat.set(2, 4);

  return { mesh, beaconAnchors, count: boxes.length };
}

function createStars() {
  const count = 700;
  const positions = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const r = 180 + Math.random() * 120;
    const theta = Math.random() * Math.PI * 2;
    const phi = Math.acos(2 * Math.random() - 1) * 0.45;
    positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = Math.abs(r * Math.cos(phi)) + 20;
    positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  return new THREE.Points(
    geo,
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.55, sizeAttenuation: true, transparent: true, opacity: 0.75 })
  );
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function sectionProgress() {
  const sections = Array.from(document.querySelectorAll("[data-scene]"));
  if (sections.length < 2) return 0;
  const maxScroll = document.documentElement.scrollHeight - window.innerHeight;
  if (maxScroll <= 0) return 0;
  return Math.min(1, Math.max(0, window.scrollY / maxScroll));
}

export function createEngine({ root, canvas, reducedMotion = false, mobile = false, city = "toronto" }) {
  let theme = CITIES[city] || CITIES.toronto;
  let disposed = false;
  let activeProject = -1;
  let pointer = { x: 0, y: 0, active: false };

  const renderer = new THREE.WebGLRenderer({
    canvas,
    antialias: false,
    alpha: false,
    powerPreference: "high-performance",
  });
  renderer.setClearColor(theme.clear, 1);
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, mobile ? 1.35 : 1.75));
  renderer.setSize(window.innerWidth, window.innerHeight, false);
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  scene.fog = new THREE.FogExp2(theme.fog, 0.011);

  const camera = new THREE.PerspectiveCamera(42, window.innerWidth / window.innerHeight, 0.1, 500);
  camera.position.set(0, 28, 90);

  const hemi = new THREE.HemisphereLight(0xb8d4ff, 0x0a0a10, 0.55);
  const key = new THREE.DirectionalLight(0xffffff, 0.55);
  key.position.set(40, 80, 20);
  const rim = new THREE.DirectionalLight(theme.signal, 0.35);
  rim.position.set(-30, 40, -40);
  scene.add(hemi, key, rim);

  let cityRoot = new THREE.Group();
  scene.add(cityRoot);
  let stars = createStars();
  scene.add(stars);

  let beaconAnchors = [];
  let cityMesh = null;

  function rebuildCity(nextCity) {
    theme = CITIES[nextCity] || CITIES.toronto;
    renderer.setClearColor(theme.clear, 1);
    scene.fog.color.setHex(theme.fog);
    rim.color.setHex(theme.signal);

    while (cityRoot.children.length) {
      const c = cityRoot.children.pop();
      c.traverse?.((obj) => {
        if (obj.geometry) obj.geometry.dispose?.();
        if (obj.material) {
          if (Array.isArray(obj.material)) obj.material.forEach((m) => m.dispose?.());
          else {
            obj.material.map?.dispose?.();
            obj.material.emissiveMap?.dispose?.();
            obj.material.dispose?.();
          }
        }
      });
    }

    cityRoot.add(createGround(theme));
    cityRoot.add(createLandmark(theme));
    const built = buildCityBlocks(theme, nextCity === "hongkong" ? 42 : 17);
    cityMesh = built.mesh;
    beaconAnchors = built.beaconAnchors;
    cityRoot.add(cityMesh);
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

  // Track project hover for beacons / row highlight
  document.addEventListener("pointerover", (e) => {
    const row = e.target.closest?.("[data-project-row]");
    if (row) activeProject = Number(row.dataset.projectIndex ?? -1);
  });
  document.addEventListener("pointerout", (e) => {
    const row = e.target.closest?.("[data-project-row]");
    if (row) activeProject = -1;
  });

  let smooth = 0;
  let raf = 0;

  function updateCamera(t) {
    const p = smoothstep(t);
    // Orbit + rise as you scroll — skyline turns
    const angle = lerp(-0.55, 1.85, p);
    const radius = lerp(95, 48, p);
    const height = lerp(18, 55, p);
    const lookY = lerp(10, 22, p);
    const cx = Math.sin(angle) * radius;
    const cz = Math.cos(angle) * radius;
    const mouseX = pointer.active ? (pointer.x / window.innerWidth - 0.5) * 6 : 0;
    const mouseY = pointer.active ? (pointer.y / window.innerHeight - 0.5) * 4 : 0;

    camera.position.set(cx + mouseX * 0.35, height - mouseY * 0.25, cz);
    camera.lookAt(mouseX * 0.15, lookY, -8);
    cityRoot.rotation.y = lerp(0, 0.15, p);
  }

  function updateBeacons() {
    beacons.forEach((el, i) => {
      const anchor = beaconAnchors[i];
      if (!anchor) {
        el.style.opacity = "0";
        return;
      }
      _v.copy(anchor).project(camera);
      const visible = _v.z < 1 && Math.abs(_v.x) < 1.15 && Math.abs(_v.y) < 1.15;
      const x = (_v.x * 0.5 + 0.5) * window.innerWidth;
      const y = (-_v.y * 0.5 + 0.5) * window.innerHeight;
      el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
      const on = activeProject === i;
      el.dataset.active = on ? "true" : "false";
      el.style.opacity = visible ? (on ? "1" : "0.55") : "0";
    });

    projectRows().forEach((row, i) => {
      row.classList.toggle("is-scene-active", activeProject === i);
    });
  }

  function updateReticle() {
    if (!reticle || !pointer.active || mobile) {
      if (reticle) reticle.style.opacity = "0";
      return;
    }
    ndc.x = (pointer.x / window.innerWidth) * 2 - 1;
    ndc.y = -(pointer.y / window.innerHeight) * 2 + 1;
    raycaster.setFromCamera(ndc, camera);
    const hits = cityMesh ? raycaster.intersectObject(cityMesh, false) : [];
    reticle.style.transform = `translate3d(${pointer.x}px, ${pointer.y}px, 0)`;
    if (hits.length) {
      reticle.dataset.state = "building";
      reticle.style.opacity = "1";
      if (reticleTag) reticleTag.textContent = city === "hongkong" ? "HK tower" : "TO tower";
    } else {
      reticle.dataset.state = "idle";
      reticle.style.opacity = "0.35";
      if (reticleTag) reticleTag.textContent = "";
    }
  }

  function frame() {
    if (disposed) return;
    raf = requestAnimationFrame(frame);
    const target = reducedMotion ? sectionProgress() : sectionProgress();
    const ease = reducedMotion ? 1 : 0.075;
    smooth += (target - smooth) * ease;
    updateCamera(smooth);
    updateBeacons();
    updateReticle();
    // subtle window shimmer
    if (cityMesh?.material?.emissiveMap && !reducedMotion) {
      cityMesh.material.emissiveIntensity = 0.75 + Math.sin(performance.now() * 0.0012) * 0.12;
    }
    stars.rotation.y += 0.00015;
    renderer.render(scene, camera);
  }

  root.dataset.ready = "true";
  frame();

  return {
    setCity(next) {
      city = next;
      rebuildCity(next);
      // refresh reticle label base
    },
    dispose() {
      disposed = true;
      cancelAnimationFrame(raf);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerleave", onPointerLeave);
      renderer.dispose();
      delete root.dataset.ready;
    },
  };
}
