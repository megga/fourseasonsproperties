// Les partenaires de Greg (vocal du 09.12.2026) : ceux avec qui il travaille, dans un carnet à part des clients. Un
// partenaire n'est pas une recherche : ni critères, ni correspondance, ni envois. Prénom, nom, e-mail, téléphone,
// société et des notes.
//
// Des données personnelles : jamais dans le dépôt ni dans config/ (publié avec le site). Rangés dans la base des
// recherches, Cloudflare D1 « fsp-recherches » (liaison RECHERCHES), table « partenaires », à côté des recherches
// (gestion/recherches-d1.mjs) : la table se crée au premier appel, et une colonne ajoutée plus tard s'ajoute une fois à
// une base qui ne l'a pas.
//
// Sans lien avec les « partenaires » de la vitrine (gestion/vitrine.mjs) ni avec ceux d'Alix.
//
// Importé par gestion/actions.mjs, jamais servi. L'application seulement (cookie) : Alix (clé) reçoit 403. Mêmes droits
// que les recherches : un courtier voit ses partenaires, un admin tous.
//
//   GET    /api/gestion/partenaires          les partenaires visibles, le dernier ajouté d'abord
//   POST   /api/gestion/partenaires          {prenom, nom, email, telephone, societe, notes} → un partenaire
//   PUT    /api/gestion/partenaires/<id>     les champs donnés remplacent les anciens
//   DELETE /api/gestion/partenaires/<id>

import { json } from "./serveur.mjs";

const MAX_PARTENAIRES = 500; // par courtier

// Les champs, leur longueur au plus, et leur colonne (la même).
const CHAMPS = [["prenom", 80], ["nom", 120], ["email", 120], ["telephone", 40], ["societe", 160], ["notes", 2000]];

const TABLES = [
  `CREATE TABLE IF NOT EXISTS partenaires (
    id TEXT PRIMARY KEY, courtier TEXT NOT NULL, cree TEXT NOT NULL, modifie TEXT NOT NULL,
    prenom TEXT NOT NULL DEFAULT '', nom TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
    telephone TEXT NOT NULL DEFAULT '', societe TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '')`,
  "CREATE INDEX IF NOT EXISTS partenaires_courtier ON partenaires (courtier, cree)",
];
// Une colonne qui manque à une table créée avant elle s'ajoute une fois (comme gestion/recherches-d1.mjs).
const AJOUTS = CHAMPS.map(([c]) => [c, "TEXT NOT NULL DEFAULT ''"]);

// La table est faite, dans cet isolat. oublierBasePartenaires : pour les tests.
let prete = false;
export const oublierBasePartenaires = () => { prete = false; };

/** La base, prête : la table et ses colonnes. 503 sans la liaison RECHERCHES. */
export async function basePartenaires(env) {
  const db = env.RECHERCHES;
  if (!db) throw Object.assign(new Error("La base des partenaires n'est pas branchée."), { statut: 503 });
  if (prete) return db;
  await db.batch(TABLES.map((t) => db.prepare(t)));
  const { results: cols } = await db.prepare("PRAGMA table_info(partenaires)").all();
  // Une par une : deux requêtes en même temps peuvent l'ajouter, la seconde trouve la colonne déjà là.
  for (const [c, t] of AJOUTS.filter(([c]) => !cols.some((x) => x.name === c))) {
    try { await db.prepare(`ALTER TABLE partenaires ADD COLUMN ${c} ${t}`).run(); }
    catch (e) { if (!/duplicate column/i.test(String(e?.message || e))) throw e; }
  }
  prete = true;
  return db;
}

// ─── Validation ─────────────────────────────────────────────────

const ligne = (v, max) => String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Un partenaire à partir de l'ancien (ou rien) et des champs reçus. Erreurs en français. */
export function partenaire(avant, corps, session) {
  const p = avant ? { ...avant } : { id: nouvelId(), courtier: session.courtier, cree: new Date().toISOString() };
  for (const [k, max] of CHAMPS) {
    if (avant && !(k in corps)) continue;
    p[k] = k === "notes" ? String(corps[k] ?? "").trim().slice(0, max) : ligne(corps[k], max);
  }
  p.email = p.email.toLowerCase();
  const erreurs = [];
  if (!p.nom && !p.societe) erreurs.push("Il faut le nom ou la société du partenaire.");
  if (p.email && !EMAIL.test(p.email)) erreurs.push("L'adresse e-mail n'est pas valide.");
  p.modifie = new Date().toISOString();
  return { p, erreurs };
}

