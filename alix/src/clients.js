// Les recherches des clients de Greg, le propriétaire et le partage d'un bien,
// sur WhatsApp (Greg, 15.11.2026, validé par Julien : Alix sait faire ce que
// fait la gestion). Tout passe par la gestion (/api/gestion/clients,
// /api/gestion/annonces/<slug>/prive, gestion/clients.mjs), avec les droits du
// compte du numéro ; rien n'est gardé ici.
//
// Des données privées : ces outils n'existent que dans la conversation de Greg
// et de Julien, jamais dans celle d'un partenaire ou d'un visiteur, et ce
// qu'ils rendent ne va jamais dans un message pour quelqu'un d'autre.
import { court, gestion } from "./gestion.js";

export const CONSIGNES_CLIENTS = `

# Les recherches des clients, le propriétaire et le partage d'un bien
Ce sont les mêmes que dans la gestion, et elles sont privées.
- « Note la recherche de M. Smith : villa à Cologny ou Vandœuvres, 8 à 12 millions, 5 chambres » : recherche_client (sans id) ; le nom du client suffit, le reste si on te le dit (téléphone, e-mail, vente ou location, communes ou zones, type, budget minimum et maximum, devise, chambres, surface, notes). Pour la changer : recherche_client avec son id et seulement ce qui change (lister_recherches_clients donne les id). « Supprime la recherche de M. Smith » : supprimer_recherche_client, seulement à sa demande claire.
- « Qu'est-ce que j'ai pour M. Smith ? » : biens_pour_recherche (les biens qui correspondent plus ou moins, prix compris, avec leur slug, pour montrer_biens ou message_client). « Qui cherche quelque chose comme la villa de Cologny ? » : lire_bien_prive, qui donne aussi les recherches qu'elle sert. Ces recherches sont celles de la gestion ; la mémoire (clients_pour_bien) reste à part.
- Le propriétaire d'un bien (nom, téléphone, e-mail, adresse postale) : proprietaire_bien pour le noter ou le corriger, lire_bien_prive pour le relire. Un bien qui n'est pas en direct : partage_bien, partagé avec quelle agence ou quel agent, et son contact ; « on l'a en direct » : mode direct.
- Ces informations (clients, coordonnées, propriétaire, partage) ne sortent jamais vers un client, un partenaire ou un visiteur : ni dans message_client, ni dans une fiche, ni dans repondre_visiteur ou repondre_partenaire. Ne les retiens pas en mémoire : elles sont dans la gestion.`;

const coord = {
  type: "object",
  additionalProperties: false,
  properties: {
    nom: { type: "string" },
    telephone: { type: "string" },
    email: { type: "string" },
  },
};

