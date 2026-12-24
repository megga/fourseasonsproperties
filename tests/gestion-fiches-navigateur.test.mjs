// L'écran « Fiches PDF » (étapes 5 et 6 du plan de la fiche PDF) dans un vrai navigateur (Playwright, Chromium), sur
// ordinateur puis sur un iPhone simulé : la liste, l'ouverture d'une fiche, l'écriture comme dans Word (taper, Entrée,
// Retour arrière, Cmd+A, Cmd+Z, Titre, Texte, Puces, coller depuis Mail, Word et TextEdit), les rubriques (choisir,
// retirer, couper, coller, glisser), Enregistrer, le conflit (le verrou qui repart seul, puis la fiche changée
// entre-temps), la suppression et son Annuler, Nouvelle fiche. Le vrai worker
// sert la page, avec la fausse API GitHub et le faux R2 (tests/gestion-faux.mjs) ; la porte du socle est simulée :
// elle compose l'aperçu (la carte des pages) et rend un PDF de sa forme. Avec SOURCE=d1, la donnée est lue et écrite
// dans le faux D1, comme en production depuis la bascule (le verrou vaut alors « d<version> »).
//
// Usage : node tests/gestion-fiches-navigateur.test.mjs, puis SOURCE=d1 node tests/gestion-fiches-navigateur.test.mjs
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
const { fauxD1, fauxGithub, fauxR2, fauxGemini, liaisonsD1 } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
const SOURCE = process.env.SOURCE === "d1" ? "d1" : "git";

