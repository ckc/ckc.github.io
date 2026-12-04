import { createEngine } from "./countryside.js?v=lucan1";

const yearEl = document.getElementById("year");
if (yearEl) yearEl.textContent = String(new Date().getFullYear());

const header = document.querySelector(".site-header");
const onScrollHeader = () => {
  if (!header) return;
  header.dataset.scrolled = window.scrollY > 40 ? "true" : "false";
};
onScrollHeader();
window.addEventListener("scroll", onScrollHeader, { passive: true });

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

const sceneRoot = document.querySelector(".scene");
const canvas = document.querySelector(".scene-canvas");
let engine = null;

async function boot() {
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
    });
    window.__lucanEngine = engine;
  } catch (err) {
    console.warn("Countryside scene failed", err);
    sceneRoot.dataset.fallback = "true";
  }
}

if (sceneRoot && canvas) boot();
