// Le verrou des fiches (Greg, 22.11.2026) : gestion/acces.mjs, gestion/actions.mjs et _worker.js.
//
// Ce qui compte : un clic par site (gestion ou Alix) verrouille les fiches de tous ses biens ; les cartes restent
// dans la grille ; chaque fiche, et ses documents, demandent le mot de passe de ce bien, qui n'ouvre que lui ;
// Marbella et Dubaï le vérifient sans connaître aucun mot de passe en clair ; un mandat hors marché garde le sien.
//
// Usage : node tests/verrou.test.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { siteDeTest, fauxGithub, fauxR2 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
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
const { FICHIERS_DES_SITES } = await import(pathToFileURL(path.join(SITE, "gestion", "actions.mjs")));

const SITE_CH = "https://fspgeneva.com";
const GESTION = "https://gestion.fourseasonsproperties.ch";
const MDP_COMPTE = "mot-de-passe-de-test";
const HASH = await fabriquerHash(MDP_COMPTE);
const CLE_ALIX = "k".repeat(40);
const COMPTES = [
  { courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: HASH },
  { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch", role: "courtier", hash: HASH },
];
const R2 = fauxR2();
let accueil = [];
const ACCUEIL = () => "<html><body><main class=\"mb-page\"><div class=\"mb-grille\">"
  + accueil.map((s) => `<a class="mb-carte" href="property/${s}" data-ordre="0"><h2>${s}</h2></a>`).join("") + "</div></main></body></html>";
const PAGE_401 = "<html><body><p class=\"paragraph-large mg-top-small\">intro</p><form><input type=\"hidden\" name=\"path\" value=\"__chemin__\"></form></body></html>";

// Le manifeste des biens (cadenas/biens.json, scripts/myproperties-site-marbella.py) : posé plus bas, d'après la donnée.
let manifeste = null;
function assets(requete) {
  const chemin = new URL(requete.url).pathname;
  const html = (t) => new Response(t, { headers: { "Content-Type": "text/html; charset=utf-8" } });
  if (chemin === "/cadenas/biens.json") return manifeste ? new Response(JSON.stringify(manifeste), { headers: { "Content-Type": "application/json" } }) : new Response("absent", { status: 404 });
  if (chemin === "/" || chemin === "/en/") return html(ACCUEIL());
  if (chemin === "/401.html" || chemin === "/en/401.html") return html(PAGE_401);
  if (chemin === "/404.html" || chemin === "/en/404.html") return html("<p>404</p>");
  if (chemin.startsWith("/property/") || chemin.startsWith("/en/property/")) return html("FICHE " + chemin);
  if (chemin.startsWith("/documents/")) return new Response("%PDF", { headers: { "Content-Type": "application/pdf" } });
  if (chemin.startsWith("/images/")) return new Response("JPEG", { headers: { "Content-Type": "image/jpeg" } });
  if (chemin.startsWith("/videos/")) return new Response("MP4", { headers: { "Content-Type": "video/mp4" } });
  return new Response("absent", { status: 404 });
}
const env = () => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton",
  GESTION_ALIX_CLE: CLE_ALIX, GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch", MYPROPERTIES_ACCES: "preversion",
  PHOTOS: R2, ASSETS: { fetch: assets }, ...RENDU,
});

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}
// La fiche elle-même, et non la page du mot de passe : « FICHE <chemin> » des pages d'essai ; avec RENDU=d1, la fiche
// fabriquée depuis D1, qui porte son adresse canonique.
const ficheServie = (r, slug) => (RENDU_D1 ? r.status === 200 && r.texte.includes(`/property/${slug}" rel="canonical"`) : r.texte.startsWith("FICHE"));
const biscuit = (r) => (r.headers.get("Set-Cookie") || "").split(";")[0];

