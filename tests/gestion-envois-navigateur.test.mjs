// Les envois (lot 5), dans un vrai navigateur (Playwright, Chromium) : le vrai worker sert la gestion avec la fausse API
// GitHub et le faux R2 des essais, module envois allumé et ouvert au compte (gestion/envois-comptes.mjs), puis coupé.
// La vue, la saisie à la main (homonymes, titres en double, nouveau client), « Répondu » avec et sans texte et son
// « Annuler », le rappel déplacé, un envoi retiré, le retour à la vue, en clair et en Graphite, sur ordinateur et sur
// l'iPhone (390 et 320 px). Avec CAPTURES=<dossier>, les captures de la vue et de chaque fenêtre y sont écrites.
//
// Usage : node tests/gestion-envois-navigateur.test.mjs   (il faut Chromium : npx playwright install chromium)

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

const HOTE = "https://gestion.fourseasonsproperties.ch";
const MDP = "mot-de-passe-des-envois";
const ADMIN = "admin@envois.test";
const github = fauxGithub(RACINE);
fauxGemini();
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };
const client = lireClient("fourseasons");
const ALLUME = client.modules, COUPE = client.modules.filter((m) => m !== "envois");
const copies = [];
async function workerDe(modules) {
  const copie = siteDeTest(SITE);
  copies.push(copie);
  const { CLIENT, SITE: SITE_GENEVE } = composer({ ...client, modules: modules.filter((m) => !["alix-panneau", "envoi-match"].includes(m)) }, "geneve");
  fs.writeFileSync(path.join(copie, "site.mjs"), `export const CLIENT = ${JSON.stringify(CLIENT)};\nexport const SITE = ${JSON.stringify(SITE_GENEVE)};\n`);
  return (await import(pathToFileURL(path.join(copie, "_worker.js")))).default;
}
const WORKERS = new Map([[ALLUME, await workerDe(ALLUME)], [COUPE, await workerDe(COUPE)]]);
process.on("exit", () => copies.forEach((c) => fs.rmSync(c, { recursive: true, force: true })));

