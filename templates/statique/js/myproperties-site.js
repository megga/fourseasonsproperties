/* Four Seasons Properties, le script du site en ligne.
 *
 * Il remplace le moteur du gabarit d'origine, retiré au déploiement
 * (scripts/myproperties-mise-en-ligne.py), pour les deux seules choses qu'il
 * faisait encore sur les pages publiées, et y ajoute les vidéos :
 *
 *   la galerie : un lien a[data-galerie] ouvre sa photo ou sa vidéo dans
 *   notre visionneuse, avec la précédente et la suivante du même groupe
 *   (flèches, clavier, glissé au doigt). Sans JavaScript, le lien ouvre
 *   simplement la photo ou la vidéo ;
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
    fr: { fermer: "Fermer", precedente: "Précédente", suivante: "Suivante", lire: "Lire la vidéo", attente: "Envoi…" },
    en: { fermer: "Close", precedente: "Previous", suivante: "Next", lire: "Play video", attente: "Sending…" }
  };
  var mots = MOTS[langue] || MOTS.fr;
  var calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  // ── La galerie ────────────────────────────────────────────────
  // Photos et vidéos de la fiche, dans notre visionneuse : le fond du site,
  // la photo ou la vidéo, une croix et deux flèches fines, rien d'autre. Au
  // doigt, on glisse : pas de flèches. Une vidéo n'a qu'un bouton, au centre ;
  // un toucher sur la vidéo la met en pause et le bouton revient.
  var liens = document.querySelectorAll("a[data-galerie]");
  if (liens.length) {
    var style = document.createElement("style");
    style.textContent =
      ".fs-visionneuse{position:fixed;inset:0;z-index:1000;display:flex;align-items:center;justify-content:center;" +
      "background:#0c1836;opacity:0;transition:opacity .25s ease}" +
      ".fs-visionneuse.fs-ouverte{opacity:1}" +
      ".fs-v-scene>img{display:block;max-width:min(92vw,1600px);max-height:86vh;object-fit:contain;border-radius:4px;user-select:none}" +
      ".fs-v-film{position:relative;width:min(92vw,1600px,152vh);aspect-ratio:16/9;border-radius:4px;overflow:hidden}" +
      ".fs-v-film>video,.fs-v-film>iframe,.fs-v-film>img{position:absolute;inset:0;width:100%;height:100%;object-fit:contain;border:0}" +
      ".fs-v-film>video{cursor:pointer}" +
      ".fs-v-film.fs-en-lecture>.fs-video-lire{opacity:0;pointer-events:none}" +
      ".fs-v-outil{position:absolute;display:grid;place-items:center;width:44px;height:44px;padding:0;border:0;" +
      "background:none;color:#fff;opacity:.7;cursor:pointer;transition:opacity .2s ease}" +
      ".fs-v-outil:hover{opacity:1}" +
      ".fs-v-outil:focus-visible{outline:2px solid #a9ccff;outline-offset:2px;opacity:1}" +
      ".fs-v-fermer{top:16px;right:16px}.fs-v-prec{left:12px;top:50%;transform:translateY(-50%)}" +
      ".fs-v-suiv{right:12px;top:50%;transform:translateY(-50%)}" +
      "@media (hover:none){.fs-v-prec,.fs-v-suiv{display:none}}" +
      "@media (prefers-reduced-motion:reduce){.fs-visionneuse{transition:none}}";
    document.head.appendChild(style);

    var icone = function (chemin) {
      return '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.4" ' +
        'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + chemin + '"></path></svg>';
    };
    var cadre = null, scene, groupe = [], rang = 0, retour = null;
    var estVideo = function (lien) { return lien.hasAttribute("data-video") || lien.hasAttribute("data-integre"); };

    // Une vidéo : un fichier du site, lu sur place sans barre de commandes, ou
    // le lecteur de YouTube ou de Vimeo, chargé seulement au moment de lire.
    var film = function (lien, lire) {
      var boite = document.createElement("div");
      boite.className = "fs-v-film";
      var titre = lien.getAttribute("aria-label") || "";
      var bouton = document.createElement("button");
      bouton.type = "button";
      bouton.className = "fs-video-lire";
      bouton.setAttribute("aria-label", mots.lire + (titre ? " : " + titre : ""));
      var integre = lien.getAttribute("data-integre");
      var joue;
      if (integre) {
        var apercu = lien.querySelector("img");
        if (apercu) {
          var image = document.createElement("img");
          image.src = apercu.src;
          image.alt = apercu.alt;
          boite.appendChild(image);
        }
        joue = function () {
          var lecteur = document.createElement("iframe");
          lecteur.src = integre;
          lecteur.title = titre;
          lecteur.allow = "autoplay; fullscreen; picture-in-picture";
          lecteur.setAttribute("allowfullscreen", "");
          boite.innerHTML = "";
          boite.appendChild(lecteur);
        };
      } else {
        var video = document.createElement("video");
        video.src = lien.getAttribute("href") + (lire ? "" : "#t=0.1");
        video.preload = "metadata";
        video.playsInline = true;
        video.setAttribute("playsinline", "");
        video.title = titre;
        boite.appendChild(video);
        joue = function () {
          boite.classList.add("fs-en-lecture");
          var lecture = video.play();
          if (lecture && lecture.catch) lecture.catch(function () { boite.classList.remove("fs-en-lecture"); });
        };
        var arret = function () { boite.classList.remove("fs-en-lecture"); };
        video.addEventListener("click", function () { video.pause(); });
        video.addEventListener("pause", arret);
        video.addEventListener("ended", arret);
      }
      bouton.addEventListener("click", joue);
      boite.appendChild(bouton);
      scene.appendChild(boite);
      if (lire) joue();
    };

    var montre = function (i, lire) {
      rang = (i + groupe.length) % groupe.length;
      var lien = groupe[rang];
      scene.innerHTML = ""; // une vidéo qu'on quitte s'arrête
      if (estVideo(lien)) {
        film(lien, lire);
      } else {
        var vignette = lien.querySelector("img");
        var image = document.createElement("img");
        image.src = lien.getAttribute("href");
        image.alt = vignette ? vignette.alt : "";
        scene.appendChild(image);
      }
      // Les photos voisines se chargent d'avance : le passage de l'une à l'autre est net.
      [rang - 1, rang + 1].forEach(function (j) {
        var voisin = groupe[(j + groupe.length) % groupe.length];
        if (voisin && !estVideo(voisin)) new Image().src = voisin.getAttribute("href");
      });
    };

    var ferme = function () {
      if (!cadre) return;
      var c = cadre;
      cadre = null;
      scene.innerHTML = "";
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
        '<div class="fs-v-scene"></div>' +
        '<button type="button" class="fs-v-outil fs-v-fermer" aria-label="' + mots.fermer + '">' + icone("M6 6l12 12M18 6L6 18") + "</button>" +
        (groupe.length > 1
          ? '<button type="button" class="fs-v-outil fs-v-prec" aria-label="' + mots.precedente + '">' + icone("M15 5l-7 7 7 7") + "</button>" +
            '<button type="button" class="fs-v-outil fs-v-suiv" aria-label="' + mots.suivante + '">' + icone("M9 5l7 7-7 7") + "</button>"
          : "");
      scene = cadre.querySelector(".fs-v-scene");
      document.body.appendChild(cadre);
      document.documentElement.style.overflow = "hidden";
      // Ouverte depuis une vidéo, elle la lit tout de suite : on a déjà appuyé sur lecture.
      montre(groupe.indexOf(lien), estVideo(lien));
      requestAnimationFrame(function () { if (cadre) cadre.classList.add("fs-ouverte"); });

      cadre.addEventListener("click", function (e) {
        var b = e.target.closest("button");
        if (b && b.classList.contains("fs-v-fermer")) return ferme();
        if (b && b.classList.contains("fs-v-prec")) return montre(rang - 1);
        if (b && b.classList.contains("fs-v-suiv")) return montre(rang + 1);
        if (e.target === cadre || e.target === scene) ferme();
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
