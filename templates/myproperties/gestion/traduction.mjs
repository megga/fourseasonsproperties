// La traduction en anglais, faite par la gestion elle-même (Julien, 19.11.2026) : on écrit en français, l'anglais
// se fabrique à l'enregistrement. Plus de champ « anglais » à remplir à la main.
//
// Gemini (le même modèle que la rédactrice d'Alix), avec deux réglages sur le projet Pages myproperties-preview (la gestion ne tourne que là) :
//   GEMINI_API_KEY   la clé de l'API Gemini (secret)
//   GEMINI_MODELE    facultatif : gemini-3.6-flash par défaut
//
// La traduction automatique garde exactement la forme du français (mêmes paragraphes, intertitres et listes, dans le
// même ordre), pour suivre chaque passage. L'anglais écrit à la main peut avoir son propre découpage (Greg,
// 13.12.2026) : il compte alors comme un seul passage, et le site le pose tel quel (scripts/myproperties-anglais.py).
// Alix, qui rédige déjà l'anglais elle-même, passe ses textes dans `en` : ils ne sont jamais retraduits.
//
// La fiche bilingue (Greg, 10.12.2026) : Greg écrit aussi l'anglais à la main. Chaque passage anglais (titre, accroche,
// chaque bloc de la description) a son origine dans annonce.en.origine : « auto » (traduit ici) ou « main » (écrit par
// Greg ou Alix). Absente, tout est « auto ». Quand le français change, l'« auto » se retraduit ; le « main » est gardé
// et entre dans annonce.en.revoir, que la gestion signale. Une annonce peut aussi naître en anglais (langueOrigine
// "en") : le français se traduit alors de l'anglais.

import { MARQUES, listesJointes, tableChassis } from "./fiche.mjs";

const DELAI = 40_000;
const ESSAIS = 2;

const CONSIGNES_FR_EN = `Tu traduis du français à l'anglais les textes d'une annonce immobilière de prestige (Genève, Dubaï, Marbella) pour le site de Four Seasons Properties.

- Traduis fidèlement, avec le ton sobre et élégant d'une agence de luxe, sans rien ajouter ni retrancher : aucun fait, chiffre, nom ou adjectif en plus.
- Garde exactement la forme : mêmes champs, mêmes paragraphes, mêmes intertitres, mêmes éléments de liste, dans le même ordre.
- Une description est une liste de blocs : une chaîne (un paragraphe), ["titre", texte] (un intertitre) ou ["liste", [éléments]] (une liste). Rends la même liste de blocs, traduite.
- Une adresse reste une adresse : « 1223 Cologny, Genève » devient « 1223 Cologny, Geneva ». Les noms de lieux, de rues et de résidences gardent leur nom propre.
- Jamais de point médian (·) ni de tiret long (— ou –) : une virgule, des parenthèses ou une nouvelle phrase.
- Anglais britannique.

Tu reçois un JSON {"titre", "accroche", "description", "adresse"} (certains champs peuvent manquer) et tu rends le JSON de même forme, en anglais, et rien d'autre.`;

// L'autre sens, pour une annonce écrite d'abord en anglais : le français du site.
const CONSIGNES_EN_FR = `Tu traduis de l'anglais au français les textes d'une annonce immobilière de prestige (Genève, Dubaï, Marbella) pour le site de Four Seasons Properties.

- Traduis fidèlement, avec le ton sobre et élégant d'une agence de luxe, sans rien ajouter ni retrancher : aucun fait, chiffre, nom ou adjectif en plus.
- Garde exactement la forme : mêmes champs, mêmes paragraphes, mêmes intertitres, mêmes éléments de liste, dans le même ordre.
- Une description est une liste de blocs : une chaîne (un paragraphe), ["titre", texte] (un intertitre) ou ["liste", [éléments]] (une liste). Rends la même liste de blocs, traduite.
- Une adresse reste une adresse : « 1223 Cologny, Geneva » devient « 1223 Cologny, Genève ». Les noms de lieux, de rues et de résidences gardent leur nom propre.
- Français de Suisse romande, avec la typographie française.
- Jamais de point médian (·) ni de tiret long (— ou –) : une virgule, des parenthèses ou une nouvelle phrase.

Tu reçois un JSON {"titre", "accroche", "description", "adresse"} (certains champs peuvent manquer) et tu rends le JSON de même forme, en français, et rien d'autre.`;

