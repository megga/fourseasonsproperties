// Les pages servies depuis D1 (templates/myproperties/rendu/servir.mjs et source.mjs) : la version, le cache, le
// repli quand D1 ne répond pas, la fiche absente, et le texte, identique à celui que rendent pageFiche, pageAccueil et
// planDuSite sur la même donnée.
//
// Un faux D1 (le SQLite de Node) chargé de la donnée figée (tests/reference/donnees/), un faux cache sur une Map, une horloge
// qu'on avance. Le SiteRendu se construit comme dans tests/rendu-identique.test.mjs (siteRendu), avec des réglages
// recopiés ici : ni Python, ni la référence.
//
// Usage : node tests/rendu-servir.test.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fauxD1, texteFige } from "./gestion-faux.mjs";
import { siteRendu, empreintesDuModele, annoncesDuSite } from "./rendu-identique.test.mjs";
import { preparer, chargerD1, lireD1, ecrireD1, resumeDe } from "../templates/myproperties/gestion/annonces-d1.mjs";
import { CHEMIN_DONNEES, SITES, versJson } from "../templates/myproperties/gestion/depot.mjs";
import { pageFiche, pageAccueil, planDuSite, manifeste, jsonPython, texteCartesCachees } from "../templates/myproperties/rendu/page.mjs";
import { rangsRecents } from "../templates/myproperties/rendu/carte.mjs";
import { biensDuSite } from "../templates/myproperties/rendu/tete.mjs";
import { servirPage, routeDe, empreinteDe, lancerVersion, RETENIR_ECHEC, ABSENTES_MAX } from "../templates/myproperties/rendu/servir.mjs";
import { manifesteDe, cartesCacheesDe, tauxDe, versionDe } from "../templates/myproperties/rendu/source.mjs";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

// Une promesse jamais résolue viderait la boucle de Node : le test s'arrêterait sans un mot, en succès. Pas ici.
let fini = false;
process.on("exit", () => {
  if (fini) return;
  console.log("ÉCHEC le test s'est arrêté avant la fin : une lecture attendue sans fin");
  process.exitCode = 1;
});

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

// ── Le site : composé depuis clients/fourseasons/client.json (rendu-identique.test.mjs, siteRendu) ──
const TAUX_DU_SITE = JSON.parse(fs.readFileSync(path.join(RACINE, "config", "myproperties-taux.json"), "utf8"));
const empreintes = empreintesDuModele();
const GENEVE = siteRendu("geneve", { taux: TAUX_DU_SITE, empreintes });
// Le fond de carte Mapbox : Marbella seulement, comme client.json (« mapbox »: true).
const MARBELLA = { ...siteRendu("marbella", { taux: TAUX_DU_SITE, empreintes }), mapbox: true };
const DUBAI = siteRendu("dubai", { taux: TAUX_DU_SITE, empreintes });

const HABILLAGES = {};
for (const nom of ["fiche.fr", "fiche.en", "accueil.fr", "accueil.en"]) {
  HABILLAGES[nom] = (await import(path.join(RACINE, "templates", "myproperties", "rendu", "habillage", `${nom}.mjs`))).default;
}

// ── La donnée, la base, le cache, l'horloge ──
const TEXTE = texteFige(RACINE);
let donnee = JSON.parse(TEXTE);
const db = await fauxD1();
await preparer(db);
await chargerD1(db, { [CHEMIN_DONNEES]: TEXTE }, SITES);

// Chaque requête SQL préparée par le rendu, dans l'ordre.
let vues = [];
const espion = (base) => ({ prepare: (sql) => { vues.push(sql); return base.prepare(sql); }, batch: (lot) => base.batch(lot) });
const requetes = () => vues;
const lecturesDonnee = () => vues.filter((q) => /\bdonnee\b/.test(q)).length;

function fauxCache() {
  const table = new Map();
  return {
    table,
    async match(cle) { const r = table.get(String(cle)); return r ? r.clone() : undefined; },
    async put(cle, r) { table.set(String(cle), new Response(await r.text(), { status: r.status, headers: r.headers })); },
    async delete(cle) { return table.delete(String(cle)); },
  };
}

let maintenant = Date.UTC(2026, 11, 17, 9);
const horloge = () => maintenant;
const cache = fauxCache();
const opts = { cache, habillages: HABILLAGES, horloge };
const env = { ANNONCES: espion(db) };
const url = (chemin) => new URL(`https://fspgeneva.com${chemin}`);
const req = (chemin, method = "GET") => new Request(url(chemin), { method });
// La version que voit le rendu, à l'heure de l'essai (sans elle, source.mjs lit l'heure vraie).
const v = () => versionDe(env.ANNONCES, horloge());
const servir = (chemin, site = GENEVE, o = opts, e = env, method = "GET") => servirPage(req(chemin, method), e, url(chemin), site, o);

