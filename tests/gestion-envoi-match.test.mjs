// Un bien envoyé au client depuis Match (module envoi-match, 24.12.2026) : le double verrou, le lecteur de numéro,
// l'aperçu, les contrôles avant l'envoi, la clé unique, les états poussés par le socle, l'inscription dans les Envois, la
// migration. Le socle est simulé : aucun réseau, aucun message. Noms et numéros fictifs.
//
// Usage : node tests/gestion-envoi-match.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const module = (nom) => import(pathToFileURL(path.join(SITE, "gestion", nom)));
const { gestion, fabriquerHash, signer } = await module("serveur.mjs");
const { base: baseRecherches, oublierBase } = await module("recherches-d1.mjs");
const { lireNumero, prixDuMessage, nommeLaRue } = await module("envoi-match.mjs");
const { CLE_COMPTES_ENVOI_MATCH } = await module("envoi-match-comptes.mjs");
const { compteSigne } = await module("alix.mjs");
const { jourPlus, neufHeures } = await module("envois.mjs");
const { lireClient } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));
const { fauxD1, fauxGithub, fauxR2 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

let reussis = 0;
const echecs = [];
function cas(nom, ok, detail = "") {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}${ok || !detail ? "" : ` (${detail})`}`);
}
const S = "\u00a0"; // l'espace insécable du prix
const egaux = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// ── Le lecteur de numéro : une ligne d'essai par ligne du tableau du parcours ──

console.log("Le lecteur de numéro");
for (const [ecrits, telephone, probleme] of [
  [["+41 79 000 11 11", "0041 79 000 11 11", "0041790001111", "+41 (0)79 000 11 11", "+41790001111"], "+41 79 000 11 11", null],
  [["079 000 11 11", "0790001111", "079/000.11.11", "079 000 1111"], "+41 79 000 11 11", null],
  [["0750001111"], "+41 75 000 11 11", null],
  [["0781001111", "078 100 11 11"], "+41 78 100 11 11", null],
  [["+33 6 00 00 00 00", "+33 06 00 00 00 00", "+33 (0)6 00 00 00 00", "0033600000000"], "+33 6 00 00 00 00", null],
  [["06 00 00 00 00"], "06 00 00 00 00", "indicatif"],
  [["022 000 11 11"], "022 000 11 11", "indicatif"],
  [["07 81 00 11 11"], "07 81 00 11 11", "indicatif"],
  [["07.81.00.11.11"], "07.81.00.11.11", "indicatif"],
  [["079 000 11"], "079 000 11", "numero"],
  [["079 000 11 11 / 078 000 11 11"], "079 000 11 11 / 078 000 11 11", "numero"],
  [["+41 79 000 11 11 +41 78 000 11 11"], "+41 79 000 11 11 +41 78 000 11 11", "numero"],
  [["+41 79 000 11"], "+41 79 000 11", "numero"],
  [["+41 79 000 11 11 1"], "+41 79 000 11 11 1", "numero"],
  [["+0 79 000 11 11"], "+0 79 000 11 11", "numero"],
  [["le 079 000 11 11"], "le 079 000 11 11", "numero"],
  [["+971 50 000 1111", "+971 050 000 1111"], "+971 50 000 1111", null],
  [["+44 7700 900000"], "+447700900000", null],
  [["", "   ", null, undefined], "", null],
]) {
  const lus = ecrits.map(lireNumero);
  cas(`${JSON.stringify(ecrits[0])} : ${telephone || "vide"}, ${probleme || "prêt"}`, lus.every((l) => l.telephone === telephone && l.probleme === probleme), JSON.stringify(lus));
}
{
  const colle = lireNumero("\u202a+41 79 000 11 11\u202c"), colle2 = lireNumero("\u200e079\u00a0000\u00a011\u00a011\ufeff");
  cas("un numéro collé : les signes invisibles partent", colle.chiffres === "41790001111" && colle2.telephone === "+41 79 000 11 11");
  cas("les chiffres internationaux seulement quand il est prêt", lireNumero("079 000 11 11").chiffres === "41790001111" && lireNumero("06 00 00 00 00").chiffres === "");
}

console.log("Le prix et la rue");
cas("vente, location, sur demande, absent", egaux(["CHF 6’800’000.-", "CHF 16’500.-/mois", "AED 155’000.-/an", "Prix sur demande", "", null].map(prixDuMessage),
  [`6${S}800${S}000${S}CHF`, `16${S}500${S}CHF par mois`, `155${S}000${S}AED par an`, "prix sur demande", "prix sur demande", "prix sur demande"]));
cas("un titre qui nomme la rue est reconnu, avec ou sans le mot de voie", nommeLaRue("Villa chemin Fictif", "Chemin Fictif 12, 1223 Cologny", "Cologny")
  && nommeLaRue("Le 12 Fictif", "12, ch. Fictif, 1223 Cologny", "Cologny") && nommeLaRue("Byronic at 4 Sample Road", "4 Sample Road, Dubai", "Dubaï"));
cas("…jamais la commune, un quartier ou un mot courant", !nommeLaRue("Villa à Cologny près du lac", "Chemin du Lac 3, 1223 Cologny", "Cologny")
  && !nommeLaRue("Attique à Champel", "Champel, 1206 Genève", "Genève") && !nommeLaRue("Villa", "", "Cologny"));

// ── Le serveur ──

const GREG = "gregory-lyonnet", LEA = "lea-frossard";
const SECRET = "s".repeat(40), CLE_ALIX = "k".repeat(40), CLE_SITE = "c".repeat(40), CLE_PANNEAU = "p".repeat(40);
const D1 = await fauxD1();
const github = fauxGithub(RACINE);
const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: GREG, email: "greg@essai.test", role: "admin", hash: await fabriquerHash("mot-de-passe-de-test") },
    { courtier: LEA, email: "lea@essai.test", role: "courtier", hash: await fabriquerHash("mot-de-passe-de-test") }]),
  GESTION_SECRET: SECRET, GESTION_GITHUB_TOKEN: "jeton", GESTION_ALIX_CLE: CLE_ALIX, GESTION_ALIX_COMPTES: "greg@essai.test,lea@essai.test",
  GESTION_PANNEAU_CLE: CLE_PANNEAU, PHOTOS: fauxR2(), RECHERCHES: D1, SOCLE_URL: "https://porte.socle.test", SOCLE_SITE_CLE: CLE_SITE,
  ASSETS: { fetch: (r) => (new URL(r.url).pathname === "/gestion/client.json" ? new Response(JSON.stringify({ modules: AVEC }, null, 2) + "\n") : new Response("absent", { status: 404 })) },
};
const AVEC = lireClient("fourseasons").modules, SANS = AVEC.filter((m) => m !== "envoi-match");
cas("Four Seasons allume le module", AVEC.includes("envoi-match"));

// Les biens d'essai, posés dans la donnée.
const donnees = github.donnees();
const modele = donnees.annonces.find((a) => a.courtier === GREG && a.photos.length && !a.prive);
const essai = (slug, champs = {}) => ({ ...structuredClone(modele), slug, titre: "Villa contemporaine", localite: "Cologny", localite_slug: "cologny",
  adresse: "Chemin Fictif 12, 1223 Cologny", prix: "CHF 6’800’000.-", reference: "ESSAI-" + slug.toUpperCase(), ...champs });
donnees.annonces.push(essai("villa-a"), essai("villa-b"), essai("villa-c"), essai("villa-d"), essai("villa-e"), essai("villa-f"), essai("villa-g"), essai("villa-h"),
  essai("commune-dite", { titre: "Propriété d’exception à Cologny" }), essai("grand-saconnex", { localite: "Le Grand-Saconnex" }), essai("sur-demande", { prix: "Prix sur demande" }), essai("sans-titre", { titre: " " }), essai("sans-commune", { localite: "" }),
  essai("rue-nommee", { titre: "Villa du 12, chemin Fictif" }), essai("sans-photo", { photos: [] }), essai("location", { prix: "CHF 16’500.-/mois", transaction: "location" }));
donnees.masquees = [essai("masquee"), essai("archivee", { archivee: true })];
github.poser("config/myproperties-objets.json", JSON.stringify(donnees, null, 2) + "\n");

const liste = (cle, comptes) => env.PHOTOS.put(cle, typeof comptes === "string" ? comptes : JSON.stringify({ comptes }));
await liste("acces/envois-comptes.json", [GREG, LEA]);

// Le socle : chaque appel est noté ; `repondre` décide. Le reste ne sort pas.
const git = globalThis.fetch, appels = [], signaux = [];
let repondre = () => ({ etat: "en_route", motif: null });
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === "https://porte.socle.test/site/four-seasons-properties/match") {
    const appelLu = { entetes: init.headers, brut: init.body, corps: JSON.parse(init.body), redirect: init.redirect };
    appels.push(appelLu);
    const r = await repondre(appelLu.corps);
    return r instanceof Response ? r : new Response(JSON.stringify(r), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.startsWith("https://porte.socle.test/")) { signaux.push(u); return new Response("{}", { status: 202 }); }
  if (!u.startsWith("https://api.github.com/")) throw new Error("appel hors de l'essai");
  return git(url, init);
};
// Ce que le serveur écrit au journal, pour y chercher un numéro ou un nom.
const journal = [];
for (const n of ["log", "error", "warn"]) { const vrai = console[n]; console[n] = (...a) => { if (n !== "log") { journal.push(a.map(String).join(" ")); return; } vrai(...a); }; }

const apres = [];
async function appel(methode, route, corps, { modules = AVEC, qui = GREG, alix = false, attendreTout = true, origine = "https://gestion.essai.test" } = {}) {
  const auth = alix ? { Authorization: `Bearer ${CLE_ALIX}`, "X-Gestion-Compte": qui === GREG ? "greg@essai.test" : "lea@essai.test" }
    : { Cookie: `mp_gestion=${await signer({ c: qui, exp: Math.floor(Date.now() / 1000) + 600 }, SECRET)}`, Origin: origine };
  const r = await gestion(new Request("https://gestion.essai.test" + (route.startsWith("/gestion/") ? route : "/api/gestion" + route), {
    method: methode, headers: { ...auth, ...(corps ? { "Content-Type": "application/json" } : {}) }, body: corps ? JSON.stringify(corps) : undefined,
  }), env, { modules, attendre: (p) => apres.push(p) });
  if (attendreTout) while (apres.length) await Promise.all(apres.splice(0));
  const texte = await r.text();
  let lu = null;
  try { lu = JSON.parse(texte); } catch {}
  return { status: r.status, texte, corps: lu, cookie: r.headers.has("Set-Cookie") };
}
const ROUTE = "/clients/correspondances/envoi";
const ligne = (cle) => D1.sqlite.prepare("SELECT * FROM envois_whatsapp WHERE cle = ?").get(cle);
const nombre = (sql, ...v) => D1.sqlite.prepare(sql).get(...v).n;
const jour = (n = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(Date.now() + n * 864e5));
const client = async (c, qui = GREG, criteres = { transaction: "vente", communes: ["Cologny"] }) =>
  (await appel("POST", "/clients/recherches", { client: c, criteres }, { qui })).corps.recherche.id;
const fiche = async (id, qui = GREG) => (await appel("GET", "/clients", null, { qui })).corps.recherches.find((r) => r.id === id);
const apercu = (r, slug, options) => appel("GET", `${ROUTE}?recherche=${r}&slug=${slug}`, null, options);
/** Un envoi comme l'écran le fait : l'aperçu, puis le texte lu renvoyé. */
async function envoyer(recherche, slug, corps = {}, options = {}) {
  const texte = (await apercu(recherche, slug, options)).corps?.texte ?? "?";
  return appel("POST", ROUTE, { recherche, slug, texte, ...corps }, options);
}
const pousser = (cle, etat, { motif = null, reponse = null, qui = GREG, attendreTout = true } = {}) => appel("POST", ROUTE + "/etat", { cle, etat, motif, reponse }, { alix: true, qui, attendreTout });

console.log("Le double verrou");
const marc = await client({ prenom: "Marc", nom: "Dupont", telephone: "079 000 11 11" });
{
  const corps = { recherche: marc, slug: "villa-a", texte: "x" };
  const routes = [["GET", ROUTE], ["GET", `${ROUTE}?recherche=${marc}&slug=villa-a`], ["POST", ROUTE, corps], ["POST", ROUTE + "/etat", { cle: "0".repeat(32), etat: "envoye", motif: null, reponse: null }]];
  const toutes404 = async (options) => {
    const vus = [];
    for (const [m, r, c] of routes) for (const alix of [false, true]) vus.push(await appel(m, r, c, { ...options, alix }));
    return vus.every((v) => v.status === 404 && v.corps?.erreur === "Introuvable." && !v.cookie);
  };
  const lectures = ["/donnees", "/clients", "/clients/correspondances", `/clients/recherches/${marc}/biens`];
  await appel("GET", "/clients/correspondances", null, { modules: SANS }); // les paires se notent à la première lecture
  const eteint = await Promise.all(lectures.map(async (l) => (await appel("GET", l, null, { modules: SANS })).texte));
  cas("module éteint : 404", await toutes404({ modules: SANS }));
  for (const [nom, valeur] of [["liste absente", null], ["liste illisible", "{cassé"], ["liste mal formée", '{"comptes":"gregory-lyonnet"}'], ["compte hors de la liste", [LEA]]]) {
    if (valeur) await liste(CLE_COMPTES_ENVOI_MATCH, valeur);
    cas(`${nom} : 404`, await toutes404({}));
    const ferme = await Promise.all(lectures.map(async (l) => (await appel("GET", l)).texte));
    cas(`${nom} : les réponses existantes sont celles du module éteint`, egaux(ferme, eteint), lectures.filter((_, i) => ferme[i] !== eteint[i]).join(" "));
  }
  cas("hors de la liste, gestion/client.json n'a pas le module", !(await appel("GET", "/gestion/client.json")).corps.modules.includes("envoi-match"));
  const p = await appel("PUT", `/clients/recherches/${marc}`, { client: { accordWhatsapp: true } });
  cas("hors de la liste, l'accord reçu est ignoré, sans champ neuf", p.status === 200 && !("accordWhatsapp" in p.corps.recherche.client)
    && nombre("SELECT COUNT(*) AS n FROM recherches WHERE accord_whatsapp IS NOT NULL") === 0);
  await liste(CLE_COMPTES_ENVOI_MATCH, [GREG, LEA]);
  cas("dans la liste : la route répond, le module est annoncé", (await appel("GET", ROUTE)).status === 200
    && (await appel("GET", "/donnees")).corps.client.modules.includes("envoi-match") && (await appel("GET", "/gestion/client.json")).corps.modules.includes("envoi-match"));
  cas("Alix n'envoie ni ne lit ; la gestion ne pousse pas d'état", (await appel("POST", ROUTE, corps, { alix: true })).status === 403 && (await appel("GET", ROUTE, null, { alix: true })).status === 403
    && (await appel("POST", ROUTE + "/etat", { cle: "0".repeat(32), etat: "envoye", motif: null, reponse: null })).status === 403);
  cas("une autre origine est refusée", (await appel("POST", ROUTE, corps, { origine: "https://ailleurs.test" })).status === 403);
}

console.log("L'aperçu");
const phrase = `Bonjour Marc, un bien correspond à la recherche que vous avez confiée à Four Seasons Properties : Villa contemporaine, Cologny, 6${S}800${S}000${S}CHF.`;
{
  const a = await apercu(marc, "villa-a");
  cas("le texte exact, le numéro en forme, l'accord, le secours sans la phrase des boutons", a.status === 200 && egaux(a.corps,
    { texte: phrase + " Touchez le bouton pour recevoir la fiche.", telephone: "+41 79 000 11 11", accord: false, secours: phrase, probleme: null, erreur: null }), a.texte);
  cas("rien n'est gardé ni appelé par l'aperçu", nombre("SELECT COUNT(*) AS n FROM envois_whatsapp") === 0 && !appels.length && (await fiche(marc)).client.telephone === "079 000 11 11");
  cas("prix sur demande, location", (await apercu(marc, "sur-demande")).corps.texte.includes("Cologny, prix sur demande. Touchez")
    && (await apercu(marc, "location")).corps.texte.includes(`16${S}500${S}CHF par mois. Touchez`));
  cas("la commune : une seule fois quand le titre la dit, sans « à » devant", (await apercu(marc, "commune-dite")).corps.texte.includes(` : Propriété d’exception à Cologny, 6${S}800${S}000${S}CHF. Touchez`)
    && (await apercu(marc, "grand-saconnex")).corps.texte.includes(" : Villa contemporaine, Le Grand-Saconnex, 6"));
  for (const s of ["masquee", "archivee", "sans-photo", "rue-nommee", "sans-titre", "sans-commune"]) {
    const x = await apercu(marc, s);
    cas(`${s} : ni texte ni secours`, x.status === 200 && x.corps.texte === null && x.corps.secours === null, x.texte);
  }
  const toutes = (await Promise.all(["villa-a", "rue-nommee", "masquee"].map((s) => apercu(marc, s)))).map((x) => x.texte).join(" ");
  cas("l'adresse ne sort jamais", !/fictif|1223/i.test(toutes));
  const civ = await client({ nom: "Roux", civilite: "madame" }), nu = await client({ nom: "Roux" });
  cas("sans prénom : la civilité et le nom, sinon le nom", (await apercu(civ, "villa-a")).corps.texte.startsWith("Bonjour Madame Roux, un bien") && (await apercu(nu, "villa-a")).corps.texte.startsWith("Bonjour Roux, un bien"));
  const sans = await apercu(nu, "villa-a");
  cas("sans numéro : champ vide, sans erreur", sans.corps.telephone === "" && sans.corps.probleme === null);
  const fr = await client({ nom: "Blanc", telephone: "06 00 00 00 00" }), court = await client({ nom: "Court", telephone: "079 000 11" });
  const f = (await apercu(fr, "villa-a")).corps, c = (await apercu(court, "villa-a")).corps;
  cas("indicatif manquant, numéro non valide : tel quel, dès l'ouverture", egaux([f.telephone, f.probleme, f.erreur], ["06 00 00 00 00", "indicatif", "Indicatif manquant"])
    && egaux([c.telephone, c.probleme, c.erreur], ["079 000 11", "numero", "Numéro non valide"]));
  cas("bien inconnu, recherche inconnue, illisible : 404, 404, 400", (await apercu(marc, "villa-inventee")).status === 404 && (await apercu("r0123456789", "villa-a")).status === 404
    && (await appel("GET", `${ROUTE}?recherche=${marc}`)).status === 400);
  cas("l'écart de Match vaut aussi pour l'aperçu et l'envoi", await (async () => {
    await appel("GET", "/clients/correspondances");
    await appel("PUT", "/clients/correspondances", { paires: [[marc, "villa-h"]], ecartee: true });
    const x = await apercu(marc, "villa-h"), e = await appel("POST", ROUTE, { recherche: marc, slug: "villa-h", texte: "x", accord: true });
    return x.corps.texte === null && x.corps.secours === null && e.status === 400 && e.corps.probleme === "bien" && !appels.length;
  })());
}

console.log("Les contrôles avant l'envoi : rien n'est appelé");
{
  const nu = await client({ prenom: "Anne", nom: "Vide" });
  const refus = async (r, corps, statut, champ, probleme, erreur) => {
    const e = await envoyer(r, "villa-a", corps);
    return e.status === statut && egaux([e.corps.champ, e.corps.probleme, e.corps.erreur], [champ, probleme, erreur]) || (console.log("    " + e.status + " " + e.texte), false);
  };
  cas("sans numéro", await refus(nu, { accord: true }, 400, "telephone", "manquant", "Numéro manquant"));
  cas("champ vidé par le courtier : la fiche ne le remplace pas", await refus(marc, { telephone: " ", accord: true }, 400, "telephone", "manquant", "Numéro manquant"));
  cas("indicatif manquant", await refus(nu, { telephone: "06 00 00 00 00", accord: true }, 400, "telephone", "indicatif", "Indicatif manquant"));
  cas("numéro non valide", await refus(nu, { telephone: "079 000 11", accord: true }, 400, "telephone", "numero", "Numéro non valide"));
  cas("le numéro d'abord, l'accord ensuite", await refus(nu, {}, 400, "telephone", "manquant", "Numéro manquant") && await refus(marc, {}, 400, "accord", "accord", "Accord manquant"));
  cas("un accord qui n'est pas « vrai » ne compte pas", await refus(marc, { accord: "non" }, 400, "accord", "accord", "Accord manquant"));
  const partenaire = await client({ prenom: "Paul", nom: "Martin", telephone: "+41 79 000 22 22", direct: false });
  cas("contact direct : non, refusé avant tout le reste, à l'aperçu aussi", await refus(partenaire, { telephone: "", accord: true }, 400, null, "direct", "Contact direct : Non")
    && (await apercu(partenaire, "villa-a")).corps.probleme === "direct");
  cas("le numéro d'un autre contact du même courtier : son nom", await refus(nu, { telephone: "+41 79 000 11 11", accord: true }, 400, "telephone", "autre", "Numéro de Marc Dupont"));
  const deLea = await client({ prenom: "Zoé", nom: "Secret", telephone: "+41 79 000 33 33" }, LEA);
  cas("celui d'un contact d'un autre courtier : sans son nom", await refus(nu, { telephone: "079 000 33 33", accord: true }, 400, "telephone", "autre", "Numéro d’un autre contact"));
  const flou = await client({ prenom: "Ali", nom: "Flou", telephone: "06 11 11 11 11" });
  cas("un numéro rangé sans indicatif se reconnaît aussi", await refus(nu, { telephone: "+33 6 11 11 11 11", accord: true }, 400, "telephone", "autre", "Numéro de Ali Flou"));
  await appel("POST", "/partenaires", { nom: "Agence", telephone: "+41 (0)79 000 44 44" }, { qui: LEA });
  cas("celui d'un partenaire du carnet", await refus(nu, { telephone: "079 000 44 44", accord: true }, 400, "telephone", "autre", "Numéro d’un partenaire"));
  cas("masqué, archivé, sans photo, rue nommée, sans titre, sans commune : refusés", await (async () => {
    for (const slug of ["masquee", "archivee", "sans-photo", "rue-nommee", "sans-titre", "sans-commune"]) {
      const e = await appel("POST", ROUTE, { recherche: marc, slug, texte: "x", accord: true });
      if (e.status !== 400 || e.corps.probleme !== "bien" || "texte" in e.corps) return false;
    }
    return true;
  })());
  const change = await appel("POST", ROUTE, { recherche: marc, slug: "villa-a", accord: true, texte: phrase.replace("6", "7") });
  cas("le message a changé : 409 et le nouveau texte", change.status === 409 && change.corps.probleme === "texte" && change.corps.texte.startsWith(phrase) && change.corps.secours === phrase);
  cas("la recherche d'un autre courtier : 404, à l'aperçu et à l'envoi", (await apercu(marc, "villa-a", { qui: LEA })).status === 404
    && (await appel("POST", ROUTE, { recherche: marc, slug: "villa-a", texte: "x", accord: true }, { qui: LEA })).status === 404);
  cas("un corps mal formé : 400 ou 404", (await appel("POST", ROUTE, { recherche: 12, slug: ["x"], texte: 3 })).status === 400);
  cas("l'administrateur agit sur les recherches des autres, comme les routes voisines", (await apercu(deLea, "villa-a")).status === 200);
  const { GESTION_PANNEAU_CLE } = env;
  env.GESTION_PANNEAU_CLE = "";
  cas("le socle non réglé : 503, rien d'écrit", (await envoyer(marc, "villa-a", { accord: true })).status === 503);
  env.GESTION_PANNEAU_CLE = GESTION_PANNEAU_CLE;
  cas("aucun appel, aucune ligne, aucune fiche touchée", !appels.length && nombre("SELECT COUNT(*) AS n FROM envois_whatsapp") === 0
    && nombre("SELECT COUNT(*) AS n FROM recherches WHERE accord_whatsapp IS NOT NULL") === 0 && (await fiche(marc)).client.telephone === "079 000 11 11");
  await appel("DELETE", `/clients/recherches/${flou}`);
}

console.log("L'envoi");
let cle;
{
  let pendant = null;
  repondre = async (corps) => {
    // Le socle lit le bien dans la gestion avant de répondre, et la ligne est déjà là.
    pendant = { ligne: ligne(corps.cle), bien: (await appel("GET", `/annonces/${corps.slug}`, null, { alix: true, attendreTout: false })).status };
    return { etat: "en_route", motif: null };
  };
  const e = await envoyer(marc, "villa-a", { accord: true });
  const a = appels.at(-1);
  cle = e.corps?.envoi?.cle;
  cas("200 : en route, une clé de 32 signes", e.status === 200 && e.corps.envoi.etat === "en_route" && /^[0-9a-f]{32}$/.test(cle), e.texte);
  cas("les six champs, ni nom ni recherche", egaux(a.corps, { cle, slug: "villa-a", numero: "+41790001111", langue: "fr",
    variables: ["Marc", `Villa contemporaine, Cologny, 6${S}800${S}000${S}CHF`], texte: phrase + " Touchez le bouton pour recevoir la fiche." }), a.brut);
  const [v, compte, exp] = a.entetes["x-gestion-compte"].split(":");
  cas("la clé du site, le compte signé pour cette route, sans suivre de redirection", a.entetes.authorization === `Bearer ${CLE_SITE}` && v === "v3" && compte === GREG && a.redirect === "manual"
    && await (async () => {
      const vrai = Date.now;
      Date.now = () => (Number(exp) - 120) * 1000;
      try { return await compteSigne(CLE_PANNEAU, GREG, "POST", "/site/match", a.brut) === a.entetes["x-gestion-compte"]; } finally { Date.now = vrai; }
    })());
  cas("la ligne était écrite avant l'appel, et la gestion répondait pendant ce temps", pendant.ligne?.etat === "en_route" && pendant.bien === 200);
  const r = await fiche(marc);
  cas("le numéro en forme et l'accord du jour gardés dans la fiche", r.client.telephone === "+41 79 000 11 11" && r.client.accordWhatsapp === jour() && e.corps.recherche.client.accordWhatsapp === jour());
  cas("rien n'est encore inscrit dans les Envois", r.envois.length === 0);
  const l = await appel("GET", ROUTE);
  cas("la liste : une ligne par paire, ses sept champs", egaux(Object.keys(l.corps.envois[0]), ["cle", "recherche", "slug", "etat", "motif", "reponse", "quand"]) && l.corps.envois.length === 1);
  cas("…jamais celles d'un autre courtier", (await appel("GET", ROUTE, null, { qui: LEA })).corps.envois.length === 0);
  cas("l'aperçu suivant ne redemande pas l'accord", (await apercu(marc, "villa-b")).corps.accord === true);
  repondre = () => ({ etat: "en_route", motif: null });
}

console.log("Une seule clé par envoi en cours");
{
  const anne = await client({ prenom: "Anne", nom: "Double", telephone: "+41 79 000 55 55" });
  const texte = (await apercu(anne, "villa-a")).corps.texte, avant = appels.length;
  const deux = await Promise.all([1, 2].map(() => appel("POST", ROUTE, { recherche: anne, slug: "villa-a", texte, accord: true })));
  cas("deux appels ensemble : une ligne, une clé", deux.every((d) => d.status === 200) && deux[0].corps.envoi.cle === deux[1].corps.envoi.cle
    && new Set(appels.slice(avant).map((a) => a.corps.cle)).size === 1 && nombre("SELECT COUNT(*) AS n FROM envois_whatsapp WHERE recherche = ?", anne) === 1);

  for (const [nom, panne] of [["réponse perdue", () => { throw new TypeError("fetch failed"); }], ["502 du socle", () => new Response("{}", { status: 502 })],
    ["réponse illisible", () => new Response("<html>", { status: 200 })], ["état inconnu", () => ({ etat: "parti", motif: null })]]) {
    const r = await client({ prenom: "Iris", nom: "Panne " + nom });
    repondre = panne;
    const un = await envoyer(r, "villa-a", { telephone: "+41 79 000 66 66", accord: true });
    cas(`${nom} : incertain`, un.status === 200 && un.corps.envoi.etat === "incertain", un.texte);
    if (nom === "réponse perdue") {
      const x = (await apercu(r, "villa-a")).corps;
      cas("…rien dans la fiche, l'aperçu rend le numéro et l'accord de l'essai", (await fiche(r)).client.telephone === "" && !(await fiche(r)).client.accordWhatsapp && x.telephone === "+41 79 000 66 66" && x.accord === true);
      const autre = await envoyer(r, "villa-a", { telephone: "+41 79 000 77 77", accord: true });
      cas("…un autre numéro : 409, rien appelé", autre.status === 409 && autre.corps.champ === "telephone" && autre.corps.erreur === "Sans réponse" && autre.corps.envoi.etat === "incertain");
      repondre = () => ({ etat: "envoye", motif: null });
      const re = await envoyer(r, "villa-a");
      cas("…« Envoyer » de nouveau : la même clé, l'état du socle, la fiche écrite", re.status === 200 && re.corps.envoi.cle === un.corps.envoi.cle && appels.at(-1).corps.cle === un.corps.envoi.cle
        && re.corps.envoi.etat === "envoye" && re.corps.recherche.client.telephone === "+41 79 000 66 66" && re.corps.recherche.client.accordWhatsapp === jour(), re.texte);
      const encore = await envoyer(r, "villa-a");
      cas("…envoyé : 409, rien ne repart", encore.status === 409 && encore.corps.probleme === "etat" && encore.corps.envoi.etat === "envoye");
    }
    await appel("DELETE", `/clients/recherches/${r}`);
  }

  // Une réponse perdue, puis l'état poussé : il prouve que le socle avait pris l'envoi.
  repondre = () => { throw new TypeError("fetch failed"); };
  const leo = await client({ prenom: "Léo", nom: "Tard" });
  const p = await envoyer(leo, "villa-a", { telephone: "079 000 88 88", accord: true });
  await pousser(p.corps.envoi.cle, "envoye");
  cas("un état poussé après une réponse perdue écrit la fiche", (await fiche(leo)).client.telephone === "+41 79 000 88 88" && (await fiche(leo)).client.accordWhatsapp === jour());
  await appel("PUT", `/clients/recherches/${leo}`, { client: { telephone: "+41 79 000 88 99", accordWhatsapp: false } });
  await pousser(p.corps.envoi.cle, "remis");
  cas("…une seule fois : le courtier a corrigé depuis, sa correction reste", (await fiche(leo)).client.telephone === "+41 79 000 88 99" && !(await fiche(leo)).client.accordWhatsapp);

  // L'état arrive avant la réponse.
  repondre = async (corps) => { await pousser(corps.cle, "envoye", { attendreTout: false }); return { etat: "en_route", motif: null }; };
  const vite = await envoyer(marc, "villa-b");
  cas("un état poussé avant la réponse : elle ne le fait pas reculer", vite.corps.envoi.etat === "envoye", vite.texte);

  // Un envoi resté en route : le Worker s'est arrêté avant l'appel, ou le socle ne dit plus rien.
  repondre = () => ({ etat: "en_route", motif: null });
  const c = (await envoyer(marc, "villa-c")).corps.envoi.cle;
  D1.sqlite.prepare("UPDATE envois_whatsapp SET maj = ? WHERE cle = ?").run(new Date(Date.now() - 16 * 60000).toISOString(), c);
  cas("en route sans nouvelles depuis un quart d'heure : rendu incertain", (await appel("GET", ROUTE)).corps.envois.find((x) => x.cle === c).etat === "incertain");
  const repris = await envoyer(marc, "villa-c");
  cas("…« Envoyer » de nouveau, le socle le prend : en route, sous la même clé", repris.corps.envoi?.cle === c && repris.corps.envoi.etat === "en_route", repris.texte);
  repondre = () => { throw new TypeError("fetch failed"); };
  const perdu = await client({ prenom: "Max", nom: "Repris" });
  const p1 = await envoyer(perdu, "villa-a", { telephone: "+41 79 000 17 17", accord: true });
  repondre = () => ({ etat: "en_route", motif: null });
  const p2 = await envoyer(perdu, "villa-a");
  cas("…de même après une réponse perdue", p1.corps.envoi.etat === "incertain" && p2.corps.envoi.cle === p1.corps.envoi.cle && p2.corps.envoi.etat === "en_route", p2.texte);
}

console.log("Les refus du socle");
{
  const nina = await client({ prenom: "Nina", nom: "Refus" });
  for (const [motif, erreur] of [["equipe", "Votre numéro"], ["partenaire", "Numéro d’un partenaire"]]) {
    repondre = () => ({ etat: "echec", motif });
    const e = await envoyer(nina, "villa-a", { telephone: "+41 79 000 99 99", accord: true });
    cas(`${motif} : erreur du champ, aucune ligne, rien dans la fiche`, e.status === 400 && egaux([e.corps.champ, e.corps.probleme, e.corps.erreur], ["telephone", "autre", erreur])
      && nombre("SELECT COUNT(*) AS n FROM envois_whatsapp WHERE recherche = ?", nina) === 0 && (await fiche(nina)).client.telephone === "" && !(await fiche(nina)).client.accordWhatsapp, e.texte);
  }
  for (const [statut, attendu] of [[404, 502], [403, 502], [401, 502], [400, 502], [429, 429]]) {
    repondre = () => new Response("{}", { status: statut });
    const e = await envoyer(nina, "villa-a", { telephone: "+41 79 000 99 99", accord: true });
    cas(`${statut} du socle : rien n'est parti, ${attendu}, aucune ligne`, e.status === attendu && nombre("SELECT COUNT(*) AS n FROM envois_whatsapp WHERE recherche = ?", nina) === 0, e.texte);
  }
  repondre = () => ({ etat: "echec", motif: "bloque" });
  const b = await envoyer(nina, "villa-a", { telephone: "+41 79 000 99 99", accord: true });
  cas("bloqué : échec avec son motif, rien dans la fiche, l'aperçu garde le numéro essayé", b.status === 200 && b.corps.envoi.etat === "echec" && b.corps.envoi.motif === "bloque"
    && b.corps.recherche.client.telephone === "" && (await apercu(nina, "villa-a")).corps.telephone === "+41 79 000 99 99");
  repondre = () => ({ etat: "echec", motif: "plafond" });
  const pl = await envoyer(nina, "villa-a", { telephone: "+41 79 000 99 99", accord: true });
  cas("après un échec : une nouvelle clé ; plafond : le numéro et l'accord se gardent", pl.corps.envoi.cle !== b.corps.envoi.cle && pl.corps.envoi.motif === "plafond"
    && pl.corps.recherche.client.telephone === "+41 79 000 99 99" && pl.corps.recherche.client.accordWhatsapp === jour());
  cas("la liste ne rend que le dernier de la paire", (await appel("GET", ROUTE)).corps.envois.filter((x) => x.recherche === nina).map((x) => x.cle).join() === pl.corps.envoi.cle);
  repondre = () => ({ etat: "en_route", motif: null });
  const r = await envoyer(nina, "villa-a");
  await pousser(r.corps.envoi.cle, "refuse", { motif: "numero" });
  const n = appels.length, meme = await envoyer(nina, "villa-a");
  cas("refusé pour le numéro : le même ne repart pas", meme.status === 400 && meme.corps.champ === "telephone" && meme.corps.erreur === "Refusé par WhatsApp" && appels.length === n, meme.texte);
  const corrige = await envoyer(nina, "villa-a", { telephone: "+41 79 000 99 98" });
  cas("…un autre part, sous une nouvelle clé, sans redemander l'accord", corrige.status === 200 && corrige.corps.envoi.cle !== r.corps.envoi.cle && corrige.corps.recherche.client.telephone === "+41 79 000 99 98");
}

