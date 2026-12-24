// L'Apparence, lot 2 : la fenêtre Réglages, dans un vrai navigateur (Playwright, Chromium). Le vrai worker sert la gestion,
// avec la fausse API GitHub et le faux R2 des essais (tests/gestion-faux.mjs), module apparence coupé (comme chez Four
// Seasons) puis allumé. Deux comptes d'essai : un admin et un courtier (adresses en .test).
//
// Coupé : Réglages et le menu Plus restent ceux d'avant. Allumé : Réglages s'ouvre pour tous, un courtier n'y voit que
// l'Apparence ; Sombre pose data-mode et survit au rechargement ; la couleur change --accent. Les nouveautés : à la première
// arrivée depuis la connexion, une fois par appareil, en clair ; « Essayer » ouvre Réglages sur l'Apparence. Coupé, rien.
//
// Usage : node tests/gestion-apparence-navigateur.test.mjs   (il faut Chromium : npx playwright install chromium)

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
const MDP = "mot-de-passe-de-l-apparence";
const ADMIN = "admin@apparence.test", COURTIER = "courtier@apparence.test";
fauxGithub(RACINE);
fauxGemini();
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };
const client = lireClient("fourseasons");
const COUPE = client.modules.filter((m) => m !== "apparence"), ALLUME = [...new Set([...client.modules, "apparence"])];
// Un worker par liste de modules : /donnees annonce au navigateur les modules de son site.mjs.
const copies = [];
async function workerDe(modules) {
  const copie = siteDeTest(SITE);
  copies.push(copie);
  const { CLIENT, SITE: SITE_GENEVE } = composer({ ...client, modules: modules.filter((m) => !["alix-panneau", "envoi-match"].includes(m)) }, "geneve");
  fs.writeFileSync(path.join(copie, "site.mjs"), `export const CLIENT = ${JSON.stringify(CLIENT)};\nexport const SITE = ${JSON.stringify(SITE_GENEVE)};\n`);
  return (await import(pathToFileURL(path.join(copie, "_worker.js")))).default;
}
const WORKERS = new Map([[COUPE, await workerDe(COUPE)], [ALLUME, await workerDe(ALLUME)]]);
process.on("exit", () => copies.forEach((c) => fs.rmSync(c, { recursive: true, force: true })));

