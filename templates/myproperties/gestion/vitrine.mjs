// La vitrine des partenaires : les biens d'un courtier tels qu'Alix peut en
// parler à ses partenaires (agences, indépendants), filtrés ici, côté
// serveur, pour que rien d'autre ne sorte.
//
// Importé par gestion/actions.mjs, jamais servi.
//
//   GET /api/gestion/vitrine   → {courtier, communes, total, masques, resume, biens}
//
// Un bien de la vitrine : sa référence, son type, vente ou location, sa
// commune, ses chiffres (chambres, pièces, surfaces), deux ou trois atouts,
// et s'il est off-market. Jamais de prix, d'adresse, de lien, de titre, de
// texte ni de photo (Julien et Greg, 12.11.2026). Les biens off-market en
// sont, sans plus de détail ; les biens masqués et ceux qui ne sont pas
// encore en ligne (sans photo) n'en sont pas.
//
// Des masqués, la vitrine ne donne que leur nombre, `masques`, et leur
// nombre par famille et par transaction, `resume.masques_types` et
// `resume.masques_transactions` (décision de Julien du 15.12.2026) : à un
// partenaire inscrit qui demande « combien Greg a-t-il de biens à
// Cologny ? », Alix répond `total` plus `masques`, le même nombre que la
// gestion. Un visiteur n'entend que `total` : Alix ignore les masqués pour
// lui, pour qu'on ne dresse pas, commune par commune, la carte des biens
// cachés. D'eux, ni référence ni chiffres ; les archivés (vendus, retirés)
// n'en sont pas. Ils se comptent sur la transaction, le type et la commune
// seulement, la commune écrite en entier (pas « co » pour Cologny) : ni
// budget, ni chambres, ni surface, ni aucun autre critère, pour qu'en
// relançant la recherche on ne devine pas leur prix ou leurs chiffres.
// Une recherche par référence ne les compte jamais.
//
// `resume` (Julien, 15.12.2026) : à « combien de biens à Cologny ? », Alix
// répond sans lister les biens. Il porte sur tous les biens trouvés, pas
// seulement les 10 de `biens` :
//   {total, types: {famille: n}, transactions: {vente: n, location: n},
//    masques_types: {famille: n}, masques_transactions: {vente: n, location: n},
//    prix: [{devise, periode, min, max, communes, familles}], prix_ecartes?,
//    sur_demande, chambres: {min, max} | null}
// `total` vaut `total` ; `types` compte par famille (« autre » hors
// familles) et `transactions` par transaction les trouvés seuls (une
// transaction sans bien n'y est pas). `masques_types` et
// `masques_transactions` comptent de même les masqués de `masques`, sur le
// même tri ({} sans eux) : Alix ne les ajoute que pour un partenaire inscrit.
// `sur_demande` compte les trouvés sans montant ; `chambres` est la
// fourchette des trouvés qui en donnent.
// `prix` ne dépend pas des critères fins (Julien, 15.12.2026 : en isolant un
// bien par ses chambres, on lisait son prix exact). Il se calcule sur les
// biens affichés du courtier triés comme les masqués, par la transaction, le
// type et la commune écrite en entier, jamais par le budget, les chambres,
// la surface, la vue ni rien d'autre ; groupé par devise et, pour une
// location, par période (« mois » par défaut, comme ecartBien). Il n'unit
// que les cases (commune, famille, devise, période) d'au moins SEUIL_PRIX
// biens chiffrés, un bien sans famille dans la case « autre » de sa commune :
// une fourchette par commune et type, dès 3 biens, jamais le prix d'un bien.
// Chaque fourchette porte `communes` (les noms écrits dans les annonces) et
// `familles` (« autre » compris) des cases unies, triés : ses montants n'en
// viennent pas d'ailleurs, même quand les biens trouvés sont d'un autre type.
// `prix_ecartes: true` dit qu'il y avait des biens chiffrés mais qu'aucune
// case n'atteint SEUIL_PRIX (Alix dit alors « prix sur demande ») ; absent
// sinon. Les masqués et les
// off-market n'entrent ni dans `prix`, ni dans `sur_demande`, ni dans
// `chambres`. Une recherche par référence n'a que les comptes (prix [],
// sur_demande 0, chambres null). Rien trouvé : total 0, comptes {}, prix
// selon la commune et le type, sur_demande 0, chambres null.
//
// La recherche d'un partenaire se fait ici aussi, puisque le prix d'un bien
// ne quitte pas le serveur (seule la fourchette de `resume.prix` en sort).
// Un bien « correspond plus ou moins » quand :
//   - son prix est entre 70 % et 110 % du budget, dans la même devise (et,
//     pour un loyer, la même période) ; un prix sur demande se juge sur le reste ;
//   - il est du même type (maison, appartement, terrain, bureau) ;
//   - il est dans l'une des communes demandées (Alix y ajoute les voisines).
// Chambres et surface, si le partenaire les donne, avec un peu de marge.
// Ces seuils sont à ajuster selon les retours de Greg.
//
// Paramètres, tous facultatifs : reference, transaction (vente|location),
// budget, devise (CHF|EUR|AED), periode (mois|semaine|jour|an),
// types (maison,appartement…), communes (Cologny,Vandœuvres…), chambres, surface.
//
//   POST /api/gestion/vitrine/correspondances
//        {parmi: [références], recherches: [{id, …paramètres}]}
//      → {courtier, biens: {RÉFÉRENCE: bien}, correspondances: [{recherche, reference}]}
//
// Les recherches gardées par Alix (celles des clients des partenaires de
// Greg) auxquelles répondent les biens nommés, selon la même règle « plus ou
// moins ». Quand un bien entre en ligne (sa première photo), le site le
// signale à Alix (signalerBien, liaison ALIX) ; Alix demande ici quelles
// recherches il sert, puis le dit à Greg (« Marc et Sophie avaient un client
// pour ça »). Ici, aucun prix ni aucune fourchette ne sort.

