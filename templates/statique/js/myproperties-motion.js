// Four Seasons Properties : les animations des trois sites (Julien, 13.11.2026).
//
// Motion (motion.dev, la version sans React de Framer Motion, licence MIT),
// servi depuis /js/motion.js, anime l'arrivée des éléments : un fondu sur place,
// sans montée (Julien, 13.11.2026), à l'ouverture pour ce qui est à l'écran, puis au défilement
// pour le reste. L'écran de bienvenue de Marbella s'efface en fondu.
//
// La page reste entière sans ce script : la classe fsp-mo, posée dans l'en-tête,
// ne masque les éléments que le temps qu'il arrive, et tombe d'elle-même au bout
// de quelques secondes s'il n'arrive pas. Avec « réduire les animations », rien
// ne bouge.

(function () {
  "use strict";

  const racine = document.documentElement;
  const M = window.Motion;
  const calme = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  if (!M || calme) {
    racine.classList.remove("fsp-mo");
    return;
  }
  const { animate, inView, stagger } = M;
  const DOUX = [0.22, 1, 0.36, 1];

  // Les éléments animés, dans l'ordre de lecture (la même liste que la feuille).
  const CIBLES = [
    ".mb-h1", ".mb-carte",
    ".fm-une", ".fm-tete", ".fm-reperes", ".fm-texte", ".fm-galerie", ".fm-plans",
    ".fm-video", ".fm-recap", ".fm-carte"
  ].join(",");

  function entre(elements) {
    if (!elements.length) return;
    animate(elements, { opacity: [0, 1] },
      { duration: 0.9, ease: DOUX, delay: stagger(0.08) });
  }

  // Les photos des cartes (Julien, 15.12.2026) : la carte arrivait, cadre vide, puis la photo tombait d'un coup
  // quelques centaines de millisecondes plus tard. Une photo pas encore chargée attend sur le fond de la carte et
  // arrive en fondu quand elle est là ; une photo déjà en cache s'affiche telle quelle.
  document.querySelectorAll(".mb-visuel img").forEach((img) => {
    if (img.complete && img.naturalWidth) return;
    img.style.opacity = "0";
    const montre = () => animate(img, { opacity: [0, 1] }, { duration: 0.5, ease: DOUX });
    img.addEventListener("load", montre, { once: true });
    img.addEventListener("error", () => { img.style.opacity = ""; }, { once: true });
  });

  function demarre() {
    const tous = [...document.querySelectorAll(CIBLES)];
    const haut = window.innerHeight;
    const visibles = [];
    tous.forEach((el) => {
      el.style.opacity = "0";
      if (el.getBoundingClientRect().top < haut) visibles.push(el);
    });
    racine.classList.remove("fsp-mo");
    entre(visibles);

    // Le reste au défilement : ce qui entre ensemble arrive l'un après l'autre.
    let lot = [];
    let prevu = false;
    tous.filter((el) => !visibles.includes(el)).forEach((el) => {
      inView(el, () => {
        // Déjà montrée (un tri choisi par le visiteur fait apparaître toute la grille) : on ne la rejoue pas.
        if (getComputedStyle(el).opacity !== "0") return;
        lot.push(el);
        if (!prevu) {
          prevu = true;
          requestAnimationFrame(() => { entre(lot); lot = []; prevu = false; });
        }
      }, { margin: "0px 0px -60px 0px" });
    });
  }

  // L'écran de bienvenue : ses mots arrivent, puis « Entrer » le fait disparaître
  // en fondu (le script de l'écran appelle fspSortie) ; l'accueil arrive ensuite.
  const bienvenue = document.querySelector(".mb-bienvenue");
  const ouvert = bienvenue && !bienvenue.hidden;
  if (bienvenue) {
    const mots = [...bienvenue.querySelectorAll(".mb-bienvenue-bas > *")];
    if (ouvert) {
      mots.forEach((el) => { el.style.opacity = "0"; });
      animate(mots, { opacity: [0, 1] },
        { duration: 1.1, ease: DOUX, delay: stagger(0.15, { startDelay: 0.3 }) });
    }
    window.fspSortie = (ecran, fin) => {
      animate(ecran, { opacity: [1, 0] }, { duration: 0.7, ease: "easeInOut" }).then(() => {
        fin();
        ecran.style.opacity = "";
        demarre();
      });
    };
  }
  if (ouvert) racine.classList.remove("fsp-mo");
  else demarre();
})();
