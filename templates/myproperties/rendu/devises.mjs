// Le taux de change des sites en EUR et en AED, en JavaScript : la reprise de scripts/myproperties_devises.py.
//
// lireBce lit le XML du jour de la Banque centrale européenne (eurofxref-daily.xml) : les deux cours dont le site a
// besoin, CHF et USD pour un euro, et la date de publication. Le dirham n'y est pas : il est arrimé au dollar, d'où
// l'USD. Là où Python rend None (un XML illisible, un cours hors de 0,5 à 2), lireBce lève une erreur : celui qui
// relit le taux garde alors l'ancien.
//
// attributsTaux rend les attributs que la page pose sur <html> (attributs() de Python) depuis le taux sous la forme
// que gardent config/myproperties-taux.json et la référence : {date, EUR, AED}, en francs suisses pour une unité.
//
// Aucune dépendance : ce module tourne dans le worker comme dans les scripts Node.

import { propre, vrai } from "./fiche.mjs";

/** Les dirhams pour un dollar (arrimage depuis 1997). */
export const AED_PAR_USD = 3.6725;

/** {date, USD, CHF} : la date (AAAA-MM-JJ) et les cours d'un euro en dollars et en francs, depuis le XML de la BCE. */
export function lireBce(xml) {
  const texte = String(xml ?? "");
  const date = /time=['"](\d{4}-\d{2}-\d{2})['"]/.exec(texte);
  const chf = /currency=['"]CHF['"]\s+rate=['"]([\d.]+)['"]/.exec(texte);
  const usd = /currency=['"]USD['"]\s+rate=['"]([\d.]+)['"]/.exec(texte);
  if (!date) throw new Error("taux de la BCE : date introuvable");
  if (!chf) throw new Error("taux de la BCE : CHF introuvable");
  if (!usd) throw new Error("taux de la BCE : USD introuvable");
  const CHF = Number(chf[1]);
  const USD = Number(usd[1]);
  // float() de Python refuse « 1.2.3 » ou « . » : Number les rend NaN, refusés ici aussi.
  if (!(CHF > 0.5 && CHF < 2 && USD > 0.5 && USD < 2)) throw new Error("taux de la BCE : cours hors des bornes");
  return { date: date[1], USD, CHF };
}

/**
 * str(float) de Python : la forme la plus courte, en notation scientifique sous 1e-4 et dès 1e16, l'exposant sur
 * deux chiffres au moins. Un nombre entier s'écrit sans « .0 » (le JSON du taux l'écrit ainsi).
 */
export function flottant(n) {
  if (Number.isInteger(n) && Math.abs(n) < 1e16) return String(n);
  const a = Math.abs(n);
  if (a !== 0 && (a < 1e-4 || a >= 1e16)) {
    return n.toExponential().replace(/e([+-])(\d)$/, "e$10$2");
  }
  return String(n);
}

/**
 * Les attributs de <html> d'une page d'un site en EUR ou en AED ({nom: valeur}) ; {} pour un site en CHF ou un taux
 * qui ne porte pas la devise. taux : {date: "AAAA-MM-JJ", EUR, AED}.
 */
export function attributsTaux(devise, taux) {
  const t = taux && typeof taux === "object" ? taux : {};
  if (!["EUR", "AED"].includes(devise) || !vrai(propre(t, devise))) return {};
  // Python lève (KeyError, AttributeError, ValueError) sur une date absente ou qui n'a pas trois morceaux.
  const morceaux = typeof t.date === "string" ? t.date.split("-") : null;
  if (!morceaux || morceaux.length !== 3) throw new Error("taux : date absente ou illisible");
  const [a, m, j] = morceaux;
  return { "data-devise": devise, "data-taux-chf": flottant(t[devise]), "data-taux-date": `${j}.${m}.${a}` };
}
