// Le tri, la recherche et la fourchette de prix de la grille, en JavaScript : la reprise, fonction pour fonction,
// de scripts/myproperties_tri.py. Le texte rendu est celui du module Python, à l'octet près
// (tests/sites-grille.test.mjs) : la barre et les attributs sont écrits comme Python les écrit, avant que
// BeautifulSoup ne les réécrive ; carte.mjs pose les attributs sous la forme réécrite.
//
// Aucune dépendance : ce module tourne dans le worker comme dans les scripts Node.

import { BLANCS, echappe, ou, propre, vrai } from "./fiche.mjs";

const MOTS = {
  fr: {
    chercher: "Rechercher", chercher_aide: "Rechercher un bien par son nom ou son titre", prix: "Prix", min: "Min", max: "Max", sans_min: "Pas de min", sans_max: "Pas de max",
    effacer: "Effacer", appliquer: "Appliquer", des: "Dès", jusqua: "Jusqu’à",
    vide: "Aucun bien ne correspond à ces critères.",
    type: "Type", tous_types: "Tous les types",
    transaction: "Vente ou location", transactions: [["", "Tout"], ["vente", "À vendre"], ["location", "À louer"]],
    trier: "Trier", choix: [["ordre", "Sélection"], ["recent", "Les plus récents"], ["prix-desc", "Prix décroissant"], ["prix-asc", "Prix croissant"],
      ["surface", "Surface habitable"], ["chambres", "Nombre de chambres"]],
  },
  en: {
    chercher: "Search", chercher_aide: "Search a property by its name or title", prix: "Price", min: "Min", max: "Max", sans_min: "No min", sans_max: "No max",
    effacer: "Clear", appliquer: "Apply", des: "From", jusqua: "Up to",
    vide: "No property matches these criteria.",
    type: "Type", tous_types: "All types",
    transaction: "Sale or rent", transactions: [["", "All"], ["vente", "For sale"], ["location", "For rent"]],
    trier: "Sort", choix: [["ordre", "Featured"], ["recent", "Newest"], ["prix-desc", "Price, high to low"], ["prix-asc", "Price, low to high"],
      ["surface", "Living area"], ["chambres", "Bedrooms"]],
  },
};

// Les familles de biens du filtre « Type », dans cet ordre : [categorie_slug, français, anglais].
const TYPES = [["villas", "Villas", "Villas"], ["appartements", "Appartements", "Apartments"], ["attiques", "Attiques", "Penthouses"],
  ["immeubles", "Immeubles", "Buildings"], ["terrains", "Terrains", "Plots"], ["bureaux", "Bureaux", "Offices"]];

// La valeur d'une clé propre de l'annonce, comme dict.get : None devient null.
const lit = (annonce, cle) => propre(annonce, cle) ?? null;

// str(x or "") de Python, pour les valeurs que porte une annonce (texte, nombre, rien).
const chaine = (v) => String(ou(v, ""));

/** Les familles présentes parmi ces biens, dans l'ordre de TYPES. */
export function typesDe(annonces) {
  const presentes = new Set([...annonces].map((a) => lit(a, "categorie_slug")));
  return TYPES.filter((t) => presentes.has(t[0]));
}

/** Les transactions présentes parmi ces biens (« vente », « location »), dans cet ordre. */
export function transactionsDe(annonces) {
  const presentes = new Set([...annonces].map((a) => lit(a, "transaction")));
  return ["vente", "location"].filter((t) => presentes.has(t));
}

// unicodedata.combining(c) != 0 : la classe combinatoire canonique du caractère n'est pas nulle. JavaScript ne la
// donne pas, mais NFD la révèle : il remet dans l'ordre de leurs classes deux marques de classes non nulles et
// différentes, et ne fait jamais passer une marque par-dessus un caractère de classe 0. Le caractère est donc
// combinant si « a, c, repère » et « a, repère, c » ont la même forme NFD, pour \u0301 (classe 230) ou, si c est
// lui-même de classe 230, pour \u0316 (classe 220). Python 3.12 lit Unicode 15.0 : les caractères ajoutés depuis
// (80 points de code avec Node 26) peuvent différer, aucun n'est dans un titre ou un lieu.
function combinant(c) {
  for (const repere of ["\u0301", "\u0316"]) {
    const a = `a${c}${repere}`.normalize("NFD");
    const b = `a${repere}${c}`.normalize("NFD");
    if (a === b) return true;
  }
  return false;
}
const COMBINANTS = new Map();
const estCombinant = (c) => {
  if (!COMBINANTS.has(c)) COMBINANTS.set(c, combinant(c));
  return COMBINANTS.get(c);
};

