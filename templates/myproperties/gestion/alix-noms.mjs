// Le nom d'un bien dans une phrase d'Alix (note « textes » de la maquette, validée par Julien le 18.12.2026) : le type
// du bien et sa commune, avec l'article (« la villa de Cologny ») ; quand un autre bien a le même type dans la même
// commune, son titre entre guillemets en plus (« la villa de Cologny « Demeure de prestige avec vue sur le lac » »).

// Le genre de chaque type de CATEGORIES (annonces.mjs) ; un type inconnu se dit « le bien ».
const FEMININS = new Set(["Villa", "Maison", "Maison individuelle", "Maison de ville", "Propriété de campagne"]);
const MASCULINS = new Set(["Château", "Chalet", "Appartement", "Appartement terrasse", "Duplex", "Studio", "Attique", "Duplex en attique",
  "Immeuble", "Terrain", "Bureau"]);
const VOYELLE = /^[aeiouyhàâäéèêëîïôöûüœ]/i;

/** {groupe, feminin} : « la villa de Cologny », « l’appartement d’Anières », « le bien ». Ne lève pas. */
export function nomDuBien({ categorie, commune, titre, homonyme } = {}) {
  const type = String(categorie || "");
  const feminin = FEMININS.has(type);
  if (!feminin && !MASCULINS.has(type)) return { groupe: "le bien", feminin: false, article: "le" };
  const nom = type.toLowerCase();
  const article = VOYELLE.test(nom) ? "l’" : feminin ? "la " : "le ";
  const lieu = String(commune || "").trim();
  let groupe = article + nom + (lieu ? (VOYELLE.test(lieu) ? " d’" : " de ") + lieu : "");
  if (homonyme && titre) groupe += ` « ${titre} »`;
  return { groupe, feminin, article: article.trim() };
}

/** « de la villa… », « du château… », « de l’appartement… ». */
export function deNom(n) {
  return n.groupe.startsWith("le ") ? "du " + n.groupe.slice(3) : "de " + n.groupe;
}

export const majuscule = (t) => t.charAt(0).toUpperCase() + t.slice(1);
