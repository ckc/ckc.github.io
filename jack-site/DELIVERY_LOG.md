# Delivery log — Jack Chan personal site (Toronto / Hong Kong)

Branch: `cursor/personal-site-toronto-hk-8508`  
Repo: `https://github.com/ckc/ckc.github.io`  
Canonical app path: `jack-site/`  
Mirrors: `~/personal`, `personal/` in-repo  

This log records **what shipped and what was used**.  
Earliest wrong deliveries (Unsplash photo backgrounds, random pixel boxes with no city identity) are **omitted** on purpose.

---

## 1. What was made (current deliverable)

### Site structure
| Path | Role |
|------|------|
| `index.html` | Index / About / Selected work / Contact — Ethan-style section flow with Jack’s content |
| `projects.html` | Projects listing page |
| `css/styles.css` | Dark HUD UI, glass About panel, city switcher, beacons, reticle |
| `js/main.js` | Boot, city switch, scroll section HUD, engine wiring |
| `js/city.js` | Three.js WebGL point-cloud city engine (landmarks, cameras, shaders) |
| `data/toronto.json` | OSM downtown building footprints + heights (Toronto) |
| `data/hongkong.json` | OSM downtown building footprints + heights (Hong Kong) |
| `Dockerfile` + `nginx.conf` + `docker-compose.yml` | Static nginx:1.27-alpine container on port **8080** |
| `DEPLOY.md` | Build / run / preview steps |

### Content (Jack Chan)
- Brand: Jack Chan (K.C.)
- Role: data center ops — DigitalOcean, AWS HK, Microsoft, AMD
- Dual city: Toronto + Hong Kong
- Sections: Intro, About (+ stats), Selected work, Contact
- Top-right city switcher: `toronto.website.com` / `hongkong.website.com`

### 3D skyline (kept)
- Ethan-style **point-cloud / wire silhouette** (not photo backgrounds)
- Custom GLSL `ShaderMaterial` + additive points
- Near-white structure points, sparse warm accents, sharper cores
- Scroll-keyed **3 camera shots** (intro → work → contact)
- **Toronto landmarks:** CN Tower (legs + Skypod + antenna), First Canadian Place, TD Centre, Rogers Centre, City Hall
- **Hong Kong landmarks:** IFC Two / IFC One, Bank of China (X-brace prism), ICC (stepped crown, Kowloon)
- OSM fabric scaled under landmarks; exclusion zones so icons stay readable
- Wide establishing cameras so full landmark silhouettes fit (CN Tower / IFC+BoC+ICC)

### Runtime
- Live preview: `http://127.0.0.1:8080` (Docker `jack-chan-site:latest`)
- Cache-bust query on CSS/JS (latest tag in HTML: `?v=hk1`)

---

## 2. What was used (tools / stack)

| Item | Use |
|------|-----|
| **Three.js** (jsDelivr import map) | WebGL points, camera, scene |
| **Custom GLSL** vertex/fragment shaders | Point size, fog, landmark highlight, soft cores |
| **OpenStreetMap building extracts** | `toronto.json` / `hongkong.json` fabric |
| **Hand-modeled landmarks in JS** | CN Tower, IFC, BoC, ICC, etc. |
| **Docker + nginx:1.27-alpine** | Containerized static serve |
| **GitHub** `ckc/ckc.github.io` | Source + branch push |
| **Geist / Geist Mono** (Google Fonts) | Typography |
| **Reference:** [ethanmckanna.com](https://www.ethanmckanna.com/) | Layout, scroll-camera idea, point-cloud aesthetic, hover label UX |
| **User reference screenshots** | Clarity, CN Tower framing, hover names, high-angle last shot, text-vs-city readability |
| **Puppeteer + Chrome** (`puppeteer-core` + `/usr/local/bin/google-chrome`) | Headless browse / screenshot compare (ours vs Ethan) — script: `/tmp/site-compare/browse.mjs` |
| **curl / docker CLI** | Rebuild, health check, cache-bust verify |

---

## 3. Confirmed product decisions (from you)

| # | Decision |
|---|----------|
| 1 | **Yes** — mouse hover shows local landmark name (Ethan tooltip style) |
| 2 | **Only fix the last** camera → high-angle / isometric contact shot |
| 3 | **B)** Dim / fade the city **behind text areas only** (do not restyle About as a heavier card for this fix) |

---

## 4. Git history kept (meaningful iterations)

| Commit | What it locked in |
|--------|-------------------|
| `5219f23` | Real Toronto/HK OSM skylines as point clouds |
| `1e19c49` | Three scroll-keyed camera angles |
| `70c8321` | Sharper near-white wire lines |
| `992dce0` | Pulled camera back + full CN Tower silhouette |
| `ec059b1` / `8d10b05` | HK IFC + BoC + ICC + beacons |

(Earlier photo-background / random-box commits exist in history but are **not** the deliverable.)

---

## 5. Not yet applied (next code pass)

Still open after your answers + browse compare:

1. **Hover landmark names** — reticle tag shows CN Tower / BoC / ICC etc. when pointer is near (not city name only; not only project-row beacons)
2. **Last shot only** — raise contact camera to Ethan-like high isometric
3. **Option B** — left-side (text) city dim / fade so wireframe does not wash out headlines

### Browse simulation findings (Puppeteer + Chrome, 2026-12-04)

Screenshots: `/tmp/site-compare/ours-*.png` (+ Ethan snaps when that leg finishes).

| Check | Result |
|-------|--------|
| Hero Toronto / HK | Captured (`ours-00`, `ours-05`) |
| Hover mid-screen | Reticle tag = **"Toronto"** — **not** a landmark name (gap vs Ethan) |
| About / Work / Contact scroll | Captured; contact `dataset.shot = 2` |
| City switch + Projects | Worked (`ours-07-projects`) |

Confirms remaining work: hover landmark names, last-shot high angle polish, text-side city dim (B).

---

## 6. How to preview

```bash
cd jack-site
docker build -t jack-chan-site:latest .
docker rm -f jack-chan-site 2>/dev/null
docker run -d --name jack-chan-site -p 8080:80 jack-chan-site:latest
# → http://127.0.0.1:8080
```

Full steps: `DEPLOY.md`.
