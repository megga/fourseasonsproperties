// Les notes de Greg dans la base des recherches, Cloudflare D1 « fsp-recherches » (liaison RECHERCHES), à côté des
// recherches et des partenaires : ni dans le dépôt, ni dans R2. Plan de l'espace Notes, section 3 ; schéma essayé sur
// un vrai D1 le 14.12.2026 (étape 0), accepté par Julien le même jour.
//
// Six tables STRICT, créées au premier appel : « notes », « notes_liens » (vers un bien, un client, un partenaire),
// « notes_ajouts » (ce qu'Alix ajoute à une note), « notes_groupes » (les groupes de notes, contrat de l'étape des
// groupes), « notes_sequence » (le compteur de rev) et « notes_garde » (vide hors d'un batch : la garde des écritures).
// La colonne notes.groupe s'ajoute au premier appel si elle manque (une base d'avant les groupes), comme
// notes.hors_notes_le (une base d'avant « Retirer de Notes »). Une base d'avant les 100 000 caractères (10 000 dans les
// CHECK) migre au premier appel aussi (migrerTexte).
//
// Effacer une note (décision de Julien du 14.12.2026) : depuis la fiche d'un client, la note part à la corbeille, sauf
// si elle est liée à un autre client aussi : elle quitte alors cette fiche seule (son lien vers ce client se détache,
// avec son nom). Depuis l'espace Notes, une note liée à un client n'en sort que de l'espace : hors_notes_le posé, elle
// reste dans la fiche, avec son rappel. Sans lien actif vers un client, hors_notes_le ne cache plus rien.
// Les places de la toile (docs/myproperties/notes-toile-libre.md, « Contrat entre la base et la toile ») :
// notes.x, y, w, h et notes_groupes.px, py, INTEGER, NULL tant que rien n'est placé, ajoutées au premier appel de la
// même façon (ajouterColonnes).
//
// Les règles d'écriture vérifiées sur D1 :
// - chaque écriture est un seul db.batch() : la séquence avance, la note prend rev = séquence ;
// - une modification du contenu est gardée par sa version : la garde insère count(*) dans notes_garde, dont la
//   contrainte « ok = 1 » fait échouer tout le batch, séquence comprise, quand la note n'a pas été écrite ;
// - on compte par RETURNING, jamais par meta.changes, que D1 gonfle des lignes supprimées en cascade ;
// - pas plus de 100 valeurs liées par instruction : une longue liste se découpe dans le même batch.
//
// La note de la fiche (contrat de l'étape 2) : l'ancien champ Notes d'une recherche (recherches.notes) devient une note
// épinglée, id « f » + id de la recherche, fiche_de = la recherche, liée au client par la fiche. Une reprise unique la
// crée au premier appel ; tant que dure la double écriture, chaque écriture qui change son texte ou son état recopie,
// dans le même batch, ce que la fiche montrerait dans recherches.notes : son texte hors de la corbeille, '' sinon.
// Aucune autre note n'écrit dans recherches (la table peut manquer). ecartsFiche() rend les recherches en écart.
//
// Importé par gestion/notes.mjs, qui garde les routes et les droits ; detacher() par gestion/clients.mjs et
// gestion/actions.mjs, quand une recherche ou un bien est supprimé.

import { slugActuel } from "./renommes.mjs";

export const MAX_TEXTE = 100000;
export const ORIGINES = ["gestion", "whatsapp_texte", "whatsapp_vocal", "reprise"];
export const GENRES = ["bien", "client", "partenaire"];
export const CORBEILLE_JOURS = 30;

// Les trois tables qui portent un texte ou un lien vers une note, par leur nom : la base neuve les crée sous leur nom,
// la migration à 100 000 caractères (migrerTexte, plus bas) les recrée à côté avant de les renommer.
const tableNotes = (nom, plus = "") => `CREATE TABLE ${nom} (
    id TEXT PRIMARY KEY,
    courtier TEXT NOT NULL,
    texte TEXT NOT NULL CHECK (length(texte) <= 100000),
    fiche_de TEXT UNIQUE,
    epinglee_le TEXT,
    origine TEXT NOT NULL CHECK (origine IN ('gestion','whatsapp_texte','whatsapp_vocal','reprise')),
    auteur TEXT NOT NULL,
    modifie_par TEXT NOT NULL,
    cree_le TEXT NOT NULL,
    modifie_le TEXT NOT NULL,
    rappel_le TEXT,
    rappel_fait_le TEXT,
    rappel_etat TEXT CHECK (rappel_etat IN ('programme','envoye','en_attente','en_echec')),
    supprimee_le TEXT,
    actions TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(actions)),
    cle TEXT UNIQUE,
    version INTEGER NOT NULL DEFAULT 1,
    rev INTEGER NOT NULL UNIQUE${plus}
  ) STRICT`;
const tableLiens = (nom, parent) => `CREATE TABLE ${nom} (
    note TEXT NOT NULL REFERENCES ${parent}(id) ON DELETE CASCADE,
    genre TEXT NOT NULL CHECK (genre IN ('bien','client','partenaire')),
    cible TEXT NOT NULL,
    par TEXT NOT NULL CHECK (par IN ('mention','fiche')),
    libelle TEXT NOT NULL DEFAULT '',
    detache_le TEXT,
    PRIMARY KEY (note, genre, cible)
  ) STRICT, WITHOUT ROWID`;
const tableAjouts = (nom, parent) => `CREATE TABLE ${nom} (
    id INTEGER PRIMARY KEY,
    note TEXT NOT NULL REFERENCES ${parent}(id) ON DELETE CASCADE,
    texte TEXT NOT NULL CHECK (length(texte) <= 100000),
    cle TEXT NOT NULL UNIQUE,
    cree_le TEXT NOT NULL,
    rev INTEGER NOT NULL
  ) STRICT`;

// Les index des trois tables, par leur nom : refaits par la migration, qui les perd avec les anciennes tables.
const INDEX_NOTES = [
  "CREATE INDEX IF NOT EXISTS notes_ajouts_note ON notes_ajouts (note)",
  "CREATE INDEX IF NOT EXISTS notes_liens_cible ON notes_liens (genre, cible)",
  "CREATE INDEX IF NOT EXISTS notes_courtier ON notes (courtier, modifie_le) WHERE supprimee_le IS NULL",
  "CREATE INDEX IF NOT EXISTS notes_rappels_dus ON notes (rappel_le) WHERE rappel_fait_le IS NULL AND supprimee_le IS NULL AND rappel_le IS NOT NULL",
  "CREATE INDEX IF NOT EXISTS notes_corbeille ON notes (supprimee_le) WHERE supprimee_le IS NOT NULL",
];

const TABLES = [
  tableNotes("IF NOT EXISTS notes"),
  tableLiens("IF NOT EXISTS notes_liens", "notes"),
  tableAjouts("IF NOT EXISTS notes_ajouts", "notes"),
  ...INDEX_NOTES.slice(0, 2),
  "CREATE TABLE IF NOT EXISTS notes_sequence (id INTEGER PRIMARY KEY CHECK (id = 1), n INTEGER NOT NULL) STRICT",
  "INSERT OR IGNORE INTO notes_sequence VALUES (1, 0)",
  "CREATE TABLE IF NOT EXISTS notes_garde (ok INTEGER NOT NULL CHECK (ok = 1)) STRICT",
  ...INDEX_NOTES.slice(2),
  // La même que dans gestion/recherches-d1.mjs : la reprise des notes de la fiche s'y marque.
  "CREATE TABLE IF NOT EXISTS reglages (cle TEXT PRIMARY KEY, valeur TEXT NOT NULL)",
  // Les groupes de notes (contrat de l'étape des groupes) : un compte chacun ; defait_le posé par « Dégrouper » ou
  // quand le groupe n'a plus aucune note, corbeille comprise. La ligne reste, pour que ?depuis le dise.
  `CREATE TABLE IF NOT EXISTS notes_groupes (
    id TEXT PRIMARY KEY,
    courtier TEXT NOT NULL,
    nom TEXT NOT NULL DEFAULT '' CHECK (length(nom) <= 80),
    teinte INTEGER NOT NULL DEFAULT 0 CHECK (teinte BETWEEN 0 AND 5),
    plie INTEGER NOT NULL DEFAULT 0 CHECK (plie IN (0, 1)),
    cree_le TEXT NOT NULL,
    modifie_le TEXT NOT NULL,
    defait_le TEXT,
    rev INTEGER NOT NULL
  ) STRICT`,
  "CREATE INDEX IF NOT EXISTS notes_groupes_courtier ON notes_groupes (courtier, rev)",
];