async function appel(base, w, e, chemin, { methode = "GET", cookie = "", formulaire } = {}) {
  const r = await w.fetch(new Request(base + chemin, {
    method: methode, headers: cookie ? { Cookie: cookie } : {}, body: formulaire ? new URLSearchParams(formulaire) : undefined,
  }), e);
  return { r, status: r.status, texte: await r.text() };
}
const site = (chemin, o) => appel(SITE_CH, worker, env(), chemin, o);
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
const geneve = donnees.annonces.filter((a) => !["marbella", "dubai"].includes(a.localite_slug) && !a.prive && a.photos?.length);
const [UN, DEUX] = geneve.map((a) => a.slug);
const MB = donnees.annonces.find((a) => a.localite_slug === "marbella" && !a.prive && a.photos?.length).slug;
const HORS_MARCHE = donnees.annonces.find((a) => a.prive)?.slug;
accueil = [UN, DEUX];
// Comme la construction : chaque photo, vidéo et document des biens du site, sous leur vrai nom.
{
  const table = (cle) => Object.fromEntries(geneve.flatMap((a) => (a[cle] || []).map(([f]) => [f, [a.slug]])));
  manifeste = { cartes: Object.fromEntries(geneve.map((a) => [a.slug, a.carte || a.photos[0][0]])), photos: table("photos"), videos: table("videos"), documents: table("documents") };
}
const PHOTO_UN = geneve[0].photos[0][0], PHOTO_DEUX = geneve[1].photos[0][0];
// Un document comme la gestion les nomme (gestion/annonces.mjs, nomDocument) : « <slug>-<nom>-<4 signes>.pdf ».
const DOC_UN = `${UN}-plan-du-rez-ab12.pdf`;
const greg = await connecter("gl@fourseasonsgroup.ch");
const lea = await connecter("lea@fourseasonsproperties.ch");
const alix = { Authorization: `Bearer ${CLE_ALIX}`, "X-Gestion-Compte": "gl@fourseasonsgroup.ch" };

// Genève ouvert à tous, pour voir le verrou seul.
await gestion("/api/gestion/acces/porte/geneve", { methode: "PUT", entetes: greg, corps: { actif: false } });

console.log("\navant le verrou");
cas("la fiche s'ouvre sans rien", (await site(`/property/${UN}`)).status === 200);

console.log("\nverrouiller Genève");
cas("un courtier ne verrouille pas un site", (await gestion("/api/gestion/acces/verrou/geneve", { methode: "PUT", entetes: lea, corps: { actif: true } })).status === 403);
cas("site inconnu : 404", (await gestion("/api/gestion/acces/verrou/paris", { methode: "PUT", entetes: greg, corps: { actif: true } })).status === 404);
const clic = await gestion("/api/gestion/acces/verrou/geneve", { methode: "PUT", entetes: greg, corps: { actif: true } });
oublierAcces();
cas("un clic de Greg verrouille Genève", clic.status === 200 && clic.corps.actif === true && clic.corps.biens > 1);
cas("aucun commit : la donnée ne bouge pas", gh.commits.length === 0);
const lu = (await gestion("/api/gestion/acces", { entetes: greg })).corps;
const MDP_UN = lu.cles[UN], MDP_DEUX = lu.cles[DEUX];
cas("chaque bien a son mot de passe, différent", !!MDP_UN && !!MDP_DEUX && MDP_UN !== MDP_DEUX && lu.verrous.geneve === true);
cas("un bien de Marbella n'en reçoit pas", !lu.cles[MB]);
cas("le mandat hors marché n'en reçoit pas", !HORS_MARCHE || !lu.cles[HORS_MARCHE]);
const objet = new TextDecoder().decode(R2.objets.get("acces/verrou-geneve.json").octets);
cas("l'objet du verrou ne porte que des empreintes", !objet.includes(MDP_UN) && JSON.parse(objet).biens[UN].length === 64);
cas("Alix lit le mot de passe d'un bien pour l'envoyer",
  (await gestion(`/api/gestion/annonces/${UN}/acces`, { entetes: alix })).corps.verrou?.motDePasse === MDP_UN);

console.log("\nce que voit le visiteur");
const grille = await site("/");
cas("les cartes restent dans la grille, marquée verrouillée",
  grille.status === 200 && grille.texte.includes(`property/${UN}"`) && grille.texte.includes(`property/${DEUX}"`) && grille.texte.includes("data-verrou"));
