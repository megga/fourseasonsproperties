# Envoyer un bien depuis Match : le parcours

Complète `2026-12-24-envoyer-depuis-match-design.md`. Le designer redessine la maquette d'après ce texte, puis le développeur code. Noms et numéros fictifs. Tout texte visible nouveau est « à valider » par Julien (liste à la fin).

## Retenu pour la première version (24.12.2026)

Ces choix priment sur le reste du document.

- Aucune proposition de numéro trouvé ailleurs : l'écran 5 et le cas C ne se dessinent ni ne se codent. Le champ est prérempli par la fiche du client, sinon vide.
- Client dont la fiche dit « Contact direct : Non » : pas de bouton « Envoyer » sur la ligne, et la gestion refuse l'envoi. L'écran 8 et le cas I ne se dessinent ni ne se codent.
- La maquette du 24.12.2026 (docs/myproperties/maquette-envoi-match/, 11 écrans) est validée par Julien, avec « Déjà envoyé » à la place de « Valider » et les textes qu'elle montre. Les textes qu'elle ne montre pas restent à valider.
- « Accord manquant » s'écrit sous le texte de la case, comme dans la maquette.
- Au téléphone, dans « Modifier le contact », le champ « Téléphone » prend toute la largeur : la maquette y coupe la fin du numéro.
- Tout le reste du parcours vaut.

## Le parcours en bref

Toucher « Envoyer » à côté du client ouvre une feuille : son nom, son numéro déjà dans le champ, le message. Toucher « Envoyer » dans la feuille le fait partir. Deux gestes quand tout est connu.

Quatre règles tiennent tout le parcours :

1. Le titre de la feuille est la personne qui reçoit le message. Le numéro est juste dessous, toujours dans le même champ, modifiable d'un appui.
2. Seul un numéro de la fiche du client est mis d'avance dans le champ. Un numéro trouvé ailleurs se propose sous le champ, avec sa source, et n'y entre que si le courtier le touche.
3. La ligne du client garde les deux mêmes boutons aux mêmes places tant que rien n'est parti. Corriger et renvoyer, c'est retoucher « Envoyer ».
4. Rien ne part sans que le message ait été affiché.

## Gestes, cas par cas

Comptés depuis le bien ouvert, au téléphone. Depuis la liste de Match, un de plus pour ouvrir le bien.

| Cas | Suite des gestes | Nombre |
|---|---|---|
| A. Numéro et accord connus | Envoyer, Envoyer | 2 |
| B. Numéro connu, premier envoi | Envoyer, case de l'accord, Envoyer | 3 |
| C. Numéro proposé, premier envoi | Envoyer, la proposition, case, Envoyer | 4 |
| D. Numéro absent, tapé ou collé | Envoyer, taper le numéro, case, Envoyer | 3 et la saisie |
| E. Numéro absent, pris dans les contacts de l'iPhone | Envoyer, Préremplir le contact, Autre contact, la personne, case, Envoyer | 6, rien à taper |
| F. Numéro mal écrit | Envoyer refuse et mène au champ, corriger, Envoyer | 2 de plus, avec la correction |
| G. Refusé par WhatsApp | Envoyer sur la ligne, corriger, Envoyer | 2 et la correction |
| H. Repli sur le WhatsApp du courtier | Envoyer sur la ligne, Ouvrir WhatsApp, puis envoyer dans WhatsApp | 2 et 1 dans WhatsApp |
| I. Client venu par un partenaire | Envoyer, Ouvrir WhatsApp, puis choisir et envoyer dans WhatsApp | 2, et 1 ou 2 dans WhatsApp |

C, D et E n'arrivent qu'une fois par client : ensuite, c'est A.

### L'aperçu à chaque fois

Oui. Un message parti ne se rattrape pas, et la feuille est la seule confirmation : pas de « Êtes-vous sûr ? » après elle. Un envoi en un geste ferait partir le bien au mauvais client sur un doigt qui glisse, car les boutons de deux clients sont proches.

Au téléphone, le bouton « Envoyer » de la feuille peut tomber au même endroit que celui de la ligne. Un double appui enverrait sans avoir lu. Le bouton de la feuille ignore donc tout appui pendant la première demi-seconde, sans changer d'aspect.

