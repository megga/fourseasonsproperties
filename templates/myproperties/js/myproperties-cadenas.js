// Four Seasons Properties : le cadenas des cartes (Greg, 15.11.2026).
//
// Un petit cadenas en bas à droite de chaque carte de la grille. Le premier clic
// demande le mot de passe du cadenas (en anglais, comme la page du mot de passe
// des trois sites) ; le worker ouvre alors une session, gardée dans un cookie
// httpOnly jusqu'à la fermeture du navigateur : Greg verrouille et déverrouille
// ensuite autant de biens qu'il veut. Rien du mot de passe ne reste dans la page.
//
// Un bien verrouillé est masqué (gestion/cadenas.mjs) : le visiteur ne le voit
// plus, Greg le voit encore ici, cadenas fermé, pour le déverrouiller. La carte
// change tout de suite ; le site se refait en quelques minutes.

(function () {
  "use strict";

  const grille = document.querySelector(".mb-grille");
  if (!grille || !window.fetch) return;
  const langue = (document.documentElement.lang || "").toLowerCase().startsWith("en") ? "en" : "fr";
  const CHEMIN = "/__cadenas";
  const forme = (ferme) => '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" '
    + 'stroke-linejoin="round" aria-hidden="true"><rect x="5" y="11" width="14" height="10" rx="1.5"/>'
    + (ferme ? '<path d="M8 11V8a4 4 0 018 0v3"/>' : '<path d="M8 11V8a4 4 0 017.7-1.5"/>') + "</svg>";

  let session = false;
  let verrouilles = new Set();
  let enAttente = null;

  const slugDe = (carte) => (carte.getAttribute("href") || "").split("/").pop();

  function peindre(carte) {
    let bouton = carte.querySelector(".mb-cadenas");
    if (!bouton) {
      bouton = document.createElement("button");
      bouton.type = "button";
      bouton.className = "mb-cadenas";
      carte.append(bouton);
    }
    const ferme = verrouilles.has(slugDe(carte));
    carte.classList.toggle("mb-verrouille", ferme);
    bouton.innerHTML = forme(ferme);
    bouton.setAttribute("aria-label", ferme ? "Unlock" : "Lock");
    bouton.setAttribute("aria-pressed", String(ferme));
  }

  function tout() {
    grille.querySelectorAll(".mb-carte").forEach(peindre);
    grille.classList.add("mb-cadenas-pose");
  }

  // Les cartes des biens déjà masqués ne sont pas dans la grille publique : le worker
  // les donne à la session ouverte, et elles prennent place à la fin.
  function recevoir(etat) {
    session = true;
    verrouilles = new Set(etat.verrouilles || []);
    const cartes = (etat.cartes || {})[langue] || {};
    const presents = new Set([...grille.querySelectorAll(".mb-carte")].map(slugDe));
    verrouilles.forEach((slug) => {
      if (!presents.has(slug) && typeof cartes[slug] === "string") grille.insertAdjacentHTML("beforeend", cartes[slug]);
    });
    tout();
    document.dispatchEvent(new Event("fsp-cartes"));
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
    const ferme = !verrouilles.has(slug);
    // La carte change d'abord ; elle revient en arrière si le serveur refuse.
    if (ferme) verrouilles.add(slug); else verrouilles.delete(slug);
    peindre(carte);
    bouton.disabled = true;
    let r;
    try {
      r = await envoyer({ slug, verrouille: ferme });
    } catch (e) {
      r = { status: 0 };
    }
    bouton.disabled = false;
    if (r.status === 200) return;
    if (ferme) verrouilles.delete(slug); else verrouilles.add(slug);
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

  grille.addEventListener("click", (e) => {
    const carte = e.target.closest(".mb-carte");
    if (!carte) return;
    if (!e.target.closest(".mb-cadenas")) {
      // Un bien verrouillé n'a plus de fiche publique : sa carte ne mène nulle part.
      if (carte.classList.contains("mb-verrouille")) e.preventDefault();
      return;
    }
    e.preventDefault();
    e.stopPropagation();
    if (session) basculer(carte);
    else { enAttente = carte; ouvrir(); }
  });

  tout();
  fetch(CHEMIN, { credentials: "same-origin" })
    .then((r) => (r.ok ? r.json() : null))
    .then((etat) => { if (etat && etat.session) recevoir(etat); })
    .catch(() => { /* pas de session : les cadenas restent ouverts */ });
})();
