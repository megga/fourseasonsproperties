// Les pièces internes d'un bien (Greg, 10.12.2026, validé par Julien) : tout document déposé dans le panneau
// Documents de la gestion (PDF, photo, vidéo, Word, Excel, PowerPoint) arrive ici, hors du site. Greg le passe sur le
// site d'un geste (« publier »), ou y ramène un document du site (« interne »).
//
//   POST   /api/gestion/annonces/<slug>/pieces?nom=<nom d'origine>   corps = les octets d'UN fichier → 201 {piece, pieces}
//   GET    /api/gestion/annonces/<slug>/pieces/<fichier>             le fichier (?telecharger=1 : toujours en pièce jointe)
//   PUT    /api/gestion/annonces/<slug>/pieces/<fichier>             {titre} → {pieces}
//   DELETE /api/gestion/annonces/<slug>/pieces/<fichier>             → {pieces} ; l'objet R2 est effacé
//   POST   /api/gestion/annonces/<slug>/pieces/<fichier>/publier     → {sha, annonce, pieces} : sur le site
//   POST   /api/gestion/annonces/<slug>/documents/<numero>/interne   → {sha, annonce, pieces} : retiré du site, gardé ici
//
// Une pièce interne : ses octets dans R2 sous « interne/<slug>/<fichier> » (le worker des sites refuse tout nom avec
// « / » : jamais servie au public), sa ligne dans le coffre chiffré des clients (gestion/clients.mjs,
// biens[<slug>].pieces). Jamais dans config/, aucun commit, et son titre n'apparaît dans aucun message de commit ni
// journal. Alix ne les voit pas : pour elle, ces routes n'existent pas.
//
// Le type se reconnaît aux octets (gestion/annonces.mjs, typeDocument) ; le nom rangé commence par le slug du bien et
// finit par l'extension du type, si bien qu'un document publié garde son nom, et le worker des sites le rattache à son
// bien (_worker.js, biensDuFichier).
//
// Importé par gestion/actions.mjs, jamais servi.

import { CHEMIN_DONNEES, CHEMIN_R2, lire, modifierDepot, versJson } from "./depot.mjs";
import {
  MAX_DOCUMENTS, POIDS_DOCUMENT, TYPES_DOCUMENT, ajouterDocument, listeR2, nomDocument, surLeSite,
  titreDuNom, trouverAnnonce, typeDocument, typeDuFichier,
} from "./annonces.mjs";
import { retirerDocument } from "./documents.mjs";
import { annoncePublique, auteurDe, json, peutModifier, provenance } from "./serveur.mjs";
import { clePiece, clesPiece, lireClients, modifierClients, piecesVues } from "./clients.mjs";

export const MAX_PIECES = 50;
const FICHIER = /^[a-z0-9-]{1,200}\.[a-z0-9]{2,5}$/;
const ROUTE = /^\/annonces\/([a-z0-9-]+)\/(?:pieces(?:\/([^/]+?)(\/publier)?)?|documents\/(\d{1,3})\/interne)$/;

const MESSAGES = {
  type: "Ce type de fichier n'est pas accepté.",
  poids: `Fichier trop lourd : ${Math.round(POIDS_DOCUMENT / 1048576)} Mo au plus.`,
  video: `Une vidéo de plus de ${Math.round(POIDS_DOCUMENT / 1048576)} Mo va dans le panneau Vidéos.`,
  nombre: `${MAX_PIECES} documents internes au plus par bien.`,
  publierVideo: "Une vidéo va sur le site par le panneau Vidéos.",
};

export const relevantDesPieces = (route) => ROUTE.test(route);

/** Une erreur qui arrête un geste et devient la réponse. */
const arret = (statut, erreur) => Object.assign(new Error(erreur), { statut });

const propreTitre = (v) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, 120).trim();

