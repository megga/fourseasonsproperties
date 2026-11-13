// Four Seasons Properties Marbella : le comportement de la fiche d'un bien.
//
// Le balisage vient de scripts/myproperties_marbella_fiche.py ; sans ce
// script, la fiche reste lisible : première photo, premier plan, deux
// paragraphes, vidéo avec son image. Rien ici ne part ailleurs que sur la page.

(function () {
  "use strict";

  // La grande photo : flèches précédente et suivante.
  const une = [...document.querySelectorAll(".fm-une > img")];
  let courante = 0;
  function montre(n) {
    courante = (n + une.length) % une.length;
    une.forEach((img, i) => img.setAttribute("aria-hidden", String(i !== courante)));
  }
  document.querySelector(".fm-une .fm-g")?.addEventListener("click", () => montre(courante - 1));
  document.querySelector(".fm-une .fm-d")?.addEventListener("click", () => montre(courante + 1));

  // La description complète.
  const plus = document.querySelector(".fm-bouton[data-plus]");
  plus?.addEventListener("click", () => {
    const ouvert = plus.getAttribute("aria-expanded") === "true";
    document.querySelectorAll(".fm-texte .fm-suite").forEach((p) => { p.hidden = ouvert; });
    plus.setAttribute("aria-expanded", String(!ouvert));
    plus.textContent = ouvert ? plus.dataset.plus : plus.dataset.moins;
  });

  // Les plans, un onglet par étage.
  const onglets = [...document.querySelectorAll(".fm-onglets button")];
  onglets.forEach((bouton) => bouton.addEventListener("click", () => {
    onglets.forEach((b) => b.setAttribute("aria-selected", String(b === bouton)));
    document.querySelectorAll(".fm-plans figure img").forEach((img) => { img.hidden = img.dataset.plan !== bouton.dataset.plan; });
  }));

  // La vidéo : un bouton pour lancer, un toucher pour mettre en pause.
  const video = document.querySelector(".fm-video video");
  const lire = document.querySelector(".fm-video button");
  if (video && lire) {
    const joue = () => { video.play(); lire.hidden = true; };
    lire.addEventListener("click", joue);
    video.addEventListener("click", () => {
      if (video.paused) joue();
      else { video.pause(); lire.hidden = false; }
    });
    video.addEventListener("ended", () => { lire.hidden = false; });
  }

  // La carte du quartier, en grand au clic ; la croix ou Échap la referment.
  const agrandir = document.querySelector(".fm-agrandir");
  const grande = document.querySelector(".fm-carte-grande");
  if (agrandir && grande && typeof grande.showModal === "function") {
    const ouvrir = () => {
      const img = grande.querySelector("img[data-src]");
      if (img && !img.getAttribute("src")) img.src = img.dataset.src;
      grande.showModal();
    };
    agrandir.addEventListener("click", ouvrir);
    // Le lieu du bien (sous le titre, et son repère) ouvre aussi la carte.
    document.querySelectorAll(".fm-tete .fm-lieu, .fm-reperes [data-repere='lieu']").forEach((el) => {
      el.classList.add("fm-vers-carte");
      el.setAttribute("role", "button");
      el.setAttribute("tabindex", "0");
      el.setAttribute("aria-label", agrandir.getAttribute("aria-label"));
      el.addEventListener("click", ouvrir);
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") { e.preventDefault(); ouvrir(); }
      });
    });
    grande.querySelector(".fm-fermer").addEventListener("click", () => grande.close());
  }

  // La visionneuse : toutes les photos, au clavier comme au doigt.
  const visionneuse = document.querySelector(".fm-visionneuse");
  const source = document.getElementById("fm-photos");
  if (!visionneuse || !source || typeof visionneuse.showModal !== "function") return;
  const photos = JSON.parse(source.textContent);
  const image = visionneuse.querySelector("img");
  let n = 0;
  function affiche(i) {
    n = (i + photos.length) % photos.length;
    image.src = photos[n][0];
    image.alt = photos[n][1];
  }
  document.querySelectorAll(".fm-photos [data-photo]").forEach((b) => b.addEventListener("click", () => {
    affiche(Number(b.dataset.photo));
    visionneuse.showModal();
  }));
  visionneuse.querySelector(".fm-g").addEventListener("click", () => affiche(n - 1));
  visionneuse.querySelector(".fm-d").addEventListener("click", () => affiche(n + 1));
  visionneuse.querySelector(".fm-fermer").addEventListener("click", () => visionneuse.close());
  visionneuse.addEventListener("keydown", (e) => {
    if (e.key === "ArrowLeft") affiche(n - 1);
    if (e.key === "ArrowRight") affiche(n + 1);
  });
  let depart = null;
  visionneuse.addEventListener("touchstart", (e) => { depart = e.touches[0].clientX; }, { passive: true });
  visionneuse.addEventListener("touchend", (e) => {
    if (depart === null) return;
    const ecart = e.changedTouches[0].clientX - depart;
    if (Math.abs(ecart) > 40) affiche(ecart < 0 ? n + 1 : n - 1);
    depart = null;
  });
})();
