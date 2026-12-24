// Ce qu'Alix fait sur un bien depuis le panneau (plan du 18.12.2026, lot 2) : une ligne par geste, pour la carte du bien
// sous sa réponse, « Annuler » et le bloc « Suivi » de la fiche.
//
// LA BASE. La table alix_actions est dans la base des recherches, Cloudflare D1 « fsp-recherches » (liaison
// RECHERCHES), à côté des notes et des partenaires, créée au premier appel comme gestion/notes-d1.mjs. Jamais dans la
// base des annonces (ANNONCES) : celle-ci est la donnée du site, rassemblée et exportée vers Git en entier.
//
// QUI ÉCRIT. noterAction n'écrit que si les quatre tiennent :
//   - la session est celle d'Alix (clé, session.via === "alix") ;
//   - la requête porte un tour du panneau valable, l'en-tête x-alix-tour (32 hexadécimaux minuscules), que le noyau
//     n'envoie que pendant un tour de /site/conversation (serveur.mjs, sessionAlix, le range dans session.tour) ;
//   - ce tour a été ouvert par la gestion il y a moins de TOUR_S secondes (table alix_tours, ouvrirTour, appelé par
//     le POST de la conversation avant l'appel à la porte), pour un compte ;
//   - le panneau est ouvert à ce compte, celui du tour (gestion/alix-panneau.mjs, panneauOuvertAuCompte).
// La ligne est au nom du compte du tour, pas de celui au nom duquel Alix agit : en production, Alix agit avec
// l'adresse de Greg (GESTION_ALIX_COMPTES), quel que soit le compte du panneau (essai du 18.12.2026). La clé d'Alix seule ne
// suffit donc pas à écrire une ligne : un tour inventé, échu ou ouvert pour un compte hors de la liste n'écrit rien
// (console.error pour les deux premiers, sans le tour ni le compte).
// Alix sur WhatsApp (sans en-tête), un compte hors de la liste et la gestion à la main (cookie) n'écrivent donc rien.
// L'appelant n'écrit qu'après le succès de l'enregistrement. Une panne de la table ne fait pas échouer la route : elle
// se note en console.error et l'enregistrement reste fait.
//
// LES GESTES. genre « prix » : avant et apres {prix, en}, le prix tel que l'annonce le range (« CHF 20’000’000.- ») et
// son anglais. « masquer », « archiver », « remettre » : avant et apres {masquee, archivee}. Une annonce sortie des
// archives reste masquée : l'annulation remet l'état d'avant tel quel (poserVisibilite).
//
// ANNULABLE. Une action s'annule si elle ne l'est pas déjà et qu'aucune action plus récente n'existe sur le même bien,
// annulée ou non, quel que soit le compte (la donnée du bien est commune). L'annulation pose `annulee` avant d'écrire
// le bien (marquerAnnulee) : de deux annulations simultanées, une seule passe ; si l'écriture échoue, `annulee` est
// remis à NULL (demarquerAnnulee) et l'action s'annule de nouveau.
//
// Importé par gestion/serveur.mjs, gestion/actions.mjs et gestion/alix.mjs, jamais servi.

import { panneauOuvertAuCompte } from "./alix-panneau.mjs";
import { archiverAnnonce, masquerAnnonce, trouverAnnonce } from "./annonces.mjs";
import { chiffresPrix } from "./vitrine.mjs";

export const TOUR = /^[0-9a-f]{32}$/;
export const ID_ACTION = /^a[0-9a-f]{12}$/;
export const GENRES = ["prix", "masquer", "archiver", "remettre"];
/** La durée d'un tour ouvert, en secondes : au-delà, ses gestes ne s'écrivent plus. */
export const TOUR_S = 300;

