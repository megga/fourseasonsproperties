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
// Sur téléphone, en plus : une feuille monte du bas et y redescend, et se
// ferme en la tirant vers le bas ; la photo d'une fiche défile un peu moins
// vite que la page. Le passage d'un écran à l'autre est l'affaire de la page
// (View Transitions) : pendant ce temps, rien n'entre ici.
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
  // L'interface d'une colonne (courtier sur téléphone) : la page pose html[data-telephone]. Un admin sur
  // téléphone garde l'ordinateur, et son mouvement.
  const TELEPHONE = { get matches() { return document.documentElement.hasAttribute("data-telephone"); } };
  const FEUILLE = "cubic-bezier(.32,.72,0,1)"; // la courbe d'une feuille qui monte ou qu'on lâche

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
    for (const [el, { images, parent, plein }] of ouverts) {
      if (el.isConnected) continue;
      ouverts.delete(el);
      if (remplacee && plein) continue;
      const copie = el.cloneNode(true);
      copie.style.pointerEvents = "none";
      for (const n of [copie, ...copie.querySelectorAll("*")]) entres.add(n);
      // Remise à sa place, la copie garde la police et les couleurs héritées.
      (parent && parent.isConnected ? parent : document.body).appendChild(copie);
      const feuille = TELEPHONE.matches && copie.children.length === 1 ? copie.firstElementChild : null;
      if (feuille) {
        // Sur téléphone, la feuille redescend (d'où le doigt l'a laissée), le fond s'éteint.
        feuille.animate([{ transform: feuille.style.transform || "none" }, { transform: "translateY(100%)" }], { duration: 300, easing: FEUILLE, fill: "forwards" });
        copie.animate([{ backgroundColor: getComputedStyle(copie).backgroundColor }, { backgroundColor: "rgba(12,24,54,0)" }], { duration: 300, easing: "ease-out", fill: "forwards" }).onfinish = () => copie.remove();
      } else copie.animate([...images].reverse(), { duration: 260, easing: "cubic-bezier(.4,0,1,1)", fill: "forwards" }).onfinish = () => copie.remove();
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
      if (plein && TELEPHONE.matches && el.children.length === 1) {
        // Sur téléphone, seule la teinte du fond s'allume : la feuille qui monte reste pleine.
        return ouvrir(el, [{ backgroundColor: "rgba(12,24,54,0)" }, { backgroundColor: s.backgroundColor }], { duration: 280, easing: "ease-out" }, true);
      }
      if (plein) return ouvrir(el, [{ opacity: 0 }, { opacity: 1 }], { duration: 320, easing: "ease-out" }, true);
      if (r.right >= L - 40 && r.left > L * 0.3 && r.height > H * 0.6) {
        return ouvrir(el, [{ opacity: 0, transform: "translateX(36px)" }, { opacity: 1, transform: "none" }], { duration: 480, easing: DOUX });
      }
      if (TELEPHONE.matches && r.height < 120 && r.bottom >= H - 170 && r.top > H * 0.5) {
        // Sur téléphone, le message monte au-dessus des onglets, avec un léger rebond.
        return ouvrir(el, [{ opacity: 0, transform: "translateY(24px) scale(.96)" }, { opacity: 1, transform: "none" }], { duration: 460, easing: "cubic-bezier(.34,1.4,.64,1)" });
      }
      if (r.bottom >= H - 80 && r.height < 120) {
        // Le message garde son propre centrage (translateX(-50%)).
        const base = s.transform === "none" ? "" : s.transform + " ";
        return ouvrir(el, [{ opacity: 0, transform: base + "translateY(14px)" }, { opacity: 1, transform: base + "translateY(0)" }], { duration: 420, easing: DOUX });
      }
      return ouvrir(el, [{ opacity: 0, transform: "scale(.97)" }, { opacity: 1, transform: "none" }], { duration: 380, easing: DOUX });
    }
    if (!visible(r)) return;
    // Sur téléphone (la gestion d'une colonne, sous 1100 px : téléphone et iPad tenu verticalement), un fondu court et d'un seul tenant : un écran ne se fait
    // pas attendre (Greg, 16.11.2026 : plus d'attente à l'ouverture).
    if (TELEPHONE.matches) {
      el.animate([{ opacity: 0, transform: "translateY(8px)" }, { opacity: 1, transform: "none" }], { duration: 260, delay: Math.min(delai, 5 * 35), easing: DOUX, fill: "backwards" });
      return true;
    }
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
      if (TELEPHONE.matches) enfant.animate([{ transform: "translateY(100%)" }, { transform: "none" }], { duration: 460, easing: FEUILLE });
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
    // Un passage d'écran (View Transitions) anime déjà la nouvelle page.
    if (window.MPG_PASSAGE) {
      for (const el of ajoutes) for (const n of [el, ...el.querySelectorAll("*")]) entres.add(n);
      return;
    }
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
        if (animer(el, Math.min(rang, MAX) * (TELEPHONE.matches ? 35 : PAS)) === true) rang++;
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

  // Une feuille se ferme en la tirant vers le bas (téléphone, feuilles marquées
  // data-glisser) : on la prend par le haut (poignée, titre), elle suit le
  // doigt. Lâchée assez bas ou d'un geste vif, elle se ferme comme d'un toucher
  // sur le fond ; sinon elle remonte.
  let tire = null;
  const remonter = (t) => {
    t.f.parentElement.style.background = t.fond;
    t.f.animate([{ transform: "translateY(" + t.dy + "px)" }, { transform: "none" }], { duration: 420, easing: FEUILLE });
    t.f.style.transform = "";
  };
  const relacher = (fermer) => {
    const t = tire;
    tire = null;
    if (!t || !t.actif) return;
    if (!fermer) return remonter(t);
    t.f.parentElement.click(); // le fond garde sa teinte du moment : la sortie part de là
    // Une feuille qui ne se ferme pas d'un toucher sur le fond reprend sa place.
    setTimeout(() => { if (t.f.isConnected) remonter(t); }, 80);
  };
  document.addEventListener("touchstart", (e) => {
    if (!TELEPHONE.matches || e.touches.length !== 1 || !e.target.closest) return;
    const f = e.target.closest("[data-glisser]");
    if (!f || !f.parentElement) return;
    const y = e.touches[0].clientY;
    if (y - f.getBoundingClientRect().top > 72) return; // seulement par le haut : le reste défile
    tire = { f, y0: y, ly: y, lt: e.timeStamp, v: 0, dy: 0, actif: false, fond: f.parentElement.style.background };
  }, { passive: true });
  document.addEventListener("touchmove", (e) => {
    if (!tire) return;
    const y = e.touches[0].clientY, brut = y - tire.y0;
    if (!tire.actif) {
      if (Math.abs(brut) < 6) return;
      if (brut < 0) { tire = null; return; }
      tire.actif = true;
    }
    e.preventDefault();
    tire.v = (y - tire.ly) / Math.max(1, e.timeStamp - tire.lt);
    tire.ly = y;
    tire.lt = e.timeStamp;
    tire.dy = Math.max(0, brut); // collée en bas : elle descend, elle ne monte pas
    tire.f.style.transform = "translateY(" + tire.dy + "px)";
    const p = Math.max(0, Math.min(1, tire.dy / tire.f.offsetHeight));
    tire.f.parentElement.style.background = "rgba(12,24,54," + (0.45 * (1 - p)).toFixed(3) + ")";
  }, { passive: false });
  document.addEventListener("touchend", () => {
    if (!tire) return;
    relacher(tire.actif && (tire.dy > Math.min(140, tire.f.offsetHeight * 0.3) || tire.v > 0.6));
  });
  document.addEventListener("touchcancel", () => relacher(false));

  // La photo en haut d'une fiche (téléphone) défile un peu moins vite que la page. Le décalage passe par une
  // règle de style à part : rien n'est écrit dans les attributs de la page (ni l'observateur réveillé), et une
  // page sans photo de fiche remet la règle à zéro, pour que la fiche suivante s'ouvre sans décalage.
  let regle = null, defile = false;
  const decaler = (y) => {
    if (!regle) {
      const st = document.createElement("style");
      document.head.appendChild(st);
      st.sheet.insertRule("[data-parallaxe]{}", 0);
      regle = st.sheet.cssRules[0];
    }
    regle.style.transform = y > 0 ? "translate3d(0," + Math.round(y * 0.35) + "px,0)" : "";
  };
  document.addEventListener("scroll", (e) => {
    const c = e.target;
    if (!TELEPHONE.matches || defile || !(c instanceof Element)) return;
    defile = true;
    requestAnimationFrame(() => {
      defile = false;
      decaler(c.querySelector("[data-parallaxe]") ? c.scrollTop : 0);
    });
  }, { capture: true, passive: true });

  const demarrer = () => observateur.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ["style"], attributeOldValue: true });
  if (document.body) demarrer();
  else document.addEventListener("DOMContentLoaded", demarrer);
})();
