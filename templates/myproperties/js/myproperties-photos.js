// Four Seasons Properties : les photos ne s'enregistrent plus d'un geste (Greg, 26.11.2026 : que les visiteurs ne
// puissent pas « enregistrer les images »). Sur une image, le clic droit n'ouvre plus de menu, l'appui long
// d'Android non plus, et l'image ne se glisse plus vers le bureau ou un autre onglet. L'appui long de l'iPhone est
// retenu par la feuille du site (-webkit-touch-callout). Rien ne change à l'œil : les clics, les liens, le balayage
// de la visionneuse et le zoom restent. Une capture d'écran, elle, ne se bloque pas depuis une page.
//
// À l'écoute du document entier : les cartes ajoutées ensuite (le cadenas) et la photo de la visionneuse, qui change
// à chaque flèche, sont couvertes d'office.
(function () {
  "use strict";
  const surImage = (e) => {
    const cible = e.target && e.target.nodeType === 1 ? e.target : e.target && e.target.parentElement;
    return Boolean(cible && cible.closest("img"));
  };
  document.addEventListener("contextmenu", (e) => { if (surImage(e)) e.preventDefault(); });
  document.addEventListener("dragstart", (e) => { if (surImage(e)) e.preventDefault(); });
})();
