// La page entière d'un site (une fiche, l'accueil), en JavaScript : un habillage (rendu/habillage/*.mjs, écrit
// par scripts/habillages.mjs depuis la référence) dont on remplit les marques {{…}}, puis les réécritures que les
// scripts Python passent ensuite sur toute la page, corps compris.
//
// Ce que Python fait, dans l'ordre, et que ce module refait :
//   - scripts/myproperties-site-marbella.py, fiche() et accueil() : le corps (fiche.mjs, carte.mjs, tri.mjs et la
//     barre, l'écran de bienvenue, le pied ci-dessous), habille() (feuilles, scripts, taux de <html>), apercu() ;
//   - main() : replace(ANCIEN, NOUVEAU) sur le texte de chaque page ; logos_de_ville() ; versionne() ;
//   - scripts/myproperties-mise-en-ligne.py : nettoie_page() (non refait : l'habillage en sort déjà ; seul un texte
//     d'annonce qui citerait un nom de classe du gabarit, « w-mod- » par exemple, sortirait autrement qu'en Python,
//     et aucun ne le fait aujourd'hui) puis remplace_chemins().
// Les réécritures touchent aussi le texte du client (une description qui cite https://fourseasonsproperties.ch/…
// sort au domaine du site), comme en Python.
//
// Une marque se remplit en une seule passe : ce qu'on y met n'est jamais relu comme une marque, même s'il porte
// « {{ ».
//
// Aucune dépendance : ce module tourne dans le worker comme dans les scripts Node.

import { BLANCS, balise, corps as corpsFiche, propre, resserre, texte, vrai } from "./fiche.mjs";
import { barre, transactionsDe, typesDe } from "./tri.mjs";
import { carte, lieu, parPrix } from "./carte.mjs";
import { tete } from "./tete.mjs";

/** Le domaine que le gabarit écrit partout ; chaque site le remplace par le sien (ANCIEN de Python). */
export const ANCIEN = "https://fourseasonsproperties.ch";

// Le bouton de l'écran de bienvenue, en anglais pour les deux langues (BOUTON de scripts/myproperties_page_acces.py).
const BOUTON = "Enter";

// ── Les marques ───────────────────────────────────────────────────

const MARQUE = /\{\{([a-z_]+)\}\}/g;

/**
 * L'habillage, ses marques remplies, en une passe. Une marque sans valeur, ou un « {{ » de l'habillage qui n'est
 * pas une marque, est une erreur : jamais une page avec une marque oubliée.
 */
export function remplir(habillage, valeurs) {
  if (habillage.split(MARQUE).some((morceau, i) => i % 2 === 0 && morceau.includes("{{"))) {
    throw new Error("habillage : « {{ » hors d'une marque");
  }
  return habillage.replace(MARQUE, (marque, nom) => {
    if (!Object.hasOwn(valeurs, nom)) throw new Error(`habillage : marque sans valeur ${marque}`);
    return valeurs[nom];
  });
}

// Une valeur d'attribut telle que BeautifulSoup l'écrit, guillemets compris (la règle de balise(), fiche.mjs).
const guillemets = (v) => balise("x", { v }).slice("<x v=".length, -1);

// ── Les réécritures de la page entière ────────────────────────────

// unquote de Python : les suites %XX lues comme UTF-8, une suite invalide remplacée par U+FFFD.
function unquote(s) {
  if (!s.includes("%")) return s;
  const lecteur = new TextDecoder("utf-8");
  return s.replace(/(?:%[0-9a-fA-F]{2})+/g, (suite) => lecteur.decode(Uint8Array.from(suite.match(/%../g), (x) => parseInt(x.slice(1), 16))));
}

const CHEMIN = new RegExp(`(images|fonts)/([0-9a-f]{24}_[^"'()${BLANCS}?#,]+)`, "gu");

