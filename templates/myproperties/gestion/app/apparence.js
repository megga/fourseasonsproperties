// L'Apparence (module apparence, maquette du 18.12.2026). app/apparence-tete.js a déjà posé le choix et Apparence.appliquer.
// Ce fichier n'est servi qu'avec le module : coupé, la fenêtre Réglages et ses accès restent ceux de fenetres.js et actions.js.
window.Apparence = window.Apparence || {};

/* ─── La fenêtre Réglages, refaite (planches 1, 2, 3 et 8) : une colonne ; l'Apparence toujours ouverte, pour tous les
   comptes ; pour l'admin, les trois sites et le cadenas en accordéons repliés. Les gestes des sites gardent leurs data-a
   (porte, verrou, generer, copier-mdp, mdp.*) : actions.js les fait comme avant, puis rappelle fenetreReglages(). ─── */
const AP_MODES = [["clair", "Clair"], ["sombre", "Sombre"], ["appareil", "Appareil"]];
const AP_TEINTES = [["bleu", "Bleu"], ["bordeaux", "Bordeaux"], ["sapin", "Sapin"], ["bronze", "Bronze"], ["prune", "Prune"]];
const AP_COPIER = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round" aria-hidden="true"><rect x="6.2" y="6.2" width="8.6" height="8.6" rx="2"/><path d="M11.8 6.2V5a1.8 1.8 0 0 0-1.8-1.8H5A1.8 1.8 0 0 0 3.2 5v5A1.8 1.8 0 0 0 5 11.8h1.2"/></svg>';
const AP_COCHE = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9.4l3.2 3.2L14 5.6"/></svg>';
const AP_FLECHE = '<svg class="r-fleche" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5l5.5 5.5-5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
// Les accordéons ouverts restent ouverts quand un geste redessine la fenêtre ; tout se replie à la fermeture.
const AP_PLIS = new Set();
const apChoix = () => Apparence.lire?.() || { mode: "clair", teinte: "bleu" };
// Le vrai domaine de chaque site (fspgeneva.com), et non celui que montrent les pages : lu dans LIEN_SITE (socle.js).
const apDomaine = (s) => String(LIEN_SITE[s] || "").replace(/^https?:\/\//, "").replace(/\/property\/$/, "") || DOMAINES[s] || "";

fenetreReglages = function () {
  const c = apChoix(), ouverte = !$("#voile").hidden && $("#voile .r-fen");
  // Le geste qui redessine (porte, verrou, générer) garde le focus sur son bouton.
  const a = document.activeElement, garde = ouverte && a && a.closest?.("#voile") && a.dataset?.a ? `[data-a="${a.dataset.a}"]${a.dataset.k ? `[data-k="${a.dataset.k}"]` : ""}${a.dataset.v ? `[data-v="${a.dataset.v}"]` : ""}` : "";
  if (!ouverte) AP_PLIS.clear();
  const choix = (nom, liste, actif, act, k, pastille) => `<div class="choix-groupe" role="group" aria-label="${nom}">${liste.map(([v, l]) => `<button type="button" data-a="${act}"${k ? ` data-k="${k}"` : ""} data-v="${v}" aria-pressed="${actif === v}">${pastille ? `<span class="pastille pastille-${v}" aria-hidden="true"></span>` : ""}${l}</button>`).join("")}</div>`;
  const ligne = (lab, cmd) => `<div class="r-ligne"><span class="r-lab">${lab}</span><div class="r-cmd">${cmd}</div></div>`;
  const code = (id, valeur, quoi, v) => `<span class="r-champ"><input class="saisie" id="${id}" data-c="mdp.${v}" value="${esc(valeur)}" aria-label="${quoi}" spellcheck="false" autocomplete="off"><button type="button" class="r-copier" data-a="copier-mdp" data-v="${v}" aria-label="Copier">${AP_COPIER}</button></span><button type="button" class="btn btn-blanc" data-a="generer" data-v="${v}">Générer</button>`;
  const pli = (cle, nom, dom, lignes) => { const o = AP_PLIS.has(cle); return `<div class="r-pli${o ? " ouvert" : ""}" data-pli="${cle}">
      <button type="button" class="r-titre" data-a="r-pli" data-v="${cle}" aria-expanded="${o}" aria-controls="r-pli-${cle}"><span class="r-nom">${nom}</span>${dom ? `<span class="r-dom">${esc(dom)}</span>` : ""}${AP_FLECHE}</button>
      <div class="r-corps-pli" id="r-pli-${cle}"><div class="r-int"${o ? "" : " inert"}><div class="r-lignes">${lignes}</div></div></div></div>`; };
  const site = ([s, nom]) => { const r = REGLAGES.sites[s]; return pli(s, nom, apDomaine(s),
    ligne("Accès", choix("Qui peut voir le site de " + nom, [["ouvert", "Tout le monde"], ["ferme", "Avec mot de passe"]], r.ouvert ? "ouvert" : "ferme", "porte", s))
    + ligne("Fiches", choix("Les fiches des biens de " + nom, [["libres", "Fiches libres"], ["verrouillees", "Fiches verrouillées"]], REGLAGES.verrous[s] ? "verrouillees" : "libres", "verrou", s))
    + (r.ouvert ? "" : ligne("Mot de passe", r.commun === false ? `<span class="r-coupe">Coupé</span><button type="button" class="btn btn-blanc" data-a="generer" data-v="${s}">Générer</button>`
      : code("mdp-" + s, r.mdp, "Mot de passe du site " + nom, s)))); };
  const apparence = `<div class="r-bloc"><h3 class="r-titre"><span class="r-nom">Apparence</span></h3><div class="r-lignes">
      ${ligne("Mode", choix("Mode", AP_MODES, c.mode, "r-mode"))}${ligne("Couleur", choix("Couleur", AP_TEINTES, c.teinte, "r-teinte", "", true))}</div></div>`;
  // Les sites et le cadenas : pour l'admin, et seulement chez un client qui a le module sites (leurs routes en dépendent).
  const avecSites = REGLAGES.admin && allume("sites");
  const reste = avecSites ? `<div class="r-espace"></div>${SITES.map(site).join("")}${pli("cadenas", "Cadenas des annonces", "", ligne("Mot de passe", code("mdp-cadenas", REGLAGES.cadenas, "Mot de passe du cadenas", "cadenas")))}` : "";
  fenetre({ titre: "Réglages", large: true, cls: "r-fen" + (avecSites ? "" : " seule"), corps: `<div class="r-corps">${apparence}${reste}</div>`,
    pied: `<button type="button" class="btn" data-a="fermer">Fermer</button>` });
  if (garde) $("#voile " + garde)?.focus({ preventScroll: true });
  // Ouvert avant la fin du chargement, le rôle n'est pas encore connu : la fenêtre se refait une fois prête, si elle
  // est toujours ouverte, pour que l'admin y trouve les sites et le cadenas.
  if (typeof S !== "undefined" && !S.pret) apAttendrePret();
};
let apAttente = null;
function apAttendrePret() {
  if (apAttente) return;
  apAttente = setInterval(() => {
    if (!S.pret) return;
    clearInterval(apAttente); apAttente = null;
    if ($("#voile .r-fen") && !$("#voile").hidden) fenetreReglages();
  }, 50);
}

const apCopierAvant = A["copier-mdp"];
Object.assign(A, {
  // Réglages s'ouvre pour tous les comptes ; un compte non admin n'y voit que l'Apparence (planche 3).
  reglages: () => fenetreReglages(),
  // Sur téléphone, l'entrée « Réglages » du menu Plus (mobile.js).
  "plus-reglages": () => { fermer(); fenetreReglages(); },
  "r-pli": (v, el) => {
    const b = el.closest(".r-pli"), o = !b.classList.contains("ouvert");
    if (o) AP_PLIS.add(v); else AP_PLIS.delete(v);
    b.classList.toggle("ouvert", o);
    el.setAttribute("aria-expanded", o);
    b.querySelector(".r-int").inert = !o;
  },
  "r-mode": (v, el) => apMode(v, el),
  "r-teinte": (v) => apTeinte(v),
  // Copier, dans Réglages : la coche remplace l'icône 1,5 s ; un refus garde son toast (fenetres.js, copier).
  "copier-mdp": (v, el, e) => {
    if (!el?.classList.contains("r-copier")) return apCopierAvant(v, el, e);
    const texte = v === "cadenas" ? REGLAGES.cadenas : REGLAGES.sites[v].mdp;
    const refus = () => toast("Copie refusée ici : " + texte);
    try { navigator.clipboard.writeText(texte).then(() => apCoche(el), refus); } catch (x) { refus(); }
  },
});
function apCoche(el) {
  clearTimeout(el._coche);
  el.dataset.coche = "1"; el.innerHTML = AP_COCHE; el.setAttribute("aria-label", "Copié");
  el._coche = setTimeout(() => { if (!el.isConnected) return; el.innerHTML = AP_COPIER; delete el.dataset.coche; el.setAttribute("aria-label", "Copier"); }, 1500);
}
// Les boutons pressés suivent le choix, sans redessiner la fenêtre.
function apMarquer(c) {
  document.querySelectorAll('#voile [data-a="r-mode"]').forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === c.mode));
  document.querySelectorAll('#voile [data-a="r-teinte"]').forEach((b) => b.setAttribute("aria-pressed", b.dataset.v === c.teinte));
}

