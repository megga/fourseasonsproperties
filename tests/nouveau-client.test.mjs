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
import { fileURLToPath, pathToFileURL } from "node:url";

import { lireClient } from "../scripts/site-config.mjs";
import { facultatifsDe, liaisonsDe, ouvrir, planDe, projetsDe, secretsDe } from "../scripts/nouveau-client.mjs";
import { TABLES as SCHEMA_COMPTEURS } from "../templates/myproperties/gestion/compteurs.mjs";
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
cas("les ressources portent la clé du client", ["exemple-annonces", "exemple-recherches", "exemple-compteurs", "exemple-photos"].every((n) => sortie.includes(n)));
cas("aucune ressource de Four Seasons n'est nommée", !/fsp-|myproperties-preview|fourseasons/.test(sortie));
cas("un projet par site, et celui de la gestion",
  (sortie.match(/pages project create/g) || []).length === lireClient("exemple").sites.length + (sansGestion(lireClient("exemple")) ? 1 : 0));
cas("les secrets sont listés, jamais écrits", sortie.includes("GESTION_SECRET") && !/GESTION_SECRET=\S/.test(sortie));
cas("un client inconnu est refusé", echoue(() => aBlanc("absent")));

// L'ordre du plan.
const rang = (motif) => sortie.indexOf(motif);
const ordre = ["d1 create exemple-annonces", "d1 create exemple-recherches", "d1 create exemple-compteurs", "r2 bucket create exemple-photos",
  "pages project create exemple-site", "pages project create exemple-gestion", "d1 execute exemple-annonces", "d1 execute exemple-compteurs", "PATCH",
  "Worker des tâches", "GESTION_SECRET"];
cas("les étapes dans l'ordre du plan", ordre.every((m, i) => rang(m) >= 0 && (i === 0 || rang(ordre[i - 1]) < rang(m))));
cas("le schéma part dans la base des annonces, à distance", /wrangler d1 execute exemple-annonces --remote --file=/.test(sortie));
cas("les variables ANNONCES_SOURCE et RENDU valent d1", /"ANNONCES_SOURCE":\{"type":"plain_text","value":"d1"\}/.test(sortie) && /"RENDU":\{"type":"plain_text","value":"d1"\}/.test(sortie));
cas("COMPTEURS est lié à sa propre base, <préfixe>-compteurs (relecture finale, C)", /"COMPTEURS":\{"id":"<id de exemple-compteurs>"\}/.test(sortie)
  && !/"COMPTEURS":\{"id":"<id de exemple-recherches>"\}/.test(sortie));
cas("le schéma des compteurs part dans la base des compteurs, à distance", /wrangler d1 execute exemple-compteurs --remote --file=/.test(sortie));
// Le Worker des tâches (tâche 14, décisions 14.9 et 14.10) : <préfixe>-taches, ANNONCES et PHOTOS du client.
cas("le Worker des tâches se déploie par wrangler deploy --config", /^wrangler deploy --config \S+wrangler\.jsonc$/m.test(sortie));
cas("le Worker des tâches s'appelle exemple-taches, lié à exemple-annonces et exemple-photos", (() => {
  const ligne = sortie.split("\n").find((l) => l.startsWith("wrangler.jsonc "));
  const config = ligne ? JSON.parse(ligne.slice("wrangler.jsonc ".length)) : null;
  return config?.name === "exemple-taches"
    && JSON.stringify(config.d1_databases) === '[{"binding":"ANNONCES","database_name":"exemple-annonces","database_id":"<id de exemple-annonces>"}]'
    && JSON.stringify(config.r2_buckets) === '[{"binding":"PHOTOS","bucket_name":"exemple-photos"}]'
    && JSON.stringify(config.triggers.crons) === '["0 1 * * *","0 2 * * *","30 15 * * 1-5"]'
    && JSON.stringify(config.vars) === '{"TAUX_SANS_IMPORT":"oui"}';
})());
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
  && /Réglages facultatifs :\n(  .+\n)*    GESTION_DEPOT/.test(sortie) && sortie.indexOf("Réglages facultatifs") > sortie.lastIndexOf("GESTION_SECRET"));
cas("SOCLE_CLIENT : demandé sans alix.socle_client, facultatif avec", secretsDe(exemple).includes("SOCLE_CLIENT") && !facultatifsDe(exemple).includes("SOCLE_CLIENT")
  && facultatifsDe(fsp).includes("SOCLE_CLIENT") && !secretsDe(fsp).includes("SOCLE_CLIENT"));
