// La fiche d'un bien, en JavaScript : la reprise, fonction pour fonction, de
// scripts/myproperties_marbella_fiche.py (maquette « Fiche Villa Olie » du 13.11.2026).
//
// Le rendu doit être identique, à l'octet près, à la page que servent les scripts Python
// (tests/rendu-identique.test.mjs). Or Python ne sert pas le texte de corps() tel quel :
// scripts/myproperties-site-marbella.py le place dans la page puis BeautifulSoup (html.parser,
// formateur « minimal ») le réécrit. Ce module écrit donc directement la forme réécrite :
//   - les attributs dans l'ordre alphabétique, leurs noms en minuscules (viewBox → viewbox) ;
//   - un attribut sans valeur prend une valeur vide (hidden → hidden="") ;
//   - <img …/> fermée, <path …></path> et les autres balises vides ouvertes puis fermées ;
//   - dans un texte, seuls &, < et > sont échappés ; dans un attribut aussi, et la valeur passe
//     entre apostrophes quand elle porte un guillemet double sans apostrophe droite (sinon le
//     guillemet devient &quot;) ;
//   - un texte fait seulement de blancs ASCII entre deux balises devient « \n » s'il porte un saut
//     de ligne, sinon une espace (BeautifulSoup.endData) ;
//   - le contenu d'un <script> reste tel quel.
// Le logo est celui que la page servie appelle, après logos_de_ville() et
// scripts/myproperties-mise-en-ligne.py : l'appelant le donne.
//
// Aucune dépendance : ce module tourne dans le worker comme dans les scripts Node.

const TEXTES = {
  fr: {
    type: "Type", ch: "Chambres", sdb: "Salles de bain", lieu: "Lieu",
    galerie: "Galerie", video: "Vidéo", plans: "Plans", voir: "Voir les {n} photos",
    plus: "Description complète", moins: "Réduire la description", prix: "Prix",
    carte: "Localisation", agrandir: "Agrandir la carte", precedente: "Photo précédente", suivante: "Photo suivante",
    lire: "Lire la vidéo", fermer: "Fermer", medias: "Médias", etages: "Étages",
    hab: "m² habitables", ter: "m² terrain", park: "Parkings", expo: "Exposition",
    ibi: "Impôt foncier (IBI)", ordures: "Taxe des ordures", copro: "Charges de copropriété",
    photos_de: "Photos de {t}", bref: "En bref", carte_de: "Carte du quartier de {l}",
    meuble: "Ameublement", promoteur: "Promoteur", livraison: "Livraison", annee: "Construction",
    renovation: "Rénovation", chauffage: "Chauffage", energie: "Énergie", utile: "m² utiles", terrasse: "m² terrasse",
    ascenseur: "Ascenseur", appartement: "Appartement indépendant", dependance: "Dépendance",
    ref: "Réf.",
  },
  en: {
    type: "Type", ch: "Bedrooms", sdb: "Bathrooms", lieu: "Location",
    galerie: "Gallery", video: "Video", plans: "Floor plans", voir: "View {n} photos",
    plus: "Full description", moins: "Shorter description", prix: "Price",
    carte: "Location", agrandir: "Enlarge the map", precedente: "Previous photo", suivante: "Next photo",
    lire: "Play the video", fermer: "Close", medias: "Media", etages: "Floors",
    hab: "m² built", ter: "m² plot", park: "Parking", expo: "Orientation",
    ibi: "Property tax (IBI)", ordures: "Garbage tax", copro: "Community fees",
    photos_de: "Photos of {t}", bref: "At a glance", carte_de: "Map of {l}",
    meuble: "Furnishing", promoteur: "Developer", livraison: "Handover", annee: "Built",
    renovation: "Renovated", chauffage: "Heating", energie: "Energy", utile: "m² usable", terrasse: "m² terrace",
    ascenseur: "Lift", appartement: "Self-contained apartment", dependance: "Outbuilding",
    ref: "Ref.",
  },
};
const CATEGORIES_EN = { Appartement: "Apartment", "Maison de ville": "Townhouse", Terrain: "Plot", Maison: "House", Chalet: "Chalet", Immeuble: "Building" };
const POINTS_EN = { nord: "north", sud: "south", est: "east", ouest: "west" };

