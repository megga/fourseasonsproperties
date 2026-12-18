// Le dossier qu'on déploie pour un site d'un client, sans Python (tâche 12).
//
// Le worker fabrique l'accueil, les fiches et le plan du site depuis D1 (RENDU=d1) : le dossier ne porte aucune page
// d'annonce (ni index.html, ni property/, ni cadenas/, ni en/index.html, ni en/property/). Il porte :
//   - _worker.js, rendu/ et gestion/ (seulement ses modules .mjs pour un site sans gestion) ;
//   - css/, js/, fonts/, images/charte/ et les images génériques (images/) de templates/statique/ : les fichiers du
//     gabarit déjà nettoyés, tirés une
//     fois de la référence par scripts/habillages.mjs (décision 12.1) ;
//   - l'image d'aperçu du site (apercu_source) sous images/charte/apercu.jpg ;
//   - les pages 401 et 404, dans les deux langues, et robots.txt (décisions 12.3 et 12.4) ;
//   - pour un client qui hérite des images du gabarit (statique_herite), templates/myproperties/images, sans les
//     fichiers à identifiant d'export (ils sont sous images/charte/) ;
//   - clients/<client>/statique/ par-dessus : les logos et les fichiers propres au client (décision 12.10), sous css/,
//     js/, fonts/ et images/ seulement : un autre chemin arrête la préparation ;
//   - site.mjs et, pour un site qui a la gestion, gestion/client.json (scripts/site-config.mjs) ;
//   - rendu/empreintes.mjs : ce que le worker ajoute au SiteRendu (empreintes « ?v= », aperçu versionné, chemins
//     renommés, taux de repli), et rendu/deploiement.mjs : l'empreinte du code du rendu (décisions 11.8, 12.2, 12.5).
// Les empreintes « ?v= » sont calculées sur les fichiers bruts de templates/myproperties, comme versionne() de la mise
// en ligne Python ; tests/preparer-site-parite.test.mjs garde leur accord avec la référence.
// Puis il vérifie (fichiers, mot du gabarit, marques, liens des pages et des CSS), et s'arrête en erreur au moindre
// écart.
//
// Usage : node scripts/preparer-site.mjs <client> <site> <dossier>   (le dossier doit être absent ou vide)
//         node scripts/preparer-site.mjs --empreintes <client> <site> <dossier>
// La seconde forme n'écrit que <dossier>/rendu/empreintes.mjs : la chaîne Python (scripts/myproperties-site-marbella.py,
// ouvre_le_worker) l'appelle pour chaque site, jusqu'à la bascule, pour que le worker de Marbella et de Dubaï ne
// parte pas avec les empreintes de Genève, celles du fichier commité.

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { composer, ecrire, lireClient } from "./site-config.mjs";
import { ANCIEN, remplaceChemins } from "../templates/myproperties/rendu/page.mjs";
import { routeDe } from "../templates/myproperties/rendu/servir.mjs";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const MODELE = path.join(RACINE, "templates", "myproperties");
/** Les fichiers du gabarit déjà nettoyés (css/, js/, fonts/, images/charte/), tirés de la référence. */
export const STATIQUE = path.join(RACINE, "templates", "statique");

/** Les images génériques du gabarit, que ses feuilles citent hors d'images/charte/ : les fichiers de templates/statique/images/. */
export function imagesGeneriques() {
  const d = path.join(STATIQUE, "images");
  return fs.existsSync(d) ? fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isFile()).map((e) => e.name).sort() : [];
}
const HABILLAGE = path.join(MODELE, "rendu", "habillage");
const TAUX = path.join(RACINE, "config", "myproperties-taux.json");

const IDENTIFIANT = /^[0-9a-f]{24}_/;
const NOM = "web" + "flow"; // le mot du gabarit d'origine, en deux morceaux pour que ce fichier ne le porte pas
const TEXTES = /\.(html|css|js|mjs|xml|txt|json|svg|webmanifest)$/;
const CLONE = fs.constants.COPYFILE_FICLONE;

