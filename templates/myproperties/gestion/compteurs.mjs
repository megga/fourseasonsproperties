// Les compteurs des accès nominatifs (gestion/personnes.mjs) : les essais, les avis de connexion et les entrées de
// chaque personne. Hors de R2, qui n'accepte qu'une écriture par seconde sur un même objet (429, code 10058) : deux
// entrées dans la même seconde en perdraient une, et un tiers à deux requêtes par seconde fermerait l'entrée par
// identifiant.
//
// Dans D1, par la liaison COMPTEURS (la même base sur les trois projets Pages, à régler : docs/myproperties/contexte.md
// §6) : une ligne par compteur, mise à jour en une requête (INSERT … ON CONFLICT … RETURNING), sans lecture avant.
// Deux essais au même instant ne passent jamais sous le plafond.
//
// Sans la liaison, ou si D1 ne répond pas : un repli en mémoire, propre à chaque isolat du Worker. Il compte moins bien
// (un isolat ne voit pas les autres), mais ne ferme jamais la porte à tout le monde. Chaque repli est noté dans les
// journaux.
//
// Importé par gestion/personnes.mjs, jamais servi.

// Exportées pour scripts/nouveau-client.mjs, qui les applique à la base des compteurs à l'ouverture du client.
export const TABLES = [
  `CREATE TABLE IF NOT EXISTS acces_compteurs (cle TEXT PRIMARY KEY, debut INTEGER NOT NULL, n INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS acces_connexions (id TEXT NOT NULL, t INTEGER NOT NULL, site TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS acces_connexions_id ON acces_connexions (id, t)`,
];
// Un compteur dont la fenêtre est passée repart de 1 ; les lignes passées depuis un jour s'effacent au fil des essais.
const AJOUTER = `INSERT INTO acces_compteurs (cle, debut, n) VALUES (?1, ?2, 1)
  ON CONFLICT(cle) DO UPDATE SET
    n = CASE WHEN acces_compteurs.debut + ?3 <= ?2 THEN 1 ELSE acces_compteurs.n + 1 END,
    debut = CASE WHEN acces_compteurs.debut + ?3 <= ?2 THEN ?2 ELSE acces_compteurs.debut END
  RETURNING n`;
const RETIRER = `UPDATE acces_compteurs SET n = MAX(n - 1, 0) WHERE cle = ?1 AND debut + ?3 > ?2`;
const LIRE = `SELECT n FROM acces_compteurs WHERE cle = ?1 AND debut + ?3 > ?2`;
const MENAGE = `DELETE FROM acces_compteurs WHERE debut < ?1`;
const MAX_MEMOIRE = 5000;

const maintenant = () => Math.floor(Date.now() / 1000);
let prete = null;
let ditSansLiaison = false;
const memoire = new Map();

/** Pour les tests : oublier la mémoire de l'isolat et la base prête. */
export function oublierCompteurs() {
  prete = null;
  memoire.clear();
}

async function base(env) {
  const db = env.COMPTEURS;
  if (!db) return null;
  if (prete !== db) {
    await db.batch(TABLES.map((t) => db.prepare(t)));
    prete = db;
  }
  return db;
}

function repli(raison) {
  console.error("compteurs des accès : repli en mémoire,", raison);
}

function memoireAjouter(cle, fenetre, t, pas) {
  const a = memoire.get(cle);
  const v = !a || a.debut + fenetre <= t ? { debut: t, n: 0 } : a;
  v.n = Math.max(0, v.n + pas);
  memoire.set(cle, v);
  if (memoire.size > MAX_MEMOIRE) {
    for (const [k, x] of memoire) if (x.debut + 86400 < t) memoire.delete(k);
    while (memoire.size > MAX_MEMOIRE) memoire.delete(memoire.keys().next().value);
  }
  return v.n;
}

