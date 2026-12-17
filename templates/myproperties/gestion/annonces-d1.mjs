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
