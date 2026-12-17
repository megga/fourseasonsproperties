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

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
export const SITES = ["geneve", "marbella", "dubai"];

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
function reglagesPython() {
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

  console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
  for (const e of echecs) console.log(`  ÉCHEC : ${e}`);
  if (echecs.length) process.exit(1);
}
