// La relance des biens envoyés (lot 5, Greg, 21.12.2026 : « un rappel automatique au bout de 4 jours sans nouvelles,
// pour savoir si le client m'a répondu ou non », et un rappel posé à la main).
//
// La relance prend le circuit des rappels des notes, déjà en service (gestion/notes.mjs, étape 4) : un envoi qui attend
// une réponse porte une note de rappel, auteur « envois », au compte de la recherche, à 9 h (Genève) le jour de la
// relance. La gestion signale le rappel au socle (POST /site/<client>/notes) et Alix l'envoie à Greg sur WhatsApp à
// l'heure dite, comme ceux de ses notes : rien ne change côté Alix. Le texte nomme le client par son marqueur
// (@[client:…], lu sous son prénom et son nom tant que la note vit : supprimer le client la met à la corbeille) et le
// bien par son titre en clair, écrit à la création : un bien retiré ne retombe jamais sur son slug.
//
// Une note par envoi, de clé « <compte>:envoi:<numéro> » ; l'envoi garde son id (envois.note), et un lien perdu (une
// panne entre la note et le lien) se retrouve par la clé. Toute écriture sur les envois d'une recherche la
// synchronise tout entière (synchroniser) : chaque note suit l'état voulu, puis on relit, jusqu'à ce que rien ne change
// (deux requêtes croisées finissent sur l'état rangé). L'état voulu d'un envoi :
//   aucune relance  il a une réponse (texte ou « Répondu »), le client est conclu ou suspendu, ou un envoi plus récent
//                   du même bien au même client le suit (une relance par bien et par client) : la note va à la corbeille
//                   (elle ne se lit plus comme une tâche en cours) ;
//   à venir         le jour choisi (envois.rappel), sinon quatre jours après l'envoi, à 9 h : la note porte ce rappel ;
//   passée          l'heure est passée : rien ne bouge (Alix envoie, ou l'a fait) et rien ne se crée.
// Module envois éteint, ou fermé au compte de la recherche (envois-comptes.mjs), notes allumé : rien ne se crée ni ne se déplace, mais une relance qui n'a plus lieu d'être part
// toujours à la corbeille. Une relance perdue (panne, module allumé après coup) se rattrape à la lecture des clients
// (rattraper), après la réponse, quelques recherches à la fois, jamais pour une heure passée.
//
// L'écran ne montre jamais ces notes (app/notes.js, app/notes-fiches.js) ; notes.mjs les ferme aux gestes de la
// gestion et d'Alix, sauf la réservation et l'état du rappel : envois.rappel reste la seule source du jour.
//
// Importé par gestion/clients.mjs, jamais servi.

import { Conflit, baseNotes, corbeille, creer, lireLigne, nouvelId, reglerRappel } from "./notes-d1.mjs";
import { signalerNote } from "./notes.mjs";
import { relancesOuvertes } from "./envois-comptes.mjs";
import { lierNoteEnvoi, lireEnvoi, rechercheDesRelances, recherchesARattraper } from "./recherches-d1.mjs";

export const AUTEUR_RELANCE = "envois";
export const JOURS_SANS_NOUVELLES = 4;
export const ARRETES = new Set(["conclue", "suspendue"]);
const HEURE = 9;
const RATTRAPAGE = 10;

/** Le jour AAAA-MM-JJ, n jours plus tard. */
export function jourPlus(jour, n) {
  const [a, m, j] = jour.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
}

/** 9 h à Genève ce jour-là, en UTC à la minute (« 2026-12-25T08:00Z »), heure d'hiver ou d'été. */
export function neufHeures(jour) {
  const [a, m, j] = jour.split("-").map(Number);
  const heureDe = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Zurich", hour: "2-digit", hourCycle: "h23" });
  for (const decalage of [1, 2]) {
    const d = new Date(Date.UTC(a, m - 1, j, HEURE - decalage));
    if (Number(heureDe.format(d)) === HEURE) return d.toISOString().slice(0, 16) + "Z";
  }
  return new Date(Date.UTC(a, m - 1, j, HEURE - 1)).toISOString().slice(0, 16) + "Z";
}

