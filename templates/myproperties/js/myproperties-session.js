// Four Seasons Properties : la déconnexion des sites fermés par mot de passe (Greg, 16.11.2026).
//
// Si la visite est entrée par un mot de passe (le .ch, ou Marbella et Dubaï quand Greg les ferme), un lien
// « Déconnexion » s'ajoute en haut à droite, après FR EN, et la session se ferme après 5 minutes sans activité,
// comme la gestion. Le serveur ferme la session au même terme (_worker.js, DUREE_ACCES) ; tant que la page sert
// (clavier, souris, toucher, défilement), elle le lui dit au plus toutes les 20 secondes, par /__session.
// Un site ouvert à tous n'a pas de session : rien ne s'ajoute.
(function () {
  "use strict";
  const en = (document.documentElement.lang || "").toLowerCase().startsWith("en");
  const SORTIE = "/__sortie" + (en ? "?l=en" : "");
  const INACTIVITE = 5 * 60 * 1000;
  const fermer = () => { location.href = SORTIE; };

  fetch("/__session", { credentials: "same-origin", cache: "no-store" })
    .then((r) => r.json())
    .then((s) => {
      if (!s.connecte) return;
      const langue = document.querySelector(".mb-barre-dedans .mb-langue-haut");
      if (langue) {
        const a = document.createElement("a");
        a.className = "mb-sortie";
        a.href = SORTIE;
        a.textContent = en ? "Log out" : "Déconnexion";
        langue.parentNode.insertBefore(a, langue.nextSibling);
      }
      let derniere = Date.now();
      let signalee = Date.now();
      const activite = () => {
        const t = Date.now();
        if (t - derniere >= INACTIVITE) return fermer();
        derniere = t;
        if (t - signalee < 20 * 1000) return;
        signalee = t;
        fetch("/__session", { credentials: "same-origin", cache: "no-store" })
          .then((r) => r.json())
          .then((x) => { if (!x.connecte) fermer(); })
          .catch(() => {});
      };
      ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"].forEach((e) =>
        window.addEventListener(e, activite, { passive: true, capture: true }));
      setInterval(() => { if (Date.now() - derniere >= INACTIVITE) fermer(); }, 5 * 1000);
    })
    .catch(() => {});
})();
