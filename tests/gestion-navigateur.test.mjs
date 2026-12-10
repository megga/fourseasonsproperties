// Le parcours de Greg dans la gestion, dans un vrai navigateur (Playwright, Chromium) : connexion puis Genève,
// les sites, une fiche, Modifier, les photos, une nouvelle annonce, les réglages, les paramètres d'Alix ; puis le
// téléphone et l'iPad. Le vrai worker sert la page, avec la fausse API GitHub et le faux R2 (tests/gestion-faux.mjs).
//
// À part de `npm test` (il faut Chromium) : npm run test:navigateur
// Chromium manque : npx playwright install chromium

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
const EMAIL = "essai@navigateur.test";
const MDP = "mot-de-passe-du-parcours";
const gh = fauxGithub(RACINE);
fauxGemini();
const R2 = fauxR2();
const D1 = await fauxD1();
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };
// Alix compose le PDF d'une annonce sur le socle MEGGA ; ici, la porte simulée rend un PDF de sa forme et garde ce
// que la gestion lui a demandé. La composition elle-même est testée dans megga-agents.
const pdfsComposes = [];
let socleEnPanne = false;
{
  const vrai = globalThis.fetch;
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://porte.socle.test/")) return vrai(url, init);
    pdfsComposes.push(Object.fromEntries(new URL(String(url)).searchParams));
    if (socleEnPanne) return new Response("boum", { status: 502 });
    return new Response("%PDF-1.7\n" + "%".repeat(30000), { headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="fiche.pdf"' } });
  };
}
const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: "gregory-lyonnet", email: EMAIL, role: "admin", hash: await fabriquerHash(MDP) }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30), PHOTOS: R2, RECHERCHES: D1,
  ACCES_SECRET: "a".repeat(40), COMPTEURS: D1,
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
// Un temps mesuré (ms). Sur le Mac, un dépassement est un échec. Sur GitHub Actions, le processeur partagé varie
// d'un passage à l'autre (366 puis 1233 ms pour le même geste, 09.12.2026) : le dépassement est signalé, sans échec.
function mesure(nom, ok) {
  if (ok || !process.env.CI) return cas(nom, ok);
  reussis++;
  console.log(`  lent  ${nom} (machine partagée, non compté)`);
}
const donnees = () => gh.donnees();
const lireR2 = (cle) => R2.objets.has(cle);

let navigateur;
try {
  navigateur = await chromium.launch();
} catch (e) {
  console.error("Chromium introuvable : npx playwright install chromium\n" + String(e.message).split("\n")[0]);
  serveur.close();
  process.exit(1);
}
const page = await navigateur.newPage({ viewport: { width: 1440, height: 900 } });
const erreurs = [];
page.on("pageerror", (e) => erreurs.push(e.message));
const toast = async (texte) => { await page.locator("#toast", { hasText: texte }).waitFor({ timeout: 8000 }); return true; };
const pret = () => page.waitForFunction(() => typeof S !== "undefined" && S.pret && document.querySelectorAll(".carte, .liste-ligne, .vide").length > 0);
// Les gestes envoyés au serveur sont tous partis (le rangement des photos n'attend plus le serveur pour s'afficher).
const calme = () => page.waitForFunction(() => !document.body.classList.contains("occupe"));

