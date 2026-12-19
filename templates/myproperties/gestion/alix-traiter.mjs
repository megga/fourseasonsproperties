// « À traiter », au-dessus du fil du panneau d'Alix (plan du 18.12.2026, lot 3, tâche 3) : ce qui attend le compte
// connecté. Les lignes se composent à chaque GET depuis les données elles-mêmes ; chaque geste écrit une vraie donnée,
// puis la gestion envoie au fil la phrase d'Alix qui le dit.
//
//   GET  /api/gestion/alix/a-traiter        → {lignes, total}
//   POST /api/gestion/alix/a-traiter/<id>   {geste, nom?} → {lignes, total, trace}
//
// Une ligne : {id, genre, personne, bien, question, gestes, depuis, …}, du plus urgent au moins urgent, par genre dans
// cet ordre, la plus ancienne d'abord dans chacun. `personne` {nom, initiales, telephone} ou null ; `bien` {slug, titre,
// commune} ou null, jamais l'adresse ; `depuis` en millisecondes, ou null. Le numéro d'une personne n'est que dans le
// corps (« Appeler », « WhatsApp ») : l'identifiant d'une ligne qui en dépend est une empreinte (HMAC-SHA256 de
// GESTION_SECRET, 16 hexadécimaux), jamais le numéro, ni la clé R2 d'une demande.
//   relance   r-<recherche>   une recherche visible (GET /clients) dont la relance est passée ou du jour à Genève, ni
//                             conclue ni suspendue. « Relancé ? » : oui (dernier contact au jour, relance vidée), plus-tard
//                             (relance au lendemain), écrits par PUT /clients/recherches/<id>. `ref` : la recherche.
//   appel     d-<empreinte>   une demande du site (R2, demandes/<jour>/…) des 14 derniers jours. « Visite fixée ? » : oui
//                             (fermée), plus-tard (gardée avec `reportee: true`, `rappel: "9 h"` et `jour` (« demain », ou « aujourdhui »
//                             une fois minuit passé) jusqu'au lendemain à
//                             l'heure des rappels du client, puis ligne ordinaire).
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
//                             et `titre` (le bien, ou null). envoyer : POST /site/envoi {geste: "envoyer", quand} (le
//                             socle compare `quand` à la milliseconde ; autre : « aucun », rien ne part) ; « envoye » d'un bien du
//                             site (`slug`) : inscrit dans la seule recherche dont le client a le même numéro (chiffres
//                             internationaux ; aucune ou plusieurs : rien), par POST /clients/recherches/<id>/envois
//                             {slug, date du jour à Genève}, puis « J’ai envoyé la fiche à … sur WhatsApp. » (ou « le
//                             message » sans fiche). « ouverture » (hors des 24 heures, le modèle d'ouverture est parti) :
//                             ni inscription ni phrase, comme le socle. « bloque », « plafond » : l'envoi est effacé au socle,
//                             « Numéro bloqué. Rien n’est parti. » ou « Plafond du jour atteint. Rien n’est parti. » au fil.
//                             « echec », « aucun » : 409 « Pas fait. Réessaie. », rien de noté : la ligne reste tant que
//                             le socle garde l'envoi préparé.
//                             annuler : POST /site/envoi {geste: "annuler", quand}, puis « Je n’ai rien envoyé. » ; déjà parti
//                             (« aucun ») : sans phrase. La réponse porte aussi `etat` et `inscrit` (vrai, faux sur une
//                             panne, null sans inscription à faire) ; une inscription ou une phrase en panne n'annule pas
//                             l'envoi.
// Les relances suivent les droits de GET /clients ; un geste passe par les routes de gestion/clients.mjs, avec la
// session. Chaque genre suit son module : relance et visiteur « contacts », match « match », brouillon « fiche-pdf ».
// Une source en panne (socle endormi, R2, D1) retire ses lignes et se note en console.error ; les autres restent.
//
// LA TABLE. alix_traites, dans la base des recherches (liaison RECHERCHES) comme alix_actions, créée au premier appel :
// ce qui n'a pas d'état ailleurs (une demande traitée, un brouillon dit terminé, un rappel fait, un visiteur ajouté, un
// report). `jusqua` non nul : la ligne revient à cette heure (ms) ; nul : fermée. Une ligne par compte et par ligne ;
// celles des demandes, des visiteurs et des rappels se purgent après 30 jours (leurs sources n'en gardent pas autant).
//
// LA TRACE. Après un geste réussi, la phrase d'Alix part au fil : POST <socle>/site/<client>/conversation/trace
// {texte}, signée comme le POST de la conversation (gestion/alix.mjs). Un échec n'annule pas le geste : `trace: false`.
// Un geste sans phrase (rappel fait, appel reporté) : `trace: null`.
//
// La garde du module et de la liste de comptes est faite avant, dans gestion() (gestion/alix-panneau.mjs) ; ici, comme
// les autres routes du panneau, l'admin par cookie seulement : Alix et un courtier reçoivent 403.
//
// Importé par gestion/alix.mjs, jamais servi.

