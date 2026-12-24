// Les accès nominatifs aux trois sites (Greg, vocal du 06.12.2026) : gestion/personnes.mjs, gestion/actions.mjs et
// _worker.js.
//
// Ce qui compte : un identifiant et un mot de passe par personne ouvrent les sites choisis, et seulement eux ; rien de
// lisible sur la personne ni son mot de passe dans R2 ; chaque entrée est comptée ; changer le mot de passe, révoquer,
// laisser expirer ou effacer ferme les sessions ouvertes ; le mot de passe commun reste un secours tant que Greg ne le
// coupe pas, et ne se coupe que si un accès permanent ouvre le site ; Marbella et Dubaï vérifient sans GESTION_SECRET
// et restent publics tant que Greg ne les ferme pas ; les biens hors marché gardent leur mot de passe ; les échecs se
// comptent par identifiant et par adresse ; les écritures sont conditionnelles ; Greg est prévenu (connexion, veille de
// l'échéance, trois échecs) sans que l'avis retarde ni empêche l'entrée ; Alix ne fait que ce qui lui revient ; sans
// ACCES_SECRET, les accès nominatifs restent fermés et le mot de passe commun ouvre comme avant.
//
// Usage : node tests/personnes.test.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { BIEN_ESSAI, ecrireSiteMjs, siteDeTest, fauxGithub, fauxR2, fauxD1 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
const SITE = siteDeTest(path.join(RACINE, "templates", "myproperties"));
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { oublierAcces } = await import(pathToFileURL(path.join(SITE, "gestion", "acces.mjs")));
const { oublierPersonnes, personneDuJeton, sessionDuJeton } = await import(pathToFileURL(path.join(SITE, "gestion", "personnes.mjs")));
const { oublierCompteurs } = await import(pathToFileURL(path.join(SITE, "gestion", "compteurs.mjs")));

const SITE_CH = "https://fspgeneva.com";
const GESTION = "https://gestion.fourseasonsproperties.ch";
const MDP_COMPTE = "mot-de-passe-de-test";
const HASH = await fabriquerHash(MDP_COMPTE);
const CLE_ALIX = "k".repeat(40);
const COMPTES = [
  { courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: HASH },
  { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch", role: "courtier", hash: HASH },
];
// Un R2 qui tient ses etags et ses conditions (onlyIf), comme le vrai : une écriture conditionnelle refusée rend null.
// Et sa limite : une écriture par seconde sur un même objet, au-delà R2 lève (429, code 10058). L'horloge de cette
// limite avance d'une seconde à chaque geste de la gestion (un humain ne clique pas deux fois dans la même seconde) ;
// les visiteurs, eux, arrivent ensemble.
const BASE = fauxR2();
let decalage = 0;
const horloge = () => performance.now() + decalage;
const derniereEcriture = new Map();
let ecrituresR2 = 0;
let versions = 0;
const etags = new Map();
const refuser = new Set();
// `intercepte(genre, cle)` : « refus » rend une écriture refusée (null), « panne » fait lever la lecture ou l'écriture.
let intercepte = () => undefined;
const R2 = {
  objets: BASE.objets,
  async get(cle, o) {
    if (intercepte("get", cle) === "panne") throw new Error("R2 injoignable");
    const r = await BASE.get(cle, o);
    return r && { ...r, etag: etags.get(cle) };
  },
  async put(cle, octets, options = {}) {
    const si = options.onlyIf;
    const geste = intercepte("put", cle);
    if (geste === "panne") throw new Error("R2 injoignable");
    if (geste === "refus") return null;
    if (refuser.has(cle)) { refuser.delete(cle); return null; }
    if (horloge() - (derniereEcriture.get(cle) ?? -Infinity) < 1000) throw new Error("put: We encountered an internal error. (10058)");
    derniereEcriture.set(cle, horloge());
    ecrituresR2++;
    if (si instanceof Headers && si.get("If-None-Match") === "*" && BASE.objets.has(cle)) return null;
    if (si && !(si instanceof Headers) && si.etagMatches && si.etagMatches !== etags.get(cle)) return null;
    await BASE.put(cle, octets, options);
    etags.set(cle, "e" + ++versions);
    return { key: cle, etag: etags.get(cle) };
  },
  head: (cle) => BASE.head(cle),
  // Pour le test seulement : poser un objet tel quel, hors de la limite.
  async poser(cle, octets) { await BASE.put(cle, octets); etags.set(cle, "e" + ++versions); },
  delete: (cle) => { etags.delete(cle); return BASE.delete(cle); },
};
// Les avis à Greg : la porte du socle, qui note ce qu'elle reçoit ; `panne` la fait échouer.
const SOCLE = "https://porte.socle.test";
const CLE_SOCLE = "c".repeat(40);
const avis = [];
let panne = false;
// `refus` : le nombre de prochains envois auxquels le socle répond 502 (avis non parti, pas noté « vu »).
let refus = 0;
let envois = 0;
// Posé après fauxGithub, qui remplace fetch à son tour : ce qui ne va pas au socle lui est passé.
function fauxSocle() {
  const suivant = globalThis.fetch;
  globalThis.fetch = async (url, o) => {
    if (!String(url).startsWith(SOCLE)) return suivant(url, o);
    envois++;
    if (panne) throw new Error("socle injoignable");
    if (refus > 0) { refus--; return new Response("non parti", { status: 502 }); }
    avis.push({ url: String(url), corps: JSON.parse(o.body), cle: o.headers.authorization });
    return new Response("ok");
  };
}
// La forme de la page déployée (scripts/myproperties_page_acces.py) : le libellé, puis le champ du mot de passe.
const PAGE_401 = '<html lang="en"><body><div class="error-message-wrapper"><div>Incorrect password.</div></div>'
  + '<form action="/__acces" method="post"><label for="pass">Password</label><input autofocus id="pass" name="pass" type="password"/>'
  + '<input name="path" type="hidden" value="__chemin__"/></form></body></html>';

function assets(requete) {
  const chemin = new URL(requete.url).pathname;
  const html = (t) => new Response(t, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  if (chemin === "/401.html" || chemin === "/en/401.html") return html(PAGE_401);
  if (chemin === "/404.html" || chemin === "/en/404.html") return html("<p>404</p>");
  return html("PAGE " + chemin);
}
// La clé des accès nominatifs, la même sur les trois projets Pages, et la base des compteurs (COMPTEURS, D1).
const ACCES_SECRET = "a".repeat(40);
const D1 = await fauxD1();
let COMPTEURS = D1;
const MDP_BIEN = "Essai-2026";
let sansCle = false;
const env = () => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton",
  GESTION_ALIX_CLE: CLE_ALIX, GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch", MYPROPERTIES_ACCES: "preversion",
  [`MYPROPERTIES_OFFMARKET_${BIEN_ESSAI.cle}`]: MDP_BIEN,
  PHOTOS: R2, ASSETS: { fetch: assets }, SOCLE_URL: SOCLE, SOCLE_SITE_CLE: CLE_SOCLE, ...(sansCle ? {} : { ACCES_SECRET }),
  ...(COMPTEURS ? { COMPTEURS } : {}),
});

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}
const biscuit = (r) => (r.headers.get("Set-Cookie") || "").split(";")[0];

// Le contexte d'un Worker : ce qui part après la réponse (waitUntil) est attendu avant de rendre la main au test,
// pour que ce qui s'y fait (la veille, les avis, les connexions) soit vérifié aussi.
function contexte() {
  const promesses = [];
  return { ctx: { waitUntil: (p) => { promesses.push(p); } }, fin: () => Promise.all(promesses) };
}
async function appel(base, w, e, chemin, { methode = "GET", cookie = "", formulaire, ip = "203.0.113.1" } = {}) {
  const { ctx, fin } = contexte();
  const r = await w.fetch(new Request(base + chemin, {
    method: methode, headers: { "CF-Connecting-IP": ip, ...(cookie ? { Cookie: cookie } : {}) }, body: formulaire ? new URLSearchParams(formulaire) : undefined,
  }), e, ctx);
  const texte = await r.text();
  await fin();
  return { r, status: r.status, texte };
}
const site = (chemin, o) => appel(SITE_CH, worker, env(), chemin, o);
const entrer = (formulaire, w = site, ip) => w("/__acces", { methode: "POST", formulaire: { path: "/", ...formulaire }, ...(ip ? { ip } : {}) });
async function gestion(chemin, { methode = "GET", corps, entetes = {} } = {}) {
  decalage += 1100;
  const { ctx, fin } = contexte();
  const r = await worker.fetch(new Request(GESTION + chemin, {
    method: methode, headers: { "Content-Type": "application/json", ...entetes }, body: corps ? JSON.stringify(corps) : undefined,
  }), env(), ctx);
  const lu = await r.json().catch(() => null);
  await fin();
  return { status: r.status, corps: lu };
}
async function connecter(email) {
  const r = await worker.fetch(new Request(GESTION + "/gestion/connexion", { method: "POST", body: new URLSearchParams({ email, pass: MDP_COMPTE }) }), env(), contexte().ctx);
  return { Cookie: biscuit(r), Origin: GESTION };
}
const oublier = () => { oublierAcces(); oublierPersonnes(); };
// Les compteurs (D1) : les essais (p:, a:, i:), les avis de connexion (c:), les veilles (v:).
const oublierEssais = () => { D1.sqlite.exec("DELETE FROM acces_compteurs WHERE substr(cle, 1, 2) IN ('p:', 'a:', 'i:')"); oublierCompteurs(); };
const oublierAvisConnexion = () => D1.sqlite.exec("DELETE FROM acces_compteurs WHERE cle LIKE 'c:%'");
const comptes = (prefixe) => D1.sqlite.prepare("SELECT COUNT(*) AS n FROM acces_compteurs WHERE cle LIKE ? AND n > 0").get(prefixe + "%").n;
const texteR2 = (cle) => (R2.objets.get(cle) ? new TextDecoder().decode(R2.objets.get(cle).octets) : "");
const dans = (s) => Math.floor(Date.now() / 1000) + s;
const sha256 = async (t) => Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(t))), (o) => o.toString(16).padStart(2, "0")).join("");

const gh = fauxGithub(RACINE);
fauxSocle();
const greg = await connecter("gl@fourseasonsgroup.ch");
const lea = await connecter("lea@fourseasonsproperties.ch");
const alix = { Authorization: `Bearer ${CLE_ALIX}`, "X-Gestion-Compte": "gl@fourseasonsgroup.ch" };

console.log("avant tout accès");
let page = await site("/");
cas("Genève demande le mot de passe", page.status === 401);
cas("la page ne demande pas d'identifiant tant que personne n'a d'accès", !page.texte.includes('name="identifiant"'));
const commun = biscuit((await entrer({ pass: "preversion" })).r);
cas("le mot de passe commun ouvre, comme avant", commun.startsWith("mp_acces=") && (await site("/", { cookie: commun })).status === 200);

console.log("\nles droits");
cas("un courtier ne voit pas les accès", (await gestion("/api/gestion/personnes", { entetes: lea })).status === 403);
cas("Alix, avec le compte de Greg, les lit", (await gestion("/api/gestion/personnes", { entetes: alix })).status === 200);
cas("Greg, si", (await gestion("/api/gestion/personnes", { entetes: greg })).status === 200);

console.log("\ncréer");
const creer = (corps) => gestion("/api/gestion/personnes", { methode: "POST", entetes: greg, corps });
const julien = await creer({ nom: "Julien", identifiant: "Julien", motDePasse: "Leman-1234-ab", sites: ["geneve", "marbella", "dubai"], echeance: null });
cas("un accès permanent aux trois sites", julien.status === 201 && julien.corps.personne.type === "permanent" && julien.corps.personne.identifiant === "julien");
const avocat = await creer({ nom: "Maître Rochat", identifiant: "rochat", motDePasse: "Cedre-5678-cd", sites: ["geneve"], echeance: null });
cas("un avocat, Genève seulement", avocat.status === 201);
const visiteur = await creer({ nom: "Visiteur", identifiant: "visite", motDePasse: "Opale-0000-ef", sites: ["geneve"], echeance: dans(3600) });
cas("un accès éphémère, avec son échéance", visiteur.status === 201 && visiteur.corps.personne.type === "ephemere" && visiteur.corps.personne.echeance > dans(0));
cas("un identifiant déjà pris est refusé", (await creer({ nom: "Autre", identifiant: " JULIEN ", motDePasse: "Leman-9999-gh", sites: ["geneve"] })).status === 409);
cas("moins de douze caractères, refusé", (await creer({ nom: "Autre", identifiant: "autre", motDePasse: "Onze-chars1", sites: ["geneve"] })).status === 400);
const courant = await creer({ nom: "Autre", identifiant: "autre", motDePasse: "MotDePasse-1234", sites: ["geneve"] });
cas("un mot de passe courant, refusé", courant.status === 400 && courant.corps.erreur === "Ce mot de passe est trop courant.");
cas("et une suite de chiffres", (await creer({ nom: "Autre", identifiant: "autre", motDePasse: "1234 5678 9012", sites: ["geneve"] })).status === 400);
cas("ou un seul signe répété", (await creer({ nom: "Autre", identifiant: "autre", motDePasse: "aaaa-aaaa-aaaa", sites: ["geneve"] })).status === 400);
const genere = await creer({ nom: "Généré", identifiant: "genere", sites: ["geneve"], echeance: null });
const mdpGenere = genere.corps?.motDePasse || "";
cas("sans mot de passe, la gestion en crée un de 80 bits et le rend une fois", genere.status === 201 && /^[a-km-np-z2-9]{4}(-[a-km-np-z2-9]{4}){3}$/.test(mdpGenere));
cas("sans site, refusé", (await creer({ nom: "Autre", identifiant: "autre", motDePasse: "Leman-9999-gh", sites: [] })).status === 400);
cas("une échéance passée est refusée", (await creer({ nom: "Autre", identifiant: "autre", motDePasse: "Leman-9999-gh", sites: ["geneve"], echeance: dans(-10) })).status === 400);
cas("sans nom, refusé", (await creer({ nom: " ", identifiant: "autre", motDePasse: "Leman-9999-gh", sites: ["geneve"] })).status === 400);

console.log("\nrien de lisible dans R2");
const brut = texteR2("acces/personnes.json") + texteR2("acces/personnes-fiches.json");
cas("ni nom, ni identifiant, ni mot de passe", brut.length > 0 && !/julien|rochat|leman-1234|cedre-5678/i.test(brut));
cas("le mot de passe est une empreinte PBKDF2 salée", texteR2("acces/personnes.json").includes("pbkdf2-sha256$100000$"));
cas("l'empreinte de l'identifiant demande ACCES_SECRET : un SHA-256 sans clé ne la retrouve pas",
  !texteR2("acces/personnes.json").includes(await sha256("identifiant:julien")) && /"ident":"[0-9a-f]{64}"/.test(texteR2("acces/personnes.json")));
cas("la liste ne rend jamais d'empreinte", !JSON.stringify((await gestion("/api/gestion/personnes", { entetes: greg })).corps).includes("pbkdf2"));

console.log("\nentrer");
page = await site("/");
cas("la page demande maintenant l'identifiant, avant le mot de passe",
  page.texte.indexOf('name="identifiant"') > 0 && page.texte.indexOf('name="identifiant"') < page.texte.indexOf('id="pass"'));