// Une écriture par la gestion (ecrireD1), puis l'horloge passe la garde de la version (2 secondes).
async function ecrire(modifier) {
  const etat = await lireD1(db, [CHEMIN_DONNEES]);
  const d = JSON.parse(etat.textes[CHEMIN_DONNEES]);
  modifier(d);
  const r = await ecrireD1(db, { etat, fichiers: { [CHEMIN_DONNEES]: versJson(d) }, message: "essai", auteur: null, sites: SITES, quand: maintenant });
  if (!r.ok) throw new Error("écriture refusée");
  donnee = d;
  maintenant += 3000;
}
const trouver = (d, slug) => d.annonces.find((a) => a.slug === slug);
const prix = (slug, valeur) => (d) => { trouver(d, slug).prix = valeur; };
const supprime = (slug) => (d) => { d.annonces = d.annonces.filter((a) => a.slug !== slug); };
const masque = (slug) => (d) => { const a = trouver(d, slug); d.annonces = d.annonces.filter((x) => x !== a); d.masquees = [a, ...(d.masquees || [])]; };

// Ce que rendent les fonctions de page.mjs, appelées directement sur la donnée du moment (comme la garde du rendu).
function attendus(site, taux = site.taux) {
  const sr = { ...site, taux, mapbox: null };
  const annonces = annoncesDuSite(site.cle, donnee.annonces);
  const recents = rangsRecents(donnee.annonces, donnee.masquees || []);
  const grille = biensDuSite(annonces, sr).map((a) => ({ ...resumeDe(a), _recent: recents.get(a.slug) }));
  return {
    fiche: (slug, langue) => pageFiche(HABILLAGES[`fiche.${langue}`], trouver(donnee, slug), langue, sr),
    accueil: (langue) => pageAccueil(HABILLAGES[`accueil.${langue}`], grille, langue, sr),
    plan: () => planDuSite(annonces.map(resumeDe), sr),
    manifeste: () => jsonPython(manifeste(annonces.map(resumeDe), annoncesDuSite(site.cle, donnee.masquees || []).map(resumeDe)), true),
    cartes: () => texteCartesCachees(annoncesDuSite(site.cle, donnee.masquees || []).map((a) => ({ ...resumeDe(a), _recent: recents.get(a.slug) })), sr),
  };
}

const publiques = annoncesDuSite("geneve", donnee.annonces).filter((a) => (a.photos || []).length && !a.prive);
const S = publiques[0].slug;
const S2 = publiques[1].slug;
const S3 = publiques[2].slug;

console.log("Les routes");
cas("l'accueil, l'anglais, la fiche, le plan du site", routeDe("/")?.genre === "accueil" && routeDe("/en/")?.langue === "en"
  && routeDe(`/en/property/${S}`)?.slug === S && routeDe("/sitemap.xml")?.genre === "plan");
cas("un autre chemin n'est pas pour le rendu", await servir("/css/x.css") === null);
cas("ni /en sans barre, ni /index.html, ni une fiche en .html (Pages les redirige)",
  [routeDe("/en"), routeDe("/index.html"), routeDe(`/property/${S}.html`), routeDe(`/property/${S}/`), routeDe("/property/~0123456789abcdef")].every((r) => r === null));
cas("une méthode autre que GET ou HEAD n'est pas pour le rendu", await servir("/", GENEVE, opts, env, "POST") === null);

console.log("La fiche");
vues = [];
const r1 = await servir("/property/" + S);
const t1 = await r1.text();
cas("la fiche est servie", r1.status === 200 && t1.includes("<h1"));
cas("ses en-têtes : HTML, revalidée, ETag de la version",
  r1.headers.get("content-type") === "text/html; charset=utf-8" && r1.headers.get("cache-control") === "public, max-age=0, must-revalidate"
  && r1.headers.get("etag") === `"d${await versionDe(db)}-${await empreinteDe(GENEVE, HABILLAGES, env)}"`
  && /^"d\d+-[0-9a-f]{12}"$/.test(r1.headers.get("etag")));
cas("identique à l'octet près à pageFiche sur la même donnée", t1 === attendus(GENEVE).fiche(S, "fr"));
const r1b = await servir("/property/" + S);
cas("la seconde requête ne relit pas l'annonce", lecturesDonnee() === 1);
cas("la page du cache est la même, à l'octet près", (await r1b.text()) === t1 && r1b.headers.get("etag") === r1.headers.get("etag"));
cas("la fiche anglaise, identique à pageFiche", (await (await servir("/en/property/" + S)).text()) === attendus(GENEVE).fiche(S, "en"));
const tete = await servir("/property/" + S, GENEVE, opts, env, "HEAD");
cas("HEAD : les en-têtes, sans corps", tete.status === 200 && (await tete.text()) === "" && tete.headers.get("etag") === r1.headers.get("etag"));
cas("une fiche d'un autre site rend 404", (await servir("/property/" + S, MARBELLA)).headers.get("x-rendu") === "absent");
cas("un slug inconnu rend 404", (await servir("/property/nexiste-pas")).status === 404);