const fermee = await site(`/property/${UN}`);
cas("la fiche demande le mot de passe du bien", fermee.status === 401 && fermee.texte.includes("Ce bien est réservé") && !fermee.texte.includes("FICHE"));
cas("en anglais aussi", (await site(`/en/property/${UN}`)).texte.includes("This property is reserved"));
cas("ses documents aussi, sous le nom que leur donne la gestion", (await site(`/documents/${DOC_UN}`)).status === 401);
const docReel = geneve.flatMap((a) => (a.documents || []).map(([f]) => [a.slug, f]))[0];
cas("un document de la donnée, par le manifeste", !docReel || (await site(`/documents/${docReel[1]}`)).status === 401);
const faux = await site("/__acces", { methode: "POST", formulaire: { pass: MDP_DEUX, path: `/property/${UN}` } });
cas("le mot de passe d'un autre bien ne l'ouvre pas", faux.status === 401 && !faux.r.headers.get("Set-Cookie"));
const bon = await site("/__acces", { methode: "POST", formulaire: { pass: MDP_UN, path: `/property/${UN}` } });
const cookie = biscuit(bon.r);
cas("le sien l'ouvre : un cookie pour ce bien seulement", bon.status === 303 && cookie.startsWith(`mp_bien_${UN}=`) && !cookie.includes(MDP_UN));
cas("la fiche s'ouvre, en français comme en anglais",
  ficheServie(await site(`/property/${UN}`, { cookie }), UN) && ficheServie(await site(`/en/property/${UN}`, { cookie }), UN));
cas("…et ses documents", (await site(`/documents/${DOC_UN}`, { cookie })).status === 200);
cas("pas ceux d'un autre bien", (await site(`/documents/${DEUX}-plan-cd34.pdf`, { cookie })).status === 401);
cas("l'autre bien reste fermé", (await site(`/property/${DEUX}`, { cookie })).status === 401);
cas("la grille sait quels biens ce visiteur a ouverts, et jusqu'à quand", new RegExp(`data-ouverts="${UN}:\\d+"`).test((await site("/", { cookie })).texte));
cas("le cookie ne dure que cinq minutes", /Max-Age=(29\d|300);/.test(bon.r.headers.get("Set-Cookie") || ""));
cas("la fiche ouverte se recharge d'elle-même à la fin de la visite", /setTimeout\(function\(\)\{location\.reload\(\);\},\d+\)/.test((await site(`/property/${UN}`, { cookie })).texte));
// Un mot de passe sert une fois (Greg, 22.11.2026, vocal de 22:29).
const resservi = await site("/__acces", { methode: "POST", formulaire: { pass: MDP_UN, path: `/property/${UN}` } });
cas("le même mot de passe ne rouvre pas le bien une seconde fois", resservi.status === 401 && !resservi.r.headers.get("Set-Cookie"));
oublierAcces();
const NEUF_UN = (await gestion("/api/gestion/acces", { entetes: greg })).corps.cles[UN];
cas("la gestion en donne un neuf, et le neuf ouvre le bien", NEUF_UN && NEUF_UN !== MDP_UN
  && biscuit((await site("/__acces", { methode: "POST", formulaire: { pass: NEUF_UN, path: `/property/${UN}` } })).r).startsWith(`mp_bien_${UN}=`));
oublierAcces();
// Le champ posé sur la carte (Greg, 22.11.2026, second vocal) : une réponse JSON, le visiteur reste sur la grille.
const enJson = (pass) => worker.fetch(new Request(SITE_CH + "/__acces", { method: "POST", headers: { Accept: "application/json" },
  body: new URLSearchParams({ pass, path: `/property/${DEUX}` }) }), env());
const fauxJson = await enJson(MDP_UN);
cas("sur la carte, un mauvais mot de passe : 401 en JSON, pas de cookie", fauxJson.status === 401 && (await fauxJson.json()).erreur && !fauxJson.headers.get("Set-Cookie"));
const bonJson = await enJson(MDP_DEUX);
cas("sur la carte, le bon : 200 en JSON et le cookie du bien", bonJson.status === 200 && (await bonJson.json()).ok === true
  && (bonJson.headers.get("Set-Cookie") || "").startsWith(`mp_bien_${DEUX}=`));

