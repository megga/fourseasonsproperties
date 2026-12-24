// « À traiter », au-dessus du fil du panneau d'Alix (plan du 18.12.2026, lot 3, tâche 3) : ce qui attend le compte
// connecté. Les lignes se composent à chaque GET depuis les données elles-mêmes ; chaque geste écrit une vraie donnée,
// puis la gestion envoie au fil la phrase d'Alix qui le dit.
//
//   GET  /api/gestion/alix/a-traiter        → {lignes, total, trace?, pannes?}
//   POST /api/gestion/alix/a-traiter/<id>   {geste, nom?} → {lignes, total, trace, pannes?}
//
// Une ligne : {id, genre, personne, bien, question, gestes, depuis, …}, du plus urgent au moins urgent, par genre dans
// cet ordre, la plus ancienne d'abord dans chacun. `personne` {nom, initiales, telephone} ou null ; `bien` {slug, titre,
// commune} ou null, jamais l'adresse ; `depuis` en millisecondes, ou null. Le numéro d'une personne n'est que dans le
// corps (« Appeler », « WhatsApp ») : l'identifiant d'une ligne qui en dépend est une empreinte (HMAC-SHA256 de
// GESTION_SECRET, 16 hexadécimaux), jamais le numéro, ni la clé R2 d'une demande.
//   relance   r-<recherche>   une recherche visible (GET /clients) dont la relance est passée ou du jour à Genève, ni
//                             conclue ni suspendue. « Relancé ? » : oui (dernier contact au jour, relance vidée), plus-tard
//                             (relance au lendemain), écrits par PUT /clients/recherches/<id>, et leur trace de Contacts
//                             (gestion/alix-traces.mjs, lot 5). `ref` : la recherche. Plus bas, « La relance du matin ».
//   appel     d-<empreinte>   une demande du site (R2, demandes/<jour>/…) des 14 derniers jours. « Visite fixée ? » : oui
//                             (fermée), plus-tard (gardée avec `reportee: true`, `rappel: "9 h"` et `jour` (« demain », ou « aujourdhui »
//                             une fois minuit passé) jusqu'au lendemain à
//                             l'heure des rappels du client, puis ligne ordinaire).
//             w-<empreinte>   (lot 5) un visiteur mis en relation par Alix sur WhatsApp (GET /site/appels, compte signé),
//                             mêmes gestes et même état ; plus bas, « Les visiteurs mis en relation sur WhatsApp ».
//   note      q-<message>     (lot 5) « Dans les notes ? » : oui (la note écrite, auteur « alix »), non ; `texte`. Plus bas.
//   visiteur  v-<empreinte>   une personne du journal d'Alix (7 jours), rôle visiteur, dont le numéro n'est dans aucune
//                             recherche ni aucun partenaire visibles. ajoute {nom} : une recherche {client: {nom,
//                             telephone}} sans critères, par POST /clients/recherches, puis la ligne fermée. `messages`.
//   match     m               {nombre} : les biens à rapprocher dans Match (la règle de nbATraiterMatch, app/match.js).
//                             Absente à zéro ; aucun geste.
//   brouillon f-<slug>        une fiche PDF en brouillon (actions.mjs, ficheBrouillon) d'un bien que le compte modifie.
//                             terminee (fermée).
//   rappel    p-<id>          un rappel du socle (GET /site/rappels, compte signé), envoyé ou différé. fait (fermé).
//                             `texte`.
//   envoi     e-<quand>       (lot 4) l'envoi préparé par Alix (envoyer_a_un_contact), lu à chaque GET par GET /site/envoi
//                             (compte signé) ; en tête. L'identifiant : l'instant de la préparation au socle, en secondes
//                             arrondies ; `quand` : ce même instant tel que le socle l'a rendu, sans arrondi. « Envoyer à
//                             … ? » (le nom, sinon le numéro), `document` : le nom de la fiche, ou null pour un message ;
//                             `motDePasse` (vrai pour un message avec le mot de passe du bien, qui ne sort jamais du socle)
//                             et `titre` (le bien, « Référence X » à un partenaire, ou null) ; `texte` : le message
//                             exact qui partira, retours à la ligne compris, ou null (un socle plus ancien ne le
//                             donne pas) ; le numéro manque pour un visiteur venu par un logiciel. `sansReponse` : un
//                             essai est parti et le socle n'en connaît pas encore, ou n'en connaîtra pas, l'issue.
//                             envoyer : POST /site/envoi {geste: "envoyer", quand} (le socle compare `quand` à la
//                             milliseconde ; autre : « aucun », rien ne part) ; « envoye » d'un bien du
//                             site (`slug`) : inscrit dans la seule recherche dont le client a le même numéro (chiffres
//                             internationaux ; aucune ou plusieurs : rien), par POST /clients/recherches/<id>/envois
//                             {slug, date du jour à Genève}, puis « J’ai envoyé la fiche à … sur WhatsApp. » (ou « le
//                             message » sans fiche). « ouverture » (hors des 24 heures, le modèle d'ouverture est parti) :
//                             ni inscription ni phrase, comme le socle. « bloque », « plafond » : l'envoi est effacé au socle,
//                             « Numéro bloqué. Rien n’est parti. » ou « Plafond du jour atteint. Rien n’est parti. » au fil.
//                             « change » (la question réglée ou le bien changé entre-temps) : « Rien n’est parti. »
//                             « echec », « aucun » : 409 « Pas fait. Réessayez. », rien de noté : la ligne reste tant que
//                             le socle garde l'envoi préparé.
//                             annuler : POST /site/envoi {geste: "annuler", quand}, puis « Je n’ai rien envoyé. » ; plus rien
//                             à annuler (« aucun ») : sans phrase. La réponse porte aussi `etat` et `inscrit` (vrai, faux sur
//                             une panne, null sans inscription à faire) ; une inscription ou une phrase en panne n'annule
//                             pas l'envoi. Plus bas, « L'issue d'un envoi ».
// Les relances suivent les droits de GET /clients ; un geste passe par les routes de gestion/clients.mjs, avec la
// session. Chaque genre suit son module : relance et visiteur « contacts », match « match », brouillon « fiche-pdf ».
// Une source en panne (socle endormi, R2, D1) retire ses lignes et se note en console.error ; les autres restent, et
// `pannes` nomme les genres qui manquent, pour que le panneau garde les lignes qu'il montrait. Un geste sur une ligne d'un
// genre en panne : 502, `reessayer: true` ; 404 dirait qu'elle n'est plus là.
//
// LA TABLE. alix_traites, dans la base des recherches (liaison RECHERCHES) comme alix_actions, créée au premier appel :
// ce qui n'a pas d'état ailleurs (une demande traitée, un brouillon dit terminé, un rappel fait, un visiteur ajouté, un
// report). `jusqua` non nul : la ligne revient à cette heure (ms) ; nul : fermée. Une ligne par compte et par ligne ;
// celles des demandes, des visiteurs, des rappels et des envois se purgent après 30 jours (leurs sources n'en gardent pas
// autant).
//
// LA TRACE. Après un geste réussi, la phrase d'Alix part au fil : POST <socle>/site/<client>/conversation/trace
// {texte}, signée comme le POST de la conversation (gestion/alix.mjs). Un échec n'annule pas le geste : `trace: false`.
// Un geste sans phrase (rappel fait, appel reporté) : `trace: null`. En GET, `trace: true` : une phrase vient d'y entrer
// (l'issue d'un envoi dont la réponse s'était perdue), le panneau relit le fil.
//
// La garde du module et de la liste de comptes est faite avant, dans gestion() (gestion/alix-panneau.mjs) ; ici, comme
// les autres routes du panneau, l'admin par cookie seulement : Alix et un courtier reçoivent 403.
//
// Importé par gestion/alix.mjs, jamais servi.

