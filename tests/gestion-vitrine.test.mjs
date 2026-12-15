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
const { vitrine, lireCriteres, chiffresPrix, correspondances, FAMILLES } = await import(pathToFileURL(path.join(SITE, "gestion", "vitrine.mjs")));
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
  cas("aucun prix, montant, adresse, slug, lien ni titre dans toute la vitrine", fuites.length === 0 && !/property\/|https?:|\.jpg|prix|Prix/.test(tout));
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
