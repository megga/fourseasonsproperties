// Ranger les photos d'une annonce : les remettre dans l'ordre, choisir la
// couverture, en retirer. Pour Alix sur WhatsApp (« mets la troisième en
// couverture », « supprime la dernière ») et pour l'application.
//
//   PUT /api/gestion/annonces/<slug>/photos   {avant, photos}
//       avant   les fichiers de l'annonce, dans l'ordre où on les a lus
//       photos  la nouvelle liste : les mêmes fichiers, réordonnés, moins
//               ceux qu'on retire. Aucun ajout ici (POST, cf. actions.mjs).
//
// Si les photos de l'annonce ont changé depuis la lecture (« avant »), rien
// n'est écrit (409) : on ne retire pas une photo qu'on n'a pas vue.
//
// LA COUVERTURE est la première photo : le haut de la fiche et sa vignette
// (« carte », sur le portefeuille). Quand la première change, la carte
// devient la nouvelle première. Les biens d'origine ont une vignette à part
// (« cologny-card.jpg ») : elle cède alors sa place, et sort de la liste R2
// si plus rien ne l'emploie. Une annonce sans photo sort du site.
//
// Un fichier retiré sort de l'annonce et de config/myproperties-photos-r2.txt,
// mais reste dans R2 : annuler le commit rétablit tout (effacer un bien, lui,
// efface ses fichiers de R2). Les phrases anglaises des facettes sont recalculées, une
// annonce pouvant sortir du site ou y revenir.
//
// Importé par gestion/actions.mjs, jamais servi.

import { CHEMIN_DONNEES, CHEMIN_R2, modifierDepot, versJson } from "./depot.mjs";
import { listeR2, resumesAnglais, trouverAnnonce } from "./annonces.mjs";
import { annoncePublique, auteurDe, json, peutModifier, provenance } from "./serveur.mjs";

const estListe = (v) => Array.isArray(v) && v.every((f) => typeof f === "string");

/**
 * Applique la nouvelle liste à l'annonce, en place. Rend {erreur} ou
 * {retirees, liberes} : les photos retirées, et les fichiers que plus rien
 * n'emploie dans la donnée (à sortir de la liste R2).
 */
export function ordonnerPhotos(donnees, annonce, liste) {
  if (!estListe(liste)) return { erreur: "La liste des photos est illisible." };
  const actuelles = (annonce.photos || []).map(([f]) => f);
  if (new Set(liste).size !== liste.length) return { erreur: "Une photo apparaît deux fois." };
  const inconnue = liste.find((f) => !actuelles.includes(f));
  if (inconnue) return { erreur: `Photo inconnue sur cette annonce : ${inconnue}.` };

  const en = (annonce.en = annonce.en || {});
  const legendesEn = en.photos || [];
  const rang = new Map(actuelles.map((f, i) => [f, i]));
  const couvertureAvant = actuelles[0] || "";
  const carteAvant = annonce.carte || "";
  annonce.photos = liste.map((f) => annonce.photos[rang.get(f)]);
  en.photos = liste.map((f) => legendesEn[rang.get(f)] ?? annonce.photos[liste.indexOf(f)][1]);

  const retirees = actuelles.filter((f) => !liste.includes(f));
  const candidats = [...retirees];
  const couverture = liste[0] || "";
  if (couverture !== couvertureAvant || retirees.includes(carteAvant)) {
    annonce.carte = couverture;
    if (carteAvant && carteAvant !== couverture && !actuelles.includes(carteAvant)) candidats.push(carteAvant);
  }
  resumesAnglais(donnees);

  const employes = new Set([...donnees.annonces, ...(donnees.masquees || [])].flatMap((a) => [...(a.photos || []).map(([f]) => f), a.carte].filter(Boolean)));
  return { retirees, liberes: candidats.filter((f) => !employes.has(f)) };
}

/** PUT /api/gestion/annonces/<slug>/photos */
export async function rangerRoute(request, slug, config, session, github) {
  let corps;
  try {
    corps = await request.json();
  } catch {
    return json({ erreur: "Requête illisible." }, 400);
  }
  if (!estListe(corps?.avant) || !estListe(corps?.photos)) {
    return json({ erreur: "Il faut les photos lues (avant) et la nouvelle liste (photos)." }, 400);
  }
  let annonce;
  let masquee;
  let bilan;
  const r = await modifierDepot(config, github, {
    fichiers: [CHEMIN_DONNEES, CHEMIN_R2],
    modifier: (textes) => {
      const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
      ({ annonce, masquee } = trouverAnnonce(donnees, slug));
      if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
      if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
      const actuelles = (annonce.photos || []).map(([f]) => f);
      if (actuelles.join("\n") !== corps.avant.join("\n")) {
        return { statut: 409, erreur: "Les photos de l'annonce ont changé entre-temps : relisez-les." };
      }
      if (actuelles.join("\n") === corps.photos.join("\n")) return { statut: 400, erreur: "Rien à changer." };
      bilan = ordonnerPhotos(donnees, annonce, corps.photos);
      if (bilan.erreur) return { statut: 400, erreur: bilan.erreur };
      const quoi = bilan.retirees.length
        ? `${bilan.retirees.length} photo${bilan.retirees.length > 1 ? "s" : ""} retirée${bilan.retirees.length > 1 ? "s" : ""}`
        : actuelles[0] !== corps.photos[0] ? "Nouvelle couverture" : "Photos remises en ordre";
      return {
        auteur: auteurDe(donnees, session),
        fichiers: { [CHEMIN_DONNEES]: versJson(donnees), [CHEMIN_R2]: listeR2(textes[CHEMIN_R2], [], bilan.liberes) },
        message: `${quoi} sur l'annonce ${slug} ${provenance(session)}`,
      };
    },
  });
  if (r.erreur) return json({ erreur: r.erreur }, r.statut);
  return json({
    sha: r.sha,
    photos: annonce.photos.length,
    retirees: bilan.retirees,
    enLigne: annonce.photos.length > 0 && !masquee,
    annonce: { ...annoncePublique(annonce), ...(masquee ? { masquee: true } : {}) },
  });
}

