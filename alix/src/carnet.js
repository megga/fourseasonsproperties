// Le carnet du marché (Julien, 13.11.2026 : « connaître le marché, les prix au
// mètre carré ; si Grégory lui communique, ou s'il lui demande d'aller vérifier,
// qu'elle comprenne, analyse et retienne »).
//
// Un carnet par agence (le compte de gestion), partagé par Greg et Julien : un
// agent à part (MARCHE). Chaque relevé dit d'où il vient, et c'est toujours dit :
//   vente     un prix de vente réalisé, donné par Greg
//   avis      son avis sur un prix au m² (« entre 25 et 30 000 à Cologny »)
//   annonce   un prix demandé, lu sur un portail ou relayé par Greg, avec son lien
// Nos propres biens en ligne s'y ajoutent à l'analyse (prix demandés), lus dans
// la gestion. Les chiffres de l'analyse sont calculés ici, jamais par le modèle.
import { lireTables } from "./export-lecture.js";
import { Agent } from "agents";

import { court } from "./gestion.js";

export const NATURES = ["vente", "avis", "annonce"];
export const FAMILLES = ["maison", "appartement", "terrain", "autre"];
export const DEVISES = ["CHF", "EUR", "AED"];
const BORNES = { CHF: [1000, 150000], EUR: [1000, 150000], AED: [2000, 200000] }; // prix au m² plausibles
const MAX = 2000; // relevés par agence
const POUR_CONCLURE = 5; // en deçà, trop peu pour une médiane
const ANCIEN = 365 * 24 * 3600_000;

// Les catégories du site, par famille (comme la vitrine).
const CATEGORIES = {
  maison: ["villa", "maison", "maison individuelle", "maison de ville", "chateau", "propriete", "propriete de campagne"],
  appartement: ["appartement", "appartement terrasse", "duplex", "studio", "attique", "duplex en attique", "penthouse", "loft"],
  terrain: ["terrain"],
};
export const plat = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/œ/g, "oe").replace(/[^a-z0-9]+/g, " ").trim();
export const familleDe = (t) => (FAMILLES.includes(t) ? t : Object.keys(CATEGORIES).find((f) => CATEGORIES[f].includes(plat(t))) || "autre");
export const memeLieu = (a, b) => {
  const x = plat(a), y = plat(b);
  return Boolean(x && y && (x === y || x.includes(y) || y.includes(x)));
};

// ─── Les chiffres ─────────────────────────────────────────────────

const montant = (n, devise) => `${devise} ${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "’")}`;
const dateCourte = (ms) => new Intl.DateTimeFormat("fr-CH", { timeZone: "Europe/Zurich", day: "2-digit", month: "2-digit", year: "numeric" }).format(ms);

function quantile(tries, q) {
  const p = (tries.length - 1) * q;
  const b = Math.floor(p);
  return tries[b] + (tries[Math.min(b + 1, tries.length - 1)] - tries[b]) * (p - b);
}

/** Médiane, quartiles, bornes ; à partir de 5 valeurs, les valeurs hors norme sont écartées (1,5 écart interquartile). */
export function statistiques(valeurs) {
  let v = valeurs.filter((x) => Number.isFinite(x)).sort((a, b) => a - b);
  let ecartees = 0;
  if (v.length >= POUR_CONCLURE) {
    const q1 = quantile(v, 0.25), q3 = quantile(v, 0.75), e = (q3 - q1) * 1.5;
    const gardees = v.filter((x) => x >= q1 - e && x <= q3 + e);
    ecartees = v.length - gardees.length;
    v = gardees;
  }
  if (!v.length) return { n: 0, ecartees };
  return { n: v.length, ecartees, mediane: quantile(v, 0.5), q1: quantile(v, 0.25), q3: quantile(v, 0.75), min: v[0], max: v.at(-1) };
}

