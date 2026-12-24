// Les accès nominatifs aux trois sites (Greg, vocal du 06.12.2026) : un identifiant et un mot de passe par personne,
// pour Genève, Marbella et Dubaï ; combien de fois et quand chacune entre ; un mot de passe que Greg change quand il
// veut ; un accès permanent (un avocat le garde) ou éphémère (24 heures, 7 jours ou jusqu'à une date) ; révocable.
// Tout se règle dans la gestion, ou par Alix, sans redéployer. Greg est prévenu de chaque entrée.
//
// Dans R2 (le bucket PHOTOS, lié aux trois projets Pages), sous « acces/… », que le worker ne sert jamais (le « / »
// est refusé par fichier() de _worker.js), ce qui change rarement ; les compteurs, qui changent à chaque entrée, sont
// dans D1 (gestion/compteurs.mjs) : R2 n'accepte qu'une écriture par seconde sur un même objet.
//
//   acces/personnes.json              lu par les trois sites, écrit par la gestion. Rien de lisible sur la personne :
//                                     { v, commun: { geneve, marbella, dubai }, personnes: { <id>: { ident, hash,
//                                     sites, echeance, depuis, revoque, ver, biens } } }. « ident » est l'empreinte HMAC
//                                     (ACCES_SECRET) de l'identifiant, « hash » l'empreinte PBKDF2 salée du mot de
//                                     passe (signature.mjs, la même que les comptes de la gestion), « depuis » le
//                                     moment où l'échéance a été posée, « ver » la version de ses sessions. Les
//                                     workers de Marbella et de Dubaï n'ont pas GESTION_SECRET : ils vérifient avec
//                                     ACCES_SECRET seul, sans rien connaître en clair.
//                                     « biens » (Greg, 09.12.2026) : les biens que la personne ouvre, et ceux qui
//                                     restent bloqués pour elle. null (ou absent) : tout ouvert, comme avant. Sinon
//                                     { autres: <règle>, liste: { <slug>: <règle> } }, « autres » valant pour tout bien
//                                     absent de la liste (un bien neuf, avant qu'on réponde). Une règle : "ouvert", ou
//                                     { carte: "cadenas" | "masquee", flou, texte, mdp } : la carte reste avec son
//                                     cadenas (photo floutée ou non, titre, quartier et prix visibles ou absents du
//                                     HTML) ou disparaît pour elle ; « mdp » : le mot de passe du bien sous le verrou
//                                     (gestion/acces.mjs, cles.<slug>, brûlé après usage) ouvre la fiche pour elle, ou
//                                     rien ne l'ouvre. Une règle illisible vaut le blocage par défaut : rien ne se
//                                     rouvre par erreur. Seule sa session (mp_personne) est touchée : le mot de passe
//                                     commun, un site ouvert ou public ne changent rien (_worker.js).
//   acces/flous.json                  lu par les trois sites, écrit par la gestion : { <nom d'image>: <data URI> },
//                                     la vignette floue (16 px de large, JPEG) de la photo de carte d'un bien flouté,
//                                     calculée dans le navigateur de Greg. Sans vignette, la carte n'a pas de photo.
//   acces/personnes-fiches.json       la gestion seule, chiffré (coffre.mjs, GESTION_SECRET) : { <id>: { prenom?,
//                                     nom, identifiant, mdp, hash, attente?, attenteIdentifiant?, cree, change } }. Le mot de passe s'y relit,
//                                     pour le redonner : celui dont le hash est celui de l'accès, jamais un autre.
//   acces/personnes-connexions.json   les entrées, seulement sans la liaison COMPTEURS (sinon la table
//                                     acces_connexions de D1) : { <id>: { n, premiere, derniere, sites: { <site>: n },
//                                     recentes: [[t, site], …] } } (les 50 dernières). Au mieux : une entrée qui ne
//                                     s'écrit pas est notée dans les journaux.
//
// Dans D1 (gestion/compteurs.mjs), hachés (HMAC) : les essais par paire (identifiant, adresse) et par adresse, qui
// ferment la porte ; les échecs par identifiant, toutes adresses confondues, qui ralentissent et préviennent Greg ;
// les avis de connexion, un par personne et par site toutes les dix minutes ; les avis de la veille déjà partis.
//
// Chaque écriture dans R2 est conditionnelle (etag de la lecture, ou « absent » pour la première) : deux écritures au
// même instant ne s'effacent pas ; la gestion répond 409 « réessayez », les compteurs relisent et recommencent.
//
// Le mot de passe commun de chaque site (MYPROPERTIES_ACCES ou celui de la gestion pour Genève, celui de la porte
// pour Marbella et Dubaï) reste un accès de secours tant que « commun.<site> » n'est pas false. Greg le coupe dans la
// gestion quand les accès nominatifs servent, seulement si un accès permanent ouvre ce site ; fermer une porte ou
// donner un mot de passe neuf au site le rétablit (gestion/actions.mjs).
//
// ACCES_SECRET (32 caractères au moins), le même sur les trois projets Pages : la clé des empreintes d'identifiant, des
// essais et du cookie. Sans lui, les accès nominatifs restent fermés (aucun identifiant demandé, aucun n'ouvre) et le
// mot de passe commun ouvre comme avant, même coupé.
//
// Le cookie d'une personne (mp_personne) : « <id>.<ver>.<fin>.<mac> », le mac étant le HMAC (ACCES_SECRET) de ces
// trois valeurs et du hash de son mot de passe : qui lit R2 sans la clé ne le fabrique pas. Changer le mot de passe,
// révoquer, rétablir, « Fermer les sessions » ou laisser expirer coupe les sessions ouvertes (en dix secondes au plus,
// le temps du cache) ; une session dure au plus DUREE_JETON, même prolongée à chaque page ; celle des accès de Greg
// (SANS_DECONNEXION), DUREE_SANS_FIN, repoussée à chaque page par un cookie neuf (sessionDuJeton).
//
// Importé par _worker.js (l'entrée des sites) et par gestion/actions.mjs (les routes) :
//
//   GET    /api/gestion/personnes                       { personnes: [...], commun, visites } (visites : les vues de
//                                                       chaque site sur 30 jours, gestion/compteurs.mjs)
//   POST   /api/gestion/personnes                       { prenom?, nom, identifiant, motDePasse?, sites, echeance } → la
//                                                       personne ; sans mot de passe, il est créé ici et rendu une fois
//   GET    /api/gestion/personnes/<id>/mot-de-passe     { motDePasse } (le coffre)
//   PUT    /api/gestion/personnes/<id>                  { motDePasse?, echeance?, sites?, prenom?, nom?, identifiant?,
//                                                       revoque?, biens?, biensAvant? } → la personne. « biens »
//                                                       remplace toute la liste : il part avec biensAvant, les biens
//                                                       tels qu'ils ont été lus. S'ils ont changé depuis (un blocage
//                                                       posé ailleurs), rien n'est écrit : 409 { erreur, personne }
//   PUT    /api/gestion/personnes/<id>/biens/<slug>     { regle, regleAvant? } (null : le bien suit « autres ») →
//                                                       { ok, personne } ; un seul bien, permis à Alix (« ouvre la
//                                                       villa à Mélanie »), qui n'envoie que la règle. La gestion y
//                                                       joint regleAvant, celle qu'elle a lue : si elle a changé
//                                                       depuis, rien n'est écrit : 409 { erreur, personne }
//   PUT    /api/gestion/personnes/flous                 { flous: { <nom>: <data URI> } } → { ok } (2 000 au plus)
//   POST   /api/gestion/personnes/<id>/fermer-sessions  {} → la personne : « Fermer les sessions » (Julien,
//                                                       21.12.2026), tous ses cookies coupés, sur tous les appareils ;
//                                                       seule sa version change. Dans la gestion seulement, pour un
//                                                       accès actif (409 sinon)
//   DELETE /api/gestion/personnes/<id>                  l'accès supprimé, avec son historique
//   PUT    /api/gestion/personnes/commun/<site>         { actif } → le mot de passe commun du site ouvre, ou plus
//
// Administrateur seulement. Par Alix (WhatsApp), avec les droits du compte du numéro : la liste, créer, redonner le
// mot de passe, prolonger, révoquer, ouvrir ou bloquer un bien ; le reste se fait dans la gestion. Une règle qui
// ouvre un bien par son mot de passe lui en assure un (gestion/actions.mjs, assurerMotsDePasse).

import { coffre } from "./coffre.mjs";
import { ajouter, connexionsBase, connexionsEnBase, effacerConnexionsBase, jourDe, lire as lireNombre, noterConnexionBase, retirer, visitesBase } from "./compteurs.mjs";
import { socle, versSocle } from "./socle.mjs";
import { egal, fabriquerHash, verifierMotDePasse } from "./signature.mjs";
import { CLIENT } from "../site.mjs";

