// La garde du rendu : le rendu JavaScript du worker doit être identique, à l'octet près,
// à ce que fabriquent les scripts Python, la référence jusqu'à la bascule.
//
// La référence est construite par scripts/oracle-sites.sh (les commandes exactes des trois
// workflows de déploiement), une seule fois par passage : la première comparaison la
// fabrique, les suivantes la réutilisent. ORACLE_DOSSIER donne un dossier déjà construit à
// réutiliser (rien n'est alors refabriqué) ; sans lui, un dossier temporaire sert, supprimé
// à la sortie. PYTHON choisit l'interpréteur (python3 du PATH par défaut, avec beautifulsoup4 4.15.0).
//
// Les tâches suivantes importent `comparer` et `dossierOracle` : importer ce fichier ne lance
// aucun cas, ceux-ci ne tournent que quand il est lancé tel quel.
//
// Usage : node tests/rendu-identique.test.mjs (ou npm run test:parite)

import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
export const SITES = ["geneve", "marbella", "dubai"];

/**
 * Arrête le test, code 1 et message clair, si l'interpréteur n'a pas beautifulsoup4 4.15.0 :
 * la référence Python en a besoin, et un test qui en dépend ne se saute jamais en silence.
 */
export function exigerBs4(python = process.env.PYTHON || "python3") {
  try {
    execFileSync(python, ["-c", "import bs4, sys; sys.exit(0 if bs4.__version__ == '4.15.0' else 'beautifulsoup4 ' + bs4.__version__ + ' au lieu de 4.15.0')"], { stdio: "pipe" });
  } catch (e) {
    const cause = String(e.stderr || e.message).trim().split("\n").pop();
    console.error(`${python} n'a pas beautifulsoup4 4.15.0 (${cause}).`);
    console.error(`Installez-le : ${python} -m pip install "beautifulsoup4==4.15.0", ou donnez un autre interpréteur par PYTHON.`);
    process.exit(1);
  }
}

let dossier = null;

// Le dossier de la référence, fabriqué à la première demande.
export function dossierOracle() {
  if (dossier) return dossier;
  if (process.env.ORACLE_DOSSIER) {
    dossier = path.resolve(process.env.ORACLE_DOSSIER);
    if (!SITES.every((s) => fs.existsSync(path.join(dossier, s, "index.html")))) {
      throw new Error(`ORACLE_DOSSIER (${dossier}) ne contient pas les trois sites : lancer bash scripts/oracle-sites.sh dessus`);
    }
    return dossier;
  }
  const temporaire = fs.mkdtempSync(path.join(os.tmpdir(), "oracle-sites-"));
  process.on("exit", () => fs.rmSync(temporaire, { recursive: true, force: true }));
  execFileSync("bash", [path.join(RACINE, "scripts", "oracle-sites.sh"), temporaire], { cwd: RACINE, stdio: ["ignore", "ignore", "inherit"] });
  dossier = temporaire;
  return dossier;
}

// Le taux gardé dans config/, tel que la référence l'a lu.
export function tauxOracle() {
  return JSON.parse(fs.readFileSync(path.join(dossierOracle(), "taux.json"), "utf8"));
}

// Compare le rendu d'une page à celle de la référence, à l'octet près, sans aucune normalisation.
// Au premier écart : le site, le chemin et les 200 caractères autour du premier octet différent.
export function comparer(site, chemin, rendu) {
  const fichier = path.join(dossierOracle(), site, chemin);
  if (!fs.existsSync(fichier)) {
    console.error(`  écart ${site} ${chemin} : la référence n'a pas cette page`);
    return false;
  }
  const attendu = fs.readFileSync(fichier);
  const obtenu = Buffer.isBuffer(rendu) ? rendu : Buffer.from(String(rendu), "utf8");
  if (attendu.equals(obtenu)) return true;
  let i = 0;
  const n = Math.min(attendu.length, obtenu.length);
  while (i < n && attendu[i] === obtenu[i]) i++;
  const autour = (b) => b.subarray(Math.max(0, i - 100), i + 100).toString("utf8").replace(/\n/g, "\\n");
  console.error(`  écart ${site} ${chemin} : premier octet différent à ${i} (référence ${attendu.length} octets, rendu ${obtenu.length})`);
  console.error(`    référence : ${autour(attendu)}`);
  console.error(`    rendu     : ${autour(obtenu)}`);
  return false;
}

// Le corps d'une fiche de la référence : de la fin de la balise <body…> jusqu'au premier <script qui suit le pied
// de page (les scripts que l'habillage ajoute à la fin du corps). null si la page n'a pas cette forme.
export function corpsDeFiche(page) {
  const body = page.search(/<body[\s>]/);
  if (body < 0) return null;
  const debut = page.indexOf(">", body) + 1;
  const pied = page.lastIndexOf("</footer>");
  if (pied < debut) return null;
  const fin = page.indexOf("<script", pied);
  return fin < 0 ? null : page.slice(debut, fin);
}

// Compare le corps rendu à celui de la page de la référence, à l'octet près, sans aucune normalisation, avec le
// même affichage du premier écart que comparer.
export function comparerCorps(site, chemin, rendu) {
  const fichier = path.join(dossierOracle(), site, chemin);
  if (!fs.existsSync(fichier)) {
    console.error(`  écart ${site} ${chemin} : la référence n'a pas cette page`);
    return false;
  }
  const extrait = corpsDeFiche(fs.readFileSync(fichier, "utf8"));
  if (extrait === null) {
    console.error(`  écart ${site} ${chemin} : pas de corps de fiche dans la référence`);
    return false;
  }
  const attendu = Buffer.from(extrait, "utf8");
  const obtenu = Buffer.from(String(rendu), "utf8");
  if (attendu.equals(obtenu)) return true;
  let i = 0;
  const n = Math.min(attendu.length, obtenu.length);
  while (i < n && attendu[i] === obtenu[i]) i++;
  const autour = (b) => b.subarray(Math.max(0, i - 100), i + 100).toString("utf8").replace(/\n/g, "\\n");
  console.error(`  écart ${site} ${chemin} (corps) : premier octet différent à ${i} (référence ${attendu.length} octets, rendu ${obtenu.length})`);
  console.error(`    référence : ${autour(attendu)}`);
  console.error(`    rendu     : ${autour(obtenu)}`);
  return false;
}

