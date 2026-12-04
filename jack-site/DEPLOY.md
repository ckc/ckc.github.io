# Containerize → live preview

Static Three.js personal site served by nginx in Docker.

## Prerequisites

- Docker Desktop (or Docker Engine + Compose plugin)
- Ports `8080` free (or change the mapping)

## 1. Get the site

```bash
git clone --branch cursor/personal-site-toronto-hk-8508 --single-branch \
  https://github.com/ckc/ckc.github.io.git
cd ckc.github.io/jack-site
```

Or from this repo checkout:

```bash
cd jack-site
```

## 2. Build the image

```bash
docker build -t jack-chan-site:latest .
```

## 3. Run the container (live preview)

```bash
docker run --rm -d --name jack-chan-site -p 8080:80 jack-chan-site:latest
```

Open: **http://127.0.0.1:8080**

City switcher: top-right `toronto.website.com` / `hongkong.website.com`  
Scroll to turn the 3D skyline.

## 4. Or use Compose

```bash
docker compose up -d --build
```

Same URL: **http://127.0.0.1:8080**

```bash
docker compose logs -f
docker compose down
```

## 5. Stop / remove

```bash
docker stop jack-chan-site
# image still kept:
docker rmi jack-chan-site:latest
```

## 6. Optional: Cursor publish (hosted preview)

From a Cloud Agent run on this repo:

1. Serve or Docker-run the app so a local `http://127.0.0.1:<port>` answers.
2. Call / confirm **Publish** with `project_dir: jack-site`, slug `glocal-ops`.
3. Accept terms in the Cursor Publish dialog (private or team).

## Notes

- Three.js loads from jsdelivr via import map (needs outbound HTTPS from the browser).
- No Node build step — HTML/CSS/JS are copied as-is into nginx.
