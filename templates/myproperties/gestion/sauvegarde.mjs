// Les deux tâches de la base des annonces (D1), que lance le Worker des tâches (workers/taches/index.mjs).
//
// sauvegarder : chaque nuit, les fichiers que D1 tient (CHEMINS_D1 de depot.mjs) et le taux, s'il est rangé, dans R2
// sous sauvegardes/annonces/AAAA-MM-JJ.json (la date de Genève), en {chemin: texte}. C'est la forme que prend
// chargerD1(db, textes, sites) (annonces-d1.mjs) : une sauvegarde se recharge telle quelle. Les sauvegardes de plus
// de 90 jours, lus sur la date de la clé, s'effacent. Sur une base neuve, sans import, elle range ce qui existe.
//
// relireTaux : chaque jour ouvré, le taux du jour de la BCE, rangé dans documents sous « taux » sous la forme que le
// site lit, celle de config/myproperties-taux.json ({date, EUR, AED}, en francs pour une unité). La conversion est
// celle de lire_bce (scripts/myproperties_devises.py), la référence ; le fichier du dépôt n'est qu'un taux de secours.
// Un taux nouveau avance etat.version : chaque page des sites se refait à la requête suivante. Un échec (la BCE
// injoignable, un statut en erreur, un XML illisible) n'écrit rien : l'ancien taux reste.
//
// La sauvegarde contient en clair ce que la gestion ne montre pas (les clés des mandats confidentiels) : elle va dans
// l'espace des photos, que le site ne sert jamais sous une clé qui contient « / », et qui ne doit pas être public.
//
// Aucune dépendance : ce module tourne dans le Worker comme dans les scripts Node.

import { preparer, lireD1, ecrireD1 } from "./annonces-d1.mjs";
import { CHEMIN_DONNEES, CHEMINS_D1 } from "./depot.mjs";
import { AED_PAR_USD, lireBce } from "../rendu/devises.mjs";

/** Le XML du jour de la Banque centrale européenne (public, sans clé). */
export const BCE = "https://www.ecb.europa.eu/stats/eurofxref/eurofxref-daily.xml";
/** Le dossier des sauvegardes dans R2. */
export const DOSSIER = "sauvegardes/annonces/";
/** Combien de jours une sauvegarde se garde. */
export const JOURS = 90;

const FUSEAU = "Europe/Zurich"; // Genève (Europe/Geneva n'existe pas)
const TAUX = "taux";
const RESTE = "objets:reste"; // le reste du fichier des annonces (annonces-d1.mjs) : là quand il a été chargé
const CLE = /^sauvegardes\/annonces\/(\d{4}-\d{2}-\d{2})\.json$/;

/** La date (AAAA-MM-JJ) et l'heure à Genève d'un instant. */
export function aGeneve(quand) {
  const parties = Object.fromEntries(new Intl.DateTimeFormat("en-GB", {
    timeZone: FUSEAU, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23",
  }).formatToParts(quand).map((p) => [p.type, p.value]));
  return { date: `${parties.year}-${parties.month}-${parties.day}`, heure: Number(parties.hour) };
}

/** La date (AAAA-MM-JJ) `jours` jours avant une date donnée. */
function joursAvant(date, jours) {
  const [a, m, j] = date.split("-").map(Number);
  return new Date(Date.UTC(a, m - 1, j) - jours * 86_400_000).toISOString().slice(0, 10);
}

/**
 * Écrit dans R2 tous les textes que D1 tient, en {chemin: texte}, sous sauvegardes/annonces/<date de Genève>.json, et
 * efface les sauvegardes de plus de 90 jours. Rend {cle, octets, effacees}.
 */
export async function sauvegarder(db, r2, quand) {
  // Ce qui existe : une base neuve n'a encore rien, et lireD1 lève sur un chemin absent.
  const presents = new Set((await db.prepare("SELECT chemin FROM documents").all()).results.map((l) => l.chemin));
  const chemins = CHEMINS_D1.filter((c) => presents.has(c === CHEMIN_DONNEES ? RESTE : c));
  if (presents.has(TAUX)) chemins.push(TAUX);
  const { textes } = await lireD1(db, chemins);
  const texte = JSON.stringify(Object.fromEntries(chemins.map((c) => [c, textes[c]])));

  const jour = aGeneve(quand).date;
  const cle = `${DOSSIER}${jour}.json`;
  await r2.put(cle, texte, { httpMetadata: { contentType: "application/json; charset=utf-8" } });

  // Au-delà de 90 jours (strictement), sur la date de la clé ; une autre clé du dossier n'est jamais touchée.
  const limite = joursAvant(jour, JOURS);
  let effacees = 0;
  let curseur;
  do {
    const page = await r2.list({ prefix: DOSSIER, ...(curseur ? { cursor: curseur } : {}) });
    for (const { key } of page.objects) {
      const date = CLE.exec(key)?.[1];
      if (date && date < limite) {
        await r2.delete(key);
        effacees++;
      }
    }
    curseur = page.truncated ? page.cursor : undefined;
  } while (curseur);

  return { cle, octets: new TextEncoder().encode(texte).length, effacees };
}

/**
 * Relit le taux du jour de la BCE et le range dans documents sous « taux », {date, EUR, AED}. Rend {ok} ; en cas
 * d'échec, rien n'est écrit et l'ancien taux reste. lire : fetch, ou sa doublure dans les tests.
 */
export async function relireTaux(db, lire = (...a) => fetch(...a)) {
  let taux;
  try {
    const reponse = await lire(BCE, { signal: AbortSignal.timeout(10_000) });
    if (!reponse.ok) throw new Error(`statut ${reponse.status}`);
    const { date, USD, CHF } = lireBce(await reponse.text());
    // round(eur_chf, 4) et round(eur_chf / (eur_usd * AED_PAR_USD), 5) de lire_bce ; les clés dans cet ordre.
    taux = { date, EUR: Math.round(CHF * 1e4) / 1e4, AED: Math.round((CHF / (USD * AED_PAR_USD)) * 1e5) / 1e5 };
  } catch (e) {
    console.error(`taux : la BCE n'a pas donné de taux lisible (${e?.message ?? e}), l'ancien reste`);
    return { ok: false };
  }
  // Une base neuve n'a pas encore etat.version, que ecrireD1 avance : sans effet la deuxième fois.
  await preparer(db);
  const range = await db.prepare("SELECT 1 FROM documents WHERE chemin = ?").bind(TAUX).first();
  const etat = await lireD1(db, range ? [TAUX] : []);
  // Un taux identique à celui rangé (un jour férié de la BCE) n'est pas écrit : la version n'avance pas.
  const r = await ecrireD1(db, { etat, fichiers: { [TAUX]: JSON.stringify(taux) }, message: "taux", auteur: null, sites: [], quand: Date.now() });
  if (!r.ok) console.error("taux : écriture refusée (conflit), l'ancien reste");
  return { ok: r.ok };
}