export async function piecesRoute(request, env, route, config, session, github, traduire) {
  // Alix ne voit pas les pièces internes.
  if (session.via === "alix") return json({ erreur: "Introuvable." }, 404);
  if (!env.PHOTOS) return json({ erreur: "Le stockage des fichiers (R2) n'est pas relié à la gestion." }, 503);
  const [, slug, brut, publier, numero] = ROUTE.exec(route);
  let fichier = null;
  if (brut != null) {
    try { fichier = decodeURIComponent(brut); } catch { fichier = ""; }
    if (!FICHIER.test(fichier)) return json({ erreur: "Document introuvable." }, 404);
  }
  try {
    const methode = request.method;
    if (numero && methode === "POST") return await versInterne(env, slug, Number(numero), config, session, github);
    // Le bien, et les droits sur lui, avant tout le reste.
    const { textes } = await lire(config, github);
    const { annonce } = trouverAnnonce(JSON.parse(textes[CHEMIN_DONNEES]), slug);
    if (!annonce) return json({ erreur: "Annonce introuvable." }, 404);
    if (!peutModifier(session, annonce)) return json({ erreur: "Cette annonce n'est pas la vôtre." }, 403);

    if (!fichier && methode === "POST") return await deposer(request, env, annonce);
    if (!fichier) return json({ erreur: "Introuvable." }, 404);
    if (publier && methode === "POST") return await versLeSite(env, slug, fichier, config, session, github, traduire);
    if (publier) return json({ erreur: "Introuvable." }, 404);
    if (methode === "GET") return await servir(request, env, slug, fichier);
    if (methode === "PUT") {
      const corps = await request.json().catch(() => null);
      const titre = propreTitre(corps?.titre);
      if (!titre) return json({ erreur: "Il faut un titre." }, 400);
      const pieces = await modifierClients(env, (prive) => {
        const p = (prive.biens[slug]?.pieces || []).find((x) => x.fichier === fichier);
        if (!p) throw arret(404, "Document introuvable.");
        p.titre = titre;
        return prive.biens[slug].pieces;
      });
      return json({ pieces: piecesVues({ pieces }) });
    }
    if (methode === "DELETE") {
      const pieces = await modifierClients(env, (prive) => {
        const b = prive.biens[slug];
        if (!(b?.pieces || []).some((x) => x.fichier === fichier)) throw arret(404, "Document introuvable.");
        b.pieces = b.pieces.filter((x) => x.fichier !== fichier);
        return b.pieces;
      });
      // Retiré du coffre d'abord : un objet qui ne s'efface pas n'est plus montré, et l'effacement du bien le reprendra.
      await Promise.all(clesPiece(slug, fichier).map((c) => env.PHOTOS.delete(c))).catch((e) => console.error("pièce non effacée", slug, e.message));
      return json({ pieces: piecesVues({ pieces }) });
    }
    return json({ erreur: "Méthode." }, 405);
  } catch (e) {
    if (e.statut) return json({ erreur: e.message }, e.statut);
    throw e;
  }
}

// ─── Déposer ────────────────────────────────────────────────────

/** Le corps lu en flux, jamais plus de `max` octets gardés : { octets, debut, trop }. Au-delà, on ne garde que le
 *  début, de quoi reconnaître le type (une vidéo trop lourde a son propre message). */
async function lireCorps(request, max) {
  if (!request.body) return { octets: new Uint8Array(0), debut: new Uint8Array(0), trop: false };
  const lecteur = request.body.getReader();
  const morceaux = [];
  let total = 0;
  let debut = null;
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    const m = value instanceof Uint8Array ? value : new Uint8Array(value);
    if (!debut || debut.length < 64) debut = debut ? concat([debut, m]).slice(0, 64) : m.slice(0, 64);
    total += m.length;
    if (total > max) {
      await lecteur.cancel().catch(() => {});
      return { octets: null, debut, trop: true };
    }
    morceaux.push(m);
  }
  const octets = concat(morceaux);
  return { octets, debut: octets.slice(0, 64), trop: false };
}

function concat(morceaux) {
  const sortie = new Uint8Array(morceaux.reduce((n, m) => n + m.length, 0));
  let i = 0;
  for (const m of morceaux) { sortie.set(m, i); i += m.length; }
  return sortie;
}

