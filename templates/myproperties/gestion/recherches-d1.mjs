// Les recherches des clients de Greg dans leur propre base, Cloudflare D1 (Greg, vocal du 22.11.2026 ; Julien :
// « D1 séparée »). Une base à part, « fsp-recherches » (juridiction UE), liée au projet Pages sous RECHERCHES :
// ni dans le dépôt, ni dans la base de MEGGA, et sa consommation se lit seule.
//
// Une colonne par donnée de Greg ; les listes (types, communes, critères) en JSON. Les biens envoyés et le retour du
// client sur chacun, dans « envois ». Les tables se créent au premier appel ; les recherches rangées jusqu'ici dans R2
// (acces/clients.json, chiffré) y passent une fois, au même moment, et le fichier garde le privé des biens.
//
// La colonne « notes » (l'ancien champ Notes de la fiche) ne s'écrit plus que par la reprise de R2 et par la copie de la
// note de la fiche (gestion/notes-d1.mjs, étape 2 de l'espace Notes) : creer() la laisse vide, remplacer() n'y touche pas.
//
// Importé par gestion/clients.mjs, qui garde les routes et les droits.

import { slugActuel } from "./renommes.mjs";

const TABLES = [
  `CREATE TABLE IF NOT EXISTS recherches (
    id TEXT PRIMARY KEY, courtier TEXT NOT NULL, cree TEXT NOT NULL, modifie TEXT NOT NULL,
    nom TEXT NOT NULL, prenom TEXT NOT NULL DEFAULT '', telephone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
    contact_direct INTEGER, apporteur TEXT NOT NULL DEFAULT '',
    vente_location TEXT, types TEXT NOT NULL DEFAULT '[]', communes TEXT NOT NULL DEFAULT '[]', quartiers TEXT NOT NULL DEFAULT '[]',
    surface_min INTEGER, terrain_min INTEGER, chambres INTEGER, sdb INTEGER,
    budget_min INTEGER, budget_ideal INTEGER, budget_max INTEGER, devise TEXT NOT NULL DEFAULT 'CHF', periode TEXT,
    renovation INTEGER, budget_hors_renovation INTEGER, budget_renovation INTEGER,
    indispensables TEXT NOT NULL DEFAULT '[]', redhibitoires TEXT NOT NULL DEFAULT '[]',
    places_parking INTEGER, places_garage INTEGER, delai TEXT, delai_avant TEXT, piscine TEXT, financement TEXT, off_market INTEGER,
    statut TEXT NOT NULL DEFAULT 'active', dernier_contact TEXT, relance TEXT, notes TEXT NOT NULL DEFAULT '')`,
  `CREATE TABLE IF NOT EXISTS envois (
    id INTEGER PRIMARY KEY AUTOINCREMENT, recherche TEXT NOT NULL REFERENCES recherches(id) ON DELETE CASCADE,
    reference TEXT NOT NULL DEFAULT '', slug TEXT NOT NULL DEFAULT '', envoye TEXT NOT NULL, retour TEXT NOT NULL DEFAULT '')`,
  "CREATE INDEX IF NOT EXISTS envois_recherche ON envois (recherche)",
  "CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)",
];

// Les colonnes ajoutées après la création de la table (09.12.2026) : ajoutées une fois à une base qui ne les a pas.
const AJOUTS = [["delai_avant", "TEXT"], ["piscine", "TEXT"]];

// Les colonnes, et d'où chacune se lit dans une recherche ({client, criteres, suivi, notes}).
const COLONNES = [
  ["nom", (r) => r.client.nom], ["prenom", (r) => r.client.prenom], ["telephone", (r) => r.client.telephone], ["email", (r) => r.client.email],
  ["contact_direct", (r) => bool(r.client.direct)], ["apporteur", (r) => r.client.apporteur],
  ["vente_location", (r) => r.criteres.transaction], ["types", (r) => JSON.stringify(r.criteres.types)],
  ["communes", (r) => JSON.stringify(r.criteres.communes)], ["quartiers", (r) => JSON.stringify(r.criteres.quartiers)],
  ["surface_min", (r) => r.criteres.surface], ["terrain_min", (r) => r.criteres.terrain], ["chambres", (r) => r.criteres.chambres], ["sdb", (r) => r.criteres.sdb],
  ["budget_min", (r) => r.criteres.budgetMin], ["budget_ideal", (r) => r.criteres.budgetIdeal], ["budget_max", (r) => r.criteres.budgetMax],
  ["devise", (r) => r.criteres.devise], ["periode", (r) => r.criteres.periode],
  ["renovation", (r) => bool(r.criteres.renovation)], ["budget_hors_renovation", (r) => r.criteres.budgetHorsRenovation],
  ["budget_renovation", (r) => r.criteres.budgetRenovation],
  ["indispensables", (r) => JSON.stringify(r.criteres.indispensables)], ["redhibitoires", (r) => JSON.stringify(r.criteres.redhibitoires)],
  ["places_parking", (r) => r.criteres.parking], ["places_garage", (r) => r.criteres.garage], ["delai", (r) => r.criteres.delai],
  ["delai_avant", (r) => r.criteres.delaiAvant], ["piscine", (r) => r.criteres.piscineVoulue],
  ["financement", (r) => r.criteres.financement], ["off_market", (r) => bool(r.criteres.offMarket)],
  ["statut", (r) => r.suivi.statut], ["dernier_contact", (r) => r.suivi.dernierContact], ["relance", (r) => r.suivi.relance],
  ["notes", (r) => r.notes],
];
const bool = (v) => (v === true ? 1 : v === false ? 0 : null);
const lireBool = (v) => (v === 1 ? true : v === 0 ? false : null);
const liste = (v) => { try { const l = JSON.parse(v || "[]"); return Array.isArray(l) ? l : []; } catch { return []; } };