/* ─── La couleur seule : pas de vague, un fondu doux des couleurs (300 ms, ease), coupé par les mouvements réduits (app.css). ─── */
let apFondu = null;
function apTeinte(t) {
  const r = document.documentElement, c = { ...apChoix(), teinte: t };
  clearTimeout(apFondu);
  if (apJeu) {
    // Pendant la vague, la page vivante garde le mode visé (sinon elle sauterait) ; les boutons montrent le choix.
    apJeu.teinte = t; c.mode = apJeu.vers; Apparence.appliquer(c);
    apMarquer({ ...c, mode: apJeu.cible ? apJeu.vers : apJeu.avant });
    return;
  }
  r.classList.add("a-teinte"); apFondu = setTimeout(() => r.classList.remove("a-teinte"), 340);
  Apparence.appliquer(c);
  apMarquer(c);
}

/* ─── Le mode : la vague (console MEGGA, components/admin/vague-theme.ts). Le nouveau mode s'ouvre en cercle (clip-path) depuis
   le bouton cliqué, par une transition de vue que mène un ressort (raideur 14, amortissement 7,5, masse 1). Un clic sur un
   bouton du mode pendant la vague la renvoie depuis où elle en est, avec sa vitesse ; un clic ailleurs la mène à son terme
   tout de suite, puis passe au bouton visé. Mouvements réduits : un simple fondu. Sans transitions de vue : d'un coup. ─── */
