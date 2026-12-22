# Alix en panneau, lot 6 : la recherche dans le fil et « Pas envoyé ». Plan de tâches

> Pour les agents qui exécutent : chaque tâche part à un agent `megga-*` (une à la fois, Mac 16 Go), la session vérifie, teste et commite. Cases à cocher (`- [ ]`) pour le suivi.

**But :** la loupe du panneau cherche dans le fil chargé ; un message écrit sans réseau reste avec « Pas envoyé » et repart au retour du réseau ; les numéros se lisent « +41 79 000 51 00 » ; la fiche d'un client a une civilité, dont dépend « Relancée ? ». Le compte de Greg ne voit rien de tout cela avant la mise en service.

**Architecture :** la recherche et « Pas envoyé » vivent dans `gestion/app/alix.js` et `alix.css`, servis aux seuls comptes de la liste. La mise en forme des numéros et le champ civilité touchent des écrans hors du panneau : ils ne s'appliquent que si `allume("alix-panneau")` est vrai, donc pour les seuls comptes de la liste ; ils arrivent chez Greg le jour où son compte y entre, sans autre geste. Le serveur range la civilité dans une colonne D1 ajoutée à `recherches`, et ne la rend que si elle est posée.

**Dépôts :** `fourseasonsproperties` seul (branche `claude/compassionate-lamport-8fb44d`, depuis `origin/main` 9106404e). Rien dans `megga-agents`.

**Spec :** `2026-12-18-alix-panneau-gestion.md` (branche `megga/plan-alix-panneau` : « Mise en service », « Règles communes », « Lot 6 »), les plans des lots 1 à 5, la maquette « Alix dans la gestion » (planches `Alix-reseau` et `Alix-seule` ; méthodes `envoyer`, `basculerCherche`, `decouper`, `plat` ; notes « essai » et « textes »), la note partagée `reste-a-faire-alix.md` (points reportés au lot 6).

## Ce qui existe, mesuré le 19.12.2026 (gestion 9106404e)

