// Le cadenas des cartes (Greg, 15.11.2026) : gestion/cadenas.mjs et _worker.js.
//
// Ce qui compte : sans le mot de passe, rien ne se verrouille ; un mauvais mot
// de passe ne passe pas, et dix d'affilée ferment le cadenas pour cette adresse
// seulement (cinquante, toutes adresses confondues, pour tout le monde) ; un bien caché
// disparaît pour le visiteur (carte et fiche) ; un mandat hors marché ne devient
// jamais public par ce chemin ; Marbella et Dubaï passent par l'API du .ch sans
// en connaître le mot de passe.
//
// Usage : node tests/cadenas.test.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
// Une copie du worker dont la liste protégée est le bien d'essai (tests/gestion-faux.mjs), jamais un vrai bien : Greg
// rend ses biens publics ou privés quand il veut, et sans plus aucun bien privé ce test bloquait chaque déploiement
// (21.11.2026, « le mandat hors marché reste fermé »).
const { siteDeTest } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
const SITE = siteDeTest(path.join(RACINE, "templates", "myproperties"));

// ── Le rendu depuis D1 (tâche 10) ───────────────────────────────
// RENDU=d1 rejoue tout le fichier sur des pages fabriquées depuis D1 : chaque copie du worker reçoit le SiteRendu de
// son site (à la place de siteRenduDe, qui rend null jusqu'à la tâche 11) et chaque environnement un faux D1 chargé
// de la donnée des tests. Les portes doivent répondre pareil.
const RENDU_D1 = process.env.RENDU === "d1";
// DESTINATIONS et VILLE_LOGO de scripts/myproperties-site-marbella.py, recopiés pour l'essai (ni Python ni référence).
const REGLAGES = {
  DESTINATIONS: {
    marbella: { domaine: "fspmarbella.com", devise: "EUR", phrase: "Where Spanish Elegance Meets Luxury Real Estate", chiffres: ["ch", "sdb", "hab", "ter"], accroche: true,
      bienvenue: { video: "marbella-bienvenue-1080.mp4", video_mobile: "marbella-bienvenue-720.mp4", affiche: "marbella-villa-sienna-01.jpg" }, apercu: "apercu-marbella.jpg",
      titre: { fr: "Marbella - Four Seasons Properties", en: "Marbella - Four Seasons Properties" }, h1: { fr: "Les biens de Marbella", en: "Properties in Marbella" } },
    suisse: { domaine: "fspgeneva.com", devise: "CHF", phrase: "Where Swiss Elegance Meets Luxury Real Estate", chiffres: ["ch", "sdb", "hab", "ter"], accroche: true,
      apercu: "apercu-geneve.jpg", titre: null, h1: { fr: "Nos biens", en: "Our properties" }, principal: true },
  },
  VILLE_LOGO: { marbella: "marbella", suisse: "geneve" },
};
const SITE_RENDU_NUL = "function siteRenduDe(env) {\n  return null;\n}";
const SITE_RENDU_POSE = /^const SITE_RENDU_ESSAI = .*;$/m;
/** Le texte du worker, avec le SiteRendu du site `cle` à la place de siteRenduDe() (ou à la place du précédent). */
function avecSiteRendu(texte, cle) {
  if (!RENDU_D1) return texte;
  const taux = JSON.parse(fs.readFileSync(path.join(RACINE, "config", "myproperties-taux.json"), "utf8"));
  const pose = `const SITE_RENDU_ESSAI = ${JSON.stringify(siteRendu(cle, { taux, empreintes: empreintesDuModele() }, REGLAGES))};`;
  if (SITE_RENDU_POSE.test(texte)) return texte.replace(SITE_RENDU_POSE, () => pose);
  if (!texte.includes(SITE_RENDU_NUL)) throw new Error("siteRenduDe introuvable dans _worker.js");
  return texte.replace(SITE_RENDU_NUL, () => `${pose}\nfunction siteRenduDe(env) {\n  return SITE_RENDU_ESSAI;\n}`);
}
// Le faux D1 de la donnée des tests (donneesDeTest), celle de fauxGithub.
const { siteRendu, empreintesDuModele } = await import(pathToFileURL(path.join(ICI, "rendu-identique.test.mjs")));
const { fauxD1, donneesDeTest, BIEN_ESSAI } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
const { chargerD1, preparer } = await import(pathToFileURL(path.join(RACINE, "templates", "myproperties", "gestion", "annonces-d1.mjs")));
const { CHEMIN_DONNEES, SITES } = await import(pathToFileURL(path.join(RACINE, "templates", "myproperties", "gestion", "depot.mjs")));
const ANNONCES_D1 = RENDU_D1 ? await fauxD1() : null;
if (RENDU_D1) {
  await preparer(ANNONCES_D1);
  // Le bien d'essai avec les photos que lui donne BIENS_PROTEGES dans la copie d'essai : en D1, ce sont elles que la
  // porte des mandats protège.
  const d = JSON.parse(donneesDeTest(RACINE));
  const essai = d.annonces.find((a) => a.slug === BIEN_ESSAI.slug);
  essai.photos = BIEN_ESSAI.photos.filter((p) => !p.endsWith("-card.jpg")).map((p) => [p.slice("/images/".length), ""]);
  essai.en.photos = essai.photos.map(([, l]) => l);
  essai.carte = BIEN_ESSAI.photos.find((p) => p.endsWith("-card.jpg")).slice("/images/".length);
  await chargerD1(ANNONCES_D1, { [CHEMIN_DONNEES]: JSON.stringify(d, null, 2) + "\n" }, SITES);
}
const RENDU = RENDU_D1 ? { RENDU: "d1", ANNONCES: ANNONCES_D1 } : {};
fs.writeFileSync(path.join(SITE, "_worker.js"), avecSiteRendu(fs.readFileSync(path.join(SITE, "_worker.js"), "utf8"), "geneve"));
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { oublierAcces } = await import(pathToFileURL(path.join(SITE, "gestion", "acces.mjs")));
const { oublierCaches } = await import(pathToFileURL(path.join(SITE, "gestion", "cadenas.mjs")));
const { fauxGithub, fauxR2 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const SITE_CH = "https://fspgeneva.com";
const GESTION = "https://gestion.fourseasonsproperties.ch";
const MDP_COMPTE = "mot-de-passe-de-test";
const MDP_CADENAS = "cadenas-de-test";
const HASH = await fabriquerHash(MDP_COMPTE);
const CLE_ALIX = "k".repeat(40);
const COMPTES = [
  { courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: HASH },
  { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch", role: "courtier", hash: HASH },
];
const R2 = fauxR2();
const ACCUEIL = (slugs) => "<html><body><main class=\"mb-page\"><div class=\"mb-grille\">"
  + slugs.map((s) => `<a class="mb-carte" href="property/${s}" data-ordre="0"><h2>${s}</h2></a>`).join("") + "</div></main></body></html>";

function env(extra = {}) {
  return {
    GESTION_COMPTES: JSON.stringify(COMPTES),
    GESTION_SECRET: "s".repeat(40),
    GESTION_GITHUB_TOKEN: "jeton",
    GESTION_ALIX_CLE: CLE_ALIX,
    GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch",
    MYPROPERTIES_ACCES: "preversion",
    PHOTOS: R2,
    ...RENDU,
    ...extra,
    ASSETS: { fetch: assets },
  };
}

let accueil = [];
function assets(requete) {
  const chemin = new URL(requete.url).pathname;
  if (chemin === "/" || chemin === "/en/") return new Response(ACCUEIL(accueil), { headers: { "Content-Type": "text/html; charset=utf-8" } });
  if (chemin === "/404.html" || chemin === "/en/404.html") return new Response("<p>404</p>", { headers: { "Content-Type": "text/html" } });
  if (chemin === "/cadenas/cartes.json") return new Response(JSON.stringify({ fr: { x: "<a class=\"mb-carte\"></a>" }, en: {} }), { headers: { "Content-Type": "application/json" } });
  if (chemin.startsWith("/property/") || chemin.startsWith("/en/property/")) return new Response("FICHE " + chemin, { headers: { "Content-Type": "text/html" } });
  return new Response("absent", { status: 404 });
}

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

const biscuit = (r) => (r.headers.get("Set-Cookie") || "").split(";")[0];
const joindre = (...cookies) => cookies.filter(Boolean).join("; ");

async function appelSite(base, w, e, chemin, { methode = "GET", cookie = "", corps, origine, ip } = {}) {
  const r = await w.fetch(new Request(base + chemin, {
    method: methode,
    headers: { ...(corps ? { "Content-Type": "application/json" } : {}), ...(cookie ? { Cookie: cookie } : {}), ...(origine ? { Origin: origine } : {}),
      ...(ip ? { "CF-Connecting-IP": ip } : {}) },
    body: corps ? JSON.stringify(corps) : undefined,
  }), e);
  return { r, status: r.status, corps: await r.clone().json().catch(() => null), texte: await r.text() };
}
const site = (chemin, o) => appelSite(SITE_CH, worker, env(), chemin, o);

async function gestion(chemin, { methode = "GET", corps, entetes = {} } = {}) {
  const r = await worker.fetch(new Request(GESTION + chemin, {
    method: methode, headers: { "Content-Type": "application/json", ...entetes }, body: corps ? JSON.stringify(corps) : undefined,
  }), env());
  return { status: r.status, corps: await r.json().catch(() => null) };
}
async function connecter(email) {
  const r = await worker.fetch(new Request(GESTION + "/gestion/connexion", { method: "POST", body: new URLSearchParams({ email, pass: MDP_COMPTE }) }), env());
  return { Cookie: biscuit(r), Origin: GESTION };
}

const gh = fauxGithub(RACINE);
const donnees = gh.donnees();
const PUBLIC = donnees.annonces.find((a) => a.localite_slug === "cologny" && !a.prive && a.photos?.length).slug;
const AUTRE = donnees.annonces.find((a) => a.localite_slug === "marbella" && !a.prive && a.photos?.length).slug;
const HORS_MARCHE = donnees.annonces.find((a) => a.prive).slug;
accueil = [PUBLIC, AUTRE];
// Une autre carte de l'accueil de Genève, qui reste : AUTRE dans l'accueil d'essai ; avec RENDU=d1, la grille de D1
// n'a que les biens de Genève (AUTRE est à Marbella), une autre carte de Cologny.
const VOISIN = RENDU_D1 ? donnees.annonces.find((a) => a.localite_slug === "cologny" && a.slug !== PUBLIC && !a.prive && a.photos?.length).slug : AUTRE;

// ── La porte du site d'abord ───────────────────────────────────
console.log("\nla porte et la session");
cas("sans le mot de passe du site, le cadenas du .ch ne répond pas", (await site("/__cadenas")).status === 401);
const porte = biscuit((await worker.fetch(new Request(SITE_CH + "/__acces", { method: "POST", body: new URLSearchParams({ pass: "preversion", path: "/" }) }), env())));
const visiteur = await site("/__cadenas", { cookie: porte });
cas("un visiteur admis n'a pas de session", visiteur.status === 200 && visiteur.corps.session === false && !visiteur.texte.includes("cartes"));
cas("cadenas sans session : verrouiller est refusé", (await site("/__cadenas", { methode: "POST", cookie: porte, corps: { slug: PUBLIC, verrouille: true } })).status === 401);
cas("…et la donnée n'a pas bougé", gh.commits.length === 0);
cas("sans mot de passe fixé dans la gestion, le cadenas reste fermé",
  (await site("/__cadenas", { methode: "POST", cookie: porte, corps: { motDePasse: "nimporte-quoi" } })).status === 503);

// ── Le mot de passe, dans la gestion ───────────────────────────
console.log("\nle mot de passe, dans la gestion");
const greg = await connecter("gl@fourseasonsgroup.ch");
const lea = await connecter("lea@fourseasonsproperties.ch");
cas("un courtier ne le change pas", (await gestion("/api/gestion/acces/cadenas", { methode: "PUT", entetes: lea, corps: { motDePasse: MDP_CADENAS } })).status === 403);
cas("Alix ne le change pas", (await gestion("/api/gestion/acces/cadenas", { methode: "PUT", entetes: { Authorization: `Bearer ${CLE_ALIX}`, "X-Gestion-Compte": "gl@fourseasonsgroup.ch" }, corps: { motDePasse: MDP_CADENAS } })).status === 403);
cas("trop court, refusé", (await gestion("/api/gestion/acces/cadenas", { methode: "PUT", entetes: greg, corps: { motDePasse: "abc" } })).status === 400);
cas("Greg le fixe", (await gestion("/api/gestion/acces/cadenas", { methode: "PUT", entetes: greg, corps: { motDePasse: MDP_CADENAS } })).status === 200);
const lu = await gestion("/api/gestion/acces", { entetes: greg });
cas("il le relit dans Réglages ; un courtier non", lu.corps.cadenas === MDP_CADENAS && (await gestion("/api/gestion/acces", { entetes: lea })).corps.cadenas === null);
cas("rangé chiffré dans R2", !new TextDecoder().decode(R2.objets.get("acces/mots-de-passe.json").octets).includes(MDP_CADENAS));

// ── Les essais ─────────────────────────────────────────────────
console.log("\nles essais");
const INCONNU = "203.0.113.1";
const essai = (ip, motDePasse) => site("/__cadenas", { methode: "POST", cookie: porte, ip, corps: { motDePasse } });
const mauvais = await essai(INCONNU, "mauvais-mot");
cas("mauvais mot de passe : 401, pas de cookie", mauvais.status === 401 && !mauvais.r.headers.get("Set-Cookie"));
for (let i = 0; i < 9; i++) await essai(INCONNU, "mauvais-" + i);
cas("dix mauvais d'affilée ferment le cadenas pour cette adresse, même au bon mot de passe", (await essai(INCONNU, MDP_CADENAS)).status === 429);
cas("un inconnu ne bloque pas Greg : une autre adresse entre", (await essai("203.0.113.2", MDP_CADENAS)).status === 200);
const forge = await gestion("/api/gestion/cadenas/entrer", { methode: "POST", corps: { motDePasse: MDP_CADENAS },
  entetes: { "CF-Connecting-IP": INCONNU, "X-Cadenas-Visiteur": "eyJrIjoidmlzaXRldXIiLCJpcCI6IjEuMi4zLjQifQ.faux" } });
cas("un en-tête de relais forgé ne change pas d'adresse", forge.status === 429);
for (let i = 0; i < 40; i++) await essai(`198.51.100.${i}`, "mauvais-" + i);
cas("cinquante échecs, toutes adresses confondues, ferment pour tout le monde", (await essai("192.0.2.9", MDP_CADENAS)).status === 429);
cas("les adresses ne sont gardées que hachées", !new TextDecoder().decode(R2.objets.get("acces/cadenas-essais.json").octets).includes("203.0.113"));
R2.objets.delete("acces/cadenas-essais.json"); // un quart d'heure plus tard

const entree = await site("/__cadenas", { methode: "POST", cookie: porte, corps: { motDePasse: MDP_CADENAS } });
const cookieEntier = entree.r.headers.get("Set-Cookie") || "";
const session = biscuit(entree.r);
cas("bon mot de passe : session ouverte", entree.status === 200 && entree.corps.session === true && Array.isArray(entree.corps.verrouilles));
cas("cookie httpOnly, sans durée (fermeture du navigateur), sans le mot de passe",
  /HttpOnly/.test(cookieEntier) && /Secure/.test(cookieEntier) && /SameSite=Strict/.test(cookieEntier) && !/Max-Age|Expires/i.test(cookieEntier)
  && !cookieEntier.includes(MDP_CADENAS) && !entree.texte.includes(MDP_CADENAS) && !entree.texte.includes("jeton"));
const greg2 = joindre(porte, session);
cas("la session ne donne plus les cartes des biens masqués (on ne déverrouille pas sur le site)", (await site("/__cadenas", { cookie: greg2 })).corps.cartes === undefined);
cas("une autre origine est refusée", (await site("/__cadenas", { methode: "POST", cookie: greg2, origine: "https://ailleurs.example", corps: { slug: PUBLIC, verrouille: true } })).status === 403);

// ── Verrouiller ────────────────────────────────────────────────
console.log("\nverrouiller, déverrouiller");
const ferme = await site("/__cadenas", { methode: "POST", cookie: greg2, corps: { slug: PUBLIC, verrouille: true } });
cas("Greg verrouille sans retaper le mot de passe", ferme.status === 200 && ferme.corps.verrouille === true);
cas("c'est un masquage : un commit, l'annonce passe dans « masquees »",
  gh.commits.length === 1 && gh.donnees().masquees?.some((a) => a.slug === PUBLIC) && !gh.donnees().annonces.some((a) => a.slug === PUBLIC));
cas("la liste des biens cachés est dans R2", JSON.parse(new TextDecoder().decode(R2.objets.get("acces/caches.json").octets)).slugs.includes(PUBLIC));
const vueVisiteur = await site("/", { cookie: porte });
cas("bien caché absent pour un visiteur : plus de carte, les autres restent",
  !vueVisiteur.texte.includes(`property/${PUBLIC}"`) && vueVisiteur.texte.includes(`property/${VOISIN}"`));
cas("…ni de fiche, en français comme en anglais",
  (await site(`/property/${PUBLIC}`, { cookie: porte })).status === 404 && (await site(`/en/property/${PUBLIC}`, { cookie: porte })).status === 404);
cas("la gestion le voit masqué", (await gestion(`/api/gestion/annonces/${PUBLIC}`, { entetes: greg })).corps.annonce.masquee === true);
cas("l'état de Greg le compte parmi les verrouillés", (await site("/__cadenas", { cookie: greg2 })).corps.verrouilles.includes(PUBLIC));
cas("le fichier des cartes cachées ne se sert jamais tel quel", (await site("/cadenas/cartes.json", { cookie: greg2 })).status === 404);
// Greg, 16.11.2026 : verrouiller sur le site, déverrouiller seulement dans la gestion.
const avantRefus = gh.commits.length;
const refuse = await site("/__cadenas", { methode: "POST", cookie: greg2, corps: { slug: PUBLIC, verrouille: false } });
cas("le site ne déverrouille plus : refusé, rien ne change",
  refuse.status === 403 && /gestion/.test(refuse.corps.erreur || "") && gh.commits.length === avantRefus && gh.donnees().masquees?.some((a) => a.slug === PUBLIC));
await gestion(`/api/gestion/annonces/${PUBLIC}/visibilite`, { methode: "PUT", entetes: greg, corps: { masquee: false } });
cas("déverrouiller dans la gestion : de nouveau affichée, liste vidée",
  gh.donnees().annonces.some((a) => a.slug === PUBLIC) && !gh.donnees().masquees?.some((a) => a.slug === PUBLIC)
  && !JSON.parse(new TextDecoder().decode(R2.objets.get("acces/caches.json").octets)).slugs.includes(PUBLIC));
oublierCaches();
cas("…et la fiche revient", (await site(`/property/${PUBLIC}`, { cookie: porte })).status === 200);

// ── Le hors marché ─────────────────────────────────────────────
console.log("\nle mandat hors marché");
const avant = gh.commits.length;
cas("un mandat hors marché ne se verrouille pas par le cadenas",
  (await site("/__cadenas", { methode: "POST", cookie: greg2, corps: { slug: HORS_MARCHE, verrouille: true } })).status === 403 && gh.commits.length === avant);
await gestion(`/api/gestion/annonces/${HORS_MARCHE}/visibilite`, { methode: "PUT", entetes: greg, corps: { masquee: true } });
cas("masqué dans la gestion, il est aussi dans la liste des biens cachés",
  JSON.parse(new TextDecoder().decode(R2.objets.get("acces/caches.json").octets)).slugs.includes(HORS_MARCHE));
const tente = await site("/__cadenas", { methode: "POST", cookie: greg2, corps: { slug: HORS_MARCHE, verrouille: false } });
const horsMarche = gh.donnees().masquees.find((a) => a.slug === HORS_MARCHE);
cas("hors marché jamais publié : le cadenas refuse de le déverrouiller, il reste masqué et privé",
  tente.status === 403 && !!horsMarche && horsMarche.prive === true && !!horsMarche.cle_acces);
await gestion(`/api/gestion/annonces/${HORS_MARCHE}/visibilite`, { methode: "PUT", entetes: greg, corps: { masquee: false } });
cas("rendu par la gestion, il garde son mot de passe de mandat",
  gh.donnees().annonces.find((a) => a.slug === HORS_MARCHE)?.prive === true);

// ── Un nouveau mot de passe ferme les sessions ──────────────────
console.log("\nle mot de passe change");
await gestion("/api/gestion/acces/cadenas", { methode: "PUT", entetes: greg, corps: { motDePasse: "cadenas-neuf-test" } });
oublierAcces();
const apres = await site("/__cadenas", { cookie: greg2 });
cas("l'ancienne session ne vaut plus, et son cookie s'efface",
  apres.corps.session === false && /mp_cadenas=;/.test(apres.r.headers.get("Set-Cookie") || ""));
cas("ni pour verrouiller", (await site("/__cadenas", { methode: "POST", cookie: greg2, corps: { slug: PUBLIC, verrouille: true } })).status === 401);

// ── Marbella : le relais vers le .ch ───────────────────────────
console.log("\nMarbella, par l'API du .ch");
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "mp-cadenas-"));
fs.mkdirSync(path.join(dossier, "gestion"));
for (const m of fs.readdirSync(path.join(SITE, "gestion")).filter((f) => f.endsWith(".mjs"))) {
  fs.copyFileSync(path.join(SITE, "gestion", m), path.join(dossier, "gestion", m));
}
fs.cpSync(path.join(SITE, "rendu"), path.join(dossier, "rendu"), { recursive: true });
fs.writeFileSync(path.join(dossier, "_worker.js"), avecSiteRendu(fs.readFileSync(path.join(SITE, "_worker.js"), "utf8"), "marbella")
  .replace("const SITE_PUBLIC = false;", "const SITE_PUBLIC = true;")
  .replace("const GESTION_ACTIVE = true;", "const GESTION_ACTIVE = false;"));
