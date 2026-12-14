// Les groupes de l'espace Notes (étape des groupes, 14.12.2026), dans un vrai navigateur (Playwright, Chromium), contre
// les vraies routes (gestion/notes.mjs) : au bureau, la toile libre (1440 × 900 : places, zoom, « Tout voir »,
// « Ranger », glisser à 4 px, cible allumée après 300 ms et pas avant, entrée, sortie, Échap, Annuler, le pli en pile,
// le lasso, les menus) ; sur un iPhone simulé (390 px, écran tactile), l'appui long puis le glisser, le défilement qui
// reste possible, et les marges mesurées par script (8 px entre deux éléments, 16 px entre une note et le bord du groupe).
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
  /* ─── Le bureau : la toile libre (V2.11.0) ─── */
  console.log("La toile au bureau");
  const ctxB = await navigateur.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await connecter(ctxB);
  const { api, capture, noteSrv, liste, centre, toastVu, chrono, delai } = outils(page);
  const calme = () => page.waitForFunction(() => !document.querySelector(".n-tenue") && !document.body.classList.contains("n-glisse-en-cours"), null, { timeout: 4000 }).then(() => att(500));
  const cree = async (texte, epinglee) => (await api("POST", "/notes", { texte, ...(epinglee ? { epinglee: true } : {}) })).note.id;
  const A1 = await cree("Appels du jour\n[x] Notaire pour la promesse\n[] Relancer la famille Martin", true);
  const B = await cree("Rappeler le notaire\nPour la promesse de l’attique, avant vendredi.");
  const C = await cree("Visite Conches samedi\n10 h avec la famille Martin. Prendre les clés du garage.");
  const D = await cree("Famille Martin, budget 3,2 M\nMaison de 5 pièces au moins, avec jardin.");
  const E = await cree("Mme Keller\nCherche un immeuble de rendement entre 4 et 6 %.");
  const F = await cree("À faire\nPlans à demander à l’architecte.");
  await page.evaluate(() => A.aller("notes"));
  await page.waitForFunction(() => ESPACE_NOTES.charge && document.querySelectorAll("#n-monde .n-carte").length >= 6);
  await att(600);
  const carte = (id) => `#n-zone .n-carte[data-carte="${id}"]`;
  const vue = () => page.evaluate(() => ({ ...ESPACE_NOTES.vue }));
  const local = (id) => page.evaluate((id) => { const n = ESPACE_NOTES.liste.find((x) => x.id === id); return n && { x: n.x, y: n.y, w: n.w, h: n.h, groupe: n.groupe || null }; }, id);
  const boite = (sel) => page.locator(sel).first().boundingBox();
  const recouvre = (a, b) => !(a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y);

  cas("la barre : « Groupe », « Ranger », « Nouvelle note » ; plus de « Pleine largeur » ni « Parmi les notes »", await page.evaluate(() => !document.querySelector(".n-seg")
    && [...document.querySelectorAll(".n-barre .n-btn-groupe")].map((b) => b.textContent.trim()).join("|") === "Groupe|Ranger" && document.querySelector(".n-btn-groupe").title === "Grouper des notes"));
  cas("la barre du zoom : Dézoomer, 100 %, Zoomer, Tout voir", await page.evaluate(() => [...document.querySelectorAll(".n-zoom button")].map((b) => b.getAttribute("aria-label")).join("|") === "Dézoomer|Revenir à 100 %|Zoomer|Tout voir"
    && document.querySelector("#n-zoom-t").textContent.trim() === "100 %"));
  let srv = await liste();
  cas("les notes sans place à l'ouverture sont posées sans se recouvrir, et leurs places partent au serveur", srv.notes.every((n) => Number.isInteger(n.x) && Number.isInteger(n.y) && n.w === 260)
    && srv.notes.every((a, i) => srv.notes.every((b, j) => i === j || a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y)));
  cas("l'épinglée est posée la première, en haut à gauche", srv.notes.find((n) => n.id === A1).x === 40 && srv.notes.find((n) => n.id === A1).y === 40);
  await capture("toile-1-ouverture");

  // Nouvelle note : au centre de la vue.
  await page.click('[data-a="n-nouvelle"]');
  await page.waitForSelector("#n-titre");
  const zb = await boite("#n-zone"), nb = await boite('#n-monde [data-carte="neuve"]');
  const ecartCentre = Math.abs(nb.x + nb.width / 2 - (zb.x + zb.width / 2 + 2 * 28 - 0)) ;
  cas(`« Nouvelle note » : la note naît au centre de la vue (écart ${Math.round(nb.x + 130 - zb.x - zb.width / 2)} px, ${Math.round(nb.y + 110 - zb.y - zb.height / 2)} px)`,
    Math.abs(nb.x + 130 - (zb.x + zb.width / 2)) <= 6 * 28 + 2 && Math.abs(nb.y + 110 - (zb.y + zb.height / 2)) <= 6 * 24 + 2 && nb.y > zb.y && nb.y + nb.height < zb.y + zb.height);
  await page.keyboard.type("Note du centre");
  await page.keyboard.press("Tab");
  await page.keyboard.type("Posée au milieu.");
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => ESPACE_NOTES.liste.some((n) => n.texte.startsWith("Note du centre")), null, { timeout: 5000 });
  await att(400);
  const NC = (await liste()).notes.find((n) => n.texte.startsWith("Note du centre"));
  cas("la note du centre garde sa place au serveur (POST /notes avec x, y, w, h)", !!NC && Number.isInteger(NC.x) && Math.abs(NC.x + 130 - zb.width / 2) <= 6 * 28 + 2);
  void ecartCentre;

  // Déplacer une note, puis recharger : la place reste.
  const avantF = await local(F);
  let [fx, fy] = await centre(carte(F));
  await page.mouse.move(fx, fy); await page.mouse.down(); await page.mouse.move(fx + 3, fy + 3); await page.mouse.move(fx + 180, fy + 260, { steps: 10 }); await page.mouse.up();
  await calme();
  const apresF = await local(F);
  cas(`une note glissée sur le fond se pose où on la lâche (${apresF.x - avantF.x}, ${apresF.y - avantF.y})`, Math.abs(apresF.x - avantF.x - 180) <= 2 && Math.abs(apresF.y - avantF.y - 260) <= 2);
  const srvF = await noteSrv(F);
  cas("sa place part au serveur à la fin du geste", srvF.x === apresF.x && srvF.y === apresF.y);
  await page.reload();
  await page.waitForFunction(() => typeof S !== "undefined" && S.pret);
  await page.evaluate(() => A.aller("notes"));
  await page.waitForFunction(() => ESPACE_NOTES.charge && document.querySelectorAll("#n-monde .n-carte").length >= 7);
  await att(500);
  cas("après rechargement, la note est toujours à sa place", JSON.stringify(await local(F)) === JSON.stringify(apresF));

  // Le zoom : par la barre, puis Ctrl et la molette, vers le pointeur.
  await page.click('.n-zoom [data-v="plus"]'); await att(500);
  let v = await vue();
  cas(`« Zoomer » : 125 % (${await page.textContent("#n-zoom-t")})`, Math.abs(v.z - 1.25) < 0.001 && (await page.textContent("#n-zoom-t")).trim() === "125 %");
  await page.click('.n-zoom [data-v="moins"]'); await page.click('.n-zoom [data-v="moins"]'); await att(500);
  v = await vue();
  cas("« Dézoomer » deux fois : 80 %", Math.abs(v.z - 0.8) < 0.001 && (await page.textContent("#n-zoom-t")).trim() === "80 %");
  await page.click("#n-zoom-t"); await att(500);
  cas("« Revenir à 100 % »", (await vue()).z === 1);
  const [ax, ay] = await centre(carte(A1));
  const avantA = await boite(carte(A1));
  await page.mouse.move(ax, ay);
  await page.keyboard.down("Control"); await page.mouse.wheel(0, -60); await page.keyboard.up("Control");
  await att(200);
  v = await vue();
  const apresA = await boite(carte(A1));
  cas(`Ctrl et la molette zooment vers le pointeur (${Math.round(v.z * 100)} %, le point sous le pointeur bouge de ${Math.round(Math.abs((ax - apresA.x) / apresA.width - (ax - avantA.x) / avantA.width) * 100)} %)`,
    v.z > 1.5 && Math.abs((ax - apresA.x) / apresA.width - (ax - avantA.x) / avantA.width) < 0.02);
  await page.mouse.wheel(0, 120); await att(200);
  const v2 = await vue();
  cas("la molette seule déplace la vue, sans zoomer", v2.z === v.z && Math.abs(v2.y - (v.y - 120)) < 1 && await page.evaluate(() => document.querySelector("#n-defile").scrollTop === 0));
  await page.reload();
  await page.waitForFunction(() => typeof S !== "undefined" && S.pret);
  await page.evaluate(() => A.aller("notes"));
  await page.waitForFunction(() => ESPACE_NOTES.charge && document.querySelectorAll("#n-monde .n-carte").length >= 7);
  const v3 = await vue();
  cas("la vue (position et zoom) est gardée dans le navigateur", v3.x === v2.x && v3.y === v2.y && v3.z === v2.z);

  // Tout voir : toutes les notes dans la vue, à 100 % au plus.
  await page.click('.n-zoom [data-a="n-tout-voir"]'); await att(600);
  const tout = await page.evaluate(() => { const z = document.querySelector("#n-zone").getBoundingClientRect(); return [...document.querySelectorAll("#n-monde .n-carte")].every((c) => { const r = c.getBoundingClientRect(); return r.left >= z.left + 60 && r.right <= z.right - 60 && r.top >= z.top + 60 && r.bottom <= z.bottom - 60; }); });
  cas(`« Tout voir » : toutes les notes dans la vue, à 70 px des bords (${Math.round((await vue()).z * 100)} %)`, tout && (await vue()).z <= 1);
  await capture("toile-2-tout-voir");

  // Glisser B sur C : la cible ne s'allume qu'après 300 ms, puis le groupe naît.
  const glisserVers = async (src, x, y) => { const [sx, sy] = await centre(carte(src)); await page.mouse.move(sx, sy); await page.mouse.down(); await page.mouse.move(sx + 4, sy + 2); await page.mouse.move(x, y, { steps: 8 }); };
  let [cx, cy] = await centre(carte(C));
  await chrono(C);
  await glisserVers(B, cx, cy);
  cas("le glisser commence : la carte suit le pointeur", await page.evaluate((b) => document.querySelector(`#n-zone [data-carte="${b}"]`).classList.contains("n-tenue"), B));
  await att(450);
  const d1 = await delai();
  cas(`la note cible s'allume 300 ms après le premier survol, pas avant (mesuré : ${d1} ms), et se dit « Lâcher pour grouper avec »`, d1 >= 290 && d1 <= 420
    && await page.evaluate((c) => /^Lâcher pour grouper avec /.test(document.querySelector(`#n-zone [data-carte="${c}"]`).getAttribute("aria-label")), C));
  await capture("toile-3-cible");
  await page.mouse.up();
  cas("lâchée : « Groupe créé »", await toastVu("Groupe créé"));
  await page.waitForSelector("#n-g-nom");
  cas("le groupe naît avec les deux notes, le nom de la cible proposé et choisi", await page.evaluate(([b, c]) => {
    const i = document.querySelector("#n-g-nom"), gid = i.closest("[data-tete]").dataset.tete, m = (id) => ESPACE_NOTES.liste.find((n) => n.id === id).groupe;
    return document.activeElement === i && i.value === "Visite Conches samedi" && i.selectionStart === 0 && i.selectionEnd === i.value.length && m(b) === gid && m(c) === gid;
  }, [B, C]));
  await page.keyboard.type("Affaires");
  await page.keyboard.press("Enter");
  await page.waitForFunction(() => document.querySelector(".n-g-nom")?.textContent === "Affaires");
  srv = await liste();
  const gid = srv.groupes.find((g) => g.nom === "Affaires")?.id;
  const cadre = `#n-zone .n-cadre[data-groupe="${gid}"]`, tete = `#n-zone [data-tete="${gid}"]`;
  const lb = await local(B), lc = await local(C);
  cas("le nom part au serveur ; les deux notes sont dans le groupe, côte à côte, sans se recouvrir", !!gid && (await noteSrv(B)).groupe === gid && (await noteSrv(C)).groupe === gid
    && (lb.x + lb.w <= lc.x || lc.x + lc.w <= lb.x));
  const cb = await boite(cadre), bb = await boite(carte(B)), cc = await boite(carte(C)), tb0 = await boite(tete);
  cas("le cadre entoure ses notes à 22 px, l'en-tête 36 px au-dessus", Math.abs(Math.min(bb.x, cc.x) - cb.x - 22 * (await vue()).z) <= 1.5 && Math.abs(cb.y - tb0.y - 36 * (await vue()).z) <= 1.5);
  await capture("toile-4-groupe");
  await calme();

  // Annuler la création.
  const avantAnnuler = await local(D);
  [cx, cy] = await centre(carte(E));
  await glisserVers(D, cx, cy); await att(400); await page.mouse.up();
  await toastVu("Groupe créé");
  await page.keyboard.press("Escape");
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForFunction(([d, e]) => ESPACE_NOTES.liste.every((n) => (n.id !== d && n.id !== e) || !n.groupe), [D, E]);
  cas("« Annuler » après la création : les deux notes redeviennent libres, au serveur aussi", (await noteSrv(D)).groupe == null && (await noteSrv(E)).groupe == null && (await liste()).groupes.length === 1);
  await att(400);
  const apresAnnuler = await local(D);
  cas("« Annuler » remet aussi la note à sa place d'avant le geste", apresAnnuler.x === avantAnnuler.x && apresAnnuler.y === avantAnnuler.y && (await noteSrv(D)).x === avantAnnuler.x);
  await calme();

  // Entrer dans un groupe : tout de suite allumé.
  let gb = await boite(cadre);
  await glisserVers(D, gb.x + 30, gb.y + gb.height - 12);
  await att(40);
  cas("au-dessus d'un groupe : il s'allume sans attendre, « Lâcher pour ajouter à Affaires »", await page.evaluate((s) => { const e = document.querySelector(s); return e.classList.contains("n-vise") && e.getAttribute("aria-label") === "Lâcher pour ajouter à Affaires"; }, cadre));
  await page.mouse.up();
  cas("lâchée sur le groupe : « Ajoutée à Affaires », la note y est", await toastVu("Ajoutée à Affaires") && (await noteSrv(D)).groupe === gid);
  await calme();
  const ld = await local(D), lb2 = await local(B), lc2 = await local(C);
  cas("la note entrée se pose à côté des notes du groupe, et le cadre l'entoure", [lb2, lc2].every((m) => ld.x + ld.w <= m.x || m.x + m.w <= ld.x || ld.y + ld.h <= m.y || m.y + m.h <= ld.y)
    && await page.evaluate(([cadre, d]) => { const c = document.querySelector(cadre).getBoundingClientRect(), n = document.querySelector(`[data-carte="${d}"]`).getBoundingClientRect(); return n.left > c.left && n.right < c.right && n.top > c.top && n.bottom < c.bottom; }, [cadre, D]));

  // Sortir d'un groupe : lâchée sur la toile, hors du cadre.
  const zone = await boite("#n-zone");
  await glisserVers(D, zone.x + zone.width - 200, zone.y + zone.height - 120);
  await att(100); await page.mouse.up();
  cas("glissée hors du groupe : « Retirée de Affaires », la note est libre, à sa nouvelle place", await toastVu("Retirée de Affaires") && (await noteSrv(D)).groupe == null && (await noteSrv(D)).x !== ld.x);
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForFunction(([d, g]) => ESPACE_NOTES.liste.find((n) => n.id === d)?.groupe === g, [D, gid]);
  cas("« Annuler » après la sortie : la note revient dans le groupe", (await noteSrv(D)).groupe === gid);
  await calme();

  // Lâchée ailleurs : seule sa place change.
  const avant = await noteSrv(E);
  await glisserVers(E, zone.x + zone.width - 200, zone.y + 140);
  await att(100); await page.mouse.up(); await calme();
  const apres = await noteSrv(E);
  cas("une note libre lâchée sur le fond : sa place change, rien d'autre", apres.groupe == null && (apres.x !== avant.x || apres.y !== avant.y) && apres.texte === avant.texte && (await liste()).groupes.length === 1);
  // Échap pendant le glisser.
  const avantEchap = await local(E), revEchap = (await liste()).rev;
  gb = await boite(cadre);
  await glisserVers(E, gb.x + 30, gb.y + gb.height - 12);
  await page.keyboard.press("Escape"); await page.mouse.up(); await calme();
  cas("Échap pendant le glisser : la carte revient, rien n'est écrit", (await liste()).rev === revEchap && JSON.stringify(await local(E)) === JSON.stringify(avantEchap));
  // Un clic sans mouvement choisit toujours la note.
  await page.click(carte(F) + " .n-titre");
  cas("un clic sans mouvement choisit la note, sans glisser", await page.evaluate((f) => ESPACE_NOTES.choix === f && !document.querySelector(".n-tenue"), F));
  await page.keyboard.press("Escape");

  // Redimensionner par le coin.
  const rf = await boite(carte(F)), z0 = (await vue()).z, wf = (await local(F)).w;
  await page.mouse.move(rf.x + rf.width - 8, rf.y + rf.height - 8);
  await page.mouse.down(); await page.mouse.move(rf.x + rf.width + 10, rf.y + rf.height + 10); await page.mouse.move(rf.x + rf.width + 80 * z0 - 8, rf.y + rf.height + 40 * z0 - 8, { steps: 6 }); await page.mouse.up();
  await calme();
  cas(`la poignée du coin redimensionne la note (${wf} → ${(await local(F)).w} px), la taille part au serveur`, Math.abs((await local(F)).w - wf - 80) <= 2 && (await noteSrv(F)).w === (await local(F)).w);

  // Déplacer un groupe par son en-tête : ses notes suivent.
  const avantG = await Promise.all([B, C, D].map(local));
  const tg = await boite(`${tete} .n-g-nb`), hx = tg.x + tg.width / 2, hy = tg.y + tg.height / 2;
  await page.mouse.move(hx, hy); await page.mouse.down(); await page.mouse.move(hx + 6, hy + 5); await page.mouse.move(hx + 66, hy + 60, { steps: 6 }); await page.mouse.up();
  await calme();
  const apresG = await Promise.all([B, C, D].map(local)), dz = (await vue()).z;
  cas("un groupe glissé par son en-tête emmène ses notes, au serveur aussi", apresG.every((n, i) => Math.abs(n.x - avantG[i].x - 66 / dz) <= 3 && Math.abs(n.y - avantG[i].y - 60 / dz) <= 3) && (await noteSrv(B)).x === apresG[0].x);

  // Le pli : une pile, à la place du cadre ; un clic déplie.
  await page.click(`${tete} [data-a="n-g-plier"]`);
  await page.waitForSelector(`#n-zone .n-pile-g[data-groupe="${gid}"]`);
  await att(300);
  const gsrv = (await liste()).groupes.find((x) => x.id === gid);
  cas("plié : une pile, le pli et sa place enregistrés", gsrv.plie === true && Number.isInteger(gsrv.px) && Number.isInteger(gsrv.py) && await page.locator(cadre).count() === 0
    && (await page.textContent(`#n-zone .n-pile-g[data-groupe="${gid}"] .n-pg-nb`)).trim() === "3 notes");
  await capture("toile-5-pile");
  await page.click(`#n-zone .n-pile-g[data-groupe="${gid}"]`, { position: { x: 24, y: 40 } });
  await page.waitForSelector(cadre);
  await att(300);
  cas("un clic sur la pile déplie", (await liste()).groupes.find((x) => x.id === gid).plie === false);

  // Ranger : rien ne se recouvre, tout est dans la vue.
  await page.click('[data-a="n-ranger"]');
  await att(900);
  const ranges = await liste();
  const boites = await page.evaluate(() => [...document.querySelectorAll("#n-monde .n-carte, #n-monde .n-cadre")].map((e) => { const r = e.getBoundingClientRect(); return { x: r.x, y: r.y, width: r.width, height: r.height, cadre: e.classList.contains("n-cadre"), g: e.dataset.groupe || "", id: e.dataset.carte || "" }; }));
  const membresDe = Object.fromEntries(ranges.notes.map((n) => [n.id, n.groupe || ""]));
  const chevauche = boites.some((a, i) => boites.some((b, j) => j > i && recouvre(a, b) && !(a.cadre && membresDe[b.id] === a.g) && !(b.cadre && membresDe[a.id] === b.g)));
  cas("« Ranger » : notes et groupes en rangées, rien ne se recouvre, l'épinglée d'abord, les places au serveur", !chevauche && ranges.notes.find((n) => n.id === A1).x === 40 && ranges.notes.find((n) => n.id === A1).y === 40);
  cas("« Ranger » finit par « Tout voir »", await page.evaluate(() => { const z = document.querySelector("#n-zone").getBoundingClientRect(); return [...document.querySelectorAll("#n-monde .n-carte")].every((c) => { const r = c.getBoundingClientRect(); return r.left >= z.left && r.right <= z.right && r.top >= z.top && r.bottom <= z.bottom; }); }));
  await capture("toile-6-ranger");

  // Le double-clic sur le fond pose une note sous le pointeur.
  await page.click('.n-zoom [data-v="cent"]'); await att(500);
  const zf = await boite("#n-zone");
  await page.mouse.move(zf.x + zf.width / 2, zf.y + zf.height / 2); await page.mouse.wheel(0, -3000); await att(200);
  await page.mouse.dblclick(zf.x + zf.width - 200, zf.y + zf.height - 160);
  await page.waitForSelector("#n-titre");
  const nd = await boite('#n-monde [data-carte="neuve"]');
  cas("double-clic sur le fond : la note naît sous le pointeur", Math.abs(nd.x + 130 - (zf.x + zf.width - 200)) <= 2 && Math.abs(nd.y + 24 - (zf.y + zf.height - 160)) <= 2);
  await page.keyboard.press("Escape");

  // Une note arrivée par la relecture se pose en haut à droite de la vue.
  await att(1500);
  const AR = await cree("Envoyée par Alix\nÀ ranger.");
  await page.waitForSelector(carte(AR), { timeout: 5000 });
  await att(600);
  const la = await local(AR), va = await vue(), zl = (await boite("#n-zone")).width;
  cas(`une note arrivée par la relecture se pose en haut à droite de la vue (${la.x}, ${la.y})`, Math.abs(la.x - (zl - 320 - va.x) / va.z) <= 2 && Math.abs(la.y - (70 - va.y) / va.z) <= 2 && (await noteSrv(AR)).x === la.x);

  // Le menu de la note : « Déplacer vers un groupe ».
  await page.click(carte(F) + " .n-titre");
  await page.click('[data-a="n-panneau"][data-v="plus"]');
  await page.click('#n-calque [data-a="n-panneau"][data-v="deplacer"]');
  const dep = await page.evaluate(([f, gid]) => {
    const p = document.querySelector("#n-calque .n-pop-deplacer"), t = document.querySelector(`[data-carte="${f}"] .n-titre`).getBoundingClientRect(), r = p.getBoundingClientRect();
    const couvre = !(r.right <= t.left || r.left >= t.right || r.bottom <= t.top || r.top >= t.bottom);
    return { texte: p.innerText, couvre, rond: !!p.querySelector(`[data-v$="|${gid}"] .n-rond`) };
  }, [F, gid]);
  cas("« Déplacer vers un groupe » : le groupe avec son rond et son nombre, « Nouveau groupe », « Avec une note » ; à côté de la carte, sans couvrir son titre",
    /Affaires\s*3/.test(dep.texte) && dep.texte.includes("Nouveau groupe") && /AVEC UNE NOTE|Avec une note/i.test(dep.texte) && dep.rond && !dep.couvre);
  await page.click(`#n-calque [data-a="n-g-entrer"][data-v="${F}|${gid}"]`);
  cas("choisi dans la liste : « Ajoutée à Affaires »", await toastVu("Ajoutée à Affaires") && (await noteSrv(F)).groupe === gid);
  await page.waitForFunction(() => !ESPACE_NOTES.panneau);
  await att(500);
  await page.click(carte(F) + " .n-titre");
  await page.click('[data-a="n-panneau"][data-v="plus"]');
  cas("le panneau « Plus » d'une note groupée : « Retirer du groupe »", await page.locator('#n-calque [data-a="n-g-retirer"]').count() === 1);
  await page.click('#n-calque [data-a="n-g-retirer"]');
  cas("« Retirer du groupe » : « Retirée de Affaires », la note sort du cadre", await toastVu("Retirée de Affaires") && (await noteSrv(F)).groupe == null
    && await page.evaluate(([cadre, f]) => { const c = document.querySelector(cadre).getBoundingClientRect(), n = document.querySelector(`[data-carte="${f}"]`).getBoundingClientRect(); return n.left >= c.right; }, [cadre, F]));
  await page.keyboard.press("Escape");

  // Le menu du groupe.
  await page.hover(`${tete} .n-g-tete`);
  await page.click(`${tete} [data-a="n-g-menu"]`);
  const menu = await page.evaluate(() => document.querySelector("#n-calque .n-g-pop").innerText.replace(/\s+/g, " ").trim());
  cas("le menu du groupe : Renommer, Replier, Dégrouper, Supprimer le groupe, et les six teintes", menu === "Renommer Replier Dégrouper Supprimer le groupe" && await page.locator("#n-calque .n-teinte").count() === 6);
  await capture("toile-7-menu-groupe");
  await page.click('#n-calque [data-a="n-g-teinte"][data-v$="|3"]');
  await att(300);
  cas("une teinte choisie : le cadre la prend, le serveur la garde", (await liste()).groupes.find((x) => x.id === gid).teinte === 3 && await page.evaluate((s) => document.querySelector(s).classList.contains("n-t3"), cadre));
  const membresAvant = (await liste()).notes.filter((n) => n.groupe === gid).map((n) => n.id).sort();
  await page.hover(`${tete} .n-g-tete`);
  await page.click(`${tete} [data-a="n-g-menu"]`);
  await page.click('#n-calque [data-a="n-g-degrouper"]');
  cas("« Dégrouper » : « Groupe défait », toutes ses notes libres", await toastVu("Groupe défait") && (await liste()).notes.every((n) => n.groupe == null) && !(await liste()).groupes.length);
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForSelector(cadre);
  cas("« Annuler » après « Dégrouper » : le groupe revit avec ses notes", JSON.stringify((await liste()).notes.filter((n) => n.groupe === gid).map((n) => n.id).sort()) === JSON.stringify(membresAvant));
  await calme();
  await page.hover(`${tete} .n-g-tete`);
  await page.click(`${tete} [data-a="n-g-menu"]`);
  await page.click('#n-calque [data-a="n-g-supprimer"]');
  cas("« Supprimer le groupe » demande confirmation", (await page.textContent("#n-calque .n-g-pop")).includes("Supprimer le groupe ?") && (await liste()).notes.filter((n) => n.groupe === gid).length === membresAvant.length);
  await page.click('#n-calque [data-a="n-g-supprimer-oui"]');
  cas("confirmé : « Groupe supprimé », ses notes à la corbeille, le groupe caché", await toastVu("Groupe supprimé") && !(await liste()).notes.some((n) => n.groupe === gid) && await page.locator(cadre).count() === 0);
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForSelector(cadre);
  cas("« Annuler » : les notes reviennent dans leur groupe, à leur place", (await liste()).notes.filter((n) => n.groupe === gid).length === membresAvant.length);
  await calme();

  // La sélection multiple, et le lasso.
  await page.click('[data-a="n-sel"].n-btn-groupe');
  cas("« Groupe » : « Touchez les notes à grouper », « Grouper » éteint", (await page.textContent(".n-selbar .n-sel-txt")) === "Touchez les notes à grouper" && await page.getAttribute(".n-sel-grouper", "aria-disabled") === "true");
  await page.click(carte(A1)); await page.click(carte(F));
  cas("deux notes cochées : « 2 notes choisies »", (await page.textContent(".n-selbar .n-sel-txt")) === "2 notes choisies" && await page.locator("#n-zone .n-coche.oui").count() === 2);
  await page.click(".n-sel-grouper");
  cas("« Grouper » : « Groupe créé », un groupe des deux", await toastVu("Groupe créé") && (await noteSrv(A1)).groupe && (await noteSrv(A1)).groupe === (await noteSrv(F)).groupe);
  await page.keyboard.press("Enter");
  await calme();
  await page.click('.n-zoom [data-a="n-tout-voir"]'); await att(600);
  const ra = await boite(carte(E));
  await page.mouse.move(ra.x - 14, ra.y - 14); await page.mouse.down(); await page.mouse.move(ra.x - 4, ra.y - 4); await page.mouse.move(ra.x + 30, ra.y + 30, { steps: 4 });
  cas("le lasso se dessine sur le fond", await page.evaluate(() => !document.querySelector("#n-lasso").hidden));
  await page.mouse.up();
  const lasso = await page.evaluate(() => ({ sel: ESPACE_NOTES.sel, choisies: ESPACE_NOTES.choisies.slice() }));
  cas(`le lasso choisit les notes qu'il touche (${lasso.choisies.length})`, lasso.sel && lasso.choisies.includes(E) && await page.evaluate((ids) => ids.every((id) => { const a = document.querySelector(`[data-carte="${id}"]`).getBoundingClientRect(); return a.width > 0; }), lasso.choisies));
  await page.keyboard.press("Escape");
  await page.click('[data-a="n-sel"].n-btn-groupe');
  await page.click(carte(D)); await page.click(carte(E));
  await page.click(".n-sel-jeter");
  cas("la corbeille de la sélection : « 2 notes mises à la corbeille »", await toastVu("2 notes mises à la corbeille") && (await liste()).notes.every((n) => n.id !== D && n.id !== E));
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForFunction(([d, e]) => !!document.querySelector(`[data-carte="${d}"]`) && !!document.querySelector(`[data-carte="${e}"]`), [D, E]);
  cas("« Annuler » : elles reviennent, D dans son groupe, E libre", (await noteSrv(D)).groupe === gid && (await noteSrv(E)).groupe == null);
  await calme();
  // Recherche : les notes non trouvées pâlissent, rien ne bouge.
  const placesAvant = JSON.stringify((await liste()).notes.map((n) => [n.id, n.x, n.y]));
  await page.fill("#n-q", "Conches");
  await att(200);
  cas("recherche : la note trouvée reste nette, les autres pâlissent, le groupe compte sa note trouvée", await page.evaluate(([c0, tete]) => {
    const c = [...document.querySelectorAll("#n-monde .n-carte")];
    return c.filter((x) => !x.classList.contains("n-pale")).map((x) => x.dataset.carte).join() === c0 && c.filter((x) => x.classList.contains("n-pale")).length >= 5 && document.querySelector(`${tete} .n-g-nb`).textContent === "1 note";
  }, [C, tete]));
  await capture("toile-8-recherche");
  await page.fill("#n-q", "");
  await att(200);
  cas("la recherche ne déplace rien", JSON.stringify((await liste()).notes.map((n) => [n.id, n.x, n.y])) === placesAvant);
  // La relecture d'une seconde : un groupe changé ailleurs arrive.
  await api("PUT", "/notes/groupes/" + gid, { nom: "Affaires de Cologny" });
  await page.waitForFunction(() => [...document.querySelectorAll(".n-g-nom")].some((x) => x.textContent === "Affaires de Cologny"), null, { timeout: 4000 });
  cas("un nom changé ailleurs arrive par la relecture", true);
  // « Annuler » après « Dégrouper » quand une note du groupe est à la corbeille : seules les autres reviennent.
  const X1 = await cree("Dossier Keller\nLes baux à relire."), X2 = await cree("Brouillon\nÀ jeter.");
  const gx = (await api("POST", "/notes/groupes", { notes: [X1, X2], nom: "Keller" })).groupe.id;
  await api("POST", `/notes/${X2}/corbeille`);
  await page.waitForFunction(([gx, x2]) => !!document.querySelector(`#n-zone [data-tete="${gx}"]`) && !document.querySelector(`[data-carte="${x2}"]`), [gx, X2], { timeout: 4000 });
  await calme();
  await page.click('.n-zoom [data-a="n-tout-voir"]'); await att(600);
  await page.hover(`#n-zone [data-tete="${gx}"] .n-g-tete`);
  await page.click(`#n-zone [data-tete="${gx}"] [data-a="n-g-menu"]`);
  await page.click('#n-calque [data-a="n-g-degrouper"]');
  await toastVu("Groupe défait");
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForSelector(`#n-zone [data-tete="${gx}"]`);
  await att(300);
  const sx = await liste(), corb = (await api("GET", "/notes?corbeille=1")).notes.find((n) => n.id === X2);
  cas("« Annuler » après « Dégrouper », une note à la corbeille : le groupe revit avec les autres, sans refus", sx.groupes.some((x) => x.id === gx) && sx.notes.find((n) => n.id === X1).groupe === gx && corb && corb.groupe == null
    && await page.evaluate(() => document.querySelector("#toast").hidden));
  // Une erreur du serveur sur le pli, la teinte ou le nom : l'écran revient à l'état d'avant, avec le message.
  const refuser = (r) => r.request().method() === "PUT" ? r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erreur: "Refusé pour l'essai" }) }) : r.continue();
  await page.route(`**/api/gestion/notes/groupes/${gid}`, refuser);
  await page.click(`${tete} [data-a="n-g-plier"]`);
  await page.waitForFunction((cadre) => !!document.querySelector(cadre) && !document.querySelector("#toast").hidden, cadre, { timeout: 4000 });
  cas("pli refusé par le serveur : le groupe revient déplié, le message s'affiche", !(await liste()).groupes.find((x) => x.id === gid).plie && await page.locator(`#n-zone .n-pile-g[data-groupe="${gid}"]`).count() === 0);
  await page.hover(`${tete} .n-g-tete`);
  await page.click(`${tete} [data-a="n-g-menu"]`);
  await page.click('#n-calque [data-a="n-g-teinte"][data-v$="|4"]');
  await page.waitForFunction((s) => document.querySelector(s).classList.contains("n-t3"), cadre, { timeout: 4000 });
  cas("teinte refusée : la teinte d'avant revient", (await liste()).groupes.find((x) => x.id === gid).teinte === 3);
  await page.hover(`${tete} .n-g-tete`);
  await page.click(`${tete} [data-a="n-g-menu"]`);
  await page.click('#n-calque [data-a="n-g-renommer"]');
  await page.waitForSelector("#n-g-nom");
  await page.fill("#n-g-nom", "Nom refusé");
  await page.keyboard.press("Enter");
  await page.waitForFunction((t) => document.querySelector(`${t} .n-g-nom`)?.textContent === "Affaires de Cologny", tete, { timeout: 4000 });
  cas("nom refusé : le nom d'avant revient", (await liste()).groupes.find((x) => x.id === gid).nom === "Affaires de Cologny");
  await page.unroute(`**/api/gestion/notes/groupes/${gid}`, refuser);
  // Une place refusée par le serveur : le message s'affiche.
  const refuserPlaces = (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erreur: "Refusé pour l'essai" }) });
  await page.route("**/api/gestion/notes/places", refuserPlaces);
  await glisserVers(A1, (await centre(carte(A1)))[0] + 40, (await centre(carte(A1)))[1] + 40);
  await page.mouse.up();
  cas("une place refusée par le serveur : le message s'affiche", await page.locator("#toast:not([hidden])", { hasText: "Refusé pour l'essai" }).waitFor({ timeout: 4000 }).then(() => true, () => false));
  await page.unroute("**/api/gestion/notes/places", refuserPlaces);
  await calme();
  // La corbeille de la sélection, refusée à la deuxième note : la première garde son « Annuler ».
  await page.click('.n-zoom [data-v="cent"]'); await att(500);
  const J1 = await cree("À jeter un\nPremière."), J2 = await cree("À jeter deux\nDeuxième.");
  await page.waitForSelector(carte(J2));
  await calme();
  const refuserJ2 = (r) => r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erreur: "Refusé pour l'essai" }) });
  await page.route(`**/api/gestion/notes/${J2}/corbeille`, refuserJ2);
  await page.click('[data-a="n-sel"].n-btn-groupe');
  // Arrivées par la relecture, elles se posent en cascade (28 px à gauche, 24 px plus bas) : la bande gauche de J1 reste libre.
  await page.click(carte(J1), { position: { x: 12, y: 60 } }); await page.click(carte(J2), { position: { x: 250, y: 10 } });
  await page.click(".n-sel-jeter");
  cas("corbeille de la sélection interrompue : « Note mise à la corbeille » pour celle déjà jetée", await toastVu("Note mise à la corbeille") && !(await liste()).notes.some((n) => n.id === J1) && (await liste()).notes.some((n) => n.id === J2));
  await page.click('#n-toast [data-a="n-toast-annuler"]');
  await page.waitForSelector(carte(J1));
  cas("« Annuler » la remet", (await liste()).notes.some((n) => n.id === J1));
  await page.unroute(`**/api/gestion/notes/${J2}/corbeille`, refuserJ2);
  await calme();
  cas("bureau : ni point médian ni crochets", await sansSignes(page));
  cas("bureau : rien ne déborde, l'écran ne défile pas", !(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth || document.documentElement.scrollHeight > innerHeight + 1)));
  await capture("toile-9-fin");
  await ctxB.close();

  /* ─── L'iPhone ─── */
  console.log("Les groupes sur l'iPhone");
  const ctxT = await navigateur.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
  const tel = await connecter(ctxT);
  const T = outils(tel);
  const cdp = await ctxT.newCDPSession(tel);
  const toucher = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  const pas = async (x0, y0, x1, y1, n, ms) => { for (let i = 1; i <= n; i++) { await toucher("touchMove", x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n); await att(ms); } };
  const cT = (id) => `#n-sections .n-carte-t[data-carte="${id}"]`;
  for (let i = 0; i < 8; i++) await T.api("POST", "/notes", { texte: `Note de remplissage ${i + 1}\nUne ligne de texte pour la hauteur.` });
  const L = await T.api("POST", "/notes", { texte: "Clés\nChez la régie, passer avant 17 h." });
  await tel.evaluate(() => A.aller("notes"));
  await tel.waitForFunction((l) => ESPACE_NOTES.charge && !!document.querySelector(`.n-carte-t[data-carte="${l}"]`), L.note.id);
  cas("iPhone : « Sélectionner » en haut à droite", (await tel.textContent(".n-haut .n-btn-sel")).trim() === "Sélectionner");
  let mt = await T.marges("#n-sections .n-groupe-t");
  cas("iPhone : groupes en sections, 16 px au moins entre une note et les bords, 8 px entre deux notes", mt.length >= 1 && mt.every((x) => x.gauche >= 16 && x.droite >= 16 && x.bas >= 16 && (x.n < 2 || x.entre >= 8)));
  console.log("       " + JSON.stringify(mt));
  await T.capture("groupes-iphone-1-sections");

  // Le défilement reste possible : un doigt qui part vite (avant 450 ms) fait défiler.
  await tel.evaluate((s) => { document.querySelector(s).scrollIntoView({ block: "center" }); }, cT(L.note.id));
  const y0 = await tel.evaluate(() => document.querySelector("#plan").scrollTop);
  let [tx, ty] = await T.centre(cT(L.note.id));
  await toucher("touchStart", tx, ty); await pas(tx, ty, tx, ty - 200, 10, 16); await toucher("touchEnd");
  await att(400);
  cas("iPhone : un mouvement avant 450 ms fait défiler la liste, sans menu ni glisser", (await tel.evaluate(() => document.querySelector("#plan").scrollTop)) > y0 + 50 && await tel.locator("#n-tel-calque .n-menu").count() === 0 && await tel.locator(".n-fantome").count() === 0);

  // L'appui long ouvre le menu, puis le doigt bouge : la note suit, et se pose sur une autre note libre.
  const libres = await tel.evaluate(() => [...document.querySelectorAll("#n-sections .n-carte-t")].filter((c) => !c.closest("[data-groupe]")).map((c) => c.dataset.carte));
  const [s1, s2] = [libres.find((x) => x !== L.note.id), L.note.id];
  await tel.evaluate((s) => { document.querySelector(s).scrollIntoView({ block: "center" }); }, cT(s2));
  await att(200);
  [tx, ty] = await T.centre(cT(s1));
  const [ux, uy] = await T.centre(cT(s2));
  await toucher("touchStart", tx, ty); await att(550);
  cas("iPhone : l'appui long de 450 ms ouvre le menu de la note, avec « Déplacer vers un groupe »", await tel.locator("#n-tel-calque .n-menu").count() === 1 && (await tel.textContent("#n-tel-calque .n-menu")).includes("Déplacer vers un groupe"));
  await T.capture("groupes-iphone-2-menu");
  const yAvant = await tel.evaluate(() => document.querySelector("#plan").scrollTop);
  await pas(tx, ty, tx + 6, ty + 14, 3, 30);
  cas("iPhone : le doigt bouge de plus de 10 px, le menu se ferme et la note suit le doigt", await tel.locator("#n-tel-calque .n-menu").count() === 0 && await tel.locator(".n-fantome").count() === 1);
  await T.chrono(s2);
  await pas(tx + 6, ty + 14, ux, uy, 8, 20);
  await att(500);
  const d2 = await T.delai();
  cas(`iPhone : la liste reste figée pendant le glisser, la cible s'allume 300 ms après le premier survol (mesuré : ${d2} ms)`, d2 >= 290 && d2 <= 420 && Math.abs((await tel.evaluate(() => document.querySelector("#plan").scrollTop)) - yAvant) < 2);
  await T.capture("groupes-iphone-3-glisser");
  await toucher("touchEnd", ux, uy);
  cas("iPhone : lâchée sur la note, « Groupe créé », le nom choisi", await T.toastVu("Groupe créé") && await tel.evaluate(() => document.activeElement && document.activeElement.id === "n-g-nom"));
  await T.capture("groupes-iphone-4-cree");
  await tel.evaluate(() => document.activeElement.blur());
  await att(400);
  const gT = (await T.noteSrv(s1)).groupe;
  cas("iPhone : les deux notes sont dans le nouveau groupe", !!gT && (await T.noteSrv(s2)).groupe === gT);

  // La feuille « Déplacer vers un groupe ».
  const autre = (await tel.evaluate(() => [...document.querySelectorAll("#n-sections .n-carte-t")].filter((c) => !c.closest("[data-groupe]")).map((c) => c.dataset.carte)))[0];
  await tel.evaluate((s) => { document.querySelector(s).scrollIntoView({ block: "center" }); }, cT(autre));
  [tx, ty] = await T.centre(cT(autre));
  await toucher("touchStart", tx, ty); await att(550); await toucher("touchEnd", tx, ty); await att(100);
  await tel.tap('#n-tel-calque .n-menu [data-v="deplacer"]');
  const f = await tel.textContent("#n-tel-calque .n-feuille");
  cas("iPhone : la feuille « Déplacer vers un groupe » : les groupes, « Nouveau groupe », « Avec une note »", f.includes("Déplacer vers un groupe") && f.includes("Nouveau groupe") && /Avec une note/i.test(f));
  await T.capture("groupes-iphone-5-feuille");
  await tel.tap(`#n-tel-calque [data-a="n-g-entrer"][data-v="${autre}|${gT}"]`);
  cas("iPhone : choisi dans la feuille, la note entre dans le groupe", await T.toastVu("Ajoutée à") && (await T.noteSrv(autre)).groupe === gT);
  await att(300);

  // Le pli.
  await tel.tap(`#n-sections [data-groupe="${gT}"] .n-gt-chev`);
  await tel.waitForSelector(`#n-sections .n-tuile-t[data-groupe="${gT}"]`);
  mt = await T.marges(`#n-sections .n-tuile-t[data-groupe="${gT}"]`);
  cas("iPhone : plié en tuile, la pile à 16 px des bords, sans espace vide", mt.length === 1 && mt[0].gauche >= 16 && mt[0].droite >= 16 && mt[0].bas >= 16 && mt[0].vide <= 16.5);
  console.log("       " + JSON.stringify(mt));
  await T.capture("groupes-iphone-6-plie");
  await att(300);
  cas("iPhone : le pli vaut pour tous les appareils (enregistré)", (await T.liste()).groupes.find((x) => x.id === gT).plie === true);

  // La sélection multiple.
  await tel.tap(".n-haut .n-btn-sel");
  const deux = (await tel.evaluate(() => [...document.querySelectorAll("#n-sections .n-carte-t")].filter((c) => !c.closest("[data-groupe]")).map((c) => c.dataset.carte))).slice(0, 2);
  for (const id of deux) { await tel.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center" }), cT(id)); await tel.tap(cT(id) + " .n-ouvrir"); }
  cas("iPhone : « OK », « Tout », deux notes entourées, « Grouper » en bas", await tel.locator("#n-sections .n-carte-t.sel-oui").count() === 2 && (await tel.textContent(".n-haut .n-btn-sel")).trim() === "OK" && (await tel.textContent(".n-haut [data-a='n-sel-tout']")).trim() === "Tout" && (await tel.textContent(".n-bas .n-compte")).trim() === "2 notes");
  await T.capture("groupes-iphone-7-selection");
  await tel.tap('.n-bas [data-a="n-sel-grouper"]');
  cas("iPhone : « Grouper », « Groupe créé »", await T.toastVu("Groupe créé") && (await T.noteSrv(deux[0])).groupe && (await T.noteSrv(deux[0])).groupe === (await T.noteSrv(deux[1])).groupe);
  await tel.evaluate(() => document.activeElement && document.activeElement.blur());
  await att(400);

  // Le menu du groupe sur l'iPhone.
  await tel.tap(`#n-sections [data-groupe="${gT}"] [data-a="n-g-menu"]`);
  const mg = await tel.evaluate(() => document.querySelector("#n-tel-calque .n-g-menu").innerText.replace(/\s+/g, " ").trim());
  cas("iPhone : le menu du groupe, Renommer, Déplier, Dégrouper, Supprimer le groupe", mg === "Renommer Déplier Dégrouper Supprimer le groupe");
  await T.capture("groupes-iphone-8-menu-groupe");
  await tel.touchscreen.tap(8, 420); await att(150);
  cas("iPhone : un toucher à côté ferme le menu du groupe", await tel.locator("#n-tel-calque .n-g-menu").count() === 0);
  // Un appui long interrompu par le système (pointercancel) : ce qui est arrivé pendant l'appui s'affiche.
  const libre1 = (await tel.evaluate(() => [...document.querySelectorAll("#n-sections .n-carte-t")].filter((c) => !c.closest("[data-groupe]")).map((c) => c.dataset.carte)))[0];
  await tel.evaluate((s) => document.querySelector(s).scrollIntoView({ block: "center" }), cT(libre1));
  [tx, ty] = await T.centre(cT(libre1));
  await toucher("touchStart", tx, ty); await att(550);
  await T.api("PUT", "/notes/groupes/" + gT, { nom: "Arrivé pendant l'appui" });
  await att(1500);
  const figeAvant = await tel.evaluate(() => ![...document.querySelectorAll(".n-gt-nom, .n-tt-nom")].some((x) => x.textContent === "Arrivé pendant l'appui"));
  await cdp.send("Input.dispatchTouchEvent", { type: "touchCancel", touchPoints: [] });
  await tel.waitForFunction(() => [...document.querySelectorAll(".n-gt-nom, .n-tt-nom")].some((x) => x.textContent === "Arrivé pendant l'appui"), null, { timeout: 3000 }).catch(() => {});
  cas("iPhone : appui long interrompu par le système, la liste reprend ce qui est arrivé", figeAvant && await tel.evaluate(() => [...document.querySelectorAll(".n-gt-nom, .n-tt-nom")].some((x) => x.textContent === "Arrivé pendant l'appui")));
  await tel.touchscreen.tap(8, 420); await att(200);
  const petites = await tel.evaluate(() => [...document.querySelectorAll(".n-tel button")].filter((e) => { const b = e.getBoundingClientRect(); return b.width > 0 && b.height > 0 && (b.height < 44 || b.width < 44) && !e.closest(".n-chips") && !e.classList.contains("n-puce") && !e.classList.contains("n-case"); }).map((e) => (e.textContent || e.getAttribute("aria-label")).trim().slice(0, 20) + " " + Math.round(e.getBoundingClientRect().width) + "x" + Math.round(e.getBoundingClientRect().height)));
  cas("iPhone : les commandes des groupes font 44 px au moins", !petites.length);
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