// La colonne notes.groupe (NULL : note libre) arrive sur une base qui a déjà ses notes : D1 n'a pas
// « ADD COLUMN IF NOT EXISTS ». baseNotes() lit les colonnes, ajoute celle-ci si elle manque, et prend pour faite
// une colonne ajoutée entre-temps par un autre isolat (« duplicate column »). L'index ne peut venir qu'après elle.
const COLONNE_GROUPE = "ALTER TABLE notes ADD COLUMN groupe TEXT";
const INDEX_GROUPE = "CREATE INDEX IF NOT EXISTS notes_groupe ON notes (groupe) WHERE groupe IS NOT NULL";
// La colonne notes.hors_notes_le (NULL : la note se montre dans l'espace Notes), de la même façon, sans index.
const COLONNE_HORS_NOTES = "ALTER TABLE notes ADD COLUMN hors_notes_le TEXT";
async function ajouterColonne(db, colonne, index = null) {
  try {
    await db.batch([db.prepare(colonne), ...(index ? [db.prepare(index)] : [])]);
  } catch (e) {
    if (!/duplicate column/i.test(String(e?.message || e))) throw e;
    if (index) await db.prepare(index).run();
  }
}

// Les places de la toile : sur notes (x, y, w, h) et sur notes_groupes (px, py), INTEGER, NULL par défaut. Une à une,
// parce qu'un ALTER refusé (« duplicate column », un autre isolat est passé) ferait échouer tout un batch.
export const PLACES = { notes: ["x", "y", "w", "h"], notes_groupes: ["px", "py"] };
async function ajouterColonnes(db, table, vues) {
  for (const c of PLACES[table].filter((c) => !vues.includes(c))) {
    try {
      await db.prepare(`ALTER TABLE ${table} ADD COLUMN ${c} INTEGER`).run();
    } catch (e) {
      if (!/duplicate column/i.test(String(e?.message || e))) throw e;
    }
  }
}

// ─── La migration à 100 000 caractères ──────────────────────────
//
// Décision de Julien du 14.12.2026 : une note passe de 10 000 à 100 000 caractères (la dictée n'a plus de limite de
// durée). SQLite ne change pas un CHECK : notes et notes_ajouts se recréent, et notes_liens avec elles, parce qu'elle
// pointe vers notes. D1 garde les clés étrangères allumées, et « PRAGMA defer_foreign_keys » ne fait que reporter les
// contrôles : il n'arrête pas les ON DELETE CASCADE (doc D1, SQL statements). Or DROP TABLE vide la table avant de
// la retirer, cascades comprises : supprimer l'ancienne notes effacerait les liens et les ajouts. La migration ne
// supprime donc jamais une table encore visée par une clé étrangère :
//  1. trois tables neuves, notes_m, notes_liens_m et notes_ajouts_m, ces deux-là pointant vers notes_m ;
//  2. la copie, colonne par colonne (id, rev, version, groupe, places, ids des ajouts compris), puis le contrôle des
//     comptes ;
//  3. les anciennes notes_liens et notes_ajouts supprimées, puis l'ancienne notes, que plus rien ne vise ;
//  4. notes_m renommée notes : SQLite récrit les REFERENCES des deux autres, puis elles prennent leur nom ;
//  5. les index refaits (les partiels et notes_courtier compris ; les UNIQUE sont dans les tables), la marque posée.
// Tout tient en un batch, donc une transaction : une erreur, et rien n'a bougé. La séquence ne change pas.
// Deux isolats en même temps : D1 passe les batchs l'un après l'autre ; le second trouve le nouveau schéma, sa
// première garde échoue (« ok = 1 ») et il la prend pour faite.
const ANCIEN_CHECK = "%length(texte) <= 10000)%";
const COLONNES = {
  notes: ["id", "courtier", "texte", "fiche_de", "epinglee_le", "origine", "auteur", "modifie_par", "cree_le", "modifie_le", "rappel_le",
    "rappel_fait_le", "rappel_etat", "supprimee_le", "actions", "cle", "version", "rev", "groupe", "hors_notes_le", ...PLACES.notes],
  notes_liens: ["note", "genre", "cible", "par", "libelle", "detache_le"],
  notes_ajouts: ["id", "note", "texte", "cle", "cree_le", "rev"],
};
const ANCIENNES = "SELECT count(*) AS n FROM sqlite_master WHERE type = 'table' AND name IN ('notes', 'notes_ajouts') AND sql LIKE ?1";

/** Les notes passées à 100 000 caractères sur une base qui a encore l'ancien CHECK. Rend vrai si ce batch l'a faite. */
export async function migrerTexte(db, quand = new Date().toISOString()) {
  // Une colonne que la migration ne connaît pas se perdrait à la copie : rien ne se fait.
  const infos = await db.batch(Object.keys(COLONNES).map((t) => db.prepare(`PRAGMA table_info(${t})`)));
  Object.entries(COLONNES).forEach(([t, attendues], i) => {
    const vues = infos[i].results.map((c) => c.name);
    if (vues.length !== attendues.length || !attendues.every((c) => vues.includes(c))) {
      throw new Error(`Migration des notes arrêtée : ${t} a les colonnes ${vues.join(", ")}.`);
    }
  });
  const copier = (t) => `INSERT INTO ${t}_m (${COLONNES[t].join(", ")}) SELECT ${COLONNES[t].join(", ")} FROM ${t}`;
  const memeCompte = Object.keys(COLONNES).map((t) => `(SELECT count(*) FROM ${t}_m) = (SELECT count(*) FROM ${t})`).join(" AND ");
  try {
    await db.batch([
      db.prepare(`INSERT INTO notes_garde (ok) SELECT n > 0 FROM (${ANCIENNES})`).bind(ANCIEN_CHECK),
      db.prepare(tableNotes("notes_m", `,\n    groupe TEXT,\n    hors_notes_le TEXT${PLACES.notes.map((c) => `,\n    ${c} INTEGER`).join("")}`)),
      db.prepare(tableLiens("notes_liens_m", "notes_m")),
      db.prepare(tableAjouts("notes_ajouts_m", "notes_m")),
      ...Object.keys(COLONNES).map((t) => db.prepare(copier(t))),
      // Une ligne manque à la copie : NULL dans notes_garde (« NOT NULL »), et tout le batch échoue.
      db.prepare(`INSERT INTO notes_garde (ok) SELECT CASE WHEN ${memeCompte} THEN 1 END`),
      db.prepare("DROP TABLE notes_liens"),
      db.prepare("DROP TABLE notes_ajouts"),
      db.prepare("DROP TABLE notes"),
      db.prepare("ALTER TABLE notes_m RENAME TO notes"),
      db.prepare("ALTER TABLE notes_liens_m RENAME TO notes_liens"),
      db.prepare("ALTER TABLE notes_ajouts_m RENAME TO notes_ajouts"),
      ...INDEX_NOTES.map((i) => db.prepare(i)),
      db.prepare(INDEX_GROUPE),
      db.prepare("INSERT OR IGNORE INTO reglages (cle, valeur) VALUES ('notes_texte_100000', ?1 || ' ' || (SELECT count(*) FROM notes) || ' ' || (SELECT count(*) FROM notes_liens) || ' ' || (SELECT count(*) FROM notes_ajouts))").bind(quand),
      db.prepare("DELETE FROM notes_garde"),
    ]);
    return true;
  } catch (e) {
    const message = String(e?.message || e);
    if (/ok = 1/.test(message)) return false;
    if (/NOT NULL constraint failed: notes_garde\.ok/.test(message)) throw new Error("Migration des notes arrêtée : la copie n'a pas toutes les lignes.");
    throw e;
  }
}

// La valeur de la séquence, dans une instruction du batch.
const SEQ = "(SELECT n FROM notes_sequence WHERE id = 1)";
const AVANCER = "UPDATE notes_sequence SET n = n + 1 WHERE id = 1";

// La reprise des notes de la fiche (étape 0, essai sur D1 : constante REPRISE), en un batch : une note épinglée par
// recherche dont les notes ne sont pas vides, avec des rev qui suivent la séquence, la séquence rattrapée, les liens de
// la fiche, puis la reprise marquée. Rejouée, elle ne change rien.
const REPRISE = (db, quand) => [
  db.prepare(`INSERT OR IGNORE INTO notes (id, courtier, texte, fiche_de, epinglee_le, origine, auteur, modifie_par, cree_le, modifie_le, version, rev)
    SELECT 'f' || r.id, r.courtier, r.notes, r.id, r.modifie, 'reprise', r.courtier, r.courtier, r.modifie, r.modifie, 1,
           ${SEQ} + row_number() OVER (ORDER BY r.id)
    FROM recherches r WHERE r.notes <> '' AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.fiche_de = r.id)`),
  // Jamais en arrière : une suppression pour de bon a pu avancer la séquence au-delà de la plus grande rev.
  db.prepare("UPDATE notes_sequence SET n = max(n, (SELECT COALESCE(MAX(rev), 0) FROM notes)) WHERE id = 1"),
  db.prepare("INSERT OR IGNORE INTO notes_liens (note, genre, cible, par) SELECT id, 'client', fiche_de, 'fiche' FROM notes WHERE fiche_de IS NOT NULL"),
  db.prepare("INSERT OR IGNORE INTO reglages (cle, valeur) VALUES ('reprise_notes_fiche', ?1 || ' ' || (SELECT count(*) FROM notes WHERE origine = 'reprise'))").bind(quand),
];