const marbella = (await import(pathToFileURL(path.join(dossier, "_worker.js")))).default;
// Ni secret, ni GitHub : seulement R2 et les pages.
const envMarbella = { PHOTOS: R2, ASSETS: { fetch: assets }, ...RENDU };
const fetchGithub = globalThis.fetch;
const relayes = [];
globalThis.fetch = async (cible, options) => {
  const requete = cible instanceof Request ? cible : new Request(cible, options);
  if (new URL(requete.url).hostname === "gestion.fourseasonsproperties.ch") {
    relayes.push(new URL(requete.url).pathname);
    return worker.fetch(requete, env());
  }
  return fetchGithub(cible, options);
};
const SITE_MB = "https://fspmarbella.com";
const mb = (chemin, o) => appelSite(SITE_MB, marbella, envMarbella, chemin, o);
cas("sans session, Marbella refuse aussi", (await mb("/__cadenas", { methode: "POST", corps: { slug: AUTRE, verrouille: true } })).status === 401);
cas("mauvais mot de passe, relayé au .ch", (await mb("/__cadenas", { methode: "POST", corps: { motDePasse: "pas-le-bon" } })).status === 401 && relayes.includes("/api/gestion/cadenas/entrer"));
const entreeMb = await mb("/__cadenas", { methode: "POST", corps: { motDePasse: "cadenas-neuf-test" } });
const sessionMb = biscuit(entreeMb.r);
cas("le bon ouvre la session sur fspmarbella.com", entreeMb.status === 200 && /^mp_cadenas=.+/.test(sessionMb));
const fermeMb = await mb("/__cadenas", { methode: "POST", cookie: sessionMb, corps: { slug: AUTRE, verrouille: true } });
cas("Greg verrouille un bien de Marbella", fermeMb.status === 200 && gh.donnees().masquees?.some((a) => a.slug === AUTRE));
oublierCaches();
const visiteurMb = await mb("/");
cas("le visiteur de Marbella ne le voit plus", !visiteurMb.texte.includes(`property/${AUTRE}"`) && (await mb(`/property/${AUTRE}`)).status === 404);
cas("un jeton forgé ne passe pas", (await mb("/__cadenas", { methode: "POST", cookie: "mp_cadenas=eyJrIjoiY2FkZW5hcyJ9.faux", corps: { slug: AUTRE, verrouille: false } })).status === 401);
await gestion(`/api/gestion/annonces/${AUTRE}/visibilite`, { methode: "PUT", entetes: greg, corps: { masquee: false } });

