// La gestion au doigt (V2.2.0) : un iPhone simulé (écran tactile, 390 px) dans Chromium. Le menu « Plus », les champs
// sans zoom, les cibles de 44 px, les filtres en feuille, la liste avec le prix, la fiche (balayage, panneaux, visibilité
// en menu), les photos rangées par un appui long, et l'écran d'accueil (manifeste et icône sans session).
//
// Avec le parcours de l'ordinateur : npm run test:navigateur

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
const { fauxD1, fauxGithub, fauxR2, fauxGemini, JPEG } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
const { indexAvecModules } = await import(pathToFileURL(path.join(SITE, "gestion", "modules.mjs")));
const { lireClient } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));

const HOTE = "https://gestion.fourseasonsproperties.ch";
const EMAIL = "essai@telephone.test";
const MDP = "mot-de-passe-du-parcours";
const gh = fauxGithub(RACINE);
fauxGemini();
const R2 = fauxR2();
const D1 = await fauxD1();
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };
const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: "gregory-lyonnet", email: EMAIL, role: "admin", hash: await fabriquerHash(MDP) }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30), PHOTOS: R2, RECHERCHES: D1,
  ACCES_SECRET: "a".repeat(40), COMPTEURS: D1,
  ASSETS: {
    fetch(requete) {
      let p = decodeURIComponent(new URL(requete.url).pathname);
      if (p.endsWith("/")) p += "index.html";
      const f = path.join(SITE, p);
      if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return new Response("absent", { status: 404 });
      // index.html tel que le déploiement l'écrit pour Four Seasons (scripts/site-config.mjs) : sans les modules qu'elle n'a pas.
      const corps = p === "/gestion/index.html" ? indexAvecModules(fs.readFileSync(f, "utf8"), lireClient("fourseasons").modules) : fs.readFileSync(f);
      return new Response(corps, { headers: { "content-type": TYPES[path.extname(f)] || "application/octet-stream" } });
    },
  },
};

// Le serveur local : le navigateur parle à localhost, le worker croit servir gestion.fourseasonsproperties.ch.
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
// Les captures d'écran des essais, dans le dossier CAPTURES quand il est donné.
const capture = async (nom) => { if (process.env.CAPTURES) await page.screenshot({ path: path.join(process.env.CAPTURES, nom + ".png") }); };
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}
const donnees = () => gh.donnees();
const lireR2 = (cle) => R2.objets.has(cle);

