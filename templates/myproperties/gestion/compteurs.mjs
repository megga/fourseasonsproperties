// Les compteurs des accès nominatifs (gestion/personnes.mjs : les essais, les avis de connexion et les entrées de
// chaque personne) et des autres essais de mot de passe (gestion/essais.mjs). Hors de R2, qui n'accepte qu'une écriture par seconde sur un même objet (429, code 10058) : deux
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
// Importé par gestion/personnes.mjs et gestion/essais.mjs, jamais servi.

// Exportées pour scripts/nouveau-client.mjs, qui les applique à la base des compteurs à l'ouverture du client.
export const TABLES = [
  `CREATE TABLE IF NOT EXISTS acces_compteurs (cle TEXT PRIMARY KEY, debut INTEGER NOT NULL, n INTEGER NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS acces_connexions (id TEXT NOT NULL, t INTEGER NOT NULL, site TEXT NOT NULL)`,
  `CREATE INDEX IF NOT EXISTS acces_connexions_id ON acces_connexions (id, t)`,
  // Le ménage des compteurs passés (MENAGE) se fait à chaque essai : par cet index, sans relire toute la table.
  `CREATE INDEX IF NOT EXISTS acces_compteurs_debut ON acces_compteurs (debut)`,
  // Les visites de chaque site (Julien, 21.12.2026) : une ligne par site et par jour (heure de Genève), « vues » les
  // pages servies ce jour-là (_worker.js, pageVue). Ni cookie, ni adresse, ni identifiant de visiteur.
  `CREATE TABLE IF NOT EXISTS visites_jour (site TEXT NOT NULL, jour TEXT NOT NULL, vues INTEGER NOT NULL, PRIMARY KEY (site, jour))`,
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
 *  l'ordre. En une transaction dans D1. `strict` : si la base liée ne répond pas, rend null au lieu de compter en
 *  mémoire (une porte qui se ferme plutôt que de s'ouvrir sans plafond commun). */
export async function ajouter(env, cles, fenetre, { strict = false } = {}) {
  const t = maintenant();
  try {
    const db = await base(env);
    if (db) {
      const r = await db.batch([...cles.map((c) => db.prepare(AJOUTER).bind(c, t, fenetre)), db.prepare(MENAGE).bind(t - 86400)]);
      return cles.map((_, i) => Number(r[i]?.results?.[0]?.n) || 0);
    }
    if (!ditSansLiaison) { ditSansLiaison = true; repli("pas de liaison COMPTEURS"); }
  } catch (e) {
    if (strict && env.COMPTEURS) {
      console.error("compteurs des accès : base injoignable, porte fermée,", e.message);
      return null;
    }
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

// ─── Les visites des sites ──────────────────────────────────────

// Les vues se cumulent en mémoire, par isolat, et s'écrivent au plus une fois toutes les ECRIRE_VUES_MS par site : une
// écriture D1 par page vue laisserait un client qui imite un navigateur épuiser le quota de la base, qui porte aussi
// les essais de mot de passe (acces_compteurs). Le cumul d'un isolat qui s'arrête avant d'écrire est perdu.
const VUES = `INSERT INTO visites_jour (site, jour, vues) VALUES (?1, ?2, ?3)
  ON CONFLICT(site, jour) DO UPDATE SET vues = visites_jour.vues + ?3`;
export const ECRIRE_VUES_MS = 30_000;
const JOUR_GENEVE = new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich", year: "numeric", month: "2-digit", day: "2-digit" });
// { <site>: { <jour>: vues } } pas encore écrites ; l'instant de la dernière écriture de chaque site.
const cumul = new Map();
const ecrites = new Map();

/** Le jour, à Genève, d'un instant en millisecondes : « 2026-12-21 ». */
export const jourDe = (ms = Date.now()) => JOUR_GENEVE.format(new Date(ms));

/** Le jour qui précède ou suit « 2026-12-21 » de `n` jours, sur le calendrier (sans heure ni fuseau). */
const decalerJour = (jour, n) => {
  const [a, m, j] = String(jour).split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, j + n)).toISOString().slice(0, 10);
};

/** Une page vue de plus sur ce site, aujourd'hui (heure de Genève), cumulée en mémoire. Rend la promesse de l'écriture
 *  du cumul de ce site (à passer à ctx.waitUntil) au premier appel de l'isolat, puis au premier appel après
 *  ECRIRE_VUES_MS ; null sinon. Sans la liaison COMPTEURS, rien. */
export function noterVue(env, site, ms = Date.now()) {
  if (!env.COMPTEURS) return null;
  const s = String(site);
  const jours = cumul.get(s) || {};
  const jour = jourDe(ms);
  jours[jour] = (jours[jour] || 0) + 1;
  cumul.set(s, jours);
  if (ms - (ecrites.get(s) ?? -Infinity) < ECRIRE_VUES_MS) return null;
  ecrites.set(s, ms);
  return ecrireVues(env, s);
}

/** Le cumul de ce site, écrit dans D1 en une fois (une ligne par jour). Une erreur est notée dans les journaux, jamais
 *  rendue : la page est déjà partie ; le cumul revient alors en mémoire, pour l'écriture suivante. */
async function ecrireVues(env, site) {
  const jours = cumul.get(site);
  cumul.delete(site);
  if (!jours) return;
  try {
    const db = await base(env);
    if (!db) return;
    await db.batch(Object.entries(jours).map(([jour, n]) => db.prepare(VUES).bind(site, jour, n)));
  } catch (e) {
    console.error("visites", e.message);
    const revenus = cumul.get(site) || {};
    for (const [jour, n] of Object.entries(jours)) revenus[jour] = (revenus[jour] || 0) + n;
    cumul.set(site, revenus);
  }
}

/** Pour les essais : écrire tout de suite le cumul de chaque site, et oublier les instants d'écriture. */
export async function viderVues(env) {
  ecrites.clear();
  await Promise.all([...cumul.keys()].map((s) => ecrireVues(env, s)));
}

/** Les vues des `jours` derniers jours, aujourd'hui compris, par site : { <site>: { <jour>: vues } } ; null sans la
 *  liaison COMPTEURS. Le premier jour se compte sur le calendrier de Genève, pas en heures : un changement d'heure
 *  dans la période ne le décale pas. */
export async function visitesBase(env, jours = 30, ms = Date.now()) {
  const db = await base(env);
  if (!db) return null;
  const depuis = decalerJour(jourDe(ms), -(jours - 1));
  const lignes = (await db.prepare("SELECT site, jour, vues FROM visites_jour WHERE jour >= ?1").bind(depuis).all()).results || [];
  const toutes = {};
  for (const r of lignes) (toutes[r.site] || (toutes[r.site] = {}))[r.jour] = Number(r.vues) || 0;
  return toutes;
}