export const SITES_PERSONNES = ["geneve", "marbella", "dubai"];
export const COOKIE_PERSONNE = "mp_personne";
const CLE = "acces/personnes.json";
const CLE_CONNEXIONS = "acces/personnes-connexions.json";
const CLE_FLOUS = "acces/flous.json";
const FICHES = coffre("acces/personnes-fiches.json", "personnes");
const DUREE_CACHE = 10 * 1000;
const MAX_RECENTES = 50;
const MAX_PERSONNES = 200;
// Une session dure au plus douze heures, même prolongée à chaque page : la personne ressaisit ensuite (sauf les accès
// de Greg : DUREE_SANS_FIN).
export const DUREE_JETON = 12 * 3600;
// L'accès de Greg n'est plus déconnecté (Julien, 14.12.2026, comme sa gestion) : sa session dure un an, repoussée à
// chaque page servie (sessionDuJeton, Greg le 21.12.2026 : « enlever le username and password »). Elle durait 30
// jours depuis son entrée, sans être repoussée. Les autres accès gardent les 5 minutes sans activité (_worker.js) et
// DUREE_JETON au plus.
export const DUREE_SANS_FIN = 365 * 24 * 3600;
// Greg a deux accès : 02722ae8fff0 (les trois sites) et ea8f534c8003, celui de son téléphone (Genève ; Julien,
// 15.12.2026).
const SANS_DECONNEXION = new Set(["02722ae8fff0", "ea8f534c8003"]);
export const sansDeconnexion = (id) => SANS_DECONNEXION.has(id);
const dureeJeton = (id) => (sansDeconnexion(id) ? DUREE_SANS_FIN : DUREE_JETON);
// Un accès éphémère dure au plus cinq ans : au-delà, c'est un accès permanent.
const ECHEANCE_MAX = 5 * 365 * 24 * 3600;
// Cinq échecs en quinze minutes sur un identifiant depuis une adresse, ou dix depuis une adresse, ferment la porte des
// identifiants à cette paire ou à cette adresse. Jamais à l'identifiant pour tous : un tiers qui connaît le nom ne
// ferme pas la porte à la bonne personne. Aucun plafond global non plus. Chaque essai est compté avant d'être vérifié
// (une écriture atomique dans D1) : des essais envoyés ensemble ne passent pas sous le plafond. Une adresse IPv6 se
// compte par son /64. Au troisième échec sur un identifiant qui existe, toutes adresses confondues, Greg est prévenu ;
// au-delà, l'identifiant est ralenti.
const PAR_PAIRE = 5;
const PAR_ADRESSE = 10;
const FENETRE = 15 * 60;
// Un avis de connexion au plus par personne et par site toutes les dix minutes.
const AVIS_CONNEXION = 10 * 60;
export const ECHECS_AVIS = 3;
const ID = /^[0-9a-f]{12}$/;
const HEX = /^[0-9a-f]{64}$/;
// Une alerte « la veille » seulement pour un accès qui durait plus de 24 heures quand son échéance a été posée.
const VEILLE = 24 * 3600;
// Un hash quelconque, vérifié quand l'identifiant n'existe pas : la réponse prend le même temps.
const HASH_FICTIF = "pbkdf2-sha256$100000$AAAAAAAAAAAAAAAAAAAAAA$AAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA";
const RELIRE = "Les accès viennent de changer : réessayez.";
const BIENS_CHANGES = "Les biens ont changé entre-temps. Vérifiez, puis enregistrez.";
const PAGE_PERIMEE = "Cette page n'est plus à jour. Rechargez-la.";
// Les biens par accès (Greg, 09.12.2026).
const SLUG_BIEN = /^[a-z0-9-]{1,120}$/;
const MAX_BIENS = 500;
const NOM_IMAGE = /^[A-Za-z0-9._-]{1,200}$/;
const DATA_FLOU = /^data:image\/jpeg;base64,[A-Za-z0-9+\/=]{1,4000}$/;
const MAX_FLOUS = 2000;

let cache = { expire: 0, valeur: null };
// La dernière valeur lue sans erreur : un objet illisible un instant ne rouvre ni ne ferme rien.
let dernierBon = null;

const maintenant = () => Math.floor(Date.now() / 1000);
const vide = () => ({ v: 2, commun: {}, personnes: {} });
// Rien ne se lit et rien n'a jamais été lu : le mot de passe commun coupé partout, personne n'entre.
const ferme = () => ({ v: 2, commun: Object.fromEntries(SITES_PERSONNES.map((s) => [s, false])), personnes: {} });
const conflit = () => Object.assign(new Error(RELIRE), { statut: 409 });
const condition = (etag) => (etag ? { etagMatches: etag } : new Headers({ "If-None-Match": "*" }));

/** La clé des accès nominatifs, ou "" si elle n'est pas réglée. */
const secretAcces = (env) => {
  const s = String(env?.ACCES_SECRET || "");
  return s.length >= 32 ? s : "";
};
/** Les accès nominatifs servent-ils sur ce déploiement ? Seulement avec ACCES_SECRET. */
export const accesNominatifs = (env) => !!secretAcces(env);
const fermes = () => Object.assign(new Error("Les accès nominatifs ne sont pas configurés."), { statut: 503 });

const cles = new Map();
async function hmac(env, texte) {
  const secret = secretAcces(env);
  if (!secret) throw fermes();
  let cle = cles.get(secret);
  if (!cle) {
    cle = await crypto.subtle.importKey("raw", new TextEncoder().encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
    cles.set(secret, cle);
  }
  const octets = await crypto.subtle.sign("HMAC", cle, new TextEncoder().encode(String(texte)));
  return Array.from(new Uint8Array(octets)).map((o) => o.toString(16).padStart(2, "0")).join("");
}

/** L'identifiant tel qu'on le compare : sans espace au bord, en minuscules, sans accents (Greg, 09.12.2026 :
 *  « Mélanie » était refusé). « Mélanie », « MELANIE » et « melanie » sont le même identifiant, qu'il arrive composé
 *  (NFC) ou décomposé (NFD, l'iPhone). Un identifiant sans accent reste celui d'avant, et son empreinte aussi. Coupé
 *  à 256 signes avant tout : NFKD allonge un signe jusqu'à dix-huit fois, et la page d'entrée reçoit n'importe quoi. */
export const normaliserIdentifiant = (s) => String(s ?? "").slice(0, 256).normalize("NFKD").toLowerCase().replace(/\p{M}/gu, "")
  .replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/ß/g, "ss").replace(/ø/g, "o").replace(/ł/g, "l").replace(/đ/g, "d").trim();
const empreinteIdentifiant = (env, s) => hmac(env, "identifiant:" + normaliserIdentifiant(s));

// ─── Les mots de passe ──────────────────────────────────────────

// 32 signes, sans ceux qui se confondent (l et 1, o et 0) : 5 bits chacun, 16 signes, 80 bits. En quatre groupes de
// quatre, pour se lire et se dicter. Le même que celui de la gestion (app/acces.js).
export const SIGNES = "abcdefghijkmnpqrstuvwxyz23456789";
export function genererMotDePasseAcces() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (o) => SIGNES[o % 32]).join("").replace(/(.{4})(?=.)/g, "$1-");
}

/** Un mot de passe créé par la gestion, tel qu'il a pu être recopié ou dicté (Greg, 12.12.2026 : trois refus sur un
 *  identifiant) : sans ses tirets, avec des espaces, un tiret long ou des majuscules. Rend sa forme exacte, en quatre
 *  groupes de quatre ; null si la saisie n'est pas seize signes de SIGNES. Rien n'y perd : ces mots de passe n'ont ni
 *  majuscule ni autre signe, les 80 bits restent. Un mot de passe choisi, lui, se compare toujours tel quel. */
const SEIZE_SIGNES = new RegExp(`^[${SIGNES}]{16}$`);
export function formeCreee(saisi) {
  const nu = String(saisi ?? "").slice(0, 128).replace(/[\s\p{Pd}\u2212_.]/gu, "").toLowerCase();
  return SEIZE_SIGNES.test(nu) ? nu.replace(/(.{4})(?=.)/g, "$1-") : null;
}