// La valeur d'une clé propre de l'objet, comme dict.get de Python : jamais celle du prototype
// (« constructor », « toString »…).
export const propre = (objet, cle) => (objet && Object.hasOwn(objet, cle) ? objet[cle] : undefined);

// Les icônes telles que le script Python les écrit ; normaliseSvg les met à la forme de BeautifulSoup.
const ICONES_PY = {
  type: '<path d="M3.5 11L12 4l8.5 7v9h-17z"/>',
  ch: '<path d="M3 18V8m0 6h18v4M21 14v-2a3 3 0 00-3-3h-7v5M7.5 11.5a1.5 1.5 0 100-.01"/>',
  sdb: '<path d="M4 12h16v2a5 5 0 01-5 5H9a5 5 0 01-5-5v-2zM6 12V6a2 2 0 014 0M7 19l-1 2m11-2l1 2"/>',
  lieu: '<path d="M12 21s-6.5-6.1-6.5-11a6.5 6.5 0 0113 0c0 4.9-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.2"/>',
  hab: '<path d="M4 11l8-6 8 6v8H4v-8zm6 8v-5h4v5"/>',
  ter: '<path d="M4 5h16v14H4zM4 9h4V5m12 10h-5v4"/>',
  park: '<path d="M5 16v3m14-3v3M4 16h16v-3l-2-5H6l-2 5z"/><circle cx="8" cy="13" r=".8"/><circle cx="16" cy="13" r=".8"/>',
  expo: '<circle cx="12" cy="12" r="4"/><path d="M12 2v2.5M12 19.5V22M2 12h2.5M19.5 12H22M4.9 4.9l1.8 1.8M17.3 17.3l1.8 1.8M4.9 19.1l1.8-1.8M17.3 6.7l1.8-1.8"/>',
  ibi: '<circle cx="12" cy="12" r="10"/><path d="M15.5 8.5a4 4 0 100 7M7 11h6M7 13.5h6"/>',
  ordures: '<circle cx="12" cy="12" r="10"/><path d="M8 8.5h8M10.5 8.5V7h3v1.5M9 8.5l.7 8.5h4.6l.7-8.5"/>',
  copro: '<circle cx="12" cy="12" r="10"/><path d="M8 17V9l4-2.5L16 9v8M10.5 17v-3h3v3"/>',
  meuble: '<path d="M5 11V8a2 2 0 012-2h10a2 2 0 012 2v3M3 13a2 2 0 014 0v2h10v-2a2 2 0 014 0v5H3zM6 18v2m12-2v2"/>',
  promoteur: '<path d="M4 21V7l6-3v17M10 21V9l10 3v9M3 21h18M7 10v.01M7 14v.01M14 15v.01M17 15v.01"/>',
  livraison: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4m6-4v4"/>',
  annee: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4m6-4v4"/>',
  renovation: '<path d="M14.5 4.5a4 4 0 00-4.9 5.2L4 15.3 6.7 18l5.6-5.6a4 4 0 005.2-4.9l-2.4 2.4-2.2-.6-.6-2.2z"/>',
  chauffage: '<rect x="4" y="5" width="16" height="13" rx="2"/><path d="M8 5v13M12 5v13M16 5v13M7 18v2m10-2v2"/>',
  energie: '<path d="M13 3L5 13.5h6L10 21l8-10.5h-6z"/>',
  utile: '<path d="M4 4h16v16H4zM9 15l6-6m-4 0h4v4"/>',
  terrasse: '<path d="M3 11a9 9 0 0118 0zM12 11v10M8 21h8"/>',
  ascenseur: '<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M9.5 9.5L12 7l2.5 2.5M9.5 14.5L12 17l2.5-2.5"/>',
  appartement: '<path d="M5 21V4h14v17M3 21h18M9 8h2m2 0h2M9 12h2m2 0h2M10 21v-4h4v4"/>',
  dependance: '<path d="M3 20h18M5 20v-8l5-4 5 4v8M15 12h4v8M8.5 20v-4h3v4"/>',
  g: '<path d="M15 5l-7 7 7 7"/>',
  d: '<path d="M9 5l7 7-7 7"/>',
  x: '<path d="M6 6l12 12M18 6L6 18"/>',
};
const TRAIT = { fill: "none", stroke: "currentColor", "stroke-width": "1.2", "stroke-linecap": "round", "stroke-linejoin": "round" };

