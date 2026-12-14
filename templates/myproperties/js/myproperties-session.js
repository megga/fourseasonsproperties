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
  // Le serveur donne la durée de la session : 30 jours pour l'accès de Greg, qui n'est plus déconnecté (Julien,
  // 14.12.2026) ; « Déconnexion » reste.
  let INACTIVITE = 5 * 60 * 1000;
  // À l'échéance, la page se recharge : le serveur a déjà fermé la session, la page du mot de passe s'affiche et
  // y ramène. Un autre onglet encore actif garde la sienne ; seul le lien « Déconnexion » ferme tout.
  const fermer = () => { location.reload(); };
  const enLecture = () => Array.from(document.querySelectorAll("video")).some((v) => !v.paused && !v.ended);

  fetch("/__session", { credentials: "same-origin", cache: "no-store" })
    .then((r) => r.json())
    .then((s) => {
      if (!s.connecte) return;
      if (s.duree > 0) INACTIVITE = s.duree * 1000;
      const langue = document.querySelector(".mb-barre-dedans .mb-langue-haut");
      if (langue) {
        const a = document.createElement("a");
        a.className = "mb-sortie";
        a.href = SORTIE;
        a.setAttribute("aria-label", en ? "Log out" : "Déconnexion");
        a.title = a.getAttribute("aria-label");
        a.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span></span>';
        a.querySelector("span").textContent = a.title;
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
      setInterval(() => {
        if (enLecture()) return activite(); // une vidéo regardée est une activité
        if (Date.now() - derniere >= INACTIVITE) fermer();
      }, 5 * 1000);
    })
    .catch(() => {});
})();
