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
  // Match (Greg, vocal du 13.12.2026) : chaque paire recherche et bien qui se correspondent, depuis quand Greg la voit
  // (apparue), s'il l'a regardée (vue) ou écartée (ecartee). Validée : un envoi du bien à la recherche, dans « envois ».
  `CREATE TABLE IF NOT EXISTS correspondances (
    recherche TEXT NOT NULL REFERENCES recherches(id) ON DELETE CASCADE, slug TEXT NOT NULL,
    apparue TEXT NOT NULL, vue TEXT, ecartee TEXT, PRIMARY KEY (recherche, slug))`,
  "CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)",
  // Un bien envoyé par WhatsApp depuis Match (gestion/envoi-match.mjs, 24.12.2026), une ligne par clé :
  //   courtier  le compte qui envoie (celui au nom duquel Alix pousse les états), pas toujours celui de la recherche
  //   quand     l'instant de l'envoi ; maj : celui de l'état
  //   envoi     son numéro dans « envois », une fois remis
  //   numero    en chiffres internationaux ; accord : le jour de l'accord donné à cet envoi, en attendant d'entrer dans la
  //             fiche (garde : 1 quand le numéro et l'accord y sont)
  `CREATE TABLE IF NOT EXISTS envois_whatsapp (
    cle TEXT PRIMARY KEY, recherche TEXT NOT NULL REFERENCES recherches(id) ON DELETE CASCADE, slug TEXT NOT NULL,
    courtier TEXT NOT NULL, etat TEXT NOT NULL, motif TEXT, reponse TEXT, quand TEXT NOT NULL, maj TEXT NOT NULL, envoi INTEGER,
    numero TEXT NOT NULL, accord TEXT, garde INTEGER NOT NULL DEFAULT 0)`,
  "CREATE INDEX IF NOT EXISTS envois_whatsapp_paire ON envois_whatsapp (recherche, slug)",
];

// Les colonnes ajoutées après la création de la table (09.12.2026) : ajoutées une fois à une base qui ne les a pas.
// recherches.origine (lot 5, les envois) : « envois » pour un client entré à la main dans les Envois sans recherche ;
// NULL pour toutes les autres. Sans critère, une telle recherche ne répond à aucun bien (gestion/clients.mjs).
// recherches.civilite (lot 6 du panneau d'Alix) : « madame », « monsieur », ou NULL.
// recherches.accord_whatsapp (envoi depuis Match) : le jour où le client a accepté les messages WhatsApp, ou NULL.
const AJOUTS = [["delai_avant", "TEXT"], ["piscine", "TEXT"], ["chambres_max", "INTEGER"], ["origine", "TEXT"], ["civilite", "TEXT"], ["accord_whatsapp", "TEXT"]];
// Les colonnes des envois ajoutées au lot 5 (Greg, 21.12.2026 : le suivi des biens envoyés), NULL pour un envoi d'avant :
//   origine  qui l'a noté : « match » (Valider), « alix » (envoyé par Alix sur WhatsApp), « gestion » (saisi à la main)
//   rappel   le jour de la relance (AAAA-MM-JJ, à 9 h à Genève) : choisi à la main, sinon quatre jours après l'envoi
//   note     la note qui porte ce rappel jusqu'à WhatsApp (gestion/envois.mjs), une seule par envoi
//   repondu  le jour où Greg a noté que le client a répondu, même sans rien écrire (le retour reste le texte seul)
const AJOUTS_ENVOIS = [["origine", "TEXT"], ["rappel", "TEXT"], ["note", "TEXT"], ["repondu", "TEXT"]];

