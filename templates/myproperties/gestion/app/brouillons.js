// Les brouillons (Greg, 09.12.2026 : une fiche à retaper après une fausse manœuvre ou une batterie à plat). La saisie
// en cours d'un contact, d'un partenaire ou d'une annonce est gardée dans ce navigateur seulement (localStorage), par
// compte et par fiche : une seconde après chaque saisie, toutes les 30 secondes et quand la page se cache. Rien ne
// part au serveur avant « Enregistrer ».
//
// Un brouillon ne garde que les champs changés, chacun avec sa valeur d'origine. À la réouverture, un champ revient
// seulement si la fiche porte encore cette valeur d'origine : une modification faite ailleurs entre-temps gagne. Le
// brouillon s'efface à l'enregistrement, à « Annuler » ou « Abandonner », et à « Se déconnecter » (un poste partagé
// ne garde aucun client ; depuis les pages publiques, le serveur l'efface : Clear-Site-Data, serveur.mjs). La
// déconnexion pour inactivité les garde : c'est le cas qu'ils protègent. Plus de 24 heures, ou d'un autre compte, un
// brouillon s'efface au chargement de la gestion (et, pour l'âge, sur la page de connexion). Les photos ajoutées ne se
// gardent pas.
const BROUILLON = (() => {
  const PREFIXE = "fsp-brouillon:", DUREE = 24 * 3600 * 1000;
  const cle = (id) => PREFIXE + (MOI.courtier || "") + ":" + id;
  const cles = () => { try { return Object.keys(localStorage).filter((k) => k.startsWith(PREFIXE)); } catch (e) { return []; } };
  const oter = (k) => { try { localStorage.removeItem(k); } catch (e) {} };
  const pareil = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);
  // actuel : la fiche suivie. lire() rend ses valeurs { clé: valeur } ; base : ses valeurs à l'ouverture.
  let actuel = null, attente, ferme = false;
  // Le compte qui a chargé la gestion. La déconnexion l'efface (le serveur aussi : Clear-Site-Data) : un autre onglet resté
  // ouvert ne garde alors plus rien. Une session seulement expirée le laisse.
  const COMPTE = "fsp-compte-ouvert";
  const ouvert = () => { try { return localStorage.getItem(COMPTE) === (MOI.courtier || ""); } catch (e) { return false; } };
  function ecrire() {
    clearTimeout(attente);
    if (!actuel || !actuel.sale) return;
    const v = actuel.lire();
    if (!v) return;
    // garder : la fiche ne suit qu'une partie du brouillon (ses notes) ; les autres champs gardés restent.
    let ancien = null;
    if (actuel.garder) try { ancien = JSON.parse(localStorage.getItem(cle(actuel.id))); } catch (e) {}
    const base = { ...(ancien?.base || {}) }, val = { ...(ancien?.val || {}) };
    for (const k of Object.keys(v)) { delete base[k]; delete val[k]; if (!pareil(v[k], actuel.base[k])) { base[k] = actuel.base[k] ?? null; val[k] = v[k]; } }
    actuel.sale = false;
    if (!Object.keys(val).length) return oter(cle(actuel.id));
    try { localStorage.setItem(cle(actuel.id), JSON.stringify({ t: Date.now(), base, val })); } catch (e) {}
  }
  setInterval(ecrire, 30 * 1000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") ecrire(); });
  window.addEventListener("pagehide", ecrire);
  return {
    /** Les brouillons périmés, et (le compte connu) ceux des autres comptes, s'effacent. */
    purger() {
      const moi = MOI.courtier ? cle("") : null;
      for (const k of cles()) {
        let b = null;
        try { b = JSON.parse(localStorage.getItem(k)); } catch (e) {}
        if (!b || !(Date.now() - b.t < DUREE) || (moi && !k.startsWith(moi))) oter(k);
      }
    },
    /**
     * Suivre une fiche ouverte et y reprendre son brouillon. lire() : ses valeurs ; poser(k, v) : remet une valeur
     * (faux si elle ne convient pas). Rend vrai si quelque chose est revenu.
     */
    suivre(id, lire, poser, garder = false) {
      this.purger();
      const base = lire() || {};
      let b = null, repris = false;
      try { b = JSON.parse(localStorage.getItem(cle(id))); } catch (e) {}
      if (b && b.val && b.base) {
        for (const [k, v] of Object.entries(b.val)) {
          if (!(k in base) || !pareil(base[k], b.base[k])) continue;
          try { if (poser(k, v) !== false) repris = true; } catch (e) {}
        }
      }
      actuel = { id, lire, base, sale: repris, garder };
      if (repris) ecrire(); else if (!garder) oter(cle(id));
      return repris;
    },
    /** Une partie suivie avec garder vient d'être enregistrée : ces valeurs sont la nouvelle base. */
    rebaser(id, valeurs) {
      if (!actuel || actuel.id !== id || !actuel.garder) return;
      Object.assign(actuel.base, valeurs);
      actuel.sale = true; ecrire();
    },
    /** Gardé tout de suite (avant un envoi qui peut échouer). */
    garderMaintenant() { ecrire(); },
    /** Vrai si cette partie (garder) est bien celle suivie. */
    suit(id) { return Boolean(actuel && actuel.id === id && actuel.garder); },
    /** Une saisie : gardée une seconde plus tard. */
    marquer() { if (!actuel) return; actuel.sale = true; clearTimeout(attente); attente = setTimeout(ecrire, 1000); },
    /** Enregistré ou abandonné : le brouillon de la fiche disparaît. */
    effacer(id) { oter(cle(id)); if (actuel?.id === id) { clearTimeout(attente); actuel = null; } },
    abandonner() { if (actuel) this.effacer(actuel.id); },
    /** La fenêtre se ferme sans abandon (clic à côté, Échap) : la dernière saisie reste gardée. */
    lacher() { ecrire(); actuel = null; },
    // La déconnexion : rien ne se garde plus, même en quittant la page.
    toutEffacer() { clearTimeout(attente); actuel = null; ferme = true; cles().forEach(oter); oter(COMPTE); },
    /** Un compte connecté charge la gestion : les notes et les messages se gardent de nouveau. */
    ouvrir() { try { localStorage.setItem(COMPTE, MOI.courtier || ""); } catch (e) {} },
    // Une note en cours d'écriture dans une fiche (notes-fiches.js, « note:<genre>:<cible> ») : gardée à part, hors du
    // suivi d'une fiche ouverte, avec le même âge, le même compte et la même déconnexion. val : { texte, titre, jetons }.
    lireNote(id) { try { const b = JSON.parse(localStorage.getItem(cle(id))); return b && b.val && typeof b.val.texte === "string" ? b.val : null; } catch (e) { return null; } },
    garderNote(id, val) {
      if (ferme || !ouvert()) return;
      if (!val || !(String(val.texte || "").trim() || String(val.titre || "").trim())) return oter(cle(id));
      try { localStorage.setItem(cle(id), JSON.stringify({ t: Date.now(), base: {}, val })); } catch (e) {}
    },
    /** Les brouillons encore valables dont l'id commence ainsi : [{id, t, val}] (les messages d'Alix, app/alix.js). */
    lireTous(debut) {
      const l = [];
      for (const k of cles()) {
        if (!k.startsWith(cle(debut))) continue;
        try { const b = JSON.parse(localStorage.getItem(k)); if (b && b.val && Date.now() - b.t < DUREE) l.push({ id: k.slice(cle("").length), t: b.t, val: b.val }); } catch (e) {}
      }
      return l;
    },
    cle,
    /** Retire un champ d'un brouillon gardé (sans le suivre) et rend sa valeur et celle d'origine, ou null. */
    extraire(id, champ) {
      let b = null;
      try { b = JSON.parse(localStorage.getItem(cle(id))); } catch (e) {}
      if (!b || !b.val || typeof b.val[champ] !== "string") return null;
      const r = { val: b.val[champ], base: typeof b.base?.[champ] === "string" ? b.base[champ] : "" };
      delete b.val[champ]; if (b.base) delete b.base[champ];
      if (Object.keys(b.val).length) { try { localStorage.setItem(cle(id), JSON.stringify(b)); } catch (e) {} } else oter(cle(id));
      return r;
    },
  };
})();

