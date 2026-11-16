// Four Seasons Properties : le bouton qui ramène en haut de la page, en bas à droite (Greg, 16.11.2026).
// Il apparaît une fois la page descendue, et se pose de lui-même : rien dans le HTML.
(function () {
  "use strict";
  const en = (document.documentElement.lang || "").toLowerCase().startsWith("en");
  const b = document.createElement("button");
  b.type = "button";
  b.className = "mb-haut-page";
  b.setAttribute("aria-label", en ? "Back to top" : "Revenir en haut");
  b.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  b.addEventListener("click", () => {
    const calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: 0, behavior: calme ? "auto" : "smooth" });
  });
  document.body.appendChild(b);
  let vu = null;
  const suivre = () => {
    const montrer = window.scrollY > window.innerHeight * 0.8;
    if (montrer !== vu) { vu = montrer; b.classList.toggle("visible", montrer); }
  };
  window.addEventListener("scroll", suivre, { passive: true });
  suivre();
})();