// Les tables sont faites, dans cet isolat (comme gestion/recherches-d1.mjs). oublierBaseNotes : pour les tests.
// avecRecherches : la table des recherches existait à l'ouverture (ou une note de la fiche s'est écrite depuis).
let prete = false;
let avecRecherches = false;
export const oublierBaseNotes = () => { prete = false; avecRecherches = false; };

/**
 * La base des notes, prête : ses tables, et les notes de la fiche reprises une fois, si la table des recherches existe
 * (sans elle : rien, rien de marqué). 503 sans la liaison RECHERCHES.
 */
export async function baseNotes(env) {
  const db = env.RECHERCHES;
  if (!db) throw Object.assign(new Error("La base des notes n'est pas branchée."), { statut: 503 });
  if (prete) return db;
  const r = await db.batch([
    ...TABLES.map((t) => db.prepare(t)),
    db.prepare("SELECT valeur FROM reglages WHERE cle = 'reprise_notes_fiche'"),
    db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'recherches'"),
    // Les recherches de R2 passent dans la base au même batch que cette marque (gestion/recherches-d1.mjs) : avant
    // elle, des notes de R2 manqueraient à la reprise.
    db.prepare("SELECT valeur FROM reglages WHERE cle = 'reprise_r2'"),
    db.prepare(ANCIENNES).bind(ANCIEN_CHECK),
    db.prepare("PRAGMA table_info(notes)"),
    db.prepare("PRAGMA table_info(notes_groupes)"),
  ]);
  const [faite, table, r2] = r.slice(-6, -3).map((x) => x.results.length > 0);
  const colonnes = r.at(-2).results.map((c) => c.name);
  if (!colonnes.includes("groupe")) await ajouterColonne(db, COLONNE_GROUPE, INDEX_GROUPE);
  if (!colonnes.includes("hors_notes_le")) await ajouterColonne(db, COLONNE_HORS_NOTES);
  await ajouterColonnes(db, "notes", colonnes);
  await ajouterColonnes(db, "notes_groupes", r.at(-1).results.map((c) => c.name));
  // Après les colonnes groupe, hors_notes_le et les places : la migration les recopie.
  if (r.at(-3).results[0].n > 0) await migrerTexte(db);
  if (table && r2 && !faite) await db.batch(REPRISE(db, new Date().toISOString()));
  avecRecherches = table;
  prete = true;
  return db;
}

export const nouvelId = () => "n" + Array.from(crypto.getRandomValues(new Uint8Array(6)), (o) => o.toString(16).padStart(2, "0")).join("");

/** Le conflit d'une écriture gardée : la note n'a pas été écrite, rien du batch n'est resté. */
export class Conflit extends Error {}
/** Le groupe visé n'est plus un groupe actif du compte : sa garde insère NULL dans notes_garde (« NOT NULL »), celle
 *  d'une note insère 0 (« ok = 1 ») ; le même aller dit lequel des deux a manqué. */
export class GroupeDisparu extends Conflit {}
const gardee = async (db, ordres) => {
  try {
    return await db.batch(ordres);
  } catch (e) {
    const message = String(e?.message || e);
    if (/NOT NULL constraint failed: notes_garde\.ok/.test(message)) throw new GroupeDisparu("Le groupe a changé entre-temps.");
    if (/ok = 1/.test(message)) throw new Conflit("La note a changé entre-temps.");
    throw e;
  }
};
const garde = (db, id) => [
  db.prepare(`INSERT INTO notes_garde (ok) SELECT count(*) FROM notes WHERE id = ?1 AND rev = ${SEQ}`).bind(id),
];
const finGarde = (db) => db.prepare("DELETE FROM notes_garde");

// ─── La copie dans la fiche ─────────────────────────────────────

// La recherche d'une note de la fiche, d'après son id (« f » + id de la recherche) ; null pour une autre note.
const ficheDe = (id) => (/^fr[0-9a-f]{10}$/.test(String(id)) ? String(id).slice(1) : null);

// Ce que la fiche montre, recopié dans recherches.notes après l'écriture de la note : son texte hors de la corbeille,
// '' sinon (effacée comprise). Rien pour une note qui n'est pas celle d'une fiche.
const copie = (db, id) => {
  const recherche = ficheDe(id);
  return recherche ? [db.prepare("UPDATE recherches SET notes = COALESCE((SELECT texte FROM notes WHERE id = ?1 AND supprimee_le IS NULL), '') WHERE id = ?2").bind(id, recherche)] : [];
};

// ─── Les mentions ───────────────────────────────────────────────

// Un marqueur dans le texte : @[bien:<slug>] ou @[client:<id r…>]. Un marqueur mal formé reste du texte.
const MARQUEUR = /@\[(bien|client):([^\]\s]{1,120})\]/g;
const CIBLES = { bien: /^[a-z0-9-]{1,120}$/, client: /^r[0-9a-f]{10}$/, partenaire: /^p[0-9a-f]{10}$/ };
export const cibleValide = (genre, cible) => GENRES.includes(genre) && CIBLES[genre].test(String(cible ?? ""));
// Un bien renommé se range sous son slug d'aujourd'hui (gestion/renommes.mjs).
export const cibleRangee = (genre, cible) => (genre === "bien" ? slugActuel(cible) : cible);
const cleLien = (l) => `${l.genre}:${l.cible}`;

/** Les cibles nommées dans un texte, sans doublon. */
export function mentions(texte) {
  const vues = new Map();
  for (const [, genre, cible] of String(texte).matchAll(MARQUEUR)) {
    if (!cibleValide(genre, cible)) continue;
    const l = { genre, cible: cibleRangee(genre, cible) };
    vues.set(cleLien(l), l);
  }
  return [...vues.values()];
}

// ─── Les écritures ──────────────────────────────────────────────

// Des liens ajoutés à une note, 49 par instruction (la note, puis deux valeurs par lien : 99 valeurs au plus).
// fin : la fin de l'instruction (la condition, puis ce qui se passe quand le lien existe déjà).
function insererLiens(db, note, liens, par, fin) {
  const ordres = [];
  for (let i = 0; i < liens.length; i += 49) {
    const lot = liens.slice(i, i + 49);
    const valeurs = lot.map((_, k) => `(?${2 + 2 * k}, ?${3 + 2 * k})`).join(", ");
    ordres.push(db.prepare(`WITH v(genre, cible) AS (VALUES ${valeurs})
      INSERT INTO notes_liens (note, genre, cible, par) SELECT ?1, genre, cible, '${par}' FROM v ${fin}`)
      .bind(note, ...lot.flatMap((l) => [l.genre, l.cible])));
  }
  return ordres;
}

/**
 * Une note neuve, avec ses liens (fiche) et ses mentions, en un batch ; place : { x, y, w, h } facultatifs (la note naît
 * à sa place sur la toile). Avec une clé déjà employée (un vocal rejoué),
 * rien n'est écrit : rend { id, neuve: false } de la note existante. La clé porte déjà le compte (gestion/notes.mjs).
 */
export async function creer(db, n) {
  const fiches = n.liens;
  const dejaFiche = new Set(fiches.map(cleLien));
  const parMention = mentions(n.texte).filter((l) => !dejaFiche.has(cleLien(l)));
  // Les liens ne s'ajoutent qu'à la note écrite par ce batch : jamais à celle d'une clé rejouée.
  const siNeuve = `WHERE EXISTS (SELECT 1 FROM notes WHERE id = ?1 AND rev = ${SEQ}) ON CONFLICT DO NOTHING`;
  const r = await db.batch([
    db.prepare(AVANCER),
    db.prepare(`INSERT INTO notes (id, courtier, texte, epinglee_le, origine, auteur, modifie_par, cree_le, modifie_le, rappel_le, rappel_etat, cle, version, rev, x, y, w, h)
      VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6, ?7, ?7, ?8, ?9, ?10, 1, ${SEQ}, ?11, ?12, ?13, ?14) ON CONFLICT(cle) DO NOTHING RETURNING id`)
      .bind(n.id, n.courtier, n.texte, n.epinglee ? n.maintenant : null, n.origine, n.auteur, n.maintenant, n.rappel, n.rappel ? "programme" : null, n.cle,
        ...PLACES.notes.map((c) => n.place?.[c] ?? null)),
    ...insererLiens(db, n.id, fiches, "fiche", siNeuve),
    ...insererLiens(db, n.id, parMention, "mention", siNeuve),
    db.prepare("SELECT id FROM notes WHERE id = ?1 OR (?2 IS NOT NULL AND cle = ?2)").bind(n.id, n.cle),
  ]);
  if (r[1].results.length) return { id: n.id, neuve: true };
  const existante = r[r.length - 1].results.find((x) => x.id !== n.id) || r[r.length - 1].results[0];
  return { id: existante.id, neuve: false };
}