/** Un relevé tel qu'on l'entre : vérifié, prix au m² calculé. Lève une erreur lisible sinon. */
export function releve(e, maintenant = Date.now()) {
  const nature = NATURES.includes(e.nature) ? e.nature : null;
  if (!nature) throw new Error("nature : vente, avis ou annonce");
  const lieu = court(e.lieu, 80).trim();
  if (lieu.length < 2) throw new Error("il faut le lieu (la commune)");
  const devise = DEVISES.includes(e.devise) ? e.devise : null;
  if (!devise) throw new Error("devise : CHF, EUR ou AED");
  const nombre = (x) => (Number.isFinite(Number(x)) && Number(x) > 0 ? Number(x) : null);
  const prix = nombre(e.prix), surface = nombre(e.surface);
  let m2 = nombre(e.prix_m2), bas = nombre(e.prix_m2_bas), haut = nombre(e.prix_m2_haut);
  if (!m2 && prix && surface) m2 = prix / surface;
  if (!m2 && bas && haut) m2 = (bas + haut) / 2;
  if (!m2) throw new Error("il faut un prix au m², ou un prix et une surface habitable, ou une fourchette au m²");
  const [min, max] = BORNES[devise];
  for (const x of [m2, bas, haut].filter(Boolean)) {
    if (x < min || x > max) throw new Error(`${montant(x, devise)} le m² n'est pas plausible : vérifie le chiffre et la surface (habitable, pas le terrain) avant de le noter`);
  }
  if (bas && haut && bas > haut) [bas, haut] = [haut, bas];
  const quand = /^\d{4}-\d{2}(-\d{2})?$/.test(String(e.date ?? "")) ? Date.parse(String(e.date).length === 7 ? `${e.date}-15` : e.date) : maintenant;
  const lien = /^https?:\/\/\S+$/.test(String(e.lien ?? "")) ? String(e.lien).slice(0, 300) : null;
  if (nature === "annonce" && !lien && !e.texte) throw new Error("une annonce se note avec son lien, ou ce que Greg en a dit");
  return {
    nature, lieu, quartier: court(e.quartier, 80).trim() || null, famille: familleDe(e.type), devise,
    prix, surface, prix_m2: Math.round(m2), bas: bas ? Math.round(bas) : null, haut: haut ? Math.round(haut) : null,
    texte: court(e.texte, 300).trim() || null, lien, date: Number.isFinite(quand) ? quand : maintenant, note: maintenant,
  };
}

const ligneReleve = (r) => `${r.id}. [${r.nature}, ${dateCourte(r.date)}] ${r.lieu}${r.quartier ? ` (${r.quartier})` : ""}, ${r.famille} : ${r.bas && r.haut ? `de ${montant(r.bas, r.devise)} à ${montant(r.haut, r.devise)}` : montant(r.prix_m2, r.devise)}/m²${r.surface ? ` (${r.surface} m²)` : ""}${r.texte ? `, « ${r.texte} »` : ""}${r.lien ? `, ${r.lien}` : ""}`;

function groupe(titre, valeurs, devise, avertissement) {
  const s = statistiques(valeurs);
  if (!s.n) return null;
  const tete = `- ${titre} : ${s.n} relevé${s.n > 1 ? "s" : ""}`;
  if (s.n < POUR_CONCLURE) return `${tete}, trop peu pour une médiane : ${valeurs.slice().sort((a, b) => a - b).map((x) => montant(x, devise)).join(", ")}/m²${avertissement}`;
  return `${tete}, médiane ${montant(s.mediane, devise)}/m², la moitié entre ${montant(s.q1, devise)} et ${montant(s.q3, devise)}, de ${montant(s.min, devise)} à ${montant(s.max, devise)}${s.ecartees ? ` ; ${s.ecartees} valeur${s.ecartees > 1 ? "s" : ""} hors norme écartée${s.ecartees > 1 ? "s" : ""}` : ""}${avertissement}`;
}

/**
 * L'analyse d'un lieu : le carnet, et nos biens en ligne (de /resume). Un texte
 * à rendre tel quel, avec ses sources ; les chiffres sont déjà calculés.
 */
