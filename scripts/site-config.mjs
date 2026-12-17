// Le site.mjs d'un projet, tiré du fichier du client (clients/<client>/client.json).
//
// Le worker, la gestion et le rendu importent site.mjs (export const CLIENT, export const SITE) au lieu de nommer le
// client. Le dépôt garde celui de Genève (templates/myproperties/site.mjs), pour que les tests tournent ; chaque
// déploiement écrit le sien dans la copie qui part (scripts/myproperties-site-marbella.py, ouvre_le_worker).
//
// SITE porte les champs du site tels que client.json les donne, et ses quartiers (clients/<client>/quartiers-<site>.json,
// {} sans fichier). Rien de calculé : les empreintes, le taux et les communes se composent à la requête (_worker.js,
// rendu/site-rendu.mjs). CLIENT porte les champs du client, et de chaque site ce que la gestion et la colonne site de
// D1 en lisent.
//
// Pour un site qui a la gestion, le script écrit aussi gestion/client.json ({nom, sites: [{cle, domaine}], modules}),
// et retire de gestion/index.html les scripts des modules éteints (gestion/modules.mjs). Un site sans gestion n'en
// reçoit pas : sa copie ne garde de gestion/ que les modules du worker.
//
// Usage : node scripts/site-config.mjs <client> <site> <dossier>

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { indexAvecModules, validerModules } from "../templates/myproperties/gestion/modules.mjs";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
// Une clé : minuscules, chiffres et tirets, jamais un tiret en tête, 40 caractères au plus.
const CLE = /^(?=.{1,40}$)[a-z0-9][a-z0-9-]*$/;
/** Les rôles des ressources d'un client, chacune nommée <préfixe>-<rôle> sauf nom donné. */
export const ROLES = ["annonces", "recherches", "compteurs", "photos"];

// Les champs exigés, et ceux qui peuvent valoir null (présents quand même).
const CHAMPS_CLIENT = ["cle", "nom", "depot", "courriel_gestion", "gestion.hote", "traduction.contexte", "resume_facette_en", "mots_faibles", "alix.service", "modules", "sites"];
const CHAMPS_SITE = ["cle", "nom", "projet", "domaine", "anciens_domaines", "public", "gestion", "porte", "mapbox", "devise", "localites", "lieu",
  "chiffres", "accroche", "carte_quartier", "phrase", "titre.fr", "titre.en", "h1.fr", "h1.en", "bienvenue", "apercu_source", "logo", "ville"];
