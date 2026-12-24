// « Le bien » dans la nouvelle gestion (19.11.2026) : chiffres, type, transaction, adresse, commune ou quartier.
//
// Par le worker entier, avec la fausse API GitHub et le faux R2 (tests/gestion-faux.mjs). On garde ce que le site lit :
// la ligne des détails et sa traduction à la même place, la clé de la carte, la facette de la commune.
//
// Usage : node tests/gestion-bien.test.mjs

import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { fauxGithub, fauxR2, fauxGemini } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const GESTION = "https://gestion.fourseasonsproperties.ch";
const MDP = "mot-de-passe-de-test";
const COMPTES = [{ courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: await fabriquerHash(MDP) }];
const env = () => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton", GEMINI_API_KEY: "g".repeat(30),
  PHOTOS: fauxR2(), ASSETS: { fetch: () => new Response("absent", { status: 404 }) },
});
const req = (chemin, options = {}) => new Request(GESTION + chemin, options);
const connexion = await worker.fetch(req("/gestion/connexion", { method: "POST", body: new URLSearchParams({ email: "gl@fourseasonsgroup.ch", pass: MDP }) }), env());
const ENTETES = { Cookie: (connexion.headers.get("Set-Cookie") || "").split(";")[0], Origin: GESTION, "Content-Type": "application/json" };

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

let gh;
async function modifier(slug, champs) {
  const d = await worker.fetch(req("/api/gestion/donnees", { headers: ENTETES }), env());
  const { sha } = await d.json();
  const r = await worker.fetch(req(`/api/gestion/annonces/${slug}`, { method: "PUT", headers: ENTETES, body: JSON.stringify({ sha, champs }) }), env());
  return { status: r.status, corps: await r.json().catch(() => null) };
}
const annonce = (slug) => gh.donnees().annonces.find((a) => a.slug === slug);
const ligne = (a, l) => { const i = a.details.findIndex((d) => d[0] === l); return i < 0 ? null : [a.details[i][1], a.en.details[i]]; };
const aligne = (a) => a.details.length === a.en.details.length;

fauxGemini();
const COLOGNY = "cologny-demeure-de-prestige-vue-lac";

console.log("Les chiffres");
gh = fauxGithub(RACINE);
let r = await modifier(COLOGNY, { surface: 1020, chambres: 7, terrain: 3200 });
let a = annonce(COLOGNY);
cas("la surface change, en français et en anglais", r.status === 200 && ligne(a, "Surface habitable")?.[0] === "1’020 m²" && ligne(a, "Surface habitable")?.[1] === "1,020 m²");
cas("la clé de la carte suit", a.cles[0] === "1’020 m²" && a.en.cles[0] === "1,020 m²" && a.cles[1] === "7");
cas("le terrain change", ligne(a, "Surface du terrain")?.[0] === "3’200 m²");
cas("les détails et leur traduction restent alignés", aligne(a));

r = await modifier(COLOGNY, { parkings: 13 });
a = annonce(COLOGNY);
cas("le même total de parkings garde l'intérieur et l'extérieur", r.status === 200 && ligne(a, "Parkings intérieurs") && !ligne(a, "Parkings"));
r = await modifier(COLOGNY, { parkings: 4 });
a = annonce(COLOGNY);
cas("un autre total les remplace par une ligne", !ligne(a, "Parkings intérieurs") && ligne(a, "Parkings")?.[0] === "4" && a.cles[3] === "4" && aligne(a));

r = await modifier(COLOGNY, { pieces: null });
a = annonce(COLOGNY);
cas("une valeur vide retire la ligne", r.status === 200 && !ligne(a, "Pièces") && aligne(a));
r = await modifier(COLOGNY, { pieces: 20 });
a = annonce(COLOGNY);
cas("une ligne nouvelle se range à sa place", a.details.findIndex((d) => d[0] === "Pièces") < a.details.findIndex((d) => d[0] === "Chambres"));
cas("un nombre faux est refusé", (await modifier(COLOGNY, { chambres: -2 })).status === 400);