/** Chaque compteur de `cles` gagne un, dans sa fenêtre de `fenetre` secondes ; rend leurs nouvelles valeurs, dans
 *  l'ordre. En une transaction dans D1. */
export async function ajouter(env, cles, fenetre) {
  const t = maintenant();
  try {
    const db = await base(env);
    if (db) {
      const r = await db.batch([...cles.map((c) => db.prepare(AJOUTER).bind(c, t, fenetre)), db.prepare(MENAGE).bind(t - 86400)]);
      return cles.map((_, i) => Number(r[i]?.results?.[0]?.n) || 0);
    }
    if (!ditSansLiaison) { ditSansLiaison = true; repli("pas de liaison COMPTEURS"); }
  } catch (e) {
    repli(e.message);
  }
  return cles.map((c) => memoireAjouter(c, fenetre, t, 1));
}

/** Chaque compteur de `cles` perd un (jamais sous zéro), s'il est encore dans sa fenêtre. */
export async function retirer(env, cles, fenetre) {
  const t = maintenant();
  try {
    const db = await base(env);
    if (db) {
      await db.batch(cles.map((c) => db.prepare(RETIRER).bind(c, t, fenetre)));
      return;
    }
  } catch (e) {
    repli(e.message);
  }
  for (const c of cles) if (memoire.has(c)) memoireAjouter(c, fenetre, t, -1);
}

/** La valeur d'un compteur dans sa fenêtre (0 s'il n'y en a pas). */
export async function lire(env, cle, fenetre) {
  const t = maintenant();
  try {
    const db = await base(env);
    if (db) return Number((await db.prepare(LIRE).bind(cle, t, fenetre).first())?.n) || 0;
  } catch (e) {
    repli(e.message);
  }
  const v = memoire.get(cle);
  return v && v.debut + fenetre > t ? v.n : 0;
}

// ─── Les entrées de chaque personne ─────────────────────────────

/** Les entrées tiennent-elles dans D1 ? Sinon gestion/personnes.mjs les garde dans R2, comme avant. */
export const connexionsEnBase = (env) => !!env.COMPTEURS;

/** Une entrée de plus. */
export async function noterConnexionBase(env, id, site, t = maintenant()) {
  const db = await base(env);
  await db.prepare("INSERT INTO acces_connexions (id, t, site) VALUES (?1, ?2, ?3)").bind(id, t, site).run();
}

/** Les entrées de chacun, sous la forme que la gestion connaît : { <id>: { n, premiere, derniere, sites, recentes } }
 *  (les 50 dernières). */
export async function connexionsBase(env, max = 50) {
  const db = await base(env);
  const toutes = {};
  const totaux = (await db.prepare("SELECT id, site, COUNT(*) AS n, MIN(t) AS premiere, MAX(t) AS derniere FROM acces_connexions GROUP BY id, site").all()).results || [];
  for (const r of totaux) {
    const c = toutes[r.id] || (toutes[r.id] = { n: 0, premiere: r.premiere, derniere: r.derniere, sites: {}, recentes: [] });
    c.n += Number(r.n);
    c.sites[r.site] = Number(r.n);
    c.premiere = Math.min(c.premiere, r.premiere);
    c.derniere = Math.max(c.derniere, r.derniere);
  }
  const recentes = (await db.prepare(`SELECT id, t, site FROM (SELECT id, t, site, ROW_NUMBER() OVER (PARTITION BY id ORDER BY t DESC) AS rang
    FROM acces_connexions) WHERE rang <= ?1 ORDER BY t ASC`).bind(max).all()).results || [];
  for (const r of recentes) toutes[r.id]?.recentes.push([r.t, r.site]);
  return toutes;
}

/** L'historique d'une personne effacé ; rend true s'il en restait. */
export async function effacerConnexionsBase(env, id) {
  const db = await base(env);
  const r = await db.prepare("DELETE FROM acces_connexions WHERE id = ?1").bind(id).run();
  return Number(r?.meta?.changes) > 0;
}
