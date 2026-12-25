// Les versions de la gestion (Julien, 20.11.2026) : le numéro en petit sous Réglages et Déconnexion, et la page qui
// dit, pour chacune, sa date et ce qui a changé. Une version de plus : une entrée en tête de la liste.
// Chaque changement dit sa nature, comme les notes de version des logiciels (Julien, 22.11.2026) : [genre, texte],
// genre « Nouveauté », « Amélioration » ou « Fix ». Les versions d'avant n'en ont pas.
// Un fix dit en quelques mots ce qui était cassé, puis ce qui marche, comme dans le développement ; la liste est en
// tirets (Julien, 26.11.2026).
const VERSIONS = [
  {
    numero: "V2.27.0",
    date: "25 décembre 2026",
    changements: [
      ["Nouveauté", "Une recherche ajoutée dans Contacts arrive sur WhatsApp dans les minutes qui suivent, avec les biens de l'agence qui y répondent. S'il n'y en a aucun, Alix cherche sur les portails."],
      ["Nouveauté", "Pour un bien de l'agence, Alix prépare le message au client. Il part après un « oui »."],
    ],
  },
  {
    numero: "V2.26.0",
    date: "25 décembre 2026",
    changements: [
      ["Nouveauté", "Alix est dans la gestion. On lui écrit, on lui dicte ou on lui donne un PDF ou une photo, dans la même conversation que sur WhatsApp."],
      ["Nouveauté", "Alix change un prix, masque ou archive un bien, et « Annuler » remet tout comme avant. Un message ou une fiche pour un client attend un accord avant de partir."],
      ["Nouveauté", "« À traiter » réunit en haut de la conversation ce qui attend une réponse, par exemple un client à relancer."],
      ["Nouveauté", "La fiche d'un contact a une civilité, Madame ou Monsieur."],
    ],
  },
  {
    numero: "V2.25.0",
    date: "24 décembre 2026",
    changements: [
      ["Nouveauté", "La page Envois réunit les biens envoyés aux clients. Chaque ligne dit s'il faut relancer, si la réponse est attendue ou ce que le client a répondu."],
      ["Nouveauté", "Quatre jours après un envoi sans réponse, Alix demande sur WhatsApp si le client a répondu. On lui répond là, ou on déplace le rappel dans Envois."],
      ["Nouveauté", "« Nouvel envoi » ajoute à la main un bien envoyé autrement, avec sa date et son rappel."],
    ],
  },
  {
    numero: "V2.24.0",
    date: "24 décembre 2026",
    changements: [
      ["Nouveauté", "Dans Match, « Envoyer » fait partir un bien au client par WhatsApp. Le message, le numéro et l'accord du client se relisent avant l'envoi."],
      ["Nouveauté", "Le client répond par « Recevoir la fiche » ou « Pas pour moi ». Dans Match, sa ligne dit si le message est remis ou refusé, et ce qu'il a répondu."],
      ["Amélioration", "Dans Match, « Valider » s'appelle maintenant « Déjà envoyé »."],
    ],
  },
  {
    numero: "V2.23.2",
    date: "24 décembre 2026",
    changements: [
      ["Fix", "Sur la page d'un client, Entrée ne faisait rien tant que la note précédente s'enregistrait. Deux notes à la suite partent maintenant toutes les deux, et leurs textes reviennent dans le champ si l'enregistrement échoue."],
      ["Fix", "Ouverte pendant le chargement de la page, la fenêtre Réglages montrait un site sous mot de passe comme visible par tout le monde. Les sites s'y affichent maintenant une fois leurs réglages lus."],
    ],
  },
  {
    numero: "V2.23.1",
    date: "24 décembre 2026",
    changements: [
      ["Fix", "Un message, par exemple « Biens enregistrés. », disparaissait aussitôt s'il arrivait au moment où le précédent s'effaçait. Il reste maintenant affiché le temps de le lire."],
    ],
  },
  {
    numero: "V2.23.0",
    date: "24 décembre 2026",
    changements: [
      ["Amélioration", "Une case à cocher remplace les boutons là où on dit oui ou non : le type de bien d'un contact, les sites d'un accès, le mot de passe commun, la question « Accès à ce bien » et les réglages d'Alix."],
      ["Amélioration", "Dans Réglages, chaque site a deux cases, Avec mot de passe et Fiches verrouillées. Le mot de passe du site est à côté de la première."],
      ["Amélioration", "Rendre un site visible par tout le monde demande maintenant une confirmation."],
    ],
  },
  {
    numero: "V2.22.2",
    date: "24 décembre 2026",
    changements: [
      ["Fix", "À la création d'un bien, la question « Accès à ce bien » pouvait rouvrir ce bien à une personne à qui on venait de le bloquer sur un autre appareil, ou remettre un cadenas sur une carte masquée. Elle n'enregistre plus que les choix qu'on change. Si un choix affiché a changé ailleurs entre-temps, elle le dit et reste ouverte."],
    ],
  },
  {
    numero: "V2.22.1",
    date: "24 décembre 2026",
    changements: [
      ["Amélioration", "Dans la fenêtre Biens d'une personne, une case par bien remplace les boutons Ouvert et Bloqué. « Tout ouvrir » est en haut de la liste, et Tous, Ouverts et Bloqués la trient."],
      ["Amélioration", "Carte masquée, Photo floutée, Texte caché et Mot de passe du bien se cochent une fois pour tous les biens bloqués. La flèche d'un bien le règle à part."],
      ["Amélioration", "La recherche de la fenêtre Biens trouve les mots dans n'importe quel ordre, et le nom du site. Pendant une recherche, la case du haut n'ouvre ou ne bloque que les biens trouvés."],
      ["Fix", "Un bien rouvert puis bloqué de nouveau perdait ses réglages. Il les retrouve, et « Tout ouvrir » ne lève plus le blocage d'un bien archivé."],
      ["Fix", "Un bien bloqué sur un autre appareil se rouvrait quand on enregistrait la fenêtre Biens d'une personne, restée ouverte entre-temps. La fenêtre reprend maintenant ce blocage et garde ce qu'on vient de choisir."],
    ],
  },
  {
    numero: "V2.22.0",
    date: "24 décembre 2026",
    changements: [
      ["Nouveauté", "La page Accès passe en cartes : chaque personne a son avatar, ses sites et sa dernière connexion. Les filtres Genève, Dubaï et Marbella et la recherche sont en haut, les accès expirés et révoqués sont regroupés en bas."],
      ["Nouveauté", "Le menu « … » d'une carte donne Mot de passe, Biens, Modifier, Fermer les sessions, Révoquer et Supprimer, sans ouvrir la personne. Sur iPhone, il s'ouvre en bas de l'écran."],
      ["Amélioration", "Un clic sur une carte ouvre la page de la personne : ses connexions, ses biens et ses gestes. Révoquer et Supprimer sont à l'écart, en bas."],
      ["Amélioration", "Dans Nouvel accès, les sites se cochent, le mot de passe se génère et se copie dans son champ, et la date de fin s'affiche sous la durée."],
      ["Fix", "Corriger le nom d'une personne pouvait lui rendre un site retiré entre-temps sur un autre appareil. Ses sites ne changent plus que si on les coche ou les décoche."],
    ],
  },
  {
    numero: "V2.21.1",
    date: "24 décembre 2026",
    changements: [
      ["Amélioration", "Dans la gestion, la bande grise à droite des pages a disparu : seul le curseur se voit quand on défile."],
    ],
  },
  {
    numero: "V2.21.0",
    date: "24 décembre 2026",
    changements: [
      ["Amélioration", "La page Versions se lit jour par jour : le dernier jour est ouvert, les autres s'ouvrent d'un clic, et la liste se filtre par nouveauté, amélioration ou fix."],
    ],
  },
  {
    numero: "V2.20.4",
    date: "24 décembre 2026",
    changements: [
      ["Nouveauté", "La page de connexion montre la rade de Genève, où le jet d'eau coule."],
      ["Amélioration", "Tant qu'aucun mode n'est choisi dans Réglages, la page de connexion suit le mode clair ou sombre du téléphone ou de l'ordinateur."],
    ],
  },
  {
    numero: "V2.20.3",
    date: "24 décembre 2026",
    changements: [
      ["Amélioration", "Dans Notes, la dictée démarre plus vite après un clic sur le micro."],
    ],
  },
  {
    numero: "V2.20.2",
    date: "23 décembre 2026",
    changements: [
      ["Amélioration", "Dans le Portefeuille sur téléphone, chaque bien tient en trois lignes courtes : son titre, sa commune et son prix."],
    ],
  },
  {
    numero: "V2.20.1",
    date: "23 décembre 2026",
    changements: [
      ["Fix", "Des mots de passe essayés en rafale sur un bien ou sur le cadenas passaient sous le plafond de dix essais. Chaque essai est compté avant d'être vérifié."],
      ["Amélioration", "Dix mauvais mots de passe depuis une même adresse ferment pour un quart d'heure la connexion à la gestion et l'entrée d'un site."],
      ["Amélioration", "Un visiteur envoie cinq demandes d'information par heure au plus."],
      ["Amélioration", "Après cette mise à jour, un visiteur entré par un mot de passe le saisit une fois de plus."],
    ],
  },
  {
    numero: "V2.20.0",
    date: "23 décembre 2026",
    changements: [
      ["Fix", "La recherche des biens ne trouvait pas « villa cologny », ni un bien caché par un filtre resté posé. Elle cherche chaque mot, dans tous les biens, et rend les filtres quand on l'efface."],
      ["Fix", "La page d'un client s'arrêtait à vingt biens. Elle les compte et les montre tous."],
      ["Fix", "Le menu rouvrait le dernier client ou le dernier partenaire. Il ouvre la liste."],
      ["Fix", "Les retours perdaient l'endroit où vous étiez dans la liste. Ils y ramènent, et un client ouvert depuis un bien ramène à ce bien."],
      ["Fix", "Recharger la page ramenait à Genève. Vous retrouvez l'écran où vous étiez, à la même hauteur."],
      ["Fix", "Sur iPhone, le haut de Match, Accès et des partenaires passait sous l'encoche. Il est dégagé."],
      ["Fix", "Dans Fiches PDF sur téléphone, le bouton + couvrait la corbeille d'un bien. Il est à droite de la recherche."],
      ["Fix", "Dans la liste des biens sur ordinateur, le prix s'affichait deux fois."],
      ["Amélioration", "Clients et partenaires se cherchent aussi par téléphone et par e-mail."],
      ["Amélioration", "Dans Fiches PDF sur téléphone, chaque bien tient en deux lignes : son titre et sa commune."],
      ["Amélioration", "Archiver un bien se défait d'un clic sur « Annuler »."],
      ["Amélioration", "Les paramètres d'Alix ne montrent que les réglages qu'elle applique."],
      ["Amélioration", "Les longs titres se lisent en entier dans Notes, et sur deux lignes dans Match."],
      ["Amélioration", "Pendant le chargement, la place des lignes se dessine en gris, et les nombres paraissent une fois lus."],
      ["Amélioration", "Les textes gris sont plus foncés, et la ligne survolée se pose sur un fond."],
      ["Amélioration", "Sur un écran de portable, le menu se resserre pour tenir en entier, Réglages et Déconnexion compris."],
    ],
  },
  {
    numero: "V2.19.1",
    date: "23 décembre 2026",
    changements: [
      ["Fix", "Dans Activité, un clic sur une personne n'ouvrait plus rien depuis le 19 décembre. Sa conversation avec Alix s'ouvre de nouveau."],
    ],
  },
  {
    numero: "V2.19.0",
    date: "23 décembre 2026",
    changements: [
      ["Amélioration", "Toutes les icônes de la gestion sont redessinées, pleines."],
    ],
  },
  {
    numero: "V2.18.0",
    date: "21 décembre 2026",
    changements: [
      ["Amélioration", "Vos accès aux sites restent connectés un an, repoussé à chaque visite."],
      ["Nouveauté", "Dans Accès, les visites de chaque site : aujourd'hui, sur 7 jours, sur 30 jours, et une barre par jour. Les robots ne comptent pas."],
      ["Nouveauté", "Dans Accès, « Fermer les sessions » déconnecte un accès sur tous ses appareils, sans changer son mot de passe."],
    ],
  },
  {
    numero: "V2.17.0",
    date: "21 décembre 2026",
    changements: [
      ["Nouveauté", "Dans « Modifier l'annonce », Le bien a neuf champs de plus : années de construction et de rénovation, chauffage, énergie, surface utile, terrasse, ascenseur, appartement indépendant et dépendance. Ils s'affichent sur la fiche du site, en français et en anglais, et sur la fiche PDF."],
      ["Amélioration", "Les chambres d'une recherche peuvent être une fourchette : « 5 à 6 » ou « 5/6 ». Match ne propose que les biens dans la fourchette."],
      ["Amélioration", "Le champ « Où » d'une recherche propose les communes dès les premières lettres. On en choisit plusieurs et on les retire une à une. Les quartiers de Marbella et de Dubaï aussi."],
    ],
  },
  {
    numero: "V2.16.1",
    date: "21 décembre 2026",
    changements: [
      ["Fix", "Les biens masqués se mêlaient aux biens visibles : ils ne sont plus que dans « Masqués »."],
      ["Fix", "Un bien écarté dans Match restait sur la page du client et sur la fiche du bien : il n'y est plus."],
      ["Fix", "Sur iPhone, la fiche PDF restait avec coordonnées dans l'éditeur : « Avec coordonnées » et « Anonyme » sont en haut, l'aperçu et le PDF téléchargé suivent ce choix."],
      ["Fix", "Sur iPhone, « Plus » cachait la barre du bas : elle reste là, et toucher Plus de nouveau le referme."],
      ["Fix", "Sur le site, revenir à l'accueil par le logo ramenait tout en haut : la page revient sur le bien qu'on vient de voir."],
      ["Amélioration", "Chalet s'ajoute aux types de bien. Il compte avec les villas, et un client qui cherche un chalet le reçoit dans Match."],
    ],
  },
  {
    numero: "V2.16.0",
    date: "19 décembre 2026",
    changements: [
      ["Nouveauté", "La page d'un client est repensée. Le nom en grand, avec Appeler, Écrire sur WhatsApp et Modifier à côté. Dessous, le téléphone, l'e-mail, qui l'a envoyé et la date de relance, en orange quand elle approche."],
      ["Nouveauté", "Sa recherche se lit d'un coup d'œil, un critère par ligne, chacun avec son icône. Les biens qui correspondent suivent, avec leur photo, la date d'envoi et le retour du client."],
      ["Amélioration", "Les notes du client sont dans une colonne à droite, l'épinglée en tête. « Supprimer » passe tout en bas, en petit."],
      ["Amélioration", "Sous les notes d'un client ou d'un bien, « Voir dans Notes » n'apparaît que s'il reste des notes cachées, et sans redire leur nombre."],
      ["Amélioration", "Sur iPhone, trois boutons ronds sous le nom : appeler, WhatsApp et e-mail."],
      ["Amélioration", "Dans la liste des clients, chaque ligne montre le nombre de biens et la date de relance. Sur iPhone, Clients et Partenaires n'ont plus de nombre."],
    ],
  },
  {
    numero: "V2.15.1",
    date: "19 décembre 2026",
    changements: [
      ["Amélioration", "Après le mot de passe, la gestion s'ouvre tout de suite : plus de coche ni de carte blanche qui s'étire, plus de boîte « Vous êtes connecté » sur le site. Le bouton reste sur « Connexion en cours… » jusqu'à l'ouverture. Si la session est déjà ouverte, Login mène directement à la gestion."],
    ],
  },
  {
    numero: "V2.15.0",
    date: "19 décembre 2026",
    changements: [
      ["Nouveauté", "Le mode sombre, en gris Graphite, et cinq couleurs au choix : Bleu, Bordeaux, Sapin, Bronze et Prune. Ils se choisissent dans Réglages, en bas à gauche, sous Apparence. Le choix reste sur l'appareil."],
      ["Nouveauté", "Une fenêtre Nouveautés s'ouvre une fois à la connexion, avec « Essayer » pour passer en sombre."],
      ["Amélioration", "Réglages est rangé sur une colonne : l'Apparence en tête, puis Genève, Dubaï, Marbella et le cadenas, chacun dépliable. Le mot de passe se copie d'un clic dans son champ."],
      ["Amélioration", "Les paramètres d'Alix sont regroupés par blocs. Ce qu'elle fait seule tient dans une grille, et Les partenaires, Le suivi, Ses réponses et Sa mémoire sont plus clairs."],
      ["Amélioration", "Les boutons « Télécharger », « PDF » et « Voir sur le site » n'ont plus de flèche."],
    ],
  },
  {
    numero: "V2.14.6",
    date: "18 décembre 2026",
    changements: [
      ["Fix", "Sur une fiche en anglais, « Modifier » n'ouvrait que les textes : impossible de donner les chambres, les salles de bains ou le terrain sans repasser en français. Le panneau a maintenant ses trois onglets dans les deux langues, Prix, Les textes et Le bien ; seuls les textes sont en anglais."],
    ],
  },
  {
    numero: "V2.14.5",
    date: "18 décembre 2026",
    changements: [
      ["Fix", "Match proposait des biens avec une chambre de moins que la demande du client : un appartement d'une chambre pour une cliente qui en veut deux. Un bien a maintenant au moins les chambres demandées. La surface garde sa marge."],
      ["Fix", "Le retour depuis un bien ouvert dans la page d'un client ramenait au portefeuille de Genève. Il ramène maintenant au client, puis à Match."],
      ["Fix", "Quand la création d'une annonce était refusée, le message ne restait que quelques secondes, derrière la fenêtre. Il reste maintenant écrit dans la fenêtre, au-dessus de « Créer l’annonce »."],
      ["Amélioration", "La page d'un client montre toute sa recherche dès l'ouverture. « Moins » la replie."],
      ["Amélioration", "La note de la fiche d’un client se nomme comme les autres notes : sa première ligne est son titre, et ce titre se change dans Notes. Elle ne s’appelle plus toujours « Notes de la fiche »."],
    ],
  },
  {
    numero: "V2.14.4",
    date: "18 décembre 2026",
    changements: [
      ["Fix", "Le nombre à côté de Match comptait seulement les correspondances pas encore ouvertes : 1 dans le menu pour 13 biens dans la liste. Il compte maintenant les biens qui attendent encore votre Valider ou votre Écarter, comme la liste. Le point bleu signale toujours ce qui est nouveau."],
    ],
  },
  {
    numero: "V2.14.3",
    date: "18 décembre 2026",
    changements: [
      ["Amélioration", "Un enregistrement fait dans la gestion paraît sur les sites en quelques secondes."],
    ],
  },
  {
    numero: "V2.14.2",
    date: "17 décembre 2026",
    changements: [
      ["Fix", "Sur les sites, une carte ne montrait plus son cadenas tant que votre session du cadenas n’était pas ouverte : vous ne pouviez plus cacher un bien. Ajoutez #cadenas à la fin de l’adresse du site : chaque carte reprend son cadenas ouvert, et le premier clic demande le mot de passe du cadenas."],
    ],
  },
  {
    numero: "V2.14.1",
    date: "17 décembre 2026",
    changements: [
      ["Amélioration", "À la connexion, les bulles bleues flottent librement, et vous pouvez les attraper et les lancer."],
      ["Amélioration", "En appuyant sur « Se connecter », une roue tourne dans le bouton, puis une coche se trace et la carte s’ouvre sur votre gestion. Un mot de passe refusé fait passer le bouton au rouge, avec une croix."],
      ["Amélioration", "La gestion s’ouvre plus vite : votre photo du menu est 120 fois plus légère, et le navigateur garde les fichiers de la gestion tant qu’ils ne changent pas."],
    ],
  },
  {
    numero: "V2.14.0",
    date: "15 décembre 2026",
    changements: [
      ["Nouveauté", "Notes se range comme les Notes du Mac : vos dossiers à gauche, la liste au milieu, la note ouverte à droite. Sur l’iPhone, Dossiers, la liste puis la note s’enchaînent, avec un retour en haut à gauche."],
      ["Nouveauté", "Une note d’Alix montre d’où elle vient : touchez la barre au-dessus du titre pour voir ce qu’Alix a fait et ses ajouts."],
      ["Nouveauté", "Glissez une note dans la liste : jusqu’au bout vers la gauche, elle part à la corbeille ; vers la droite, elle s’épingle. Dans la corbeille, vers la droite, elle revient."],
      ["Amélioration", "Les liens vers vos biens et vos clients et le rappel ont des bulles plus sobres."],
      ["Amélioration", "La toile libre, le zoom et « Plein écran » s’en vont : chaque note se retrouve dans la liste, de la plus récente à la plus ancienne."],
    ],
  },
  {
    numero: "V2.13.6",
    date: "15 décembre 2026",
    changements: [
      ["Amélioration", "À « combien de biens à Cologny ? », Alix donne le nombre de biens affichés, leurs types et leurs chambres, et une fourchette de prix par commune et type dès 3 biens."],
    ],
  },
  {
    numero: "V2.13.5",
    date: "15 décembre 2026",
    changements: [
      ["Fix", "Sur votre téléphone, le site de Genève vous déconnectait encore après 5 minutes sans activité : la règle d’hier ne couvrait que votre premier accès. Votre accès du téléphone reste maintenant ouvert jusqu’à ce que vous cliquiez sur « Déconnexion »."],
    ],
  },
  {
    numero: "V2.13.4",
    date: "15 décembre 2026",
    changements: [
      ["Amélioration", "Alix dit aux partenaires de Greg combien de ses biens répondent, masqués compris, sans rien en montrer. Les visiteurs n’entendent que les biens affichés."],
      ["Fix", "Une question d’un visiteur arrivait à Greg avec un code, comme « Question d’un visiteur (9N7) », même quand Alix connaissait son nom. Elle arrive maintenant à son nom, par exemple « Question de Tania », et Greg répond en nommant la personne."],
    ],
  },
  {
    numero: "V2.13.3",
    date: "15 décembre 2026",
    changements: [
      ["Fix", "Sur l’accueil des trois sites, les biens plus bas dans la grille clignotaient en arrivant à l’écran : ils disparaissaient puis revenaient en fondu. Ils arrivent maintenant une seule fois, en douceur."],
      ["Fix", "La carte d’un bien s’affichait vide, puis sa photo tombait d’un coup. La photo arrive maintenant en fondu dès qu’elle est chargée, et celles de la première rangée se chargent tout de suite."],
      ["Amélioration", "Pour un visiteur connecté à Genève, les photos des biens restent une heure dans son navigateur. Revenir à l’accueil ne les recharge plus une par une."],
    ],
  },
  {
    numero: "V2.13.2",
    date: "15 décembre 2026",
    changements: [
      ["Amélioration", "Un changement enregistré dans la gestion arrive sur les trois sites en 2 à 3 minutes, au lieu de 6 à 7. Genève, Marbella et Dubaï se publient en même temps."],
    ],
  },
  {
    numero: "V2.13.1",
    date: "15 décembre 2026",
    changements: [
      ["Fix", "Sur l’iPad et l’iPhone, le retour arrière du navigateur quittait la gestion au lieu de revenir à la page d’avant. Il revient maintenant à la page précédente, à l’endroit où vous l’aviez laissée : de la fiche d’un bien à la liste, d’un client à vos contacts. L’avance rouvre la page suivante."],
      ["Amélioration", "Une fenêtre ou une feuille ouverte, comme « Plus », se ferme d’abord au retour arrière, comme dans une application. Une note commencée dans une fiche reste ouverte pour ne rien perdre."],
    ],
  },
  {
    numero: "V2.13.0",
    date: "15 décembre 2026",
    changements: [
      ["Nouveauté", "Match, sous Contacts : les biens qui répondent aux recherches de vos clients, les plus récents d’abord. Un point bleu signale ce qui est nouveau, et le menu en donne le nombre."],
      ["Nouveauté", "Pour chaque client, Valider ou Écarter. Valider note le bien dans sa recherche, visible dans Contacts ; Écarter le retire de Match pour de bon. Les deux s’annulent pendant six secondes. Rien ne part vers le client : vous le contactez vous-même."],
      ["Amélioration", "Dans Contacts, un bien envoyé à un client se lit par son titre, plus par sa référence."],
    ],
  },
  {
    numero: "V2.12.0",
    date: "14 décembre 2026",
    changements: [
      ["Nouveauté", "La dictée dans les notes, sur l’ordinateur et sur l’iPhone : touchez le micro de la note et parlez. Le texte s’écrit à l’endroit du curseur pendant que vous parlez, puis il est remis au propre. Le bouton d’arrêt montre le temps écoulé, et la dictée n’a pas de limite de durée."],
      ["Nouveauté", "Après la mise au propre, « Annuler » remet pendant 8 secondes le texte tel que vous l’avez dit. Si la mise au propre échoue, rien n’est enregistré avant votre choix : réessayer, garder le texte tel quel ou le supprimer."],
    ],
  },
  {
    numero: "V2.11.0",
    date: "14 décembre 2026",
    changements: [
      ["Nouveauté", "Au bureau, les notes se posent librement sur une toile : vous les déplacez, les redimensionnez par le coin, et chacune garde sa place d’un appareil à l’autre."],
      ["Nouveauté", "La toile se zoome par la barre en bas à droite ou avec Ctrl et la molette ; « Tout voir » montre toutes les notes, « Ranger » les aligne."],
      ["Amélioration", "Un double-clic sur la toile pose une note à cet endroit ; une note envoyée par Alix arrive en haut à droite de la vue."],
      ["Amélioration", "Le réglage « Pleine largeur » ou « Parmi les notes » disparaît : chaque groupe reste où vous l’avez posé."],
      ["Fix", "La nouvelle note naissait sous les groupes, hors de l’écran ; elle naît maintenant au centre de la vue."],
    ],
  },
  {
    numero: "V2.10.5",
    date: "14 décembre 2026",
    changements: [
      ["Nouveauté", "Dans la fiche d’un client, chaque note a son menu « … » : Épingler, Rappel, Supprimer. Supprimer l’efface aussi de Notes. Une note qui parle de deux clients quitte seulement la fiche de celui-ci."],
      ["Nouveauté", "Dans Notes, une note liée à un client se retire avec « Retirer de Notes » : elle reste dans la fiche du client, avec son rappel WhatsApp."],
      ["Amélioration", "Les notes de la fiche d’un client se rangent de la plus récente à la plus ancienne, les épinglées d’abord. « Notes de la fiche » n’est plus forcée en tête."],
      ["Nouveauté", "Un champ « Étage » dans « Le bien », à la création et dans « Modifier » : « 4 », « 4 et 5 » ou « 4ᵉ et 5ᵉ » pour un duplex s’enregistrent tels quels. Deux étages font la ligne « Étages » sur la fiche, traduite en anglais (« 4th and 5th »)."],
    ],
  },
  {
    numero: "V2.10.4",
    date: "14 décembre 2026",
    changements: [
      ["Amélioration", "Vous n’êtes plus déconnecté après 15 minutes sans activité : la gestion reste ouverte jusqu’à ce que vous cliquiez sur « Déconnexion »."],
      ["Amélioration", "Sur les trois sites aussi, votre accès n’est plus déconnecté après 5 minutes sans activité : le site reste ouvert jusqu’à ce que vous cliquiez sur « Déconnexion ». Les accès de vos clients se ferment toujours après 5 minutes."],
      ["Amélioration", "Sur les trois sites, le menu « Trier » propose « Les plus récents » : le dernier bien ajouté passe en tête. En anglais, « Newest »."],
    ],
  },
  {
    numero: "V2.10.3",
    date: "14 décembre 2026",
    changements: [
      ["Fix", "Sur le site de Genève, 18 cartes étaient presque vides : la surface, les chambres, les salles de bains ou le terrain manquaient. La carte reprend aussi les chiffres clés de la fiche et la surface de la parcelle, et dix annonces ont reçu les chiffres que donnaient leur description ou leur plaquette."],
      ["Fix", "Une carte affichait « 4 chambres et un bureau » en entier, ou « 0 m² terrain » : elle affiche « 4 » chambres, et rien quand le chiffre vaut zéro."],
      ["Amélioration", "Les cartes des trois sites sont alignées : un titre court ou long a la même taille, et la place de deux lignes. Le quartier, le prix et les chiffres tombent à la même hauteur d’une carte à l’autre."],
      ["Amélioration", "Sur les trois sites, un visiteur ne voit le cadenas que sur un bien fermé : verrou du site ou bien bloqué pour son accès. Un bien ouvert n’en a plus. Votre session du cadenas ouverte, vous gardez le cadenas de chaque carte pour verrouiller un bien."],
    ],
  },
  {
    numero: "V2.10.2",
    date: "14 décembre 2026",
    changements: [
      ["Amélioration", "Sur la fiche d’un bien, dans le cadre bleu du bas, le lieu passe sous le titre avec son repère, et l’accroche s’écrit en blanc, en texte courant, au lieu de capitales bleues."],
      ["Amélioration", "Dans « Accès », un tri de plus : « Dernière connexion » met en tête la personne qui s’est connectée le plus récemment, sur l’un des trois sites."],
    ],
  },
  {
    numero: "V2.10.1",
    date: "14 décembre 2026",
    changements: [
      ["Amélioration", "Une note peut contenir jusqu’à 100 000 caractères, au lieu de 10 000."],
    ],
  },
  {
    numero: "V2.10.0",
    date: "14 décembre 2026",
    changements: [
      ["Nouveauté", "Les groupes de notes : posez une note sur une autre et un groupe se forme, nommé d’après la note qui la reçoit et prêt à être renommé. Posez une note sur un groupe et elle y entre ; sortez-la du cadre et elle redevient libre. « Annuler » défait le geste pendant 8 secondes."],
      ["Nouveauté", "Sur iPhone, un appui long sur une note ouvre son menu ; bougez le doigt et elle vous suit, jusqu’à la note ou au groupe voulu. Le menu propose aussi « Déplacer vers un groupe »."],
      ["Nouveauté", "Choisissez plusieurs notes pour les grouper d’un coup ou les mettre à la corbeille."],
      ["Amélioration", "Un groupe se replie en une pile, et reste replié sur le bureau comme sur l’iPhone. Au bureau, les groupes se placent en pleine largeur ou parmi les notes, à votre choix."],
      ["Nouveauté", "Alix range une note dans un groupe, ou crée un groupe, quand vous le lui demandez dans WhatsApp."],
    ],
  },
  {
    numero: "V2.9.0",
    date: "14 décembre 2026",
    changements: [
      ["Nouveauté", "Le rappel d’une note arrive dans WhatsApp à son heure, envoyé par Alix, sans bouton à toucher. Répondez « fait », « reporte à demain » ou « supprime », par écrit ou en vocal, et Alix s’occupe du dernier rappel reçu. « Reporte à demain » garde la même heure."],
      ["Nouveauté", "Demandez à Alix de vous rappeler quelque chose : elle en fait une note avec rappel, liée au bien ou au client nommé, visible dans la gestion."],
      ["Amélioration", "Une note dit où en est son rappel. « Envoyé sur WhatsApp » : il est parti. « Au prochain message » : WhatsApp n’a pas permis de l’envoyer, et il part dès que vous écrivez à Alix. « Non envoyé » : il n’a pas pu partir, ou il avait plus d’un jour de retard."],
      ["Amélioration", "Un toucher termine un rappel « Envoyé sur WhatsApp ». « Au prochain message » et « Non envoyé » restent sur la note jusqu’à « Retirer le rappel », pour qu’un rappel manqué ne disparaisse pas."],
    ],
  },
  {
    numero: "V2.8.0",
    date: "14 décembre 2026",
    changements: [
      ["Nouveauté", "Alix tient vos notes depuis WhatsApp : dictez ou écrivez-lui une note, elle la met au propre, la lie au bien ou au client nommé, et elle paraît dans la gestion en une seconde. Elle retrouve une note, la complète, ou la met à la corbeille et vous dit laquelle ; « remets-la » la fait revenir."],
      ["Amélioration", "Ce qu’Alix ajoute à une note se range sous votre texte, marqué « Alix » et daté. Un vocal reçu deux fois ne crée ni deux notes ni deux ajouts."],
    ],
  },
  {
    numero: "V2.7.0",
    date: "14 décembre 2026",
    changements: [
      ["Nouveauté", "Les fiches des biens et des clients ont leur encart Notes, sur l’ordinateur et sur l’iPhone : les dernières notes liées, une note à écrire sur place, déjà liée à la fiche, et un lien vers toutes les notes de ce bien ou de ce client."],
      ["Amélioration", "Les notes d’un client sont devenues « Notes de la fiche », une note épinglée en tête de son encart, jusqu’à 10 000 caractères au lieu de 2 000."],
      ["Fix", "Ce qu’Alix notait sur un client s’ajoutait au bout des notes de sa fiche, et s’arrêtait à 2 000 caractères : chaque fois, elle crée maintenant une note à part, liée au client."],
    ],
  },
  {
    numero: "V2.6.0",
    date: "14 décembre 2026",
    changements: [
      ["Nouveauté", "L’espace Notes, sur l’ordinateur et sur l’iPhone : vos notes au même endroit, épinglées en tête si vous le voulez, avec un rappel, et les biens ou les clients nommés par @. Une note écrite sur un appareil paraît sur l’autre en une seconde. Une note jetée reste 30 jours dans la corbeille."],
    ],
  },
  {
    numero: "V2.5.5",
    date: "14 décembre 2026",
    changements: [
      ["Fix", "Quand Alix notait ce qu’un client lui avait dit, son texte remplaçait les notes de la fiche client, et ce que vous aviez écrit disparaissait : il s’ajoute maintenant à la suite, et vos notes restent."],
    ],
  },
  {
    numero: "V2.5.4",
    date: "13 décembre 2026",
    changements: [
      ["Amélioration", "Alix remplit l’onglet Propriétaire : quand vous lui donnez l’adresse d’un bien, ou le nom, le téléphone ou l’e-mail du propriétaire, même en passant ou dans un vocal, elle les note sur le bien et vous le dit en une ligne. Ce que vous lui avez déjà donné, elle ne le redemande plus."],
      ["Fix", "Depuis 21 h 55, les changements de l’attique duplex de Champel et de la villa de Conches ne passaient pas sur le site : un contrôle prenait leur description anglaise, découpée autrement que la française, pour une traduction manquante. Ils sont en ligne, et les prochains passent."],
      ["Amélioration", "Alix garde ces informations dans la gestion, avec le bien : elle les retrouve d’une conversation à l’autre, et elles ne partent jamais vers un client, un partenaire ou un visiteur. Le site, lui, montre toujours la commune seule, jamais la rue."],
    ],
  },
  {
    numero: "V2.5.3",
    date: "13 décembre 2026",
    changements: [
      ["Fix", "Une liste collée en anglais avec des tirets restait du texte, et l’enregistrement refusait l’annonce : les lignes qui commencent par un tiret ou une puce deviennent une liste à puces."],
      ["Amélioration", "La description anglaise a son propre découpage : des paragraphes, intertitres et listes différents du français s’enregistrent tels quels et s’affichent ainsi sur le site. Quand le français change ensuite, l’anglais est gardé et signalé à revoir, avec le choix de le retraduire ou de le garder."],
    ],
  },
  {
    numero: "V2.5.2",
    date: "11 décembre 2026",
    changements: [
      ["Fix", "Des photos retirées revenaient sur l’annonce quand on en ajoutait d’autres sans attendre la fin de l’enregistrement : elles restent retirées, et les nouvelles restent."],
    ],
  },
  {
    numero: "V2.5.1",
    date: "11 décembre 2026",
    changements: [
      ["Amélioration", "Modifier l’annonce en anglais : la description tient dans un seul cadre, avec Texte, Intertitre et Liste à puces, comme en français. Les cases séparées, une par passage, disparaissent."],
    ],
  },
  {
    numero: "V2.5.0",
    date: "11 décembre 2026",
    changements: [
      ["Nouveauté", "L’anglais d’une annonce se modifie à la main : sur la fiche, choisir « Anglais » puis « Modifier ». Ce qui est écrit en anglais n’est plus jamais retraduit en silence."],
      ["Nouveauté", "Quand le français change sous un passage anglais écrit à la main, un bandeau le signale : « Retraduire » ou « Garder »."],
      ["Nouveauté", "Une annonce peut s’écrire d’abord en anglais : « Langue d’origine » à la création, le français se traduit depuis l’anglais."],
      ["Nouveauté", "Le bouton « PDF ↓ » en haut de la fiche propose les quatre fiches : français ou anglais, avec coordonnées ou anonyme."],
      ["Amélioration", "Documents et Vidéos en vignettes carrées, avec le logo de Word, Excel ou PowerPoint ; « × » au survol pour retirer. Un appui ouvre l’aperçu en grand, avec le suivant et le précédent."],
      ["Amélioration", "Les titres des documents, des vidéos et les légendes des photos ont leur champ anglais."],
      ["Amélioration", "La langue choisie reste d’un bien à l’autre, et le grand titre suit la langue."],
      ["Amélioration", "Sur téléphone, l’annonce passe juste après les chiffres, qui tiennent sur une bande plus compacte ; un propriétaire non renseigné tient sur une ligne."],
      ["Fix", "Modifier une annonce écrite en anglais montrait le français et écrasait l’anglais à l’enregistrement : chaque langue se modifie et se garde."],
    ],
  },
  {
    numero: "V2.4.0",
    date: "10 décembre 2026",
    changements: [
      ["Nouveauté", "Sur la fiche d’un bien, Documents accepte tous les fichiers : PDF, photos, vidéos jusqu’à 30 Mo, Word, Excel, PowerPoint. « Ajouter » en prend plusieurs à la fois, ou on les glisse sur le panneau ; chacun montre son envoi, et un fichier refusé dit pourquoi."],
      ["Nouveauté", "Documents se range en deux groupes : « Sur le site », que voient les visiteurs de la page du bien, et « Interne », que seule la gestion voit. Un fichier ajouté arrive dans « Interne » ; « Mettre sur le site » le publie, sauf une vidéo, qui passe par le panneau Vidéos. « Retirer du site » le ramène en interne."],
      ["Amélioration", "Un document s’ouvre d’un appui : aperçu du PDF, de la photo ou de la vidéo, titre modifiable sur place, « Télécharger ». Sur ordinateur, « Retirer » apparaît au survol de la ligne."],
      ["Amélioration", "Sur le site, un Word, un Excel ou un PowerPoint se télécharge au lieu de s’ouvrir dans le navigateur."],
      ["Fix", "Les fiches générées de Documents (« Fiche de l’annonce », « Fiche anonyme ») s’affichaient en lien bleu souligné : elles ont repris le style des autres lignes."],
      ["Fix", "Un document retiré restait lisible à son ancienne adresse : il est maintenant effacé."],
    ],
  },
  {
    numero: "V2.3.9",
    date: "10 décembre 2026",
    changements: [
      ["Amélioration", "Sites › Accès : la liste se trie comme les clients, « Les plus récents » (le dernier accès donné d’abord) ou « Ordre alphabétique » ; à côté de la liste sur ordinateur, sous « Trier » sur téléphone. Les accès révoqués ou expirés restent en bas."],
      ["Amélioration", "Sur la fiche d’un bien, « Télécharger le PDF » sous le titre donne la fiche anonyme, sans logo ni coordonnées. Documents propose toujours les deux : la fiche avec vos coordonnées et la fiche anonyme."],
    ],
  },
  {
    numero: "V2.3.8",
    date: "10 décembre 2026",
    changements: [
      ["Amélioration", "Filtres : le prix et la surface ont chacun leur menu, « Trier par prix » et « Trier par surface », juste sous « Les plus récents » sur téléphone, juste à côté sur ordinateur. Chaque menu garde son choix : la liste suit le prix, puis la surface pour les prix égaux ; « Les plus récents » remet les deux à zéro."],
      ["Amélioration", "Sur téléphone, « Tout effacer » apparaît dans la feuille Filtres dès qu’un filtre est choisi, sans la fermer et la rouvrir."],
      ["Nouveauté", "Sur la fiche d’un bien, « Télécharger le PDF » (sous le titre, et dans Documents) donne directement le PDF de l’annonce, le même qu’Alix envoie sur WhatsApp, avec le logo et vos coordonnées ; « Fiche anonyme » le donne sans logo ni coordonnées. Il suit la langue choisie dans Présentation, français ou anglais."],
      ["Fix", "La fiche PDF d’un bien envoyée par Alix ne se composait plus quand un texte portait un caractère qu’aucune police de la fiche n’a, comme le « ᵉ » de « 4ᵉ et 5ᵉ » : elle se compose, et ce caractère s’écrit « e » (« 4e et 5e »)."],
      ["Fix", "Sur un site aux fiches verrouillées, les PDF d’un bien s’ouvraient par leur adresse sans le mot de passe du bien : ils demandent maintenant ce mot de passe, comme la fiche. De même, une fois un bien ouvert, seules ses photos et sa vidéo s’affichent, plus celles des autres biens."],
      ["Nouveauté", "Sites › Accès : le bouton « Biens » d’un accès choisit les biens que la personne peut ouvrir et ceux qui restent bloqués, un par un ou d’un coup avec « Tout ouvrir » et « Tout bloquer ». Pour un bien bloqué, la carte garde un cadenas ou disparaît, la photo peut être floutée, le titre, le quartier et le prix peuvent être cachés, et le mot de passe du bien l’ouvre ou non pour elle. La ligne de l’accès dit combien de biens lui sont ouverts."],
      ["Nouveauté", "À la création d’un bien, la gestion demande pour chaque accès qui a une liste de biens s’il ouvre le nouveau bien ; « Plus tard » le laisse suivre le choix fait pour les autres biens."],
      ["Amélioration", "La fiche d’un bien bloqué pour un accès qui accepte son mot de passe montre ce mot de passe, comme pour un site aux fiches verrouillées."],
    ],
  },
  {
    numero: "V2.3.7",
    date: "9 décembre 2026",
    changements: [
      ["Fix", "Un identifiant avec un accent (« Mélanie ») était refusé à la création d’un accès : il est accepté sans ses accents (« melanie »), et la personne entre en le tapant avec ou sans accent, en majuscules ou en minuscules."],
      ["Amélioration", "Sites › Accès : le prénom et le nom ont chacun leur champ, et l’identifiant se corrige dans Modifier, sans supprimer l’accès."],
    ],
  },
  {
    numero: "V2.3.6",
    date: "9 décembre 2026",
    changements: [
      ["Nouveauté", "Contacts › Partenaires : le carnet de ceux avec qui Greg travaille, à part des clients ; prénom, nom, e-mail, téléphone et société, la recherche et le tri comme pour les clients. On écrit les notes d'un client ou d'un partenaire directement dans sa fiche."],
    ],
  },
  {
    numero: "V2.3.5",
    date: "6 décembre 2026",
    changements: [
      ["Nouveauté", "Sites › Accès : un identifiant et un mot de passe par personne, pour Genève, Marbella ou Dubaï, permanent, pour 24 heures, 7 jours ou jusqu’à une date ; le nombre de connexions de chacun, la dernière et sur quel site ; relire ou changer son mot de passe, révoquer, supprimer."],
      ["Nouveauté", "Alix prévient Greg sur WhatsApp à chaque connexion, la veille de la fin d’un accès et après trois mots de passe faux sur un identifiant ; elle crée, prolonge et révoque un accès, et redonne son mot de passe."],
      ["Nouveauté", "Le mot de passe commun d’un site fermé se coupe dans Accès quand un accès permanent l’ouvre ; fermer le site ou lui donner un mot de passe neuf le rétablit."],
      ["Amélioration", "Une annonce créée par Alix prend jusqu’à 80 photos, comme le site, et les photos tirées d’un PDF partent sans leurs données cachées (lieu de prise de vue, auteur)."],
      ["Fix", "Les biens créés par Alix n’arrivaient plus sur les sites depuis le 3 décembre : ils y repartent dès leur création."],
      ["Fix", "Sur l’iPhone couché, les cartes étaient trop grandes et la barre bleue trop haute : deux biens entiers tiennent côte à côte, le prix toujours à droite du quartier."],
      ["Fix", "Alix ne lisait pas les PDF de plus de 20 Mo et ne sortait qu’une partie de leurs photos : elle lit les PDF jusqu’à 100 Mo et renvoie toutes leurs photos, en disant celles qui n’ont pas pu partir et pourquoi."],
    ],
  },
  {
    numero: "V2.3.4",
    date: "6 décembre 2026",
    changements: [
      ["Nouveauté", "« Prix croissant » dans le menu Trier, à côté de « Prix décroissant »."],
    ],
  },
  {
    numero: "V2.3.3",
    date: "26 novembre 2026",
    changements: [
      ["Nouveauté", "« Effacer » à côté de Masquée et Archivée sur la fiche d’un bien : après confirmation, le bien disparaît pour de bon des sites, de la gestion et d’Alix, avec ses photos, ses PDF, ses vidéos, son propriétaire et ses mots de passe."],
      ["Nouveauté", "Sur les trois sites, un choix « Tout, À vendre, À louer » à côté de la recherche, en français et en anglais."],
      ["Amélioration", "Sous « À louer », le filtre de prix s’efface (un loyer ne se compare pas à un prix de vente), le tri par prix classe les loyers ramenés au mois, et Type ne propose que les familles qui ont une location."],
      ["Amélioration", "Sur les trois sites, les photos ne s’enregistrent plus d’un clic droit, d’un appui long ni d’un glisser."],
      ["Amélioration", "Si une photo ne peut pas entrer dans le dossier, Alix dit combien manquent et pourquoi."],
      ["Fix", "Sur l’iPhone couché, la barre du haut cachait les biens : le haut et la barre du bas se resserrent, un bien se voit dès l’arrivée et une carte tient dans l’écran."],
      ["Fix", "Le dossier PDF d’un bien envoyé par Alix s’arrêtait à 11 photos : il part avec toutes, dès le premier envoi, la plus belle en couverture."],
      ["Fix", "Effacer un bien sortait de la liste des fichiers une vidéo encore employée par un autre bien : elle y reste."],
    ],
  },
  {
    numero: "V2.3.2",
    date: "22 novembre 2026",
    changements: [
      ["Nouveauté", "Dans Réglages, un clic par site verrouille les fiches de tous ses biens : chaque carte reste sur le site, mais sa fiche demande le mot de passe de ce bien."],
      ["Nouveauté", "Sur la fiche d’un bien verrouillé, son mot de passe, à copier avec le lien pour le donner à un client, ou à changer."],
      ["Nouveauté", "Sur les trois sites, un champ « Rechercher » trouve un bien par son nom ou son titre."],
      ["Fix", "Le château de Satigny ne dit plus son nom : nouvelle adresse de fiche, photos et PDF renommés ; l’ancien lien mène toujours à la fiche."],
      ["Amélioration", "Le mot de passe d’un bien ne se devine plus en essayant : après dix erreurs en quinze minutes, la personne doit attendre."],
      ["Amélioration", "Dans la liste des biens, le mot de passe d’un bien verrouillé et « Copier le lien et le mot de passe » sous le prix, sans ouvrir le bien."],
      ["Nouveauté", "Le mot de passe d’un bien ne sert qu’une fois : il ouvre la fiche cinq minutes, puis un nouveau le remplace dans la gestion."],
      ["Amélioration", "Sur le site, un bien ouvert se referme seul après cinq minutes, ou d’un clic sur son cadenas."],
    ],
  },
  {
    numero: "V2.3.1",
    date: "22 novembre 2026",
    changements: [
      ["Nouveauté", "Archiver un bien vendu ou retiré de la vente, d’un clic sur sa fiche : il sort des sites et reste dans la gestion."],
      ["Nouveauté", "Deux onglets dans le menu de gauche, « Masqués » et « Archivés » : un appui montre directement ces biens."],
      ["Nouveauté", "La commission reçue sur un bien, en pour cent, avec le propriétaire et le partage ; « Inconnue » si on ne s’en souvient pas."],
      ["Nouveauté", "Un PDF ajouté dans « Documents » se voit dans la gestion avant de l’envoyer."],
      ["Amélioration", "Le portefeuille s’ouvre en liste, les derniers biens enregistrés en premier."],
      ["Amélioration", "En sortant d’un bien, la liste revient sur ce bien, plus tout en haut."],
      ["Amélioration", "Retirer une photo, la déplacer ou la mettre en couverture se voit tout de suite ; l’enregistrement suit sans faire attendre."],
      ["Amélioration", "Plus de champ « Accroche » : le titre et la description suffisent."],
      ["Amélioration", "Plus de pastille « Anglais traduit automatiquement » dans les textes : la traduction se fait toujours, sans le dire."],
      ["Amélioration", "L’adresse n’est plus sous le titre du bien ; elle se saisit dans « Le bien »."],
      ["Nouveauté", "Sur les trois sites, un menu « Type » à côté de Prix et Trier : villas, appartements, attiques, immeubles, terrains, seulement ceux du site."],
      ["Amélioration", "Immeuble et Terrain en tête des types de bien, à côté des maisons et des appartements, et traduits en anglais sur le site."],
      ["Fix", "« Les plus récents » trie enfin par date d’ajout : avant, il ne changeait rien."],
      ["Fix", "L’accroche du site suit maintenant la description : une ancienne accroche, écrite à la main, est remplacée au prochain enregistrement."],
      ["Fix", "Un contact avec un ancien budget minimum s’enregistre de nouveau quand on baisse son budget maximum."],
      ["Fix", "Choisir « Masquées » dans les filtres d’un site garde le site affiché ; seul l’onglet du menu montre tous les biens masqués."],
    ],
  },
  {
    numero: "V2.3.0",
    date: "22 novembre 2026",
    changements: [
      ["Nouveauté", "Les recherches deviennent les Contacts : une ligne par contact avec la date de relance, une recherche par nom ou commune, des filtres (à relancer, actifs, en attente, suspendus, conclus) et une fiche courte."],
      ["Nouveauté", "Les recherches des clients dans leur propre base, avec toutes les colonnes de Greg : prénom, contact direct ou apporteur, quartiers, chalet, hôtel, parcelle, salles de bains, parking et garage."],
      ["Nouveauté", "Le budget idéal et le budget maximum ; si le client est prêt à rénover, le budget hors rénovation et celui des travaux."],
      ["Nouveauté", "Les critères indispensables et rédhibitoires, le délai d’acquisition, le financement et l’off-market."],
      ["Nouveauté", "Le suivi de chaque recherche : son statut, le dernier contact, la date de relance, les biens envoyés et le retour du client."],
    ],
  },
  {
    numero: "V2.2.1",
    date: "22 novembre 2026",
    changements: [
      "Alix sort de nouveau les photos d’une plaquette PDF, quel que soit le logiciel qui l’a faite.",
      "Elle les sort aussi d’un PDF protégé contre la copie ; s’il faut un mot de passe pour l’ouvrir, elle le dit.",
    ],
  },
  {
    numero: "V2.2.0",
    date: "20 novembre 2026",
    changements: [
      "Sur téléphone, un bouton « Plus » en bas : les réglages des sites, les paramètres d’Alix, la déconnexion et la version.",
      "Le nombre de biens à côté de Genève, Dubaï et Marbella.",
      "Des champs qui ne font plus zoomer l’iPhone, et des boutons assez grands pour le doigt.",
      "Les filtres du portefeuille derrière un seul bouton, et une liste compacte avec le prix.",
      "Sur la fiche, les photos qui se balaient du doigt, la visibilité en un menu, et les documents, vidéos, propriétaire et recherches avant la description.",
      "Les photos rangées au doigt par un appui long, deux par ligne.",
      "Une icône pour l’écran d’accueil : la gestion s’ouvre comme une application.",
    ],
  },
  {
    numero: "V2.1.0",
    date: "20 novembre 2026",
    changements: [
      "Une nouvelle gestion : Genève à l’arrivée, puis Dubaï, Marbella et tout le portefeuille.",
      "La visibilité d’une annonce en un choix : en ligne, privée ou masquée.",
      "Sur la fiche, les documents, les vidéos, le propriétaire et les recherches à droite.",
      "Modifier l’annonce dans un panneau à droite : le prix, les textes et le bien (surface, pièces, chambres, type, lieu).",
      "Une nouvelle annonce en quatre étapes, avec les codes postaux et les quartiers.",
      "Les photos rangées d’un geste, leurs légendes traduites en anglais ; un PDF se retire.",
      "Une annonce masquée se retouche avant de revenir sur le site.",
      "Une note sur le propriétaire.",
      "Les paramètres d’Alix : sa voix, ses modèles, ses réactions, son humeur, le mot du matin et l’accueil des visiteurs.",
      "Plus fluide : les photos arrivent au fil du défilement ; sur téléphone et iPad, les trois sites en tête de page.",
    ],
  },
];