import { json, peutModifier } from "./serveur.mjs";
import { CHEMIN_DONNEES, lire } from "./depot.mjs";
import { trouverAnnonce } from "./annonces.mjs";
import { ficheSupprimee, ligneFiche } from "./actions.mjs";
import { clientsRoute, recherchesVisibles } from "./clients.mjs";
import { partenairesRoute } from "./partenaires.mjs";
import { slugActuel } from "./renommes.mjs";
import { hmacHex } from "./signature.mjs";
import { socle } from "./socle.mjs";
import { cleDuPanneau, compteSigne, COMPTE_SIGNE } from "./alix.mjs";

const ROUTE = "/alix/a-traiter";
const PAR_ID = /^\/alix\/a-traiter\/([^/]+)$/;
const ID = /^(?:r-r[0-9a-f]{10}|[dv]-[0-9a-f]{16}|m|f-[a-z0-9-]{1,120}|p-[A-Za-z0-9_-]{1,64}|e-[0-9]{1,13})$/;
export const relevantDuTraiter = (route) => route === ROUTE || PAR_ID.test(route);

const ORDRE = ["envoi", "relance", "appel", "visiteur", "match", "brouillon", "rappel"];
const GESTES = {
  envoi: ["envoyer", "annuler"], relance: ["oui", "plus-tard"], appel: ["oui", "plus-tard"], visiteur: ["ajoute"], match: [], brouillon: ["terminee"],
  rappel: ["fait"],
};
const GENRE_DE = { e: "envoi", r: "relance", d: "appel", v: "visiteur", m: "match", f: "brouillon", p: "rappel" };
const PAS_FAIT = "Pas fait. Réessaie.";
const SANS_REPONSE = "Alix ne répond pas. Réessayez dans un instant.";
const MODULE_DE = { relance: "contacts", visiteur: "contacts", match: "match", brouillon: "fiche-pdf" };
const ADMIN_SEUL = "Réservé à l'administrateur de l'agence.";
const CORPS_MAX = 4096;
const JOURS_DEMANDES = 14;
const DEMANDES_MAX = 200;
const PURGE_MS = 30 * 864e5;
const CHERCHE_ENCORE = new Set(["active", "en-attente"]);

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

/** Les lignes traitées de ce compte : Map ligne → {geste, jusqua}. */
async function traitees(env, compte) {
  const db = await baseTraites(env);
  const { results } = await db.prepare("SELECT ligne, geste, jusqua FROM alix_traites WHERE compte = ?").bind(compte).all();
  return new Map(results.map((l) => [l.ligne, { geste: l.geste, jusqua: l.jusqua ?? null }]));
}

/** Ferme une ligne (jusqua null) ou la reporte (jusqua en ms) ; purge au passage les vieilles lignes du compte. */
async function noter(env, compte, ligne, geste, jusqua = null) {
  const db = await baseTraites(env);
  const quand = Date.now();
  await db.batch([
    db.prepare(`INSERT INTO alix_traites (compte, ligne, geste, jusqua, quand) VALUES (?, ?, ?, ?, ?)
      ON CONFLICT (compte, ligne) DO UPDATE SET geste = excluded.geste, jusqua = excluded.jusqua, quand = excluded.quand`)
      .bind(compte, ligne, geste, jusqua, quand),
    db.prepare("DELETE FROM alix_traites WHERE compte = ? AND quand < ? AND substr(ligne, 1, 2) IN ('d-', 'v-', 'p-')").bind(compte, quand - PURGE_MS),
  ]);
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
function instantGeneve(jour, heure, minute = 0) {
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
  };
  return ctx;
}

