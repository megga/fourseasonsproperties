// Garde-fou de la passerelle mot de passe des biens off-market.
//
// _worker.js est la seule chose qui empêche une fiche « diffusion interdite »
// d'être servie publiquement : une régression y est silencieuse — la page
// s'affiche, tout va bien, sauf que n'importe qui la voit. D'où ces cas.
//
// Le site étant bilingue, une fiche a deux URL : /property/… et
// /en/property/…. Elles désignent le même bien, et le worker doit fermer les
// deux — publier la version anglaise en accès libre annulerait la protection
// entière.
//
// Le site entier est par ailleurs en préversion privée, derrière un second mot
// de passe. Les deux portes sont indépendantes, et c'est le cœur de l'affaire :
// le mot de passe de la préversion n'ouvre aucun mandat confidentiel, et le
// prospect à qui l'on a communiqué celui d'un mandat n'a pas besoin de l'autre.
//
// Le dernier bloc est le plus important : avec plusieurs mandats confidentiels,
// ouvrir l'un ne doit jamais ouvrir les autres. Il s'exécute sur une copie du
// worker portant deux biens.
//
// Les cas tournent sur une copie du worker dont la liste protégée est un bien
// d'essai (tests/gestion-faux.mjs), jamais sur un vrai bien du site : Greg rend
// un bien public ou privé depuis la gestion quand il veut (20.11.2026). Le vrai
// bloc, lui, est comparé aux annonces privées de la donnée figée (tests/reference/donnees/).
//
// Usage : node tests/myproperties-worker.test.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { BIEN_ESSAI, donneesDeTest, ecrireSiteMjs, fauxD1, siteDeTest, texteFige } from "./gestion-faux.mjs";
import { chargerD1, ecrireD1, lireD1, preparer } from "../templates/myproperties/gestion/annonces-d1.mjs";
import { CHEMIN_DONNEES, SITES, versJson } from "../templates/myproperties/gestion/depot.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const VRAI_WORKER = path.join(RACINE, "templates", "myproperties", "_worker.js");
const WORKER = path.join(siteDeTest(path.dirname(VRAI_WORKER)), "_worker.js");

// ── Le rendu depuis D1 (tâche 10) ───────────────────────────────
// RENDU=d1 node tests/myproperties-worker.test.mjs rejoue tout le fichier sur des pages fabriquées depuis D1 : chaque
// copie du worker compose le SiteRendu de son site depuis son site.mjs (tâche 11), et chaque environnement reçoit un
// faux D1 chargé de la donnée des tests. Les portes doivent répondre pareil.
const RENDU_D1 = process.env.RENDU === "d1";
/** La donnée des tests (donneesDeTest), le bien d'essai avec les photos que lui donne BIENS_PROTEGES dans la copie
 *  d'essai : en D1, ce sont elles que la porte des mandats protège. */
function donneeD1() {
  const d = JSON.parse(donneesDeTest(RACINE));
  const essai = d.annonces.find((a) => a.slug === BIEN_ESSAI.slug);
  essai.photos = BIEN_ESSAI.photos.filter((p) => !p.endsWith("-card.jpg")).map((p) => [p.slice("/images/".length), ""]);
  essai.en.photos = essai.photos.map(([, l]) => l);
  essai.carte = BIEN_ESSAI.photos.find((p) => p.endsWith("-card.jpg")).slice("/images/".length);
  return JSON.stringify(d, null, 2) + "\n";
}
/** Un faux D1 chargé de donneeD1(), modifiée par `modifier` s'il est donné. */
async function annoncesD1(modifier = null) {
  const db = await fauxD1();
  await preparer(db);
  await chargerD1(db, { [CHEMIN_DONNEES]: donneeD1() }, SITES);
  if (modifier) {
    const etat = await lireD1(db, [CHEMIN_DONNEES]);
    const d = JSON.parse(etat.textes[CHEMIN_DONNEES]);
    modifier(d);
    const r = await ecrireD1(db, { etat, fichiers: { [CHEMIN_DONNEES]: versJson(d) }, message: "essai", auteur: null, sites: SITES, quand: Date.now() });
    if (!r.ok) throw new Error("faux D1 : écriture refusée");
  }
  return db;
}
const ANNONCES_D1 = RENDU_D1 ? await annoncesD1() : null;

// Le corps reprend la forme du vrai 401.html : ce sont ces ancres-là que le
// worker retouche — les chemins relatifs du gabarit, la phrase d'accroche, le
// champ caché du chemin, et l'encart d'erreur que le gabarit masque en CSS.
const PAGE_401 =
  '<html><head><link href="css/myproperties.css" rel="stylesheet"/></head><body>' +
  '<a href="about">À propos</a>' +
  '<img src="images/65cf78a78c07c9685f5b0605_lock-icon.svg"/>' +
  '<form action="/__acces" method="post">' +
  '<p class="paragraph-large mg-top-small">Ce bien est diffusé de manière ' +
  'confidentielle.</p>' +
  '<input name="path" type="hidden" value="__chemin__"/>' +
  '<div class="error-message-wrapper text-center w-password-page w-form-fail">' +
  '<div>Mot de passe incorrect. Merci de réessayer.</div></div>' +
  '</form></body></html>';

const FICHE = `/property/${BIEN_ESSAI.slug}`;
const FICHE_EN = "/en" + FICHE;
const PHOTO = BIEN_ESSAI.photos[0];
const MOT_DE_PASSE = "secret-de-test";
const MOT_DE_PASSE_SITE = "preversion-de-test";

function environnement(variables) {
  return {
    ...(RENDU_D1 ? { RENDU: "d1", ANNONCES: ANNONCES_D1 } : {}),
    ...variables,
    ASSETS: {
      fetch: (requete) => {
        const chemin = new URL(requete.url).pathname;
        if (chemin === "/401.html" || chemin === "/en/401.html") {
          // Le corps porte son chemin : c'est ainsi qu'on vérifie que la page
          // d'accès est servie dans la langue de la fiche demandée.
          return new Response(PAGE_401.replace("<html>", `<html data-page="${chemin}">`),
            { headers: { "Content-Type": "text/html" } });
        }
        return new Response(`CONTENU:${chemin}`, {
          headers: { "Content-Type": "text/html" },
        });
      },
    },
  };
}

const requete = (chemin, options = {}) =>
  new Request("https://fspgeneva.com" + chemin, options);
const connexion = (champs) =>
  requete("/__acces", { method: "POST", body: new URLSearchParams(champs) });

let reussis = 0;
const echecs = [];

async function statut(nom, promesse, attendu) {
  const reponse = await promesse;
  if (reponse.status === attendu) {
    reussis++;
    console.log(`  ok   ${nom}`);
  } else {
    echecs.push(nom);
    console.log(`  KO   ${nom} — statut ${reponse.status}, attendu ${attendu}`);
  }
  return reponse;
}

function vrai(nom, condition, detail = "") {
  if (condition) {
    reussis++;
    console.log(`  ok   ${nom}`);
  } else {
    echecs.push(nom);
    console.log(`  KO   ${nom} ${detail}`);
  }
}

const worker = (await import(pathToFileURL(WORKER))).default;
// Les compteurs d'essais et de demandes (gestion/essais.mjs), en mémoire sans liaison COMPTEURS : remis à zéro entre
// les séries, qui partent toutes de la même adresse.
const { oublierCompteurs } = await import(pathToFileURL(path.join(path.dirname(WORKER), "gestion", "compteurs.mjs")));
const env = environnement({
  MYPROPERTIES_OFFMARKET_ESSAI: MOT_DE_PASSE,
  MYPROPERTIES_ACCES: MOT_DE_PASSE_SITE,
});

// Le cookie de la préversion, obtenu une fois pour toutes : les cas qui
// éprouvent autre chose que la porte du site la franchissent d'abord.
const COOKIE_SITE = (
  (await worker.fetch(connexion({ pass: MOT_DE_PASSE_SITE, path: "/" }), env))
    .headers.get("Set-Cookie") || ""
).split(";")[0];
const avecSite = (chemin) => requete(chemin, { headers: { Cookie: COOKIE_SITE } });

console.log("— la liste protégée est bien celle des données —");
const source = fs.readFileSync(WORKER, "utf8");
const vraiSource = fs.readFileSync(VRAI_WORKER, "utf8");
const vraieListe = JSON.parse(vraiSource.match(/const BIENS_PROTEGES = (.*?\]);/s)[1]);
const donnees = JSON.parse(texteFige(RACINE));
const privees = donnees.annonces.filter((a) => a.prive);
// Dans la donnée figée, le seul mandat privé est masqué : aucune annonce privée publiée, et le bloc du dépôt est vide.
// Les deux comptes sont comparés tels quels, pour qu'une liste vide d'un côté seulement soit un écart.
vrai("le bloc généré porte exactement les annonces privées de la donnée figée",
  vraieListe.length === privees.length
  && JSON.stringify(vraieListe.map((b) => b.chemin).sort()) === JSON.stringify(privees.map((a) => `/property/${a.slug}`).sort()));
vrai("chacune avec sa clé et ses photos", privees.every((a) => vraieListe.some((b) =>
  b.chemin === `/property/${a.slug}` && b.cle === a.cle_acces && b.photos.length > 0)));
vrai("le mandat masqué de la donnée figée n'est pas dans le bloc (le worker le lit dans D1)",
  (donnees.masquees || []).some((a) => a.prive) && (donnees.masquees || []).filter((a) => a.prive).every((a) => !vraieListe.some((b) => b.chemin === `/property/${a.slug}`)));
vrai("la copie d'essai porte le bien d'essai et ses photos", source.includes(FICHE) && source.includes(PHOTO));

console.log("\n— la porte du site ferme tout ce qui n'est pas l'habillage —");
await statut("accueil fermé", worker.fetch(requete("/"), env), 401);
await statut("page ordinaire fermée", worker.fetch(requete("/about"), env), 401);
await statut("accueil anglais fermé", worker.fetch(requete("/en/"), env), 401);
await statut("photo du site fermée",
  worker.fetch(requete("/images/cologny-01-vue-lac.jpg"), env), 401);
await statut("plan du site fermé", worker.fetch(requete("/sitemap.xml"), env), 401);

// Sans quoi la page d'accès s'afficherait nue — c'est elle qui a besoin de ces
// fichiers-là, et eux seuls.
await statut("feuille de style servie",
  worker.fetch(requete("/css/myproperties.css"), env), 200);
await statut("script servi", worker.fetch(requete("/js/runtime.js"), env), 200);
await statut("fonte servie",
  worker.fetch(requete("/fonts/poppins-400-latin.woff2"), env), 200);
await statut("image du gabarit servie",
  worker.fetch(requete("/images/65cf78a78c07c9685f5b0605_lock-icon.svg"), env), 200);

console.log("\n— la page d'accès du site est lisible et dans la bonne langue —");
const porte = await worker.fetch(requete("/about"), env);
const htmlPorte = await porte.text();
vrai("elle parle du site, non d'un bien que le visiteur n'a pas demandé",
  htmlPorte.includes("préversion privée") && !htmlPorte.includes("Ce bien est diffusé"));
vrai("ses chemins relatifs sont devenus absolus",
  htmlPorte.includes('href="/css/myproperties.css"')
    && htmlPorte.includes('src="/images/65cf78a78c07c9685f5b0605_lock-icon.svg"'));
vrai("sa navigation aussi", htmlPorte.includes('href="/about"'));
vrai("le chemin demandé est réinjecté dans le formulaire",
  htmlPorte.includes('value="/about"'));

const porteEn = await worker.fetch(requete("/en/about"), env);
const htmlPorteEn = await porteEn.text();
vrai("la porte anglaise sert la page anglaise",
  htmlPorteEn.includes('data-page="/en/401.html"'));
vrai("son accroche est en anglais", htmlPorteEn.includes("private preview"));
vrai("et ses liens relatifs restent dans le miroir",
  htmlPorteEn.includes('href="/en/about"'));

console.log("\n— connexion à la préversion —");
const refusSite = await statut("mot de passe du site faux",
  worker.fetch(connexion({ pass: "faux", path: "/about" }), env), 401);
const htmlRefus = await refusSite.text();
vrai("le refus s'affiche au lieu de rester caché par le CSS du gabarit",
  /error-message-wrapper[^>]*style="display:block"/.test(htmlRefus));
