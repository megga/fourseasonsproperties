// Les visites de chaque site (Julien, 21.12.2026) : _worker.js (pageVue, noterVue) et gestion/compteurs.mjs.
//
// Ce qui compte : une page HTML servie avec succès (200, GET) compte une vue pour le site du worker, une ligne par site
// et par jour dans D1 ; rien d'autre ne compte (HEAD, photos, feuilles, /__session, page du mot de passe, 404,
// redirections, gestion, préchargements, robots) ; ni adresse ni cookie dans la base ; la page Accès reçoit les vues
// des 30 derniers jours ; une panne de D1 n'empêche ni la page ni la gestion.
//
// Usage : node tests/visites.test.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { ecrireSiteMjs, siteDeTest, fauxR2, fauxD1 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
const SITE = siteDeTest(path.join(RACINE, "templates", "myproperties"));
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { ECRIRE_VUES_MS, jourDe, noterVue, viderVues, visitesBase } = await import(pathToFileURL(path.join(SITE, "gestion", "compteurs.mjs")));

const SAFARI = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.2 Mobile/15E148 Safari/604.1";
const MDP_COMPTE = "mot-de-passe-de-test";
const COMPTES = [{ courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: await fabriquerHash(MDP_COMPTE) },
  { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch", role: "courtier", hash: await fabriquerHash(MDP_COMPTE) }];
const R2 = fauxR2();
const D1 = await fauxD1();
let COMPTEURS = D1;

function assets(requete) {
  const chemin = new URL(requete.url).pathname;
  const html = (t, status = 200) => new Response(t, { status, headers: { "Content-Type": "text/html; charset=utf-8" } });
  if (chemin.endsWith("401.html")) return html('<form action="/__acces" method="post"><input id="pass" name="pass" type="password"/><input name="path" type="hidden" value="__chemin__"/></form>');
  if (chemin.endsWith("404.html") || chemin.includes("absente")) return html("<p>404</p>", chemin.endsWith("404.html") ? 200 : 404);
  if (/\.(?:jpg|png|webp)$/.test(chemin)) return new Response("img", { headers: { "Content-Type": "image/jpeg" } });
  if (chemin.endsWith(".css")) return new Response("a{}", { headers: { "Content-Type": "text/css" } });
  if (chemin.endsWith(".js")) return new Response("1", { headers: { "Content-Type": "text/javascript" } });
  return html("PAGE " + chemin);
}
const env = () => ({ GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton",
  MYPROPERTIES_ACCES: "preversion", PHOTOS: R2, ASSETS: { fetch: assets }, ACCES_SECRET: "a".repeat(40), ...(COMPTEURS ? { COMPTEURS } : {}) });

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

async function appel(w, e, url, { methode = "GET", agent = SAFARI, entetes = {}, cookie = "", formulaire, cf } = {}) {
  const promesses = [];
  const requete = new Request(url, { method: methode, headers: { ...(agent ? { "User-Agent": agent } : {}), "CF-Connecting-IP": "203.0.113.9",
    ...(cookie ? { Cookie: cookie } : {}), ...entetes }, body: formulaire ? new URLSearchParams(formulaire) : undefined, redirect: "manual" });
  if (cf) Object.defineProperty(requete, "cf", { value: cf });
  const r = await w.fetch(requete, e, { waitUntil: (p) => promesses.push(p) });
  await r.text();
  await Promise.all(promesses);
  return r;
}
// Les vues se cumulent en mémoire, écrites au plus toutes les 30 secondes : l'essai écrit le cumul avant de lire D1.
let viderMb = async () => {};
const lireVues = (site) => D1.sqlite.prepare("SELECT COALESCE(SUM(vues), 0) AS n FROM visites_jour WHERE site = ?").get(site).n;
const vues = async (site) => {
  await viderVues({ COMPTEURS: D1 });
  await viderMb({ COMPTEURS: D1 });
  return lireVues(site);
};

// Genève : fermé par mot de passe ; le mot de passe commun ouvre.
const geneve = (chemin, o) => appel(worker, env(), "https://fspgeneva.com" + chemin, o);
const entree = await geneve("/__acces", { methode: "POST", formulaire: { path: "/", pass: "preversion" } });
const cookie = (entree.headers.get("Set-Cookie") || "").split(";")[0];
cas("le mot de passe commun ouvre Genève", entree.status === 303 && cookie.startsWith("mp_acces="));

console.log("\nce qui compte");
const page = await geneve("/", { cookie });
cas("l'accueil servi compte une vue", page.status === 200 && await vues("geneve") === 1);
await geneve("/property/une-villa", { cookie });
await geneve("/en/", { cookie });
cas("chaque page HTML servie en compte une", await vues("geneve") === 3);
const ligne = D1.sqlite.prepare("SELECT * FROM visites_jour").all();
cas("une ligne par site et par jour, datée du jour de Genève", ligne.length === 1 && ligne[0].site === "geneve" && ligne[0].jour === jourDe() && ligne[0].vues === 3);
cas("la ligne ne garde ni adresse, ni cookie, ni navigateur", Object.keys(ligne[0]).sort().join() === "jour,site,vues"
  && !JSON.stringify(D1.sqlite.prepare("SELECT * FROM visites_jour").all()).includes("203.0.113"));

console.log("\nce qui ne compte pas");
const avant = await vues("geneve");
const pas = [
  ["sans session : la page du mot de passe (401)", () => geneve("/")],
  ["HEAD", () => geneve("/", { cookie, methode: "HEAD" })],
  ["une photo", () => geneve("/images/cologny-01.jpg", { cookie })],
  ["une feuille", () => geneve("/css/myproperties.css", { cookie })],
  ["un script", () => geneve("/js/myproperties-session.js", { cookie })],
  ["/__session", () => geneve("/__session", { cookie })],
  ["un préchargement (Sec-Purpose)", () => geneve("/", { cookie, entetes: { "Sec-Purpose": "prefetch" } })],
  ["un préchargement (Purpose)", () => geneve("/", { cookie, entetes: { Purpose: "prefetch" } })],
  ["un robot vérifié par Cloudflare", () => geneve("/", { cookie, cf: { botManagement: { verifiedBot: true } } })],
  ["un robot d'une catégorie vérifiée", () => geneve("/", { cookie, cf: { verifiedBotCategory: "Search Engine Crawler" } })],
  ["Googlebot", () => geneve("/", { cookie, agent: "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)" })],
  ["l'aperçu d'un lien WhatsApp", () => geneve("/", { cookie, agent: "WhatsApp/2.24.1 i" })],
  ["l'aperçu d'un lien Facebook", () => geneve("/", { cookie, agent: "facebookexternalhit/1.1" })],
  ["curl", () => geneve("/", { cookie, agent: "curl/8.4.0" })],
  ["sans navigateur nommé", () => geneve("/", { cookie, agent: "" })],
  ["l'aperçu d'un lien Telegram", () => geneve("/", { cookie, agent: "TelegramBot (like TwitterBot)" })],
  ["l'aperçu d'un lien Pinterest", () => geneve("/", { cookie, agent: "Pinterest/0.2 (+http://www.pinterest.com/bot.html)" })],
  ["Pinterestbot", () => geneve("/", { cookie, agent: "Mozilla/5.0 (compatible; Pinterestbot/1.0; +http://www.pinterest.com/bot.html)" })],
  ["l'aperçu d'un lien Discord", () => geneve("/", { cookie, agent: "Mozilla/5.0 (compatible; Discordbot/2.0; +https://discordapp.com)" })],
  ["/404.html demandée en direct", () => geneve("/404.html", { cookie })],
  ["/401.html demandée en direct", () => geneve("/401.html", { cookie })],
  ["/en/404.html demandée en direct", () => geneve("/en/404.html", { cookie })],
  ["une redirection (ancien domaine)", () => appel(worker, env(), "https://fourseasonsproperties.ch/", { cookie })],
  ["la gestion", () => appel(worker, env(), "https://gestion.fourseasonsproperties.ch/gestion/connexion")],
];
for (const [nom, faire] of pas) {
  const n = await vues("geneve");
  await faire();
  cas(nom, await vues("geneve") === n);
}
cas("rien de tout cela n'a compté", await vues("geneve") === avant);

console.log("\nles navigateurs des applications comptent");
const humains = [
  ["le navigateur de Telegram (Android)", "Mozilla/5.0 (Linux; Android 14; SM-S918B Build/UP1A.231005.007; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/131.0.6778.39 Mobile Safari/537.36 Telegram-Android/11.5.3 (Samsung SM-S918B; Android 14; SDK 34; HIGH)"],
  ["le navigateur de Pinterest (iPhone)", "Mozilla/5.0 (iPhone; CPU iPhone OS 18_2 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [Pinterest/iOS]"],
  ["l'application Discord", "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) discord/1.0.9175 Chrome/128.0.6613.186 Electron/32.2.7 Safari/537.36"],
  ["un téléphone CUBOT", "Mozilla/5.0 (Linux; Android 10; CUBOT X30) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"],
];
for (const [nom, agent] of humains) {
  const n = await vues("geneve");
  await geneve("/", { cookie, agent });
  cas(nom, await vues("geneve") === n + 1);
}
const compteesHumains = humains.length;

console.log("\nMarbella, site public");
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "mp-visites-"));
fs.mkdirSync(path.join(dossier, "gestion"));
for (const m of fs.readdirSync(path.join(SITE, "gestion")).filter((f) => f.endsWith(".mjs"))) fs.copyFileSync(path.join(SITE, "gestion", m), path.join(dossier, "gestion", m));
fs.cpSync(path.join(SITE, "rendu"), path.join(dossier, "rendu"), { recursive: true });
fs.copyFileSync(path.join(SITE, "_worker.js"), path.join(dossier, "_worker.js"));
ecrireSiteMjs(dossier, "marbella");
const marbella = (await import(pathToFileURL(path.join(dossier, "_worker.js")))).default;
viderMb = (await import(pathToFileURL(path.join(dossier, "gestion", "compteurs.mjs")))).viderVues;
const mb = (chemin, o) => appel(marbella, { PHOTOS: R2, ASSETS: { fetch: assets }, ACCES_SECRET: "a".repeat(40), COMPTEURS: D1 }, "https://fspmarbella.com" + chemin, o);
const rmb = await mb("/");
await mb("/property/une-villa");
await mb("/");
cas("Marbella compte ses vues à part", rmb.status === 200 && await vues("marbella") === 3 && await vues("geneve") === avant + compteesHumains);
await mb("/une-page-absente-xyz");
cas("un 404 ne compte pas", await vues("marbella") === 3);
await mb("/404.html");
await mb("/401.html");
cas("ses pages d'erreur demandées en direct non plus", await vues("marbella") === 3);

