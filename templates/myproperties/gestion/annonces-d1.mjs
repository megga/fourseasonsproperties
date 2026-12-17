// Le fichier des annonces (config/myproperties-objets.json) découpé en lignes D1,
// et rassemblé à l'octet près.
//
// Pourquoi : une annonce par ligne permet à deux courtiers d'enregistrer en même
// temps sur deux annonces différentes, et à la grille de ne lire que des résumés.
// Mais le fichier reste la référence tant que le rendu statique tourne : ce que
// `assembler` rend doit être le texte exact que `versJson` (depot.mjs) écrit, sinon
// chaque écriture ferait un commit de bruit. Le reste du fichier (courtiers,
// facettes, et toute clé inconnue) est gardé tel quel dans `reste`, avec ses clés
// dans leur ordre ; `annonces` et `masquees` y sont remplacées par `null`.
//
// Aucune dépendance : ce module tourne dans le worker comme dans les scripts Node.
//
// depot.mjs importera ce module (tâche 3) : CHEMIN_DONNEES ne sert donc qu'à
// l'intérieur des fonctions, jamais au chargement, à cause de l'import circulaire.

import { CHEMIN_DONNEES } from "./depot.mjs";

/** Les tables de la section 1 du design. Une base par client. */
export const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS annonces (
    slug TEXT PRIMARY KEY,
    donnee TEXT NOT NULL,
    resume TEXT NOT NULL,
    site TEXT NOT NULL,
    rang INTEGER NOT NULL,
    version INTEGER NOT NULL,
    modifie INTEGER NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS annonces_site ON annonces (site)",
  `CREATE TABLE IF NOT EXISTS masquees (
    slug TEXT PRIMARY KEY,
    donnee TEXT NOT NULL,
    resume TEXT NOT NULL,
    site TEXT NOT NULL,
    rang INTEGER NOT NULL,
    version INTEGER NOT NULL,
    modifie INTEGER NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS masquees_site ON masquees (site)",
  `CREATE TABLE IF NOT EXISTS documents (
    chemin TEXT PRIMARY KEY,
    texte TEXT NOT NULL,
    version INTEGER NOT NULL
  )`,
  `CREATE TABLE IF NOT EXISTS journal (
    id INTEGER PRIMARY KEY,
    quand INTEGER,
    auteur TEXT,
    message TEXT,
    slug TEXT,
    avant TEXT,
    apres TEXT
  )`,
  `CREATE TABLE IF NOT EXISTS etat (
    cle TEXT PRIMARY KEY,
    valeur TEXT
  )`,
  // Toujours vide : une écriture y range une ligne seulement quand une condition de
  // version n'a pas tenu, et la contrainte la refuse, ce qui annule tout le lot (voir ecrireD1).
  `CREATE TABLE IF NOT EXISTS garde (
    conflit INTEGER CONSTRAINT conflit_de_version CHECK (conflit IS NULL)
  )`,
];

/** Crée les tables si elles manquent et pose le compteur de version à « 0 ». Sans effet la deuxième fois. */
export async function preparer(db) {
  for (const sql of SCHEMA) await db.prepare(sql).run();
  await db.prepare("INSERT OR IGNORE INTO etat (cle, valeur) VALUES ('version', '0')").run();
}

/** La clé du premier site dont `localites` contient la localité, sinon celle du site « tout le reste » (`localites: null`). */
export function siteDe(annonce, sites) {
  const propre = sites.find((s) => Array.isArray(s.localites) && s.localites.includes(annonce.localite_slug));
  if (propre) return propre.cle;
  return sites.find((s) => s.localites === null)?.cle ?? "";
}

const nomDe = (entree) => (Array.isArray(entree) ? entree[0] : entree);
const noms = (liste) => (Array.isArray(liste) ? liste.map(nomDe).filter((n) => typeof n === "string") : []);
// Un nom local : ni chemin ni adresse (une vidéo ou un document peut être un lien).
const local = (n) => !n.includes("/") && !n.startsWith("http");

/** Ce qu'il faut à la grille, au manifeste et au plan du site, sans les textes longs. */
export function resumeDe(annonce) {
  const { description, ...r } = annonce;
  if (r.en && typeof r.en === "object") {
    const { description: _d, photos: _p, ...en } = r.en;
    r.en = en;
  }
  if (Array.isArray(r.photos)) r.photos = r.photos.slice(0, 1);
  r.fichiers = {
    photos: noms(annonce.photos),
    videos: noms(annonce.videos).filter(local),
    documents: noms(annonce.documents).filter(local),
  };
  return r;
}

const ligne = (annonce, rang, sites) => ({
  slug: annonce.slug,
  donnee: JSON.stringify(annonce, null, 2),
  resume: JSON.stringify(resumeDe(annonce)),
  site: siteDe(annonce, sites),
  rang,
});

/** Le fichier en lignes : une par annonce et par bien masqué, et le reste du fichier à part. */
export function decouper(texte, sites) {
  const fichier = JSON.parse(texte);
  const reste = {};
  for (const [cle, valeur] of Object.entries(fichier)) {
    reste[cle] = cle === "annonces" || cle === "masquees" ? null : valeur;
  }
  return {
    annonces: (fichier.annonces ?? []).map((a, i) => ligne(a, i, sites)),
    masquees: (fichier.masquees ?? []).map((a, i) => ligne(a, i, sites)),
    reste: JSON.stringify(reste, null, 2),
  };
}

// Un tableau de haut niveau, comme JSON.stringify(…, null, 2) l'écrit à deux espaces.
function tableau(donnees) {
  if (donnees.length === 0) return "[]";
  const corps = donnees.map((d) => d.split("\n").map((l) => "    " + l).join("\n"));
  return "[\n" + corps.join(",\n") + "\n  ]";
}

/** Le texte du fichier, à l'octet près de `versJson`. Une clé absente de `reste` n'est pas inventée. */
export function assembler({ annonces, masquees, reste }) {
  const poser = (texte, cle, donnees) =>
    texte.replace(new RegExp(`^  "${cle}": null(,?)$`, "m"), (_, virgule) => `  "${cle}": ${tableau(donnees)}${virgule}`);
  return poser(poser(reste, "annonces", annonces), "masquees", masquees) + "\n";
}

// ---- Lire et écrire, ligne par ligne, sous condition de version ----
//
// LA CONCURRENCE. Chaque ligne (annonce, bien masqué, document) porte une version :
// celle de l'écriture qui l'a changée pour la dernière fois. Une écriture part de ce
// que lireD1 a rendu, et ne touche une ligne que si sa version n'a pas bougé depuis.
// Deux courtiers sur deux annonces différentes passent donc tous les deux ; sur la
// même, le second est en conflit. Le jeton de l'écran (« d<n> ») se juge de même,
// annonce par annonce : voir aChangeDepuis, que modifierDepot appelle (depot.mjs).
//
// POURQUOI UNE TABLE DE GARDE. D1 exécute un db.batch() en une transaction : si une
// instruction lève, tout le lot est annulé. Mais un UPDATE ou un DELETE qui ne touche
// aucune ligne ne lève rien : le reste du lot passerait. Le lot commence donc par des
// gardes, une par paquet de lignes :
//
//   INSERT INTO garde (conflit) SELECT 1 WHERE (SELECT COUNT(*) FROM annonces
//     WHERE (slug, version) IN (VALUES (?, ?), …)) <> ?
//
// Quand toutes les lignes attendues sont là, avec leur version, le SELECT ne rend
// rien et rien n'est inséré. Sinon la ligne insérée viole la contrainte
// `conflit_de_version` : SQLite lève « CHECK constraint failed: conflit_de_version »,
// D1 annule le lot, et ecrireD1 rend {ok: false, conflit: true}. La garde ne dépend
// que du SQL de SQLite (ni changes(), ni ordre d'exécution propre au faux D1), et
// la table reste vide : rien à nettoyer. Une annonce ajoutée a sa garde inverse (le
// slug ne doit pas exister). Les UPDATE et DELETE portent en plus leur `WHERE version = ?`.
//
// LES RANGS. Une table dont l'écriture ajoute, retire ou déplace des lignes a en plus
// une garde placée APRÈS ses écritures, dans le même lot : les rangs doivent y former
// exactement 0..n-1 (gardeRangs). Une autre annonce ajoutée ou retirée entre-temps ne
// fait donc échouer une écriture que si les rangs se chevauchent ou se trouent (deux
// ajouts en fin de liste, un ajout en fin après une suppression) ; modifierDepot
// rejoue alors depuis l'état neuf. Un D1 exécute les instructions d'un lot dans
// l'ordre, en une transaction : la garde voit les écritures qui la précèdent.
//
// LES VERSIONS. etat.version avance d'un cran à chaque écriture réussie, et ne
// resservira jamais. Une ligne écrite (ou chargée par chargerD1) prend ce nouveau numéro : une annonce retirée
// puis remise ne retrouve donc jamais une version qu'un état ancien aurait lue.
// Un changement de rang seul (une annonce ajoutée en tête décale les autres) ne
// change pas la version de la ligne et ne va pas au journal ; il vérifie en plus
// l'ancien rang, pour ne pas écraser un décalage fait entre-temps.

const MAX = 100; // paramètres par instruction, la limite de D1
/** Le reste du fichier des annonces (courtiers, facettes) dans `documents` ; le fichier des annonces le nomme ainsi
 *  dans ses conflits et ses changements (gestion/serveur.mjs). */
export const RESTE = "objets:reste";
const TABLES = ["annonces", "masquees"];
const NOUVELLE = "(SELECT CAST(valeur AS INTEGER) + 1 FROM etat WHERE cle = 'version')";
const AVANCER = "UPDATE etat SET valeur = CAST(CAST(valeur AS INTEGER) + 1 AS TEXT) WHERE cle = 'version' RETURNING valeur";

const paquets = (liste, taille) => {
  const r = [];
  for (let i = 0; i < liste.length; i += taille) r.push(liste.slice(i, i + taille));
  return r;
};
const n_uplets = (n, k) => Array.from({ length: n }, () => "(" + Array(k).fill("?").join(", ") + ")").join(", ");

/** Les gardes d'une table : les n-uplets (clé, version[, rang]) doivent tous exister tels quels. */
function gardesPresents(db, table, colonnes, lignes) {
  const k = colonnes.length;
  return paquets(lignes, Math.floor((MAX - 1) / k)).map((p) =>
    db
      .prepare(`INSERT INTO garde (conflit) SELECT 1 WHERE (SELECT COUNT(*) FROM ${table} WHERE (${colonnes.join(", ")}) IN (VALUES ${n_uplets(p.length, k)})) <> ?`)
      .bind(...p.flat(), p.length),
  );
}

/** La garde des rangs, à placer après les écritures de la table : ses rangs forment exactement 0..n-1. */
function gardeRangs(db, table) {
  return db.prepare(
    `INSERT INTO garde (conflit) SELECT 1 FROM (SELECT COUNT(*) n, COUNT(DISTINCT rang) d, MIN(rang) bas, MAX(rang) haut FROM ${table}) WHERE d <> n OR (n > 0 AND (bas <> 0 OR haut <> n - 1))`,
  );
}

/** Les gardes d'une insertion : aucune des clés ne doit exister. */
function gardesAbsents(db, table, cle, cles) {
  return paquets(cles, MAX - 1).map((p) =>
    db.prepare(`INSERT INTO garde (conflit) SELECT 1 WHERE (SELECT COUNT(*) FROM ${table} WHERE ${cle} IN (${p.map(() => "?").join(", ")})) <> 0`).bind(...p),
  );
}

// D1 peut ranger le message de SQLite dans la cause de l'erreur qu'il lève.
const estConflit = (e) => [e?.message ?? e, e?.cause?.message].some((m) => String(m ?? "").includes("conflit_de_version"));

/**
 * Vide les annonces, les biens masqués et les documents, et y range les textes : le
 * fichier des annonces découpé (son reste sous « objets:reste »), les autres chemins
 * tels quels dans `documents`. etat.version avance d'un cran pour qu'aucun numéro déjà
 * servi ne revienne ; les annonces et biens masqués prennent ce nouveau numéro (un jeton
 * lu avant l'import ne passe plus sur elles), les documents la version 1. Le journal est
 * gardé. Sert à l'import et aux tests.
 */
export async function chargerD1(db, textes, sites) {
  const quand = Date.now();
  const lot = ["annonces", "masquees", "documents"].map((t) => db.prepare(`DELETE FROM ${t}`));
  let compte = 0;
  for (const [chemin, texte] of Object.entries(textes)) {
    if (chemin !== CHEMIN_DONNEES) {
      lot.push(db.prepare("INSERT INTO documents (chemin, texte, version) VALUES (?, ?, 1)").bind(chemin, texte));
      continue;
    }
    const d = decouper(texte, sites);
    for (const table of TABLES) {
      for (const l of d[table]) {
        lot.push(db.prepare(`INSERT INTO ${table} (slug, donnee, resume, site, rang, version, modifie) VALUES (?, ?, ?, ?, ?, ${NOUVELLE}, ?)`).bind(l.slug, l.donnee, l.resume, l.site, l.rang, quand));
      }
    }
    lot.push(db.prepare("INSERT INTO documents (chemin, texte, version) VALUES (?, ?, 1)").bind(RESTE, d.reste));
    compte = d.annonces.length;
  }
  lot.push(db.prepare(AVANCER));
  await db.batch(lot);
  return { annonces: compte };
}

/**
 * Lit des chemins dans un seul db.batch() de SELECT : un état cohérent.
 *
 * Rend {tete, shas, textes, versions} :
 *   tete      "d" + etat.version, comme le sha du fichier des annonces
 *   shas      par chemin ; un autre fichier : "d" + la version de son document
 *   textes    par chemin ; le fichier des annonces rassemblé à l'octet près
 *   versions  {annonces: {slug: version}, masquees: {slug: version},
 *              rangs: {annonces: {slug: rang}, masquees: {slug: rang}},
 *              documents: {chemin: version}} ; documents porte « objets:reste »
 *              quand le fichier des annonces est lu. ecrireD1 y prend ses conditions.
 */
export async function lireD1(db, chemins) {
  const donnees = chemins.includes(CHEMIN_DONNEES);
  const docs = chemins.filter((c) => c !== CHEMIN_DONNEES).concat(donnees ? [RESTE] : []);
  const lot = [db.prepare("SELECT valeur FROM etat WHERE cle = 'version'")];
  if (donnees) for (const t of TABLES) lot.push(db.prepare(`SELECT slug, donnee, rang, version FROM ${t} ORDER BY rang`));
  for (const p of paquets(docs, MAX)) lot.push(db.prepare(`SELECT chemin, texte, version FROM documents WHERE chemin IN (${p.map(() => "?").join(", ")})`).bind(...p));
  const r = await db.batch(lot);

  const tete = "d" + (r[0].results[0]?.valeur ?? "0");
  const versions = { annonces: {}, masquees: {}, rangs: { annonces: {}, masquees: {} }, documents: {} };
  const lus = {};
  for (const res of r.slice(donnees ? 3 : 1)) for (const l of res.results) lus[l.chemin] = l;
  const shas = {};
  const textes = {};
  for (const chemin of chemins) {
    if (chemin === CHEMIN_DONNEES) continue;
    if (!lus[chemin]) throw new Error(`${chemin} absent de la base`);
    shas[chemin] = "d" + lus[chemin].version;
    textes[chemin] = lus[chemin].texte;
    versions.documents[chemin] = lus[chemin].version;
  }
  if (donnees) {
    if (!lus[RESTE]) throw new Error(`${CHEMIN_DONNEES} absent de la base`);
    const parties = { reste: lus[RESTE].texte };
    TABLES.forEach((t, i) => {
      parties[t] = r[1 + i].results.map((l) => l.donnee);
      for (const l of r[1 + i].results) {
        versions[t][l.slug] = l.version;
        versions.rangs[t][l.slug] = l.rang;
      }
    });
    versions.documents[RESTE] = lus[RESTE].version;
    shas[CHEMIN_DONNEES] = tete;
    textes[CHEMIN_DONNEES] = assembler(parties);
  }
  return { tete, shas, textes, versions };
}

/**
 * Écrit en un seul db.batch() ce qui a changé depuis `etat` (ce que lireD1 a rendu) :
 * les annonces et biens masqués changés, ajoutés, retirés ou déplacés, leurs rangs,
 * les documents changés, le journal, et etat.version + 1.
 *
 * Le journal a une ligne par annonce changée, ajoutée, retirée ou déplacée (avant et
 * après : les textes `donnee`, null s'il n'y en a pas ; l'auteur en JSON). Une
 * écriture qui ne touche aucune annonce (un document, ou des rangs seuls) laisse une
 * ligne sans slug, sans avant ni après : chaque écriture réussie a sa trace.
 *
 * Rend {ok: true, shas} (shas : chaque chemin de `fichiers`), {ok: true, shas} sans rien
 * écrire quand rien n'a changé, ou {ok: false, conflit: true} quand une ligne a bougé
 * depuis la lecture : alors rien n'est écrit. Toute autre erreur remonte telle quelle.
 */
export async function ecrireD1(db, { etat, fichiers, message, auteur, sites, quand }) {
  const lot = [];
  const gardes = [];
  const rangsApres = [];
  const journal = [];
  const ecrits = new Set();

  if (CHEMIN_DONNEES in fichiers) {
    const ancien = etat.textes?.[CHEMIN_DONNEES];
    if (ancien == null) throw new Error(`${CHEMIN_DONNEES} n'a pas été lu`);
    const texte = fichiers[CHEMIN_DONNEES];
    const neuf = decouper(texte, sites);
    // Sans rien perdre : un texte que les lignes ne rendraient pas à l'identique est refusé.
    const rendu = assembler({ annonces: neuf.annonces.map((l) => l.donnee), masquees: neuf.masquees.map((l) => l.donnee), reste: neuf.reste });
    if (rendu !== texte) throw new Error(`${CHEMIN_DONNEES} : le texte n'est pas celui que versJson écrit`);
    const vieux = decouper(ancien, sites);

    const parSlug = (lignes) => new Map(lignes.map((l) => [l.slug, l]));
    const avant = { annonces: parSlug(vieux.annonces), masquees: parSlug(vieux.masquees) };
    const apres = { annonces: parSlug(neuf.annonces), masquees: parSlug(neuf.masquees) };
    const touches = new Set();

    for (const t of TABLES) {
      const v = etat.versions[t];
      const rangLu = etat.versions.rangs[t];
      const presents = [];
      const presentsRang = [];
      const absents = [];
      const rangs = [];
      for (const slug of avant[t].keys()) {
        if (!apres[t].has(slug)) {
          presents.push([slug, v[slug]]);
          lot.push(db.prepare(`DELETE FROM ${t} WHERE slug = ? AND version = ?`).bind(slug, v[slug]));
          touches.add(slug);
        }
      }
      for (const [slug, n] of apres[t]) {
        const l = avant[t].get(slug);
        if (!l) {
          absents.push(slug);
          lot.push(db.prepare(`INSERT INTO ${t} (slug, donnee, resume, site, rang, version, modifie) VALUES (?, ?, ?, ?, ?, ${NOUVELLE}, ?)`).bind(slug, n.donnee, n.resume, n.site, n.rang, quand));
          touches.add(slug);
          continue;
        }
        const autreRang = n.rang !== l.rang;
        if (n.donnee !== l.donnee) {
          if (autreRang) presentsRang.push([slug, v[slug], rangLu[slug]]);
          else presents.push([slug, v[slug]]);
          lot.push(
            db
              // Le rang ne s'écrit que s'il change, sous la garde du triplet : sinon un
              // décalage fait entre-temps par une autre écriture serait écrasé.
              .prepare(`UPDATE ${t} SET donnee = ?, resume = ?, site = ?, ${autreRang ? "rang = ?, " : ""}version = ${NOUVELLE}, modifie = ? WHERE slug = ? AND version = ?${autreRang ? " AND rang = ?" : ""}`)
              .bind(n.donnee, n.resume, n.site, ...(autreRang ? [n.rang] : []), quand, slug, v[slug], ...(autreRang ? [rangLu[slug]] : [])),
          );
          touches.add(slug);
        } else if (autreRang) {
          presentsRang.push([slug, v[slug], rangLu[slug]]);
          rangs.push([slug, n.rang, v[slug], rangLu[slug]]);
        }
      }
      // Les rangs seuls, par paquets : ni version nouvelle, ni journal.
      for (const p of paquets(rangs, Math.floor(MAX / 4))) {
        lot.push(
          db
            .prepare(`UPDATE ${t} SET rang = v.column2 FROM (VALUES ${n_uplets(p.length, 4)}) AS v WHERE ${t}.slug = v.column1 AND ${t}.version = v.column3 AND ${t}.rang = v.column4`)
            .bind(...p.flat()),
        );
      }
      gardes.push(...gardesPresents(db, t, ["slug", "version"], presents));
      gardes.push(...gardesPresents(db, t, ["slug", "version", "rang"], presentsRang));
      gardes.push(...gardesAbsents(db, t, "slug", absents));
      // Une ligne ajoutée, retirée ou déplacée : après les écritures, les rangs doivent former
      // 0..n-1 (voir LES RANGS). Sinon, conflit, que modifierDepot rejoue depuis l'état neuf.
      if (absents.length || presentsRang.length || [...avant[t].keys()].some((slug) => !apres[t].has(slug))) {
        rangsApres.push(gardeRangs(db, t));
      }
    }
    for (const slug of touches) {
      const a = avant.annonces.get(slug) ?? avant.masquees.get(slug);
      const n = apres.annonces.get(slug) ?? apres.masquees.get(slug);
      journal.push([slug, a?.donnee ?? null, n?.donnee ?? null]);
    }
    if (neuf.reste !== vieux.reste) ecrireDocument(RESTE, neuf.reste);
    if (lot.length) ecrits.add(CHEMIN_DONNEES);
  }

  function ecrireDocument(chemin, texte) {
    const v = etat.versions.documents[chemin];
    if (v == null) {
      gardes.push(...gardesAbsents(db, "documents", "chemin", [chemin]));
      lot.push(db.prepare(`INSERT INTO documents (chemin, texte, version) VALUES (?, ?, ${NOUVELLE})`).bind(chemin, texte));
    } else {
      gardes.push(...gardesPresents(db, "documents", ["chemin", "version"], [[chemin, v]]));
      lot.push(db.prepare(`UPDATE documents SET texte = ?, version = ${NOUVELLE} WHERE chemin = ? AND version = ?`).bind(texte, chemin, v));
    }
    ecrits.add(chemin);
  }
  for (const [chemin, texte] of Object.entries(fichiers)) {
    if (chemin === CHEMIN_DONNEES) continue;
    if (etat.textes?.[chemin] === texte) continue;
    ecrireDocument(chemin, texte);
  }

  const shasDe = (version) =>
    Object.fromEntries(Object.keys(fichiers).map((c) => [c, ecrits.has(c) || (c === CHEMIN_DONNEES && version) ? "d" + version : etat.shas?.[c]]));
  if (lot.length === 0) {
    const inchange = shasDe(null);
    if (CHEMIN_DONNEES in fichiers) inchange[CHEMIN_DONNEES] = etat.shas?.[CHEMIN_DONNEES] ?? etat.tete;
    return { ok: true, shas: inchange };
  }

  lot.push(...rangsApres);
  if (journal.length === 0) journal.push([null, null, null]);
  const qui = JSON.stringify(auteur ?? null);
  for (const [slug, a, n] of journal) {
    lot.push(db.prepare("INSERT INTO journal (quand, auteur, message, slug, avant, apres) VALUES (?, ?, ?, ?, ?, ?)").bind(quand, qui, message, slug, a, n));
  }
  lot.push(db.prepare(AVANCER));

  let r;
  try {
    r = await db.batch([...gardes, ...lot]);
  } catch (e) {
    if (estConflit(e)) return { ok: false, conflit: true };
    throw e;
  }
  return { ok: true, shas: shasDe(r[r.length - 1].results[0].valeur) };
}

