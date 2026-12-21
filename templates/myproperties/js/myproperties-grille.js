// Four Seasons Properties : le tri de la grille des biens (Julien, 13.11.2026)
// et la fourchette de prix (Greg, 14.11.2026 ; sur le modèle de RealAdvisor le 15.11.2026).
// La recherche par nom ou titre (Greg, 22.11.2026) : chaque mot tapé doit se trouver dans le
// data-cherche de la carte (titres et lieu, sans accents ; scripts/myproperties_tri.py).
// Tout, À vendre, À louer (Greg, 26.11.2026) : le data-transaction de la carte. Sous « À louer »,
// le bouton « Prix » s'efface et sa fourchette ne compte pas : un loyer ne se compare pas à un prix de vente.
// Les locations se trient alors par leur loyer ramené au mois (data-loyer), et Type ne propose que les
// familles qui ont au moins un bien dans le choix en cours (relecture du 27.11.2026).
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
  const choix = barre?.querySelector("#mb-tri");
  const grille = document.querySelector(".mb-grille");
  if (!barre || !choix || !grille) return;
  let cartes = [...grille.querySelectorAll(".mb-carte")];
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
    // Les plus récents (Greg, 14.12.2026) : le rang d'ajout, posé par scripts/myproperties-site-marbella.py.
    recent: par("recent", -1),
    "prix-desc": par("prix", -1),
    "prix-asc": par("prix", 1),
    surface: par("surface", -1),
    chambres: par("chambres", -1),
  };
  // Sous « À louer », les tris par prix lisent le loyer ramené au mois : les locations n'ont pas de data-prix.
  const LOYERS = { "prix-desc": par("loyer", -1), "prix-asc": par("loyer", 1) };

  function trier(valeur, fondu = true) {
    const f = (etat.transaction === "location" && LOYERS[valeur]) || TRIS[valeur] || TRIS.ordre;
    const fragment = document.createDocumentFragment();
    cartes.slice().sort(f).forEach((c) => fragment.appendChild(c));
    grille.appendChild(fragment);
    // Un fondu sur place, sans mouvement (Motion, s'il est là, et sans « réduire les animations ») : seulement quand
    // le visiteur change le tri. Au chargement, la grille arrive déjà dans l'ordre (par_prix) : rejouer le fondu sur
    // toutes les cartes écrasait leur arrivée, et celles plus bas clignotaient en entrant à l'écran (Julien, 15.12.2026).
    const calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (fondu && window.Motion && !calme) window.Motion.animate(cartes, { opacity: [0, 1] }, { duration: 0.4 });
  }

  // La fourchette de prix, sur le modèle de RealAdvisor (Greg, 15.11.2026) : un bouton
  // « Prix » ouvre Min et Max ; chaque champ propose sa liste de montants, ou se tape
  // (« 1250000 », « 1.25m », « 1.25 ») ; « Effacer » vide les deux, « Appliquer » filtre.
  const CLE_PRIX = "fsp-prix";
  const d = barre.dataset;
  const filtre = barre.querySelector(".mb-filtre-prix");
  const boutonPrix = barre.querySelector(".mb-prix-bouton");
  const panneau = barre.querySelector(".mb-prix-panneau");
  const champs = { min: barre.querySelector("#mb-prix-min"), max: barre.querySelector("#mb-prix-max") };
  const listes = { min: barre.querySelector("#mb-prix-liste-min"), max: barre.querySelector("#mb-prix-liste-max") };
  const vide = document.createElement("p");
  vide.className = "mb-vide";
  vide.hidden = true;
  vide.textContent = d.vide || "";
  grille.after(vide);

  // L'échelle : 50'000 à 1.0m par 50'000, 1.1m à 2.5m par 100'000, 2.75m à 5.0m par
  // 250'000, 5.5m à 10m par 500'000, puis quelques paliers jusqu'à 100m (les biens
  // vont de 1.3m à 75m au .ch ; 0.9m à 18.7m à Marbella ; 1.4m à 6.7m AED à Dubaï).
  const ECHELLE = [];
  for (let n = 50000; n <= 1000000; n += 50000) ECHELLE.push(n);
  for (let n = 1100000; n <= 2500000; n += 100000) ECHELLE.push(n);
  for (let n = 2750000; n <= 5000000; n += 250000) ECHELLE.push(n);
  for (let n = 5500000; n <= 10000000; n += 500000) ECHELLE.push(n);
  ECHELLE.push(12500000, 15000000, 17500000, 20000000, 25000000, 30000000, 40000000, 50000000, 75000000, 100000000);

  const groupe = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "\u2019");
  // « 1.0m », « 2.75m », « 10m » ; un montant tapé hors des paliers garde tous ses chiffres.
  const court = (n) => {
    if (n < 1000000 || n % 10000) return groupe(n);
    if (n >= 10000000 && n % 1000000 === 0) return `${n / 1000000}m`;
    return `${(n / 1000000).toFixed(n % 100000 ? 2 : 1)}m`;
  };
  const lu = (champ) => {
    const t = (champ?.value || "").trim().toLowerCase().replace(/\s/g, "");
    // « 1.5m », ou « 1.5 » seul (une ou deux décimales : des millions ; « 1.500 » reste mille cinq cents).
    const millions = /^(\d+(?:[.,]\d+)?)m$/.exec(t) || /^(\d+[.,]\d{1,2})$/.exec(t);
    if (millions) return Math.round(Number(millions[1].replace(",", ".")) * 1000000) || null;
    const chiffres = t.replace(/\D/g, "");
    return chiffres ? Number(chiffres) : null;
  };
  const etat = { min: null, max: null, type: "", mots: [], transaction: "" };

  // La même forme que sans_accents() de scripts/myproperties_tri.py.
  const sansAccents = (t) => String(t || "").toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/ß/g, "ss")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

  function filtrer() {
    const { min, max, type, mots, transaction } = etat;
    const loyers = transaction === "location";
    let visibles = 0;
    cartes.forEach((c) => {
      const prix = nombre(c, "prix");
      const texte = c.dataset.cherche || "";
      const garde = (loyers || (min === null && max === null)
        || (prix !== null && (min === null || prix >= min) && (max === null || prix <= max)))
        && (!transaction || c.dataset.transaction === transaction)
        && (!type || c.dataset.type === type)
        && mots.every((m) => texte.includes(m));
      c.hidden = !garde;
      if (garde) visibles += 1;
    });
    vide.hidden = visibles > 0;
    if (loyers && !panneau.hidden) fermerPanneau(false);
    filtre.hidden = loyers;
    const dv = d.devise ? `${d.devise} ` : "";
    boutonPrix.firstElementChild.textContent = min !== null && max !== null ? `${dv}${court(min)} - ${court(max)}`
      : min !== null ? `${d.des} ${dv}${court(min)}` : max !== null ? `${d.jusqua} ${dv}${court(max)}` : d.prix;
    boutonPrix.classList.toggle("actif", min !== null || max !== null);
  }
  function remplir() {
    champs.min.value = etat.min === null ? "" : court(etat.min);
    champs.max.value = etat.max === null ? "" : court(etat.max);
  }
  function appliquer(min, max) {
    if (min !== null && max !== null && min > max) [min, max] = [max, min];
    etat.min = min;
    etat.max = max;
    filtrer();
    // La grille repart de son début si on l'avait fait défiler.
    if (grille.getBoundingClientRect().top < 0) window.scrollTo({ top: 0 });
    try { sessionStorage.setItem(CLE_PRIX, JSON.stringify({ min: etat.min, max: etat.max })); } catch (e) { /* stockage indisponible */ }
  }

  // La liste d'un champ : « Pas de min », puis les paliers (ceux de Min sous le Max saisi, et l'inverse).
  let ouverte = null, actifPrix = -1;
  function lignesDe(cle) { return [...listes[cle].children]; }
  function marquer(cle, i) {
    const lignes = lignesDe(cle);
    actifPrix = Math.max(0, Math.min(i, lignes.length - 1));
    lignes.forEach((li, k) => li.classList.toggle("actif", k === actifPrix));
    const li = lignes[actifPrix];
    if (li) { champs[cle].setAttribute("aria-activedescendant", li.id); li.scrollIntoView({ block: "nearest" }); }
  }
  function ouvrirListe(cle) {
    fermerListe();
    const autre = lu(champs[cle === "min" ? "max" : "min"]);
    const paliers = ECHELLE.filter((n) => autre === null || (cle === "min" ? n < autre : n > autre));
    const liste = listes[cle];
    liste.textContent = "";
    [null, ...paliers].forEach((n, i) => {
      const li = document.createElement("li");
      li.setAttribute("role", "option");
      li.id = `mb-prix-${cle}-${i}`;
      li.textContent = n === null ? d[cle === "min" ? "sansMin" : "sansMax"] : court(n);
      li.setAttribute("aria-selected", String(n === lu(champs[cle])));
      li.addEventListener("mousedown", (e) => e.preventDefault());
      li.addEventListener("click", () => choisirMontant(cle, n));
      liste.append(li);
    });
    liste.hidden = false;
    champs[cle].setAttribute("aria-expanded", "true");
    ouverte = cle;
    const choisi = lignesDe(cle).findIndex((li) => li.getAttribute("aria-selected") === "true");
    actifPrix = -1;
    if (choisi > 0) marquer(cle, choisi);
  }
  function fermerListe() {
    if (!ouverte) return;
    listes[ouverte].hidden = true;
    champs[ouverte].setAttribute("aria-expanded", "false");
    champs[ouverte].removeAttribute("aria-activedescendant");
    ouverte = null;
  }
  function choisirMontant(cle, n) {
    champs[cle].value = n === null ? "" : court(n);
    fermerListe();
    if (cle === "min") champs.max.focus();
  }
  function ouvrirPanneau() {
    remplir();
    panneau.hidden = false;
    boutonPrix.setAttribute("aria-expanded", "true");
  }
  function fermerPanneau(rendreLaMain) {
    fermerListe();
    panneau.hidden = true;
    boutonPrix.setAttribute("aria-expanded", "false");
    if (rendreLaMain) boutonPrix.focus();
  }
  boutonPrix.addEventListener("click", () => (panneau.hidden ? ouvrirPanneau() : fermerPanneau(false)));
  Object.entries(champs).forEach(([cle, champ]) => {
    champ.addEventListener("focus", () => ouvrirListe(cle));
    champ.addEventListener("click", () => { if (ouverte !== cle) ouvrirListe(cle); });
    champ.addEventListener("input", () => {
      // Chiffres groupés par milliers pendant la frappe ; « 1.5m » reste tel quel.
      if (!/m$/i.test(champ.value.trim()) && !/[.,]/.test(champ.value)) {
        const n = lu(champ);
        champ.value = n === null ? "" : groupe(n);
      }
      fermerListe();
    });
    champ.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        if (ouverte !== cle) ouvrirListe(cle);
        marquer(cle, actifPrix + (e.key === "ArrowDown" ? 1 : -1));
      } else if (e.key === "Enter") {
        e.preventDefault();
        const li = ouverte === cle && actifPrix >= 0 ? lignesDe(cle)[actifPrix] : null;
        if (li) li.click();
        else { appliquer(lu(champs.min), lu(champs.max)); fermerPanneau(true); }
      } else if (e.key === "Escape") {
        e.preventDefault();
        if (ouverte) fermerListe(); else fermerPanneau(true);
      }
    });
  });
  barre.querySelector(".mb-prix-appliquer").addEventListener("click", () => {
    appliquer(lu(champs.min), lu(champs.max));
    fermerPanneau(true);
  });
  barre.querySelector(".mb-prix-effacer").addEventListener("click", () => {
    appliquer(null, null);
    remplir();
    fermerPanneau(true);
  });
  panneau.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); fermerPanneau(true); } });
  document.addEventListener("click", (e) => {
    if (!filtre.contains(e.target)) { if (!panneau.hidden) fermerPanneau(false); }
    // Un clic ailleurs dans le panneau ferme la liste ouverte ; pas un choix dans une liste,
    // qui vient peut-être d'ouvrir celle de Max.
    else if (ouverte && !champs[ouverte].parentElement.contains(e.target) && !e.target.closest(".mb-prix-liste")) fermerListe();
  });

  choix.addEventListener("change", () => {
    trier(choix.value);
    try { sessionStorage.setItem(CLE, choix.value); } catch (e) { /* stockage indisponible : le choix ne reste pas */ }
  });

  // Le menu dessiné : un bouton, puis une liste alignée à droite, au clavier comme au doigt.
  // Le <select> reste la source du choix ; la liste du navigateur ne s'ouvre plus. Le même pour « Trier » et « Type ».
  function dessiner(choix, nom) {
    const enveloppe = document.createElement("div");
    enveloppe.className = "mb-tri-choix";
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.className = "mb-tri-bouton";
    bouton.id = `mb-${nom}-bouton`;
    bouton.setAttribute("aria-haspopup", "listbox");
    bouton.setAttribute("aria-expanded", "false");
    const etiquette = choix.parentElement.querySelector("label");
    if (etiquette) {
      etiquette.removeAttribute("for");
      etiquette.id = `mb-${nom}-etiquette`;
      bouton.setAttribute("aria-labelledby", `mb-${nom}-etiquette mb-${nom}-bouton`);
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
      li.id = `mb-${nom}-${o.value || "tous"}`;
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
    // Les flèches passent par-dessus les lignes cachées (une famille sans bien dans le choix en cours).
    const montrees = () => lignes.map((li, k) => (li.hidden ? -1 : k)).filter((k) => k >= 0);
    function pas(sens) {
      const v = montrees();
      activer(v[(v.indexOf(actif) + sens + v.length) % v.length]);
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
      if (e.key === "ArrowDown") { e.preventDefault(); pas(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); pas(-1); }
      else if (e.key === "Home") { e.preventDefault(); activer(montrees()[0]); }
      else if (e.key === "End") { e.preventDefault(); const v = montrees(); activer(v[v.length - 1]); }
      else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); choisir(actif); fermer(true); }
      else if (e.key === "Escape") { e.preventDefault(); fermer(true); }
      else if (e.key === "Tab") fermer(false);
    });
    document.addEventListener("click", (e) => { if (!enveloppe.contains(e.target)) fermer(false); });
    return montrer;
  }
  const montrer = dessiner(choix, "tri");

  // Le type de bien (Greg, 22.11.2026) : Villas, Appartements, Immeubles, Terrains… ceux du site seulement.
  const CLE_TYPE = "fsp-type";
  const choixType = barre.querySelector("#mb-type");
  const montrerType = choixType ? dessiner(choixType, "type") : () => {};
  if (choixType) {
    choixType.addEventListener("change", () => {
      etat.type = choixType.value;
      filtrer();
      if (grille.getBoundingClientRect().top < 0) window.scrollTo({ top: 0 });
      try { sessionStorage.setItem(CLE_TYPE, etat.type); } catch (e) { /* stockage indisponible */ }
    });
    try {
      const t = sessionStorage.getItem(CLE_TYPE);
      if (t && [...choixType.options].some((o) => o.value === t)) { choixType.value = t; etat.type = t; filtrer(); }
    } catch (e) { /* stockage indisponible : le type ne reste pas */ }
    montrerType();
  }

  // Type ne propose que les familles qui ont au moins un bien dans le choix en cours (sous « À louer », à Genève,
  // ni Villas ni Immeubles) ; une famille qui n'y est plus ramène Type à « Tous les types ».
  function famillesDuChoix() {
    if (!choixType) return;
    const presentes = new Set(cartes.filter((c) => !etat.transaction || c.dataset.transaction === etat.transaction).map((c) => c.dataset.type));
    [...choixType.options].forEach((o) => {
      const montree = !o.value || presentes.has(o.value);
      o.hidden = !montree;
      o.disabled = !montree;
      const li = document.getElementById(`mb-type-${o.value || "tous"}`);
      if (li) li.hidden = !montree;
    });
    if (choixType.value && !presentes.has(choixType.value)) {
      choixType.value = "";
      choixType.dispatchEvent(new Event("change"));
      montrerType();
    }
  }

  // Tout, À vendre, À louer (Greg, 26.11.2026) : le choix reste le temps de la visite, comme les autres.
  const CLE_TRANSACTION = "fsp-transaction";
  const onglets = [...barre.querySelectorAll(".mb-transaction button")];
  function choisirTransaction(valeur) {
    const avant = etat.transaction;
    etat.transaction = valeur;
    onglets.forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.transaction === valeur)));
    famillesDuChoix();
    filtrer();
    // Entrer sous « À louer » ou en sortir change ce que lisent les tris par prix (loyer ou prix de vente).
    if ((avant === "location") !== (valeur === "location") && LOYERS[choix.value]) trier(choix.value);
  }
  onglets.forEach((b) => b.addEventListener("click", () => {
    choisirTransaction(b.dataset.transaction);
    if (grille.getBoundingClientRect().top < 0) window.scrollTo({ top: 0 });
    try { sessionStorage.setItem(CLE_TRANSACTION, etat.transaction); } catch (e) { /* stockage indisponible */ }
  }));
  try {
    const t = sessionStorage.getItem(CLE_TRANSACTION);
    if (t && onglets.some((b) => b.dataset.transaction === t)) choisirTransaction(t);
  } catch (e) { /* stockage indisponible : le choix ne reste pas */ }

  // La recherche : la grille se filtre à chaque lettre ; Échap vide le champ.
  const CLE_CHERCHE = "fsp-cherche";
  const champCherche = barre.querySelector("#mb-cherche");
  if (champCherche) {
    const chercher = () => {
      etat.mots = sansAccents(champCherche.value).split(" ").filter(Boolean);
      filtrer();
      try { sessionStorage.setItem(CLE_CHERCHE, champCherche.value); } catch (e) { /* stockage indisponible */ }
    };
    champCherche.addEventListener("input", chercher);
    champCherche.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && champCherche.value) { e.preventDefault(); champCherche.value = ""; chercher(); }
      else if (e.key === "Enter") { e.preventDefault(); champCherche.blur(); }
    });
    try {
      const q = sessionStorage.getItem(CLE_CHERCHE);
      if (q) { champCherche.value = q; etat.mots = sansAccents(q).split(" ").filter(Boolean); filtrer(); }
    } catch (e) { /* stockage indisponible : la recherche ne reste pas */ }
  }

  let garde = null;
  try { garde = sessionStorage.getItem(CLE); } catch (e) { garde = null; }
  // Par défaut, du plus cher au moins cher (Greg, 16.11.2026) ; un tri choisi pendant la visite reste.
  if (!garde || !TRIS[garde]) garde = "prix-desc";
  if (garde !== "ordre") {
    choix.value = garde;
    trier(garde, false);
  }
  try {
    const prix = JSON.parse(sessionStorage.getItem(CLE_PRIX) || "null");
    if (prix) {
      etat.min = Number.isFinite(prix.min) ? prix.min : null;
      etat.max = Number.isFinite(prix.max) ? prix.max : null;
      filtrer();
    }
  } catch (e) { /* stockage indisponible : la fourchette ne reste pas */ }
  montrer();
  barre.hidden = false;

  // Les cartes des biens cachés, ajoutées pour Greg par le cadenas (js/myproperties-cadenas.js) :
  // elles suivent le tri et la fourchette comme les autres.
  document.addEventListener("fsp-cartes", () => {
    cartes = [...grille.querySelectorAll(".mb-carte")];
    if (choix.value !== "ordre") trier(choix.value, false);
    famillesDuChoix();
    filtrer();
  });
  // Une carte retirée par le cadenas : l'ordre ne change pas, rien ne se rejoue (relecture du 16.11.2026).
  document.addEventListener("fsp-carte-retiree", () => {
    cartes = [...grille.querySelectorAll(".mb-carte")];
    filtrer();
  });

  // Le retour sur le bien vu (Greg, 21.12.2026, sur iPad) : la carte touchée est retenue le temps de la visite ; revenu
  // sur cette grille par le logo ou par le retour du navigateur, la page s'ouvre sur elle, sans défilement animé. Une
  // grille ouverte autrement (nouvel onglet, plus d'une heure après) reste en haut.
  const CLE_CARTE = "fsp-carte";
  // Sur le document, après le cadenas : un clic qu'il garde pour lui (cadenas, mot de passe, bien verrouillé) n'ouvre
  // pas la fiche, la carte n'est pas retenue.
  document.addEventListener("click", (e) => {
    const carte = e.defaultPrevented ? null : e.target.closest(".mb-grille .mb-carte");
    if (!carte || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    try { sessionStorage.setItem(CLE_CARTE, JSON.stringify({ page: location.pathname, href: carte.getAttribute("href"), t: Date.now() })); } catch (err) { /* stockage indisponible */ }
  });
  let ramenee = null, bouge = false;
  ["wheel", "touchmove", "keydown"].forEach((t) => addEventListener(t, () => { bouge = true; }, { passive: true, once: true }));
  function ramener() {
    let v = null;
    try { v = JSON.parse(sessionStorage.getItem(CLE_CARTE) || "null"); } catch (e) { v = null; }
    if (!v || v.page !== location.pathname || !(Date.now() - v.t < 36e5)) return;
    const carte = cartes.find((c) => c.getAttribute("href") === v.href && !c.hidden);
    if (!carte) return;
    try { sessionStorage.removeItem(CLE_CARTE); } catch (e) { /* stockage indisponible */ }
    ramenee = carte;
    carte.scrollIntoView({ block: "center", behavior: "instant" });
  }
  ramener();
  // Les cartes du cadenas arrivent après : la carte vue peut en être, ou glisser quand elles se rangent.
  document.addEventListener("fsp-cartes", () => {
    if (!ramenee) return ramener();
    if (!bouge && ramenee.isConnected) ramenee.scrollIntoView({ block: "center", behavior: "instant" });
  });
  // Revenue du cache du navigateur, la page est déjà à sa place : la carte retenue ne sert plus.
  addEventListener("pageshow", (e) => { if (e.persisted) try { sessionStorage.removeItem(CLE_CARTE); } catch (err) { /* stockage indisponible */ } });
})();
