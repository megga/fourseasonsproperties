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
const { fauxGithub, fauxR2, fauxGemini, JPEG } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const HOTE = "https://gestion.fourseasonsproperties.ch";
const EMAIL = "essai@navigateur.test";
const MDP = "mot-de-passe-du-parcours";
const gh = fauxGithub(RACINE);
fauxGemini();
const R2 = fauxR2();
// Le socle MEGGA (Alix), faux : son journal (messages et appels, V2.3.0) et les biens signalés.
const SOCLE = "https://porte.essai.test";
const fetchDesFaux = globalThis.fetch;
const MAINTENANT = Math.floor(Date.now() / 1000);
globalThis.fetch = async (url, options = {}) => {
  if (!String(url).startsWith(SOCLE)) return fetchDesFaux(url, options);
  if (!String(url).includes("/journal")) return new Response("{}", { status: 202 });
  return new Response(JSON.stringify({ periode: "aujourd'hui", total: 1, personnes: [{ personne: "+41790000031", nom: "Marion", role: "visiteur",
    dernier: MAINTENANT - 3600, messages: 1, extraits: [{ quand: MAINTENANT - 3600, sens: "recu", texte: "Un appartement à Champel" }] }],
  appels: [{ personne: "+41790000001", nom: "Greg", role: "gestionnaire", quand: MAINTENANT - 600, duree: 252,
    resume: "On a parlé de Cologny.\n- Fiche de la villa envoyée.", statut: "libre" }] }), { status: 200 });
};
const TYPES = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".jpg": "image/jpeg",
  ".png": "image/png", ".webp": "image/webp", ".woff2": "font/woff2", ".json": "application/json" };
const env = {
  GESTION_COMPTES: JSON.stringify([{ courtier: "gregory-lyonnet", email: EMAIL, role: "admin", hash: await fabriquerHash(MDP) }]),
  GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30), PHOTOS: R2,
  SOCLE_URL: SOCLE, SOCLE_SITE_CLE: "c".repeat(40),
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
const pret = () => page.waitForFunction(() => typeof S !== "undefined" && S.pret && document.querySelectorAll(".carte, .vide").length > 0);