/** Une ligne d'alix_traites : fermée (null), ou reportée : elle reste, « rappel demain à 9 h » (reportee, a), jusqu'à
 *  l'heure dite, puis redevient une ligne ordinaire (maquette : « Plus tard » garde la ligne). */
async function etat(ctx, id) {
  const t = (await ctx.traitees()).get(id);
  if (!t) return { visible: true };
  if (t.jusqua === null) return { visible: false };
  if (t.jusqua <= Date.now()) return { visible: true };
  // Reporté avant minuit et lu après : le rappel est le jour même.
  return { visible: true, reportee: true, a: heureGeneve(t.jusqua), jour: jourDe(t.jusqua) === jourGeneve(0) ? "aujourdhui" : "demain" };
}

async function relances(ctx) {
  const aujourdhui = jourGeneve(0);
  return (await ctx.recherches())
    .filter((r) => r.suivi?.relance && r.suivi.relance <= aujourdhui && !["conclue", "suspendue"].includes(r.suivi?.statut))
    .sort((a, b) => a.suivi.relance.localeCompare(b.suivi.relance) || String(a.cree).localeCompare(String(b.cree)))
    .map((r) => ({
      id: `r-${r.id}`, genre: "relance", personne: personne([r.client?.prenom, r.client?.nom].filter(Boolean).join(" "), r.client?.telephone),
      bien: null, question: "Relancé ?", gestes: GESTES.relance, depuis: instantGeneve(r.suivi.relance, 0), ref: r.id,
    }));
}

