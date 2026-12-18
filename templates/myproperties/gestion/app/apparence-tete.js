// L'Apparence (module apparence) : le mode et la couleur choisis sur cet appareil, posés sur <html> avant le premier
// rendu, pour que la page ne s'ouvre pas en clair avant de passer en sombre. Le reste est dans app/apparence.js.
// Le choix vit dans localStorage « fsp-apparence » : {"mode":"clair"|"sombre"|"appareil","teinte":"bleu"|…}.
// Sans choix enregistré, rien n'est posé : la gestion reste exactement celle d'avant.
(function () {
  var CLE = "fsp-apparence", MODES = ["clair", "sombre", "appareil"], TEINTES = ["bleu", "bordeaux", "sapin", "bronze", "prune"];
  var RAIL = { clair: "#0c1836", sombre: "#1b1d20" };
  var html = document.documentElement, sombreAppareil = null, choix = null;
  try { sombreAppareil = window.matchMedia ? matchMedia("(prefers-color-scheme: dark)") : null; } catch (e) {}

  // La déconnexion efface le stockage du site (Clear-Site-Data "storage", serveur.mjs) mais pas les cookies : le
  // choix est aussi gardé dans un cookie lisible par la page, sans rien de secret, pour survivre à la déconnexion.
  function cookie(cle) {
    var m = document.cookie.match(new RegExp("(?:^|; )" + cle + "=([^;]*)"));
    try { return m ? decodeURIComponent(m[1]) : null; } catch (e) { return null; }
  }
  function garder(cle, valeur) {
    try { if (valeur === null) localStorage.removeItem(cle); else localStorage.setItem(cle, valeur); } catch (e) {}
    document.cookie = cle + "=" + (valeur === null ? "; Max-Age=0" : encodeURIComponent(valeur) + "; Max-Age=31536000")
      + "; Path=/; SameSite=Lax" + (location.protocol === "https:" ? "; Secure" : "");
  }
  function relu(cle) {
    var v = null;
    try { v = localStorage.getItem(cle); } catch (e) {}
    if (v === null) { v = cookie(cle); if (v !== null) try { localStorage.setItem(cle, v); } catch (e) {} }
    return v;
  }
  function lire() {
    try {
      var c = JSON.parse(relu(CLE) || "null");
      if (!c || typeof c !== "object") return null;
      return { mode: MODES.indexOf(c.mode) >= 0 ? c.mode : "clair", teinte: TEINTES.indexOf(c.teinte) >= 0 ? c.teinte : "bleu" };
    } catch (e) { return null; }
  }
  function couleurBarre(mode) {
    var m = document.querySelector('meta[name="theme-color"]');
    if (!m) { m = document.createElement("meta"); m.name = "theme-color"; (document.head || html).appendChild(m); }
    m.setAttribute("content", RAIL[mode]);
  }
  function poser(c) {
    choix = c;
    if (!c) { html.removeAttribute("data-mode"); html.removeAttribute("data-teinte"); couleurBarre("clair"); return; }
    var mode = c.mode === "appareil" ? (sombreAppareil && sombreAppareil.matches ? "sombre" : "clair") : c.mode;
    html.setAttribute("data-mode", mode);
    html.setAttribute("data-teinte", c.teinte);
    couleurBarre(mode);
  }
  // « Comme l'appareil » suit l'appareil quand il change de mode, page ouverte.
  if (sombreAppareil) {
    var suivre = function () { if (choix && choix.mode === "appareil") poser(choix); };
    if (sombreAppareil.addEventListener) sombreAppareil.addEventListener("change", suivre);
    else if (sombreAppareil.addListener) sombreAppareil.addListener(suivre);
  }
  var c = lire();
  if (c) poser(c);
  // Pour l'écran Réglages (lot 2) : Apparence.appliquer({mode, teinte}) enregistre et pose ; appliquer(null) efface.
  window.Apparence = window.Apparence || {};
  window.Apparence.lire = lire;
  window.Apparence.garder = garder;
  window.Apparence.relu = relu;
  window.Apparence.appliquer = function (nouveau) {
    var c2 = nouveau ? { mode: MODES.indexOf(nouveau.mode) >= 0 ? nouveau.mode : "clair", teinte: TEINTES.indexOf(nouveau.teinte) >= 0 ? nouveau.teinte : "bleu" } : null;
    garder(CLE, c2 ? JSON.stringify(c2) : null);
    poser(c2);
    return c2;
  };
})();
