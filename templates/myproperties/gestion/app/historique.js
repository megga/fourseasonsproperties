// Le retour arrière du navigateur (bouton, geste de l'iPad et de l'iPhone) et l'avance qui suit (Greg, 15.12.2026) :
// chaque page de la gestion prend sa place dans l'historique, comme sur un site. Retour revient à la page d'avant, à
// l'endroit où on l'avait laissée ; une fenêtre, une feuille ou une note ouverte par-dessus se ferme d'abord.
// rendre() (menus.js) appelle noterPage() à chaque dessin ; seul un changement de page ajoute une entrée.
let pageRestauree = false, yPlan = 0, rangPage = 0;
// Recharger la page rend l'écran où l'on était, à la même hauteur (revue du 23.12.2026) ; une nouvelle visite s'ouvre sur
// Genève (Julien, 19.11.2026). L'écran attend les annonces (charger, socle.js), puis les clients pour la hauteur.
let aReprendre = performance.getEntriesByType("navigation")[0]?.type === "reload" && history.state?.gestion ? history.state : null, hauteurAReprendre = 0;
// Ce qui fait une page : la vue, le bien ouvert, le site ou l'onglet d'état du portefeuille, le contact ou le partenaire
// ouvert, le bien ouvert dans Match. Les filtres, le tri, la recherche tapée restent hors de l'historique.
function etatPage() {
  const liste = S.vue === "portefeuille" || S.vue === "fiche";
  return {
    vue: S.vue, bien: S.vue === "fiche" ? S.bien : null,
    // Une recherche se fait sur tous les biens sans changer de page : l'onglet reste celui d'avant.
    site: liste ? S.site : null, onglet: !liste ? "" : S.avantQ ? S.avantQ.onglet : estOngletStatut() ? S.statut : "",
    contact: S.vue === "recherches" ? S.ouverte || null : null,
    partenaire: S.vue === "partenaires" ? S.partenaires.ouvert || null : null,
    // Match sur la tablette et l'iPhone : le bien ouvert a sa page, « ← Match » la referme.
    match: S.vue === "match" && ecranEtroit() && S.match.ouvert ? S.match.bien : null,
    // La personne ouverte dans Accès (module sites) : « ← Accès » et le retour du navigateur ramènent à la liste.
    acces: S.vue === "acces" && typeof ACCES !== "undefined" ? ACCES.ouvert || null : null,
  };
}
const memePage = (a, b) => !!a && !!b && ["vue", "bien", "site", "onglet", "contact", "partenaire", "match", "acces"].every((k) => (a[k] ?? null) === (b[k] ?? null));
const pageDepart = etatPage();
function noterPage() {
  if (pageRestauree || aReprendre) return;
  const p = etatPage(), avant = history.state && history.state.gestion;
  if (!avant) { history.replaceState({ gestion: p, rang: rangPage, y: 0 }, ""); return; }
  if (memePage(avant, p)) return;
  hauteurAReprendre = 0;
  // La page quittée garde l'endroit où on en était, pour y revenir.
  history.replaceState({ ...history.state, y: yPlan }, "");
  rangPage = (history.state.rang || 0) + 1;
  history.pushState({ gestion: p, rang: rangPage, y: 0 }, "");
}
// Alix en panneau s'ouvre au téléphone sur la première page : rien n'est derrière, et le retour quitterait la gestion. La
// même page se note une seconde fois ; le retour la quitte en fermant le panneau.
function noterDessus() {
  const st = history.state;
  if (pageRestauree || aReprendre || !st?.gestion || st.rang) return;
  history.replaceState({ ...st, y: yPlan }, "");
  rangPage = 1;
  history.pushState({ gestion: st.gestion, rang: 1, y: yPlan }, "");
}
// Remettre une page notée : après un retour arrière, ou la page rechargée.
function poserPage(p) {
  // Une recherche en cours garde ses résultats sur la même page ; ailleurs, elle s'arrête.
  if (S.avantQ && p.site && (p.site !== S.site || p.onglet !== S.avantQ.onglet)) quitterRecherche();
  if (!S.avantQ) {
    if (p.site && p.site !== S.site) Object.assign(S, { site: p.site, lieu: "", groupe: "Tous" });
    if (p.onglet) Object.assign(S, { statut: p.onglet, onglet: p.onglet });
    else if (p.site && estOngletStatut()) Object.assign(S, { statut: "", onglet: "" });
  }
  if (p.vue === "fiche" && p.bien !== S.bien) S.photo = 0;
  Object.assign(S, { vue: p.vue, bien: p.bien });
  if (p.vue === "recherches") { S.ouverte = p.contact; }
  if (p.vue === "partenaires") S.partenaires.ouvert = p.partenaire;
  if (p.vue === "acces" && typeof ACCES !== "undefined") ACCES.ouvert = p.acces || null;
  if (p.vue === "match" && ecranEtroit()) { S.match.ouvert = !!p.match; if (p.match) S.match.bien = p.match; }
}
function reprendrePage() {
  const st = aReprendre;
  aReprendre = null;
  // Un écran ouvert pendant le chargement passe avant.
  if (!st || S.avantQ || !memePage(etatPage(), pageDepart)) return;
  rangPage = st.rang || 0;
  let h = null;
  try { h = JSON.parse(sessionStorage.getItem("fsp-hauteur") || "null"); } catch {}
  if (h?.rang !== rangPage) h = null;
  hauteurAReprendre = h?.y || 0;
  poserPage(st.gestion);
  // La même liste, ou la hauteur tomberait sur une autre : ses filtres, son tri, ses lignes dépliées ; et, sur un bien,
  // d'où il a été ouvert.
  if (h?.listes) {
    const l = h.listes;
    if (st.gestion.site) Object.assign(S, l.biens, estOngletStatut() ? {} : { statut: l.statut });
    Object.assign(S.contacts, l.contacts); Object.assign(S.partenaires, l.partenaires);
    if (S.vue === "fiche") Object.assign(S, l.origine);
    if (S.vue === "acces" && typeof ACCES !== "undefined") Object.assign(ACCES, l.acces);
  }
  if (S.vue === "fiche" && bienDe(S.bien)) recherchesDuBien(S.bien);
}
// Une première fois avec les annonces ; la page d'un client n'a sa hauteur qu'une fois les clients lus (fin).
function reprendreHauteur(fin) {
  if (!hauteurAReprendre) return;
  const plan = $("#plan");
  plan.scrollTop = hauteurAReprendre;
  if (fin || plan.scrollTop >= hauteurAReprendre - 1) hauteurAReprendre = 0;
}
// La hauteur se note en quittant la page (rechargement, onglet mis de côté par l'iPhone). L'historique ne s'écrit plus à
// ce moment-là : elle va dans l'onglet (sessionStorage), avec le rang de sa page.
function noterHauteur() {
  if (aReprendre || hauteurAReprendre) return;
  // Une recherche ne se reprend pas : la liste d'avant revient, en haut.
  const f = S.avantQ || S, cherche = S.vue === "portefeuille" && !!S.avantQ;
  const listes = { biens: { lieu: f.lieu, groupe: f.groupe, trans: f.trans, tri: S.tri, prix: S.prix, surface: S.surface, affichage: S.affichage }, statut: f.onglet ? "" : f.statut,
    contacts: { filtre: S.contacts.filtre, tri: S.contacts.tri, n: S.contacts.n, nBiens: S.contacts.nBiens }, partenaires: { tri: S.partenaires.tri, n: S.partenaires.n },
    acces: typeof ACCES !== "undefined" ? { filtre: ACCES.filtre, tri: ACCES.tri, defile: ACCES.defile || 0 } : null,
    origine: { depuis: S.depuis, yDepuis: S.yDepuis, ouverte: S.ouverte } };
  try { sessionStorage.setItem("fsp-hauteur", JSON.stringify({ rang: rangPage, y: cherche ? 0 : $("#plan").scrollTop, listes })); } catch {}
}
addEventListener("pagehide", noterHauteur);
document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") noterHauteur(); });
// Ce qui est ouvert par-dessus la page, du plus haut au plus bas, et comment le fermer.
function fermerDessus() {
  if (menuOuvert) { fermerMenu(); return true; }
  if (typeof ACCES !== "undefined" && ACCES.menu) { fermerMenuAc(true); return true; }
  if (document.querySelector(".menu-pdf")) { fermerMenuPdf(true); return true; }
  if (!$("#voile").hidden) { A["annuler-fen"](); return true; }
  // Alix en panneau : une pièce ouverte en grand, son menu, puis, au téléphone, le panneau lui-même.
  if (window.alixArriere && alixArriere()) return true;
  // La feuille « Nouvelle note » d'une fiche : vide, elle se ferme ; commencée, elle reste, rien ne se perd.
  if (document.querySelector("#nf-calque > *")) {
    if (!($("#nf-titre")?.value.trim() || $("#nf-texte")?.value.trim())) A["nf-annuler"]();
    return true;
  }
  // Notes sur l'iPhone : la note ouverte se ferme, puis la liste ramène à « Dossiers ».
  if (window.notesArriere && notesArriere()) return true;
  // Fiches PDF : un calque (visionneuse, Ordre de la fiche, Photos, PDF) se ferme, puis l'éditeur revient à la liste.
  if (window.fichesArriere && fichesArriere()) return true;
  return false;
}
addEventListener("popstate", (e) => {
  const st = e.state, p = st && st.gestion;
  if (!p) return;
  const recul = (st.rang || 0) < rangPage, ici = etatPage(), ferme = fermerDessus();
  // La même page, notée deux fois (noterDessus) : le panneau fermé, rien d'autre ne bouge ; déjà fermé, le retour continue.
  if (recul && memePage(p, ici) && $("#voile").hidden && !document.body.classList.contains("ax-ouvert")) {
    rangPage = st.rang || 0;
    if (!ferme) history.back();
    return;
  }
  // Retour avec quelque chose d'ouvert : il le ferme et la page reste. L'entrée quittée est remise, pour que le retour
  // suivant ramène bien à la page d'avant.
  if (ferme && recul) {
    history.pushState({ gestion: ici, rang: rangPage, y: 0 }, "");
    return;
  }
  // Une fenêtre qui demande confirmation (une annonce modifiée pas enregistrée) reste ouverte : on ne change pas de page.
  if (!$("#voile").hidden) { history.pushState({ gestion: ici, rang: rangPage, y: 0 }, ""); return; }
  rangPage = st.rang || 0;
  const quitte = S.vue === "fiche" ? S.bien : null;
  poserPage(p);
  pageRestauree = true;
  try { rendre(); } finally { pageRestauree = false; }
  if (st.y) $("#plan").scrollTop = st.y;
  else if (quitte && S.vue === "portefeuille") revenirA(quitte);
  else remonter();
  yPlan = $("#plan").scrollTop;
  if (S.vue === "fiche") recherchesDuBien(S.bien);
});
$("#plan").addEventListener("scroll", () => { yPlan = $("#plan").scrollTop; }, { passive: true });