import { json, peutModifier } from "./serveur.mjs";
import { CHEMIN_DONNEES, lire } from "./depot.mjs";
import { trouverAnnonce } from "./annonces.mjs";
import { ficheSupprimee, ligneFiche } from "./actions.mjs";
import { baseDesRecherches, clientsRoute, recherchesVisibles } from "./clients.mjs";
import { pairesEnvoyees } from "./envoi-match.mjs";
import { partenairesRoute } from "./partenaires.mjs";
import { slugActuel } from "./renommes.mjs";
import { hmacHex } from "./signature.mjs";
import { socle } from "./socle.mjs";
import { cleDuPanneau, compteSigne, COMPTE_SIGNE } from "./alix.mjs";
import { rangerCartes } from "./alix-cartes.mjs";
import { ecrireTrace } from "./alix-traces.mjs";
import { ecrireNoteDAlix } from "./notes.mjs";

const ROUTE = "/alix/a-traiter";
const PAR_ID = /^\/alix\/a-traiter\/([^/]+)$/;
const ID = /^(?:r-r[0-9a-f]{10}|[dvw]-[0-9a-f]{16}|m|f-[a-z0-9-]{1,120}|p-[A-Za-z0-9_-]{1,64}|e-[0-9]{1,13}|q-[A-Za-z0-9_.:-]{1,64})$/;
export const relevantDuTraiter = (route) => route === ROUTE || PAR_ID.test(route);

const ORDRE = ["envoi", "note", "relance", "appel", "visiteur", "match", "brouillon", "rappel"];
const GESTES = {
  envoi: ["envoyer", "annuler"], note: ["oui", "non"], relance: ["oui", "plus-tard"], appel: ["oui", "plus-tard"], visiteur: ["ajoute"], match: [],
  brouillon: ["terminee"], rappel: ["fait"],
};
const GENRE_DE = { e: "envoi", q: "note", r: "relance", d: "appel", w: "appel", v: "visiteur", m: "match", f: "brouillon", p: "rappel" };
const PAS_FAIT = "Pas fait. Réessayez.";
const SANS_REPONSE = "Alix ne répond pas. Réessayez dans un instant.";
const MODULE_DE = { note: "notes", relance: "contacts", visiteur: "contacts", match: "match", brouillon: "fiche-pdf" };
const ADMIN_SEUL = "Réservé à l'administrateur de l'agence.";
const CORPS_MAX = 4096;
const JOURS_DEMANDES = 14;
const DEMANDES_MAX = 200;
const PURGE_MS = 30 * 864e5;
const CHERCHE_ENCORE = new Set(["active", "en-attente"]);
const SLUG = /^[a-z0-9-]{1,120}$/;

const TABLES = [
  `CREATE TABLE IF NOT EXISTS alix_traites (
    compte TEXT NOT NULL,
    ligne TEXT NOT NULL,
    geste TEXT NOT NULL,
    jusqua INTEGER,
    quand INTEGER NOT NULL,
    PRIMARY KEY (compte, ligne)
  ) STRICT`,
];

// La table est faite, dans cet isolat (comme gestion/alix-actions.mjs). oublierBaseTraites : pour les tests.
let prete = false;
export const oublierBaseTraites = () => { prete = false; };

async function baseTraites(env) {
  const db = env?.RECHERCHES;
  if (!db) throw Object.assign(new Error("La base des lignes traitées n'est pas branchée."), { statut: 503 });
  if (prete) return db;
  await db.batch(TABLES.map((t) => db.prepare(t)));
  prete = true;
  return db;
}

/** Les lignes traitées de ce compte : Map ligne → {geste, jusqua, quand}. */
async function traitees(env, compte) {
  const db = await baseTraites(env);
  const { results } = await db.prepare("SELECT ligne, geste, jusqua, quand FROM alix_traites WHERE compte = ?").bind(compte).all();
  return new Map(results.map((l) => [l.ligne, { geste: l.geste, jusqua: l.jusqua ?? null, quand: l.quand }]));
}

/** Ferme une ligne (jusqua null) ou la reporte (jusqua en ms) ; purge au passage les vieilles lignes du compte. */
async function noter(env, compte, ligne, geste, jusqua = null) {
  const db = await baseTraites(env);
  const quand = Date.now();
  await db.batch([
    db.prepare(`INSERT INTO alix_traites (compte, ligne, geste, jusqua, quand) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (compte, ligne) DO UPDATE SET geste = excluded.geste, jusqua = excluded.jusqua, quand = excluded.quand`)
      .bind(compte, ligne, geste, jusqua, quand),
    db.prepare("DELETE FROM alix_traites WHERE compte = ? AND quand < ? AND substr(ligne, 1, 2) IN ('d-', 'v-', 'p-', 'w-', 'j-', 'e-')").bind(compte, quand - PURGE_MS),
  ]);
}

/** Pose une marque (une ligne fermée) si elle n'existe pas : vrai si cet appel l'a posée, faux si elle y était déjà. */
async function reserver(env, compte, ligne) {
  const db = await baseTraites(env);
  const { results } = await db.prepare(`INSERT INTO alix_traites (compte, ligne, geste, jusqua, quand) VALUES (?, ?, 'ecrit', NULL, ?)
    ON CONFLICT (compte, ligne) DO NOTHING RETURNING ligne`).bind(compte, ligne, Date.now()).all();
  return results.length === 1;
}

/** Prend la suite d'un envoi à écrire : « tout », « dire » (le bien est inscrit, la phrase n'était pas passée), ou null (elle
 *  est écrite, ou un autre appel s'en charge). */
async function prendreSuite(env, compte, ligne) {
  if (await reserver(env, compte, ligne)) return "tout";
  const { results } = await (await baseTraites(env)).prepare("UPDATE alix_traites SET geste = 'ecrit' WHERE compte = ? AND ligne = ? AND geste = 'a-dire' RETURNING ligne")
    .bind(compte, ligne).all();
  return results.length === 1 ? "dire" : null;
}

/** La phrase d'un envoi n'est pas passée : la lecture suivante la redira. Ne lève pas. */
async function resteADire(env, compte, ligne) {
  try {
    await (await baseTraites(env)).prepare("UPDATE alix_traites SET geste = 'a-dire' WHERE compte = ? AND ligne = ?").bind(compte, ligne).run();
  } catch (e) {
    console.error("à traiter : phrase d'un envoi perdue", e?.message ?? e);
  }
}

/** Retire une marque posée par reserver. Ne lève pas. */
async function liberer(env, compte, ligne) {
  try {
    await (await baseTraites(env)).prepare("DELETE FROM alix_traites WHERE compte = ? AND ligne = ?").bind(compte, ligne).run();
  } catch (e) {
    console.error("à traiter : marque non retirée", e?.message ?? e);
  }
}

// ─── Genève ──────────────────────────────────────────────────────