let apJeu = null;
const apReduit = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
const apSombreDe = (m) => m === "sombre" || (m === "appareil" && matchMedia("(prefers-color-scheme: dark)").matches);
function apPoser(mode) { const c = { ...apChoix(), mode }; if (apJeu?.teinte) c.teinte = apJeu.teinte; Apparence.appliquer(c); apMarquer(c); }
function apMode(mode, el) {
  const r = document.documentElement;
  if (apJeu) return apRetourner(mode);
  const avant = apChoix().mode;
  if (apSombreDe(avant) === apSombreDe(mode) || !document.startViewTransition) { apPoser(mode); return; }
  if (apReduit()) {
    // Le fondu ne retient aucun clic : un clic pendant le fondu le finit, puis passe au bouton visé.
    const vt = document.startViewTransition(() => apPoser(mode));
    let point = null;
    const clic = (e) => { e.preventDefault(); e.stopPropagation(); point = { x: e.clientX, y: e.clientY }; vt.skipTransition(); };
    const avale = (e) => { e.preventDefault(); e.stopPropagation(); };
    vt.ready.then(() => { document.addEventListener("pointerdown", clic, true); document.addEventListener("click", avale, true); }, () => {});
    const fin = () => { document.removeEventListener("pointerdown", clic, true); document.removeEventListener("click", avale, true); if (point) requestAnimationFrame(() => apCliquer(point)); };
    vt.finished.then(fin, fin);
    return;
  }
  const b = el.getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
  const R = Math.hypot(Math.max(x, innerWidth - x), Math.max(y, innerHeight - y)) + 2;
  r.style.setProperty("--k-vx", x + "px"); r.style.setProperty("--k-vy", y + "px"); r.style.setProperty("--k-vr", "0px");
  r.classList.add("k-bascule");
  const j = (apJeu = { cible: 1, p: 0, vit: 0, pret: false, garde: null, vers: mode, avant, teinte: null, apres: null });
  // Pendant la vague, la page est une image : les clics arrivent sur <html>. On les rend au bon bouton d'après sa place.
  const clic = (e) => {
    if (!j.pret) return;
    e.preventDefault(); e.stopPropagation();
    const vise = [...document.querySelectorAll('#voile [data-a="r-mode"], #voile [data-a="r-teinte"]')].find((x) => { const q = x.getBoundingClientRect(); return e.clientX >= q.left - 4 && e.clientX <= q.right + 4 && e.clientY >= q.top - 4 && e.clientY <= q.bottom + 4; });
    if (vise?.dataset.a === "r-mode") return apRetourner(vise.dataset.v);
    if (vise) return apTeinte(vise.dataset.v);
    // Ailleurs : la vague va droit où elle allait, puis le clic passe.
    j.apres = { x: e.clientX, y: e.clientY };
    j.p = j.cible; j.vit = 0;
  };
  const avale = (e) => { if (j.pret) { e.preventDefault(); e.stopPropagation(); } };
  const vt = document.startViewTransition(() => apPoser(mode));
  const fin = () => {
    document.removeEventListener("pointerdown", clic, true);
    document.removeEventListener("click", avale, true);
    if (apJeu === j) apJeu = null;
    requestAnimationFrame(() => {
      r.classList.remove("k-bascule"); r.style.removeProperty("--k-vr");
      // Le clic donné ailleurs pendant la vague passe au bouton qu'il visait, maintenant que la page répond.
      if (j.apres) apCliquer(j.apres);
    });
  };
  vt.finished.then(fin, fin);
  vt.ready.then(() => {
    // La transition reste ouverte tant que le ressort n'a pas fini (une animation qui tient la nouvelle vue).
    j.garde = r.animate({ opacity: [1, 1] }, { duration: 60000, pseudoElement: "::view-transition-new(root)" });
    j.pret = true;
    document.addEventListener("pointerdown", clic, true);
    document.addEventListener("click", avale, true);
    let t0 = performance.now();
    const pas = (t) => {
      const dt = Math.min(1 / 30, (t - t0) / 1000); t0 = t;
      for (let k = 0; k < 4; k++) { const h = dt / 4, acc = -14 * (j.p - j.cible) - 7.5 * j.vit; j.vit += acc * h; j.p += j.vit * h; }
      r.style.setProperty("--k-vr", Math.max(0, j.p * R).toFixed(1) + "px");
      if (Math.abs(j.p - j.cible) < 0.003 && Math.abs(j.vit) < 0.02) { if (j.cible === 0) apPoser(j.avant); j.garde.finish(); return; }
      requestAnimationFrame(pas);
    };
    requestAnimationFrame(pas);
  }).catch(fin);
}
// Le clic retenu pendant une transition passe, une fois la page rendue, à ce qu'il visait.
function apCliquer({ x, y }) {
  // Le fond voilé compte aussi : un clic dessus ferme la fenêtre (evenements.js).
  const cible = document.elementFromPoint(x, y)?.closest("button, a[href], input, textarea, [data-a], #voile");
  if (!cible) return;
  cible.focus?.();
  if (!cible.matches("input, textarea")) cible.click();
}
// Un bouton du mode pendant la vague : s'il mène au même clair ou sombre que la vague, elle continue (le choix change,
// Sombre ou Appareil) ; sinon elle se retourne, depuis où elle en est.
function apRetourner(mode) {
  const j = apJeu;
  if (!j.pret) return;
  const versSombre = apSombreDe(j.vers), vise = apSombreDe(mode) === versSombre ? 1 : 0;
  if (vise) { j.vers = mode; apPoser(mode); } else { j.avant = mode; apMarquer({ ...apChoix(), mode }); }
  j.cible = vise;
}

