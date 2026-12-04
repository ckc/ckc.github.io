# Jack Chan personal site — static 3D skyline
FROM nginx:1.27-alpine

# SPA-ish static site (HTML/CSS/JS + importmap to Three.js CDN)
COPY nginx.conf /etc/nginx/conf.d/default.conf
COPY index.html projects.html /usr/share/nginx/html/
COPY css/ /usr/share/nginx/html/css/
COPY js/ /usr/share/nginx/html/js/
COPY data/ /usr/share/nginx/html/data/

EXPOSE 80

HEALTHCHECK --interval=30s --timeout=3s --start-period=5s --retries=3 \
  CMD wget -qO- http://127.0.0.1/ >/dev/null || exit 1
