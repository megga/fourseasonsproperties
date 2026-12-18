// Le formulaire « Nouvelle annonce » d'Alix (WhatsApp Flow) : fabriqué
// d'après les communes du site (lues dans la base D1 du client par scripts/lire-d1.mjs :
// wrangler connecté au compte, une lecture seule), puis publié chez Meta. Voir alix/src/formulaire.js.
//
//   node scripts/alix-flow-annonce.mjs                  affiche le Flow JSON, sans rien envoyer
//   META_TOKEN=… node scripts/alix-flow-annonce.mjs --publier
//                                                       le crée et le publie sur le compte WhatsApp
//                                                       « Megga » (WABA_ID pour un autre), puis
//                                                       donne l'identifiant à mettre dans FLOW_ANNONCE
//
// Une commune nouvelle sur le site : relancer avec --publier (un Flow publié ne
// se modifie pas : un nouveau est créé, l'ancien est retiré par Meta à la demande).
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
// serveur.mjs d'abord : chargé seul, annonces.mjs tombe dans le cycle de ses imports (pieces.mjs lit POIDS_DOCUMENT
// avant qu'il existe), comme dans la gestion où serveur.mjs est toujours le premier.
await import(pathToFileURL(path.join(RACINE, "templates", "myproperties", "gestion", "serveur.mjs")));
const { choix } = await import(pathToFileURL(path.join(RACINE, "templates", "myproperties", "gestion", "annonces.mjs")));
const { flowAnnonce } = await import(pathToFileURL(path.join(RACINE, "alix", "src", "formulaire.js")));

const { lireReste } = await import(pathToFileURL(path.join(RACINE, "scripts", "lire-d1.mjs")));
const CLIENT = process.env.CLIENT || "fourseasons";
const { lireClient, prefixeDe } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));
const donnees = lireReste(CLIENT);
const flow = flowAnnonce(choix(donnees));

if (!process.argv.includes("--publier")) {
  console.log(JSON.stringify(flow, null, 2));
  process.exit(0);
}

const jeton = process.env.META_TOKEN;
if (!jeton) {
  console.error("Il faut META_TOKEN (le jeton de l'utilisateur système du numéro), dans l'environnement.");
  process.exit(1);
}
const waba = process.env.WABA_ID || "1436070105343763"; // le compte WhatsApp « Megga »
const graph = process.env.GRAPH || "v26.0";
const r = await fetch(`https://graph.facebook.com/${graph}/${waba}/flows`, {
  method: "POST",
  headers: { authorization: `Bearer ${jeton}`, "content-type": "application/json" },
  body: JSON.stringify({ name: `${prefixeDe(lireClient(CLIENT))}_nouvelle_annonce_${new Date().toISOString().slice(0, 10)}`, categories: ["OTHER"], flow_json: JSON.stringify(flow), publish: true }),
});
const reponse = await r.json().catch(() => ({}));
if (!r.ok) {
  console.error(`Meta refuse (${r.status}) : ${JSON.stringify(reponse.error ?? reponse).slice(0, 800)}`);
  process.exit(1);
}
if (reponse.validation_errors?.length) {
  console.error("Le Flow est créé mais Meta y voit des erreurs :");
  for (const e of reponse.validation_errors) console.error(`- ${e.error_type ?? ""} ${e.message ?? JSON.stringify(e)}`);
  console.error(`Identifiant (brouillon) : ${reponse.id}`);
  process.exit(1);
}
console.log(`Publié. Identifiant du formulaire : ${reponse.id}`);
console.log(`Dans alix/wrangler.jsonc : "FLOW_ANNONCE": "${reponse.id}", puis le déploiement d'Alix.`);
