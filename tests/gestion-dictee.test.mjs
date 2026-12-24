// La dictée en direct dans la gestion (gestion/dictee.mjs, étape 6 de l'espace Notes) : la session de dictée et la
// remise au propre, par le socle MEGGA, simulé. Aucun appel au vrai socle, au vrai service de transcription ni au modèle.
//
// Usage : node tests/gestion-dictee.test.mjs (lancé aussi par tests/gestion-alix.test.mjs, donc par npm test)

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const GESTION = path.join(RACINE, "templates", "myproperties", "gestion");
const { dicteeRoute, relevantDeLaDictee, borner, motsCles, lieuxDu, oublierBiens, MAX_MOTS, MAX_CARACTERES_MOTS } = await import(pathToFileURL(path.join(GESTION, "dictee.mjs")));
const { base, oublierBase } = await import(pathToFileURL(path.join(GESTION, "recherches-d1.mjs")));
const { CHEMIN_DONNEES } = await import(pathToFileURL(path.join(GESTION, "depot.mjs")));
const { fauxD1, fauxGithub } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

let ok = 0, ko = 0;
function cas(nom, vrai) { if (vrai) { ok++; console.log("  ok   " + nom); } else { ko++; console.log("  ÉCHEC " + nom); } }

// Ce qui part au journal : ni jeton, ni adresse, ni texte, ni mots.
const journal = [];
const consoleErreur = console.error;
console.error = (...a) => journal.push(a.map(String).join(" "));

const CLE = "c".repeat(40);
const SOCLE_URL = "https://porte.essai.workers.dev";
const ENV_SOCLE = { SOCLE_URL: SOCLE_URL + "/", SOCLE_SITE_CLE: CLE };
const GREG = { courtier: "gregory-lyonnet", role: "admin" };
const LEA = { courtier: "lea-frossard", role: "courtier" };
const CONFIG = { comptes: [{ courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch" }, { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch" }], branche: "main" };

// La donnée du dépôt, réduite : deux biens de Greg (dont un masqué), un de Léa.
const DONNEES = {
  courtiers: [{ slug: "gregory-lyonnet" }, { slug: "lea-frossard" }],
  annonces: [
    { slug: "a", courtier: "gregory-lyonnet", localite: "Cologny" },
    { slug: "b", courtier: "gregory-lyonnet", localite: "Vandœuvres" },
    { slug: "c", courtier: "lea-frossard", localite: "Marbella" },
  ],
  masquees: [{ slug: "d", courtier: "gregory-lyonnet", localite: "Perroy" }],
};
let lecturesGithub = 0, githubEnPanne = false, githubSuspendu = false;
const github = async (config, methode, chemin) => {
  lecturesGithub++;
  if (githubEnPanne) return { ok: false, status: 500, corps: null };
  if (githubSuspendu) return new Promise(() => {});
  if (chemin.startsWith("git/ref/")) return { ok: true, status: 200, corps: { object: { sha: "c0" } } };
  if (chemin.startsWith("contents/config")) return { ok: true, status: 200, corps: [{ path: CHEMIN_DONNEES, sha: "b1" }] };
  if (chemin === "git/blobs/b1") return { ok: true, status: 200, corps: { content: Buffer.from(JSON.stringify(DONNEES)).toString("base64") } };
  return { ok: false, status: 404, corps: null };
};

// La base des recherches : les tables de gestion/recherches-d1.mjs, puis des lignes posées à la main.
const D1 = await fauxD1();
oublierBase();
await base({ RECHERCHES: D1 }, async () => []);
let n = 0;
const poser = (courtier, prenom, nom, communes = [], modifie = `2026-12-${String(10 + (n % 20)).padStart(2, "0")}T00:00:${String(n % 60).padStart(2, "0")}Z`) =>
  D1.sqlite.prepare("INSERT INTO recherches (id, courtier, cree, modifie, nom, prenom, communes) VALUES (?, ?, ?, ?, ?, ?, ?)")
    .run(`r${++n}`, courtier, modifie, modifie, nom, prenom, JSON.stringify(communes));