const aujourdhui = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date());
/** Le jour de relance d'un envoi : celui choisi, sinon quatre jours après l'envoi. */
export const jourDeRelance = (e) => e.rappel || jourPlus(e.envoye, JOURS_SANS_NOUVELLES);
/** Le client a répondu : un texte, ou « Répondu » noté sans texte. */
export const repondu = (e) => !!e.repondu || !!String(e.retour || "").trim();
const plat = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, " ").trim();
/** Le bien d'un envoi : sa fiche, sinon sa référence (casse et accents ignorés). */
export const bienDeLEnvoi = (e) => (e.slug ? "s:" + e.slug : "r:" + plat(e.reference));

/** L'heure du rappel d'un envoi (UTC à la minute), ou null : un retour noté, ou l'heure déjà passée. */
export function quandRelance(e, maintenant = Date.now()) {
  if (repondu(e)) return null;
  const quand = neufHeures(jourDeRelance(e));
  return Date.parse(quand) > maintenant ? quand : null;
}

/** Par bien, l'envoi le plus récent d'une liste (le jour, puis le numéro) : lui seul suit le bien chez ce client. */
export function derniersEnvois(envois) {
  const dernier = new Map();
  for (const e of envois) {
    const k = bienDeLEnvoi(e), d = dernier.get(k);
    if (!d || e.envoye > d.envoye || (e.envoye === d.envoye && e.id > d.id)) dernier.set(k, e);
  }
  return dernier;
}

/**
 * L'état voulu de chaque envoi d'une recherche : Map(numéro → null | {quand, passee}). null : aucune relance. Par bien,
 * seul l'envoi le plus récent peut en porter une, et seulement sans réponse : un renvoi répondu couvre les précédents.
 */
export function relancesVoulues(r, maintenant = Date.now()) {
  const voulu = new Map(r.envois.map((e) => [e.id, null]));
  if (ARRETES.has(r.statut)) return voulu;
  for (const e of derniersEnvois(r.envois).values()) {
    if (repondu(e)) continue;
    const quand = neufHeures(jourDeRelance(e));
    voulu.set(e.id, { quand, passee: Date.parse(quand) <= maintenant });
  }
  return voulu;
}