// Des mots de passe de douze caractères et plus parmi les plus essayés, comparés en minuscules et sans ponctuation.
const COURANTS = new Set([
  "123456789012", "1234567890123", "12345678901234", "123456789123", "098765432109", "111111111111", "000000000000",
  "123123123123", "121212121212", "112233445566", "1q2w3e4r5t6y", "1qaz2wsx3edc", "qwertyuiop12", "qwertyuiop123",
  "qwerty123456", "qwertyqwerty", "azertyuiop12", "azertyuiop123", "azerty123456", "azertyazerty", "abcdefghijkl",
  "abc123456789", "abcd12345678", "password1234", "password12345", "password123456", "passwordpassword", "passw0rd1234",
  "motdepasse12", "motdepasse123", "motdepasse1234", "motdepasse2025", "motdepasse2026", "motdepasse2027",
  "iloveyou1234", "welcome12345", "bienvenue123", "bienvenue1234", "changeme1234", "letmein12345", "administrator",
  "admin1234567", "admin12345678", "adminadmin12", "megga1234567",
  // Ceux qui nomment le client ou ses villes (site.mjs, mots_faibles).
  ...CLIENT.mots_faibles,
]);
/** Le mot de passe d'un accès : douze caractères au moins, et pas un des plus courants. */
export function erreurMotDePasseAcces(m) {
  if (typeof m !== "string" || m.trim().length < 12) return "Douze caractères au moins pour le mot de passe.";
  if (m.length > 128) return "Le mot de passe est trop long.";
  const nu = m.toLowerCase().replace(/[^a-z0-9]/g, "");
  if (COURANTS.has(nu) || new Set(nu).size < 4) return "Ce mot de passe est trop courant.";
  return null;
}

// ─── Lire et écrire ─────────────────────────────────────────────

async function lireJson(env, cle) {
  const objet = await env.PHOTOS.get(cle);
  if (!objet) return { valeur: null, etag: null };
  return { valeur: JSON.parse(new TextDecoder().decode(await new Response(objet.body).arrayBuffer())), etag: objet.etag || null };
}

/** Écrit sous condition ; rend false si l'objet a changé, ou si R2 refuse l'écriture (une par seconde par objet :
 *  429, code 10058) : l'appelant relit, ou répond « réessayez ». */
async function ecrireJson(env, cle, valeur, etag) {
  try {
    const r = await env.PHOTOS.put(cle, new TextEncoder().encode(JSON.stringify(valeur)),
      { httpMetadata: { contentType: "application/json" }, onlyIf: condition(etag) });
    return r !== null;
  } catch (e) {
    console.error("écriture refusée", cle, e.message);
    return false;
  }
}

/** Un compteur (connexions, essais, avis) : un objet abîmé se lit vide, et sera remplacé à la prochaine écriture,
 *  plutôt que de bloquer les écritures conditionnelles pour toujours. Un stockage qui ne répond pas lève. */
async function lireCompteur(env, cle) {
  const objet = await env.PHOTOS.get(cle);
  if (!objet) return { valeur: {}, etag: null, abime: false };
  const texte = new TextDecoder().decode(await new Response(objet.body).arrayBuffer());
  try {
    const valeur = JSON.parse(texte);
    if (valeur && typeof valeur === "object" && !Array.isArray(valeur)) return { valeur, etag: objet.etag || null, abime: false };
  } catch {}
  console.error("compteur abîmé, remplacé", cle);
  return { valeur: {}, etag: objet.etag || null, abime: true };
}

/** Un compteur changé par `changer(valeur)` (qui rend la nouvelle valeur, ou undefined pour ne rien écrire), relu et
 *  réécrit si un autre l'a changé entre-temps ; trois essais. Rend true si la valeur voulue est écrite. */
async function modifierJson(env, cle, changer) {
  for (let essai = 0; essai < 3; essai++) {
    const { valeur, etag, abime } = await lireCompteur(env, cle);
    const neuve = changer(valeur);
    if (neuve === undefined) return true;
    // Abîmé et sans etag : remplacé sans condition, comme avant les écritures conditionnelles.
    if (abime && !etag) {
      await env.PHOTOS.put(cle, new TextEncoder().encode(JSON.stringify(neuve)), { httpMetadata: { contentType: "application/json" } });
      return true;
    }
    if (await ecrireJson(env, cle, neuve, etag)) return true;
  }
  return false;
}

// ─── Les biens par accès (Greg, 09.12.2026) ─────────────────────

/** Le blocage par défaut : la carte reste avec son cadenas, photo nette, texte visible, le mot de passe du bien ouvre. */
export const BLOCAGE = Object.freeze({ carte: "cadenas", flou: false, texte: true, mdp: true });

/** Une règle saisie : "ouvert", un blocage complet, ou null si elle ne se lit pas. */
function regleSaisie(r) {
  if (r === "ouvert") return "ouvert";
  if (!r || typeof r !== "object" || Array.isArray(r)) return null;
  if (!["cadenas", "masquee"].includes(r.carte) || ![r.flou, r.texte, r.mdp].every((v) => typeof v === "boolean")) return null;
  return { carte: r.carte, flou: r.flou, texte: r.texte, mdp: r.mdp };
}
/** Une règle lue dans R2 : illisible, elle vaut le blocage par défaut, jamais « ouvert ». */
const regleLue = (r) => regleSaisie(r) || { ...BLOCAGE };

/** Le champ « biens » lu dans R2 : null (tout ouvert) s'il est absent ; illisible en entier, tout bloqué. */
function biensLus(b) {
  if (b === null || b === undefined) return null;
  const bloques = () => ({ autres: { ...BLOCAGE }, liste: {} });
  if (typeof b !== "object" || Array.isArray(b) || !b.liste || typeof b.liste !== "object" || Array.isArray(b.liste)) return bloques();
  const entrees = Object.entries(b.liste).filter(([slug]) => SLUG_BIEN.test(slug));
  if (entrees.length > MAX_BIENS) return bloques();
  return { autres: regleLue(b.autres), liste: Object.fromEntries(entrees.map(([slug, r]) => [slug, regleLue(r)])) };
}

/** Le champ « biens » saisi dans la gestion : { biens } (null pour tout ouvrir), ou { erreur }. */
function biensSaisis(b) {
  if (b === null) return { biens: null };
  const illisible = { erreur: "Le réglage des biens est illisible." };
  if (!b || typeof b !== "object" || Array.isArray(b) || !b.liste || typeof b.liste !== "object" || Array.isArray(b.liste)) return illisible;
  const autres = regleSaisie(b.autres);
  const entrees = Object.entries(b.liste);
  if (!autres || entrees.some(([slug, r]) => !SLUG_BIEN.test(slug) || !regleSaisie(r))) return illisible;
  if (entrees.length > MAX_BIENS) return { erreur: "Trop de biens dans la liste." };
  return { biens: { autres, liste: Object.fromEntries(entrees.map(([slug, r]) => [slug, regleSaisie(r)])) } };
}

/** Deux réglages de biens, propres (biensLus, biensSaisis), disent-ils la même chose ? L'ordre des biens ne compte pas,
 *  « tout ouvert » s'écrit null ou une liste vide, et un bien dit ouvert n'ajoute rien quand les autres le sont. */
function memesBiens(a, b) {
  const signe = (x) => {
    const autres = x?.autres ?? "ouvert";
    return JSON.stringify([autres, Object.entries(x?.liste ?? {}).filter(([, r]) => r !== "ouvert" || autres !== "ouvert").sort(([m], [n]) => (m < n ? -1 : 1))]);
  };
  return signe(a) === signe(b);
}

/** La règle d'un bien pour une personne : "ouvert", ou son blocage. */
export function regleDuBien(p, slug) {
  if (!p?.biens) return "ouvert";
  return Object.hasOwn(p.biens.liste, slug) ? p.biens.liste[slug] : p.biens.autres;
}

/** Le mot de passe du bien (le verrou de son site) ouvre-t-il la fiche bloquée ? Seulement une carte avec cadenas. */
export const ouvreParMotDePasse = (regle) => regle !== "ouvert" && regle.carte === "cadenas" && regle.mdp === true;

/** Une règle au moins qui demande le mot de passe d'un bien : « autres » ou un bien de la liste. */
const demandeUnMotDePasse = (biens) => !!biens && (ouvreParMotDePasse(biens.autres) || Object.values(biens.liste).some(ouvreParMotDePasse));

/** Le jeton qui remplace le slug d'un bien sur la carte d'une personne quand son texte est caché : les 16 premiers
 *  signes du HMAC (ACCES_SECRET) de « carte:<id>:<slug> ». Il ne se résout que pour elle (_worker.js). */
export async function jetonCarte(env, id, slug) {
  return (await hmac(env, `carte:${id}:${slug}`)).slice(0, 16);
}

let cacheFlous = { expire: 0, valeur: {} };
let flousBons = null;
const flousPropres = (lu) => Object.fromEntries(Object.entries(lu && typeof lu === "object" && !Array.isArray(lu) ? lu : {})
  .filter(([nom, uri]) => NOM_IMAGE.test(nom) && typeof uri === "string" && DATA_FLOU.test(uri)));