// Ce que scripts/myproperties-site-marbella.py dit de chaque site : DESTINATIONS et VILLE_LOGO, lus dans le
// script même (ast, sans l'exécuter), pour que la garde ne garde pas sa propre copie des réglages.
export function reglagesPython() {
  const code = [
    "import ast, json, sys",
    "arbre = ast.parse(open(sys.argv[1], encoding='utf-8').read())",
    "sortie = {}",
    "for n in arbre.body:",
    "    if isinstance(n, ast.Assign) and len(n.targets) == 1 and getattr(n.targets[0], 'id', None) in ('DESTINATIONS', 'VILLE_LOGO'):",
    "        sortie[n.targets[0].id] = ast.literal_eval(n.value)",
    "print(json.dumps(sortie, ensure_ascii=False))",
  ].join("\n");
  const script = path.join(RACINE, "scripts", "myproperties-site-marbella.py");
  return JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-c", code, script], { encoding: "utf8" }));
}

// ── Ce que le rendu reçoit de chaque site (tâche 7) ───────────────
//
// Le SiteRendu de chaque site, construit comme le fait scripts/myproperties-site-marbella.py : DESTINATIONS et
// VILLE_LOGO (lus dans le script), les quartiers de config/, le taux de la référence, les empreintes « ?v= » lues dans
// les pages de la référence, l'empreinte de l'image d'aperçu (apercu()), la table des fichiers renommés à la mise en
// ligne (renomme_fichiers() de scripts/myproperties-mise-en-ligne.py) et le nom anglais des communes (les facettes,
// comme paires_generees() de scripts/myproperties-anglais.py). La tâche 11 tirera ces réglages de client.json.

export const DESTINATION = { geneve: "suisse", marbella: "marbella", dubai: "dubai" };
export const NOM_CLIENT = "Four Seasons Properties";
// Ce qu'apercu() et ACCES.copie_photo() rangent sous images/charte/ avant que la mise en ligne n'y range les
// fichiers du gabarit (deux noms qu'un fichier renommé ne peut donc pas prendre).
const CHARTE_AVANT = ["apercu.jpg", "acces-geneve.jpg"];

export function objetsDonnee() {
  return JSON.parse(fs.readFileSync(path.join(RACINE, "config", "myproperties-objets.json"), "utf8"));
}

/** Les annonces de la colonne site de D1 (siteDe de gestion/acces.mjs) : celles que le site reçoit. */
export function annoncesDuSite(site, annonces) {
  const destination = DESTINATION[site];
  return annonces.filter((a) => (["marbella", "dubai"].includes(a.localite_slug) ? a.localite_slug : "suisse") === destination);
}