const NULLS_PERMIS = new Set(["localites", "bienvenue"]);
// Un nom d'hôte (sans protocole ni chemin), un nom de fichier (sans dossier), un identifiant de mesure d'audience.
const HOTE = /^(?=.{1,253}$)[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/;
const FICHIER = /^[a-z0-9][a-z0-9._-]*\.[a-z0-9]+$/i;
const MESURE = /^G-[A-Z0-9]{4,20}$/;

/**
 * Les noms des ressources du client : « ressources » vaut un préfixe, ou {prefixe, annonces?, recherches?, compteurs?, photos?}.
 * Le préfixe vaut par défaut la clé ; un nom absent vaut <préfixe>-<rôle>.
 */
export function nomsDesRessources(client) {
  const r = client?.ressources;
  const objet = r && typeof r === "object" && !Array.isArray(r) ? r : {};
  const prefixe = prefixeDe(client);
  return Object.fromEntries(ROLES.map((role) => [role, objet[role] ?? `${prefixe}-${role}`]));
}

/** Le préfixe des ressources du client : « ressources » quand c'est un texte, sinon son « prefixe », sinon la clé. */
export function prefixeDe(client) {
  const r = client?.ressources;
  const objet = r && typeof r === "object" && !Array.isArray(r) ? r : {};
  return typeof r === "string" ? r : objet.prefixe ?? client?.cle;
}

/** Le fichier du client, lu tel quel. */
export function lireClient(cle) {
  if (!CLE.test(String(cle))) throw new Error(`client : clé invalide (${cle})`);
  return JSON.parse(fs.readFileSync(path.join(RACINE, "clients", cle, "client.json"), "utf8"));
}

const valeur = (objet, chemin) => chemin.split(".").reduce((o, k) => (o && typeof o === "object" ? o[k] : undefined), objet);

/** Les champs manquants du fichier d'un client, par leur chemin (« sites[0].domaine ») : [] s'il est complet. */
export function valider(client) {
  const manque = [];
  const absent = (objet, champ) => {
    const v = valeur(objet, champ);
    return v === undefined || (v === null && !NULLS_PERMIS.has(champ));
  };
  for (const champ of CHAMPS_CLIENT) if (absent(client, champ)) manque.push(champ);
  // Les noms qui finissent dans une adresse ou un nom de service : de la bonne forme (relecture finale, I).
  const hote = valeur(client, "gestion.hote");
  if (hote !== undefined && hote !== null && !(typeof hote === "string" && HOTE.test(hote))) manque.push("gestion.hote");
  const service = valeur(client, "alix.service");
  if (service !== undefined && service !== null && !(typeof service === "string" && CLE.test(service))) manque.push("alix.service");
  // Facultatif : le nom du client sur le socle MEGGA (gestion/socle.mjs), que SOCLE_CLIENT remplace s'il est posé.
  const surLeSocle = valeur(client, "alix.socle_client");
  if (surLeSocle !== undefined && surLeSocle !== null && !(typeof surLeSocle === "string" && CLE.test(surLeSocle))) manque.push("alix.socle_client");
  // Les modules allumés : connus, et chacun avec ceux qu'il demande (gestion/modules.mjs).
  if (client?.modules !== undefined && client.modules !== null) for (const e of validerModules(client.modules)) manque.push(`modules : ${e}`);
  const sites = Array.isArray(client?.sites) ? client.sites : [];
  sites.forEach((site, i) => {
    for (const champ of CHAMPS_SITE) if (absent(site, champ)) manque.push(`sites[${i}].${champ}`);
    if (site && site.cle !== undefined && !CLE.test(String(site.cle))) manque.push(`sites[${i}].cle`);
    if (site && site.projet !== undefined && !CLE.test(String(site.projet))) manque.push(`sites[${i}].projet`);
    if (site && site.domaine !== undefined && site.domaine !== null && !(typeof site.domaine === "string" && HOTE.test(site.domaine))) manque.push(`sites[${i}].domaine`);
    (Array.isArray(site?.anciens_domaines) ? site.anciens_domaines : []).forEach((a, j) => {
      if (!a || typeof a.domaine !== "string" || !HOTE.test(a.domaine)) manque.push(`sites[${i}].anciens_domaines[${j}].domaine`);
      if (![301, 302].includes(a?.renvoi)) manque.push(`sites[${i}].anciens_domaines[${j}].renvoi`);
    });
    // Les champs facultatifs : absents ou null, sinon de la bonne forme.
    const facultatif = (champ, bon) => {
      const v = site?.[champ];
      if (v !== undefined && v !== null && !bon(v)) manque.push(`sites[${i}].${champ}`);
    };
    facultatif("ancien_domaine", (v) => typeof v === "string" && HOTE.test(v));
    facultatif("pages_dev", (v) => typeof v === "string" && HOTE.test(v) && v.endsWith(".pages.dev"));
    facultatif("fond_porte", (v) => (typeof v === "string" ? FICHIER.test(v)
      : typeof v === "object" && !Array.isArray(v) && FICHIER.test(String(v.video)) && FICHIER.test(String(v.video_mobile))));
  });
  // Les noms des ressources : un préfixe, ou un objet de noms par rôle ; chaque nom composé suit la règle de la clé.
  const r = client?.ressources;
  const avant = manque.length;
  if (r !== undefined && r !== null && typeof r !== "string" && (typeof r !== "object" || Array.isArray(r))) manque.push("ressources");
  else if (r && typeof r === "object") {
    for (const k of Object.keys(r)) if (k !== "prefixe" && !ROLES.includes(k)) manque.push(`ressources.${k} : inconnu`);
  }
  if (manque.length === avant && client?.cle !== undefined) {
    for (const [role, nom] of Object.entries(nomsDesRessources(client))) if (!CLE.test(String(nom))) manque.push(`ressources.${role}`);
  }
  // Le projet <cle>-gestion, quand aucun site n'a la gestion, est celui de la gestion (scripts/nouveau-client.mjs).
  if (!sites.some((s) => s?.gestion === true)) {
    sites.forEach((site, i) => {
      if (site?.projet === `${client?.cle}-gestion`) manque.push(`sites[${i}].projet : réservé à la gestion`);
    });
  }
  if (client?.mesure_audience !== undefined && client.mesure_audience !== null && !MESURE.test(String(client.mesure_audience))) manque.push("mesure_audience");
  // Deux sites ne partagent ni clé, ni projet, ni domaine.
  for (const champ of ["cle", "projet", "domaine"]) {
    const vus = new Set();
    sites.forEach((site, i) => {
      const v = site?.[champ];
      if (v === undefined || v === null) return;
      if (vus.has(v)) manque.push(`sites[${i}].${champ} : doublon`);
      vus.add(v);
    });
  }
  return manque;
}

/** Les quartiers d'un site : clients/<client>/quartiers-<site>.json, {} sans fichier. */
function quartiersDe(cleClient, cleSite) {
  const fichier = path.join(RACINE, "clients", cleClient, `quartiers-${cleSite}.json`);
  return fs.existsSync(fichier) ? JSON.parse(fs.readFileSync(fichier, "utf8")).quartiers : {};
}

/** CLIENT et SITE du site `cleSite` du client donné. */
export function composer(client, cleSite) {
  const manque = valider(client);
  if (manque.length) throw new Error(`client ${client?.cle ?? "?"} : champ manquant ${manque.join(", ")}`);
  const site = client.sites.find((s) => s.cle === cleSite);
  if (!site) throw new Error(`client ${client.cle} : site inconnu (${cleSite})`);
  // Les noms des ressources ne servent qu'à l'ouverture du client (scripts/nouveau-client.mjs) : site.mjs ne les porte pas.
  const { sites, ressources, ...champs } = client;
  const CLIENT = {
    ...champs,
    sites: sites.map((s) => ({ cle: s.cle, domaine: s.domaine, ...(s.domaine_affiche ? { domaine_affiche: s.domaine_affiche } : {}), localites: s.localites })),
  };
  // Un site qui a la gestion renvoie l'adresse en .pages.dev de son projet au domaine (_worker.js, PAGES_DEV) : sans
  // pages_dev dans client.json, celle que Pages donne au projet. Four Seasons l'écrit : son site.mjs ne change pas.
  const pagesDev = site.gestion === true && !site.pages_dev ? { pages_dev: `${site.projet}.pages.dev` } : {};
  const SITE = { ...site, ...pagesDev, quartiers: quartiersDe(client.cle, cleSite) };
  return { CLIENT, SITE };
}

/** Ce que la gestion lit du client (gestion/client.json, et la réponse de /api/gestion/donnees). */
export function clientDeLaGestion(CLIENT) {
  return { nom: CLIENT.nom, sites: CLIENT.sites.map(({ localites, ...s }) => s), modules: CLIENT.modules };
}

/** Le texte de site.mjs pour le site `cleSite` du client `cleClient`. */
export function genere(cleClient, cleSite) {
  const { CLIENT, SITE } = composer(lireClient(cleClient), cleSite);
  return [
    `// Écrit par scripts/site-config.mjs depuis clients/${cleClient}/client.json, site ${cleSite} : ne pas éditer à la main.`,
    `export const CLIENT = ${JSON.stringify(CLIENT, null, 2)};`,
    `export const SITE = ${JSON.stringify(SITE, null, 2)};`,
    "",
  ].join("\n");
}

/** Écrit site.mjs dans le dossier, et gestion/client.json si le site a la gestion. */
export function ecrire(cleClient, cleSite, dossier) {
  const texte = genere(cleClient, cleSite);
  fs.writeFileSync(path.join(dossier, "site.mjs"), texte);
  const { CLIENT, SITE } = composer(lireClient(cleClient), cleSite);
  if (SITE.gestion) {
    fs.mkdirSync(path.join(dossier, "gestion"), { recursive: true });
    fs.writeFileSync(path.join(dossier, "gestion", "client.json"), JSON.stringify(clientDeLaGestion(CLIENT), null, 2) + "\n");
    const index = path.join(dossier, "gestion", "index.html");
    if (fs.existsSync(index)) fs.writeFileSync(index, indexAvecModules(fs.readFileSync(index, "utf8"), CLIENT.modules));
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cleClient, cleSite, dossier] = process.argv.slice(2);
  if (!cleClient || !cleSite || !dossier) {
    console.error("usage : node scripts/site-config.mjs <client> <site> <dossier>");
    process.exit(2);
  }
  try {
    if (!fs.statSync(dossier).isDirectory()) throw new Error(`${dossier} n'est pas un dossier`);
    ecrire(cleClient, cleSite, dossier);
  } catch (e) {
    console.error(`site-config : ${e.message}`);
    process.exit(1);
  }
  console.log(`site.mjs : ${cleClient}, site ${cleSite}`);
}