console.log("\nGenève fermé par sa porte");
await gestion("/api/gestion/acces/porte/geneve", { methode: "PUT", entetes: greg, corps: { actif: true } });
oublierAcces();
cas("sans rien, la grille demande le mot de passe du site", (await site("/")).status === 401);
cas("la fiche ouverte passe avant la porte, comme un mandat hors marché", ficheServie(await site(`/property/${UN}`, { cookie }), UN));
cas("ses photos aussi", (await site(`/images/${PHOTO_UN}`, { cookie })).status === 200);
cas("sans cookie, une photo reste derrière la porte", (await site(`/images/${PHOTO_UN}`)).status === 401);
cas("ses vidéos aussi", (await site(`/videos/${UN}-video-1a2b3c.mp4`, { cookie })).status === 200);
cas("sans cookie, une vidéo reste derrière la porte", (await site(`/videos/${UN}-video-1a2b3c.mp4`)).status === 401);
// Sa fiche ne montre que ses photos : celles des autres biens restent derrière la porte (sans cookie mp_personne,
// une personne à liste n'ouvre pas ainsi les photos de ses biens bloqués).
cas("pas les photos d'un autre bien", (await site(`/images/${PHOTO_DEUX}`, { cookie })).status === 401);
cas("ni ses vidéos, ni une photo que rien ne rattache", (await site(`/videos/${DEUX}.mp4`, { cookie })).status === 401
  && (await site("/images/une-photo.jpg", { cookie })).status === 401);
cas("les fichiers communs du site, oui", (await site(`/images/${FICHIERS_DES_SITES[0]}`, { cookie })).status === 200);
const demande = (c, chemin) => worker.fetch(new Request(SITE_CH + "/api/demande", { method: "POST", headers: { Accept: "application/json", ...(c ? { Cookie: c } : {}) },
  body: new URLSearchParams({ Nom: "Jeanne Martin", Email: "jeanne@exemple.ch", Telephone: "+41 22 000 00 00", chemin, langue: "fr" }) }), env());
cas("depuis la fiche ouverte, la demande d'information passe", (await demande(cookie, `/property/${UN}`)).status === 201);
cas("pas depuis une autre fiche, ni sans cookie", (await demande(cookie, `/property/${DEUX}`)).status === 403 && (await demande("", `/property/${UN}`)).status === 403);
await gestion("/api/gestion/acces/porte/geneve", { methode: "PUT", entetes: greg, corps: { actif: false } });

console.log("\nla fin de la visite, et le cadenas qui referme");
const fermer = await worker.fetch(new Request(SITE_CH + "/__fermer-bien", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug: UN }) }), env());
cas("un clic sur le cadenas ouvert efface le cookie du bien", fermer.status === 204 && (fermer.headers.get("Set-Cookie") || "").startsWith(`mp_bien_${UN}=; Path=/; Max-Age=0`));
const objetVerrou = JSON.parse(new TextDecoder().decode(R2.objets.get("acces/verrou-geneve.json").octets));
objetVerrou.ouverts[UN] = objetVerrou.ouverts[UN].map((o) => ({ ...o, fin: Math.floor(Date.now() / 1000) - 1 }));
await R2.put("acces/verrou-geneve.json", new TextEncoder().encode(JSON.stringify(objetVerrou)));
oublierAcces();
cas("passé cinq minutes, la fiche redemande un mot de passe", (await site(`/property/${UN}`, { cookie })).status === 401);

console.log("\nchanger le mot de passe d'un bien");
cas("un courtier ne change pas celui d'un bien qui n'est pas le sien",
  [403, 404].includes((await gestion(`/api/gestion/annonces/${UN}/cle`, { methode: "PUT", entetes: lea, corps: { motDePasse: "Autre-1234" } })).status)
  || donnees.annonces.find((a) => a.slug === UN).courtier === "lea-frossard");
cas("trop court, refusé", (await gestion(`/api/gestion/annonces/${UN}/cle`, { methode: "PUT", entetes: greg, corps: { motDePasse: "abc" } })).status === 400);
oublierAcces();
const ACTUEL_UN = (await gestion("/api/gestion/acces", { entetes: greg })).corps.cles[UN];
const enCours = biscuit((await site("/__acces", { methode: "POST", formulaire: { pass: ACTUEL_UN, path: `/property/${UN}` } })).r);
cas("Greg le change", (await gestion(`/api/gestion/annonces/${UN}/cle`, { methode: "PUT", entetes: greg, corps: { motDePasse: "Nouveau-1234" } })).status === 200);
oublierAcces();
cas("une visite en cours dure jusqu'à sa fin, même si le mot de passe change", (await site(`/property/${UN}`, { cookie: enCours })).status === 200);
cas("le nouveau, si", biscuit((await site("/__acces", { methode: "POST", formulaire: { pass: "Nouveau-1234", path: `/property/${UN}` } })).r).startsWith(`mp_bien_${UN}=`));
if (HORS_MARCHE) cas("un mandat hors marché garde le sien", (await gestion(`/api/gestion/annonces/${HORS_MARCHE}/cle`, { methode: "PUT", entetes: greg, corps: { motDePasse: "Nouveau-1234" } })).status === 403);

