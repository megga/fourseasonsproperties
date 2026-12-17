// L'en-tête d'une fiche et les biens d'un site, en JavaScript.
//
// L'en-tête reprend ce que la chaîne Python pose dans la tête d'une fiche avant que
// scripts/myproperties-site-marbella.py ne la reprenne telle quelle :
//   - scripts/myproperties-annonces.py (construis) : le titre « <titre>, <localite> - Four Seasons Properties »,
//     le canonical, la description et les cartes sociales (l'accroche), l'image de partage (la première photo, en
//     adresse absolue) ;
//   - scripts/myproperties-anglais.py : en anglais, le titre, les cartes sociales et la description passent par sa
//     table des traductions (traduis_titre, traduis_chaine) : les paires de l'annonce et de sa clé « en »
//     (paires_du_contenu), puis « <titre>, <localite> » → « <en.titre>, <commune en anglais> » (paires_generees) ;
//   - scripts/myproperties-canonical.py et myproperties-langues.py : le canonical et les liens hreflang.
// La table de Python mêle toutes les chaînes du contenu : le châssis, toutes les annonces, les biens masqués, les
// articles, les pages. Ce module la réduit aux paires de l'annonce, dans le même ordre (la dernière l'emporte : une
// accroche égale à un paragraphe de la description prend la traduction du paragraphe, comme en Python). Une accroche
// égale à une chaîne d'une autre annonce ou du châssis peut s'y traduire autrement : aucune ne l'est dans la donnée
// d'aujourd'hui (tests/rendu-identique.test.mjs, toutes les fiches anglaises).
//
// Aucune dépendance : ce module tourne dans le worker comme dans les scripts Node.

import { BLANCS, ou, propre, strip, vrai } from "./fiche.mjs";

// Les demi-paires de paires_de() : la clé « en » de ces champs ne reprend que la moitié qui se lit.
const DEMI_PAIRES = { photos: 1, details: 1, images: 1, documents: 1, videos: 1 };
const BLANCS_DE_GAUCHE = new RegExp(`^[${BLANCS}]+`, "u");
const BLANCS_DE_DROITE = new RegExp(`[${BLANCS}]+$`, "u");

// paires_de() : les couples (français, anglais) d'un champ et de sa clé « en », de même forme.
function* paires(fr, en, champ) {
  if (en === null || en === undefined) return;
  if (typeof fr === "string") {
    if (typeof en !== "string" || !strip(fr)) return;
    yield [fr, en];
    if (fr.includes(" | ") && en.includes(" | ")) {
      const i = fr.indexOf(" | ");
      const j = en.indexOf(" | ");
      yield [fr.slice(0, i), en.slice(0, j)];
      yield [fr.slice(i + 3), en.slice(j + 3)];
      yield [fr.split(" | ").join(" "), en.split(" | ").join(" ")];
    }
    return;
  }
  if (Array.isArray(fr)) {
    if (!Array.isArray(en) || fr.length !== en.length) return;
    const moitie = propre(DEMI_PAIRES, champ);
    for (let i = 0; i < fr.length; i++) {
      yield* paires(moitie !== undefined && Array.isArray(fr[i]) ? fr[i][moitie] : fr[i], en[i], champ);
    }
    return;
  }
  if (fr && typeof fr === "object" && en && typeof en === "object" && !Array.isArray(en)) {
    for (const [cle, valeur] of Object.entries(fr)) {
      if (cle !== "en" && cle !== "slug") yield* paires(valeur, propre(en, cle), cle);
    }
  }
}

// forme() : le découpage d'une description (« p,t,l3 »).
const forme = (description) => (Array.isArray(description) ? description : [])
  .map((b) => (typeof b === "string" ? "p" : b[0] === "titre" ? "t" : `l${b[1].length}`)).join(",");

/**
 * La table des traductions de Python, réduite à cette annonce : ses paires (paires_du_contenu, sans la description
 * quand l'anglaise a son propre découpage), la dernière l'emportant, puis son titre de fiche (paires_generees).
 */
