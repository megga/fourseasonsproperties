// La vitrine des partenaires de Greg (gestion/vitrine.mjs) et les références
// des biens (gestion/references.mjs).
//
// La vitrine passe par le worker entier, avec la fausse API GitHub
// (tests/gestion-faux.mjs). Ce qu'on garde : rien d'autre que la référence,
// le type, la commune, les chiffres et les atouts ne sort (ni prix, ni
// adresse, ni lien) ; l'off-market en est, les masqués et les biens d'autres
// courtiers non ; la recherche « plus ou moins » suit les règles de Greg.
// Les cas se déduisent de la donnée : ils tournent aussi sur les vraies annonces.
//
// Usage : node tests/gestion-vitrine.test.mjs

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { execFileSync } from "node:child_process";

const ICI = path.dirname(fileURLToPath(import.meta.url));
const RACINE = path.join(ICI, "..");
const SITE = path.join(RACINE, "templates", "myproperties");
const worker = (await import(pathToFileURL(path.join(SITE, "_worker.js")))).default;
const { fabriquerHash } = await import(pathToFileURL(path.join(SITE, "gestion", "serveur.mjs")));
const { vitrine, lireCriteres, chiffresPrix, correspondances, FAMILLES, familleDe, plat } = await import(pathToFileURL(path.join(SITE, "gestion", "vitrine.mjs")));
const { attribuerReferences, nouvelleReference, normaliserReference } = await import(pathToFileURL(path.join(SITE, "gestion", "references.mjs")));
const { fauxGithub, fauxR2, JPEG } = await import(pathToFileURL(path.join(ICI, "gestion-faux.mjs")));

const ORIGINE = "https://fspgeneva.com";
const HASH = await fabriquerHash("mot-de-passe-de-test");
const CLE = "k".repeat(40);
const COMPTES = [
  { courtier: "gregory-lyonnet", email: "gl@fourseasonsgroup.ch", role: "admin", hash: HASH },
  { courtier: "lea-frossard", email: "lea@fourseasonsproperties.ch", role: "courtier", hash: HASH },
];
const env = (extra = {}) => ({
  GESTION_COMPTES: JSON.stringify(COMPTES), GESTION_SECRET: "s".repeat(40), GESTION_GITHUB_TOKEN: "jeton",
  GESTION_ALIX_CLE: CLE, GESTION_ALIX_COMPTES: "gl@fourseasonsgroup.ch, lea@fourseasonsproperties.ch",
  MYPROPERTIES_ACCES: "preversion", PHOTOS: fauxR2(), ...extra,
  ASSETS: { fetch: () => new Response("absent", { status: 404 }) },
});
const alix = (email = "gl@fourseasonsgroup.ch", cle = CLE) => ({ Authorization: `Bearer ${cle}`, "X-Gestion-Compte": email });
async function appel(chemin, { methode = "GET", entetes = alix(), corps } = {}) {
  const r = await worker.fetch(new Request(ORIGINE + chemin, {
    method: methode,
    headers: { ...(corps ? { "Content-Type": "application/json" } : {}), ...entetes },
    body: corps ? JSON.stringify(corps) : undefined,
  }), env());
  return { status: r.status, corps: await r.json().catch(() => null) };
}

let reussis = 0;
const echecs = [];
function cas(nom, ok) {
  if (ok) reussis++;
  else echecs.push(nom);
  console.log(`  ${ok ? "ok  " : "ÉCHEC"} ${nom}`);
}

const donnees = JSON.parse((await import(pathToFileURL(path.join(RACINE, "tests", "gestion-faux.mjs")))).donneesDeTest(RACINE));
const GREG = "gregory-lyonnet";
const siens = donnees.annonces.filter((a) => a.courtier === GREG && a.photos.length);