import { socle, versSocle } from "./socle.mjs";
import { CLIENT } from "../site.mjs";
import { CHEMIN_DONNEES, lire } from "./depot.mjs";
import { json } from "./serveur.mjs";
import { ICONES } from "./fiche.mjs";
import { normaliserReference, referencesDe } from "./references.mjs";

export const FOURCHETTE = { bas: 0.7, haut: 1.1 };
const MARGE = { chambres: 1, surface: 0.85, budgetMin: 0.9 };
const MAX = 10;
// En deçà, une case de `resume.prix` (commune, famille, devise, période) n'y entre pas : deux biens livreraient chacun le leur.
export const SEUIL_PRIX = 3;

// « Même type » : les catégories du site, par famille.
export const FAMILLES = {
  maison: ["Villa", "Maison", "Chalet", "Maison individuelle", "Maison de ville", "Château", "Propriété de campagne"],
  appartement: ["Appartement", "Appartement terrasse", "Duplex", "Studio", "Attique", "Duplex en attique"],
  immeuble: ["Immeuble"],
  terrain: ["Terrain"],
  bureau: ["Bureau"],
};
export const familleDe = (categorie) => Object.keys(FAMILLES).find((f) => FAMILLES[f].includes(categorie)) || null;

// Les atouts, du plus parlant au moins parlant ; les autres équipements
// (cuisine, chauffage, internet…) n'en sont pas.
const ATOUTS = ["pool", "garden", "garage", "elevator", "gym", "chimney", "security-cameras", "air-conditioner", "sports-fields", "kids-zone", "lockpad", "grill"];

// « CHF 30’000.-/mois » : 30000, CHF, mois ; « Prix sur demande » : montant null.
export function chiffresPrix(prix) {
  const texte = String(prix || "");
  const montant = /\d/.test(texte) ? Number(texte.replace(/\/.*$/, "").replace(/[^\d]/g, "")) : null;
  return { montant, devise: /^(EUR|AED)/.exec(texte)?.[1] || "CHF", periode: /\/\s*(mois|semaine|jour|an)\b/.exec(texte)?.[1] || null };
}

export function detailNombre(a, cle) {
  const ligne = (a.details || []).find((d) => d[0] === cle);
  const n = ligne ? parseInt(String(ligne[1]).replace(/[^\d]/g, ""), 10) : NaN;
  return Number.isFinite(n) ? n : null;
}

export const plat = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/œ/g, "oe").replace(/[^a-z0-9]+/g, " ").trim();
const entier = (v) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.round(n) : null;
};
const liste = (v) => String(v || "").split(",").map((x) => x.trim()).filter(Boolean).slice(0, 20);

