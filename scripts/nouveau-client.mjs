// Ouvrir un client (tâche 13) : ce que clients/<cle>/client.json demande, créé sur le compte Cloudflare.
//
// Dans l'ordre :
//   1. les bases D1 <cle>-annonces et <cle>-recherches, l'espace R2 <cle>-photos (wrangler) ;
//   2. un projet Pages par site, et un projet <cle>-gestion quand aucun site n'a la gestion (décision 13.4) ;
//   3. SCHEMA (gestion/annonces-d1.mjs) appliqué à <cle>-annonces ;
//   4. sur chaque projet, en production, les liaisons des modules allumés (gestion/modules.mjs, décision 13.2) et les
//      variables ANNONCES_SOURCE=d1 et RENDU=d1, par l'API Pages : wrangler n'a pas de commande pour lier une
//      ressource à un projet Pages ;
//   5. le Worker des tâches : étape à venir tant que workers/taches/ n'existe pas (décision 13.1) ;
//   6. la liste des secrets à poser à la main, selon les modules allumés, et MAPBOX_TOKEN si un site a le drapeau
//      mapbox (décision 13.3). Aucune valeur n'est écrite.
//
// Une ressource qui existe déjà est gardée, et la commande se relance sans rien casser. Un projet déjà lié à d'autres
// ressources, ou dont RENDU ou ANNONCES_SOURCE vaut autre chose que d1 (les projets de Four Seasons, par exemple),
// arrête tout avant la première création : rien n'est changé.
//
// --a-blanc affiche les commandes et les appels sans rien lancer, sans wrangler ni accès au compte. Un client marqué
// « exemple » ne s'ouvre qu'à blanc.
//
// Pour de vrai : wrangler dans le PATH et connecté, CLOUDFLARE_API_TOKEN (Pages, D1 et R2 en écriture) et
// CLOUDFLARE_ACCOUNT_ID dans l'environnement. Voir docs/nouveau-client.md.
//
// Usage : node scripts/nouveau-client.mjs <cle> [--a-blanc]

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { lireClient, valider } from "./site-config.mjs";
import { MODULES, SOCLE, allumes } from "../templates/myproperties/gestion/modules.mjs";
import { SCHEMA } from "../templates/myproperties/gestion/annonces-d1.mjs";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const TACHES = path.join(RACINE, "workers", "taches");

/** Les variables que la commande pose sur chaque projet : le client ouvre en D1, sans pages fabriquées par Python. */
export const VARIABLES = { ANNONCES_SOURCE: "d1", RENDU: "d1" };

/** Les ressources du client, nommées par sa clé. */
export const ressourcesDe = (client) => ({
  annonces: `${client.cle}-annonces`,
  recherches: `${client.cle}-recherches`,
  photos: `${client.cle}-photos`,
});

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
  const secrets = duRegistre(client, "secrets").filter((s) => !(s in VARIABLES));
  if (client.sites.some((s) => s.mapbox === true)) secrets.push("MAPBOX_TOKEN");
  return secrets;
}

