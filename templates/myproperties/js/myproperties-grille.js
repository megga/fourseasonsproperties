// Four Seasons Properties : le tri de la grille des biens (Julien, 13.11.2026).
//
// Les cartes portent leurs chiffres (scripts/myproperties_tri.py) : data-prix,
// data-surface, data-chambres et data-ordre, l'ordre d'origine. Un bien sans
// prix de vente comparable (sur demande, en location, confidentiel) passe après
// les autres. Le choix reste le temps de la visite. Sans ce script, le menu
// reste caché et la grille garde son ordre.

(function () {
  "use strict";

  const barre = document.querySelector(".mb-tri");
  const choix = barre?.querySelector("select");
  const grille = document.querySelector(".mb-grille");
  if (!barre || !choix || !grille) return;
  const cartes = [...grille.querySelectorAll(".mb-carte")];
  const CLE = "fsp-tri";

  const nombre = (carte, champ) => {
    const v = carte.dataset[champ];
    return v === undefined || v === "" ? null : Number(v);
  };
  // Les biens sans la valeur cherchée passent après, dans leur ordre d'origine.
  const par = (champ, sens) => (a, b) => {
    const x = nombre(a, champ), y = nombre(b, champ);
    if (x === null && y === null) return nombre(a, "ordre") - nombre(b, "ordre");
    if (x === null) return 1;
    if (y === null) return -1;
    return sens * (x - y) || nombre(a, "ordre") - nombre(b, "ordre");
  };
  const TRIS = {
    ordre: par("ordre", 1),
    "prix-desc": par("prix", -1),
    "prix-asc": par("prix", 1),
    surface: par("surface", -1),
    chambres: par("chambres", -1),
  };

  function trier(valeur) {
    const f = TRIS[valeur] || TRIS.ordre;
    const fragment = document.createDocumentFragment();
    cartes.slice().sort(f).forEach((c) => fragment.appendChild(c));
    grille.appendChild(fragment);
    // Un fondu sur place, sans mouvement (Motion, s'il est là, et sans « réduire les animations »).
    const calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (window.Motion && !calme) window.Motion.animate(cartes, { opacity: [0, 1] }, { duration: 0.4 });
  }

  choix.addEventListener("change", () => {
    trier(choix.value);
    try { sessionStorage.setItem(CLE, choix.value); } catch (e) { /* stockage indisponible : le choix ne reste pas */ }
  });

  let garde = null;
  try { garde = sessionStorage.getItem(CLE); } catch (e) { garde = null; }
  if (garde && TRIS[garde] && garde !== "ordre") {
    choix.value = garde;
    trier(garde);
  }
  barre.hidden = false;
})();