// Le relais joint l'adresse du visiteur, signée avec la clé partagée : chacun compte pour lui.
R2.objets.delete("acces/cadenas-essais.json");
const mbCle = (ip, motDePasse) => appelSite(SITE_MB, marbella, { ...envMarbella, GESTION_ALIX_CLE: CLE_ALIX }, "/__cadenas", { methode: "POST", ip, corps: { motDePasse } });
for (let i = 0; i < 10; i++) await mbCle("203.0.113.7", "mauvais-" + i);
cas("par le relais signé, dix échecs ferment pour ce visiteur seulement",
  (await mbCle("203.0.113.7", "cadenas-neuf-test")).status === 429 && (await mbCle("203.0.113.8", "cadenas-neuf-test")).status === 200);
// Sans la clé, le relais ne peut rien attester : ses clics comptent ensemble, sous le plafond par adresse.
R2.objets.delete("acces/cadenas-essais.json");
const mbSans = (ip, motDePasse) => appelSite(SITE_MB, marbella, envMarbella, "/__cadenas", { methode: "POST", ip, corps: { motDePasse } });
for (let i = 0; i < 10; i++) await mbSans("203.0.113.9", "mauvais-" + i);
cas("sans clé partagée, l'adresse du visiteur n'est pas crue", (await mbSans("203.0.113.10", "cadenas-neuf-test")).status === 429);
R2.objets.delete("acces/cadenas-essais.json");
globalThis.fetch = fetchGithub;