// ─── Les légendes ───────────────────────────────────────────────
//
//   PUT /api/gestion/annonces/<slug>/legendes   {legendes: {<fichier>: <légende>}}
//
// Greg écrit la légende en français (nouvelle gestion, 19.11.2026) ; l'anglais se fabrique ici, comme les textes
// (traduction.mjs) : les légendes changées partent ensemble, en une liste, pour garder leur nombre et leur ordre.
// Une légende vidée reprend celle d'origine : « <titre>, photo <n> ».

const LEGENDE = 200;
const propreLegende = (v) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, LEGENDE);

export async function legendesRoute(request, env, slug, config, session, github, traduire) {
  const corps = await request.json().catch(() => null);
  // Le français à traduire (legendes), l'anglais tel quel (legendesEn, la fiche bilingue, 10.12.2026), ou les deux.
  const objet = (v) => v && typeof v === "object" && !Array.isArray(v) && Object.values(v).every((x) => typeof x === "string");
  const recues = corps?.legendes ?? {};
  const recuesEn = corps?.legendesEn ?? {};
  if (!objet(recues) || !objet(recuesEn) || !Object.keys({ ...recues, ...recuesEn }).length) {
    return json({ erreur: "Il faut les légendes : {fichier: légende}." }, 400);
  }
  let annonce;
  const r = await modifierDepot(config, github, {
    fichiers: [CHEMIN_DONNEES],
    modifier: async (textes) => {
      const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
      annonce = [...donnees.annonces, ...(donnees.masquees || [])].find((a) => a.slug === slug);
      if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
      if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
      const photos = annonce.photos || [];
      const inconnue = Object.keys({ ...recues, ...recuesEn }).find((f) => !photos.some(([p]) => p === f));
      if (inconnue) return { statut: 400, erreur: `Photo inconnue sur cette annonce : ${inconnue}.` };
      const en = (annonce.en = annonce.en || {});
      en.photos = photos.map(([, l], i) => (en.photos || [])[i] ?? l);
      const changees = [];
      const anglaisDonnes = [];
      photos.forEach(([f, avant], i) => {
        // Une légende anglaise vide reprend celle par défaut ; donnée, elle n'est jamais retraduite.
        const enDonne = f in recuesEn ? propreLegende(recuesEn[f]) || `${en.titre || annonce.titre}, photo ${i + 1}` : null;
        if (enDonne != null && enDonne !== en.photos[i]) anglaisDonnes.push({ i, en: enDonne });
        if (!(f in recues)) return;
        const fr = propreLegende(recues[f]) || `${annonce.titre}, photo ${i + 1}`;
        if (fr !== avant) changees.push({ i, fr, vide: !propreLegende(recues[f]), enDonne });
      });
      if (!changees.length && !anglaisDonnes.length) return { statut: 400, erreur: "Rien à changer." };
      const aTraduire = changees.filter((c) => !c.vide && c.enDonne == null);
      let anglais = [];
      if (aTraduire.length) {
        try {
          const t = await traduire(env, { description: [["liste", aTraduire.map((c) => c.fr)]] });
          anglais = t.description[0][1];
        } catch (e) {
          return { statut: 502, erreur: /non réglée/.test(e.message) ? "La traduction en anglais n'est pas réglée sur ce site : prévenez Julien." : "La traduction en anglais n'a pas abouti. Réessayez dans un instant." };
        }
      }
      for (const c of changees) {
        photos[c.i][1] = c.fr;
        if (c.enDonne == null) en.photos[c.i] = c.vide ? `${en.titre || annonce.titre}, photo ${c.i + 1}` : propreLegende(anglais[aTraduire.indexOf(c)]);
      }
      for (const a of anglaisDonnes) en.photos[a.i] = a.en;
      return {
        auteur: auteurDe(donnees, session),
        fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
        message: `Légendes des photos de l'annonce ${slug} ${provenance(session)}`,
      };
    },
  });
  if (r.erreur) return json({ erreur: r.erreur }, r.statut);
  return json({ sha: r.sha, annonce: annoncePublique(annonce) });
}