console.log("L'étage, du texte (Greg, 14.12.2026 : un duplex au 4ᵉ et au 5ᵉ)");
r = await modifier(COLOGNY, { etage: "4 et 5" });
a = annonce(COLOGNY);
cas("« 4 et 5 » s'enregistre, en ligne « Étages »", r.status === 200 && ligne(a, "Étages")?.[0] === "4 et 5" && ligne(a, "Étages")?.[1] === "4 and 5" && aligne(a));
r = await modifier(COLOGNY, { etage: "4ᵉ et 5ᵉ" });
a = annonce(COLOGNY);
cas("« 4ᵉ et 5ᵉ » aussi, « 4th and 5th » en anglais", r.status === 200 && ligne(a, "Étages")?.[1] === "4th and 5th");
r = await modifier(COLOGNY, { etage: "4" });
a = annonce(COLOGNY);
cas("un seul étage fait la ligne « Étage », sans doublon", r.status === 200 && ligne(a, "Étage")?.[0] === "4" && !ligne(a, "Étages") && aligne(a));
r = await modifier(COLOGNY, { etage: "" });
a = annonce(COLOGNY);
cas("vide, la ligne part", r.status === 200 && !ligne(a, "Étage") && !ligne(a, "Étages") && aligne(a));

console.log("Le type, la transaction, l'adresse");
r = await modifier(COLOGNY, { categorie: "Appartement" });
cas("un autre type recompte aussi ses pages", r.status === 200 && annonce(COLOGNY).categorie_slug === "appartements");
r = await modifier(COLOGNY, { categorie: "Villa" });
a = annonce(COLOGNY);
cas("le type change avec sa facette", r.status === 200 && a.categorie === "Villa" && a.categorie_slug === "villas" && ligne(a, "Type")?.[0] === "Villa");
cas("un type inconnu est refusé", (await modifier(COLOGNY, { categorie: "Yourte" })).status === 400);
cas("changer la transaction sans prix est refusé", (await modifier(COLOGNY, { transaction: "location" })).status === 400);
r = await modifier(COLOGNY, { transaction: "location", prix: { montant: 45000, devise: "CHF", periode: "mois" } });
a = annonce(COLOGNY);
const { resumeAnglais } = await import(pathToFileURL(path.join(SITE, "gestion", "annonces.mjs")));
const phrasesJustes = () => { const d = gh.donnees(), pub = d.annonces.filter((x) => !x.prive && x.photos.length); return d.facettes.every((f) => resumeAnglais(f, pub.filter((x) => x[f.champ] === f.valeur).length) === f.en.resume); };
cas("les pages « À louer » et « À vendre » recomptent leurs biens en anglais", phrasesJustes());
cas("à louer, avec sa période", r.status === 200 && a.transaction === "location" && a.prix === "CHF 45’000.-/mois" && a.en.prix === "CHF 45,000 / month");
r = await modifier(COLOGNY, { prix: { montant: 9000, devise: "CHF", periode: "semaine" } });
cas("la période change si on la donne", annonce(COLOGNY).prix === "CHF 9’000.-/semaine");
r = await modifier(COLOGNY, { prix: { montant: 9500, devise: "CHF" } });
cas("et se garde sinon", annonce(COLOGNY).prix === "CHF 9’500.-/semaine");
r = await modifier(COLOGNY, { adresse: "1223 Cologny, Genève, Suisse" });
a = annonce(COLOGNY);
cas("l'adresse change et se traduit", r.status === 200 && a.adresse === "1223 Cologny, Genève, Suisse" && a.en.adresse === "EN: 1223 Cologny, Genève, Suisse");

