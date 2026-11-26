// La grille et la fiche des trois sites dans un vrai navigateur (Playwright), sur ordinateur et iPhone (390 px) :
// le choix « Tout », « À vendre », « À louer » (Greg, 26.11.2026) avec la recherche, le type, le prix et le tri ; les
// photos qui ne s'enregistrent plus d'un clic droit, d'un appui long ni d'un glisser, sans rien casser (clic, galerie,
// visionneuse, balayage). La page est faite du vrai balisage (scripts/myproperties_tri.py,
// scripts/myproperties_marbella_fiche.py) et des vrais scripts et feuilles du site.
//
// Avec les autres parcours : npm run test:navigateur

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { chromium } from "playwright";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const PHOTO = path.join(SITE, "images", "cologny-01-vue-lac.jpg");

const BIENS = [
  { slug: "villa-azur", titre: "Villa Azur", prix: "CHF 3’500’000.-", transaction: "vente", categorie_slug: "villas", details: [["Surface habitable", "300 m²"], ["Chambres", "5"]] },
  { slug: "appartement-bellevue", titre: "Appartement Bellevue", prix: "CHF 1’200’000.-", transaction: "vente", categorie_slug: "appartements", details: [["Chambres", "3"]] },
  { slug: "villa-ecrin", titre: "Villa Écrin", prix: "Prix sur demande", transaction: "vente", categorie_slug: "villas", details: [] },
  { slug: "attique-champel", titre: "Attique à Champel", prix: "CHF 30’000.-/mois", transaction: "location", categorie_slug: "attiques", details: [] },
  { slug: "appartement-dome", titre: "Appartement Dôme", prix: "CHF 6’600.-/mois", transaction: "location", categorie_slug: "appartements", details: [] },
];
const FICHE = {
  slug: "villa-azur", titre: "Villa Azur", prix: "CHF 3’500’000.-", categorie: "Villa", adresse: "Cologny", localite: "Cologny",
  description: ["Une villa au bord du lac."], details: [["Chambres", "5"]],
  photos: [1, 2, 3].map((n) => [`villa-azur-0${n}.jpg`, `Villa Azur, photo ${n}`]),
};
const PYTHON = `
import importlib.util, json, sys
def module(nom, fichier):
    spec = importlib.util.spec_from_file_location(nom, fichier)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
TRI = module("tri", sys.argv[1] + "/myproperties_tri.py")
FICHE = module("fiche", sys.argv[1] + "/myproperties_marbella_fiche.py")
biens, fiche = json.loads(sys.argv[2]), json.loads(sys.argv[3])
print(json.dumps({
  "barre": TRI.barre("fr", "CHF", TRI.types_de(biens), TRI.transactions_de(biens)),
  "cartes": [f'<a class="mb-carte" href="#{b["slug"]}" {TRI.attributs(b, i)} data-cherche="{TRI.cherche(b["titre"])}">'
             f'<div class="mb-visuel"><img src="/images/{b["slug"]}.jpg" alt="{b["titre"]}"/></div>'
             f'<div class="mb-corps"><h2 class="mb-titre">{b["titre"]}</h2><p class="mb-prix">{b["prix"]}</p></div></a>'
             for i, b in enumerate(biens)],
  "fiche": FICHE.corps(fiche, "fr", {}, "", lieu="Cologny"),
}))
`;
const morceaux = JSON.parse(execFileSync(process.env.PYTHON || "python3",
  ["-c", PYTHON, path.join(RACINE, "scripts"), JSON.stringify(BIENS), JSON.stringify(FICHE)], { encoding: "utf8" }));
const tete = (feuilles) => `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`
  + feuilles.map((f) => `<link rel="stylesheet" href="/css/${f}">`).join("") + "</head><body>";
const PAGES = {
  "/": tete(["myproperties-marbella.css"]) + `<div class="mb-haut">${morceaux.barre}</div><main class="mb-page"><div class="mb-grille">`
    + morceaux.cartes.join("") + `</div></main><script src="/js/myproperties-grille.js" defer></script>`
    + `<script src="/js/myproperties-photos.js" defer></script></body></html>`,
  "/fiche": tete(["myproperties-marbella.css", "myproperties-marbella-fiche.css"]) + morceaux.fiche.replace("{DOMAINE}", "fspgeneva.com")
    + `<script src="/js/myproperties-marbella.js" defer></script><script src="/js/myproperties-photos.js" defer></script></body></html>`,
};