- Pas de bouton « Copier » sous les réponses : aucun dans `app/alix.js`. « Annuler » est celui du lot 2. Le fondu des trois derniers mots est en place depuis le lot 1 (`recevoir`, classes `ax-mot-1` à `ax-mot-3`, `alix.css:51-56`) ; aucun point ne pulse en fin de phrase. Ces trois décisions sont donc déjà tenues : le lot les vérifie, sans code.
- La planche « seule » (Alix écrit d'elle-même, panneau fermé, bouton en sable) est tenue par les lots 3 et 5 (`relire`, `majBouton`). Le lot la rejoue dans le test navigateur.
- `.ax-pan-tete` existe et reste vide (`construire`). Aucune loupe.
- Un envoi qui échoue donne « Pas de réponse » sous la bulle (`echecTour`) et ne repart jamais seul, parce que le tour a pu passer (lot 1).
- `telephone(t)` (`app/socle.js:281`) met en forme les numéros suisses, français, espagnols et émiriens ; Activité s'en sert, la fiche d'un client aussi pour un numéro international (le numéro national reste tel quel, décision de la relecture de la page client, 43f97c45). La fiche d'un partenaire (`vues.js:403`) et les listes de Paramètres (`parametres.js:101,103`) montrent le numéro tel qu'il est rangé. Dans le panneau, les lignes « À traiter » et les phrases d'Alix écrivent `+41790005100` (`alix-traiter.mjs:330-336, 417, 520`).
- Le client d'une recherche n'a ni civilité ni genre (`clientDe`, `clients.mjs:186`) ; la recherche est rangée en colonnes D1 (`recherches-d1.mjs`, `COLONNES`), avec un mécanisme d'ajout de colonne (`AJOUTS`). La question de la ligne de relance est toujours « Relancé ? » (`alix-traiter.mjs:252`), la trace « Relancé le 19.12. » (`alix-traiter.mjs:611`).

## Décisions

1. **La loupe.** Un bouton rond à droite de `.ax-pan-tete` (« Rechercher dans le fil », puis « Fermer la recherche » quand elle est ouverte, `aria-expanded`). Ouverte : un champ `type="search"` (placeholder et nom lu « Rechercher dans le fil ») dans la tête. Seuls restent les messages chargés dont le texte, ou le titre d'une carte, contient le mot, sans tenir compte des accents ni de la casse (`plat` de la maquette) ; le mot est surligné (`<mark class="ax-trouve">`) dans la bulle ; un jour sans message visible se cache. Le compte est lu par le lecteur d'écran (« 1 message », « 3 messages », « Aucun message ») ; sans résultat, « Aucun message » s'affiche aussi dans le fil (`.ax-fil-vide`, déjà là). Pendant la recherche, le fil ne s'annonce plus (`aria-live="off"`). La croix ou Échap dans le champ ferment la recherche (Échap ne ferme pas le panneau) ; tout revient, le focus retourne à la loupe. Un message qui arrive pendant la recherche suit le filtre ; un message encore en train de s'écrire n'est filtré et surligné qu'une fois fini.
2. **Les premières lettres après un clic sur la loupe (tranché ici).** Le champ est construit et focalisé dans le gestionnaire du clic, sans attente : rien ne se tape avant qu'il existe, et sur iPhone le clavier s'ouvre parce que le focus vient du toucher. La maquette perdait les lettres parce qu'elle focalisait après un rendu (`setTimeout(…, 0)`).
3. **« Pas envoyé ».** Un message part sans réseau quand `navigator.onLine === false` au moment d'envoyer. Il n'a pas quitté l'appareil (écart du 22.12.2026 : un POST déjà parti quand le réseau tombe garde « Pas de réponse », parce qu'Alix a pu le recevoir et agir ; le renvoyer ferait deux fois le geste) : la bulle passe en gris (`.ax-echoue`), « Pas envoyé » et « Réessayer » (nom lu « Réessayer : » et le texte) s'écrivent sous elle. Au retour du réseau (`online`), les messages pas envoyés repartent seuls, dans l'ordre, un tour à la fois ; « Réessayer » en renvoie un tout de suite. Les autres pannes gardent « Pas de réponse », qui ne repart jamais seul. Un message pas envoyé ne garde pas de pièce jointe : le dépôt demande déjà le réseau.
4. **Les numéros.** Une seule mise en forme, celle de `telephone()` (« +41 79 000 51 00 »), inchangée, pour que rien ne change dans les formulaires et Activité. Dans le panneau : toujours (lignes « À traiter », phrases d'Alix composées par la gestion). Hors du panneau, si `allume("alix-panneau")` : la fiche d'un partenaire, les listes de Paramètres, la fiche d'un client pour un numéro international (déjà le cas). Le numéro national reste tel quel (décision 43f97c45). Un numéro d'un pays que `telephone()` ne connaît pas reste « + » et ses chiffres.
5. **La civilité.** Dans la fenêtre d'un contact (`recherche-form`), si `allume("alix-panneau")` : un groupe de choix « Civilité » (« Madame », « Monsieur »), à côté du prénom, qu'un second appui retire. Le serveur accepte `client.civilite` (`"madame"`, `"monsieur"` ou rien), le garde quand un formulaire ne l'envoie pas (fusion déjà faite par `clients.mjs:273`), le range dans la colonne `civilite TEXT` ajoutée par `AJOUTS`, et ne rend la clé que si elle est posée. Ainsi la réponse de `/clients/recherches` reste identique pour toute fiche sans civilité, celles de Greg comprises. Décision de Julien (19.12.2026) : jusqu'au jour J, une réponse faite à Alix (`session.via === "alix"`) ne contient jamais `civilite`, même posée sur un vrai client ; la ligne qui la retire est à enlever le jour J (noté dans `reste-a-faire-alix.md`).
6. **L'accord.** « Relancée ? » et la trace « Relancée le 19.12. » si `civilite === "madame"`, sinon « Relancé ? » et « Relancé le 19.12. ».

Textes visibles absents de la note « textes » : « Civilité », « Madame », « Monsieur », « Relancée le … », validés par Julien le 19.12.2026 au mot près. Tous les autres textes du lot sont dans la note.

## Global Constraints

- Aucun texte explicatif dans l'écran ; libellés de la note « textes » au mot près ; une information une seule fois ; un seul cadre bleu autour d'un élément qui a le focus ; 16 px au moins entre deux éléments.
- Le compte de Greg ne voit rien : `index.html`, `/donnees`, les routes du module et les écrans hors panneau restent ceux d'aujourd'hui pour un compte hors liste.
- Aucune donnée réelle ni vrai numéro dans les tests (`+41790001111`) ; aucune ligne Versions ; rien n'est fusionné ni déployé ; rien ne change pour Alix sur WhatsApp.
- Mode sombre : chaque couleur neuve a sa variante dans `html[data-mode="sombre"]`.
- Rien si le système demande moins d'animation.

## Review Focus

- Un message écrit hors ligne, puis le réseau revient pendant qu'un autre tour attend : il doit attendre la fin du tour en cours, puis partir une seule fois.
- Deux onglets ouverts, l'un hors ligne : le message renvoyé ne doit pas faire deux bulles quand la relecture des 30 s ramène sa réponse (ids connus du lot 5).
- Un mot cherché qui chevauche une balise : `<mark>` ne s'insère que dans les nœuds texte de la bulle, jamais dans le HTML d'une carte ou d'un lien.
- Une recherche ouverte, puis le panneau fermé et rouvert : la recherche se ferme avec le panneau, le fil revient entier.
- Une fiche client modifiée par Greg (formulaire sans civilité) après que Julien a posé « Madame » : la civilité reste.

---

### Tâche 1 : la loupe et la recherche dans le fil

**Files:**
- Modify: `templates/myproperties/gestion/app/alix.js`, `templates/myproperties/gestion/app/alix.css`
- Test: `tests/gestion-navigateur.test.mjs`

**Interfaces:**
- Produces: `E.cherche` (chaîne cherchée ou `null`), `filtrerFil()` rappelée par `ajouterMessage` et à la fin de `recevoir`.

- [ ] Étape 1 : tests qui échouent, avec le fil simulé du lot 1 enrichi de trois messages qui contiennent « Cologny » (dont un « COLOGNY » et un dans le titre d'une carte) : `loupe_filtre` (taper « cologny » : trois `.ax-msg` visibles, le statut lit « 3 messages », deux `mark.ax-trouve` dans les bulles) ; `loupe_accents` (« vandoeuvres » trouve « Vandœuvres ») ; `loupe_aucun` (« zzz » : « Aucun message » visible et lu) ; `loupe_echap` (Échap : fil entier, focus sur la loupe, panneau ouvert) ; `loupe_lettres` (clic sur la loupe puis `keyboard.type("col")` sans attente : le champ vaut « col ») ; `loupe_fermee_avec_panneau`.
- [ ] Étape 2 : `node tests/gestion-navigateur.test.mjs` : les six cas échouent.
- [ ] Étape 3 : coder dans `alix.js` : `ouvrirRecherche()`, `fermerRecherche(rendre)`, `filtrerFil()`, `surligner(el, q)` (nœuds texte seulement, `plat` lettre à lettre comme `decouper` de la maquette). Libellés ajoutés à `T` : `rechercher: "Rechercher dans le fil"`, `fermerRecherche: "Fermer la recherche"`, `message`/`messages` pour le compte. Styles de la maquette (`.ax-loupe`, `.ax-fil-q`, `.ax-trouve`), avec la variante sombre de `--glace`.
- [ ] Étape 4 : le test passe ; captures à 1440×900 et 390×844, clair et sombre.
- [ ] Étape 5 : commit « Alix en panneau, lot 6 : la loupe cherche dans le fil ».

### Tâche 2 : « Pas envoyé » et le renvoi au retour du réseau

**Files:**
- Modify: `templates/myproperties/gestion/app/alix.js`, `templates/myproperties/gestion/app/alix.css`
- Test: `tests/gestion-navigateur.test.mjs`

**Interfaces:**
- Consumes: `envoyer(choix)`, `echecTour(tour)`.
- Produces: `E.enAttente` (liste des messages pas envoyés : `{el, texte, bien}`), `renvoyer(m)`.

- [ ] Étape 1 : tests qui échouent (`context.setOffline`) : `hors_ligne_pas_envoye` (envoi hors ligne : bulle `.ax-echoue`, « Pas envoyé », « Réessayer », aucun POST reçu) ; `retour_reseau_renvoie` (en ligne : un seul POST, la réponse d'Alix arrive, la marque disparaît) ; `reessayer` (en ligne mais marque encore là après un échec simulé : un clic, un POST) ; `deux_hors_ligne_dans_l_ordre` ; `panne_serveur_pas_de_reponse` (500 en ligne : « Pas de réponse », aucun renvoi au retour d'`online`).
- [ ] Étape 2 : les cinq cas échouent.
- [ ] Étape 3 : coder. `envoyer` regarde `navigator.onLine` avant le POST ; `window.addEventListener("online", …)` vide `E.enAttente` un tour à la fois (le suivant part quand `E.attente` retombe). Libellés de la note : `pasEnvoye: "Pas envoyé"`, `reessayer: "Réessayer"`.
- [ ] Étape 4 : le test passe ; capture de la planche « réseau » à 390×844, clair et sombre.
- [ ] Étape 5 : commit « Alix en panneau, lot 6 : « Pas envoyé » et le renvoi au retour du réseau ».

### Tâche 3 : les numéros lisibles

**Files:**
- Modify: `templates/myproperties/gestion/alix-traiter.mjs`, `templates/myproperties/gestion/app/alix.js`, `templates/myproperties/gestion/app/vues.js`, `templates/myproperties/gestion/app/parametres.js`
- Test: `tests/gestion-alix-traiter.test.mjs`, `tests/gestion-navigateur.test.mjs`

**Interfaces:**
- Produces: `numeroLisible(n)` dans `alix-traiter.mjs` (exportée, mêmes règles que `telephone()` de `app/socle.js`).

- [ ] Étape 1 : tests qui échouent. `numero_lisible` (`+41790001111` → `+41 79 000 11 11` ; `+33612345678` → `+33 6 12 34 56 78` ; `+4930123456` → `+4930123456`) ; `visiteur_sans_nom_lisible` (la ligne et la phrase « J’ai ajouté … aux contacts. » portent `+41 79 000 11 11`) ; navigateur : `partenaire_numero_julien` (lisible) et `partenaire_numero_greg` (tel qu'il est rangé).
- [ ] Étape 2 : les cas échouent.
- [ ] Étape 3 : coder ; dans `vues.js` et `parametres.js`, `allume("alix-panneau") ? telephone(x) || x : x`.
- [ ] Étape 4 : `npm test` et le test navigateur passent.
- [ ] Étape 5 : commit « Alix en panneau, lot 6 : les numéros lisibles, panneau ouvert ».

### Tâche 4 : la civilité et l'accord de « Relancée ? »

Textes validés par Julien le 19.12.2026.

**Files:**
- Modify: `templates/myproperties/gestion/clients.mjs`, `templates/myproperties/gestion/recherches-d1.mjs`, `templates/myproperties/gestion/alix-traiter.mjs`, `templates/myproperties/gestion/app/reglages.js`
- Test: `tests/gestion-clients.test.mjs`, `tests/gestion-recherches-d1.test.mjs`, `tests/gestion-alix-traiter.test.mjs`, `tests/gestion-navigateur.test.mjs`

- [ ] Étape 1 : tests qui échouent. `civilite_rangee` (POST `madame` : rendue) ; `civilite_gardee` (PUT sans `civilite` : toujours `madame`) ; `civilite_invalide` (« mme » : ignorée) ; `sans_civilite_meme_reponse` (fiche sans civilité : pas de clé `civilite`, réponse identique à aujourd'hui) ; `civilite_cachee_a_alix` (fiche `madame`, lue avec `via: "alix"` : pas de clé `civilite`, ni dans la liste ni dans une recherche seule) ; `colonne_ajoutee` (base sans la colonne : ajoutée une fois) ; `relancee` (cliente `madame` : « Relancée ? », trace « Relancée le 19.12. ») ; `relance_sans_civilite` (« Relancé ? ») ; navigateur : `civilite_champ_julien` et `civilite_absente_greg`.
- [ ] Étape 2 : les cas échouent.
- [ ] Étape 3 : coder.
- [ ] Étape 4 : `npm test` et le test navigateur passent.
- [ ] Étape 5 : commit « Alix en panneau, lot 6 : la civilité d'un client et « Relancée ? » ».

### Tâche 5 : le compte de Greg ne voit rien, les planches et l'écran

**Files:**
- Test: `tests/gestion-alix-panneau.test.mjs`, `tests/gestion-navigateur.test.mjs`

- [ ] Étape 1 : étendre `greg_ne_voit_rien` : pour un compte hors liste, la fenêtre d'un contact n'a pas « Civilité », la fiche d'un partenaire montre le numéro rangé, aucune loupe, `/clients/recherches` sans clé `civilite` pour une fiche qui n'en a pas.
- [ ] Étape 2 : rejouer dans le test navigateur la planche « seule » (panneau fermé, un message d'Alix arrive à la relecture : bouton en sable, nom lu « Alix, nouveau message ») et la planche « réseau » (tâche 2).
- [ ] Étape 3 : vérifier sans code que « Copier » n'existe pas, que « Annuler » est celui du lot 2, et que la fin de phrase n'a que le fondu.
- [ ] Étape 4 : `npm test`, `npm run test:navigateur` ; captures à 1440×900 et 390×844, clair et sombre, du panneau en recherche, du message pas envoyé, de la fenêtre d'un contact et de la fiche d'un partenaire.
- [ ] Étape 5 : commit des captures, PR en brouillon, sans ligne Versions.
