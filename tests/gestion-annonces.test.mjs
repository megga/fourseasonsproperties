// Créer, supprimer, ajouter photos et PDF — depuis la gestion et par Alix.
//
// Ces cas passent par le worker entier, avec une fausse API GitHub et un faux
// bucket R2 (tests/gestion-faux.mjs). Ils gardent trois choses : les droits
// (un courtier, ses annonces ; la clé d'Alix, seulement pour les comptes
// prévus), la donnée (qui doit rester générable : facettes recomptées, liste
// R2 à jour, forme bilingue) et les fichiers (servis derrière les portes).
//
// Usage : node tests/gestion-annonces.test.mjs, puis SOURCE=d1 node tests/gestion-annonces.test.mjs
// (les mêmes cas sur la donnée dans D1).

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// La source de la donnée : « git » (le dépôt, par l'API GitHub) ou « d1 ».
const SOURCE = process.env.SOURCE === "d1" ? "d1" : "git";
const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const { fauxGithub: fauxGithubCommun, liaisonsD1, fauxR2, fauxGemini, JPEG, PNG, PDF, BIEN_ESSAI, siteDeTest } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));
const fauxGithub = (racine, options) => fauxGithubCommun(racine, { source: SOURCE, ...options });
// Une copie du site dont le seul mandat protégé est le bien d'essai : les cas off-market ne
// dépendent pas des biens que Greg rend publics ou privés (20.11.2026).
const SITE = siteDeTest(path.join(RACINE, "templates", "myproperties"));
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { resumeAnglais } = await import(pathToFileURL(path.join(SITE, "gestion", "annonces.mjs")));

const ORIGINE = "https://fspgeneva.com";
// La gestion a son adresse : le site lui-même ne la sert plus à un navigateur.
const GESTION = "https://gestion.fourseasonsproperties.ch";
const MDP = "mot-de-passe-de-test";
const HASH = await fabriquerHash(MDP);
const CLE = "k".repeat(40);
const COMPTES = [
  { courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: HASH },
  { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch", role: "courtier", hash: HASH },
  { courtier: "camille-mermoud", email: "camille@fourseasonsproperties.ch", role: "courtier", hash: HASH },
  // Un admin sans fiche de courtier, comme le compte de Julien en production.
  { courtier: "julien", email: "julien@essai.test", role: "admin", hash: HASH },
];
const R2 = fauxR2();

function env(extra = {}) {
  return {
    GESTION_COMPTES: JSON.stringify(COMPTES),
    GESTION_SECRET: "s".repeat(40),
    GESTION_GITHUB_TOKEN: "jeton",
    GEMINI_API_KEY: "g".repeat(30),
    GESTION_ALIX_CLE: CLE,
    GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch, lea@fourseasonsproperties.ch",
    MYPROPERTIES_ACCES: "preversion",
    PHOTOS: R2,
    ...liaisonsD1(),
    ...extra,
    ASSETS: { fetch: () => new Response("absent", { status: 404 }) },
  };
}

const versGestion = (chemin) => chemin === "/gestion" || chemin.startsWith("/gestion/") || chemin.startsWith("/api/gestion/");
const req = (chemin, options = {}) => new Request((versGestion(chemin) ? GESTION : ORIGINE) + chemin, options);
const alix = (email = "gl@fourseasonsgroup.ch", cle = CLE) => ({ Authorization: `Bearer ${cle}`, "X-Gestion-Compte": email });

async function appel(chemin, { methode = "GET", entetes = {}, corps, e = env() } = {}) {
  const json = corps && !(corps instanceof FormData) && !(corps instanceof Uint8Array);
  const r = await worker.fetch(req(chemin, {
    method: methode,
    headers: { ...(json ? { "Content-Type": "application/json" } : {}), ...entetes },
    body: corps == null ? undefined : json ? JSON.stringify(corps) : corps,
  }), e);
  return { status: r.status, corps: await r.json().catch(() => null) };
}

async function connecter(email) {
  const r = await worker.fetch(req("/gestion/connexion", { method: "POST", body: new URLSearchParams({ email, pass: MDP }) }), env());
  return { Cookie: (r.headers.get("Set-Cookie") || "").split(";")[0], Origin: GESTION };
}

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

const NOUVELLE = {
  titre: "Villa contemporaine au bord du lac", accroche: "Une villa lumineuse face au Léman.",
  description: ["Premier paragraphe.", ["titre", "Atouts"], ["liste", ["Piscine", "Vue lac"]]],
  adresse: "1223 Cologny, Genève", localite: "cologny", categorie: "Villa", transaction: "vente",
  prix: { montant: 12500000, devise: "CHF" }, surface: 1450, chambres: 5, sdb: 4, parkings: 3,
  equipements: ["pool", "garden"],
  en: { titre: "Contemporary lakeside villa", accroche: "A bright villa facing Lake Geneva.", adresse: "1223 Cologny, Geneva",
        description: ["First paragraph.", ["titre", "Highlights"], ["liste", ["Pool", "Lake view"]]] },
};

// ── Alix : la clé ──────────────────────────────────────────────
console.log("— la clé d'Alix —");
let gh = fauxGithub(RACINE);
cas("la clé et un compte prévu ouvrent l'API", (await appel("/api/gestion/resume", { entetes: alix() })).status === 200);
cas("une mauvaise clé est refusée", (await appel("/api/gestion/resume", { entetes: alix(undefined, "x".repeat(40)) })).status === 401);
cas("un compte absent de GESTION_ALIX_COMPTES est refusé, même avec la clé",
  (await appel("/api/gestion/resume", { entetes: alix("camille@fourseasonsproperties.ch") })).status === 401);
cas("sans adresse de compte, la clé seule n'ouvre rien",
  (await appel("/api/gestion/resume", { entetes: { Authorization: `Bearer ${CLE}` } })).status === 401);
cas("sans GESTION_ALIX_CLE, aucune clé n'ouvre rien",
  (await appel("/api/gestion/resume", { entetes: alix(), e: env({ GESTION_ALIX_CLE: "" }) })).status === 401);
cas("une clé trop courte ne s'active pas",
  (await appel("/api/gestion/resume", { entetes: alix(undefined, "court"), e: env({ GESTION_ALIX_CLE: "court" }) })).status === 401);
let res = await appel("/api/gestion/resume", { entetes: alix("lea@fourseasonsproperties.ch") });
cas("Alix a les droits du compte au nom duquel elle agit",
  res.corps.moi.courtier === "lea-frossard" && res.corps.moi.role === "courtier" && res.corps.moi.via === "alix");
cas("le résumé donne communes, types et équipements possibles",
  res.corps.choix.communes.some((c) => c.slug === "marbella") && res.corps.choix.categories.includes("Villa")
  && res.corps.annonces.length === gh.donnees().annonces.length && !JSON.stringify(res.corps).includes("cle_acces"));
{
  // Les chiffres en nombres, pour la recherche par critères d'Alix (chercher_biens).
  const parSlug = (slug) => res.corps.annonces.find((a) => a.slug === slug);
  const demeure = parSlug("cologny-demeure-de-prestige-vue-lac");
  const louee = res.corps.annonces.find((a) => /\/mois$/.test(a.prix));
  const chiffree = res.corps.annonces.find((a) => /^CHF [\d’]+\.-$/.test(a.prix));
  cas("le résumé donne prix, chambres, surface, terrain et équipements en nombres",
    demeure.montant === (/\d/.test(demeure.prix) ? Number(demeure.prix.replace(/[^\d]/g, "")) : null) && demeure.chambres === 6 && demeure.pieces === 18 && demeure.surface === 960 && demeure.terrain === 3000
    && demeure.equipements.includes("pool") && demeure.transaction === "vente"
    && louee.periode === "mois" && louee.montant === Number(louee.prix.split("/")[0].replace(/[^\d]/g, "")) && louee.devise === "CHF"
    && chiffree.montant === Number(chiffree.prix.replace(/[^\d]/g, "")) && chiffree.periode === null);
}

// ── Créer ──────────────────────────────────────────────────────
console.log("\n— créer —");
gh = fauxGithub(RACINE);
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: NOUVELLE } });
let creee = gh.donnees().annonces.find((a) => a.slug === res.corps?.annonce?.slug);
cas("Alix crée une annonce au nom de Grégory", res.status === 201 && !!creee && gh.commits.length === 1);
cas("le commit dit qui et par où", gh.commits[0].author.name === "Grégory Lyonnet" && /par Alix \(WhatsApp\)/.test(gh.commits[0].message));
cas("elle porte le jour et l'heure de son ajout (la gestion montre les dernières en premier)", /^\d{4}-\d\d-\d\dT/.test(creee?.ajoutee || ""));
// Les slugs attendus se déduisent de la donnée : ces tests tournent aussi
// dans le déploiement, sur les vraies annonces.
const BASE = "cologny-villa-contemporaine-au-bord-du-lac";
cas("le slug part de la commune et du titre", creee.slug.startsWith(BASE) && !fauxGithub(RACINE).donnees().annonces.some((a) => a.slug === creee.slug));
cas("la commune, la facette et le courtier suivent la donnée du site",
  creee.localite === "Cologny" && creee.localite_slug === "cologny" && creee.categorie_slug === "villas" && creee.courtier === "gregory-lyonnet");
cas("prix, chiffres clés et détails s'écrivent dans les deux langues",
  creee.prix === "CHF 12’500’000.-" && creee.en.prix === "CHF 12,500,000"
  && creee.cles[0] === "1’450 m²" && creee.en.cles[0] === "1,450 m²"
  && creee.details.length === creee.en.details.length && creee.details[0][0] === "Type");
cas("la description garde sa forme bilingue", JSON.stringify(creee.en.description[2]) === '["liste",["Pool","Lake view"]]');
cas("sans photo, l'annonce n'est pas encore en ligne et les facettes ne bougent pas",
  creee.photos.length === 0 && res.corps.enLigne === false
  && gh.donnees().facettes.find((f) => f.valeur === "cologny").en.resume === fauxGithub(RACINE).donnees().facettes.find((f) => f.valeur === "cologny").en.resume);
gh = fauxGithub(RACINE);
const premier = (await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: NOUVELLE } })).corps.annonce.slug;
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: NOUVELLE } });
cas("un même titre dans la même commune reçoit un slug distinct",
  res.corps.annonce.slug !== premier && res.corps.annonce.slug.startsWith(BASE + "-"));
const mauvaises = [
  ["une commune qui n'existe pas en Suisse", { localite: "Colonier" }],
  ["un nom porté par plusieurs communes, sans canton", { localite: "Buchs" }],
  ["une commune hors de Suisse, sans confirmation", { localite: "Sainte-Ondine-sur-Lune" }],
  ["un type inconnu", { categorie: "Yacht" }],
  ["une devise inconnue", { prix: { montant: 5, devise: "USD" } }],
  ["une adresse anglaise manquante", { en: { ...NOUVELLE.en, adresse: "" } }],
  ["un équipement inconnu", { equipements: ["jacuzzi"] }],
];
gh = fauxGithub(RACINE);
for (const [nom, champs] of mauvaises) {
  cas(`refusé : ${nom}`, (await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: { ...NOUVELLE, ...champs } } })).status === 400);
}
cas("un refus n'écrit rien", gh.commits.length === 0);
// L'anglais se traduit à la création : le français seul suffit (gestion/traduction.mjs).
console.log("\ntraduction à la création :");
const gemini = fauxGemini();
gh = fauxGithub(RACINE);
const { en: _sansAnglais, ...FRANCAIS } = NOUVELLE;
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: FRANCAIS } });
let traduite = gh.donnees().annonces.find((a) => a.slug === res.corps.annonce?.slug);
cas("le français seul suffit : titre, accroche, description et adresse sont traduits",
  res.status === 201 && traduite.en.titre === "EN: " + NOUVELLE.titre && traduite.en.accroche === "EN: " + NOUVELLE.accroche
  && traduite.en.adresse === "EN: " + NOUVELLE.adresse && traduite.en.description.length === 3);
cas("l'anglais garde les blocs du français (paragraphe, intertitre, liste)",
  traduite.en.description[0] === "EN: Premier paragraphe." && traduite.en.description[1][0] === "titre" && traduite.en.description[2][1].join("|") === "EN: Piscine|EN: Vue lac");
gemini.appels.length = 0;
gh = fauxGithub(RACINE);
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: NOUVELLE } });
cas("un anglais déjà donné (Alix) n'est pas retraduit", res.status === 201 && gemini.appels.length === 0
  && gh.donnees().annonces.find((a) => a.slug === res.corps.annonce.slug).en.titre === NOUVELLE.en.titre);
gh = fauxGithub(RACINE);
gemini.panne = true;
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: FRANCAIS } });
cas("une traduction en panne : rien n'est créé, la gestion le dit", res.status === 502 && gh.commits.length === 0 && /traduction/i.test(res.corps.erreur));
gemini.panne = false;
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: FRANCAIS }, e: env({ GEMINI_API_KEY: "" }) });
cas("sans clé de traduction : message clair, rien de créé", res.status === 502 && /pas réglée/.test(res.corps.erreur) && gh.commits.length === 0);
// Une annonce qui naît en anglais (Greg, 10.12.2026) : l'anglais reçu est « main », le français se traduit de l'anglais.
gh = fauxGithub(RACINE);
gemini.appels.length = 0;
gemini.sens.length = 0;
// L'adresse vient de l'écran, en français, quelle que soit la langue d'origine : elle se traduit vers l'anglais.
const ANGLAISE = { ...FRANCAIS, langueOrigine: "en", titre: NOUVELLE.en.titre, accroche: NOUVELLE.en.accroche, adresse: NOUVELLE.adresse, description: NOUVELLE.en.description };
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: ANGLAISE } });
traduite = gh.donnees().annonces.find((a) => a.slug === res.corps.annonce?.slug);
cas("créée en anglais : l'anglais reçu reste tel quel, le français se traduit de l'anglais",
  res.status === 201 && gemini.sens.join() === "en-fr,fr-en" && !("adresse" in gemini.appels[0]) && traduite.langueOrigine === "en"
  && traduite.en.titre === NOUVELLE.en.titre && traduite.titre === "FR: " + NOUVELLE.en.titre
  && traduite.description[2][1].join("|") === "FR: Pool|FR: Lake view" && traduite.en.description[0] === "First paragraph.");
cas("créée en anglais : l'adresse reste française et se traduit vers l'anglais",
  traduite.adresse === NOUVELLE.adresse && traduite.en.adresse === "EN: " + NOUVELLE.adresse);
cas("créée en anglais : tout l'anglais est « main »", traduite.en.origine?.titre === "main" && traduite.en.origine.accroche === "main"
  && traduite.en.origine.description.join() === "main,main,main" && !traduite.en.revoir && res.corps.annonce.en.origine.titre === "main");
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: { ...ANGLAISE, langueOrigine: "de" } } });
cas("une langue d'origine inconnue est refusée", res.status === 400);
gh = fauxGithub(RACINE);
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: FRANCAIS } });
traduite = gh.donnees().annonces.find((a) => a.slug === res.corps.annonce?.slug);
cas("créée en français : pas de langue d'origine écrite, tout est « auto »", res.status === 201 && !("langueOrigine" in traduite) && !traduite.en.origine);
gh = fauxGithub(RACINE);
// Une commune de Suisse que le site ne connaît pas encore : la première annonce la crée.
console.log("\ncommunes nouvelles :");
const refus = async (champs) => (await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: { ...NOUVELLE, ...champs } } })).corps.erreur || "";
cas("« Colonier » : refusé, avec la commune proche", /Peut-être : .*Cologny/.test(await refus({ localite: "Colonier" })));
cas("« Buchs » : refusé, avec les cantons", /Buchs \(AG\), Buchs \(SG\)/.test(await refus({ localite: "Buchs" })) && /Précisez le canton/.test(await refus({ localite: "Buchs" })));
gh = fauxGithub(RACINE);
// Ces tests tournent aussi sur la vraie donnée : la commune nouvelle est la première de la liste que le site n'a pas encore.
const { slugCommune } = await import(pathToFileURL(path.join(SITE, "gestion", "communes.mjs")));
const connues = new Set(gh.donnees().facettes.filter((f) => f.champ === "localite_slug").map((f) => f.valeur));
const NOUVELLE_COMMUNE = ["Collonge-Bellerive", "Anières", "Hermance", "Jussy", "Meinier", "Presinge", "Choulex", "Gy"].find((n) => !connues.has(slugCommune(n)));
const SLUG_COMMUNE = slugCommune(NOUVELLE_COMMUNE);
const facettesAvant = gh.donnees().facettes.length;
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: { ...NOUVELLE, localite: NOUVELLE_COMMUNE.replace(/-/g, " ").toLowerCase() } } });
let commune = gh.donnees().facettes.find((f) => f.valeur === SLUG_COMMUNE);
cas(`une commune de Suisse nouvelle (${NOUVELLE_COMMUNE}) : l'annonce est créée et la commune avec elle, nommée comme la liste officielle`,
  res.status === 201 && res.corps.communeCreee === NOUVELLE_COMMUNE && res.corps.annonce.localite === NOUVELLE_COMMUNE
  && res.corps.annonce.localite_slug === SLUG_COMMUNE && gh.donnees().facettes.length === facettesAvant + 1
  && commune.chemin === `property-location/${SLUG_COMMUNE}.html` && commune.amorce === "Biens à"
  && commune.en.nom === NOUVELLE_COMMUNE && /^Four Seasons Properties /.test(commune.en.resume)
  && gh.commits.at(-1).message.includes(`commune nouvelle : ${NOUVELLE_COMMUNE}`));
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: { ...NOUVELLE, localite: SLUG_COMMUNE } } });
cas("…la suivante y entre sans recréer la commune", res.status === 201 && !res.corps.communeCreee && gh.donnees().facettes.length === facettesAvant + 1);
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: { ...NOUVELLE, localite: "Corsier (GE)" } } });
cas("un nom officiel avec canton retrouve la commune du site (« Corsier (GE) » : Corsier)", res.status === 201 && res.corps.annonce.localite_slug === "corsier" && !res.corps.communeCreee);
const buchsConnue = connues.has("buchs-sg");
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: { ...NOUVELLE, localite: "Buchs SG" } } });
cas("un homonyme avec son canton : à son nom complet", res.status === 201 && res.corps.annonce.localite_slug === "buchs-sg" && (buchsConnue || res.corps.communeCreee === "Buchs (SG)"));
const annecyConnue = connues.has("annecy");
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: { ...NOUVELLE, localite: "Annecy", hors_suisse: true } } });
cas("hors de Suisse, confirmé : tel qu'écrit", res.status === 201 && res.corps.annonce.localite_slug === "annecy" && (annecyConnue || res.corps.communeCreee === "Annecy"));
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: { ...NOUVELLE, localite: "Marbella", hors_suisse: true, quartier: "Nueva Andalucía" } } });
cas("Marbella : le quartier devient un détail, montré par son site à la place de l'adresse", res.status === 201
  && res.corps.annonce.localite_slug === "marbella" && res.corps.annonce.slug.startsWith("marbella-")
  && res.corps.annonce.details.some(([l, v]) => l === "Quartier" && v === "Nueva Andalucía"));
const lea = await connecter("lea@fourseasonsproperties.ch");
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: lea, corps: { champs: { ...NOUVELLE, courtier: "gregory-lyonnet" } } });
cas("un courtier crée depuis la gestion, toujours à son nom", res.status === 201 && res.corps.annonce.courtier === "lea-frossard");
// L'admin sans fiche de courtier, depuis le formulaire : la commune arrive par son nom (« Cologny »), pas son slug. Le
// courtier de la commune est trouvé par le slug (essai du 18.12.2026 : « Courtier inconnu. »).
const julien = await connecter("julien@essai.test");
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: julien, corps: { champs: { ...NOUVELLE, localite: "Cologny" } } });
cas("un admin sans fiche de courtier crée à Cologny : au nom du courtier de la commune",
  res.status === 201 && res.corps.annonce.courtier === "gregory-lyonnet", `${res.status} ${res.corps?.erreur || res.corps?.annonce?.courtier}`);
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: julien, corps: { champs: { ...NOUVELLE, localite: "Troinex" } } });
cas("…dans une commune qu'aucun courtier ne suit, sur un site à plusieurs courtiers : refusé, « Courtier inconnu. »",
  res.status === 400 && /Courtier inconnu\./.test(res.corps?.erreur || ""), `${res.status} ${res.corps?.erreur}`);
const location = { ...NOUVELLE, transaction: "location", prix: { montant: 5000, devise: "EUR", periode: "semaine" } };
res = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: location } });
cas("un loyer garde sa période", res.corps.annonce.prix === "EUR 5’000.-/semaine" && res.corps.annonce.en.prix === "EUR 5,000 / week");

