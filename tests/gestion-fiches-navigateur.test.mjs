// L'écran « Fiches PDF » (étape 5 du plan de la fiche PDF) dans un vrai navigateur (Playwright, Chromium), sur
// ordinateur puis sur un iPhone simulé : la liste, l'ouverture d'une fiche, un geste, Enregistrer, le conflit (le verrou
// qui repart seul, puis la fiche changée entre-temps), la suppression et son Annuler, Nouvelle fiche. Le vrai worker
// sert la page, avec la fausse API GitHub et le faux R2 (tests/gestion-faux.mjs) ; la porte du socle est simulée :
// elle compose l'aperçu (la carte des pages) et rend un PDF de sa forme.
//
// Avec les autres parcours : npm run test:navigateur

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { fauxD1, fauxGithub, fauxR2, fauxGemini } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const HOTE = "https://gestion.fourseasonsproperties.ch";
const EMAIL = "essai@fiches.test";
const MDP = "mot-de-passe-du-parcours";
const gh = fauxGithub(RACINE);
fauxGemini();
const R2 = fauxR2();
const D1 = await fauxD1();
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };

// La porte simulée : l'aperçu (POST …/fiche-pdf?carte=1) rend une carte des pages faite comme celle du socle
// (fiche/src/typst/pdf.mjs, carteDesPages) : la couverture, le texte (une page par nouvelle page demandée), les photos
// deux par deux. Le PDF (GET) rend un PDF de sa forme.
const apercus = [];
function carteDe(fiche, version) {
  const pages = [{ page: 1, genre: "couverture", hauteur: null, blocs: [{ genre: "couverture" }] }];
  let p = { page: 2, genre: "texte", hauteur: 100, blocs: [], ecart_avant: null };
  pages.push(p);
  let saut = null;
  const ajouter = (b) => {
    if (saut !== null && p.blocs.length) { p = { page: pages.length + 1, genre: "texte", hauteur: 100, blocs: [{ genre: "saut", indice: saut }], saut: true, ecart_avant: null }; pages.push(p); }
    saut = null;
    p.blocs.push(b);
  };
  if (fiche.accroche && !String(fiche.description.find((x) => typeof x === "string") || "").startsWith(fiche.accroche.replace(/[.…]+$/, ""))) ajouter({ genre: "accroche" });
  const marques = new Set(fiche.description.filter(Array.isArray).map((x) => x[0]));
  const details = () => (fiche.details || []).forEach((_, i) => ajouter({ genre: "detail", indice: i }));
  const equipements = () => { if ((fiche.equipements || []).length) { ajouter({ genre: "equipements" }); fiche.equipements.forEach((_, i) => ajouter({ genre: "equipement", indice: i })); } };
  fiche.description.forEach((x, i) => {
    if (typeof x === "string" || x[0] === "titre") ajouter({ genre: "description", indice: i });
    else if (x[0] === "liste") x[1].forEach((_, j) => ajouter({ genre: "description", indice: i, element: j }));
    else if (x[0] === "saut") saut = i;
    else if (x[0] === "details") details();
    else if (x[0] === "equipements") equipements();
  });
  if (!marques.has("details")) details();
  if (!marques.has("equipements")) equipements();
  if (version === "marque") ajouter({ genre: "contact" });
  for (let k = 1; k < fiche.photos.length; k += 2) pages.push({ page: pages.length + 1, genre: "photos", hauteur: null, blocs: [{ genre: "photo", indice: k }, ...(k + 1 < fiche.photos.length ? [{ genre: "photo", indice: k + 1 }] : [])] });
  return pages;
}
{
  const vrai = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    if (!String(url).startsWith("https://porte.socle.test/")) return vrai(url, init);
    const u = new URL(String(url));
    if (u.searchParams.get("carte") === "1") {
      const corps = JSON.parse(init.body);
      apercus.push(corps);
      const carte = carteDe(corps.fiche, corps.version);
      return new Response(JSON.stringify({ pages: carte.length, hauteur_utile: 716.3, carte }), { headers: { "content-type": "application/json" } });
    }
    return new Response("%PDF-1.7\n" + "%".repeat(30000), { headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="fiche.pdf"' } });
  };
}
const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: "gregory-lyonnet", email: EMAIL, role: "admin", hash: await fabriquerHash(MDP) }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30), PHOTOS: R2, RECHERCHES: D1,
  ACCES_SECRET: "a".repeat(40), COMPTEURS: D1,
  SOCLE_URL: "https://porte.socle.test", SOCLE_SITE_CLE: "c".repeat(40),
  ASSETS: {
    fetch(requete) {
      let p = decodeURIComponent(new URL(requete.url).pathname);
      if (p.endsWith("/")) p += "index.html";
      const f = path.join(SITE, p);
      if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return new Response("absent", { status: 404 });
      return new Response(fs.readFileSync(f), { headers: { "content-type": TYPES[path.extname(f)] || "application/octet-stream" } });
    },
  },
};

