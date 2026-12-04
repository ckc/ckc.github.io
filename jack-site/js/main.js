import { createEngine } from "./city.js?v=balance1";

const STORAGE_KEY = "jackchan-city";
const VALID = new Set(["toronto", "hongkong"]);
const LABELS = { toronto: "Toronto", hongkong: "Hong Kong" };
const BEACONS = {
  toronto: ["CN Tower", "First Canadian Place", "Scotia Plaza"],
  hongkong: ["IFC", "Bank of China", "ICC"],
};

const yearEl = document.getElementById("year");
if (yearEl) yearEl.textContent = String(new Date().getFullYear());

function readQueryCity() {
  const params = new URLSearchParams(window.location.search);
  const city = (params.get("city") || "").toLowerCase();
  return VALID.has(city) ? city : null;
}

function getInitialCity() {
  return readQueryCity() || localStorage.getItem(STORAGE_KEY) || "toronto";
}

function applyCityChrome(city, { persist = true } = {}) {
  if (!VALID.has(city)) return;
  document.documentElement.dataset.city = city;
  document.querySelectorAll("[data-set-city]").forEach((btn) => {
    btn.setAttribute("aria-pressed", btn.getAttribute("data-set-city") === city ? "true" : "false");
  });
  document.querySelectorAll("[data-city-label]").forEach((el) => {
    el.textContent = LABELS[city];
  });
  const names = BEACONS[city] || BEACONS.toronto;
  document.querySelectorAll("[data-beacon-text]").forEach((el, i) => {
    if (names[i]) el.textContent = names[i];
  });
  if (persist) {
    localStorage.setItem(STORAGE_KEY, city);
    const url = new URL(window.location.href);
    url.searchParams.set("city", city);
    history.replaceState({}, "", url);
  }
}

const initialCity = getInitialCity();
applyCityChrome(initialCity, {
  persist: Boolean(readQueryCity()) || Boolean(localStorage.getItem(STORAGE_KEY)),
});

// Header scroll state
const header = document.querySelector(".site-header");
const onScrollHeader = () => {
  if (!header) return;
  header.dataset.scrolled = window.scrollY > 40 ? "true" : "false";
};
onScrollHeader();
window.addEventListener("scroll", onScrollHeader, { passive: true });

// HUD rail + reveals
const sections = Array.from(document.querySelectorAll("[data-scene]"));
const hud = document.querySelector(".hud");
const hudButtons = Array.from(document.querySelectorAll(".hud-rail button"));

if (sections.length && hudButtons.length) {
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        const idx = sections.indexOf(entry.target);
        if (hud) hud.dataset.section = String(idx);
        hudButtons.forEach((btn, i) => {
          const active = i === idx;
          btn.dataset.active = active ? "true" : "false";
          if (active) btn.setAttribute("aria-current", "true");
          else btn.removeAttribute("aria-current");
        });
      }
    },
    { rootMargin: "-50% 0px -50% 0px" }
  );
  sections.forEach((s) => io.observe(s));

  hudButtons.forEach((btn, i) => {
    btn.addEventListener("click", () => {
      const smooth = !matchMedia("(prefers-reduced-motion: reduce)").matches;
      sections[i]?.scrollIntoView({ behavior: smooth ? "smooth" : "auto" });
    });
  });
}

document.documentElement.dataset.revealReady = "true";
const revealEls = Array.from(document.querySelectorAll("[data-reveal]"));
if (revealEls.length) {
  const rio = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (!entry.isIntersecting) continue;
        entry.target.classList.add("is-visible");
        rio.unobserve(entry.target);
      }
    },
    { rootMargin: "0px 0px -12% 0px" }
  );
  revealEls.forEach((el) => rio.observe(el));
}

// Count-up stats
document.querySelectorAll("[data-count-to]").forEach((el) => {
  const to = Number(el.getAttribute("data-count-to") || 0);
  const suffix = el.getAttribute("data-suffix") || "";
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) {
    el.textContent = `${to}${suffix}`;
    return;
  }
  const io = new IntersectionObserver(
    ([entry]) => {
      if (!entry.isIntersecting) return;
      io.disconnect();
      const start = performance.now();
      const tick = (now) => {
        const t = Math.min(1, (now - start) / 1600);
        const eased = 1 - Math.pow(1 - t, 4);
        el.textContent = `${Math.round(to * eased)}${suffix}`;
        if (t < 1) requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    },
    { threshold: 0.6 }
  );
  io.observe(el);
});

// 3D city engine (home page only)
const sceneRoot = document.querySelector(".scene");
const canvas = document.querySelector(".scene-canvas");
let engine = null;

async function bootCity(city) {
  if (!sceneRoot || !canvas) return;
  try {
    engine?.dispose?.();
    const reducedMotion = matchMedia("(prefers-reduced-motion: reduce)").matches;
    const mobile = matchMedia("(max-width: 768px), (pointer: coarse)").matches;
    engine = createEngine({
      root: sceneRoot,
      canvas,
      reducedMotion,
      mobile,
      city,
    });
    window.__jackEngine = engine;
  } catch (err) {
    console.warn("City scene failed", err);
    sceneRoot.dataset.fallback = "true";
  }
}

if (sceneRoot && canvas) {
  bootCity(initialCity);
}

document.querySelectorAll("[data-set-city]").forEach((btn) => {
  btn.addEventListener("click", async () => {
    const city = btn.getAttribute("data-set-city");
    applyCityChrome(city);
    try {
      if (engine?.setCity) await engine.setCity(city);
      else await bootCity(city);
    } catch (err) {
      console.warn(err);
    }
  });
});
