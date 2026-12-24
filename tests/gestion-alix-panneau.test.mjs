// Alix en panneau, lot 1, tâche 1 : les deux verrous. Le module alix-panneau (gestion/modules.mjs) peut être allumé
// dans client.json ; seuls les comptes de la liste rangée dans R2 (acces/alix-panneau-comptes.json) le voient. Pour
// tous les autres, et d'abord pour Greg, la gestion répond comme quand le module est éteint : même statut, même corps.
//
// Les comptes sont des comptes d'essai (gregory-lyonnet, julien-essai), aux adresses en .test.
//
// Usage : node tests/gestion-alix-panneau.test.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const INDEX = path.join(SITE, "gestion", "index.html");
// index.html tel que la gestion le sert à Four Seasons : l'Apparence allumée (V2.15.0), le fichier entier.
// Les envois (lot 5) sont fermés à ces comptes (gestion/envois-comptes.mjs) : leurs deux lignes ne sont pas servies.
const indexServi = () => ["envois", "envoi-match"].reduce((html, f) => html.replace(`<link rel="stylesheet" href="app/${f}.css">\n`, "").replace(`<script src="app/${f}.js"></script>\n`, ""), fs.readFileSync(INDEX, "utf8"));
const { indexAvecModules } = await import(pathToFileURL(path.join(SITE, "gestion", "modules.mjs")));
const { CLE_COMPTES, comptesDuPanneau } = await import(pathToFileURL(path.join(SITE, "gestion", "alix-panneau.mjs")));
const { gestion, signer, fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { clientDeLaGestion, composer, lireClient } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));
const { BIEN_ESSAI, fauxD1, fauxGithub, fauxR2, siteDeTest } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