export function analyse({ lieu, quartier, type }, releves, annonces, maintenant = Date.now()) {
  const famille = type ? familleDe(type) : null;
  const colle = (r) => memeLieu(r.lieu, lieu) && (!quartier || memeLieu(r.quartier, quartier)) && (!famille || famille === "autre" || r.famille === famille);
  const carnet = releves.filter(colle);
  const nos = (annonces ?? [])
    .filter((a) => a.enLigne && !a.offMarket && !a.masquee && a.transaction === "vente" && a.montant && a.surface)
    .map((a) => ({ lieu: a.localite, quartier: a.quartier, famille: familleDe(a.categorie), devise: a.devise, prix_m2: a.montant / a.surface, date: maintenant }))
    .filter(colle);
  const devises = [...new Set([...carnet, ...nos].map((r) => r.devise))];
  const titre = `${lieu}${quartier ? `, ${quartier}` : ""}${famille && famille !== "autre" ? `, ${famille}s` : ""}`;
  if (!devises.length) return `Marché, ${titre} : aucun relevé dans le carnet ni parmi nos biens en ligne. Il faut des chiffres de Greg, ou une recherche sur les portails (chercher_marche en mode avancé), avant de dire quoi que ce soit.`;
  const lignes = [`Marché, ${titre} (chiffres calculés : rends-les tels quels, ne les recalcule pas, et dis toujours leur source) :`];
  for (const devise of devises) {
    const de = (liste, nature) => liste.filter((r) => r.devise === devise && (!nature || r.nature === nature));
    const vieux = (liste) => (liste.some((r) => maintenant - r.date > ANCIEN) ? " ; certains datent de plus d'un an" : "");
    const periode = (liste) => (liste.length ? ` (du ${dateCourte(Math.min(...liste.map((r) => r.date)))} au ${dateCourte(Math.max(...liste.map((r) => r.date)))})` : "");
    const ventes = de(carnet, "vente"), annoncesPortail = de(carnet, "annonce"), nosBiens = de(nos), avis = de(carnet, "avis");
    if (devises.length > 1) lignes.push(`En ${devise} :`);
    lignes.push(...[
      groupe(`Ventes réalisées, notées par Greg${periode(ventes)}`, ventes.map((r) => r.prix_m2), devise, vieux(ventes)),
      ...avis.map((r) => `- Avis de Greg, le ${dateCourte(r.date)} : ${r.bas && r.haut ? `de ${montant(r.bas, devise)} à ${montant(r.haut, devise)}` : montant(r.prix_m2, devise)}/m²${r.texte ? ` (« ${r.texte} »)` : ""}${maintenant - r.date > ANCIEN ? ", il y a plus d'un an" : ""}`),
      groupe(`Annonces relevées sur les portails, prix demandés et non prix de vente${periode(annoncesPortail)}`, annoncesPortail.map((r) => r.prix_m2), devise, vieux(annoncesPortail)),
      groupe("Nos biens en ligne, prix demandés", nosBiens.map((r) => r.prix_m2), devise, ""),
    ].filter(Boolean));
  }
  return lignes.join("\n");
}

/**
 * Un de nos biens face au marché du même lieu et du même type : son prix au m²,
 * sa place parmi les prix demandés (annonces relevées et nos autres biens), et
 * les ventes notées. Calculé ici ; pour Greg et Julien seulement.
 */
export function comparer(bien, releves, annonces, maintenant = Date.now()) {
  if (!bien.montant || !bien.surface) return `${bien.titre} : il faut son prix et sa surface habitable pour le comparer${bien.montant ? "" : " (prix sur demande)"}.`;
  const devise = bien.devise || "CHF";
  const m2 = bien.montant / bien.surface;
  const famille = familleDe(bien.categorie);
  const colle = (r) => r.devise === devise && memeLieu(r.lieu, bien.localite) && r.famille === famille;
  const demandes = [
    ...releves.filter((r) => colle(r) && r.nature === "annonce").map((r) => r.prix_m2),
    ...(annonces ?? []).filter((a) => a.reference !== bien.reference && a.enLigne && !a.offMarket && !a.masquee && a.transaction === "vente" && a.montant && a.surface)
      .map((a) => ({ lieu: a.localite, famille: familleDe(a.categorie), devise: a.devise, prix_m2: a.montant / a.surface })).filter(colle).map((r) => r.prix_m2),
  ];
  const ventes = releves.filter((r) => colle(r) && r.nature === "vente").map((r) => r.prix_m2);
  const lignes = [`${bien.titre} (${bien.localite}) : ${montant(m2, devise)}/m² demandés (${montant(bien.montant, devise)} pour ${bien.surface} m² habitables). Chiffres calculés, à rendre tels quels :`];
  const place = (valeurs, quoi) => {
    const st = statistiques(valeurs);
    if (st.n < POUR_CONCLURE) return `- ${quoi} : ${st.n} relevé${st.n > 1 ? "s" : ""}, trop peu pour le situer${st.n ? ` (${valeurs.slice().sort((a, b) => a - b).map((x) => montant(x, devise)).join(", ")}/m²)` : ""}.`;
    const ecart = Math.round(((m2 - st.mediane) / st.mediane) * 100);
    const sous = valeurs.filter((x) => x < m2).length;
    return `- ${quoi} : ${valeurs.length} relevés${st.ecartees ? ` (${st.ecartees} hors norme laissé${st.ecartees > 1 ? "s" : ""} hors de la médiane)` : ""}, médiane ${montant(st.mediane, devise)}/m² ; ce bien est ${ecart === 0 ? "à la médiane" : `${Math.abs(ecart)} % ${ecart > 0 ? "au-dessus" : "en dessous"}`}, ${sous} relevé${sous > 1 ? "s" : ""} sur ${valeurs.length} moins cher${sous > 1 ? "s" : ""} au m².`;
  };
  lignes.push(place(demandes, "Prix demandés du même lieu et du même type (annonces relevées et nos autres biens)"));
  lignes.push(place(ventes, "Ventes réalisées notées par Greg"));
  return lignes.join("\n");
}