async function appels(ctx) {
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
  const lignes = [];
  for (const [cle, d] of lues) {
    const recue = Date.parse(d?.recue || "");
    if (!d || !(recue >= limite)) continue;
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
  return lignes.sort((a, b) => a.depuis - b.depuis);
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
  const nombre = new Set(paires.filter((p) => {
    const x = recherches.get(p.recherche);
    return x && CHERCHE_ENCORE.has(x.suivi?.statut || "active") && biens.has(p.slug) && !p.ecartee && !envoye(x, p.slug);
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

/** L'envoi préparé au socle (GET /site/envoi), une ligne en tête ; aucune sans réglage. Lève si le socle ne répond pas. */
async function envois(ctx) {
  const relais = relaisSigne(ctx);
  if (!relais) return [];
  const { s, clePanneau } = relais;
  const r = await ctx.appeler(`${s.base}/site/${s.client}/envoi`, {
    headers: { authorization: `Bearer ${s.cle}`, "x-gestion-compte": await compteSigne(clePanneau, ctx.session.courtier, "GET", "/site/envoi", null) },
    redirect: "manual",
  });
  if (!r.ok) throw new Error(`envoi : ${r.status}`);
  const j = await r.json();
  if (!j || typeof j !== "object" || !("envoi" in j)) throw new Error("envoi illisible");
  const e = j.envoi;
  if (!e || typeof e !== "object") return [];
  const quand = ms(e.quand);
  if (quand === null || quand < 0) throw new Error("envoi sans date");
  // Sans nom, le numéro en forme internationale, avec son « + », partout : la question, les boutons et la phrase au fil.
  const nom = borne(e.nom, 120) || (chiffres(e.numero) ? `+${chiffres(e.numero)}` : borne(e.numero, 40));
  if (!nom) throw new Error("envoi sans destinataire");
  return [{
    id: `e-${Math.round(quand / 1000)}`, genre: "envoi", personne: personne(nom, e.numero), bien: null, question: `Envoyer à ${nom} ?`,
    gestes: GESTES.envoi, depuis: quand, document: typeof e.document === "string" && e.document.trim() ? borne(e.document, 200) : null,
    // Pour le geste : le bien du site envoyé, le numéro. Le numéro reste dans le corps, jamais dans l'identifiant.
    slug: typeof e.slug === "string" && /^[a-z0-9-]{1,120}$/.test(e.slug) ? e.slug : null,
    // Le quand du socle tel quel, sans arrondi : le geste le renvoie, comparé à la milliseconde (megga-agents#639).
    quand: e.quand,
    // Un message avec le mot de passe du bien : le titre du bien (null sans bien), jamais le mot de passe lui-même.
    motDePasse: e.mot_de_passe === true, titre: typeof e.titre === "string" && e.titre.trim() ? borne(e.titre, 200) : null,
  }];
}

const SOURCES = { envoi: envois, relance: relances, appel: appels, visiteur: visiteurs, match, brouillon: brouillons, rappel: rappels };

/** Les lignes des genres donnés (tous par défaut), dans l'ordre ; une source en panne n'en rend aucune. */
async function composer(ctx, genres = ORDRE) {
  const voulus = genres.filter((g) => !MODULE_DE[g] || ctx.config.modules?.has(MODULE_DE[g]));
  const parGenre = await Promise.all(voulus.map(async (g) => {
    try {
      return await SOURCES[g](ctx);
    } catch (e) {
      console.error(`à traiter : ${g} sans lignes`, e?.message ?? e);
      return [];
    }
  }));
  return parGenre.flat();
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
    const lignes = await composer(frais);
    return json({ lignes, total: lignes.length, ...plus });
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
  const ligne = (await composer(ctx, [genre])).find((l) => l.id === id);
  if (!ligne) return json({ erreur: "Introuvable." }, 404);
  let nom = "";
  if (genre === "visiteur") {
    nom = typeof corps.nom === "string" ? corps.nom.replace(/\s+/g, " ").trim() : "";
    if (!nom) return json({ erreur: "Nom manquant" }, 400);
  }

  const fait = await faire(ctx, ligne, g, nom);
  if (fait.erreur) return fait.erreur;
  const trace = fait.phrase ? await tracer(ctx, fait.phrase) : null;
  return reponse({ trace, ...(fait.plus || {}) });
}

/** Le geste écrit : {phrase} (null : sans phrase), ou {erreur: Response}. */
async function faire(ctx, ligne, geste, nom) {
  const { env, session } = ctx;
  if (ligne.genre === "envoi") return faireEnvoi(ctx, ligne, geste);
  if (ligne.genre === "relance") {
    const demain = jourGeneve(1);
    const suivi = geste === "oui" ? { dernierContact: jourGeneve(0), relance: null } : { relance: demain };
    const r = await versClients(ctx, "PUT", `/clients/recherches/${ligne.ref}`, { suivi });
    if (!r.ok) return { erreur: await refus(r) };
    return { phrase: geste === "oui" ? `J’ai noté la relance de ${dansLaPhrase(ligne.personne.nom)}.` : `J’ai reporté la relance de ${dansLaPhrase(ligne.personne.nom)} au ${jjmm(demain)}` };
  }
  if (ligne.genre === "visiteur") {
    const r = await versClients(ctx, "POST", "/clients/recherches", { client: { nom, telephone: ligne.personne.telephone } });
    if (!r.ok) return { erreur: await refus(r) };
    await noter(env, session.courtier, ligne.id, geste);
    return { phrase: `J’ai ajouté ${dansLaPhrase((await r.json()).recherche?.client?.nom || nom)} aux contacts.` };
  }
  if (ligne.genre === "appel" && geste === "plus-tard") {
    await noter(env, session.courtier, ligne.id, geste, instantGeneve(jourGeneve(1), ...(await heureDuReport(ctx))));
    return { phrase: null };
  }
  await noter(env, session.courtier, ligne.id, geste);
  if (ligne.genre === "appel") return { phrase: `Quel jour et à quelle heure, la visite de ${dansLaPhrase(ligne.personne.nom)} ?` };
  if (ligne.genre === "brouillon") return { phrase: `J’ai noté la fiche « ${dansLaPhrase(ligne.bien.titre, 200)} » comme terminée.` };
  return { phrase: null };
}

/** « Envoyer » ou « Annuler » l'envoi préparé : {phrase, plus: {etat, inscrit}}, ou {erreur}. */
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
    // Rien ne dit que l'envoi est parti : le panneau relit la ligne, qui est encore là s'il n'est pas parti.
    console.error("à traiter : geste d'envoi sans réponse", e?.message ?? e);
    return { erreur: json({ erreur: SANS_REPONSE, reessayer: true }, 502) };
  }
  const etat = j?.etat;
  // Le socle met le numéro, sans « + », à la place d'un nom absent : un numéro s'écrit au fil avec son « + », comme
  // dans la ligne et les boutons.
  const nomBrut = String(j?.nom || ligne.personne?.nom || "").trim();
  const qui = /^\+?[\d ]+$/.test(nomBrut) && chiffres(nomBrut) ? `+${chiffres(nomBrut)}` : dansLaPhrase(nomBrut);
  if (geste === "annuler") {
    if (etat === "annule") return { phrase: "Je n’ai rien envoyé.", plus: { etat, inscrit: null } };
    if (etat === "aucun") return { phrase: null, plus: { etat, inscrit: null } };
    return { erreur: json({ erreur: PAS_FAIT }, 409) };
  }
  // Hors des 24 heures, seul le modèle d'ouverture est parti : rien d'inscrit tant que la fiche n'est pas partie
  // (Julien, 19.12.2026). Une phrase pour une fiche, une autre pour un message seul. Un nom qui finit par un point
  // (« S.A. ») ne double pas le point.
  if (etat === "ouverture") {
    const phrase = `Message d’ouverture envoyé à ${qui.replace(/\.+$/, "")}. ${ligne.document ? "La fiche" : "Le message"} part dès sa réponse.`;
    return { phrase, plus: { etat, inscrit: null } };
  }
  // Numéro bloqué, plafond du jour : le socle a effacé l'envoi préparé, la ligne part et la phrase de Julien
  // (19.12.2026) s'écrit au fil. Une panne (« echec ») : l'envoi est gardé, la ligne reste avec « Pas fait. Réessaie. ».
  if (etat === "bloque") return { phrase: "Numéro bloqué. Rien n’est parti.", plus: { etat, inscrit: null } };
  if (etat === "plafond") return { phrase: "Plafond du jour atteint. Rien n’est parti.", plus: { etat, inscrit: null } };
  if (etat !== "envoye") return { erreur: json({ erreur: PAS_FAIT }, 409) };
  const slug = typeof j.slug === "string" && /^[a-z0-9-]{1,120}$/.test(j.slug) ? j.slug : ligne.slug;
  const inscrit = slug ? await inscrireEnvoi(ctx, j.numero || ligne.personne?.telephone, slug) : null;
  const phrase = ligne.document ? `J’ai envoyé la fiche à ${qui} sur WhatsApp.` : `J’ai envoyé le message à ${qui} sur WhatsApp.`;
  return { phrase, plus: { etat, inscrit } };
}

/** Le bien envoyé, inscrit dans la seule recherche visible dont le client a ce numéro (inscrire_envoi du socle) : vrai si
 *  inscrit, null si aucune ou plusieurs recherches ont ce numéro, faux sur une panne. Ne lève pas. */
async function inscrireEnvoi(ctx, numero, slug) {
  try {
    const voulu = chiffres(numero);
    if (!voulu) return null;
    const siennes = (await ctx.recherches()).filter((r) => chiffres(r.client?.telephone) === voulu);
    if (siennes.length !== 1) return null;
    const r = await versClients(ctx, "POST", `/clients/recherches/${siennes[0].id}/envois`, { slug, date: jourGeneve(0) });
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
  const s = socle(ctx.env);
  const clePanneau = s && cleDuPanneau(ctx.env, s.cle);
  if (!clePanneau || !COMPTE_SIGNE.test(String(ctx.session.courtier ?? ""))) return false;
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
    return r.ok;
  } catch (e) {
    console.error("à traiter : trace non envoyée", e?.message ?? e);
    return false;
  }
}