## Les réponses aux huit questions

### 1. Numéro connu

Un seul champ, « Téléphone », déjà rempli au format international : « +41 79 000 11 11 ». Toucher le champ le modifie sur place. Pas de crayon, pas de second écran, pas de liste d'indicatifs.

`champTel` (`app/socle.js:350`) ne convient pas : il ajoute une liste de trente-sept pays, et il abîme un numéro sans indicatif. Essayé sur un numéro fictif, « 079 000 11 11 » devient « +41 » et « 90001111 ». Il faut un lecteur de numéro unique :

| Écrit dans la fiche ou tapé | Dans le champ | État |
|---|---|---|
| +41 79 000 11 11, 0041 79…, +41 (0)79… | +41 79 000 11 11 | prêt |
| 079 000 11 11, 0790001111 (075 à 079, dix chiffres) | +41 79 000 11 11 | prêt |
| +33 6 00 00 00 00, +33 06 00 00 00 00 | +33 6 00 00 00 00 | prêt |
| 06 00 00 00 00, 022 000 11 11 | tel quel | Indicatif manquant |
| 07 81 00 11 11 (écrit deux par deux, à la française) | tel quel | Indicatif manquant |
| 079 000 11, ou deux numéros dans le champ | tel quel | Numéro non valide |

La conversion se voit : dès que le courtier quitte le champ, « 079… » devient « +41 79… ». Un numéro français écrit d'un bloc (« 0781001111 ») reste ambigu et passe en +41. Il n'arrive prêt à partir que lors d'un premier envoi, où la case de l'accord, juste sous le numéro, oblige encore à s'arrêter.

À l'envoi, la fiche du client garde le numéro international. L'envoi suivant ne redemande rien, et « Écrire sur WhatsApp » apparaît dans la fiche, où il manque pour un numéro national (`app/vues.js:370`).

### 2. Numéro absent

**Ce que le code sait déjà.**

| Source | Ce qui relie au client | Verdict |
|---|---|---|
| Visiteur WhatsApp ajouté aux contacts, par Alix ou depuis « À traiter » | le numéro est écrit dans la fiche à sa création | sûr, donc prérempli |
| Autre recherche du même courtier, même prénom et même nom | le nom | se propose |
| Demande du site | le nom tapé par la personne et son numéro | se propose |
| Propriétaire d'un bien, même prénom et même nom | le nom, saisi par le courtier | se propose |
| Journal WhatsApp d'Alix | le nom du profil, choisi par un inconnu | non |
| Partenaires | c'est le numéro du partenaire | non, jamais pour le client |
| Notes | un numéro dans une phrase peut être celui de n'importe qui | non |

Les rapprochements d'Alix partent aujourd'hui du numéro pour trouver le client (`alix-traiter.mjs:372` et `:828`). Sans numéro dans la fiche, ils ne servent pas ici : il reste le nom, et un nom ne prouve pas la personne.

**Le risque d'une proposition fausse.** La recherche d'un client partirait chez un autre. D'où ces règles :

- prénom et nom tous deux présents et identiques, sans tenir compte des accents ni des majuscules ; jamais un nom de famille seul ;
- rien si deux contacts du courtier différents portent ce nom, sauf s'ils sont deux recherches avec le même numéro ;
- rien si le numéro est déjà celui d'un contact d'un autre nom ou d'un partenaire du carnet ;
- deux propositions au plus ; au-delà, aucune ;
- la proposition se touche ; elle n'est jamais mise d'avance dans le champ. Sa source est écrite dessous.

**À mesurer avant de coder les propositions** : combien de clients de Match sans numéro ont une proposition selon ces règles. Aucune : elles ne se codent pas, le reste du parcours tient sans elles.

**Ce que fait le téléphone.**

