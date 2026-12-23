// La gestion au doigt (V2.2.0, 20.11.2026, plan mobile validé par Julien) : le menu « Plus » du bas, les filtres en
// feuille, les panneaux de la fiche repliés, la visibilité en un menu, les photos qu'on balaie et qu'on range au doigt.
// Le dessin de chaque élément est dans mobile.css ; sur ordinateur, rien de tout cela ne se voit.

Object.assign(A, {
  // « Plus » : Greg, les réglages des sites, les paramètres d'Alix, la déconnexion et le numéro de version.
  // Plus touché de nouveau referme la feuille, comme un onglet.
  // Elle n'est pas modale : la barre du bas reste au-dessus, VoiceOver doit pouvoir l'atteindre.
  plus: () => $("#voile .feuille-plus") ? fermer() : (fenetre({ titre: `<span class="moi-feuille"><img src="images/equipe-gregory-lyonnet-96.jpg" alt="">Greg<button type="button" class="version-feuille" data-a="plus-aller" data-v="versions">${esc(VERSIONS[0].numero)}</button></span>`, cls: "feuille feuille-plus",
    corps: `${allume("match") ? `<button type="button" class="ligne-plus c4" data-a="plus-aller" data-v="match">Match${nbATraiterMatch() ? `<sup class="num">${nbATraiterMatch()}</sup>` : ""}</button>` : ""}
      ${allume("envois") ? `<button type="button" class="ligne-plus c4" data-a="plus-aller" data-v="envois">Envois${nbARelancer() ? `<sup class="num">${nbARelancer()}</sup>` : ""}</button>` : ""}
      ${allume("notes") ? `<button type="button" class="ligne-plus c4" data-a="plus-aller" data-v="notes">Notes${nombreNotes() !== "" ? `<sup class="num">${nombreNotes()}</sup>` : ""}</button>` : ""}
      ${allume("fiche-pdf") ? `<button type="button" class="ligne-plus c4" data-a="plus-aller" data-v="fiches">Fiches PDF</button>` : ""}
      ${allume("apparence") ? `<button type="button" class="ligne-plus c4" data-a="plus-reglages">Réglages</button>` : ""}
      ${REGLAGES.admin ? `${allume("sites") && !allume("apparence") ? `<button type="button" class="ligne-plus c4" data-a="plus-reglages">Réglages des sites</button>` : ""}
      ${allume("alix") ? `<button type="button" class="ligne-plus c4" data-a="plus-aller" data-v="parametres">Paramètres d’Alix</button>` : ""}
      ${allume("sites") ? `<button type="button" class="ligne-plus c4" data-a="plus-aller" data-v="acces">Accès aux sites</button>` : ""}` : ""}
      ${ONGLETS_STATUT.map(([k, nom]) => `<button type="button" class="ligne-plus c4" data-a="plus-statut" data-v="${k}">${nom}${S.pret ? `<sup class="num">${BIENS.filter((b) => b.statut === k).length}</sup>` : ""}</button>`).join("")}
      <button type="button" class="ligne-plus c4" data-a="deconnexion">Se déconnecter</button>`,
    pied: "" }), $("#voile .feuille-plus").setAttribute("aria-modal", "false")),
  "plus-aller": (v, el) => { fermer(); A.aller(v, el); },
  "plus-reglages": () => { fermer(); A.reglages(); },
  "plus-statut": (v) => { fermer(); A["aller-statut"](v); },

  // Les filtres du portefeuille dans une feuille : les mêmes que sur ordinateur, appliqués au fil des choix.
  filtres: () => fenetre({ titre: "Filtres", cls: "feuille", corps: `<div class="champ c4 filtres-feuille">${selectsFiltres("ff")}</div>`,
    pied: `${filtresActifs() ? `<button type="button" class="lien" data-a="filtres-effacer">Tout effacer</button>` : ""}<button type="button" class="btn" id="ff-ok" data-a="fermer">${afficherBiens()}</button>` }),
  "filtres-effacer": () => { Object.assign(S, { lieu: "", trans: "", statut: "", tri: "recent", prix: "", surface: "" }); if (S.avantQ) Object.assign(S.avantQ, { lieu: "", trans: "", statut: S.avantQ.onglet }); rendre(); A.filtres(); },

  // Un panneau de la fiche (Documents, Vidéos, Propriétaire, Recherches) s'ouvre ou se replie.
  panneau: (v) => { if (S.ouverts.has(v)) S.ouverts.delete(v); else S.ouverts.add(v); fondre(".cote .panneau.ouvert .panneau-corps"); rendreGarder(); },
});
// Plus dit à VoiceOver si sa feuille est ouverte, quelle que soit la façon de la fermer.
new MutationObserver(() => $("#bas [data-a=\"plus\"]")?.setAttribute("aria-expanded", String(!!$("#voile:not([hidden]) .feuille-plus"))))
  .observe($("#voile"), { attributes: true, attributeFilter: ["hidden"], childList: true });