// Clé de config/myproperties-objets.json (détails) → repère de la fiche.
const CLES = {
  ch: "Chambres", sdb: "Salles de bains", hab: "Surface habitable", ter: "Surface du terrain",
  park: "Parkings", expo: "Exposition", ibi: "Impôt foncier (IBI)", ordures: "Taxe des ordures",
  copro: "Charges de copropriété", meuble: "Ameublement", promoteur: "Promoteur",
  livraison: "Livraison", annee: "Année de construction",
  // Le bâtiment, écrit depuis la gestion (gestion/bien.mjs, Greg, 21.12.2026).
  renovation: "Année de rénovation", chauffage: "Chauffage", energie: "Énergie", utile: "Surface utile",
  terrasse: "Surface de la terrasse", ascenseur: "Ascenseur", appartement: "Appartement indépendant", dependance: "Dépendance",
};
// Le même repère sous un autre libellé, sur d'anciennes annonces (la gestion les lit ainsi, app/socle.js).
const AUTRES_CLES = { chauffage: ["Type de chauffage"], terrasse: ["Surface des terrasses"] };
// L'anglais d'un chauffage ou d'une énergie que l'annonce n'a qu'en français (les annonces reprises de l'ancien site, et
// ce que la gestion n'a pas traduit). Sans anglais connu, la page anglaise ne montre pas la ligne.
const VALEURS_EN = {
  Oui: "Yes", Non: "No", Gaz: "Gas", Mazout: "Oil", "Pompe à chaleur": "Heat pump", "Électrique": "Electric", Bois: "Wood", Solaire: "Solar",
  "Chauffage à distance": "District heating", "Au sol": "Underfloor", Radiateurs: "Radiators", Radiateur: "Radiators", "Au sol et radiateurs": "Underfloor and radiators",
  "Chauffage au sol": "Underfloor heating", "Électrique au sol": "Electric underfloor", "Plafond rayonnant": "Radiant ceiling", Convecteurs: "Convectors",
  "Collecteur solaire": "Solar collector", "Sonde géothermique": "Geothermal probe", "Solaire et géothermie": "Solar and geothermal",
  "Pompe à chaleur géothermique et panneaux solaires": "Geothermal heat pump and solar panels",
};
const detailDe = (annonce, c, langue) => {
  for (const l of [CLES[c], ...(AUTRES_CLES[c] || [])]) {
    const fr = detail(annonce, l, "fr");
    if (fr === null) continue;
    if (langue !== "en") return fr;
    const en = detail(annonce, l, "en");
    return en !== fr ? en : /\d/.test(fr) ? fr : (VALEURS_EN[fr] ?? null);
  }
  return null;
};

// ── Ce que fait Python, à l'identique ─────────────────────────────

// Les blancs de str.isspace() et du \s de re (ni ﻿, que trim() de JavaScript retire).
export const BLANCS = "\\t\\n\\v\\f\\r\\x1c-\\x20\\x85\\xa0\\u1680\\u2000-\\u200a\\u2028\\u2029\\u202f\\u205f\\u3000";
const BORDS = new RegExp(`^[${BLANCS}]+|[${BLANCS}]+$`, "gu");
export const strip = (s) => s.replace(BORDS, "");

// La valeur de vérité de Python : une liste ou un objet vides sont faux.
export function vrai(v) {
  if (Array.isArray(v)) return v.length > 0;
  if (v && typeof v === "object") return Object.keys(v).length > 0;
  return Boolean(v);
}
export const ou = (...valeurs) => {
  for (const v of valeurs.slice(0, -1)) if (vrai(v)) return v;
  return valeurs[valeurs.length - 1];
};
// Le nombre de caractères au sens de Python (points de code, pas unités UTF-16).
export const longueur = (s) => [...s].length;
const formate = (gabarit, cle, valeur) => gabarit.split(`{${cle}}`).join(valeur);

/** html.escape de Python : &, <, >, " et ' (→ &#x27;). */
export function echappe(texte) {
  return String(texte).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;").replace(/'/g, "&#x27;");
}