/** Les feuilles et scripts que versionne() de scripts/myproperties-site-marbella.py marque de leur empreinte. */
export const FICHIERS_VERSIONNES = ["/css/myproperties-marbella.css", "/css/myproperties-marbella-fiche.css", "/js/myproperties-marbella.js",
  "/js/motion.js", "/js/myproperties-motion.js", "/js/myproperties-haut.js", "/js/myproperties-devise.js", "/js/myproperties-session.js",
  "/js/myproperties-photos.js", "/js/myproperties-grille.js", "/js/myproperties-cadenas.js"];

/** Les pages d'erreur du site, chacune tirée d'un habillage (rendu/habillage/<page>.<langue>.mjs). */
export const PAGES_ERREUR = { "401.fr": "401.html", "401.en": "en/401.html", "404.fr": "404.html", "404.en": "en/404.html" };

/**
 * La table de renomme_fichiers() de scripts/myproperties-mise-en-ligne.py : « images/<identifiant>_x » →
 * « images/charte/x », « fonts/<identifiant>_x » → « fonts/x », un suffixe « -2 », « -3 »… quand le nom est pris.
 * Sous images/charte/, apercu.jpg est déjà pris quand la mise en ligne passe.
 */
export function tableDesChemins(modele = MODELE) {
  const table = {};
  for (const [base, cible] of [["images", "images/charte"], ["fonts", "fonts"]]) {
    const dossierBase = path.join(modele, base);
    if (!fs.existsSync(dossierBase)) continue;
    const presents = new Set(base === "images" ? ["apercu.jpg"] : fs.readdirSync(dossierBase).filter((n) => !IDENTIFIANT.test(n)));
    const pris = new Set(Object.values(table));
    for (const nom of fs.readdirSync(dossierBase).sort()) {
      if (!IDENTIFIANT.test(nom)) continue;
      let propre = nom;
      while (IDENTIFIANT.test(propre)) propre = propre.slice(25);
      let nouveau = propre;
      let n = 2;
      while (presents.has(nouveau) || pris.has(`${cible}/${nouveau}`)) {
        const point = propre.lastIndexOf(".");
        const [racine, ext] = point > 0 ? [propre.slice(0, point), propre.slice(point)] : [propre, ""];
        nouveau = `${racine}-${n}${ext}`;
        n += 1;
      }
      table[`${base}/${nom}`] = `${cible}/${nouveau}`;
      pris.add(`${cible}/${nouveau}`);
      if (cible === base) presents.add(nouveau);
    }
  }
  return table;
}

const sha = (algo, octets) => crypto.createHash(algo).update(octets).digest("hex");

/**
 * Les empreintes « ?v= » des feuilles et scripts versionnés : les dix premiers signes du SHA-256 du fichier source,
 * celui du client (clients/<client>/statique/) s'il en a un, sinon celui du gabarit, comme versionne() avant la
 * mise en ligne.
 */
export function empreintesDe(cleClient) {
  const empreintes = {};
  for (const f of FICHIERS_VERSIONNES) {
    const source = [path.join(RACINE, "clients", cleClient, "statique", f), path.join(MODELE, f)].find((c) => fs.existsSync(c));
    if (source) empreintes[f] = sha("sha256", fs.readFileSync(source)).slice(0, 10);
  }
  return empreintes;
}

/** Le fichier de l'image d'aperçu du site : clients/<client>/<apercu_source>, sinon celle du gabarit pour un héritier. */
export function sourceDeLApercu(client, SITE) {
  const candidats = [path.join(RACINE, "clients", client.cle, SITE.apercu_source)];
  if (client.statique_herite === true) candidats.push(path.join(MODELE, "images", SITE.apercu_source));
  const source = candidats.find((c) => fs.existsSync(c));
  if (!source) throw new Error(`aperçu ${SITE.apercu_source} introuvable (${candidats.map((c) => path.relative(RACINE, c)).join(", ")})`);
  return source;
}

/** L'adresse versionnée de l'image d'aperçu, comme apercu() de Python : les huit premiers signes de son SHA-1. */
export function apercuDe(client, SITE) {
  return `/images/charte/apercu.jpg?v=${sha("sha1", fs.readFileSync(sourceDeLApercu(client, SITE))).slice(0, 8)}`;
}

