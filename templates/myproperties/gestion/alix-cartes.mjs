// Les cartes rangées avec un message d'Alix (plan du 18.12.2026, lot 5, décisions 6 et 10) : ce que le socle ne garde pas
// au fil et que GET /alix/conversation rend sous le message, comme les actions (alix_actions) et les pièces.
//   liste    les biens d'une réponse (`liste` du tour, venue de montrer_biens), dans leur ordre, 25 au plus
//   cartes   la carte du client d'une trace écrite par la gestion (« … est à relancer aujourd’hui. », alix-traiter.mjs)
// Seuls les identifiants sont rangés (slug, id de recherche) : la carte se complète à la lecture, avec les droits de la
// session (gestion/alix.mjs, completerCartes), et une carte devenue inconnue tombe.
//
// LA TABLE. alix_cartes, dans la base des recherches (liaison RECHERCHES) comme alix_actions, créée au premier appel.
// Une ligne par compte, message et genre ; une seconde écriture (un tour relu) remplace la première.
//
// Importé par gestion/alix.mjs et gestion/alix-traiter.mjs, jamais servi.

const TABLES = [
  `CREATE TABLE IF NOT EXISTS alix_cartes (
    compte TEXT NOT NULL,
    message TEXT NOT NULL,
    genre TEXT NOT NULL CHECK (genre IN ('liste', 'cartes')),
    refs TEXT NOT NULL,
    quand INTEGER NOT NULL,
    PRIMARY KEY (compte, message, genre)
  ) STRICT`,
];

let prete = false;
export const oublierBaseCartes = () => { prete = false; };

async function baseCartes(env) {
  const db = env?.RECHERCHES;
  if (!db) throw Object.assign(new Error("La base des cartes n'est pas branchée."), { statut: 503 });
  if (prete) return db;
  await db.batch(TABLES.map((t) => db.prepare(t)));
  prete = true;
  return db;
}

/** Range sous le message les cartes d'un genre : [{genre: "bien"|"client", ref}]. Lève sur une panne de la base. */
export async function rangerCartes(env, compte, message, genre, refs) {
  const db = await baseCartes(env);
  await db.prepare(`INSERT INTO alix_cartes (compte, message, genre, refs, quand) VALUES (?, ?, ?, ?, ?)
    ON CONFLICT (compte, message, genre) DO UPDATE SET refs = excluded.refs, quand = excluded.quand`)
    .bind(compte, String(message), genre, JSON.stringify(refs), Date.now()).run();
}

/** Les cartes rangées sous ces messages : Map message → {liste?, cartes?}, chacune [{genre, ref}]. */
export async function cartesDesMessages(env, compte, ids) {
  const uniques = [...new Set(ids.filter((x) => x !== null && x !== undefined && x !== "").map(String))];
  const parMessage = new Map();
  if (!uniques.length) return parMessage;
  const db = await baseCartes(env);
  // D1 borne une requête à 100 paramètres : par paquets.
  for (let i = 0; i < uniques.length; i += 90) {
    const paquet = uniques.slice(i, i + 90);
    const { results } = await db.prepare(`SELECT message, genre, refs FROM alix_cartes WHERE compte = ? AND message IN (${paquet.map(() => "?").join(", ")})`)
      .bind(compte, ...paquet).all();
    for (const l of results) {
      let refs = [];
      try { refs = JSON.parse(l.refs); } catch {}
      parMessage.set(l.message, { ...(parMessage.get(l.message) || {}), [l.genre]: Array.isArray(refs) ? refs : [] });
    }
  }
  return parMessage;
}
