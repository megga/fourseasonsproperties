/* Four Seasons Properties, les filtres du portefeuille (l'accueil).
 *
 * Le balisage vient de scripts/myproperties-portefeuille.py : une carte par
 * bien, chacune marquée de sa destination (data-dest) et de sa transaction
 * (data-tx). Les filtres ne font que montrer ou cacher des cartes déjà là ;
 * sans JavaScript, toutes restent visibles.
 *
 * La même page sert les deux langues (le miroir anglais est une traduction de
 * l'arbre français) : le mot du compte se choisit sur <html lang>.
 */
(function () {
  "use strict";

  var page = document.querySelector(".pf-page");
  if (!page) return;

  var MOTS = {
    fr: function (n) { return n > 1 ? "biens" : "bien"; },
    en: function (n) { return n === 1 ? "property" : "properties"; }
  };
  var langue = (document.documentElement.lang || "fr").slice(0, 2);
  var mot = MOTS[langue] || MOTS.fr;

  var cartes = page.querySelectorAll(".pf-carte");
  var filtres = page.querySelectorAll(".pf-filtre");
  var transactions = page.querySelectorAll(".pf-tx");
  var nombre = page.querySelector(".pf-resultat .pf-nombre");
  var libelle = page.querySelector(".pf-resultat .pf-mot");
  var etat = { dest: "tous", tx: "tous" };

  function applique() {
    var visibles = 0;
    for (var i = 0; i < cartes.length; i++) {
      var c = cartes[i];
      var garde = (etat.dest === "tous" || c.getAttribute("data-dest") === etat.dest) &&
                  (etat.tx === "tous" || c.getAttribute("data-tx") === etat.tx);
      c.hidden = !garde;
      if (garde) visibles++;
    }
    if (nombre) nombre.textContent = String(visibles);
    if (libelle) libelle.textContent = mot(visibles);
  }

  function relie(boutons, cle, attribut) {
    for (var i = 0; i < boutons.length; i++) {
      boutons[i].addEventListener("click", function (evenement) {
        var bouton = evenement.currentTarget;
        etat[cle] = bouton.getAttribute(attribut);
        for (var j = 0; j < boutons.length; j++) {
          boutons[j].setAttribute("aria-pressed", boutons[j] === bouton ? "true" : "false");
        }
        applique();
      });
    }
  }

  relie(filtres, "dest", "data-dest");
  relie(transactions, "tx", "data-tx");
})();