console.log("\nla page Accès");
const connexion = await appel(worker, env(), "https://gestion.fourseasonsproperties.ch/gestion/connexion", { methode: "POST", formulaire: { email: "gl@fourseasonsgroup.ch", pass: MDP_COMPTE } });
const greg = { Cookie: (connexion.headers.get("Set-Cookie") || "").split(";")[0], Origin: "https://gestion.fourseasonsproperties.ch" };
// Un jour d'il y a 40 jours ne remonte pas ; un d'il y a 10 jours, oui.
const il = (j) => jourDe(Date.now() - j * 86400000);
D1.sqlite.prepare("INSERT INTO visites_jour (site, jour, vues) VALUES ('dubai', ?, 7), ('dubai', ?, 5)").run(il(10), il(40));
async function personnes(entetes) {
  const promesses = [];
  const r = await worker.fetch(new Request("https://gestion.fourseasonsproperties.ch/api/gestion/personnes", { headers: entetes }), env(), { waitUntil: (p) => promesses.push(p) });
  const corps = await r.json().catch(() => null);
  await Promise.all(promesses);
  return { status: r.status, corps };
}
const lu = await personnes(greg);
const v = lu.corps?.visites;
cas("GET /personnes rend les visites : le jour de Genève, et les vues par site et par jour", lu.status === 200 && v?.jour === jourDe()
  && v.sites.geneve[jourDe()] === avant + compteesHumains && v.sites.marbella[jourDe()] === 3);
