// Ni point médian ni tiret long dans ce qu'Alix écrit (Julien, 12.11.2026 :
// « il faut plus jamais que tu fasses ces artefacts-là »). La consigne est
// dans CONSIGNES_ANNONCES ; ceci la garantit, sur les messages envoyés à
// WhatsApp comme sur les textes enregistrés sur le site.
//
// Mêmes règles que pour le nettoyage des annonces, sans changer un mot :
//   deux tirets encadrant un aparté   → des parenthèses ;
//   un tiret entre deux nombres        → un trait d'union (17:00-20:00) ;
//   un tiret seul, un point médian     → une virgule.

const PLAGE = /(\d)\s?[—–]\s?(\d)/g;
const PAIRE = /\s?[—–]\s?([^—–.!?;\n]{1,220}?)\s?[—–](\s?)/g;
const SEUL = /[ \t]?[—–][ \t]?/g;
const POINT = /[ \t]?·[ \t]?/g;

// Il s'appelle Greg, jamais d'un nom de famille (Julien, 14.11.2026 : « elle dit
// encore Lyonnet »). Les consignes le disent, mais les anciennes conversations
// et les données de la gestion portent « Grégory Lyonnet » : ceci le garantit, sur
// tout ce qu'Alix écrit ou dit. « M. Lyonnet », « Greg Lyonnet » : Greg.
const NOM_DE_FAMILLE = /(?:\b(?:Gr[ée]gory|Gregory|Greg|M\.|Monsieur|Mr\.?)\s+)?\bLyonnet\b/gi;

/** Greg, jamais son nom de famille : pour ce qu'Alix dit en son nom, pas la signature d'un courriel qu'il enverra lui-même. */
export const sansNomDeFamille = (texte) => (typeof texte === "string" ? texte.replace(NOM_DE_FAMILLE, "Greg") : texte);

/** Chaque chaîne d'un message, à toute profondeur : texte, variables d'un modèle, légende, liste, carrousel. */
export function sansNomDeFamilleProfond(valeur) {
  if (typeof valeur === "string") return sansNomDeFamille(valeur);
  if (Array.isArray(valeur)) return valeur.map(sansNomDeFamilleProfond);
  if (valeur && typeof valeur === "object") return Object.fromEntries(Object.entries(valeur).map(([k, v]) => [k, sansNomDeFamilleProfond(v)]));
  return valeur;
}

export function sansArtefacts(texte) {
  if (typeof texte !== "string" || !/[—–·]/.test(texte)) return texte;
  return texte
    .replace(PLAGE, "$1-$2")
    .replace(PAIRE, (_, apart, espace) => ` (${apart.trim()})${espace}`)
    .replace(/ \)([,.])/g, ")$1")
    .replace(/\)(?=[\p{L}\p{N}])/gu, ") ")
    .replace(/^[—–][ \t]?/gm, "")
    .replace(SEUL, ", ")
    .replace(POINT, ", ")
    .replace(/, ,|,,/g, ",");
}

// Les arguments d'un outil : chaque chaîne, à toute profondeur.
export function sansArtefactsProfond(valeur) {
  if (typeof valeur === "string") return sansArtefacts(valeur);
  if (Array.isArray(valeur)) return valeur.map(sansArtefactsProfond);
  if (valeur && typeof valeur === "object") {
    return Object.fromEntries(Object.entries(valeur).map(([k, v]) => [k, sansArtefactsProfond(v)]));
  }
  return valeur;
}

// La mise en forme de WhatsApp (Julien, 12.11.2026 : « bien présenté, bien
// harmonisé ») : le gras s'y écrit avec une seule étoile ; un « **gras** » ou
// un titre « # » s'afficheraient tels quels. Les blocs gardent une seule ligne vide.
export function pourWhatsApp(texte) {
  if (typeof texte !== "string") return texte;
  return sansNomDeFamille(texte)
    .replace(/\*\*(\S(?:[^*\n]*\S)?)\*\*/g, "*$1*")
    .replace(/__(\S(?:[^_\n]*\S)?)__/g, "_$1_")
    .replace(/^#{1,6}[ \t]+(.+?)[ \t]*$/gm, "*$1*")
    .replace(/^[ \t]*[•*][ \t]+/gm, "- ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