console.log("L'empreinte du déploiement");
{
  const cles = () => [...cache.table.keys()].filter((k) => k.endsWith(`/property/${S}`) && !k.includes("/dernier/"));
  const avant = cles().length;
  const autreV = { ...GENEVE, empreintes: { ...GENEVE.empreintes, "/js/motion.js": "ffffffffff" } };
  const rv = await servir("/property/" + S, autreV);
  cas("une empreinte « ?v= » qui change change l'ETag", rv.status === 200 && rv.headers.get("etag") !== r1.headers.get("etag"));
  cas("et la clé du cache : la page est refaite", cles().length === avant + 1 && (await rv.text()).includes("?v=ffffffffff"));
  const commit = (sha) => servir("/property/" + S, GENEVE, opts, { ...env, CF_PAGES_COMMIT_SHA: sha });
  const ca = await commit("aaaaaaa");
  const cb = await commit("bbbbbbb");
  cas("un commit qui change change l'ETag", new Set([r1.headers.get("etag"), ca.headers.get("etag"), cb.headers.get("etag")]).size === 3);
  cas("et la clé du cache", cles().length === avant + 3);
  cas("le même commit garde la même page", (await commit("aaaaaaa")).headers.get("etag") === ca.headers.get("etag") && cles().length === avant + 3);
  // Le code du rendu (rendu/deploiement.mjs, écrit par la mise en ligne) : sans commit connu, une correction du rendu
  // refait la page.
  const code = (valeur) => servir("/property/" + S, GENEVE, { ...opts, code: valeur });
  const k1 = await code("111111111111");
  const k2 = await code("222222222222");
  cas("deux codes du rendu différents : deux ETag", k1.status === 200 && k2.status === 200 && k1.headers.get("etag") !== k2.headers.get("etag")
    && ![r1.headers.get("etag"), ca.headers.get("etag")].includes(k1.headers.get("etag")));
  cas("et deux clés du cache : la page est refaite", cles().length === avant + 5);
  cas("le même code garde la même page", (await code("111111111111")).headers.get("etag") === k1.headers.get("etag") && cles().length === avant + 5);
  const { CODE_DU_RENDU } = await import("../templates/myproperties/rendu/deploiement.mjs");
  cas("par défaut, le code du rendu de rendu/deploiement.mjs", typeof CODE_DU_RENDU === "string" && CODE_DU_RENDU.length > 0
    && r1.headers.get("etag") === `"d${await versionDe(db)}-${await empreinteDe(GENEVE, HABILLAGES, env, CODE_DU_RENDU)}"`);
}

console.log("L'accueil et le plan du site");
vues = [];
const accueil = await servir("/");
const tAccueil = await accueil.text();
cas("l'accueil est servi, identique à l'octet près à pageAccueil", accueil.status === 200 && tAccueil === attendus(GENEVE).accueil("fr"));
cas("l'accueil anglais, identique à pageAccueil", (await (await servir("/en/")).text()) === attendus(GENEVE).accueil("en"));
const plan = await servir("/sitemap.xml");
cas("/sitemap.xml : du XML, identique à planDuSite", plan.headers.get("content-type") === "application/xml; charset=utf-8"
  && (await plan.text()) === attendus(GENEVE).plan());
cas("la fiche, l'accueil et le plan portent les en-têtes que Pages posait sur les fichiers, sans Access-Control-Allow-Origin",
  [r1, accueil, plan].every((r) => r.headers.get("x-content-type-options") === "nosniff"
    && r.headers.get("referrer-policy") === "strict-origin-when-cross-origin" && !r.headers.has("access-control-allow-origin")));
cas("ni la grille ni le plan ne lisent donnee", vues.length > 0 && !vues.some((q) => /\bdonnee\b/.test(q)));
cas("les rangs d'ajout : une lecture légère, tous sites confondus",
  vues.some((q) => /json_extract\(resume, '\$\.ajoutee'\)/.test(q) && !/site = /.test(q)));
cas("l'accueil de Marbella, identique à pageAccueil", (await (await servir("/en/", MARBELLA)).text()) === attendus(MARBELLA).accueil("en"));
cas("le plan de Dubaï, identique à planDuSite", (await (await servir("/sitemap.xml", DUBAI)).text()) === attendus(DUBAI).plan());

console.log("Le manifeste et les cartes masquées");
vues = [];
cas("le manifeste de Genève : celui de ses seuls biens", jsonPython(await manifesteDe(env.ANNONCES, GENEVE, await v()), true) === attendus(GENEVE).manifeste());
cas("le manifeste de Marbella : celui de ses seuls biens", jsonPython(await manifesteDe(env.ANNONCES, MARBELLA, await v()), true) === attendus(MARBELLA).manifeste());
cas("les cartes masquées de Genève, à l'octet près", (await cartesCacheesDe(env.ANNONCES, GENEVE, await v())) === attendus(GENEVE).cartes());
cas("le manifeste ne lit jamais donnee", !vues.some((q) => /\bdonnee\b/.test(q)));
const avant = vues.length;
await manifesteDe(env.ANNONCES, GENEVE, await v());
cas("gardé par version : relu sans requête", vues.length === avant);

