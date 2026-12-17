// Ouvrir un client (tâche 13) : scripts/nouveau-client.mjs crée les bases, l'espace des photos et les projets Pages
// d'un client, applique le schéma, lie les ressources et liste les secrets à poser.
//
// Rien ne part vers Cloudflare : la commande s'essaie en --a-blanc, et la vraie marche contre un faux wrangler (une
// fonction qui note ses arguments) et une fausse API (une fonction qui tient l'état du compte).
//
// Usage : node tests/nouveau-client.test.mjs

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { lireClient } from "../scripts/site-config.mjs";
import { facultatifsDe, liaisonsDe, ouvrir, projetsDe, secretsDe } from "../scripts/nouveau-client.mjs";
import { SCHEMA } from "../templates/myproperties/gestion/annonces-d1.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

/** La sortie de la commande en --a-blanc, sans wrangler ni accès à Cloudflare dans l'environnement. */
function aBlanc(cle, ...plus) {
  const env = { PATH: "/usr/bin:/bin", HOME: process.env.HOME };
  return execFileSync(process.execPath, [path.join(RACINE, "scripts", "nouveau-client.mjs"), cle, "--a-blanc", ...plus], { env, encoding: "utf8", stdio: "pipe" });
}
function echoue(f) {
  try {
    f();
    return false;
  } catch {
    return true;
  }
}
const sansGestion = (client) => !client.sites.some((s) => s.gestion === true);

// Les cas du plan. Le client d'exemple n'a qu'un site public : il reçoit un projet <cle>-gestion en plus (décision 13.4).
const sortie = aBlanc("exemple");
cas("les ressources portent la clé du client", ["exemple-annonces", "exemple-recherches", "exemple-photos"].every((n) => sortie.includes(n)));
cas("aucune ressource de Four Seasons n'est nommée", !/fsp-|myproperties-preview|fourseasons/.test(sortie));
cas("un projet par site, et celui de la gestion",
  (sortie.match(/pages project create/g) || []).length === lireClient("exemple").sites.length + (sansGestion(lireClient("exemple")) ? 1 : 0));
cas("les secrets sont listés, jamais écrits", sortie.includes("GESTION_SECRET") && !/GESTION_SECRET=\S/.test(sortie));
cas("un client inconnu est refusé", echoue(() => aBlanc("absent")));

// L'ordre du plan.
const rang = (motif) => sortie.indexOf(motif);
const ordre = ["d1 create exemple-annonces", "d1 create exemple-recherches", "r2 bucket create exemple-photos", "pages project create exemple-site",
  "pages project create exemple-gestion", "d1 execute exemple-annonces", "PATCH", "Worker des tâches", "GESTION_SECRET"];
cas("les étapes dans l'ordre du plan", ordre.every((m, i) => rang(m) >= 0 && (i === 0 || rang(ordre[i - 1]) < rang(m))));
cas("le schéma part dans la base des annonces, à distance", /wrangler d1 execute exemple-annonces --remote --file=/.test(sortie));
cas("les variables ANNONCES_SOURCE et RENDU valent d1", /"ANNONCES_SOURCE":\{"type":"plain_text","value":"d1"\}/.test(sortie) && /"RENDU":\{"type":"plain_text","value":"d1"\}/.test(sortie));
cas("COMPTEURS est lié à la base des recherches (décision 13.2)", /"COMPTEURS":\{"id":"<id de exemple-recherches>"\}/.test(sortie));
cas("le Worker des tâches est une étape à venir tant que workers/taches/ manque (décision 13.1)",
  fs.existsSync(path.join(RACINE, "workers", "taches")) || /à venir/.test(sortie));
cas("un client marqué exemple ne s'ouvre qu'à blanc", echoue(() => execFileSync(process.execPath, [path.join(RACINE, "scripts", "nouveau-client.mjs"), "exemple"],
  { env: { PATH: "/usr/bin:/bin" }, stdio: "pipe" })));
cas("un fichier invalide est refusé avant toute commande", (() => {
  const client = structuredClone(lireClient("exemple"));
  delete client.sites[0].domaine;
  let appels = 0;
  try {
    ouvrir(client, { dossier: "exemple", aBlanc: true, ecrire: () => appels++ });
    return false;
  } catch {
    return appels === 0;
  }
})());