/**
 * remplace_chemins() de scripts/myproperties-mise-en-ligne.py : chaque mention d'un fichier du gabarit renommé à
 * la mise en ligne (images/<identifiant>_x.svg → images/charte/x.svg). table : {ancien chemin: nouveau chemin}.
 */
export function remplaceChemins(page, table = {}) {
  return page.replace(CHEMIN, (tout, dossier, nom) => propre(table, `${dossier}/${unquote(nom)}`) ?? tout);
}

/**
 * Les réécritures que Python passe sur le texte de chaque page, dans son ordre : l'ancien domaine devient celui du
 * site, le logo commun celui de la ville (logos_de_ville), chaque feuille et script du site prend son empreinte
 * (versionne), les fichiers renommés à la mise en ligne leur nouveau chemin (remplace_chemins).
 */
export function reecrire(page, site) {
  let sortie = page.split(ANCIEN).join(`https://${site.domaine}`);
  sortie = sortie.replace(/(logo-(?:light|dark)-mode)\.svg/g, (_, logo) => `${logo}-${site.ville}.svg`);
  for (const [fichier, empreinte] of Object.entries(site.empreintes || {})) {
    sortie = sortie.split(`"${fichier}"`).join(`"${fichier}?v=${empreinte}"`);
  }
  return remplaceChemins(sortie, site.chemins);
}

// ── Ce que l'habillage reçoit du site ─────────────────────────────

// str(float) de Python : la forme la plus courte, en notation scientifique sous 1e-4 et dès 1e16, l'exposant sur
// deux chiffres au moins. Un nombre entier s'écrit sans « .0 » (le JSON du taux l'écrit ainsi).
function flottant(n) {
  if (Number.isInteger(n) && Math.abs(n) < 1e16) return String(n);
  const a = Math.abs(n);
  if (a !== 0 && (a < 1e-4 || a >= 1e16)) {
    return n.toExponential().replace(/e([+-])(\d)$/, "e$10$2");
  }
  return String(n);
}

/**
 * Les attributs de <html> d'un site en EUR ou en AED (attributs() de scripts/myproperties_devises.py), une espace
 * devant chacun ; rien pour un site en CHF.
 */
export function attributsTaux(site) {
  const devise = site.devise;
  const taux = site.taux || {};
  if (!["EUR", "AED"].includes(devise) || !vrai(propre(taux, devise))) return "";
  const [a, m, j] = String(taux.date).split("-");
  return ` data-devise=${guillemets(devise)} data-taux-chf=${guillemets(flottant(taux[devise]))} data-taux-date=${guillemets(`${j}.${m}.${a}`)}`;
}

const scriptDevise = (site) => (attributsTaux(site) ? '<script defer="" src="/js/myproperties-devise.js"></script>' : "");

/** La bascule FR EN : la langue courante, et un lien vers l'autre (langues() de Python). */
export function langues(cheminFr, langue) {
  return langue === "fr"
    ? `<span aria-current="true">FR</span><a href="/en${cheminFr}" hreflang="en" lang="en">EN</a>`
    : `<a href="${cheminFr}" hreflang="fr" lang="fr">FR</a><span aria-current="true">EN</span>`;
}

// ── Une écriture simple à la forme de BeautifulSoup ───────────────

// Les balises vides de html.parser (HTMLTreeBuilder.empty_element_tags) : écrites <x …/>, sans fermeture.
const VIDES = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "keygen", "link", "menuitem", "meta", "param",
  "source", "track", "wbr", "basefont", "bgsound", "command", "frame", "image", "isindex", "nextid", "spacer"]);
const ENTITES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

function desechappe(s) {
  return s.replace(/&(#x[0-9a-fA-F]+|#[0-9]+|[a-zA-Z]+);/g, (tout, e) => {
    if (e[0] === "#") return String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10));
    if (Object.hasOwn(ENTITES, e)) return ENTITES[e];
    throw new Error(`entité inattendue ${tout}`);
  });
}