try {
  console.log("Connexion et arrivée");
  await page.goto(ADRESSE + "/gestion/connexion");
  await page.fill('input[name="email"]', EMAIL);
  await page.fill('input[name="pass"]', MDP);
  await Promise.all([page.waitForURL(/\/gestion\/$/), page.locator('#formulaire [type="submit"]').click()]);
  await pret();
  cas("à la connexion, Greg arrive sur Genève", (await page.textContent("h1.titre-page")).trim() === "Genève");
  cas("seulement les biens de Genève", await page.evaluate(() => filtrer().every((b) => b.site === "geneve")));

  console.log("La version");
  cas("le numéro de version est sous Réglages et Déconnexion", (await page.textContent("#version")).trim() === await page.evaluate(() => VERSIONS[0].numero) && /^V\d+\.\d+\.\d+$/.test((await page.textContent("#version")).trim()));
  await page.click("#version");
  cas("il ouvre la page des versions, avec la date et les changements", (await page.textContent("h1.titre-page")).trim() === "Versions"
    && /20 novembre 2026/.test(await page.textContent(".version-bloc")) && (await page.locator(".nouveautes li").count()) > 3);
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
      await mesurer("Paramètres", () => A.aller("parametres")),
      await mesurer("Nouvelle annonce", () => A.creer()),
      await mesurer("fermer", () => A.fermer()),
      await mesurer("vers Genève", () => A["aller-site"]("geneve")),
    ];
  });
  const montrer = (liste) => liste.forEach((m) => console.log(`       ${m.nom} : calcul ${m.calcul} ms, image la plus longue ${m.image} ms`));
  const mesures = await mesurerTout();
  montrer(mesures);
  cas("aucun geste ne calcule plus de 50 ms", mesures.every((m) => m.calcul <= 50));
  cas("aucune image de plus de 50 ms pendant les animations (pas d'à-coup visible)", mesures.every((m) => m.image <= 50));
  // Un téléphone moyen : le processeur ralenti quatre fois (Chrome DevTools).
  const cdp = await page.context().newCDPSession(page);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 4 });
  console.log("     processeur quatre fois plus lent :");
  const lentes = await mesurerTout();
  montrer(lentes);
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: 1 });
  cas("téléphone moyen : aucun geste ne calcule plus de 100 ms", lentes.every((m) => m.calcul <= 100));
  cas("téléphone moyen : aucune image de plus de 100 ms", lentes.every((m) => m.image <= 100));

  console.log("Une fiche et Modifier");
  const slug = await page.evaluate(() => BIENS.find((b) => b.site === "geneve" && b.statut === "enligne" && b.photos.length > 2).slug);
  await page.click(`.carte[data-v="${slug}"]`);
  await page.waitForSelector(".f-titre");
  cas("la fiche s'ouvre", (await page.textContent(".f-titre")).length > 5);
  await page.click('[data-a="modifier"]');
  await page.click('[data-a="partie-form"][data-v="textes"]');
  await page.fill("#ch-titre", "Titre changé dans le navigateur");
  await page.click("#form-ok");
  await toast("Enregistré");
  cas("le titre s'enregistre", donnees().annonces.find((a) => a.slug === slug).titre === "Titre changé dans le navigateur");
  cas("la fiche montre le nouveau titre", (await page.textContent(".f-titre")) === "Titre changé dans le navigateur");

  console.log("Les photos");
  const avant = donnees().annonces.find((a) => a.slug === slug).photos.length;
  await page.click('.f-photo [data-a="photos"]');
  await page.setInputFiles("#fichier-photos", { name: "salon.jpg", mimeType: "image/jpeg", buffer: Buffer.from([...JPEG, ...new Array(64).fill(0)]) });
  await toast("photo ajoutée");
  cas("une photo s'ajoute", donnees().annonces.find((a) => a.slug === slug).photos.length === avant + 1);
  await page.click('#voile [data-a="photo-couverture"][data-v="1"]');
  await toast("Nouvelle couverture");
  cas("une autre photo passe en couverture", donnees().annonces.find((a) => a.slug === slug).photos.length === avant + 1);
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
  await page.fill("#ch-accroche", "Une villa lumineuse entourée de verdure.");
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
  await page.fill("#ch-accroche", "Un chalet au pied des pistes.");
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
  await page.fill("#ch-accroche", "Un appartement lumineux.");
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

  console.log("Les réglages et les paramètres d'Alix");
  await page.click('.rail-liens [data-a="reglages"]');
  await page.click('#voile [data-a="porte"][data-k="marbella"][data-v="ferme"]');
  await toast("demande maintenant un mot de passe");
  cas("le site de Marbella se ferme sous mot de passe", lireR2("acces/mots-de-passe.json"));
  await page.click('#voile [data-a="fermer"]');
  await page.click('#nav [data-a="aller"][data-v="parametres"]');
  await page.click('[data-a="partie"][data-v="1"]');
  await page.click("#p-vitesse-bouton");
  await page.click('.menu-deroulant .sugg[data-valeur="0.9"]');
  await toast("Alix l’applique");
  cas("un paramètre d'Alix s'enregistre", lireR2("acces/alix-reglages.json"));
  await page.click('[data-a="partie"][data-v="2"]');
  cas("la partie « Les appels » : accepter, qui peut appeler, la durée", (await page.textContent(".parametres section h2")).trim() === "Les appels"
    && await page.locator('[data-a="param"][data-k="appels"]').count() === 2 && await page.locator("#p-appelsQui-bouton, #p-appelsQui").count() > 0);
  await page.click('[data-a="param"][data-k="appels"][data-v="non"]');
  await toast("Alix l’applique dès le prochain appel");
  const reglages = await page.evaluate(() => fetch("/api/gestion/alix/reglages").then((r) => r.json()));
  cas("couper les appels s'enregistre pour Alix", reglages.reglages.appels === false);

  console.log("L'Activité");
  await page.click('#nav [data-a="aller"][data-v="alix"]');
  await page.waitForSelector('#vue [data-a="journal-deplier"][data-v^="appel-"]');
  const activite = await page.textContent("#vue");
  cas("l'appel de Greg à côté des messages, le plus récent d'abord", /appel de 4 minutes/.test(activite) && activite.indexOf("Greg") < activite.indexOf("Marion"));
  await page.click('#vue [data-a="journal-deplier"][data-v^="appel-"]');
  cas("son résumé s'ouvre", /On a parlé de Cologny/.test(await page.textContent("#vue")));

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
  }

  cas("le portrait de Greg s'affiche", await page.evaluate(() => { const i = document.querySelector(".moi img"); return i.complete && i.naturalWidth > 0; }));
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
