// La recherche par critères : budget, chambres, surface, communes, vente ou
// location, type, équipements, mots. Sur le résumé de la gestion
// (GET /api/gestion/resume), qui donne les chiffres en nombres.
import { court, gestion } from "./gestion.js";

export const CONSIGNES_RECHERCHE = `

# Chercher un bien pour un client
« Qu'est-ce que j'ai pour un couple avec deux enfants, 5 millions max, rive gauche ? » : chercher_biens, avec les critères dits (traduits en nombres : 5 millions = 5000000 ; deux enfants ne disent pas le nombre de chambres, ne l'invente pas). Les communes se donnent par leur nom ; une rive ou un quartier se traduit en communes seulement si tu en es sûre, sinon demande. Présente les biens trouvés en une ligne chacun (titre, commune, prix, chambres, surface), les plus proches d'abord. Un bien « prix sur demande » se signale comme tel. Pour un client en mémoire, reprends ses critères retenus.`;

const EQUIPEMENTS = ["air-conditioner", "cable-tv", "chimney", "dish-washer", "elevator", "fire-extinguisher", "garage", "garden", "grill", "gym", "heater", "internet", "iron", "kids-zone", "kitchen", "laundry", "lockpad", "microwave", "pet-friendly", "pool", "refrigerator", "security-cameras", "smoking-area", "sports-fields"];

export const OUTIL_RECHERCHE = {
  name: "chercher_biens",
  description: "Cherche les biens du site par critères, tous facultatifs. Les masqués sont exclus.",
  parameters: {
    type: "object",
    additionalProperties: false,
    properties: {
      transaction: { type: "string", enum: ["vente", "location"] },
      budget_min: { type: "integer", description: "Prix ou loyer minimum, en nombre." },
      budget_max: { type: "integer", description: "Prix ou loyer maximum, en nombre." },
      devise: { type: "string", enum: ["CHF", "EUR", "AED"], description: "La devise du budget (CHF par défaut)." },
      chambres_min: { type: "integer" },
      surface_min: { type: "integer", description: "Surface habitable minimum, en m²." },
      terrain_min: { type: "integer", description: "Surface du terrain minimum, en m²." },
      communes: { type: "array", items: { type: "string" }, description: "Noms de communes, l'une ou l'autre." },
      categories: { type: "array", items: { type: "string" }, description: "Types de bien, l'un ou l'autre : villa, appartement, attique, terrain…" },
      equipements: { type: "array", items: { type: "string", enum: EQUIPEMENTS }, description: "Tous requis (pool : piscine, garden : jardin…)." },
      mots: { type: "string", description: "Des mots du titre, de l'adresse ou de la référence (vue lac, Lavaux…)." },
    },
  },
};

const plat = (t) => String(t ?? "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[’']/g, " ");
const mots = (t) => plat(t).split(/[^a-z0-9]+/).filter((m) => m.length >= 2);

// Le résumé d'un site pas encore redéployé n'a pas les nombres : on lit le prix affiché.
function montantDe(a) {
  if (a.montant !== undefined) return { montant: a.montant, devise: a.devise || "CHF", periode: a.periode ?? null };
  const p = String(a.prix || "");
  return {
    montant: /\d/.test(p) ? Number(p.replace(/\/.*$/, "").replace(/[^\d]/g, "")) : null,
    devise: /^(EUR|AED)/.exec(p)?.[1] || "CHF",
    periode: /\/\s*(mois|semaine|jour|an)\b/.exec(p)?.[1] || null,
  };
}

const au = (n) => (n ?? 0) > 0;

/** Les annonces qui répondent aux critères, les chiffrées d'abord par prix croissant. */
export function filtrer(annonces, c) {
  const devise = c.devise || "CHF";
  const budget = au(c.budget_min) || au(c.budget_max);
  const communes = (c.communes || []).map(plat).filter(Boolean);
  const categories = (c.categories || []).map(plat).filter(Boolean);
  const cherches = mots(court(c.mots, 200));
  const trouvees = annonces
    .filter((a) => !a.masquee)
    .map((a) => ({ ...a, ...montantDe(a) }))
    .filter((a) => {
      if (c.transaction && a.transaction !== c.transaction) return false;
      if (budget && a.montant !== null) {
        if (a.devise !== devise) return false;
        if (au(c.budget_min) && a.montant < c.budget_min) return false;
        if (au(c.budget_max) && a.montant > c.budget_max) return false;
      }
      if (au(c.chambres_min) && !(a.chambres >= c.chambres_min)) return false;
      if (au(c.surface_min) && !(a.surface >= c.surface_min)) return false;
      if (au(c.terrain_min) && !(a.terrain >= c.terrain_min)) return false;
      if (communes.length && !communes.some((x) => plat(a.localite).includes(x) || x.includes(plat(a.localite)))) return false;
      if (categories.length && !categories.some((x) => plat(a.categorie).includes(x.replace(/s$/, "")))) return false;
      if ((c.equipements || []).some((e) => !(a.equipements || []).includes(e))) return false;
      const texte = mots(`${a.slug} ${a.titre} ${a.localite} ${a.adresse} ${a.reference || ""}`);
      return cherches.every((m) => texte.some((x) => x.startsWith(m)));
    });
  // Un prix sur demande ne se compare pas : il vient après, signalé.
  return trouvees.sort((a, b) => (a.montant === null) - (b.montant === null) || (a.montant ?? 0) - (b.montant ?? 0));
}

const ligne = (a) =>
  [
    a.slug,
    `${a.titre}, ${a.localite}`,
    `${a.categorie}, ${a.transaction === "location" ? "à louer" : "à vendre"}`,
    a.montant === null ? "prix sur demande" : a.prix,
    [a.chambres ? `${a.chambres} ch.` : "", a.surface ? `${a.surface} m²` : "", a.terrain ? `terrain ${a.terrain} m²` : ""].filter(Boolean).join(", "),
    a.enLigne === false ? "pas encore en ligne" : a.offMarket ? "off-market" : "",
  ].filter(Boolean).join(" | ");

export async function chercherBiens(env, compte, criteres) {
  const r = await gestion(env, compte, "GET", "/resume");
  const trouvees = filtrer(r.annonces || [], criteres || {});
  if (!trouvees.length) return "Aucun bien ne correspond. Propose d'élargir un critère (budget, communes, chambres).";
  return [`${trouvees.length} bien(s)${trouvees.length > 15 ? ", les 15 premiers" : ""} (slug | titre | type | prix | chiffres) :`, ...trouvees.slice(0, 15).map(ligne)].join("\n");
}