// L'échappement de BeautifulSoup à la sortie : le texte, puis la valeur d'un attribut.
const texte = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const attribut = (s) => texte(s).replace(/"/g, "&quot;");

/**
 * Le fond de la page du mot de passe (fond_video et fond_photo de scripts/myproperties_page_acces.py, tels que la
 * page sort de BeautifulSoup) : la vidéo de bienvenue d'un site à porte, sinon sa photo de fond ; pour un site sans
 * porte, les vidéos de son fond, sur la photo images/charte/acces-<ville>.jpg ; sinon rien (le fond bleu).
 */
export function fondDeLaPorte(SITE) {
  const video = (v, mobile, affiche) => `<video aria-hidden="true" autoplay="" class="ac-fond" loop="" muted="" playsinline="" poster="${attribut(affiche)}" preload="auto">`
    + `<source media="(max-width: 820px)" src="${attribut(mobile)}" type="video/mp4"/><source onerror="this.parentNode.remove()" src="${attribut(v)}" type="video/mp4"/></video>`;
  const b = SITE.bienvenue;
  const f = SITE.fond_porte;
  if (SITE.porte === true) {
    if (b && b.video) return video(`/videos/${b.video}`, `/videos/${b.video_mobile}`, `/images/${b.affiche}`);
    return typeof f === "string" && f ? `<img alt="" aria-hidden="true" class="ac-fond" onerror="this.remove()" src="${attribut(`/images/${f}`)}"/>` : "";
  }
  return f && typeof f === "object" && f.video ? video(`/videos/${f.video}`, `/videos/${f.video_mobile}`, `/images/charte/acces-${SITE.ville}.jpg`) : "";
}

/**
 * La mesure d'audience du client (la balise gtag.js telle que la page de référence la porte), ou rien pour un client
 * sans mesure_audience.
 */
export function mesureDe(client) {
  const id = client.mesure_audience;
  if (!id) return "";
  return `<!-- Google tag (gtag.js) -->\n<script async="" src="https://www.googletagmanager.com/gtag/js?id=${attribut(id)}"></script>\n<script>\n`
    + "  window.dataLayer = window.dataLayer || [];\n  function gtag(){dataLayer.push(arguments);}\n  gtag('js', new Date());\n\n"
    + `  gtag('config', '${texte(id)}', {\n    langue_site: document.documentElement.lang\n  });\n</script>\n`;
}

/** Ce que chaque marque {{…}} d'une page d'erreur devient pour ce site. */
export function marquesErreur(client, SITE) {
  return { mesure: mesureDe(client), nom: attribut(client.nom), domaine: SITE.domaine, apercu: apercuDe(client, SITE), ville: SITE.ville,
    fond: fondDeLaPorte(SITE), phrase: texte(SITE.phrase) };
}

/** Une page d'erreur remplie : chaque marque {{…}} de l'habillage prend sa valeur. */
export function remplir(habillage, marques) {
  let sortie = habillage;
  for (const [marque, valeur] of Object.entries(marques)) sortie = sortie.split(`{{${marque}}}`).join(valeur);
  return sortie;
}

/**
 * robots.txt : celui du gabarit pour le site principal d'un client qui hérite du gabarit (au domaine du site), sinon
 * celui de plan_du_site() de Python, au nom du client et du site.
 */
export function robotsDe(client, SITE) {
  if (SITE.localites === null && client.statique_herite === true) {
    return fs.readFileSync(path.join(MODELE, "robots.txt"), "utf8").split(ANCIEN).join(`https://${SITE.domaine}`).split(new URL(ANCIEN).host).join(SITE.domaine);
  }
  return `# ${client.nom} ${SITE.nom}, ${SITE.domaine}\n\nUser-agent: *\nDisallow: /__acces\n\nSitemap: https://${SITE.domaine}/sitemap.xml\n`;
}

/** Le taux de repli, celui que garde config/ : le rendu le prend quand D1 n'en a pas. */
export function tauxDeRepli() {
  return JSON.parse(fs.readFileSync(TAUX, "utf8"));
}

/**
 * Le texte de rendu/empreintes.mjs. Les chemins renommés sont écrits sans le « _ » qui suit un identifiant : la mise
 * en ligne Python, qui passe encore sur le dépôt jusqu'à la bascule, refuse un fichier qui cite un identifiant.
 */
export function texteEmpreintes(client, SITE) {
  const chemins = Object.entries(tableDesChemins()).map(([ancien, nouveau]) => {
    const [dossier, nom] = [ancien.slice(0, ancien.indexOf("/")), ancien.slice(ancien.indexOf("/") + 1)];
    const ids = [];
    let reste = nom;
    while (IDENTIFIANT.test(reste)) {
      ids.push(reste.slice(0, 24));
      reste = reste.slice(25);
    }
    return [dossier, ids, reste, nouveau];
  });
  const donnee = { empreintes: empreintesDe(client.cle), apercu: apercuDe(client, SITE), taux: tauxDeRepli() };
  return [
    `// Écrit par scripts/preparer-site.mjs pour le client ${client.cle}, site ${SITE.cle} : ne pas éditer à la main.`,
    "// Ce que le worker ajoute au SiteRendu (rendu/site-rendu.mjs) : les empreintes « ?v= » des feuilles et des scripts,",
    "// l'adresse versionnée de l'image d'aperçu, le taux de repli (quand D1 n'en a pas) et les chemins renommés à la mise",
    "// en ligne, ceux-ci sous la forme [dossier, identifiants, nom, nouveau chemin].",
    `const DONNEE = ${JSON.stringify(donnee, null, 2)};`,
    `const CHEMINS = ${JSON.stringify(chemins)};`,
    "export default {",
    "  ...DONNEE,",
    "  chemins: Object.fromEntries(CHEMINS.map(([dossier, ids, nom, nouveau]) => [`${dossier}/${ids.map((i) => i + \"_\").join(\"\")}${nom}`, nouveau])),",
    "};",
    "",
  ].join("\n");
}

// Les fichiers d'un dossier, chemins relatifs avec « / », triés comme Python trie les chaînes.
function fichiers(dossier) {
  if (!fs.existsSync(dossier)) return [];
  return fs.readdirSync(dossier, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
    .map((e) => path.relative(dossier, path.join(e.parentPath ?? e.path, e.name)).split(path.sep).join("/"))
    .sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
}

/** L'empreinte du code du rendu, comme empreinte_du_rendu() de la mise en ligne : rendu/, deploiement.mjs excepté. */
export function empreinteDuRendu(dossier) {
  const h = crypto.createHash("sha256");
  for (const r of fichiers(path.join(dossier, "rendu"))) {
    if (r === "deploiement.mjs") continue;
    h.update(Buffer.concat([Buffer.from(`rendu/${r}\0`, "utf8"), fs.readFileSync(path.join(dossier, "rendu", r)), Buffer.from("\0")]));
  }
  return h.digest("hex").slice(0, 12);
}

// Copie un dossier, fichier par fichier (clonés quand le disque le permet), ceux que garder() accepte.
function copier(source, cible, garder = () => true) {
  for (const r of fichiers(source)) {
    if (!garder(r)) continue;
    fs.mkdirSync(path.dirname(path.join(cible, r)), { recursive: true });
    fs.copyFileSync(path.join(source, r), path.join(cible, r), CLONE);
  }
}

// Les adresses que le worker sert sans fichier : celles de existe() de scripts/myproperties-mise-en-ligne.py.
const ROUTES = new Set(["gestion", "gestion/", "gestion/connexion", "gestion/deconnexion", "__acces", "api/demande"]);

/**
 * Les fichiers rangés dans R2 que les pages du dossier citent : ceux de la page du mot de passe (fondDeLaPorte), que
 * site.mjs nomme. La liste de R2 a quitté le dépôt avec les annonces (tâche 16, étape 9 : elle vit dans D1) ; les
 * pages du déploiement ne citent aucun autre fichier de R2.
 */
export function fichiersR2DuSite(SITE) {
  const b = SITE.bienvenue;
  const f = SITE.fond_porte;
  if (SITE.porte === true) {
    if (b && b.video) return [`videos/${b.video}`, `videos/${b.video_mobile}`, `images/${b.affiche}`];
    return typeof f === "string" && f ? [`images/${f}`] : [];
  }
  return f && typeof f === "object" && f.video ? [`videos/${f.video}`, `videos/${f.video_mobile}`] : [];
}

// Les fichiers R2 du site dont le dossier porte le site.mjs (scripts/site-config.mjs) ; aucun sans site.mjs.
function photosR2(dossier) {
  const fichier = path.join(dossier, "site.mjs");
  const site = fs.existsSync(fichier) && fs.readFileSync(fichier, "utf8").match(/export const SITE = (\{[\s\S]*?\n\});/);
  return new Set(site ? fichiersR2DuSite(JSON.parse(site[1])) : []);
}

// Le chemin, relatif au dossier, qu'une référence d'une page vise ; null pour une adresse externe ou sans fichier
// (cible() de la mise en ligne).
function cible(page, ref) {
  const r = String(ref).trim();
  if (!r || /^(https?:|\/\/|mailto:|tel:|#|data:|javascript:)/.test(r)) return null;
  let propre = r.split("#")[0].split("?")[0];
  try {
    propre = decodeURIComponent(propre);
  } catch {
    // Laissée telle quelle, comme unquote() de Python.
  }
  if (!propre) return null;
  if (propre.startsWith("/")) return propre.replace(/^\/+/, "");
  // normpath() de Python : sans « ./ » ni « / » final, « . » pour le dossier lui-même.
  return path.posix.normalize(path.posix.join(path.posix.dirname(page), propre)).replace(/\/+$/, "").replace(/^\.\//, "") || ".";
}

// existe() de la mise en ligne, et les pages que le worker fabrique depuis D1 (l'accueil, les fiches, le plan du
// site), qui ne sont plus des fichiers du déploiement.
function existe(dossier, c, r2) {
  const plein = path.join(dossier, c);
  const fichier = (f) => fs.existsSync(f) && fs.statSync(f).isFile();
  if (ROUTES.has(c) || r2.has(c) || fichier(plein) || fichier(`${plein}.html`) || fichier(path.join(plein, "index.html"))) return true;
  const adresse = c === "." || c === "" ? "/" : `/${c}`;
  return !!(routeDe(adresse) || routeDe(`${adresse}/`));
}

// Les valeurs d'attributs d'une page HTML telle que BeautifulSoup l'écrit (entre guillemets droits), décodées.
const decoder = (v) => v.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
function references(html) {
  const sortie = [];
  for (const [balise, nom, attributs] of html.matchAll(/<([a-zA-Z][a-zA-Z0-9]*)\b([^>]*)>/g).map((m) => [m[0], m[1].toLowerCase(), m[2]])) {
    void balise;
    for (const [, cle, valeur] of attributs.matchAll(/([a-zA-Z_:][-a-zA-Z0-9_:.]*)="([^"]*)"/g)) {
      const k = cle.toLowerCase();
      if (k === "srcset") for (const morceau of decoder(valeur).split(",")) sortie.push(morceau.trim().split(" ")[0]);
      else if ((k === "href" && ["a", "link"].includes(nom)) || (k === "src" && ["img", "script", "source"].includes(nom))) sortie.push(decoder(valeur));
    }
  }
  return sortie;
}

/** Les références brisées du dossier : href, src et srcset des pages HTML (hors gestion/ et rendu/), url() des CSS. */
export function liensBrises(dossier) {
  const r2 = photosR2(dossier);
  const fautes = [];
  for (const r of fichiers(dossier)) {
    const pageDuSite = r.endsWith(".html") && !r.startsWith("gestion/") && !r.startsWith("rendu/");
    if (!pageDuSite && !r.endsWith(".css")) continue;
    const t = fs.readFileSync(path.join(dossier, r), "utf8");
    const refs = r.endsWith(".css") ? [...t.matchAll(/url\(\s*['"]?([^'")]+)['"]?\s*\)/g)].map((m) => m[1]) : references(t);
    for (const ref of refs) {
      const c = cible(r, ref);
      if (c !== null && !existe(dossier, c, r2)) fautes.push(`${r} → ${ref} introuvable`);
    }
  }
  return fautes;
}

/** Les écarts du dossier préparé : [] s'il est bon. */
export function verifier(dossier) {
  const fautes = [];
  for (const interdit of ["index.html", "property", "cadenas", "en/index.html", "en/property"]) {
    if (fs.existsSync(path.join(dossier, interdit))) fautes.push(`${interdit} : une page d'annonce dans le déploiement`);
  }
  for (const r of fichiers(dossier)) {
    if (IDENTIFIANT.test(path.posix.basename(r))) fautes.push(`nom de fichier à identifiant : ${r}`);
    if (!TEXTES.test(r)) continue;
    const t = fs.readFileSync(path.join(dossier, r), "utf8");
    if (t.toLowerCase().includes(NOM)) fautes.push(`le mot du gabarit d'origine dans ${r}`);
    if (Object.values(PAGES_ERREUR).includes(r) && /\{\{\w+\}\}/.test(t)) fautes.push(`${r} : une marque non remplie`);
  }
  return fautes.concat(liensBrises(dossier));
}

/** Les dossiers que clients/<client>/statique/ peut donner : jamais le worker, le rendu, la gestion ni site.mjs. */
export const DOSSIERS_DU_STATIQUE = ["css", "js", "fonts", "images"];

/** Les fichiers de `dossier` (clients/<client>/statique/) hors de DOSSIERS_DU_STATIQUE : [] s'il n'y en a pas. */
export function cheminsRefusesDuStatique(dossier) {
  return fichiers(dossier).filter((r) => !DOSSIERS_DU_STATIQUE.includes(r.split("/")[0]) || !r.includes("/"));
}

/** Écrit dans `dossier` le rendu/empreintes.mjs du site `cleSite` du client `cleClient`, le même que preparer(). */
export function ecrireEmpreintes(cleClient, cleSite, dossier) {
  const client = lireClient(cleClient);
  const { SITE } = composer(client, cleSite);
  fs.mkdirSync(path.join(dossier, "rendu"), { recursive: true });
  fs.writeFileSync(path.join(dossier, "rendu", "empreintes.mjs"), texteEmpreintes(client, SITE));
}

/** Prépare dans `dossier` (absent ou vide) le déploiement du site `cleSite` du client `cleClient`. */
export function preparer(cleClient, cleSite, dossier) {
  const client = lireClient(cleClient);
  const { SITE } = composer(client, cleSite);
  if (fs.existsSync(dossier) && fs.readdirSync(dossier).length) throw new Error(`${dossier} n'est pas vide`);
  const statiqueDuClient = path.join(RACINE, "clients", cleClient, "statique");
  const refuses = cheminsRefusesDuStatique(statiqueDuClient);
  if (refuses.length) throw new Error(`clients/${cleClient}/statique/ : hors de ${DOSSIERS_DU_STATIQUE.join("/, ")}/ (${refuses.join(", ")})`);
  fs.mkdirSync(dossier, { recursive: true });

  // Le worker, le rendu, la gestion.
  fs.copyFileSync(path.join(MODELE, "_worker.js"), path.join(dossier, "_worker.js"), CLONE);
  copier(path.join(MODELE, "rendu"), path.join(dossier, "rendu"));
  // Ni le marqueur de la chaîne locale (.autonome) ni la note du registre (modules/LISEZMOI.md) ne partent.
  copier(path.join(MODELE, "gestion"), path.join(dossier, "gestion"),
    (r) => path.posix.basename(r) !== ".autonome" && !r.endsWith(".md") && (SITE.gestion === true || r.endsWith(".mjs")));

  // Les fichiers du gabarit déjà nettoyés, et l'image d'aperçu du site.
  for (const d of ["css", "js", "fonts", "images/charte"]) copier(path.join(STATIQUE, d), path.join(dossier, d));
  for (const nom of imagesGeneriques()) fs.copyFileSync(path.join(STATIQUE, "images", nom), path.join(dossier, "images", nom), CLONE);
  fs.mkdirSync(path.join(dossier, "images", "charte"), { recursive: true });
  fs.copyFileSync(sourceDeLApercu(client, SITE), path.join(dossier, "images", "charte", "apercu.jpg"), CLONE);

  // Les pages d'erreur et robots.txt.
  const marques = marquesErreur(client, SITE);
  for (const [nom, cible] of Object.entries(PAGES_ERREUR)) {
    const habillage = fs.readFileSync(path.join(HABILLAGE, `${nom}.mjs`), "utf8");
    const texteHabillage = JSON.parse(habillage.slice(habillage.indexOf("export default ") + 15, habillage.lastIndexOf(";")));
    fs.mkdirSync(path.dirname(path.join(dossier, cible)), { recursive: true });
    fs.writeFileSync(path.join(dossier, cible), remplir(texteHabillage, marques));
  }
  fs.writeFileSync(path.join(dossier, "robots.txt"), robotsDe(client, SITE));

  // Les images du gabarit pour un héritier, puis les fichiers du client par-dessus.
  if (client.statique_herite === true) copier(path.join(MODELE, "images"), path.join(dossier, "images"), (r) => !r.includes("/") && !IDENTIFIANT.test(r));
  copier(statiqueDuClient, dossier);

  // site.mjs, et pour un site qui a la gestion gestion/client.json et son index.html réduit aux modules allumés.
  ecrire(cleClient, cleSite, dossier);

  // Les chemins des fichiers renommés, partout hors de rendu/ (remplace_chemins de la mise en ligne).
  const table = tableDesChemins();
  for (const r of fichiers(dossier)) {
    if (r.startsWith("rendu/") || !TEXTES.test(r)) continue;
    const t = fs.readFileSync(path.join(dossier, r), "utf8");
    const neuf = remplaceChemins(t, table);
    if (neuf !== t) fs.writeFileSync(path.join(dossier, r), neuf);
  }

  // Ce que le worker ajoute au SiteRendu, puis l'empreinte du code du rendu, qui le compte.
  ecrireEmpreintes(cleClient, cleSite, dossier);
  fs.writeFileSync(path.join(dossier, "rendu", "deploiement.mjs"),
    "// Écrit par scripts/preparer-site.mjs : l'empreinte du code du rendu (rendu/, ce fichier excepté).\n"
    + `export const CODE_DU_RENDU = "${empreinteDuRendu(dossier)}";\n`);

  const fautes = verifier(dossier);
  if (fautes.length) throw new Error(`${cleClient}/${cleSite} : ${fautes.length} écart(s)\n  ${fautes.slice(0, 40).join("\n  ")}`);
  return dossier;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const empreintesSeules = args[0] === "--empreintes";
  const [cleClient, cleSite, dossier] = empreintesSeules ? args.slice(1) : args;
  if (!cleClient || !cleSite || !dossier) {
    console.error("usage : node scripts/preparer-site.mjs [--empreintes] <client> <site> <dossier>");
    process.exit(2);
  }
  if (empreintesSeules) {
    try {
      if (!fs.statSync(dossier).isDirectory()) throw new Error(`${dossier} n'est pas un dossier`);
      ecrireEmpreintes(cleClient, cleSite, dossier);
    } catch (e) {
      console.error(`preparer-site : ${e.message}`);
      process.exit(1);
    }
    console.log(`rendu/empreintes.mjs : ${cleClient}, site ${cleSite}`);
    process.exit(0);
  }
  try {
    preparer(cleClient, cleSite, dossier);
  } catch (e) {
    console.error(`preparer-site : ${e.message}`);
    process.exit(1);
  }
  console.log(`${cleClient}/${cleSite} : ${fichiers(dossier).length} fichiers dans ${dossier}, code du rendu ${empreinteDuRendu(dossier)}`);
}