async function deposer(request, env, annonce) {
  const slug = annonce.slug;
  const nom = new URL(request.url).searchParams.get("nom") || "";
  // Annoncé trop lourd : on ne lit que le début.
  const longueur = Number(request.headers.get("Content-Length") || 0);
  const { octets, debut, trop } = await lireCorps(request, longueur > POIDS_DOCUMENT ? 64 : POIDS_DOCUMENT);
  if (!trop && !octets.length) return json({ erreur: "Fichier vide." }, 400);
  const type = typeDocument(debut || new Uint8Array(0), nom);
  if (!type) return json({ erreur: MESSAGES.type }, 415);
  if (trop) return json({ erreur: TYPES_DOCUMENT[type].genre === "Vidéo" ? MESSAGES.video : MESSAGES.poids }, 413);
  if (((await lireClients(env)).biens[slug]?.pieces || []).length >= MAX_PIECES) return json({ erreur: MESSAGES.nombre }, 400);

  // Les octets d'abord, sous un nom neuf ; si l'inscription échoue, ils sont retirés.
  const fichier = nomDocument(annonce, nom, TYPES_DOCUMENT[type].ext);
  const cle = clePiece(slug, fichier);
  await env.PHOTOS.put(cle, octets, { httpMetadata: { contentType: type } });
  const piece = { fichier, titre: titreDuNom(nom), type, poids: octets.length, date: new Date().toISOString() };
  let pieces;
  try {
    pieces = await modifierClients(env, (prive) => {
      const b = (prive.biens[slug] = prive.biens[slug] || {});
      b.pieces = b.pieces || [];
      if (b.pieces.length >= MAX_PIECES) throw arret(400, MESSAGES.nombre);
      b.pieces.push(piece);
      return b.pieces;
    });
  } catch (e) {
    await env.PHOTOS.delete(cle).catch(() => {});
    throw e;
  }
  const [vue] = piecesVues({ pieces: [piece] });
  return json({ piece: vue, pieces: piecesVues({ pieces }) }, 201);
}

// ─── Servir ─────────────────────────────────────────────────────

/** « inline » ou « attachment », avec le nom : le titre et l'extension, en ASCII et en UTF-8. */
export function disposition(mode, titre, ext) {
  const nom = `${String(titre || "Document").replace(/[\r\n"\\/]/g, " ").trim() || "Document"}.${ext}`;
  const ascii = nom.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^\x20-\x7e]/g, "_");
  return `${mode}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(nom)}`;
}

async function trouverObjet(env, slug, fichier, options) {
  for (const cle of clesPiece(slug, fichier)) {
    const o = await env.PHOTOS.get(cle, options);
    if (o) return { objet: o, cle };
  }
  return { objet: null, cle: null };
}

async function servir(request, env, slug, fichier) {
  const piece = ((await lireClients(env)).biens[slug]?.pieces || []).find((p) => p.fichier === fichier);
  if (!piece) return json({ erreur: "Document introuvable." }, 404);
  const video = TYPES_DOCUMENT[piece.type]?.genre === "Vidéo";
  const morceau = video && request.headers.has("Range");
  const { objet } = await trouverObjet(env, slug, fichier, morceau ? { range: request.headers } : undefined);
  if (!objet) return json({ erreur: "Document introuvable." }, 404);
  const telecharger = new URL(request.url).searchParams.get("telecharger") === "1";
  const entetes = new Headers({
    "Content-Type": piece.type,
    "X-Content-Type-Options": "nosniff",
    "Cache-Control": "private",
    // PDF, photo et vidéo s'ouvrent dans la page ; Word, Excel et PowerPoint se téléchargent.
    "Content-Disposition": disposition(!telecharger && ["PDF", "Photo", "Vidéo"].includes(TYPES_DOCUMENT[piece.type]?.genre) ? "inline" : "attachment", piece.titre, TYPES_DOCUMENT[piece.type]?.ext || "bin"),
  });
  if (!video) return new Response(objet.body, { headers: entetes });
  // Une vidéo, par morceaux : on avance dans la lecture (comme les vidéos des sites, _worker.js).
  entetes.set("Accept-Ranges", "bytes");
  if (morceau && objet.range && objet.range.length !== undefined) {
    const d = objet.range.offset ?? 0;
    entetes.set("Content-Range", `bytes ${d}-${d + objet.range.length - 1}/${objet.size}`);
    entetes.set("Content-Length", String(objet.range.length));
    return new Response(objet.body, { status: 206, headers: entetes });
  }
  entetes.set("Content-Length", String(objet.size));
  return new Response(objet.body, { headers: entetes });
}

