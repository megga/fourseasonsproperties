// Envoyer un bien au client depuis Match (module envoi-match), dans un vrai navigateur (Playwright, Chromium) : le vrai
// worker sert la gestion avec la fausse API GitHub, les faux R2 et D1 des essais, et un socle simulé : aucun message ne
// part. La ligne d'un client, la feuille, chaque état et chaque refus, le clavier, la relecture des états, « Modifier le
// contact », puis le module fermé au compte. Sur ordinateur et sur l'iPhone, en clair et en Graphite, le bouton d'Alix
// affiché. Noms et numéros fictifs. Avec CAPTURES=<dossier>, les captures de chaque écran y sont écrites.
//
// Usage : node tests/gestion-envoi-match-navigateur.test.mjs   (il faut Chromium : npx playwright install chromium)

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
const { composer, lireClient } = await import(pathToFileURL(path.join(RACINE, "scripts", "site-config.mjs")));
const { base } = await import(pathToFileURL(path.join(SITE, "gestion", "recherches-d1.mjs")));

let reussis = 0;
const echecs = [];
function cas(nom, ok, detail = "") {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}${ok || detail === "" ? "" : ` (${typeof detail === "string" ? detail : JSON.stringify(detail)})`}`);
}

const HOTE = "https://gestion.fourseasonsproperties.ch", SOCLE = "https://porte.socle.test";
const MDP = "mot-de-passe-de-match", ADMIN = "admin@match.test", GREG = "gregory-lyonnet", CLE_ALIX = "k".repeat(40);
const github = fauxGithub(RACINE);
fauxGemini();

// ── Les biens et les clients d'essai ── Hermance et Jussy n'ont aucun autre bien : leurs paires sont celles d'ici.
const donnees = github.donnees();
const modele = donnees.annonces.find((a) => a.courtier === GREG && a.photos.length > 2 && !a.prive);
const bien = (slug, localite, champs = {}) => ({ ...structuredClone(modele), slug, titre: "Villa contemporaine", localite, localite_slug: localite.toLowerCase(),
  adresse: `Chemin Fictif 12, 1200 ${localite}`, prix: "CHF 6’800’000.-", transaction: "vente", reference: "ESSAI-" + slug.toUpperCase(), ...champs });
donnees.annonces.push(bien("essai-hermance", "Hermance"), bien("essai-jussy", "Jussy", { titre: "Propriété au bord du bois" }));
github.poser("config/myproperties-objets.json", JSON.stringify(donnees, null, 2) + "\n");

const D1 = await fauxD1(), db = D1.sqlite;
await base({ RECHERCHES: D1 }, async () => []);
const jour = (n = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(Date.now() + n * 864e5));
const CLIENTS = {
  marc: ["Marc", "Dupont", "+41 79 000 11 11", true], anne: ["Anne", "Roux", "", false],
  marie: ["Marie-Charlotte", "de Montmollin-Vuilleumier", "079 000 22 22", false], paul: ["Paul", "Martin", "+33 6 00 00 00 00", true],
  helene: ["Hélène", "Court", "06 00 00 00 00", true], luc: ["Luc", "Relais", "+41 79 000 55 55", false, 0],
};
const ID = Object.fromEntries(Object.keys(CLIENTS).map((k, i) => [k, "r00000000b" + i]));
const poserClient = db.prepare(`INSERT OR REPLACE INTO recherches (id, courtier, cree, modifie, prenom, nom, statut, telephone, accord_whatsapp, contact_direct, vente_location, types, budget_max, communes)
  VALUES (?, '${GREG}', ?, ?, ?, ?, 'active', ?, ?, ?, 'vente', '["villa"]', 8000000, ?)`);
// Chaque état du tableau : un client de Jussy par ligne. motif, reponse ; puis ce que l'écran en montre.
const DU_JOUR = "Remis le " + new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", day: "numeric", month: "long" }).format(new Date()).replace(/^1 /, "1er ");
const DEUX = "Déjà envoyé,Envoyer,Écarter";
const ETATS = [
  ["en_route", null, null, "En route", "", ""], ["envoye", null, null, "Envoyé", "", ""], ["remis", null, null, DU_JOUR, "", ""],
  ["remis", null, "fiche", "Fiche envoyée", "", ""], ["remis", null, "non", "Pas pour moi", "", "neutre"],
  ["refuse", "numero", null, "Refusé par WhatsApp", DEUX, "echec", { champ: "Refusé par WhatsApp", focus: "em-tel", wa: true }],
  ["refuse", "meta", null, "Refusé par WhatsApp", DEUX, "echec", { champ: "", focus: "f-titre", wa: true }],
  ["echec", "numero", null, "Numéro non valide", DEUX, "echec", { champ: "Numéro non valide", focus: "em-tel", wa: false }],
  ["echec", "plafond", null, "Plafond du jour atteint", DEUX, "echec", { champ: "", focus: "f-titre", wa: true, ferme: true }],
  ["echec", "bloque", null, "Numéro bloqué", DEUX, "echec", { champ: "Numéro bloqué", focus: "em-tel", wa: false }],
  ["echec", "fiche", null, "Pas parti", DEUX, "echec", { champ: "", focus: "f-titre", wa: true }],
  ["echec", "modele", null, "Pas parti", DEUX, "echec", { champ: "", focus: "f-titre", wa: true }],
  ["echec", "meta", null, "Pas parti", DEUX, "echec", { champ: "", focus: "f-titre", wa: true }],
  ["echec", "bien", null, "Pas parti", "Déjà envoyé,Écarter", "echec"],
  ["incertain", null, null, "Sans réponse", "Envoyer", "neutre", { champ: "", focus: "f-titre", wa: false, fixe: true }],
];
const idEtat = (i) => "r00000000c" + i.toString(16);
const poserEnvoi = (recherche, slug, etat, motif = null, reponse = null, numero = "41790001111", quand = new Date().toISOString()) => {
  const cle = (recherche + slug).split("").map((c) => c.charCodeAt(0).toString(16)).join("").slice(0, 20) + String(Math.random()).slice(2, 14);
  db.prepare("INSERT INTO envois_whatsapp (cle, recherche, slug, courtier, etat, motif, reponse, quand, maj, numero, accord) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-12-01')")
    .run(cle.padEnd(32, "0").slice(0, 32), recherche, slug, GREG, etat, motif, reponse, quand, quand, numero);
};
/** Tout remettre au départ : les clients tels qu'écrits plus haut, aucun envoi. */
function remettre() {
  for (const t of ["envois_whatsapp", "envois"]) db.exec(`DELETE FROM ${t}`);
  db.exec("UPDATE correspondances SET ecartee = NULL");
  for (const [k, [prenom, nom, tel, accord, direct = null]] of Object.entries(CLIENTS)) poserClient.run(ID[k], "2026-12-01T08:00:00Z", "2026-12-01T08:00:00Z", prenom, nom, tel, accord ? "2026-12-01" : null, direct, '["Hermance"]');
}
remettre();
ETATS.forEach((_, i) => poserClient.run(idEtat(i), "2026-12-01T08:00:00Z", "2026-12-01T08:00:00Z", "Client", "Numéro" + String.fromCharCode(65 + i), "+41 79 100 11 " + String(i + 10), "2026-12-01", null, '["Jussy"]'));
const poserEtats = () => ETATS.forEach(([etat, motif, reponse], i) => poserEnvoi(idEtat(i), "essai-jussy", etat, motif, reponse, "4179100" + "11" + String(i + 10)));

// ── Le socle simulé ── chaque appel est noté, `repondre` décide ; rien d'autre ne sort.
const git = globalThis.fetch, appels = [];
const passe = () => ({ etat: "en_route", motif: null });
let repondre = passe;
globalThis.fetch = async (url, init = {}) => {
  const u = String(url);
  if (u === SOCLE + "/site/four-seasons-properties/match") {
    const corps = JSON.parse(init.body);
    appels.push(corps);
    const r = await repondre(corps);
    return r instanceof Response ? r : new Response(JSON.stringify(r), { status: 200, headers: { "content-type": "application/json" } });
  }
  if (u.startsWith(SOCLE + "/")) return new Response("{}", { status: 202, headers: { "content-type": "application/json" } });
  return git(url, init);
};

// ── Le vrai worker ──
const client = lireClient("fourseasons");
const copie = siteDeTest(SITE);
process.on("exit", () => fs.rmSync(copie, { recursive: true, force: true }));
{
  const { CLIENT, SITE: GENEVE } = composer(client, "geneve");
  fs.writeFileSync(path.join(copie, "site.mjs"), `export const CLIENT = ${JSON.stringify(CLIENT)};\nexport const SITE = ${JSON.stringify(GENEVE)};\n`);
}
const worker = (await import(pathToFileURL(path.join(copie, "_worker.js")))).default;
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };
const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: GREG, email: ADMIN, role: "admin", hash: await fabriquerHash(MDP) }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30), PHOTOS: fauxR2(), RECHERCHES: D1,
  ACCES_SECRET: "a".repeat(40), COMPTEURS: await fauxD1(), GESTION_ALIX_CLE: CLE_ALIX, GESTION_ALIX_COMPTES: ADMIN, GESTION_PANNEAU_CLE: "p".repeat(40),
  SOCLE_URL: SOCLE, SOCLE_SITE_CLE: "c".repeat(40),
  ASSETS: {
    fetch(requete) {
      let p = decodeURIComponent(new URL(requete.url).pathname);
      if (p.endsWith("/")) p += "index.html";
      if (p === "/gestion/client.json") return new Response(JSON.stringify({ modules: client.modules }, null, 2) + "\n", { headers: { "content-type": TYPES[".json"] } });
      const f = path.join(SITE, p);
      if (!f.startsWith(SITE) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) return new Response("absent", { status: 404 });
      const corps = p === "/gestion/index.html" ? indexAvecModules(fs.readFileSync(f, "utf8"), client.modules) : fs.readFileSync(f);
      return new Response(corps, { headers: { "content-type": TYPES[path.extname(f)] || "application/octet-stream", "cache-control": "no-store" } });
    },
  },
};
const ouvrirA = (liste, comptes) => env.PHOTOS.put(`acces/${liste}-comptes.json`, JSON.stringify({ comptes }));
for (const l of ["alix-panneau", "envois", "envoi-match"]) await ouvrirA(l, [GREG]);
const CTX = { waitUntil: (p) => { Promise.resolve(p).catch(() => {}); }, passThroughOnException() {} };
const serveur = http.createServer(async (req, res) => {
  const morceaux = [];
  for await (const m of req) morceaux.push(m);
  const entetes = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (k !== "host") entetes.set(k, Array.isArray(v) ? v.join(", ") : v);
  if (entetes.has("origin")) entetes.set("origin", HOTE);
  const r = await worker.fetch(new Request(HOTE + req.url, { method: req.method, headers: entetes,
    body: ["GET", "HEAD"].includes(req.method) ? undefined : Buffer.concat(morceaux), duplex: "half" }), env, CTX);
  const sortie = {};
  r.headers.forEach((v, k) => { sortie[k] = k === "set-cookie" ? v.replace(/;\s*Secure/i, "") : k === "location" ? v.replace(HOTE, "") : v; });
  delete sortie["content-encoding"];
  res.writeHead(r.status, sortie);
  res.end(Buffer.from(await r.arrayBuffer()));
});
await new Promise((ok) => serveur.listen(0, "127.0.0.1", ok));
const ADRESSE = `http://127.0.0.1:${serveur.address().port}`;
/** Un état poussé par le socle sur le dernier envoi d'une paire. */
async function pousser(recherche, etat, { motif = null, reponse = null } = {}) {
  const { cle } = db.prepare("SELECT cle FROM envois_whatsapp WHERE recherche = ? ORDER BY rowid DESC LIMIT 1").get(recherche);
  const r = await worker.fetch(new Request(HOTE + "/api/gestion/clients/correspondances/envoi/etat", { method: "POST",
    headers: { authorization: `Bearer ${CLE_ALIX}`, "x-gestion-compte": ADMIN, "content-type": "application/json" }, body: JSON.stringify({ cle, etat, motif, reponse }) }), env, CTX);
  if (r.status !== 200) throw new Error("état refusé : " + await r.text());
}

