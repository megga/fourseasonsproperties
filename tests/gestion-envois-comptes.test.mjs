// Les envois (module envois), le second verrou : le module est allumé dans client.json, seuls les comptes de la liste
// rangée dans R2 (acces/envois-comptes.json) l'ont. Pour tout autre compte, chaque réponse est celle du module éteint,
// et aucune relance ne se pose pour ses clients, même quand un compte de la liste agit dessus.
//
// Usage : node tests/gestion-envois-comptes.test.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const INDEX = path.join(SITE, "gestion", "index.html");
const { indexAvecModules } = await import(pathToFileURL(path.join(SITE, "gestion", "modules.mjs")));
const { CLE_COMPTES } = await import(pathToFileURL(path.join(SITE, "gestion", "alix-panneau.mjs")));
const { CLE_COMPTES_ENVOIS } = await import(pathToFileURL(path.join(SITE, "gestion", "envois-comptes.mjs")));
const { gestion, signer, fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { clientDeLaGestion, composer, lireClient } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));
const { fauxD1, fauxGithub, fauxR2 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

let reussis = 0;
const echecs = [];
function cas(nom, ok, detail = "") {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}${ok || !detail ? "" : ` (${detail})`}`);
}

const SECRET = "s".repeat(40), CLE_ALIX = "a".repeat(40);
const GREG = "gregory-lyonnet", JULIEN = "julien-essai";
const hash = await fabriquerHash("mot-de-passe-de-test");
const R2 = fauxR2(), db = await fauxD1();
fauxGithub(RACINE);
const ALLUME = lireClient("fourseasons").modules, ETEINT = ALLUME.filter((m) => m !== "envois");
const { CLIENT } = composer(lireClient("fourseasons"), "geneve");
const lectures = [];
const PHOTOS = { ...R2, get: (cle, ...a) => { lectures.push(cle); return R2.get(cle, ...a); }, put: R2.put.bind(R2) };
const assets = (modules) => ({
  fetch: async (r) => {
    const chemin = new URL(r.url).pathname;
    if (chemin === "/gestion/" || chemin === "/gestion/index.html") {
      return new Response(indexAvecModules(fs.readFileSync(INDEX, "utf8"), modules), { headers: { "Content-Type": "text/html; charset=utf-8", ETag: '"i"' } });
    }
    if (chemin === "/gestion/client.json") return new Response(JSON.stringify(clientDeLaGestion({ ...CLIENT, modules }), null, 2) + "\n");
    // Les fichiers de app/ partent tous dans le déploiement, module allumé ou non.
    if (/^\/gestion\/app\/[a-z-]+\.(?:js|css)$/.test(chemin)) return new Response(fs.readFileSync(path.join(SITE, chemin)));
    return new Response("absent", { status: 404 });
  },
});
const apres = [];
async function appel(methode, chemin, { courtier = GREG, modules = ALLUME, corps, alix = false } = {}) {
  const env = {
    GESTION_COMPTES: JSON.stringify([{ courtier: GREG, email: "greg@essai.test", role: "admin", hash }, { courtier: JULIEN, email: "julien@essai.test", role: "admin", hash }]),
    GESTION_SECRET: SECRET, GESTION_GITHUB_TOKEN: "jeton", PHOTOS, RECHERCHES: db, ASSETS: assets(modules),
    GESTION_ALIX_CLE: CLE_ALIX, GESTION_ALIX_COMPTES: "greg@essai.test,julien@essai.test",
  };
  const auth = alix ? { Authorization: `Bearer ${CLE_ALIX}`, "X-Gestion-Compte": courtier === GREG ? "greg@essai.test" : "julien@essai.test" }
    : { Cookie: `mp_gestion=${await signer({ c: courtier, exp: Math.floor(Date.now() / 1000) + 600 }, SECRET)}`, Origin: "https://gestion.essai.test" };
  const r = await gestion(new Request("https://gestion.essai.test" + chemin, {
    method: methode, headers: { ...auth, ...(corps ? { "Content-Type": "application/json" } : {}) }, body: corps ? JSON.stringify(corps) : undefined,
  }), env, { modules, attendre: (p) => apres.push(p) });
  while (apres.length) await Promise.all(apres.splice(0));
  const texte = await r.text();
  return { status: r.status, texte, cookie: r.headers.has("Set-Cookie"), json: () => JSON.parse(texte) };
}
const listes = (comptes, panneau = []) => Promise.all([R2.put(CLE_COMPTES_ENVOIS, typeof comptes === "string" ? comptes : JSON.stringify({ comptes })), R2.put(CLE_COMPTES, JSON.stringify({ comptes: panneau }))]);
const relances = (courtier) => db.sqlite.prepare("SELECT count(*) AS n FROM notes WHERE auteur = 'envois' AND courtier = ? AND supprimee_le IS NULL").get(courtier).n;

// Un client de Greg et un de Julien, avant toute liste.
const client = async (courtier, nom) => (await appel("POST", "/api/gestion/clients/recherches", { courtier, corps: { client: { nom }, criteres: { transaction: "vente" } } })).json().recherche?.id;
const deGreg = await client(GREG, "Client De Greg"), deJulien = await client(JULIEN, "Client De Julien");
cas("les deux clients d'essai existent", !!deGreg && !!deJulien);
await appel("GET", "/api/gestion/notes");

const LECTURES = ["/gestion/", "/gestion/index.html", "/gestion/client.json", "/gestion/app/envois.js", "/gestion/app/envois.css", "/gestion/app/vues.js",
  "/api/gestion/donnees", "/api/gestion/clients", "/api/gestion/clients/envois", "/api/gestion/notes", "/api/gestion/notes?depuis=0", "/api/gestion/partenaires"];

console.log("Hors de la liste, rien ne se voit");
for (const [nom, panneau] of [["panneau d'Alix fermé", []], ["panneau d'Alix ouvert", [GREG]]]) {
  await listes([JULIEN], panneau);
  const ecarts = [];
  for (const c of LECTURES) {
    const e = await appel("GET", c, { modules: ETEINT }), a = await appel("GET", c);
    // Le déploiement du module éteint laisse aussi le fichier sur le disque : lui seul change, vers 404.
    if (/app\/envois/.test(c) ? a.status !== 404 : e.status !== a.status || e.texte !== a.texte || e.cookie !== a.cookie) ecarts.push(c);
  }
  cas(`${nom} : page, données, routes et fichiers comme module éteint`, !ecarts.length, ecarts.join(" "));
}
const saisie = { client: { nom: "Personne Neuve" }, reference: "GE-1" };
{
  const r = await appel("POST", "/api/gestion/clients/envois", { corps: saisie });
  cas("la saisie à la main : 404, sans prolonger la session", r.status === 404 && !r.cookie);
  const e = await appel("POST", `/api/gestion/clients/recherches/${deGreg}/envois`, { corps: { reference: "GE-2", rappel: "2099-01-04" } });
  cas("un envoi noté dans la recherche passe, sans relance ni jour gardé", e.status < 300 && relances(GREG) === 0
    && db.sqlite.prepare("SELECT rappel FROM envois WHERE reference = 'GE-2'").get().rappel === null, String(e.status));
  await appel("POST", `/api/gestion/clients/recherches/${deGreg}/envois`, { alix: true, corps: { reference: "GE-3" } });
  cas("…ni par Alix, au nom de ce compte", relances(GREG) === 0);
}

console.log("Dans la liste, tout s'ouvre");
{
  const page = await appel("GET", "/gestion/", { courtier: JULIEN });
  cas("la page a les deux lignes des envois", page.texte.includes("app/envois.js") && page.texte.includes("app/envois.css"));
  cas("/donnees et client.json portent le module", [(await appel("GET", "/api/gestion/donnees", { courtier: JULIEN })).json().client.modules, (await appel("GET", "/gestion/client.json", { courtier: JULIEN })).json().modules].every((m) => m.includes("envois")));
  cas("ses fichiers sont servis", (await appel("GET", "/gestion/app/envois.js", { courtier: JULIEN })).status === 200);
  await appel("POST", `/api/gestion/clients/recherches/${deJulien}/envois`, { courtier: JULIEN, alix: true, corps: { reference: "GE-4" } });
  cas("un envoi à son client pose une relance", relances(JULIEN) === 1);
  cas("la saisie à la main passe", (await appel("POST", "/api/gestion/clients/envois", { courtier: JULIEN, corps: saisie })).status < 300 && relances(JULIEN) === 2);
}
{
  // Julien, admin, voit les clients de Greg : ni ses gestes, ni le rattrapage à la lecture ne posent de relance à Greg.
  await appel("GET", "/api/gestion/clients", { courtier: JULIEN });
  await appel("POST", `/api/gestion/clients/recherches/${deGreg}/envois`, { courtier: JULIEN, corps: { reference: "GE-5" } });
  await appel("GET", "/api/gestion/clients", { courtier: JULIEN });
  cas("aucune relance au compte de Greg par les gestes de Julien", relances(GREG) === 0, String(relances(GREG)));
}

console.log("La liste");
for (const v of ["{}", "[]", '"x"', "null", '{"comptes":"julien-essai"}', "{cassé"]) {
  await listes(v);
  cas(`liste ${v} : personne ne passe`, (await appel("GET", "/gestion/app/envois.js", { courtier: JULIEN })).status === 404 && !(await appel("GET", "/api/gestion/donnees", { courtier: JULIEN })).json().client.modules.includes("envois"));
}
await listes([JULIEN, GREG]);
await appel("GET", "/api/gestion/clients");
cas("Greg ajouté : l'onglet s'ouvre sans redéploiement, ses envois récents sont rattrapés",
  (await appel("GET", "/api/gestion/donnees")).json().client.modules.includes("envois") && relances(GREG) > 0);
lectures.length = 0;
await appel("GET", "/api/gestion/notes?depuis=0");
await appel("GET", "/gestion/app/vues.js");
await appel("GET", "/api/gestion/partenaires");
cas("la relecture des notes, les partenaires et les scripts ne lisent pas la liste", !lectures.includes(CLE_COMPTES_ENVOIS));

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