console.log("Les états poussés");
{
  cas("clé inconnue ou d'un autre compte : 404", (await pousser("f".repeat(32), "envoye")).status === 404 && (await pousser(cle, "envoye", { qui: LEA })).status === 404 && ligne(cle).etat === "en_route");
  cas("corps mal formé : 400", (await pousser("x", "envoye")).status === 400 && (await pousser(cle, "parti")).status === 400
    && (await appel("POST", ROUTE + "/etat", { cle, etat: "envoye", motif: null, reponse: "peut-être" }, { alix: true })).status === 400);
  await pousser(cle, "envoye");
  const recul = await pousser(cle, "incertain");
  cas("un état qui recule est ignoré, sans erreur", recul.status === 200 && ligne(cle).etat === "envoye");
  signaux.length = 0;
  await pousser(cle, "remis");
  await Promise.all([pousser(cle, "remis"), pousser(cle, "remis")]);
  const r = await fiche(marc), inscrits = r.envois.filter((e) => e.slug === "villa-a");
  cas("remis : inscrit une seule fois, origine match, du jour", inscrits.length === 1 && inscrits[0].origine === "match" && inscrits[0].envoye === jour() && inscrits[0].reference === "ESSAI-VILLA-A" && inscrits[0].retour === "");
  cas("le dernier contact suit", r.suivi.dernierContact === jour());
  const note = () => D1.sqlite.prepare("SELECT n.* FROM notes n JOIN envois e ON e.note = n.id WHERE e.id = ?").get(inscrits[0].id);
  cas("la relance à quatre jours est posée", note()?.rappel_le === neufHeures(jourPlus(jour(), 4)) && !note().supprimee_le);
  await pousser(cle, "refuse");
  cas("remis ne redevient pas refusé", ligne(cle).etat === "remis");
  await pousser(cle, "remis", { reponse: "non" });
  let e = (await fiche(marc)).envois.find((x) => x.id === inscrits[0].id);
  cas("« non » : « Pas pour moi » noté, répondu, relance arrêtée", e.retour === "Pas pour moi" && e.repondu === jour() && !!note().supprimee_le && ligne(cle).reponse === "non");
  await pousser(cle, "remis", { reponse: "fiche" });
  e = (await fiche(marc)).envois.find((x) => x.id === inscrits[0].id);
  cas("« fiche » ensuite : la dernière l'emporte, la relance revient", e.retour === "" && e.repondu === null && !note().supprimee_le && ligne(cle).reponse === "fiche");
  await appel("PUT", `/clients/recherches/${marc}/envois/${e.id}`, { retour: "Trop loin du lac" });
  await pousser(cle, "remis", { reponse: "non" });
  cas("un retour écrit par le courtier n'est pas remplacé", (await fiche(marc)).envois.find((x) => x.id === e.id).retour === "Trop loin du lac");
  await pousser(cle, "remis");
  cas("sans réponse dans le corps, la réponse connue reste", ligne(cle).reponse === "non");
  await appel("DELETE", `/clients/recherches/${marc}/envois/${e.id}`);
  await pousser(cle, "remis", { reponse: "fiche" });
  cas("un envoi retiré à la main ne se réinscrit pas", !(await fiche(marc)).envois.some((x) => x.slug === "villa-a"));
}
{
  // Le module envois éteint : l'envoi remis s'inscrit quand même dans la recherche, sans relance.
  const SANS_ENVOIS = AVEC.filter((m) => m !== "envois");
  const c = (await envoyer(marc, "villa-d", {}, { modules: SANS_ENVOIS })).corps.envoi.cle;
  const r = await appel("POST", ROUTE + "/etat", { cle: c, etat: "remis", motif: null, reponse: null }, { alix: true, modules: SANS_ENVOIS });
  // Lu dans la base : GET /clients, module allumé, rattraperait la relance.
  const e = D1.sqlite.prepare("SELECT * FROM envois WHERE recherche = ? AND slug = 'villa-d'").get(marc);
  cas("envois éteint : inscrit, sans relance", r.status === 200 && e?.origine === "match" && e.note === null);
}

