// Les garde-fous d'un texte d'annonce ou de fiche, avant qu'il parte sur le
// site ou dans un PDF. Le 12.11.2026, une annonce est partie en ligne sous le
// titre « Annières, Greg, Julien » : DeepSeek, sans titre dicté, avait
// assemblé ce qu'il avait sous la main. Un texte qui nomme quelqu'un de
// l'équipe, qui n'est qu'une liste de mots ou qui parle à Alix est refusé :
// l'outil rend l'erreur, et Alix réécrit ou demande.

const EQUIPE = /\b(greg|gr[ée]gory|lyonnet|julien|alix)\b/i;
const A_ALIX = /\b(pdf|whatsapp|fiche|brouillon|annonce test|à corriger|todo)\b/i;

const plat = (t) => String(t ?? "").replace(/\s+/g, " ").trim();

/** Les fautes des textes donnés ({titre, titre_en, accroche, accroche_en, description, description_en}) ; [] s'il n'y en a pas. */
export function fautesTextes(t = {}) {
  const fautes = [];
  for (const [champ, nom] of [["titre", "Le titre"], ["titre_en", "Le titre anglais"], ["accroche", "L'accroche"], ["accroche_en", "L'accroche anglaise"], ["description", "La description"], ["description_en", "La description anglaise"]]) {
    const v = plat(t[champ]);
    if (!v) continue;
    const nomme = EQUIPE.exec(v);
    if (nomme) fautes.push(`${nom} nomme « ${nomme[1]} » : jamais le nom de quelqu'un de l'équipe dans un texte d'annonce.`);
    if (champ.startsWith("titre") || champ.startsWith("accroche")) {
      const parle = A_ALIX.exec(v);
      if (parle) fautes.push(`${nom} parle de « ${parle[1]} » : c'est une consigne, pas un texte d'annonce.`);
    }
    if (champ.startsWith("titre")) {
      if (v.length < 12) fautes.push(`${nom} est trop court (« ${v} ») : il doit dire le bien, comme « Villa contemporaine avec vue sur le lac ».`);
      if ((v.match(/,/g) || []).length >= 2) fautes.push(`${nom} est une liste de mots (« ${v} ») : il doit dire le bien en une phrase.`);
    }
  }
  return fautes;
}

/** Une erreur si les textes ont des fautes ; rien sinon. */
export function verifierTextes(t) {
  const fautes = fautesTextes(t);
  if (fautes.length) throw new Error(`${fautes.join(" ")} Réécris ces textes (ou demande à la personne), sans rien inventer.`);
}