let MODULES = COUPE;
const env = {
  GESTION_COMPTES: JSON.stringify([
    { courtier: "gregory-lyonnet", email: ADMIN, role: "admin", hash: await fabriquerHash(MDP) },
    { courtier: "claire-moret", email: COURTIER, role: "courtier", hash: await fabriquerHash(MDP) },
  ]),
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

const navigateur = await chromium.launch();
// `vues` : les nouveautés déjà vues sur l'appareil (la clé posée d'avance), pour les cas qui ne les concernent pas.
async function entrer(email, viewport = { width: 1440, height: 900 }, mouvements = "reduce", { vues = true, couleurs = "light" } = {}) {
  const ctx = await navigateur.newContext({ viewport, reducedMotion: mouvements, colorScheme: couleurs });
  const page = await ctx.newPage();
  const erreurs = [];
  page.on("pageerror", (e) => erreurs.push(e.message));
  if (vues) await page.addInitScript(() => { try { localStorage.setItem("fsp-nouveautes-vues", "1"); } catch {} });
  await page.goto(ADRESSE + "/gestion/connexion");
  await page.fill('input[name="email"]', email);
  await page.fill('input[name="pass"]', MDP);
  await Promise.all([page.waitForURL(/\/gestion\/$/), page.locator('#formulaire [type="submit"]').click()]);
  // S.carnets : l'accès à chaque site se lit après les annonces.
  await page.waitForFunction(() => typeof S !== "undefined" && S.pret && S.carnets);
  return { page, ctx, erreurs };
}
const lignesPlus = (page) => page.evaluate(() => [...document.querySelectorAll("#voile .ligne-plus")].map((b) => b.firstChild.textContent.trim()));

try {
  // ── Module coupé : tout comme avant ─────────────────────────────
  console.log("Module apparence coupé");
  MODULES = COUPE;
  {
    const { page, ctx, erreurs } = await entrer(ADMIN);
    cas("coupé : ni apparence.css ni apparence.js", await page.evaluate(() => !document.querySelector('link[href="app/apparence.css"], script[src="app/apparence.js"], script[src="app/apparence-tete.js"]')));
    cas("coupé : <html> sans data-mode ni data-teinte", await page.evaluate(() => !document.documentElement.hasAttribute("data-mode") && !document.documentElement.hasAttribute("data-teinte")));
    await page.click('.rail-liens [data-a="reglages"]');
    cas("coupé, admin : l'ancienne fenêtre Réglages (les sites, puis le cadenas)", await page.evaluate(() => document.querySelectorAll("#voile .site-reglage").length === 3 && !document.querySelector("#voile .r-fen") && [...document.querySelectorAll("#voile .section")].map((s) => s.textContent).join("|") === "Qui peut voir les sites|Cadenas des annonces"));
    cas("coupé, admin : Copier reste un bouton", await page.locator('#voile button.btn[data-a="copier-mdp"]').count() > 0 || await page.evaluate(() => Object.values(REGLAGES.sites).every((s) => s.ouvert)));
    await page.evaluate(() => { fermer(); A.aller("parametres"); });
    await page.evaluate(() => { fermer(); A.ouvrir(BIENS.find((b) => b.statut === "enligne").slug); });
    cas("coupé : les boutons gardent leur flèche (« PDF ↓ », « Voir sur le site ↗ »)", (await page.textContent("#pdf-bouton")).trim() === "PDF ↓"
      && (await page.locator("#vue .voir-site").count() === 0 || (await page.textContent("#vue .voir-site")).trim() === "Voir sur le site ↗"));
    await page.evaluate(() => A.aller("parametres"));
    cas("coupé, admin : les Paramètres d'avant (bascules en petit, aucune grille repensée)", await page.evaluate(() => !document.querySelector(".parametres.pa, .pa-ligne, .pa-bloc")
      && document.querySelectorAll(".parametres .param").length > 0 && !!document.querySelector('.choix-groupe.petit [data-a="param"][data-k="reactions"]')));
    cas("coupé, admin : aucune erreur dans la page", !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }
  {
    const { page, ctx, erreurs } = await entrer(ADMIN, undefined, undefined, { vues: false });
    await page.waitForTimeout(1500);
    cas("coupé : aucune annonce des nouveautés à la première connexion", await page.evaluate(() => !document.querySelector(".nv-voile, .nv-fen") && localStorage.getItem("fsp-nouveautes-vues") === null));
    cas("coupé : aucune erreur dans la page (première connexion)", !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }
  {
    const { page, ctx } = await entrer(COURTIER);
    await page.click('.rail-liens [data-a="reglages"]');
    cas("coupé, courtier : Réglages reste réservé à l'admin", (await page.textContent("#toast")).includes("Réservé") && await page.evaluate(() => document.querySelector("#voile").hidden));
    await ctx.close();
  }
  {
    const { page, ctx } = await entrer(ADMIN, { width: 390, height: 844 });
    await page.click('#bas [data-a="plus"]');
    const l = await lignesPlus(page);
    cas("coupé, téléphone admin : « Réglages des sites » dans Plus, pas « Réglages »", l.includes("Réglages des sites") && !l.includes("Réglages"), l.join(", "));
    await ctx.close();
  }
  {
    const { page, ctx } = await entrer(COURTIER, { width: 390, height: 844 });
    await page.click('#bas [data-a="plus"]');
    const l = await lignesPlus(page);
    cas("coupé, téléphone courtier : ni l'un ni l'autre dans Plus", !l.some((x) => x.startsWith("Réglages")), l.join(", "));
    await ctx.close();
  }

  // ── Module allumé ───────────────────────────────────────────────
  console.log("Module apparence allumé");
  MODULES = ALLUME;
  {
    const { page, ctx, erreurs } = await entrer(COURTIER);
    cas("allumé, courtier : le lien Réglages est là", await page.isVisible('.rail-liens [data-a="reglages"]'));
    await page.evaluate(() => A.ouvrir(BIENS.find((b) => b.statut === "enligne").slug));
    cas("allumé : les boutons perdent leur flèche (« PDF », « Voir sur le site »), les flèches des photos restent", (await page.textContent("#pdf-bouton")).trim() === "PDF"
      && (await page.locator("#vue .voir-site").count() === 0 || (await page.textContent("#vue .voir-site")).trim() === "Voir sur le site")
      && (await page.locator('#vue [data-a="photo-pas"]').count() === 0 || (await page.textContent('#vue [data-a="photo-pas"][data-v="1"]')).trim() === "→"));
    await page.evaluate(() => A.retour());

    await page.click('.rail-liens [data-a="reglages"]');
    cas("allumé, courtier : Réglages s'ouvre, sur l'Apparence seule", await page.evaluate(() => !!document.querySelector("#voile .r-fen.seule") && document.querySelectorAll("#voile .r-pli").length === 0
      && [...document.querySelectorAll("#voile .r-lab")].map((x) => x.textContent).join("|") === "Mode|Couleur"));
    cas("allumé, courtier : trois modes, cinq couleurs, Clair et Bleu pressés", await page.evaluate(() => document.querySelectorAll('#voile [data-a="r-mode"]').length === 3 && document.querySelectorAll('#voile [data-a="r-teinte"] .pastille').length === 5
      && document.querySelector('#voile [data-a="r-mode"][aria-pressed="true"]').dataset.v === "clair" && document.querySelector('#voile [data-a="r-teinte"][aria-pressed="true"]').dataset.v === "bleu"));
    await page.click('#voile [data-a="r-mode"][data-v="sombre"]');
    await page.waitForFunction(() => document.documentElement.dataset.mode === "sombre");
    cas("Sombre pose data-mode et se garde sur l'appareil", await page.evaluate(() => JSON.parse(localStorage.getItem("fsp-apparence")).mode === "sombre"
      && document.querySelector('#voile [data-a="r-mode"][aria-pressed="true"]').dataset.v === "sombre"));
    const accent = () => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue("--accent").trim().toLowerCase());
    const avant = await accent();
    await page.click('#voile [data-a="r-teinte"][data-v="bordeaux"]');
    cas("la couleur change --accent (Bordeaux, en sombre)", (await accent()) === "#e8939e" && avant !== "#e8939e", avant + " puis " + await accent());
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && S.pret && S.carnets);
    cas("Sombre et Bordeaux survivent au rechargement", await page.evaluate(() => document.documentElement.dataset.mode === "sombre" && document.documentElement.dataset.teinte === "bordeaux"));
    // La déconnexion efface le stockage du site (Clear-Site-Data) : le choix survit par son cookie.
    await page.evaluate(() => A["deconnexion-ok"]());
    await page.waitForURL(/\/gestion\/connexion/);
    cas("après la déconnexion, la connexion reste en sombre et Bordeaux", await page.evaluate(() => document.documentElement.dataset.mode === "sombre" && document.documentElement.dataset.teinte === "bordeaux"));
    await page.fill('input[name="email"]', COURTIER);
    await page.fill('input[name="pass"]', MDP);
    await Promise.all([page.waitForURL(/\/gestion\/$/), page.locator('#formulaire [type="submit"]').click()]);
    await page.waitForFunction(() => typeof S !== "undefined" && S.pret && S.carnets);
    cas("…et la gestion aussi, à la reconnexion", await page.evaluate(() => document.documentElement.dataset.mode === "sombre" && document.documentElement.dataset.teinte === "bordeaux"));
    await page.click('.rail-liens [data-a="reglages"]');
    await page.click('#voile [data-a="r-mode"][data-v="clair"]');
    await page.click('#voile [data-a="r-teinte"][data-v="bleu"]');
    await page.waitForFunction(() => document.documentElement.dataset.mode === "clair");
    cas("en clair et Bleu, --accent revient à celui d'origine", (await accent()) === "#2a5db0");
    cas("allumé, courtier : aucune erreur dans la page", !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }
  {
    const { page, ctx, erreurs } = await entrer(ADMIN);
    // Entre 641 et 1099 px, les Paramètres passent en une colonne, comme avant : la partie garde sa largeur.
    await page.setViewportSize({ width: 1024, height: 800 });
    await page.evaluate(() => A.aller("parametres"));
    cas("allumé, 1024 px : la partie des Paramètres prend la largeur, sous le menu", await page.evaluate(() => document.querySelector(".parametres.pa > section").getBoundingClientRect().width > 500));
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.evaluate(() => A.aller("portefeuille"));
    await page.click('.rail-liens [data-a="reglages"]');
    cas("allumé, admin : Réglages tient dans 1440 × 900 sans défiler, sites repliés", await page.evaluate(() => { const f = document.querySelector("#voile .fenetre"); return f.scrollHeight <= f.clientHeight; }));
    cas("allumé, admin : Apparence, puis Genève, Dubaï, Marbella et le cadenas, repliés", await page.evaluate(() => [...document.querySelectorAll("#voile .r-pli")].map((p) => p.dataset.pli + (p.classList.contains("ouvert") ? "+" : "")).join(",") === "geneve,dubai,marbella,cadenas"));
    // Réglages ouvert avant la fin du chargement : la fenêtre se refait une fois le rôle connu.
    await page.addInitScript(() => document.addEventListener("DOMContentLoaded", () => { window.__avantPret = !S.pret; A.reglages(); }));
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && S.pret && S.carnets);
    await page.waitForFunction(() => document.querySelectorAll("#voile .r-pli").length === 4, null, { timeout: 3000 }).catch(() => {});
    cas("allumé, admin : Réglages ouvert avant le chargement montre ensuite les sites et le cadenas", await page.evaluate(() => window.__avantPret === true && !document.querySelector("#voile").hidden && document.querySelectorAll("#voile .r-pli").length === 4));
    cas("allumé, admin : Genève montre le vrai domaine", (await page.textContent('#voile .r-pli[data-pli="geneve"] .r-dom')) === "fspgeneva.com");
    cas("allumé, admin : ni « Qui peut voir les sites » ni séparateur", await page.evaluate(() => !document.querySelector("#voile").textContent.includes("Qui peut voir les sites") && !document.querySelector("#voile .section")));
    await page.click('#voile [data-a="r-pli"][data-v="dubai"]');
    cas("un accordéon s'ouvre au clic", await page.evaluate(() => document.querySelector('.r-pli[data-pli="dubai"]').classList.contains("ouvert") && document.querySelector('[data-a="r-pli"][data-v="dubai"]').getAttribute("aria-expanded") === "true"));
    await page.check('#voile [data-a="porte"][data-k="dubai"]');
    await page.waitForFunction(() => REGLAGES.sites.dubai.ouvert === false && document.querySelector("#mdp-dubai"));
    cas("Avec mot de passe : le geste d'avant, l'accordéon reste ouvert, Copier en icône dans le champ", await page.evaluate(() => document.querySelector('.r-pli[data-pli="dubai"]').classList.contains("ouvert")
      && !!document.querySelector('#voile .r-champ #mdp-dubai + .r-copier[data-a="copier-mdp"][data-v="dubai"]') && !!document.querySelector('#voile .btn[data-a="generer"][data-v="dubai"]')));
    // Décocher ouvre le site à tout le monde : confirmé d'abord, et la fenêtre Réglages revient avec Dubaï ouvert.
    const deplie = () => page.evaluate(() => !!document.querySelector('#voile .r-pli.ouvert[data-pli="dubai"]') && REGLAGES.sites.dubai.ouvert === false && document.querySelector('#voile [data-a="porte"][data-k="dubai"]').checked);
    await page.click('#voile [data-a="porte"][data-k="dubai"]');
    cas("décocher « Avec mot de passe » demande une confirmation", (await page.textContent("#f-titre")) === "Rendre le site Dubaï visible par tout le monde\u00a0?" && await page.evaluate(() => REGLAGES.sites.dubai.ouvert === false));
    await page.click('#voile [data-a="porte-non"]');
    cas("« Annuler » revient aux Réglages, Dubaï ouvert et la case cochée", await deplie());
    // Les réglages des sites pas encore lus (V2.23.2) : aucun site ne se montre, il paraîtrait ouvert, et le cocher
    // changerait son mot de passe.
    const mdpDubai = await page.inputValue("#mdp-dubai");
    let lacherAcces;
    const accesRetenus = new Promise((ok) => { lacherAcces = ok; });
    await page.route("**/api/gestion/acces", async (r) => { await accesRetenus; await r.continue(); });
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && S.pret && !document.querySelector("#voile").hidden);
    await page.waitForTimeout(300);
    cas("Réglages ouvert avant la lecture des accès : l'Apparence seule, aucun site", await page.evaluate(() => !S.carnets && document.querySelectorAll('#voile [data-a="r-mode"]').length === 3 && document.querySelectorAll("#voile .r-pli").length === 0));
    lacherAcces();
    await page.waitForSelector('#voile .r-pli[data-pli="dubai"]', { state: "attached", timeout: 5000 }).catch(() => {});
    await page.waitForFunction(() => S.carnets);
    cas("…puis les sites, Dubaï sous son mot de passe, le même", await page.evaluate(() => document.querySelectorAll("#voile .r-pli").length === 4 && document.querySelector('#voile [data-a="porte"][data-k="dubai"]').checked)
      && await page.inputValue("#mdp-dubai") === mdpDubai);
    await page.unroute("**/api/gestion/acces");
    await page.click('#voile [data-a="r-pli"][data-v="dubai"]');
    // Le serveur refuse : la case revient à ce qui est enregistré.
    await page.route("**/api/gestion/**", (route) => (route.request().method() === "GET" ? route.continue() : route.fulfill({ status: 500, contentType: "application/json", body: '{"erreur":"Refus d’essai"}' })));
    await page.click('#voile [data-a="verrou"][data-k="dubai"]');
    await page.waitForFunction(() => !document.querySelector("#toast").hidden && !document.body.classList.contains("occupe"));
    cas("un refus du serveur décoche « Fiches verrouillées »", await page.evaluate(() => !document.querySelector('#voile [data-a="verrou"][data-k="dubai"]').checked && !REGLAGES.verrous.dubai));
    await page.unroute("**/api/gestion/**");
    await page.click('#voile [data-a="porte"][data-k="dubai"]');
    await page.click('#voile [data-a="porte-ok"]');
    await page.waitForFunction(() => REGLAGES.sites.dubai.ouvert === true);
    cas("confirmé, le site s'ouvre à tout le monde et la case se décoche", await page.evaluate(() => !document.querySelector('#voile [data-a="porte"][data-k="dubai"]').checked && !document.querySelector("#mdp-dubai")));
    cas("allumé, admin : aucune erreur dans la page", !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }
  {
    // Les Paramètres d'Alix repensés (planches 11 à 33) : mêmes clés, mêmes sauvegardes. Les réglages qu'Alix n'applique
    // pas encore ne se montrent pas (revue du 23.12.2026) : leurs pages, prêtes, s'essaient ici en les faisant tous paraître.
    const { page, ctx, erreurs } = await entrer(ADMIN);
    const partie = async (t) => { await page.evaluate((t) => { partiesReliees = () => PARAMETRES; A.aller("parametres"); A.partie(String(PARAMETRES.findIndex(([x]) => x === t))); }, t); await page.waitForSelector(".parametres.pa"); };
    const blocs = () => page.evaluate(() => [...document.querySelectorAll(".pa-bloc h3")].map((h) => h.firstChild.textContent).join("|"));
    const attendus = { "Ses réponses": "Ses vocaux|Ses messages", "Ce qu’elle fait seule": "Ses gestes|Dans WhatsApp", "Les partenaires": "Accès de chaque partenaire|Ce qu’elle leur dit|Ce qu’elle leur propose",
      "Le suivi": "Ce qu’elle lui transmet|Ses rendez-vous et ses silences", "Sa mémoire": "Ce qu’elle a retenu|Rappels programmés" };
    for (const [t, b] of Object.entries(attendus)) { await partie(t); cas(`repensé : ${t}, ses blocs`, (await blocs()) === b, await blocs()); }
    for (const t of ["Sa voix", "Les visiteurs des sites", "Qui lui parle", "Son intelligence"]) {
      await partie(t);
      cas(`harmonisé : ${t}, chaque réglage en ligne, commandes de 320 px`, await page.evaluate(() => { const c = [...document.querySelectorAll(".pa-ligne > .pa-cmd")]; return c.length > 0 && c.every((x) => Math.round(x.getBoundingClientRect().width) === 320); }));
    }
    await partie("Ses réponses");
    const reactions = '.pa-oui [data-a="param"][data-k="reactions"]';
    cas("un oui ou non est une case, plus de petite bascule", await page.locator(reactions).count() === 1 && await page.isChecked(reactions) && !await page.locator(".choix-groupe.petit").count());
    await page.uncheck(reactions);
    await page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Enregistré"));
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && S.pret && S.carnets);
    await partie("Ses réponses");
    cas("une case s'enregistre (décochée, relue après rechargement)", !(await page.isChecked(reactions)));
    await page.check(reactions);
    await page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Enregistré"));
    await partie("Ce qu’elle fait seule");
    cas("la grille des gestes : sept lignes de trois cases", await page.locator(".pa-gestes .pa-geste:not(.pa-gestes-tete)").count() === 7 && await page.locator(".pa-case").count() === 21);
    await page.click('.pa-case[data-k="creer"][data-v="jamais"]');
    cas("la grille des gestes enregistre (même chemin qu'avant)", await page.evaluate(() => PARAM.creer === "jamais" && document.querySelectorAll('.pa-case[data-k="creer"][aria-pressed="true"]').length === 1
      && document.querySelector('.pa-case[data-k="creer"][aria-pressed="true"]').dataset.v === "jamais" && document.querySelector("#toast").textContent === PAS_ENCORE));
    await partie("Sa mémoire");
    await page.evaluate(() => { LISTES.rappels.push({ nom: "Rappel d’essai", quand: "Lundi à 9 h" }); rendre(); });
    await page.click('[data-a="pa-souvenir"]');
    await page.fill("#pa-souvenir", "Souvenir d’essai");
    await page.click('[data-a="pa-souvenir-ok"]');
    cas("un souvenir s'ajoute en ligne, daté, avec son compte", await page.evaluate(() => document.querySelector(".pa-ligne-datee .pa-nom").firstChild.textContent === "Souvenir d’essai"
      && /\d{4}/.test(document.querySelector(".pa-ligne-datee .pa-sous").textContent) && document.querySelector(".pa-bloc h3 sup").textContent === "1"));
    await page.uncheck('.pa-oui [data-k="memoire"]');
    cas("sur Non, la mémoire grise les souvenirs, pas les rappels", await page.evaluate(() => { const [s, r] = document.querySelectorAll(".pa-bloc");
      return s.getAttribute("aria-disabled") === "true" && s.inert && !r.hasAttribute("aria-disabled") && !r.inert && getComputedStyle(r).opacity === "1"; }));
    await page.check('.pa-oui [data-k="memoire"]');
    cas("sur Oui, les souvenirs reviennent", await page.evaluate(() => !document.querySelector('.pa-bloc[aria-disabled="true"]')));
    await partie("Les partenaires");
    await page.uncheck('.pa-oui [data-k="partenaires"]');
    cas("sur Non, les trois blocs des partenaires se grisent", await page.locator('.pa-bloc[aria-disabled="true"][inert]').count() === 3);
    await page.check('.pa-oui [data-k="partenaires"]');
    cas("repensé : aucune erreur dans la page", !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }
  {
    // Sans choix enregistré, la page de connexion suit le mode du téléphone, page ouverte comprise (Julien, 24.12.2026).
    {
      const ctx = await navigateur.newContext({ colorScheme: "dark" });
      const cx = await ctx.newPage();
      const lu = () => cx.evaluate(() => document.documentElement.dataset.mode + " " + getComputedStyle(document.querySelector(".gauche")).backgroundColor + " " + document.querySelector("video.vue").src.split("/").pop());
      await cx.goto(ADRESSE + "/gestion/connexion");
      cas("connexion sans choix, téléphone en sombre : gris et vidéo du sombre", (await lu()) === "sombre rgb(27, 29, 32) geneve-sombre.mp4", await lu());
      await cx.emulateMedia({ colorScheme: "light" });
      await cx.waitForFunction(() => document.querySelector("video.vue").src.endsWith("/geneve.mp4"), null, { timeout: 5000 }).catch(() => {});
      cas("…et repasse en clair avec lui, page ouverte", (await lu()) === "clair rgb(246, 241, 234) geneve.mp4", await lu());
      await cx.emulateMedia({ colorScheme: "dark" });
      await cx.evaluate(() => localStorage.setItem("fsp-apparence", JSON.stringify({ mode: "clair", teinte: "bleu" })));
      await cx.reload();
      cas("connexion : « Clair » choisi dans la gestion reste clair sur un téléphone en sombre", (await lu()).startsWith("clair "), await lu());
      await ctx.close();
    }

    // Les nouveautés (planches 34 et 35) : première connexion sur un appareil en sombre.
    const { page, ctx, erreurs } = await entrer(ADMIN, { width: 1440, height: 900 }, "reduce", { vues: false, couleurs: "dark" });
    await page.waitForSelector(".nv-voile.ouvert", { timeout: 8000 });
    cas("nouveautés : l'annonce s'ouvre à la première connexion, modale", await page.evaluate(() => { const f = document.querySelector(".nv-fen");
      return f.getAttribute("role") === "dialog" && f.getAttribute("aria-modal") === "true" && f.contains(document.activeElement) && document.querySelector(".app").inert
        && localStorage.getItem("fsp-nouveautes-vues") === "1"; }));
    cas("nouveautés : en clair sur un appareil en sombre", await page.evaluate(() => matchMedia("(prefers-color-scheme: dark)").matches && !document.documentElement.dataset.mode
      && getComputedStyle(document.querySelector(".nv-fen")).backgroundColor === "rgb(255, 255, 255)"));
    cas("nouveautés : un seul bouton Essayer, Fermer, trois petites cases sans bouton", await page.evaluate(() => [...document.querySelectorAll(".nv-fen button")].map((b) => b.textContent).join("|") === "Fermer|Essayer"
      && document.querySelectorAll(".nv-case:not(.nv-grand)").length === 3 && !document.querySelector(".nv-case:not(.nv-grand) button, .nv-case:not(.nv-grand) a")));
    cas("nouveautés : le numéro est celui de la dernière version, comme sur le rail", await page.evaluate(() => document.querySelector(".nv-version").textContent === VERSIONS[0].numero));
    cas("nouveautés : les sites de la case Réglages sont ceux des Réglages", await page.evaluate(() => [...document.querySelectorAll(".nv-sites span")].map((s) => s.textContent).join(",") === SITES.map(([, n]) => n).join(",")));
    cas("nouveautés : ni « Nouveau » ni étincelle", await page.evaluate(() => !/\bNouveau\b/.test(document.body.innerText.replace(/Nouveautés/g, "")) && !document.querySelector(".nv-marque")));
    cas("nouveautés : l'aperçu est la gestion, en sombre, sans script", await page.evaluate(() => { const f = document.querySelector(".nv-apercu iframe");
      return f.getAttribute("sandbox") === "allow-same-origin" && f.contentDocument.documentElement.dataset.mode === "sombre" && !!f.contentDocument.querySelector(".app .rail"); }));
    await page.keyboard.press("Escape");
    await page.waitForFunction(() => !document.querySelector(".nv-voile"));
    cas("nouveautés : Échap la ferme et rend la page", await page.evaluate(() => !document.querySelector(".app").inert && document.querySelector("#voile").hidden));
    await page.evaluate(() => sessionStorage.setItem("fsp-arrivee", "1"));
    await page.reload();
    await page.waitForFunction(() => typeof S !== "undefined" && S.pret && document.documentElement.classList.contains("arrivee"));
    await page.waitForTimeout(1500);
    cas("nouveautés : pas à la deuxième connexion", await page.evaluate(() => !document.querySelector(".nv-voile")));
    cas("nouveautés : aucune erreur dans la page", !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }
  {
    // Réservée aux comptes admin (Julien, 18.12.2026).
    const { page, ctx, erreurs } = await entrer(COURTIER, undefined, undefined, { vues: false });
    await page.waitForTimeout(1500);
    cas("nouveautés : un courtier ne la voit pas, et sa clé reste libre", await page.evaluate(() => !document.querySelector(".nv-voile, .nv-fen") && localStorage.getItem("fsp-nouveautes-vues") === null));
    cas("nouveautés, courtier : aucune erreur dans la page", !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }
  {
    const { page, ctx, erreurs } = await entrer(ADMIN, { width: 390, height: 844 }, "reduce", { vues: false });
    await page.waitForSelector(".nv-voile.ouvert", { timeout: 8000 });
    cas("nouveautés, téléphone : une feuille posée sur le bas", await page.evaluate(() => Math.round(document.querySelector(".nv-fen").getBoundingClientRect().bottom) === innerHeight));
    await page.click("[data-nv-essayer]");
    await page.waitForSelector("#voile .r-fen");
    cas("nouveautés : Essayer ferme l'annonce et ouvre Réglages sur l'Apparence", await page.evaluate(() => !document.querySelector(".nv-voile") && !!document.querySelector('#voile .r-fen [data-a="r-mode"]')));
    await page.waitForFunction(() => document.documentElement.dataset.mode === "sombre", null, { timeout: 4000 }).catch(() => {});
    cas("…puis passe en sombre, le focus sur Sombre", await page.evaluate(() => document.documentElement.dataset.mode === "sombre" && document.activeElement.dataset.v === "sombre"));
    cas("nouveautés, téléphone : aucune erreur dans la page", !erreurs.length, erreurs.join(" | "));
    await ctx.close();
  }
  {
    // La vague, à vitesse normale : elle finit sur le mode choisi et rend la page.
    const { page, ctx } = await entrer(ADMIN, { width: 1440, height: 900 }, "no-preference");
    await page.click('.rail-liens [data-a="reglages"]');
    await page.click('#voile [data-a="r-mode"][data-v="sombre"]');
    await page.waitForFunction(() => document.documentElement.dataset.mode === "sombre" && !document.documentElement.classList.contains("k-bascule"), null, { timeout: 6000 });
    cas("la vague finit en sombre et rend la main", await page.evaluate(() => !document.documentElement.style.getPropertyValue("--k-vr")));
    await ctx.close();
  }
  {
    const { page, ctx } = await entrer(COURTIER, { width: 390, height: 844 });
    await page.click('#bas [data-a="plus"]');
    const l = await lignesPlus(page);
    cas("allumé, téléphone courtier : « Réglages » dans Plus", l.includes("Réglages") && !l.includes("Réglages des sites"), l.join(", "));
    cas("allumé, téléphone : dans Plus, le nombre en 11 px, à 4 px du libellé (planche 8)", await page.evaluate(() => [...document.querySelectorAll("#voile .ligne-plus sup")].every((n) => {
      const r = document.createRange(); r.selectNodeContents(n.parentElement.firstChild);
      return getComputedStyle(n).fontSize === "11px" && Math.round(n.getBoundingClientRect().left - r.getBoundingClientRect().right) === 4;
    }) && document.querySelectorAll("#voile .ligne-plus sup").length > 0));
    await page.click('#voile [data-a="plus-reglages"]');
    cas("…qui ouvre Réglages sur l'Apparence", await page.isVisible("#voile .r-fen.seule"));
    await ctx.close();
  }
} finally {
  await navigateur.close();
  serveur.close();
}

console.log(`\n${reussis} réussis, ${echecs.length} en échec`);
if (echecs.length) { console.log(echecs.map((e) => "  - " + e).join("\n")); process.exit(1); }
process.exit(0);