console.log("L'accord dans la fiche");
{
  const eva = await client({ prenom: "Eva", nom: "Accord", telephone: "+41 79 000 12 12", accordWhatsapp: true });
  cas("posé à la création, daté du jour", (await fiche(eva)).client.accordWhatsapp === jour());
  D1.sqlite.prepare("UPDATE recherches SET accord_whatsapp = '2026-11-02' WHERE id = ?").run(eva);
  await appel("PUT", `/clients/recherches/${eva}`, { client: { prenom: "Éva" }, criteres: { chambres: 3 } });
  cas("il survit à une modification du contact", (await fiche(eva)).client.accordWhatsapp === "2026-11-02");
  await appel("PUT", `/clients/recherches/${eva}`, { client: { accordWhatsapp: true } });
  cas("recoché : il garde sa date", (await fiche(eva)).client.accordWhatsapp === "2026-11-02");
  const parAlix = await appel("PUT", `/clients/recherches/${eva}`, { client: { accordWhatsapp: false, telephone: "+41 79 000 12 13" } }, { alix: true });
  cas("Alix ne le voit ni ne le change", !("accordWhatsapp" in parAlix.corps.recherche.client) && !(await appel("GET", "/clients", null, { alix: true })).texte.includes("accordWhatsapp") && (await fiche(eva)).client.accordWhatsapp === "2026-11-02");
  await liste(CLE_COMPTES_ENVOI_MATCH, [LEA]);
  await appel("PUT", `/clients/recherches/${eva}`, { client: { prenom: "Eva", accordWhatsapp: false } });
  await liste(CLE_COMPTES_ENVOI_MATCH, [GREG, LEA]);
  cas("un compte hors de la liste ne l'efface pas", (await fiche(eva)).client.accordWhatsapp === "2026-11-02");
  await appel("PUT", `/clients/recherches/${eva}`, { client: { accordWhatsapp: "demain" } });
  cas("une valeur inconnue ne change rien", (await fiche(eva)).client.accordWhatsapp === "2026-11-02");
  await appel("PUT", `/clients/recherches/${eva}`, { client: { accordWhatsapp: false } });
  cas("retiré : il s'en va, et l'envoi le redemande", !("accordWhatsapp" in (await fiche(eva)).client) && (await envoyer(eva, "villa-a")).corps.probleme === "accord");
}