cas("l'identifiant prend le focus, le mot de passe le perd", /<input autofocus id="identifiant"/.test(page.texte) && !/<input autofocus id="pass"/.test(page.texte));
cas("le mot de passe commun ouvre encore, identifiant vide", (await entrer({ pass: "preversion" })).status === 303);
const mauvais = await entrer({ identifiant: "julien", pass: "Leman-0000-ij" });
cas("un mauvais mot de passe est refusé", mauvais.status === 401 && mauvais.texte.includes("Incorrect username or password."));
cas("après une erreur, l'identifiant reste dans son champ, et le mot de passe garde le focus",
  mauvais.texte.includes('id="identifiant" name="identifiant" type="text" maxlength="64" value="julien"') && /<input autofocus id="pass"/.test(mauvais.texte));
cas("l'identifiant gardé est échappé", (await entrer({ identifiant: 'a"><script>x', pass: "Leman-0000-ij" })).texte.includes('value="a&quot;&gt;&lt;script&gt;x"'));
cas("un identifiant inconnu aussi, même message", (await entrer({ identifiant: "personne", pass: "Leman-1234-ab" })).texte.includes("Incorrect username or password."));
const secours = await entrer({ identifiant: "julien", pass: "preversion" });
cas("un identifiant et le mot de passe commun ouvrent encore, tant que Greg ne l'a pas coupé : le secours",
  secours.status === 303 && biscuit(secours.r).startsWith("mp_acces="));
const entree = await entrer({ identifiant: " Julien ", pass: "Leman-1234-ab", path: "/property/une-villa" });
const cJulien = biscuit(entree.r);
cas("le bon identifiant (sans casse ni espace) et son mot de passe ouvrent", entree.status === 303 && cJulien.startsWith("mp_personne=")
  && entree.r.headers.get("Location") === "/property/une-villa");
cas("le cookie ne porte ni l'identifiant ni le mot de passe", !/julien|leman/i.test(cJulien));
const idJ = julien.corps.personne.id;
const avisJ = avis.filter((a) => a.corps.evenement === "connexion" && a.corps.id === idJ);
cas("Greg est prévenu de l'entrée : l'id, le site, l'heure, par la porte du socle et la clé du site",
  avisJ.length === 1 && avisJ[0].url === `${SOCLE}/site/four-seasons-properties/acces` && avisJ[0].corps.site === "geneve"
  && Number.isInteger(avisJ[0].corps.t) && avisJ[0].cle === `Bearer ${CLE_SOCLE}` && !JSON.stringify(avisJ[0].corps).includes("Julien"));
cas("un mauvais mot de passe ne prévient pas d'une entrée", !avis.some((a) => a.corps.evenement === "connexion" && a.corps.id !== idJ));
const servie = await site("/", { cookie: cJulien });
cas("le site s'ouvre avec ce cookie", servie.status === 200 && servie.texte === "PAGE /");
cas("la session se prolonge à chaque page", (servie.r.headers.get("Set-Cookie") || "").startsWith(cJulien + "; Path=/; Max-Age=300"));
cas("un cookie forgé est refusé", (await site("/", { cookie: cJulien.replace(/.$/, (c) => (c === "0" ? "1" : "0")) })).status === 401);
cas("la sortie le ferme", ((await site("/__sortie")).r.headers.get("Set-Cookie") || "").includes("mp_personne=; Path=/; Max-Age=0"));
cas("un bien hors marché reste fermé : son mot de passe est demandé", (await site(`/property/${BIEN_ESSAI.slug}`, { cookie: cJulien })).status === 401);
const { valeur: lesAcces } = { valeur: JSON.parse(texteR2("acces/personnes.json")) };
const pJ = lesAcces.personnes[julien.corps.personne.id];
const finJ = dans(3600);
const forge = `mp_personne=${julien.corps.personne.id}.${pJ.ver}.${finJ}.${(await sha256(`session:${julien.corps.personne.id}:${pJ.ver}:${finJ}:${pJ.hash}`)).slice(0, 40)}`;
cas("qui lit R2 sans ACCES_SECRET ne fabrique pas de cookie (l'ancien calcul, sans clé)", (await site("/", { cookie: forge })).status === 401);
// L'accès de Greg n'est plus déconnecté (Julien, 14.12.2026) : le même accès que Julien, sous l'id de Greg.
{
  const avant = texteR2("acces/personnes.json");
  const tous = JSON.parse(avant);
  tous.personnes["02722ae8fff0"] = tous.personnes[idJ];
  await R2.poser("acces/personnes.json", new TextEncoder().encode(JSON.stringify(tous)));
  oublier();
  const g = await entrer({ identifiant: "julien", pass: "Leman-1234-ab" });
  const cGreg = biscuit(g.r);
  const AN = 365 * 24 * 3600;
  const finDe = (c) => Number(String(c).split("=")[1].split(".")[2]);
  cas("l'accès de Greg : un cookie d'un an", cGreg.startsWith("mp_personne=02722ae8fff0.") && /Max-Age=31536000\b/.test(g.r.headers.get("Set-Cookie") || "")
    && Math.abs(finDe(cGreg) - dans(AN)) <= 5);
  const pg = await site("/", { cookie: cGreg });
  const cPg = (pg.r.headers.get("Set-Cookie") || "").split(";")[0];
  cas("chaque page lui rend un cookie d'un an", pg.status === 200 && cPg.startsWith("mp_personne=02722ae8fff0.") && /Max-Age=31536000\b/.test(pg.r.headers.get("Set-Cookie") || ""));
  // 200 jours plus tard, sans s'être reconnecté : la page passe, et son cookie repart pour un an depuis ce jour-là.
  const vraiNow = Date.now;
  Date.now = () => vraiNow() + 200 * 24 * 3600 * 1000;
  let tard;
  try {
    tard = await site("/", { cookie: cGreg });
  } finally {
    Date.now = vraiNow;
  }
  const cTard = (tard.r.headers.get("Set-Cookie") || "").split(";")[0];
  cas("200 jours plus tard, la page s'ouvre et la fin de sa session est repoussée d'un an", tard.status === 200
    && Math.abs(finDe(cTard) - (dans(AN) + 200 * 24 * 3600)) <= 5);
  cas("le cookie repoussé ouvre le site", (await site("/", { cookie: cPg })).status === 200);
  // Le cookie neuf est frappé sur l'état même qui a vérifié l'ancien : un mot de passe changé entre deux lectures de
  // R2 (ver + 1) ne donne pas à l'ancien cookie un jeton valable sous le nouvel état. Ici, chaque lecture manque le
  // cache (l'horloge avance de 11 secondes à chaque appel) et la première seule voit l'ancien état.
  {
    const nouveau = JSON.parse(JSON.stringify(tous));
    nouveau.personnes["02722ae8fff0"].ver += 1;
    await R2.poser("essai/ancien.json", new TextEncoder().encode(JSON.stringify(tous)));
    await R2.poser("acces/personnes.json", new TextEncoder().encode(JSON.stringify(nouveau)));
    oublier();
    const vraiGet = R2.get;
    let lectures = 0;
    R2.get = (cle, o) => vraiGet(cle === "acces/personnes.json" && lectures++ === 0 ? "essai/ancien.json" : cle, o);
    const vraiNow = Date.now;
    let pas = 0;
    Date.now = () => vraiNow() + 11000 * ++pas;
    let rendu;
    try {
      rendu = await sessionDuJeton(env(), "geneve", cPg.split("=")[1]);
    } finally {
      R2.get = vraiGet;
      Date.now = vraiNow;
    }
    oublier();
    cas("cookie vérifié sur l'ancien état, état changé : le jeton rendu est refusé sous le nouvel état",
      lectures === 1 && rendu?.id === "02722ae8fff0" && !!rendu.jeton && (await personneDuJeton(env(), "geneve", rendu.jeton)) === null
      && (await site("/", { cookie: `mp_personne=${rendu.jeton}` })).status === 401);
    await R2.poser("acces/personnes.json", new TextEncoder().encode(JSON.stringify(tous)));
    R2.delete("essai/ancien.json");
    oublier();
  }
  const sg = JSON.parse((await site("/__session", { cookie: cGreg })).texte);
  cas("la page reçoit sa durée : plus de fermeture après 5 minutes", sg.connecte === true && sg.duree === AN);
  const pj = await site("/", { cookie: cJulien });
  cas("les autres accès gardent leur cookie, 5 minutes, et 12 heures au plus", (pj.r.headers.get("Set-Cookie") || "").startsWith(cJulien + "; Path=/; Max-Age=300")
    && finDe(cJulien) <= dans(12 * 3600));
  Date.now = () => vraiNow() + 13 * 3600 * 1000;
  let tardJ;
  try {
    tardJ = await site("/", { cookie: cJulien });
  } finally {
    Date.now = vraiNow;
  }
  cas("au-delà de 12 heures, un autre accès ressaisit", tardJ.status === 401);
  const sj = JSON.parse((await site("/__session", { cookie: cJulien })).texte);
  cas("les autres accès gardent 5 minutes", sj.connecte === true && sj.duree === 300);
  // Son accès du téléphone aussi (Julien, 15.12.2026).
  const tel = JSON.parse(avant);
  tel.personnes["ea8f534c8003"] = tel.personnes[idJ];
  delete tel.personnes[idJ];
  await R2.poser("acces/personnes.json", new TextEncoder().encode(JSON.stringify(tel)));
  oublier();
  const gt = await entrer({ identifiant: "julien", pass: "Leman-1234-ab" });
  const cTel = biscuit(gt.r);
  cas("l'accès du téléphone de Greg : un cookie d'un an", cTel.startsWith("mp_personne=ea8f534c8003.") && /Max-Age=31536000\b/.test(gt.r.headers.get("Set-Cookie") || ""));
  const sgt = await site("/__session", { cookie: cTel });
  const st = JSON.parse(sgt.texte);
  cas("son téléphone ne se ferme plus après 5 minutes", st.connecte === true && st.duree === 31536000
    && /^mp_personne=ea8f534c8003\..+Max-Age=31536000/.test(sgt.r.headers.get("Set-Cookie") || ""));
  await R2.poser("acces/personnes.json", new TextEncoder().encode(avant));
  oublier();
}
cas("l'avocat n'entre que sur ses sites", (await entrer({ identifiant: "rochat", pass: "Cedre-5678-cd" })).status === 303);

console.log("\nla fréquence");
await entrer({ identifiant: "julien", pass: "Leman-1234-ab" });
let liste = (await gestion("/api/gestion/personnes", { entetes: greg })).corps.personnes;
let j = liste.find((p) => p.identifiant === "julien");
cas("deux entrées comptées, la dernière datée", j.connexions === 2 && j.derniere >= dans(-5) && j.sept === 2);
cas("le site de chaque entrée est noté", j.recentes.length === 2 && j.recentes.every(([, s]) => s === "geneve"));
cas("un accès jamais utilisé : zéro", liste.find((p) => p.identifiant === "visite").connexions === 0);
cas("un échec ne compte pas", liste.find((p) => p.identifiant === "rochat").connexions === 1);