vrai("et il ne s'ajoute pas au message du gabarit",
  htmlRefus.split("Mot de passe incorrect").length === 2);
// Le gabarit pose l'encart sous la carte, loin sous la ligne de flottaison.
vrai("il est remonté au-dessus du champ, là où le visiteur regarde",
  htmlRefus.indexOf("error-message-wrapper") < htmlRefus.indexOf('name="path"'));

const ouvertureSite = await statut("mot de passe du site juste",
  worker.fetch(connexion({ pass: MOT_DE_PASSE_SITE, path: "/about" }), env), 303);
vrai("le cookie porte le nom de la préversion",
  (ouvertureSite.headers.get("Set-Cookie") || "").startsWith("mp_acces="));
vrai("elle renvoie sur la page demandée",
  ouvertureSite.headers.get("Location") === "/about");
await statut("page servie avec le cookie du site", worker.fetch(avecSite("/about"), env), 200);
await statut("photo servie avec le cookie du site",
  worker.fetch(avecSite("/images/cologny-01-vue-lac.jpg"), env), 200);
await statut("page anglaise servie avec le même cookie",
  worker.fetch(avecSite("/en/about"), env), 200);

console.log("\n— les pages du site ferment le micro, la gestion seule l'ouvre —");
{
  const micro = async (r) => (await r).headers.get("Permissions-Policy");
  vrai("la page d'accès du site : microphone=()", (await micro(worker.fetch(requete("/about"), env))) === "microphone=()");
  vrai("une page servie avec le cookie du site : microphone=()", (await micro(worker.fetch(avecSite("/about"), env))) === "microphone=()");
  vrai("la page anglaise aussi", (await micro(worker.fetch(avecSite("/en/about"), env))) === "microphone=()");
  vrai("la page d'accès d'une fiche off-market aussi", (await micro(worker.fetch(requete(FICHE), env))) === "microphone=()");
  const css = await worker.fetch(requete("/css/myproperties.css"), { ...env, ASSETS: { fetch: () => new Response("a{}", { headers: { "Content-Type": "text/css" } }) } });
  vrai("une feuille de style n'en reçoit pas", css.status === 200 && css.headers.get("Permissions-Policy") === null);
  const gestionVue = await worker.fetch(requete("/gestion/"), env);
  vrai("une réponse de la gestion n'est pas touchée", gestionVue.headers.get("Permissions-Policy") !== "microphone=()", `(${gestionVue.status} ${gestionVue.headers.get("Permissions-Policy")})`);
}

console.log("\n— la fiche off-market est fermée, sous toutes ses URL —");
await statut("sans cookie", worker.fetch(requete(FICHE), env), 401);
await statut("variante .html", worker.fetch(requete(FICHE + ".html"), env), 401);
await statut("slash final", worker.fetch(requete(FICHE + "/"), env), 401);
await statut("photo du bien", worker.fetch(requete(PHOTO), env), 401);
await statut("vignette de carte",
  worker.fetch(requete(BIEN_ESSAI.photos[1]), env), 401);
await statut("cookie forgé",
  worker.fetch(requete(FICHE, { headers: { Cookie: "mp_offmarket_essai=n'importe" } }), env),
  401);

console.log("\n— le miroir anglais est fermé comme l'original —");
await statut("fiche anglaise sans cookie", worker.fetch(requete(FICHE_EN), env), 401);
await statut("variante .html", worker.fetch(requete(FICHE_EN + ".html"), env), 401);
await statut("slash final", worker.fetch(requete(FICHE_EN + "/"), env), 401);
await statut("accueil anglais servi", worker.fetch(avecSite("/en/"), env), 200);
await statut("fiche publique anglaise servie",
  worker.fetch(avecSite("/en/property/cologny-villa-architecte-vue-lac"), env), 200);

const refusEn = await worker.fetch(requete(FICHE_EN), env);
vrai("la page d'accès est servie en anglais",
  (await refusEn.text()).includes('data-page="/en/401.html"'));

console.log("\n— connexion —");
await statut("mot de passe faux",
  worker.fetch(connexion({ pass: "faux", path: FICHE }), env), 401);
const acceptee = await statut("mot de passe juste",
  worker.fetch(connexion({ pass: MOT_DE_PASSE, path: FICHE }), env), 303);

const entete = acceptee.headers.get("Set-Cookie") || "";
vrai("cookie HttpOnly", /HttpOnly/.test(entete));
vrai("cookie Secure", /Secure/.test(entete));
vrai("cookie SameSite=Lax", /SameSite=Lax/.test(entete));
vrai("cookie sans le mot de passe en clair", !entete.includes(MOT_DE_PASSE));
vrai("cookie nommé d'après le bien", entete.startsWith("mp_offmarket_essai="));

const cookie = entete.split(";")[0];
await statut("fiche avec cookie valide",
  worker.fetch(requete(FICHE, { headers: { Cookie: cookie } }), env), 200);
await statut("photo avec cookie valide",
  worker.fetch(requete(PHOTO, { headers: { Cookie: cookie } }), env), 200);

// Les deux langues sont le même bien : le mot de passe donné une fois ouvre la
// fiche dans l'autre langue. Le contraire obligerait à se connecter deux fois
// pour lire deux fois le même dossier.
await statut("le cookie obtenu en français ouvre la fiche anglaise",
  worker.fetch(requete(FICHE_EN, { headers: { Cookie: cookie } }), env), 200);
const depuisEn = await statut("connexion depuis la version anglaise",
  worker.fetch(connexion({ pass: MOT_DE_PASSE, path: FICHE_EN }), env), 303);
vrai("elle renvoie sur la fiche anglaise, pas sur la française",
  depuisEn.headers.get("Location") === FICHE_EN,
  `— renvoie vers ${depuisEn.headers.get("Location")}`);

console.log("\n— une porte n'ouvre pas l'autre —");
// La promesse faite au vendeur ne se dilue pas dans la préversion : montrer le
// site à un client ne lui montre pas les mandats confidentiels.
await statut("le cookie du site n'ouvre pas le mandat",
  worker.fetch(avecSite(FICHE), env), 401);
await statut("ni ses photographies", worker.fetch(avecSite(PHOTO), env), 401);
await statut("le mot de passe du site ne déverrouille pas le mandat",
  worker.fetch(connexion({ pass: MOT_DE_PASSE_SITE, path: FICHE }), env), 401);

// Et réciproquement : le prospect d'un mandat n'a que ce mot de passe-là.
await statut("la fiche s'ouvre sans le cookie de la préversion",
  worker.fetch(requete(FICHE, { headers: { Cookie: cookie } }), env), 200);
await statut("le mot de passe du mandat n'ouvre pas le site",
  worker.fetch(connexion({ pass: MOT_DE_PASSE, path: "/about" }), env), 401);

// myproperties.ch et l'adresse Cloudflare du projet renvoient vers
// fourseasonsproperties.ch, à la même adresse.
for (const hote of ["myproperties.ch", "www.myproperties.ch",
                    "myproperties-preview.pages.dev", "cdccf16f.myproperties-preview.pages.dev"]) {
  const r = await worker.fetch(new Request(`https://${hote}/property/cologny-villa?x=1`), environnement({}));
  vrai(`${hote} renvoie vers fourseasonsproperties.ch`, r.status === 301
    && r.headers.get("Location") === "https://fspgeneva.com/property/cologny-villa?x=1");
}

// Les sites Marbella et Dubaï gardent leur adresse Cloudflare.
for (const hote of ["fsp-marbella.pages.dev", "fsp-dubai.pages.dev", "evilmyproperties-preview.pages.dev"]) {
  const r = await worker.fetch(new Request(`https://${hote}/`), environnement({}));
  vrai(`${hote} n'est pas redirigé`, r.status !== 301);
}

// La gestion a son adresse : gestion.fourseasonsproperties.ch (13.11.2026).
{
  const racine = await worker.fetch(new Request("https://gestion.fourseasonsproperties.ch/"), environnement({}));
  vrai("gestion.fourseasonsproperties.ch ouvre la gestion", racine.status === 302 && racine.headers.get("Location") === "https://gestion.fourseasonsproperties.ch/gestion/");
  const ailleurs = await worker.fetch(new Request("https://gestion.fourseasonsproperties.ch/property/cologny-villa"), environnement({}));
  vrai("une page du site demandée à la gestion renvoie au site", ailleurs.status === 302 && ailleurs.headers.get("Location") === "https://fspgeneva.com/property/cologny-villa");
  for (const chemin of ["/gestion/", "/gestion/connexion", "/api/gestion/donnees"]) {
    const r = await worker.fetch(new Request(`https://fspgeneva.com${chemin}`), environnement({}));
    vrai(`sur le site, ${chemin} n'existe plus pour un navigateur`, r.status === 404);
  }
  const alix = await worker.fetch(new Request("https://fspgeneva.com/api/gestion/resume", { headers: { authorization: "Bearer cle" } }), environnement({}));
  vrai("sur le site, Alix passe encore avec sa clé", alix.status !== 404);
}

console.log("\n— la passerelle n'est pas une redirection ouverte —");
for (const chemin of ["//evil.example", "https://evil.example", "\\\\evil.example"]) {
  const reponse = await worker.fetch(
    connexion({ pass: MOT_DE_PASSE_SITE, path: chemin }), env);
  vrai(`path=${chemin} neutralisé`,
    reponse.headers.get("Location") === "/",
    `— redirige vers ${reponse.headers.get("Location")}`);
}

console.log("\n— sans la variable du bien, on ferme au lieu d'ouvrir —");
const sansVariable = environnement({ MYPROPERTIES_ACCES: MOT_DE_PASSE_SITE });
await statut("fiche refusée", worker.fetch(requete(FICHE), sansVariable), 503);
await statut("photo refusée", worker.fetch(requete(PHOTO), sansVariable), 503);
await statut("le reste du site n'est pas entraîné dans le refus",
  worker.fetch(avecSite("/index.html"), sansVariable), 200);

// La porte du site, elle, s'ouvre sans variable : c'est le choix inverse, et il
// est délibéré — une préversion qui se verrouille sur un déploiement incomplet
// enferme dehors le client comme n'importe qui.
console.log("\n— les photos stockées dans R2 passent par la même porte —");
// Les photos des catalogues partenaires ne sont pas déployées avec le site :
// le worker les lit dans le bucket lié sous le nom PHOTOS, quand le fichier
// manque au déploiement, et seulement une fois le visiteur admis.
const PHOTO_R2 = "/images/marbella-villa-test-01.jpg";
const avecR2 = environnement({ MYPROPERTIES_ACCES: MOT_DE_PASSE_SITE });
const assetsDeBase = avecR2.ASSETS.fetch;
avecR2.ASSETS = {
  fetch: (r) => new URL(r.url).pathname.startsWith("/images/marbella-")
    ? new Response("introuvable", { status: 404 }) : assetsDeBase(r),
};
avecR2.PHOTOS = {
  get: async (cle) => cle === "marbella-villa-test-01.jpg" ? {
    body: "OCTETS-R2",
    httpEtag: '"etag-test"',
    writeHttpMetadata: (h) => h.set("Content-Type", "image/jpeg"),
  } : null,
};
await statut("photo R2 fermée sans le cookie du site",
  worker.fetch(requete(PHOTO_R2), avecR2), 401);
const photoR2 = await statut("photo R2 servie avec le cookie du site",
  worker.fetch(avecSite(PHOTO_R2), avecR2), 200);
vrai("son contenu vient du bucket", (await photoR2.text()) === "OCTETS-R2");
// Privée, et gardée une heure par le navigateur du visiteur (Julien, 15.12.2026).
vrai("et elle reste privée, une heure dans le navigateur", photoR2.headers.get("Cache-Control") === "private, max-age=3600");
vrai("sans index de moteur", photoR2.headers.get("X-Robots-Tag") === "noindex, nofollow, noarchive");
await statut("une photo absente des deux répond 404",
  worker.fetch(avecSite("/images/marbella-inconnue.jpg"), avecR2), 404);

console.log("\n— sans variable de site, la valeur du dépôt ouvre —");
const sansRien = environnement({});
await statut("le mot de passe par défaut est accepté",
  worker.fetch(connexion({ pass: "MEGGA", path: "/" }), sansRien), 303);
await statut("un autre ne l'est pas",
  worker.fetch(connexion({ pass: "autre", path: "/" }), sansRien), 401);