/** Une ligne de la base en recherche ({client, criteres, suivi, envois, notes}), comme l'API la rend. */
export function depuisLigne(l, envois = []) {
  return {
    id: l.id, courtier: l.courtier, cree: l.cree, modifie: l.modifie,
    client: { nom: l.nom, prenom: l.prenom, telephone: l.telephone, email: l.email, direct: lireBool(l.contact_direct), apporteur: l.apporteur },
    criteres: {
      transaction: l.vente_location, types: liste(l.types), communes: liste(l.communes), quartiers: liste(l.quartiers),
      surface: l.surface_min, terrain: l.terrain_min, chambres: l.chambres, sdb: l.sdb,
      budgetMin: l.budget_min, budgetIdeal: l.budget_ideal, budgetMax: l.budget_max, devise: l.devise, periode: l.periode,
      renovation: lireBool(l.renovation), budgetHorsRenovation: l.budget_hors_renovation, budgetRenovation: l.budget_renovation,
      indispensables: liste(l.indispensables), redhibitoires: liste(l.redhibitoires),
      parking: l.places_parking, garage: l.places_garage, delai: l.delai, delaiAvant: l.delai_avant ?? null,
      piscineVoulue: l.piscine ?? null, financement: l.financement, offMarket: lireBool(l.off_market),
    },
    suivi: { statut: l.statut, dernierContact: l.dernier_contact, relance: l.relance },
    // Un envoi noté avant le renommage d'un bien suit le bien (gestion/renommes.mjs).
    envois: envois.map((e) => ({ id: e.id, reference: e.reference, slug: slugActuel(e.slug), envoye: e.envoye, retour: e.retour })),
    notes: l.notes,
  };
}

// Les tables sont faites, dans cet isolat (un isolat ne sert qu'une base) : sans dépendre de l'objet de liaison, que
// Pages peut refaire à chaque requête (relecture du 22.11.2026). oublierBase : pour les tests.
let prete = false;
export const oublierBase = () => { prete = false; };

/**
 * La base des recherches, prête : ses tables, et les recherches de R2 reprises une fois (lireR2 les donne, ou [] ;
 * apresReprise les retire de R2).
 * 503 sans la liaison RECHERCHES.
 */
export async function base(env, lireR2, apresReprise = async () => {}) {
  const db = env.RECHERCHES;
  if (!db) throw Object.assign(new Error("La base des recherches n'est pas branchée."), { statut: 503 });
  if (prete) return db;
  await db.batch(TABLES.map((t) => db.prepare(t)));
  const { results: cols } = await db.prepare("PRAGMA table_info(recherches)").all();
  const manquent = AJOUTS.filter(([c]) => !cols.some((x) => x.name === c));
  // Une par une : deux requêtes en même temps peuvent l'ajouter, la seconde trouve la colonne déjà là.
  for (const [c, t] of manquent) {
    try { await db.prepare(`ALTER TABLE recherches ADD COLUMN ${c} ${t}`).run(); }
    catch (e) { if (!/duplicate column/i.test(String(e?.message || e))) throw e; }
  }
  const fait = await db.prepare("SELECT valeur FROM reglages WHERE cle = 'reprise_r2'").first();
  if (!fait) {
    const anciennes = await lireR2();
    const ordres = anciennes.map((r) => inserer(db, r));
    ordres.push(db.prepare("INSERT OR REPLACE INTO reglages (cle, valeur) VALUES ('reprise_r2', ?)").bind(`${new Date().toISOString()} ${anciennes.length}`));
    await db.batch(ordres);
    await apresReprise();
  }
  prete = true;
  return db;
}