/* ─── Les Paramètres d'Alix, repensés (planches 11 à 33). Mêmes clés, mêmes sauvegardes que parametres.js (PARAMETRES,
   PARAM, LISTES, enregistrerParametre) : seul le dessin change. Une grille pour toutes les parties : le libellé en 15 px,
   une colonne de commandes de 320 px, des commandes de 48 px, Oui et Non en deux boutons. Cinq parties en blocs titrés :
   Ses réponses, Ce qu'elle fait seule, Les partenaires, Le suivi, Sa mémoire. ─── */
const PA_CORBEILLE = '<svg width="18" height="18" viewBox="0 0 18 18" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 5h11M7.2 5V3.6h3.6V5M5 5l.7 9.2a1 1 0 0 0 1 .9h4.6a1 1 0 0 0 1-.9L13 5"/></svg>';
const PA_ACCES = [["tous", "Tous les biens"], ["sans", "Sans les biens hors marché"], ["bloque", "Bloqué"]];
// Ce que montre chaque partie repensée : des blocs [titre, clés], ou la grille des gestes.
const PA_BLOCS = {
  "Ses réponses": [["Ses vocaux", ["vocal", "ecrit", "humeur"]], ["Ses messages", ["langue", "longueur", "reactions", "attente"]]],
  "Le suivi": [["Ce qu’elle lui transmet", ["recherche", "demandes"]], ["Ses rendez-vous et ses silences", ["bonjour", "veille", "calme"]]],
};
// Les choix courts en boutons côte à côte (planches 18, 25, 28) ; les autres restent en liste dessinée.
const PA_SEGMENTS = new Set(["longueur", "demandes", "bonjour", "budgetBas", "budgetHaut", "chambres", "surface"]);
const PA_GESTES = ["creer", "modifier", "photos", "masquer", "retirer", "prive", "fiche"];
const paDef = (k) => PARAMETRES.flatMap(([, l]) => l).find((x) => x[0] === k);
const paTexte = (x) => (typeof x === "string" ? x : x.nom || x.texte || "");
const paDate = (d) => { const t = d ? new Date(d) : null; return t && !isNaN(t) ? t.toLocaleDateString("fr-CH", { day: "numeric", month: "long", year: "numeric" }) : ""; };
const paCompte = (l) => (l.length ? `<sup class="num">${l.length}</sup>` : "");
const paLigne = (lab, cmd, pour = "", haut = false) => `<div class="pa-ligne${haut ? " haut" : ""}">${pour ? `<label class="pa-lab" for="${pour}">${lab}</label>` : `<span class="pa-lab">${lab}</span>`}<div class="pa-cmd">${cmd}</div></div>`;
// Oui / Non, puis les choix courts : des boutons d'égale largeur, data-a="param" (reglages.js) les enregistre.
const paBoutons = (k, lab, choix) => `<div class="choix-groupe pa-seg" role="group" aria-label="${lab}" style="--n:${choix.length}">${choix.map(([v, l]) => `<button type="button" data-a="param" data-k="${k}" data-v="${v}" aria-pressed="${PARAM[k] === v}">${l}</button>`).join("")}</div>`;
function paReglage(k) {
  const [, lab, choix] = paDef(k);
  if (choix === "bascule") return paLigne(lab, paBoutons(k, lab, [["oui", "Oui"], ["non", "Non"]]));
  if (choix === "texte") return paLigne(lab, `<textarea class="saisie pa-texte" id="p-${k}" data-c="p.${k}" rows="6">${esc(PARAM[k])}</textarea>`, "p-" + k, true);
  if (choix === "liste") return paListe(k, lab);
  if (PA_SEGMENTS.has(k)) return paLigne(lab, paBoutons(k, lab, choix));
  return paLigne(lab, `<select class="saisie" id="p-${k}" data-c="p.${k}">${options(PARAM[k], choix)}</select>`, "p-" + k);
}
const paRetirer = (k, i, nom) => `<button type="button" class="pa-retirer" data-a="liste-retirer" data-k="${k}" data-v="${i}" aria-label="${LISTE_INFO[k][0]} ${esc(nom)}">${PA_CORBEILLE}</button>`;
const paAjout = (k) => (LISTE_INFO[k][1] ? `<button type="button" class="btn btn-blanc" data-a="liste-ajouter" data-k="${k}">${LISTE_INFO[k][1]}</button>` : "");
// Qui lui parle (planche 13) : la liste dans la colonne des commandes, la corbeille au bout.
function paListe(k, lab) {
  const l = LISTES[k];
  return paLigne(lab, `<div class="pa-liste">${l.length ? l.map((x, i) => `<div class="pa-entree"><span>${esc(paTexte(x))}${x.tel ? `<span class="pa-sous num">${esc(x.tel)}</span>` : ""}</span>${paRetirer(k, i, paTexte(x))}</div>`).join("") : `<span class="pa-vide">${LISTE_INFO[k][3]}</span>`}${paAjout(k)}</div>`, "", true);
}
// Un bloc titré ; coupe : grisé et inerte, sur le Non du réglage qui le commande.
const paBloc = (titre, corps, action = "", coupe = "") => `<section class="pa-bloc"${coupe ? ` data-pa-coupe="${coupe}"${PARAM[coupe] === "non" ? ' aria-disabled="true" inert' : ""}` : ""}><div class="pa-tete"><h3>${titre}</h3>${action}</div>${corps}</section>`;
const paTitre = (t) => `<h2 class="grand">${t}</h2>`;

