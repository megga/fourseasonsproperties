// Les vidéos d'une annonce (Julien, 12.11.2026 : « si Greg envoie une vidéo
// qui pèse, qu'Alix la range et la transmette dans la meilleure qualité »).
//
//   POST   /api/gestion/annonces/<slug>/videos   {fichier, titre, titre_en}
//                                                ou {lien, titre, titre_en}
//   DELETE /api/gestion/annonces/<slug>/videos   {numero} (1 = la première)
//   PUT    /api/gestion/annonces/<slug>/videos   corps = la vidéo ; ?titre=&titre_en=
//                                                (d'un seul tenant, 100 Mo au plus)
//   POST   /api/gestion/annonces/<slug>/videos/envoi       {type, poids} → {envoi, taille}
//   PUT    /api/gestion/annonces/<slug>/videos/envoi?partie=<n>  corps = la partie n ; en-tête X-Envoi
//   POST   /api/gestion/annonces/<slug>/videos/envoi/fin   {envoi, parties: [{numero, etag}], titre, titre_en}
//   DELETE /api/gestion/annonces/<slug>/videos/envoi       {envoi}
//                                                (depuis la gestion web : une vidéo en parties, 2 Go au plus)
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

import { CHEMIN_DONNEES, CHEMIN_R2, lire, modifierDepot, versJson } from "./depot.mjs";
import { listeR2, trouverAnnonce } from "./annonces.mjs";
import { titreAnglais } from "./pieces.mjs";
import { annoncePublique, auteurDe, json, peutModifier, provenance } from "./serveur.mjs";
import { maintenant, signer, verifierSignature } from "./signature.mjs";

export const MAX_VIDEOS = 10;
export const POIDS_VIDEO = 100 * 1024 * 1024; // d'un seul tenant : comme sur WhatsApp, et la limite d'une requête Pages
// En parties (Greg, 16.12.2026 : un .mov de 219 Mo refusé) : chaque partie reste sous la limite d'une requête Pages.
// R2 veut des parties toutes de la même taille, sauf la dernière, et d'au moins 5 Mio.
export const POIDS_VIDEO_EN_PARTIES = 2 * 1024 * 1024 * 1024;
export const TAILLE_PARTIE = 50 * 1024 * 1024;
const PARTIES_MAX = Math.ceil(POIDS_VIDEO_EN_PARTIES / TAILLE_PARTIE);
const DUREE_ENVOI = 24 * 3600;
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
      if ((annonce.videos || []).some(([v]) => v === ref)) return { statut: 400, erreur: DEJA };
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

/**
 * Une vidéo envoyée en parties depuis la gestion (Greg, 16.12.2026) : au-delà de 100 Mo, une requête ne passe plus chez
 * Cloudflare. L'envoi s'ouvre dans R2 sous « videos/<slug>-video-<hasard>.<ext> », reçoit ses parties l'une après
 * l'autre, puis se termine et s'inscrit par la même voie que le PUT d'un seul tenant ; il peut aussi s'annuler.
 *
 * Le jeton de l'envoi (« envoi ») est signé par la gestion : il porte le bien, le courtier, la clé et l'identifiant de
 * l'envoi R2. Une partie, la fin ou l'annulation n'écrivent donc que sous la clé de ce bien, pour ce courtier, et la fin
 * repasse par inscrire(), qui revérifie les droits sur l'annonce.
 */
const DEJA = "Cette vidéo est déjà sur l'annonce.";
// Une clé à part (comme celle du cadenas) : signé avec config.secret, un jeton d'envoi passerait pour un cookie de session
// (lireSession ne lit que le courtier et l'échéance), et pour 24 h (relecture de sécurité du 16.12.2026).
const cleEnvoi = (config) => "video:" + config.secret;
const FICHIER_ENVOYE = (slug) => new RegExp(`^${slug}-video-[0-9a-f]{6}\\.(mp4|mov|m4v|webm)$`);

async function lireEnvoi(jeton, slug, config, session) {
  const c = await verifierSignature(jeton || "", cleEnvoi(config));
  if (!c || c.g !== "video" || c.s !== slug || c.c !== session.courtier || !(c.exp > maintenant())) return null;
  if (!FICHIER_ENVOYE(slug).test(String(c.f)) || typeof c.u !== "string" || !c.u) return null;
  return { fichier: c.f, cle: `videos/${c.f}`, uploadId: c.u };
}

async function ouvrirEnvoi(request, env, slug, config, session, github) {
  const corps = await request.json().catch(() => null);
  if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);
  const type = String(corps.type || "").split(";")[0].trim().toLowerCase();
  const ext = TYPES_VIDEO[type];
  if (!ext) return json({ erreur: "Format de vidéo refusé : MP4, MOV, M4V ou WebM." }, 415);
  const poids = Number(corps.poids);
  if (!Number.isFinite(poids) || poids <= 0) return json({ erreur: "Vidéo vide." }, 400);
  if (poids > POIDS_VIDEO_EN_PARTIES) return json({ erreur: "La vidéo dépasse 2 Go." }, 413);
  // Les droits avant d'écrire quoi que ce soit : 2 Go ne partent pas pour être refusés à la fin.
  const { textes } = await lire(config, github);
  const { annonce } = trouverAnnonce(JSON.parse(textes[CHEMIN_DONNEES]), slug);
  if (!annonce) return json({ erreur: "Annonce introuvable." }, 404);
  if (!peutModifier(session, annonce)) return json({ erreur: "Cette annonce n'est pas la vôtre." }, 403);
  if ((annonce.videos || []).length >= MAX_VIDEOS) return json({ erreur: `${MAX_VIDEOS} vidéos au plus par annonce.` }, 400);
  const fichier = `${slug}-video-${hasard()}.${ext}`;
  const envoi = await env.PHOTOS.createMultipartUpload(`videos/${fichier}`, { httpMetadata: { contentType: type } });
  const jeton = await signer({ g: "video", s: slug, c: session.courtier, f: fichier, u: envoi.uploadId, exp: maintenant() + DUREE_ENVOI }, cleEnvoi(config));
  return json({ envoi: jeton, taille: TAILLE_PARTIE }, 201);
}