console.log("Après une écriture");
await ecrire(prix(S, "CHF 9.-"));
const apres = await (await servir("/property/" + S)).text();
cas("après une écriture, la page suit", apres.includes("CHF 9.-") && apres === attendus(GENEVE).fiche(S, "fr"));
cas("et l'accueil aussi", (await (await servir("/")).text()) === attendus(GENEVE).accueil("fr"));
cas("le manifeste suit la version", jsonPython(await manifesteDe(env.ANNONCES, GENEVE, await v()), true) === attendus(GENEVE).manifeste());

await ecrire(supprime(S));
const r404 = await servir("/property/" + S);
cas("un bien supprimé rend 404, pas la page en cache", r404.status === 404 && r404.headers.get("x-rendu") === "absent" && (await r404.text()) === "");
cas("et sa dernière copie est effacée", !cache.table.has(`https://rendu/fourseasons/geneve/dernier/property/${S}`));
cas("et sa carte quitte la grille", !(await (await servir("/")).text()).includes(S));
cas("et le plan du site", !(await (await servir("/sitemap.xml")).text()).includes(S));

await ecrire(masque(S2));
cas("un bien masqué rend 404", (await servir("/property/" + S2)).headers.get("x-rendu") === "absent");
const grilleMasquee = await (await servir("/")).text();
cas("sa carte quitte la grille, identique à pageAccueil", !grilleMasquee.includes(`property/${S2}"`) && grilleMasquee === attendus(GENEVE).accueil("fr"));
cas("sa carte passe aux cartes masquées", (await cartesCacheesDe(env.ANNONCES, GENEVE, await v())) === attendus(GENEVE).cartes()
  && JSON.parse(await cartesCacheesDe(env.ANNONCES, GENEVE, await v())).fr[S2] !== undefined);

const S4 = publiques[3].slug;
const marbellaPublic = annoncesDuSite("marbella", donnee.annonces).find((a) => (a.photos || []).length && !a.prive).slug;
cas("avant : une fiche de Marbella servie", (await servir("/property/" + marbellaPublic, MARBELLA)).status === 200);
await ecrire((d) => { trouver(d, S4).photos = []; trouver(d, marbellaPublic).prive = true; });
cas("un bien sans photo n'a pas de fiche", (await servir("/property/" + S4)).headers.get("x-rendu") === "absent");
cas("un mandat confidentiel n'a pas de fiche hors du site principal", (await servir("/property/" + marbellaPublic, MARBELLA)).headers.get("x-rendu") === "absent");

console.log("Le taux");
const tauxD1 = { date: "2026-12-16", EUR: 0.95, AED: 0.25 };
cas("sans ligne taux dans D1 : le taux du site", (await tauxDe(db)) === null);
{
  const etat = await lireD1(db, [CHEMIN_DONNEES]);
  const r = await ecrireD1(db, { etat, fichiers: { taux: JSON.stringify(tauxD1) }, message: "taux", auteur: null, sites: SITES, quand: maintenant });
  if (!r.ok) throw new Error("taux refusé");
  maintenant += 3000;
}
const marbellaD1 = await (await servir("/", MARBELLA)).text();
cas("le taux de D1 sur l'accueil de Marbella", marbellaD1 === attendus(MARBELLA, tauxD1).accueil("fr") && marbellaD1 !== attendus(MARBELLA).accueil("fr"));

console.log("Le jeton Mapbox");
const marbellaFiche = annoncesDuSite("marbella", donnee.annonces).find((a) => (a.photos || []).length && !a.prive
  && pageFiche(HABILLAGES["fiche.fr"], a, "fr", { ...MARBELLA, mapbox: "pk.essai" }).includes("pk.essai"));
cas("une fiche de Marbella a une carte de quartier", !!marbellaFiche);
const avecJeton = (jeton, site = MARBELLA) => servir("/property/" + marbellaFiche.slug, site, { ...opts, cache: fauxCache() }, { ...env, MAPBOX_TOKEN: jeton });
cas("un jeton public sert le fond de carte", (await (await avecJeton("pk.essai")).text()).includes("access_token=pk.essai"));
cas("un jeton secret est ignoré", !(await (await avecJeton("sk.secret")).text()).includes("sk.secret"));
cas("un site sans fond de carte ne le reçoit pas", !(await (await avecJeton("pk.essai", { ...MARBELLA, mapbox: false })).text()).includes("pk.essai"));