console.log("\nMarbella, sans aucun mot de passe en clair");
const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "mp-verrou-"));
fs.mkdirSync(path.join(dossier, "gestion"));
for (const m of fs.readdirSync(path.join(SITE, "gestion")).filter((f) => f.endsWith(".mjs"))) {
  fs.copyFileSync(path.join(SITE, "gestion", m), path.join(dossier, "gestion", m));
}
fs.cpSync(path.join(SITE, "rendu"), path.join(dossier, "rendu"), { recursive: true });
fs.writeFileSync(path.join(dossier, "_worker.js"), avecSiteRendu(fs.readFileSync(path.join(SITE, "_worker.js"), "utf8"), "marbella")
  .replace("const SITE_PUBLIC = false;", "const SITE_PUBLIC = true;")
  .replace("const GESTION_ACTIVE = true;", "const GESTION_ACTIVE = false;")
  .replace('const PORTE_SITE = "";', 'const PORTE_SITE = "marbella";'));
const marbella = (await import(pathToFileURL(path.join(dossier, "_worker.js")))).default;
const envMb = { PHOTOS: R2, ASSETS: { fetch: assets }, ...RENDU };
const mb = (chemin, o) => appel("https://fspmarbella.com", marbella, envMb, chemin, o);
cas("Marbella libre tant que Greg ne l'a pas verrouillé", (await mb(`/property/${MB}`)).status === 200);
cas("Alix verrouille Marbella d'un clic", (await gestion("/api/gestion/acces/verrou/marbella", { methode: "PUT", entetes: alix, corps: { actif: true } })).status === 200);
oublierAcces();
// Le worker de Marbella garde ce qu'il a lu dix secondes, comme en ligne.
(await import(pathToFileURL(path.join(dossier, "gestion", "acces.mjs")))).oublierAcces();
const MDP_MB = (await gestion(`/api/gestion/annonces/${MB}/acces`, { entetes: alix })).corps.verrou.motDePasse;
cas("la fiche de Marbella demande son mot de passe", (await mb(`/property/${MB}`)).status === 401);
const cookieMb = biscuit((await mb("/__acces", { methode: "POST", formulaire: { pass: MDP_MB, path: `/property/${MB}` } })).r);
cas("le bon l'ouvre, vérifié par son empreinte", ficheServie(await mb(`/property/${MB}`, { cookie: cookieMb }), MB));
cas("Genève reste verrouillé à part", (await site(`/property/${DEUX}`)).status === 401);

console.log("\ndéverrouiller");
cas("un clic rend les fiches de Genève libres", (await gestion("/api/gestion/acces/verrou/geneve", { methode: "PUT", entetes: greg, corps: { actif: false } })).status === 200);
oublierAcces();
cas("la fiche s'ouvre sans rien, la grille n'est plus marquée", (await site(`/property/${DEUX}`)).status === 200 && !(await site("/")).texte.includes("data-verrou"));
const relu = (await gestion("/api/gestion/acces", { entetes: greg })).corps;
cas("un mot de passe qui a servi est remplacé ; le site est libre", !!relu.cles[DEUX] && relu.cles[DEUX] !== MDP_DEUX && relu.verrous.geneve === false);

console.log("\ntrop d'essais");
await gestion("/api/gestion/acces/verrou/geneve", { methode: "PUT", entetes: greg, corps: { actif: true } });
oublierAcces();
const MDP_UN_ICI = (await gestion("/api/gestion/acces", { entetes: greg })).corps.cles[UN];
const essai = (ip, pass, json = false) => worker.fetch(new Request(SITE_CH + "/__acces", { method: "POST",
  headers: { "CF-Connecting-IP": ip, ...(json ? { Accept: "application/json" } : {}) }, body: new URLSearchParams({ pass, path: `/property/${UN}` }) }), env());