cas("30 jours seulement", v?.sites.dubai[il(10)] === 7 && !(il(40) in (v?.sites.dubai || {})));
cas("lire la page Accès ne compte pas de vue", await vues("geneve") === avant + compteesHumains);
const lea = await appel(worker, env(), "https://gestion.fourseasonsproperties.ch/gestion/connexion", { methode: "POST", formulaire: { email: "lea@fourseasonsproperties.ch", pass: MDP_COMPTE } });
const refuse = await personnes({ Cookie: (lea.headers.get("Set-Cookie") || "").split(";")[0], Origin: "https://gestion.fourseasonsproperties.ch" });
cas("un courtier ne lit pas les visites", refuse.status === 403 && !refuse.corps?.visites);
cas("visitesBase seule : les mêmes chiffres", (await visitesBase({ COMPTEURS: D1 }, 30)).dubai[il(10)] === 7);

console.log("\nle premier jour, au changement d'heure");
// Le 20.11.2026 à 23 h 30 à Genève (heure d'hiver) : les 30 jours partent du 22.10, encore en heure d'été.
const soir = Date.parse("2026-11-20T22:30:00Z");
D1.sqlite.prepare("INSERT INTO visites_jour (site, jour, vues) VALUES ('essai-heure', '2026-10-22', 4), ('essai-heure', '2026-10-21', 9), ('essai-heure', '2026-11-20', 2)").run();
const automne = (await visitesBase({ COMPTEURS: D1 }, 30, soir))["essai-heure"] || {};
cas("le 20.11 à 23 h 30, le jour est le 20.11", jourDe(soir) === "2026-11-20");
cas("le premier des 30 jours, le 22.10, est compté ; le 21.10, non", automne["2026-10-22"] === 4 && !("2026-10-21" in automne) && automne["2026-11-20"] === 2);