// ─── Publier, et l'inverse ──────────────────────────────────────

const octetsDe = async (objet) => new Uint8Array(await new Response(objet.body).arrayBuffer());

/** Le titre anglais d'un document, traduit comme les légendes des photos (gestion/photos.mjs). */
export async function titreAnglais(env, titre, traduire) {
  try {
    const t = await traduire(env, { description: [["liste", [titre]]] });
    return propreTitre(t.description[0][1][0]) || titre;
  } catch (e) {
    throw arret(502, /non réglée/.test(e.message) ? "La traduction en anglais n'est pas réglée sur ce site : prévenez Julien." : "La traduction en anglais n'a pas abouti. Réessayez dans un instant.");
  }
}

async function versLeSite(env, slug, fichier, config, session, github, traduire) {
  const piece = ((await lireClients(env)).biens[slug]?.pieces || []).find((p) => p.fichier === fichier);
  if (!piece) return json({ erreur: "Document introuvable." }, 404);
  if (!surLeSite(piece.type)) return json({ erreur: MESSAGES.publierVideo }, 400);
  const { objet, cle: ancienne } = await trouverObjet(env, slug, fichier);
  if (!objet) return json({ erreur: "Document introuvable." }, 404);
  const titreEn = await titreAnglais(env, piece.titre, traduire);

  // Copié sous documents/ avant le commit ; retiré si le commit échoue.
  const publique = `documents/${fichier}`;
  await env.PHOTOS.put(publique, await octetsDe(objet), { httpMetadata: { contentType: piece.type } });
  let annonce, masquee;
  const r = await modifierDepot(config, github, {
    fichiers: [CHEMIN_DONNEES, CHEMIN_R2],
    modifier: (textes) => {
      const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
      ({ annonce, masquee } = trouverAnnonce(donnees, slug));
      if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
      if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
      if ((annonce.documents || []).length >= MAX_DOCUMENTS) return { statut: 400, erreur: `${MAX_DOCUMENTS} documents au plus par annonce.` };
      if ((annonce.documents || []).some(([f]) => f === fichier)) return { statut: 400, erreur: "Ce document est déjà sur le site." };
      ajouterDocument(annonce, fichier, piece.titre, titreEn);
      return {
        auteur: auteurDe(donnees, session),
        fichiers: { [CHEMIN_DONNEES]: versJson(donnees), [CHEMIN_R2]: listeR2(textes[CHEMIN_R2], [publique]) },
        // Jamais le titre : il était interne jusqu'ici.
        message: `Document mis sur le site de l'annonce ${slug} ${provenance(session)}`,
      };
    },
  });
  if (r.erreur) {
    await env.PHOTOS.delete(publique).catch(() => {});
    return json({ erreur: r.erreur }, r.statut);
  }
  // Publié : il sort du coffre, puis l'ancien objet s'efface. Un échec ici laisse la pièce en double, noté.
  let pieces = [];
  try {
    pieces = await modifierClients(env, (prive) => {
      const b = prive.biens[slug];
      if (b?.pieces) b.pieces = b.pieces.filter((p) => p.fichier !== fichier);
      return b?.pieces || [];
    });
    await env.PHOTOS.delete(ancienne);
  } catch (e) {
    console.error("pièce publiée restée interne", slug, e.message);
    pieces = (await lireClients(env).catch(() => ({ biens: {} }))).biens[slug]?.pieces || [];
  }
  return json({ sha: r.sha, annonce: { ...annoncePublique(annonce), ...(masquee ? { masquee: true } : {}) }, pieces: piecesVues({ pieces }) });
}