/**
 * Un fragment HTML écrit par le code (la barre de tri, l'écran de bienvenue : jamais un texte du client), tel que
 * BeautifulSoup (html.parser, formateur « minimal ») le réécrit : attributs triés, noms en minuscules, attribut sans
 * valeur à valeur vide, balises vides fermées d'un « / », les autres ouvertes puis fermées, textes réécrits, blancs
 * seuls resserrés, contenu des <script> tel quel.
 */
export function commeBeautifulSoup(html) {
  const morceaux = html.split(/(<script\b[^>]*>[^]*?<\/script>|<[^>]*>)/);
  let sortie = "";
  morceaux.forEach((m, i) => {
    if (i % 2 === 0) {
      sortie += texte(desechappe(m));
      return;
    }
    const script = /^(<script\b[^>]*>)([^]*?)<\/script>$/.exec(m);
    const ouvrante = script ? script[1] : m;
    const fermante = /^<\/([a-zA-Z][\w-]*)\s*>$/.exec(ouvrante);
    if (fermante) {
      if (!VIDES.has(fermante[1].toLowerCase())) sortie += `</${fermante[1].toLowerCase()}>`;
      return;
    }
    const balisage = /^<([a-zA-Z][\w-]*)([^]*?)(\/?)>$/.exec(ouvrante);
    if (!balisage) throw new Error(`balise illisible ${ouvrante}`);
    const nom = balisage[1].toLowerCase();
    const attributs = {};
    for (const [, k, v1, v2, v3] of balisage[2].matchAll(/\s*([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'=<>`]+)))?/g)) {
      attributs[k.toLowerCase()] = desechappe(v1 ?? v2 ?? v3 ?? "");
    }
    if (VIDES.has(nom)) sortie += balise(nom, attributs, true);
    else if (script) sortie += `${balise(nom, attributs)}${script[2]}</${nom}>`;
    else sortie += balise(nom, attributs) + (balisage[3] ? `</${nom}>` : "");
  });
  return resserre(sortie);
}

// ── La fiche ──────────────────────────────────────────────────────

/** Les valeurs des marques d'une fiche (habillage/fiche.<langue>.mjs). */
export function marquesFiche(annonce, langue, site) {
  const t = tete(annonce, langue, site);
  const corps = corpsFiche(annonce, langue, {
    quartiers: site.carte_quartier ? site.quartiers || {} : {},
    autreLangue: langues(`/property/${annonce.slug}`, langue),
    accroche: site.accroche,
    lieu: lieu(annonce, site),
    mapbox: site.mapbox || null,
    domaine: site.domaine,
    logo: site.logo,
  });
  return {
    taux: attributsTaux(site),
    titre: texte(t.titre),
    canonique: guillemets(t.canonique),
    alternat_fr: guillemets(t.alternats.fr),
    alternat_en: guillemets(t.alternats.en),
    description: guillemets(t.description),
    nom: guillemets(t.nom),
    image: guillemets(t.image),
    // Un mandat confidentiel ne s'indexe pas (scripts/myproperties-annonces.py, construis).
    robots: vrai(propre(annonce, "prive")) ? '<meta content="noindex, nofollow, noarchive" name="robots"/>' : "",
    corps,
    script_devise: scriptDevise(site),
  };
}

/** La fiche d'un bien, page entière, telle que la sert le site. */
export function pageFiche(habillage, annonce, langue, site) {
  return reecrire(remplir(habillage, marquesFiche(annonce, langue, site)), site);
}

// ── L'accueil ─────────────────────────────────────────────────────

/** L'écran de bienvenue (bienvenue() de Python), à la forme de BeautifulSoup ; rien pour un site qui n'en a pas. */
export function bienvenue(site) {
  const b = site.bienvenue;
  if (!vrai(b)) return "";
  const fond = vrai(propre(b, "video"))
    ? `<video poster="/images/${b.affiche}" autoplay muted loop playsinline preload="auto" aria-hidden="true">`
      + `<source src="/videos/${b.video_mobile}" media="(max-width: 820px)" type="video/mp4">`
      + `<source src="/videos/${b.video}" type="video/mp4"></video>`
    : `<img src="/images/${b.photo}" alt="" aria-hidden="true" onerror="this.remove()"/>`;
  return commeBeautifulSoup(`
<div class="mb-bienvenue" lang="en" role="dialog" aria-modal="true" aria-labelledby="mb-bienvenue-titre" hidden>
${fond}
<div class="mb-bienvenue-bas">
<h2 id="mb-bienvenue-titre">${texte(site.phrase)}</h2>
<button type="button">${texte(BOUTON)}</button>
</div>
</div>
<script>(function(e){try{if(sessionStorage.getItem("fsp-bienvenue"))return;}catch(x){}
e.hidden=false;document.documentElement.classList.add("mb-accueilli");
var v=e.querySelector("video"),b=e.querySelector("button");
var p=v&&v.play&&v.play();if(p&&p.catch)p.catch(function(){});
b.addEventListener("click",function(){try{sessionStorage.setItem("fsp-bienvenue","1");}catch(x){}
var fin=function(){e.hidden=true;if(v)v.pause();document.documentElement.classList.remove("mb-accueilli");};
if(window.fspSortie)window.fspSortie(e,fin);else fin();});
})(document.currentScript.previousElementSibling);</script>`);
}

/**
 * Le corps de l'accueil : la barre (logo, FR EN, tri), l'écran de bienvenue, le titre, la grille, le pied.
 * biens : ceux du site (biensDuSite), chacun avec son rang d'ajout _recent (rangsRecents, calculé sur toutes les
 * annonces et tous les biens masqués, tous sites confondus) ; les mandats confidentiels n'ont pas de carte.
 */
export function corpsAccueil(biens, langue, site) {
  const publics = [...biens].filter((a) => !vrai(propre(a, "prive")));
  const prefixe = langue === "en" ? "/" : "";
  const logo = `${prefixe}${String(site.logo).replace(/^\//, "")}`;
  const cartes = parPrix(publics).map(([rang, a], place) => `\n${carte(a, langue, site, rang, place)}`).join("");
  return `
<div class="mb-haut">
<header class="mb-barre"><div class="mb-barre-dedans"><a class="mb-logo" href="./">${balise("img", { src: logo, alt: site.nomClient }, true)}</a><nav aria-label="Langue" class="mb-langue mb-langue-haut">${langues("/", langue)}</nav></div></header>
${commeBeautifulSoup(barre(langue, site.devise, typesDe(publics), transactionsDe(publics)))}
</div>${bienvenue(site)}
<main class="mb-page">
<h1 class="mb-h1">${texte(site.h1[langue])}</h1>
<div class="mb-grille">${cartes}
</div>
</main>
<footer class="mb-pied"><p>${texte(site.domaine)}</p></footer>`;
}

/** Les valeurs des marques de l'accueil (habillage/accueil.<langue>.mjs). */
export function marquesAccueil(biens, langue, site) {
  const base = `https://${site.domaine}`;
  const titre = site.titre[langue];
  return {
    taux: attributsTaux(site),
    titre: texte(titre),
    titre_meta: guillemets(titre),
    canonique: guillemets(langue === "en" ? `${base}/en/` : `${base}/`),
    alternat_fr: guillemets(`${base}/`),
    alternat_en: guillemets(`${base}/en/`),
    apercu: guillemets(`${base}${site.apercu}`),
    corps: corpsAccueil(biens, langue, site),
    script_devise: scriptDevise(site),
  };
}

/** L'accueil d'un site, page entière, tel que le sert le site. */
export function pageAccueil(habillage, biens, langue, site) {
  return reecrire(remplir(habillage, marquesAccueil(biens, langue, site)), site);
}
