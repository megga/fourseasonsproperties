// Le message prêt à transférer : « envoie la villa de Cologny à un client ».
// Alix envoie au courtier, dans la conversation, un message à faire suivre
// tel quel (titre, adresse, chiffres clés, prix, lien de la fiche et, pour un
// bien privé, son mot de passe), puis la fiche PDF.
//
// Le mot de passe d'un bien privé est lu dans la gestion
// (GET /api/gestion/annonces/<slug>/acces), qui ne le donne qu'au courtier du
// bien ou à un admin ; jamais celui du site (Julien, 13.11.2026). Il ne passe
// que dans le message envoyé : DeepSeek ne le voit pas.
import { gestion, lienFiche, siteOuvert } from "./gestion.js";
import { envoyerTexte } from "./meta.js";
import { sansArtefacts } from "./typographie.js";

export const OUTIL_TRANSFERT = {
  name: "message_client",
  description: "Prépare l'envoi d'une annonce du site à un client : envoie dans la conversation un message à transférer tel quel (titre, adresse, chiffres clés, prix, lien, et le mot de passe si le bien est privé), puis sa fiche PDF.",
  parameters: {
    type: "object",
    additionalProperties: false,
    required: ["slug", "langue"],
    properties: {
      slug: { type: "string" },
      langue: { type: "string", enum: ["fr", "en"], description: "La langue du client ; français par défaut." },
      fiche: { type: "boolean", description: "Joindre la fiche PDF (oui par défaut)." },
      version: { type: "string", enum: ["marque", "anonyme"], description: "La fiche PDF : marque (logo et coordonnées, par défaut) ou anonyme." },
    },
  },
};

/** Le texte à transférer. */
export function texteClient(fiche, { lien, motDePasse, langue }) {
  const en = langue === "en";
  return sansArtefacts([
    fiche.titre,
    fiche.adresse,
    ...(fiche.chiffres || []).map((c) => `${c.libelle}${en ? ":" : " :"} ${c.valeur}`),
    fiche.prix,
    lien,
    motDePasse ? `${en ? "Password:" : "Mot de passe :"} ${motDePasse}` : "",
  ].filter(Boolean).join("\n"));
}

/** L'outil message_client. `fichePdf` : celui d'annonces.js. */
export async function messageClient(env, e, etat, fichePdf) {
  const langue = e.langue === "en" ? "en" : "fr";
  const slug = encodeURIComponent(e.slug);
  const { fiche } = await gestion(env, etat.compte, "GET", `/annonces/${slug}/fiche?langue=${langue}`);
  const acces = await gestion(env, etat.compte, "GET", `/annonces/${slug}/acces`);
  const lien = lienFiche(env, e.slug, langue);
  if (acces.prive && !acces.motDePasse) throw new Error("ce bien est verrouillé mais sans mot de passe enregistré : propose acces_annonce (changer)");
  await envoyerTexte(env, etat.numero, texteClient(fiche, { lien, motDePasse: acces.prive ? acces.motDePasse : null, langue }));
  const avecFiche = e.fiche !== false;
  if (avecFiche) await fichePdf(env, { slug: e.slug, langue, version: e.version || "marque" }, etat);
  return [
    `Message à transférer envoyé dans la conversation${avecFiche ? ", puis la fiche PDF" : ""}${acces.prive ? ", avec le mot de passe du bien" : ""}.`,
    "Dis-le en une phrase, sans répéter le message ni aucun mot de passe.",
    // Marbella et Dubaï sont publics : leur lien s'ouvre sans mot de passe.
    acces.prive || siteOuvert(env, e.slug) ? "" : "Ajoute que le lien demande aussi le mot de passe du site, qu'il joint lui-même.",
  ].filter(Boolean).join(" ");
}