// ── Photos ─────────────────────────────────────────────────────
console.log("\n— photos —");
gh = fauxGithub(RACINE);
const slug = (await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: NOUVELLE } })).corps.annonce.slug;
const avantFacettes = gh.donnees().facettes.find((f) => f.valeur === "cologny").en.resume;
res = await appel(`/api/gestion/annonces/${slug}/photos?legende=La%20fa%C3%A7ade&legende_en=The%20facade`, {
  methode: "POST", entetes: { ...alix(), "Content-Type": "image/jpeg" }, corps: JPEG,
});
creee = gh.donnees().annonces.find((a) => a.slug === slug);
cas("une photo s'ajoute, rangée dans R2 sous un nom neuf", res.status === 201 && R2.objets.has(creee.photos[0][0]) && creee.photos[0][0].startsWith(slug + "-01-"));
cas("la première photo devient la carte et met l'annonce en ligne", creee.carte === creee.photos[0][0] && res.corps.enLigne === true);
cas("les légendes vont dans les deux langues", creee.photos[0][1] === "La façade" && creee.en.photos[0] === "The facade");
cas("la photo entre dans la liste R2 du dépôt, dans le même commit",
  gh.r2().split("\n").includes(creee.photos[0][0]) && gh.commits.length === 2);
const apresFacettes = gh.donnees().facettes.find((f) => f.valeur === "cologny");
const publiees = gh.donnees().annonces.filter((a) => !a.prive && a.photos.length && a.localite_slug === "cologny").length;
cas("la facette de la commune se recompte en anglais",
  apresFacettes.en.resume !== avantFacettes && apresFacettes.en.resume === resumeAnglais(apresFacettes, publiees));
const lot = new FormData();
lot.append("fichier", new Blob([JPEG], { type: "image/jpeg" }), "a.jpg");
lot.append("fichier", new Blob([PNG], { type: "image/png" }), "b.png");
res = await appel(`/api/gestion/annonces/${slug}/photos`, { methode: "POST", entetes: alix(), corps: lot });
creee = gh.donnees().annonces.find((a) => a.slug === slug);
cas("plusieurs photos s'ajoutent en un seul commit", res.status === 201 && creee.photos.length === 3 && gh.commits.length === 3);
cas("chacune a son nom, son type et sa légende par défaut",
  creee.photos[2][0].endsWith(".png") && R2.objets.get(creee.photos[2][0]).type === "image/png"
  && creee.photos[2][1] === `${NOUVELLE.titre}, photo 3` && creee.en.photos[2] === `${NOUVELLE.en.titre}, photo 3`);
const legende = new FormData();
legende.append("fichier", new Blob([JPEG], { type: "image/jpeg" }), "c.jpg");
legende.append("legende", "Le salon");
legende.append("fichier", new Blob([JPEG], { type: "image/jpeg" }), "d.jpg");
legende.append("legende", "");
res = await appel(`/api/gestion/annonces/${slug}/photos`, { methode: "POST", entetes: alix(), corps: legende });
creee = gh.donnees().annonces.find((a) => a.slug === slug);
cas("une légende par photo, dans l'ordre ; sans légende, celle par défaut",
  res.status === 201 && creee.photos[3][1] === "Le salon" && creee.photos[4][1] === `${NOUVELLE.titre}, photo 5`);
const r2Avant = R2.objets.size;
res = await appel(`/api/gestion/annonces/${slug}/photos`, { methode: "POST", entetes: alix(), corps: PDF });
cas("un fichier qui n'est pas une image est refusé, sans rien déposer", res.status === 415 && R2.objets.size === r2Avant);
res = await appel(`/api/gestion/annonces/${slug}/photos`, { methode: "POST", entetes: alix(), corps: JPEG, e: env({ PHOTOS: undefined }) });
cas("sans liaison R2, le dépôt répond 503", res.status === 503);
const deGregory = gh.donnees().annonces.find((a) => a.courtier === "gregory-lyonnet");
res = await appel(`/api/gestion/annonces/${deGregory.slug}/photos`, { methode: "POST", entetes: alix("lea@fourseasonsproperties.ch"), corps: JPEG });
cas("un courtier n'ajoute pas de photo à l'annonce d'un autre, et rien n'est déposé", res.status === 403 && R2.objets.size === r2Avant);

// ── Ranger les photos : ordre, couverture, retrait ─────────────
console.log("\n— ranger les photos —");
const fichiersDe = (s) => gh.donnees().annonces.find((a) => a.slug === s).photos.map(([f]) => f);
const ranger = (s, avant, photos, entetes = alix()) => appel(`/api/gestion/annonces/${s}/photos`, { methode: "PUT", entetes, corps: { avant, photos } });

// Un bien d'origine : une vignette à part, rangée dans R2.
const LIORA = "marbella-villa-liora";
let avantL = fichiersDe(LIORA);
const legendes = gh.donnees().annonces.find((a) => a.slug === LIORA);
const [legFr3, legEn3] = [legendes.photos[2][1], legendes.en.photos[2]];
const commitsAvant = gh.commits.length;
res = await ranger(LIORA, avantL, [avantL[2], ...avantL.filter((_, i) => i !== 2)]);
let liora = gh.donnees().annonces.find((a) => a.slug === LIORA);
cas("la troisième en couverture : en tête, légendes comprises, un commit",
  res.status === 200 && liora.photos[0][0] === avantL[2] && liora.photos[0][1] === legFr3 && liora.en.photos[0] === legEn3
  && liora.photos.length === avantL.length && gh.commits.length === commitsAvant + 1 && /Nouvelle couverture .* par Alix/.test(gh.commits.at(-1).message));
cas("elle devient aussi la vignette ; l'ancienne vignette sort de la liste R2, pas les photos",
  liora.carte === avantL[2] && !gh.r2().split("\n").includes("marbella-villa-liora-card.jpg")
  && avantL.every((f) => gh.r2().split("\n").includes(f)));

avantL = fichiersDe(LIORA);
const remis = [avantL[0], avantL[2], avantL[1], ...avantL.slice(3)];
res = await ranger(LIORA, avantL, remis);
liora = gh.donnees().annonces.find((a) => a.slug === LIORA);
cas("remettre dans l'ordre sans toucher la couverture garde la vignette",
  res.status === 200 && fichiersDe(LIORA).join() === remis.join() && liora.carte === avantL[0] && /remises en ordre/.test(gh.commits.at(-1).message));

avantL = fichiersDe(LIORA);
const derniere = avantL.at(-1);
const objetsAvant = R2.objets.size;
res = await ranger(LIORA, avantL, avantL.slice(0, -1));
cas("supprimer la dernière : hors de l'annonce et de la liste R2, mais gardée dans R2",
  res.status === 200 && res.corps.retirees[0] === derniere && fichiersDe(LIORA).length === avantL.length - 1
  && gh.donnees().annonces.find((a) => a.slug === LIORA).en.photos.length === avantL.length - 1
  && !gh.r2().split("\n").includes(derniere) && R2.objets.size === objetsAvant && /1 photo retirée/.test(gh.commits.at(-1).message));

const nCommits = gh.commits.length;
res = await ranger(LIORA, avantL, avantL.slice(0, -2));
cas("des photos lues avant un changement : rien n'est écrit (409)", res.status === 409 && gh.commits.length === nCommits);
avantL = fichiersDe(LIORA);
cas("une photo inconnue, en double, ou rien à changer : refusé",
  (await ranger(LIORA, avantL, [...avantL, "autre.jpg"])).status === 400
  && (await ranger(LIORA, avantL, [avantL[0], ...avantL])).status === 400
  && (await ranger(LIORA, avantL, avantL)).status === 400
  && (await appel(`/api/gestion/annonces/${LIORA}/photos`, { methode: "PUT", entetes: alix(), corps: { photos: avantL } })).status === 400
  && gh.commits.length === nCommits);
cas("un courtier ne range pas les photos de l'annonce d'un autre",
  (await ranger(LIORA, avantL, avantL.slice(1), alix("lea@fourseasonsproperties.ch"))).status === 403 && gh.commits.length === nCommits);

// Une annonce créée ici : la vignette est la première photo.
const avantC = fichiersDe(slug);
res = await ranger(slug, avantC, avantC.slice(1));
creee = gh.donnees().annonces.find((a) => a.slug === slug);
cas("retirer la couverture : la suivante prend sa place et la vignette",
  res.status === 200 && creee.carte === avantC[1] && !gh.r2().split("\n").includes(avantC[0]));
const facetteAvant = gh.donnees().facettes.find((f) => f.valeur === "cologny").en.resume;
res = await ranger(slug, fichiersDe(slug), []);
creee = gh.donnees().annonces.find((a) => a.slug === slug);
const enLigneCologny = gh.donnees().annonces.filter((a) => !a.prive && a.photos.length && a.localite_slug === "cologny").length;
const facetteApres = gh.donnees().facettes.find((f) => f.valeur === "cologny");
cas("sans plus aucune photo, l'annonce sort du site et la facette se recompte",
  res.status === 200 && res.corps.enLigne === false && creee.carte === "" && creee.photos.length === 0
  && facetteApres.en.resume !== facetteAvant && facetteApres.en.resume === resumeAnglais(facetteApres, enLigneCologny));
const greg3 = await connecter("gl@fourseasonsgroup.ch");
const avantG = fichiersDe(LIORA);
cas("l'application range aussi, avec la session du courtier",
  (await ranger(LIORA, avantG, [avantG[1], avantG[0], ...avantG.slice(2)], greg3)).status === 200
  && /depuis la gestion/.test(gh.commits.at(-1).message));

// ── Documents ──────────────────────────────────────────────────
console.log("\n— documents —");
res = await appel(`/api/gestion/annonces/${slug}/documents?titre=Plaquette&titre_en=Brochure&nom=Plaquette%20Villa.pdf`, {
  methode: "POST", entetes: { ...alix(), "Content-Type": "application/pdf" }, corps: PDF,
});
creee = gh.donnees().annonces.find((a) => a.slug === slug);
const doc = creee.documents?.[0]?.[0];
cas("un PDF s'ajoute à l'annonce, titré dans les deux langues",
  res.status === 201 && creee.documents[0][1] === "Plaquette" && creee.en.documents[0] === "Brochure");
cas("il est rangé dans R2 sous documents/, et listé tel quel",
  R2.objets.get(`documents/${doc}`)?.type === "application/pdf" && gh.r2().split("\n").includes(`documents/${doc}`)
  && doc.startsWith(slug + "-plaquette-villa-"));
cas("une image envoyée comme PDF est refusée",
  (await appel(`/api/gestion/annonces/${slug}/documents`, { methode: "POST", entetes: alix(), corps: JPEG })).status === 415);
let page = await worker.fetch(req(`/documents/${doc}`), env());
cas("le PDF est derrière la porte de la préversion", page.status === 401);
const porte = await worker.fetch(req("/__acces", { method: "POST", body: new URLSearchParams({ pass: "preversion", path: "/" }) }), env());
const cookie = (porte.headers.get("Set-Cookie") || "").split(";")[0];
page = await worker.fetch(req(`/documents/${doc}`, { headers: { Cookie: cookie } }), env());
cas("…et se sert en PDF une fois la porte ouverte",
  page.status === 200 && page.headers.get("Content-Type") === "application/pdf" && /inline/.test(page.headers.get("Content-Disposition")));
page = await worker.fetch(req("/documents/..%2Fconfig.pdf", { headers: { Cookie: cookie } }), env());
cas("un chemin qui sort de documents/ n'est pas servi", page.status === 404);
// L'aperçu dans la gestion (Greg, 22.11.2026) : le PDF se voit avant de l'envoyer, avec la session de la gestion.
page = await worker.fetch(req(`/gestion/documents/${doc}`, { headers: greg3 }), env());
cas("la gestion montre le PDF dans la page, pour qui y est connecté",
  page.status === 200 && page.headers.get("Content-Type") === "application/pdf" && /inline/.test(page.headers.get("Content-Disposition") || ""));
cas("…pas sans session", (await worker.fetch(req(`/gestion/documents/${doc}`), env())).status === 303);
cas("…ni hors de documents/", (await worker.fetch(req("/gestion/documents/..%2Fconfig.pdf", { headers: greg3 }), env())).status === 404);

// ── Vidéos ─────────────────────────────────────────────────────
console.log("\n── vidéos ──");
const VIDEO = `${slug}-visite-ab12cd.mp4`;
await R2.put(`videos/${VIDEO}`, new Uint8Array(1000).map((_, i) => i % 256), { httpMetadata: { contentType: "video/mp4" } });
res = await appel(`/api/gestion/annonces/${slug}/videos`, { methode: "POST", entetes: alix(), corps: { fichier: VIDEO, titre: "Visite", titre_en: "Tour" } });
creee = gh.donnees().annonces.find((a) => a.slug === slug);
cas("une vidéo déposée dans R2 s'inscrit sur l'annonce, titrée dans les deux langues, et dans la liste R2",
  res.status === 201 && creee.videos[0][0] === VIDEO && creee.videos[0][1] === "Visite" && creee.en.videos[0] === "Tour"
  && gh.r2().split("\n").includes(`videos/${VIDEO}`));
cas("une vidéo absente de R2, mal nommée ou d'un autre bien est refusée",
  (await appel(`/api/gestion/annonces/${slug}/videos`, { methode: "POST", entetes: alix(), corps: { fichier: `${slug}-absente-zz.mp4` } })).status === 400
  && (await appel(`/api/gestion/annonces/${slug}/videos`, { methode: "POST", entetes: alix(), corps: { fichier: "../config.mp4" } })).status === 400
  && (await appel(`/api/gestion/annonces/${slug}/videos`, { methode: "POST", entetes: alix(), corps: { fichier: "autre-bien-visite.mp4" } })).status === 400);
res = await appel(`/api/gestion/annonces/${slug}/videos`, { methode: "POST", entetes: alix(), corps: { lien: "https://www.youtube.com/watch?v=abcdef123", titre: "Vue du ciel" } });
cas("un lien https s'inscrit aussi ; un lien http non",
  res.status === 201 && gh.donnees().annonces.find((a) => a.slug === slug).videos.length === 2
  && (await appel(`/api/gestion/annonces/${slug}/videos`, { methode: "POST", entetes: alix(), corps: { lien: "http://exemple.ch/v" } })).status === 400);
// Une vidéo déposée depuis la gestion web : en flux dans R2, puis inscrite (13.11.2026).
const envoiVideo = (type, octets, poids = String(octets.length)) => appel(`/api/gestion/annonces/${slug}/videos?titre=Visite%20libre&titre_en=Free%20tour`, {
  methode: "PUT", entetes: { ...alix(), "Content-Type": type, "Content-Length": poids }, corps: octets });
res = await envoiVideo("video/mp4", new Uint8Array(2000).map((_, i) => i % 256));
const deposee = (gh.donnees().annonces.find((a) => a.slug === slug).videos || []).at(-1) || [];
cas("une vidéo envoyée depuis la gestion part dans R2 et s'inscrit, avec ses titres", res.status === 201
  && new RegExp(`^${slug}-video-[0-9a-f]{6}\\.mp4$`).test(deposee[0]) && deposee[1] === "Visite libre"
  && R2.objets.get(`videos/${deposee[0]}`)?.octets.length === 2000 && R2.objets.get(`videos/${deposee[0]}`)?.type === "video/mp4"
  && gh.r2().split("\n").includes(`videos/${deposee[0]}`) && res.corps.annonce.videos.length === 3);
cas("un autre format, ou plus de 100 Mo, est refusé sans rien écrire",
  (await envoiVideo("application/pdf", new Uint8Array(10))).status === 415
  && (await envoiVideo("video/mp4", new Uint8Array(10), String(101 * 1024 * 1024))).status === 413
  && gh.donnees().annonces.find((a) => a.slug === slug).videos.length === 3);
res = await appel(`/api/gestion/annonces/${slug}/videos`, { methode: "DELETE", entetes: alix(), corps: { numero: 3 } });
cas("la vidéo se retire, et la réponse rend l'annonce à jour", res.status === 200 && res.corps.retiree === deposee[0]
  && res.corps.annonce.videos.length === 2 && gh.donnees().annonces.find((a) => a.slug === slug).videos.length === 2);
let video = await worker.fetch(req(`/videos/${VIDEO}`), env());
cas("la vidéo est derrière la porte de la préversion", video.status === 401);
const porteVideo = await worker.fetch(req("/__acces", { method: "POST", body: new URLSearchParams({ pass: "preversion", path: "/" }) }), env());
const cookieVideo = (porteVideo.headers.get("Set-Cookie") || "").split(";")[0];
video = await worker.fetch(req(`/videos/${VIDEO}`, { headers: { Cookie: cookieVideo, Range: "bytes=100-199" } }), env());
cas("…et se sert par morceaux une fois la porte ouverte (on peut avancer dans la lecture)",
  video.status === 206 && video.headers.get("Content-Range") === "bytes 100-199/1000" && video.headers.get("Accept-Ranges") === "bytes"
  && (await video.arrayBuffer()).byteLength === 100 && video.headers.get("Content-Type") === "video/mp4");