// Le jeton du fichier des annonces (tâche 15) : facultatif, sur le projet de la gestion seulement.
cas("GESTION_JETON : un réglage facultatif, jamais un secret requis", facultatifsDe(fsp).includes("GESTION_JETON") && !secretsDe(fsp).includes("GESTION_JETON")
  && facultatifsDe(exemple).includes("GESTION_JETON") && !secretsDe(exemple).includes("GESTION_JETON")
  && planDe(fsp).every((p) => p.facultatifs.includes("GESTION_JETON") === (p.projet === "myproperties-preview")));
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
function compte({ bases = {}, seaux = [], projets = {}, workers = {} } = {}) {
  const etat = { bases: { ...bases }, seaux: new Set(seaux), projets: structuredClone(projets), workers: structuredClone(workers), patchs: [], n: 0 };
  const commandes = [];
  const schemas = [];
  const deploiements = [];
  const wrangler = (args) => {
    commandes.push(args.join(" "));
    const [a, b, c, d] = args;
    if (a === "d1" && b === "create") etat.bases[c] = `uuid-${c}-${++etat.n}`;
    else if (a === "r2" && b === "bucket" && c === "create") etat.seaux.add(d);
    else if (a === "pages" && b === "project" && c === "create") etat.projets[d] = { deployment_configs: { production: {} } };
    else if (a === "d1" && b === "execute") {
      const fichier = args.find((x) => x.startsWith("--file="))?.slice(7);
      schemas.push({ base: c, sql: fichier && fs.existsSync(fichier) ? fs.readFileSync(fichier, "utf8") : "" });
    } else if (a === "deploy" && b === "--config") {
      // Ce qui part : la copie de la configuration, et le code avec le site.mjs du client, lus avant l'effacement.
      const racine = path.join(path.dirname(c), "..", "..");
      const lire = (...p) => (fs.existsSync(path.join(racine, ...p)) ? fs.readFileSync(path.join(racine, ...p), "utf8") : null);
      const config = JSON.parse(fs.readFileSync(c, "utf8"));
      // Le Worker existe ensuite sur le compte, avec ses liaisons D1 (forme de l'API des Workers).
      etat.workers[config.name] = { bindings: (config.d1_databases || []).map((l) => ({ type: "d1", name: l.binding, database_id: l.database_id })) };
      deploiements.push({ config, dossier: racine, index: lire("workers", "taches", "index.mjs"),
        sauvegarde: lire("templates", "myproperties", "gestion", "sauvegarde.mjs"), site: lire("templates", "myproperties", "site.mjs"),
        devises: lire("templates", "myproperties", "rendu", "devises.mjs"),
        // Le code se charge depuis la copie seule : chaque import s'y résout, et depot.mjs y lit le CLIENT du client.
        charge: execFileSync(process.execPath, ["--input-type=module", "-e",
          `const m = await import(${JSON.stringify(pathToFileURL(path.join(racine, "workers", "taches", "index.mjs")).href)});`
          + `const s = await import(${JSON.stringify(pathToFileURL(path.join(racine, "templates", "myproperties", "gestion", "depot.mjs")).href)});`
          + "console.log(typeof m.default.scheduled, s.SITES.map((x) => x.cle).join())"], { encoding: "utf8" }).trim() });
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
    if (methode === "GET" && (m = /^\/accounts\/compte\/workers\/scripts\/([a-z0-9-]+)\/settings$/.exec(chemin))) {
      return etat.workers[m[1]] ? { success: true, result: etat.workers[m[1]] } : { success: false, status: 404 };
    }
    if (methode === "PATCH" && (m = /^\/accounts\/compte\/pages\/projects\/([a-z0-9-]+)$/.exec(chemin))) {
      etat.patchs.push({ projet: m[1], corps });
      const prod = etat.projets[m[1]].deployment_configs.production;
      for (const [k, v] of Object.entries(corps.deployment_configs.production)) prod[k] = { ...(prod[k] || {}), ...v };
      return { success: true, result: etat.projets[m[1]] };
    }
    throw new Error(`appel inattendu : ${methode} ${chemin}`);
  };
  return { etat, commandes, schemas, deploiements, wrangler, api };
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

const faux = compte({ projets: { "essai-site": { deployment_configs: { production: {} } } } });
const lignes = [];
await ouvrirEssai(faux, { ecrire: (l) => lignes.push(l) });
const texte = lignes.join("\n");
cas("les trois bases sont créées", ["essai-annonces", "essai-recherches", "essai-compteurs"].every((b) => faux.commandes.includes(`d1 create ${b}`)));
cas("l'espace des photos est créé", faux.commandes.includes("r2 bucket create essai-photos"));
cas("un projet qui existe est gardé, l'autre créé",
  !faux.commandes.some((c) => c.startsWith("pages project create essai-site")) && faux.commandes.includes("pages project create essai-gestion --production-branch=main"));
cas("le schéma appliqué est SCHEMA, toutes ses tables, dans la base des annonces", faux.schemas.length === 2 && faux.schemas[0].base === "essai-annonces"
  && SCHEMA.every((sql) => faux.schemas[0].sql.includes(sql)));
cas("les tables des compteurs (gestion/compteurs.mjs) dans la base des compteurs", faux.schemas[1].base === "essai-compteurs"
  && SCHEMA_COMPTEURS.every((sql) => faux.schemas[1].sql.includes(sql)) && !SCHEMA.some((sql) => faux.schemas[1].sql.includes(sql)));
cas("le fichier du schéma est effacé", !faux.commandes.some((c) => {
  const f = c.split(" ").find((x) => x.startsWith("--file="))?.slice(7);
  return f && fs.existsSync(f);
}));
const prod = (projet, f = faux) => f.etat.projets[projet].deployment_configs.production;
cas("chaque projet reçoit les liaisons du worker public", ["essai-site", "essai-gestion"].every((p) => prod(p).d1_databases?.ANNONCES?.id === faux.etat.bases["essai-annonces"]
  && prod(p).d1_databases?.COMPTEURS?.id === faux.etat.bases["essai-compteurs"]
  && prod(p).r2_buckets?.PHOTOS?.name === "essai-photos"
  && prod(p).services?.ALIX?.service === "essai-alix"));
cas("RECHERCHES seulement sur le projet de la gestion (relecture finale, B)", prod("essai-gestion").d1_databases?.RECHERCHES?.id === faux.etat.bases["essai-recherches"]
  && !("RECHERCHES" in (prod("essai-site").d1_databases || {})));
cas("RENDU=d1 sur chaque projet, ANNONCES_SOURCE=d1 sur celui de la gestion", ["essai-site", "essai-gestion"].every((p) => prod(p).env_vars?.RENDU?.value === "d1")
  && prod("essai-gestion").env_vars?.ANNONCES_SOURCE?.value === "d1" && !("ANNONCES_SOURCE" in prod("essai-site").env_vars));
cas("aucun secret n'est posé", !faux.etat.patchs.some((p) => JSON.stringify(p.corps).includes("GESTION_SECRET")) && !faux.commandes.some((c) => c.includes("secret")));
cas("les secrets sont listés à la fin", texte.includes("GESTION_SECRET") && texte.lastIndexOf("GESTION_SECRET") > texte.lastIndexOf("PATCH"));
const [taches] = faux.deploiements;
cas("le Worker des tâches est déployé après les liaisons", faux.deploiements.length === 1 && faux.commandes.at(-1).startsWith("deploy --config "));
cas("sa configuration : essai-taches, ANNONCES vers l'identifiant de essai-annonces, PHOTOS vers essai-photos",
  taches.config.name === "essai-taches" && taches.config.main === "index.mjs"
  && JSON.stringify(taches.config.d1_databases) === JSON.stringify([{ binding: "ANNONCES", database_name: "essai-annonces", database_id: faux.etat.bases["essai-annonces"] }])
  && JSON.stringify(taches.config.r2_buckets) === '[{"binding":"PHOTOS","bucket_name":"essai-photos"}]'
  && JSON.stringify(taches.config.triggers.crons) === '["0 1 * * *","0 2 * * *","30 15 * * 1-5"]'
  && taches.config.vars?.TAUX_SANS_IMPORT === "oui");
cas("le code part avec le site.mjs du client, sans rien de Four Seasons (décision 14.10)",
  taches.index === fs.readFileSync(path.join(RACINE, "workers", "taches", "index.mjs"), "utf8")
  && taches.sauvegarde !== null && taches.devises !== null && taches.charge === `function ${essai.sites.map((x) => x.cle).join()}`
  && /"cle": "essai"/.test(taches.site ?? "") && !/fourseasons|fsp-|Four Seasons/i.test(taches.site ?? "fourseasons"));
cas("le dossier du Worker est effacé après le déploiement", !fs.existsSync(taches.dossier));

// Relancée, la commande ne crée rien et repose les mêmes liaisons ; un projet déjà déployé en RENDU=d1 est accepté.
const avant = faux.commandes.length;
faux.etat.projets["essai-site"].latest_deployment = { id: "d" };
await ouvrirEssai(faux);
cas("relancée, elle ne crée rien et redéploie le Worker des tâches", faux.commandes.slice(avant).every((c) => c.startsWith("d1 execute") || c.startsWith("deploy --config "))
  && faux.deploiements.length === 2);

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

// Les ressources et le service d'Alix d'un autre client, à blanc aussi (relecture finale, A).
const refuseABlanc = (modifier) => {
  const c = structuredClone(essai);
  modifier(c);
  let n = 0;
  try {
    ouvrir(c, { dossier: "essai", aBlanc: true, ecrire: () => n++ });
    return false;
  } catch (e) {
    return n === 0 && /autre client/.test(e.message);
  }
};
cas("le préfixe fsp (ressources de Four Seasons) est refusé, à blanc aussi", refuseABlanc((c) => { c.ressources = "fsp"; }));
cas("le bucket fourseasonsproperties-photos est refusé", refuseABlanc((c) => { c.ressources = { photos: "fourseasonsproperties-photos" }; }));
cas("la base fsp-recherches nommée à part est refusée", refuseABlanc((c) => { c.ressources = { recherches: "fsp-recherches" }; }));
cas("le service d'Alix fourseasons-alix est refusé", refuseABlanc((c) => { c.alix.service = "fourseasons-alix"; }));
cas("le Worker fsp-taches est refusé, même avec d'autres noms de ressources", refuseABlanc((c) => {
  c.ressources = { prefixe: "fsp", annonces: "x-annonces", recherches: "x-recherches", compteurs: "x-compteurs", photos: "x-photos" };
}));
// En vraie marche, sans --bascule : une base ou un bucket qui existe déjà, et qu'aucun projet du client ne lie, arrête tout.
const baseLibre = compte({ bases: { "essai-annonces": "uuid-libre" } });
cas("une base qui existe déjà sur le compte arrête tout, sans --bascule", /essai-annonces/.test((await refusDe(ouvrirEssai(baseLibre)))?.message ?? "") && rien(baseLibre));
const bucketLibre = compte({ seaux: ["essai-photos"] });
cas("un bucket qui existe déjà sur le compte arrête tout, sans --bascule", /essai-photos/.test((await refusDe(ouvrirEssai(bucketLibre)))?.message ?? "") && rien(bucketLibre));
const baseGardee = compte({ bases: { "essai-annonces": "uuid-deja" } });
await ouvrirEssai(baseGardee, { bascule: true });
cas("avec --bascule, une base qui existe est gardée", !baseGardee.commandes.includes("d1 create essai-annonces") && baseGardee.commandes.includes("d1 create essai-recherches")
  && prod("essai-site", baseGardee).d1_databases?.ANNONCES?.id === "uuid-deja");

// La bascule de Four Seasons (tâche 16, étape 1) : fsp-annonces est créée, fsp-acces-compteurs (COMPTEURS des trois projets,
// relevé Cloudflare du 17.12.2026) est gardée ; rien de RENDU ni d'ANNONCES_SOURCE.
const bascule = aBlanc("fourseasons", "--bascule");
cas("--bascule à blanc : les noms réels de Four Seasons", ["d1 create fsp-annonces", "d1 create fsp-recherches", "d1 create fsp-acces-compteurs",
  "r2 bucket create fourseasonsproperties-photos", "d1 execute fsp-annonces", "d1 execute fsp-acces-compteurs"].every((m) => bascule.includes(m)) && !bascule.includes("fsp-photos"));
cas("--bascule à blanc : ni RENDU ni ANNONCES_SOURCE posées", !/"RENDU"|"ANNONCES_SOURCE"/.test(bascule) && /"PHOTOS":\{"name":"fourseasonsproperties-photos"\}/.test(bascule));
const enPlace = (projet) => ({ latest_deployment: { id: "d" }, deployment_configs: { production: {
  d1_databases: { COMPTEURS: { id: "uuid-compteurs" }, ...(projet === "myproperties-preview" ? { RECHERCHES: { id: "uuid-recherches" } } : {}) },
  r2_buckets: { PHOTOS: { name: "fourseasonsproperties-photos" } }, services: { ALIX: { service: "fourseasons-alix" } } } } });
const fspCompte = () => compte({ bases: { "fsp-recherches": "uuid-recherches", "fsp-acces-compteurs": "uuid-compteurs" }, seaux: ["fourseasonsproperties-photos"],
  projets: Object.fromEntries(projetsDe(fsp).map((p) => [p, enPlace(p)])) });
const sansBascule = fspCompte();
cas("sans --bascule, Four Seasons est refusé", (await refusDe(ouvrir(fsp, { dossier: "fourseasons", compte: "compte", wrangler: sansBascule.wrangler, api: sansBascule.api, ecrire: () => {} }))) !== null
  && rien(sansBascule));
const enBascule = fspCompte();
const lignesBascule = [];
await ouvrir(fsp, { dossier: "fourseasons", bascule: true, compte: "compte", wrangler: enBascule.wrangler, api: enBascule.api, ecrire: (l) => lignesBascule.push(l) });
cas("--bascule : fsp-annonces seule est créée, le reste gardé",
  JSON.stringify(enBascule.commandes.filter((c) => !c.startsWith("d1 execute"))) === '["d1 create fsp-annonces"]'
  && enBascule.commandes.some((c) => c.startsWith("d1 execute fsp-annonces --remote")) && enBascule.commandes.some((c) => c.startsWith("d1 execute fsp-acces-compteurs --remote")));
cas("--bascule : PHOTOS va à fourseasonsproperties-photos, ANNONCES à fsp-annonces, COMPTEURS reste à fsp-acces-compteurs",
  projetsDe(fsp).every((p) => prod(p, enBascule).r2_buckets?.PHOTOS?.name === "fourseasonsproperties-photos"
    && prod(p, enBascule).d1_databases?.ANNONCES?.id === enBascule.etat.bases["fsp-annonces"]
    && prod(p, enBascule).d1_databases?.COMPTEURS?.id === "uuid-compteurs"));
// Ce que chaque projet reçoit et ce qu'on lui fait poser (relecture finale, B).
const patchDe = (projet) => enBascule.etat.patchs.find((p) => p.projet === projet)?.corps.deployment_configs.production ?? {};
const DE_LA_GESTION = ["GESTION_SECRET", "GESTION_COMPTES", "GESTION_ALIX_COMPTES", "GESTION_GITHUB_TOKEN", "GEMINI_API_KEY"];
const secretsListes = (projet) => {
  const t = lignesBascule.join("\n");
  const bloc = (titre) => {
    const debut = t.indexOf(titre);
    if (debut < 0) return [];
    const suite = t.slice(debut).split("\n").slice(1);
    const fin = suite.findIndex((l) => !l.startsWith("  "));
    const lignes = fin < 0 ? suite : suite.slice(0, fin);
    const i = lignes.indexOf(`  ${projet}`);
    if (i < 0) return [];
    const j = lignes.slice(i + 1).findIndex((l) => !l.startsWith("    "));
    return lignes.slice(i + 1, j < 0 ? undefined : i + 1 + j).map((l) => l.trim());
  };
  return [...bloc("Secrets à poser"), ...bloc("Réglages facultatifs")];
};
cas("--bascule : fsp-marbella et fsp-dubai n'ont ni RECHERCHES ni secret de gestion", ["fsp-marbella", "fsp-dubai"].every((p) =>
  !("RECHERCHES" in (patchDe(p).d1_databases || {})) && secretsListes(p).length > 0 && DE_LA_GESTION.every((s) => !secretsListes(p).includes(s))
  && planDe(fsp).find((x) => x.projet === p).secrets.every((s) => !DE_LA_GESTION.includes(s))));
cas("--bascule : le projet de la gestion reçoit RECHERCHES et ses secrets", patchDe("myproperties-preview").d1_databases?.RECHERCHES?.id === "uuid-recherches"
  && ["GESTION_SECRET", "GESTION_COMPTES", "GESTION_ALIX_COMPTES"].every((s) => secretsListes("myproperties-preview").includes(s)));
cas("les secrets que lit le worker public : ACCES_SECRET, MYPROPERTIES_ACCES, GESTION_ALIX_CLE", ["fsp-marbella", "fsp-dubai"].every((p) =>
  ["ACCES_SECRET", "MYPROPERTIES_ACCES", "GESTION_ALIX_CLE"].every((s) => secretsListes(p).includes(s))));
cas("MAPBOX_TOKEN sur le projet du site qui a mapbox seulement", secretsListes("fsp-marbella").includes("MAPBOX_TOKEN")
  && !secretsListes("fsp-dubai").includes("MAPBOX_TOKEN") && !secretsListes("myproperties-preview").includes("MAPBOX_TOKEN"));
cas("--bascule : ni RENDU ni ANNONCES_SOURCE posées", enBascule.etat.patchs.length === 3 && enBascule.etat.patchs.every((p) => !p.corps.deployment_configs.production.env_vars));
cas("--bascule : le Worker fsp-taches est affiché, pas lancé (décision 14.11)", enBascule.deploiements.length === 0
  && !enBascule.commandes.some((c) => c.startsWith("deploy"))
  && lignesBascule.some((l) => l.startsWith("wrangler deploy --config ")) && lignesBascule.some((l) => /"name":"fsp-taches"/.test(l))
  && lignesBascule.some((l) => l.includes("--taches")) && !lignesBascule.some((l) => l.includes("TAUX_SANS_IMPORT")));
cas("--bascule à blanc : le Worker fsp-taches, ANNONCES vers fsp-annonces, PHOTOS vers fourseasonsproperties-photos",
  /"name":"fsp-taches"/.test(bascule) && /"database_name":"fsp-annonces","database_id":"<id de fsp-annonces>"/.test(bascule)
  && /"binding":"PHOTOS","bucket_name":"fourseasonsproperties-photos"/.test(bascule));

// Un Worker <préfixe>-taches déjà sur le compte, sans liaison à la base du client : la première ouverture s'arrête (M2).
const workerAilleurs = compte({ workers: { "essai-taches": { bindings: [{ type: "d1", name: "ANNONCES", database_id: "uuid-autre" }] } } });
cas("un Worker essai-taches déjà sur le compte, lié ailleurs, arrête tout, sans --bascule",
  /essai-taches/.test((await refusDe(ouvrirEssai(workerAilleurs)))?.message ?? "") && rien(workerAilleurs));
const workerNu = compte({ workers: { "essai-taches": { bindings: [] } } });
cas("un Worker essai-taches sans liaison arrête tout aussi", (await refusDe(ouvrirEssai(workerNu))) !== null && rien(workerNu));
cas("relancée, le Worker qu'elle a déployé ne l'arrête pas", faux.etat.workers["essai-taches"]?.bindings?.[0]?.database_id === faux.etat.bases["essai-annonces"]
  && (await refusDe(ouvrirEssai(faux))) === null);

// --taches : l'étape du Worker seule (I2).
const tachesABlanc = aBlanc("exemple", "--taches");
cas("--taches à blanc : la configuration et la commande du Worker, rien d'autre",
  /^wrangler deploy --config \S+wrangler\.jsonc$/m.test(tachesABlanc) && /"name":"exemple-taches"/.test(tachesABlanc)
  && /"database_id":"<id de exemple-annonces>"/.test(tachesABlanc) && /"TAUX_SANS_IMPORT":"oui"/.test(tachesABlanc)
  && !/d1 create|r2 bucket|pages project|d1 execute|PATCH|Secrets à poser/.test(tachesABlanc));
const seul = compte({ bases: { "essai-annonces": "uuid-seul" } });
await ouvrirEssai(seul, { taches: true });
cas("--taches : seulement wrangler deploy --config, ni création, ni schéma, ni PATCH",
  seul.commandes.length === 1 && seul.commandes[0].startsWith("deploy --config ") && seul.etat.patchs.length === 0 && seul.schemas.length === 0);
cas("--taches : ANNONCES lue sur le compte, la garde du taux levée",
  seul.deploiements[0].config.d1_databases[0].database_id === "uuid-seul" && seul.deploiements[0].config.vars?.TAUX_SANS_IMPORT === "oui"
  && !fs.existsSync(seul.deploiements[0].dossier));
const sansBase = compte();
cas("--taches : refusée sans la base des annonces sur le compte", /essai-annonces/.test((await refusDe(ouvrirEssai(sansBase, { taches: true })))?.message ?? "") && rien(sansBase));
const fspTaches = fspCompte();
fspTaches.etat.bases["fsp-annonces"] = "uuid-fsp-annonces";
await ouvrir(fsp, { dossier: "fourseasons", taches: true, bascule: true, compte: "compte", wrangler: fspTaches.wrangler, api: fspTaches.api, ecrire: () => {} });
cas("--taches --bascule : le Worker part, la garde du taux reste (sans TAUX_SANS_IMPORT)", fspTaches.commandes.length === 1
  && fspTaches.deploiements[0].config.name === "fsp-taches" && !("vars" in fspTaches.deploiements[0].config) && fspTaches.etat.patchs.length === 0);

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