async function recevoirPartie(request, env, slug, config, session) {
  const e = await lireEnvoi(request.headers.get("X-Envoi"), slug, config, session);
  if (!e) return json({ erreur: "Envoi de vidéo refusé." }, 403);
  const numero = Number(new URL(request.url).searchParams.get("partie"));
  if (!Number.isInteger(numero) || numero < 1 || numero > PARTIES_MAX) return json({ erreur: "Partie de vidéo refusée." }, 400);
  const poids = Number(request.headers.get("Content-Length"));
  if (!Number.isFinite(poids) || poids <= 0) return json({ erreur: "Vidéo vide." }, 400);
  if (poids > TAILLE_PARTIE) return json({ erreur: "Partie de vidéo trop grosse." }, 413);
  try {
    const partie = await env.PHOTOS.resumeMultipartUpload(e.cle, e.uploadId).uploadPart(numero, request.body);
    return json({ numero: partie.partNumber, etag: partie.etag });
  } catch (err) {
    console.error("partie de vidéo", e.cle, numero, err.message);
    return json({ erreur: "L'envoi de la vidéo a échoué." }, 502);
  }
}

async function terminerEnvoi(request, env, slug, config, session, github) {
  const corps = await request.json().catch(() => null);
  if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);
  const e = await lireEnvoi(corps.envoi, slug, config, session);
  if (!e) return json({ erreur: "Envoi de vidéo refusé." }, 403);
  const parties = Array.isArray(corps.parties) ? corps.parties : [];
  const valides = parties.length >= 1 && parties.length <= PARTIES_MAX && parties.every((p, i) => p && p.numero === i + 1
    && typeof p.etag === "string" && p.etag.length > 0 && p.etag.length <= 200);
  if (!valides) return json({ erreur: "Parties de vidéo refusées." }, 400);
  // La fin se rejoue sans rien perdre (relecture du 16.12.2026) : une vidéo déjà assemblée ne se réassemble pas, et un
  // échec d'assemblage laisse l'envoi ouvert pour un nouvel essai (R2 ferme les envois oubliés au bout de 7 jours).
  let objet = await env.PHOTOS.head(e.cle);
  if (!objet) {
    try {
      objet = await env.PHOTOS.resumeMultipartUpload(e.cle, e.uploadId).complete(parties.map((p) => ({ partNumber: p.numero, etag: p.etag })));
    } catch (err) {
      console.error("fin de vidéo", e.cle, err.message);
      return json({ erreur: "L'envoi de la vidéo a échoué." }, 502);
    }
  }
  // Des parties ajoutées hors de la gestion ne font pas passer plus que la limite.
  if (!(objet?.size > 0) || objet.size > POIDS_VIDEO_EN_PARTIES) {
    await env.PHOTOS.delete(e.cle).catch(() => {});
    return json({ erreur: "La vidéo dépasse 2 Go." }, 413);
  }
  const r = await inscrire(env, slug, config, session, github, { fichier: e.fichier, titre: corps.titre, titre_en: corps.titre_en });
  if (r.status < 300) return r;
  // Une fin rejouée trouve la vidéo déjà inscrite (sa première réponse s'est perdue) : c'est un succès.
  if ((await r.clone().json().catch(() => ({}))).erreur === DEJA) {
    const { textes } = await lire(config, github);
    const { annonce } = trouverAnnonce(JSON.parse(textes[CHEMIN_DONNEES]), slug);
    if (annonce) return json({ videos: (annonce.videos || []).length, annonce: annoncePublique(annonce) }, 201);
  }
  // Un refus (droits, dix vidéos) retire la vidéo ; une panne passagère (GitHub, conflit) la garde pour un nouvel essai.
  if (r.status < 500 && r.status !== 409) await env.PHOTOS.delete(e.cle).catch(() => {});
  return r;
}

async function annulerEnvoi(request, env, slug, config, session) {
  const corps = await request.json().catch(() => null);
  const e = await lireEnvoi(corps?.envoi, slug, config, session);
  if (!e) return json({ erreur: "Envoi de vidéo refusé." }, 403);
  await env.PHOTOS.resumeMultipartUpload(e.cle, e.uploadId).abort().catch(() => {});
  return json({ annule: true });
}

/** …/videos/envoi (fin = …/videos/envoi/fin) : ouvrir, une partie, terminer, annuler. */
export async function envoiVideoRoute(request, env, slug, fin, config, session, github) {
  if (!env.PHOTOS) return json({ erreur: "Le stockage des fichiers (R2) n'est pas relié à la gestion." }, 503);
  const m = request.method;
  if (fin) return m === "POST" ? terminerEnvoi(request, env, slug, config, session, github) : json({ erreur: "Méthode." }, 405);
  if (m === "POST") return ouvrirEnvoi(request, env, slug, config, session, github);
  if (m === "PUT") return recevoirPartie(request, env, slug, config, session);
  if (m === "DELETE") return annulerEnvoi(request, env, slug, config, session);
  return json({ erreur: "Méthode." }, 405);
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