// Ce qu'elle fait seule (planches 22 et 23) : les sept gestes en grille, les trois colonnes nommées une seule fois.
function paGestes() {
  const cols = ACTION.map(([, l]) => `<span>${l}</span>`).join("");
  const ligne = (k) => { const [, lab] = paDef(k); return `<div class="pa-geste" role="group" aria-label="${lab}"><span class="pa-lab">${lab}</span><div class="pa-cols">${ACTION.map(([v, c]) => `<button type="button" class="pa-case" data-a="pa-geste" data-k="${k}" data-v="${v}" aria-pressed="${PARAM[k] === v}" aria-label="${c}"></button>`).join("")}</div></div>`; };
  return `${paTitre("Ce qu’elle fait seule")}
    <section class="pa-bloc pa-gestes"><div class="pa-geste pa-gestes-tete" aria-hidden="true"><h3>Ses gestes</h3><div class="pa-cols">${cols}</div></div>${PA_GESTES.map(ligne).join("")}</section>
    ${paBloc("Dans WhatsApp", paReglage("formulaire") + paReglage("cartes"))}`;
}
// Les partenaires (planches 18 à 20) : la bascule en tête ; sur Non, les trois blocs se grisent.
function paPartenaires() {
  const l = LISTES.partenaires;
  const personnes = l.length ? `<ul class="pa-personnes" role="list">${l.map((x, i) => `<li class="pa-pers"><div class="pa-qui"><span class="pa-ini" aria-hidden="true">${esc(x.nom.split(/\s+/).map((m) => m[0] || "").join("").slice(0, 2).toUpperCase())}</span><span class="pa-nom">${esc(x.nom)}<span class="pa-sous">${x.agence ? `<span>${esc(x.agence)}</span>` : ""}${x.tel ? `<span class="num">${esc(x.tel)}</span>` : ""}</span></span>${paRetirer("partenaires", i, x.nom)}</div><select class="saisie" id="part-${i}" data-c="part.${i}" aria-label="Accès de ${esc(x.nom)}">${options(x.acces, PA_ACCES)}</select></li>`).join("")}</ul>`
    : `<p class="pa-vide">${LISTE_INFO.partenaires[3]}</p>`;
  return `${paTitre("Les partenaires")}${paReglage("partenaires")}
    ${paBloc(`Accès de chaque partenaire${paCompte(l)}`, personnes, paAjout("partenaires"), "partenaires")}
    ${paBloc("Ce qu’elle leur dit", paReglage("horsMarche") + paReglage("dossier"), "", "partenaires")}
    ${paBloc("Ce qu’elle leur propose", ["budgetBas", "budgetHaut", "chambres", "surface"].map(paReglage).join(""), "", "partenaires")}`;
}
// Sa mémoire (planches 31 à 33) : des lignes datées ; sur Non, seuls les souvenirs se grisent, les rappels restent.
let paSaisie = false;
function paMemoire() {
  const s = LISTES.souvenirs, r = LISTES.rappels;
  const lignes = (l, k, action, vide) => l.length ? `<ul class="pa-lignes" role="list">${l.map((x, i) => { const sous = x.date ? paDate(x.date) : x.quand || ""; return `<li class="pa-ligne-datee"><span class="pa-nom">${esc(paTexte(x))}${sous ? `<span class="pa-sous"><span>${esc(sous)}</span></span>` : ""}</span>${action(i, paTexte(x))}</li>`; }).join("")}</ul>` : `<p class="pa-vide">${vide}</p>`;
  const annuler = (i, t) => `<button type="button" class="pa-annuler" data-a="liste-retirer" data-k="rappels" data-v="${i}" aria-label="Annuler : ${esc(t)}">Annuler</button>`;
  const saisie = paSaisie ? `<div class="pa-saisie"><input class="saisie" id="pa-souvenir" placeholder="${LISTE_INFO.souvenirs[2]}" aria-label="${LISTE_INFO.souvenirs[2]}" autocomplete="off"><button type="button" class="btn" data-a="pa-souvenir-ok">Ajouter</button></div>` : "";
  return `${paTitre("Sa mémoire")}${paReglage("memoire")}
    ${paBloc(`Ce qu’elle a retenu${paCompte(s)}`, saisie + lignes(s, "souvenirs", (i, t) => paRetirer("souvenirs", i, t), LISTE_INFO.souvenirs[3]), paSaisie ? "" : `<button type="button" class="btn btn-blanc" data-a="pa-souvenir">${LISTE_INFO.souvenirs[1]}</button>`, "memoire")}
    ${paBloc(`Rappels programmés${paCompte(r)}`, lignes(r, "rappels", annuler, LISTE_INFO.rappels[3]))}`;
}
// Les Paramètres repensés remplacent ceux de app/parametres.js, seulement si le module alix les a chargés.
const paVue = function () {
  if (!REGLAGES.admin) return `<h1 class="titre-page"><em>Paramètres</em></h1><div class="vide">Réservé à l’administrateur de l’agence.</div>`;
  const i = S.partie || 0, [titre, l] = PARAMETRES[i];
  const corps = PA_BLOCS[titre] ? paTitre(titre) + PA_BLOCS[titre].map(([t, ks]) => paBloc(t, ks.map(paReglage).join(""))).join("")
    : titre === "Ce qu’elle fait seule" ? paGestes() : titre === "Les partenaires" ? paPartenaires() : titre === "Sa mémoire" ? paMemoire()
    : paTitre(titre) + l.map(([k]) => paReglage(k)).join("");
  return `<h1 class="titre-page"><em>Paramètres</em></h1>
  <div class="parametres pa">
    <nav class="menu-parametres" aria-label="Parties des paramètres">${PARAMETRES.map(([t], k) => `<button type="button" data-a="partie" data-v="${k}"${k === i ? ' aria-current="page"' : ""}>${t}</button>`).join("")}</nav>
    <section>${corps}</section>
  </div>`;
};
if (typeof vueParametres === "function") vueParametres = paVue;
const paParamAvant = A.param, paPartieAvant = A.partie;
Object.assign(A, {
  // Le Non des partenaires ou de la mémoire grise ses blocs sur place, sans redessiner la page (le fondu de l'opacité reste).
  param: (v, el) => {
    paParamAvant(v, el);
    document.querySelectorAll(`[data-pa-coupe="${el.dataset.k}"]`).forEach((b) => { const non = v === "non"; b.toggleAttribute("inert", non); if (non) b.setAttribute("aria-disabled", "true"); else b.removeAttribute("aria-disabled"); });
  },
  "pa-geste": (v, el) => { el.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x === el)); enregistrerParametre(el.dataset.k, v); },
  // Au téléphone, le menu des parties défile : la partie choisie revient dans la vue.
  partie: (v) => { paSaisie = false; paPartieAvant(v); $('.menu-parametres [aria-current="page"]')?.scrollIntoView({ block: "nearest", inline: "center" }); },
  "pa-souvenir": () => { paSaisie = true; rendreGarder(); $("#pa-souvenir")?.focus(); },
  "pa-souvenir-ok": () => {
    const t = ($("#pa-souvenir")?.value || "").trim();
    if (!t) { $("#pa-souvenir")?.focus(); return toast("Rien à ajouter."); }
    LISTES.souvenirs.unshift({ nom: t, date: new Date().toISOString() }); paSaisie = false; rendreGarder(); toast(PAS_ENCORE);
  },
});
// Dans le champ du souvenir : Entrée l'ajoute, Échap le referme.
document.addEventListener("keydown", (e) => {
  if (e.target?.id !== "pa-souvenir" || e.isComposing) return;
  if (e.key === "Enter") { e.preventDefault(); A["pa-souvenir-ok"](); }
  else if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); paSaisie = false; rendreGarder(); $('[data-a="pa-souvenir"]')?.focus(); }
}, true);

