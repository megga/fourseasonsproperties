// Les versions de la gestion (Julien, 20.11.2026) : le numéro en petit sous Réglages et Déconnexion, et la page qui
// dit, pour chacune, sa date et ce qui a changé. Une version de plus : une entrée en tête de la liste.
const VERSIONS = [
  {
    numero: "V2.3.0",
    date: "20 novembre 2026",
    changements: [
      "Les appels avec Alix : dans ses paramètres, une partie « Les appels » pour les accepter, choisir qui peut appeler et leur durée maximale.",
      "Dans l’Activité, les appels à côté des messages, avec leur durée et le résumé qu’Alix envoie après l’appel.",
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

function vueVersions() {
  return `<h1 class="titre-page"><em>Versions</em></h1>
  ${VERSIONS.map((v) => `<section class="version-bloc">
    <div class="version-tete"><h2 class="grand">${esc(v.numero)}</h2><span class="sous">${esc(v.date)}</span></div>
    <ul class="nouveautes">${v.changements.map((c) => `<li>${esc(c)}</li>`).join("")}</ul>
  </section>`).join("")}`;
}
