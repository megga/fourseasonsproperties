#!/usr/bin/env node
// Four Seasons Properties X — convertisseur design-sync hors-script.
//
// Four Seasons Properties X est un design system statique HTML/CSS : treize pages de
// galerie écrites à la main (chacune avec une première ligne @dsCard), et
// AUCUN React. Le convertisseur React de la skill (package-build.mjs) ne
// s'applique donc pas — c'est le cas « tokens-only » de sa documentation.
// Ce script émet de façon déterministe la même disposition d'envoi que
// l'application consomme ; package-validate.mjs la vérifie ensuite.
//
// La différence avec RDC X, et elle est décisive : ici les cartes ne chargent
// pas un simple fichier de jetons, elles chargent la FEUILLE RÉELLE DU SITE
// (../../css/myproperties.c23b11dc7.css). C'est le principe fondateur du
// système — « les composants montrés ne sont pas des reconstitutions » — et
// cela veut dire que cette feuille porte à la fois les 523 jetons du :root ET
// les classes de composants. Elle est donc le _ds_bundle.css, et elle DOIT
// être dans la fermeture de styles.css : sans elle, tout design bâti avec
// Four Seasons Properties X sortirait sans style.
//
// Fermeture de design (styles.css) = tokens/tokens.css + _ds_bundle.css.
// ds.css est un habillage de galerie : il part en _preview/ds-chrome.css,
// lié par les seules cartes, et reste HORS de la fermeture.
//
// Usage : node .design-sync/build.mjs   (depuis le dossier myproperties)

import { createHash } from 'node:crypto';
import {
  copyFileSync, existsSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync,
} from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));   // .../myproperties/.design-sync
const SRC = dirname(HERE);                               // .../myproperties
const MYPROPERTIES = join(SRC, '..', '..');                      // .../templates/myproperties
const OUT = join(SRC, 'ds-bundle');
const GLOBAL = 'MyPropertiesX';

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const die = (m) => { console.error(`✗ ${m}`); process.exit(1); };

// Treize cartes. Les groupes sont ceux que portent déjà les lignes @dsCard,
// pour que l'arbre de fichiers et le volet du produit racontent la même chose.
const CARDS = [
  { file: 'index.html',      group: 'Marque',      slug: 'Overview' },
  { file: 'logo.html',       group: 'Marque',      slug: 'Logo' },
  { file: 'colors.html',     group: 'Fondations',  slug: 'Colors' },
  { file: 'typography.html', group: 'Fondations',  slug: 'Typography' },
  { file: 'spacing.html',    group: 'Fondations',  slug: 'Spacing' },
  { file: 'elevation.html',  group: 'Fondations',  slug: 'Elevation' },
  { file: 'patterns.html',   group: 'Motifs',      slug: 'Patterns' },
  { file: 'buttons.html',    group: 'Composants',  slug: 'Buttons' },
  { file: 'badges.html',     group: 'Composants',  slug: 'Badges' },
  { file: 'cards.html',      group: 'Composants',  slug: 'Cards' },
  { file: 'forms.html',      group: 'Composants',  slug: 'Forms' },
  { file: 'navigation.html', group: 'Composants',  slug: 'Navigation' },
  { file: 'icons.html',      group: 'Composants',  slug: 'Icons' },
];

// ---- remise à zéro --------------------------------------------------------
if (existsSync(OUT)) rmSync(OUT, { recursive: true, force: true });
mkdirSync(OUT, { recursive: true });
const w = (rel, data) => {
  const p = join(OUT, rel);
  mkdirSync(dirname(p), { recursive: true });
  writeFileSync(p, data);
  return p;
};

// ---- assets référencés en dur par la feuille du site ----------------------
// Trois url(../images/…) vivent dans la CSS de composants, donc dans la
// fermeture de design. On les inline en data: pour que la fermeture soit
// autonome — sinon il faudrait livrer un dossier d'images que la disposition
// d'envoi documentée ne prévoit pas.
const MIME = { '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg' };
function dataUri(file) {
  const p = join(MYPROPERTIES, 'images', file);
  if (!existsSync(p)) die(`image absente : ${p}`);
  const ext = file.slice(file.lastIndexOf('.')).toLowerCase();
  if (!MIME[ext]) die(`type d'image non géré : ${file}`);
  return `data:${MIME[ext]};base64,${readFileSync(p).toString('base64')}`;
}

