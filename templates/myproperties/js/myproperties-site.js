/* Four Seasons Properties, le script du site en ligne.
 *
 * Il remplace le moteur du gabarit d'origine, retiré au déploiement
 * (scripts/myproperties-mise-en-ligne.py), pour les deux seules choses qu'il
 * faisait encore sur les pages publiées :
 *
 *   la galerie : un lien a[data-galerie] ouvre sa photo en plein écran, avec
 *   la précédente et la suivante du même groupe (flèches, clavier, glissé au
 *   doigt). Sans JavaScript, le lien ouvre simplement la photo ;
 *
 *   la demande d'information d'une fiche : le formulaire poste en
 *   arrière-plan sur /api/demande (le site lui-même, cf.
 *   gestion/demandes.mjs), puis montre le message de remerciement, ou celui
 *   d'erreur. Sans JavaScript, il poste et la réponse ramène sur la fiche.
 *
 * Les mots de l'interface suivent <html lang> : la même page sert les deux
 * langues.
 */
(function () {
  "use strict";

  var langue = (document.documentElement.lang || "fr").slice(0, 2);
  var MOTS = {
    fr: { fermer: "Fermer", precedente: "Photo précédente", suivante: "Photo suivante", attente: "Envoi…" },
    en: { fermer: "Close", precedente: "Previous photo", suivante: "Next photo", attente: "Sending…" }
  };
  var mots = MOTS[langue] || MOTS.fr;
  var calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── La galerie ────────────────────────────────────────────────
  var liens = document.querySelectorAll("a[data-galerie]");
  if (liens.length) {
    var style = document.createElement("style");
    style.textContent =
      ".fs-visionneuse{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;" +
      "background:rgba(12,24,54,.94);opacity:0;transition:opacity .25s ease}" +
      ".fs-visionneuse.fs-ouverte{opacity:1}" +
      ".fs-visionneuse img{max-width:min(92vw,1600px);max-height:86vh;object-fit:contain;border-radius:6px;" +
      "box-shadow:0 30px 80px rgba(0,0,0,.35);user-select:none}" +
      ".fs-visionneuse button{position:absolute;display:grid;place-items:center;width:48px;height:48px;border:0;" +
      "border-radius:99px;background:rgba(255,255,255,.12);color:#fff;cursor:pointer;transition:background .2s ease}" +
      ".fs-visionneuse button:hover{background:rgba(255,255,255,.24)}" +
      ".fs-visionneuse button:focus-visible{outline:2px solid #a9ccff;outline-offset:2px}" +
      ".fs-v-fermer{top:20px;right:20px}.fs-v-prec{left:20px;top:50%;transform:translateY(-50%)}" +
      ".fs-v-suiv{right:20px;top:50%;transform:translateY(-50%)}" +
      ".fs-v-compte{position:absolute;bottom:22px;left:50%;transform:translateX(-50%);color:#d6e7ff;" +
      "font:500 13px/1 var(--core--font-family--primary-font,sans-serif);letter-spacing:.04em}" +
      "@media (max-width:479px){.fs-v-prec,.fs-v-suiv{top:auto;bottom:12px;transform:none}.fs-v-compte{bottom:28px}}" +
      "@media (prefers-reduced-motion:reduce){.fs-visionneuse{transition:none}}";
    document.head.appendChild(style);

    var icone = function (chemin) {
      return '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + chemin + '"></path></svg>';
    };
    var cadre = null, image, compte, groupe = [], rang = 0, retour = null;

    var montre = function (i) {
      rang = (i + groupe.length) % groupe.length;
      var lien = groupe[rang];
      var vignette = lien.querySelector("img");
      image.src = lien.getAttribute("href");
      image.alt = vignette ? vignette.alt : "";
      compte.textContent = groupe.length > 1 ? (rang + 1) + " / " + groupe.length : "";
      // Les voisines se chargent d'avance : le passage d'une photo à l'autre est net.
      [rang - 1, rang + 1].forEach(function (j) {
        var voisin = groupe[(j + groupe.length) % groupe.length];
        if (voisin) new Image().src = voisin.getAttribute("href");
      });
    };

    var ferme = function () {
      if (!cadre) return;
      var c = cadre;
      cadre = null;
      c.classList.remove("fs-ouverte");
      document.documentElement.style.overflow = "";
      setTimeout(function () { c.remove(); }, calme ? 0 : 250);
      if (retour && retour.focus) retour.focus();
    };

    var ouvre = function (lien) {
      var nom = lien.getAttribute("data-galerie");
      groupe = Array.prototype.filter.call(liens, function (l) { return l.getAttribute("data-galerie") === nom; });
      retour = lien;
      cadre = document.createElement("div");
      cadre.className = "fs-visionneuse";
      cadre.setAttribute("role", "dialog");
      cadre.setAttribute("aria-modal", "true");
      cadre.innerHTML =
        '<img alt="">' +
        '<button type="button" class="fs-v-fermer" aria-label="' + mots.fermer + '">' + icone("M6 6l12 12M18 6L6 18") + "</button>" +
        (groupe.length > 1
          ? '<button type="button" class="fs-v-prec" aria-label="' + mots.precedente + '">' + icone("M15 5l-7 7 7 7") + "</button>" +
            '<button type="button" class="fs-v-suiv" aria-label="' + mots.suivante + '">' + icone("M9 5l7 7-7 7") + "</button>"
          : "") +
        '<div class="fs-v-compte" aria-live="polite"></div>';
      image = cadre.querySelector("img");
      compte = cadre.querySelector(".fs-v-compte");
      document.body.appendChild(cadre);
      document.documentElement.style.overflow = "hidden";
      montre(groupe.indexOf(lien));
      requestAnimationFrame(function () { if (cadre) cadre.classList.add("fs-ouverte"); });

      cadre.addEventListener("click", function (e) {
        var b = e.target.closest("button");
        if (b && b.classList.contains("fs-v-fermer")) return ferme();
        if (b && b.classList.contains("fs-v-prec")) return montre(rang - 1);
        if (b && b.classList.contains("fs-v-suiv")) return montre(rang + 1);
        if (e.target === cadre) ferme();
      });
      var depart = null;
      cadre.addEventListener("touchstart", function (e) { depart = e.touches[0].clientX; }, { passive: true });
      cadre.addEventListener("touchend", function (e) {
        if (depart == null || groupe.length < 2) return;
        var ecart = e.changedTouches[0].clientX - depart;
        if (Math.abs(ecart) > 40) montre(rang + (ecart < 0 ? 1 : -1));
        depart = null;
      });
      cadre.querySelector(".fs-v-fermer").focus();
    };

    Array.prototype.forEach.call(liens, function (lien) {
      lien.addEventListener("click", function (e) {
        if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button) return;
        e.preventDefault();
        ouvre(lien);
      });
    });
    document.addEventListener("keydown", function (e) {
      if (!cadre) return;
      if (e.key === "Escape") ferme();
      if (e.key === "ArrowLeft" && groupe.length > 1) montre(rang - 1);
      if (e.key === "ArrowRight" && groupe.length > 1) montre(rang + 1);
    });
  }

  // ── La demande d'information ──────────────────────────────────
  var formulaires = document.querySelectorAll('form[action="/api/demande"]');
  Array.prototype.forEach.call(formulaires, function (formulaire) {
    var bloc = formulaire.parentElement;
    var merci = bloc && bloc.querySelector(".fs-form-done");
    var echec = bloc && bloc.querySelector(".fs-form-fail");
    var bouton = formulaire.querySelector('[type="submit"]');
    formulaire.addEventListener("submit", function (e) {
      e.preventDefault();
      if (bouton && bouton.disabled) return;
      var donnees = new FormData(formulaire);
      donnees.set("chemin", location.pathname);
      donnees.set("langue", langue);
      var libelle = bouton ? bouton.value : "";
      if (bouton) {
        bouton.disabled = true;
        bouton.value = bouton.getAttribute("data-attente") || mots.attente;
      }
      if (echec) echec.style.display = "none";
      fetch(formulaire.action, { method: "POST", body: donnees, headers: { Accept: "application/json" }, credentials: "same-origin" })
        .then(function (r) {
          if (!r.ok) throw new Error(String(r.status));
          formulaire.style.display = "none";
          if (merci) merci.style.display = "block";
        })
        .catch(function () {
          if (echec) echec.style.display = "block";
          if (bouton) {
            bouton.disabled = false;
            bouton.value = libelle;
          }
        });
    });
  });
})();