/** « Villa Zéphire » → « villa zephire » : la forme que compare la recherche. */
export function sansAccents(texte) {
  const lie = String(ou(texte, "")).toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/ß/g, "ss");
  let nu = "";
  for (const c of lie.normalize("NFD")) {
    if (c.charCodeAt(0) < 0x300 || !estCombinant(c)) nu += c;
  }
  return nu.replace(/[^a-z0-9]+/g, " ").replace(/^ +| +$/g, "");
}

/** Le texte de recherche d'une carte : ses morceaux (titres, lieu), sans accents, sans doublon. */
export function cherche(...morceaux) {
  const vus = [];
  for (const m of morceaux) {
    const s = sansAccents(m);
    if (s && !vus.includes(s)) vus.push(s);
  }
  return vus.join(" | ");
}

// Le chiffre d'un caractère de la catégorie Nd (\d de Python) : les chiffres décimaux d'Unicode vont par suites
// de dix, de 0 à 9 ; la place dans la suite est le chiffre.
function chiffre(c) {
  let point = c.codePointAt(0);
  let rang = 0;
  while (/\p{Nd}/u.test(String.fromCodePoint(point - 1))) {
    point -= 1;
    rang += 1;
  }
  return rang % 10;
}

// Le premier nombre d'un texte (« 1’046 m² » → 1046n), en entier exact, ou null.
function entier(texte) {
  const m = /\p{Nd}[\p{Nd}’' .,]*/u.exec(chaine(texte));
  if (!m) return null;
  const chiffres = [...m[0].split(",")[0]].filter((c) => /\p{Nd}/u.test(c));
  if (!chiffres.length) return null;
  return BigInt(chiffres.map(chiffre).join(""));
}

function detailEntier(annonce, cle) {
  for (const [k, v] of ou(lit(annonce, "details"), [])) {
    if (k === cle) return entier(v);
  }
  return null;
}

// Les périodes d'un loyer et ce qu'il faut pour les ramener au mois.
const PAR_MOIS = { mois: 1, semaine: 52 / 12, jour: 30, an: 1 / 12 };
const PERIODE = new RegExp(`/[${BLANCS}]*(mois|semaine|jour|an)[${BLANCS}]*$`, "u");

// round() de Python : l'égalité vers l'entier pair.
function arrondi(x) {
  const bas = Math.floor(x);
  const ecart = x - bas;
  if (ecart > 0.5) return bas + 1;
  if (ecart < 0.5) return bas;
  return bas % 2 === 0 ? bas : bas + 1;
}

// Le loyer d'une location ramené au mois, ou null : vente, loyer sur demande, mandat confidentiel.
function loyer(annonce) {
  const texte = chaine(lit(annonce, "prix"));
  const m = PERIODE.exec(texte);
  if (vrai(lit(annonce, "prive")) || lit(annonce, "transaction") !== "location" || !m) return null;
  const montant = entier(texte);
  return montant ? BigInt(arrondi(Number(montant) * PAR_MOIS[m[1]])) : null;
}

// Le prix de vente comparable, en entier exact, ou null.
function prixExact(annonce) {
  const texte = chaine(lit(annonce, "prix"));
  if (vrai(lit(annonce, "prive")) || lit(annonce, "transaction") === "location" || texte.includes("/")) return null;
  return /\p{Nd}/u.test(texte) ? entier(lit(annonce, "prix")) : null;
}

/** Le prix de vente comparable d'une annonce (data-prix), ou null : sur demande, location, confidentiel. */
export function prixDe(annonce) {
  const p = prixExact(annonce);
  return p === null ? null : Number(p);
}

/** Les attributs de tri d'une carte, dans l'ordre de Python : [nom, valeur en texte][]. */
export function valeursDeTri(annonce, rang) {
  const prive = vrai(lit(annonce, "prive"));
  const valeurs = [
    ["ordre", rang],
    ["type", ou(lit(annonce, "categorie_slug"), null)],
    ["transaction", ou(lit(annonce, "transaction"), null)],
    ["prix", prixExact(annonce)],
    ["loyer", loyer(annonce)],
    ["surface", prive ? null : detailEntier(annonce, "Surface habitable")],
    ["chambres", prive ? null : detailEntier(annonce, "Chambres")],
    ["recent", lit(annonce, "_recent")],
  ];
  return valeurs.filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => [k, String(v)]);
}