/* ─── Les nouveautés à la reconnexion (planches 34 et 35). À l'arrivée depuis la page de connexion (html.arrivee, posée
   par index.html), une fois par appareil (« fsp-nouveautes-vues »). Un bento en clair ; « Essayer » ferme l'annonce, ouvre
   Réglages sur l'Apparence, puis lance la vague vers Sombre si on n'y est pas déjà. Fermer, Échap ou le fond la ferment. ─── */
const NV_CLE = "fsp-nouveautes-vues";
const NV_CHEVRON = '<svg width="16" height="16" viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5l5.5 5.5-5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
let nvEtat = null;
const nvVue = () => { try { return !!Apparence.relu(NV_CLE); } catch (e) { return true; } };
function nvMarquer() { Apparence.garder(NV_CLE, "1"); }
// L'aperçu : une copie inerte de la gestion telle qu'elle vient de s'ouvrir, dans un cadre de 1280 px (la mise en page
// d'ordinateur, même sur téléphone), en sombre, sans script (sandbox), mise à l'échelle de sa case.
function nvApercu(boite, pret) {
  const app = document.querySelector(".app");
  const feuilles = [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => `<link rel="stylesheet" href="${esc(l.href)}">`).join("");
  const copie = app.cloneNode(true);
  copie.querySelectorAll("img").forEach((i) => { i.loading = "eager"; });
  const f = document.createElement("iframe");
  f.setAttribute("sandbox", "allow-same-origin");
  f.setAttribute("aria-hidden", "true");
  f.tabIndex = -1;
  f.srcdoc = `<!DOCTYPE html><html lang="fr" data-mode="sombre" data-teinte="${esc(apChoix().teinte)}"><head><meta charset="utf-8"><base href="${esc(location.href)}">${feuilles}<style>*{scrollbar-width:none}*::-webkit-scrollbar{display:none}</style></head><body>${copie.outerHTML}</body></html>`;
  let fait = false;
  const fin = () => { if (!fait) { fait = true; pret(); } };
  f.addEventListener("load", fin, { once: true });
  setTimeout(fin, 1500);
  boite.appendChild(f);
  const mesurer = () => { const k = boite.clientWidth / 1280; if (!k) return; f.style.transform = `scale(${k})`; f.style.height = Math.ceil(boite.clientHeight / k) + "px"; };
  mesurer();
  if (window.ResizeObserver) new ResizeObserver(mesurer).observe(boite);
}
function nvOuvrir() {
  nvMarquer();
  const v = document.createElement("div");
  v.className = "voile nv-voile attente";
  v.innerHTML = `<div class="fenetre nv-fen" role="dialog" aria-modal="true" aria-labelledby="nv-titre" tabindex="-1">
    <div class="nv-tete"><h2 id="nv-titre">Nouveautés</h2>${typeof VERSIONS !== "undefined" && VERSIONS[0] ? `<span class="nv-version num">${esc(VERSIONS[0].numero)}</span>` : ""}<button type="button" class="nv-fermer" data-nv-fermer="1">Fermer</button></div>
    <div class="nv-grille">
      <section class="nv-case nv-grand"><div class="nv-apercu"></div><div class="nv-pied"><div><h3>Mode sombre</h3><p>Graphite</p></div><button type="button" class="btn" data-nv-essayer="1">Essayer</button></div></section>
      <section class="nv-case nv-couleurs"><div class="nv-visuel"><div class="nv-pastilles">${AP_TEINTES.map(([k, l]) => `<span class="pastille-${k}" role="img" aria-label="${l}"></span>`).join("")}</div></div><div><h3>Cinq couleurs</h3></div></section>
      <section class="nv-case"><div class="nv-visuel"><div class="nv-sites">${["Genève", "Dubaï", "Marbella"].map((s) => `<span>${s}${NV_CHEVRON}</span>`).join("")}</div></div><div><h3>Réglages</h3><p>Un site par ligne</p></div></section>
      <section class="nv-case"><div class="nv-visuel"><div class="nv-blocs"><span>Ses vocaux</span><span>Ses messages</span><span>Ce qu’elle a retenu</span></div></div><div><h3>Paramètres d’Alix</h3><p>Rangés par bloc</p></div></section>
    </div></div>`;
  document.body.appendChild(v);
  const fen = v.firstElementChild, app = document.querySelector(".app");
  const e = (nvEtat = { v, fen, retour: document.activeElement, minuteur: null });
  v.addEventListener("click", (x) => {
    if (x.target === v || x.target.closest("[data-nv-fermer]")) nvFermer(false);
    else if (x.target.closest("[data-nv-essayer]")) nvFermer(true);
  });
  // La fenêtre ne paraît qu'une fois l'aperçu prêt : rien ne s'y dessine sous les yeux.
  nvApercu(v.querySelector(".nv-apercu"), () => {
    if (nvEtat !== e) return;
    v.classList.remove("attente");
    if (app) app.inert = true;
    fen.focus({ preventScroll: true });
    void v.offsetWidth;
    v.classList.add("ouvert");
  });
}
function nvFermer(essayer) {
  const e = nvEtat;
  if (!e || e.ferme) return;
  e.ferme = true;
  const app = document.querySelector(".app");
  if (app) app.inert = false;
  e.v.classList.remove("ouvert");
  const suite = () => {
    clearTimeout(e.minuteur);
    e.v.remove();
    if (nvEtat === e) nvEtat = null;
    if (!essayer) { if (e.retour && e.retour.isConnected && e.retour !== document.body) e.retour.focus({ preventScroll: true }); return; }
    fenetreReglages();
    const s = $('#voile [data-a="r-mode"][data-v="sombre"]');
    s?.focus({ preventScroll: true });
    if (s && !apSombreDe(apChoix().mode)) setTimeout(() => { if (s.isConnected && !apSombreDe(apChoix().mode)) apMode("sombre", s); }, apReduit() ? 0 : 220);
  };
  // La sortie dure 180 ms (240 ms pour la feuille du téléphone) ; encore invisible, l'annonce part tout de suite.
  if (e.v.classList.contains("attente")) return suite();
  e.minuteur = setTimeout(suite, matchMedia("(max-width:640px)").matches ? 250 : 190);
}
// Échap ferme ; Tab tourne entre Fermer et Essayer, sans passer derrière.
document.addEventListener("keydown", (x) => {
  if (!nvEtat || nvEtat.ferme || nvEtat.v.classList.contains("attente")) return;
  if (x.key === "Escape") { x.preventDefault(); x.stopPropagation(); nvFermer(false); return; }
  if (x.key === "Tab") {
    const l = [...nvEtat.fen.querySelectorAll("button")];
    const i = l.indexOf(document.activeElement), n = l.length;
    x.preventDefault();
    l[i < 0 ? (x.shiftKey ? n - 1 : 0) : (i + (x.shiftKey ? -1 : 1) + n) % n].focus();
  }
}, true);
// À l'arrivée : une fois la gestion rendue, son entrée finie (500 ms) et aucune autre fenêtre ouverte.
if (document.documentElement.classList.contains("arrivee") && !nvVue()) {
  const t0 = performance.now();
  const guetter = () => {
    if (nvVue()) return;
    // Une fenêtre ouverte avant l'annonce : on ne l'interrompt pas, l'annonce attend la prochaine arrivée.
    if (typeof S !== "undefined" && S.pret && !$("#voile").hidden) return;
    // Réservée aux comptes admin (Julien, 18.12.2026) : un courtier ne la voit pas, sa clé reste libre.
    if (typeof S !== "undefined" && S.pret && !REGLAGES.admin) return;
    const pret = typeof S !== "undefined" && S.pret && $("#vue")?.childElementCount && $("#voile").hidden && performance.now() - t0 > 600;
    if (pret) nvOuvrir(); else setTimeout(guetter, 120);
  };
  guetter();
}
