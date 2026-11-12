// Ce qu'Alix lit d'un tour de messages, et l'heure de Genève.
import { decrireMedia } from "./annonces.js";
import { lireReponseFormulaire, texteFormulaire } from "./formulaire.js";

const FUSEAU = "Europe/Zurich";

/** « mercredi 12 novembre 2026, 9 h 05 », à Genève. */
export function dateLongue(date) {
  const p = new Intl.DateTimeFormat("fr-CH", { timeZone: FUSEAU, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "numeric", minute: "2-digit", hourCycle: "h23" }).formatToParts(date);
  const v = (t) => p.find((x) => x.type === t)?.value;
  return `${v("weekday")} ${v("day")} ${v("month")} ${v("year")}, ${Number(v("hour"))} h ${v("minute")}`;
}


/** Le message de la personne tel qu'Alix le lit : texte, vocal transcrit, médias numérotés. */
export function composerMessage(attente, medias) {
  return attente
    .map((a) => {
      const lignes = [];
      if (a.transcrit) lignes.push(`[Message vocal, transcrit automatiquement :] ${a.texte}`);
      else if (a.texte) lignes.push(a.texte);
      const formulaire = a.formulaire ? lireReponseFormulaire(a.formulaire) : null;
      if (formulaire) lignes.push(texteFormulaire(formulaire));
      if (a.media) {
        const media = { ...a.media, n: medias.length + 1 };
        medias.push(media);
        lignes.push(decrireMedia(media));
      } else if (a.vocal && !a.transcrit) lignes.push("[Un message vocal, qui n'a pas pu être transcrit.]");
      else if (a.joint) lignes.push(`[La personne a envoyé ${a.joint}, que tu ne peux pas ouvrir.]`);
      return lignes.join("\n");
    })
    .filter(Boolean)
    .join("\n");
}

/** Le jour à Genève, pour compter les messages d'une journée. */
export const jour = (date) => new Intl.DateTimeFormat("fr-CA", { timeZone: FUSEAU }).format(date);