- iPhone, Safari : toucher un champ vide montre « Préremplir le contact » au-dessus du clavier, puis « Autre contact » et la fiche de la personne ([guide d'Apple](https://support.apple.com/fr-ch/guide/iphone/iphccfb450b7/ios)). La page n'a rien à coder, sauf `autocomplete="tel"` : la maquette a `off`, qui dit l'inverse. À vérifier sur un vrai iPhone : que cela marche avec un seul champ, dans la gestion posée sur l'écran d'accueil, et ce qui se passe quand la personne a deux numéros.
- Le même clavier peut proposer au courtier son propre numéro. La gestion ne connaît pas ce numéro, le socle oui : c'est lui qui le refuse, et la feuille affiche « Votre numéro ».
- Le sélecteur de contacts du web (`navigator.contacts`) n'est pas ouvert par défaut dans Safari sur iPhone ([Can I use](https://caniuse.com/mdn-api_contactsmanager)). Chrome sur Android l'a. Hors de la première version, à revoir si un courtier est sur Android.
- Coller un numéro copié dans Contacts ou WhatsApp marche si le lecteur retire les signes invisibles qui l'entourent parfois.

Une fiche contact partagée à Alix sur WhatsApp ne se lit pas encore (`noyau/whatsapp.py:26` du socle). Alix sait déjà écrire le téléphone d'un client dans sa recherche quand le courtier le lui dit.

### 3. Client venu par un partenaire

Quand la fiche dit « Contact direct : Non », le message ne part jamais au client, même si son numéro est là : ce serait passer par-dessus le partenaire. Il ne part pas non plus au partenaire par le modèle, qui dit « la recherche que vous avez confiée », ce qui serait faux.

La feuille s'ouvre donc au nom du partenaire et mène au WhatsApp du courtier, avec un texte prêt. Si le partenaire est dans le carnet sous exactement ce nom, une seule fois et avec un numéro, sa conversation s'ouvre. Sinon WhatsApp demande à qui l'envoyer.

« Contact direct » non renseigné vaut oui : c'est le cas d'une fiche remplie vite, et le champ est derrière « Plus de critères ».

### 4. L'accord du client

Une case dans la feuille, « Accepte les messages WhatsApp », sous le numéro, au premier envoi seulement. Jamais cochée d'avance. Cochée, elle se garde avec sa date dans la fiche du client au moment de l'envoi et ne revient plus. Corriger le numéro ne la redemande pas : l'accord est celui de la personne.

La même case entre dans « Modifier le contact », sous « Téléphone ». Sans elle, un client qui ne veut plus de messages ne peut pas être écouté, et le courtier ne peut pas noter un accord reçu au téléphone. Le design laissait ce retrait hors du périmètre : à y remettre.

### 5. Nombre de gestes

Voir le tableau plus haut.

### 6. Après l'envoi

L'état prend la place des critères, sur la deuxième ligne, comme dans la maquette. À droite, il n'aurait pas la place au téléphone. Les suites de chaque état sont plus bas.

« Ouvrir WhatsApp » quitte la ligne et passe dans la feuille. Dans la maquette, il remplaçait « Envoyer » après un refus : plus aucun moyen de corriger le numéro.

### 7. « Valider » à côté d'« Envoyer »

Pas compris : on peut croire qu'il faut valider la correspondance avant d'envoyer. Proposition : « Déjà envoyé », puis « Envoyé le 24 décembre » sur la ligne, comme l'écrit déjà la fiche du client (`app/vues.js:388`). Le geste ne change pas : même route, même annulation, même inscription dans Envois. Seulement avec le module ; sans lui, « Valider » reste.

### 8. Plusieurs clients pour un bien

Après l'envoi, la feuille se ferme et la page ne bouge pas. Le client suivant est juste dessous : deux gestes chacun. La feuille ne passe pas d'elle-même au suivant, car le courtier enverrait au mauvais nom par élan.

Trois choses à tenir dans le code :

- l'ordre des clients ne change pas tant que le bien reste ouvert (aujourd'hui les traités descendent, `app/match.js:67`) ;
- la page ne saute pas au bien suivant après un envoi (`apresGesteMatch`, `app/match.js:110`, le fait 700 ms après « Valider ») ;
- les autres « Envoyer » restent actifs pendant qu'un message est en route.

## Les écrans à redessiner

Téléphone d'abord, 390 px. Sur ordinateur, les mêmes blocs dans une fenêtre de 480 px.

### Écran 1. La ligne d'un client

1. Initiales ; nom sur une ligne, coupé s'il est long ; croix « Écarter » en haut à droite.
2. Deuxième ligne : les critères.
3. Boutons : « Déjà envoyé » blanc à gauche, « Envoyer » plein à droite.

Le bouton d'Alix reste libre en haut à droite. Le numéro n'est pas sur la ligne.

### Écran 2. La feuille, tout est connu

1. Titre : « Marc Dupont », sur deux lignes au plus, jamais coupé.
2. « Téléphone », champ rempli : « +41 79 000 11 11 ».
3. Le message exact, dans sa bulle, avec « Recevoir la fiche » et « Pas pour moi ».
4. Pied : « Annuler », « Envoyer ».

« Envoyer » est actif. Le focus va sur le titre : le clavier ne s'ouvre pas et Entrée n'envoie rien. `fenetre()` met aujourd'hui le focus dans le premier champ (`app/fenetres.js:35`) : il faut pouvoir l'éviter.

Les deux boutons dessinés dans la bulle sont en bleu et ont l'air de se toucher, alors qu'ils appartiennent au client. Les passer en gris de texte. Le seul bouton plein de la feuille est « Envoyer ».

La feuille s'ouvre tout de suite, avec le nom et le numéro que l'écran connaît déjà. La bulle garde sa hauteur pendant que le message arrive ; « Envoyer » est inactif jusque-là. S'il n'arrive pas : « Message non chargé » et « Réessayer » dans la bulle.

### Écran 3. La feuille, accord manquant

Comme l'écran 2, avec la case « Accepte les messages WhatsApp » entre le champ et le message. Case vide, « Envoyer » actif, focus sur le titre.

### Écran 4. La feuille, numéro absent

1. Titre.
2. « Téléphone », champ vide, sans texte d'exemple.
3. Case de l'accord.
4. Message.
5. Pied.

Le focus va dans le champ et le clavier des numéros s'ouvre, au téléphone aussi : il n'y a rien d'autre à faire. Le numéro et la case sont en haut de la feuille pour rester visibles au-dessus du clavier. À vérifier sur un vrai iPhone : que l'ouverture automatique du clavier marche, et que cocher la case le referme. La touche du clavier dit « OK » (`enterkeyhint="done"`) : elle met le numéro en forme, ferme le clavier et n'envoie rien.

### Écran 5. La feuille, numéro proposé

Entre le champ vide et la case, une ou deux lignes de 56 px, séparées par un filet :

- première ligne : « +41 79 000 11 11 » ;
- deuxième ligne, en petit : « Demande du site, 12 décembre », « Autre recherche » ou « Propriétaire, Villa contemporaine ».

Toute la ligne se touche. Le numéro entre dans le champ, les propositions s'en vont, le focus passe à la case. Vider le champ les ramène. Le focus de départ est sur le titre : un clavier ouvert les cacherait.

### Écran 6. La feuille, il manque quelque chose

« Envoyer » n'est jamais gris parce qu'il manque un numéro ou une case. Touché trop tôt, il montre ce qui manque et y met le focus. C'est déjà la règle des formulaires de la gestion : le manque ne s'affiche qu'au moment de continuer. Le message d'erreur se pose au bout du libellé, rien ne descend.

| Cas | Texte | Où |
|---|---|---|
| Champ vide | Numéro manquant | champ |
| Trop court, trop long, deux numéros | Numéro non valide | champ |
| 06…, 022…, 07 81 00 11 11 | Indicatif manquant | champ, dès l'ouverture si le numéro vient de la fiche |
| Numéro du courtier, refusé par le socle | Votre numéro | champ, la feuille reste ouverte |
| Numéro d'un autre contact ou d'un partenaire | Numéro de Marc Dupont | champ |
| Case vide | Accord manquant | au bout de la case |

Une erreur à la fois, le numéro d'abord. Un seul cadre : rouge au focus, il remplace le bleu. L'erreur s'efface dès que le courtier retape.

« Numéro de Marc Dupont » bloque l'envoi. C'est l'arrêt le plus utile contre l'erreur de personne : un numéro collé pour Anne qui appartient déjà à Marc. Deux recherches au même nom peuvent partager un numéro. Un couple qui partage le sien passe par « Ouvrir WhatsApp ».

### Écran 7. La feuille après un refus ou un échec

1. Titre.
2. « Téléphone », rempli, avec la raison au bout du libellé quand c'est le numéro qui est en cause.
3. Message.
4. « Ouvrir WhatsApp », bouton blanc sur toute la largeur.
5. Pied : « Annuler », « Envoyer ».

Le focus va dans le champ si le numéro est en cause, sinon sur le titre. La raison n'est écrite qu'à un endroit de la feuille.

« Ouvrir WhatsApp » ouvre la conversation du client dans le WhatsApp du courtier, avec le texte sans la phrase des boutons. Il s'ouvre au numéro du champ. Au retour, la gestion ne sait pas si le message est parti : la ligne ne change pas, et « Déjà envoyé » le note.

### Écran 8. La feuille d'un client venu par un partenaire

1. Titre : « Paul Martin », ou « Partenaire » si la fiche ne dit pas qui.
2. Sous le titre : « Pour Anne Roux ».
3. Message, sans boutons : « Bonjour, un bien pour Anne Roux : Villa contemporaine, à Cologny, 6 800 000 CHF. »
4. Pied : « Annuler », « Ouvrir WhatsApp » plein.

Ni champ, ni case. Focus sur le titre. La ligne de Match ne change pas ; « Déjà envoyé » le note.

### Écran 9. La ligne après l'envoi

Nom, puis l'état à la place des critères. Ni boutons ni croix tant que le message est en route ou arrivé. Boutons et croix reviennent après un refus ou un échec.

La feuille fermée après un envoi, le focus va au nom du client, puisque le bouton n'est plus là. Fermée par « Annuler », Échap ou un appui à côté, il revient au bouton « Envoyer ». Un numéro tapé puis « Annuler » se retrouve à la réouverture tant que la page n'est pas rechargée ; il ne va pas dans le stockage du navigateur.

### Écran 10. « Modifier le contact »

La case « Accepte les messages WhatsApp » sous « Téléphone », seulement avec le module.

## Les états et leurs suites

| État reçu | Deuxième ligne | Boutons de la ligne | Dans la feuille |
|---|---|---|---|
| `en_route` | En route | aucun | |
| `envoye` | Envoyé | aucun | |
| `remis` | Remis le 24 décembre | aucun | |
| `remis`, réponse `fiche` | Fiche envoyée | aucun | |
| `remis`, réponse `non` | Pas pour moi | aucun | |
| `refuse`, numéro en cause | Refusé par WhatsApp | les deux | focus au champ ; le même numéro ne repart pas |
| `refuse`, autre raison | Refusé par WhatsApp | les deux | « Ouvrir WhatsApp » |
| `echec`, `numero` | Numéro non valide | les deux | focus au champ |
| `echec`, `plafond` | Plafond du jour atteint | les deux | « Envoyer » inactif jusqu'au lendemain, « Ouvrir WhatsApp » |
| `echec`, `bloque` | Numéro bloqué | les deux | focus au champ, sans « Ouvrir WhatsApp » |
| `echec`, `fiche`, `modele` ou `meta` | Pas parti | les deux | « Envoyer » recommence, « Ouvrir WhatsApp » |
| `echec`, `bien` | Pas parti | « Déjà envoyé » seul | la feuille ne s'ouvre pas |
| `incertain` | Sans réponse | « Envoyer » seul | numéro non modifiable, sans « Ouvrir WhatsApp » |

Un seul état à la fois, le dernier. L'année ne s'écrit que si ce n'est pas l'année en cours (`dateEnvoi`, `app/vues.js`). Rouge pour refusé et pas parti, gris pour « Sans réponse » : le message est peut-être arrivé.

**`incertain` est le cas dangereux.** Changer de numéro ou passer par son WhatsApp ferait partir deux messages. Seul « Envoyer » est offert : il reprend la même clé et ne double rien. L'état se règle le plus souvent seul, car le socle repousse ses états pendant un jour.

**`echec` avec le motif `bien`** : le bien n'est plus en ligne, ou son titre nomme sa rue. Aucun texte ne sort de la gestion, ni par le modèle, ni vers le WhatsApp du courtier. L'adresse d'un bien ne part jamais.

**Pendant l'envoi.** Un appui sur « Envoyer » le rend inactif avec la roue de chargement, sans changer de largeur. La feuille se ferme quand la gestion répond, et la ligne dit « En route ». Si la gestion refuse, la feuille reste ouverte avec toute la saisie. Si le réseau tombe, l'écran relit l'état avant d'écrire quoi que ce soit.

**Relire l'état.** Tant que Match est à l'écran et qu'un message est en route, envoyé, ou remis sans réponse du client : souvent pendant deux minutes, puis au retour dans la gestion. L'état change en fondu et un lecteur d'écran le dit. Pas de bulle en bas : la ligne le montre déjà.

**À traiter.** Un client dont le message est en route, envoyé ou sans réponse ne compte plus dans le nombre de Match. Refusé ou pas parti, il y revient.

## Ce qui change par rapport à la maquette

Gardé : la feuille du bas, la bulle du message, la case, les deux lignes par client, l'état à la place des critères, l'erreur au bout du libellé, la croix loin d'« Envoyer ».

| Maquette | À redessiner |
|---|---|
| Numéro connu en texte sous le nom, avec le logo WhatsApp | Dans le champ « Téléphone », rempli et modifiable |
| Champ seulement si le numéro manque | Champ toujours là, à la même place |
| « Envoyer » gris tant qu'il manque quelque chose | Actif ; touché, il montre ce qui manque |
| Clavier ouvert d'office sur ordinateur seulement | Au téléphone aussi, si le numéro manque et que rien n'est proposé |
| Champ vide et rien d'autre | Une ou deux propositions avec leur source |
| « Ouvrir WhatsApp » à la place d'« Envoyer » sur la ligne | Dans la feuille ; la ligne garde ses deux boutons |
| Rien pour corriger après un refus | La même feuille, raison au bout du libellé |
| « Refusé par WhatsApp » et « Pas parti » | Une ligne par raison utile, et « Sans réponse » |
| « Valider » | « Déjà envoyé » |
| « Remis le 24 décembre 2026 » | « Remis le 24 décembre » |
| « Recevoir la fiche » et « Pas pour moi » en bleu | En gris de texte |
| Rien pour un partenaire | Écran 8 |

À essayer aussi dans la maquette : un nom sur deux lignes avec deux propositions et la case, sur un écran de 667 px de haut. La feuille défile, le pied reste visible.

## Ce que le design et le plan doivent changer

**Task 3, la gestion.**

1. Un seul lecteur de numéro, côté serveur, selon le tableau de la question 1. Trois lectures existent et se contredisent : `telephone` et `telephoneLu` (`app/socle.js`), `chiffres` (`alix-traiter.mjs:235`), `numero_international` du socle (`packs/immobilier/reseau.py:112`). Les deux dernières font un numéro suisse de « 06 00 00 00 00 » et gardent le zéro de « +41 (0)79 ». La gestion envoie au socle un numéro déjà international. Les anciennes lectures ne changent pas dans ce chantier.
2. L'aperçu rend, en plus de `texte`, `accord` et `secours` : `telephone` mis en forme ou tel quel, `probleme` (null, `indicatif`, `numero`, `autre`), `propositions` (deux au plus, `{telephone, source, quand, bien}`), `destinataire` (`client` ou `partenaire`, avec son nom et son numéro s'il est dans le carnet). `secours` est null si le bien est masqué ou si le texte nomme la rue.
3. Les demandes du site n'ont pas de propriétaire et ne se lisent aujourd'hui que dans des routes réservées à l'administrateur : elles ne se proposent qu'à lui.
4. L'envoi contrôle, dans cet ordre : contact direct, numéro, numéro d'un autre contact ou d'un partenaire du carnet, accord. Le socle contrôle ensuite le numéro du courtier et ceux des partenaires d'Alix, que la gestion n'a pas. Un refus rend `{erreur, champ, probleme}`, pour que l'écran sache où mettre le focus. Le nom d'un autre contact ne sort que s'il est du même courtier.
5. L'envoi reçoit le `texte` affiché. Si le prix ou le titre a changé entre-temps, il répond 409 et l'écran montre le nouveau message. Ce qui part est ce qui a été lu.
6. Le numéro et l'accord se gardent dès que les contrôles passent, ceux du socle compris, même si le message échoue ensuite.
7. Après `refuse` ou `echec`, un nouvel essai prend une nouvelle clé : le socle répond à une clé connue par son ancien état, donc rien ne repartirait. Après `en_route` ou `incertain`, la même clé, et un autre numéro est refusé.
8. « Contact direct : Non » : l'envoi est refusé côté serveur, pas seulement caché à l'écran.
9. `clientDe` (`clients.mjs`) reconstruit le client champ par champ : `accordWhatsapp` doit y passer, sinon toute modification du contact l'efface. « Modifier le contact » peut le poser et le retirer. Alix ne le change pas.
10. « À traiter » suit la même règle à trois endroits : `aTraiter` et la liste des traités (`app/match.js:16` et `:37`), et le bandeau d'Alix (`alix-traiter.mjs:461`). Sans la deuxième, un bien dont tous les messages sont en route ne serait ni à traiter ni traité, donc absent de l'écran.
11. Le prénom peut manquer dans une fiche. Le message prend alors la civilité et le nom, sinon le nom complet.