console.log("La commune, le quartier");
const avant = gh.donnees().facettes.find((f) => f.valeur === "vandoeuvres").en.resume;
r = await modifier(COLOGNY, { localite: "Vandœuvres" });
a = annonce(COLOGNY);
cas("une commune du site", r.status === 200 && a.localite === "Vandœuvres" && a.localite_slug === "vandoeuvres");
cas("les phrases anglaises recomptent les biens", gh.donnees().facettes.find((f) => f.valeur === "vandoeuvres").en.resume !== avant);
r = await modifier(COLOGNY, { localite: "Collonge-Bellerive" });
a = annonce(COLOGNY);
cas("une commune de Suisse nouvelle crée sa facette", r.status === 200 && a.localite_slug === "collonge-bellerive" && gh.donnees().facettes.some((f) => f.valeur === "collonge-bellerive"));
cas("une commune inconnue est refusée", (await modifier(COLOGNY, { localite: "Colonier" })).status === 400);
r = await modifier(COLOGNY, { localite: "Annemasse", hors_suisse: true });
cas("les phrases anglaises de toutes les pages restent justes", phrasesJustes());
cas("hors de Suisse, confirmée", r.status === 200 && annonce(COLOGNY).localite === "Annemasse");
cas("un bien de Genève ne part pas à Dubaï", (await modifier(COLOGNY, { localite: "Dubaï" })).status === 400);

const MARBELLA = gh.donnees().annonces.find((x) => x.localite_slug === "marbella").slug;
r = await modifier(MARBELLA, { quartier: "Sierra Blanca" });
a = annonce(MARBELLA);
cas("à Marbella, le quartier change", r.status === 200 && ligne(a, "Quartier")?.[0] === "Sierra Blanca" && aligne(a));
cas("mais pas la commune", (await modifier(MARBELLA, { localite: "Cologny" })).status === 400);
const DUBAI = gh.donnees().annonces.find((x) => x.localite_slug === "dubai").slug;
r = await modifier(DUBAI, { surface: 70 });
cas("à Dubaï, la surface garde ses pieds carrés", r.status === 200 && ligne(annonce(DUBAI), "Surface habitable")?.[0] === "70 m² (753 pi²)" && ligne(annonce(DUBAI), "Surface habitable")?.[1] === "70 m² (753 sq ft)");