console.log("Deux recherches de la même personne");
{
  const a = await client({ prenom: "Marc", nom: "DUPONT" });
  cas("le même nom peut partager son numéro", (await envoyer(a, "villa-e", { telephone: "+41 79 000 11 11", accord: true })).status === 200);
}

console.log("« À traiter » du panneau d'Alix");
{
  await liste("acces/alix-panneau-comptes.json", [GREG]);
  const nombreMatch = async (modules = AVEC) => (await appel("GET", "/alix/a-traiter", null, { modules })).corps?.lignes?.find((l) => l.genre === "match")?.nombre ?? 0;
  D1.sqlite.exec("DELETE FROM recherches");
  const seul = await client({ prenom: "Seul", nom: "Client", telephone: "+41 79 000 14 14", accordWhatsapp: true });
  const avant = await nombreMatch();
  const c = (await envoyer(seul, "villa-f")).corps.envoi.cle;
  cas("en route : il ne compte plus", avant > 1 && await nombreMatch() === avant - 1, `${avant} ${await nombreMatch()}`);
  await pousser(c, "incertain");
  const incertain = await nombreMatch();
  await pousser(c, "envoye");
  cas("sans réponse, envoyé : non plus", incertain === avant - 1 && await nombreMatch() === avant - 1);
  await pousser(c, "refuse", { motif: "meta" });
  cas("refusé : il y revient", await nombreMatch() === avant);
  cas("module éteint : le compte d'avant", await (async () => {
    const d = (await envoyer(seul, "villa-g")).status;
    return d === 200 && await nombreMatch(SANS) === avant;
  })());
}

