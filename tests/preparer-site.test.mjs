// Le dossier préparé d'un site (tâche 12) : scripts/preparer-site.mjs copie ce que le worker sert, sans Python, et
// n'y met aucune page d'annonce : le worker les fabrique depuis D1 (RENDU=d1).
//
// Les dossiers préparés vont dans un dossier temporaire, effacé à la fin, même en cas d'échec.
//
// Usage : node tests/preparer-site.test.mjs

import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { preparer as preparerSite } from "../scripts/preparer-site.mjs";
import { lireClient, valider } from "../scripts/site-config.mjs";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

const TEMPORAIRE = fs.mkdtempSync(path.join(os.tmpdir(), "preparer-site-"));
try {
  // Un dossier par client et par site, préparé une fois.
  const prepares = new Map();
  const preparer = (client, site) => {
    const cle = `${client}/${site}`;
    if (!prepares.has(cle)) {
      const dossier = path.join(TEMPORAIRE, client, site);
      preparerSite(client, site, dossier);
      prepares.set(cle, dossier);
    }
    return prepares.get(cle);
  };
  const existe = (d, relatif) => fs.existsSync(path.join(d, relatif));
  // Les fichiers sous un dossier du site préparé, chemins relatifs à ce dossier ; [] s'il n'existe pas.
  const liste = (d, relatif) => {
    const base = path.join(d, relatif);
    if (!fs.existsSync(base)) return [];
    return fs.readdirSync(base, { recursive: true, withFileTypes: true }).filter((e) => e.isFile())
      .map((e) => path.relative(base, path.join(e.parentPath ?? e.path, e.name)).split(path.sep).join("/"));
  };
  // Un mot dans l'un des fichiers texte du dossier.
  const TEXTES = /\.(html|css|js|mjs|xml|txt|json|svg|webmanifest)$/;
  const contient = (d, mot) => liste(d, ".").some((f) => TEXTES.test(f) && fs.readFileSync(path.join(d, f), "utf8").toLowerCase().includes(mot));
  // Les feuilles et scripts que citent les habillages des pages (rendu/habillage/*.mjs), chemins relatifs au site.
  const citesParLesHabillages = (d) => {
    const cites = new Set();
    for (const f of liste(d, "rendu/habillage")) {
      const texte = fs.readFileSync(path.join(d, "rendu", "habillage", f), "utf8");
      for (const [, chemin] of texte.matchAll(/(?:href|src)=\\?"\/?((?:css|js)\/[^"?\\]+)/g)) cites.add(chemin);
    }
    return [...cites];
  };

  // Les cas du plan.
  const d = preparer("fourseasons", "marbella");
  cas("aucune page d'annonce dans le déploiement", !existe(d, "index.html") && !existe(d, "property") && !existe(d, "cadenas"));
  cas("un site sans gestion n'a que ses modules", liste(d, "gestion").every((f) => f.endsWith(".mjs")));
  cas("les feuilles et scripts que les habillages citent sont là", citesParLesHabillages(d).length > 0 && citesParLesHabillages(d).every((f) => existe(d, f)));
  cas("un autre client ne reçoit aucune photo de Four Seasons", !existe(preparer("exemple", "site"), "images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg") && liste(preparer("exemple", "site"), "images").every((f) => f.startsWith("charte")));
  cas("aucune trace du gabarit d'origine", !contient(d, "web" + "flow"));

  // Ce que le plan, les décisions 12.2 à 12.6 et 12.10 ajoutent.
  cas("le client d'exemple est valide", valider(lireClient("exemple")).length === 0);
  cas("ni l'accueil ni les fiches anglaises (12.3)", !existe(d, "en/index.html") && !existe(d, "en/property"));
  cas("les pages d'erreur et robots.txt du site (12.3)", ["401.html", "404.html", "en/401.html", "en/404.html", "robots.txt"].every((f) => existe(d, f)));
  const page401 = fs.readFileSync(path.join(d, "401.html"), "utf8");
  cas("la page du mot de passe porte le logo, la phrase et le domaine du site (12.4)",
    page401.includes("logo-dark-mode-marbella.svg") && page401.includes("Where Spanish Elegance") && page401.includes("https://fspmarbella.com/images/charte/apercu.jpg?v=") && !page401.includes("{{"));
  cas("le worker, le rendu, site.mjs", ["_worker.js", "site.mjs", "rendu/page.mjs", "rendu/servir.mjs"].every((f) => existe(d, f)));
  cas("l'aperçu du site sous images/charte/apercu.jpg",
    fs.readFileSync(path.join(d, "images", "charte", "apercu.jpg")).equals(fs.readFileSync(path.join(RACINE, "templates", "myproperties", "images", "apercu-marbella.jpg"))));
  const { default: deploiement } = await import(pathToFileURL(path.join(d, "rendu", "empreintes.mjs")));
  cas("rendu/empreintes.mjs : les empreintes, l'aperçu, les chemins renommés, le taux (12.5)",
    /^[0-9a-f]{10}$/.test(deploiement.empreintes["/css/myproperties-marbella.css"]) && /^\/images\/charte\/apercu\.jpg\?v=[0-9a-f]{8}$/.test(deploiement.apercu)
    && deploiement.chemins["images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg"] === "images/charte/logo-dark-mode.svg" && deploiement.taux && deploiement.taux.EUR > 0);
  cas("rendu/deploiement.mjs : l'empreinte du code du rendu (12.2)", /export const CODE_DU_RENDU = "[0-9a-f]{12}";/.test(fs.readFileSync(path.join(d, "rendu", "deploiement.mjs"), "utf8")));
  cas("le logo de la ville vient du client (12.10)", existe(d, "images/charte/logo-dark-mode-marbella.svg") && !existe(preparer("exemple", "site"), "images/charte/logo-dark-mode-marbella.svg"));
  cas("site.mjs : Marbella, public, sans gestion", (await import(pathToFileURL(path.join(d, "site.mjs")))).SITE.cle === "marbella");
  const g = preparer("fourseasons", "geneve");
  cas("un site avec gestion la reçoit entière, avec gestion/client.json", existe(g, "gestion/index.html") && existe(g, "gestion/app/socle.js") && existe(g, "gestion/client.json"));
  cas("les chemins renommés dans la gestion", !fs.readFileSync(path.join(g, "gestion", "index.html"), "utf8").includes("65c68ba9c5c43c52f3496be5_") && fs.readFileSync(path.join(g, "gestion", "index.html"), "utf8").includes("images/charte/logo-dark-mode.svg"));
  // La matrice de .github/workflows/deploy-client.yml, son script lancé tel quel : le client d'exemple n'y est pas.
  const workflow = fs.readFileSync(path.join(RACINE, ".github", "workflows", "deploy-client.yml"), "utf8");
  const script = /node --input-type=module -e '([^']*)'/.exec(workflow)[1];
  const sortie = path.join(TEMPORAIRE, "matrice.txt");
  execFileSync("node", ["--input-type=module", "-e", script], { cwd: RACINE, env: { ...process.env, CLIENT: "", GITHUB_OUTPUT: sortie }, stdio: "pipe" });
  const matrice = JSON.parse(fs.readFileSync(sortie, "utf8").replace(/^matrice=/, "")).include;
  cas("le client d'exemple est marqué et reste valide", lireClient("exemple").exemple === true && valider(lireClient("exemple")).length === 0);
  cas("la matrice du workflow ne contient que les sites de fourseasons",
    matrice.length === lireClient("fourseasons").sites.length && matrice.every((m) => m.client === "fourseasons")
    && JSON.stringify(matrice.map((m) => m.site).sort()) === JSON.stringify(lireClient("fourseasons").sites.map((s) => s.cle).sort()));
  let refuse = false;
  try {
    preparerSite("fourseasons", "marbella", d);
  } catch {
    refuse = true;
  }
  cas("un dossier déjà rempli est refusé", refuse);
} finally {
  fs.rmSync(TEMPORAIRE, { recursive: true, force: true });
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