try {
  console.log("Connexion et arrivée");
  await page.goto(ADRESSE + "/gestion/connexion");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="pass"]', MDP);
  await Promise.all([page.waitForURL(/\/gestion\/$/), page.locator('#formulaire [type="submit"]').click()]);
  await pret();
  cas("à la connexion, Greg arrive sur Genève", (await page.textContent("h1.titre-page")).trim() === "Genève");
  cas("seulement les biens de Genève", await page.evaluate(() => filtrer().every((b) => b.site === "geneve")));
  // V2.3.1 (Greg, 22.11.2026) : la liste par défaut, les derniers biens enregistrés en premier.
  // La même règle que la gestion : la date d'ajout d'abord (les biens créés depuis la V2.3.1 en ont une), puis l'ordre.
  const derniere = donnees().annonces.map((a, i) => ({ ...a, i })).filter((a) => a.localite_slug !== "marbella" && a.localite_slug !== "dubai")
    .sort((a, b) => (b.ajoutee || "").localeCompare(a.ajoutee || "") || b.i - a.i)[0].slug;
  cas("la liste, pas la grille, à l'ouverture", await page.locator("#vue .liste-ligne").count() > 0 && await page.locator("#vue .carte").count() === 0);
  cas("« Les plus récents » : le dernier bien enregistré en tête", (await page.getAttribute("#vue .liste-ligne", "data-v")) === derniere);
  await page.evaluate(() => { S.prix = "decroissant"; rendre(); });
  const enTetePrix = await page.getAttribute("#vue .liste-ligne", "data-v");
  await page.evaluate(() => { S.prix = ""; rendre(); });
  cas("…et le tri change bien l'ordre", enTetePrix !== derniere && (await page.getAttribute("#vue .liste-ligne", "data-v")) === derniere);
  // Prix croissant (Greg, 06.12.2026) : l'ordre inverse du décroissant, les prix sur demande toujours en fin de liste.
  const ordrePrix = (sens) => page.evaluate((t) => { S.prix = t; rendre(); const c = (b) => b.montant == null ? null : b.montant * TAUX[b.devise]; return filtrer().map(c); }, sens);
  const monte = await ordrePrix("croissant"), descend = await ordrePrix("decroissant");
  const chiffres = (l) => l.filter((x) => x != null), finSurDemande = (l) => l.slice(l.findIndex((x) => x == null)).every((x) => x == null) || !l.includes(null);
  cas("« Prix croissant » : du moins cher au plus cher, les prix sur demande à la fin",
    chiffres(monte).every((x, i, t) => i === 0 || t[i - 1] <= x) && finSurDemande(monte)
    && chiffres(descend).every((x, i, t) => i === 0 || t[i - 1] >= x) && finSurDemande(descend) && monte.length === descend.length);
  await page.evaluate(() => { S.prix = ""; rendre(); });
  // Le tri par prix dans son propre menu, juste après « Les plus récents » (Greg, vocal du 10.12.2026).
  const menus = await page.evaluate(() => [...document.querySelectorAll(".filtres select")].map((s) => [s.dataset.c, [...s.options].map((o) => o.textContent)]));
  const iTri = menus.findIndex(([c]) => c === "tri");
  cas("ordinateur : « Les plus récents », puis un menu pour le prix et un pour la surface",
    iTri >= 0 && menus[iTri][1].join("|") === "Les plus récents"
    && menus[iTri + 1]?.[0] === "prix" && menus[iTri + 1][1].join("|") === "Trier par prix|Prix croissant|Prix décroissant"
    && menus[iTri + 2]?.[0] === "surface" && menus[iTri + 2][1].join("|") === "Trier par surface|Surface décroissante");
  await page.click("#f-prix + .deroulant");
  await page.click('.menu-deroulant .sugg[data-valeur="croissant"]');
  await page.waitForTimeout(100);
  const ordreAffiche = await page.evaluate(() => [...document.querySelectorAll("#vue .liste-ligne")].map((e) => { const b = bienDe(e.dataset.v); return b.montant == null ? null : b.montant * TAUX[b.devise]; }));
  const prixAffiches = ordreAffiche.filter((x) => x != null);
  cas("…choisir « Prix croissant » au clic trie toute la liste affichée par prix", prixAffiches.length > 2 && prixAffiches.every((x, i, t) => i === 0 || t[i - 1] <= x)
    && (await page.textContent("#f-prix + .deroulant")).trim() === "Prix croissant");
  // Les lignes de la barre se reconnaissent à leur hauteur (un élément commence une ligne s'il est sous le bas de la
  // précédente), pas à leur top arrondi : le bouton et les menus d'une même ligne n'ont pas le même top. À 1280 px, la barre
  // passe à la ligne avec ou sans prix choisi.
  await page.setViewportSize({ width: 1280, height: 900 });
  const lignesBarre = await page.evaluate(() => {
    const r = [...document.querySelectorAll(".filtres > .deroulant, .filtres > .btn")].map((e) => e.getBoundingClientRect()).sort((x, y) => x.top - y.top), lignes = [];
    for (const x of r) { const l = lignes.at(-1); if (l && x.top < l.bas) { l.haut = Math.min(l.haut, x.top); l.bas = Math.max(l.bas, x.bottom); } else lignes.push({ haut: x.top, bas: x.bottom }); }
    return lignes;
  });
  await page.setViewportSize({ width: 1440, height: 900 });
  cas("…à 1280 px, la barre passe à la ligne avec 16 px au moins entre les deux lignes", lignesBarre.length >= 2 && lignesBarre.every((l, i) => i === 0 || l.haut - lignesBarre[i - 1].bas >= 16));
  await page.click("#f-surface + .deroulant");
  await page.click('.menu-deroulant .sugg[data-valeur="decroissante"]');
  await page.waitForTimeout(100);
  // Chaque menu garde son choix (Julien, 10.12.2026) : la liste suit le prix, la surface départage les prix égaux.
  const pile = await page.evaluate(() => [...document.querySelectorAll("#vue .liste-ligne")].map((e) => { const b = bienDe(e.dataset.v); return [b.montant == null ? null : b.montant * TAUX[b.devise], b.surface || 0]; }));
  cas("…« Surface décroissante » garde le prix choisi : la liste suit le prix, puis la surface",
    await page.evaluate(() => S.prix === "croissant" && S.surface === "decroissante") && (await page.textContent("#f-prix + .deroulant")).trim() === "Prix croissant"
    && pile.every(([x, s], i) => i === 0 || (() => { const [px, ps] = pile[i - 1]; if (px == null) return x == null; if (x == null) return true; return px < x || (px === x && ps >= s); })()));
  await page.evaluate(() => { S.prix = ""; rendre(); });
  const surfaces = await page.evaluate(() => [...document.querySelectorAll("#vue .liste-ligne")].map((e) => bienDe(e.dataset.v).surface || 0));
  cas("…sans prix, « Surface décroissante » range la liste par surface", surfaces.length > 2 && surfaces.every((x, i, t) => i === 0 || t[i - 1] >= x));
  await page.evaluate(() => { S.prix = "croissant"; rendre(); });
  await page.click("#f-tri + .deroulant");
  await page.click('.menu-deroulant .sugg[data-valeur="recent"]');
  await page.waitForTimeout(100);
  cas("…et revenir à « Les plus récents » efface le prix et la surface", await page.evaluate(() => S.prix === "" && S.surface === "" && S.tri === "recent")
    && (await page.textContent("#f-surface + .deroulant")).trim() === "Trier par surface"
    && (await page.textContent("#f-prix + .deroulant")).trim() === "Trier par prix" && (await page.getAttribute("#vue .liste-ligne", "data-v")) === derniere);

  console.log("La version");
  cas("le numéro de version est sous Réglages et Déconnexion", (await page.textContent("#version")).trim() === await page.evaluate(() => VERSIONS[0].numero) && /^V\d+\.\d+\.\d+$/.test((await page.textContent("#version")).trim()));
  await page.click("#version");
  cas("il ouvre la page des versions, avec la date et les changements", (await page.textContent("h1.titre-page")).trim() === "Versions"
    && (await page.textContent(".version-bloc")).includes(await page.evaluate(() => VERSIONS[0].date)) && (await page.locator(".nouveautes li").count()) > 3);
  await page.click('#nav [data-a="aller-site"][data-v="geneve"]');

  console.log("Les sites");
  await page.click('#nav [data-a="aller-site"][data-v="dubai"]');
  cas("Dubaï", (await page.textContent("h1.titre-page")).trim() === "Dubaï");
  await page.click('#nav [data-a="aller-site"][data-v="marbella"]');
  cas("Marbella", (await page.textContent("h1.titre-page")).trim() === "Marbella");
  await page.click('#nav [data-a="aller-site"][data-v="geneve"]');

  console.log("Fluidité");
  // Chaque geste : le temps de calcul, puis l'image la plus longue pendant son animation (60 images par seconde = 17 ms).
  const mesurerTout = () => page.evaluate(async () => {
    const att = (ms) => new Promise((r) => setTimeout(r, ms));
    async function mesurer(nom, geste) {
      const ecarts = [];
      let prec = 0, fin = false;
      const boucle = (t) => { if (prec) ecarts.push(t - prec); prec = t; if (!fin) requestAnimationFrame(boucle); };
      requestAnimationFrame(boucle);
      await att(50);
      const t0 = performance.now();
      geste();
      const calcul = performance.now() - t0;
      await att(600);
      fin = true;
      return { nom, calcul: Math.round(calcul), image: Math.round(Math.max(...ecarts)) };
    }
    const slug = BIENS.find((b) => b.site === "geneve" && b.photos.length > 2).slug;
    return [
      await mesurer("Genève vers Marbella", () => A["aller-site"]("marbella")),
      await mesurer("vers tout le portefeuille", () => A["aller-site"]("tous")),
      await mesurer("onglet Villas", () => A.groupe("Villas")),
      await mesurer("liste", () => A.affichage("liste")),
      await mesurer("grille", () => A.affichage("grille")),
      await mesurer("vers Genève", () => A["aller-site"]("geneve")),
      await mesurer("ouvrir une fiche", () => A.ouvrir(slug)),
      await mesurer("photo suivante", () => A["photo-pas"]("1")),
      await mesurer("Modifier", () => A.modifier()),
      await mesurer("fermer", () => A.fermer()),
      await mesurer("Photos", () => A.photos()),
      await mesurer("fermer", () => A.fermer()),
      await mesurer("retour", () => A.retour()),
      await mesurer("Recherches", () => A.aller("recherches")),
      await mesurer("Partenaires", () => A.aller("partenaires")),
      await mesurer("Paramètres", () => A.aller("parametres")),
      await mesurer("Nouvelle annonce", () => A.creer()),
      await mesurer("fermer", () => A.fermer()),
      await mesurer("vers Genève", () => A["aller-site"]("geneve")),
    ];
  });
  const montrer = (liste) => liste.forEach((m) => console.log(`       ${m.nom} : calcul ${m.calcul} ms, image la plus longue ${m.image} ms`));
  const mesures = await mesurerTout();
  montrer(mesures);
  mesure("aucun geste ne calcule plus de 50 ms", mesures.every((m) => m.calcul <= 50));
  mesure("aucune image de plus de 50 ms pendant les animations (pas d'à-coup visible)", mesures.every((m) => m.image <= 50));
  // Un téléphone moyen : le processeur ralenti quatre fois (Chrome DevTools).
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  console.log("     processeur quatre fois plus lent :");
  const lentes = await mesurerTout();
  montrer(lentes);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  mesure("téléphone moyen : aucun geste ne calcule plus de 100 ms", lentes.every((m) => m.calcul <= 100));
  mesure("téléphone moyen : aucune image de plus de 100 ms", lentes.every((m) => m.image <= 100));

  console.log("Une fiche et Modifier");
  const slug = await page.evaluate(() => BIENS.find((b) => b.site === "geneve" && b.statut === "enligne" && b.photos.length > 2).slug);
  await page.click(`#vue [data-a="ouvrir"][data-v="${slug}"]`);
  await page.waitForSelector(".f-titre");
  cas("la fiche s'ouvre", (await page.textContent(".f-titre")).length > 5);
  // Effacer (Greg, 26.11.2026) : à côté de la visibilité, avec confirmation ; le lien du site descend sur la ligne de la
  // référence, pour que le haut de la fiche tienne sur une ligne dès 1280 px.
  await page.click('.f-haut [data-a="effacer"]');
  cas("« Effacer » à côté de la visibilité demande confirmation", (await page.textContent("#f-titre")) === "Effacer ce bien ?");
  await page.click('#voile [data-a="annuler-fen"]');
  cas("annulé, le bien reste", donnees().annonces.some((a) => a.slug === slug) && await page.locator(".f-titre").count() === 1);
  cas("« Voir sur le site » est sur la ligne de la référence", await page.locator(".f-puces .voir-site").count() === 1);
  await page.setViewportSize({ width: 1280, height: 800 });
  cas("à 1280 px, le haut de la fiche tient sur une ligne", await page.evaluate(() => document.querySelector(".f-haut").getBoundingClientRect().height < 60));
  await page.setViewportSize({ width: 1440, height: 900 });
  cas("l'adresse n'est plus sous le titre", await page.locator(".f-tete .f-adresse").count() === 0 && !(await page.textContent(".f-tete")).includes(donnees().annonces.find((a) => a.slug === slug).adresse));
  await page.click('[data-a="modifier"]');
  await page.click('[data-a="partie-form"][data-v="textes"]');
  cas("plus de champ « Accroche »", await page.locator("#ch-accroche").count() === 0 && await page.locator("#ch-description").count() === 1);
  await page.fill("#ch-titre", "Titre changé dans le navigateur");
  await page.click("#form-ok");
  await toast("Enregistré");
  cas("le titre s'enregistre", donnees().annonces.find((a) => a.slug === slug).titre === "Titre changé dans le navigateur");
  cas("la fiche montre le nouveau titre", (await page.textContent(".f-titre")) === "Titre changé dans le navigateur");
  const premiere = await page.evaluate((x) => { const p = bienDe(x).description.find((d) => typeof d === "string") || ""; return p; }, slug);
  cas("l'ancienne accroche est remplacée par le début de la description", premiere.startsWith(donnees().annonces.find((a) => a.slug === slug).accroche));

  console.log("Commission, PDF, retour, archives");
  await page.click('[data-a="panneau"][data-v="Propriétaire"]').catch(() => {});
  await page.click('[data-a="proprietaire"]');
  await page.fill("#p-commission", "2,5");
  await page.click('[data-a="proprietaire-ok"]');
  await toast("Enregistré");
  cas("la commission reçue s'enregistre et se lit sur la fiche", (await page.textContent(".fiche-proprio")).includes("2,5 %"));
  {
    // Le PDF de l'annonce, à télécharger (Greg, 10.12.2026) : composé par Alix, il arrive en fichier.
    cas("la fiche propose « Télécharger le PDF » sous le titre", (await page.textContent(".f-puces")).includes("Télécharger le PDF"));
    const [telechargement] = await Promise.all([page.waitForEvent("download", { timeout: 60000 }), page.click('.f-puces a[data-a="pdf-prepare"]')]);
    const octets = fs.readFileSync(await telechargement.path());
    // Greg, vocal du 10.12.2026 : sous le titre, la fiche anonyme par défaut.
    cas("le PDF arrive en fichier, la fiche anonyme demandée à Alix pour cette annonce", octets.subarray(0, 5).toString() === "%PDF-" && octets.length > 20000
      && telechargement.suggestedFilename() === "fiche.pdf" && pdfsComposes.at(-1).version === "anonyme");
    cas("la fin du téléchargement est dite", await toast("PDF téléchargé"));
    socleEnPanne = true;
    await page.click('.f-puces a[data-a="pdf-prepare"]');
    cas("si Alix échoue, Greg lit pourquoi, sans quitter la fiche", await toast("Réessayez dans un instant") && await page.locator(".f-titre").count() === 1);
    socleEnPanne = false;
    await page.click('[data-a="panneau"][data-v="Documents"]').catch(() => {});
    const liens = await page.$$eval('.panneau a[data-a="pdf-prepare"]', (l) => l.map((a) => a.getAttribute("href")));
    cas("Documents propose la fiche de l'annonce et la fiche anonyme", liens.length === 2 && /version=marque/.test(liens[0]) && /version=anonyme/.test(liens[1]));
    await page.click('[data-a="langue"][data-v="en"]');
    cas("le PDF suit la langue choisie dans Présentation", /langue=en/.test(await page.getAttribute(".f-puces a[data-a=\"pdf-prepare\"]", "href")));
    await page.click('[data-a="langue"][data-v="fr"]');
  }
  {
    // Documents : tous les fichiers (Greg, 10.12.2026). Les fiches générées, puis « Sur le site », puis « Interne ».
    console.log("Documents");
    const PANNEAU = '.panneau:has([data-a="ajouter-document"])';
    const pdfOctets = Buffer.from("%PDF-1.7\n" + "%".repeat(2400));
    const xlsxOctets = Buffer.concat([Buffer.from([0x50, 0x4b, 0x03, 0x04]), Buffer.alloc(40000, 1)]);
    const groupes = () => page.evaluate((sel) => [...document.querySelectorAll(`${sel} .doc-groupe`)].map((g) => ({
      titre: g.querySelector(".doc-etiquette").textContent,
      lignes: [...g.querySelectorAll(".doc-ligne, .doc-envoi")].map((l) => ({ titre: l.querySelector("b").textContent, sous: l.querySelector(".sous").textContent, fleche: l.querySelector(".fleche")?.textContent || "" })) })), PANNEAU);
    const chiffre = () => page.evaluate((sel) => +(document.querySelector(`${sel} sup`)?.textContent || 0), PANNEAU);
    const interne = () => [...R2.objets.keys()].filter((k) => k.startsWith(`interne/${slug}/`));
    const nPublics = () => (donnees().annonces.find((a) => a.slug === slug).documents || []).length;

    const sansDoc = await page.evaluate(() => (BIENS.find((b) => !b.pdf.length && b.site === "geneve") || {}).slug);
    if (sansDoc) {
      await page.evaluate((x) => A.ouvrir(x), sansDoc);
      await page.waitForSelector(".f-titre");
      cas("Documents vide : une seule ligne, aucun groupe", (await page.textContent(`${PANNEAU} .non`)).trim() === "Aucun document, par exemple une plaquette, des plans ou un mandat."
        && await page.locator(`${PANNEAU} .doc-groupe`).count() === 0);
    }
    await page.evaluate((x) => A.ouvrir(x), slug);
    await page.waitForSelector(".f-titre");
    const publics0 = nPublics();
    cas("« Ajouter » en tête du panneau Documents", (await page.textContent(`${PANNEAU} .panneau-tete .btn`)).trim() === "Ajouter");
    cas("le choix de fichiers accepte PDF, images, vidéos et Office", /application\/pdf/.test(await page.getAttribute("#fichier-pdf", "accept"))
      && /\.docx/.test(await page.getAttribute("#fichier-pdf", "accept")) && /video\/mp4/.test(await page.getAttribute("#fichier-pdf", "accept")));
    const g0 = await groupes();
    cas("en tête les deux fiches générées, puis « Sur le site » seulement s'il y a des documents publics, pas d'« Interne » vide",
      await page.locator(`${PANNEAU} a[data-a="pdf-prepare"]`).count() === 2 && !g0.some((g) => g.titre === "Interne")
      && (publics0 ? g0[0]?.titre === "Sur le site" && g0[0].lignes.length === publics0 : !g0.length));

    // Trois fichiers d'un coup : un PDF, un tableur, et une page web refusée. Chacun part seul ; le refus n'arrête rien.
    await page.route("**/pieces?*", async (r) => { await new Promise((ok) => setTimeout(ok, 400)); await r.continue(); });
    await page.setInputFiles("#fichier-pdf", [
      { name: "plan_du_bien.pdf", mimeType: "application/pdf", buffer: pdfOctets },
      { name: "piege.html", mimeType: "text/html", buffer: Buffer.from("<script>alert(1)</script>") },
      { name: "budget-travaux.xlsx", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", buffer: xlsxOctets },
    ]);
    const enCours = await groupes();
    cas("les lignes paraissent tout de suite dans « Interne », avec « Envoi… » et une jauge",
      enCours.find((g) => g.titre === "Interne")?.lignes.length === 3 && enCours.find((g) => g.titre === "Interne").lignes.every((l) => l.sous === "Envoi…")
      && await page.locator(`${PANNEAU} .doc-envoi .jauge`).count() === 3);
    cas("à la fin : « 2 documents ajoutés. »", await toast("2 documents ajoutés."));
    await page.unroute("**/pieces?*");
    const g1 = await groupes(), lignes1 = g1.find((g) => g.titre === "Interne")?.lignes || [];
    cas("les deux fichiers reconnus sont dans « Interne », dans l'ordre de dépôt", lignes1.length === 3 && /plan du bien/i.test(lignes1[0].titre) && /budget travaux/i.test(lignes1[1].titre));
    cas("sous le titre, le genre et le poids ; → pour un PDF, ↓ pour un tableur",
      /^PDF, \d+ Ko$/.test(lignes1[0]?.sous) && /^Excel, \d+ Ko$/.test(lignes1[1]?.sous) && lignes1[0]?.fleche === "→" && lignes1[1]?.fleche === "↓");
    cas("la page web refusée garde sa ligne avec la raison du serveur", /pas accepté/.test(lignes1[2]?.sous || "") && await page.locator(`${PANNEAU} .doc-envoi.refuse [data-a="doc-envoi-effacer"]`).count() === 1);
    await page.click(`${PANNEAU} [data-a="doc-envoi-effacer"]`);
    cas("la ligne refusée s'efface d'un clic", await page.locator(`${PANNEAU} .doc-envoi`).count() === 0);
    cas("le chiffre du panneau compte les deux groupes", await chiffre() === publics0 + 2);
    cas("le serveur a gardé deux pièces internes, sans toucher aux documents publics", interne().length === 2 && nPublics() === publics0);
    await page.mouse.move(5, 5);
    cas("aucun « Retirer » visible dans une ligne au repos", !(await page.locator(`${PANNEAU} .doc-retirer-ligne`).first().isVisible()));

    // L'aperçu, le titre sur place, le pied de la fenêtre.
    const ligne = (re) => page.locator(`${PANNEAU} .doc-ligne`, { hasText: re }).locator(".doc-ouvrir");
    await ligne(/plan du bien/i).click();
    cas("un PDF interne : aperçu dans la fenêtre", /\/pieces\//.test(await page.getAttribute("#voile iframe.apercu", "src") || ""));
    const pied = await page.evaluate(() => [...document.querySelectorAll("#voile .pied > *")].map((e) => e.textContent.trim()));
    cas("pied : « Retirer » à gauche, puis « Mettre sur le site » et « Télécharger »", pied.join("|") === "Retirer|Mettre sur le site|Télécharger"
      && /telecharger=1/.test(await page.getAttribute('#voile .pied a[download]', "href")));
    await page.fill("#doc-titre", "Plan du rez");
    await page.press("#doc-titre", "Enter");
    await toast("Enregistré");
    cas("le titre se change sur place", (await groupes()).find((g) => g.titre === "Interne").lignes.some((l) => l.titre === "Plan du rez"));
    await page.click('#voile [data-a="doc-publier"]');
    await toast("Sur le site.");
    const g2 = await groupes();
    cas("« Mettre sur le site » : le PDF passe dans « Sur le site » et dans l'annonce",
      g2.find((g) => g.titre === "Sur le site")?.lignes.some((l) => l.titre === "Plan du rez") && nPublics() === publics0 + 1 && interne().length === 1);
    await ligne("Plan du rez").click();
    cas("un document public : « Retirer du site »", await page.locator('#voile [data-a="doc-depublier"]').count() === 1);
    await page.click('#voile [data-a="doc-depublier"]');
    await toast("Retiré du site.");
    cas("« Retirer du site » : il revient dans « Interne », hors de l'annonce",
      (await groupes()).find((g) => g.titre === "Interne")?.lignes.some((l) => l.titre === "Plan du rez") && nPublics() === publics0 && interne().length === 2);

    // Un tableur : pas d'aperçu, le genre et le poids sous le titre ; il peut aller sur le site (révision de Julien).
    await ligne(/budget travaux/i).click();
    cas("un tableur : pas d'aperçu, « Excel » et le poids sous le titre, « Mettre sur le site » proposé",
      await page.locator("#voile .doc-apercu").count() === 0 && /^Excel, \d+ Ko$/.test((await page.textContent("#voile .f-entete-fen p")).trim())
      && await page.locator('#voile [data-a="doc-publier"]').count() === 1);
    await page.click('#voile [data-a="doc-retirer"]');
    cas("« Retirer » demande confirmation, le titre dessous", (await page.textContent("#f-titre")) === "Retirer le document ?"
      && /budget travaux/i.test(await page.textContent("#voile .f-entete-fen p")));
    await page.click('#voile [data-a="doc-retirer-ok"]');
    await toast("Document retiré.");
    cas("retiré : hors de la liste et de R2", interne().length === 1 && !(await groupes()).some((g) => g.lignes.some((l) => /budget travaux/i.test(l.titre))));

    // Au survol, « Retirer » paraît dans la ligne, avant la flèche ; il demande la même confirmation.
    const rang = page.locator(`${PANNEAU} .doc-ligne`, { hasText: "Plan du rez" });
    await rang.hover();
    cas("au survol, « Retirer » paraît dans la ligne", await rang.locator(".doc-retirer-ligne").isVisible());
    await rang.locator(".doc-retirer-ligne").click();
    cas("…et demande la même confirmation", (await page.textContent("#f-titre")) === "Retirer le document ?");
    await page.click('#voile [data-a="doc-retirer-ok"]');
    await toast("Document retiré.");
    cas("le dernier document interne retiré, « Interne » disparaît", interne().length === 0 && !(await groupes()).some((g) => g.titre === "Interne"));

    // Des fichiers glissés sur le panneau partent de même.
    await page.evaluate(({ sel, octets }) => {
      const t = new DataTransfer();
      t.items.add(new File([new Uint8Array(octets)], "mandat.pdf", { type: "application/pdf" }));
      const p = document.querySelector(sel);
      p.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: t }));
      p.dispatchEvent(new DragEvent("drop", { bubbles: true, cancelable: true, dataTransfer: t }));
    }, { sel: `${PANNEAU} .panneau-corps`, octets: [...pdfOctets] });
    cas("glissé sur le panneau : « Document ajouté. »", await toast("Document ajouté.") && interne().length === 1);
    await ligne(/mandat/i).click();
    await page.click('#voile [data-a="doc-retirer"]');
    await page.click('#voile [data-a="doc-retirer-ok"]');
    await toast("Document retiré.");
  }
  await page.click('[data-a="retour"]');
  cas("en sortant d'un bien, la liste est sur ce bien, pas tout en haut", await page.evaluate((x) => {
    const el = document.querySelector(`#vue [data-a="ouvrir"][data-v="${x}"]`), r = el.getBoundingClientRect();
    return r.top >= 0 && r.bottom <= innerHeight && (document.querySelector("#plan").scrollTop > 0 || scrollY > 0);
  }, slug));
  const aArchiver = await page.evaluate((x) => BIENS.find((b) => b.site === "geneve" && b.statut === "enligne" && b.photos.length && b.slug !== x).slug, slug);
  await page.evaluate((x) => A.ouvrir(x), aArchiver);
  await page.waitForSelector(".f-titre");
  await page.click('[data-a="visi"][data-v="archivee"]');
  await toast("archivé");
  cas("Archiver, d'un clic : le bien sort du site et reste dans la gestion", (donnees().masquees || []).some((a) => a.slug === aArchiver && a.archivee));
  await page.click('[data-a="retour"]');
  cas("il n'est plus dans Genève", await page.locator(`#vue [data-v="${aArchiver}"]`).count() === 0);
  await page.click('#nav [data-a="aller-statut"][data-v="archivee"]');
  cas("l'onglet « Archivés » le montre directement", (await page.textContent("h1.titre-page")).trim() === "Archivés" && await page.locator(`#vue [data-v="${aArchiver}"]`).count() === 1);
  await page.click('#nav [data-a="aller-statut"][data-v="masquee"]');
  await page.click('#nav [data-a="aller-site"][data-v="dubai"]');
  await page.evaluate(() => { S.statut = "masquee"; rendre(); });
  cas("le filtre « Masquées » d'un site ne devient pas l'onglet", (await page.textContent("h1.titre-page")).trim() === "Dubaï"
    && await page.locator('#nav [data-a="aller-statut"][aria-current]').count() === 0);
  await page.click('#nav [data-a="aller-statut"][data-v="masquee"]');
  cas("l'onglet « Masqués » montre les biens masqués", (await page.textContent("h1.titre-page")).trim() === "Masqués" && await page.evaluate(() => filtrer().every((b) => b.statut === "masquee")));
  await page.click('#nav [data-a="aller-site"][data-v="geneve"]');
  await page.evaluate((x) => A.ouvrir(x), slug);
  await page.waitForSelector(".f-titre");

  console.log("Les photos");
  const avant = donnees().annonces.find((a) => a.slug === slug).photos.length;
  await page.click('.f-photo [data-a="photos"]');
  await page.setInputFiles("#fichier-photos", { name: "salon.jpg", mimeType: "image/jpeg", buffer: Buffer.from([...JPEG, ...new Array(64).fill(0)]) });
  await toast("photo ajoutée");
  cas("une photo s'ajoute", donnees().annonces.find((a) => a.slug === slug).photos.length === avant + 1);
  const seconde = donnees().annonces.find((a) => a.slug === slug).photos[1][0];
  await page.click('#voile [data-a="photo-couverture"][data-v="1"]');
  await toast("Nouvelle couverture");
  await calme();
  // Retirer une photo ne fait plus attendre le serveur : elle disparaît tout de suite, l'envoi suit.
  const grille = () => page.locator("#voile .photo-carte").count();
  const avantRetrait = await grille();
  const tRetrait = Date.now();
  await page.click('#voile [data-a="photo-retirer"][data-v="2"]');
  const immediat = (await grille()) === avantRetrait - 1, duree = Date.now() - tRetrait;
  await calme();
  cas("une photo retirée disparaît sans attendre le serveur, et le serveur suit", immediat && donnees().annonces.find((a) => a.slug === slug).photos.length === avant);
  mesure(`une photo retirée disparaît tout de suite (${duree} ms)`, duree < 300);
  // Un envoi refusé : les photos reviennent, et le geste qui attendait derrière ne part pas.
  const avantEchec = donnees().annonces.find((a) => a.slug === slug).photos.map((p) => p[0]).join("|");
  let refuser = true;
  await page.route("**/api/gestion/annonces/*/photos", async (route) => {
    if (route.request().method() === "PUT" && refuser) { refuser = false; await new Promise((r) => setTimeout(r, 300)); return route.fulfill({ status: 409, contentType: "application/json", body: JSON.stringify({ erreur: "Les photos de l'annonce ont changé entre-temps : relisez-les." }) }); }
    return route.continue();
  });
  await page.click('#voile [data-a="photo-retirer"][data-v="2"]');
  await page.click('#voile [data-a="photo-couverture"][data-v="3"]');
  await calme();
  await page.unroute("**/api/gestion/annonces/*/photos");
  cas("un rangement refusé : l'écran revient, le geste suivant ne part pas",
    donnees().annonces.find((a) => a.slug === slug).photos.map((p) => p[0]).join("|") === avantEchec
    && await page.evaluate((x) => bienDe(x).photos.map((p) => p.id).join("|"), slug) === avantEchec);
  cas("une autre photo passe en couverture", donnees().annonces.find((a) => a.slug === slug).photos[0][0] === seconde);
  await page.click('#voile [data-a="fermer"]');

  console.log("Une nouvelle annonce");
  await page.click('[data-a="retour"]');
  await page.click('.filtres [data-a="creer"]');
  await page.fill("#ch-commune", "Vandœuvres");
  await page.click('#sugg .sugg[data-a="choisir-lieu"]');
  await page.click("#form-ok");
  await page.click("#ch-type-bouton");
  await page.click('.menu-deroulant .sugg[data-valeur="Villa"]');
  await page.fill("#ch-montant", "6500000");
  cas("le montant s'écrit avec ses espaces", (await page.inputValue("#ch-montant")) === "6 500 000");
  await page.fill("#ch-surface", "420");
  await page.click("#form-ok");
  await page.fill("#ch-titre", "Villa d'architecte au calme");
  await page.click("#ch-description");
  await page.keyboard.type("Un premier paragraphe.");
  await page.click("#form-ok");
  await page.click('[data-a="creer-ok"]');
  await page.waitForSelector('#voile [data-a="creer-confirme"]');
  cas("l'écran « Créer cette annonce ? »", (await page.textContent("#f-titre")) === "Créer cette annonce ?");
  await page.click('[data-a="creer-confirme"]');
  await toast("Annonce créée");
  const creee = [...donnees().annonces, ...(donnees().masquees || [])].find((a) => a.titre === "Villa d'architecte au calme");
  cas("l'annonce est créée à Vandœuvres, en villa, au bon prix", !!creee && creee.localite === "Vandœuvres" && creee.categorie === "Villa" && /6’500’000/.test(creee.prix));
  cas("sa fiche s'ouvre", (await page.textContent(".f-titre")) === "Villa d'architecte au calme");
  cas("sans champ « Accroche », le site garde la première phrase de la description", creee.accroche === "Un premier paragraphe.");

  console.log("Les cas relevés à la relecture");
  const ouvrirFiche = async (slugFiche) => { await page.evaluate((x) => A.ouvrir(x), slugFiche); await page.waitForSelector(".f-titre"); };
  // Une adresse qui commence par le quartier (« Champel, 1206 Genève ») : la modification passe.
  const champel = donnees().annonces.find((a) => /^[A-Za-zÀ-ÿ-]+, \d{4} /.test(a.adresse) && a.photos.length).slug;
  await ouvrirFiche(champel);
  await page.click('[data-a="modifier"]');
  await page.fill("#ch-montant", "3 333 000");
  await page.click("#form-ok");
  await toast("Enregistré");
  cas("« Champel, 1206 Genève » : le prix s'enregistre", /3’333’000/.test(donnees().annonces.find((a) => a.slug === champel).prix));
  // Zéro place de parc reste un chiffre ; « 5,5 » pièces est refusé, pas changé en 55.
  await page.click('[data-a="modifier"]');
  await page.click('[data-a="partie-form"][data-v="bien"]');
  await page.fill("#ch-parkings", "0");
  await page.fill("#ch-pieces", "5,5");
  await page.click("#form-ok");
  cas("« 5,5 » pièces est refusé", /nombres entiers/.test(await page.textContent("#manque")));
  await page.fill("#ch-pieces", "");
  await page.click("#form-ok");
  await toast("Enregistré");
  // Zéro reste une ligne : « Parkings : 0 », ou le détail intérieur et extérieur s'il fait déjà zéro ; jamais retirée.
  const apresParc = donnees().annonces.find((a) => a.slug === champel);
  cas("zéro place de parc reste un chiffre", apresParc.details.some((d) => /^Parkings/.test(d[0]) && d[1] === "0") && apresParc.cles[3] === "0");
  // Une annonce masquée passe en privée sans être publique entre les deux.
  const cachee = donnees().annonces.find((a) => !a.prive && a.photos.length && a.slug !== champel && a.localite_slug !== "marbella" && a.localite_slug !== "dubai").slug;
  await ouvrirFiche(cachee);
  await page.click('[data-a="visi"][data-v="masquee"]');
  await page.click('[data-a="masquer-ok"]');
  await toast("masquée");
  const commitsAvant = gh.commits.length;
  await page.click('[data-a="visi"][data-v="privee"]');
  await page.click('[data-a="privee-ok"]');
  await toast("Annonce privée");
  const etapes = gh.commits.slice(commitsAvant).map((c) => c.message);
  cas("masquée vers privée : privée d'abord, publique jamais", etapes.length === 2 && /privé/.test(etapes[0]) && /affichée/.test(etapes[1])
    && donnees().annonces.find((a) => a.slug === cachee)?.prive === true);
  // Une annonce masquée se modifie.
  await page.click('[data-a="visi"][data-v="masquee"]');
  await page.click('[data-a="masquer-ok"]');
  await toast("masquée");
  await page.click('[data-a="modifier"]');
  await page.click('[data-a="partie-form"][data-v="textes"]');
  await page.fill("#ch-titre", "Retouchée pendant qu'elle est masquée");
  await page.click("#form-ok");
  await toast("Enregistré");
  cas("une annonce masquée se modifie", (donnees().masquees || []).some((a) => a.slug === cachee && a.titre === "Retouchée pendant qu'elle est masquée"));
  // Un lieu hors de la liste, hors de Suisse.
  await page.evaluate(() => { A.retour(); A["aller-site"]("geneve"); });
  await page.click('.filtres [data-a="creer"]');
  await page.fill("#ch-commune", "Courmayeur");
  await page.click('#sugg .sugg[data-v="Courmayeur"]');
  await page.fill("#ch-adresse", "Courmayeur, Italie");
  await page.click("#form-ok");
  await page.click("#ch-type-bouton");
  await page.click('.menu-deroulant .sugg[data-valeur="Villa"]');
  await page.fill("#ch-montant", "4200000");
  await page.click("#form-ok");
  await page.fill("#ch-titre", "Chalet face au Mont-Blanc");
  await page.click("#ch-description");
  await page.keyboard.type("Un chalet de caractère.");
  await page.click("#form-ok");
  await page.click('[data-a="creer-ok"]');
  await page.click('[data-a="creer-confirme"]');
  await toast("Annonce créée");
  cas("« Autre lieu » hors de Suisse se crée", donnees().annonces.some((a) => a.localite === "Courmayeur" && a.titre === "Chalet face au Mont-Blanc"));

  // Des photos refusées après la création : l'annonce reste, ouverte, et ne se crée pas deux fois.
  await page.click('[data-a="retour"]');
  await page.click('.filtres [data-a="creer"]');
  await page.fill("#ch-commune", "Troinex");
  await page.click('#sugg .sugg[data-a="choisir-lieu"]');
  await page.click("#form-ok");
  await page.click("#ch-type-bouton");
  await page.click('.menu-deroulant .sugg[data-valeur="Appartement"]');
  await page.fill("#ch-montant", "2100000");
  await page.click("#form-ok");
  await page.fill("#ch-titre", "Appartement aux photos refusées");
  await page.click("#ch-description");
  await page.keyboard.type("Un paragraphe.");
  await page.click("#form-ok");
  await page.setInputFiles("#fichier-photos", { name: "faux.jpg", mimeType: "image/jpeg", buffer: Buffer.from("pas une photo") });
  await page.click('[data-a="creer-ok"]');
  await page.click('[data-a="creer-confirme"]');
  await toast("photos ne sont pas parties");
  const refusees = [...donnees().annonces, ...(donnees().masquees || [])].filter((a) => a.titre === "Appartement aux photos refusées");
  cas("photos refusées : l'annonce existe une seule fois, sa fiche est ouverte", refusees.length === 1 && (await page.textContent(".f-titre")) === "Appartement aux photos refusées"
    && await page.evaluate(() => document.querySelector("#voile").hidden));
  // Une légende écrite puis « Terminé » : la fenêtre reste fermée quand la légende arrive.
  await ouvrirFiche(slug);
  await page.click('.f-photo [data-a="photos"]');
  await page.fill("#leg-0", "La façade au soleil couchant");
  await page.click('#voile [data-a="fermer"]');
  await toast("Légende enregistrée");
  cas("légende : enregistrée, et la fenêtre reste fermée", await page.evaluate(() => document.querySelector("#voile").hidden)
    && [...donnees().annonces, ...(donnees().masquees || [])].find((a) => a.slug === slug).photos[0][1] === "La façade au soleil couchant");

  console.log("Les contacts");
  await page.evaluate(() => A.aller("recherches"));
  await page.click('[data-a="recherche-form"]');
  cas("la fiche d'un nouveau contact montre l'essentiel, le reste replié",
    await page.locator("#r-prenom").isVisible() && await page.locator("#r-relance").isVisible() && !(await page.locator("#r-quartiers").isVisible()));
  await page.click('[data-a="r-plus"]');
  cas("« Plus de critères » montre les autres colonnes", await page.locator("#r-quartiers").isVisible() && !(await page.locator("#r-travaux").isVisible()));
  await page.click('[data-k="reno"][data-v="oui"]');
  cas("prêt à rénover : ses deux budgets apparaissent", await page.locator("#r-travaux").isVisible());
  await page.fill("#r-prenom", "Jeanne"); await page.fill("#r-nom", "Martin"); await page.fill("#r-communes", "Cologny"); await page.fill("#r-max", "9000000");
  await page.click('[data-k="types"][data-v="villa"]');
  await page.click('[data-a="recherche-ok"]');
  await page.locator(".contact-faits").waitFor();
  cas("ouvert, le contact a sa page : lui seul, quatre faits au plus, le reste derrière « Tout voir »",
    (await page.textContent("h1.titre-page")).trim() === "Jeanne Martin" && await page.locator(".contact").count() === 0
    && await page.locator(".contact-faits > div").count() <= 4 && await page.locator(".contact-tout").count() === 0
    && await page.locator('.contact-pied [data-a="recherche-suppr"]').count() === 1);
  await page.click('[data-a="c-retour"]');
  await page.locator(".contact").first().waitFor();
  cas("« ← Contacts » ramène à la liste : son nom et une phrase courte", /Jeanne Martin/.test(await page.textContent(".contact .rech-nom")) && /Villa à Cologny, 9 M CHF/.test(await page.textContent(".contact .rech-tete .sous")));
  await page.fill("#contacts-q", "zzz");
  cas("la recherche filtre la liste et cache les filtres", /Aucun contact ne correspond/.test(await page.textContent("#contacts-liste")) && await page.locator(".contacts-filtres").isHidden());
  await page.fill("#contacts-q", "");

  console.log("Brouillons, tri, délai flexible, piscine (09.12.2026)");
  await page.click('[data-a="recherche-form"]');
  await page.fill("#r-nom", "Zurcher"); await page.fill("#r-prenom", "Zoé");
  await page.mouse.click(5, 5);
  await page.locator("#voile").waitFor({ state: "hidden" });
  await page.click('[data-a="recherche-form"]');
  cas("fermée d'un clic à côté, la fiche rouvre avec sa saisie", (await page.inputValue("#r-nom")) === "Zurcher" && (await page.inputValue("#r-prenom")) === "Zoé");
  cas("le brouillon est dans ce navigateur seulement, rien au serveur", await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")))
    && !(await page.evaluate(() => RECHERCHES.some((r) => r.nom === "Zoé Zurcher"))));
  await page.click('#voile [data-a="annuler-fen"]');
  await page.click('[data-a="recherche-form"]');
  cas("« Annuler » efface le brouillon", (await page.inputValue("#r-nom")) === "");
  await page.fill("#r-nom", "Zurcher"); await page.fill("#r-prenom", "Zoé");
  await page.click('[data-a="r-plus"]');
  cas("sans délai flexible, pas de date limite", !(await page.locator("#r-delai-avant").isVisible()));
  await page.click('[data-k="delai"][data-v="flexible"]');
  cas("« Flexible » montre la date limite", await page.locator("#r-delai-avant").isVisible() && (await page.getAttribute("#r-delai-avant", "type")) === "date");
  await page.fill("#r-delai-avant", "2027-06-01");
  await page.click('[data-k="piscine"][data-v="piscinable"]');
  await page.click('[data-a="recherche-ok"]');
  await page.locator(".contact-faits").waitFor();
  cas("enregistré, le brouillon s'efface", !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")))));
  await page.click('[data-a="c-tout"]');
  const tout = await page.textContent(".contact-tout");
  cas("la fiche montre « Flexible, avant le 1er juin 2027 » et la piscine", /Flexible, avant le 1er\u00a0juin\u00a02027/.test(tout) && /Piscinable/.test(tout));
  await page.click('[data-a="c-retour"]');
  await page.locator(".contact").first().waitFor();
  cas("les contacts : le dernier ajouté d'abord", (await page.inputValue("#contacts-tri")) === "recent" && /Zoé Zurcher/.test(await page.textContent(".contact .rech-nom")));
  const trier = async (v) => { await page.click(".contacts-barre .deroulant"); await page.click(`.menu-deroulant .sugg[data-valeur="${v}"]`); };
  await trier("alpha");
  cas("« Ordre alphabétique » : par nom seul", /Jeanne Martin/.test(await page.textContent(".contact .rech-nom")));
  await trier("recent");
  cas("« À relancer » garde la relance la plus proche d'abord, quel que soit le tri", await page.evaluate(() => {
    const garde = [...RECHERCHES], f = S.contacts.filtre, j = jourGeneve(0);
    RECHERCHES.splice(0, RECHERCHES.length, { id: "a", nom: "Albert", cree: "2026-12-09", relance: j, statut: "active", lieux: [], envois: [] },
      { id: "b", nom: "Bruno", cree: "2026-12-01", relance: jourGeneve(-2), statut: "active", lieux: [], envois: [] });
    S.contacts.filtre = "relancer";
    const ordre = ["recent", "alpha"].map((t) => { S.contacts.tri = t; return contactsVisibles().map((r) => r.nom).join(); });
    RECHERCHES.splice(0, RECHERCHES.length, ...garde); S.contacts.filtre = f; S.contacts.tri = "recent";
    return ordre.every((o) => o === "Bruno,Albert");
  }));

  // Un onglet ou « Plus de critères » n'est pas une saisie : aucun brouillon.
  await page.click('[data-a="recherche-form"]');
  await page.click('[data-a="r-plus"]');
  await page.mouse.click(5, 5);
  await page.locator("#voile").waitFor({ state: "hidden" });
  cas("« Plus de critères » seul n'écrit aucun brouillon", !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")))));
  // Une modification faite ailleurs entre-temps gagne : seul le champ resté intact revient.
  const zoe = await page.evaluate(() => RECHERCHES.find((r) => r.nom === "Zoé Zurcher").id);
  await page.evaluate((id) => A["recherche-form"](id), zoe);
  await page.fill("#r-tel", "+41 79 111 22 33");
  await page.click('[data-a="r-plus"]');
  await page.fill("#r-notes", "Note du brouillon");
  await page.mouse.click(5, 5);
  await page.locator("#voile").waitFor({ state: "hidden" });
  await page.evaluate(async (id) => { const r = await API.enregistrerRecherche(id, { notes: "Note écrite ailleurs" }); RECHERCHES[RECHERCHES.findIndex((x) => x.id === id)] = rechercheDepuis(r.recherche || r); }, zoe);
  await page.evaluate((id) => A["recherche-form"](id), zoe);
  cas("à la reprise, la note changée ailleurs gagne, le téléphone revient", (await page.inputValue("#r-notes")) === "Note écrite ailleurs" && (await page.inputValue("#r-tel")) === "+41 79 111 22 33");
  await page.click('#voile [data-a="annuler-fen"]');
  // Un brouillon d'une ancienne version (clés inconnues, formes fausses) ne casse pas la nouvelle annonce.
  await page.evaluate(() => localStorage.setItem(`fsp-brouillon:${MOI.courtier}:annonce:nouvelle`, JSON.stringify({ t: Date.now(),
    base: { inconnu: null, blocs: [{ t: "p", v: "" }], titre: "" }, val: { inconnu: 1, blocs: "texte", titre: "Titre repris" } })));
  await page.evaluate(() => A.creer());
  cas("un vieux brouillon : seules les clés connues et bien formées reviennent", await page.evaluate(() => S.form.titre === "Titre repris" && Array.isArray(S.form.blocs) && !("inconnu" in S.form)));
  await page.evaluate(() => { BROUILLON.abandonner(); fermer(); });
  // Plus de 24 heures ou d'un autre compte : effacé au chargement.
  await page.evaluate(() => { localStorage.setItem(`fsp-brouillon:${MOI.courtier}:contact:vieux`, JSON.stringify({ t: Date.now() - 25 * 3600e3, base: {}, val: { a: 1 } }));
    localStorage.setItem("fsp-brouillon:autre-courtier:contact:x", JSON.stringify({ t: Date.now(), base: {}, val: { a: 1 } })); });
  await page.reload(); await pret();
  await page.waitForFunction(() => !Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")), null, { timeout: 5000 }).catch(() => {});
  cas("au chargement, les brouillons de plus de 24 heures et d'un autre compte s'effacent", !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")))));
  // Les notes d'une fiche (client ou partenaire) : on tape, on quitte le champ, on recharge, la note est là.
  async function notesFiche(carnet, id, rouvrir, serveur) {
    const nom = carnet === "contact" ? "client" : "partenaire";
    const t = page.locator("#vue #notes-fiche");
    cas(`${nom} : Notes dans la fiche, même vide, juste sous le nom`, await t.isVisible() && (await t.getAttribute("placeholder")) === "Ajouter une note"
      && (await page.textContent(".fiche-notes label")).trim() === "Notes"
      && await page.evaluate(() => { const n = document.querySelector(".fiche-notes"); const f = document.querySelector("#vue .contact-faits"); return !f || (n.compareDocumentPosition(f) & Node.DOCUMENT_POSITION_FOLLOWING) > 0; }));
    await page.locator("#toast").waitFor({ state: "hidden", timeout: 8000 });
    await t.click(); await t.fill("De la part de Maître Rochat\nRappeler lundi");
    await page.keyboard.press("Tab");
    await page.waitForFunction(() => document.querySelector("#notes-etat")?.textContent === "Enregistré");
    cas(`${nom} : à la sortie du champ, enregistrée, « Enregistré » près du libellé, sans toast`, (await serveur()) === "De la part de Maître Rochat\nRappeler lundi"
      && !(await page.locator("#toast").isVisible().catch(() => false)));
    await page.waitForFunction(() => !document.querySelector("#notes-etat")?.textContent, null, { timeout: 4000 });
    cas(`${nom} : « Enregistré » s'efface`, true);
    await page.reload(); await page.waitForSelector("#nav");
    await rouvrir();
    await t.waitFor();
    cas(`${nom} : après un rechargement, la note est là, sur plusieurs lignes`, (await t.inputValue()) === "De la part de Maître Rochat\nRappeler lundi"
      && (await t.evaluate((e) => e.scrollHeight <= e.clientHeight + 1)));
    // Une pause de frappe suffit.
    await t.click(); await t.evaluate((e) => e.setSelectionRange(e.value.length, e.value.length)); await page.keyboard.type(" matin");
    await page.waitForFunction(() => document.querySelector("#notes-etat")?.textContent === "Enregistré", null, { timeout: 5000 });
    cas(`${nom} : après une pause de frappe, enregistrée sans quitter le champ`, (await serveur()).endsWith("lundi matin"));
    // Un échec du serveur garde le texte, et le brouillon le protège.
    await page.route("**/api/gestion/**", (r) => (r.request().method() === "PUT" ? r.fulfill({ status: 500, contentType: "application/json", body: JSON.stringify({ erreur: "Le serveur ne répond pas." }) }) : r.continue()));
    await t.fill("Note qui échoue");
    await page.keyboard.press("Tab");
    await page.waitForFunction(() => document.querySelector("#toast")?.textContent.includes("Le serveur ne répond pas"));
    const garde = await page.evaluate((cle) => Object.entries(localStorage).some(([k, v]) => k.endsWith(":" + cle) && v.includes("Note qui échoue")), carnet + ":" + id);
    cas(`${nom} : un échec du serveur montre l'erreur et garde le texte (et son brouillon)`, (await t.inputValue()) === "Note qui échoue" && !(await page.textContent("#notes-etat")) && garde);
    await page.unroute("**/api/gestion/**");
    await page.reload(); await page.waitForSelector("#nav");
    await rouvrir();
    await t.waitFor();
    cas(`${nom} : rechargée après l'échec, la note tapée revient du brouillon`, (await t.inputValue()) === "Note qui échoue");
    await t.fill("De la part de Maître Rochat\nRappeler lundi"); await page.keyboard.press("Tab");
    await page.waitForFunction(() => document.querySelector("#notes-etat")?.textContent === "Enregistré");
  }

  console.log("Les notes des clients (Greg, 09.12.2026)");
  await page.evaluate(() => A.aller("recherches"));
  await page.click('.contacts-tete [data-a="recherche-form"]');
  cas("Notes se voit dans le formulaire, sans « Plus de critères »", await page.locator("#r-notes").isVisible()
    && (await page.getAttribute('[data-a="r-plus"]', "aria-expanded")) === "false");
  await page.fill("#r-prenom", "Inès"); await page.fill("#r-nom", "Morel");
  await page.fill("#r-notes", "Rappeler lundi");
  await page.mouse.click(5, 5);
  await page.locator("#voile").waitFor({ state: "hidden" });
  await page.click('.contacts-tete [data-a="recherche-form"]');
  cas("la note du formulaire est gardée en brouillon", (await page.inputValue("#r-notes")) === "Rappeler lundi");
  await page.click('[data-a="recherche-ok"]');
  await page.locator(".titre-contact").waitFor();
  const morel = await page.evaluate(() => RECHERCHES.find((r) => r.nom === "Inès Morel"));
  cas("enregistrée sans ouvrir « Plus de critères »", morel?.brut?.notes === "Rappeler lundi");
  // Les notes s'écrivent dans la fiche (Julien, 09.12.2026 : « il faut que tu le rendes intuitif »).
  await notesFiche("contact", morel.id, () => page.evaluate((id) => { A.aller("recherches"); A["c-ouvrir"](id); }, morel.id),
    async () => (await page.evaluate(() => fetch("/api/gestion/clients").then((r) => r.json()))).recherches.find((r) => r.id === morel.id).notes);
  await page.click('[data-a="c-tout"]');
  cas("client : les notes ne reviennent pas sous « Tout voir »", !(await page.textContent(".contact-tout")).includes("De la part de"));
  await page.click('[data-a="c-retour"]');

  console.log("Les partenaires (Greg, 09.12.2026)");
  const nav = await page.evaluate(() => [...document.querySelectorAll("#nav > *")].map((e) => [e.className, e.textContent.replace(/\d+$/, "").trim()]));
  const iContacts = nav.findIndex(([, t]) => t === "Contacts");
  cas("à gauche : Contacts, puis Clients et Partenaires en petit, sans intertitre « Clients »", iContacts > 0
    && nav[iContacts + 1][0] === "sous" && nav[iContacts + 1][1] === "Clients" && nav[iContacts + 2][0] === "sous" && nav[iContacts + 2][1] === "Partenaires"
    && !nav.some(([c, t]) => c === "nav-tete" && t === "Clients"));
  await page.click('#nav [data-v="partenaires"]');
  cas("Partenaires : un carnet vide, sans la recherche des biens, le titre suit le carnet", (await page.innerText("h1.titre-page")).trim() === "Partenaires"
    && (await page.textContent("#vue .vide")).trim() === "Aucun partenaire." && await page.locator(".barre").isHidden()
    && (await page.getAttribute('#nav [data-v="partenaires"]', "aria-current")) === "page");
  const nouveauPartenaire = async (champs) => {
    await page.click('.contacts-tete [data-a="pt-form"]');
    for (const [id, v] of Object.entries(champs)) await page.fill("#" + id, v);
    await page.click('#voile [data-a="pt-ok"]');
    await toast("Partenaire enregistré");
  };
  await page.click('.contacts-tete [data-a="pt-form"]');
  cas("la fiche : Prénom, Nom, E-mail, Téléphone, Société et Notes", (await page.textContent("#f-titre")) === "Nouveau partenaire"
    && JSON.stringify(await page.$$eval("#voile .f-champs label", (l) => l.map((x) => x.textContent))) === JSON.stringify(["Prénom", "Nom", "E-mail", "Téléphone", "Société", "Notes"]));
  await page.fill("#pt-prenom", "Paul");
  await page.click('#voile [data-a="pt-ok"]');
  await toast("Indiquez le nom ou la société");
  cas("sans nom ni société, rien ne part", !(await page.locator("#voile").isHidden()) && await page.evaluate(() => !PARTENAIRES.length));
  await page.click('#voile [data-a="annuler-fen"]');
  await page.click('.contacts-tete [data-a="pt-form"]');
  cas("« Annuler » efface le brouillon du partenaire", (await page.inputValue("#pt-prenom")) === "");
  await page.fill("#pt-prenom", "Alain"); await page.fill("#pt-nom", "Berset");
  await page.mouse.click(5, 5);
  await page.locator("#voile").waitFor({ state: "hidden" });
  await page.click('.contacts-tete [data-a="pt-form"]');
  cas("brouillon : fermée d'un clic à côté, la fiche rouvre avec sa saisie, rien au serveur", (await page.inputValue("#pt-nom")) === "Berset"
    && await page.evaluate(() => Object.keys(localStorage).some((k) => k.endsWith(":partenaire:nouveau"))) && !(await page.evaluate(() => PARTENAIRES.length)));
  await page.fill("#pt-email", "Alain@Etude-Berset.ch"); await page.fill("#pt-tel", "+41 22 310 00 00"); await page.fill("#pt-societe", "Étude Berset");
  await page.click('#voile [data-a="pt-ok"]');
  await toast("Partenaire enregistré");
  cas("enregistré : sa fiche courte, la société sous le nom, le brouillon effacé", (await page.textContent("h1.titre-page")).trim() === "Alain Berset"
    && (await page.textContent(".contact-phrase")).trim() === "Étude Berset" && /\+41 22 310 00 00/.test(await page.textContent(".contact-faits"))
    && /alain@etude-berset\.ch/.test(await page.textContent(".contact-faits"))
    && !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")))));
  cas("rangé côté serveur, dans la base, pas dans le dépôt", D1.sqlite.prepare("SELECT COUNT(*) AS n FROM partenaires WHERE nom = 'Berset'").get().n === 1
    && !JSON.stringify(donnees()).includes("Berset"));
  await page.click('[data-a="pt-retour"]');
  await page.locator(".partenaire").first().waitFor();
  await nouveauPartenaire({ "pt-societe": "Zénith Conseil" });
  await page.click('[data-a="pt-retour"]');
  await page.locator(".partenaire").first().waitFor();
  const premier = () => page.textContent(".partenaire .rech-nom");
  cas("« Les plus récents » par défaut : le dernier ajouté d'abord", (await page.inputValue("#partenaires-tri")) === "recent" && (await premier()) === "Zénith Conseil");
  await page.click(".contacts-barre .deroulant"); await page.click('.menu-deroulant .sugg[data-valeur="alpha"]');
  cas("« Ordre alphabétique »", (await premier()) === "Alain Berset");
  await page.click(".contacts-barre .deroulant"); await page.click('.menu-deroulant .sugg[data-valeur="recent"]');
  await page.fill("#partenaires-q", "zenith");
  cas("la recherche par nom", await page.locator(".partenaire").count() === 1 && (await premier()) === "Zénith Conseil");
  await page.fill("#partenaires-q", "etude berset");
  cas("la recherche par société", await page.locator(".partenaire").count() === 1 && (await premier()) === "Alain Berset");
  await page.fill("#partenaires-q", "zzz");
  cas("aucune correspondance", (await page.textContent("#partenaires-liste")).trim() === "Aucun partenaire ne correspond.");
  await page.fill("#partenaires-q", "");
  await page.click('.partenaire [data-a="pt-ouvrir"] >> text=Alain Berset');
  await page.click('.contact-pied [data-a="pt-form"]');
  cas("Modifier reprend ses champs", (await page.textContent("#f-titre")) === "Modifier le partenaire" && (await page.inputValue("#pt-societe")) === "Étude Berset");
  await page.fill("#pt-tel", "+41 79 222 33 44");
  await page.click('#voile [data-a="pt-ok"]');
  await page.locator(".contact-faits", { hasText: "+41 79 222 33 44" }).waitFor({ timeout: 8000 });
  cas("modifié : la fiche et le serveur suivent", /\+41 79 222 33 44/.test(await page.textContent(".contact-faits"))
    && D1.sqlite.prepare("SELECT telephone FROM partenaires WHERE nom = 'Berset'").get().telephone === "+41 79 222 33 44");
  const idAlain = await page.evaluate(() => S.partenaires.ouvert);
  await notesFiche("partenaire", idAlain, () => page.evaluate((id) => { A.aller("partenaires"); A["pt-ouvrir"](id); }, idAlain),
    async () => D1.sqlite.prepare("SELECT notes FROM partenaires WHERE id = ?").get(idAlain).notes);
  await page.click('.contact-pied [data-a="pt-form"]');
  cas("partenaire : Modifier montre la note de la fiche", (await page.inputValue("#pt-notes")) === "De la part de Maître Rochat\nRappeler lundi");
  await page.click('#voile [data-a="annuler-fen"]');
  await page.locator("#voile").waitFor({ state: "hidden" });
  // Un brouillon laissé sur ce partenaire s'efface avec lui.
  await page.click('.contact-pied [data-a="pt-form"]');
  await page.fill("#pt-notes", "Brouillon à effacer");
  await page.mouse.click(5, 5);
  await page.locator("#voile").waitFor({ state: "hidden" });
  const brouillonAvant = await page.evaluate((id) => Object.keys(localStorage).some((k) => k.endsWith(":partenaire:" + id)), idAlain);
  await page.click('.contact-pied [data-a="pt-suppr"]');
  cas("Supprimer demande confirmation", (await page.textContent("#f-titre")) === "Supprimer le partenaire ?");
  await page.click('#voile [data-a="pt-suppr-ok"]');
  await toast("Partenaire supprimé");
  cas("supprimé : son brouillon s'efface avec lui", brouillonAvant && !(await page.evaluate((id) => Object.keys(localStorage).some((k) => k.endsWith(":partenaire:" + id)), idAlain)));
  cas("supprimé : hors de la liste et de la base", (await page.innerText("h1.titre-page")).trim() === "Partenaires" && await page.locator(".partenaire").count() === 1
    && D1.sqlite.prepare("SELECT COUNT(*) AS n FROM partenaires WHERE nom = 'Berset'").get().n === 0);
  await page.click('#nav .sous[data-v="recherches"]');
  cas("Clients : les recherches, inchangées, à part des partenaires, le titre suit le carnet", (await page.innerText("h1.titre-page")).trim() === "Clients"
    && await page.locator(".contact").count() > 0 && !(await page.textContent("#contacts-liste")).includes("Zénith")
    && (await page.getAttribute('#nav [data-v="recherches"].sous', "aria-current")) === "page");
  await page.evaluate(() => A.aller("recherches"));
  console.log("Les réglages et les paramètres d'Alix");
  await page.click('.rail-liens [data-a="reglages"]');
  await page.click('#voile [data-a="porte"][data-k="marbella"][data-v="ferme"]');
  await toast("demande maintenant un mot de passe");
  cas("le site de Marbella se ferme sous mot de passe", lireR2("acces/mots-de-passe.json"));
  // Le verrou des fiches (Greg, 22.11.2026) : un clic, chaque bien de Dubaï reçoit son mot de passe.
  await page.click('#voile [data-a="verrou"][data-k="dubai"][data-v="verrouillees"]');
  await toast("demandent maintenant le mot de passe de chaque bien");
  cas("un clic verrouille les fiches de Dubaï", lireR2("acces/verrou-dubai.json")
    && await page.getAttribute('#voile [data-a="verrou"][data-k="dubai"][data-v="verrouillees"]', "aria-pressed") === "true"
    && await page.evaluate(() => BIENS.filter((b) => b.site === "dubai" && b.statut !== "privee").every((b) => b.cle)));
  await page.click('#voile [data-a="fermer"]');
  await page.click('#nav [data-a="aller"][data-v="parametres"]');
  await page.click('[data-a="partie"][data-v="1"]');
  await page.click("#p-vitesse-bouton");
  await page.click('.menu-deroulant .sugg[data-valeur="0.9"]');
  await toast("Alix l’applique");
  cas("un paramètre d'Alix s'enregistre", lireR2("acces/alix-reglages.json"));

  // Les accès nominatifs (Greg, 06.12.2026), sur ordinateur : la finition de la page Accès.
  console.log("Les accès aux sites");
  await page.evaluate(() => A.aller("acces"));
  await page.waitForSelector('.contacts-tete [data-a="acces-form"]');
  cas("Accès : la recherche des biens se retire, comme sur les Contacts", await page.locator(".barre").isHidden());
  await page.click('.contacts-tete [data-a="acces-form"]');
  await page.fill("#p-nom", "");
  await page.click('#voile [data-a="acces-ok"]');
  const pied = await page.evaluate(() => { const [a, c] = [document.querySelector('#voile [data-a="annuler-fen"]'), document.querySelector('#voile [data-a="acces-ok"]')];
    const m = document.querySelector("#manque").getBoundingClientRect();
    return { meme: Math.round(a.getBoundingClientRect().top) === Math.round(c.getBoundingClientRect().top), dessus: m.bottom <= c.getBoundingClientRect().top + 1, texte: document.querySelector("#manque").textContent }; });
  cas("un manque : « Créer » reste à la hauteur d'« Annuler », le message au-dessus", pied.meme && pied.dessus);
  cas("le manque relie le dernier élément par « et »", pied.texte === "Il manque le nom et l’identifiant.");
  await page.fill("#p-nom", "Maître Rochat");
  await page.fill("#p-identifiant", "rochat");
  await page.click('#voile [data-a="acces-ok"]');
  await page.waitForSelector("#p-montre");
  await page.click('#voile [data-a="acces-mdp"]');
  await page.fill("#p-mdp", "court");
  await page.click('#voile [data-a="acces-mdp-ok"]');
  cas("Changer le mot de passe : « Changer » reste à la hauteur d'« Annuler »", await page.evaluate(() =>
    Math.round(document.querySelector('#voile [data-a="annuler-fen"]').getBoundingClientRect().top) === Math.round(document.querySelector('#voile [data-a="acces-mdp-ok"]').getBoundingClientRect().top)));
  await page.click('#voile [data-a="annuler-fen"]');
  await page.click('.contacts-tete [data-a="acces-form"]');
  await page.fill("#p-nom", "Visiteur");
  await page.fill("#p-identifiant", "visiteur");
  await page.click('#voile [data-a="acces-duree"][data-v="24h"]');
  await page.click('#voile [data-a="acces-ok"]');
  await page.waitForSelector("#p-montre");
  await page.click('#voile [data-a="fermer"]');
  cas("une fin d'accès à 24 h montre son heure", /Jusqu’au \d{1,2}(er)?\s\S+\s\d{4} à \d{2} h \d{2}/.test(await page.textContent(".rech-item:has-text('Visiteur')")));
  // Greg, 09.12.2026 : prénom, nom et identifiant chacun leur champ ; « Mélanie » passe, et l'identifiant se corrige.
  await page.click('.contacts-tete [data-a="acces-form"]');
  cas("Nouvel accès : Prénom, Nom, Identifiant, le prénom d'abord", await page.evaluate(() => [...document.querySelectorAll("#voile .champ label")].slice(0, 3).map((l) => l.textContent).join(",")) === "Prénom,Nom,Identifiant"
    && await page.evaluate(() => document.activeElement.id) === "p-prenom");
  await page.fill("#p-prenom", "Mélanie");
  await page.fill("#p-nom", "Tappin");
  await page.fill("#p-identifiant", "Mélanie");
  await page.click('#voile [data-a="acces-duree"][data-v="7j"]');
  await page.click('#voile [data-a="acces-ok"]');
  await page.waitForSelector("#p-montre");
  cas("« Mélanie » crée l'accès, transmis avec « melanie »", (await page.textContent("#voile")).includes("melanie") && (await page.textContent("#f-titre")) === "Mélanie Tappin");
  await page.click('#voile [data-a="fermer"]');
  await page.click('.rech-item:has-text("Mélanie Tappin") [data-a="acces-form"]');
  cas("Modifier : l'identifiant n'est écrit qu'une fois, dans son champ", !(await page.textContent("#voile .f-entete-fen")).includes("melanie"));
  cas("Modifier montre le prénom, le nom et l'identifiant", (await page.inputValue("#p-prenom")) === "Mélanie" && (await page.inputValue("#p-nom")) === "Tappin" && (await page.inputValue("#p-identifiant")) === "melanie");
  await page.fill("#p-identifiant", "melanie.t");
  await page.click('#voile [data-a="acces-ok"]');
  await toast("Accès enregistré");
  cas("l'identifiant corrigé s'affiche dans la ligne", (await page.textContent(".rech-item:has-text('Mélanie Tappin')")).includes("melanie.t"));
  // Le tri des accès (Greg, vocal du 10.12.2026), comme les clients : le dernier accès donné d'abord, ou l'alphabet.
  const nomsAcces = () => page.$$eval("#vue .rech-item .rech-nom", (l) => l.map((x) => x.textContent));
  const actifs = await page.evaluate(() => ACCES.donnees.personnes.filter((p) => p.etat === "active").map((p) => p.nom));
  // La date de création est à la seconde : deux accès créés dans la même seconde se départagent par le nom.
  const recents = await page.evaluate(() => { const l = ACCES.donnees.personnes, cree = (n) => l.find((p) => p.nom === n).cree, max = Math.max(...l.map((p) => p.cree || 0));
    return { premier: cree(document.querySelector("#vue .rech-item .rech-nom").textContent), melanie: cree("Mélanie Tappin"), max }; });
  cas("Accès : « Les plus récents » par défaut, le dernier accès donné d'abord", (await page.inputValue("#acces-tri")) === "recent" && recents.premier === recents.max && recents.melanie === recents.max);
  await page.click(".acces-barre .deroulant"); await page.click('.menu-deroulant .sugg[data-valeur="alpha"]');
  const alpha = await nomsAcces();
  cas("Accès : « Ordre alphabétique », les révoqués en bas", alpha.slice(0, actifs.length).join("|") === [...actifs].sort((a, b) => a.localeCompare(b, "fr")).join("|"));
  await page.click(".acces-barre .deroulant"); await page.click('.menu-deroulant .sugg[data-valeur="recent"]');
  // Couper le mot de passe commun de Marbella (fermé plus haut) : confirmé d'abord.
  await page.click('[data-a="acces-commun"][data-k="marbella"][data-v="non"]');
  cas("« Coupé » demande une confirmation", (await page.textContent("#f-titre")) === "Mot de passe commun de Marbella");
  await page.click('#voile [data-a="acces-commun-ok"]');
  await toast("n’ouvre plus Marbella");
  // Le dernier accès permanent d'un site coupé : le refus arrive confirmation fermée.
  await page.click('.rech-item:has-text("Maître Rochat") [data-a="acces-deplier"]');
  await page.click('[data-a="acces-revoquer"]');
  await page.click('#voile [data-a="acces-revoquer-ok"]');
  await toast("dernier accès permanent");
  cas("le refus de révoquer le dernier accès permanent arrive confirmation fermée", await page.locator('#voile [data-a="acces-revoquer-ok"]').count() === 0);
  // Réglages : « Coupé », et le geste qui le rétablit (un mot de passe neuf).
  await page.click('.rail-liens [data-a="reglages"]');
  cas("Réglages : « Coupé » pour Marbella, avec « Générer »", /Coupé/.test(await page.textContent("#voile")) && await page.locator('#voile [data-a="generer"][data-v="marbella"]').count() === 1);
  await page.click('#voile [data-a="generer"][data-v="marbella"]');
  await toast("Nouveau mot de passe enregistré");
  cas("un mot de passe neuf depuis Réglages rétablit le mot de passe commun", await page.locator("#mdp-marbella").count() === 1
    && await page.evaluate(() => API.personnes().then((r) => r.commun.marbella === true)));
  await page.click('#voile [data-a="fermer"]');

  // Les biens par accès (Greg, vocal du 09.12.2026) : la fenêtre Biens, ce qui part au serveur, la vignette floue, et
  // la question à la création d'un bien.
  console.log("Les biens par accès");
  const envois = [];
  page.on("request", (r) => { if (r.method() === "PUT" && /\/api\/gestion\/personnes\//.test(r.url())) envois.push({ chemin: new URL(r.url()).pathname.replace("/api/gestion", ""), corps: r.postDataJSON() }); });
  const BLOQUE = { carte: "cadenas", flou: false, texte: true, mdp: true };
  const ouvrirBiens = async (nom) => {
    const ligne = page.locator(".rech-item", { hasText: nom });
    if (await ligne.locator('[data-a="acces-deplier"]').getAttribute("aria-expanded") !== "true") await ligne.locator('[data-a="acces-deplier"]').click();
    await ligne.locator('[data-a="acces-biens"]').click();
    await page.waitForSelector("#biens-liste");
  };
  const presse = (sel) => page.evaluate((x) => [...document.querySelectorAll(x)].map((b) => b.getAttribute("aria-pressed")).join(","), sel);
  const personne = (nom) => page.evaluate((n) => API.personnes().then((r) => r.personnes.find((p) => p.nom === n)), nom);
  await page.evaluate(() => A.aller("acces"));
  await page.waitForSelector(".rech-item");
  await ouvrirBiens("Mélanie Tappin");
  const tous = await page.evaluate(() => { const p = accesDe(ACCES.biens.id); return BIENS.filter((b) => p.sites.includes(b.site) && !["privee", "archivee"].includes(b.statut)).map((b) => b.slug); });
  const exclus = await page.evaluate(() => BIENS.filter((b) => ["privee", "archivee"].includes(b.statut)).map((b) => b.slug));
  const montres = await page.evaluate(() => [...new Set([...document.querySelectorAll('#biens-liste [data-a="biens-etat"]')].map((b) => b.dataset.k))]);
  cas("Biens : « Biens » ouvre la fenêtre, avec le nom de l'accès", (await page.textContent("#f-titre")) === "Biens" && (await page.textContent("#voile .f-entete-fen p")) === "Mélanie Tappin");
  cas("Biens : chaque bien des sites de l'accès, sans mandat hors marché ni archivé", montres.length === tous.length && tous.every((x) => montres.includes(x))
    && exclus.length > 0 && !exclus.some((x) => montres.includes(x)));
  cas("Biens : tout est ouvert au départ, et la fenêtre le compte", (await page.textContent("#biens-compte")) === `${tous.length} biens ouverts sur ${tous.length}`
    && !(await presse('#biens-liste [data-v="bloque"]')).includes("true"));
  // Le bien bloqué avec ses réglages : un bien de Genève dont la photo de carte se charge (même origine que la gestion).
  const cible = await page.evaluate(async (l) => { for (const s of l) { const b = bienDe(s); if (b.site === "geneve" && vignette(b) && (await fetch(vignette(b))).ok) return { slug: s, titre: b.titre, image: nomImage(vignette(b)) }; } return null; }, tous);
  const [second, troisieme] = tous.filter((x) => x !== cible.slug);
  // La fenêtre garde sa hauteur pendant la recherche, même sans résultat.
  const hauteurFen = () => page.evaluate(() => document.querySelector("#voile .fenetre").getBoundingClientRect().height);
  const fenAvant = await hauteurFen();
  await page.fill("#biens-q", "zzzzzz");
  cas("Biens : la fenêtre garde sa hauteur pendant une recherche sans résultat", await page.locator("#biens-liste .bien-acces").count() === 0
    && Math.abs((await hauteurFen()) - fenAvant) <= 1);
  await page.fill("#biens-q", cible.titre);
  const recherche = await page.evaluate(() => ({ ecart: document.querySelector("#biens-liste").getBoundingClientRect().top - document.querySelector("#biens-q").getBoundingClientRect().bottom,
    n: new Set([...document.querySelectorAll('#biens-liste [data-a="biens-etat"]')].map((b) => b.dataset.k)).size }));
  cas("Biens : la recherche trouve le bien, 16 px au moins sous le champ", recherche.n >= 1 && recherche.n < tous.length && recherche.ecart >= 16
    && await page.locator(`#biens-liste [data-k="${cible.slug}"]`).count() > 0);
  await page.fill("#biens-q", "");
  const k = (v, a = "biens-bascule") => `#biens-liste [data-a="${a}"][data-k="${cible.slug}"][data-v="${v}"]`;
  await page.click(`#biens-liste [data-a="biens-etat"][data-k="${cible.slug}"][data-v="bloque"]`);
  cas("Bloqué : carte avec cadenas, photo nette, texte visible, mot de passe du bien accepté", (await presse(k("cadenas", "biens-carte"))) === "true"
    && (await presse(k("flou"))) === "false" && (await presse(k("texte"))) === "false" && (await presse(k("mdp"))) === "true");
  cas("Bloqué : les quatre réglages s'appellent comme prévu", (await page.evaluate((x) => [...document.querySelectorAll(`#biens-liste .bien-acces-reglages [data-k="${x}"]`)].map((b) => b.textContent).join("|"), cible.slug))
    === "Carte avec cadenas|Carte masquée|Photo floutée|Texte caché|Mot de passe du bien");
  await page.click(k("flou")); await page.click(k("texte")); await page.click(k("mdp"));
  await page.click(k("masquee", "biens-carte"));
  cas("Carte masquée : plus d'autre réglage", await page.locator(`#biens-liste [data-a="biens-bascule"][data-k="${cible.slug}"]`).count() === 0);
  await page.click(k("cadenas", "biens-carte"));
  cas("de retour au cadenas, la photo floutée et le texte caché sont gardés", (await presse(k("flou"))) === "true" && (await presse(k("texte"))) === "true" && (await presse(k("mdp"))) === "false");
  await page.click(`#biens-liste [data-a="biens-etat"][data-k="${second}"][data-v="bloque"]`);
  await page.click(`#biens-liste [data-a="biens-etat"][data-k="${troisieme}"][data-v="bloque"]`);
  await page.click(`#biens-liste [data-a="biens-carte"][data-k="${troisieme}"][data-v="masquee"]`);
  cas("trois biens bloqués : le compte suit", (await page.textContent("#biens-compte")) === `${tous.length - 3} biens ouverts sur ${tous.length}`);
  envois.length = 0;
  await page.click('#voile [data-a="biens-ok"]');
  await toast("Biens enregistrés");
  const iFlous = envois.findIndex((e) => e.chemin === "/personnes/flous"), iBiens = envois.findIndex((e) => /^\/personnes\/[0-9a-f]{12}$/.test(e.chemin));
  const flou = iFlous >= 0 ? envois[iFlous].corps.flous : {};
  cas("la vignette floue de la carte part avant la liste : 16 px de large, en JPEG", iFlous >= 0 && iFlous < iBiens && Object.keys(flou).join() === cible.image
    && /^data:image\/jpeg;base64,[A-Za-z0-9+/=]{1,4000}$/.test(flou[cible.image])
    && await page.evaluate((d) => new Promise((ok) => { const i = new Image(); i.onload = () => ok(i.naturalWidth === 16); i.onerror = () => ok(false); i.src = d; }), flou[cible.image]));
  cas("la liste envoyée : les autres biens ouverts, les trois biens avec leurs réglages", iBiens >= 0 && JSON.stringify(envois[iBiens].corps) === JSON.stringify({ biens: { autres: "ouvert", liste: {
    [cible.slug]: { carte: "cadenas", flou: true, texte: false, mdp: false }, [second]: BLOQUE, [troisieme]: { carte: "masquee", flou: false, texte: true, mdp: true } } } }));
  const lue = await personne("Mélanie Tappin");
  cas("le serveur garde la liste de l'accès", JSON.stringify(lue.biens?.liste?.[cible.slug]) === JSON.stringify({ carte: "cadenas", flou: true, texte: false, mdp: false }) && lue.biens.autres === "ouvert");
  cas("la vignette floue est rangée pour les sites", lireR2("acces/flous.json"));
  cas("la ligne de l'accès dit combien de biens lui sont ouverts", (await page.textContent(".rech-item:has-text('Mélanie Tappin')")).includes(`${tous.length - 3} biens ouverts sur ${tous.length}`));
  // Un bien bloqué dont le mot de passe ouvre la fiche pour cet accès : la fiche de la gestion montre ce mot de passe.
  await page.waitForFunction((x) => bienDe(x).reserve && bienDe(x).cle, second, { timeout: 8000 }).catch(() => {});
  const reserve = await page.evaluate((x) => ({ reserve: !!bienDe(x).reserve, cle: bienDe(x).cle, verrou: REGLAGES.verrous[bienDe(x).site] }), second);

  await page.evaluate((x) => A.ouvrir(x), second); await page.waitForSelector(".f-titre");
  cas("la fiche d'un bien réservé montre son mot de passe", reserve.reserve && !!reserve.cle && (await page.textContent(".f-mdp")).includes(reserve.cle)
    && (await page.textContent(".f-mdp")).startsWith(reserve.verrou ? "Fiche verrouillée" : "Mot de passe du bien"));
  await page.evaluate(() => A.aller("acces"));
  await page.waitForSelector(".rech-item");
  await ouvrirBiens("Mélanie Tappin");
  cas("rouverte, la fenêtre reprend les réglages enregistrés", (await presse(k("flou"))) === "true" && (await presse(k("texte"))) === "true" && (await presse(k("mdp"))) === "false"
    && (await presse(`#biens-liste [data-a="biens-carte"][data-k="${troisieme}"]`)) === "false,true" && (await presse(`#biens-liste [data-a="biens-bascule"][data-k="${second}"]`)) === "false,false,true");
  await page.click('#voile [data-a="biens-tout"][data-v="bloquer"]');
  cas("« Tout bloquer » : aucun bien ouvert", (await page.textContent("#biens-compte")) === `Aucun bien ouvert sur ${tous.length}` && !(await presse('#biens-liste [data-v="ouvert"]')).includes("true"));
  envois.length = 0;
  await page.click('#voile [data-a="biens-ok"]');
  await toast("Biens enregistrés");
  cas("« Tout bloquer » envoie le blocage pour tous, sans liste", JSON.stringify(envois.find((e) => /^\/personnes\/[0-9a-f]{12}$/.test(e.chemin))?.corps) === JSON.stringify({ biens: { autres: BLOQUE, liste: {} } }));
  await ouvrirBiens("Mélanie Tappin");
  await page.click('#voile [data-a="biens-tout"][data-v="ouvrir"]');
  cas("« Tout ouvrir » : tout est ouvert", (await page.textContent("#biens-compte")) === `${tous.length} biens ouverts sur ${tous.length}`);
  envois.length = 0;
  await page.click('#voile [data-a="biens-ok"]');
  await toast("Biens enregistrés");
  cas("« Tout ouvrir » envoie biens: null, et la ligne ne parle plus de biens", JSON.stringify(envois.find((e) => /^\/personnes\/[0-9a-f]{12}$/.test(e.chemin))?.corps) === JSON.stringify({ biens: null })
    && (await personne("Mélanie Tappin")).biens === null && !(await page.textContent(".rech-item:has-text('Mélanie Tappin')")).includes("ouvert"));
  // Pour la question : Mélanie bloque tout, Visiteur bloque un seul bien (ses autres restent ouverts).
  await ouvrirBiens("Mélanie Tappin");
  await page.click('#voile [data-a="biens-tout"][data-v="bloquer"]');
  await page.click('#voile [data-a="biens-ok"]'); await toast("Biens enregistrés");
  await ouvrirBiens("Visiteur");
  await page.click(`#biens-liste [data-a="biens-etat"][data-k="${second}"][data-v="bloque"]`);
  await page.click('#voile [data-a="biens-ok"]'); await toast("Biens enregistrés");
  const creerBien = async (titre) => {
    await page.evaluate(() => { A["aller-site"]("geneve"); });
    await page.click('.filtres [data-a="creer"]');
    await page.fill("#ch-commune", "Vandœuvres");
    await page.click('#sugg .sugg[data-a="choisir-lieu"]');
    await page.click("#form-ok");
    await page.click("#ch-type-bouton");
    await page.click('.menu-deroulant .sugg[data-valeur="Villa"]');
    await page.fill("#ch-montant", "7200000");
    await page.click("#form-ok");
    await page.fill("#ch-titre", titre);
    await page.click("#ch-description");
    await page.keyboard.type("Un paragraphe.");
    await page.click("#form-ok");
    await page.click('[data-a="creer-ok"]');
    await page.click('[data-a="creer-confirme"]');
    await toast("Annonce créée");
    return page.evaluate((t) => BIENS.find((b) => b.titre === t).slug, titre);
  };
  const neuf = await creerBien("Villa des accès");
  await page.waitForSelector('#voile [data-a="nouveau-ok"]');
  cas("la question vient une fois le message « Annonce créée » fermé : il ne couvre pas ses boutons", await page.evaluate(() => document.querySelector("#toast").hidden));
  const question = await page.evaluate(() => [...document.querySelectorAll("#voile .bien-acces")].map((l) => [l.querySelector(".bien-acces-titre").textContent, l.querySelector('[aria-pressed="true"]').textContent]));
  cas("à la création, la question vient pour chaque accès qui a une liste", (await page.textContent("#f-titre")) === "Accès à ce bien" && question.length === 2
    && JSON.stringify(question.sort()) === JSON.stringify([["Mélanie Tappin", "Bloqué"], ["Visiteur", "Ouvert"]]));
  cas("…avec « Plus tard » et « Enregistrer »", (await page.textContent('#voile [data-a="annuler-fen"]')) === "Plus tard" && await page.locator('#voile [data-a="nouveau-ok"]').count() === 1);
  await page.click('#voile .bien-acces:has-text("Mélanie Tappin") [data-a="nouveau-choix"][data-v="ouvert"]');
  envois.length = 0;
  await page.click('#voile [data-a="nouveau-ok"]');
  await toast("Accès enregistrés");
  const parBien = envois.filter((e) => e.chemin.endsWith("/biens/" + neuf));
  cas("Enregistrer envoie la règle du nouveau bien pour chacun", parBien.length === 2 && parBien.every((e) => e.corps.regle === "ouvert"));
  cas("le serveur l'ouvre à Mélanie, qui garde le reste bloqué", await page.evaluate((x) => API.personnes().then((r) => { const p = r.personnes.find((q) => q.nom === "Mélanie Tappin"); return p.biens.liste[x] === "ouvert" && p.biens.autres.carte === "cadenas"; }), neuf));
  const plusTard = await creerBien("Villa remise à plus tard");
  await page.waitForSelector('#voile [data-a="nouveau-ok"]');
  envois.length = 0;
  await page.click('#voile [data-a="annuler-fen"]');
  cas("« Plus tard » ferme sans rien envoyer : le bien suit les autres", await page.evaluate(() => document.querySelector("#voile").hidden) && !envois.length
    && await page.evaluate((x) => API.personnes().then((r) => r.personnes.every((p) => !p.biens || !(x in p.biens.liste))), plusTard));
  // Les accès retrouvent leurs biens ouverts : la suite du parcours n'en dépend pas.
  for (const nom of ["Mélanie Tappin", "Visiteur"]) await page.evaluate((n) => API.personnes().then((r) => API.biensPersonne(r.personnes.find((p) => p.nom === n).id, null)), nom);
  await page.evaluate(() => API.acces().then(lireAccesBiens));

  console.log("Téléphone et iPad");
  for (const [nom, largeur, hauteur] of [["téléphone", 375, 812], ["iPad", 820, 1180]]) {
    await page.setViewportSize({ width: largeur, height: hauteur });
    await page.goto(ADRESSE + "/gestion/");
    await pret();
    const etat = await page.evaluate(() => ({ titre: document.querySelector("h1.titre-page").textContent.trim(),
      deborde: document.documentElement.scrollWidth > innerWidth, sites: getComputedStyle(document.querySelector(".villes")).display !== "none",
      bas: getComputedStyle(document.querySelector("#bas")).display !== "none" }));
    cas(`${nom} : Genève à l'arrivée, rien ne déborde, les sites et le menu du bas`, etat.titre === "Genève" && !etat.deborde && etat.sites && etat.bas);
    await page.click('.villes [data-v="marbella"]');
    cas(`${nom} : on passe à Marbella`, (await page.textContent("h1.titre-page")).trim() === "Marbella");
    await page.evaluate(() => A.aller("recherches"));
    const barre = await page.evaluate(() => ({ deborde: document.documentElement.scrollWidth > innerWidth,
      uneLigne: new Set([...document.querySelectorAll(".contacts-filtres button")].map((b) => b.offsetTop)).size === 1,
      filtres: document.querySelector(".contacts-filtres").getBoundingClientRect().width, liste: document.querySelector("#contacts-liste").getBoundingClientRect().width }));
    if (nom === "téléphone") {
      cas("téléphone : le tri dans une feuille « Trier », les filtres sur toute la largeur", await page.locator(".contacts-trier").isVisible()
        && !(await page.locator(".contacts-barre .deroulant").isVisible()) && barre.filtres >= barre.liste - 1 && barre.uneLigne && !barre.deborde);
      await page.click(".contacts-trier");
      await page.click("#voile .deroulant"); await page.click('.menu-deroulant .sugg[data-valeur="alpha"]');
      cas("téléphone : la feuille trie, et dit combien de contacts", (await page.evaluate(() => S.contacts.tri)) === "alpha" && /Afficher \d+ contacts?/.test(await page.textContent("#ct-ok")));
      await page.click("#ct-ok");
      await page.evaluate(() => { S.contacts.tri = "recent"; rendre(); });
    } else cas(`${nom} : le tri à côté des filtres, sur une ligne, rien ne déborde`, await page.locator(".contacts-barre .deroulant").isVisible() && barre.uneLigne && !barre.deborde);
  }

  cas("le portrait de Greg s'affiche", await page.evaluate(() => { const i = document.querySelector(".moi img"); return i.complete && i.naturalWidth > 0; }));
  cas("aucune erreur dans la page", !erreurs.length);
  // Une annonce en cours de modification survit à une page rechargée (batterie à plat, onglet fermé).
  const s1 = await page.evaluate(() => BIENS.find((b) => b.statut !== "archivee").slug);
  await page.evaluate((s) => { A.ouvrir(s); A.modifier(); }, s1);
  await page.click('#voile [data-a="partie-form"][data-v="textes"]');
  await page.fill("#ch-titre", "Titre gardé en brouillon");
  await page.waitForTimeout(1500);
  await page.reload(); await pret();
  await page.evaluate((s) => { A.ouvrir(s); A.modifier(); }, s1);
  await page.click('#voile [data-a="partie-form"][data-v="textes"]');
  cas("annonce : la saisie revient après une page rechargée", (await page.inputValue("#ch-titre")) === "Titre gardé en brouillon"
    && !(await page.evaluate(() => document.querySelector("#form-ok").disabled)));
  await page.click('#voile [data-a="annuler-fen"]');
  await page.click('#voile [data-a="abandonner"]');
  await page.evaluate(() => { A.modifier(); A["partie-form"]("textes"); });
  cas("annonce : « Abandonner » efface le brouillon", (await page.inputValue("#ch-titre")) !== "Titre gardé en brouillon");
  await page.click('#voile [data-a="annuler-fen"]');

  // « Se déconnecter » efface les brouillons de ce navigateur (poste partagé).
  await page.evaluate(() => A.aller("recherches"));
  await page.click('[data-a="recherche-form"]');
  await page.fill("#r-nom", "Brouillon partagé");
  await page.mouse.click(5, 5);
  const garde = await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")));
  await Promise.all([page.waitForURL(/connexion/), page.evaluate(() => A["deconnexion-ok"]())]);
  cas("se déconnecter efface les brouillons", garde && !(await page.evaluate(() => Object.keys(localStorage).some((k) => k.startsWith("fsp-brouillon:")))));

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