const TABLES = [
  `CREATE TABLE IF NOT EXISTS alix_actions (
    id TEXT PRIMARY KEY,
    tour TEXT NOT NULL,
    message TEXT,
    compte TEXT NOT NULL,
    bien TEXT NOT NULL,
    genre TEXT NOT NULL,
    avant TEXT NOT NULL,
    apres TEXT NOT NULL,
    quand INTEGER NOT NULL,
    annulee INTEGER
  ) STRICT`,
  "CREATE INDEX IF NOT EXISTS alix_actions_bien ON alix_actions (bien, quand)",
  "CREATE INDEX IF NOT EXISTS alix_actions_tour ON alix_actions (tour)",
  // Les tours ouverts par le panneau : le compte qui l'a ouvert, l'échéance en secondes Unix.
  `CREATE TABLE IF NOT EXISTS alix_tours (
    tour TEXT PRIMARY KEY,
    compte TEXT NOT NULL,
    exp INTEGER NOT NULL
  ) STRICT`,
  "CREATE INDEX IF NOT EXISTS alix_tours_exp ON alix_tours (exp)",
];

// La table est faite, dans cet isolat (comme gestion/notes-d1.mjs). oublierBaseActions : pour les tests.
let prete = false;
export const oublierBaseActions = () => { prete = false; };

/** La base des actions, prête. Lève (statut 503) sans la liaison RECHERCHES. */
export async function baseActions(env) {
  const db = env?.RECHERCHES;
  if (!db) throw Object.assign(new Error("La base des actions n'est pas branchée."), { statut: 503 });
  if (prete) return db;
  await db.batch(TABLES.map((t) => db.prepare(t)));
  prete = true;
  return db;
}

const nouvelId = () => "a" + Array.from(crypto.getRandomValues(new Uint8Array(6)), (o) => o.toString(16).padStart(2, "0")).join("");

/** Une ligne de la table, avant et apres relus. */
function depuisLigne(l) {
  return { id: l.id, tour: l.tour, message: l.message, compte: l.compte, bien: l.bien, genre: l.genre,
    avant: JSON.parse(l.avant), apres: JSON.parse(l.apres), quand: l.quand, annulee: l.annulee ?? null };
}

// ─── Écrire ──────────────────────────────────────────────────────

/** Le prix d'une annonce tel qu'elle le range : le français et l'anglais. */
export const prixRange = (annonce) => ({ prix: annonce?.prix ?? null, en: annonce?.en?.prix ?? null });

/** L'état de visibilité d'une annonce dans la donnée : masquée (dans « masquees »), archivée. */
export function visibiliteDe(donnees, annonce) {
  return { masquee: trouverAnnonce(donnees, annonce.slug).masquee, archivee: !!annonce.archivee };
}

/** Remet l'annonce dans l'état {masquee, archivee} donné, par les fonctions de la gestion (gestion/annonces.mjs). */
export function poserVisibilite(donnees, annonce, { masquee, archivee }) {
  if (archivee) {
    archiverAnnonce(donnees, annonce, true);
    return;
  }
  if (!masquee) {
    // Afficher sort aussi des archives.
    masquerAnnonce(donnees, annonce, false);
    return;
  }
  masquerAnnonce(donnees, annonce, true);
  archiverAnnonce(donnees, annonce, false);
}

const secondes = () => Math.floor(Date.now() / 1000);

/** Ouvre un tour du panneau pour ce compte, TOUR_S secondes ; purge au passage les tours échus. Lève sur une panne. */
export async function ouvrirTour(env, compte, tour) {
  if (!TOUR.test(String(tour ?? ""))) throw new Error("tour hors forme");
  const db = await baseActions(env);
  const maintenant = secondes();
  await db.batch([
    db.prepare("DELETE FROM alix_tours WHERE exp < ?").bind(maintenant),
    db.prepare("INSERT INTO alix_tours (tour, compte, exp) VALUES (?, ?, ?)").bind(tour, String(compte), maintenant + TOUR_S),
  ]);
}

/** Un bien effacé pour de bon : ses gestes partent avec lui, sinon un bien recréé au même slug en hériterait. Lève. */
export async function oublierActions(env, bien) {
  const db = await baseActions(env);
  await db.prepare("DELETE FROM alix_actions WHERE bien = ?").bind(bien).run();
}

/**
 * Note un geste d'Alix fait pendant un tour du panneau ; rend l'id de la ligne, ou null quand rien n'est écrit (hors
 * tour, tour inconnu ou échu, compte du tour hors de la liste, panne). Ne lève jamais.
 */
