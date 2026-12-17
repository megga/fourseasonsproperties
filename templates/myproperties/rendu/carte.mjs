// La carte d'un bien dans la grille de l'accueil, en JavaScript : la reprise de objets(), par_prix(), valeur(),
// lieu() et carte() de scripts/myproperties-site-marbella.py.
//
// La carte est écrite sous la forme que sert la page : Python la place dans l'accueil, puis BeautifulSoup
// (html.parser, formateur « minimal ») la réécrit, deux fois (accueil(), puis
// scripts/myproperties-mise-en-ligne.py). Les règles de cette forme sont celles de fiche.mjs : attributs triés,
// noms en minuscules, balises vides ouvertes puis fermées, &, < et > seuls échappés dans un texte.
// tests/rendu-identique.test.mjs compare chaque carte de l'accueil de la référence, à l'octet près.
//
// La carte se rend aussi bien depuis une annonce entière que depuis son résumé (resumeDe, gestion/annonces-d1.mjs) :
// elle ne lit que le titre, le prix, l'image de carte ou la première photo, les détails, les chiffres clés, la
// traduction anglaise sans ses photos, et le rang d'ajout (_recent, voir rangsRecents).
//
// Aucune dépendance : ce module tourne dans le worker comme dans les scripts Node.

import { balise, echappe, longueur, nombre, normaliseSvg, ou, propre, resserre, strip, texte, vrai } from "./fiche.mjs";
import { attributs, cherche, valeursDeTri } from "./tri.mjs";

// Les mots des chiffres de la carte.
const TEXTES = {
  fr: { ch: "chambres", sdb: "salles de bain", hab: "m² habitables", ter: "m² terrain", park: "parkings" },
  en: { ch: "bedrooms", sdb: "bathrooms", hab: "m² built", ter: "m² plot", park: "parking" },
};
// Le repère d'un chiffre → la clé de ses détails (config/myproperties-objets.json).
const CLES = { ch: "Chambres", sdb: "Salles de bains", hab: "Surface habitable", ter: "Surface du terrain", park: "Parkings" };

// Les icônes telles que le script Python les écrit.
const ICONES_BRUTES = {
  ch: '<path d="M3 18V8m0 6h18v4M21 14v-2a3 3 0 00-3-3h-7v5M7.5 11.5a1.5 1.5 0 100-.01"/>',
  sdb: '<path d="M4 12h16v2a5 5 0 01-5 5H9a5 5 0 01-5-5v-2zM6 12V6a2 2 0 014 0M7 19l-1 2m11-2l1 2"/>',
  hab: '<path d="M4 11l8-6 8 6v8H4v-8zm6 8v-5h4v5"/>',
  ter: '<path d="M4 5h16v14H4zM4 9h4V5m12 10h-5v4"/>',
  park: '<path d="M5 16v3m14-3v3M4 16h16v-3l-2-5H6l-2 5z"/><circle cx="8" cy="13" r=".8"/><circle cx="16" cy="13" r=".8"/>',
  lieu: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0113 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>',
};
// Les mêmes, à la forme de BeautifulSoup.
const ICONES = Object.fromEntries(Object.entries(ICONES_BRUTES).map(([k, v]) => [k, normaliseSvg(v)]));
const TRAIT = { fill: "none", stroke: "currentColor", "stroke-width": "1.3", "stroke-linecap": "round", "stroke-linejoin": "round" };

function icone(nom) {
  return `${balise("svg", { viewbox: "0 0 24 24", ...TRAIT, "aria-hidden": "true" })}${ICONES[nom]}</svg>`;
}

// Les chiffres d'une carte : le détail au nom exact, sinon son autre nom, sinon le chiffre clé de la fiche.
const AUTRES_NOMS = { "Surface du terrain": ["Surface de la parcelle"] };
const RANG_CLE = { "Surface habitable": 0, Chambres: 1, "Salles de bains": 2, Parkings: 3 };
const VIDE = ["", "0", "—", "–"];

// La traduction anglaise de l'annonce, ou {} : annonce.get("en", {}).
const anglais = (annonce) => propre(annonce, "en") ?? {};

