// Ouvrir un client (tâche 13) : ce que clients/<cle>/client.json demande, créé sur le compte Cloudflare.
//
// Les ressources se nomment <préfixe>-annonces, <préfixe>-recherches et <préfixe>-photos ; le préfixe vaut la clé du
// client, ou ce que donne « ressources » dans client.json, qui peut aussi nommer une ressource à part
// (scripts/site-config.mjs, nomsDesRessources).
//
// Dans l'ordre :
//   1. les bases D1 des annonces et des recherches, l'espace R2 des photos (wrangler) ;
//   2. un projet Pages par site, et un projet <cle>-gestion quand aucun site n'a la gestion (décision 13.4) ;
//   3. SCHEMA (gestion/annonces-d1.mjs) appliqué à la base des annonces ;
//   4. sur chaque projet, en production seulement, les liaisons des modules allumés (gestion/modules.mjs, décision
//      13.2) et les variables ANNONCES_SOURCE=d1 et RENDU=d1, par l'API Pages : wrangler n'a pas de commande pour lier
//      une ressource à un projet Pages ;
//   5. le Worker des tâches : étape à venir tant que workers/taches/ n'existe pas (décision 13.1) ;
//   6. les secrets demandés selon les modules allumés, MAPBOX_TOKEN si un site a le drapeau mapbox (décision 13.3),
//      puis les réglages facultatifs. Aucune valeur n'est écrite.
//
// Une ressource qui existe déjà est gardée, et la commande se relance sans rien casser. Avant la première création,
// elle s'arrête, sans rien changer :
//   - sur un projet qui figure dans le client.json d'un autre client (lu dans clients/*/client.json), à blanc aussi ;
//   - sur un projet existant dont une liaison voulue (ANNONCES, RECHERCHES, COMPTEURS, PHOTOS, ALIX) pointe vers une
//     autre ressource, ou dont ANNONCES_SOURCE ou RENDU, déjà posée, vaut autre chose que d1 en texte clair ;
//   - sans --bascule, sur un projet existant déjà déployé dont RENDU ne vaut pas d1 : un client en service.
//
// --bascule ouvre un client déjà en service (Four Seasons, tâche 16) : elle crée ce qui manque, garde l'existant, pose
// les liaisons et ne pose ni RENDU ni ANNONCES_SOURCE.
//
// --a-blanc affiche les commandes et les appels sans rien lancer, sans wrangler ni accès au compte : chaque création
// y figure, même pour une ressource qui existe déjà. Un client marqué « exemple » ne s'ouvre qu'à blanc.
//
// Pour de vrai : wrangler dans le PATH et connecté, CLOUDFLARE_API_TOKEN (Pages, D1 et R2 en écriture) et
// CLOUDFLARE_ACCOUNT_ID dans l'environnement. Voir docs/nouveau-client.md.
//
// Usage : node scripts/nouveau-client.mjs <cle> [--a-blanc] [--bascule]

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { lireClient, nomsDesRessources, valider } from "./site-config.mjs";
import { MODULES, SOCLE, allumes } from "../templates/myproperties/gestion/modules.mjs";
import { SCHEMA } from "../templates/myproperties/gestion/annonces-d1.mjs";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TACHES = path.join(RACINE, "workers", "taches");
const API = "https://api.cloudflare.com/client/v4";

/** Les variables que la commande pose sur chaque projet, sauf en bascule : le client ouvre en D1. */
export const VARIABLES = { ANNONCES_SOURCE: "d1", RENDU: "d1" };

/** Les réglages du registre qui ont une valeur par défaut, ou dont la gestion se passe : proposés à part. */
export const FACULTATIFS = ["GESTION_GITHUB_TOKEN", "GESTION_DEPOT", "GESTION_BRANCHE", "GEMINI_MODELE", "CADENAS_API", "SOCLE_CLIENT"];

/** Jamais proposé à un nouveau client : l'export vers Git ne sert que pendant la transition de Four Seasons. */
const JAMAIS = ["ANNONCES_EXPORT_GIT"];

/** Les ressources du client (nomsDesRessources de site-config.mjs). */
export const ressourcesDe = (client) => nomsDesRessources(client);

