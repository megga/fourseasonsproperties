// Les pièces du panneau d'Alix (plan du 18.12.2026, lot 4, décisions 7 et 8) : un PDF ou une photo déposé par le
// compte connecté, et ce qu'Alix rend pendant un tour (fiche, aperçu, photos tirées d'un PDF, lien d'une vidéo).
//
//   POST /api/gestion/alix/pieces                       corps = les octets d'UN fichier, en-tête X-Nom-Fichier = le nom
//                                                       d'origine (encodeURIComponent ; ?nom= encore lu une version)
//                                                       → 201 {piece: {id, nom, type, taille, genre}}
//   GET  /api/gestion/alix/pieces/<id>                  les octets (?telecharger=1 : en pièce jointe)
//
// LE DÉPÔT. Le type se reconnaît aux octets (gestion/annonces.mjs, typeDocument), jamais au nom ni à l'en-tête : un PDF
// jusqu'à POIDS_DOCUMENT (30 Mo), une photo JPEG, PNG ou WebP jusqu'à POIDS_PHOTO (15 Mo) ; tout le reste est refusé
// (415). Le corps se lit en flux : dès les premiers octets le type fixe la borne, et la lecture s'arrête au premier
// octet de trop (413), sans jamais garder plus que la borne ; les morceaux lus partent à R2 dans un Blob, sans copie
// assemblée. Rien n'est écrit avant ces deux contrôles. Les messages
// sont ceux des pièces internes (gestion/pieces.mjs), déjà vus par Greg.
//
// LE RANGEMENT. Les octets dans R2 (seau PHOTOS), sous alix/, qu'aucune route publique ne sert (le worker des sites et
// /gestion/images refusent tout nom avec « / ») :
//   alix/depots/<courtier>/<id>.<ext>   un dépôt du compte (origine depot)
//   alix/pieces/<courtier>/<id>.<ext>   une pièce d'Alix (origine alix) ; un lien (vidéo) n'est jamais rangé dans R2
// `id` : « p » et 24 hexadécimaux tirés au hasard. La ligne dans alix_pieces, base des recherches (liaison RECHERCHES)
// comme alix_actions et alix_traites, créée au premier appel. Jamais dans la base des annonces : celle-ci est la donnée
// du site, exportée vers Git en entier.
//
// QUI LIT. L'admin connecté par cookie, panneau ouvert (la garde du module est faite avant, dans gestion()), ne lit
// que les pièces de son compte (session.courtier) ; une pièce d'un autre compte répond comme une pièce inconnue (404).
// Alix (session.via === "alix") ne lit que GET /alix/pieces/<id>, un dépôt du compte au nom duquel elle agit, et
// seulement si le panneau est ouvert à ce compte : serveur.mjs lui ouvre cette seule route (alixLitUnDepot) ; partout
// ailleurs dans le module, elle reçoit 404 comme avant.
//
// Pour la tâche 4 (la conversation relue) : rangerPieceDAlix, lierPieces, piecesDesMessages, depotsDuCompte, et la table
// alix_tours_pieces (noterDepotsDuTour, reserverFinDuTour) : une fin de tour ne range ses pièces qu'une fois.
//
// Importé par gestion/alix.mjs et gestion/serveur.mjs, jamais servi.

import { json } from "./serveur.mjs";
import { POIDS_DOCUMENT, POIDS_PHOTO, typeDocument } from "./annonces.mjs";
import { panneauOuvertAuCompte } from "./alix-panneau.mjs";
import { disposition } from "./pieces.mjs";

const ROUTE = "/alix/pieces";
const PAR_ID = /^\/alix\/pieces\/([^/]+)$/;
export const ID_PIECE = /^p[0-9a-f]{24}$/;
/** Le courtier, tel qu'il entre dans une clé R2 : la forme du compte signé (gestion/alix.mjs), sans « / ». */
const COURTIER = /^[a-z0-9][a-z0-9._-]{0,79}$/;

/** Les types acceptés, leur extension, leur genre et leur borne. */
export const TYPES_PIECE = {
  "application/pdf": { ext: "pdf", genre: "document", poids: POIDS_DOCUMENT },
  "image/jpeg": { ext: "jpg", genre: "image", poids: POIDS_PHOTO },
  "image/png": { ext: "png", genre: "image", poids: POIDS_PHOTO },
  "image/webp": { ext: "webp", genre: "image", poids: POIDS_PHOTO },
};
const BORNE = Math.max(...Object.values(TYPES_PIECE).map((t) => t.poids));
const NOM_MAX = 120;
const LEGENDE_MAX = 500;
const LIEN_MAX = 2000;