/** Les vignettes floues (acces/flous.json), pour les sites : gardées dix secondes ; illisibles, les dernières lues. */
export async function lireFlous(env) {
  if (cacheFlous.expire > Date.now()) return cacheFlous.valeur;
  let valeur = flousBons || {};
  if (env.PHOTOS) {
    try {
      valeur = flousPropres((await lireJson(env, CLE_FLOUS)).valeur);
      flousBons = valeur;
    } catch (e) {
      console.error("flous", e.message);
    }
  }
  cacheFlous = { expire: Date.now() + DUREE_CACHE, valeur };
  return valeur;
}

function nettoyer(lu) {
  const valeur = vide();
  if (!lu || typeof lu !== "object") return valeur;
  for (const s of SITES_PERSONNES) if (lu.commun?.[s] === false) valeur.commun[s] = false;
  for (const [id, p] of Object.entries(lu.personnes && typeof lu.personnes === "object" ? lu.personnes : {})) {
    if (!ID.test(id) || !p || !HEX.test(String(p.ident)) || !String(p.hash || "").startsWith("pbkdf2-sha256$")) continue;
    valeur.personnes[id] = {
      ident: p.ident, hash: p.hash,
      sites: (Array.isArray(p.sites) ? p.sites : []).filter((s) => SITES_PERSONNES.includes(s)),
      echeance: Number.isInteger(p.echeance) ? p.echeance : null,
      depuis: Number.isInteger(p.depuis) ? p.depuis : null,
      revoque: Number.isInteger(p.revoque) ? p.revoque : null,
      ver: Number.isInteger(p.ver) ? p.ver : 0,
      biens: biensLus(p.biens),
    };
  }
  return valeur;
}

/** Pour la gestion : l'état et son etag. Lève (503) si le stockage manque ou si l'objet ne se lit pas ; jamais un état
 *  vide qu'une écriture viendrait poser sur les accès existants. Absent, l'état est vide (personne encore). */
async function lireEtat(env) {
  if (!env.PHOTOS) throw Object.assign(new Error("Le stockage des accès n'est pas configuré."), { statut: 503 });
  try {
    const { valeur, etag } = await lireJson(env, CLE);
    return { valeur: nettoyer(valeur), etag };
  } catch (e) {
    console.error("personnes", e.message);
    throw Object.assign(new Error("Les accès sont illisibles pour l'instant."), { statut: 503 });
  }
}

/** Pour les sites : { commun, personnes }. Objet absent : vide, le mot de passe commun ouvre. Illisible : la dernière
 *  valeur lue, sinon tout fermé (le mot de passe commun coupé, aucune personne). */
export async function lirePersonnes(env, { frais = false } = {}) {
  if (!frais && cache.valeur && cache.expire > Date.now()) return cache.valeur;
  let valeur = vide();
  if (env.PHOTOS) {
    try {
      valeur = nettoyer((await lireJson(env, CLE)).valeur);
      dernierBon = valeur;
    } catch (e) {
      console.error("personnes", e.message);
      valeur = dernierBon || ferme();
    }
  }
  cache = { expire: Date.now() + DUREE_CACHE, valeur };
  return valeur;
}

async function ecrirePersonnes(env, valeur, etag) {
  if (!(await ecrireJson(env, CLE, valeur, etag))) throw conflit();
  cache = { expire: Date.now() + DUREE_CACHE, valeur };
  dernierBon = valeur;
}

/** Les fiches (coffre) changées par `changer(fiches)` ; relues et réécrites si elles ont changé entre-temps. */
async function modifierFiches(env, changer) {
  for (let essai = 0; essai < 3; essai++) {
    const { valeur, etag } = await FICHES.lireAvecEtag(env);
    // Une écriture refusée par R2 (une par seconde sur un même objet) est un conflit comme un autre : on relit.
    const ecrit = await FICHES.ecrireSi(env, changer({ ...(valeur || {}) }), etag).catch((e) => {
      console.error("fiches d'accès", e.message);
      return false;
    });
    if (ecrit) return;
  }
  throw conflit();
}

/** Pour les tests : oublier ce qui a été lu. */
export function oublierPersonnes() {
  cache = { expire: 0, valeur: null };
  dernierBon = null;
  veilleSuivante = 0;
  cacheFlous = { expire: 0, valeur: {} };
  flousBons = null;
}

/** active, expiree ou revoquee. */
export function etatDe(p, t = maintenant()) {
  if (p.revoque) return "revoquee";
  if (p.echeance && p.echeance <= t) return "expiree";
  return "active";
}
const ouvre = (p, site, t) => etatDe(p, t) === "active" && p.sites.includes(site);
const permanentSur = (p, site, t) => ouvre(p, site, t) && !p.echeance;

/** Le mot de passe commun du site ouvre-t-il encore ? Oui tant que Greg ne l'a pas coupé. Coupé, il le reste, même
 *  sans ACCES_SECRET : la gestion le signale alors sur la page Accès. */
export async function motCommunActif(env, site) {
  return (await lirePersonnes(env)).commun[site] !== false;
}

/** Au moins une personne peut entrer sur ce site : la page du mot de passe demande alors l'identifiant. */
export async function personnesDuSite(env, site) {
  if (!accesNominatifs(env)) return false;
  const t = maintenant();
  return Object.values((await lirePersonnes(env)).personnes).some((p) => ouvre(p, site, t));
}

// ─── Entrer ─────────────────────────────────────────────────────

const macDe = async (env, id, p, fin) => (await hmac(env, `session:${id}:${p.ver}:${fin}:${p.hash}`)).slice(0, 40);

/** La valeur du cookie d'une personne : son id, la version de ses sessions, leur fin et leur empreinte. */
export async function jetonPersonne(env, id, p, t = maintenant()) {
  const fin = Math.min(t + dureeJeton(id), p.echeance || Infinity);
  return `${id}.${p.ver}.${fin}.${await macDe(env, id, p, fin)}`;
}

/** L'identifiant et le mot de passe saisis sur ce site : { id, jeton } si la personne y entre ; { id, bon: true } si
 *  le mot de passe est le bon mais que l'accès n'ouvre pas ce site (pas ce site, expiré, révoqué) : ce n'est pas un
 *  mot de passe refusé ; { id } pour un mauvais mot de passe ; {} pour un identifiant inconnu, ou sans ACCES_SECRET. */
export async function connecterPersonne(env, site, identifiant, motDePasse) {
  if (!accesNominatifs(env)) return {};
  const cherche = await empreinteIdentifiant(env, identifiant);
  const t = maintenant();
  // L'état frais : un accès révoqué ou un mot de passe changé à l'instant ne doit plus ouvrir.
  const { personnes } = await lirePersonnes(env, { frais: true });
  let trouvee = null;
  for (const [id, p] of Object.entries(personnes)) if (egal(p.ident, cherche)) trouvee = [id, p];
  const saisi = String(motDePasse ?? "");
  const hash = trouvee ? trouvee[1].hash : HASH_FICTIF;
  let bon = await verifierMotDePasse(saisi, hash);
  // Refusé tel quel : la même saisie, remise à la forme d'un mot de passe créé (formeCreee). Identifiant connu ou non,
  // la seconde vérification se fait : la réponse prend le même temps.
  const creee = bon ? null : formeCreee(saisi);
  if (creee && creee !== saisi) bon = await verifierMotDePasse(creee, hash);
  if (!trouvee) return {};
  if (!bon) return { id: trouvee[0] };
  if (!ouvre(trouvee[1], site, t)) return { id: trouvee[0], bon: true };
  return { id: trouvee[0], jeton: await jetonPersonne(env, trouvee[0], trouvee[1], t) };
}

/** Le cookie d'une personne, sur ce site : { id, p, t } s'il ouvre encore (p : la fiche lue pour le vérifier), sinon
 *  null. */
async function verifierJeton(env, site, jeton) {
  const [id, ver, fin, mac, reste] = String(jeton || "").split(".");
  if (reste !== undefined || !ID.test(id || "") || !/^\d{1,9}$/.test(ver || "") || !/^\d{1,12}$/.test(fin || "") || !mac) return null;
  const t = maintenant();
  if (Number(fin) <= t || Number(fin) > t + dureeJeton(id) || !accesNominatifs(env)) return null;
  const p = (await lirePersonnes(env)).personnes[id];
  if (!p || p.ver !== Number(ver) || !ouvre(p, site, t)) return null;
  return egal(await macDe(env, id, p, Number(fin)), mac) ? { id, p, t } : null;
}

/** Le cookie d'une personne, sur ce site : son id s'il ouvre encore, sinon null. */
export async function personneDuJeton(env, site, jeton) {
  return (await verifierJeton(env, site, jeton))?.id || null;
}