/** Les projets Pages du client : un par site, et <cle>-gestion quand aucun site n'a la gestion. */
export function projetsDe(client) {
  const projets = client.sites.map((s) => s.projet);
  if (!client.sites.some((s) => s.gestion === true)) projets.push(`${client.cle}-gestion`);
  return projets;
}

/** Les noms du socle et des modules allumés, dans l'ordre du registre, sans doublon. */
function duRegistre(client, champ) {
  const on = allumes(client);
  const noms = [...SOCLE[champ], ...Object.entries(MODULES).filter(([m]) => on.has(m)).flatMap(([, d]) => d[champ])];
  return [...new Set(noms)];
}

/** Les secrets à poser à la main : ceux du socle et des modules allumés, MAPBOX_TOKEN si un site a mapbox. */
export function secretsDe(client) {
  const secrets = duRegistre(client, "secrets").filter((s) => !(s in VARIABLES) && !FACULTATIFS.includes(s) && !JAMAIS.includes(s));
  if (client.sites.some((s) => s.mapbox === true)) secrets.push("MAPBOX_TOKEN");
  return secrets;
}

/** Les réglages facultatifs des modules allumés. */
export function facultatifsDe(client) {
  return duRegistre(client, "secrets").filter((s) => FACULTATIFS.includes(s));
}

/**
 * Chaque liaison des modules allumés et sa ressource : ANNONCES à la base des annonces, RECHERCHES et COMPTEURS à la
 * base des recherches (décision 13.2), PHOTOS à l'espace des photos, ALIX au service d'Alix du client. ASSETS est
 * fourni par Pages.
 */
export function liaisonsDe(client) {
  const r = ressourcesDe(client);
  const table = {
    ANNONCES: { genre: "d1", nom: r.annonces },
    RECHERCHES: { genre: "d1", nom: r.recherches },
    COMPTEURS: { genre: "d1", nom: r.recherches },
    PHOTOS: { genre: "r2", nom: r.photos },
    ALIX: { genre: "service", nom: client.alix.service },
  };
  const liaisons = {};
  for (const nom of duRegistre(client, "liaisons")) {
    if (nom === "ASSETS") continue;
    if (!table[nom]) throw new Error(`liaison sans ressource : ${nom} (gestion/modules.mjs)`);
    liaisons[nom] = table[nom];
  }
  return liaisons;
}

/** La configuration de production d'un projet : ses liaisons, et ses variables hors bascule, au format de l'API Pages. */
function configuration(liaisons, idDe, bascule) {
  const production = { d1_databases: {}, r2_buckets: {}, services: {}, env_vars: {} };
  for (const [nom, { genre, nom: ressource }] of Object.entries(liaisons)) {
    if (genre === "d1") production.d1_databases[nom] = { id: idDe(ressource) };
    else if (genre === "r2") production.r2_buckets[nom] = { name: ressource };
    else production.services[nom] = { service: ressource };
  }
  if (!bascule) for (const [nom, valeur] of Object.entries(VARIABLES)) production.env_vars[nom] = { type: "plain_text", value: valeur };
  for (const champ of Object.keys(production)) if (!Object.keys(production[champ]).length) delete production[champ];
  return production;
}

/** Ce qu'un projet existant porte déjà, qui contredit la configuration voulue (noms des liaisons et des variables). */
function contradictions(actuelle, voulue) {
  const ecarts = [];
  const champs = { d1_databases: "id", r2_buckets: "name", services: "service", env_vars: "value" };
  for (const [champ, cle] of Object.entries(champs)) {
    for (const [nom, v] of Object.entries(voulue[champ] || {})) {
      const deja = actuelle?.[champ]?.[nom];
      if (deja && (deja[cle] !== v[cle] || (champ === "env_vars" && deja.type !== "plain_text"))) ecarts.push(nom);
    }
  }
  return ecarts;
}

/** Les projets des autres clients, lus dans le client.json de chaque dossier de clients/ : projet → clé du client. */
export function projetsDesAutres(cle, racine = RACINE) {
  const dossier = path.join(racine, "clients");
  const pris = new Map();
  for (const autre of fs.readdirSync(dossier)) {
    const fichier = path.join(dossier, autre, "client.json");
    if (autre === cle || !fs.existsSync(fichier)) continue;
    const client = JSON.parse(fs.readFileSync(fichier, "utf8"));
    for (const s of Array.isArray(client.sites) ? client.sites : []) pris.set(s.projet, autre);
    if (Array.isArray(client.sites) && !client.sites.some((s) => s.gestion === true)) pris.set(`${client.cle}-gestion`, autre);
  }
  return pris;
}

