// Les versions de la gestion (Julien, 20.11.2026) : le numéro en petit sous Réglages et Déconnexion, et la page qui
// dit, pour chacune, sa date et ce qui a changé. Une version de plus : une entrée en tête de la liste.
const VERSIONS = [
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