// ---- _ds_bundle.css : la feuille réelle du site ---------------------------
const SITE_CSS = 'myproperties.c23b11dc7.css';
const FOCUS_CSS = 'myproperties-focus.css';
let siteCss = readFileSync(join(MYPROPERTIES, 'css', SITE_CSS), 'utf8');
const focusCss = readFileSync(join(MYPROPERTIES, 'css', FOCUS_CSS), 'utf8');

// polices : ../fonts/ → ./fonts/ (la feuille atterrit à la racine du bundle)
if (!siteCss.includes('../fonts/')) die(`${SITE_CSS} : aucune url(../fonts/…) — la disposition a changé`);
siteCss = siteCss.replaceAll('../fonts/', './fonts/');

// images : inline
const imgRefs = [...siteCss.matchAll(/url\((['"]?)\.\.\/images\/([^)'"]+)\1\)/g)];
if (imgRefs.length !== 3) die(`${SITE_CSS} : ${imgRefs.length} url(../images/…) attendues 3 — vérifier avant d'inliner`);
for (const [full, , file] of imgRefs) {
  siteCss = siteCss.replace(full, `url("${dataUri(file)}")`);
}
if (siteCss.includes('../images/')) die(`${SITE_CSS} : des url(../images/…) subsistent`);

const bundleCss =
  `/* Four Seasons Properties X — CSS de composants.\n` +
  `   Ce n'est pas une reconstitution : c'est ${SITE_CSS}, la feuille que sert\n` +
  `   fourseasonsproperties.ch, suivie de ${FOCUS_CSS}. Elle porte les 523 jetons du\n` +
  `   :root ET toutes les classes de composants. Les url() de polices sont\n` +
  `   réécrites vers ./fonts/ et les trois images de composant sont inlinées,\n` +
  `   pour que la fermeture de design soit autonome. */\n` +
  siteCss + '\n' + focusCss;
w('_ds_bundle.css', bundleCss);

// ---- polices --------------------------------------------------------------
const fontsDir = join(MYPROPERTIES, 'fonts');
const FONTS = readdirSync(fontsDir).filter((f) => /\.(woff2?|ttf|otf)$/i.test(f));
if (!FONTS.length) die('aucune police trouvée');
mkdirSync(join(OUT, 'fonts'), { recursive: true });
for (const f of FONTS) copyFileSync(join(fontsDir, f), join(OUT, 'fonts', f));

// ---- tokens/tokens.css ----------------------------------------------------
// L'extrait de jetons documenté. Il n'est chargé par aucune carte (la source de
// vérité est le :root de la feuille du site), mais il est la couche lisible de
// l'API d'écriture, donc il part dans tokens/ et entre dans la fermeture.
let tokensCss = readFileSync(join(SRC, 'tokens.css'), 'utf8');
if (!tokensCss.includes('../../fonts/')) die('tokens.css : aucune url(../../fonts/…) — la disposition a changé');
tokensCss = tokensCss.replaceAll('../../fonts/', '../fonts/');
w('tokens/tokens.css', tokensCss);

// ---- ds.css → _preview/ds-chrome.css (hors fermeture) ---------------------
const dsChrome = readFileSync(join(SRC, 'ds.css'), 'utf8');
w('_preview/ds-chrome.css', dsChrome);

// ---- images des cartes → _preview/images/ ---------------------------------
const cardImgs = new Set();
for (const c of CARDS) {
  const raw = readFileSync(join(SRC, c.file), 'utf8');
  for (const m of raw.matchAll(/(?:src|href)="\.\.\/\.\.\/images\/([^"]+)"/g)) cardImgs.add(m[1]);
}
for (const f of cardImgs) {
  const from = join(MYPROPERTIES, 'images', f);
  if (!existsSync(from)) die(`image de carte absente : ${from}`);
  mkdirSync(join(OUT, '_preview', 'images'), { recursive: true });
  copyFileSync(from, join(OUT, '_preview', 'images', f));
}

// ---- styles.css : la fermeture de design ----------------------------------
const stylesCss = `/* Four Seasons Properties X — l'entrée de style que reçoit tout design bâti avec ce
   système. La fermeture porte deux couches, dans cet ordre :

     tokens/tokens.css   la couche lisible de l'API d'écriture — les 523 jetons
                         extraits du :root, en trois étages (core, globals,
                         components). Repeindre la marque = --globals--accent-color.
     _ds_bundle.css      la feuille réelle du site : les mêmes jetons, faisant
                         foi, PLUS toutes les classes de composants (.input,
                         .primary-button, .card, .badge…) et l'anneau de focus.

   ds.css n'est volontairement PAS importé : c'est l'habillage des pages de
   galerie, pas du produit. Il part en _preview/ds-chrome.css et n'est lié que
   par les cartes. */
@import "./tokens/tokens.css";
@import "./_ds_bundle.css";
`;
w('styles.css', stylesCss);

// ---- _ds_bundle.js : bundle vide (aucun React dans ce système) ------------
const bundleMeta = { namespace: GLOBAL, components: [], sourceHashes: {}, inlinedExternals: [] };
const bundleJs = `/* @ds-bundle: ${JSON.stringify(bundleMeta).replace(/\*\//g, '*\\/')} */
(function(){ if (typeof window !== "undefined") { window[${JSON.stringify(GLOBAL)}] = window[${JSON.stringify(GLOBAL)}] || {}; } })();
`;
w('_ds_bundle.js', bundleJs);

// ---- cartes ---------------------------------------------------------------
const LINKS_RE = new RegExp(
  `<link rel="stylesheet" href="\\.\\./\\.\\./css/${SITE_CSS.replace(/\./g, '\\.')}">\\s*\\n` +
  `<link rel="stylesheet" href="\\.\\./\\.\\./css/${FOCUS_CSS.replace(/\./g, '\\.')}">\\s*\\n` +
  `<link rel="stylesheet" href="ds\\.css">`,
);
const NEW_LINKS =
  '<link rel="stylesheet" href="../../../styles.css">\n' +
  '<link rel="stylesheet" href="../../../_preview/ds-chrome.css">';

const renderHashes = {};
for (const c of CARDS) {
  const raw = readFileSync(join(SRC, c.file), 'utf8');
  if (!/^<!--\s*@dsCard\s+group="/.test(raw)) die(`${c.file} : la première ligne n'est pas un @dsCard`);
  if (!LINKS_RE.test(raw)) die(`${c.file} : bloc <link> introuvable — la structure de la carte a changé`);
  let html = raw.replace(LINKS_RE, NEW_LINKS);
  html = html.replaceAll('../../images/', '../../../_preview/images/');
  if (/(?:src|href)="\.\.\/\.\.\/(?:css|images)\//.test(html)) die(`${c.file} : des chemins ../../ subsistent`);
  const dir = `components/${c.group}/${c.slug}`;
  w(`${dir}/${c.slug}.html`, html);
  renderHashes[c.slug] = sha256(html).slice(0, 16);
  w(`${dir}/${c.slug}.prompt.md`, promptFor(c, raw));
}

// ---- README ---------------------------------------------------------------
const headerPath = join(HERE, 'conventions.md');
const header = existsSync(headerPath) ? readFileSync(headerPath, 'utf8').trimEnd() + '\n\n' : '';
w('README.md', header + buildReadme());

// ---- ancres + sentinelle --------------------------------------------------
const styleSha = sha256(stylesCss + tokensCss + bundleCss + dsChrome);
const bundleSha12 = sha256(readFileSync(join(OUT, '_ds_bundle.js'))).slice(0, 12);
w('_ds_sync.json', JSON.stringify({
  shape: 'package',
  offScript: true,
  styleSha,
  bundleSha12,
  renderHashes,
  keyRecipe: 'sha256(html final de la carte).slice(0,16)',
}, null, 2) + '\n');
w('_ds_needs_recompile', JSON.stringify({ by: 'design-sync-cli' }) + '\n');
w('.ds-build-meta.json', JSON.stringify({
  shape: 'package', componentCount: CARDS.length, globalName: GLOBAL, offScript: true,
}, null, 2) + '\n');

console.error(
  `✓ ds-bundle : ${CARDS.length} cartes, ${FONTS.length} polices, ${cardImgs.size} images de carte → ${OUT}`,
);

// ---------------------------------------------------------------------------
function meta(raw) {
  const first = raw.split('\n', 1)[0];
  return {
    name: /name="([^"]*)"/.exec(first)?.[1] ?? '',
    subtitle: /subtitle="([^"]*)"/.exec(first)?.[1] ?? '',
  };
}

function promptFor(c, raw) {
  const { name, subtitle } = meta(raw);
  const intro = {
    Overview: "La carte du système : les principes, les fichiers, les règles verrouillées et les dettes ouvertes de Four Seasons Properties X.",
    Logo: "Le logo complet et le monogramme, en mode clair et sombre, plus favicon et webclip — six fichiers, leurs tailles et leurs interdits.",
    Colors: "La palette : 46 couleurs brutes, 37 jetons sémantiques, 14 contrastes mesurés et trois échecs nommés.",
    Typography: "Gambetta pour les titres, Poppins pour le texte. Dix crans sur quatre ruptures, h1–h6 et trois paragraphes.",
    Spacing: "L'échelle de 16 crans — non ordonnée — plus les gouttières, marges, rayons, filets et conteneurs.",
    Elevation: "Huit utilitaires d'ombre nommés, douze couleurs d'ombre, et les 21 recettes que les composants écrivent vraiment.",
    Patterns: "La grille de carrés, motif signature du système : 18 fichiers, un module de 346 px, 31 ancrages, 17 paires réellement posées.",
    Buttons: "Trois rangs, trois tailles, deux modes, plus les boutons-icône et le bouton rond.",
    Badges: "Quatre rangs sur le papier, une seule employée sur le site — et la pastille de statut d'un bien.",
    Cards: "22 jetons de carte, et la carte de bien disséquée bloc par bloc.",
    Forms: "Le champ en pilule, l'aire de texte, la case, le radio, l'interrupteur, la barre de recherche et les deux messages d'état.",
    Navigation: "La barre flottante, les filtres, le menu mobile et la pagination — la pièce la plus hors-système.",
    Icons: "Trois polices auto-hébergées, 444 glyphes, cinq réellement employés — et les SVG qui court-circuitent le système.",
  }[c.slug] ?? name;
  return `${intro}\n\n` +
    `**${name}** — ${subtitle}\n\n` +
    `Styler avec les classes réelles du site (\`.input\`, \`.primary-button\`, \`.card\`, ` +
    `\`.badge\`…) et les jetons \`var(--core--*)\`, \`var(--globals--*)\`, \`var(--components--*)\`. ` +
    `Charger \`styles.css\` : il importe les jetons puis la feuille de composants. ` +
    `Cette carte est du HTML réel rendu par la feuille du site — lire son balisage pour ` +
    `les classes et la structure exactes. Voir \`README.md\` pour le vocabulaire complet.\n`;
}

function buildReadme() {
  const rows = CARDS.map((c) => {
    const { name } = meta(readFileSync(join(SRC, c.file), 'utf8'));
    return `| ${c.group} | ${name || c.slug} | \`components/${c.group}/${c.slug}/${c.slug}.html\` |`;
  }).join('\n');
  return `# Four Seasons Properties X

Le design system de **fourseasonsproperties.ch**, extrait du site tel qu'il tourne dans
\`templates/myproperties\`. **Rien n'est inventé, rien n'est redessiné** : chaque valeur
vient de la feuille que sert le site, et ce qui est cassé est écrit.

Four Seasons Properties X est un système de **jetons + CSS**, pas une bibliothèque de
composants React. \`_ds_bundle.js\` est délibérément vide : il n'y a rien à
importer en JS. Les designs se stylent avec les classes et les jetons que
\`styles.css\` met à disposition.

## Cartes

| Groupe | Carte | Chemin |
|---|---|---|
${rows}

## Les trois étages de jetons

Tous dans \`tokens/tokens.css\`, et redéclarés — faisant foi — par \`_ds_bundle.css\`.

- **core** — les primitives. Le seul endroit où un hexadécimal, un px ou un em
  est saisi en dur (46 couleurs).
- **globals** — le sens. 67 jetons, qui ne pointent que vers core.
- **components** — les contrats par composant. 267 jetons.

Repeindre la marque = changer \`--globals--accent-color\`. Une ligne, jamais un
chercher-remplacer.
`;
}