/**
 * Une note modifiée à sa version : les champs donnés (texte, liens, epinglee) remplacent les anciens. avant : la note
 * telle qu'elle vient d'être lue (ligne et liens), pour refaire les mentions et retirer les liens détachés que le texte
 * ou la liste ne nomment plus. Lève Conflit si la version a changé ou si la note est à la corbeille.
 */
export async function modifier(db, avant, m) {
  const texte = m.texte ?? avant.texte;
  const ordres = [
    db.prepare(AVANCER),
    db.prepare(`UPDATE notes SET texte = ?1,
        epinglee_le = CASE WHEN ?2 IS NULL THEN epinglee_le WHEN ?2 = 1 THEN COALESCE(epinglee_le, ?3) ELSE NULL END,
        version = version + 1, rev = ${SEQ}, modifie_le = ?3, modifie_par = ?4
      WHERE id = ?5 AND courtier = ?6 AND version = ?7 AND supprimee_le IS NULL`)
      .bind(texte, m.epinglee == null ? null : m.epinglee ? 1 : 0, m.maintenant, m.par, avant.id, avant.courtier, m.version),
    ...garde(db, avant.id),
  ];
  const retirer = (l) => retirerLien(db, avant.id, l);
  if (m.liens) {
    const voulus = new Set(m.liens.map(cleLien));
    ordres.push(db.prepare("DELETE FROM notes_liens WHERE note = ?1 AND par = 'fiche' AND detache_le IS NULL").bind(avant.id));
    // Un lien détaché que la liste ne donne plus s'en va ; redonné, il reste détaché (son slug peut servir à un autre bien).
    ordres.push(...avant.liens.filter((l) => l.par === "fiche" && l.detache_le && !voulus.has(cleLien(l))).map(retirer));
    ordres.push(...insererLiens(db, avant.id, m.liens, "fiche", "WHERE true ON CONFLICT(note, genre, cible) DO UPDATE SET par = 'fiche' WHERE notes_liens.detache_le IS NULL"));
  }
  ordres.push(...refaireMentions(db, avant.id, texte, avant.liens));
  // Sortie de Notes, elle n'a plus de client : elle y revient pour de bon (un client nommé plus tard ne la cache pas).
  ordres.push(db.prepare(`UPDATE notes SET hors_notes_le = NULL WHERE id = ?1 AND hors_notes_le IS NOT NULL AND NOT ${AVEC_CLIENT}`).bind(avant.id));
  ordres.push(...copie(db, avant.id));
  ordres.push(finGarde(db));
  await gardee(db, ordres);
}

const retirerLien = (db, note, l) => db.prepare("DELETE FROM notes_liens WHERE note = ?1 AND genre = ?2 AND cible = ?3").bind(note, l.genre, l.cible);

// Les mentions refaites d'après le texte. Un lien de la fiche garde la cible, même nommée dans le texte. Une mention
// détachée que le texte ne nomme plus s'en va ; encore nommée, elle reste détachée. liensAvant : les liens lus avant.
function refaireMentions(db, note, texte, liensAvant) {
  const nommes = mentions(texte);
  const restent = new Set(nommes.map(cleLien));
  return [
    db.prepare("DELETE FROM notes_liens WHERE note = ?1 AND par = 'mention' AND detache_le IS NULL").bind(note),
    ...liensAvant.filter((l) => l.par === "mention" && l.detache_le && !restent.has(cleLien(l))).map((l) => retirerLien(db, note, l)),
    ...insererLiens(db, note, nommes, "mention", "WHERE true ON CONFLICT DO NOTHING"),
  ];
}

/**
 * L'ancien champ Notes d'une recherche (vieil onglet, formulaire), écrit dans la note de sa fiche, sans version : le
 * dernier qui écrit gagne. La note manque : elle se crée, épinglée, liée au client par la fiche. Elle existe : son texte
 * est remplacé (version + 1, rev neuve, mentions refaites), et elle sort de la corbeille. Un texte vide la met à la
 * corbeille. Un texte identique, hors de la corbeille, ne change rien. Toujours avec la copie, en un batch.
 * Rend l'id de la note écrite, ou null.
 */
export async function ecrireFiche(db, { recherche, texte, par, maintenant = new Date().toISOString() }) {
  const id = "f" + recherche.id;
  const t = String(texte ?? "").trim();
  avecRecherches = true;
  if (!t) {
    const conditions = "id = ?1 AND courtier = ?2 AND supprimee_le IS NULL";
    const r = await db.batch([
      avancerSi(db, conditions, id, recherche.courtier),
      db.prepare(`UPDATE notes SET supprimee_le = ?3, rev = ${SEQ} WHERE ${conditions} RETURNING id`).bind(id, recherche.courtier, maintenant),
      ...copie(db, id),
    ]);
    return r[1].results.length ? id : null;
  }
  const { results: liensAvant } = await db.prepare("SELECT * FROM notes_liens WHERE note = ?1").bind(id).all();
  const r = await db.batch([
    // La séquence n'avance que si la note change : les écrans ouverts ne rechargent pas pour rien.
    db.prepare(`UPDATE notes_sequence SET n = n + 1 WHERE id = 1 AND NOT EXISTS (SELECT 1 FROM notes WHERE id = ?1 AND texte = ?2 AND supprimee_le IS NULL)`).bind(id, t),
    db.prepare(`INSERT INTO notes (id, courtier, texte, fiche_de, epinglee_le, origine, auteur, modifie_par, cree_le, modifie_le, version, rev)
        VALUES (?1, ?3, ?2, ?4, ?5, 'gestion', ?6, ?6, ?5, ?5, 1, ${SEQ})
      ON CONFLICT(id) DO UPDATE SET texte = excluded.texte, version = notes.version + 1, rev = excluded.rev, modifie_le = excluded.modifie_le,
        modifie_par = excluded.modifie_par, supprimee_le = NULL
        WHERE notes.courtier = excluded.courtier AND (notes.texte <> excluded.texte OR notes.supprimee_le IS NOT NULL)
      RETURNING id`).bind(id, t, recherche.courtier, recherche.id, maintenant, par),
    ...insererLiens(db, id, [{ genre: "client", cible: recherche.id }], "fiche", "WHERE true ON CONFLICT(note, genre, cible) DO UPDATE SET par = 'fiche' WHERE notes_liens.detache_le IS NULL"),
    ...refaireMentions(db, id, t, liensAvant),
    ...copie(db, id),
  ]);
  return r[1].results.length ? id : null;
}

/** La note à la corbeille, ou sortie de la corbeille : rev avance, version reste. Rend vrai si la note a changé. */
export async function corbeille(db, id, courtier, jeter, maintenant) {
  const r = await db.batch([
    db.prepare(AVANCER),
    jeter
      ? db.prepare(`UPDATE notes SET supprimee_le = ?3, rev = ${SEQ} WHERE id = ?1 AND courtier = ?2 AND supprimee_le IS NULL RETURNING id`).bind(id, courtier, maintenant)
      : db.prepare(`UPDATE notes SET supprimee_le = NULL, rev = ${SEQ} WHERE id = ?1 AND courtier = ?2 AND supprimee_le IS NOT NULL RETURNING id`).bind(id, courtier),
    ...copie(db, id),
  ]);
  return r[1].results.length > 0;
}

// Une note qui a un lien actif vers un client (dans une requête sur notes).
const AVEC_CLIENT = "EXISTS (SELECT 1 FROM notes_liens l WHERE l.note = notes.id AND l.genre = 'client' AND l.detache_le IS NULL)";

/**
 * La note sortie de l'espace Notes (hors), ou remise dedans : elle reste dans la fiche de ses clients. Sortir demande
 * un lien actif vers un client et une note hors de la corbeille ; Conflit sinon. rev avance, version reste.
 */
export async function sortirDeNotes(db, id, courtier, hors, maintenant) {
  await gardee(db, [
    db.prepare(AVANCER),
    db.prepare(`UPDATE notes SET hors_notes_le = CASE WHEN ?3 = 1 THEN COALESCE(hors_notes_le, ?4) ELSE NULL END, rev = ${SEQ}
        WHERE id = ?1 AND courtier = ?2 AND (?3 = 0 OR (supprimee_le IS NULL AND ${AVEC_CLIENT}))`).bind(id, courtier, hors ? 1 : 0, maintenant),
    ...garde(db, id),
    finGarde(db),
  ]);
}

