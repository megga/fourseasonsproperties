# Notes au bureau : la toile libre de la maquette

Décision de Julien, 14.12.2026 : le bureau des Notes suit la maquette « Notes, version bureau »
(https://claude.ai/artifact/RK5mce8cApcgZikd3W1guM, version 1797280036-feeb). L'iPhone garde sa liste.

## Ce que fait la maquette et que la prod n'a pas

La prod range les notes en colonnes (`app/notes.js`, `toileBureau`, `grilleStable`) et la table `notes`
ne garde aucune position. La maquette pose chaque note à un endroit choisi, sur une toile sans bord.

| Geste ou élément | Maquette |
|---|---|
| Position et taille | chaque note a `x`, `y`, `w` (260 par défaut), `h` (200, ajustée au texte) |
| Nouvelle note | au centre de la partie visible, décalée de 28 × 24 px par note pour ne pas s'empiler |
| Double-clic sur le fond | une note posée sous le pointeur |
| Déplacer | glisser la carte |
| Redimensionner | poignée en bas à droite de la carte |
| Se déplacer sur la toile | molette ou pavé, espace + glisser, bouton du milieu |
| Zoom | Ctrl ou Cmd + molette (vers le pointeur), barre « − 100 % + » en bas à droite, de 25 % à 200 % |
| Tout voir | cadre toutes les notes, zoom 100 % au plus |
| Ranger | remet les notes en rangées (épinglées d'abord), puis Tout voir |
| Lasso | glisser sur le fond choisit les notes touchées |
| Groupes | un cadre teinté autour de ses notes, nom au-dessus ; replié, une pile posée à sa place (`px`, `py`) ; on déplace le groupe par son nom |
| Recherche et filtres | les notes écartées restent en place, à 18 % d'opacité |
| Épinglée | passe au-dessus des autres cartes |

## Hors de ce chantier, à trancher

La maquette a aussi la couleur d'une note, la taille du texte, les photos et documents joints,
Annuler et Rétablir (Cmd + Z), Dupliquer en lot (Cmd + D). La prod n'a rien de cela. Chacun est un
chantier à part, avec ses colonnes et ses routes ; je propose de les laisser pour après la toile.

## Ce qui change

Base (D1, `notes-d1.mjs`). Colonnes `x`, `y`, `w`, `h` (INTEGER, NULL tant que la note n'a pas
de place) sur `notes`, et `px`, `py` sur `notes_groupes`, ajoutées au premier appel comme
`notes.groupe`. Une route qui enregistre les places de plusieurs notes en un batch, sans toucher
à `version` : déplacer une note ne doit pas faire échouer une écriture de texte en cours.

Gestion (`app/notes.js`, `app/notes.css`). Le bureau devient la toile de la maquette. La vue
(position et zoom) reste dans le navigateur, propre à chaque écran. Le réglage
« Pleine largeur / Parmi les notes » disparaît du bureau.

Notes sans place. Les notes déjà là, et celles qu'Alix crée depuis WhatsApp, arrivent sans `x` ni
`y`. À l'ouverture, la gestion les range comme le bouton Ranger, à la suite des notes placées, et
enregistre leurs places.

Version : V2.11.0 dans la page Versions, en Nouveauté et Fix.

## Décisions ouvertes

1. Tranché par Julien le 14.12.2026 : la toile seule. Couleur, taille du texte, photos et documents,
   Annuler et Rétablir, Dupliquer en lot restent hors du chantier.
2. Tranché le 14.12.2026 : les places dans D1, les mêmes sur tous les écrans de Greg.
3. Tranché le 14.12.2026 : une note d'Alix arrivée pendant que la toile est ouverte se pose en haut
   à droite de la vue (x = largeur visible − 320, y = 70, ramenés à la toile), comme la démo de la maquette.

## Contrat entre la base et la toile

`notes` : colonnes `x`, `y`, `w`, `h` (INTEGER, NULL par défaut), ajoutées au premier appel si elles
manquent. `notes_groupes` : `px`, `py` (INTEGER, NULL). Bornes : `x`, `y`, `px`, `py` entre −1 000 000
et 1 000 000 ; `w` entre 160 et 1 200 ; `h` entre 100 et 6 000. Hors bornes ou non entier : 400.

Lecture : chaque note rendue par les routes porte `x`, `y`, `w`, `h` (null si pas de place),
chaque groupe porte `px`, `py`.

`POST /notes` accepte `x`, `y`, `w`, `h` facultatifs (la note naît à sa place).

`PUT /notes/places`, corps `{ "notes": [{ "id", "x", "y", "w", "h" }], "groupes": [{ "id", "px", "py" }] }`,
jusqu'à 500 éléments en tout. Un seul batch. Chaque note touchée prend un nouveau `rev` (la relecture
`GET /notes?depuis=` porte donc les places aux autres écrans), mais ni `version` ni `modifie_le` ne
bougent : déplacer une note ne fait pas échouer une écriture de texte en cours, et ne change ni sa date
ni le tri « plus récent ». Les notes à la corbeille, d'un autre courtier ou inconnues sont ignorées.
Réponse `{ "notes": [...], "groupes": [...] }` avec les lignes écrites.