// Un texte tel que BeautifulSoup l'écrit : &, < et > seulement.
export const texte = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Une valeur d'attribut telle que BeautifulSoup l'écrit, guillemets compris.
function valeur(v) {
  let s = texte(v);
  if (s.includes('"')) {
    if (s.includes("'")) s = s.replace(/"/g, "&quot;");
    else return `'${s}'`;
  }
  return `"${s}"`;
}

// Une balise ouvrante, attributs triés. Une valeur null ou undefined : l'attribut manque.
export function balise(nom, attributs = {}, fermee = false) {
  const cles = Object.keys(attributs).filter((k) => attributs[k] !== null && attributs[k] !== undefined).sort();
  const liste = cles.map((k) => ` ${k}=${valeur(attributs[k])}`).join("");
  return `<${nom}${liste}${fermee ? "/" : ""}>`;
}
const img = (attributs) => balise("img", attributs, true);

// Les textes faits seulement de blancs ASCII (espace, \n, \t, \f, \r) entre deux balises, comme
// BeautifulSoup.endData : « \n » s'ils portent un saut de ligne, sinon une espace. Le contenu des <script> n'est
// pas touché (jamais fait seulement de blancs ici). Un texte échappé n'a ni < ni > : seules les balises en ont.
export function resserre(html) {
  return html.split(/(<script\b[^>]*>[^]*?<\/script>)/).map((morceau, i) => (i % 2
    ? morceau
    : morceau.replace(/>([ \n\t\f\r]+)</g, (_, b) => (b.includes("\n") ? ">\n<" : "> <")))).join("");
}

// Un fragment SVG simple (balises auto-fermées, valeurs sans entité) à la forme de BeautifulSoup.
export function normaliseSvg(source) {
  return source.replace(/<([a-zA-Z]+)((?:\s+[\w:-]+="[^"]*")*)\s*\/>/g, (_, nom, attrs) => {
    const a = {};
    for (const [, k, v] of attrs.matchAll(/\s+([\w:-]+)="([^"]*)"/g)) a[k.toLowerCase()] = v;
    return `${balise(nom.toLowerCase(), a)}</${nom.toLowerCase()}>`;
  });
}
const ICONES = Object.fromEntries(Object.entries(ICONES_PY).map(([k, v]) => [k, normaliseSvg(v)]));
const LECTURE = `${balise("svg", { viewbox: "0 0 24 24", "aria-hidden": "true" })}${normaliseSvg('<path d="M6 4l14 8-14 8z" fill="currentColor"/>')}</svg>`;

function icone(nom) {
  return `${balise("svg", { viewbox: "0 0 24 24", ...TRAIT, "aria-hidden": "true" })}${ICONES[nom]}</svg>`;
}

// json.dumps(..., ensure_ascii=False) de Python : « , » entre les éléments, le reste comme JSON.stringify.
function jsonPython(valeur) {
  if (Array.isArray(valeur)) return `[${valeur.map(jsonPython).join(", ")}]`;
  return JSON.stringify(valeur);
}

/**
 * f"{x:.4f}" de Python : la valeur binaire exacte arrondie à quatre décimales, l'égalité vers le chiffre pair
 * (36.03125 → 36.0312), là où toFixed arrondit l'égalité vers le haut. Calcul exact en BigInt.
 */
export function quatre(x) {
  const vue = new DataView(new ArrayBuffer(8));
  vue.setFloat64(0, x);
  const bits = vue.getBigUint64(0);
  const negatif = bits >> 63n === 1n;
  const exposant = Number((bits >> 52n) & 0x7ffn);
  const fraction = bits & ((1n << 52n) - 1n);
  // x = mantisse × 2^puissance, exactement.
  const mantisse = exposant === 0 ? fraction : fraction | (1n << 52n);
  const puissance = (exposant === 0 ? 1 : exposant) - 1075;
  let q;
  if (puissance >= 0) {
    q = mantisse * 10000n << BigInt(puissance);
  } else {
    const num = mantisse * 10000n;
    const den = 1n << BigInt(-puissance);
    q = num / den;
    const reste2 = (num % den) * 2n;
    if (reste2 > den || (reste2 === den && q % 2n === 1n)) q += 1n;
  }
  const chiffres = q.toString().padStart(5, "0");
  return `${negatif ? "-" : ""}${chiffres.slice(0, -4)}.${chiffres.slice(-4)}`;
}

// urllib.parse.quote de Python (seul « / » reste sûr, en plus des lettres, chiffres et « _.-~ »).
function quote(s) {
  return encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).replace(/%2F/g, "/");
}

// ── Les fonctions du script Python ────────────────────────────────