console.log("\nune écriture au plus toutes les 30 secondes");
{
  let ecritures = 0;
  // Les écritures des vues seules (la création des tables, à la première liaison vue, ne compte pas).
  const compte = {
    prepare: (sql) => D1.prepare(sql),
    batch: async (lot) => { if (lot.some((r) => r.sql.startsWith("INSERT INTO visites_jour"))) ecritures++; return D1.batch(lot); },
  };
  const e = { COMPTEURS: compte };
  const t0 = Date.parse("2026-12-21T10:00:00Z");
  await viderVues(e);
  await viderVues({ COMPTEURS: D1 });
  const avantLot = lireVues("essai-lot");
  ecritures = 0;
  const premiere = noterVue(e, "essai-lot", t0);
  await premiere;
  const suivantes = Array.from({ length: 50 }, (_, i) => noterVue(e, "essai-lot", t0 + 1000 + i * 100));
  cas("la première vue de l'isolat s'écrit tout de suite", !!premiere && ecritures === 1 && lireVues("essai-lot") === avantLot + 1);
  cas("50 vues dans les 30 secondes : aucune écriture de plus", suivantes.every((p) => p === null) && ecritures === 1 && lireVues("essai-lot") === avantLot + 1);
  const apres = noterVue(e, "essai-lot", t0 + ECRIRE_VUES_MS);
  await apres;
  cas("la première vue après 30 secondes écrit tout le cumul en une fois", !!apres && ecritures === 2 && lireVues("essai-lot") === avantLot + 52);
  const panne = { COMPTEURS: { prepare: () => { throw new Error("D1 injoignable"); }, batch: async () => { throw new Error("D1 injoignable"); } } };
  await noterVue(panne, "essai-lot", t0 + 2 * ECRIRE_VUES_MS);
  await noterVue(e, "essai-lot", t0 + 3 * ECRIRE_VUES_MS);
  cas("un cumul que D1 refuse revient en mémoire et s'écrit la fois suivante", lireVues("essai-lot") === avantLot + 54);
  cas("sans la liaison, rien", noterVue({}, "essai-lot", t0 + 4 * ECRIRE_VUES_MS) === null);
}

console.log("\nD1 en panne");
COMPTEURS = { prepare: () => { throw new Error("D1 injoignable"); }, batch: async () => { throw new Error("D1 injoignable"); } };
const { oublierCompteurs } = await import(pathToFileURL(path.join(SITE, "gestion", "compteurs.mjs")));
oublierCompteurs();
const enPanne = await geneve("/", { cookie });
cas("la page est servie quand même", enPanne.status === 200);
const accesPanne = await personnes(greg);
cas("la page Accès s'ouvre, sans visites", accesPanne.status === 200 && accesPanne.corps.visites === null);
COMPTEURS = D1;
oublierCompteurs();

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  console.log(echecs.map((e) => "  - " + e).join("\n"));
  process.exit(1);
}
