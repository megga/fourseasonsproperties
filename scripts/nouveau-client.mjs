// Ouvrir un client (tâche 13) : ce que clients/<cle>/client.json demande, créé sur le compte Cloudflare.
//
// Les ressources se nomment <préfixe>-annonces, <préfixe>-recherches, <préfixe>-compteurs et <préfixe>-photos ; le
// préfixe vaut la clé du client, ou ce que donne « ressources » dans client.json, qui peut aussi nommer une ressource
// à part (scripts/site-config.mjs, nomsDesRessources).
//
// Dans l'ordre :
//   1. les bases D1 des annonces, des recherches et des compteurs, l'espace R2 des photos (wrangler) ;
//   2. un projet Pages par site, et un projet <cle>-gestion quand aucun site n'a la gestion (décision 13.4) ;
//   3. SCHEMA (gestion/annonces-d1.mjs) appliqué à la base des annonces, TABLES (gestion/compteurs.mjs) à celle des
//      compteurs ;
//   4. sur chaque projet, en production seulement, ses liaisons et ses variables, par l'API Pages : wrangler n'a pas de
//      commande pour lier une ressource à un projet Pages. Le projet qui porte la gestion reçoit les liaisons des
//      modules allumés (gestion/modules.mjs, décision 13.2), ANNONCES_SOURCE=d1 et RENDU=d1 ; un projet sans gestion,
//      la part que lit le worker public (PUBLIC de gestion/modules.mjs) et RENDU=d1 ;
//   5. le Worker des tâches, <préfixe>-taches (workers/taches/) : une copie de son modèle wrangler.jsonc, liée à la base
//      des annonces (ANNONCES) et à l'espace des photos (PHOTOS), préparée dans un dossier temporaire avec le site.mjs
//      du client, puis « wrangler deploy --config » ; en --bascule, affiché sans être lancé (décision 14.11). --taches
//      le met à jour ;
//   6. par projet, les secrets demandés selon les modules allumés et la même règle, MAPBOX_TOKEN sur le projet d'un
//      site qui a le drapeau mapbox (décision 13.3), puis les réglages facultatifs. Aucune valeur n'est écrite.
//
// Une ressource qu'un projet du client lie déjà est gardée, et la commande se relance sans rien casser. Avant la
// première création, elle s'arrête, sans rien changer :
//   - sur un projet, une ressource, un Worker des tâches ou un service d'Alix qui figure dans le client.json d'un autre
//     client (lu dans clients/*/client.json), à blanc aussi ;
//   - sur un projet existant dont une liaison voulue (ANNONCES, RECHERCHES, COMPTEURS, PHOTOS, ALIX) pointe vers une
//     autre ressource, ou dont ANNONCES_SOURCE ou RENDU, déjà posée, vaut autre chose que d1 en texte clair ;
//   - sans --bascule, sur une base ou un espace des photos qui existe déjà sur le compte sans qu'un projet du client
//     le lie, ou sur un Worker <préfixe>-taches qui n'est pas lié à la base des annonces du client : il est peut-être à
//     quelqu'un d'autre ;
//   - sans --bascule, sur un projet existant déjà déployé dont RENDU ne vaut pas d1 : un client en service.
//
// --bascule ouvre un client déjà en service (Four Seasons, tâche 16) : elle crée ce qui manque, garde l'existant, pose
// les liaisons et ne pose ni RENDU ni ANNONCES_SOURCE. Le Worker des tâches n'y est qu'affiché : déployé avant l'import
// avec la garde du taux levée, il écrirait le taux dans la base, que l'import refuserait alors comme « déjà en
// service ». Il part après l'import, par --taches.
//
// --a-blanc affiche les commandes et les appels sans rien lancer, sans wrangler ni accès au compte : chaque création
// y figure, même pour une ressource qui existe déjà. Un client marqué « exemple » ne s'ouvre qu'à blanc.
//
// Pour de vrai : wrangler dans le PATH et connecté, CLOUDFLARE_API_TOKEN (Pages, D1, R2 et Workers en écriture) et
// CLOUDFLARE_ACCOUNT_ID dans l'environnement. Voir docs/nouveau-client.md.
//
// --taches ne lance que l'étape 5 : l'identifiant de <préfixe>-annonces lu sur le compte (refusée si la base n'existe
// pas), la copie du Worker des tâches, puis wrangler deploy. Ni création, ni schéma, ni liaison de projet. Elle met le
// Worker à jour, et le déploie chez Four Seasons après l'import (tâche 16, étape 7). Sans --bascule, elle lève la garde
// du taux (TAUX_SANS_IMPORT) : à ne lancer qu'après l'import chez un client en bascule.
//
// Usage : node scripts/nouveau-client.mjs <cle> [--a-blanc] [--bascule] [--taches]

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { composer, lireClient, nomsDesRessources, prefixeDe, valider } from "./site-config.mjs";
import { MODULES, PUBLIC, SOCLE, allumes } from "../templates/myproperties/gestion/modules.mjs";
import { SCHEMA } from "../templates/myproperties/gestion/annonces-d1.mjs";
import { TABLES as SCHEMA_COMPTEURS } from "../templates/myproperties/gestion/compteurs.mjs";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TACHES = path.join(RACINE, "workers", "taches");
const GABARIT = path.join(RACINE, "templates", "myproperties");
const API = "https://api.cloudflare.com/client/v4";