// Un contact : ses champs (« champ:r-nom ») et ses choix (« rech:delai »), « Plus de critères » à part.
function lireContact() {
  if (!$("#voile #r-nom")) return null;
  const v = {};
  $("#voile").querySelectorAll("input[id], textarea[id]").forEach((e) => { v["champ:" + e.id] = e.type === "checkbox" ? e.checked : e.value; });
  for (const [k, x] of Object.entries(S.rech)) if (k !== "plus") v["rech:" + k] = Array.isArray(x) ? [...x] : x;
  return v;
}
function poserContact(k, v) {
  if (k.startsWith("champ:")) {
    const e = $("#voile #" + CSS.escape(k.slice(6)));
    if (e?.type === "checkbox" && typeof v === "boolean") { e.checked = v; return true; }
    if (!e || typeof v !== "string") return false;
    e.value = v;
    if (e.tagName === "TEXTAREA") ajuster(e);
    return true;
  }
  const r = k.slice(5);
  if (!k.startsWith("rech:") || !(r in S.rech) || r === "plus" || Array.isArray(S.rech[r]) !== Array.isArray(v)) return false;
  S.rech[r] = Array.isArray(v) ? [...v] : v;
  // Les communes et les quartiers choisis : leurs puces (fenetres.js, PROPOSE).
  const propose = Object.keys(PROPOSE).find((id) => PROPOSE[id].multi === r);
  if (propose) dessinerPuces(propose);
  $("#voile").querySelectorAll(`[data-k="${CSS.escape(r)}"]`).forEach((el) => {
    const o = el.dataset.v;
    if (el.type === "checkbox") el.checked = v.includes(o);
    else el.setAttribute("aria-pressed", Array.isArray(v) ? v.includes(o) : v === (o === "oui" ? true : o === "non" ? false : o));
  });
  return true;
}
function reprendreContact(id) { if (BROUILLON.suivre(id, lireContact, poserContact)) renovation(); }
// Les notes tapées dans le formulaire d'un client avant l'étape 2 (« champ:r-notes ») : ce champ n'existe plus, son
// brouillon va dans la saisie du panneau Notes de ce client (notes-fiches.js) au lieu de se perdre. Seul ce qui a été
// ajouté au texte d'origine part, quand il le prolonge : le texte d'origine est déjà la note de la fiche.
function notesDuFormulaire(id) {
  if (!id || id === "nouveau") return;
  const r = BROUILLON.extraire("contact:" + id, "champ:r-notes");
  if (!r) return;
  const base = r.base.trim(), ajout = base && r.val.trim().startsWith(base) ? r.val.trim().slice(base.length).trim() : r.val.trim();
  if (!ajout) return;
  const deja = BROUILLON.lireNote("note:client:" + id);
  const texte = deja && deja.texte.trim() ? deja.texte.replace(/\s+$/, "") + "\n" + ajout : ajout;
  BROUILLON.garderNote("note:client:" + id, { texte, titre: "", jetons: deja?.jetons || [] });
}