/** Les attributs de tri d'une carte, à placer dans sa balise <a>, tels que Python les écrit ; chaque valeur échappée
 *  (echappe), ce qui ne change rien aux valeurs d'aujourd'hui (des nombres et des slugs). */
export function attributs(annonce, rang) {
  return valeursDeTri(annonce, rang).map(([k, v]) => `data-${k}="${echappe(v)}"`).join(" ");
}

// La loupe du champ de recherche.
const LOUPE = '<svg viewBox="0 0 16 16" aria-hidden="true"><circle cx="7" cy="7" r="5" fill="none" stroke="currentColor" stroke-width="1.4"/>'
  + '<path d="M11 11l3.5 3.5" stroke="currentColor" stroke-width="1.4" stroke-linecap="round"/></svg>';

// Le chevron du bouton « Prix ».
const CHEVRON = '<svg viewBox="0 0 10 6" aria-hidden="true"><path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>';

/**
 * La recherche, le choix « Tout », « À vendre », « À louer » (si le site a des biens des deux sortes), la
 * fourchette de prix, le menu « Type » (s'il y a au moins deux familles) et le menu « Trier », cachés tant que le
 * script ne les a pas montrés. Le texte est celui de Python, avant BeautifulSoup.
 */
export function barre(langue, devise = "CHF", types = [], transactions = []) {
  const m = propre(MOTS, langue) ?? MOTS.fr;
  const onglets = transactions.length > 1
    ? `<div class="mb-transaction" role="group" aria-label="${echappe(m.transaction)}">`
      + m.transactions.map(([v, t]) => `<button type="button" data-transaction="${v}" aria-pressed="${v ? "false" : "true"}">${echappe(t)}</button>`).join("")
      + "</div>"
    : "";
  const familles = types.map(([v, fr, en]) => `<option value="${v}">${echappe(langue === "en" ? en : fr)}</option>`).join("");
  const menuType = types.length > 1
    ? `<div class="mb-tri-menu mb-type-menu"><label for="mb-type">${echappe(m.type)}</label>`
      + `<select id="mb-type"><option value="">${echappe(m.tous_types)}</option>${familles}</select></div>`
    : "";
  const options = m.choix.map(([v, t]) => `<option value="${v}">${echappe(t)}</option>`).join("");
  const champ = (cle) => `<div class="mb-prix-case"><label for="mb-prix-${cle}">${echappe(m[cle])} (${echappe(devise)})</label>`
    + `<input id="mb-prix-${cle}" class="mb-prix-champ" type="text" inputmode="decimal" autocomplete="off" `
    + `placeholder="${echappe(m[`sans_${cle}`])}" role="combobox" aria-autocomplete="list" aria-expanded="false" `
    + `aria-controls="mb-prix-liste-${cle}"/>`
    + `<ul id="mb-prix-liste-${cle}" class="mb-prix-liste" role="listbox" aria-label="${echappe(m[cle])}" hidden></ul></div>`;
  const donnees = ["prix", "sans_min", "sans_max", "des", "jusqua"].map((k) => `data-${k.replace(/_/g, "-")}="${echappe(m[k])}"`).join(" ");
  return `<div class="mb-tri" data-vide="${echappe(m.vide)}" data-devise="${echappe(devise)}" ${donnees} hidden>`
    + `<div class="mb-tri-gauche"><div class="mb-cherche">${LOUPE}<input id="mb-cherche" type="search" autocomplete="off" `
    + `spellcheck="false" enterkeyhint="search" placeholder="${echappe(m.chercher)}" aria-label="${echappe(m.chercher_aide)}"/></div>`
    + `${onglets}</div>`
    + '<div class="mb-filtre-prix">'
    + '<button type="button" class="mb-prix-bouton" aria-expanded="false" aria-controls="mb-prix-panneau">'
    + `<span>${echappe(m.prix)}</span>${CHEVRON}</button>`
    + `<div class="mb-prix-panneau" id="mb-prix-panneau" role="group" aria-label="${echappe(m.prix)}" hidden>`
    + `<div class="mb-prix-champs">${champ("min")}${champ("max")}</div>`
    + `<div class="mb-prix-actions"><button type="button" class="mb-prix-effacer">${echappe(m.effacer)}</button>`
    + `<button type="button" class="mb-prix-appliquer">${echappe(m.appliquer)}</button></div>`
    + "</div></div>"
    + `${menuType}`
    + `<div class="mb-tri-menu"><label for="mb-tri">${echappe(m.trier)}</label>`
    + `<select id="mb-tri">${options}</select></div></div>`;
}