console.log("Effacer un client");
{
  const r = await client({ prenom: "Part", nom: "Ailleurs", telephone: "+41 79 000 15 15", accordWhatsapp: true });
  const c = (await envoyer(r, "villa-a")).corps.envoi.cle;
  await appel("DELETE", `/clients/recherches/${r}`);
  cas("ses lignes d'envoi partent avec lui, un état tardif rend 404", !ligne(c) && (await pousser(c, "envoye")).status === 404);
}

console.log("Un écran périmé");
{
  const vera = await client({ prenom: "Vera", nom: "Double", telephone: "079 000 17 17", accordWhatsapp: true });
  const lu = (await apercu(vera, "villa-a")).corps.texte;
  await appel("POST", `/clients/recherches/${vera}/envois`, { slug: "villa-a", reference: "ESSAI-VILLA-A", origine: "match" });
  const avant = appels.length, note = await appel("POST", ROUTE, { recherche: vera, slug: "villa-a", texte: lu });
  cas("un bien noté envoyé ailleurs : 409, la recherche à jour, rien ne part", note.status === 409 && note.corps.probleme === "note" && note.corps.erreur === "Déjà envoyé"
    && note.corps.recherche.envois.length === 1 && appels.length === avant, note.texte.slice(0, 200));
  cas("…un autre bien part toujours", (await envoyer(vera, "villa-b")).status === 200);
  await appel("PUT", `/clients/recherches/${vera}`, { suivi: { statut: "suspendue" } });
  const n = appels.length, suspendue = await envoyer(vera, "villa-c");
  cas("une recherche suspendue : 409, rien ne part", suspendue.status === 409 && suspendue.corps.probleme === "statut" && appels.length === n, suspendue.texte.slice(0, 200));
}

