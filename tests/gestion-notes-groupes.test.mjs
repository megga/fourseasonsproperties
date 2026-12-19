// Les groupes de l'espace Notes (Notes façon Mac, 15.12.2026), dans un vrai navigateur (Playwright, Chromium), contre
// les vraies routes (gestion/notes.mjs) : au bureau (1440 × 900), les groupes dans la colonne de gauche (« Nouveau
// groupe » puis « Grouper », le nom proposé, « Déplacer vers un groupe », le menu du groupe, Annuler, les refus du
// serveur) ; sur un iPhone simulé (390 px, écran tactile), l'écran « Dossiers », « Modifier », la feuille « Déplacer
// vers un groupe » et la sélection.
//
// node tests/gestion-notes-groupes.test.mjs ; CAPTURES=<dossier> garde les captures.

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

const HOTE = "https://gestion.fourseasonsproperties.ch";
const EMAIL = "essai@groupes.test";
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
      return new Response(fs.readFileSync(f), { headers: { "content-type": TYPES[path.extname(f)] || "application/octet-stream" } });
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
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}
const att = (ms) => new Promise((r) => setTimeout(r, ms));
// Sans le Chromium de Playwright, le Chrome installé sur la machine.
const navigateur = await chromium.launch().catch(() => chromium.launch({ channel: "chrome" }));

// L'annonce des Nouveautés (module apparence, V2.15.0) s'ouvre une fois par appareil pour un admin : ce parcours teste
// autre chose, on la marque vue d'avance. gestion-apparence-navigateur teste l'annonce elle-même.
{
  const nvVueDAvance = () => { try { localStorage.setItem("fsp-nouveautes-vues", "1"); } catch (e) {} };
  const ouvrirPage = navigateur.newPage.bind(navigateur), ouvrirContexte = navigateur.newContext.bind(navigateur);
  navigateur.newPage = async (o) => { const p = await ouvrirPage(o); await p.addInitScript(nvVueDAvance); return p; };
  navigateur.newContext = async (o) => { const c = await ouvrirContexte(o); await c.addInitScript(nvVueDAvance); return c; };
}
const erreurs = [];

