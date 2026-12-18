// Four Seasons Properties : le cadenas des cartes (Greg, 15.11.2026).
//
// Un petit cadenas en bas à droite de la carte d'un bien fermé (Julien, 14.12.2026 : plus de cadenas ouvert pour un
// visiteur), et de chaque carte pour Greg une fois sa session ouverte. Le premier clic
// demande le mot de passe du cadenas (en anglais, comme la page du mot de passe
// des trois sites) ; le worker ouvre alors une session, gardée dans un cookie
// httpOnly jusqu'à la fermeture du navigateur : Greg verrouille et déverrouille
// ensuite autant de biens qu'il veut. Rien du mot de passe ne reste dans la page.
// L'adresse suivie de #cadenas montre à Greg le cadenas ouvert de chaque carte, pour ouvrir sa session (Julien, 17.12.2026).
//
// Un bien verrouillé est masqué (gestion/cadenas.mjs) : sa carte disparaît tout
// de suite et la grille se recompose, comme s'il n'y avait jamais été. Il se
// déverrouille dans la gestion, page « Biens bloqués » (Greg, 16.11.2026).
//
// LE VERROU DU SITE (Greg, 22.11.2026). Quand Greg a verrouillé les biens du site
// (gestion ou Alix), le worker marque la grille (data-verrou) : chaque carte reste,
// son cadenas est fermé. Un clic, sur la carte ou le cadenas, pose sur la photo un
// petit champ « Password » : le visiteur reste où il était dans la grille, et le bon
// mot de passe ouvre la fiche (Greg, 22.11.2026, second vocal). Un bien déjà ouvert
// par ce visiteur (data-ouverts) mène droit à sa fiche, cinq minutes ; un clic sur son cadenas ouvert le referme
// (Greg, 22.11.2026, vocal de 22:05). Le cadenas ne cache alors plus rien.
//
// LES BIENS PAR ACCÈS (Greg, 09.12.2026). Pour une personne entrée avec son identifiant, le worker marque les cartes
// des biens bloqués pour elle (data-bloque), verrou du site ou non : leur cadenas est fermé. Sur data-bloque="mdp",
// un clic pose le même petit champ que sous le verrou (le mot de passe du bien l'ouvre pour elle) ; sur
// data-bloque="", le clic ne mène nulle part. Une carte ouverte (data-ouverts, par son slug ou son jeton) mène à sa
// fiche, et son cadenas ouvert la referme, comme sous le verrou.