video = await worker.fetch(req(`/videos/${VIDEO}`, { headers: { Cookie: cookieVideo } }), env());
cas("…ou entière", video.status === 200 && video.headers.get("Content-Length") === "1000");
async function jeton(nom, fin, genre = "video") {
  const k = await crypto.subtle.importKey("raw", new TextEncoder().encode(CLE), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const s = new Uint8Array(await crypto.subtle.sign("HMAC", k, new TextEncoder().encode(`${genre}:${nom}:${fin}`)));
  return `${fin}.${[...s].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
}
const dans1h = Math.floor(Date.now() / 1000) + 3600;
video = await worker.fetch(req(`/videos/${VIDEO}?jeton=${await jeton(VIDEO, dans1h)}`), env());
cas("le lien signé par Alix ouvre la vidéo sans la porte, pour WhatsApp", video.status === 200 && video.headers.get("Cache-Control") === "private, no-store");
cas("un lien signé expiré, trop long, faux ou pour un autre fichier est refusé",
  (await worker.fetch(req(`/videos/${VIDEO}?jeton=${await jeton(VIDEO, dans1h - 7200)}`), env())).status === 403
  && (await worker.fetch(req(`/videos/${VIDEO}?jeton=${await jeton(VIDEO, dans1h + 7200)}`), env())).status === 403
  && (await worker.fetch(req(`/videos/${VIDEO}?jeton=${dans1h}.${"0".repeat(64)}`), env())).status === 403
  && (await worker.fetch(req(`/videos/${VIDEO}?jeton=${await jeton("autre.mp4", dans1h)}`), env())).status === 403
  && (await worker.fetch(req(`/videos/${VIDEO}?jeton=${await jeton(VIDEO, dans1h, "photo")}`), env())).status === 403);
// Les photos, pour les cartes des carrousels d'Alix : le même lien signé, genre « photo ».
const PHOTO_CARTE = (gh.donnees().annonces.find((a) => a.carte) || {}).carte;
cas("une photo est derrière la porte ; son lien signé l'ouvre pour WhatsApp, un lien de vidéo non",
  (await worker.fetch(req(`/images/${PHOTO_CARTE}`), env())).status === 401
  && (await worker.fetch(req(`/images/${PHOTO_CARTE}?jeton=${await jeton(PHOTO_CARTE, dans1h, "photo")}`), env())).headers.get("Cache-Control") === "private, no-store"
  && (await worker.fetch(req(`/images/${PHOTO_CARTE}?jeton=${await jeton(PHOTO_CARTE, dans1h)}`), env())).status === 403);
res = await appel(`/api/gestion/annonces/${slug}/videos`, { methode: "DELETE", entetes: alix(), corps: { numero: 1 } });
creee = gh.donnees().annonces.find((a) => a.slug === slug);
cas("retirer la première : elle sort de l'annonce et de la liste R2, le lien reste",
  res.status === 200 && res.corps.retiree === VIDEO && creee.videos.length === 1 && creee.en.videos.length === 1
  && !gh.r2().split("\n").includes(`videos/${VIDEO}`)
  && (await appel(`/api/gestion/annonces/${slug}/videos`, { methode: "DELETE", entetes: alix(), corps: { numero: 5 } })).status === 400);

// Une vidéo de plus de 100 Mo, envoyée en parties depuis la gestion (Greg, 16.12.2026 : un .mov de 219 Mo).
{
  const ENVOI = `/api/gestion/annonces/${slug}/videos/envoi`;
  const ouvrir = (corps, entetes = alix(), s2 = slug) => appel(`/api/gestion/annonces/${s2}/videos/envoi`, { methode: "POST", entetes, corps });
  const partie = (envoi, n, octets, entetes = alix(), poids = String(octets.length)) => appel(`${ENVOI}?partie=${n}`, {
    methode: "PUT", entetes: { ...entetes, "X-Envoi": envoi, "Content-Type": "application/octet-stream", "Content-Length": poids }, corps: octets });
  const terminer = (corps, entetes = alix(), s2 = slug) => appel(`/api/gestion/annonces/${s2}/videos/envoi/fin`, { methode: "POST", entetes, corps });
  const octets = (n, decalage = 0) => new Uint8Array(n).map((_, i) => (i + decalage) % 256);
  const videosDe = (s2 = slug) => gh.donnees().annonces.find((a) => a.slug === s2).videos || [];
  const avant = videosDe().length;

  let o = await ouvrir({ type: "video/quicktime", poids: 219 * 1024 * 1024 });
  const envoi = o.corps?.envoi;
  const recues = [];
  for (const [n, x] of [[1, octets(1000)], [2, octets(1000, 1000)], [3, octets(500, 2000)]]) recues.push(await partie(envoi, n, x));
  res = await terminer({ envoi, parties: recues.map((r) => r.corps), titre: "Visite du jardin", titre_en: "Garden tour" });
  const enParties = videosDe().at(-1) || [];
  const objet = R2.objets.get(`videos/${enParties[0]}`);
  cas("une vidéo de 219 Mo s'ouvre en parties, de 50 Mo chacune",
    o.status === 201 && typeof envoi === "string" && o.corps.taille === 50 * 1024 * 1024);
  cas("…ses trois parties s'assemblent dans R2 sous « videos/<slug>-video-… », dans l'ordre, au bon type",
    recues.every((r) => r.status === 200) && new RegExp(`^${slug}-video-[0-9a-f]{6}\\.mov$`).test(enParties[0])
    && objet?.octets.length === 2500 && objet.octets[1500] === 1500 % 256 && objet.octets[2499] === 2499 % 256 && objet.type === "video/quicktime");
  cas("…et la vidéo s'inscrit sur l'annonce et dans la liste R2, avec ses titres, sans envoi resté ouvert",
    res.status === 201 && videosDe().length === avant + 1 && enParties[1] === "Visite du jardin"
    && gh.donnees().annonces.find((a) => a.slug === slug).en.videos.at(-1) === "Garden tour"
    && gh.r2().split("\n").includes(`videos/${enParties[0]}`) && R2.envois.size === 0);
  const deuxieme = await terminer({ envoi, parties: recues.map((r) => r.corps), titre: "Visite du jardin" });
  cas("une fin rejouée réussit sans inscrire la vidéo deux fois, ni l'effacer", deuxieme.status === 201 && deuxieme.corps?.annonce
    && R2.objets.has(`videos/${enParties[0]}`) && videosDe().length === avant + 1);
  const commeSession = await worker.fetch(req("/gestion/session", { headers: { Cookie: `mp_gestion=${envoi}`, Origin: GESTION } }), env());
  cas("un jeton d'envoi n'ouvre pas de session (relecture de sécurité du 16.12.2026)",
    !(await commeSession.json().catch(() => ({}))).connecte && !/mp_gestion=/.test(commeSession.headers.get("Set-Cookie") || ""));

  const ouverts = R2.envois.size;
  cas("un autre format, ou plus de 2 Go, est refusé sans rien ouvrir",
    (await ouvrir({ type: "application/pdf", poids: 1000 })).status === 415
    && (await ouvrir({ type: "video/mp4", poids: 2 * 1024 * 1024 * 1024 + 1 })).corps?.erreur === "La vidéo dépasse 2 Go."
    && (await ouvrir({ type: "video/mp4", poids: 0 })).status === 400
    && R2.envois.size === ouverts);
  cas("l'annonce d'un autre courtier ne s'ouvre pas", (await ouvrir({ type: "video/mp4", poids: 1000 }, lea)).status === 403 && R2.envois.size === ouverts);

  o = await ouvrir({ type: "video/mp4", poids: 3000 });
  const e2 = o.corps.envoi;
  cas("une partie de plus de 50 Mo, ou hors des numéros, est refusée",
    (await partie(e2, 1, octets(10), alix(), String(50 * 1024 * 1024 + 1))).status === 413
    && (await partie(e2, 0, octets(10))).status === 400 && (await partie(e2, 42, octets(10))).status === 400
    && [...R2.envois.values()].every((x) => x.parties.size === 0));
  cas("un jeton d'envoi faux, ou porté par un autre courtier, n'écrit rien",
    (await partie(e2 + "x", 1, octets(10))).status === 403 && (await partie(e2, 1, octets(10), lea)).status === 403
    && [...R2.envois.values()].every((x) => x.parties.size === 0));
  const p1 = await partie(e2, 1, octets(3000));
  const autre = gh.donnees().annonces.find((a) => a.slug !== slug && a.courtier === "gregory-lyonnet").slug;
  const videosAutre = videosDe(autre).length;
  res = await terminer({ envoi: e2, parties: [p1.corps], titre: "Ailleurs" }, alix(), autre);
  cas("l'envoi d'un bien ne se termine pas pour un autre", res.status === 403 && videosDe(autre).length === videosAutre && R2.envois.size === ouverts + 1);
  cas("…ni ne s'annule depuis un autre",
    (await appel(`/api/gestion/annonces/${autre}/videos/envoi`, { methode: "DELETE", entetes: alix(), corps: { envoi: e2 } })).status === 403
    && R2.envois.size === ouverts + 1);
  res = await appel(ENVOI, { methode: "DELETE", entetes: alix(), corps: { envoi: e2 } });
  cas("annuler un envoi le ferme dans R2, sans rien inscrire", res.status === 200 && R2.envois.size === ouverts && videosDe().length === avant + 1);

  // L'inscription échoue (dix vidéos entre-temps) : l'objet assemblé quitte R2.
  o = await ouvrir({ type: "video/mp4", poids: 800 });
  const e3 = o.corps.envoi;
  const p3 = await partie(e3, 1, octets(800));
  const d = gh.donnees();
  const pleine = d.annonces.find((a) => a.slug === slug);
  const garde = { videos: pleine.videos, en: pleine.en.videos };
  pleine.videos = Array.from({ length: 10 }, (_, i) => [`https://exemple.ch/v${i}`, "V"]);
  pleine.en.videos = pleine.videos.map(() => "V");
  gh.poser("config/myproperties-objets.json", JSON.stringify(d, null, 2) + "\n");
  const objetsAvant = new Set(R2.objets.keys());
  res = await terminer({ envoi: e3, parties: [p3.corps] });
  cas("une inscription refusée retire la vidéo assemblée de R2",
    res.status === 400 && [...R2.objets.keys()].every((k) => objetsAvant.has(k)) && R2.envois.size === ouverts
    && !gh.r2().split("\n").some((l) => !objetsAvant.has(l) && l.startsWith(`videos/${slug}-video-`) && l.endsWith(".mp4")));
  const d2 = gh.donnees();
  Object.assign(d2.annonces.find((a) => a.slug === slug), { videos: garde.videos });
  d2.annonces.find((a) => a.slug === slug).en.videos = garde.en;
  gh.poser("config/myproperties-objets.json", JSON.stringify(d2, null, 2) + "\n");
}

// ── Masquer, afficher ──────────────────────────────────────────
console.log("\nmasquer, afficher");
const visibilite = (s2, masquee, entetes = alix()) => appel(`/api/gestion/annonces/${s2}/visibilite`, { methode: "PUT", entetes, corps: { masquee } });
const aMasquer = gh.donnees().annonces.find((a) => a.courtier === "gregory-lyonnet" && a.slug !== slug && a.photos.length && a.localite_slug !== "cologny");
const communeM = aMasquer.localite_slug;
const resumeAvant = gh.donnees().facettes.find((f) => f.valeur === communeM).en.resume;
res = await visibilite(aMasquer.slug, true);
let dd = gh.donnees();
cas("masquer : l'annonce quitte « annonces » pour « masquees », d'un commit",
  res.status === 200 && res.corps.masquee === true && !dd.annonces.some((a) => a.slug === aMasquer.slug) && dd.masquees.some((a) => a.slug === aMasquer.slug));
cas("…et la facette de sa commune se recompte",
  dd.facettes.find((f) => f.valeur === communeM).en.resume !== resumeAvant);
cas("masquer deux fois répond 400", (await visibilite(aMasquer.slug, true)).status === 400);
cas("une valeur illisible répond 400", (await appel(`/api/gestion/annonces/${aMasquer.slug}/visibilite`, { methode: "PUT", entetes: alix(), corps: { masquee: "oui" } })).status === 400);
cas("un courtier ne masque pas l'annonce d'un autre",
  (await visibilite(dd.annonces.find((a) => a.courtier === "gregory-lyonnet").slug, true, alix("lea@fourseasonsproperties.ch"))).status === 403);
const donneesGestion = (await appel("/api/gestion/donnees", { entetes: alix() })).corps;
cas("la gestion voit toujours l'annonce masquée, marquée comme telle",
  donneesGestion.annonces.some((a) => a.slug === aMasquer.slug && a.masquee === true));
cas("Alix la retrouve masquée, dans le résumé et dans le détail",
  (await appel("/api/gestion/resume", { entetes: alix() })).corps.annonces.some((a) => a.slug === aMasquer.slug && a.masquee === true)
  && (await appel(`/api/gestion/annonces/${aMasquer.slug}`, { entetes: alix() })).corps.annonce.masquee === true);
res = await visibilite(aMasquer.slug, false);
dd = gh.donnees();
cas("afficher : elle revient, et « masquees » disparaît quand elle est vide",
  res.status === 200 && dd.annonces.some((a) => a.slug === aMasquer.slug) && !("masquees" in dd)
  && dd.facettes.find((f) => f.valeur === communeM).en.resume === resumeAvant);
await visibilite(aMasquer.slug, true);
res = await appel(`/api/gestion/annonces/${aMasquer.slug}`, { methode: "DELETE", entetes: alix() });
dd = gh.donnees();
cas("une annonce masquée se supprime aussi", res.status === 200 && !dd.annonces.some((a) => a.slug === aMasquer.slug) && !("masquees" in dd));
cas("…et les facettes se recomptent sans elle", dd.facettes.find((f) => f.valeur === communeM).en.resume !== resumeAvant);

// ── Archiver ───────────────────────────────────────────────────
console.log("\narchiver");
const archiver = (s2, archivee) => appel(`/api/gestion/annonces/${s2}/visibilite`, { methode: "PUT", entetes: alix(), corps: { archivee } });
const aArchiver = gh.donnees().annonces.find((a) => a.courtier === "gregory-lyonnet" && a.slug !== slug && a.photos.length && a.localite_slug !== communeM);
res = await archiver(aArchiver.slug, true);
dd = gh.donnees();
cas("archiver : le bien quitte les sites comme une annonce masquée, marqué archivé",
  res.status === 200 && res.corps.archivee === true && res.corps.masquee === true && !dd.annonces.some((a) => a.slug === aArchiver.slug)
  && dd.masquees.some((a) => a.slug === aArchiver.slug && a.archivee === true));
cas("la gestion le voit, archivé", (await appel("/api/gestion/donnees", { entetes: alix() })).corps.annonces.some((a) => a.slug === aArchiver.slug && a.archivee === true));
cas("le cadenas des sites ne le remontre pas", !JSON.parse(new TextDecoder().decode(R2.objets.get("acces/caches.json").octets)).slugs.includes(aArchiver.slug));
cas("archiver deux fois répond 400", (await archiver(aArchiver.slug, true)).status === 400);
res = await archiver(aArchiver.slug, false);
dd = gh.donnees();
cas("sorti des archives, il reste masqué", res.status === 200 && res.corps.masquee === true && dd.masquees.some((a) => a.slug === aArchiver.slug && !a.archivee));
await archiver(aArchiver.slug, true);
res = await visibilite(aArchiver.slug, false);
dd = gh.donnees();
cas("remis en ligne, il n'est plus archivé", res.status === 200 && dd.annonces.some((a) => a.slug === aArchiver.slug && !a.archivee) && !("masquees" in dd));

// ── Supprimer ──────────────────────────────────────────────────
console.log("\n— supprimer —");
const deLea = gh.donnees().annonces.find((a) => a.courtier === "lea-frossard");
res = await appel(`/api/gestion/annonces/${deLea.slug}`, { methode: "DELETE", entetes: alix("lea@fourseasonsproperties.ch") });
cas("un courtier retire sa propre annonce", res.status === 200 && !gh.donnees().annonces.some((a) => a.slug === deLea.slug));
const camille = await connecter("camille@fourseasonsproperties.ch");
const deGreg = gh.donnees().annonces.find((a) => a.courtier === "gregory-lyonnet" && a.slug !== slug);
res = await appel(`/api/gestion/annonces/${deGreg.slug}`, { methode: "DELETE", entetes: camille });
cas("…mais pas celle d'un autre", res.status === 403 && gh.donnees().annonces.some((a) => a.slug === deGreg.slug));
cas("une autre origine ne supprime rien",
  (await appel(`/api/gestion/annonces/${deGreg.slug}`, { methode: "DELETE", entetes: { ...camille, Origin: "https://ailleurs.example" } })).status === 403);
// Effacer, c'est pour de bon (Greg, 26.11.2026) : ses fichiers, son propriétaire et ses mots de passe partent avec lui.
const { lireClients } = await import(pathToFileURL(path.join(SITE, "gestion", "clients.mjs")));
const { lireAcces, oublierAcces: oublierLus } = await import(pathToFileURL(path.join(SITE, "gestion", "acces.mjs")));
const verrouGeneve = () => JSON.parse(new TextDecoder().decode(R2.objets.get("acces/verrou-geneve.json")?.octets || new TextEncoder().encode("{}")));
const prive = await appel(`/api/gestion/annonces/${slug}/prive`, { methode: "PUT", entetes: alix(), corps: { proprietaire: { nom: "Propriétaire d'essai" }, commission: 3 } });
const cleBien = await appel(`/api/gestion/annonces/${slug}/cle`, { methode: "PUT", entetes: alix(), corps: { motDePasse: "Essai-1234" } });
const photoAvant = await appel(`/api/gestion/annonces/${slug}/photos`, { methode: "POST", entetes: { ...alix(), "Content-Type": "image/jpeg" }, corps: JPEG });
const videoAvant = await envoiVideo("video/mp4", new Uint8Array(500).map((_, i) => i % 256));
const photosAvant = gh.donnees().annonces.find((a) => a.slug === slug).photos.map(([f]) => f);
const videosAvant = (gh.donnees().annonces.find((a) => a.slug === slug).videos || []).map(([f]) => f).filter((f) => !/^https:/.test(f)).map((f) => `videos/${f}`);
cas("avant d'effacer : le propriétaire, le mot de passe du verrou et les fichiers du bien sont rangés",
  prive.status === 200 && cleBien.status === 200 && photoAvant.status === 201 && videoAvant.status === 201 && (await lireClients(env())).biens[slug]?.proprietaire?.nom === "Propriétaire d'essai"
  && (await lireAcces(env())).cles[slug] === "Essai-1234" && slug in (verrouGeneve().biens || {})
  && photosAvant.length > 0 && photosAvant.every((f) => R2.objets.has(f)) && R2.objets.has(`documents/${doc}`) && videosAvant.length > 0 && videosAvant.every((f) => R2.objets.has(f)));
const commits = gh.commits.length;
res = await appel(`/api/gestion/annonces/${slug}`, { methode: "DELETE", entetes: alix() });
const liste = gh.r2().split("\n");
cas("effacer un bien retire ses fichiers de la liste R2, dans le même commit",
  res.status === 200 && gh.commits.length === commits + 1 && !liste.includes(`documents/${doc}`)
  && !liste.some((l) => l.startsWith(slug + "-")));
cas("…et les efface de R2 : photos, PDF et vidéo", photosAvant.every((f) => !R2.objets.has(f)) && !R2.objets.has(`documents/${doc}`) && videosAvant.every((f) => !R2.objets.has(f)));
oublierLus();
cas("…son propriétaire, son partage et sa commission", !((await lireClients(env())).biens[slug]));
cas("…et son mot de passe, aussi dans le verrou de Genève", !((await lireAcces(env())).cles[slug]) && !(slug in (verrouGeneve().biens || {})));
const facette = gh.donnees().facettes.find((f) => f.valeur === "cologny");
cas("les facettes se recomptent après la suppression", facette.en.resume === avantFacettes);
cas("une annonce inconnue répond 404", (await appel("/api/gestion/annonces/inconnue", { methode: "DELETE", entetes: alix() })).status === 404);

// Une même vidéo sert parfois à deux villas de Marbella : effacer l'une la garde pour l'autre. La donnée est fabriquée
// ici, sur deux biens du test : les vraies paires changent quand Greg archive ou efface une villa.
const ecrireDonnees = (d) => gh.poser("config/myproperties-objets.json", JSON.stringify(d, null, 2) + "\n");
const ajouterR2 = (f) => gh.poser("config/myproperties-photos-r2.txt", gh.r2().replace(/\n*$/, "\n") + f + "\n");
let dv = gh.donnees();
const [premiere, seconde] = dv.annonces.filter((a) => a.courtier === "gregory-lyonnet" && a.slug !== slug && !a.prive).slice(0, 2);
for (const a of [premiere, seconde]) dv.annonces.find((x) => x.slug === a.slug).videos = [["essai-video-partagee.mp4", "Visite"]];
ecrireDonnees(dv);
ajouterR2("videos/essai-video-partagee.mp4");
await R2.put("videos/essai-video-partagee.mp4", new Uint8Array(10), { httpMetadata: { contentType: "video/mp4" } });
res = await appel(`/api/gestion/annonces/${premiere.slug}`, { methode: "DELETE", entetes: alix() });
cas("une vidéo partagée avec un autre bien reste dans R2 et dans la liste",
  res.status === 200 && gh.donnees().annonces.some((a) => a.slug === seconde.slug) && R2.objets.has("videos/essai-video-partagee.mp4")
  && gh.r2().split("\n").includes("videos/essai-video-partagee.mp4"));
cas("la carte du bien effacé quitte les sites tout de suite (cartes cachées)",
  JSON.parse(new TextDecoder().decode(R2.objets.get("acces/caches.json").octets)).slugs.includes(premiere.slug));

// L'affiche de l'accueil de Marbella et le fond de la porte de Dubaï sont des photos de biens (clients/fourseasons/client.json) :
// la gestion les connaît, et effacer leur bien les garde.
const { FICHIERS_DES_SITES } = await import(pathToFileURL(path.join(SITE, "gestion", "actions.mjs")));
const scriptSites = fs.readFileSync(path.join(RACINE, "clients", "fourseasons", "client.json"), "utf8");
const photosDesBiens = new Set([...gh.donnees().annonces, ...(gh.donnees().masquees || [])].flatMap((a) => (a.photos || []).map(([f]) => f)));
const imagesDesSites = [...scriptSites.matchAll(/"(?:affiche|fond_porte)":\s*"([^"]+)"/g)].map((m) => m[1]);
cas("les photos de biens que montrent les sites sont toutes connues de la gestion",
  imagesDesSites.length >= 3 && imagesDesSites.filter((f) => photosDesBiens.has(f)).every((f) => FICHIERS_DES_SITES.includes(f))
  && FICHIERS_DES_SITES.every((f) => imagesDesSites.includes(f)));
dv = gh.donnees();
const affiche = FICHIERS_DES_SITES[0];
const porteur = dv.annonces.find((a) => a.courtier === "gregory-lyonnet" && a.slug !== slug && a.slug !== seconde.slug && !a.prive && a.photos.length);
for (const a of [...dv.annonces, ...(dv.masquees || [])]) a.photos = (a.photos || []).filter(([f]) => f !== affiche);
porteur.photos.push([affiche, "Affiche"]);
ecrireDonnees(dv);
if (!gh.r2().split("\n").includes(affiche)) ajouterR2(affiche);
await R2.put(affiche, JPEG, { httpMetadata: { contentType: "image/jpeg" } });
res = await appel(`/api/gestion/annonces/${porteur.slug}`, { methode: "DELETE", entetes: alix() });
cas("effacer le bien de l'affiche de Marbella garde l'affiche, dans R2 et dans la liste",
  res.status === 200 && R2.objets.has(affiche) && gh.r2().split("\n").includes(affiche));

// Une panne de R2 sur la liste des cartes cachées n'empêche pas d'effacer le reste, et la réponse dit que c'est fait.
const aPanne = gh.donnees().annonces.find((a) => a.courtier === "gregory-lyonnet" && a.slug !== slug && a.slug !== seconde.slug && !a.prive && a.photos.length);
const photoPanne = aPanne.photos[0][0];
await R2.put(photoPanne, JPEG, { httpMetadata: { contentType: "image/jpeg" } });
if (!gh.r2().split("\n").includes(photoPanne)) ajouterR2(photoPanne);
const putOrigine = R2.put;
R2.put = async (cle, ...reste) => { if (cle === "acces/caches.json") throw new Error("R2 en panne"); return putOrigine.call(R2, cle, ...reste); };
const erreurConsole = console.error;
console.error = () => {};
res = await appel(`/api/gestion/annonces/${aPanne.slug}`, { methode: "DELETE", entetes: alix() });
console.error = erreurConsole;
R2.put = putOrigine;
cas("R2 en panne sur les cartes cachées : la réponse dit 200 et les photos s'effacent quand même",
  res.status === 200 && !gh.donnees().annonces.some((a) => a.slug === aPanne.slug) && !R2.objets.has(photoPanne));

// ── La fiche (PDF d'Alix) ──────────────────────────────────────
console.log("\n— fiche —");
gh = fauxGithub(RACINE);
const COLOGNY = "cologny-demeure-de-prestige-vue-lac";
let fr = (await appel(`/api/gestion/annonces/${COLOGNY}/fiche`, { entetes: alix() })).corps.fiche;
cas("la fiche française reprend titre, adresse, prix et accroche de l'annonce",
  fr.titre === "Demeure de prestige avec vue sur le lac" && fr.adresse === "1223 Cologny, Genève"
  && fr.prix === (gh.donnees().annonces.find((a) => a.slug === COLOGNY).prix || "Prix sur demande") && fr.accroche.startsWith("Située sur une parcelle") && fr.langue === "fr");
cas("les quatre chiffres clés du modèle : surface, chambres, salles de bains, pièces",
  JSON.stringify(fr.chiffres) === JSON.stringify([
    { libelle: "Surface habitable", valeur: "960 m²" }, { libelle: "Chambres", valeur: "6" },
    { libelle: "Salles de bains", valeur: "6" }, { libelle: "Pièces", valeur: "18" }]));
cas("détails, équipements et photos suivent la page du bien",
  fr.details[0][0] === "Type" && fr.details.length === 17 && fr.equipements.includes("Piscine")
  // La première photo de la fiche est la couverture du moment : Greg la change dans la gestion (22.11.2026).
  && fr.photos.length > 5 && fr.photos[0] === "/gestion/images/" + gh.donnees().annonces.find((a) => a.slug === COLOGNY).photos[0][0]);
cas("les coordonnées sont celles du courtier qui demande la fiche",
  fr.contact.nom === "Grégory Lyonnet" && fr.contact.email === "gl@fourseasonsgroup.ch" && fr.contact.site === "fspgeneva.com");
let en = (await appel(`/api/gestion/annonces/${COLOGNY}/fiche?langue=en`, { entetes: alix() })).corps.fiche;
cas("en anglais, les textes de l'annonce et le prix du châssis",
  en.titre === "Distinguished residence with lake views" && en.adresse === "1223 Cologny, Geneva"
  && en.prix === (fr.prix === "Prix sur demande" ? "Price on request" : en.prix) && /\d/.test(en.prix) === /\d/.test(fr.prix) && en.contact.fonction === "Founder");
const francais = new Set(fr.details.flat().filter((v) => !/^[\d’',. m²-]+$/.test(v) && !/^[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(v)));
cas("en anglais, aucun libellé ni valeur du tableau ne reste en français",
  en.details.flat().every((v) => !francais.has(v) || v === "Type") && en.details[0][1] === "Detached house"
  && en.chiffres[0].libelle !== "Surface habitable" && en.equipements.includes("Swimming pool"));
const offMarket = gh.donnees().annonces.find((a) => a.slug === BIEN_ESSAI.slug);
const om = (await appel(`/api/gestion/annonces/${offMarket.slug}/fiche`, { entetes: alix() })).corps.fiche;
cas("un mandat off-market ne donne que sa commune, et se dit confidentiel",
  om.adresse === `${offMarket.localite}, adresse sur demande` && !JSON.stringify(om).includes(offMarket.adresse)
  && om.confidentiel === "Document confidentiel, mandat off-market");
cas("une annonce inconnue n'a pas de fiche", (await appel("/api/gestion/annonces/inconnue/fiche", { entetes: alix() })).status === 404);

// ── La fiche enregistrée (plan de la fiche PDF, étape 2) ───────
console.log("\n— fiche enregistrée —");
{
  gh = fauxGithub(RACINE);
  const lireFiche = (langue = "fr", entetes = alix()) => appel(`/api/gestion/annonces/${COLOGNY}/fiche${langue === "en" ? "?langue=en" : ""}`, { entetes });
  const ecrireFiche = (corps, entetes = alix(), slug = COLOGNY) => appel(`/api/gestion/annonces/${slug}/fiche`, { methode: "PUT", entetes, corps });
  const bien = () => gh.donnees().annonces.find((a) => a.slug === COLOGNY);
  const sansFiche = ({ fiche, ...reste }) => JSON.stringify(reste);

  let lu = await lireFiche();
  const sha0 = lu.corps.sha;
  cas("sans fiche enregistrée, la lecture rend la fiche d'avant, la version de la donnée, et enregistree: false",
    lu.status === 200 && JSON.stringify(lu.corps.fiche) === JSON.stringify(fr) && lu.corps.enregistree === false
    && typeof sha0 === "string" && sha0.length > 0 && !("fiche" in bien()));

  const base = lu.corps.fiche;
  const PIECES = base.photos;
  const neuve = {
    titre: "Demeure retouchée pour la fiche", accroche: "Une accroche propre à la fiche.",
    description: ["Un paragraphe de la fiche.", ["titre", "Atouts"], ["liste", ["Vue sur le lac", "Parc arboré"]]],
    details: base.details.slice(0, 3), equipements: ["Piscine"],
    // La dernière photo retirée de la fiche, la deuxième en couverture.
    photos: [PIECES[1], PIECES[0], ...PIECES.slice(2, -1)],
  };
  const avant = bien();
  const n0 = gh.commits.length;

  let r = await ecrireFiche({ langue: "fr", sha: "perime", fiche: neuve });
  cas("une version périmée : rien n'est écrit (409)", r.status === 409 && gh.commits.length === n0 && !("fiche" in bien()));

  const ailleurs = gh.donnees().annonces.find((a) => a.courtier !== "lea-frossard");
  r = await ecrireFiche({ langue: "fr", sha: sha0, fiche: neuve }, alix("lea@fourseasonsproperties.ch"), ailleurs.slug);
  cas("la fiche d'un bien d'un autre courtier : refusée (403)", r.status === 403 && gh.commits.length === n0);

  const refus = [
    ["sans version", { langue: "fr", fiche: neuve }],
    ["langue inconnue", { langue: "de", sha: sha0, fiche: neuve }],
    ["sans fiche", { langue: "fr", sha: sha0 }],
    ["un champ en moins", { langue: "fr", sha: sha0, fiche: { ...neuve, photos: undefined } }],
    ["un champ en trop", { langue: "fr", sha: sha0, fiche: { ...neuve, prix: "CHF 1.-" } }],
    ["un titre vide", { langue: "fr", sha: sha0, fiche: { ...neuve, titre: "  " } }],
    ["une accroche qui n'est pas un texte", { langue: "fr", sha: sha0, fiche: { ...neuve, accroche: 3 } }],
    ["un genre de bloc inconnu", { langue: "fr", sha: sha0, fiche: { ...neuve, description: [["image"]] } }],
    ["un saut de page avec un texte", { langue: "fr", sha: sha0, fiche: { ...neuve, description: [["saut", "x"]] } }],
    ["la place des détails deux fois", { langue: "fr", sha: sha0, fiche: { ...neuve, description: [["details"], "Texte.", ["details"]] } }],
    ["la place des équipements deux fois", { langue: "fr", sha: sha0, fiche: { ...neuve, description: [["equipements"], ["equipements"]] } }],
    ["une liste vide", { langue: "fr", sha: sha0, fiche: { ...neuve, description: [["liste", []]] } }],
    ["un intertitre sans texte", { langue: "fr", sha: sha0, fiche: { ...neuve, description: [["titre", 4]] } }],
    ["une ligne de détails à trois cases", { langue: "fr", sha: sha0, fiche: { ...neuve, details: [["Type", "Villa", "x"]] } }],
    ["un équipement qui n'est pas un texte", { langue: "fr", sha: sha0, fiche: { ...neuve, equipements: [{}] } }],
    ["une photo hors de l'annonce", { langue: "fr", sha: sha0, fiche: { ...neuve, photos: ["/gestion/images/autre.jpg"] } }],
    ["une photo en double", { langue: "fr", sha: sha0, fiche: { ...neuve, photos: [PIECES[0], PIECES[0]] } }],
  ];
  for (const [nom, corps] of refus) {
    r = await ecrireFiche(corps);
    cas(`refusée en 400 : ${nom}, avec un message`, r.status === 400 && typeof r.corps?.erreur === "string" && r.corps.erreur.length > 0 && gh.commits.length === n0);
  }
  // Les plafonds du compositeur (fiche/src/typst du socle), comptés sur la fiche telle qu'elle se lira : adresse,
  // chiffres et prix compris, contact non compris.
  {
    const passe = async (fiche) => {
      const x = await ecrireFiche({ langue: "fr", sha: sha0, fiche });
      gh = fauxGithub(RACINE);
      return x.status === 200;
    };
    const refusee = async (fiche) => (await ecrireFiche({ langue: "fr", sha: sha0, fiche })).status === 400 && gh.commits.length === n0;
    // Un texte de n caractères en mots de 9 lettres.
    const texteDe = (n) => {
      const t = "aaaaaaaaa ".repeat(Math.ceil(n / 10) + 1).slice(0, n);
      return t.endsWith(" ") ? t.slice(0, -1) + "a" : t;
    };
    const maj = (t) => t.toLocaleUpperCase("fr");
    const fixe = [maj(base.adresse), ...(base.confidentiel ? [maj(base.confidentiel)] : []), neuve.titre,
      ...base.chiffres.map((c) => `${maj(c.libelle)} ${c.valeur}`), base.prix, neuve.accroche,
      ...neuve.details.map(([l, v]) => `${l} ${v}`), maj("Équipements et prestations"), ...neuve.equipements]
      .reduce((n, t) => n + [...t].length, 0);
    const reste = 40000 - fixe;
    cas("40 000 caractères tout juste, en mots courts, adresse, chiffres et prix compris : la fiche passe",
      await passe({ ...neuve, description: [texteDe(reste)] }));
    cas("un caractère de plus : refusée", await refusee({ ...neuve, description: [texteDe(reste + 1)] }));
    cas("un mot de 200 caractères passe", await passe({ ...neuve, description: ["a".repeat(200)] }));
    cas("un mot de 201 caractères est refusé, aussi dans un détail", await refusee({ ...neuve, description: ["a".repeat(201)] })
      && await refusee({ ...neuve, details: [["Type", "b".repeat(201)]] }));
    // Accroche 1, trois détails, les équipements (titre et une rangée) 2, le contact 1 : 7 éléments hors description.
    const paragraphes = (n) => Array.from({ length: n }, (_, i) => `Paragraphe ${i}.`);
    cas("400 éléments tout juste : la fiche passe", await passe({ ...neuve, description: paragraphes(393) }));
    cas("401 éléments : refusée", await refusee({ ...neuve, description: paragraphes(394) }));
    // Un saut de page compte pour un élément, comme dans le compositeur (FLUX_MAX) ; la place des détails et des
    // équipements, rien de plus que leurs lignes.
    cas("un saut de page et la place des tableaux : la fiche passe", await passe({ ...neuve, description: ["Texte.", ["equipements"], ["saut"], ["details"], ["titre", "Atouts"]] }));
    cas("392 paragraphes, un saut et la place des deux tableaux : 400 éléments, la fiche passe",
      await passe({ ...neuve, description: [...paragraphes(392), ["saut"], ["details"], ["equipements"]] }));
    cas("393 paragraphes et un saut : 401 éléments, refusée", await refusee({ ...neuve, description: [...paragraphes(393), ["saut"]] }));
  }
  gh = fauxGithub(RACINE);

  r = await ecrireFiche({ langue: "fr", sha: sha0, fiche: neuve });
  const apres = bien();
  cas("la fiche s'enregistre : un commit, la nouvelle version, enregistree: true",
    r.status === 200 && r.corps.enregistree === true && gh.commits.length === 1 && r.corps.sha !== sha0
    && r.corps.sha === (await lireFiche()).corps.sha);
  cas("le commit dit quelle fiche, qui et par où", gh.commits[0].author.name === "Grégory Lyonnet"
    && /^Fiche française de l'annonce cologny-demeure-de-prestige-vue-lac enregistrée par Alix \(WhatsApp\)$/.test(gh.commits[0].message));
  // Écrite d'abord par Alix, sur un bien du site : pas d'alix (il ne se pose qu'à la création, décision du 17.12.2026).
  cas("seule la fiche française est rangée, sous fiche.fr, avec les photos de l'annonce du moment ; la description et tout le reste de l'annonce sont intacts",
    JSON.stringify(apres.fiche) === JSON.stringify({ fr: { ...neuve, photosAnnonce: PIECES } }) && sansFiche(apres) === sansFiche(avant)
    && JSON.stringify(apres.description) === JSON.stringify(avant.description));
  lu = await lireFiche();
  const tiree = { ...lu.corps.fiche };
  cas("relue : les textes rangés, et adresse, prix, chiffres, contact toujours tirés de l'annonce",
    lu.corps.enregistree === true && JSON.stringify(lu.corps.fiche) === JSON.stringify(r.corps.fiche)
    && tiree.titre === neuve.titre && JSON.stringify(tiree.description) === JSON.stringify(neuve.description)
    && JSON.stringify(tiree.details) === JSON.stringify(neuve.details) && JSON.stringify(tiree.equipements) === '["Piscine"]'
    && tiree.accroche === neuve.accroche && tiree.adresse === base.adresse && tiree.prix === base.prix && JSON.stringify(tiree.chiffres) === JSON.stringify(base.chiffres)
    && JSON.stringify(tiree.contact) === JSON.stringify(base.contact) && tiree.langue === "fr" && !("photosAnnonce" in tiree));
  cas("une photo retirée de la fiche reste retirée à la relecture ; les autres gardent l'ordre rangé",
    JSON.stringify(tiree.photos) === JSON.stringify(neuve.photos) && !tiree.photos.includes(PIECES.at(-1)));
  {
    const entiere = await appel(`/api/gestion/annonces/${COLOGNY}`, { entetes: alix() });
    const toutes = await appel("/api/gestion/donnees", { entetes: alix() });
    cas("la fiche ne sort que par sa route : ni l'annonce entière ni la liste de la gestion ne la portent",
      entiere.status === 200 && !("fiche" in entiere.corps.annonce) && toutes.status === 200
      && !toutes.corps.annonces.some((x) => "fiche" in x) && "fiche" in bien());
  }
  const en2 = await lireFiche("en");
  cas("la fiche anglaise reste celle de l'annonce", en2.corps.enregistree === false && JSON.stringify(en2.corps.fiche) === JSON.stringify(en));

  const n1 = gh.commits.length;
  r = await ecrireFiche({ langue: "fr", sha: lu.corps.sha, fiche: neuve });
  cas("la même fiche de nouveau : 200, sans commit, et le client ne peut pas envoyer photosAnnonce", r.status === 200 && r.corps.enregistree === true && r.corps.sha === lu.corps.sha && gh.commits.length === n1
    && (await ecrireFiche({ langue: "fr", sha: lu.corps.sha, fiche: { ...neuve, photosAnnonce: [] } })).status === 400);

  // Une photo retirée de l'annonce, une autre ajoutée : la fiche suit sans être réécrite.
  const fichiers = apres.photos.map(([f]) => f);
  const retiree = neuve.photos[2].slice("/gestion/images/".length);
  await appel(`/api/gestion/annonces/${COLOGNY}/photos`, { methode: "PUT", entetes: alix(), corps: { avant: fichiers, photos: fichiers.filter((f) => decodeURIComponent(retiree) !== f) } });
  const ajout = await appel(`/api/gestion/annonces/${COLOGNY}/photos`, { methode: "POST", entetes: { ...alix(), "Content-Type": "image/jpeg" }, corps: JPEG });
  const nouvelle = "/gestion/images/" + encodeURIComponent(ajout.corps.fichiers[0].slice("/images/".length));
  lu = await lireFiche();
  cas("une photo retirée de l'annonce quitte la fiche ; une photo ajoutée à l'annonce ensuite vient à la fin ; celle retirée de la fiche ne revient pas",
    ajout.status === 201 && !lu.corps.fiche.photos.includes(neuve.photos[2]) && !lu.corps.fiche.photos.includes(PIECES.at(-1))
    && JSON.stringify(lu.corps.fiche.photos) === JSON.stringify([...neuve.photos.filter((p) => p !== neuve.photos[2]), nouvelle])
    && JSON.stringify(bien().fiche.fr) === JSON.stringify({ ...neuve, photosAnnonce: PIECES }));
  const restantes = neuve.photos.filter((p) => p !== neuve.photos[2]);
  r = await ecrireFiche({ langue: "fr", sha: lu.corps.sha, fiche: { ...neuve, photos: restantes } });
  cas("la nouvelle photo écartée de la fiche : un commit, et elle ne revient plus",
    r.status === 200 && JSON.stringify(r.corps.fiche.photos) === JSON.stringify(restantes)
    && bien().fiche.fr.photosAnnonce.includes(nouvelle) && JSON.stringify((await lireFiche()).corps.fiche.photos) === JSON.stringify(restantes));
  lu = await lireFiche();

  // La fiche anglaise s'ajoute sans toucher la française.
  const anglaise = { ...neuve, titre: "Residence retouched for the brochure", photos: [] };
  r = await ecrireFiche({ langue: "en", sha: lu.corps.sha, fiche: anglaise });
  cas("la fiche anglaise se range à côté de la française",
    r.status === 200 && JSON.stringify(bien().fiche.en) === JSON.stringify({ ...anglaise, photosAnnonce: bien().photos.map(([f]) => "/gestion/images/" + encodeURIComponent(f)) })
    && bien().fiche.fr.titre === neuve.titre
    && r.corps.fiche.titre === anglaise.titre && r.corps.fiche.photos.length === 0);
  cas("une fiche inconnue répond 404", (await ecrireFiche({ langue: "fr", sha: r.corps.sha, fiche: neuve }, alix(), "inconnue")).status === 404);
}

// ── Le PDF à télécharger (composé par Alix) ────────────────────
console.log("\n— PDF à télécharger —");
{
  // Alix compose le PDF sur le socle MEGGA ; la gestion le lui demande par la porte, avec la clé du site.
  const sessionLea = await connecter("lea@fourseasonsproperties.ch");
  const SOCLE = { SOCLE_URL: "https://porte.socle.test", SOCLE_SITE_CLE: "c".repeat(40) };
  const vrai = globalThis.fetch;
  const vers = [];
  let reponse = () => new Response("%PDF-1.7 socle", { headers: { "content-type": "application/pdf", "content-disposition": 'attachment; filename="demeure-en.pdf"' } });
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://porte.socle.test/")) return vrai(url, init);
    vers.push({ url: new URL(String(url)), init });
    return reponse();
  };
  const pdf = (chemin, e = env(SOCLE), entetes = sessionLea, slug = COLOGNY) => worker.fetch(req(`/api/gestion/annonces/${slug}/pdf${chemin}`, { headers: entetes }), e);
  try {
    let r = await pdf("?langue=en");
    const v = vers[0];
    cas("un courtier connecté reçoit le PDF du socle en pièce jointe", r.status === 200 && r.headers.get("content-type") === "application/pdf"
      && /attachment; filename="demeure-en\.pdf"/.test(r.headers.get("content-disposition")) && (await r.text()) === "%PDF-1.7 socle");
    cas("la porte reçoit la clé du site, le client, l'annonce, la langue, et le compte du courtier dans un en-tête, jamais dans l'adresse",
      v.url.pathname === "/site/four-seasons-properties/fiche-pdf" && v.init.headers.authorization === `Bearer ${"c".repeat(40)}`
      && v.url.searchParams.get("slug") === COLOGNY && v.url.searchParams.get("langue") === "en" && v.url.searchParams.get("version") === "marque"
      && v.init.headers["x-gestion-compte"] === "lea@fourseasonsproperties.ch" && !v.url.search.includes("@") && v.init.redirect === "manual");
    await (await pdf("?version=anonyme")).text();
    cas("la version anonyme passe, en français par défaut", vers[1].url.searchParams.get("version") === "anonyme" && vers[1].url.searchParams.get("langue") === "fr");
    await (await pdf("?version=n-importe&langue=de")).text();
    cas("une valeur inconnue retombe sur marque et français", vers[2].url.searchParams.get("version") === "marque" && vers[2].url.searchParams.get("langue") === "fr");
    cas("sans session, pas de PDF", (await pdf("", env(SOCLE), {})).status === 401);
    cas("une annonce inconnue répond 404 sans déranger le socle", (await pdf("", env(SOCLE), sessionLea, "inconnue")).status === 404 && vers.length === 3);
    const masquee = gh.donnees().annonces.find((a) => a.slug !== COLOGNY && !a.prive).slug;
    await appel(`/api/gestion/annonces/${masquee}/visibilite`, { methode: "PUT", entetes: alix(), corps: { masquee: true } });
    r = await pdf("", env(SOCLE), sessionLea, masquee);
    cas("une annonce masquée a son PDF aussi", (gh.donnees().masquees || []).some((a) => a.slug === masquee) && r.status === 200 && vers.at(-1).url.searchParams.get("slug") === masquee);
    cas("et sa fiche se lit pour Alix", (await appel(`/api/gestion/annonces/${masquee}/fiche`, { entetes: alix() })).status === 200);
    cas("sans socle réglé, 503 et un message lisible", (await pdf("", env())).status === 503);
    reponse = () => Response.json({ erreur: "annonce inconnue" }, { status: 404 });
    cas("une annonce inconnue du socle répond 404", (await pdf("")).status === 404);
    reponse = () => new Response("boum", { status: 502 });
    r = await pdf("");
    cas("si le socle échoue, 502 et un message lisible, sans le détail", r.status === 502 && /réessayez/i.test((await r.json()).erreur));
    reponse = () => Response.json({ ok: true });
    cas("une réponse qui n'est pas un PDF est refusée", (await pdf("")).status === 502);
    reponse = () => { throw new Error("réseau"); };
    cas("si le socle ne répond pas, 502", (await pdf("")).status === 502);
  } finally { globalThis.fetch = vrai; }
}

// ── L'éditeur de fiche (plan de la fiche PDF, étape 5) ─────────
console.log("\n— éditeur de fiche —");
{
  const { ficheARanger, ficheLue, listesJointes } = await import(pathToFileURL(path.join(SITE, "gestion", "fiche.mjs")));
  const T = (x) => JSON.stringify(x);

  // Les règles de données, une à une.
  const baseU = { titre: "T", accroche: "A", description: ["p", ["liste", ["a"]], ["liste", ["b"]]], details: [["Type", "Villa"]], equipements: ["Piscine"], photos: ["/1", "/2"], adresse: "X" };
  cas("règle 3 : les puces qui se suivent font une liste ; un saut, un intertitre ou un paragraphe la coupe",
    T(listesJointes([["liste", ["a"]], ["liste", ["b", "c"]], ["saut"], ["liste", ["d"]], ["titre", "t"], ["liste", ["e"]], "p", ["liste", ["f"]], ["details"], ["liste", ["g"]]]))
      === T([["liste", ["a", "b", "c"]], ["saut"], ["liste", ["d"]], ["titre", "t"], ["liste", ["e"]], "p", ["liste", ["f"]], ["details"], ["liste", ["g"]]]));
  cas("règle 1 : une fiche toute égale à l'annonce se range vide, puces jointes comprises",
    T(ficheARanger({ titre: "T", accroche: "A", description: ["p", ["liste", ["a", "b"]]], details: [["Type", "Villa"]], equipements: ["Piscine"], photos: ["/1", "/2"] }, baseU)) === "{}");
  const seulTitre = ficheARanger({ titre: "Autre", accroche: "A", description: baseU.description, details: baseU.details, equipements: baseU.equipements, photos: ["/2", "/1"] }, baseU);
  cas("règle 1 : seuls les champs changés se rangent, les photos avec celles de l'annonce du moment",
    T(seulTitre) === T({ titre: "Autre", photos: ["/2", "/1"], photosAnnonce: ["/1", "/2"] }));
  const suivie = ficheLue({ ...baseU, details: [["Type", "Chalet"]], equipements: ["Jardin"], accroche: "B" }, seulTitre);
  cas("règle 1 : à la lecture, un champ non rangé suit l'annonce (détails et équipements compris)",
    suivie.titre === "Autre" && suivie.accroche === "B" && T(suivie.details) === T([["Type", "Chalet"]]) && T(suivie.equipements) === '["Jardin"]' && T(suivie.photos) === T(["/2", "/1"]) && suivie.adresse === "X");
  cas("une fiche rangée avant l'étape 5 (les six champs) se lit comme avant",
    T(ficheLue(baseU, { ...baseU, titre: "Vieux", details: [], photosAnnonce: ["/1", "/2"], photos: ["/2"] })) === T({ ...baseU, titre: "Vieux", details: [], photos: ["/2"] }));

  gh = fauxGithub(RACINE);
  gemini.panne = false;
  const gregF = await connecter("gl@fourseasonsgroup.ch");
  const leaF = await connecter("lea@fourseasonsproperties.ch");
  const tous = () => [...gh.donnees().annonces, ...(gh.donnees().masquees || [])];
  const bien = (slug) => tous().find((a) => a.slug === slug);
  const lireF = (slug, q = "", entetes = gregF) => appel(`/api/gestion/annonces/${slug}/fiche${q}`, { entetes });
  const ecrireF = (slug, corps, entetes = gregF) => appel(`/api/gestion/annonces/${slug}/fiche`, { methode: "PUT", entetes, corps });
  const sixDe = (f) => ({ titre: f.titre, accroche: f.accroche, description: f.description, details: f.details, equipements: f.equipements, photos: f.photos });
  const liste = async () => (await appel("/api/gestion/fiches", { entetes: gregF })).corps.fiches;

  // GET /fiches
  let l = await appel("/api/gestion/fiches", { entetes: gregF });
  const colognyL = l.corps.fiches.find((f) => f.slug === COLOGNY);
  const cologny = bien(COLOGNY);
  cas("la liste des fiches : une ligne par bien, la forme du contrat, la vignette sous /gestion/images",
    l.status === 200 && l.corps.fiches.length === gh.donnees().annonces.length + (gh.donnees().masquees || []).filter((a) => !a.archivee).length
    && T(Object.keys(colognyL)) === T(["slug", "titre", "localite", "reference", "vignette", "brouillon", "alix"])
    && colognyL.titre === cologny.titre && colognyL.localite === cologny.localite && colognyL.reference === (cologny.reference || null)
    && colognyL.vignette === "/gestion/images/" + encodeURIComponent(cologny.photos[0][0]) && colognyL.brouillon === false && colognyL.alix === false);
  cas("une fiche tirée du site n'est jamais un brouillon, même jamais enregistrée", l.corps.fiches.every((f) => f.brouillon === false)
    && (await lireF(COLOGNY)).corps.brouillon === false);
  cas("sans session, pas de liste", (await appel("/api/gestion/fiches")).status === 401);
  const archive = gh.donnees().annonces.find((a) => a.slug !== COLOGNY && !a.prive);
  const masque = gh.donnees().annonces.find((a) => a.slug !== COLOGNY && a.slug !== archive.slug && !a.prive);
  await appel(`/api/gestion/annonces/${archive.slug}/visibilite`, { methode: "PUT", entetes: alix(), corps: { archivee: true } });
  await appel(`/api/gestion/annonces/${masque.slug}/visibilite`, { methode: "PUT", entetes: alix(), corps: { masquee: true } });
  l = await liste();
  cas("comme le Portefeuille : une masquée reste dans la liste, une archivée en sort",
    l.some((f) => f.slug === masque.slug) && !l.some((f) => f.slug === archive.slug));

  // Créer : « Nouvelle fiche » (route 7)
  let r = await appel("/api/gestion/annonces", { methode: "POST", entetes: gregF, corps: { champs: { ...FRANCAIS, fiche: true } } });
  const neuve = r.corps.annonce.slug;
  cas("Nouvelle fiche : la fiche naît dans la langue du texte, jamais enregistrée, sans alix ; l'annonce publique ne la montre pas",
    r.status === 201 && T(bien(neuve).fiche) === T({ langueTexte: "fr" }) && !("fiche" in r.corps.annonce));
  let lu = await lireF(neuve, "?langue=en");
  const luFr = await lireF(neuve);
  cas("l'onglet de l'autre langue est vide (vide, langueTexte) ; celui du texte non",
    lu.corps.vide === true && lu.corps.langueTexte === "fr" && lu.corps.enregistree === false && lu.corps.alix === false
    && luFr.corps.vide === false && luFr.corps.langueTexte === "fr" && lu.corps.brouillon === true && luFr.corps.brouillon === true);
  cas("une fiche d'un bien sans « Nouvelle fiche » : ni vide ni langue du texte",
    (await lireF(COLOGNY, "?langue=en")).corps.vide === false && (await lireF(COLOGNY)).corps.langueTexte === null);
  r = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: { ...FRANCAIS, titre: NOUVELLE.en.titre, accroche: NOUVELLE.en.accroche, description: NOUVELLE.en.description, langueOrigine: "en", fiche: true } } });
  const parAlix = r.corps.annonce.slug;
  l = await liste();
  cas("créée par Alix en anglais : alix, langueTexte en ; en tête de liste, le titre anglais, en brouillon",
    r.status === 201 && T(bien(parAlix).fiche) === T({ langueTexte: "en", alix: true })
    && l[0].slug === parAlix && l[0].titre === NOUVELLE.en.titre && l[0].brouillon === true && l[0].alix === true
    && l[1].slug === neuve && (await lireF(parAlix)).corps.vide === true);

  // Traduire (route 5)
  const fr0 = luFr.corps.fiche;
  const en0 = lu.corps.fiche;
  gemini.appels.length = 0;
  r = await appel(`/api/gestion/annonces/${neuve}/fiche/traduire`, { methode: "POST", entetes: gregF, corps: { de: "fr", fiche: sixDe(fr0) } });
  cas("traduire une fiche restée celle de l'annonce : l'anglais de l'annonce, sans appel au modèle",
    r.status === 200 && gemini.appels.length === 0 && T(r.corps.fiche) === T(sixDe(en0)));
  const nG = gh.commits.length;
  let ecrit = await ecrireF(neuve, { langue: "en", sha: (await lireF(neuve)).corps.sha, fiche: r.corps.fiche });
  cas("enregistrée telle quelle, l'anglais traduit suit l'annonce : rien de rangé, l'onglet n'est plus vide",
    ecrit.status === 200 && gh.commits.length === nG + 1 && T(bien(neuve).fiche) === T({ langueTexte: "fr", en: {} })
    && ecrit.corps.vide === false && ecrit.corps.enregistree === true && ecrit.corps.brouillon === false
    && (await lireF(neuve)).corps.brouillon === false && (await liste()).find((f) => f.slug === neuve).brouillon === false);
  // « Sud-ouest » : le châssis du site le traduit ; la surface, l'annonce.
  const surface = fr0.details.findIndex(([x]) => x === "Surface habitable");
  const brouillon = { ...sixDe(fr0), titre: "Titre propre à la fiche", accroche: "",
    description: ["Un paragraphe.", ["saut"], ["titre", "Atouts"], ["liste", ["Vue"]], ["liste", ["Parc"]], ["details"]],
    details: [["Type", fr0.details[0][1]], ["Orientation", "Sud-ouest"], fr0.details[surface]], equipements: ["Piscine", "Cave à vin"] };
  gemini.appels.length = 0;
  r = await appel(`/api/gestion/annonces/${neuve}/fiche/traduire`, { methode: "POST", entetes: gregF, corps: { de: "fr", fiche: brouillon } });
  const envoye = gemini.appels[0] || {};
  cas("un brouillon retouché : un seul appel, sans les marques, sans ce que l'annonce ou le site traduisent déjà",
    r.status === 200 && gemini.appels.length === 1 && envoye.titre === brouillon.titre && !("accroche" in envoye)
    && T(envoye.description) === T(["Un paragraphe.", ["titre", "Atouts"], ["liste", ["Vue", "Parc"]], ["liste", ["Orientation", "Cave à vin"]]]));
  const tr = r.corps.fiche;
  cas("la fiche traduite garde les marques à leur place, les photos, et traduit libellés, valeurs et équipements",
    tr.titre === "EN: " + brouillon.titre && tr.accroche === ""
    && T(tr.description) === T(["EN: Un paragraphe.", ["saut"], ["titre", "EN: Atouts"], ["liste", ["EN: Vue", "EN: Parc"]], ["details"]])
    && T(tr.details) === T([["Type", en0.details[0][1]], ["EN: Orientation", "South-west"], en0.details[surface]]) && en0.details[surface][0] === "Living area"
    && T(tr.equipements) === T(["Swimming pool", "EN: Cave à vin"]) && T(tr.photos) === T(brouillon.photos) && gh.commits.length === nG + 1);
  gemini.appels.length = 0;
  r = await appel(`/api/gestion/annonces/${parAlix}/fiche/traduire`, { methode: "POST", entetes: gregF, corps: { de: "en", fiche: { ...sixDe((await lireF(parAlix, "?langue=en")).corps.fiche), titre: "A brochure title" } } });
  cas("de l'anglais vers le français : le sens en-fr", r.status === 200 && gemini.sens.at(-1) === "en-fr" && r.corps.fiche.titre === "FR: A brochure title");
  gemini.panne = true;
  r = await appel(`/api/gestion/annonces/${neuve}/fiche/traduire`, { methode: "POST", entetes: gregF, corps: { de: "fr", fiche: brouillon } });
  gemini.panne = false;
  cas("traduction en panne : 502 et le texte validé", r.status === 502 && r.corps.erreur === "La traduction n'a pas pu être faite." && gh.commits.length === nG + 1);
  r = await appel(`/api/gestion/annonces/${neuve}/fiche/traduire`, { methode: "POST", entetes: gregF, corps: { de: "fr", fiche: brouillon }, e: env({ GEMINI_API_KEY: "" }) });
  cas("sans clé de traduction : le même texte", r.status === 502 && r.corps.erreur === "La traduction n'a pas pu être faite.");
  gemini.appels.length = 0;
  r = await appel(`/api/gestion/annonces/${neuve}/fiche/traduire`, { methode: "POST", entetes: gregF, corps: { de: "fr", fiche: { ...brouillon, description: ["aaaaaaaaa ".repeat(4100)] } } });
  cas("traduire une fiche trop longue pour le compositeur : 400 et son message, sans appel au modèle",
    r.status === 400 && /trop de texte/.test(r.corps?.erreur) && gemini.appels.length === 0);
  cas("traduire : langue inconnue, fiche illisible, bien d'un autre, bien inconnu",
    (await appel(`/api/gestion/annonces/${neuve}/fiche/traduire`, { methode: "POST", entetes: gregF, corps: { de: "de", fiche: brouillon } })).status === 400
    && (await appel(`/api/gestion/annonces/${neuve}/fiche/traduire`, { methode: "POST", entetes: gregF, corps: { de: "fr", fiche: { ...brouillon, photos: ["/gestion/images/x.jpg"] } } })).status === 400
    && (await appel(`/api/gestion/annonces/${COLOGNY}/fiche/traduire`, { methode: "POST", entetes: leaF, corps: { de: "fr", fiche: sixDe(fr) } })).status === 403
    && (await appel(`/api/gestion/annonces/inconnue/fiche/traduire`, { methode: "POST", entetes: gregF, corps: { de: "fr", fiche: brouillon } })).status === 404);

  // Règles 1, 3 et 5 au PUT
  lu = await lireF(COLOGNY);
  ecrit = await ecrireF(COLOGNY, { langue: "fr", sha: lu.corps.sha, fiche: { ...sixDe(lu.corps.fiche), titre: "Titre de fiche",
    description: [...lu.corps.fiche.description, ["liste", ["Un"]], ["liste", ["Deux"]], ["saut"], ["liste", ["Trois"]]] } });
  cas("PUT : seuls le titre et la description se rangent, les puces jointes ; Greg n'est pas Alix",
    ecrit.status === 200 && T(Object.keys(bien(COLOGNY).fiche.fr)) === T(["titre", "description"]) && !("alix" in bien(COLOGNY).fiche)
    && T(bien(COLOGNY).fiche.fr.description.slice(-3)) === T([["liste", ["Un", "Deux"]], ["saut"], ["liste", ["Trois"]]]));
  {
    // L'annonce change ensuite (détails, équipements) : la fiche la suit.
    const d = gh.donnees();
    const a = d.annonces.find((x) => x.slug === COLOGNY);
    a.details[0][1] = "Chalet";
    a.equipements = ["garden"];
    gh.poser("config/myproperties-objets.json", JSON.stringify(d, null, 2) + "\n");
  }
  lu = await lireF(COLOGNY);
  cas("relue : détails et équipements suivent l'annonce changée depuis, le titre rangé reste",
    lu.corps.fiche.titre === "Titre de fiche" && lu.corps.fiche.details[0][1] === "Chalet" && T(lu.corps.fiche.equipements) === '["Jardin"]');
  const site = await lireF(COLOGNY, "?source=site");
  cas("?source=site : la fiche que l'annonce donne, sans ce qui est rangé ; la fiche reste enregistrée",
    site.status === 200 && site.corps.fiche.titre === bien(COLOGNY).titre && site.corps.enregistree === true && site.corps.sha === lu.corps.sha);
  ecrit = await ecrireF(COLOGNY, { langue: "fr", sha: lu.corps.sha, fiche: sixDe(site.corps.fiche) });
  cas("reprendre la fiche du site puis enregistrer : elle suit de nouveau l'annonce (rangée vide)",
    ecrit.status === 200 && T(bien(COLOGNY).fiche) === T({ fr: {} }) && ecrit.corps.fiche.titre === bien(COLOGNY).titre);
  const autreBien = gh.donnees().annonces.find((a) => a.courtier === "gregory-lyonnet" && a.slug !== COLOGNY && !a.fiche);
  let lA = await lireF(autreBien.slug, "", alix());
  ecrit = await ecrireF(autreBien.slug, { langue: "fr", sha: lA.corps.sha, fiche: { ...sixDe(lA.corps.fiche), titre: "Par Alix" } }, alix());
  lA = await lireF(autreBien.slug);
  ecrit = await ecrireF(autreBien.slug, { langue: "en", sha: lA.corps.sha, fiche: { ...sixDe((await lireF(autreBien.slug, "?langue=en")).corps.fiche), titre: "By Greg" } });
  cas("un premier enregistrement d'Alix sur un bien du site ne pose pas alix (décision du 17.12.2026)",
    ecrit.status === 200 && !("alix" in bien(autreBien.slug).fiche) && ecrit.corps.alix === false
    && (await liste()).find((f) => f.slug === autreBien.slug).alix === false);
  {
    const lP = await lireF(parAlix, "?langue=en");
    const e2 = await ecrireF(parAlix, { langue: "en", sha: lP.corps.sha, fiche: { ...sixDe(lP.corps.fiche), titre: "By Greg" } });
    cas("règle 5 : créée par Alix avec sa fiche, elle le garde ; une écriture de Greg ne l'efface pas, et ce n'est plus un brouillon",
      e2.status === 200 && bien(parAlix).fiche.alix === true && e2.corps.alix === true && e2.corps.brouillon === false
      && (await liste()).find((f) => f.slug === parAlix).alix === true);
  }

  // Supprimer, remettre (route 6)
  const avant = T(bien(autreBien.slug).fiche);
  lA = await lireF(autreBien.slug);
  const supprimer = (corps, entetes = gregF, slug = autreBien.slug) => appel(`/api/gestion/annonces/${slug}/fiche`, { methode: "DELETE", entetes, corps });
  const remettre = (corps, entetes = gregF, slug = autreBien.slug) => appel(`/api/gestion/annonces/${slug}/fiche/remettre`, { methode: "POST", entetes, corps });
  const n1 = gh.commits.length;
  cas("supprimer : sans version, 400 ; version périmée, 409 ; bien d'un autre, 403 ; bien inconnu, 404 ; rien d'écrit",
    (await supprimer({})).status === 400 && (await supprimer({ sha: "perime" })).status === 409
    && (await supprimer({ sha: lA.corps.sha }, leaF)).status === 403 && (await supprimer({ sha: lA.corps.sha }, gregF, "inconnue")).status === 404
    && gh.commits.length === n1);
  r = await supprimer({ sha: lA.corps.sha });
  cas("supprimer : {sha}, un commit, le bien sort de la liste, l'annonce du site ne bouge pas, la fiche se relit d'avant",
    r.status === 200 && typeof r.corps.sha === "string" && r.corps.sha !== lA.corps.sha && T(Object.keys(r.corps)) === '["sha"]' && gh.commits.length === n1 + 1
    && /^Fiche de l'annonce .+ supprimée depuis la gestion$/.test(gh.commits.at(-1).message)
    && !(await liste()).some((f) => f.slug === autreBien.slug) && bien(autreBien.slug).titre === autreBien.titre
    && (await lireF(autreBien.slug)).corps.enregistree === false && (await lireF(autreBien.slug)).corps.fiche.titre === autreBien.titre);
  const r2 = await supprimer({ sha: r.corps.sha });
  cas("supprimer deux fois : rien d'écrit", r2.status === 200 && r2.corps.sha === r.corps.sha && gh.commits.length === n1 + 1);
  const rm = await remettre({ sha: r.corps.sha });
  cas("remettre : la fiche exactement comme avant, de retour dans la liste",
    rm.status === 200 && T(bien(autreBien.slug).fiche) === avant && gh.commits.length === n1 + 2
    && (await liste()).find((f) => f.slug === autreBien.slug)?.titre === "Par Alix" && (await lireF(autreBien.slug)).corps.fiche.titre === "Par Alix");
  cas("remettre une fiche qui n'est pas supprimée : rien d'écrit ; version périmée : 409",
    (await remettre({ sha: rm.corps.sha })).status === 200 && gh.commits.length === n1 + 2 && (await remettre({ sha: "perime" })).status === 409);
  r = await supprimer(null, gregF, neuve);
  r = await appel(`/api/gestion/annonces/${neuve}/fiche?sha=${encodeURIComponent((await lireF(neuve)).corps.sha)}`, { methode: "DELETE", entetes: gregF });
  cas("la version peut aussi venir de l'adresse (?sha=)", r.status === 200 && "supprimee" in bien(neuve).fiche);
  cas("supprimée après un enregistrement : pas un brouillon", (await lireF(neuve)).corps.brouillon === false);
  lu = await lireF(neuve);
  ecrit = await ecrireF(neuve, { langue: "fr", sha: lu.corps.sha, fiche: { ...sixDe(lu.corps.fiche), titre: "Renaît" } });
  cas("enregistrer une fiche supprimée la fait renaître avec cette seule langue, langueTexte gardée",
    ecrit.status === 200 && T(bien(neuve).fiche) === T({ langueTexte: "fr", fr: { titre: "Renaît" } }) && (await liste()).some((f) => f.slug === neuve));

  // Le plafond du corps (256 Kio) : annoncé ou lu, 413, rien d'écrit.
  {
    const gros = { langue: "fr", sha: "x", de: "fr", fiche: { titre: "x".repeat(300 * 1024) } };
    const nP = gh.commits.length;
    const routes = [["PUT", "fiche"], ["DELETE", "fiche"], ["POST", "fiche/remettre"], ["POST", "fiche/apercu"], ["POST", "fiche/traduire"]];
    const statuts = [];
    for (const [methode, sous] of routes) statuts.push((await appel(`/api/gestion/annonces/${COLOGNY}/${sous}`, { methode, entetes: gregF, corps: gros })).status);
    const annonce = await appel(`/api/gestion/annonces/${COLOGNY}/fiche`, { methode: "PUT", entetes: { ...gregF, "Content-Length": String(300 * 1024) }, corps: { langue: "fr" } });
    cas("un corps de plus de 256 Kio : 413 sur les cinq routes de la fiche, annoncé ou non, rien d'écrit",
      statuts.every((s) => s === 413) && annonce.status === 413 && annonce.corps.erreur === "La fiche est trop lourde pour être enregistrée." && gh.commits.length === nP);
  }

  // L'aperçu (route 4)
  const vrai = globalThis.fetch;
  const vers = [];
  let reponse = () => Response.json({ pages: 3, hauteur_utile: 640, carte: [{ page: 1, genre: "couverture", hauteur: null, blocs: [] }], photos: [] });
  globalThis.fetch = async (url, init) => {
    if (!String(url).startsWith("https://porte.socle.test/")) return vrai(url, init);
    vers.push({ url: new URL(String(url)), init });
    return reponse();
  };
  const apercu = (corps, slug = COLOGNY, e = env(SOCLE_F), entetes = leaF) => appel(`/api/gestion/annonces/${slug}/fiche/apercu`, { methode: "POST", entetes, corps, e });
  const SOCLE_F = { SOCLE_URL: "https://porte.socle.test", SOCLE_SITE_CLE: "c".repeat(40) };
  try {
    lu = await lireF(COLOGNY);
    const nA = gh.commits.length;
    const ficheA = { ...sixDe(lu.corps.fiche), description: ["Texte.", ["liste", ["a"]], ["liste", ["b"]], ["saut"], ["details"]] };
    r = await apercu({ langue: "en", version: "anonyme", fiche: ficheA }, COLOGNY, env(SOCLE_F));
    const v = vers[0];
    const corpsV = JSON.parse(v?.init.body || "{}");
    cas("aperçu : {pages, hauteur_utile, carte} du socle, sans rien écrire",
      r.status === 200 && r.corps.pages === 3 && r.corps.hauteur_utile === 640 && r.corps.carte[0].genre === "couverture"
      && T(Object.keys(r.corps)) === '["pages","hauteur_utile","carte"]' && gh.commits.length === nA);
    cas("aperçu : la fiche envoyée porte les six champs, jamais photosAnnonce", T(Object.keys(corpsV.fiche)) === T(["titre", "accroche", "description", "details", "equipements", "photos"]));
    cas("aperçu : POST /site/<client>/fiche-pdf?carte=1, la clé, le compte en en-tête, {slug, version, langue, fiche} puces jointes",
      v.init.method === "POST" && v.url.pathname === "/site/four-seasons-properties/fiche-pdf" && v.url.search === "?carte=1"
      && v.init.headers.authorization === `Bearer ${"c".repeat(40)}` && v.init.headers["x-gestion-compte"] === "lea@fourseasonsproperties.ch"
      && v.init.redirect === "manual" && T(Object.keys(corpsV)) === T(["slug", "version", "langue", "fiche"])
      && corpsV.slug === COLOGNY && corpsV.version === "anonyme" && corpsV.langue === "en"
      && T(corpsV.fiche.description) === T(["Texte.", ["liste", ["a", "b"]], ["saut"], ["details"]]) && T(corpsV.fiche.photos) === T(ficheA.photos));
    await apercu({ langue: "fr", version: "autre", fiche: ficheA });
    cas("aperçu : une version inconnue retombe sur marque", JSON.parse(vers[1].init.body).version === "marque");
    const nV = vers.length;
    cas("aperçu : les filets du PUT d'abord (400 avec le message), sans déranger le socle",
      (await apercu({ langue: "de", fiche: ficheA })).status === 400
      && (await apercu({ langue: "fr", fiche: { ...ficheA, titre: "" } })).corps?.erreur === "Le titre de la fiche est vide."
      && /trop de texte/.test((await apercu({ langue: "fr", fiche: { ...ficheA, description: ["aaaaaaaaa ".repeat(4100)] } })).corps?.erreur)
      && (await apercu(null)).status === 400 && vers.length === nV);
    cas("aperçu : bien inconnu 404 ; sans socle réglé 503", (await apercu({ langue: "fr", fiche: ficheA }, "inconnue")).status === 404
      && (await apercu({ langue: "fr", fiche: ficheA }, COLOGNY, env())).status === 503 && vers.length === nV);
    cas("aperçu : une annonce masquée aussi", (await apercu({ langue: "fr", fiche: sixDe((await lireF(masque.slug)).corps.fiche) }, masque.slug)).status === 200);
    const ECHEC = "Le PDF n'a pas pu être composé. Réessayez dans un instant.";
    reponse = () => new Response("boum", { status: 500 });
    r = await apercu({ langue: "fr", fiche: ficheA });
    cas("aperçu : le socle échoue, 502 et le texte existant", r.status === 502 && r.corps.erreur === ECHEC);
    reponse = () => { throw new Error("délai dépassé"); };
    r = await apercu({ langue: "fr", fiche: ficheA });
    cas("aperçu : le socle ne répond pas, le même 502", r.status === 502 && r.corps.erreur === ECHEC);
    reponse = () => new Response("%PDF-1.7", { headers: { "content-type": "application/pdf" } });
    cas("aperçu : une réponse sans carte est refusée", (await apercu({ langue: "fr", fiche: ficheA })).status === 502);
    reponse = () => Response.json({ pages: 0, carte: [] });
    cas("aperçu : zéro page est refusé", (await apercu({ langue: "fr", fiche: ficheA })).status === 502);
    reponse = () => Response.json({ pages: 2, hauteur_utile: 640, carte: null, photos: [] });
    r = await apercu({ langue: "fr", fiche: ficheA });
    cas("aperçu : composée avec pdfme, la carte vaut null", r.status === 200 && r.corps.pages === 2 && r.corps.carte === null);
    reponse = () => Response.json({ erreur: "fiche refusée", raison: "Le nom de la résidence trahit l'adresse dans la version anonyme." }, { status: 422 });
    r = await apercu({ langue: "fr", fiche: ficheA });
    cas("aperçu : 422 du socle avec une phrase pour Greg, 400 et la raison telle quelle",
      r.status === 400 && r.corps.erreur === "Le nom de la résidence trahit l'adresse dans la version anonyme.");
    const journal = [];
    const vraiErreur = console.error;
    console.error = (...x) => journal.push(x.map(String).join(" "));
    const raisons = [
      ["la fiche a trop de texte (40000 caractères au plus)", "La fiche a trop de texte (40000 caractères au plus)."],
      ["la fiche anonyme ne part pas : la description (page 2) contient un numéro de téléphone (« +41 22 000 00 00 »)",
        "La fiche anonyme ne part pas : la description (page 2) contient un numéro de téléphone (« +41 22 000 00 00 »)."],
      ["le contrôle du PDF a échoué : 6 texte(s) absent(s) du PDF : « Vue » …", "Le contrôle du PDF a échoué : 6 texte(s) absent(s) du PDF : « Vue » …"],
    ];
    let toutes = true;
    for (const [brute, lue] of raisons) {
      reponse = () => Response.json({ erreur: "fiche refusée", raison: brute }, { status: 422 });
      r = await apercu({ langue: "fr", fiche: ficheA });
      toutes &&= r.status === 400 && r.corps.erreur === lue;
    }
    cas("aperçu : les raisons du socle (minuscule, sans point) rendues lisibles", toutes);
    for (const lien of ["l'accroche contient une adresse web (« https://exemple.ch »)", "<b>non</b>", "texte_hors_page p4", "voir www.exemple.ch"]) {
      reponse = () => Response.json({ erreur: "fiche refusée", raison: lien }, { status: 422 });
      r = await apercu({ langue: "fr", fiche: ficheA });
      toutes &&= r.status === 502 && r.corps.erreur === ECHEC;
    }
    console.error = vraiErreur;
    cas("aperçu : une raison avec balisage, lien ou identifiant : 502 et le texte de l'échec", toutes);
    cas("aperçu : la raison du socle n'est jamais au journal, seulement le statut et l'erreur",
      journal.length > 0 && journal.every((l) => !/raison|exemple|hors_page|\+41/.test(l)) && journal.some((l) => /422 fiche refusée/.test(l)));
    reponse = () => Response.json({ erreur: "fiche refusée", raison: "texte_hors_page p4" }, { status: 422 });
    r = await apercu({ langue: "fr", fiche: ficheA });
    cas("aperçu : 422 avec une raison technique, 502 et le texte de l'échec", r.status === 502 && r.corps.erreur === ECHEC);
    for (const statut of [503, 504, 413, 400]) {
      reponse = () => Response.json({ erreur: "x" }, { status: statut });
      r = await apercu({ langue: "fr", fiche: ficheA });
      cas(`aperçu : ${statut} du socle, 502 et le texte de l'échec`, r.status === 502 && r.corps.erreur === ECHEC);
    }
    reponse = () => Response.json({ erreur: "annonce inconnue" }, { status: 404 });
    r = await apercu({ langue: "fr", fiche: ficheA });
    cas("aperçu : une annonce inconnue du socle répond 404", r.status === 404 && r.corps.erreur === "Annonce introuvable.");
    for (const autre of [{ erreur: "agent inconnu" }, { erreur: "introuvable" }, null]) {
      reponse = () => (autre ? Response.json(autre, { status: 404 }) : new Response("absent", { status: 404 }));
      r = await apercu({ langue: "fr", fiche: ficheA });
      cas(`aperçu : un autre 404 du socle (${autre?.erreur || "sans corps"}), 502 et le texte de l'échec`, r.status === 502 && r.corps.erreur === ECHEC);
    }
  } finally { globalThis.fetch = vrai; }
}

// ── Les mots de passe (site et biens privés) ───────────────────
console.log("\n— mots de passe —");
const { oublierAcces } = await import(pathToFileURL(path.join(SITE, "gestion", "acces.mjs")));
gh = fauxGithub(RACINE);
oublierAcces();
const greg = await connecter("gl@fourseasonsgroup.ch");
const lea2 = await connecter("lea@fourseasonsproperties.ch");
const OFF = BIEN_ESSAI.slug;
const pageSite = (chemin, cookie = "") => worker.fetch(req(chemin, { headers: cookie ? { Cookie: cookie } : {} }), env());
const entrer = async (chemin, pass) => {
  const r = await worker.fetch(req("/__acces", { method: "POST", body: new URLSearchParams({ pass, path: chemin }) }),
    env({ ASSETS: { fetch: () => new Response("<html><body><form></form></body></html>") } }));
  return { status: r.status, cookie: (r.headers.get("Set-Cookie") || "").split(";")[0] };
};

const avantSite = await entrer("/", "preversion");
cas("sans mot de passe enregistré, celui de Cloudflare ouvre le site", avantSite.status === 303);
cas("Alix ne lit pas les mots de passe", (await appel("/api/gestion/acces", { entetes: alix() })).status === 403);
cas("un courtier ne change pas celui du site",
  (await appel("/api/gestion/acces/site", { methode: "PUT", entetes: lea2, corps: { motDePasse: "nouveau-site" } })).status === 403);
cas("un mot de passe trop court est refusé",
  (await appel("/api/gestion/acces/site", { methode: "PUT", entetes: greg, corps: { motDePasse: "abc" } })).status === 400);
const change = await appel("/api/gestion/acces/site", { methode: "PUT", entetes: greg, corps: { motDePasse: "Lac-Leman-2027" } });
cas("Grégory change le mot de passe du site, sans commit", change.status === 200 && gh.commits.length === 0);
cas("il est rangé chiffré dans R2, sous une clé que le site ne sert pas",
  R2.objets.has("acces/mots-de-passe.json") && !new TextDecoder().decode(R2.objets.get("acces/mots-de-passe.json").octets).includes("Lac-Leman-2027")
  && (await pageSite("/images/acces%2Fmots-de-passe.json", avantSite.cookie)).status !== 200);
cas("l'ancien mot de passe n'ouvre plus, ni l'ancien cookie",
  (await entrer("/", "preversion")).status === 401 && (await pageSite("/", avantSite.cookie)).status === 401);
const apresSite = await entrer("/", "Lac-Leman-2027");
cas("le nouveau ouvre le site", apresSite.status === 303 && (await pageSite("/", apresSite.cookie)).status !== 401);
oublierAcces();
cas("le nouveau tient après relecture (déchiffrement)", (await entrer("/", "Lac-Leman-2027")).status === 303);
cas("Grégory relit le mot de passe du site pour le copier",
  (await appel("/api/gestion/acces", { entetes: greg })).corps?.site === "Lac-Leman-2027");

cas("un courtier ne touche pas au bien d'un autre",
  (await appel(`/api/gestion/annonces/${OFF}/acces`, { methode: "PUT", entetes: lea2, corps: { prive: true, motDePasse: "volé-volé" } })).status === 403);
const motBien = await appel(`/api/gestion/annonces/${OFF}/acces`, { methode: "PUT", entetes: greg, corps: { prive: true, motDePasse: "Capite-2027" } });
cas("le mot de passe d'un bien déjà privé change sans commit", motBien.status === 200 && motBien.corps.redeploiement === false && gh.commits.length === 0);
cas("Alix ne rend jamais public un mandat hors marché, même pour Greg",
  (await appel(`/api/gestion/annonces/${OFF}/acces`, { methode: "PUT", entetes: alix(), corps: { prive: false } })).status === 403 && gh.commits.length === 0);
const bienOuvert = await entrer(`/property/${OFF}`, "Capite-2027");
cas("il ouvre la fiche du bien, et seulement elle",
  bienOuvert.status === 303 && /^mp_offmarket_essai=/.test(bienOuvert.cookie) && (await pageSite(`/property/${OFF}`, bienOuvert.cookie)).status !== 401
  && (await pageSite(`/property/${OFF}`, apresSite.cookie)).status === 401);
const lu = (await appel("/api/gestion/acces", { entetes: greg })).corps;
cas("Grégory le relit pour le copier ; Léa ne voit pas ceux des autres",
  lu.biens[OFF] === "Capite-2027" && (await appel("/api/gestion/acces", { entetes: lea2 })).corps.site === null
  && !(OFF in (await appel("/api/gestion/acces", { entetes: lea2 })).corps.biens));

// La porte de fspmarbella.com (Greg, 14.11.2026) : fermée ou ouverte depuis la gestion ou par Alix.
const porteMarbella = (corps, entetes = greg) => appel("/api/gestion/acces/porte/marbella", { methode: "PUT", entetes, corps });
const objetPorte = () => JSON.parse(new TextDecoder().decode(R2.objets.get("acces/porte-marbella.json").octets));
cas("un courtier ne ferme pas le site Marbella", (await porteMarbella({ actif: true, motDePasse: "Riviera-2027" }, lea2)).status === 403);
cas("un site inconnu n'a pas de porte", (await appel("/api/gestion/acces/porte/lausanne", { methode: "PUT", entetes: greg, corps: { actif: true, motDePasse: "Riviera-2027" } })).status === 404);
cas("fermer sans aucun mot de passe est refusé", (await porteMarbella({ actif: true })).status === 400);
const ferme = await porteMarbella({ actif: true, motDePasse: "Riviera-2027" });
cas("Greg ferme le site Marbella, sans commit", ferme.status === 200 && ferme.corps.actif === true && ferme.corps.motDePasse === "Riviera-2027" && gh.commits.length === 0);
cas("le site Marbella ne lit que l'état et l'empreinte, jamais le mot de passe",
  objetPorte().actif === true && /^[0-9a-f]{64}$/.test(objetPorte().empreinte) && !JSON.stringify(objetPorte()).includes("Riviera"));
const ouvre = await porteMarbella({ actif: false });
cas("Greg le rouvre", ouvre.status === 200 && objetPorte().actif === false && objetPorte().empreinte === "");
const refermeParAlix = await porteMarbella({ actif: true, motDePasseSiAbsent: "Autre-0001" }, alix());
cas("refermé par Alix, il reprend le dernier mot de passe, renvoyé pour être envoyé à Greg",
  refermeParAlix.status === 200 && refermeParAlix.corps.motDePasse === "Riviera-2027");
cas("Greg relit l'état et le mot de passe pour le copier ; Léa non",
  (await appel("/api/gestion/acces", { entetes: greg })).corps.portes?.marbella?.motDePasse === "Riviera-2027"
  && (await appel("/api/gestion/acces", { entetes: greg })).corps.portes.marbella.actif === true
  && (await appel("/api/gestion/acces", { entetes: lea2 })).corps.portes === null);
cas("le mot de passe du site principal n'a pas bougé", (await appel("/api/gestion/acces", { entetes: greg })).corps.site === "Lac-Leman-2027");
await porteMarbella({ actif: false });

// La porte de fspdubai.com (Greg, 15.11.2026) : la même, à part de celle de Marbella.
const porteDubai = (corps, entetes = greg) => appel("/api/gestion/acces/porte/dubai", { methode: "PUT", entetes, corps });
const objetDubai = () => JSON.parse(new TextDecoder().decode(R2.objets.get("acces/porte-dubai.json").octets));
cas("un courtier ne ferme pas le site Dubaï", (await porteDubai({ actif: true, motDePasse: "Azur-2027" }, lea2)).status === 403);
const fermeDubai = await porteDubai({ actif: true, motDePasse: "Azur-2027" });
cas("Greg ferme le site Dubaï : son objet, l'empreinte seule",
  fermeDubai.status === 200 && objetDubai().actif === true && /^[0-9a-f]{64}$/.test(objetDubai().empreinte) && !JSON.stringify(objetDubai()).includes("Azur"));
cas("la porte de Marbella n'a pas bougé", objetPorte().actif === false);
cas("Greg relit le mot de passe de Dubaï pour le copier",
  (await appel("/api/gestion/acces", { entetes: greg })).corps.portes?.dubai?.motDePasse === "Azur-2027");
await porteDubai({ actif: false });
cas("Greg rouvre le site Dubaï", objetDubai().actif === false && objetDubai().empreinte === "");

// Le site de Genève (Greg, 16.11.2026) : fermé par défaut, sous le mot de passe du site ; Greg l'ouvre à tous, et le referme.
const porteGeneve = (corps, entetes = greg) => appel("/api/gestion/acces/porte/geneve", { methode: "PUT", entetes, corps });
const objetGeneve = () => JSON.parse(new TextDecoder().decode(R2.objets.get("acces/ouverture-geneve.json").octets));
const luGeneve = async () => (await appel("/api/gestion/acces", { entetes: greg })).corps.portes?.geneve;
cas("par défaut, Genève est fermé", !R2.objets.has("acces/ouverture-geneve.json") && (await luGeneve())?.actif === true
  && (await pageSite("/")).status === 401);
cas("un courtier n'ouvre pas Genève", (await porteGeneve({ actif: false }, lea2)).status === 403 && (await pageSite("/")).status === 401);
const ouvreGeneve = await porteGeneve({ actif: false });
cas("Greg ouvre Genève à tous, sans commit, sans toucher au mot de passe du site",
  ouvreGeneve.status === 200 && ouvreGeneve.corps.actif === false && ouvreGeneve.corps.motDePasse === null && gh.commits.length === 0
  && objetGeneve().ouvert === true && (await luGeneve()).actif === false && (await appel("/api/gestion/acces", { entetes: greg })).corps.site === "Lac-Leman-2027");
cas("Genève ouvert : l'accueil et les pages, sans mot de passe", (await pageSite("/")).status !== 401 && (await pageSite("/en/about")).status !== 401);
cas("une fiche off-market garde son mot de passe, ses photos aussi",
  (await pageSite(`/property/${OFF}`)).status === 401 && (await pageSite(`/en/property/${OFF}`)).status === 401
  && (await pageSite(`/property/${OFF}`, bienOuvert.cookie)).status !== 401);
cas("la gestion reste fermée sur le site", (await pageSite("/api/gestion/acces")).status !== 200);
cas("Marbella et Dubaï n'ont pas bougé", objetPorte().actif === false && objetDubai().actif === false);
const refermeAlix = await porteGeneve({ actif: true, motDePasseSiAbsent: "Autre-0002" }, alix());
cas("refermé par Alix sans mot de passe neuf : celui du site reste, et ne lui est pas rendu",
  refermeAlix.status === 200 && refermeAlix.corps.actif === true && refermeAlix.corps.motDePasse === null
  && !JSON.stringify(refermeAlix.corps).includes("Lac-Leman-2027") && objetGeneve().ouvert === false
  && (await appel("/api/gestion/acces", { entetes: greg })).corps.site === "Lac-Leman-2027");
cas("Genève refermé : de nouveau le mot de passe", (await pageSite("/")).status === 401 && (await entrer("/", "Lac-Leman-2027")).status === 303);
await porteGeneve({ actif: false });
cas("un mot de passe trop court ne referme rien", (await porteGeneve({ actif: true, motDePasse: "abc" })).status === 400 && objetGeneve().ouvert === true);
const refermeNeuf = await porteGeneve({ actif: true, motDePasse: "Leman-Neuf-2027" });
cas("refermé avec un mot de passe neuf : il devient celui du site",
  refermeNeuf.status === 200 && refermeNeuf.corps.motDePasse === "Leman-Neuf-2027" && objetGeneve().ouvert === false
  && (await entrer("/", "Leman-Neuf-2027")).status === 303 && (await entrer("/", "Lac-Leman-2027")).status === 401);
await appel("/api/gestion/acces/site", { methode: "PUT", entetes: greg, corps: { motDePasse: "Lac-Leman-2027" } });

// Alix lit le mot de passe d'un bien privé, pour le message à transférer à un client.
const luParAlix = await appel(`/api/gestion/annonces/${OFF}/acces`, { entetes: alix() });
cas("Alix lit le mot de passe d'un bien privé, et seulement le sien",
  luParAlix.status === 200 && luParAlix.corps.prive === true && luParAlix.corps.motDePasse === "Capite-2027"
  && !JSON.stringify(luParAlix.corps).includes("Lac-Leman-2027"));
const bienDeGregory = gh.donnees().annonces.find((a) => a.slug === OFF).courtier === "gregory-lyonnet";
cas("pas celui du bien d'un autre courtier",
  bienDeGregory && (await appel(`/api/gestion/annonces/${OFF}/acces`, { entetes: alix("lea@fourseasonsproperties.ch") })).status === 403);
const unePublique = gh.donnees().annonces.find((a) => !a.prive && a.photos.length);
const luPublic = (await appel(`/api/gestion/annonces/${unePublique.slug}/acces`, { entetes: alix() })).corps;
cas("un bien public n'a pas de mot de passe à transmettre", luPublic.prive === false && luPublic.motDePasse === null);
cas("Alix ne relit pas la liste des mots de passe, ni donc celui du site",
  (await appel("/api/gestion/acces", { entetes: alix() })).status === 403);
cas("par Alix, un courtier ne change ni celui du site ni le bien d'un autre",
  (await appel("/api/gestion/acces/site", { methode: "PUT", entetes: alix("lea@fourseasonsproperties.ch"), corps: { motDePasse: "Alix-Change-1" } })).status === 403
  && (await appel(`/api/gestion/annonces/${OFF}/acces`, { methode: "PUT", entetes: alix("lea@fourseasonsproperties.ch"), corps: { prive: true, motDePasse: "Alix-Change-1" } })).status === 403
  && (await appel(`/api/gestion/annonces/${OFF}/acces`, { entetes: greg })).corps.motDePasse === "Capite-2027");
const bienParAlix = await appel(`/api/gestion/annonces/${OFF}/acces`, { methode: "PUT", entetes: alix(), corps: { prive: true, motDePasse: "Alix-Change-1" } });
cas("Alix change le mot de passe d'un bien de Grégory, sans commit",
  bienParAlix.status === 200 && gh.commits.length === 0
  && (await appel(`/api/gestion/annonces/${OFF}/acces`, { entetes: greg })).corps.motDePasse === "Alix-Change-1"
  && (await entrer(`/property/${OFF}`, "Alix-Change-1")).status === 303);
const siteParAlix = await appel("/api/gestion/acces/site", { methode: "PUT", entetes: alix(), corps: { motDePasse: "Alix-Site-2027" } });
cas("Alix change celui du site au nom de Grégory (administrateur)",
  siteParAlix.status === 200 && (await entrer("/", "Alix-Site-2027")).status === 303 && (await entrer("/", "Lac-Leman-2027")).status === 401);
cas("une annonce inconnue n'a pas de mot de passe",
  (await appel("/api/gestion/annonces/inconnue/acces", { entetes: alix() })).status === 404);

const publique = gh.donnees().annonces.find((a) => !a.prive && a.courtier === "gregory-lyonnet" && a.photos.length);
cas("passer en privé sans mot de passe est refusé",
  (await appel(`/api/gestion/annonces/${publique.slug}/acces`, { methode: "PUT", entetes: greg, corps: { prive: true } })).status === 400);
const enPrive = await appel(`/api/gestion/annonces/${publique.slug}/acces`, { methode: "PUT", entetes: greg, corps: { prive: true, motDePasse: "Villa-Privee-1" } });
const devenue = gh.donnees().annonces.find((a) => a.slug === publique.slug);
cas("passer en privé : un commit, une clé d'accès, les facettes recomptées",
  enPrive.status === 200 && enPrive.corps.redeploiement === true && gh.commits.length === 1
  && devenue.prive === true && /^[A-Z0-9_]+$/.test(devenue.cle_acces) && /passée en privé/.test(gh.commits[0].message)
  && !JSON.stringify(enPrive.corps).includes("cle_acces"));
const retour = await appel(`/api/gestion/annonces/${publique.slug}/acces`, { methode: "PUT", entetes: greg, corps: { prive: false } });
cas("repasser en public : un second commit, le bien n'est plus privé",
  retour.status === 200 && gh.commits.length === 2 && !gh.donnees().annonces.find((a) => a.slug === publique.slug).prive);

gh = fauxGithub(RACINE);
const creeePrivee = await appel("/api/gestion/annonces", { methode: "POST", entetes: greg,
  corps: { champs: { ...NOUVELLE, prive: true, motDePasse: "Nouveau-Prive-9" } } });
const dansLesDonnees = gh.donnees().annonces.find((a) => a.slug === creeePrivee.corps?.annonce?.slug);
cas("une annonce créée privée a son mot de passe dès la création",
  creeePrivee.status === 201 && dansLesDonnees?.prive === true && !!dansLesDonnees.cle_acces
  && (await appel("/api/gestion/acces", { entetes: greg })).corps.biens[dansLesDonnees.slug] === "Nouveau-Prive-9");
cas("créée privée sans mot de passe : refusée, rien d'écrit",
  (await appel("/api/gestion/annonces", { methode: "POST", entetes: greg, corps: { champs: { ...NOUVELLE, prive: true } } })).status === 400
  && gh.commits.length === 1);
R2.objets.delete("acces/mots-de-passe.json");
oublierAcces();
const cleOff = gh.donnees().annonces.find((a) => a.slug === OFF).cle_acces;
cas("sans mot de passe fixé dans la gestion, Alix lit celui de Cloudflare",
  (await appel(`/api/gestion/annonces/${OFF}/acces`, { entetes: alix(), e: env({ ["MYPROPERTIES_OFFMARKET_" + cleOff]: "Variable-Cf-1" }) })).corps?.motDePasse === "Variable-Cf-1");

// ── Les phrases anglaises des facettes ─────────────────────────
console.log("\n— facettes —");
const donnees = JSON.parse((await import(pathToFileURL(path.join(RACINE, "tests", "gestion-faux.mjs")))).donneesDeTest(RACINE));
const publiques = donnees.annonces.filter((a) => !a.prive && a.photos.length);
cas("resumeAnglais reproduit chaque phrase anglaise du site",
  donnees.facettes.every((f) => resumeAnglais(f, publiques.filter((a) => a[f.champ] === f.valeur).length) === f.en.resume));
cas("le singulier d'une catégorie et d'une commune",
  resumeAnglais(donnees.facettes.find((f) => f.valeur === "attiques"), 1).includes("lists one penthouse.")
  && resumeAnglais(donnees.facettes.find((f) => f.valeur === "perroy"), 1).includes("lists one property in Perroy."));

// ── Changer la référence d'un bien (14.11.2026) ────────────────
console.log("\n— références —");
const { changerReference, referencesDe } = await import(pathToFileURL(path.join(RACINE, "templates", "myproperties", "gestion", "references.mjs")));
{
  const a = { slug: "a", reference: "AAAA-1111", details: [["Type", "Villa"], ["Référence", "AAAA-1111"]], en: { details: ["Villa", "AAAA-1111"] } };
  const b = { slug: "b", reference: "BBBB-2222", anciennesReferences: ["CCCC-3333"] };
  const d = { annonces: [a, b], masquees: [] };
  cas("une nouvelle référence remplace l'actuelle, l'ancienne reste reconnue", changerReference(d, a, "FSP-001").length === 0
    && a.reference === "FSP-001" && a.anciennesReferences.includes("AAAA-1111") && referencesDe(a).includes("AAAA1111"));
  cas("la ligne « Référence » des détails suit, en français et en anglais", a.details[1][1] === "FSP-001" && a.en.details[1] === "FSP-001");
  cas("la référence d'un autre bien, même ancienne, est refusée",
    /déjà celle d'un autre bien/.test(changerReference(d, a, "bbbb 2222").join()) && /déjà/.test(changerReference(d, a, "CCCC-3333").join()));
  cas("vide ou trop longue : refusée", changerReference(d, a, "  ").length === 1 && changerReference(d, a, "x".repeat(41)).length === 1 && a.reference === "FSP-001");
  cas("la même référence autrement écrite : seulement réécrite, sans ancienne de plus", changerReference(d, a, "fsp 001").length === 0 && a.anciennesReferences.length === 1);
}

{
  // Toutes les communes de Suisse proposées à la saisie (Grégory, 14.11.2026).
  const { nomsSuisses } = await import(pathToFileURL(path.join(SITE, "gestion", "communes.mjs")));
  const noms = nomsSuisses();
  cas("les 2110 communes de Suisse sont proposées", noms.length === 2110);
  cas("une commune absente du site y est (Anières, Genthod)", noms.includes("Anières") && noms.includes("Genthod"));
  cas("un homonyme porte son canton", noms.some((n) => /^Buchs \([A-Z]{2}\)$/.test(n)));
}

{
  // L'accroche et la description sans plafond (Julien, 17.11.2026 : Greg bloqué à 1000 caractères).
  const { appliquer } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
  const longue = "Une très longue accroche. ".repeat(400);
  const a = { titre: "T", accroche: "A", description: ["P"], en: { description: ["P"] } };
  const erreurs = appliquer(a, { accroche: longue, description: ["Un paragraphe. ".repeat(500)], en: { description: ["A paragraph. ".repeat(500)] } });
  cas("une accroche de 10 000 caractères et un paragraphe de 7 500 passent", erreurs.length === 0 && a.accroche.length > 9000);
  cas("une accroche vide reste refusée", appliquer({ titre: "T", accroche: "A", description: ["P"], en: { description: ["P"] } }, { accroche: "  " }).length === 1);
}

// ── D1 : deux enregistrements partis du même jeton ─────────────
// Le jeton (« d<n> ») ne bloque une écriture que si une annonce qu'elle touche a changé
// depuis : deux courtiers sur deux annonces différentes passent tous les deux (Julien, 17.12.2026).
if (SOURCE === "d1") {
  console.log("\n— D1 : deux enregistrements partis du même jeton —");
  const { modifierDepot, lire, CHEMIN_DONNEES, SITES, versJson } = await import(pathToFileURL(path.join(SITE, "gestion", "depot.mjs")));
  const nouvelle = () => {
    const g = fauxGithub(RACINE);
    return { g, config: { source: "d1", db: g.db, sites: SITES, exportGit: false } };
  };
  const changer = (f) => async (textes) => {
    const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
    f(donnees);
    return { fichiers: { [CHEMIN_DONNEES]: versJson(donnees) }, message: "Essai", auteur: { name: "Essai" } };
  };
  const prix = (slug, valeur) => changer((d) => { d.annonces.find((a) => a.slug === slug).prix = valeur; });
  const annonceDe = (g, slug) => g.donnees().annonces.find((a) => a.slug === slug);

  {
    const { g, config } = nouvelle();
    const [a, b] = g.donnees().annonces.map((x) => x.slug);
    const jeton = (await lire(config, null)).shas[CHEMIN_DONNEES];
    const r1 = await modifierDepot(config, null, { attendu: jeton, modifier: prix(a, "CHF 11.-") });
    const r2 = await modifierDepot(config, null, { attendu: jeton, modifier: prix(b, "CHF 22.-") });
    cas("deux annonces différentes, même jeton : les deux passent, les deux changements relus",
      r1.statut === 200 && r2.statut === 200 && annonceDe(g, a).prix === "CHF 11.-" && annonceDe(g, b).prix === "CHF 22.-"
      && r2.sha === (await lire(config, null)).shas[CHEMIN_DONNEES] && r2.sha !== r1.sha);
  }
  {
    const { g, config } = nouvelle();
    const [a] = g.donnees().annonces.map((x) => x.slug);
    const jeton = (await lire(config, null)).shas[CHEMIN_DONNEES];
    const r1 = await modifierDepot(config, null, { attendu: jeton, modifier: prix(a, "CHF 11.-") });
    const n = g.commits.length;
    const r2 = await modifierDepot(config, null, { attendu: jeton, modifier: prix(a, "CHF 33.-") });
    cas("la même annonce, même jeton : la seconde rend 409, rien d'écrasé",
      r1.statut === 200 && r2.statut === 409 && r2.erreur === "L'annonce a changé entre-temps. Rechargez la page."
      && annonceDe(g, a).prix === "CHF 11.-" && g.commits.length === n);
  }
  {
    const { g, config } = nouvelle();
    const [a, b, c] = g.donnees().annonces.map((x) => x.slug);
    const ajouter = (slug) => changer((d) => { d.annonces.unshift({ ...structuredClone(d.annonces.find((x) => x.slug === a)), slug, titre: "Ajoutée" }); });
    let jeton = (await lire(config, null)).shas[CHEMIN_DONNEES];
    let r1 = await modifierDepot(config, null, { attendu: jeton, modifier: ajouter("ajoutee-en-tete") });
    let r2 = await modifierDepot(config, null, { attendu: jeton, modifier: prix(c, "CHF 44.-") });
    cas("un ajout puis une modification, même jeton : les deux passent",
      r1.statut === 200 && r2.statut === 200 && !!annonceDe(g, "ajoutee-en-tete") && annonceDe(g, c).prix === "CHF 44.-"
      && g.donnees().annonces[0].slug === "ajoutee-en-tete");
    jeton = (await lire(config, null)).shas[CHEMIN_DONNEES];
    r1 = await modifierDepot(config, null, { attendu: jeton, modifier: prix(c, "CHF 55.-") });
    r2 = await modifierDepot(config, null, { attendu: jeton, modifier: ajouter("autre-ajoutee") });
    cas("une modification puis un ajout, même jeton : les deux passent",
      r1.statut === 200 && r2.statut === 200 && annonceDe(g, c).prix === "CHF 55.-" && g.donnees().annonces[0].slug === "autre-ajoutee");
    jeton = (await lire(config, null)).shas[CHEMIN_DONNEES];
    r1 = await modifierDepot(config, null, { attendu: jeton, modifier: changer((d) => { d.annonces = d.annonces.filter((x) => x.slug !== b); }) });
    r2 = await modifierDepot(config, null, { attendu: jeton, modifier: prix(c, "CHF 66.-") });
    cas("une suppression puis une modification, même jeton : les deux passent",
      r1.statut === 200 && r2.statut === 200 && !annonceDe(g, b) && annonceDe(g, c).prix === "CHF 66.-");
    r1 = await modifierDepot(config, null, { attendu: jeton, modifier: prix(c, "CHF 77.-") });
    cas("et la même annonce, avec ce jeton dépassé : 409", r1.statut === 409 && annonceDe(g, c).prix === "CHF 66.-");
    r1 = await modifierDepot(config, null, { attendu: "perime", modifier: prix(a, "CHF 88.-") });
    cas("un jeton illisible : 409, rien d'écrit", r1.statut === 409 && annonceDe(g, a).prix !== "CHF 88.-");
  }
  {
    // La comparaison échoue (un texte illisible) avec un jeton dépassé : 409, rien d'écrit.
    const { g, config } = nouvelle();
    const [a] = g.donnees().annonces.map((x) => x.slug);
    const jeton = (await lire(config, null)).shas[CHEMIN_DONNEES];
    await modifierDepot(config, null, { attendu: jeton, modifier: prix(a, "CHF 11.-") });
    const apres = (await lire(config, null)).shas[CHEMIN_DONNEES];
    const r = await modifierDepot(config, null, { attendu: jeton, modifier: async () => ({ fichiers: { [CHEMIN_DONNEES]: "{ illisible" }, message: "Essai", auteur: { name: "Essai" } }) });
    cas("une comparaison impossible, jeton dépassé : 409, rien d'écrit",
      r.statut === 409 && r.erreur === "L'annonce a changé entre-temps. Rechargez la page." && (await lire(config, null)).shas[CHEMIN_DONNEES] === apres);
  }
}

// ── Le fichier des annonces, tiré et poussé (tâche 15) ─────────
// scripts/annonces.mjs tire le fichier de D1 avec sa version et une copie du tirage, puis ne pousse que ce qui diffère
// de cette copie ; le serveur juge annonce par annonce (décisions 15.7 et 15.8). Le jeton GESTION_JETON, avec l'adresse
// d'un compte administrateur, n'ouvre que ces deux routes (15.4).
console.log("\n— le fichier des annonces —");
const FICHIER = "/api/gestion/annonces/fichier";
const JETON = "j".repeat(40);
const ADMIN = "gl@fourseasonsgroup.ch";
const eJ = (extra = {}) => env({ GESTION_JETON: JETON, ...extra });
const parJeton = (email = ADMIN, jeton = JETON) => ({ Authorization: `Jeton ${jeton}`, "X-Gestion-Compte": email });
if (SOURCE === "git") {
  gh = fauxGithub(RACINE);
  const lu = await appel(FICHIER, { entetes: parJeton(), e: eJ() });
  const pousse = await appel(FICHIER, { methode: "PUT", entetes: { ...parJeton(), "x-version": "d1" }, corps: { annonces: [] }, e: eJ() });
  cas("hors D1, le fichier rend 409, en lecture comme en écriture, sans rien écrire",
    lu.status === 409 && pousse.status === 409 && pousse.corps.erreur === "Source git : refusé." && gh.commits.length === 0);
}
if (SOURCE === "d1") {
  const { tirer, pousser, changementsDuFichier } = await import(pathToFileURL(path.join(RACINE, "scripts", "annonces.mjs")));
  const { CHEMIN_DONNEES, versJson } = await import(pathToFileURL(path.join(SITE, "gestion", "depot.mjs")));
  const { resumesAnglais } = await import(pathToFileURL(path.join(SITE, "gestion", "annonces.mjs")));
  const dossier = fs.mkdtempSync(path.join(os.tmpdir(), "annonces-fichier-"));
  let numero = 0;
  const nouveauFichier = () => path.join(dossier, `objets-${++numero}.json`);
  // Le script parle au worker sous l'adresse de la gestion ; chaque appel et chaque question sont comptés.
  const outils = (reponse = "oui") => {
    const o = { appels: 0, questions: 0, lignes: [], redirections: [] };
    o.avant = async () => {};
    o.appeler = async (adresse, options = {}) => {
      o.appels++;
      o.redirections.push(options.redirect);
      await o.avant(adresse, options);
      return worker.fetch(new Request(adresse, options), eJ());
    };
    o.demander = async () => { o.questions++; return reponse; };
    o.ecrire = (l) => o.lignes.push(l);
    return o;
  };
  const base = { url: GESTION, jeton: JETON, compte: ADMIN };
  const lireJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
  const ecrireJson = (f, d) => fs.writeFileSync(f, JSON.stringify(d, null, 2) + "\n");
  const versionLue = async () => (await worker.fetch(req(FICHIER, { headers: parJeton() }), eJ())).headers.get("x-version");
  const tirage = async () => {
    const f = nouveauFichier();
    await tirer({ ...base, fichier: f, ...outils() });
    return f;
  };
  const essai = (f, d = lireJson(f)) => appel(FICHIER + "?essai=1", {
    methode: "PUT", entetes: { ...parJeton(), "x-version": fs.readFileSync(f + ".version", "utf8").trim() }, corps: changementsDuFichier(d, lireJson(f + ".tire")), e: eJ() });
  const annonceDe = (g, slug) => [...g.donnees().annonces, ...(g.donnees().masquees || [])].find((a) => a.slug === slug);

  {
    const g = fauxGithub(RACINE);
    const r = await worker.fetch(req(FICHIER, { headers: parJeton() }), eJ());
    cas("le jeton et un compte administrateur tirent le fichier et sa version, sans cookie",
      r.status === 200 && (await r.text()) === g.fichiers[CHEMIN_DONNEES] && /^d\d+$/.test(r.headers.get("x-version") || "") && !r.headers.get("Set-Cookie"));
    const refus = await appel(FICHIER, { entetes: parJeton("lea@fourseasonsproperties.ch"), e: eJ() });
    cas("le compte d'un courtier est refusé", refus.status === 403 && refus.corps.erreur === "Réservé à l'administrateur de l'agence.");
    const a = await appel(FICHIER, { entetes: alix(), e: eJ() });
    cas("Alix est refusée, même au nom d'un administrateur, avec le texte de l'import", a.status === 403 && a.corps.erreur === "Réservé à l'administrateur de l'agence.");
    cas("un mauvais jeton, ou le jeton sans adresse, n'ouvre rien",
      (await appel(FICHIER, { entetes: parJeton(ADMIN, "x".repeat(40)), e: eJ() })).status === 401
      && (await appel(FICHIER, { entetes: { Authorization: `Jeton ${JETON}` }, e: eJ() })).status === 401);
    cas("sans GESTION_JETON, ou trop court, aucun jeton n'ouvre rien",
      (await appel(FICHIER, { entetes: parJeton(), e: env() })).status === 401
      && (await appel(FICHIER, { entetes: parJeton(ADMIN, "court"), e: eJ({ GESTION_JETON: "court" }) })).status === 401);
    cas("le jeton n'ouvre que le fichier des annonces", (await appel("/api/gestion/donnees", { entetes: parJeton(), e: eJ() })).status === 401);
    const avant = g.commits.length;
    cas("le jeton n'ouvre ni DELETE ni POST sur le fichier : 401, rien d'effacé",
      (await appel(FICHIER, { methode: "DELETE", entetes: parJeton(), e: eJ() })).status === 401
      && (await appel(FICHIER, { methode: "POST", entetes: parJeton(), corps: {}, e: eJ() })).status === 401 && g.commits.length === avant);
    const cookie = await connecter(ADMIN);
    const lecture = await appel(FICHIER, { entetes: cookie, e: eJ() });
    const ecriture = await appel(FICHIER, { methode: "PUT", entetes: { ...cookie, "x-version": await versionLue() }, corps: { annonces: [] }, e: eJ() });
    cas("le cookie d'un administrateur reçoit 403, en lecture comme en écriture",
      lecture.status === 403 && ecriture.status === 403 && lecture.corps.erreur === "Réservé à l'administrateur de l'agence." && g.commits.length === avant);
    cas("un jeton égal à la clé d'Alix ou à GESTION_SECRET ne s'active pas",
      (await appel(FICHIER, { entetes: parJeton(ADMIN, CLE), e: eJ({ GESTION_JETON: CLE }) })).status === 401
      && (await appel(FICHIER, { entetes: parJeton(ADMIN, "s".repeat(40)), e: eJ({ GESTION_JETON: "s".repeat(40) }) })).status === 401);
  }
  {
    const g = fauxGithub(RACINE);
    const v = await versionLue();
    const [a] = g.donnees().annonces.map((x) => x.slug);
    const put = (corps, version = v) => appel(FICHIER, { methode: "PUT", entetes: { ...parJeton(), ...(version ? { "x-version": version } : {}) }, corps, e: eJ() });
    cas("sans version : 400", (await put({ annonces: [a] }, null)).status === 400);
    cas("sans tableau « annonces » : 400", (await put({ courtiers: [] })).status === 400);
    const double = await put({ annonces: [a, { ...g.donnees().annonces[0] }] });
    cas("un slug en double : 400, nommé", double.status === 400 && double.corps.erreur.includes(a));
    const modele = g.donnees().annonces[1];
    const refuses = [];
    for (const slug of ["fichier", "importer", "Villa-X", "villa x", "villa/x"]) {
      const r = await put({ annonces: [{ ...modele, slug }], ajoutees: [slug] });
      if (!(r.status === 400 && r.corps.erreur === `Slug refusé : ${slug}.`)) refuses.push(slug);
    }
    cas("un slug d'objet hors de [a-z0-9-], « fichier » ou « importer » : 400, nommé", refuses.length === 0);
    const lourd = await worker.fetch(req(FICHIER, { method: "PUT", headers: { ...parJeton(), "x-version": v, "Content-Type": "application/json" },
      body: `{"annonces":[],"x":"${"a".repeat(17 * 1024 * 1024)}"}` }), eJ());
    cas("un corps de plus de 16 Mo : 413", lourd.status === 413);
    cas("…et rien n'est écrit", g.commits.length === 0 && (await versionLue()) === v);
  }
  {
    // Une création dans la gestion ne prend jamais « fichier » ni « importer » (gestion/annonces.mjs, SLUGS_RESERVES).
    const g = fauxGithub(RACINE);
    const slugs = [];
    for (const localite of ["Fichier", "Importer"]) {
      const r = await appel("/api/gestion/annonces", { methode: "POST", entetes: alix(), corps: { champs: { ...NOUVELLE, localite, hors_suisse: true, titre: "!!!" } } });
      slugs.push(r.corps?.annonce?.slug);
    }
    cas("la gestion crée « fichier-2 » et « importer-2 », jamais « fichier » ni « importer »",
      JSON.stringify(slugs) === JSON.stringify(["fichier-2", "importer-2"]) && !annonceDe(g, "fichier") && !annonceDe(g, "importer"));
  }
  {
    const g = fauxGithub(RACINE);
    const f = nouveauFichier();
    const t = outils();
    const code = await tirer({ ...base, fichier: f, ...t });
    cas("tirer écrit le fichier, sa version et la copie du tirage", code === 0
      && fs.readFileSync(f, "utf8") === g.fichiers[CHEMIN_DONNEES] && fs.readFileSync(f + ".tire", "utf8") === g.fichiers[CHEMIN_DONNEES]
      && fs.readFileSync(f + ".version", "utf8").trim() === (await versionLue()));
    const mode = (c) => fs.statSync(c).mode & 0o777;
    cas("les trois fichiers en 0600", [f, f + ".tire", f + ".version"].every((c) => mode(c) === 0o600));
    cas("tirer n'appelle pas une adresse en http:, et refuse les redirections", (await (async () => {
      const o = outils();
      const code = await tirer({ ...base, url: "http://gestion.exemple.ch", fichier: nouveauFichier(), ...o });
      return code === 1 && o.appels === 0 && t.redirections.every((r) => r === "error");
    })()));
    const p = outils();
    cas("tirer puis pousser sans changement : rien d'écrit, aucune question",
      (await pousser({ ...base, fichier: f, ...p })) === 0 && g.commits.length === 0 && p.questions === 0 && p.lignes.some((l) => /Aucun changement/.test(l)));
    const q = outils();
    cas("pousser n'appelle pas une adresse en http:", (await pousser({ ...base, url: "http://gestion.exemple.ch", fichier: f, ...q })) === 1 && q.appels === 0);
    fs.appendFileSync(f, " ");
    fs.chmodSync(f, 0o644);
    const r1 = outils();
    cas("tirer refuse d'écraser un fichier retouché depuis son tirage", (await tirer({ ...base, fichier: f, ...r1 })) === 1 && r1.appels === 0 && fs.readFileSync(f, "utf8").endsWith(" "));
    cas("…sauf avec --ecraser, et le fichier revient en 0600",
      (await tirer({ ...base, fichier: f, ecraser: true, ...outils() })) === 0 && fs.readFileSync(f, "utf8") === g.fichiers[CHEMIN_DONNEES] && mode(f) === 0o600);
    const seul = nouveauFichier();
    fs.writeFileSync(seul, "autre chose");
    cas("…et un fichier sans tirage à côté", (await tirer({ ...base, fichier: seul, ...outils() })) === 1 && fs.readFileSync(seul, "utf8") === "autre chose");
    const r2 = outils();
    cas("un jeton refusé : le script le dit, sans « Session expirée. »",
      (await pousser({ ...base, jeton: "x".repeat(40), fichier: f, ...r2 })) === 1 && r2.lignes.some((l) => l.includes("jeton ou compte refusé")) && !r2.lignes.join().includes("Session expirée"));
  }
  {
    const g = fauxGithub(RACINE);
    const f = await tirage();
    const d = lireJson(f);
    const cible = d.annonces.find((a) => a.en?.prix && /\d/.test(a.prix));
    cible.prix = "CHF 1’234’000.-";
    cible.en.prix = "CHF 1,234,000";
    ecrireJson(f, d);
    const v = await versionLue();
    const e = await essai(f);
    cas("l'essai liste le slug, le titre et les champs changés",
      e.status === 200 && JSON.stringify(e.corps) === JSON.stringify({ changements: [{ slug: cible.slug, titre: cible.titre, genre: "modifiee", champs: ["prix", "en.prix"] }], conflits: [] }));
    cas("…et n'écrit rien : la version n'avance pas", (await versionLue()) === v && g.commits.length === 0);
    const non = outils("non");
    cas("pousser, réponse non : rien d'écrit, code 1",
      (await pousser({ ...base, fichier: f, ...non })) === 1 && non.questions === 1 && g.commits.length === 0 && non.lignes.some((l) => l.includes(cible.titre)));
    const oui = outils("oui");
    const code = await pousser({ ...base, fichier: f, ...oui });
    const ecrite = annonceDe(g, cible.slug);
    cas("pousser, réponse oui : le prix est écrit, dans les deux langues",
      code === 0 && oui.questions === 1 && ecrite.prix === "CHF 1’234’000.-" && ecrite.en.prix === "CHF 1,234,000" && g.commits.length === 1);
    cas("le journal dit « Fichier des annonces », qui et quelle annonce",
      /^Fichier des annonces/.test(g.commits[0].message) && g.commits[0].author.name === "Grégory Lyonnet" && JSON.stringify(g.commits[0].slugs) === JSON.stringify([cible.slug]));
    cas("la base rend le fichier poussé, à l'octet près", g.fichiers[CHEMIN_DONNEES] === versJson(d));
  }
  {
    const g = fauxGithub(RACINE);
    const f = await tirage();
    const d = lireJson(f);
    const [x] = d.annonces;
    x.titre = "Titre du fichier";
    ecrireJson(f, d);
    await g.ecrireAilleurs((donnees) => { donnees.annonces.find((a) => a.slug === x.slug).titre = "Titre de la gestion"; });
    const n = g.commits.length;
    const e = await essai(f);
    cas("l'essai après un enregistrement de la gestion sur la même annonce : le slug en conflit",
      e.status === 200 && JSON.stringify(e.corps.conflits) === JSON.stringify([x.slug]));
    const o = outils();
    const code = await pousser({ ...base, fichier: f, oui: true, ...o });
    cas("pousser rend 1 et nomme le slug, rien d'écrasé",
      code === 1 && o.questions === 0 && o.lignes.some((l) => l.includes(x.slug)) && annonceDe(g, x.slug).titre === "Titre de la gestion" && g.commits.length === n);
    const r = await appel(FICHIER, { methode: "PUT", entetes: { ...parJeton(), "x-version": fs.readFileSync(f + ".version", "utf8").trim() }, corps: changementsDuFichier(d, lireJson(f + ".tire")), e: eJ() });
    cas("le PUT rend 409 {erreur, slugs}, le texte de CHANGEE", r.status === 409 && r.corps.erreur === "L'annonce a changé entre-temps. Rechargez la page."
      && JSON.stringify(r.corps.slugs) === JSON.stringify([x.slug]) && g.commits.length === n);
  }
  {
    const g = fauxGithub(RACINE);
    const f = await tirage();
    const d = lireJson(f);
    const [x, y, z] = d.annonces;
    x.titre = "Titre du fichier";
    ecrireJson(f, d);
    await g.ecrireAilleurs((donnees) => {
      donnees.annonces.find((a) => a.slug === y.slug).titre = "Titre de la gestion";
      donnees.annonces.push({ ...structuredClone(z), slug: "ajoutee-par-la-gestion", titre: "Ajoutée par la gestion" });
      donnees.facettes[0].nom += " (gestion)";
    });
    const o = outils();
    const code = await pousser({ ...base, fichier: f, oui: true, ...o });
    const apres = g.donnees();
    cas("sur une autre annonce, les deux changements sont gardés",
      code === 0 && o.questions === 0 && annonceDe(g, x.slug).titre === "Titre du fichier" && annonceDe(g, y.slug).titre === "Titre de la gestion");
    cas("…ainsi qu'une annonce ajoutée et une facette changées par la gestion depuis le tirage",
      apres.annonces.at(-1).slug === "ajoutee-par-la-gestion" && apres.facettes[0].nom.endsWith(" (gestion)") && apres.annonces.length === d.annonces.length + 1);
  }
  {
    const g = fauxGithub(RACINE);
    const f = await tirage();
    const d = lireJson(f);
    const [x, y, z] = d.annonces;
    const nouvelle = { ...structuredClone(z), slug: "ajoutee-par-le-fichier", titre: "Ajoutée par le fichier" };
    d.annonces = [...d.annonces.filter((a) => a !== x && a !== y), nouvelle];
    d.masquees = [x];
    d.courtiers[0].telephone = "+41 22 000 00 00";
    ecrireJson(f, d);
    const e = await essai(f);
    const genre = (slug) => e.corps.changements.find((c) => c.slug === slug);
    // Le fichier ne recompte pas les phrases anglaises des facettes : le serveur le fait, comme la gestion.
    const attendu = structuredClone(d);
    resumesAnglais(attendu);
    const recomptees = JSON.stringify(attendu.facettes) !== JSON.stringify(d.facettes);
    cas("l'essai : déplacée, retirée, ajoutée, et le reste du fichier sous son nom",
      genre(x.slug)?.genre === "deplacee" && genre(y.slug)?.genre === "retiree" && JSON.stringify(genre(y.slug).champs) === "[]" && genre(y.slug).titre === y.titre
      && genre(nouvelle.slug)?.genre === "ajoutee" && JSON.stringify(genre(nouvelle.slug).champs) === "[]"
      && JSON.stringify(genre("objets:reste")) === JSON.stringify({ slug: "objets:reste", titre: "Reste du fichier", genre: "modifiee", champs: ["courtiers", "facettes"] })
      && e.corps.changements.length === 4 && e.corps.conflits.length === 0);
    const code = await pousser({ ...base, fichier: f, oui: true, ...outils() });
    cas("…puis écrits tels que le fichier les donne, les phrases des facettes recomptées",
      recomptees && code === 0 && g.fichiers[CHEMIN_DONNEES] === versJson(attendu));
  }
  {
    // La gestion écrit sur la même annonce entre l'essai et l'écriture : le script dit de tirer de nouveau.
    const g = fauxGithub(RACINE);
    const f = await tirage();
    const d = lireJson(f);
    const [x] = d.annonces;
    x.titre = "Titre du fichier";
    ecrireJson(f, d);
    const o = outils();
    o.avant = async (adresse, options) => {
      if (options.method === "PUT" && !adresse.includes("essai")) await g.ecrireAilleurs((donnees) => { donnees.annonces[0].titre = "Titre de la gestion"; });
    };
    const code = await pousser({ ...base, fichier: f, oui: true, ...o });
    cas("un 409 à l'écriture : le script dit de tirer de nouveau, sans « Rechargez la page. »",
      code === 1 && o.lignes.some((l) => l.includes("tirer de nouveau") && l.includes(x.slug)) && !o.lignes.join().includes("Rechargez")
      && annonceDe(g, x.slug).titre === "Titre de la gestion");
  }
  {
    // Masquée puis affichée de nouveau par la gestion depuis le tirage : elle garde sa place nouvelle.
    const g = fauxGithub(RACINE);
    const f = await tirage();
    const d = lireJson(f);
    const [w, x] = d.annonces;
    x.titre = "Titre du fichier";
    ecrireJson(f, d);
    await g.ecrireAilleurs((donnees) => {
      const bien = donnees.annonces.find((a) => a.slug === w.slug);
      donnees.annonces = [...donnees.annonces.filter((a) => a !== bien), bien];
    });
    const code = await pousser({ ...base, fichier: f, oui: true, ...outils() });
    const apres = g.donnees().annonces;
    cas("masquer puis afficher dans la gestion n'est pas défait par l'ordre du fichier",
      code === 0 && apres.at(-1).slug === w.slug && apres.find((a) => a.slug === x.slug).titre === "Titre du fichier");
  }
  {
    const g = fauxGithub(RACINE);
    const f = await tirage();
    const d = lireJson(f);
    [d.annonces[0], d.annonces[1]] = [d.annonces[1], d.annonces[0]];
    ecrireJson(f, d);
    const e = await essai(f);
    cas("un ordre changé seul compte, listé à part",
      JSON.stringify(e.corps.changements) === JSON.stringify([{ slug: "ordre:annonces", titre: "Ordre des annonces", genre: "modifiee", champs: [] }]));
    cas("…et s'écrit", (await pousser({ ...base, fichier: f, oui: true, ...outils() })) === 0 && g.fichiers[CHEMIN_DONNEES] === versJson(d));
  }
  {
    const g = fauxGithub(RACINE);
    const f = await tirage();
    const d = lireJson(f);
    d.courtiers[0].telephone = "+41 22 000 00 00";
    const [x] = d.annonces;
    x.titre = "Titre du fichier";
    ecrireJson(f, d);
    await g.ecrireAilleurs((donnees) => {
      donnees.facettes[0].nom += " (gestion)";
      donnees.annonces = donnees.annonces.filter((a) => a.slug !== x.slug);
    });
    const e = await essai(f);
    cas("le reste changé des deux côtés, une annonce changée par le fichier et effacée par la gestion : en conflit",
      JSON.stringify([...e.corps.conflits].sort()) === JSON.stringify([x.slug, "objets:reste"].sort()));
    const n = g.commits.length;
    cas("…et rien n'est écrit", (await pousser({ ...base, fichier: f, oui: true, ...outils() })) === 1 && g.commits.length === n && !annonceDe(g, x.slug));
  }
  {
    const g = fauxGithub(RACINE);
    const f = await tirage();
    fs.writeFileSync(f, "{ pas du json");
    const o = outils();
    cas("un fichier qui n'est pas du JSON est refusé avant tout appel", (await pousser({ ...base, fichier: f, ...o })) === 1 && o.appels === 0);
    const sans = nouveauFichier();
    fs.writeFileSync(sans, g.fichiers[CHEMIN_DONNEES]);
    const p = outils();
    cas("sans version tirée, pousser dit de tirer d'abord, sans appel", (await pousser({ ...base, fichier: sans, ...p })) === 1 && p.appels === 0 && p.lignes.some((l) => /tirer/i.test(l)));
  }
  {
    // Le vrai script, lancé comme un administrateur le lance, répond « non » au clavier.
    const g = fauxGithub(RACINE);
    const f = await tirage();
    const d = lireJson(f);
    d.annonces[0].titre = "Par le vrai script";
    ecrireJson(f, d);
    const { createServer } = await import("node:http");
    const { spawn } = await import("node:child_process");
    const serveur = createServer(async (rq, rs) => {
      const morceaux = [];
      for await (const m of rq) morceaux.push(m);
      const entetes = Object.entries(rq.headers).filter(([k]) => !["host", "connection", "content-length", "transfer-encoding"].includes(k));
      const r = await worker.fetch(new Request(GESTION + rq.url, { method: rq.method, headers: entetes, body: morceaux.length ? Buffer.concat(morceaux) : undefined }), eJ());
      rs.writeHead(r.status, Object.fromEntries(r.headers));
      rs.end(Buffer.from(await r.arrayBuffer()));
    });
    await new Promise((ok) => serveur.listen(0, "127.0.0.1", ok));
    const enfant = spawn(process.execPath, [path.join(RACINE, "scripts", "annonces.mjs"), "pousser", `http://127.0.0.1:${serveur.address().port}`, f],
      { env: { ...process.env, GESTION_JETON: JETON, GESTION_COMPTE: ADMIN }, stdio: ["pipe", "pipe", "pipe"] });
    let sortie = "";
    enfant.stdout.on("data", (b) => { sortie += b; });
    enfant.stderr.on("data", (b) => { sortie += b; });
    enfant.stdin.end("non\n");
    const code = await new Promise((ok) => enfant.on("close", ok));
    serveur.close();
    cas("le vrai script, « non » au clavier : code 1, rien d'écrit", code === 1 && sortie.includes("Par le vrai script") && g.commits.length === 0);
  }
  fs.rmSync(dossier, { recursive: true, force: true });
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