/** Les critères lus dans l'adresse de la requête. */
export function lireCriteres(params) {
  const transaction = params.get("transaction");
  const devise = params.get("devise");
  const periode = params.get("periode");
  return {
    reference: normaliserReference(params.get("reference")).slice(0, 40),
    transaction: ["vente", "location"].includes(transaction) ? transaction : null,
    budget: entier(params.get("budget")),
    devise: ["CHF", "EUR", "AED"].includes(devise) ? devise : "CHF",
    periode: ["mois", "semaine", "jour", "an"].includes(periode) ? periode : "mois",
    types: liste(params.get("types")).filter((t) => FAMILLES[t]),
    communes: liste(params.get("communes")).map(plat).filter(Boolean),
    chambres: entier(params.get("chambres")),
    surface: entier(params.get("surface")),
    // « vue=lac » : seulement les biens dont le titre ou le texte dit la vue sur le lac (Julien,
    // 14.11.2026 : une cliente voulait le lac, Alix lui a proposé un bien sans vue).
    vueLac: params.get("vue") === "lac",
  };
}

// La vue sur le lac se lit dans le titre, l'accroche ou la description (ce n'est pas un équipement).
const VUE_LAC = /\bvues? (panoramique |imprenable |degagee |plongeante |exceptionnelle )?(sur (le )?|du )?lac\b|\bface au lac\b|\bbord du lac\b|\bpieds dans l eau\b|\blake view\b|\bview(s)? (over|of) the lake\b/;
export const aVueLac = (a) => VUE_LAC.test(plat([a.titre, a.accroche, JSON.stringify(a.description ?? ""), JSON.stringify(a.en ?? "")].join(" ")));

/** Ce que la vitrine montre d'un bien, et rien d'autre. */
export function bienVitrine(a) {
  const location = a.transaction === "location";
  return {
    reference: a.reference,
    type: a.categorie,
    famille: familleDe(a.categorie),
    transaction: location ? "location" : "vente",
    ...(location ? { periode: chiffresPrix(a.prix).periode || "mois" } : {}),
    commune: a.localite,
    chambres: detailNombre(a, "Chambres"),
    pieces: detailNombre(a, "Pièces"),
    surface: detailNombre(a, "Surface habitable"),
    terrain: detailNombre(a, "Surface du terrain"),
    atouts: ATOUTS.filter((e) => (a.equipements || []).includes(e)).map((e) => ICONES[e]).filter((v, i, t) => t.indexOf(v) === i).slice(0, 3),
    offMarket: !!a.prive,
  };
}

// Les critères ajoutés le 16.11.2026 (Greg) aux recherches des clients : salles de bains, terrain, piscine, vue,
// mitoyen. Un chiffre que le bien ne donne pas ne l'écarte pas (comme les chambres) ; une piscine, une vue ou une
// maison mitoyenne se lisent dans les équipements, le type et les textes.
const VUES = {
  lac: aVueLac,
  mer: (a) => /\bvues? (panoramique |imprenable |degagee )?(sur (la )?|de la )?mer\b|\bface a la mer\b|\bbord de mer\b|\bsea views?\b|\bviews? (over|of) the sea\b|\bocean views?\b/.test(texteDe(a)),
  montagne: (a) => /\bvues? (panoramique |imprenable |degagee )?(sur (les |la )?)?(montagnes?|alpes|jura|saleve)\b|\bmountain views?\b/.test(texteDe(a)),
  degagee: (a) => detailOui(a, "Vue dégagée") || /\bvues? (degagee|panoramique|imprenable|dominante)\b|\bpanoramic views?\b|\bunobstructed views?\b/.test(texteDe(a)),
};
const texteDe = (a) => plat([a.titre, a.accroche, JSON.stringify(a.description ?? ""), JSON.stringify(a.en ?? "")].join(" "));
const PISCINE = /\bpiscines?\b|\bpools?\b/;
// Mitoyen : lu dans le titre et l'accroche seulement (une description de quartier parle des maisons voisines), sans
// « non mitoyen » ni « pas mitoyen » (relecture du 16.11.2026 : quatre villas indépendantes étaient écartées).
const MITOYEN = /(?<!\b(non|pas) )\bmitoyen(ne)?s?\b|\bsemi detached\b|\btownhouse\b/;
const detailOui = (a, cle) => (a.details || []).some((d) => d[0] === cle && /^(oui|yes)$/i.test(String(d[1]).trim()));