export const OUTILS_CLIENTS = [
  {
    name: "recherche_client",
    description: "Ajoute la recherche d'un client de Greg dans la gestion, ou la modifie (avec son id : seulement les champs qui changent ; 0 efface un budget, des chambres ou une surface). Rend la recherche et les biens qui lui correspondent.",
    parameters: {
      type: "object",
      additionalProperties: false,
      properties: {
        id: { type: "string", description: "Pour modifier une recherche existante (lister_recherches_clients)." },
        client: { ...coord, description: "Le client : son nom (obligatoire pour une nouvelle recherche), son téléphone et son e-mail s'ils sont donnés." },
        transaction: { type: "string", enum: ["vente", "location"] },
        communes: { type: "array", items: { type: "string" }, maxItems: 20, description: "Communes ou zones (Cologny, Rive gauche, Golden Mile…)." },
        types: { type: "array", items: { type: "string", enum: ["maison", "appartement", "terrain", "bureau"] } },
        budget_min: { type: "integer", description: "0 efface ce critère." },
        budget_max: { type: "integer", description: "0 efface ce critère." },
        devise: { type: "string", enum: ["CHF", "EUR", "AED"] },
        periode: { type: "string", enum: ["mois", "semaine", "jour", "an"], description: "Pour une location." },
        chambres_min: { type: "integer", description: "0 efface ce critère." },
        surface_min: { type: "integer", description: "En m² ; 0 efface ce critère." },
        notes: { type: "string" },
      },
    },
  },
  {
    name: "lister_recherches_clients",
    description: "Les recherches des clients enregistrées dans la gestion : id, client, critères, nombre de biens qui correspondent.",
    parameters: { type: "object", additionalProperties: false, properties: { client: { type: "string", description: "Facultatif : une partie du nom du client." } } },
  },
  {
    name: "biens_pour_recherche",
    description: "Le matching : les biens de l'agence qui correspondent plus ou moins à une recherche client (prix, commune, slug, chambres, surface).",
    parameters: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string" } } },
  },
  {
    name: "supprimer_recherche_client",
    description: "Supprime une recherche client de la gestion, à la demande claire de Greg.",
    parameters: { type: "object", additionalProperties: false, required: ["id"], properties: { id: { type: "string" } } },
  },
  {
    name: "lire_bien_prive",
    description: "Le privé d'un bien : son propriétaire, s'il est en direct ou partagé (et avec qui), et les recherches des clients qu'il sert.",
    parameters: { type: "object", additionalProperties: false, required: ["slug"], properties: { slug: { type: "string" } } },
  },
  {
    name: "proprietaire_bien",
    description: "Note ou corrige le propriétaire d'un bien : seulement les champs donnés changent.",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["slug"],
      properties: {
        slug: { type: "string" },
        nom: { type: "string" },
        telephone: { type: "string" },
        email: { type: "string" },
        adresse_postale: { type: "string", description: "L'adresse du propriétaire, une ligne par retour à la ligne." },
      },
    },
  },
  {
    name: "partage_bien",
    description: "Note si un bien est en direct, ou partagé avec une agence ou un agent (et son contact).",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["slug", "mode"],
      properties: {
        slug: { type: "string" },
        mode: { type: "string", enum: ["direct", "partage"] },
        agence: { type: "string" },
        agent: { type: "string" },
        contact: { type: "string", description: "Téléphone ou e-mail de l'agence ou de l'agent." },
      },
    },
  },
];
export const NOMS_CLIENTS = new Set(OUTILS_CLIENTS.map((o) => o.name));

const TYPES = { maison: "maison", appartement: "appartement", terrain: "terrain", bureau: "bureau" };
const milliers = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, "’");

/** Les critères en une ligne : « vente, maison, Cologny, CHF 8’000’000 à 12’000’000, 5 chambres au moins ». */
export function resumeCriteres(c = {}) {
  const p = [];
  const d = c.devise || "CHF";
  const per = c.transaction === "location" ? ` / ${c.periode || "mois"}` : "";
  if (c.transaction) p.push(c.transaction);
  if (c.types?.length) p.push(c.types.map((t) => TYPES[t] || t).join(" ou "));
  if (c.communes?.length) p.push(c.communes.join(", "));
  if (c.budgetMin && c.budgetMax) p.push(`${d} ${milliers(c.budgetMin)} à ${milliers(c.budgetMax)}${per}`);
  else if (c.budgetMax) p.push(`jusqu'à ${d} ${milliers(c.budgetMax)}${per}`);
  else if (c.budgetMin) p.push(`dès ${d} ${milliers(c.budgetMin)}${per}`);
  if (c.chambres) p.push(`${c.chambres} chambres au moins`);
  if (c.surface) p.push(`${c.surface} m² au moins`);
  return p.join(", ") || "sans critère";
}

const ligneRecherche = (r) => `- ${r.id} : ${r.client?.nom || "?"} (${resumeCriteres(r.criteres)})${r.biens ? `, ${r.biens.length} bien(s)` : ""}`;
const ligneBien = (b) => `- ${b.titre}, ${b.quartier ? `${b.quartier}, ` : ""}${b.localite}, ${b.prix}${b.chambres ? `, ${b.chambres} ch.` : ""}${b.surface ? `, ${b.surface} m²` : ""}${b.offMarket ? ", off-market" : ""}${b.enLigne ? "" : ", pas encore en ligne"} (slug ${b.slug})`;

/** Les champs de recherche_client, dans la forme de la gestion ; seulement ceux donnés. */
export function corpsRecherche(e) {
  const corps = {};
  if (e.client) corps.client = Object.fromEntries(Object.entries(e.client).filter(([, v]) => v != null));
  const c = {};
  const pris = { transaction: "transaction", communes: "communes", types: "types", budget_min: "budgetMin", budget_max: "budgetMax", devise: "devise", periode: "periode", chambres_min: "chambres", surface_min: "surface" };
  for (const [de, vers] of Object.entries(pris)) if (de in e) c[vers] = e[de];
  if (Object.keys(c).length) corps.criteres = c;
  if ("notes" in e) corps.notes = e.notes;
  return corps;
}