/** La forme d'une description : « p », « t », « l3 »… pour comparer les langues (comme serveur.mjs). */
export function forme(description) {
  return (description || []).map((b) => (typeof b === "string" ? "p" : b[0] === "titre" ? "t" : "l" + b[1].length)).join(",");
}

const propre = (v) => String(v ?? "").replace(/\s*[—–]\s*/g, ", ").replace(/\s*·\s*/g, ", ").replace(/\s+/g, " ").trim();

/** Les textes anglais lus dans la réponse, avec la forme du français, ou une erreur. */
export function lireTraduction(brut, source) {
  let v;
  try {
    v = JSON.parse(String(brut ?? "").replace(/^```(?:json)?\s*|\s*```$/g, ""));
  } catch {
    throw new Error("traduction illisible");
  }
  const t = {};
  for (const k of ["titre", "accroche", "adresse"]) {
    if (source[k] == null) continue;
    if (typeof v?.[k] !== "string" || !propre(v[k])) throw new Error(`traduction incomplète (${k})`);
    t[k] = propre(v[k]);
  }
  if (source.description != null) {
    const blocs = Array.isArray(v?.description) ? v.description : [];
    const net = blocs.map((b) => {
      if (typeof b === "string") return propre(b);
      if (Array.isArray(b) && b[0] === "titre") return ["titre", propre(b[1])];
      if (Array.isArray(b) && b[0] === "liste" && Array.isArray(b[1])) return ["liste", b[1].map(propre)];
      return null;
    });
    if (net.includes(null) || net.some((b) => (typeof b === "string" ? !b : b[0] === "titre" ? !b[1] : b[1].some((i) => !i)))) {
      throw new Error("traduction incomplète (description)");
    }
    if (forme(net) !== forme(source.description)) throw new Error("traduction de forme différente (description)");
    t.description = net;
  }
  return t;
}

/**
 * Traduit {titre, accroche, description (blocs), adresse} : seuls les champs donnés. Rend les mêmes champs en
 * anglais (en français si sens vaut "en-fr"), ou lève (clé absente, Gemini en erreur, forme non gardée après deux essais).
 */
export async function traduire(env, source, envoi = fetch, sens = "fr-en") {
  if (!env.GEMINI_API_KEY) throw new Error("traduction non réglée (GEMINI_API_KEY absent)");
  const donnee = {};
  for (const k of ["titre", "accroche", "description", "adresse"]) if (source[k] != null) donnee[k] = source[k];
  if (!Object.keys(donnee).length) return {};
  const modele = env.GEMINI_MODELE || "gemini-3.6-flash";
  let derniere;
  for (let i = 0; i < ESSAIS; i++) {
    try {
      const r = await envoi(`https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modele)}:generateContent`, {
        method: "POST",
        headers: { "x-goog-api-key": env.GEMINI_API_KEY, "content-type": "application/json" },
        signal: AbortSignal.timeout(DELAI),
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: sens === "en-fr" ? CONSIGNES_EN_FR : CONSIGNES_FR_EN }] },
          contents: [{ role: "user", parts: [{ text: JSON.stringify(donnee) }] }],
          generationConfig: { responseMimeType: "application/json", temperature: 0.2, maxOutputTokens: 8000 },
        }),
      });
      if (!r.ok) throw new Error(`traduction ${r.status}`);
      const parts = (await r.json()).candidates?.[0]?.content?.parts ?? [];
      return lireTraduction(parts.map((p) => p.text ?? "").join(""), donnee);
    } catch (e) {
      derniere = e;
    }
  }
  throw derniere;
}

// ─── La fiche PDF dans l'autre langue (étape 5, « Traduire », 17.12.2026) ─────────

const sansMarques = (description) => (description || []).filter((b) => !(Array.isArray(b) && MARQUES.includes(b[0])));
const lettre = /\p{L}/u;

