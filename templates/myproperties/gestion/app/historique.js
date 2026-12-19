// Le retour arrière du navigateur (bouton, geste de l'iPad et de l'iPhone) et l'avance qui suit (Greg, 15.12.2026) :
// chaque page de la gestion prend sa place dans l'historique, comme sur un site. Retour revient à la page d'avant, à
// l'endroit où on l'avait laissée ; une fenêtre, une feuille ou une note ouverte par-dessus se ferme d'abord.
// rendre() (menus.js) appelle noterPage() à chaque dessin ; seul un changement de page ajoute une entrée.
let pageRestauree = false, yPlan = 0, rangPage = 0;
// Ce qui fait une page : la vue, le bien ouvert, le site ou l'onglet d'état du portefeuille, le contact ou le partenaire
// ouvert, le bien ouvert dans Match. Les filtres, le tri, la recherche tapée restent hors de l'historique.
function etatPage() {
  const liste = S.vue === "portefeuille" || S.vue === "fiche";
  return {
    vue: S.vue, bien: S.vue === "fiche" ? S.bien : null,
    site: liste ? S.site : null, onglet: liste && estOngletStatut() ? S.statut : "",
    contact: S.vue === "recherches" ? S.ouverte || null : null,
    partenaire: S.vue === "partenaires" ? S.partenaires.ouvert || null : null,
    // Match sur la tablette et l'iPhone : le bien ouvert a sa page, « ← Match » la referme.
    match: S.vue === "match" && ecranEtroit() && S.match.ouvert ? S.match.bien : null,
    // La personne ouverte dans Accès (module sites) : « ← Accès » et le retour du navigateur ramènent à la liste.
    acces: S.vue === "acces" && typeof ACCES !== "undefined" ? ACCES.ouvert || null : null,
  };
}
const memePage = (a, b) => !!a && !!b && ["vue", "bien", "site", "onglet", "contact", "partenaire", "match", "acces"].every((k) => a[k] === b[k]);
function noterPage() {
  if (pageRestauree) return;
  const p = etatPage(), avant = history.state && history.state.gestion;
  if (!avant) { history.replaceState({ gestion: p, rang: rangPage, y: 0 }, ""); return; }
  if (memePage(avant, p)) return;
  // La page quittée garde l'endroit où on en était, pour y revenir.
  history.replaceState({ ...history.state, y: yPlan }, "");
  rangPage = (history.state.rang || 0) + 1;
  history.pushState({ gestion: p, rang: rangPage, y: 0 }, "");
}
// Ce qui est ouvert par-dessus la page, du plus haut au plus bas, et comment le fermer.
function fermerDessus() {
  if (menuOuvert) { fermerMenu(); return true; }
  if (typeof ACCES !== "undefined" && ACCES.menu) { fermerMenuAc(true); return true; }
  if (document.querySelector(".menu-pdf")) { fermerMenuPdf(true); return true; }
  if (!$("#voile").hidden) { A["annuler-fen"](); return true; }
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
  const recul = (st.rang || 0) < rangPage, ici = etatPage();
  // Retour avec quelque chose d'ouvert : il le ferme et la page reste. L'entrée quittée est remise, pour que le retour
  // suivant ramène bien à la page d'avant.
  if (fermerDessus() && recul) {
    history.pushState({ gestion: ici, rang: rangPage, y: 0 }, "");
    return;
  }
  // Une fenêtre qui demande confirmation (une annonce modifiée pas enregistrée) reste ouverte : on ne change pas de page.
  if (!$("#voile").hidden) { history.pushState({ gestion: ici, rang: rangPage, y: 0 }, ""); return; }
  rangPage = st.rang || 0;
  const quitte = S.vue === "fiche" ? S.bien : null;
  if (p.site && p.site !== S.site) Object.assign(S, { site: p.site, lieu: "", groupe: "Tous" });
  if (p.onglet) Object.assign(S, { statut: p.onglet, onglet: p.onglet });
  else if (p.site && estOngletStatut()) Object.assign(S, { statut: "", onglet: "" });
  if (p.vue === "fiche" && p.bien !== S.bien) S.photo = 0;
  Object.assign(S, { vue: p.vue, bien: p.bien });
  if (p.vue === "recherches") { S.ouverte = p.contact; S.contacts.tout = null; }
  if (p.vue === "partenaires") S.partenaires.ouvert = p.partenaire;
  if (p.vue === "acces" && typeof ACCES !== "undefined") ACCES.ouvert = p.acces || null;
  if (p.vue === "match" && ecranEtroit()) { S.match.ouvert = !!p.match; if (p.match) S.match.bien = p.match; }
  pageRestauree = true;
  try { rendre(); } finally { pageRestauree = false; }
  if (st.y) $("#plan").scrollTop = st.y;
  else if (quitte && S.vue === "portefeuille") revenirA(quitte);
  else remonter();
  yPlan = $("#plan").scrollTop;
  if (S.vue === "fiche") recherchesDuBien(S.bien);
});
$("#plan").addEventListener("scroll", () => { yPlan = $("#plan").scrollTop; }, { passive: true });