let MODULES = ALLUME;
const D1 = await fauxD1();
const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: "gregory-lyonnet", email: ADMIN, role: "admin", hash: await fabriquerHash(MDP) }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30), PHOTOS: fauxR2(), RECHERCHES: D1,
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
const serveur = http.createServer(async (req, res) => {
  const morceaux = [];
  for await (const m of req) morceaux.push(m);
  const entetes = new Headers();
  for (const [k, v] of Object.entries(req.headers)) if (k !== "host") entetes.set(k, Array.isArray(v) ? v.join(", ") : v);
  if (entetes.has("origin")) entetes.set("origin", HOTE);
  const r = await WORKERS.get(MODULES).fetch(new Request(HOTE + req.url, { method: req.method, headers: entetes,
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
const CAPTURES = process.env.CAPTURES;
if (CAPTURES) fs.mkdirSync(CAPTURES, { recursive: true });
const capture = async (page, nom) => { if (CAPTURES) await page.screenshot({ path: path.join(CAPTURES, nom + ".png") }); };

// Quatre envois d'avance : un à relancer (envoyé il y a six jours, par Alix), un en attente (hier, depuis Match), un
// répondu, et un à une homonyme suspendue (jamais « À relancer »).
const jour = (n = 0) => new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/Zurich" }).format(new Date(Date.now() + n * 864e5));
const biens = github.donnees().annonces.filter((a) => a.courtier === "gregory-lyonnet" && a.titre && !a.prive);
const { base } = await import(pathToFileURL(path.join(SITE, "gestion", "recherches-d1.mjs")));
await base(env, async () => []);
const maintenant = new Date().toISOString();
const ajouterClient = (id, prenom, nom, statut = "active", telephone = "") => D1.sqlite.prepare("INSERT INTO recherches (id, courtier, cree, modifie, prenom, nom, statut, telephone) VALUES (?, 'gregory-lyonnet', ?, ?, ?, ?, ?, ?)").run(id, maintenant, maintenant, prenom, nom, statut, telephone);
const ajouterEnvoi = (r, slug, envoye, retour, origine) => D1.sqlite.prepare("INSERT INTO envois (recherche, reference, slug, envoye, retour, origine, repondu) VALUES (?, '', ?, ?, ?, ?, ?)").run(r, slug, envoye, retour, origine, retour ? envoye : null);
ajouterClient("r00000000a1", "Claire", "Dumont");
ajouterClient("r00000000a2", "Marc", "Favre");
ajouterClient("r00000000a3", "Claire", "Dumont", "suspendue", "+41 79 412 08 33");
ajouterEnvoi("r00000000a1", biens[0].slug, jour(-6), "", "alix");
ajouterEnvoi("r00000000a2", biens[1].slug, jour(-1), "", "match");
ajouterEnvoi("r00000000a2", biens[2].slug, jour(-9), "Trop cher pour lui", "gestion");
ajouterEnvoi("r00000000a3", biens[4].slug, jour(-6), "", "gestion");

const navigateur = await chromium.launch();
async function entrer(viewport = { width: 1440, height: 900 }, { sombre = false, telephone = false } = {}) {
  const ctx = await navigateur.newContext({ viewport, reducedMotion: "reduce", ...(telephone ? { isMobile: true, hasTouch: true, deviceScaleFactor: 2 } : {}) });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.addInitScript((s) => { try { localStorage.setItem("fsp-nouveautes-vues", "1"); if (s) localStorage.setItem("fsp-apparence", JSON.stringify({ mode: "sombre", teinte: "bleu" })); } catch {} }, sombre);
  await page.goto(ADRESSE + "/gestion/connexion");
  await page.fill('input[name="email"]', ADMIN);
  await page.fill('input[name="pass"]', MDP);
  await Promise.all([page.waitForURL(/\/gestion\/$/), page.locator('#formulaire [type="submit"]').click()]);
  // S.carnets : les clients et leurs envois arrivent après les annonces.
  await page.waitForFunction(() => typeof S !== "undefined" && S.pret && S.carnets);
  return { page, ctx, erreurs };
}
const textes = (page, sel) => page.evaluate((s) => [...document.querySelectorAll(s)].map((e) => e.textContent.replace(/\s+/g, " ").trim()), sel);
const ferme = (page) => page.waitForFunction(() => document.querySelector("#voile").hidden);
const envoiDe = (page, rid, i = 0) => page.evaluate(([r, k]) => RECHERCHES.find((x) => x.id === r).envois[k], [rid, i]);
// Les cibles du doigt et le pied des fenêtres sur téléphone, mesurés.
const cibles = (page) => page.evaluate(() => [...document.querySelectorAll(".env-ligne .env-puce:is(button), .env-repondu, .env-client, button.env-bien, .env-retirer")]
  .filter((b) => b.getBoundingClientRect().height > 0).every((b) => b.getBoundingClientRect().height >= 44 && b.getBoundingClientRect().width >= 44));
const piedTelephone = (page) => page.evaluate(() => {
  const lien = document.querySelector("#voile .pied .env-effacer")?.getBoundingClientRect(), [a, b] = [...document.querySelectorAll("#voile .pied .btn")].map((x) => x.getBoundingClientRect());
  return !!a && !!b && Math.abs(a.width - b.width) < 1 && Math.abs(a.top - b.top) < 1 && (!lien || lien.bottom <= a.top) && b.right <= innerWidth;
});

try {
  console.log("Module envois allumé, sur ordinateur");
  {
    const { page, ctx, erreurs } = await entrer();
    // Le nombre arrive avec les recherches, un instant après la page.
    await page.waitForFunction(() => document.querySelector('.nav [data-v="envois"] sup'), null, { timeout: 5000 }).catch(() => {});
    cas("le menu a Envois, avec le nombre à relancer", (await textes(page, '.nav [data-v="envois"]')).join() === "Envois1");
    await page.click('.nav [data-v="envois"]');
    cas("la vue s'ouvre sur « À relancer »", await page.evaluate(() => document.querySelector('.env-filtres [aria-pressed="true"]')?.dataset.v === "relancer")
      && (await textes(page, ".env-ligne .env-client")).join() === "Claire Dumont");
    const ligne = (await textes(page, ".env-ligne .sous"))[0] || "";
    cas("la ligne : le client, le bien, le jour et « par Alix », l'état", ligne.endsWith("par Alix") && (await textes(page, ".env-ligne .env-bien"))[0] === biens[0].titre
      && (await textes(page, ".env-ligne .env-puce"))[0] === "À relancer");
    cas("la puce dit son état aux lecteurs d'écran", await page.getAttribute(".env-ligne .env-puce", "aria-label") === "À relancer, déplacer le rappel");
    await page.click('.env-filtres [data-v="tous"]');
    cas("Tous : le plus récent d'abord", (await textes(page, ".env-ligne .env-client")).join() === "Marc Favre,Claire Dumont,Claire Dumont,Marc Favre"
      && (await textes(page, ".env-ligne .sous"))[0].endsWith("depuis Match"));
    cas("la cliente suspendue : sa puce « Suspendue », jamais « À relancer »", (await textes(page, '.env-ligne[data-r="r00000000a3"] .env-puce')).join() === "Suspendue");
    cas("un envoi répondu montre son retour une fois, sans bouton « Répondu » de plus", (await textes(page, ".env-ligne .env-retour")).join() === "Trop cher pour lui"
      && await page.evaluate(() => document.querySelectorAll(".env-ligne .env-repondu").length === 3));
    cas("aucun code ni slug dans la vue", await page.evaluate((l) => l.every((b) => !document.querySelector("#envois-liste").textContent.includes(b.slug) && (!b.reference || !document.querySelector("#envois-liste").textContent.includes(b.reference))), biens.slice(0, 5)));
    await capture(page, "envois-ordinateur-clair");
    cas("aucune ligne ne redit une information", await page.evaluate(() => [...document.querySelectorAll(".env-ligne")].every((l) => {
      const t = [...l.querySelectorAll(".env-client,.env-bien,.sous,.env-puce,.env-retour")].map((e) => e.textContent.trim()).filter(Boolean);
      return new Set(t).size === t.length;
    })));
    cas("16 px au moins entre la recherche et les filtres, et entre les filtres et la liste", await page.evaluate(() => {
      const q = document.querySelector("#envois-q").getBoundingClientRect(), f = document.querySelector(".env-filtres").getBoundingClientRect(), l = document.querySelector("#envois-liste .env-ligne .env-texte").getBoundingClientRect();
      return f.top - q.bottom >= 16 && l.top - f.bottom >= 16;
    }), "écarts mesurés");
    cas("Retirer n'apparaît qu'au survol de la ligne", await page.evaluate(() => getComputedStyle(document.querySelector(".env-retirer")).opacity === "0"));

    // Le nom ouvre la page du client, avec « ← Envois » ; le bien, sa fiche.
    await page.click('.env-ligne[data-r="r00000000a1"] .env-client');
    cas("le nom ouvre la page du client, « ← Envois » en haut", await page.evaluate(() => S.vue === "recherches" && S.ouverte === "r00000000a1")
      && (await textes(page, '.cp-haut [data-a="c-retour"]')).join() === "← Envois");
    cas("sans critère, sa page ne dit ni « Achat » ni « Sa recherche »", await page.evaluate(() => !document.querySelector(".cp-recherche") && !/Achat/.test(document.querySelector("#contenu, main, body").textContent)));
    await page.click('.cp-haut [data-a="c-retour"]');
    cas("« ← Envois » ramène aux Envois", await page.evaluate(() => S.vue === "envois" && !S.ouverte));
    await page.click(`.env-ligne button.env-bien >> text="${biens[1].titre}"`);
    cas("le bien ouvre sa fiche", await page.evaluate((s) => S.vue === "fiche" && S.bien === s, biens[1].slug));
    await page.evaluate(() => A.aller("envois"));

    // La saisie à la main.
    await page.click('[data-a="e-nouveau"]');
    cas("Nouvel envoi : Client, Bien, Envoyé le (aujourd'hui), Rappel le (vide)", (await textes(page, "#voile label")).join("|") === "Client|Bien|Envoyé le|Rappel le"
      && await page.inputValue("#e-date") === jour() && await page.inputValue("#e-rappel") === "");
    cas("la référence tapée : 160 signes au plus", await page.getAttribute("#e-bien", "maxlength") === "160");
    await page.fill("#e-client", "Claire Dumont");
    await page.waitForSelector("#e-client-liste .sugg");
    const sugg = await page.evaluate(() => [...document.querySelectorAll("#e-client-liste .sugg")].map((b) => [b.children[0].textContent, b.children[1].textContent, b.dataset.k]));
    cas("deux homonymes se distinguent, et « Nouveau client » se propose sous le même nom", sugg.filter(([n]) => n === "Claire Dumont").length === 3
      && new Set(sugg.map(([, d]) => d)).size === sugg.length && sugg.some(([, d, k]) => d === "Nouveau client" && k === "nouveau") && sugg.some(([, d]) => d.includes("79 412")), JSON.stringify(sugg));
    await capture(page, "envois-suggestions-client");
    await page.fill("#e-bien", "GE-99");
    await page.click('[data-a="e-nouveau-ok"]');
    cas("deux clients de ce nom, aucun choisi : un message, le focus dans le champ", (await page.textContent("#toast")).includes("Choisissez le client") && await page.evaluate(() => document.activeElement.id === "e-client"));
    await page.fill("#e-client", "Claire Dumont");
    await page.waitForSelector('#e-client-liste .sugg[data-k="nouveau"]');
    await page.click('#e-client-liste .sugg[data-k="nouveau"]');
    await page.click('[data-a="e-nouveau-ok"]');
    await ferme(page);
    cas("« Nouveau client » : une troisième Claire Dumont, la référence tapée", await page.evaluate(() => RECHERCHES.filter((r) => r.nom === "Claire Dumont").length === 3
      && RECHERCHES.some((r) => r.nom === "Claire Dumont" && r.envois.some((e) => e.reference === "GE-99"))));
    // Le focus revient à l'image suivante, après la fermeture.
    cas("le focus revient sur la ligne du nouvel envoi", await page.waitForFunction(() => !!document.activeElement.closest(".env-ligne"), null, { timeout: 2000 }).then(() => true, () => false));

    // Deux biens au même titre : la commune et le prix les distinguent, et le choix garde le bon bien.
    await page.evaluate((s) => { const b = BIENS.find((x) => x.slug === s); BIENS.push({ ...b, slug: "copie-de-test", commune: "Une autre commune", montant: 1 }); }, biens[3].slug);
    await page.click('[data-a="e-nouveau"]');
    await page.fill("#e-client", "Sophie Martin");
    await page.fill("#e-bien", biens[3].titre);
    await page.waitForSelector("#e-bien-liste .sugg");
    const sb = await page.evaluate(() => [...document.querySelectorAll("#e-bien-liste .sugg")].map((b) => [b.children[0].textContent, b.children[1].textContent, b.dataset.k]));
    cas("deux biens au même titre : la commune et le prix, jamais le code", sb.filter(([n]) => n === biens[3].titre).length === 2 && new Set(sb.map(([, d]) => d)).size === sb.length
      && sb.every(([, d]) => !biens.some((b) => b.reference && d.includes(b.reference))), JSON.stringify(sb));
    await capture(page, "envois-suggestions-bien");
    await page.click(`#e-bien-liste .sugg[data-k="${biens[3].slug}"]`);
    cas("le bien choisi est gardé (sa clé)", await page.evaluate(() => document.querySelector("#e-bien").dataset.k) === biens[3].slug);
    await page.type("#e-bien", " x");
    cas("retaper le bien oublie le choix", await page.evaluate(() => !("k" in document.querySelector("#e-bien").dataset)));
    await page.fill("#e-bien", biens[3].titre);
    await page.click(`#e-bien-liste .sugg[data-k="${biens[3].slug}"]`);
    await page.fill("#e-rappel", jour(3));
    await capture(page, "envois-nouveau");
    await page.click('[data-a="e-nouveau-ok"]');
    await ferme(page);
    await page.evaluate(() => { BIENS.splice(BIENS.findIndex((b) => b.slug === "copie-de-test"), 1); });
    const saisi = await page.evaluate(() => RECHERCHES.find((r) => r.nom === "Sophie Martin")?.brut);
    cas("enregistré : une nouvelle cliente (origine « envois »), le bien choisi, rappel dans trois jours", saisi?.origine === "envois"
      && saisi.envois[0]?.slug === biens[3].slug && saisi.envois[0]?.rappel === jour(3), JSON.stringify(saisi?.envois));
    cas("…son envoi en tête de « Tous »", (await textes(page, ".env-ligne .env-client"))[0] === "Sophie Martin", (await textes(page, ".env-ligne .env-client")).join());
    cas("sa relance ne se voit pas dans Notes", await page.evaluate(async () => { A.aller("notes"); await new Promise((r) => setTimeout(r, 400)); return !document.body.textContent.includes("Relancer"); }));
    await page.evaluate(() => A.aller("envois"));

    // « Répondu » avec un texte, puis « Annuler ».
    await page.click('.env-filtres [data-v="relancer"]');
    await page.click('.env-ligne[data-r="r00000000a1"] .env-repondu');
    cas("la fenêtre « Répondu » : le client en titre, le bien dessous", (await textes(page, "#voile .f-entete-fen h2")).join() === "Claire Dumont" && (await textes(page, "#voile .f-entete-fen p")).join() === biens[0].titre);
    await page.fill("#e-texte", "Il rappelle lundi");
    await capture(page, "envois-fenetre-repondu");
    await page.click('#voile [data-a="e-retour-ok"]:not([data-effacer])');
    await ferme(page);
    cas("« Répondu » : le retour noté, la ligne quitte « À relancer », un toast « Annuler »", (await envoiDe(page, "r00000000a1")).retour === "Il rappelle lundi"
      && (await page.textContent("#toast")).startsWith("Répondu") && await page.locator("#toast .toast-action").count() === 1);
    await page.click("#toast .toast-action");
    await page.waitForFunction(() => { const e = RECHERCHES.find((r) => r.id === "r00000000a1").envois[0]; return !e.retour && !e.repondu; });
    cas("« Annuler » le remet à relancer", (await textes(page, ".env-ligne .env-client")).includes("Claire Dumont"));

    // « Répondu » sans texte.
    await page.click('.env-ligne[data-r="r00000000a1"] .env-repondu');
    await page.click('#voile [data-a="e-retour-ok"]:not([data-effacer])');
    await ferme(page);
    const sans = await envoiDe(page, "r00000000a1");
    cas("« Répondu » sans texte : répondu, aucun texte rangé", !!sans.repondu && sans.retour === "", JSON.stringify(sans));
    await page.click('.env-filtres [data-v="repondu"]');
    cas("…« Répondu » une seule fois sur la ligne", await page.evaluate(() => { const l = document.querySelector('.env-ligne[data-r="r00000000a1"]'); return (l.textContent.match(/Répondu/g) || []).length === 1 && !l.querySelector(".env-retour"); }));
    await page.click('.env-ligne[data-r="r00000000a1"] .env-puce');
    cas("…la fenêtre rouverte : le champ vide, « Sans réponse » à gauche", await page.inputValue("#e-texte") === "" && await page.locator("#voile .env-effacer").count() === 1);
    await capture(page, "envois-fenetre-repondu-rouverte");
    await page.click('#voile [data-a="annuler-fen"]');
    await ferme(page);
    cas("fermée, le focus revient sur la puce qui l'a ouverte", await page.waitForFunction(() => document.activeElement.matches('.env-ligne[data-r="r00000000a1"] .env-puce'), null, { timeout: 2000 }).then(() => true, () => false),
      await page.evaluate(() => document.activeElement.outerHTML.slice(0, 120)));
    await page.evaluate(() => { S.ouverte = "r00000000a1"; A.aller("recherches"); });
    cas("…la page du client, sans guillemets", await page.evaluate(() => !document.querySelector(".cp-suivi q") && /Répondu/.test(document.querySelector(".cp-suivi")?.textContent || "")));
    await page.evaluate(() => { S.ouverte = null; A.aller("envois"); });

    // Le rappel déplacé.
    await page.click('.env-filtres [data-v="attente"]');
    await page.click('.env-ligne[data-r="r00000000a2"] [data-a="e-rappel"]');
    cas("la fenêtre « Rappel » : le client en titre, le bien dessous", (await textes(page, "#voile .f-entete-fen p")).join() === biens[1].titre);
    await capture(page, "envois-fenetre-rappel");
    await page.click('#voile [data-a="e-rappel-ok"]:not([data-effacer])');
    await ferme(page);
    cas("rien de changé : aucun « Rappel enregistré »", !(await page.textContent("#toast").catch(() => "")).includes("Rappel enregistré"));
    await page.click('.env-ligne[data-r="r00000000a2"] [data-a="e-rappel"]');
    await page.fill("#e-quand", jour(10));
    await page.click('#voile [data-a="e-rappel-ok"]:not([data-effacer])');
    await ferme(page);
    cas("le rappel déplacé se lit sur la ligne", await page.evaluate((j) => RECHERCHES.find((r) => r.id === "r00000000a2").envois.some((e) => e.rappel === j), jour(10)));

    // Un envoi saisi par erreur, retiré puis remis.
    await page.evaluate(() => { S.envois.filtre = "tous"; rendre(); });
    const avantRetrait = await page.evaluate(() => tousLesEnvois().length);
    await page.hover('.env-ligne:has-text("Sophie Martin")');
    await page.click('.env-ligne:has-text("Sophie Martin") .env-retirer');
    await page.waitForFunction((n) => tousLesEnvois().length === n - 1, avantRetrait);
    cas("Retirer : la ligne part, un toast « Annuler »", (await page.textContent("#toast")).startsWith("Envoi retiré") && await page.locator("#toast .toast-action").count() === 1);
    await page.click("#toast .toast-action");
    await page.waitForFunction((n) => tousLesEnvois().length === n, avantRetrait);
    cas("« Annuler » le remet, même bien, même jour", await page.evaluate((s) => RECHERCHES.find((r) => r.nom === "Sophie Martin").envois.some((e) => e.slug === s), biens[3].slug));

    // Les listes vides, et trente lignes à la fois.
    cas("aucun envoi : « Aucun envoi. »", await page.evaluate(() => { const g = RECHERCHES.map((r) => r.envois); RECHERCHES.forEach((r) => (r.envois = [])); const t = vueEnvois(); RECHERCHES.forEach((r, i) => (r.envois = g[i])); return t.includes(">Aucun envoi.<"); }));
    await page.evaluate(() => { const r = RECHERCHES.find((x) => x.id === "r00000000a2"); for (let i = 0; i < 40; i++) r.envois.push({ id: 9000 + i, reference: "Essai " + i, slug: "", envoye: "2026-01-01", retour: "x", repondu: "2026-01-01" }); S.envois.n = 30; rendre(); });
    const total = await page.evaluate(() => tousLesEnvois().length);
    cas("trente lignes, puis « Voir les N suivants »", await page.locator(".env-ligne").count() === 30 && (await textes(page, '[data-a="e-plus"]')).join() === `Voir les ${Math.min(total - 30, 30)} suivants`);
    await page.click('[data-a="e-plus"]');
    cas("…puis la suite", await page.locator(".env-ligne").count() === Math.min(total, 60));
    cas("aucune erreur dans la page", !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }

  console.log("En Graphite");
  {
    const { page, ctx, erreurs } = await entrer(undefined, { sombre: true });
    await page.evaluate(() => { S.envois.filtre = "tous"; A.aller("envois"); });
    cas("le mode sombre est posé", await page.evaluate(() => document.documentElement.getAttribute("data-mode") === "sombre"));
    cas("les lignes prennent les couleurs du mode (aucun fond clair)", await page.evaluate(() => {
      const fond = getComputedStyle(document.body).backgroundColor, l = [...document.querySelectorAll(".env-ligne")];
      return l.length > 0 && l.every((x) => ["rgba(0, 0, 0, 0)", fond].includes(getComputedStyle(x).backgroundColor));
    }));
    await capture(page, "envois-ordinateur-sombre");
    await page.click('[data-a="e-nouveau"]');
    await page.fill("#e-client", "Claire");
    await page.waitForSelector("#e-client-liste .sugg");
    await capture(page, "envois-sombre-suggestions");
    await page.click('#voile [data-a="annuler-fen"]');
    await ferme(page);
    await page.click('.env-ligne[data-r="r00000000a2"] .env-repondu');
    await capture(page, "envois-sombre-fenetre-repondu");
    await page.click('#voile [data-a="annuler-fen"]');
    await page.click('.env-ligne[data-r="r00000000a2"] [data-a="e-rappel"]');
    await capture(page, "envois-sombre-fenetre-rappel");
    cas("aucune erreur dans la page (Graphite)", !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }

  for (const largeur of [390, 320]) {
    console.log(`Sur l'iPhone, ${largeur} px`);
    const { page, ctx, erreurs } = await entrer({ width: largeur, height: 844 }, { telephone: true });
    await page.click('#bas [data-a="plus"]').catch(() => {});
    cas(`${largeur} : le menu Plus a Envois`, (await textes(page, '#voile [data-v="envois"]')).length === 1);
    await page.click('#voile [data-v="envois"]');
    cas(`${largeur} : le filtre choisi se voit dans sa rangée`, await page.evaluate(() => { const b = document.querySelector('.env-filtres [aria-pressed="true"]').getBoundingClientRect(); return b.left >= 0 && b.right <= innerWidth; }));
    await page.evaluate(() => { S.envois.filtre = "tous"; rendre(); });
    cas(`${largeur} : rien ne déborde de l'écran`, await page.evaluate((w) => document.documentElement.scrollWidth <= w && [...document.querySelectorAll(".env-ligne *")].every((e) => e.getBoundingClientRect().right <= w + 1), largeur));
    cas(`${largeur} : la plus longue date tient à côté de « Répondu » et Retirer`, await page.evaluate((w) => {
      const p = [...document.querySelectorAll(".env-ligne")].find((l) => l.querySelector(".env-repondu") && l.querySelector('[data-a="e-rappel"]')).querySelector('[data-a="e-rappel"]');
      const avant = p.innerHTML; p.lastChild.textContent = "28 septembre";
      const l = p.closest(".env-droite"), ok = p.textContent.includes("28 septembre") && [...l.querySelectorAll("*")].every((e) => e.getBoundingClientRect().right <= w);
      p.innerHTML = avant; return ok;
    }, largeur));
    cas(`${largeur} : chaque cible se touche du doigt (44 px au moins, la puce comprise)`, await cibles(page));
    cas(`${largeur} : les filtres défilent dans leur rangée, l'écran ne s'élargit pas`, await page.evaluate((w) => { const f = document.querySelector(".env-filtres"); return f.getBoundingClientRect().right <= w + 1 && f.scrollWidth > f.clientWidth && getComputedStyle(f).overflowX === "auto"; }, largeur));
    cas(`${largeur} : la saisie ne grossit pas l'écran (16 px)`, await page.evaluate(() => parseFloat(getComputedStyle(document.querySelector("#envois-q")).fontSize) >= 16));
    await capture(page, `envois-iphone-${largeur}`);
    await page.click('[data-a="e-nouveau"]');
    await page.fill("#e-client", "Claire");
    await page.waitForSelector("#e-client-liste .sugg");
    await capture(page, `envois-iphone-${largeur}-nouveau-suggestions`);
    await page.fill("#e-bien", biens[0].titre.slice(0, 4));
    await page.waitForSelector("#e-bien-liste .sugg");
    await page.waitForFunction(() => document.querySelector("#e-client-liste").hidden);
    cas(`${largeur} : les suggestions ne se chevauchent pas`, await page.evaluate(() => { const l = [...document.querySelectorAll("#e-bien-liste .sugg")].map((s) => s.getBoundingClientRect()); return l.every((r, i) => !i || r.top >= l[i - 1].bottom - 0.5); }));
    cas(`${largeur} : une suggestion longue n'est jamais coupée`, await page.evaluate(() => [...document.querySelectorAll("#e-bien-liste .sugg span")].every((s) => s.scrollWidth <= s.clientWidth + 1)));
    await capture(page, `envois-iphone-${largeur}-bien-suggestions`);
    await page.keyboard.press("Escape");
    await page.click('#voile [data-a="annuler-fen"]');
    await ferme(page);
    await page.click('.env-ligne:has(.env-retour) .env-puce');
    cas(`${largeur} : « Sans réponse » sur sa ligne, les deux boutons côte à côte, de même largeur`, await piedTelephone(page));
    await capture(page, `envois-iphone-${largeur}-fenetre-repondu`);
    await page.click('#voile [data-a="annuler-fen"]');
    await ferme(page);
    await page.click('.env-ligne[data-r="r00000000a2"] [data-a="e-rappel"]');
    cas(`${largeur} : la fenêtre « Rappel », ses deux boutons de même largeur`, await piedTelephone(page));
    await capture(page, `envois-iphone-${largeur}-fenetre-rappel`);
    cas(`${largeur} : aucune erreur dans la page`, !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }

  console.log("Module envois coupé (Four Seasons aujourd'hui)");
  MODULES = COUPE;
  {
    const { page, ctx, erreurs } = await entrer();
    cas("ni envois.js ni envois.css, pas d'entrée Envois", await page.evaluate(() => !document.querySelector('script[src="app/envois.js"], link[href="app/envois.css"], [data-v="envois"]') && typeof vueEnvois === "undefined"));
    cas("aucune erreur dans la page (coupé)", !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }
} finally {
  await navigateur.close();
  serveur.close();
}
console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
for (const e of echecs) console.log(`  - ${e}`);
process.exit(echecs.length ? 1 : 0);