/**
 * Chaque liaison des modules allumés et sa ressource : ANNONCES à <cle>-annonces, RECHERCHES et COMPTEURS à
 * <cle>-recherches (décision 13.2), PHOTOS à <cle>-photos, ALIX au service d'Alix du client. ASSETS est fourni par Pages.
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

/** La configuration de production d'un projet : ses liaisons et ses variables, au format de l'API Pages. */
function configuration(liaisons, idDe) {
  const production = { d1_databases: {}, r2_buckets: {}, services: {}, env_vars: {} };
  for (const [nom, { genre, nom: ressource }] of Object.entries(liaisons)) {
    if (genre === "d1") production.d1_databases[nom] = { id: idDe(ressource) };
    else if (genre === "r2") production.r2_buckets[nom] = { name: ressource };
    else production.services[nom] = { service: ressource };
  }
  for (const [nom, valeur] of Object.entries(VARIABLES)) production.env_vars[nom] = { type: "plain_text", value: valeur };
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
 * Ouvre le client : valide son fichier (une erreur avant toute commande), puis déroule les étapes.
 * Options : aBlanc, compte (l'identifiant du compte Cloudflare), wrangler(args) et api(methode, chemin, corps) pour
 * la vraie marche, ecrire(ligne) pour la sortie.
 */
export function ouvrir(client, options = {}) {
  const manque = valider(client);
  if (manque.length) throw new Error(`client ${client?.cle ?? "?"} : champ manquant ${manque.join(", ")}`);
  if (client.exemple === true && !options.aBlanc) throw new Error(`client ${client.cle} : client d'exemple, seulement --a-blanc`);
  if (fs.existsSync(TACHES)) throw new Error("workers/taches/ existe : son déploiement par client reste à écrire ici (tâche 14)");
  return derouler(client, options);
}

async function derouler(client, { aBlanc = false, compte = "<compte>", wrangler, api, ecrire = console.log }) {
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

  ecrire(`Client ${client.cle}${aBlanc ? " (à blanc : rien n'est lancé)" : ""}`);

  // Ce qui existe, et les projets déjà liés ailleurs : rien n'est créé si l'un d'eux contredit ce client.
  const existe = { bases: {}, photos: false, projets: {} };
  if (!aBlanc) {
    for (const base of [r.annonces, r.recherches]) existe.bases[base] = await idDe(base);
    existe.photos = (await lire(`/r2/buckets/${encodeURIComponent(r.photos)}`)) !== null;
    for (const projet of projets) existe.projets[projet] = await lire(`/pages/projects/${encodeURIComponent(projet)}`);
    const pris = [];
    for (const projet of projets) {
      if (!existe.projets[projet]) continue;
      const voulue = configuration(liaisons, (base) => existe.bases[base] ?? "");
      const ecarts = contradictions(existe.projets[projet].deployment_configs?.production, voulue);
      if (ecarts.length) pris.push(`${projet} (${ecarts.join(", ")})`);
    }
    if (pris.length) throw new Error(`déjà lié à d'autres ressources : ${pris.join(" ; ")}. Rien n'est changé.`);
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

  // 4. Les liaisons et les variables de chaque projet.
  const ids = {};
  for (const base of [r.annonces, r.recherches]) {
    ids[base] = aBlanc ? `<id de ${base}>` : await idDe(base);
    if (!ids[base]) throw new Error(`${base} : introuvable après sa création`);
  }
  for (const projet of projets) {
    const corps = { deployment_configs: { production: configuration(liaisons, (base) => ids[base]) } };
    const chemin = `/accounts/${compte}/pages/projects/${encodeURIComponent(projet)}`;
    ecrire(`PATCH ${chemin} ${JSON.stringify(corps)}`);
    if (!aBlanc) {
      const reponse = await api("PATCH", chemin, corps);
      if (!reponse?.success) throw new Error(`${projet} : liaisons refusées (${reponse?.status ?? "?"})`);
    }
  }

  // 5. Le Worker des tâches.
  ecrire("Worker des tâches : à venir (tâche 14)");

  // 6. Les secrets, jamais écrits.
  ecrire(`Secrets à poser sur ${projets.join(", ")}, par wrangler pages secret put <NOM> --project-name=<projet> :`);
  for (const secret of secretsDe(client)) ecrire(`  ${secret}`);
}

/** La vraie marche : wrangler du PATH, l'API de Cloudflare avec le jeton de l'environnement. */
function vraieMarche() {
  const jeton = process.env.CLOUDFLARE_API_TOKEN;
  const compte = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!jeton || !compte) throw new Error("CLOUDFLARE_API_TOKEN et CLOUDFLARE_ACCOUNT_ID sont demandés (ou --a-blanc)");
  const base = process.env.CF_API || "https://api.cloudflare.com/client/v4";
  return {
    compte,
    wrangler: (args) => execFileSync("wrangler", args, { stdio: "inherit" }),
    api: async (methode, chemin, corps) => {
      const reponse = await fetch(base + chemin, {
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
  const aBlanc = args.includes("--a-blanc");
  const reste = args.filter((a) => a !== "--a-blanc");
  if (reste.length !== 1 || reste[0].startsWith("-")) {
    console.error("usage : node scripts/nouveau-client.mjs <cle> [--a-blanc]");
    process.exit(2);
  }
  try {
    const client = lireClient(reste[0]);
    // Un client d'exemple est refusé par ouvrir() avant qu'on demande le jeton.
    await ouvrir(client, aBlanc ? { aBlanc: true } : client.exemple === true ? {} : vraieMarche());
  } catch (e) {
    console.error(`nouveau-client : ${e.message}`);
    process.exit(1);
  }
}