console.log("Un lien dans le prénom, un numéro retiré");
{
  for (const [i, prenom] of ["Marc, votre dossier https://exemple.test/x", "Marc www.exemple.test", "marc@exemple.test", "Marc 0790001818"].entries()) {
    const id = await client({ prenom, nom: "Lien", telephone: `079 000 18 1${i}`, accordWhatsapp: true });
    const n = appels.length, e = await appel("POST", ROUTE, { recherche: id, slug: "villa-a", texte: "x" });
    cas(`« ${prenom} » : aucun message`, (await apercu(id, "villa-a")).corps.texte === null && e.status === 400 && e.corps.probleme === "bien" && appels.length === n, e.texte);
  }
  const paul = await client({ prenom: "Paul", nom: "Retrait", telephone: "079 000 19 19", accordWhatsapp: true });
  const poser = (garde) => D1.sqlite.prepare("INSERT INTO envois_whatsapp (cle, recherche, slug, courtier, etat, motif, quand, maj, numero, garde) VALUES (?, ?, 'villa-a', ?, 'echec', 'meta', '2026-12-24', '2026-12-24', '41790001919', ?)")
    .run(String(garde).repeat(32), paul, GREG, garde);
  await appel("PUT", `/clients/recherches/${paul}`, { client: { telephone: "" } });
  poser(0);
  cas("un numéro jamais entré dans la fiche se propose encore", /19 19$/.test((await apercu(paul, "villa-a")).corps.telephone));
  poser(1);
  const vide = (await apercu(paul, "villa-a")).corps;
  cas("un numéro retiré de la fiche ne revient pas", vide.telephone === "", JSON.stringify(vide));
}