const ZONE = "Europe/Zurich";
const jourDe = (ms) => new Intl.DateTimeFormat("en-CA", { timeZone: ZONE }).format(new Date(ms));
/** Le jour à Genève (AAAA-MM-JJ), décalé de `n` jours de calendrier. */
function jourGeneve(n = 0) {
  const [a, m, j] = jourDe(Date.now()).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
}
/** L'instant (ms) d'un jour à une heure de Genève, heure d'été comprise. */
export function instantGeneve(jour, heure, minute = 0) {
  const [a, m, j] = jour.split("-").map(Number);
  const vise = Date.UTC(a, m - 1, j, heure, minute);
  let t = vise;
  for (let i = 0; i < 2; i++) {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric" })
      .formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
    t = vise - (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - t);
  }
  return t;
}
/** « 9 h », « 9 h 30 » : l'heure de Genève d'un instant (ms). */
function heureGeneve(t) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: ZONE, hourCycle: "h23", hour: "numeric", minute: "numeric" })
    .formatToParts(new Date(t)).map((x) => [x.type, Number(x.value)]));
  return p.minute ? `${p.hour} h ${String(p.minute).padStart(2, "0")}` : `${p.hour} h`;
}
// L'heure d'un rappel sans heure dite (rappels.heure du client au socle, rendue par GET /site/rappels), 9 h sans elle.
const HEURE_DES_RAPPELS = /^([01][0-9]|2[0-3]):([0-5][0-9])$/;
const jjmm = (jour) => `${jour.slice(8, 10)}.${jour.slice(5, 7)}.`;
/** Un instant du socle (secondes, à décimales) ou de la gestion (ms) : en ms. */
const ms = (v) => (typeof v === "number" && Number.isFinite(v) ? (v < 1e11 ? Math.round(v * 1000) : v) : null);

// ─── Les personnes ───────────────────────────────────────────────

const initiales = (nom) => String(nom || "").split(/\s+/).filter((m) => /\p{L}/u.test(m)).slice(0, 2).map((m) => [...m][0]).join("").toUpperCase();
const borne = (v, n) => String(v ?? "").trim().slice(0, n);
/** Un nom ou un titre dans une phrase d'Alix au fil : lettres, chiffres, espaces et ponctuation des noms seulement, borné.
 *  Le nom d'une demande vient du formulaire public du site : il n'entre au fil que comme un nom (relecture du 18.12.2026). */
