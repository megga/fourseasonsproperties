// La grille des trois sites, sans navigateur : le choix « Tout », « À vendre », « À louer » (Greg, 26.11.2026) tel
// que scripts/myproperties_tri.py le pose, et les photos protégées (clic droit, appui long, glisser) branchées sur
// la grille et les fiches. Le comportement dans un vrai navigateur : tests/sites-navigateur.test.mjs.
//
// Usage : node tests/sites-grille.test.mjs (python3 sans dépendance : le module de tri n'en a pas)

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

// Ce que le module de tri rend pour quelques biens : la barre dans les deux langues, avec et sans locations, et les
// attributs d'une carte.
const BIENS = [
  { slug: "villa-azur", titre: "Villa Azur", prix: "CHF 3’500’000.-", transaction: "vente", categorie_slug: "villas", details: [] },
  { slug: "attique-champel", titre: "Attique à Champel", prix: "CHF 30’000.-/mois", transaction: "location", categorie_slug: "attiques", details: [] },
];
const PYTHON = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("tri", sys.argv[1])
TRI = importlib.util.module_from_spec(spec); spec.loader.exec_module(TRI)
biens = json.loads(sys.argv[2])
ventes = [b for b in biens if b["transaction"] == "vente"]
print(json.dumps({
  "fr": TRI.barre("fr", "CHF", TRI.types_de(biens), TRI.transactions_de(biens)),
  "en": TRI.barre("en", "CHF", TRI.types_de(biens), TRI.transactions_de(biens)),
  "ventes": TRI.barre("fr", "CHF", TRI.types_de(ventes), TRI.transactions_de(ventes)),
  "transactions": TRI.transactions_de(biens),
  "carte_vente": TRI.attributs(biens[0], 0),
  "carte_location": TRI.attributs(biens[1], 1),
  # Les quatre périodes de la gestion, ramenées au mois ; rien pour une vente, un loyer sur demande, un confidentiel.
  "loyers": [TRI.loyer({"transaction": "location", "prix": p}) for p in
             ("CHF 6’600.-/mois", "EUR 5’000.-/semaine", "EUR 176.-/jour", "AED 155’000.-/an", "Prix sur demande")]
            + [TRI.loyer(biens[0]), TRI.loyer({"transaction": "location", "prix": "CHF 9’000.-/mois", "prive": True})],
}))
`;
const sortie = JSON.parse(execFileSync(process.env.PYTHON || "python3",
  ["-c", PYTHON, path.join(RACINE, "scripts", "myproperties_tri.py"), JSON.stringify(BIENS)], { encoding: "utf8" }));
const boutons = (html) => [...html.matchAll(/<button type="button" data-transaction="([a-z]*)" aria-pressed="(true|false)">([^<]+)<\/button>/g)]
  .map(([, valeur, choisi, mot]) => `${valeur || "tous"}:${choisi}:${mot}`).join(" ");

console.log("Tout, À vendre, À louer");
cas("en français : Tout (choisi), À vendre, À louer", boutons(sortie.fr) === "tous:true:Tout vente:false:À vendre location:false:À louer");
cas("en anglais : All (choisi), For sale, For rent", boutons(sortie.en) === "tous:true:All vente:false:For sale location:false:For rent");
cas("le choix a un nom pour les lecteurs d'écran", /class="mb-transaction" role="group" aria-label="Vente ou location"/.test(sortie.fr)
  && /aria-label="Sale or rent"/.test(sortie.en));
cas("le choix est à côté de la recherche, avant le prix", /<div class="mb-tri-gauche"><div class="mb-cherche">.*<\/div><div class="mb-transaction"[^]*<div class="mb-filtre-prix">/.test(sortie.fr));
cas("un site sans location n'a pas le choix", !sortie.ventes.includes("mb-transaction") && sortie.ventes.includes('class="mb-cherche"'));
cas("les transactions d'un site, vente d'abord", JSON.stringify(sortie.transactions) === '["vente","location"]');
cas("chaque carte porte sa transaction", /data-transaction="vente"/.test(sortie.carte_vente) && /data-transaction="location"/.test(sortie.carte_location));
cas("une location n'a toujours pas de prix de vente comparable", !/data-prix=/.test(sortie.carte_location) && /data-prix="3500000"/.test(sortie.carte_vente));
cas("une location porte son loyer ramené au mois, une vente n'en a pas", /data-loyer="30000"/.test(sortie.carte_location) && !/data-loyer=/.test(sortie.carte_vente));
cas("le loyer au mois : mois tel quel, semaine x 52 / 12, jour x 30, an / 12", JSON.stringify(sortie.loyers) === "[6600,21667,5280,12917,null,null,null]");

// Le même module en JavaScript (templates/myproperties/rendu/tri.mjs, que lira le worker) : sur ces biens et sur des
// cas piégés, le même texte que Python, à l'octet près.
console.log("Le tri en JavaScript, identique à Python");
const TRI_JS = await import("../templates/myproperties/rendu/tri.mjs");
const PIEGES = [
  ...BIENS,
  { slug: "a", titre: "Villa Zéphire", prix: "EUR 1’046’500.-", transaction: "vente", categorie_slug: "appartements", _recent: 0,
    details: [["Surface habitable", "1’046 m² (11’259 pi²)"], ["Chambres", "4 chambres et un bureau"], ["Chambres", "9"]] },
  { slug: "b", titre: "Loft", prix: "EUR 5’000.-/semaine", transaction: "location", categorie_slug: "", _recent: 12, details: [["Surface habitable", "—"]] },
  { slug: "c", titre: "Confidentiel", prix: "CHF 9’000’000.-", transaction: "vente", prive: true, categorie_slug: "villas", details: [["Chambres", "5"]] },
  { slug: "d", titre: "Sur demande", prix: "Prix sur demande", transaction: "vente", categorie_slug: "terrains", details: [] },
  { slug: "e", titre: "Loyers", prix: "AED 155’000.-/an", transaction: "location", categorie_slug: "bureaux", details: null },
  { slug: "f", titre: "Jours", prix: "EUR 176.-/jour ", transaction: "location", categorie_slug: "immeubles", details: [] },
  { slug: "g", titre: "Demi", prix: "CHF 6.-/an", transaction: "location", details: [] },
  { slug: "g2", titre: "Demi haut", prix: "CHF 18.-/an", transaction: "location", details: [] },
  { slug: "h", titre: "Chiffres arabes", prix: "AED ١٢٣٬٤٥٦ 7,50", transaction: "vente", details: [["Chambres", "٣"]] },
  { slug: "i", titre: "Virgule", prix: "1,5 million", transaction: "vente", details: [] },
];
const CHERCHES = [["Villa Zéphire", "Villa Zephire", "Genève"], ["Demeure du XVIIIᵉ siècle", "18th-century residence", "Satigny"],
  ["Œuvre & Cœur", null, ""], ["Straße", "STRASSE", "  "], ["İstanbul Kelvin K", "ǅemal", "Ångström"], [], [null, undefined, 0]];
const PYTHON_JS = `
import importlib.util, json, sys
spec = importlib.util.spec_from_file_location("tri", sys.argv[1])
TRI = importlib.util.module_from_spec(spec); spec.loader.exec_module(TRI)
biens, cherches = json.loads(sys.argv[2]), json.loads(sys.argv[3])
ventes = [b for b in biens if b["transaction"] == "vente"]
print(json.dumps({
  "barres": [TRI.barre(l, d, TRI.types_de(b), TRI.transactions_de(b)) for l in ("fr", "en", "de") for d in ("CHF", "EUR", "A&<\\"'") for b in (biens, ventes, biens[:1])],
  "types": [TRI.types_de(b) for b in (biens, ventes, [])],
  "transactions": [TRI.transactions_de(b) for b in (biens, ventes, biens[1:2], [])],
  "attributs": [TRI.attributs(b, i) for i, b in enumerate(biens)],
  "cherches": [TRI.cherche(*c) for c in cherches],
}, ensure_ascii=False))
`;
const py = JSON.parse(execFileSync(process.env.PYTHON || "python3",
  ["-c", PYTHON_JS, path.join(RACINE, "scripts", "myproperties_tri.py"), JSON.stringify(PIEGES), JSON.stringify(CHERCHES.map((c) => c.map((m) => m ?? null)))], { encoding: "utf8" }));
const ventesJs = PIEGES.filter((b) => b.transaction === "vente");
const barresJs = [];
for (const l of ["fr", "en", "de"]) for (const d of ["CHF", "EUR", `A&<"'`]) for (const b of [PIEGES, ventesJs, PIEGES.slice(0, 1)]) {
  barresJs.push(TRI_JS.barre(l, d, TRI_JS.typesDe(b), TRI_JS.transactionsDe(b)));
}
const memes = (a, b) => JSON.stringify(a) === JSON.stringify(b);
cas("barre : les 27 barres (langue, devise, biens) identiques à Python", memes(barresJs, py.barres));
cas("barre sur BIENS, en français et en anglais : celle de Python", TRI_JS.barre("fr", "CHF", TRI_JS.typesDe(BIENS), TRI_JS.transactionsDe(BIENS)) === sortie.fr
  && TRI_JS.barre("en", "CHF", TRI_JS.typesDe(BIENS), TRI_JS.transactionsDe(BIENS)) === sortie.en);
cas("typesDe : les familles de Python", memes([PIEGES, ventesJs, []].map(TRI_JS.typesDe), py.types));
cas("transactionsDe : les transactions de Python", memes([PIEGES, ventesJs, PIEGES.slice(1, 2), []].map(TRI_JS.transactionsDe), py.transactions));
cas("attributs sur BIENS : ceux de Python", TRI_JS.attributs(BIENS[0], 0) === sortie.carte_vente && TRI_JS.attributs(BIENS[1], 1) === sortie.carte_location);
const attributsJs = PIEGES.map((b, i) => TRI_JS.attributs(b, i));
attributsJs.forEach((a, i) => { if (a !== py.attributs[i]) console.log(`    ${PIEGES[i].slug} : Python ${py.attributs[i]} / JavaScript ${a}`); });
cas("attributs : les cas piégés (loyers, confidentiel, chiffres arabes, détails absents) comme Python", memes(attributsJs, py.attributs));
const injecte = TRI_JS.attributs({ slug: "x", prix: "CHF 1.-", transaction: `vente"><b>'&`, categorie_slug: `"><script>`, details: [] }, 0);
cas("attributs : une valeur à guillemets ou chevrons reste dans son attribut, échappée",
  injecte.includes(`data-type="&quot;&gt;&lt;script&gt;"`) && injecte.includes(`data-transaction="vente&quot;&gt;&lt;b&gt;&#x27;&amp;"`) && !/<(script|b)>/.test(injecte));
cas("cherche : accents, ligatures, doublons, vides comme Python", memes(CHERCHES.map((c) => TRI_JS.cherche(...c)), py.cherches));
cas("prixDe : le data-prix de Python, null sans prix comparable",
  memes(PIEGES.map(TRI_JS.prixDe), py.attributs.map((a) => { const m = /data-prix="(\d+)"/.exec(a); return m ? Number(m[1]) : null; })));

const grille = fs.readFileSync(path.join(SITE, "js", "myproperties-grille.js"), "utf8");
cas("la grille filtre par data-transaction et garde le choix le temps de la visite",
  grille.includes("c.dataset.transaction === transaction") && grille.includes('"fsp-transaction"'));
cas("sous À louer, le bouton Prix s'efface", grille.includes("filtre.hidden = loyers"));

console.log("Les photos protégées");
const photos = fs.readFileSync(path.join(SITE, "js", "myproperties-photos.js"), "utf8");
cas("le clic droit et l'appui long d'Android sont retenus sur les images", /addEventListener\("contextmenu", \(e\) => \{ if \(surImage\(e\)\) e\.preventDefault\(\); \}\)/.test(photos));
cas("le glisser d'une image aussi", /addEventListener\("dragstart", \(e\) => \{ if \(surImage\(e\)\) e\.preventDefault\(\); \}\)/.test(photos));
cas("seulement sur les images : le reste de la page garde son menu", photos.includes('cible.closest("img")'));
const feuille = fs.readFileSync(path.join(SITE, "css", "myproperties-marbella.css"), "utf8");
const regle = (/\nimg \{([^}]*)\}/.exec(feuille) || [])[1] || "";
cas("l'appui long de l'iPhone est coupé sur les images, sans sélection", /-webkit-touch-callout: none;/.test(regle) && /\buser-select: none;/.test(regle));
cas("rien ne change à l'œil (ni filtre, ni opacité, ni pointeur coupé)", !/opacity|filter|pointer-events|visibility/.test(regle));
const script = fs.readFileSync(path.join(RACINE, "scripts", "myproperties-site-marbella.py"), "utf8");
const habille = (/\ndef habille\(([^]*?)\n\n\n/.exec(script) || [])[1] || "";
cas("la grille et les fiches des trois sites chargent le script", habille.includes("src=SCRIPT_PHOTOS") && script.includes('SCRIPT_PHOTOS = "/js/myproperties-photos.js"'));
cas("et le déploiement s'arrête s'il manque à une page", script.includes("les photos n'y sont pas protégées"));

// Le manifeste des biens par accès (Greg, 9.12.2026) : cadenas/biens.json, que le worker lit pour savoir à quel bien
// appartient une photo. Écrit par scripts/myproperties-site-marbella.py sur de faux biens (bs4 remplacé : la fonction
// n'en a pas besoin, et la CI des essais ne l'installe pas).
console.log("Le manifeste des biens (cadenas/biens.json)");
const photo = (...noms) => noms.map((n) => [n, ""]);
const OBJETS = {
  annonces: [
    { slug: "cologny-villa", localite_slug: "cologny", carte: "cologny-villa-card.jpg", photos: photo("cologny-villa-01.jpg", "cologny-villa-02.jpg") },
    { slug: "geneve-attique", localite_slug: "geneve", photos: photo("geneve-attique-01.jpg", "geneve-attique-02.jpg") },
    { slug: "geneve-confidentiel", localite_slug: "geneve", prive: true, photos: photo("geneve-confidentiel-01.jpg") },
    { slug: "geneve-sans-photo", localite_slug: "geneve", photos: [] },
    { slug: "marbella-villa", localite_slug: "marbella", photos: photo("marbella-villa-01.jpg") },
    // Comme la donnée : deux biens qui partagent une vidéo dont le nom n'est pas le slug de l'un d'eux, un lien
    // externe, et les documents de la gestion (« <slug>-<nom>-<4 signes>.pdf »).
    { slug: "marbella-casa-blanche", localite_slug: "marbella", photos: photo("marbella-casa-blanche-01.jpg"), videos: [["marbella-casa-blanche.mp4", "Vidéo"]] },
    { slug: "marbella-casa-blanche-aldea-blanca", localite_slug: "marbella", photos: photo("marbella-casa-blanche-aldea-blanca-01.jpg"),
      videos: [["marbella-casa-blanche.mp4", "Vidéo"], ["https://exemple.test/visite.mp4", "Lien"]],
      documents: [["marbella-casa-blanche-aldea-blanca-plan-71in.pdf", "Plan"]] },
    { slug: "marbella-villa-aguila-monte-halcones", localite_slug: "marbella", photos: photo("marbella-villa-aguila-monte-halcones-01.jpg"), videos: [["marbella-villa-aguila.mp4", "Vidéo"]] },
  ],
  masquees: [
    { slug: "troinex-loft", localite_slug: "troinex", photos: photo("troinex-loft-01.jpg"), documents: [["troinex-loft-bs8-studio-fdr-2024-afei.pdf", "Plan"]] },
    { slug: "cologny-parc", localite_slug: "cologny", prive: true, photos: photo("cologny-parc-01.jpg"), documents: [["cologny-parc-acte-x1y2.pdf", "Acte"]] },
    { slug: "geneve-archive", localite_slug: "geneve", archivee: true, photos: photo("geneve-archive-01.jpg") },
  ],
};
const MANIFESTE = `
import importlib.util, json, os, sys, tempfile, types
script, objets = sys.argv[1], sys.argv[2]
sys.modules["bs4"] = types.SimpleNamespace(BeautifulSoup=None)
sortie = {}
with tempfile.TemporaryDirectory() as tmp:
    os.makedirs(os.path.join(tmp, "config"))
    open(os.path.join(tmp, "config", "myproperties-objets.json"), "w").write(objets)
    for destination in ("suisse", "marbella"):
        sys.argv = [script, os.path.join(tmp, destination), "--destination", destination, "--hors-ligne"]
        spec = importlib.util.spec_from_file_location("site_" + destination, script)
        SITE = importlib.util.module_from_spec(spec); spec.loader.exec_module(SITE)
        SITE.CONFIG = os.path.join(tmp, "config")
        SITE.biens_par_photo()
        texte = open(os.path.join(tmp, destination, "cadenas", "biens.json"), encoding="utf-8").read()
        SITE.biens_par_photo()
        sortie[destination] = {"texte": texte, "stable": texte == open(os.path.join(tmp, destination, "cadenas", "biens.json"), encoding="utf-8").read()}
print(json.dumps(sortie))
`;
const manifestes = JSON.parse(execFileSync(process.env.PYTHON || "python3",
  ["-c", MANIFESTE, path.join(RACINE, "scripts", "myproperties-site-marbella.py"), JSON.stringify(OBJETS)], { encoding: "utf8" }));
const geneve = JSON.parse(manifestes.suisse.texte);
const marbella = JSON.parse(manifestes.marbella.texte);
cas("Genève : chaque photo d'un bien affiché est rattachée à son bien",
  JSON.stringify(geneve.photos["cologny-villa-02.jpg"]) === '["cologny-villa"]' && JSON.stringify(geneve.photos["geneve-attique-02.jpg"]) === '["geneve-attique"]');
cas("l'image de la carte : annonce.carte, rattachée elle aussi au bien", geneve.cartes["cologny-villa"] === "cologny-villa-card.jpg"
  && JSON.stringify(geneve.photos["cologny-villa-card.jpg"]) === '["cologny-villa"]');
cas("sans annonce.carte, la première photo", geneve.cartes["geneve-attique"] === "geneve-attique-01.jpg");
cas("un bien masqué y est, photos et carte", geneve.cartes["troinex-loft"] === "troinex-loft-01.jpg" && !!geneve.photos["troinex-loft-01.jpg"]);
cas("ni mandat hors marché (affiché ou masqué), ni archivé, ni bien sans photo",
  !["geneve-confidentiel", "cologny-parc", "geneve-archive", "geneve-sans-photo"].some((s) => s in geneve.cartes)
  && !["geneve-confidentiel-01.jpg", "cologny-parc-01.jpg", "geneve-archive-01.jpg"].some((n) => n in geneve.photos));
cas("chaque site n'a que ses biens", !("marbella-villa" in geneve.cartes) && !Object.keys(geneve.videos).length
  && Object.keys(marbella.cartes).every((s) => s.startsWith("marbella-")) && Object.keys(marbella.photos).every((n) => n.startsWith("marbella-")));
cas("les vidéos de chaque bien, sous leur nom, même sans leur slug", JSON.stringify(marbella.videos["marbella-villa-aguila.mp4"]) === '["marbella-villa-aguila-monte-halcones"]');
cas("une vidéo partagée par deux biens est rattachée aux deux",
  JSON.stringify(marbella.videos["marbella-casa-blanche.mp4"]) === '["marbella-casa-blanche","marbella-casa-blanche-aldea-blanca"]');
cas("pas un lien externe", JSON.stringify(Object.keys(marbella.videos).sort()) === '["marbella-casa-blanche.mp4","marbella-villa-aguila.mp4"]');
cas("les documents de la gestion, d'un bien affiché comme d'un bien masqué",
  JSON.stringify(marbella.documents["marbella-casa-blanche-aldea-blanca-plan-71in.pdf"]) === '["marbella-casa-blanche-aldea-blanca"]'
  && JSON.stringify(geneve.documents) === '{"troinex-loft-bs8-studio-fdr-2024-afei.pdf":["troinex-loft"]}');
cas("clés triées, même fichier d'une construction à l'autre", manifestes.suisse.stable && manifestes.marbella.stable
  && JSON.stringify(Object.keys(geneve.cartes)) === JSON.stringify(Object.keys(geneve.cartes).sort())
  && manifestes.suisse.texte.indexOf('"cartes"') < manifestes.suisse.texte.indexOf('"photos"'));

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
