// La grille et la fiche des trois sites dans un vrai navigateur (Playwright), sur ordinateur, iPhone (390 px) et iPhone
// couché : le choix « Tout », « À vendre », « À louer » (Greg, 26.11.2026) avec la recherche, le type, le prix et le
// tri ; les loyers triés au mois et les familles de Type sous « À louer » ; la bande à toutes les largeurs, en français
// et en anglais (rien de collé, rien de coupé, rien qui déborde) ; les photos qui ne s'enregistrent plus d'un clic
// droit, d'un appui long ni d'un glisser, sans rien casser (clic, galerie, visionneuse, balayage). Les pages sont faites
// du vrai balisage (scripts/myproperties_tri.py, scripts/myproperties_marbella_fiche.py) et des vrais scripts et
// feuilles du site.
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
const LOGO = "/images/65c68ba9c5c43c52f3496be5_logo-dark-mode-geneve.svg"; // le logo de la grille de Genève

// Un site comme Genève (loyers au mois) et un comme Dubaï (loyers à l'année).
const GENEVE = [
  { _recent: 3, slug: "immeuble-plainpalais", titre: "Immeuble Plainpalais", prix: "CHF 12’000’000.-", transaction: "vente", categorie_slug: "immeubles", details: [] },
  { _recent: 1, slug: "villa-azur", titre: "Villa Azur", prix: "CHF 3’500’000.-", transaction: "vente", categorie_slug: "villas", details: [["Surface habitable", "300 m²"], ["Chambres", "5"]] },
  { _recent: 6, slug: "appartement-bellevue", titre: "Appartement Bellevue", prix: "CHF 1’200’000.-", transaction: "vente", categorie_slug: "appartements", details: [["Chambres", "3"]] },
  { _recent: 2, slug: "villa-ecrin", titre: "Villa Écrin", prix: "Prix sur demande", transaction: "vente", categorie_slug: "villas", details: [] },
  { slug: "attique-champel", titre: "Attique à Champel", prix: "CHF 30’000.-/mois", transaction: "location", categorie_slug: "attiques", details: [] },
  { slug: "appartement-dome", titre: "Appartement Dôme", prix: "CHF 6’600.-/mois", transaction: "location", categorie_slug: "appartements", details: [] },
  { slug: "appartement-cluse", titre: "Appartement Cluse", prix: "CHF 12’000.-/mois", transaction: "location", categorie_slug: "appartements", details: [] },
];
const DUBAI = [
  // Les deux premières comme les plus hautes de fspdubai.com : un titre long, un quartier sur deux lignes, quatre chiffres.
  { slug: "villa-jumeirah", titre: "Livraison prochaine | rangée simple | Villa Jumeirah, plan de paiement 60/40", prix: "AED 6’700’000.-", transaction: "vente", categorie_slug: "villas",
    details: [["Quartier", "Nad Al Sheba Gardens 4 - Nad Al Sheba"], ["Chambres", "3"], ["Salles de bains", "4"], ["Surface habitable", "309 m²"], ["Parkings", "2"]] },
  { slug: "appartement-marina", titre: "Élégant appartement type 3B | rangée simple | Marina Apartment", prix: "AED 155’000.-/an", transaction: "location", categorie_slug: "appartements",
    details: [["Quartier", "Dubai Marina - Marina Promenade"], ["Chambres", "3"], ["Salles de bains", "4"], ["Surface habitable", "399 m²"], ["Parkings", "2"]] },
  { slug: "villa-palm", titre: "Villa Palm", prix: "AED 900’000.-/an", transaction: "location", categorie_slug: "villas", details: [] },
  { slug: "bureau-canal", titre: "Canal Office", prix: "AED 120’000.-/an", transaction: "location", categorie_slug: "bureaux", details: [] },
];
const FICHE = {
  slug: "villa-azur", titre: "Villa Azur", prix: "CHF 3’500’000.-", categorie: "Villa", adresse: "Cologny", localite: "Cologny",
  description: ["Une villa au bord du lac."], details: [["Chambres", "5"]],
  photos: [1, 2, 3].map((n) => [`villa-azur-0${n}.jpg`, `Villa Azur, photo ${n}`]),
};
const PYTHON = `
import importlib.util, json, os, sys
def module(nom, fichier):
    spec = importlib.util.spec_from_file_location(nom, fichier)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m); return m
TRI = module("tri", sys.argv[1] + "/myproperties_tri.py")
FICHE = module("fiche", sys.argv[1] + "/myproperties_marbella_fiche.py")
sites, fiche = json.loads(sys.argv[2]), json.loads(sys.argv[3])
# Les cartes du vrai script des sites (carte() de myproperties-site-marbella.py), une destination par site ; il
# n'a pas besoin de BeautifulSoup pour une carte.
try:
    import bs4
except ImportError:
    import types; sys.modules["bs4"] = types.SimpleNamespace(BeautifulSoup=None)
def cartes(biens, destination):
    argv, sys.argv = sys.argv, ["site", "--destination", destination, "--hors-ligne"]
    SITE = module("site_" + destination, argv[1] + "/myproperties-site-marbella.py")
    sys.argv = argv
    return "".join(SITE.carte({"localite": "Genève", "photos": [[b["slug"] + ".jpg", ""]], **b}, "fr", i).replace('href="property/', 'href="#')
                   for i, b in enumerate(biens))
# Les vraies annonces de chaque site (la donnée figée, tests/reference/donnees/), en français et en anglais, dans l'ordre de
# l'accueil, plus une annonce au titre le plus long que la gestion accepte (140 caractères).
LONG = {"fr": "Appartement 2 ch. en étage élevé | Logement lumineux avec vue sur le canal et la piscine | prix d’origine (OP) | livraison prochaine en 2027",
        "en": "Modern 2 BR apartment on a high floor | Bright home with canal and pool view | original price (OP) | handover soon, 2027, easy payment plans"}
def reels(destination):
    argv, sys.argv = sys.argv, ["site", "--destination", destination, "--hors-ligne"]
    SITE = module("reel_" + destination, argv[1] + "/myproperties-site-marbella.py")
    sys.argv = argv
    SITE.CONFIG = os.path.join(argv[1], "..", "tests", "reference", "donnees")
    biens = [a for a in SITE.biens_du_site() if not a.get("prive")]
    long = json.loads(json.dumps(max(biens, key=lambda a: len(a["details"]))))
    long.update(slug="titre-le-plus-long", titre=LONG["fr"], en={**(long.get("en") or {}), "titre": LONG["en"]})
    return {"attributs": SITE.TAUX, "ville": SITE.SITE["ville"],
            "langues": {l: {"nav": SITE.langues("/", l),
                            "barre": TRI.barre(l, SITE.SITE["devise"], TRI.types_de(biens), TRI.transactions_de(biens)),
                            "cartes": "".join(SITE.carte(a, l, i) for i, a in SITE.par_prix(biens)),
                            "long": SITE.carte(long, l, 0) + SITE.carte(biens[0], l, 1)} for l in ("fr", "en")}}
assert all(len(t) == 140 for t in LONG.values())
print(json.dumps({
  "grilles": {nom: {"barre": {l: TRI.barre(l, devise, TRI.types_de(biens), TRI.transactions_de(biens)) for l in ("fr", "en")},
                    "cartes": cartes(biens, nom)} for nom, (devise, biens) in sites.items()},
  "fiche": FICHE.corps(fiche, "fr", {}, "", lieu="Cologny"),
  "reels": {d: reels(d) for d in ("geneve", "marbella", "dubai")},
}))
`;
const morceaux = JSON.parse(execFileSync(process.env.PYTHON || "python3",
  ["-c", PYTHON, path.join(RACINE, "scripts"), JSON.stringify({ geneve: ["CHF", GENEVE], dubai: ["AED", DUBAI] }), JSON.stringify(FICHE)], { encoding: "utf8" }));
