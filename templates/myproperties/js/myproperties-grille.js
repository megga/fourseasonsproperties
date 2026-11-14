// Four Seasons Properties : le tri de la grille des biens (Julien, 13.11.2026)
// et la fourchette de prix (Greg, 14.11.2026).
//
// Les cartes portent leurs chiffres (scripts/myproperties_tri.py) : data-prix,
// data-surface, data-chambres et data-ordre, l'ordre d'origine. Un bien sans
// prix de vente comparable (sur demande, en location, confidentiel) passe après
// les autres, et sort de la grille dès qu'un prix minimum ou maximum est saisi.
// Le choix reste le temps de la visite. Sans ce script, le menu reste caché et
// la grille garde son ordre.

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

  // La fourchette de prix : deux champs, chiffres seuls, groupés par milliers pendant la frappe.
  const CLE_PRIX = "fsp-prix";
  const champs = { min: barre.querySelector("#mb-prix-min"), max: barre.querySelector("#mb-prix-max") };
  const vide = document.createElement("p");
  vide.className = "mb-vide";
  vide.hidden = true;
  vide.textContent = barre.dataset.vide || "";
  grille.after(vide);
  const montant = (champ) => {
    const chiffres = (champ?.value || "").replace(/\D/g, "");
    return chiffres ? Number(chiffres) : null;
  };
  const groupe = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u2019");
  function filtrer() {
    const min = montant(champs.min), max = montant(champs.max);
    let visibles = 0;
    cartes.forEach((c) => {
      const prix = nombre(c, "prix");
      const garde = (min === null && max === null)
        || (prix !== null && (min === null || prix >= min) && (max === null || prix <= max));
      c.hidden = !garde;
      if (garde) visibles += 1;
    });
    vide.hidden = visibles > 0;
  }
  Object.values(champs).forEach((champ) => {
    if (!champ) return;
    champ.addEventListener("input", () => {
      const n = montant(champ);
      champ.value = n === null ? "" : groupe(n);
      filtrer();
      try { sessionStorage.setItem(CLE_PRIX, JSON.stringify({ min: montant(champs.min), max: montant(champs.max) })); } catch (e) { /* stockage indisponible */ }
    });
  });

  choix.addEventListener("change", () => {
    trier(choix.value);
    try { sessionStorage.setItem(CLE, choix.value); } catch (e) { /* stockage indisponible : le choix ne reste pas */ }
  });

  // Le menu dessiné : un bouton, puis une liste alignée à droite, au clavier comme au doigt.
  // Le <select> reste la source du choix ; la liste du navigateur ne s'ouvre plus.
  const enveloppe = document.createElement("div");
  enveloppe.className = "mb-tri-choix";
  const bouton = document.createElement("button");
  bouton.type = "button";
  bouton.className = "mb-tri-bouton";
  bouton.id = "mb-tri-bouton";
  bouton.setAttribute("aria-haspopup", "listbox");
  bouton.setAttribute("aria-expanded", "false");
  const etiquette = barre.querySelector("label");
  if (etiquette) {
    etiquette.removeAttribute("for");
    etiquette.id = "mb-tri-etiquette";
    bouton.setAttribute("aria-labelledby", "mb-tri-etiquette mb-tri-bouton");
  }
  const texte = document.createElement("span");
  bouton.append(texte);
  bouton.insertAdjacentHTML("beforeend", '<svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>');
  const liste = document.createElement("ul");
  liste.className = "mb-tri-liste";
  liste.setAttribute("role", "listbox");
  liste.tabIndex = -1;
  const lignes = [...choix.options].map((o, i) => {
    const li = document.createElement("li");
    li.setAttribute("role", "option");
    li.id = `mb-tri-${o.value}`;
    li.dataset.valeur = o.value;
    li.textContent = o.text;
    li.addEventListener("click", () => { choisir(i); fermer(true); });
    li.addEventListener("mousemove", () => activer(i));
    liste.append(li);
    return li;
  });
  enveloppe.append(bouton, liste);
  choix.after(enveloppe);

  let actif = 0;
  function montrer() {
    texte.textContent = choix.options[choix.selectedIndex].text;
    lignes.forEach((li, i) => li.setAttribute("aria-selected", String(i === choix.selectedIndex)));
  }
  function activer(i) {
    actif = (i + lignes.length) % lignes.length;
    lignes.forEach((li, k) => li.classList.toggle("actif", k === actif));
    liste.setAttribute("aria-activedescendant", lignes[actif].id);
  }
  function ouvrir() {
    liste.classList.add("ouverte");
    bouton.setAttribute("aria-expanded", "true");
    activer(choix.selectedIndex);
    liste.focus();
  }
  function fermer(rendreLaMain) {
    liste.classList.remove("ouverte");
    bouton.setAttribute("aria-expanded", "false");
    lignes.forEach((li) => li.classList.remove("actif"));
    if (rendreLaMain) bouton.focus();
  }
  function choisir(i) {
    if (choix.selectedIndex !== i) {
      choix.selectedIndex = i;
      choix.dispatchEvent(new Event("change"));
    }
    montrer();
  }
  bouton.addEventListener("click", () => (liste.classList.contains("ouverte") ? fermer(false) : ouvrir()));
  bouton.addEventListener("keydown", (e) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(e.key)) { e.preventDefault(); ouvrir(); }
  });
  liste.addEventListener("keydown", (e) => {
    if (e.key === "ArrowDown") { e.preventDefault(); activer(actif + 1); }
    else if (e.key === "ArrowUp") { e.preventDefault(); activer(actif - 1); }
    else if (e.key === "Home") { e.preventDefault(); activer(0); }
    else if (e.key === "End") { e.preventDefault(); activer(lignes.length - 1); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choisir(actif); fermer(true); }
    else if (e.key === "Escape") { e.preventDefault(); fermer(true); }
    else if (e.key === "Tab") fermer(false);
  });
  document.addEventListener("click", (e) => { if (!enveloppe.contains(e.target)) fermer(false); });

  let garde = null;
  try { garde = sessionStorage.getItem(CLE); } catch (e) { garde = null; }
  if (garde && TRIS[garde] && garde !== "ordre") {
    choix.value = garde;
    trier(garde);
  }
  try {
    const prix = JSON.parse(sessionStorage.getItem(CLE_PRIX) || "null");
    if (prix) {
      if (champs.min && prix.min) champs.min.value = groupe(prix.min);
      if (champs.max && prix.max) champs.max.value = groupe(prix.max);
      filtrer();
    }
  } catch (e) { /* stockage indisponible : la fourchette ne reste pas */ }
  montrer();
  barre.hidden = false;
})();
