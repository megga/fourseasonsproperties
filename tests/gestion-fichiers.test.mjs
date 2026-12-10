// Les fichiers dans la nouvelle gestion (19.11.2026) : retirer un PDF, écrire les légendes des photos. Les documents
// de tout type (Greg, 10.12.2026) : pièces internes, publier et ramener en interne, renommer, retirer, effacer un bien.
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
const SITE_DIR = SITE;
const { fauxGithub, fauxR2, fauxGemini, JPEG, PNG, PDF } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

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
gemini.appels.length = 0;
r = await appel("PUT", `${COLOGNY}/legendes`, { legendesEn: { [f1]: "The drawing room" } });
a = annonce(COLOGNY);
cas("une légende anglaise seule se prend telle quelle, sans traduction",
  r.status === 200 && gemini.appels.length === 0 && a.en.photos[0] === "The drawing room" && a.photos[0][1] === "Le salon face au lac");
r = await appel("PUT", `${COLOGNY}/legendes`, { legendes: { [f1]: "Le grand salon", [f2]: "La terrasse" }, legendesEn: { [f1]: "The great room" } });
a = annonce(COLOGNY);
cas("français et anglais ensemble : l'anglais donné n'est pas retraduit, l'autre l'est",
  r.status === 200 && a.photos[0][1] === "Le grand salon" && a.en.photos[0] === "The great room" && a.en.photos[1] === "EN: La terrasse"
  && JSON.stringify(gemini.appels.at(-1).description) === JSON.stringify([["liste", ["La terrasse"]]]));
cas("une légende anglaise d'une photo inconnue est refusée", (await appel("PUT", `${COLOGNY}/legendes`, { legendesEn: { "autre.jpg": "X" } })).status === 400);
gemini.panne = true;
cas("traduction en panne : rien n'est écrit", (await appel("PUT", `${COLOGNY}/legendes`, { legendes: { [f1]: "Autre" } })).status === 502 && annonce(COLOGNY).photos[0][1] === "Le grand salon");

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

