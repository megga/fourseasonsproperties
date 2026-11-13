// Le carnet du marché, côté Greg et Julien (carnet.js) : noter, analyser,
// lister, retirer. Le carnet est celui de l'agence : un par compte de gestion.
import { getAgentByName } from "agents";

import { DEVISES, FAMILLES, NATURES, analyse, ligneReleve, memeLieu, releve } from "./carnet.js";
import { gestion } from "./gestion.js";

export const carnetDe = (env, compte) => getAgentByName(env.MARCHE, `carnet:${compte}`);

export const CONSIGNES_CARNET = `

# Le marché : ton carnet des prix au m²
Tu tiens pour l'agence un carnet des prix au m², partagé entre Greg et Julien. Chaque chiffre y garde sa source, et tu la dis toujours.
- noter_marche, dès que Greg donne un chiffre du marché, même en passant : une vente réalisée (nature vente : le prix et la surface habitable, ou le prix au m², et la date s'il la dit), son avis (nature avis : « à Cologny, les villas se vendent entre 25 et 30 000 le m² », en fourchette), ou le prix d'une annonce qu'il a vue (nature annonce). Avec ses mots dans texte. Puis confirme en une ligne : « Noté : Cologny, villas, de CHF 25’000 à CHF 30’000 le m², selon vous, le 13.11.2026. »
- Les annonces que tu lis sur les portails (lire_annonce_marche, la recherche avancée, le suivi d'une zone) entrent d'elles-mêmes dans le carnet quand elles disent clairement leur prix et leur surface habitable ; le résultat de l'outil te le dit. Ne les note pas toi-même. Quand Greg demande d'aller vérifier le marché d'un lieu, fais une recherche avancée, puis analyser_marche.
- analyser_marche, avant toute réponse sur les prix d'un lieu (« combien au m² à Vandœuvres ? », « le marché à Marbella Golden Mile ? », « la villa Olie est-elle au prix ? »). Rends ses chiffres tels quels, avec leurs sources et leur période ; ne calcule jamais toi-même une moyenne ou un prix au m². Un prix demandé n'est jamais un prix de vente : dis-le. Trop peu de relevés : dis-le, et propose d'aller chercher sur les portails (chercher_marche en mode avancé), puis de noter ce que tu lis. Pour comparer un de nos biens, situe son prix au m² dans la fourchette, et dis sur combien de relevés tu t'appuies.
- releves_marche pour montrer ce qui est noté, retirer_releve pour en retirer un.
- Ces chiffres sont pour Greg et Julien seulement : jamais pour un visiteur, un vendeur ou un partenaire, et jamais une estimation d'un bien à leur place.`;

const lieuEtType = {
  lieu: { type: "string", description: "La commune (ou la ville)." },
  quartier: { type: "string", description: "Le quartier, s'il est dit (Marbella, Dubaï)." },
  type: { type: "string", description: "maison (villa, maison), appartement (attique, duplex…), terrain, ou autre." },
};

export const OUTILS_CARNET = [
  {
    name: "noter_marche",
    description: "Note un prix du marché dans le carnet de l'agence : une vente réalisée, un avis de Greg, ou une annonce (prix demandé).",
    parameters: {
      type: "object",
      additionalProperties: false,
      required: ["nature", "lieu", "type", "devise"],
      properties: {
        nature: { type: "string", enum: NATURES },
        ...lieuEtType,
        devise: { type: "string", enum: DEVISES },
        prix: { type: "number", description: "Le prix total, s'il est donné." },
        surface: { type: "number", description: "La surface habitable en m² (jamais le terrain)." },
        prix_m2: { type: "number", description: "Le prix au m², s'il est donné tel quel." },
        prix_m2_bas: { type: "number", description: "Le bas de la fourchette au m², pour un avis." },
        prix_m2_haut: { type: "number", description: "Le haut de la fourchette au m², pour un avis." },
        date: { type: "string", description: "AAAA-MM ou AAAA-MM-JJ, si la date de la vente est dite." },
        lien: { type: "string", description: "Le lien de l'annonce." },
        texte: { type: "string", description: "Ce que Greg a dit, avec ses mots." },
      },
    },
  },
  {
    name: "analyser_marche",
    description: "Les prix au m² d'un lieu, calculés à partir du carnet et de nos biens en ligne, par source. À rendre tel quel.",
    parameters: { type: "object", additionalProperties: false, required: ["lieu"], properties: lieuEtType },
  },
  {
    name: "releves_marche",
    description: "Ce qui est noté dans le carnet du marché, pour un lieu ou les plus récents.",
    parameters: { type: "object", additionalProperties: false, properties: { lieu: { type: "string" } } },
  },
  {
    name: "retirer_releve",
    description: "Retire un relevé du carnet, par son numéro.",
    parameters: { type: "object", additionalProperties: false, required: ["numero"], properties: { numero: { type: "integer" } } },
  },
];
export const NOMS_CARNET = new Set(OUTILS_CARNET.map((o) => o.name));

const montantCourt = (n, d) => `${d} ${Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, "’")}`;

/** Un outil du carnet, dans la conversation de Greg ou de Julien. */
export async function outilCarnet(env, nom, e, { compte, numero }) {
  if (!env.MARCHE) throw new Error("le carnet du marché n'est pas configuré");
  const carnet = await carnetDe(env, compte);
  if (nom === "noter_marche") {
    const r = releve(e);
    const { id, nouveau } = await carnet.noter(r, numero);
    const m2 = r.bas && r.haut ? `de ${montantCourt(r.bas, r.devise)} à ${montantCourt(r.haut, r.devise)}` : montantCourt(r.prix_m2, r.devise);
    return `${nouveau ? "Noté" : "Mis à jour"} (relevé ${id}) : ${r.lieu}${r.quartier ? `, ${r.quartier}` : ""}, ${r.famille}, ${m2} le m², ${r.nature === "vente" ? "vente réalisée" : r.nature === "avis" ? "avis de Greg" : "prix demandé d'une annonce"}. Confirme en une ligne.`;
  }
  if (nom === "analyser_marche") {
    const [releves, resume] = await Promise.all([carnet.releves(), gestion(env, compte, "GET", "/resume").catch(() => ({ annonces: [] }))]);
    return analyse(e, releves, resume.annonces);
  }
  if (nom === "releves_marche") {
    const tous = await carnet.releves();
    const choisis = e.lieu ? tous.filter((r) => memeLieu(r.lieu, e.lieu)) : tous;
    return choisis.length ? choisis.slice(0, 30).map(ligneReleve).join("\n") : "Rien de noté pour l'instant.";
  }
  if (nom === "retirer_releve") {
    const r = await carnet.retirer(e.numero);
    if (!r) throw new Error(`pas de relevé ${e.numero}`);
    return `Relevé retiré : ${ligneReleve(r)}.`;
  }
  throw new Error(`outil inconnu : ${nom}`);
}

export { FAMILLES };