// Un partenaire : ses champs seulement (« champ:pt-nom »), avec les mêmes règles qu'un contact.
function lirePartenaire() {
  if (!$("#voile #pt-nom")) return null;
  const v = {};
  $("#voile").querySelectorAll("input[id], textarea[id]").forEach((e) => { v["champ:" + e.id] = e.value; });
  return v;
}
const poserPartenaire = (k, v) => k.startsWith("champ:") && poserContact(k, v);
function reprendrePartenaire(id) { BROUILLON.suivre(id, lirePartenaire, poserPartenaire); }

// Une annonce : les champs de son formulaire (formDe), sans les photos ni l'étape affichée. Une clé inconnue ou d'une
// autre forme (un brouillon d'une ancienne version) ne revient pas.
const HORS_BROUILLON = new Set(["photos", "etape", "max", "sens", "essai", "partie", "creation", "titreOrigine"]);
function lireAnnonce() {
  if (!S.form) return null;
  const v = {};
  for (const k of Object.keys(S.form)) if (!HORS_BROUILLON.has(k)) v[k] = S.form[k];
  return JSON.parse(JSON.stringify(v));
}
function poserAnnonce(k, v) {
  const f = S.form;
  if (!f || HORS_BROUILLON.has(k) || !(k in f)) return false;
  if (k === "blocs") {
    if (!Array.isArray(v) || !v.length || !v.every((x) => x && ["p", "h", "l"].includes(x.t) && typeof x.v === "string")) return false;
  } else if (v !== null && f[k] !== null && typeof v !== typeof f[k]) return false;
  f[k] = v;
  return true;
}
// L'anglais a son brouillon à lui : il ne revient jamais dans le formulaire français, ni l'inverse.
const cleBrouillonAnnonce = (slug) => "annonce:" + slug + (S.form?.anglais ? ":en" : "");
function reprendreAnnonce(id) { if (BROUILLON.suivre(id, lireAnnonce, poserAnnonce)) { S.sale = true; ouvrirForm(true); } }

