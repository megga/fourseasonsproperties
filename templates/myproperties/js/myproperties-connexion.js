/* Four Seasons Properties, la fenêtre de connexion à la gestion.
 *
 * Le bouton « Login » de l'en-tête mène à /gestion/ ; ce script l'intercepte
 * et ouvre dialog#connexion sur la page même. Trois états, tous écrits dans
 * la page (le miroir anglais les traduit) :
 *   le formulaire : adresse et mot de passe ;
 *   « Connexion en cours » : le bouton attend la réponse du serveur ;
 *   une fois connecté, la gestion s'ouvre aussitôt ; si la session est déjà
 *     ouverte quand on clique sur Login, aussi.
 *
 * Sans JavaScript, ou sans <dialog>, le lien garde son chemin : /gestion/
 * renvoie à /gestion/connexion, la même connexion sur sa propre page.
 */
(function () {
  "use strict";

  var fenetre = document.getElementById("connexion");
  if (!fenetre || typeof fenetre.showModal !== "function") return;

  var formulaire = fenetre.querySelector(".cx-form");
  var bouton = formulaire.querySelector(".cx-bouton");
  var champs = formulaire.querySelectorAll("input");
  var email = fenetre.querySelector("#cx-email");
  var motDePasse = fenetre.querySelector("#cx-pass");
  var etatFormulaire = fenetre.querySelector('[data-cx-etat="formulaire"]');
  var etatConnecte = fenetre.querySelector('[data-cx-etat="connecte"]');
  var repos = fenetre.querySelector("[data-cx-repos]");
  var cours = fenetre.querySelector("[data-cx-cours]");
  var erreurs = fenetre.querySelectorAll("[data-cx-erreur]");

  function erreur(type) {
    for (var i = 0; i < erreurs.length; i++) {
      erreurs[i].hidden = erreurs[i].getAttribute("data-cx-erreur") !== type;
    }
  }

  function enCours(oui) {
    bouton.disabled = oui;
    repos.hidden = oui;
    cours.hidden = !oui;
    fenetre.setAttribute("aria-busy", oui ? "true" : "false");
    for (var i = 0; i < champs.length; i++) champs[i].readOnly = oui;
  }

  function ouvre(evenement) {
    if (evenement.metaKey || evenement.ctrlKey || evenement.shiftKey || evenement.altKey || evenement.button) return;
    evenement.preventDefault();
    erreur(null);
    enCours(false);
    etatFormulaire.hidden = false;
    etatConnecte.hidden = true;
    fenetre.showModal();
    email.focus();
    // La session est peut-être déjà ouverte : on le dit plutôt que de
    // redemander le mot de passe.
    fetch("/gestion/session", { credentials: "same-origin", cache: "no-store" })
      .then(function (r) { return r.ok ? r.json() : {}; })
      .then(function (etat) {
        if (!etat.connecte || !fenetre.open) return;
        enCours(true);
        window.location.href = "/gestion/";
      })
      .catch(function () {});
  }

  var liens = document.querySelectorAll('a[href="/gestion/"]');
  for (var i = 0; i < liens.length; i++) {
    if (!fenetre.contains(liens[i])) liens[i].addEventListener("click", ouvre);
  }

  formulaire.addEventListener("submit", function (evenement) {
    evenement.preventDefault();
    if (bouton.disabled) return;
    erreur(null);
    enCours(true);
    fetch(formulaire.action, {
      method: "POST",
      body: new FormData(formulaire),
      headers: { Accept: "application/json" },
      credentials: "same-origin",
    })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (corps) {
          return { statut: r.status, corps: corps };
        });
      })
      .then(function (reponse) {
        if (reponse.statut === 200 && reponse.corps.ok) {
          // Droit au CRM, sans la boîte « Vous êtes connecté » ; le bouton garde
          // « Connexion en cours » jusqu'à l'ouverture de la gestion (Julien, 19.12.2026).
          window.location.href = reponse.corps.suite || "/gestion/";
          return;
        }
        enCours(false);
        erreur(reponse.statut === 401 ? "identifiants" : "reseau");
        motDePasse.select();
      })
      .catch(function () {
        enCours(false);
        erreur("reseau");
      });
  });

  // Retour arrière depuis la gestion : la page revient de la mémoire du
  // navigateur avec la fenêtre encore ouverte et le bouton en attente.
  window.addEventListener("pageshow", function (evenement) {
    if (!evenement.persisted || !fenetre.open) return;
    enCours(false);
    fenetre.close();
  });

  // La fermeture s'anime : cx-ferme le temps de la sortie, puis close().
  var calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  function ferme() {
    if (!fenetre.open || fenetre.classList.contains("cx-ferme")) return;
    if (calme) {
      fenetre.close();
      return;
    }
    fenetre.classList.add("cx-ferme");
    setTimeout(function () {
      fenetre.classList.remove("cx-ferme");
      fenetre.close();
    }, 200);
  }

  fenetre.querySelector("[data-cx-fermer]").addEventListener("click", ferme);
  // Échap passe aussi par l'animation.
  fenetre.addEventListener("cancel", function (evenement) {
    evenement.preventDefault();
    ferme();
  });
  // Un clic sur le voile, hors de la boîte, ferme aussi.
  fenetre.addEventListener("click", function (evenement) {
    if (evenement.target === fenetre) ferme();
  });
})();