/**
 * La note retirée de la fiche d'un client, quand un autre client la garde : son lien vers ce client se détache, avec
 * son nom (libelle), comme pour un client supprimé ; le texte garde son marqueur, qui se lit sous ce nom. Une note de
 * la fiche (fiche_de) ne quitte pas la sienne. Conflit si la note n'a pas d'autre client actif, n'est plus liée à
 * celui-ci ou est à la corbeille. rev avance, version reste.
 */
export async function quitterFiche(db, id, courtier, client, libelle, maintenant) {
  await gardee(db, [
    db.prepare(AVANCER),
    db.prepare(`UPDATE notes_liens SET detache_le = ?4, libelle = ?5
        WHERE note = ?1 AND genre = 'client' AND cible = ?3 AND detache_le IS NULL
          AND EXISTS (SELECT 1 FROM notes n WHERE n.id = ?1 AND n.courtier = ?2 AND n.supprimee_le IS NULL AND n.fiche_de IS NULL)
          AND EXISTS (SELECT 1 FROM notes_liens a WHERE a.note = ?1 AND a.genre = 'client' AND a.cible <> ?3 AND a.detache_le IS NULL)`)
      .bind(id, courtier, client, maintenant, String(libelle ?? "")),
    // La rev seulement si le lien vient de se détacher, à cet instant.
    db.prepare(`UPDATE notes SET rev = ${SEQ} WHERE id = ?1 AND courtier = ?2
        AND EXISTS (SELECT 1 FROM notes_liens l WHERE l.note = ?1 AND l.genre = 'client' AND l.cible = ?3 AND l.detache_le = ?4)`)
      .bind(id, courtier, client, maintenant),
    ...garde(db, id),
    finGarde(db),
  ]);
}

/** « Annuler » après quitterFiche : le lien vers ce client redevient actif, si le client existe encore. Conflit sinon,
 *  ou si la note est à la corbeille. rev avance, version reste. */
export async function revenirFiche(db, id, courtier, client) {
  await gardee(db, [
    db.prepare(AVANCER),
    db.prepare(`UPDATE notes_liens SET detache_le = NULL, libelle = ''
        WHERE note = ?1 AND genre = 'client' AND cible = ?3 AND detache_le IS NOT NULL
          AND EXISTS (SELECT 1 FROM notes n WHERE n.id = ?1 AND n.courtier = ?2 AND n.supprimee_le IS NULL)
          AND EXISTS (SELECT 1 FROM recherches r WHERE r.id = ?3 AND r.courtier = ?2)`).bind(id, courtier, client),
    db.prepare(`UPDATE notes SET rev = ${SEQ} WHERE id = ?1 AND courtier = ?2
        AND EXISTS (SELECT 1 FROM notes_liens l WHERE l.note = ?1 AND l.genre = 'client' AND l.cible = ?3 AND l.detache_le IS NULL)`).bind(id, courtier, client),
    ...garde(db, id),
    finGarde(db),
  ]);
}

/**
 * Le rappel d'une note : quand (UTC à la minute), ou null pour l'effacer. Avec si (présent, même null), l'écriture n'a
 * lieu que si rappel_le vaut encore si. Lève Conflit sinon, ou si la note est à la corbeille. rev avance, version reste.
 */
export async function reglerRappel(db, id, courtier, quand, { avecSi = false, si = null } = {}) {
  const condition = (quand ? " AND supprimee_le IS NULL" : "") + (avecSi ? " AND rappel_le IS ?4" : "");
  await gardee(db, [
    db.prepare(AVANCER),
    db.prepare(`UPDATE notes SET rappel_le = ?3, rappel_etat = CASE WHEN ?3 IS NULL THEN NULL ELSE 'programme' END, rappel_fait_le = NULL,
        rev = ${SEQ} WHERE id = ?1 AND courtier = ?2${condition}`)
      .bind(id, courtier, quand, ...(avecSi ? [si] : [])),
    ...garde(db, id),
    finGarde(db),
  ]);
}

export const ETATS_RAPPEL = ["envoye", "en_attente", "en_echec"];

/**
 * L'envoi d'un rappel réservé par Alix (contrat de l'étape 4, section 3) : rappel_fait_le posé, l'état reste
 * « programme », seulement si le rappel vaut encore si, n'est pas déjà réservé et que la note n'est pas à la corbeille.
 * Lève Conflit sinon : rien n'est écrit, la séquence reste. rev avance, version reste.
 */
export async function reserverRappel(db, id, courtier, si, maintenant) {
  await gardee(db, [
    db.prepare(AVANCER),
    db.prepare(`UPDATE notes SET rappel_fait_le = ?4, rev = ${SEQ} WHERE id = ?1 AND courtier = ?2 AND rappel_le = ?3
        AND rappel_etat = 'programme' AND rappel_fait_le IS NULL AND supprimee_le IS NULL`)
      .bind(id, courtier, si, maintenant),
    ...garde(db, id),
    finGarde(db),
  ]);
}

/**
 * L'état d'un rappel réservé, écrit par Alix après l'envoi (envoye, en_attente, en_echec), seulement si le rappel vaut
 * encore si et qu'il est réservé : un rappel reprogrammé entre-temps reste « programme ». Lève Conflit sinon.
 */
export async function ecrireEtatRappel(db, id, courtier, si, etat) {
  await gardee(db, [
    db.prepare(AVANCER),
    db.prepare(`UPDATE notes SET rappel_etat = ?4, rev = ${SEQ} WHERE id = ?1 AND courtier = ?2 AND rappel_le = ?3 AND rappel_fait_le IS NOT NULL`)
      .bind(id, courtier, si, etat),
    ...garde(db, id),
    finGarde(db),
  ]);
}

// Une suppression pour de bon avance la séquence, seulement si une note part vraiment : les autres écrans voient une
// rev plus grande que celle de leurs notes, et rechargent tout. Sans rien à supprimer, rien ne bouge.
const avancerSi = (db, conditions, ...valeurs) =>
  db.prepare(`UPDATE notes_sequence SET n = n + 1 WHERE id = 1 AND EXISTS (SELECT 1 FROM notes WHERE ${conditions})`).bind(...valeurs);

/** La note effacée pour de bon, depuis la corbeille seulement, avec ses liens et ses ajouts ; son groupe, s'il n'a plus
 *  aucune note, est défait dans le même batch. Rend vrai si effacée. */
export async function effacer(db, id, courtier) {
  const conditions = "id = ?1 AND courtier = ?2 AND supprimee_le IS NOT NULL";
  const r = await db.batch([
    avancerSi(db, conditions, id, courtier),
    db.prepare(`DELETE FROM notes WHERE ${conditions} RETURNING id`).bind(id, courtier),
    ...copie(db, id),
    ...defaireVidesPuisAvancer(db, courtier, new Date().toISOString()),
  ]);
  return r[1].results.length > 0;
}

/** La corbeille d'un compte vidée de ce qui y est depuis plus de 30 jours : des instructions à mettre dans un batch,
 *  la séquence avancée d'abord si une note part, la fiche d'une note de la fiche purgée recopiée vide, puis la purge,
 *  et les groupes qu'elle a vidés défaits.
 *  La copie ne part que si la table des recherches existe : sans elle, aucune note de la fiche. */
export function purge(db, courtier, maintenant = new Date()) {
  const conditions = "supprimee_le IS NOT NULL AND supprimee_le < ?1 AND courtier = ?2";
  const limite = new Date(maintenant.getTime() - CORBEILLE_JOURS * 864e5).toISOString();
  const fiches = avecRecherches
    ? [db.prepare(`UPDATE recherches SET notes = '' WHERE id IN (SELECT fiche_de FROM notes WHERE ${conditions} AND fiche_de IS NOT NULL)`).bind(limite, courtier)]
    : [];
  return [
    avancerSi(db, conditions, limite, courtier), ...fiches, db.prepare(`DELETE FROM notes WHERE ${conditions} RETURNING id`).bind(limite, courtier),
    ...defaireVidesPuisAvancer(db, courtier, maintenant.toISOString()),
  ];
}

/**
 * Ce qu'Alix ajoute à une note (section 10, point 3), gardé à part, idempotent par sa clé wamid : un vocal rejoué ne
 * l'ajoute pas deux fois. La version de la note avance avec un ajout neuf. Rend vrai si l'ajout est neuf.
 */
export async function ajouter(db, { note, courtier, texte, cle, maintenant = new Date().toISOString() }) {
  const r = await db.batch([
    db.prepare(AVANCER),
    db.prepare(`INSERT INTO notes_ajouts (note, texte, cle, cree_le, rev) SELECT ?1, ?2, ?3, ?4, ${SEQ}
        WHERE EXISTS (SELECT 1 FROM notes WHERE id = ?1 AND courtier = ?5 AND supprimee_le IS NULL)
      ON CONFLICT(cle) DO NOTHING RETURNING id`).bind(note, texte, cle, maintenant, courtier),
    db.prepare(`UPDATE notes SET version = version + 1, rev = ${SEQ}, modifie_par = 'alix', modifie_le = ?3
      WHERE id = ?1 AND EXISTS (SELECT 1 FROM notes_ajouts WHERE cle = ?2 AND rev = ${SEQ})`).bind(note, cle, maintenant),
    ...copie(db, note),
  ]);
  return r[1].results.length > 0;
}