{
  const avant = { ...A };
  Object.assign(A, {
    // Modifier depuis la fiche d'un partenaire : ses notes en cours partent d'abord, et le formulaire montre ce qui est
    // tapé. Les notes d'un client ne sont plus dans son formulaire (le panneau Notes, notes-fiches.js).
    "recherche-form": (v, el, e) => { notesDuFormulaire(v); avant["recherche-form"](v, el, e); reprendreContact("contact:" + (v || "nouveau")); },
    "pt-form": (v, el, e) => { const n = notesEnCours("partenaire", v); avant["pt-form"](v, el, e); if (n != null) $("#pt-notes").value = n; reprendrePartenaire("partenaire:" + (v || "nouveau")); },
    creer: () => { avant.creer(); reprendreAnnonce("annonce:nouvelle"); },
    modifier: () => { avant.modifier(); reprendreAnnonce(cleBrouillonAnnonce(S.bien)); },
    // « Annuler » d'un clic (pas Échap ni un clic à côté) : abandon voulu. Une annonce modifiée passe par « Abandonner ».
    "annuler-fen": (v, el, e) => { if (el && !enCours && !(S.form && S.sale)) BROUILLON.abandonner(); avant["annuler-fen"](v, el, e); },
    abandonner: (v, el, e) => { BROUILLON.abandonner(); avant.abandonner(v, el, e); },
    "deconnexion-ok": (v, el, e) => { BROUILLON.toutEffacer(); avant["deconnexion-ok"](v, el, e); },
  });
}
// Seule une vraie saisie compte : un champ, ou un choix de valeur (pas un onglet ni « Plus de critères »).
const CHOIX_SAISIE = '[data-a="r-choix"], [data-a="r-multi"], [data-a="f-choix"], [data-a="f-oui"], [data-a="f-site"], [data-a="choisir-lieu"], [data-a="choisir-npa"]';
["input", "change"].forEach((t) => document.addEventListener(t, (e) => { if (e.target.closest?.("#voile")) BROUILLON.marquer(); }));
document.addEventListener("click", (e) => { if (e.target.closest?.("#voile") && e.target.closest(CHOIX_SAISIE)) BROUILLON.marquer(); });