// Les secrets suivent les modules allumés, le jeton Mapbox le drapeau mapbox (décision 13.3).
const exemple = lireClient("exemple");
const fsp = lireClient("fourseasons");
cas("les secrets du socle et des modules allumés", ["GESTION_SECRET", "GESTION_COMPTES", "GEMINI_API_KEY", "MYPROPERTIES_ACCES"].every((s) => secretsDe(exemple).includes(s)));
cas("aucun secret d'un module éteint", !secretsDe(exemple).includes("GESTION_ALIX_COMPTES"));
cas("les réglages facultatifs à part des secrets", ["GESTION_DEPOT", "GESTION_BRANCHE", "GEMINI_MODELE", "CADENAS_API"].every((s) => facultatifsDe(exemple).includes(s) && !secretsDe(exemple).includes(s))
  && /Réglages facultatifs :\n(  .+\n)*  GESTION_DEPOT/.test(sortie) && sortie.indexOf("Réglages facultatifs") > sortie.lastIndexOf("GESTION_SECRET"));
cas("ANNONCES_EXPORT_GIT n'est jamais proposé", !sortie.includes("ANNONCES_EXPORT_GIT") && !secretsDe(fsp).includes("ANNONCES_EXPORT_GIT") && !facultatifsDe(fsp).includes("ANNONCES_EXPORT_GIT"));
cas("un client sans le module alix n'a pas de liaison ALIX", !("ALIX" in liaisonsDe(exemple)) && !sortie.includes("ALIX\""));
cas("Four Seasons garde sa liaison ALIX", liaisonsDe(fsp).ALIX?.nom === "fourseasons-alix");
cas("ANNONCES_SOURCE et RENDU ne sont pas des secrets à poser", !secretsDe(fsp).includes("ANNONCES_SOURCE") && !secretsDe(fsp).includes("RENDU"));
cas("MAPBOX_TOKEN si un site a mapbox", secretsDe(fsp).includes("MAPBOX_TOKEN") && !secretsDe(exemple).includes("MAPBOX_TOKEN"));
cas("Dubaï a carte_quartier sans mapbox : pas de jeton pour lui seul", (() => {
  const c = structuredClone(fsp);
  c.sites = c.sites.filter((s) => s.cle === "dubai");
  return !secretsDe(c).includes("MAPBOX_TOKEN");
})());
cas("un client sans site : un seul projet <cle>-gestion", JSON.stringify(projetsDe({ ...exemple, sites: [] })) === '["exemple-gestion"]');
cas("un client dont un site a la gestion : pas de projet en plus", JSON.stringify(projetsDe(fsp)) === '["fsp-marbella","fsp-dubai","myproperties-preview"]');

// La vraie marche, contre des faux.
function compte({ bases = {}, seaux = [], projets = {} } = {}) {
  const etat = { bases: { ...bases }, seaux: new Set(seaux), projets: structuredClone(projets), patchs: [], n: 0 };
  const commandes = [];
  const schemas = [];
  const wrangler = (args) => {
    commandes.push(args.join(" "));
    const [a, b, c, d] = args;
    if (a === "d1" && b === "create") etat.bases[c] = `uuid-${c}-${++etat.n}`;
    else if (a === "r2" && b === "bucket" && c === "create") etat.seaux.add(d);
    else if (a === "pages" && b === "project" && c === "create") etat.projets[d] = { deployment_configs: { production: {} } };
    else if (a === "d1" && b === "execute") {
      const fichier = args.find((x) => x.startsWith("--file="))?.slice(7);
      schemas.push(fichier && fs.existsSync(fichier) ? fs.readFileSync(fichier, "utf8") : "");
    } else throw new Error(`commande inattendue : ${args.join(" ")}`);
    return "";
  };
  const api = async (methode, chemin, corps) => {
    let m;
    if (methode === "GET" && (m = /^\/accounts\/compte\/d1\/database\?name=([a-z0-9-]+)$/.exec(chemin))) {
      return { success: true, result: m[1] in etat.bases ? [{ name: m[1], uuid: etat.bases[m[1]] }] : [] };
    }
    if (methode === "GET" && (m = /^\/accounts\/compte\/r2\/buckets\/([a-z0-9-]+)$/.exec(chemin))) {
      return etat.seaux.has(m[1]) ? { success: true, result: { name: m[1] } } : { success: false, status: 404 };
    }
    if (methode === "GET" && (m = /^\/accounts\/compte\/pages\/projects\/([a-z0-9-]+)$/.exec(chemin))) {
      return etat.projets[m[1]] ? { success: true, result: etat.projets[m[1]] } : { success: false, status: 404 };
    }
    if (methode === "PATCH" && (m = /^\/accounts\/compte\/pages\/projects\/([a-z0-9-]+)$/.exec(chemin))) {
      etat.patchs.push({ projet: m[1], corps });
      const prod = etat.projets[m[1]].deployment_configs.production;
      for (const [k, v] of Object.entries(corps.deployment_configs.production)) prod[k] = { ...(prod[k] || {}), ...v };
      return { success: true, result: etat.projets[m[1]] };
    }
    throw new Error(`appel inattendu : ${methode} ${chemin}`);
  };
  return { etat, commandes, schemas, wrangler, api };
}