// ── Les références ─────────────────────────────────────────────
console.log("Références");
const FORME = /^[2-9A-HJKMNP-Z]{4}-[2-9A-HJKMNP-Z]{4}$/;
const toutes = [...donnees.annonces, ...(donnees.masquees || [])].map((a) => normaliserReference(a.reference));
cas("chaque bien a sa référence, et aucune n'est en double", toutes.every(Boolean) && new Set(toutes).size === toutes.length);
cas("le contrôle du script passe sur la donnée du dépôt",
  /chacun sa référence/.test(execFileSync("node", [path.join(RACINE, "scripts", "myproperties-references.mjs"), "--verifier"], { encoding: "utf8" })));
{
  // Un tirage qui retombe d'abord sur une référence prise : la suivante est prise.
  const tirages = [Array(16).fill(0), Array.from({ length: 16 }, (_, i) => i)];
  const prise = normaliserReference(nouvelleReference(new Set(), () => Uint8Array.from(tirages[0])));
  let n = 0;
  const neuve = nouvelleReference(new Set([prise]), () => Uint8Array.from(tirages[n++]));
  cas("une référence neuve a la forme de celles de Greg et n'en reprend aucune", FORME.test(neuve) && normaliserReference(neuve) !== prise && n === 2);
  const essai = { annonces: [{ slug: "a", prix: "x", reference: "G8LR-2DW8" }, { slug: "b", titre: "t", prix: "y", details: [] }], masquees: [{ slug: "c", prix: "z" }] };
  const attribuees = attribuerReferences(essai);
  cas("attribuer complète les biens sans référence, masqués compris, sans toucher aux autres",
    attribuees === 2 && essai.annonces[0].reference === "G8LR-2DW8" && FORME.test(essai.annonces[1].reference) && FORME.test(essai.masquees[0].reference)
    && Object.keys(essai.annonces[1]).join() === "slug,titre,prix,reference,details" && attribuerReferences(essai) === 0);
  cas("la référence attribuée n'entre pas dans le tableau des détails (la page publique ne change pas)",
    !essai.annonces[1].details.length);
}
{
  const gh = fauxGithub(RACINE);
  const NOUVELLE = {
    titre: "Villa d'essai", accroche: "Une accroche.", description: ["Un paragraphe."], adresse: "1223 Cologny, Genève",
    localite: "cologny", categorie: "Villa", transaction: "vente", prix: { montant: 9000000, devise: "CHF" },
    en: { titre: "Test villa", accroche: "A hook.", adresse: "1223 Cologny, Geneva", description: ["A paragraph."] },
  };
  const r = await appel("/api/gestion/annonces", { methode: "POST", corps: { champs: NOUVELLE } });
  const creee = gh.donnees().annonces.find((a) => a.slug === r.corps?.annonce?.slug);
  cas("une annonce créée sans référence en reçoit une, hors du tableau des détails",
    r.status === 201 && FORME.test(creee.reference) && !creee.details.some((d) => d[0] === "Référence"));
  const doublon = await appel("/api/gestion/annonces", { methode: "POST", corps: { champs: { ...NOUVELLE, reference: siens[0].reference.toLowerCase() } } });
  cas("une référence déjà prise est refusée, rien d'écrit", doublon.status === 400 && /déjà celle d'un autre bien/.test(doublon.corps.erreur) && gh.commits.length === 1);
}

// ── La vitrine ─────────────────────────────────────────────────
console.log("\nVitrine");
fauxGithub(RACINE);
let res = await appel("/api/gestion/vitrine");
const tout = JSON.stringify(res.corps);
cas("Alix lit la vitrine avec la clé et le compte de Greg", res.status === 200 && res.corps.total === siens.length && res.corps.courtier.nom === "Grégory Lyonnet");
cas("sans la clé, rien : sur le site, la gestion n'existe pas", (await appel("/api/gestion/vitrine", { entetes: {} })).status === 404);
const CLES = ["reference", "type", "famille", "transaction", "periode", "commune", "chambres", "pieces", "surface", "terrain", "atouts", "offMarket"];
cas("un bien de la vitrine n'a que sa référence, son type, sa commune, ses chiffres et ses atouts",
  res.corps.biens.every((b) => Object.keys(b).every((k) => CLES.includes(k))));
{
  // Toute la vitrine, bien par bien : aucun prix, aucune adresse, aucun lien,
  // aucun titre ; et chaque nombre est l'un de ses chiffres (chambres, pièces,
  // surfaces), jamais son montant.
  const { detailNombre } = await import(pathToFileURL(path.join(SITE, "gestion", "vitrine.mjs")));
  const fuites = [];
  for (const a of siens) {
    const b = vitrine({ annonces: [a] }, GREG, lireCriteres(new URLSearchParams())).biens[0];
    const texte = JSON.stringify(b);
    // Une adresse réduite à la commune (Alix l'écrit ainsi quand le PDF n'en donne
    // pas d'autre) n'apprend rien : la commune est dans la vitrine de droit.
    for (const x of [a.prix, a.en?.prix, a.adresse, a.en?.adresse, a.slug, a.titre, a.en?.titre]) if (x && x !== a.localite && /\d|\w{6}/.test(x) && texte.includes(x)) fuites.push(`${a.slug} : ${x}`);
    const permis = ["Chambres", "Pièces", "Surface habitable", "Surface du terrain"].map((l) => detailNombre(a, l));
    for (const v of Object.values(b)) if (typeof v === "number" && !permis.includes(v)) fuites.push(`${a.slug} : nombre ${v}`);
  }
  // Le mot « prix » n'est interdit que dans les biens : le résumé a sa fourchette (Julien, 15.12.2026).
  cas("aucun prix, montant, adresse, slug, lien ni titre dans toute la vitrine",
    fuites.length === 0 && !/property\/|https?:|\.jpg/.test(tout) && !/prix|Prix/.test(JSON.stringify(res.corps.biens)));
}
const off = donnees.annonces.find((a) => a.prive && a.courtier === GREG && a.photos.length);
if (off) {
  const b = (await appel(`/api/gestion/vitrine?reference=${normaliserReference(off.reference).toLowerCase()}`)).corps.biens;
  cas("l'off-market en est, signalé, retrouvé par sa référence écrite n'importe comment",
    b.length === 1 && b[0].offMarket === true && b[0].commune === off.localite && !JSON.stringify(b).includes(off.adresse));
}
{
  const autre = donnees.annonces.find((a) => a.courtier !== GREG && a.photos.length);
  cas("les biens d'un autre courtier n'en sont pas", (await appel(`/api/gestion/vitrine?reference=${encodeURIComponent(autre.reference)}`)).corps.biens.length === 0);
  cas("la vitrine de Léa n'a que les siens",
    (await appel("/api/gestion/vitrine", { entetes: alix("lea@fourseasonsproperties.ch") })).corps.total === donnees.annonces.filter((a) => a.courtier === "lea-frossard" && a.photos.length).length);
}
{
  // Un bien masqué quitte la vitrine.
  const gh = fauxGithub(RACINE);
  const cible = siens[1];
  await appel(`/api/gestion/annonces/${cible.slug}/visibilite`, { methode: "PUT", corps: { masquee: true } });
  const apres = (await appel(`/api/gestion/vitrine?reference=${encodeURIComponent(cible.reference)}`)).corps;
  cas("un bien masqué n'est plus dans la vitrine", gh.donnees().masquees?.some((a) => a.slug === cible.slug) && apres.biens.length === 0 && apres.total === 0);
  cas("sa référence cherchée ne le compte pas parmi les masqués", apres.masques === 0);
  const commune = (await appel(`/api/gestion/vitrine?communes=${encodeURIComponent(cible.localite)}`)).corps;
  const affiches = siens.filter((a) => a.localite === cible.localite).length;
  cas("dans sa commune, il est compté parmi les masqués, sans rien de lui",
    commune.total === affiches - 1 && commune.masques === 1 && !JSON.stringify(commune).includes(normaliserReference(cible.reference))
    && !JSON.stringify(commune).includes(cible.reference) && commune.biens.every((b) => b.reference !== cible.reference));
}

// ── Le nombre des masqués (Julien, 15.12.2026) ─────────────────
console.log("\nMasqués comptés");
{
  const q = (p) => lireCriteres(new URLSearchParams(p));
  const [a, b, c, d, e] = siens.filter((x) => x.localite === siens[0].localite).concat(siens).slice(0, 5).map((x) => structuredClone(x));
  const ref = (x, n) => ({ ...x, slug: `masque-${n}`, reference: `MASQ-UE0${n}` });
  const masquees = [
    ref(a, 1), ref(b, 2),
    { ...ref(c, 3), archivee: true },
    { ...ref(d, 4), courtier: "lea-frossard" },
    { ...ref(e, 5), photos: [] },
    { ...ref(a, 6), localite: "Satigny" },
  ];
  const lieu = siens[0].localite;
  const v = vitrine({ ...donnees, masquees }, GREG, q(`communes=${encodeURIComponent(lieu)}`));
  const attendu = masquees.filter((m) => !m.archivee && m.courtier === GREG && m.photos.length && m.localite === lieu).length;
  cas("masques compte les masqués du courtier dans la commune, sans les archivés, ceux d'un autre ni ceux sans photo",
    v.masques === attendu && attendu >= 1);
  cas("total et biens ne changent pas avec les masqués",
    v.total === vitrine(donnees, GREG, q(`communes=${encodeURIComponent(lieu)}`)).total && v.biens.every((x) => !/^MASQ/.test(x.reference)));
  const texte = JSON.stringify(v);
  cas("aucune référence, aucun titre ni commune d'un masqué ne sort",
    !/MASQ/.test(texte) && !masquees.some((m) => m.titre && texte.includes(m.titre)) && !v.communes.includes("Satigny"));
  cas("une référence de masqué cherchée : rien, ni bien ni nombre",
    (() => { const r = vitrine({ ...donnees, masquees }, GREG, q("reference=MASQUE01")); return r.total === 0 && r.masques === 0 && !r.biens.length; })());
  cas("sans masquées dans la donnée, masques vaut 0", vitrine(donnees, GREG, q("")).masques === 0);
  // Contre le tâtonnement : seuls la transaction, le type et la commune trient les masqués.
  const seul = [ref(a, 7)];
  const pm = chiffresPrix(a.prix), lieuA = encodeURIComponent(a.localite), fam = Object.keys(FAMILLES).find((f) => FAMILLES[f].includes(a.categorie));
  const n = (p) => vitrine({ ...donnees, masquees: seul }, GREG, q(`transaction=${a.transaction}&types=${fam}&communes=${lieuA}&${p}`)).masques;
  const variantes = ["", `budget=1000&devise=${pm.devise}`, `budget=${pm.montant || 1000}&devise=${pm.devise}`, `budget=999999999&devise=EUR`,
    "chambres=40", "chambres=1", "surface=50000", "surface=10", "vue=lac"];
  cas("changer le budget, les chambres ou la surface ne change pas masques", variantes.every((v) => n(v) === 1));
  cas("la transaction, le type et la commune, eux, trient les masqués",
    vitrine({ ...donnees, masquees: seul }, GREG, q(`transaction=${a.transaction === "vente" ? "location" : "vente"}`)).masques === 0
    && vitrine({ ...donnees, masquees: seul }, GREG, q(`types=${fam === "maison" ? "appartement" : "maison"}`)).masques === 0
    && vitrine({ ...donnees, masquees: seul }, GREG, q("communes=Satigny")).masques === 0);
  cas("une commune tronquée (« co ») ne compte pas les masqués, la commune entière oui",
    vitrine({ ...donnees, masquees: seul }, GREG, q(`communes=${encodeURIComponent(a.localite.slice(0, 2))}`)).masques === 0
    && vitrine({ ...donnees, masquees: seul }, GREG, q(`communes=${lieuA}`)).masques === 1);
  cas("un masqué sans commune n'est jamais compté",
    vitrine({ ...donnees, masquees: [{ ...ref(a, 7), localite: "" }] }, GREG, q(`communes=${lieuA}`)).masques === 0
    && vitrine({ ...donnees, masquees: [{ ...ref(a, 7), localite: "" }] }, GREG, q("")).masques === 0);
}
{
  // Sur la vraie donnée du dépôt (masquées comprises) : la commune de Cologny, comme dans la gestion.
  const vraie = JSON.parse(fs.readFileSync(path.join(RACINE, "config", "myproperties-objets.json"), "utf8"));
  const v = vitrine(vraie, GREG, lireCriteres(new URLSearchParams("communes=Cologny")));
  const affiches = vraie.annonces.filter((a) => a.courtier === GREG && a.localite === "Cologny" && a.photos?.length).length;
  const masques = (vraie.masquees || []).filter((a) => a.courtier === GREG && a.localite === "Cologny" && !a.archivee && a.photos?.length).length;
  console.log(`    Cologny : ${v.total} affichés, ${v.masques} masqués`);
  cas("Cologny, sur la vraie donnée : les affichés dans total, les masqués non archivés dans masques", v.total === affiches && v.masques === masques);
  const somme = (o) => Object.values(o).reduce((x, y) => x + y, 0);
  console.log(`    Résumé de Cologny : ${JSON.stringify(v.resume)}`);
  cas("Cologny, sur la vraie donnée : le résumé compte les affichés seuls, les masqués à part dans masques_types",
    v.resume.total === affiches && somme(v.resume.types) === affiches && somme(v.resume.masques_types) === masques);
  // Les cases (commune, famille, devise, période) des affichés hors off-market, recalculées ici à la main ; la fourchette
  // se déduit de celles d'au moins 3 biens (la donnée change avec Greg : pas de montant écrit ici).
  const casesDe = (annonces) => {
    const m = new Map();
    for (const a of annonces.filter((x) => x.courtier === GREG && x.photos?.length && !x.prive && x.localite)) {
      const p = chiffresPrix(a.prix);
      if (p.montant == null) continue;
      const cle = [plat(a.localite), familleDe(a.categorie) || "autre", p.devise, a.transaction === "location" ? p.periode || "mois" : ""].join("|");
      m.set(cle, [...(m.get(cle) || []), p.montant]);
    }
    return m;
  };
  const cases = casesDe(vraie.annonces);
  const pleines = [...cases].filter(([cle, l]) => cle.startsWith("cologny|") && cle.endsWith("|CHF|") && l.length >= 3);
  const montants = pleines.flatMap(([, l]) => l);
  const famillesCologny = pleines.map(([cle]) => cle.split("|")[1]).sort();
  console.log(`    Cases de Cologny : ${JSON.stringify(Object.fromEntries([...cases].filter(([k]) => k.startsWith("cologny|")).map(([k, l]) => [k, l.length])))}`);
  const attenduPrix = montants.length ? [{ devise: "CHF", periode: null, min: Math.min(...montants), max: Math.max(...montants), communes: ["Cologny"], familles: famillesCologny }] : [];
  cas("Cologny, sur la vraie donnée : la fourchette CHF des affichés hors off-market, les ventes dans transactions",
    JSON.stringify(v.resume.prix.filter((g) => g.devise === "CHF" && !g.periode)) === JSON.stringify(attenduPrix)
    && somme(v.resume.transactions) === affiches && somme(v.resume.masques_transactions) === masques);
  const fin = vitrine(vraie, GREG, lireCriteres(new URLSearchParams("communes=Cologny&chambres=8&surface=600&budget=48000000")));
  cas("Cologny, sur la vraie donnée : chambres, surface et budget ne changent pas la fourchette",
    fin.total < v.total && JSON.stringify(fin.resume.prix) === JSON.stringify(v.resume.prix));
  // Le contrôle qui manquait : chaque montant de resume.prix vient d'une case d'au moins 3 biens affichés non off-market,
  // quelle que soit la recherche (une recherche prend ou laisse une case entière : commune, type et transaction).
  const permis = new Set([...cases.values()].filter((l) => l.length >= 3).flat());
  const recherches = ["", "communes=Cologny", "communes=Cologny&types=maison", "communes=Cologny&types=appartement", "transaction=location",
    "communes=Vandoeuvres", "communes=Geneve", "communes=Cologny,Vandoeuvres&chambres=6", "types=terrain", "budget=10000000&devise=CHF"];
  const horsPermis = recherches.flatMap((r) => vitrine(vraie, GREG, lireCriteres(new URLSearchParams(r))).resume.prix.flatMap((g) => [g.min, g.max]))
    .filter((m) => !permis.has(m));
  cas("sur la vraie donnée, aucun min ni max de resume.prix ne vient d'une case de moins de 3 biens ni d'un off-market", horsPermis.length === 0);
  const avecSatigny = vitrine(vraie, GREG, lireCriteres(new URLSearchParams("communes=Cologny,Satigny"))).resume.prix;
  console.log(`    Prix de Cologny + Satigny : ${JSON.stringify(avecSatigny)}`);
  cas("sur la vraie donnée, Cologny + Satigny garde la fourchette de Cologny (le bien seul de Satigny n'y entre pas)",
    JSON.stringify(avecSatigny) === JSON.stringify(v.resume.prix));
  const prixVrai = (r) => JSON.stringify(vitrine(vraie, GREG, lireCriteres(new URLSearchParams(r))).resume.prix);
  const isoles = Object.keys(FAMILLES).filter((f) => f !== "maison" && prixVrai(`communes=Cologny&types=${f}`) === "[]");
  cas("sur la vraie donnée, types=maison,X n'ajoute pas le prix d'un type isolé à Cologny",
    isoles.length > 0 && isoles.every((f) => prixVrai(`communes=Cologny&types=maison,${f}`) === prixVrai("communes=Cologny&types=maison")));
  // D'où viennent les montants (relecture du 15.12.2026 : à 8 M, « les appartements vont de 6,8 à 48 M », or 48 M est une maison).
  const resumeVrai = (r) => vitrine(vraie, GREG, lireCriteres(new URLSearchParams(r))).resume;
  const deCologny = (p) => p.length === 1 && JSON.stringify(p[0].communes) === JSON.stringify(["Cologny"]) && JSON.stringify(p[0].familles) === JSON.stringify(famillesCologny);
  cas("sur la vraie donnée, la fourchette de Cologny dit ses communes et ses familles", deCologny(v.resume.prix) && !("prix_ecartes" in v.resume));
  const huit = resumeVrai("communes=Cologny&budget=8000000");
  cas("sur la vraie donnée, à 8 M à Cologny : même fourchette, avec toutes les familles dont elle vient",
    JSON.stringify(huit.prix) === JSON.stringify(v.resume.prix) && deCologny(huit.prix));
  const voisines = ["Vandœuvres", "Collonge-Bellerive"];
  const petites = voisines.every((x) => [...cases].filter(([cle]) => cle.startsWith(`${plat(x)}|`)).every(([, l]) => l.length < 3));
  const avecVoisines = resumeVrai(`communes=Cologny,${voisines.join(",")}`);
  console.log(`    Résumé de Cologny + voisines : ${JSON.stringify(avecVoisines)}`);
  cas("sur la vraie donnée, Cologny + Vandœuvres + Collonge-Bellerive : la fourchette ne vient que de Cologny (voisines sous 3 par case)",
    !petites || (JSON.stringify(avecVoisines.prix) === JSON.stringify(v.resume.prix) && deCologny(avecVoisines.prix)));
  const vandoeuvres = resumeVrai("communes=Vandœuvres");
  console.log(`    Résumé de Vandœuvres : ${JSON.stringify(vandoeuvres)}`);
  const chiffresVand = [...cases].filter(([cle]) => cle.startsWith("vandoeuvres|"));
  cas("sur la vraie donnée, Vandœuvres seule : prix [] et prix_ecartes, des biens chiffrés mais aucune case de 3",
    chiffresVand.length > 0 && chiffresVand.every(([, l]) => l.length < 3) ? vandoeuvres.prix.length === 0 && vandoeuvres.prix_ecartes === true
      : !vandoeuvres.prix_ecartes);
}

// ── Le résumé (Julien, 15.12.2026) ─────────────────────────────
console.log("\nRésumé");
{
  const q = (p) => lireCriteres(new URLSearchParams(p));
  const bien = (ref, categorie, prix, chambres, extra = {}) => ({
    slug: `resume-${ref}`, reference: ref, courtier: GREG, photos: ["x.jpg"], localite: "Cologny", transaction: "vente",
    categorie, prix, details: chambres == null ? [] : [["Chambres", String(chambres)]], ...extra,
  });
  const annonces = [
    bien("RES-0001", "Villa", "CHF 12’500’000.-", 6),
    bien("RES-0002", "Maison", "CHF 48’000’000.-", 8),
    bien("RES-0003", "Appartement", "CHF 6’800’000.-", 3),
    bien("RES-0004", "Attique", "EUR 9’000’000.-", 4),
    bien("RES-0005", "Duplex", "Prix sur demande", null),
    bien("RES-0006", "Grange", "CHF 7’000’000.-", 5),
    bien("RES-0007", "Villa", "CHF 20’000’000.-", 5),
  ];
  // Le masqué : une maison bien plus chère et plus grande, pour qu'on voie s'il fuit.
  const masquees = [bien("RES-0099", "Villa", "CHF 95’000’000.-", 12)];
  const d = { courtiers: donnees.courtiers, annonces, masquees };
  const v = vitrine(d, GREG, q("communes=Cologny"));
  const r = v.resume;
  // Les masqués ne se comptent qu'à part, pour les partenaires (Julien, 15.12.2026).
  cas("résumé : le total compte les trouvés, sans les masqués", r.total === 7 && r.total === v.total && v.masques === 1);
  cas("résumé : par famille, les trouvés seuls, « autre » hors familles",
    JSON.stringify(r.types) === JSON.stringify({ maison: 3, appartement: 3, autre: 1 }));
  cas("résumé : le masqué compté à part, dans masques_types", JSON.stringify(r.masques_types) === JSON.stringify({ maison: 1 }));
  cas("résumé : seule la case des 3 maisons CHF fait la fourchette ; l'appartement CHF, la grange et l'EUR, seuls, et le masqué n'y sont pas",
    JSON.stringify(r.prix) === JSON.stringify([{ devise: "CHF", periode: null, min: 12500000, max: 48000000, communes: ["Cologny"], familles: ["maison"] }]));
  cas("résumé : transactions compte les trouvés, masques_transactions les masqués",
    JSON.stringify(r.transactions) === JSON.stringify({ vente: 7 }) && JSON.stringify(r.masques_transactions) === JSON.stringify({ vente: 1 }));
  cas("résumé : un bien sans montant compte dans sur_demande", r.sur_demande === 1);
  cas("résumé : fourchette des chambres sans le masqué", r.chambres?.min === 3 && r.chambres?.max === 8);
  cas("résumé : rien du masqué ne sort", !JSON.stringify(v).includes("95000000") && !JSON.stringify(v).includes("RES0099") && !/\b12\b/.test(JSON.stringify(r)));
  // Le résumé porte sur tous les trouvés, pas seulement les 10 de biens.
  const beaucoup = Array.from({ length: 14 }, (_, i) => bien(`RES-10${String(i).padStart(2, "0")}`, "Villa", `CHF ${(i + 1) * 1000000}.-`, 2 + (i % 5)));
  const w = vitrine({ courtiers: donnees.courtiers, annonces: beaucoup }, GREG, q("communes=Cologny"));
  cas("résumé : sur tous les trouvés, au-delà des 10 biens",
    w.biens.length === 10 && w.resume.total === 14 && w.resume.prix[0].max === 14000000 && w.resume.chambres.max === 6);
  // Une location : deux périodes, « mois » par défaut.
  const loc = (ref, prix) => bien(ref, "Appartement", prix, 3, { transaction: "location" });
  const l = vitrine({ courtiers: donnees.courtiers, annonces: [loc("RES-2001", "CHF 30’000.-/mois"), loc("RES-2002", "CHF 12’000.-"), loc("RES-2005", "CHF 20’000.-/mois"),
    loc("RES-2003", "CHF 9’000.-/semaine"), loc("RES-2004", "CHF 15’000.-/semaine"), loc("RES-2006", "CHF 11’000.-/semaine")] }, GREG, q("transaction=location&communes=Cologny")).resume;
  cas("résumé : une location groupe ses prix par période, mois par défaut",
    JSON.stringify(l.prix) === JSON.stringify([
      { devise: "CHF", periode: "mois", min: 12000, max: 30000, communes: ["Cologny"], familles: ["appartement"] },
      { devise: "CHF", periode: "semaine", min: 9000, max: 15000, communes: ["Cologny"], familles: ["appartement"] },
    ]));
  // Une recherche par référence : le bien trouvé compté, sans masqués, et ni son prix ni ses chambres.
  const parRef = vitrine(d, GREG, q("reference=RES-0003"));
  cas("résumé : recherche par référence, le bien compté, masqués 0, ni prix ni chambres",
    parRef.masques === 0 && parRef.resume.total === 1 && JSON.stringify(parRef.resume.types) === JSON.stringify({ appartement: 1 })
    && !Object.keys(parRef.resume.masques_types).length
    && !parRef.resume.prix.length && parRef.resume.sur_demande === 0 && parRef.resume.chambres === null
    && JSON.stringify(parRef.resume.transactions) === JSON.stringify({ vente: 1 }) && !Object.keys(parRef.resume.masques_transactions).length
    && !JSON.stringify(parRef.resume).includes("6800000"));
  // Un off-market : compté dans total et types, jamais dans les chiffres.
  const off = bien("RES-0050", "Villa", "CHF 80’000’000.-", 11, { prive: true });
  const avecOff = vitrine({ ...d, annonces: [...annonces, off] }, GREG, q("communes=Cologny")).resume;
  cas("résumé : un off-market compte dans total et types, ni dans prix, sur_demande ni chambres",
    avecOff.total === 8 && avecOff.types.maison === 4 && JSON.stringify(avecOff.prix) === JSON.stringify(r.prix)
    && avecOff.sur_demande === r.sur_demande && JSON.stringify(avecOff.chambres) === JSON.stringify(r.chambres)
    && !JSON.stringify(avecOff).includes("80000000"));
  const offSansPrix = vitrine({ courtiers: donnees.courtiers, annonces: [bien("RES-0051", "Villa", "Prix sur demande", 5, { prive: true })] }, GREG, q("communes=Cologny")).resume;
  cas("résumé : un off-market sans prix ne compte pas dans sur_demande", offSansPrix.total === 1 && offSansPrix.sur_demande === 0 && offSansPrix.chambres === null);
  const refMasquee = vitrine(d, GREG, q("reference=RES-0099")).resume;
  cas("résumé : la référence d'un masqué cherchée ne donne rien",
    refMasquee.total === 0 && !Object.keys(refMasquee.types).length && !Object.keys(refMasquee.masques_types).length);
  // Rien trouvé.
  const rien = vitrine(d, GREG, q("communes=Satigny")).resume;
  cas("résumé : rien trouvé ni masqué",
    JSON.stringify(rien) === JSON.stringify({ total: 0, types: {}, transactions: {}, masques_types: {}, masques_transactions: {}, prix: [], sur_demande: 0, chambres: null }));
  // Seulement des masqués : rien dans le total ni les types, leur famille à part, aucun chiffre.
  const seuls = vitrine({ courtiers: donnees.courtiers, annonces: [], masquees }, GREG, q("communes=Cologny")).resume;
  // La fourchette ne dépend que de la transaction, du type et de la commune (Julien, 15.12.2026) : chambres=8 isolait la
  // maison à 48 M, min = max = son prix ; deux recherches voisines (deux budgets) se comparaient.
  const prixDe = (p) => JSON.stringify(vitrine(d, GREG, q(p)).resume.prix);
  const fins = ["chambres=8", "chambres=1", "budget=48000000", "budget=7000000", "budget=1000&devise=EUR", "surface=500", "surface=10", "vue=lac",
    "chambres=8&budget=48000000&surface=400"];
  // Piscine, terrain, salles de bains et vue des recherches gardées n'arrivent pas par l'adresse : passés tels quels.
  const enPlus = [{ piscine: true }, { terrain: 5000 }, { sdb: 6 }, { vue: "mer" }, { mitoyen: false }]
    .map((x) => JSON.stringify(vitrine(d, GREG, { ...q("communes=Cologny"), ...x }).resume.prix));
  cas("résumé : chambres, budget, surface, vue, piscine ou terrain ajoutés ne bougent pas la fourchette",
    fins.every((f) => prixDe(`communes=Cologny&${f}`) === JSON.stringify(r.prix)) && enPlus.every((x) => x === JSON.stringify(r.prix))
    && vitrine(d, GREG, { ...q("communes=Cologny"), piscine: true }).total === 0);
  const isole = vitrine(d, GREG, q("communes=Cologny&chambres=8"));
  cas("résumé : un bien isolé par ses chambres ne donne pas son prix, la fourchette reste celle de la commune",
    isole.total < r.total && isole.biens[0].reference === "RES-0002" && JSON.stringify(isole.resume.prix) === JSON.stringify(r.prix)
    && !isole.resume.prix.some((g) => g.min === g.max));
  const deux = { courtiers: donnees.courtiers, annonces: annonces.slice(0, 2) };
  cas("résumé : une case de 2 biens chiffrables (deux maisons) n'est pas dans prix",
    vitrine(deux, GREG, q("communes=Cologny")).resume.prix.length === 0
    && vitrine(deux, GREG, q("communes=Cologny&types=maison&chambres=8")).resume.prix.length === 0);
  cas("résumé : la fourchette suit le type et la transaction",
    prixDe("communes=Cologny&types=maison") === JSON.stringify(r.prix)
    && prixDe("communes=Cologny&types=appartement") === JSON.stringify([])
    && prixDe("communes=Cologny&transaction=location") === JSON.stringify([]));
  cas("résumé : une commune tronquée (« co ») ne donne pas de fourchette", prixDe("communes=co") === JSON.stringify([]));
  cas("résumé : à 8 M, les appartements trouvés, la fourchette dit qu'elle vient des maisons",
    (() => { const x = vitrine(d, GREG, q("communes=Cologny&budget=8000000")).resume; return JSON.stringify(x.types) !== JSON.stringify({ maison: x.total }) && JSON.stringify(x.prix) === JSON.stringify(r.prix) && x.prix[0].familles.join() === "maison"; })());
  cas("résumé : prix_ecartes quand des biens chiffrés n'atteignent aucune case de 3, absent sinon",
    vitrine(deux, GREG, q("communes=Cologny")).resume.prix_ecartes === true && !("prix_ecartes" in r)
    && !("prix_ecartes" in vitrine(d, GREG, q("communes=Satigny")).resume) && !("prix_ecartes" in vitrine(d, GREG, q("reference=RES-0003")).resume)
    && !("prix_ecartes" in vitrine({ courtiers: donnees.courtiers, annonces: [bien("RES-0005", "Duplex", "Prix sur demande", null)] }, GREG, q("communes=Cologny")).resume));
  {
    // Le seuil vaut pour chaque case (commune, famille, devise, période), pas pour leur union : une commune ou un type à
    // un seul bien, ajouté à Cologny, livrait son prix en bout de fourchette (Cologny + Satigny : 49 M).
    const satigny = (ref, prix) => bien(ref, "Villa", prix, 6, { localite: "Satigny" });
    const avecUn = { ...d, annonces: [...annonces, satigny("RES-4001", "CHF 49’000’000.-")] };
    const p = (donnees, r) => JSON.stringify(vitrine(donnees, GREG, q(r)).resume.prix);
    cas("résumé : Cologny + Satigny (un seul bien) garde la fourchette de Cologny", p(avecUn, "communes=Cologny,Satigny") === JSON.stringify(r.prix));
    cas("résumé : types=maison,appartement n'ajoute pas l'appartement CHF isolé (6,8 M)",
      p(d, "communes=Cologny&types=maison,appartement") === JSON.stringify(r.prix) && !p(d, "communes=Cologny&types=maison,appartement").includes("6800000"));
    const avecTrois = { ...d, annonces: [...annonces, satigny("RES-4001", "CHF 49’000’000.-"), satigny("RES-4002", "CHF 50’000’000.-"), satigny("RES-4003", "CHF 51’000’000.-")] };
    cas("résumé : une case de 3 biens dans l'autre commune, elle, s'unit",
      p(avecTrois, "communes=Cologny,Satigny") === JSON.stringify([{ devise: "CHF", periode: null, min: 12500000, max: 51000000, communes: ["Cologny", "Satigny"], familles: ["maison"] }]));
    const granges = { ...d, annonces: [...annonces, bien("RES-4011", "Grange", "CHF 8’000’000.-", 4), bien("RES-4012", "Grange", "CHF 9’000’000.-", 4)] };
    cas("résumé : un bien sans famille compte dans la case « autre » de sa commune",
      p(granges, "communes=Cologny") === JSON.stringify([{ devise: "CHF", periode: null, min: 7000000, max: 48000000, communes: ["Cologny"], familles: ["autre", "maison"] }])
      && p({ ...d, annonces: [...annonces, bien("RES-4011", "Grange", "CHF 8’000’000.-", 4)] }, "communes=Cologny") === JSON.stringify(r.prix));
  }
  {
    // Off-market et masqués hors des prix : avec eux, la fourchette est celle des seuls affichés.
    const chers = [bien("RES-0060", "Villa", "CHF 90’000’000.-", 9, { prive: true }), bien("RES-0061", "Villa", "CHF 1’000’000.-", 2, { prive: true })];
    const avec = vitrine({ ...d, annonces: [...annonces, ...chers] }, GREG, q("communes=Cologny")).resume;
    cas("résumé : off-market et masqués n'entrent pas dans la fourchette",
      JSON.stringify(avec.prix) === JSON.stringify(r.prix) && !/90000000|95000000|\b1000000\b/.test(JSON.stringify(avec.prix)));
    const troisOff = vitrine({ courtiers: donnees.courtiers, annonces: [...chers, bien("RES-0062", "Villa", "CHF 5’000’000.-", 4, { prive: true })],
      masquees: [bien("RES-0098", "Villa", "CHF 3’000’000.-", 4), bien("RES-0097", "Villa", "CHF 4’000’000.-", 4), bien("RES-0096", "Villa", "CHF 6’000’000.-", 4)] }, GREG, q("communes=Cologny")).resume;
    cas("résumé : trois off-market et trois masqués ne font pas une fourchette", troisOff.prix.length === 0);
  }
  {
    // Ventes et locations mêlées : transactions les sépare.
    const mele = vitrine({ courtiers: donnees.courtiers, annonces: [...annonces, loc("RES-3001", "CHF 30’000.-/mois"), loc("RES-3002", "CHF 20’000.-/mois")],
      masquees: [...masquees, loc("RES-3099", "CHF 25’000.-/mois")] }, GREG, q("communes=Cologny")).resume;
    cas("résumé : ventes et locations comptées à part, masqués compris",
      JSON.stringify(mele.transactions) === JSON.stringify({ vente: 7, location: 2 })
      && JSON.stringify(mele.masques_transactions) === JSON.stringify({ vente: 1, location: 1 }) && mele.total === 9);
  }
  cas("résumé : seulement des masqués, total 0, leur famille dans masques_types, ni prix ni chambres",
    seuls.total === 0 && !Object.keys(seuls.types).length && JSON.stringify(seuls.masques_types) === JSON.stringify({ maison: 1 })
    && !seuls.prix.length && seuls.sur_demande === 0 && seuls.chambres === null);
}

// ── « Plus ou moins » ──────────────────────────────────────────
console.log("\nPlus ou moins");
const chiffre = siens.find((a) => a.transaction === "vente" && chiffresPrix(a.prix).montant);
const p = chiffresPrix(chiffre.prix);
const famille = Object.keys(FAMILLES).find((f) => FAMILLES[f].includes(chiffre.categorie));
const chercher = (q) => vitrine(donnees, GREG, lireCriteres(new URLSearchParams(q)));
// Le bien seul : la règle, sans dépendre des dix premiers résultats.
const contient = (q) => vitrine({ annonces: [chiffre] }, GREG, lireCriteres(new URLSearchParams(q))).total === 1;
const base = `transaction=vente&devise=${p.devise}&types=${famille}&communes=${encodeURIComponent(chiffre.localite)}`;
cas("un prix au budget correspond", contient(`${base}&budget=${p.montant}`));
cas("un prix à 70 % du budget correspond encore", contient(`${base}&budget=${Math.floor(p.montant / 0.7)}`));
cas("à 65 %, non", !contient(`${base}&budget=${Math.round(p.montant / 0.65)}`));
cas("un prix à 110 % du budget correspond encore", contient(`${base}&budget=${Math.ceil(p.montant / 1.1)}`));
cas("à 115 %, non", !contient(`${base}&budget=${Math.round(p.montant / 1.15)}`));
cas("une autre devise, non", !contient(`${base.replace(`devise=${p.devise}`, `devise=${p.devise === "CHF" ? "EUR" : "CHF"}`)}&budget=${p.montant}`));
cas("un autre type, non", !contient(`${base.replace(`types=${famille}`, `types=${famille === "maison" ? "appartement" : "maison"}`)}&budget=${p.montant}`));
cas("une autre commune, non", !contient(`${base.replace(/communes=[^&]*/, "communes=Satigny")}&budget=${p.montant}`));
cas("la commune s'écrit sans accent ni majuscule", contient(`${base.replace(/communes=[^&]*/, "communes=" + encodeURIComponent(chiffre.localite.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace("œ", "oe")))}&budget=${p.montant}`));
const surDemande = siens.find((a) => a.transaction === "vente" && !chiffresPrix(a.prix).montant);
if (surDemande) {
  const r = vitrine({ annonces: [surDemande] }, GREG, lireCriteres(new URLSearchParams(`transaction=vente&budget=1000&devise=${p.devise}`)));
  cas("un prix sur demande se juge sur le reste, quel que soit le budget", r.total === 1);
}
const loue = siens.find((a) => a.transaction === "location" && chiffresPrix(a.prix).montant);
if (loue) {
  const l = chiffresPrix(loue.prix);
  const q = (periode) => vitrine({ annonces: [loue] }, GREG, lireCriteres(new URLSearchParams(`transaction=location&budget=${l.montant}&devise=${l.devise}&periode=${periode}`))).total;
  cas("un loyer se compare dans sa période seulement", q(l.periode || "mois") === 1 && q(l.periode === "jour" ? "semaine" : "jour") === 0);
}
{
  const avec = siens.find((a) => a.details.some((d) => d[0] === "Chambres" && parseInt(d[1], 10) >= 3));
  const n = parseInt(avec.details.find((d) => d[0] === "Chambres")[1], 10);
  const q = (ch) => vitrine({ annonces: [avec] }, GREG, lireCriteres(new URLSearchParams(`chambres=${ch}`))).total;
  cas("une chambre de moins que demandé passe, deux non", q(n + 1) === 1 && q(n + 2) === 0);
}
{
  const r = chercher(`transaction=vente&budget=${p.montant}&devise=${p.devise}`);
  cas("au plus dix biens, les plus proches du budget d'abord", r.biens.length <= 10 && r.total >= r.biens.length);
}

// ── Les recherches gardées par Alix, et le bien qui entre en ligne ──
console.log("\nCorrespondances");
{
  fauxGithub(RACINE);
  const villa = siens.find((a) => a.transaction === "vente" && chiffresPrix(a.prix).montant && FAMILLES.maison.includes(a.categorie) && !a.prive);
  const pv = chiffresPrix(villa.prix);
  const recherche = (id, communes) => ({ id, transaction: "vente", types: "maison", communes, budget: pv.montant, devise: pv.devise });
  let r = await appel("/api/gestion/vitrine/correspondances", { methode: "POST", corps: { parmi: [villa.reference], recherches: [recherche("r1", villa.localite), recherche("r2", "Satigny"), { id: "r3", reference: "ZZZZ9999" }] } });
  cas("une recherche gardée qui répond au bien est trouvée, les autres non",
    r.status === 200 && r.corps.correspondances.length === 2 && r.corps.correspondances.every((c) => c.reference === villa.reference)
    && r.corps.correspondances.map((c) => c.recherche).sort().join() === "r1,r3");
  cas("le bien trouvé se lit comme dans la vitrine : sans prix ni adresse",
    !JSON.stringify(r.corps).includes(villa.prix) && !JSON.stringify(r.corps).includes(villa.adresse) && r.corps.biens[villa.reference].commune === villa.localite);
  const autre = donnees.annonces.find((a) => a.courtier !== GREG && a.photos.length);
  cas("le bien d'un autre courtier ne répond à rien", correspondances(donnees, GREG, [autre.reference], [{ id: "x" }]).length === 0);
  cas("sans référence, refusé", (await appel("/api/gestion/vitrine/correspondances", { methode: "POST", corps: { recherches: [] } })).status === 400);

  // Une annonce créée, puis sa première photo : Alix en est prévenue, une fois.
  fauxGithub(RACINE);
  const signaux = [];
  const attentes = [];
  const eAlix = env({ ALIX: { fetch: async (url, init) => (signaux.push({ url, corps: JSON.parse(init.body), cle: init.headers.Authorization }), new Response("ok", { status: 202 })) } });
  const envoyer = async (chemin, methode, corps, type) => worker.fetch(new Request(ORIGINE + chemin, { method: methode, headers: { ...alix(), ...(type ? { "Content-Type": type } : {}) }, body: corps }),
    eAlix, { waitUntil: (p) => attentes.push(p) });
  const NOUVELLE = {
    titre: "Villa signalée", accroche: "Une accroche.", description: ["Un paragraphe."], adresse: "1223 Cologny, Genève",
    localite: "cologny", categorie: "Villa", transaction: "vente", prix: { montant: 9000000, devise: "CHF" },
    en: { titre: "Signalled villa", accroche: "A hook.", adresse: "1223 Cologny, Geneva", description: ["A paragraph."] },
  };
  const creee = await (await envoyer("/api/gestion/annonces", "POST", JSON.stringify({ champs: NOUVELLE }), "application/json")).json();
  await Promise.all(attentes);
  cas("créée sans photo, l'annonce n'est pas signalée (elle n'est pas en ligne)", signaux.length === 0);
  const photo = () => {
    const f = new FormData();
    f.append("fichier", new Blob([JPEG], { type: "image/jpeg" }), "photo.jpg");
    return f;
  };
  const p1 = await envoyer(`/api/gestion/annonces/${creee.annonce.slug}/photos`, "POST", photo());
  await Promise.all(attentes);
  cas("sa première photo la met en ligne : Alix est prévenue, avec la clé et la référence",
    p1.status === 201 && signaux.length === 1 && signaux[0].url === "https://fourseasons-alix/bien"
    && signaux[0].corps.reference === creee.annonce.reference && signaux[0].cle === `Bearer ${CLE}`);
  await envoyer(`/api/gestion/annonces/${creee.annonce.slug}/photos`, "POST", photo());
  await Promise.all(attentes);
  cas("les photos suivantes ne la signalent plus", signaux.length === 1);
}

{
  // La vue sur le lac (Julien, 14.11.2026 : le triplex de Vandœuvres, sans vue, proposé à qui voulait le lac).
  const { aVueLac } = await import(pathToFileURL(path.join(SITE, "gestion", "vitrine.mjs")));
  const par = (slug) => donnees.annonces.find((a) => a.slug === slug);
  cas("vue sur le lac : l'appartement de Cologny l'a", aVueLac(par("cologny-appartement-terrasse-vue-panoramique")));
  cas("vue sur le lac : le triplex de Vandœuvres ne l'a pas", !aVueLac(par("vandoeuvres-triplex-exception")));
  const greg = par("vandoeuvres-triplex-exception").courtier;
  const q = (p) => lireCriteres(new URLSearchParams(p));
  const avec = vitrine(donnees, greg, q("types=appartement&communes=cologny,vandoeuvres&vue=lac")).biens.map((b) => b.reference);
  const sans = vitrine(donnees, greg, q("types=appartement&communes=cologny,vandoeuvres")).biens.map((b) => b.reference);
  cas("recherche « vue=lac » : le triplex sort, l'appartement reste", avec.includes("WKR2-BQOY") && !avec.includes("5396") && sans.includes("5396"));
}

console.log(`\n${reussis} réussis, ${echecs.length} échoués`);
if (echecs.length) process.exit(1);