export async function noterAction(env, config, session, { bien, genre, avant, apres }) {
  try {
    if (session?.via !== "alix" || !TOUR.test(String(session.tour ?? ""))) return null;
    if (!GENRES.includes(genre) || typeof bien !== "string" || !bien) return null;
    const db = await baseActions(env);
    const ouvert = await db.prepare("SELECT compte, exp FROM alix_tours WHERE tour = ?").bind(session.tour).first();
    if (!ouvert || ouvert.exp < secondes()) {
      // Ni le tour ni le compte dans la trace : la raison seule.
      console.error("alix_actions : action non notée,", !ouvert ? "tour inconnu" : "tour échu");
      return null;
    }
    if (!(await panneauOuvertAuCompte(env, config, ouvert.compte))) return null;
    const id = nouvelId();
    await db.prepare("INSERT INTO alix_actions (id, tour, message, compte, bien, genre, avant, apres, quand, annulee) VALUES (?, ?, NULL, ?, ?, ?, ?, ?, ?, NULL)")
      .bind(id, session.tour, ouvert.compte, bien, genre, JSON.stringify(avant), JSON.stringify(apres), Date.now()).run();
    return id;
  } catch (e) {
    console.error("alix_actions : action non notée", e?.message ?? e);
    return null;
  }
}

/** Relie les actions d'un tour à la réponse d'Alix (son id), une fois le tour fini. */
export async function lierMessage(env, compte, tour, message) {
  if (!TOUR.test(String(tour ?? "")) || message === null || message === undefined || message === "") return;
  const db = await baseActions(env);
  await db.prepare("UPDATE alix_actions SET message = ? WHERE tour = ? AND compte = ?").bind(String(message), tour, compte).run();
}

/** Pose l'heure de l'annulation, avant l'écriture du bien ; rend false si l'action était déjà annulée. Lève sur une panne. */
export async function marquerAnnulee(env, id, quand = Date.now()) {
  const db = await baseActions(env);
  const r = await db.prepare("UPDATE alix_actions SET annulee = ? WHERE id = ? AND annulee IS NULL RETURNING id").bind(quand, id).all();
  return r.results.length > 0;
}

/** Retire l'annulation posée à `quand` (l'écriture du bien a échoué) ; une autre annulation n'est pas touchée. */
export async function demarquerAnnulee(env, id, quand) {
  const db = await baseActions(env);
  await db.prepare("UPDATE alix_actions SET annulee = NULL WHERE id = ? AND annulee = ?").bind(id, quand).run();
}

// ─── Lire ────────────────────────────────────────────────────────

const ORDRE = " ORDER BY quand DESC, rowid DESC";

/** Les actions d'un tour, pour ce compte, de la plus ancienne à la plus récente. */
export async function actionsDuTour(env, compte, tour) {
  if (!TOUR.test(String(tour ?? ""))) return [];
  const db = await baseActions(env);
  const { results } = await db.prepare("SELECT * FROM alix_actions WHERE tour = ? AND compte = ? ORDER BY quand, rowid").bind(tour, compte).all();
  return results.map(depuisLigne);
}

/** Les actions de ce compte sur un bien, la plus récente d'abord. */
export async function actionsDuBien(env, compte, bien) {
  const db = await baseActions(env);
  const { results } = await db.prepare("SELECT * FROM alix_actions WHERE bien = ? AND compte = ?" + ORDRE).bind(bien, compte).all();
  return results.map(depuisLigne);
}

/** Une action de ce compte, ou null. */
export async function actionDuCompte(env, compte, id) {
  if (!ID_ACTION.test(String(id ?? ""))) return null;
  const db = await baseActions(env);
  const l = await db.prepare("SELECT * FROM alix_actions WHERE id = ? AND compte = ?").bind(id, compte).first();
  return l ? depuisLigne(l) : null;
}

/** Les actions de ce compte liées à ces messages, par message (l'id en texte), de la plus ancienne à la plus récente. */
export async function actionsDesMessages(env, compte, ids) {
  const uniques = [...new Set(ids.filter((x) => x !== null && x !== undefined && x !== "").map(String))];
  const parMessage = new Map();
  if (!uniques.length) return parMessage;
  const db = await baseActions(env);
  // D1 borne une requête à 100 paramètres : par paquets.
  for (let i = 0; i < uniques.length; i += 90) {
    const paquet = uniques.slice(i, i + 90);
    const { results } = await db.prepare(`SELECT * FROM alix_actions WHERE compte = ? AND message IN (${paquet.map(() => "?").join(", ")}) ORDER BY quand, rowid`)
      .bind(compte, ...paquet).all();
    for (const l of results) parMessage.set(l.message, [...(parMessage.get(l.message) || []), depuisLigne(l)]);
  }
  return parMessage;
}

