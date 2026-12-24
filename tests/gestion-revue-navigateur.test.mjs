// Les corrections de la revue du 23.12.2026 (V2.20.0), dans un vrai navigateur (Playwright, Chromium) : la recherche, les
// retours, la page d'un client, les réglages d'Alix, l'archivage, l'affichage sur ordinateur et sur l'iPhone. Le vrai
// worker sert la gestion avec la fausse API GitHub et le faux R2 des essais.
//
// Usage : node tests/gestion-revue-navigateur.test.mjs   (il faut Chromium : npx playwright install chromium ;
// CANAL=chrome prend le Chrome de la machine). SEUL=<bout de nom> ne lance que les parties dont le nom le contient ;
// CAPTURES=<dossier> y écrit les captures ; PANNEAU=1 allume le panneau d'Alix.

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { chromium } from "playwright";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { fauxD1, fauxGithub, fauxR2, fauxGemini, siteDeTest } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
const { indexAvecModules } = await import(pathToFileURL(path.join(SITE, "gestion", "modules.mjs")));
const { biensPour } = await import(pathToFileURL(path.join(SITE, "gestion", "clients.mjs")));
const { composer, lireClient } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));

const HOTE = "https://gestion.fourseasonsproperties.ch";
const MDP = "mot-de-passe-de-la-revue";
const ADMIN = "admin@revue.test";
const github = fauxGithub(RACINE);
fauxGemini();
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };
const client = lireClient("fourseasons");
const MODULES = client.modules;
const copie = siteDeTest(SITE);
const { CLIENT, SITE: SITE_GENEVE } = composer(client, "geneve");
fs.writeFileSync(path.join(copie, "site.mjs"), `export const CLIENT = ${JSON.stringify(CLIENT)};\nexport const SITE = ${JSON.stringify(SITE_GENEVE)};\n`);
const worker = (await import(pathToFileURL(path.join(copie, "_worker.js")))).default;
process.on("exit", () => fs.rmSync(copie, { recursive: true, force: true }));