poser("gregory-lyonnet", "Marion", "Dubois", ["Champel", "cologny"], "2026-12-01T00:00:00Z");
poser("gregory-lyonnet", "Jean", "<Martin>", ["Genève"], "2026-12-02T00:00:00Z");
poser("gregory-lyonnet", "Anne Marie Louise de la", "Tour", ["Geneve"], "2026-12-03T00:00:00Z");
poser("lea-frossard", "Paul", "Secret", ["Estepona"], "2026-12-04T00:00:00Z");
const ENV = { ...ENV_SOCLE, RECHERCHES: D1 };

// Le socle simulé : il note chaque appel et rend la réponse demandée.
const appels = [];
const ADRESSE = (jeton) => `wss://api.elevenlabs.io/v1/speech-to-text/realtime?model_id=scribe_v2_realtime&audio_format=pcm_16000&commit_strategy=vad&token=${jeton}`;
const BONNE = { jeton: "jeton-unique-123", adresse: ADRESSE("jeton-unique-123"), mots: ["Marion Dubois"], duree: 300 };
const socle = (corps = BONNE, statut = 200, entetes = {}) => async (url, o) => {
  appels.push({ url, o, corps: JSON.parse(o.body) });
  return new Response(typeof corps === "string" ? corps : JSON.stringify(corps), { status: statut, headers: entetes });
};
const req = (route, corps, entetes = {}) => new Request("https://gestion.fourseasonsproperties.ch/api/gestion" + route, {
  method: "POST", headers: { "content-type": "application/json", ...entetes }, body: corps == null ? undefined : typeof corps === "string" ? corps : JSON.stringify(corps),
});
// Les mots-clés vont à la page dans la réponse : `rendu` garde ceux de la dernière dictée ouverte.
let rendu = [];
const garder = async (r) => { if (r.status === 200) rendu = (await r.clone().json()).mots; return r; };
const enFond = [];
const dicter = (session = GREG, appeler = socle(), env = ENV, corps) => dicteeRoute(req("/dictee", corps), env, "/dictee", CONFIG, session, github, appeler, (p) => enFond.push(p)).then(garder);
const propre = (corps, appeler = socle({ texte: "Un texte propre." }), session = GREG, env = ENV) => dicteeRoute(req("/dictee/propre", corps), env, "/dictee/propre", CONFIG, session, github, appeler);
const rendus = [];
const delai = (ms) => new Promise((ok) => setTimeout(ok, ms, "délai"));
const lu = async (r) => { const t = await r.text(); rendus.push(t); try { return JSON.parse(t); } catch { return null; } };

console.log("La dictée en direct");
cas("les deux routes", relevantDeLaDictee("/dictee") && relevantDeLaDictee("/dictee/propre") && !relevantDeLaDictee("/dictee/x") && !relevantDeLaDictee("/dicte"));

// ─── La session de dictée ──
oublierBiens();
let r = await dicter(GREG, socle(), ENV, { mots: ["Choisi par la page"], duree: 3600 });
let j = await lu(r);
const premier = appels.at(-1);
cas("200, no-store, exactement {jeton, adresse, mots, duree}", r.status === 200 && r.headers.get("cache-control") === "no-store"
  && JSON.stringify(Object.keys(j).sort()) === JSON.stringify(["adresse", "duree", "jeton", "mots"]) && j.jeton === BONNE.jeton && j.adresse === BONNE.adresse && j.duree === 300);
cas("au socle : POST /site/<client>/dictee, la clé du site, le compte en en-tête, rien dans l'URL", premier.url === `${SOCLE_URL}/site/four-seasons-properties/dictee`
  && premier.o.method === "POST" && premier.o.headers.authorization === `Bearer ${CLE}` && premier.o.headers["x-gestion-compte"] === "gl@fourseasonsgroup.ch"
  && premier.o.redirect === "manual" && !premier.url.includes("?"));
cas("le corps de la page est ignoré : ni ses mots ni sa durée ; le socle n'attend pas les mots-clés", JSON.stringify(premier.corps) === '{"mots":[]}' && !j.mots.includes("Choisi par la page"));
const mots = j.mots;
cas("les clients d'abord, le plus récent en tête, puis les communes des biens, puis celles des recherches",
  JSON.stringify(mots) === JSON.stringify(["Tour", "Jean Martin", "Marion Dubois", "Cologny", "Vandœuvres", "Perroy", "Geneve", "Champel"]));