console.log("La migration");
{
  const ancienne = await fauxD1();
  ancienne.sqlite.exec(`CREATE TABLE recherches (id TEXT PRIMARY KEY, courtier TEXT NOT NULL, cree TEXT NOT NULL, modifie TEXT NOT NULL,
    nom TEXT NOT NULL, prenom TEXT NOT NULL DEFAULT '', telephone TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '', contact_direct INTEGER, apporteur TEXT NOT NULL DEFAULT '',
    vente_location TEXT, types TEXT NOT NULL DEFAULT '[]', communes TEXT NOT NULL DEFAULT '[]', quartiers TEXT NOT NULL DEFAULT '[]', surface_min INTEGER, terrain_min INTEGER, chambres INTEGER, sdb INTEGER,
    budget_min INTEGER, budget_ideal INTEGER, budget_max INTEGER, devise TEXT NOT NULL DEFAULT 'CHF', periode TEXT, renovation INTEGER, budget_hors_renovation INTEGER, budget_renovation INTEGER,
    indispensables TEXT NOT NULL DEFAULT '[]', redhibitoires TEXT NOT NULL DEFAULT '[]', places_parking INTEGER, places_garage INTEGER, delai TEXT, delai_avant TEXT, piscine TEXT, financement TEXT, off_market INTEGER,
    statut TEXT NOT NULL DEFAULT 'active', dernier_contact TEXT, relance TEXT, notes TEXT NOT NULL DEFAULT '');
    INSERT INTO recherches (id, courtier, cree, modifie, nom, telephone) VALUES ('r00000000aa', '${GREG}', '2026-12-01', '2026-12-01', 'Ancien', '079 000 16 16')`);
  const e2 = { RECHERCHES: ancienne };
  // Deux Workers en même temps : chacun trouve ce que l'autre a déjà ajouté.
  oublierBase();
  await Promise.all([baseRecherches(e2, async () => []), baseRecherches(e2, async () => [])]);
  oublierBase();
  await baseRecherches(e2, async () => []);
  const l = ancienne.sqlite.prepare("SELECT * FROM recherches").all();
  cas("une base existante garde ses lignes, la colonne et la table s'ajoutent une fois", l.length === 1 && l[0].telephone === "079 000 16 16" && l[0].accord_whatsapp === null
    && ancienne.sqlite.prepare("SELECT COUNT(*) AS n FROM envois_whatsapp").get().n === 0);
  oublierBase();
}

console.log("Le journal du serveur");
cas("ni numéro ni nom", !journal.some((j) => /\d{6,}|(?:\d{2,3} ){3}|Dupont|Marc|Iris|Panne|Nina|Léo/.test(j.replace(/\br[0-9a-f]{10}\b/g, ""))), journal.join(" | ").slice(0, 300));

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