const CAPTURES = process.env.CAPTURES;
if (CAPTURES) fs.mkdirSync(CAPTURES, { recursive: true });
const navigateur = await chromium.launch();
const TEL = { width: 390, height: 844 }, ORDI = { width: 1440, height: 900 };
async function entrer(viewport, { sombre = false } = {}) {
  const telephone = viewport.width < 768;
  const ctx = await navigateur.newContext({ viewport, reducedMotion: "reduce", locale: "fr-CH", ...(telephone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  const page = await ctx.newPage(), erreurs = [], sorties = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  // Rien ne sort : une page de WhatsApp qui s'ouvrirait est notée, puis vide.
  await ctx.route((u) => !u.href.startsWith(ADRESSE), (r) => { sorties.push(r.request().url()); return r.fulfill({ status: 200, contentType: "text/html", body: "" }); });
  await page.addInitScript((s) => { try { localStorage.setItem("fsp-nouveautes-vues", "1"); if (s) localStorage.setItem("fsp-apparence", JSON.stringify({ mode: "sombre", teinte: "bleu" })); } catch {} }, sombre);
  await page.goto(ADRESSE + "/gestion/connexion");
  await page.fill('input[name="email"]', ADMIN);
  await page.fill('input[name="pass"]', MDP);
  await Promise.all([page.waitForURL(/\/gestion\/$/), page.locator('#formulaire [type="submit"]').click()]);
  return { page, ctx, erreurs, sorties };
}
/** La gestion rechargée, Match ouvert sur ce bien. */
async function match(page, slug = "essai-hermance", bouton = true) {
  await page.goto(ADRESSE + "/gestion/");
  await page.waitForFunction((b) => typeof S !== "undefined" && S.pret && S.carnets && (!b || document.getElementById("ax-bouton")), bouton);
  await page.evaluate((s) => { A.aller("match"); A["m-bien"](s); }, slug);
  await page.waitForFunction((s) => document.querySelector(`.m-photo[data-v="${s}"]`) && document.querySelector(".m-client"), slug);
  await page.waitForTimeout(60);
}
const propre = (t) => String(t ?? "").replace(/[\s\u00a0\u202f]+/g, " ").trim();
const ligne = (page, id) => page.evaluate((i) => {
  const l = document.querySelector(`.m-client:has([data-v="${i}"])`); if (!l) return null;
  const e = l.querySelector(".em-etat"), net = (t) => (t || "").replace(/[\s\u00a0]+/g, " ").trim();
  return { etat: net(e?.textContent), ton: e ? [...e.classList].filter((c) => c !== "em-etat").join().replace("em-", "") : "", icone: !!e?.querySelector("svg"), sous: net(l.querySelector(".sous")?.textContent),
    gestes: [...l.querySelectorAll("button:not(.m-nom)")].map((b) => net(b.textContent) || b.title).join(), haut: Math.round(l.getBoundingClientRect().height) };
}, id);
const attendreEtat = (page, id, texte, delai = 8000) => page.waitForFunction(([i, t]) => {
  const e = document.querySelector(`.m-client:has([data-v="${i}"]) .em-etat`); return (e?.textContent || "").replace(/[\s\u00a0]+/g, " ").trim() === t; }, [id, texte], { timeout: delai }).then(() => true, () => false);
const envoyerA = (id, slug = "essai-hermance") => `[data-a="em-envoyer"][data-v="${id} ${slug}"]`;
const chargee = (page) => page.waitForFunction(() => document.querySelector(".em-fen .em-bulle p")?.textContent.includes("Bonjour") && !document.querySelector("#em-ok[aria-disabled]"), null, { timeout: 5000 }).then(() => true, () => false);
const apresLaGarde = (page) => page.waitForTimeout(520);
async function ouvrir(page, id, slug, attendre = true) {
  await page.click(envoyerA(id, slug));
  await page.waitForSelector(".em-fen");
  if (attendre) await chargee(page);
  await apresLaGarde(page);
}
const ferme = (page) => page.waitForFunction(() => document.querySelector("#voile").hidden, null, { timeout: 5000 }).then(() => true, () => false);
const feuille = (page) => page.evaluate(() => {
  const net = (t) => (t || "").replace(/[\s\u00a0]+/g, " ").trim(), q = (s) => document.querySelector("#voile " + s), t = q("#em-tel"), a = q("#em-accord");
  return !q(".em-fen") ? null : { titre: net(q("#f-titre").textContent), tel: t?.value, fixe: !!t?.readOnly, champ: net(q("#em-err-tel").textContent), accord: a ? (a.checked ? "coché" : "vide") : "absent",
    manque: net(q("#em-err-accord")?.textContent), message: net(q(".em-bulle p").textContent), wa: q(".em-wa")?.href || null, focus: document.activeElement?.id || document.activeElement?.tagName,
    inactif: q("#em-ok").getAttribute("aria-disabled") === "true", part: q("#em-ok").classList.contains("em-part"), rouge: t.getAttribute("aria-invalid") === "true" };
});
const focus = (page) => page.evaluate(() => { const e = document.activeElement; return (e.dataset?.a || e.id || e.tagName) + " " + (e.dataset?.v || ""); });
const bulle = (page) => page.evaluate(() => (document.querySelector("#toast").hidden ? "" : document.querySelector("#toast").textContent));
const place = (page, id) => page.evaluate((i) => [Math.round(document.querySelector("#plan").scrollTop), Math.round(document.querySelector(`.m-client:has([data-v="${i}"])`).getBoundingClientRect().top),
  [...document.querySelectorAll(".m-client .m-nom")].map((b) => b.dataset.v).join()], id);
const MESSAGE = "Bonjour Marc, un bien correspond à la recherche que vous avez confiée à Four Seasons Properties : Villa contemporaine, Hermance, 6 800 000 CHF. Touchez le bouton pour recevoir la fiche.";
/** Ce qui déborde, se coupe, passe sous le bouton d'Alix ou manque de place au doigt. */
const mesures = (page, doigt) => page.evaluate((d) => {
  const l = [], vus = (s) => [...document.querySelectorAll(s)].filter((e) => e.getClientRects().length), r = (e) => e.getBoundingClientRect(), nom = (e) => e.id || e.className + " " + e.textContent.trim().slice(0, 24);
  if (document.documentElement.scrollWidth > innerWidth) l.push("la page déborde");
  const dansFeuille = !document.querySelector("#voile").hidden, zone = dansFeuille ? "#voile " : ".m-clients ";
  for (const e of vus(`${zone}:is(.btn,.em-erreur,.em-etat,label,h2,p)`)) { const b = r(e); if (b.left < -0.5 || b.right > innerWidth + 0.5) l.push("hors de l'écran : " + nom(e)); if (!e.matches("label,p,h2") && e.scrollWidth > e.clientWidth + 1) l.push("coupé : " + nom(e)); }
  if (d) for (const e of vus(`${zone}:is(button:not(.m-nom),a.btn,label:has(.case))`)) if (r(e).height < 43.5) l.push(`cible de ${Math.round(r(e).height)} px : ${nom(e)}`);
  if (!dansFeuille) { const x = r(document.querySelector("#ax-bouton")); for (const e of vus(".m-client :is(button,.em-etat,.m-nom)")) { const b = r(e); if (b.left < x.right && b.right > x.left && b.top < x.bottom && b.bottom > x.top) l.push("sous le bouton d'Alix : " + nom(e)); } }
  return l;
}, doigt);

try {
  // La liste étroite d'un ordinateur (petite fenêtre, panneau d'Alix ouvert) et les longues listes de communes. La zone de la
  // croix dépasse de 13 px, vide, comme au téléphone ; à 1366 px avec Alix, il ne reste de place que pour les communes.
  console.log("Les largeurs");
  {
    remettre();
    db.prepare("UPDATE recherches SET communes = ? WHERE id = ?").run('["Hermance","Cologny","Vandœuvres","Collonge-Bellerive"]', ID.anne);
    const { page, ctx } = await entrer(ORDI);
    const vu = () => page.evaluate((id) => { const l = [...document.querySelectorAll(".m-client")], n = document.querySelector(`.m-nom[data-v="${id.marc}"]`), c = document.querySelector(`.m-client:has([data-v="${id.anne}"]) .em-crit`), b = c.getBoundingClientRect();
      return { nom: n.clientWidth >= n.scrollWidth, dehors: l.some((x) => [...x.querySelectorAll("button")].some((e) => e.getBoundingClientRect().right > x.getBoundingClientRect().right + 13.5)),
        crit: [...c.children].filter((x) => x.getBoundingClientRect().top < b.bottom - 1).map((x) => x.textContent.replace(/[,\u00a0]+/g, " ").trim()).join("/") }; }, ID);
    for (const [w, alix] of [[1100, false], [1180, false], [1280, false], [1440, false], [1366, true], [1440, true]]) {
      await page.setViewportSize({ width: w, height: 900 }); await match(page);
      if (alix) { await page.click("#ax-bouton"); await page.waitForTimeout(700); }
      const v = await vu();
      cas(`${w} px, Alix ${alix ? "ouverte" : "fermée"} : le nom entier, rien hors de la ligne, les communes lues`, v.nom && !v.dehors && /^Achat\/Hermance/.test(v.crit) && (w === 1366 || /\/villa/.test(v.crit)), v);
      if (CAPTURES) await page.screenshot({ path: path.join(CAPTURES, `ordinateur-${w}${alix ? "-alix" : ""}.png`) });
    }
    await ctx.close();
    const tel = await entrer(TEL);
    for (const w of [320, 390]) {
      await tel.page.setViewportSize({ width: w, height: 844 }); await match(tel.page);
      const v = await tel.page.evaluate((id) => { const c = document.querySelector(`.m-client:has([data-v="${id}"]) .em-crit`), b = c.getBoundingClientRect(); return [...c.children].filter((x) => x.getBoundingClientRect().top < b.bottom - 1).length; }, ID.anne);
      cas(`${w} px : quatre communes n'effacent pas le type`, v >= 3, v);
      if (CAPTURES) await tel.page.screenshot({ path: path.join(CAPTURES, `telephone-${w}-communes.png`) });
    }
    await tel.ctx.close();
  }

  // D'abord sans le module : la ligne de toujours, au caractère près.
  console.log("Module fermé au compte");
  {
    remettre(); poserEnvoi(ID.marc, "essai-hermance", "envoye");
    await ouvrirA("envoi-match", []);
    const appelees = [];
    const { page, ctx, erreurs } = await entrer(TEL);
    page.on("request", (r) => appelees.push(r.url()));
    await match(page);
    cas("ni script ni feuille, et ses fichiers sont introuvables", await page.evaluate(async () => !document.querySelector('[src="app/envoi-match.js"],[href="app/envoi-match.css"]') && !allume("envoi-match")
      && (await fetch("app/envoi-match.js")).status === 404 && (await fetch("app/envoi-match.css")).status === 404));
    const v = ID.anne + " essai-hermance";
    const HTML = '<div class="m-client"><span class="m-initiales" aria-hidden="true">AR</span><span class="m-client-texte"><span class="m-nom-ligne">'
      + `<button type="button" class="m-nom" data-a="voir-recherche" data-v="${ID.anne}">Anne Roux</button></span><span class="sous">Achat, Hermance, villa, jusqu’à CHF 8’000’000</span></span>`
      + `<button type="button" class="btn btn-blanc m-valider" data-a="m-valider" data-v="${v}">Valider</button>`
      + `<button type="button" class="m-ecarter" data-a="m-ecarter" data-v="${v}" aria-label="Écarter Anne Roux" title="Écarter"><svg></button></div>`;
    const vu = await page.evaluate((i) => document.querySelector(`.m-client:has([data-v="${i}"])`).outerHTML, ID.anne);
    cas("la ligne d'un client est celle d'aujourd'hui, « Valider » compris", vu.replace(/<svg.*?<\/svg>/gs, "<svg>").replace('<span class="m-neuf" aria-label="nouveau"></span>', "").replace(/>\s+</g, "><").trim() === HTML, vu);
    cas("l'envoi de Marc n'y paraît pas", await page.evaluate((i) => document.querySelector(`.m-client:has([data-v="${i}"]) .m-valider`)?.textContent === "Valider", ID.marc));
    cas("aucun appel de ses routes", !appelees.some((u) => /correspondances\/envoi/.test(u)));
    await page.click(`[data-a="m-valider"][data-v="${ID.anne} essai-hermance"]`);
    await page.waitForFunction(() => !document.querySelector("#toast").hidden);
    cas("« Validé », puis « Validé le »", await bulle(page) === "ValidéAnnuler" && await page.evaluate((i) => /^Validé le /.test(document.querySelector(`.m-client:has([data-v="${i}"]) .m-valide`)?.textContent), ID.anne));
    await page.evaluate((i) => A["recherche-form"](i), ID.marc);
    cas("« Modifier le contact » sans la case, « Téléphone » à sa place", await page.evaluate(() => !document.querySelector("#r-accord") && document.querySelector("#r-tel").offsetWidth < 200));
    if (CAPTURES) await page.screenshot({ path: path.join(CAPTURES, "telephone-clair-module-ferme-contact.png") });
    cas("aucune erreur dans la page", !erreurs.length, erreurs.join(" | "));
    await ctx.close();
    await ouvrirA("envoi-match", [GREG]);
  }

  for (const [nomEcran, viewport, doigt] of [["telephone", TEL, true], ["ordinateur", ORDI, false]]) {
    console.log(`La ligne et la feuille, ${nomEcran}`);
    remettre(); appels.length = 0; repondre = passe;
    const { page, ctx, erreurs, sorties } = await entrer(viewport);
    await match(page);

    // La ligne
    cas("la ligne : critères, « Déjà envoyé », « Envoyer », « Écarter »", await ligne(page, ID.marc).then((l) => l.gestes === DEUX && l.sous.startsWith("Achat, Hermance") && !l.etat), await ligne(page, ID.marc));
    cas("les boutons disent à qui aux lecteurs d'écran", await page.getAttribute(envoyerA(ID.marc), "aria-label") === "Envoyer à Marc Dupont" && await page.getAttribute(`[data-a="m-valider"][data-v="${ID.marc} essai-hermance"]`, "aria-label") === "Déjà envoyé : Marc Dupont");
    cas("« Contact direct : Non » : pas d'« Envoyer »", (await ligne(page, ID.luc)).gestes === "Déjà envoyé,Écarter");
    cas("rien ne déborde ni ne passe sous le bouton d'Alix", !(await mesures(page, doigt)).length, await mesures(page, doigt));
    cas("le point d'un client nouveau reste rond à côté d'un nom long", await page.evaluate(() => [...document.querySelectorAll(".m-client .m-neuf")].every((e) => e.offsetWidth === e.offsetHeight)));
    if (doigt) cas("deux lignes de texte par client, les noms longs coupés sur la leur", await page.evaluate(() => [...document.querySelectorAll(".m-client-texte")].every((t) => t.getBoundingClientRect().height <= 50)));

    // Tout est connu : A, deux gestes. Un double appui à l'ouverture n'envoie rien.
    const avant = await place(page, ID.anne);
    await page.evaluate((s) => { document.querySelector(s).click(); document.querySelector("#em-ok")?.click(); document.querySelector("#voile").click(); }, envoyerA(ID.marc));
    await chargee(page);
    await page.waitForTimeout(100);
    let f = await feuille(page);
    cas("tout est connu : le nom, le numéro dans le champ, pas de case, le message du serveur, le focus sur le titre", f && f.titre === "Marc Dupont" && f.tel === "+41 79 000 11 11" && f.accord === "absent" && f.message === MESSAGE && f.focus === "f-titre" && !f.champ && !f.wa, f);
    cas("un double appui à l'ouverture n'envoie rien et ne ferme rien", !!f && !appels.length);
    cas("le champ : tel, le contact du téléphone, « OK » au clavier", await page.evaluate(() => { const t = document.querySelector("#em-tel"); return t.type === "tel" && t.autocomplete === "tel" && t.enterKeyHint === "done"; }));
    cas("la feuille ne déborde pas", !(await mesures(page, doigt)).length, await mesures(page, doigt));
    if (doigt) cas("la feuille est posée au bas de l'écran", await page.evaluate(() => Math.abs(document.querySelector(".em-fen").getBoundingClientRect().bottom - innerHeight) < 1));
    else cas("480 px de large", await page.evaluate(() => Math.round(document.querySelector(".em-fen").getBoundingClientRect().width) === 480));
    await apresLaGarde(page);

    // Tab reste dans la feuille, dans les deux sens.
    const tour = [];
    for (let i = 0; i < 5; i++) { await page.keyboard.press("Tab"); tour.push(await page.evaluate(() => !!document.activeElement.closest(".em-fen"))); }
    for (let i = 0; i < 5; i++) { await page.keyboard.press("Shift+Tab"); tour.push(await page.evaluate(() => !!document.activeElement.closest(".em-fen"))); }
    cas("Tab reste dans la feuille", tour.every(Boolean), tour);
    // Échap, à côté, Annuler : le focus revient au bouton, la saisie se retrouve.
    await page.fill("#em-tel", "078 000 99 99");
    await page.keyboard.press("Escape");
    cas("Échap ferme et rend le focus à « Envoyer »", await ferme(page) && await focus(page) === `em-envoyer ${ID.marc} essai-hermance`, await focus(page));
    await ouvrir(page, ID.marc);
    cas("la saisie abandonnée se retrouve", (await feuille(page)).tel === "+41 78 000 99 99", await feuille(page));
    await page.fill("#em-tel", "+41 79 000 11 11");
    await page.mouse.click(5, 5);
    cas("un appui à côté ferme", await ferme(page));
    await ouvrir(page, ID.marc);
    await page.click('.em-fen [data-a="annuler-fen"]');
    cas("« Annuler » ferme et rend le focus", await ferme(page) && await focus(page) === `em-envoyer ${ID.marc} essai-hermance`);
    cas("rien dans le stockage du navigateur", !/79 000|78 000|Dupont/.test(await page.evaluate(() => JSON.stringify(localStorage) + JSON.stringify(sessionStorage))));

    // Le message part, une seule fois ; la page ne bouge pas.
    let lacher; const attente = new Promise((ok) => { lacher = ok; });
    repondre = () => attente.then(passe);
    await ouvrir(page, ID.marc);
    const large = await page.evaluate(() => document.querySelector("#em-ok").offsetWidth);
    await page.evaluate(() => { const b = document.querySelector("#em-ok"); b.click(); b.click(); });
    await page.waitForTimeout(150);
    f = await feuille(page);
    cas("pendant l'envoi : la roue, la même largeur, rien ne ferme la feuille", f?.part && await page.evaluate(() => document.querySelector("#em-ok").offsetWidth) === large && await page.getAttribute("#em-ok", "aria-busy") === "true"
      && (await page.keyboard.press("Escape"), !!(await feuille(page))));
    if (CAPTURES) await page.screenshot({ path: path.join(CAPTURES, `${nomEcran}-clair-envoi-en-cours.png`) });
    lacher();
    cas("la feuille se ferme, la ligne dit « En route », sans bouton", await ferme(page) && await attendreEtat(page, ID.marc, "En route") && (await ligne(page, ID.marc)).gestes === "", await ligne(page, ID.marc));
    cas("un seul message est parti, avec le texte lu et le numéro international", appels.length === 1 && propre(appels[0].texte) === MESSAGE && appels[0].numero === "+41790001111", appels);
    cas("le focus va au nom du client, l'état est dit", await focus(page) === `voir-recherche ${ID.marc}` && await page.textContent(".em-annonce") === "Marc Dupont, En route", await focus(page));
    await page.waitForTimeout(900);
    cas("la page n'a pas bougé, l'ordre des clients non plus", JSON.stringify(await place(page, ID.anne)).split(",").slice(2).join() === JSON.stringify(avant).split(",").slice(2).join() && (await place(page, ID.anne))[0] === avant[0], [avant, await place(page, ID.anne)]);
    cas("« Déjà envoyé » n'agit pas sur un message en route", await page.evaluate((v) => { A["m-valider"](v); return new Promise((ok) => setTimeout(() => ok(!enCours && document.querySelector("#toast").hidden), 200)); }, ID.marc + " essai-hermance"));

    // Les états arrivent seuls, sans voler le focus ni la page.
    await page.focus(envoyerA(ID.paul));
    await pousser(ID.marc, "envoye");
    cas("la relecture : « Envoyé »", await attendreEtat(page, ID.marc, "Envoyé"));
    cas("le focus reste où il était", await focus(page) === `em-envoyer ${ID.paul} essai-hermance`, await focus(page));
    // La feuille ouverte n'est pas redessinée.
    repondre = passe;
    await ouvrir(page, ID.anne);
    cas("numéro absent : champ vide, case vide, le focus dans le champ", await feuille(page).then((x) => x.tel === "" && x.accord === "vide" && x.focus === "em-tel" && !x.champ), await feuille(page));
    await page.keyboard.type("079 000 1");
    await page.evaluate(() => { window.__feuille = document.querySelector(".em-fen"); });
    await pousser(ID.marc, "remis");
    cas("un état arrive derrière la feuille ouverte", await attendreEtat(page, ID.marc, DU_JOUR));
    cas("…qui n'est ni redessinée ni privée du focus", await page.evaluate(() => window.__feuille === document.querySelector(".em-fen") && document.activeElement.id === "em-tel" && document.querySelector("#em-tel").value === "079 000 1"));

    // Ce qui manque : le numéro d'abord, puis l'accord ; une erreur à la fois ; rien ne descend.
    const hauts = () => page.evaluate(() => [...document.querySelectorAll(".em-fen :is(#em-tel,.em-accord,.em-fond,.pied)")].map((e) => Math.round(e.getBoundingClientRect().top)).join());
    const repos = await hauts();
    await page.fill("#em-tel", "");
    const essayer = async (valeur) => { await page.fill("#em-tel", valeur); await page.click("#em-ok"); await page.waitForTimeout(120); return feuille(page); };
    f = await essayer("");
    cas("champ vide : « Numéro manquant », le focus au champ, rien de l'accord", f.champ === "Numéro manquant" && f.rouge && f.focus === "em-tel" && !f.manque, f);
    cas("…rien ne descend", await hauts() === repos, [repos, await hauts()]);
    cas("un seul cadre, rouge", await page.evaluate(() => { const s = getComputedStyle(document.querySelector("#em-tel")), r = getComputedStyle(document.querySelector("#em-err-tel")).color; return s.outlineStyle === "solid" && s.outlineColor === r && s.borderTopColor === "rgba(0, 0, 0, 0)"; }));
    await page.keyboard.type("0");
    cas("l'erreur s'efface dès que le courtier retape", await feuille(page).then((x) => !x.champ && !x.rouge));
    for (const [v, t] of [["079 000 11", "Numéro non valide"], ["079 000 11 11 / 078 000 11 11", "Numéro non valide"], ["06 00 00 00 00", "Indicatif manquant"], ["022 000 11 11", "Indicatif manquant"], ["07 81 00 11 11", "Indicatif manquant"]]) {
      f = await essayer(v);
      cas(`${v} : « ${t} »`, f.champ === t && f.focus === "em-tel" && f.tel === v, f);
    }
    const partis = appels.length;
    f = await essayer("+41 79 000 11 11");
    cas("l'accord manquant, sous sa case, le focus dessus", f.manque === "Accord manquant" && f.focus === "em-accord" && !f.champ, f);
    cas("…rien ne descend non plus", await hauts() === repos, [repos, await hauts()]);
    cas("rien n'est parti", appels.length === partis);
    if (doigt) cas("…rien ne déborde", !(await mesures(page, doigt)).length, await mesures(page, doigt));
    await page.check("#em-accord");
    cas("cochée, l'erreur s'efface", !(await feuille(page)).manque);
    await page.click("#em-ok");
    cas("le numéro d'un autre contact : son nom, la feuille reste ouverte", await page.waitForFunction(() => document.querySelector("#em-err-tel")?.textContent === "Numéro de Marc Dupont", null, { timeout: 3000 }).then(() => true, () => false)
      && await feuille(page).then((x) => x.focus === "em-tel" && x.accord === "coché" && !x.part), await feuille(page));
    await page.uncheck("#em-accord"); await page.click("#em-ok"); await page.waitForTimeout(100);
    cas("…le même numéro : son erreur reste, l'accord ne la remplace pas", await feuille(page).then((x) => x.champ === "Numéro de Marc Dupont" && !x.manque && x.focus === "em-tel"), await feuille(page));
    await page.check("#em-accord");
    // Le champ quitté, le numéro se met en forme. « OK » du clavier aussi, et n'envoie rien.
    await page.fill("#em-tel", "0790004444");
    await page.focus("#f-titre");
    cas("le numéro se met en forme en quittant le champ", (await feuille(page)).tel === "+41 79 000 44 44");
    for (const [v, t] of [["+41 (0)79 000 44 44", "+41 79 000 44 44"], ["0033600000001", "+33 6 00 00 00 01"], ["+971 050 000 1111", "+971 50 000 1111"], ["\u202a0041 79 000 44 44\u202c", "+41 79 000 44 44"]]) {
      await page.fill("#em-tel", v); await page.focus("#em-tel"); await page.keyboard.press("Enter");
      cas(`Entrée met en forme ${propre(v)} et n'envoie rien`, await feuille(page).then((x) => x.tel === t && x.focus !== "em-tel" && !x.part) && appels.length === partis, await feuille(page));
    }
    // Les refus du socle sur le numéro.
    for (const [motif, t, tel] of [["equipe", "Votre numéro", "+41 79 000 44 40"], ["partenaire", "Numéro d’un partenaire", "+41 79 000 44 41"]]) {
      repondre = () => ({ etat: "echec", motif });
      await page.fill("#em-tel", tel); await page.click("#em-ok");
      cas(`refus « ${t} » : la feuille reste ouverte, rien sur la ligne`, await page.waitForFunction((x) => document.querySelector("#em-err-tel")?.textContent === x, t, { timeout: 3000 }).then(() => true, () => false)
        && (await feuille(page)).focus === "em-tel" && !(await ligne(page, ID.anne)).etat, await feuille(page));
    }
    // Le refus d'un numéro par WhatsApp, puis la correction.
    repondre = passe;
    const justeAvant = await place(page, ID.anne);
    await page.fill("#em-tel", "+41 79 000 44 44"); await page.click("#em-ok");
    cas("deux envois de suite : le second client part à son tour", await ferme(page) && await attendreEtat(page, ID.anne, "En route"));
    cas("…sans que la page bouge", JSON.stringify(await place(page, ID.anne)) === JSON.stringify(justeAvant) && justeAvant[2] === avant[2], [justeAvant, await place(page, ID.anne)]);
    await pousser(ID.anne, "refuse", { motif: "numero" });
    cas("refusé : l'état en rouge, les deux boutons et la croix reviennent", await attendreEtat(page, ID.anne, "Refusé par WhatsApp") && await ligne(page, ID.anne).then((l) => l.gestes === DEUX && l.ton === "echec"));
    await ouvrir(page, ID.anne);
    f = await feuille(page);
    cas("la feuille : le numéro essayé, la raison au bout du libellé, le focus au champ, plus de case", f.tel === "+41 79 000 44 44" && f.champ === "Refusé par WhatsApp" && f.focus === "em-tel" && f.accord === "absent" && f.wa, f);
    const n = appels.length;
    await page.click("#em-ok"); await page.waitForTimeout(200);
    cas("le même numéro ne repart pas", appels.length === n && await feuille(page).then((x) => x.champ === "Refusé par WhatsApp" && !x.part));
    await page.fill("#em-tel", "078 000 44 44");
    cas("« Ouvrir WhatsApp » suit le numéro du champ, le message sans la phrase des boutons", await page.evaluate(() => { const u = new URL(document.querySelector(".em-wa").href); return u.host + u.pathname + " " + u.searchParams.get("text"); })
      .then((u) => propre(u) === "wa.me/41780004444 " + MESSAGE.replace("Marc", "Anne").replace(" Touchez le bouton pour recevoir la fiche.", "")));
    await page.click("#em-ok");
    cas("corrigé, il repart avec une nouvelle clé", await ferme(page) && await attendreEtat(page, ID.anne, "En route") && appels.at(-1).numero === "+41780004444" && appels.at(-1).cle !== appels.at(-2).cle);
    cas("la page n'est jamais sortie", !sorties.length, sorties);
    cas("aucune erreur dans la page", !erreurs.length, erreurs.join(" | "));

    // « Ouvrir WhatsApp » : un onglet à part, la ligne ne change pas.
    await pousser(ID.anne, "refuse", { motif: "meta" });
    await attendreEtat(page, ID.anne, "Refusé par WhatsApp");
    await ouvrir(page, ID.anne);
    const [onglet] = await Promise.all([ctx.waitForEvent("page"), page.click(".em-wa")]);
    cas("« Ouvrir WhatsApp » ouvre un onglet, ferme la feuille, la ligne ne change pas", sorties.length === 1 && sorties[0].startsWith("https://wa.me/41780004444?text=") && await ferme(page) && (await ligne(page, ID.anne)).etat === "Refusé par WhatsApp", sorties);
    await onglet.close();
    // « Déjà envoyé » le note.
    await page.click(`[data-a="m-valider"][data-v="${ID.anne} essai-hermance"]`);
    cas("« Déjà envoyé » : la bulle « Noté », la date sur la ligne, sans boutons", await attendreEtat(page, ID.anne, DU_JOUR.replace("Remis", "Envoyé")) && (await bulle(page)) === "NotéAnnuler" && (await ligne(page, ID.anne)).gestes === "", [await ligne(page, ID.anne), await bulle(page)]);
    await page.click(".toast-action");
    cas("« Annuler » le retire", await attendreEtat(page, ID.anne, "Refusé par WhatsApp"));
    await ctx.close();
  }

  console.log("Les réponses difficiles du serveur");
  {
    remettre(); appels.length = 0; repondre = passe;
    const { page, ctx, erreurs } = await entrer(TEL);
    await match(page);
    // Le message qui n'arrive pas.
    const APERCU = /\/correspondances\/envoi\?/, TOUT = /\/correspondances\/envoi(\?|$)/;
    let tenir; const retenu = new Promise((ok) => { tenir = ok; });
    await page.route(APERCU, async (r) => { await retenu; await r.abort(); });
    await page.click(envoyerA(ID.marc));
    await apresLaGarde(page);
    const haut = () => page.evaluate(() => Math.round(document.querySelector(".em-fen").getBoundingClientRect().top));
    const debut = await haut();
    cas("la feuille s'ouvre avant le message, « Envoyer » inactif", await feuille(page).then((x) => x.titre === "Marc Dupont" && x.tel === "+41 79 000 11 11" && x.inactif));
    await page.click("#em-ok", { force: true }); await page.waitForTimeout(60);
    cas("…et ne fait rien", !appels.length);
    tenir();
    const RATE = () => page.waitForFunction(() => /Message non chargé/.test(document.querySelector(".em-bulle")?.textContent), null, { timeout: 3000 }).then(() => true, () => false);
    cas("« Message non chargé », « Réessayer », la bulle garde sa hauteur", await RATE() && await page.locator('.em-bulle button:has-text("Réessayer")').count() === 1 && await haut() === debut, [debut, await haut()]);
    if (CAPTURES) await page.screenshot({ path: path.join(CAPTURES, "telephone-clair-message-non-charge.png") });
    await page.unroute(APERCU);
    await page.click('.em-bulle button:has-text("Réessayer")');
    cas("« Réessayer » le charge, sans que la feuille bouge", await chargee(page) && (await feuille(page)).message === MESSAGE && await haut() === debut, [debut, await haut()]);

    // Le bien a changé entre l'aperçu et l'envoi : le nouveau message d'abord.
    const d = github.donnees(); d.annonces.find((a) => a.slug === "essai-hermance").prix = "CHF 6’500’000.-";
    github.poser("config/myproperties-objets.json", JSON.stringify(d, null, 2) + "\n");
    await page.click("#em-ok");
    cas("message modifié : le nouveau se montre, rien n'est parti", await page.waitForFunction(() => /6.500.000/.test(document.querySelector(".em-bulle p")?.textContent), null, { timeout: 4000 }).then(() => true, () => false) && !appels.length && await bulle(page) === "Message modifié", await feuille(page));
    d.annonces.find((a) => a.slug === "essai-hermance").prix = "CHF 6’800’000.-";
    github.poser("config/myproperties-objets.json", JSON.stringify(d, null, 2) + "\n");
    await page.click('.em-fen [data-a="annuler-fen"]');

    // 429 et 502 : la feuille reste, avec la saisie.
    for (const statut of [429, 500]) {
      repondre = () => new Response("{}", { status: statut });
      remettre(); await match(page);
      await ouvrir(page, ID.marc); await page.click("#em-ok");
      if (statut === 429) cas("trop de messages : le texte du serveur, la feuille ouverte", await page.waitForFunction(() => /Alix ne répond pas/.test(document.querySelector("#toast").textContent) && !document.querySelector("#toast").hidden, null, { timeout: 3000 }).then(() => true, () => false) && await feuille(page).then((x) => x && !x.part && !x.inactif));
      else cas("sans réponse du socle : la feuille se ferme, « Sans réponse » et « Envoyer » seul", await ferme(page) && await attendreEtat(page, ID.marc, "Sans réponse") && (await ligne(page, ID.marc)).gestes === "Envoyer", await ligne(page, ID.marc));
    }
    // Sans réponse : la même clé, le même numéro.
    repondre = passe;
    const cle = appels.at(-1).cle;
    await ouvrir(page, ID.marc);
    cas("sans réponse : le numéro ne se modifie pas, pas d'« Ouvrir WhatsApp »", await feuille(page).then((x) => x.fixe && x.tel === "+41 79 000 11 11" && !x.wa && x.focus === "f-titre" && x.accord === "absent"), await feuille(page));
    await page.click("#em-ok");
    cas("« Envoyer » reprend la même clé", await ferme(page) && await attendreEtat(page, ID.marc, "En route") && appels.at(-1).cle === cle);

    // Un autre appareil l'a déjà envoyé.
    remettre(); await match(page);
    await ouvrir(page, ID.marc);
    poserEnvoi(ID.marc, "essai-hermance", "envoye");
    const m = appels.length;
    await page.click("#em-ok");
    cas("déjà parti ailleurs : la feuille se ferme sur l'état reçu, rien ne repart", await ferme(page) && await attendreEtat(page, ID.marc, "Envoyé") && appels.length === m, await ligne(page, ID.marc));

    // Noté envoyé depuis un autre appareil, l'écran encore ouvert.
    remettre(); await match(page);
    await ouvrir(page, ID.marc);
    db.prepare("INSERT INTO envois (recherche, reference, slug, envoye, retour, origine) VALUES (?, 'ESSAI-ESSAI-HERMANCE', 'essai-hermance', ?, '', 'match')").run(ID.marc, jour());
    await page.click("#em-ok");
    cas("noté envoyé ailleurs : la feuille se ferme, « Envoyé le », rien ne part", await ferme(page) && await attendreEtat(page, ID.marc, DU_JOUR.replace("Remis", "Envoyé")) && appels.length === m && await bulle(page) === "Déjà envoyé", [await ligne(page, ID.marc), await bulle(page)]);

    // Les états illisibles à l'ouverture : la lecture se refait seule.
    remettre(); poserEnvoi(ID.marc, "essai-hermance", "envoye");
    let coupees = 0;
    await page.route(/correspondances\/envoi$/, (r) => (coupees++ < 2 ? r.abort() : r.continue()));
    await match(page);
    cas("états non lus à l'ouverture : relus seuls", await attendreEtat(page, ID.marc, "Envoyé", 9000) && coupees > 2, coupees);
    await page.unroute(/correspondances\/envoi$/);

    // Pendant l'envoi : ni annulation, ni numéro modifiable, et rien ne bouge dans la feuille.
    remettre(); await match(page);
    await ouvrir(page, ID.marc);
    const pendant = () => page.evaluate(() => { const n = document.querySelector('#voile [data-a="annuler-fen"]'), t = document.querySelector("#em-tel"); return { non: n.getAttribute("aria-disabled"), lecture: t.readOnly, haut: t.offsetHeight, feuille: document.querySelector(".em-fen").offsetHeight }; });
    const libre = await pendant();
    await page.route(TOUT, async (r) => { if (r.request().method() !== "POST") return r.continue(); await new Promise((ok) => setTimeout(ok, 700)); await r.continue(); });
    await page.click("#em-ok"); await page.waitForTimeout(150);
    const parti = await pendant();
    cas("pendant l'envoi : « Annuler » inactif, le numéro figé, la feuille immobile", !libre.non && !libre.lecture && parti.non === "true" && parti.lecture && parti.haut === libre.haut && parti.feuille === libre.feuille, [libre, parti]);
    await ferme(page); await page.unroute(TOUT);

    // Le réseau coupé pendant l'envoi : l'état d'abord.
    remettre(); await match(page);
    await ouvrir(page, ID.marc);
    await page.route(TOUT, async (r) => { if (r.request().method() !== "POST") return r.continue(); await r.fetch(); await r.abort(); });
    await page.click("#em-ok");
    cas("coupure après le départ : l'état relu dit « En route »", await ferme(page) && await attendreEtat(page, ID.marc, "En route"));
    await page.unroute(TOUT);
    remettre(); await match(page);
    await ouvrir(page, ID.marc);
    await page.route(TOUT, (r) => (r.request().method() === "POST" ? r.abort() : r.continue()));
    await page.click("#em-ok");
    cas("coupure avant le départ : « Pas parti », la feuille reste", await page.waitForFunction(() => document.querySelector("#toast").textContent === "Pas parti" && !document.querySelector("#toast").hidden, null, { timeout: 4000 }).then(() => true, () => false) && await feuille(page).then((x) => x && !x.part));
    await page.unroute(TOUT);
    await page.click('.em-fen [data-a="annuler-fen"]');
    cas("aucune erreur dans la page", !erreurs.length, erreurs.join(" | "));

    // La relecture s'arrête hors de Match et sans message en attente, et reprend au retour.
    remettre(); await match(page);
    let lectures = 0;
    page.on("request", (r) => { if (/\/correspondances\/envoi$/.test(r.url()) && r.method() === "GET") lectures++; });
    await page.waitForTimeout(3600);
    cas("rien en attente : pas de relecture", lectures === 0, lectures);
    await ouvrir(page, ID.marc); await page.click("#em-ok"); await ferme(page);
    await page.waitForTimeout(3600);
    cas("un message en route : l'état se relit", lectures >= 1, lectures);
    await page.evaluate(() => A.aller("recherches"));
    await page.waitForTimeout(300); lectures = 0;
    await page.waitForTimeout(3600);
    cas("ailleurs, elle s'arrête", lectures === 0, lectures);
    await page.evaluate(() => { A.aller("match"); A["m-bien"]("essai-hermance"); });
    await page.waitForTimeout(300);
    await pousser(ID.marc, "envoye");
    await page.evaluate(() => window.dispatchEvent(new Event("focus")));
    cas("de retour dans la gestion, l'état est relu tout de suite", await attendreEtat(page, ID.marc, "Envoyé", 1500));
    // Le client répond après « Remis » : sa réponse arrive seule aussi.
    await pousser(ID.marc, "remis");
    cas("« Remis le »", await attendreEtat(page, ID.marc, DU_JOUR));
    await pousser(ID.marc, "remis", { reponse: "fiche" });
    cas("…puis « Fiche envoyée », sans rouvrir Match", await attendreEtat(page, ID.marc, "Fiche envoyée"));
    await page.waitForTimeout(300); lectures = 0;
    await page.waitForTimeout(3600);
    cas("la réponse reçue, elle s'arrête", lectures === 0, lectures);
    await ctx.close();
  }

  console.log("Chaque état du tableau");
  for (const [nomEcran, viewport, doigt] of [["telephone", TEL, true], ["ordinateur", ORDI, false]]) {
    remettre(); poserEtats(); repondre = passe;
    const { page, ctx, erreurs } = await entrer(viewport);
    await match(page, "essai-jussy");
    for (const [i, [etat, motif, reponse, texte, gestes, ton, suite]] of ETATS.entries()) {
      const nom = `${nomEcran}, ${etat}${motif || reponse ? " " + (motif || reponse) : ""}`, l = await ligne(page, idEtat(i));
      cas(`${nom} : « ${texte} », ${gestes || "aucun bouton"}`, l && l.etat === texte && l.gestes === gestes && l.ton === ton && l.icone && !l.sous, l);
      if (!suite) continue;
      await ouvrir(page, idEtat(i), "essai-jussy", !suite.ferme);
      if (suite.ferme) await page.waitForFunction(() => document.querySelector(".em-bulle p")?.textContent.includes("Bonjour"));
      const f = await feuille(page);
      cas(`${nom} : la feuille`, f.champ === suite.champ && f.focus === suite.focus && !!f.wa === suite.wa && f.fixe === !!suite.fixe && f.inactif === !!suite.ferme, f);
      if (suite.ferme) { const n = appels.length; await page.click("#em-ok", { force: true }); await page.waitForTimeout(150); cas(`${nom} : « Envoyer » attend le lendemain`, appels.length === n && !(await feuille(page)).part); }
      await page.keyboard.press("Escape"); await ferme(page);
    }
    await page.evaluate((v) => A["em-envoyer"](v), idEtat(13) + " essai-jussy");
    cas(`${nomEcran}, un bien qui ne peut plus partir : la feuille ne s'ouvre pas`, await page.evaluate(() => document.querySelector("#voile").hidden));
    // Quinze lignes défilent sous le bouton d'Alix, qui flotte : au bas de la page, la dernière en est dégagée.
    await page.evaluate(() => { const p = document.querySelector("#plan"); p.scrollTop = p.scrollHeight; });
    const bas = await page.evaluate(() => { const x = document.querySelector("#ax-bouton").getBoundingClientRect(), l = [...document.querySelectorAll(".m-client")].at(-1);
      return [...l.querySelectorAll("button, .em-etat")].map((e) => [e.textContent.trim(), e.getBoundingClientRect()]).filter(([, r]) => r.left < x.right && r.right > x.left && r.top < x.bottom && r.bottom > x.top).map(([t, r]) => [t, Math.round(r.left), Math.round(r.top), Math.round(r.bottom), Math.round(x.left), Math.round(x.top)]); });
    const reste = (await mesures(page, doigt)).filter((x) => !x.startsWith("sous le bouton"));
    cas(`${nomEcran}, rien ne déborde, la dernière ligne se dégage du bouton d'Alix`, !bas.length && !reste.length, [bas, reste]);
    // À traiter : seuls les refusés et les pas partis comptent encore.
    cas(`${nomEcran}, le bien reste à traiter`, await page.evaluate(() => biensMatch().aFaire.some((x) => x.b.slug === "essai-jussy")));
    db.exec("DELETE FROM envois_whatsapp WHERE etat IN ('refuse', 'echec')");
    ETATS.forEach(([etat], i) => { if (["refuse", "echec"].includes(etat)) poserEnvoi(idEtat(i), "essai-jussy", "en_route"); });
    await match(page, "essai-jussy");
    cas(`${nomEcran}, tout en attente : ni à traiter ni perdu, le bien passe dans les traités`, await page.evaluate(() => { const b = biensMatch(); return !b.aFaire.some((x) => x.b.slug === "essai-jussy") && b.faits.some((x) => x.b.slug === "essai-jussy") && b.choisi.b.slug === "essai-jussy"; }));
    db.exec("UPDATE envois_whatsapp SET maj = '2025-12-24T10:00:00Z', quand = '2025-12-24T10:00:00Z' WHERE etat = 'remis' AND reponse IS NULL");
    await match(page, "essai-jussy");
    cas(`${nomEcran}, une autre année s'écrit`, (await ligne(page, idEtat(2))).etat === "Remis le 24 décembre 2025", await ligne(page, idEtat(2)));
    cas(`${nomEcran}, aucune erreur dans la page`, !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }

  console.log("« Modifier le contact »");
  for (const [nomEcran, viewport, doigt] of [["telephone", TEL, true], ["ordinateur", ORDI, false]]) {
    remettre();
    const { page, ctx, erreurs } = await entrer(viewport);
    await match(page);
    const accord = (k) => db.prepare("SELECT accord_whatsapp AS a FROM recherches WHERE id = ?").get(ID[k]).a;
    const enregistrer = async () => { await page.click('[data-a="recherche-ok"]'); await ferme(page); };
    await page.evaluate((i) => A["recherche-form"](i), ID.marc);
    cas(`${nomEcran} : la case, cochée quand l'accord est là, sous « Téléphone »`, await page.evaluate(() => { const c = document.querySelector("#r-accord"), t = document.querySelector("#r-tel"), b = c?.closest("label").getBoundingClientRect(), h = t.getBoundingClientRect();
      return c?.checked && c.closest("label").textContent.trim() === "Accepte les messages WhatsApp" && Math.abs(b.left - h.left) < 2 && b.top >= h.bottom && b.top - h.bottom < 24; }));
    if (doigt) cas("au téléphone, « Téléphone » prend toute la largeur", await page.evaluate(() => { const g = document.querySelector("#voile .f-champs"), s = getComputedStyle(g); return Math.abs(document.querySelector("#r-tel").offsetWidth - (g.clientWidth - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight))) < 2; }));
    cas(`${nomEcran} : rien ne déborde`, !(await mesures(page, false)).length && (!doigt || await page.evaluate(() => document.querySelector("#r-accord").closest("label").offsetHeight >= 44)), await mesures(page, false));
    await page.fill("#r-prenom", "Marcus"); await enregistrer();
    cas(`${nomEcran} : une modification sans rapport garde l'accord et sa date`, accord("marc") === "2026-12-01", accord("marc"));
    await page.evaluate((i) => A["recherche-form"](i), ID.marc);
    await page.uncheck("#r-accord");
    await page.waitForTimeout(1200);
    await page.keyboard.press("Escape"); await ferme(page);
    await page.evaluate((i) => A["recherche-form"](i), ID.marc);
    cas(`${nomEcran} : la case laissée en route revient avec le brouillon`, await page.evaluate(() => !document.querySelector("#r-accord").checked));
    await enregistrer();
    cas(`${nomEcran} : décochée, l'accord se retire`, accord("marc") === null, accord("marc"));
    await page.evaluate((v) => A["em-envoyer"](v), ID.marc + " essai-hermance");
    cas(`${nomEcran} : …et la feuille le redemande, sans le cocher`, (await feuille(page)).accord === "vide");
    await page.keyboard.press("Escape"); await ferme(page);
    await page.evaluate((i) => A["recherche-form"](i), ID.anne);
    await page.check("#r-accord"); await enregistrer();
    cas(`${nomEcran} : cochée, il se garde au jour dit`, accord("anne") === jour(), accord("anne"));
    cas(`${nomEcran} : aucune erreur dans la page`, !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }

  if (CAPTURES) {
    console.log("Les captures");
    for (const [ecran, viewport] of [["telephone", TEL], ["ordinateur", ORDI]]) for (const sombre of [false, true]) {
      const { page, ctx } = await entrer(viewport, { sombre });
      const prendre = async (nom) => { await page.waitForTimeout(260); await page.screenshot({ path: path.join(CAPTURES, `${ecran}-${sombre ? "sombre" : "clair"}-${nom}.png`) }); };
      const bas = () => page.evaluate(() => { if (innerWidth < 768) document.querySelector(".m-section").scrollIntoView(); });
      remettre(); await match(page); await bas(); await prendre("01-ligne");
      await ouvrir(page, ID.marc); await prendre("02-connu"); await page.keyboard.press("Escape");
      await ouvrir(page, ID.marie); await prendre("03-premier"); await page.click("#em-ok"); await prendre("07-manque-accord"); await page.keyboard.press("Escape");
      await ouvrir(page, ID.anne); await prendre("04-absent"); await page.click("#em-ok"); await prendre("05-manque-numero"); await page.keyboard.press("Escape");
      await ouvrir(page, ID.helene); await prendre("06-manque-indicatif"); await page.keyboard.press("Escape");
      poserEnvoi(ID.marc, "essai-hermance", "refuse", "numero"); await match(page); await ouvrir(page, ID.marc); await prendre("08-refus"); await page.keyboard.press("Escape");
      remettre(); ["marc", "anne", "marie", "paul", "helene"].forEach((k, i) => { const [e, m, r] = ETATS[i]; poserEnvoi(ID[k], "essai-hermance", e, m, r); });
      await match(page); await bas(); await prendre("09-suivi");
      remettre(); poserEnvoi(ID.marc, "essai-hermance", "refuse", "numero"); poserEnvoi(ID.anne, "essai-hermance", "echec", "meta"); poserEnvoi(ID.marie, "essai-hermance", "incertain", null, null, "41790002222");
      await match(page); await bas(); await prendre("10-reprendre");
      await ouvrir(page, ID.marie); await prendre("12-sans-reponse"); await page.keyboard.press("Escape");
      remettre(); await page.evaluate((i) => A["recherche-form"](i), ID.marc); await prendre("11-contact");
      await ctx.close();
    }
  }

  console.log("Les petits écrans");
  for (const viewport of [{ width: 320, height: 568 }, { width: 375, height: 667 }]) {
    remettre(); poserEnvoi(ID.marie, "essai-hermance", "refuse", "meta", null, "41790002222");
    const { page, ctx } = await entrer(viewport);
    await match(page);
    cas(`${viewport.width} px : la ligne`, !(await mesures(page, true)).length, await mesures(page, true));
    await ouvrir(page, ID.marie);
    cas(`${viewport.width} px : la feuille d'un nom long défile, son pied reste visible`, !(await mesures(page, true)).length && await page.evaluate(() => document.querySelector("#em-ok").getBoundingClientRect().bottom <= innerHeight), await mesures(page, true));
    if (CAPTURES) await page.screenshot({ path: path.join(CAPTURES, `telephone-${viewport.width}-nom-long.png`) });
    await ctx.close();
  }
} catch (e) {
  cas("l'essai va jusqu'au bout", false, String(e?.stack || e).slice(0, 900));
} finally {
  await navigateur.close();
  serveur.close();
}
console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
for (const e of echecs) console.log(`  - ${e}`);
process.exit(echecs.length ? 1 : 0);