cas("nettoyés : <> retirés, un nom de plus de 5 mots réduit au nom, doublons (casse, accents) retirés",
  mots.includes("Jean Martin") && mots.includes("Tour") && !mots.includes("cologny") && !mots.includes("Genève"));
cas("admin compris : rien d'un autre courtier (ni client, ni bien, ni commune de ses recherches)",
  !mots.some((m) => /Paul|Secret|Marbella|Estepona/.test(m)));
cas("le dépôt lu une fois (3 appels à GitHub)", lecturesGithub === 3);
await dicter();
cas("la deuxième ouverture ne relit pas GitHub", lecturesGithub === 3);
await dicter(LEA);
const deLea = { ...appels.at(-1), mots: rendu };
cas("un courtier : ses clients et ses communes seulement, son compte en en-tête", JSON.stringify(deLea.mots) === JSON.stringify(["Paul Secret", "Marbella", "Estepona"])
  && deLea.o.headers["x-gestion-compte"] === "lea@fourseasonsproperties.ch" && lecturesGithub === 3);

// Les bornes.
for (let i = 0; i < 160; i++) poser("borne", `Prénom${i}`, `Nom-assez-long-${i}`, [`Commune ${i}`]);
await garder(await dicteeRoute(req("/dictee"), ENV, "/dictee", { comptes: [] }, { courtier: "borne", role: "courtier" }, github, socle()));
const bornes = rendu;
cas(`bornés : ${MAX_MOTS} au plus, ${MAX_CARACTERES_MOTS} caractères en tout, 50 et 5 mots par terme`, bornes.length > 0 && bornes.length <= MAX_MOTS
  && bornes.reduce((s, m) => s + [...m].length, 0) <= MAX_CARACTERES_MOTS && bornes.every((m) => [...m].length <= 50 && m.split(" ").length <= 5 && !/[<>{}[\]\\`]/.test(m)));
const cent = borner(Array.from({ length: 300 }, (_, i) => `m${i}`));
cas("100 termes au plus même courts", cent.length === 100 && cent[0] === "m0");
cas("un terme trop long est sauté, le suivant gardé", JSON.stringify(borner(["x".repeat(51), "un deux trois quatre cinq six", "ok"])) === '["ok"]');
// Les lieux d'un bien (Julien, 14.12.2026) : sa commune, son quartier, sa rue, sans numéro ni code postal.
cas("les lieux d'un bien : commune, quartier, rue, sans numéro ni code postal",
  JSON.stringify(lieuxDu({ localite: "Genève", adresse: "Florissant, 1206 Genève" })) === '["Genève","Florissant","Genève"]'
  && JSON.stringify(lieuxDu({ localite: "Chêne-Bougeries", adresse: "route de Chêne 124, 1224 Chêne-Bougeries" })) === '["Chêne-Bougeries","route de Chêne","Chêne-Bougeries"]'
  && JSON.stringify(lieuxDu({ adresse: "12 rue du Rhône 3bis, 1204 Genève" })) === '["rue du Rhône","Genève"]'
  && JSON.stringify(lieuxDu({ localite: "Cologny" })) === '["Cologny"]' && lieuxDu({}).length === 0);
cas("un nom sans lettre latine est gardé, ses doublons retirés", JSON.stringify(borner(["Иван Петров", "иван петров", "محمد علي"])) === '["Иван Петров","محمد علي"]');
// Un tiers de la liste réservé aux communes (Julien, 14.12.2026) : 150 clients ne les chassent plus.
for (let k = 0; k < 150; k++) poser("zoe-part", `Prénom${k}`, `Nom${k}`, [`Commune${k}`]);
const part = await motsCles({ RECHERCHES: D1 }, CONFIG, { courtier: "zoe-part", role: "courtier" }, github);
const nbCommunes = part.filter((m) => m.startsWith("Commune")).length;
cas("150 clients : un tiers de communes garde sa place, les bornes tiennent",
  nbCommunes >= 30 && part.length <= MAX_MOTS && [...part.join("")].length <= MAX_CARACTERES_MOTS && part.some((m) => m.startsWith("Prénom")));

// Sans base, ou le dépôt en panne : moins de mots, jamais une erreur ; une panne n'est pas gardée.
r = await dicter(GREG, socle(), ENV_SOCLE);
cas("sans base des recherches : les communes des biens seulement", r.status === 200 && JSON.stringify(rendu) === '["Cologny","Vandœuvres","Perroy"]');
oublierBiens();
githubEnPanne = true;
r = await dicter();
cas("le dépôt illisible : les noms et les communes des recherches, 200", r.status === 200 && rendu[0] === "Tour" && !rendu.includes("Cologny"));
githubEnPanne = false;
const avant = lecturesGithub;
await dicter();
cas("la panne n'est pas gardée : le dépôt est relu", lecturesGithub === avant + 3 && rendu.includes("Cologny"));
// Le dépôt sans réponse : le jeton pris, les mots-clés ont 300 ms, et la requête suivante ne partage pas la lecture suspendue.
oublierBiens();
githubSuspendu = true;
const debut = Date.now();
r = await Promise.race([dicter(), delai(5000)]);
cas("le dépôt sans réponse : 200 en moins d'une seconde, sans les communes des biens", r !== "délai" && r.status === 200 && Date.now() - debut < 1000
  && rendu[0] === "Tour" && !rendu.includes("Cologny"));
githubSuspendu = false;
r = await Promise.race([dicter(), delai(2000)]);
cas("la requête suivante relit le dépôt elle-même", r !== "délai" && r.status === 200 && rendu.includes("Cologny"));
// Un dépôt lent : la réponse part sans lui, la lecture finit en fond, et la dictée suivante a ses communes.
oublierBiens();
{
  const lent = async (...a) => { await delai(200); return github(...a); };
  const ouvrir = () => dicteeRoute(req("/dictee"), ENV, "/dictee", CONFIG, GREG, lent, socle(), (p) => enFond.push(p)).then(garder);
  await ouvrir();
  const sans = !rendu.includes("Cologny");
  await enFond.at(-1);
  await ouvrir();
  cas("un dépôt lent ne retient pas la dictée, et sert à la suivante", sans && rendu.includes("Cologny"));
}
{
  const t = Date.now();
  await dicter(GREG, async (...a) => { await delai(300); return socle()(...a); });
  cas("le jeton et les mots-clés se prennent ensemble", Date.now() - t < 550 && rendu.includes("Cologny"));
}

// Les refus.
const nAppels = appels.length;
cas("Alix : 403", (await dicter({ ...GREG, via: "alix" })).status === 403);
cas("Alix, la remise au propre : 403", (await propre({ texte: "x" }, socle(), { ...GREG, via: "alix" })).status === 403);
cas("sans socle réglé : 503", (await dicter(GREG, socle(), { RECHERCHES: D1 })).status === 503);
cas("une adresse de socle non https : 503", (await dicter(GREG, socle(), { ...ENV, SOCLE_URL: "http://porte" })).status === 503);
cas("GET : introuvable", (await dicteeRoute(new Request("https://g/api/gestion/dictee"), ENV, "/dictee", CONFIG, GREG, github, socle())).status === 404);
cas("aucun de ces refus n'appelle le socle", appels.length === nAppels);

// Les réponses du socle d'une autre forme, ou en erreur : 502, sans rien recopier.
const mauvaises = [
  ["sans jeton", { ...BONNE, jeton: undefined }],
  ["un jeton vide", { ...BONNE, jeton: "", adresse: ADRESSE("") }],
  ["une adresse ws://", { ...BONNE, adresse: BONNE.adresse.replace("wss:", "ws:") }],
  ["une adresse d'un autre hôte", { ...BONNE, adresse: "wss://ailleurs.example/v1/speech-to-text/realtime?token=jeton-unique-123" }],
  ["un hôte qui commence pareil", { ...BONNE, adresse: "wss://api.elevenlabs.io.ailleurs.example/v1/speech-to-text/realtime?token=jeton-unique-123" }],
  ["un autre chemin", { ...BONNE, adresse: "wss://api.elevenlabs.io/v1/autre?token=jeton-unique-123" }],
  ["une adresse qui ne porte pas le jeton", { ...BONNE, adresse: ADRESSE("autre") }],
  ["une durée en texte", { ...BONNE, duree: "300" }],
  ["des mots qui ne sont pas une liste", { ...BONNE, mots: "Marion" }],
  ["un corps illisible", "pas du json"],
];
for (const [nom, corps] of mauvaises) {
  const x = await dicter(GREG, socle(corps));
  cas(`${nom} : 502`, x.status === 502 && !(await lu(x)).jeton);
}
cas("un mot de 50 caractères en émojis (100 en UTF-16) : accepté", (await dicter(GREG, socle({ ...BONNE, mots: ["😀".repeat(50)] }))).status === 200);
cas("l'adresse en Europe est acceptée", (await dicter(GREG, socle({ ...BONNE, adresse: BONNE.adresse.replace("api.", "api.eu.residency.") }))).status === 200);
for (const statut of [201, 400, 401, 404, 500, 502]) {
  const x = await dicter(GREG, socle({ erreur: "détail interne du socle" }, statut));
  const t = await x.text();
  rendus.push(t);
  cas(`le socle répond ${statut} : 502, son corps n'est pas recopié`, x.status === 502 && !t.includes("détail interne"));
}
cas("le socle injoignable : 502", (await dicter(GREG, async () => { throw new Error("réseau"); })).status === 502);
let limite = await dicter(GREG, socle({ erreur: "trop" }, 429, { "retry-after": "17" }));
cas("429 du socle : 429, le même Retry-After", limite.status === 429 && limite.headers.get("retry-after") === "17" && limite.headers.get("cache-control") === "no-store");
limite = await dicter(GREG, socle({}, 429));
cas("429 sans délai lisible : une minute", limite.status === 429 && limite.headers.get("retry-after") === "60");

// ─── La remise au propre ──
const avantPropre = appels.length;
const refus = [
  ["un texte vide", { texte: "" }], ["des espaces seuls", { texte: "   \n " }], ["sans texte", {}], ["un texte qui n'est pas du texte", { texte: 42 }],
  ["10 001 caractères", { texte: "a".repeat(10001) }], ["plus de 15 000 octets", { texte: "€".repeat(5001) }], ["un corps illisible", "{"], ["une liste", []],
];
for (const [nom, corps] of refus) cas(`${nom} : 400`, (await propre(corps)).status === 400);
cas("aucun de ces refus n'appelle le socle", appels.length === avantPropre);
cas("10 000 caractères tout juste : accepté", (await propre({ texte: "a".repeat(10000) })).status === 200);
await propre({ texte: "\"".repeat(8000) }, socle({ texte: "ok" }), { courtier: "borne", role: "courtier" });
cas("un corps de plus de 16 Kio sous les 64 Kio de la porte : tous les mots-clés gardés", appels.at(-1).corps.texte.length === 8000
  && new TextEncoder().encode(appels.at(-1).o.body).length > 16 * 1024 && new TextEncoder().encode(appels.at(-1).o.body).length <= 64 * 1024
  && appels.at(-1).corps.mots.length === bornes.length);
let tires = 0;
const sansFin = new ReadableStream({ pull(c) { if (++tires > 200) c.close(); else c.enqueue(new Uint8Array(1024).fill(32)); } });
const flot = new Request("https://gestion.fourseasonsproperties.ch/api/gestion/dictee/propre", { method: "POST", body: sansFin, duplex: "half" });
const x = await Promise.race([dicteeRoute(flot, ENV, "/dictee/propre", CONFIG, GREG, github, socle()), delai(2000)]);
cas("un corps sans Content-Length lu jusqu'à 64 Kio seulement : 400", x !== "délai" && x.status === 400 && tires <= 70);
r = await propre({ texte: "  euh, Marion Dubwa veut voir Cologny  ", mots: ["choisi par la page"] });
j = await lu(r);
const versPropre = appels.at(-1);
cas("200, no-store, {texte} seul", r.status === 200 && r.headers.get("cache-control") === "no-store" && JSON.stringify(j) === '{"texte":"Un texte propre."}');
cas("au socle : /dictee/propre, {texte, mots}, le texte sans ses blancs, les mots de la gestion", versPropre.url === `${SOCLE_URL}/site/four-seasons-properties/dictee/propre`
  && versPropre.corps.texte === "euh, Marion Dubwa veut voir Cologny" && versPropre.corps.mots[0] === "Tour" && !versPropre.corps.mots.includes("choisi par la page")
  && versPropre.o.headers["x-gestion-compte"] === "gl@fourseasonsgroup.ch");
for (const [nom, corps] of [["un texte qui n'est pas du texte", { texte: 3 }], ["un texte vide", { texte: " " }], ["sans texte", {}], ["un corps illisible", "<html>"]]) {
  cas(`la remise au propre rend ${nom} : 502`, (await propre({ texte: "bonjour" }, socle(corps))).status === 502);
}
cas("la remise au propre refusée par le socle : 502", (await propre({ texte: "bonjour" }, socle({ erreur: "x" }, 502))).status === 502);
limite = await propre({ texte: "bonjour" }, socle({}, 429, { "retry-after": "5" }));
cas("la remise au propre bornée : 429, Retry-After repris", limite.status === 429 && limite.headers.get("retry-after") === "5");
const delais = [];
const timeoutVrai = AbortSignal.timeout;
AbortSignal.timeout = (ms) => { delais.push(ms); return timeoutVrai.call(AbortSignal, ms); };
await dicter();
await propre({ texte: "bonjour" });
AbortSignal.timeout = timeoutVrai;
cas("délais vers le socle : 15 s pour le jeton, 90 s pour la remise au propre", JSON.stringify(delais) === "[15000,90000]");

// ─── Par le worker : la session, Alix, l'origine, le micro des pages privées ──
{
  const { signer } = await import(pathToFileURL(path.join(GESTION, "serveur.mjs")));
  const worker = (await import(pathToFileURL(path.join(RACINE, "templates", "myproperties", "_worker.js")))).default;
  const SECRET = "s".repeat(40);
  const etat = fauxGithub(RACINE);
  const versGithub = globalThis.fetch;
  const auSocle = [];
  globalThis.fetch = async (url, o) => {
    if (!String(url).startsWith(SOCLE_URL)) return versGithub(url, o);
    auSocle.push({ url: String(url), o });
    return new Response(JSON.stringify(BONNE), { status: 200 });
  };
  const env = {
    GESTION_COMPTES: JSON.stringify([{ courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: "x" }]),
    GESTION_SECRET: SECRET, GESTION_GITHUB_TOKEN: "jeton", GESTION_ALIX_CLE: "k".repeat(40), GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch",
    ...ENV, ASSETS: { fetch: (q) => new Response(`CONTENU:${new URL(q.url).pathname}`) },
  };
  const ORIGINE = "https://gestion.fourseasonsproperties.ch";
  const cookie = { Cookie: `mp_gestion=${await signer({ c: "gregory-lyonnet", exp: Math.floor(Date.now() / 1000) + 600 }, SECRET)}` };
  const par = (chemin, entetes = {}, methode = "POST") => worker.fetch(new Request(ORIGINE + chemin, { method: methode, headers: entetes }), env);
  oublierBiens();
  cas("sans session : 401", (await par("/api/gestion/dictee")).status === 401 && auSocle.length === 0);
  const w = await par("/api/gestion/dictee", cookie);
  const wj = await w.json();
  cas("avec la session : branchée, 200, le dépôt lu par GitHub", w.status === 200 && wj.jeton === BONNE.jeton && auSocle.length === 1 && etat.appels === 3
    && wj.mots.includes("Cologny"));
  cas("une autre origine : 403", (await par("/api/gestion/dictee", { ...cookie, Origin: "https://ailleurs.example" })).status === 403 && auSocle.length === 1);
  cas("Alix par sa clé : 403", (await par("/api/gestion/dictee", { Authorization: `Bearer ${"k".repeat(40)}`, "X-Gestion-Compte": "gl@fourseasonsgroup.ch" })).status === 403 && auSocle.length === 1);
  const page = await par("/gestion/", cookie, "GET");
  cas("les pages privées de la gestion ouvrent le micro à elles seules", page.headers.get("permissions-policy") === "microphone=(self)");
  const connexion = await par("/gestion/connexion", {}, "GET");
  cas("la page de connexion aussi", connexion.headers.get("permissions-policy") === "microphone=(self)");
  globalThis.fetch = versGithub;
}

console.error = consoleErreur;
const tout = rendus.join("\n");
cas("la clé du site n'est dans aucune réponse", !tout.includes(CLE));
cas("le journal ne garde ni jeton, ni adresse, ni texte, ni mots, ni clé", journal.length > 0
  && !journal.some((l) => /jeton-unique|wss:|Dubwa|Marion|Cologny|détail interne/.test(l) || l.includes(CLE)));

console.log(`\n${ok} réussis, ${ko} échoués (dictée)`);
if (ko) process.exit(1);