// ── Genève ouvert à tous (Greg, 16.11.2026) : le cadenas répond sans le mot de passe du site ──
console.log("\nGenève ouvert, puis refermé");
cas("Genève ouvert par Greg", (await gestion("/api/gestion/acces/porte/geneve", { methode: "PUT", entetes: greg, corps: { actif: false } })).status === 200);
const ouvertSansCookie = await site("/__cadenas");
cas("ouvert : le cadenas répond sans le mot de passe du site, sans session", ouvertSansCookie.status === 200 && ouvertSansCookie.corps.session === false);
const sessionOuvert = biscuit((await site("/__cadenas", { methode: "POST", corps: { motDePasse: "cadenas-neuf-test" } })).r);
cas("son mot de passe ouvre toujours la session", /^mp_cadenas=.+/.test(sessionOuvert));
cas("un faux mot de passe du cadenas, non", (await site("/__cadenas", { methode: "POST", corps: { motDePasse: "pas-le-bon" } })).status === 401);
const fermeOuvert = await site("/__cadenas", { methode: "POST", cookie: sessionOuvert, corps: { slug: PUBLIC, verrouille: true } });
oublierCaches();
cas("Greg verrouille un bien sur le site ouvert", fermeOuvert.status === 200 && gh.donnees().masquees?.some((a) => a.slug === PUBLIC));
const vueOuvert = await site("/");
cas("le visiteur du site ouvert ne le voit plus, ni sa fiche",
  vueOuvert.status === 200 && !vueOuvert.texte.includes(`property/${PUBLIC}"`) && vueOuvert.texte.includes(`property/${VOISIN}"`)
  && (await site(`/property/${PUBLIC}`)).status === 404);
cas("le mandat hors marché reste fermé (sans mot de passe configuré ici : refusé)", [401, 503].includes((await site(`/property/${HORS_MARCHE}`)).status));
await gestion(`/api/gestion/annonces/${PUBLIC}/visibilite`, { methode: "PUT", entetes: greg, corps: { masquee: false } });
oublierCaches();
await gestion("/api/gestion/acces/porte/geneve", { methode: "PUT", entetes: greg, corps: { actif: true } });
cas("refermé : sans le mot de passe du site, le cadenas ne répond plus", (await site("/__cadenas")).status === 401 && (await site("/")).status === 401);
R2.objets.delete("acces/cadenas-essais.json");

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  console.log(echecs.map((e) => "  - " + e).join("\n"));
  process.exit(1);
}