export function criteresEnPlus(a, c) {
  const sdb = detailNombre(a, "Salles de bains");
  if (c.sdb && sdb != null && sdb < c.sdb - MARGE.chambres) return false;
  const terrain = detailNombre(a, "Surface du terrain");
  if (c.terrain && terrain != null && terrain < c.terrain * MARGE.surface) return false;
  if (c.piscine && !(a.equipements || []).includes("pool") && !detailOui(a, "Piscine") && !PISCINE.test(texteDe(a))) return false;
  if (c.vue && VUES[c.vue] && !VUES[c.vue](a)) return false;
  if (c.mitoyen === false && (a.categorie === "Maison de ville" || MITOYEN.test(plat([a.titre, a.accroche, a.en?.titre, a.en?.accroche].join(" "))))) return false;
  return true;
}

/** La règle « plus ou moins » pour un bien : null s'il ne correspond pas, sinon
 *  son écart (0 = au budget ; 1 = prix sur demande, jugé sur le reste).
 *  Un budget seul (`budget`) : 70 à 110 % ; une fourchette (`budgetMin`,
 *  `budgetMax`, les recherches des clients de Greg) : de 90 % du minimum (ou
 *  70 % du maximum, sans minimum) à 110 % du maximum. */
export function ecartBien(a, c) {
  if (c.transaction && a.transaction !== c.transaction) return null;
  if (c.types?.length && !c.types.includes(familleDe(a.categorie))) return null;
  if (c.communes?.length && !c.communes.some((x) => plat(a.localite) === x || plat(a.localite).includes(x) || x.includes(plat(a.localite)))) return null;
  if (c.vueLac && !aVueLac(a)) return null;
  if (!criteresEnPlus(a, c)) return null;
  const chambres = detailNombre(a, "Chambres");
  if (c.chambres && chambres != null && chambres < c.chambres - MARGE.chambres) return null;
  const surface = detailNombre(a, "Surface habitable");
  if (c.surface && surface != null && surface < c.surface * MARGE.surface) return null;
  const p = chiffresPrix(a.prix);
  if (!(c.budget || c.budgetMin || c.budgetMax) || p.montant == null) return 1;
  if (p.devise !== (c.devise || "CHF")) return null;
  if (a.transaction === "location" && (p.periode || "mois") !== (c.periode || "mois")) return null;
  if (c.budget) {
    const r = p.montant / c.budget;
    return r < FOURCHETTE.bas || r > FOURCHETTE.haut ? null : Math.abs(r - 1) / 2;
  }
  const bas = c.budgetMin ? c.budgetMin * MARGE.budgetMin : c.budgetMax * FOURCHETTE.bas;
  const haut = c.budgetMax ? c.budgetMax * FOURCHETTE.haut : Infinity;
  if (p.montant < bas || p.montant > haut) return null;
  return Math.abs(p.montant / (c.budgetMax || c.budgetMin) - 1) / 2;
}

// Un bien du courtier, avec ses photos et sa référence : la même règle pour les affichés et pour les masqués comptés.
const duCourtier = (courtier) => (a) => a.courtier === courtier && (a.photos || []).length && normaliserReference(a.reference);

/** La vitrine d'un courtier, et les biens qui répondent aux critères, les plus proches d'abord. `masques` : le nombre
 *  de ses biens masqués (non archivés) de la même transaction, du même type et de la même commune, et rien d'autre d'eux. */
export function vitrine(donnees, courtier, c) {
  const siens = (donnees.annonces || []).filter(duCourtier(courtier));
  // Les masquées ne servent qu'à ce nombre, à leur famille et à leur transaction dans `resume` ; rien d'elles n'entre dans `communes`, `biens` ni
  // `resume.prix`. Seuls la transaction, le type et la commune les trient (et `resume.prix`) : un budget, des chambres ou une surface n'y changent rien.
  const tri = { transaction: c.transaction, types: c.types };
  const memeCommune = (a) => a.localite && (!c.communes?.length || c.communes.includes(plat(a.localite)));
  const masquees = c.reference ? []
    : (donnees.masquees || []).filter((a) => !a.archivee && duCourtier(courtier)(a) && memeCommune(a) && ecartBien(a, tri) != null);
  const masques = masquees.length;
  const communes = [...new Set(siens.map((a) => a.localite))];
  let trouves;
  if (c.reference) {
    trouves = siens.filter((a) => referencesDe(a).includes(c.reference)).map((a) => ({ a, ecart: 0 }));
  } else {
    trouves = [];
    for (const a of siens) {
      const e = ecartBien(a, c);
      if (e != null) trouves.push({ a, ecart: e });
    }
    trouves.sort((x, y) => x.ecart - y.ecart);
  }
  // La fourchette de prix : les affichés du courtier hors off-market, triés comme les masqués, quels que soient les autres critères.
  const pourPrix = c.reference ? [] : siens.filter((a) => !a.prive && memeCommune(a) && ecartBien(a, tri) != null);
  return {
    communes, total: trouves.length, masques,
    resume: resumer(trouves.map(({ a }) => a), masquees, { chiffres: !c.reference, pourPrix }),
    biens: trouves.slice(0, MAX).map(({ a }) => bienVitrine(a)),
  };
}

