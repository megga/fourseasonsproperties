// Le client dans un fichier (tâche 11) : clients/<cle>/client.json décrit le client et ses sites, et
// scripts/site-config.mjs en tire le site.mjs de chaque projet. Le worker, la gestion et le rendu ne nomment plus
// le client : tout passe par site.mjs.
//
// Usage : node tests/client.test.mjs

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";
import { fileURLToPath, pathToFileURL } from "node:url";

import { donneesDeTest, fauxD1, siteDeTest } from "./gestion-faux.mjs";
import { composer, genere, lireClient, valider } from "../scripts/site-config.mjs";
import { chargerD1, preparer } from "../templates/myproperties/gestion/annonces-d1.mjs";
import { CHEMIN_DONNEES, SITES } from "../templates/myproperties/gestion/depot.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
process.chdir(RACINE);

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

const SITE_GE = composer(lireClient("fourseasons"), "geneve").SITE;
const SITE_MB = composer(lireClient("fourseasons"), "marbella").SITE;

// Les cas du plan.
cas("le fichier de Four Seasons est valide", valider(lireClient("fourseasons")).length === 0);
cas("un champ manquant est nommé", valider({ cle: "x", sites: [{ cle: "a" }] }).includes("sites[0].domaine"));
cas("site.mjs de Genève : fermé, avec sa gestion", SITE_GE.public === false && SITE_GE.gestion === true);
cas("site.mjs de Marbella : public, sans gestion, sa porte", SITE_MB.public === true && SITE_MB.gestion === false && SITE_MB.porte === true);
cas("le site.mjs commité est celui de Genève", fs.readFileSync("templates/myproperties/site.mjs", "utf8") === genere("fourseasons", "geneve"));
// Le filtre des commentaires ancré sur le préfixe de grep (fichier:ligne:), décision 11.11.
const reste = execSync(`grep -rnE "fourseasons|fspgeneva|fspmarbella|fspdubai|Four Seasons" templates/myproperties/_worker.js templates/myproperties/gestion --include=*.mjs --include=*.js | grep -vE "^[^:]+:[0-9]+:\\s*(//|/?\\*)" | grep -v site.mjs || true`).toString();
cas("plus aucun nom de client dans le code", reste.trim() === "");
if (reste.trim()) console.log(reste);

// Le D1 de test chargé de la donnée des tests, et Genève franchi par le cookie du mot de passe du site (décision 11.13).
const fauxD1Charge = await fauxD1();
await preparer(fauxD1Charge);
await chargerD1(fauxD1Charge, { [CHEMIN_DONNEES]: donneesDeTest(RACINE) }, SITES);
const MOT_DU_SITE = "preversion-de-test";
const COOKIE_ACCES = `mp_acces=${crypto.createHash("sha256").update(MOT_DU_SITE).digest("hex")}`;
const copie = siteDeTest(path.join(RACINE, "templates", "myproperties"));
const worker = (await import(pathToFileURL(path.join(copie, "_worker.js")))).default;
globalThis.caches = { default: { match: async () => undefined, put: async () => {}, delete: async () => false } };
const site = (chemin, { RENDU, d1 } = {}) => worker.fetch(new Request("https://fspgeneva.com" + chemin, { headers: { Cookie: COOKIE_ACCES } }), {
  MYPROPERTIES_ACCES: MOT_DU_SITE,
  ...(RENDU ? { RENDU } : {}),
  ...(d1 ? { ANNONCES: d1 } : {}),
  ASSETS: { fetch: (r) => new Response(`CONTENU:${new URL(r.url).pathname}`, { headers: { "Content-Type": "text/html" } }) },
});
// L'accueil n'a jamais d'ETag (sansBiensCaches, gestion/cadenas.mjs) : la grille D1 sur /, l'ETag sur une fiche (Julien,
// 17.12.2026, option b).
const d1 = await site("/", { RENDU: "d1", d1: fauxD1Charge });
const corpsD1 = await d1.text();
cas("avec RENDU=d1 et un D1 de test, / sert la grille D1", d1.status === 200 && corpsD1 !== "CONTENU:/" && corpsD1.includes('class="mb-grille'));
// Une fiche publique de Genève dans la donnée des tests (ni Marbella, ni Dubaï, ni privée, avec photos).
const publique = JSON.parse(donneesDeTest(RACINE)).annonces
  .find((a) => !["marbella", "dubai"].includes(a.localite_slug) && !a.prive && !a.archivee && (a.photos || []).length);
const fiche = await site(`/property/${publique.slug}`, { RENDU: "d1", d1: fauxD1Charge });
cas("avec RENDU=d1, une fiche porte l'ETag du rendu D1", fiche.status === 200 && fiche.headers.get("etag")?.startsWith('"d'));
const siteMjs = await site("/site.mjs", { RENDU: "d1", d1: fauxD1Charge });
cas("/site.mjs n'est jamais servi", siteMjs.status === 404 && !(await siteMjs.text()).includes("export const"));
const statique = await site("/", { d1: fauxD1Charge });
cas("sans RENDU, / sert le fichier du déploiement", statique.status === 200 && (await statique.text()) === "CONTENU:/");

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
