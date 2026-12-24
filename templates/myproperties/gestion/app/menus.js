// Le dessin des pages et les menus déroulants dessinés (jamais ceux du système).
let clePage = "", cleListe = "";
// Les vues des modules (gestion/modules.mjs, menu) : celle d'un module éteint ramène au portefeuille.
const MODULE_DE_LA_VUE = { recherches: "contacts", partenaires: "contacts", alix: "alix", parametres: "alix", acces: "sites", notes: "notes", match: "match", fiches: "fiche-pdf", envois: "envois" };
function rendre() {
  if (S.vue === "fiche" && !bienDe(S.bien)) { S.vue = "portefeuille"; S.bien = null; }
  if (MODULE_DE_LA_VUE[S.vue] && !allume(MODULE_DE_LA_VUE[S.vue])) { S.vue = "portefeuille"; S.bien = null; }
  rendreNav();
  // Sur les Contacts, une seule recherche, celle des contacts : la recherche des biens se retire (Julien, 22.11.2026).
  // Sur Accès non plus, elle n'a rien à chercher. Les Notes ont la leur (app/notes.js).
  const sansBarre = S.vue === "recherches" || S.vue === "partenaires" || S.vue === "acces" || S.vue === "notes" || S.vue === "match" || S.vue === "fiches" || S.vue === "envois" || S.vue === "versions";
  $(".barre").hidden = sansBarre;
  $("#vue").classList.toggle("sans-barre", sansBarre);
  // Les vues d'un module éteint ne se nomment pas : leur script n'est pas chargé.
  $("#vue").innerHTML = { portefeuille: vuePortefeuille, fiche: vueFiche, versions: vueVersions,
    ...(allume("contacts") ? { recherches: vueRecherches, partenaires: vuePartenaires } : {}), ...(allume("alix") ? { alix: vueAlix, parametres: vueParametres } : {}),
    ...(allume("sites") ? { acces: vueAcces } : {}), ...(allume("notes") ? { notes: vueNotes } : {}), ...(allume("match") ? { match: vueMatch } : {}),
    ...(allume("fiche-pdf") ? { fiches: vueFiches } : {}), ...(allume("envois") ? { envois: vueEnvois } : {}) }[S.vue]();
  if (allume("notes")) apresRendreNotes();
  if (allume("fiche-pdf")) apresRendreFiches();
  deroulants(document);
  marquerPhotos($("#vue"));
  prechargerVoisines();
  document.querySelectorAll("#vue textarea").forEach(ajuster);
  const page = [S.vue, S.bien, S.partie].join("|"), liste = [S.site, S.groupe, S.lieu, S.trans, S.statut, S.tri, S.prix, S.surface, S.affichage].join("|");
  const elements = () => [...document.querySelectorAll("#vue .cartes > .carte, #vue .liste-ligne, #vue .rech-item, #vue .param")].slice(0, 16);
  // Changer de page : un seul fondu de toute la page, sans mouvement ; seules les listes filtrées s'animent en cascade.
  if (page !== clePage) anim($("#vue"), { opacity: [0, 1] }, { duration: 0.22, ease: "easeOut" });
  else if (liste !== cleListe) anim(elements(), { opacity: [0, 1], y: [14, 0], scale: [0.985, 1] }, { ...DOUX, delay: echelonne(0.025) });
  clePage = page; cleListe = liste;
  rejouerFondu();
  // Match : le bien montré, ses correspondances nouvelles deviennent vues.
  if (S.vue === "match") voirMatch();
  // Les notes d'une fiche de partenaire : suivies en brouillon, enregistrées seules (brouillons.js). Celles d'un bien et
  // d'un client : le panneau Notes (notes-fiches.js).
  suivreNotesFiche();
  if (allume("notes")) apresRendreNotesFiche();
  // Le retour arrière du navigateur : la page prend sa place dans l'historique (historique.js).
  noterPage();
}
/* Les menus déroulants dessinés : le <select> reste caché et garde la valeur, un bouton l'affiche, un menu l'ouvre. */
const libelleSelect = (sel) => (sel.selectedOptions[0] || sel.options[0] || {}).textContent || "";
function deroulants(racine) {
  racine.querySelectorAll("select:not([data-dessine])").forEach((sel) => {
    sel.dataset.dessine = "1"; sel.hidden = true;
    const b = document.createElement("button");
    b.type = "button"; b.className = "deroulant" + (sel.classList.contains("saisie") ? " saisie" : "");
    b.dataset.pour = sel.id; b.setAttribute("aria-haspopup", "listbox"); b.setAttribute("aria-expanded", "false");
    if (sel.getAttribute("aria-label")) b.setAttribute("aria-label", sel.getAttribute("aria-label"));
    b.textContent = libelleSelect(sel);
    if (sel.id) { const l = document.querySelector(`label[for="${sel.id}"]`); if (l) { b.id = sel.id + "-bouton"; l.htmlFor = b.id; } }
    sel.after(b);
  });
}
let menuOuvert = null;
function fermerMenu() { if (!menuOuvert) return; menuOuvert.b.setAttribute("aria-expanded", "false"); menuOuvert.m.remove(); menuOuvert = null; }
function ouvrirMenu(b) {
  const sel = b.previousElementSibling; if (!sel || sel.tagName !== "SELECT") return;
  fermerMenu();
  const r = b.getBoundingClientRect(), m = document.createElement("div");
  m.className = "menu-deroulant" + (b.closest(".creation") ? " creation-menu" : ""); m.setAttribute("role", "listbox");
  m.innerHTML = [...sel.options].filter((o) => !o.disabled).map((o) => `<button type="button" class="sugg" role="option" data-valeur="${esc(o.value)}" aria-selected="${o.selected}"><span>${esc(o.textContent)}</span></button>`).join("");
  document.body.append(m);
  const h = Math.min(m.scrollHeight, m.getBoundingClientRect().height || 320), bas = innerHeight - r.bottom - 8;
  m.style.left = Math.max(8, Math.min(r.left, innerWidth - Math.max(r.width, m.offsetWidth) - 8)) + "px";
  m.style.minWidth = r.width + "px";
  m.style.top = (bas >= h || bas >= r.top ? r.bottom + 6 : r.top - h - 6) + "px";
  b.setAttribute("aria-expanded", "true");
  menuOuvert = { b, m, sel };
  m.style.transformOrigin = parseFloat(m.style.top) < r.top ? "bottom" : "top";
  anim(m, { opacity: [0, 1], scale: [0.96, 1], y: [-6, 0] }, { duration: 0.2, ease: [0.22, 0.61, 0.36, 1] });
  anim(m.children, { opacity: [0, 1], x: [-6, 0] }, { duration: 0.22, delay: echelonne(0.018, 0.04) });
  (m.querySelector('[aria-selected="true"]') || m.firstElementChild)?.focus();
}
document.addEventListener("click", (e) => {
  const opt = e.target.closest(".menu-deroulant .sugg");
  if (opt && menuOuvert) { const { b, sel } = menuOuvert; sel.value = opt.dataset.valeur; b.textContent = libelleSelect(sel); fermerMenu(); b.focus(); sel.dispatchEvent(new Event("change", { bubbles: true })); return; }
  const b = e.target.closest(".deroulant");
  if (b) { if (menuOuvert && menuOuvert.b === b) fermerMenu(); else ouvrirMenu(b); return; }
  if (!e.target.closest(".menu-deroulant")) fermerMenu();
}, true);
document.addEventListener("keydown", (e) => {
  if (!menuOuvert) return;
  if (e.key === "Escape") { e.stopImmediatePropagation(); const b = menuOuvert.b; fermerMenu(); b.focus(); return; }
  if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); const l = [...menuOuvert.m.children], i = l.indexOf(document.activeElement); (l[Math.max(0, Math.min(l.length - 1, i + (e.key === "ArrowDown" ? 1 : -1)))] || l[0]).focus(); }
}, true);
addEventListener("resize", fermerMenu);
document.addEventListener("scroll", (e) => { if (menuOuvert && !menuOuvert.m.contains(e.target)) fermerMenu(); }, true);
const remonter = () => { $("#plan").scrollTop = 0; };
function rendreGarder() { const y = $("#plan").scrollTop; rendre(); $("#plan").scrollTop = y; }