/** La note qui porte déjà un ajout de cette clé (rangée avec le compte), ou null. */
export async function noteDeLAjout(db, cle) {
  return (await db.prepare("SELECT note FROM notes_ajouts WHERE cle = ?1").bind(cle).first())?.note ?? null;
}

/**
 * Un bien ou un client supprimé : ses liens se détachent au lieu de partir (section 3), avec son dernier nom, parce
 * qu'un slug libéré est repris par le prochain bien du même nom. Chaque note touchée prend une rev neuve, pour que
 * les écrans ouverts la relisent. Avec courtier (un client), le libellé ne s'écrit que dans les notes de ce compte ;
 * les autres comptes gardent un lien détaché sans nom. Sans la base (essais locaux), rien. Rend le nombre de liens détachés.
 */
export async function detacher(env, genre, cible, libelle, courtier = null) {
  if (!env.RECHERCHES) return 0;
  const db = await baseNotes(env);
  const quand = new Date().toISOString();
  const r = await db.batch([
    db.prepare(`UPDATE notes_liens SET detache_le = ?3,
        libelle = CASE WHEN ?5 IS NULL OR (SELECT courtier FROM notes WHERE id = notes_liens.note) = ?5 THEN ?4 ELSE '' END
      WHERE genre = ?1 AND cible = ?2 AND detache_le IS NULL RETURNING note`)
      .bind(genre, cibleRangee(genre, cible), quand, String(libelle ?? ""), courtier),
    // Une rev par note, dans l'ordre des ids, au-delà de la séquence ; puis la séquence les rattrape.
    db.prepare(`UPDATE notes SET rev = ${SEQ}
        + (SELECT count(*) FROM notes_liens l WHERE l.genre = ?1 AND l.cible = ?2 AND l.detache_le = ?3 AND l.note <= notes.id)
      WHERE id IN (SELECT note FROM notes_liens WHERE genre = ?1 AND cible = ?2 AND detache_le = ?3)`).bind(genre, cibleRangee(genre, cible), quand),
    // Une note sortie de Notes dont c'était le dernier client y revient.
    db.prepare(`UPDATE notes SET hors_notes_le = NULL WHERE hors_notes_le IS NOT NULL AND NOT ${AVEC_CLIENT}
      AND id IN (SELECT note FROM notes_liens WHERE genre = ?1 AND cible = ?2 AND detache_le = ?3)`).bind(genre, cibleRangee(genre, cible), quand),
    db.prepare("UPDATE notes_sequence SET n = max(n, (SELECT COALESCE(MAX(rev), 0) FROM notes)) WHERE id = 1"),
  ]);
  return r[0].results.length;
}

/**
 * La requête de contrôle de la double écriture : les ids des recherches dont notes diffère du texte de leur note de la
 * fiche hors de la corbeille ('' sans elle). 0 écart attendu avant d'arrêter la double écriture. Sans table des
 * recherches : aucun.
 */
export async function ecartsFiche(db) {
  try {
    const { results } = await db.prepare(`SELECT r.id FROM recherches r LEFT JOIN notes n ON n.id = 'f' || r.id AND n.supprimee_le IS NULL
      WHERE r.notes IS NOT COALESCE(n.texte, '') ORDER BY r.id`).all();
    return results.map((x) => x.id);
  } catch (e) {
    if (/no such table/i.test(String(e?.message || e))) return [];
    throw e;
  }
}

// ─── Les groupes ────────────────────────────────────────────────
//
// Une note est dans un groupe de son compte, ou libre (groupe NULL) ; elle garde son groupe à la corbeille. Une écriture
// qui touche plusieurs notes leur donne des rev qui se suivent, au-delà de la séquence, puis la séquence les rattrape
// (notes.rev est unique, comme dans detacher()) ; le groupe écrit prend la séquence rattrapée. La règle de rechargement
// tient : la séquence ne dépasse la plus grande rev rendue que si une ligne est partie pour de bon.

export const TEINTES = 6;
export const MAX_NOM_GROUPE = 80;
export const nouvelIdGroupe = () => "g" + nouvelId().slice(1);

// Les groupes actifs d'un compte qui n'ont plus aucune note, corbeille comprise : défaits, dans le batch de l'écriture
// qui les a vidés. Ni nom ni place ne changent : « Annuler » les rend tels quels.
const defaireVides = (db, courtier, maintenant) => db.prepare(`UPDATE notes_groupes SET defait_le = ?2, rev = ${SEQ}
    WHERE courtier = ?1 AND defait_le IS NULL AND NOT EXISTS (SELECT 1 FROM notes n WHERE n.groupe = notes_groupes.id)`).bind(courtier, maintenant);
// Après une suppression pour de bon (effacer, purge) : le groupe défait prend la séquence, qui avance encore d'un cran.
// Sinon ?depuis rendrait une rev égale à celle du groupe, et les écrans ne rechargeraient pas : la note effacée
// resterait dans leur corbeille. Sans groupe défait, la séquence ne bouge pas.
const defaireVidesPuisAvancer = (db, courtier, maintenant) => [
  defaireVides(db, courtier, maintenant),
  db.prepare("UPDATE notes_sequence SET n = n + 1 WHERE id = 1 AND EXISTS (SELECT 1 FROM notes_groupes WHERE courtier = ?1 AND defait_le = ?2 AND rev = n)")
    .bind(courtier, maintenant),
];
const rattraper = (db) => db.prepare("UPDATE notes_sequence SET n = max(n, (SELECT COALESCE(MAX(rev), 0) FROM notes)) WHERE id = 1");
// Des notes réécrites ensemble : choisies par « choix » (une requête sur notes qui rend id), rev = séquence + depart,
// + 1, … dans l'ordre des ids. Rend les ids écrits.
const reecrire = (db, choix, changement, depart, ...valeurs) => db.prepare(`WITH c AS (SELECT id, row_number() OVER (ORDER BY id) - 1 + ${depart} AS k FROM (${choix}))
    UPDATE notes SET ${changement}, rev = ${SEQ} + c.k FROM c WHERE notes.id = c.id RETURNING notes.id`).bind(...valeurs);
const garderGroupeActif = (db, id, courtier) =>
  db.prepare("INSERT INTO notes_garde (ok) SELECT count(*) FROM notes_groupes WHERE id = ?1 AND courtier = ?2 AND defait_le IS NULL").bind(id, courtier);

/**
 * Un groupe créé, ou un groupe défait de ce compte qui revit (revivre : « Annuler » après « Dégrouper »), avec ces
 * notes (1 à 100 ids, sans doublon), en un batch : elles quittent leur groupe d'avant, défait s'il se vide. Lève
 * Conflit, sans rien écrire, si une note manque, est d'un autre compte ou à la corbeille, ou si le groupe à faire
 * revivre n'est plus défait. Un groupe neuf sans teinte prend la première qu'aucun groupe actif du compte n'a, sinon 0.
 */
export async function grouper(db, { id, courtier, notes, nom = null, teinte = null, revivre = false, maintenant }) {
  const ids = JSON.stringify(notes);
  const groupe = revivre
    ? [
      db.prepare(`UPDATE notes_groupes SET defait_le = NULL, nom = COALESCE(?3, nom), teinte = COALESCE(?4, teinte), rev = ${SEQ}
        WHERE id = ?1 AND courtier = ?2 AND defait_le IS NOT NULL`).bind(id, courtier, nom, teinte),
      db.prepare(`INSERT INTO notes_garde (ok) SELECT count(*) FROM notes_groupes WHERE id = ?1 AND courtier = ?2 AND defait_le IS NULL AND rev = ${SEQ}`).bind(id, courtier),
    ]
    : [db.prepare(`INSERT INTO notes_groupes (id, courtier, nom, teinte, plie, cree_le, modifie_le, defait_le, rev)
        VALUES (?1, ?2, ?3, COALESCE(?4, (SELECT column1 FROM (VALUES (0), (1), (2), (3), (4), (5))
          WHERE column1 NOT IN (SELECT teinte FROM notes_groupes WHERE courtier = ?2 AND defait_le IS NULL) ORDER BY column1 LIMIT 1), 0),
          0, ?5, ?5, NULL, ${SEQ})`).bind(id, courtier, nom ?? "", teinte, maintenant)];
  await gardee(db, [
    db.prepare(AVANCER),
    db.prepare(`INSERT INTO notes_garde (ok) SELECT count(*) = ?3 FROM notes WHERE id IN (SELECT value FROM json_each(?1)) AND courtier = ?2 AND supprimee_le IS NULL`)
      .bind(ids, courtier, notes.length),
    reecrire(db, "SELECT id FROM notes WHERE id IN (SELECT value FROM json_each(?1)) AND courtier = ?2", "groupe = ?3", 0, ids, courtier, id),
    rattraper(db),
    defaireVides(db, courtier, maintenant),
    ...groupe,
    finGarde(db),
  ]);
}