let reussis = 0;
const echecs = [];
function cas(nom, ok, detail = "") {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}${ok || !detail ? "" : ` (${detail})`}`);
}

// ── L'environnement ─────────────────────────────────────────────

const SECRET = "s".repeat(40);
const CLE_ALIX = "a".repeat(40);
const GREG = "gregory-lyonnet";
const JULIEN = "julien-essai";
const hash = await fabriquerHash("mot-de-passe-de-test");
const COMPTES = [
  { courtier: GREG, email: "greg@essai.test", role: "admin", hash },
  { courtier: JULIEN, email: "julien@essai.test", role: "admin", hash },
  { courtier: "lea-essai", email: "lea@essai.test", role: "courtier", hash },
];
const R2 = fauxR2();
const db = await fauxD1();
fauxGithub(RACINE);
const MODULES_ALLUMES = lireClient("fourseasons").modules;
// Sans liste des envois, leur module est fermé à tous : éteint, dans les deux cas.
const MODULES_ETEINTS = MODULES_ALLUMES.filter((m) => !["alix-panneau", "envois", "envoi-match"].includes(m));
const MODULES_JULIEN = MODULES_ALLUMES.filter((m) => !["envois", "envoi-match"].includes(m));
const { CLIENT } = composer(lireClient("fourseasons"), "geneve");
const ALIX_JS = fs.readFileSync(path.join(SITE, "gestion", "app", "alix.js"), "utf8");
const ALIX_CSS = fs.readFileSync(path.join(SITE, "gestion", "app", "alix.css"), "utf8");

/** Les fichiers du déploiement, tels que scripts/site-config.mjs les écrit pour cette liste de modules. Les fichiers du
 *  panneau partent dans les deux cas (preparer-site.mjs copie gestion/app/ entier). */
function assets(modules) {
  return {
    fetch: async (r) => {
      const chemin = new URL(r.url).pathname;
      if (chemin === "/gestion/" || chemin === "/gestion/index.html") {
        return new Response(indexAvecModules(fs.readFileSync(INDEX, "utf8"), modules), { headers: { "Content-Type": "text/html; charset=utf-8", ETag: '"index"' } });
      }
      if (chemin === "/gestion/client.json") {
        return new Response(JSON.stringify(clientDeLaGestion({ ...CLIENT, modules }), null, 2) + "\n", { headers: { "Content-Type": "application/json" } });
      }
      if (chemin === "/gestion/app/alix.js") return new Response(ALIX_JS, { headers: { "Content-Type": "text/javascript" } });
      if (chemin === "/gestion/app/alix.css") return new Response(ALIX_CSS, { headers: { "Content-Type": "text/css" } });
      return new Response("absent", { status: 404 });
    },
  };
}
const envDe = (modules, autres = {}) => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: SECRET, GESTION_GITHUB_TOKEN: "jeton", PHOTOS: R2, RECHERCHES: db,
  GESTION_ALIX_CLE: CLE_ALIX, GESTION_ALIX_COMPTES: "greg@essai.test,julien@essai.test",
  ASSETS: assets(modules), ...autres,
});
const liste = (valeur) => (valeur === undefined ? R2.objets.delete(CLE_COMPTES) : R2.put(CLE_COMPTES, valeur));
const cookie = async (courtier) => `mp_gestion=${await signer({ c: courtier, exp: Math.floor(Date.now() / 1000) + 600 }, SECRET)}`;

/** Une requête à la gestion, avec le cookie du compte (ou les en-têtes donnés), module allumé ou éteint. */
async function appel(methode, chemin, { courtier = GREG, modules = MODULES_ALLUMES, entetes = null, corps, env = null } = {}) {
  const url = "https://gestion.essai.test" + chemin;
  const r = await gestion(new Request(url, {
    method: methode,
    headers: entetes ?? { Cookie: await cookie(courtier), Origin: "https://gestion.essai.test", ...(corps ? { "Content-Type": "application/json" } : {}) },
    body: corps,
  }), env ?? envDe(modules), { modules });
  return { status: r.status, corps: await r.text(), cookie: r.headers.has("Set-Cookie") };
}

const REQUETES = [
  ["GET", "/gestion/"],
  ["GET", "/gestion/index.html"],
  ["GET", "/api/gestion/donnees"],
  ["GET", "/gestion/client.json"],
  ["GET", "/gestion/app/alix.js"],
  ["GET", "/gestion/app/alix.css"],
  ["GET", "/api/gestion/alix/conversation"],
  ["POST", "/api/gestion/alix/conversation", JSON.stringify({ texte: "Combien de biens à Cologny ?" })],
  ["GET", "/api/gestion/alix/actions"],
  ["GET", "/api/gestion/alix/actions?bien=x"],
  ["POST", "/api/gestion/alix/actions/a1/annuler", "{}"],
  ["POST", "/api/gestion/alix/actions/a000000000000/annuler", "{}"],
  ["GET", "/api/gestion/alix/a-traiter"],
  ["POST", "/api/gestion/alix/a-traiter/t1", "{}"],
  // « À traiter » (lot 3) : des lignes de la forme réelle, avec leur geste.
  ["POST", "/api/gestion/alix/a-traiter/r-r0123456789", JSON.stringify({ geste: "oui" })],
  ["POST", "/api/gestion/alix/a-traiter/d-0123456789abcdef", JSON.stringify({ geste: "plus-tard" })],
  ["POST", "/api/gestion/alix/a-traiter/v-0123456789abcdef", JSON.stringify({ geste: "ajoute", nom: "Contact Essai" })],
  ["POST", "/api/gestion/alix/a-traiter/m", JSON.stringify({ geste: "oui" })],
  // Les pièces et le tour relu (lot 4) : un dépôt, une pièce, la relecture et l'arrêt d'un tour.
  ["POST", "/api/gestion/alix/pieces?nom=essai.pdf", "%PDF-1.7\n%essai\n"],
  ["GET", "/api/gestion/alix/pieces"],
  ["GET", "/api/gestion/alix/pieces/p0123456789abcdef01234567"],
  ["GET", "/api/gestion/alix/pieces/p0123456789abcdef01234567?telecharger=1"],
  ["GET", "/api/gestion/alix/conversation/tour?tour=0123456789abcdef0123456789abcdef"],
  ["POST", "/api/gestion/alix/conversation/arreter", JSON.stringify({ tour: "0123456789abcdef0123456789abcdef" })],
  // L'envoi préparé (lot 4, tâche 4) : la ligne « Envoyer à … ? » et ses gestes.
  ["POST", "/api/gestion/alix/a-traiter/e-1797580800", JSON.stringify({ geste: "envoyer" })],
  ["POST", "/api/gestion/alix/a-traiter/e-1797580800", JSON.stringify({ geste: "annuler" })],
  // Lot 5 : les traces de Contacts, la relecture des 30 s, les lignes neuves de « À traiter » (visiteur mis en relation sur
  // WhatsApp, « Dans les notes ? »).
  ["GET", "/api/gestion/alix/traces?cible=r0123456789"],
  ["POST", "/api/gestion/alix/traces?cible=r0123456789", "{}"],
  ["GET", "/api/gestion/alix/conversation?relire=1"],
  ["GET", "/api/gestion/alix/conversation?relire=1&avant=1797580800"],
  ["POST", "/api/gestion/alix/a-traiter/w-0123456789abcdef", JSON.stringify({ geste: "oui" })],
  ["POST", "/api/gestion/alix/a-traiter/w-0123456789abcdef", JSON.stringify({ geste: "plus-tard" })],
  ["POST", "/api/gestion/alix/a-traiter/q-m42", JSON.stringify({ geste: "oui" })],
  ["POST", "/api/gestion/alix/a-traiter/q-m42", JSON.stringify({ geste: "non" })],
  // Fiches PDF : le module fiche-pdf, qui ne bouge pas avec le panneau.
  ["GET", "/api/gestion/fiches"],
  // Contacts et Notes, où app/alix.js pose les traces d'Alix (lot 5) : leurs routes ne bougent pas avec le panneau.
  ["GET", "/api/gestion/clients"],
  ["GET", "/api/gestion/partenaires"],
  ["GET", "/api/gestion/notes"],
  ["GET", "/api/gestion/notes?client=r0123456789"],
  ["GET", "/api/gestion/notes?depuis=0"],
];
const ROUTES_DU_MODULE = REQUETES.filter(([, c]) => c.startsWith("/api/gestion/alix/"));
const SCRIPT = '<script src="app/alix.js"></script>';
const modulesDe = (reponse) => JSON.parse(reponse.corps).client.modules;

// ── Le compte de Greg ne voit rien ──────────────────────────────

console.log("Le compte de Greg ne voit rien");
await liste(JSON.stringify({ comptes: [JULIEN] }));
let tout = true;
for (const [methode, chemin, corps] of REQUETES) {
  const eteint = await appel(methode, chemin, { modules: MODULES_ETEINTS, corps });
  const allume = await appel(methode, chemin, { modules: MODULES_ALLUMES, corps });
  const pareil = eteint.status === allume.status && eteint.corps === allume.corps && eteint.cookie === allume.cookie;
  if (!pareil) {
    tout = false;
    console.log(`    ${methode} ${chemin} : éteint ${eteint.status}, allumé ${allume.status}${eteint.corps === allume.corps ? "" : ", corps différent"}${eteint.cookie === allume.cookie ? "" : ", Set-Cookie différent"}`);
  }
}
cas("le compte de Greg ne voit rien : statut, corps et Set-Cookie identiques, module éteint ou allumé hors liste", tout);
const greg = { index: await appel("GET", "/gestion/"), donnees: await appel("GET", "/api/gestion/donnees") };
cas("…index.html sans la ligne du script, le reste tel quel",
  greg.index.status === 200 && !greg.index.corps.includes(SCRIPT) && greg.index.corps === indexServi().replace(SCRIPT + "\n", ""));
cas("…/donnees : les modules dans l'ordre d'avant, sans alix-panneau", JSON.stringify(modulesDe(greg.donnees)) === JSON.stringify(MODULES_ETEINTS));
const routeGreg = await appel("POST", "/api/gestion/alix/conversation", { corps: JSON.stringify({ texte: "Bonjour" }) });
cas("…la route : 404 « Introuvable. », sans Set-Cookie", routeGreg.status === 404 && JSON.parse(routeGreg.corps).erreur === "Introuvable." && !routeGreg.cookie);
const jsGreg = await appel("GET", "/gestion/app/alix.js");
cas("…app/alix.js : 404", jsGreg.status === 404 && !jsGreg.corps.includes("Alix en panneau"));
const clientGreg = await appel("GET", "/gestion/client.json");
cas("…gestion/client.json : octet pour octet celui du module éteint",
  clientGreg.corps === JSON.stringify(clientDeLaGestion({ ...CLIENT, modules: MODULES_ETEINTS }), null, 2) + "\n");

// Ses enregistrements (lot 2) : une baisse de prix et un masquage faits par le compte de Greg répondent comme quand le
// module est éteint, hors sha, et n'écrivent aucune ligne d'alix_actions, même avec un en-tête de tour.
{
  const enregistrer = async (modules) => {
    fauxGithub(RACINE);
    const entetes = { Cookie: await cookie(GREG), Origin: "https://gestion.essai.test", "Content-Type": "application/json", "x-alix-tour": "0123456789abcdef0123456789abcdef" };
    const sha = JSON.parse((await appel("GET", "/api/gestion/donnees", { modules, entetes })).corps).sha;
    const sortie = [];
    for (const [chemin, corps] of [[`/api/gestion/annonces/${BIEN_ESSAI.slug}`, { sha, champs: { prix: { montant: 18000000, devise: "CHF" } } }],
      [`/api/gestion/annonces/${BIEN_ESSAI.slug}/visibilite`, { masquee: true }]]) {
      const r = await appel("PUT", chemin, { modules, entetes, corps: JSON.stringify(corps) });
      const lu = JSON.parse(r.corps);
      delete lu.sha;
      sortie.push([r.status, lu, r.cookie]);
    }
    return sortie;
  };
  const eteint = await enregistrer(MODULES_ETEINTS);
  const allume = await enregistrer(MODULES_ALLUMES);
  let lignes = 0;
  try { lignes = db.sqlite.prepare("SELECT count(*) AS n FROM alix_actions").get().n; } catch {}
  cas("…ses enregistrements (prix, masquage) : même statut et même corps hors sha, aucune ligne écrite",
    eteint.every(([s]) => s === 200) && JSON.stringify(eteint) === JSON.stringify(allume) && lignes === 0, JSON.stringify(allume.map(([s]) => s)));
}

// Les routes neuves du lot 4 en vrai, avec un socle réglé : le tour relu, l'arrêt, la ligne « Envoyer à … ? ». Pour le
// compte de Greg, mêmes réponses que module éteint, et aucun appel au socle ; le compte de la liste a sa ligne.
{
  const PORTE = "https://porte.essai.workers.dev";
  const socle = { SOCLE_URL: PORTE, SOCLE_SITE_CLE: "c".repeat(40), SOCLE_CLIENT: "agence-essai", GESTION_PANNEAU_CLE: "p".repeat(40) };
  const appelsPorte = [];
  const avant = globalThis.fetch;
  globalThis.fetch = async (url, options = {}) => {
    if (!String(url).startsWith(PORTE)) return avant(url, options);
    const chemin = new URL(String(url)).pathname;
    appelsPorte.push(chemin);
    if (chemin.endsWith("/envoi") && (options.method || "GET") === "GET") {
      return new Response(JSON.stringify({ envoi: { nom: "Client Essai", numero: "41790000099", sujet: "", document: "Fiche essai.pdf", quand: 1797580800, slug: null } }));
    }
    if (chemin.endsWith("/envoi")) return new Response(JSON.stringify({ etat: "envoye", nom: "Client Essai", numero: "41790000099", slug: null }));
    if (chemin.endsWith("/conversation") && options.method === "POST") return new Response(JSON.stringify({ en_cours: true }), { status: 202 });
    if (chemin.endsWith("/conversation/tour")) return new Response(JSON.stringify({ en_cours: true, etapes: [{ code: "page", n: 0 }] }));
    if (chemin.endsWith("/conversation/arreter")) return new Response(JSON.stringify({ arrete: true }));
    return new Response(JSON.stringify({ rappels: [], messages: [], personnes: [], suite: null, appels: [{ personne: "41790001111", nom: "Visiteur Essai", quand: 1797580800 }] }));
  };
  await liste(JSON.stringify({ comptes: [JULIEN] }));
  const avecSocle = (modules) => envDe(modules, socle);
  let pareil = true;
  for (const [methode, chemin, corps] of REQUETES.filter(([, c]) => /conversation\/(?:tour|arreter)|conversation\?relire|a-traiter|alix\/traces/.test(c))) {
    const eteint = await appel(methode, chemin, { modules: MODULES_ETEINTS, corps, env: avecSocle(MODULES_ETEINTS) });
    const allume = await appel(methode, chemin, { modules: MODULES_ALLUMES, corps, env: avecSocle(MODULES_ALLUMES) });
    if (eteint.status !== allume.status || eteint.corps !== allume.corps || allume.status !== 404) {
      pareil = false;
      console.log(`    ${methode} ${chemin} : éteint ${eteint.status}, allumé ${allume.status}`);
    }
  }
  cas("…socle réglé : le tour relu, l'arrêt, la relecture, les traces et « À traiter » (lignes envoi, WhatsApp et notes comprises) répondent 404 comme module éteint, sans appel au socle",
    pareil && appelsPorte.length === 0, appelsPorte.join());
  const julienLignes = JSON.parse((await appel("GET", "/api/gestion/alix/a-traiter", { courtier: JULIEN, env: avecSocle(MODULES_ALLUMES) })).corps).lignes;
  const envoiJulien = julienLignes?.find((l) => l.genre === "envoi");
  cas("…le compte de la liste a la ligne « Envoyer à Client Essai ? »", envoiJulien?.question === "Envoyer à Client Essai ?", JSON.stringify(julienLignes));
  cas("…et la ligne « Visite fixée ? » du visiteur mis en relation sur WhatsApp", julienLignes?.some((l) => /^w-[0-9a-f]{16}$/.test(l.id) && l.personne?.nom === "Visiteur Essai"),
    JSON.stringify(julienLignes));
  const lance = await appel("POST", "/api/gestion/alix/conversation", { courtier: JULIEN, corps: JSON.stringify({ texte: "Fais une fiche." }), env: avecSocle(MODULES_ALLUMES) });
  const tour = JSON.parse(lance.corps).tour;
  const relu = await appel("GET", `/api/gestion/alix/conversation/tour?tour=${tour}`, { courtier: JULIEN, env: avecSocle(MODULES_ALLUMES) });
  const reluGreg = await appel("GET", `/api/gestion/alix/conversation/tour?tour=${tour}`, { courtier: GREG, env: avecSocle(MODULES_ALLUMES) });
  const arretGreg = await appel("POST", "/api/gestion/alix/conversation/arreter", { courtier: GREG, corps: JSON.stringify({ tour }), env: avecSocle(MODULES_ALLUMES) });
  const arret = await appel("POST", "/api/gestion/alix/conversation/arreter", { courtier: JULIEN, corps: JSON.stringify({ tour }), env: avecSocle(MODULES_ALLUMES) });
  cas("…le compte de la liste relit et arrête son tour ; Greg, sur ce même tour : 404 « Introuvable. »", lance.status === 202 && relu.status === 200
    && JSON.parse(relu.corps).en_cours === true && arret.status === 200 && JSON.parse(arret.corps).arrete === true
    && reluGreg.status === 404 && arretGreg.status === 404 && JSON.parse(reluGreg.corps).erreur === "Introuvable.", `${lance.status} ${relu.status} ${arret.status} ${reluGreg.status} ${arretGreg.status}`);
  globalThis.fetch = avant;
}

// ── Le compte de la liste voit le module ────────────────────────

console.log("\nLe compte de la liste voit le module");
const julien = {
  index: await appel("GET", "/gestion/", { courtier: JULIEN }),
  donnees: await appel("GET", "/api/gestion/donnees", { courtier: JULIEN }),
  js: await appel("GET", "/gestion/app/alix.js", { courtier: JULIEN }),
  css: await appel("GET", "/gestion/app/alix.css", { courtier: JULIEN }),
  client: await appel("GET", "/gestion/client.json", { courtier: JULIEN }),
  route: await appel("GET", "/api/gestion/alix/conversation", { courtier: JULIEN }),
};
cas("le compte de la liste voit le module : /donnees le porte", JSON.stringify(modulesDe(julien.donnees)) === JSON.stringify(MODULES_JULIEN));
cas("…index.html porte la ligne du script", julien.index.corps.includes(SCRIPT) && julien.index.corps === indexServi());
cas("…app/alix.js et app/alix.css : 200", julien.js.status === 200 && julien.js.corps === ALIX_JS && julien.css.status === 200);
cas("…gestion/client.json porte le module", JSON.parse(julien.client.corps).modules.includes("alix-panneau"));
cas("…la route passe la garde (503 sans socle réglé, pas 404)", julien.route.status === 503, `statut ${julien.route.status}`);
const aTraiterJulien = await appel("GET", "/api/gestion/alix/a-traiter", { courtier: JULIEN });
cas("…« À traiter » passe la garde : 200, {lignes, total}", aTraiterJulien.status === 200 && Array.isArray(JSON.parse(aTraiterJulien.corps).lignes),
  `statut ${aTraiterJulien.status}`);
const lea = await appel("GET", "/api/gestion/alix/conversation", { courtier: "lea-essai" });
await liste(JSON.stringify({ comptes: [JULIEN, "lea-essai"] }));
const leaListee = await appel("GET", "/api/gestion/alix/conversation", { courtier: "lea-essai" });
cas("un courtier, même listé : 404", lea.status === 404 && leaListee.status === 404);

// ── Retrait immédiat ────────────────────────────────────────────

console.log("\nRetrait immédiat");
await liste(JSON.stringify({ comptes: [GREG] }));
const apres = {
  route: await appel("GET", "/api/gestion/alix/conversation", { courtier: JULIEN }),
  donnees: await appel("GET", "/api/gestion/donnees", { courtier: JULIEN }),
  index: await appel("GET", "/gestion/", { courtier: JULIEN }),
};
cas("retrait immédiat : la requête suivante rend 404 sur la route", apres.route.status === 404 && !apres.route.cookie);
cas("…et /donnees sans le module, index.html sans le script",
  JSON.stringify(modulesDe(apres.donnees)) === JSON.stringify(MODULES_ETEINTS) && !apres.index.corps.includes(SCRIPT));

// ── Liste absente ou illisible ──────────────────────────────────

console.log("\nListe absente ou illisible");
for (const [nom, valeur] of [["{}", "{}"], ['"x"', '"x"'], ["objet absent", undefined], ['{"comptes":"julien-essai"}', '{"comptes":"julien-essai"}'],
  ["JSON cassé", "{cassé"], ["[julien-essai]", JSON.stringify([JULIEN])]]) {
  await liste(valeur);
  const route = await appel("GET", "/api/gestion/alix/conversation", { courtier: JULIEN });
  const donnees = await appel("GET", "/api/gestion/donnees", { courtier: JULIEN });
  cas(`liste ${nom} : personne ne passe`, route.status === 404 && JSON.stringify(modulesDe(donnees)) === JSON.stringify(MODULES_ETEINTS)
    && (await comptesDuPanneau({ PHOTOS: R2 })).size === 0);
}
cas("sans seau lié : liste vide", (await comptesDuPanneau({})).size === 0);

// ── Courtier partagé ────────────────────────────────────────────

console.log("\nCourtier partagé");
await liste(JSON.stringify({ comptes: [JULIEN] }));
const partage = envDe(MODULES_ALLUMES, { GESTION_COMPTES: JSON.stringify([...COMPTES, { courtier: JULIEN, email: "autre@essai.test", role: "admin", hash }]) });
const routePartagee = await appel("GET", "/api/gestion/alix/conversation", { courtier: JULIEN, env: partage });
const donneesPartagees = await appel("GET", "/api/gestion/donnees", { courtier: JULIEN, env: partage });
cas("courtier partagé : deux comptes au même courtier listé, aucun ne passe",
  routePartagee.status === 404 && JSON.stringify(modulesDe(donneesPartagees)) === JSON.stringify(MODULES_ETEINTS));

// ── Alix et le jeton ────────────────────────────────────────────

console.log("\nAlix et le jeton");
await liste(JSON.stringify({ comptes: [JULIEN, GREG] }));
const parAlix = (email) => ({ Authorization: `Bearer ${CLE_ALIX}`, "X-Gestion-Compte": email, "Content-Type": "application/json" });
const alixJulien = await appel("POST", "/api/gestion/alix/conversation", { entetes: parAlix("julien@essai.test"), corps: JSON.stringify({ texte: "Bonjour" }) });
const alixDonnees = await appel("GET", "/api/gestion/donnees", { entetes: parAlix("julien@essai.test") });
await liste(JSON.stringify({ comptes: [] }));
const alixHors = await appel("POST", "/api/gestion/alix/conversation", { entetes: parAlix("julien@essai.test"), corps: JSON.stringify({ texte: "Bonjour" }) });
cas("Alix et le jeton : une session d'Alix sur la route du module, 404 dans la liste comme hors liste",
  alixJulien.status === 404 && alixHors.status === 404 && alixJulien.corps === alixHors.corps);
cas("…et /donnees sans le module pour elle", alixDonnees.status === 200 && !modulesDe(alixDonnees).includes("alix-panneau"));
await liste(JSON.stringify({ comptes: [JULIEN] }));
const avecJeton = envDe(MODULES_ALLUMES, { GESTION_JETON: "j".repeat(40) });
const jeton = await appel("GET", "/api/gestion/alix/conversation", { env: avecJeton, entetes: { Authorization: `Jeton ${"j".repeat(40)}`, "X-Gestion-Compte": "julien@essai.test" } });
cas("…le jeton du fichier des annonces n'ouvre pas la route", jeton.status !== 200 && jeton.status !== 503, `statut ${jeton.status}`);

// ── Marbella et Dubaï ───────────────────────────────────────────

console.log("\nMarbella et Dubaï");
for (const [cleSite, domaine] of [["marbella", "fspmarbella.com"], ["dubai", "fspdubai.com"]]) {
  const { SITE: site } = composer(lireClient("fourseasons"), cleSite);
  const dossier = siteDeTest(SITE, undefined, { cleSite });
  const worker = (await import(pathToFileURL(path.join(dossier, "_worker.js")))).default;
  const env = { ASSETS: { fetch: (r) => new Response(`CONTENU:${new URL(r.url).pathname}`, { headers: { "Content-Type": "text/html" } }) } };
  const lire = async (chemin, options = {}) => {
    const r = await worker.fetch(new Request(`https://${domaine}${chemin}`, { headers: { Cookie: await cookie(JULIEN) }, ...options }), env, { waitUntil() {} });
    return { status: r.status, corps: await r.text() };
  };
  const donnees = await lire("/api/gestion/donnees");
  const conversation = await lire("/api/gestion/alix/conversation");
  const poste = await lire("/api/gestion/alix/conversation", { method: "POST", body: JSON.stringify({ texte: "Bonjour" }) });
  cas(`${site.nom} : pas de gestion, et la route du panneau répond comme /api/gestion/donnees`,
    site.gestion === false && donnees.status === 404 && conversation.status === donnees.status && conversation.corps === donnees.corps
    && poste.status === donnees.status && poste.corps === donnees.corps, `${donnees.status} / ${conversation.status} / ${poste.status}`);
  fs.rmSync(dossier, { recursive: true, force: true });
}

