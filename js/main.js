(() => {
  const STORAGE_KEY = "jackchan-city";
  const VALID = new Set(["toronto", "hongkong"]);
  const LABELS = { toronto: "Toronto", hongkong: "Hong Kong" };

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

  function applyCity(city, { persist = true } = {}) {
    if (!VALID.has(city)) return;
    document.documentElement.dataset.city = city;

    document.querySelectorAll("[data-set-city]").forEach((btn) => {
      const active = btn.getAttribute("data-set-city") === city;
      btn.setAttribute("aria-pressed", active ? "true" : "false");
    });

    document.querySelectorAll("[data-city-label]").forEach((el) => {
      el.textContent = LABELS[city];
    });

    if (persist) {
      localStorage.setItem(STORAGE_KEY, city);
      const url = new URL(window.location.href);
      url.searchParams.set("city", city);
      window.history.replaceState({}, "", url);
    }
  }

  applyCity(getInitialCity(), { persist: Boolean(readQueryCity()) || Boolean(localStorage.getItem(STORAGE_KEY)) });

  document.querySelectorAll("[data-set-city]").forEach((btn) => {
    btn.addEventListener("click", () => {
      applyCity(btn.getAttribute("data-set-city"));
    });
  });

  const revealTargets = document.querySelectorAll(
    ".story, .stats, .provenance, .work, .side, .contact, .project-group"
  );
  revealTargets.forEach((el) => el.classList.add("reveal"));

  if ("IntersectionObserver" in window) {
    const io = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (entry.isIntersecting) {
            entry.target.classList.add("is-visible");
            io.unobserve(entry.target);
          }
        });
      },
      { threshold: 0.12, rootMargin: "0px 0px -8% 0px" }
    );
    revealTargets.forEach((el) => io.observe(el));
  } else {
    revealTargets.forEach((el) => el.classList.add("is-visible"));
  }
})();