const serveur = http.createServer(async (req, res) => {
  const morceaux = [];
  for await (const m of req) morceaux.push(m);
  const entetes = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (k !== "host") entetes.set(k, Array.isArray(v) ? v.join(", ") : v);
  if (entetes.has("origin")) entetes.set("origin", HOTE);
  const r = await worker.fetch(new Request(HOTE + req.url, { method: req.method, headers: entetes,
    body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(morceaux), duplex: "half" }), env);
  const sortie = {};
  r.headers.forEach((v, k) => { sortie[k] = k === "set-cookie" ? v.replace(/;\s*Secure/i, "") : k === "location" ? v.replace(HOTE, "") : v; });
  delete sortie["content-encoding"];
  res.writeHead(r.status, sortie);
  res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((ok) => serveur.listen(0, "127.0.0.1", ok));
const ADRESSE = `http://localhost:${serveur.address().port}`;

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}
const donnees = () => gh.donnees();
const annonce = (slug) => [...donnees().annonces, ...(donnees().masquees || [])].find((a) => a.slug === slug);
const att = (ms) => new Promise((r) => setTimeout(r, ms));

let navigateur;
try {
  navigateur = await chromium.launch();
} catch (e) {
  console.error("Chromium introuvable : npx playwright install chromium\n" + String(e.message).split("\n")[0]);
  serveur.close();
  process.exit(1);
}
const erreurs = [];
async function connecter(page) {
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto(ADRESSE + "/gestion/connexion");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="pass"]', MDP);
  await Promise.all([page.waitForURL(/\/gestion\/$/), page.locator('#formulaire [type="submit"]').click()]);
  await page.waitForFunction(() => typeof S !== "undefined" && S.pret);
}
const capture = async (page, nom) => { if (process.env.CAPTURES) await page.screenshot({ path: path.join(process.env.CAPTURES, nom + ".png") }); };
const toast = (page, texte) => page.locator("#toast", { hasText: texte }).waitFor({ timeout: 8000 }).then(() => true, () => false);
// La fiche est composée : « Mise en page… » est parti.
const compose = (page) => page.waitForFunction(() => FICHES.ed && !FICHES.ed.chargement && FICHES.ed.statut === "" && document.querySelector("#page-2"), null, { timeout: 8000 });

// Un bien de Genève avec au moins trois paragraphes et trois photos : le bien des essais.
const cible = donnees().annonces.find((a) => a.localite_slug !== "dubai" && a.localite_slug !== "marbella" && !a.fiche
  && (a.description || []).filter((x) => typeof x === "string").length >= 3 && (a.photos || []).length >= 3);
const SLUG = cible.slug;