/** Le résumé de la recherche. Les comptes, `sur_demande` et `chambres` portent sur tous les biens trouvés (pas seulement
 *  les MAX de `biens`) ; les masqués n'entrent que dans `masques_types` et `masques_transactions`, à part, pour les seuls
 *  partenaires ; les off-market dans les comptes, jamais dans les chiffres. `prix` porte sur `pourPrix`, les biens
 *  affichés triés par la seule transaction, le type et la commune, et n'unit que les cases (commune, famille, devise,
 *  période) d'au moins SEUIL_PRIX biens chiffrés.
 *  Sans `chiffres` (une recherche par référence), ni sur_demande ni chambres : un bien précis n'y livre rien. */
export function resumer(trouves, masquees = [], { chiffres = true, pourPrix = [] } = {}) {
  const parFamille = (biens) => {
    const n = {};
    for (const a of biens) {
      const f = familleDe(a.categorie) || "autre";
      n[f] = (n[f] || 0) + 1;
    }
    return n;
  };
  const parTransaction = (biens) => {
    const n = {};
    for (const t of ["vente", "location"]) {
      const k = biens.filter((a) => (a.transaction === "location" ? "location" : "vente") === t).length;
      if (k) n[t] = k;
    }
    return n;
  };
  // D'abord des cases (commune, famille, devise, période) ; seules celles d'au moins SEUIL_PRIX biens chiffrés s'unissent
  // ensuite par devise et période. Sinon, une commune ou un type à un seul bien, ajouté à Cologny, livrait son prix en
  // bout de fourchette (Cologny + Satigny : le maximum passait à 49 M).
  const cases = new Map();
  for (const a of pourPrix) {
    if (a.prive) continue;
    const p = chiffresPrix(a.prix);
    if (p.montant == null) continue;
    const periode = a.transaction === "location" ? p.periode || "mois" : null;
    const famille = familleDe(a.categorie) || "autre";
    const cle = [plat(a.localite), famille, p.devise, periode ?? ""].join("|");
    const k = cases.get(cle);
    if (k) { k.n++; k.min = Math.min(k.min, p.montant); k.max = Math.max(k.max, p.montant); k.communes.add(a.localite); }
    else cases.set(cle, { devise: p.devise, periode, min: p.montant, max: p.montant, n: 1, communes: new Set([a.localite]), famille });
  }
  // Chaque fourchette dit de quelles communes et de quelles familles viennent ses montants (relecture du 15.12.2026 : à
  // un budget de 8 M, Alix disait « les appartements vont de 6,8 à 48 M », or 48 M est une maison).
  const groupes = new Map();
  for (const k of cases.values()) {
    if (k.n < SEUIL_PRIX) continue;
    const cle = `${k.devise}|${k.periode ?? ""}`;
    const g = groupes.get(cle) || groupes.set(cle, { devise: k.devise, periode: k.periode, min: k.min, max: k.max, communes: new Set(), familles: new Set() }).get(cle);
    g.min = Math.min(g.min, k.min); g.max = Math.max(g.max, k.max);
    for (const c of k.communes) g.communes.add(c);
    g.familles.add(k.famille);
  }
  const trie = (ens) => [...ens].sort((x, y) => x.localeCompare(y, "fr"));
  const prix = [...groupes.values()].map((g) => ({ ...g, communes: trie(g.communes), familles: trie(g.familles) }))
    .sort((x, y) => x.devise.localeCompare(y.devise) || String(x.periode ?? "").localeCompare(String(y.periode ?? "")));
  // Des biens chiffrés, mais aucune case de SEUIL_PRIX : Alix dit « prix sur demande » plutôt que de se taire.
  const ecartes = !prix.length && cases.size > 0;
  const chiffrables = chiffres ? trouves.filter((a) => !a.prive) : [];
  const surDemande = chiffrables.filter((a) => chiffresPrix(a.prix).montant == null).length;
  const nombres = chiffrables.map((a) => detailNombre(a, "Chambres")).filter((n) => n != null);
  return {
    total: trouves.length,
    types: parFamille(trouves),
    transactions: parTransaction(trouves),
    masques_types: parFamille(masquees),
    masques_transactions: parTransaction(masquees),
    prix,
    ...(ecartes ? { prix_ecartes: true } : {}),
    sur_demande: surDemande,
    chambres: nombres.length ? { min: Math.min(...nombres), max: Math.max(...nombres) } : null,
  };
}