const tete = (langue, feuilles) => `<!doctype html><html lang="${langue}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">`
  + feuilles.map((f) => `<link rel="stylesheet" href="/css/${f}">`).join("") + "</head><body>";
const grille = (nom, langue) => tete(langue, ["myproperties-marbella.css"])
  + `<div class="mb-haut"><header class="mb-barre"><div class="mb-barre-dedans"><a class="mb-logo" href="./"><img src="${LOGO}" alt="Four Seasons Properties"/></a>`
  + `<nav class="mb-langue mb-langue-haut" aria-label="Langue"><span aria-current="true">FR</span><a href="/en/">EN</a></nav></div></header>`
  + `${morceaux.grilles[nom].barre[langue]}</div><main class="mb-page"><div class="mb-grille">${morceaux.grilles[nom].cartes}</div></main>`
  + `<script src="/js/myproperties-grille.js" defer></script><script src="/js/myproperties-photos.js" defer></script></body></html>`;
// Une grille comme l'accueil d'un site : le logo de sa ville, le menu des devises (js/myproperties-devise.js) et la
// déconnexion (js/myproperties-session.js) dans la barre, les vraies cartes.
const reelle = (destination, langue, long) => {
  const r = morceaux.reels[destination], l = r.langues[langue];
  const attributs = Object.entries(r.attributs).map(([k, v]) => ` ${k}="${v}"`).join("");
  return tete(langue, ["myproperties-marbella.css"]).replace(`<html lang="${langue}">`, `<html lang="${langue}"${attributs}>`)
    + `<div class="mb-haut"><header class="mb-barre"><div class="mb-barre-dedans"><a class="mb-logo" href="./">`
    + `<img src="/images/65c68ba9c5c43c52f3496be5_logo-dark-mode-${r.ville}.svg" alt="Four Seasons Properties"/></a>`
    + `<nav class="mb-langue mb-langue-haut" aria-label="Langue">${l.nav}</nav></div></header>${l.barre}</div>`
    + `<main class="mb-page"><div class="mb-grille">${long ? l.long : l.cartes}</div></main>`
    + `<script src="/js/myproperties-grille.js" defer></script><script src="/js/myproperties-devise.js" defer></script>`
    + `<script src="/js/myproperties-session.js" defer></script><script src="/js/myproperties-haut.js" defer></script></body></html>`;
};
const PAGES = {
  ...Object.fromEntries(["geneve", "marbella", "dubai"].flatMap((d) => ["fr", "en"].flatMap((l) => [[`/reel/${d}/${l}/`, reelle(d, l)], [`/long/${d}/${l}/`, reelle(d, l, true)]]))),
  "/": grille("geneve", "fr"),
  "/en/": grille("geneve", "en"),
  "/dubai": grille("dubai", "fr"),
  "/fiche": tete("fr", ["myproperties-marbella.css", "myproperties-marbella-fiche.css"]) + morceaux.fiche.replace("{DOMAINE}", "fspgeneva.com").replace("_logo-dark-mode.svg", "_logo-dark-mode-geneve.svg")
    + `<script src="/js/myproperties-marbella.js" defer></script><script src="/js/myproperties-photos.js" defer></script></body></html>`,
};