**Task 1, le socle.** `refuse` porte aussi un motif : `numero` quand Meta dit que le message ne peut pas être remis à ce numéro, `meta` sinon. Les codes de Meta sont à confirmer dans sa documentation. Le plan ne donne un motif qu'à `echec`.

Le plan fait aussi refuser un gestionnaire et un partenaire avant tout envoi, « chacun rend son motif », mais sa liste de motifs n'en a pas pour eux. Ajouter `equipe` et `partenaire`. La gestion les rend comme une erreur du champ (« Votre numéro », « Numéro d'un partenaire ») : rien n'est parti, donc aucun état ne s'inscrit sur la ligne et le numéro ne se garde pas dans la fiche.

**Task 4, l'écran.** « Envoyer inactif tant qu'il manque l'un des deux » est remplacé par l'écran 6. Essais à ajouter : numéro prérempli sans clavier ouvert ; double appui à l'ouverture ; numéro d'un autre contact ; correction après un refus ; `incertain` sans changement de numéro ; proposition jamais mise d'avance ; client venu par un partenaire ; deux envois de suite sans que la page bouge ; Tab qui reste dans la feuille.

**Design.** « L'aperçu du message, le numéro et la case s'ils manquent » devient « le numéro toujours, la case au premier envoi ». Le retrait de l'accord depuis la fiche entre dans le périmètre.

