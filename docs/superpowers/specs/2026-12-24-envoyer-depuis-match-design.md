# Envoyer un bien au client depuis Match

Demande de Greg (vocal du 24.12.2026), approche « Le bien directement » choisie par Julien le même jour. État : approuvé ; le 24.12.2026, Julien demande de l'ouvrir directement à Greg.

## But

Greg lit ses correspondances sur son téléphone. Un bouton « Envoyer » à côté du client fait partir le bien par WhatsApp, au nom de Four Seasons Properties, sans passer par une conversation avec Alix.

## Ce que voit Greg

- « Envoyer » à côté du client ; « Valider » reste pour un bien envoyé autrement.
- Un aperçu du message exact, le numéro et la case de l'accord du client s'ils manquent. Le numéro et l'accord se gardent dans la fiche du client.
- L'état réel : en route, envoyé, remis, refusé. Refusé ou pas parti : un bouton ouvre son propre WhatsApp avec le message prêt (`wa.me`).
- Une fois remis, le bien s'inscrit dans Envois (origine `match`), avec la relance à quatre jours.

## Ce que reçoit le client

Texte validé par Julien et soumis à Meta le 24.12.2026 (catégorie marketing), {{2}} étant « Villa contemporaine, Cologny, 6 800 000 CHF » :

> Bonjour {{1}}, un bien correspond à la recherche que vous avez confiée à Four Seasons Properties : {{2}}. Touchez le bouton pour recevoir la fiche.

Boutons « Recevoir la fiche » et « Pas pour moi ». Le premier envoie la fiche PDF anonyme. Le second note le refus dans Envois et n'envoie rien. L'adresse du bien ne part jamais.

Dans les 24 heures qui suivent un message du client, le même texte part en message à deux boutons, sans modèle. Au-delà, par le modèle `fsp_agent_bien`.

## Approches

1. **Le bien directement (choisie).** Un nouveau modèle montre le bien dès le premier message. Il faut l'accord de Meta et celui du client.
2. Le modèle d'ouverture déjà approuvé. Rien à demander à Meta, mais le client ne voit pas le bien avant d'avoir touché un bouton.
3. Un lien `wa.me` seul. Rien ne dépend de Meta, mais Greg envoie à la main et rien ne se suit. Gardé comme repli.

## Fonctionnement

La gestion décide et garde l'état ; le socle envoie et dit ce que Meta répond.

1. La gestion contrôle (recherche du courtier, bien en ligne, numéro international, accord), range une ligne `envois_whatsapp` avec une clé, puis appelle le socle en compte signé.
2. Le socle range l'envoi sous cette clé et répond aussitôt. En tâche de fond : fiche anonyme composée et déposée chez Meta, puis message.
3. À chaque état, le socle le pousse à la gestion, et recommence tant que la gestion ne l'a pas pris, un jour au plus.
4. À « remis », la gestion inscrit l'envoi, une seule fois.

La même clé ne fait partir qu'un message : un double clic ou une réponse perdue ne double rien.

Meta rend un repère posé à l'envoi (`biz_opaque_callback_data`) dans ses accusés. La porte ne réveille le conteneur pour « remis » ou « lu » que si ce repère commence par `bien:`. « Lu » vaut « remis », car Meta n'envoie pas toujours « remis » quand la conversation est ouverte.

## Verrous

- Gestion : module `envoi-match`, ouvert aux seuls comptes de `acces/envoi-match-comptes.json` (R2). Absente : fermé à tous.
- Socle : `gestion.envoi_match`, faux par défaut. Hors de `essai_comptes` : la liste de la gestion décide seule des comptes.

## Hors du périmètre

L'envoi à plusieurs clients d'un coup, l'envoi depuis la fiche du bien, le choix de la langue dans l'aperçu, le retrait de l'accord depuis la fiche.