/** La valeur d'un chiffre de la carte (« Chambres »…), en anglais si la traduction en porte une, ou null. */
export function valeur(annonce, cle, langue) {
  const net = (v) => {
    v = strip(nombre(String(ou(v, ""))));
    if (cle !== "Surface habitable" && cle !== "Surface du terrain") {
      const m = /^\p{Nd}+/u.exec(v);
      v = m ? m[0] : v;
    }
    return VIDE.includes(v) ? null : v;
  };
  const en = langue === "en" ? anglais(annonce) : {};
  const details = annonce.details;
  for (const nom of [cle, ...(propre(AUTRES_NOMS, cle) ?? [])]) {
    for (let i = 0; i < details.length; i++) {
      const [k] = details[i];
      let v = details[i][1];
      if (k !== nom) continue;
      const traduits = ou(propre(en, "details"), []);
      if (i < traduits.length && vrai(traduits[i])) v = traduits[i];
      v = net(v);
      if (v !== null) return v;
    }
  }
  const rang = propre(RANG_CLE, cle);
  const cles = ou(propre(en, "cles"), propre(annonce, "cles"), []);
  return rang !== undefined && rang < cles.length ? net(cles[rang]) : null;
}

/**
 * Le lieu d'une carte : la commune sur un site où site.lieu vaut « commune » (le site principal) ; sinon le quartier
 * du bien, à défaut sa commune. Jamais une adresse.
 */
export function lieu(annonce, site) {
  if (site.lieu === "commune") return annonce.localite;
  for (const [k, v] of annonce.details) {
    if (k === "Quartier" && vrai(v)) return v;
  }
  return annonce.localite;
}

/**
 * (rang de la sélection, bien), du plus cher au moins cher : sans prix comparable (sur demande, location,
 * confidentiel), à la fin, dans l'ordre de la sélection.
 */
export function parPrix(biens) {
  // Le prix en entier exact (data-prix), pour que deux grands prix voisins ne se confondent pas.
  const prix = (a) => {
    const p = valeursDeTri(a, 0).find(([k]) => k === "prix");
    return p ? BigInt(p[1]) : null;
  };
  return [...biens]
    .map((a, i) => ({ i, a, p: prix(a) }))
    .sort((x, y) => {
      if ((x.p === null) !== (y.p === null)) return x.p === null ? 1 : -1;
      const px = x.p ?? 0n;
      const py = y.p ?? 0n;
      if (px !== py) return px > py ? -1 : 1;
      return x.i - y.i;
    })
    .map(({ i, a }) => [i, a]);
}

/**
 * Le rang d'ajout de chaque bien (_recent, lu par « Les plus récents ») : la date d'ajout d'abord, sinon la place
 * dans la donnée ; les biens masqués, rangés à part, passent avant tous les autres. Map slug → rang.
 */
export function rangsRecents(annonces, masquees = []) {
  const date = (a) => String(ou(propre(a, "ajoutee"), ""));
  const places = [
    ...masquees.map((a, i) => [date(a), i - masquees.length, a]),
    ...annonces.map((a, i) => [date(a), i, a]),
  ];
  // sorted(key=(date, place)) : les dates se comparent comme des textes Python, point de code par point de code.
  const compare = (x, y) => {
    const a = [...x];
    const b = [...y];
    for (let i = 0; i < Math.min(a.length, b.length); i++) {
      const d = a[i].codePointAt(0) - b[i].codePointAt(0);
      if (d) return d;
    }
    return a.length - b.length;
  };
  places.sort((x, y) => compare(x[0], y[0]) || x[1] - y[1]);
  return new Map(places.map(([, , a], rang) => [a.slug, rang]));
}

// Les photos de la première rangée se chargent tout de suite, la première en priorité.
const PREMIERES = 4;

/**
 * La carte d'un bien, de <a class="mb-carte" à </a>, telle que la sert l'accueil. site : { lieu, chiffres }.
 * rang : la place dans la sélection (data-ordre) ; place : la place dans la grille (chargement de l'image).
 */