/** La dernière action sur chacun de ces biens, tous comptes : Map bien → id. */
export async function dernieresSurLesBiens(env, biens) {
  const uniques = [...new Set(biens)];
  const dernieres = new Map();
  if (!uniques.length) return dernieres;
  const db = await baseActions(env);
  const r = await db.batch(uniques.map((b) => db.prepare("SELECT id FROM alix_actions WHERE bien = ?" + ORDRE + " LIMIT 1").bind(b)));
  uniques.forEach((b, i) => { const id = r[i].results[0]?.id; if (id) dernieres.set(b, id); });
  return dernieres;
}

/** Une action s'annule : pas encore annulée, et la dernière sur son bien (dernieres : Map bien → id). */
export const annulable = (action, dernieres) => !action.annulee && dernieres.get(action.bien) === action.id;

// ─── Les textes ──────────────────────────────────────────────────

const milliers = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "’");

/**
 * Un montant comme la gestion l'affiche (prixTexte, gestion/app/socle.js) : « CHF 12’500’000 », « CHF 30’000 par
 * mois », « Prix sur demande » sans montant. app/socle.js est un script du navigateur, il ne s'importe pas ici.
 */
export function montantAffiche(montant, devise, periode = null) {
  if (montant === null || montant === undefined || !Number.isFinite(Number(montant))) return "Prix sur demande";
  return `${devise || "CHF"} ${milliers(montant)}${periode ? " par " + periode : ""}`;
}

/** Le prix rangé d'une annonce (« CHF 30’000.-/mois ») comme la gestion l'affiche, lu par chiffresPrix (vitrine.mjs). */
export function prixAffiche(prix) {
  const { montant, devise, periode } = chiffresPrix(prix);
  return montantAffiche(montant, devise, periode);
}

const STATUT = (v) => (v?.archivee ? "Archivée" : v?.masquee ? "Masquée" : "En ligne");
const TRACE = (v) => (v?.archivee ? "Archivée." : v?.masquee ? "Masquée." : "Remise en ligne.");

/** Ce que montrent la carte et le Suivi, avant et après. */
export function textesDe(action) {
  if (action.genre === "prix") return { avantTexte: prixAffiche(action.avant?.prix), apresTexte: prixAffiche(action.apres?.prix) };
  return { avantTexte: STATUT(action.avant), apresTexte: STATUT(action.apres) };
}

/** L'action telle que le panneau la reçoit. */
export function vueAction(action, dernieres) {
  const { avantTexte, apresTexte } = textesDe(action);
  return { id: action.id, genre: action.genre, bien: action.bien, avant: action.avant, apres: action.apres, avantTexte, apresTexte,
    quand: action.quand, annulable: annulable(action, dernieres), annulee: action.annulee ?? null };
}

/** Les lignes du Suivi d'un bien : une par action, une par annulation (à son heure), la plus récente d'abord. */
export function lignesDuSuivi(actions) {
  // À la même milliseconde, l'annulation passe avant son action, et une action avant une plus ancienne.
  const lignes = [];
  actions.forEach((a, i) => {
    const { avantTexte, apresTexte } = textesDe(a);
    const prix = a.genre === "prix";
    lignes.push({ rang: 2 * i + 1, id: a.id, quand: a.quand, texte: prix ? `Prix passé de ${avantTexte} à ${apresTexte}.` : TRACE(a.apres) });
    if (a.annulee) lignes.push({ rang: 2 * i, id: a.id, quand: a.annulee, texte: prix ? `Prix passé de ${apresTexte} à ${avantTexte}.` : TRACE(a.avant) });
  });
  return lignes.sort((x, y) => y.quand - x.quand || x.rang - y.rang).map(({ rang, ...l }) => l);
}
