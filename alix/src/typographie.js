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