// Un client d'essai, avec le module alix pour la liaison ALIX ; il n'a pas de dossier : ouvrir() reçoit sa clé.
const essai = { ...structuredClone(exemple), cle: "essai", alix: { service: "essai-alix" }, modules: [...exemple.modules, "alix"] };
essai.sites[0].projet = "essai-site";
delete essai.exemple;
const ouvrirEssai = (faux, plus = {}) => ouvrir(essai, { dossier: "essai", compte: "compte", wrangler: faux.wrangler, api: faux.api, ecrire: () => {}, ...plus });
async function refusDe(promesse) {
  try {
    await promesse;
    return null;
  } catch (e) {
    return e;
  }
}

const faux = compte({ bases: { "essai-annonces": "uuid-deja" }, projets: { "essai-site": { deployment_configs: { production: {} } } } });
const lignes = [];
await ouvrirEssai(faux, { ecrire: (l) => lignes.push(l) });
const texte = lignes.join("\n");
cas("une base qui existe est gardée", !faux.commandes.includes("d1 create essai-annonces") && faux.commandes.includes("d1 create essai-recherches"));
cas("l'espace des photos est créé", faux.commandes.includes("r2 bucket create essai-photos"));
cas("un projet qui existe est gardé, l'autre créé",
  !faux.commandes.some((c) => c.startsWith("pages project create essai-site")) && faux.commandes.includes("pages project create essai-gestion --production-branch=main"));
cas("le schéma appliqué est SCHEMA, toutes ses tables", faux.schemas.length === 1 && SCHEMA.every((sql) => faux.schemas[0].includes(sql)));
cas("le fichier du schéma est effacé", !faux.commandes.some((c) => {
  const f = c.split(" ").find((x) => x.startsWith("--file="))?.slice(7);
  return f && fs.existsSync(f);
}));
const prod = (projet, f = faux) => f.etat.projets[projet].deployment_configs.production;
cas("chaque projet reçoit ses liaisons", ["essai-site", "essai-gestion"].every((p) => prod(p).d1_databases?.ANNONCES?.id === "uuid-deja"
  && prod(p).d1_databases?.RECHERCHES?.id === faux.etat.bases["essai-recherches"]
  && prod(p).d1_databases?.COMPTEURS?.id === faux.etat.bases["essai-recherches"]
  && prod(p).r2_buckets?.PHOTOS?.name === "essai-photos"
  && prod(p).services?.ALIX?.service === "essai-alix"));
cas("chaque projet reçoit ANNONCES_SOURCE=d1 et RENDU=d1", ["essai-site", "essai-gestion"].every((p) => prod(p).env_vars?.ANNONCES_SOURCE?.value === "d1"
  && prod(p).env_vars?.RENDU?.value === "d1"));
cas("aucun secret n'est posé", !faux.etat.patchs.some((p) => JSON.stringify(p.corps).includes("GESTION_SECRET")) && !faux.commandes.some((c) => c.includes("secret")));
cas("les secrets sont listés à la fin", texte.includes("GESTION_SECRET") && texte.lastIndexOf("GESTION_SECRET") > texte.lastIndexOf("PATCH"));

// Relancée, la commande ne crée rien et repose les mêmes liaisons ; un projet déjà déployé en RENDU=d1 est accepté.
const avant = faux.commandes.length;
faux.etat.projets["essai-site"].latest_deployment = { id: "d" };
await ouvrirEssai(faux);
cas("relancée, elle ne crée rien", faux.commandes.slice(avant).every((c) => c.startsWith("d1 execute")));