try {
  console.log("Ordinateur");
  const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
  await connecter(page);
  await page.click('.nav [data-a="aller"][data-v="fiches"], [data-a="aller"][data-v="fiches"]');
  await page.waitForSelector(".fp-lb-ligne");
  const attendues = [...donnees().annonces, ...(donnees().masquees || [])].filter((a) => !a.archivee).length;
  cas("la liste : une ligne par bien, masqués compris, sans les archivés", (await page.locator(".fp-lb-ligne").count()) === attendues);
  cas("« Fiches PDF » dans la barre de gauche, allumé", (await page.getAttribute('[data-a="aller"][data-v="fiches"]', "aria-current")) === "page"
    || await page.evaluate(() => document.querySelector('[data-a="aller"][data-v="fiches"]').outerHTML.includes("cur")));
  cas("le rond « Nouvelle fiche » à droite de la recherche", await page.evaluate(() => {
    const q = document.querySelector("#fp-q").getBoundingClientRect(), n = document.querySelector(".fp-nouveau").getBoundingClientRect();
    return n.left > q.right && Math.round(n.width) === 60;
  }));
  cas("16 px au moins sous la recherche", await page.evaluate(() => document.querySelector(".fp-lignes").getBoundingClientRect().top - document.querySelector("#fp-q").getBoundingClientRect().bottom >= 16));
  await page.fill("#fp-q", "zzzz introuvable");
  cas("chercher : « Aucun bien » quand rien ne correspond", (await page.textContent(".fp-vide")).trim() === "Aucun bien");
  await page.fill("#fp-q", cible.titre.slice(0, 18));
  cas("chercher : le bien tapé reste", await page.locator(`.fp-lb[data-v="${SLUG}"]`).count() === 1);
  await att(800);
  await capture(page, "fiches-liste");

  // Ouvrir : les pages, coupées selon la carte du vrai PDF.
  await page.click(`.fp-lb[data-v="${SLUG}"]`);
  await compose(page);
  cas("ouvrir : l'aperçu est demandé au socle, en français, avec coordonnées", apercus.length > 0 && apercus.at(-1).langue === "fr" && apercus.at(-1).version === "marque");
  const pages = await page.locator(".fp-pg").count();
  cas("ouvrir : la couverture, le texte et les photos deux par deux", pages === 1 + 1 + Math.ceil((cible.photos.length - 1) / 2));
  cas("ouvrir : « N pages » au-dessus des pages", (await page.textContent(".fp-nbp")).trim() === `${pages} pages`);
  cas("ouvrir : une fiche tirée du site ne porte pas « Brouillon », comme sa ligne", await page.locator(".fp-pages-tete .fp-brouillon").count() === 0
    && await page.evaluate((s) => !FICHES.liste.find((f) => f.slug === s).brouillon, SLUG));
  cas("ouvrir : « Mise en page… » pendant la première composition", apercus.length > 0);
  cas("ouvrir : Enregistrer prêt pour une fiche jamais enregistrée", !(await page.isDisabled('.fp-tete [data-a="fp-enregistrer"]')));
  cas("ouvrir : aucune erreur de mise en page", await page.locator(".fp-erreur").count() === 0);
  // La couverture dit ce que dit celle du vrai PDF (fiche.typ) : l'adresse sur la photo, les chiffres clés (quatre au
  // plus, le nombre puis l'unité), le prix à droite, le logo en version de marque, pas de pied de page.
  const lue = await page.evaluate(async (s) => (await (await fetch(`/api/gestion/annonces/${s}/fiche?langue=fr`)).json()).fiche, SLUG);
  const couv = await page.evaluate(() => {
    const p = document.querySelector("#page-1");
    return { cases: [...p.querySelectorAll(".fp-couv-case")].map((c) => [c.querySelector(".fp-couv-lib").textContent, c.querySelector(".fp-couv-val").textContent]),
      adresse: p.querySelector(".fp-couv-photo .fp-couv-lieu")?.textContent || "", prix: p.querySelector(".fp-couv-prix")?.textContent || "",
      logo: !!p.querySelector(".fp-couv-photo .fp-couv-logo"), pied: !!p.querySelector(".fp-pied"),
      prixDroite: (() => { const a = p.querySelector(".fp-couv-prix").getBoundingClientRect(), b = p.querySelector(".fp-couv-tx").getBoundingClientRect(); return b.right - a.right < 60; })() };
  });
  const attendus = (lue.chiffres || []).slice(0, 4);
  cas("couverture : les chiffres clés du PDF, quatre au plus, dans l'ordre", attendus.length > 1 && couv.cases.length === attendus.length
    && couv.cases.every(([l, v], i) => l === attendus[i].libelle.toLocaleUpperCase("fr") && v.replace(/\s+/g, "") === attendus[i].valeur.replace(/\s+/g, "")));
  cas("couverture : l'adresse en capitales sur la photo, le prix à droite", couv.adresse === lue.adresse.toLocaleUpperCase("fr") && couv.prix === lue.prix && couv.prixDroite);
  cas("couverture : le logo en version de marque, pas de pied de page", couv.logo && !couv.pied);
  if (process.env.CAPTURES) {
    await page.setViewportSize({ width: 1440, height: 1300 });
    await att(300);
    await page.locator("#page-1").screenshot({ path: path.join(process.env.CAPTURES, "fiches-couverture.png") });
    await page.setViewportSize({ width: 1440, height: 900 });
  }
  await att(700);
  await capture(page, "fiches-editeur");

  // Un geste : écrire dans la page.
  const premier = page.locator("#page-2 .fp-b[data-cible]:has(.fp-tp)").first();
  await premier.click();
  await page.waitForSelector("#ed-texte");
  cas("écrire : un clic sur un paragraphe l'ouvre à l'écriture, dans la page", await page.evaluate(() => document.activeElement.id === "ed-texte" && !!document.querySelector("#page-2 #ed-texte")));
  cas("écrire : la barre « Couper ici » est posée près du bloc", await page.locator("#fp-barre").isVisible());
  await page.keyboard.press("End");
  await page.keyboard.press("Meta+ArrowDown");
  await page.keyboard.type(" Ajout de l’essai.");
  await page.mouse.click(700, 140);
  await page.waitForFunction(() => FICHES.ed.edite == null);
  cas("écrire : cliquer à côté garde le texte", await page.evaluate(() => FICHES.ed.doc.some((b) => b.k === "p" && b.t.endsWith("Ajout de l’essai."))));
  cas("écrire : Annuler s'allume", await page.waitForFunction(() => !document.querySelector('[data-a="fp-annuler"]').disabled, null, { timeout: 3000 }).then(() => true, () => false));
  await page.click('[data-a="fp-annuler"]');
  cas("Annuler : le texte d'avant revient", await page.evaluate(() => !FICHES.ed.doc.some((b) => b.t && b.t.endsWith("Ajout de l’essai."))));
  await page.click('[data-a="fp-retablir"]');
  cas("Rétablir : le texte revient", await page.evaluate(() => FICHES.ed.doc.some((b) => b.t && b.t.endsWith("Ajout de l’essai."))));
  const local = () => page.evaluate((s) => { const k = Object.keys(localStorage).find((x) => x.startsWith("fsp-brouillon:") && x.endsWith(`:fiche:${s}:fr`)); return k ? { k, v: JSON.parse(localStorage.getItem(k)) } : null; }, SLUG);
  const l1 = await local();
  cas("le brouillon local garde la saisie, rangé au nom du courtier avec sa date", !!l1 && /^fsp-brouillon:gregory-lyonnet:fiche:/.test(l1.k) && Date.now() - l1.v.t < 60000);

  if (process.env.CAPTURES) {
    await page.locator("#page-2 .fp-b[data-cible]:has(.fp-tp)").first().hover();
    await att(300);
    await capture(page, "fiches-survol-bloc");
  }
  // Un bloc choisi, puis transformé depuis le panneau.
  await page.locator("#page-2 .fp-b[data-cible]:has(.fp-tp)").nth(1).click();
  await page.waitForSelector("#ed-texte");
  await page.click('.fp-forme[data-v="titre"]');
  cas("Forme : un paragraphe devient un intertitre", await page.locator("#page-2 .fp-th").count() >= 1);
  cas("« Mise en page… » : les pages d'avant pâlissent", await page.evaluate(() => document.querySelector("#fp-pages").classList.contains("fp-pale")
    && /Mise en page/.test(document.querySelector(".fp-statut-place").textContent)));
  await att(500);
  cas("…à l'opacité de la maquette (0,45)", await page.evaluate(() => getComputedStyle(document.querySelector("#page-2")).opacity === "0.45"));
  await compose(page);
  cas("la carte revenue : les pages reprennent leur ton", await page.evaluate(() => !document.querySelector("#fp-pages").classList.contains("fp-pale")));

  // Enregistrer.
  await page.click('.fp-tete [data-a="fp-enregistrer"]');
  cas("Enregistrer : « Enregistré. »", await toast(page, "Enregistré."));
  const fr = annonce(SLUG).fiche?.fr;
  cas("Enregistrer : la fiche française rangée dans l'annonce, le texte avec", !!fr && JSON.stringify(fr.description || []).includes("Ajout de l’essai."));
  cas("Enregistrer : l'intertitre rangé", !!fr && (fr.description || []).some((x) => Array.isArray(x) && x[0] === "titre"));
  cas("Enregistrer : la description du site ne bouge pas", JSON.stringify(annonce(SLUG).description) === JSON.stringify(cible.description));
  cas("Enregistrer : le bouton s'éteint", await page.isDisabled('.fp-tete [data-a="fp-enregistrer"]'));

  // Le texte qu'on écrit encore compte : fermer l'onglet le garde dans le brouillon local.
  await page.locator("#page-2 .fp-b[data-cible]:has(.fp-tp)").first().click();
  await page.waitForSelector("#ed-texte");
  await page.keyboard.press("Meta+ArrowDown");
  await page.keyboard.type(" Encore en cours.");
  await page.evaluate(() => dispatchEvent(new Event("pagehide")));
  const l2 = await local();
  cas("texte en cours d'écriture : compté comme modifié et gardé à la fermeture", !!l2 && JSON.stringify(l2.v.fiche.description).includes("Encore en cours."));
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => FICHES.ed.edite == null);
  await page.evaluate(() => dispatchEvent(new Event("pagehide")));
  cas("…et le texte abandonné (Échap) quitte le brouillon local", !(await local()));

  // Le clavier : un bloc prend le focus et se choisit avec Entrée ; la tabulation passe de bloc en bloc.
  const premierId = await page.locator("#page-2 .fp-b[tabindex]").first().getAttribute("id");
  await page.focus("#" + premierId);
  await page.keyboard.press("Enter");
  await att(120);
  cas("clavier : Entrée choisit le bloc, le focus reste dessus", await page.evaluate((id) => document.activeElement.id === id && document.getElementById(id).getAttribute("aria-pressed") === "true", premierId));
  await page.keyboard.press("Tab");
  cas("clavier : Tab va au bloc suivant, sans « + Nouvelle page » entre deux", await page.evaluate(() => document.activeElement.classList.contains("fp-b")));
  await page.click('[data-a="fp-onglet"][data-v="ordre"]');
  const ligneId = await page.locator("#fp-ordre .fp-ligne[tabindex]").nth(1).getAttribute("id");
  await page.focus("#" + ligneId);
  await page.keyboard.press(" ");
  await att(120);
  cas("clavier : Espace choisit une ligne d'Ordre de la fiche", await page.evaluate((id) => document.getElementById(id).getAttribute("aria-pressed") === "true" && document.activeElement.id === id, ligneId));
  await page.click('[data-a="fp-onglet"][data-v="bloc"]');
  cas("Enregistrer : le brouillon local s'efface", !(await local()));

  // Le verrou a changé (un autre bien enregistré) mais pas la fiche : l'enregistrement repart seul.
  const autre = donnees().annonces.find((a) => a.slug !== SLUG && a.localite_slug !== "dubai").slug;
  await page.evaluate(async (s) => {
    const r = await (await fetch(`/api/gestion/annonces/${s}/fiche?langue=fr`)).json();
    const f = Object.fromEntries(["titre", "accroche", "description", "details", "equipements", "photos"].map((k) => [k, r.fiche[k]]));
    f.titre = f.titre + " (fiche)";
    await fetch(`/api/gestion/annonces/${s}/fiche`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ langue: "fr", sha: r.sha, fiche: f }) });
  }, autre);
  await page.locator("#page-2 .fp-b[data-cible]:has(.fp-tp)").first().click();
  await page.click('[data-a="fp-saut"]');
  await page.click('.fp-tete [data-a="fp-enregistrer"]');
  cas("verrou changé, fiche inchangée : enregistré sans rien demander", await toast(page, "Enregistré.") && await page.locator("#voile:not([hidden]) .fp-fen").count() === 0
    && (annonce(SLUG).fiche.fr.description || []).some((x) => Array.isArray(x) && x[0] === "saut"));
  cas("la nouvelle page se montre entre deux pages, avec Retirer", await page.locator(".fp-entre").count() >= 1 || await page.evaluate(() => FICHES.ed.doc.some((b) => b.k === "saut")));

  // La fiche a changé entre-temps (Alix l'a enregistrée) alors que Greg garde un brouillon ; la relecture (30 s, ou le
  // retour sur l'onglet) la voit sans la poser : Enregistrer ouvre la fenêtre de conflit, jamais par-dessus.
  await page.locator("#fp-pages .fp-b[data-cible]:has(.fp-tp)").last().click();
  await page.waitForSelector("#ed-texte");
  await page.click('[data-a="fp-retirer"]');
  cas("Retirer de la fiche : « Bloc retiré de la fiche. » avec Annuler", await toast(page, "Bloc retiré de la fiche.") && await page.locator("#toast .toast-action").count() === 1);
  await page.evaluate(async (s) => {
    const r = await (await fetch(`/api/gestion/annonces/${s}/fiche?langue=fr`)).json();
    const f = Object.fromEntries(["titre", "accroche", "description", "details", "equipements", "photos"].map((k) => [k, r.fiche[k]]));
    f.titre = "Le titre posé ailleurs";
    await fetch(`/api/gestion/annonces/${s}/fiche`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ langue: "fr", sha: r.sha, fiche: f }) });
  }, SLUG);
  const lecturesAvant = await page.evaluate(() => performance.getEntriesByType("resource").filter((r) => /\/fiche\?langue=fr/.test(r.name)).length);
  await page.evaluate(() => document.dispatchEvent(new Event("visibilitychange")));
  await page.waitForFunction((n) => performance.getEntriesByType("resource").filter((r) => /\/fiche\?langue=fr/.test(r.name)).length > n, lecturesAvant, { timeout: 5000 });
  await att(300);
  cas("relecture : la fiche changée ne remplace pas le brouillon de Greg", await page.evaluate(() => FICHES.ed.doc.find((b) => b.k === "titreFiche").t !== "Le titre posé ailleurs"));
  await page.click('.fp-tete [data-a="fp-enregistrer"]');
  await page.waitForSelector("#voile:not([hidden]) .fp-fen", { timeout: 8000 });
  cas("conflit : « La fiche a changé entre-temps. »", (await page.textContent("#f-titre")).trim() === "La fiche a changé entre-temps.");
  await att(700);
  await capture(page, "fiches-conflit");
  await page.click('[data-a="fp-conflit-garder"]');
  cas("conflit : « Garder mes changements » enregistre la fiche de Greg", await toast(page, "Enregistré.") && annonce(SLUG).fiche.fr.titre !== "Le titre posé ailleurs");

  // Télécharger : le panneau sous le bouton, le PDF prêt.
  await page.click("#fp-pdf-bouton");
  cas("Télécharger : le panneau s'ouvre sous le bouton", await page.evaluate(() => { const p = document.querySelector("#fp-pdf").getBoundingClientRect(), b = document.querySelector("#fp-pdf-bouton").getBoundingClientRect(); return p.top >= b.bottom && Math.abs(p.right - b.right) < 2; }));
  cas("Télécharger : « Télécharger le PDF », le panneau modal", (await page.textContent('#fp-pdf [data-a="fp-pdf-lancer"]')).trim() === "Télécharger le PDF"
    && (await page.getAttribute("#fp-pdf", "aria-modal")) === "true");
  await page.click('[data-a="fp-pdf-lancer"]');
  await page.waitForSelector(".fp-pdf-ok", { timeout: 8000 });
  cas("Télécharger : « Le PDF est prêt. », sans tête, Ouvrir le PDF et Fermer", (await page.textContent(".fp-pdf-etat b")).trim() === "Le PDF est prêt."
    && (await page.getAttribute(".fp-pdf-etat", "role")) === "status" && await page.locator("#fp-pdf .fp-pdf-tete").count() === 0
    && (await page.textContent('#fp-pdf [data-a="fp-pdf-ouvrir"]')).trim() === "Ouvrir le PDF" && (await page.textContent('#fp-pdf .fp-lien[data-a="fp-pdf-fermer"]')).trim() === "Fermer");
  await att(300);
  await capture(page, "fiches-pdf-pret");
  await page.click('#fp-pdf [data-a="fp-pdf-fermer"]');

  // Lecture impossible (l'anglais refusé une fois) : pas de « Brouillon », Annuler et Rétablir éteints, Réessayer.
  const anglais = (u) => /\/fiche$/.test(u.pathname) && u.searchParams.get("langue") === "en";
  await page.route(anglais, (r) => r.request().method() === "GET" ? r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erreur: "Lecture impossible." }) }) : r.continue());
  await page.click('.fp-langue [data-v="en"]');
  await page.waitForSelector('[data-a="fp-relire"]', { timeout: 8000 });
  cas("lecture impossible : « La fiche n’a pas pu être lue. », Réessayer en blanc, en alerte", await page.evaluate(() => {
    const b = document.querySelector('[data-a="fp-relire"]');
    return b.classList.contains("btn-blanc") && b.closest('[role="alert"]') && /n’a pas pu être lue/.test(b.closest('[role="alert"]').textContent);
  }));
  cas("lecture impossible : ni « Brouillon », ni Annuler ni Rétablir", await page.locator(".fp-brouillon").count() === 0
    && await page.isDisabled('[data-a="fp-annuler"]') && await page.isDisabled('[data-a="fp-retablir"]'));
  await page.unroute(anglais);
  await page.click('[data-a="fp-relire"]');
  await page.waitForFunction(() => FICHES.ed && !FICHES.ed.chargement && !FICHES.ed.erreurLecture, null, { timeout: 8000 });
  await page.click('.fp-langue [data-v="fr"]');
  await page.waitForFunction(() => FICHES.ed && FICHES.ed.langue === "fr" && !FICHES.ed.chargement, null, { timeout: 8000 });

  // Retour à la liste, supprimer la fiche, puis Annuler.
  await page.click('[data-a="fp-retour"]');
  await page.waitForSelector(".fp-lb-ligne");
  await page.fill("#fp-q", "");
  const ligne = page.locator(".fp-lb-ligne", { has: page.locator(`.fp-lb[data-v="${SLUG}"]`) });
  cas("la liste : la fiche enregistrée n'est plus un brouillon", await ligne.locator(".fp-brouillon").count() === 0);
  await ligne.hover();
  await att(300);
  cas("la corbeille paraît au survol", (await ligne.locator(".fp-lb-suppr").evaluate((e) => getComputedStyle(e).opacity)) === "1");
  cas("la corbeille et son anneau tiennent dans la liste", await page.evaluate((s) => {
    const l = document.querySelector("#fp-lignes").getBoundingClientRect(), b = document.querySelector(`.fp-lb[data-v="${s}"]`).parentElement.querySelector(".fp-lb-suppr").getBoundingClientRect();
    return b.right + 3 <= l.right && b.top - 3 >= l.top;
  }, SLUG));
  await ligne.locator(".fp-lb-suppr").click();
  cas("supprimer : « Supprimer la fiche ? »", (await page.textContent("#f-titre")).trim() === "Supprimer la fiche ?");
  await page.click('[data-a="fp-supprimer-ok"]');
  cas("supprimer : « Fiche supprimée. » avec Annuler", await toast(page, "Fiche supprimée."));
  await page.waitForFunction(() => true);
  await att(300);
  cas("supprimer : la ligne s'en va, l'annonce reste", await page.locator(`.fp-lb[data-v="${SLUG}"]`).count() === 0 && !!annonce(SLUG) && "supprimee" in (annonce(SLUG).fiche || {}));
  await page.click("#toast .toast-action");
  await page.waitForSelector(`.fp-lb[data-v="${SLUG}"]`, { timeout: 8000 });
  cas("Annuler : la fiche revient telle qu'elle était", !("supprimee" in (annonce(SLUG).fiche || {})) && !!annonce(SLUG).fiche?.fr);

  // Nouvelle fiche : le lieu, le bien, les textes, les photos.
  await page.click(".fp-nouveau");
  await page.waitForSelector("#voile .fp-na");
  cas("Nouvelle fiche : la fenêtre de la maquette, quatre étapes", await page.locator(".fp-na-etapes button").count() === 4);
  cas("Nouvelle fiche : Continuer attend le lieu", await page.isDisabled('[data-a="fp-na-continuer"]'));
  await page.click("#na-lieu");
  cas("Nouvelle fiche : « Les plus fréquents » au premier clic", (await page.textContent(".fp-na-groupe")).trim() === "Les plus fréquents");
  cas("Nouvelle fiche : la liste des lieux s'arrête au-dessus des boutons", await page.evaluate(() => {
    const s = document.querySelector("#na-sugg").getBoundingClientRect(), p = document.querySelector("#voile .fp-na .pied").getBoundingClientRect(), f = document.querySelector("#voile .fenetre").getBoundingClientRect();
    return s.bottom <= p.top && s.bottom <= f.bottom;
  }));
  await att(400);
  await capture(page, "fiches-na-frequents");
  await page.fill("#na-lieu", "zzq");
  cas("Nouvelle fiche : « Aucun lieu ne correspond. »", (await page.textContent(".fp-na-vide")).trim() === "Aucun lieu ne correspond.");
  await page.fill("#na-lieu", "Colog");
  await page.click('#na-sugg .sugg[data-v="Cologny"]');
  if (await page.locator('[data-a="fp-na-npa"]').count()) await page.locator('[data-a="fp-na-npa"]').first().click();
  await page.click('[data-a="fp-na-continuer"]');
  await page.click('[data-a="fp-na-type"][data-v="Villa"]');
  await page.fill("#na-prix", "5350000");
  cas("Nouvelle fiche : le montant s'écrit avec ses milliers", (await page.inputValue("#na-prix")) === "5’350’000");
  await page.click('[data-a="fp-na-continuer"]');
  await page.fill('[data-na="titre"]', "Villa d’essai à Cologny");
  await page.fill('[data-na="texte"]', "Une villa lumineuse sur les hauts de Cologny. Elle donne sur le lac.\n\nUn grand jardin arboré l’entoure.");
  await page.click('[data-a="fp-na-continuer"]');

  // Les vidéos : une vraie vidéo (WebM, faite dans la page) que la visionneuse lit, met en pause et retire.
  const film = Buffer.from(await page.evaluate(async () => {
    const c = Object.assign(document.createElement("canvas"), { width: 160, height: 90 }), g = c.getContext("2d");
    const r = new MediaRecorder(c.captureStream(25), { mimeType: "video/webm" }), morceaux = [];
    r.ondataavailable = (e) => morceaux.push(e.data);
    r.start();
    for (let i = 0; i < 120; i++) { g.fillStyle = `hsl(${i * 3},60%,50%)`; g.fillRect(0, 0, 160, 90); await new Promise((ok) => setTimeout(ok, 40)); }
    await new Promise((ok) => { r.onstop = ok; r.stop(); });
    return [...new Uint8Array(await new Blob(morceaux, { type: "video/webm" }).arrayBuffer())];
  }));
  cas("Nouvelle fiche : « Vidéos » sous « Photos », avec « Ajouter une vidéo »", (await page.textContent('#voile [data-a="fp-na-video"]')).trim() === "+Ajouter une vidéo"
    && (await page.locator("#voile .fp-na-champ > span").allTextContents()).join("|") === "Photos|Vidéos");
  const [choix] = await Promise.all([page.waitForEvent("filechooser"), page.click('#voile [data-a="fp-na-video"]')]);
  await choix.setFiles([{ name: "visite.webm", mimeType: "video/webm", buffer: film }, { name: "jardin.webm", mimeType: "video/webm", buffer: film }]);
  cas("Nouvelle fiche : deux vidéos dans la mosaïque, avec le bouton de lecture", await page.locator('#voile .fp-na-vign[data-v^="videos:"] .fp-na-play').count() === 2);
  await page.click('#voile .fp-na-vign[data-v="videos:0"]');
  await page.waitForSelector("#fp-na-vis .fp-vis");
  cas("visionneuse : « Vidéo », 1 / 2, Retirer et Fermer", (await page.getAttribute("#fp-na-vis .fp-vis", "aria-label")) === "Vidéo"
    && (await page.textContent("#fp-na-vis .fp-vis-haut span")).trim() === "1 / 2" && await page.locator('#fp-na-vis [data-a="fp-na-vis-retirer"]').count() === 1);
  await page.click("#fp-na-vis .fp-video-grand");
  const lit = await page.waitForFunction(() => { const v = document.querySelector("#fp-na-vis video"); return v && !v.paused && v.currentTime > 0; }, null, { timeout: 5000 }).then(() => true, () => false);
  await att(200);
  await capture(page, "fiches-nouvelle-video");
  cas("Lire : la vidéo se lit, le bouton dit « Pause »", lit && (await page.getAttribute("#fp-na-vis .fp-video-btn", "aria-label")) === "Pause" && await page.locator("#fp-na-vis .fp-video-grand").isHidden());
  await page.click("#fp-na-vis .fp-video-btn");
  cas("Pause : la vidéo s'arrête, le bouton redit « Lire »", await page.waitForFunction(() => document.querySelector("#fp-na-vis video").paused
    && document.querySelector("#fp-na-vis .fp-video-btn").getAttribute("aria-label") === "Lire", null, { timeout: 3000 }).then(() => true, () => false));
  await page.keyboard.press("ArrowRight");
  cas("la flèche passe à la vidéo suivante", (await page.textContent("#fp-na-vis .fp-vis-haut span")).trim() === "2 / 2");
  await page.click('#fp-na-vis [data-a="fp-na-vis-retirer"]');
  cas("Retirer : « Vidéo retirée. », la visionneuse se ferme, une vidéo reste", await toast(page, "Vidéo retirée.") && !(await page.$("#fp-na-vis"))
    && await page.locator('#voile .fp-na-vign[data-v^="videos:"]').count() === 1 && await page.locator("#voile .fp-na").count() === 1);
  await page.click('#voile .fp-na-vign[data-v="videos:0"]');
  await page.keyboard.press("Escape");
  cas("Échap ferme la visionneuse, pas la fenêtre", !(await page.$("#fp-na-vis")) && await page.locator("#voile .fp-na").count() === 1);
  await att(700);
  await capture(page, "fiches-nouvelle");
  const avant = donnees().annonces.length;
  // La vidéo part après la création, en parties, par les routes du Portefeuille ; l'envoi est retenu un instant pour le voir.
  const partieVideo = (u) => /\/videos\/envoi$/.test(u.pathname) && u.searchParams.has("partie");
  await page.route(partieVideo, async (r) => { await att(800); await r.continue(); });
  await page.click('[data-a="fp-na-creer"]');
  cas("Créer : « Envoi de la vidéo… » pendant l'envoi", await page.locator('#voile [data-a="fp-na-video"]', { hasText: "Envoi de la vidéo…" }).waitFor({ timeout: 8000 }).then(() => true, () => false));
  cas("Nouvelle fiche : « Fiche créée. »", await toast(page, "Fiche créée."));
  await page.unroute(partieVideo);
  await page.waitForFunction(() => FICHES.ed && !FICHES.ed.chargement, null, { timeout: 8000 });
  const neuve = donnees().annonces.find((a) => a.titre === "Villa d’essai à Cologny");
  cas("Nouvelle fiche : l'annonce naît avec sa fiche, en français, jamais enregistrée", donnees().annonces.length === avant + 1 && neuve?.fiche?.langueTexte === "fr" && !neuve.fiche.fr);
  const vNeuve = (neuve?.videos || [])[0] || [];
  cas("Nouvelle fiche : la vidéo est dans l'annonce, son fichier dans R2", (neuve?.videos || []).length === 1 && /\.webm$/.test(vNeuve[0] || "") && vNeuve[1] === "visite"
    && R2.objets.get(`videos/${vNeuve[0]}`)?.octets.length === film.length);
  cas("l'éditeur de la fiche ne montre aucune vidéo", await page.locator("#fp-pages video, .fp-panneau video").count() === 0);
  cas("Nouvelle fiche : l'éditeur s'ouvre sur elle, « Brouillon »", await page.evaluate((s) => FICHES.ed.slug === s, neuve.slug) && await page.locator(".fp-pages-tete .fp-brouillon").count() === 1);
  cas("Nouvelle fiche : la pastille suit « brouillon » de la fiche lue, comme la ligne de la liste", await page.evaluate(async (s) => {
    const r = await (await fetch(`/api/gestion/annonces/${s}/fiche?langue=fr`)).json();
    const l = await (await fetch("/api/gestion/fiches")).json();
    return r.brouillon === true && l.fiches.find((f) => f.slug === s).brouillon === true && FICHES.ed.brouillon === true;
  }, neuve.slug));
  await page.click('.fp-tete [data-a="fp-enregistrer"]');
  cas("Nouvelle fiche enregistrée : « Brouillon » s'en va, ici et pour le serveur", await toast(page, "Enregistré.") && await page.locator(".fp-pages-tete .fp-brouillon").count() === 0
    && await page.evaluate(async (s) => (await (await fetch(`/api/gestion/annonces/${s}/fiche?langue=fr`)).json()).brouillon === false, neuve.slug));
  await page.click('.fp-langue [data-v="en"]');
  await page.waitForFunction(() => FICHES.ed && !FICHES.ed.chargement);
  cas("l'autre langue d'une fiche neuve : « Traduire », rien d'autre", await page.locator('[data-a="fp-traduire"]').count() === 1 && await page.locator(".fp-pg").count() === 0);
  await page.close();

  console.log("iPhone");
  const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const tel = await contexte.newPage();
  await connecter(tel);
  await tel.tap('#bas [data-a="plus"]');
  await tel.tap('#voile [data-a="plus-aller"][data-v="fiches"]');
  await tel.waitForSelector(".fp-lb-ligne");
  cas("iPhone : « Fiches PDF » dans Plus, la liste s'ouvre", await tel.locator(".fp-lb-ligne").count() > 0);
  cas("iPhone : le rond + en bas à droite, 56 px", await tel.evaluate(() => { const n = document.querySelector(".fp-nouveau").getBoundingClientRect(); return Math.round(n.width) === 56 && n.right > innerWidth - 24; }));
  cas("iPhone : la corbeille visible sans survol", (await tel.locator(".fp-lb-suppr").first().evaluate((e) => getComputedStyle(e).opacity)) === "1");
  await att(800);
  await capture(tel, "fiches-liste-iphone");
  await tel.fill("#fp-q", cible.titre.slice(0, 18));
  await tel.tap(`.fp-lb[data-v="${SLUG}"]`);
  await compose(tel);
  cas("iPhone : la page tient dans la largeur", await tel.evaluate(() => { const p = document.querySelector("#page-1").getBoundingClientRect(); return p.left >= 0 && p.right <= innerWidth; }));
  cas("iPhone : Télécharger et Enregistrer dans la barre du bas", await tel.locator('.fp-barre-tel [data-a="fp-pdf"]').count() === 1 && await tel.locator('.fp-barre-tel [data-a="fp-enregistrer"]').count() === 1);
  await att(700);
  await capture(tel, "fiches-editeur-iphone");
  if (process.env.CAPTURES) await tel.locator("#page-1").screenshot({ path: path.join(process.env.CAPTURES, "fiches-couverture-iphone.png") });
  await tel.locator("#fp-pages .fp-b[data-cible]:has(.fp-tp)").last().tap({ timeout: 5000 });
  await tel.waitForSelector("#voile:not([hidden]) .fp-feuille");
  cas("iPhone : toucher un bloc ouvre sa feuille, « Modifier le texte » en tête", (await tel.locator("#voile .fp-act").first().textContent()).trim() === "Modifier le texte");
  await att(700);
  await capture(tel, "fiches-feuille-iphone");
  await tel.tap('#voile [data-a="fp-saut"]');
  cas("iPhone : « Nouvelle page posée. » avec Annuler", await toast(tel, "Nouvelle page posée.") && await tel.locator("#toast .toast-action").count() === 1);
  cas("iPhone : le toast ne couvre pas la feuille ouverte", await tel.evaluate(() => {
    const t = document.querySelector("#toast").getBoundingClientRect(), f = document.querySelector("#voile .fp-feuille");
    return !f || t.bottom <= f.getBoundingClientRect().top;
  }));
  await att(500);
  await capture(tel, "fiches-feuille-toast-iphone");
  await tel.tap('#voile [data-a="annuler-fen"], #voile', { position: { x: 10, y: 10 } }).catch(() => {});
  await tel.evaluate(() => { if (!document.querySelector("#voile").hidden) A["annuler-fen"](); });
  await tel.tap('.fp-barre-tel [data-a="fp-enregistrer"]');
  cas("iPhone : Enregistrer", await toast(tel, "Enregistré."));
  await tel.tap('[data-a="fp-plein"][data-v="ordre"]');
  cas("iPhone : Ordre de la fiche en plein écran", await tel.locator(".fp-plein-ecran h2", { hasText: "Ordre de la fiche" }).count() === 1);
  await att(700);
  await capture(tel, "fiches-ordre-iphone");
  await tel.tap('.fp-plein-ecran [data-a="fp-plein"][data-v=""]');
  await contexte.close();

  if (erreurs.length) console.log(erreurs.join("\n"));
  cas("aucune erreur JavaScript dans la page", erreurs.length === 0);
} catch (e) {
  echecs.push("parcours interrompu : " + e.message.split("\n")[0]);
  console.log("  ÉCHEC parcours interrompu : " + (process.env.DETAIL ? e.message : e.message.split("\n")[0]));
} finally {
  await navigateur.close();
  serveur.close();
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
