// Le mouvement de la gestion : tout ce qui apparaît entre en douceur, au lieu
// de surgir. Une vue, un onglet, une liste filtrée, un panneau, une fenêtre,
// un message.
//
// La page ne recrée jamais ce qui est déjà affiché : un élément ajouté au
// document est donc vraiment nouveau, et c'est lui qu'on anime, par l'API Web
// Animations (rien n'est écrit dans ses attributs, que la page gère seule).
//
//   - un fond qui couvre l'écran : fondu ;
//   - un panneau collé à droite : glisse depuis la droite ;
//   - une fenêtre au centre : fondu et léger zoom ;
//   - un message en bas : monte ;
//   - tout le reste : fondu et légère montée, les éléments d'un même
//     ensemble l'un après l'autre (au plus 14, et seulement ceux qu'on voit) ;
//   - une photo qui change (galerie d'une fiche) : fondu.
//
// Ce qui flotte ressort aussi en douceur quand on le ferme.
//
// Avec « réduire les animations » (préférence du système), rien ne bouge.
(function () {
  if (!window.matchMedia || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  if (!Element.prototype.animate) return;
  // La page charge ses scripts deux fois : un seul observateur.
  if (window.MPG_MOUVEMENT) return;
  window.MPG_MOUVEMENT = true;

  const DOUX = "cubic-bezier(.22,.61,.36,1)";
  const PAS = 45; // ms entre deux éléments d'un même ensemble
  const MAX = 14; // éléments décalés au plus, le reste entre ensemble
  const TELEPHONE = matchMedia("(max-width: 760px)");

  const visible = (r) => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth && r.width > 0 && r.height > 0;

  // Un élément n'entre qu'une fois, même signalé deux fois.
  const entres = new WeakSet();

  // Ce qui flotte au-dessus de la page (fond, panneau, fenêtre, message)
  // ressort comme il est entré : la page le retire d'un coup, on en montre
  // une copie le temps de sa sortie.
  const ouverts = new Map(); // élément → son entrée, son parent, s'il couvre l'écran
  function ouvrir(el, images, options, plein = false) {
    ouverts.set(el, { images, parent: el.parentElement, plein });
    return el.animate(images, options);
  }
  function fermer() {
    // Sur téléphone, une feuille qui en remplace une autre (le menu, puis sa
    // confirmation) entre seule : l'ancienne ne repasse pas par-dessus.
    const remplacee = TELEPHONE.matches && [...ouverts].some(([e, o]) => o.plein && e.isConnected);
    for (const [el, { images, parent }] of ouverts) {
      if (el.isConnected) continue;
      ouverts.delete(el);
      if (remplacee) continue;
      const copie = el.cloneNode(true);
      copie.style.pointerEvents = "none";
      for (const n of [copie, ...copie.querySelectorAll("*")]) entres.add(n);
      // Remise à sa place, la copie garde la police et les couleurs héritées.
      (parent && parent.isConnected ? parent : document.body).appendChild(copie);
      copie.animate([...images].reverse(), { duration: 260, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" }).onfinish = () => copie.remove();
      setTimeout(() => copie.remove(), 800); // si l'onglet passe en arrière-plan entre-temps
    }
  }

  function animer(el, delai) {
    if (entres.has(el)) return;
    entres.add(el);
    const s = getComputedStyle(el);
    if (s.display === "none" || s.visibility === "hidden") return;
    const r = el.getBoundingClientRect();
    if (s.position === "fixed") {
      const L = document.documentElement.clientWidth, H = document.documentElement.clientHeight;
      const plein = r.left <= 2 && r.top <= 2 && r.width >= L - 4 && r.height >= H - 4;
      if (plein) return ouvrir(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" }, true);
      if (r.right >= L - 40 && r.left > L * 0.3 && r.height > H * 0.6) {
        return ouvrir(el, [{ opacity: 0, transform: "translateX(36px)" }, { opacity: 1, transform: "none" }], { duration: 480, easing: DOUX });
      }
      if (r.bottom >= H - 80 && r.height < 120) {
        // Le message garde son propre centrage (translateX(-50%)).
        const base = s.transform === "none" ? "" : s.transform + " ";
        return ouvrir(el, [{ opacity: 0, transform: base + "translateY(14px)" }, { opacity: 1, transform: base + "translateY(0)" }], { duration: 420, easing: DOUX });
      }
      return ouvrir(el, [{ opacity: 0, transform: "scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: DOUX });
    }
    if (!visible(r)) return;
    // Sur téléphone (la gestion d'une colonne, sous 760 px), un fondu court et d'un seul tenant : un écran ne se fait
    // pas attendre (Greg, 16.11.2026 : plus d'attente à l'ouverture).
    if (TELEPHONE.matches) { el.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 180, easing: "ease-out" }); return true; }
    el.animate([{ opacity: 0, transform: "translateY(10px)" }, { opacity: 1, transform: "none" }], { duration: 520, delay: delai, easing: DOUX, fill: "backwards" });
    return true; // un rang de plus dans son ensemble
  }

  // Une fenêtre au centre est souvent posée dans son fond : le fond fond,
  // la fenêtre zoome.
  function fenetres(fond) {
    for (const enfant of fond.children) {
      if (entres.has(enfant)) continue;
      entres.add(enfant);
      // Sur téléphone, la fenêtre est une feuille posée en bas : elle monte.
      if (TELEPHONE.matches) enfant.animate([{ transform: "translateY(48px)" }, { transform: "none" }], { duration: 320, easing: DOUX });
      else enfant.animate([{ opacity: 0, transform: "translateY(8px) scale(.98)" }, { opacity: 1, transform: "none" }], { duration: 420, delay: 60, easing: DOUX, fill: "backwards" });
    }
  }

  // Un grand bloc (une vue, une grille, une liste) n'entre pas d'un coup :
  // ses parties visibles entrent l'une après l'autre.
  function morceaux(el, profondeur = 0) {
    const r = el.getBoundingClientRect();
    const enfants = [...el.children].filter((k) => visible(k.getBoundingClientRect()));
    if (profondeur >= 3 || enfants.length < 2 || r.height < 180) return [el];
    return enfants.flatMap((k) => (k.children.length >= 3 && k.getBoundingClientRect().height > 260 ? morceaux(k, profondeur + 1) : [k]));
  }

  function traiter(ajoutes) {
    // Seuls les plus hauts : un élément dont un ancêtre est aussi nouveau
    // entre avec lui.
    const nouveaux = ajoutes.filter((el) => el.isConnected && !ajoutes.some((a) => a !== el && a.contains(el)));
    const parParent = new Map();
    for (const el of nouveaux) {
      const p = el.parentElement;
      if (!parParent.has(p)) parParent.set(p, []);
      parParent.get(p).push(el);
    }
    for (const groupe of parParent.values()) {
      let rang = 0;
      const enPlace = (el) => getComputedStyle(el).position !== "fixed";
      for (const el of groupe.flatMap((g) => (enPlace(g) ? morceaux(g) : [g]))) {
        if (animer(el, Math.min(rang, MAX) * PAS) === true) rang++;
        if (getComputedStyle(el).position === "fixed" && el.children.length === 1 && el.getBoundingClientRect().width >= document.documentElement.clientWidth - 4) fenetres(el);
      }
    }
  }

  let attente = [];
  let prevu = false;
  const observateur = new MutationObserver((liste) => {
    for (const m of liste) for (const n of m.addedNodes) if (n.nodeType === 1 && !/^(SCRIPT|STYLE|LINK|META)$/.test(n.tagName)) attente.push(n);
    const retires = ouverts.size && liste.some((m) => m.removedNodes.length);
    for (const m of liste) if (m.type === "attributes") photo(m);
    if (attente.length && !prevu) {
      prevu = true;
      // Les ajouts d'un même geste sont traités ensemble, avant l'affichage.
      queueMicrotask(() => {
        const lot = attente;
        attente = [];
        prevu = false;
        traiter(lot);
      });
    }
    // Sur téléphone, la sortie attend l'entrée du même geste, pour savoir si
    // une autre feuille prend la place.
    if (retires) TELEPHONE.matches ? queueMicrotask(fermer) : fermer();
  });

  // Une photo qui change sur place : la nouvelle apparaît en fondu.
  const URL_IMAGE = /url\(([^)]*)\)/;
  function photo(m) {
    const el = m.target;
    const avant = (URL_IMAGE.exec(m.oldValue || "") || [])[1];
    const apres = (URL_IMAGE.exec(el.getAttribute("style") || "") || [])[1];
    if (!avant || !apres || avant === apres) return;
    if (el.getBoundingClientRect().width < 200) return; // pas les vignettes
    el.animate([{ opacity: 0.35 }, { opacity: 1 }], { duration: 420, easing: "ease-out" });
  }

  const demarrer = () => observateur.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"], attributeOldValue: true });
  if (document.body) demarrer();
  else document.addEventListener("DOMContentLoaded", demarrer);
})();