// ── Les comptes de l'équipe (GESTION_COMPTES_EQUIPE) ────────────

console.log("\nLes comptes de l'équipe");
await liste(JSON.stringify({ comptes: [JULIEN] }));
const DU_CLIENT = COMPTES.filter((c) => c.courtier !== JULIEN);
const EQUIPIER = { courtier: JULIEN, email: "julien@essai.test", role: "admin", hash };
const envEquipe = (equipe) => envDe(MODULES_ALLUMES, { GESTION_COMPTES: JSON.stringify(DU_CLIENT), GESTION_COMPTES_EQUIPE: equipe });
const connexionDe = async (env, email) => {
  const form = new FormData();
  form.set("email", email);
  form.set("pass", "mot-de-passe-de-test");
  const r = await gestion(new Request("https://gestion.essai.test/gestion/connexion", {
    method: "POST", body: form, headers: { Origin: "https://gestion.essai.test", Accept: "application/json" },
  }), env, { modules: MODULES_ALLUMES });
  return { status: r.status, cookie: r.headers.get("Set-Cookie") || "" };
};
const avecEquipe = envEquipe(JSON.stringify([EQUIPIER]));
const entree = await connexionDe(avecEquipe, "julien@essai.test");
const donneesEquipier = await appel("GET", "/api/gestion/donnees", { courtier: JULIEN, env: avecEquipe });
cas("un compte de l'équipe se connecte, avec son courtier",
  entree.status === 200 && entree.cookie.startsWith("mp_gestion=") && JSON.parse(donneesEquipier.corps).moi.courtier === JULIEN);