for (let i = 0; i < 10; i++) await essai("198.51.100.7", "Faux-" + i);
const bloque = await essai("198.51.100.7", MDP_UN_ICI);
cas("dix mauvais mots de passe ferment les biens à cette adresse, même au bon", bloque.status === 429 && !bloque.headers.get("Set-Cookie"));
cas("sur la carte aussi : 429 en JSON", (await essai("198.51.100.7", MDP_UN_ICI, true)).status === 429);
cas("une autre adresse entre toujours", (await essai("198.51.100.8", MDP_UN_ICI)).status === 303);
cas("les adresses ne sont gardées que hachées", !new TextDecoder().decode(R2.objets.get("acces/biens-essais.json").octets).includes("198.51"));
await gestion("/api/gestion/acces/verrou/geneve", { methode: "PUT", entetes: greg, corps: { actif: false } });
await gestion("/api/gestion/acces/porte/geneve", { methode: "PUT", entetes: greg, corps: { actif: true } });
oublierAcces();
const duSite = await essai("198.51.100.7", "preversion");
cas("bloquée pour les biens, cette adresse entre encore le mot de passe du site depuis une fiche", duSite.status === 303 && (duSite.headers.get("Set-Cookie") || "").startsWith("mp_acces="));
await gestion("/api/gestion/acces/porte/geneve", { methode: "PUT", entetes: greg, corps: { actif: false } });
oublierAcces();
R2.objets.delete("acces/biens-essais.json");

console.log("\nun bien renommé (le château de Satigny)");
const { RENOMMES, reprendreAnciens, slugActuel } = await import(pathToFileURL(path.join(SITE, "gestion", "renommes.mjs")));
const [ANCIEN, NOUVEAU] = Object.entries(RENOMMES)[0];
const renvoi = await site(`/property/${ANCIEN}`);
cas("l'ancienne adresse de la fiche renvoie à la nouvelle", renvoi.status === 301 && renvoi.r.headers.get("Location") === `/property/${NOUVEAU}`);
const renvoiEn = await site(`/en/property/${ANCIEN}.html`);
cas("…en anglais aussi", renvoiEn.status === 301 && renvoiEn.r.headers.get("Location") === `/en/property/${NOUVEAU}`);
cas("le privé, les mots de passe et les envois suivent le nouveau slug",
  JSON.stringify(reprendreAnciens({ [ANCIEN]: 1, autre: 2 })) === JSON.stringify({ autre: 2, [NOUVEAU]: 1 })
  && reprendreAnciens({ [ANCIEN]: 1, [NOUVEAU]: 3 })[NOUVEAU] === 3 && slugActuel(ANCIEN) === NOUVEAU && slugActuel("x") === "x");
cas("l'API répond sous l'ancien slug (Alix, une gestion restée ouverte)", (await gestion(`/api/gestion/annonces/${ANCIEN}/acces`, { entetes: alix })).status === 200);
await gestion("/api/gestion/acces/verrou/geneve", { methode: "PUT", entetes: greg, corps: { actif: true } });
oublierAcces();
const MDP_CHATEAU = (await gestion(`/api/gestion/annonces/${NOUVEAU}/acces`, { entetes: alix })).corps.verrou.motDePasse;
const { empreinte } = await import(pathToFileURL(path.join(SITE, "gestion", "acces.mjs")));
// Un client ouvre la fiche ; son cookie porte l'ancien nom (ouvert avant le renommage).
const ouvertChateau = biscuit((await site("/__acces", { methode: "POST", formulaire: { pass: MDP_CHATEAU, path: `/property/${NOUVEAU}` } })).r);
const vieuxCookie = ouvertChateau.replace(`mp_bien_${NOUVEAU}=`, `mp_bien_${ANCIEN}=`);
cas("un client qui avait ouvert la fiche sous l'ancien nom l'ouvre encore", (await site(`/property/${NOUVEAU}`, { cookie: vieuxCookie })).status === 200
  && (await site("/", { cookie: vieuxCookie })).texte.includes(`data-ouverts="${NOUVEAU}:`));
await gestion("/api/gestion/acces/verrou/geneve", { methode: "PUT", entetes: greg, corps: { actif: false } });
oublierAcces();
cas("le nouveau slug existe dans la donnée, l'ancien plus", donnees.annonces.some((a) => a.slug === NOUVEAU) && !JSON.stringify(donnees).toLowerCase().includes("choully"));

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  console.log(echecs.map((e) => "  - " + e).join("\n"));
  process.exit(1);
}
