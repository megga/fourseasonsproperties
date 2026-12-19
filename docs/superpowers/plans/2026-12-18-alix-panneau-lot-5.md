# Alix en panneau, lot 5 : ce qu'Alix dit. Plan de tâches

> Pour les agents qui exécutent : chaque tâche part à un agent `megga-*` (une à la fois, Mac 16 Go), la session vérifie, teste et commite. Cases à cocher (`- [ ]`) pour le suivi.

**But :** dans le panneau, Alix répond comme la maquette : « Lequel ? » avec les cartes quand deux biens se ressemblent, des refus nets qui proposent autre chose, le portefeuille en cartes, ses messages d'elle-même relus toutes les 30 s ; elle sait qu'un geste a été annulé ; « Envoie la fiche à X » envoie la fiche montrée ; Contacts et Notes portent ses traces ; « Dans les notes ? » se règle dans « À traiter » ; un visiteur WhatsApp mis en relation attend un appel. Le compte de Greg et Alix sur WhatsApp ne voient rien de changé.

**Architecture :** côté socle, tout ce qui change pour Alix vit dans le tour du panneau (`noyau/panneau.py`, ContextVar `TOUR`) : les consignes du panneau entrent dans le Contexte du tour, jamais dans les consignes fixes ; trois outils changent de comportement pendant ce seul tour, sans changer de signature ni de description. Côté gestion, les traces et les cartes nouvelles passent par les routes du module `alix-panneau` et par `app/alix.js`, servi aux seuls comptes de la liste.

**Dépôts :** `fourseasonsproperties` (branche `claude/busy-hertz-60638a`, depuis `origin/main` 517a41f1) et `megga-agents` (worktree `/Users/megga/megga-agents-lot5`, branche `claude/alix-panneau-lot-5`, depuis `origin/main` 9d7dfdea).

**Spec :** `2026-12-18-alix-panneau-gestion.md` (branche `megga/plan-alix-panneau` : « Mise en service », « Règles communes », « Lot 5 »), les plans des lots 1 à 4, la maquette « Alix dans la gestion » (planches `Main`, `Alix-question`, `Alix-seule`, `Alix-visite` ; fonctions `refus()`, `question()`, `repondre()`, `choisirBien()` ; notes « essai » et « textes »).

## Ce qui existe, mesuré le 19.12.2026 (megga-agents 9d7dfdea, gestion 517a41f1)

- Les consignes d'un rôle sont fixes (`noyau/agent.py:192`, `consignes()`) et relues par le cache du fournisseur du modèle ; le Contexte du tour (`contexte_du_tour`, `agent.py:232`) part dans le message, change à chaque tour et n'entre pas dans l'historique. Le tour du panneau est le seul où `panneau.TOUR` vaut un dict.
- Les traces (`POST /site/conversation/trace`, genre `trace`) sont relues au tour suivant du panneau, avant le message (`tour.py:684`, `_traces_relues`). L'annulation d'un geste (`alix.mjs:619`, `actionsRoute`) n'écrit aucune trace : Alix ne la connaît pas, et le panneau ne montre que « Annulé ». La maquette fait dire à Alix « Le prix de la villa de … est de nouveau … ».
- `envoyer_a_un_contact(fiche=True)` compose toujours `fiche_du_site(…, "anonyme", langue, False)` (`visiteurs.py:1006`) et refuse sans slug (`visiteurs.py:982`). La dernière fiche hors du site est gardée (`ranger_fiche_hors_site`, `annonces.py:989`) ; aucune trace de la dernière fiche envoyée d'un bien du site, seulement ses réglages (`retenir_reglages`).
- `montrer_biens` (`annonces.py:2867`) envoie un carrousel de 2 à 10 biens en ligne avec photo ; pendant un tour du panneau, l'aiguillage n'en garde que l'introduction. Aucun outil ne donne de cartes pour une liste : les cartes ne viennent que des chemins `/annonces/<slug>` et `/clients/recherches/<id>` appelés (`panneau.cartes()`). `lister_annonces` lit `GET /resume`.
- `supprimer_annonce` existe pour Greg (deux temps, `confirmer_action`). La maquette refuse : « Je ne supprime pas de bien. Je peux archiver … ».
- `transmettre_contact` (visiteur mis en relation) range `{personne, nom, profil, quand}` dans l'état du courtier, clé `contacts_visiteurs`, sept jours (`visiteurs.py:628`). Rien ne le lit dans la gestion. « Attend un appel » ne vient que des demandes du site (`alix-traiter.mjs:231`).
- `GET /site/conversation` rend les genres `texte`, `vocal`, `rappel`, `trace` (`app.py:179`). Ce qu'Alix envoie d'elle-même entre au fil sous son usage (`bonjour`, `demande`, `rapprochement`, `veille`, `zone`…) quand la fenêtre de 24 heures est ouverte, sinon sous `modele` (le texte pour un rappel, les variables du modèle pour le reste) (`envois.py:58-130`). Le panneau ne relit le fil qu'à l'ouverture.
- La relecture des notes ne prolonge pas la session (`serveur.mjs:185`, `estUneRelecture`) : le modèle à suivre.
- La signature v2 (`alix.mjs:105`, `app.py:1021`) couvre méthode, route sans paramètres et empreinte du texte. Quatre routes GET ont des paramètres que rien ne signe : `/site/conversation?avant=`, `/site/conversation/tour?tour=`, `/site/conversation/piece?tour=&n=`, `/site/rappels`.
- Les notes portent `auteur: "alix"` quand Alix les écrit (`notes.mjs:282`). La relance d'une recherche (`suivi.dernierContact`) ne dit pas qui l'a faite.
- Aucune évaluation de consignes par un vrai modèle dans `tests/` ; aucune clé du fournisseur du modèle dans l'environnement de cette session.

