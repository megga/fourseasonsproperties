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
  const reste = REGLAGES.admin ? `<div class="r-espace"></div>${SITES.map(site).join("")}${pli("cadenas", "Cadenas des annonces", "", ligne("Mot de passe", code("mdp-cadenas", REGLAGES.cadenas, "Mot de passe du cadenas", "cadenas")))}` : "";
  fenetre({ titre: "Réglages", large: true, cls: "r-fen" + (REGLAGES.admin ? "" : " seule"), corps: `<div class="r-corps">${apparence}${reste}</div>`,
    pied: `<button type="button" class="btn" data-a="fermer">Fermer</button>` });
  if (garde) $("#voile " + garde)?.focus({ preventScroll: true });
};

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