const HOTE = "https://gestion.fourseasonsproperties.ch";
const EMAIL = "essai@fiches.test";
const MDP = "mot-de-passe-du-parcours";
const gh = fauxGithub(RACINE, { source: SOURCE });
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
  ACCES_SECRET: "a".repeat(40), COMPTEURS: D1, ...liaisonsD1(),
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
// L'annonce des Nouveautés (module apparence, V2.15.0) s'ouvre une fois par appareil pour un admin : on la marque vue
// d'avance. gestion-apparence-navigateur teste l'annonce elle-même.
{
  const nvVueDAvance = () => { try { localStorage.setItem("fsp-nouveautes-vues", "1"); } catch (e) {} };
  const ouvrirPage = navigateur.newPage.bind(navigateur), ouvrirContexte = navigateur.newContext.bind(navigateur);
  navigateur.newPage = async (o) => { const p = await ouvrirPage(o); await p.addInitScript(nvVueDAvance); return p; };
  navigateur.newContext = async (o) => { const c = await ouvrirContexte(o); await c.addInitScript(nvVueDAvance); return c; };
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
// Un second bien, l'accroche montrée en tête du texte, avec ses deux rubriques : les correctifs de l'éditeur.
const cible2 = donnees().annonces.find((a) => a.slug !== SLUG && a.localite_slug !== "dubai" && a.localite_slug !== "marbella" && !a.fiche
  && (a.description || []).filter((x) => typeof x === "string").length >= 3 && (a.details || []).length && (a.equipements || []).length
  && a.accroche && !String(a.description.find((x) => typeof x === "string")).startsWith(a.accroche.replace(/[.…]+$/, "")));
const SLUG2 = cible2.slug;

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

  // Écrire comme dans Word : une seule zone de texte, de la page 2 au contact.
  const PARAS = cible.description.filter((x) => typeof x === "string").map((t) => t.replace(/\s+/g, " ").trim());
  const [P1, P2] = [PARAS[1].slice(0, 24), PARAS[2].slice(0, 24)];
  const doc = () => page.evaluate(() => FICHES.ed.doc.filter((b) => b.k !== "titreFiche").map((b) => ({ k: b.k, t: b.t || "" })));
  const bloc = async (debut) => (await doc()).find((b) => b.t.startsWith(debut));
  // Le curseur posé dans un paragraphe, comme d'un clic : à sa fin, ou à un rang.
  const curseur = (p, debut, o = "fin") => p.evaluate(([d, o]) => {
    const h = document.getElementById("fp-hote"), el = [...h.querySelectorAll("[data-bid]")].find((e) => e.textContent.startsWith(d));
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), r = document.createRange();
    let n = w.nextNode(), der = n;
    if (o === "fin") { while (n) { der = n; n = w.nextNode(); } r.setStart(der, der.data.length); } else r.setStart(n, o);
    r.collapse(true);
    h.focus();
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  }, [debut, o]);
  const coller = (p, html, txt) => p.evaluate(([html, txt]) => {
    const dt = new DataTransfer();
    if (html) dt.setData("text/html", html);
    dt.setData("text/plain", txt);
    document.getElementById("fp-hote").dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [html, txt]);
  const attendre = (p, f, arg) => p.waitForFunction(f, arg, { timeout: 5000 }).then(() => true, () => false);

  cas("écrire : une seule zone, du premier paragraphe au contact", await page.evaluate(() => {
    const h = document.getElementById("fp-hote");
    return !!h && h.isContentEditable && document.querySelectorAll('[contenteditable="true"]').length === 1 && h.closest("#page-2, .fp-pages")
      && h.querySelectorAll(".fp-x-p").length >= 3 && !!document.querySelector("#fp-contact");
  }));
  cas("écrire : la barre Titre, Texte, Puces au-dessus des pages, éteinte sans curseur", (await page.locator('#fp-ruban [data-a="fp-forme"]').allTextContents()).join("|") === "Titre|Texte|Puces"
    && await page.isDisabled('#fp-ruban [data-v="titre"]'));
  await curseur(page, P1);
  await page.keyboard.type(" Ajout de l’essai.");
  cas("écrire : le texte tapé entre dans le paragraphe", (await bloc(P1))?.t.endsWith(" Ajout de l’essai."));
  cas("écrire : Texte s'allume, Annuler aussi", await attendre(page, () => document.querySelector('#fp-ruban [data-v="p"]').getAttribute("aria-pressed") === "true"
    && !document.querySelector('[data-a="fp-annuler"]').disabled));
  await page.keyboard.press("Enter");
  await page.keyboard.type("Nouveau paragraphe.");
  const apres = await doc(), iA = apres.findIndex((b) => b.t.startsWith(P1));
  cas("Entrée : un nouveau paragraphe sous le curseur", apres[iA + 1]?.k === "p" && apres[iA + 1]?.t === "Nouveau paragraphe.");
  await curseur(page, "Nouveau paragraphe.", 0);
  await page.keyboard.press("Backspace");
  cas("Retour arrière en tête : les deux paragraphes se rejoignent", (await bloc(P1))?.t.endsWith("Ajout de l’essai.Nouveau paragraphe."));
  await page.keyboard.press("ControlOrMeta+z");
  cas("Cmd+Z : ils se séparent de nouveau", (await bloc(P1))?.t.endsWith("Ajout de l’essai.") && !!(await bloc("Nouveau paragraphe.")));
  await page.keyboard.press("ControlOrMeta+z");
  cas("Cmd+Z : le paragraphe tapé s'en va", !(await bloc("Nouveau paragraphe.")) && (await bloc(P1))?.t.endsWith("Ajout de l’essai."));
  await page.keyboard.press("ControlOrMeta+z");
  cas("Cmd+Z : puis la ligne ouverte par Entrée", await (async () => { const d = await doc(), i = d.findIndex((b) => b.t.startsWith(P1)); return d[i + 1]?.t !== ""; })());
  const local = () => page.evaluate((s) => { const k = Object.keys(localStorage).find((x) => x.startsWith("fsp-brouillon:") && x.endsWith(`:fiche:${s}:fr`)); return k ? { k, v: JSON.parse(localStorage.getItem(k)) } : null; }, SLUG);
  await page.evaluate(() => dispatchEvent(new Event("pagehide")));
  const l1 = await local();
  cas("le brouillon local garde la saisie, rangé au nom du courtier avec sa date", !!l1 && /^fsp-brouillon:gregory-lyonnet:fiche:/.test(l1.k) && Date.now() - l1.v.t < 60000
    && JSON.stringify(l1.v.fiche.description).includes("Ajout de l’essai."));

  // Tout choisir, tout effacer, tout revenir.
  const nTextes = (await doc()).filter((b) => b.t).length;
  await curseur(page, P2, 3);
  await page.keyboard.press("ControlOrMeta+a");
  cas("Cmd+A : tout le texte choisi, les rubriques avec", await attendre(page, () => getSelection().toString().length > 200
    && document.querySelectorAll(".fp-ile.fp-ile-dans").length === document.querySelectorAll(".fp-ile").length));
  await page.keyboard.press("Backspace");
  cas("effacer : plus aucun texte ni rubrique, « Texte effacé. » avec Annuler", await toast(page, "Texte effacé.") && (await doc()).every((b) => !b.t)
    && await page.locator(".fp-ile").count() === 0 && await page.locator("#toast .toast-action").count() === 1);
  await page.keyboard.press("ControlOrMeta+z");
  cas("Cmd+Z : tout revient, les rubriques aussi", (await doc()).filter((b) => b.t).length === nTextes && await page.locator(".fp-ile").count() >= 1);

  // Titre, Texte, Puces : le paragraphe du curseur change de forme ; la page se recompose.
  await curseur(page, P2, 0);
  await page.click('#fp-ruban [data-v="titre"]');
  cas("Titre : le paragraphe devient un intertitre, le bouton allumé", (await bloc(P2))?.k === "titre" && await page.locator("#fp-hote .fp-x-titre").count() >= 1
    && (await page.getAttribute('#fp-ruban [data-v="titre"]', "aria-pressed")) === "true");
  cas("le curseur reste dans le texte", await page.evaluate(() => document.activeElement.id === "fp-hote"));
  cas("« Mise en page… » pendant la composition", /Mise en page/.test(await page.textContent(".fp-statut-place")));
  cas("« N pages » reste visible pendant la composition", await page.evaluate(() => { const n = document.querySelector(".fp-pages-tete .fp-nbp"), st = document.querySelector(".fp-pages-tete .fp-statut"); if (!n || !st || getComputedStyle(n).visibility !== "visible" || !/^\d+ pages?$/.test(n.textContent.trim())) return false; const a = n.getBoundingClientRect(), b = st.getBoundingClientRect(); return a.right <= b.left || b.bottom <= a.top || a.bottom <= b.top; }));
  await page.click('#fp-ruban [data-v="puce"]');
  cas("Puces : il devient une puce", (await bloc(P2))?.k === "puce" && await page.locator("#fp-hote .fp-x-puce").count() >= 1);
  await page.click('#fp-ruban [data-v="titre"]');
  await compose(page);
  cas("la carte revenue : « Mise en page… » s'en va", !/Mise en page/.test(await page.textContent(".fp-statut-place")));

  // Coller depuis Mail, TextEdit, Word : titres, paragraphes, puces, sans gras.
  const MAIL = '<h2 style="font-size:20px">Le quartier</h2><div style="font-size:14px">Le village de <strong>Collonge</strong> offre des commerces.</div><ul><li>École primaire</li><li>Bus 33 vers <b>Rive</b></li></ul><div>Genève en quinze minutes.</div>';
  const WORD = '<html><head><style>p.MsoNormal{font-size:11.0pt}</style></head><body><p class=MsoTitle>Le jardin</p><p class=MsoNormal>Un jardin <b>arboré</b>.</p>'
    + '<p class=MsoListParagraphCxSpFirst style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">·<span>&nbsp;&nbsp;</span></span>Piscine</p>'
    + '<p class=MsoListParagraphCxSpLast style="mso-list:l0 level1 lfo1"><span style="mso-list:Ignore">·<span>&nbsp;</span></span>Pool house</p></body></html>';
  const TEXTEDIT = '<html><head><style type="text/css">p.p1 {font: 22.0px Helvetica} p.p2 {font: 13.0px Helvetica}</style></head><body><p class="p1"><b>Les écoles</b></p><p class="p2">Trois écoles à pied.</p></body></html>';
  const colle = async (html, txt, n) => {
    await curseur(page, P1);
    await coller(page, html, txt);
    const d = await doc(), i = d.findIndex((b) => b.t.startsWith(P1));
    const ajout = d.slice(i + 1, i + 1 + n).map((b) => b.k + ":" + b.t);
    await page.keyboard.press("ControlOrMeta+z");
    return ajout.join("|");
  };
  cas("coller depuis Mail : intertitre, paragraphe, puces, sans gras", await colle(MAIL, "Le quartier\nLe village de Collonge offre des commerces.\nÉcole primaire\nBus 33 vers Rive\nGenève en quinze minutes.", 5)
    === "titre:Le quartier|p:Le village de Collonge offre des commerces.|puce:École primaire|puce:Bus 33 vers Rive|p:Genève en quinze minutes.");
  cas("coller depuis Word : le titre, les puces de Word, sans gras", await colle(WORD, "Le jardin\nUn jardin arboré.\n·  Piscine\n·  Pool house", 4)
    === "titre:Le jardin|p:Un jardin arboré.|puce:Piscine|puce:Pool house");
  cas("coller depuis TextEdit : le texte plus gros devient un intertitre", await colle(TEXTEDIT, "Les écoles\nTrois écoles à pied.", 2) === "titre:Les écoles|p:Trois écoles à pied.");
  cas("coller du texte brut : un paragraphe par ligne vide, les tirets en puces", await colle("", "Premier.\n\nSecond\nsur deux lignes.\n\n- une puce\n- deux puces", 4)
    === "p:Premier.|p:Second sur deux lignes.|puce:une puce|puce:deux puces");
  cas("Cmd+Z après chaque collage : la fiche revient", !(await bloc("Le quartier")) && !(await bloc("Le jardin")) && !(await bloc("Premier.")));

  // Une rubrique : la choisir, la retirer (Suppr), la couper et la coller ailleurs, la glisser par sa poignée.
  const ordre = async () => (await doc()).map((b) => (b.k === "det" || b.k === "equip" ? b.k : b.t.slice(0, 24)));
  const avecDetails = (cible.details || []).length > 0;
  cas("le bien des essais a un tableau des détails", avecDetails);
  await page.locator(".fp-ile-det").click();
  cas("choisir une rubrique : un seul cadre bleu, sa barre à gauche (Déplacer, Retirer)", await page.evaluate(() => {
    const i = document.querySelector(".fp-ile-det");
    return i.classList.contains("fp-ile-sel") && document.activeElement === i && getComputedStyle(i).outlineStyle === "none"
      && [...i.querySelectorAll(".fp-ile-barre button")].map((b) => b.getAttribute("aria-label")).join("|") === "Déplacer|Retirer"
      && i.querySelector(".fp-ile-barre").getBoundingClientRect().right <= i.getBoundingClientRect().left;
  }));
  // Une ligne du tableau, seule : la choisir (un fond, le cadre reste au tableau), Suppr, Annuler ; l'écrire sur place.
  const lignes = () => page.evaluate(() => FICHES.ed.info.details.map((r) => r.join(" : ")));
  // Le tableau et sa barre, de près (avec CAPTURES).
  const captureTableau = async (nom) => { if (!process.env.CAPTURES) return; await page.evaluate(() => document.querySelector(".fp-ile-det").scrollIntoView({ block: "center" })); const b = await page.locator(".fp-ile-det").boundingBox();
    await page.screenshot({ path: path.join(process.env.CAPTURES, nom + ".png"), clip: { x: b.x - 70, y: b.y - 20, width: b.width + 100, height: b.height + 40 } }); };
  const avantLignes = await lignes();
  const iType = Math.max(0, avantLignes.findIndex((l) => l.startsWith("Type : ")));
  await page.evaluate(() => { document.getElementById("toast").hidden = true; });
  await page.locator(`.fp-ile-det .fp-tr[data-i="${iType}"]`).click();
  await att(250);
  cas("un clic sur la ligne Type la choisit : un fond, un seul cadre bleu, celui du tableau", await page.evaluate((i) => {
    const t = document.querySelector(".fp-ile-det"), sel = [...t.querySelectorAll(".fp-tr-sel")];
    return t.classList.contains("fp-ile-sel") && sel.length === 1 && +sel[0].dataset.i === i && document.activeElement === t
      && getComputedStyle(sel[0], "::before").boxShadow === "none" && getComputedStyle(sel[0], "::before").backgroundColor !== "rgba(0, 0, 0, 0)";
  }, iType));
  await captureTableau("fiches-ligne-choisie");
  if (process.env.CAPTURES) {
    const mode = await page.evaluate(() => { const m = document.documentElement.dataset.mode ?? null; document.documentElement.dataset.mode = "sombre"; return m; });
    await att(250);
    await captureTableau("fiches-ligne-choisie-sombre");
    await page.evaluate((m) => { if (m == null) delete document.documentElement.dataset.mode; else document.documentElement.dataset.mode = m; }, mode);
  }
  await page.keyboard.press("Delete");
  const apresSuppr = await lignes();
  cas("Suppr : la ligne Type part, le tableau garde les autres, « Ligne retirée. » avec Annuler", await toast(page, "Ligne retirée.")
    && apresSuppr.length === avantLignes.length - 1 && JSON.stringify(apresSuppr) === JSON.stringify(avantLignes.filter((_, k) => k !== iType))
    && await page.locator(".fp-ile-det .fp-tr").count() === avantLignes.length - 1 && await page.locator("#toast .toast-action").count() === 1);
  cas("après Suppr, la ligne suivante est choisie", await page.evaluate((i) => +document.querySelector(".fp-ile-det .fp-tr-sel")?.dataset.i === Math.min(i, FICHES.ed.info.details.length - 1), iType));
  await page.click("#toast .toast-action");
  cas("Annuler : la ligne Type revient à sa place", JSON.stringify(await lignes()) === JSON.stringify(avantLignes) && await page.locator(".fp-ile-det .fp-tr").count() === avantLignes.length);
  // Modifier une valeur : double-clic sur la valeur, taper, Entrée ; Échap annule ; un libellé vide n'est pas accepté.
  const iVal = avantLignes.length > 1 ? 1 : 0;
  await page.locator(`.fp-ile-det .fp-tr[data-i="${iVal}"] span`).nth(1).dblclick();
  await att(250);
  cas("double-clic sur la valeur : la ligne s'écrit sur place, un seul cadre (celui du tableau s'efface)", await page.evaluate(() => {
    const t = document.querySelector(".fp-ile-det"), a = document.activeElement;
    return a.classList.contains("fp-tr-champ") && a.dataset.champ === "1" && t.classList.contains("fp-ile-ecrit")
      && getComputedStyle(t.querySelector(".fp-ile-part"), "::after").boxShadow === "none" && getComputedStyle(t.querySelector(".fp-ile-barre")).display === "none";
  }));
  await captureTableau("fiches-ligne-ecrite");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("12 pièces");
  await page.keyboard.press("Enter");
  const modif = await lignes();
  cas("Entrée : la valeur changée, le libellé gardé, la ligne reste choisie", modif[iVal] === avantLignes[iVal].split(" : ")[0] + " : 12 pièces" && modif.length === avantLignes.length
    && await page.evaluate((i) => !document.querySelector(".fp-tr-champ") && +document.querySelector(".fp-ile-det .fp-tr-sel")?.dataset.i === i, iVal));
  cas("la ligne changée se lit dans le tableau", (await page.locator(`.fp-ile-det .fp-tr[data-i="${iVal}"]`).textContent()).includes("12 pièces"));
  await page.keyboard.press("Enter");
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Enter");
  cas("un libellé vide : la ligne reste ouverte, en erreur", await page.evaluate(() => document.activeElement.dataset.champ === "0" && document.activeElement.getAttribute("aria-invalid") === "true"
    && !!document.querySelector(".fp-tr-ed.fp-tr-ko")) && (await lignes())[iVal] === modif[iVal]);
  await captureTableau("fiches-ligne-erreur");
  await page.keyboard.press("Escape");
  cas("Échap : rien ne change, la ligne reste choisie", JSON.stringify(await lignes()) === JSON.stringify(modif) && await page.evaluate(() => !document.querySelector(".fp-tr-champ") && !!document.querySelector(".fp-tr-sel")));
  await page.keyboard.press("ControlOrMeta+z");
  cas("Cmd+Z : la valeur d'avant revient", JSON.stringify(await lignes()) === JSON.stringify(avantLignes));
  // Un clic ailleurs pendant l'écriture valide la ligne.
  await page.locator(`.fp-ile-det .fp-tr[data-i="${iVal}"] span`).nth(1).dblclick();
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type("Villa");
  await page.locator("#fp-hote [data-bid]").first().click();
  cas("clic ailleurs pendant l'écriture : la ligne est validée", await attendre(page, () => !document.querySelector(".fp-tr-champ"))
    && (await lignes())[iVal] === avantLignes[iVal].split(" : ")[0] + " : Villa");
  await page.keyboard.press("ControlOrMeta+z");
  cas("Cmd+Z : la ligne d'avant", JSON.stringify(await lignes()) === JSON.stringify(avantLignes));
  // Une touche tapée sur une ligne choisie ouvre la valeur, remplacée par ce caractère.
  await page.locator(`.fp-ile-det .fp-tr[data-i="${iVal}"]`).click();
  await page.keyboard.type("80");
  const ouverte = await page.evaluate(() => document.activeElement.dataset.champ === "1" && document.activeElement.value === "80");
  await page.keyboard.press("Enter");
  cas("une touche sur une ligne choisie : la valeur s'ouvre, remplacée par ce qu'on tape", ouverte && (await lignes())[iVal] === avantLignes[iVal].split(" : ")[0] + " : 80");
  await page.keyboard.press("ControlOrMeta+z");
  // Alt+↓ déplace la ligne choisie, qui reste choisie.
  await page.locator('.fp-ile-det .fp-tr[data-i="0"]').click();
  await page.keyboard.press("Alt+ArrowDown");
  const bouge = await lignes();
  cas("Alt+↓ : la ligne descend d'un cran, toujours choisie, le tableau reste à sa place", bouge[1] === avantLignes[0] && bouge[0] === avantLignes[1] && bouge.length === avantLignes.length
    && await page.evaluate(() => +document.querySelector(".fp-ile-det .fp-tr-sel")?.dataset.i === 1));
  await page.keyboard.press("ControlOrMeta+z");
  cas("Cmd+Z : l'ordre d'avant", JSON.stringify(await lignes()) === JSON.stringify(avantLignes));
  // Cmd+X sur une ligne choisie : la ligne seule part ; collée sur une ligne choisie, elle revient dessous.
  await page.locator(`.fp-ile-det .fp-tr[data-i="${iType}"]`).click();
  const coupe = await page.evaluate(() => {
    const dt = new DataTransfer();
    document.activeElement.dispatchEvent(new ClipboardEvent("cut", { clipboardData: dt, bubbles: true, cancelable: true }));
    return { html: dt.getData("text/html"), txt: dt.getData("text/plain") };
  });
  const apresCoupe = await lignes();
  cas("Cmd+X sur une ligne : elle seule part, « Libellé Valeur » dans le presse-papiers", await page.locator(".fp-ile-det").count() === 1 && apresCoupe.length === avantLignes.length - 1
    && JSON.stringify(apresCoupe) === JSON.stringify(avantLignes.filter((_, k) => k !== iType)) && coupe.txt === avantLignes[iType].replace(" : ", "\t"));
  const sous = apresCoupe.length - 1;
  await page.locator(`.fp-ile-det .fp-tr[data-i="${sous}"]`).click();
  await page.evaluate(([html, txt]) => {
    const dt = new DataTransfer();
    dt.setData("text/html", html); dt.setData("text/plain", txt);
    document.activeElement.dispatchEvent(new ClipboardEvent("paste", { clipboardData: dt, bubbles: true, cancelable: true }));
  }, [coupe.html, coupe.txt]);
  const colleL = await lignes();
  cas("coller sur une ligne choisie : la ligne vient dessous, choisie", colleL.length === avantLignes.length && colleL[sous + 1] === avantLignes[iType]
    && await page.evaluate((i) => +document.querySelector(".fp-ile-det .fp-tr-sel")?.dataset.i === i, sous + 1));
  await page.keyboard.press("ControlOrMeta+z");
  await page.keyboard.press("ControlOrMeta+z");
  cas("Cmd+Z deux fois : le tableau d'avant", JSON.stringify(await lignes()) === JSON.stringify(avantLignes));
  // Le panneau PDF d'une fiche modifiée : « Enregistrer et télécharger », seul.
  await page.click("#fp-pdf-bouton");
  cas("Télécharger, fiche modifiée : « Enregistrer et télécharger » seul", await page.locator('#fp-pdf [data-a="fp-pdf-lancer"]').count() === 1
    && (await page.textContent('#fp-pdf [data-a="fp-pdf-lancer"]')).trim() === "Enregistrer et télécharger" && !(await page.textContent("#fp-pdf")).includes("fiche enregistrée"));
  await page.keyboard.press("Escape");
  // Échap sur une ligne choisie : le tableau entier ; Suppr le retire.
  await page.locator(".fp-ile-det .fp-tr").first().click();
  await page.keyboard.press("Escape");
  cas("Échap sur une ligne : le tableau entier reste choisi, plus de ligne", await page.evaluate(() => !!document.querySelector(".fp-ile-det.fp-ile-sel") && !document.querySelector(".fp-tr-sel")));
  await page.keyboard.press("Delete");
  cas("Suppr : « Tableau retiré. » avec Annuler", await toast(page, "Tableau retiré.") && await page.locator(".fp-ile-det").count() === 0
    && await page.evaluate(() => FICHES.ed.info.details.length === 0));
  await page.click("#toast .toast-action");
  cas("Annuler : le tableau revient à sa place", await page.locator(".fp-ile-det").count() === 1 && await page.evaluate(() => FICHES.ed.info.details.length > 0));
  await page.locator(".fp-ile-det .fp-tr").first().click();
  await page.keyboard.press("Escape");
  const presse = await page.evaluate(() => {
    const dt = new DataTransfer();
    document.activeElement.dispatchEvent(new ClipboardEvent("cut", { clipboardData: dt, bubbles: true, cancelable: true }));
    return { html: dt.getData("text/html"), txt: dt.getData("text/plain") };
  });
  cas("couper la rubrique : elle part, son texte dans le presse-papiers", await page.locator(".fp-ile-det").count() === 0 && presse.txt.includes(" : "));
  await curseur(page, P1);
  await coller(page, presse.html, presse.txt);
  const o1 = await ordre();
  cas("coller : le tableau revient sous le paragraphe du curseur", o1[o1.indexOf(P1) + 1] === "det" && await page.locator(".fp-ile-det").count() === 1);
  await page.locator(".fp-ile-det").click();
  const poignee = await page.locator('.fp-ile-det .fp-ile-barre [aria-label="Déplacer"]').boundingBox();
  const vise = await page.locator("#fp-hote [data-bid]", { hasText: P2 }).first().boundingBox();
  await page.mouse.move(poignee.x + poignee.width / 2, poignee.y + poignee.height / 2);
  await page.mouse.down();
  await page.mouse.move(poignee.x + 40, vise.y + 3, { steps: 8 });
  await page.mouse.move(poignee.x + 60, vise.y + 2, { steps: 4 });
  await page.mouse.up();
  const o2 = await ordre();
  cas("glisser par la poignée : le tableau se pose contre le paragraphe visé", o2.indexOf("det") !== o1.indexOf("det") && Math.abs(o2.indexOf("det") - o2.indexOf(P2)) === 1);
  await page.keyboard.press("ControlOrMeta+z");
  cas("Cmd+Z : le tableau revient où il était", (await ordre()).join("|") === o1.join("|"));
  // Juste après un glisser, un clic ne choisit rien (vientDeGlisser, 60 ms) : on attend.
  await att(100);
  await page.locator(".fp-ile-det .fp-tr").first().click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Alt+ArrowDown");
  cas("Alt+↓ : la rubrique descend d'un cran", (await ordre()).indexOf("det") === o1.indexOf("det") + 1);
  await page.keyboard.press("Escape");
  cas("Échap : retour au texte, plus de cadre", await page.evaluate(() => document.activeElement.id === "fp-hote" && !document.querySelector(".fp-ile-sel")));
  await page.keyboard.press("ControlOrMeta+z");
  await compose(page);

  // Enregistrer.
  await page.click('.fp-tete [data-a="fp-enregistrer"]');
  cas("Enregistrer : « Enregistré. »", await toast(page, "Enregistré."));
  const fr = annonce(SLUG).fiche?.fr;
  cas("Enregistrer : la fiche française rangée dans l'annonce, le texte avec", !!fr && JSON.stringify(fr.description || []).includes("Ajout de l’essai."));
  cas("Enregistrer : l'intertitre rangé", !!fr && (fr.description || []).some((x) => Array.isArray(x) && x[0] === "titre"));
  cas("Enregistrer : le tableau rangé sous le paragraphe", !!fr && (() => { const d = fr.description, i = d.findIndex((x) => typeof x === "string" && x.startsWith(P1)); return Array.isArray(d[i + 1]) && d[i + 1][0] === "details"; })());
  cas("Enregistrer : la description du site ne bouge pas", JSON.stringify(annonce(SLUG).description) === JSON.stringify(cible.description));
  cas("Enregistrer : le bouton s'éteint", await page.isDisabled('.fp-tete [data-a="fp-enregistrer"]'));
  if (SOURCE === "d1") {
    const verrou = await page.evaluate(() => FICHES.ed.sha);
    cas("D1 : la fiche est écrite dans la base, sans commit, et le verrou vaut « d<version> »",
      /^d\d+$/.test(verrou) && gh.git.commits.length === 0 && gh.commits.at(-1)?.slugs.includes(SLUG));
  }
  await page.evaluate(() => dispatchEvent(new Event("pagehide")));
  cas("Enregistrer : le brouillon local s'efface", !(await local()));

  // Le verrou a changé (un autre bien enregistré) mais pas la fiche : l'enregistrement repart seul.
  const autre = donnees().annonces.find((a) => a.slug !== SLUG && a.localite_slug !== "dubai").slug;
  await page.evaluate(async (s) => {
    const r = await (await fetch(`/api/gestion/annonces/${s}/fiche?langue=fr`)).json();
    const f = Object.fromEntries(["titre", "accroche", "description", "details", "equipements", "photos"].map((k) => [k, r.fiche[k]]));
    f.titre = f.titre + " (fiche)";
    await fetch(`/api/gestion/annonces/${s}/fiche`, { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify({ langue: "fr", sha: r.sha, fiche: f }) });
  }, autre);
  await curseur(page, P2, 0);
  await page.click('.fp-insp [data-a="fp-saut-page"]');
  cas("Saut de page : la page suivante s'ouvre sur le paragraphe du curseur", await page.evaluate(() => FICHES.ed.doc.some((b) => b.k === "saut")));
  await page.click('.fp-tete [data-a="fp-enregistrer"]');
  // Le « Enregistré. » d'avant est peut-être encore à l'écran : on attend la fiche rangée, puis on regarde.
  for (const fin = Date.now() + 8000; Date.now() < fin && !(annonce(SLUG).fiche.fr.description || []).some((x) => Array.isArray(x) && x[0] === "saut");) await page.waitForTimeout(100);
  cas("verrou changé, fiche inchangée : enregistré sans rien demander", await toast(page, "Enregistré.") && await page.locator("#voile:not([hidden]) .fp-fen").count() === 0
    && (annonce(SLUG).fiche.fr.description || []).some((x) => Array.isArray(x) && x[0] === "saut"));
  await compose(page);
  cas("la nouvelle page se montre entre deux pages, avec Retirer", await page.locator('.fp-entre [data-a="fp-saut-retirer"]').count() >= 1);

  // La fiche a changé entre-temps (Alix l'a enregistrée) alors que Greg garde un brouillon ; la relecture (30 s, ou le
  // retour sur l'onglet) la voit sans la poser : Enregistrer ouvre la fenêtre de conflit, jamais par-dessus.
  await page.locator(".fp-ile-equip").click();
  await page.click('.fp-ile-equip .fp-ile-barre [aria-label="Retirer"]');
  cas("Retirer une rubrique : « Équipements retirés. » avec Annuler", await toast(page, "Équipements retirés.") && await page.locator("#toast .toast-action").count() === 1);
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

  // Télécharger : le panneau sous le bouton, le PDF prêt. La fiche est enregistrée quand la page a sa réponse.
  await page.waitForFunction(() => !FICHES.ed.enr && document.querySelector('.fp-tete [data-a="fp-enregistrer"]').disabled, null, { timeout: 8000 }).catch(() => {});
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

  // Les correctifs de l'éditeur, sur le second bien.
  const ouvrir2 = async () => {
    await page.click('[data-a="fp-retour"]');
    await page.waitForSelector(".fp-lb-ligne");
    await page.fill("#fp-q", cible2.titre.slice(0, 18));
    await page.click(`.fp-lb[data-v="${SLUG2}"]`);
    await compose(page);
  };
  await ouvrir2();
  // Les blocs de la zone, dans l'ordre ; le curseur posé dans l'un d'eux (son id), au rang o ou à sa fin.
  const zoneBlocs = () => page.evaluate(() => [...document.querySelectorAll("#fp-hote [data-bid]")].map((el) => ({ id: +el.dataset.bid, k: el.dataset.k, t: el.textContent })));
  const curseurBloc = (id, o = "fin") => page.evaluate(([id, o]) => {
    const h = document.getElementById("fp-hote"), el = h.querySelector(`[data-bid="${id}"]`), r = document.createRange(), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), l = [];
    for (let n = w.nextNode(); n; n = w.nextNode()) l.push(n);
    if (!l.length) r.setStart(el, 0); else if (o === "fin") r.setStart(l.at(-1), l.at(-1).data.length); else r.setStart(l[0], o);
    r.collapse(true);
    h.focus();
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  }, [id, o]);
  const sansToast = () => page.evaluate(() => { document.getElementById("toast").hidden = true; });
  const accroche = () => page.evaluate(() => { const a = FICHES.ed.doc.find((b) => b.k === "accroche"); return { id: a.id, t: a.t }; });
  const b0 = await zoneBlocs(), acc0 = await accroche();
  cas("le second bien : l'accroche en tête du texte", b0[0]?.k === "accroche" && b0[0].id === acc0.id && !!acc0.t);

  // Au tout début du texte, Saut de page est éteint et Cmd+Entrée ne fait rien ; plus loin, il se rallume.
  await curseurBloc(b0[0].id, 0);
  cas("Saut de page éteint au début du texte", await attendre(page, () => document.querySelector('[data-a="fp-saut-page"]').getAttribute("aria-disabled") === "true"));
  await page.keyboard.press("ControlOrMeta+Enter");
  cas("Cmd+Entrée au début du texte : rien ne change", await page.evaluate(() => !FICHES.ed.doc.some((b) => b.k === "saut")));
  await curseurBloc(b0[1].id, 0);
  cas("Saut de page rallumé plus loin", await attendre(page, () => document.querySelector('[data-a="fp-saut-page"]').getAttribute("aria-disabled") === "false"));

  // L'accroche effacée lettre à lettre reste dans la zone, vide, le curseur dedans.
  await page.evaluate((id) => {
    const h = document.getElementById("fp-hote"), r = document.createRange();
    r.selectNodeContents(h.querySelector(`[data-bid="${id}"]`));
    h.focus();
    getSelection().removeAllRanges();
    getSelection().addRange(r);
  }, acc0.id);
  await page.keyboard.type("Zz");
  await page.keyboard.press("Backspace");
  await page.keyboard.press("Backspace");
  const accVide = await page.evaluate((id) => { const el = document.querySelector(`#fp-hote [data-bid="${id}"]`), s = getSelection(); return !!el && el.textContent === "" && el.contains(s.anchorNode); }, acc0.id);
  await page.keyboard.type("Y");
  cas("accroche effacée lettre à lettre : elle reste, vide, le curseur dedans, et la frappe suivante y entre", accVide && (await accroche()).t === "Y");
  await page.keyboard.press("ControlOrMeta+z");
  cas("Cmd+Z : l'accroche revient", (await accroche()).t === acc0.t);

  // Entrée en tête de l'accroche, puis Retour arrière : l'accroche telle qu'elle était.
  await curseurBloc(acc0.id, 0);
  await page.keyboard.press("Enter");
  const ouvert = await zoneBlocs();
  await page.keyboard.press("Backspace");
  const rejoint = await zoneBlocs(), acc1 = await accroche();
  cas("Entrée en tête de l'accroche, puis Retour arrière : l'accroche reste l'accroche", ouvert[0].t === "" && ouvert[1].id === acc0.id && ouvert[1].k === "accroche"
    && rejoint[0].id === acc0.id && rejoint[0].k === "accroche" && acc1.id === acc0.id && acc1.t === acc0.t);

  // Suppr gardé enfoncé au bout du paragraphe d'avant le tableau : ni choisi ni retiré ; un nouvel appui le choisit.
  const avantDet = await page.evaluate(() => { const d = document.querySelector('#fp-hote [data-k="det"]').previousElementSibling; return { id: +d.dataset.bid, t: d.textContent }; });
  await curseurBloc(avantDet.id, avantDet.t.length - 2);
  for (let i = 0; i < 5; i++) await page.keyboard.down("Delete");
  await page.keyboard.up("Delete");
  cas("Suppr gardé enfoncé : le tableau d'après n'est ni choisi ni retiré", await page.evaluate(() => document.querySelectorAll(".fp-ile-det").length === 1 && !document.querySelector(".fp-ile-sel")
    && FICHES.ed.info.details.length > 0) && (await zoneBlocs()).find((b) => b.id === avantDet.id)?.t === avantDet.t.slice(0, -2));
  await sansToast();
  await page.keyboard.press("Delete");
  const choisi = await page.evaluate(() => !!document.querySelector(".fp-ile-det.fp-ile-sel") && document.activeElement.id === "fp-hote");
  await page.keyboard.press("Delete");
  cas("un nouvel appui choisit le tableau, le suivant le retire", choisi && await toast(page, "Tableau retiré.") && await page.locator(".fp-ile-det").count() === 0);
  await page.keyboard.press("ControlOrMeta+z");

  // Une sélection remplacée qui emporte des rubriques le dit, avec Annuler.
  await page.keyboard.press("ControlOrMeta+a");
  await sansToast();
  await coller(page, "", "Texte collé.");
  cas("Cmd+A puis coller : « Texte effacé. » avec Annuler", await toast(page, "Texte effacé.") && await page.locator("#toast .toast-action").count() === 1 && await page.locator(".fp-ile").count() === 0);
  await page.keyboard.press("ControlOrMeta+z");
  cas("Cmd+Z : le texte et les rubriques reviennent", await page.locator(".fp-ile").count() === 2 && !(await zoneBlocs()).some((b) => b.t === "Texte collé."));
  await page.evaluate((id) => {
    const h = document.getElementById("fp-hote"), el = h.querySelector(`[data-bid="${id}"]`), d = h.querySelector('[data-k="det"]'), w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT), r = document.createRange(), s = getSelection();
    let n, der = null;
    while ((n = w.nextNode())) der = n;
    r.setStart(der, der.data.length);
    r.collapse(true);
    h.focus();
    s.removeAllRanges();
    s.addRange(r);
    s.extend(h, [...h.childNodes].indexOf(d) + 1);
  }, avantDet.id);
  await sansToast();
  await page.keyboard.type("!");
  cas("une frappe sur une sélection qui prend le tableau : « Tableau retiré. » avec Annuler", await toast(page, "Tableau retiré.") && await page.locator("#toast .toast-action").count() === 1
    && await page.locator(".fp-ile-det").count() === 0);
  await page.keyboard.press("ControlOrMeta+z");

  // Au clavier, Tab depuis un tableau passe par sa barre (Déplacer, Retirer), puis plus loin.
  await page.locator(".fp-ile-det").click();
  // Le focus et le choix, lus après la sortie de focus (traitée au tour suivant).
  const focusIle = () => page.evaluate(() => new Promise((ok) => setTimeout(() => { const a = document.activeElement; ok(`${a.getAttribute("aria-label")}|${!!a.closest(".fp-ile-det.fp-ile-sel")}`); }, 30)));
  await page.keyboard.press("Tab");
  const tab1 = await focusIle();
  await page.keyboard.press("Tab");
  const tab2 = await focusIle();
  await page.keyboard.press("Tab");
  cas("Tab après un tableau : Déplacer, Retirer, puis plus loin", tab1 === "Déplacer|true" && tab2 === "Retirer|true"
    && await attendre(page, () => document.activeElement !== document.body && !document.activeElement.closest(".fp-ile-det") && !document.querySelector(".fp-ile-det.fp-ile-sel")));

  // Le bandeau d'erreur de mise en page part dès que la carte revient.
  const apercu = (u) => /\/fiche\/apercu$/.test(u.pathname);
  await page.route(apercu, (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erreur: "Mise en page impossible." }) }));
  await curseurBloc(avantDet.id);
  await page.keyboard.type("a");
  const bandeau = await attendre(page, () => !!document.querySelector("#fp-defile > .fp-erreur"));
  await page.unroute(apercu);
  await page.keyboard.type("b");
  await compose(page);
  cas("le bandeau d'erreur de mise en page part quand la carte revient", bandeau && await attendre(page, () => !document.querySelector("#fp-defile > .fp-erreur")));

  // Le cache des cartes est borné : après 21 mises en page de plus, la première se redemande.
  for (let i = 0; i < 21; i++) {
    await page.keyboard.type("q");
    await page.evaluate(() => A["fp-recomposer"]());
    await compose(page);
  }
  const nApercus = apercus.length;
  for (let i = 0; i < 21; i++) await page.keyboard.press("Backspace");
  await att(1600);
  cas("le cache des cartes est borné : une mise en page ancienne se redemande", apercus.length > nApercus);

  // Une nouvelle page en fin de texte, après les marques des deux tableaux retirés : enregistrée, puis rouverte, elle se
  // voit, la frappe la garde, Retirer (au clavier) la retire et ramène le curseur au début du bloc qui ouvrait la page.
  await page.locator(".fp-ile-det").click();
  await page.keyboard.press("Escape");
  await page.keyboard.press("Delete");
  await page.locator(".fp-ile-equip").click();
  await page.keyboard.press("Delete");
  const dernier = (await zoneBlocs()).at(-1);
  await curseurBloc(dernier.id);
  await page.keyboard.press("ControlOrMeta+Enter");
  const sautPose = await page.evaluate(() => FICHES.ed.doc.some((b) => b.k === "saut") && !FICHES.ed.info.details.length && !FICHES.ed.info.equipements.length);
  await sansToast();
  await page.click('.fp-tete [data-a="fp-enregistrer"]');
  const enregistre = await toast(page, "Enregistré.");
  await ouvrir2();
  cas("nouvelle page en fin de texte : enregistrée, puis rouverte, « Nouvelle page ici » et Retirer", sautPose && enregistre && await page.locator('.fp-entre [data-a="fp-saut-retirer"]').count() === 1);
  await curseurBloc((await zoneBlocs()).find((b) => b.t).id);
  await page.keyboard.type("x");
  cas("la frappe suivante garde la nouvelle page", await page.evaluate(() => FICHES.ed.doc.some((b) => b.k === "saut")));
  await compose(page);
  const sautDe = await page.getAttribute('.fp-entre [data-a="fp-saut-retirer"]', "data-v");
  await page.focus('.fp-entre [data-a="fp-saut-retirer"]');
  await page.keyboard.press("Enter");
  cas("Retirer « Nouvelle page ici » au clavier : la page part, le curseur au début du bloc qui l'ouvrait", await page.evaluate((v) => {
    const s = getSelection(), el = document.querySelector(`#fp-hote [data-bid="${v}"]`);
    return !FICHES.ed.doc.some((b) => b.k === "saut") && document.activeElement.id === "fp-hote" && !!el && el.contains(s.anchorNode) && s.anchorOffset === 0;
  }, sautDe));
  await page.close();

  console.log("iPhone");
  const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  // Safari sur iPhone : la page le reconnaît à navigator.platform.
  await contexte.addInitScript(() => Object.defineProperty(Navigator.prototype, "platform", { get: () => "iPhone" }));
  const tel = await contexte.newPage();
  await connecter(tel);
  await tel.tap('#bas [data-a="plus"]');
  await tel.tap('#voile [data-a="plus-aller"][data-v="fiches"]');
  await tel.waitForSelector(".fp-lb-ligne");
  cas("iPhone : « Fiches PDF » dans Plus, la liste s'ouvre", await tel.locator(".fp-lb-ligne").count() > 0);
  cas("iPhone : le rond + à droite de la recherche, 44 px, sans couvrir une corbeille", await tel.evaluate(() => { const n = document.querySelector(".fp-nouveau").getBoundingClientRect(), q = document.querySelector(".fp-q").getBoundingClientRect(); return Math.round(n.width) === 44 && n.right > innerWidth - 24 && n.left >= q.right + 8 && n.bottom <= document.querySelector(".fp-lignes").getBoundingClientRect().top; }));
  cas("iPhone : la corbeille visible sans survol", (await tel.locator(".fp-lb-suppr").first().evaluate((e) => getComputedStyle(e).opacity)) === "1");
  await att(800);
  await capture(tel, "fiches-liste-iphone");
  await tel.fill("#fp-q", cible.titre.slice(0, 18));
  await tel.tap(`.fp-lb[data-v="${SLUG}"]`);
  await compose(tel);
  cas("iPhone : la page tient dans la largeur", await tel.evaluate(() => { const p = document.querySelector("#page-1").getBoundingClientRect(); return p.left >= 0 && p.right <= innerWidth; }));
  {
    // La version anonyme se choisit aussi sur iPhone (Greg, 21.12.2026) : l'aperçu la suit, Télécharger la propose.
    const v = tel.locator('.fp-tel-outils [data-a="fp-version"]');
    cas("iPhone : Avec coordonnées et Anonyme, sous la barre Titre, Texte, Puces", await v.count() === 2 && await tel.evaluate(() => {
      const g = document.querySelector(".fp-tel-outils .fp-version").getBoundingClientRect(), r = document.querySelector(".fp-tel-ruban").getBoundingClientRect();
      return g.top >= r.bottom + 16 && g.left >= 0 && g.right <= innerWidth;
    }));
    await tel.tap('.fp-tel-outils [data-a="fp-version"][data-v="anonyme"]');
    await compose(tel);
    await capture(tel, "fiches-anonyme-iphone");
    cas("iPhone : Anonyme, l'aperçu sans le bandeau du logo", await tel.evaluate(() => FICHES.ed.version === "anonyme") && await tel.locator("#page-1 .fp-couv-logo").count() === 0);
    await tel.tap('.fp-barre-tel [data-a="fp-pdf"]');
    cas("iPhone : Télécharger suit la version de la barre, sans la redemander", await tel.evaluate(() => FICHES.ed.pdf?.version === "anonyme") && await tel.locator('#voile [data-v^="version:"]').count() === 0);
    await tel.tap('#voile [data-a="fp-pdf-fermer"]');
    await tel.tap('.fp-tel-outils [data-a="fp-version"][data-v="marque"]');
    await compose(tel);
  }
  cas("iPhone : Télécharger et Enregistrer dans la barre du bas", await tel.locator('.fp-barre-tel [data-a="fp-pdf"]').count() === 1 && await tel.locator('.fp-barre-tel [data-a="fp-enregistrer"]').count() === 1);
  await att(700);
  await capture(tel, "fiches-editeur-iphone");
  if (process.env.CAPTURES) await tel.locator("#page-1").screenshot({ path: path.join(process.env.CAPTURES, "fiches-couverture-iphone.png") });
  cas("iPhone : la page ne se zoome pas pendant l'écriture", await tel.evaluate(() => /maximum-scale=1/.test(document.querySelector('meta[name="viewport"]').content)));
  cas("iPhone : la barre Titre, Texte, Puces, Annuler et Rétablir collée en haut", await tel.evaluate(() => getComputedStyle(document.querySelector(".fp-tel-ruban")).position === "sticky"
    && document.querySelectorAll('.fp-tel-ruban [data-a="fp-forme"]').length === 3 && !!document.querySelector('.fp-tel-ruban [data-a="fp-annuler"]')));
  const paraTel = tel.locator("#fp-hote .fp-x-p").nth(1);
  await paraTel.scrollIntoViewIfNeeded();
  await paraTel.tap();
  await tel.keyboard.press("End");
  await tel.keyboard.type(" Depuis l’iPhone.");
  cas("iPhone : toucher le texte et écrire", await tel.evaluate(() => document.activeElement.id === "fp-hote" && FICHES.ed.doc.some((b) => (b.t || "").includes(" Depuis l’iPhone."))));
  const ileTel = tel.locator(".fp-ile").first();
  await ileTel.scrollIntoViewIfNeeded();
  await ileTel.tap();
  cas("iPhone : une rubrique touchée, sa barre au-dessus d'elle, à la taille du doigt", await tel.evaluate(() => {
    const i = document.querySelector(".fp-ile-sel"), b = i && i.querySelector(".fp-ile-barre"), r = b && b.getBoundingClientRect();
    return !!i && r.bottom <= i.getBoundingClientRect().top && [...b.querySelectorAll("button")].every((x) => x.getBoundingClientRect().height >= 39);
  }));
  const genre = await tel.evaluate(() => document.querySelector(".fp-ile-sel").classList.contains("fp-ile-det") ? "det" : "equip");
  // Le tableau choisi, touché de nouveau : en plein écran, une ligne par libellé et valeur, à la taille du doigt ; une
  // ligne se retire (corbeille), une valeur se corrige, OK fait un seul pas d'annulation.
  if (genre === "det") {
    const lignesTel = () => tel.evaluate(() => FICHES.ed.info.details.map((r) => r.join(" : ")));
    const avantTel = await lignesTel();
    const iTypeTel = Math.max(0, avantTel.findIndex((l) => l.startsWith("Type : ")));
    await tel.locator(`.fp-ile-det .fp-tr[data-i="${iTypeTel}"]`).tap();
    cas("iPhone : le tableau touché de nouveau s'ouvre en plein écran, une ligne par détail, à la taille du doigt", await tel.locator(".fp-ed-tel .fp-tab-l").count() === avantTel.length
      && await tel.evaluate(() => [...document.querySelectorAll(".fp-tab-retirer")].every((b) => b.getBoundingClientRect().height >= 44)
        && getComputedStyle(document.querySelector(".fp-tab-b")).fontSize === "17px"));
    await capture(tel, "fiches-tableau-iphone");
    await tel.tap(`.fp-tab-retirer[data-v="${iTypeTel}"]`);
    const iV = 0;
    await tel.fill(`.fp-tab-b[data-k="${iV}"]`, "Villa contemporaine");
    await tel.fill(`.fp-tab-a[data-k="${iV}"]`, " ");
    cas("iPhone : OK s'éteint tant qu'un libellé est vide", await tel.isDisabled('[data-a="fp-tab-ok"]'));
    const lib = avantTel.filter((_, k) => k !== iTypeTel)[iV].split(" : ")[0];
    await tel.fill(`.fp-tab-a[data-k="${iV}"]`, lib);
    await tel.tap('[data-a="fp-tab-ok"]');
    const apresTel = await lignesTel();
    cas("iPhone : OK, la ligne Type partie, la valeur corrigée, « Tableau modifié. » avec Annuler", await toast(tel, "Tableau modifié.") && apresTel.length === avantTel.length - 1
      && !apresTel.some((l) => l.startsWith("Type : ")) && apresTel[iV] === lib + " : Villa contemporaine" && await tel.locator(".fp-ed-tel").count() === 0
      && await tel.locator(".fp-ile-det.fp-ile-sel").count() === 1);
    await tel.tap("#toast .toast-action");
    cas("iPhone : Annuler, le tableau d'avant", JSON.stringify(await lignesTel()) === JSON.stringify(avantTel));
    await tel.locator(".fp-ile-det").tap();
  }
  await tel.tap('.fp-ile-sel .fp-ile-barre [aria-label="Retirer"]');
  cas("iPhone : Retirer, avec Annuler", await toast(tel, genre === "det" ? "Tableau retiré." : "Équipements retirés.") && await tel.locator(`.fp-ile-${genre}`).count() === 0);
  await tel.tap('[data-a="fp-plein"][data-v="ajouter"]');
  cas("iPhone : Ajouter en plein écran, la rubrique retirée avec son +", await tel.locator(".fp-plein-ecran h2", { hasText: "Ajouter" }).count() === 1
    && await tel.locator(`.fp-plein-ecran [data-a="fp-rubrique"][data-v="${genre}"] .fp-el-plus`).count() === 1);
  await att(500);
  await capture(tel, "fiches-ajouter-iphone");
  await tel.tap(`.fp-plein-ecran [data-a="fp-rubrique"][data-v="${genre}"]`);
  cas("iPhone : la rubrique revient, le plein écran se ferme", await tel.locator(".fp-plein-ecran").count() === 0 && await tel.locator(`.fp-ile-${genre}`).count() === 1);
  await tel.tap('.fp-barre-tel [data-a="fp-enregistrer"]');
  cas("iPhone : Enregistrer", await toast(tel, "Enregistré."));
  cas("iPhone : le texte écrit est rangé", JSON.stringify(annonce(SLUG).fiche.fr.description).includes("Depuis l’iPhone."));
  await tel.tap('[data-a="fp-retour"]');
  await tel.waitForSelector(".fp-lb-ligne");
  cas("iPhone : la page peut de nouveau se zoomer hors de l'éditeur", await tel.evaluate(() => !/maximum-scale/.test(document.querySelector('meta[name="viewport"]').content)));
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