// ─── L'agent du carnet ────────────────────────────────────────────

export class Marche extends Agent {
  /** L'export vers le socle (export.js) : en lecture seule. */
  async exporter() {
    return lireTables(this, ["releves"]);
  }

  creer() {
    this.sql`CREATE TABLE IF NOT EXISTS releves (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      nature TEXT NOT NULL, lieu TEXT NOT NULL, quartier TEXT, famille TEXT NOT NULL, devise TEXT NOT NULL,
      prix REAL, surface REAL, prix_m2 REAL NOT NULL, bas REAL, haut REAL,
      texte TEXT, lien TEXT, date INTEGER NOT NULL, note INTEGER NOT NULL, par TEXT
    )`;
  }

  /** Note un relevé (déjà vérifié par releve()). Une annonce déjà notée (même lien) est mise à jour. */
  async noter(r, par) {
    this.creer();
    if (r.lien) {
      const [deja] = this.sql`SELECT id FROM releves WHERE lien = ${r.lien}`;
      if (deja) {
        this.sql`UPDATE releves SET lieu = ${r.lieu}, quartier = ${r.quartier}, famille = ${r.famille}, devise = ${r.devise}, prix = ${r.prix}, surface = ${r.surface}, prix_m2 = ${r.prix_m2}, date = ${r.date}, note = ${r.note} WHERE id = ${deja.id}`;
        return { id: deja.id, nouveau: false };
      }
    }
    const [n] = this.sql`SELECT count(*) AS n FROM releves`;
    // Plein : les annonces les plus anciennes s'en vont d'abord ; s'il n'en reste pas, les plus anciens relevés.
    if (n.n >= MAX) {
      const [a] = this.sql`SELECT count(*) AS n FROM releves WHERE nature = 'annonce'`;
      if (a.n) this.sql`DELETE FROM releves WHERE id IN (SELECT id FROM releves WHERE nature = 'annonce' ORDER BY date LIMIT 50)`;
      else this.sql`DELETE FROM releves WHERE id IN (SELECT id FROM releves ORDER BY date LIMIT 50)`;
    }
    const [x] = this.sql`INSERT INTO releves (nature, lieu, quartier, famille, devise, prix, surface, prix_m2, bas, haut, texte, lien, date, note, par)
      VALUES (${r.nature}, ${r.lieu}, ${r.quartier}, ${r.famille}, ${r.devise}, ${r.prix}, ${r.surface}, ${r.prix_m2}, ${r.bas}, ${r.haut}, ${r.texte}, ${r.lien}, ${r.date}, ${r.note}, ${par ?? null}) RETURNING id`;
    return { id: x.id, nouveau: true };
  }

  async releves() {
    this.creer();
    return this.sql`SELECT * FROM releves ORDER BY date DESC, id DESC`;
  }

  async retirer(id) {
    this.creer();
    const [r] = this.sql`SELECT * FROM releves WHERE id = ${Number(id) || 0}`;
    if (!r) return null;
    this.sql`DELETE FROM releves WHERE id = ${r.id}`;
    return r;
  }
}

export { ligneReleve };