/**
 * Le brouillon d'une fiche ({titre, accroche, description, details, equipements, photos}) dans l'autre langue que `de`.
 * Ce que l'annonce donne déjà se reprend de sa fiche dans l'autre langue (`base` dans la langue du brouillon, `autre`
 * dans l'autre, ficheDe) : un champ resté celui de l'annonce la suit encore une fois enregistré (fiche.mjs,
 * ficheARanger). Puis le châssis du site pour les libellés, valeurs et équipements connus. Le reste part au modèle en un
 * envoi : titre, accroche, les blocs de texte, et une liste de plus pour les libellés, valeurs et équipements. Les
 * marques (saut, place des tableaux) et les photos restent telles quelles ; une valeur sans lettre (« 960 m² ») aussi.
 * Lève si la traduction échoue.
 */
export async function traduireFiche(env, fiche, { de, base, autre, chassis }, envoi = fetch) {
  const dico = new Map();
  for (const [fr, en] of Object.entries(tableChassis(chassis))) {
    if (de === "fr") dico.set(fr, en);
    else if (!dico.has(en)) dico.set(en, fr);
  }
  const paire = (a, b) => typeof a === "string" && typeof b === "string" && b.trim() && dico.set(a, b);
  (base.details || []).forEach(([l, v], i) => {
    paire(l, autre.details?.[i]?.[0]);
    paire(v, autre.details?.[i]?.[1]);
  });
  (base.equipements || []).forEach((e, i) => paire(e, autre.equipements?.[i]));

  const source = {};
  const titre = fiche.titre === base.titre && autre.titre ? autre.titre : null;
  if (titre == null) source.titre = fiche.titre;
  const accroche = !fiche.accroche.trim() ? "" : fiche.accroche === base.accroche && autre.accroche ? autre.accroche : null;
  if (accroche == null) source.accroche = fiche.accroche;
  const blocs = sansMarques(fiche.description);
  const blocsAutre = listesJointes(sansMarques(autre.description));
  const repris = JSON.stringify(blocs) === JSON.stringify(listesJointes(sansMarques(base.description))) && forme(blocsAutre) === forme(blocs);
  const extras = [];
  const aTraduire = (t) => !dico.has(t) && lettre.test(t) && !extras.includes(t) && extras.push(t);
  for (const [l, v] of fiche.details) aTraduire(l), aTraduire(v);
  for (const e of fiche.equipements) aTraduire(e);
  const description = [...(repris ? [] : blocs), ...(extras.length ? [["liste", extras]] : [])];
  if (description.length) source.description = description;

  const t = Object.keys(source).length ? await traduire(env, source, envoi, de === "en" ? "en-fr" : "fr-en") : {};
  const traduits = extras.length ? t.description.at(-1)[1] : [];
  extras.forEach((x, i) => dico.set(x, traduits[i]));
  const textes = repris ? blocsAutre : extras.length ? t.description.slice(0, -1) : t.description || [];
  let n = 0;
  const mot = (x) => (dico.has(x) ? dico.get(x) : x);
  return {
    titre: titre ?? t.titre,
    accroche: accroche ?? t.accroche,
    description: listesJointes(fiche.description.map((b) => (Array.isArray(b) && MARQUES.includes(b[0]) ? b : textes[n++]))),
    details: fiche.details.map(([l, v]) => [mot(l), mot(v)]),
    equipements: fiche.equipements.map(mot),
    photos: [...fiche.photos],
  };
}

// ─── L'origine des passages anglais (fiche bilingue, Greg, 10.12.2026) ─────────

const NON_REGLEE = "La traduction en anglais n'est pas réglée sur ce site : prévenez Julien.";
const ECHEC = "La traduction en anglais n'a pas abouti. Réessayez dans un instant.";
/** Le français est enregistré, l'anglais d'avant gardé : la gestion le dit sans bloquer. */
export const ANGLAIS_GARDE = "Traduction impossible pour l'instant. Le texte anglais est gardé.";
export const messageTraduction = (e) => (/non réglée/.test(e.message) ? NON_REGLEE : ECHEC);