function inserer(db, r) {
  const cols = ["id", "courtier", "cree", "modifie", ...COLONNES.map(([c]) => c)];
  const vals = [r.id, r.courtier, r.cree, r.modifie, ...COLONNES.map(([, f]) => f(r) ?? null)];
  return db.prepare(`INSERT OR IGNORE INTO recherches (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).bind(...vals);
}

// Les envois d'une recherche, d'un courtier ou de tous, par recherche (D1 borne une requête à 100 paramètres : pas de IN).
async function envoisDe(db, { id = null, courtier = null } = {}) {
  const ordre = " ORDER BY e.envoye DESC, e.id DESC";
  const q = id ? db.prepare("SELECT e.* FROM envois e WHERE e.recherche = ?" + ordre).bind(id)
    : courtier ? db.prepare("SELECT e.* FROM envois e JOIN recherches r ON r.id = e.recherche WHERE r.courtier = ?" + ordre).bind(courtier)
      : db.prepare("SELECT e.* FROM envois e" + ordre);
  const { results } = await q.all();
  const parRecherche = new Map();
  for (const e of results) parRecherche.set(e.recherche, [...(parRecherche.get(e.recherche) || []), e]);
  return parRecherche;
}

/** Toutes les recherches (d'un courtier, ou toutes), la plus récente d'abord. */
export async function lister(db, courtier = null) {
  const q = courtier
    ? db.prepare("SELECT * FROM recherches WHERE courtier = ? ORDER BY cree DESC").bind(courtier)
    : db.prepare("SELECT * FROM recherches ORDER BY cree DESC");
  const { results } = await q.all();
  const envois = await envoisDe(db, { courtier });
  return results.map((l) => depuisLigne(l, envois.get(l.id)));
}

export async function lireUne(db, id) {
  const l = await db.prepare("SELECT * FROM recherches WHERE id = ?").bind(id).first();
  return l ? depuisLigne(l, (await envoisDe(db, { id })).get(id)) : null;
}

export async function compter(db, courtier) {
  return (await db.prepare("SELECT COUNT(*) AS n FROM recherches WHERE courtier = ?").bind(courtier).first()).n;
}

/** Une recherche neuve, les notes vides : la note de la fiche les y recopie (gestion/notes-d1.mjs, ecrireFiche). */
export async function creer(db, r) {
  await inserer(db, { ...r, notes: "" }).run();
}

// Toutes les colonnes de Greg, sauf les notes.
const SANS_NOTES = COLONNES.filter(([c]) => c !== "notes");

/** Une recherche réécrite, sans toucher à ses notes. */
export async function remplacer(db, r) {
  const sets = ["modifie = ?", ...SANS_NOTES.map(([c]) => `${c} = ?`)];
  await db.prepare(`UPDATE recherches SET ${sets.join(", ")} WHERE id = ?`).bind(r.modifie, ...SANS_NOTES.map(([, f]) => f(r) ?? null), r.id).run();
}

export async function supprimer(db, id) {
  await db.batch([db.prepare("DELETE FROM envois WHERE recherche = ?").bind(id), db.prepare("DELETE FROM recherches WHERE id = ?").bind(id)]);
}

/** Un bien envoyé au client (sa référence ou son slug), à une date, avec le retour du client s'il est déjà connu. */
export async function noterEnvoi(db, id, { reference, slug, envoye, retour }) {
  const maintenant = new Date().toISOString();
  await db.batch([
    db.prepare("INSERT INTO envois (recherche, reference, slug, envoye, retour) VALUES (?, ?, ?, ?, ?)").bind(id, reference, slug, envoye, retour),
    // Un envoi est un échange : le dernier contact suit, s'il est plus ancien.
    db.prepare("UPDATE recherches SET modifie = ?, dernier_contact = CASE WHEN dernier_contact IS NULL OR dernier_contact < ? THEN ? ELSE dernier_contact END WHERE id = ?")
      .bind(maintenant, envoye, envoye, id),
  ]);
}

/** Le retour du client sur un bien envoyé. Faux si l'envoi n'est pas de cette recherche. */
export async function noterRetour(db, id, envoi, retour) {
  const r = await db.prepare("UPDATE envois SET retour = ? WHERE id = ? AND recherche = ?").bind(retour, envoi, id).run();
  if (!r.meta?.changes) return false;
  await db.prepare("UPDATE recherches SET modifie = ? WHERE id = ?").bind(new Date().toISOString(), id).run();
  return true;
}