// Les gardes : rien n'est créé ni lié.
const rien = (f) => f.etat.patchs.length === 0 && f.commandes.length === 0;
const pris = compte({ projets: { "essai-site": { deployment_configs: { production: { d1_databases: { ANNONCES: { id: "uuid-autre" } } } } } } });
const refus = await refusDe(ouvrirEssai(pris));
cas("un projet lié ailleurs arrête tout, avant toute création", refus !== null && /essai-site/.test(refus.message) && rien(pris));
const photosAilleurs = compte({ projets: { "essai-site": { deployment_configs: { production: { r2_buckets: { PHOTOS: { name: "autre-photos" } } } } } } });
cas("un projet sans variable mais lié ailleurs arrête tout", (await refusDe(ouvrirEssai(photosAilleurs))) !== null && rien(photosAilleurs));
const autreRendu = compte({ projets: { "essai-site": { deployment_configs: { production: { env_vars: { RENDU: { type: "plain_text", value: "statique" } } } } } } });
cas("un projet en RENDU=statique n'est pas basculé", (await refusDe(ouvrirEssai(autreRendu))) !== null && rien(autreRendu));
const enService = compte({ projets: { "essai-site": { latest_deployment: { id: "d" }, deployment_configs: { production: {} } } } });
cas("sans --bascule, un projet déjà en service sans RENDU=d1 arrête tout", /--bascule/.test((await refusDe(ouvrirEssai(enService)))?.message ?? "") && rien(enService));
const autreClient = structuredClone(essai);
autreClient.sites[0].projet = "fsp-marbella";
const vide = compte();
let appels = 0;
cas("un projet d'un autre client (clients/fourseasons) est refusé, à blanc aussi", echoue(() => ouvrir(autreClient, { dossier: "essai", aBlanc: true, ecrire: () => appels++ }))
  && echoue(() => ouvrir(autreClient, { dossier: "essai", compte: "compte", wrangler: vide.wrangler, api: vide.api })) && appels === 0 && rien(vide));
cas("la clé du fichier doit être celle du dossier", echoue(() => ouvrir(essai, { dossier: "exemple", aBlanc: true, ecrire: () => {} })));

// La bascule de Four Seasons (tâche 16, étape 1) : seule fsp-annonces est créée, rien de RENDU ni d'ANNONCES_SOURCE.
const bascule = aBlanc("fourseasons", "--bascule");
cas("--bascule à blanc : les noms réels de Four Seasons", ["d1 create fsp-annonces", "d1 create fsp-recherches", "r2 bucket create fourseasonsproperties-photos",
  "d1 execute fsp-annonces"].every((m) => bascule.includes(m)) && !bascule.includes("fsp-photos"));
cas("--bascule à blanc : ni RENDU ni ANNONCES_SOURCE posées", !/"RENDU"|"ANNONCES_SOURCE"/.test(bascule) && /"PHOTOS":\{"name":"fourseasonsproperties-photos"\}/.test(bascule));
const enPlace = { latest_deployment: { id: "d" }, deployment_configs: { production: {
  d1_databases: { RECHERCHES: { id: "uuid-recherches" } }, r2_buckets: { PHOTOS: { name: "fourseasonsproperties-photos" } }, services: { ALIX: { service: "fourseasons-alix" } } } } };
const fspCompte = () => compte({ bases: { "fsp-recherches": "uuid-recherches" }, seaux: ["fourseasonsproperties-photos"],
  projets: Object.fromEntries(projetsDe(fsp).map((p) => [p, structuredClone(enPlace)])) });
const sansBascule = fspCompte();
cas("sans --bascule, Four Seasons est refusé", (await refusDe(ouvrir(fsp, { dossier: "fourseasons", compte: "compte", wrangler: sansBascule.wrangler, api: sansBascule.api, ecrire: () => {} }))) !== null
  && rien(sansBascule));
const enBascule = fspCompte();
await ouvrir(fsp, { dossier: "fourseasons", bascule: true, compte: "compte", wrangler: enBascule.wrangler, api: enBascule.api, ecrire: () => {} });
cas("--bascule : seule fsp-annonces est créée", JSON.stringify(enBascule.commandes.filter((c) => !c.startsWith("d1 execute"))) === '["d1 create fsp-annonces"]'
  && enBascule.commandes.some((c) => c.startsWith("d1 execute fsp-annonces --remote")));
cas("--bascule : PHOTOS va à fourseasonsproperties-photos, ANNONCES à fsp-annonces, COMPTEURS à fsp-recherches",
  projetsDe(fsp).every((p) => prod(p, enBascule).r2_buckets?.PHOTOS?.name === "fourseasonsproperties-photos"
    && prod(p, enBascule).d1_databases?.ANNONCES?.id === enBascule.etat.bases["fsp-annonces"] && prod(p, enBascule).d1_databases?.COMPTEURS?.id === "uuid-recherches"));
cas("--bascule : ni RENDU ni ANNONCES_SOURCE posées", enBascule.etat.patchs.length === 3 && enBascule.etat.patchs.every((p) => !p.corps.deployment_configs.production.env_vars));

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
