// Les fichiers dans la nouvelle gestion (19.11.2026) : retirer un PDF, écrire les légendes des photos.
//
// Par le worker entier, avec la fausse API GitHub et le faux R2 (tests/gestion-faux.mjs).
//
// Usage : node tests/gestion-fichiers.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { fauxGithub, fauxR2, fauxGemini, JPEG } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const GESTION = "https://gestion.fourseasonsproperties.ch";
const MDP = "mot-de-passe-de-test";
const COMPTES = [{ courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: await fabriquerHash(MDP) }];
const env = () => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30),
  PHOTOS: fauxR2(), ASSETS: { fetch: () => new Response("absent", { status: 404 }) },
});
const req = (chemin, options = {}) => new Request(GESTION + chemin, options);
const connexion = await worker.fetch(req("/gestion/connexion", { method: "POST", body: new URLSearchParams({ email: "gl@fourseasonsgroup.ch", pass: MDP }) }), env());
const ENTETES = { Cookie: (connexion.headers.get("Set-Cookie") || "").split(";")[0], Origin: GESTION, "Content-Type": "application/json" };

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

let gh;
async function appel(methode, chemin, corps) {
  const r = await worker.fetch(req(`/api/gestion/annonces/${chemin}`, { method: methode, headers: ENTETES, body: JSON.stringify(corps) }), env());
  return { status: r.status, corps: await r.json().catch(() => null) };
}
const annonce = (slug) => gh.donnees().annonces.find((a) => a.slug === slug);
const ligne = (a, l) => { const i = a.details.findIndex((d) => d[0] === l); return i < 0 ? null : [a.details[i][1], a.en.details[i]]; };
const aligne = (a) => a.details.length === a.en.details.length;

const gemini = fauxGemini();
gh = fauxGithub(RACINE);
const AVEC_PDF = gh.donnees().annonces.find((a) => (a.documents || []).length).slug;
const fichierPdf = annonce(AVEC_PDF).documents[0][0];

console.log("Retirer un PDF");
cas("un numéro absent est refusé", (await appel("DELETE", `${AVEC_PDF}/documents`, { numero: 9 })).status === 400);
let r = await appel("DELETE", `${AVEC_PDF}/documents`, { numero: 1 });
let a = annonce(AVEC_PDF);
cas("le PDF sort de l'annonce et de sa traduction", r.status === 200 && !(a.documents || []).length && !(a.en.documents || []).length);
cas("et de la liste R2", !gh.r2().split("\n").includes(`documents/${fichierPdf}`));
cas("la réponse rend l'annonce à jour", r.corps.annonce && !(r.corps.annonce.documents || []).length);

console.log("Les légendes");
const COLOGNY = "cologny-demeure-de-prestige-vue-lac";
const [f1, f2] = annonce(COLOGNY).photos.map(([f]) => f);
cas("une photo inconnue est refusée", (await appel("PUT", `${COLOGNY}/legendes`, { legendes: { "autre.jpg": "X" } })).status === 400);
r = await appel("PUT", `${COLOGNY}/legendes`, { legendes: { [f1]: "Le salon face au lac", [f2]: "La piscine" } });
a = annonce(COLOGNY);
cas("la légende française change", r.status === 200 && a.photos[0][1] === "Le salon face au lac" && a.photos[1][1] === "La piscine");
cas("l'anglais se traduit, à la même place", a.en.photos[0] === "EN: Le salon face au lac" && a.en.photos[1] === "EN: La piscine" && a.en.photos.length === a.photos.length);
cas("une seule traduction pour les deux", gemini.appels.length === 1);
r = await appel("PUT", `${COLOGNY}/legendes`, { legendes: { [f2]: "" } });
a = annonce(COLOGNY);
cas("vidée, elle reprend « titre, photo n »", r.status === 200 && a.photos[1][1] === `${a.titre}, photo 2` && a.en.photos[1] === `${a.en.titre}, photo 2`);
cas("rien de changé est refusé", (await appel("PUT", `${COLOGNY}/legendes`, { legendes: { [f1]: "Le salon face au lac" } })).status === 400);
gemini.panne = true;
cas("traduction en panne : rien n'est écrit", (await appel("PUT", `${COLOGNY}/legendes`, { legendes: { [f1]: "Autre" } })).status === 502 && annonce(COLOGNY).photos[0][1] === "Le salon face au lac");

console.log("Une annonce masquée");
gemini.panne = false;
gh = fauxGithub(RACINE);
const MASQUEE = gh.donnees().annonces.find((x) => !x.prive && x.photos.length > 2).slug;
const masquee = () => (gh.donnees().masquees || []).find((x) => x.slug === MASQUEE);
r = await appel("PUT", `${MASQUEE}/visibilite`, { masquee: true });
cas("on la masque", r.status === 200 && !!masquee());
const sha = (await (await worker.fetch(req("/api/gestion/donnees", { headers: ENTETES }), env())).json()).sha;
r = await appel("PUT", MASQUEE, { sha, champs: { titre: "Retouchée en coulisse" } });
cas("elle se modifie, et reste masquée", r.status === 200 && masquee()?.titre === "Retouchée en coulisse" && r.corps.annonce.masquee === true);
const photosAvant = masquee().photos.map(([f]) => f);
r = await appel("PUT", `${MASQUEE}/photos`, { avant: photosAvant, photos: [photosAvant[1], photosAvant[0], ...photosAvant.slice(2)] });
cas("ses photos se rangent", r.status === 200 && masquee().photos[0][0] === photosAvant[1] && r.corps.enLigne === false);
const lot = new FormData();
lot.append("fichier", new Blob([JPEG]), "nouvelle.jpg");
const ajout = await worker.fetch(req(`/api/gestion/annonces/${MASQUEE}/photos`, { method: "POST", headers: { Cookie: ENTETES.Cookie, Origin: GESTION }, body: lot }), env());
cas("une photo s'y ajoute, sans la mettre en ligne", ajout.status === 201 && (await ajout.json()).enLigne === false && masquee().photos.length === photosAvant.length + 1);
r = await appel("PUT", `${MASQUEE}/acces`, { prive: true, motDePasse: "Coulisse-2026" });
cas("elle passe en privé sans revenir sur le site", r.status === 200 && masquee()?.prive === true && r.corps.annonce.masquee === true
  && !gh.donnees().annonces.some((x) => x.slug === MASQUEE));
r = await appel("PUT", `${MASQUEE}/visibilite`, { masquee: false });
cas("puis revient, privée", r.status === 200 && gh.donnees().annonces.find((x) => x.slug === MASQUEE)?.prive === true);

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