const net = (v) => String(v ?? "").replace(/\s+/g, " ").trim();
/** Le texte d'un bloc, pour savoir s'il a changé ; une donnée mal formée ne fait pas tomber la comparaison. */
const cleBloc = (b) => (typeof b === "string" ? net(b) : JSON.stringify(Array.isArray(b) ? [b[0], Array.isArray(b[1]) ? b[1].map(net) : net(b[1])] : b ?? null));
/** La forme d'un seul bloc (« p », « t », « l3 ») : un anglais ne se garde que sur un bloc de même forme. */
const jeton = (b) => (typeof b === "string" ? "p" : Array.isArray(b) && b[0] === "titre" ? "t" : Array.isArray(b) && Array.isArray(b[1]) ? "l" + b[1].length : "?");

/** L'origine de chaque passage anglais, complète : « auto » partout où la donnée ne dit rien. */
export function origineDe(annonce) {
  const o = annonce.en?.origine || {};
  return {
    titre: o.titre === "main" ? "main" : "auto",
    accroche: o.accroche === "main" ? "main" : "auto",
    description: (annonce.description || []).map((_, i) => (o.description?.[i] === "main" ? "main" : "auto")),
  };
}

/** Les passages anglais à revoir, complets : rien là où la donnée ne dit rien. */
export function revoirDe(annonce) {
  const r = annonce.en?.revoir || {};
  const n = (annonce.description || []).length;
  const desc = Array.isArray(r.description) ? r.description.filter((i) => Number.isInteger(i) && i >= 0 && i < n) : [];
  return { titre: r.titre === true, accroche: r.accroche === true, description: [...new Set(desc)].sort((a, b) => a - b) };
}

/** Écrit l'origine et les passages à revoir dans l'annonce, sous leur forme courte : absents quand tout est « auto »
 *  ou que rien n'est à revoir (aucune migration pour les annonces d'avant). */
export function ecrireOrigine(annonce, origine, revoir) {
  const en = (annonce.en = annonce.en || {});
  const n = (annonce.description || []).length;
  const desc = Array.from({ length: n }, (_, i) => (origine.description[i] === "main" ? "main" : "auto"));
  if (origine.titre === "auto" && origine.accroche === "auto" && desc.every((x) => x === "auto")) delete en.origine;
  else en.origine = { titre: origine.titre, accroche: origine.accroche, description: desc };
  const r = {};
  if (revoir.titre) r.titre = true;
  if (revoir.accroche) r.accroche = true;
  const indices = [...new Set(revoir.description)].filter((i) => i < n).sort((a, b) => a - b);
  if (indices.length) r.description = indices;
  if (Object.keys(r).length) en.revoir = r;
  else delete en.revoir;
}

/** Les mots d'un bloc (trois lettres ou plus, sans casse ni accents), pour comparer deux textes. */
const mots = (b) => new Set((typeof b === "string" ? b : JSON.stringify(b ?? "")).toLowerCase().normalize("NFD")
  .replace(/[\u0300-\u036f]/g, "").match(/[\p{L}\p{N}]{3,}/gu) || []);
/** La ressemblance de deux blocs, de 0 à 1 : la part de mots communs (Dice). */
function ressemblance(a, b) {
  const x = mots(a), y = mots(b);
  if (!x.size || !y.size) return 0;
  let communs = 0;
  for (const m of x) if (y.has(m)) communs++;
  return (2 * communs) / (x.size + y.size);
}
/** En dessous, deux blocs sont deux textes différents. */
const RESSEMBLANCE = 0.4;

/**
 * Rapproche les blocs d'une nouvelle description française des anciens, par leur texte : pour chaque nouveau bloc,
 * l'indice de l'ancien (-1 : bloc nouveau) et s'il a changé. Les blocs inchangés se retrouvent même déplacés ; entre
 * deux blocs inchangés, un bloc modifié se rapproche de l'ancien de même forme à la même place.
 */