/** Les variables que la commande pose, sauf en bascule : le client ouvre en D1. Des variables en clair, jamais des
 *  secrets : l'étape « RENDU vaut d1 » de deploy-client.yml lit leur valeur. Un projet sans gestion n'a que RENDU. */
export const VARIABLES = { ANNONCES_SOURCE: "d1", RENDU: "d1" };

/** Les réglages du registre qui ont une valeur par défaut, ou dont la gestion se passe : proposés à part. */
// GESTION_JETON : seulement pour tirer et pousser le fichier des annonces (scripts/annonces.mjs).
export const FACULTATIFS = ["GESTION_GITHUB_TOKEN", "GESTION_DEPOT", "GESTION_BRANCHE", "GEMINI_MODELE", "CADENAS_API", "SOCLE_CLIENT", "GESTION_JETON"];

/** Jamais proposé à un nouveau client : l'export vers Git ne sert que pendant la transition de Four Seasons. */
const JAMAIS = ["ANNONCES_EXPORT_GIT"];

/** Les ressources du client (nomsDesRessources de site-config.mjs). */
export const ressourcesDe = (client) => nomsDesRessources(client);

/** Le nom du Worker des tâches du client : <préfixe>-taches (prefixeDe, site-config.mjs). */
export const nomDesTaches = (client) => `${prefixeDe(client)}-taches`;

/**
 * La configuration du Worker des tâches du client : le modèle workers/taches/wrangler.jsonc (ses lignes de commentaire
 * retirées), son nom, ANNONCES vers la base des annonces (idAnnonces : son identifiant) et PHOTOS vers l'espace des photos.
 * Hors bascule, TAUX_SANS_IMPORT=oui : le taux n'attend pas un import que le client ne recevra jamais
 * (workers/taches/index.mjs). En bascule, la variable manque et le taux attend l'import.
 */