// Les notes écrites dans la fiche d'un partenaire (Greg et Julien, 09.12.2026). Enregistrées seules (le serveur ne
// change que les notes) à la sortie du champ et 1,5 seconde après la dernière frappe ; « Enregistré » passe près du
// libellé. En cas d'échec, le message d'erreur s'affiche et le texte reste. Pendant la saisie, le brouillon de la fiche
// (partenaire:<id>, la même clé que son formulaire) les garde, sans toucher ses autres champs. Celles d'un client sont
// devenues des notes de l'espace Notes (étape 2) : le panneau Notes de sa fiche (notes-fiches.js).
const NOTES = { carnet: "", id: "", modele: null, valeur: null, minuteur: 0, etat: 0 };
const CHAMP_NOTES = { partenaire: "champ:pt-notes" };
const modeleNotes = (carnet, id) => PARTENAIRES.find((p) => p.id === id)?.notes;
function suivreNotesFiche() {
  const t = $("#vue #notes-fiche");
  // Une fenêtre ouverte (le formulaire du contact) a son propre brouillon : la fiche attend qu'elle se ferme.
  if (!t || !$("#voile").hidden) return;
  const { carnet, id } = t.dataset, modele = modeleNotes(carnet, id) ?? "";
  // La même fiche redessinée, ses notes inchangées ailleurs entre-temps : la saisie en cours reste.
  if (NOTES.carnet === carnet && NOTES.id === id && NOTES.modele === modele && NOTES.valeur != null) t.value = NOTES.valeur;
  else Object.assign(NOTES, { carnet, id, modele, valeur: null });
  const champ = CHAMP_NOTES[carnet];
  BROUILLON.suivre(carnet + ":" + id, () => ({ [champ]: NOTES.valeur ?? modele }), (k, v) => {
    if (k !== champ || typeof v !== "string") return false;
    NOTES.valeur = t.value = v;
    return true;
  }, true);
  grandir(t);
}
// La zone suit son contenu, bordure comprise : aucune ligne coupée.
const grandir = (t) => { t.style.height = "auto"; t.style.height = t.scrollHeight + (t.offsetHeight - t.clientHeight) + "px"; };
/** Les notes tapées dans la fiche de ce partenaire, pas encore enregistrées (ou rien) : elles partent. */
function notesEnCours(carnet, id) {
  if (!id || NOTES.carnet !== carnet || NOTES.id !== id || NOTES.valeur == null) return null;
  enregistrerNotes();
  return NOTES.valeur;
}
function enregistrerNotes() {
  clearTimeout(NOTES.minuteur);
  const { carnet, id } = NOTES;
  if (!id || NOTES.valeur == null || NOTES.valeur.trim() === (modeleNotes(carnet, id) ?? "").trim()) return;
  // Le brouillon d'abord : si l'envoi échoue, le texte est déjà gardé. « Enregistré » ne reste pas d'un envoi passé.
  BROUILLON.garderMaintenant();
  clearTimeout(NOTES.etat);
  $("#vue #notes-etat")?.classList.remove("vu");
  if ($("#vue #notes-etat")) $("#vue #notes-etat").textContent = "";
  agir(() => {
    const texte = NOTES.valeur;
    return API.enregistrerPartenaire(id, { notes: texte }).then((r) => ({ r, texte }));
  }, ({ r, texte }) => {
    const i = PARTENAIRES.findIndex((x) => x.id === id); if (i >= 0) PARTENAIRES[i] = partenaireDepuis(r);
    if (NOTES.carnet !== carnet || NOTES.id !== id) return;
    NOTES.modele = modeleNotes(carnet, id) ?? "";
    BROUILLON.rebaser(carnet + ":" + id, { [CHAMP_NOTES[carnet]]: texte });
    const e = $("#vue #notes-etat");
    if (!e || $("#vue #notes-fiche")?.dataset.id !== id) return;
    e.textContent = "Enregistré"; e.classList.add("vu");
    clearTimeout(NOTES.etat);
    NOTES.etat = setTimeout(() => { e.classList.remove("vu"); e.textContent = ""; }, 2000);
  });
}
document.addEventListener("input", (e) => {
  if (e.target.id !== "notes-fiche") return;
  const texte = e.target.value, { carnet, id } = e.target.dataset;
  // Une fenêtre fermée entre-temps a lâché le suivi : la fiche le reprend, sans perdre ce qui vient d'être tapé.
  if (!BROUILLON.suit(carnet + ":" + id)) suivreNotesFiche();
  NOTES.valeur = e.target.value = texte;
  // Après l'ajustement commun des zones de texte (evenements.js), qui oublie la bordure.
  requestAnimationFrame(() => grandir(e.target));
  BROUILLON.marquer();
  clearTimeout(NOTES.minuteur);
  NOTES.minuteur = setTimeout(enregistrerNotes, 1500);
});
document.addEventListener("focusout", (e) => { if (e.target.id === "notes-fiche") enregistrerNotes(); });
