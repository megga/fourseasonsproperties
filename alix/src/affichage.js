// La règle d'affichage de tout texte qu'Alix écrit (Julien, 14.11.2026 : « une
// règle stricte pour les demandes de correspondance, l'affichage doit toujours
// être parfait », pour Greg, les visiteurs, les partenaires et les prestataires).
// Les trois jeux de consignes (Greg, visiteurs, partenaires) la reprennent
// mot pour mot ; les messages qu'Alix compose elle-même (la fiche d'un visiteur,
// la demande d'un partenaire) la suivent par construction (blocs de bloc()).

export const REGLE_AFFICHAGE = `- Affichage, règle stricte, jamais d'exception : une idée par bloc, deux phrases au plus, une ligne vide entre deux blocs (jamais deux). Un bloc qui présente quelque chose commence par un titre court en gras (une seule étoile de chaque côté, *Recherche*). Une liste a une phrase d'introduction, puis un bloc par bien, toujours construit de la même façon : *la référence ou le titre* en gras ; à la ligne le type, la commune, les chambres, la surface ; à la ligne le prix ; à la ligne le lien, seul, sans parenthèses ni ponctuation après. Jamais deux biens dans le même bloc. Les montants s'écrivent CHF 4’200’000 (ou EUR, AED), les surfaces 400 m². Pas de tableau, pas de « | », pas de titre avec « # », pas de majuscules criardes, pas de point médian ni de tiret long, au plus un émoji. Termine par une seule question ou une seule suite. Relis avant d'envoyer : chaque phrase est complète, sans faute, et chaque bloc se lit seul.`;

/** Un bloc : son titre en gras, puis ses lignes (vides ignorées) ; "" s'il n'y a rien à montrer. */
export function bloc(titre, lignes) {
  const l = (Array.isArray(lignes) ? lignes : [lignes]).map((x) => String(x ?? "").trim()).filter(Boolean);
  return l.length ? [`*${titre}*`, ...l].join("\n") : "";
}

/** Des blocs séparés par une seule ligne vide. */
export const blocs = (...b) => b.filter(Boolean).join("\n\n");

/** La première lettre en majuscule, la phrase finie par un point. */
export function phrase(texte) {
  const t = String(texte ?? "").trim();
  if (!t) return "";
  const m = t.charAt(0).toUpperCase() + t.slice(1);
  return /[.!?…»]$/.test(m) ? m : `${m}.`;
}