// L'annonce des Nouveautés s'ouvre une fois par appareil pour un admin (module apparence, allumé en V2.15.0) : ces
// parcours testent autre chose, on la marque vue d'avance. gestion-apparence-navigateur teste l'annonce elle-même.
const nvVueDAvance = () => { try { localStorage.setItem("fsp-nouveautes-vues", "1"); } catch (e) {} };
const navigateur = await chromium.launch();
const ouvrirContexte = navigateur.newContext.bind(navigateur);
navigateur.newContext = async (o) => { const c = await ouvrirContexte(o); await c.addInitScript(nvVueDAvance); return c; };
const contexte = await navigateur.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
const page = await contexte.newPage();
const cdp = await contexte.newCDPSession(page);
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
const att = (ms) => new Promise((r) => setTimeout(r, ms));
const toast = async (texte) => { await page.locator("#toast", { hasText: texte }).waitFor({ timeout: 8000 }); return true; };
const toucher = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
// L'élément attendu visible avant d'être mesuré : sur la CI, la fiche ouverte n'a parfois pas encore de boîte (14.12.2026).
const centre = async (sel) => { const l = page.locator(sel).first(); await l.waitFor({ state: "visible" }); const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
// Les cibles visibles de moins de 44 px de haut ou de large, dans une partie de la page. Mesurées une fois les animations
// finies : pendant l'arrivée (app.css, html.arrivee), un reste de translation fait tomber une boîte à 43,99998 px (17.12.2026).
// Une animation sans fin (endTime infini) ne s'attend pas.
const finies = () => page.evaluate(() => Promise.all(document.getAnimations()
  .filter((a) => a.effect?.getComputedTiming().endTime !== Infinity).map((a) => a.finished.catch(() => null))).then(() => null));
const petites = async (racine) => (await finies(), page.evaluate((r) => [...document.querySelectorAll(`${r} button, ${r} a, ${r} .deroulant, ${r} label:has(.case)`)].filter((e) => {
  const b = e.getBoundingClientRect(), s = getComputedStyle(e);
  return b.width > 0 && b.height > 0 && s.visibility !== "hidden" && !e.closest(".vignettes") && (b.height < 44 || b.width < 44);
}).map((e) => `${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 20)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`), racine));

try {
  console.log("L'écran d'accueil");
  const libre = await navigateur.newContext();
  const manifeste = await libre.request.get(ADRESSE + "/gestion/manifest.webmanifest");
  const icone = await libre.request.get(ADRESSE + "/gestion/icones/apple-touch-icon.png");
  cas("le manifeste et l'icône se lisent sans session", manifeste.status() === 200 && (await manifeste.json()).start_url === "/gestion/" && icone.status() === 200);
  cas("le reste de la gestion demande toujours la session", (await libre.request.get(ADRESSE + "/gestion/app/socle.js", { maxRedirects: 0 })).status() === 303);
  await libre.close();

  console.log("Connexion et arrivée");
  await page.goto(ADRESSE + "/gestion/connexion");
  cas("la page de connexion porte l'icône d'écran d'accueil", await page.locator('link[rel="apple-touch-icon"]').count() === 1);
  // Safari donne aux champs une largeur naturelle bien plus grande que Chromium : size la simule (24.12.2026).
  cas("la connexion tient dans l'écran, même quand les champs sont larges d'office comme dans Safari", await page.evaluate(() => {
    const champs = [...document.querySelectorAll("#formulaire input")];
    champs.forEach((c) => { c.size = 60; });
    const tient = document.querySelector("#bouton").getBoundingClientRect().right <= innerWidth - 16;
    champs.forEach((c) => c.removeAttribute("size"));
    return tient;
  }));
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="pass"]', MDP);
  await Promise.all([page.waitForURL(/\/gestion\/$/), page.locator('#formulaire [type="submit"]').tap()]);
  await page.waitForFunction(() => typeof S !== "undefined" && S.pret && document.querySelectorAll(".liste-ligne").length > 0);
  cas("Genève à l'arrivée, avec le nombre de biens de chaque site", (await page.textContent("h1.titre-page")).trim() === "Genève"
    && /Genève\s*\d+/.test(await page.textContent(".villes")) && /Marbella\s*\d+/.test(await page.textContent(".villes")));
  cas("les champs en 16 px : pas de zoom à la saisie", await page.evaluate(() => getComputedStyle(document.querySelector("#q")).fontSize === "16px"));
  const cibles = await petites("#vue");
  cas("portefeuille : aucune cible sous 44 px", !cibles.length);
  if (cibles.length) console.log("       " + cibles.join(" | "));

  console.log("Le menu « Plus »");
  await page.tap('#bas [data-a="plus"]');
  cas("Greg, les réglages, les paramètres d'Alix, la déconnexion et la version", /Greg/.test(await page.textContent("#voile"))
    && await page.locator('#voile [data-v="parametres"]').count() === 1 && await page.locator('#voile [data-a="deconnexion"]').count() === 1
    && (await page.textContent("#voile .version-feuille")).trim() === await page.evaluate(() => VERSIONS[0].numero));
  // La feuille Plus ouverte, la barre du bas reste visible au-dessus du voile, et la feuille s'arrête sur elle (Greg, 21.12.2026).
  const plusOuvert = await page.evaluate(() => {
    const bas = document.querySelector("#bas").getBoundingClientRect(), f = document.querySelector("#voile .feuille-plus").getBoundingClientRect();
    const dessus = document.elementFromPoint(bas.left + bas.width / 2, bas.top + bas.height / 2);
    return { barre: !!dessus?.closest("#bas"), colle: Math.round(bas.top - f.bottom), hauteur: Math.round(bas.height) };
  });
  if (process.env.CAPTURES) { await att(400); await capture("plus-iphone"); }
  // Tout tient au-dessus de la barre, « Se déconnecter » compris, sans défiler (relecture du 21.12.2026) ; Plus dit qu'il est ouvert.
  cas("Plus : Se déconnecter se voit sans défiler, Plus est marqué ouvert", await page.evaluate(() => {
    const b = document.querySelector('#voile [data-a="deconnexion"]').getBoundingClientRect();
    return document.elementFromPoint(b.left + b.width / 2, b.top + b.height / 2)?.closest('[data-a="deconnexion"]') !== null && b.bottom <= document.querySelector("#bas").getBoundingClientRect().top;
  }) && await page.getAttribute('#bas [data-a="plus"]', "aria-expanded") === "true");
  cas("Plus ouvert : la barre du bas reste là, la feuille posée dessus", plusOuvert.barre && plusOuvert.colle >= 0 && plusOuvert.colle <= 2, plusOuvert);
  await page.tap('#bas [data-a="plus"]');
  cas("Plus touché de nouveau referme la feuille", await page.evaluate(() => document.querySelector("#voile").hidden));
  await page.tap('#bas [data-a="plus"]');
  await page.tap('#bas [data-v="recherches"]');
  cas("un autre onglet de la barre referme Plus et y va", await page.evaluate(() => document.querySelector("#voile").hidden && S.vue === "recherches"));
  await page.tap('#bas [data-a="plus"]');
  await page.tap('#voile [data-v="parametres"]');
  cas("les paramètres d'Alix s'ouvrent depuis le téléphone", (await page.textContent("h1.titre-page")).trim() === "Paramètres");
  await page.tap('#bas [data-a="plus"]');
  await page.tap("#voile .version-feuille");
  cas("la page des versions aussi", (await page.textContent("h1.titre-page")).trim() === "Versions");
  await page.tap('#bas [data-v="portefeuille"]');

  console.log("Les filtres et la liste");
  await page.tap('.filtres-tel [data-a="filtres"]');
  await page.tap("#ff-trans + .deroulant");
  await page.tap('.menu-deroulant .sugg[data-valeur="location"]');
  await att(100);
  const afficher = (await page.textContent("#ff-ok")).trim();
  cas("la feuille compte les biens au fil des choix", /^Afficher \d+ biens?$|^Aucun bien$/.test(afficher) && await page.evaluate(() => S.trans === "location"));
  await page.tap("#ff-ok");
  cas("le bouton dit qu'un filtre est choisi", (await page.textContent('.filtres-tel [data-a="filtres"]')).includes("(1)"));
  await page.tap('.filtres-tel [data-a="filtres"]');
  await page.tap('[data-a="filtres-effacer"]');
  // Le tri par prix a son propre réglage, juste sous « Les plus récents », à 16 px au moins (Greg, vocal du 10.12.2026).
  const reglages = await page.evaluate(() => [...document.querySelectorAll("#voile .filtres-feuille .deroulant")].map((d) => { const r = d.getBoundingClientRect(); return { t: d.textContent.trim(), haut: r.top, bas: r.bottom }; }));
  const iRecent = reglages.findIndex((r) => r.t === "Les plus récents");
  cas("téléphone : « Trier par prix » puis « Trier par surface » juste sous « Les plus récents »", iRecent >= 0 && reglages[iRecent + 1]?.t === "Trier par prix" && reglages[iRecent + 2]?.t === "Trier par surface");
  cas("sans filtre, pas de « Tout effacer »", !(await page.$('#voile [data-a="filtres-effacer"]')));
  cas("téléphone : 16 px au moins sous chaque réglage", reglages.every((r, i) => i === 0 || r.haut - reglages[i - 1].bas >= 16));
  await page.tap("#ff-tri + .deroulant");
  cas("le menu « Les plus récents » ne propose plus les prix", await page.evaluate(() => ![...document.querySelectorAll(".menu-deroulant .sugg")].some((s) => /^Prix/.test(s.textContent.trim()))));
  await page.keyboard.press("Escape");
  await att(100);
  await page.tap("#ff-prix + .deroulant");
  await page.tap('.menu-deroulant .sugg[data-valeur="decroissant"]');
  await att(100);
  cas("« Tout effacer » apparaît dès le choix, sans rouvrir la feuille", !!(await page.$('#voile [data-a="filtres-effacer"]')));
  cas("« Prix décroissant » se choisit dans son menu et compte comme un filtre", await page.evaluate(() => S.prix === "decroissant" && S.tri === "recent")
    && (await page.textContent("#ff-prix + .deroulant")).trim() === "Prix décroissant" && await page.evaluate(() => filtresActifs() === 1));
  await page.tap("#ff-tri + .deroulant");
  await page.tap('.menu-deroulant .sugg[data-valeur="recent"]');
  await att(100);
  cas("…et choisir « Les plus récents » le remet à « Trier par prix »", await page.evaluate(() => S.prix === "") && (await page.textContent("#ff-prix + .deroulant")).trim() === "Trier par prix");
  cas("…et « Tout effacer » s'en va quand il ne reste aucun filtre", !(await page.$('#voile [data-a="filtres-effacer"]')));
  await page.tap("#ff-prix + .deroulant");
  await page.tap('.menu-deroulant .sugg[data-valeur="croissant"]');
  await att(100);
  await page.tap("#ff-ok");
  cas("un prix choisi : le bouton dit « Filtres (1) »", (await page.textContent('.filtres-tel [data-a="filtres"]')).trim() === "Filtres (1)");
  await page.tap('.filtres-tel [data-a="filtres"]');
  await page.tap('[data-a="filtres-effacer"]');
  cas("« Tout effacer » enlève aussi le tri par prix", await page.evaluate(() => S.prix === "" && filtresActifs() === 0)
    && (await page.textContent("#ff-prix + .deroulant")).trim() === "Trier par prix");
  await page.tap("#ff-ok");
  await page.tap('.vues [data-v="liste"]');
  cas("la liste montre le prix", await page.evaluate(() => { const p = document.querySelector(".liste-prix-tel"); return !!p && getComputedStyle(p).display !== "none" && /CHF|demande/.test(p.textContent); }));
  await page.tap('.vues [data-v="grille"]');

  console.log("La fiche");
  const slug = await page.evaluate(() => BIENS.find((b) => b.site === "geneve" && b.statut === "enligne" && b.photos.length > 3 && b.pdf.length).slug);
  await page.evaluate((s) => A.ouvrir(s), slug);
  await page.waitForSelector(".f-titre");
  const [px, py] = await centre(".f-photo");
  await toucher("touchStart", px + 100, py); await toucher("touchMove", px - 20, py); await toucher("touchMove", px - 100, py); await toucher("touchEnd");
  await att(200);
  cas("on balaie la photo du doigt", /^2 \//.test((await page.textContent(".f-photo .compteur")).trim()));
  // V2.5.0 : l'annonce (Présentation) juste après les chiffres, puis les panneaux, repliés.
  const ordre = await page.evaluate(() => {
    const y = (sel) => document.querySelector(sel).getBoundingClientRect().top;
    const n = document.querySelector("#nf-panneau");
    return { specs: y(".specs"), notes: y("#nf-panneau"), pres: y(".bloc"), cote: y(".cote"), replie: getComputedStyle(document.querySelector(".panneau:not(.nf-panneau) .panneau-corps")).display === "none",
      ouvert: getComputedStyle(document.querySelector("#nf-panneau .panneau-corps")).display !== "none",
      apresSpecs: n.previousElementSibling === null && n.parentElement.previousElementSibling?.classList.contains("specs") };
  });
  // Étape 2 de l'espace Notes : Notes juste après les chiffres, ouvert, puis l'annonce (maquette « Fiche d'un bien sur l'iPhone »).
  if (process.env.CAPTURES) { const y = await page.evaluate(() => { const p = document.querySelector("#plan"), y = p.scrollTop; document.querySelector(".specs").scrollIntoView(); p.scrollTop -= 80; return y; }); await capture("5-iphone-bien-notes"); await page.evaluate((y) => { document.querySelector("#plan").scrollTop = y; }, y); }
  cas("ordre au téléphone : les chiffres, puis Notes ouvert, puis l'annonce, puis les panneaux repliés", ordre.specs < ordre.notes && ordre.notes < ordre.pres && ordre.pres < ordre.cote
    && ordre.apresSpecs && ordre.replie && ordre.ouvert);
  cas("les chiffres en bande compacte : trois colonnes, plus petits", await page.evaluate(() => {
    const g = document.querySelector(".specs"), b = g.querySelector(".spec b");
    return getComputedStyle(g).gridTemplateColumns.split(" ").length === 3 && parseFloat(getComputedStyle(b).fontSize) <= 16;
  }));
  cas("Présentation : la bascule et « Modifier » côte à côte, à 44 px", await page.evaluate(() => {
    const m = document.querySelector('.pres-actions [data-a="modifier"]'), l = document.querySelector('.pres-actions [data-a="langue"]');
    return !!m && m.getBoundingClientRect().height >= 44 && Math.abs(m.getBoundingClientRect().top - l.getBoundingClientRect().top) < 2;
  }));
  // Propriétaire vide : une ligne et « Renseigner », rien à déplier.
  await page.evaluate((x) => { const b = bienDe(x); b.proprietaire = { nom: "", tel: "", email: "", adresse: "", note: "" }; b.partage = { mode: "direct", agence: "", agent: "" }; b.commission = null; rendreGarder(); }, slug);
  await page.tap('.deplier[data-v="Propriétaire"]');
  cas("propriétaire vide : une ligne et « Renseigner », jamais dépliée", await page.evaluate(() => {
    const p = document.querySelector(".panneau.proprio-vide");
    return !!p && getComputedStyle(p.querySelector(".panneau-corps")).display === "none" && p.querySelector(".panneau-tete .btn").textContent === "Renseigner" && p.getBoundingClientRect().height < 70;
  }));
  await page.evaluate((x) => { const b = bienDe(x); b.proprietaire.nom = "Jean Rempli"; rendreGarder(); }, slug);
  cas("rempli, le panneau du propriétaire se déplie", await page.evaluate(() => !document.querySelector(".panneau.proprio-vide")
    && getComputedStyle([...document.querySelectorAll(".panneau")].find((p) => p.querySelector('[data-v="Propriétaire"]')).querySelector(".panneau-corps")).display !== "none"));
  await page.tap('.deplier[data-v="Propriétaire"]');
  await page.tap('.deplier[data-v="Documents"]');
  cas("un panneau s'ouvre au toucher", await page.evaluate(() => getComputedStyle(document.querySelector(".panneau.ouvert .panneau-corps")).display !== "none"));
  const ciblesFiche = await petites(".f-haut, #vue .cote, #vue .bloc-tete");
  cas("fiche : aucune cible sous 44 px", !ciblesFiche.length);
  if (ciblesFiche.length) console.log("       " + ciblesFiche.join(" | "));
  {
    // « PDF ↓ » au doigt : une feuille, « Fiche PDF » et le nom du bien, quatre tuiles.
    await page.tap("#pdf-bouton");
    await page.waitForSelector("#voile .fenetre-pdf");
    const f = await page.evaluate(() => ({ titre: document.querySelector("#f-titre").textContent, liens: [...document.querySelectorAll("#voile a.pdf-tuile")].map((a) => a.getAttribute("href")),
      bas: Math.abs(document.querySelector("#voile .fenetre").getBoundingClientRect().bottom - innerHeight) < 2 }));
    cas("PDF ↓ : une feuille posée en bas, « Fiche PDF », quatre liens FR et EN", f.titre === "Fiche PDF" && f.bas && f.liens.length === 4
      && /version=marque&langue=fr$/.test(f.liens[0]) && /version=anonyme&langue=en$/.test(f.liens[3]));
    const ciblesPdf = await petites("#voile");
    cas("feuille PDF : aucune cible sous 44 px", !ciblesPdf.length);
    await page.tap('#voile [data-a="fermer"]');
  }
  {
    // Documents au doigt (V2.5.0) : vignettes deux par ligne, la croix toujours là, l'aperçu qu'on balaie.
    const PANNEAU = '.panneau:has([data-a="ajouter-document"])';
    await page.setInputFiles("#fichier-pdf", [{ name: "plaquette.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n" + "%".repeat(2400)) },
      { name: "annexe.pdf", mimeType: "application/pdf", buffer: Buffer.from("%PDF-1.7\n" + "%".repeat(2600)) }]);
    await toast("2 documents ajoutés.");
    const grille = await page.evaluate((sel) => {
      const g = document.querySelector(`${sel} .tuiles`), x = g.querySelector(".tuile-x"), cs = getComputedStyle(x), r = x.getBoundingClientRect();
      return { colonnes: getComputedStyle(g).gridTemplateColumns.split(" ").length, croix: +cs.opacity === 1 && r.width >= 44 && r.height >= 44 };
    }, PANNEAU);
    cas("Documents : deux vignettes par ligne, la croix toujours visible, 44 px au doigt", grille.colonnes === 2 && grille.croix);
    const ciblesDocs = await petites(PANNEAU);
    cas("Documents : aucune cible sous 44 px", !ciblesDocs.length);
    if (ciblesDocs.length) console.log("       " + ciblesDocs.join(" | "));
    await page.locator(`${PANNEAU} .tuile`, { hasText: /plaquette/i }).locator(".tuile-ouvrir").tap();
    await page.waitForSelector("#voile .apercu-plein");
    const ap = await page.evaluate(() => ({ fleches: [...document.querySelectorAll(".ap-fleche")].every((f) => getComputedStyle(f).display === "none"), pos: document.querySelector(".ap-pos")?.textContent || "" }));
    cas("aperçu au téléphone : plein écran, sans flèches", ap.fleches && /^\d+ \/ \d+$/.test(ap.pos));
    const ciblesAp = await petites("#voile .ap-tete");
    cas("aperçu : aucune cible sous 44 px", !ciblesAp.length);
    if (ciblesAp.length) console.log("       " + ciblesAp.join(" | "));
    // Glisser sur le bord du document (l'iframe d'un PDF garde ses propres gestes).
    const [cx, cy] = await page.evaluate(() => { const r = document.querySelector(".ap-corps").getBoundingClientRect(); return [r.left + r.width / 2, r.bottom - 6]; });
    await toucher("touchStart", cx + 100, cy); await toucher("touchMove", cx, cy); await toucher("touchMove", cx - 100, cy); await toucher("touchEnd");
    await att(200);
    cas("on glisse d'un document à l'autre", (await page.textContent(".ap-pos")) !== ap.pos);
    await page.tap('.apercu-plein [data-a="fermer"]');
    for (const re of [/plaquette/i, /annexe/i]) {
      await page.locator(`${PANNEAU} .tuile`, { hasText: re }).locator(".tuile-x").tap();
      cas(`la croix demande confirmation (${re.source})`, (await page.textContent("#f-titre")) === "Retirer le document ?");
      await page.tap('#voile [data-a="doc-retirer-ok"]');
      await toast("Document retiré.");
    }
    // Le toast du premier retrait est encore là au second : on attend la grille redessinée, pas le toast.
    cas("retirés : les vignettes disparaissent", await page.waitForFunction((sel) => ![...document.querySelectorAll(`${sel} .tuile`)].some((t) => /plaquette|annexe/i.test(t.textContent)),
      PANNEAU, { timeout: 8000 }).then(() => true, () => false));
  }
  await page.tap("#f-visi + .deroulant");
  await page.tap('.menu-deroulant .sugg[data-valeur="masquee"]');
  cas("la visibilité en menu demande confirmation", (await page.textContent("#f-titre")) === "Masquer l’annonce ?");
  await page.tap('#voile [data-a="annuler-fen"]');
  cas("annulée, le menu montre toujours « En ligne »", (await page.textContent("#f-visi + .deroulant")).trim() === "En ligne");
  // Effacer un bien (Greg, 26.11.2026) : au bout du même menu, avec Masquée et Archivée.
  await page.tap("#f-visi + .deroulant");
  await page.tap('.menu-deroulant .sugg[data-valeur="effacer"]');
  cas("« Effacer », au bout du menu de la visibilité, demande confirmation", (await page.textContent("#f-titre")) === "Effacer ce bien ?");
  await page.tap('#voile [data-a="annuler-fen"]');
  cas("annulé, le bien reste et le menu montre « En ligne »", donnees().annonces.some((a) => a.slug === slug)
    && (await page.textContent("#f-visi + .deroulant")).trim() === "En ligne");

  console.log("Les photos au doigt");
  await page.tap('.f-photo [data-a="photos"]');
  cas("deux photos par ligne, « Ajouter des photos »", await page.evaluate(() => { const c = [...document.querySelectorAll(".photo-carte")]; return Math.round(c[0].getBoundingClientRect().top) === Math.round(c[1].getBoundingClientRect().top); })
    && (await page.textContent("#voile .depot")).trim() === "Ajouter des photos");
  const avant = donnees().annonces.find((a) => a.slug === slug).photos.map(([f]) => f);
  const [x1, y1] = await centre('.photo-carte[data-glisser="1"] .photo-img');
  const [x0, y0] = await centre('.photo-carte[data-glisser="0"] .photo-img');
  await toucher("touchStart", x1, y1); await att(500);
  for (let k = 1; k <= 6; k++) await toucher("touchMove", x1 + ((x0 - x1) * k) / 6, y1 + ((y0 - y1) * k) / 6);
  await toucher("touchEnd");
  await toast("Nouvelle couverture");
  cas("un appui long puis glisser : la deuxième photo passe en couverture", donnees().annonces.find((a) => a.slug === slug).photos[0][0] === avant[1]);
  const ciblesPhotos = await petites("#voile");
  cas("photos : aucune cible sous 44 px", !ciblesPhotos.length);
  if (ciblesPhotos.length) console.log("       " + [...new Set(ciblesPhotos)].join(" | "));
  await page.tap('#voile [data-a="fermer"]');

  console.log("Modifier l'annonce");
  await page.tap('[data-a="modifier"]');
  cas("Annuler et Enregistrer sur une ligne", await page.evaluate(() => { const [a, e] = [...document.querySelectorAll('#voile .pied .btn')]; return Math.round(a.getBoundingClientRect().top) === Math.round(e.getBoundingClientRect().top); }));
  await page.tap('[data-a="partie-form"][data-v="bien"]');
  cas("« Effacer le bien » en bas de l'onglet Le bien", await page.evaluate(() => getComputedStyle(document.querySelector(".supprimer-bien")).display !== "none"));
  // Le bâtiment (Greg, 21.12.2026) : deux champs par ligne, les groupes espacés, rien qui déborde, des cibles de 44 px.
  await page.tap('[data-a="f-oui"][data-k="dependance"][data-v="oui"]');
  cas("le bâtiment : le m² de la dépendance à côté de son « Oui »", await page.locator("#ch-dependanceM2").isVisible());
  const mesureBati = await page.evaluate(() => {
    const fen = document.querySelector("#voile .fenetre").getBoundingClientRect();
    const ids = ["ch-annee", "ch-renovation", "ch-chauffage", "ch-energie", "ch-utile", "ch-terrasse", "ch-dependanceM2"];
    const r = ids.map((id) => document.getElementById(id).getBoundingClientRect());
    const ok = r.every((a) => a.left >= fen.left - 1 && a.right <= fen.right + 1 && a.height >= 44) && Math.round(r[0].top) === Math.round(r[1].top)
      && r[2].top - r[0].bottom >= 16 && [...document.querySelectorAll('#voile [data-a="f-oui"]')].every((b) => b.getBoundingClientRect().height >= 44);
    return { ok, detail: JSON.stringify({ fen: [fen.left, fen.right], r: r.map((a) => [Math.round(a.left), Math.round(a.right), Math.round(a.top), Math.round(a.bottom), Math.round(a.height)]),
      b: [...document.querySelectorAll('#voile [data-a="f-oui"]')].map((b) => Math.round(b.getBoundingClientRect().height)) }) };
  });
  cas("le bâtiment : les champs tiennent dans la fenêtre, années côte à côte", mesureBati.ok);
  if (!mesureBati.ok) console.log("       " + mesureBati.detail);
  if (process.env.CAPTURES) {
    await page.evaluate(() => document.getElementById("ch-annee").scrollIntoView({ block: "start" }));
    await page.waitForTimeout(800);
    await capture("lot2-bien-iphone-clair");
    await page.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
    await page.waitForTimeout(600);
    await capture("lot2-bien-iphone-sombre");
    await page.evaluate(() => { delete document.documentElement.dataset.mode; });
  }
  // Le chauffage et l'énergie sur toute la largeur : leur liste aussi, chaque choix sur une ligne de 44 px (relecture du 21.12.2026).
  // La liste glisse de 6 px en s'ouvrant : en route, le navigateur rend parfois 43,99998 px pour 44.
  await page.tap("#ch-chauffage");
  await page.locator("#ch-chauffage-liste .sugg").first().waitFor();
  const listeCh = await page.evaluate(() => {
    const c = document.getElementById("ch-chauffage").getBoundingClientRect(), e = document.getElementById("ch-energie").getBoundingClientRect(), b = document.getElementById("ch-chauffage-liste").getBoundingClientRect();
    const l = [...document.querySelectorAll("#ch-chauffage-liste .sugg")];
    return { ok: c.width > 300 && Math.round(e.width) === Math.round(c.width) && b.width >= c.width - 1 && l.length >= 5
      && l.every((x) => { const h = x.getBoundingClientRect().height, n = x.querySelector("span"); return h > 43.99 && h < 56 && n.scrollWidth <= n.clientWidth + 1; }),
      detail: JSON.stringify({ c: Math.round(c.width), e: Math.round(e.width), b: Math.round(b.width), h: l.map((x) => Math.round(x.getBoundingClientRect().height)) }) };
  });
  cas("le chauffage sur toute la largeur, sa liste en lignes de 44 px", listeCh.ok);
  if (!listeCh.ok) console.log("       " + listeCh.detail);
  await page.waitForTimeout(500);
  await capture("lot2b-chauffage-iphone-clair");
  await page.tap('#ch-chauffage-liste .sugg[data-n="Au sol et radiateurs"]');
  await page.fill("#ch-energie", "Chauffage à distance");
  await page.fill("#ch-annee", "1985"); await page.fill("#ch-renovation", "2023"); await page.fill("#ch-utile", "320"); await page.fill("#ch-terrasse", "45");
  await page.tap('[data-a="f-oui"][data-k="ascenseur"][data-v="oui"]');
  await page.tap('[data-a="f-oui"][data-k="appartement"][data-v="oui"]');
  await page.fill("#ch-appartementM2", "80"); await page.fill("#ch-dependanceM2", "60");
  await page.tap("#form-ok");
  await toast("Enregistré");
  // La fiche : les chiffres sans case vide, les valeurs d'un rang au même niveau, le chauffage et l'énergie en entier.
  await page.locator(".specs .spec-mots").first().waitFor();
  const grilleTel = await page.evaluate(() => {
    const g = document.querySelector(".specs"), gap = parseFloat(getComputedStyle(g).columnGap), large = g.getBoundingClientRect().width, rangs = new Map();
    for (const x of g.querySelectorAll(".spec")) { const r = x.getBoundingClientRect(), k = Math.round(r.top); (rangs.get(k) || rangs.set(k, []).get(k)).push({ w: r.width, b: x.querySelector("b"), l: x.querySelector("span").textContent }); }
    const l = [...rangs.values()];
    const mots = [...g.querySelectorAll(".spec-mots b")].every((b) => b.getClientRects().length === 1 && b.getBoundingClientRect().height < 30);
    return { ok: mots && l.slice(0, -1).every((r) => r.reduce((s, x) => s + x.w, 0) + (r.length - 1) * gap >= large - 2) && l.every((r) => r.every((x) => Math.abs(x.b.getBoundingClientRect().bottom - r[0].b.getBoundingClientRect().bottom) < 1.5)),
      detail: JSON.stringify(l.map((r) => r.map((x) => `${x.l}:${Math.round(x.w)}:${Math.round(x.b.getBoundingClientRect().bottom)}`))) };
  });
  cas("la fiche : aucune case vide, les valeurs d'un rang alignées", grilleTel.ok);
  if (!grilleTel.ok) console.log("       " + grilleTel.detail);
  if (process.env.CAPTURES) {
    await page.evaluate(() => document.querySelector(".specs").scrollIntoView({ block: "start" }));
    await page.waitForTimeout(800);
    await capture("lot2b-fiche-iphone-clair");
    await page.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
    await page.waitForTimeout(600);
    await capture("lot2b-fiche-iphone-sombre");
    await page.evaluate(() => { delete document.documentElement.dataset.mode; });
  }

  // Les accès nominatifs (Greg, 06.12.2026) : le mot de passe de 19 signes se lit en entier sur l'iPhone, dans les
  // trois fenêtres qui le montrent ; un accès jamais utilisé ne porte pas de puce « 0 connexion ».
  console.log("Les accès aux sites");
  const entier = (sel) => page.evaluate((sel) => { const e = document.querySelector(sel); return !!e && e.value.length === 19 && e.scrollWidth <= e.clientWidth; }, sel);
  await page.tap('#bas [data-a="plus"]');
  await page.tap('#voile [data-v="acces"]');
  await page.waitForSelector('[data-a="acces-form"]');
  // Les visites (Julien, 21.12.2026) : sur l'iPhone, les cartes l'une sous l'autre, entières.
  {
    const jourG = (j) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(Date.now() - j * 86400000));
    D1.sqlite.exec("CREATE TABLE IF NOT EXISTS visites_jour (site TEXT NOT NULL, jour TEXT NOT NULL, vues INTEGER NOT NULL, PRIMARY KEY (site, jour))");
    D1.sqlite.exec("DELETE FROM visites_jour");
    const poser = D1.sqlite.prepare("INSERT INTO visites_jour (site, jour, vues) VALUES (?, ?, ?)");
    for (let j = 0; j < 30; j++) poser.run("geneve", jourG(j), 10 + ((j * 7) % 23));
    for (const j of [0, 3, 12]) poser.run("marbella", jourG(j), 4 + j);
    await page.evaluate(() => { ACCES.charge = false; chargerAcces(true); });
    await page.waitForSelector(".visites .visite");
    const tel = await page.evaluate(() => {
      const cartes = [...document.querySelectorAll(".visites .visite")].map((c) => c.getBoundingClientRect());
      const vue = document.querySelector(".visites").getBoundingClientRect();
      return { empilees: cartes.every((r, i) => i === 0 || r.top - cartes[i - 1].bottom >= 16), entieres: cartes.every((r) => r.left >= vue.left - 1 && r.right <= vue.right + 1 && r.right <= innerWidth),
        barres: [...document.querySelectorAll(".visite:first-child .v-jour")].every((b) => b.getBoundingClientRect().width >= 4) };
    });
    cas("Visites sur l'iPhone : les cartes l'une sous l'autre, 16 px entre elles", tel.empilees);
    cas("Visites sur l'iPhone : rien ne déborde, chaque barre se voit", tel.entieres && tel.barres);
    await page.tap(".visite:first-child .v-jour:nth-child(20)");
    const bulle = await page.evaluate(() => getComputedStyle(document.querySelector(".visite:first-child .v-jour:nth-child(20)"), "::after").content);
    cas("Visites sur l'iPhone : toucher une barre montre le jour et ses vues", /\d{2}\.\d{2}, \d+ vues/.test(bulle));
    if (process.env.CAPTURES) {
      await page.waitForSelector(".toast", { state: "hidden", timeout: 10000 }).catch(() => {});
      await page.evaluate(() => { const v = document.querySelector(".visites"); v.previousElementSibling.scrollIntoView({ block: "start" }); });
      await page.waitForTimeout(400);
      await capture("lot3-visites-iphone-clair");
      await page.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
      await page.waitForTimeout(600);
      await capture("lot3-visites-iphone-sombre");
      await page.evaluate(() => { delete document.documentElement.dataset.mode; });
    }
    await page.evaluate(() => document.querySelector("#plan, #vue")?.scrollTo?.(0, 0));
  }
  await page.tap('.contacts-tete [data-a="acces-form"]');
  cas("Nouvel accès : le mot de passe se lit en entier", await entier("#p-mdp"));
  // Prénom, Nom et Identifiant (Greg, 09.12.2026) : trois champs entiers dans la fenêtre, aucun sur l'autre.
  cas("Nouvel accès : Prénom, Nom et Identifiant ne se chevauchent pas", await page.evaluate(() => {
    const r = ["p-prenom", "p-nom", "p-identifiant"].map((id) => document.getElementById(id).getBoundingClientRect());
    const fen = document.querySelector("#voile .champ").parentElement.getBoundingClientRect();
    const loin = (a, b) => a.right <= b.left + 1 || b.right <= a.left + 1 || a.bottom <= b.top + 1 || b.bottom <= a.top + 1;
    return r.every((a) => a.width >= 100 && a.left >= fen.left - 1 && a.right <= fen.right + 1) && loin(r[0], r[1]) && loin(r[0], r[2]) && loin(r[1], r[2]);
  }));
  cas("Nouvel accès : les trois sites sur une ligne, chacun sur 44 px", await page.evaluate(() => {
    const r = [...document.querySelectorAll('#voile label:has([data-a="acces-site"])')].map((l) => l.getBoundingClientRect());
    return r.length === 3 && r.every((l) => l.height >= 44 && Math.abs(l.top - r[0].top) < 1);
  }));
  // Ouverte, la fenêtre reste au-dessus de la barre du bas, sans défiler ; avec le message d'un manque, elle ne défile
  // pas non plus (elle touchait déjà la barre de 2 px avant le prénom : 782 px pour 780).
  const mesure = () => page.evaluate(() => { const f = document.querySelector("#voile .fenetre");
    return { bas: f.getBoundingClientRect().bottom, barre: document.querySelector("#bas").getBoundingClientRect().top, defile: f.scrollHeight - f.clientHeight }; });
  const ouverte = await mesure();
  cas("Nouvel accès : au-dessus de la barre du bas, sans défiler", ouverte.bas <= ouverte.barre + 1 && ouverte.defile <= 1);
  await page.tap('#voile [data-a="acces-ok"]');
  const manque = await mesure();
  cas("avec « Il manque… », la fenêtre ne défile pas", (await page.textContent("#manque")).startsWith("Il manque") && manque.defile <= 1 && manque.bas <= manque.barre + 3);
  await page.fill("#p-prenom", "Maître");
  await page.fill("#p-nom", "Rochat");
  await page.fill("#p-identifiant", "rochat");
  await page.tap('#voile [data-a="acces-ok"]');
  await page.waitForSelector("#p-montre");
  cas("avant transmission : le mot de passe se lit en entier", await entier("#p-montre"));
  await page.tap('#voile [data-a="acces-mdp"]');
  await page.waitForSelector('#voile [data-a="acces-mdp-ok"]');
  cas("Changer le mot de passe : il se lit en entier", await entier("#p-mdp"));
  await page.fill("#p-mdp", "wwmm-wwmm-wwmm-wwmm");
  cas("Changer le mot de passe : les 19 signes les plus larges tiennent aussi", await entier("#p-mdp"));
  await page.tap('#voile [data-a="annuler-fen"]');
  // La page Accès repensée (Julien, 19.12.2026) : une carte par personne, sans identifiant ; le « … » toujours visible
  // au doigt ouvre une feuille en bas ; la carte ouvre la personne.
  const jamais = page.locator(".ac-carte", { hasText: "Maître Rochat" });
  cas("jamais venu : « Jamais connecté », sans identifiant sur la carte", (await jamais.textContent()).includes("Jamais connecté")
    && !(await jamais.textContent()).includes("rochat"));
  cas("Accès : pas de recherche des biens", await page.locator(".barre").isHidden());
  cas("Accès : rien ne dépasse sur le côté", await page.evaluate(() => { const p = document.querySelector("#plan"); return p.scrollWidth <= p.clientWidth; }));
  cas("Accès : une seule colonne de cartes", await page.evaluate(() => getComputedStyle(document.querySelector(".ac-cartes")).gridTemplateColumns.split(" ").length === 1));
  cas("Accès : le « … » se voit au doigt, et fait 44 px", await page.evaluate(() => { const b = document.querySelector(".ac-plus"), r = b.getBoundingClientRect();
    return getComputedStyle(b).opacity === "1" && r.width >= 44 && r.height >= 44; }));
  await jamais.locator(".ac-plus").tap();
  await page.waitForSelector("#voile .ac-feuille");
  const feuille = await page.evaluate(() => { const f = document.querySelector("#voile .fenetre").getBoundingClientRect();
    return { bas: Math.round(innerHeight - f.bottom), gestes: [...document.querySelectorAll("#voile .ac-f-l")].map((b) => b.textContent.trim()).join(","), carte: !!document.querySelector(".ac-carte.menu-ouvert") }; });
  cas("« … » au doigt : une feuille en bas, les gestes de la maquette, « Annuler »", feuille.bas <= 1 && feuille.gestes === "Mot de passe,Biens,Modifier,Fermer les sessions,Révoquer,Supprimer"
    && await page.locator('#voile .ac-f-annuler').count() === 1 && !feuille.carte);
  const ciblesGestesAc = await petites("#voile .fenetre");
  await page.tap("#voile .ac-f-annuler");
  cas("la feuille : chaque geste fait 44 px, « Annuler » la ferme", !ciblesGestesAc.length && await page.evaluate(() => document.querySelector("#voile").hidden));
  if (ciblesGestesAc.length) console.log("       " + ciblesGestesAc.join(" | "));
  // Un second accès, pour trier (Greg, vocal du 10.12.2026) ; la liste se relit.
  await page.evaluate(() => API.creerPersonne({ prenom: "Anne", nom: "Aubert", identifiant: "aubert", motDePasse: "essai-tri-acces-1234", sites: ["geneve"], echeance: null })
    .then(() => chargerAcces(true)));
  await page.waitForSelector('.ac-carte:has-text("Anne Aubert")');
  cas("Accès : le tri « Dernière connexion » sous les filtres, comme la maquette", await page.locator(".acces-barre .deroulant").isVisible()
    && (await page.textContent(".acces-barre .deroulant")).trim() === "Dernière connexion");
  await page.tap(".acces-barre .deroulant"); await page.tap('.menu-deroulant .sugg[data-valeur="alpha"]');
  cas("Accès : le tri choisi au doigt range la liste", (await page.evaluate(() => ACCES.tri)) === "alpha"
    && (await page.$$eval(".ac-cartes .ac-nom", (l) => l.map((x) => x.textContent))).slice(0, 2).join("|") === "Anne Aubert|Maître Rochat");
  // La personne ouverte sur iPhone : « ← Accès » et Modifier en haut, Mot de passe et Biens en grands boutons.
  await jamais.locator(".ac-ouvrir").tap();
  await page.waitForSelector(".ac-p-tel");
  cas("la personne sur iPhone : « ← Accès », Modifier, puis Mot de passe et Biens", (await page.$$eval(".ac-haut .ac-haut-l", (l) => l.map((x) => x.textContent.trim()))).join("|") === "← Accès|Modifier"
    && (await page.$$eval(".ac-ronds button", (l) => l.map((x) => x.textContent.trim()))).join("|") === "Mot de passe|Biens"
    && !(await page.textContent("#vue")).includes("rochat"));
  const ciblesAcces = await petites("#vue .ac-p");
  cas("Accès : les gestes de la personne font 44 px", !ciblesAcces.length);
  if (ciblesAcces.length) console.log("       " + ciblesAcces.join(" | "));
  // « Fermer les sessions » au doigt (Julien, 21.12.2026) : en bas de la personne, avec Révoquer ; la confirmation, le toast.
  {
    const bouton = page.locator('#vue .ac-p [data-a="acces-fermer-sessions"]');
    await bouton.scrollIntoViewIfNeeded();
    const haut = async (l) => Math.round((await l.boundingBox())?.height || 0);
    cas("iPhone : « Fermer les sessions » en bas de la personne, 44 px", (await bouton.textContent()) === "Fermer les sessions" && await haut(bouton) >= 44
      && (await page.$$eval("#vue .ac-p .ac-gestes button", (l) => l.map((x) => x.textContent.trim()))).join("|") === "Fermer les sessions|Révoquer|Supprimer");
    if (process.env.CAPTURES) {
      await page.waitForSelector(".toast", { state: "hidden", timeout: 10000 }).catch(() => {});
      await att(300);
      await capture("lot3b-fiche-acces-iphone-clair");
      await page.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
      await att(600);
      await capture("lot3b-fiche-acces-iphone-sombre");
      await page.evaluate(() => { delete document.documentElement.dataset.mode; });
    }
    await bouton.tap();
    const ok = page.locator('#voile [data-a="acces-fermer-sessions-ok"]'), annuler = page.locator('#voile [data-a="annuler-fen"]');
    await ok.waitFor();
    cas("iPhone : la confirmation, ses deux boutons à 44 px", (await page.textContent("#f-titre")) === "Fermer les sessions ?"
      && await haut(ok) >= 44 && await haut(annuler) >= 44);
    if (process.env.CAPTURES) {
      await att(300);
      await capture("lot3b-confirmation-iphone-clair");
      await page.evaluate(() => { document.documentElement.dataset.mode = "sombre"; });
      await att(600);
      await capture("lot3b-confirmation-iphone-sombre");
      await page.evaluate(() => { delete document.documentElement.dataset.mode; });
    }
    await ok.tap();
    cas("iPhone : « Sessions fermées. »", await toast("Sessions fermées.") && await page.locator("#voile .fenetre").count() === 0);
  }

  // La fenêtre Biens au doigt (Greg, 09.12.2026) : elle tient au-dessus de la barre du bas, la liste défile seule, les
  // réglages d'un bien bloqué restent dans la fenêtre, chaque geste fait 44 px.
  console.log("Les biens par accès");
  await page.tap('.ac-ronds [data-a="acces-biens"]');
  await page.waitForSelector("#biens-liste");
  const fen = () => page.evaluate(() => {
    const f = document.querySelector("#voile .fenetre"), l = document.querySelector("#voile .biens-liste"), q = document.querySelector("#biens-q");
    const r = f.getBoundingClientRect();
    return { bas: r.bottom, barre: document.querySelector("#bas").getBoundingClientRect().top, defile: f.scrollHeight - f.clientHeight,
      liste: l.scrollHeight > l.clientHeight + 1, hauteur: l.clientHeight, ecart: q ? l.getBoundingClientRect().top - q.getBoundingClientRect().bottom : 99,
      deborde: [...f.querySelectorAll("button, input")].some((b) => { const x = b.getBoundingClientRect(); return x.width && (x.left < r.left - 1 || x.right > r.right + 1); })
        || document.documentElement.scrollWidth > innerWidth,
      clavier: document.activeElement?.id === "biens-q" };
  });
  const biensTel = await fen();
  cas("Biens : au-dessus de la barre du bas, la fenêtre ne défile pas, la liste défile seule", biensTel.bas <= biensTel.barre + 1 && biensTel.defile <= 1 && biensTel.liste && biensTel.hauteur >= 200);
  cas("Biens : 16 px au moins sous la recherche, le clavier ne s'ouvre pas tout seul", biensTel.ecart >= 16 && !biensTel.clavier);
  const lignesTel = await page.evaluate(() => { const l = document.querySelector("#biens-liste").getBoundingClientRect();
    const r = [...document.querySelectorAll("#biens-liste .bien-l")].map((x) => x.getBoundingClientRect());
    return { vues: r.filter((x) => x.top >= l.top - 1 && x.bottom <= l.bottom + 1).length, haute: Math.max(...r.map((x) => x.height)), coupees: [...document.querySelectorAll("#biens-liste .bien-ref")].filter((x) => x.scrollWidth > x.clientWidth + 1 || x.getBoundingClientRect().right > innerWidth - 16).length }; });
  cas("Biens : quatre biens au moins se voient d'un coup, sur deux lignes, aucune référence coupée", lignesTel.vues >= 4 && lignesTel.haute <= 70 && !lignesTel.coupees, JSON.stringify(lignesTel));
  const premierBien = await page.getAttribute('#biens-liste [data-a="biens-etat"]', "data-k");
  const caseTel = (slug) => `#biens-liste [data-a="biens-etat"][data-k="${slug}"]`;
  await page.tap(`#biens-liste .bien-l[data-bien="${premierBien}"] .bien-titre`);
  cas("un appui sur la ligne décoche le bien", !(await page.isChecked(caseTel(premierBien))));
  await capture("biens-tel");
  await page.tap('#biens-vues [data-v="bloques"]');
  await page.tap(`#biens-liste [data-a="biens-plier"][data-v="${premierBien}"]`);
  const bloqueTel = await fen();
  cas("Bloqués au doigt : les réglages tiennent dans la fenêtre, rien ne déborde", await page.locator(`#biens-liste [data-a="biens-regle"][data-k="${premierBien}"]`).count() === 4 && !bloqueTel.deborde && bloqueTel.defile <= 1);
  const ciblesBiens = await petites("#voile .fenetre");
  await capture("biens-bloques-tel");
  cas("Biens : chaque geste fait 44 px", !ciblesBiens.length);
  if (ciblesBiens.length) console.log("       " + ciblesBiens.join(" | "));
  await page.tap('#biens-vues [data-v="tous"]');
  await page.tap(".biens-tout"); await page.tap(".biens-tout");
  const nTel = await page.evaluate(() => biensDeLAcces(accesDe(ACCES.biens.id)).length);
  cas("tout bloqué au doigt : aucun bien ouvert", (await page.textContent('#biens-vues [data-v="bloques"]')) === `Bloqués ${nTel}` && await page.locator("#biens-liste .case:checked").count() === 0);
  await page.tap('#voile [data-a="biens-ok"]');
  await toast("Biens enregistrés");
  cas("la page de la personne le dit", (await page.textContent("#vue .ac-p")).includes(`Aucun bien ouvert sur ${nTel}`));
  // Un bien change ailleurs, fenêtre ouverte : le message demande d'enregistrer, il ne couvre donc pas le bouton.
  await page.tap('#vue .ac-p [data-a="acces-biens"]');
  await page.waitForSelector("#biens-liste");
  await page.evaluate((slug) => API.regleBien(ACCES.biens.id, slug, regleDe(ACCES.biens.avant, slug), { carte: "cadenas", flou: false, texte: false, mdp: true }), premierBien);
  await page.tap('#voile [data-a="biens-ok"]');
  await page.locator("#manque", { hasText: "Les biens ont changé entre-temps" }).waitFor({ timeout: 8000 });
  await finies();
  const [msgTel, okTel] = await page.evaluate(() => ["#manque", '#voile [data-a="biens-ok"]'].map((s) => { const r = document.querySelector(s).getBoundingClientRect(); return [Math.round(r.top), Math.round(r.bottom)]; }));
  await capture("biens-changes-tel");
  cas("Biens changés ailleurs, au doigt : le message ne couvre pas Enregistrer", msgTel[0] >= okTel[1] || msgTel[1] <= okTel[0]);
  if (!(msgTel[0] >= okTel[1] || msgTel[1] <= okTel[0])) console.log(`       message ${msgTel.join(" à ")}, bouton ${okTel.join(" à ")}`);
  await page.evaluate(() => fermer());
  // Couché (844 × 390), la fenêtre Biens défile en entier, comme « Modifier l'accès » : un bien se voit et se touche.
  await page.setViewportSize({ width: 844, height: 390 });
  await page.tap('#vue .ac-p [data-a="acces-biens"]');
  await page.waitForSelector("#biens-liste");
  const couche = page.locator("#biens-liste .bien-l").first();
  await couche.scrollIntoViewIfNeeded();
  const vuCouche = await page.evaluate(() => {
    const f = document.querySelector("#voile .fenetre").getBoundingClientRect(), l = document.querySelector("#biens-liste").getBoundingClientRect();
    const b = document.querySelector("#biens-liste .bien-l").getBoundingClientRect(), x = b.left + b.width / 2, y = b.top + b.height / 2;
    const dedans = (r) => b.top >= r.top - 1 && b.bottom <= r.bottom + 1;
    return { liste: l.height, entier: dedans(f) && dedans(l), touche: !!document.elementFromPoint(x, y)?.closest("#biens-liste .bien-l") };
  });
  const kCouche = await couche.locator('[data-a="biens-etat"]').first().getAttribute("data-k");
  const avantCouche = await page.isChecked(caseTel(kCouche));
  await page.tap(caseTel(kCouche));
  cas("Biens couché : un bien se voit en entier dans la fenêtre et s'ouvre au doigt", vuCouche.liste >= 60 && vuCouche.entier && vuCouche.touche
    && !avantCouche && await page.isChecked(caseTel(kCouche)));
  // Un envoi raté se dit dans un message : il ne couvre jamais « Enregistrer », couché ou droit.
  const messageCouvre = () => page.evaluate(() => { toast("Le serveur ne répond pas. Réessayez dans un instant."); const [m, b] = ["#toast", '#voile [data-a="biens-ok"]'].map((s) => document.querySelector(s).getBoundingClientRect()); document.querySelector("#toast").hidden = true;
    return m.top < b.bottom && m.bottom > b.top && m.left < b.right && m.right > b.left; });
  const couvre = [await messageCouvre()];
  await page.setViewportSize({ width: 390, height: 844 }); couvre.push(await messageCouvre());
  await page.setViewportSize({ width: 844, height: 390 });
  cas("Biens : un message ne couvre pas « Enregistrer », couché ou droit", !couvre.includes(true), couvre.join(", "));
  await page.tap('#voile [data-a="annuler-fen"]');
  // Couché, la liste des accès défile avec la page : une carte se voit en entier, au-dessus de la barre du bas.
  const accesCouche = await page.evaluate(() => { const id = ACCES.ouvert; A["acces-retour"]();
    const c = document.querySelector(".ac-carte"); c.scrollIntoView({ block: "center" });
    const r = c.getBoundingClientRect(), p = document.querySelector("#plan"), q = document.querySelector("#acces-q").getBoundingClientRect().height;
    const barre = document.querySelector("#bas").getBoundingClientRect(), vu = r.top >= 0 && r.bottom <= (barre.height ? barre.top : innerHeight) && !!document.elementFromPoint(r.left + 20, r.bottom - 6)?.closest(".ac-carte");
    A["acces-ouvrir"](id); return { vu, q, large: p.scrollWidth - p.clientWidth }; });
  cas("Accès couché : une carte se voit en entier, la recherche garde ses 44 px", accesCouche.vu && accesCouche.q >= 44, JSON.stringify(accesCouche));
  await page.setViewportSize({ width: 390, height: 844 });
  // La question d'un bien neuf : un nom par ligne, « Plus tard » ne change rien.
  const neufTel = await page.evaluate(() => { const b = BIENS.find((x) => x.site === "geneve" && x.statut === "enligne"); questionNouveauBien(b); return b.slug; });
  await page.waitForSelector('#voile [data-a="nouveau-ok"]');
  const questionTel = await page.evaluate(() => { const f = document.querySelector("#voile .fenetre").getBoundingClientRect(); return { bas: f.bottom, barre: document.querySelector("#bas").getBoundingClientRect().top, deborde: document.documentElement.scrollWidth > innerWidth }; });
  const ciblesQuestion = await petites("#voile .fenetre");
  cas("la question d'un bien neuf tient à l'écran, gestes de 44 px", questionTel.bas <= questionTel.barre + 1 && !questionTel.deborde && !ciblesQuestion.length
    && !(await page.isChecked("#voile .biens-liste input")));
  await page.tap('#voile [data-a="annuler-fen"]');
  cas("« Plus tard » ferme sans rien changer", await page.evaluate(() => document.querySelector("#voile").hidden)
    && await page.evaluate((x) => API.personnes().then((r) => r.personnes.every((p) => !p.biens || !(x in p.biens.liste))), neufTel));
  // Ce bien réglé ailleurs, question ouverte : le message demande d'enregistrer, il ne couvre donc pas le bouton.
  await page.evaluate((x) => { questionNouveauBien(bienDe(x)); }, neufTel);
  await page.waitForSelector('#voile [data-a="nouveau-ok"]');
  await page.evaluate((x) => API.personnes().then((r) => { const p = r.personnes.find((q) => q.nom === "Maître Rochat"); return API.regleBien(p.id, x, regleDe(p.biens, x), { carte: "masquee", flou: false, texte: true, mdp: true }); }), neufTel);
  await page.tap('#voile label:has-text("Maître Rochat")');
  await page.tap('#voile [data-a="nouveau-ok"]');
  await toast("Les biens ont changé entre-temps");
  await finies();
  await capture("question-changee-tel");
  cas("la question, bien réglé ailleurs, au doigt : le bien s'y montre bloqué", !(await page.isChecked('#voile label:has-text("Maître Rochat") input')));
  // La fenêtre grandit avec le nombre de personnes : mesuré de une à huit lignes, droit puis couché.
  const couverts = [];
  for (const [width, height] of [[390, 844], [844, 390]]) {
    await page.setViewportSize({ width, height });
    couverts.push(...await page.evaluate(() => Array.from({ length: 8 }, (_, k) => {
      const l = document.querySelector("#voile .biens-liste");
      l.replaceChildren(...Array.from({ length: k + 1 }, () => l.firstElementChild.cloneNode(true)));
      const [m, b] = ["#toast", '#voile [data-a="nouveau-ok"]'].map((s) => document.querySelector(s).getBoundingClientRect());
      return m.top < b.bottom && m.bottom > b.top ? `${innerWidth} × ${innerHeight}, ${k + 1} : message ${Math.round(m.top)} à ${Math.round(m.bottom)}, bouton ${Math.round(b.top)} à ${Math.round(b.bottom)}` : "";
    }).filter(Boolean)));
  }
  await page.setViewportSize({ width: 390, height: 844 });
  cas("…le message ne couvre jamais Enregistrer", !couverts.length);
  if (couverts.length) console.log("       " + couverts.join(" | "));
  await page.evaluate(() => fermer());
  // Rochat retrouve tous ses biens, et la gestion relit les mots de passe des biens qui ne sont plus réservés.
  await page.evaluate(() => API.personnes().then((r) => { const p = r.personnes.find((q) => q.nom === "Maître Rochat"); return API.biensPersonne(p.id, p.biens, null); }).then(() => API.acces()).then(lireAccesBiens));
  await page.tap('#bas [data-v="portefeuille"]');

  // Les partenaires (Greg, 09.12.2026) : sans menu de gauche, Clients et Partenaires en tête des Contacts.
  console.log("Les partenaires");
  await page.tap('#bas [data-v="recherches"]');
  cas("Contacts : Clients et Partenaires en tête, Clients choisi", await page.locator(".carnets").isVisible()
    && (await page.getAttribute('.carnets [data-v="recherches"]', "aria-pressed")) === "true" && (await page.innerText("h1.titre-page")).trim() === "Contacts");
  cas("Clients et Partenaires sans nombre (Julien, 19.12.2026)", await page.evaluate(() => [...document.querySelectorAll(".carnets button")].every((b) => !b.querySelector("sup") && !/\d/.test(b.textContent))));
  // La page client repensée sur iPhone : le retour et Modifier en haut, le nom, trois boutons ronds.
  {
    const id = await page.evaluate(async () => {
      const r = await fetch("/api/gestion/clients/recherches", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" },
        body: JSON.stringify({ client: { prenom: "Claire", nom: "Doigt", telephone: "+41794120833", email: "claire@exemple.ch", direct: false, apporteur: "Agence du Léman" },
          criteres: { transaction: "vente", types: ["villa"], communes: ["Cologny"], budgetMax: 9500000 }, suivi: { statut: "active", relance: "2027-01-08" } }) }).then((x) => x.json());
      RECHERCHES.push(rechercheDepuis(r.recherche)); A["c-ouvrir"](r.recherche.id); return r.recherche.id;
    });
    await page.waitForSelector(".cp-ronds");
    const ronds = await page.evaluate(() => [...document.querySelectorAll(".cp-ronds a")].map((a) => [a.textContent.trim(), a.getAttribute("href")]));
    cas("iPhone : trois boutons ronds, appeler, WhatsApp et e-mail", JSON.stringify(ronds) === JSON.stringify([["Appeler", "tel:+41794120833"], ["WhatsApp", "https://wa.me/41794120833"], ["E-mail", "mailto:claire@exemple.ch"]]));
    cas("iPhone : « ← Contacts » et « Modifier » en haut, les boutons du bureau cachés, la ligne sans téléphone ni e-mail",
      await page.locator(".cp-haut .retour").isVisible() && await page.locator(".cp-modifier-tel").isVisible() && !(await page.locator(".cp-actions").isVisible())
      && !(await page.locator(".cp-joindre .cp-lien").first().isVisible()) && await page.locator(".cp-joindre", { hasText: "Envoyé par Agence du Léman" }).isVisible());
    const ciblesClient = [...await petites("#vue .cp-ronds"), ...await petites("#vue .cp-haut"), ...await petites("#vue .cp-cols")];
    cas("iPhone : des cibles de 44 px au moins, rien ne déborde", !ciblesClient.length && await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), ciblesClient.join(", "));
    cas("iPhone : avec seulement téléphone et e-mail, pas de bloc vide sous les ronds", await page.evaluate((x) => {
      const r = RECHERCHES.find((y) => y.id === x), v = document.querySelector("#vue");
      v.innerHTML = contactOuvert({ ...r, relance: "", brut: { ...r.brut, suivi: {}, client: { telephone: "+41794120833", email: "claire@exemple.ch", direct: true } } });
      const j = v.querySelector(".cp-joindre"), ok = !!j && getComputedStyle(j).display === "none";
      rendre(); return ok;
    }, id));
    await page.tap('.cp-haut [data-a="c-retour"]');
    await page.waitForSelector(".carnets");
    await page.evaluate((x) => fetch("/api/gestion/clients/recherches/" + x, { method: "DELETE", credentials: "same-origin" }).then(() => { const i = RECHERCHES.findIndex((r) => r.id === x); if (i >= 0) RECHERCHES.splice(i, 1); rendre(); }), id);
  }
  await page.tap('.carnets [data-v="partenaires"]');
  cas("Partenaires d'un appui : le titre reste « Contacts », Contacts reste allumé en bas", (await page.innerText("h1.titre-page")).trim() === "Contacts"
    && (await page.getAttribute('#bas [data-v="recherches"]', "aria-current")) === "page");
  await page.tap('.contacts-tete [data-a="pt-form"]');
  await page.fill("#pt-prenom", "Nadia"); await page.fill("#pt-nom", "Keller"); await page.fill("#pt-societe", "Keller Avocats");
  await page.tap('#voile [data-a="pt-ok"]');
  await page.waitForSelector(".titre-contact");
  cas("un partenaire se crée au doigt", (await page.textContent("h1.titre-page")).trim() === "Nadia Keller" && (await page.textContent(".contact-phrase")).trim() === "Keller Avocats");
  const ciblesFichePartenaire = await petites("#vue .contact-pied");
  await page.tap('[data-a="pt-retour"]');
  await page.waitForSelector(".partenaire");
  // Une ligne sans société (une seule ligne de texte) garde une cible de 44 px.
  await page.tap('.contacts-tete [data-a="pt-form"]');
  await page.fill("#pt-societe", "Zénith Conseil");
  await page.tap('#voile [data-a="pt-ok"]');
  await page.waitForSelector(".titre-contact");
  cas("une fiche avec seulement une société : pas de bloc de faits vide", (await page.innerText("h1.titre-page")).trim() === "Zénith Conseil"
    && await page.locator(".contact-faits").count() === 0 && await page.locator(".contact-phrase").count() === 0);
  // Les notes s'écrivent dans la fiche, au doigt aussi : une cible d'au moins 44 px, rien ne déborde, même longue.
  await page.tap("#notes-fiche");
  await page.fill("#notes-fiche", "De la part de Maître Rochat, notaire à Genève, qui suit aussi la succession de la famille\nRappeler lundi");
  await page.waitForFunction(() => document.querySelector("#notes-etat")?.textContent === "Enregistré", null, { timeout: 6000 });
  const zone = await page.evaluate(() => { const t = document.querySelector("#notes-fiche"), b = t.getBoundingClientRect(); return { h: b.height, droite: b.right, plein: t.scrollHeight <= t.clientHeight + 1 }; });
  cas("Notes dans la fiche au téléphone : 44 px au moins, tout le texte visible, rien ne déborde", zone.h >= 44 && zone.plein && zone.droite <= 390
    && !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  await page.tap('[data-a="pt-retour"]');
  await page.waitForSelector(".partenaire");
  const ligneSeule = await page.evaluate(() => { const b = [...document.querySelectorAll('.partenaire [data-a="pt-ouvrir"]')].find((x) => x.textContent.trim() === "Zénith Conseil").getBoundingClientRect(); return b.height; });
  const minimum = await page.evaluate(() => getComputedStyle(document.querySelector(".partenaire .rech-tete")).minHeight);
  cas("une ligne de partenaire sur une seule ligne de texte : 44 px de haut au moins", ligneSeule >= 44 && minimum === "44px");
  cas("le tri dans la feuille « Trier », comme les clients", await page.locator(".contacts-trier").isVisible() && !(await page.locator(".contacts-barre .deroulant").isVisible()));
  await page.tap(".contacts-trier");
  await page.tap("#voile .deroulant"); await page.tap('.menu-deroulant .sugg[data-valeur="alpha"]');
  cas("la feuille trie, et dit combien de partenaires", (await page.evaluate(() => S.partenaires.tri)) === "alpha" && (await page.textContent("#pt-tri-ok")).trim() === "Afficher 2 partenaires");
  await page.tap("#pt-tri-ok");
  const ciblesPartenaires = [...await petites("#vue"), ...ciblesFichePartenaire];
  cas("Partenaires : rien ne déborde, aucune cible sous 44 px", !ciblesPartenaires.length && !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  if (ciblesPartenaires.length) console.log("       " + ciblesPartenaires.join(" | "));
  await page.tap('#bas [data-v="portefeuille"]');

  // L'espace Notes sur l'iPhone (Notes façon Mac, 15.12.2026) : trois écrans à la suite, « Dossiers », la liste d'un
  // dossier, la note ouverte en plein écran ; le rappel en feuille, la corbeille en dossier.
  console.log("L'espace Notes");
  const appelNotesT = (m, c, corps) => page.evaluate(async ([m, c, corps]) => { const r = await fetch("/api/gestion" + c, { method: m, headers: { "Content-Type": "application/json" }, body: corps ? JSON.stringify(corps) : undefined }); return { statut: r.status, ...(await r.json()) }; }, [m, c, corps]);
  const tBien = await page.evaluate(() => BIENS.find((b) => b.statut !== "archivee"));
  const tEp = await appelNotesT("POST", "/notes", { texte: "Appels du jour\n[x] Notaire\n[] Confirmer la visite", epinglee: true });
  const tLiee = await appelNotesT("POST", "/notes", { texte: `Visite de M. Rochat\nPour @[bien:${tBien.slug}]` });
  await page.tap('#bas [data-a="plus"]');
  cas("« Notes » dans le menu « Plus »", await page.locator('#voile [data-a="plus-aller"][data-v="notes"]').count() === 1);
  await page.tap('#voile [data-a="plus-aller"][data-v="notes"]');
  await page.waitForSelector(".n-tel-dos");
  cas("l'écran « Dossiers » : « Gestion », le titre, la recherche, la barre du bas à la place du menu", (await page.textContent(".n-tel .n-haut [data-a=\"n-gestion\"]")).trim() === "Gestion"
    && (await page.textContent(".n-grand-titre")).trim() === "Dossiers" && await page.locator('.n-cherche input[placeholder="Rechercher dans les notes"]').isVisible()
    && await page.locator("#bas").isHidden() && await page.locator(".n-bas").isVisible());
  cas("« Dossiers » : « Toutes les notes », « Avec rappel », « Biens », « Clients », puis « Corbeille »", await page.evaluate(() => [...document.querySelectorAll('.n-tel-dos [data-a="n-dossier"]')].map((b) => b.querySelector(".n-tl-nom").textContent).join("|") === "Toutes les notes|Avec rappel|Biens|Clients|Corbeille"));
  cas("au moins 16 px sous la recherche", await page.evaluate(() => document.querySelector(".n-tel-dos .n-tt").getBoundingClientRect().top - document.querySelector(".n-cherche").getBoundingClientRect().bottom >= 16));
  cas("en bas : « Nouveau groupe » à gauche, « Nouvelle note » à droite", await page.locator('.n-bas [data-a="n-g-creer"]').isVisible() && await page.locator('.n-bas [data-a="n-nouvelle"]').isVisible()
    && await page.evaluate(() => document.querySelector('.n-bas [data-a="n-g-creer"]').getBoundingClientRect().left < document.querySelector('.n-bas [data-a="n-nouvelle"]').getBoundingClientRect().left));
  // La zone de toucher des puces et des cases passe à 44 px par un ::before qui déborde (comme dans la maquette
  // iPhone). C'est cette zone qui se mesure ici.
  const petitesNotes = (racine) => page.evaluate((r) => [...document.querySelectorAll(`${r} button, ${r} a`)].filter((e) => {
    const b = e.getBoundingClientRect(), s = getComputedStyle(e), a = getComputedStyle(e, "::before");
    if (!(b.width > 0 && b.height > 0 && s.visibility !== "hidden")) return false;
    const px = (v) => (a.content !== "none" && a.position === "absolute" ? Math.max(0, -parseFloat(v) || 0) : 0);
    return b.height + px(a.top) + px(a.bottom) < 44 || b.width + px(a.left) + px(a.right) < 44;
  }).map((e) => `${(e.textContent || e.getAttribute("aria-label") || "").trim().slice(0, 20)} ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`), racine);
  const ciblesDos = await petitesNotes(".n-tel");
  cas("« Dossiers » : aucune cible sous 44 px", !ciblesDos.length);
  if (ciblesDos.length) console.log("       " + ciblesDos.join(" | "));
  // La liste d'un dossier.
  await page.tap('.n-tel-dos [data-a="n-dossier"][data-v="tout"]');
  await page.waitForSelector(".n-tel-liste .n-ln");
  cas("« Toutes les notes » : « Dossiers » pour revenir, le titre, « Sélectionner »", (await page.textContent('.n-haut [data-a="n-dossiers"]')).includes("Dossiers")
    && (await page.textContent(".n-grand-titre")).trim() === "Toutes les notes" && (await page.textContent(".n-haut .n-btn-sel")).trim() === "Sélectionner");
  cas("« Épinglées » d'abord, puis « Aujourd’hui »", await page.evaluate(([a, b]) => { const s = [...document.querySelectorAll("#n-sections .n-sec")]; return s[0].querySelector(".n-sec-t").textContent === "Épinglées" && !!s[0].querySelector(`[data-carte="${a}"]`) && s[1].querySelector(".n-sec-t").textContent === "Aujourd’hui" && !!s[1].querySelector(`[data-carte="${b}"]`); }, [tEp.note.id, tLiee.note.id]));
  cas("la ligne nomme le bien, sans marqueur", await page.evaluate(([id, titre]) => { const t = document.querySelector(`#n-sections [data-carte="${id}"]`).innerText; return t.includes(titre.split(" ")[0]) && !t.includes("@["); }, [tLiee.note.id, tBien.titre]));
  await page.evaluate(() => { const p = document.querySelector("#plan"); p.scrollTop = p.scrollHeight; });
  cas("la liste finit 16 px au moins au-dessus de la barre du bas", await page.evaluate(() => { const l = [...document.querySelectorAll("#n-sections .n-ln")].pop().getBoundingClientRect(); return document.querySelector(".n-tel .n-bas").getBoundingClientRect().top - l.bottom >= 16; }));
  const ciblesNotes = await petitesNotes(".n-tel");
  cas("liste des notes : aucune cible sous 44 px", !ciblesNotes.length);
  if (ciblesNotes.length) console.log("       " + ciblesNotes.join(" | "));
  // La note ouverte : lire, écrire, @.
  await page.tap(`#n-sections [data-carte="${tLiee.note.id}"]`);
  await page.waitForSelector(".n-page");
  cas("la note s'ouvre en plein écran : « Toutes les notes » pour revenir, son titre, sa date en toutes lettres", (await page.textContent('.n-page [data-a="n-fermer"]')).trim() === "Toutes les notes"
    && (await page.inputValue("#n-titre")) === "Visite de M. Rochat" && /^\d{1,2} \S+ \d{4} à \d\d:\d\d$/.test((await page.textContent(".n-page .n-long")).trim()));
  cas("sans ajout d'Alix, le texte de la note ouverte tient 220 px", await page.evaluate(() => getComputedStyle(document.querySelector(".n-page-lecture")).minHeight === "220px"));
  await page.tap('.n-page [data-a="n-editer"]');
  await page.waitForSelector("#n-texte");
  await page.locator("#n-texte").press("End");
  await page.keyboard.type(" puis @" + tBien.titre.split(" ")[0]);
  await page.waitForSelector(".n-mentions .n-sugg-t");
  cas("@ ouvre la barre des noms au-dessus des outils", (await page.textContent(".n-mentions")).includes(tBien.titre.split(" ")[0]));
  await page.tap(".n-mentions .n-sugg-t");
  await page.tap('.n-page [data-a="n-ok"]');
  await page.waitForFunction((id) => API.notes().then((r) => (r.notes.find((n) => n.id === id).texte.match(/@\[bien:/g) || []).length === 2), tLiee.note.id, { timeout: 8000 });
  cas("« OK » : le texte part avec ses deux marqueurs", true);
  // Le menu ⋯ de la note, en feuille au bas de l'écran.
  await page.tap('.n-page [data-a="n-menu"]');
  cas("le menu ⋯ de la note : Épingler, Déplacer vers un groupe, Ouvrir la fiche, Dupliquer, Mettre à la corbeille, chacun avec son icône", await page.evaluate(() => [...document.querySelectorAll(".n-page .n-menu .n-item")].map((b) => b.textContent.trim()).join("|")) === "Épingler|Déplacer vers un groupe|Ouvrir la fiche|Dupliquer|Mettre à la corbeille"
    && await page.locator(".n-page .n-menu .n-item svg").count() === 5);
  await page.tap(".n-page .n-menu-fond");
  // Le rappel, depuis la barre d'outils de la note.
  cas("la barre d'outils de la note : case, rappel, @, micro, nouvelle note", await page.locator('.n-page-outils [data-a="n-ajouter-case"]').count() === 1 && await page.locator('.n-page-outils [data-a="n-feuille"][data-v="rappel"]').count() === 1
    && await page.locator('.n-page-outils [data-a="n-arobase"]').count() === 1 && await page.locator('.n-page-outils [data-a="n-nouvelle"]').count() === 1);
  await page.tap('.n-page-outils [data-a="n-feuille"][data-v="rappel"]');
  await page.waitForSelector('.n-feuille[aria-label="Me rappeler"]');
  await page.tap('.n-feuille [data-a="n-cal"]');
  await page.waitForSelector('.n-feuille[aria-label="Date et heure"]');
  await page.tap(".n-feuille .n-jour:not(.passe):not(.autre):not(.auj)");
  await page.tap('.n-feuille [data-a="n-heure"][data-v="1080"]');
  const tTexte = (await page.textContent(".n-feuille .n-valider")).trim();
  cas("le calendrier : un jour, « 18 h », « Rappeler le … à 18:00 »", /^Rappeler le .+ à 18:00$/.test(tTexte));
  // La page relit les notes chaque seconde : coupée, cette relecture ne fait pas le travail du geste à sa place.
  const sansRelecture = (u) => u.searchParams.has("depuis");
  await page.route(sansRelecture, (r) => r.abort());
  await page.tap(".n-feuille .n-valider");
  await page.waitForFunction((id) => API.notes().then((r) => r.notes.find((n) => n.id === id).rappel), tLiee.note.id, { timeout: 8000 });
  cas("le rappel est réglé, la puce le montre", await page.locator(".n-page .n-p-rappel").waitFor({ timeout: 5000 }).then(() => true, () => false) && new Date((await page.evaluate((id) => API.notes().then((r) => r.notes.find((n) => n.id === id).rappel.le), tLiee.note.id))).getHours() === 18);
  await page.unroute(sansRelecture);
  const ciblesPage = await petitesNotes(".n-page");
  cas("note ouverte : aucune cible sous 44 px", !ciblesPage.length);
  if (ciblesPage.length) console.log("       " + ciblesPage.join(" | "));
  // Mettre à la corbeille depuis le menu, puis le dossier « Corbeille ».
  await page.tap('.n-page [data-a="n-menu"]');
  await page.tap('.n-menu [data-a="n-supprimer"]');
  await page.locator(".n-toast", { hasText: "Note mise à la corbeille" }).waitFor({ timeout: 8000 });
  cas("« Mettre à la corbeille » ferme la note", await page.locator(".n-page").count() === 0 && await page.locator(`#n-sections [data-carte="${tLiee.note.id}"]`).count() === 0);
  await page.tap('.n-haut [data-a="n-dossiers"]');
  await page.waitForSelector(".n-tel-dos");
  cas("« Corbeille » compte la note", (await page.textContent('.n-tel-dos [data-a="n-dossier"][data-v="corb"] .nb')).trim() === "1");
  await page.tap('.n-tel-dos [data-a="n-dossier"][data-v="corb"]');
  await page.waitForSelector(".n-tel-liste .n-info-corb");
  cas("la corbeille : le délai de 30 jours, « Vider » en haut à droite", (await page.textContent(".n-info-corb")).trim() === "Les notes restent 30 jours dans la corbeille, puis elles sont supprimées."
    && (await page.textContent('.n-haut [data-a="n-vider"]')).trim() === "Vider");
  await page.tap(`#n-sections [data-carte="${tLiee.note.id}"]`);
  await page.waitForSelector(".n-page .n-bandeau-c");
  await page.tap('.n-page [data-a="n-remettre"]');
  await page.locator(".n-toast", { hasText: "Note remise" }).waitFor({ timeout: 8000 });
  cas("la corbeille : « Remettre » rend la note", !(await page.evaluate((id) => API.notes().then((r) => r.notes.find((n) => n.id === id).supprimee_le), tLiee.note.id)));
  await appelNotesT("POST", "/notes/" + tEp.note.id + "/corbeille");
  await page.waitForFunction(() => ESPACE_NOTES.corbeille.length === 1, null, { timeout: 5000 });
  await page.waitForSelector('.n-haut [data-a="n-vider"]');
  await page.tap('.n-haut [data-a="n-vider"]');
  cas("« Vider » demande « Tout supprimer ? »", (await page.textContent(".n-tel .n-conf-v")).includes("Tout supprimer ?"));
  await page.tap('.n-tel [data-a="n-vider-oui"]');
  await page.waitForFunction((id) => fetch("/api/gestion/notes/" + id).then((r) => r.status === 404), tEp.note.id, { timeout: 8000 });
  cas("…puis efface la corbeille pour de bon", await page.waitForFunction(() => document.querySelector("#n-sections").textContent.includes("Vide"), null, { timeout: 3000 }).then(() => true, () => false));
  await page.tap('.n-haut [data-a="n-dossiers"]');
  await page.waitForSelector(".n-tel-dos");
  // Une note neuve : tant que le titre a le curseur, le texte indicatif dit seulement « Écrire ici ».
  await page.tap('.n-bas [data-a="n-nouvelle"]');
  await page.waitForSelector(".n-page #n-texte");
  cas("note neuve : « Écrire ici » sous le titre qui a le curseur", await page.waitForFunction(() => document.activeElement.id === "n-titre" && document.getElementById("n-texte").placeholder === "Écrire ici", null, { timeout: 3000 }).then(() => true, () => false));
  await page.tap('.n-page [data-a="n-fermer"]');
  await page.waitForFunction(() => !document.querySelector(".n-page"));
  cas("ni point médian ni marqueur dans l'écran Notes", await page.evaluate(() => !/·|@\[/.test(document.body.innerText)));
  cas("Notes : rien ne déborde", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  if (await page.locator('.n-haut [data-a="n-dossiers"]').count()) { await page.tap('.n-haut [data-a="n-dossiers"]'); await page.waitForSelector(".n-tel-dos"); }
  await page.tap('.n-haut [data-a="n-gestion"]');
  cas("« Gestion » ramène à l'écran d'avant, avec le menu du bas", await page.locator("#bas").isVisible() && await page.locator(".n-tel").count() === 0);

  // Les notes dans les fiches sur l'iPhone (étape 2) : le panneau Notes d'un bien, la feuille « Nouvelle note », et celui
  // d'un client ; l'aller-retour avec l'espace Notes.
  console.log("Les notes dans les fiches");
  await page.evaluate((s) => A.ouvrir(s), tBien.slug);
  await page.waitForSelector("#nf-panneau");
  cas("bien : le panneau Notes est ouvert, ses cartes (deux au plus) visibles", await page.locator("#nf-panneau.ouvert").count() === 1
    && (await page.locator("#nf-cartes .nf-carte").count()) >= 1 && (await page.locator("#nf-cartes .nf-carte").count()) <= 2);
  await page.tap('#nf-panneau [data-a="nf-ecrire"]');
  await page.waitForSelector('#nf-calque [role="dialog"][aria-label="Nouvelle note"]');
  cas("bien : « Écrire » ouvre la feuille « Nouvelle note » : Annuler, OK, Titre, le texte, le bien en puce",
    (await page.textContent("#nf-calque .nf-f-titre")) === "Nouvelle note" && await page.locator('#nf-calque [data-a="nf-ok"]').isVisible()
    && (await page.getAttribute("#nf-titre", "placeholder")) === "Titre" && (await page.getAttribute("#nf-texte", "aria-label")) === "Texte de la note"
    && (await page.textContent("#nf-puces-saisie")).includes(tBien.titre));
  await page.fill("#nf-titre", "Clés chez le concierge");
  await page.tap("#nf-texte"); await page.keyboard.type("Code 2468");
  const ciblesFeuille = await petites("#nf-calque .nf-f-tete");
  await page.tap('#nf-calque [data-a="nf-ok"]');
  await page.waitForFunction(() => document.querySelector("#nf-cartes")?.textContent.includes("Clés chez le concierge"), null, { timeout: 5000 }).catch(() => {});
  let surBien = (await appelNotesT("GET", "/notes?bien=" + encodeURIComponent(tBien.slug))).notes;
  cas("bien : « OK » crée la note (le titre, puis le texte), liée au bien, la carte arrive", surBien.some((n) => n.texte === "Clés chez le concierge\nCode 2468")
    && (await page.locator("#nf-calque .nf-feuille").count()) === 0 && (await page.textContent("#nf-cartes")).includes("Clés chez le concierge"));
  await page.tap('#nf-panneau [data-a="nf-ecrire"]');
  await page.waitForSelector("#nf-calque .nf-feuille");
  await page.tap('#nf-calque .nf-f-tete [data-a="nf-annuler"]');
  cas("bien : « Annuler » ferme la feuille sans rien créer", (await page.locator("#nf-calque .nf-feuille").count()) === 0
    && (await appelNotesT("GET", "/notes?bien=" + encodeURIComponent(tBien.slug))).notes.length === surBien.length);
  const ciblesBien = [...await petites("#nf-panneau"), ...ciblesFeuille];
  cas("bien : aucune cible sous 44 px dans le panneau et la feuille, rien ne déborde", !ciblesBien.length && !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  if (ciblesBien.length) console.log("       " + ciblesBien.join(" | "));
  // « Voir dans Notes » : seulement quand des notes restent cachées (plus de deux sur l'iPhone), sans nombre.
  if (surBien.length <= 2) cas("bien : deux notes au plus, toutes visibles : pas de lien vers Notes", (await page.locator("#nf-panneau .nf-voir").count()) === 0);
  for (let i = surBien.length; i < 3; i++) await page.evaluate(([s, i]) => API.creerNote({ texte: "Note en plus " + i, liens: [{ genre: "bien", cible: s }] }), [tBien.slug, i]);
  surBien = (await appelNotesT("GET", "/notes?bien=" + encodeURIComponent(tBien.slug))).notes;
  await page.evaluate((s) => A.ouvrir(s), tBien.slug);
  await page.waitForSelector("#nf-panneau .nf-voir", { timeout: 5000 }).catch(() => {});
  cas("bien : plus de deux notes : deux cartes et « Voir dans Notes »", (await page.locator("#nf-cartes .nf-carte").count()) === 2 && (await page.textContent("#nf-panneau .nf-voir")) === "Voir dans Notes");
  // Une carte ouvre sa note en plein écran ; le retour porte le nom du bien et ramène à la fiche.
  await page.tap("#nf-cartes .nf-carte");
  await page.waitForSelector(".n-page");
  cas("bien : une carte ouvre sa note, le retour dit « " + tBien.titre + " »", (await page.textContent('.n-page [data-a="n-fermer"]')).trim() === tBien.titre);
  await page.tap('.n-page [data-a="n-fermer"]');
  await page.waitForSelector("#nf-panneau");
  cas("bien : le retour ramène à la fiche du bien", await page.evaluate((s) => S.vue === "fiche" && S.bien === s, tBien.slug));
  // Une note d'un autre bien : elle compte dans Notes, pas dans la vue filtrée sur celui-ci.
  await page.evaluate((s) => API.creerNote({ texte: "Note d'un autre bien", liens: [{ genre: "bien", cible: BIENS.find((b) => b.slug !== s).slug }] }), tBien.slug);
  await page.tap("#nf-panneau .nf-voir");
  await page.waitForSelector(".n-tel #n-sous-fiche");
  await page.waitForFunction(() => ESPACE_NOTES.liste.some((n) => n.texte === "Note d'un autre bien"), null, { timeout: 5000 }).catch(() => {});
  await att(300);
  await capture("4-iphone-notes-filtrees");
  // Les nombres de l'écran filtré comptent les notes de la fiche : le compte du bas et les lignes (relecture du 14.12.2026).
  cas("bien : en vue filtrée, le compte du bas et la liste comptent les notes du bien", (await page.textContent(".n-tel .n-compte")) === `${surBien.length} notes`
    && (await page.locator(".n-tel #n-sections .n-ln").count()) === surBien.length);
  cas("bien : « Voir les notes » : la liste filtrée, son sous-titre, le retour au nom du bien", (await page.textContent("#n-sous-fiche")) === `Filtré sur ${tBien.titre}, ${surBien.length} notes`
    && (await page.textContent('.n-haut [data-a="n-retour-fiche"]')).trim() === tBien.titre && (await page.locator(".n-tel #n-sections .n-ln").count()) === surBien.length);
  await page.tap('.n-haut [data-a="n-retour-fiche"]');
  await page.waitForSelector("#nf-panneau");
  // Un échec à la création depuis la feuille : le message passe devant la feuille revenue (relecture du 14.12.2026).
  await page.route("**/api/gestion/notes", (r) => (r.request().method() === "POST" ? r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erreur: "Le serveur ne répond pas." }) }) : r.continue()));
  await page.tap('#nf-panneau [data-a="nf-ecrire"]'); await page.waitForSelector("#nf-calque .nf-feuille");
  await page.fill("#nf-titre", "Note qui échoue"); await page.tap('#nf-calque [data-a="nf-ok"]');
  await page.waitForFunction(() => [...document.querySelectorAll("#toast, #n-toast")].some((e) => !e.hidden && e.textContent.includes("Le serveur ne répond pas")), null, { timeout: 5000 }).catch(() => {});
  await page.waitForSelector("#nf-calque .nf-feuille", { timeout: 3000 }).catch(() => {});
  await att(400);
  await capture("3-iphone-feuille-erreur");
  cas("bien : un échec depuis la feuille, le message se voit devant elle, le titre revient", await page.evaluate(() => {
    const t = [...document.querySelectorAll("#toast, #n-toast")].find((e) => !e.hidden && e.textContent.includes("Le serveur ne répond pas"));
    if (!t || !document.querySelector("#nf-calque .nf-feuille")) return false;
    const r = t.getBoundingClientRect(), dessus = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
    return t.contains(dessus) && document.querySelector("#nf-titre").value === "Note qui échoue";
  }));
  await page.unroute("**/api/gestion/notes");
  await page.tap('#nf-calque .nf-f-tete [data-a="nf-annuler"]');
  // Le brouillon de la feuille : le titre en cours revient après un rechargement, « Annuler » l'efface.
  await page.tap('#nf-panneau [data-a="nf-ecrire"]'); await page.waitForSelector("#nf-calque .nf-feuille");
  await page.fill("#nf-titre", "Titre en cours"); await att(1300);
  await page.reload(); await page.waitForFunction(() => typeof S !== "undefined" && S.pret);
  await page.evaluate((s) => A.ouvrir(s), tBien.slug); await page.waitForSelector("#nf-panneau");
  await page.tap('#nf-panneau [data-a="nf-ecrire"]'); await page.waitForSelector("#nf-calque .nf-feuille");
  cas("bien : le titre en cours revient dans la feuille après un rechargement, sans note créée", (await page.inputValue("#nf-titre")) === "Titre en cours"
    && (await appelNotesT("GET", "/notes?bien=" + encodeURIComponent(tBien.slug))).notes.length === surBien.length);
  await page.tap('#nf-calque .nf-f-tete [data-a="nf-annuler"]');
  cas("bien : « Annuler » efface le brouillon", await page.evaluate((s) => localStorage.getItem(`fsp-brouillon:${MOI.courtier}:note:bien:${s}`) === null, tBien.slug));
  // Un client.
  const tClient = await page.evaluate(() => API.enregistrerRecherche(null, { client: { prenom: "Léa", nom: "Favre" }, criteres: {}, suivi: {} }));
  await page.evaluate((id) => { RECHERCHES.push(rechercheDepuis(id)); }, tClient).catch(() => {});
  await page.evaluate((id) => { A.aller("recherches"); A["c-ouvrir"](id); }, tClient.id);
  const tCompose = page.locator("#vue #nf-texte.nf-compose");
  await tCompose.waitFor();
  cas("client : « Ajouter une note », 44 px au moins, 16 px (sans zoom)", await tCompose.evaluate((e) => e.getBoundingClientRect().height >= 44 && getComputedStyle(e).fontSize === "16px")
    && (await tCompose.getAttribute("placeholder")) === "Ajouter une note");
  await tCompose.tap(); await page.keyboard.type("Préfère les appels le matin");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector("#nf-cartes")?.textContent.includes("Préfère les appels"), null, { timeout: 5000 }).catch(() => {});
  cas("client : la note part, sa carte arrive", (await appelNotesT("GET", "/notes?client=" + encodeURIComponent(tClient.id))).notes.length === 1
    && (await page.textContent("#nf-cartes")).includes("Préfère les appels"));
  // L'iPhone en arrière-plan pendant la frappe : le texte est gardé tout de suite, rien ne part ; il revient au rechargement.
  await tCompose.tap(); await page.keyboard.type("Rappeler sa notaire");
  await page.evaluate(() => { Object.defineProperty(document, "visibilityState", { value: "hidden", configurable: true }); document.dispatchEvent(new Event("visibilitychange")); });
  const garde = await page.evaluate((id) => JSON.parse(localStorage.getItem(`fsp-brouillon:${MOI.courtier}:note:client:${id}`) || "null")?.val?.texte, tClient.id);
  await page.evaluate(() => { delete document.visibilityState; document.dispatchEvent(new Event("visibilitychange")); });
  await page.reload(); await page.waitForFunction(() => typeof S !== "undefined" && S.pret);
  await page.evaluate((id) => { A.aller("recherches"); A["c-ouvrir"](id); }, tClient.id);
  await tCompose.waitFor();
  cas("client : l'iPhone en arrière-plan garde le texte en cours, il revient au rechargement, aucune note créée", garde === "Rappeler sa notaire" && (await tCompose.inputValue()) === "Rappeler sa notaire"
    && (await appelNotesT("GET", "/notes?client=" + encodeURIComponent(tClient.id))).notes.length === 1);
  await tCompose.fill("");
  await att(1200);
  const ciblesClient = await petites("#nf-panneau");
  cas("client : aucune cible sous 44 px, rien ne déborde", !ciblesClient.length && !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  if (ciblesClient.length) console.log("       " + ciblesClient.join(" | "));
  cas("les fiches : ni point médian ni marqueur", await page.evaluate(() => !/·|@\[/.test(document.body.innerText)));

  // Le retour arrière du navigateur et l'avance (Greg, 15.12.2026, sur iPad) : comme sur un site.
  console.log("Le retour arrière");
  const retour = async () => { await page.evaluate(() => history.back()); await att(250); };
  const avance = async () => { await page.evaluate(() => history.forward()); await att(250); };
  await page.evaluate(() => { fermer(); S.affichage = "liste"; S.ouverte = null; });
  await page.tap('#bas [data-v="portefeuille"]');
  await page.locator(".liste-ligne").nth(6).waitFor();
  await page.evaluate(() => { $("#plan").scrollTop = 420; });
  await att(150);
  const yListe = await page.evaluate(() => $("#plan").scrollTop);
  await page.locator(".liste-ligne").nth(6).tap();
  const bienOuvert = await page.evaluate(() => S.vue === "fiche" && S.bien);
  await retour();
  cas("retour depuis une fiche : la liste, à l'endroit quitté", await page.evaluate(() => S.vue) === "portefeuille"
    && Math.abs(await page.evaluate(() => $("#plan").scrollTop) - yListe) < 40);
  await avance();
  cas("avance : la même fiche revient", !!bienOuvert && await page.evaluate((b) => S.vue === "fiche" && S.bien === b, bienOuvert));
  await page.tap('#bas [data-a="plus"]');
  await retour();
  cas("retour avec la feuille « Plus » ouverte : elle se ferme, la fiche reste", await page.evaluate((b) => $("#voile").hidden && S.vue === "fiche" && S.bien === b, bienOuvert));
  await retour();
  cas("le retour suivant ramène à la liste", await page.evaluate(() => S.vue) === "portefeuille");
  await page.tap('#bas [data-v="recherches"]');
  await page.locator('[data-a="c-ouvrir"]').first().tap();
  const clientOuvert = await page.evaluate(() => S.ouverte);
  await retour();
  cas("retour depuis un client : la liste des clients", await page.evaluate(() => S.vue === "recherches" && !S.ouverte));
  await retour();
  cas("puis le portefeuille", await page.evaluate(() => S.vue) === "portefeuille");
  await avance(); await avance();
  cas("avance deux fois : le client revient", !!clientOuvert && await page.evaluate((c) => S.vue === "recherches" && S.ouverte === c, clientOuvert));
  await page.tap('#bas [data-v="portefeuille"]');

  // L'iPhone couché (Greg, 26.11.2026) : le haut ne mange plus l'écran, une carte y tient.
  console.log("L'iPhone couché");
  await page.setViewportSize({ width: 852, height: 393 });
  await page.evaluate(() => { S.vue = "portefeuille"; S.bien = null; S.affichage = "liste"; rendre(); remonter(); });
  const sousLeBas = (sel, n) => page.evaluate(([sel, n]) => {
    const bas = document.querySelector(".bas").getBoundingClientRect().top;
    return [...document.querySelectorAll(sel)].slice(0, n).every((e) => (n === 1 ? e.getBoundingClientRect().bottom : e.getBoundingClientRect().height) <= bas);
  }, [sel, n]);
  cas("en paysage, le premier bien se voit en entier dès l'arrivée, au-dessus de la barre du bas", await sousLeBas(".liste-ligne", 1));
  await page.evaluate(() => { S.affichage = "grille"; rendre(); });
  cas("en paysage, une carte de la grille tient dans l'écran", await sousLeBas(".cartes > .carte", 6));
  await page.setViewportSize({ width: 390, height: 844 });

  cas("aucune erreur dans la page", !erreurs.length);
  if (erreurs.length) console.log(erreurs.join("\n"));
} catch (e) {
  echecs.push("parcours interrompu : " + e.message.split("\n")[0]);
  console.log("  ÉCHEC parcours interrompu : " + e.message.split("\n")[0]);
} finally {
  await navigateur.close();
  serveur.close();
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