/**
 * Ouvre le client : vérifie son fichier et ses projets (une erreur avant toute commande), puis déroule les étapes.
 * Options : dossier (la clé du dossier lu, que client.cle doit valoir), aBlanc, bascule, compte (l'identifiant du
 * compte Cloudflare), wrangler(args) et api(methode, chemin, corps) pour la vraie marche, ecrire(ligne) pour la sortie.
 */
export function ouvrir(client, options = {}) {
  const manque = valider(client);
  if (manque.length) throw new Error(`client ${client?.cle ?? "?"} : champ manquant ${manque.join(", ")}`);
  if (client.cle !== options.dossier) throw new Error(`client ${client.cle} : lu dans clients/${options.dossier ?? "?"}/, la clé doit être la même`);
  if (client.exemple === true && !options.aBlanc) throw new Error(`client ${client.cle} : client d'exemple, seulement --a-blanc`);
  if (fs.existsSync(TACHES)) throw new Error("workers/taches/ existe : son déploiement par client reste à écrire ici (tâche 14)");
  const autres = projetsDesAutres(client.cle, options.racine);
  const pris = projetsDe(client).filter((p) => autres.has(p)).map((p) => `${p} (client ${autres.get(p)})`);
  if (pris.length) throw new Error(`projet d'un autre client : ${pris.join(", ")}. Rien n'est changé.`);
  return derouler(client, options);
}

async function derouler(client, { aBlanc = false, bascule = false, compte = "<compte>", wrangler, api, ecrire = console.log }) {
  const r = ressourcesDe(client);
  const projets = projetsDe(client);
  const liaisons = liaisonsDe(client);
  const lancer = async (args) => {
    ecrire(`wrangler ${args.join(" ")}`);
    if (!aBlanc) await wrangler(args);
  };
  const lire = async (chemin) => {
    const reponse = await api("GET", `/accounts/${compte}${chemin}`);
    return reponse?.success ? reponse.result : null;
  };
  const idDe = async (base) => {
    const trouvees = await lire(`/d1/database?name=${encodeURIComponent(base)}`);
    return (Array.isArray(trouvees) ? trouvees : []).find((b) => b.name === base)?.uuid ?? null;
  };

  ecrire(`Client ${client.cle}${bascule ? ", en bascule" : ""}${aBlanc ? " (à blanc : rien n'est lancé)" : ""}`);

  // Ce qui existe, et les projets qui contredisent ce client : rien n'est créé si l'un d'eux le fait.
  const existe = { bases: {}, photos: false, projets: {} };
  if (!aBlanc) {
    for (const base of [r.annonces, r.recherches]) existe.bases[base] = await idDe(base);
    existe.photos = (await lire(`/r2/buckets/${encodeURIComponent(r.photos)}`)) !== null;
    for (const projet of projets) existe.projets[projet] = await lire(`/pages/projects/${encodeURIComponent(projet)}`);
    const refus = [];
    for (const projet of projets) {
      const p = existe.projets[projet];
      if (!p) continue;
      const actuelle = p.deployment_configs?.production;
      const ecarts = contradictions(actuelle, configuration(liaisons, (base) => existe.bases[base] ?? "", bascule));
      if (ecarts.length) refus.push(`${projet} : déjà lié ailleurs (${ecarts.join(", ")})`);
      else if (!bascule && (p.latest_deployment || p.canonical_deployment) && actuelle?.env_vars?.RENDU?.value !== "d1") {
        refus.push(`${projet} : déjà en service sans RENDU=d1 (--bascule)`);
      }
    }
    if (refus.length) throw new Error(`${refus.join(" ; ")}. Rien n'est changé.`);
  }

  // 1. Les bases et l'espace des photos.
  for (const base of [r.annonces, r.recherches]) {
    if (existe.bases[base]) ecrire(`gardée : ${base}`);
    else await lancer(["d1", "create", base]);
  }
  if (existe.photos) ecrire(`gardé : ${r.photos}`);
  else await lancer(["r2", "bucket", "create", r.photos]);

  // 2. Les projets Pages.
  for (const projet of projets) {
    if (existe.projets[projet]) ecrire(`gardé : ${projet}`);
    else await lancer(["pages", "project", "create", projet, "--production-branch=main"]);
  }

  // 3. Le schéma des annonces (CREATE … IF NOT EXISTS : sans effet la deuxième fois).
  const sql = SCHEMA.join(";\n") + ";\n";
  if (aBlanc) ecrire(`wrangler d1 execute ${r.annonces} --remote --file=schema-annonces.sql   (SCHEMA de gestion/annonces-d1.mjs, ${SCHEMA.length} instructions)`);
  else {
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "nouveau-client-"));
    try {
      const fichier = path.join(dossier, "schema-annonces.sql");
      fs.writeFileSync(fichier, sql);
      await lancer(["d1", "execute", r.annonces, "--remote", `--file=${fichier}`]);
    } finally {
      fs.rmSync(dossier, { recursive: true, force: true });
    }
  }

  // 4. Les liaisons de chaque projet, et ses variables hors bascule, en production.
  const ids = {};
  for (const base of [r.annonces, r.recherches]) {
    ids[base] = aBlanc ? `<id de ${base}>` : await idDe(base);
    if (!ids[base]) throw new Error(`${base} : introuvable après sa création`);
  }
  for (const projet of projets) {
    const corps = { deployment_configs: { production: configuration(liaisons, (base) => ids[base], bascule) } };
    const chemin = `/accounts/${compte}/pages/projects/${encodeURIComponent(projet)}`;
    ecrire(`PATCH ${chemin} ${JSON.stringify(corps)}`);
    if (!aBlanc) {
      const reponse = await api("PATCH", chemin, corps);
      if (!reponse?.success) throw new Error(`${projet} : liaisons refusées (${reponse?.status ?? "?"})`);
    }
  }

  // 5. Le Worker des tâches.
  ecrire("Worker des tâches : à venir (tâche 14)");

  // 6. Les secrets et les réglages facultatifs, jamais écrits.
  ecrire(`Secrets à poser sur ${projets.join(", ")}, par wrangler pages secret put <NOM> --project-name=<projet> :`);
  for (const secret of secretsDe(client)) ecrire(`  ${secret}`);
  const facultatifs = facultatifsDe(client);
  if (facultatifs.length) {
    ecrire("Réglages facultatifs :");
    for (const reglage of facultatifs) ecrire(`  ${reglage}`);
  }
}