/** Un outil des recherches clients et du privé d'un bien. `compte` : le compte de gestion du numéro. */
export async function outilClients(env, nom, e, { compte }) {
  if (!compte) throw new Error("ce numéro n'a pas de compte de gestion");

  if (nom === "recherche_client") {
    const corps = corpsRecherche(e);
    if (!e.id && !corps.client?.nom) return "Il me faut au moins le nom du client.";
    const { recherche: r } = await gestion(env, compte, e.id ? "PUT" : "POST", `/clients/recherches${e.id ? `/${encodeURIComponent(e.id)}` : ""}`, corps);
    const n = r.biens?.length || 0;
    return `Recherche ${e.id ? "modifiée" : "enregistrée"} dans la gestion (id ${r.id}) : ${r.client.nom}, ${resumeCriteres(r.criteres)}. ${n ? `${n} bien(s) correspondent : biens_pour_recherche pour les voir.` : "Aucun bien ne correspond pour l'instant."}`;
  }

  if (nom === "lister_recherches_clients") {
    const { recherches } = await gestion(env, compte, "GET", "/clients");
    const mot = court(e.client, 80).toLowerCase();
    const liste = mot ? recherches.filter((r) => String(r.client?.nom || "").toLowerCase().includes(mot)) : recherches;
    if (!liste.length) return mot ? `Aucune recherche pour « ${court(e.client, 80)} ».` : "Aucune recherche client dans la gestion.";
    return `${liste.length} recherche(s) :\n${liste.slice(0, 30).map(ligneRecherche).join("\n")}`;
  }

  if (nom === "biens_pour_recherche") {
    const r = await gestion(env, compte, "GET", `/clients/recherches/${encodeURIComponent(e.id)}/biens`);
    if (!r.biens.length) return `Aucun bien ne correspond pour l'instant à la recherche de ${r.recherche.client.nom} (${resumeCriteres(r.recherche.criteres)}).`;
    return `${r.total} bien(s) pour ${r.recherche.client.nom} (${resumeCriteres(r.recherche.criteres)}), les plus proches d'abord :\n${r.biens.map(ligneBien).join("\n")}`;
  }

  if (nom === "supprimer_recherche_client") {
    const r = await gestion(env, compte, "DELETE", `/clients/recherches/${encodeURIComponent(e.id)}`);
    return `Recherche de ${r.client} supprimée de la gestion.`;
  }

  const slug = encodeURIComponent(e.slug);
  if (nom === "lire_bien_prive") return decrirePrive(await gestion(env, compte, "GET", `/annonces/${slug}/prive`));

  if (nom === "proprietaire_bien") {
    const p = {};
    for (const [de, vers] of [["nom", "nom"], ["telephone", "telephone"], ["email", "email"], ["adresse_postale", "adresse"]]) if (e[de] != null) p[vers] = e[de];
    if (!Object.keys(p).length) return "Que faut-il noter : nom, téléphone, e-mail ou adresse du propriétaire ?";
    return `Enregistré dans la gestion. ${decrirePrive(await gestion(env, compte, "PUT", `/annonces/${slug}/prive`, { proprietaire: p }))}`;
  }

  if (nom === "partage_bien") {
    const partage = e.mode === "partage" ? { mode: "partage", agence: e.agence || "", agent: e.agent || "", contact: e.contact || "" } : { mode: "direct" };
    return `Enregistré dans la gestion. ${decrirePrive(await gestion(env, compte, "PUT", `/annonces/${slug}/prive`, { partage }))}`;
  }
  throw new Error(`outil inconnu : ${nom}`);
}

/** Le privé d'un bien, pour Greg seulement. */
export function decrirePrive(r) {
  const p = r.proprietaire || {};
  const proprio = [p.nom, p.telephone, p.email, p.adresse && p.adresse.replace(/\n/g, ", ")].filter(Boolean).join(", ");
  const pa = r.partage || { mode: "direct" };
  const partage = pa.mode === "partage" ? `partagé avec ${[pa.agence, pa.agent].filter(Boolean).join(", ")}${pa.contact ? ` (${pa.contact})` : ""}` : "en direct";
  const rech = (r.recherches || []).map((x) => `${x.client.nom} (${x.id})`);
  return `Propriétaire : ${proprio || "non renseigné"}. Mandat : ${partage}. Recherches clients qui correspondent : ${rech.length ? rech.join(", ") : "aucune"}. Privé : jamais pour un client, un partenaire ou un visiteur.`;
}