/** Les recherches gardées auxquelles répondent les biens `parmi` : [{recherche, reference}]. */
export function correspondances(donnees, courtier, parmi, recherches) {
  const voulus = new Set((parmi || []).map(normaliserReference).filter(Boolean));
  const candidats = { annonces: (donnees.annonces || []).filter((a) => voulus.has(normaliserReference(a.reference))) };
  const trouvees = [];
  for (const r of recherches || []) {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(r || {})) if (k !== "id" && k !== "reference" && v != null && v !== "") params.set(k, String(v));
    for (const b of vitrine(candidats, courtier, lireCriteres(params)).biens) trouvees.push({ recherche: String(r.id), reference: b.reference });
  }
  return trouvees;
}

/** POST /api/gestion/vitrine/correspondances (en lecture seule, malgré le POST : la liste des recherches est longue). */
export async function correspondancesRoute(request, config, session, github) {
  const corps = await request.json().catch(() => null);
  const parmi = Array.isArray(corps?.parmi) ? corps.parmi.slice(0, 20) : [];
  const recherches = Array.isArray(corps?.recherches) ? corps.recherches.slice(0, 300) : [];
  if (!parmi.length) return json({ erreur: "Il faut au moins une référence (parmi)." }, 400);
  const { textes } = await lire(config, github);
  const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
  const c = donnees.courtiers.find((x) => x.slug === session.courtier) || {};
  const trouvees = correspondances(donnees, session.courtier, parmi, recherches);
  const biens = {};
  for (const t of trouvees) {
    const a = donnees.annonces.find((x) => normaliserReference(x.reference) === normaliserReference(t.reference));
    biens[t.reference] = bienVitrine(a);
  }
  return json({ courtier: { nom: c.nom || "", telephone: c.telephone || "" }, biens, correspondances: trouvees });
}

/** Un bien qui entre en ligne, signalé à Alix : au socle MEGGA s'il est réglé (gestion/socle.mjs), sinon à
 *  l'ancien Worker par la liaison ALIX ; sans l'un ni l'autre, rien ne part. */
export async function signalerBien(env, annonce) {
  if (!annonce?.reference) return;
  if (socle(env)) {
    try {
      const r = await versSocle(env, "bien", { reference: annonce.reference });
      if (!r.ok) console.error("bien non signalé au socle", r.status, (await r.text()).slice(0, 200));
    } catch (e) {
      console.error("bien non signalé au socle", e.message);
    }
    return;
  }
  if (!env.ALIX || String(env.GESTION_ALIX_CLE || "").length < 32) return;
  try {
    const r = await env.ALIX.fetch(`https://${CLIENT.alix.service}/bien`, {
      method: "POST",
      headers: { Authorization: `Bearer ${env.GESTION_ALIX_CLE}`, "Content-Type": "application/json" },
      body: JSON.stringify({ reference: annonce.reference, courtier: annonce.courtier }),
    });
    if (!r.ok) console.error("bien non signalé à Alix", r.status, (await r.text()).slice(0, 200));
  } catch (e) {
    console.error("bien non signalé à Alix", e.message);
  }
}

/** GET /api/gestion/vitrine : les biens du courtier de la session. */
export async function vitrineRoute(request, config, session, github) {
  const { textes } = await lire(config, github);
  const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
  const c = donnees.courtiers.find((x) => x.slug === session.courtier) || {};
  const criteres = lireCriteres(new URL(request.url).searchParams);
  // Le nom et le numéro du courtier servent à Alix pour lui demander son
  // accord ; ce sont ceux de sa page publique.
  return json({ courtier: { nom: c.nom || "", telephone: c.telephone || "" }, ...vitrine(donnees, session.courtier, criteres) });
}