/** Un détail du bien, en anglais quand la traduction en porte un. null s'il manque. */
export function detail(annonce, cle, langue) {
  const details = annonce.details || [];
  for (let i = 0; i < details.length; i++) {
    const [k] = details[i];
    let v = details[i][1];
    if (k !== cle) continue;
    if (langue === "en") {
      const en = ou((annonce.en || {}).details, []);
      if (i < en.length && vrai(en[i])) {
        v = en[i];
      } else if (cle === "Exposition") {
        const s = v.split("-").map((p) => propre(POINTS_EN, p.toLowerCase()) ?? p).join("-");
        const [premier, ...reste] = [...s];
        v = premier === undefined ? "" : premier.toUpperCase() + reste.join("").toLowerCase();
      }
    }
    v = strip(ou(v, ""));
    return ["", "—", "–"].includes(v) ? null : v;
  }
  return null;
}

const MESURE = new RegExp(`^[${BLANCS}]*([\\p{Nd}’',.]+)[${BLANCS}]*m²`, "u");

/** « 937 m² » → « 937 » ; « 67 m² (717 pi²) » → « 67 » (les m², sans les pieds carrés). */
export function nombre(v) {
  if (!vrai(v)) return v;
  const m = MESURE.exec(v);
  return m ? m[1] : v.split(" m²").join("");
}

// Un élément de la description : un paragraphe, ["titre", texte] ou ["liste", [lignes]].
function element(e, cache) {
  const attributs = cache ? { class: "fm-suite", hidden: "" } : {};
  if (typeof e === "string") return `${balise("p", attributs)}${texte(e)}</p>`;
  const [genre, contenu] = e;
  if (genre === "titre") return `${balise("h3", attributs)}${texte(contenu)}</h3>`;
  return `${balise("ul", attributs)}${contenu.map((l) => `<li>${texte(l)}</li>`).join("")}</ul>`;
}

/** Les photos d'un côté, les plans de l'autre : [fichier, légende][]. */
export function separe(annonce, langue) {
  const legendes = langue === "en" ? (annonce.en || {}).photos : null;
  const photos = [];
  const plans = [];
  (annonce.photos || []).forEach(([fichier, legende], i) => {
    if (langue === "en" && vrai(legendes) && i < legendes.length && vrai(legendes[i])) legende = legendes[i];
    // Un plan s'appelle « <bien>-plan-<n>.jpg » : on regarde ce qui suit le nom du bien, pas tout le nom
    // (« …-payment-plan-01.jpg » est une photo).
    (fichier.startsWith(`${annonce.slug}-plan`) ? plans : photos).push([fichier, legende]);
  });
  return { photos, plans };
}

/** « Villa Olie, plan : sous-sol » → « Sous-sol ». */
export function etage(legende) {
  const i = legende.indexOf(":");
  const nom = strip(i < 0 ? legende : legende.slice(i + 1));
  const [premier, ...reste] = [...nom];
  return premier === undefined ? "" : premier.toUpperCase() + reste.join("");
}

/** La première vidéo déposée dans R2 (un lien externe ne s'affiche pas ici). */
export function video(annonce) {
  for (const [ref] of annonce.videos || []) {
    if (!ref.startsWith("http")) return ref;
  }
  return null;
}

const EAU = quote(JSON.stringify({ id: "eau", type: "fill", source: "composite", "source-layer": "water", paint: { "fill-color": "#72a5f1" } }));

/**
 * La carte du quartier : un cercle, jamais une adresse. mapbox : un jeton public Mapbox (pk.…) ; avec lui, le fond
 * est une image Mapbox Static, sinon la carte OpenStreetMap.
 */
