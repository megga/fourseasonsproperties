// Les modules (tâche 11 bis) : gestion/modules.mjs tient le registre. Chaque route de l'API et chaque script de
// l'application a un propriétaire, le socle ou un seul module ; un client n'allume que les siens. La route d'un module
// éteint rend 404 avant tout autre traitement, ses scripts ne partent pas, ses tables ne se créent pas.
//
// Usage : node tests/modules.test.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const INDEX = path.join(SITE, "gestion", "index.html");
const { MODULES, PUBLIC, SOCLE, allumes, moduleDe, validerModules, indexAvecModules } = await import(pathToFileURL(path.join(SITE, "gestion", "modules.mjs")));
const { gestion, signer, fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { clientDeLaGestion, composer, lireClient, valider } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));
const { fauxD1, fauxGithub, fauxR2 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

// ── Le registre ─────────────────────────────────────────────────

// Les routes que api() reconnaît, avec la route du cadenas servie avant elle : une par forme, tirées des prédicats
// relevantDes* et des tests de actions.mjs (décision 11b.1), avec leur propriétaire attendu (table de la tâche).
const ROUTES = {
  socle: ["/donnees", "/annonces/importer", "/annonces/fichier", "/export"],
  biens: ["/annonces", "/annonces/villa-x", "/annonces/villa-x/photos", "/annonces/villa-x/documents", "/annonces/villa-x/videos",
    "/annonces/villa-x/videos/envoi", "/annonces/villa-x/videos/envoi/fin", "/annonces/villa-x/visibilite", "/annonces/villa-x/legendes",
    "/annonces/villa-x/traduire", "/annonces/villa-x/garder", "/annonces/villa-x/prive", "/annonces/villa-x/pieces",
    "/annonces/villa-x/pieces/plan.pdf", "/annonces/villa-x/pieces/plan.pdf/publier", "/annonces/villa-x/documents/2/interne"],
  sites: ["/cadenas/villa-x", "/acces", "/acces/site", "/acces/cadenas", "/acces/porte/geneve", "/acces/verrou/geneve",
    "/annonces/villa-x/acces", "/annonces/villa-x/cle", "/personnes", "/personnes/0123456789ab", "/personnes/0123456789ab/mot-de-passe", "/personnes/0123456789ab/fermer-sessions",
    "/personnes/0123456789ab/biens/villa-x", "/personnes/commun/geneve", "/personnes/flous"],
  contacts: ["/clients", "/clients/recherches", "/clients/recherches/r0123456789", "/clients/recherches/r0123456789/biens",
    "/clients/recherches/r0123456789/envois", "/clients/recherches/r0123456789/envois/3", "/partenaires", "/partenaires/p0123456789"],
  match: ["/clients/correspondances"],
  "envoi-match": ["/clients/correspondances/envoi", "/clients/correspondances/envoi/etat"],
  notes: ["/notes", "/notes/n0123456789ab", "/notes/n0123456789ab/rappel", "/notes/reglages", "/notes/places", "/notes/groupes",
    "/notes/groupes/g0123456789ab"],
  dictee: ["/dictee", "/dictee/propre"],
  "fiche-pdf": ["/fiches", "/annonces/villa-x/fiche", "/annonces/villa-x/fiche/apercu", "/annonces/villa-x/fiche/traduire",
    "/annonces/villa-x/fiche/remettre", "/annonces/villa-x/pdf"],
  alix: ["/alix/journal", "/alix/reglages", "/resume", "/vitrine", "/vitrine/correspondances"],
  "alix-panneau": ["/alix/conversation", "/alix/actions", "/alix/actions/a1/annuler", "/alix/a-traiter", "/alix/a-traiter/t1", "/alix/pieces",
    "/alix/pieces/p0123456789abcdef01234567", "/alix/conversation/tour", "/alix/conversation/arreter"],
};
const routesDeLApi = () => Object.values(ROUTES).flat();
const proprietaires = (r) => [...(SOCLE.routes.some((x) => x.test(r)) ? ["socle"] : []), ...Object.keys(MODULES).filter((m) => MODULES[m].routes.some((x) => x.test(r)))];
const scriptsDIndex = () => [...fs.readFileSync(INDEX, "utf8").matchAll(/<script src="([^"]+)"><\/script>/g)].map((m) => m[1]);
const proprietairesDuScript = (s) => [...(SOCLE.scripts.includes(s) ? ["socle"] : []), ...Object.keys(MODULES).filter((m) => MODULES[m].scripts.includes(s))];
// Les lignes de index.html du module apparence, coupé chez Four Seasons.
const LIGNES_APPARENCE = ['<link rel="stylesheet" href="app/apparence.css">\n', '<script src="app/apparence-tete.js"></script>\n', '<script src="app/apparence.js"></script>\n'];
const indexGenere = (client) => indexAvecModules(fs.readFileSync(INDEX, "utf8"), client.modules);

// Le jeton de scripts/annonces.mjs (tâche 15) : listé par nouveau-client.mjs sur le projet de la gestion seulement.
cas("GESTION_JETON : un secret du socle, jamais du worker public", SOCLE.secrets.includes("GESTION_JETON") && !PUBLIC.secrets.includes("GESTION_JETON"));
// La clé qui signe le compte du panneau d'Alix (gestion/alix.mjs) : la clé du site est aussi sur les sites publics, celle-ci
// jamais, ni au socle, ni dans un autre module.
cas("GESTION_PANNEAU_CLE : au module alix-panneau seul, jamais au socle ni au worker public",
  MODULES["alix-panneau"].secrets.includes("GESTION_PANNEAU_CLE") && !PUBLIC.secrets.includes("GESTION_PANNEAU_CLE") && !SOCLE.secrets.includes("GESTION_PANNEAU_CLE")
  && Object.entries(MODULES).every(([m, d]) => m === "alix-panneau" || !d.secrets.includes("GESTION_PANNEAU_CLE")));
// Les envois (lot 5, 21.12.2026) : un onzième module, allumé chez Four Seasons, ouvert aux comptes de sa liste seulement.
// L'envoi depuis Match (24.12.2026) : un douzième, de même.
cas("les douze modules du design", Object.keys(MODULES).sort().join() === ["alix", "alix-panneau", "apparence", "biens", "contacts", "dictee", "envoi-match", "envois", "fiche-pdf", "match", "notes", "sites"].join());
const routes = routesDeLApi();
cas("chaque route a un propriétaire, un seul", routes.every((r) => proprietaires(r).length === 1));
for (const r of routes.filter((x) => proprietaires(x).length !== 1)) console.log(`    ${r} : ${proprietaires(r).join(", ") || "aucun"}`);
cas("…celui de la table", Object.entries(ROUTES).every(([m, l]) => l.every((r) => (moduleDe(r) ?? "socle") === m)));
for (const [m, l] of Object.entries(ROUTES)) for (const r of l) if ((moduleDe(r) ?? "socle") !== m) console.log(`    ${r} : ${moduleDe(r)} au lieu de ${m}`);
cas("une route inconnue est au socle", moduleDe("/inconnue") === null && moduleDe("/annonces/villa-x/inconnu") === null);
cas("chaque script de l'application aussi", scriptsDIndex().every((s) => proprietairesDuScript(s).length === 1));
for (const s of scriptsDIndex().filter((x) => proprietairesDuScript(x).length !== 1)) console.log(`    ${s} : ${proprietairesDuScript(s).join(", ") || "aucun"}`);
cas("aucun script du registre hors de index.html", [...SOCLE.scripts, ...Object.values(MODULES).flatMap((m) => m.scripts)].every((s) => scriptsDIndex().includes(s)));
const menus = Object.values(MODULES).flatMap((m) => m.menu);
cas("chaque entrée du menu a un seul module", menus.length === new Set(menus).size);
// Deux tables de l'application recopient le registre (app/ ne lit pas les .mjs) : elles doivent le suivre.
const lireObjet = (fichier, nom) => {
  const m = new RegExp(`const ${nom} = (\\{[\\s\\S]*?\\});`).exec(fs.readFileSync(path.join(SITE, "gestion", "app", fichier), "utf8"));
  return m ? m[1] : "";
};
const vuesDeMenus = new Function(`return ${lireObjet("menus.js", "MODULE_DE_LA_VUE") || "{}"}`)();
// biens est allumé partout (T6) : ses vues n'ont pas de garde ; « reglages » est une fenêtre, pas une vue (T3).
const vuesAttendues = Object.entries(MODULES).filter(([m]) => m !== "biens").flatMap(([m, d]) => d.menu.filter((v) => v !== "reglages").map((v) => `${v}:${m}`)).sort();
cas("app/menus.js : MODULE_DE_LA_VUE suit le menu du registre",
  JSON.stringify(Object.entries(vuesDeMenus).map(([v, m]) => `${v}:${m}`).sort()) === JSON.stringify(vuesAttendues));
const clesScripts = [...lireObjet("socle.js", "SCRIPTS_CHARGES").matchAll(/(?:^|[{,\s])"?([a-z-]+)"?\s*:\s*\(\)/g)].map((m) => m[1]).sort();
cas("app/socle.js : SCRIPTS_CHARGES nomme les modules qui ont des scripts",
  clesScripts.length > 0 && JSON.stringify(clesScripts) === JSON.stringify(Object.keys(MODULES).filter((m) => MODULES[m].scripts.length).sort()));

// Une route que actions.mjs nomme en clair doit être dans la liste d'exemples, avec un seul propriétaire : sinon elle
// passerait la garde sans que personne l'ait rangée.
const texteActions = fs.readFileSync(path.join(SITE, "gestion", "actions.mjs"), "utf8");
const nommees = [...new Set([...[...texteActions.matchAll(/route === "(\/[^"]*)"/g)].map((m) => m[1]),
  ...[...texteActions.matchAll(/sous === "([^"]+)"/g)].map((m) => `/annonces/villa-x/${m[1]}`)])];
const horsListe = nommees.filter((r) => !routes.includes(r) || proprietaires(r).length !== 1);
cas("chaque route nommée dans actions.mjs est rangée, avec un propriétaire", nommees.length > 10 && !horsListe.length);
for (const r of horsListe) console.log(`    ${r} : ${routes.includes(r) ? proprietaires(r).join(", ") || "aucun" : "absente de ROUTES"}`);
cas("chaque module déclare ses secrets et ses liaisons (13.2)", [SOCLE, ...Object.values(MODULES)].every((m) => Array.isArray(m.secrets) && Array.isArray(m.liaisons)));

// ── Les dépendances ─────────────────────────────────────────────

cas("Four Seasons allume tout, les envois compris (ouverts par leur liste de comptes)", allumes(lireClient("fourseasons")).size === Object.keys(MODULES).length);
cas("envois demande contacts et notes", validerModules(["biens", "envois"]).some((e) => e.includes("contacts")) && validerModules(["biens", "contacts", "envois"]).some((e) => e.includes("notes")));
cas("envois éteint : index.html sans app/envois.js ni app/envois.css", ["app/envois.js", "app/envois.css"].every((l) => !indexGenere({ modules: lireClient("fourseasons").modules.filter((m) => m !== "envois") }).includes(l)));
cas("envois allumé : ses deux lignes restent", ["app/envois.js", "app/envois.css"].every((l) => indexGenere(lireClient("fourseasons")).includes(l)));
cas("envoi-match demande match et alix-panneau", ["match", "alix-panneau"].every((d) => validerModules(["biens", "contacts", "envoi-match"]).some((e) => e.includes(d))));
cas("Four Seasons : sa liste est valide", validerModules(lireClient("fourseasons").modules).length === 0);
cas("match sans biens est refusé", validerModules(["match"]).some((e) => e.includes("biens")));
cas("un module inconnu est refusé", validerModules(["biens", "inconnu"]).length === 1);
cas("match demande contacts (T5)", validerModules(["biens", "match"]).some((e) => e.includes("contacts")));
cas("dictee demande notes (11b.6)", validerModules(["biens", "dictee"]).some((e) => e.includes("notes")));
cas("sites et fiche-pdf demandent biens", validerModules(["contacts", "sites", "fiche-pdf"]).filter((e) => e.includes("biens")).length >= 2);
cas("sans biens, refusé (T6)", validerModules(["contacts"]).length === 1);
cas("biens et contacts : valide", validerModules(["biens", "contacts"]).length === 0);
cas("client.json : une liste de modules fausse est nommée", valider({ ...lireClient("fourseasons"), modules: ["biens", "inconnu"] }).some((e) => e.startsWith("modules")));
cas("client.json : sans liste de modules, refusé", valider({ ...lireClient("fourseasons"), modules: undefined }).includes("modules"));
cas("gestion/client.json porte les modules", clientDeLaGestion(composer(lireClient("fourseasons"), "geneve").CLIENT).modules?.length === 12);

// ── Les scripts envoyés ─────────────────────────────────────────

const sansNotes = { modules: ["biens", "contacts"] };
cas("ses scripts ne sont pas envoyés", !indexGenere(sansNotes).includes("app/notes.js") && indexGenere(sansNotes).includes("app/vues.js"));
cas("…ni ceux de match, d'Alix, des sites, de la fiche PDF, de la dictée",
  ["app/match.js", "app/parametres.js", "app/acces.js", "app/fiches.js", "app/dictee.js", "app/notes-fiches.js"].every((s) => !indexGenere(sansNotes).includes(s)));
const sansPanneau = { modules: lireClient("fourseasons").modules.filter((m) => m !== "alix-panneau") };
cas("alix-panneau éteint : index.html sans app/alix.js, le reste tel quel",
  !indexGenere(sansPanneau).includes("app/alix.js")
  && indexGenere(sansPanneau) === fs.readFileSync(INDEX, "utf8").replace('<script src="app/alix.js"></script>\n', ""));
cas("…et ceux du socle restent dans l'ordre", indexGenere(sansNotes).split("\n").filter((l) => l.startsWith("<script src=")).join("\n")
  === fs.readFileSync(INDEX, "utf8").split("\n").filter((l) => l.startsWith("<script src=") && SOCLE.scripts.some((s) => l.includes(`"${s}"`))).join("\n"));
// L'Apparence allumée chez Four Seasons (V2.15.0, Julien, 19.12.2026) : index.html garde ses trois lignes.
cas("Four Seasons : index.html garde les trois lignes de l'Apparence",
  lireClient("fourseasons").modules.includes("apparence")
  && LIGNES_APPARENCE.every((l) => indexGenere(lireClient("fourseasons")).includes(l)));
cas("apparence coupée : index.html sans ses trois lignes, le reste inchangé",
  indexGenere({ modules: lireClient("fourseasons").modules.filter((m) => m !== "apparence") }) === LIGNES_APPARENCE.reduce((t, l) => t.replace(l, ""), fs.readFileSync(INDEX, "utf8")));
cas("apparence allumée : sa feuille et ses deux scripts restent", LIGNES_APPARENCE.every((l) => indexGenere({ modules: [...lireClient("fourseasons").modules, "apparence"] }).includes(l)));

// ── Le serveur ──────────────────────────────────────────────────

const R2 = fauxR2();
const db = await fauxD1();
const github = fauxGithub(RACINE);
const COURTIER = "gregory-lyonnet";
const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: COURTIER, email: "gl@essai.test", role: "admin", hash: await fabriquerHash("mot-de-passe-de-test") }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", PHOTOS: R2, RECHERCHES: db,
  ASSETS: { fetch: (r) => new Response(`CONTENU:${new URL(r.url).pathname}`) },
};
const cookie = async (courtier) => `mp_gestion=${await signer({ c: courtier, exp: Math.floor(Date.now() / 1000) + 600 }, "s".repeat(40))}`;
async function appel(methode, route, courtier, client, corps) {
  const r = await gestion(new Request("https://gestion.essai.test/api/gestion" + route, {
    method: methode,
    headers: { Cookie: await cookie(courtier), ...(corps ? { "Content-Type": "application/json" } : {}) },
    body: corps,
  }), env, { modules: client.modules });
  return { status: r.status, corps: await r.json().catch(() => null) };
}
const tables = async (base) => base.sqlite.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all().map((t) => t.name);
const courtier = COURTIER;
const slug = github.donnees().annonces.find((a) => a.courtier === COURTIER).slug;

// En premier : les bases du processus ne sont pas encore prêtes (recherches-d1.mjs et notes-d1.mjs les gardent prêtes).
const prive = await appel("GET", `/annonces/${slug}/prive`, courtier, { modules: ["biens"] });
cas("T4 : le privé d'un bien répond sans contacts, sans recherches", prive.status === 200 && Array.isArray(prive.corps.recherches) && prive.corps.recherches.length === 0);
cas("T4 : …sans lire ni créer la base des recherches", !(await tables(db)).includes("recherches"));

cas("module éteint : 404", (await appel("GET", "/notes", courtier, sansNotes)).status === 404);
const casse = await appel("POST", "/notes", courtier, sansNotes, "{cassé");
cas("module éteint : 404 aussi en écriture, sans rien lire", casse.status === 404 && casse.corps?.erreur === "Introuvable.");
cas("le cadenas d'un client sans sites : 404 (11b.4)", (await appel("POST", "/cadenas/villa-x", courtier, sansNotes, "{}")).status === 404);
cas("la route de match éteint : 404", (await appel("GET", "/clients/correspondances", courtier, sansNotes)).status === 404);
const cree = await appel("POST", "/clients/recherches", courtier, sansNotes, JSON.stringify({ client: { prenom: "Anne", nom: "Martin" }, notes: "Rappeler lundi" }));
cas("un contact s'enregistre sans notes", cree.status === 201);
const efface = await appel("DELETE", `/clients/recherches/${cree.corps?.recherche?.id}`, courtier, sansNotes);
cas("…et s'efface", efface.status === 200);
cas("module éteint : aucune table créée", !(await tables(db)).some((t) => t.startsWith("notes")));
const aEffacer = github.donnees().annonces.find((a) => a.courtier === COURTIER && a.slug !== slug).slug;
cas("un bien s'efface sans notes", (await appel("DELETE", `/annonces/${aEffacer}`, courtier, sansNotes)).status === 200);
cas("…sans créer de table de notes (11b.6)", !(await tables(db)).some((t) => t.startsWith("notes")));
cas("le socle répond toujours", (await appel("GET", "/donnees", courtier, sansNotes)).status === 200);
const donnees = await appel("GET", "/donnees", courtier, sansNotes);
cas("/donnees dit les modules allumés", JSON.stringify(donnees.corps?.client?.modules) === JSON.stringify(["biens", "contacts"]));
// alix-panneau allumé ne s'ouvre qu'aux comptes de sa liste (tests/gestion-alix-panneau.test.mjs), envois et envoi-match de même (tests/gestion-envois-comptes.test.mjs, tests/gestion-envoi-match.test.mjs) : sans liste, les neuf autres.
cas("Four Seasons : /donnees dit les neuf autres, sans alix-panneau, envois ni envoi-match hors liste",
  JSON.stringify((await appel("GET", "/donnees", courtier, lireClient("fourseasons"))).corps?.client?.modules) === JSON.stringify(lireClient("fourseasons").modules.filter((m) => !["alix-panneau", "envois", "envoi-match"].includes(m))));
cas("Four Seasons : la route des notes répond", (await appel("GET", "/notes", courtier, lireClient("fourseasons"))).status === 200);
cas("Four Seasons : la route de match répond", (await appel("GET", "/clients/correspondances", courtier, lireClient("fourseasons"))).status === 200);

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
