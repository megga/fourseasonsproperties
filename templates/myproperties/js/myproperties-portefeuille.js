/* Four Seasons Properties, les filtres et le mouvement du portefeuille (l'accueil).
 *
 * Le balisage vient de scripts/myproperties-portefeuille.py : une carte par
 * bien, chacune marquée de sa destination (data-dest) et de sa transaction
 * (data-tx). Les filtres ne font que montrer ou cacher des cartes déjà là ;
 * sans JavaScript, toutes restent visibles.
 *
 * Le mouvement (Julien, 12.11.2026 : « pour avoir une meilleure fluidité »),
 * discret, comme le reste de la page :
 *   les cartes montent doucement à mesure qu'elles entrent à l'écran, l'une
 *   après l'autre ;
 *   un changement de filtre fond la grille, la remplit, puis fait remonter
 *   les cartes ; si la liste est déjà dépassée, la page y revient en douceur.
 * Un visiteur qui a demandé moins d'animations (prefers-reduced-motion) n'en
 * a aucune : les cartes sont là, les filtres agissent d'un coup.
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

  var calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  var cartes = page.querySelectorAll(".pf-carte");
  var grille = page.querySelector(".pf-grille");
  var liste = page.querySelector(".pf-liste");
  var barre = page.querySelector(".pf-filtres");
  var filtres = page.querySelectorAll(".pf-filtre");
  var transactions = page.querySelectorAll(".pf-tx");
  var nombre = page.querySelector(".pf-resultat .pf-nombre");
  var libelle = page.querySelector(".pf-resultat .pf-mot");
  var etat = { dest: "tous", tx: "tous" };

  // ── L'apparition des cartes ────────────────────────────────────
  var observateur = null;
  if (!calme && "IntersectionObserver" in window) {
    page.classList.add("pf-anime");
    observateur = new IntersectionObserver(function (entrees) {
      var rang = 0;
      for (var i = 0; i < entrees.length; i++) {
        if (!entrees[i].isIntersecting) continue;
        var carte = entrees[i].target;
        // Les cartes d'une même vague se suivent de 70 ms, sans traîner.
        carte.style.transitionDelay = Math.min(rang, 5) * 70 + "ms";
        carte.classList.add("pf-vue");
        observateur.unobserve(carte);
        rang++;
      }
    }, { rootMargin: "0px 0px -6% 0px", threshold: 0.08 });
    for (var i = 0; i < cartes.length; i++) observateur.observe(cartes[i]);
  }

  function reapparaitre() {
    if (!observateur) return;
    for (var i = 0; i < cartes.length; i++) {
      if (cartes[i].hidden) continue;
      cartes[i].classList.remove("pf-vue");
      cartes[i].style.transitionDelay = "0ms";
      observateur.observe(cartes[i]);
    }
  }

  // ── Les filtres ────────────────────────────────────────────────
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

  function remonte() {
    // La liste est passée sous la barre des filtres : on y revient.
    var haut = liste.getBoundingClientRect().top - (barre ? barre.offsetHeight : 0);
    if (haut < 0) window.scrollTo({ top: window.pageYOffset + haut, behavior: calme ? "auto" : "smooth" });
  }

  var enCours = null;
  function change() {
    if (calme || !grille) {
      applique();
      remonte();
      return;
    }
    clearTimeout(enCours);
    grille.classList.add("pf-fondu");
    enCours = setTimeout(function () {
      applique();
      remonte();
      reapparaitre();
      grille.classList.remove("pf-fondu");
    }, 180);
  }

  function relie(boutons, cle, attribut) {
    for (var i = 0; i < boutons.length; i++) {
      boutons[i].addEventListener("click", function (evenement) {
        var bouton = evenement.currentTarget;
        if (bouton.getAttribute("aria-pressed") === "true") return;
        etat[cle] = bouton.getAttribute(attribut);
        for (var j = 0; j < boutons.length; j++) {
          boutons[j].setAttribute("aria-pressed", boutons[j] === bouton ? "true" : "false");
        }
        change();
      });
    }
  }

  relie(filtres, "dest", "data-dest");
  relie(transactions, "tx", "data-tx");
})();