cas("…listé, il voit le module", modulesDe(donneesEquipier).includes("alix-panneau"));
cas("…Greg garde la main et ne voit rien",
  (await connexionDe(avecEquipe, "greg@essai.test")).status === 200
  && !modulesDe(await appel("GET", "/api/gestion/donnees", { courtier: GREG, env: avecEquipe })).includes("alix-panneau"));
for (const [nom, valeur] of [["absente", undefined], ["illisible", "{"], ["pas un tableau", "{}"], ["entrée sans empreinte", JSON.stringify([{ ...EQUIPIER, hash: "" }])]]) {
  const env = envEquipe(valeur);
  cas(`équipe ${nom} : aucun compte de plus, Greg se connecte`,
    (await connexionDe(env, "julien@essai.test")).status !== 200 && (await connexionDe(env, "greg@essai.test")).status === 200);
}
const usurpe = envEquipe(JSON.stringify([{ ...EQUIPIER, courtier: GREG }, { ...EQUIPIER, email: "GREG@essai.test" }]));
cas("une entrée de l'équipe au courtier ou à l'e-mail d'un compte du client est écartée",
  (await connexionDe(usurpe, "julien@essai.test")).status !== 200
  && (await appel("GET", "/api/gestion/alix/conversation", { courtier: GREG, env: usurpe })).status === 404);

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
