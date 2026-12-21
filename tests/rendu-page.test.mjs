// La page entière d'un site en JavaScript (templates/myproperties/rendu/page.mjs et tete.mjs) : l'en-tête, les
// biens d'un site, les marques de l'habillage, les réécritures de la page entière. La garde à l'octet près, sur toutes
// les pages des trois sites : tests/rendu-identique.test.mjs.
//
// Les cas piégés passent la même annonce par les scripts Python (fiche(), puis les réécritures de main(),
// logos_de_ville(), versionne(), puis nettoie_page() et remplace_chemins() de la mise en ligne) : ils demandent
// Python avec beautifulsoup4 4.15.0 ($PYTHON, sinon python3). Les autres cas n'en ont pas
// besoin, ni de la référence.
//
// Usage : node tests/rendu-page.test.mjs

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { tete, biensDuSite } from "../templates/myproperties/rendu/tete.mjs";
import { pageFiche, pageAccueil, remplir, reecrire, remplaceChemins, attributsTaux, commeBeautifulSoup, ANCIEN } from "../templates/myproperties/rendu/page.mjs";

const RACINE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const HABILLAGE = path.join(RACINE, "templates", "myproperties", "rendu", "habillage");
const HABILLAGES = {};
for (const nom of ["fiche.fr", "fiche.en", "accueil.fr", "accueil.en"]) HABILLAGES[`${nom}.html`] = (await import(path.join(HABILLAGE, `${nom}.mjs`))).default;
const lireHabillage = (nom) => HABILLAGES[nom];

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

const H = lireHabillage("accueil.fr.html");
const H_EN = lireHabillage("accueil.en.html");
const H_FICHE = lireHabillage("fiche.en.html");
const H_FICHE_FR = lireHabillage("fiche.fr.html");

const GENEVE = {
  cle: "geneve", domaine: "fspgeneva.com", devise: "CHF", localites: null, lieu: "commune", chiffres: ["ch", "sdb", "hab", "ter"],
  accroche: true, carte_quartier: false, titre: { fr: "Accueil - Four Seasons Properties", en: "Home - Four Seasons Properties" },
  h1: { fr: "Nos biens", en: "Our properties" }, phrase: "Where Swiss Elegance Meets Luxury Real Estate", bienvenue: null,
  logo: "/images/charte/logo-dark-mode-geneve.svg", ville: "geneve", taux: { date: "2026-11-16", EUR: 0.9244, AED: 0.22854 },
  quartiers: {}, nomClient: "Four Seasons Properties", communes: { Genève: "Geneva" },
  empreintes: { "/css/myproperties-marbella.css": "0123456789", "/js/motion.js": "abcdefabcd" },
  apercu: "/images/charte/apercu.jpg?v=abcdef12", chemins: { "images/65c6430049c98f265932990f_favicon.svg": "images/charte/favicon.svg" },
};
const MARBELLA = {
  ...GENEVE, cle: "marbella", domaine: "fspmarbella.com", devise: "EUR", localites: ["marbella"], lieu: "quartier", carte_quartier: true,
  titre: { fr: "Marbella - Four Seasons Properties", en: "Marbella - Four Seasons Properties" },
  h1: { fr: "Les biens de Marbella", en: "Properties in Marbella" }, phrase: "Where Spanish Elegance Meets Luxury Real Estate",
  bienvenue: { video: "marbella-bienvenue-1080.mp4", video_mobile: "marbella-bienvenue-720.mp4", affiche: "marbella-villa-sienna-01.jpg" },
  logo: "/images/charte/logo-dark-mode-marbella.svg", ville: "marbella",
};

