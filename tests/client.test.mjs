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
import { composer, genere, lireClient, nomsDesRessources, valider } from "../scripts/site-config.mjs";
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

// Les champs facultatifs, quand ils sont là, et les doublons entre sites (relecture de la tâche 11).
const echoueLecture = (cle) => {
  try {
    lireClient(cle);
    return false;
  } catch (e) {
    return /clé invalide/.test(e.message);
  }
};
const avec = (modifier) => {
  const client = structuredClone(lireClient("fourseasons"));
  modifier(client);
  return valider(client);
};
cas("le fichier de l'exemple est valide", valider(lireClient("exemple")).length === 0);
cas("ancien_domaine : un nom d'hôte", avec((c) => { c.sites[2].ancien_domaine = "https://fourseasonsproperties.ch/"; }).includes("sites[2].ancien_domaine"));
cas("ancien_domaine : null permis", avec((c) => { c.sites[2].ancien_domaine = null; }).length === 0);
cas("pages_dev : une adresse en .pages.dev", avec((c) => { c.sites[2].pages_dev = "fspgeneva.com"; }).includes("sites[2].pages_dev"));
cas("fond_porte : un nom de fichier", avec((c) => { c.sites[1].fond_porte = "../secret.jpg"; }).includes("sites[1].fond_porte"));
cas("fond_porte : deux vidéos", avec((c) => { c.sites[2].fond_porte = { video: "geneve.mp4" }; }).includes("sites[2].fond_porte"));
cas("mesure_audience : un identifiant G-", avec((c) => { c.mesure_audience = "UA-1234"; }).includes("mesure_audience"));
cas("mesure_audience : absente permise", avec((c) => { delete c.mesure_audience; }).length === 0);
cas("deux sites de même clé", avec((c) => { c.sites[1].cle = c.sites[0].cle; }).includes("sites[1].cle : doublon"));
cas("deux sites de même projet", avec((c) => { c.sites[1].projet = c.sites[0].projet; }).includes("sites[1].projet : doublon"));
cas("deux sites de même domaine", avec((c) => { c.sites[1].domaine = c.sites[0].domaine; }).includes("sites[1].domaine : doublon"));
cas("ressources : un préfixe, ou des noms par rôle", avec((c) => { c.ressources = "fsp"; }).length === 0 && avec(() => {}).length === 0);
cas("ressources : un nom hors de la règle de la clé", avec((c) => { c.ressources.photos = "Photos_FSP"; }).includes("ressources.photos"));
cas("ressources : un préfixe hors de la règle", avec((c) => { c.ressources = "-fsp"; }).includes("ressources.annonces"));
cas("ressources : un rôle inconnu", avec((c) => { c.ressources.cartes = "fsp-cartes"; }).includes("ressources.cartes : inconnu"));
cas("ressources : les compteurs se nomment comme les autres", avec((c) => { c.ressources.compteurs = "fsp-acces-compteurs"; }).length === 0
  && nomsDesRessources({ cle: "x", ressources: { compteurs: "x-acces" } }).compteurs === "x-acces");
cas("ressources : les noms de Four Seasons, la base des compteurs déjà en service gardée", JSON.stringify(nomsDesRessources(lireClient("fourseasons")))
  === '{"annonces":"fsp-annonces","recherches":"fsp-recherches","compteurs":"fsp-acces-compteurs","photos":"fourseasonsproperties-photos"}');
cas("ressources : la clé par défaut", nomsDesRessources(lireClient("exemple")).annonces === "exemple-annonces");
cas("site.mjs ne porte pas les ressources", !genere("fourseasons", "geneve").includes("fourseasonsproperties-photos"));
// Les noms d'hôte et le service d'Alix, de la bonne forme (relecture finale, I).
cas("gestion.hote : un nom d'hôte", avec((c) => { c.gestion.hote = "https://gestion.fourseasonsproperties.ch/"; }).includes("gestion.hote"));
cas("domaine : un nom d'hôte", avec((c) => { c.sites[0].domaine = "fspmarbella.com/"; }).includes("sites[0].domaine"));
cas("anciens_domaines : des noms d'hôte", avec((c) => { c.sites[2].anciens_domaines[0].domaine = "http://myproperties.ch"; }).includes("sites[2].anciens_domaines[0].domaine"));
cas("alix.socle_client : la règle de la clé, facultatif", avec((c) => { c.alix.socle_client = "Four Seasons"; }).includes("alix.socle_client")
  && avec((c) => { delete c.alix.socle_client; }).length === 0);
cas("alix.service : la règle de la clé", avec((c) => { c.alix.service = "Fourseasons_Alix"; }).includes("alix.service"));
cas("pages_dev déduit du projet pour un site qui a la gestion", (() => {
  const c = structuredClone(lireClient("exemple"));
  c.sites[0].gestion = true;
  return composer(c, "site").SITE.pages_dev === "exemple-site.pages.dev" && composer(lireClient("exemple"), "site").SITE.pages_dev === undefined;
})());
cas("le site.mjs de Four Seasons ne change pas (Marbella, Dubaï, Genève)", composer(lireClient("fourseasons"), "geneve").SITE.pages_dev === "myproperties-preview.pages.dev"
  && !("pages_dev" in composer(lireClient("fourseasons"), "marbella").SITE) && !("pages_dev" in composer(lireClient("fourseasons"), "dubai").SITE));
cas("une clé ne commence pas par un tiret", avec((c) => { c.sites[0].cle = "-marbella"; }).includes("sites[0].cle") && echoueLecture("-x"));
cas("le projet <cle>-gestion est réservé quand aucun site n'a la gestion", (() => {
  const c = structuredClone(lireClient("exemple"));
  c.sites[0].projet = "exemple-gestion";
  return valider(c).includes("sites[0].projet : réservé à la gestion");
})());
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

// scripts/lire-d1.mjs : le reste de la donnée, lu dans <préfixe>-annonces par un SELECT seul.
{
  const { lireReste } = await import("../scripts/lire-d1.mjs");
  let recu;
  const reste = { courtiers: [{ slug: "gregory-lyonnet" }], facettes: [], annonces: null, masquees: null };
  const lu = lireReste("fourseasons", { executer: (args) => { recu = args; return JSON.stringify([{ results: [{ texte: JSON.stringify(reste) }], success: true }]); } });
  cas("lire-d1 : le reste de fsp-annonces, par une lecture seule",
    lu.courtiers[0].slug === "gregory-lyonnet" && recu.slice(0, 5).join(" ") === "d1 execute fsp-annonces --remote --json"
    && /^SELECT texte FROM documents WHERE chemin = 'objets:reste'$/.test(recu[6]));
  let erreur = "";
  try { lireReste("fourseasons", { executer: () => JSON.stringify([{ results: [] }]) }); } catch (e) { erreur = e.message; }
  cas("lire-d1 : sans le document, une erreur qui nomme la base", erreur === "fsp-annonces : pas de document objets:reste");
  erreur = "";
  try { lireReste("fourseasons", { executer: () => JSON.stringify([{ results: [{ texte: "{abîmé" }] }]) }); } catch (e) { erreur = e.message; }
  cas("lire-d1 : un document illisible, une erreur qui nomme la base", erreur === "fsp-annonces : le document objets:reste n'est pas du JSON");
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