async function connecter(contexte) {
  const page = await contexte.newPage();
  page.on("pageerror", (e) => erreurs.push(e.message));
  await page.goto(ADRESSE + "/gestion/connexion");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="pass"]', MDP);
  await Promise.all([page.waitForURL(/\/gestion\/$/), page.locator('#formulaire [type="submit"]').click()]);
  await page.waitForFunction(() => typeof S !== "undefined" && S.pret);
  return page;
}
const outils = (page) => {
  const api = (m, c, corps) => page.evaluate(async ([m, c, corps]) => { const r = await fetch("/api/gestion" + c, { method: m, headers: { "Content-Type": "application/json" }, body: corps ? JSON.stringify(corps) : undefined }); return { statut: r.status, ...(await r.json().catch(() => ({}))) }; }, [m, c, corps]);
  const capture = async (nom) => { if (process.env.CAPTURES) await att(350), await page.screenshot({ path: path.join(process.env.CAPTURES, nom + ".png") }); };
  const liste = () => api("GET", "/notes");
  const noteSrv = async (id) => (await liste()).notes.find((n) => n.id === id);
  const centre = async (sel) => { const b = await page.locator(sel).first().boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
  const toastVu = (texte) => page.locator("#n-toast:not([hidden])", { hasText: texte }).waitFor({ timeout: 6000 }).then(() => true, () => false);
  const calme = () => page.waitForFunction(() => !document.querySelector(".n-fantome"), null, { timeout: 4000 }).then(() => att(250));
  // Les marges d'un groupe : chaque note à 16 px au moins de ses bords, 8 px au moins entre deux éléments.
  const marges = (sel) => page.evaluate((sel) => [...document.querySelectorAll(sel)].map((g) => {
    const rg = g.getBoundingClientRect(), notes = [...g.querySelectorAll(".n-carte, .n-carte-t, .n-pile")].map((c) => c.getBoundingClientRect());
    const tete = g.querySelector(".n-g-tete, .n-gt-tete, .n-tt-tete").getBoundingClientRect();
    let entre = 99;
    for (let i = 0; i < notes.length; i++) for (let j = i + 1; j < notes.length; j++) {
      const a = notes[i], b = notes[j];
      const dx = Math.max(b.left - a.right, a.left - b.right), dy = Math.max(b.top - a.bottom, a.top - b.bottom);
      entre = Math.min(entre, Math.max(dx, dy));
    }
    return { id: g.dataset.groupe, gauche: Math.min(...notes.map((r) => r.left - rg.left)), droite: Math.min(...notes.map((r) => rg.right - r.right)),
      bas: Math.min(...notes.map((r) => rg.bottom - r.bottom)), sousTete: Math.min(...notes.map((r) => r.top - tete.bottom)), entre, vide: rg.bottom - Math.max(...notes.map((r) => r.bottom)), n: notes.length };
  }), sel);
  // L'écart vertical entre les blocs de la toile (grilles, groupes, rangées de tuiles).
  const ecartsBlocs = () => page.evaluate(() => { const b = [...document.querySelectorAll(".n-toile > *")].map((e) => e.getBoundingClientRect()); return b.slice(1).map((r, i) => r.top - b[i].bottom); });
  // Le délai d'allumage, mesuré dans la page : du premier passage du pointeur sur la carte à son contour.
  const chrono = (id) => page.evaluate((id) => {
    const c = () => document.querySelector(`[data-carte="${id}"]`);
    window.__chrono = { entree: 0, allume: 0 };
    const sur = (e) => { if (!__chrono.entree) { const el = document.elementFromPoint(e.clientX, e.clientY); if (el && el.closest(`[data-carte="${id}"]`)) __chrono.entree = performance.now(); } };
    document.addEventListener("pointermove", sur, true);
    const mo = new MutationObserver(() => { if (!__chrono.allume && c() && c().classList.contains("n-vise")) { __chrono.allume = performance.now(); mo.disconnect(); document.removeEventListener("pointermove", sur, true); } });
    mo.observe(document.body, { subtree: true, attributes: true, attributeFilter: ["class"] });
  }, id);
  const delai = () => page.evaluate(() => __chrono.entree && __chrono.allume ? Math.round(__chrono.allume - __chrono.entree) : -1);
  return { api, capture, liste, noteSrv, centre, toastVu, calme, marges, ecartsBlocs, chrono, delai };
};
const sansSignes = (page) => page.evaluate(() => !/[·\[\]]/.test(document.querySelector("#vue").innerText + (document.querySelector("#n-tel-calque") || { innerText: "" }).innerText + (document.querySelector("#n-toast") || { innerText: "" }).innerText));

try {
  /* ─── Le bureau : trois colonnes, les groupes dans la colonne de gauche ─── */
  console.log("Les groupes au bureau");
  const ctxB = await navigateur.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await connecter(ctxB);
  const { api, capture, noteSrv, liste, toastVu } = outils(page);
  const cree = async (texte, epinglee) => (await api("POST", "/notes", { texte, ...(epinglee ? { epinglee: true } : {}) })).note.id;
  const A1 = await cree("Appels du jour\n[x] Notaire pour la promesse\n[] Relancer la famille Martin", true);
  const B = await cree("Rappeler le notaire\nPour la promesse de l’attique, avant vendredi.");
  const C = await cree("Visite Conches samedi\n10 h avec la famille Martin. Prendre les clés du garage.");
  const D = await cree("Famille Martin, budget 3,2 M\nMaison de 5 pièces au moins, avec jardin.");
  const E = await cree("Mme Keller\nCherche un immeuble de rendement entre 4 et 6 %.");
  const F = await cree("À faire\nPlans à demander à l’architecte.");
  await page.evaluate(() => A.aller("notes"));
  await page.waitForFunction(() => ESPACE_NOTES.charge && document.querySelectorAll("#n-liste .n-ln").length >= 6);
  const ligne = (id) => `#n-liste [data-carte="${id}"]`;
  const dosG = (gid) => `#n-nav .n-grow[data-groupe="${gid}"]`;
  const ouvrirMenuG = async (gid) => { await page.hover(dosG(gid)); await page.click(`${dosG(gid)} [data-a="n-g-menu"]`); await page.waitForSelector("#n-calque .n-g-pop"); };

  cas("la colonne de gauche : « Groupes » et « Nouveau groupe », sans groupe encore", (await page.textContent("#n-nav")).includes("Groupes")
    && (await page.textContent('#n-nav [data-a="n-g-creer"]')).trim() === "Nouveau groupe" && await page.locator("#n-nav .n-grow").count() === 0);

  // « Nouveau groupe » : on choisit les notes, puis « Grouper ».
  await page.click('#n-nav [data-a="n-g-creer"]');
  cas("« Nouveau groupe » : « Touchez les notes à grouper », « Grouper » éteint", (await page.textContent("#n-selbar .n-sel-txt")) === "Touchez les notes à grouper"
    && await page.getAttribute("#n-selbar .n-sel-grouper", "aria-disabled") === "true" && (await page.textContent('.n-col-liste [data-a="n-sel"]')).trim() === "OK");
  await page.click(ligne(B)); await page.click(ligne(C));
  cas("deux notes cochées : « 2 notes choisies »", (await page.textContent("#n-selbar .n-sel-txt")) === "2 notes choisies" && await page.locator('#n-liste .n-ln[aria-pressed="true"]').count() === 2);
  await page.click("#n-selbar .n-sel-grouper");
  cas("« Grouper » : « Groupe créé »", await toastVu("Groupe créé"));
  await page.waitForSelector("#n-g-nom");
  cas("le groupe naît avec les deux notes, s'ouvre, et le titre de la première note est proposé et choisi", await page.evaluate(() => {
    const i = document.querySelector("#n-g-nom");
    return document.activeElement === i && i.value === "Rappeler le notaire" && i.selectionStart === 0 && i.selectionEnd === i.value.length;
  }) && await page.evaluate(([b, c]) => { const g = ESPACE_NOTES.liste.find((n) => n.id === b).groupe; return !!g && ESPACE_NOTES.dossier === g && ESPACE_NOTES.liste.find((n) => n.id === c).groupe === g; }, [B, C]));
  await page.keyboard.type("Affaires");
  await page.keyboard.press("Enter");
  const gid = (await noteSrv(B)).groupe;
  await page.waitForFunction((g) => document.querySelector(`#n-nav .n-grow[data-groupe="${g}"] .n-dos-nom`)?.textContent === "Affaires", gid);
  cas("le nom part au serveur ; les deux notes sont dans le groupe, au serveur aussi", !!gid && (await noteSrv(C)).groupe === gid && (await liste()).groupes.find((x) => x.id === gid)?.nom === "Affaires");
  cas("le dossier du groupe : son rond, son nom et son nombre", (await page.textContent(`${dosG(gid)} .nb`)) === "2" && await page.locator(`${dosG(gid)} .n-rond`).count() === 1);
  cas("la liste du groupe montre ses deux notes, la première ouverte à droite", await page.locator("#n-liste .n-ln").count() === 2 && await page.evaluate(([b, c]) => [b, c].includes(ESPACE_NOTES.choix), [B, C]));
  cas("dans le dossier du groupe, les lignes ne répètent pas le groupe", await page.locator("#n-liste .n-ln-g").count() === 0);
  await capture("groupes-1-bureau-groupe");
  await page.click('#n-nav [data-a="n-dossier"][data-v="tout"]');
  cas("dans « Toutes les notes », une note groupée porte le rond et le nom de son groupe", (await page.textContent(ligne(B) + " .n-ln-g")).trim() === "Affaires" && await page.locator(ligne(D) + " .n-ln-g").count() === 0);

  // « Annuler » juste après la création.
  await page.click('#n-nav [data-a="n-g-creer"]');
  await page.click(ligne(D)); await page.click(ligne(E));
  await page.click("#n-selbar .n-sel-grouper");
  await toastVu("Groupe créé");
  await page.keyboard.press("Escape");
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForFunction(([d, e]) => ESPACE_NOTES.liste.every((n) => (n.id !== d && n.id !== e) || !n.groupe), [D, E]);
  cas("« Annuler » après la création : les deux notes redeviennent libres, au serveur aussi, le dossier part", (await noteSrv(D)).groupe == null && (await noteSrv(E)).groupe == null
    && await page.locator("#n-nav .n-grow").count() === 1);
  if ((await page.evaluate(() => ESPACE_NOTES.dossier)) !== "tout") await page.click('#n-nav [data-a="n-dossier"][data-v="tout"]');

  // « Déplacer vers un groupe » depuis la barre de la note.
  await page.click(ligne(F));
  cas("la barre de la note : « Sans groupe » à gauche", (await page.textContent("#n-note .n-bn-g")).trim() === "Sans groupe");
  await page.click('#n-note [data-a="n-panneau"][data-v="plus"]');
  await page.click('#n-calque [data-a="n-panneau-aller"][data-v="deplacer"]');
  const dep = await page.evaluate((gid) => { const p = document.querySelector("#n-calque .n-pop-deplacer"); return { texte: p.innerText, rond: !!p.querySelector(`[data-v$="|${gid}"] .n-rond`) }; }, gid);
  cas("« Déplacer vers un groupe » : le groupe avec son rond et son nombre, puis « Nouveau groupe »", /Affaires\s*2/.test(dep.texte) && dep.texte.includes("Nouveau groupe") && dep.rond && !dep.texte.includes("Retirer du groupe"));
  await page.click(`#n-calque [data-a="n-g-entrer"][data-v="${F}|${gid}"]`);
  cas("choisi dans la liste : « Ajoutée à Affaires », la barre le dit", await toastVu("Ajoutée à Affaires") && (await noteSrv(F)).groupe === gid
    && await page.waitForFunction(() => document.querySelector("#n-note .n-bn-g")?.textContent.trim() === "Affaires", null, { timeout: 3000 }).then(() => true, () => false));
  await page.click('#n-note [data-a="n-panneau"][data-v="plus"]');
  await page.click('#n-calque [data-a="n-panneau-aller"][data-v="deplacer"]');
  cas("le groupe de la note est marqué « Ici », avec « Retirer du groupe »", (await page.textContent(`#n-calque [data-a="n-g-entrer"][data-v="${F}|${gid}"]`)).includes("Ici")
    && await page.locator('#n-calque [data-a="n-g-retirer"]').count() === 1);
  await page.click('#n-calque [data-a="n-g-retirer"]');
  cas("« Retirer du groupe » : « Retirée de Affaires »", await toastVu("Retirée de Affaires") && (await noteSrv(F)).groupe == null);
  await page.keyboard.press("Escape");
  // « Nouveau groupe » depuis « Déplacer vers un groupe » : un groupe d'une note.
  await page.click(ligne(E));
  await page.click('#n-note [data-a="n-panneau"][data-v="plus"]');
  await page.click('#n-calque [data-a="n-panneau-aller"][data-v="deplacer"]');
  await page.click(`#n-calque [data-a="n-g-nouveau"][data-v="${E}"]`);
  cas("« Nouveau groupe » depuis la note : « Groupe créé », le nom proposé à l'écriture", await toastVu("Groupe créé") && await page.waitForSelector("#n-g-nom").then(() => true)
    && (await page.inputValue("#n-g-nom")) === "Mme Keller" && !!(await noteSrv(E)).groupe);
  const gE = (await noteSrv(E)).groupe;
  await page.keyboard.press("Enter");
  await page.waitForSelector(dosG(gE));

  // Le menu du groupe.
  await ouvrirMenuG(gid);
  const menu = await page.evaluate(() => document.querySelector("#n-calque .n-g-pop").innerText.replace(/\s+/g, " ").trim());
  cas("le menu du groupe : les six teintes, Renommer, Dégrouper, Supprimer le groupe", menu === "Renommer Dégrouper Supprimer le groupe" && await page.locator("#n-calque .n-teinte").count() === 6);
  await capture("groupes-2-menu-groupe");
  await page.click('#n-calque [data-a="n-g-teinte"][data-v$="|3"]');
  await page.waitForFunction((g) => document.querySelector(`#n-nav .n-grow[data-groupe="${g}"] .n-dos`)?.classList.contains("n-t3"), gid, { timeout: 3000 }).catch(() => {});
  cas("une teinte choisie : le rond la prend, le serveur la garde", (await liste()).groupes.find((x) => x.id === gid).teinte === 3
    && await page.evaluate((g) => document.querySelector(`#n-nav .n-grow[data-groupe="${g}"] .n-dos`).classList.contains("n-t3"), gid));
  await page.keyboard.press("Escape");
  await ouvrirMenuG(gid);
  await page.click('#n-calque [data-a="n-g-renommer"]');
  await page.waitForSelector("#n-g-nom");
  await page.fill("#n-g-nom", "Affaires Martin");
  await page.keyboard.press("Enter");
  await page.waitForFunction((g) => document.querySelector(`#n-nav .n-grow[data-groupe="${g}"] .n-dos-nom`)?.textContent === "Affaires Martin", gid, { timeout: 3000 }).catch(() => {});
  cas("« Renommer » : le nom change dans la colonne et au serveur", (await liste()).groupes.find((x) => x.id === gid).nom === "Affaires Martin");
  const membresAvant = (await liste()).notes.filter((n) => n.groupe === gid).map((n) => n.id).sort();
  await ouvrirMenuG(gid);
  await page.click('#n-calque [data-a="n-g-degrouper"]');
  cas("« Dégrouper » : « Groupe défait », ses notes libres, le dossier part", await toastVu("Groupe défait") && (await liste()).notes.every((n) => n.groupe !== gid) && await page.locator(dosG(gid)).count() === 0);
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForSelector(dosG(gid));
  cas("« Annuler » après « Dégrouper » : le groupe revit avec ses notes", JSON.stringify((await liste()).notes.filter((n) => n.groupe === gid).map((n) => n.id).sort()) === JSON.stringify(membresAvant));
  await ouvrirMenuG(gid);
  await page.click('#n-calque [data-a="n-g-supprimer"]');
  cas("« Supprimer le groupe » demande confirmation", (await page.textContent("#n-calque .n-g-pop")).includes("Supprimer le groupe ?") && (await liste()).notes.filter((n) => n.groupe === gid).length === membresAvant.length);
  await page.click('#n-calque [data-a="n-g-supprimer-oui"]');
  cas("confirmé : « Groupe supprimé », ses notes à la corbeille, le dossier part", await toastVu("Groupe supprimé") && !(await liste()).notes.some((n) => n.groupe === gid) && await page.locator(dosG(gid)).count() === 0);
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForSelector(dosG(gid));
  cas("« Annuler » : les notes reviennent dans leur groupe", (await liste()).notes.filter((n) => n.groupe === gid).length === membresAvant.length);

  // La sélection : la corbeille de plusieurs notes, puis « Annuler ».
  await page.click('#n-nav [data-a="n-dossier"][data-v="tout"]');
  await page.click('.n-col-liste [data-a="n-sel"]');
  await page.click(ligne(D)); await page.click(ligne(B));
  await page.click("#n-selbar .n-sel-jeter");
  cas("la corbeille de la sélection : « 2 notes mises à la corbeille »", await toastVu("2 notes mises à la corbeille") && (await liste()).notes.every((n) => n.id !== D && n.id !== B));
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForFunction(([d, b]) => !!document.querySelector(`#n-liste [data-carte="${d}"]`) && !!document.querySelector(`#n-liste [data-carte="${b}"]`), [D, B]);
  cas("« Annuler » : elles reviennent, B dans son groupe, D libre", (await noteSrv(B)).groupe === gid && (await noteSrv(D)).groupe == null);
  // Recherche : la liste ne garde que les notes trouvées ; les dossiers ne bougent pas.
  await page.fill("#n-q", "Conches");
  await page.waitForFunction(() => document.querySelectorAll("#n-liste .n-ln").length === 1);
  cas("recherche : la liste ne garde que la note trouvée", (await page.getAttribute("#n-liste .n-ln", "data-carte")) === C);
  await page.fill("#n-q", "");
  await page.waitForFunction(() => document.querySelectorAll("#n-liste .n-ln").length >= 6);
  // La relecture d'une seconde : un groupe changé ailleurs arrive.
  await api("PUT", "/notes/groupes/" + gid, { nom: "Affaires de Cologny" });
  await page.waitForFunction((g) => document.querySelector(`#n-nav .n-grow[data-groupe="${g}"] .n-dos-nom`)?.textContent === "Affaires de Cologny", gid, { timeout: 4000 });
  cas("un nom changé ailleurs arrive par la relecture", true);
  // « Annuler » après « Dégrouper » quand une note du groupe est à la corbeille : seules les autres reviennent.
  const X1 = await cree("Dossier Keller\nLes baux à relire."), X2 = await cree("Brouillon\nÀ jeter.");
  const gx = (await api("POST", "/notes/groupes", { notes: [X1, X2], nom: "Keller" })).groupe.id;
  await api("POST", `/notes/${X2}/corbeille`);
  await page.waitForFunction(([gx, x2]) => !!document.querySelector(`#n-nav .n-grow[data-groupe="${gx}"]`) && !document.querySelector(`#n-liste [data-carte="${x2}"]`), [gx, X2], { timeout: 4000 });
  await ouvrirMenuG(gx);
  await page.click('#n-calque [data-a="n-g-degrouper"]');
  await toastVu("Groupe défait");
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForSelector(dosG(gx));
  await att(300);
  const sx = await liste(), corb = (await api("GET", "/notes?corbeille=1")).notes.find((n) => n.id === X2);
  cas("« Annuler » après « Dégrouper », une note à la corbeille : le groupe revit avec les autres, sans refus", sx.groupes.some((x) => x.id === gx) && sx.notes.find((n) => n.id === X1).groupe === gx && corb && corb.groupe == null
    && await page.evaluate(() => document.querySelector("#toast").hidden));
  // Une erreur du serveur sur la teinte ou le nom : l'écran revient à l'état d'avant, avec le message.
  const refuser = (r) => r.request().method() === "PUT" ? r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erreur: "Refusé pour l'essai" }) }) : r.continue();
  await page.route(`**/api/gestion/notes/groupes/${gid}`, refuser);
  await ouvrirMenuG(gid);
  await page.click('#n-calque [data-a="n-g-teinte"][data-v$="|4"]');
  await page.waitForFunction(() => !document.querySelector("#toast").hidden, null, { timeout: 4000 });
  await page.waitForFunction((g) => document.querySelector(`#n-nav .n-grow[data-groupe="${g}"] .n-dos`)?.classList.contains("n-t3"), gid, { timeout: 4000 });
  cas("teinte refusée : la teinte d'avant revient, le message s'affiche", (await liste()).groupes.find((x) => x.id === gid).teinte === 3);
  await page.keyboard.press("Escape");
  await ouvrirMenuG(gid);
  await page.click('#n-calque [data-a="n-g-renommer"]');
  await page.waitForSelector("#n-g-nom");
  await page.fill("#n-g-nom", "Nom refusé");
  await page.keyboard.press("Enter");
  await page.waitForFunction((g) => document.querySelector(`#n-nav .n-grow[data-groupe="${g}"] .n-dos-nom`)?.textContent === "Affaires de Cologny", gid, { timeout: 4000 });
  cas("nom refusé : le nom d'avant revient", (await liste()).groupes.find((x) => x.id === gid).nom === "Affaires de Cologny");
  await page.unroute(`**/api/gestion/notes/groupes/${gid}`, refuser);
  // La corbeille de la sélection, refusée à la deuxième note : la première garde son « Annuler ».
  const J1 = await cree("À jeter un\nPremière."), J2 = await cree("À jeter deux\nDeuxième.");
  await page.waitForSelector(ligne(J2));
  const refuserJ2 = (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erreur: "Refusé pour l'essai" }) });
  await page.route(`**/api/gestion/notes/${J2}/corbeille`, refuserJ2);
  await page.click('.n-col-liste [data-a="n-sel"]');
  await page.click(ligne(J1)); await page.click(ligne(J2));
  await page.click("#n-selbar .n-sel-jeter");
  cas("corbeille de la sélection interrompue : « Note mise à la corbeille » pour celle déjà jetée", await toastVu("Note mise à la corbeille") && !(await liste()).notes.some((n) => n.id === J1) && (await liste()).notes.some((n) => n.id === J2));
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForSelector(ligne(J1));
  cas("« Annuler » la remet", (await liste()).notes.some((n) => n.id === J1));
  await page.unroute(`**/api/gestion/notes/${J2}/corbeille`, refuserJ2);
  if (await page.evaluate(() => ESPACE_NOTES.sel)) await page.click('.n-col-liste [data-a="n-sel"]');
  // Glisser une ligne (15.12.2026) : au bout à gauche, la corbeille ; à moitié, rien ; à droite, l'épingle ; dans la
  // corbeille, à droite, elle revient.
  const glisser = async (id, part, capt) => {
    const b = await page.locator(ligne(id)).boundingBox(), y = b.y + b.height / 2, x0 = b.x + b.width / 2;
    await page.mouse.move(x0, y); await page.mouse.down();
    for (let i = 1; i <= 12; i++) await page.mouse.move(x0 + (part * b.width * i) / 12, y);
    if (capt) await capture(capt);
    await page.mouse.up(); await att(450);
  };
  const G1 = await cree("À glisser\nUne note pour le geste.");
  await page.waitForSelector(ligne(G1));
  await glisser(G1, -0.3);
  cas("glisser à moitié vers la gauche : la ligne revient, la note reste", (await liste()).notes.some((n) => n.id === G1) && await page.locator(ligne(G1)).count() === 1 && !(await page.locator(".n-gl-fond").count()));
  await glisser(G1, 0.75);
  cas("glisser au bout vers la droite : la note est épinglée", await page.waitForFunction((s) => !!document.querySelector(s + " .n-ln-i"), ligne(G1), { timeout: 4000 }).then(() => true, () => false) && !!(await noteSrv(G1)).epinglee_le);
  await glisser(G1, -0.75, "groupes-glisser-bureau");
  cas("glisser au bout vers la gauche : « Note mise à la corbeille », la ligne part", await toastVu("Note mise à la corbeille") && !(await liste()).notes.some((n) => n.id === G1) && await page.locator(ligne(G1)).count() === 0);
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForSelector(ligne(G1));
  cas("« Annuler » la remet dans la liste", (await liste()).notes.some((n) => n.id === G1));
  await page.click(ligne(G1));
  cas("un clic simple ouvre toujours la note", await page.waitForFunction((id) => ESPACE_NOTES.choix === id, G1, { timeout: 3000 }).then(() => true, () => false));
  await glisser(G1, -0.75);
  await toastVu("Note mise à la corbeille");
  await page.click('#n-nav [data-a="n-dossier"][data-v="corb"]');
  await page.waitForSelector(ligne(G1));
  await glisser(G1, 0.75);
  cas("dans la corbeille, glisser au bout vers la droite : « Note remise »", await toastVu("Note remise") && (await liste()).notes.some((n) => n.id === G1));
  await page.click('#n-nav [data-a="n-dossier"][data-v="tout"]');
  cas("bureau : ni point médian ni crochets", await sansSignes(page));
  cas("bureau : rien ne déborde, l'écran ne défile pas", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight + 1)));
  await capture("groupes-3-bureau-fin");
  await ctxB.close();

  /* ─── L'iPhone : Dossiers, la liste, la note ─── */
  console.log("Les groupes sur l'iPhone");
  const ctxT = await navigateur.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const tel = await connecter(ctxT);
  const T = outils(tel);
  const lT = (id) => `#n-sections .n-ln[data-carte="${id}"]`;
  const L = await T.api("POST", "/notes", { texte: "Clés\nChez la régie, passer avant 17 h." });
  await tel.evaluate(() => A.aller("notes"));
  await tel.waitForFunction((l) => ESPACE_NOTES.charge && !!document.querySelector(".n-tel-dos") && ESPACE_NOTES.liste.some((n) => n.id === l), L.note.id);
  cas("iPhone : l'écran « Dossiers », « Modifier » en haut à droite, les groupes avec leur nombre", (await tel.textContent(".n-tel-dos .n-grand-titre")).trim() === "Dossiers"
    && (await tel.textContent('.n-haut [data-a="n-modifier"]')).trim() === "Modifier"
    && (await tel.textContent(`.n-tel-dos [data-groupe="${gid}"]`)).includes("Affaires de Cologny") && /\d/.test(await tel.textContent(`.n-tel-dos [data-groupe="${gid}"] .nb`)));
  await T.capture("groupes-iphone-1-dossiers");
  // Le menu d'un groupe : « Modifier », puis ses options.
  await tel.tap('.n-haut [data-a="n-modifier"]');
  await tel.tap(`.n-tel-dos [data-a="n-g-menu"][data-v="${gid}"]`);
  const mg = await tel.evaluate(() => document.querySelector("#n-tel-calque .n-g-menu").innerText.replace(/\s+/g, " ").trim());
  cas("iPhone : « Modifier » puis le menu du groupe : Renommer, Dégrouper, Supprimer le groupe, et les teintes", mg === "Renommer Dégrouper Supprimer le groupe" && await tel.locator("#n-tel-calque .n-teinte").count() === 6);
  await T.capture("groupes-iphone-2-menu-groupe");
  await tel.touchscreen.tap(8, 420); await att(150);
  cas("iPhone : un toucher à côté ferme le menu du groupe", await tel.locator("#n-tel-calque .n-g-menu").count() === 0);
  await tel.tap('.n-haut [data-a="n-modifier"]');
  // « Toutes les notes », puis une note et son menu.
  await tel.tap('.n-tel-dos [data-a="n-dossier"][data-v="tout"]');
  await tel.waitForSelector(".n-tel-liste");
  cas("iPhone : la liste a son titre, « Dossiers » pour revenir, « Sélectionner »", (await tel.textContent(".n-tel-liste .n-grand-titre")).trim() === "Toutes les notes"
    && (await tel.textContent('.n-haut [data-a="n-dossiers"]')).includes("Dossiers") && (await tel.textContent(".n-haut .n-btn-sel")).trim() === "Sélectionner");
  // Le doigt qui glisse une ligne (CDP, de vrais touchers) : au bout à gauche, la corbeille ; Annuler la remet.
  const cdp = await ctxT.newCDPSession(tel);
  const doigt = async (id, part, capt) => {
    await tel.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center" }), lT(id));
    const b = await tel.locator(lT(id)).boundingBox(), y = Math.round(b.y + b.height / 2), x0 = Math.round(b.x + b.width / 2);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: x0, y }] });
    for (let i = 1; i <= 12; i++) { await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x: Math.round(x0 + (part * b.width * i) / 12), y }] }); await att(16); }
    if (capt) await T.capture(capt);
    await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
    await att(450);
  };
  await doigt(L.note.id, -0.3);
  cas("iPhone : glisser à moitié, la ligne revient, la note reste", !!(await T.noteSrv(L.note.id)) && await tel.locator(lT(L.note.id)).count() === 1 && await tel.locator("#n-tel-calque .n-page").count() === 0);
  await doigt(L.note.id, -0.45, "groupes-iphone-glisser");
  await doigt(L.note.id, -0.75);
  cas("iPhone : glisser au bout vers la gauche, « Note mise à la corbeille »", await T.toastVu("Note mise à la corbeille") && !(await T.noteSrv(L.note.id)) && await tel.locator(lT(L.note.id)).count() === 0);
  await tel.tap('#n-toast [data-a="n-toast-annuler"]');
  await tel.waitForSelector(lT(L.note.id));
  cas("iPhone : « Annuler » la remet", !!(await T.noteSrv(L.note.id)));
  await tel.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center" }), lT(L.note.id));
  await tel.tap(lT(L.note.id));
  await tel.waitForSelector("#n-tel-calque .n-page");
  await tel.tap('#n-tel-calque .n-page [data-a="n-menu"]');
  cas("iPhone : le menu de la note, avec « Déplacer vers un groupe »", (await tel.textContent("#n-tel-calque .n-menu")).includes("Déplacer vers un groupe"));
  await tel.tap('#n-tel-calque .n-menu [data-a="n-feuille"][data-v="deplacer"]');
  const f = await tel.textContent("#n-tel-calque .n-feuille");
  cas("iPhone : la feuille « Déplacer vers un groupe » : les groupes, « Nouveau groupe »", f.includes("Déplacer vers un groupe") && f.includes("Affaires de Cologny") && f.includes("Nouveau groupe"));
  await T.capture("groupes-iphone-3-feuille");
  await tel.tap(`#n-tel-calque .n-feuille [data-a="n-g-entrer"][data-v="${L.note.id}|${gid}"]`);
  cas("iPhone : choisi dans la feuille, la note entre dans le groupe", await T.toastVu("Ajoutée à") && (await T.noteSrv(L.note.id)).groupe === gid);
  await tel.tap('#n-tel-calque .n-page [data-a="n-fermer"]');
  await tel.waitForSelector("#n-tel-calque .n-page", { state: "detached" });
  // La sélection, puis « Grouper ».
  await tel.tap(".n-haut .n-btn-sel");
  const deux = await tel.evaluate(() => ESPACE_NOTES.liste.filter((n) => !n.groupe).slice(0, 2).map((n) => n.id));
  for (const id of deux) { await tel.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center" }), lT(id)); await tel.tap(lT(id)); }
  cas("iPhone : « OK », « Tout », deux notes choisies, « Grouper » en bas", await tel.locator('#n-sections .n-ln[aria-pressed="true"]').count() === 2 && (await tel.textContent(".n-haut .n-btn-sel")).trim() === "OK"
    && (await tel.textContent(".n-haut [data-a='n-sel-tout']")).trim() === "Tout" && (await tel.textContent(".n-bas .n-compte")).trim() === "2 notes");
  await T.capture("groupes-iphone-4-selection");
  await tel.tap('.n-bas [data-a="n-sel-grouper"]');
  cas("iPhone : « Grouper », « Groupe créé », la liste du groupe s'ouvre, son nom à écrire en titre", await T.toastVu("Groupe créé") && (await T.noteSrv(deux[0])).groupe && (await T.noteSrv(deux[0])).groupe === (await T.noteSrv(deux[1])).groupe
    && await tel.waitForSelector(".n-tel-liste .n-grand-titre #n-g-nom").then(() => true, () => false));
  await tel.evaluate(() => document.activeElement && document.activeElement.blur());
  await att(300);
  await tel.tap('.n-haut [data-a="n-dossiers"]');
  await tel.waitForSelector(".n-tel-dos");
  cas("iPhone : de retour dans « Dossiers », le nouveau groupe compte ses deux notes", (await tel.textContent(`.n-tel-dos [data-groupe="${(await T.noteSrv(deux[0])).groupe}"] .nb`)).trim() === "2");
  const petites = await tel.evaluate(() => [...document.querySelectorAll(".n-tel button")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (b.height < 44 || b.width < 44) && !e.classList.contains("n-puce") && !e.classList.contains("n-case"); }).map((e) => (e.textContent || e.getAttribute("aria-label")).trim().slice(0, 20) + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)));
  cas("iPhone : les commandes de « Dossiers » font 44 px au moins", !petites.length);
  if (petites.length) console.log("       " + petites.join(" | "));
  cas("iPhone : ni point médian ni crochets", await sansSignes(tel));
  cas("iPhone : rien ne déborde", !(await tel.evaluate(() => document.documentElement.scrollWidth > innerWidth)));
  await ctxT.close();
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