console.log("D1 en panne");
// Une page vue tout à l'heure, à cette version : sa dernière copie existe.
await servir("/property/" + S3);
const enPanne = () => {
  const panne = () => { throw new Error("D1_ERROR: Network connection lost"); };
  return { prepare: panne, batch: async () => panne() };
};
const derniere = (await (await servir("/")).text());
env.ANNONCES = enPanne();
const bruit = console.error;
console.error = () => {};
const secours = await servir("/");
cas("D1 en panne : la dernière page fabriquée", secours.status === 200 && (await secours.text()) === derniere);
cas("D1 en panne : une fiche déjà vue", (await servir("/property/" + S3)).status === 200);
cas("D1 en panne : la fiche d'un bien supprimé ne revient dans aucune langue",
  (await servir("/property/" + S)).status !== 200 && (await servir("/en/property/" + S)).status !== 200);
const jamais = await servir("/property/jamais-vue");
cas("D1 en panne, page jamais fabriquée : 503 sans détail", jamais.status === 503 && (await jamais.text()) === "" && jamais.headers.get("x-rendu") === null);
maintenant += 25 * 3600 * 1000;
cas("D1 en panne, dernière copie de plus de 24 heures : 503", (await servir("/")).status === 503);
cas("sans base liée : 503", (await servir("/en/", GENEVE, opts, {})).status === 503);
console.error = bruit;

console.log("Une base qui ne répond pas");
{
  const jamais = () => new Promise(() => {});
  const muette = () => {
    const r = { bind: () => r, first: jamais, all: jamais, run: jamais };
    return { prepare: () => r, batch: jamais };
  };
  console.error = () => {};
  const vite = { ...opts, delai: 20 };
  maintenant -= 25 * 3600 * 1000;
  const debut = Date.now();
  const r = await servir("/", GENEVE, vite, { ANNONCES: muette() });
  cas("une base muette : la dernière copie, sans attendre", r.status === 200 && Date.now() - debut < 1000);
  cas("une base muette, page jamais fabriquée : 503", (await servir("/property/jamais-vue", GENEVE, vite, { ANNONCES: muette() })).status === 503);
  // La version répond, la fabrication ne répond pas.
  const moitie = { prepare: (sql) => (/FROM etat/.test(sql) ? db.prepare(sql) : muette().prepare(sql)), batch: jamais };
  cas("une fabrication qui ne répond pas : 503", (await servir("/property/" + S3, MARBELLA, vite, { ANNONCES: moitie })).status === 503);
  maintenant += 25 * 3600 * 1000;
  console.error = bruit;
}

console.log("La mémoire de l'isolat");
{
  // Une base qui échoue à la première lecture, puis répond.
  const fragile = () => {
    let echecs = 1;
    let lectures = 0;
    return {
      lectures: () => lectures,
      prepare: (sql) => {
        lectures++;
        if (echecs-- > 0) throw new Error("D1_ERROR: panne passagère");
        return db.prepare(sql);
      },
      batch: (lot) => db.batch(lot),
    };
  };
  const f = fragile();
  const premiere = await versionDe(f, maintenant).then(() => "lue", () => "échec");
  const seconde = await versionDe(f, maintenant).then(() => "lue", () => "échec");
  cas("un échec de D1 n'est pas mémorisé : la version se relit", premiere === "échec" && seconde === "lue" && f.lectures() === 2);
  const g = fragile();
  const v0 = await versionDe(db, maintenant);
  const taux1 = await tauxDe(g, v0).then(() => "lu", () => "échec");
  const taux2 = await tauxDe(g, v0).then((t) => t, () => "échec");
  cas("ni un taux en échec", taux1 === "échec" && taux2 !== "échec" && g.lectures() === 2);
  // Deux requêtes ensemble lisent chacune : aucune n'attend la lecture de l'autre.
  const h = fragile();
  await versionDe(h, maintenant).catch(() => {});
  const avant = h.lectures();
  await Promise.all([versionDe(h, maintenant + 5000), versionDe(h, maintenant + 5000)]);
  cas("aucune promesse en vol partagée : deux lectures ensemble, deux requêtes", h.lectures() === avant + 2);
  cas("une valeur lue, elle, se garde", (await versionDe(h, maintenant + 5001), h.lectures() === avant + 2));
}

console.log("La copie rafraîchie");
// D1 revient ; la page de cette version est en cache, vieille de plus de 24 heures : servie, et rangée de nouveau.
env.ANNONCES = espion(db);
await servir("/");
cas("une copie servie depuis le cache retrouve son heure", Number(cache.table.get("https://rendu/fourseasons/geneve/dernier/").headers.get("x-rendu-fabrique")) === maintenant);
env.ANNONCES = enPanne();
console.error = () => {};
cas("et sert donc encore si D1 tombe ensuite", (await servir("/")).status === 200);
console.error = bruit;

