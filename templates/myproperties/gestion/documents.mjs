// Retirer un PDF d'une annonce (nouvelle gestion, 19.11.2026) : l'ajout existait, pas le retrait.
//
//   DELETE /api/gestion/annonces/<slug>/documents   {numero} (1 = le premier)
//
// Comme une photo ou une vidéo retirée, le fichier sort de l'annonce, de sa traduction (en.documents) et de
// config/myproperties-photos-r2.txt, mais reste dans R2 : annuler le commit rétablit tout.
//
// Importé par gestion/actions.mjs, jamais servi.

import { CHEMIN_DONNEES, CHEMIN_R2, modifierDepot, versJson } from "./depot.mjs";
import { listeR2, trouverAnnonce } from "./annonces.mjs";
import { annoncePublique, auteurDe, json, peutModifier, provenance } from "./serveur.mjs";

/** Retire le document n (1 = le premier), en place. Rend son fichier, ou null. */
export function retirerDocument(annonce, numero) {
  const docs = annonce.documents || [];
  const i = Number(numero) - 1;
  if (!Number.isInteger(i) || i < 0 || i >= docs.length) return null;
  const [[fichier]] = docs.splice(i, 1);
  if (Array.isArray(annonce.en?.documents)) annonce.en.documents.splice(i, 1);
  return fichier;
}

export async function retirerDocumentRoute(request, slug, config, session, github) {
  const corps = await request.json().catch(() => null);
  if (!corps || typeof corps !== "object") return json({ erreur: "Requête illisible." }, 400);
  let annonce;
  const r = await modifierDepot(config, github, {
    fichiers: [CHEMIN_DONNEES, CHEMIN_R2],
    modifier: (textes) => {
      const donnees = JSON.parse(textes[CHEMIN_DONNEES]);
      ({ annonce } = trouverAnnonce(donnees, slug));
      if (!annonce) return { statut: 404, erreur: "Annonce introuvable." };
      if (!peutModifier(session, annonce)) return { statut: 403, erreur: "Cette annonce n'est pas la vôtre." };
      const fichier = retirerDocument(annonce, corps.numero);
      if (!fichier) return { statut: 400, erreur: "Pas de PDF à ce numéro." };
      // Un même PDF partagé par une autre annonce reste dans la liste R2.
      const employe = [...donnees.annonces, ...(donnees.masquees || [])].some((a) => (a.documents || []).some(([f]) => f === fichier));
      return {
        auteur: auteurDe(donnees, session),
        fichiers: { [CHEMIN_DONNEES]: versJson(donnees), ...(employe ? {} : { [CHEMIN_R2]: listeR2(textes[CHEMIN_R2], [], [`documents/${fichier}`]) }) },
        message: `PDF retiré de l'annonce ${slug} ${provenance(session)}`,
      };
    },
  });
  if (r.erreur) return json({ erreur: r.erreur }, r.statut);
  return json({ sha: r.sha, annonce: annoncePublique(annonce) });
}