// La page (maquette validée par Julien le 24.12.2026) : un journal par mois et par jour. Tout se tire de { numero, date,
// changements } : rien de plus à saisir quand on publie.
const GENRES_V = ["Nouveauté", "Amélioration", "Fix"];
const FLECHE_V = '<svg class="vs-fleche" width="20" height="20" viewBox="0 0 20 20" aria-hidden="true"><path d="M7.5 4.5l5.5 5.5-5.5 5.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const MOIS_V = "janvier février mars avril mai juin juillet août septembre octobre novembre décembre".split(" ");
const majusculeV = (t) => t[0].toUpperCase() + t.slice(1);
// Les mots sont ceux de Julien ; seules les espaces devant : ; ? ! » après « et après un nombre deviennent insécables.
const insecableV = (t) => t.replace(/ (?=[:;?!»])/g, "\u00a0").replace(/« /g, "«\u00a0").replace(/(\d) (?=\p{L}|%)/gu, "$1\u00a0");
const enPaireV = (c) => (Array.isArray(c) ? c : ["", c]);
const ETAT_V = { genre: "", ouverts: new Set([VERSIONS[0].date]) };
// L'aperçu d'un jour fermé : le début de sa première nouveauté (sinon amélioration, sinon fix), jusqu'au premier point ou
// deux-points. Un nom d'écran seul (« Sites › Accès ») garde la suite.
function extraitV(liste) {
  const c = [...GENRES_V, ""].map((g) => liste.find((x) => x[0] === g)).find(Boolean);
  const fin = /\s?[:;]\s|\.(?:\s|$)/g;
  for (const m of c[1].matchAll(fin)) if (m.index >= 25) return c[1].slice(0, m.index);
  return c[1];
}
function versionV(v) {
  const groupes = new Map();
  v.changements.forEach(([g, t]) => groupes.set(g, [...(groupes.get(g) || []), t]));
  return `<section class="vs-version"><h4 class="vs-num">${esc(v.numero)}</h4>${[...groupes].map(([g, l]) => `${g ? `<h5 class="vs-genre">${esc(g)}</h5>` : ""}<ul>${l.map((t) => `<li>${esc(insecableV(t))}</li>`).join("")}</ul>`).join("")}</section>`;
}
function listeV() {
  const mois = new Map();
  for (const v of VERSIONS) {
    const changements = v.changements.map(enPaireV).filter(([g]) => !ETAT_V.genre || g === ETAT_V.genre);
    if (!changements.length) continue;
    const m = v.date.slice(v.date.indexOf(" ") + 1);
    if (!mois.has(m)) mois.set(m, new Map());
    if (!mois.get(m).has(v.date)) mois.get(m).set(v.date, []);
    mois.get(m).get(v.date).push({ numero: v.numero, changements });
  }
  return [...mois].map(([m, jours]) => `<section class="vs-mois"><h2>${esc(majusculeV(m))}</h2>${[...jours].map(([date, l]) => {
    const [j, mm, a] = date.split(" "), ouvert = ETAT_V.ouverts.has(date), id = "vs-" + a + MOIS_V.indexOf(mm) + "-" + parseInt(j, 10);
    const nom = majusculeV(new Date(+a, MOIS_V.indexOf(mm), parseInt(j, 10)).toLocaleDateString("fr-CH", { weekday: "long" })) + " " + j;
    return `<div class="vs-jour${ouvert ? " ouvert" : ""}"><h3 class="vs-tete"><button type="button" data-a="versions-jour" data-v="${esc(date)}" aria-expanded="${ouvert}" aria-controls="${id}">${esc(nom)}${FLECHE_V}</button></h3>
      <div class="vs-apercu" aria-hidden="${ouvert}"><span class="vs-extrait">${esc(insecableV(extraitV(l.flatMap((v) => v.changements))))}</span><span class="vs-num">${esc(l[0].numero)}</span></div>
      <div class="vs-pli" id="${id}"><div class="vs-int"><div>${l.map(versionV).join("")}</div></div></div></div>`;
  }).join("")}</section>`).join("");
}
function vueVersions() {
  return `<h1 class="titre-page vs-titre"><em>Versions</em></h1>
  <div class="vs-filtres"><div class="onglets" role="group" aria-label="Versions">${[["", "Tout"], ...GENRES_V.map((g) => [g, g])].map(([g, nom]) => `<button type="button" data-a="versions-genre" data-v="${g}" aria-pressed="${ETAT_V.genre === g}">${nom}</button>`).join("")}</div></div>
  <div class="vs${ETAT_V.genre ? " vs-un" : ""}">${listeV()}</div>`;
}
// Les deux gestes de la page (actions.js) : ouvrir ou replier un jour, choisir un genre.
function basculerJourV(date, bouton) {
  const ouvre = !ETAT_V.ouverts.has(date), bloc = bouton.closest(".vs-jour");
  ETAT_V.ouverts[ouvre ? "add" : "delete"](date);
  bloc.classList.toggle("ouvert", ouvre);
  bouton.setAttribute("aria-expanded", ouvre);
  bloc.querySelector(".vs-apercu").setAttribute("aria-hidden", ouvre);
}
function choisirGenreV(genre, bouton) {
  if (genre === ETAT_V.genre) return;
  ETAT_V.genre = genre;
  const barre = bouton.closest(".vs-filtres"), zone = $(".vs"), plan = $(".plan");
  barre.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", b === bouton));
  // Le premier jour qui reste est ouvert ; les autres gardent leur état.
  ETAT_V.ouverts.add(VERSIONS.find((v) => !genre || v.changements.some((c) => enPaireV(c)[0] === genre)).date);
  zone.classList.toggle("vs-un", !!genre);
  zone.innerHTML = listeV();
  // Au doigt, les filtres restés en haut : la liste repart de son début sous eux.
  if (getComputedStyle(barre).position === "sticky") plan.scrollTop = Math.min(plan.scrollTop, $(".vs-titre").offsetHeight);
  anim(zone, { opacity: [0, 1] }, { duration: 0.16, ease: "easeOut" });
}