const dansLaPhrase = (v, n = 60) => String(v ?? "").replace(/[^\p{L}\p{N} '’.,&-]/gu, " ").replace(/\s+/g, " ").trim().slice(0, n).trim();
const personne = (nom, telephone) => ({ nom: borne(nom, 120), initiales: initiales(nom), telephone: borne(telephone, 40) || null });
/** Un numéro en chiffres internationaux : 00 et un 0 national (Suisse) ramenés à l'indicatif. "" s'il est trop court. */
export function chiffres(numero) {
  let c = String(numero || "").replace(/\D/g, "");
  if (c.startsWith("00")) c = c.slice(2);
  else if (/^0[1-9]/.test(c)) c = "41" + c.slice(1);
  return c.length >= 6 ? c : "";
}
/** Un numéro tel qu'il s'affiche (lot 6, décision 4) : les règles de telephone() (app/socle.js), inchangées. Suisse, France,
 *  Espagne et Émirats groupés (« +41 79 000 11 11 ») ; un autre pays, ou un numéro court, reste « + » et ses chiffres. Pour
 *  ce qui se lit seulement : les identifiants et les comparaisons gardent chiffres(). */
export function numeroLisible(n) {
  const c = String(n ?? "").replace(/[^\d+]/g, ""), d = (c.startsWith("+") ? c.slice(1) : c.replace(/^00/, "")).replace(/\D/g, "");
  if (!d) return "";
  const m = /^41(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(d) || /^33(\d)(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(d) || /^34(\d{3})(\d{3})(\d{3})$/.exec(d) || /^971(\d{2})(\d{3})(\d{4})$/.exec(d);
  return m ? "+" + d.slice(0, d.length - m.slice(1).join("").length) + " " + m.slice(1).join(" ") : "+" + d;
}
const bienVu = (annonce) => (annonce ? { slug: annonce.slug, titre: String(annonce.titre || ""), commune: String(annonce.localite || "") } : null);
const FICHE = /^\/(?:[a-z]{2}\/)?property\/([a-z0-9-]{1,120})(?:\.html)?\/?$/;

// ─── Les sources ─────────────────────────────────────────────────
//
// Chacune rend ses lignes, dans son ordre ; `ctx` partage les lectures communes (annonces, recherches, traitées).

function contexte(request, env, session, appeler, { config, github }, cle) {
  const une = (f) => { let p = null; return () => (p ??= f()); };
  const ctx = {
    request, env, session, appeler, config, github,
    empreinte: async (valeur) => (await hmacHex(`alix-traiter\n${valeur}`, cle)).slice(0, 16),
    donnees: une(async () => JSON.parse((await lire(config, github)).textes[CHEMIN_DONNEES])),
    recherches: une(() => recherchesVisibles(env, session)),
    traitees: une(() => traitees(env, session.courtier)),
    rappels: une(() => lireRappels(ctx)),
    demandes: une(() => lireDemandes(ctx)),
    envoi: une(() => lireEnvoi(ctx)),
  };
  return ctx;
}

/** Une ligne d'alix_traites : fermée (null), ou reportée : elle reste, « rappel demain à 9 h » (reportee, a), jusqu'à
 *  l'heure dite, puis redevient une ligne ordinaire (maquette : « Plus tard » garde la ligne). `depuis` (ms) : l'instant
 *  de la demande ; plus récente que le geste, elle rouvre une ligne fermée. */
async function etat(ctx, id, depuis = 0) {
  const t = (await ctx.traitees()).get(id);
  if (!t) return { visible: true };
  if (t.jusqua === null) return { visible: depuis > t.quand };
  if (t.jusqua <= Date.now()) return { visible: true };
  // Reporté avant minuit et lu après : le rappel est le jour même.
  return { visible: true, reportee: true, a: heureGeneve(t.jusqua), jour: jourDe(t.jusqua) === jourGeneve(0) ? "aujourdhui" : "demain" };
}

// L'accord avec la civilité du client (lot 6).
const relancee = (r) => (r?.client?.civilite === "madame" ? "Relancée" : "Relancé");

async function relances(ctx) {
  const aujourdhui = jourGeneve(0);
  return (await ctx.recherches())
    .filter((r) => r.suivi?.relance && r.suivi.relance <= aujourdhui && !["conclue", "suspendue"].includes(r.suivi?.statut))
    .sort((a, b) => a.suivi.relance.localeCompare(b.suivi.relance) || String(a.cree).localeCompare(String(b.cree)))
    .map((r) => ({
      id: `r-${r.id}`, genre: "relance", personne: personne([r.client?.prenom, r.client?.nom].filter(Boolean).join(" "), r.client?.telephone),
      bien: null, question: `${relancee(r)} ?`, gestes: GESTES.relance, depuis: instantGeneve(r.suivi.relance, 0), ref: r.id,
    }));
}

/** Les demandes du site des 14 derniers jours (R2, demandes/<jour>/…) : [[clé, demande]]. Lève si R2 est en panne. */
async function lireDemandes(ctx) {
  const photos = ctx.env.PHOTOS;
  if (!photos) return [];
  // Les clés sont rangées sous le jour UTC de leur réception : une liste par jour, la plus récente d'abord.
  const jours = Array.from({ length: JOURS_DEMANDES }, (_, i) => new Date(Date.now() - i * 864e5).toISOString().slice(0, 10));
  const listes = await Promise.all(jours.map((jour) => photos.list({ prefix: `demandes/${jour}/` })));
  const cles = listes.flatMap(({ objects }) => objects.map((o) => o.key)).slice(0, DEMANDES_MAX);
  const lues = await Promise.all(cles.map(async (cle) => {
    const objet = await photos.get(cle);
    return [cle, objet ? await objet.json().catch(() => null) : null];
  }));
  const limite = Date.now() - JOURS_DEMANDES * 864e5;
  return lues.filter(([, d]) => d && Date.parse(d.recue || "") >= limite);
}

/** « Attend un appel » : les demandes du site, puis les visiteurs mis en relation sur WhatsApp ; une source en panne
 *  retire ses seules lignes. */
async function appels(ctx) {
  const [site, whatsapp] = await Promise.allSettled([appelsDuSite(ctx), appelsWhatsApp(ctx)]);
  const lignes = [];
  for (const [quoi, r] of [["demandes du site", site], ["WhatsApp", whatsapp]]) {
    if (r.status === "fulfilled") lignes.push(...r.value);
    else console.error(`à traiter : appel (${quoi}) sans lignes`, r.reason?.message ?? r.reason);
  }
  return lignes.sort((a, b) => (a.depuis ?? 0) - (b.depuis ?? 0));
}

async function appelsDuSite(ctx) {
  const lignes = [];
  for (const [cle, d] of await ctx.demandes()) {
    const recue = Date.parse(d.recue);
    const id = `d-${await ctx.empreinte(cle)}`;
    const e = await etat(ctx, id);
    if (!e.visible) continue;
    const slug = FICHE.exec(String(d.chemin || ""))?.[1];
    const annonce = slug ? trouverAnnonce(await ctx.donnees(), slugActuel(slug)).annonce : null;
    lignes.push({
      id, genre: "appel", personne: personne(d.nom, d.telephone), bien: bienVu(annonce), question: "Visite fixée ?",
      gestes: GESTES.appel, depuis: recue, ...(e.reportee ? { reportee: true, rappel: e.a, jour: e.jour } : {}),
    });
  }
  return lignes;
}

// LES VISITEURS MIS EN RELATION SUR WHATSAPP (lot 5, décision 5) : GET /site/appels (compte signé, comme /site/rappels)
// rend {appels: [{personne, nom, quand}]}, les personnes à qui Alix a transmis le contact (7 jours). Une ligne
// `w-<empreinte du numéro>` chacune, mêmes gestes et même état que les demandes du site ; le nom de la recherche qui a
// ce numéro s'il y en a une, sinon celui rendu, sinon le numéro. Le numéro d'une demande du site des 14 derniers jours
// n'en fait pas une seconde. Un socle d'avant la route (404) : aucune ligne.
async function appelsWhatsApp(ctx) {
  const relais = relaisSigne(ctx);
  if (!relais) return [];
  const { s, clePanneau } = relais;
  const r = await ctx.appeler(`${s.base}/site/${s.client}/appels`, {
    headers: { authorization: `Bearer ${s.cle}`, "x-gestion-compte": await compteSigne(clePanneau, ctx.session.courtier, "GET", "/site/appels", null) },
    redirect: "manual",
  });
  if (r.status === 404) return [];
  if (!r.ok) throw new Error(`appels : ${r.status}`);
  const j = await r.json();
  if (!Array.isArray(j?.appels)) throw new Error("appels illisibles");
  const duSite = new Set((await ctx.demandes()).map(([, d]) => chiffres(d.telephone)).filter(Boolean));
  const recherches = await ctx.recherches();
  const vus = new Set();
  const lignes = [];
  for (const a of j.appels.slice(0, 200)) {
    const numero = chiffres(a?.personne);
    if (!numero || duSite.has(numero) || vus.has(numero)) continue;
    vus.add(numero);
    const id = `w-${await ctx.empreinte(numero)}`;
    // Le même visiteur qui redemande un appel après le geste de Greg revient.
    const e = await etat(ctx, id, ms(a.quand) || 0);
    if (!e.visible) continue;
    const client = recherches.find((x) => chiffres(x.client?.telephone) === numero)?.client;
    const nom = (client ? [client.prenom, client.nom].filter(Boolean).join(" ") : "") || borne(a.nom, 120) || numeroLisible(numero);
    lignes.push({
      id, genre: "appel", personne: personne(nom, `+${numero}`), bien: null, question: "Visite fixée ?", gestes: GESTES.appel,
      depuis: ms(a.quand), ...(e.reportee ? { reportee: true, rappel: e.a, jour: e.jour } : {}),
      // La phrase écrite au fil, qu'Alix relit comme faisant foi : le nom d'une recherche, sinon le numéro ; jamais le nom
      // WhatsApp, choisi par un inconnu.
      [NOM_DANS_LA_PHRASE]: client ? dansLaPhrase(nom) : numeroLisible(numero),
    });
  }
  return lignes;
}

// « DANS LES NOTES ? » (lot 5, décision 8). Le dernier message du fil du compte (GET /site/conversation, première page,
// compte signé) est une question d'Alix qui propose de noter : une ligne `q-<id du message>`, « Dans les notes ? », Oui
// et Non. `texte` : le message de Greg qui précède la question, entier (Greg décide sur ce qui est écrit là), ou « Rappeler
// <nom>. » pour « Je ne peux pas appeler. Je note de rappeler <nom> ? ». Greg a écrit depuis (le dernier message est le
// sien) : pas de ligne. Oui l'écrit dans Notes, au nom du compte, auteur « alix » (gestion/notes.mjs), puis la trace, où la
// note est coupée à 80 signes ; Non, la trace seule. Les deux ferment la ligne.
const QUESTIONS_DE_NOTE = new Set([
  "Je le mets dans les notes ?", "Je ne peux pas appeler. Je le note ?", "Je n’envoie pas d’e-mail. Je le note ?",
  "Je ne publie pas sur les portails. Je le note ?", "Je n’ai pas accès à l’agenda. Je le note ?", "Je ne m’occupe pas des paiements. Je le note ?",
]);
const NOTE_DE_RAPPELER = "Je ne peux pas appeler. Je note de rappeler ";
const NOTE_COURTE = 80;
const NOM_DANS_LA_PHRASE = Symbol("nom dans la phrase");
const sansInsecables = (t) => String(t).replace(/[\u00a0\u202f]/g, " ");

async function notesAPrendre(ctx) {
  const relais = relaisSigne(ctx);
  if (!relais) return [];
  const { s, clePanneau } = relais;
  const r = await ctx.appeler(`${s.base}/site/${s.client}/conversation`, {
    headers: { authorization: `Bearer ${s.cle}`, "x-gestion-compte": await compteSigne(clePanneau, ctx.session.courtier, "GET", "/site/conversation", null) },
    redirect: "manual",
  });
  if (!r.ok) throw new Error(`conversation : ${r.status}`);
  const j = await r.json();
  if (!Array.isArray(j?.messages)) throw new Error("conversation illisible");
  // Les traces et les messages qu'Alix envoie d'elle-même ne ferment pas la question (un socle sans `genre` : tout compte).
  const fil = j.messages.filter((m) => m && (m.de === "greg" || m.de === "alix") && typeof m.texte === "string"
    && (m.genre === undefined || m.genre === "texte" || m.genre === "vocal"));
  const question = fil.at(-1);
  if (question?.de !== "alix") return [];
  const dit = sansInsecables(question.texte).trim();
  let note = "";
  if (dit.startsWith(NOTE_DE_RAPPELER) && dit.endsWith("?")) {
    const nom = dit.slice(NOTE_DE_RAPPELER.length, -1).trim();
    // Le nom vient du modèle : borné comme dans les phrases, la note ne dit pas plus que ce que la ligne montre.
    if (nom) note = `Rappeler ${dansLaPhrase(nom)}.`;
  } else if (QUESTIONS_DE_NOTE.has(dit)) {
    note = String(fil.slice(0, -1).findLast((m) => m.de === "greg")?.texte ?? "").trim();
  }
  const id = `q-${String(question.id ?? "")}`;
  if (!note || !ID.test(id) || !(await etat(ctx, id)).visible) return [];
  return [{ id, genre: "note", personne: null, bien: null, question: "Dans les notes ?", gestes: GESTES.note, depuis: ms(question.quand), texte: note }];
}

/** Les numéros connus : ceux des recherches et des partenaires visibles. */
async function numerosConnus(ctx) {
  const connus = new Set((await ctx.recherches()).map((r) => chiffres(r.client?.telephone)).filter(Boolean));
  const r = await partenairesRoute(new Request(new URL("/api/gestion/partenaires", ctx.request.url)), ctx.env, "/partenaires", ctx.session);
  if (!r.ok) throw new Error(`partenaires : ${r.status}`);
  for (const p of (await r.json()).partenaires || []) if (chiffres(p.telephone)) connus.add(chiffres(p.telephone));
  return connus;
}

async function visiteurs(ctx) {
  const s = socle(ctx.env);
  if (!s) return [];
  const r = await ctx.appeler(`${s.base}/site/${s.client}/journal?jours=7`, { headers: { authorization: `Bearer ${s.cle}` }, redirect: "manual" });
  if (!r.ok) throw new Error(`journal : ${r.status}`);
  const j = await r.json();
  if (!Array.isArray(j?.personnes)) throw new Error("journal illisible");
  const connus = await numerosConnus(ctx);
  const lignes = [];
  for (const p of j.personnes.slice(0, 200)) {
    const numero = chiffres(p.personne);
    if (p.role !== "visiteur" || !numero || connus.has(numero)) continue;
    const id = `v-${await ctx.empreinte(numero)}`;
    if (!(await etat(ctx, id)).visible) continue;
    lignes.push({
      id, genre: "visiteur", personne: { ...personne(p.nom, `+${numero}`) }, bien: null, question: null, gestes: GESTES.visiteur,
      depuis: ms(p.dernier), messages: Math.max(0, Math.round(Number(p.messages)) || 0),
    });
  }
  return lignes.sort((a, b) => (a.depuis ?? 0) - (b.depuis ?? 0));
}

async function match(ctx) {
  const r = await clientsRoute(new Request(new URL("/api/gestion/clients/correspondances", ctx.request.url)), ctx.env, "/clients/correspondances",
    ctx.config, ctx.session, ctx.github);
  if (!r.ok) throw new Error(`correspondances : ${r.status}`);
  const paires = (await r.json()).correspondances || [];
  const recherches = new Map((await ctx.recherches()).map((x) => [x.id, x]));
  const d = await ctx.donnees();
  const biens = new Map([...d.annonces, ...(d.masquees || [])].map((a) => [a.slug, a]));
  // Le bien déjà noté comme envoyé au client : par son slug (Valider) ou par sa référence (un envoi noté par Alix).
  const envoye = (x, slug) => {
    const ref = biens.get(slug)?.reference;
    return (x.envois || []).some((e) => e.slug === slug || (ref && e.reference === ref));
  };
  // Envoyé par WhatsApp depuis Match (module envoi-match) : en route, sans réponse ou envoyé, il n'est plus à traiter ;
  // refusé ou pas parti, il y revient. La même règle que l'écran (app/match.js).
  const partis = ctx.config.modules.has("envoi-match")
    ? await pairesEnvoyees(await baseDesRecherches(ctx.env), ctx.session.role === "admin" ? null : ctx.session.courtier) : new Set();
  const nombre = new Set(paires.filter((p) => {
    const x = recherches.get(p.recherche);
    return x && CHERCHE_ENCORE.has(x.suivi?.statut || "active") && biens.has(p.slug) && !p.ecartee && !envoye(x, p.slug) && !partis.has(p.recherche + " " + p.slug);
  }).map((p) => p.slug)).size;
  return nombre ? [{ id: "m", genre: "match", personne: null, bien: null, question: null, gestes: GESTES.match, depuis: null, nombre }] : [];
}

async function brouillons(ctx) {
  const d = await ctx.donnees();
  const lignes = [];
  for (const a of [...d.annonces, ...(d.masquees || [])]) {
    if (a.archivee || ficheSupprimee(a) || !peutModifier(ctx.session, a)) continue;
    const fiche = ligneFiche(a);
    if (!fiche.brouillon) continue;
    const id = `f-${a.slug}`;
    if (!(await etat(ctx, id)).visible) continue;
    lignes.push({
      id, genre: "brouillon", personne: null, bien: { slug: a.slug, titre: String(fiche.titre || a.titre || ""), commune: String(a.localite || "") },
      question: null, gestes: GESTES.brouillon, depuis: Date.parse(a.ajoutee || "") || null,
    });
  }
  return lignes.sort((a, b) => (a.depuis ?? 0) - (b.depuis ?? 0));
}

/** GET /site/rappels du compte : {rappels, heure}, ou null sans socle ni clé du panneau. Lève si le socle ne répond pas. */
async function lireRappels(ctx) {
  const s = socle(ctx.env);
  const clePanneau = s && cleDuPanneau(ctx.env, s.cle);
  if (!clePanneau || !COMPTE_SIGNE.test(String(ctx.session.courtier ?? ""))) return null;
  const r = await ctx.appeler(`${s.base}/site/${s.client}/rappels`, {
    headers: { authorization: `Bearer ${s.cle}`, "x-gestion-compte": await compteSigne(clePanneau, ctx.session.courtier, "GET", "/site/rappels", null) },
    redirect: "manual",
  });
  if (!r.ok) throw new Error(`rappels : ${r.status}`);
  const j = await r.json();
  if (!Array.isArray(j?.rappels)) throw new Error("rappels illisibles");
  return j;
}

/** L'heure d'un report à demain : celle des rappels du client, 9 h si le socle ne la donne pas. */
async function heureDuReport(ctx) {
  const j = await ctx.rappels().catch(() => null);
  const m = HEURE_DES_RAPPELS.exec(String(j?.heure ?? ""));
  return m ? [Number(m[1]), Number(m[2])] : [9, 0];
}

async function rappels(ctx) {
  const j = await ctx.rappels();
  if (!j) return [];
  const lignes = [];
  for (const x of j.rappels.slice(0, 200)) {
    const id = `p-${String(x?.id ?? "")}`;
    if (!["envoye", "differe"].includes(x?.etat) || !ID.test(id) || !(await etat(ctx, id)).visible) continue;
    lignes.push({ id, genre: "rappel", personne: null, bien: null, question: null, gestes: GESTES.rappel, depuis: ms(x.quand), texte: borne(x.texte, 300) });
  }
  return lignes.sort((a, b) => (a.depuis ?? 0) - (b.depuis ?? 0));
}

/** Le socle, la clé du panneau, le compte de la session ; null sans réglage. */
function relaisSigne(ctx) {
  const s = socle(ctx.env);
  const clePanneau = s && cleDuPanneau(ctx.env, s.cle);
  if (!clePanneau || !COMPTE_SIGNE.test(String(ctx.session.courtier ?? ""))) return null;
  return { s, clePanneau };
}

/** Le message d'un envoi préparé, tel qu'il partira : ni rogné ni resserré. Borné à deux fois un message WhatsApp ; au-delà,
 *  « … » dit la coupe. Rien de lisible : null. */
const TEXTE_ENVOI_MAX = 8192;
const texteEnvoi = (v) => (typeof v !== "string" || !v.trim() ? null
  : v.length > TEXTE_ENVOI_MAX ? v.slice(0, TEXTE_ENVOI_MAX).toWellFormed() + "…" : v.toWellFormed());

/** L'identifiant d'un envoi : l'instant de sa préparation au socle (ms), en secondes arrondies. */
const idEnvoi = (quand) => `e-${Math.round(quand / 1000)}`;

/** GET /site/envoi du compte : l'envoi préparé (`ligne`, ou null) et la dernière issue que le socle connaît (`issue`, ou
 *  null ; toujours null d'un socle plus ancien). Lève si le socle ne répond pas. */
async function lireEnvoi(ctx) {
  const relais = relaisSigne(ctx);
  if (!relais) return { ligne: null, issue: null };
  const { s, clePanneau } = relais;
  const r = await ctx.appeler(`${s.base}/site/${s.client}/envoi`, {
    headers: { authorization: `Bearer ${s.cle}`, "x-gestion-compte": await compteSigne(clePanneau, ctx.session.courtier, "GET", "/site/envoi", null) },
    redirect: "manual",
  });
  if (!r.ok) throw new Error(`envoi : ${r.status}`);
  const j = await r.json();
  if (!j || typeof j !== "object" || !("envoi" in j)) throw new Error("envoi illisible");
  const prepare = ms(j.issue?.quand);
  const issue = prepare === null || prepare < 0 ? null : { ...j.issue, id: idEnvoi(prepare) };
  const e = j.envoi;
  if (!e || typeof e !== "object") return { ligne: null, issue };
  const quand = ms(e.quand);
  if (quand === null || quand < 0) throw new Error("envoi sans date");
  // Sans nom, le numéro lisible (numeroLisible), avec son « + », partout : la question, les boutons et la phrase au fil.
  const nom = borne(e.nom, 120) || (chiffres(e.numero) ? numeroLisible(chiffres(e.numero)) : borne(e.numero, 40));
  if (!nom) throw new Error("envoi sans destinataire");
  const ligne = {
    id: idEnvoi(quand), genre: "envoi", personne: personne(nom, e.numero), bien: null, question: `Envoyer à ${nom} ?`,
    gestes: GESTES.envoi, depuis: quand, document: typeof e.document === "string" && e.document.trim() ? borne(e.document, 200) : null,
    // Pour le geste : le bien du site envoyé, le numéro. Le numéro reste dans le corps, jamais dans l'identifiant.
    slug: typeof e.slug === "string" && SLUG.test(e.slug) ? e.slug : null,
    // Le quand du socle tel quel, sans arrondi : le geste le renvoie, comparé à la milliseconde (megga-agents#639).
    quand: e.quand,
    // Un message avec le mot de passe du bien : le titre du bien (null sans bien), jamais le mot de passe lui-même.
    motDePasse: e.mot_de_passe === true, titre: typeof e.titre === "string" && e.titre.trim() ? borne(e.titre, 200) : null,
    texte: texteEnvoi(e.texte), sansReponse: e.depart === "en_cours" || e.depart === "incertain",
  };
  return { ligne, issue };
}

/** L'envoi préparé au socle, une ligne en tête ; aucune sans réglage. */
async function envois(ctx) {
  const { ligne } = await ctx.envoi();
  return ligne ? [ligne] : [];
}

const SOURCES = { envoi: envois, note: notesAPrendre, relance: relances, appel: appels, visiteur: visiteurs, match, brouillon: brouillons, rappel: rappels };

/** Les lignes des genres donnés (tous par défaut), dans l'ordre ; une source en panne n'en rend aucune, son genre est dans
 *  `pannes`. */
async function composer(ctx, genres = ORDRE) {
  const voulus = genres.filter((g) => !MODULE_DE[g] || ctx.config.modules?.has(MODULE_DE[g]));
  const pannes = [];
  const parGenre = await Promise.all(voulus.map(async (g) => {
    try {
      return await SOURCES[g](ctx);
    } catch (e) {
      console.error(`à traiter : ${g} sans lignes`, e?.message ?? e);
      pannes.push(g);
      return [];
    }
  }));
  return { lignes: parGenre.flat(), pannes };
}

// ─── La route ────────────────────────────────────────────────────

/** `contexte` : {config, github} de la gestion (gestion/actions.mjs). */
export async function traiterRoute(request, env, route, session, appeler, contexteGestion = {}) {
  if (session.via || session.role !== "admin") return json({ erreur: ADMIN_SEUL }, 403);
  if (!contexteGestion.config) return json({ erreur: "Introuvable." }, 404);
  const ctx = contexte(request, env, session, appeler, contexteGestion, contexteGestion.config.secret);
  const reponse = async (plus = {}) => {
    // Relu après un geste : les lectures d'avant ne valent plus.
    const frais = contexte(request, env, session, appeler, contexteGestion, contexteGestion.config.secret);
    const { lignes, pannes } = await composer(frais);
    // La trace du matin part après la réponse quand l'appelant le permet : « À traiter » n'attend pas le socle.
    const matin = relancesDuMatin(frais, lignes);
    if (contexteGestion.config.attendre) contexteGestion.config.attendre(matin);
    else await matin;
    const dite = route === ROUTE && await direIssue(frais);
    return json({ lignes, total: lignes.length, ...(pannes.length ? { pannes } : {}), ...(dite ? { trace: true } : {}), ...plus });
  };

  if (route === ROUTE) return request.method === "GET" ? reponse() : json({ erreur: "Introuvable." }, 404);
  if (request.method !== "POST") return json({ erreur: "Introuvable." }, 404);
  const id = PAR_ID.exec(route)[1];
  if (!ID.test(id)) return json({ erreur: "Introuvable." }, 404);
  const genre = GENRE_DE[id[0]];
  if (MODULE_DE[genre] && !ctx.config.modules?.has(MODULE_DE[genre])) return json({ erreur: "Introuvable." }, 404);

  const brut = await request.text().catch(() => null);
  if (brut === null || brut.length > CORPS_MAX) return json({ erreur: "Requête illisible." }, 400);
  let corps;
  try {
    corps = JSON.parse(brut);
  } catch {
    return json({ erreur: "Requête illisible." }, 400);
  }
  const g = typeof corps?.geste === "string" ? corps.geste : "";
  if (!GESTES[genre].includes(g)) return json({ erreur: "Geste inconnu." }, 400);
  // La ligne telle qu'elle est maintenant : un geste sur une ligne absente (déjà traitée, pas encore due) ne fait rien.
  const { lignes, pannes } = await composer(ctx, [genre]);
  const ligne = lignes.find((l) => l.id === id);
  if (!ligne && pannes.length) return json({ erreur: SANS_REPONSE, reessayer: true }, 502);
  // Un envoi déjà réglé dont le socle garde l'issue : le geste ne refait rien, il dit ce qu'il en est advenu.
  const issue = !ligne && genre === "envoi" ? (await ctx.envoi()).issue : null;
  // Un envoi qui n'est plus là, sans issue gardée (un onglet resté ouvert, un autre envoi depuis) : il est peut-être parti.
  if (!ligne && issue?.id !== id) return genre === "envoi" ? json({ erreur: SANS_REPONSE, reessayer: true }, 502) : json({ erreur: "Introuvable." }, 404);
  let nom = "";
  if (genre === "visiteur") {
    nom = typeof corps.nom === "string" ? corps.nom.replace(/\s+/g, " ").trim() : "";
    if (!nom) return json({ erreur: "Nom manquant" }, 400);
  }

  const fait = ligne ? await faire(ctx, ligne, g, nom) : await suiteDuGeste(ctx, issue, g);
  if (fait.erreur) return fait.erreur;
  const trace = fait.trace !== undefined ? fait.trace : fait.phrase ? await tracer(ctx, fait.phrase) : null;
  return reponse({ trace, ...(fait.plus || {}) });
}

/** Le geste écrit : {phrase} (null : sans phrase), {trace} si la phrase est déjà partie, ou {erreur: Response}. */
async function faire(ctx, ligne, geste, nom) {
  const { env, session } = ctx;
  if (ligne.genre === "envoi") return faireEnvoi(ctx, ligne, geste);
  if (ligne.genre === "relance") {
    const demain = jourGeneve(1);
    const suivi = geste === "oui" ? { dernierContact: jourGeneve(0), relance: null } : { relance: demain };
    const r = await versClients(ctx, "PUT", `/clients/recherches/${ligne.ref}`, { suivi });
    if (!r.ok) return { erreur: await refus(r) };
    const { recherche } = await r.json();
    // La trace de Contacts (lot 5, gestion/alix-traces.mjs), posée dans la fiche du client sous « Suivi ».
    await ecrireTrace(env, session.courtier, ligne.ref, geste === "oui" ? "relance" : "report",
      geste === "oui" ? `${relancee(recherche)} le ${jjmm(jourGeneve(0))}` : `Relance reportée au ${jjmm(demain)}`);
    return { phrase: geste === "oui" ? `J’ai noté la relance de ${dansLaPhrase(ligne.personne.nom)}.` : `J’ai reporté la relance de ${dansLaPhrase(ligne.personne.nom)} au ${jjmm(demain)}` };
  }
  if (ligne.genre === "note") {
    if (geste === "oui") {
      try {
        await ecrireNoteDAlix(env, session.courtier, ligne.texte, `alix-${ligne.id}`);
      } catch (e) {
        console.error("à traiter : note non écrite", e?.message ?? e);
        return { erreur: json({ erreur: "L'enregistrement a échoué." }, e?.statut === 503 ? 503 : 502) };
      }
    }
    await noter(env, session.courtier, ligne.id, geste);
    const signes = [...ligne.texte], court = signes.length > NOTE_COURTE ? signes.slice(0, NOTE_COURTE - 1).join("") + "…" : ligne.texte;
    return { phrase: geste === "oui" ? `Je l’ai mis dans les notes\u00a0: «\u00a0${court}\u00a0»` : "Je n’ai rien noté." };
  }
  if (ligne.genre === "visiteur") {
    const r = await versClients(ctx, "POST", "/clients/recherches", { client: { nom, telephone: ligne.personne.telephone } });
    if (!r.ok) return { erreur: await refus(r) };
    await noter(env, session.courtier, ligne.id, geste);
    // Un nom qui n'est qu'un numéro s'écrit lisible, comme la ligne.
    const ajoute = String((await r.json()).recherche?.client?.nom || nom).trim();
    return { phrase: `J’ai ajouté ${/^\+?[\d ]+$/.test(ajoute) && chiffres(ajoute) ? numeroLisible(chiffres(ajoute)) : dansLaPhrase(ajoute)} aux contacts.` };
  }
  if (ligne.genre === "appel" && geste === "plus-tard") {
    await noter(env, session.courtier, ligne.id, geste, instantGeneve(jourGeneve(1), ...(await heureDuReport(ctx))));
    return { phrase: null };
  }
  await noter(env, session.courtier, ligne.id, geste);
  if (ligne.genre === "appel") return { phrase: `Quel jour et à quelle heure, la visite de ${ligne[NOM_DANS_LA_PHRASE] ?? dansLaPhrase(ligne.personne.nom)} ?` };
  if (ligne.genre === "brouillon") return { phrase: `J’ai noté la fiche « ${dansLaPhrase(ligne.bien.titre, 200)} » comme terminée.` };
  return { phrase: null };
}

/** « Envoyer » ou « Annuler » l'envoi préparé : {trace, plus: {etat, inscrit}}, ou {erreur}. */
async function faireEnvoi(ctx, ligne, geste) {
  const relais = relaisSigne(ctx);
  if (!relais) return { erreur: json({ erreur: "Introuvable." }, 404) };
  const { s, clePanneau } = relais;
  // Le quand exact reçu du GET : le socle ne fait le geste que s'il correspond encore à l'envoi préparé, sinon « aucun ».
  const brut = JSON.stringify({ geste, quand: ligne.quand });
  let j;
  try {
    const r = await ctx.appeler(`${s.base}/site/${s.client}/envoi`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${s.cle}`,
        "x-gestion-compte": await compteSigne(clePanneau, ctx.session.courtier, "POST", "/site/envoi", brut),
        "content-type": "application/json",
      },
      body: brut,
      redirect: "manual", // la clé ne suit jamais une redirection
    });
    if (!r.ok) throw new Error(`envoi : ${r.status}`);
    j = await r.json();
  } catch (e) {
    // Rien ne dit si l'envoi est parti : le socle en garde l'issue, le panneau relit les lignes.
    console.error("à traiter : geste d'envoi sans réponse", e?.message ?? e);
    return { erreur: json({ erreur: SANS_REPONSE, reessayer: true }, 502) };
  }
  return suiteDuGeste(ctx, {
    ...j, id: ligne.id, nom: j?.nom || ligne.personne?.nom, numero: j?.numero || ligne.personne?.telephone,
    slug: j?.slug || ligne.slug, document: j?.document ?? Boolean(ligne.document),
  }, geste);
}

// L'ISSUE D'UN ENVOI (23.12.2026). La réponse d'un geste peut se perdre alors que le message est parti (le socle qui
// s'éveille, un délai dépassé, l'onglet fermé). Le socle garde l'issue de chaque envoi sept jours : {quand, etat, nom,
// numero, slug, document, recherche, par, fini}. La gestion en écrit la suite une seule fois, qu'elle l'apprenne par la
// réponse du geste, par un second geste ou par une lecture : le bien inscrit dans la recherche du client, la phrase
// d'Alix au fil. « Une seule fois » : la marque e-<quand> d'alix_traites, posée avant. `geste` y vaut « ecrit », ou
// « a-dire » quand la phrase n'est pas passée : le bien est inscrit, la lecture suivante ne redit que la phrase. Un envoi
// parti au oui dit dans la conversation (`par: "fil"`) : Alix l'a dit elle-même et son outil a inscrit le bien.

/** La phrase d'Alix pour l'issue d'un envoi ; null : rien à dire ; undefined : ce n'est pas une issue (échec, « aucun »). */
function phraseEnvoi(issue) {
  // Le socle met le numéro, sans « + », à la place d'un nom absent : un numéro s'écrit au fil lisible, avec son « + », comme
  // dans la ligne et les boutons.
  const nom = String(issue.nom || issue.numero || "").trim();
  const qui = /^\+?[\d ]+$/.test(nom) && chiffres(nom) ? numeroLisible(chiffres(nom)) : dansLaPhrase(nom);
  // Un essai d'avant, resté sans réponse, est peut-être parti : plus rien n'affirme le contraire.
  const rien = issue.incertain === true ? "" : "Rien n’est parti.";
  switch (issue.etat) {
    case "envoye": return `J’ai envoyé ${issue.document ? "la fiche" : "le message"} à ${qui} sur WhatsApp.`;
    // Hors des 24 heures, seul le modèle d'ouverture est parti. Un nom qui finit par un point (« S.A. ») ne le double pas.
    case "ouverture": return `Message d’ouverture envoyé à ${qui.replace(/\.+$/, "")}. ${issue.document ? "La fiche" : "Le message"} part dès sa réponse.`;
    case "bloque": return `Numéro bloqué. ${rien}`.trim();
    case "plafond": return `Plafond du jour atteint. ${rien}`.trim();
    case "change": return rien || null;
    case "annule": return rien ? "Je n’ai rien envoyé." : null;
    default: return undefined;
  }
}

/** La suite d'un geste d'après l'état de l'envoi : {trace, plus: {etat, inscrit}}, ou {erreur}. */
async function suiteDuGeste(ctx, issue, geste) {
  const { etat } = issue;
  if (etat === "en_cours" || etat === "incertain" || (etat === "echec" && issue.incertain === true)) return { erreur: json({ erreur: SANS_REPONSE, reessayer: true }, 502) };
  if (geste === "annuler" && etat === "aucun") return { trace: null, plus: { etat, inscrit: null } };
  if (phraseEnvoi(issue) === undefined) return { erreur: json({ erreur: PAS_FAIT }, 409) };
  const { trace, inscrit } = await conclure(ctx, issue);
  return { trace, plus: { etat, inscrit } };
}

/** L'issue que le socle garde et que le fil ne dit pas encore : vrai si sa phrase vient d'y entrer. Ne lève pas. */
async function direIssue(ctx) {
  try {
    const { issue } = await ctx.envoi();
    if (!issue || !phraseEnvoi(issue) || (await ctx.traitees()).get(issue.id)?.geste === "ecrit") return false;
    return (await conclure(ctx, issue)).trace === true;
  } catch {
    return false; // le socle ou la base en panne, déjà noté : la lecture suivante
  }
}

/** Écrit la suite d'une issue si personne ne l'a fait. `trace` : vrai (la phrase est au fil), faux (elle n'est pas passée),
 *  null (rien à dire) ; `inscrit` : ce que rend inscrireEnvoi, null si ce n'était pas à faire. Ne lève pas. */
async function conclure(ctx, issue) {
  const { env, session, config } = ctx, compte = session.courtier;
  const phrase = phraseEnvoi(issue);
  if (!phrase || issue.par === "fil") return { trace: null, inscrit: null };
  const ecrire = (async () => {
    let aFaire = "tout";
    try {
      aFaire = await prendreSuite(env, compte, issue.id);
    } catch (e) {
      // Sans marque, ni phrase ni inscription : écrites maintenant, la lecture suivante les referait.
      console.error("à traiter : suite d'un envoi sans marque", e?.message ?? e);
      return { trace: false, inscrit: null };
    }
    if (!aFaire) return { trace: true, inscrit: null };
    // Seul un envoi parti s'inscrit : rien après le modèle d'ouverture (Julien, 19.12.2026).
    const slug = aFaire === "tout" && issue.etat === "envoye" && SLUG.test(String(issue.slug || "")) ? issue.slug : null;
    const inscrit = slug ? await inscrireEnvoi(ctx, issue, slug) : null;
    const trace = await tracer(ctx, phrase);
    if (!trace) await resteADire(env, compte, issue.id);
    return { trace, inscrit };
  })();
  config.attendre?.(ecrire); // l'onglet fermé entre-temps n'arrête pas la suite à moitié
  return ecrire;
}

/** Le bien envoyé, inscrit au jour du départ dans la recherche que le socle nomme (`visee`), sinon dans la seule de ses
 *  recherches dont le client a ce numéro (inscrire_envoi du socle). Celles de ce courtier seulement, même pour un admin,
 *  qui voit aussi celles des autres. Vrai si inscrit, null si la recherche nommée n'est pas (ou plus) la sienne, ou si
 *  aucune ou plusieurs recherches ont ce numéro, faux sur une panne. Ne lève pas. */
async function inscrireEnvoi(ctx, { numero, recherche: visee, fini }, slug) {
  try {
    const voulu = chiffres(numero);
    if (!visee && !voulu) return null;
    const siennes = (await ctx.recherches()).filter((r) => r.courtier === ctx.session.courtier && (visee ? r.id === visee : chiffres(r.client?.telephone) === voulu));
    if (siennes.length !== 1) return null;
    // Une horloge en avance au socle ne met pas l'envoi dans le futur, que la route refuse.
    const date = jourDe(Math.min(ms(fini) ?? Infinity, Date.now()));
    const r = await versClients(ctx, "POST", `/clients/recherches/${siennes[0].id}/envois`, { slug, date });
    if (!r.ok) throw new Error(`inscription : ${r.status}`);
    return true;
  } catch (e) {
    console.error("à traiter : envoi non inscrit dans la recherche du client", e?.message ?? e);
    return false;
  }
}

/** Une écriture de recherche par gestion/clients.mjs, avec la session : les mêmes règles que la gestion. */
function versClients(ctx, methode, route, corps) {
  const requete = new Request(new URL(`/api/gestion${route}`, ctx.request.url), {
    method: methode, headers: { "content-type": "application/json" }, body: JSON.stringify(corps),
  });
  return clientsRoute(requete, ctx.env, route, ctx.config, ctx.session, ctx.github);
}

/** Le refus de gestion/clients.mjs, rendu tel quel (statut et erreur). */
async function refus(r) {
  const j = await r.json().catch(() => null);
  return json({ erreur: j?.erreur || "L'enregistrement a échoué." }, r.status >= 400 ? r.status : 502);
}

/** La phrase d'Alix au fil du compte : vrai si la porte l'a prise. Ne lève pas. */
async function tracer(ctx, texte) {
  return (await posterTrace(ctx, texte))?.ok === true;
}

/** La phrase d'Alix au fil du compte : le message rangé {id, quand}, ou null. Ne lève pas. */
async function tracerMessage(ctx, texte) {
  const r = await posterTrace(ctx, texte);
  const j = r?.ok ? await r.json().catch(() => null) : null;
  return j && j.id !== undefined && j.id !== null && j.id !== "" ? j : null;
}

/** POST <socle>/site/<client>/conversation/trace {texte}, compte signé : la réponse, ou null sans réglage ni réponse. */
async function posterTrace(ctx, texte) {
  const relais = relaisSigne(ctx);
  if (!relais) return null;
  const { s, clePanneau } = relais;
  try {
    const r = await ctx.appeler(`${s.base}/site/${s.client}/conversation/trace`, {
      method: "POST",
      headers: {
        authorization: `Bearer ${s.cle}`,
        "x-gestion-compte": await compteSigne(clePanneau, ctx.session.courtier, "POST", "/site/conversation/trace", texte),
        "content-type": "application/json",
      },
      body: JSON.stringify({ texte }),
      redirect: "manual", // la clé ne suit jamais une redirection
    });
    if (!r.ok) console.error("à traiter : trace refusée", r.status);
    return r;
  } catch (e) {
    console.error("à traiter : trace non envoyée", e?.message ?? e);
    return null;
  }
}

// LA RELANCE DU MATIN (lot 5, décision 6). En composant les lignes, après 8 h à Genève, chaque recherche dont la relance
// est aujourd'hui reçoit une fois par jour, au fil du compte, la trace « <Nom> est à relancer aujourd’hui. », et la carte
// du client est rangée avec ce message (gestion/alix-cartes.mjs). « Déjà écrit ce jour » : une marque j-<recherche>-<jour>
// dans alix_traites, posée avant la trace (deux lectures simultanées n'en écrivent qu'une) et retirée si la trace n'est pas
// prise. Rien de ceci n'empêche de rendre les lignes.
const HEURE_DU_MATIN = 8;

async function relancesDuMatin(ctx, lignes) {
  try {
    if (!relaisSigne(ctx)) return;
    const aujourdhui = jourGeneve(0);
    if (Date.now() < instantGeneve(aujourdhui, HEURE_DU_MATIN)) return;
    const dues = lignes.filter((l) => l.genre === "relance");
    if (!dues.length) return;
    const recherches = new Map((await ctx.recherches()).map((r) => [r.id, r]));
    for (const l of dues) {
      const nom = dansLaPhrase(l.personne?.nom);
      if (recherches.get(l.ref)?.suivi?.relance !== aujourdhui || !nom) continue;
      const marque = `j-${l.ref}-${aujourdhui}`;
      if (!(await reserver(ctx.env, ctx.session.courtier, marque))) continue;
      const message = await tracerMessage(ctx, `${nom} est à relancer aujourd’hui.`);
      if (!message) {
        await liberer(ctx.env, ctx.session.courtier, marque);
        continue;
      }
      try {
        await rangerCartes(ctx.env, ctx.session.courtier, message.id, "cartes", [{ genre: "client", ref: l.ref }]);
      } catch (e) {
        console.error("alix_cartes : carte de la relance non rangée", e?.message ?? e);
      }
    }
  } catch (e) {
    console.error("à traiter : relance du matin non écrite", e?.message ?? e);
  }
}