export function carte(annonce, langue, site, rang = 0, place = PREMIERES) {
  const t = TEXTES[langue];
  const en = langue === "en" ? anglais(annonce) : {};
  const titre = ou(propre(en, "titre"), annonce.titre);
  const prix = ou(propre(en, "prix"), annonce.prix);
  const image = ou(propre(annonce, "carte"), annonce.photos[0][0]);
  const prefixe = langue === "en" ? "/" : "";
  const chiffres = site.chiffres.map((k) => {
    const v = valeur(annonce, CLES[k], langue);
    return vrai(v) ? `<li><span class="mb-ic">${icone(k)}</span><span class="mb-n"><b>${texte(v)}</b><small>${t[k]}</small></span></li>` : "";
  }).join("");
  const chargement = place >= PREMIERES ? { loading: "lazy" } : (place === 0 ? { fetchpriority: "high" } : { loading: "eager" });
  const ou_ = lieu(annonce, site);
  const lien = {
    class: "mb-carte",
    href: `property/${annonce.slug}`,
    ...Object.fromEntries(valeursDeTri(annonce, rang).map(([k, v]) => [`data-${k}`, v])),
    "data-cherche": cherche(annonce.titre, propre(propre(annonce, "en") ?? {}, "titre"), ou_),
  };
  const sortie = `${balise("a", lien)}
<div class="mb-visuel">${balise("img", { src: `${prefixe}images/${image}`, alt: titre, ...chargement, decoding: "async" }, true)}</div>
<div class="mb-corps">
<h2 class="mb-titre${longueur(titre) > 34 ? " mb-long" : ""}">${texte(titre)}</h2>
<div class="mb-ligne"><p class="mb-lieu">${icone("lieu")}<span>${texte(ou_)}</span></p><p class="mb-prix">${texte(prix)}</p></div>
<ul class="mb-chiffres">${chiffres}</ul>
</div>
</a>`;
  return resserre(sortie);
}

// icone() de Python, telle qu'il l'écrit.
const iconeBrute = (nom) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" '
  + `stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${ICONES_BRUTES[nom]}</svg>`;

/**
 * La carte d'un bien telle que carte() de Python l'écrit, avant tout passage par BeautifulSoup, sans les blancs de
 * ses bords (.strip()) : la forme que garde cadenas/cartes.json (cartes_cachees() de
 * scripts/myproperties-site-marbella.py). Mêmes arguments que carte().
 */
export function carteBrute(annonce, langue, site, rang = 0, place = PREMIERES) {
  const t = TEXTES[langue];
  const en = langue === "en" ? anglais(annonce) : {};
  const titre = ou(propre(en, "titre"), annonce.titre);
  const prix = ou(propre(en, "prix"), annonce.prix);
  const image = ou(propre(annonce, "carte"), annonce.photos[0][0]);
  const prefixe = langue === "en" ? "/" : "";
  const chiffres = site.chiffres.map((k) => {
    const v = valeur(annonce, CLES[k], langue);
    return vrai(v) ? `<li><span class="mb-ic">${iconeBrute(k)}</span><span class="mb-n"><b>${echappe(v)}</b><small>${t[k]}</small></span></li>` : "";
  }).join("");
  const chargement = place >= PREMIERES ? 'loading="lazy"' : (place === 0 ? 'fetchpriority="high"' : 'loading="eager"');
  const ou_ = lieu(annonce, site);
  const recherche = cherche(annonce.titre, propre(propre(annonce, "en") ?? {}, "titre"), ou_);
  return strip(`
<a class="mb-carte" href="property/${echappe(annonce.slug)}" ${attributs(annonce, rang)} data-cherche="${echappe(recherche)}">
<div class="mb-visuel"><img src="${prefixe}images/${echappe(image)}" alt="${echappe(titre)}" ${chargement} decoding="async"/></div>
<div class="mb-corps">
<h2 class="mb-titre${longueur(titre) > 34 ? " mb-long" : ""}">${echappe(titre)}</h2>
<div class="mb-ligne"><p class="mb-lieu">${iconeBrute("lieu")}<span>${echappe(ou_)}</span></p><p class="mb-prix">${echappe(prix)}</p></div>
<ul class="mb-chiffres">${chiffres}</ul>
</div>
</a>`);
}