export function carteQuartier(lieu, quartiers, langue, mapbox) {
  const t = TEXTES[langue];
  const point = propre(quartiers, lieu);
  if (!vrai(point)) return "";
  const zone = point.precision === "zone";
  const { lat, lon } = point;
  const titre = formate(t.carte_de, "l", lieu);
  const cercle = `${balise("span", { class: `fm-zone${zone ? " fm-large" : ""}`, "aria-hidden": "true" })}</span>`;
  if (!vrai(mapbox)) {
    const [dlon, dlat] = zone ? [0.07, 0.026] : [0.04, 0.015];
    const bbox = `${quatre(lon - dlon)},${quatre(lat - dlat)},${quatre(lon + dlon)},${quatre(lat + dlat)}`;
    const fond = `${balise("iframe", { src: `https://www.openstreetmap.org/export/embed.html?bbox=${bbox}&layer=mapnik`, title: titre, loading: "lazy", tabindex: "-1" })}</iframe>`;
    return `
${balise("section", { class: "fm-carte", "aria-label": t.carte })}
<h2 class="fm-titre">${texte(t.carte)}</h2>
${balise("div", { class: "fm-fond" })}
${fond}
${cercle}
</div>
</section>`;
  }
  // Concept « Brume », choisi par Julien le 13.11.2026 : le fond clair de Mapbox, l'eau au bleu du site, voilée.
  const zoom = zone ? 12 : 13;
  const reglages = `?addlayer=${EAU}&before_layer=waterway-label&attribution=false&logo=false&access_token=${mapbox}`;
  const base = `https://api.mapbox.com/styles/v1/mapbox/light-v11/static/${quatre(lon)},${quatre(lat)},${zoom}`;
  const source = `${base}/1280x416@2x${reglages}`;
  const grande = `${base}/1280x900@2x${reglages}`;
  const voile = `${balise("span", { class: "fm-voile", "aria-hidden": "true" })}</span>`;
  const fond = img({ class: "fm-mapbox", src: source, alt: titre, loading: "lazy", decoding: "async" }) + voile;
  return `
${balise("section", { class: "fm-carte", "aria-label": t.carte })}
<h2 class="fm-titre">${texte(t.carte)}</h2>
${balise("button", { class: "fm-fond fm-brume fm-agrandir", type: "button", "aria-label": t.agrandir })}
${fond}
${cercle}
</button>
${balise("dialog", { class: "fm-carte-grande", "aria-label": titre })}
${balise("button", { class: "fm-fermer", type: "button", "aria-label": t.fermer })}${icone("x")}</button>
${balise("div", { class: "fm-fond fm-brume fm-plein" })}${img({ class: "fm-mapbox", "data-src": grande, alt: titre })}${voile}${cercle}</div>
</dialog>
</section>`;
}

/**
 * Le corps de la fiche, entre <body> et les scripts de l'habillage, tel que BeautifulSoup le réécrit dans la page
 * servie.
 *
 * options :
 *   quartiers   : les quartiers situés du site ({} : pas de carte) ;
 *   autreLangue : le choix FR EN, déjà à la forme de BeautifulSoup ;
 *   accroche    : montrer l'accroche du bien ;
 *   lieu        : imposé par l'appelant (la commune, sur le site principal) ; sinon le quartier du bien ;
 *   mapbox      : le jeton public Mapbox, s'il y en a un ;
 *   domaine     : le domaine du site, au pied de page ;
 *   logo        : l'adresse du logo de la barre.
 */