## Décisions de ce plan

Les décisions marquées (É) ont été soumises à la session chef d'orchestre ; toutes acceptées le 19.12.2026, avec les retouches de Julien reportées ci-dessous (2, 5, 6, 9, 13).

1. (É) **Les consignes du panneau entrent dans le Contexte du tour du panneau**, pas dans les consignes du rôle, et valent dans chaque tour du panneau, réglage allumé ou non. Ainsi Julien les essaie en production pendant le chantier, et les consignes d'Alix sur WhatsApp restent identiques à l'octet près quel que soit `gestion.panneau`. Le texte vit dans `noyau/panneau_consignes.py` (`CONSIGNES_DU_PANNEAU`), écrit par megga-prompts.
2. (É) **Trois outils changent pendant le seul tour du panneau**, sans changer de signature ni de description : `montrer_biens` note une liste de cartes au lieu d'un carrousel (1 à 25 biens, masqués et archivés compris) ; `supprimer_annonce` refuse et propose l'archive ; `envoyer_a_un_contact(fiche=True)` envoie la dernière fiche montrée (point 2). Décision de Julien : sur WhatsApp rien ne change, même réglage allumé, même le jour J ; un test le prouve.
3. **Point 1, l'annulation :** après une annulation réussie, la gestion écrit au fil la phrase de la note (« Le prix de la villa de … est de nouveau CHF … », « La villa de … est de nouveau en ligne. », « … de nouveau masquée. », « … de nouveau archivée. ») par `POST /site/conversation/trace`, et la rend au panneau, qui l'affiche comme un message d'Alix avec la carte du bien. Alix la relit au tour suivant (`_traces_relues`). Une trace en panne n'annule pas l'annulation.
4. **Point 2, la fiche envoyée :** `fiche_pdf` et `modifier_fiche`, pendant un tour du panneau seulement, gardent dans l'état de la personne la dernière fiche montrée, clé `derniere_fiche` : `{media, nom, legende, slug, quand}` (`media` : l'identifiant chez Meta rendu par `televerser`, valable 30 jours ; `slug` vide pour un bien hors du site). `envoyer_a_un_contact(fiche=True)` la prend telle quelle si elle a moins de 24 heures et vise le même bien (même slug, ou pas de slug pour la fiche hors du site) ; sinon, comme aujourd'hui. Sans slug ni fiche gardée : le refus d'aujourd'hui.
5. (É) **Point 4, « attend un appel » :** une route neuve signée du compte du panneau (v3), `GET /site/appels`, rend `{appels: [{personne, nom, quand}]}` : les personnes de `contacts_visiteurs` des sept derniers jours. `GET /site/journal` ne change pas (il ne demande que la clé du site, posée aussi sur les sites publics). La gestion en tire une ligne « Attend un appel » (`w-<empreinte>`, mêmes gestes que les demandes : « Visite fixée ? », Oui, Plus tard). Aucun outil ni aucune consigne d'Alix ne change.
6. (É) **Les messages d'Alix d'elle-même :** `GENRES_DU_PANNEAU` gagne `bonjour`, `demande`, `rapprochement`, `veille`, `zone` (textes entiers). Un envoi par modèle Meta hors des 24 heures n'a pas son texte au fil : le panneau ne le montre pas. Le panneau relit `GET /alix/conversation?relire=1` toutes les 30 s tant qu'il est ouvert et la page visible ; cette relecture ne prolonge pas la session. Panneau fermé, il relit aussi, et un message nouveau passe le bouton en sable. En plus, la gestion écrit une fois par jour et par client, quand elle compose « À traiter » après 8 h, la trace « … est à relancer aujourd’hui. » avec la carte du client. La phrase de la maquette « … veut visiter … samedi. Elle attend un appel pour fixer l’heure. » ne se fait pas : ni la demande du site ni `transmettre_contact` ne donnent le jour.
7. **Point 3, les traces :** une table D1 `alix_traces (id, compte, cible, genre, texte, quand)` dans la base des recherches. Les gestes de « À traiter » l'écrivent (relance faite : « Relancé le 18.12. » ; reportée : « Relance reportée au 19.12. » ; visite notée : « Visite notée : … »). `GET /alix/traces?cible=<recherche>` les rend ; `app/alix.js` les pose dans la fiche du client de Contacts, sous « Suivi », avec l'étoile et « Par Alix ». Notes : `app/alix.js` ajoute le titre « Ajoutées par Alix » au-dessus des notes dont `auteur === "alix"`, dans la colonne de la liste. Pour Greg, Contacts et Notes restent octet pour octet ceux d'aujourd'hui.
8. (É) **« Dans les notes ? » :** quand le dernier message d'Alix est exactement « Je le mets dans les notes ? » et que Greg n'a rien écrit depuis, « À traiter » montre la ligne « Dans les notes ? », son texte repris (coupé à 80 signes), Oui et Non. Oui : la gestion écrit la note (`auteur: "alix"`, texte : le message de Greg avant la question) et la trace « Je l’ai mis dans les notes : « … » » ; Non : « Je n’ai rien noté. ». Les refus qui finissent par « Je le note ? » ou « Je note de rappeler … ? » donnent la même ligne, avec pour texte « Rappeler … » dans le second cas.
9. (É) **« Lequel ? » :** Alix répond « Lequel ? » et appelle `montrer_biens` avec les biens en cause ; le panneau voit `Lequel ?` suivi d'une liste et rend les cartes choisissables. Un toucher renvoie le message d'origine avec `bien: <slug>` ; le socle ajoute devant le texte vu par le modèle la ligne « Bien choisi : <slug> », le fil garde le texte seul, et la bulle de Greg porte la puce du bien (« Bien à l’écran : » lu par le lecteur d'écran) le temps de la session.
10. **Le portefeuille en cartes :** Alix donne le compte et la fourchette (« 2 villas à Cologny, 1 à CHF … et 1 sur demande. », « Aucune villa à … ») puis appelle `montrer_biens` avec tous les biens. Le panneau montre quatre cartes, le prix seul, puis « Voir les N » au-delà de quatre, qui ouvre le portefeuille sur le type et la commune communs à la liste.
11. (É) **Point 5, la signature v3 :** `v3\n<compte>\n<exp>\n<méthode>\n<route>\n<empreinte>\n<requête>`, `requête` : les paramètres triés par nom puis par valeur, `nom=valeur` encodés comme `encodeURIComponent`, joints par `&`, vide sans paramètre. La gestion n'envoie plus que v3. Le socle accepte v3, et v2 pendant la transition (journal `signature_v2`) ; le retrait de v2 est une ligne, à faire une fois les deux déployés (suivi dans « reste à faire »).
12. **Inchangé :** une baisse de prix reste en deux messages (lot 2, décision 5) ; rien ne la change ici.
13. (É) **Évaluations :** `tests/test_panneau_evaluations.py` en deux niveaux. Le premier tourne toujours : chaque phrase de la note propre au lot est dans `CONSIGNES_DU_PANNEAU`, mot pour mot ; les consignes et les outils de WhatsApp sont identiques à l'octet près réglage éteint ; les outils du tour du panneau (cartes, refus de suppression, fiche gardée) rendent ce qu'il faut. Le second fait jouer au vrai modèle de Four Seasons les phrases de la maquette (refus, « Lequel », visite avec relance, portefeuille, annulation relue) avec des outils simulés, et compare la réponse au mot près ; il demande `ANTHROPIC_API_KEY` et `MEGGA_EVAL=1`, sinon il est sauté. Décision de Julien : il lance lui-même le second niveau ; la PR donne la commande exacte.

## Contraintes du lot

- Greg ne voit rien : pour un compte hors liste, `index.html`, `/donnees`, Contacts, Notes et toutes les routes du module, neuves comprises (`/alix/traces`, `/alix/conversation?relire=1`, `/alix/a-traiter` avec ses lignes neuves), répondent comme avant. Le test du lot 1 s'étend à elles.
- Alix sur WhatsApp : réglage éteint, `consignes(config, role)` et la liste des outils (noms, signatures, descriptions) sont identiques à l'octet près à ceux de 9d7dfdea, et chaque outil changé rend la même chose hors du tour du panneau. Test dans la tâche 2.
- Libellés et phrases au mot près (note « textes ») : « Lequel ? », « De quel bien ? », « Avec qui ? », « J’ai noté la visite de … à …, à relancer … », « Je le mets dans les notes ? », « Je l’ai mis dans les notes : « … » », « Je n’ai rien noté. », « Je ne peux pas appeler. Je note de rappeler … ? », « Je ne peux pas appeler. Je le note ? », « Je n’envoie pas d’e-mail. Je le note ? », « Je ne publie pas sur les portails. Je le note ? », « Je n’ai pas accès à l’agenda. Je le note ? », « Je ne m’occupe pas des paiements. Je le note ? », « Je ne supprime pas de bien. Je peux archiver … », « N villas à …, … », « Aucune villa à … », « sur demande », « à louer », « Voir les … », « Dans les notes ? », « … est à relancer aujourd’hui. », « Le prix de la villa de … est de nouveau … », « La villa de … est de nouveau en ligne (privée, masquée, archivée) », « Relancé le 18.12. », « Relance reportée au 19.12. », « Visite notée : … », « Ajoutées par Alix », « Par Alix », « Bien à l’écran : ».
- (É) Phrase absente de la note, soumise : pour « Envoie la fiche par e-mail à X », la note a deux versions (« Je n’envoie pas d’e-mail. J’envoie cette fiche à … sur WhatsApp ? » et, tranché le 18.12, la question dans « À traiter » avec « La fiche pour … est prête. »). Proposé : « Je n’envoie pas d’e-mail. La fiche pour … est prête. », la ligne « Envoyer à … ? » du lot 4 posant la question.
- Aucune donnée réelle ni vrai numéro dans les tests (`+41790001111`) ; aucune ligne Versions ; rien n'est fusionné ni déployé.

## Review Focus

- Un tour du panneau qui appelle `montrer_biens` puis `voir_annonce` : les cartes de la liste passent avant celles des chemins, et la réponse n'en porte pas plus de 25 en liste ni plus de 4 cartes simples. Test dans la tâche 2.
- Une fiche gardée pour un bien du site, puis « Envoie la fiche de l'autre bien à X » : la fiche gardée ne part pas (slug différent), la fiche anonyme est composée. Test dans la tâche 3.
- L'annulation réussie alors que le socle dort : l'annulation reste, le panneau montre la phrase quand même, la trace manque à Alix (noté en console). Test dans la tâche 5.
- La relecture des 30 s qui arrive pendant un tour : aucun message en double (même `id`), aucune réponse affichée deux fois. Test dans la tâche 7.
- « Dans les notes ? » puis Greg écrit autre chose : la ligne disparaît sans rien écrire. Test dans la tâche 6.

---

### Tâche 1. La signature v3 (megga-agents puis gestion, megga-backend)

**Fichiers :** `noyau/app.py` (`compte_signe`, `COMPTE_SIGNE`), `porte/src/index.js` (vérifier que la chaîne de requête passe telle quelle), `templates/myproperties/gestion/alix.mjs` (`compteSigne`), `alix-traiter.mjs` et les autres appels de `compteSigne` ; tests `tests/test_site_conversation.py`, `tests/gestion-alix-conversation.test.mjs`.

**Interfaces :** `compteSigne(cle, compte, methode, chemin, texte, params = null)` (params : `URLSearchParams` ou objet) ; `requeteCanonique(params) -> string` exportée de `signature.mjs` ; côté noyau `requete_canonique(requete) -> str`.

- [ ] Étape 1 : tests qui échouent. Noyau : `v3_accepte` ; `v3_requete_changee_refusee` (`tour=` d'un autre tour : 403) ; `v3_ordre_indifferent` (`n=1&tour=…` et `tour=…&n=1`) ; `v2_encore_accepte`. Gestion : l'en-tête commence par `v3:` et la signature attendue couvre `avant=…`.
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : `pytest tests/` et `npm test` en entier. Étape 5 : deux commits, un par dépôt.

### Tâche 2. Les consignes du panneau et les outils du tour (megga-agents, megga-prompts puis megga-multi-agents)

**Fichiers :** créer `noyau/panneau_consignes.py` (`CONSIGNES_DU_PANNEAU: str`) ; modifier `noyau/agent.py` (`contexte_du_tour` ajoute `CONSIGNES_DU_PANNEAU` quand `panneau.TOUR.get()` est un dict ouvert), `noyau/panneau.py` (`noter_liste(slugs: list[str]) -> None`, `liste() -> list[str]`, rendue dans la réponse sous `liste`), `packs/immobilier/annonces.py` (`montrer_biens`, `supprimer_annonce`), `noyau/app.py` (`liste` dans la réponse du tour ; `bien` accepté dans `POST /site/conversation`, `^[a-z0-9][a-z0-9-]{0,119}$`, ligne « Bien choisi : <slug> ») ; tests `tests/test_panneau_consignes.py` (nouveau), `tests/test_site_conversation.py`.

**Ce que disent les consignes (megga-prompts les écrit, en anglais comme la base, les phrases d'Alix en français mot pour mot) :** les refus et leur phrase exacte ; « Lequel ? » puis `montrer_biens` quand deux biens répondent à la demande et qu'aucun mot du titre ne tranche, le titre entre guillemets dans la réponse ; le portefeuille : compte, fourchette, puis `montrer_biens` avec tous les biens ; un compte rendu de visite : « J’ai noté la visite de … à …, à relancer … », la relance écrite par `recherche_client` ; « Avec qui ? », « De quel bien ? » ; une information sans ordre : « Je le mets dans les notes ? » ; « Bien choisi : » vaut le bien de la demande ; une trace relue d'annulation fait foi sur l'historique ; « fiche » sans slug dans `envoyer_a_un_contact` envoie la dernière fiche montrée.

- [ ] Étape 1 : tests qui échouent. `whatsapp_identique` (réglage éteint : `consignes()` et, pour chaque outil du rôle gestionnaire, nom, signature et description égaux à un instantané pris sur 9d7dfdea et rangé dans `tests/donnees/panneau_instantane.json`) ; `contexte_hors_tour_identique` ; `contexte_du_panneau` (dans `dans_le_tour`, le Contexte contient `CONSIGNES_DU_PANNEAU`) ; `phrases_mot_pour_mot` (chaque phrase de la liste des contraintes, propre au lot, est dans `CONSIGNES_DU_PANNEAU`) ; `montrer_biens_panneau` (trois slugs dont un masqué : `liste` rend les trois, aucun carrousel) ; `montrer_biens_hors_tour` (carrousel comme avant) ; `supprimer_refuse_dans_le_panneau` (rend « Je ne supprime pas de bien. Je peux archiver … » à dire, rien de préparé) ; `bien_choisi` (la ligne est dans le texte vu par le modèle, pas dans le fil).
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : `pytest tests/` en entier. Étape 5 : commit.

### Tâche 3. La fiche montrée part telle quelle (megga-agents, megga-multi-agents)

**Fichiers :** `packs/immobilier/annonces.py` (`fiche_pdf`, `modifier_fiche` : `garder_derniere_fiche(s, personne, media, nom, legende, slug)`), `packs/immobilier/visiteurs.py` (`envoyer_a_un_contact`) ; test `tests/test_outils_panneau.py`.

**Interfaces :** `garder_derniere_fiche(...) -> None` et `derniere_fiche(s, personne, slug: str) -> dict | None` (moins de 24 heures, même slug) dans `annonces.py`. Écrite et lue seulement si `panneau.TOUR` est ouvert, jamais sur WhatsApp, réglage allumé ou non.

- [ ] Étape 1 : tests qui échouent. `sans_prix_part_sans_prix` (fiche sans prix montrée dans le panneau, puis `envoyer_a_un_contact(fiche=True, slug)` : le document préparé a le `media` gardé, aucune composition) ; `hors_site_part` (sans slug : la fiche hors du site gardée) ; `autre_bien_recompose` ; `vieille_fiche_recompose` (25 heures) ; `whatsapp_reglage_eteint_inchange` (hors tour : composition anonyme, état non écrit) ; `whatsapp_reglage_allume_inchange` (réglage allumé, hors tour : même description, composition anonyme).
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : `pytest tests/`. Étape 5 : commit.

### Tâche 4. Le socle : journal, genres, attente (megga-agents, megga-backend)

**Fichiers :** `noyau/app.py` (`GENRES_DU_PANNEAU`, route `GET /site/appels`), `porte/src/index.js` (la route), `packs/immobilier/visiteurs.py` (lecture de `contacts_visiteurs`, `attendent_un_appel() -> set[str]`) ; tests `tests/test_journal_alix.py`, `tests/test_site_conversation.py`.

- [ ] Étape 1 : tests qui échouent. `appels_signes` (une personne de `contacts_visiteurs` de 3 jours : rendue ; de 8 jours : absente ; sans signature : 403) ; `journal_inchange` ; `genres_d_elle_meme` (un `bonjour` et un `demande` au fil sortent de `GET /site/conversation`, un `modele` non).
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : `pytest tests/` et `npm test` de la porte. Étape 5 : commit.

### Tâche 5. La gestion : trace de l'annulation, relecture, traces (fourseasonsproperties, megga-backend puis megga-base-donnees pour la table)

**Fichiers :** `alix.mjs` (annulation : trace ; `GET /alix/conversation?relire=1` sans prolonger ; `bien` dans le POST, vérifié sur les annonces), `serveur.mjs` (la relecture ne prolonge pas), créer `alix-traces.mjs` (table, `ecrireTrace(env, compte, cible, genre, texte)`, `tracesDe(env, compte, cible)`, route `GET /alix/traces`), `modules.mjs` (route du module) ; tests `tests/gestion-alix-conversation.test.mjs`, `tests/gestion-alix-traces.test.mjs` (nouveau, dans `npm test`), `tests/gestion-alix-panneau.test.mjs`.

**Table :**
```sql
CREATE TABLE IF NOT EXISTS alix_traces (
  id TEXT PRIMARY KEY, compte TEXT NOT NULL, cible TEXT NOT NULL,  -- cible : l'id d'une recherche
  genre TEXT NOT NULL, texte TEXT NOT NULL, quand INTEGER NOT NULL  -- genre : relance | report | visite
);
CREATE INDEX IF NOT EXISTS alix_traces_cible ON alix_traces (compte, cible, quand);
```

**Interfaces :** la réponse de l'annulation gagne `message: {id, texte, quand, cartes}` (la trace telle qu'écrite, ou `null` si le socle a refusé ; `texte` toujours rendu).

- [ ] Étape 1 : tests qui échouent. `annulation_trace` (le socle reçoit la phrase exacte, signée v3) ; `annulation_socle_en_panne` (200, `message.id` nul, phrase rendue) ; `relire_ne_prolonge_pas` (pas de `Set-Cookie`) ; `traces_de_contacts` ; `bien_inconnu_400` ; `greg_ne_voit_rien` étendu (`/alix/traces` et `?relire=1` : 404 hors liste).
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : `npm test`. Étape 5 : commit.

### Tâche 6. « À traiter » : attente WhatsApp, « Dans les notes ? », relance du matin (fourseasonsproperties, megga-backend)

**Fichiers :** `alix-traiter.mjs` (genre `appel` depuis `GET /site/appels`, `w-<empreinte>` ; genre `note`, `q-<id du message>`, gestes `oui`, `non` ; trace « … est à relancer aujourd’hui. » une fois par jour et par recherche après 8 h, carte client rangée avec le message) ; les gestes relance et appel écrivent `alix_traces` ; tests `tests/gestion-alix-traiter.test.mjs`.

- [ ] Étape 1 : tests qui échouent. `appel_whatsapp` (`/site/appels` : ligne « Attend un appel », Oui la ferme) ; `appel_deja_client` (numéro d'une recherche : même ligne, nom de la recherche) ; `dans_les_notes_oui` (note écrite, `auteur: "alix"`, trace « Je l’ai mis dans les notes : « … » ») ; `dans_les_notes_non` ; `dans_les_notes_depasse` (Greg a écrit depuis : pas de ligne) ; `relance_du_matin_une_fois` (deux lectures après 8 h : une trace ; avant 8 h : aucune) ; `relance_trace_contacts` (« Relancé le 19.12. »).
- [ ] Étape 2 : ils échouent. Étape 3 : coder. Étape 4 : `npm test`. Étape 5 : commit.

### Tâche 7. Le panneau (fourseasonsproperties, megga-frontend)

**Fichiers :** `app/alix.js`, `app/alix.css`, `app/api.js` ; test `tests/gestion-navigateur.test.mjs`.

Repris de la maquette : la liste de cartes sous une réponse (quatre au plus, prix seul, « Voir les N » qui ouvre le portefeuille filtré) ; « Lequel ? » : cartes choisissables, `aria-current` sur la choisie, renvoi avec `bien` et la puce sous la bulle ; la phrase d'annulation dans le fil avec la carte du bien ; la relecture toutes les 30 s (ouvert et page visible ; fermé : bouton en sable si un message neuf) ; la ligne « Dans les notes ? » ; le bloc « Suivi » de la fiche client dans Contacts ; « Ajoutées par Alix » dans Notes. Les skills de design de `~/.claude/CLAUDE.md` s'appliquent ; les règles de Julien passent avant (pas de texte explicatif, pas de redondance, un seul cadre bleu, 16 px).

- [ ] Étape 1 : test navigateur qui échoue (porte simulée) : question sur le portefeuille (6 biens : 4 cartes, « Voir les 6 ») ; « Lequel ? » puis toucher ; annulation puis phrase ; message d'elle-même arrivé à la relecture ; « Dans les notes ? » Oui ; Contacts et Notes avec leurs traces ; compte hors liste : rien de tout cela. À 1440×900 et 390×844.
- [ ] Étape 2 : il échoue. Étape 3 : coder. Étape 4 : `npm run test:navigateur`. Étape 5 : commit.

### Tâche 8. Évaluations, vérification et PR

- [ ] `tests/test_panneau_evaluations.py` (décision 13), écrit par megga-prompts ; le premier niveau passe ; le second lancé si une clé est fournie.
- [ ] `npm test`, `npm run test:navigateur` ; `pytest tests/` et les tests de la porte.
- [ ] La gestion servie en local, porte simulée, à 1440×900 et 390×844 ; puis un compte hors liste.
- [ ] Deux PR en brouillon, poussées, non fusionnées, sans ligne Versions. Worktree `/Users/megga/megga-agents-lot5` supprimé. Relecture megga-relecture-code et megga-securite-appli (signature, notes écrites par la gestion) recommandée, pas lancée.