const serveur = http.createServer((req, res) => {
  const chemin = decodeURIComponent(new URL(req.url, "http://x").pathname);
  if (PAGES[chemin]) { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end(PAGES[chemin]); }
  // La fiche d'un bien ouverte depuis une grille réelle (le retour sur la carte vue) : une page vide suffit.
  if (/^\/reel\/[a-z]+\/[a-z]+\/property\//.test(chemin)) { res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); return res.end("<!doctype html><title>Bien</title>"); }
  if (chemin === "/__session") { res.writeHead(200, { "content-type": "application/json" }); return res.end('{"connecte":true}'); }
  const f = path.join(SITE, chemin);
  const existe = f.startsWith(SITE) && fs.existsSync(f) && fs.statSync(f).isFile();
  if ((chemin.startsWith("/images/") || /\/images\/[^/]+\.(jpe?g|png|webp)$/i.test(chemin)) && !existe) { res.writeHead(200, { "content-type": "image/jpeg" }); return res.end(fs.readFileSync(PHOTO)); }
  if (/^\/(css|js|fonts|images)\//.test(chemin) && existe) {
    res.writeHead(200, { "content-type": { ".css": "text/css", ".js": "text/javascript", ".woff2": "font/woff2", ".svg": "image/svg+xml", ".jpg": "image/jpeg" }[path.extname(f)] || "application/octet-stream" });
    return res.end(fs.readFileSync(f));
  }
  res.writeHead(404); res.end();
});
await new Promise((ok) => serveur.listen(0, "127.0.0.1", ok));
const ADRESSE = `http://localhost:${serveur.address().port}`;

let reussis = 0;
const echecs = [];
function cas(nom, ok, detail) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
  if (!ok && detail !== undefined) console.log(`         ${typeof detail === "string" ? detail : JSON.stringify(detail)}`);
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
// Un choix dans un menu dessiné (Type, Trier), comme au doigt : le bouton, puis la ligne. Le libellé du bouton suit.
const menu = async (page, id, valeur) => {
  await page.locator(`#${id}-bouton`).click();
  await page.locator(`#${id}-${valeur || "tous"}`).click();
};
const ouvrirPage = async (page, chemin) => { await page.goto(ADRESSE + chemin); await page.locator(".mb-tri:not([hidden])").waitFor(); };
// Les familles que la liste de Type montre.
const familles = (page) => page.evaluate(() => [...document.querySelectorAll("#mb-type-bouton + .mb-tri-liste li")].filter((li) => !li.hidden).map((li) => li.dataset.valeur || "tous"));
// De l'air, rien de collé (Julien, 26.11.2026) : le plus petit écart entre le choix et la recherche ou un menu visible.
const air = (page) => page.evaluate(() => {
  const choix = document.querySelector(".mb-transaction").getBoundingClientRect();
  const ecart = (b) => Math.max(b.left - choix.right, choix.left - b.right, b.top - choix.bottom, choix.top - b.bottom);
  return Math.min(...[".mb-cherche", ".mb-filtre-prix", ".mb-type-menu", ".mb-tri-menu:not(.mb-type-menu)"]
    .map((s) => document.querySelector(s)).filter((e) => e && e.getClientRects().length)
    .map((e) => ecart(e.getBoundingClientRect())));
});
// Les boutons de la bande dont le texte passe sur deux lignes (« Tous les / types »).
const coupes = (page) => page.evaluate(() => [...document.querySelectorAll(".mb-tri-bouton > span, .mb-prix-bouton > span, .mb-transaction button")]
  .filter((e) => e.getClientRects().length).filter((e) => {
    const r = document.createRange();
    r.selectNodeContents(e);
    return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size > 1;
  }).map((e) => e.textContent.trim()));
const deborde = (page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);
// « Rechercher » tient-il dans le champ ?
const rechercheCoupee = (page) => page.evaluate(() => {
  const champ = document.querySelector("#mb-cherche");
  const style = getComputedStyle(champ);
  const mesure = document.createElement("canvas").getContext("2d");
  mesure.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  return champ.clientWidth < Math.ceil(mesure.measureText(champ.placeholder).width);
});
const LARGEURS = [1440, 1366, 1280, 1180, 1121, 1120, 1100, 1045, 1024, 960, 900, 861, 860, 768, 700, 601, 600, 480, 430, 390, 375, 360, 340, 320];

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
    await ouvrirPage(page, "/");
    const onglet = (mot) => page.locator(".mb-transaction button", { hasText: new RegExp(`^${mot}$`) });

    cas("Tout est choisi et montre tous les biens", (await onglet("Tout").getAttribute("aria-pressed")) === "true" && (await visibles(page)).length === 7);
    await onglet("À louer").click();
    cas("À louer garde les locations", JSON.stringify((await visibles(page)).sort()) === '["appartement-cluse","appartement-dome","attique-champel"]');
    cas("À louer est marqué, Tout ne l'est plus", (await onglet("À louer").getAttribute("aria-pressed")) === "true" && (await onglet("Tout").getAttribute("aria-pressed")) === "false");
    cas("sous À louer, le bouton Prix s'efface", !(await page.locator(".mb-filtre-prix").isVisible()));
    await onglet("À vendre").click();
    cas("À vendre garde les ventes", (await visibles(page)).length === 4 && !(await visibles(page)).includes("attique-champel"));
    cas("sous À vendre, le bouton Prix revient", await page.locator(".mb-filtre-prix").isVisible());
    await menu(page, "mb-tri", "prix-asc");
    cas("avec Trier : prix croissant, le prix sur demande à la fin",
      JSON.stringify(await visibles(page)) === '["appartement-bellevue","villa-azur","immeuble-plainpalais","villa-ecrin"]', await visibles(page));
    // Les plus récents (Greg, 14.12.2026) : le rang d'ajout posé par scripts/myproperties-site-marbella.py.
    await menu(page, "mb-tri", "recent");
    cas("avec Trier : les plus récents, le dernier bien ajouté d'abord",
      JSON.stringify(await visibles(page)) === '["appartement-bellevue","immeuble-plainpalais","villa-ecrin","villa-azur"]', await visibles(page));
    await menu(page, "mb-tri", "prix-asc");
    await page.locator(".mb-prix-bouton").click();
    await page.locator("#mb-prix-min").fill("2000000");
    await page.locator(".mb-prix-appliquer").click();
    cas("avec Prix : dès 2.0m", JSON.stringify(await visibles(page)) === '["villa-azur","immeuble-plainpalais"]', await visibles(page));
    await onglet("À louer").click();
    cas("sous À louer, la fourchette de prix ne vide pas la grille", (await visibles(page)).length === 3);
    await onglet("À vendre").click();
    cas("la fourchette revient sous À vendre", JSON.stringify(await visibles(page)) === '["villa-azur","immeuble-plainpalais"]');
    await page.locator(".mb-prix-bouton").click();
    await page.locator(".mb-prix-effacer").click();
    await onglet("À louer").click();
    await menu(page, "mb-type", "attiques");
    cas("avec Type : À louer et Attiques", JSON.stringify(await visibles(page)) === '["attique-champel"]');
    await menu(page, "mb-type", "");
    await page.locator("#mb-cherche").fill("dome");
    cas("avec la recherche : À louer et « dome »", JSON.stringify(await visibles(page)) === '["appartement-dome"]');
    await onglet("Tout").click();
    cas("la recherche reste sous Tout", JSON.stringify(await visibles(page)) === '["appartement-dome"]');
    await page.locator("#mb-cherche").fill("");
    await onglet("À louer").click();
    await page.reload();
    await page.locator(".mb-tri:not([hidden])").waitFor();
    cas("le choix reste le temps de la visite", (await onglet("À louer").getAttribute("aria-pressed")) === "true" && (await visibles(page)).length === 3);
    await onglet("Tout").click();
    cas("rien ne déborde de l'écran", !(await deborde(page)));
    cas("au moins 16 px entre le choix et la recherche ou les menus", (await air(page)) >= 16);
    if (telephone) {
      cas("au téléphone, la recherche et le choix sur une ligne, les menus dessous", await page.evaluate(() => {
        const milieu = (s) => { const b = document.querySelector(s).getBoundingClientRect(); return Math.round((b.top + b.bottom) / 2); };
        return Math.abs(milieu(".mb-cherche") - milieu(".mb-transaction")) < 6 && milieu(".mb-filtre-prix") > milieu(".mb-transaction") + 20;
      }));
      await page.evaluate(() => window.scrollTo(0, 900));
      await page.waitForTimeout(100);
      cas("debout, la bande reste en haut avec la barre", await page.evaluate(() => {
        const b = document.querySelector(".mb-tri").getBoundingClientRect();
        return b.top > 0 && b.bottom < 260;
      }));
      await page.evaluate(() => window.scrollTo(0, 0));
    } else {
      cas("sur ordinateur, tout tient sur une ligne", await page.evaluate(() => {
        const milieux = [".mb-cherche", ".mb-transaction", ".mb-filtre-prix", "#mb-tri-bouton"].map((s) => { const b = document.querySelector(s).getBoundingClientRect(); return (b.top + b.bottom) / 2; });
        return Math.max(...milieux) - Math.min(...milieux) < 6;
      }));

      console.log("Les loyers sous À louer (relecture du 27.11.2026)");
      await menu(page, "mb-tri", "prix-desc");
      cas("sous Tout, rien ne change : les ventes par prix, puis le reste dans l'ordre",
        JSON.stringify(await visibles(page)) === '["immeuble-plainpalais","villa-azur","appartement-bellevue","villa-ecrin","attique-champel","appartement-dome","appartement-cluse"]', await visibles(page));
      await onglet("À louer").click();
      cas("Genève, au mois : prix décroissant trie les loyers", JSON.stringify(await visibles(page)) === '["attique-champel","appartement-cluse","appartement-dome"]', await visibles(page));
      await menu(page, "mb-tri", "prix-asc");
      cas("Genève, au mois : prix croissant aussi", JSON.stringify(await visibles(page)) === '["appartement-dome","appartement-cluse","attique-champel"]', await visibles(page));
      await onglet("À vendre").click();
      cas("sous À vendre, rien ne change", JSON.stringify(await visibles(page)) === '["appartement-bellevue","villa-azur","immeuble-plainpalais","villa-ecrin"]', await visibles(page));
      await ouvrirPage(page, "/dubai");
      await onglet("À louer").click();
      await menu(page, "mb-tri", "prix-desc");
      cas("Dubaï, à l'année : prix décroissant trie les loyers", JSON.stringify(await visibles(page)) === '["villa-palm","appartement-marina","bureau-canal"]', await visibles(page));
      await menu(page, "mb-tri", "prix-asc");
      cas("Dubaï, à l'année : prix croissant aussi", JSON.stringify(await visibles(page)) === '["bureau-canal","appartement-marina","villa-palm"]', await visibles(page));
      await onglet("Tout").click();

      console.log("Les familles de Type sous À louer (relecture du 27.11.2026)");
      await ouvrirPage(page, "/");
      await menu(page, "mb-tri", "prix-desc");
      cas("sous Tout, toutes les familles du site", JSON.stringify(await familles(page)) === '["tous","villas","appartements","attiques","immeubles"]', await familles(page));
      await menu(page, "mb-type", "villas");
      await onglet("À louer").click();
      cas("sous À louer, seulement les familles qui ont une location", JSON.stringify(await familles(page)) === '["tous","appartements","attiques"]', await familles(page));
      cas("Villas, qui n'y est plus, ramène Type à « Tous les types »", (await page.locator("#mb-type").inputValue()) === ""
        && (await page.locator("#mb-type-bouton").textContent()).trim() === "Tous les types" && (await visibles(page)).length === 3);
      await page.locator("#mb-type-bouton").click();
      await page.keyboard.press("ArrowDown");
      const actif1 = await page.locator("#mb-type-bouton + .mb-tri-liste").getAttribute("aria-activedescendant");
      await page.keyboard.press("ArrowDown");
      const actif2 = await page.locator("#mb-type-bouton + .mb-tri-liste").getAttribute("aria-activedescendant");
      await page.keyboard.press("Escape");
      cas("au clavier, les flèches sautent les familles cachées", actif1 === "mb-type-appartements" && actif2 === "mb-type-attiques", [actif1, actif2]);
      await onglet("À vendre").click();
      cas("sous À vendre, pas d'Attiques (aucun à vendre)", JSON.stringify(await familles(page)) === '["tous","villas","appartements","immeubles"]', await familles(page));
      await onglet("Tout").click();

      console.log("La bande à toutes les largeurs, en français et en anglais");
      for (const [chemin, langue] of [["/", "français"], ["/en/", "anglais"]]) {
        await ouvrirPage(page, chemin);
        const tousMots = ["", "location"];
        const fautes = [];
        // Le tri par défaut d'abord (Prix décroissant), puis le libellé le plus long (Nombre de chambres).
        for (const tri of ["prix-desc", "chambres"]) {
          await menu(page, "mb-tri", tri);
          const libelle = (await page.locator("#mb-tri-bouton").textContent()).trim();
          const attendu = { "prix-desc": langue === "français" ? "Prix décroissant" : "Price, high to low", chambres: langue === "français" ? "Nombre de chambres" : "Bedrooms" }[tri];
          if (libelle !== attendu) fautes.push(`Trier affiche « ${libelle} » au lieu de « ${attendu} »`);
          for (const transaction of tousMots) {
            await page.locator(`.mb-transaction button[data-transaction="${transaction}"]`).click();
            for (const largeur of LARGEURS) {
              await page.setViewportSize({ width: largeur, height: 900 });
              const e = await air(page);
              if (e < 16) fautes.push(`${tri} ${transaction || "tout"} ${largeur} px : ${Math.round(e)} px d'air`);
              if (await deborde(page)) fautes.push(`${tri} ${transaction || "tout"} ${largeur} px : la page déborde`);
              if (await rechercheCoupee(page)) fautes.push(`${tri} ${transaction || "tout"} ${largeur} px : « Rechercher » coupé`);
              if (largeur >= 861) {
                const c = await coupes(page);
                if (c.length) fautes.push(`${tri} ${transaction || "tout"} ${largeur} px : coupé ${c.join(", ")}`);
              }
            }
            await page.setViewportSize({ width: 1440, height: 900 });
          }
        }
        await menu(page, "mb-tri", "prix-desc");
        await page.locator('.mb-transaction button[data-transaction=""]').click();
        cas(`en ${langue}, de 1440 à 320 px : 16 px d'air, rien ne déborde, « Rechercher » entier, et de 861 px à 1440 px chaque bouton sur une ligne`, !fautes.length, fautes.slice(0, 8).join(" ; "));
      }
    }

    console.log(`Les photos de la grille, ${appareil}`);
    await ouvrirPage(page, "/");
    const photo = page.locator(".mb-carte .mb-visuel img").first();
    const centre = async (l) => { const b = await l.boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2, b]; };
    await photo.scrollIntoViewIfNeeded();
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
    const lien = await page.locator(".mb-carte").first().getAttribute("href");
    await photo.click();
    cas("un clic sur la photo ouvre toujours le bien", new URL(page.url()).hash === lien);
    cas("aucune erreur dans la grille", !erreurs.length, erreurs);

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
    cas("aucune erreur dans la fiche", !erreurs.length, erreurs);
    await contexte.close();
  }

  // Le téléphone couché (relecture du 27.11.2026) : seule la barre bleue reste en haut, la bande défile avec la page.
  console.log("L'iPhone couché");
  for (const [largeur, hauteur] of [[844, 390], [932, 430], [667, 375]]) {
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await contexte.newPage();
    await ouvrirPage(page, "/");
    const haut = await page.evaluate(() => document.querySelector(".mb-barre").getBoundingClientRect().height + document.querySelector(".mb-tri").getBoundingClientRect().height);
    await page.evaluate(() => window.scrollTo(0, 900));
    await page.waitForTimeout(100);
    const m = await page.evaluate(() => {
      const barre = document.querySelector(".mb-barre").getBoundingClientRect();
      const bande = document.querySelector(".mb-tri").getBoundingClientRect();
      return { barreHaut: Math.round(barre.top), collant: Math.round(barre.bottom), bandeBas: Math.round(bande.bottom), defile: scrollY };
    });
    cas(`${largeur} x ${hauteur} : la barre bleue reste en haut, la bande défile (${m.collant} px restent collés, ${Math.round(haut)} px avant)`,
      m.defile > 0 && m.barreHaut === 0 && m.bandeBas <= 0 && m.collant <= 100, m);
    cas(`${largeur} x ${hauteur} : la bande garde son air et ne déborde pas`, (await air(page)) >= 16 && !(await deborde(page)));
    await contexte.close();
  }

  // Deux biens côte à côte, chacun en entier sous la barre, et la barre plus basse (Greg, vocal du 06.12.2026), avec les
  // vraies annonces de chaque site, en français et en anglais, et une au titre le plus long que la gestion accepte. Le
  // texte ne sort jamais du cadre ; Safari peut réduire l'écran (844 x 340, 740 x 360, 667 x 325, 728 x 325 sur un
  // iPhone à encoche). Seul l'iPhone SE de première génération (568 x 320) n'a pas la place de tout (contexte.md).
  console.log("L'iPhone couché : les vraies cartes des trois sites");
  const TAILLES = [[844, 390], [932, 430], [667, 375], [844, 340], [740, 360], [667, 325], [728, 325], [568, 320]];
  for (const [largeur, hauteur] of TAILLES) {
    const contexte = await navigateur.newContext({ viewport: { width: largeur, height: hauteur }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await contexte.newPage();
    // « sans » : les vraies cartes sans la sous-grille (Safari avant iOS 16), le bloc @supports retiré de la feuille.
    // « chf » : les prix de Marbella et de Dubaï en francs, l'autre devise du menu (plus larges qu'en EUR), en dernier :
    // le choix reste dans l'onglet.
    for (const genre of ["reel", "long", "sans", "chf"]) for (const destination of ["geneve", "marbella", "dubai"]) for (const langue of ["fr", "en"]) {
      if (genre === "chf" && destination === "geneve") continue;
      await page.goto(`${ADRESSE}/${["sans", "chf"].includes(genre) ? "reel" : genre}/${destination}/${langue}/`);
      if (genre === "chf") {
        await page.evaluate(() => sessionStorage.setItem("fsp-devise", "CHF"));
        await page.reload();
      }
      await page.locator(".mb-tri:not([hidden])").waitFor();
      await page.locator(".mb-sortie").waitFor();
      const c = await page.evaluate(async (sans) => {
        if (sans) {
          // Le @supports de la sous-grille est dans le @media de l'iPhone couché.
          for (const f of document.styleSheets) for (const r of [...f.cssRules].filter((r) => r.cssRules))
            for (let j = r.cssRules.length - 1; j >= 0; j--) if ((r.cssRules[j].conditionText || "").includes("subgrid")) r.deleteRule(j);
          if (getComputedStyle(document.querySelector(".mb-carte")).display === "grid") throw new Error("sous-grille encore là");
        }
        const grille = document.querySelector(".mb-grille");
        const barre = document.querySelector(".mb-barre");
        const cartes = [...document.querySelectorAll(".mb-carte")].filter((x) => !x.hidden);
        // Le cadenas comme le pose js/myproperties-cadenas.js, et un blanc dans une liste de chiffres vide.
        for (const x of cartes) { const k = document.createElement("button"); k.className = "mb-cadenas"; x.append(k); x.classList.add("mb-avec-cadenas"); }
        grille.classList.add("mb-cadenas-pose");
        for (const ul of grille.querySelectorAll(".mb-chiffres")) if (!ul.children.length) ul.append("\n ");
        window.scrollTo(0, cartes[0].getBoundingClientRect().top + scrollY - barre.getBoundingClientRect().height);
        await new Promise((ok) => setTimeout(ok, 100));
        const b = barre.getBoundingClientRect();
        const place = innerHeight - b.height;
        const hors = [], trop = [], touche = [], coupes = [], inegales = [], basses = [];
        // Les deux cartes d'une rangée : photos de même hauteur, titres à la même hauteur.
        for (let i = 0; i + 1 < cartes.length; i += 2) {
          const [p, q] = [cartes[i], cartes[i + 1]].map((x) => x.querySelector(".mb-visuel").getBoundingClientRect());
          const [s, t] = [cartes[i], cartes[i + 1]].map((x) => x.querySelector(".mb-titre").getBoundingClientRect());
          if (Math.abs(p.top - q.top) > 0.5 || Math.abs(p.height - q.height) > 0.5 || Math.abs(s.top - t.top) > 0.5)
            inegales.push(`${cartes[i].getAttribute("href").split("/").pop()} ${Math.round(p.height)}/${Math.round(q.height)}`);
          // La place libre va dans la photo : sous le texte le plus haut de la rangée, aucun vide.
          const vides = [cartes[i], cartes[i + 1]].map((x) => {
            const corps = x.querySelector(".mb-corps"), fond = Math.max(...[...corps.children].map((e) => e.getBoundingClientRect().bottom));
            return corps.getBoundingClientRect().bottom - parseFloat(getComputedStyle(corps).paddingBottom) - fond;
          });
          if (Math.min(...vides) > 1) basses.push(`${cartes[i].getAttribute("href").split("/").pop()} vide sous le texte ${Math.round(Math.min(...vides))} px`);
        }
        let long = 0;
        for (const x of cartes) {
          const r = x.getBoundingClientRect();
          const slug = x.getAttribute("href").split("/").pop();
          if (slug === "titre-le-plus-long") long = Math.round(r.height);
          else if (r.height > place + 0.5) trop.push(`${slug} ${Math.round(r.height)}/${Math.round(place)}`);
          // Le texte dans la largeur du cadre de 8 px, prix et lieu compris (en hauteur, la carte grandit).
          for (const el of x.querySelectorAll(".mb-corps *")) {
            const e = el.getBoundingClientRect();
            if (e.height && e.right > r.right - 8 + 0.5) { hors.push(`${slug} ${el.className.baseVal ?? el.className ?? el.tagName}`); break; }
          }
          // Le quartier en entier, tel qu'on le voit : toutes ses lignes de texte dans sa boîte (une ligne rognée par une
          // limite de lignes reste posée sous la boîte). 3 px de marge : les lettres débordent un peu d'un interligne serré.
          const quartier = x.querySelector(".mb-lieu span"), boite = quartier.getBoundingClientRect();
          const plage = document.createRange();
          plage.selectNodeContents(quartier);
          const lignes = [...plage.getClientRects()];
          if (Math.max(...lignes.map((l) => l.bottom)) > boite.bottom + 3 || Math.max(...lignes.map((l) => l.right)) > boite.right + 1)
            coupes.push(`${slug} ${quartier.textContent} (${new Set(lignes.map((l) => Math.round(l.top))).size} lignes)`);
          // Le prix à droite du quartier, sur la même ligne (Julien, 06.12.2026 : « Il faut le garder à droite »), et aucun
          // mot du quartier hors de sa boîte ni sous le prix.
          const lieu = x.querySelector(".mb-lieu").getBoundingClientRect(), prix = x.querySelector(".mb-prix").getBoundingClientRect();
          const droite = Math.max(...lignes.map((l) => l.right));
          if (!(prix.top < lieu.bottom && prix.bottom > lieu.top) || droite > lieu.right + 0.5 || droite > prix.left + 0.5 || lieu.right > prix.left + 0.5)
            hors.push(`${slug} prix pas à droite du quartier (${quartier.textContent} | ${x.querySelector(".mb-prix").textContent})`);
          // La rangée a au moins la hauteur de l'écran moins la barre et l'air (96 px) : la photo prend la place libre.
          if (slug !== "titre-le-plus-long" && r.height < innerHeight - 96 - 0.5) basses.push(`${slug} ${Math.round(r.height)}/${innerHeight - 96}`);
          // La photo ne couvre jamais le texte.
          if (x.querySelector(".mb-visuel").getBoundingClientRect().bottom > x.querySelector(".mb-corps").getBoundingClientRect().top + 0.5) hors.push(`${slug} photo sur le texte`);
          const k = x.querySelector(".mb-cadenas").getBoundingClientRect();
          for (const el of x.querySelectorAll(".mb-prix, .mb-lieu span, .mb-chiffres li")) {
            const e = el.getBoundingClientRect();
            if (e.right > k.left + 6 && e.left < k.right - 6 && e.bottom > k.top + 6 && e.top < k.bottom - 6) { touche.push(slug); break; }
          }
        }
        // La barre : logo, devise, FR EN et déconnexion dans la largeur.
        const dedans = [...barre.querySelectorAll(".mb-barre-dedans > *")].every((el) => el.getBoundingClientRect().right <= innerWidth + 0.5);
        // Le site verrouillé : le mot de passe sur la photo de la carte la plus serrée, avec l'erreur la plus longue
        // (balisage de js/myproperties-cadenas.js). Champ et bouton à 44 px, rien de coupé.
        grille.setAttribute("data-verrou", "");
        const serree = cartes.reduce((m, x) => (x.querySelector(".mb-visuel").getBoundingClientRect().height < m.querySelector(".mb-visuel").getBoundingClientRect().height ? x : m));
        const visuel = serree.querySelector(".mb-visuel");
        const avant = Math.round(visuel.getBoundingClientRect().height);
        const panneau = document.createElement("div");
        panneau.className = "mb-verrou-panneau";
        panneau.lang = "en";
        panneau.innerHTML = '<input type="password" placeholder="Password" aria-label="Password for this property"/><button type="button">Enter</button>'
          + '<p class="mb-cadenas-erreur" role="alert">Too many attempts. Try again later.</p>';
        visuel.append(panneau);
        const mot = (lignes) => {
          const erreur = panneau.querySelector("p");
          erreur.style.flex = lignes === 2 ? "0 0 9em" : "";
          const v = visuel.getBoundingClientRect(), p = panneau.getBoundingClientRect();
          return { couvre: Math.round(v.bottom - serree.querySelector(".mb-corps").getBoundingClientRect().top), coupe: Math.round(Math.max(v.top - p.top, p.bottom - v.bottom)), lignes: (() => { const r = document.createRange(); r.selectNodeContents(erreur); return new Set([...r.getClientRects()].map((x) => Math.round(x.top))).size; })(),
            doigt: Math.min(...[...panneau.querySelectorAll("input, button")].map((el) => Math.round(el.getBoundingClientRect().height))) };
        };
        const une = mot(1), deux = mot(2);
        panneau.remove();
        grille.removeAttribute("data-verrou");
        // « Revenir en haut » (js/myproperties-haut.js) ne couvre aucun cadenas, à aucune hauteur de défilement : le
        // bouton est fixe et chaque cadenas passe sous toutes les hauteurs de l'écran, donc aucun ne doit partager sa
        // colonne.
        window.scrollTo(0, document.documentElement.scrollHeight / 2);
        await new Promise((ok) => setTimeout(ok, 400));
        const haut = document.querySelector(".mb-haut-page"), sousHaut = [];
        const hautVu = !!haut && haut.classList.contains("visible") && getComputedStyle(haut).visibility === "visible";
        if (hautVu) {
          const h = haut.getBoundingClientRect();
          for (const k of document.querySelectorAll(".mb-carte:not([hidden]) .mb-cadenas")) {
            const e = k.getBoundingClientRect();
            if (e.right > h.left && e.left < h.right) sousHaut.push(`${k.closest(".mb-carte").getAttribute("href").split("/").pop()} ${Math.round(e.left)}-${Math.round(e.right)} / ${Math.round(h.left)}-${Math.round(h.right)}`);
          }
        }
        return { barre: Math.round(b.height), logo: barre.querySelector(".mb-logo img").getAttribute("src").split("-").pop(),
          devise: !!barre.querySelector(".mb-devise"), sortie: !!barre.querySelector(".mb-sortie"), dedans,
          colonnes: getComputedStyle(grille).gridTemplateColumns.split(" ").length,
          cartes: cartes.length, trop, hors, touche, coupes, inegales, long, place: Math.round(place),
          panneau: { photo: avant, une, deux }, basses, haut: { vu: hautVu, sous: sousHaut }, monnaie: (document.querySelector(".mb-prix").textContent.match(/^\s*([A-Z]{3})/) || [])[1] };
      }, genre === "sans");
      const ici = `${largeur} x ${hauteur} ${destination} ${langue}${genre === "chf" ? " en CHF" : ""}`;
      if (genre === "chf" && c.monnaie !== "CHF") cas(`${ici} : les prix passent en francs`, false, c.monnaie);
      if (genre === "long") {
        // Le titre le plus long que la gestion accepte : jamais coupé ni hors du cadre ; entier si la place le permet.
        cas(`${ici} : un titre de 140 caractères reste dans le cadre`, !c.hors.length && !c.touche.length && !c.inegales.length, { hors: c.hors, touche: c.touche, inegales: c.inegales });
        if (c.long > c.place) console.log(`         (titre de 140 caractères : la carte fait ${c.long} px pour ${c.place})`);
        continue;
      }
      const sans = genre === "sans" ? " sans sous-grille" : "";
      if (sans) {
        cas(`${ici}${sans} : le texte dans la carte, le cadenas à l'écart, aucun quartier coupé`, c.colonnes === 2 && !c.hors.length && !c.touche.length && !c.coupes.length,
          { hors: c.hors.slice(0, 3), touche: c.touche.slice(0, 3), coupes: c.coupes.slice(0, 3) });
        if (!(largeur === 568 && hauteur === 320)) cas(`${ici}${sans} : chaque vraie carte entière sous la barre (${c.place} px)`, !c.trop.length, c.trop.slice(0, 5));
      } else {
        const villeAttendue = { geneve: "geneve.svg", marbella: "marbella.svg", dubai: "dubai.svg" }[destination];
        cas(`${ici} : la barre en ${c.barre} px (60 au plus), logo de la ville, ${destination === "geneve" ? "" : "devise, "}FR EN et déconnexion`,
          c.barre <= 60 && c.logo === villeAttendue && c.devise === (destination !== "geneve") && c.sortie && c.dedans, c);
        cas(`${ici} : ${c.cartes} cartes, deux colonnes, le texte dans le cadre, le cadenas à l'écart`,
          c.colonnes === 2 && !c.hors.length && !c.touche.length, { colonnes: c.colonnes, hors: c.hors.slice(0, 3), touche: c.touche.slice(0, 3) });
        cas(`${ici} : dans chaque rangée, les deux photos à la même hauteur et les titres alignés`, !c.inegales.length, c.inegales.slice(0, 5));
        cas(`${ici} : aucun quartier coupé`, !c.coupes.length, c.coupes.slice(0, 5));
        if (!(largeur === 568 && hauteur === 320)) cas(`${ici} : chaque vraie carte entière sous la barre (${c.place} px)`, !c.trop.length, c.trop.slice(0, 5));
        else if (c.trop.length) console.log(`         (iPhone SE 1re génération, exception : ${c.trop.length} cartes sur ${c.cartes} dépassent)`);
      }
      cas(`${ici}${sans} : chaque rangée à la hauteur de l'écran moins 96 px au moins, la place libre dans la photo`, !c.basses.length, c.basses.slice(0, 5));
      cas(`${ici}${sans} : « Revenir en haut » ne couvre aucun cadenas`, c.haut.vu && !c.haut.sous.length, c.haut);
      cas(`${ici}${sans} : le mot de passe tient sur la photo, en une ligne et en deux (${c.panneau.une.lignes} et ${c.panneau.deux.lignes}), champ et bouton à 44 px, le texte poussé dessous`,
        c.panneau.une.coupe <= 0 && c.panneau.deux.coupe <= 0 && c.panneau.une.couvre <= 0 && c.panneau.deux.couvre <= 0 && c.panneau.deux.lignes >= 2 && c.panneau.une.doigt >= 44, c.panneau);
    }
    await contexte.close();
  }

  // La fiche prend aussi la barre basse en iPhone couché (voulu, Greg, 06.12.2026).
  {
    const contexte = await navigateur.newContext({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await contexte.newPage();
    await page.goto(ADRESSE + "/fiche");
    const h = await page.evaluate(() => Math.round(document.querySelector(".mb-barre").getBoundingClientRect().height));
    cas(`844 x 390 : la barre de la fiche tient en ${h} px (60 au plus)`, h <= 60, h);
    await contexte.close();
  }

  // Une fenêtre d'ordinateur basse, sans doigt, ne change pas : trois colonnes, la barre entière.
  {
    const contexte = await navigateur.newContext({ viewport: { width: 1366, height: 480 } });
    const page = await contexte.newPage();
    await ouvrirPage(page, "/");
    const o = await page.evaluate(() => ({ colonnes: getComputedStyle(document.querySelector(".mb-grille")).gridTemplateColumns.split(" ").length,
      barre: Math.round(document.querySelector(".mb-barre").getBoundingClientRect().height) }));
    cas(`1366 x 480 sans tactile : ${o.colonnes} colonnes, barre de ${o.barre} px, comme avant`, o.colonnes === 3 && o.barre > 70, o);
    await contexte.close();
  }

  // Les biens par accès (Greg, 09.12.2026) : une carte que rien n'ouvre pour la personne (data-bloque="", posé par le
  // worker avec aria-disabled et tabindex="-1") n'a pas de cadenas atteignable au clavier ; celle qui s'ouvre par le
  // mot de passe du bien (data-bloque="mdp") garde le leur. Une carte ouverte n'a pas de cadenas pour un visiteur
  // (Julien, 14.12.2026) : seul un bien fermé en porte un.
  {
    const contexte = await navigateur.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await contexte.newPage();
    await page.setContent('<html lang="fr"><body><div class="mb-grille">'
      + '<a data-bloque="" aria-disabled="true" tabindex="-1" class="mb-carte" href="property/~0123456789abcdef"><div class="mb-visuel"></div></a>'
      + '<a data-bloque="mdp" class="mb-carte" href="property/villa-azur"><div class="mb-visuel"></div></a>'
      + '<a class="mb-carte" href="property/villa-ecrin"><div class="mb-visuel"></div></a></div></body></html>');
    await page.addScriptTag({ path: path.join(SITE, "js", "myproperties-cadenas.js") });
    const o = await page.evaluate(() => [...document.querySelectorAll(".mb-carte")].map((c) => {
      const b = c.querySelector(".mb-cadenas");
      return { carte: c.tabIndex, cadenas: b ? b.tabIndex : null, libelle: b ? b.getAttribute("aria-label") : null };
    }));
    // Au clavier, depuis le haut de la page : ce qui prend le focus, dans l'ordre.
    const parcours = [];
    for (let i = 0; i < 4; i++) {
      await page.keyboard.press("Tab");
      parcours.push(await page.evaluate(() => { const a = document.activeElement; return a ? (a.closest(".mb-carte")?.getAttribute("href") || "") + (a.classList.contains("mb-cadenas") ? "#cadenas" : "") : ""; }));
    }
    cas("une carte que rien n'ouvre : ni elle ni son cadenas « Réservé » ne prennent le focus", o[0].carte === -1 && o[0].cadenas === -1 && o[0].libelle === "Réservé"
      && !parcours.some((x) => x.startsWith("property/~")), { o, parcours });
    cas("la carte qui s'ouvre par mot de passe garde son cadenas au clavier", o[1].cadenas === 0
      && parcours.includes("property/villa-azur#cadenas"), { o, parcours });
    cas("une carte ouverte n'a pas de cadenas pour un visiteur", o[2].cadenas === null && !parcours.includes("property/villa-ecrin#cadenas"), { o, parcours });
    // L'adresse en #cadenas (Julien, 17.12.2026) : la carte ouverte prend son cadenas ouvert, celle sous mot de passe
    // ne change pas, et le clic demande le mot de passe du cadenas.
    await page.evaluate(() => { location.hash = "cadenas"; });
    await page.waitForFunction(() => document.querySelector('[href="property/villa-ecrin"] .mb-cadenas'));
    const h = await page.evaluate(() => [...document.querySelectorAll(".mb-carte")].map((c) => c.querySelector(".mb-cadenas")?.getAttribute("aria-label") || null));
    await page.$eval('[href="property/villa-ecrin"] .mb-cadenas', (b) => b.click());
    const fenetre = await page.evaluate(() => document.querySelector(".mb-cadenas-fenetre").open);
    cas("#cadenas : la carte ouverte a son cadenas ouvert, le clic demande le mot de passe", h[2] === "Lock" && h[1] === o[1].libelle && h[0] === "Réservé" && fenetre, { h, fenetre });
    await contexte.close();
  }

  // Un téléphone debout dont l'écran rétrécit avec le clavier (412 x 330, plus large que haut) ne prend pas la grille
  // couchée : une colonne, la barre et les cartes d'avant.
  {
    const contexte = await navigateur.newContext({ viewport: { width: 412, height: 330 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await contexte.newPage();
    await page.goto(`${ADRESSE}/reel/marbella/fr/`);
    await page.locator(".mb-tri:not([hidden])").waitFor();
    const o = await page.evaluate(() => ({ colonnes: getComputedStyle(document.querySelector(".mb-grille")).gridTemplateColumns.split(" ").length,
      carte: getComputedStyle(document.querySelector(".mb-carte")).display, barre: getComputedStyle(document.querySelector(".mb-barre")).paddingTop,
      prix: getComputedStyle(document.querySelector(".mb-prix")).fontSize }));
    cas(`412 x 330 tactile : pas de grille couchée (${o.colonnes} colonne, carte en ${o.carte}, barre ${o.barre}, prix ${o.prix})`, o.colonnes === 1 && o.carte === "flex" && o.barre !== "14px" && o.prix !== "12.5px", o);
    await contexte.close();
  }

  // Sur iPad (Greg, 21.12.2026) : un bien ouvert depuis l'accueil, puis le logo, et l'accueil revient sur sa carte, sans
  // défilement animé ; ouvert dans un nouvel onglet, il reste en haut. Pour les trois sites, qui partagent la grille.
  for (const d of ["geneve", "marbella", "dubai"]) {
    const contexte = await navigateur.newContext({ viewport: { width: 820, height: 1180 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await contexte.newPage();
    const accueil = `/reel/${d}/fr/`;
    await ouvrirPage(page, accueil);
    const cible = page.locator(".mb-carte:not([hidden])").nth(5);
    await cible.scrollIntoViewIfNeeded();
    const href = await cible.getAttribute("href");
    await cible.tap();
    await page.waitForURL((u) => !u.pathname.endsWith(accueil));
    await ouvrirPage(page, accueil);
    const r = await page.evaluate((h) => { const c = document.querySelector(`.mb-carte[href="${h}"]`).getBoundingClientRect(); return { haut: Math.round(c.top), bas: Math.round(c.bottom), defile: Math.round(scrollY), h: innerHeight }; }, href);
    cas(`${d}, iPad : revenu par le logo, l'accueil est sur la carte du bien vu`, r.defile > 0 && r.haut >= 0 && r.bas <= r.h, r);
    await ouvrirPage(page, accueil);
    cas(`${d}, iPad : l'accueil rouvert ensuite repart en haut`, await page.evaluate(() => scrollY === 0));
    const autre = await contexte.newPage();
    await ouvrirPage(autre, accueil);
    cas(`${d}, iPad : dans un nouvel onglet, l'accueil est en haut`, await autre.evaluate(() => scrollY === 0));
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
