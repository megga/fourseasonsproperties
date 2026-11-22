// Les versions de la gestion (Julien, 20.11.2026) : le numéro en petit sous Réglages et Déconnexion, et la page qui
// dit, pour chacune, sa date et ce qui a changé. Une version de plus : une entrée en tête de la liste.
// Chaque changement dit sa nature, comme les notes de version des logiciels (Julien, 22.11.2026) : [genre, texte],
// genre « Nouveauté », « Amélioration » ou « Correction ». Les versions d'avant n'en ont pas.
const VERSIONS = [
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

function vueVersions() {
  return `<h1 class="titre-page"><em>Versions</em></h1>
  ${VERSIONS.map((v) => `<section class="version-bloc">
    <div class="version-tete"><h2 class="grand">${esc(v.numero)}</h2><span class="sous">${esc(v.date)}</span></div>
    <ul class="nouveautes">${v.changements.map((c) => (Array.isArray(c) ? `<li><span class="genre">${esc(c[0])}</span> ${esc(c[1])}</li>` : `<li>${esc(c)}</li>`)).join("")}</ul>
  </section>`).join("")}`;
}
