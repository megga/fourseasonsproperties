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

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