export function configurationDesTaches(client, idAnnonces, { bascule = false } = {}) {
  const r = ressourcesDe(client);
  const modele = fs.readFileSync(path.join(TACHES, "wrangler.jsonc"), "utf8").split("\n").filter((l) => !/^\s*\/\//.test(l)).join("\n");
  return {
    ...JSON.parse(modele),
    name: nomDesTaches(client),
    d1_databases: [{ binding: "ANNONCES", database_name: r.annonces, database_id: idAnnonces }],
    r2_buckets: [{ binding: "PHOTOS", bucket_name: r.photos }],
    ...(bascule ? {} : { vars: { TAUX_SANS_IMPORT: "oui" } }),
  };
}

/** Le site.mjs du client pour le Worker des tâches, qui n'en lit que CLIENT (gestion/depot.mjs). */
function siteDesTaches(client) {
  const site = client.sites.find((s) => s.gestion === true) ?? client.sites[0];
  // Sans site, composer() n'a rien à composer : CLIENT comme il le ferait, sans site (sites: []).
  const { sites: _s, ressources: _r, ...champs } = client;
  const { CLIENT, SITE } = site ? composer(client, site.cle) : { CLIENT: { ...champs, sites: [] }, SITE: null };
  return [
    `// Écrit par scripts/nouveau-client.mjs depuis clients/${client.cle}/client.json, pour le Worker des tâches : ne pas éditer à la main.`,
    `export const CLIENT = ${JSON.stringify(CLIENT, null, 2)};`,
    `export const SITE = ${JSON.stringify(SITE, null, 2)};`,
    "",
  ].join("\n");
}

/**
 * Le Worker des tâches du client, prêt à partir dans `dossier` : workers/taches/index.mjs, les modules de gestion/ et
 * de rendu/ qu'il importe, le site.mjs du client (jamais celui du dépôt, décision 14.10) et la configuration. Rend le
 * chemin de la configuration.
 */
function preparerTaches(client, dossier, configuration) {
  const copier = (de, vers) => {
    fs.mkdirSync(vers, { recursive: true });
    for (const f of fs.readdirSync(de)) if (f.endsWith(".mjs") && fs.statSync(path.join(de, f)).isFile()) fs.copyFileSync(path.join(de, f), path.join(vers, f));
  };
  const gabarit = path.join(dossier, "templates", "myproperties");
  copier(path.join(GABARIT, "gestion"), path.join(gabarit, "gestion"));
  copier(path.join(GABARIT, "rendu"), path.join(gabarit, "rendu"));
  fs.writeFileSync(path.join(gabarit, "site.mjs"), siteDesTaches(client));
  const taches = path.join(dossier, "workers", "taches");
  fs.mkdirSync(taches, { recursive: true });
  fs.copyFileSync(path.join(TACHES, "index.mjs"), path.join(taches, "index.mjs"));
  const fichier = path.join(taches, "wrangler.jsonc");
  fs.writeFileSync(fichier, JSON.stringify(configuration, null, 2) + "\n");
  return fichier;
}

/** Les projets Pages du client : un par site, et <cle>-gestion quand aucun site n'a la gestion. */
export function projetsDe(client) {
  const projets = client.sites.map((s) => s.projet);
  if (!client.sites.some((s) => s.gestion === true)) projets.push(`${client.cle}-gestion`);
  return projets;
}

/** Le projet qui porte la gestion : celui du site qui l'a, sinon <cle>-gestion. */
export function projetDeLaGestion(client) {
  return client.sites.find((s) => s.gestion === true)?.projet ?? `${client.cle}-gestion`;
}

/** Les noms du socle et des modules allumés, dans l'ordre du registre, sans doublon. */
function duRegistre(client, champ) {
  const on = allumes(client);
  const noms = [...SOCLE[champ], ...Object.entries(MODULES).filter(([m]) => on.has(m)).flatMap(([, d]) => d[champ])];
  return [...new Set(noms)];
}

/** Facultatif pour ce client : SOCLE_CLIENT ne l'est que si client.json donne alix.socle_client (gestion/socle.mjs). */
const facultatifPour = (client) => (s) => FACULTATIFS.includes(s) && !(s === "SOCLE_CLIENT" && !client.alix?.socle_client);

/** Les secrets à poser à la main : ceux du socle et des modules allumés, MAPBOX_TOKEN si un site a mapbox. */
export function secretsDe(client) {
  const facultatif = facultatifPour(client);
  const secrets = duRegistre(client, "secrets").filter((s) => !(s in VARIABLES) && !facultatif(s) && !JAMAIS.includes(s));
  if (client.sites.some((s) => s.mapbox === true)) secrets.push("MAPBOX_TOKEN");
  return secrets;
}

/** Les réglages facultatifs des modules allumés. */
export function facultatifsDe(client) {
  return duRegistre(client, "secrets").filter(facultatifPour(client));
}

/**
 * Chaque liaison des modules allumés et sa ressource : ANNONCES à la base des annonces, RECHERCHES à celle des
 * recherches, COMPTEURS à celle des compteurs (décision de Julien à la relecture finale, à la place de 13.2), PHOTOS
 * à l'espace des photos, ALIX au service d'Alix du client. ASSETS est fourni par Pages.
 */
export function liaisonsDe(client) {
  const r = ressourcesDe(client);
  const table = {
    ANNONCES: { genre: "d1", nom: r.annonces },
    RECHERCHES: { genre: "d1", nom: r.recherches },
    COMPTEURS: { genre: "d1", nom: r.compteurs },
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

/**
 * Ce que reçoit chaque projet du client, et ce qu'on lui fait poser : [{projet, gestion, liaisons, variables, secrets,
 * facultatifs}]. Le projet qui porte la gestion a tout ; un autre, ce que lit le worker public (PUBLIC de
 * gestion/modules.mjs). MAPBOX_TOKEN va au projet d'un site qui a mapbox, et à lui seul.
 */
export function planDe(client) {
  const liaisons = liaisonsDe(client);
  const secrets = secretsDe(client);
  const facultatifs = facultatifsDe(client);
  const gestion = projetDeLaGestion(client);
  return projetsDe(client).map((projet) => {
    const aLaGestion = projet === gestion;
    const mapbox = client.sites.find((s) => s.projet === projet)?.mapbox === true;
    const garde = (liste) => (nom) => aLaGestion || liste.includes(nom);
    return {
      projet,
      gestion: aLaGestion,
      liaisons: Object.fromEntries(Object.entries(liaisons).filter(([nom]) => garde(PUBLIC.liaisons)(nom))),
      variables: Object.fromEntries(Object.entries(VARIABLES).filter(([nom]) => garde(PUBLIC.secrets)(nom))),
      secrets: secrets.filter((s) => (s === "MAPBOX_TOKEN" ? mapbox : garde(PUBLIC.secrets)(s))),
      facultatifs: facultatifs.filter(garde(PUBLIC.secrets)),
    };
  });
}

/** La configuration de production d'un projet : ses liaisons, et ses variables hors bascule, au format de l'API Pages. */
function configuration({ liaisons, variables }, idDe, bascule) {
  const production = { d1_databases: {}, r2_buckets: {}, services: {}, env_vars: {} };
  for (const [nom, { genre, nom: ressource }] of Object.entries(liaisons)) {
    if (genre === "d1") production.d1_databases[nom] = { id: idDe(ressource) };
    else if (genre === "r2") production.r2_buckets[nom] = { name: ressource };
    else production.services[nom] = { service: ressource };
  }
  if (!bascule) for (const [nom, valeur] of Object.entries(variables)) production.env_vars[nom] = { type: "plain_text", value: valeur };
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

/**
 * Ce que déclarent les autres clients, lu dans le client.json de chaque dossier de clients/ : {projets, ressources,
 * services, workers}, chacun un Map nom → clé du client. Les ressources : bases et espace des photos (nomsDesRessources) ;
 * les services : alix.service ; les workers : le Worker des tâches (nomDesTaches).
 */
export function prisParLesAutres(cle, racine = RACINE) {
  const dossier = path.join(racine, "clients");
  const pris = { projets: new Map(), ressources: new Map(), services: new Map(), workers: new Map() };
  for (const autre of fs.readdirSync(dossier)) {
    const fichier = path.join(dossier, autre, "client.json");
    if (autre === cle || !fs.existsSync(fichier)) continue;
    const client = JSON.parse(fs.readFileSync(fichier, "utf8"));
    const sites = Array.isArray(client.sites) ? client.sites : [];
    for (const s of sites) pris.projets.set(s.projet, autre);
    if (!sites.some((s) => s.gestion === true)) pris.projets.set(`${client.cle}-gestion`, autre);
    for (const nom of Object.values(nomsDesRessources(client))) pris.ressources.set(nom, autre);
    if (typeof client.alix?.service === "string") pris.services.set(client.alix.service, autre);
    pris.workers.set(nomDesTaches(client), autre);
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
  const autres = prisParLesAutres(client.cle, options.racine);
  const pris = [
    ...projetsDe(client).filter((p) => autres.projets.has(p)).map((p) => `projet ${p} (client ${autres.projets.get(p)})`),
    ...Object.values(ressourcesDe(client)).filter((n) => autres.ressources.has(n)).map((n) => `ressource ${n} (client ${autres.ressources.get(n)})`),
    ...(autres.services.has(client.alix.service) ? [`service ${client.alix.service} (client ${autres.services.get(client.alix.service)})`] : []),
    ...(autres.workers.has(nomDesTaches(client)) ? [`Worker ${nomDesTaches(client)} (client ${autres.workers.get(nomDesTaches(client))})`] : []),
  ];
  if (pris.length) throw new Error(`déjà à un autre client : ${pris.join(", ")}. Rien n'est changé.`);
  return derouler(client, options);
}

async function derouler(client, { aBlanc = false, bascule = false, taches: seulesTaches = false, compte = "<compte>", wrangler, api, ecrire = console.log }) {
  const r = ressourcesDe(client);
  const bases = [r.annonces, r.recherches, r.compteurs];
  const plan = planDe(client);
  const projets = plan.map((p) => p.projet);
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

  // L'étape 5 : le Worker des tâches, préparé dans un dossier temporaire, effacé ensuite. En bascule, sans --taches,
  // affiché sans être lancé (décision 14.11) : il ne part qu'après l'import, par --taches.
  const deployerTaches = async (idAnnonces, lancerVraiment) => {
    const taches = configurationDesTaches(client, idAnnonces, { bascule });
    ecrire(`Worker des tâches : ${taches.name}`);
    ecrire(`wrangler.jsonc ${JSON.stringify(taches)}`);
    if (aBlanc || !lancerVraiment) {
      ecrire("wrangler deploy --config <dossier>/workers/taches/wrangler.jsonc");
      if (!lancerVraiment) ecrire(`  non lancé en --bascule : après l'import, node scripts/nouveau-client.mjs ${client.cle} --taches`);
      return;
    }
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "nouveau-client-taches-"));
    try {
      await lancer(["deploy", "--config", preparerTaches(client, dossier, taches)]);
    } finally {
      fs.rmSync(dossier, { recursive: true, force: true });
    }
  };

  ecrire(`Client ${client.cle}${bascule ? ", en bascule" : ""}${seulesTaches ? ", Worker des tâches seul" : ""}${aBlanc ? " (à blanc : rien n'est lancé)" : ""}`);

  // --taches : l'étape 5 seule, sur la base des annonces déjà créée. Ni création, ni schéma, ni liaison de projet.
  if (seulesTaches) {
    const id = aBlanc ? `<id de ${r.annonces}>` : await idDe(r.annonces);
    if (!id) throw new Error(`${r.annonces} : introuvable sur le compte, le client n'est pas ouvert. Rien n'est changé.`);
    await deployerTaches(id, true);
    return;
  }

  // Ce qui existe, et les projets qui contredisent ce client : rien n'est créé si l'un d'eux le fait.
  const existe = { bases: {}, photos: false, projets: {} };
  if (!aBlanc) {
    for (const base of bases) existe.bases[base] = await idDe(base);
    existe.photos = (await lire(`/r2/buckets/${encodeURIComponent(r.photos)}`)) !== null;
    for (const projet of projets) existe.projets[projet] = await lire(`/pages/projects/${encodeURIComponent(projet)}`);
    const worker = bascule ? null : await lire(`/workers/scripts/${encodeURIComponent(nomDesTaches(client))}/settings`);
    const refus = [];
    // Hors bascule, une base ou un espace des photos déjà là n'est gardé que si un projet du client le lie déjà (une
    // ouverture précédente) : sinon, il est peut-être à quelqu'un d'autre.
    if (!bascule) {
      const lie = (champ, cle, valeur) => projets.some((projet) => Object.values(existe.projets[projet]?.deployment_configs?.production?.[champ] ?? {})
        .some((l) => l?.[cle] === valeur));
      for (const base of bases) {
        if (existe.bases[base] && !lie("d1_databases", "id", existe.bases[base])) refus.push(`${base} : existe déjà sur le compte, sans projet du client qui la lie (--bascule)`);
      }
      if (existe.photos && !lie("r2_buckets", "name", r.photos)) refus.push(`${r.photos} : existe déjà sur le compte, sans projet du client qui le lie (--bascule)`);
      // De même pour le Worker des tâches : gardé seulement s'il est lié à la base des annonces du client.
      const id = existe.bases[r.annonces];
      if (worker && !(id && (worker.bindings ?? []).some((l) => l?.type === "d1" && l.name === "ANNONCES" && (l.database_id ?? l.id) === id))) {
        refus.push(`${nomDesTaches(client)} : Worker déjà sur le compte, sans liaison à ${r.annonces} (--bascule)`);
      }
    }
    for (const { projet, ...voulu } of plan) {
      const p = existe.projets[projet];
      if (!p) continue;
      const actuelle = p.deployment_configs?.production;
      const ecarts = contradictions(actuelle, configuration(voulu, (base) => existe.bases[base] ?? "", bascule));
      if (ecarts.length) refus.push(`${projet} : déjà lié ailleurs (${ecarts.join(", ")})`);
      else if (!bascule && (p.latest_deployment || p.canonical_deployment) && actuelle?.env_vars?.RENDU?.value !== "d1") {
        refus.push(`${projet} : déjà en service sans RENDU=d1 (--bascule)`);
      }
    }
    if (refus.length) throw new Error(`${refus.join(" ; ")}. Rien n'est changé.`);
  }

  // 1. Les bases et l'espace des photos.
  for (const base of bases) {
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

  // 3. Les schémas, des annonces et des compteurs (CREATE … IF NOT EXISTS : sans effet la deuxième fois).
  const appliquer = async (base, nom, instructions, origine) => {
    if (aBlanc) {
      ecrire(`wrangler d1 execute ${base} --remote --file=${nom}   (${origine}, ${instructions.length} instructions)`);
      return;
    }
    const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "nouveau-client-"));
    try {
      const fichier = path.join(dossier, nom);
      fs.writeFileSync(fichier, instructions.join(";\n") + ";\n");
      await lancer(["d1", "execute", base, "--remote", `--file=${fichier}`]);
    } finally {
      fs.rmSync(dossier, { recursive: true, force: true });
    }
  };
  await appliquer(r.annonces, "schema-annonces.sql", SCHEMA, "SCHEMA de gestion/annonces-d1.mjs");
  await appliquer(r.compteurs, "schema-compteurs.sql", SCHEMA_COMPTEURS, "TABLES de gestion/compteurs.mjs");

  // 4. Les liaisons de chaque projet, et ses variables hors bascule, en production.
  const ids = {};
  for (const base of bases) {
    ids[base] = aBlanc ? `<id de ${base}>` : await idDe(base);
    if (!ids[base]) throw new Error(`${base} : introuvable après sa création`);
  }
  for (const { projet, ...voulu } of plan) {
    const corps = { deployment_configs: { production: configuration(voulu, (base) => ids[base], bascule) } };
    const chemin = `/accounts/${compte}/pages/projects/${encodeURIComponent(projet)}`;
    ecrire(`PATCH ${chemin} ${JSON.stringify(corps)}`);
    if (!aBlanc) {
      const reponse = await api("PATCH", chemin, corps);
      if (!reponse?.success) throw new Error(`${projet} : liaisons refusées (${reponse?.status ?? "?"})`);
    }
  }

  // 5. Le Worker des tâches.
  await deployerTaches(ids[r.annonces], !bascule);

  // 6. Les secrets et les réglages facultatifs de chaque projet, jamais écrits.
  const lister = (titre, champ) => {
    if (!plan.some((p) => p[champ].length)) return;
    ecrire(titre);
    for (const p of plan) {
      if (!p[champ].length) continue;
      ecrire(`  ${p.projet}`);
      for (const nom of p[champ]) ecrire(`    ${nom}`);
    }
  };
  lister("Secrets à poser, par wrangler pages secret put <NOM> --project-name=<projet> :", "secrets");
  lister("Réglages facultatifs :", "facultatifs");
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
  const OPTIONS = ["--a-blanc", "--bascule", "--taches"];
  const aBlanc = args.includes("--a-blanc");
  const bascule = args.includes("--bascule");
  const taches = args.includes("--taches");
  const reste = args.filter((a) => !OPTIONS.includes(a));
  if (reste.length !== 1 || reste[0].startsWith("-")) {
    console.error("usage : node scripts/nouveau-client.mjs <cle> [--a-blanc] [--bascule] [--taches]");
    process.exit(2);
  }
  try {
    const client = lireClient(reste[0]);
    // Un client d'exemple est refusé par ouvrir() avant qu'on demande le jeton.
    const marche = aBlanc || client.exemple === true ? {} : vraieMarche();
    await ouvrir(client, { ...marche, dossier: reste[0], aBlanc, bascule, taches });
  } catch (e) {
    console.error(`nouveau-client : ${e.message}`);
    process.exit(1);
  }
}