function traductions(annonce, communes) {
  const table = new Map();
  const en = propre(annonce, "en");
  if (en === undefined || en === null || typeof en !== "object") return table;
  let o = annonce;
  if (forme(propre(annonce, "description")) !== forme(propre(en, "description"))) {
    const { description: _d, ...reste } = annonce;
    o = reste;
  }
  for (const [fr, traduit] of paires(o, en, undefined)) table.set(fr, traduit);
  if (vrai(en) && typeof propre(en, "titre") === "string") {
    table.set(`${annonce.titre}, ${annonce.localite}`, `${en.titre}, ${propre(communes, annonce.localite) ?? annonce.localite}`);
  }
  return table;
}

// traduis_chaine() : la chaîne sans ses blancs de bord, traduite, ses blancs remis ; null sans traduction.
function traduisChaine(table, valeur) {
  const noyau = strip(valeur);
  if (!table.has(noyau)) return null;
  const gauche = (BLANCS_DE_GAUCHE.exec(valeur) || [""])[0];
  const droite = noyau ? (BLANCS_DE_DROITE.exec(valeur) || [""])[0] : "";
  return gauche + table.get(noyau) + droite;
}

// traduis_titre() : « <nom> - <nomClient> », le nom traduit tel quel ; null sinon. Python écrit les deux
// suffixes en dur (SUFFIXES_TITRE de myproperties-anglais.py) ; ici, ils suivent le nom du client.
function traduisTitre(table, valeur, nomClient) {
  if (!valeur) return null;
  for (const suffixe of [` - ${nomClient}`, ` — ${nomClient}`]) {
    if (valeur.endsWith(suffixe)) {
      const nom = valeur.slice(0, -suffixe.length);
      return table.has(nom) ? table.get(nom) + suffixe : null;
    }
  }
  return null;
}

/**
 * L'en-tête d'une fiche : {titre, nom, description, canonique, alternats: {fr, en}, image}. titre est celui de
 * l'onglet (« <titre>, <localite> - <nomClient> ») ; nom, celui des cartes sociales (« <titre>, <localite> »).
 * site : { domaine, nomClient, communes } (communes : le nom anglais d'une commune qui en a un, « Genève » → « Geneva »).
 */
export function tete(annonce, langue, site) {
  let nom = `${annonce.titre}, ${annonce.localite}`;
  let titre = `${nom} - ${site.nomClient}`;
  let description = annonce.accroche;
  if (langue === "en") {
    const table = traductions(annonce, site.communes || {});
    titre = traduisTitre(table, titre, site.nomClient) ?? titre;
    nom = traduisTitre(table, nom, site.nomClient) ?? traduisChaine(table, nom) ?? nom;
    description = traduisTitre(table, description, site.nomClient) ?? traduisChaine(table, description) ?? description;
  }
  const base = `https://${site.domaine}`;
  const alternats = { fr: `${base}/property/${annonce.slug}`, en: `${base}/en/property/${annonce.slug}` };
  return {
    titre,
    nom,
    description,
    canonique: langue === "en" ? alternats.en : alternats.fr,
    alternats,
    image: `${base}/images/${annonce.photos[0][0]}`,
  };
}

/**
 * Les biens qui ont une fiche sur ce site, dans l'ordre de la donnée : biens_du_site() de
 * scripts/myproperties-site-marbella.py. Un site dont localites est null (le site principal) reçoit les annonces
 * qui ne sont d'aucun autre site (la colonne site de D1, siteDe) et garde tout bien avec photos, mandats
 * confidentiels compris (leur fiche reste derrière son mot de passe) ; un autre site garde ses localités, avec
 * photos et hors mandats confidentiels.
 */
export function biensDuSite(annonces, site) {
  const localites = site.localites ?? null;
  return [...annonces].filter((a) => {
    if (!vrai(ou(propre(a, "photos"), []))) return false;
    if (localites === null) return true;
    return localites.includes(a.localite_slug) && !vrai(propre(a, "prive"));
  });
}
