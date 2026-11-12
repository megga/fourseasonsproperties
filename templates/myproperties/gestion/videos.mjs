// Les vidéos d'une annonce (Julien, 12.11.2026 : « si Greg envoie une vidéo
// qui pèse, qu'Alix la range et la transmette dans la meilleure qualité »).
//
//   POST   /api/gestion/annonces/<slug>/videos   {fichier, titre, titre_en}
//                                                ou {lien, titre, titre_en}
//   DELETE /api/gestion/annonces/<slug>/videos   {numero} (1 = la première)
//
// Un fichier est déposé dans R2 par Alix elle-même, sous « videos/<fichier> »
// (elle y écrit directement, en flux, sans faire passer 100 Mo par ici) ;
// cette route vérifie qu'il y est, puis l'inscrit dans l'annonce et dans
// config/myproperties-photos-r2.txt. Un lien (YouTube, Vimeo, visite
// virtuelle) s'inscrit tel quel. La fiche du bien les montre sous sa fiche
// technique (scripts/myproperties-annonces.py). Comme une photo retirée, une
// vidéo retirée reste dans R2 : annuler le commit rétablit tout.
//
// Importé par gestion/actions.mjs, jamais servi.

import { CHEMIN_DONNEES, CHEMIN_R2, modifierDepot, versJson } from "./depot.mjs";
import { listeR2, trouverAnnonce } from "./annonces.mjs";
import { annoncePublique, auteurDe, json, peutModifier, provenance } from "./serveur.mjs";

export const MAX_VIDEOS = 10;
const FICHIER = /^[a-z0-9-]+\.(mp4|mov|m4v|webm)$/;

const propre = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);

/** Un lien de vidéo acceptable : https, sans identifiants. */
export function lienVideo(texte) {
  try {
    const u = new URL(String(texte || "").trim());
    return u.protocol === "https:" && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}

/** Inscrit une vidéo dans l'annonce, en place. */
export function ajouterVideo(annonce, ref, titre, titreEn) {
  const fr = propre(titre, 120) || "Vidéo";
  const anglais = propre(titreEn, 120) || (fr === "Vidéo" ? "Video" : fr);
  annonce.videos = [...(annonce.videos || []), [ref, fr]];
  annonce.en = annonce.en || {};
  annonce.en.videos = [...(annonce.en.videos || []), anglais];
}

/** Retire la vidéo n (1 = la première) ; rend sa référence, ou null. */
export function retirerVideo(annonce, n) {
  const i = Number(n) - 1;
  if (!Number.isInteger(i) || i < 0 || i >= (annonce.videos || []).length) return null;
  const [ref] = annonce.videos[i];
  annonce.videos = annonce.videos.filter((_, j) => j !== i);
  if (annonce.en?.videos) annonce.en.videos = annonce.en.videos.filter((_, j) => j !== i);
  if (!annonce.videos.length) {
    delete annonce.videos;
    if (annonce.en) delete annonce.en.videos;
  }
  return ref;
}

export async function videosRoute(request, env, slug, config, session, github) {
  const corps = await request.json().catch(() => null);
  if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);

  if (request.method === "POST") {
    let ref = null;
    let cleR2 = null;
    if (corps.fichier != null) {
      const f = String(corps.fichier);
      if (!FICHIER.test(f) || !f.startsWith(`${slug}-`)) return json({ erreur: "Nom de fichier vidéo refusé." }, 400);
      if (!env.PHOTOS) return json({ erreur: "Le stockage des fichiers (R2) n'est pas relié à la gestion." }, 503);
      if (!(await env.PHOTOS.head(`videos/${f}`))) return json({ erreur: "La vidéo n'est pas dans le stockage." }, 400);
      ref = f;
      cleR2 = `videos/${f}`;
    } else {
      ref = lienVideo(corps.lien);
      if (!ref) return json({ erreur: "Il faut un fichier ou un lien https." }, 400);
    }
    let annonce;
    const r = await modifierDepot(config, github, {
      fichiers: [CHEMIN_DONNEES, CHEMIN_R2],
      modifier: (textes) => {
        const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
        ({ annonce } = trouverAnnonce(donnees, slug));
        if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
        if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
        if ((annonce.videos || []).length >= MAX_VIDEOS) return { statut: 400, erreur: `${MAX_VIDEOS} vidéos au plus par annonce.` };
        if ((annonce.videos || []).some(([v]) => v === ref)) return { statut: 400, erreur: "Cette vidéo est déjà sur l'annonce." };
        ajouterVideo(annonce, ref, corps.titre, corps.titre_en);
        return {
          auteur: auteurDe(donnees, session),
          fichiers: { [CHEMIN_DONNEES]: versJson(donnees), ...(cleR2 ? { [CHEMIN_R2]: listeR2(textes[CHEMIN_R2], [cleR2]) } : {}) },
          message: `Vidéo ajoutée à l'annonce ${slug} ${provenance(session)}`,
        };
      },
    });
    if (r.erreur) return json({ erreur: r.erreur }, r.statut);
    return json({ sha: r.sha, videos: annonce.videos.length, annonce: annoncePublique(annonce) }, 201);
  }

  if (request.method === "DELETE") {
    let annonce;
    let retiree;
    const r = await modifierDepot(config, github, {
      fichiers: [CHEMIN_DONNEES, CHEMIN_R2],
      modifier: (textes) => {
        const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
        ({ annonce } = trouverAnnonce(donnees, slug));
        if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
        if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
        retiree = retirerVideo(annonce, corps.numero);
        if (!retiree) return { statut: 400, erreur: "Pas de vidéo à ce numéro." };
        const fichier = lienVideo(retiree) ? null : `videos/${retiree}`;
        return {
          auteur: auteurDe(donnees, session),
          fichiers: { [CHEMIN_DONNEES]: versJson(donnees), ...(fichier ? { [CHEMIN_R2]: listeR2(textes[CHEMIN_R2], [], [fichier]) } : {}) },
          message: `Vidéo retirée de l'annonce ${slug} ${provenance(session)}`,
        };
      },
    });
    if (r.erreur) return json({ erreur: r.erreur }, r.statut);
    return json({ sha: r.sha, videos: (annonce.videos || []).length, retiree });
  }

  return json({ erreur: "Méthode." }, 405);
}