/** La vraie marche : wrangler du PATH, l'API de Cloudflare avec le jeton de l'environnement. */
function vraieMarche() {
  const jeton = process.env.CLOUDFLARE_API_TOKEN;
  const compte = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!jeton || !compte) throw new Error("CLOUDFLARE_API_TOKEN et CLOUDFLARE_ACCOUNT_ID sont demandés (ou --a-blanc)");
  return {
    compte,
    wrangler: (args) => execFileSync("wrangler", args, { stdio: "inherit" }),
    api: async (methode, chemin, corps) => {
      const reponse = await fetch(API + chemin, {
        method: methode,
        headers: { authorization: `Bearer ${jeton}`, ...(corps ? { "content-type": "application/json" } : {}) },
        ...(corps ? { body: JSON.stringify(corps) } : {}),
      });
      const json = await reponse.json().catch(() => ({}));
      return { ...json, status: reponse.status };
    },
  };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const OPTIONS = ["--a-blanc", "--bascule"];
  const aBlanc = args.includes("--a-blanc");
  const bascule = args.includes("--bascule");
  const reste = args.filter((a) => !OPTIONS.includes(a));
  if (reste.length !== 1 || reste[0].startsWith("-")) {
    console.error("usage : node scripts/nouveau-client.mjs <cle> [--a-blanc] [--bascule]");
    process.exit(2);
  }
  try {
    const client = lireClient(reste[0]);
    // Un client d'exemple est refusé par ouvrir() avant qu'on demande le jeton.
    const marche = aBlanc || client.exemple === true ? {} : vraieMarche();
    await ouvrir(client, { ...marche, dossier: reste[0], aBlanc, bascule });
  } catch (e) {
    console.error(`nouveau-client : ${e.message}`);
    process.exit(1);
  }
}
