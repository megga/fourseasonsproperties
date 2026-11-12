// Donne une référence opaque à chaque bien qui n'en a pas
// (templates/myproperties/gestion/references.mjs), dans
// config/myproperties-objets.json. Les références existantes ne bougent pas.
//
// Rejoué, il ne change rien. La page publique d'un bien ne change pas non
// plus : la référence attribuée n'entre pas dans le tableau des détails.
//
// Usage : node scripts/myproperties-references.mjs [--verifier]
//   --verifier   n'écrit rien ; sort en erreur s'il manque une référence
//                ou si deux biens en partagent une.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const GESTION = path.join(RACINE, "templates", "myproperties", "gestion");
const { attribuerReferences, normaliserReference } = await import(pathToFileURL(path.join(GESTION, "references.mjs")));
const { versJson } = await import(pathToFileURL(path.join(GESTION, "depot.mjs")));

const fichier = path.join(RACINE, "config", "myproperties-objets.json");
const texte = fs.readFileSync(fichier, "utf8");
const donnees = JSON.parse(texte);
// La gestion réécrit ce fichier avec versJson : le script aussi, sans quoi
// le premier enregistrement suivant changerait toute la mise en forme.
if (versJson(donnees) !== texte) {
  console.error("config/myproperties-objets.json n'a pas la forme de la gestion : rien n'est écrit.");
  process.exit(1);
}

const tous = [...donnees.annonces, ...(donnees.masquees || [])];
const doublons = tous.map((a) => normaliserReference(a.reference)).filter((r, i, t) => r && t.indexOf(r) !== i);
if (doublons.length) {
  console.error(`Références en double : ${[...new Set(doublons)].join(", ")}`);
  process.exit(1);
}

if (process.argv.includes("--verifier")) {
  const sans = tous.filter((a) => !normaliserReference(a.reference));
  if (sans.length) {
    console.error(`${sans.length} bien(s) sans référence : node scripts/myproperties-references.mjs`);
    process.exit(1);
  }
  console.log(`${tous.length} biens, chacun sa référence.`);
} else {
  const n = attribuerReferences(donnees);
  if (n) fs.writeFileSync(fichier, versJson(donnees));
  console.log(n ? `${n} référence(s) attribuée(s).` : "Chaque bien a déjà sa référence.");
}