console.log("La fiche d'un mandat hors marché");
{
  env.ANNONCES = espion(db);
  const privee = { slug: publiques[4].slug };
  await ecrire((d) => { trouver(d, privee.slug).prive = true; });
  const p1 = await servir("/property/" + privee.slug);
  cas("elle sort marquée x-rendu-prive: 1, pour le worker", p1.status === 200 && p1.headers.get("x-rendu-prive") === "1");
  const p2 = await servir("/property/" + privee.slug);
  cas("…depuis le cache aussi", p2.status === 200 && p2.headers.get("x-rendu-prive") === "1");
  cas("…et sans dernière copie", !cache.table.has(`https://rendu/fourseasons/geneve/dernier/property/${privee.slug}`));
  cas("une fiche publique ne l'est pas", (await servir("/property/" + S)).headers.get("x-rendu-prive") === null);
}

console.log("Le minutage (Server-Timing)");
{
  env.ANNONCES = espion(db);
  maintenant += 3000;
  const o = { ...opts, cache: fauxCache() };
  // Des noms fixes et des durées : ni mot, ni état, ni rien de la page.
  const propre = (st) => typeof st === "string" && st.split(", ").every((p) => /^(?:d1|fab|rendu);dur=\d+(?:\.\d)?$/.test(p));
  const forme = (r) => (r.headers.get("server-timing") || "").split(", ").map((p) => p.replace(/=[\d.]+$/, "")).join(", ");
  const fab = await servir("/property/" + S3, GENEVE, o);
  const st = fab.headers.get("server-timing");
  cas("une page fabriquée : d1, fab, rendu", fab.status === 200 && forme(fab) === "d1;dur, fab;dur, rendu;dur");
  cas("…des durées seulement : ni slug, ni version, ni base, ni site, ni état", propre(st) && !st.includes(S3) && !st.includes("geneve")
    && !st.includes("fourseasons") && !st.includes(fab.headers.get("etag").slice(2, -1)) && !/desc/.test(st));
  const trouvee = await servir("/property/" + S3, GENEVE, o);
  cas("la même page ensuite : d1, rendu, sans fab", forme(trouvee) === "d1;dur, rendu;dur" && propre(trouvee.headers.get("server-timing")));
  const tete = await servir("/property/" + S3, GENEVE, o, env, "HEAD");
  cas("HEAD aussi", forme(tete) === "d1;dur, rendu;dur");
  const plan = await servir("/sitemap.xml", GENEVE, o);
  cas("le plan du site aussi", forme(plan) === "d1;dur, fab;dur, rendu;dur");
  cas("le minutage n'entre pas dans les copies du cache", [...o.cache.table.values()].every((r) => !r.headers.has("server-timing")));
  cas("hors du rendu, rien", (await servir("/css/x.css", GENEVE, o)) === null);
}