// ─── Isolation entre mandats ─────────────────────────────────────
// La copie d'essai n'a qu'un bien off-market ; on éprouve la règle sur une
// copie du worker qui en porte deux, car c'est là que se joue la promesse
// faite au vendeur : ouvrir un mandat n'en ouvre aucun autre.

console.log("\n— ouvrir un mandat n'en ouvre aucun autre —");
const DEUX = [
  { chemin: "/property/bien-a", cle: "AAA", photos: ["/images/a-01.jpg"] },
  { chemin: "/property/bien-b", cle: "BBB", photos: ["/images/b-01.jpg"] },
];
const dossierCopie = fs.mkdtempSync(path.join(os.tmpdir(), "mp-"));
const copie = path.join(dossierCopie, "_worker.js");
// Le worker importe la gestion : la copie l'emporte avec elle.
fs.mkdirSync(path.join(dossierCopie, "gestion"));
for (const module of fs.readdirSync(path.join(path.dirname(WORKER), "gestion")).filter((f) => f.endsWith(".mjs"))) {
  fs.copyFileSync(path.join(path.dirname(WORKER), "gestion", module), path.join(dossierCopie, "gestion", module));
}
fs.cpSync(path.join(path.dirname(WORKER), "rendu"), path.join(dossierCopie, "rendu"), { recursive: true });
fs.copyFileSync(path.join(path.dirname(WORKER), "site.mjs"), path.join(dossierCopie, "site.mjs"));
fs.writeFileSync(copie, source.replace(
  /const BIENS_PROTEGES = .*?\];/s,
  "const BIENS_PROTEGES = " + JSON.stringify(DEUX) + ";"));

const worker2 = (await import(pathToFileURL(copie))).default;
const env2 = environnement({
  MYPROPERTIES_OFFMARKET_AAA: "mot-de-passe-a",
  MYPROPERTIES_OFFMARKET_BBB: "mot-de-passe-b",
  // Avec RENDU=d1, les deux mandats existent dans la donnée : des doubles du bien d'essai.
  ...(RENDU_D1 ? { ANNONCES: await annoncesD1((d) => {
    const essai = d.annonces.find((a) => a.slug === BIEN_ESSAI.slug);
    for (const [slug, cle] of [["bien-a", "AAA"], ["bien-b", "BBB"]]) d.annonces.push({ ...structuredClone(essai), slug, cle_acces: cle });
  }) } : {}),
});

const ouvertureA = await worker2.fetch(
  connexion({ pass: "mot-de-passe-a", path: "/property/bien-a" }), env2);
const cookieA = (ouvertureA.headers.get("Set-Cookie") || "").split(";")[0];
vrai("le cookie de A porte sa propre clé", cookieA.startsWith("mp_offmarket_aaa="));

await statut("A ouvert avec le cookie de A",
  worker2.fetch(requete("/property/bien-a", { headers: { Cookie: cookieA } }), env2), 200);
await statut("B RESTE FERMÉ avec le cookie de A",
  worker2.fetch(requete("/property/bien-b", { headers: { Cookie: cookieA } }), env2), 401);
await statut("les photos de B restent fermées",
  worker2.fetch(requete("/images/b-01.jpg", { headers: { Cookie: cookieA } }), env2), 401);
await statut("le mot de passe de A n'ouvre pas B",
  worker2.fetch(connexion({ pass: "mot-de-passe-a", path: "/property/bien-b" }), env2), 401);

// ── Les demandes d'information des fiches ─────────────────────
console.log("\n— les demandes d'information arrivent au site, pas ailleurs —");
const COOKIE_BIEN = ((await worker.fetch(connexion({ pass: MOT_DE_PASSE, path: FICHE }), env))
  .headers.get("Set-Cookie") || "").split(";")[0];
const rangees = new Map();
const envDemandes = { ...env, PHOTOS: { put: async (cle, octets) => rangees.set(cle, JSON.parse(new TextDecoder().decode(octets))) } };
const demande = (cookie, champs, accept = "application/json") => worker.fetch(requete("/api/demande", {
  method: "POST", headers: { ...(cookie ? { Cookie: cookie } : {}), Accept: accept },
  body: new URLSearchParams({ Nom: "Jeanne Martin", Email: "jeanne@exemple.ch", Telephone: "+41 22 000 00 00", chemin: "/property/cologny-demeure-de-prestige-vue-lac", langue: "fr", ...champs }),
}), envDemandes);
oublierCompteurs();
await statut("une demande sans être entré sur le site est refusée", demande("", {}), 403);
await statut("une adresse e-mail invalide est refusée", demande(COOKIE_SITE, { Email: "pas-une-adresse" }), 400);
await statut("une demande d'un visiteur admis est reçue", demande(COOKIE_SITE, {}), 201);
const [cleDemande, contenu] = [...rangees.entries()][0] || [];
vrai("elle est rangée dans R2, sous une clé que le site ne sert pas",
  /^demandes\/\d{4}-\d{2}-\d{2}\/.+\.json$/.test(cleDemande || "") && contenu?.nom === "Jeanne Martin"
  && contenu?.email === "jeanne@exemple.ch" && contenu?.chemin === "/property/cologny-demeure-de-prestige-vue-lac");
const sansJs = await demande(COOKIE_SITE, {}, "text/html");
vrai("sans JavaScript, le visiteur revient sur la fiche", sansJs.status === 303
  && sansJs.headers.get("Location") === "/property/cologny-demeure-de-prestige-vue-lac");
await statut("le seul cookie d'une fiche privée suffit pour sa propre demande",
  demande(COOKIE_BIEN, { chemin: FICHE }), 201);
await statut("mais pas pour une demande sur une autre page", demande(COOKIE_BIEN, {}), 403);
await statut("une demande ne se lit pas en GET", worker.fetch(avecSite("/api/demande"), envDemandes), 405);