/** La version que porte un jeton « d<n> » (le sha de la donnée en D1), ou null s'il n'en est pas un. */
export function versionDuJeton(jeton) {
  const m = /^d(\d+)$/.exec(String(jeton ?? ""));
  return m ? Number(m[1]) : null;
}

/**
 * Vrai quand une annonce ou un bien masqué que l'écriture touche (changé, ajouté, retiré ou
 * déplacé entre `etat`, ce que lireD1 a rendu, et `fichiers`) a changé après la version
 * `depuis` : sa ligne dans `etat` porte une version plus grande. Un slug absent de `etat`
 * (une annonce ajoutée) n'a rien à comparer : deux ajouts du même slug restent un conflit
 * par la garde d'insertion d'ecrireD1. Le reste du fichier (courtiers, facettes) et les
 * documents ne comptent pas ici : ecrireD1 les garde par leur version à la lecture.
 */
export function aChangeDepuis(etat, fichiers, depuis, sites) {
  if (depuis > Number(String(etat.tete).slice(1))) return true;
  return conflitsDepuis(etat, fichiers, depuis, sites).length > 0;
}

/**
 * Les slugs que juge aChangeDepuis : ceux des annonces et biens masqués que l'écriture touche et qui ont changé après
 * `depuis`, dans l'ordre du fichier lu. Avec `reste`, le reste du fichier compte comme une annonce de plus, sous le nom
 * RESTE, d'après sa version dans `documents` : le fichier des annonces le juge ainsi (gestion/serveur.mjs, décision
 * 15.8), la gestion non, qui rejoue ses changements du reste sur l'état neuf. Un `depuis` plus grand que la version de
 * la base met en conflit tout ce que l'écriture touche.
 */
export function conflitsDepuis(etat, fichiers, depuis, sites, { reste = false } = {}) {
  if (!(CHEMIN_DONNEES in fichiers)) return [];
  const futur = depuis > Number(String(etat.tete).slice(1));
  const apresDepuis = (version) => futur || version > depuis;
  const vieux = decouper(etat.textes[CHEMIN_DONNEES], sites);
  const neuf = decouper(fichiers[CHEMIN_DONNEES], sites);
  const parSlug = (lignes) => new Map(lignes.map((l) => [l.slug, l.donnee]));
  const slugs = [];
  for (const t of TABLES) {
    const avant = parSlug(vieux[t]);
    const apres = parSlug(neuf[t]);
    for (const [slug, donnee] of avant) {
      if (apres.get(slug) !== donnee && apresDepuis(etat.versions[t][slug])) slugs.push(slug);
    }
  }
  if (reste && neuf.reste !== vieux.reste && apresDepuis(etat.versions.documents[RESTE])) slugs.push(RESTE);
  return slugs;
}
