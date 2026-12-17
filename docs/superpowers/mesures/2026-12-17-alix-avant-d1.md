# Alix avant D1 : le point de départ

Mesures du 17.12.2026, avant la phase 1 du plan `2026-12-17-tout-cloudflare-multi-client.md`. À refaire de la même façon après la bascule.

## Une lecture des annonces par GitHub

`gestion/depot.mjs` (`lire`) fait trois appels : la tête de la branche, le dossier `config/`, puis le blob du fichier des annonces (2 749 207 octets). Mesuré depuis Genève avec `lire-github.mjs` (ce dossier), 10 lectures après 2 de chauffe :

| Étape | Médiane |
|---|---|
| Tête de branche | 271 ms |
| Dossier `config/` | 206 ms |
| Blob | 814 ms |
| Décodage et `JSON.parse` | 4 ms |
| Total | 1 297 ms (max 1 615 ms) |

Chaque outil d'Alix qui passe par la gestion paie au moins une lecture ; une écriture en paie une de plus, plus 5 à 6 appels pour le commit. Depuis le worker, le trajet vers GitHub diffère : la mesure à refaire après la bascule est celle des outils ci-dessous, pas ce script.

Cible après la phase 1 : une requête D1, quelques dizaines de millisecondes, et une seule ligne quand l'outil ne vise qu'une annonce.

## Les outils d'Alix, sur 7 jours

Suivi du socle (`/atelier/clients/four-seasons-properties/suivi?jours=7`), du 10.12 au 17.12.2026 : 135 tours, aucun en échec. Délai de réponse : médiane 35 s, p95 127 s. La lecture du message : médiane 5,3 s.

| Outil | Appels | Échecs | Durée moyenne |
|---|---|---|---|
| `fiche_pdf` | 48 | 9 | 30,2 s |
| `preparer_annonce` | 26 | 6 | 16,5 s |
| `creer_annonce` | 16 | 0 | 29,4 s |
| `photos_du_pdf` | 15 | 1 | 52,1 s |
| `lire_pdf` | 13 | 0 | 24,5 s |
| `clients_pour_bien` | 7 | 0 | 3,3 s |
| `chercher_biens` | 6 | 0 | 4,8 s |
| `lister_annonces` | 5 | 0 | 1,6 s |
| `voir_annonce` | 4 | 0 | 1,7 s |
| `ajouter_photos` | 3 | 1 | 8,2 s |
| `modifier_annonce` | 1 | 0 | 1,4 s |

Ce que D1 change, et ce qu'il ne change pas. `lister_annonces`, `voir_annonce`, `modifier_annonce` et `chercher_biens` passent presque tout leur temps dans la lecture GitHub : ils devraient tomber sous la demi-seconde. `creer_annonce` et `ajouter_photos` gagnent la lecture et le commit, mais gardent l'envoi des photos dans R2. `fiche_pdf`, `photos_du_pdf`, `lire_pdf` et `preparer_annonce` passent leur temps dans le rendu du PDF et dans le modèle : D1 n'y change presque rien.

## Le délai de mise en ligne d'un geste d'Alix

Pour chacun des commits « par Alix (WhatsApp) » sur main depuis le 06.12.2026 : le temps entre le commit et la fin du premier déploiement réussi de Genève parti après lui.

| Période | Commits | Médiane | Min | Max |
|---|---|---|---|---|
| 06.12 au 16.12 | 73 | 10 min 26 s | 3 min 53 s | 66 min |
| Depuis la PR #215 (15.12, 9 h 35) | 12 | 9 min 28 s | 4 min 54 s | 14 min 16 s |

La PR #215 promettait 2 à 3 minutes. L'écart vient des rafales : chaque nouveau commit annule le déploiement en cours (4 déploiements d'Alix sur 5 annulés dans les titres de runs), et le geste attend la fin du dernier. Sur 73 commits : 34 de photos, 22 d'annonces, 14 de documents, 3 de vidéos.

Cible après la phase 2 : moins de 5 secondes, rafale ou pas.