// Une référence tapée à la main ne porte ni marqueur ni balise : @ [ ] < > { } et l'accent grave deviennent des espaces.
export const neutre = (t) => String(t || "").replace(/[@[\]<>{}`]/g, " ").replace(/\s+/g, " ").trim();

/** Le texte de la note : le client par son marqueur ; le bien par son titre, ou la référence tapée, en clair. */
export function texteRelance(rechercheId, e, titre = "") {
  return `Relancer @[client:${rechercheId}] pour ${neutre(titre) || neutre(e.reference) || "le bien envoyé"}`;
}

const cleDe = (courtier, envoi) => `${courtier}:envoi:${envoi}`;
const parCle = (db, courtier, cle) => db.prepare("SELECT * FROM notes WHERE cle = ?1 AND courtier = ?2").bind(cle, courtier).first();

/** La note d'un envoi : par son lien, sinon par sa clé (le lien réparé). */
async function noteDe(dbN, base, courtier, e) {
  let ligne = e.note ? await lireLigne(dbN, e.note) : null;
  if (ligne && (ligne.courtier !== courtier || ligne.auteur !== AUTEUR_RELANCE)) ligne = null;
  if (!ligne) {
    ligne = await parCle(dbN, courtier, cleDe(courtier, e.id));
    if (ligne && base) await lierNoteEnvoi(base, e.id, ligne.id);
  }
  return ligne;
}

/** Aligne la note d'un envoi sur l'état voulu ; vrai si quelque chose a été écrit. */
async function aligner(dbN, base, r, e, voulu, poser, titreDe, signales) {
  const courtier = r.courtier, maintenant = new Date().toISOString();
  const ligne = await noteDe(dbN, base, courtier, e);
  if (!voulu) {
    if (!ligne || ligne.supprimee_le) return false;
    await corbeille(dbN, ligne.id, courtier, true, maintenant);
    if (ligne.rappel_le) signales.add(ligne.id);
    return true;
  }
  if (voulu.passee || !poser) return false;
  if (ligne) {
    const restauree = !!ligne.supprimee_le;
    if (restauree) await corbeille(dbN, ligne.id, courtier, false, maintenant);
    if (!restauree && ligne.rappel_le === voulu.quand) return false;
    await reglerRappel(dbN, ligne.id, courtier, voulu.quand);
    signales.add(ligne.id);
    return true;
  }
  const n = await creer(dbN, {
    id: nouvelId(), courtier, texte: texteRelance(r.id, e, titreDe(e.slug)), liens: [], place: null, epinglee: false,
    origine: "gestion", auteur: AUTEUR_RELANCE, rappel: voulu.quand, cle: cleDe(courtier, e.id), maintenant,
  });
  await lierNoteEnvoi(base, e.id, n.id);
  // L'envoi retiré pendant ce temps : sa note ne reste pas.
  if (!(await lireEnvoi(base, r.id, e.id))) { await corbeille(dbN, n.id, courtier, true, maintenant); return true; }
  signales.add(n.id);
  return true;
}

/**
 * Met les relances d'une recherche dans l'état voulu (voir en tête). Seulement avec le module notes ; envois
 * éteint ou fermé au compte de la recherche, retire seulement. Ne lève jamais : une panne laisse une ligne au journal, et le rattrapage repassera.
 * `titreDe(slug)` : le titre d'un bien (vide s'il n'est pas connu).
 */
export async function synchroniser(env, config, base, id, { titreDe = () => "", attendre = () => {} } = {}) {
  if (!config.modules.has("notes")) return;
  const signales = new Set();
  try {
    const dbN = await baseNotes(env);
    for (let tour = 0; tour < 3; tour++) {
      const r = await rechercheDesRelances(base, id);
      if (!r) break;
      const voulu = relancesVoulues(r), poser = relancesOuvertes(config, r.courtier);
      let ecrit = false;
      for (const e of r.envois) if (await aligner(dbN, base, r, e, voulu.get(e.id), poser, titreDe, signales)) ecrit = true;
      if (!ecrit) break;
    }
  } catch (err) {
    if (!(err instanceof Conflit)) console.error("relance des envois", id, err.message);
  }
  for (const n of signales) attendre(signalerNote(env, n));
}

/**
 * Les relances d'envois qui disparaissent (un envoi retiré, une recherche supprimée) : leurs notes à la corbeille, et
 * un seul signal au socle (Alix relit alors tout ce qui a changé). `envois` : les lignes lues avant de les effacer.
 */
export async function annulerRelances(env, config, courtier, envois, attendre = () => {}) {
  if (!config.modules.has("notes") || !envois.length) return;
  let signal = null;
  try {
    const dbN = await baseNotes(env), maintenant = new Date().toISOString();
    for (const e of envois) {
      const ligne = await noteDe(dbN, null, courtier, e);
      if (!ligne || ligne.supprimee_le) continue;
      if ((await corbeille(dbN, ligne.id, courtier, true, maintenant)) && ligne.rappel_le && !signal) signal = ligne.id;
    }
  } catch (err) {
    console.error("relances retirées", envois[0]?.id, err.message);
  }
  if (signal) attendre(signalerNote(env, signal));
}

/** Le rattrapage des relances perdues d'un compte (null : tous ceux de la liste, pour l'admin), après la réponse. */
export async function rattraper(env, config, base, courtier, options = {}) {
  if (!config.modules.has("envois") || !config.modules.has("notes")) return;
  try {
    const jour = aujourdhui();
    for (const c of courtier === null ? config.comptesEnvois || [] : [courtier]) {
      for (const id of await recherchesARattraper(base, c, jourPlus(jour, -JOURS_SANS_NOUVELLES), jour, RATTRAPAGE)) {
        await synchroniser(env, config, base, id, options);
      }
    }
  } catch (err) {
    console.error("rattrapage des relances", err.message);
  }
}