console.log("Le bâtiment (Greg, 21.12.2026)");
{
  const { ficheDe } = await import(pathToFileURL(path.join(SITE, "gestion", "fiche.mjs")));
  const { corps } = await import(pathToFileURL(path.join(SITE, "rendu", "fiche.mjs")));
  const TOUT = { annee: 1985, renovation: 2023, chauffage: "Au sol", energie: "pompe à chaleur", utile: 320, terrasse: 45, ascenseur: "oui", appartement: 80, dependance: "non" };
  r = await modifier(COLOGNY, TOUT);
  a = annonce(COLOGNY);
  cas("les neuf champs s'enregistrent", r.status === 200 && ligne(a, "Année de construction")?.[0] === "1985" && ligne(a, "Année de rénovation")?.[0] === "2023"
    && ligne(a, "Chauffage")?.[0] === "Au sol" && ligne(a, "Énergie")?.[0] === "pompe à chaleur" && ligne(a, "Surface utile")?.[0] === "320 m²"
    && ligne(a, "Surface de la terrasse")?.[0] === "45 m²" && ligne(a, "Ascenseur")?.[0] === "Oui" && ligne(a, "Appartement indépendant")?.[0] === "80 m²" && ligne(a, "Dépendance")?.[0] === "Non");
  cas("leur anglais, à la même place", ligne(a, "Chauffage")?.[1] === "Underfloor" && ligne(a, "Énergie")?.[1] === "Heat pump" && ligne(a, "Ascenseur")?.[1] === "Yes"
    && ligne(a, "Dépendance")?.[1] === "No" && ligne(a, "Surface utile")?.[1] === "320 m²" && aligne(a));
  const libelles = a.details.map((d) => d[0]);
  cas("chaque ligne n'est là qu'une fois", libelles.length === new Set(libelles).size);
  // Une annonce qui ne les a pas : chaque ligne se range à sa place (bien.mjs, ORDRE).
  await modifier(MARBELLA, { chauffage: "Gaz", annee: 2000, utile: 100, terrasse: 30 });
  const lm = annonce(MARBELLA).details.map((d) => d[0]);
  cas("une ligne nouvelle se range à sa place", lm.indexOf("Surface habitable") < lm.indexOf("Surface utile") && lm.indexOf("Surface utile") < lm.indexOf("Surface de la terrasse")
    && lm.indexOf("Année de construction") === lm.indexOf("Chauffage") - 1 && aligne(annonce(MARBELLA)));
  r = await modifier(COLOGNY, { annee: null, chauffage: "", appartement: "oui" });
  a = annonce(COLOGNY);
  cas("vide, la ligne part ; « oui » sans surface", r.status === 200 && !ligne(a, "Année de construction") && !ligne(a, "Chauffage") && ligne(a, "Appartement indépendant")?.join() === "Oui,Yes" && aligne(a));
  cas("une année de 3 chiffres est refusée", (await modifier(COLOGNY, { renovation: 202 })).status === 400);
  cas("une surface qui n'est pas un nombre est refusée", (await modifier(COLOGNY, { terrasse: "45 m²" })).status === 400);
  // Zéro n'est pas une surface : le message nomme le champ du formulaire et dit la règle.
  r = await modifier(COLOGNY, { terrasse: 0 });
  cas("une terrasse de 0 m² est refusée, sous le nom du champ", r.status === 400 && r.corps?.erreur === "« Terrasse (m²) » : un nombre entier positif, ou vide.");
  if (r.corps?.erreur !== "« Terrasse (m²) » : un nombre entier positif, ou vide.") console.log("       " + JSON.stringify(r.corps));
  r = await modifier(COLOGNY, { utile: 0, dependance: 0 });
  cas("0 m² utiles ou de dépendance : refusés aussi", r.status === 400 && /« Surface utile \(m²\) » : un nombre entier positif, ou vide\./.test(r.corps?.erreur) && /« Dépendance » : oui ou non, ou une surface en nombre entier positif\./.test(r.corps?.erreur));
  cas("un oui ou non illisible est refusé", (await modifier(COLOGNY, { ascenseur: "peut-être" })).status === 400);
  // Une annonce reprise qui porte « Type de chauffage » : la ligne « Chauffage » la remplace.
  annonce(COLOGNY).details.push(["Type de chauffage", "Radiateur"]); annonce(COLOGNY).en.details.push(null);
  r = await modifier(COLOGNY, { chauffage: "Radiateurs" });
  a = annonce(COLOGNY);
  cas("« Type de chauffage » laisse la place à « Chauffage »", r.status === 200 && !ligne(a, "Type de chauffage") && ligne(a, "Chauffage")?.join() === "Radiateurs,Radiators" && aligne(a));
  r = await modifier(DUBAI, { terrasse: 20, dependance: 15 });
  cas("à Dubaï, la terrasse et la dépendance gardent leurs pieds carrés", r.status === 200 && ligne(annonce(DUBAI), "Surface de la terrasse")?.[1] === "20 m² (215 sq ft)" && ligne(annonce(DUBAI), "Dépendance")?.[0] === "15 m² (161 pi²)");

  // Les propositions du formulaire (app/fenetres.js) ont toutes leur anglais, à l'écriture et sur le site.
  const fs = await import("node:fs");
  const { CHAUFFAGES_EN, ENERGIES_EN } = await import(pathToFileURL(path.join(SITE, "gestion", "bien.mjs")));
  const front = fs.readFileSync(path.join(SITE, "gestion", "app", "fenetres.js"), "utf8");
  const liste = (nom) => JSON.parse(new RegExp(`const ${nom} = (\\[[^\\]]*\\])`).exec(front)[1]);
  const rendu = fs.readFileSync(path.join(SITE, "rendu", "fiche.mjs"), "utf8");
  cas("chaque chauffage proposé a son anglais", liste("CHAUFFAGES").every((x) => CHAUFFAGES_EN[x] && (rendu.includes(`"${x}": "${CHAUFFAGES_EN[x]}"`) || rendu.includes(`${x}: "${CHAUFFAGES_EN[x]}"`))));
  cas("chaque énergie proposée a son anglais", liste("ENERGIES").every((x) => ENERGIES_EN[x] && (rendu.includes(`"${x}": "${ENERGIES_EN[x]}"`) || rendu.includes(`${x}: "${ENERGIES_EN[x]}"`))));
  // Le site : la fiche, en français et en anglais.
  await modifier(COLOGNY, { annee: 1985, energie: "Gaz", ascenseur: "oui", dependance: "non" });
  a = annonce(COLOGNY);
  const site = (langue) => corps(a, langue, { logo: "/l.svg", autreLangue: "", domaine: "x", accroche: true, lieu: null, quartiers: {}, mapbox: null });
  const fr = site("fr"), en = site("en");
  cas("le site FR montre les champs", fr.includes("<b>2023</b><small>Rénovation</small>") && fr.includes("<b>Radiateurs</b><small>Chauffage</small>") && fr.includes("<b>Gaz</b><small>Énergie</small>")
    && fr.includes("<b>320</b><small>m² utiles</small>") && fr.includes("<b>45</b><small>m² terrasse</small>") && fr.includes("<b>Oui</b><small>Ascenseur</small>") && fr.includes("<small>Appartement indépendant</small>"));
  cas("le site EN les traduit", en.includes("<b>Radiators</b><small>Heating</small>") && en.includes("<b>Gas</b><small>Energy</small>") && en.includes("<b>Yes</b><small>Lift</small>")
    && en.includes("<small>m² usable</small>") && en.includes("<small>Self-contained apartment</small>") && en.includes("<b>1985</b><small>Built</small>"));
  cas("un « non » ne s'affiche pas sur le site", !fr.includes("Dépendance</small>") && !en.includes("Outbuilding"));
  // Une annonce reprise, sans anglais : un chauffage connu se traduit, un inconnu reste sur la page française seule.
  const reprise = { ...a, details: [["Chambres", "4"], ["Type de chauffage", "Pompe à chaleur"], ["Énergie", "Bois de pays"]], en: { ...a.en, details: [null, null, null] } };
  const repFr = corps(reprise, "fr", { logo: "/l.svg", autreLangue: "", domaine: "x", accroche: true, lieu: null, quartiers: {}, mapbox: null });
  const repEn = corps(reprise, "en", { logo: "/l.svg", autreLangue: "", domaine: "x", accroche: true, lieu: null, quartiers: {}, mapbox: null });
  cas("une annonce reprise : « Type de chauffage » se lit, traduit en anglais", repFr.includes("<b>Pompe à chaleur</b><small>Chauffage</small>") && repEn.includes("<b>Heat pump</b><small>Heating</small>"));
  cas("un texte sans anglais connu ne s'affiche pas en français sur la page anglaise", repFr.includes("<b>Bois de pays</b>") && !repEn.includes("Bois de pays"));
  // La fiche PDF reprend les détails, libellés traduits même sans le châssis.
  const pdfFr = ficheDe(a, { langue: "fr" }), pdfEn = ficheDe(a, { langue: "en" });
  const vu = (f, l, v) => f.details.some(([x, y]) => x === l && y === v);
  cas("la fiche PDF FR les reprend", vu(pdfFr, "Année de rénovation", "2023") && vu(pdfFr, "Énergie", "Gaz") && vu(pdfFr, "Dépendance", "Non") && vu(pdfFr, "Surface de la terrasse", "45 m²"));
  cas("la fiche PDF EN les traduit", vu(pdfEn, "Year renovated", "2023") && vu(pdfEn, "Energy source", "Gas") && vu(pdfEn, "Outbuilding", "No") && vu(pdfEn, "Self-contained apartment", "Yes"));
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