console.log("L'échec retenu");
{
  console.error = () => {};
  // Une base qui compte ses lectures, et qu'on met en panne (erreur), muette (délai) ou cassée pour la seule fiche.
  const commutable = () => {
    const b = { lectures: 0, etat: "saine" };
    const jamais = () => new Promise(() => {});
    const muette = { bind: () => muette, first: jamais, all: jamais, run: jamais };
    b.prepare = (sql) => {
      b.lectures++;
      if (b.etat === "panne") throw new Error("D1_ERROR: Network connection lost");
      if (b.etat === "muette") return muette;
      if (b.etat === "fiche-cassee" && /\bdonnee\b/.test(sql)) throw new Error("D1_ERROR: fiche illisible");
      if (b.etat === "fiche-muette" && /\bdonnee\b/.test(sql)) return muette;
      return db.prepare(sql);
    };
    b.batch = (lot) => (b.etat === "panne" ? Promise.reject(new Error("D1_ERROR")) : b.etat === "muette" ? jamais() : db.batch(lot));
    return b;
  };
  const vite = { ...opts, delai: 20 };
  const st = (r) => r.headers.get("server-timing") || "";

  // Une erreur de D1 à la lecture de la version : toute la base.
  let b = commutable();
  let o = { ...vite, cache: fauxCache() };
  const e1 = { ANNONCES: b };
  maintenant += 3000;
  const saine = await servir("/", GENEVE, o, e1);
  const texteSain = await saine.text();
  cas("base saine : l'accueil fabriqué", saine.status === 200 && /fab;dur/.test(st(saine)));
  maintenant += 3000; // la version gardée expire
  b.etat = "panne";
  const avant = b.lectures;
  const p1 = await servir("/", GENEVE, o, e1);
  cas("D1 en erreur : la copie de repli, D1 interrogée", p1.status === 200 && (await p1.text()) === texteSain && b.lectures > avant);
  const lu = b.lectures;
  const p2 = await servir("/", GENEVE, o, e1);
  cas("la requête suivante ne touche pas D1 et sert la copie", p2.status === 200 && (await p2.text()) === texteSain && b.lectures === lu);
  cas("…son minutage : d1;dur=0, comme une version gardée dans l'isolat", /^d1;dur=0, rendu;dur=[\d.]+$/.test(st(p2)));
  const p3 = await servir("/property/" + S3, GENEVE, o, e1);
  cas("…une autre page sans copie : 503 sans toucher D1", p3.status === 503 && (await p3.text()) === "" && b.lectures === lu);
  maintenant += RETENIR_ECHEC - 1;
  await servir("/", GENEVE, o, e1);
  cas("…jusqu'à la fin du délai de mémoire", b.lectures === lu);
  maintenant += 2;
  const p4 = await servir("/", GENEVE, o, e1);
  cas(`après ${RETENIR_ECHEC} ms, D1 est réinterrogée`, b.lectures > lu && p4.status === 200);
  b.etat = "saine";
  maintenant += RETENIR_ECHEC + 1;
  const luR = b.lectures;
  const p5 = await servir("/property/" + S3, GENEVE, o, e1);
  cas("D1 revenue : la page se fabrique de nouveau", p5.status === 200 && b.lectures > luR && /fab;dur/.test(st(p5)));

  // Un délai à la lecture de la version : la même mémoire, sans attendre une seconde fois.
  b = commutable();
  o = { ...vite, cache: fauxCache() };
  const e2 = { ANNONCES: b };
  await servir("/", GENEVE, o, e2);
  maintenant += 3000;
  b.etat = "muette";
  const m1 = await servir("/", GENEVE, o, e2);
  const luM = b.lectures;
  const debut = Date.now();
  const m2 = await servir("/", GENEVE, { ...o, delai: 2000 }, e2);
  cas("D1 muette : après un délai, la requête suivante sert la copie sans attendre ni lire",
    m1.status === 200 && m2.status === 200 && Date.now() - debut < 1000 && b.lectures === luM);

  // Une fabrication trop lente : sa page seule.
  b = commutable();
  o = { ...vite, cache: fauxCache() };
  const e3 = { ANNONCES: b };
  maintenant += 3000;
  b.etat = "fiche-muette";
  const f1 = await servir("/property/" + S3, GENEVE, o, e3);
  const luF = b.lectures;
  const f2 = await servir("/property/" + S3, GENEVE, { ...o, delai: 2000 }, e3);
  cas("une fabrication trop lente : la même page ne relit pas D1 et n'attend pas", f1.status === 503 && f2.status === 503 && b.lectures === luF);
  const f3 = await servir("/", GENEVE, o, e3);
  cas("…les autres pages, si : l'accueil est fabriqué", f3.status === 200 && /fab;dur/.test(st(f3)) && b.lectures > luF);

  // Une fabrication en erreur : sa page seule.
  b = commutable();
  o = { ...vite, cache: fauxCache() };
  const e4 = { ANNONCES: b };
  maintenant += 3000;
  b.etat = "fiche-cassee";
  const c1 = await servir("/property/" + S3, GENEVE, o, e4);
  const luC = b.lectures;
  const c2 = await servir("/property/" + S3, GENEVE, o, e4);
  cas("une fabrication en erreur : la même page ne relit pas D1", c1.status === 503 && c2.status === 503 && b.lectures === luC);
  const c3 = await servir("/", GENEVE, o, e4);
  cas("…les autres pages, si : l'accueil est fabriqué", c3.status === 200 && /fab;dur/.test(st(c3)) && b.lectures > luC);

  // Une page absente n'est pas un échec.
  b = commutable();
  o = { ...vite, cache: fauxCache() };
  const e5 = { ANNONCES: b };
  maintenant += 3000;
  const a1 = await servir("/property/nexiste-pas", GENEVE, o, e5);
  const a3 = await servir("/property/" + S3, GENEVE, o, e5);
  cas("une page absente (404) ne retient pas D1", a1.status === 404 && a3.status === 200 && /fab;dur/.test(st(a3)));

  // La fiche d'un mandat hors marché : jamais de copie, même pendant un échec retenu.
  b = commutable();
  o = { ...vite, cache: fauxCache() };
  const e6 = { ANNONCES: b };
  const privee = publiques[4].slug;
  maintenant += 3000;
  const h1 = await servir("/property/" + privee, GENEVE, o, e6);
  await servir("/", GENEVE, o, e6);
  maintenant += 3000;
  b.etat = "panne";
  const h2 = await servir("/property/" + privee, GENEVE, o, e6);
  const h3 = await servir("/property/" + privee, GENEVE, o, e6);
  const h4 = await servir("/", GENEVE, o, e6);
  cas("fiche hors marché, D1 en panne : 503, puis 503 pendant l'échec retenu, sans corps",
    h1.status === 200 && h1.headers.get("x-rendu-prive") === "1" && h2.status === 503 && h3.status === 503
    && (await h3.text()) === "" && h3.headers.get("x-rendu-prive") === null && h4.status === 200);
  console.error = bruit;
}