/** Le cookie d'une personne, sur ce site : { id, jeton } s'il ouvre encore, sinon null. `jeton` est un cookie neuf pour
 *  un accès qui n'est pas déconnecté (sansDeconnexion) : sa fin repoussée d'un an (DUREE_SANS_FIN, jamais au-delà de
 *  son échéance), à chaque page servie ; null pour tout autre accès, qui garde son cookie. Le cookie neuf est frappé
 *  sur la fiche même qui a vérifié l'ancien (une seule lecture) : un mot de passe changé, une révocation ou un
 *  rétablissement entre deux lectures ne donnent jamais à un ancien cookie un jeton valable sous le nouvel état. */
export async function sessionDuJeton(env, site, jeton) {
  const v = await verifierJeton(env, site, jeton);
  if (!v) return null;
  return { id: v.id, jeton: sansDeconnexion(v.id) ? await jetonPersonne(env, v.id, v.p, v.t) : null };
}

/** Une entrée de plus pour cette personne sur ce site : dans D1 (gestion/compteurs.mjs), sinon dans R2 au mieux. Une
 *  entrée qui ne se compte pas n'empêche jamais d'entrer. */
export async function noterConnexion(env, id, site) {
  try {
    const t = maintenant();
    if (connexionsEnBase(env)) return await noterConnexionBase(env, id, site, t);
    if (!env.PHOTOS) return;
    const ecrit = await modifierJson(env, CLE_CONNEXIONS, (toutes) => {
      const avant = toutes[id] || { n: 0, premiere: t, derniere: 0, sites: {}, recentes: [] };
      return { ...toutes, [id]: {
        n: (avant.n || 0) + 1, premiere: avant.premiere || t, derniere: t,
        sites: { ...avant.sites, [site]: ((avant.sites || {})[site] || 0) + 1 },
        recentes: [...(Array.isArray(avant.recentes) ? avant.recentes : []), [t, site]].slice(-MAX_RECENTES),
      } };
    });
    if (!ecrit) console.error("connexions : entrée non comptée");
  } catch (e) {
    console.error("connexions", e.message);
  }
}

/** Les entrées de chacun, pour la gestion (D1, sinon R2). */
async function lireConnexions(env) {
  try {
    if (connexionsEnBase(env)) return await connexionsBase(env, MAX_RECENTES);
    return (await lireJson(env, CLE_CONNEXIONS)).valeur || {};
  } catch (e) {
    console.error("connexions", e.message);
    return {};
  }
}

/** Les visites des sites sur 30 jours, pour la page Accès : { jour (aujourd'hui, à Genève), sites: { <site>: { <jour>:
 *  vues } } } ; null sans la liaison COMPTEURS ou si D1 ne répond pas (la page Accès s'affiche sans elles). */
async function lireVisites(env) {
  try {
    const ms = Date.now();
    const sites = await visitesBase(env, 30, ms);
    return sites ? { jour: jourDe(ms), sites } : null;
  } catch (e) {
    console.error("visites", e.message);
    return null;
  }
}

/** L'avis d'une entrée, au plus un par personne et par site toutes les dix minutes. */
export async function prevenirConnexion(env, id, site) {
  const [n] = await ajouter(env, [`c:${id}:${site}`], AVIS_CONNEXION);
  if (n !== 1) return false;
  return prevenir(env, { evenement: "connexion", id, site });
}

// ─── Les essais ─────────────────────────────────────────────────

