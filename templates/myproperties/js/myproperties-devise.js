// Four Seasons Properties : les prix en francs suisses sur demande, à Marbella (EUR) et à Dubaï (AED) (Greg, 16.11.2026).
//
// La page porte la devise du site, le taux en francs pour une unité et sa date (attributs de <html>, posés à la
// construction : scripts/myproperties_devises.py, taux de la BCE). Un menu, en haut à droite à côté de FR EN,
// passe de la devise du site aux francs et retour ; le choix reste pendant la visite. Les prix convertis sont
// arrondis au millier et le taux se lit au survol. Sans JavaScript, rien ne change.
(function () {
  "use strict";
  const racine = document.documentElement;
  const devise = racine.getAttribute("data-devise");
  const taux = Number(racine.getAttribute("data-taux-chf"));
  const date = racine.getAttribute("data-taux-date") || "";
  if (!devise || !(taux > 0)) return;
  const en = (racine.lang || "").toLowerCase().startsWith("en");
  const CLE = "fsp-devise";
  const SEP = "’";

  // « EUR 9’950’000.- », « AED 12’500’000 », « EUR 5’000.-/mois » : la devise, le montant, la suite.
  const FORME = /^(\s*)(EUR|AED|CHF)\s*([\d’'.,\s]+?)(\.-)?(\s*\/.*)?\s*$/;
  const milliers = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, SEP);
  const prix = () => Array.from(document.querySelectorAll(".mb-prix, .fm-prix, .fm-frais b"));

  // Le dernier nœud de texte d'un prix (la fiche a un <small>Prix</small> avant).
  function texteDe(el) {
    const noeuds = Array.from(el.childNodes).filter((n) => n.nodeType === 3 && n.nodeValue.trim());
    return noeuds[noeuds.length - 1] || null;
  }

  // La fourchette « Prix » de la grille reste dans la devise du site : son bouton le dit quand on lit des francs.
  function fourchette(choix) {
    const s = document.querySelector(".mb-prix-bouton span");
    if (!s) return;
    if (s.dataset.libelle == null) s.dataset.libelle = s.textContent;
    s.textContent = choix === "CHF" ? `${s.dataset.libelle} (${devise})` : s.dataset.libelle;
  }

  function afficher(choix) {
    fourchette(choix);
    for (const el of prix()) {
      const t = texteDe(el);
      if (!t) continue;
      if (el.dataset.prixSite == null) el.dataset.prixSite = t.nodeValue;
      const origine = el.dataset.prixSite;
      const m = FORME.exec(origine);
      if (choix !== "CHF" || !m || m[2] !== devise) {
        t.nodeValue = origine;
        el.removeAttribute("title");
        continue;
      }
      const montant = Number(m[3].replace(/[^\d]/g, ""));
      if (!montant) continue;
      const chf = montant >= 10000 ? Math.round((montant * taux) / 1000) * 1000 : Math.round(montant * taux);
      t.nodeValue = `${m[1]}CHF ${milliers(chf)}${m[4] || ""}${m[5] || ""}`;
      el.title = en ? `${origine.trim()}, converted at the ECB rate of ${date}` : `${origine.trim()}, converti au taux de la BCE du ${date}`;
    }
  }

  const choix = document.createElement("select");
  choix.className = "mb-devise";
  choix.setAttribute("aria-label", en ? "Currency" : "Devise");
  for (const d of [devise, "CHF"]) {
    const o = document.createElement("option");
    o.value = o.textContent = d;
    choix.appendChild(o);
  }
  let garde = null;
  try { garde = sessionStorage.getItem(CLE); } catch (e) { garde = null; }
  choix.value = garde === "CHF" ? "CHF" : devise;
  choix.addEventListener("change", () => {
    try { sessionStorage.setItem(CLE, choix.value); } catch (e) { /* le choix ne reste pas */ }
    afficher(choix.value);
  });
  const langue = document.querySelector(".mb-barre-dedans .mb-langue-haut");
  if (langue) langue.parentNode.insertBefore(choix, langue);
  afficher(choix.value);
  // Les cartes ajoutées plus tard (le cadenas) suivent le choix.
  document.addEventListener("fsp-cartes", () => afficher(choix.value));
})();
