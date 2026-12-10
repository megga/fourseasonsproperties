// Les vidéos d'une annonce (Julien, 12.11.2026 : « si Greg envoie une vidéo
// qui pèse, qu'Alix la range et la transmette dans la meilleure qualité »).
//
//   POST   /api/gestion/annonces/<slug>/videos   {fichier, titre, titre_en}
//                                                ou {lien, titre, titre_en}
//   DELETE /api/gestion/annonces/<slug>/videos   {numero} (1 = la première)
//   PUT    /api/gestion/annonces/<slug>/videos   corps = la vidéo ; ?titre=&titre_en=
//                                                (depuis la gestion web)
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
import { titreAnglais } from "./pieces.mjs";
import { annoncePublique, auteurDe, json, peutModifier, provenance } from "./serveur.mjs";

export const MAX_VIDEOS = 10;
export const POIDS_VIDEO = 100 * 1024 * 1024; // comme sur WhatsApp, et la limite d'une requête Pages
const TYPES_VIDEO = { "video/mp4": "mp4", "video/quicktime": "mov", "video/x-m4v": "m4v", "video/webm": "webm" };
const hasard = () => Array.from(crypto.getRandomValues(new Uint8Array(3)), (o) => o.toString(16).padStart(2, "0")).join("");
const FICHIER = /^[a-z0-9-]+\.(mp4|mov|m4v|webm)$/;

/** Le type d'une vidéo déposée, d'après son nom (toujours posé ici, extension comprise) ; null pour tout autre nom. */
export function typeDeVideo(nom) {
  const m = FICHIER.exec(String(nom ?? ""));
  return m ? Object.keys(TYPES_VIDEO).find((t) => TYPES_VIDEO[t] === m[1]) : null;
}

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

/** Inscrit une vidéo (fichier déjà dans R2, ou lien) dans l'annonce : un commit. */
async function inscrire(env, slug, config, session, github, corps) {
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

/**
 * Une vidéo envoyée depuis la gestion (Julien, 13.11.2026) : en flux dans R2
 * sous « videos/<slug>-video-<hasard>.<ext> », puis inscrite par la même voie
 * que celle d'Alix. Si l'inscription échoue, le fichier est retiré de R2.
 */
async function deposerVideo(request, env, slug, config, session, github) {
  if (!env.PHOTOS) return json({ erreur: "Le stockage des fichiers (R2) n'est pas relié à la gestion." }, 503);
  const type = String(request.headers.get("Content-Type") || "").split(";")[0].trim().toLowerCase();
  const ext = TYPES_VIDEO[type];
  if (!ext) return json({ erreur: "Format de vidéo refusé : MP4, MOV, M4V ou WebM." }, 415);
  const poids = Number(request.headers.get("Content-Length"));
  if (!Number.isFinite(poids) || poids <= 0) return json({ erreur: "Vidéo vide." }, 400);
  if (poids > POIDS_VIDEO) return json({ erreur: "La vidéo dépasse 100 Mo." }, 413);
  const fichier = `${slug}-video-${hasard()}.${ext}`;
  await env.PHOTOS.put(`videos/${fichier}`, request.body, { httpMetadata: { contentType: type } });
  const q = new URL(request.url).searchParams;
  const r = await inscrire(env, slug, config, session, github, { fichier, titre: q.get("titre"), titre_en: q.get("titre_en") });
  if (r.status >= 300) await env.PHOTOS.delete(`videos/${fichier}`).catch(() => {});
  return r;
}

/** Renomme une vidéo { numero, titre?, titreEn? } : le titre anglais donné tel quel, sinon traduit du français
 *  comme celui d'un document (la fiche bilingue, 10.12.2026). */
async function renommer(env, slug, config, session, github, corps, traduire) {
  const titre = corps.titre == null ? null : propre(corps.titre, 120);
  const titreEn = corps.titreEn == null ? null : propre(corps.titreEn, 120);
  if (titre === "" || titreEn === "" || (titre == null && titreEn == null)) return json({ erreur: "Il faut un titre." }, 400);
  const i = Number(corps.numero) - 1;
  let annonce, masquee, sansChangement = false;
  try {
    const r = await modifierDepot(config, github, {
      fichiers: [CHEMIN_DONNEES],
      modifier: async (textes) => {
        const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
        ({ annonce, masquee } = trouverAnnonce(donnees, slug));
        if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
        if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
        const videos = annonce.videos || [];
        if (!Number.isInteger(i) || i < 0 || i >= videos.length) return { statut: 400, erreur: "Pas de vidéo à ce numéro." };
        const enAvant = (annonce.en?.videos || [])[i] ?? videos[i][1];
        const frChange = titre != null && videos[i][1] !== titre;
        if (!frChange && (titreEn == null || titreEn === enAvant)) {
          sansChangement = true;
          return { statut: 200, erreur: "rien" };
        }
        const anglais = titreEn ?? (await titreAnglais(env, titre, traduire));
        if (frChange) videos[i][1] = titre;
        annonce.en = annonce.en || {};
        annonce.en.videos = videos.map(([, t], j) => (annonce.en.videos || [])[j] ?? t);
        annonce.en.videos[i] = anglais;
        return {
          auteur: auteurDe(donnees, session),
          fichiers: { [CHEMIN_DONNEES]: versJson(donnees) },
          message: `Vidéo renommée sur l'annonce ${slug} ${provenance(session)}`,
        };
      },
    });
    const vue = () => ({ ...annoncePublique(annonce), ...(masquee ? { masquee: true } : {}) });
    if (sansChangement) return json({ annonce: vue() });
    if (r.erreur) return json({ erreur: r.erreur }, r.statut);
    return json({ sha: r.sha, annonce: vue() });
  } catch (e) {
    if (e.statut) return json({ erreur: e.message }, e.statut);
    throw e;
  }
}

export async function videosRoute(request, env, slug, config, session, github, traduire) {
  // PUT : un fichier vidéo en flux ; en JSON, le renommage d'une vidéo inscrite.
  const enJson = String(request.headers.get("Content-Type") || "").toLowerCase().startsWith("application/json");
  if (request.method === "PUT" && !enJson) return deposerVideo(request, env, slug, config, session, github);
  const corps = await request.json().catch(() => null);
  if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);

  if (request.method === "POST") return inscrire(env, slug, config, session, github, corps);
  if (request.method === "PUT") return renommer(env, slug, config, session, github, corps, traduire);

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
    return json({ sha: r.sha, videos: (annonce.videos || []).length, retiree, annonce: annoncePublique(annonce) });
  }

  return json({ erreur: "Méthode." }, 405);
}
