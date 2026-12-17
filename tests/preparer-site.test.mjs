// Le dossier préparé d'un site (tâche 12) : scripts/preparer-site.mjs copie ce que le worker sert, sans Python, et
// n'y met aucune page d'annonce : le worker les fabrique depuis D1 (RENDU=d1).
//
// Les dossiers préparés vont dans un dossier temporaire, effacé à la fin, même en cas d'échec.
//
// Usage : node tests/preparer-site.test.mjs

import { execFile, execFileSync } from "node:child_process";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

import { cheminsRefusesDuStatique, imagesGeneriques, liensBrises, preparer as preparerSite } from "../scripts/preparer-site.mjs";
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
  // Les images génériques du gabarit lues dans templates/statique/images/, jamais écrites à la main.
  const generiques = imagesGeneriques();
  cas("un autre client n'a d'images que sous charte/ ou parmi les images génériques du gabarit",
    !existe(preparer("exemple", "site"), "images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg")
    && liste(preparer("exemple", "site"), "images").every((f) => (f.startsWith("charte/") || generiques.includes(f))
      && !fs.readFileSync(path.join(preparer("exemple", "site"), "images", f)).includes('data-picto="fsp"'))
    && generiques.every((f) => !fs.readdirSync(path.join(RACINE, "clients", "fourseasons", "statique", "images", "charte")).includes(f)
      && !/\.(jpe?g|png|webp|avif|mp4)$/i.test(f) && !fs.readFileSync(path.join(RACINE, "templates", "statique", "images", f), "utf8").includes('data-picto="fsp"')));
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
  cas("la note du registre des modules ne part pas", !existe(g, "gestion/modules/LISEZMOI.md") && !existe(d, "gestion/modules/LISEZMOI.md"));
  cas("les chemins renommés dans la gestion", !fs.readFileSync(path.join(g, "gestion", "index.html"), "utf8").includes("65c68ba9c5c43c52f3496be5_") && fs.readFileSync(path.join(g, "gestion", "index.html"), "utf8").includes("images/charte/logo-dark-mode.svg"));
  // La matrice de .github/workflows/deploy-client.yml, son script lancé tel quel : le client d'exemple n'y est pas.
  const workflow = fs.readFileSync(path.join(RACINE, ".github", "workflows", "deploy-client.yml"), "utf8");
  const script = /node --input-type=module -e '([^']*)'/.exec(workflow)[1];
  const sortie = path.join(TEMPORAIRE, "matrice.txt");
  const matriceDe = (CLIENT, SITE) => {
    fs.rmSync(sortie, { force: true });
    execFileSync("node", ["--input-type=module", "-e", script], { cwd: RACINE, env: { ...process.env, CLIENT, SITE, GITHUB_OUTPUT: sortie }, stdio: "pipe" });
    return JSON.parse(fs.readFileSync(sortie, "utf8").replace(/^matrice=/, "")).include;
  };
  const matrice = matriceDe("", "");
  const echoueMatrice = (CLIENT, SITE) => {
    try {
      matriceDe(CLIENT, SITE);
      return false;
    } catch {
      return true;
    }
  };
  cas("le client d'exemple est marqué et reste valide", lireClient("exemple").exemple === true && valider(lireClient("exemple")).length === 0);
  cas("la matrice du workflow ne contient que les sites de fourseasons",
    matrice.length === lireClient("fourseasons").sites.length && matrice.every((m) => m.client === "fourseasons")
    && JSON.stringify(matrice.map((m) => m.site).sort()) === JSON.stringify(lireClient("fourseasons").sites.map((s) => s.cle).sort()));
  cas("l'entrée site limite la matrice à ce site", JSON.stringify(matriceDe("fourseasons", "marbella")) === '[{"client":"fourseasons","site":"marbella","projet":"fsp-marbella"}]');
  cas("un site sans son client, ou inconnu, arrête la matrice", echoueMatrice("", "marbella") && echoueMatrice("fourseasons", "nyon"));
  cas("le déploiement ne part que de main, wrangler épinglé", /\n  deployer:\n(?:    .*\n)*?    if: github\.ref == 'refs\/heads\/main'\n/.test(workflow)
    && /wranglerVersion: "\d+\.\d+\.\d+"/.test(workflow));
  // L'étape « RENDU vaut d1 » du workflow, son script lancé tel quel contre une fausse API Pages (rien ne part vers
  // Cloudflare) : elle laisse passer d1 et arrête tout le reste.
  const etape = /- name: RENDU vaut d1[\s\S]*?node --input-type=module -e '([^']*)'/.exec(workflow)[1];
  const reponses = new Map([
    ["projet-d1", { success: true, result: { deployment_configs: { production: { env_vars: { RENDU: { type: "plain_text", value: "d1" } } } } } }],
    ["projet-statique", { success: true, result: { deployment_configs: { production: { env_vars: { RENDU: { type: "plain_text", value: "statique" } } } } } }],
    ["projet-sans", { success: true, result: { deployment_configs: { production: { env_vars: {} } } } }],
  ]);
  const demandes = [];
  const fausseApi = http.createServer((req, res) => {
    demandes.push({ url: req.url, autorisation: req.headers.authorization });
    const corps = reponses.get(decodeURIComponent(req.url.split("/").pop()));
    res.writeHead(corps ? 200 : 404, { "content-type": "application/json" });
    res.end(JSON.stringify(corps ?? { success: false }));
  });
  await new Promise((ok) => fausseApi.listen(0, "127.0.0.1", ok));
  const lancer = (projet) => new Promise((ok) => {
    const env = { ...process.env, PROJET: projet, CF_API_TOKEN: "jeton-de-test", CF_ACCOUNT_ID: "compte-de-test", CF_API: `http://127.0.0.1:${fausseApi.address().port}/client/v4` };
    execFile("node", ["--input-type=module", "-e", etape], { cwd: RACINE, env }, (erreur) => ok(erreur ? erreur.code : 0));
  });
  try {
    const codes = {};
    for (const projet of ["projet-d1", "projet-statique", "projet-sans", "projet-inconnu"]) codes[projet] = await lancer(projet);
    cas("l'étape RENDU laisse partir un projet en d1", codes["projet-d1"] === 0);
    cas("l'étape RENDU arrête un projet en statique, sans RENDU ou illisible", codes["projet-statique"] === 1 && codes["projet-sans"] === 1 && codes["projet-inconnu"] === 1);
    cas("l'étape RENDU lit le projet du compte, avec le jeton",
      demandes[0].url === "/client/v4/accounts/compte-de-test/pages/projects/projet-d1" && demandes.every((q) => q.autorisation === "Bearer jeton-de-test"));
  } finally {
    await new Promise((ok) => fausseApi.close(ok));
  }
  // Les pages du client d'exemple ne portent rien de Four Seasons (relecture de la tâche 12, I1).
  const ex = preparer("exemple", "site");
  const pagesExemple = liste(ex, "").filter((f) => f.endsWith(".html"));
  cas("aucun « Four Seasons », « fourseasons » ni G-ZJBTJJ21VY dans les pages de l'exemple",
    pagesExemple.length > 0 && pagesExemple.every((f) => !/Four Seasons|fourseasons|G-ZJBTJJ21VY/i.test(fs.readFileSync(path.join(ex, f), "utf8"))));
  cas("un client sans mesure d'audience n'a pas de gtag", !fs.readFileSync(path.join(ex, "404.html"), "utf8").includes("gtag"));
  // verifier() relève les liens brisés des pages et des CSS (relecture de la tâche 12, I3).
  cas("aucun lien brisé dans les dossiers préparés", liensBrises(g).length === 0 && liensBrises(ex).length === 0);
  fs.appendFileSync(path.join(ex, "404.html"), '<img src="/images/charte/absente.svg"/><a href="/gestion">g</a><a href="https://ailleurs.test/x.png">x</a>');
  fs.appendFileSync(path.join(ex, "css", "myproperties.css"), "\n.x{background:url(../images/charte/absente-aussi.svg)}");
  const brises = liensBrises(ex);
  cas("un lien brisé est relevé, une route ou une adresse externe ne l'est pas",
    brises.length === 2 && brises.some((b) => b.includes("absente.svg")) && brises.some((b) => b.includes("absente-aussi.svg")));
  let refuse = false;
  try {
    preparerSite("fourseasons", "marbella", d);
  } catch {
    refuse = true;
  }
  cas("un dossier déjà rempli est refusé", refuse);

  // clients/<cle>/statique/ ne donne que css/, js/, fonts/ et images/ : un _worker.js ou un site.mjs n'y passe pas
  // (relecture finale, H).
  const statique = path.join(TEMPORAIRE, "statique-essai");
  for (const f of ["css/a.css", "js/a.js", "fonts/a.woff2", "images/charte/a.svg", "_worker.js", "rendu/page.mjs", "site.mjs"]) {
    fs.mkdirSync(path.dirname(path.join(statique, f)), { recursive: true });
    fs.writeFileSync(path.join(statique, f), "x");
  }
  cas("les chemins refusés du statique d'un client", JSON.stringify(cheminsRefusesDuStatique(statique)) === '["_worker.js","rendu/page.mjs","site.mjs"]');
  // De bout en bout, un client d'essai dans clients/, effacé à la fin.
  const cleEssai = `essai-statique-${process.pid}`;
  const dossierClient = path.join(RACINE, "clients", cleEssai);
  try {
    fs.mkdirSync(path.join(dossierClient, "statique"), { recursive: true });
    fs.writeFileSync(path.join(dossierClient, "client.json"), JSON.stringify({ ...lireClient("exemple"), cle: cleEssai }));
    fs.writeFileSync(path.join(dossierClient, "statique", "_worker.js"), "export default {};");
    const cibleEssai = path.join(TEMPORAIRE, "essai-statique");
    let message = "";
    try {
      preparerSite(cleEssai, "site", cibleEssai);
    } catch (e) {
      message = e.message;
    }
    cas("un statique/_worker.js arrête la préparation, avant toute copie", /_worker\.js/.test(message) && !fs.existsSync(cibleEssai));
  } finally {
    fs.rmSync(dossierClient, { recursive: true, force: true });
  }
} finally {
  fs.rmSync(TEMPORAIRE, { recursive: true, force: true });
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) {
  for (const e of echecs) console.log(`  - ${e}`);
  process.exit(1);
}