console.log("La version lancée d'avance");
{
  const b = { versions: 0 };
  b.prepare = (sql) => { if (/FROM etat/.test(sql)) b.versions++; return db.prepare(sql); };
  b.batch = (lot) => db.batch(lot);
  const e = { ANNONCES: b };
  const o = { ...opts, cache: fauxCache() };
  maintenant += 3000;
  const lancee = lancerVersion(e, "/", horloge);
  const r = await servirPage(req("/"), e, url("/"), GENEVE, { ...o, version: lancee });
  cas("servirPage prend la version lancée : une seule lecture, la même page", r.status === 200 && b.versions === 1
    && (await r.text()) === (await (await servir("/", GENEVE, o, e)).text()));
  cas("rien n'est lancé hors du rendu ni sans base", lancerVersion(e, "/css/x.css", horloge) === null && lancerVersion({}, "/", horloge) === null);
  // Pendant un échec retenu, rien n'est lancé : D1 n'est pas réinterrogée.
  console.error = () => {};
  const panne = { prepare: () => { throw new Error("D1_ERROR"); }, batch: async () => { throw new Error("D1_ERROR"); } };
  maintenant += 3000;
  await servir("/", GENEVE, o, { ANNONCES: panne });
  cas("pendant un échec retenu, aucune version lancée", lancerVersion({ ANNONCES: panne }, "/", horloge) === null);
  const enEchec = { prepare: () => { throw new Error("D1_ERROR"); }, batch: async () => { throw new Error("D1_ERROR"); } };
  const rejet = lancerVersion({ ANNONCES: enEchec }, "/", horloge);
  const servie = await servirPage(req("/"), { ANNONCES: enEchec }, url("/"), GENEVE, { ...o, version: rejet });
  cas("une version lancée en échec : la copie de repli, comme une lecture faite sur place", servie.status === 200);
  console.error = bruit;
}

console.log("Les adresses absentes gardées");
{
  const b = { lectures: 0 };
  b.prepare = (sql) => { if (/\bdonnee\b/.test(sql)) b.lectures++; return db.prepare(sql); };
  b.batch = (lot) => db.batch(lot);
  const o = { ...opts, cache: fauxCache() };
  const e = { ANNONCES: b };
  maintenant += 3000;
  const slugs = Array.from({ length: 20 }, (_, i) => `invente-${i}`);
  const statuts = [];
  for (let tour = 0; tour < 3; tour++) for (const sl of slugs) statuts.push((await servir("/property/" + sl, GENEVE, o, e)).status);
  cas("une rafale d'adresses inventées : 404, une seule lecture de D1 par adresse", statuts.every((x) => x === 404) && b.lectures === slugs.length);
  maintenant += 1000;
  await servir("/property/" + slugs[0], GENEVE, o, e);
  cas("…même après une seconde, tant que la version ne change pas", b.lectures === slugs.length);
  // Le bien créé ensuite : une écriture, la version avance, il se voit.
  const cree = JSON.parse(JSON.stringify(trouver(donnee, S3)));
  const absentAvant = await servir("/property/nouveau-bien-cree", GENEVE, o, e);
  await ecrire((d) => { d.annonces.push({ ...cree, slug: "nouveau-bien-cree", reference: "ESSAI-CREE" }); });
  const creeApres = await servir("/property/nouveau-bien-cree", GENEVE, o, e);
  cas("une adresse absente, puis le bien créé : il se voit après l'écriture (garde de version, 2 s)",
    absentAvant.status === 404 && creeApres.status === 200 && (await creeApres.text()).includes("<h1"));
  // La mémoire est bornée : ABSENTES_MAX adresses par base, les plus anciennes s'oublient.
  const luAvant = b.lectures;
  for (let i = 0; i < ABSENTES_MAX + 10; i++) await servir(`/property/rafale-${i}`, GENEVE, o, e);
  const apresRafale = b.lectures;
  await servir(`/property/rafale-${ABSENTES_MAX + 9}`, GENEVE, o, e);
  const recenteGardee = b.lectures === apresRafale;
  await servir("/property/rafale-0", GENEVE, o, e);
  cas(`mémoire bornée à ${ABSENTES_MAX} adresses : la plus récente reste gardée, la plus ancienne est oubliée et relue`,
    apresRafale - luAvant === ABSENTES_MAX + 10 && recenteGardee && b.lectures === apresRafale + 1);
}

cas("la grille ne lit jamais donnee", !requetes().some((q) => /donnee/.test(q) && /site = /.test(q)));
cas("les clés du cache : https://rendu/<client>/<site>/<version><chemin> et …/dernier<chemin>",
  [...cache.table.keys()].every((k) => /^https:\/\/rendu\/fourseasons\/(geneve|marbella|dubai)\/(\d+-[0-9a-f]{12}|dernier)\//.test(k)));

fini = true;
console.log(`\n${reussis} réussis, ${echecs.length} en échec`);
if (echecs.length) {
  for (const e of echecs) console.log(`  ÉCHEC ${e}`);
  process.exit(1);
}