const MESSAGES = {
  type: "Ce type de fichier n'est pas accepté.",
  poids: (borne) => `Fichier trop lourd : ${Math.round(borne / 1048576)} Mo au plus.`,
  vide: "Fichier vide.",
  stockage: "Le stockage des fichiers (R2) n'est pas relié à la gestion.",
};
const INTROUVABLE = () => json({ erreur: "Introuvable." }, 404);

export const relevantDesPiecesDAlix = (route) => route === ROUTE || PAR_ID.test(route);

/** Alix lit un dépôt : GET /alix/pieces/<id>, au nom d'un compte dont le panneau est ouvert. La seule route du module
 *  qui lui est ouverte (serveur.mjs, gestion()). */
export async function alixLitUnDepot(request, env, config, session, route) {
  return session?.via === "alix" && request.method === "GET" && PAR_ID.test(route) && panneauOuvertAuCompte(env, config, session.courtier);
}

// ─── La table ────────────────────────────────────────────────────

const TABLES = [
  `CREATE TABLE IF NOT EXISTS alix_pieces (
    id TEXT PRIMARY KEY,
    compte TEXT NOT NULL,
    origine TEXT NOT NULL,
    message TEXT,
    genre TEXT NOT NULL,
    nom TEXT NOT NULL, type TEXT NOT NULL, taille INTEGER NOT NULL,
    legende TEXT, lien TEXT,
    quand INTEGER NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS alix_pieces_message ON alix_pieces (compte, message)",
  // Les tours du panneau, dépôts ou non, et leur fin rendue (tâche 4) : `depots` (JSON, les ids envoyés au socle, ou [])
  // posé au POST ; `rendu` (ms) posé une seule fois, par la première fin lue, qui range les pièces d'Alix (dans le POST, à
  // la relecture, ou au chargement du fil : gestion/alix.mjs, reprendreLesTours). Purgés après un jour : le socle oublie
  // un tour fini après 10 minutes.
  `CREATE TABLE IF NOT EXISTS alix_tours_pieces (
    tour TEXT PRIMARY KEY,
    compte TEXT NOT NULL,
    depots TEXT NOT NULL,
    rendu INTEGER,
    quand INTEGER NOT NULL
  )`,
];

// La table est faite, dans cet isolat (comme gestion/alix-actions.mjs). oublierBasePieces : pour les tests.
let prete = false;
export const oublierBasePieces = () => { prete = false; };

/** La base des pièces, prête. Lève (statut 503) sans la liaison RECHERCHES. */
async function basePieces(env) {
  const db = env?.RECHERCHES;
  if (!db) throw Object.assign(new Error("La base des pièces n'est pas branchée."), { statut: 503 });
  if (prete) return db;
  await db.batch(TABLES.map((t) => db.prepare(t)));
  prete = true;
  return db;
}

const nouvelId = () => "p" + Array.from(crypto.getRandomValues(new Uint8Array(12)), (o) => o.toString(16).padStart(2, "0")).join("");
const cleR2 = (origine, compte, id, type) => `alix/${origine === "depot" ? "depots" : "pieces"}/${compte}/${id}.${TYPES_PIECE[type].ext}`;

/** Le nom d'origine, propre : sans dossier, sans caractère de contrôle ni guillemet, NOM_MAX caractères ; à défaut,
 *  « Document » ou « Photo » et l'extension du type. */
export function nomPropre(nom, type) {
  const t = String(nom ?? "").split(/[\\/]/).pop().replace(/[\u0000-\u001f\u007f"]+/g, " ").replace(/\s+/g, " ").trim();
  if (t) return [...t].slice(0, NOM_MAX).join("").trim();
  const genre = TYPES_PIECE[type]?.genre;
  return `${genre === "image" ? "Photo" : "Document"}${genre ? "." + TYPES_PIECE[type].ext : ""}`;
}

/** La pièce telle que la gestion la rend. */
const vue = (l) => ({ id: l.id, nom: l.nom, type: l.type, taille: l.taille, genre: l.genre });
const vueComplete = (l) => ({ ...vue(l), origine: l.origine, legende: l.legende ?? null, ...(l.lien ? { lien: l.lien } : {}) });

// ─── Les routes ──────────────────────────────────────────────────

export async function piecesRoute(request, env, route, session, contexte = {}) {
  try {
    const id = PAR_ID.exec(route)?.[1] ?? null;
    // Alix : la lecture d'un dépôt, et rien d'autre (gestion() a vérifié le panneau ouvert à son compte).
    if (session.via === "alix") {
      if (request.method !== "GET" || !id || !(await panneauOuvertAuCompte(env, contexte.config, session.courtier))) return INTROUVABLE();
      return await servir(request, env, session.courtier, id, "depot");
    }
    // Le panneau est à l'admin connecté par cookie, comme les autres routes du module.
    if (session.via || session.role !== "admin") return json({ erreur: "Réservé à l'administrateur de l'agence." }, 403);
    if (!id && request.method === "POST") return await deposer(request, env, session.courtier);
    if (id && request.method === "GET") return await servir(request, env, session.courtier, id, null);
    return INTROUVABLE();
  } catch (e) {
    if (e.statut) return json({ erreur: e.message }, e.statut);
    throw e;
  }
}

/**
 * Le corps lu en flux et borné : {octets, type} ou {statut, erreur}. Le type se reconnaît sur les 64 premiers octets
 * (ou moins, si le fichier est plus court) ; un type refusé arrête la lecture. Annoncé plus lourd que sa borne
 * (Content-Length), il n'est pas lu plus loin. Jamais plus que la borne gardée : le morceau qui la dépasse est jeté.
 */
async function lireDepot(request, nom) {
  const annonce = Number(request.headers.get("Content-Length") || 0);
  const lecteur = request.body?.getReader();
  if (!lecteur) return { statut: 400, erreur: MESSAGES.vide };
  const morceaux = [];
  let total = 0;
  let type = null;
  let borne = BORNE;
  const arreter = async (statut, erreur) => {
    await lecteur.cancel().catch(() => {});
    return { statut, erreur };
  };
  const reconnaitre = () => {
    type = typeDocument(debut(morceaux, 64), nom);
    if (!TYPES_PIECE[type]) return MESSAGES.type;
    borne = TYPES_PIECE[type].poids;
    return null;
  };
  for (;;) {
    const { done, value } = await lecteur.read();
    if (done) break;
    const m = value instanceof Uint8Array ? value : new Uint8Array(value);
    if (!m.length) continue;
    if (total + m.length > borne) {
      // Le type d'abord, s'il n'est pas encore connu : un fichier refusé se dit refusé, pas trop lourd.
      if (!type && total < 64) {
        morceaux.push(m.slice(0, 64 - total));
        if (reconnaitre()) return arreter(415, MESSAGES.type);
      }
      return arreter(413, MESSAGES.poids(borne));
    }
    morceaux.push(m);
    total += m.length;
    if (!type && total >= 64) {
      if (reconnaitre()) return arreter(415, MESSAGES.type);
      if (annonce > borne) return arreter(413, MESSAGES.poids(borne));
      if (total > borne) return arreter(413, MESSAGES.poids(borne));
    }
  }
  if (!total) return { statut: 400, erreur: MESSAGES.vide };
  if (!type && reconnaitre()) return { statut: 415, erreur: MESSAGES.type };
  if (total > borne) return { statut: 413, erreur: MESSAGES.poids(borne) };
  // Les morceaux tels quels dans un Blob de longueur connue : pas de second tableau de toute la taille du fichier.
  return { octets: new Blob(morceaux), taille: total, type };
}

/** Les `n` premiers octets d'une suite de morceaux. */
function debut(morceaux, n) {
  const sortie = [];
  for (const m of morceaux) {
    for (const o of m) {
      if (sortie.length >= n) return new Uint8Array(sortie);
      sortie.push(o);
    }
  }
  return new Uint8Array(sortie);
}

async function deposer(request, env, courtier) {
  if (!COURTIER.test(String(courtier ?? ""))) return INTROUVABLE();
  if (!env.PHOTOS) return json({ erreur: MESSAGES.stockage }, 503);
  const db = await basePieces(env);
  const brut = nomDuDepot(request);
  const lu = await lireDepot(request, brut);
  if (lu.erreur) return json({ erreur: lu.erreur }, lu.statut);
  const { octets, taille, type } = lu;
  const piece = { id: nouvelId(), nom: nomPropre(brut, type), type, taille, genre: TYPES_PIECE[type].genre };
  // Les octets d'abord ; si la ligne ne s'écrit pas, ils sont retirés.
  const cle = cleR2("depot", courtier, piece.id, type);
  await env.PHOTOS.put(cle, octets, { httpMetadata: { contentType: type } });
  try {
    await db.prepare("INSERT INTO alix_pieces (id, compte, origine, message, genre, nom, type, taille, legende, lien, quand) VALUES (?, ?, 'depot', NULL, ?, ?, ?, ?, NULL, NULL, ?)")
      .bind(piece.id, courtier, piece.genre, piece.nom, type, piece.taille, Date.now()).run();
  } catch (e) {
    await env.PHOTOS.delete(cle).catch(() => {});
    throw e;
  }
  await purgerOrphelins(env, db, courtier);
  return json({ piece }, 201);
}

/** Le nom d'origine : l'en-tête X-Nom-Fichier (encodeURIComponent), sinon ?nom= (lu encore une version, pour un panneau
 *  chargé avant l'en-tête). Mal encodé : vide, le nom par défaut le remplace. */
function nomDuDepot(request) {
  const entete = request.headers.get("X-Nom-Fichier");
  if (entete !== null) {
    try { return decodeURIComponent(entete); } catch { return ""; }
  }
  return new URL(request.url).searchParams.get("nom") || "";
}

// LES DÉPÔTS ORPHELINS. Un dépôt jamais parti avec un message (retiré avant l'envoi, tour en échec, onglet fermé) n'a
// pas de `message` : après 24 heures, il est effacé de R2 puis de D1, au dépôt suivant du même compte, ORPHELINS_MAX au
// plus par passage (comme la purge de alix_tours_pieces, sans tâche planifiée). Une panne se note et n'empêche pas le dépôt.
const ORPHELINS_MAX = 5;
const ORPHELIN_MS = 864e5;

async function purgerOrphelins(env, db, courtier) {
  try {
    const { results } = await db.prepare("SELECT id, type FROM alix_pieces WHERE compte = ? AND origine = 'depot' AND message IS NULL AND quand < ? ORDER BY quand LIMIT ?")
      .bind(courtier, Date.now() - ORPHELIN_MS, ORPHELINS_MAX).all();
    for (const l of results) {
      if (TYPES_PIECE[l.type]) await env.PHOTOS.delete(cleR2("depot", courtier, l.id, l.type));
      await db.prepare("DELETE FROM alix_pieces WHERE id = ? AND compte = ? AND origine = 'depot' AND message IS NULL").bind(l.id, courtier).run();
    }
  } catch (e) {
    console.error("alix_pieces : dépôts orphelins non effacés", e?.message ?? e);
  }
}

/** Une pièce de ce compte : ses octets, inline ou en pièce jointe. `origine` : celle exigée (Alix : depot), ou null. */
async function servir(request, env, courtier, id, origine) {
  if (!ID_PIECE.test(id) || !COURTIER.test(String(courtier ?? "")) || !env.PHOTOS) return INTROUVABLE();
  const db = await basePieces(env);
  const l = await db.prepare("SELECT * FROM alix_pieces WHERE id = ? AND compte = ?").bind(id, courtier).first();
  // Un lien n'a pas d'octets ; un type hors liste n'a jamais été rangé.
  if (!l || (origine && l.origine !== origine) || l.genre === "lien" || !TYPES_PIECE[l.type]) return INTROUVABLE();
  const objet = await env.PHOTOS.get(cleR2(l.origine, courtier, id, l.type));
  if (!objet) return INTROUVABLE();
  const telecharger = new URL(request.url).searchParams.get("telecharger") === "1";
  const { ext } = TYPES_PIECE[l.type];
  const titre = l.nom.replace(new RegExp(`\\.${ext}$`, "i"), "").replace(/\.jpeg$/i, "");
  return new Response(objet.body, {
    headers: {
      "Content-Type": l.type,
      "Content-Disposition": disposition(telecharger ? "attachment" : "inline", titre, ext),
      "Cache-Control": "no-store",
      "X-Content-Type-Options": "nosniff",
      // Lue par la gestion seule ; une image ouverte seule dans un onglet ne charge ni ne lance rien. Pas de sandbox pour
      // un PDF : Chrome ne l'afficherait plus.
      "Cross-Origin-Resource-Policy": "same-origin",
      ...(TYPES_PIECE[l.type].genre === "image" ? { "Content-Security-Policy": "default-src 'none'; img-src 'self'; sandbox" } : {}),
      ...(objet.size !== undefined ? { "Content-Length": String(objet.size) } : {}),
    },
  });
}

// ─── Pour la conversation (tâche 4) ──────────────────────────────

/**
 * Range une pièce rendue par Alix pendant un tour, rattachée à son message : les octets dans R2 sous
 * alix/pieces/<courtier>/<id>.<ext> (sauf un lien, jamais dans R2), la ligne dans alix_pieces. Lève sur un type hors
 * liste, une pièce trop lourde, un lien qui n'est pas https, ou une panne (les octets sont alors retirés).
 */
export async function rangerPieceDAlix(env, courtier, { message, genre, nom, type, legende, lien, octets }) {
  if (!COURTIER.test(String(courtier ?? ""))) throw new Error("compte hors forme");
  const db = await basePieces(env);
  const id = nouvelId();
  const texte = (v, n) => (v === null || v === undefined || v === "" ? null : [...String(v)].slice(0, n).join(""));
  let ligne;
  let cle = null;
  if (genre === "lien") {
    let url = null;
    try { url = new URL(String(lien ?? "")); } catch {}
    if (!url || url.protocol !== "https:" || String(lien).length > LIEN_MAX) throw new Error("lien refusé");
    ligne = { genre, nom: nomPropre(nom, null), type: texte(type, 100) || "text/uri-list", taille: 0, lien: url.href };
  } else {
    const t = TYPES_PIECE[type];
    if (!t || t.genre !== genre) throw new Error("type refusé");
    const o = octets instanceof Uint8Array ? octets : new Uint8Array(octets ?? []);
    if (!o.length || o.length > t.poids) throw new Error("taille refusée");
    cle = cleR2("alix", courtier, id, type);
    await env.PHOTOS.put(cle, o, { httpMetadata: { contentType: type } });
    ligne = { genre, nom: nomPropre(nom, type), type, taille: o.length, lien: null };
  }
  try {
    await db.prepare("INSERT INTO alix_pieces (id, compte, origine, message, genre, nom, type, taille, legende, lien, quand) VALUES (?, ?, 'alix', ?, ?, ?, ?, ?, ?, ?, ?)")
      .bind(id, courtier, texte(message, 80), ligne.genre, ligne.nom, ligne.type, ligne.taille, texte(legende, LEGENDE_MAX), ligne.lien, Date.now()).run();
  } catch (e) {
    if (cle) await env.PHOTOS.delete(cle).catch(() => {});
    throw e;
  }
  return { id, nom: ligne.nom, type: ligne.type, taille: ligne.taille, genre: ligne.genre };
}

const identifiants = (ids) => [...new Set((Array.isArray(ids) ? ids : []).map(String).filter((x) => ID_PIECE.test(x)))];

/** Les dépôts de ce compte parmi ces identifiants, dans l'ordre demandé : {id, nom, type, taille, genre}. */
export async function depotsDuCompte(env, courtier, ids) {
  const uniques = identifiants(ids).slice(0, 90);
  if (!uniques.length) return [];
  const db = await basePieces(env);
  const { results } = await db.prepare(`SELECT * FROM alix_pieces WHERE compte = ? AND origine = 'depot' AND id IN (${uniques.map(() => "?").join(", ")})`)
    .bind(courtier, ...uniques).all();
  const parId = new Map(results.map((l) => [l.id, l]));
  return uniques.filter((i) => parId.has(i)).map((i) => vue(parId.get(i)));
}

/** Rattache des dépôts de ce compte au message qui les a portés ; un dépôt déjà rattaché ne bouge pas. Rend le nombre
 *  de dépôts rattachés. */
export async function lierPieces(env, courtier, ids, message) {
  const uniques = identifiants(ids).slice(0, 90);
  if (!uniques.length || message === null || message === undefined || message === "") return 0;
  const db = await basePieces(env);
  const r = await db.prepare(`UPDATE alix_pieces SET message = ? WHERE compte = ? AND origine = 'depot' AND message IS NULL AND id IN (${uniques.map(() => "?").join(", ")})`)
    .bind(String(message), courtier, ...uniques).run();
  return Number(r?.meta?.changes ?? 0);
}

/** Les pièces de ce compte rattachées à ces messages, par message (l'id en texte), dans l'ordre où elles sont venues :
 *  {id, nom, type, taille, genre, origine, legende, lien?}. */
export async function piecesDesMessages(env, courtier, ids) {
  const uniques = [...new Set((Array.isArray(ids) ? ids : []).filter((x) => x !== null && x !== undefined && x !== "").map(String))];
  const parMessage = new Map();
  if (!uniques.length) return parMessage;
  const db = await basePieces(env);
  // D1 borne une requête à 100 paramètres : par paquets.
  for (let i = 0; i < uniques.length; i += 90) {
    const paquet = uniques.slice(i, i + 90);
    const { results } = await db.prepare(`SELECT * FROM alix_pieces WHERE compte = ? AND message IN (${paquet.map(() => "?").join(", ")}) ORDER BY quand, rowid`)
      .bind(courtier, ...paquet).all();
    for (const l of results) parMessage.set(l.message, [...(parMessage.get(l.message) || []), vueComplete(l)]);
  }
  return parMessage;
}

const JOUR_MS = 864e5;

/** Au POST d'un tour : les dépôts envoyés au socle avec ce tour, pour les rattacher à la réponse quand elle viendra (dans
 *  le POST ou à la relecture). Purge au passage les tours de plus d'un jour. Lève sur une panne. */
export async function noterDepotsDuTour(env, courtier, tour, ids) {
  const db = await basePieces(env);
  const quand = Date.now();
  await db.batch([
    db.prepare("DELETE FROM alix_tours_pieces WHERE quand < ?").bind(quand - JOUR_MS),
    db.prepare("INSERT INTO alix_tours_pieces (tour, compte, depots, rendu, quand) VALUES (?, ?, ?, NULL, ?) ON CONFLICT (tour) DO NOTHING")
      .bind(String(tour), courtier, JSON.stringify(identifiants(ids)), quand),
  ]);
}

/** Les tours de ce compte encore sans fin rendue, ouverts après `depuis` (ms), les plus récents d'abord : [{tour, quand}].
 *  Lève sur une panne. */
export async function toursAReprendre(env, courtier, depuis, n) {
  const db = await basePieces(env);
  const { results } = await db.prepare("SELECT tour, quand FROM alix_tours_pieces WHERE compte = ? AND rendu IS NULL AND quand > ? ORDER BY quand DESC LIMIT ?")
    .bind(courtier, depuis, n).all();
  return results.map((l) => ({ tour: String(l.tour), quand: Number(l.quand) }));
}

/** La fin d'un tour que le socle ne connaît plus, close sans rien ranger. Lève sur une panne. */
export async function clore(env, courtier, tour) {
  const db = await basePieces(env);
  await db.prepare("UPDATE alix_tours_pieces SET rendu = ? WHERE tour = ? AND compte = ? AND rendu IS NULL").bind(Date.now(), String(tour), courtier).run();
}

/**
 * La fin d'un tour, prise une seule fois : {reserve: true, depots} à la première lecture (ses pièces se rangent alors),
 * {reserve: false, depots: []} ensuite. Un tour sans ligne (le POST n'a pas pu l'écrire) est pris sans dépôts. Lève sur
 * une panne.
 */
export async function reserverFinDuTour(env, courtier, tour) {
  const db = await basePieces(env);
  const quand = Date.now();
  const prise = await db.prepare("UPDATE alix_tours_pieces SET rendu = ? WHERE tour = ? AND compte = ? AND rendu IS NULL RETURNING depots")
    .bind(quand, String(tour), courtier).all();
  if (prise.results.length) {
    let depots = [];
    try { depots = identifiants(JSON.parse(prise.results[0].depots)); } catch {}
    return { reserve: true, depots };
  }
  const neuve = await db.prepare("INSERT INTO alix_tours_pieces (tour, compte, depots, rendu, quand) VALUES (?, ?, '[]', ?, ?) ON CONFLICT (tour) DO NOTHING RETURNING tour")
    .bind(String(tour), courtier, quand, quand).all();
  return { reserve: neuve.results.length > 0, depots: [] };
}