const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: "gregory-lyonnet", email: ADMIN, role: "admin", hash: await fabriquerHash(MDP) }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30), PHOTOS: fauxR2(), RECHERCHES: await fauxD1(),
  ACCES_SECRET: "a".repeat(40), COMPTEURS: await fauxD1(),
  ASSETS: {
    fetch(requete) {
      let p = decodeURIComponent(new URL(requete.url).pathname);
      if (p.endsWith("/")) p += "index.html";
      const f = path.join(SITE, p);
      if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return new Response("absent", { status: 404 });
      const corps = p === "/gestion/index.html" ? indexAvecModules(fs.readFileSync(f, "utf8"), MODULES) : fs.readFileSync(f);
      return new Response(corps, { headers: { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" } });
    },
  },
};
await env.PHOTOS.put("acces/envois-comptes.json", JSON.stringify({ comptes: ["gregory-lyonnet"] }));
// Le module du panneau est allumé, comme en ligne ; seul un compte de cette liste voit le bouton d'Alix.
const panneau = (oui) => env.PHOTOS.put("acces/alix-panneau-comptes.json", JSON.stringify({ comptes: oui ? ["gregory-lyonnet"] : [] }));
await panneau(!!process.env.PANNEAU);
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
const ADRESSE = `http://127.0.0.1:${serveur.address().port}`;

let reussis = 0;
const echecs = [];
function cas(nom, ok, detail = "") {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}${ok || !detail ? "" : ` (${detail})`}`);
}
const navigateur = await chromium.launch(process.env.CANAL ? { channel: process.env.CANAL } : {});
async function entrer({ telephone = false, largeur, hauteur } = {}) {
  const viewport = telephone ? { width: largeur || 390, height: hauteur || 844 } : { width: largeur || 1440, height: hauteur || 900 };
  const ctx = await navigateur.newContext({ viewport, reducedMotion: "reduce", ...(telephone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.addInitScript(() => { try { localStorage.setItem("fsp-nouveautes-vues", "1"); } catch {} });
  await page.goto(ADRESSE + "/gestion/connexion");
  await page.fill('input[name="email"]', ADMIN);
  await page.fill('input[name="pass"]', MDP);
  await Promise.all([page.waitForURL(/\/gestion\/$/), page.locator('#formulaire [type="submit"]').click()]);
  await pret(page);
  return { page, ctx, erreurs };
}
// Les annonces, puis les clients et les partenaires (S.carnets). Le silence du réseau ne suffit pas : sur la CI, dessiner
// les annonces laisse parfois passer une demi-seconde avant la demande des clients (vu le 24.12.2026).
const pret = async (page) => { await page.waitForFunction(() => typeof S !== "undefined" && S.pret && S.carnets); await page.waitForLoadState("networkidle"); };
const plat = (t) => t.replace(/œ/gi, "oe").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
const texte = (page, sel) => page.evaluate((s) => document.querySelector(s)?.textContent.replace(/\s+/g, " ").trim() ?? null, sel);
const defiler = async (page, y) => { await page.evaluate((v) => { document.querySelector("#plan").scrollTop = v; }, y); await page.waitForTimeout(80); return page.evaluate(() => document.querySelector("#plan").scrollTop); };
const hautDuPlan = (page) => page.evaluate(() => document.querySelector("#plan").scrollTop);
const SEUL = process.env.SEUL || "", CAPTURES = process.env.CAPTURES;
if (CAPTURES) fs.mkdirSync(CAPTURES, { recursive: true });
const capture = async (page, nom) => { if (CAPTURES) await page.screenshot({ path: path.join(CAPTURES, nom + ".png") }); };
async function partie(nom, options, faire) {
  if (SEUL && !nom.includes(SEUL)) return;
  console.log(nom);
  const { page, ctx, erreurs } = await entrer(options);
  try { await faire(page); } catch (e) { cas(`${nom} : parcours interrompu`, false, e.message.split("\n")[0]); }
  cas("aucune erreur dans la page", !erreurs.length, erreurs.join(" | "));
  await ctx.close();
}

const annonces = github.donnees().annonces.filter((a) => a.courtier === "gregory-lyonnet" && a.titre && !a.prive);
const CRITERES = { transaction: "vente", devise: "CHF" };
const attendus = biensPour(github.donnees(), CRITERES).length;

try {
  // Les clients et le partenaire des essais, écrits par la gestion elle-même.
  let idClient = "";
  {
    const { page, ctx } = await entrer();
    idClient = await page.evaluate(async (criteres) => {
      const un = (client, c = {}) => API.enregistrerRecherche(null, { client, criteres: { transaction: "vente", ...c }, suivi: { statut: "active" } });
      const r = await un({ prenom: "Jeanne", nom: "Martin", telephone: "+41 79 412 08 33", email: "jeanne.martin@exemple.ch", apporteur: "Paul Rochat" }, criteres);
      for (let i = 0; i < 28; i++) await un({ prenom: "Client", nom: "Numéro " + String(i).padStart(2, "0") });
      await API.enregistrerPartenaire(null, { prenom: "Luc", nom: "Favre", societe: "Zénith", telephone: "+41 22 700 11 22", email: "luc@zenith.ch" });
      return r.id;
    }, CRITERES);
    await ctx.close();
  }

  if (!SEUL || "Connexion".includes(SEUL)) {
    console.log("Connexion");
    const ctx = await navigateur.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(ADRESSE + "/gestion/connexion");
    await page.waitForTimeout(CAPTURES ? 900 : 0);
    await capture(page, "connexion");
    cas("la page de connexion n'a plus « Retour au site »", await page.locator("main a").count() === 0 && await page.locator("#bouton").isVisible());
    await ctx.close();
  }

  await partie("Recherche des biens", {}, async (page) => {
    const cible = annonces.find((a) => a.titre.split(/\s+/).length >= 3 && a.localite && !a.titre.includes(a.localite)) || annonces[0];
    const mots = `${cible.localite} ${cible.titre.split(/\s+/)[0]}`;
    await page.fill("#q", mots);
    cas("les mots se cherchent dans n'importe quel ordre", await page.evaluate((s) => filtrer().some((b) => b.slug === s), cible.slug), mots);
    await page.fill("#q", mots + " introuvablexyz");
    cas("un mot absent : aucun bien", await page.evaluate(() => filtrer().length) === 0);
    await page.fill("#q", "");
    await page.evaluate(() => { S.trans = "location"; rendre(); });
    const loues = await page.evaluate(() => filtrer().length);
    await page.fill("#q", cible.titre);
    cas("la recherche passe outre les filtres posés avant", await page.evaluate((s) => filtrer().some((b) => b.slug === s), cible.slug) && await page.evaluate(() => S.trans === ""));
    await capture(page, "recherche");
    await page.click('[data-a="effacer-q"]');
    cas("la recherche effacée, les filtres reviennent", await page.evaluate(() => S.trans === "location" && S.site === "geneve") && await page.evaluate(() => filtrer().length) === loues);
    await page.evaluate((s) => { A["aller-site"]("dubai"); }, 0);
    await page.fill("#q", cible.titre);
    cas("un bien d'un autre site se trouve", await page.evaluate((s) => filtrer().some((b) => b.slug === s), cible.slug));
    await page.fill("#q", "");
    cas("le champ vidé, le site d'avant revient", await page.evaluate(() => S.site) === "dubai");
  });

  await partie("Menu et retours", {}, async (page) => {
    await page.click('#nav .sous[data-v="recherches"]');
    await page.evaluate(() => { S.contacts.filtre = "active"; rendre(); });
    const y = await defiler(page, 600);
    const vise = await page.evaluate(() => { const l = [...document.querySelectorAll('[data-a="c-ouvrir"]')], h = document.querySelector("#plan").getBoundingClientRect(); return l.find((e) => e.getBoundingClientRect().top > h.top + 100).dataset.v; });
    await page.click(`[data-a="c-ouvrir"][data-v="${vise}"]`);
    cas("une page client s'ouvre en haut", await hautDuPlan(page) === 0 && y > 0);
    await page.click('[data-a="c-retour"]');
    cas("« ← Contacts » rend la liste là où on l'avait laissée", Math.abs(await hautDuPlan(page) - y) <= 2, `${await hautDuPlan(page)} au lieu de ${y}`);
    await page.evaluate((id) => A["c-ouvrir"](id), vise);
    await page.click('#nav .sous[data-v="recherches"]');
    cas("« Clients » dans le menu ramène à la liste", await page.locator("#contacts-liste").count() === 1);
    await page.click('#nav .sous[data-v="partenaires"]');
    await page.click('[data-a="pt-ouvrir"]');
    await page.click('#nav .sous[data-v="partenaires"]');
    cas("« Partenaires » dans le menu ramène à la liste", await page.locator("#partenaires-liste").count() === 1);
  });

  await partie("Recherche des contacts", {}, async (page) => {
    await page.click('#nav .sous[data-v="recherches"]');
    const trouve = async (q) => { await page.fill("#contacts-q", q); return texte(page, "#contacts-liste .rech-nom"); };
    for (const [nom, q] of [["le téléphone tapé à la suisse", "079 412 08 33"], ["le téléphone sans espace", "0794120833"], ["le téléphone avec l'indicatif", "+41 79 412"], ["l'e-mail", "jeanne.martin@"], ["l'apporteur", "rochat"], ["le nom", "martin"]]) {
      const n = await trouve(q);
      cas(`un client se trouve par ${nom}`, /Martin/.test(n || "") && await page.locator("#contacts-liste .contact").count() === 1, `${q} : ${n}`);
    }
    await page.fill("#contacts-q", "");
    await page.click('#nav .sous[data-v="partenaires"]');
    for (const q of ["022 700 11 22", "luc@zenith"]) { await page.fill("#partenaires-q", q); cas(`un partenaire se trouve par « ${q} »`, await page.locator('#partenaires-liste [data-a="pt-ouvrir"]').count() === 1); }
  });

  await partie("Client et bien", {}, async (page) => {
    await page.evaluate((id) => { A.aller("recherches"); A["c-ouvrir"](id); }, idClient);
    await capture(page, "client");
    const lignes = page.locator('.cp-biens-bloc [data-a="ouvrir"]'), suite = page.locator('[data-a="c-biens-plus"]');
    cas("la page du client compte tous ses biens, trente lignes d'abord", attendus > 60 && await texte(page, ".cp-biens-bloc h2 .num") === String(attendus) && await lignes.count() === 30, `${await lignes.count()} lignes, ${attendus} attendus`);
    while (await suite.count()) await suite.click();
    cas("« Voir les suivants » les montre tous", await lignes.count() === attendus, `${await lignes.count()} au lieu de ${attendus}`);
    const slug = await page.getAttribute('.cp-biens-bloc [data-a="ouvrir"]', "data-v");
    const y = await defiler(page, 500);
    await page.evaluate((s) => A.ouvrir(s), slug);
    await page.click('.f-haut [data-a="retour"]');
    cas("d'un bien, le retour rend la page du client là où on l'avait laissée", await page.evaluate((id) => S.vue === "recherches" && S.ouverte === id, idClient) && Math.abs(await hautDuPlan(page) - y) <= 2, `${await hautDuPlan(page)} au lieu de ${y}`);
    // D'un bien ouvert depuis le portefeuille vers un client, puis retour au bien.
    await page.evaluate((s) => { A.aller("portefeuille"); A.ouvrir(s); }, slug);
    await page.waitForSelector(`[data-a="voir-recherche"][data-v="${idClient}"]`, { state: "attached" });
    await page.evaluate((id) => document.querySelector(`[data-a="voir-recherche"][data-v="${id}"]`).click(), idClient);
    const titre = await page.evaluate((s) => bienDe(s).titre, slug);
    cas("le client ouvert depuis un bien : le retour porte le nom du bien", await texte(page, '[data-a="c-retour"]') === "← " + titre.replace(/\s+/g, " ").trim(), await texte(page, '[data-a="c-retour"]'));
    await capture(page, "client-depuis-un-bien");
    await page.click('[data-a="c-retour"]');
    cas("…et y ramène", await page.evaluate((s) => S.vue === "fiche" && S.bien === s, slug));
  });

  // Le message et son bouton tiennent dans leur cadre, et le cadre dans l'écran.
  const messageTient = (page) => page.evaluate(() => { const m = document.querySelector("#toast").getBoundingClientRect(), b = document.querySelector("#toast .toast-action").getBoundingClientRect(), t = document.querySelector("#toast");
    return m.left >= 0 && m.right <= innerWidth && b.right <= m.right - 4 && b.left > m.left && t.scrollWidth <= t.clientWidth + 1; });
  await partie("Archiver", {}, async (page) => {
    const slug = await page.evaluate(() => { const b = BIENS.find((x) => x.statut === "enligne"); A.ouvrir(b.slug); return b.slug; });
    await page.evaluate(() => A.visi("archivee"));
    await page.waitForSelector("#toast .toast-action");
    cas("archivé, le message porte « Annuler »", await page.evaluate((s) => bienDe(s).statut, slug) === "archivee" && await texte(page, "#toast .toast-action") === "Annuler");
    await page.waitForTimeout(700);
    await capture(page, "archive-annuler");
    cas("« Annuler » tient dans le message", await messageTient(page));
    await page.click("#toast .toast-action");
    await page.waitForFunction((s) => bienDe(s).statut !== "archivee", slug);
    cas("« Annuler » remet le bien en ligne", await page.evaluate((s) => bienDe(s).statut, slug) === "enligne" && github.donnees().annonces.some((a) => a.slug === slug));
    await page.evaluate(() => A["masquer-ok"]());
    await page.waitForFunction((s) => bienDe(s).statut === "masquee", slug);
    await page.evaluate(() => A.visi("archivee"));
    await page.waitForSelector("#toast .toast-action");
    await page.click("#toast .toast-action");
    await page.waitForFunction((s) => bienDe(s).statut !== "archivee", slug);
    cas("un bien masqué, archivé puis annulé, reste masqué", await page.evaluate((s) => bienDe(s).statut, slug) === "masquee" && !github.donnees().annonces.some((a) => a.slug === slug));
    await page.evaluate(() => A.visi("enligne"));
    await page.waitForFunction((s) => bienDe(s).statut === "enligne", slug);
  });

  await partie("Paramètres d'Alix", {}, async (page) => {
    await page.click('#nav [data-v="parametres"]');
    const n = await page.locator('[data-a="partie"]').count(), cles = [];
    for (let i = 0; i < n; i++) {
      await page.locator('[data-a="partie"]').nth(i).click();
      await capture(page, "parametres-" + i);
      cles.push(...await page.evaluate(() => [...new Set([...document.querySelectorAll(".parametres section [data-k], .parametres section [data-c^='p.']")].map((e) => e.dataset.k || e.dataset.c.slice(2)))]));
    }
    const relies = await page.evaluate(() => Object.keys(RELIES));
    cas("seuls les réglages qu'Alix applique s'affichent", [...cles].sort().join() === [...relies].sort().join(), cles.join());
  });

  await partie("Affichage sur ordinateur", {}, async (page) => {
    cas("la liste n'écrit le prix qu'une fois", await page.evaluate(() => { const l = document.querySelector(".liste-ligne"); return getComputedStyle(l.querySelector(".liste-prix-tel")).display === "none" && getComputedStyle(l.querySelector(".liste-prix")).display !== "none"; }));
    const contraste = await page.evaluate(() => {
      const lum = (c) => { const [r, g, b] = c.match(/[\d.]+/g).map((x) => { const v = +x / 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const sur = (sel) => { const e = document.querySelector(sel); return 1.05 / (lum(getComputedStyle(e).color) + 0.05); };
      return [sur(".liste-ligne .sous"), sur('.vues button[aria-pressed="false"]')];
    });
    cas("les gris se lisent (4,5 pour 1 au moins sur le blanc)", contraste.every((c) => c >= 4.5), contraste.map((c) => c.toFixed(2)).join(", "));
    await page.hover(".liste-ligne");
    await page.waitForTimeout(400);
    cas("au survol, la ligne se colore sans pâlir", await page.evaluate(() => { const e = document.querySelector(".liste-ligne:hover"), f = getComputedStyle(e, "::before"); return getComputedStyle(e).opacity === "1" && f.opacity === "1" && !/rgba\(0, 0, 0, 0\)/.test(f.backgroundColor); }));
    await capture(page, "portefeuille-survol");
    // Une fenêtre basse : le pied du menu reste à l'écran, sans couvrir l'entrée du dessus une fois en bas.
    await page.setViewportSize({ width: 1280, height: 640 });
    cas("fenêtre basse : Réglages et Déconnexion restent visibles", await page.evaluate(() => { const r = document.querySelector('.rail-liens [data-a="deconnexion"]').getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; }));
    await capture(page, "fenetre-basse");
    cas("…et la dernière entrée du menu se dégage en défilant", await page.evaluate(() => { const rail = document.querySelector(".rail"); rail.scrollTop = rail.scrollHeight; const d = [...document.querySelectorAll("#nav button")].pop().getBoundingClientRect(), p = document.querySelector(".rail-pied").getBoundingClientRect(); return d.bottom <= p.top + 1; }));
  });

  await partie("Match et Notes", {}, async (page) => {
    await page.click('#nav [data-v="match"]');
    await page.waitForSelector(".m-bien-titre");
    cas("dans Match, un long titre passe sur deux lignes", await page.evaluate(() => { const e = document.querySelector(".m-bien-titre"); e.textContent = "Magnifique villa contemporaine avec piscine et vue sur le lac Léman à Cologny"; const h = e.getBoundingClientRect().height, l = parseFloat(getComputedStyle(e).lineHeight); return h > l * 1.5 && h < l * 2.5; }));
    await capture(page, "match");
    await page.evaluate(() => A.aller("notes"));
    await page.waitForSelector('[data-a="n-nouvelle"]');
    await page.click('[data-a="n-nouvelle"]');
    await page.waitForSelector("#n-titre");
    const une = await page.evaluate(() => document.querySelector("#n-titre").getBoundingClientRect().height);
    await page.locator("#n-titre").fill("Visite de la villa de Cologny avec Monsieur et Madame Rochat, puis passage chez le notaire pour la signature de la promesse de vente");
    const longue = await page.evaluate(() => { const e = document.querySelector("#n-titre"); return { h: e.getBoundingClientRect().height, coupe: e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1 }; });
    cas("le titre d'une note se lit en entier", longue.h > une * 1.5 && !longue.coupe, JSON.stringify({ une, ...longue }));
    await capture(page, "note-titre-long");
    await page.locator("#n-titre").focus();
    await page.keyboard.press("Enter");
    cas("Entrée passe du titre au texte, sans saut de ligne", await page.evaluate(() => document.activeElement.id === "n-texte" && !document.querySelector("#n-titre").value.includes("\n")));
  });

  await partie("Chargement", {}, async (page) => {
    let lache;
    const attente = new Promise((ok) => { lache = ok; });
    await page.route("**/api/gestion/donnees", async (r) => { await attente; r.continue(); });
    await page.reload();
    await page.waitForSelector("#nav button");
    await page.waitForTimeout(300);
    const avant = await page.evaluate(() => ({ nombres: [...document.querySelectorAll('#nav button:not([data-v="notes"]) sup')].map((e) => e.parentElement.textContent), grises: document.querySelectorAll("#vue .squelette").length }));
    cas("avant les données : aucun nombre dans le menu, des lignes grises dans la liste", avant.nombres.length === 0 && avant.grises >= 3, JSON.stringify(avant));
    await capture(page, "chargement");
    lache();
    await pret(page);
    cas("les données là : les nombres et la liste", await page.locator("#nav sup").count() > 5 && await page.locator("#vue .squelette").count() === 0 && await page.locator("#vue .liste-ligne").count() > 0);
  });

  await partie("Recharger la page", {}, async (page) => {
    await page.evaluate((id) => { A.aller("recherches"); A["c-ouvrir"](id); }, idClient);
    const y = await defiler(page, 400);
    await page.reload();
    await pret(page);
    await page.waitForTimeout(150);
    cas("la page du client revient, à la même hauteur", await page.evaluate((id) => S.vue === "recherches" && S.ouverte === id, idClient) && Math.abs(await hautDuPlan(page) - y) <= 2, `${await hautDuPlan(page)} au lieu de ${y}`);
    await page.click('#nav [data-a="aller-site"][data-v="dubai"]');
    const slug = await page.getAttribute(".liste-ligne", "data-v");
    await page.click(".liste-ligne");
    await page.reload();
    await pret(page);
    cas("un bien ouvert revient", await page.evaluate((s) => S.vue === "fiche" && S.bien === s && S.site === "dubai", slug));
    await page.goBack();
    cas("le retour du navigateur marche encore après le rechargement", await page.evaluate(() => S.vue === "portefeuille" && S.site === "dubai"));
    // Chaque écran du menu, rechargé, revient avec son contenu (les listes qui se lisent à l'ouverture se lisent aussi là).
    const texteEcran = () => page.evaluate(() => { const v = document.querySelector("#vue"); return S.vue + "|" + v.querySelectorAll(".squelette").length + "|" + v.innerText.replace(/\s+/g, " ").trim(); });
    for (const v of ["recherches", "partenaires", "match", "envois", "notes", "fiches", "alix", "parametres", "acces", "versions"]) {
      await page.evaluate((v) => { S.ouverte = null; S.partenaires.ouvert = null; A.aller(v); }, v);
      await page.waitForTimeout(500);
      const avant = await texteEcran();
      await page.reload();
      await pret(page);
      await page.waitForFunction(() => S.carnets);
      await page.waitForTimeout(500);
      const apres = await texteEcran();
      cas(`${v} rechargé revient tel quel`, apres === avant && apres.startsWith(v + "|0|") && apres.length > v.length + 6, `${avant.slice(0, 120)} / ${apres.slice(0, 120)}`);
    }
    await page.goto(ADRESSE + "/gestion/");
    await pret(page);
    cas("une nouvelle visite s'ouvre sur Genève", await page.evaluate(() => S.vue === "portefeuille" && S.site === "geneve"));
  });

  // Les constats de la relecture du 23.12.2026.
  await partie("Relecture, ordinateur", {}, async (page) => {
    await page.fill("#q", "cologny");
    await page.click(".liste-ligne");
    await page.click('#nav [data-a="aller-site"][data-v="geneve"]');
    cas("d'un bien trouvé par la recherche, « Genève » dans le menu rend la liste de Genève", await page.evaluate(() => S.vue === "portefeuille" && S.site === "geneve" && !S.q && !S.avantQ && !document.querySelector("#q").value) && await texte(page, "h1.titre-page") === "Genève");
    const num = await page.evaluate(() => [["+33 6 12 34 56 78", "06 12 34"], ["+41 (0)79 412 08 33", "+41 79 412"], ["+41 (0)79 412 08 33", "079 412"], ["0041 79 412 08 33", "+41 79"], ["+41 79 412 08 33", "0041 79"], ["+41 79 412 08 33", "412"], ["+41 79 412 08 33", "078"], ["+33 6 12 34 56 78", "07 12 34"]].map(([t, q]) => aLeNumero(t, q)).join());
    cas("un numéro étranger se trouve au format local, « (0) » ou non", num === "true,true,true,true,true,true,false,false", num);
    // Un client ouvert depuis Match, un de ses biens, un autre client, et deux retours.
    await page.evaluate((id) => { A.aller("match"); A["voir-recherche"](id); }, idClient);
    await page.click('[data-a="c-biens-plus"]');
    const slug = await page.getAttribute('.cp-biens-bloc [data-a="ouvrir"]', "data-v");
    await page.evaluate((s) => A.ouvrir(s), slug);
    await page.evaluate(() => A["voir-recherche"](RECHERCHES.find((r) => /Numéro 05/.test(r.nom)).id));
    await page.click('[data-a="c-retour"]');
    await page.click('.f-haut [data-a="retour"]');
    cas("deux retours : la page du client dit encore « ← Match », sa liste allongée", await texte(page, '[data-a="c-retour"]') === "← Match" && await page.locator('.cp-biens-bloc [data-a="ouvrir"]').count() === 60, await texte(page, '[data-a="c-retour"]'));
    // Un bien ouvert depuis les Envois y ramène.
    await page.evaluate((s) => { A.aller("envois"); A.ouvrir(s); }, slug);
    cas("d'un bien ouvert depuis les Envois, le retour dit « ← Envois »", await texte(page, '.f-haut [data-a="retour"]') === "← Envois", await texte(page, '.f-haut [data-a="retour"]'));
    await page.click('.f-haut [data-a="retour"]');
    cas("…et y ramène", await page.evaluate(() => S.vue) === "envois");
    // Le titre d'une note suit la largeur.
    await page.evaluate(() => { const v = document.createElement("textarea"); v.id = "n-titre"; v.rows = 1; v.style.cssText = "display:block;width:100%;font-size:32px;line-height:1.2;overflow:hidden"; v.value = "Visite de la villa de Cologny avec la famille Martin et leur architecte"; A.aller("notes"); document.querySelector("#vue").append(v); ajuster(v); });
    await page.setViewportSize({ width: 1110, height: 900 });
    await page.waitForTimeout(250);
    cas("le titre d'une note reste entier quand la fenêtre rétrécit", await page.evaluate(() => { const t = document.querySelector("#n-titre"); return t.scrollHeight <= t.clientHeight + 1; }));
  });
  await partie("Relecture, chargement", {}, async (page) => {
    // Une lecture lente des clients : rien ne dit « Aucun » avant de le savoir.
    let lache;
    const slug = await page.evaluate(() => BIENS.find((b) => b.statut === "enligne").slug);
    for (const [nom, aller] of [["match", () => A.aller("match")], ["envois", () => A.aller("envois")], ["fiche", (s) => A.ouvrir(s)]]) {
      await page.evaluate(`(${aller})(${JSON.stringify(slug)})`);
      await page.waitForTimeout(100);
      const attente = new Promise((ok) => { lache = ok; });
      await page.route("**/api/gestion/clients", async (r) => { await attente; await r.continue(); });
      await page.reload();
      await page.waitForFunction((v) => typeof S !== "undefined" && S.pret && S.vue === v, nom);
      await page.waitForTimeout(150);
      const lu = await page.evaluate(() => ({ t: document.querySelector("#vue").textContent, g: document.querySelectorAll("#vue .squelette").length }));
      cas(`${nom} rechargé : des lignes grises, pas de « Aucun » ni de « Non renseigné » avant les données`, lu.g > 0 && !/Aucun client|Aucune correspondance|Aucun envoi|Non renseigné/.test(lu.t), `${lu.g} grises`);
      lache();
      await pret(page);
      await page.unroute("**/api/gestion/clients");
      cas(`${nom} : les données lues, plus une ligne grise`, await page.waitForFunction(() => S.carnets && !document.querySelector("#vue .squelette"), null, { timeout: 5000 }).then(() => true, () => false));
    }
    // Les filtres et la grille reviennent avec la hauteur.
    await page.evaluate(() => { A["aller-site"]("marbella"); Object.assign(S, { tri: "prix-desc", trans: "vente", affichage: "grille" }); rendre(); });
    const y = await defiler(page, 900), n = await page.evaluate(() => filtrer().map((b) => b.slug).join());
    await page.reload(); await pret(page);
    cas("rechargée, la liste garde ses filtres, son tri et sa grille", await page.evaluate(() => [S.site, S.tri, S.trans, S.affichage].join()) === "marbella,prix-desc,vente,grille" && await page.evaluate(() => filtrer().map((b) => b.slug).join()) === n && Math.abs(await hautDuPlan(page) - y) <= 2, `${await hautDuPlan(page)} au lieu de ${y}`);
    await page.evaluate((id) => { A.aller("recherches"); A["c-ouvrir"](id); }, idClient);
    await page.evaluate((s) => A.ouvrir(s), slug);
    await page.reload(); await pret(page); await page.waitForFunction(() => S.carnets);
    cas("un bien ouvert depuis un client, rechargé, ramène encore à lui", await texte(page, '.f-haut [data-a="retour"]') === "← Jeanne Martin", await texte(page, '.f-haut [data-a="retour"]'));
    // Une recherche tapée pendant le chargement reste.
    const attente = new Promise((ok) => { lache = ok; });
    await page.route("**/api/gestion/donnees*", async (r) => { await attente; await r.continue(); });
    await page.reload({ waitUntil: "commit" });
    await page.waitForFunction(() => typeof S !== "undefined" && typeof A !== "undefined" && document.querySelector("#q"));
    await page.waitForTimeout(400);
    await page.fill("#q", "cologny");
    lache();
    await pret(page);
    cas("une recherche tapée pendant le chargement reste", await page.evaluate(() => S.vue === "portefeuille" && S.q === "cologny" && document.querySelector("#q").value === "cologny"), await page.evaluate(() => S.vue + " " + S.q));
    await page.unroute("**/api/gestion/donnees*");
  });
  await partie("Relecture, téléphone", { telephone: true }, async (page) => {
    await page.evaluate(() => { S.trans = "vente"; rendre(); });
    await page.fill("#q", "cologny");
    await page.tap('#bas [data-v="portefeuille"]');
    cas("« Portefeuille » en bas arrête la recherche et rend les filtres d'avant", await page.evaluate(() => !S.q && !S.avantQ && S.trans === "vente" && S.site === "geneve" && !document.querySelector("#q").value) && await page.locator(".villes").first().isVisible());
    await page.fill("#q", "cologny");
    await page.tap(".liste-ligne");
    await page.tap('#bas [data-v="portefeuille"]');
    cas("…même depuis un bien trouvé", await page.evaluate(() => S.vue === "portefeuille" && !S.q && !S.avantQ));
    await page.evaluate((id) => { A.aller("recherches"); A["c-ouvrir"](id); }, idClient);
    await page.tap('#bas [data-a="plus"]');
    await page.tap('.feuille-plus [data-v="notes"]');
    await page.waitForFunction(() => S.vue === "notes");
    await page.evaluate(() => A["n-gestion"]());
    cas("d'un client à Notes, « Gestion » ramène au client", await page.evaluate((id) => S.vue === "recherches" && S.ouverte === id, idClient));
    await page.evaluate(() => { A.aller("match"); document.querySelector('[data-a="m-bien"]').click(); });
    cas("un bien ouvert dans Match", await page.evaluate(() => S.match.ouvert));
    await page.tap('#bas [data-a="plus"]');
    await page.tap('.feuille-plus [data-v="match"]');
    cas("« Match » dans Plus ramène à la liste", await page.evaluate(() => S.vue === "match" && !S.match.ouvert));
  });

  // Les constats de la revue des écrans du 23.12.2026.
  await partie("Écrans, ordinateur", {}, async (page) => {
    // L'entrée de la page ouverte se voit sans défiler, le pied du menu ne la couvre pas.
    const active = () => page.evaluate(() => { const e = document.querySelector('#nav [aria-current="page"]').getBoundingClientRect(), p = document.querySelector(".rail-pied").getBoundingClientRect(); return { bas: Math.round(e.bottom), haut: Math.round(e.top), pied: Math.round(p.top) }; });
    for (const [width, height] of [[1440, 900], [1280, 800], [1100, 760], [1280, 640]]) {
      await page.setViewportSize({ width, height });
      for (const v of ["acces", "parametres", "portefeuille"]) {
        await page.evaluate((v) => { if (v === "portefeuille") A["aller-site"]("tous"); else A.aller(v); }, v);
        await page.waitForTimeout(60);
        const m = await active();
        cas(`${width} × ${height}, ${v} : son entrée se voit dans le menu`, m.haut >= 0 && m.bas <= m.pied, JSON.stringify(m));
      }
      const reste = await page.evaluate(() => { const r = document.querySelector(".rail"); return r.scrollHeight - r.clientHeight; });
      if (height >= 800) cas(`${width} × ${height} : tout le menu tient sans défiler`, reste <= 0, `${reste} px de trop`);
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => A.aller("acces"));
    await capture(page, "menu-900");
    await page.setViewportSize({ width: 1280, height: 640 });
    await page.evaluate(() => { document.querySelector(".rail").scrollTop = 0; rendreNav(); });
    cas("le menu relu à l'arrivée de données ne bouge pas sous la main", await page.evaluate(() => document.querySelector(".rail").scrollTop) === 0);
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => A.aller("parametres"));
    const n = await page.locator('[data-a="partie"]').count(), seuls = [];
    for (let i = 0; i < n; i++) {
      await page.locator('[data-a="partie"]').nth(i).click();
      seuls.push(...await page.evaluate(() => [...document.querySelectorAll(".parametres .pa-bloc")].filter((b) => b.querySelector("h3") && b.querySelectorAll(".pa-ligne").length === 1 && !b.querySelector("ul,.pa-vide")).map((b) => b.querySelector("h3").textContent)));
    }
    cas("aucun intertitre au-dessus d'un seul réglage", !seuls.length, seuls.join(", "));
  });
  await partie("Écrans, iPhone", { telephone: true }, async (page) => {
    await page.evaluate(() => { const b = BIENS.find((x) => x.statut === "enligne"); A.ouvrir(b.slug); A.visi("archivee"); });
    await page.waitForSelector("#toast .toast-action");
    await page.waitForTimeout(500);
    const h = await page.evaluate(() => document.querySelector("#toast .toast-action").getBoundingClientRect().height);
    cas("« Annuler » a 44 px au doigt et tient dans le message", h >= 44 && await messageTient(page), `${h} px`);
    cas("le message ne coupe pas la ligne après un guillemet", !/« | »/.test(await page.evaluate(() => document.querySelector("#toast").textContent)));
    await capture(page, "iphone-annuler");
    await page.click("#toast .toast-action");
    await page.waitForFunction(() => bienDe(S.bien).statut === "enligne");
    // Deux fiches du même titre dans la même commune : la référence les distingue, et elles seules la portent.
    await page.evaluate(() => A.aller("fiches"));
    await page.waitForSelector(".fp-lb");
    const lignes = await page.evaluate(() => [...document.querySelectorAll(".fp-lb")].map((e) => ({ slug: e.dataset.v, titre: e.querySelector(".fp-lb-t").textContent.toLowerCase().slice(0, 20), commune: e.querySelector(".fp-lb-s span")?.textContent, ref: (e.querySelector(".fp-lb-ref")?.getBoundingClientRect().width || 0) > 0 })));
    const cle = (l) => l.titre + "|" + l.commune, nb = {};
    for (const l of lignes) nb[cle(l)] = (nb[cle(l)] || 0) + 1;
    const jumelles = lignes.filter((l) => nb[cle(l)] > 1);
    cas("des fiches de même titre et même commune montrent leur référence", jumelles.length > 1 && jumelles.every((l) => l.ref), `${jumelles.filter((l) => !l.ref).length} sans, sur ${jumelles.length}`);
    cas("les autres ne la montrent pas", lignes.filter((l) => l.ref).length < lignes.length / 3, `${lignes.filter((l) => l.ref).length} sur ${lignes.length}`);
    await page.locator(`.fp-lb[data-v="${jumelles[0].slug}"]`).scrollIntoViewIfNeeded();
    await capture(page, "iphone-fiches-jumelles");
    await page.click(`[data-a="fp-supprimer"][data-v="${jumelles[0].slug}"]`);
    const ref = await page.evaluate((s) => document.querySelector(`.fp-lb[data-v="${s}"] .fp-lb-ref`).textContent, jumelles[0].slug);
    cas("la fenêtre de suppression dit laquelle", (await texte(page, ".fp-fen") || "").includes(ref), ref);
    await page.evaluate(() => fermer());
    await page.evaluate((id) => { A.aller("recherches"); A["c-ouvrir"](id); }, idClient);
    const lignesHaut = await page.evaluate(() => ['.cp-haut [data-a="c-retour"]', ".cp-modifier-tel"].map((q) => { const r = document.createRange(); r.selectNodeContents(document.querySelector(q)); return r.getBoundingClientRect().top; }));
    cas("« ← Contacts » et « Modifier » sont sur la même ligne", Math.abs(lignesHaut[0] - lignesHaut[1]) < 0.6, lignesHaut.join(" / "));
  });

  // La liste du Portefeuille au téléphone, allégée comme celle des Fiches PDF (Julien, 23.12.2026).
  await partie("Portefeuille, téléphone", { telephone: true }, async (page) => {
    const lignes = () => page.evaluate(() => [...document.querySelectorAll(".liste-ligne")].map((l) => {
      const t = l.querySelector(".liste-titre"), ph = l.querySelector(".liste-photo").getBoundingClientRect(), b = bienDe(l.dataset.v);
      const lus = l.innerText.split("\n").map((x) => x.trim()).filter(Boolean);
      return { lus, titre: b.titre, lieu: lieu(b), prix: prixTexte(b), statut: b.statut, mdp: !!motDePasseDe(b), une: t.getBoundingClientRect().height < parseFloat(getComputedStyle(t).lineHeight) * 1.5, haut: l.getBoundingClientRect().height, photo: ph.height, deborde: [".liste-bien", ".liste-titre", ".liste-prix-tel"].some((q) => l.querySelector(q).getBoundingClientRect().right > innerWidth - 15) };
    }));
    for (const site of ["geneve", "marbella", "tous"]) {
      await page.evaluate((s) => A["aller-site"](s), site);
      const l = (await lignes()).filter((x) => x.statut === "enligne" && !x.mdp);
      const faux = l.filter((x) => x.lus.length !== 3 || x.lus[1] !== x.lieu || x.lus[2] !== x.prix || !x.une || x.deborde);
      cas(`${site} : trois lignes par bien, titre, commune, prix`, l.length > 20 && !faux.length, `${faux.length} sur ${l.length} : ${JSON.stringify(faux[0]?.lus)}`);
      cas(`${site} : le texte ne dépasse presque pas la photo`, l.every((x) => x.haut <= x.photo + 32), `${Math.max(...l.map((x) => x.haut))} px pour une photo de ${l[0]?.photo}`);
    }
    await page.evaluate(() => A["aller-site"]("geneve"));
    const premier = (await lignes()).find((x) => /^Collonges Bellerive/.test(x.titre));
    cas("la commune ne se répète pas en tête du titre", !!premier && /^Villa familiale/.test(premier.lus[0]), JSON.stringify(premier?.lus));
    await page.waitForTimeout(700);
    await capture(page, "portefeuille-iphone");
    // Un bien masqué ou privé le dit encore, et le mot de passe reste sous le prix (Greg, 22.11.2026).
    await page.evaluate(() => { const [a, b] = BIENS.filter((x) => x.site === "geneve" && x.statut === "enligne"); a.statut = "masquee"; b.statut = "privee"; b.motDePasse = "Leman-1234"; S.statut = ""; rendre(); });
    const etats = await page.evaluate(() => [...document.querySelectorAll(".liste-ligne")].filter((l) => bienDe(l.dataset.v).statut !== "enligne").map((l) => l.innerText));
    cas("un bien privé garde son état et son mot de passe", etats.some((t) => /Privée/.test(t) && /Leman-1234/.test(t)), JSON.stringify(etats));
    await page.evaluate(() => [...document.querySelectorAll(".liste-ligne")].find((l) => bienDe(l.dataset.v).statut === "privee").scrollIntoView({ block: "center" }));
    await page.waitForTimeout(700);
    await capture(page, "portefeuille-iphone-etats");
  });
  await partie("Portefeuille, grand écran", {}, async (page) => {
    for (const [nom, width, height] of [["iPad", 820, 1180], ["ordinateur", 1440, 900]]) {
      await page.setViewportSize({ width, height });
      const l = await page.evaluate(() => { const e = document.querySelector(".liste-ligne"), b = bienDe(e.dataset.v), t = e.innerText.replace(/\s+/g, " "); return { titre: t.includes(b.titre.replace(/\s+/g, " ")), ref: t.includes("réf. " + b.ref), etat: t.includes("En ligne"), t }; });
      cas(`${nom} : le titre entier, la référence et « En ligne » restent`, l.titre && l.ref && l.etat, l.t);
    }
  });

  await partie("iPhone", { telephone: true }, async (page) => {
    // L'encoche d'un iPhone : 59 px en haut, comme à l'ouverture depuis l'écran d'accueil.
    const cdp = await page.context().newCDPSession(page);
    await cdp.send("Emulation.setSafeAreaInsetsOverride", { insets: { top: 59, topMax: 59, bottom: 34, bottomMax: 34 } });
    cas("l'encoche est simulée", await page.evaluate(() => { const d = document.createElement("div"); d.style.cssText = "position:fixed;height:env(safe-area-inset-top)"; document.body.append(d); const h = d.offsetHeight; d.remove(); return h === 59; }));
    const premier = () => page.evaluate(() => Math.min(...[...document.querySelectorAll("#vue h1, #vue button, #vue input, #vue .choix-groupe, .n-tel h1, .n-tel button")].filter((e) => e.offsetParent && e.getBoundingClientRect().height > 0 && getComputedStyle(e).visibility !== "hidden").map((e) => e.getBoundingClientRect().top)));
    const ecrans = { Match: () => A.aller("match"), "Accès": () => A.aller("acces"), Clients: () => { S.ouverte = null; A.aller("recherches"); }, Partenaires: () => A.aller("partenaires"),
      "un partenaire": () => A["pt-ouvrir"](PARTENAIRES[0].id), Envois: () => { S.partenaires.ouvert = null; A.aller("envois"); }, "Fiches PDF": () => A.aller("fiches"), Notes: () => A.aller("notes") };
    for (const [nom, aller] of Object.entries(ecrans)) {
      await page.evaluate(`(${aller})()`);
      await page.waitForTimeout(150);
      const h = await premier();
      await capture(page, "iphone-" + nom.normalize("NFD").replace(/[^a-zA-Z]+/g, "-").toLowerCase());
      cas(`${nom} : le haut de la page sous l'encoche`, h >= 59 && h <= 59 + 40, String(h));
    }
    await page.evaluate((id) => { A.aller("recherches"); A["c-ouvrir"](id); }, idClient);
    const hc = await premier();
    await capture(page, "iphone-client");
    cas("un client : le haut de la page sous l'encoche", hc >= 59 && hc <= 59 + 40, String(hc));
    await page.evaluate(() => toast("Bien archivé. Il n’est plus sur les sites et reste dans « Archivés ».", { libelle: "Annuler", faire: () => {} }));
    await page.waitForTimeout(700);
    await capture(page, "iphone-archive-annuler");
    cas("le message d'archivage et son bouton tiennent dans l'écran", await messageTient(page));
    await page.evaluate(() => A.aller("fiches"));
    cas("Fiches PDF : le rond + à droite de la recherche, 44 px, dans l'écran", await page.evaluate(() => { const b = document.querySelector(".fp-nouveau").getBoundingClientRect(), q = document.querySelector(".fp-q").getBoundingClientRect();
      return Math.round(b.width) === 44 && Math.round(b.height) === 44 && b.left >= q.right + 8 && b.right <= innerWidth - 15 && Math.abs((b.top + b.bottom) / 2 - (q.top + q.bottom) / 2) < 1; }));
    const lignes = await page.evaluate(() => [...document.querySelectorAll(".fp-lb")].map((l) => { const t = l.querySelector(".fp-lb-t"), h = parseFloat(getComputedStyle(t).lineHeight);
      return { titre: t.textContent, commune: l.querySelector(".fp-lb-s").innerText.trim(), une: t.getBoundingClientRect().height < h * 1.5, ref: [...l.querySelectorAll(".fp-lb-ref")].some((r) => r.offsetParent), jumelle: !!l.closest(".fp-lb-jumelle") }; }));
    cas("Fiches PDF : le titre sur une ligne, la commune dessous, la référence seulement entre deux titres pareils", lignes.length > 5 && lignes.every((l) => l.une && l.ref === l.jumelle && (l.jumelle || !/\n/.test(l.commune))), JSON.stringify(lignes.slice(0, 3)));
    const repetee = lignes.filter((l) => plat(l.titre).startsWith(plat(l.commune).slice(0, 6)) && l.commune);
    cas("Fiches PDF : la commune ne se répète pas en tête du titre", !repetee.length, JSON.stringify(repetee));
    await page.evaluate(() => { const q = document.querySelector("#fp-q"); q.value = "22FH-PN7U"; q.dispatchEvent(new Event("input", { bubbles: true })); });
    cas("Fiches PDF : la recherche trouve toujours une référence", await page.locator(".fp-lb").count() === 1);
  });

  // Le bouton d'Alix flotte en haut à droite : aucun écran ne met un bouton, un champ ou un titre dessous.
  await panneau(true);
  for (const [nom, options] of [["Alix sur iPhone", { telephone: true }], ["Alix sur iPad", { telephone: true, largeur: 820, hauteur: 1180 }], ["Alix sur ordinateur", {}], ["Alix sur un petit ordinateur", { largeur: 1100, hauteur: 760 }]]) await partie(nom, options, async (page) => {
    await page.locator("#ax-bouton").waitFor({ timeout: 8000 });
    const dessous = () => page.evaluate(() => { const b = document.getElementById("ax-bouton").getBoundingClientRect();
      return [...document.querySelectorAll("#plan button, #plan a, #plan input, #plan select, #plan textarea, #plan h1, #plan h2, #plan [data-a]")].filter((e) => { const r = e.getBoundingClientRect();
        if (!r.width || !r.height || getComputedStyle(e).visibility === "hidden" || (e.matches("[data-a]") && r.width > innerWidth * .7)) return false;
        const t = /^H\d$/.test(e.tagName) ? (() => { const g = document.createRange(); g.selectNodeContents(e); return g.getBoundingClientRect(); })() : r;
        return t.left < b.right + 8 && t.right > b.left - 8 && t.top < b.bottom + 4 && t.bottom > b.top - 4; }).map((e) => (e.id ? "#" + e.id : e.className || e.tagName) + " « " + (e.getAttribute("aria-label") || e.textContent).trim().slice(0, 30) + " »"); });
    // Les captures avec une vraie photo : les essais n'en servent pas.
    if (CAPTURES) { const jpg = fs.readFileSync(path.join(SITE, "images", "champel-location-05.jpg")); await page.route("**/*", (r) => (r.request().resourceType() === "image" && !/\.svg|equipe/.test(r.request().url()) ? r.fulfill({ contentType: "image/jpeg", body: jpg }) : r.continue())); }
    const vues = await page.evaluate(() => [...new Set([...document.querySelectorAll('#nav [data-a="aller"], #bas [data-a="aller"]')].map((b) => b.dataset.v))]);
    const ecrans = [...vues.map((v) => [v, (v) => { S.ouverte = null; S.partenaires.ouvert = null; A.aller(v); }, v]),
      ["un client", (id) => { A.aller("recherches"); A["c-ouvrir"](id); }, idClient], ["un partenaire", () => { A.aller("partenaires"); A["pt-ouvrir"](PARTENAIRES[0].id); }],
      ["une personne des accès", async () => { A.aller("acces"); for (let i = 0; i < 80 && !ACCES.donnees; i++) await new Promise((r) => setTimeout(r, 50)); await API.personnes(); ACCES.donnees = { commun: {}, personnes: [{ id: "0123456789ab", nom: "Camille Rochat", identifiant: "camille", sites: ["geneve"], type: "permanent", echeance: null, etat: "active", connexions: 0, sept: 0, recentes: [], biens: null }] }; A["acces-ouvrir"]("0123456789ab"); }],
      ["un bien", () => A.ouvrir(BIENS.find((b) => b.titre && b.photos?.length).slug)], ["une fiche PDF", () => { A.aller("fiches"); document.querySelector(".fp-lb")?.click(); }],
      ["versions", () => A.aller("versions")], ["versions plus bas", () => { document.querySelector(".plan").scrollTop = 1300; }]];
    for (const [ecran, aller, v] of ecrans) {
      await page.evaluate(`(${aller})(${JSON.stringify(v)})`);
      await page.waitForTimeout(500);
      if (ecran === "une personne des accès") cas("la personne est bien ouverte", await page.locator(".ac-p-nom").count() === 1);
      const l = await dessous();
      await capture(page, nom.replace(/ /g, "-").toLowerCase() + "-" + ecran.replace(/ /g, "-"));
      cas(`${ecran} : rien sous le bouton d'Alix`, !l.length, l.join(" ; "));
      // Envois a son « + » de 44 px ; Accès écrit « Nouveau » (maquette du 19.12.2026), et la page d'une personne « Modifier ».
      if (["envois", "acces"].includes(ecran) && options.telephone && !options.largeur) cas(`${ecran} : « ${ecran === "acces" ? "Nouveau" : "+"} » à côté du bouton d'Alix, à la même hauteur`, await page.evaluate((carre) => { const a = document.getElementById("ax-bouton").getBoundingClientRect(), b = document.querySelector(".contacts-nouveau").getBoundingClientRect();
        return Math.abs(a.top - b.top) < 1.5 && Math.abs(a.height - b.height) < 1 && (!carre || Math.round(b.width) === 44) && a.left - b.right >= 8 && a.left - b.right <= 16; }, ecran === "envois"));
      if (ecran === "versions") cas("versions : rien ne déborde, et chaque jour s'ouvre au doigt", await page.evaluate(() => { const p = document.querySelector(".plan");
        return p.scrollWidth <= p.clientWidth + 1 && [...document.querySelectorAll(".vs-tete button, .vs-filtres button")].every((b) => b.getBoundingClientRect().height >= (innerWidth < 1100 && b.closest(".vs-tete") || innerWidth < 768 ? 44 : 24)); }));
      if (ecran === "une fiche PDF") cas("une fiche PDF : la tête tient dans l'écran", await page.evaluate(() => { const t = document.querySelector(".fp-tete, .fp-tel-tete"); return t.scrollWidth <= t.clientWidth + 1; }));
    }
  });
} catch (e) {
  console.error(e);
  echecs.push("parcours interrompu");
} finally {
  await navigateur.close();
  serveur.close();
}
console.log(`\n${reussis} réussis, ${echecs.length} en échec`);
if (echecs.length) { console.log(echecs.map((e) => "  " + e).join("\n")); process.exit(1); }
process.exit(0);
