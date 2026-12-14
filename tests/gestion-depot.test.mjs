// La lecture de la donnée dans le dépôt (gestion/depot.mjs) : un blob lu une fois ne se télécharge plus.
//
// Ce qui compte : le PDF d'une annonce lisait le fichier des annonces (2,7 Mo) trois fois de suite, 3 à 5 s chacune
// (14.12.2026). Un blob se garde par son sha ; un fichier changé a un autre sha et se relit.
//
// Usage : node tests/gestion-depot.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const { lire, CHEMIN_DONNEES } = await import(pathToFileURL(path.join(ICI, "..", "templates", "myproperties", "gestion", "depot.mjs")));

let reussis = 0, echoues = 0;
function cas(nom, ok) {
  if (ok) { reussis++; console.log(`  ok   ${nom}`); } else { echoues++; console.log(`  ÉCHEC ${nom}`); }
}

const fichiers = { [CHEMIN_DONNEES]: { sha: "b1", texte: '{"annonces":[]}' }, "config/autre.json": { sha: "b2", texte: "{}" } };
const appels = [];
const github = async (_config, methode, chemin) => {
  appels.push(chemin);
  if (chemin.startsWith("git/ref/")) return { ok: true, corps: { object: { sha: "c1" } } };
  if (chemin.startsWith("contents/config")) return { ok: true, corps: Object.entries(fichiers).map(([p, f]) => ({ path: p, sha: f.sha })) };
  const f = Object.values(fichiers).find((x) => chemin === `git/blobs/${x.sha}`);
  return f ? { ok: true, corps: { content: Buffer.from(f.texte).toString("base64") } } : { ok: false, status: 404 };
};
const config = { branche: "main" };
const blobsLus = () => appels.filter((c) => c.startsWith("git/blobs/")).length;

console.log("La lecture du dépôt (gestion/depot.mjs)");
const a = await lire(config, github);
const b = await lire(config, github);
cas("deux lectures du même fichier : un seul téléchargement du blob", blobsLus() === 1);
cas("le même texte et le même sha les deux fois", a.textes[CHEMIN_DONNEES] === '{"annonces":[]}' && b.textes[CHEMIN_DONNEES] === a.textes[CHEMIN_DONNEES] && b.shas[CHEMIN_DONNEES] === "b1");
cas("la tête et le dossier config/ se redemandent à chaque lecture", appels.filter((c) => c.startsWith("git/ref/")).length === 2 && appels.filter((c) => c.startsWith("contents/config")).length === 2);

fichiers[CHEMIN_DONNEES] = { sha: "b3", texte: '{"annonces":[1]}' };
const c = await lire(config, github);
cas("un fichier changé (autre sha) se relit, avec son nouveau texte", blobsLus() === 2 && c.textes[CHEMIN_DONNEES] === '{"annonces":[1]}' && c.shas[CHEMIN_DONNEES] === "b3");

await lire(config, github, [CHEMIN_DONNEES, "config/autre.json"]);
cas("deux fichiers demandés : seul celui qui n'a pas encore été lu se télécharge", blobsLus() === 3);

console.log(`\n${reussis} réussis, ${echoues} échoués`);
if (echoues) process.exit(1);
