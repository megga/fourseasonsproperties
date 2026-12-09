// Les brouillons (Greg, 09.12.2026 : une fiche à retaper après une fausse manœuvre ou une batterie à plat). La saisie
// en cours d'un contact ou d'une annonce est gardée dans ce navigateur seulement (localStorage), par compte et par
// fiche : une seconde après chaque saisie, toutes les 30 secondes et quand la page se cache. Rien ne part au serveur
// avant « Enregistrer ».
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
  let actuel = null, attente;
  function ecrire() {
    clearTimeout(attente);
    if (!actuel || !actuel.sale) return;
    const v = actuel.lire();
    if (!v) return;
    const base = {}, val = {};
    for (const k of Object.keys(v)) if (!pareil(v[k], actuel.base[k])) { base[k] = actuel.base[k] ?? null; val[k] = v[k]; }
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
    suivre(id, lire, poser) {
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
      actuel = { id, lire, base, sale: repris };
      if (repris) ecrire(); else oter(cle(id));
      return repris;
    },
    /** Une saisie : gardée une seconde plus tard. */
    marquer() { if (!actuel) return; actuel.sale = true; clearTimeout(attente); attente = setTimeout(ecrire, 1000); },
    /** Enregistré ou abandonné : le brouillon de la fiche disparaît. */
    effacer(id) { oter(cle(id)); if (actuel?.id === id) { clearTimeout(attente); actuel = null; } },
    abandonner() { if (actuel) this.effacer(actuel.id); },
    /** La fenêtre se ferme sans abandon (clic à côté, Échap) : la dernière saisie reste gardée. */
    lacher() { ecrire(); actuel = null; },
    toutEffacer() { clearTimeout(attente); actuel = null; cles().forEach(oter); },
  };
})();

// Un contact : ses champs (« champ:r-nom ») et ses choix (« rech:delai »), « Plus de critères » à part.
function lireContact() {
  if (!$("#voile #r-nom")) return null;
  const v = {};
  $("#voile").querySelectorAll("input[id], textarea[id]").forEach((e) => { v["champ:" + e.id] = e.value; });
  for (const [k, x] of Object.entries(S.rech)) if (k !== "plus") v["rech:" + k] = Array.isArray(x) ? [...x] : x;
  return v;
}
function poserContact(k, v) {
  if (k.startsWith("champ:")) {
    const e = $("#voile #" + CSS.escape(k.slice(6)));
    if (!e || typeof v !== "string") return false;
    e.value = v;
    if (e.tagName === "TEXTAREA") ajuster(e);
    return true;
  }
  const r = k.slice(5);
  if (!k.startsWith("rech:") || !(r in S.rech) || r === "plus" || Array.isArray(S.rech[r]) !== Array.isArray(v)) return false;
  S.rech[r] = Array.isArray(v) ? [...v] : v;
  $("#voile").querySelectorAll(`[data-k="${CSS.escape(r)}"]`).forEach((el) => {
    const o = el.dataset.v;
    el.setAttribute("aria-pressed", Array.isArray(v) ? v.includes(o) : v === (o === "oui" ? true : o === "non" ? false : o));
  });
  return true;
}
function reprendreContact(id) { if (BROUILLON.suivre(id, lireContact, poserContact)) renovation(); }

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
function reprendreAnnonce(id) { if (BROUILLON.suivre(id, lireAnnonce, poserAnnonce)) { S.sale = true; ouvrirForm(true); } }

{
  const avant = { ...A };
  Object.assign(A, {
    "recherche-form": (v, el, e) => { avant["recherche-form"](v, el, e); reprendreContact("contact:" + (v || "nouveau")); },
    creer: () => { avant.creer(); reprendreAnnonce("annonce:nouvelle"); },
    modifier: () => { avant.modifier(); reprendreAnnonce("annonce:" + S.bien); },
    // « Annuler » d'un clic (pas Échap ni un clic à côté) : abandon voulu. Une annonce modifiée passe par « Abandonner ».
    "annuler-fen": (v, el, e) => { if (el && !enCours && !(S.form && S.sale)) BROUILLON.abandonner(); avant["annuler-fen"](v, el, e); },
    abandonner: (v, el, e) => { BROUILLON.abandonner(); avant.abandonner(v, el, e); },
    "deconnexion-ok": (v, el, e) => { BROUILLON.toutEffacer(); avant["deconnexion-ok"](v, el, e); },
  });
}
// Seule une vraie saisie compte : un champ, ou un choix de valeur (pas un onglet ni « Plus de critères »).
const CHOIX_SAISIE = '[data-a="r-choix"], [data-a="r-multi"], [data-a="f-choix"], [data-a="f-site"], [data-a="choisir-lieu"], [data-a="choisir-npa"]';
["input", "change"].forEach((t) => document.addEventListener(t, (e) => { if (e.target.closest?.("#voile")) BROUILLON.marquer(); }));
document.addEventListener("click", (e) => { if (e.target.closest?.("#voile") && e.target.closest(CHOIX_SAISIE)) BROUILLON.marquer(); });