// Les colonnes, et d'où chacune se lit dans une recherche ({client, criteres, suivi, notes}).
const COLONNES = [
  ["nom", (r) => r.client.nom], ["prenom", (r) => r.client.prenom], ["civilite", (r) => r.client.civilite ?? null], ["telephone", (r) => r.client.telephone], ["email", (r) => r.client.email],
  ["accord_whatsapp", (r) => r.client.accordWhatsapp ?? null], ["contact_direct", (r) => bool(r.client.direct)], ["apporteur", (r) => r.client.apporteur],
  ["vente_location", (r) => r.criteres.transaction], ["types", (r) => JSON.stringify(r.criteres.types)],
  ["communes", (r) => JSON.stringify(r.criteres.communes)], ["quartiers", (r) => JSON.stringify(r.criteres.quartiers)],
  ["surface_min", (r) => r.criteres.surface], ["terrain_min", (r) => r.criteres.terrain], ["chambres", (r) => r.criteres.chambres], ["chambres_max", (r) => r.criteres.chambresMax], ["sdb", (r) => r.criteres.sdb],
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
    id: l.id, courtier: l.courtier, cree: l.cree, modifie: l.modifie, origine: l.origine ?? null,
    client: { nom: l.nom, prenom: l.prenom, telephone: l.telephone, email: l.email, direct: lireBool(l.contact_direct), apporteur: l.apporteur,
      // Absente si elle n'est pas posée : une fiche sans civilité se rend comme avant.
      ...(l.civilite ? { civilite: l.civilite } : {}),
      ...(l.accord_whatsapp ? { accordWhatsapp: l.accord_whatsapp } : {}) },
    criteres: {
      transaction: l.vente_location, types: liste(l.types), communes: liste(l.communes), quartiers: liste(l.quartiers),
      surface: l.surface_min, terrain: l.terrain_min, chambres: l.chambres, chambresMax: l.chambres_max ?? null, sdb: l.sdb,
      budgetMin: l.budget_min, budgetIdeal: l.budget_ideal, budgetMax: l.budget_max, devise: l.devise, periode: l.periode,
      renovation: lireBool(l.renovation), budgetHorsRenovation: l.budget_hors_renovation, budgetRenovation: l.budget_renovation,
      indispensables: liste(l.indispensables), redhibitoires: liste(l.redhibitoires),
      parking: l.places_parking, garage: l.places_garage, delai: l.delai, delaiAvant: l.delai_avant ?? null,
      piscineVoulue: l.piscine ?? null, financement: l.financement, offMarket: lireBool(l.off_market),
    },
    suivi: { statut: l.statut, dernierContact: l.dernier_contact, relance: l.relance },
    // Un envoi noté avant le renommage d'un bien suit le bien (gestion/renommes.mjs).
    envois: envois.map((e) => ({ id: e.id, reference: e.reference, slug: slugActuel(e.slug), envoye: e.envoye, retour: e.retour,
      origine: e.origine ?? null, rappel: e.rappel ?? null, note: e.note ?? null, repondu: e.repondu ?? null })),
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
  const { results: colsEnvois } = await db.prepare("PRAGMA table_info(envois)").all();
  const ajouts = [...manquent.map(([c, t]) => ["recherches", c, t]),
    ...AJOUTS_ENVOIS.filter(([c]) => !colsEnvois.some((x) => x.name === c)).map(([c, t]) => ["envois", c, t])];
  // Une par une : deux requêtes en même temps peuvent l'ajouter, la seconde trouve la colonne déjà là.
  for (const [table, c, t] of ajouts) {
    try { await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${c} ${t}`).run(); }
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
  const cols = ["id", "courtier", "cree", "modifie", "origine", ...COLONNES.map(([c]) => c)];
  const vals = [r.id, r.courtier, r.cree, r.modifie, r.origine ?? null, ...COLONNES.map(([, f]) => f(r) ?? null)];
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
  await db.batch([db.prepare("DELETE FROM envois WHERE recherche = ?").bind(id), db.prepare("DELETE FROM correspondances WHERE recherche = ?").bind(id),
    db.prepare("DELETE FROM envois_whatsapp WHERE recherche = ?").bind(id),
    db.prepare("DELETE FROM recherches WHERE id = ?").bind(id)]);
}

/** Un bien envoyé au client (sa référence ou son slug), à une date, avec le retour du client s'il est déjà connu, qui
 *  l'a noté (origine) et le jour de relance choisi (rappel, ou null). Rend le numéro de l'envoi. */
export async function noterEnvoi(db, id, { reference, slug, envoye, retour, origine = null, rappel = null, repondu = null }) {
  const maintenant = new Date().toISOString();
  const r = await db.batch([
    db.prepare("INSERT INTO envois (recherche, reference, slug, envoye, retour, origine, rappel, repondu) VALUES (?, ?, ?, ?, ?, ?, ?, ?) RETURNING id")
      .bind(id, reference, slug, envoye, retour, origine, rappel, repondu),
    // Un envoi est un échange : le dernier contact suit, s'il est plus ancien.
    db.prepare("UPDATE recherches SET modifie = ?, dernier_contact = CASE WHEN dernier_contact IS NULL OR dernier_contact < ? THEN ? ELSE dernier_contact END WHERE id = ?")
      .bind(maintenant, envoye, envoye, id),
  ]);
  return r[0].results[0].id;
}

/** Un envoi de cette recherche, tel que rangé, ou null. */
export async function lireEnvoi(db, id, envoi) {
  return db.prepare("SELECT * FROM envois WHERE id = ? AND recherche = ?").bind(envoi, id).first();
}

/** Les envois d'une recherche, tels que rangés (pour retirer leurs relances avant de la supprimer). */
export async function envoisDeLaRecherche(db, id) {
  return (await db.prepare("SELECT * FROM envois WHERE recherche = ? ORDER BY id").bind(id).all()).results;
}

/** Ce que la relance lit d'une recherche : son compte, son statut, ses envois ; null si elle n'est plus là. */
export async function rechercheDesRelances(db, id) {
  const r = await db.prepare("SELECT id, courtier, statut FROM recherches WHERE id = ?").bind(id).first();
  return r ? { ...r, envois: await envoisDeLaRecherche(db, id) } : null;
}

/** Le nombre d'envois d'une recherche (plafond, gestion/clients.mjs). */
export async function compterEnvois(db, id) {
  return (await db.prepare("SELECT COUNT(*) AS n FROM envois WHERE recherche = ?").bind(id).first()).n;
}

/** Les recherches qui ont un envoi sans réponse ni note, dont la relance peut encore tomber (depuis : quatre jours
 *  avant aujourd'hui) : le rattrapage d'une relance perdue (gestion/envois.mjs). Au plus `max`. */
export async function recherchesARattraper(db, courtier, depuis, aujourdhui, max) {
  return (await db.prepare(`SELECT DISTINCT e.recherche AS id FROM envois e JOIN recherches r ON r.id = e.recherche
    WHERE (?1 IS NULL OR r.courtier = ?1) AND e.note IS NULL AND e.retour = '' AND e.repondu IS NULL
      AND r.statut NOT IN ('conclue', 'suspendue') AND (e.envoye >= ?2 OR e.rappel > ?3) ORDER BY RANDOM() LIMIT ?4`)
    .bind(courtier, depuis, aujourdhui, max).all()).results.map((x) => x.id);
}

/** Le jour de relance choisi d'un envoi (null : celui des quatre jours). Faux si l'envoi n'est pas de cette recherche. */
export async function reglerRappelEnvoi(db, id, envoi, rappel) {
  const r = await db.prepare("UPDATE envois SET rappel = ? WHERE id = ? AND recherche = ?").bind(rappel, envoi, id).run();
  return !!r.meta?.changes;
}

/** La note qui porte la relance d'un envoi (gestion/envois.mjs). */
export async function lierNoteEnvoi(db, envoi, note) {
  await db.prepare("UPDATE envois SET note = ? WHERE id = ?").bind(note, envoi).run();
}

/** Le retour du client sur un bien envoyé : son texte, et s'il a répondu (repondu : le jour, ou null). Sans `repondu`,
 *  un texte écrit vaut réponse et un texte effacé la retire. Faux si l'envoi n'est pas de cette recherche. */
export async function noterRetour(db, id, envoi, retour, repondu) {
  const quand = repondu === undefined ? (retour ? new Date().toISOString().slice(0, 10) : null) : repondu;
  const r = await db.prepare("UPDATE envois SET retour = ?, repondu = CASE WHEN ? IS NULL THEN NULL ELSE COALESCE(repondu, ?) END WHERE id = ? AND recherche = ?")
    .bind(retour, quand, quand, envoi, id).run();
  if (!r.meta?.changes) return false;
  await db.prepare("UPDATE recherches SET modifie = ? WHERE id = ?").bind(new Date().toISOString(), id).run();
  return true;
}

/** Retire un envoi (le geste « Valider » de Match, annulé). Faux si l'envoi n'est pas de cette recherche. */
export async function retirerEnvoi(db, id, envoi) {
  const r = await db.prepare("DELETE FROM envois WHERE id = ? AND recherche = ?").bind(envoi, id).run();
  return !!r.meta?.changes;
}

// ─── Match ──────────────────────────────────────────────────────

/**
 * L'état des paires [recherche, slug] données : celles qu'on n'avait pas encore se notent, apparues maintenant et
 * nouvelles, y compris au tout premier passage (Julien, 14.12.2026 : les correspondances déjà là arrivent dans Match
 * pour que Greg les traite). Rend [{recherche, slug, apparue, vue, ecartee}].
 */
// Les lignes notées des recherches données. D1 borne une requête à 100 paramètres : les recherches par paquets.
async function correspondancesDe(db, ids) {
  const connues = [];
  for (let i = 0; i < ids.length; i += 90) {
    const lot = ids.slice(i, i + 90);
    const { results } = await db.prepare(`SELECT * FROM correspondances WHERE recherche IN (${lot.map(() => "?").join(", ")})`).bind(...lot).all();
    connues.push(...results);
  }
  return connues;
}

/** Les paires écartées dans Match des recherches données, « recherche slug » (le slug d'un bien renommé suivi), sans
 *  rien écrire : un bien écarté pour une recherche n'en est plus un bien, nulle part (Greg, 21.12.2026). */
export async function ecartees(db, ids) {
  const uniques = [...new Set(ids)];
  if (!uniques.length) return new Set();
  // Seulement les lignes écartées, les paquets en même temps : GET /clients le lit à chaque ouverture de la gestion.
  const lots = [];
  for (let i = 0; i < uniques.length; i += 90) lots.push(uniques.slice(i, i + 90));
  const lus = await Promise.all(lots.map((lot) => db.prepare(`SELECT recherche, slug FROM correspondances WHERE ecartee IS NOT NULL AND recherche IN (${lot.map(() => "?").join(", ")})`).bind(...lot).all()));
  return new Set(lus.flatMap(({ results }) => results).map((c) => c.recherche + " " + slugActuel(c.slug)));
}

export async function etatCorrespondances(db, paires) {
  const ids = [...new Set(paires.map(([r]) => r))];
  if (!ids.length) return [];
  const connues = await correspondancesDe(db, ids);
  const ordres = [], maintenant = new Date().toISOString();
  // Un bien renommé (renommes.mjs) garde son état : sa ligne prend le nouveau slug.
  for (const c of connues) {
    const actuel = slugActuel(c.slug);
    if (actuel !== c.slug) {
      ordres.push(db.prepare("UPDATE OR IGNORE correspondances SET slug = ? WHERE recherche = ? AND slug = ?").bind(actuel, c.recherche, c.slug));
      c.slug = actuel;
    }
  }
  const deja = new Set(connues.map((c) => c.recherche + " " + c.slug));
  const neuves = paires.filter(([r, s]) => !deja.has(r + " " + s)).map(([recherche, slug]) => ({ recherche, slug, apparue: maintenant, vue: null, ecartee: null }));
  // Une instruction par paquet de 500 paires (D1 compte chaque instruction d'un lot) ; une recherche supprimée entre-temps
  // est sautée plutôt que de faire échouer le lot sur sa clé étrangère.
  for (let i = 0; i < neuves.length; i += 500) {
    ordres.push(db.prepare(`INSERT OR IGNORE INTO correspondances (recherche, slug, apparue)
      SELECT json_extract(j.value, '$[0]'), json_extract(j.value, '$[1]'), ? FROM json_each(?) j
      WHERE EXISTS (SELECT 1 FROM recherches WHERE id = json_extract(j.value, '$[0]'))`)
      .bind(maintenant, JSON.stringify(neuves.slice(i, i + 500).map((c) => [c.recherche, c.slug]))));
  }
  if (ordres.length) await db.batch(ordres);
  const voulues = new Set(paires.map(([r, s]) => r + " " + s));
  return [...connues.filter((c) => voulues.has(c.recherche + " " + c.slug)), ...neuves]
    .map(({ recherche, slug, apparue, vue, ecartee }) => ({ recherche, slug, apparue, vue, ecartee }));
}

/** Vue ou écartée (ou plus écartée : ecartee false) : les paires données, déjà notées, en une instruction. Rend le nombre changé. */
export async function marquerCorrespondances(db, paires, { vue = false, ecartee } = {}) {
  const maintenant = new Date().toISOString(), champs = [], valeurs = [];
  if (ecartee === true) { champs.push("ecartee = ?"); valeurs.push(maintenant); }
  if (ecartee === false) champs.push("ecartee = NULL");
  if (vue || ecartee === true) { champs.push("vue = COALESCE(vue, ?)"); valeurs.push(maintenant); }
  if (!champs.length || !paires.length) return 0;
  const r = await db.prepare(`UPDATE correspondances SET ${champs.join(", ")}
    WHERE recherche || ' ' || slug IN (SELECT json_extract(value, '$[0]') || ' ' || json_extract(value, '$[1]') FROM json_each(?))`)
    .bind(...valeurs, JSON.stringify(paires)).run();
  return r.meta?.changes || 0;
}