const serveur = http.createServer((req, res) => {
  const chemin = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (PAGES[chemin]) { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(PAGES[chemin]); }
  if (chemin.startsWith("/images/")) { res.writeHead(200, { "content-type": "image/jpeg" }); return res.end(fs.readFileSync(PHOTO)); }
  const f = path.join(SITE, chemin);
  if (/^\/(css|js|fonts)\//.test(chemin) && f.startsWith(SITE) && fs.existsSync(f)) {
    res.writeHead(200, { "content-type": { ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2" }[path.extname(f)] || "application/octet-stream" });
    return res.end(fs.readFileSync(f));
  }
  res.writeHead(404); res.end();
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

let navigateur;
try {
  navigateur = await chromium.launch();
} catch (e) {
  // Sans le Chromium de Playwright, le Chrome installé fait l'affaire.
  try { navigateur = await chromium.launch({ channel: "chrome" }); } catch (e2) {
    console.error("Chromium introuvable : npx playwright install chromium\n" + String(e.message).split("\n")[0]);
    serveur.close();
    process.exit(1);
  }
}

// Après les écouteurs du site, ce que le navigateur reçoit : le menu ou le glisser ont-ils été retenus ?
const ECOUTE = () => {
  window.__gestes = [];
  for (const type of ["contextmenu", "dragstart"]) {
    window.addEventListener(type, (e) => {
      const t = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
      window.__gestes.push({ type, cible: t ? t.tagName : null, retenu: e.defaultPrevented });
    });
  }
};
const visibles = (page) => page.evaluate(() => [...document.querySelectorAll(".mb-carte")].filter((c) => !c.hidden).map((c) => c.getAttribute("href").slice(1)));
const gestes = (page) => page.evaluate(() => window.__gestes.splice(0));
// De l'air, rien de collé (Julien, 26.11.2026) : le plus petit écart entre le choix et la recherche ou un menu visible.
const air = (page) => page.evaluate(() => {
  const choix = document.querySelector(".mb-transaction").getBoundingClientRect();
  const ecart = (b) => Math.max(b.left - choix.right, choix.left - b.right, b.top - choix.bottom, choix.top - b.bottom);
  return Math.min(...[".mb-cherche", ".mb-filtre-prix", ".mb-type-menu", ".mb-tri-menu:not(.mb-type-menu)"]
    .map((s) => document.querySelector(s)).filter((e) => e && e.getClientRects().length)
    .map((e) => ecart(e.getBoundingClientRect())));
});
const LARGEURS = [1440, 1280, 1024, 900, 861, 860, 768, 700, 601, 600, 430, 390, 375, 360];

try {
  for (const telephone of [false, true]) {
    const appareil = telephone ? "iPhone" : "ordinateur";
    console.log(`La grille, ${appareil}`);
    const contexte = await navigateur.newContext(telephone
      ? { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }
      : { viewport: { width: 1440, height: 900 } });
    await contexte.addInitScript(ECOUTE);
    const page = await contexte.newPage();
    const erreurs = [];
    page.on("pageerror", (e) => erreurs.push(e.message));
    await page.goto(ADRESSE + "/");
    await page.locator(".mb-tri:not([hidden])").waitFor();
    const onglet = (mot) => page.locator(".mb-transaction button", { hasText: new RegExp(`^${mot}$`) });
    const menu = (id, valeur) => page.evaluate(([i, v]) => { const s = document.getElementById(i); s.value = v; s.dispatchEvent(new Event("change")); }, [id, valeur]);

    cas("Tout est choisi et montre tous les biens", (await onglet("Tout").getAttribute("aria-pressed")) === "true" && (await visibles(page)).length === 5);
    await onglet("À louer").click();
    cas("À louer garde les locations", JSON.stringify((await visibles(page)).sort()) === '["appartement-dome","attique-champel"]');
    cas("À louer est marqué, Tout ne l'est plus", (await onglet("À louer").getAttribute("aria-pressed")) === "true" && (await onglet("Tout").getAttribute("aria-pressed")) === "false");
    cas("sous À louer, le bouton Prix s'efface", !(await page.locator(".mb-filtre-prix").isVisible()));
    await onglet("À vendre").click();
    cas("À vendre garde les ventes", (await visibles(page)).length === 3 && !(await visibles(page)).includes("attique-champel"));
    cas("sous À vendre, le bouton Prix revient", await page.locator(".mb-filtre-prix").isVisible());
    await menu("mb-tri", "prix-asc");
    cas("avec Trier : prix croissant, le prix sur demande à la fin", JSON.stringify(await visibles(page)) === '["appartement-bellevue","villa-azur","villa-ecrin"]');
    await page.locator(".mb-prix-bouton").click();
    await page.locator("#mb-prix-min").fill("2000000");
    await page.locator(".mb-prix-appliquer").click();
    cas("avec Prix : dès 2.0m, seule la villa à 3.5m", JSON.stringify(await visibles(page)) === '["villa-azur"]');
    await onglet("À louer").click();
    cas("sous À louer, la fourchette de prix ne vide pas la grille", (await visibles(page)).length === 2);
    await onglet("À vendre").click();
    cas("la fourchette revient sous À vendre", JSON.stringify(await visibles(page)) === '["villa-azur"]');
    await page.locator(".mb-prix-bouton").click();
    await page.locator(".mb-prix-effacer").click();
    await onglet("À louer").click();
    await menu("mb-type", "attiques");
    cas("avec Type : À louer et Attiques", JSON.stringify(await visibles(page)) === '["attique-champel"]');
    await menu("mb-type", "");
    await page.locator("#mb-cherche").fill("dome");
    cas("avec la recherche : À louer et « dome »", JSON.stringify(await visibles(page)) === '["appartement-dome"]');
    await onglet("Tout").click();
    cas("la recherche reste sous Tout", JSON.stringify(await visibles(page)) === '["appartement-dome"]');
    await page.locator("#mb-cherche").fill("");
    await onglet("À louer").click();
    await page.reload();
    await page.locator(".mb-tri:not([hidden])").waitFor();
    cas("le choix reste le temps de la visite", (await onglet("À louer").getAttribute("aria-pressed")) === "true" && (await visibles(page)).length === 2);
    await onglet("Tout").click();
    cas("rien ne déborde de l'écran", await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
    if (!telephone) {
      // Toutes les largeurs, de l'ordinateur au téléphone, sous Tout puis sous À louer (le prix s'efface).
      const serres = [];
      for (const mot of ["Tout", "À louer"]) {
        await onglet(mot).click();
        for (const largeur of LARGEURS) {
          await page.setViewportSize({ width: largeur, height: 900 });
          const e = await air(page);
          if (e < 16 || await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)) serres.push(`${mot} ${largeur} px : ${Math.round(e)} px`);
        }
      }
      await page.setViewportSize({ width: 1440, height: 900 });
      await onglet("Tout").click();
      cas("au moins 16 px entre le choix et la recherche ou les menus, de 1440 à 360 px, sans débordement", !serres.length);
      if (serres.length) console.log("         " + serres.join(" ; "));
    } else {
      cas("au moins 16 px entre le choix et la recherche ou les menus", (await air(page)) >= 16);
    }
    if (telephone) {
      cas("au téléphone, la recherche et le choix sur une ligne, les menus dessous", await page.evaluate(() => {
        const milieu = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return Math.round((b.top + b.bottom) / 2); };
        return Math.abs(milieu(".mb-cherche") - milieu(".mb-transaction")) < 6 && milieu(".mb-filtre-prix") > milieu(".mb-transaction") + 20;
      }));
    } else {
      cas("sur ordinateur, tout tient sur une ligne", await page.evaluate(() => {
        const milieux = [".mb-cherche", ".mb-transaction", ".mb-filtre-prix", "#mb-tri-bouton"].map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return (b.top + b.bottom) / 2; });
        return Math.max(...milieux) - Math.min(...milieux) < 6;
      }));
    }

    console.log(`Les photos de la grille, ${appareil}`);
    const photo = page.locator(".mb-carte .mb-visuel img").first();
    const centre = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2, b]; };
    await gestes(page);
    if (!telephone) {
      await photo.click({ button: "right" });
      await page.locator(".mb-carte .mb-titre").first().click({ button: "right" });
      const g = await gestes(page);
      cas("le clic droit sur une photo n'ouvre plus de menu", g.some((x) => x.type === "contextmenu" && x.cible === "IMG" && x.retenu));
      cas("le clic droit ailleurs sur la carte reste libre", g.some((x) => x.type === "contextmenu" && x.cible !== "IMG" && !x.retenu));
      const [x, y, b] = await centre(photo);
      await page.mouse.move(x, y);
      await page.mouse.down();
      await page.mouse.move(x + 40, y + 30, { steps: 6 });
      await page.mouse.move(b.x + b.width + 200, y + 60, { steps: 6 });
      await page.mouse.up();
      const d = (await gestes(page)).filter((x) => x.type === "dragstart");
      cas("une photo ne se glisse plus", d.length > 0 && d.every((x) => x.retenu));
    } else {
      const [x, y] = await centre(photo);
      const cdp = await contexte.newCDPSession(page);
      await cdp.send("Input.synthesizeTapGesture", { x, y, duration: 1200, tapCount: 1, gestureSourceType: "touch" });
      await page.waitForTimeout(300);
      const g = await gestes(page);
      cas("l'appui long sur une photo n'ouvre plus de menu (Android)", g.some((x) => x.type === "contextmenu" && x.cible === "IMG" && x.retenu));
      cas("l'appui long ne quitte pas la grille", !new URL(page.url()).hash);
    }
    cas("une photo ne se sélectionne pas", await photo.evaluate((i) => getComputedStyle(i).userSelect === "none"));
    await photo.click();
    cas("un clic sur la photo ouvre toujours le bien", new URL(page.url()).hash === "#villa-azur" || new URL(page.url()).hash === "#appartement-bellevue");
    cas("aucune erreur dans la grille", !erreurs.length);

    console.log(`La fiche, ${appareil}`);
    await page.goto(ADRESSE + "/fiche");
    const vignette = page.locator(".fm-photos [data-photo] img").first();
    await vignette.scrollIntoViewIfNeeded();
    await gestes(page);
    if (!telephone) {
      await vignette.click({ button: "right" });
      cas("le clic droit sur une photo de la galerie n'ouvre plus de menu", (await gestes(page)).some((x) => x.type === "contextmenu" && x.cible === "IMG" && x.retenu));
    }
    await vignette.click();
    cas("la galerie ouvre la visionneuse", await page.locator(".fm-visionneuse").evaluate((d) => d.open));
    const image = page.locator(".fm-visionneuse img");
    const avant = await image.getAttribute("src");
    if (!telephone) {
      await page.locator(".fm-visionneuse .fm-d").click();
      cas("la flèche passe à la photo suivante", (await image.getAttribute("src")) !== avant);
      await page.keyboard.press("ArrowLeft");
      cas("le clavier revient en arrière", (await image.getAttribute("src")) === avant);
      await image.click({ button: "right" });
      cas("le clic droit sur la photo de la visionneuse n'ouvre plus de menu", (await gestes(page)).some((x) => x.type === "contextmenu" && x.cible === "IMG" && x.retenu));
      await page.keyboard.press("Escape");
    } else {
      const cdp = await contexte.newCDPSession(page);
      const y = 420;
      await cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [{ x: 300, y }] });
      for (const x of [250, 190, 130, 90]) await cdp.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: [{ x, y }] });
      await cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
      cas("un balayage passe à la photo suivante", (await image.getAttribute("src")) !== avant);
      const [x2, y2] = await centre(image);
      await cdp.send("Input.synthesizeTapGesture", { x: x2, y: y2, duration: 1200, tapCount: 1, gestureSourceType: "touch" });
      await page.waitForTimeout(300);
      cas("l'appui long sur la photo de la visionneuse n'ouvre plus de menu", (await gestes(page)).some((x) => x.type === "contextmenu" && x.cible === "IMG" && x.retenu));
      await page.locator(".fm-visionneuse .fm-fermer").click();
    }
    cas("la visionneuse se referme", !(await page.locator(".fm-visionneuse").evaluate((d) => d.open)));
    cas("aucune erreur dans la fiche", !erreurs.length);
    await contexte.close();
  }
} catch (e) {
  echecs.push("parcours interrompu : " + e.message.split("\n")[0]);
  console.log("  ÉCHEC parcours interrompu : " + e.message.split("\n")[0]);
} finally {
  await navigateur.close();
  serveur.close();
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