export function rapprocher(anciens, nouveaux) {
  const ka = anciens.map(cleBloc);
  const kn = nouveaux.map(cleBloc);
  // Les blocs inchangés dans l'ordre : la plus longue sous-suite commune.
  const L = Array.from({ length: ka.length + 1 }, () => new Array(kn.length + 1).fill(0));
  for (let i = ka.length - 1; i >= 0; i--) {
    for (let j = kn.length - 1; j >= 0; j--) L[i][j] = ka[i] === kn[j] ? L[i + 1][j + 1] + 1 : Math.max(L[i + 1][j], L[i][j + 1]);
  }
  const lien = new Array(kn.length).fill(-1);
  const pris = new Set();
  for (let i = 0, j = 0; i < ka.length && j < kn.length;) {
    if (ka[i] === kn[j]) { lien[j] = i; pris.add(i); i++; j++; }
    else if (L[i + 1][j] >= L[i][j + 1]) i++;
    else j++;
  }
  // Un bloc déplacé : le même texte ailleurs.
  kn.forEach((k, j) => {
    if (lien[j] >= 0) return;
    const i = ka.findIndex((x, n) => x === k && !pris.has(n));
    if (i >= 0) { lien[j] = i; pris.add(i); }
  });
  // Un bloc modifié : entre les mêmes voisins inchangés, un ancien libre de même forme. Autant de nouveaux que
  // d'anciens libres : ils se lient dans l'ordre (un bloc retouché sur place). Sinon (un bloc inséré ou retiré à côté
  // d'un bloc retouché), chacun va à l'ancien dont le texte lui ressemble le plus, et seulement s'il lui ressemble :
  // un paragraphe inséré ne prend jamais l'anglais de son voisin.
  const fixe = [...lien];
  const groupes = new Map();
  for (let j = 0; j < kn.length; j++) {
    if (fixe[j] >= 0) continue;
    let debut = -1;
    for (let p = j - 1; p >= 0; p--) if (fixe[p] >= 0) { debut = fixe[p]; break; }
    let fin = ka.length;
    for (let p = j + 1; p < kn.length; p++) if (fixe[p] >= 0) { fin = fixe[p]; break; }
    const cle = debut + ":" + fin;
    if (!groupes.has(cle)) groupes.set(cle, { debut, fin, nouveaux: [] });
    groupes.get(cle).nouveaux.push(j);
  }
  for (const { debut, fin, nouveaux: ns } of groupes.values()) {
    const libres = [];
    for (let i = debut + 1; i < fin; i++) if (!pris.has(i)) libres.push(i);
    if (libres.length === ns.length) {
      for (const j of ns) {
        const i = libres.find((x) => !pris.has(x) && jeton(anciens[x]) === jeton(nouveaux[j]));
        if (i != null) { lien[j] = i; pris.add(i); }
      }
      continue;
    }
    const paires = [];
    for (const j of ns) for (const i of libres) {
      if (jeton(anciens[i]) !== jeton(nouveaux[j])) continue;
      const r = ressemblance(anciens[i], nouveaux[j]);
      if (r >= RESSEMBLANCE) paires.push([r, j, i]);
    }
    paires.sort((x, y) => y[0] - x[0] || x[1] - y[1] || x[2] - y[2]);
    for (const [, j, i] of paires) if (lien[j] < 0 && !pris.has(i)) { lien[j] = i; pris.add(i); }
  }
  return lien.map((i, j) => ({ ancien: i, change: i < 0 || ka[i] !== kn[j] }));
}

/** L'accroche que l'écran tire d'une description (app/fenetres.js, accrocheDe) : la première phrase du premier
 *  paragraphe (sinon du premier bloc), et l'indice de ce bloc ; null sans texte. */