async function versInterne(env, slug, numero, config, session, github) {
  // Le document visé, lu une première fois : ses octets passent sous interne/ avant le commit.
  const { textes } = await lire(config, github);
  const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
  const { annonce: lue } = trouverAnnonce(donnees, slug);
  if (!lue) return json({ erreur: "Annonce introuvable." }, 404);
  if (!peutModifier(session, lue)) return json({ erreur: "Cette annonce n'est pas la vôtre." }, 403);
  const doc = (lue.documents || [])[numero - 1];
  if (!doc) return json({ erreur: "Pas de document à ce numéro." }, 400);
  const [fichier, titre] = doc;
  if (((await lireClients(env)).biens[slug]?.pieces || []).length >= MAX_PIECES) return json({ erreur: MESSAGES.nombre }, 400);
  const objet = await env.PHOTOS.get(`documents/${fichier}`);
  if (!objet) return json({ erreur: "Ce document n'est pas dans le stockage." }, 409);
  const octets = await octetsDe(objet);
  // Le type d'après les octets ; à défaut (un ancien document), d'après son extension.
  const type = typeDocument(octets.slice(0, 64), fichier) || typeDuFichier(fichier);
  if (!type) return json({ erreur: MESSAGES.type }, 415);
  const interne = clePiece(slug, fichier);
  await env.PHOTOS.put(interne, octets, { httpMetadata: { contentType: type } });

  let annonce, masquee, employe;
  const r = await modifierDepot(config, github, {
    fichiers: [CHEMIN_DONNEES, CHEMIN_R2],
    modifier: (t) => {
      const d = JSON.parse(t[CHEMIN_DONNEES]);
      ({ annonce, masquee } = trouverAnnonce(d, slug));
      if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
      if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
      // Le même document, au même numéro : sinon la liste a changé entre-temps.
      if ((annonce.documents || [])[numero - 1]?.[0] !== fichier) return { statut: 409, erreur: "Les documents ont changé entre-temps. Rechargez la page." };
      retirerDocument(annonce, numero);
      // Un même fichier partagé par une autre annonce reste sur le site pour elle.
      employe = [...d.annonces, ...(d.masquees || [])].some((a) => (a.documents || []).some(([f]) => f === fichier));
      return {
        auteur: auteurDe(d, session),
        fichiers: { [CHEMIN_DONNEES]: versJson(d), ...(employe ? {} : { [CHEMIN_R2]: listeR2(t[CHEMIN_R2], [], [`documents/${fichier}`]) }) },
        message: `Document retiré du site de l'annonce ${slug}, gardé en interne, ${provenance(session)}`,
      };
    },
  });
  if (r.erreur) {
    await env.PHOTOS.delete(interne).catch(() => {});
    return json({ erreur: r.erreur }, r.statut);
  }
  const piece = { fichier, titre, type, poids: octets.length, date: new Date().toISOString() };
  let pieces = [];
  let inscrite = false;
  try {
    pieces = await modifierClients(env, (prive) => {
      const b = (prive.biens[slug] = prive.biens[slug] || {});
      b.pieces = [...(b.pieces || []).filter((p) => p.fichier !== fichier), piece];
      return b.pieces;
    });
    inscrite = true;
  } catch (e) {
    // L'objet public reste alors dans R2 : rien n'est perdu, la copie interne est reprise à l'effacement du bien.
    console.error("document retiré du site, pas inscrit en interne", slug, e.message);
  }
  // L'ancien lien public ne répond plus.
  if (inscrite && !employe) await env.PHOTOS.delete(`documents/${fichier}`).catch((e) => console.error("document public non effacé", slug, e.message));
  return json({ sha: r.sha, annonce: { ...annoncePublique(annonce), ...(masquee ? { masquee: true } : {}) }, pieces: piecesVues({ pieces }) });
}