console.log("\nchanger le mot de passe");
const idJulien = julien.corps.personne.id;
cas("Greg le change", (await gestion(`/api/gestion/personnes/${idJulien}`, { methode: "PUT", entetes: greg, corps: { motDePasse: "Saphir-4321-kl" } })).status === 200);
cas("la session ouverte se ferme", (await site("/", { cookie: cJulien })).status === 401);
cas("l'ancien mot de passe n'ouvre plus", (await entrer({ identifiant: "julien", pass: "Leman-1234-ab" })).status === 401);
const cJulien2 = biscuit((await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" })).r);
cas("le nouveau, si", cJulien2.startsWith("mp_personne=") && (await site("/", { cookie: cJulien2 })).status === 200);
cas("un mot de passe trop court est refusé", (await gestion(`/api/gestion/personnes/${idJulien}`, { methode: "PUT", entetes: greg, corps: { motDePasse: "x" } })).status === 400);

console.log("\nrévoquer");
const idAvocat = avocat.corps.personne.id;
const cAvocat = biscuit((await entrer({ identifiant: "rochat", pass: "Cedre-5678-cd" })).r);
cas("Greg révoque l'avocat", (await gestion(`/api/gestion/personnes/${idAvocat}`, { methode: "PUT", entetes: greg, corps: { revoque: true } })).corps.personne.etat === "revoquee");
cas("sa session se ferme", (await site("/", { cookie: cAvocat })).status === 401);
cas("il n'entre plus", (await entrer({ identifiant: "rochat", pass: "Cedre-5678-cd" })).status === 401);
cas("rétabli, sa session d'avant reste fermée (la version a changé)", (await gestion(`/api/gestion/personnes/${idAvocat}`, { methode: "PUT", entetes: greg, corps: { revoque: false } })).status === 200
  && (await site("/", { cookie: cAvocat })).status === 401);
await gestion(`/api/gestion/personnes/${idAvocat}`, { methode: "PUT", entetes: greg, corps: { revoque: true } });
cas("rétabli, il entre de nouveau", (await gestion(`/api/gestion/personnes/${idAvocat}`, { methode: "PUT", entetes: greg, corps: { revoque: false } })).status === 200
  && (await entrer({ identifiant: "rochat", pass: "Cedre-5678-cd" })).status === 303);

console.log("\nfermer les sessions");
// « Fermer les sessions » (Julien, 21.12.2026) : tous les cookies d'un accès coupés, sur tous les appareils ; le mot de
// passe, l'identifiant, les sites, l'échéance et les connexions restent. Sur un accès de Greg (sous l'id du premier,
// comme plus haut) et sur l'avocat.
{
  const GREG = "02722ae8fff0";
  const lireTous = () => JSON.parse(texteR2("acces/personnes.json"));
  const tous = lireTous();
  tous.personnes[GREG] = tous.personnes[idJulien];
  await R2.poser("acces/personnes.json", new TextEncoder().encode(JSON.stringify(tous)));
  oublier();
  const fermerSessions = (id, entetes = greg) => gestion(`/api/gestion/personnes/${id}/fermer-sessions`, { methode: "POST", entetes, corps: {} });
  const cG = biscuit((await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" })).r);
  const cG2 = biscuit((await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" }, site, "198.51.100.7")).r);
  const cA = biscuit((await entrer({ identifiant: "rochat", pass: "Cedre-5678-cd" })).r);
  cas("deux appareils de Greg et l'avocat ouvrent le site", cG.startsWith(`mp_personne=${GREG}.`) && cG2.startsWith(`mp_personne=${GREG}.`)
    && (await site("/", { cookie: cG })).status === 200 && (await site("/", { cookie: cG2 })).status === 200 && (await site("/", { cookie: cA })).status === 200);
  cas("un courtier ne ferme pas les sessions", (await fermerSessions(GREG, lea)).status === 403);
  cas("Alix non plus : cela se fait dans la gestion", (await fermerSessions(GREG, alix)).status === 403);
  cas("un accès inconnu : 404", (await fermerSessions("aaaaaaaaaaaa")).status === 404);
  const avantG = lireTous().personnes[GREG];
  const fichesAvant = texteR2("acces/personnes-fiches.json");
  const connexionsAvant = (await gestion("/api/gestion/personnes", { entetes: greg })).corps.personnes.find((p) => p.id === GREG).connexions;
  const rG = await fermerSessions(GREG);
  cas("Greg ferme les sessions de son accès", rG.status === 200 && rG.corps.personne.id === GREG && rG.corps.personne.etat === "active");
  // Le cache de cet isolat porte déjà l'état neuf : l'effet est immédiat, sans attendre les dix secondes.
  cas("ses deux appareils sont coupés à l'instant", (await site("/", { cookie: cG })).status === 401 && (await site("/", { cookie: cG2 })).status === 401);
  cas("ni le cookie neuf d'une page : /__session le dit déconnecté", JSON.parse((await site("/__session", { cookie: cG })).texte).connecte !== true);
  const apresG = lireTous().personnes[GREG];
  const { ver: verAvant, ...resteAvant } = avantG, { ver: verApres, ...resteApres } = apresG;
  cas("sa version a monté de 1, rien d'autre n'a changé", verApres === verAvant + 1 && JSON.stringify(resteApres) === JSON.stringify(resteAvant));
  cas("sa fiche (nom, identifiant, mot de passe) n'est pas réécrite", texteR2("acces/personnes-fiches.json") === fichesAvant);
  cas("ses connexions restent", (await gestion("/api/gestion/personnes", { entetes: greg })).corps.personnes.find((p) => p.id === GREG).connexions === connexionsAvant);
  cas("l'avocat, lui, reste ouvert", (await site("/", { cookie: cA })).status === 200);
  const rouvre = await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" });
  const cG3 = biscuit(rouvre.r);
  cas("le mot de passe actuel rouvre", rouvre.status === 303 && cG3.startsWith(`mp_personne=${GREG}.${verAvant + 1}.`) && (await site("/", { cookie: cG3 })).status === 200);
  const avantA = lireTous().personnes[idAvocat];
  cas("l'avocat aussi", (await fermerSessions(idAvocat)).status === 200 && (await site("/", { cookie: cA })).status === 401
    && lireTous().personnes[idAvocat].ver === avantA.ver + 1 && lireTous().personnes[idAvocat].hash === avantA.hash);
  cas("son mot de passe rouvre", (await entrer({ identifiant: "rochat", pass: "Cedre-5678-cd" })).status === 303);
  // Un autre isolat garde l'ancien état dix secondes au plus (DUREE_CACHE) : passé ce délai, il relit R2 et refuse.
  {
    const vieux = lireTous();
    vieux.personnes[idAvocat] = avantA;
    await R2.poser("essai/vieux.json", new TextEncoder().encode(JSON.stringify(vieux)));
    oublier();
    const vraiGet = R2.get;
    R2.get = (cle, o) => vraiGet(cle === "acces/personnes.json" ? "essai/vieux.json" : cle, o);
    let pendant;
    try {
      pendant = (await site("/", { cookie: cA })).status;
    } finally {
      R2.get = vraiGet;
    }
    const vraiNow = Date.now;
    Date.now = () => vraiNow() + 11000;
    let apres;
    try {
      apres = (await site("/", { cookie: cA })).status;
    } finally {
      Date.now = vraiNow;
    }
    cas("un isolat qui a lu l'ancien état l'accepte encore, puis le refuse au-delà de dix secondes", pendant === 200 && apres === 401);
    R2.delete("essai/vieux.json");
    oublier();
  }
  await gestion(`/api/gestion/personnes/${idAvocat}`, { methode: "PUT", entetes: greg, corps: { revoque: true } });
  const verRevoque = lireTous().personnes[idAvocat].ver;
  cas("un accès révoqué est refusé, sans changer sa version", (await fermerSessions(idAvocat)).status === 409 && lireTous().personnes[idAvocat].ver === verRevoque);
  await gestion(`/api/gestion/personnes/${idAvocat}`, { methode: "PUT", entetes: greg, corps: { revoque: false } });
  const expire = lireTous();
  expire.personnes[GREG].echeance = dans(-60);
  await R2.poser("acces/personnes.json", new TextEncoder().encode(JSON.stringify(expire)));
  oublier();
  cas("un accès expiré aussi", (await fermerSessions(GREG)).status === 409);
  const fin = lireTous();
  delete fin.personnes[GREG];
  await R2.poser("acces/personnes.json", new TextEncoder().encode(JSON.stringify(fin)));
  oublier();
}

console.log("\nun accès éphémère expire");
const cVisite = biscuit((await entrer({ identifiant: "visite", pass: "Opale-0000-ef" })).r);
cas("avant l'échéance, il ouvre", (await site("/", { cookie: cVisite })).status === 200);
const vraiMaintenant = Date.now;
Date.now = () => vraiMaintenant() + 2 * 3600 * 1000;
oublier();
cas("après, sa session se ferme", (await site("/", { cookie: cVisite })).status === 401);
oublierEssais();
const expire = await entrer({ identifiant: "visite", pass: "Opale-0000-ef" });
cas("et il n'entre plus, avec le même message", expire.status === 401 && expire.texte.includes("Incorrect username or password."));
cas("son bon mot de passe, expiré, ne compte pas comme un échec", !comptes("i:") && !comptes("p:"));
// La session de la gestion se ferme aussi après quinze minutes sans activité : Greg se reconnecte.
const gregPlusTard = await connecter("gl@fourseasonsgroup.ch");
cas("la gestion le dit expiré", (await gestion("/api/gestion/personnes", { entetes: gregPlusTard })).corps.personnes.find((p) => p.identifiant === "visite").etat === "expiree");
const renomme = await gestion(`/api/gestion/personnes/${visiteur.corps.personne.id}`, { methode: "PUT", entetes: gregPlusTard, corps: { nom: "Visiteur du jeudi", sites: ["geneve"] } });
cas("un accès expiré se renomme (sans échéance envoyée)", renomme.status === 200 && renomme.corps.personne.nom === "Visiteur du jeudi" && renomme.corps.personne.etat === "expiree");
Date.now = vraiMaintenant;
oublier();
const idVisite = visiteur.corps.personne.id;
cas("Greg le prolonge, il ouvre de nouveau", (await gestion(`/api/gestion/personnes/${idVisite}`, { methode: "PUT", entetes: greg, corps: { echeance: dans(7 * 86400) } })).status === 200
  && (await site("/", { cookie: cVisite })).status === 200);
cas("ou le rend permanent", (await gestion(`/api/gestion/personnes/${idVisite}`, { methode: "PUT", entetes: greg, corps: { echeance: null } })).corps.personne.type === "permanent");

// Greg, 09.12.2026 : « Mélanie » était refusé (« Identifiant de 2 à 64 caractères… »), et un identifiant faux ne se
// corrigeait qu'en supprimant l'accès.
console.log("\nun identifiant avec un accent, et qui se corrige");
oublierEssais();
const melanie = await creer({ prenom: "Mélanie", nom: "Tappin", identifiant: "Mélanie", motDePasse: "Lilas-2468-mn", sites: ["geneve"], echeance: null });
const pMel = melanie.corps?.personne || {};
cas("« Mélanie » est accepté, rangé sans accent", melanie.status === 201 && pMel.identifiant === "melanie");
cas("le prénom et le nom, ensemble et chacun à part", pMel.nom === "Mélanie Tappin" && pMel.prenom === "Mélanie" && pMel.famille === "Tappin");
cas("un accès sans prénom garde son nom entier", (await gestion("/api/gestion/personnes", { entetes: greg })).corps.personnes.find((p) => p.identifiant === "rochat").nom === "Maître Rochat");
cas("« MELANIE » est déjà pris", (await creer({ nom: "Autre", identifiant: "MELANIE", motDePasse: "Leman-9999-gh", sites: ["geneve"] })).status === 409);
cas("une espace dans l'identifiant reste refusée", (await creer({ nom: "Autre", identifiant: "mélanie tappin", motDePasse: "Leman-9999-gh", sites: ["geneve"] })).status === 400);
for (const [comment, saisi] of [["avec l'accent", "Mélanie"], ["avec l'accent décomposé, comme l'iPhone (NFD)", "Me\u0301lanie"], ["en majuscules, sans accent", " MELANIE "]]) {
  cas(`elle entre ${comment}`, (await entrer({ identifiant: saisi, pass: "Lilas-2468-mn" })).status === 303);
}
const idMel = pMel.id;
const cMel = biscuit((await entrer({ identifiant: "melanie", pass: "Lilas-2468-mn" })).r);
const corriger = (corps, entetes = greg) => gestion(`/api/gestion/personnes/${idMel}`, { methode: "PUT", entetes, corps });
const corrige = await corriger({ identifiant: "Mélanie.T" });
cas("Greg corrige l'identifiant dans Modifier", corrige.status === 200 && corrige.corps.personne.identifiant === "melanie.t");
oublier();
cas("un identifiant changé ferme les sessions ouvertes avec l'ancien", (await site("/", { cookie: cMel })).status === 401);
cas("le nouvel identifiant ouvre", (await entrer({ identifiant: "melanie.t", pass: "Lilas-2468-mn" })).status === 303);
cas("l'ancien n'ouvre plus", (await entrer({ identifiant: "melanie", pass: "Lilas-2468-mn" })).status === 401);
cas("l'identifiant d'un autre est refusé", (await corriger({ identifiant: "Julien" })).status === 409);
cas("un identifiant illisible est refusé", (await corriger({ identifiant: "m" })).status === 400);
const renommee = await corriger({ prenom: "Mélanie", nom: "Tappin-Roux", identifiant: "melanie.t" });
cas("garder son identifiant en changeant le nom", renommee.status === 200 && renommee.corps.personne.nom === "Mélanie Tappin-Roux");
cas("Alix ne change pas l'identifiant", (await corriger({ identifiant: "melanie" }, alix)).status === 403);
refuser.add("acces/personnes.json");
cas("l'écriture de l'accès refusée : 409", (await corriger({ identifiant: "melanie.x" })).status === 409);
cas("la gestion montre toujours l'identifiant qui ouvre", (await gestion("/api/gestion/personnes", { entetes: greg })).corps.personnes.find((p) => p.id === idMel).identifiant === "melanie.t"
  && (await entrer({ identifiant: "melanie.t", pass: "Lilas-2468-mn" })).status === 303);
const debutLong = Date.now();
cas("un identifiant démesuré à l'entrée est refusé sans s'étendre", (await entrer({ identifiant: "\uFDFA".repeat(200000), pass: "Lilas-2468-mn" })).status === 401 && Date.now() - debutLong < 5000);
cas("l'accès de Mélanie se supprime", (await gestion(`/api/gestion/personnes/${idMel}`, { methode: "DELETE", entetes: greg })).status === 200);
oublierEssais();

console.log("\nle mot de passe commun coupé");
const couper = (s, actif, entetes = greg) => gestion(`/api/gestion/personnes/commun/${s}`, { methode: "PUT", entetes, corps: { actif } });
cas("Alix ne le coupe pas", (await couper("geneve", false, alix)).status === 403);
cas("Greg coupe celui de Genève", (await couper("geneve", false)).status === 200);
cas("le mot de passe commun n'ouvre plus", (await entrer({ pass: "preversion" })).status === 401);
cas("ni derrière un identifiant", (await entrer({ identifiant: "julien", pass: "preversion" })).status === 401);
cas("son cookie déjà posé non plus", (await site("/", { cookie: commun })).status === 401);
cas("la page exige l'identifiant", (await site("/")).texte.includes('autocomplete="username" autocapitalize="none" spellcheck="false" required'));
cas("les personnes entrent toujours", (await site("/", { cookie: cJulien2 })).status === 200);
let reglages = (await gestion("/api/gestion/acces", { entetes: greg })).corps;
cas("Réglages le sait : coupé à Genève, actif ailleurs", reglages.portes.geneve.commun === false && reglages.portes.marbella.commun === true);
// Dubaï : Julien seul l'ouvre. Éphémère, il ne suffit pas pour couper ; retiré, plus personne n'y entre.
await gestion(`/api/gestion/personnes/${idJulien}`, { methode: "PUT", entetes: greg, corps: { echeance: dans(86400) } });
cas("couper un site sans accès permanent est refusé", (await couper("dubai", false)).status === 409);
await gestion(`/api/gestion/personnes/${idJulien}`, { methode: "PUT", entetes: greg, corps: { echeance: null } });
cas("avec un accès permanent, accepté", (await couper("dubai", false)).status === 200);
const dernier = (corps) => gestion(`/api/gestion/personnes/${idJulien}`, { methode: "PUT", entetes: greg, corps });
cas("révoquer le dernier accès permanent d'un site coupé est refusé", (await dernier({ revoque: true })).status === 409);
cas("le rendre éphémère aussi", (await dernier({ echeance: dans(86400) })).status === 409);
cas("le retirer du site aussi", (await dernier({ sites: ["geneve", "marbella"] })).status === 409);
cas("le supprimer aussi", (await gestion(`/api/gestion/personnes/${idJulien}`, { methode: "DELETE", entetes: greg })).status === 409);
await couper("dubai", true);
cas("rétabli, le mot de passe commun ouvre de nouveau", (await couper("geneve", true)).status === 200 && (await entrer({ pass: "preversion" })).status === 303);
await couper("geneve", false);
cas("un mot de passe neuf pour Genève (Alix) rétablit le mot de passe commun",
  (await gestion("/api/gestion/acces/site", { methode: "PUT", entetes: alix, corps: { motDePasse: "preversion" } })).status === 200
  && (await gestion("/api/gestion/personnes", { entetes: greg })).corps.commun.geneve === true && (await entrer({ pass: "preversion" })).status === 303);

console.log("\nMarbella, sans GESTION_SECRET");
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "mp-personnes-"));
fs.mkdirSync(path.join(dossier, "gestion"));
for (const m of fs.readdirSync(path.join(SITE, "gestion")).filter((f) => f.endsWith(".mjs"))) {
  fs.copyFileSync(path.join(SITE, "gestion", m), path.join(dossier, "gestion", m));
}
fs.cpSync(path.join(SITE, "rendu"), path.join(dossier, "rendu"), { recursive: true });
fs.copyFileSync(path.join(SITE, "_worker.js"), path.join(dossier, "_worker.js"));
// Le site.mjs de Marbella, écrit par scripts/site-config.mjs comme au déploiement.
ecrireSiteMjs(dossier, "marbella");
const marbella = (await import(pathToFileURL(path.join(dossier, "_worker.js")))).default;
const oublierMb = (await import(pathToFileURL(path.join(dossier, "gestion", "personnes.mjs")))).oublierPersonnes;
const oublierPorteMb = (await import(pathToFileURL(path.join(dossier, "gestion", "acces.mjs")))).oublierAcces;
const mb = (chemin, o) => appel("https://fspmarbella.com", marbella, { PHOTOS: R2, ASSETS: { fetch: assets }, SOCLE_URL: SOCLE, SOCLE_SITE_CLE: CLE_SOCLE, ACCES_SECRET, COMPTEURS: D1 }, chemin, o);
cas("Marbella ouvert : rien à saisir, même avec des accès qui l'ouvrent", (await mb("/")).status === 200 && !(await mb("/")).texte.includes('name="identifiant"'));
cas("un identifiant posté sur Marbella ouvert mène à la page, sans cookie", (await entrer({ identifiant: "julien", pass: "x" }, mb)).status === 303);
await couper("marbella", false).then((r) => cas("on peut couper le commun de Marbella fermé ou non", r.status === 200));
cas("Greg ferme Marbella", (await gestion("/api/gestion/acces/porte/marbella", { methode: "PUT", entetes: greg, corps: { actif: true, motDePasse: "Porte-1111" } })).status === 200);
cas("fermer Marbella rétablit son mot de passe commun", (await gestion("/api/gestion/personnes", { entetes: greg })).corps.commun.marbella === true);
oublierMb();
oublierPorteMb();
page = await mb("/");
cas("Marbella demande l'identifiant", page.status === 401 && page.texte.includes('name="identifiant"'));
avis.length = 0;
oublierEssais();
let horsSite = null;
for (let i = 0; i < 4; i++) horsSite = await entrer({ identifiant: "rochat", pass: "Cedre-5678-cd" }, mb);
cas("l'avocat (Genève seulement) n'y entre pas, avec le même message", horsSite.status === 401 && horsSite.texte.includes("Incorrect username or password."));
cas("son bon mot de passe hors de ses sites n'est pas un mot de passe refusé : rien de compté, Greg pas prévenu",
  !avis.some((a) => a.corps.evenement === "echecs") && !comptes("i:") && !comptes("p:"));
const secoursMb = await entrer({ identifiant: "julien", pass: "Porte-1111" }, mb);
cas("un identifiant et le mot de passe de la porte ouvrent Marbella, en secours", secoursMb.status === 303 && biscuit(secoursMb.r).startsWith("mp_porte="));
const cMb = biscuit((await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" }, mb)).r);
const pMb = await mb("/", { cookie: cMb });
cas("Julien y entre, vérifié par son empreinte", cMb.startsWith("mp_personne=") && pMb.status === 200);
cas("la page qui repousse son cookie ne se garde dans aucun cache partagé", /mp_personne=/.test(pMb.r.headers.get("Set-Cookie") || "")
  && pMb.r.headers.get("Cache-Control") === "private, no-store");
cas("le mot de passe de la porte ouvre encore", biscuit((await entrer({ pass: "Porte-1111" }, mb)).r).startsWith("mp_porte="));
j = (await gestion("/api/gestion/personnes", { entetes: greg })).corps.personnes.find((p) => p.identifiant === "julien");
cas("l'entrée sur Marbella est comptée, avec son site", j.recentes[0][1] === "marbella");
cas("Greg est prévenu de l'entrée sur Marbella, sans nom (pas de GESTION_SECRET là-bas)", avis.some((a) => a.corps.evenement === "connexion" && a.corps.site === "marbella" && a.corps.id === idJulien && !a.corps.nom));
await couper("marbella", false);
oublierMb();
cas("coupé, le mot de passe de la porte n'ouvre plus Marbella", (await entrer({ pass: "Porte-1111" }, mb)).status === 401);
cas("Julien, si", (await mb("/", { cookie: cMb })).status === 200);
await couper("marbella", true);

console.log("\nle mot de passe se relit dans la gestion, jamais dans R2");
const relu = await gestion(`/api/gestion/personnes/${genere.corps.personne.id}/mot-de-passe`, { entetes: greg });
cas("Greg relit le mot de passe créé", relu.status === 200 && relu.corps.motDePasse === mdpGenere);
cas("et celui qu'il a changé", (await gestion(`/api/gestion/personnes/${idJulien}/mot-de-passe`, { entetes: greg })).corps.motDePasse === "Saphir-4321-kl");
cas("il n'est en clair dans aucun objet de R2", ![...R2.objets.keys()].some((k) => texteR2(k).includes(mdpGenere) || texteR2(k).includes("Saphir-4321-kl")));
cas("un courtier ne le relit pas", (await gestion(`/api/gestion/personnes/${idJulien}/mot-de-passe`, { entetes: lea })).status === 403);
cas("le mot de passe créé ouvre le site", biscuit((await entrer({ identifiant: "genere", pass: mdpGenere })).r).startsWith("mp_personne="));
// Un mot de passe créé par la gestion se recopie et se dicte (Greg, 12.12.2026 : trois refus pour Maryline) : ses
// tirets, des espaces ou des majuscules en trop ne le font pas refuser. Un mot de passe choisi reste exact.
const nu = mdpGenere.replace(/-/g, "");
const ouvreAvec = async (pass, ip) => (await entrer({ identifiant: "genere", pass }, site, ip)).status;
cas("un mot de passe créé ouvre sans ses tirets", (await ouvreAvec(nu, "198.51.100.200")) === 303);
cas("en majuscules, comme un téléphone le saisit", (await ouvreAvec(mdpGenere.toUpperCase(), "198.51.100.200")) === 303);
cas("avec des espaces au lieu des tirets, et autour", (await ouvreAvec(` ${mdpGenere.replace(/-/g, " ")} `, "198.51.100.200")) === 303);
cas("avec le tiret long d'un clavier de téléphone", (await ouvreAvec(mdpGenere.replace(/-/g, "\u2013"), "198.51.100.200")) === 303);
cas("ces entrées ne comptent aucun échec : cinq de suite, la paire reste ouverte",
  (await Promise.all([1, 2, 3, 4, 5].map(() => ouvreAvec(nu.toUpperCase(), "198.51.100.200")))).every((x) => x === 303));
cas("un signe faux reste refusé", (await ouvreAvec(nu.slice(0, 15) + (nu[15] === "a" ? "b" : "a"), "198.51.100.201")) === 401);
cas("un signe en moins aussi", (await ouvreAvec(nu.slice(0, 15), "198.51.100.201")) === 401);
cas("un mot de passe choisi reste comparé au signe près : ni sans tirets, ni en minuscules",
  (await entrer({ identifiant: "julien", pass: "Leman1234ab" }, site, "198.51.100.202")).status === 401
  && (await entrer({ identifiant: "julien", pass: "leman-1234-ab" }, site, "198.51.100.202")).status === 401);

console.log("\nAlix, avec ses droits");
const parAlix = (chemin, methode, corps) => gestion("/api/gestion/personnes" + chemin, { methode, entetes: alix, corps });
const creeParAlix = await parAlix("", "POST", { nom: "Notaire", identifiant: "notaire", sites: ["geneve"], echeance: dans(7 * 86400) });
const idNotaire = creeParAlix.corps?.personne?.id;
cas("Alix crée un accès, le mot de passe créé par la gestion", creeParAlix.status === 201 && /^[a-z2-9-]{19}$/.test(creeParAlix.corps.motDePasse || ""));
cas("Alix redonne le mot de passe", (await parAlix(`/${idNotaire}/mot-de-passe`, "GET")).corps.motDePasse === creeParAlix.corps.motDePasse);
cas("Alix prolonge", (await parAlix(`/${idNotaire}`, "PUT", { echeance: dans(30 * 86400) })).status === 200);
cas("Alix ne renomme pas", (await parAlix(`/${idNotaire}`, "PUT", { nom: "Autre" })).status === 403);
cas("Alix ne change pas le mot de passe", (await parAlix(`/${idNotaire}`, "PUT", { motDePasse: "Nouveau-mot-de-passe" })).status === 403);
cas("Alix révoque", (await parAlix(`/${idNotaire}`, "PUT", { revoque: true })).corps?.personne?.etat === "revoquee");
cas("Alix ne rétablit pas", (await parAlix(`/${idNotaire}`, "PUT", { revoque: false })).status === 403);
cas("Alix ne supprime pas", (await parAlix(`/${idNotaire}`, "DELETE")).status === 403);
const parLea = await gestion("/api/gestion/personnes", { entetes: { ...alix, "X-Gestion-Compte": "lea@fourseasonsproperties.ch" } });
cas("un courtier par Alix, rien", parLea.status === 401 || parLea.status === 403);

console.log("\nles essais, par paire (identifiant, adresse) et par adresse");
oublierEssais();
avis.length = 0;
const idGenere = genere.corps.personne.id;
for (let i = 0; i < 5; i++) await entrer({ identifiant: "genere", pass: "faux-mot-de-passe" }, site, "198.51.100.7");
cas("cinq échecs sur un identifiant depuis une adresse ferment cette paire, même au bon mot de passe",
  (await entrer({ identifiant: "genere", pass: mdpGenere }, site, "198.51.100.7")).status === 429);
cas("la bonne personne, d'une autre adresse, entre toujours : un tiers qui connaît le nom ne la bloque pas",
  (await entrer({ identifiant: "genere", pass: mdpGenere }, site, "198.51.100.8")).status === 303);
cas("les autres identifiants entrent toujours, de la même adresse", (await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" }, site, "198.51.100.7")).status === 303);
const avisEchecs = avis.filter((a) => a.corps.evenement === "echecs" && a.corps.id === idGenere);
cas("au troisième échec sur un identifiant qui existe, Greg est prévenu, une fois", avisEchecs.length === 1 && avisEchecs[0].corps.echecs === 3);
oublierEssais();
avis.length = 0;
for (let i = 0; i < 3; i++) await entrer({ identifiant: "genere", pass: "faux-mot-de-passe" }, site, `198.51.100.${20 + i}`);
cas("trois échecs depuis trois adresses : Greg est prévenu aussi (toutes adresses confondues)",
  avis.filter((a) => a.corps.evenement === "echecs" && a.corps.id === idGenere).length === 1);
oublierEssais();
avis.length = 0;
for (let i = 0; i < 10; i++) await entrer({ identifiant: "inconnu" + i, pass: "faux-mot-de-passe" }, site, "198.51.100.50");
cas("dix échecs depuis une adresse ferment cette adresse", (await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" }, site, "198.51.100.50")).status === 429);
cas("une autre adresse entre : aucun plafond pour tous", (await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" }, site, "198.51.100.51")).status === 303);
cas("un identifiant inconnu ne prévient pas Greg", !avis.some((a) => a.corps.evenement === "echecs"));
cas("les essais sont rangés hachés, dans D1, et R2 n'a plus d'objet des essais",
  !JSON.stringify(D1.sqlite.prepare("SELECT * FROM acces_compteurs").all()).match(/inconnu|genere|198\.51/) && !R2.objets.has("acces/personnes-essais.json"));
oublierEssais();
let entrees = [];
for (let i = 0; i < 7; i++) entrees.push((await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" }, site, "198.51.100.52")).status);
cas("une entrée réussie ne compte pas comme un essai : sept de suite passent", entrees.every((s) => s === 303));
oublierEssais();
const rafale = await Promise.all(Array.from({ length: 20 }, () => entrer({ identifiant: "genere", pass: "faux-mot-de-passe" }, site, "198.51.100.60")));
const verifies = rafale.filter((r) => r.status === 401).length;
cas(`vingt essais envoyés ensemble : au plus cinq vérifiés, les autres fermés (${verifies} vérifiés)`,
  verifies <= 5 && rafale.every((r) => r.status === 401 || r.status === 429));
cas("après la rafale, la paire reste fermée", (await entrer({ identifiant: "genere", pass: mdpGenere }, site, "198.51.100.60")).status === 429);
oublierEssais();

console.log("\nles compteurs hors de R2");
oublierEssais();
oublierAvisConnexion();
const avantEcritures = ecrituresR2;
avis.length = 0;
const ensemble = await Promise.all([1, 2, 3, 4].map((i) => entrer({ identifiant: "julien", pass: "Saphir-4321-kl" }, site, `198.51.100.${110 + i}`)));
cas("quatre entrées dans la même seconde passent toutes, sans une écriture dans R2", ensemble.every((r) => r.status === 303) && ecrituresR2 === avantEcritures);
cas("et Greg n'en est prévenu qu'une fois (dix minutes, par personne et par site)", avis.filter((a) => a.corps.evenement === "connexion").length === 1);
const nJ = () => D1.sqlite.prepare("SELECT COUNT(*) AS n FROM acces_connexions WHERE id = ?").get(julien.corps.personne.id).n;
cas("les quatre entrées sont comptées", nJ() >= 4);
oublierEssais();
avis.length = 0;
const troisEnsemble = await Promise.all([1, 2, 3].map((i) => entrer({ identifiant: "genere", pass: "faux-mot-de-passe" }, site, `198.51.100.${120 + i}`)));
cas("trois échecs dans la même seconde : Greg est prévenu, une fois", troisEnsemble.every((r) => r.status === 401)
  && avis.filter((a) => a.corps.evenement === "echecs").length === 1);
oublierEssais();
// D1 injoignable : le repli en mémoire compte encore, et ne ferme la porte à personne d'autre.
COMPTEURS = { prepare: () => { throw new Error("D1 injoignable"); }, batch: async () => { throw new Error("D1 injoignable"); } };
oublierCompteurs();
for (let i = 0; i < 5; i++) await entrer({ identifiant: "genere", pass: "faux-mot-de-passe" }, site, "198.51.100.130");
cas("D1 injoignable : le repli compte, la paire se ferme", (await entrer({ identifiant: "genere", pass: mdpGenere }, site, "198.51.100.130")).status === 429);
cas("et la porte reste ouverte aux autres", (await entrer({ identifiant: "genere", pass: mdpGenere }, site, "198.51.100.131")).status === 303);
// Les biens, eux, se ferment : leurs mots de passe sont courts, jamais sans plafond commun (gestion/essais.mjs).
cas("D1 injoignable : la porte des biens se ferme, même au bon mot de passe",
  (await entrer({ pass: MDP_BIEN, path: `/property/${BIEN_ESSAI.slug}` }, site, "198.51.100.132")).status === 429);
COMPTEURS = D1;
oublierCompteurs();
oublierEssais();

console.log("\nIPv6 et ralentissement");
for (let i = 0; i < 5; i++) await entrer({ identifiant: "genere", pass: "faux-mot-de-passe" }, site, `2001:db8:1:2::${(i + 1).toString(16)}`);
cas("une adresse IPv6 se compte par son /64", (await entrer({ identifiant: "genere", pass: mdpGenere }, site, "2001:0db8:0001:0002:ffff:1:2:3")).status === 429);
const debut = performance.now();
const autreReseau = await entrer({ identifiant: "genere", pass: mdpGenere }, site, "2001:db8:1:3::1");
const duree = performance.now() - debut;
cas(`un autre /64 entre, ralenti mais jamais fermé au bon mot de passe (${Math.round(duree)} ms)`, autreReseau.status === 303 && duree >= 550);
oublierEssais();
const vite = performance.now();
await entrer({ identifiant: "genere", pass: mdpGenere }, site, "2001:db8:1:4::1");
cas("sans échecs, pas de ralentissement", performance.now() - vite < 550);
oublierEssais();
// Les essais sur les biens (gestion/essais.mjs).
for (let i = 0; i < 10; i++) await entrer({ pass: "Faux-000" + i, path: `/property/${BIEN_ESSAI.slug}` }, site, "198.51.100.90");
cas("dix échecs sur un bien ferment sa porte à cette adresse", (await entrer({ pass: MDP_BIEN, path: `/property/${BIEN_ESSAI.slug}` }, site, "198.51.100.90")).status === 429);
cas("une autre adresse ouvre avec le bon mot de passe du bien", (await entrer({ pass: MDP_BIEN, path: `/property/${BIEN_ESSAI.slug}` }, site, "198.51.100.91")).status === 303);
D1.sqlite.exec("DELETE FROM acces_compteurs WHERE substr(cle, 1, 2) = 'e:'");
oublierCompteurs();
// Le mot de passe commun du site, compté lui aussi (relecture de sécurité du 23.12.2026).
for (let i = 0; i < 10; i++) await entrer({ pass: "faux-commun-" + i }, site, "198.51.100.95");
cas("dix échecs sur le mot de passe du site ferment la saisie à cette adresse", (await entrer({ pass: "preversion" }, site, "198.51.100.95")).status === 429);
// Derrière un identifiant, le mot de passe commun se compte dans le même compteur : pas dix essais de plus.
for (let i = 0; i < 6; i++) await entrer({ pass: "faux-commun-" + i }, site, "198.51.100.98");
for (let i = 0; i < 4; i++) await entrer({ identifiant: "inconnu-" + i, pass: "faux-commun-" + i }, site, "198.51.100.98");
cas("six essais sans identifiant et quatre avec : la saisie du mot de passe du site est fermée",
  (await entrer({ pass: "preversion" }, site, "198.51.100.98")).status === 429);
cas("fermée, le bon mot de passe commun derrière un identifiant n'est pas reconnu",
  (await entrer({ identifiant: "inconnu-9", pass: "preversion" }, site, "198.51.100.98")).status === 401);
const communScelle = await entrer({ pass: "preversion" }, site, "198.51.100.96");
cas("une autre adresse entre toujours", communScelle.status === 303 && biscuit(communScelle.r).startsWith("mp_acces="));
// Les cookies d'accès sont scellés par ACCES_SECRET : l'empreinte d'un mot de passe deviné ne fait plus un cookie.
{
  const { createHash } = await import("node:crypto");
  const sha = (t) => createHash("sha256").update(t).digest("hex");
  cas("le cookie du site ne vaut plus l'empreinte du mot de passe", biscuit(communScelle.r) !== "mp_acces=" + sha("preversion")
    && (await site("/", { cookie: biscuit(communScelle.r) })).status === 200);
  cas("un cookie forgé avec la bonne empreinte n'ouvre pas le site", (await site("/", { cookie: "mp_acces=" + sha("preversion") })).status === 401);
  const ouvert = await entrer({ pass: MDP_BIEN, path: `/property/${BIEN_ESSAI.slug}` }, site, "198.51.100.97");
  const duBien = biscuit(ouvert.r);
  const nomDuBien = duBien.split("=")[0];
  cas("le cookie d'un mandat ouvre sa fiche", nomDuBien.startsWith("mp_offmarket_") && (await site(`/property/${BIEN_ESSAI.slug}`, { cookie: duBien })).status === 200);
  cas("forgé avec la bonne empreinte, il ne l'ouvre pas", (await site(`/property/${BIEN_ESSAI.slug}`, { cookie: `${nomDuBien}=${sha(MDP_BIEN)}` })).status === 401);
}
D1.sqlite.exec("DELETE FROM acces_compteurs WHERE substr(cle, 1, 2) = 'e:'");
oublierCompteurs();

console.log("\nla veille de l'échéance");
const demain = await creer({ nom: "Demain", identifiant: "demain", motDePasse: "Demain-1234-ab", sites: ["geneve"], echeance: dans(20 * 3600) });
const unJour = await creer({ nom: "Un jour", identifiant: "unjour", motDePasse: "Unjour-1234-ab", sites: ["geneve"], echeance: dans(24 * 3600) });
const semaine = await creer({ nom: "Semaine", identifiant: "semaine", motDePasse: "Semaine-1234-ab", sites: ["geneve"], echeance: dans(3 * 86400) });
oublier();
avis.length = 0;
await gestion("/api/gestion/personnes", { entetes: greg });
oublier();
await site("/", { cookie: cJulien2 });
cas("un accès de 24 heures ou moins ne s'annonce pas « la veille » dès sa création", !avis.some((a) => a.corps.evenement === "veille"));
await gestion(`/api/gestion/personnes/${semaine.corps.personne.id}`, { methode: "PUT", entetes: greg, corps: { echeance: dans(20 * 3600) } });
oublier();
await site("/", { cookie: cJulien2 });
cas("ni un accès prolongé (ou raccourci) à moins de 24 heures", !avis.some((a) => a.corps.evenement === "veille"));
await gestion(`/api/gestion/personnes/${semaine.corps.personne.id}`, { methode: "PUT", entetes: greg, corps: { echeance: dans(3 * 86400) } });
Date.now = () => vraiMaintenant() + 2.5 * 86400 * 1000;
oublier();
const julienPlusTard = biscuit((await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" })).r);
const veille = avis.filter((a) => a.corps.evenement === "veille");
cas("un accès de trois jours, le dernier jour : Greg est prévenu (côté site, après la réponse), avec l'échéance",
  veille.length === 1 && veille[0].corps.id === semaine.corps.personne.id && veille[0].corps.site === "geneve");
oublier();
await site("/", { cookie: julienPlusTard });
const gregDernierJour = await connecter("gl@fourseasonsgroup.ch");
oublier();
await gestion("/api/gestion/personnes", { entetes: gregDernierJour });
cas("une seule fois", avis.filter((a) => a.corps.evenement === "veille").length === 1);
// Le socle lance la veille toutes les heures, en lisant la liste des accès par Alix : la veille part après la réponse.
Date.now = vraiMaintenant;
const parSocle = await creer({ nom: "Par le socle", identifiant: "parsocle", motDePasse: "Parsocle-1234-ab", sites: ["geneve"], echeance: dans(3 * 86400) });
Date.now = () => vraiMaintenant() + 2.5 * 86400 * 1000;
oublier();
avis.length = 0;
const lueParAlix = await gestion("/api/gestion/personnes", { entetes: alix });
cas("GET /personnes par le socle lance la veille (waitUntil)", lueParAlix.status === 200
  && avis.some((a) => a.corps.evenement === "veille" && a.corps.id === parSocle.corps.personne.id));
Date.now = vraiMaintenant;
oublier();
await gestion(`/api/gestion/personnes/${parSocle.corps.personne.id}`, { methode: "DELETE", entetes: greg });
Date.now = vraiMaintenant;
oublier();
// Le socle répond 502 aux deux essais : la veille n'est pas gardée notée, elle repart au passage suivant.
const bientot = await creer({ nom: "Bientôt", identifiant: "bientot", motDePasse: "Bientot-1234-ab", sites: ["geneve"], echeance: dans(3 * 86400) });
Date.now = () => vraiMaintenant() + 2.5 * 86400 * 1000;
oublier();
avis.length = 0;
refus = 2;
await site("/", { cookie: julienPlusTard });
const notee = (id) => D1.sqlite.prepare("SELECT COUNT(*) AS n FROM acces_compteurs WHERE cle LIKE ? AND n > 0").get(`v:${id}:%`).n > 0;
cas("une veille que le socle refuse deux fois (502) n'est pas gardée notée", !avis.length && !notee(bientot.corps.personne.id));
oublier();
await site("/", { cookie: julienPlusTard });
cas("elle repart au passage suivant, et se note", avis.filter((a) => a.corps.evenement === "veille" && a.corps.id === bientot.corps.personne.id).length === 1
  && notee(bientot.corps.personne.id));
Date.now = vraiMaintenant;
oublier();
for (const p of [demain, unJour, semaine, bientot]) await gestion(`/api/gestion/personnes/${p.corps.personne.id}`, { methode: "DELETE", entetes: greg });

console.log("\nun avis qui échoue n'empêche jamais d'entrer");
panne = true;
const malgre = await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" });
cas("Alix injoignable : la personne entre quand même", malgre.status === 303 && biscuit(malgre.r).startsWith("mp_personne="));
panne = false;

avis.length = 0;
oublierAvisConnexion();
refus = 1;
envois = 0;
const apres502 = await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" });
cas("un 502 du socle : l'avis d'entrée repart une fois, après la réponse, et arrive",
  apres502.status === 303 && envois === 2 && avis.filter((a) => a.corps.evenement === "connexion").length === 1);
panne = true;
envois = 0;
oublierAvisConnexion();
await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" });
panne = false;
cas("une erreur réseau : un second essai aussi, pas plus", envois === 2);

console.log("\nla session a une fin, même prolongée");
Date.now = () => vraiMaintenant() + 13 * 3600 * 1000;
oublier();
cas("après douze heures, le cookie d'un accès permanent ne vaut plus", (await site("/", { cookie: cJulien2 })).status === 401);
Date.now = vraiMaintenant;
oublier();
cas("un cookie à l'ancienne forme (id.empreinte) est refusé", (await site("/", { cookie: `mp_personne=${idJulien}.${"a".repeat(40)}` })).status === 401);

console.log("\ndeux écritures au même instant");
refuser.add("acces/personnes.json");
const heurt = await gestion(`/api/gestion/personnes/${idJulien}`, { methode: "PUT", entetes: greg, corps: { nom: "Julien B." } });
cas("la seconde reçoit 409 « réessayez », sans rien écraser", heurt.status === 409 && /réessayez/.test(heurt.corps.erreur));
decalage += 1100;
const deuxFois = await Promise.all([1, 2].map(() => gestion(`/api/gestion/personnes/${idJulien}`, { methode: "PUT", entetes: greg, corps: { nom: "Julien" } })));
cas("deux gestes dans la même seconde : R2 en refuse un (une écriture par seconde), qui reçoit 409, sans erreur 500",
  deuxFois.every((r) => r.status === 200 || r.status === 409) && deuxFois.some((r) => r.status === 200));

console.log("\naccès illisibles");
const sauve = R2.objets.get("acces/personnes.json");
await R2.poser("acces/personnes.json", new TextEncoder().encode("{abîmé"));
oublier();
cas("la gestion répond 503", (await gestion("/api/gestion/personnes", { entetes: greg })).status === 503);
cas("et n'écrit rien sur un état vide", (await creer({ nom: "X", identifiant: "xx", motDePasse: "Xxxxxxxx-1234", sites: ["geneve"] })).status === 503
  && texteR2("acces/personnes.json") === "{abîmé");
cas("le site, sans rien lu avant : le mot de passe commun coupé", (await entrer({ pass: "preversion" })).status === 401);
cas("et personne n'entre", (await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" })).status === 401);
R2.objets.set("acces/personnes.json", sauve);
oublier();
cas("lu une fois", (await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" })).status === 303);
await R2.poser("acces/personnes.json", new TextEncoder().encode("{abîmé"));
cas("puis illisible : la dernière valeur lue sert", (await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" })).status === 303);
R2.objets.set("acces/personnes.json", sauve);
etags.set("acces/personnes.json", "e" + ++versions);
oublier();

console.log("\nun mot de passe changé quand une écriture bute");
const idG = genere.corps.personne.id;
const relire = async () => (await gestion(`/api/gestion/personnes/${idG}/mot-de-passe`, { entetes: greg })).corps?.motDePasse;
// L'accès refuse l'écriture : l'ancien mot de passe ouvre toujours, et c'est lui que la gestion redonne.
refuser.add("acces/personnes.json");
cas("l'écriture de l'accès refusée : 409", (await gestion(`/api/gestion/personnes/${idG}`, { methode: "PUT", entetes: greg, corps: { motDePasse: "Topaze-1111-zz" } })).status === 409);
cas("la gestion redonne l'ancien mot de passe, qui ouvre", (await relire()) === mdpGenere && (await entrer({ identifiant: "genere", pass: mdpGenere })).status === 303);
// Une seule écriture de la fiche par geste (R2 n'en accepte qu'une par seconde) : le mot de passe neuf y reste « en
// attente » jusqu'à l'écriture suivante ; la gestion redonne celui qui ouvre.
const change = await gestion(`/api/gestion/personnes/${idG}`, { methode: "PUT", entetes: greg, corps: { motDePasse: "Topaze-2222-zz" } });
cas("le changement tient", change.status === 200 && change.corps.personne.change >= dans(-5));
cas("la gestion redonne le nouveau mot de passe, qui ouvre", (await relire()) === "Topaze-2222-zz" && (await entrer({ identifiant: "genere", pass: "Topaze-2222-zz" })).status === 303);
cas("l'ancien n'ouvre plus", (await entrer({ identifiant: "genere", pass: mdpGenere })).status === 401);
await gestion(`/api/gestion/personnes/${idG}`, { methode: "PUT", entetes: greg, corps: { nom: "Généré" } });
cas("rangé au propre à l'écriture suivante, il se relit toujours", (await relire()) === "Topaze-2222-zz");

console.log("\nsans ACCES_SECRET");
sansCle = true;
oublier();
page = await site("/");
cas("la page ne demande pas d'identifiant, même avec des accès", page.status === 401 && !page.texte.includes('name="identifiant"'));
cas("un identifiant et son mot de passe n'ouvrent pas", (await entrer({ identifiant: "julien", pass: "Saphir-4321-kl" })).status === 401);
cas("son cookie non plus", (await site("/", { cookie: cJulien2 })).status === 401);
cas("le mot de passe commun ouvre, comme avant", (await entrer({ pass: "preversion" })).status === 303);
cas("la gestion ne crée pas d'accès", (await creer({ nom: "Sans clé", identifiant: "sanscle", motDePasse: "Sanscle-1234-ab", sites: ["geneve"] })).status === 503);
sansCle = false;
await couper("geneve", false);
sansCle = true;
oublier();
cas("le mot de passe commun coupé le reste, même sans la clé", (await entrer({ pass: "preversion" })).status === 401);
cas("et la page Accès le signale", (await gestion("/api/gestion/personnes", { entetes: greg })).corps.erreur === "Les accès nominatifs ne sont pas configurés.");
sansCle = false;
await couper("geneve", true);
oublier();

console.log("\nun mot de passe neuf pour le site, et le mot de passe commun");
await couper("geneve", false);
// L'écriture du mot de passe bute : le mot de passe commun reste coupé (rien n'est rétabli avec l'ancien).
intercepte = (genre, cle) => (genre === "put" && cle === "acces/mots-de-passe.json" ? "panne" : undefined);
// (Une écriture qui lève remonte jusqu'au Worker : Pages répond 500.)
const bute = await gestion("/api/gestion/acces/site", { methode: "PUT", entetes: greg, corps: { motDePasse: "Nouveau-site-1" } }).catch(() => ({ status: 500 }));
intercepte = () => undefined;
oublier();
cas("le mot de passe du site ne s'écrit pas : le commun reste coupé", bute.status !== 200 && (await gestion("/api/gestion/personnes", { entetes: greg })).corps.commun.geneve === false
  && (await entrer({ pass: "preversion" })).status === 401);
// acces/personnes.json illisible : le geste passe quand même.
const garde = R2.objets.get("acces/personnes.json");
await R2.poser("acces/personnes.json", new TextEncoder().encode("{abîmé"));
oublier();
const malgreIllisible = await gestion("/api/gestion/acces/site", { methode: "PUT", entetes: greg, corps: { motDePasse: "Nouveau-site-2" } });
const porteMb = await gestion("/api/gestion/acces/porte/marbella", { methode: "PUT", entetes: greg, corps: { actif: true, motDePasse: "Porte-2222" } });
cas("les accès illisibles n'empêchent ni le mot de passe du site, ni de fermer une porte", malgreIllisible.status === 200 && porteMb.status === 200);
R2.objets.set("acces/personnes.json", garde);
etags.set("acces/personnes.json", "e" + ++versions);
oublier();
await gestion("/api/gestion/acces/porte/marbella", { methode: "PUT", entetes: greg, corps: { actif: false } });
const remis = await gestion("/api/gestion/acces/site", { methode: "PUT", entetes: greg, corps: { motDePasse: "preversion" } });
cas("lisibles de nouveau, un mot de passe neuf rétablit le commun", remis.status === 200 && (await gestion("/api/gestion/personnes", { entetes: greg })).corps.commun.geneve === true);
oublier();

console.log("\neffacer");
cas("Greg efface l'avocat", (await gestion(`/api/gestion/personnes/${idAvocat}`, { methode: "DELETE", entetes: greg })).status === 200);
cas("il n'est plus dans la liste", !(await gestion("/api/gestion/personnes", { entetes: greg })).corps.personnes.some((p) => p.id === idAvocat));
cas("il n'entre plus", (await entrer({ identifiant: "rochat", pass: "Cedre-5678-cd" })).status === 401);
cas("ses connexions aussi", D1.sqlite.prepare("SELECT COUNT(*) AS n FROM acces_connexions WHERE id = ?").get(idAvocat).n === 0);
cas("sa fiche chiffrée est partie aussi", (await gestion(`/api/gestion/personnes/${idAvocat}`, { methode: "PUT", entetes: greg, corps: { nom: "X" } })).status === 404);
// L'accès part, la fiche ne s'efface pas : le DELETE repris finit le ménage.
let effacements = 0;
intercepte = (genre, cle) => (genre === "put" && cle === "acces/personnes-fiches.json" && ++effacements <= 3 ? "refus" : undefined);
cas("la fiche qui ne s'efface pas : 409", (await gestion(`/api/gestion/personnes/${idG}`, { methode: "DELETE", entetes: greg })).status === 409);
intercepte = () => undefined;
cas("l'accès est déjà parti", (await entrer({ identifiant: "genere", pass: "Topaze-2222-zz" })).status === 401);
cas("repris, le DELETE finit proprement (200, pas 404)", (await gestion(`/api/gestion/personnes/${idG}`, { methode: "DELETE", entetes: greg })).status === 200);
cas("plus de fiche orpheline", (await gestion(`/api/gestion/personnes/${idG}`, { methode: "DELETE", entetes: greg })).status === 404);

// ─── Les biens par accès (Greg, vocal du 09.12.2026, 22 h 43) ────
// Un site à part, avec son R2, une grille d'accueil comme celle de la construction (scripts/myproperties-site-marbella.py,
// carte()) et son cadenas/biens.json : rien de ce qui précède ne s'y mêle.
console.log("\nles biens par accès");
{
  const toutes = gh.donnees().annonces;
  const [A, B, C, D, E] = toutes.filter((a) => !["marbella", "dubai"].includes(a.localite_slug) && !a.prive && a.photos?.length).map((a) => a.slug);
  const MB = toutes.find((a) => a.localite_slug === "marbella" && !a.prive && a.photos?.length).slug;
  const SLUGS = [A, B, C, D, E];
  const carteHtml = (s, en) => `<a class="mb-carte" href="property/${s}" data-ordre="0" data-type="villa" data-transaction="vente" data-prix="4500000" data-cherche="titre ${s} quartier ${s}">`
    + `<div class="mb-visuel"><img src="${en ? "/" : ""}images/${s}-01.jpg" alt="Titre ${s}" loading="lazy" decoding="async"/></div>`
    + `<div class="mb-corps"><h2 class="mb-titre">Titre ${s}</h2><div class="mb-ligne"><p class="mb-lieu"><svg viewBox="0 0 16 16"></svg><span>Quartier ${s}</span></p>`
    + `<p class="mb-prix">Prix ${s}</p></div><ul class="mb-chiffres"><li><span class="mb-n"><b>5</b><small>chambres</small></span></li></ul></div></a>`;
  const grilleDe = (slugs, en) => `<html lang="${en ? "en" : "fr"}"><body><main class="mb-page"><div class="mb-grille">${slugs.map((s) => carteHtml(s, en)).join("")}</div></main></body></html>`;
  // Comme la construction : les photos, la carte, les vidéos et les documents de chaque bien. Une vidéo peut porter un
  // nom sans son slug, ou être partagée par deux biens (marbella-casa-blanche.mp4) ; un document de la gestion
  // s'appelle « <slug>-<nom>-<4 signes>.pdf » (gestion/annonces.mjs, nomDocument).
  const manifesteDe = (slugs) => JSON.stringify({ cartes: Object.fromEntries(slugs.map((s) => [s, `${s}-01.jpg`])),
    photos: Object.fromEntries(slugs.flatMap((s) => [[`${s}-01.jpg`, [s]], [`${s}-02.jpg`, [s]]])),
    videos: Object.fromEntries([...slugs.map((s) => [`visite-${s}.mp4`, [s]]), ["commune.mp4", [...slugs].sort()]]),
    documents: Object.fromEntries(slugs.map((s) => [`${s}-plan-du-rez-7js2.pdf`, [s]])) });
  // Le manifeste peut manquer (lecture ratée) : manifesteAbsent le fait répondre 500.
  let manifesteAbsent = false;
  // La page déployée (scripts/myproperties_page_acces.py, ACCES.refait) : sa phrase en <h1 class="ac-phrase">, en
  // anglais sur les trois sites, l'encart d'erreur, puis le formulaire.
  const GABARIT_401 = '<html lang="en"><body><header class="ac-barre"><a href="/"><img src="/images/charte/logo-dark-mode.svg" alt="Four Seasons Properties"/></a></header>'
    + '<main class="ac-bas"><h1 class="ac-phrase">Where Elegance Meets Luxury Real Estate</h1>'
    + '<div class="error-message-wrapper"><div>Incorrect password. Please try again.</div></div>'
    + '<form action="/__acces" id="acces" method="post" name="acces"><label for="pass">Password</label>'
    + '<input autofocus id="pass" maxlength="256" name="pass" type="password" autocomplete="current-password"/>'
    + '<input type="submit" value="Enter"/><input name="path" type="hidden" value="__chemin__"/></form></main>'
    + '<p class="ac-pied">© 2026 Four Seasons Properties</p></body></html>';
  const assetsDe = (slugs) => (requete) => {
    const chemin = new URL(requete.url).pathname;
    const html = (t) => new Response(t, { headers: { "Content-Type": "text/html; charset=utf-8" } });
    if (chemin === "/cadenas/biens.json") return manifesteAbsent ? new Response("panne", { status: 500 })
      : new Response(manifesteDe(slugs), { headers: { "Content-Type": "application/json" } });
    if (chemin === "/sitemap.xml") return new Response(`<urlset>${slugs.map((s) => `<url><loc>https://fspgeneva.com/property/${s}</loc></url>`).join("")}</urlset>`, { headers: { "Content-Type": "application/xml" } });
    if (chemin.includes("~")) return new Response("absent", { status: 404 });
    if (chemin === "/" || chemin === "/en/") return html(grilleDe(slugs, chemin === "/en/"));
    if (chemin === "/401.html" || chemin === "/en/401.html") return html(GABARIT_401);
    if (chemin === "/404.html" || chemin === "/en/404.html") return html("<p>404</p>");
    if (/^(\/en)?\/property\//.test(chemin)) return html("FICHE " + chemin);
    if (chemin.startsWith("/documents/")) return new Response("%PDF", { headers: { "Content-Type": "application/pdf" } });
    if (chemin.startsWith("/images/")) return new Response("JPEG " + chemin, { headers: { "Content-Type": "image/jpeg" } });
    if (chemin.startsWith("/videos/")) return new Response("MP4 " + chemin, { headers: { "Content-Type": "video/mp4" } });
    return new Response("absent", { status: 404 });
  };
  // Un R2 avec ses etags et ses écritures conditionnelles (onlyIf), comme le vrai ; avantEcritureB(cle) fait un geste
  // juste avant une écriture (une bascule de Greg, une panne), ecrituresB note chaque écriture.
  const baseB = fauxR2();
  const etagsB = new Map();
  let versionB = 0;
  let avantEcritureB = null;
  const ecrituresB = [];
  const R2b = {
    objets: baseB.objets,
    async get(cle, o) { const r = await baseB.get(cle, o); return r && { ...r, etag: etagsB.get(cle) }; },
    async put(cle, octets, options = {}) {
      if (avantEcritureB) await avantEcritureB(cle);
      ecrituresB.push(cle);
      const si = options.onlyIf;
      if (si instanceof Headers && si.get("If-None-Match") === "*" && baseB.objets.has(cle)) return null;
      if (si && !(si instanceof Headers) && si.etagMatches && si.etagMatches !== etagsB.get(cle)) return null;
      await baseB.put(cle, octets, options);
      etagsB.set(cle, "b" + ++versionB);
      return { key: cle, etag: etagsB.get(cle) };
    },
    async poser(cle, valeur) { await baseB.put(cle, new TextEncoder().encode(JSON.stringify(valeur))); etagsB.set(cle, "b" + ++versionB); },
    head: (cle) => baseB.head(cle),
    delete: (cle) => { etagsB.delete(cle); return baseB.delete(cle); },
  };
  const luB = (cle) => JSON.parse(new TextDecoder().decode(baseB.objets.get(cle).octets));
  const dossierB = siteDeTest(path.join(RACINE, "templates", "myproperties"));
  const wB = (await import(pathToFileURL(path.join(dossierB, "_worker.js")))).default;
  const oublierB = (await import(pathToFileURL(path.join(dossierB, "gestion", "personnes.mjs")))).oublierPersonnes;
  const oublierAccesB = (await import(pathToFileURL(path.join(dossierB, "gestion", "acces.mjs")))).oublierAcces;
  const oublierCachesB = (await import(pathToFileURL(path.join(dossierB, "gestion", "cadenas.mjs")))).oublierCaches;
  const envB = () => ({ ...env(), PHOTOS: R2b, ASSETS: { fetch: assetsDe(SLUGS) } });
  const IP = "198.51.100.7";
  async function aller(base, w, e, chemin, { methode = "GET", cookie = "", formulaire, corps, entetes = {} } = {}) {
    const { ctx, fin } = contexte();
    const r = await w.fetch(new Request(base + chemin, {
      method: methode, headers: { "CF-Connecting-IP": IP, ...(cookie ? { Cookie: cookie } : {}), ...entetes },
      body: formulaire ? new URLSearchParams(formulaire) : corps ? JSON.stringify(corps) : undefined,
    }), e, ctx);
    const texte = await r.text();
    await fin();
    return { r, status: r.status, texte, cache: r.headers.get("Cache-Control") };
  }
  const geneveB = (chemin, o) => aller(SITE_CH, wB, envB(), chemin, o);
  async function gestionB(chemin, { methode = "GET", corps, entetes = {} } = {}) {
    const { ctx, fin } = contexte();
    const r = await wB.fetch(new Request(GESTION + chemin, {
      method: methode, headers: { "Content-Type": "application/json", ...entetes }, body: corps ? JSON.stringify(corps) : undefined,
    }), envB(), ctx);
    const lu = await r.json().catch(() => null);
    await fin();
    return { status: r.status, corps: lu };
  }
  const gregB = { Cookie: biscuit(await wB.fetch(new Request(GESTION + "/gestion/connexion", { method: "POST", body: new URLSearchParams({ email: "gl@fourseasonsgroup.ch", pass: MDP_COMPTE }) }), envB(), contexte().ctx)), Origin: GESTION };
  const nouvelle = async (identifiant, sites) => (await gestionB("/api/gestion/personnes", { methode: "POST", entetes: gregB,
    corps: { nom: identifiant, identifiant, motDePasse: `Horizon-${identifiant}-77`, sites, echeance: null } })).corps.personne.id;
  const idMel = await nouvelle("melanie", ["geneve", "marbella"]);
  const idPaul = await nouvelle("paul", ["geneve"]);
  const idLucie = await nouvelle("lucie", ["geneve"]);
  const cookieDe = async (identifiant, w = geneveB) => biscuit((await w("/__acces", { methode: "POST", formulaire: { identifiant, pass: `Horizon-${identifiant}-77`, path: "/" } })).r);
  const mel = await cookieDe("melanie"), paul = await cookieDe("paul"), lucie = await cookieDe("lucie");
  const commun = biscuit((await geneveB("/__acces", { methode: "POST", formulaire: { pass: "preversion", path: "/" } })).r);
  cas("trois personnes et le mot de passe commun entrent", [mel, paul, lucie].every((c) => c.startsWith("mp_personne=")) && commun.startsWith("mp_acces="));

  const bloque = (o = {}) => ({ carte: "cadenas", flou: false, texte: true, mdp: true, ...o });
  const reglage = { autres: "ouvert", liste: { [A]: bloque(), [B]: bloque({ flou: true, texte: false, mdp: false }), [C]: bloque({ carte: "masquee" }), [D]: bloque({ texte: false }) } };
  const pose = await gestionB(`/api/gestion/personnes/${idMel}`, { methode: "PUT", entetes: gregB, corps: { biens: reglage, biensAvant: null } });
  cas("Greg règle les biens de Mélanie", pose.status === 200 && JSON.stringify(pose.corps.personne.biens) === JSON.stringify(reglage));
  cas("une règle illisible est refusée à l'écriture", (await gestionB(`/api/gestion/personnes/${idMel}`, { methode: "PUT", entetes: gregB,
    corps: { biens: { autres: "ouvert", liste: { [A]: { carte: "cadenas" } } }, biensAvant: reglage } })).status === 400);
  cas("la liste des accès porte « biens »", (await gestionB("/api/gestion/personnes", { entetes: gregB })).corps.personnes.find((p) => p.id === idMel).biens?.liste?.[C]?.carte === "masquee");
  const lu = (await gestionB("/api/gestion/acces", { entetes: gregB })).corps;
  cas("GET /acces rend les biens réservés avec mot de passe, et leur en donne un, verrou inactif",
    lu.verrous.geneve === false && [A, D].every((s) => lu.reserves.includes(s) && lu.cles[s]) && ![B, C, E].some((s) => lu.reserves.includes(s)));
  const MDP_A = lu.cles[A], MDP_D = lu.cles[D];
  const ecrituresAvant = ecrituresB.length;
  await gestionB("/api/gestion/acces", { entetes: gregB });
  cas("relue, GET /acces n'écrit rien quand aucun mot de passe ne manque",
    !ecrituresB.slice(ecrituresAvant).some((c) => c.startsWith("acces/verrou-") || c === "acces/mots-de-passe.json"));
  await gestionB(`/api/gestion/personnes/${idLucie}`, { methode: "PUT", entetes: gregB, corps: { biens: { autres: "ouvert", liste: { [D]: bloque({ texte: false }) } }, biensAvant: null } });
  const VIGNETTE = "data:image/jpeg;base64,QUJDRA==";
  cas("Greg pose la vignette floue d'une image", (await gestionB("/api/gestion/personnes/flous", { methode: "PUT", entetes: gregB, corps: { flous: { [`${B}-01.jpg`]: VIGNETTE } } })).status === 200
    && JSON.parse(new TextDecoder().decode(R2b.objets.get("acces/flous.json").octets))[`${B}-01.jpg`] === VIGNETTE);
  cas("une vignette qui n'est pas un JPEG en data URI est refusée", (await gestionB("/api/gestion/personnes/flous", { methode: "PUT", entetes: gregB,
    corps: { flous: { "x.jpg": "data:text/html;base64,PHNjcmlwdD4=" } } })).status === 400);

  console.log("\nl'accueil vu par Mélanie");
  const base = grilleDe(SLUGS, false);
  const accueil = await geneveB("/", { cookie: mel });
  const h = accueil.texte;
  // La seule photo nette sous jeton est celle de D (B est floutée).
  const jetonD = (/src="images\/~([0-9a-f]{16})"/.exec(h) || [])[1];
  cas("privé : private, no-store", accueil.status === 200 && accueil.cache === "private, no-store");
  cas("le bien ouvert à tous reste tel quel", h.includes(carteHtml(E, false)));
  cas("la carte avec cadenas, texte visible : marquée data-bloque=\"mdp\", son titre, sa photo nette",
    h.includes(`<a data-bloque="mdp" class="mb-carte" href="property/${A}"`) && h.includes(`Titre ${A}`) && h.includes(`images/${A}-01.jpg`));
  cas("la carte masquée a disparu", !h.includes(C));
  cas("le texte caché : ni slug, ni titre, ni quartier, ni prix, ni data-cherche, ni alt",
    !h.includes(B) && !h.includes(D) && !/Titre |Quartier |Prix /.test(h.replace(new RegExp(`(Titre|Quartier|Prix) (${A}|${E})`, "g"), "")) && /data-cherche=""/.test(h) && /alt=""/.test(h));
  cas("ni data-prix sur ces cartes", (h.match(/data-prix=/g) || []).length === 2);
  cas("la photo floutée remplace la photo de B, sans rien nommer", h.includes(`<img class="mb-flou" src="${VIGNETTE}" alt=""`) && h.includes('data-bloque="" aria-disabled="true" tabindex="-1" class="mb-carte"'));
  cas("la carte que rien n'ouvre ne se suit pas au clavier ; celle qui s'ouvre par mot de passe, si",
    (h.match(/tabindex="-1"/g) || []).length === 1 && !/data-bloque="mdp"[^>]*aria-disabled/.test(h));
  cas("la photo nette de D sous son jeton, la carte aussi", !!jetonD && h.includes(`href="property/~${jetonD}"`));
  const en = (await geneveB("/en/", { cookie: mel })).texte;
  cas("en anglais aussi, le jeton sous /images/", en.includes(`src="/images/~${jetonD}"`) && !en.includes(D) && !en.includes(C));
  cas("Paul (aucune liste) voit l'accueil inchangé", (await geneveB("/", { cookie: paul })).texte === base);
  cas("le mot de passe commun aussi", (await geneveB("/", { cookie: commun })).texte === base);

  console.log("\nles fiches de Mélanie");
  const fA = await geneveB(`/property/${A}`, { cookie: mel });
  cas("la fiche bloquée, par l'adresse directe : la page « réservé » avec le champ du mot de passe du bien",
    fA.status === 401 && fA.texte.includes('<label for="pass">Password for this property</label>') && fA.texte.includes('id="pass"')
    && !fA.texte.includes("identifiant") && !fA.texte.includes("FICHE") && fA.cache === "private, no-store");
  cas("en /en/ aussi", (await geneveB(`/en/property/${A}`, { cookie: mel })).texte.includes("Password for this property"));
  const docA = await geneveB(`/documents/${A}-plan-du-rez-7js2.pdf`, { cookie: mel });
  cas("ses documents aussi, sous le nom que leur donne la gestion", docA.status === 401 && !docA.texte.includes("%PDF") && docA.cache === "private, no-store");
  cas("un document arrivé depuis le déploiement, rattaché par son nom", (await geneveB(`/documents/${A}-acte-de-vente-zz99.pdf`, { cookie: mel })).status === 401);
  cas("Paul ouvre ces documents comme avant", (await geneveB(`/documents/${A}-plan-du-rez-7js2.pdf`, { cookie: paul })).texte === "%PDF");
  const jetonB = (/href="property\/~([0-9a-f]{16})"/.exec(h.slice(h.indexOf('data-bloque="" '))) || [])[1];
  const fB = await geneveB(`/property/~${jetonB}`, { cookie: mel });
  cas("sans mot de passe qui l'ouvre : « This property is reserved. » à la place de la phrase, sans champ ni bouton", fB.status === 401
    && fB.texte.includes('<h1 class="ac-phrase">This property is reserved.</h1>') && !fB.texte.includes("Where Elegance")
    && !fB.texte.includes('id="pass"') && !fB.texte.includes('for="pass"') && !fB.texte.includes('type="submit"'));
  const fC = await geneveB(`/property/${C}`, { cookie: mel });
  cas("la carte masquée : 404, en français, en anglais, et ses documents", fC.status === 404 && fC.cache === "private, no-store"
    && (await geneveB(`/en/property/${C}`, { cookie: mel })).status === 404 && (await geneveB(`/documents/${C}-plan-du-rez-7js2.pdf`, { cookie: mel })).status === 404);
  const parSonJeton = await geneveB(`/property/~${jetonD}`, { cookie: mel });
  cas("le jeton de D mène à sa page « réservé », avec le champ (mdp)", parSonJeton.status === 401 && parSonJeton.texte.includes("Password for this property")
    && parSonJeton.texte.includes(`value="/property/~${jetonD}"`));
  const parSonSlug = await geneveB(`/property/${D}`, { cookie: mel });
  cas("le texte caché : son slug répond 404, comme une carte masquée, en anglais et pour ses documents aussi", parSonSlug.status === 404
    && parSonSlug.cache === "private, no-store" && (await geneveB(`/en/property/${D}`, { cookie: mel })).status === 404
    && (await geneveB(`/documents/${D}-plan-du-rez-7js2.pdf`, { cookie: mel })).status === 404);
  const plan = await geneveB("/sitemap.xml", { cookie: mel });
  cas("le plan du site : 404 pour elle, privé", plan.status === 404 && !plan.texte.includes(D) && plan.cache === "private, no-store");
  cas("Paul et le mot de passe commun l'ont comme avant", (await geneveB("/sitemap.xml", { cookie: paul })).texte.includes(D)
    && (await geneveB("/sitemap.xml", { cookie: commun })).texte.includes(D));
  cas("Paul ouvre ces fiches comme avant", (await geneveB(`/property/${A}`, { cookie: paul })).texte === `FICHE /property/${A}` && (await geneveB(`/property/${C}`, { cookie: paul })).status === 200);
  cas("le jeton ne se résout pas pour Paul", (await geneveB(`/property/~${jetonD}`, { cookie: paul })).status === 404);
  cas("ni pour Lucie, qui a D bloqué elle aussi", (await geneveB(`/property/~${jetonD}`, { cookie: lucie })).status === 404
    && (await geneveB(`/images/~${jetonD}`, { cookie: lucie })).status === 404);

  console.log("\nles photos de Mélanie");
  const photo = (nom, cookie = mel) => geneveB(`/images/${nom}`, { cookie });
  cas("la photo de la carte avec cadenas, nette, texte visible, est servie", (await photo(`${A}-01.jpg`)).texte === `JPEG /images/${A}-01.jpg`);
  cas("ses autres photos : 404, privé", (await photo(`${A}-02.jpg`)).status === 404 && (await photo(`${A}-02.jpg`)).cache === "private, no-store");
  cas("la photo nette d'une carte floutée : 404", (await photo(`${B}-01.jpg`)).status === 404);
  cas("la photo d'une carte au texte caché, sous son nom : 404", (await photo(`${D}-01.jpg`)).status === 404);
  cas("…sous son jeton : servie", (await photo(`~${jetonD}`)).texte === `JPEG /images/${D}-01.jpg`);
  cas("une photo arrivée après le déploiement, rattachée par son préfixe : 404", (await photo(`${A}-99-neuve.jpg`)).status === 404);
  cas("une photo d'un bien ouvert : servie", (await photo(`${E}-02.jpg`)).status === 200);
  cas("Paul voit toutes les photos", (await photo(`${A}-02.jpg`, paul)).status === 200 && (await photo(`${C}-01.jpg`, paul)).status === 200);
  cas("les vidéos d'un bien bloqué : 404, sous les deux formes de nom", (await geneveB(`/videos/${A}-video-1a2b3c.mp4`, { cookie: mel })).status === 404
    && (await geneveB(`/videos/${A}.mp4`, { cookie: mel })).status === 404 && (await geneveB(`/videos/${A}.mp4`, { cookie: paul })).status === 200);
  cas("une vidéo dont le nom ne commence pas par son slug, rattachée par le manifeste : 404", (await geneveB(`/videos/visite-${A}.mp4`, { cookie: mel })).status === 404
    && (await geneveB(`/videos/visite-${A}.mp4`, { cookie: paul })).status === 200);
  cas("une vidéo partagée avec un bien ouvert pour elle : servie", (await geneveB("/videos/commune.mp4", { cookie: mel })).status === 200);

  console.log("\nle manifeste manque");
  {
    // Un isolat neuf, dont la première lecture du manifeste échoue.
    const dossierN = siteDeTest(path.join(RACINE, "templates", "myproperties"));
    const wN = (await import(pathToFileURL(path.join(dossierN, "_worker.js")))).default;
    const neuf = (chemin, cookie) => aller(SITE_CH, wN, envB(), chemin, { cookie });
    manifesteAbsent = true;
    const sansManifeste = await neuf("/images/une-photo-sans-bien.jpg", mel);
    cas("une photo qu'on ne sait pas rattacher : refusée à Mélanie", sansManifeste.status === 404 && sansManifeste.cache === "private, no-store");
    cas("…et une vidéo, un document", (await neuf(`/videos/visite-${E}.mp4`, mel)).status === 404 && (await neuf("/documents/brochure-zz11.pdf", mel)).status === 404);
    cas("servis à Paul et au mot de passe commun, comme avant", (await neuf("/images/une-photo-sans-bien.jpg", paul)).status === 200
      && (await neuf("/images/une-photo-sans-bien.jpg", commun)).status === 200 && (await neuf("/documents/brochure-zz11.pdf", paul)).status === 200);
    manifesteAbsent = false;
    cas("l'échec est gardé trente secondes : pas une lecture du manifeste par photo", (await neuf(`/videos/visite-${E}.mp4`, mel)).status === 404);
    const avantRelecture = Date.now;
    Date.now = () => avantRelecture() + 31 * 1000;
    cas("le manifeste revenu est relu : la vidéo d'un bien ouvert pour elle est servie, celle d'un bien bloqué non",
      (await neuf(`/videos/visite-${E}.mp4`, mel)).status === 200 && (await neuf(`/videos/visite-${A}.mp4`, mel)).status === 404);
    Date.now = avantRelecture;
  }

  console.log("\nle mot de passe du bien");
  const faux = await geneveB("/__acces", { methode: "POST", cookie: mel, formulaire: { pass: MDP_D, path: `/property/${A}` } });
  cas("le mot de passe d'un autre bien ne l'ouvre pas", faux.status === 401 && !faux.r.headers.get("Set-Cookie"));
  const bon = await geneveB("/__acces", { methode: "POST", cookie: mel, formulaire: { pass: MDP_A, path: `/property/${A}` } });
  const visiteA = biscuit(bon.r);
  cas("le sien l'ouvre (mdp:true), verrou du site inactif", bon.status === 303 && visiteA.startsWith(`mp_bien_${A}=`));
  const avecA = `${mel}; ${visiteA}`;
  const ouverte = await geneveB(`/property/${A}`, { cookie: avecA });
  cas("la fiche s'ouvre, privée, et se refermera", ouverte.texte.startsWith(`FICHE /property/${A}`) && ouverte.texte.includes("location.reload") && ouverte.cache === "private, no-store");
  cas("ses photos aussi, le temps de la visite", (await photo(`${A}-02.jpg`, avecA)).status === 200);
  cas("la grille sait que A est ouvert", new RegExp(`data-ouverts="${A}:\\d+"`).test((await geneveB("/", { cookie: avecA })).texte));
  cas("le mot de passe brûlé ne rouvre pas", (await geneveB("/__acces", { methode: "POST", cookie: mel, formulaire: { pass: MDP_A, path: `/property/${A}` } })).status === 401);
  // Le mot de passe de A a servi : la gestion lui en redonne un à sa prochaine lecture. Si R2 refuse l'écriture du
  // verrou, la réponse vient quand même.
  avantEcritureB = (cle) => { if (cle === "acces/verrou-geneve.json") throw new Error("R2 injoignable"); };
  const enPanne = await gestionB("/api/gestion/acces", { entetes: gregB });
  avantEcritureB = null;
  cas("une écriture du verrou qui échoue ne fait pas tomber GET /acces", enPanne.status === 200 && Array.isArray(enPanne.corps?.reserves));
  // Greg verrouille Genève juste pendant que la gestion complète le verrou : son geste l'emporte.
  avantEcritureB = async (cle) => {
    if (cle !== "acces/verrou-geneve.json") return;
    avantEcritureB = null;
    await R2b.poser(cle, { ...luB(cle), actif: true });
  };
  const pendantLaBascule = await gestionB("/api/gestion/acces", { entetes: gregB });
  cas("GET /acces pendant une bascule du verrou : la réponse vient, la bascule reste", pendantLaBascule.status === 200 && luB("acces/verrou-geneve.json").actif === true);
  cas("…et la gestion ne montre pas un mot de passe neuf que le verrou ignore", pendantLaBascule.corps.cles[A] === MDP_A);
  await R2b.poser("acces/verrou-geneve.json", { ...luB("acces/verrou-geneve.json"), actif: false });
  oublierAccesB();
  const apres = (await gestionB("/api/gestion/acces", { entetes: gregB })).corps;
  cas("la lecture suivante complète : A a un mot de passe neuf, dans le verrou, qui reste inactif", !!apres.cles[A] && apres.cles[A] !== MDP_A
    && luB("acces/verrou-geneve.json").actif === false && !!luB("acces/verrou-geneve.json").biens[A]);
  const MDP_A2 = apres.cles[A];
  // Un bien caché pour tous par Greg (le cadenas des annonces) et bloqué pour elle : sa fiche répond 404, et son mot
  // de passe n'est ni vérifié ni brûlé.
  await R2b.poser("acces/caches.json", { slugs: [A] });
  oublierCachesB();
  const empreinteA = luB("acces/verrou-geneve.json").biens[A];
  const cacheTous = await geneveB("/__acces", { methode: "POST", cookie: mel, formulaire: { pass: MDP_A2, path: `/property/${A}` } });
  const cacheJson = await geneveB("/__acces", { methode: "POST", cookie: mel, entetes: { Accept: "application/json" }, formulaire: { pass: MDP_A2, path: `/property/${A}` } });
  cas("caché pour tous : /__acces refuse sans brûler le mot de passe", cacheTous.status === 404 && !cacheTous.r.headers.get("Set-Cookie")
    && cacheJson.status === 401 && !cacheJson.r.headers.get("Set-Cookie") && !!empreinteA && luB("acces/verrou-geneve.json").biens[A] === empreinteA);
  cas("…et sa fiche, 404 pour elle", (await geneveB(`/property/${A}`, { cookie: mel })).status === 404);
  await R2b.poser("acces/caches.json", { slugs: [] });
  oublierCachesB();
  const texteCacheParSlug = await geneveB("/__acces", { methode: "POST", cookie: mel, formulaire: { pass: MDP_D, path: `/property/${D}` } });
  cas("le texte caché, demandé par son slug : /__acces refuse sans brûler", texteCacheParSlug.status === 404 && !texteCacheParSlug.r.headers.get("Set-Cookie"));
  cas("Greg donne un mot de passe à B", (await gestionB(`/api/gestion/annonces/${B}/cle`, { methode: "PUT", entetes: gregB, corps: { motDePasse: "Bise-4242" } })).status === 200);
  const refuseB = await geneveB("/__acces", { methode: "POST", cookie: mel, formulaire: { pass: "Bise-4242", path: `/property/~${jetonB}` } });
  cas("mdp:false : le bon mot de passe du verrou n'ouvre pas pour Mélanie", refuseB.status === 401 && !refuseB.r.headers.get("Set-Cookie")
    && refuseB.texte.includes('style="display:block"><div>Incorrect password.</div>') && !refuseB.texte.includes('id="pass"'));
  const parJeton = await geneveB("/__acces", { methode: "POST", cookie: mel, entetes: { Accept: "application/json" }, formulaire: { pass: MDP_D, path: `/property/~${jetonD}` } });
  const visiteD = biscuit(parJeton.r);
  cas("par le champ de la carte, sous le jeton : JSON, un cookie pour D", parJeton.status === 200 && JSON.parse(parJeton.texte).ok === true && visiteD.startsWith(`mp_bien_${D}=`));
  const avecD = `${mel}; ${visiteD}`;
  cas("la fiche de D s'ouvre sous son jeton", (await geneveB(`/property/~${jetonD}`, { cookie: avecD })).texte.startsWith(`FICHE /property/${D}`));
  cas("la grille porte le jeton dans data-ouverts, pas le slug", new RegExp(`data-ouverts="~${jetonD}:\\d+"`).test((await geneveB("/", { cookie: avecD })).texte));
  const ferme = await geneveB("/__fermer-bien", { methode: "POST", cookie: mel, corps: { slug: `~${jetonD}` }, entetes: { "Content-Type": "application/json" } });
  cas("/__fermer-bien accepte le jeton", ferme.status === 204 && (ferme.r.headers.get("Set-Cookie") || "").startsWith(`mp_bien_${D}=;`));
  cas("…pas pour Paul", (await geneveB("/__fermer-bien", { methode: "POST", cookie: paul, corps: { slug: `~${jetonD}` } })).status === 400);

  console.log("\nsous le verrou du site");
  await gestionB("/api/gestion/acces/verrou/geneve", { methode: "PUT", entetes: gregB, corps: { actif: true } });
  cas("la carte masquée reste introuvable", (await geneveB(`/property/${C}`, { cookie: mel })).status === 404);
  cas("sans mot de passe qui l'ouvre : toujours sans formulaire", !(await geneveB(`/property/~${jetonB}`, { cookie: mel })).texte.includes('id="pass"'));
  cas("Paul a le verrou d'aujourd'hui, avec son champ", (await geneveB(`/property/${B}`, { cookie: paul })).texte.includes('id="pass"'));
  cas("une visite ouverte (A) ne sert pas les photos d'un bien bloqué (avant unBienOuvert)", (await photo(`${B}-01.jpg`, avecA)).status === 404
    && (await photo(`${E}-02.jpg`, avecA)).status === 200);
  await gestionB("/api/gestion/acces/verrou/geneve", { methode: "PUT", entetes: gregB, corps: { actif: false } });

  console.log("\nAlix");
  const alixB = { Authorization: `Bearer ${CLE_ALIX}`, "X-Gestion-Compte": "gl@fourseasonsgroup.ch" };
  const ouvre = await gestionB(`/api/gestion/personnes/${idMel}/biens/${A}`, { methode: "PUT", entetes: alixB, corps: { regle: "ouvert" } });
  cas("Alix ouvre un bien à Mélanie", ouvre.status === 200 && ouvre.corps.personne.biens.liste[A] === "ouvert");
  cas("la fiche s'ouvre pour elle", (await geneveB(`/property/${A}`, { cookie: mel })).texte === `FICHE /property/${A}`);
  cas("Alix ne change pas la liste entière", (await gestionB(`/api/gestion/personnes/${idMel}`, { methode: "PUT", entetes: alixB, corps: { biens: null } })).status === 403);
  cas("ni les vignettes", (await gestionB("/api/gestion/personnes/flous", { methode: "PUT", entetes: alixB, corps: { flous: { "x.jpg": VIGNETTE } } })).status === 403);
  const paulBloque = await gestionB(`/api/gestion/personnes/${idPaul}/biens/${E}`, { methode: "PUT", entetes: alixB, corps: { regle: bloque() } });
  cas("une personne sans liste qui reçoit un blocage garde tout le reste ouvert", paulBloque.status === 200
    && JSON.stringify(paulBloque.corps.personne.biens) === JSON.stringify({ autres: "ouvert", liste: { [E]: bloque() } }));
  cas("…et ce bien reçoit un mot de passe", !!(await gestionB("/api/gestion/acces", { entetes: gregB })).corps.cles[E]);

  // Un onglet resté ouvert renvoie toute la liste (24.12.2026) : un bien bloqué ailleurs entre-temps se rouvrait. La liste
  // part maintenant avec celle qui a été lue (biensAvant) ; périmée, elle est refusée et la personne à jour revient.
  console.log("\nune liste périmée");
  const idVera = await nouvelle("vera", ["geneve"]);
  const regler = (corps) => gestionB(`/api/gestion/personnes/${idVera}`, { methode: "PUT", entetes: gregB, corps });
  const biensDeVera = () => luB("acces/personnes.json").personnes[idVera].biens;
  const lueParLOnglet = (await gestionB("/api/gestion/personnes", { entetes: gregB })).corps.personnes.find((p) => p.id === idVera).biens;
  await gestionB(`/api/gestion/personnes/${idVera}/biens/${A}`, { methode: "PUT", entetes: alixB, corps: { regle: bloque() } });
  const perimee = await regler({ biens: { autres: "ouvert", liste: { [B]: bloque() } }, biensAvant: lueParLOnglet });
  cas("un bien bloqué ailleurs reste bloqué quand un onglet resté ouvert enregistre", JSON.stringify(biensDeVera()) === JSON.stringify({ autres: "ouvert", liste: { [A]: bloque() } }));
  cas("…la liste périmée est refusée (409), avec la personne à jour", perimee.status === 409 && !!perimee.corps.erreur
    && perimee.corps.personne?.id === idVera && JSON.stringify(perimee.corps.personne.biens) === JSON.stringify(biensDeVera()));
  const relue = await regler({ biens: { autres: "ouvert", liste: { [B]: bloque(), [A]: bloque() } }, biensAvant: perimee.corps.personne?.biens });
  cas("bâtie sur la personne relue, elle s'écrit", relue.status === 200 && Object.keys(biensDeVera().liste).sort().join() === [A, B].sort().join());
  cas("l'ordre des biens lus ne compte pas", (await regler({ biens: null, biensAvant: { liste: { [A]: bloque(), [B]: bloque() }, autres: "ouvert" } })).status === 200 && biensDeVera() === null);
  await regler({ biens: { autres: "ouvert", liste: { [A]: bloque() } }, biensAvant: null });
  const sansLue = await regler({ biens: null });
  cas("sans la liste lue (un onglet d'avant cette version), rien ne s'écrit", sansLue.status === 409 && biensDeVera()?.liste[A]?.carte === "cadenas");
  cas("une liste lue illisible est refusée", (await regler({ biens: null, biensAvant: { autres: "ouvert" } })).status === 400 && !!biensDeVera());
  // Une page chargée pendant le déploiement peut mêler l'ancien acces.js et le nouvel api.js : la liste y prend la place de biensAvant.
  cas("biensAvant sans la liste : refusé, au lieu d'un « Biens enregistrés » qui n'écrit rien", (await regler({ biensAvant: { autres: "ouvert", liste: { [B]: bloque() } } })).status === 409);
  // La réponse s'est perdue en route : le même enregistrement repart avec les biens lus d'avant.
  const deuxFois = { biens: { autres: "ouvert", liste: { [C]: bloque() } }, biensAvant: { autres: "ouvert", liste: { [A]: bloque() } } };
  cas("le même enregistrement envoyé deux fois passe deux fois", (await regler(deuxFois)).status === 200 && (await regler(deuxFois)).status === 200 && Object.keys(biensDeVera().liste).join() === C);
  await gestionB(`/api/gestion/personnes/${idVera}/biens/${D}`, { methode: "PUT", entetes: gregB, corps: { regle: "ouvert", regleAvant: "ouvert" } });
  cas("un bien dit ouvert quand les autres le sont déjà n'est pas un changement", (await regler({ biens: { autres: "ouvert", liste: { [A]: bloque(), [C]: bloque() } }, biensAvant: deuxFois.biens })).status === 200);
  cas("un autre réglage de la personne part sans la liste", (await regler({ nom: "Véra" })).status === 200 && !!biensDeVera()?.liste[A]);

  // La question « Accès à ce bien » écrit un seul bien, avec la règle qu'elle a lue (regleAvant). Restée ouverte pendant
  // qu'Alix ou un autre appareil bloque ce bien, elle le rouvrait (24.12.2026).
  console.log("\nun bien réglé sur une lecture périmée");
  const idZoe = await nouvelle("zoe", ["geneve"]);
  const reglerUn = (slug, corps, entetes = gregB) => gestionB(`/api/gestion/personnes/${idZoe}/biens/${slug}`, { methode: "PUT", entetes, corps });
  const regleDeZoe = (slug) => JSON.stringify(luB("acces/personnes.json").personnes[idZoe].biens?.liste[slug]);
  const masquee = bloque({ carte: "masquee" });
  cas("Alix règle un bien avec la règle seule", (await reglerUn(A, { regle: masquee }, alixB)).status === 200 && regleDeZoe(A) === JSON.stringify(masquee));
  const rouvre = await reglerUn(A, { regle: "ouvert", regleAvant: "ouvert" });
  cas("un bien bloqué ailleurs reste bloqué quand la question, ouverte avant, l'ouvre", regleDeZoe(A) === JSON.stringify(masquee));
  cas("…la règle périmée est refusée (409), avec la personne à jour", rouvre.status === 409 && rouvre.corps.erreur === perimee.corps.erreur
    && rouvre.corps.personne?.id === idZoe && JSON.stringify(rouvre.corps.personne.biens.liste[A]) === JSON.stringify(masquee));
  cas("un blocage changé ailleurs est refusé de même", (await reglerUn(A, { regle: "ouvert", regleAvant: bloque() })).status === 409 && regleDeZoe(A) === JSON.stringify(masquee));
  cas("sans la règle lue (un onglet d'avant cette version), rien ne s'écrit", (await reglerUn(A, { regle: "ouvert" })).status === 409 && regleDeZoe(A) === JSON.stringify(masquee));
  cas("la règle lue sans la règle choisie est refusée", (await reglerUn(A, { regleAvant: masquee })).status === 409);
  cas("une règle lue illisible est refusée", (await reglerUn(A, { regle: "ouvert", regleAvant: { carte: "cadenas" } })).status === 400 && regleDeZoe(A) === JSON.stringify(masquee));
  cas("bâtie sur la règle en place, elle s'écrit", (await reglerUn(A, { regle: "ouvert", regleAvant: masquee })).status === 200 && regleDeZoe(A) === '"ouvert"');
  cas("le même envoi répété passe (une réponse perdue en route)", (await reglerUn(A, { regle: "ouvert", regleAvant: masquee })).status === 200 && regleDeZoe(A) === '"ouvert"');
  // Le cas ordinaire de la question : le bien neuf n'est pas dans la liste, sa règle est celle des autres.
  await gestionB(`/api/gestion/personnes/${idZoe}`, { methode: "PUT", entetes: gregB, corps: { biens: { autres: masquee, liste: { [A]: "ouvert" } }, biensAvant: { autres: "ouvert", liste: { [A]: "ouvert" } } } });
  cas("un bien absent de la liste se compare à la règle des autres", (await reglerUn(C, { regle: "ouvert", regleAvant: "ouvert" })).status === 409
    && (await reglerUn(C, { regle: "ouvert", regleAvant: masquee })).status === 200 && regleDeZoe(C) === '"ouvert"');
  cas("un autre bien changé ailleurs ne la gêne pas", (await reglerUn(B, { regle: bloque() }, alixB)).status === 200
    && (await reglerUn(A, { regle: bloque(), regleAvant: "ouvert" })).status === 200 && regleDeZoe(A) === JSON.stringify(bloque()));

  console.log("\nune règle illisible ne rouvre rien");
  const etat = JSON.parse(new TextDecoder().decode(R2b.objets.get("acces/personnes.json").octets));
  etat.personnes[idMel].biens.liste[A] = "n'importe quoi";
  await R2b.put("acces/personnes.json", new TextEncoder().encode(JSON.stringify(etat)));
  oublierB();
  cas("une règle abîmée vaut le blocage par défaut", (await geneveB(`/property/${A}`, { cookie: mel })).status === 401);
  etat.personnes[idMel].biens = "abîmé";
  await R2b.put("acces/personnes.json", new TextEncoder().encode(JSON.stringify(etat)));
  oublierB();
  cas("une liste abîmée bloque tout", (await geneveB(`/property/${E}`, { cookie: mel })).status === 401);
  const abimes = (await gestionB("/api/gestion/personnes", { entetes: gregB })).corps.personnes.find((p) => p.id === idMel).biens;
  cas("tout ouvrir : l'accueil redevient celui de tous", (await gestionB(`/api/gestion/personnes/${idMel}`, { methode: "PUT", entetes: gregB, corps: { biens: null, biensAvant: abimes } })).status === 200
    && (await geneveB("/", { cookie: mel })).texte === base);

  console.log("\nMarbella, porte fermée");
  const dossierMb = fs.mkdtempSync(path.join(os.tmpdir(), "mp-biens-mb-"));
  fs.mkdirSync(path.join(dossierMb, "gestion"));
  for (const m of fs.readdirSync(path.join(dossierB, "gestion")).filter((f) => f.endsWith(".mjs"))) fs.copyFileSync(path.join(dossierB, "gestion", m), path.join(dossierMb, "gestion", m));
  fs.cpSync(path.join(dossierB, "rendu"), path.join(dossierMb, "rendu"), { recursive: true });
  fs.copyFileSync(path.join(dossierB, "_worker.js"), path.join(dossierMb, "_worker.js"));
  ecrireSiteMjs(dossierMb, "marbella");
  const wMb = (await import(pathToFileURL(path.join(dossierMb, "_worker.js")))).default;
  const oublierMbB = async () => {
    (await import(pathToFileURL(path.join(dossierMb, "gestion", "personnes.mjs")))).oublierPersonnes();
    (await import(pathToFileURL(path.join(dossierMb, "gestion", "acces.mjs")))).oublierAcces();
  };
  const marbellaB = (chemin, o) => aller("https://fspmarbella.com", wMb, { PHOTOS: R2b, ASSETS: { fetch: assetsDe([MB, A]) }, ACCES_SECRET, COMPTEURS: D1 }, chemin, o);
  await gestionB("/api/gestion/acces/porte/marbella", { methode: "PUT", entetes: gregB, corps: { actif: true, motDePasse: "Porte-3333" } });
  await gestionB(`/api/gestion/personnes/${idMel}/biens/${MB}`, { methode: "PUT", entetes: gregB, corps: { regle: bloque({ carte: "masquee" }), regleAvant: "ouvert" } });
  await oublierMbB();
  const melMb = await cookieDe("melanie", marbellaB);
  const accueilMb = await marbellaB("/", { cookie: melMb });
  cas("Mélanie entre sur Marbella : la carte masquée n'y est pas, privé", melMb.startsWith("mp_personne=") && accueilMb.status === 200
    && !accueilMb.texte.includes(MB) && accueilMb.texte.includes(`property/${A}`) && accueilMb.cache === "private, no-store");
  cas("sa fiche : 404", (await marbellaB(`/property/${MB}`, { cookie: melMb })).status === 404);
  await gestionB("/api/gestion/acces/porte/marbella", { methode: "PUT", entetes: gregB, corps: { actif: false } });
  await oublierMbB();
  cas("porte ouverte, sans session : rien ne change", (await marbellaB(`/property/${MB}`, { cookie: melMb })).status === 200
    && (await marbellaB("/", { cookie: melMb })).texte.includes(MB));
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  console.log(echecs.map((e) => "  - " + e).join("\n"));
  process.exit(1);
}
