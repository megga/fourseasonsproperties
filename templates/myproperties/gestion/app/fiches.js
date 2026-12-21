// L'écran « Fiches PDF » (étapes 5 et 6 du plan de la fiche PDF) : la liste des fiches, l'éditeur, Nouvelle fiche,
// Télécharger le PDF. L'éditeur suit la maquette Word validée le 17.12.2026 : de la page 2 au contact, un seul texte qu'on
// écrit comme dans Word (Titre, Texte, Puces ; sans gras), les deux rubriques posées dessus ; à droite, Ajouter et Photos.
// Ordinateur dès 1100 px, iPhone en dessous. Les styles : app/fiches.css.
//
// La fiche d'un bien a six champs (gestion/fiche.mjs, CHAMPS_FICHE) : titre, accroche, description, details,
// equipements, photos. L'éditeur la tient en blocs ({id, k, t}) : titreFiche et accroche, fixes ; p, titre, puce (le
// texte) ; saut (une nouvelle page), det et equip (les marques du tableau des détails et des équipements). Les puces qui
// se suivent font une liste (règle 3) ; det et equip à la fin du texte ne s'écrivent pas (leur place par défaut), pour
// qu'une fiche égale à l'annonce la suive encore (règle 1).
//
// Les pages : celles du vrai PDF, coupées selon la carte que rend POST …/fiche/apercu ; pendant la composition, une
// coupe approchée, et « Mise en page… ». Chaque fiche a son propre verrou (le sha rendu par GET …/fiche) : un conflit
// dont la fiche n'a pas changé repart seul ; sinon Greg choisit. La fiche se relit toutes les 30 secondes tant qu'elle
// n'est pas modifiée. Ce qui est modifié et pas enregistré reste dans le navigateur (localStorage), par bien et langue.
(() => {
  const FP = { liste: null, charge: false, erreur: "", q: "", ed: null, na: null, vis: null };
  window.FICHES = FP;
  const tel = () => ecranEtroit();
  const clone = (x) => JSON.parse(JSON.stringify(x));
  const calme = () => matchMedia("(prefers-reduced-motion: reduce)").matches;

  /* ─── Les icônes (maquette, gen.py) ─── */
  const svg = (d, w = 18, extra = "") => `<svg width="${w}" height="${w}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"${extra}>${d}</svg>`;
  const I = {
    poignee: '<svg width="12" height="16" viewBox="0 0 12 16" fill="currentColor" aria-hidden="true"><circle cx="3" cy="3" r="1.4"></circle><circle cx="9" cy="3" r="1.4"></circle><circle cx="3" cy="8" r="1.4"></circle><circle cx="9" cy="8" r="1.4"></circle><circle cx="3" cy="13" r="1.4"></circle><circle cx="9" cy="13" r="1.4"></circle></svg>',
    p: svg('<path d="M4 7h16M4 12h16M4 17h10"></path>'),
    titre: svg('<path d="M6 5v14M16 5v14M6 12h10"></path><path d="M19 13l2-1v7"></path>'),
    puce: svg('<path d="M10 7h10M10 12h10M10 17h10"></path><rect x="4" y="6" width="2" height="2"></rect><rect x="4" y="11" width="2" height="2"></rect><rect x="4" y="16" width="2" height="2"></rect>'),
    det: svg('<rect x="4" y="5" width="16" height="14" rx="2"></rect><path d="M4 10h16M4 15h16M11 5v14"></path>'),
    equip: svg('<rect x="4" y="4" width="6" height="6" rx="1"></rect><rect x="14" y="4" width="6" height="6" rx="1"></rect><rect x="4" y="14" width="6" height="6" rx="1"></rect><rect x="14" y="14" width="6" height="6" rx="1"></rect>'),
    couv: svg('<rect x="5" y="3" width="14" height="18" rx="1.5"></rect><path d="M5 12h14"></path><path d="M8 16h8"></path>'),
    photos: svg('<rect x="3" y="5" width="18" height="14" rx="2"></rect><circle cx="9" cy="10" r="1.6"></circle><path d="M21 16l-5-5-8 8"></path>'),
    annuler: svg('<path d="M9 14L4 9l5-5"></path><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"></path>', 20),
    retablir: svg('<path d="M15 14l5-5-5-5"></path><path d="M20 9H9.5a5.5 5.5 0 0 0 0 11H13"></path>', 20),
    gauche: svg('<path d="M15 6l-6 6 6 6"></path>', 20),
    droite: svg('<path d="M9 6l6 6-6 6"></path>', 20),
    coche: svg('<path d="M5 12.5l4.5 4.5L19 7.5"></path>', 16),
    fermer: svg('<path d="M6 6l12 12M18 6L6 18"></path>', 18),
    lire: '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"></path></svg>',
    lireGrand: '<svg width="30" height="30" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"></path></svg>',
    lirePetit: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M8 5.5v13l11-6.5z" fill="currentColor"></path></svg>',
    pause: '<svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 5h3.5v14H7zM13.5 5H17v14h-3.5z" fill="currentColor"></path></svg>',
    crayon: svg('<path d="M4 20h4L19 9l-4-4L4 16z"></path><path d="M13.5 6.5l4 4"></path>', 18),
    haut: svg('<path d="M12 19V5M6 11l6-6 6 6"></path>', 18),
    bas: svg('<path d="M12 5v14M6 13l6 6 6-6"></path>', 18),
    page: svg('<path d="M14 3H7a1 1 0 0 0-1 1v16a1 1 0 0 0 1 1h10a1 1 0 0 0 1-1V7z"></path><path d="M14 3v4h4"></path><path d="M12 11v6M9 14h6"></path>', 18),
    fusion: svg('<path d="M5 6h14M5 10h14M5 14h14M5 18h9"></path>', 18),
    couper: svg('<circle cx="6" cy="6" r="2.5"></circle><circle cx="6" cy="18" r="2.5"></circle><path d="M8 7.5L20 18M8 16.5L20 6"></path>', 18),
    ciseau: svg('<circle cx="6" cy="6" r="2.5"></circle><circle cx="6" cy="18" r="2.5"></circle><path d="M8 7.5L20 18M8 16.5L20 6"></path>', 13, ' stroke-width="2"'),
    cochePetit: svg('<path d="M5 12.5l4.5 4.5L19 7.5"></path>', 14),
    plusPetit: svg('<path d="M12 5v14M5 12h14"></path>', 18),
    saut: svg('<path d="M6 3v5h12V3"></path><path d="M6 21v-5h12v5"></path><path d="M3 12h2M8 12h3M13 12h3M19 12h2"></path>', 18),
    corbeille: svg('<path d="M4 7h16"></path><path d="M10 11v6M14 11v6"></path><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"></path><path d="M9 7V4h6v3"></path>', 20),
    plus: '<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"></path></svg>',
    grand: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path>', 18),
    etoile: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.5 4.9 2.6 7 9.5 9.5-6.9 2.5-9 4.6-9.5 9.5-.5-4.9-2.6-7-9.5-9.5 6.9-2.5 9-4.6 9.5-9.5z" fill="currentColor"></path></svg>',
  };
  const ALIX = `<span class="fp-alix" role="img" aria-label="Créé par Alix" title="Créé par Alix">${I.etoile}</span>`;
  const BROUILLON_PUCE = '<span class="fp-brouillon">Brouillon</span>';

  /* ─── Le document : des blocs ─── */
  const FIXE = { titreFiche: 1, accroche: 1 };
  const TEXTE = { p: 1, titre: 1, puce: 1 };
  const NOMS = { titreFiche: "Titre de la fiche", det: "Tableau des détails", equip: "Équipements et prestations" };
  let NID = 0;
  const net = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
  // Le PDF tait l'accroche quand la description commence par elle (texteCourant, fiche/src/typst/commun.mjs du socle).
  const accrocheMuette = (d) => {
    const a = net((d.find((b) => b.k === "accroche") || {}).t);
    if (!a) return true;
    const p = serialiser(d).desc[0];
    return typeof p === "string" && p.startsWith(a.replace(/[.…]+$/, ""));
  };

  function docDeFiche(f) {
    const d = [{ id: ++NID, k: "titreFiche", t: f.titre || "" }, { id: ++NID, k: "accroche", t: f.accroche || "" }];
    let det = false, eq = false;
    for (const x of f.description || []) {
      if (typeof x === "string") d.push({ id: ++NID, k: "p", t: x });
      else if (!Array.isArray(x)) continue;
      else if (x[0] === "titre") d.push({ id: ++NID, k: "titre", t: String(x[1] ?? "") });
      else if (x[0] === "liste") [].concat(x[1] || []).forEach((t) => d.push({ id: ++NID, k: "puce", t: String(t) }));
      else if (x[0] === "saut") d.push({ id: ++NID, k: "saut" });
      else if (x[0] === "details") { det = true; d.push({ id: ++NID, k: "det" }); }
      else if (x[0] === "equipements") { eq = true; d.push({ id: ++NID, k: "equip" }); }
    }
    if (!det && (f.details || []).length) d.push({ id: ++NID, k: "det" });
    if (!eq && (f.equipements || []).length) d.push({ id: ++NID, k: "equip" });
    // Une nouvelle page qu'aucun bloc visible ne suit ouvre un paragraphe vide (celui de Cmd+Entrée en fin de texte) :
    // plier la rattache à lui, elle se voit et se retire.
    const s = d.findLastIndex((b) => b.k === "saut");
    if (s >= 0 && !d.slice(s + 1).some((b) => TEXTE[b.k] || (b.k === "det" && (f.details || []).length) || (b.k === "equip" && (f.equipements || []).length))) d.splice(s + 1, 0, { id: ++NID, k: "p", t: "" });
    return d;
  }
  // La description envoyée, et pour chacun de ses rangs le bloc qu'il vient de l'éditeur (une liste : un bloc par puce),
  // pour lire la carte des pages.
  function serialiser(doc) {
    const desc = [], ref = [];
    let liste = null;
    for (const b of doc) {
      if (FIXE[b.k]) continue;
      if (b.k === "puce") {
        const t = net(b.t);
        if (!t) continue;
        if (!liste) { liste = { items: [], ids: [] }; desc.push(["liste", liste.items]); ref.push(liste.ids); }
        liste.items.push(t); liste.ids.push(b.id);
        continue;
      }
      if ((b.k === "p" || b.k === "titre") && !net(b.t)) continue;
      liste = null;
      if (b.k === "p") desc.push(net(b.t));
      else if (b.k === "titre") desc.push(["titre", net(b.t)]);
      else if (b.k === "saut") desc.push(["saut"]);
      else if (b.k === "det") desc.push(["details"]);
      else if (b.k === "equip") desc.push(["equipements"]);
      else continue;
      ref.push(b.id);
    }
    // Les marques à leur place par défaut (après le texte, détails puis équipements) ne s'écrivent pas.
    const fin = (m) => Array.isArray(desc.at(-1)) && desc.at(-1)[0] === m && desc.at(-1).length === 1;
    let sansEq = !desc.some((x) => Array.isArray(x) && x[0] === "equipements");
    if (fin("equipements")) { desc.pop(); ref.pop(); sansEq = true; }
    if (sansEq && fin("details")) { desc.pop(); ref.pop(); }
    return { desc, ref };
  }
  const ficheDuDoc = (doc, ph, info) => ({
    titre: net((doc.find((b) => b.k === "titreFiche") || {}).t), accroche: net((doc.find((b) => b.k === "accroche") || {}).t),
    description: serialiser(doc).desc, details: info.details, equipements: info.equipements, photos: ph.liste.slice(),
  });
  const ficheDe = (ed) => ficheDuDoc(ed.doc, ed.ph, ed.info);
  const sigDe = (ed) => JSON.stringify(ficheDe(ed));
  const sigDeFiche = (f) => JSON.stringify(ficheDuDoc(docDeFiche(f), { liste: f.photos || [] }, { details: f.details || [], equipements: f.equipements || [] }));
  // Le texte qu'on écrit encore dans un bloc compte comme une modification (fermer l'onglet ne le perd pas).
  const ecritEncore = (ed) => ed.edite != null && !!ed.doc.find((b) => b.id === ed.edite) && net(ed.texte) !== net(ed.doc.find((b) => b.id === ed.edite).t);
  const docAvecTexte = (ed) => (ecritEncore(ed) ? ed.doc.map((b) => (b.id === ed.edite ? { ...b, t: net(ed.texte) } : b)) : ed.doc);
  // Une ligne du tableau en cours d'écriture (ordinateur) ou le tableau ouvert en plein écran (iPhone) qui diffère.
  const nets = (r) => [net(r[0]), net(r[1])];
  function ligneEncore(ed) {
    const e = ed.ligneEd, el = e && ileEl(e.id), c = el ? el.querySelectorAll(".fp-tr-champ") : [], r = e && ed.info.details[e.i];
    if (e && r && c.length === 2 && JSON.stringify([net(c[0].value), net(c[1].value)]) !== JSON.stringify(nets(r))) return true;
    const t = ed.tableauTel;
    return !!t && JSON.stringify(t.rows.map(nets)) !== JSON.stringify(ed.info.details.map(nets));
  }
  const modifie = (ed) => !!ed && !ed.chargement && !ed.vide && (ed.force || ecritEncore(ed) || ligneEncore(ed) || sigDe(ed) !== ed.baseSig);

  /* ─── Les photos de l'annonce ─── */
  const urlPhoto = (id) => "/gestion/images/" + encodeURIComponent(id);
  const photosAnnonce = (slug, repli) => { const b = bienDe(slug); return b ? b.photos.map((p) => urlPhoto(p.id)) : (repli || []).slice(); };

  /* ─── Le brouillon local : ce qui est modifié et pas enregistré ─── */
  // Rangé comme ceux de brouillons.js (« fsp-brouillon:<courtier>:… », avec sa date) : BROUILLON.purger() efface ceux de
  // plus de 24 heures ou d'un autre compte, et la déconnexion les efface avec les autres.
  const DUREE_LOCALE = 24 * 3600 * 1000;
  const cleLocale = (ed) => `fsp-brouillon:${(typeof MOI !== "undefined" && MOI.courtier) || ""}:fiche:${ed.slug}:${ed.langue}`;
  function garderLocal(ed) {
    try {
      if (modifie(ed) && !ed.vide) localStorage.setItem(cleLocale(ed), JSON.stringify({ t: Date.now(), base: ed.srvSig, fiche: ficheDuDoc(docAvecTexte(ed), ed.ph, ed.info), retirees: ed.ph.retirees }));
      else localStorage.removeItem(cleLocale(ed));
    } catch (e) {}
  }
  const lireLocal = (ed) => {
    try {
      const b = JSON.parse(localStorage.getItem(cleLocale(ed)) || "null");
      if (b && !(Date.now() - b.t < DUREE_LOCALE)) { localStorage.removeItem(cleLocale(ed)); return null; }
      return b;
    } catch (e) { return null; }
  };
  const effacerLocal = (ed) => { try { localStorage.removeItem(cleLocale(ed)); } catch (e) {} };

  /* ─── La mise en page ─── */
  const H_PAGE = 626;
  function hauteur(b, ed) {
    const n = (b.id === ed.edite ? ed.texte : b.t || "").length;
    if (b.k === "p") return 13 * Math.max(1, Math.ceil(n / 104)) + 9;
    if (b.k === "accroche") return 15 * Math.max(1, Math.ceil(n / 90)) + 12;
    if (b.k === "titre") return 17 * Math.max(1, Math.ceil(n / 62)) + 19;
    if (b.k === "puce") return 13 * Math.max(1, Math.ceil(n / 98)) + 6;
    if (b.k === "det") return 8 + ed.info.details.length * 22;
    if (b.k === "equip") return 36 + Math.ceil(ed.info.equipements.length / 3) * 22;
    if (b.k === "contact") return 90;
    return 0;
  }
  const avecContact = (ed) => ed.version === "marque" && !!ed.info.contact;
  const montre = (b, ed) => (b.k === "p" || b.k === "titre" || b.k === "puce" ? !!net(b.t) || b.id === ed.edite : b.k === "det" ? ed.info.details.length > 0 : b.k === "equip" ? ed.info.equipements.length > 0 : true);
  // La coupe approchée : un bloc qui ne tient plus passe à la page suivante ; une nouvelle page ouvre une page.
  function approchee(ed) {
    const muette = accrocheMuette(ed.doc), liste = avecContact(ed) ? [...ed.doc, { id: -1, k: "contact" }] : ed.doc;
    const pages = [{ blocs: [], saut: null }];
    let h = 0;
    for (const b of liste) {
      if (b.k === "titreFiche" || (b.k === "accroche" && muette)) continue;
      if (b.k === "saut") { if (pages.at(-1).blocs.length) { pages.push({ blocs: [], saut: b.id }); h = 0; } continue; }
      if (!montre(b, ed)) continue;
      const x = hauteur(b, ed);
      if (h + x > H_PAGE && pages.at(-1).blocs.length) { pages.push({ blocs: [], saut: null }); h = 0; }
      pages.at(-1).blocs.push({ id: b.id });
      h += x;
    }
    if (pages.length > 1 && !pages.at(-1).blocs.length) pages.pop();
    const photos = [];
    for (let i = 1; i < ed.ph.liste.length; i += 2) photos.push([i, i + 1].filter((k) => k < ed.ph.liste.length));
    return { texte: pages, photos };
  }
  // La coupe du vrai PDF : la carte des pages (fiche/src/typst/pdf.mjs du socle, carteDesPages), lue avec les blocs.
  function depuisCarte(ed, c) {
    const docIds = new Set(ed.doc.map((b) => b.id));
    const det = (ed.doc.find((b) => b.k === "det") || {}).id, equip = (ed.doc.find((b) => b.k === "equip") || {}).id;
    const acc = (ed.doc.find((b) => b.k === "accroche") || {}).id;
    const texte = [], photos = [];
    for (const p of c.carte) {
      if (p.genre === "photos") { photos.push(p.blocs.filter((x) => x.genre === "photo").map((x) => x.indice)); continue; }
      if (p.genre !== "texte") continue;
      const pg = { blocs: [], saut: null };
      const ajouter = (e) => { if (e.id === -1 || docIds.has(e.id)) pg.blocs.push(e); };
      for (const x of p.blocs) {
        const der = pg.blocs.at(-1);
        if (x.genre === "saut") { if (!pg.blocs.length) pg.saut = c.ref[x.indice]; }
        else if (x.genre === "accroche") ajouter({ id: acc });
        else if (x.genre === "description") {
          const r = c.ref[x.indice], id = Array.isArray(r) ? r[x.element ?? 0] : r;
          if (id != null) ajouter({ id, suite: !!x.suite, h: x.hauteur ?? null });
        } else if (x.genre === "detail") { if (der && der.id === det && !der.suite) der.rows.push(x.indice); else ajouter({ id: det, rows: [x.indice] }); }
        else if (x.genre === "equipements") ajouter({ id: equip, items: [], titreEq: true });
        else if (x.genre === "equipement") { if (der && der.id === equip) der.items.push(x.indice); else ajouter({ id: equip, items: [x.indice] }); }
        else if (x.genre === "contact") ajouter({ id: -1 });
      }
      texte.push(pg);
    }
    return { texte: texte.length ? texte : [{ blocs: [], saut: null }], photos };
  }
  // La carte vaut pour le document tel qu'il est (même clé) : ses rangs se relisent sur les blocs d'aujourd'hui.
  const cleCompo = (ed) => ed.langue + "|" + ed.version + "|" + sigDe(ed);

  /* ─── La composition : POST …/fiche/apercu, une seconde après le dernier geste ─── */
  const CARTES = new Map();
  function composer(immediat) {
    const ed = FP.ed;
    if (!ed || ed.chargement || ed.vide || ed.erreurLecture) return;
    const cle = cleCompo(ed);
    if (ed.compo && ed.compo.cle === cle && !ed.erreurCompo) { ed.statut = ""; return; }
    const deja = CARTES.get(cle);
    if (deja) { ed.compo = deja; ed.statut = ""; ed.erreurCompo = ""; return; }
    ed.statut = "attente";
    clearTimeout(ed.tCompo);
    ed.tCompo = setTimeout(() => {
      if (FP.ed !== ed || cleCompo(ed) !== cle) return;
      const fiche = ficheDe(ed), { ref } = serialiser(ed.doc), langue = ed.langue, version = ed.version;
      API.apercuFiche(ed.slug, langue, version, fiche).then((r) => {
        const c = { cle, carte: r.carte, ref, pages: r.pages };
        CARTES.set(cle, c);
        // Le cache garde les 20 dernières cartes.
        if (CARTES.size > 20) CARTES.delete(CARTES.keys().next().value);
        if (FP.ed !== ed || cleCompo(ed) !== cle) return;
        ed.compo = c; ed.statut = ""; ed.erreurCompo = "";
        majPages();
      }).catch((e) => {
        if (FP.ed !== ed || cleCompo(ed) !== cle) return;
        ed.statut = ""; ed.erreurCompo = e.message;
        dessiner();
      });
    }, immediat ? 0 : 1000);
  }

  /* ─── La liste des fiches ─── */
  function chargerListe(force) {
    if (FP.charge || (FP.liste && !force)) return;
    FP.charge = true;
    API.fiches().then((r) => { FP.liste = r.fiches || []; FP.erreur = ""; }).catch((e) => { FP.erreur = e.message; })
      .finally(() => { FP.charge = false; if (S.vue === "fiches" && !FP.ed) dessiner(); });
  }
  const trouvees = () => {
    const q = plat(FP.q).trim();
    return (FP.liste || []).filter((f) => !q || plat([f.titre, f.localite, f.reference].join(" ")).includes(q));
  };
  const ligneFiche = (f) => `<div class="fp-lb-ligne"><button type="button" class="fp-lb" data-a="fp-ouvrir" data-v="${esc(f.slug)}"><span class="fp-lb-vign"><span class="fp-lb-photo">${photo(f.vignette)}</span>${f.alix ? ALIX : ""}</span><span class="fp-lb-texte"><span class="fp-lb-t">${esc(f.titre)}</span><span class="fp-lb-s">${f.localite ? `<span>${esc(f.localite)}</span>` : ""}${f.reference ? `<span>${esc(f.reference)}</span>` : ""}${f.brouillon ? BROUILLON_PUCE : ""}</span></span></button><button type="button" class="fp-lb-suppr" data-a="fp-supprimer" data-v="${esc(f.slug)}" aria-label="Supprimer la fiche" title="Supprimer la fiche">${I.corbeille}</button></div>`;
  function lignesListe() {
    if (FP.erreur && !FP.liste) return `<div class="fp-erreur" role="alert"><span>${esc(FP.erreur)}</span><button type="button" class="btn" data-a="fp-relire-liste">Réessayer</button></div>`;
    if (!FP.liste) return "";
    const l = trouvees();
    return l.length ? l.map(ligneFiche).join("") : '<p class="fp-vide">Aucun bien</p>';
  }
  const vueListe = () => `<div class="fp-ecran"><div class="fp-liste"><h1 class="titre-page">Fiches PDF</h1>
    <div class="fp-liste-l"><input class="fp-q" id="fp-q" type="search" placeholder="Chercher un bien" aria-label="Chercher un bien" value="${esc(FP.q)}" autocomplete="off"><button type="button" class="fp-nouveau" data-a="fp-nouvelle" aria-label="Nouvelle fiche" title="Nouvelle fiche">${I.plus}</button></div>
    <div class="fp-lignes" id="fp-lignes">${lignesListe()}</div></div></div>`;

  /* ─── Ouvrir une fiche ─── */
  function ouvrir(slug, langue) {
    const f = (FP.liste || []).find((x) => x.slug === slug);
    const ed = FP.ed = {
      slug, langue: langue || "fr", version: "marque", chargement: true, doc: [], ph: { liste: [], retirees: [] }, info: { details: [], equipements: [] },
      past: [], fut: [], edite: null, texte: "", panneau: "ajouter", statut: "", compo: null, erreurCompo: "", ile: null, fmt: null, pag: null,
      reserve: { details: [], equipements: [] }, pdf: null, phSel: null, phEnvoi: false, plein: "", edTel: false, titreListe: f ? f.titre : "", force: false,
    };
    dessiner();
    lire(ed);
  }
  function lire(ed) {
    ed.chargement = true; ed.erreurLecture = "";
    API.fiche(ed.slug, ed.langue).then((r) => {
      if (FP.ed !== ed) return;
      poser(ed, r);
      const local = lireLocal(ed);
      if (local && local.base === ed.srvSig) restaurer(ed, local);
      else if (local) { dessiner(); return fenetreConflit(ed, { fiche: local.fiche, sha: ed.sha, local: true, srv: r }); }
      composer(true);
      dessiner();
    }).catch((e) => { if (FP.ed !== ed) return; ed.chargement = false; ed.erreurLecture = e.message; dessiner(); });
  }
  function poser(ed, r) {
    const f = r.fiche || {};
    ed.chargement = false; ed.erreurLecture = "";
    ed.ligne = null; ed.ligneEd = null; ed.tableauTel = null;
    ed.sha = r.sha; ed.enregistree = !!r.enregistree; ed.alix = !!r.alix; ed.vide = !!r.vide; ed.langueTexte = r.langueTexte || null;
    // « Brouillon » suit le champ de la liste (GET /fiches) : une fiche née de Nouvelle fiche, jamais enregistrée. Sans
    // ligne dans la liste, la même règle depuis la fiche lue.
    if ("brouillon" in r) ed.brouillon = !!r.brouillon;
    else if (ed.brouillon == null) { const l = (FP.liste || []).find((x) => x.slug === ed.slug); ed.brouillon = l ? !!l.brouillon : !!r.langueTexte && !r.enregistree; }
    ed.info = { adresse: f.adresse || "", prix: f.prix || "", chiffres: f.chiffres || [], contact: f.contact || null, details: f.details || [], equipements: f.equipements || [], confidentiel: f.confidentiel || null };
    ed.doc = docDeFiche(f);
    const liste = (f.photos || []).slice();
    ed.ph = { liste, retirees: photosAnnonce(ed.slug, liste).filter((p) => !liste.includes(p)) };
    ed.srvSig = sigDeFiche(f); ed.baseSig = sigDe(ed); ed.force = false;
    Object.assign(ed, { past: [], fut: [], edite: null, texte: "", phSel: null, ile: null, fmt: null, pag: null, edTel: false });
    if (W.ed === ed) Object.assign(W, { dirty: false, histAvant: null, caretVoulu: null, selVoulue: null, memo: null, ileGardee: null, selIles: [] });
    reserver(ed, f);
  }
  // Ce qu'Ajouter remet quand une rubrique a été retirée : le tableau et les équipements de la fiche, sinon ceux du site.
  function reserver(ed, f) {
    ed.reserve = { details: (f.details || []).slice(), equipements: (f.equipements || []).slice() };
    if (ed.reserve.details.length && ed.reserve.equipements.length) return;
    API.fiche(ed.slug, ed.langue, "site").then((r) => {
      const s = r.fiche || {};
      if (FP.ed !== ed) return;
      if (!ed.reserve.details.length) ed.reserve.details = s.details || [];
      if (!ed.reserve.equipements.length) ed.reserve.equipements = s.equipements || [];
      majAjouter();
    }).catch(() => {});
  }
  function restaurer(ed, local) {
    const f = local.fiche;
    if (Array.isArray(f.details)) ed.info.details = f.details;
    if (Array.isArray(f.equipements)) ed.info.equipements = f.equipements;
    ed.doc = docDeFiche({ ...f, details: ed.info.details, equipements: ed.info.equipements });
    const toutes = photosAnnonce(ed.slug, f.photos);
    ed.ph = { liste: f.photos.filter((p) => toutes.includes(p)), retirees: toutes.filter((p) => !f.photos.includes(p)) };
    if (!ed.ph.liste.length) ed.ph = { liste: toutes.slice(0, 1), retirees: toutes.slice(1) };
  }

  /* ─── Annuler, rétablir : un pas par geste ; une suite de frappes n'en fait qu'un ─── */
  const bloc = (id) => (FP.ed.doc.find((b) => b.id === id) || null);
  const instant = (ed) => ({ doc: clone(ed.doc), ph: clone(ed.ph), info: { details: clone(ed.info.details), equipements: clone(ed.info.equipements) } });
  function pas(ed) { ed.past = [...ed.past, instant(ed)].slice(-80); ed.fut = []; }
  function apres(ed, texte) {
    garderLocal(ed);
    composer();
    dessiner();
    if (texte && tel()) toast(texte, { libelle: "Annuler", faire: annuler });
  }
  // Une photo envoyée reste dans l'annonce : revenir en arrière la range parmi les retirées de la fiche.
  function phNorme(ed, ph) {
    const n = clone(ph), toutes = photosAnnonce(ed.slug, [...ph.liste, ...ph.retirees]);
    toutes.forEach((p) => { if (!n.liste.includes(p) && !n.retirees.includes(p)) n.retirees.unshift(p); });
    return n;
  }
  // Le curseur revient là où le texte a changé (premiereDiff).
  function revenir(ed, e) {
    W.dirty = false; clearTimeout(W.tPause);
    W.histAvant = plier(ed);
    ed.doc = e.doc; ed.ph = phNorme(ed, e.ph);
    if (e.info) Object.assign(ed.info, { details: e.info.details, equipements: e.info.equipements });
    ed.edite = null; ed.ile = null; ed.ligne = null; ed.ligneEd = null; ed.tableauTel = null; W.ileGardee = null;
    apres(ed);
  }
  function annuler() {
    const ed = FP.ed;
    if (!ed || !ed.past.length) return;
    const e = ed.past.at(-1);
    ed.fut = [instant(ed), ...ed.fut]; ed.past = ed.past.slice(0, -1);
    revenir(ed, e);
  }
  function retablir() {
    const ed = FP.ed;
    if (!ed || !ed.fut.length) return;
    const e = ed.fut[0];
    ed.past = [...ed.past, instant(ed)]; ed.fut = ed.fut.slice(1);
    revenir(ed, e);
  }

  /* ─── Le titre de la couverture : un champ à sa place (ordinateur), plein écran (iPhone) ─── */
  function ouvrirTexte(id, curseur) {
    const ed = FP.ed, b = bloc(id);
    if (!b || b.k !== "titreFiche") return;
    Object.assign(ed, { edite: id, texte: b.t || "", curseur: curseur ?? null, ile: null });
    dessiner();
  }
  // Le titre écrit entre dans le document ; un titre vide ne s'enregistre pas.
  function validerTexte(redessiner = true) {
    const ed = FP.ed;
    if (!ed || ed.edite == null) return;
    const id = ed.edite, t = net(ed.texte), b = bloc(id);
    ed.edite = null; ed.texte = "";
    if (b && t && t !== b.t) { pas(ed); b.t = t; if (tel()) toast("Texte modifié.", { libelle: "Annuler", faire: annuler }); }
    garderLocal(ed);
    composer();
    if (redessiner) dessiner();
  }
  function annulerTexte() {
    const ed = FP.ed;
    if (!ed || ed.edite == null) return;
    ed.edite = null; ed.texte = "";
    clearTimeout(ed.tLocal);
    garderLocal(ed);
    composer();
    dessiner();
  }

  /* ─── Le document plié : ce que montre le texte continu ───
     De la page 2 au contact, le document se lit comme une suite de paragraphes ({id, k, t}) et de rubriques ({id, k}),
     det et equip. L'accroche ouvre la suite quand le PDF la montre (accrocheMuette). Une nouvelle page n'y est plus un
     bloc : elle devient le drapeau `saut` du bloc qu'elle ouvre (l'id de son bloc, ou true pour une neuve). Une rubrique
     sans contenu n'y paraît pas et garde sa place. deplier fait le chemin inverse. */
  const TX = { p: 1, titre: 1, puce: 1, accroche: 1 };
  const ILE = { det: 1, equip: 1 };
  const aDuContenu = (b, ed) => (b.k === "det" ? ed.info.details.length > 0 : b.k === "equip" ? ed.info.equipements.length > 0 : false);
  function plier(ed) {
    const muette = accrocheMuette(ed.doc), out = [];
    let saut = null;
    for (const b of ed.doc) {
      if (b.k === "titreFiche") continue;
      // Une accroche montrée qui devient vide reste dans la zone jusqu'à la fermeture de la fiche.
      if (b.k === "accroche") { if (!muette || (ed.accMontree === b.id && !net(b.t))) { ed.accMontree = b.id; out.push({ id: b.id, k: "accroche", t: b.t || "", saut: null }); } continue; }
      if (b.k === "saut") { saut = b.id; continue; }
      if (TX[b.k]) { out.push({ id: b.id, k: b.k, t: b.t || "", saut }); saut = null; }
      else if (ILE[b.k] && aDuContenu(b, ed)) { out.push({ id: b.id, k: b.k, saut }); saut = null; }
    }
    return out;
  }
  function deplier(ed, vue) {
    const ancien = ed.doc, tf = ancien.find((b) => b.k === "titreFiche"), acc = ancien.find((b) => b.k === "accroche");
    const out = [tf || { id: ++NID, k: "titreFiche", t: "" }];
    // L'accroche le reste quand seuls des paragraphes vides la précèdent (Entrée en tête de l'accroche) ; ils gardent
    // leur place avant elle.
    const ia = vue.findIndex((x) => x.k !== "p" || x.t), enTete = !!vue[ia] && vue[ia].k === "accroche";
    let accroche;
    if (enTete) accroche = { id: vue[ia].id, k: "accroche", t: vue[ia].t };
    else if (acc && !vue.some((x) => x.id === acc.id)) accroche = { ...acc };
    else accroche = { id: ++NID, k: "accroche", t: "" };
    if (!enTete) out.push(accroche);
    const ids = new Set(ancien.map((b) => b.id));
    const sauts = new Set();
    vue.forEach((x, i) => {
      if (i === ia && enTete) { out.push(accroche); return; }
      if (x.saut) { const id = typeof x.saut === "number" && !sauts.has(x.saut) && (ids.has(x.saut) || x.saut <= NID) ? x.saut : ++NID; sauts.add(id); out.push({ id, k: "saut" }); }
      if (TX[x.k]) out.push({ id: x.id, k: x.k === "accroche" ? "p" : x.k, t: x.t });
      else out.push({ id: x.id, k: x.k });
    });
    // Les rubriques sans contenu restent où elles étaient, sauf si la même rubrique est revenue.
    ancien.forEach((b, i) => {
      if (!ILE[b.k] || aDuContenu(b, ed) || out.some((x) => x.k === b.k)) return;
      let j = i - 1;
      while (j >= 0 && !out.some((x) => x.id === ancien[j].id)) j--;
      const k = j < 0 ? -1 : out.findIndex((x) => x.id === ancien[j].id);
      out.splice(k < 0 ? out.length : k + 1, 0, { id: b.id, k: b.k });
    });
    // L'accroche que le PDF taisait ne paraît pas parce que le premier paragraphe a changé : elle part.
    if (acc && !enTete && accroche.id === acc.id && accroche.t && accrocheMuette(ancien) && !accrocheMuette(out)) accroche.t = "";
    return out;
  }

  /* ─── Les photos de la fiche ─── */
  function photosGeste(f, texte) {
    const ed = FP.ed, avant = JSON.stringify(ed.ph), ph = clone(ed.ph);
    f(ph);
    if (JSON.stringify(ph) === avant) return;
    pas(ed);
    ed.ph = ph;
    garderLocal(ed); composer(); dessiner();
    if (texte) toast(texte, tel() ? { libelle: "Annuler", faire: annuler } : undefined);
  }
  const phBouger = (src, sens) => photosGeste((ph) => { const i = ph.liste.indexOf(src), j = i + sens; if (i < 0 || j < 0 || j >= ph.liste.length) return; ph.liste.splice(i, 1); ph.liste.splice(j, 0, src); }, sens < 0 && ph0Devient(src, sens) ? "Nouvelle couverture." : null);
  const ph0Devient = (src, sens) => FP.ed.ph.liste.indexOf(src) + sens === 0;
  const phCouverture = (src) => photosGeste((ph) => { ph.liste = [src, ...ph.liste.filter((x) => x !== src)]; }, "Nouvelle couverture.");
  function phRetirer(src) {
    const ed = FP.ed;
    if (ed.ph.liste.length <= 1) { toast("La fiche garde au moins une photo, pour la couverture."); return false; }
    ed.phSel = null;
    photosGeste((ph) => { ph.liste = ph.liste.filter((x) => x !== src); ph.retirees = [src, ...ph.retirees]; }, "Photo retirée de la fiche.");
    return true;
  }
  const phRemettre = (src) => photosGeste((ph) => { ph.retirees = ph.retirees.filter((x) => x !== src); ph.liste = [...ph.liste, src]; }, "Photo remise à la fin.");
  // Ajouter une photo : elle part dans l'annonce (POST …/photos), puis entre dans la fiche, à la fin.
  function phAjouter(fichier) {
    const ed = FP.ed;
    if (!ed || ed.phEnvoi || !fichier) return;
    const avant = new Set(photosAnnonce(ed.slug, []));
    ed.phEnvoi = true; dessiner();
    toast("Envoi de la photo…");
    API.ajouterPhotos(ed.slug, [fichier]).then((r) => {
      if (r && r.annonce) remplacerBien(r.annonce);
      if (FP.ed !== ed) return;
      const neuves = photosAnnonce(ed.slug, []).filter((p) => !avant.has(p));
      ed.phEnvoi = false;
      if (!neuves.length) { dessiner(); return; }
      // La fiche enregistrée la reçoit aussi (gestion/fiche.mjs, ficheLue) : elle n'est pas une modification.
      const base = JSON.parse(ed.baseSig); base.photos.push(...neuves); ed.baseSig = JSON.stringify(base);
      const srv = JSON.parse(ed.srvSig); srv.photos.push(...neuves); ed.srvSig = JSON.stringify(srv);
      ed.ph.liste.push(...neuves);
      ed.past.forEach((e) => e.ph.liste.push(...neuves));
      ed.phSel = neuves[0];
      garderLocal(ed); composer(); dessiner();
      toast("Photo ajoutée à l’annonce et à la fiche.");
    }).catch(() => { ed.phEnvoi = false; if (FP.ed === ed) dessiner(); toast("La photo n’a pas pu être envoyée. Réessayez."); });
  }
  let entreePhoto = null;
  function choisirPhoto() {
    if (!entreePhoto) {
      entreePhoto = document.createElement("input");
      entreePhoto.type = "file"; entreePhoto.accept = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"; entreePhoto.hidden = true;
      entreePhoto.addEventListener("change", () => { const f = entreePhoto.files[0]; entreePhoto.value = ""; phAjouter(f); });
      document.body.append(entreePhoto);
    }
    entreePhoto.click();
  }

  /* ─── Enregistrer, relire, le conflit ─── */
  function enregistrer(suite) {
    const ed = FP.ed;
    if (!ed || ed.enr || ed.chargement || ed.vide) return;
    if (ed.edite != null) validerTexte(false);
    if (ed.ligneEd) validerLigne(false);
    if (ed.enregistree && !modifie(ed)) { if (suite) suite(); return; }
    ed.enr = true; dessiner();
    const fiche = ficheDe(ed), sig = JSON.stringify(fiche);
    const fin = () => { ed.enr = false; if (FP.ed === ed) dessiner(); };
    const reussi = (r) => {
      ed.sha = r.sha; ed.enregistree = true; ed.force = false;
      if (r.fiche) ed.srvSig = sigDeFiche(r.fiche);
      ed.baseSig = sig; ed.past = []; ed.fut = [];
      if (typeof r.alix === "boolean") ed.alix = r.alix;
      effacerLocal(ed);
      const l = (FP.liste || []).find((x) => x.slug === ed.slug);
      ed.brouillon = false;
      if (l) { l.brouillon = false; if (ed.langue === (ed.langueTexte || "fr")) { l.titre = fiche.titre || l.titre; l.vignette = fiche.photos[0] || l.vignette; } }
      fin();
      toast("Enregistré.");
      if (suite) suite();
    };
    const envoyer = (sha, essai) => API.enregistrerFiche(ed.slug, ed.langue, sha, fiche).then(reussi).catch((e) => {
      if (e.statut !== 409 || essai) { fin(); toast(e.message); return; }
      // Le verrou a changé : si la fiche, elle, n'a pas changé, l'enregistrement repart avec le nouveau.
      API.fiche(ed.slug, ed.langue).then((r2) => {
        if (sigDeFiche(r2.fiche) === ed.srvSig) return envoyer(r2.sha, true);
        fin();
        fenetreConflit(ed, { srv: r2, suite });
      }).catch((x) => { fin(); toast(x.message); });
    });
    envoyer(ed.sha, false);
  }
  // La fiche a changé entre-temps : Alix (ou Greg ailleurs) l'a enregistrée. Prendre la nouvelle, ou garder la sienne.
  function fenetreConflit(ed, c) {
    FP.conflit = { ed, ...c };
    const srvDoc = docDeFiche(c.srv.fiche), mien = c.local ? docDeFiche({ ...c.fiche }) : ed.doc;
    const intertitres = srvDoc.filter((b) => b.k === "titre").length - mien.filter((b) => b.k === "titre").length;
    const memesMots = (d) => d.filter((b) => TEXTE[b.k] || FIXE[b.k]).map((b) => net(b.t)).join(" ");
    const sous = intertitres > 0 && memesMots(srvDoc) === memesMots(mien) ? `Alix a posé ${pluriel(intertitres, "intertitre", "intertitres")}.` : "";
    fenetre({ titre: "La fiche a changé entre-temps.", sous, large: true, cls: "fp-fen",
      pied: `<button type="button" class="btn btn-blanc gauche" data-a="fp-conflit-prendre">Prendre la nouvelle fiche</button><button type="button" class="btn" data-a="fp-conflit-garder">Garder mes changements</button>` });
  }
  // Toutes les 30 secondes, et au retour sur l'onglet : une fiche que Greg n'a pas touchée suit ce qui a été enregistré.
  function relire() {
    const ed = FP.ed;
    if (!ed || ed.chargement || ed.enr || ed.erreurLecture || document.hidden || S.vue !== "fiches" || !$("#voile").hidden) return;
    API.fiche(ed.slug, ed.langue).then((r) => {
      if (FP.ed !== ed) return;
      // Le verrou suit seulement une fiche identique ; une fiche changée garde l'ancien verrou tant qu'elle n'est pas
      // posée : Enregistrer reçoit alors 409 et ouvre la fenêtre de conflit, sans écrire par-dessus.
      if (sigDeFiche(r.fiche) === ed.srvSig) { ed.sha = r.sha; return; }
      if (modifie(ed) || ed.edite != null || ed.ligneEd || ed.tableauTel) return;
      const panneau = ed.panneau;
      poser(ed, r);
      ed.panneau = panneau;
      composer(); dessiner();
      toast("La fiche a été modifiée.");
    }).catch(() => {});
  }
  setInterval(relire, 30000);
  document.addEventListener("visibilitychange", () => { if (!document.hidden) relire(); });

  /* ─── Quitter l'éditeur, changer de langue : ce qui n'est pas enregistré ─── */
  function avantDeQuitter(suite) {
    const ed = FP.ed;
    if (ed && ed.edite != null) validerTexte(false);
    if (ed && ed.ligneEd) validerLigne(false);
    if (!ed || !modifie(ed)) return suite();
    FP.suite = suite;
    fenetre({ titre: "Enregistrer les modifications ?", large: true, cls: "fp-fen",
      pied: `<button type="button" class="btn btn-blanc gauche" data-a="fp-abandonner">Abandonner</button><button type="button" class="btn btn-blanc" data-a="annuler-fen">Continuer la saisie</button><button type="button" class="btn" data-a="fp-enregistrer-suivre">Enregistrer</button>` });
  }
  function fermerEditeur() {
    const ed = FP.ed;
    if (ed) clearTimeout(ed.tCompo);
    FP.ed = null; FP.vis = null;
    lacherCouche();
    chargerListe(true);
    dessiner();
  }
  function changerLangue(l) {
    const ed = FP.ed;
    if (!ed || l === ed.langue) return;
    avantDeQuitter(() => {
      clearTimeout(ed.tCompo);
      Object.assign(ed, { langue: l, chargement: true, compo: null, erreurCompo: "", statut: "", pdf: null, traduction: false, past: [], fut: [], edite: null, texte: "", ile: null, ligne: null, ligneEd: null, tableauTel: null, pag: null });
      dessiner();
      lire(ed);
    });
  }

  /* ─── Le texte continu : de la page 2 au contact, une seule zone qu'on écrit comme dans Word ───
     D'après la maquette Word validée le 17.12.2026 (texte_continu.js), sans le gras. La zone (#fp-hote), les rubriques
     posées sur le texte (.fp-ile) et le contact vivent dans une couche (#fp-couche) qui reste d'un dessin à l'autre : le
     curseur, la correction et la saisie en cours tiennent. Ce qu'on tape passe dans le document à chaque frappe ; les
     gestes qui touchent plusieurs paragraphes (Entrée, effacer, coller) passent par le document puis repeignent la zone. */
  const W = { ed: null, couche: null, hote: null, dirty: false, tPause: 0, caretVoulu: null, selVoulue: null, histAvant: null, memo: null, compose: false, pp: null, ileGardee: null, ileRetour: null, nbRetires: 0, selIles: [] };
  const visibles = () => plier(FP.ed);
  const sigVue = (v) => JSON.stringify(v.map((b) => (TX[b.k] ? [b.id, b.k, b.t, !!b.saut] : [b.id, b.k, !!b.saut])));
  const ileEl = (id) => (W.couche ? W.couche.querySelector(`.fp-ile[data-ile="${id}"]`) : null);
  const normer = (t) => (t || "").replace(/\r\n?/g, "\n").replace(/ /g, " ").trim();
  const html0 = (t) => (t ? t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;") : "<br>");

  function creerCouche(ed) {
    const co = document.createElement("div");
    co.className = "fp-couche"; co.id = "fp-couche";
    co.innerHTML = '<div class="fp-hote" id="fp-hote" contenteditable="true" role="textbox" aria-multiline="true" aria-label="Texte de la fiche" spellcheck="true"></div><div class="fp-contact" id="fp-contact" hidden></div><div class="fp-insert" id="fp-insert"></div>';
    const h = co.firstChild;
    h.addEventListener("beforeinput", avantSaisie);
    h.addEventListener("input", surSaisie);
    h.addEventListener("keydown", toucheHote);
    h.addEventListener("paste", surColler);
    h.addEventListener("copy", surCopier);
    h.addEventListener("cut", surCopier);
    h.addEventListener("compositionstart", () => { W.compose = true; });
    h.addEventListener("compositionend", () => { W.compose = false; surSaisie({ inputType: "insertCompositionText" }); });
    h.addEventListener("dragstart", (e) => e.preventDefault());
    h.addEventListener("drop", (e) => e.preventDefault());
    Object.assign(W, { ed, couche: co, hote: h, dirty: false, caretVoulu: null, selVoulue: null, histAvant: null, memo: null, compose: false, pp: null, ileGardee: null, ileRetour: null, selIles: [] });
  }
  // La couche prend la place que le dessin lui garde (#fp-couche-place).
  function monterCouche() {
    const ed = FP.ed, place = document.getElementById("fp-couche-place");
    if (!ed || !place) return false;
    if (W.ed !== ed || !W.couche) creerCouche(ed);
    place.replaceWith(W.couche);
    return true;
  }

  /* La zone suit le document : un paragraphe par bloc, une place vide (contenteditable=false) par rubrique. */
  function peindre(h, vue) {
    h.replaceChildren(...vue.map((b, i) => {
      const el = document.createElement("div"), nx = vue[i + 1];
      el.dataset.bid = b.id; el.dataset.k = b.k;
      if (b.saut) el.dataset.saut = "1";
      if (TX[b.k]) {
        el.className = "fp-x fp-x-" + (b.k === "accroche" ? "p" : b.k) + (b.k === "puce" && !(nx && nx.k === "puce") ? " fp-fin" : "");
        el.append(b.t ? document.createTextNode(b.t) : document.createElement("br"));
      } else {
        el.className = "fp-ile-ph";
        el.contentEditable = "false";
        const ile = ileEl(b.id);
        el.style.height = (ile && ile.offsetHeight ? ile.offsetHeight : 40) + "px";
      }
      return el;
    }));
  }
  const texteDe = (el) => {
    let t = "";
    const visite = (n) => { if (n.nodeType === 3) t += n.data; else if (n.nodeType === 1 && n.tagName !== "BR") n.childNodes.forEach(visite); };
    el.childNodes.forEach(visite);
    return t.replace(/ /g, " ").replace(/[\r\n]+/g, " ");
  };
  // Ce que la zone montre, relu en blocs ; repeindre quand le navigateur y a mis autre chose que du texte.
  function lireTout(h) {
    const vis = visibles(), par = new Map(vis.map((b) => [b.id, b])), out = [], vus = new Set();
    let repeindre = false;
    const neuf = (k, t) => ({ id: ++NID, k, t, saut: null });
    h.childNodes.forEach((n) => {
      if (n.nodeType === 3) { if (n.data.trim()) out.push(neuf("p", n.data.replace(/ /g, " "))); repeindre = true; return; }
      if (n.nodeType !== 1) { repeindre = true; return; }
      const id = +n.dataset.bid, b = par.get(id);
      if (!b || vus.has(id)) {
        const t = texteDe(n);
        if (t) out.push(neuf(TX[n.dataset.k] ? n.dataset.k : "p", t));
        repeindre = true; return;
      }
      vus.add(id);
      if (!TX[b.k]) { out.push(b); return; }
      const t = texteDe(n);
      out.push({ ...b, t });
      if (n.innerHTML !== html0(t)) repeindre = true;
    });
    if (!out.some((b) => TX[b.k])) { out.unshift(neuf("p", "")); repeindre = true; }
    return { vue: out, repeindre };
  }

  /* Le curseur : un bloc et une position dans son texte ({id, o}) ; une rubrique compte pour un caractère. */
  const longueur = (el) => (el.contentEditable === "false" ? 1 : (el.textContent || "").length);
  function posDe(node, off) {
    const h = W.hote;
    if (!h || !node || !h.contains(node)) return null;
    if (node === h) {
      let c = h.childNodes[off];
      while (c && c.nodeType !== 1) c = c.nextSibling;
      if (!c) { const el = h.lastElementChild; return el ? { id: +el.dataset.bid, o: longueur(el) } : null; }
      return { id: +c.dataset.bid, o: 0 };
    }
    let el = node;
    while (el.parentNode !== h) el = el.parentNode;
    if (el.nodeType !== 1 || !el.dataset.bid) return null;
    if (el.contentEditable === "false") return { id: +el.dataset.bid, o: 0 };
    const r = document.createRange();
    r.setStart(el, 0);
    try { r.setEnd(node, off); } catch (x) { return { id: +el.dataset.bid, o: 0 }; }
    return { id: +el.dataset.bid, o: r.toString().length };
  }
  function pointDe(p) {
    const h = W.hote;
    if (!h || !p) return null;
    const el = h.querySelector(`[data-bid="${p.id}"]`);
    if (!el) return null;
    if (el.contentEditable === "false") return [h, Array.prototype.indexOf.call(h.childNodes, el) + (p.o ? 1 : 0)];
    const w = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    let n, reste = p.o, der = null;
    while ((n = w.nextNode())) { if (reste <= n.data.length) return [n, reste]; reste -= n.data.length; der = n; }
    return der ? [der, der.data.length] : [el, 0];
  }
  function ordonner(a, f) {
    const ids = visibles().map((b) => b.id), i = ids.indexOf(a.id), j = ids.indexOf(f.id);
    return i < j || (i === j && a.o <= f.o) ? [a, f] : [f, a];
  }
  function plageSel() {
    const s = getSelection(), h = W.hote;
    if (!h || !s || !s.rangeCount || !h.contains(s.anchorNode) || !h.contains(s.focusNode)) return null;
    const a = posDe(s.anchorNode, s.anchorOffset), f = posDe(s.focusNode, s.focusOffset);
    if (!a || !f) return null;
    const [deb, fin] = ordonner(a, f);
    return { a, f, deb, fin, plie: deb.id === fin.id && deb.o === fin.o };
  }
  // La dernière place du curseur, pour les boutons qui prennent le focus (iPhone, panneau Ajouter).
  function plageMemo() {
    const m = W.memo;
    if (!m || !FP.ed) return null;
    const vis = visibles(), ok = (p) => { const b = vis.find((x) => x.id === p.id); return !!b && p.o <= (TX[b.k] ? b.t.length : 1); };
    return ok(m.deb) && ok(m.fin) ? m : null;
  }
  const plageCourante = () => plageSel() || plageMemo();
  function poserSel(a, f) {
    const h = W.hote, x = pointDe(a), y = pointDe(f || a);
    if (!h || !x || !y || !h.isConnected) return;
    if (document.activeElement !== h) h.focus({ preventScroll: true });
    const s = getSelection(), r = document.createRange();
    r.setStart(x[0], x[1]); r.collapse(true);
    s.removeAllRanges(); s.addRange(r);
    if (f && (f.id !== a.id || f.o !== a.o)) { try { s.extend(y[0], y[1]); } catch (e) {} }
  }
  function voirPos(p) {
    const sc = document.getElementById("fp-defile"), h = W.hote;
    if (!sc || !h || !p) return;
    const el = h.querySelector(`[data-bid="${p.id}"]`);
    if (!el) return;
    let r = null;
    const x = pointDe(p);
    if (x && x[0].nodeType === 3) { const rg = document.createRange(); rg.setStart(x[0], x[1]); rg.collapse(true); r = rg.getClientRects()[0] || null; }
    if (!r) r = el.getBoundingClientRect();
    const rs = sc.getBoundingClientRect(), haut = tel() ? 72 : 24;
    if (r.top < rs.top + haut) sc.scrollTop += r.top - rs.top - haut - 72;
    else if (r.bottom > rs.bottom - 24) sc.scrollTop += r.bottom - rs.bottom + 120;
  }
  const dedans = (i, ia, iz, deb, fin) => (i > ia || deb.o === 0) && (i < iz || fin.o >= 1);
  function blocsEntre(pl) {
    const vis = visibles(), i = vis.findIndex((b) => b.id === pl.deb.id), j = vis.findIndex((b) => b.id === pl.fin.id);
    if (i < 0 || j < 0) return [];
    return vis.slice(i, (j > i && pl.fin.o === 0 ? j - 1 : j) + 1);
  }

  /* La zone suit le document ; le document suit ce qu'on tape */
  function synchro() {
    const ed = FP.ed, h = W.hote, co = W.couche;
    if (!ed || !h || W.ed !== ed) return;
    const vue = plier(ed), sig = sigVue(vue);
    if (h.lang !== ed.langue) h.lang = ed.langue;
    if (h.__sig !== sig) {
      const garde = document.activeElement === h && !W.caretVoulu && !W.selVoulue ? plageSel() : null;
      peindre(h, vue); h.__sig = sig;
      if (W.histAvant) { const p = premiereDiff(W.histAvant, vue); if (p) W.caretVoulu = p; }
      if (garde && !W.caretVoulu) W.selVoulue = garde;
    }
    W.histAvant = null;
    // Les rubriques posées sur le texte : une par place, à la suite de la zone.
    const iles = vue.filter((x) => ILE[x.k]), ids = new Set(iles.map((x) => x.id));
    co.querySelectorAll(".fp-ile").forEach((el) => { if (!ids.has(+el.dataset.ile)) el.remove(); });
    iles.forEach((x) => {
      if (ileEl(x.id)) return;
      const el = document.createElement("div");
      el.className = "fp-ile fp-ile-" + x.k;
      Object.assign(el.dataset, { ile: x.id, a: "fp-ile", v: x.id });
      el.tabIndex = 0;
      el.setAttribute("role", "group");
      el.setAttribute("aria-label", NOMS[x.k]);
      co.append(el);
    });
    const ct = co.querySelector("#fp-contact"), html = avecContact(ed) ? contactHtml(ed) : "";
    if (ct.__html !== html) { ct.innerHTML = html; ct.__html = html; ct.hidden = !html; }
    majIles();
  }
  function placerCaret() {
    if (W.caretVoulu) { const p = W.caretVoulu; W.caretVoulu = null; poserSel(p); voirPos(p); }
    else if (W.selVoulue) { const p = W.selVoulue; W.selVoulue = null; poserSel(p.a, p.f); }
  }
  function premiereDiff(a, b) {
    for (let i = 0; i < b.length; i++) {
      const x = a[i], y = b[i];
      if (x && x.id === y.id && JSON.stringify(x) === JSON.stringify(y)) continue;
      if (!TX[y.k]) { const t = b.slice(i + 1).find((z) => TX[z.k]); return t ? { id: t.id, o: 0 } : null; }
      const s1 = x && x.id === y.id ? x.t || "" : "", s2 = y.t || "";
      let o = 0;
      while (o < s1.length && o < s2.length && s1[o] === s2[o]) o++;
      return { id: y.id, o: Math.min(s2.length, o + Math.max(0, s2.length - s1.length)) };
    }
    if (a.length > b.length && b.length) { const z = b.at(-1); return TX[z.k] ? { id: z.id, o: (z.t || "").length } : null; }
    return null;
  }
  // Après un geste sur le texte : le brouillon local, la mise en page, la zone, les pages, les boutons ; sans redessiner
  // l'écran.
  function apresTexte(ed) {
    if (ed.ile != null && !plier(ed).some((x) => x.id === ed.ile)) ed.ile = null;
    clearTimeout(ed.tLocal);
    ed.tLocal = setTimeout(() => { if (FP.ed === ed) garderLocal(ed); }, 600);
    composer();
    synchro(); placer(); placerCaret(); majOutils();
  }
  // Un geste sur le document plié : un pas d'annulation. La fonction reçoit {vue, info} à changer, et peut poser
  // caret (le curseur après) ou sel (la sélection gardée) ; false : rien ne change.
  function commit(f) {
    const ed = FP.ed;
    if (!ed) return false;
    const n = { vue: clone(plier(ed)), info: { details: ed.info.details, equipements: ed.info.equipements }, caret: null, sel: null };
    if (f(n) === false) return false;
    W.dirty = false; clearTimeout(W.tPause);
    pas(ed);
    ed.doc = deplier(ed, n.vue);
    ed.info.details = n.info.details; ed.info.equipements = n.info.equipements;
    if (n.caret) W.caretVoulu = n.caret; else if (n.sel) W.selVoulue = n.sel;
    apresTexte(ed);
    return true;
  }
  // Une suite de frappes : un seul pas, jusqu'à une pause d'une seconde.
  function ecrire(vue) {
    const ed = FP.ed;
    if (!W.dirty) pas(ed);
    W.dirty = true;
    clearTimeout(W.tPause); W.tPause = setTimeout(() => { W.dirty = false; }, 1200);
    ed.doc = deplier(ed, vue);
    apresTexte(ed);
  }

  function surSaisie(e) {
    const ed = FP.ed, h = W.hote;
    if (!ed || !h) return;
    const sel = plageSel(), lu = lireTout(h), vue = lu.vue;
    // « - » puis une espace au début d'un paragraphe : une puce.
    if (!W.compose && e && e.inputType === "insertText" && e.data === " " && sel && sel.plie && sel.deb.o === 2) {
      const b = vue.find((x) => x.id === sel.deb.id);
      if (b && (b.k === "p" || b.k === "accroche") && /^[-*•] /.test(b.t)) {
        h.__sig = sigVue(vue);
        commit((n) => { n.vue = vue.map((x) => (x.id === b.id ? { ...x, k: "puce", t: x.t.slice(2) } : x)); n.caret = { id: b.id, o: 0 }; });
        return;
      }
    }
    const sig = sigVue(vue), change = sig !== sigVue(visibles());
    if (lu.repeindre && !W.compose) { h.__sig = null; if (sel) W.selVoulue = sel; } else h.__sig = sig;
    if (change) ecrire(vue);
    else if (h.__sig === null) { synchro(); placer(); placerCaret(); }
  }
  // Les gestes qui touchent plusieurs paragraphes passent par le document.
  function avantSaisie(e) {
    const t = e.inputType || "";
    if (t === "historyUndo" || t === "historyRedo") { e.preventDefault(); if (t === "historyUndo") annuler(); else retablir(); return; }
    if (t.startsWith("format")) { e.preventDefault(); return; }
    if (t === "insertFromDrop" || t === "deleteByDrag" || t.startsWith("insertFromPaste")) { e.preventDefault(); return; }
    if (W.compose || e.isComposing || t === "insertCompositionText" || t === "insertReplacementText") return;
    const pl = plageSel();
    if (!pl) return;
    const h = W.hote, sl = getSelection(), surHote = sl.anchorNode === h || sl.focusNode === h, B = visibles().find((x) => x.id === pl.deb.id);
    if (t === "insertParagraph" || t === "insertLineBreak") { e.preventDefault(); entree(pl); return; }
    if (t.startsWith("delete")) {
      if (!B) return;
      if (pl.plie) {
        const arriere = t.includes("Backward");
        if (!TX[B.k]) { e.preventDefault(); if (!W.repete) choisirIle(B.id, null, true); return; }
        if (arriere && pl.deb.o === 0) { e.preventDefault(); effacerDebut(B.id); return; }
        if (!arriere && pl.deb.o >= B.t.length) { e.preventDefault(); effacerFin(B.id); return; }
        const tr = e.getTargetRanges ? e.getTargetRanges()[0] : null;
        if (tr) {
          const x = posDe(tr.startContainer, tr.startOffset), y = posDe(tr.endContainer, tr.endOffset);
          if (x && y && (x.id !== B.id || y.id !== B.id)) { e.preventDefault(); const [d, f] = ordonner(x, y); effacerPlage({ a: d, f, deb: d, fin: f, plie: false }); }
        }
        return;
      }
      if (pl.deb.id === pl.fin.id && TX[B.k] && !surHote) return;
      e.preventDefault(); effacerPlage(pl);
      return;
    }
    if (t === "insertText") {
      if (pl.plie && B && TX[B.k] && !surHote) return;
      if (!pl.plie && pl.deb.id === pl.fin.id && B && TX[B.k] && !surHote) return;
      e.preventDefault();
      remplacerPar(pl, (e.data || "").replace(/[\r\n]+/g, " "));
      return;
    }
    e.preventDefault();
  }
  function toucheHote(e) {
    const k = e.key, mod = e.metaKey || e.ctrlKey, ed = FP.ed;
    if (k === "Escape" || !ed) return;
    e.stopPropagation();
    // Une touche gardée enfoncée ne choisit ni ne retire une rubrique : il faut un nouvel appui.
    W.repete = e.repeat;
    if (W.ileGardee != null && ed.ile === W.ileGardee) {
      if ((k === "Backspace" || k === "Delete") && !mod) { e.preventDefault(); if (!e.repeat) retirerIle(W.ileGardee); return; }
      if (!/^(Shift|Meta|Control|Alt|CapsLock)$/.test(k)) { W.ileGardee = null; ed.ile = null; majIles(); }
    }
    if (mod && k === "Enter") { e.preventDefault(); sautDePage(); return; }
    if (!mod || e.altKey) return;
    const c = k.toLowerCase();
    if (c === "z") { e.preventDefault(); if (e.shiftKey) retablir(); else annuler(); }
    else if (c === "y") { e.preventDefault(); retablir(); }
    else if (c === "a") { e.preventDefault(); toutSelectionner(); }
    else if (c === "b" || c === "i" || c === "u") e.preventDefault();
  }
  // Le curseur, la sélection : la barre Titre, Texte, Puces suit ; les rubriques prises dans la sélection se voient.
  function surSelection() {
    const ed = FP.ed;
    if (!ed || !W.hote || S.vue !== "fiches") return;
    const pl = plageSel();
    if (!pl) { if (W.selIles.length) { W.selIles = []; majIles(); } return; }
    if (pl.plie && getSelection().anchorNode === W.hote) { const b = visibles().find((x) => x.id === pl.deb.id); if (b && TX[b.k]) { poserSel(pl.deb); return; } }
    W.memo = pl;
    const vis = visibles(), txt = blocsEntre(pl).filter((b) => TX[b.k]);
    const k = txt.length && txt.every((b) => b.k === txt[0].k) ? txt[0].k : null;
    const ia = vis.findIndex((b) => b.id === pl.deb.id), iz = vis.findIndex((b) => b.id === pl.fin.id), iles = [];
    if (!pl.plie) for (let i = ia; i <= iz; i++) if (!TX[vis[i].k] && dedans(i, ia, iz, pl.deb, pl.fin)) iles.push(vis[i].id);
    ed.fmt = { k, ok: txt.length > 0 };
    let maj = false;
    if (iles.join() !== W.selIles.join()) { W.selIles = iles; maj = true; }
    if (ed.ile != null && ed.ile !== W.ileGardee) { ed.ile = null; maj = true; }
    if (maj) majIles();
    majRuban();
  }
  document.addEventListener("selectionchange", surSelection);

  /* Les gestes sur le document plié */
  const neuf = (k) => ({ id: ++NID, k: k || "p", t: "", saut: null });
  const viderIle = (n, k) => { if (k === "det") n.info.details = []; else if (k === "equip") n.info.equipements = []; };
  function fendre(vue, id, o, k) {
    const i = vue.findIndex((x) => x.id === id), b = vue[i];
    const nb = { id: ++NID, k: !k || k === "accroche" ? "p" : k, t: b.t.slice(o), saut: null };
    b.t = b.t.slice(0, o);
    vue.splice(i + 1, 0, nb);
    return nb;
  }
  // Retire ce qui est entre deb et fin ; il reste toujours un paragraphe. Une rubrique retirée part avec son contenu :
  // absente de la fiche, elle s'y range vide (gestion/fiche.mjs).
  function supprimer(n, deb, fin) {
    const vue = n.vue, ia = vue.findIndex((b) => b.id === deb.id), iz = vue.findIndex((b) => b.id === fin.id);
    W.nbRetires = 0;
    if (ia < 0 || iz < 0) return null;
    const B = vue[ia], Z = vue[iz], ret = new Set();
    for (let i = ia; i <= iz; i++) {
      const b = vue[i];
      if (TX[b.k]) { if (i > ia && i < iz) ret.add(b.id); }
      else if (dedans(i, ia, iz, deb, fin)) ret.add(b.id);
    }
    let caret = null;
    const aT = !!TX[B.k], zT = !!TX[Z.k];
    if (ia === iz && aT) { B.t = B.t.slice(0, deb.o) + B.t.slice(fin.o); caret = { id: B.id, o: deb.o }; }
    else if (aT && zT) {
      // L'accroche prise tout entière dans un effacement plus large ne reste pas l'accroche.
      if (B.k === "accroche" && deb.o === 0) B.k = "p";
      B.t = B.t.slice(0, deb.o) + Z.t.slice(fin.o); ret.add(Z.id); caret = { id: B.id, o: deb.o };
    } else if (aT) { B.t = B.t.slice(0, deb.o); caret = { id: B.id, o: deb.o }; }
    else if (zT) { Z.t = Z.t.slice(fin.o); caret = { id: Z.id, o: 0 }; }
    vue.forEach((b) => { if (ret.has(b.id) && ILE[b.k]) viderIle(n, b.k); });
    n.vue = vue.filter((b) => !ret.has(b.id));
    W.nbRetires = ret.size;
    if (!n.vue.some((b) => TX[b.k])) { const nb = neuf("p"); n.vue.unshift(nb); return { id: nb.id, o: 0 }; }
    if (!caret) {
      const apres = vue.slice(iz + 1).find((b) => !ret.has(b.id)), avant = vue.slice(0, ia).reverse().find((b) => !ret.has(b.id));
      if (!ret.has(Z.id)) caret = { id: Z.id, o: 0 };
      else if (apres) caret = { id: apres.id, o: 0 };
      else if (avant) caret = { id: avant.id, o: TX[avant.k] ? avant.t.length : 1 };
    }
    return caret;
  }
  function insererDans(n, pos, texte) {
    let i = n.vue.findIndex((x) => x.id === pos.id), b = n.vue[i];
    if (!b) return pos;
    if (!TX[b.k]) {
      const nb = neuf("p");
      if (pos.o) n.vue.splice(i + 1, 0, nb); else { nb.saut = b.saut; b.saut = null; n.vue.splice(i, 0, nb); }
      b = nb; pos = { id: nb.id, o: 0 };
    }
    b.t = b.t.slice(0, pos.o) + texte + b.t.slice(pos.o);
    return { id: b.id, o: pos.o + texte.length };
  }
  function remplacerPar(pl, texte) {
    const avant = ilesVues();
    commit((n) => {
      const pos = pl.plie ? pl.deb : supprimer(n, pl.deb, pl.fin);
      if (!pos) return false;
      n.caret = texte ? insererDans(n, pos, texte) : pos;
    });
    direRetrait(avant);
  }
  // Une sélection remplacée (frappe, collage) qui emporte des rubriques le dit, avec Annuler : une rubrique, comme
  // Retirer ; plusieurs blocs, comme l'effacement.
  const ilesVues = () => visibles().filter((b) => ILE[b.k]).map((b) => b.k);
  function direRetrait(avant) {
    const restent = ilesVues(), parties = avant.filter((k) => !restent.includes(k));
    if (parties.length) toast(W.nbRetires >= 2 ? "Texte effacé." : parties[0] === "det" ? "Tableau retiré." : "Équipements retirés.", { libelle: "Annuler", faire: annuler });
  }
  function effacerPlage(pl) {
    const ok = commit((n) => { const c = supprimer(n, pl.deb, pl.fin); if (!c) return false; n.caret = c; });
    if (ok && W.nbRetires >= 2) toast("Texte effacé.", { libelle: "Annuler", faire: annuler });
  }
  // Entrée : un nouveau paragraphe ; sur une puce vide, la liste s'arrête.
  function entree(pl) {
    commit((n) => {
      const pos = pl.plie ? pl.deb : supprimer(n, pl.deb, pl.fin);
      if (!pos) return false;
      const i = n.vue.findIndex((x) => x.id === pos.id), b = n.vue[i];
      if (!b) return false;
      if (!TX[b.k]) {
        const nb = neuf("p");
        if (pos.o) n.vue.splice(i + 1, 0, nb); else { nb.saut = b.saut; b.saut = null; n.vue.splice(i, 0, nb); }
        n.caret = { id: nb.id, o: 0 }; return;
      }
      const L = b.t.length;
      if (!L && b.k === "puce") { b.k = "p"; n.caret = { id: b.id, o: 0 }; return; }
      if (pos.o === 0 && L) {
        const nb = neuf(b.k === "titre" || b.k === "accroche" ? "p" : b.k);
        nb.saut = b.saut; b.saut = null; n.vue.splice(i, 0, nb);
        n.caret = { id: b.id, o: 0 }; return;
      }
      n.caret = { id: fendre(n.vue, b.id, pos.o, b.k === "titre" && pos.o >= L ? "p" : b.k).id, o: 0 };
    });
  }
  // Effacer au début d'un paragraphe : la nouvelle page part, puis la puce, puis il rejoint le précédent.
  function effacerDebut(id) {
    const vis = visibles(), i = vis.findIndex((x) => x.id === id), b = vis[i], prev = vis[i - 1];
    if (!b) return;
    if (b.saut && i > 0) { commit((n) => { n.vue[i].saut = null; n.caret = { id, o: 0 }; }); return; }
    if (b.k === "puce") { commit((n) => { n.vue[i].k = "p"; n.caret = { id, o: 0 }; }); return; }
    if (!prev) return;
    // Un paragraphe vide avant lui part ; le bloc garde sa forme, son id et la nouvelle page du paragraphe parti.
    if (prev.k === "p" && !prev.t) { commit((n) => { n.vue[i].saut = n.vue[i - 1].saut; n.vue.splice(i - 1, 1); n.caret = { id, o: 0 }; }); return; }
    // Une touche gardée enfoncée ne choisit pas une rubrique.
    if (!TX[prev.k]) { if (!W.repete) choisirIle(prev.id, { id, o: 0 }, true); return; }
    const o = prev.t.length;
    commit((n) => { n.vue[i - 1].t += n.vue[i].t; n.vue.splice(i, 1); n.caret = { id: prev.id, o }; });
  }
  function effacerFin(id) {
    const vis = visibles(), i = vis.findIndex((x) => x.id === id), b = vis[i], next = vis[i + 1];
    if (!b || !next) return;
    const L = b.t.length;
    if (next.saut) { commit((n) => { n.vue[i + 1].saut = null; n.caret = { id, o: L }; }); return; }
    if (!TX[next.k]) { if (!W.repete) choisirIle(next.id, { id, o: L }, true); return; }
    commit((n) => { n.vue[i].t += n.vue[i + 1].t; n.vue.splice(i + 1, 1); n.caret = { id, o: L }; });
  }
  function toutSelectionner() {
    const h = W.hote;
    if (!h || !h.isConnected) return;
    desIle();
    h.focus({ preventScroll: true });
    const r = document.createRange(), s = getSelection();
    r.selectNodeContents(h); s.removeAllRanges(); s.addRange(r);
  }
  // Un clic sur une page, à côté du texte : le curseur va au paragraphe le plus proche.
  function caretPage(x, y) {
    const h = W.hote;
    if (!h) return;
    const els = [...h.children].filter((el) => TX[el.dataset.k]);
    if (!els.length) return;
    let best = els[0], d = Infinity;
    els.forEach((el) => { const r = el.getBoundingClientRect(), dd = y < r.top ? r.top - y : y > r.bottom ? y - r.bottom : 0; if (dd < d) { d = dd; best = el; } });
    const r = best.getBoundingClientRect(), id = +best.dataset.bid, L = best.textContent.length;
    let o = y > r.bottom ? L : y < r.top ? 0 : null;
    if (o == null) { const c = pointA(Math.max(r.left + 1, Math.min(r.right - 1, x)), y); o = c && c.id === id ? c.o : x < r.left ? 0 : L; }
    desIle();
    poserSel({ id, o });
  }
  function pointA(x, y) {
    let n = null, off = 0;
    try {
      if (document.caretPositionFromPoint) { const p = document.caretPositionFromPoint(x, y); if (p) { n = p.offsetNode; off = p.offset; } }
      else if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(x, y); if (r) { n = r.startContainer; off = r.startOffset; } }
    } catch (e) { return null; }
    return n ? posDe(n, off) : null;
  }

  /* Titre, Texte, Puces ; le saut de page */
  function mettreForme(k) {
    const pl = plageCourante();
    if (!pl) return;
    const ids = blocsEntre(pl).filter((b) => TX[b.k]).map((b) => b.id);
    const ok = commit((n) => {
      let ch = false;
      n.vue.forEach((b) => { if (ids.includes(b.id) && b.k !== k) { b.k = k; ch = true; } });
      if (!ch) return false;
      n.sel = pl;
    });
    if (ok) FP.ed.fmt = { k, ok: true };
    else poserSel(pl.a, pl.f);
    majRuban();
  }
  // Au début du texte, Saut de page ne fait rien : son bouton s'éteint (voletAjouter, majRuban).
  const sautInutile = () => { const pl = plageCourante(), v = visibles()[0]; return !!pl && !!v && pl.deb.id === v.id && pl.deb.o === 0; };
  // Saut de page : ce qui suit le curseur part sur une nouvelle page.
  function sautDePage() {
    const pl = plageCourante();
    if (!pl) { commit((n) => { const nb = neuf("p"); nb.saut = n.vue.length > 0 || null; n.vue.push(nb); n.caret = { id: nb.id, o: 0 }; }); return; }
    const ok = commit((n) => {
      const pos = pl.plie ? pl.deb : supprimer(n, pl.deb, pl.fin);
      if (!pos) return false;
      const i = n.vue.findIndex((x) => x.id === pos.id), b = n.vue[i];
      if (!b) return false;
      if (!TX[b.k]) {
        const c = pos.o ? n.vue[i + 1] : b;
        if (!c || n.vue.indexOf(c) === 0 || c.saut) return false;
        c.saut = true; n.caret = TX[c.k] ? { id: c.id, o: 0 } : null; return;
      }
      if (pos.o === 0) { if (i === 0 || b.saut) return false; b.saut = true; n.caret = { id: b.id, o: 0 }; return; }
      const nb = fendre(n.vue, b.id, pos.o, b.k === "titre" && pos.o >= b.t.length ? "p" : b.k);
      nb.saut = true; n.caret = { id: nb.id, o: 0 };
    });
    if (!ok) poserSel(pl.a, pl.f);
  }

  /* Les rubriques : le tableau des détails, les équipements. On les choisit, les retire (Suppr), les coupe, les colle,
     les déplace par leur poignée ; leur barre est dans la marge de gauche. */
  function majIles() {
    const ed = FP.ed;
    if (!ed || !W.couche) return;
    W.couche.querySelectorAll(".fp-ile").forEach((el) => {
      const id = +el.dataset.ile;
      el.classList.toggle("fp-ile-sel", ed.ile === id);
      el.classList.toggle("fp-ile-dans", W.selIles.includes(id));
    });
    document.querySelectorAll(".fp-el[data-ile]").forEach((b) => b.classList.toggle("fp-el-sel", ed.ile === +b.dataset.ile));
    W.couche.querySelectorAll(".fp-ile-det").forEach(majLignes);
  }
  function desIle() {
    const ed = FP.ed;
    if (!ed || ed.ile == null) return;
    ed.ile = null; ed.ligne = null; W.ileGardee = null;
    majIles();
  }
  // Choisie au clavier depuis le texte (garder), la rubrique se retire à la touche suivante ; le curseur reste.
  function choisirIle(id, retour, garder) {
    const ed = FP.ed;
    if (!ed) return;
    ed.ile = id; ed.ligne = null;
    W.ileGardee = garder ? id : null; W.ileRetour = retour || null;
    majIles();
    if (garder) return;
    const el = ileEl(id);
    if (!el) return;
    const s = getSelection();
    if (s) s.removeAllRanges();
    el.focus({ preventScroll: true });
  }
  function allerIle(id) {
    const el = ileEl(id);
    if (!el) return;
    el.scrollIntoView({ block: "center", behavior: calme() ? "auto" : "smooth" });
    choisirIle(id, null, false);
  }
  function retirerIle(id) {
    const ed = FP.ed, vis = visibles(), i = vis.findIndex((b) => b.id === id), b = vis[i];
    if (!b) return;
    let c = W.ileRetour && vis.some((x) => x.id === W.ileRetour.id) ? W.ileRetour : null;
    for (let j = i + 1; !c && j < vis.length; j++) if (TX[vis[j].k]) c = { id: vis[j].id, o: 0 };
    for (let j = i - 1; !c && j >= 0; j--) if (TX[vis[j].k]) c = { id: vis[j].id, o: vis[j].t.length };
    const depuisTexte = W.ileGardee === id;
    W.ileGardee = null; W.ileRetour = null; ed.ile = null;
    const ok = commit((n) => {
      const k = n.vue.findIndex((x) => x.id === id), [x] = n.vue.splice(k, 1);
      if (x.saut && n.vue[k] && !n.vue[k].saut) n.vue[k].saut = x.saut;
      viderIle(n, x.k);
      if (!n.vue.some((y) => TX[y.k])) n.vue.unshift(neuf("p"));
      // Au clavier, le curseur va au texte d'à côté ; au doigt, le clavier de l'iPhone ne s'ouvre pas tout seul.
      if (depuisTexte || !tel()) n.caret = c;
    });
    if (ok) toast(b.k === "det" ? "Tableau retiré." : "Équipements retirés.", { libelle: "Annuler", faire: annuler });
  }
  function bougerIle(id, sens) {
    const ok = commit((n) => {
      const i = n.vue.findIndex((x) => x.id === id), j = i + sens;
      if (i < 0 || j < 0 || j >= n.vue.length) return false;
      const x = n.vue[i], y = n.vue[j], sx = x.saut, sy = y.saut;
      n.vue[i] = y; n.vue[j] = x; y.saut = sx; x.saut = sy;
    });
    if (ok) { FP.ed.ile = id; majIles(); const el = ileEl(id); if (el) { el.focus({ preventScroll: true }); el.scrollIntoView({ block: "nearest" }); } }
  }
  /* Les lignes du tableau des détails, une à une. Sur ordinateur, un clic choisit une ligne (le tableau reste choisi, sa
     barre aussi) ; Suppr la retire, Entrée ou un double-clic l'écrit sur place, Échap revient au tableau entier. Sur
     iPhone, le tableau se touche d'abord ; touché de nouveau, il s'ouvre en plein écran (editeurTableauTel). La gestion
     refuse une ligne sans libellé (fiche.mjs, erreurFiche) ; une valeur vide passe. */
  const ligneDe = (ed, id) => (ed.ile === id && ed.ligne != null && ed.ligne < ed.info.details.length ? ed.ligne : null);
  function majLignes(el) {
    const ed = FP.ed;
    if (!ed) return;
    const id = +el.dataset.ile, i = ligneDe(ed, id), ecrit = !!ed.ligneEd && ed.ligneEd.id === id;
    el.classList.toggle("fp-ile-ecrit", ecrit);
    el.querySelectorAll(".fp-tr[data-i]").forEach((r) => r.classList.toggle("fp-tr-sel", !ecrit && +r.dataset.i === i));
  }
  function choisirLigne(id, i) {
    const ed = FP.ed;
    if (!ed || !ed.info.details[i]) return;
    choisirIle(id, null, false);
    ed.ligne = i;
    majIles();
    const r = ileEl(id)?.querySelector(`.fp-tr[data-i="${i}"]`);
    if (r) r.scrollIntoView({ block: "nearest" });
  }
  function retirerLigne(id, i) {
    const ed = FP.ed;
    if (!ed || !ed.info.details[i]) return;
    // La dernière ligne emporte le tableau, comme Retirer.
    if (ed.info.details.length <= 1) { retirerIle(id); return; }
    const ok = commit((n) => { n.info.details = n.info.details.filter((_, k) => k !== i); });
    if (!ok) return;
    // La ligne d'après est choisie : Suppr de nouveau la retire.
    ed.ile = id; ed.ligne = Math.min(i, ed.info.details.length - 1); majIles(); ileEl(id)?.focus({ preventScroll: true });
    toast("Ligne retirée.", { libelle: "Annuler", faire: annuler });
  }
  // Écrire une ligne sur place : le libellé (champ 0) ou la valeur (champ 1).
  function ouvrirLigne(id, i, champ) {
    const ed = FP.ed, r = ed && ed.info.details[i];
    if (!r) return;
    ed.ile = id; ed.ligne = i; W.ileGardee = null;
    ed.ligneEd = { id, i, a0: r[0], b0: r[1] };
    placer(); majIles();
    const c = ileEl(id)?.querySelector(`.fp-tr-champ[data-champ="${champ}"]`);
    if (c) { c.focus({ preventScroll: true }); c.select(); }
  }
  const champsLigne = (el) => { const l = [...el.querySelectorAll(".fp-tr-champ")]; if (!l.length) return null; const a = document.activeElement;
    return { v: l.map((c) => c.value), f: l.indexOf(a), s: l.includes(a) ? [a.selectionStart, a.selectionEnd] : null }; };
  function remettreChamps(el, e) {
    const l = [...el.querySelectorAll(".fp-tr-champ")];
    l.forEach((c, k) => { if (e.v[k] != null) c.value = e.v[k]; });
    const c = l[e.f];
    if (c) { c.focus({ preventScroll: true }); if (e.s) try { c.setSelectionRange(e.s[0], e.s[1]); } catch (x) {} }
  }
  function fermerLigne(focus) {
    const ed = FP.ed, e = ed && ed.ligneEd;
    if (!e) return;
    ed.ligneEd = null;
    placer(); majIles();
    if (focus) ileEl(e.id)?.focus({ preventScroll: true });
  }
  // Entrée (garder) : un libellé vide reste ouvert, en erreur ; en quittant les champs, il annule.
  function validerLigne(garder) {
    const ed = FP.ed, e = ed && ed.ligneEd, el = e && ileEl(e.id);
    if (!e) return;
    if (!el) { ed.ligneEd = null; return; }
    const [ca, cb] = el.querySelectorAll(".fp-tr-champ"), a = net(ca ? ca.value : e.a0), b = net(cb ? cb.value : e.b0);
    if (!a) {
      if (garder && ca) { ca.closest(".fp-tr").classList.add("fp-tr-ko"); ca.setAttribute("aria-invalid", "true"); ca.focus(); return; }
      fermerLigne(false); return;
    }
    ed.ligneEd = null;
    const r = ed.info.details[e.i];
    if (!r || (net(r[0]) === a && net(r[1]) === b)) { placer(); majIles(); if (garder) ileEl(e.id)?.focus({ preventScroll: true }); return; }
    commit((n) => { n.info.details = n.info.details.map((x, k) => (k === e.i ? [a, b] : x)); });
    if (garder) { ed.ile = e.id; ed.ligne = e.i; majIles(); ileEl(e.id)?.focus({ preventScroll: true }); }
  }
  // Sur iPhone, les lignes de la page sont trop petites pour le doigt : le tableau choisi, touché de nouveau, s'ouvre en
  // plein écran, une ligne par libellé et valeur, sa corbeille à droite. OK s'éteint tant qu'un libellé est vide.
  const lignesTelHtml = (e) => e.rows.map((r, k) => `<div class="fp-tab-l" data-k="${k}"><div class="fp-tab-c"><input class="fp-tab-a" data-k="${k}" value="${esc(r[0])}" aria-label="Libellé" autocomplete="off"><input class="fp-tab-b" data-k="${k}" value="${esc(r[1])}" aria-label="Valeur" autocomplete="off"></div><button type="button" class="fp-tab-retirer" data-a="fp-tab-retirer" data-v="${k}" aria-label="Retirer">${I.corbeille}</button></div>`).join("");
  function editeurTableauTel(ed) {
    const e = ed.tableauTel;
    if (!e) return "";
    return `<div class="fp-ed-tel" role="dialog" aria-modal="true" aria-label="${esc(NOMS.det)}"><div class="fp-ed-tel-tete"><button type="button" class="fp-lien" data-a="fp-tab-annuler">Annuler</button><b>${esc(NOMS.det)}</b><button type="button" class="btn fp-petit" data-a="fp-tab-ok"${e.rows.some((r) => !net(r[0])) ? " disabled" : ""}>OK</button></div><div class="fp-tab-tel" id="fp-tab-tel">${lignesTelHtml(e)}</div></div>`;
  }
  function ouvrirTableauTel(id, vise) {
    const ed = FP.ed;
    ed.tableauTel = { id, rows: ed.info.details.map((r) => [...r]) };
    dessiner();
    const l = document.querySelector(`.fp-tab-l[data-k="${vise}"]`);
    if (l) l.scrollIntoView({ block: "center" });
  }
  // Ajouter : une rubrique là où est le curseur, sans couper son paragraphe ; sans curseur, à sa place (après le texte,
  // les détails avant les équipements). Une rubrique déjà là : on y va.
  function ajouterRubrique(k) {
    const ed = FP.ed;
    if (!ed) return;
    const ex = visibles().find((x) => x.k === k);
    if (ex) { allerIle(ex.id); return; }
    const donnees = (ed.reserve && ed.reserve[k === "det" ? "details" : "equipements"]) || [];
    if (!donnees.length) return;
    const pl = plageCourante(), id = ++NID;
    const ok = commit((n) => {
      if (k === "det") n.info.details = clone(donnees); else n.info.equipements = clone(donnees);
      const nb = { id, k, saut: null }, i = pl ? n.vue.findIndex((x) => x.id === pl.deb.id) : -1, b = n.vue[i];
      if (b && !TX[b.k]) n.vue.splice(pl.deb.o ? i + 1 : i, 0, nb);
      else if (b && pl.deb.o === 0 && b.t.length) { nb.saut = b.saut; b.saut = null; n.vue.splice(i, 0, nb); }
      else if (b) n.vue.splice(i + 1, 0, nb);
      else { const eq = n.vue.findIndex((x) => x.k === "equip"); if (k === "det" && eq >= 0) n.vue.splice(eq, 0, nb); else n.vue.push(nb); }
    });
    if (ok) allerIle(id);
  }
  // Une ligne choisie se copie seule (« Libellé », tabulation, « Valeur », comme une rangée de tableur) ; collée sur une
  // ligne choisie, elle va dessous.
  function copierLigne(e, id, i, couper) {
    const r = FP.ed.info.details[i];
    if (!r || !e.clipboardData) return;
    const frag = [{ k: "det", rows: [[...r]] }], texte = r[0] + "\t" + r[1];
    e.preventDefault();
    e.clipboardData.setData("text/plain", texte);
    e.clipboardData.setData("text/html", htmlFrag(frag));
    W.pp = { texte: normer(texte), blocs: frag };
    if (couper) retirerLigne(id, i);
  }
  function collerLignes(id, i, rows) {
    const ok = commit((n) => { n.info.details = [...n.info.details.slice(0, i + 1), ...rows.map((r) => [...r]), ...n.info.details.slice(i + 1)]; });
    if (ok) { const ed = FP.ed; ed.ile = id; ed.ligne = i + rows.length; majIles(); ileEl(id)?.focus({ preventScroll: true }); }
  }
  function bougerLigne(id, i, sens) {
    const ed = FP.ed, j = i + sens;
    if (!ed || j < 0 || j >= ed.info.details.length) return;
    const ok = commit((n) => { const l = [...n.info.details]; [l[i], l[j]] = [l[j], l[i]]; n.info.details = l; });
    if (ok) { ed.ile = id; ed.ligne = j; majIles(); ileEl(id)?.focus({ preventScroll: true }); }
  }
  // Ce qu'emporte une rubrique copiée : son contenu.
  const fragIle = (b) => (b.k === "det" ? { k: "det", rows: clone(FP.ed.info.details) } : { k: "equip", items: clone(FP.ed.info.equipements) });
  function copierIle(e, id, couper) {
    const b = visibles().find((x) => x.id === id);
    if (!b || !e.clipboardData) return;
    const frag = [fragIle(b)], texte = texteFrag(frag);
    e.preventDefault();
    e.clipboardData.setData("text/plain", texte);
    e.clipboardData.setData("text/html", htmlFrag(frag));
    W.pp = { texte: normer(texte), blocs: frag };
    if (couper) retirerIle(id);
  }

  /* Copier, couper, coller */
  function fragment(pl) {
    const vis = visibles(), ia = vis.findIndex((b) => b.id === pl.deb.id), iz = vis.findIndex((b) => b.id === pl.fin.id), out = [];
    for (let i = ia; i >= 0 && i <= iz; i++) {
      const b = vis[i];
      if (!TX[b.k]) { if (dedans(i, ia, iz, pl.deb, pl.fin)) out.push(fragIle(b)); continue; }
      const x = i === ia ? pl.deb.o : 0, y = i === iz ? pl.fin.o : b.t.length;
      if (i === iz && i > ia && y === 0) continue;
      out.push({ k: b.k === "accroche" ? "p" : b.k, t: b.t.slice(x, y) });
    }
    return out;
  }
  const texteFrag = (frag) => frag.map((b) => (TX[b.k] ? (b.k === "puce" ? "• " : "") + b.t : b.k === "det" ? b.rows.map((r) => r[0] + " : " + r[1]).join("\n") : b.items.join("\n"))).join("\n");
  function htmlFrag(frag) {
    let h = "", ul = false;
    frag.forEach((b) => {
      if (b.k === "puce" && !ul) { h += "<ul>"; ul = true; } else if (b.k !== "puce" && ul) { h += "</ul>"; ul = false; }
      const c = TX[b.k] ? esc(b.t) : esc(texteFrag([b])).replace(/\n/g, "<br>");
      h += b.k === "titre" ? "<h2>" + c + "</h2>" : b.k === "puce" ? "<li>" + c + "</li>" : "<p>" + c + "</p>";
    });
    return ul ? h + "</ul>" : h;
  }
  function surCopier(e) {
    const pl = plageSel();
    if (!pl || pl.plie || !e.clipboardData) return;
    const frag = fragment(pl);
    if (!frag.length) return;
    e.preventDefault();
    const texte = texteFrag(frag);
    e.clipboardData.setData("text/plain", texte);
    e.clipboardData.setData("text/html", htmlFrag(frag));
    W.pp = { texte: normer(texte), blocs: frag };
    if (e.type === "cut") effacerPlage(pl);
  }
  // Ce que porte le presse-papiers : ce qu'on vient de copier ici (les rubriques comprises), sinon le HTML (Word,
  // TextEdit, Mail, une page), sinon le texte brut.
  function blocsColles(e) {
    const html = e.clipboardData.getData("text/html"), txt = e.clipboardData.getData("text/plain");
    let blocs = null;
    if (W.pp && txt && normer(txt) === W.pp.texte) blocs = clone(W.pp.blocs);
    if (!blocs && html) blocs = depuisHtml(html);
    if (!blocs || !blocs.length) blocs = depuisTexte(txt);
    return blocs;
  }
  function surColler(e) {
    e.preventDefault();
    if (!e.clipboardData) return;
    const blocs = blocsColles(e);
    if (blocs.length) collerBlocs(blocs);
  }
  function taillePx(css) {
    const m = /font-size\s*:\s*([\d.]+)\s*(px|pt)/i.exec(css) || /font\s*:[^;]*?([\d.]+)\s*(px|pt)/i.exec(css);
    if (!m) return 0;
    const v = parseFloat(m[1]) * (m[2].toLowerCase() === "pt" ? 4 / 3 : 1);
    return v > 0 ? Math.round(v * 10) / 10 : 0;
  }
  // Le texte venu de Word : titres, paragraphes, puces ; ni gras, ni police, ni couleur, ni taille. Un paragraphe court
  // écrit au moins 1,2 fois plus gros que le reste est un titre (TextEdit, Mail, Word).
  function depuisHtml(html) {
    let d;
    try { d = new DOMParser().parseFromString(html, "text/html"); } catch (x) { return []; }
    const tailles = {};
    d.querySelectorAll("style").forEach((st) => {
      (st.textContent || "").replace(/([^{}]+)\{([^}]*)\}/g, (x, sel, corps) => {
        const px = taillePx(corps);
        if (px) sel.split(",").forEach((u) => { const m = /\.([\w-]+)\s*$/.exec(u.trim()); if (m) tailles[m[1]] = px; });
        return "";
      });
    });
    d.querySelectorAll("style, script, meta, link, title, template, img, svg, object, iframe, video, audio, canvas, input, select, textarea, button").forEach((x) => x.remove());
    d.querySelectorAll('[style*="mso-list:ignore" i], [style*="mso-list: ignore" i]').forEach((x) => x.remove());
    const out = [], BLOC = /^(P|DIV|H[1-6]|LI|UL|OL|DL|DT|DD|BLOCKQUOTE|PRE|TABLE|THEAD|TBODY|TFOOT|TR|TD|TH|SECTION|ARTICLE|HEADER|FOOTER|ASIDE|NAV|MAIN|FIGURE|FIGCAPTION|ADDRESS|CENTER|HR)$/;
    let cur = null;
    const clore = () => {
      if (!cur) return;
      const ch = [];
      cur.runs.forEach((r) => { for (const c of r.t.replace(/[\s ]+/g, " ")) ch.push({ c, z: r.z }); });
      const k2 = [];
      ch.forEach((x) => { if (x.c === " " && (!k2.length || k2.at(-1).c === " ")) return; k2.push(x); });
      while (k2.length && k2.at(-1).c === " ") k2.pop();
      let k = cur.k;
      const m = /^[•·▪◦‣●■–—*-] +/.exec(k2.map((x) => x.c).join(""));
      if (m) { k = "puce"; k2.splice(0, [...m[0]].length); }
      cur = null;
      if (!k2.length) return;
      const nb = {};
      k2.forEach((x) => { if (x.c !== " " && x.z) nb[x.z] = (nb[x.z] || 0) + 1; });
      out.push({ k, t: k2.map((x) => x.c).join(""), z: +Object.keys(nb).sort((a, b) => nb[b] - nb[a])[0] || 0, n: k2.length });
    };
    const genre = (el, k) => {
      const tag = el.tagName, cls = String(el.className || ""), st = el.getAttribute("style") || "";
      if (/^H[1-6]$/.test(tag)) return "titre";
      if (tag === "LI" || /MsoListParagraph/i.test(cls) || /mso-list:\s*l\d/i.test(st)) return "puce";
      if (/MsoTitle|MsoSubtitle|MsoHeading|Heading|Titre/i.test(cls)) return "titre";
      return k === "puce" || k === "titre" ? k : "p";
    };
    const tailleDe = (c, z) => {
      let v = taillePx("font-size:" + ((c.style && c.style.fontSize) || ""));
      if (!v) c.classList.forEach((x) => { if (tailles[x]) v = tailles[x]; });
      if (!v && c.tagName === "FONT" && c.getAttribute("size")) v = [10, 13, 16, 18, 24, 32, 48][Math.min(7, Math.max(1, parseInt(c.getAttribute("size"), 10) || 3)) - 1];
      return v || z;
    };
    const marche = (node, k, z) => {
      node.childNodes.forEach((c) => {
        if (c.nodeType === 3) { if (!cur) { if (!c.data.trim()) return; cur = { k, runs: [] }; } cur.runs.push({ t: c.data, z }); return; }
        if (c.nodeType !== 1) return;
        if (c.tagName === "BR") { const kk = cur ? cur.k : k; clore(); cur = { k: kk, runs: [] }; return; }
        const zz = tailleDe(c, z);
        if (BLOC.test(c.tagName)) { clore(); marche(c, genre(c, k), zz); clore(); return; }
        marche(c, k, zz);
      });
    };
    if (d.body) marche(d.body, "p", 0);
    clore();
    const poids = {};
    out.forEach((b) => { if (b.z && b.k !== "titre") poids[b.z] = (poids[b.z] || 0) + b.n; });
    const corps = +Object.keys(poids).sort((a, b) => poids[b] - poids[a])[0] || 0;
    return out.map((b) => ({ k: b.k === "titre" || (corps && b.k === "p" && b.z >= corps * 1.2 && b.t.length <= 120) ? "titre" : b.k, t: b.t }));
  }
  function depuisTexte(txt) {
    const t = (txt || "").replace(/\r\n?/g, "\n").replace(/ /g, " ").replace(/\t/g, " ");
    const out = [], puce = /^\s*[•·▪◦‣●■–—*-]\s+/, blancs = /\n[ ]*\n/.test(t);
    let cur = null;
    const pousser = (k, s) => { s = s.replace(/ {2,}/g, " ").trim(); if (s) out.push({ k, t: s }); };
    t.split("\n").forEach((l) => {
      const m = puce.exec(l);
      if (m) { if (cur) { pousser("p", cur); cur = null; } pousser("puce", l.slice(m[0].length)); return; }
      if (!l.trim()) { if (cur) { pousser("p", cur); cur = null; } return; }
      if (blancs) cur = cur ? cur + " " + l.trim() : l.trim(); else pousser("p", l);
    });
    if (cur) pousser("p", cur);
    return out;
  }
  function collerBlocs(blocs, plage) {
    const pl = plage || plageCourante();
    if (!pl) return;
    const avant = ilesVues();
    commit((n) => {
      let pos = pl.plie ? pl.deb : supprimer(n, pl.deb, pl.fin);
      if (!pos) return false;
      const presents = new Set(n.vue.map((b) => b.k));
      // Une rubrique se colle si la fiche ne l'a pas déjà ; elle revient avec son contenu.
      const liste = blocs.filter((b) => TX[b.k] || (ILE[b.k] && !presents.has(b.k) && ((b.k === "det" ? b.rows : b.items) || []).length)).map((b) => {
        if (TX[b.k]) return { id: ++NID, k: b.k === "accroche" ? "p" : b.k, t: b.t || "", saut: null };
        if (b.k === "det") n.info.details = clone(b.rows); else n.info.equipements = clone(b.items);
        return { id: ++NID, k: b.k, saut: null };
      });
      if (!liste.length) return false;
      let i = n.vue.findIndex((x) => x.id === pos.id), b = n.vue[i];
      if (!b) return false;
      if (!TX[b.k]) {
        const nb = neuf("p");
        if (pos.o) n.vue.splice(i + 1, 0, nb); else { nb.saut = b.saut; b.saut = null; n.vue.splice(i, 0, nb); }
        b = nb; i = n.vue.indexOf(nb); pos = { id: nb.id, o: 0 };
      }
      const L = b.t.length, tete = b.t.slice(0, pos.o), queue = b.t.slice(pos.o), premier = liste[0], dern = liste.at(-1);
      // Plusieurs paragraphes collés au bord d'un paragraphe plein : ils se posent à côté, sans le couper.
      if (L && (liste.length > 1 || !TX[premier.k]) && (pos.o === L || pos.o === 0)) {
        if (pos.o === L) n.vue.splice(i + 1, 0, ...liste);
        else { liste[0].saut = b.saut; b.saut = null; n.vue.splice(i, 0, ...liste); }
        if (TX[dern.k]) n.caret = { id: dern.id, o: dern.t.length };
        else if (pos.o === 0) n.caret = { id: b.id, o: 0 };
        else { const suite = n.vue.slice(n.vue.indexOf(dern) + 1).find((x) => TX[x.k]); n.caret = suite ? { id: suite.id, o: 0 } : { id: b.id, o: L }; }
        return;
      }
      if (liste.length === 1 && TX[premier.k]) {
        b.t = tete + premier.t + queue;
        if (!L) b.k = premier.k;
        n.caret = { id: b.id, o: pos.o + premier.t.length };
        return;
      }
      let reste = liste;
      if (TX[premier.k]) { b.t = tete + premier.t; if (!tete.length) b.k = premier.k; reste = liste.slice(1); }
      else b.t = tete;
      n.vue.splice(i + 1, 0, ...reste);
      const dernier = reste.at(-1);
      if (TX[dernier.k]) { const o = dernier.t.length; dernier.t += queue; n.caret = { id: dernier.id, o }; }
      else { const q = { id: ++NID, k: b.k === "titre" || b.k === "accroche" ? "p" : b.k, t: queue, saut: null }; n.vue.splice(n.vue.indexOf(dernier) + 1, 0, q); n.caret = { id: q.id, o: 0 }; }
      if (!b.t && !TX[premier.k]) { const j = n.vue.indexOf(b); if (b.saut && n.vue[j + 1]) n.vue[j + 1].saut = b.saut; n.vue.splice(j, 1); }
    });
    direRetrait(avant);
  }

  /* ─── Les pages ───
     Les feuilles (520 × 735) sont vides : le texte vient de la couche, posée sur la page 2 aux marges du PDF. placer()
     pousse en haut de sa feuille le bloc qui ouvre chaque page : là où la carte du vrai PDF le met (POST …/fiche/apercu),
     sinon là où les hauteurs mesurées le mettent, le temps que la mise en page revienne. */
  const capitales = (t) => String(t || "").toLocaleUpperCase(FP.ed && FP.ed.langue === "en" ? "en" : "fr");
  const MOTS = { fr: { equipements: "Équipements et prestations", contact: "Votre contact", tel: "Tél." }, en: { equipements: "Amenities", contact: "Your contact", tel: "Tel." } };
  const pied = (ed, n) => `<div class="fp-pied">${ed.version === "marque" ? '<span class="fp-marque">FOUR SEASONS PROPERTIES</span>' : "<span></span>"}<span></span><span>${String(n).padStart(2, "0")}</span></div>`;
  function contactHtml(ed) {
    const c = ed.info.contact || {}, mots = MOTS[ed.langue === "en" ? "en" : "fr"];
    const lignes = [c.email, c.telephone && `${mots.tel} ${c.telephone}`, c.site].filter(Boolean);
    return `<div class="fp-tt">${esc(capitales(mots.contact))}</div><div class="fp-tc">${esc(c.nom || "")}</div>${c.fonction ? `<p class="fp-cf">${esc(c.fonction)}</p>` : ""}${lignes.map((l) => `<p class="fp-cl">${esc(l)}</p>`).join("")}`;
  }
  // Une rubrique, en morceaux quand la carte la coupe d'une page à l'autre ; sa barre dans la marge.
  function ileHtml(ed, id, k, morceaux) {
    const mots = MOTS[ed.langue === "en" ? "en" : "fr"];
    let parts;
    if (k === "det") {
      const l = morceaux && morceaux.length ? morceaux : [{ rows: ed.info.details.map((_, i) => i) }];
      // Chaque ligne garde son rang dans ed.info.details (m.rows) : elle se choisit, s'écrit sur place, se retire seule.
      const e = ed.ligneEd && ed.ligneEd.id === id ? ed.ligneEd : null;
      const ligne = (i) => { const [a, b] = ed.info.details[i];
        return e && e.i === i ? `<div class="fp-tr fp-tr-ed" data-i="${i}"><input class="fp-tr-champ" data-champ="0" value="${esc(e.a0)}" aria-label="Libellé" autocomplete="off" spellcheck="false"><input class="fp-tr-champ" data-champ="1" value="${esc(e.b0)}" aria-label="Valeur" autocomplete="off" spellcheck="false"></div>`
          : `<div class="fp-tr" data-a="fp-ligne" data-v="${i}" data-i="${i}"><span>${esc(a)}</span><span>${esc(b)}</span></div>`; };
      parts = l.map((m) => m.rows.filter((i) => ed.info.details[i]).map(ligne).join(""));
    } else {
      const l = morceaux && morceaux.length ? morceaux : [{ titre: true, items: ed.info.equipements.map((_, i) => i) }];
      parts = l.map((m) => `${m.titre ? `<div class="fp-tt">${esc(capitales(mots.equipements))}</div>` : ""}${m.items.length ? `<div class="fp-teq">${m.items.map((i) => ed.info.equipements[i]).filter((t) => t != null).map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : ""}`);
    }
    return `${parts.map((p, i) => `<div class="fp-ile-part" data-part="${i}">${p}</div>`).join("")}<div class="fp-ile-barre" role="toolbar" aria-label="${esc(NOMS[k])}"><button type="button" class="fp-ile-glisse" data-glisse="${id}" aria-label="Déplacer" title="Déplacer">${I.poignee}</button><span class="fp-ile-sep"></span><button type="button" class="fp-ile-retirer" data-a="fp-ile-retirer" data-v="${id}" aria-label="Retirer" title="Retirer">${I.corbeille}</button></div>`;
  }
  const groupesPhotos = (ed) => { const l = []; for (let i = 1; i < ed.ph.liste.length; i += 2) l.push([i, i + 1].filter((k) => k < ed.ph.liste.length)); return l; };
  // La carte du vrai PDF, lue sur le flux : quel bloc ouvre chaque page (et de combien la suite d'un bloc coupé le
  // descend), sur quelle page est chaque bloc, en quels morceaux chaque rubrique se coupe.
  function lireCarte(m, dans) {
    const P = { debuts: new Map(), parts: new Map(), pageDe: new Map(), morceaux: new Map(), n: m.texte.length, photos: m.photos };
    m.texte.forEach((pg, j) => {
      let dy = 0, premier = true;
      pg.blocs.forEach((e) => {
        if (!dans.has(e.id)) return;
        if (e.rows || e.items) {
          const l = P.morceaux.get(e.id) || [];
          l.push(e.rows ? { rows: e.rows } : { titre: !!e.titreEq, items: e.items });
          P.morceaux.set(e.id, l);
          if (l.length > 1) {
            if (premier && j > 0) { if (!P.parts.has(e.id)) P.parts.set(e.id, []); P.parts.get(e.id).push({ part: l.length - 1, j }); }
            premier = false;
            return;
          }
        } else if (e.suite) { if (premier) dy += e.h != null ? (e.h * 520) / 595.28 : 0; return; }
        if (!P.pageDe.has(e.id)) P.pageDe.set(e.id, j + 2);
        if (premier && j > 0) P.debuts.set(e.id, { j, dy });
        premier = false;
      });
    });
    return P;
  }
  // Sans carte : un bloc qui ne tient plus passe à la page suivante ; un titre ne reste pas seul en bas de page ; une
  // nouvelle page ouvre une page.
  function pagesMesurees(flux, ed) {
    const P = { debuts: new Map(), parts: new Map(), pageDe: new Map(), morceaux: new Map(), n: 1, photos: groupesPhotos(ed) };
    let j = 0, used = 0;
    flux.forEach((x, i) => {
      const h = x.el.offsetHeight;
      let besoin = h;
      if (x.k === "titre") { const s = flux[i + 1]; if (s && !s.saut) besoin += Math.min(s.el.offsetHeight, 40); }
      if (used > 0 && (x.saut || used + besoin > H_PAGE)) { j++; used = 0; P.debuts.set(x.id, { j, dy: 0 }); }
      P.pageDe.set(x.id, j + 2);
      used += h;
    });
    P.n = j + 1;
    return P;
  }
  const carteValide = (ed) => { const c = ed.compo; return c && c.cle === cleCompo(ed) && Array.isArray(c.carte) ? depuisCarte(ed, { carte: c.carte, ref: serialiser(ed.doc).ref }) : null; };
  // Avant la première mesure : la carte si elle vaut, sinon la coupe approchée.
  function pagesEstimees(ed) {
    const m = carteValide(ed) || approchee(ed);
    return { debuts: new Map(), parts: new Map(), pageDe: new Map(), morceaux: new Map(), n: m.texte.length, photos: m.photos, forcees: new Map() };
  }
  const nbPages = (ed) => { const P = ed.pag || pagesEstimees(ed); return 1 + P.n + P.photos.length; };
  const sigFeuilles = (ed, P) => JSON.stringify([P.n, [...(P.forcees || new Map())], P.photos, ed.version, ed.ph.liste]);
  function feuillesHtml(ed, P) {
    const out = [], forcees = P.forcees || new Map();
    for (let j = 0; j < P.n; j++) {
      const no = j + 2;
      if (j > 0 && forcees.has(j)) out.push(`<div class="fp-entre"><span>Nouvelle page ici</span><button type="button" class="fp-outil" data-a="fp-saut-retirer" data-v="${forcees.get(j)}">Retirer</button></div>`);
      out.push(`<div class="fp-pg fp-pg-texte" id="page-${no}" data-a="fp-fond">${pied(ed, no)}</div>`);
    }
    P.photos.forEach((l, k) => {
      const no = P.n + 2 + k;
      out.push(`<div class="fp-pg" id="page-${no}">${l.map((j) => ed.ph.liste[j]).filter(Boolean).map((src) => `<div class="fp-photo" data-a="fp-photo-page" data-v="${ed.ph.liste.indexOf(src)}">${photo(src)}</div>`).join("")}${pied(ed, no)}</div>`);
    });
    return out.join("");
  }
  function majFeuilles(ed, P) {
    const pages = document.getElementById("fp-pages"), sig = sigFeuilles(ed, P);
    if (!pages || pages.dataset.feuilles === sig) return;
    pages.dataset.feuilles = sig;
    [...pages.children].forEach((el) => { if (el.id !== "page-1" && el !== W.couche) el.remove(); });
    W.couche.insertAdjacentHTML("beforebegin", feuillesHtml(ed, P));
    marquerPhotos(pages);
  }
  function placer() {
    const ed = FP.ed, h = W.hote, co = W.couche, pages = document.getElementById("fp-pages");
    if (!ed || !h || !co || !co.isConnected || !pages || W.ed !== ed) return;
    const m = carteValide(ed);
    // Le flux : les paragraphes et les places des rubriques, puis le contact ; sans les marges d'avant.
    const ct = co.querySelector("#fp-contact");
    const flux = [...h.children].map((el) => ({ el, id: +el.dataset.bid, k: el.dataset.k, saut: el.dataset.saut === "1" }));
    if (!ct.hidden) flux.push({ el: ct, id: -1, k: "contact", saut: false });
    flux.forEach((x) => { if (x.el.style.marginTop) x.el.style.marginTop = ""; });
    const P = m ? lireCarte(m, new Set(flux.map((x) => x.id))) : null;
    // Les rubriques : leurs morceaux, leur hauteur dans la zone.
    flux.forEach((x) => {
      if (!ILE[x.k]) return;
      const el = ileEl(x.id);
      if (!el) return;
      const html = ileHtml(ed, x.id, x.k, P && P.morceaux.get(x.id));
      if (el.__html !== html) {
        const ecrit = ed.ligneEd && ed.ligneEd.id === x.id ? champsLigne(el) : null;
        el.innerHTML = html; el.__html = html; majLignes(el);
        if (ecrit) remettreChamps(el, ecrit);
      }
      el.querySelectorAll(".fp-ile-part").forEach((p) => { if (p.style.marginTop) p.style.marginTop = ""; });
      x.ile = el;
      x.el.style.height = el.offsetHeight + "px";
    });
    const Q = P || pagesMesurees(flux, ed);
    // Une nouvelle page posée sur un paragraphe vide, que le PDF n'a pas : c'est lui qui ouvre la page.
    if (P) flux.forEach((x, i) => {
      if (!x.saut || P.debuts.has(x.id)) return;
      let k = i + 1;
      while (k < flux.length && !P.pageDe.has(flux[k].id)) k++;
      const y = flux[k];
      if (y && !y.saut && P.debuts.has(y.id)) { P.debuts.set(x.id, P.debuts.get(y.id)); P.debuts.delete(y.id); }
    });
    Q.forcees = new Map();
    Q.debuts.forEach((d, id) => { const x = flux.find((y) => y.id === id); if (x && x.saut) Q.forcees.set(d.j, id); });
    majFeuilles(ed, Q);
    const p2 = pages.querySelector("#page-2");
    if (!p2) return;
    // La marge du PDF : 42 pt à gauche ; la première ligne de base à 56 pt du haut (HAUT de fiche.typ, plus 9,4 pt).
    co.style.left = p2.offsetLeft + 36.69 + "px";
    co.style.top = p2.offsetTop + 39.5 + "px";
    const feuilles = [...pages.querySelectorAll(".fp-pg-texte")];
    const haut = (j) => (feuilles[j] ? feuilles[j].offsetTop - p2.offsetTop : j * 759);
    // Les débuts de page, dans l'ordre du texte : chaque marge se mesure après celles d'avant. En haut d'une page, le PDF
    // ne garde pas l'écart d'avant : un intertitre ou une rubrique y commence au bord, sans sa marge du haut.
    const bord = (x) => parseFloat(getComputedStyle(x.ile || x.el).paddingTop) || 0;
    flux.forEach((x, i) => {
      const d = Q.debuts.get(x.id);
      if (d && d.j > 0) x.el.style.marginTop = Math.max(0, haut(d.j) + d.dy - x.el.offsetTop) - (d.dy ? 0 : bord(x)) + "px";
      else if (i === 0 && bord(x)) x.el.style.marginTop = -bord(x) + "px";
      if (!x.ile) return;
      x.ile.style.top = x.el.offsetTop + "px";
      (Q.parts.get(x.id) || []).forEach(({ part, j }) => {
        const p = x.ile.querySelector(`.fp-ile-part[data-part="${part}"]`);
        if (p) p.style.marginTop = Math.max(0, haut(j) - (x.el.offsetTop + p.offsetTop)) + "px";
      });
      x.el.style.height = x.ile.offsetHeight + "px";
    });
    ed.pag = Q;
    const n = 1 + Q.n + Q.photos.length;
    document.querySelectorAll(".fp-nbp").forEach((el) => { const t = nbPagesTexte(n); if (el.textContent !== t) el.textContent = t; });
    majAjouter();
  }
  // La couverture du vrai PDF (gabarit Typst du socle, fiche.typ) : sur la photo, le logo en version de marque, la mention
  // confidentielle puis l'adresse en petites capitales blanches ; dessous, le titre, les chiffres clés (quatre au plus, sur
  // une rangée, un filet entre deux cases, le nombre puis son unité), un filet et le prix à droite. Pas de pied de page.
  function couvHtml(ed) {
    const tf = ed.doc.find((b) => b.k === "titreFiche"), c0 = ed.ph.liste[0];
    const titreEdition = !tel() && tf && ed.edite === tf.id;
    const chiffres = (ed.info.chiffres || []).slice(0, 4);
    const caseChiffre = (c) => { const v = net(c.valeur), [, nombre, unite] = /^(\d(?:[\d’',. ]*\d)?)\s*(.*)$/.exec(v) || [null, v, ""];
      return `<div class="fp-couv-case"><span class="fp-couv-lib">${esc(capitales(c.libelle))}</span><span class="fp-couv-val"><strong class="fp-couv-chiffre">${esc(nombre.trim())}</strong>${unite ? `<span class="fp-couv-unite">${esc(unite)}</span>` : ""}</span></div>`; };
    return `<div class="fp-pg fp-pg-couv" id="page-1"><div class="fp-couv-photo" data-a="fp-photo-page" data-v="0">${photo(c0, true)}<span class="fp-couv-voile"></span>${ed.version === "marque" ? '<span class="fp-couv-voile-haut"></span><img class="fp-couv-logo" src="/images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg" alt="">' : ""}<div class="fp-couv-sur">${ed.info.confidentiel ? `<small class="fp-couv-conf">${esc(capitales(ed.info.confidentiel))}</small>` : ""}${ed.info.adresse ? `<small class="fp-couv-lieu">${esc(capitales(ed.info.adresse))}</small>` : ""}</div></div>
      <div class="fp-couv-tx"><div class="fp-couv-tz" data-a="fp-bloc" data-v="${tf ? tf.id : ""}">${titreEdition ? `<textarea id="ed-texte" class="fp-ed fp-couv-titre" rows="1" aria-label="Titre de la fiche">${esc(ed.texte)}</textarea>` : `<div class="fp-couv-titre">${esc(tf ? tf.t : "")}</div>`}</div>
      ${chiffres.length ? `<div class="fp-couv-chiffres" style="--fp-cases:${chiffres.length}">${chiffres.map(caseChiffre).join("")}</div>` : ""}<div class="fp-couv-bas"><em class="fp-couv-prix">${esc(net(ed.info.prix || ""))}</em></div></div></div>`;
  }

  /* ─── L'éditeur, sur ordinateur ─── */
  const langueBtns = (ed) => `<div class="fp-langue" role="group" aria-label="Langue">${[["fr", "Français"], ["en", "Anglais"]].map(([l, n]) => `<button type="button" data-a="fp-langue" data-v="${l}" aria-pressed="${ed.langue === l}">${n}</button>`).join("")}</div>`;
  // La version de la fiche (avec coordonnées ou anonyme), sur ordinateur comme sur iPhone : l'aperçu la suit, et
  // Télécharger la propose d'abord.
  const versionBtns = (ed) => `<div class="choix-groupe petit fp-version" role="group" aria-label="Version">${[["marque", "Avec coordonnées"], ["anonyme", "Anonyme"]].map(([v, l]) => `<button type="button" data-a="fp-version" data-v="${v}" aria-pressed="${ed.version === v}">${l}</button>`).join("")}</div>`;
  const etatDoc = (ed) => `<span class="fp-etat-doc">${ed.alix ? ALIX : ""}${!ed.chargement && !ed.erreurLecture && ed.brouillon && !ed.vide ? BROUILLON_PUCE : ""}</span>`;
  const statutHtml = (ed) => (ed.statut === "attente" ? '<span class="fp-statut">Mise en page…</span>' : "");
  const statut = (ed) => `<span class="fp-statut-place" role="status">${statutHtml(ed)}</span>`;
  const nbPagesTexte = (n) => pluriel(n, "page", "pages");
  const erreurCompo = (ed) => (ed.erreurCompo ? `<div class="fp-erreur" role="alert"><span>${esc(ed.erreurCompo)}</span><button type="button" class="btn btn-blanc" data-a="fp-recomposer">Réessayer</button></div>` : "");
  const desactiveEnr = (ed) => ed.chargement || ed.vide || ed.enr || !!ed.erreurLecture || (ed.enregistree && !modifie(ed));
  const pret = (ed) => !ed.chargement && !ed.vide && !ed.erreurLecture;
  // Titre, Texte, Puces : la forme des paragraphes où est le curseur. Les boutons ne prennent pas le focus.
  function ruban(ed) {
    const f = ed.fmt || {}, off = !f.ok || !plageMemo();
    return `<div class="fp-ruban" id="fp-ruban" role="toolbar" aria-label="Mise en forme"><div class="choix-groupe petit" role="group" aria-label="Paragraphe">${[["titre", "Titre"], ["p", "Texte"], ["puce", "Puces"]].map(([k, l]) => `<button type="button" data-a="fp-forme" data-v="${k}" aria-pressed="${!off && f.k === k}"${off ? " disabled" : ""}>${l}</button>`).join("")}</div></div>`;
  }
  function majRuban() {
    const ed = FP.ed, r = document.getElementById("fp-ruban");
    if (!ed || !r) return;
    const f = ed.fmt || {}, off = !f.ok || !plageMemo();
    r.querySelectorAll('[data-a="fp-forme"]').forEach((b) => { b.disabled = off; b.setAttribute("aria-pressed", String(!off && f.k === b.dataset.v)); });
    // aria-disabled et non disabled : le clic sur le bouton éteint passe encore par le mousedown qui garde le curseur.
    document.querySelectorAll('[data-a="fp-saut-page"]').forEach((b) => { b.setAttribute("aria-disabled", String(sautInutile())); });
  }
  // Les boutons qui suivent le document, sans redessiner l'écran.
  function majOutils() {
    const ed = FP.ed;
    if (!ed) return;
    document.querySelectorAll('[data-a="fp-annuler"]').forEach((b) => { b.disabled = !ed.past.length; });
    document.querySelectorAll('[data-a="fp-retablir"]').forEach((b) => { b.disabled = !ed.fut.length; });
    document.querySelectorAll('[data-a="fp-enregistrer"]').forEach((b) => { b.disabled = desactiveEnr(ed); });
    majStatut(); majRuban(); majIles(); majAjouter();
  }
  function majStatut() {
    const ed = FP.ed;
    if (!ed) return;
    const html = statutHtml(ed);
    document.querySelectorAll(".fp-statut-place").forEach((el) => { if (el.innerHTML !== html) el.innerHTML = html; });
    // La carte revenue sans erreur : le bandeau d'erreur de mise en page s'en va.
    if (!ed.erreurCompo) document.querySelectorAll("#fp-defile > .fp-erreur").forEach((el) => el.remove());
  }
  function scene(ed) {
    if (ed.erreurLecture) return `<div class="fp-insp-vide" role="alert"><b>La fiche n’a pas pu être lue.</b><button type="button" class="btn btn-blanc" data-a="fp-relire" style="margin-top:16px">Réessayer</button></div>`;
    if (ed.chargement) return '<div class="fp-insp-vide"><span class="fp-roue" style="display:inline-block"></span></div>';
    if (ed.vide) return `<div class="fp-insp-vide">${ed.traduction ? '<button type="button" class="btn" disabled>Traduction…</button>' : '<button type="button" class="btn" data-a="fp-traduire">Traduire</button>'}</div>`;
    const P = ed.pag || pagesEstimees(ed);
    return `${erreurCompo(ed)}<div class="fp-pages" id="fp-pages" data-feuilles="${esc(sigFeuilles(ed, P))}">${couvHtml(ed)}${feuillesHtml(ed, P)}<div id="fp-couche-place"></div></div>`;
  }
  function vueBureau(ed) {
    const ok = pret(ed), n = ok ? nbPages(ed) : 0;
    return `<div class="fp-ecran"><div class="fp-tete">
      <button type="button" class="fp-retour" data-a="fp-retour">← Fiches PDF</button>
      ${langueBtns(ed)}<span class="fp-espace"></span>
      <div class="fp-annuler-retablir"><button type="button" class="fp-rond" data-a="fp-annuler" aria-label="Annuler" title="Annuler"${ed.past.length ? "" : " disabled"}>${I.annuler}</button><button type="button" class="fp-rond" data-a="fp-retablir" aria-label="Rétablir" title="Rétablir"${ed.fut.length ? "" : " disabled"}>${I.retablir}</button></div>
      <button type="button" class="btn btn-blanc" id="fp-pdf-bouton" data-a="fp-pdf" aria-expanded="${!!ed.pdf}"${ok ? "" : " disabled"}>Télécharger</button>
      <button type="button" class="btn" data-a="fp-enregistrer"${desactiveEnr(ed) ? " disabled" : ""}>Enregistrer</button></div>
      <div class="fp-corps"><div class="fp-scene">
        <div class="fp-pages-tete"><div class="fp-pages-g">${etatDoc(ed)}${statut(ed)}</div>${ok ? ruban(ed) : ""}<div class="fp-pages-d">${ok ? `<span class="fp-nbp">${nbPagesTexte(n)}</span>` : ""}
          ${versionBtns(ed)}</div></div>
        <div class="fp-defile" id="fp-defile" data-defile>${scene(ed)}</div>
      </div>${ok ? panneau(ed) : '<aside class="fp-insp"></aside>'}</div>${ed.pdf ? panneauPdf(ed) : ""}${visionneuse()}</div>`;
  }

  /* ─── Le panneau de droite : Ajouter, Photos ─── */
  const peutReprendre = (ed) => ed.enregistree || modifie(ed);
  function panneau(ed) {
    const ong = [["ajouter", "Ajouter"], ["photos", "Photos"]];
    const corps = ed.panneau === "photos" ? `<div class="fp-insp-corps fp-ph-corps">${voletPhotos(ed, false)}</div>` : `<div class="fp-insp-corps" id="fp-ajouter">${voletAjouter(ed)}</div>`;
    return `<aside class="fp-insp"><div class="fp-onglets" role="tablist">${ong.map(([k, n]) => `<button type="button" role="tab" aria-selected="${ed.panneau === k}" data-a="fp-onglet" data-v="${k}">${n}</button>`).join("")}</div>${corps}</aside>`;
  }
  // Les rubriques (là où est le curseur ; déjà dans la fiche : leur page) et le saut de page.
  function voletAjouter(ed) {
    const vis = plier(ed), P = ed.pag;
    const rub = [["det", "Tableau des détails"], ["equip", "Équipements et prestations"]].map(([k, lib]) => {
      const b = vis.find((x) => x.k === k);
      if (!b && !((ed.reserve && ed.reserve[k === "det" ? "details" : "equipements"]) || []).length) return "";
      const page = b && P ? P.pageDe.get(b.id) : null;
      const aria = b ? (page ? `${lib}, page ${page}` : lib) : `Ajouter : ${lib}`;
      return `<button type="button" class="fp-el${b && ed.ile === b.id ? " fp-el-sel" : ""}"${b ? ` data-ile="${b.id}"` : ""} data-a="fp-rubrique" data-v="${k}" aria-label="${aria}"><span class="fp-el-ic">${I[k]}</span><span class="fp-el-txt"><span class="fp-el-lib">${lib}</span>${b && page ? `<span class="fp-el-ou">${I.cochePetit}Page ${page}</span>` : ""}</span>${b ? "" : `<span class="fp-el-plus">${I.plusPetit}</span>`}</button>`;
    }).join("");
    return `${rub ? `<section><h3 class="fp-h">Rubriques</h3><div class="fp-el-liste">${rub}</div></section>` : ""}<section><h3 class="fp-h">Page</h3><div class="fp-el-liste"><button type="button" class="fp-el" data-a="fp-saut-page" aria-label="Ajouter un saut de page" aria-disabled="${sautInutile()}"><span class="fp-el-ic">${I.saut}</span><span class="fp-el-txt"><span class="fp-el-lib">Saut de page</span></span><span class="fp-el-plus">${I.plusPetit}</span></button></div></section>${peutReprendre(ed) ? '<button type="button" class="fp-lien fp-reprendre" data-a="fp-reprendre">Reprendre la fiche du site</button>' : ""}`;
  }
  function majAjouter() {
    const ed = FP.ed, el = document.getElementById("fp-ajouter");
    if (!ed || !el) return;
    const html = voletAjouter(ed);
    if (el.__html !== html) { el.innerHTML = html; el.__html = html; }
  }

  /* ─── Photos ─── */
  function voletPhotos(ed, telephone) {
    const liste = ed.phApercu || ed.ph.liste, glisse = ed.phGlisse;
    const sel = ed.phSel != null && ed.ph.liste.includes(ed.phSel) ? ed.phSel : null, i = sel ? ed.ph.liste.indexOf(sel) : -1;
    return `<div class="fp-ph-volet${telephone ? " tel" : ""}">${glisse ? `<div class="fp-ph-fantome" id="ph-fantome">${photo(glisse)}</div>` : ""}
      <div class="fp-ph-grille" id="fp-ph-grille">${liste.map((src, k) => `<button type="button" class="fp-ph${k === 0 ? " couv" : ""}${glisse === src ? " trou" : ""}${glisse ? " en-glisse" : ""}" data-photo="${esc(src)}" data-a="fp-ph-choisir" aria-pressed="${sel === src}" aria-label="${k === 0 ? "Photo 1, couverture" : "Photo " + (k + 1)}">${photo(src)}<span class="fp-ph-no">${k + 1}</span>${k === 0 ? '<span class="fp-ph-couv">Couverture</span>' : ""}</button>`).join("")}</div>
      ${sel ? `<div class="fp-ph-actions"><span class="fp-ph-nom">${i === 0 ? "Photo 1, la couverture" : "Photo " + (i + 1)}</span><div class="fp-deux">${act("fp-ph-bouger", -1, I.gauche, "Avant", i <= 0)}${act("fp-ph-bouger", 1, I.droite, "Après", i >= ed.ph.liste.length - 1)}</div>${act("fp-ph-grand", null, I.grand, "Voir en grand")}${i > 0 ? act("fp-ph-couverture", null, I.couv, "Mettre en couverture") : ""}${act("fp-ph-retirer", null, I.fermer, "Retirer de la fiche")}</div>` : ""}
      <div class="fp-ph-ajout">${ed.phEnvoi ? '<button type="button" class="btn btn-blanc fp-plein" disabled>Envoi de la photo…</button>' : '<button type="button" class="btn btn-blanc fp-plein" data-a="fp-ph-ajouter">+ Ajouter une photo</button>'}</div>
      ${ed.ph.retirees.length ? `<div class="fp-ph-ret"><div class="fp-ph-titre">Retirées de la fiche</div>${ed.ph.retirees.map((src) => `<div class="fp-ph-ret-l"><span class="fp-ph-mini">${photo(src)}</span><button type="button" class="btn btn-blanc fp-petit" data-a="fp-ph-remettre" data-v="${esc(src)}">Remettre</button></div>`).join("")}</div>` : ""}</div>`;
  }
  // La visionneuse : plein écran sur fond blanc, « 2 / 6 », les flèches, Fermer (comme la maquette : pas de Retirer ici).
  function visionneuse() {
    const v = FP.vis, ed = FP.ed;
    if (!v || !ed) return "";
    const l = ed.ph.liste, i = Math.min(v.i, l.length - 1);
    return `<div class="fp-vis" role="dialog" aria-modal="true" aria-label="Photos"><div class="fp-vis-haut"><span>${i + 1} / ${l.length}</span><span class="fp-espace"></span><button type="button" class="fp-vis-btn rond" data-a="fp-vis-fermer" aria-label="Fermer">${I.fermer}</button></div>
      <div class="fp-vis-scene"><button type="button" class="fp-vis-fl" data-a="fp-vis-pas" data-v="-1" aria-label="Précédente"${i <= 0 ? " disabled" : ""}>${I.gauche}</button><div class="fp-vis-media"><img src="${esc(l[i])}" alt=""></div><button type="button" class="fp-vis-fl" data-a="fp-vis-pas" data-v="1" aria-label="Suivante"${i >= l.length - 1 ? " disabled" : ""}>${I.droite}</button></div></div>`;
  }

  const act = (a, v, icone, texte, off) => `<button type="button" class="fp-act" data-a="${a}"${v != null ? ` data-v="${v}"` : ""}${off ? " disabled" : ""}>${icone}${texte}</button>`;

  /* ─── Télécharger le PDF ─── */
  // Le panneau sous Télécharger (ordinateur) ; sur iPhone, le même contenu dans une feuille (feuillePdf).
  // Comme la maquette (panneau_pdf de gen.py) : la tête seulement pour le choix ; attente, prêt et échec n'ont qu'un lien
  // « Fermer » centré en bas.
  const panneauPdf = (ed) => (tel() ? "" : `<div class="fp-pdf" id="fp-pdf" role="dialog" aria-modal="true" aria-label="Télécharger le PDF">${panneauPdfContenu(ed)}</div>`);
  function panneauPdfContenu(ed) {
    const t = tel(), p = ed.pdf;
    const tete = p.etape === "choix" ? `<div class="fp-pdf-tete"><h2${t ? ' aria-hidden="true"' : ""}>Télécharger le PDF</h2><button type="button" class="fp-fermer" data-a="fp-pdf-fermer" aria-label="Fermer">${I.fermer}</button></div>` : "";
    return tete + panneauPdfCorps(ed, p, t);
  }
  const lienFermerPdf = '<button type="button" class="fp-lien fp-centre" data-a="fp-pdf-fermer">Fermer</button>';
  function panneauPdfCorps(ed, p, t) {
    if (p.etape === "attente") return `<div class="fp-pdf-etat" role="status"><span class="fp-roue" aria-hidden="true"></span><b>Préparation du PDF…</b></div>${lienFermerPdf}`;
    if (p.etape === "pret") return `<div class="fp-pdf-etat" role="status"><span class="fp-pdf-ok" aria-hidden="true">${I.coche}</span><b>Le PDF est prêt.</b></div>${t ? '<button type="button" class="btn fp-plein" data-a="fp-pdf-partager">Partager</button><button type="button" class="btn btn-blanc fp-plein" data-a="fp-pdf-ouvrir">Ouvrir le PDF</button>' : '<button type="button" class="btn fp-plein" data-a="fp-pdf-ouvrir">Ouvrir le PDF</button>'}${lienFermerPdf}`;
    if (p.etape === "echec") return `<div class="fp-pdf-etat" role="alert"><b>Le PDF n’a pas pu être préparé.</b><p>Réessayez dans un instant.</p></div><button type="button" class="btn fp-plein" data-a="fp-pdf-lancer" data-v="0">Réessayer</button>${lienFermerPdf}`;
    // La version (avec coordonnées ou anonyme) se choisit une fois, dans la barre de l'éditeur (Greg, 21.12.2026).
    const mod = modifie(ed);
    return `<div class="fp-pdf-lab">Langue</div><div class="choix-groupe petit" role="group" aria-label="Langue">${[["fr", "Français"], ["en", "Anglais"]].map(([l, n]) => `<button type="button" data-a="fp-pdf-choix" data-v="langue:${l}" aria-pressed="${p.langue === l}">${n}</button>`).join("")}</div>
      ${mod ? '<button type="button" class="btn fp-plein" data-a="fp-pdf-lancer" data-v="1">Enregistrer et télécharger</button>' : '<button type="button" class="btn fp-plein" data-a="fp-pdf-lancer" data-v="0">Télécharger le PDF</button>'}`;
  }
  function ouvrirPdf() {
    const ed = FP.ed;
    if (!ed) return;
    if (ed.edite != null) validerTexte(false);
    if (ed.ligneEd) validerLigne(false);
    // Un PDF en préparation n'est repris que s'il est de la langue et de la version de la fiche : sinon, le choix.
    const a = FP.pdfAttente;
    ed.pdf = a && a.slug === ed.slug && a.choix.langue === ed.langue && a.choix.version === ed.version ? { ...a.choix, etape: "attente" } : { etape: "choix", langue: ed.langue, version: ed.version };
    if (tel()) return feuillePdf();
    dessiner();
  }
  function feuillePdf() {
    const ed = FP.ed;
    fenetre({ titre: "Télécharger le PDF", cls: "feuille fp-feuille fp-pdf-feuille", corps: `<div class="fp-pdf tel">${panneauPdfContenu(ed)}</div>`, pied: "" });
  }
  function redessinerPdf() {
    const ed = FP.ed;
    if (!ed || !ed.pdf) return;
    if (tel()) { if (!$("#voile").hidden && $("#voile .fp-pdf-feuille")) feuillePdf(); return; }
    dessiner();
  }
  function lancerPdf(enregistrerAvant) {
    const ed = FP.ed;
    if (!ed || !ed.pdf) return;
    const choix = { langue: ed.pdf.langue, version: ed.pdf.version };
    const partir = () => {
      const lien = `/api/gestion/annonces/${encodeURIComponent(ed.slug)}/pdf?version=${choix.version}&langue=${choix.langue}`;
      // Un PDF lancé ensuite (autre langue, autre version) prend la place : la réponse de celui-ci ne s'affiche plus.
      const attente = { slug: ed.slug, choix };
      FP.pdfAttente = attente;
      if (ed.pdf) ed.pdf = { ...choix, etape: "attente" };
      redessinerPdf();
      fetch(lien, { credentials: "same-origin" }).then(async (r) => {
        if (r.status === 401) { location.href = "/gestion/connexion"; return; }
        if (!r.ok) throw new Error();
        const nom = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") || "")?.[1] || "fiche.pdf";
        const blob = await r.blob();
        if (FP.pdfAttente !== attente) return;
        FP.pdfPret = { url: URL.createObjectURL(blob), nom, fichier: new File([blob], nom, { type: "application/pdf" }) };
        FP.pdfAttente = null;
        const ouvert = FP.ed === ed && ed.pdf && ed.pdf.etape === "attente";
        if (ouvert) { ed.pdf = { ...choix, etape: "pret" }; redessinerPdf(); }
        else toast("Le PDF est prêt.", { libelle: tel() && navigator.share ? "Partager" : "Ouvrir", faire: () => ouvrirPdfPret(tel()) });
      }).catch(() => {
        if (FP.pdfAttente !== attente) return;
        FP.pdfAttente = null;
        if (FP.ed === ed && ed.pdf) { ed.pdf = { ...choix, etape: "echec" }; redessinerPdf(); }
        else toast("Le PDF n’a pas pu être préparé.");
      });
    };
    if (enregistrerAvant) enregistrer(partir); else partir();
  }
  function ouvrirPdfPret(partager) {
    const p = FP.pdfPret;
    if (!p) return;
    if (partager && navigator.share && navigator.canShare && navigator.canShare({ files: [p.fichier] })) { navigator.share({ files: [p.fichier], title: p.nom }).catch(() => {}); return; }
    const a = document.createElement("a");
    a.href = p.url; a.target = "_blank"; a.rel = "noopener";
    if (tel()) a.download = p.nom;
    document.body.append(a); a.click(); a.remove();
  }
  function placerPdf() {
    const el = document.getElementById("fp-pdf"), b = document.getElementById("fp-pdf-bouton");
    if (!el || !b) return;
    const r = b.getBoundingClientRect();
    el.style.top = Math.round(r.bottom + 8) + "px";
    el.style.left = Math.round(Math.max(8, Math.min(innerWidth - el.offsetWidth - 8, r.right - el.offsetWidth))) + "px";
  }

  /* ─── L'iPhone ─── */
  function vueTelephone(ed) {
    const ok = pret(ed), n = ok ? nbPages(ed) : 0;
    let calque = "";
    if (ed.plein === "ajouter" && ok) calque = pleinAjouter(ed);
    if (ed.plein === "photos" && ok) calque = pleinPhotos(ed);
    if (ed.edTel) calque += editeurTel(ed);
    if (ed.tableauTel) calque += editeurTableauTel(ed);
    return `<div class="fp-ecran"><div class="fp-tel-tete"><button type="button" class="fp-retour" data-a="fp-retour">← Fiches PDF</button><span class="fp-espace"></span>${langueBtns(ed)}</div>
      <div class="fp-tel-pages" id="fp-defile" data-defile>${ok ? `<div class="fp-tel-ruban">${ruban(ed)}<div class="fp-annuler-retablir"><button type="button" class="fp-rond" data-a="fp-annuler" aria-label="Annuler" title="Annuler"${ed.past.length ? "" : " disabled"}>${I.annuler}</button><button type="button" class="fp-rond" data-a="fp-retablir" aria-label="Rétablir" title="Rétablir"${ed.fut.length ? "" : " disabled"}>${I.retablir}</button></div></div><div class="fp-tel-outils">${etatDoc(ed)}${versionBtns(ed)}<div class="fp-tel-outils-l"><button type="button" class="btn btn-blanc fp-petit" data-a="fp-plein" data-v="ajouter">Ajouter</button><button type="button" class="btn btn-blanc fp-petit" data-a="fp-plein" data-v="photos">Photos</button></div></div>` : ""}${scene(ed)}</div>
      <div class="fp-barre-tel"><div class="fp-info">${ok ? `<span class="fp-nbp">${nbPagesTexte(n)}</span>` : "<span></span>"}${statut(ed)}</div><div class="fp-barre-btns"><button type="button" class="btn btn-blanc" data-a="fp-pdf"${ok ? "" : " disabled"}>Télécharger</button><button type="button" class="btn" data-a="fp-enregistrer"${desactiveEnr(ed) ? " disabled" : ""}>Enregistrer</button></div></div>
      ${calque}${visionneuse()}</div>`;
  }
  const pleinAjouter = (ed) => `<div class="fp-plein-ecran" role="dialog" aria-label="Ajouter"><div class="fp-plein-ecran-tete"><h2>Ajouter</h2><div class="fp-plein-ecran-d"><button type="button" class="btn btn-blanc fp-petit" data-a="fp-plein" data-v="">OK</button></div></div><div class="fp-tel-plan fp-tel-ajouter" id="fp-ajouter">${voletAjouter(ed)}</div></div>`;
  const pleinPhotos = (ed) => `<div class="fp-plein-ecran" role="dialog" aria-label="Photos"><div class="fp-plein-ecran-tete"><h2>Photos</h2><div class="fp-plein-ecran-d"><button type="button" class="btn btn-blanc fp-petit" data-a="fp-plein" data-v="">OK</button></div></div><div class="fp-tel-plan">${voletPhotos(ed, true)}</div></div>`;
  // Le titre de la couverture, sur iPhone : tout l'écran.
  function editeurTel(ed) {
    const b = bloc(ed.edite);
    if (!b) return "";
    return `<div class="fp-ed-tel" role="dialog" aria-modal="true" aria-label="${esc(NOMS[b.k])}"><div class="fp-ed-tel-tete"><button type="button" class="fp-lien" data-a="fp-ed-annuler">Annuler</button><b>${esc(NOMS[b.k])}</b><button type="button" class="btn fp-petit" data-a="fp-ed-ok">OK</button></div><textarea id="ed-texte" class="fp-ed-tel-zone" aria-label="Titre de la fiche">${esc(ed.texte)}</textarea></div>`;
  }

  /* ─── Le dessin ───
     L'écran se redessine en entier (#vue) ; la couche du texte continu sort avant et revient à sa place, avec le focus et
     la sélection. */
  function vueFiches() {
    if (!FP.ed) { chargerListe(); return vueListe(); }
    return tel() ? vueTelephone(FP.ed) : vueBureau(FP.ed);
  }
  window.vueFiches = vueFiches;
  const DEFILENT = ["#fp-defile", ".fp-insp-corps", "#fp-lignes", ".fp-tel-plan"];
  function dessiner() {
    if (S.vue !== "fiches") return;
    const garde = DEFILENT.map((s) => { const el = document.querySelector(s); return el ? el.scrollTop : null; });
    let retour = null;
    if (W.couche && W.couche.isConnected) {
      const a = document.activeElement;
      if (a === W.hote) retour = { hote: true, sel: plageSel() };
      else if (a && a.classList && a.classList.contains("fp-ile") && W.couche.contains(a)) retour = { ile: +a.dataset.ile };
      else if (a && a.classList && a.classList.contains("fp-tr-champ") && W.couche.contains(a)) { const el = a.closest(".fp-ile"); retour = { ile: +el.dataset.ile, champs: champsLigne(el) }; }
      W.couche.remove();
    }
    $("#vue").innerHTML = vueFiches();
    DEFILENT.forEach((s, i) => { const el = document.querySelector(s); if (el && garde[i] != null) el.scrollTop = garde[i]; });
    apresDessin(retour);
  }
  function lacherCouche() { Object.assign(W, { ed: null, couche: null, hote: null, dirty: false, memo: null, ileGardee: null, selIles: [] }); clearTimeout(W.tPause); }
  function zoom() {
    const p = document.getElementById("fp-pages"), c = document.getElementById("fp-defile");
    if (!p || !c) return;
    const z = Math.round((tel() ? Math.max(0.3, (c.clientWidth - 32) / 520) : Math.min(1.3, Math.max(0.5, (c.clientWidth - 48) / 520))) * 1000) / 1000;
    p.style.setProperty("--fp-zoom", String(z));
    p.style.setProperty("--fp-inv", String(Math.round(1000 / z) / 1000));
  }
  // Sur iPhone et iPad, Safari agrandit la page quand on touche un texte plus petit que 16 px : pas dans l'éditeur.
  const IOS = /iP(hone|ad|od)/.test(navigator.platform) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  let metaAvant = null;
  function zoomIOS() {
    const m = IOS && document.querySelector('meta[name="viewport"]');
    if (!m) return;
    const editeur = S.vue === "fiches" && !!FP.ed;
    if (editeur && metaAvant == null) { metaAvant = m.content; m.content = metaAvant + ", maximum-scale=1"; }
    else if (!editeur && metaAvant != null) { m.content = metaAvant; metaAvant = null; }
  }
  function apresDessin(retour) {
    marquerPhotos($("#vue"));
    zoom();
    zoomIOS();
    const ed = FP.ed;
    if (!ed) return;
    if (pret(ed) && monterCouche()) {
      synchro(); placer();
      if (retour && retour.sel && !W.caretVoulu && !W.selVoulue) W.selVoulue = retour.sel;
      placerCaret();
      if (retour && retour.hote && document.activeElement !== W.hote) W.hote.focus({ preventScroll: true });
      if (retour && retour.ile != null) { const el = ileEl(retour.ile); if (el) { el.focus({ preventScroll: true }); if (retour.champs) remettreChamps(el, retour.champs); } }
      majOutils();
    }
    const t = document.getElementById("ed-texte");
    if (t && ed.edite != null) {
      if (!tel()) ajuster(t);
      if (document.activeElement !== t) {
        t.focus({ preventScroll: true });
        const n = ed.curseur == null ? t.value.length : Math.min(ed.curseur, t.value.length);
        try { t.setSelectionRange(n, n); } catch (e) {}
        ed.curseur = null;
      }
    }
    placerPdf();
  }
  // Après la mise en page du vrai PDF : les débuts de page bougent, l'écran reste.
  function majPages() {
    if (S.vue !== "fiches" || !FP.ed) return;
    majStatut();
    placer();
  }
  // Après un rendre() de la gestion (menus.js) : la classe de la vue, et le ménage quand on quitte l'écran.
  window.apresRendreFiches = () => {
    const ici = S.vue === "fiches";
    $("#vue").classList.toggle("vue-fiches", ici);
    zoomIOS();
    if (!ici) return;
    apresDessin();
  };
  addEventListener("resize", () => { if (S.vue === "fiches") { zoom(); placer(); placerPdf(); } });
  if (document.fonts) {
    document.fonts.ready.then(() => { if (S.vue === "fiches") placer(); });
    document.fonts.addEventListener("loadingdone", () => { if (S.vue === "fiches") placer(); });
  }
  function positionCurseur(e, el) {
    try {
      if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(e.clientX, e.clientY); if (r && r.startContainer.nodeType === 3 && el.contains(r.startContainer)) return r.startOffset; }
      else if (document.caretPositionFromPoint) { const r = document.caretPositionFromPoint(e.clientX, e.clientY); if (r && r.offsetNode.nodeType === 3 && el.contains(r.offsetNode)) return r.offset; }
    } catch (x) {}
    return null;
  }

  /* ─── Glisser une rubrique par sa poignée : un trait bleu montre où elle tombe ─── */
  let IG = null, vientDeGlisser = false;
  function ileDebut(id, e) {
    if (e.button > 0) return;
    e.preventDefault();
    IG = { id, x: e.clientX, y: e.clientY, actif: false, depot: null };
  }
  // Les places possibles : avant chaque bloc, après le dernier ; pas autour de la rubrique elle-même.
  function depotA(y) {
    const h = W.hote, vis = visibles(), d = vis.findIndex((x) => x.id === IG.id);
    if (!h || d < 0) return null;
    const z = h.getBoundingClientRect().width / (h.offsetWidth || 1), haut = h.getBoundingClientRect().top;
    let best = null;
    for (let k = 0; k <= vis.length; k++) {
      if (k === d || k === d + 1) continue;
      const el = h.querySelector(`[data-bid="${(vis[k] || vis.at(-1)).id}"]`);
      if (!el) continue;
      const r = el.getBoundingClientRect(), yy = k < vis.length ? r.top : r.bottom, dist = Math.abs(y - yy);
      if (!best || dist < best.dist) best = { k, dist, top: (yy - haut) / z };
    }
    return best;
  }
  function ileMouvement(e) {
    if (!IG || !W.couche) return;
    if (!IG.actif) {
      if (Math.hypot(e.clientX - IG.x, e.clientY - IG.y) < 4) return;
      IG.actif = true;
      const el = ileEl(IG.id);
      if (el) el.classList.add("fp-souleve");
    }
    e.preventDefault();
    const sc = document.getElementById("fp-defile");
    if (sc) { const r = sc.getBoundingClientRect(); if (e.clientY < r.top + 48) sc.scrollTop -= 14; else if (e.clientY > r.bottom - 48) sc.scrollTop += 14; }
    IG.depot = depotA(e.clientY);
    const l = W.couche.querySelector("#fp-insert");
    l.style.display = IG.depot ? "block" : "none";
    if (IG.depot) l.style.top = IG.depot.top - 1 + "px";
  }
  function ileFin() {
    const g = IG;
    IG = null;
    if (!g) return;
    if (W.couche) { W.couche.querySelector("#fp-insert").style.display = "none"; W.couche.querySelectorAll(".fp-souleve").forEach((el) => el.classList.remove("fp-souleve")); }
    if (!g.actif) return;
    vientDeGlisser = true; setTimeout(() => { vientDeGlisser = false; }, 60);
    if (!g.depot) return;
    // Posée en tête d'une page, la rubrique l'ouvre à la place du bloc qui l'ouvrait.
    const ok = commit((n) => {
      const i = n.vue.findIndex((x) => x.id === g.id);
      if (i < 0) return false;
      const [x] = n.vue.splice(i, 1), j = g.depot.k > i ? g.depot.k - 1 : g.depot.k;
      if (x.saut && n.vue[i] && !n.vue[i].saut) n.vue[i].saut = x.saut;
      x.saut = null;
      if (n.vue[j] && n.vue[j].saut && j > 0) { x.saut = n.vue[j].saut; n.vue[j].saut = null; }
      n.vue.splice(j, 0, x);
    });
    if (ok) choisirIle(g.id, null, false);
  }
  // Hors de la rubrique, au clavier : le texte d'à côté.
  function sortirIle(id, sens) {
    const vis = visibles(), i = vis.findIndex((x) => x.id === id);
    let c = null;
    for (let j = i + sens; !c && j >= 0 && j < vis.length; j += sens) if (TX[vis[j].k]) c = { id: vis[j].id, o: sens > 0 ? 0 : vis[j].t.length };
    if (!c) return;
    desIle();
    poserSel(c);
    voirPos(c);
  }
  function apresIle(id) {
    commit((n) => { const i = n.vue.findIndex((x) => x.id === id), nb = neuf("p"); n.vue.splice(i + 1, 0, nb); n.caret = { id: nb.id, o: 0 }; });
  }

  /* ─── Glisser une photo : une vignette suit la souris, une place vide montre où elle tombe ─── */
  let PG = null;
  function phRects() { const m = {}; document.querySelectorAll("[data-photo]").forEach((el) => { m[el.dataset.photo] = el.getBoundingClientRect(); }); return m; }
  function phAnimer(avant) {
    if (calme()) return;
    document.querySelectorAll("[data-photo]").forEach((el) => {
      const a = avant[el.dataset.photo];
      if (!a) return;
      const b = el.getBoundingClientRect();
      if (!b.width) return;
      const dx = a.left - b.left, dy = a.top - b.top, taille = Math.abs(a.width - b.width) > 2;
      if (Math.abs(dx) < 1 && Math.abs(dy) < 1 && !taille) return;
      el.style.transition = "none";
      if (taille) el.style.opacity = "0"; else el.style.transform = `translate(${dx}px,${dy}px)`;
      requestAnimationFrame(() => requestAnimationFrame(() => { el.style.transition = "transform .2s cubic-bezier(.2,.8,.2,1), opacity .2s ease-out"; el.style.transform = ""; el.style.opacity = ""; }));
    });
  }
  function phFantome(x, y) {
    const f = document.getElementById("ph-fantome");
    if (!PG || !f) return;
    f.style.width = "150px"; f.style.height = "112px";
    f.style.left = (x - PG.ox) + "px"; f.style.top = (y - PG.oy) + "px";
  }
  function redessinerGrille() {
    const v = document.querySelector(".fp-ph-volet");
    if (!v) return;
    const avant = phRects();
    v.outerHTML = voletPhotos(FP.ed, tel());
    marquerPhotos($("#vue"));
    phAnimer(avant);
  }
  function phDebut(src, e) {
    if (tel() || e.button > 0 || !FP.ed) return;
    const el = e.target.closest(".fp-ph"), r = el.getBoundingClientRect();
    PG = { src, x: e.clientX, y: e.clientY, actif: false, ox: Math.min(138, (e.clientX - r.left) * 150 / r.width), oy: Math.min(100, (e.clientY - r.top) * 112 / r.height) };
  }
  function phMouvement(e) {
    const ed = FP.ed;
    if (!PG || !ed) return;
    if (!PG.actif) {
      if (Math.hypot(e.clientX - PG.x, e.clientY - PG.y) < 5) return;
      PG.actif = true;
      ed.phGlisse = PG.src; ed.phSel = null; ed.phApercu = [...ed.ph.liste];
      redessinerGrille();
    }
    phFantome(e.clientX, e.clientY);
    const gr = document.getElementById("fp-ph-grille"), c0 = gr && gr.querySelector(".fp-ph.couv"), p1 = gr && gr.querySelector(".fp-ph:not(.couv)");
    if (!gr || !c0) return;
    const R = gr.getBoundingClientRect(), y = e.clientY - R.top, x = e.clientX - R.left, basCouv = c0.offsetTop - gr.offsetTop + c0.offsetHeight;
    let j = 0;
    if (y > basCouv && p1) {
      const pasL = p1.offsetHeight + (p1.offsetTop - gr.offsetTop - basCouv);
      j = Math.min(ed.phApercu.length - 1, 1 + Math.max(0, Math.floor((y - basCouv) / pasL)) * 2 + (x > gr.offsetWidth / 2 ? 1 : 0));
    }
    const n = ed.phApercu.filter((s) => s !== PG.src);
    n.splice(j, 0, PG.src);
    if (n.join("|") === ed.phApercu.join("|")) return;
    ed.phApercu = n;
    redessinerGrille();
    phFantome(e.clientX, e.clientY);
  }
  function phFin() {
    const g = PG, ed = FP.ed;
    PG = null;
    if (!g || !ed) return;
    if (!g.actif) { ed.phSel = ed.phSel === g.src ? null : g.src; return dessiner(); }
    const n = ed.phApercu, ancienne = ed.ph.liste[0];
    ed.phGlisse = null; ed.phApercu = null; ed.phSel = g.src;
    if (!n || n.join("|") === ed.ph.liste.join("|")) return redessinerGrille();
    photosGeste((ph) => { ph.liste = n; }, n[0] !== ancienne ? "Nouvelle couverture." : null);
  }

  /* ─── Les écouteurs ─── */
  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "fp-q") { FP.q = t.value; const l = document.getElementById("fp-lignes"); if (l) { l.innerHTML = lignesListe(); marquerPhotos(l); } return; }
    if (t.id === "ed-texte" && FP.ed && FP.ed.edite != null) { const ed = FP.ed; ed.texte = t.value; if (!tel()) ajuster(t); clearTimeout(ed.tLocal); ed.tLocal = setTimeout(() => { if (FP.ed === ed) garderLocal(ed); }, 800); return; }
    if (t.dataset && t.dataset.na && FP.na) naSaisie(t);
    if (t.classList && t.classList.contains("fp-tr-champ")) { const r = t.closest(".fp-tr"); if (r && r.classList.contains("fp-tr-ko")) { r.classList.remove("fp-tr-ko"); r.querySelectorAll("[aria-invalid]").forEach((c) => c.removeAttribute("aria-invalid")); } return; }
    if (t.classList && (t.classList.contains("fp-tab-a") || t.classList.contains("fp-tab-b")) && FP.ed && FP.ed.tableauTel) {
      const e = FP.ed.tableauTel, r = e.rows[+t.dataset.k];
      if (r) r[t.classList.contains("fp-tab-a") ? 0 : 1] = t.value;
      const ok = document.querySelector('[data-a="fp-tab-ok"]');
      if (ok) ok.disabled = e.rows.some((x) => !net(x[0]));
    }
  });
  document.addEventListener("keydown", (e) => {
    if (S.vue !== "fiches") return;
    const t = e.target, ed = FP.ed, mod = e.metaKey || e.ctrlKey;
    // Le texte continu a ses propres touches (toucheHote).
    if (t.closest && t.closest("#fp-hote")) return;
    if (t.id === "ed-texte" && ed) {
      if (e.key === "Enter" && !tel()) { e.preventDefault(); validerTexte(); return; }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); if (tel()) A["fp-ed-annuler"](); else annulerTexte(); return; }
      return;
    }
    if (FP.na && FP.na.vis) {
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); naVisFermer(); return; }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); e.stopPropagation(); A["fp-na-vis-pas"](e.key === "ArrowLeft" ? "-1" : "1"); return; }
      return;
    }
    if (FP.vis && $("#voile").hidden) {
      if (e.key === "Escape") { e.preventDefault(); A["fp-vis-fermer"](); return; }
      if (e.key === "ArrowLeft" || e.key === "ArrowRight") { e.preventDefault(); A["fp-vis-pas"](e.key === "ArrowLeft" ? "-1" : "1"); return; }
    }
    // Une ligne qu'on écrit : Entrée la valide, Échap l'annule, Tab passe du libellé à la valeur.
    if (t.classList && t.classList.contains("fp-tr-champ") && ed) {
      if (e.key === "Enter" && !e.isComposing) { e.preventDefault(); validerLigne(true); return; }
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fermerLigne(true); return; }
      if (e.key === "Tab" && !mod && !e.altKey) {
        const l = [...t.closest(".fp-tr").querySelectorAll(".fp-tr-champ")], c = l[l.indexOf(t) + (e.shiftKey ? -1 : 1)];
        if (c) { e.preventDefault(); c.focus(); c.select(); }
      }
      return;
    }
    // Une rubrique choisie : Suppr la retire, Alt et les flèches la déplacent, Entrée ouvre un paragraphe après elle.
    const ile = t.classList && t.classList.contains("fp-ile") ? t : null;
    if (ile && ed && $("#voile").hidden) {
      const id = +ile.dataset.ile;
      // Une ligne du tableau choisie : Suppr la retire, Entrée l'écrit, ↑ et ↓ passent à la voisine, Échap revient au
      // tableau entier.
      const li = ligneDe(ed, id);
      if (li != null && !tel()) {
        if ((e.key === "Backspace" || e.key === "Delete") && !mod) { e.preventDefault(); if (!e.repeat) retirerLigne(id, li); return; }
        if (e.key === "Enter" && !mod) { e.preventDefault(); ouvrirLigne(id, li, 1); return; }
        if (e.key === "Escape") { e.preventDefault(); ed.ligne = null; majIles(); return; }
        if (e.altKey && !mod && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); bougerLigne(id, li, e.key === "ArrowUp" ? -1 : 1); return; }
        // Une touche imprimable : la valeur s'ouvre, remplacée par ce caractère (comme une case de tableur).
        if (e.key.length === 1 && !mod && !e.altKey && !e.isComposing) {
          e.preventDefault();
          ouvrirLigne(id, li, 1);
          const c = ileEl(id)?.querySelector('.fp-tr-champ[data-champ="1"]');
          if (c) { c.value = e.key; c.setSelectionRange(1, 1); }
          return;
        }
        if (!e.altKey && !mod && (e.key === "ArrowUp" || e.key === "ArrowDown")) {
          const j = li + (e.key === "ArrowUp" ? -1 : 1);
          if (j >= 0 && j < ed.info.details.length) { e.preventDefault(); choisirLigne(id, j); return; }
          ed.ligne = null; majIles();
        }
      }
      if ((e.key === "Backspace" || e.key === "Delete") && !mod) { e.preventDefault(); retirerIle(id); return; }
      if (e.altKey && (e.key === "ArrowUp" || e.key === "ArrowDown")) { e.preventDefault(); bougerIle(id, e.key === "ArrowUp" ? -1 : 1); return; }
      if (!e.altKey && !mod && (e.key === "ArrowUp" || e.key === "ArrowLeft")) { e.preventDefault(); sortirIle(id, -1); return; }
      if (!e.altKey && !mod && (e.key === "ArrowDown" || e.key === "ArrowRight")) { e.preventDefault(); sortirIle(id, 1); return; }
      if (e.key === "Escape") { e.preventDefault(); sortirIle(id, 1); return; }
      if (e.key === "Enter" && !mod) { e.preventDefault(); apresIle(id); return; }
    }
    if (ed && ed.pdf && !tel() && e.key === "Escape") { ed.pdf = null; dessiner(); return; }
    if (!ed || !$("#voile").hidden || (t.closest && t.closest("input, textarea, [contenteditable]"))) return;
    if (mod && !e.altKey && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) retablir(); else annuler(); return; }
    if (mod && !e.altKey && e.key.toLowerCase() === "y") { e.preventDefault(); retablir(); return; }
    if (mod && !e.altKey && e.key.toLowerCase() === "a" && pret(ed) && !FP.vis) { e.preventDefault(); toutSelectionner(); }
  }, true);
  // Une rubrique choisie se copie, se coupe ; ce qu'on colle sur elle va après elle.
  const ileActive = () => { const a = document.activeElement; return S.vue === "fiches" && FP.ed && a && a.classList && a.classList.contains("fp-ile") ? +a.dataset.ile : null; };
  // Une ligne du tableau choisie : la ligne seule.
  const ligneActive = (id) => (id != null && !tel() ? ligneDe(FP.ed, id) : null);
  document.addEventListener("copy", (e) => { const id = ileActive(), li = ligneActive(id); if (li != null) copierLigne(e, id, li, false); else if (id != null) copierIle(e, id, false); });
  document.addEventListener("cut", (e) => { const id = ileActive(), li = ligneActive(id); if (li != null) copierLigne(e, id, li, true); else if (id != null) copierIle(e, id, true); });
  document.addEventListener("paste", (e) => {
    const id = ileActive();
    if (id == null || !e.clipboardData) return;
    e.preventDefault();
    const blocs = blocsColles(e), p = { id, o: 1 }, li = ligneActive(id);
    if (li != null && blocs.length && blocs.every((b) => b.k === "det" && (b.rows || []).length)) { collerLignes(id, li, blocs.flatMap((b) => b.rows)); return; }
    if (blocs.length) collerBlocs(blocs, { a: p, f: p, deb: p, fin: p, plie: true });
  });
  // Au clavier (Tab), une rubrique se choisit en prenant le focus ; elle se quitte en le perdant.
  document.addEventListener("focusin", (e) => {
    const t = e.target, ed = FP.ed;
    if (!ed || !t.classList || !t.classList.contains("fp-ile") || ed.ile === +t.dataset.ile) return;
    ed.ile = +t.dataset.ile; ed.ligne = null; W.ileGardee = null;
    majIles();
  });
  document.addEventListener("focusout", (e) => {
    const t = e.target;
    // Quitter les champs d'une ligne (clic ailleurs, Tab) : elle s'enregistre ; sans libellé, elle revient.
    if (t.classList && t.classList.contains("fp-tr-champ") && document.hasFocus()) {
      setTimeout(() => { const ed = FP.ed, a = document.activeElement; if (ed && ed.ligneEd && !(a && a.classList && a.classList.contains("fp-tr-champ"))) validerLigne(false); }, 0);
    }
    if (t.id === "ed-texte") {
      if (!FP.ed || FP.ed.edite == null || tel() || !document.hasFocus()) return;
      setTimeout(() => { const ed = FP.ed; if (ed && ed.edite != null && document.activeElement?.id !== "ed-texte") validerTexte(); }, 0);
      return;
    }
    // Le focus qui passe à la barre de la rubrique (Déplacer, Retirer) la garde choisie.
    const ile = t.closest && t.closest(".fp-ile");
    if (!ile || !document.hasFocus() || IG) return;
    setTimeout(() => { const ed = FP.ed; if (ed && ed.ile === +ile.dataset.ile && !ile.contains(document.activeElement) && W.ileGardee !== ed.ile) { ed.ile = null; majIles(); } }, 0);
  });
  // Cliquer hors du titre qu'on écrit : il entre dans le document sans redessiner l'écran (le clic garde sa cible), puis
  // l'écran se redessine si le clic ne l'a pas fait.
  let aRedessiner = false;
  document.addEventListener("pointerdown", (e) => {
    if (S.vue !== "fiches" || !FP.ed) return;
    const ed = FP.ed, t = e.target;
    if (ed.edite != null && !tel() && !t.closest("#ed-texte")) { validerTexte(false); aRedessiner = true; }
    const g = t.closest("[data-glisse]");
    if (g) return ileDebut(+g.dataset.glisse, e);
    const ph = t.closest(".fp-ph[data-photo]");
    if (ph && !tel()) phDebut(ph.dataset.photo, e);
  }, true);
  document.addEventListener("pointermove", (e) => { if (IG) ileMouvement(e); else if (PG) phMouvement(e); }, { passive: false });
  document.addEventListener("pointerup", () => {
    if (IG) ileFin(); else if (PG) phFin();
    if (aRedessiner) setTimeout(() => { if (aRedessiner) { aRedessiner = false; dessiner(); } }, 0);
  });
  document.addEventListener("pointercancel", () => { if (IG) { IG = null; if (W.couche) { W.couche.querySelector("#fp-insert").style.display = "none"; W.couche.querySelectorAll(".fp-souleve").forEach((el) => el.classList.remove("fp-souleve")); } } });
  // Titre, Texte, Puces, Ajouter et la barre d'une rubrique ne prennent pas le focus : le curseur reste dans le texte.
  // Une rubrique se choisit au clic sans que la page saute.
  document.addEventListener("mousedown", (e) => {
    if (S.vue !== "fiches" || !FP.ed) return;
    if (e.target.closest(".fp-tr-champ")) return;
    if (e.target.closest('#fp-ruban, [data-a="fp-rubrique"], [data-a="fp-saut-page"], .fp-ile')) e.preventDefault();
  });
  // Un double-clic sur une ligne du tableau l'écrit sur place, au champ touché.
  document.addEventListener("dblclick", (e) => {
    if (S.vue !== "fiches" || !FP.ed || tel()) return;
    const r = e.target.closest && e.target.closest(".fp-ile-det .fp-tr[data-a]");
    if (!r) return;
    e.preventDefault();
    const sp = r.querySelectorAll("span");
    ouvrirLigne(+r.closest(".fp-ile").dataset.ile, +r.dataset.i, sp[1] && sp[1].contains(e.target) ? 1 : 0);
  });
  const dessinerApres = () => { aRedessiner = false; dessiner(); };

  /* ─── Les actions ─── */
  Object.assign(A, {
    "fp-ouvrir": (v) => ouvrir(v),
    "fp-relire-liste": () => { FP.erreur = ""; chargerListe(true); },
    "fp-retour": () => avantDeQuitter(fermerEditeur),
    "fp-relire": () => lire(FP.ed),
    "fp-langue": (v) => changerLangue(v),
    "fp-version": (v) => { const ed = FP.ed; if (!ed || ed.version === v) return; ed.version = v; composer(); dessinerApres(); },
    "fp-annuler": () => annuler(),
    "fp-retablir": () => retablir(),
    "fp-enregistrer": () => enregistrer(),
    "fp-recomposer": () => { const ed = FP.ed; if (!ed) return; ed.erreurCompo = ""; ed.compo = null; CARTES.delete(cleCompo(ed)); composer(true); dessinerApres(); },
    "fp-onglet": (v) => { const ed = FP.ed; ed.panneau = v; dessinerApres(); },
    // Le titre de la couverture
    "fp-bloc": (v, el, e) => {
      const ed = FP.ed, b = ed && v ? bloc(+v) : null;
      if (!b || b.k !== "titreFiche" || e.target.closest("#ed-texte")) return;
      aRedessiner = false;
      if (tel()) { Object.assign(ed, { edite: b.id, texte: b.t || "", edTel: true }); dessiner(); return; }
      const texte = el.querySelector(".fp-couv-titre");
      ouvrirTexte(b.id, texte ? positionCurseur(e, texte) : null);
    },
    "fp-ed-annuler": () => { const ed = FP.ed; ed.edTel = false; annulerTexte(); },
    "fp-ed-ok": () => { const ed = FP.ed; ed.edTel = false; validerTexte(); },
    // Le texte continu
    "fp-forme": (v) => mettreForme(v),
    "fp-fond": (v, el, e) => {
      const s = getSelection();
      if (vientDeGlisser || !W.hote || (s && !s.isCollapsed && W.hote.contains(s.anchorNode))) return;
      caretPage(e.clientX, e.clientY);
    },
    "fp-ile": (v, el, e) => {
      if (vientDeGlisser || e.target.closest(".fp-ile-barre, .fp-tr-ed")) return;
      if (tel() && FP.ed.ile === +v && el.classList.contains("fp-ile-det")) { ouvrirTableauTel(+v, 0); return; }
      choisirIle(+v, null, false);
    },
    // Une ligne du tableau : choisie sur ordinateur ; sur iPhone, le tableau d'abord, puis tout le tableau en plein écran.
    "fp-ligne": (v, el, e) => {
      const ed = FP.ed, id = +el.closest(".fp-ile").dataset.ile, i = +v;
      if (vientDeGlisser || !ed.info.details[i]) return;
      if (!tel()) { choisirLigne(id, i); return; }
      if (ed.ile !== id) { choisirIle(id, null, false); return; }
      ouvrirTableauTel(id, i);
    },
    // En revenant du plein écran, le tableau reste choisi.
    "fp-tab-annuler": () => { const e = FP.ed.tableauTel; FP.ed.tableauTel = null; dessiner(); if (e) choisirIle(e.id, null, false); },
    "fp-tab-retirer": (v) => {
      const e = FP.ed.tableauTel, l = document.getElementById("fp-tab-tel");
      if (!e || !l) return;
      e.rows.splice(+v, 1);
      l.innerHTML = lignesTelHtml(e);
      const ok = document.querySelector('[data-a="fp-tab-ok"]');
      if (ok) ok.disabled = e.rows.some((x) => !net(x[0]));
    },
    "fp-tab-ok": () => {
      const ed = FP.ed, e = ed.tableauTel;
      if (!e) return;
      const rows = e.rows.map(([a, b]) => [net(a), net(b)]);
      if (rows.some((r) => !r[0])) return;
      ed.tableauTel = null;
      dessiner();
      if (!rows.length) { retirerIle(e.id); return; }
      choisirIle(e.id, null, false);
      if (JSON.stringify(rows) === JSON.stringify(ed.info.details.map(nets))) return;
      if (commit((n) => { n.info.details = rows; })) toast("Tableau modifié.", { libelle: "Annuler", faire: annuler });
    },
    "fp-ile-retirer": (v) => retirerIle(+v),
    "fp-rubrique": (v) => { const ed = FP.ed; if (tel() && ed.plein) { ed.plein = ""; dessinerApres(); } ajouterRubrique(v); },
    "fp-saut-page": () => { const ed = FP.ed; if (tel() && ed.plein) { ed.plein = ""; dessinerApres(); } sautDePage(); },
    // Le curseur revient au début du bloc qui ouvrait la page ; au doigt, le clavier de l'iPhone ne s'ouvre pas tout seul.
    "fp-saut-retirer": (v) => commit((n) => { const x = n.vue.find((y) => y.id === +v); if (!x || !x.saut) return false; x.saut = null; if (!tel()) n.caret = { id: x.id, o: 0 }; }),
    "fp-reprendre": () => fenetre({ titre: "Reprendre la fiche du site ?", sous: "Le texte et les photos de l’annonce remplacent ceux de la fiche.", cls: "fp-fen",
      pied: '<button type="button" class="btn btn-blanc" data-a="annuler-fen">Garder la fiche</button><button type="button" class="btn" data-a="fp-reprendre-ok">Reprendre</button>' }),
    "fp-reprendre-ok": () => {
      const ed = FP.ed;
      fermer();
      API.fiche(ed.slug, ed.langue, "site").then((r) => {
        if (FP.ed !== ed) return;
        pas(ed);
        const f = r.fiche || {};
        ed.info.details = f.details || []; ed.info.equipements = f.equipements || [];
        ed.reserve = { details: ed.info.details, equipements: ed.info.equipements };
        ed.doc = docDeFiche(f);
        const liste = (f.photos || []).slice();
        ed.ph = { liste, retirees: photosAnnonce(ed.slug, liste).filter((p) => !liste.includes(p)) };
        Object.assign(ed, { edite: null, plein: "", ile: null });
        apres(ed);
        toast("Fiche reprise du site.", { libelle: "Annuler", faire: annuler });
      }).catch((e) => toast(e.message));
    },
    "fp-abandonner": () => {
      const ed = FP.ed, suite = FP.suite;
      FP.suite = null; fermer();
      if (ed) {
        const base = JSON.parse(ed.baseSig);
        effacerLocal(ed); ed.force = false;
        ed.info.details = base.details || []; ed.info.equipements = base.equipements || [];
        ed.doc = docDeFiche(base); ed.ph = phNorme(ed, { liste: base.photos, retirees: [] });
      }
      if (suite) suite();
    },
    "fp-enregistrer-suivre": () => { const suite = FP.suite; FP.suite = null; fermer(); enregistrer(suite); },
    "fp-conflit-prendre": () => { const c = FP.conflit; FP.conflit = null; fermer(); if (!c || FP.ed !== c.ed) return; effacerLocal(c.ed); poser(c.ed, c.srv); composer(true); dessiner(); },
    "fp-conflit-garder": () => {
      const c = FP.conflit; FP.conflit = null; fermer();
      if (!c || FP.ed !== c.ed) return;
      const ed = c.ed;
      if (c.local) restaurer(ed, { fiche: c.fiche });
      ed.sha = c.srv.sha; ed.srvSig = sigDeFiche(c.srv.fiche); ed.force = true;
      composer(true);
      enregistrer(c.suite);
    },
    "fp-traduire": () => {
      const ed = FP.ed;
      if (!ed || ed.traduction) return;
      const de = ed.langue === "fr" ? "en" : "fr";
      ed.traduction = true; dessinerApres();
      API.fiche(ed.slug, de).then((r) => API.traduireFiche(ed.slug, de, Object.fromEntries(["titre", "accroche", "description", "details", "equipements", "photos"].map((k) => [k, r.fiche[k]]))))
        .then((r) => {
          if (FP.ed !== ed) return;
          ed.traduction = false; ed.vide = false;
          const info = ed.info;
          ed.doc = docDeFiche({ ...r.fiche, details: r.fiche.details || info.details, equipements: r.fiche.equipements || info.equipements });
          if (Array.isArray(r.fiche.details)) info.details = r.fiche.details;
          if (Array.isArray(r.fiche.equipements)) info.equipements = r.fiche.equipements;
          if (info.details.length) ed.reserve.details = info.details;
          if (info.equipements.length) ed.reserve.equipements = info.equipements;
          const toutes = photosAnnonce(ed.slug, r.fiche.photos || ed.ph.liste), liste = (r.fiche.photos || ed.ph.liste).filter((p) => toutes.includes(p));
          ed.ph = { liste, retirees: toutes.filter((p) => !liste.includes(p)) };
          ed.force = true; ed.past = []; ed.fut = [];
          composer(true); dessiner();
        }).catch(() => { if (FP.ed !== ed) return; ed.traduction = false; dessiner(); toast("La traduction n’a pas pu être faite."); });
    },
    // Photos
    "fp-ph-choisir": (v, el, e) => { if (!tel() && e && e.detail !== 0) return; const ed = FP.ed, src = el.dataset.photo; ed.phSel = ed.phSel === src ? null : src; dessiner(); },
    "fp-ph-bouger": (v) => { const ed = FP.ed; if (ed.phSel) phBouger(ed.phSel, +v); },
    "fp-ph-couverture": () => { const ed = FP.ed; if (ed.phSel) phCouverture(ed.phSel); },
    "fp-ph-retirer": () => { const ed = FP.ed; if (ed.phSel) phRetirer(ed.phSel); },
    "fp-ph-remettre": (v) => phRemettre(v),
    "fp-ph-ajouter": () => choisirPhoto(),
    "fp-ph-grand": () => { const ed = FP.ed; FP.vis = { i: Math.max(0, ed.ph.liste.indexOf(ed.phSel)) }; dessiner(); },
    "fp-photo-page": (v) => {
      const ed = FP.ed, src = ed.ph.liste[+v];
      if (!src) return;
      ed.phSel = src;
      if (tel()) ed.plein = "photos"; else { ed.panneau = "photos"; ed.edite = null; }
      dessinerApres();
    },
    "fp-vis-pas": (v) => { const ed = FP.ed; if (!FP.vis) return; FP.vis.i = Math.max(0, Math.min(ed.ph.liste.length - 1, FP.vis.i + +v)); ed.phSel = ed.ph.liste[FP.vis.i]; dessiner(); },
    "fp-vis-fermer": () => { FP.vis = null; dessiner(); },
    // L'iPhone
    "fp-plein": (v) => { const ed = FP.ed; ed.plein = v; if (!v) ed.phSel = null; dessinerApres(); },
    // Le PDF
    "fp-pdf": () => { const ed = FP.ed; if (ed && ed.pdf && !tel()) { ed.pdf = null; return dessinerApres(); } ouvrirPdf(); },
    "fp-pdf-fermer": () => { const ed = FP.ed; if (!ed) return; ed.pdf = null; if (tel()) fermer(); else dessinerApres(); },
    "fp-pdf-choix": (v) => { const ed = FP.ed, [k, x] = v.split(":"); ed.pdf[k] = x; redessinerPdf(); },
    "fp-pdf-lancer": (v) => lancerPdf(v === "1"),
    "fp-pdf-ouvrir": () => ouvrirPdfPret(false),
    "fp-pdf-partager": () => ouvrirPdfPret(true),
    // La liste
    "fp-supprimer": (v) => {
      const f = (FP.liste || []).find((x) => x.slug === v);
      FP.aSupprimer = v;
      fenetre({ titre: "Supprimer la fiche ?", sous: f ? f.titre : "", cls: "fp-fen", pied: `${btnAnnuler}<button type="button" class="btn" data-a="fp-supprimer-ok">Supprimer</button>` });
    },
    "fp-supprimer-ok": () => {
      const slug = FP.aSupprimer;
      FP.aSupprimer = null;
      fermer();
      if (!slug) return;
      const ligne = (FP.liste || []).find((x) => x.slug === slug), rang = (FP.liste || []).indexOf(ligne);
      const essayer = (sha, essai) => API.supprimerFiche(slug, sha).catch((e) => {
        if (e.statut !== 409 || essai) throw e;
        return API.fiche(slug, "fr").then((r) => essayer(r.sha, true));
      });
      if (ligne) { FP.liste = FP.liste.filter((x) => x !== ligne); dessiner(); }
      essayer(API.shaDonnees(), false).then((r) => {
        toast("Fiche supprimée.", { libelle: "Annuler", faire: () => {
          const remettre = (sha, essai) => API.remettreFiche(slug, sha).catch((e) => { if (e.statut !== 409 || essai) throw e; return API.fiche(slug, "fr").then((x) => remettre(x.sha, true)); });
          remettre(r.sha, false).then(() => { if (ligne && FP.liste && !FP.liste.includes(ligne)) FP.liste.splice(Math.max(0, rang), 0, ligne); dessiner(); chargerListe(true); }).catch((e) => toast(e.message));
        } });
      }).catch((e) => { if (ligne && FP.liste && !FP.liste.includes(ligne)) FP.liste.splice(Math.max(0, rang), 0, ligne); dessiner(); toast(e.message); });
    },
    "fp-nouvelle": () => naOuvrir(),
  });
  // Quitter l'écran par la barre de gauche ou le menu du bas : ce qui n'est pas enregistré d'abord.
  const allerAvantFiches = A.aller;
  A.aller = (v) => {
    if (S.vue === "fiches" && FP.ed) {
      if (v === "fiches") return avantDeQuitter(fermerEditeur);
      return avantDeQuitter(() => { const ed = FP.ed; if (ed) clearTimeout(ed.tCompo); FP.ed = null; FP.vis = null; lacherCouche(); allerAvantFiches(v); });
    }
    if (v === "fiches" && S.vue !== "fiches") chargerListe(true);
    allerAvantFiches(v);
  };
  // Le retour arrière du navigateur (app/historique.js) : un calque se ferme, puis l'éditeur revient à la liste.
  window.fichesArriere = () => {
    if (S.vue === "fiches" && FP.na && FP.na.vis) { naVisFermer(); return true; }
    const ed = FP.ed;
    if (S.vue !== "fiches" || !ed) return false;
    if (FP.vis) { FP.vis = null; dessiner(); return true; }
    if (ed.edTel) { A["fp-ed-annuler"](); return true; }
    if (ed.tableauTel) { A["fp-tab-annuler"](); return true; }
    if (ed.plein) { ed.plein = ""; dessiner(); return true; }
    if (ed.pdf && !tel()) { ed.pdf = null; dessiner(); return true; }
    avantDeQuitter(fermerEditeur);
    return true;
  };
  // Fermer la page avec des modifications : le brouillon local les garde ; le navigateur demande quand même.
  addEventListener("beforeunload", (e) => { if (FP.ed && modifie(FP.ed)) { garderLocal(FP.ed); e.preventDefault(); } });
  addEventListener("pagehide", () => { if (FP.ed && !FP.ed.chargement) garderLocal(FP.ed); });
  document.addEventListener("visibilitychange", () => { if (document.hidden && FP.ed && !FP.ed.chargement) garderLocal(FP.ed); });
  // Un clic à côté du panneau PDF le ferme.
  document.addEventListener("click", (e) => {
    const ed = FP.ed;
    if (!ed || !ed.pdf || tel() || S.vue !== "fiches") return;
    if (e.target.closest("#fp-pdf") || e.target.closest("#fp-pdf-bouton") || !e.target.isConnected) return;
    ed.pdf = null; dessiner();
  });

  /* ─── Nouvelle fiche ─── */
  const NA_ETAPES = ["Le lieu", "Le bien", "Les textes", "Les photos"];
  const groupes = (v) => String(v).replace(/\D/g, "").replace(/^0+(?=\d)/, "").replace(/\B(?=(\d{3})+(?!\d))/g, "’");
  function lieuxPour(site, q) {
    const p = platLieu(q), l = LIEUX[site] || [];
    const tri = (a, b) => a[2] - b[2] || a[0].localeCompare(b[0], "fr");
    if (!p) return [...l].sort(tri);
    if (/^\d+$/.test(p)) return l.filter((x) => (x[3] || []).some((n) => n[0].startsWith(p))).sort(tri);
    const rang = (n) => { const x = platLieu(n); return x === p ? 0 : x.startsWith(p) ? 1 : x.split(" ").some((w) => w.startsWith(p)) ? 2 : x.includes(p) ? 3 : 9; };
    return l.map((x) => [x, rang(x[0])]).filter((y) => y[1] < 9).sort((a, b) => a[1] - b[1] || tri(a[0], b[0])).map((y) => y[0]);
  }
  const codesDe = (x) => [...new Set((x[3] || []).map((c) => c[0]))];
  function naOuvrir() {
    const site = S.site === "tous" ? "geneve" : S.site;
    FP.na = { etape: 0, site, commune: "", lieu: null, npa: "", ouvert: false, type: "", photos: [], videos: [], vis: null, envoi: "", transaction: "vente", mode: "montant", prix: "", devise: DEVISE_SITE[site], periode: "mois", langue: site === "dubai" ? "en" : "fr", titre: "", texte: "" };
    naDessiner();
  }
  const naBloque = (n) => (n.etape === 0 && (!n.lieu || (n.site !== "dubai" && codesDe(entree0(n)).length > 0 && !n.npa))) || (n.etape === 1 && (!n.type || (n.mode === "montant" && !+n.prix.replace(/\D/g, "")))) || (n.etape === 2 && (!n.titre.trim() || !n.texte.trim()));
  const entree0 = (n) => (LIEUX[n.site] || []).find((x) => x[0] === n.lieu) || [n.lieu, "", 9, []];
  const choix = (a, liste, val, label) => `<div class="choix-groupe petit fp-na-npa" role="group" aria-label="${label}">${liste.map(([v, l]) => `<button type="button" data-a="${a}" data-v="${esc(v)}" aria-pressed="${val === v}">${esc(l)}</button>`).join("")}</div>`;
  function naSuggestions(n) {
    const q = n.lieu ? "" : n.commune, courte = platLieu(q).length < 2, l = courte ? [] : lieuxPour(n.site, q).slice(0, 40);
    const ligne = (x) => `<button type="button" class="sugg" role="option" aria-selected="${n.lieu === x[0]}" data-a="fp-na-lieu" data-v="${esc(x[0])}"><span>${esc(x[0])}</span><span>${esc([n.site === "geneve" && codesDe(x)[0], x[1]].filter(Boolean).join(" "))}</span></button>`;
    let html = "";
    if (courte) {
      const parNom = new Map((LIEUX[n.site] || []).map((x) => [platLieu(x[0]), x]));
      const freq = ((LIEUX.frequents || {})[n.site] || []).map((nom) => parNom.get(platLieu(nom))).filter(Boolean);
      if (!freq.length) return "";
      html = `<div class="fp-na-groupe">Les plus fréquents</div>${freq.map(ligne).join("")}`;
    } else html = l.length ? l.map(ligne).join("") : '<p class="fp-na-vide">Aucun lieu ne correspond.</p>';
    return `<div class="suggestions" id="na-sugg" role="listbox">${html}</div>`;
  }
  function naCorps(n) {
    if (n.etape === 0) {
      const nom = n.site === "geneve" ? "Commune" : "Quartier", codes = n.lieu ? codesDe(entree0(n)) : [];
      return `${choix("fp-na-site", SITES, n.site, "Site")}
        <div class="fp-na-champ fp-na-lieu"><label for="na-lieu">${nom}</label><input id="na-lieu" class="fp-na-saisie" data-na="commune" value="${esc(n.commune)}" placeholder="${n.site === "geneve" ? "Commune ou code postal" : "Quartier"}" autocomplete="off" spellcheck="false" role="combobox" aria-expanded="${n.ouvert}" aria-controls="na-sugg">${n.ouvert ? naSuggestions(n) : ""}</div>
        ${n.site !== "dubai" && codes.length > 1 ? `<div class="fp-na-champ"><span>Code postal</span>${choix("fp-na-npa", codes.map((c) => [c, c]), n.npa, "Code postal")}</div>` : ""}`;
    }
    if (n.etape === 1) {
      const nomPrix = n.transaction === "location" ? "Loyer" : "Prix";
      return `<div class="fp-na-grille"><div class="fp-na-champ plein"><span>Type de bien</span>${choix("fp-na-type", ["Villa", "Appartement", "Immeuble", "Terrain"].map((t) => [t, t]), n.type, "Type de bien")}</div>
        <div class="fp-na-champ"><span>Transaction</span>${choix("fp-na-transaction", [["vente", "À vendre"], ["location", "À louer"]], n.transaction, "Transaction")}</div>
        <div class="fp-na-champ"><span>${nomPrix}</span>${choix("fp-na-mode", [["montant", "Montant"], ["demande", "Sur demande"]], n.mode, nomPrix)}</div>
        ${n.mode === "montant" ? `<div class="fp-na-champ"><label for="na-prix">Montant</label><label class="fp-na-prix fp-na-saisie" for="na-prix"><span class="fp-na-devise">${n.devise}</span><input id="na-prix" data-na="prix" inputmode="numeric" autocomplete="off" value="${esc(n.prix)}"><span class="fp-na-suffixe">.-${n.transaction === "location" ? "/" + n.periode : ""}</span></label></div>
        <div class="fp-na-champ"><span>Devise</span>${choix("fp-na-devise", ["CHF", "EUR", "AED"].map((d) => [d, d]), n.devise, "Devise")}</div>
        ${n.transaction === "location" ? `<div class="fp-na-champ plein"><span>Période du loyer</span>${choix("fp-na-periode", PERIODES.map((p) => [p, "par " + p]), n.periode, "Période du loyer")}</div>` : ""}` : ""}</div>`;
    }
    if (n.etape === 2) return `<div class="fp-na-champ"><span>Langue du texte</span>${choix("fp-na-langue", [["fr", "Français"], ["en", "Anglais"]], n.langue, "Langue du texte")}</div>
      <label class="fp-na-champ"><span>Titre</span><input class="fp-na-saisie" data-na="titre" value="${esc(n.titre)}" autocomplete="off"></label>
      <label class="fp-na-champ"><span>Description</span><textarea class="fp-na-saisie fp-na-zone" data-na="texte">${esc(n.texte)}</textarea></label>`;
    const off = n.envoi ? " disabled" : "";
    return `<div class="fp-na-medias"><div class="fp-na-champ"><span>Photos</span><div class="fp-na-mosaique">${n.photos.map((p, i) => `<button type="button" class="fp-na-vign" data-a="fp-na-voir" data-v="photos:${i}" aria-label="Photo ${i + 1}"><img src="${esc(p.src)}" alt="">${i === 0 ? '<span class="fp-na-badge">Couverture</span>' : ""}</button>`).join("")}<button type="button" class="fp-na-ajout" data-a="fp-na-photos"${off}><b>+</b><span>${n.envoi === "photos" ? "Envoi des photos…" : "Ajouter des photos"}</span></button></div></div>
      <div class="fp-na-champ"><span>Vidéos</span><div class="fp-na-mosaique">${n.videos.map((v, i) => `<button type="button" class="fp-na-vign" data-a="fp-na-voir" data-v="videos:${i}" aria-label="Vidéo ${i + 1}"><video class="fp-na-film" data-na-video="${i}" src="${esc(v.src)}#t=0.1" muted playsinline preload="metadata"></video><span class="fp-na-play">${I.lire}</span>${v.duree ? `<span class="fp-na-duree">${v.duree}</span>` : ""}</button>`).join("")}<button type="button" class="fp-na-ajout" data-a="fp-na-video"${off}><b>+</b><span>${n.envoi === "video" ? "Envoi de la vidéo…" : "Ajouter une vidéo"}</span></button></div></div></div>`;
  }
  function naDessiner(focus) {
    const n = FP.na;
    if (!n) return;
    const etapes = `<div class="fp-na-etapes" role="group" aria-label="Étapes">${NA_ETAPES.map((e, k) => `<button type="button" data-a="fp-na-etape" data-v="${k}" aria-current="${n.etape === k ? "step" : "false"}"${k > n.etape ? " disabled" : ""}>${e}</button>`).join("")}</div>`;
    const pied = `${n.etape === 0 ? '<button type="button" class="btn btn-blanc gauche" data-a="annuler-fen">Annuler</button>' : '<button type="button" class="btn btn-blanc gauche" data-a="fp-na-retour">Retour</button>'}${n.etape < 3 ? `<button type="button" class="btn" data-a="fp-na-continuer"${naBloque(n) ? " disabled" : ""}>Continuer</button>` : `<button type="button" class="btn" data-a="fp-na-creer"${n.envoi ? " disabled" : ""}>Créer la fiche</button>`}`;
    fenetre({ titre: "Nouvelle fiche", large: true, cls: "fp-na", avant: etapes, corps: naCorps(n), pied });
    placerSugg();
    if (focus) { const el = document.getElementById(focus); if (el) { el.focus(); const p = el.value.length; try { el.setSelectionRange(p, p); } catch (e) {} } }
  }
  // La liste des lieux s'arrête au-dessus d'Annuler et de Continuer, et défile dedans.
  function placerSugg() {
    const s = document.getElementById("na-sugg"), p = document.querySelector("#voile .fp-na .pied");
    if (!s || !p) return;
    s.style.maxHeight = Math.max(80, Math.floor(p.getBoundingClientRect().top - s.getBoundingClientRect().top - 12)) + "px";
  }
  function naSaisie(t) {
    const n = FP.na, k = t.dataset.na;
    if (k === "prix") { const avant = t.value; n.prix = groupes(avant); if (t.value !== n.prix) t.value = n.prix; }
    else if (k === "commune") { n.commune = t.value; n.lieu = null; n.npa = ""; n.ouvert = true; const z = t.closest(".fp-na-lieu"); const s = z && z.querySelector("#na-sugg"); if (s) s.remove(); if (z) z.insertAdjacentHTML("beforeend", naSuggestions(n)); placerSugg(); }
    else n[k] = t.value;
    const b = document.querySelector('#voile [data-a="fp-na-continuer"]');
    if (b) b.disabled = naBloque(n);
    if (k === "commune") { const npa = document.querySelector("#voile .fp-na-champ:not(.fp-na-lieu) .fp-na-npa"); if (npa) npa.closest(".fp-na-champ").remove(); }
  }
  document.addEventListener("focusin", (e) => { if (e.target.id === "na-lieu" && FP.na && !FP.na.ouvert) { FP.na.ouvert = true; const z = e.target.closest(".fp-na-lieu"); if (z && !z.querySelector("#na-sugg")) z.insertAdjacentHTML("beforeend", naSuggestions(FP.na)); placerSugg(); } });
  document.addEventListener("focusout", (e) => { if (e.target.id === "na-lieu" && FP.na) setTimeout(() => { if (!FP.na || document.activeElement?.closest?.(".fp-na-lieu")) return; FP.na.ouvert = false; const s = document.getElementById("na-sugg"); if (s) s.remove(); }, 150); });
  document.addEventListener("mousedown", (e) => { if (e.target.closest("#na-sugg")) e.preventDefault(); });
  let entreePhotoNa = null;
  function naRecevoirPhotos(fichiers) {
    const n = FP.na;
    if (!n) return;
    fichiers.forEach((f) => n.photos.push({ fichier: f, src: URL.createObjectURL(f) }));
    naDessiner();
  }
  let entreeVideoNa = null;
  function naRecevoirVideos(fichiers) {
    const n = FP.na;
    if (!n) return;
    fichiers.filter((f) => /^video\//.test(f.type) || /\.(mov|mp4|m4v|webm)$/i.test(f.name || "")).forEach((f) => n.videos.push({ fichier: f, src: URL.createObjectURL(f), duree: "" }));
    naDessiner();
  }
  const minutes = (d) => { const s = Math.round(d); return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0"); };
  // La durée d'une vidéo choisie s'écrit sur sa vignette dès que le navigateur la connaît.
  document.addEventListener("loadedmetadata", (e) => {
    const v = e.target, n = FP.na;
    if (!n || !v.classList || !v.classList.contains("fp-na-film") || !isFinite(v.duration)) return;
    const x = n.videos[+v.dataset.naVideo];
    if (!x || x.duree) return;
    x.duree = minutes(v.duration);
    const b = v.closest(".fp-na-vign");
    if (b && !b.querySelector(".fp-na-duree")) b.insertAdjacentHTML("beforeend", `<span class="fp-na-duree">${x.duree}</span>`);
  }, true);
  // La visionneuse de Nouvelle fiche : une photo, ou une vidéo qui se lit (Lire, Pause), avec Retirer. Elle se pose
  // au-dessus de la fenêtre, hors du voile.
  function naVisDessiner() {
    const n = FP.na, v = n && n.vis;
    let boite = document.getElementById("fp-na-vis");
    if (!v) { if (boite) boite.remove(); return; }
    const liste = n[v.t], x = liste[v.i];
    if (!x) { n.vis = null; if (boite) boite.remove(); return; }
    const video = v.t === "videos", nom = video ? "Vidéo" : "Photo";
    const media = video
      ? `<div class="fp-video" id="fp-na-video"><video src="${esc(x.src)}" playsinline preload="metadata"></video><button type="button" class="fp-video-grand" data-a="fp-na-lire" aria-label="Lire">${I.lireGrand}</button><div class="fp-video-barre"><button type="button" class="fp-video-btn" data-a="fp-na-lire" aria-label="Lire">${I.lirePetit}</button><div class="fp-video-piste"><i></i></div><span class="fp-video-temps">${x.duree}</span></div></div>`
      : `<img src="${esc(x.src)}" alt="">`;
    const html = `<div class="fp-vis" role="dialog" aria-modal="true" aria-label="${nom}"><div class="fp-vis-haut"><span>${v.i + 1} / ${liste.length}</span><span class="fp-espace"></span><button type="button" class="fp-vis-btn" data-a="fp-na-vis-retirer">Retirer</button><button type="button" class="fp-vis-btn rond" data-a="fp-na-vis-fermer" aria-label="Fermer">${I.fermer}</button></div>
      <div class="fp-vis-scene"><button type="button" class="fp-vis-fl" data-a="fp-na-vis-pas" data-v="-1" aria-label="Précédente"${v.i <= 0 ? " disabled" : ""}>${I.gauche}</button><div class="fp-vis-media">${media}</div><button type="button" class="fp-vis-fl" data-a="fp-na-vis-pas" data-v="1" aria-label="Suivante"${v.i >= liste.length - 1 ? " disabled" : ""}>${I.droite}</button></div></div>`;
    if (!boite) { boite = document.createElement("div"); boite.id = "fp-na-vis"; document.body.append(boite); }
    boite.innerHTML = html;
    const el = boite.querySelector("video");
    if (el) {
      const maj = () => {
        const lit = !el.paused && !el.ended, cadre = boite.querySelector("#fp-na-video");
        if (!cadre) return;
        cadre.classList.toggle("lecture", lit);
        const grand = cadre.querySelector(".fp-video-grand");
        if (grand) grand.hidden = lit;
        const b = cadre.querySelector(".fp-video-btn");
        b.setAttribute("aria-label", lit ? "Pause" : "Lire");
        b.innerHTML = lit ? I.pause : I.lirePetit;
      };
      el.addEventListener("play", maj); el.addEventListener("playing", maj); el.addEventListener("pause", maj); el.addEventListener("ended", maj);
      el.addEventListener("timeupdate", () => { const p = el.duration ? (el.currentTime / el.duration) * 100 : 0; boite.querySelector("#fp-na-video")?.style.setProperty("--fp-avance", p.toFixed(2) + "%"); });
      el.addEventListener("loadedmetadata", () => { if (isFinite(el.duration)) { const t = boite.querySelector(".fp-video-temps"); if (t) t.textContent = minutes(el.duration); } });
    }
    boite.querySelector(".fp-vis-btn.rond")?.focus({ preventScroll: true });
  }
  function naVisFermer() {
    const n = FP.na;
    if (n) n.vis = null;
    naVisDessiner();
    document.querySelector("#voile .fp-na-mosaique .fp-na-vign")?.focus({ preventScroll: true });
  }
  function naChampsCreation(n) {
    const geneve = n.site === "geneve", e = entree0(n), region = e[1] || "";
    const avec = (n.npa ? n.npa + " " : "") + n.lieu;
    const adresse = n.site === "dubai" ? `${n.lieu}, Émirats arabes unis` : n.site === "marbella" ? `${avec}, Espagne` : /France/.test(region) ? `${avec}, France` : region ? `${avec}, ${region}` : avec;
    const paragraphes = n.texte.split(/\n\s*\n|\n/).map(net).filter(Boolean);
    const premier = paragraphes[0] || n.titre;
    const c = {
      localite: geneve ? n.lieu : NOM_SITE[n.site], adresse, categorie: n.type, transaction: n.transaction,
      prix: n.mode === "demande" ? { surDemande: true } : { montant: +n.prix.replace(/\D/g, ""), devise: n.devise, periode: n.periode },
      titre: net(n.titre), accroche: (/^.{20,}?[.!?…](?=\s+[«"A-ZÀ-ÖØ-Þ]|$)/.exec(premier) || [premier])[0], description: paragraphes, fiche: true,
    };
    if (!geneve) c.quartier = n.lieu;
    if (geneve && /France/.test(region)) c.hors_suisse = true;
    if (n.langue === "en") c.langueOrigine = "en";
    return c;
  }
  Object.assign(A, {
    "fp-na-etape": (v) => { FP.na.etape = +v; naDessiner(); },
    "fp-na-retour": () => { FP.na.etape = Math.max(0, FP.na.etape - 1); naDessiner(); },
    "fp-na-continuer": () => { const n = FP.na; if (naBloque(n)) return; n.etape += 1; n.ouvert = false; naDessiner(); },
    "fp-na-site": (v) => { const n = FP.na; Object.assign(n, { site: v, commune: "", lieu: null, npa: "", ouvert: false, langue: v === "dubai" ? "en" : "fr", devise: DEVISE_SITE[v] }); naDessiner(); },
    "fp-na-lieu": (v) => { const n = FP.na, x = (LIEUX[n.site] || []).find((y) => y[0] === v); const codes = x ? codesDe(x) : []; Object.assign(n, { commune: v, lieu: v, npa: codes.length === 1 ? codes[0] : "", ouvert: false }); naDessiner(); },
    "fp-na-npa": (v) => { FP.na.npa = v; naDessiner(); },
    "fp-na-type": (v) => { FP.na.type = v; naDessiner(); },
    "fp-na-transaction": (v) => { FP.na.transaction = v; naDessiner(); },
    "fp-na-mode": (v) => { FP.na.mode = v; naDessiner(); },
    "fp-na-devise": (v) => { FP.na.devise = v; naDessiner(); },
    "fp-na-periode": (v) => { FP.na.periode = v; naDessiner(); },
    "fp-na-langue": (v) => { FP.na.langue = v; naDessiner(); },
    "fp-na-photos": () => {
      if (!entreePhotoNa) {
        entreePhotoNa = document.createElement("input");
        entreePhotoNa.type = "file"; entreePhotoNa.multiple = true; entreePhotoNa.accept = "image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif"; entreePhotoNa.hidden = true;
        entreePhotoNa.addEventListener("change", () => { const l = [...entreePhotoNa.files]; entreePhotoNa.value = ""; naRecevoirPhotos(l); });
        document.body.append(entreePhotoNa);
      }
      entreePhotoNa.click();
    },
    "fp-na-video": () => {
      if (!entreeVideoNa) {
        entreeVideoNa = document.createElement("input");
        entreeVideoNa.type = "file"; entreeVideoNa.multiple = true; entreeVideoNa.accept = "video/*"; entreeVideoNa.hidden = true;
        entreeVideoNa.addEventListener("change", () => { const l = [...entreeVideoNa.files]; entreeVideoNa.value = ""; naRecevoirVideos(l); });
        document.body.append(entreeVideoNa);
      }
      entreeVideoNa.click();
    },
    "fp-na-voir": (v) => { const n = FP.na; if (!n) return; const [t, i] = v.split(":"); if (!n[t] || !n[t][+i]) return; n.vis = { t, i: +i }; naVisDessiner(); },
    "fp-na-vis-pas": (v) => { const n = FP.na; if (!n || !n.vis) return; n.vis.i = Math.max(0, Math.min(n[n.vis.t].length - 1, n.vis.i + +v)); naVisDessiner(); },
    "fp-na-vis-fermer": () => naVisFermer(),
    "fp-na-vis-retirer": () => {
      const n = FP.na, v = n && n.vis;
      if (!v) return;
      const [x] = n[v.t].splice(v.i, 1);
      if (x) URL.revokeObjectURL(x.src);
      n.vis = null;
      naVisDessiner();
      naDessiner();
      toast(v.t === "videos" ? "Vidéo retirée." : "Photo retirée.");
    },
    "fp-na-lire": () => { const el = document.querySelector("#fp-na-vis video"); if (!el) return; if (el.paused || el.ended) el.play().catch(() => {}); else el.pause(); },
    "fp-na-creer": () => {
      const n = FP.na;
      if (!n || n.envoi) return;
      const photos = n.photos.map((p) => p.fichier), videos = n.videos.map((v) => v.fichier);
      const etat = (e) => { n.envoi = e; if (FP.na === n) naDessiner(); };
      etat(photos.length ? "photos" : "annonce");
      API.creer(naChampsCreation(n)).then(async (r) => {
        const b = remplacerBien(r.annonce);
        if (photos.length) {
          try { const r2 = await API.ajouterPhotos(b.slug, photos); if (r2 && r2.annonce) remplacerBien(r2.annonce); }
          catch (e) { toast(e.message); }
        }
        // Les vidéos partent l'une après l'autre, en parties, par les routes du Portefeuille (gestion/videos.mjs).
        for (const f of videos) {
          etat("video");
          try { const r3 = await API.ajouterVideo(b.slug, f, sansExtension(f.name || "Vidéo")); if (r3 && r3.annonce) remplacerBien(r3.annonce); }
          catch (e) { toast(e.message); }
        }
        n.photos.concat(n.videos).forEach((x) => URL.revokeObjectURL(x.src));
        FP.na = null;
        fermer();
        FP.liste = null;
        chargerListe(true);
        toast("Fiche créée.");
        ouvrir(b.slug, n.langue);
      }).catch((e) => { etat(""); toast(e.message); });
    },
  });
  // La fenêtre Nouvelle fiche fermée (Annuler, Échap, un clic à côté) : elle repart de zéro la fois suivante.
  const annulerFenAvantFiches = A["annuler-fen"];
  A["annuler-fen"] = (v, el, e) => {
    if (FP.na && $("#voile .fp-na")) { if (FP.na.vis) { FP.na.vis = null; naVisDessiner(); } FP.na = null; }
    if (FP.ed && FP.ed.pdf && $("#voile .fp-pdf-feuille")) FP.ed.pdf = null;
    if ($("#voile .fp-fen")) { FP.suite = null; FP.conflit = null; FP.aSupprimer = null; }
    annulerFenAvantFiches(v, el, e);
  };
})();