/** La table de renomme_fichiers() : « images/<identifiant>_x » → « images/charte/x », « fonts/<identifiant>_x » → « fonts/x ». */
export function tableDesChemins(modele = path.join(RACINE, "templates", "myproperties")) {
  const table = {};
  const identifiant = /^[0-9a-f]{24}_/;
  for (const [base, cible] of [["images", "images/charte"], ["fonts", "fonts"]]) {
    const dossierBase = path.join(modele, base);
    if (!fs.existsSync(dossierBase)) continue;
    const presents = new Set(base === "images" ? CHARTE_AVANT : fs.readdirSync(dossierBase).filter((n) => !identifiant.test(n)));
    const pris = new Set(Object.values(table));
    for (const nom of fs.readdirSync(dossierBase).sort()) {
      if (!identifiant.test(nom)) continue;
      let propre = nom;
      while (identifiant.test(propre)) propre = propre.slice(25);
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

// Les empreintes « ?v= » des feuilles et scripts d'un site, lues dans ses pages de la référence ; deux empreintes
// pour un même fichier sont une erreur.
function empreintesDe(base) {
  const empreintes = {};
  const fiche = fs.readdirSync(path.join(base, "property")).find((f) => f.endsWith(".html"));
  for (const chemin of ["index.html", "en/index.html", `property/${fiche}`, `en/property/${fiche}`]) {
    const page = fs.readFileSync(path.join(base, chemin), "utf8");
    for (const [, fichier, empreinte] of page.matchAll(/"(\/(?:css|js)\/[^"?]+)\?v=([0-9a-f]+)"/g)) {
      if (empreintes[fichier] && empreintes[fichier] !== empreinte) throw new Error(`${base} : deux empreintes pour ${fichier}`);
      empreintes[fichier] = empreinte;
    }
  }
  return empreintes;
}

// Le titre de l'accueil que garde le site principal (son titre vaut None dans DESTINATIONS) : celui du gabarit.
function titreDuGabarit(langue) {
  const page = fs.readFileSync(path.join(RACINE, "templates", "myproperties", langue === "en" ? "en/index.html" : "index.html"), "utf8");
  return /<title>([^<]*)<\/title>/.exec(page)[1].replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

// Les feuilles et scripts que versionne() de scripts/myproperties-site-marbella.py marque de leur empreinte.
export const FICHIERS_VERSIONNES = ["/css/myproperties-marbella.css", "/css/myproperties-marbella-fiche.css", "/js/myproperties-marbella.js",
  "/js/motion.js", "/js/myproperties-motion.js", "/js/myproperties-haut.js", "/js/myproperties-devise.js", "/js/myproperties-session.js",
  "/js/myproperties-photos.js", "/js/myproperties-grille.js", "/js/myproperties-cadenas.js"];

/** Les empreintes que versionne() calcule sur le gabarit : les dix premiers signes du SHA-256 de chaque fichier. */
export function empreintesDuModele() {
  const modele = path.join(RACINE, "templates", "myproperties");
  return Object.fromEntries(FICHIERS_VERSIONNES.filter((f) => fs.existsSync(path.join(modele, f)))
    .map((f) => [f, crypto.createHash("sha256").update(fs.readFileSync(path.join(modele, f))).digest("hex").slice(0, 10)]));
}

/** Le SiteRendu d'un site, son taux et ses empreintes donnés (ceux de la référence, ou ceux du gabarit et de config/). */
export function siteRendu(site, { taux, empreintes }, reglages = reglagesPython()) {
  const { DESTINATIONS, VILLE_LOGO } = reglages;
  const objets = objetsDonnee();
  const destination = DESTINATION[site];
  const r = DESTINATIONS[destination];
  const principal = Boolean(r.principal);
  const apercu = crypto.createHash("sha1").update(fs.readFileSync(path.join(RACINE, "templates", "myproperties", "images", r.apercu))).digest("hex").slice(0, 8);
  return {
    cle: site,
    domaine: r.domaine,
    devise: r.devise,
    localites: principal ? null : [destination],
    lieu: principal ? "commune" : "quartier",
    chiffres: r.chiffres,
    accroche: r.accroche,
    carte_quartier: !principal,
    titre: r.titre || { fr: titreDuGabarit("fr"), en: titreDuGabarit("en") },
    h1: r.h1,
    phrase: r.phrase,
    bienvenue: r.bienvenue || null,
    logo: `/images/charte/logo-dark-mode-${VILLE_LOGO[destination]}.svg`,
    ville: VILLE_LOGO[destination],
    taux,
    quartiers: principal ? {} : JSON.parse(fs.readFileSync(path.join(RACINE, "config", `myproperties-${destination}-quartiers.json`), "utf8")).quartiers,
    nomClient: NOM_CLIENT,
    communes: Object.fromEntries((objets.facettes || []).map((f) => [f.nom, (f.en && f.en.nom) || f.nom])),
    empreintes,
    apercu: `/images/charte/apercu.jpg?v=${apercu}`,
    chemins: tableDesChemins(),
  };
}

let sites = null;

/** Le SiteRendu de chaque site, le taux et les empreintes lus dans la référence : { geneve, marbella, dubai }. */
export function sitesRendu() {
  if (sites) return sites;
  const reglages = reglagesPython();
  const taux = tauxOracle();
  sites = Object.fromEntries(SITES.map((site) => [site, siteRendu(site, { taux, empreintes: empreintesDe(path.join(dossierOracle(), site)) }, reglages)]));
  return sites;
}

// Les pages HTML sous sousDossier (tout le site par défaut), chemins relatifs à la racine du site.
function pages(racine, sousDossier = "") {
  const sortie = [];
  const lire = (rel) => {
    for (const e of fs.readdirSync(path.join(racine, rel), { withFileTypes: true })) {
      const r = path.posix.join(rel, e.name);
      if (e.isDirectory()) lire(r);
      else if (e.name.endsWith(".html")) sortie.push(r);
    }
  };
  lire(sousDossier);
  return sortie;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  let reussis = 0;
  const echecs = [];
  const cas = (nom, ok) => { if (ok) reussis++; else echecs.push(nom); };

  exigerBs4();
  const racine = dossierOracle();
  for (const site of SITES) {
    const base = path.join(racine, site);
    const fiches = (langue) => {
      const d = path.join(base, langue === "en" ? "en/property" : "property");
      return fs.existsSync(d) ? fs.readdirSync(d).filter((f) => f.endsWith(".html")).sort() : [];
    };
    const fr = fiches("fr");
    const en = fiches("en");
    console.log(`${site} : ${pages(base).filter((p) => !p.startsWith("en/")).length} pages en français, ${pages(base, "en").length} en anglais, ${fr.length} fiches en français, ${en.length} en anglais`);
    cas(`${site} : index.html`, fs.existsSync(path.join(base, "index.html")));
    cas(`${site} : en/index.html`, fs.existsSync(path.join(base, "en", "index.html")));
    cas(`${site} : au moins une fiche`, fr.length > 0);
    cas(`${site} : autant de fiches en français qu'en anglais, aux mêmes noms`, fr.length === en.length && fr.every((f, i) => f === en[i]));
  }
  cas("taux.json : la date, l'EUR et l'AED", (() => { const t = tauxOracle(); return typeof t.date === "string" && t.EUR > 0 && t.AED > 0; })());

  // La fiche de Marbella par bien de Marbella dans la donnée, celle de Dubaï par bien de Dubaï.
  const objets = JSON.parse(fs.readFileSync(path.join(RACINE, "config", "myproperties-objets.json"), "utf8"));
  const compte = (prefixe) => objets.annonces.filter((a) => String(a.slug || "").startsWith(prefixe)).length;
  const nbFiches = (site) => fs.readdirSync(path.join(racine, site, "property")).filter((f) => f.endsWith(".html")).length;
  cas("marbella : une fiche par bien de Marbella", nbFiches("marbella") === compte("marbella-"));
  cas("dubai : une fiche par bien de Dubaï", nbFiches("dubai") === compte("dubai-"));

  // comparer lui-même : une page identique passe, un octet de plus échoue.
  const accueil = fs.readFileSync(path.join(racine, "geneve", "index.html"));
  const bruit = console.error; console.error = () => {};
  const identique = comparer("geneve", "index.html", accueil.toString("utf8"));
  const different = comparer("geneve", "index.html", accueil.toString("utf8") + " ");
  const absente = comparer("geneve", "nexiste-pas.html", "");
  console.error = bruit;
  cas("comparer : identique, rendu en chaîne", identique === true);
  cas("comparer : un espace de plus est un écart", different === false);
  cas("comparer : une page absente de la référence est un écart", absente === false);

  // La fiche d'un bien (tâche 5) : pour chaque site, chaque fiche, dans les deux langues, le corps de la page de la
  // référence est celui que rend corps(). Les options se construisent comme main() et fiche() de
  // scripts/myproperties-site-marbella.py les passent à scripts/myproperties_marbella_fiche.py ; le logo est celui
  // que logos_de_ville() puis scripts/myproperties-mise-en-ligne.py laissent dans la page servie.
  const { corps } = await import("../templates/myproperties/rendu/fiche.mjs");
  const { DESTINATIONS, VILLE_LOGO } = reglagesPython();
  const DESTINATION = { geneve: "suisse", marbella: "marbella", dubai: "dubai" };
  const langues = (cheminFr, langue) => langue === "fr"
    ? `<span aria-current="true">FR</span><a href="/en${cheminFr}" hreflang="en" lang="en">EN</a>`
    : `<a href="${cheminFr}" hreflang="fr" lang="fr">FR</a><span aria-current="true">EN</span>`;
  for (const site of SITES) {
    const destination = DESTINATION[site];
    const reglages = DESTINATIONS[destination];
    const principal = Boolean(reglages.principal);
    const quartiers = principal ? {} : JSON.parse(fs.readFileSync(path.join(RACINE, "config", `myproperties-${destination}-quartiers.json`), "utf8")).quartiers;
    const biens = objets.annonces.filter((a) => (a.photos || []).length > 0 && (principal
      ? !["marbella", "dubai"].includes(a.localite_slug)
      : a.localite_slug === destination && !a.prive));
    const lieu = (a) => principal ? a.localite : ((a.details.find(([k, v]) => k === "Quartier" && v) || [])[1] || a.localite);
    for (const langue of ["fr", "en"]) {
      const dossierFiches = path.join(racine, site, langue === "en" ? "en/property" : "property");
      const fichiers = fs.readdirSync(dossierFiches).filter((f) => f.endsWith(".html")).sort();
      cas(`${site} ${langue} : une fiche par bien du site`,
        JSON.stringify(fichiers) === JSON.stringify(biens.map((a) => `${a.slug}.html`).sort()));
      let egales = 0;
      for (const a of biens) {
        const chemin = `${langue === "en" ? "en/" : ""}property/${a.slug}.html`;
        const rendu = corps(a, langue, {
          quartiers,
          autreLangue: langues(`/property/${a.slug}`, langue),
          accroche: reglages.accroche,
          lieu: lieu(a),
          domaine: reglages.domaine,
          logo: `/images/charte/logo-dark-mode-${VILLE_LOGO[destination]}.svg`,
        });
        if (comparerCorps(site, chemin, rendu)) egales++;
      }
      console.log(`${site} ${langue} : ${egales} fiches identiques sur ${biens.length}`);
      cas(`${site} ${langue} : le corps de chaque fiche, à l'octet près`, egales === biens.length && biens.length > 0);
    }
  }

  // Les cas piégés que la donnée n'a pas (&, <, ", ', ’, </script>, <!--, blancs seuls, Mapbox, plans, vidéo,
  // plus de six photos) : le même bien passé à Python puis à BeautifulSoup comme le font fiche() et
  // scripts/myproperties-mise-en-ligne.py (deux lectures), contre corps().
  const LOGO = "/images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg";
  const QUARTIERS = { [`Q "1" & <l’été>`]: { lat: 36.4966, lon: -4.959, precision: "zone" }, "Sierra 'Blanca'": { lat: 36.5134, lon: -4.9065, precision: "quartier" } };
  const PIEGE = {
    slug: "piege",
    titre: `A & B "C" <d> l’été, un titre assez long pour fm-long`,
    prix: `EUR 1’000 & "plus"`,
    reference: `R"1'`,
    adresse: "Adresse, Ville",
    categorie: "Maison de ville",
    accroche: `<em>accroche</em> & "x"`,
    description: [`Un & deux < trois > "quatre" 'cinq' l’été\r\nfin`, "  ", ["titre", `T & <t>`], ["liste", [" ", "a < b", `"c"`]], `</script><!-- x`],
    details: [["Chambres", " 5 "], ["Salles de bains", "—"], ["Surface habitable", "1’200 m² (12’916 pi²)"], ["Surface du terrain", "2 000 m²"],
      ["Parkings", "3"], ["Exposition", "sud-OUEST"], ["Impôt foncier (IBI)", "1 & 2"], ["Charges de copropriété", "–"], ["Quartier", `Q "1" & <l’été>`]],
    photos: [
      ["piege-01.jpg", `</script><b>`], ["piege-02.jpg", `<!-- <script> -->`], ["piege-03.jpg", `"x" & 'y'`], ["piege-04.jpg", "4"],
      ["piege-05.jpg", "5"], ["piege-06.jpg", "6"], ["piege-07.jpg", "7"], ["piege-plan-1.jpg", "Piège, plan : rez & <jardin>"], ["piege-plan-2.jpg", "sans deux-points"],
    ],
    videos: [["https://exemple.test/v.mp4", ""], ["piege&v.mp4", ""]],
    en: { titre: "", details: ["", "", "", "", "", "", "", "", ""], photos: ["", `EN "deux"`] },
  };
  const variantes = [
    { nom: "Marbella, avec Mapbox", annonce: PIEGE, langue: "fr", options: { accroche: true, lieu: null, mapbox: "pk.ab-c_d.e" } },
    { nom: "en anglais, sans Mapbox", annonce: PIEGE, langue: "en", options: { accroche: true, lieu: null, mapbox: null } },
    { nom: "lieu imposé, sans accroche", annonce: PIEGE, langue: "fr", options: { accroche: false, lieu: "Sierra 'Blanca'", mapbox: null } },
    { nom: "une photo, une vidéo, un plan", annonce: { ...PIEGE, photos: [["piege-01.jpg", ""], ["piege-plan-1.jpg", "plan : haut"]], description: ["seul"] }, langue: "en", options: { accroche: true, lieu: "Ailleurs", mapbox: null } },
  ];
  const python = [
    "import importlib.util, json, sys",
    "from bs4 import BeautifulSoup",
    "spec = importlib.util.spec_from_file_location('fiche', sys.argv[1])",
    "FICHE = importlib.util.module_from_spec(spec); spec.loader.exec_module(FICHE)",
    "sorties = []",
    "for v in json.load(sys.stdin):",
    "    o = v['options']",
    "    c = FICHE.corps(v['annonce'], v['langue'], v['quartiers'], v['autre'], accroche=o['accroche'], lieu=o['lieu'], mapbox=o['mapbox']).replace('{DOMAINE}', v['domaine'])",
    "    soup = BeautifulSoup('<html><head></head><body></body></html>', 'html.parser')",
    "    soup.body.append(BeautifulSoup(c, 'html.parser'))",
    "    page = str(BeautifulSoup(str(soup), 'html.parser'))",
    "    sorties.append(page[page.index('<body>') + 6:page.rindex('</body>')])",
    "print(json.dumps(sorties, ensure_ascii=False))",
  ].join("\n");
  const autre = langues("/property/piege", "fr");
  const attendus = JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-c", python, path.join(RACINE, "scripts", "myproperties_marbella_fiche.py")], {
    encoding: "utf8",
    input: JSON.stringify(variantes.map((v) => ({ ...v, quartiers: QUARTIERS, autre, domaine: "exemple.test" }))),
  }));
  variantes.forEach((v, i) => {
    const rendu = corps(v.annonce, v.langue, { ...v.options, quartiers: QUARTIERS, autreLangue: autre, domaine: "exemple.test", logo: LOGO });
    let j = 0;
    while (j < rendu.length && rendu[j] === attendus[i][j]) j++;
    if (rendu !== attendus[i]) {
      console.error(`  écart cas piégé « ${v.nom} » au caractère ${j}`);
      console.error(`    Python : ${attendus[i].slice(Math.max(0, j - 100), j + 100).replace(/\n/g, "\\n")}`);
      console.error(`    rendu  : ${rendu.slice(Math.max(0, j - 100), j + 100).replace(/\n/g, "\\n")}`);
    }
    cas(`cas piégé « ${v.nom} » : identique à Python et BeautifulSoup`, rendu === attendus[i]);
  });

  // Les cartes de l'accueil (tâche 6) : pour chaque site et chaque langue, chaque <a class="mb-carte"…</a> de la
  // référence, dans l'ordre, est celle que rend carte() depuis le résumé de l'annonce (resumeDe, ce que lira le
  // worker), rangé par parPrix comme accueil() de scripts/myproperties-site-marbella.py.
  const { carte, parPrix, rangsRecents } = await import("../templates/myproperties/rendu/carte.mjs");
  const { resumeDe } = await import("../templates/myproperties/gestion/annonces-d1.mjs");
  const recents = rangsRecents(objets.annonces, objets.masquees || []);
  const cartesDe = (page) => page.match(/<a class="mb-carte"[^]*?<\/a>/g) || [];
  for (const site of SITES) {
    const destination = DESTINATION[site];
    const reglages = DESTINATIONS[destination];
    const principal = Boolean(reglages.principal);
    const description = { lieu: principal ? "commune" : "quartier", chiffres: reglages.chiffres };
    const grille = objets.annonces
      .filter((a) => (a.photos || []).length > 0 && (principal ? !["marbella", "dubai"].includes(a.localite_slug) : a.localite_slug === destination && !a.prive))
      .filter((a) => !a.prive)
      .map((a) => ({ ...resumeDe(a), _recent: recents.get(a.slug) }));
    for (const langue of ["fr", "en"]) {
      const chemin = langue === "en" ? "en/index.html" : "index.html";
      const attendues = cartesDe(fs.readFileSync(path.join(racine, site, chemin), "utf8"));
      const rendues = parPrix(grille).map(([rang, a], place) => carte(a, langue, description, rang, place));
      let egales = 0;
      let ecart = null;
      for (let i = 0; i < Math.max(attendues.length, rendues.length); i++) {
        if (attendues[i] === rendues[i]) egales++;
        else if (ecart === null) ecart = i;
      }
      if (ecart !== null) {
        const a = attendues[ecart] || "";
        const r = rendues[ecart] || "";
        let j = 0;
        while (j < a.length && a[j] === r[j]) j++;
        console.error(`  écart ${site} ${chemin} : carte ${ecart + 1}, caractère ${j}`);
        console.error(`    référence : ${a.slice(Math.max(0, j - 100), j + 100).replace(/\n/g, "\\n")}`);
        console.error(`    rendu     : ${r.slice(Math.max(0, j - 100), j + 100).replace(/\n/g, "\\n")}`);
      }
      console.log(`${site} ${langue} : ${egales} cartes identiques sur ${attendues.length} (rendues : ${rendues.length})`);
      cas(`${site} ${langue} : chaque carte de l'accueil, dans l'ordre, à l'octet près`,
        egales === attendues.length && attendues.length === rendues.length && attendues.length > 0);
    }
  }

  // Les cartes piégées que la donnée n'a pas (&, <, ", ', ’ dans le titre, le prix, le lieu, l'image ; chiffres pris
  // aux chiffres clés ; traduction ; titre long) : carte() de Python, passée deux fois par BeautifulSoup comme le font
  // accueil() puis scripts/myproperties-mise-en-ligne.py, contre carte().
  const CARTE_PIEGE = {
    slug: "piege-carte", titre: `A & B "C" <d> l’été 'x', un titre assez long`, prix: `EUR 1’250’000 & "plus"`, transaction: "vente",
    categorie_slug: "villas", localite: `Commune <&> "c"`, carte: `piege "1" & 'x'.jpg`, photos: [["piege-01.jpg", "a"], ["piege-02.jpg", "b"]],
    details: [["Chambres", "4 chambres et un bureau"], ["Salles de bains", "—"], ["Surface habitable", "1’046 m² (11’259 pi²)"],
      ["Surface de la parcelle", "2 000 m²"], ["Quartier", `Q <1> & "2"`]],
    cles: ["900 m²", "5", "3", "2 places"], ajoutee: "2026-12-01", _recent: 7,
    en: { titre: "Short & <sweet>", prix: "EUR 1,250,000", details: ["4", "", "", ""], cles: ["", "", "", ""] },
  };
  const { carte: _image, ...sansImage } = CARTE_PIEGE;
  const CARTE_CLES = { ...sansImage, slug: "piege-cles", prix: "Prix sur demande", transaction: "location",
    details: [["Chambres", ""], ["Quartier", ""]], en: { titre: "" } };
  const cartesPiegees = [
    { destination: "marbella", annonce: CARTE_PIEGE, langue: "fr", rang: 3, place: 0 },
    { destination: "marbella", annonce: CARTE_PIEGE, langue: "en", rang: 3, place: 2 },
    { destination: "dubai", annonce: CARTE_CLES, langue: "fr", rang: 0, place: 4 },
    { destination: "dubai", annonce: CARTE_CLES, langue: "en", rang: 1, place: 9 },
    { destination: "suisse", annonce: CARTE_PIEGE, langue: "fr", rang: 12, place: 1 },
    { destination: "suisse", annonce: CARTE_CLES, langue: "en", rang: 0, place: 3 },
  ];
  const pythonCartes = [
    "import importlib.util, json, sys, tempfile",
    "from bs4 import BeautifulSoup",
    "sorties = []",
    "for v in json.load(sys.stdin):",
    "    sys.argv = [sys.argv[0], tempfile.gettempdir(), '--destination', v['destination'], '--hors-ligne']",
    "    spec = importlib.util.spec_from_file_location('site_' + v['destination'], SCRIPT)",
    "    SITE = importlib.util.module_from_spec(spec); spec.loader.exec_module(SITE)",
    "    soup = BeautifulSoup('<html><head></head><body></body></html>', 'html.parser')",
    "    soup.body.append(BeautifulSoup(SITE.carte(v['annonce'], v['langue'], v['rang'], v['place']), 'html.parser'))",
    "    page = str(BeautifulSoup(str(soup), 'html.parser'))",
    "    sorties.append(page[page.index('<a class=\"mb-carte\"'):page.rindex('</a>') + 4])",
    "print(json.dumps(sorties, ensure_ascii=False))",
  ].join("\n");
  const attenduesPiegees = JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-c", `SCRIPT = ${JSON.stringify(path.join(RACINE, "scripts", "myproperties-site-marbella.py"))}\n${pythonCartes}`], {
    encoding: "utf8", cwd: RACINE, env: { ...process.env, MAPBOX_TOKEN: "" }, input: JSON.stringify(cartesPiegees),
  }));
  cartesPiegees.forEach((v, i) => {
    const reglages = DESTINATIONS[v.destination];
    const description = { lieu: reglages.principal ? "commune" : "quartier", chiffres: reglages.chiffres };
    const rendu = carte(resumeDe(v.annonce), v.langue, description, v.rang, v.place);
    let j = 0;
    while (j < rendu.length && rendu[j] === attenduesPiegees[i][j]) j++;
    if (rendu !== attenduesPiegees[i]) {
      console.error(`  écart carte piégée ${i + 1} au caractère ${j}`);
      console.error(`    Python : ${attenduesPiegees[i].slice(Math.max(0, j - 100), j + 100).replace(/\n/g, "\\n")}`);
      console.error(`    rendu  : ${rendu.slice(Math.max(0, j - 100), j + 100).replace(/\n/g, "\\n")}`);
    }
    cas(`carte piégée ${i + 1} (${v.destination} ${v.langue}) : identique à Python et BeautifulSoup`, rendu === attenduesPiegees[i]);
  });

  // La page entière (tâche 7) : pour chaque site et chaque langue, l'accueil et chaque fiche de la référence sont,
  // à l'octet près, ceux que rendent pageAccueil et pageFiche depuis les habillages de templates/myproperties/rendu/
  // habillage/ et le SiteRendu du site (empreintes « ?v= » comprises).
  const { pageFiche, pageAccueil } = await import("../templates/myproperties/rendu/page.mjs");
  const { biensDuSite } = await import("../templates/myproperties/rendu/tete.mjs");
  const HABILLAGES = path.join(RACINE, "templates", "myproperties", "rendu", "habillage");
  const habillages = {};
  for (const nom of ["fiche.fr", "fiche.en", "accueil.fr", "accueil.en"]) habillages[`${nom}.html`] = (await import(path.join(HABILLAGES, `${nom}.mjs`))).default;
  const habillage = (nom) => habillages[nom];
  const rendus = sitesRendu();
  for (const site of SITES) {
    const sr = rendus[site];
    const biens = biensDuSite(annoncesDuSite(site, objets.annonces), sr);
    for (const langue of ["fr", "en"]) {
      const prefixe = langue === "en" ? "en/" : "";
      const grille = biens.map((a) => ({ ...resumeDe(a), _recent: recents.get(a.slug) }));
      const accueilIdentique = comparer(site, `${prefixe}index.html`, pageAccueil(habillage(`accueil.${langue}.html`), grille, langue, sr));
      cas(`${site} ${langue} : l'accueil entier, à l'octet près`, accueilIdentique);
      const H = habillage(`fiche.${langue}.html`);
      let egales = 0;
      for (const a of biens) {
        if (comparer(site, `${prefixe}property/${a.slug}.html`, pageFiche(H, a, langue, sr))) egales++;
      }
      console.log(`${site} ${langue} : accueil ${accueilIdentique ? "identique" : "DIFFÉRENT"}, ${egales} fiches entières identiques sur ${biens.length}`);
      cas(`${site} ${langue} : chaque fiche entière, à l'octet près`, egales === biens.length && biens.length > 0);
      // La liste vient de biensDuSite : elle doit être exactement celle des fiches de la référence, ni plus ni moins.
      const fichiersRef = fs.readdirSync(path.join(racine, site, prefixe, "property")).filter((f) => f.endsWith(".html")).sort();
      cas(`${site} ${langue} : biensDuSite rend exactement les fiches de la référence`,
        JSON.stringify(biens.map((a) => `${a.slug}.html`).sort()) === JSON.stringify(fichiersRef));
    }
  }

  // La table des fichiers renommés (tableDesChemins) : chaque fichier renommé est, dans la référence, à son nouveau
  // chemin, avec les mêmes octets, et l'ancien n'y est plus.
  const chemins = tableDesChemins();
  const modele = path.join(RACINE, "templates", "myproperties");
  const tableJuste = Object.entries(chemins).every(([ancien, nouveau]) => SITES.every((s) => {
    const ici = path.join(racine, s, nouveau);
    return fs.existsSync(ici) && !fs.existsSync(path.join(racine, s, ancien)) && fs.readFileSync(ici).equals(fs.readFileSync(path.join(modele, ancien)));
  }));
  cas(`la table des fichiers renommés (${Object.keys(chemins).length}) : chacun à son nouveau chemin dans la référence`, tableJuste && Object.keys(chemins).length > 0);
  // Les empreintes lues dans la référence sont celles que versionne() calcule sur le gabarit, et chaque fichier
  // versionné du gabarit paraît dans au moins un site.
  const duModele = empreintesDuModele();
  const lues = SITES.flatMap((s) => Object.entries(rendus[s].empreintes));
  cas("les empreintes « ?v= » de la référence sont celles du gabarit",
    lues.every(([f, e]) => duModele[f] === e) && Object.keys(duModele).every((f) => lues.some(([g]) => g === f)));

  // Le plan du site, le manifeste des accès et les cartes masquées (tâche 8) : pour chaque site, sitemap.xml,
  // cadenas/biens.json et cadenas/cartes.json de la référence sont, à l'octet près, ceux que rendent planDuSite,
  // manifeste et cartesCachees depuis les résumés (resumeDe) des annonces et des biens masqués du site, sérialisés
  // comme Python (jsonPython).
  const { planDuSite, manifeste, cartesCachees, texteCartesCachees, jsonPython } = await import("../templates/myproperties/rendu/page.mjs");
  for (const site of SITES) {
    const sr = rendus[site];
    const resumes = annoncesDuSite(site, objets.annonces).map(resumeDe);
    const masquees = annoncesDuSite(site, objets.masquees || []).map((a) => ({ ...resumeDe(a), _recent: recents.get(a.slug) }));
    cas(`${site} : sitemap.xml, à l'octet près`, comparer(site, "sitemap.xml", planDuSite(resumes, sr)));
    cas(`${site} : cadenas/biens.json, à l'octet près`, comparer(site, "cadenas/biens.json", jsonPython(manifeste(resumes, masquees), true)));
    const cachees = cartesCachees(masquees, sr);
    cas(`${site} : cadenas/cartes.json, à l'octet près`, comparer(site, "cadenas/cartes.json", texteCartesCachees(masquees, sr)));
    console.log(`${site} : plan du site, manifeste et ${Object.keys(cachees.fr).length} cartes masquées comparés`);
  }

  // Les cas piégés que la donnée n'a pas : biens_par_photo() et cartes_cachees() de Python sur une donnée faite pour
  // eux (objets() remplacée, &, <, ", ', ’ dans les textes et les noms, liens et chemins parmi les vidéos et les
  // documents, une vidéo partagée, un nom vide, des noms hors du plan de base pour le tri, mandat confidentiel,
  // archivé, sans photo, bien d'un autre site), contre manifeste et cartesCachees.
  const PIEGE_MASQUE = {
    slug: "piege-masque", titre: `Masqué & <caché> "c" l’été 'x', un titre bien trop long`, prix: `CHF 2’000’000 & "plus"`, transaction: "vente",
    categorie_slug: "villas", localite: "Cologny", localite_slug: "cologny", carte: `masque "1" & 'x'.jpg`,
    photos: [["masque-01.jpg", "a"], ["masque-02.jpg", "b"], ["masque-01.jpg", "c"]],
    details: [["Chambres", "4 chambres et un bureau"], ["Surface habitable", "1’046 m²"], ["Quartier", `Q <1> & "2"`]],
    cles: ["900 m²", "5", "3", "2 places"], ajoutee: "2026-12-01", _recent: 3,
    videos: [["partagee.mp4", ""], ["https://exemple.test/v.mp4", ""], ["a/b.mp4", ""], ["", ""]],
    documents: [["piege-masque-plan-abcd.pdf", "Plan"], ["http://exemple.test/d.pdf", ""]],
    en: { titre: "Hidden & <secret>", prix: "CHF 2,000,000", details: ["4", "", ""], cles: ["", "", "", ""] },
  };
  const PIEGE_MASQUE_2 = { ...PIEGE_MASQUE, slug: "piege-masque-2", carte: undefined, photos: [["\u{1D49C}.jpg", ""], ["ﬀ.jpg", ""], ["été.jpg", ""]],
    transaction: "location", prix: "Prix sur demande", details: [["Quartier", ""]], videos: [], documents: [], en: { titre: "" }, _recent: 0 };
  delete PIEGE_MASQUE_2.carte;
  const PIEGE_ANNONCE = { ...PIEGE_MASQUE, slug: "piege-annonce", carte: undefined, photos: [["annonce-01.jpg", ""], ["masque-01.jpg", ""]],
    videos: [["partagee.mp4", ""], ["annonce.mp4", ""]], documents: [["piege-annonce-x-0001.pdf", ""], ["a/b.pdf", ""]] };
  delete PIEGE_ANNONCE.carte;
  const autres = (base, n) => [
    { ...base, slug: `prive-${n}`, prive: true },
    { ...base, slug: `archivee-${n}`, archivee: true },
    { ...base, slug: `sans-photo-${n}`, photos: [] },
  ];
  const donneesPiegees = {
    suisse: { annonces: [PIEGE_ANNONCE, ...autres(PIEGE_ANNONCE, "a"), { ...PIEGE_ANNONCE, slug: "marbella-ailleurs", localite_slug: "marbella" }],
      masquees: [{ ...PIEGE_MASQUE, slug: "prive-avant", prive: true }, PIEGE_MASQUE, ...autres(PIEGE_MASQUE, "m"), PIEGE_MASQUE_2, { ...PIEGE_MASQUE, slug: "dubai-ailleurs", localite_slug: "dubai" }] },
    dubai: { annonces: [{ ...PIEGE_ANNONCE, localite_slug: "dubai" }, { ...PIEGE_ANNONCE, slug: "dubai-prive", localite_slug: "dubai", prive: true }],
      masquees: [{ ...PIEGE_MASQUE_2, localite_slug: "dubai" }, { ...PIEGE_MASQUE, localite_slug: "dubai" }, { ...PIEGE_MASQUE, slug: "suisse-ailleurs" }] },
  };
  const pythonFichiers = [
    "import importlib.util, json, os, sys, tempfile",
    "sorties = {}",
    "for destination, donnee in json.load(sys.stdin).items():",
    "    dossier = tempfile.mkdtemp()",
    "    sys.argv = [sys.argv[0], dossier, '--destination', destination, '--hors-ligne']",
    "    spec = importlib.util.spec_from_file_location('site_' + destination, SCRIPT)",
    "    SITE = importlib.util.module_from_spec(spec); spec.loader.exec_module(SITE)",
    "    SITE.objets = lambda donnee=donnee: json.loads(json.dumps(donnee))",
    "    SITE.cartes_cachees(); SITE.biens_par_photo()",
    "    lire = lambda r: open(os.path.join(dossier, r), encoding='utf-8').read()",
    "    sorties[destination] = {'cartes': lire('cadenas/cartes.json'), 'biens': lire('cadenas/biens.json')}",
    "print(json.dumps(sorties, ensure_ascii=False))",
  ].join("\n");
  const fichiersPieges = JSON.parse(execFileSync(process.env.PYTHON || "python3", ["-c", `SCRIPT = ${JSON.stringify(path.join(RACINE, "scripts", "myproperties-site-marbella.py"))}\n${pythonFichiers}`], {
    encoding: "utf8", cwd: RACINE, env: { ...process.env, MAPBOX_TOKEN: "" }, input: JSON.stringify(donneesPiegees),
  }));
  for (const [destination, site] of [["suisse", "geneve"], ["dubai", "dubai"]]) {
    const d = donneesPiegees[destination];
    const resumes = annoncesDuSite(site, d.annonces).map(resumeDe);
    const masquees = annoncesDuSite(site, d.masquees).map(resumeDe);
    const biens = jsonPython(manifeste(resumes, masquees), true);
    const cachees = texteCartesCachees(masquees, rendus[site]);
    const attendu = fichiersPieges[destination];
    for (const [nom, rendu, ref] of [["biens.json", biens, attendu.biens], ["cartes.json", cachees, attendu.cartes]]) {
      if (rendu !== ref) {
        let j = 0;
        while (j < rendu.length && rendu[j] === ref[j]) j++;
        console.error(`  écart ${nom} piégé (${site}) au caractère ${j}`);
        console.error(`    Python : ${ref.slice(Math.max(0, j - 100), j + 100)}`);
        console.error(`    rendu  : ${rendu.slice(Math.max(0, j - 100), j + 100)}`);
      }
      cas(`${nom} piégé (${site}) : identique à Python`, rendu === ref);
    }
  }

  console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
  for (const e of echecs) console.log(`  ÉCHEC : ${e}`);
  if (echecs.length) process.exit(1);
}