export function premierePhrase(description) {
  const blocs = Array.isArray(description) ? description : [];
  const texte = (b) => net(typeof b === "string" ? b : Array.isArray(b) ? [].concat(b[1] ?? "").join(" ") : "");
  let i = blocs.findIndex((b) => typeof b === "string" && texte(b));
  if (i < 0) i = blocs.findIndex((b) => texte(b));
  if (i < 0) return null;
  const t = texte(blocs[i]);
  return { phrase: (/^.{20,}?[.!?…](?=\s+[«"A-ZÀ-ÖØ-Þ]|$)/.exec(t) || [t])[0], indice: i };
}

/**
 * Prépare `champs.en` avant l'enregistrement d'une annonce existante (PUT), selon l'origine de chaque passage :
 * - l'anglais reçu (l'écran en anglais, ou Alix) est pris tel quel ; ce qui change devient « main » et sort de `revoir` ;
 * - un français changé sans son anglais : l'« auto » se retraduit, le « main » est gardé et entre dans `revoir` ;
 * - un bloc nouveau se traduit ; un bloc retrouvé (même texte, ou même place et même forme) garde son anglais.
 * Si la traduction échoue, l'anglais d'avant est gardé quand il existe (le passage entre dans `revoir`, avec
 * l'avertissement ANGLAIS_GARDE) ; sinon, erreur. Rend {erreur} ou {origine, revoir, avertissement?}, à écrire par
 * ecrireOrigine une fois le reste validé.
 */
export async function completerAnglais(env, champs, annonce, envoi = fetch) {
  const recu = champs.en && typeof champs.en === "object" && !Array.isArray(champs.en) ? champs.en : {};
  const en = { ...recu };
  const avant = annonce.en || {};
  const origine = origineDe(annonce);
  const revoir = revoirDe(annonce);
  const source = {};
  // Ce qui se garde si la traduction échoue : passage → fonction qui garde, ou null (rien à garder).
  const repli = {};

  // L'accroche anglaise que l'écran tire de la description anglaise n'est pas une saisie : elle suit son bloc.
  const descEnRecue = Array.isArray(recu.description) ? recu.description : avant.description;
  const tiree = "accroche" in recu ? premierePhrase(descEnRecue) : null;
  const suiveuse = tiree && net(recu.accroche) === net(tiree.phrase) ? tiree.indice : -1;
  for (const k of ["titre", "accroche"]) {
    if (k === "accroche" && suiveuse >= 0) continue;
    if (k in recu) {
      if (net(recu[k]) !== net(avant[k])) { origine[k] = "main"; revoir[k] = false; }
    } else if (k in champs && (net(champs[k]) !== net(annonce[k]) || !avant[k])) {
      if (origine[k] === "main" && avant[k]) revoir[k] = true;
      else {
        source[k] = champs[k];
        repli[k] = avant[k] ? () => { revoir[k] = true; } : null;
      }
    }
  }

  if ("adresse" in champs && !("adresse" in recu)) {
    if (net(champs.adresse) !== net(annonce.adresse) || !avant.adresse) {
      source.adresse = champs.adresse;
      repli.adresse = avant.adresse ? () => { en.adresse = avant.adresse; } : null;
    } else en.adresse = avant.adresse;
  }

  const descFr = Array.isArray(champs.description) ? champs.description : null;
  const anciensFr = annonce.description || [];
  const anciensEn = Array.isArray(avant.description) ? avant.description : [];
  let aTraduire = [];
  let desc = null;
  // Un anglais libre (Greg, 13.12.2026) : écrit à la main avec un autre découpage que le français. Il compte comme un
  // seul passage « main » ; quand le français change, il est gardé et entre dans `revoir` sous l'indice 0, et
  // retraduire le refait en entier (retraduire, plus bas).
  const libreRecu = "description" in recu && Array.isArray(recu.description) && forme(recu.description) !== forme(descFr || anciensFr);
  const libreAvant = !("description" in recu) && anciensEn.length > 0 && forme(anciensEn) !== forme(anciensFr);
  if (libreRecu) {
    origine.description = (descFr || anciensFr).map(() => "main");
    revoir.description = [];
  } else if (libreAvant && descFr) {
    const change = JSON.stringify(descFr.map(cleBloc)) !== JSON.stringify(anciensFr.map(cleBloc));
    origine.description = descFr.map(() => "main");
    revoir.description = change || revoir.description.length ? [0] : [];
  } else if ("description" in recu && Array.isArray(recu.description)) {
    // L'anglais écrit : bloc par bloc, ce qui change devient « main ».
    const fr = descFr || anciensFr;
    const aRevoir = new Set(revoir.description);
    origine.description = recu.description.map((b, i) => (cleBloc(b) !== cleBloc(anciensEn[i]) ? "main" : origine.description[i] || "auto"));
    revoir.description = recu.description.map((_, i) => i).filter((i) => {
      if (origine.description[i] === "main" && cleBloc(recu.description[i]) !== cleBloc(anciensEn[i])) return false;
      const frChange = descFr && cleBloc(fr[i]) !== cleBloc(anciensFr[i]);
      return aRevoir.has(i) || (frChange && origine.description[i] === "main");
    });
  } else if (descFr) {
    const liens = rapprocher(anciensFr, descFr);
    const anciensR = new Set(revoir.description);
    const anciensO = origine.description;
    desc = [];
    origine.description = [];
    revoir.description = [];
    liens.forEach(({ ancien, change }, j) => {
      const enAncien = ancien >= 0 ? anciensEn[ancien] : undefined;
      const garde = enAncien != null && jeton(enAncien) === jeton(descFr[j]);
      if (garde && !change) {
        desc[j] = enAncien;
        origine.description[j] = anciensO[ancien] || "auto";
        if (anciensR.has(ancien)) revoir.description.push(j);
      } else if (garde && anciensO[ancien] === "main") {
        desc[j] = enAncien;
        origine.description[j] = "main";
        revoir.description.push(j);
      } else {
        desc[j] = garde ? enAncien : null;
        origine.description[j] = "auto";
        aTraduire.push(j);
      }
    });
    if (aTraduire.length) source.description = aTraduire.map((j) => descFr[j]);
  }

  if (suiveuse >= 0) { origine.accroche = libreRecu || origine.description[suiveuse] === "main" ? "main" : "auto"; revoir.accroche = false; }

  let avertissement;
  if (Object.keys(source).length) {
    try {
      const t = await traduire(env, source, envoi);
      for (const k of ["titre", "accroche", "adresse"]) if (k in t) en[k] = t[k];
      for (const k of ["titre", "accroche"]) if (k in t) { origine[k] = "auto"; revoir[k] = false; }
      aTraduire.forEach((j, n) => { desc[j] = t.description[n]; });
    } catch (e) {
      console.error("traduction", e.message);
      const sansRepli = Object.keys(repli).some((k) => !repli[k]) || aTraduire.some((j) => desc[j] == null);
      if (sansRepli) return { erreur: messageTraduction(e) };
      for (const k of Object.keys(repli)) repli[k]();
      revoir.description.push(...aTraduire);
      avertissement = ANGLAIS_GARDE;
    }
  }
  if (desc) en.description = desc;
  if (Object.keys(en).length || "en" in champs) champs.en = en;
  return { origine, revoir, ...(avertissement ? { avertissement } : {}) };
}

/**
 * Complète `champs.en` à la création d'une annonce. En français (par défaut) : ce qui manque en anglais se traduit,
 * ce qu'Alix donne en `en` reste tel quel (« main »). Avec champs.langueOrigine "en" : les textes reçus sont de
 * l'anglais (« main ») et le français se traduit de l'anglais. Rend {erreur, statut} ou {langue, main}, où main dit
 * quels passages anglais sont « main » (titre, accroche, description).
 */
export async function completerCreation(env, champs, envoi = fetch) {
  if (champs.langueOrigine != null && !["fr", "en"].includes(champs.langueOrigine)) {
    return { statut: 400, erreur: "La langue d'origine est « fr » ou « en »." };
  }
  const langue = champs.langueOrigine === "en" ? "en" : "fr";
  const champsTexte = ["titre", "accroche", "description", "adresse"];
  if (langue === "en") {
    // L'adresse vient de l'écran, en français (« Dubai Marina, Émirats arabes unis ») : elle reste française et se
    // traduit vers l'anglais, comme pour une annonce écrite en français.
    const anglais = {};
    for (const k of ["titre", "accroche", "description"]) if (champs[k] != null) anglais[k] = champs[k];
    const recuEn = champs.en && typeof champs.en === "object" ? champs.en : {};
    try {
      const fr = await traduire(env, anglais, envoi, "en-fr");
      for (const k of champsTexte) if (k in fr) champs[k] = fr[k];
    } catch (e) {
      console.error("traduction", e.message);
      return { statut: 502, erreur: /non réglée/.test(e.message) ? NON_REGLEE : "La traduction en français n'a pas abouti. Réessayez dans un instant." };
    }
    if (recuEn.adresse != null) anglais.adresse = recuEn.adresse;
    else if (champs.adresse != null) {
      try {
        anglais.adresse = (await traduire(env, { adresse: champs.adresse }, envoi)).adresse;
      } catch (e) {
        console.error("traduction", e.message);
        return { statut: 502, erreur: messageTraduction(e) };
      }
    }
    champs.en = anglais;
    return { langue, main: { titre: true, accroche: true, description: true } };
  }
  const en = champs.en && typeof champs.en === "object" ? { ...champs.en } : {};
  const main = { titre: en.titre != null, accroche: en.accroche != null, description: en.description != null };
  const manque = {};
  for (const k of champsTexte) if (champs[k] != null && en[k] == null) manque[k] = champs[k];
  if (Object.keys(manque).length) {
    try {
      champs.en = { ...en, ...(await traduire(env, manque, envoi)) };
    } catch (e) {
      console.error("traduction", e.message);
      return { statut: 502, erreur: messageTraduction(e) };
    }
  }
  return { langue, main };
}

/** Les passages demandés (« tout », ou ["titre", "accroche", 0, 3…]) d'une annonce, validés ; null si l'un est inconnu. */
export function passagesDe(annonce, passages) {
  const n = (annonce.description || []).length;
  if (passages === "tout") return { titre: true, accroche: true, description: Array.from({ length: n }, (_, i) => i) };
  if (!Array.isArray(passages) || !passages.length) return null;
  const p = { titre: false, accroche: false, description: [] };
  for (const x of passages) {
    if (x === "titre" || x === "accroche") p[x] = true;
    else if (Number.isInteger(x) && x >= 0 && x < n) p.description.push(x);
    else return null;
  }
  p.description = [...new Set(p.description)].sort((a, b) => a - b);
  return p;
}

/** La longueur d'un titre, en français comme en anglais (serveur.mjs, LONGUEURS) : il tient sur une carte. */
export const TITRE_MAX = 140;

/** Un titre traduit ramené à TITRE_MAX, coupé entre deux mots quand c'est possible. */
export function bornerTitre(t) {
  if (t.length <= TITRE_MAX) return t;
  const coupe = t.slice(0, TITRE_MAX + 1);
  const espace = coupe.lastIndexOf(" ");
  return (espace > TITRE_MAX / 2 ? coupe.slice(0, espace) : coupe.slice(0, TITRE_MAX)).replace(/[\s,;:.\-]+$/, "");
}

/** Retraduit ces passages du français : ils repassent « auto » et sortent de `revoir`. Lève si la traduction échoue. */
export async function retraduire(env, annonce, passages, envoi = fetch) {
  const origine = origineDe(annonce);
  const revoir = revoirDe(annonce);
  const en = (annonce.en = annonce.en || {});
  // Un anglais d'une autre forme que le français ne se corrige pas bloc par bloc : il se retraduit en entier.
  const toute = forme(en.description) !== forme(annonce.description);
  const indices = toute ? (annonce.description || []).map((_, i) => i) : passages.description;
  const source = {};
  for (const k of ["titre", "accroche"]) if (passages[k]) source[k] = annonce[k];
  if (indices.length) source.description = indices.map((i) => annonce.description[i]);
  if (!Object.keys(source).length) return;
  const t = await traduire(env, source, envoi);
  if ("titre" in t) t.titre = bornerTitre(t.titre);
  for (const k of ["titre", "accroche"]) if (k in t) { en[k] = t[k]; origine[k] = "auto"; revoir[k] = false; }
  if (indices.length) {
    const desc = toute ? [] : [...en.description];
    indices.forEach((i, n) => { desc[i] = t.description[n]; origine.description[i] = "auto"; });
    en.description = desc;
    revoir.description = revoir.description.filter((i) => !indices.includes(i));
  }
  ecrireOrigine(annonce, origine, revoir);
}

/** Sort ces passages de `revoir`, sans toucher au texte. Rend false s'il n'y avait rien à sortir. */
export function garder(annonce, passages) {
  const origine = origineDe(annonce);
  const revoir = revoirDe(annonce);
  const avant = JSON.stringify(revoir);
  for (const k of ["titre", "accroche"]) if (passages[k]) revoir[k] = false;
  revoir.description = revoir.description.filter((i) => !passages.description.includes(i));
  if (JSON.stringify(revoir) === avant) return false;
  ecrireOrigine(annonce, origine, revoir);
  return true;
}