const nouvelId = () => "p" + Array.from(crypto.getRandomValues(new Uint8Array(5)), (o) => o.toString(16).padStart(2, "0")).join("");
const visible = (session, p) => session.role === "admin" || p.courtier === session.courtier;
const sortie = (l) => ({ id: l.id, courtier: l.courtier, cree: l.cree, modifie: l.modifie, ...Object.fromEntries(CHAMPS.map(([k]) => [k, l[k] ?? ""])) });

// ─── Les routes ─────────────────────────────────────────────────

export function relevantDesPartenaires(route) {
  return route === "/partenaires" || route.startsWith("/partenaires/");
}

export async function partenairesRoute(request, env, route, session) {
  try {
    return await routes(request, env, route, session);
  } catch (e) {
    if (e.statut) return json({ erreur: e.message }, e.statut);
    throw e;
  }
}

async function routes(request, env, route, session) {
  // Alix ne gère pas ce carnet (relecture du 09.12.2026) : la gestion seulement.
  if (session.via === "alix") return json({ erreur: "Réservé à la gestion." }, 403);
  const methode = request.method;
  const corpsJson = async () => {
    const corps = await request.json().catch(() => null);
    if (!corps || typeof corps !== "object" || Array.isArray(corps)) throw Object.assign(new Error("Requête illisible."), { statut: 400 });
    return corps;
  };
  const lireUn = async (db, id) => { const l = await db.prepare("SELECT * FROM partenaires WHERE id = ?").bind(id).first(); return l ? sortie(l) : null; };

  if (route === "/partenaires" && methode === "GET") {
    const db = await basePartenaires(env);
    const q = session.role === "admin"
      ? db.prepare("SELECT * FROM partenaires ORDER BY cree DESC, rowid DESC")
      : db.prepare("SELECT * FROM partenaires WHERE courtier = ? ORDER BY cree DESC, rowid DESC").bind(session.courtier);
    return json({ partenaires: (await q.all()).results.map(sortie) });
  }

  if (route === "/partenaires" && methode === "POST") {
    const { p, erreurs } = partenaire(null, await corpsJson(), session);
    if (erreurs.length) return json({ erreur: erreurs.join(" ") }, 400);
    const db = await basePartenaires(env);
    const { n } = await db.prepare("SELECT COUNT(*) AS n FROM partenaires WHERE courtier = ?").bind(session.courtier).first();
    if (n >= MAX_PARTENAIRES) return json({ erreur: `${MAX_PARTENAIRES} partenaires au plus : supprimez-en.` }, 400);
    const cols = ["id", "courtier", "cree", "modifie", ...CHAMPS.map(([k]) => k)];
    await db.prepare(`INSERT INTO partenaires (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})`).bind(...cols.map((k) => p[k])).run();
    return json({ partenaire: await lireUn(db, p.id) }, 201);
  }

  const parId = /^\/partenaires\/(p[0-9a-f]{10})$/.exec(route);
  if (parId) {
    const id = parId[1];
    const db = await basePartenaires(env);
    const avant = await lireUn(db, id);
    if (!avant || !visible(session, avant)) return json({ erreur: "Partenaire introuvable." }, 404);
    if (methode === "PUT") {
      const { p, erreurs } = partenaire(avant, await corpsJson(), session);
      if (erreurs.length) return json({ erreur: erreurs.join(" ") }, 400);
      await db.prepare(`UPDATE partenaires SET modifie = ?, ${CHAMPS.map(([k]) => `${k} = ?`).join(", ")} WHERE id = ?`)
        .bind(p.modifie, ...CHAMPS.map(([k]) => p[k]), id).run();
      return json({ partenaire: await lireUn(db, id) });
    }
    if (methode === "DELETE") {
      await db.prepare("DELETE FROM partenaires WHERE id = ?").bind(id).run();
      return json({ supprime: id });
    }
  }
  return json({ erreur: "Introuvable." }, 404);
}