(function () {
  "use strict";

  const grille = document.querySelector(".mb-grille");
  if (!grille || !window.fetch) return;
  const langue = (document.documentElement.lang || "").toLowerCase().startsWith("en") ? "en" : "fr";
  const CHEMIN = "/__cadenas";
  const forme = (ferme) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" '
    + 'stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="1.5"/>'
    + (ferme ? '<path d="M8 11V8a4 4 0 018 0v3"/>' : '<path d="M8 11V8a4 4 0 017.7-1.5"/>') + "</svg>";

  const annonce = document.createElement("p");
  annonce.className = "mb-cadenas-annonce";
  annonce.setAttribute("aria-live", "polite");
  annonce.style.cssText = "position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)";
  grille.after(annonce);

  let session = false;
  let verrouilles = new Set();
  let enAttente = null;

  const slugDe = (carte) => (carte.getAttribute("href") || "").split("/").pop();
  const verrouSite = grille.hasAttribute("data-verrou");
  // Une carte bloquée pour la personne entrée : "mdp" s'ouvre par le mot de passe du bien, "" par rien.
  const bloquee = (carte) => carte.hasAttribute("data-bloque");
  const parMotDePasse = (carte) => carte.getAttribute("data-bloque") === "mdp";
  const sousMotDePasse = (carte) => verrouSite || bloquee(carte);
  // Les biens ouverts par ce visiteur : ceux que le worker connaît (data-ouverts), et ceux ouverts pendant la visite,
  // gardés dans l'onglet : le retour en arrière réaffiche une grille d'avant, qui ne les connaissait pas encore.
  // Chacun avec la fin de sa visite (en millisecondes) : passé cinq minutes, le bien se referme.
  const CLE_OUVERTS = "fsp-biens-ouverts";
  let gardes = {};
  try { gardes = JSON.parse(sessionStorage.getItem(CLE_OUVERTS) || "{}"); } catch (e) { gardes = {}; }
  const ouverts = new Map(Object.entries(gardes && typeof gardes === "object" && !Array.isArray(gardes) ? gardes : {}).filter(([, fin]) => Number.isFinite(fin)));
  for (const morceau of (grille.dataset.ouverts || "").split(" ").filter(Boolean)) {
    const [slug, fin] = morceau.split(":");
    if (slug && Number(fin)) ouverts.set(slug, Number(fin) * 1000);
  }
  const estOuvert = (slug) => (ouverts.get(slug) || 0) > Date.now();
  const garder = () => { try { sessionStorage.setItem(CLE_OUVERTS, JSON.stringify(Object.fromEntries(ouverts))); } catch (e) { /* stockage indisponible */ } };
  // À la fin d'une visite, la carte reprend son cadenas fermé.
  const surveiller = (slug) => {
    const reste = (ouverts.get(slug) || 0) - Date.now();
    if (reste > 0 && reste < 2147483647) setTimeout(() => { grille.querySelectorAll(".mb-carte").forEach((c) => { if (slugDe(c) === slug) peindre(c); }); }, reste + 50);
  };

  function peindre(carte) {
    const ferme = (sousMotDePasse(carte) && !estOuvert(slugDe(carte))) || verrouilles.has(slugDe(carte));
    carte.classList.toggle("mb-verrouille", ferme && !sousMotDePasse(carte));
    // Le cadenas seulement sur un bien fermé (Julien, 14.12.2026) : un visiteur ne voit pas de cadenas ouvert. Greg,
    // sa session du cadenas ouverte, garde le cadenas ouvert de chaque carte pour verrouiller un bien.
    // L'adresse en #cadenas le montre aussi sans session : le premier clic demande le mot de passe (Julien, 17.12.2026).
    let bouton = carte.querySelector(".mb-cadenas");
    const montre = ferme || ((session || location.hash === "#cadenas") && !sousMotDePasse(carte));
    carte.classList.toggle("mb-avec-cadenas", montre);
    if (!montre) {
      if (bouton) bouton.remove();
      return;
    }
    if (!bouton) {
      bouton = document.createElement("button");
      bouton.type = "button";
      bouton.className = "mb-cadenas";
      carte.append(bouton);
    }
    bouton.innerHTML = forme(ferme);
    bouton.setAttribute("aria-label", bloquee(carte) && !parMotDePasse(carte) && ferme ? (langue === "en" ? "Reserved" : "Réservé")
      : sousMotDePasse(carte) ? (!ferme ? (langue === "en" ? "View the property" : "Voir le bien")
      : langue === "en" ? "Unlock with the password" : "Ouvrir avec le mot de passe") : ferme ? "Locked" : "Lock");
    bouton.setAttribute("aria-pressed", String(ferme));
    // Le cadenas « Réservé » d'une carte que rien n'ouvre : il ne prend pas le focus, comme sa carte (data-bloque="").
    if (bloquee(carte) && !parMotDePasse(carte)) bouton.setAttribute("tabindex", "-1");
    else bouton.removeAttribute("tabindex");
  }

  function tout() {
    grille.querySelectorAll(".mb-carte").forEach(peindre);
    grille.classList.add("mb-cadenas-pose");
  }

  function recevoir(etat) {
    session = true;
    verrouilles = new Set(etat.verrouilles || []);
    tout();
  }

  async function envoyer(corps) {
    const r = await fetch(CHEMIN, {
      method: "POST", credentials: "same-origin",
      headers: { "Content-Type": "application/json" }, body: JSON.stringify(corps),
    });
    return { status: r.status, corps: await r.json().catch(() => ({})) };
  }

  async function basculer(carte) {
    const bouton = carte.querySelector(".mb-cadenas");
    if (bouton.disabled) return;
    const slug = slugDe(carte);
    bouton.disabled = true;
    verrouilles.add(slug);
    peindre(carte);
    let r;
    try {
      r = await envoyer({ slug, verrouille: true });
    } catch (e) {
      r = { status: 0 };
    }
    if (r.status === 200) {
      // Le bien disparaît, la grille se recompose sans se rejouer ; le focus passe à la carte suivante et
      // un lecteur d'écran l'annonce (relecture du 16.11.2026).
      // Le fondu en style direct : Motion pose déjà une opacité sur chaque carte, qui l'emporterait sur une classe.
      carte.style.transition = "opacity .3s ease-in-out, transform .3s ease-in-out";
      carte.style.opacity = "0";
      carte.style.transform = "scale(.98)";
      setTimeout(() => {
        const visibles = [...grille.querySelectorAll(".mb-carte:not([hidden])")];
        const rang = visibles.indexOf(carte);
        const suivante = visibles[rang + 1] || visibles[rang - 1] || null;
        carte.remove();
        document.dispatchEvent(new Event("fsp-carte-retiree"));
        // Vidée puis remplie : deux verrouillages de suite sont annoncés deux fois.
        annonce.textContent = "";
        setTimeout(() => { annonce.textContent = langue === "en" ? "Property locked." : "Bien verrouillé."; }, 50);
        if (suivante) suivante.focus({ preventScroll: true });
        else { grille.setAttribute("tabindex", "-1"); grille.focus({ preventScroll: true }); }
      }, 300);
      return;
    }
    bouton.disabled = false;
    verrouilles.delete(slug);
    peindre(carte);
    if (r.status === 401) {
      session = false;
      enAttente = carte;
      ouvrir();
    }
  }

  // La fenêtre du mot de passe : un champ et un bouton, rien d'autre.
  const fenetre = document.createElement("dialog");
  fenetre.className = "mb-cadenas-fenetre";
  fenetre.lang = "en";
  fenetre.setAttribute("aria-label", "Password");
  fenetre.innerHTML = '<form><input type="password" name="mdp" placeholder="Password" aria-label="Password" '
    + 'autocomplete="current-password" required maxlength="64"/><button type="submit">Enter</button>'
    + '<p class="mb-cadenas-erreur" role="alert" hidden></p></form>';
  (grille.closest(".mb-page") || document.body).append(fenetre);
  const formulaire = fenetre.querySelector("form");
  const champ = fenetre.querySelector("input");
  const erreur = fenetre.querySelector(".mb-cadenas-erreur");

  function ouvrir() {
    erreur.hidden = true;
    champ.value = "";
    if (fenetre.showModal) fenetre.showModal(); else fenetre.setAttribute("open", "");
    champ.focus();
  }
  fenetre.addEventListener("click", (e) => { if (e.target === fenetre) fenetre.close(); });
  fenetre.addEventListener("close", () => { if (!session) enAttente = null; });
  formulaire.addEventListener("submit", async (e) => {
    e.preventDefault();
    const bouton = formulaire.querySelector("button");
    bouton.disabled = true;
    let r;
    try {
      r = await envoyer({ motDePasse: champ.value });
    } catch (x) {
      r = { status: 0 };
    }
    bouton.disabled = false;
    if (r.status === 200 && r.corps.session) {
      const carte = enAttente;
      recevoir(r.corps);
      fenetre.close();
      enAttente = null;
      if (carte) basculer(carte);
      return;
    }
    erreur.textContent = r.status === 401 ? "Incorrect password." : r.status === 429 ? "Too many attempts. Try again later." : "Unavailable. Try again later.";
    erreur.hidden = false;
    champ.select();
  });

  // Le champ du mot de passe d'un bien, posé sur la photo de la carte cliquée (site verrouillé).
  let panneau = null;
  function fermerPanneau() {
    if (panneau) { panneau.remove(); panneau = null; }
  }
  function ouvrirPanneau(carte) {
    if (panneau && panneau.parentElement === carte.querySelector(".mb-visuel")) return panneau.querySelector("input").focus();
    fermerPanneau();
    panneau = document.createElement("div");
    panneau.className = "mb-verrou-panneau";
    panneau.lang = "en";
    panneau.innerHTML = '<input type="password" placeholder="Password" aria-label="Password for this property" autocomplete="off" maxlength="64"/>'
      + '<button type="button">Enter</button><p class="mb-cadenas-erreur" role="alert" hidden></p>';
    carte.querySelector(".mb-visuel").append(panneau);
    const champ = panneau.querySelector("input");
    champ.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); entrer(carte); }
      else if (e.key === "Escape") { e.preventDefault(); fermerPanneau(); carte.focus(); }
    });
    champ.focus();
  }
  async function entrer(carte) {
    const ici = panneau;
    const champ = ici.querySelector("input"), bouton = ici.querySelector("button"), erreur = ici.querySelector(".mb-cadenas-erreur");
    if (!champ.value) return champ.focus();
    bouton.disabled = true;
    let r;
    try {
      r = await fetch("/__acces", {
        method: "POST", credentials: "same-origin", headers: { Accept: "application/json" },
        body: new URLSearchParams({ pass: champ.value, path: new URL(carte.href).pathname }),
      });
    } catch (x) {
      r = null;
    }
    bouton.disabled = false;
    if (r && r.ok) {
      // Le champ se ferme et le cadenas s'ouvre avant de partir : au retour, la grille n'a plus le mot de passe tapé.
      const reponse = await r.json().catch(() => ({}));
      ouverts.set(slugDe(carte), (Number(reponse.fin) || Math.floor(Date.now() / 1000) + 300) * 1000);
      garder();
      fermerPanneau();
      peindre(carte);
      window.location.href = carte.href;
      return;
    }
    erreur.textContent = r && r.status === 401 ? "Incorrect password." : r && r.status === 429 ? "Too many attempts. Try again later." : "Unavailable. Try again later.";
    erreur.hidden = false;
    champ.select();
  }
  document.addEventListener("click", (e) => { if (panneau && !e.target.closest(".mb-carte")) fermerPanneau(); });
  // Une grille gardée par le navigateur (retour en arrière) revient sans champ ouvert.
  window.addEventListener("pageshow", (e) => { if (e.persisted) fermerPanneau(); });

  grille.addEventListener("click", (e) => {
    const carte = e.target.closest(".mb-carte");
    if (!carte) return;
    // Le site verrouillé, ou un bien bloqué pour la personne : le champ du mot de passe sur la carte, sauf pour un bien
    // déjà ouvert ; rien du tout pour un bien que rien n'ouvre pour elle.
    if (sousMotDePasse(carte) && !estOuvert(slugDe(carte))) {
      e.preventDefault();
      e.stopPropagation();
      if (bloquee(carte) && !parMotDePasse(carte)) return;
      if (e.target.closest(".mb-verrou-panneau button")) entrer(carte);
      else if (!e.target.closest(".mb-verrou-panneau")) ouvrirPanneau(carte);
      return;
    }
    if (!e.target.closest(".mb-cadenas")) {
      // Un bien verrouillé n'a plus de fiche publique : sa carte ne mène nulle part.
      if (carte.classList.contains("mb-verrouille")) e.preventDefault();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    // Le site verrouillé, un bien ouvert : un clic sur son cadenas le referme (Greg, 22.11.2026) ; la carte mène à la fiche.
    if (sousMotDePasse(carte)) {
      const slug = slugDe(carte);
      ouverts.delete(slug);
      garder();
      peindre(carte);
      fetch("/__fermer-bien", { method: "POST", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ slug }) })
        .catch(() => { /* hors ligne : le cookie finira de lui-même au bout de cinq minutes */ });
      return;
    }
    if (session) basculer(carte);
    else { enAttente = carte; ouvrir(); }
  });

  tout();
  window.addEventListener("hashchange", tout);
  ouverts.forEach((fin, slug) => surveiller(slug));
  if (verrouSite) return;
  fetch(CHEMIN, { credentials: "same-origin" })
    .then((r) => (r.ok ? r.json() : null))
    .then((etat) => { if (etat && etat.session) recevoir(etat); })
    .catch(() => { /* pas de session : seuls les biens fermés ont un cadenas */ });
})();