// Une adresse IPv6 se compte par son préfixe /64 : un abonné en a souvent des milliers, toutes dans le même /64.
export const adresseDe = (request) => normaliserAdresse(request.headers.get("CF-Connecting-IP"));
/** L'adresse telle qu'elle se compte : en minuscules, une IPv6 réduite à son /64. */
export function normaliserAdresse(adresse) {
  const brute = String(adresse || "inconnue").trim().toLowerCase();
  if (!brute.includes(":")) return brute;
  const [tete, queue] = brute.split("::");
  const a = tete ? tete.split(":") : [], b = queue !== undefined && queue ? queue.split(":") : [];
  const groupes = queue === undefined ? a : [...a, ...Array(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b];
  return groupes.slice(0, 4).map((g) => (g || "0").replace(/^0+(?=.)/, "")).join(":") + "::/64";
}
const hache = async (env, genre, texte) => (await hmac(env, `essai-${genre}:${texte}`)).slice(0, 24);
async function clesEssai(request, env, identifiant) {
  const hi = await hache(env, "identifiant", normaliserIdentifiant(identifiant));
  const ha = await hache(env, "adresse", adresseDe(request));
  return { hi: "i:" + hi, ha: "a:" + ha, hp: "p:" + (await hache(env, "paire", `${hi}:${ha}`)) };
}
// Le ralentissement d'un identifiant, toutes adresses confondues, à partir du troisième échec : 200 ms de plus par
// échec, trois secondes au plus. Il retarde la réponse, bonne ou mauvaise : il ne ferme jamais la porte au bon mot de
// passe, mais rend un essai à la chaîne lent.
const RALENTI_PAS = 200;
const RALENTI_MAX = 3000;
export const ralentissement = (echecs) => Math.min(RALENTI_MAX, Math.max(0, echecs - 2) * RALENTI_PAS);

/** Un essai de plus pour cette paire (identifiant, adresse) et cette adresse, compté avant la vérification
 *  (gestion/compteurs.mjs, une seule écriture atomique) : rend la réservation, à rendre par libererEssaiPersonne si
 *  l'essai n'est pas un échec, ou null si la porte est fermée à ce visiteur. Attend d'abord le ralentissement de
 *  l'identifiant. */
export async function reserverEssaiPersonne(request, env, identifiant) {
  const cles = await clesEssai(request, env, identifiant);
  const [[paire, adresse], echecs] = await Promise.all([ajouter(env, [cles.hp, cles.ha], FENETRE), lireNombre(env, cles.hi, FENETRE)]);
  const attente = ralentissement(echecs);
  if (attente) await new Promise((ok) => setTimeout(ok, attente));
  if (paire > PAR_PAIRE || adresse > PAR_ADRESSE) return null;
  return cles;
}

/** L'essai réservé n'était pas un échec (la personne entre, ou son mot de passe était le bon) : il ne compte plus. */
export async function libererEssaiPersonne(env, cles) {
  if (!cles?.hp) return;
  await retirer(env, [cles.hp, cles.ha], FENETRE);
}

/** Un mot de passe refusé pour cet identifiant, toutes adresses confondues (l'essai, lui, est déjà compté) : rend le
 *  nombre d'échecs de l'identifiant dans la fenêtre. */
export async function noterEchecPersonne(env, cles) {
  if (!cles?.hi) return 0;
  return (await ajouter(env, [cles.hi], FENETRE))[0];
}

// ─── Prévenir Greg ──────────────────────────────────────────────

/** Un avis à Greg sur WhatsApp, par Alix : une entrée (connexion), la veille d'une échéance (veille), trois échecs sur
 *  un identifiant (echecs). Le site ne connaît pas les noms (Marbella et Dubaï n'ont pas GESTION_SECRET) : il envoie
 *  l'id, qu'Alix retrouve dans la gestion. Par le socle (Alix y répond depuis le 16.11.2026) ; sans socle réglé,
 *  rien ne part. Le socle répond 502 quand il n'a pas pu l'envoyer (rien n'est noté « vu » là-bas) : sur un 502 ou
 *  une erreur réseau, un second essai, court, une seule fois (toujours après la réponse, dans le waitUntil). Un avis
 *  qui ne part pas est noté dans les journaux, et n'empêche jamais rien. */
const REESSAI_AVIS = 300;
export async function prevenir(env, avis) {
  const corps = { ...avis, t: avis.t || maintenant() };
  if (!socle(env)) {
    console.error("avis accès : socle non réglé");
    return false;
  }
  for (let essai = 0; essai < 2; essai++) {
    if (essai) await new Promise((ok) => setTimeout(ok, REESSAI_AVIS));
    try {
      const r = await versSocle(env, "acces", corps);
      if (r.ok) return true;
      console.error("avis accès, socle", r.status);
      if (r.status !== 502 && r.status !== 503) return false; // 503 : la porte ne joint pas le conteneur (réveil)
    } catch (e) {
      console.error("avis accès", e.message);
    }
  }
  return false;
}

// Une fois par isolat et par dix minutes au plus : les accès éphémères qui finissent dans les 24 heures, et dont
// l'avis n'est pas encore parti. Seulement ceux qui duraient plus de 24 heures quand leur échéance a été posée (créés
// ou prolongés) : un accès de 24 heures ne s'annonce pas « la veille » dès sa création. L'avis est noté avant de
// partir, dans D1 (gestion/compteurs.mjs, une écriture atomique : un seul site l'envoie) ; s'il ne part pas, la note
// est retirée et il repart au prochain passage. Le socle lance aussi ce passage, toutes les heures, en lisant la
// liste des accès (GET /personnes).
let veilleSuivante = 0;
export async function veillerEcheances(env, site) {
  if (Date.now() < veilleSuivante) return;
  veilleSuivante = Date.now() + 10 * 60 * 1000;
  try {
    const t = maintenant();
    const proches = Object.entries((await lirePersonnes(env)).personnes)
      .filter(([, p]) => etatDe(p, t) === "active" && p.echeance && p.echeance - t <= VEILLE && p.echeance - (p.depuis || 0) > VEILLE);
    for (const [id, p] of proches) {
      const cle = `v:${id}:${p.echeance}`;
      const [n] = await ajouter(env, [cle], 2 * VEILLE);
      if (n !== 1) continue;
      if (!(await prevenir(env, { evenement: "veille", id, site, echeance: p.echeance }))) await retirer(env, [cle], 2 * VEILLE);
    }
  } catch (e) {
    console.error("veille des accès", e.message);
  }
}

// ─── La gestion ──────────────────────────────────────────────────

/** Le mot de passe de la fiche qui ouvre cet accès : celui dont le hash est celui de l'accès (le mot de passe rangé,
 *  ou celui en attente quand l'accès a été écrit sans que la fiche soit mise au propre), sinon null. */
function motDePasseQuiOuvre(fiche, p) {
  if (!fiche) return null;
  for (const c of [fiche.attente, fiche]) if (c?.mdp && c.hash && egal(c.hash, p.hash)) return c.mdp;
  return null;
}
/** La fiche, son mot de passe en attente rangé au propre s'il est celui de l'accès (l'accès a été écrit). Sinon
 *  l'attente reste : l'accès est peut-être en train de s'écrire ; elle ne sera jamais redonnée tant que son hash
 *  n'est pas celui de l'accès. */
function ranger(fiche, p) {
  return rangerIdentifiant(rangerMotDePasse(fiche, p), p);
}
function rangerMotDePasse(fiche, p) {
  if (!fiche?.attente || !fiche.attente.hash || !egal(fiche.attente.hash, p.hash)) return fiche || {};
  const { attente, ...reste } = fiche;
  return { ...reste, mdp: attente.mdp, hash: attente.hash, change: attente.change || reste.change };
}
/** Un identifiant corrigé attend de même (Greg, 09.12.2026) : rangé quand son empreinte est celle de l'accès. */
function rangerIdentifiant(fiche, p) {
  const a = fiche.attenteIdentifiant;
  if (!a?.ident || !egal(a.ident, p.ident)) return fiche;
  const { attenteIdentifiant, ...reste } = fiche;
  return { ...reste, identifiant: a.identifiant };
}

const nouvelId = () => Array.from(crypto.getRandomValues(new Uint8Array(6)), (o) => o.toString(16).padStart(2, "0")).join("");
const IDENTIFIANT = /^[a-z0-9][a-z0-9._@-]{1,63}$/;

function erreurIdentifiant(s) {
  if (!IDENTIFIANT.test(normaliserIdentifiant(s))) return "Identifiant de 2 à 64 caractères : lettres, chiffres, point, tiret, @.";
  return null;
}
/** Le prénom et le nom saisis : { prenom, nom }, ou { erreur } si les deux manquent. Sans prénom, « nom » est le
 *  nom entier (Alix, les accès d'avant). */
function lireNom(corps) {
  const prenom = String(corps.prenom ?? "").trim().slice(0, 80), nom = String(corps.nom ?? "").trim().slice(0, 80);
  return prenom || nom ? { prenom, nom } : { erreur: "Indiquez le nom de la personne." };
}
function erreurSites(sites) {
  if (!Array.isArray(sites) || !sites.length || sites.some((s) => !SITES_PERSONNES.includes(s))) return "Choisissez au moins un site.";
  return null;
}
/** null pour un accès permanent ; sinon une échéance en secondes, dans le futur et à moins de cinq ans. */
function lireEcheance(v) {
  if (v === null) return { echeance: null };
  const t = maintenant();
  if (!Number.isInteger(v) || v <= t) return { erreur: "L'échéance doit être dans le futur." };
  if (v > t + ECHEANCE_MAX) return { erreur: "Une échéance à plus de cinq ans : choisissez un accès permanent." };
  return { echeance: v };
}

/** Ce que la gestion montre d'une personne : jamais son hash ni son mot de passe. « nom » est le prénom et le nom
 *  ensemble ; un accès créé avant le 09.12.2026 n'a que « nom ». */
function vue(id, p, fiche = {}, c = {}) {
  const t = maintenant();
  const recentes = (Array.isArray(c.recentes) ? c.recentes : []).filter((x) => Array.isArray(x) && Number.isInteger(x[0]));
  return {
    id, nom: [fiche.prenom, fiche.nom].filter(Boolean).join(" "), prenom: fiche.prenom || "", famille: fiche.nom || "",
    identifiant: fiche.identifiant || "", sites: p.sites,
    type: p.echeance ? "ephemere" : "permanent", echeance: p.echeance, etat: etatDe(p, t), revoque: p.revoque,
    cree: fiche.cree || null, change: fiche.change || null,
    connexions: c.n || 0, derniere: c.derniere || null, sept: recentes.filter(([x]) => x > t - 7 * 24 * 3600).length,
    recentes: recentes.slice(-10).reverse(),
    biens: p.biens ?? null,
  };
}

// Sur un site dont le mot de passe commun est coupé, il reste toujours un accès permanent : sans lui, la fin du dernier
// accès éphémère fermerait le site à tout le monde, sans un signe. Révoquer, supprimer, rendre éphémère ou retirer de
// ce site le dernier accès permanent est refusé.
const DERNIER = "C'est le dernier accès permanent de ce site : rétablissez d'abord le mot de passe commun.";
function dernierAcces(avant, id, neuve) {
  const t = maintenant();
  const permanents = (personnes, s) => Object.values(personnes).filter((p) => permanentSur(p, s, t)).length;
  const apres = { ...avant.personnes };
  if (neuve) apres[id] = neuve;
  else delete apres[id];
  return SITES_PERSONNES.some((s) => avant.commun[s] === false && permanents(avant.personnes, s) > 0 && permanents(apres, s) === 0);
}

/** Fermer une porte ou donner un mot de passe neuf au site (gestion/actions.mjs) : son mot de passe commun ouvre de
 *  nouveau. */
export async function retablirCommun(env, site) {
  if (!SITES_PERSONNES.includes(site)) return;
  for (let essai = 0; essai < 3; essai++) {
    const { valeur, etag } = await lireEtat(env);
    if (valeur.commun[site] !== false) return;
    const commun = { ...valeur.commun };
    delete commun[site];
    try {
      await ecrirePersonnes(env, { ...valeur, commun }, etag);
      return;
    } catch (e) {
      if (e.statut !== 409) throw e;
    }
  }
  throw conflit();
}

/** L'état du mot de passe commun des trois sites, pour Réglages : { geneve: true, … }. */
export async function etatCommun(env) {
  const { commun } = await lirePersonnes(env);
  return Object.fromEntries(SITES_PERSONNES.map((s) => [s, commun[s] !== false]));
}

export const relevantDesPersonnes = (route) => route === "/personnes"
  || /^\/personnes\/(?:[0-9a-f]{12}(?:\/mot-de-passe|\/fermer-sessions|\/biens\/[a-z0-9-]{1,120})?|commun\/[a-z]+|flous)$/.test(route);

// Ce qu'Alix peut changer d'un accès : prolonger (une échéance), révoquer.
const PAR_ALIX = new Set(["echeance", "revoque"]);

/** Les routes de la gestion. `json` vient de serveur.mjs, passé par actions.mjs (pas d'import circulaire).
 *  `assurerMotsDePasse(p)` (actions.mjs, qui lit les annonces) donne un mot de passe de verrou aux biens que la
 *  personne ouvre par mot de passe ; au mieux : la règle est écrite même s'il échoue, et le bien reste fermé. */
export async function personnesRoute(request, env, route, session, json, { attendre = () => {}, assurerMotsDePasse = null } = {}) {
  if (session.role !== "admin") return json({ erreur: "Réservé à l'administrateur de l'agence." }, 403);
  const alix = session.via === "alix";
  const dansLaGestion = () => json({ erreur: "Cela se fait dans la gestion." }, 403);
  const assurer = async (p) => {
    if (!assurerMotsDePasse) return;
    try {
      await assurerMotsDePasse(p);
    } catch (e) {
      console.error("mots de passe des biens réservés", e.message);
    }
  };
  const methode = request.method;
  try {
    const { valeur: avant, etag } = await lireEtat(env);

    if (route === "/personnes" && methode === "GET") {
      const fiches = (await FICHES.lire(env)) || {};
      const [connexions, visites] = await Promise.all([lireConnexions(env), lireVisites(env)]);
      const personnes = Object.entries(avant.personnes).map(([id, p]) => vue(id, p, ranger(fiches[id], p), (connexions || {})[id]))
        .sort((a, b) => (a.etat === "active" ? 0 : 1) - (b.etat === "active" ? 0 : 1) || a.nom.localeCompare(b.nom, "fr"));
      attendre(veillerEcheances(env, "geneve"));
      return json({ personnes, commun: Object.fromEntries(SITES_PERSONNES.map((s) => [s, avant.commun[s] !== false])),
        visites,
        ...(accesNominatifs(env) ? {} : { erreur: fermes().message }) });
    }

    const mdp = /^\/personnes\/([0-9a-f]{12})\/mot-de-passe$/.exec(route);
    if (mdp && methode === "GET") {
      const p = avant.personnes[mdp[1]];
      if (!p) return json({ erreur: "Accès introuvable." }, 404);
      const motDePasse = motDePasseQuiOuvre(((await FICHES.lire(env)) || {})[mdp[1]], p);
      if (!motDePasse) return json({ erreur: "Ce mot de passe ne se relit pas : changez-le." }, 404);
      return json({ motDePasse });
    }

    // Créer un accès, changer son mot de passe ou couper le mot de passe commun demandent ACCES_SECRET : sans lui,
    // aucun accès nominatif n'ouvre sur les sites.
    if (route === "/personnes" && methode === "POST" && !accesNominatifs(env)) throw fermes();

    let corps = null;
    if (methode !== "DELETE") {
      corps = await request.json().catch(() => null);
      if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);
    }

    const commun = /^\/personnes\/commun\/([a-z]+)$/.exec(route);
    if (commun && methode === "PUT") {
      if (alix) return dansLaGestion();
      const site = commun[1];
      if (!SITES_PERSONNES.includes(site)) return json({ erreur: "Site inconnu." }, 404);
      if (typeof corps.actif !== "boolean") return json({ erreur: "Requête illisible." }, 400);
      if (!corps.actif && !accesNominatifs(env)) throw fermes();
      const t = maintenant();
      if (!corps.actif && !Object.values(avant.personnes).some((p) => permanentSur(p, site, t))) {
        return json({ erreur: "Créez d'abord un accès permanent pour ce site." }, 409);
      }
      const apres = { ...avant, commun: { ...avant.commun } };
      if (corps.actif) delete apres.commun[site];
      else apres.commun[site] = false;
      await ecrirePersonnes(env, apres, etag);
      return json({ ok: true, site, actif: corps.actif });
    }

    // Les vignettes floues des photos de carte, calculées dans le navigateur de Greg : jamais par Alix.
    if (route === "/personnes/flous" && methode === "PUT") {
      if (alix) return dansLaGestion();
      const entrees = Object.entries(corps.flous && typeof corps.flous === "object" && !Array.isArray(corps.flous) ? corps.flous : {});
      if (!entrees.length || entrees.length > MAX_FLOUS
        || entrees.some(([nom, uri]) => !NOM_IMAGE.test(nom) || typeof uri !== "string" || !DATA_FLOU.test(uri))) {
        return json({ erreur: "Vignettes illisibles." }, 400);
      }
      let apres = null;
      // Les plus anciennes partent au-delà de 2 000 ; une vignette refaite passe en dernier.
      const ecrit = await modifierJson(env, CLE_FLOUS, (toutes) => {
        const neuves = { ...flousPropres(toutes) };
        for (const [nom, uri] of entrees) {
          delete neuves[nom];
          neuves[nom] = uri;
        }
        apres = Object.fromEntries(Object.entries(neuves).slice(-MAX_FLOUS));
        return apres;
      });
      if (!ecrit) throw conflit();
      cacheFlous = { expire: Date.now() + DUREE_CACHE, valeur: apres };
      flousBons = apres;
      return json({ ok: true });
    }

    // Un bien, pour une personne : ouvert, bloqué, ou retiré de la liste (il suit « autres »). Par la gestion et par
    // Alix. Une personne qui ouvrait tout et reçoit un blocage garde tout le reste ouvert.
    const unBien = /^\/personnes\/([0-9a-f]{12})\/biens\/([a-z0-9-]{1,120})$/.exec(route);
    if (unBien && methode === "PUT") {
      const [, id, slug] = unBien;
      const p = avant.personnes[id];
      if (!p) return json({ erreur: "Accès introuvable." }, 404);
      // La question « Accès à ce bien », restée ouverte pendant qu'Alix ou un autre appareil bloque ce bien, le rouvrait
      // (24.12.2026). Un onglet chargé avant cette règle n'envoie pas regleAvant : refusé, comme pour la liste entière.
      if (!alix && !("regle" in corps && "regleAvant" in corps)) return json({ erreur: PAGE_PERIMEE }, 409);
      const regle = corps.regle === null ? null : regleSaisie(corps.regle);
      const lue = "regleAvant" in corps ? regleSaisie(corps.regleAvant) : undefined;
      if (!("regle" in corps) || (corps.regle !== null && !regle) || lue === null) return json({ erreur: "Le réglage du bien est illisible." }, 400);
      const enPlace = JSON.stringify(regleDuBien(p, slug));
      // Déjà la règle voulue (une réponse perdue, puis le même envoi) : rien à refuser.
      if (lue !== undefined && enPlace !== JSON.stringify(lue) && enPlace !== JSON.stringify(regle ?? p.biens?.autres ?? "ouvert")) {
        const fiche = ((await FICHES.lire(env)) || {})[id];
        const connexions = await lireConnexions(env);
        return json({ erreur: BIENS_CHANGES, personne: vue(id, p, ranger(fiche, p), (connexions || {})[id]) }, 409);
      }
      let neuve = p;
      if (p.biens || (regle !== null && regle !== "ouvert")) {
        const liste = { ...(p.biens?.liste || {}) };
        if (regle === null) delete liste[slug];
        else liste[slug] = regle;
        if (Object.keys(liste).length > MAX_BIENS) return json({ erreur: "Trop de biens dans la liste." }, 409);
        neuve = { ...p, biens: { autres: p.biens?.autres || "ouvert", liste } };
        await ecrirePersonnes(env, { ...avant, personnes: { ...avant.personnes, [id]: neuve } }, etag);
      }
      if (ouvreParMotDePasse(regleDuBien(neuve, slug))) await assurer(neuve);
      const fiche = ((await FICHES.lire(env)) || {})[id];
      const connexions = await lireConnexions(env);
      return json({ ok: true, personne: vue(id, neuve, ranger(fiche, neuve), (connexions || {})[id]) });
    }

    if (route === "/personnes" && methode === "POST") {
      const genere = corps.motDePasse == null || corps.motDePasse === "";
      const motDePasse = genere ? genererMotDePasseAcces() : corps.motDePasse;
      const faute = erreurIdentifiant(corps.identifiant) || erreurMotDePasseAcces(motDePasse) || erreurSites(corps.sites);
      if (faute) return json({ erreur: faute }, 400);
      const noms = lireNom(corps);
      if (noms.erreur) return json({ erreur: noms.erreur }, 400);
      const { prenom, nom } = noms;
      const { echeance, erreur } = lireEcheance(corps.echeance ?? null);
      if (erreur) return json({ erreur }, 400);
      if (Object.keys(avant.personnes).length >= MAX_PERSONNES) return json({ erreur: "Trop d'accès : supprimez-en un d'abord." }, 409);
      const ident = await empreinteIdentifiant(env, corps.identifiant);
      if (Object.values(avant.personnes).some((p) => p.ident === ident)) return json({ erreur: "Cet identifiant existe déjà." }, 409);
      let id = nouvelId();
      while (avant.personnes[id]) id = nouvelId();
      const t = maintenant();
      const p = { ident, hash: await fabriquerHash(motDePasse), sites: [...new Set(corps.sites)], echeance, depuis: echeance ? t : null, revoque: null, ver: 0 };
      const fiche = { ...(prenom ? { prenom } : {}), nom, identifiant: normaliserIdentifiant(corps.identifiant), mdp: motDePasse, hash: p.hash, cree: t, change: t };
      // Le coffre d'abord : un accès qui ouvre sans nom dans la gestion serait un accès qu'on ne voit pas. Une fiche
      // restée seule (l'écriture des accès refusée) ne s'affiche nulle part, et s'efface ici quand elle le peut.
      await modifierFiches(env, (fiches) => ({ ...fiches, [id]: fiche }));
      try {
        await ecrirePersonnes(env, { ...avant, personnes: { ...avant.personnes, [id]: p } }, etag);
      } catch (e) {
        await modifierFiches(env, (fiches) => { delete fiches[id]; return fiches; }).catch(() => {});
        throw e;
      }
      return json({ ok: true, personne: vue(id, p, fiche), ...(genere ? { motDePasse } : {}) }, 201);
    }

    // Fermer les sessions (Julien, 21.12.2026) : la version de l'accès monte, et chaque cookie déjà donné, sur tout
    // appareil, cesse d'ouvrir. Rien d'autre ne change : ni le mot de passe, ni l'identifiant, ni les sites, ni
    // l'échéance, ni les connexions. L'isolat qui écrit l'applique aussitôt (ecrirePersonnes pose l'état neuf dans son
    // cache) ; un autre isolat peut accepter l'ancien cookie DUREE_CACHE au plus (dix secondes), le temps de relire R2.
    // Un cookie neuf qu'un accès de Greg y recevrait pendant ce temps porte l'ancienne version : refusé ensuite.
    const fermerSessions = /^\/personnes\/([0-9a-f]{12})\/fermer-sessions$/.exec(route);
    if (fermerSessions && methode === "POST") {
      if (alix) return dansLaGestion();
      const id = fermerSessions[1], p = avant.personnes[id];
      if (!p) return json({ erreur: "Accès introuvable." }, 404);
      if (etatDe(p) !== "active") return json({ erreur: "Cet accès n'ouvre plus rien." }, 409);
      const neuve = { ...p, ver: p.ver + 1 };
      await ecrirePersonnes(env, { ...avant, personnes: { ...avant.personnes, [id]: neuve } }, etag);
      const fiche = ((await FICHES.lire(env)) || {})[id];
      const connexions = await lireConnexions(env);
      return json({ ok: true, personne: vue(id, neuve, ranger(fiche, neuve), (connexions || {})[id]) });
    }

    const une = /^\/personnes\/([0-9a-f]{12})$/.exec(route);
    if (une) {
      const id = une[1], p = avant.personnes[id];
      if (methode === "DELETE") {
        if (alix) return dansLaGestion();
        // L'accès d'abord (il n'ouvre plus rien), puis sa fiche et son historique. Un DELETE repris après un échec
        // entre les deux trouve l'accès déjà parti : il finit le ménage au lieu de répondre 404.
        if (p) {
          if (dernierAcces(avant, id, null)) return json({ erreur: DERNIER }, 409);
          const { [id]: _p, ...personnes } = avant.personnes;
          await ecrirePersonnes(env, { ...avant, personnes }, etag);
        }
        let restait = false;
        await modifierFiches(env, (fiches) => { restait = id in fiches; delete fiches[id]; return fiches; });
        if (connexionsEnBase(env)) {
          if (await effacerConnexionsBase(env, id)) restait = true;
        }
        const ecrit = !env.PHOTOS || await modifierJson(env, CLE_CONNEXIONS, (toutes) => {
          if (!(id in toutes)) return undefined;
          restait = true;
          const { [id]: _c, ...restes } = toutes;
          return restes;
        });
        if (!ecrit) throw conflit();
        if (!p && !restait) return json({ erreur: "Accès introuvable." }, 404);
        return json({ ok: true });
      }
      if (!p) return json({ erreur: "Accès introuvable." }, 404);
      if (methode !== "PUT") return json({ erreur: "Requête illisible." }, 400);
      if (alix && (Object.keys(corps).some((k) => !PAR_ALIX.has(k)) || corps.revoque === false)) return dansLaGestion();
      const neuve = { ...p };
      const change = {};
      let attente = null;
      if (corps.motDePasse != null) {
        if (!accesNominatifs(env)) throw fermes();
        const faute = erreurMotDePasseAcces(corps.motDePasse);
        if (faute) return json({ erreur: faute }, 400);
        neuve.hash = await fabriquerHash(corps.motDePasse);
        neuve.ver = p.ver + 1;
        attente = { mdp: corps.motDePasse, hash: neuve.hash };
      }
      if ("echeance" in corps) {
        const { echeance, erreur } = lireEcheance(corps.echeance);
        if (erreur) return json({ erreur }, 400);
        neuve.echeance = echeance;
        neuve.depuis = echeance ? maintenant() : null;
      }
      if (corps.sites != null) {
        const faute = erreurSites(corps.sites);
        if (faute) return json({ erreur: faute }, 400);
        neuve.sites = [...new Set(corps.sites)];
      }
      if (corps.prenom != null || corps.nom != null) {
        const noms = lireNom(corps);
        if (noms.erreur) return json({ erreur: noms.erreur }, 400);
        Object.assign(change, noms);
      }
      // Corriger l'identifiant (Greg, 09.12.2026 : il fallait supprimer l'accès et le recréer). Un identifiant qui
      // change ferme les sessions ouvertes, comme un mot de passe neuf : l'accès est peut-être passé à quelqu'un d'autre.
      if (corps.identifiant != null) {
        const faute = erreurIdentifiant(corps.identifiant);
        if (faute) return json({ erreur: faute }, 400);
        const ident = await empreinteIdentifiant(env, corps.identifiant);
        if (Object.entries(avant.personnes).some(([autre, q]) => autre !== id && q.ident === ident)) return json({ erreur: "Cet identifiant existe déjà." }, 409);
        // Comme le mot de passe, le nouvel identifiant attend dans la fiche avec son empreinte : la gestion ne le
        // montre qu'une fois l'accès écrit (ranger), jamais un identifiant qui n'ouvre pas.
        if (ident !== p.ident) {
          neuve.ident = ident;
          neuve.ver = neuve.ver + 1;
          change.attenteIdentifiant = { identifiant: normaliserIdentifiant(corps.identifiant), ident };
        }
      }
      // Les biens qu'elle ouvre (Greg, 09.12.2026) : tout (null), ou une liste. Ses sessions restent ouvertes : les sites
      // relisent la règle à chaque page (dix secondes de cache au plus).
      // biensAvant seul vient d'une page à moitié rechargée pendant un déploiement : refusé, elle croirait avoir enregistré.
      if ("biensAvant" in corps && !("biens" in corps)) return json({ erreur: PAGE_PERIMEE }, 409);
      if ("biens" in corps) {
        const { biens, erreur } = biensSaisis(corps.biens);
        if (erreur) return json({ erreur }, 400);
        // Toute la liste est remplacée : bâtie sur des biens lus avant un blocage posé ailleurs, elle le lèverait
        // (relecture de sécurité du 24.12.2026). Un onglet chargé avant cette règle n'envoie pas biensAvant : refusé.
        if (!("biensAvant" in corps)) return json({ erreur: PAGE_PERIMEE }, 409);
        const lus = biensSaisis(corps.biensAvant);
        if (lus.erreur) return json({ erreur: lus.erreur }, 400);
        // Déjà dans l'état voulu (une réponse perdue, puis le même envoi) : rien à refuser.
        if (!memesBiens(lus.biens, p.biens) && !memesBiens(biens, p.biens)) {
          const fiche = ((await FICHES.lire(env)) || {})[id];
          const connexions = await lireConnexions(env);
          return json({ erreur: BIENS_CHANGES, personne: vue(id, p, ranger(fiche, p), (connexions || {})[id]) }, 409);
        }
        neuve.biens = biens;
      }
      // Révoquer ou rétablir change la version : les sessions ouvertes avant se ferment, même rétablies.
      if (typeof corps.revoque === "boolean" && corps.revoque !== !!p.revoque) {
        neuve.revoque = corps.revoque ? maintenant() : null;
        neuve.ver = neuve.ver + 1;
      }
      if (dernierAcces(avant, id, neuve)) return json({ erreur: DERNIER }, 409);
      // La fiche d'abord, en une seule écriture (R2 n'en accepte qu'une par seconde sur un même objet) : le nom, et un
      // mot de passe neuf rangé « en attente » avec son hash, à côté de l'ancien. Puis l'accès. Quelle que soit
      // l'écriture qui bute, la gestion ne redonne que le mot de passe dont le hash est celui de l'accès
      // (motDePasseQuiOuvre) : jamais un mot de passe qui n'ouvre pas. L'attente est rangée au propre à l'écriture
      // suivante de la fiche (ranger).
      let fiche = null;
      if (attente || Object.keys(change).length) {
        await modifierFiches(env, (fiches) => {
          fiches[id] = { ...ranger(fiches[id], p), ...change, ...(attente ? { attente: { ...attente, change: maintenant() } } : {}) };
          fiche = fiches[id];
          return fiches;
        });
      }
      await ecrirePersonnes(env, { ...avant, personnes: { ...avant.personnes, [id]: neuve } }, etag);
      if ("biens" in corps && demandeUnMotDePasse(neuve.biens)) await assurer(neuve);
      fiche = fiche || ((await FICHES.lire(env)) || {})[id];
      const connexions = await lireConnexions(env);
      return json({ ok: true, personne: vue(id, neuve, ranger(fiche, neuve), (connexions || {})[id]) });
    }
    return json({ erreur: "Requête illisible." }, 400);
  } catch (e) {
    return json({ erreur: e.statut ? e.message : "Les accès sont illisibles." }, e.statut || 500);
  }
}