/** Les champs donnés d'un groupe actif (nom, teinte, plie), sans version : le dernier écrit gagne. Le pli ne change
 *  pas modifie_le, qui range les groupes. Lève Conflit si le groupe est défait ou d'un autre compte. */
export async function modifierGroupe(db, id, courtier, { nom = null, teinte = null, plie = null }, maintenant) {
  await gardee(db, [
    db.prepare(AVANCER),
    db.prepare(`UPDATE notes_groupes SET nom = COALESCE(?3, nom), teinte = COALESCE(?4, teinte), plie = COALESCE(?5, plie),
        modifie_le = CASE WHEN ?3 IS NULL AND ?4 IS NULL THEN modifie_le ELSE ?6 END, rev = ${SEQ}
      WHERE id = ?1 AND courtier = ?2 AND defait_le IS NULL`).bind(id, courtier, nom, teinte, plie == null ? null : plie ? 1 : 0, maintenant),
    db.prepare(`INSERT INTO notes_garde (ok) SELECT count(*) FROM notes_groupes WHERE id = ?1 AND courtier = ?2 AND rev = ${SEQ}`).bind(id, courtier),
    finGarde(db),
  ]);
}

/** « Dégrouper » : toutes les notes du groupe (corbeille comprise) redeviennent libres, le groupe est défait, en un
 *  batch. Lève Conflit si le groupe n'est pas actif. Rend les ids des notes libérées. */
export async function defaire(db, id, courtier, maintenant) {
  const r = await gardee(db, [
    db.prepare(AVANCER),
    garderGroupeActif(db, id, courtier),
    reecrire(db, "SELECT id FROM notes WHERE groupe = ?1 AND courtier = ?2", "groupe = NULL", 0, id, courtier),
    rattraper(db),
    db.prepare(`UPDATE notes_groupes SET defait_le = ?3, rev = ${SEQ} WHERE id = ?1 AND courtier = ?2`).bind(id, courtier, maintenant),
    finGarde(db),
  ]);
  return r[2].results.map((x) => x.id);
}

/** « Supprimer le groupe » : ses notes hors corbeille y vont, en gardant leur groupe, qui reste actif ; celles qui ont un
 *  lien actif vers un client sortent seulement de l'espace Notes et restent dans leur fiche (hors_notes_le). Lève
 *  Conflit si le groupe n'est pas actif. La séquence n'avance que si une note change. Rend leurs ids. */
export async function jeterGroupe(db, id, courtier, maintenant) {
  // Les notes de la fiche jetées : leur fiche montre '' (la copie de la double écriture).
  const fiches = avecRecherches
    ? [db.prepare(`UPDATE recherches SET notes = '' WHERE id IN (SELECT fiche_de FROM notes WHERE groupe = ?1 AND courtier = ?2 AND fiche_de IS NOT NULL AND supprimee_le = ?3)`)
      .bind(id, courtier, maintenant)]
    : [];
  const r = await gardee(db, [
    garderGroupeActif(db, id, courtier),
    reecrire(db, `SELECT id FROM notes WHERE groupe = ?1 AND courtier = ?2 AND supprimee_le IS NULL AND hors_notes_le IS NULL AND ${AVEC_CLIENT}`,
      "hors_notes_le = ?3", 1, id, courtier, maintenant),
    rattraper(db),
    reecrire(db, `SELECT id FROM notes WHERE groupe = ?1 AND courtier = ?2 AND supprimee_le IS NULL AND NOT ${AVEC_CLIENT}`, "supprimee_le = ?3", 1, id, courtier, maintenant),
    rattraper(db),
    ...fiches,
    finGarde(db),
  ]);
  return [...r[1].results, ...r[3].results].map((x) => x.id);
}

/** Une note mise dans un groupe actif de son compte, ou sortie (groupe null), sans version ; le groupe quitté est
 *  défait s'il se vide. Lève GroupeDisparu si le groupe n'est pas un groupe actif du compte, Conflit si la note est à
 *  la corbeille. */
export async function deplacer(db, id, courtier, groupe, maintenant) {
  await gardee(db, [
    db.prepare(AVANCER),
    db.prepare(`INSERT INTO notes_garde (ok) SELECT CASE WHEN ?3 IS NULL
        OR EXISTS (SELECT 1 FROM notes_groupes g WHERE g.id = ?3 AND g.courtier = ?2 AND g.defait_le IS NULL) THEN 1 END`).bind(id, courtier, groupe),
    db.prepare("INSERT INTO notes_garde (ok) SELECT count(*) FROM notes WHERE id = ?1 AND courtier = ?2 AND supprimee_le IS NULL").bind(id, courtier),
    db.prepare(`UPDATE notes SET groupe = ?3, rev = ${SEQ} WHERE id = ?1 AND courtier = ?2`).bind(id, courtier, groupe),
    defaireVides(db, courtier, maintenant),
    finGarde(db),
  ]);
}

/**
 * Les places de la toile (contrat de docs/myproperties/notes-toile-libre.md) : notes [{ id, x, y, w, h }] et groupes
 * [{ id, px, py }], validées par la route, en un batch. Les notes à la corbeille, d'un autre compte ou inconnues, et
 * les groupes défaits, d'un autre compte ou inconnus, sont ignorés. Chaque note écrite prend une rev neuve (séquence +
 * 0, + 1, … dans l'ordre des ids, puis la séquence les rattrape), chaque groupe écrit la séquence rattrapée ; ni
 * version ni modifie_le ne bougent : déplacer une note ne fait pas échouer une écriture de texte en cours. Rien
 * d'écrit : la séquence reste. Rend { notes: [ids], groupes: [lignes] }.
 */
export async function placer(db, courtier, notes, groupes) {
  const n = JSON.stringify(notes), g = JSON.stringify(groupes);
  const valeurs = (champs) => champs.map((c) => `json_extract(value, '$.${c}') AS ${c}`).join(", ");
  const r = await db.batch([
    // La séquence n'avance que si une note ou un groupe sera écrit.
    db.prepare(`UPDATE notes_sequence SET n = n + 1 WHERE id = 1 AND (
        EXISTS (SELECT 1 FROM notes WHERE id IN (SELECT json_extract(value, '$.id') FROM json_each(?1)) AND courtier = ?3 AND supprimee_le IS NULL)
        OR EXISTS (SELECT 1 FROM notes_groupes WHERE id IN (SELECT json_extract(value, '$.id') FROM json_each(?2)) AND courtier = ?3 AND defait_le IS NULL))`)
      .bind(n, g, courtier),
    db.prepare(`WITH v AS (SELECT ${valeurs(["id", ...PLACES.notes])} FROM json_each(?1)),
        c AS (SELECT v.*, row_number() OVER (ORDER BY v.id) - 1 AS k FROM v CROSS JOIN notes ON notes.id = v.id
          WHERE notes.courtier = ?2 AND notes.supprimee_le IS NULL)
      UPDATE notes SET x = c.x, y = c.y, w = c.w, h = c.h, rev = ${SEQ} + c.k FROM c WHERE notes.id = c.id RETURNING notes.id`).bind(n, courtier),
    rattraper(db),
    db.prepare(`WITH v AS (SELECT ${valeurs(["id", ...PLACES.notes_groupes])} FROM json_each(?1))
      UPDATE notes_groupes SET px = v.px, py = v.py, rev = ${SEQ} FROM v
      WHERE notes_groupes.id = v.id AND notes_groupes.courtier = ?2 AND notes_groupes.defait_le IS NULL RETURNING *`).bind(g, courtier),
  ]);
  return { notes: r[1].results.map((x) => x.id), groupes: r[3].results };
}

export const DISPOSITIONS = ["pleine", "parmi"];
const cleDisposition = (courtier) => `notes_disposition:${courtier}`;

/** L'affichage des groupes au bureau, gardé par compte dans reglages. Hors de la séquence : ?depuis ne le dit pas. */
export async function ecrireDisposition(db, courtier, disposition) {
  await db.prepare("INSERT INTO reglages (cle, valeur) VALUES (?1, ?2) ON CONFLICT(cle) DO UPDATE SET valeur = excluded.valeur")
    .bind(cleDisposition(courtier), disposition).run();
}

export async function lireGroupe(db, id) {
  return db.prepare("SELECT * FROM notes_groupes WHERE id = ?1").bind(id).first();
}

/** Les notes de ces ids, dans l'ordre des ids. */
export async function lireLignes(db, ids) {
  if (!ids.length) return [];
  return (await db.prepare("SELECT * FROM notes WHERE id IN (SELECT value FROM json_each(?1)) ORDER BY id").bind(JSON.stringify(ids)).all()).results;
}