// Elle part aussi à Alix, par la liaison de service, sans retenir le visiteur.
const transmises = [];
const enCours = [];
const envAlix = {
  ...envDemandes, GESTION_ALIX_CLE: "k".repeat(40),
  ALIX: { fetch: async (url, o) => (transmises.push({ url, o }), new Response("reçue", { status: 202 })) },
};
const ctx = { waitUntil: (p) => enCours.push(p) };
oublierCompteurs();
const avecAlix = await worker.fetch(requete("/api/demande", {
  method: "POST", headers: { Cookie: COOKIE_SITE, Accept: "application/json" },
  body: new URLSearchParams({ Nom: "Paul Durand", Email: "paul@exemple.ch", Telephone: "079 123 45 67", chemin: "/en/property/cologny-demeure-de-prestige-vue-lac", langue: "en" }),
}), envAlix, ctx);
await Promise.all(enCours);
const envoyee = transmises[0] ? JSON.parse(transmises[0].o.body) : {};
vrai("la demande part à Alix, avec la clé de la gestion",
  avecAlix.status === 201 && transmises.length === 1 && transmises[0].url === "https://fourseasons-alix/demande"
  && transmises[0].o.headers.Authorization === "Bearer " + "k".repeat(40)
  && envoyee.nom === "Paul Durand" && envoyee.langue === "en" && /^demandes\//.test(envoyee.cle) && envoyee.recue);
// Depuis la bascule (16.11.2026), Alix vit sur le socle MEGGA : réglé, il reçoit la demande, et plus l'ancien Worker.
{
  const auSocle = [];
  const avant = globalThis.fetch;
  globalThis.fetch = async (url, o) => String(url).startsWith("https://porte.essai") ? (auSocle.push({ url: String(url), o }), new Response("{}", { status: 202 })) : avant(url, o);
  const enCours2 = [];
  const envSocle = { ...envAlix, SOCLE_URL: "https://porte.essai.workers.dev", SOCLE_SITE_CLE: "s".repeat(40) };
  const r = await worker.fetch(requete("/api/demande", {
    method: "POST", headers: { Cookie: COOKIE_SITE, Accept: "application/json" },
    body: new URLSearchParams({ Nom: "Anna Roux", Email: "anna@exemple.ch", chemin: "/property/cologny-demeure-de-prestige-vue-lac" }),
  }), envSocle, { waitUntil: (p) => enCours2.push(p) });
  await Promise.all(enCours2);
  globalThis.fetch = avant;
  const corps = auSocle[0] ? JSON.parse(auSocle[0].o.body) : {};
  vrai("le socle réglé : la demande part au socle, avec la clé du site, et plus à l'ancien Worker",
    r.status === 201 && auSocle.length === 1 && auSocle[0].url === "https://porte.essai.workers.dev/site/four-seasons-properties/demande"
    && auSocle[0].o.headers.authorization === "Bearer " + "s".repeat(40) && corps.nom === "Anna Roux" && corps.recue && transmises.length === 1);
}
transmises.length = 0;
oublierCompteurs();
const alixEnPanne = { ...envAlix, ALIX: { fetch: async () => { throw new Error("injoignable"); } } };
const malgrePanne = await worker.fetch(requete("/api/demande", {
  method: "POST", headers: { Cookie: COOKIE_SITE, Accept: "application/json" },
  body: new URLSearchParams({ Nom: "Paul Durand", Email: "paul@exemple.ch", chemin: "/", langue: "fr" }),
}), alixEnPanne, ctx);
await Promise.all(enCours);
vrai("Alix injoignable : le visiteur est quand même reçu", malgrePanne.status === 201);
await worker.fetch(requete("/api/demande", {
  method: "POST", headers: { Cookie: COOKIE_SITE, Accept: "application/json" },
  body: new URLSearchParams({ Nom: "Paul Durand", Email: "paul@exemple.ch", chemin: "/", langue: "fr" }),
}), { ...envAlix, GESTION_ALIX_CLE: "" }, ctx);
vrai("sans la clé d'Alix, rien ne part", transmises.length === 0);
// Cinq demandes par heure et par adresse (relecture de sécurité du 23.12.2026) : la sixième est refusée, rien n'est rangé.
oublierCompteurs();
{
  const deLAdresse = (ip) => worker.fetch(requete("/api/demande", {
    method: "POST", headers: { Cookie: COOKIE_SITE, Accept: "application/json", "CF-Connecting-IP": ip },
    body: new URLSearchParams({ Nom: "Jeanne Martin", Email: "jeanne@exemple.ch", chemin: "/", langue: "fr" }),
  }), envDemandes);
  for (let i = 0; i < 5; i++) await deLAdresse("198.51.100.20");
  const avant = rangees.size;
  const sixieme = await deLAdresse("198.51.100.20");
  vrai("la sixième demande d'une adresse en une heure est refusée, sans rien ranger", sixieme.status === 429 && rangees.size === avant);
  await statut("une autre adresse est toujours reçue", deLAdresse("198.51.100.21"), 201);
  const refusee = await worker.fetch(requete("/api/demande", { method: "POST", headers: { Accept: "application/json", "CF-Connecting-IP": "198.51.100.22" },
    body: new URLSearchParams({ Nom: "Jeanne Martin", Email: "jeanne@exemple.ch", chemin: "/", langue: "fr" }) }), envDemandes);
  for (let i = 0; i < 6; i++) await worker.fetch(requete("/api/demande", { method: "POST", headers: { Accept: "application/json", "CF-Connecting-IP": "198.51.100.22" },
    body: new URLSearchParams({ Nom: "Jeanne Martin", Email: "jeanne@exemple.ch", chemin: "/", langue: "fr" }) }), envDemandes);
  // Au-delà de cent avis par heure, la demande est rangée sans avis à Greg.
  oublierCompteurs();
  transmises.length = 0;
  const deLoin = (i) => worker.fetch(requete("/api/demande", {
    method: "POST", headers: { Cookie: COOKIE_SITE, Accept: "application/json", "CF-Connecting-IP": `203.0.113.${i}` },
    body: new URLSearchParams({ Nom: "Jeanne Martin", Email: "jeanne@exemple.ch", chemin: "/", langue: "fr" }),
  }), envAlix, ctx);
  for (let i = 0; i < 100; i++) await deLoin(i);
  const rangeesAvant = rangees.size;
  const cent1 = await deLoin(200);
  await Promise.all(enCours);
  vrai("la cent-unième demande de l'heure est reçue et rangée, sans avis à Greg",
    cent1.status === 201 && rangees.size === rangeesAvant + 1 && transmises.length === 100);
  vrai("une demande refusée (visiteur non admis) ne compte pas", refusee.status === 403
    && (await worker.fetch(requete("/api/demande", { method: "POST", headers: { Cookie: COOKIE_SITE, Accept: "application/json", "CF-Connecting-IP": "198.51.100.22" },
      body: new URLSearchParams({ Nom: "Jeanne Martin", Email: "jeanne@exemple.ch", chemin: "/", langue: "fr" }) }), envDemandes)).status === 201);
}
oublierCompteurs();

// ─── Le site Marbella ─────────────────────────────────────────────
// scripts/myproperties-site-marbella.py ouvre le site au public et ferme la
// gestion, sur la copie qu'il prépare pour fspmarbella.com. Le site principal
// garde sa porte (cas plus haut) ; on éprouve ici la copie ouverte.

console.log("\nle site Marbella : public, sans gestion, mandats toujours gardés");
const { SITE: SITE_DU_DEPOT } = await import(pathToFileURL(path.join(RACINE, "templates", "myproperties", "site.mjs")));
vrai("le site.mjs du dépôt garde le site fermé et la gestion ouverte", SITE_DU_DEPOT.public === false && SITE_DU_DEPOT.gestion === true);
const dossierMarbella = fs.mkdtempSync(path.join(os.tmpdir(), "mp-marbella-"));
fs.mkdirSync(path.join(dossierMarbella, "gestion"));
for (const module of fs.readdirSync(path.join(path.dirname(WORKER), "gestion")).filter((f) => f.endsWith(".mjs"))) {
  fs.copyFileSync(path.join(path.dirname(WORKER), "gestion", module), path.join(dossierMarbella, "gestion", module));
}
fs.cpSync(path.join(path.dirname(WORKER), "rendu"), path.join(dossierMarbella, "rendu"), { recursive: true });
fs.writeFileSync(path.join(dossierMarbella, "_worker.js"), source);
// Le site.mjs de Marbella, écrit par scripts/site-config.mjs comme au déploiement.
ecrireSiteMjs(dossierMarbella, "marbella");
const marbella = (await import(pathToFileURL(path.join(dossierMarbella, "_worker.js")))).default;
const envMarbella = environnement({});
await statut("l'accueil s'ouvre sans mot de passe", marbella.fetch(requete("/"), envMarbella), 200);
await statut("une fiche de Marbella aussi", marbella.fetch(requete("/property/marbella-villa-marbella"), envMarbella), 200);
await statut("et sa version anglaise", marbella.fetch(requete("/en/property/marbella-villa-marbella"), envMarbella), 200);
await statut("un mandat confidentiel reste fermé", marbella.fetch(requete(FICHE), envMarbella), 503);
await statut("la gestion n'existe pas", marbella.fetch(requete("/gestion/"), envMarbella), 404);
await statut("ni ses modules", marbella.fetch(requete("/gestion/serveur.mjs"), envMarbella), 404);
await statut("ni son API", marbella.fetch(requete("/api/gestion/annonces"), envMarbella), 404);
const rangeesMarbella = new Map();
await statut("une demande d'information est reçue sans cookie", marbella.fetch(requete("/api/demande", {
  method: "POST", headers: { Accept: "application/json" },
  body: new URLSearchParams({ Nom: "Jeanne Martin", Email: "jeanne@exemple.ch", chemin: "/property/marbella-villa-marbella", langue: "fr" }),
}), { ...envMarbella, PHOTOS: { put: async (cle, octets) => rangeesMarbella.set(cle, octets) } }), 201);

console.log("\nla porte du site Marbella, que Greg ferme ou ouvre (14.11.2026)");
const dossierPorte = fs.mkdtempSync(path.join(os.tmpdir(), "mp-porte-"));
fs.mkdirSync(path.join(dossierPorte, "gestion"));
for (const module of fs.readdirSync(path.join(path.dirname(WORKER), "gestion")).filter((f) => f.endsWith(".mjs"))) {
  fs.copyFileSync(path.join(path.dirname(WORKER), "gestion", module), path.join(dossierPorte, "gestion", module));
}
fs.cpSync(path.join(path.dirname(WORKER), "rendu"), path.join(dossierPorte, "rendu"), { recursive: true });
fs.writeFileSync(path.join(dossierPorte, "_worker.js"), source);
ecrireSiteMjs(dossierPorte, "marbella");
const porteWorker = (await import(pathToFileURL(path.join(dossierPorte, "_worker.js")))).default;
const { empreinte: empreintePorte, oublierAcces: oublierPorte } = await import(pathToFileURL(path.join(dossierPorte, "gestion", "acces.mjs")));
const objetsPorte = new Map();
const envPorte = environnement({ PHOTOS: {
  get: async (cle) => (objetsPorte.has(cle) ? { body: new Blob([objetsPorte.get(cle)]).stream() } : null),
} });
await statut("sans objet de porte, le site reste ouvert", porteWorker.fetch(requete("/"), envPorte), 200);
objetsPorte.set("acces/porte-marbella.json", JSON.stringify({ actif: true, empreinte: await empreintePorte("Riviera-2027") }));
oublierPorte();
await statut("porte fermée : l'accueil demande le mot de passe", porteWorker.fetch(requete("/"), envPorte), 401);
await statut("une fiche aussi", porteWorker.fetch(requete("/property/marbella-villa-marbella"), envPorte), 401);
await statut("Marbella : une adresse encodée renvoie à sa forme propre", porteWorker.fetch(requete("/cadena%73/cartes.json"), envPorte), 301);
objetsPorte.set("acces/ouverture-geneve.json", JSON.stringify({ ouvert: true }));
oublierPorte();
await statut("Genève ouvert n'ouvre pas Marbella fermé", porteWorker.fetch(requete("/"), envPorte), 401);
objetsPorte.delete("acces/ouverture-geneve.json");
oublierPorte();
await statut("une photo aussi", porteWorker.fetch(requete("/images/marbella-villa-liora-01.jpg"), envPorte), 401);
await statut("la vidéo de la page du mot de passe passe", porteWorker.fetch(requete("/videos/marbella-bienvenue-1080.mp4"), envPorte), 200);
await statut("mauvais mot de passe", porteWorker.fetch(connexion({ pass: "faux-faux", path: "/" }), envPorte), 401);
const entree = await statut("bon mot de passe", porteWorker.fetch(connexion({ pass: "Riviera-2027", path: "/en/" }), envPorte), 303);
const cookiePorte = (entree.headers.get("Set-Cookie") || "").split(";")[0];
vrai("le cookie ne porte pas le mot de passe", cookiePorte.startsWith("mp_porte=") && !cookiePorte.includes("Riviera"));
vrai("et renvoie où le visiteur allait", entree.headers.get("Location") === "/en/");
await statut("avec le cookie, le site s'ouvre", porteWorker.fetch(requete("/", { headers: { Cookie: cookiePorte } }), envPorte), 200);
await statut("le cookie de la préversion du .ch n'ouvre rien ici", porteWorker.fetch(requete("/", { headers: { Cookie: COOKIE_SITE } }), envPorte), 401);
objetsPorte.set("acces/porte-marbella.json", JSON.stringify({ actif: false, empreinte: "" }));
oublierPorte();
await statut("porte rouverte : plus de mot de passe", porteWorker.fetch(requete("/"), envPorte), 200);
await statut("un mandat confidentiel reste fermé, porte ouverte ou non", porteWorker.fetch(requete(FICHE), envPorte), 503);

console.log("\nla porte du site Dubaï, la même mécanique (15.11.2026)");
const dossierDubai = fs.mkdtempSync(path.join(os.tmpdir(), "mp-porte-dubai-"));
fs.cpSync(path.join(dossierPorte, "gestion"), path.join(dossierDubai, "gestion"), { recursive: true });
fs.cpSync(path.join(dossierPorte, "rendu"), path.join(dossierDubai, "rendu"), { recursive: true });
fs.writeFileSync(path.join(dossierDubai, "_worker.js"), source);
// Le site.mjs de Dubaï, le fond de la page du mot de passe réduit à une photo (sans vidéo de bienvenue).
ecrireSiteMjs(dossierDubai, "dubai", (site) => { site.bienvenue = null; site.fond_porte = "dubai-fond-01.jpg"; });
const dubaiWorker = (await import(pathToFileURL(path.join(dossierDubai, "_worker.js")))).default;
const { oublierAcces: oublierDubai } = await import(pathToFileURL(path.join(dossierDubai, "gestion", "acces.mjs")));
objetsPorte.set("acces/porte-marbella.json", JSON.stringify({ actif: true, empreinte: await empreintePorte("Riviera-2027") }));
oublierDubai();
await statut("la porte de Marbella fermée ne ferme pas Dubaï", dubaiWorker.fetch(requete("/"), envPorte), 200);
objetsPorte.set("acces/porte-dubai.json", JSON.stringify({ actif: true, empreinte: await empreintePorte("Azur-2027") }));
oublierDubai();
await statut("porte de Dubaï fermée : l'accueil demande le mot de passe", dubaiWorker.fetch(requete("/"), envPorte), 401);
await statut("la photo de la page du mot de passe passe", dubaiWorker.fetch(requete("/images/dubai-fond-01.jpg"), envPorte), 200);
await statut("le mot de passe de Marbella n'ouvre pas Dubaï", dubaiWorker.fetch(connexion({ pass: "Riviera-2027", path: "/" }), envPorte), 401);
const entreeDubai = await statut("celui de Dubaï, oui", dubaiWorker.fetch(connexion({ pass: "Azur-2027", path: "/" }), envPorte), 303);
await statut("avec son cookie, le site s'ouvre", dubaiWorker.fetch(requete("/", { headers: { Cookie: (entreeDubai.headers.get("Set-Cookie") || "").split(";")[0] } }), envPorte), 200);
objetsPorte.delete("acces/porte-dubai.json");
objetsPorte.set("acces/porte-marbella.json", JSON.stringify({ actif: false, empreinte: "" }));
oublierDubai();

console.log("\nla page du mot de passe du .ch, en anglais seulement (Greg, 14.11.2026)");
const PAGE_ANGLAISE =
  '<html lang="en"><body><main class="ac-bas">' +
  '<div class="error-message-wrapper"><div>Incorrect password. Please try again.</div></div>' +
  '<form action="/__acces" method="post"><input name="pass" type="password"/>' +
  '<input name="path" type="hidden" value="__chemin__"/></form></main></body></html>';
const envAnglais = { ...env, ASSETS: { fetch: () => new Response(PAGE_ANGLAISE, { headers: { "Content-Type": "text/html" } }) } };
const porteAnglaise = await (await statut("la porte du site, même en français",
  worker.fetch(requete("/about"), envAnglais), 401)).text();
vrai("aucune phrase ajoutée par le worker", !porteAnglaise.includes("préversion privée") && !porteAnglaise.includes("private preview"));
const refusAnglais = await (await statut("mot de passe faux",
  worker.fetch(connexion({ pass: "faux", path: "/about" }), envAnglais), 401)).text();
vrai("le refus s'affiche, en anglais", /error-message-wrapper[^>]*style="display:block"[^>]*><div>Incorrect password\.<\/div>/.test(refusAnglais));
vrai("il ne disparaît pas faute d'accroche", refusAnglais.split("error-message-wrapper").length === 2);

// ── La session du site, 5 minutes sans activité (Greg, 16.11.2026) ───────
console.log("\n— la session du site : 5 minutes, prolongée, fermée d'un clic —");
{
  const entree = await worker.fetch(connexion({ pass: MOT_DE_PASSE_SITE, path: "/" }), env);
  vrai("l'entrée ouvre une session de 5 minutes", /Max-Age=300\b/.test(entree.headers.get("Set-Cookie") || ""));
  const pageVue = await worker.fetch(avecSite("/about"), env);
  vrai("chaque page la repousse", pageVue.status === 200 && /mp_acces=[0-9a-f]{64}; Path=\/; Max-Age=300\b/.test(pageVue.headers.get("Set-Cookie") || ""));
  const s = await worker.fetch(avecSite("/__session"), env);
  vrai("/__session : connecté, et prolongé", (await s.json()).connecte === true && /Max-Age=300\b/.test(s.headers.get("Set-Cookie") || "")
    && s.headers.get("Cache-Control") === "no-store");
  const sans = await worker.fetch(requete("/__session"), env);
  vrai("/__session sans cookie : pas connecté, rien posé", (await sans.json()).connecte === false && !sans.headers.get("Set-Cookie"));
  const faux = await worker.fetch(requete("/__session", { headers: { Cookie: "mp_acces=" + "0".repeat(64) } }), env);
  vrai("un faux cookie ne vaut rien", (await faux.json()).connecte === false);
  const sortie = await worker.fetch(avecSite("/__sortie"), env);
  const poses = sortie.headers.getSetCookie ? sortie.headers.getSetCookie() : [sortie.headers.get("Set-Cookie")];
  vrai("/__sortie efface la session et ramène à l'accueil", sortie.status === 303 && sortie.headers.get("Location") === "/"
    && poses.join(" ").includes("mp_acces=; Path=/; Max-Age=0") && poses.join(" ").includes("mp_porte=; Path=/; Max-Age=0"));
  const tout = await worker.fetch(requete("/__sortie", { headers: { Cookie: COOKIE_SITE + "; mp_cadenas=abc; mp_offmarket_essai=def; autre=1" } }), env);
  const effaces = (tout.headers.getSetCookie ? tout.headers.getSetCookie() : []).join(" ");
  vrai("/__sortie ferme aussi le cadenas et les fiches off-market ouvertes, rien d'autre",
    effaces.includes("mp_cadenas=; Path=/; Max-Age=0") && /SameSite=Strict/.test(effaces) && effaces.includes("mp_offmarket_essai=; Path=/; Max-Age=0") && !effaces.includes("autre="));
  vrai("en anglais, à l'accueil anglais", (await worker.fetch(avecSite("/__sortie?l=en"), env)).headers.get("Location") === "/en/");
}

// ── fspgeneva.com, l'adresse du site depuis le 16.11.2026 ───────────
console.log("\n— fspgeneva.com : les anciennes adresses y renvoient, l'API d'Alix reste servie —");
{
  const ancien = await worker.fetch(new Request("https://fourseasonsproperties.ch/property/x?y=1"), env);
  vrai("fourseasonsproperties.ch renvoie à fspgeneva.com, à la même adresse (302 le temps de la bascule)",
    ancien.status === 302 && ancien.headers.get("Location") === "https://fspgeneva.com/property/x?y=1");
  for (const hote of ["www.fourseasonsproperties.ch", "fourseasonsproperty.ch", "fourseasonsgroup.ch"]) {
    const r = await worker.fetch(new Request(`https://${hote}/`), env);
    vrai(`${hote} aussi`, r.status === 302 && r.headers.get("Location") === "https://fspgeneva.com/");
  }
  const api = await worker.fetch(new Request("https://fourseasonsproperties.ch/api/gestion/resume", { headers: { Authorization: "Bearer " + "k".repeat(40) } }), env);
  vrai("l'API de la gestion sous l'ancien domaine, avec une clé : servie, pas renvoyée", ![301, 302, 307, 308].includes(api.status));
  const sansCle = await worker.fetch(new Request("https://fourseasonsproperties.ch/api/gestion/resume"), env);
  vrai("sans clé, elle est renvoyée comme le reste", sansCle.status === 302);
  const media = await worker.fetch(new Request("https://fourseasonsproperties.ch/videos/a.mp4?jeton=abc"), env);
  vrai("un lien signé d'Alix (?jeton=) reste servi sous l'ancien domaine, sans renvoi", ![301, 302, 308].includes(media.status));
  const envoi = await worker.fetch(new Request("https://fourseasonsproperties.ch/api/demande", { method: "POST", body: "x" }), env);
  vrai("un envoi (POST) est renvoyé en 308, qui garde la méthode", envoi.status === 308 && envoi.headers.get("Location") === "https://fspgeneva.com/api/demande");
  const www = await worker.fetch(new Request("https://www.fspgeneva.com/about"), env);
  vrai("www.fspgeneva.com renvoie à fspgeneva.com (301)", www.status === 301 && www.headers.get("Location") === "https://fspgeneva.com/about");
  const gestionHote = await worker.fetch(new Request("https://gestion.fourseasonsproperties.ch/"), env);
  vrai("la gestion garde son adresse", gestionHote.status === 302 && gestionHote.headers.get("Location").endsWith("/gestion/"));
}

// ── Genève ouvert ou fermé par Greg (16.11.2026) ─────────────
console.log("\nGenève : fermé par défaut, ouvert à tous quand Greg le veut");
{
  const { oublierAcces: oublierGeneve } = await import(pathToFileURL(path.join(path.dirname(WORKER), "gestion", "acces.mjs")));
  const objets = new Map();
  const PHOTOS = {
    get: async (cle) => objets.has(cle) ? { body: new TextEncoder().encode(objets.get(cle)) } : null,
    put: async (cle, octets) => objets.set(cle, new TextDecoder().decode(octets)),
  };
  const envGeneve = { ...env, PHOTOS };
  const ouvrir = (ouvert) => { objets.set("acces/ouverture-geneve.json", JSON.stringify({ ouvert })); oublierGeneve(); };
  const demandeGeneve = (cookie, chemin) => worker.fetch(requete("/api/demande", {
    method: "POST", headers: { ...(cookie ? { Cookie: cookie } : {}), Accept: "application/json" },
    body: new URLSearchParams({ Nom: "Jeanne Martin", Email: "jeanne@exemple.ch", chemin, langue: "fr" }),
  }), envGeneve);

  oublierGeneve();
  oublierCompteurs();
  await statut("sans objet, Genève reste fermé", worker.fetch(requete("/"), envGeneve), 401);
  objets.set("acces/ouverture-geneve.json", "illisible");
  oublierGeneve();
  await statut("un objet illisible le laisse fermé", worker.fetch(requete("/about"), envGeneve), 401);
  ouvrir(false);
  await statut("{ouvert: false} : fermé", worker.fetch(requete("/"), envGeneve), 401);
  await statut("fermé : une demande sans être entré est refusée", demandeGeneve("", "/property/cologny-demeure-de-prestige-vue-lac"), 403);

  ouvrir(true);
  const accueil = await statut("ouvert : l'accueil sans mot de passe", worker.fetch(requete("/"), envGeneve), 200);
  vrai("pas de session à prolonger, rien posé", !accueil.headers.get("Set-Cookie"));
  await statut("les pages anglaises aussi", worker.fetch(requete("/en/about"), envGeneve), 200);
  await statut("une fiche off-market garde son mot de passe", worker.fetch(requete(FICHE), envGeneve), 401);
  await statut("en anglais aussi", worker.fetch(requete(FICHE_EN), envGeneve), 401);
  await statut("et ses photos", worker.fetch(requete(PHOTO), envGeneve), 401);
  await statut("avec son cookie, la fiche s'ouvre", worker.fetch(requete(FICHE, { headers: { Cookie: COOKIE_BIEN } }), envGeneve), 200);
  await statut("la gestion reste fermée sur le site", worker.fetch(requete("/gestion/"), envGeneve), 404);
  const sessionOuverte = await worker.fetch(requete("/__session", { headers: { Cookie: COOKIE_SITE } }), envGeneve);
  vrai("/__session : rien à fermer, rien prolongé", (await sessionOuverte.json()).connecte === false && !sessionOuverte.headers.get("Set-Cookie"));
  const sansSaisie = await statut("le formulaire du site renvoie à la page, sans cookie",
    worker.fetch(connexion({ pass: "n'importe", path: "/about" }), envGeneve), 303);
  vrai("…vers la page demandée", sansSaisie.headers.get("Location") === "/about" && !sansSaisie.headers.get("Set-Cookie"));
  await statut("le mot de passe d'une fiche se vérifie toujours", worker.fetch(connexion({ pass: "faux", path: FICHE }), envGeneve), 401);
  await statut("ouvert : une demande depuis une page du site est reçue", demandeGeneve("", "/property/cologny-demeure-de-prestige-vue-lac"), 201);
  await statut("mais pas depuis une fiche off-market sans son cookie", demandeGeneve("", FICHE), 403);
  await statut("avec son cookie, oui", demandeGeneve(COOKIE_BIEN, FICHE), 201);
  const sortie = await worker.fetch(requete("/__sortie", { headers: { Cookie: COOKIE_BIEN } }), envGeneve);
  vrai("/__sortie ferme toujours les fiches ouvertes", sortie.status === 303
    && (sortie.headers.getSetCookie ? sortie.headers.getSetCookie() : []).join(" ").includes("mp_offmarket_essai=; Path=/; Max-Age=0"));

  // Une adresse encodée ou doublée (relecture du 17.11.2026) : Pages la décode avant de servir le fichier.
  const deguisees = [`${FICHE.slice(0, -1)}%74`, `/property//${BIEN_ESSAI.slug}`, `/${FICHE}`,
    `/en${FICHE.slice(0, -1)}%74`, PHOTO.replace("-off-market-", "-off%2Dmarket-"), `/cadena%73/cartes.json`, `//cadenas/cartes.json`,
    `/gestion%2Fconnexion`, `/api%2Fgestion/acces`];
  for (const chemin of deguisees) {
    const r = await worker.fetch(requete(chemin), envGeneve);
    const vers = r.headers.get("Location") || "";
    const suite = vers ? await worker.fetch(requete(vers), envGeneve) : r;
    vrai(`ouvert : ${chemin} renvoie à sa forme propre, qui reste fermée`,
      r.status === 301 && /^\/[^/]/.test(vers) && !vers.includes("%") && suite.status !== 200, `(${r.status} ${vers} puis ${suite.status})`);
  }
  for (const chemin of ["/a%ZZ", "/property/x%20y", "/%C3%A9t%C3%A9"]) {
    await statut(`ouvert : ${chemin}, sans forme propre, est introuvable`, worker.fetch(requete(chemin), envGeneve), 404);
  }
  const envoiDeguise = await worker.fetch(requete("/api%2Fdemande", { method: "POST", body: "x" }), envGeneve);
  vrai("un envoi encodé est renvoyé en 308, qui garde la méthode", envoiDeguise.status === 308 && envoiDeguise.headers.get("Location") === "/api/demande");
  vrai("pas de renvoi vers un autre site", (await worker.fetch(requete("/%2F%2Fexemple.com"), envGeneve)).headers.get("Location") === "/exemple.com");
  const avecEmpreinte = { ...envGeneve, ASSETS: { fetch: (r) => new Response("<html>accueil</html>", { headers: { "Content-Type": "text/html", ETag: '"v1"' } }) } };
  const accueilFrais = await worker.fetch(requete("/"), avecEmpreinte);
  vrai("ouvert : l'accueil n'a pas d'empreinte, un bien qu'on cache ne revient pas par le cache",
    accueilFrais.status === 200 && !accueilFrais.headers.get("ETag") && accueilFrais.headers.get("Cache-Control") === "no-cache");

  ouvrir(false);
  await statut("refermé : de nouveau le mot de passe", worker.fetch(requete("/"), envGeneve), 401);
  const fermeeDeguisee = await worker.fetch(requete("/abou%74"), envGeneve);
  vrai("fermé : une adresse encodée renvoie aussi à sa forme propre", fermeeDeguisee.status === 301 && fermeeDeguisee.headers.get("Location") === "/about");
  const revu = await statut("avec le cookie du site, la page", worker.fetch(avecSite("/about"), envGeneve), 200);
  vrai("refermé : la session de 5 minutes reprend", /mp_acces=[0-9a-f]{64}; Path=\/; Max-Age=300\b/.test(revu.headers.get("Set-Cookie") || ""));
  objets.clear();
  oublierGeneve();
}

// ── Le rendu depuis D1, derrière les mêmes portes (tâche 10) ─────────
console.log("\n— le rendu depuis D1 : RENDU=d1 —");
{
  // Une copie du worker, qui compose le SiteRendu de Genève depuis son site.mjs.
  const dossierRendu = siteDeTest(path.dirname(VRAI_WORKER));
  const workerRendu = (await import(pathToFileURL(path.join(dossierRendu, "_worker.js")))).default;
  const { signer } = await import(pathToFileURL(path.join(dossierRendu, "gestion", "serveur.mjs")));
  const { oublierAcces: oublierRendu } = await import(pathToFileURL(path.join(dossierRendu, "gestion", "acces.mjs")));

  // Le cache du rendu (caches.default), sur une Map : celui que partagent tous les visiteurs d'un point de présence.
  const table = new Map();
  globalThis.caches = { default: {
    async match(cle) { const r = table.get(String(cle)); return r ? r.clone() : undefined; },
    async put(cle, r) { table.set(String(cle), new Response(await r.text(), { status: r.status, headers: r.headers })); },
    async delete(cle) { return table.delete(String(cle)); },
  } };

  // Chaque requête préparée sur D1, pour vérifier que rien n'y est lu sans la variable.
  const espion = (db) => {
    const vues = [];
    return { vues, prepare: (sql) => (vues.push(sql), db.prepare(sql)), batch: (lot) => db.batch(lot) };
  };
  const BASE = espion(await annoncesD1());
  const SECRET = "s".repeat(40);
  const COMPTES = [{ courtier: "gregory-lyonnet", email: "gl@exemple.ch", role: "admin", hash: "x" }];
  const maintenantS = () => Math.floor(Date.now() / 1000);
  const sessionGestion = async (courtier, duree = 600, secret = SECRET) => `mp_gestion=${await signer({ c: courtier, exp: maintenantS() + duree }, secret)}`;
  const ADMIN = await sessionGestion("gregory-lyonnet");

  // Le site de Genève, le visiteur admis par le mot de passe du site. RENDU : la variable (absente par défaut) ;
  // db : la base liée sous ANNONCES (toujours liée, comme en ligne) ; assets : des fichiers du déploiement en plus.
  // ouvert : Genève ouvert à tous par Greg (acces/ouverture-geneve.json dans R2).
  const site = async (chemin, { RENDU, db = BASE, assets = {}, cookie = COOKIE_SITE, entetes = {}, w = workerRendu, ouvert = false, variables = {} } = {}) => {
    const e = environnement({ MYPROPERTIES_ACCES: MOT_DE_PASSE_SITE, GESTION_SECRET: SECRET, GESTION_COMPTES: JSON.stringify(COMPTES),
      MYPROPERTIES_OFFMARKET_PRIVE: "mot-prive", ...variables });
    if (ouvert) e.PHOTOS = { get: async (cle) => (cle === "acces/ouverture-geneve.json" ? { body: new TextEncoder().encode('{"ouvert":true}') } : null) };
    delete e.RENDU;
    delete e.ANNONCES;
    if (RENDU) e.RENDU = RENDU;
    if (db) e.ANNONCES = db;
    const deBase = e.ASSETS.fetch;
    e.ASSETS = { fetch: (r) => {
      const c = new URL(r.url).pathname;
      const trouve = assets[c] ?? assets[c + ".html"];
      return trouve !== undefined ? new Response(trouve, { headers: { "Content-Type": "text/html" } }) : deBase(r);
    } };
    return w.fetch(requete(chemin, { headers: { ...(cookie ? { Cookie: cookie } : {}), ...entetes } }), e);
  };
  const S = "cologny-villa-architecte-vue-lac";
  const trouver = (d, slug) => d.annonces.find((a) => a.slug === slug);
  const d1Apres = async (modifier) => ({ RENDU: "d1", db: await annoncesD1(modifier) });
  const masque = (slug) => (d) => { const a = trouver(d, slug); d.annonces = d.annonces.filter((x) => x !== a); d.masquees = [a, ...(d.masquees || [])]; };
  const d1AvecCache = (slug) => d1Apres(masque(slug));
  const canonique = (texte, slug) => texte.includes(`/property/${slug}" rel="canonical"`);

  // Les cas du plan.
  vrai("un fichier property/x.html resté dans le déploiement n'est jamais servi",
    (await site("/property/bien-supprime", { RENDU: "d1", assets: { "/property/bien-supprime.html": "vieux" } })).status === 404);
  vrai("un bien masqué par le cadenas rend 404", (await site("/property/" + S, await d1AvecCache(S))).status === 404);
  vrai("/rendu/ ne se sert pas", (await site("/rendu/fiche.mjs", {})).status === 404);

  // La copie restée dans le déploiement, sous chacune de ses adresses.
  const vieux = await site("/property/bien-supprime", { assets: { "/property/bien-supprime.html": "vieux" } });
  vrai("…témoin : sans la variable, le fichier du déploiement est servi", vieux.status === 200 && (await vieux.text()) === "vieux");
  const enHtml = await site("/property/bien-supprime.html", { RENDU: "d1", assets: { "/property/bien-supprime.html": "vieux" } });
  vrai("…ni sous /property/x.html", enHtml.status === 404 && !(await enHtml.text()).includes("vieux"));
  const barre = await site("/property/bien-supprime/", { RENDU: "d1", assets: { "/property/bien-supprime.html": "vieux" } });
  vrai("…ni sous /property/x/, renvoyée à son adresse", barre.status === 308 && barre.headers.get("Location") === "/property/bien-supprime");
  // Les deux en-têtes que Pages posait sur ses fichiers et sur son 404.
  const deuxEntetes = (r) => r.headers.get("X-Content-Type-Options") === "nosniff" && r.headers.get("Referrer-Policy") === "strict-origin-when-cross-origin";
  const absente = await site("/property/bien-supprime", { RENDU: "d1" });
  vrai("le 404 d'une fiche absente de D1 et le renvoi de /property/x/ portent nosniff et Referrer-Policy",
    absente.status === 404 && deuxEntetes(absente) && deuxEntetes(barre));
  const fiche = await site("/property/" + S, { RENDU: "d1" });
  vrai("RENDU=d1 : la fiche vient de D1, derrière la porte du site", fiche.status === 200 && canonique(await fiche.text(), S) && fiche.headers.get("ETag")?.startsWith('"d'));
  // Le minutage : Server-Timing sur les pages du rendu, des noms fixes et des durées, rien de la page.
  {
    const forme = (r) => (r.headers.get("Server-Timing") || "").split(", ").map((p) => p.replace(/=[\d.]+$/, "")).join(", ");
    const propre = (st) => typeof st === "string" && st.split(", ").every((p) =>
      /^(?:prives|caches|verrou|d1|fab|rendu);dur=\d+(?:\.\d)?$/.test(p));
    const f = await site("/property/" + S, { RENDU: "d1" });
    const st = f.headers.get("Server-Timing");
    vrai("Server-Timing sur une fiche : prives, caches, verrou (R2), puis d1, fab, rendu", f.status === 200
      && /^prives;dur, caches;dur, verrou;dur, d1;dur(?:, fab;dur)?, rendu;dur$/.test(forme(f)), `(${st})`);
    vrai("…sans slug, ni version, ni site", propre(st) && !st.includes(S) && !st.includes("geneve") && !st.includes(f.headers.get("ETag").slice(2, -1)));
    const a = await site("/", { RENDU: "d1" });
    vrai("…sur l'accueil : caches et verrou (R2), puis le rendu", a.status === 200
      && /^caches;dur, verrou;dur, d1;dur(?:, fab;dur)?, rendu;dur$/.test(forme(a)), `(${a.headers.get("Server-Timing")})`);
    const plan = await site("/sitemap.xml", { RENDU: "d1" });
    vrai("…sur le plan du site", plan.status === 200 && /d1;dur/.test(forme(plan)) && propre(plan.headers.get("Server-Timing")));
    const absente = await site("/property/bien-supprime", { RENDU: "d1" });
    vrai("…mais pas sur le 404 d'une fiche absente de D1, pareil à celui d'une fiche cachée par le cadenas",
      absente.status === 404 && !absente.headers.has("Server-Timing"));
    let ailleurs = true;
    for (const chemin of ["/css/myproperties.css", "/robots.txt", "/images/cologny-01-vue-lac.jpg", "/rendu/servir.mjs"]) {
      if ((await site(chemin, { RENDU: "d1" })).headers.has("Server-Timing")) ailleurs = false;
    }
    vrai("…ni hors du rendu, ni sans la variable", ailleurs && !(await site("/property/" + S, {})).headers.has("Server-Timing")
      && !(await site("/property/" + S, { RENDU: "d1", cookie: "" })).headers.has("Server-Timing"));
  }
  // Les lectures lancées ensemble (lancerLectures) : un R2 et un D1 lents, la mémoire de l'isolat vide.
  {
    const { oublierCaches: oublierCachesRendu } = await import(pathToFileURL(path.join(dossierRendu, "gestion", "cadenas.mjs")));
    const LENT = 150;
    const attendre = (ms) => new Promise((r) => setTimeout(r, ms));
    const LENTES = new Set(["acces/caches.json", "acces/verrou-geneve.json"]);
    // R2 : les deux objets lents comptés ; panne : ils lèvent.
    const r2Lent = ({ panne = false } = {}) => {
      const r2 = { lus: [], get: async (cle) => {
        if (!LENTES.has(cle)) return null;
        r2.lus.push(cle);
        await attendre(LENT);
        if (panne) throw new Error("R2 en panne");
        return null;
      } };
      return r2;
    };
    // D1 : la version lente, comptée ; panne : elle lève.
    const d1Lente = ({ panne = false } = {}) => {
      const d = { versions: 0, toutes: 0, prepare: (sql) => {
        d.toutes++;
        const q = BASE.prepare(sql);
        if (!/FROM etat/.test(sql)) return q;
        d.versions++;
        return { ...q, bind: (...x) => q.bind(...x), first: async () => { await attendre(LENT); if (panne) throw new Error("D1 en panne"); return q.first(); } };
      }, batch: (lot) => BASE.batch(lot) };
      return d;
    };
    const neuf = () => { oublierCachesRendu(); oublierRendu(); table.clear(); };
    const chrono = async (chemin, opts) => {
      const debut = Date.now();
      const r = await site(chemin, opts);
      const texte = await r.text();
      return { r, texte, duree: Date.now() - debut };
    };
    let rejets = 0;
    const compter = () => { rejets++; };
    process.on("unhandledRejection", compter);

    // L'accueil qui doit tout relire : la version, la liste des biens cachés, le verrou.
    neuf();
    const r2 = r2Lent();
    const db = d1Lente();
    const accueil = await chrono("/", { RENDU: "d1", db, variables: { PHOTOS: r2 } });
    vrai(`l'accueil qui relit tout attend la plus lente des lectures (${LENT} ms), pas leur somme (${3 * LENT} ms)`,
      accueil.r.status === 200 && accueil.duree < 2 * LENT + 60, `(${accueil.duree} ms)`);
    vrai("…chaque lecture une seule fois", r2.lus.length === 2 && new Set(r2.lus).size === 2 && db.versions === 1, `(${r2.lus.join(", ")} ; ${db.versions} version)`);
    // Les mêmes octets que la même page lue sans lenteur, la mémoire pleine.
    const temoin = await site("/", { RENDU: "d1", db, variables: { PHOTOS: r2 } });
    vrai("…la même page qu'une lecture sans attente", (await temoin.text()) === accueil.texte && temoin.status === accueil.r.status);

    // La fiche : la liste des mandats hors marché, la version, le verrou et les biens cachés, ensemble.
    neuf();
    const r2f = r2Lent();
    const dbf = d1Lente();
    const fiche = await chrono("/property/" + S, { RENDU: "d1", db: dbf, variables: { PHOTOS: r2f } });
    vrai(`une fiche qui relit tout attend la plus lente des lectures, pas leur somme`, fiche.r.status === 200 && canonique(fiche.texte, S)
      && fiche.duree < 2 * LENT + 60, `(${fiche.duree} ms)`);
    vrai("…la version lue une seule fois, pour la liste des mandats et pour le rendu", dbf.versions === 1 && r2f.lus.length === 2, `(${dbf.versions})`);

    // Rien n'est lancé pour les chemins qui n'en ont pas besoin.
    neuf();
    const r2c = r2Lent();
    const dbc = d1Lente();
    for (const chemin of ["/css/myproperties.css", "/js/x.js", "/robots.txt", "/images/charte/logo.svg"]) {
      await site(chemin, { RENDU: "d1", db: dbc, variables: { PHOTOS: r2c } });
    }
    vrai("ni R2 ni D1 lus d'avance pour /css, /js, /robots.txt, les images", r2c.lus.length === 0 && dbc.toutes === 0, `(${r2c.lus.length} R2, ${dbc.toutes} D1)`);

    // Des lectures en erreur : R2 illisible (la valeur vide, comme avant), D1 en panne (repli ou 503, comme avant).
    neuf();
    const r2p = r2Lent({ panne: true });
    const enR2 = await site("/", { RENDU: "d1", db: d1Lente(), variables: { PHOTOS: r2p } });
    vrai("R2 en erreur, lu d'avance : l'accueil sort comme avant", enR2.status === 200 && (await enR2.text()) === accueil.texte);
    neuf();
    const enD1 = await site("/", { RENDU: "d1", db: d1Lente({ panne: true }), variables: { PHOTOS: r2Lent() } });
    const enD1Fiche = await site("/property/" + S, { RENDU: "d1", db: d1Lente({ panne: true }), variables: { PHOTOS: r2Lent() } });
    await attendre(50);
    vrai("D1 en erreur, lue d'avance : 503 sans copie, comme avant, et aucun rejet non géré",
      enD1.status === 503 && enD1Fiche.status === 503 && rejets === 0, `(${enD1.status}, ${enD1Fiche.status}, ${rejets} rejet)`);
    process.off("unhandledRejection", compter);
    neuf();
  }
  const ficheHtml = await site(`/property/${S}.html`, { RENDU: "d1", assets: { [`/property/${S}.html`]: "vieux" } });
  vrai("…et sous /property/x.html, la même fiche de D1", ficheHtml.status === 200 && canonique(await ficheHtml.text(), S));
  vrai("…la porte reste fermée sans le mot de passe du site", (await site("/property/" + S, { RENDU: "d1", cookie: "" })).status === 401);
  vrai("…comme pour /rendu/ et ses habillages", (await site("/rendu/habillage/fiche.fr.mjs", { RENDU: "d1", cookie: "" })).status === 404
    && (await site("/rendu/servir.mjs", { RENDU: "d1" })).status === 404);
  const accueilD1 = await (await site("/", { RENDU: "d1" })).text();
  const accueilMasque = await (await site("/", await d1AvecCache(S))).text();
  vrai("un bien masqué quitte la grille à la requête suivante", accueilD1.includes(`href="property/${S}"`) && !accueilMasque.includes(`href="property/${S}"`));
  vrai("un bien supprimé aussi, et sa fiche rend 404", await (async () => {
    const opts = await d1Apres((d) => { d.annonces = d.annonces.filter((a) => a.slug !== S); });
    return !(await (await site("/", opts)).text()).includes(`href="property/${S}"`) && (await site("/property/" + S, opts)).status === 404;
  })());

  // Sans la variable : aucune lecture de D1, la base liée ou non.
  BASE.vues.length = 0;
  for (const chemin of ["/", "/en/", `/property/${S}`, `/en/property/${S}`, "/sitemap.xml", "/images/cologny-01-vue-lac.jpg", `/property/${S}?rendu=d1`]) {
    await site(chemin, {});
    await site(chemin, { RENDU: "statique" });
  }
  vrai("sans la variable, ni avec RENDU=statique, rien n'est lu dans D1", BASE.vues.length === 0, `(${BASE.vues.length} lectures)`);
  const statique = await site(`/property/${S}`, {});
  vrai("…le fichier du déploiement, comme avant", statique.status === 200 && (await statique.text()) === `CONTENU:/property/${S}` && statique.headers.get("x-rendu") === null);

  // ?rendu=d1 ne change plus rien, même pour l'administrateur connecté : seule la variable RENDU ouvre le rendu D1.
  BASE.vues.length = 0;
  const pourAdmin = await site(`/property/${S}?rendu=d1`, { cookie: `${COOKIE_SITE}; ${ADMIN}` });
  vrai("?rendu=d1, même pour l'administrateur : le fichier du déploiement, rien lu dans D1", pourAdmin.status === 200
    && (await pourAdmin.text()) === `CONTENU:/property/${S}` && !pourAdmin.headers.get("ETag")?.startsWith('"d') && BASE.vues.length === 0);
  vrai("…et la session de l'administrateur n'ouvre pas la porte du site", (await site(`/property/${S}?rendu=d1`, { cookie: ADMIN })).status === 401);
  // Genève ouvert à tous : la fiche de D1 n'est pas privée d'elle-même.
  oublierRendu();
  const ouverte = await site(`/property/${S}`, { RENDU: "d1", cookie: "", ouvert: true });
  vrai("Genève ouvert : la fiche de D1 d'un visiteur garde son en-tête de cache", ouverte.status === 200 && ouverte.headers.get("Cache-Control") === "public, max-age=0, must-revalidate");
  oublierRendu();

  // D1 absent ou en panne, aucune copie : 503, jamais le fichier du déploiement.
  table.clear();
  const sansBase = await site(`/property/${S}`, { RENDU: "d1", db: null, assets: { [`/property/${S}.html`]: "vieux" } });
  vrai("RENDU=d1 sans D1 ni copie : 503, sans un mot", sansBase.status === 503 && (await sansBase.text()) === "");

  // ── Les mandats hors marché lus dans D1 (bienProtege) ──
  // Un bien passé en privé dans D1, avec sa clé (son mot de passe est dans l'environnement de site()), un document et une
  // vidéo.
  const passeEnPrive = (slug) => (d) => {
    Object.assign(trouver(d, slug), { prive: true, cle_acces: "PRIVE", documents: [[`${slug}-plan-ab12.pdf`, ""]], videos: [[`${slug}.mp4`, ""]] });
  };
  const PRIVE = { MYPROPERTIES_OFFMARKET_PRIVE: "mot-prive" };
  const sitePrive = site;
  const PHOTO_S = `/images/${trouver(JSON.parse(donneeD1()), S).photos[0][0]}`;
  const prive = await d1Apres(passeEnPrive(S));
  vrai("un bien passé en privé demande son mot de passe à la requête suivante", (await site("/property/" + S, await d1Apres(passeEnPrive(S)))).status === 401);
  vrai("…en anglais aussi", (await sitePrive("/en/property/" + S, prive)).status === 401);
  for (const chemin of [PHOTO_S, `/documents/${S}-plan-ab12.pdf`, `/videos/${S}.mp4`]) {
    vrai(`…et ${chemin.split("/")[1]} : derrière son mot de passe, même avec le cookie du site`, (await sitePrive(chemin, prive)).status === 401);
  }
  const entreePrive = await workerRendu.fetch(connexion({ pass: "mot-prive", path: "/property/" + S }), { ...environnement({ ...PRIVE, MYPROPERTIES_ACCES: MOT_DE_PASSE_SITE }), RENDU: "d1", ANNONCES: prive.db });
  const cookiePrive = (entreePrive.headers.get("Set-Cookie") || "").split(";")[0];
  vrai("…son mot de passe l'ouvre", entreePrive.status === 303 && cookiePrive.startsWith("mp_offmarket_prive="));
  const ouvertePrive = await sitePrive("/property/" + S, { ...prive, cookie: cookiePrive });
  vrai("…et sert sa fiche de D1, en privé", ouvertePrive.status === 200 && canonique(await ouvertePrive.text(), S) && ouvertePrive.headers.get("Cache-Control") === "private, no-store");
  vrai("…sans la marque interne du rendu", ouvertePrive.headers.get("x-rendu-prive") === null);
  vrai("…sans la variable, le bloc du déploiement seul compte : rien ne change", (await sitePrive("/property/" + S, { db: prive.db })).status === 200);
  const essaiPublic = await d1Apres((d) => { const a = trouver(d, BIEN_ESSAI.slug); delete a.prive; delete a.cle_acces; });
  vrai("un bien redevenu public ne demande plus de mot de passe", await (async () => {
    const r1 = await site("/property/" + S, prive);
    const r2 = await site("/property/" + S, { RENDU: "d1" });
    return r1.status === 401 && r2.status === 200 && canonique(await r2.text(), S);
  })());
  vrai("…mais un bien du bloc garde sa porte, même public dans D1 (l'union)", (await site(`/property/${BIEN_ESSAI.slug}`, essaiPublic)).status === 503);
  // Sans son mot de passe dans l'environnement de site() : « Accès non configuré » (503), fermé quand même.
  vrai("…sans la variable, le bloc le garde fermé", (await site(`/property/${BIEN_ESSAI.slug}`, { db: essaiPublic.db })).status === 503);

  // D1 en panne : une base qui ne répond plus.
  const enPanne = () => ({ RENDU: "d1", db: { prepare() { throw new Error("D1 en panne"); }, batch() { throw new Error("D1 en panne"); } } });
  const plusTard = async (ms, f) => {
    const vraie = Date.now;
    Date.now = () => vraie() + ms;
    try { return await f(); } finally { Date.now = vraie; }
  };
  // Un isolat neuf : une autre copie du worker, sa mémoire vide, le même cache.
  const isolatNeuf = async () => {
    const dossier = siteDeTest(path.dirname(VRAI_WORKER));
    return (await import(pathToFileURL(path.join(dossier, "_worker.js")))).default;
  };
  const CLE_PRIVES = "https://rendu/fourseasons/geneve/prives";
  const dernierDe = (slug) => [...table.keys()].some((c) => c.endsWith(`/dernier/property/${slug}`) || c.endsWith(`/dernier/en/property/${slug}`));
  const lienDe = (slug) => [`/property/${slug}`, PHOTO_S, `/documents/${slug}-plan-ab12.pdf`, `/videos/${slug}.mp4`];
  const tousEn401 = async (w, opts = enPanne()) => {
    for (const c of lienDe(S)) if ((await site(c, { ...opts, w })).status !== 401) return false;
    return true;
  };
  // P : une fiche publique de Genève, autre que S.
  const P = prive.db.prepare("SELECT slug FROM annonces WHERE site = 'geneve' AND slug <> ? AND json_extract(resume, '$.prive') IS NULL ORDER BY rang LIMIT 1").bind(S);
  const PUBLIQUE = (await P.first()).slug;

  // La liste connue : S privé, lu dans D1 et rangé dans le cache ; P publique, servie et gardée.
  table.clear();
  vrai("S privé, lu dans D1 : la liste est rangée dans le cache", (await site("/property/" + S, prive)).status === 401 && table.has(CLE_PRIVES));
  vrai("…P publique, servie et gardée", (await site("/property/" + PUBLIQUE, prive)).status === 200 && dernierDe(PUBLIQUE));
  const ouverteAvant = await site("/property/" + S, { ...prive, cookie: cookiePrive });
  vrai("I1 : la fiche privée ouverte par son mot de passe n'a jamais de dernière copie", ouverteAvant.status === 200 && canonique(await ouverteAvant.text(), S)
    && !dernierDe(S) && (await site("/en/property/" + S, { ...prive, cookie: cookiePrive })).status === 200 && !dernierDe(S));

  // Une panne avec une liste connue.
  const pPanne = await site("/property/" + PUBLIQUE, enPanne());
  vrai("D1 en panne, liste connue : la fiche publique vient de sa copie", pPanne.status === 200 && canonique(await pPanne.text(), PUBLIQUE));
  vrai("…le bien privé demande son mot de passe, photo, document et vidéo compris", await tousEn401(workerRendu));
  vrai("…et 10 minutes plus tard, rien n'expire", await plusTard(10 * 60 * 1000, async () => (await tousEn401(workerRendu))
    && (await site("/property/" + PUBLIQUE, enPanne())).status === 200));
  vrai("…ouverte par son mot de passe pendant la panne, la fiche privée rend 503, jamais une copie",
    (await site("/property/" + S, { ...enPanne(), cookie: cookiePrive })).status === 503);
  {
    // La même base en panne pour plusieurs requêtes : l'échec est retenu (rendu/servir.mjs), D1 n'est plus lue.
    const panne = enPanne();
    let lectures = 0;
    const lire = panne.db.prepare;
    panne.db.prepare = (...x) => { lectures++; return lire(...x); };
    const r1 = await site("/property/" + PUBLIQUE, panne);
    const lu = lectures;
    const r2 = await site("/property/" + PUBLIQUE, panne);
    const r3 = await site("/property/" + S, { ...panne, cookie: cookiePrive });
    vrai("D1 en panne, échec retenu : la fiche publique vient de sa copie sans relire D1", r1.status === 200 && r2.status === 200
      && canonique(await r2.text(), PUBLIQUE) && lectures === lu && /d1;dur=0, rendu;dur=/.test(r2.headers.get("Server-Timing") || ""));
    vrai("…et la fiche privée, par sa porte, rend toujours 503, jamais une copie", r3.status === 503 && (await r3.text()) === "" && lectures === lu);
  }

  // Un isolat neuf pendant la panne : la liste reprise dans le cache.
  const neuf = await isolatNeuf();
  vrai("un isolat neuf pendant la panne reprend la liste du cache : le bien privé garde sa porte", await tousEn401(neuf));
  const pNeuf = await site("/property/" + PUBLIQUE, { ...enPanne(), w: neuf });
  vrai("…et la fiche publique vient de sa copie", pNeuf.status === 200 && canonique(await pNeuf.text(), PUBLIQUE));

  // Aucune liste connue : ni en mémoire ni dans le cache.
  table.delete(CLE_PRIVES);
  const vide = await isolatNeuf();
  const sansListe = await site("/property/" + S, { ...enPanne(), w: vide });
  vrai("aucune liste connue : une fiche sans copie rend 503, sans la page « Accès non configuré »", sansListe.status === 503 && (await sansListe.text()) === "");
  const avecCopie = await site("/property/" + PUBLIQUE, { ...enPanne(), w: vide });
  vrai("…une fiche avec sa copie aussi, sans la copie", avecCopie.status === 503 && (await avecCopie.text()) === "" && avecCopie.headers.get("Cache-Control") === "no-store");
  vrai("…un mandat du bloc garde sa porte", (await site(FICHE, { ...enPanne(), w: vide })).status !== 200);

  // I1 : un bien privé ouvert, puis masqué ou supprimé dans D1 (liste relue), puis D1 en panne. Masqué, il reste dans
  // la liste pour ses fichiers ; sa fiche n'a plus de porte, et le rendu ne la fabrique pas.
  const masquePrive = await d1Apres((d) => { passeEnPrive(S)(d); masque(S)(d); });
  // Une autre version que celle des bases d'essai précédentes (voir sansS) : le cache du rendu ne ressert pas leur fiche.
  await masquePrive.db.prepare("UPDATE etat SET valeur = valeur + 200 WHERE cle = 'version'").run();
  const fichiersEn401 = async (opts) => {
    for (const c of lienDe(S).slice(1)) if ((await site(c, opts)).status !== 401) return false;
    return true;
  };
  vrai("I1 : S masqué dans D1 reste dans la liste : sa fiche rend 404, ses fichiers gardent sa porte",
    (await site("/property/" + S, masquePrive)).status === 404 && await fichiersEn401(masquePrive));
  vrai("…puis D1 en panne : ni sa fiche ni ses fichiers en 200", await fichiersEn401(enPanne())
    && (await site("/property/" + S, { ...enPanne(), cookie: COOKIE_SITE })).status !== 200);
  // Un isolat neuf relit la liste dans le cache, marque comprise : les fichiers de S gardent sa porte, sa fiche va au
  // rendu, qui n'a ni D1 ni copie (503).
  const neufMasque = await isolatNeuf();
  vrai("…un isolat neuf reprend la liste du cache avec la marque", await fichiersEn401({ ...enPanne(), w: neufMasque })
    && (await site("/property/" + S, { ...enPanne(), w: neufMasque })).status === 503);
  // Masqué ou archivé dans D1, un mandat hors marché n'a plus de fiche (404), sans acces/caches.json dans R2 comme avec
  // un R2 qui lève : la liste de D1 en décide seule. Ses photos, ses documents et ses vidéos gardent sa porte.
  {
    const { oublierCaches } = await import(pathToFileURL(path.join(dossierRendu, "gestion", "cadenas.mjs")));
    const R2_EN_PANNE = { get: async () => { throw new Error("R2 en panne"); } };
    const archivePrive = await d1Apres((d) => { passeEnPrive(S)(d); masque(S)(d); d.masquees.find((a) => a.slug === S).archivee = true; });
    await archivePrive.db.prepare("UPDATE etat SET valeur = valeur + 300 WHERE cle = 'version'").run();
    const statuts = [];
    for (const opts of [masquePrive, archivePrive]) {
      for (const variables of [{}, { PHOTOS: R2_EN_PANNE }]) {
        for (const chemin of [`/property/${S}`, `/en/property/${S}`]) {
          for (const biscuits of [COOKIE_SITE, `${COOKIE_SITE}; ${cookiePrive}`]) {
            oublierCaches();
            statuts.push((await site(chemin, { ...opts, variables, cookie: biscuits })).status);
          }
        }
      }
    }
    vrai("masqué ou archivé dans D1, un mandat hors marché n'a plus de fiche : 404, en anglais aussi, sans caches.json ou R2 en panne, cookie du bien ou non",
      statuts.every((s) => s === 404), `(${statuts.join(", ")})`);
    // Sans aucun cookie, à Genève : la porte du site, la même que pour un slug qui n'existe pas.
    const INCONNU = "bien-qui-n-existe-pas";
    const commeInconnu = [];
    for (const opts of [masquePrive, archivePrive]) {
      const [r, t] = [await site(`/property/${S}`, { ...opts, cookie: "" }), await site(`/property/${INCONNU}`, { ...opts, cookie: "" })];
      const memePage = (await r.text()).replaceAll(S, INCONNU) === (await t.text());
      commeInconnu.push(`${r.status}/${t.status}${memePage ? "" : " autre page"}`);
    }
    vrai("…sans aucun cookie, sa fiche répond comme celle d'un slug qui n'existe pas",
      commeInconnu.every((v) => v === "401/401"), `(${commeInconnu.join(", ")})`);
    // Son mot de passe envoyé vers sa fiche : aucun cookie de bien.
    const poses = [];
    for (const opts of [masquePrive, archivePrive]) {
      const e = { ...environnement({ ...PRIVE, MYPROPERTIES_ACCES: MOT_DE_PASSE_SITE }), RENDU: "d1", ANNONCES: opts.db };
      const r = await workerRendu.fetch(connexion({ pass: "mot-prive", path: "/property/" + S }), e);
      poses.push(`${r.status} ${r.headers.get("Set-Cookie") || "sans cookie"}`);
    }
    vrai("…son mot de passe ne pose aucun cookie de bien", poses.every((p) => !/mp_(bien|offmarket)_/.test(p)), `(${poses.join(", ")})`);
    vrai("…ses photos, ses documents et ses vidéos gardent sa porte, masqué ou archivé, R2 en panne aussi",
      await fichiersEn401(masquePrive) && await fichiersEn401(archivePrive) && await fichiersEn401({ ...archivePrive, variables: { PHOTOS: R2_EN_PANNE } }));
    oublierCaches();
  }
  const sansS = await d1Apres((d) => { d.annonces = d.annonces.filter((a) => a.slug !== S); });
  // Une autre version que celle des bases d'essai précédentes (toutes sorties de la même écriture) : en ligne, une seule
  // base, dont la version avance à chaque écriture.
  await sansS.db.prepare("UPDATE etat SET valeur = valeur + 100 WHERE cle = 'version'").run();
  const rS = await site("/property/" + S, sansS);
  vrai("I1 : S supprimé dans D1, sa fiche rend 404", rS.status === 404 && !dernierDe(S));
  const supprimePanne = await site("/property/" + S, enPanne());
  vrai("…puis D1 en panne : sa fiche ne sort pas, 503", supprimePanne.status === 503 && !canonique(await supprimePanne.text(), S));

  // La liste redevient celle de la base saine.
  await site("/property/" + S, { RENDU: "d1" });

  // Aucune liste des biens privés connue (Julien, 17.12.2026 : 503 tant qu'aucune liste n'est connue). Un isolat neuf,
  // rien dans le cache, et un D1 qui refuse les résumés de Dubaï, que la liste lit avec ceux des autres sites : le rendu
  // de Genève, lui, répond (l'accueil, la fiche de S, privée dans cette base).
  const sansDubai = (db) => ({
    prepare: (sql) => {
      const requete = db.prepare(sql);
      if (!/^SELECT resume FROM/.test(sql)) return requete;
      return { bind: (cle, ...reste) => { if (cle === "dubai") throw new Error("résumés de Dubaï illisibles"); return requete.bind(cle, ...reste); } };
    },
    batch: (lot) => db.batch(lot),
  });
  const nomsDesPhotos = trouver(JSON.parse(donneeD1()), S).photos.map((p) => p[0]);
  const PHOTO_PUBLIQUE = `/images/${trouver(JSON.parse(donneeD1()), PUBLIQUE).photos[0][0]}`;
  {
    table.clear();
    const neufSansListe = await isolatNeuf();
    const listeIllisible = { RENDU: "d1", db: sansDubai(prive.db), w: neufSansListe };
    const vide503 = async (r) => r.status === 503 && (await r.text()) === "" && r.headers.get("Cache-Control") === "no-store";
    const r = await site("/property/" + S, listeIllisible);
    const corps = await r.text();
    vrai("liste des privés inconnue : la fiche privée rend 503, sans la page ni ses photos", r.status === 503 && corps === ""
      && r.headers.get("Cache-Control") === "no-store" && !canonique(corps, S) && !nomsDesPhotos.some((n) => corps.includes(n)));
    vrai("…en anglais aussi", await vide503(await site("/en/property/" + S, listeIllisible)));
    vrai("…ni sous /property/x.html", await vide503(await site(`/property/${S}.html`, listeIllisible)));
    vrai("…ni copie gardée, ni marque interne qui sorte", !dernierDe(S) && r.headers.get("x-rendu-prive") === null);
    vrai("…le cookie du bien n'y change rien : sa porte n'est pas reconnue",
      await vide503(await site("/property/" + S, { ...listeIllisible, cookie: `${COOKIE_SITE}; ${cookiePrive}` })));
    vrai("…une fiche publique rend 503", await vide503(await site("/property/" + PUBLIQUE, listeIllisible)));
    let fichiers503 = true;
    for (const c of [...lienDe(S).slice(1), PHOTO_PUBLIQUE]) if (!(await vide503(await site(c, listeIllisible)))) fichiers503 = false;
    vrai("…une photo, un document et une vidéo d'un bien rendent 503", fichiers503);
    const accueil = await site("/", listeIllisible);
    vrai("…l'accueil sort normalement", accueil.status === 200 && (await accueil.text()).includes(`href="property/${PUBLIQUE}"`));
    vrai("…un bien de BIENS_PROTEGES garde sa porte (401 sans son mot de passe)",
      (await site(FICHE, { ...listeIllisible, variables: { MYPROPERTIES_OFFMARKET_ESSAI: MOT_DE_PASSE } })).status === 401);
    vrai("…le mot de passe d'un bien ne s'essaie pas, 503",
      await vide503(await neufSansListe.fetch(connexion({ pass: "mot-prive", path: "/property/" + S }), { ...environnement({ ...PRIVE, MYPROPERTIES_ACCES: MOT_DE_PASSE_SITE }), RENDU: "d1", ANNONCES: sansDubai(prive.db) })));
    // Une liste connue : la fiche publique sort ; ensuite, même D1 en échec, l'union de la liste gardée.
    const publique = await site("/property/" + PUBLIQUE, { ...prive, w: neufSansListe });
    vrai("dès qu'une liste est connue, la fiche publique sort", publique.status === 200 && canonique(await publique.text(), PUBLIQUE)
      && publique.headers.get("x-rendu-prive") === null);
    vrai("…et reste servie avec la liste gardée, D1 de nouveau en échec", (await site("/property/" + PUBLIQUE, listeIllisible)).status === 200
      && (await site("/property/" + S, listeIllisible)).status === 401);
    // Le mot de passe du bien ouvre sa fiche, par sa porte.
    const parSaPorte = await site("/property/" + S, { ...prive, w: neufSansListe, cookie: cookiePrive });
    vrai("…avec le mot de passe du bien, par sa porte, la page sort", parSaPorte.status === 200 && canonique(await parSaPorte.text(), S)
      && parSaPorte.headers.get("Cache-Control") === "private, no-store" && parSaPorte.headers.get("x-rendu-prive") === null);
  }
  {
    // Une liste connue mais en retard (S public quand elle a été lue, privé depuis dans D1, qui refuse les résumés) :
    // la fiche de S se fabrique privée, et seule la porte de son bien la sert.
    table.clear();
    const enRetard = await isolatNeuf();
    vrai("liste en retard : lue quand S était public", (await site("/property/" + PUBLIQUE, { RENDU: "d1", w: enRetard })).status === 200);
    const r = await site("/property/" + S, { RENDU: "d1", db: sansDubai(prive.db), w: enRetard });
    const corps = await r.text();
    vrai("…S passé privé : sa fiche rend 503 hors de sa porte, sans la page", r.status === 503 && corps === "" && !canonique(corps, S)
      && r.headers.get("x-rendu-prive") === null && !dernierDe(S));
    vrai("…ni minutage : rien n'y dit que la fiche existe", !r.headers.has("Server-Timing"));
  }

  delete globalThis.caches;
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  console.log("Échecs : " + echecs.join(", "));
  process.exit(1);
}