## Textes à valider

« Déjà envoyé » (et « Noté », la bulle qui remplace « Validé »), « Numéro manquant », « Indicatif manquant », « Votre numéro », « Numéro d'un partenaire », « Numéro de Marc Dupont », « Accord manquant », « Message non chargé », « Réessayer », « Sans réponse », « Fiche envoyée », « Pas pour moi » comme état, « Demande du site, 12 décembre », « Autre recherche », « Propriétaire, Villa contemporaine », « Partenaire », « Pour Anne Roux », et le message au partenaire.

Déjà dans la maquette ou la gestion : « Envoyer », « Annuler », « Téléphone », « Accepte les messages WhatsApp », « Numéro non valide », « En route », « Envoyé », « Remis le », « Refusé par WhatsApp », « Pas parti », « Ouvrir WhatsApp », « Numéro bloqué », « Plafond du jour atteint ».

## À vérifier sur un vrai téléphone

- « Préremplir le contact » avec un seul champ, et dans la gestion posée sur l'écran d'accueil.
- Le clavier qui s'ouvre avec la feuille, et la case visible au-dessus.
- « Ouvrir WhatsApp » sans numéro : WhatsApp doit demander à qui envoyer.
- La place du bouton de la feuille par rapport à celui de la ligne, pour le double appui.
