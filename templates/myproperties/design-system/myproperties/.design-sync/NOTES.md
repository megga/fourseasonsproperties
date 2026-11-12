# Four Seasons Properties X — notes de synchronisation

Forme « package », **hors-script** : pas de React, pas de Storybook, pas de build
applicatif. Le convertisseur React de la skill (`package-build.mjs`) ne s'applique
pas — c'est le cas « tokens-only » de sa documentation. Le convertisseur est
`.design-sync/build.mjs`, écrit à la main, sur le modèle de RDC X.

## État

- **Synchronisé le 31/08/2026** vers le projet **Four Seasons Properties X**
  (`6eb1d12d-2630-49e8-ab24-d93c426f1ea9`), épinglé dans `config.json`. 13 cartes,
  79 fichiers, 1,9 Mo. `package-validate.mjs` sort 0.
- Les synchros suivantes visent ce projet et passent par le chemin **atomique**
  (le `projectId` est épinglé avant le run).
- **Avant cette synchro**, le projet contenait 273 fichiers bruts poussés à la main
  (`design-system/myproperties/**`, `css/**`, `fonts/**`, `images/**`) : des cartes
  sans fermeture de style, sans ancre. Ce run les a supprimés (`css/**`,
  `design-system/**`, `images/**`) et les a remplacés par la disposition d'envoi
  réelle. Ne pas les recréer.
- **Re-synchro incrémentale vérifiée le même jour.** Après rebase sur deux commits
  amont (`c146681c`, `f834820c`), `f834820c` corrigeait le texte de `index.html` et
  `patterns.html` sur `bg-shape-v24`. Reconstruction : `renderHashes` a désigné
  exactement `Overview` et `Patterns`, `styleSha` inchangé. Deux fichiers renvoyés,
  onze intacts — l'ancre fait son travail, ne pas tout re-pousser par réflexe.
- Précédents utiles, même forme hors-script : **RDC X**
  (`e41ea568-8fda-4e00-aeba-192c47d67f72`) et **CIUGU X**
  (`08c00d75-309a-4632-a7eb-ddc101dd0c43`).

## Construire

```
cd templates/myproperties/design-system/myproperties
node .design-sync/build.mjs                    # → ds-bundle/ (gitignoré)
node .ds-sync/package-validate.mjs ./ds-bundle
```

## Ce qui distingue ce système de RDC X — et qui compte

RDC X ne livre que des jetons ; ici les cartes chargent **la feuille réelle du site**
(`../../css/myproperties.c23b11dc7.css`). C'est le principe fondateur du système
(« les composants montrés ne sont pas des reconstitutions »), et la conséquence est
structurelle : cette feuille porte à la fois les jetons du `:root` **et** toutes les
classes de composants. Elle est donc le `_ds_bundle.css`, et elle **doit** être dans
la fermeture de `styles.css`. Sans elle, tout design bâti avec Four Seasons Properties X sort
sans style — le volet montrerait des cartes correctes et l'agent produirait du nu.

- `tokens.css` est un **extrait de documentation** : aucune carte ne le charge, la
  source de vérité est le `:root` de la feuille du site. Il part quand même dans
  `tokens/` (couche lisible de l'API) et entre dans la fermeture.
- `ds.css` est un habillage de galerie (`.ds-*` uniquement) : il part en
  `_preview/ds-chrome.css`, lié par les seules cartes, **hors** fermeture.

## Réécritures faites par le convertisseur

| Quoi | De | Vers |
|---|---|---|
| polices, feuille du site | `../fonts/` | `./fonts/` |
| polices, tokens.css | `../../fonts/` | `../fonts/` |
| images des cartes | `../../images/` | `../../../_preview/images/` |
| feuilles des cartes | le bloc de 3 `<link>` | `styles.css` + `_preview/ds-chrome.css` |

Les **trois** `url(../images/…)` de la feuille de composants sont **inlinées en
data:** (2 SVG + 1 PNG de 29 ko) : la disposition d'envoi documentée ne prévoit pas
de dossier `images/` à la racine, et la fermeture doit être autonome. Le
convertisseur échoue si le compte n'est plus 3 — c'est voulu.

Seules les **31 images réellement référencées** par les cartes sont livrées
(`_preview/images/`), pas les 243 du site : 616 ko au lieu de 12 Mo.

## Outils

- Playwright **1.61.1** épingle chromium **1228**, déjà en cache — aucun
  téléchargement. Sur macOS le cache est `~/Library/Caches/ms-playwright/`
  (**pas** `~/.cache`). Builds présents : 1223, 1228, 1234.
- `.ds-sync/` ne contient que `playwright` : `esbuild`/`ts-morph` sont inutiles ici
  (pas de bundle JS à construire, pas de `.d.ts` à parser). D'où les deux lignes
  `skipped` bénignes de validate.

## Known render warns

Vérifiées et légitimes — une warn absente de cette liste est nouvelle, il faut la
regarder.

- **`[RENDER_THIN]` sur `Forms` — « variants render identically ».** La page montre
  volontairement le même champ en pilule dans ses états voisins (repos, rempli,
  `.small`, `.icon-left`) : deux panneaux `ds-split` qui se ressemblent, c'est le
  propos de la page. `bad: false`, 605 ko de PNG, 4581 px de haut, aucune erreur.

## Risques de re-synchro

- **Le nom de la feuille du site porte un hash de contenu**
  (`myproperties.c23b11dc7.css`), codé en dur dans `build.mjs` (`SITE_CSS`). Si le
  site est reconstruit, le nom change et le build échoue bruyamment — c'est le
  comportement voulu, mais il faudra mettre à jour la constante *et* le
  `LINKS_RE` qui la cite.
- **La liste `CARDS` est écrite à la main.** Une 14ᵉ page de galerie n'est pas
  ramassée toute seule : ajouter sa ligne (`file`, `group`, `slug`) et son intro
  dans `promptFor()`.
- **`LINKS_RE` exige les trois `<link>` exactement dans l'ordre actuel.** Réordonner
  ou en ajouter un dans une carte casse le build (volontairement).
- **Les polices sont ramassées par `readdir`** sur `templates/myproperties/fonts` : tout
  fichier `.woff/.woff2/.ttf/.otf` ajouté là partira dans le bundle, employé ou non.
- **`conventions.md` cite 36 classes et 6 jetons**, tous vérifiés contre
  `_ds_bundle.css` au moment de ce run. Si la feuille du site change, revalider :
  deux noms inventés (`.property-card`, `.blog-card`) et un jeton
  (`--components--buttons--primary-button--bg-color`) ont été retirés à ce contrôle.
- **`scripts/myproperties-a11y.py` touche la feuille du site.** Le correctif « interrupteur »
  ajoute 48 lignes à `css/myproperties.c23b11dc7.css`, qui est la source du
  `_ds_bundle.css`. Toute passe du script fait donc bouger le `styleSha` : il faut
  reconstruire et renvoyer `_ds_bundle.css` + l'ancre. Les planches, elles, ne
  bougent pas — vérifié le 31/08/2026 : `styleSha` changé, zéro `renderHash` changé.
- **Non vérifié :** le rendu réel dans le volet Design System de claude.ai — seules
  les captures locales headless ont été contrôlées.