// La feuille Plus ouverte, la barre du bas reste là : un autre onglet la referme avant d'y aller.
document.addEventListener("click", (e) => { const b = e.target.closest("#bas button"); if (b && b.dataset.a !== "plus" && $("#voile .feuille-plus")) fermer(); }, true);
const afficherBiens = () => { const n = filtrer().length; return n ? `Afficher ${pluriel(n, "bien", "biens")}` : "Aucun bien"; };

document.addEventListener("change", (e) => {
  const c = e.target.dataset.c;
  // La feuille des filtres dit, au fil des choix, combien de biens restent.
  // « Tout effacer » apparaît dès qu'un filtre est choisi, et disparaît quand il n'en reste aucun (Julien, 10.12.2026).
  if (["lieu", "trans", "statut", "tri", "prix", "surface"].includes(c)) setTimeout(() => {
    const ok = $("#ff-ok"); if (!ok) return;
    ok.textContent = afficherBiens();
    const effacer = ok.parentElement.querySelector('[data-a="filtres-effacer"]');
    if (filtresActifs() && !effacer) ok.insertAdjacentHTML("beforebegin", `<button type="button" class="lien" data-a="filtres-effacer">Tout effacer</button>`);
    if (!filtresActifs() && effacer) effacer.remove();
  });
  // La visibilité en un menu : le menu revient à l'état réel, le geste suit son chemin (confirmation, mot de passe).
  if (c === "visi") {
    const b = bienDe(S.bien), v = e.target.value;
    e.target.value = b.statut;
    const bouton = e.target.nextElementSibling;
    if (bouton) bouton.textContent = libelleSelect(e.target);
    A.visi(v);
  }
});

/* Les photos de la fiche se balaient du doigt. */
let balayage = null;
document.addEventListener("touchstart", (e) => {
  const zone = e.target.closest(".f-photo");
  balayage = zone && e.touches.length === 1 && !e.target.closest("button") ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
}, { passive: true });
document.addEventListener("touchend", (e) => {
  if (!balayage) return;
  const t = e.changedTouches[0], dx = t.clientX - balayage.x, dy = t.clientY - balayage.y;
  balayage = null;
  if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy) && (bienDe(S.bien)?.photos.length || 0) > 1) A["photo-pas"](dx < 0 ? "1" : "-1");
}, { passive: true });

/* L'aperçu plein écran d'un document ou d'une vidéo se balaie aussi : au document voisin. */
let balayageApercu = null;
document.addEventListener("touchstart", (e) => {
  balayageApercu = e.target.closest(".apercu-plein .ap-corps") && e.touches.length === 1 && !e.target.closest("button, video")
    ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null;
}, { passive: true });
document.addEventListener("touchend", (e) => {
  if (!balayageApercu) return;
  const t = e.changedTouches[0], dx = t.clientX - balayageApercu.x, dy = t.clientY - balayageApercu.y;
  balayageApercu = null;
  if (Math.abs(dx) > 40 && Math.abs(dx) > 1.5 * Math.abs(dy)) A["ap-pas"](dx < 0 ? "1" : "-1");
}, { passive: true });

/* Ranger les photos au doigt : un appui long sur une photo, puis la faire glisser à sa place. */
let appui = null;
const finirAppui = () => {
  if (!appui) return;
  clearTimeout(appui.minuteur);
  document.querySelectorAll(".photo-carte.glisse, .photo-carte.cible").forEach((x) => x.classList.remove("glisse", "cible"));
  appui = null;
};
document.addEventListener("pointerdown", (e) => {
  if (e.pointerType !== "touch") return;
  const carte = e.target.closest(".photo-carte[data-glisser]");
  if (!carte || e.target.closest("button, input")) return;
  appui = { carte, de: +carte.dataset.glisser, x: e.clientX, y: e.clientY, actif: false, cible: null };
  appui.minuteur = setTimeout(() => { if (appui) { appui.actif = true; carte.classList.add("glisse"); if (navigator.vibrate) navigator.vibrate(10); } }, 350);
});
document.addEventListener("pointermove", (e) => {
  if (!appui || e.pointerType !== "touch") return;
  if (!appui.actif) { if (Math.hypot(e.clientX - appui.x, e.clientY - appui.y) > 10) finirAppui(); return; }
  const sous = document.elementFromPoint(e.clientX, e.clientY)?.closest(".photo-carte[data-glisser]");
  document.querySelectorAll(".photo-carte.cible").forEach((x) => x.classList.remove("cible"));
  appui.cible = sous && sous !== appui.carte ? +sous.dataset.glisser : null;
  if (appui.cible != null) sous.classList.add("cible");
});
// Pendant qu'une photo glisse, la fenêtre ne défile pas sous le doigt.
document.addEventListener("touchmove", (e) => { if (appui && appui.actif) e.preventDefault(); }, { passive: false });
document.addEventListener("pointerup", (e) => {
  if (!appui || e.pointerType !== "touch") return;
  const { actif, de, cible } = appui;
  finirAppui();
  if (actif && cible != null) deplacerPhoto(de, cible);
});
document.addEventListener("pointercancel", finirAppui);
// L'appui long ne doit pas ouvrir le menu de l'image ni sélectionner du texte.
document.addEventListener("contextmenu", (e) => { if (e.target.closest(".photo-carte")) e.preventDefault(); });