export function corps(annonce, langue, { quartiers = {}, autreLangue = "", accroche: avecAccroche = true, lieu: lieuImpose, mapbox, domaine, logo }) {
  const t = TEXTES[langue];
  const en = langue === "en" ? (annonce.en || {}) : {};
  const titre = ou(en.titre, annonce.titre);
  const prix = ou(en.prix, annonce.prix);
  const accroche = avecAccroche ? ou(en.accroche, annonce.accroche, "") : "";
  const description = ou(langue === "en" ? en.description : null, annonce.description);
  // Comme « lieu or detail(...) or adresse.split(",")[0] » : chaque terme n'est évalué que si le précédent est faux.
  let lieu = lieuImpose;
  if (!vrai(lieu)) lieu = detail(annonce, "Quartier", "fr");
  if (!vrai(lieu)) lieu = annonce.adresse.split(",")[0];
  const categorie = langue === "fr" ? annonce.categorie : (propre(CATEGORIES_EN, annonce.categorie) ?? annonce.categorie);
  const { photos, plans } = separe(annonce, langue);
  const fichierVideo = video(annonce);
  const src = (f) => `/images/${echappe(f)}`;
  // Le src d'une image tel que BeautifulSoup le lit : sans l'échappement de html.escape.
  const chemin = (f) => `/images/${f}`;
  const long = longueur(titre) > 34 ? { class: "fm-long" } : {};

  const une = photos.slice(0, 1).map(([f, l]) => img({ src: chemin(f), alt: l })).join("");
  const vignette = (classe, f, plus = "") => `${balise("span", { class: classe })}${img({ src: chemin(f), alt: "", loading: "lazy" })}${plus}</span>`;
  const acces = [`<a href="#galerie">${texte(t.galerie)}${vignette("fm-vignette", photos[0][0])}</a>`];
  if (fichierVideo) {
    const apercu = photos[Math.min(1, photos.length - 1)][0];
    acces.push(`<a href="#video">${texte(t.video)}${vignette("fm-vignette", apercu, `<span class="fm-lecture">${LECTURE}</span>`)}</a>`);
  }
  if (plans.length) {
    acces.push(`<a href="#plans">${texte(t.plans)}${vignette("fm-vignette fm-plan", plans[Math.min(1, plans.length - 1)][0])}</a>`);
  }

  const repere = (cle, v) => vrai(v)
    ? `${balise("li", { "data-repere": cle })}<span class="fm-ic">${icone(cle)}</span><p><small>${texte(t[cle])}</small><span>${texte(v)}</span></p></li>`
    : "";
  const reperes = repere("type", categorie) + repere("ch", detail(annonce, CLES.ch, langue))
    + repere("sdb", detail(annonce, CLES.sdb, langue)) + repere("lieu", lieu);

  const paragraphes = description.map((e, i) => element(e, i >= 2)).join("");
  const boutonPlus = description.length > 2
    ? `${balise("button", { class: "fm-bouton", type: "button", "data-plus": t.plus, "data-moins": t.moins, "aria-expanded": "false" })}${texte(t.plus)}</button>`
    : "";

  const galerie = photos.slice(0, 6).map(([f, l], i) =>
    `${balise("button", { type: "button", "data-photo": String(i) })}${img({ src: chemin(f), alt: l, loading: "lazy" })}</button>`).join("");
  const voir = photos.length > 6
    ? `${balise("button", { class: "fm-toutes", type: "button", "data-photo": "0" })}${texte(formate(t.voir, "n", String(photos.length)))}</button>`
    : "";
  const liste = jsonPython(photos.map(([f, l]) => [src(f), l])).split("</").join("<\\/");

  let blocVideo = "";
  if (fichierVideo) {
    const affiche = photos[Math.min(1, photos.length - 1)][0];
    blocVideo = `${balise("section", { class: "fm-video", id: "video", "aria-label": t.video })}`
      + `${balise("video", { src: `/videos/${fichierVideo}`, poster: chemin(affiche), preload: "none", playsinline: "" })}</video>`
      + `${balise("button", { type: "button", "aria-label": t.lire })}${LECTURE}</button></section>`;
  }

  let blocPlans = "";
  if (plans.length) {
    const onglets = plans.map(([, l], i) =>
      `${balise("button", { type: "button", role: "tab", "aria-selected": i === 0 ? "true" : "false", "data-plan": String(i) })}${texte(etage(l))}</button>`).join("");
    const images = plans.map(([f, l], i) =>
      img({ src: chemin(f), alt: l, "data-plan": String(i), loading: "lazy", hidden: i === 0 ? null : "" })).join("");
    blocPlans = `<section class="fm-plans" id="plans"><h2 class="fm-titre">${texte(t.plans)}</h2>`
      + (plans.length > 1 ? `${balise("div", { class: "fm-onglets", role: "tablist", "aria-label": t.etages })}${onglets}</div>` : "")
      + `<figure>${images}</figure></section>`;
  }

  const chiffre = (cle, v, estNombre = true) => vrai(v)
    ? `<li><span class="fm-ic">${icone(cle)}</span><b>${texte(estNombre ? nombre(v) : v)}</b><small>${texte(t[cle])}</small></li>`
    : "";
  const chiffres = chiffre("ch", detail(annonce, CLES.ch, langue)) + chiffre("sdb", detail(annonce, CLES.sdb, langue))
    + chiffre("hab", detail(annonce, CLES.hab, langue)) + chiffre("ter", detail(annonce, CLES.ter, langue))
    // Le bâtiment (gestion/bien.mjs, Greg, 21.12.2026) : les surfaces avec les surfaces ; les années, le chauffage et
    // l'énergie tels quels ; un « non » ne s'affiche pas, une surface dit le « oui » d'un appartement ou d'une dépendance.
    + ["utile", "terrasse"].map((c) => chiffre(c, detailDe(annonce, c, langue))).join("")
    + chiffre("park", detail(annonce, CLES.park, langue)) + chiffre("expo", detail(annonce, CLES.expo, langue), false)
    + ["meuble", "livraison", "promoteur", "annee"].map((c) => chiffre(c, detail(annonce, CLES[c], langue), false)).join("")
    + ["renovation", "chauffage", "energie"].map((c) => chiffre(c, detailDe(annonce, c, langue), false)).join("")
    + ["ascenseur", "appartement", "dependance"].map((c) => {
      const v = detailDe(annonce, c, langue);
      if (!vrai(v) || /^(non|no)$/i.test(v)) return "";
      return chiffre(c, v.includes("m²") ? `${nombre(v)} m²` : v, false);
    }).join("");
  const frais = ["ibi", "copro", "ordures"].map((c) => {
    const v = detail(annonce, CLES[c], langue);
    return vrai(v) ? `<li><span class="fm-ic">${icone(c)}</span><p><b>${texte(v)}</b><small>${texte(t[c])}</small></p></li>` : "";
  }).join("");
  const recapPhoto = photos[Math.floor(photos.length / 2)][0];
  const reference = vrai(annonce.reference) ? `<p class="fm-ref">${texte(t.ref)} ${texte(annonce.reference)}</p>` : "";

  const sortie = `
<header class="mb-barre"><div class="mb-barre-dedans"><a class="mb-logo" href="../">${img({ src: logo, alt: "Four Seasons Properties" })}</a>${balise("nav", { class: "mb-langue mb-langue-haut", "aria-label": "Langue" })}${autreLangue}</nav></div></header>
<main class="fm">
${balise("section", { class: "fm-une", "aria-label": formate(t.photos_de, "t", titre) })}${une}
${balise("nav", { class: "fm-acces", "aria-label": t.medias })}${acces.join("")}</nav>
</section>
<div class="fm-gout">
<section class="fm-tete">${balise("h1", long)}${texte(titre)}</h1><p class="fm-lieu">${texte(lieu)}</p>${reference}</section>
<ul class="fm-reperes">${reperes}</ul>
<div class="fm-texte">${paragraphes}
<p class="fm-prix"><small>${texte(t.prix)}</small>${texte(prix)}</p>
${boutonPlus}
</div>
</div>
<section class="fm-galerie" id="galerie"><h2 class="fm-titre">${texte(t.galerie)}</h2>
<div class="fm-photos">${galerie}${voir}</div>
${balise("script", { type: "application/json", id: "fm-photos" })}${liste}</script>
</section>
<div class="fm-gout">${blocVideo}</div>
${blocPlans}
<div class="fm-gout">
${balise("section", { class: "fm-recap", "aria-label": t.bref })}
<div class="fm-recap-photo">${img({ src: chemin(recapPhoto), alt: "", loading: "lazy" })}</div>
<div class="fm-panneau">
${balise("h2", long)}${texte(titre)}</h2>
<p class="fm-lieu2"><span class="fm-ic">${icone("lieu")}</span>${texte(lieu)}</p>
${vrai(accroche) ? `<p class="fm-accroche">${texte(accroche)}</p>` : ""}
<ul class="fm-chiffres">${chiffres}</ul>
<div class="fm-frais">${frais ? `<ul>${frais}</ul>` : "<span></span>"}<p class="fm-prix">${texte(prix)}</p></div>
</div>
</section>
${carteQuartier(lieu, quartiers, langue, mapbox)}
</div>
</main>
${balise("dialog", { class: "fm-visionneuse", "aria-label": t.galerie })}
${balise("button", { class: "fm-fermer", type: "button", "aria-label": t.fermer })}${icone("x")}</button>
${balise("button", { class: "fm-fleche fm-g", type: "button", "aria-label": t.precedente })}${icone("g")}</button>
<img alt=""/>
${balise("button", { class: "fm-fleche fm-d", type: "button", "aria-label": t.suivante })}${icone("d")}</button>
</dialog>
<footer class="mb-pied"><p>{DOMAINE}</p>${balise("nav", { class: "mb-langue", "aria-label": "Langue" })}${autreLangue}</nav></footer>`;
  // Comme le .replace("{DOMAINE}", DOMAINE) de fiche() : toutes les occurrences.
  return resserre(sortie.split("{DOMAINE}").join(domaine));
}