/** Un groupe tel que l'API le rend. */
export const sortieGroupe = (g) => ({
  id: g.id, nom: g.nom, teinte: g.teinte, plie: g.plie === 1, cree_le: g.cree_le, modifie_le: g.modifie_le, defait_le: g.defait_le, rev: g.rev,
  px: g.px ?? null, py: g.py ?? null,
});

// ─── Les lectures ───────────────────────────────────────────────

const LISTES = {
  // Épinglées d'abord, puis la plus récemment modifiée.
  toutes: "SELECT * FROM notes WHERE courtier = ?1 AND supprimee_le IS NULL ORDER BY epinglee_le IS NULL, modifie_le DESC, rev DESC",
  cible: `SELECT n.* FROM notes n WHERE n.courtier = ?1 AND n.supprimee_le IS NULL
    AND EXISTS (SELECT 1 FROM notes_liens l WHERE l.note = n.id AND l.genre = ?2 AND l.cible = ?3 AND l.detache_le IS NULL)
    ORDER BY n.epinglee_le IS NULL, n.modifie_le DESC, n.rev DESC`,
  corbeille: "SELECT * FROM notes WHERE courtier = ?1 AND supprimee_le IS NOT NULL ORDER BY supprimee_le DESC, rev DESC",
};

/** Les notes d'un compte (toutes, celles d'une cible, ou la corbeille), ses groupes actifs (le plus récemment modifié
 *  d'abord) et la séquence, lus ensemble ; la liste complète purge d'abord la corbeille de plus de 30 jours et lit la
 *  disposition des groupes (« pleine » par défaut). */
export async function lister(db, courtier, { genre = null, cible = null, aLaCorbeille = false } = {}) {
  const complete = !genre && !aLaCorbeille;
  const liste = aLaCorbeille ? db.prepare(LISTES.corbeille).bind(courtier)
    : genre ? db.prepare(LISTES.cible).bind(courtier, genre, cibleRangee(genre, cible))
      : db.prepare(LISTES.toutes).bind(courtier);
  const ordres = [
    ...(complete ? purge(db, courtier) : []),
    db.prepare(`SELECT ${SEQ} AS n`), liste,
    db.prepare("SELECT * FROM notes_groupes WHERE courtier = ?1 AND defait_le IS NULL ORDER BY modifie_le DESC, rev DESC").bind(courtier),
    db.prepare("SELECT valeur FROM reglages WHERE cle = ?1").bind(cleDisposition(courtier)),
  ];
  const r = await db.batch(ordres);
  const [seq, lignes, groupes, disposition] = r.slice(-4);
  const d = disposition.results[0]?.valeur;
  return { rev: seq.results[0].n, lignes: lignes.results, groupes: groupes.results, disposition: DISPOSITIONS.includes(d) ? d : "pleine" };
}

/** Ce qui a changé depuis une rev (notes corbeille comprise, groupes défaits compris) et la séquence, en un aller.
 *  Sans changement : la ligne de la séquence, une entrée de l'index sur rev des notes et une de l'index des groupes. */
export async function depuis(db, courtier, rev) {
  const [seq, lignes, groupes] = await db.batch([
    db.prepare(`SELECT ${SEQ} AS n`),
    db.prepare("SELECT * FROM notes WHERE rev > ?1 AND courtier = ?2 ORDER BY rev").bind(rev, courtier),
    db.prepare("SELECT * FROM notes_groupes WHERE courtier = ?2 AND rev > ?1 ORDER BY rev").bind(rev, courtier),
  ]);
  return { rev: seq.results[0].n, lignes: lignes.results, groupes: groupes.results };
}

export async function lireLigne(db, id) {
  return db.prepare("SELECT * FROM notes WHERE id = ?1").bind(id).first();
}

// Une liste d'ids découpée par 100, pour un IN (…).
const parCent = (ids) => Array.from({ length: Math.ceil(ids.length / 100) }, (_, i) => ids.slice(i * 100, i * 100 + 100));
const dans = (n) => Array.from({ length: n }, (_, i) => `?${i + 1}`).join(", ");

/** Les liens et les ajouts des notes lues : { liens: Map(note → [...]), ajouts: Map(note → [...]) }. */
export async function completer(db, lignes) {
  const liens = new Map(), ajouts = new Map();
  const lots = parCent(lignes.map((l) => l.id));
  if (!lots.length) return { liens, ajouts };
  const r = await db.batch(lots.flatMap((ids) => [
    db.prepare(`SELECT * FROM notes_liens WHERE note IN (${dans(ids.length)}) ORDER BY note, par, genre, cible`).bind(...ids),
    db.prepare(`SELECT id, note, texte, cree_le FROM notes_ajouts WHERE note IN (${dans(ids.length)}) ORDER BY id`).bind(...ids),
  ]));
  r.forEach((x, i) => {
    const table = i % 2 ? ajouts : liens;
    for (const l of x.results) table.set(l.note, [...(table.get(l.note) || []), l]);
  });
  return { liens, ajouts };
}

/**
 * Les noms d'aujourd'hui des cibles nommées dans ces notes, toutes d'un même compte : ses clients seuls, dans la table
 * des recherches ; les biens par
 * lireBiens() (la donnée du dépôt : Map slug → titre), appelé seulement si une note nomme un bien.
 */
export async function nommer(db, lignes, liensParNote, lireBiens) {
  const clients = new Set(), biens = new Set();
  for (const l of lignes) {
    for (const c of [...mentions(l.texte), ...(liensParNote.get(l.id) || [])]) {
      if (c.genre === "client") clients.add(c.cible);
      if (c.genre === "bien") biens.add(c.cible);
    }
  }
  const noms = { client: new Map(), bien: new Map() };
  if (clients.size) {
    try {
      const r = await db.batch(parCent([...clients]).map((ids) => db.prepare(`SELECT id, prenom, nom FROM recherches WHERE id IN (${dans(ids.length)}) AND courtier = ?${ids.length + 1}`)
        .bind(...ids, lignes[0].courtier)));
      for (const x of r) for (const c of x.results) noms.client.set(c.id, `${c.prenom || ""} ${c.nom || ""}`.trim());
    } catch (e) {
      // Une base sans recherches encore (la table se crée à la première recherche) : aucun client à nommer.
      if (!/no such table/i.test(String(e?.message || e))) throw e;
    }
  }
  if (biens.size) noms.bien = await lireBiens();
  return noms;
}

/** Une note telle que l'API la rend. */
export function sortie(l, liens = [], ajouts = [], noms = { client: new Map(), bien: new Map() }) {
  const actuel = (genre, cible) => noms[genre]?.get(cibleRangee(genre, cible)) || "";
  const parCle = new Map(liens.map((x) => [cleLien(x), x]));
  // Un marqueur porte le nom actuel ; sa cible détachée ou disparue, le libellé de son lien.
  const texteLu = String(l.texte).replace(MARQUEUR, (tout, genre, cible) => {
    if (!cibleValide(genre, cible)) return tout;
    const lien = parCle.get(`${genre}:${cibleRangee(genre, cible)}`);
    if (lien?.detache_le) return lien.libelle || cible;
    return actuel(genre, cible) || lien?.libelle || cible;
  });
  let actions = [];
  try { actions = JSON.parse(l.actions || "[]"); } catch {}
  return {
    id: l.id, texte: l.texte, texte_lu: texteLu, fiche_de: l.fiche_de, epinglee_le: l.epinglee_le, origine: l.origine,
    auteur: l.auteur, modifie_par: l.modifie_par, cree_le: l.cree_le, modifie_le: l.modifie_le,
    rappel: l.rappel_le ? { le: l.rappel_le, fait_le: l.rappel_fait_le, etat: l.rappel_etat } : null,
    supprimee_le: l.supprimee_le, hors_notes_le: l.hors_notes_le ?? null, actions, version: l.version, rev: l.rev, groupe: l.groupe ?? null,
    x: l.x ?? null, y: l.y ?? null, w: l.w ?? null, h: l.h ?? null,
    liens: liens.map((x) => ({ genre: x.genre, cible: x.cible, par: x.par, libelle: x.libelle, detache_le: x.detache_le, nom: x.detache_le ? "" : actuel(x.genre, x.cible) })),
    ajouts: ajouts.map((a) => ({ id: a.id, texte: a.texte, cree_le: a.cree_le })),
  };
}

/** Des notes lues, complètes : liens, ajouts, noms. */
export async function sorties(db, lignes, lireBiens) {
  if (!lignes.length) return [];
  const { liens, ajouts } = await completer(db, lignes);
  const noms = await nommer(db, lignes, liens, lireBiens);
  return lignes.map((l) => sortie(l, liens.get(l.id), ajouts.get(l.id), noms));
}