const PUBLIC_GE = {
  slug: "cologny-villa-test", titre: "Villa Test", localite: "Genève", localite_slug: "geneve", prix: "CHF 5’000’000", transaction: "vente",
  categorie: "Maison", categorie_slug: "villas", reference: "R1", adresse: "Chemin X, Genève", accroche: "Une villa au bord du lac",
  description: ["Un paragraphe."], details: [["Chambres", "5"], ["Surface habitable", "400 m²"]],
  photos: [["cologny-villa-test-01.jpg", "Photo 1"], ["cologny-villa-test-02.jpg", "Photo 2"]],
  en: { titre: "Test villa", accroche: "A lakeside villa", description: ["A paragraph."], details: ["", ""], photos: ["", ""] },
};
const PRIVE_GE = { ...PUBLIC_GE, slug: "cologny-mandat-confidentiel", prive: true, prix: "Confidentiel" };
const PUBLIC_MB = { ...PUBLIC_GE, slug: "marbella-villa-test", localite: "Marbella", localite_slug: "marbella", details: [["Quartier", "Sierra Blanca"]] };
const PRIVE_MB = { ...PUBLIC_MB, slug: "marbella-mandat-confidentiel", prive: true };

// Les cas du plan.
cas("sans photo, pas de fiche", !biensDuSite([{ slug: "a", localite_slug: "cologny", photos: [] }], GENEVE).length);
cas("un mandat privé a sa fiche à Genève, pas à Marbella", biensDuSite([PRIVE_GE], GENEVE).length === 1 && !biensDuSite([PRIVE_MB], MARBELLA).length);
cas("un mandat privé n'a pas de carte", !pageAccueil(H, [PRIVE_GE, PUBLIC_GE], "fr", GENEVE).includes(PRIVE_GE.slug));
cas("le titre de l'onglet", tete(PUBLIC_GE, "fr", GENEVE).titre === `${PUBLIC_GE.titre}, ${PUBLIC_GE.localite} - Four Seasons Properties`);
cas("aucune marque oubliée", !/\{\{/.test(pageFiche(H_FICHE, PUBLIC_GE, "en", GENEVE)));

// L'en-tête.
const t = tete(PUBLIC_GE, "en", GENEVE);
cas("en anglais, le titre traduit et la commune en anglais", t.titre === "Test villa, Geneva - Four Seasons Properties" && t.nom === "Test villa, Geneva");
cas("en anglais, la description est l'accroche anglaise", t.description === "A lakeside villa" && tete(PUBLIC_GE, "fr", GENEVE).description === PUBLIC_GE.accroche);
cas("canonical, hreflang et image en adresses absolues du site", t.canonique === "https://fspgeneva.com/en/property/cologny-villa-test"
  && t.alternats.fr === "https://fspgeneva.com/property/cologny-villa-test" && t.image === "https://fspgeneva.com/images/cologny-villa-test-01.jpg");
cas("sans traduction anglaise, le français", tete({ ...PUBLIC_GE, en: {} }, "en", GENEVE).titre === "Villa Test, Genève - Four Seasons Properties");
cas("une accroche qui est aussi un paragraphe : la dernière traduction l'emporte, comme la table de Python",
  tete({ ...PUBLIC_GE, description: [PUBLIC_GE.accroche], en: { ...PUBLIC_GE.en, description: ["Autre"] } }, "en", GENEVE).description === "Autre");
cas("une description anglaise d'un autre découpage ne se traduit pas paragraphe par paragraphe",
  tete({ ...PUBLIC_GE, description: [PUBLIC_GE.accroche], en: { ...PUBLIC_GE.en, description: ["Autre", "Encore"] } }, "en", GENEVE).description === "A lakeside villa");

// Les biens d'un site.
cas("Marbella ne garde que ses localités", biensDuSite([PUBLIC_GE, PUBLIC_MB], MARBELLA).map((a) => a.slug).join() === PUBLIC_MB.slug);

// La page.
const fichePrive = pageFiche(H_FICHE_FR, PRIVE_GE, "fr", GENEVE);
cas("un mandat confidentiel ne s'indexe pas", fichePrive.includes('<meta content="noindex, nofollow, noarchive" name="robots"/>')
  && !pageFiche(H_FICHE_FR, PUBLIC_GE, "fr", GENEVE).includes("noindex"));
cas("un site en CHF n'a ni taux ni script de devise", attributsTaux(GENEVE) === "" && !fichePrive.includes("myproperties-devise.js"));
cas("un site en EUR porte son taux et son script de devise", attributsTaux(MARBELLA) === ' data-devise="EUR" data-taux-chf="0.9244" data-taux-date="16.11.2026"'
  && pageFiche(H_FICHE_FR, PUBLIC_MB, "fr", MARBELLA).includes('<html data-devise="EUR" data-taux-chf="0.9244" data-taux-date="16.11.2026" lang="fr">')
  && pageFiche(H_FICHE_FR, PUBLIC_MB, "fr", MARBELLA).includes('src="/js/myproperties-devise.js"></script></body></html>'));
const neuves = { ...GENEVE, empreintes: { ...GENEVE.empreintes, "/css/myproperties-marbella.css": "fedcba9876" } };
const ficheNeuve = pageFiche(H_FICHE_FR, PUBLIC_GE, "fr", neuves);
const accueilNeuf = pageAccueil(H, [PUBLIC_GE], "fr", neuves);
cas("une empreinte changée dans SiteRendu : la nouvelle partout, aucune trace de l'ancienne",
  [ficheNeuve, accueilNeuf].every((p) => p.includes('href="/css/myproperties-marbella.css?v=fedcba9876"') && !p.includes("0123456789"))
  && ![H_FICHE_FR, H, H_FICHE, H_EN].some((h) => /\?v=/.test(h)));
cas("les empreintes du site", fichePrive.includes('href="/css/myproperties-marbella.css?v=0123456789"') && fichePrive.includes('src="/js/motion.js?v=abcdefabcd"'));
const accueilMb = pageAccueil(H_EN, [PUBLIC_MB], "en", MARBELLA);
cas("l'accueil : titre, aperçu, écran de bienvenue, logo de la ville", accueilMb.includes("<title>Marbella - Four Seasons Properties</title>")
  && accueilMb.includes('<meta content="https://fspmarbella.com/images/charte/apercu.jpg?v=abcdef12" property="og:image"/>')
  && accueilMb.includes('<h2 id="mb-bienvenue-titre">Where Spanish Elegance Meets Luxury Real Estate</h2>')
  && accueilMb.includes('src="/images/charte/logo-dark-mode-marbella.svg"') && accueilMb.includes('<link href="https://fspmarbella.com/en/" rel="canonical"/>'));
cas("l'accueil sans écran de bienvenue à Genève", !pageAccueil(H, [PUBLIC_GE], "fr", GENEVE).includes("mb-bienvenue"));

// Les marques : une seule passe, rien de ce qu'on y met n'est relu.
const aMarques = pageFiche(H_FICHE_FR, { ...PUBLIC_GE, description: ["Voir {{titre}} et {{corps}}, {{ ouvert"] }, "fr", GENEVE);
cas("un « {{ » du texte du client reste tel quel", aMarques.includes("Voir {{titre}} et {{corps}}, {{ ouvert") && aMarques.split("{{").length === 4);
cas("une marque sans valeur est une erreur", (() => { try { remplir("<p>{{absente}}</p>", {}); return false; } catch { return true; } })());
cas("un « {{ » de l'habillage hors marque est une erreur", (() => { try { remplir("<p>{{ x</p>", {}); return false; } catch { return true; } })());
cas("une valeur qui porte une marque n'est pas relue", remplir("{{a}}{{b}}", { a: "{{b}}", b: "x" }) === "{{b}}x");

// Les réécritures de la page entière.
cas("l'ancien domaine devient celui du site", reecrire(`<a href="${ANCIEN}/property/x">${ANCIEN}</a>`, MARBELLA) === '<a href="https://fspmarbella.com/property/x">https://fspmarbella.com</a>');
cas("le logo commun devient celui de la ville", reecrire("a/logo-dark-mode.svg b/logo-light-mode.svg c/logo-dark-mode-x.svg", GENEVE)
  === "a/logo-dark-mode-geneve.svg b/logo-light-mode-geneve.svg c/logo-dark-mode-x.svg");
cas("versionne : seulement entre guillemets", reecrire('"/js/motion.js" /js/motion.js "/js/motion.js?x"', GENEVE) === '"/js/motion.js?v=abcdefabcd" /js/motion.js "/js/motion.js?x"');
cas("remplace_chemins : un fichier renommé, même encodé", remplaceChemins("../images/65c6430049c98f265932990f_favicon.svg images/65c6430049c98f265932990f_fav%69con.svg", GENEVE.chemins)
  === "../images/charte/favicon.svg images/charte/favicon.svg");
cas("remplace_chemins : un fichier inconnu reste", remplaceChemins("images/65c6430049c98f265932990f_inconnu.svg", GENEVE.chemins) === "images/65c6430049c98f265932990f_inconnu.svg");

// L'écriture à la forme de BeautifulSoup.
cas("commeBeautifulSoup : attributs triés, valeurs vides, balises vides", commeBeautifulSoup('<div id="a" class="b" hidden><input type="text"/><svg viewBox="0 0 1 1"><path d="M1"/></svg><source src="x"></div>')
  === '<div class="b" hidden="" id="a"><input type="text"/><svg viewbox="0 0 1 1"><path d="M1"></path></svg><source src="x"/></div>');
cas("commeBeautifulSoup : entités et script", commeBeautifulSoup('<p title="a &amp; &quot;b&quot;">x &lt; y &#x27;z&#x27;</p><script>if(a<b){}</script>')
  === `<p title='a &amp; "b"'>x &lt; y 'z'</p><script>if(a<b){}</script>`);

// Les cas piégés : un lien vers l'ancien domaine, le logo commun, un chemin entre guillemets, un fichier du gabarit,
// dans une description et une légende. L'annonce est une vraie annonce (l'en-tête de sa page vient du gabarit), dont
// seuls la description et les légendes changent. Python et le rendu doivent sortir la même page.
const PYTHON = process.env.PYTHON || "python3";
const garde = await import("./rendu-identique.test.mjs");
garde.exigerBs4(PYTHON);
const objets = garde.objetsDonnee();
const tauxConfig = JSON.parse(fs.readFileSync(path.join(RACINE, "config", "myproperties-taux.json"), "utf8"));
const PIEGE = `Voir ${ANCIEN}/property/x & "${ANCIEN}" ; images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg ; "/js/motion.js" ; images/65c6430049c98f265932990f_favicon.svg ; {{titre}}`;
const BATIMENT = ["Année de rénovation", "Chauffage", "Type de chauffage", "Énergie", "Surface utile", "Surface de la terrasse", "Surface des terrasses",
  "Ascenseur", "Appartement indépendant", "Dépendance"];
const pieges = [["marbella", "fr"], ["geneve", "en"], ["dubai", "en"]].map(([site, langue]) => {
  const reelle = garde.annoncesDuSite(site, objets.annonces).find((a) => (a.photos || []).length > 1 && !a.prive);
  const photos = reelle.photos.map(([f, l], i) => [f, i === 1 ? `${l} ${PIEGE}` : l]);
  const description = [PIEGE, ["titre", PIEGE], ["liste", [PIEGE, "b"]]];
  // Les lignes du bâtiment (21.12.2026) s'affichent depuis le rendu JavaScript seul, que Python ne connaît pas : le cas
  // piégé les retire, il garde ce qu'il éprouve (les réécritures et les échappements).
  const garder = (reelle.details || []).map(([l]) => !BATIMENT.includes(l));
  const details = (reelle.details || []).filter((_, i) => garder[i]);
  const enDetails = reelle.en?.details ? reelle.en.details.filter((_, i) => garder[i]) : reelle.en?.details;
  const en = reelle.en ? { ...reelle.en, details: enDetails, description: [PIEGE, ["titre", PIEGE], ["liste", [PIEGE, "b"]]] } : reelle.en;
  return { site, destination: garde.DESTINATION[site], langue, annonce: { ...reelle, details, description, photos, en } };
});
const python = `
import importlib.util, json, os, shutil, sys, tempfile
RACINE = sys.argv[1]
MODELE = os.path.join(RACINE, "templates", "myproperties")
def module(nom, chemin, argv):
    sys.argv = argv
    spec = importlib.util.spec_from_file_location(nom, chemin)
    m = importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
    return m
sorties = []
for v in json.load(sys.stdin):
    tmp = tempfile.mkdtemp()
    try:
        SITE = module("site", os.path.join(RACINE, "scripts", "myproperties-site-marbella.py"), ["x", tmp, "--destination", v["destination"], "--hors-ligne"])
        MEL = module("mel", os.path.join(RACINE, "scripts", "myproperties-mise-en-ligne.py"), ["x", tmp])
        rel = ("en/" if v["langue"] == "en" else "") + "property/" + v["annonce"]["slug"] + ".html"
        for f in [rel] + [x.lstrip("/") for x in (SITE.FEUILLE, SITE.FEUILLE_FICHE, SITE.SCRIPT, SITE.MOTION, SITE.SCRIPT_MOTION, SITE.SCRIPT_HAUT, SITE.SCRIPT_DEVISE, SITE.SCRIPT_SESSION, SITE.SCRIPT_PHOTOS, SITE.GRILLE, SITE.CADENAS)]:
            os.makedirs(os.path.dirname(os.path.join(tmp, f)), exist_ok=True)
            shutil.copyfile(os.path.join(MODELE, f), os.path.join(tmp, f))
        quartiers = {} if SITE.PRINCIPAL else json.load(open(os.path.join(SITE.CLIENT_DOSSIER, "quartiers-" + v["destination"] + ".json"), encoding="utf-8"))["quartiers"]
        SITE.fiche(rel, v["annonce"], v["langue"], quartiers)
        SITE.ecrire(rel, SITE.lire(rel).replace(SITE.ANCIEN, SITE.NOUVEAU))
        SITE.logos_de_ville()
        SITE.versionne()
        sorties.append(MEL.remplace_chemins(MEL.nettoie_page(SITE.lire(rel), {}, rel), v["table"]))
    finally:
        shutil.rmtree(tmp)
print(json.dumps(sorties, ensure_ascii=False))
`;
const table = garde.tableDesChemins();
const attendues = JSON.parse(execFileSync(PYTHON, ["-c", python, RACINE], {
  encoding: "utf8", cwd: RACINE, env: { ...process.env, MAPBOX_TOKEN: "" }, maxBuffer: 64 * 1024 * 1024,
  input: JSON.stringify(pieges.map((p) => ({ destination: p.destination, langue: p.langue, annonce: p.annonce, table }))),
}));
pieges.forEach((p, i) => {
  const site = garde.siteRendu(p.site, { taux: tauxConfig, empreintes: garde.empreintesDuModele() });
  const rendu = pageFiche(lireHabillage(`fiche.${p.langue}.html`), p.annonce, p.langue, site);
  let j = 0;
  while (j < rendu.length && rendu[j] === attendues[i][j]) j++;
  if (rendu !== attendues[i]) {
    console.error(`  écart cas piégé ${p.site} ${p.langue} au caractère ${j}`);
    console.error(`    Python : ${attendues[i].slice(Math.max(0, j - 100), j + 100).replace(/\n/g, "\\n")}`);
    console.error(`    rendu  : ${rendu.slice(Math.max(0, j - 100), j + 100).replace(/\n/g, "\\n")}`);
  }
  const domaine = site.domaine;
  cas(`cas piégé ${p.site} ${p.langue} : la page de Python, à l'octet près, l'ancien domaine réécrit en ${domaine}`,
    rendu === attendues[i] && !rendu.includes(ANCIEN) && rendu.includes(`https://${domaine}/property/x`));
});

// ── Le taux, le plan du site, le manifeste, les cartes masquées (tâche 8) ──
{
  const { lireBce, attributsTaux: attributsDuTaux, flottant } = await import("../templates/myproperties/rendu/devises.mjs");
  const { planDuSite, manifeste, cartesCachees, texteCartesCachees, jsonPython } = await import("../templates/myproperties/rendu/page.mjs");
  const BCE = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
<Cube><Cube time='2026-12-16'><Cube currency='USD' rate='1.0512'/><Cube currency='JPY' rate='161.20'/><Cube currency='CHF' rate='0.9341'/></Cube></Cube>
</gesmes:Envelope>`;
  const t = lireBce(BCE);
  cas("lireBce : les cours de l'USD et du CHF, et la date", t.USD === 1.0512 && t.CHF === 0.9341 && t.date === "2026-12-16");
  const leve = (xml) => { try { lireBce(xml); return false; } catch { return true; } };
  cas("lireBce : un XML sans CHF lève une erreur", leve(BCE.replace(/<Cube currency='CHF'[^>]*\/>/, "")));
  cas("lireBce : un XML sans USD, sans date ou vide lève une erreur",
    leve(BCE.replace("currency='USD'", "currency='GBP'")) && leve(BCE.replace(/time='[^']*'/, "")) && leve("") && leve(undefined));
  cas("lireBce : un cours hors de 0,5 à 2 lève une erreur, comme Python le refuse", leve(BCE.replace("0.9341", "9.341")) && leve(BCE.replace("1.0512", "0.4")));
  cas("attributsTaux : un site en EUR, ses trois attributs",
    JSON.stringify(attributsDuTaux("EUR", { date: "2026-11-16", EUR: 0.9244, AED: 0.22854 }))
      === JSON.stringify({ "data-devise": "EUR", "data-taux-chf": "0.9244", "data-taux-date": "16.11.2026" }));
  cas("attributsTaux : un site en CHF, ou un taux sans la devise, rien",
    Object.keys(attributsDuTaux("CHF", { date: "2026-11-16", EUR: 0.9 })).length === 0 && Object.keys(attributsDuTaux("AED", { date: "2026-11-16", EUR: 0.9, AED: 0 })).length === 0);
  cas("flottant : str(float) de Python", flottant(0.22854) === "0.22854" && flottant(1) === "1" && flottant(0.00001) === "1e-05" && flottant(1e16) === "1e+16");

  cas("jsonPython : les séparateurs et les caractères de Python, clés triées par point de code",
    jsonPython({ b: [1, "é\"\n"], a: {}, "\uFB00": null, "\u{1D49C}": true }, true) === '{"a": {}, "b": [1, "é\\"\\n"], "\uFB00": null, "\u{1D49C}": true}');
  cas("jsonPython : sans tri, l'ordre d'insertion", jsonPython({ fr: {}, en: { z: "a", a: "z" } }) === '{"fr": {}, "en": {"z": "a", "a": "z"}}');

  const bien = (slug, autres = {}) => ({ slug, localite_slug: "geneve", photos: [[`${slug}.jpg`, ""]], ...autres });
  const plan = planDuSite([bien("a"), bien("a-b"), bien("prive", { prive: true }), bien("sans", { photos: [] })], GENEVE);
  const locs = [...plan.matchAll(/<loc>([^<]*)<\/loc>/g)].map((m) => m[1]);
  cas("planDuSite : l'accueil puis les fiches rangées comme leurs fichiers (a-b.html avant a.html), dans les deux langues",
    JSON.stringify(locs) === JSON.stringify(["https://fspgeneva.com/", "https://fspgeneva.com/en/", "https://fspgeneva.com/property/a-b",
      "https://fspgeneva.com/en/property/a-b", "https://fspgeneva.com/property/a", "https://fspgeneva.com/en/property/a"]));
  cas("planDuSite : ni mandat confidentiel, ni bien sans photo ; une ligne vide à la fin", !plan.includes("prive") && !plan.includes("/sans") && plan.endsWith("</urlset>\n"));
  cas("planDuSite : un autre site ne garde que ses localités",
    !planDuSite([bien("a"), bien("m", { localite_slug: "marbella" })], MARBELLA).includes("/property/a") && planDuSite([bien("m", { localite_slug: "marbella" })], MARBELLA).includes("https://fspmarbella.com/property/m"));

  const resume = (slug, autres = {}) => ({ slug, photos: [[`${slug}-01.jpg`, ""]], fichiers: { photos: [`${slug}-01.jpg`, `${slug}-02.jpg`], videos: [], documents: [] }, ...autres });
  const m = manifeste([
    resume("b", { carte: "b-carte.jpg", fichiers: { photos: ["b-01.jpg"], videos: ["v.mp4", "https://x.test/v.mp4", "a/b.mp4", ""], documents: ["b-x-0001.pdf"] } }),
    resume("a", { fichiers: { photos: ["a-01.jpg"], videos: ["v.mp4"], documents: [] } }),
    resume("prive", { prive: true }),
  ], [resume("masque"), resume("archivee", { archivee: true }), resume("sans", { photos: [] })]);
  cas("manifeste : les cartes, l'image de carte parmi les photos, une vidéo partagée, ni lien ni chemin ni nom vide",
    JSON.stringify(m.cartes) === JSON.stringify({ b: "b-carte.jpg", a: "a-01.jpg", masque: "masque-01.jpg" })
      && JSON.stringify(m.photos["b-carte.jpg"]) === '["b"]' && JSON.stringify(m.videos) === '{"v.mp4":["a","b"]}'
      && JSON.stringify(m.documents) === '{"b-x-0001.pdf":["b"]}');
  cas("manifeste : ni mandat confidentiel, ni archivé, ni bien masqué sans photo",
    !("prive" in m.cartes) && !("archivee" in m.cartes) && !("sans" in m.cartes));
  cas("manifeste : jsonPython(…, true) range les clés", jsonPython(m, true).startsWith('{"cartes": {"a": "a-01.jpg", "b": "b-carte.jpg", "masque": "masque-01.jpg"}, "documents": '));

  const masque = { ...PUBLIC_GE, slug: "masque-x", _recent: 4, titre: `L'été & "x"` };
  const c = cartesCachees([masque, { ...masque, slug: "masque-prive", prive: true }], GENEVE);
  cas("cartesCachees : une carte par langue, à la forme de Python (rang 1000, html.escape, chargement différé)",
    Object.keys(c.fr).join() === "masque-x" && Object.keys(c.en).join() === "masque-x"
      && c.fr["masque-x"].startsWith('<a class="mb-carte" href="property/masque-x" data-ordre="1000" ')
      && c.fr["masque-x"].includes('alt="L&#x27;été &amp; &quot;x&quot;" loading="lazy" decoding="async"/>') && c.fr["masque-x"].endsWith("</a>"));
  const leveTaux = (taux) => { try { attributsDuTaux("EUR", taux); return false; } catch { return true; } };
  cas("attributsTaux : un taux sans date, ou à la date illisible, lève comme Python",
    leveTaux({ EUR: 0.9 }) && leveTaux({ date: "2026-11", EUR: 0.9 }) && leveTaux({ date: 20261116, EUR: 0.9 }) && !leveTaux({ date: "2026-11-16", EUR: 0.9 }));

  // remplace_chemins() passe sur le texte JSON de cartes.json : un nom suivi de \" n'y est pas renommé, un nom suivi
  // d'une espace l'est. cartes_cachees() de Python puis remplace_chemins() de la mise en ligne, contre texteCartesCachees.
  const RENOMME = "65c6430049c98f265932990f_favicon.svg";
  const masqueChemin = { ...PUBLIC_GE, slug: "masque-chemin", carte: RENOMME, titre: `Vue images/${RENOMME} sur le lac`, _recent: 2 };
  const pythonChemins = [
    "import importlib.util, json, os, sys, tempfile",
    "donnee = json.load(sys.stdin)",
    "dossier = tempfile.mkdtemp()",
    "sys.argv = [sys.argv[0], dossier, '--destination', 'geneve', '--hors-ligne']",
    "def charge(nom, fichier):",
    "    spec = importlib.util.spec_from_file_location(nom, fichier)",
    "    module = importlib.util.module_from_spec(spec); spec.loader.exec_module(module)",
    "    return module",
    "SITE = charge('site', SCRIPT)",
    "SITE.objets = lambda: json.loads(json.dumps(donnee['objets']))",
    "SITE.cartes_cachees()",
    "MEL = charge('mel', MISE)",
    "print(MEL.remplace_chemins(open(os.path.join(dossier, 'cadenas/cartes.json'), encoding='utf-8').read(), donnee['table']), end='')",
  ].join("\n");
  const attenduChemins = execFileSync(PYTHON, ["-c",
    `SCRIPT = ${JSON.stringify(path.join(RACINE, "scripts", "myproperties-site-marbella.py"))}\nMISE = ${JSON.stringify(path.join(RACINE, "scripts", "myproperties-mise-en-ligne.py"))}\n${pythonChemins}`], {
    encoding: "utf8", cwd: RACINE, env: { ...process.env, MAPBOX_TOKEN: "" },
    input: JSON.stringify({ objets: { annonces: [], masquees: [masqueChemin] }, table: GENEVE.chemins }),
  });
  const renduChemins = texteCartesCachees([masqueChemin], GENEVE);
  cas("texteCartesCachees : remplace_chemins sur le texte JSON, comme Python (src laissé, titre renommé)",
    renduChemins === attenduChemins && renduChemins.includes(`images/${RENOMME}\\"`) && renduChemins.includes("Vue images/charte/favicon.svg sur"));
  cas("cartesCachees : rien pour un site sans bien masqué", jsonPython(cartesCachees([], MARBELLA)) === '{"fr": {}, "en": {}}');
}

// La mise en ligne écrit rendu/deploiement.mjs (l'empreinte du code du rendu) et ne touche à rien d'autre sous rendu/.
{
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "mp-mise-en-ligne-"));
  const modele = path.join(RACINE, "templates", "myproperties", "rendu");
  fs.cpSync(modele, path.join(dossier, "rendu"), { recursive: true });
  const miseEnLigne = () => {
    execFileSync(PYTHON, [path.join(RACINE, "scripts", "myproperties-mise-en-ligne.py"), dossier], { encoding: "utf8", cwd: RACINE });
    return (/CODE_DU_RENDU = "([0-9a-f]{12})"/.exec(fs.readFileSync(path.join(dossier, "rendu", "deploiement.mjs"), "utf8")) || [])[1];
  };
  const premier = miseEnLigne();
  const memesFichiers = fs.readdirSync(modele, { recursive: true }).filter((f) => f.endsWith(".mjs") && f !== "deploiement.mjs")
    .every((f) => fs.readFileSync(path.join(modele, f), "utf8") === fs.readFileSync(path.join(dossier, "rendu", f), "utf8"));
  cas("mise en ligne : rendu/deploiement.mjs porte l'empreinte du code du rendu, le reste de rendu/ intact", !!premier && memesFichiers);
  cas("…la même empreinte pour le même code", miseEnLigne() === premier);
  fs.appendFileSync(path.join(dossier, "rendu", "fiche.mjs"), "\n// une correction\n");
  cas("…une autre dès qu'un fichier du rendu change", miseEnLigne() !== premier);
  // Un chemin d'image à renommer dans rendu/ : laissé tel quel, et la vérification arrête la mise en ligne.
  const ancien = "images/" + "a".repeat(24) + "_logo.svg";
  fs.mkdirSync(path.join(dossier, "images"));
  fs.writeFileSync(path.join(dossier, ancien), "<svg/>");
  const piege = `export default "${ancien}";\n`;
  fs.writeFileSync(path.join(dossier, "rendu", "piege.mjs"), piege);
  let refusee = false;
  try { execFileSync(PYTHON, [path.join(RACINE, "scripts", "myproperties-mise-en-ligne.py"), dossier], { encoding: "utf8", cwd: RACINE, stdio: "pipe" }); } catch { refusee = true; }
  cas("…rendu/ n'est jamais réécrit : un chemin à renommer y reste, et la mise en ligne s'arrête",
    refusee && fs.readFileSync(path.join(dossier, "rendu", "piege.mjs"), "utf8") === piege && fs.existsSync(path.join(dossier, "images", "charte", "logo.svg")));
  fs.rmSync(dossier, { recursive: true, force: true });
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
for (const e of echecs) console.log(`  ÉCHEC : ${e}`);
if (echecs.length) process.exit(1);