// ─── Les documents de tout type (Greg, 10.12.2026) ──────────────
// Un seul R2 pour toute la suite : les objets doivent survivre d'une requête à l'autre.
{
  const R2 = fauxR2();
  const CLE_ALIX = "cle-alix-de-test-0123456789-abcdefghij";
  const envP = () => ({ ...env(), PHOTOS: R2, GESTION_ALIX_CLE: CLE_ALIX, GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch", MYPROPERTIES_ACCES: "site-de-test" });
  gh = fauxGithub(RACINE);
  fauxGemini();
  const BIEN = "cologny-demeure-de-prestige-vue-lac";
  const API = `/api/gestion/annonces/${BIEN}`;
  const brut = async (methode, chemin, { corps, entetes = {} } = {}) => {
    const rep = await worker.fetch(req(chemin, { method: methode, headers: { Cookie: ENTETES.Cookie, Origin: GESTION, ...entetes }, body: corps }), envP());
    return rep;
  };
  const jsonDe = async (rep) => ({ status: rep.status, corps: await rep.json().catch(() => null), entetes: rep.headers });
  const deposer = async (octets, nom, slug = BIEN) => jsonDe(await brut("POST", `/api/gestion/annonces/${slug}/pieces?nom=${encodeURIComponent(nom)}`, { corps: octets }));
  const prive = async (slug = BIEN) => (await jsonDe(await brut("GET", `/api/gestion/annonces/${slug}/prive`))).corps;
  const octets = (...parts) => {
    const morceaux = parts.map((p) => (typeof p === "string" ? new TextEncoder().encode(p) : Uint8Array.from(p)));
    const sortie = new Uint8Array(morceaux.reduce((n, m) => n + m.length, 0) + 32);
    let i = 0;
    for (const m of morceaux) { sortie.set(m, i); i += m.length; }
    return sortie;
  };
  const ftyp = (marque) => octets([0, 0, 0, 24], "ftyp", marque);
  const ZIP = [0x50, 0x4b, 0x03, 0x04], OLE = [0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1];
  const config = () => JSON.stringify(Object.entries(gh.fichiers).sort());
  const commitsAvant = gh.commits.length;
  const configAvant = config();

  console.log("Documents : chaque type accepté");
  const ACCEPTES = [
    [PDF, "Plan du rez.pdf", "application/pdf", "PDF", "pdf"],
    [JPEG, "photo_facade.jpg", "image/jpeg", "Photo", "jpg"],
    [PNG, "plan-etage-2.png", "image/png", "Photo", "png"],
    [octets("RIFF", [0, 0, 0, 0], "WEBP"), "vue.webp", "image/webp", "Photo", "webp"],
    [ftyp("heic"), "IMG_0001.HEIC", "image/heic", "Photo", "heic"],
    [ftyp("mif1"), "image.heif", "image/heif", "Photo", "heif"],
    [ftyp("isom"), "visite.mp4", "video/mp4", "Vidéo", "mp4"],
    [ftyp("qt  "), "drone.mov", "video/quicktime", "Vidéo", "mov"],
    [octets(ZIP), "Bail-signé.docx", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "Word", "docx"],
    [octets(ZIP), "charges_2026.xlsx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "Excel", "xlsx"],
    [octets(ZIP), "presentation.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation", "PowerPoint", "pptx"],
    [octets(OLE), "ancien.doc", "application/msword", "Word", "doc"],
    [octets(OLE), "ancien.xls", "application/vnd.ms-excel", "Excel", "xls"],
    [octets(OLE), "ancien.ppt", "application/vnd.ms-powerpoint", "PowerPoint", "ppt"],
  ];
  const deposees = {};
  for (const [o, nom, type, genre, ext] of ACCEPTES) {
    const d = await deposer(o, nom);
    const p = d.corps?.piece;
    deposees[ext] = p;
    cas(`${nom} : ${genre}, ${type}`, d.status === 201 && p.type === type && p.genre === genre && p.fichier.endsWith("." + ext)
      && p.fichier.startsWith(BIEN + "-") && p.poids === o.length && !Number.isNaN(Date.parse(p.date))
      && R2.objets.get(`interne/${BIEN}/${p.fichier}`)?.type === type);
  }
  cas("le titre vient du nom d'origine, nettoyé", deposees.docx.titre === "Bail signé" && deposees.xlsx.titre === "Charges 2026" && deposees.png.titre === "Plan etage 2");
  cas("la réponse rend toute la liste, dans l'ordre du dépôt", (await deposer(PDF, "dernier.pdf")).corps.pieces.at(-1).titre === "Dernier");

  console.log("Documents : les refus");
  const refus = async (o, nom) => (await deposer(o, nom));
  let d = await refus(octets("<!DOCTYPE html><html><script>alert(1)</script>"), "page.html");
  cas("HTML : 415", d.status === 415 && d.corps.erreur === "Ce type de fichier n'est pas accepté.");
  cas("SVG : 415", (await refus(octets('<svg xmlns="http://www.w3.org/2000/svg"><script/></svg>'), "logo.svg")).status === 415);
  cas("HTML déguisé en PDF par son nom : 415", (await refus(octets("<html>"), "faux.pdf")).status === 415);
  cas("un zip quelconque : 415", (await refus(octets(ZIP), "archive.zip")).status === 415);
  cas("un zip sans extension Office : 415", (await refus(octets(ZIP), "bail.docx.exe")).status === 415);
  cas("un OLE nommé .docx : 415", (await refus(octets(OLE), "x.docx")).status === 415);
  cas("un exécutable : 415", (await refus(octets("MZ", [0x90, 0]), "setup.exe")).status === 415);
  cas("une image AVIF (ftyp inconnu) : 415", (await refus(ftyp("avif"), "a.avif")).status === 415);
  cas("vide : 400", (await refus(new Uint8Array(0), "vide.pdf")).status === 400);
  const lourd = new Uint8Array(30 * 1024 * 1024 + 1);
  lourd.set(PDF);
  d = await refus(lourd, "gros.pdf");
  cas("plus de 30 Mo : 413", d.status === 413 && d.corps.erreur === "Fichier trop lourd : 30 Mo au plus.");
  lourd.set(ftyp("isom"));
  d = await refus(lourd, "grosse.mp4");
  cas("une vidéo de plus de 30 Mo : renvoyée au panneau Vidéos", d.status === 413 && d.corps.erreur === "Une vidéo de plus de 30 Mo va dans le panneau Vidéos.");
  const pleins = "geneve-studio-champel";
  for (let i = 0; i < 50; i++) await deposer(PDF, `p${i}.pdf`, pleins);
  d = await deposer(PDF, "un-de-trop.pdf", pleins);
  cas("50 pièces internes au plus", d.status === 400 && d.corps.erreur === "50 documents internes au plus par bien." && (await prive(pleins)).pieces.length === 50);

  console.log("Documents : une pièce interne reste hors du dépôt");
  cas("aucun commit", gh.commits.length === commitsAvant);
  cas("config/ inchangé", config() === configAvant);
  cas("rien sous documents/ dans R2", ![...R2.objets.keys()].some((k) => k.startsWith("documents/")));
  cas("le coffre est chiffré : aucun titre en clair", !new TextDecoder().decode(R2.objets.get("acces/clients.json").octets).includes("Bail signé"));
  const lu = await prive();
  cas("GET …/prive rend les pièces, avec leur genre", lu.pieces.length === ACCEPTES.length + 1 && lu.pieces.every((p) => p.fichier && p.titre && p.type && p.genre && p.poids && p.date));

  console.log("Documents : servir une pièce");
  let rep = await brut("GET", `${API}/pieces/${deposees.pdf.fichier}`);
  cas("un PDF : inline, son type, nosniff, privé", rep.status === 200 && rep.headers.get("Content-Type") === "application/pdf"
    && rep.headers.get("Content-Disposition").startsWith("inline") && rep.headers.get("X-Content-Type-Options") === "nosniff" && rep.headers.get("Cache-Control") === "private");
  rep = await brut("GET", `${API}/pieces/${deposees.docx.fichier}`);
  cas("un Word : en pièce jointe, sous son titre", rep.headers.get("Content-Disposition").startsWith("attachment") && rep.headers.get("Content-Disposition").includes("Bail%20sign%C3%A9.docx")
    && rep.headers.get("Content-Disposition").includes('filename="Bail signe.docx"'));
  rep = await brut("GET", `${API}/pieces/${deposees.jpg.fichier}?telecharger=1`);
  cas("?telecharger=1 : toujours en pièce jointe", rep.headers.get("Content-Disposition").startsWith("attachment") && rep.headers.get("Content-Type") === "image/jpeg");
  rep = await brut("GET", `${API}/pieces/${deposees.mp4.fichier}`, { entetes: { Range: "bytes=0-3" } });
  cas("une vidéo, par morceaux", rep.status === 206 && rep.headers.get("Content-Range") === `bytes 0-3/${deposees.mp4.poids}` && rep.headers.get("Content-Disposition").startsWith("inline"));
  cas("une pièce inconnue : 404", (await brut("GET", `${API}/pieces/${BIEN}-inconnu-0000.pdf`)).status === 404);
  cas("un nom avec ../ : 404", (await brut("GET", `${API}/pieces/..%2F..%2Facces%2Fclients.json`)).status === 404);

  console.log("Documents : renommer, retirer");
  d = await jsonDe(await brut("PUT", `${API}/pieces/${deposees.png.fichier}`, { corps: JSON.stringify({ titre: "Plan du 2e étage" }), entetes: { "Content-Type": "application/json" } }));
  cas("renommer une pièce", d.status === 200 && d.corps.pieces.find((p) => p.fichier === deposees.png.fichier).titre === "Plan du 2e étage" && gh.commits.length === commitsAvant);
  cas("un titre vide est refusé", (await brut("PUT", `${API}/pieces/${deposees.png.fichier}`, { corps: JSON.stringify({ titre: " " }) })).status === 400);
  d = await jsonDe(await brut("DELETE", `${API}/pieces/${deposees.ppt.fichier}`));
  cas("retirer une pièce : hors du coffre, objet effacé", d.status === 200 && !d.corps.pieces.some((p) => p.fichier === deposees.ppt.fichier)
    && !R2.objets.has(`interne/${BIEN}/${deposees.ppt.fichier}`));
  cas("une pièce interne n'a fait aucun commit", gh.commits.length === commitsAvant && config() === configAvant);

  console.log("Documents : Alix ne voit pas les pièces internes");
  const ALIX = { Authorization: `Bearer ${CLE_ALIX}`, "X-Gestion-Compte": "gl@fourseasonsgroup.ch" };
  const parAlix = async (methode, chemin, corps) => worker.fetch(req(chemin, { method: methode, headers: ALIX, body: corps }), envP());
  const vuAlix = await (await parAlix("GET", `${API}/prive`)).json();
  cas("pas de pièces dans …/prive", vuAlix.slug === BIEN && !("pieces" in vuAlix));
  cas("ni dans /clients", JSON.stringify(await (await parAlix("GET", "/api/gestion/clients")).json()).indexOf("pieces") === -1);
  cas("ses routes n'existent pas pour elle", (await parAlix("GET", `${API}/pieces/${deposees.pdf.fichier}`)).status === 404
    && (await parAlix("POST", `${API}/pieces?nom=x.pdf`, PDF)).status === 404);

  console.log("Documents : publier");
  const annonceDe = () => gh.donnees().annonces.find((x) => x.slug === BIEN);
  const docsAvant = (annonceDe().documents || []).length;
  d = await jsonDe(await brut("POST", `${API}/pieces/${deposees.mp4.fichier}/publier`));
  cas("une vidéo ne va pas sur le site par ici", d.status === 400 && d.corps.erreur === "Une vidéo va sur le site par le panneau Vidéos.");
  d = await jsonDe(await brut("POST", `${API}/pieces/${deposees.docx.fichier}/publier`));
  let a = annonceDe();
  const fDocx = deposees.docx.fichier;
  cas("un Word passe sur le site", d.status === 200 && a.documents.length === docsAvant + 1 && a.documents.at(-1)[0] === fDocx && a.documents.at(-1)[1] === "Bail signé");
  cas("son titre anglais est traduit", a.en.documents.at(-1) === "EN: Bail signé" && a.en.documents.length === a.documents.length);
  cas("il entre dans la liste R2", gh.r2().split("\n").includes(`documents/${fDocx}`));
  cas("l'objet passe sous documents/, avec son vrai type", R2.objets.get(`documents/${fDocx}`)?.type === deposees.docx.type && !R2.objets.has(`interne/${BIEN}/${fDocx}`));
  cas("il sort du coffre", !d.corps.pieces.some((p) => p.fichier === fDocx) && !(await prive()).pieces.some((p) => p.fichier === fDocx));
  cas("la réponse donne le genre du document public", d.corps.annonce.documents.at(-1)[2] === "Word" && d.corps.sha);
  cas("le commit ne nomme pas le document", !gh.commits.at(-1).message.includes("Bail"));
  cas("la donnée n'a pas de genre écrit", a.documents.every((x) => x.length === 2));
  d = await jsonDe(await brut("POST", `${API}/pieces/${deposees.jpg.fichier}/publier`));
  const fJpg = deposees.jpg.fichier;
  cas("une photo passe sur le site", d.status === 200 && R2.objets.get(`documents/${fJpg}`)?.type === "image/jpeg" && d.corps.annonce.documents.at(-1)[2] === "Photo");

  console.log("Documents : le site les sert selon leur type");
  const SITE = "https://fspgeneva.com";
  const entree = await worker.fetch(new Request(SITE + "/__acces", { method: "POST", body: new URLSearchParams({ pass: "site-de-test", path: "/" }) }), envP());
  const cookieSite = (entree.headers.get("Set-Cookie") || "").split(";")[0];
  const surSite = (chemin) => worker.fetch(new Request(SITE + chemin, { headers: { Cookie: cookieSite } }), envP());
  rep = await surSite(`/documents/${fDocx}`);
  cas("un Word public : son type, en pièce jointe, nosniff", rep.status === 200 && rep.headers.get("Content-Type") === deposees.docx.type
    && rep.headers.get("Content-Disposition").startsWith("attachment") && rep.headers.get("X-Content-Type-Options") === "nosniff");
  rep = await surSite(`/documents/${fJpg}`);
  cas("une photo publique : image/jpeg, dans la page", rep.status === 200 && rep.headers.get("Content-Type") === "image/jpeg" && rep.headers.get("Content-Disposition").startsWith("inline"));
  const fPdfInterne = deposees.pdf.fichier;
  cas("une pièce interne ne se sert jamais sur le site",
    (await surSite(`/interne/${BIEN}/${fPdfInterne}`)).status === 404
    && (await surSite(`/documents/..%2Finterne%2F${BIEN}%2F${fPdfInterne}`)).status === 404
    && (await surSite(`/images/interne/${BIEN}/${fPdfInterne}`)).status === 404
    && (await surSite(`/documents/${fPdfInterne}`)).status === 404);
  rep = await brut("GET", `/gestion/documents/${fDocx}`);
  cas("l'aperçu de la gestion : un Word se télécharge", rep.status === 200 && rep.headers.get("Content-Type") === deposees.docx.type && rep.headers.get("Content-Disposition").startsWith("attachment"));
  R2.objets.set("videos/essai-video.mp4", { octets: new TextEncoder().encode("0123456789"), type: "video/quicktime" });
  rep = await brut("GET", "/gestion/videos/essai-video.mp4");
  cas("une vidéo se sert entière à la gestion, son type suit l'extension, sans devinette",
    rep.status === 200 && rep.headers.get("Content-Type") === "video/mp4" && rep.headers.get("Accept-Ranges") === "bytes"
    && rep.headers.get("X-Content-Type-Options") === "nosniff" && rep.headers.get("Cache-Control").startsWith("private") && (await rep.text()) === "0123456789");
  rep = await brut("GET", "/gestion/videos/essai-video.mp4", { entetes: { Range: "bytes=2-5" } });
  cas("une vidéo se sert par morceaux (Range) : 206 et Content-Range",
    rep.status === 206 && rep.headers.get("Content-Range") === "bytes 2-5/10" && (await rep.text()) === "2345");
  R2.objets.set("videos/essai-video.mov", { octets: new TextEncoder().encode("0123"), type: "text/html" });
  R2.objets.set("videos/essai-video.html", { octets: new TextEncoder().encode("<p>"), type: "text/html" });
  cas("une vidéo .mov se sert en video/quicktime, quel que soit le type déposé",
    (await brut("GET", "/gestion/videos/essai-video.mov")).headers.get("Content-Type") === "video/quicktime");
  cas("un nom qui n'est pas une vidéo ne se sert pas (404)", (await brut("GET", "/gestion/videos/essai-video.html")).status === 404);
  cas("une vidéo hors de « videos/ » ne se sert pas", (await brut("GET", `/gestion/videos/..%2Finterne%2F${BIEN}%2F${fPdfInterne}`)).status === 404);
  rep = await brut("GET", `/gestion/documents/${fJpg}`);
  cas("l'aperçu de la gestion : une photo s'affiche", rep.status === 200 && rep.headers.get("Content-Type") === "image/jpeg" && rep.headers.get("Content-Disposition").startsWith("inline"));

  console.log("Documents : renommer un document public");
  const nDocx = annonceDe().documents.findIndex(([f]) => f === fDocx) + 1;
  d = await jsonDe(await brut("PUT", `${API}/documents`, { corps: JSON.stringify({ numero: nDocx, titre: "Bail de 2026" }) }));
  a = annonceDe();
  cas("le titre change, l'anglais est retraduit", d.status === 200 && a.documents[nDocx - 1][1] === "Bail de 2026" && a.en.documents[nDocx - 1] === "EN: Bail de 2026" && d.corps.annonce.documents[nDocx - 1][1] === "Bail de 2026");
  cas("un numéro absent est refusé", (await brut("PUT", `${API}/documents`, { corps: JSON.stringify({ numero: 99, titre: "X" }) })).status === 400);
  gemini.appels.length = 0;
  d = await jsonDe(await brut("PUT", `${API}/documents`, { corps: JSON.stringify({ numero: nDocx, titreEn: "2026 lease" }) }));
  a = annonceDe();
  cas("le titre anglais seul se prend tel quel, sans traduction",
    d.status === 200 && gemini.appels.length === 0 && a.en.documents[nDocx - 1] === "2026 lease" && a.documents[nDocx - 1][1] === "Bail de 2026");
  d = await jsonDe(await brut("PUT", `${API}/documents`, { corps: JSON.stringify({ numero: nDocx, titre: "Bail signé", titreEn: "Signed lease" }) }));
  a = annonceDe();
  cas("les deux titres ensemble : l'anglais n'est pas retraduit",
    d.status === 200 && gemini.appels.length === 0 && a.documents[nDocx - 1][1] === "Bail signé" && a.en.documents[nDocx - 1] === "Signed lease");
  cas("un titre anglais vide est refusé", (await brut("PUT", `${API}/documents`, { corps: JSON.stringify({ numero: nDocx, titreEn: " " }) })).status === 400);
  d = await jsonDe(await brut("PUT", `${API}/documents`, { corps: JSON.stringify({ numero: nDocx, titre: "Bail de 2026" }) }));
  cas("le français seul se retraduit encore", d.status === 200 && annonceDe().en.documents[nDocx - 1] === "EN: Bail de 2026");

  console.log("Vidéos : renommer");
  d = await jsonDe(await brut("POST", `${API}/videos`, { corps: JSON.stringify({ lien: "https://www.youtube.com/watch?v=essai123", titre: "Visite" }) }));
  const nVideo = (annonceDe().videos || []).length;
  cas("une vidéo par lien s'inscrit", d.status === 201 && nVideo > 0);
  gemini.appels.length = 0;
  d = await jsonDe(await brut("PUT", `${API}/videos`, { entetes: { "Content-Type": "application/json" }, corps: JSON.stringify({ numero: nVideo, titreEn: "Guided tour" }) }));
  a = annonceDe();
  cas("le titre anglais d'une vidéo se prend tel quel", d.status === 200 && gemini.appels.length === 0 && a.en.videos[nVideo - 1] === "Guided tour" && a.videos[nVideo - 1][1] === "Visite");
  d = await jsonDe(await brut("PUT", `${API}/videos`, { entetes: { "Content-Type": "application/json" }, corps: JSON.stringify({ numero: nVideo, titre: "Visite du jardin" }) }));
  a = annonceDe();
  cas("le titre français d'une vidéo se traduit", d.status === 200 && a.videos[nVideo - 1][1] === "Visite du jardin" && a.en.videos[nVideo - 1] === "EN: Visite du jardin");
  cas("une vidéo absente est refusée", (await brut("PUT", `${API}/videos`, { entetes: { "Content-Type": "application/json" }, corps: JSON.stringify({ numero: 99, titre: "X" }) })).status === 400);

  console.log("Documents : ramener en interne");
  d = await jsonDe(await brut("POST", `${API}/documents/${nDocx}/interne`));
  a = annonceDe();
  cas("il sort de l'annonce et de sa traduction", d.status === 200 && !a.documents.some(([f]) => f === fDocx) && a.en.documents.length === a.documents.length);
  cas("et de la liste R2", !gh.r2().split("\n").includes(`documents/${fDocx}`));
  cas("l'ancien objet public est effacé : le lien répond 404", !R2.objets.has(`documents/${fDocx}`) && (await surSite(`/documents/${fDocx}`)).status === 404);
  const revenue = d.corps.pieces.find((p) => p.fichier === fDocx);
  cas("il revient dans le coffre, avec son titre et son type", revenue?.titre === "Bail de 2026" && revenue.type === deposees.docx.type && revenue.genre === "Word"
    && R2.objets.get(`interne/${BIEN}/${fDocx}`)?.type === deposees.docx.type);
  cas("et se republie", (await brut("POST", `${API}/pieces/${fDocx}/publier`)).status === 200 && R2.objets.has(`documents/${fDocx}`) && !R2.objets.has(`interne/${BIEN}/${fDocx}`));

  console.log("Documents : retirer un document public efface son objet");
  const nJpg = annonceDe().documents.findIndex(([f]) => f === fJpg) + 1;
  d = await jsonDe(await brut("DELETE", `${API}/documents`, { corps: JSON.stringify({ numero: nJpg }) }));
  cas("retiré : hors de l'annonce, de R2 et du site", d.status === 200 && !annonceDe().documents.some(([f]) => f === fJpg) && !R2.objets.has(`documents/${fJpg}`)
    && (await surSite(`/documents/${fJpg}`)).status === 404);

  console.log("Documents : effacer un bien efface ses pièces internes");
  const EFFACE = "geneve-studio-champel";
  R2.objets.set(`interne/${EFFACE}/orphelin.pdf`, { octets: PDF, type: "application/pdf" });
  rep = await brut("DELETE", `/api/gestion/annonces/${EFFACE}`);
  cas("le bien est effacé", rep.status === 200);
  cas("ses 50 pièces quittent R2, orphelin compris", ![...R2.objets.keys()].some((k) => k.startsWith(`interne/${EFFACE}/`)));
  const { lireClients } = await import(pathToFileURL(path.join(SITE_DIR, "gestion", "clients.mjs")));
  const coffre = await lireClients(envP());
  cas("et le coffre l'oublie ; les autres biens gardent les leurs", !(EFFACE in coffre.biens) && coffre.biens[BIEN].pieces.length > 0);
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
