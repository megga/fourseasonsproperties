// L'écran « Fiches PDF » (étape 5 du plan de la fiche PDF), d'après la maquette validée par Julien le 17.12.2026 : la
// liste des fiches, l'éditeur (les pages de la fiche, où Greg écrit ; Bloc choisi, Ordre de la fiche, Photos), Nouvelle
// fiche, Télécharger le PDF. Ordinateur dès 1100 px, iPhone en dessous. Les styles : app/fiches.css.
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
    corbeille: svg('<path d="M4 7h16"></path><path d="M10 11v6M14 11v6"></path><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"></path><path d="M9 7V4h6v3"></path>', 20),
    plus: '<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"></path></svg>',
    grand: svg('<path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"></path>', 18),
    etoile: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.5 4.9 2.6 7 9.5 9.5-6.9 2.5-9 4.6-9.5 9.5-.5-4.9-2.6-7-9.5-9.5 6.9-2.5 9-4.6 9.5-9.5z" fill="currentColor"></path></svg>',
  };
  const ALIX = `<span class="fp-alix" role="img" aria-label="Créé par Alix" title="Créé par Alix">${I.etoile}</span>`;
  const BROUILLON_PUCE = '<span class="fp-brouillon">Brouillon</span>';

  /* ─── Le document : des blocs ─── */
  const FIXE = { titreFiche: 1, accroche: 1 };
  const EDIT = { p: 1, titre: 1, puce: 1, accroche: 1, titreFiche: 1 };
  const TEXTE = { p: 1, titre: 1, puce: 1 };
  const NOMS = { titreFiche: "Titre de la fiche", accroche: "Accroche", p: "Paragraphe", titre: "Intertitre", puce: "Liste", det: "Tableau des détails", equip: "Équipements et prestations", saut: "Nouvelle page" };
  const GENRES = [["p", "Paragraphe"], ["titre", "Intertitre"], ["puce", "Liste"]];
  const TRANSFORME = { p: "Transformé en paragraphe.", titre: "Transformé en intertitre.", puce: "Transformé en liste." };
  let NID = 0;
  const phrasesDe = (t) => String(t).split(/(?<=[.!?…»])\s+(?=[«"A-ZÀ-ÖØ-Ý0-9])/);
  const court = (t, n) => (t.length > n ? t.slice(0, n).replace(/\s+\S*$/, "").replace(/[.,;:]$/, "") + "…" : t);
  const net = (t) => String(t ?? "").replace(/\s+/g, " ").trim();
  const libre0 = (d) => d.findIndex((b) => !FIXE[b.k]);
  const accrocheMuette = (d) => { const a = d.find((b) => b.k === "accroche"), p = d.find((b) => b.k === "p"); return !a || !a.t || (!!p && p.t.startsWith(a.t.replace(/[.…]+$/, ""))); };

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
  const modifie = (ed) => !!ed && !ed.chargement && !ed.vide && (ed.force || ecritEncore(ed) || sigDe(ed) !== ed.baseSig);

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
  // Les pages montrées : celles de la carte si elle est celle du document tel qu'il est, sinon la coupe approchée.
  function mise(ed) {
    const c = ed.compo;
    // La même clé, la même description : ses rangs se relisent sur les blocs d'aujourd'hui (une fiche relue en a d'autres).
    return c && c.cle === cleCompo(ed) && Array.isArray(c.carte) ? depuisCarte(ed, { carte: c.carte, ref: serialiser(ed.doc).ref }) : approchee(ed);
  }
  const cleCompo = (ed) => ed.langue + "|" + ed.version + "|" + sigDe(ed);
  // Sur quelle page est chaque bloc (le premier morceau), et lequel ouvre une page.
  function pagesDesBlocs(m) {
    const pageDe = {}, premier = {};
    m.texte.forEach((p, i) => { p.blocs.forEach((e) => { if (pageDe[e.id] == null) pageDe[e.id] = i + 2; }); const f = p.blocs.find((e) => !e.suite); if (f && p.blocs[0] === f) premier[f.id] = i + 2; });
    return { pageDe, premier };
  }
  const nbPages = (m) => 1 + m.texte.length + m.photos.length;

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
        if (FP.ed !== ed || cleCompo(ed) !== cle) return;
        ed.compo = c; ed.statut = ""; ed.erreurCompo = "";
        dessiner();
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
      past: [], fut: [], sel: [], edite: null, texte: "", coupe: null, panneau: "bloc", choisir: false, statut: "", compo: null, erreurCompo: "",
      pdf: null, phSel: null, phEnvoi: false, plein: "", feuille: null, titreListe: f ? f.titre : "", force: false,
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
    Object.assign(ed, { past: [], fut: [], sel: [], edite: null, texte: "", coupe: null, phSel: null, feuille: null });
  }
  function restaurer(ed, local) {
    const f = local.fiche;
    ed.doc = docDeFiche({ ...f, details: ed.info.details, equipements: ed.info.equipements });
    const toutes = photosAnnonce(ed.slug, f.photos);
    ed.ph = { liste: f.photos.filter((p) => toutes.includes(p)), retirees: toutes.filter((p) => !f.photos.includes(p)) };
    if (!ed.ph.liste.length) ed.ph = { liste: toutes.slice(0, 1), retirees: toutes.slice(1) };
  }

  /* ─── Les gestes sur le document : un pas d'annulation chacun ─── */
  const docEd = () => FP.ed.doc;
  const bloc = (id) => (FP.ed.doc.find((b) => b.id === id) || null);
  function pas(ed) { ed.past = [...ed.past, { doc: clone(ed.doc), ph: clone(ed.ph) }].slice(-80); ed.fut = []; }
  function apres(ed, texte) {
    ed.coupe = null;
    garderLocal(ed);
    composer();
    dessiner();
    if (texte && tel()) toast(texte, { libelle: "Annuler", faire: annuler });
  }
  function appliquer(f, texte) {
    const ed = FP.ed;
    if (!ed) return;
    const avant = JSON.stringify(ed.doc);
    const d = clone(ed.doc);
    f(d);
    if (JSON.stringify(d) === avant) return;
    pas(ed);
    ed.doc = d;
    apres(ed, texte);
  }
  // Une photo envoyée reste dans l'annonce : revenir en arrière la range parmi les retirées de la fiche.
  function phNorme(ed, ph) {
    const n = clone(ph), toutes = photosAnnonce(ed.slug, [...ph.liste, ...ph.retirees]);
    toutes.forEach((p) => { if (!n.liste.includes(p) && !n.retirees.includes(p)) n.retirees.unshift(p); });
    return n;
  }
  function annuler() {
    const ed = FP.ed;
    if (!ed || !ed.past.length) return;
    const e = ed.past.at(-1);
    ed.fut = [{ doc: clone(ed.doc), ph: clone(ed.ph) }, ...ed.fut]; ed.past = ed.past.slice(0, -1);
    ed.doc = e.doc; ed.ph = phNorme(ed, e.ph); ed.edite = null; ed.sel = ed.sel.filter((id) => ed.doc.some((b) => b.id === id));
    apres(ed);
  }
  function retablir() {
    const ed = FP.ed;
    if (!ed || !ed.fut.length) return;
    ed.past = [...ed.past, { doc: clone(ed.doc), ph: clone(ed.ph) }]; const e = ed.fut[0]; ed.fut = ed.fut.slice(1);
    ed.doc = e.doc; ed.ph = phNorme(ed, e.ph); ed.edite = null; ed.sel = ed.sel.filter((id) => ed.doc.some((b) => b.id === id));
    apres(ed);
  }
  const cibles = (id) => (FP.ed.sel.includes(id) ? FP.ed.sel : [id]);
  function transformer(id, k) {
    const ids = cibles(id);
    appliquer((d) => d.forEach((b) => { if (ids.includes(b.id) && TEXTE[b.k]) b.k = k; }), TRANSFORME[k]);
  }
  // « Commencer une nouvelle page ici » : une nouvelle page avant le bloc ; la même commande la retire.
  function basculerSaut(id) {
    const d = docEd(), i = d.findIndex((b) => b.id === id);
    if (i < 0) return;
    if (d[i].k === "saut") return appliquer((x) => x.splice(x.findIndex((b) => b.id === id), 1), "Nouvelle page retirée.");
    if (i > 0 && d[i - 1].k === "saut") return appliquer((x) => x.splice(x.findIndex((b) => b.id === id) - 1, 1), "Nouvelle page retirée.");
    appliquer((x) => x.splice(x.findIndex((b) => b.id === id), 0, { id: ++NID, k: "saut" }), "Nouvelle page posée.");
  }
  const poserSautApres = (id) => appliquer((d) => { const i = d.findIndex((b) => b.id === id); d.splice(i + 1, 0, { id: ++NID, k: "saut" }); }, "Nouvelle page posée.");
  function bouger(id, sens) {
    const ids = cibles(id);
    appliquer((d) => {
      const lo = d.findIndex((b) => ids.includes(b.id)), hi = d.length - 1 - [...d].reverse().findIndex((b) => ids.includes(b.id));
      if (sens < 0 && lo > libre0(d)) { const [x] = d.splice(lo - 1, 1); d.splice(hi, 0, x); }
      if (sens > 0 && hi < d.length - 1) { const [x] = d.splice(hi + 1, 1); d.splice(lo, 0, x); }
    }, sens < 0 ? "Monté." : "Descendu.");
  }
  function deplacer(de, vers, apresCible) {
    if (de === vers) return;
    FP.ed.sel = [de];
    appliquer((d) => {
      if (FIXE[(d.find((b) => b.id === de) || {}).k]) return;
      const [x] = d.splice(d.findIndex((b) => b.id === de), 1);
      const cible = d.find((b) => b.id === vers);
      if (!cible || FIXE[cible.k]) { d.splice(libre0(d) < 0 ? d.length : libre0(d), 0, x); return; }
      d.splice(d.findIndex((b) => b.id === vers) + (apresCible ? 1 : 0), 0, x);
    }, "Déplacé.");
  }
  function fusionner(id) {
    appliquer((d) => {
      const i = d.findIndex((b) => b.id === id), n = d[i + 1];
      if (!n || n.k !== "p" || d[i].k !== "p") return;
      d[i].t = d[i].t.replace(/\s+$/, "") + " " + n.t;
      d.splice(i + 1, 1);
    }, "Paragraphes fusionnés.");
  }
  function couper(id, k) {
    appliquer((d) => {
      const i = d.findIndex((b) => b.id === id), ph = phrasesDe(d[i].t);
      if (k < 1 || k >= ph.length) return;
      d[i].t = ph.slice(0, k).join(" ");
      d.splice(i + 1, 0, { id: ++NID, k: d[i].k, t: ph.slice(k).join(" ") });
    }, "Paragraphe coupé en deux.");
    FP.ed.feuille = null;
  }
  function retirerBlocs() {
    const ed = FP.ed, ids = ed.sel.filter((id) => { const b = bloc(id); return b && EDIT[b.k] && b.k !== "titreFiche"; });
    if (!ids.length) return;
    pas(ed);
    ed.doc = ed.doc.filter((b) => !ids.includes(b.id));
    Object.assign(ed, { sel: [], edite: null, feuille: null, choisir: false });
    fermerFeuille();
    apres(ed);
    toast(ids.length > 1 ? ids.length + " blocs retirés de la fiche." : "Bloc retiré de la fiche.", { libelle: "Annuler", faire: annuler });
  }

  /* ─── Écrire dans la page ─── */
  function ouvrirTexte(id, curseur) {
    const ed = FP.ed, b = bloc(id);
    if (!b || !EDIT[b.k]) return;
    Object.assign(ed, { edite: id, texte: b.t || "", sel: [id], coupe: null, panneau: "bloc", curseur: curseur ?? null });
    dessiner();
  }
  // Le texte écrit entre dans le document : un texte vide ne s'enregistre pas ; un paragraphe neuf resté vide part.
  function validerTexte(redessiner = true) {
    const ed = FP.ed;
    if (!ed || ed.edite == null) return;
    const id = ed.edite, t = net(ed.texte), b = bloc(id);
    ed.edite = null; ed.texte = "";
    if (b && !t && !b.t && !FIXE[b.k]) { ed.doc = ed.doc.filter((x) => x.id !== id); ed.sel = []; ed.past = ed.past.slice(0, -1); }
    else if (b && (t || b.k === "accroche") && t !== b.t) { pas(ed); b.t = t; if (tel()) toast("Texte modifié.", { libelle: "Annuler", faire: annuler }); }
    garderLocal(ed);
    composer();
    if (redessiner) dessiner();
  }
  function annulerTexte() {
    const ed = FP.ed;
    if (!ed || ed.edite == null) return;
    const id = ed.edite, b = bloc(id);
    ed.edite = null; ed.texte = "";
    if (b && !b.t && !FIXE[b.k]) { ed.doc = ed.doc.filter((x) => x.id !== id); ed.sel = []; ed.past = ed.past.slice(0, -1); }
    clearTimeout(ed.tLocal);
    garderLocal(ed);
    composer();
    dessiner();
  }
  // Entrée : coupe au curseur ; à la fin du texte, un nouveau paragraphe (après un intertitre aussi).
  function entree() {
    const ed = FP.ed, el = document.getElementById("ed-texte");
    if (!ed || ed.edite == null || !el) return;
    const v = el.value, pos = el.selectionStart, a = net(v.slice(0, pos)), z = net(v.slice(pos));
    const b = bloc(ed.edite);
    if (!a || !b || FIXE[b.k]) return;
    if (z) return couperIci();
    const nid = ++NID;
    pas(ed);
    const i = ed.doc.findIndex((x) => x.id === b.id);
    ed.doc[i].t = a;
    ed.doc.splice(i + 1, 0, { id: nid, k: b.k === "titre" ? "p" : b.k, t: "" });
    Object.assign(ed, { edite: nid, texte: "", sel: [nid], curseur: 0 });
    garderLocal(ed); composer(); dessiner();
  }
  function couperIci() {
    const ed = FP.ed, el = document.getElementById("ed-texte");
    if (!ed || ed.edite == null || !el) return;
    const v = el.value, pos = el.selectionStart, a = net(v.slice(0, pos)), z = net(v.slice(pos)), b = bloc(ed.edite);
    if (!b || FIXE[b.k]) return;
    if (!a || !z) { toast("Placez le curseur là où le nouveau paragraphe doit commencer."); el.focus(); return; }
    const nid = ++NID;
    pas(ed);
    const i = ed.doc.findIndex((x) => x.id === b.id);
    ed.doc[i].t = a;
    ed.doc.splice(i + 1, 0, { id: nid, k: b.k, t: z });
    Object.assign(ed, { edite: nid, texte: z, sel: [nid], curseur: 0 });
    garderLocal(ed); composer(); dessiner();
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
      if (modifie(ed) || ed.edite != null) return;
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
    if (!ed || !modifie(ed)) return suite();
    FP.suite = suite;
    fenetre({ titre: "Enregistrer les modifications ?", large: true, cls: "fp-fen",
      pied: `<button type="button" class="btn btn-blanc gauche" data-a="fp-abandonner">Abandonner</button><button type="button" class="btn btn-blanc" data-a="annuler-fen">Continuer la saisie</button><button type="button" class="btn" data-a="fp-enregistrer-suivre">Enregistrer</button>` });
  }
  function fermerEditeur() {
    const ed = FP.ed;
    if (ed) clearTimeout(ed.tCompo);
    FP.ed = null; FP.vis = null;
    chargerListe(true);
    dessiner();
  }
  function changerLangue(l) {
    const ed = FP.ed;
    if (!ed || l === ed.langue) return;
    avantDeQuitter(() => {
      clearTimeout(ed.tCompo);
      Object.assign(ed, { langue: l, chargement: true, compo: null, erreurCompo: "", statut: "", pdf: null, traduction: false, past: [], fut: [], sel: [], edite: null, texte: "" });
      dessiner();
      lire(ed);
    });
  }

  /* ─── Les pages ─── */
  const capitales = (t) => String(t || "").toLocaleUpperCase(FP.ed && FP.ed.langue === "en" ? "en" : "fr");
  const MOTS = { fr: { equipements: "Équipements et prestations", contact: "Votre contact", tel: "Tél." }, en: { equipements: "Amenities", contact: "Your contact", tel: "Tel." } };
  function blocPage(e, ed, ctx) {
    const b = e.id === -1 ? { id: -1, k: "contact" } : bloc(e.id);
    if (!b) return "";
    const mots = MOTS[ed.langue === "en" ? "en" : "fr"];
    const enEdition = !tel() && ed.edite === b.id;
    const ta = (cls) => `<textarea id="ed-texte" class="fp-ed ${cls}" rows="1" aria-label="Texte du bloc" spellcheck="true">${esc(ed.texte)}</textarea>`;
    let corps = "";
    if (b.k === "accroche") corps = enEdition ? ta("fp-tacc") : `<p class="fp-tacc">${esc(b.t)}</p>`;
    else if (b.k === "p") {
      if (enEdition) corps = ta("fp-tp");
      else if (!tel() && ed.coupe === b.id) corps = `<p class="fp-tp">${phrasesDe(b.t).map((t, j) => `${j ? `<button type="button" class="fp-ciseau" data-a="fp-couper" data-v="${j}" aria-label="Couper ici" title="Couper ici">${I.ciseau}</button>` : ""}<span>${esc(t)} </span>`).join("")}</p>`;
      else corps = `<p class="fp-tp">${esc(b.t)}</p>`;
    } else if (b.k === "titre") corps = enEdition ? ta("fp-th") : `<h3 class="fp-th">${esc(b.t)}</h3>`;
    else if (b.k === "puce") corps = enEdition ? ta("fp-tl") : `<p class="fp-tl">${esc(b.t)}</p>`;
    else if (b.k === "det") {
      const rows = e.rows || ed.info.details.map((_, i) => i);
      corps = rows.map((i) => ed.info.details[i]).filter(Boolean).map(([l, v]) => `<div class="fp-tr"><span>${esc(l)}</span><span>${esc(v)}</span></div>`).join("");
    } else if (b.k === "equip") {
      const items = e.items || ed.info.equipements.map((_, i) => i);
      corps = `${e.titreEq !== false && (e.titreEq || !e.items) ? `<div class="fp-tt">${esc(capitales(mots.equipements))}</div>` : ""}${items.length ? `<div class="fp-teq">${items.map((i) => ed.info.equipements[i]).filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join("")}</div>` : ""}`;
    } else if (b.k === "contact") {
      const c = ed.info.contact || {};
      const lignes = [c.email, c.telephone && `${mots.tel} ${c.telephone}`, c.site].filter(Boolean);
      corps = `<div class="fp-tt">${esc(capitales(mots.contact))}</div><div class="fp-tc">${esc(c.nom || "")}</div>${c.fonction ? `<p class="fp-tp">${esc(c.fonction)}</p>` : ""}${lignes.map((l) => `<p class="fp-tp">${esc(l)}</p>`).join("")}`;
    }
    // La suite d'un bloc commencé sur la page d'avant : sa fin, jusqu'où elle descend.
    if (e.suite) corps = `<div style="display:flex;flex-direction:column;justify-content:flex-end;overflow:hidden;height:${e.h != null ? Math.max(14, Math.round(e.h * 520 / 595.28)) + "px" : "100%"}">${corps}</div>`;
    if (b.k === "contact") return `<div class="fp-b">${corps}</div>`;
    const cls = ["fp-b", ed.sel.includes(b.id) ? "fp-sel" : ""].filter(Boolean).join(" ");
    const mobile = !FIXE[b.k];
    const zone = ctx.sautPossible(b.id) && !tel() ? `<div class="fp-zone-saut"><button type="button" tabindex="-1" data-a="fp-saut-apres" data-v="${b.id}" aria-label="Commencer une nouvelle page après ce bloc" data-bulle="Nouvelle page">+</button></div>` : "";
    const clavier = e.suite || enEdition ? "" : ` tabindex="0" role="button" aria-pressed="${ed.sel.includes(b.id)}"`;
    return `<div class="${cls}" data-cible="${b.id}" id="${e.suite ? "" : "pg-b-" + b.id}" data-a="fp-bloc" data-v="${b.id}"${clavier}>${mobile && !tel() && !e.suite ? `<button type="button" class="fp-poignee" tabindex="-1" data-poignee="${b.id}" aria-label="Déplacer le bloc">${I.poignee}</button>` : ""}${zone}${corps}</div>`;
  }
  const pied = (ed, n) => `<div class="fp-pied">${ed.version === "marque" ? '<span class="fp-marque">FOUR SEASONS PROPERTIES</span>' : "<span></span>"}<span></span><span>${String(n).padStart(2, "0")}</span></div>`;
  function pagesHtml(ed, m) {
    const tf = ed.doc.find((b) => b.k === "titreFiche"), c0 = ed.ph.liste[0];
    const titreEdition = !tel() && tf && ed.edite === tf.id;
    const chiffres = (ed.info.chiffres || []).slice(0, 4);
    const { pageDe } = pagesDesBlocs(m);
    const d = ed.doc;
    const ctx = {
      sautPossible: (id) => { const i = d.findIndex((b) => b.id === id), b = d[i], n = d.slice(i + 1).find((x) => x.k === "saut" || montre(x, ed)); return !!(b && n && b.k !== "saut" && n.k !== "saut" && pageDe[n.id] != null && pageDe[n.id] === pageDe[b.id]); },
    };
    // La couverture du vrai PDF (gabarit Typst du socle, fiche.typ) : sur la photo, le logo en version de marque, la mention
    // confidentielle puis l'adresse en petites capitales blanches ; dessous, le titre, les chiffres clés (quatre au plus, sur
    // une rangée, un filet entre deux cases, le nombre puis son unité), un filet et le prix à droite. Pas de pied de page.
    const caseChiffre = (c) => { const v = net(c.valeur), [, nombre, unite] = /^(\d(?:[\d’',. ]*\d)?)\s*(.*)$/.exec(v) || [null, v, ""];
      return `<div class="fp-couv-case"><span class="fp-couv-lib">${esc(capitales(c.libelle))}</span><span class="fp-couv-val"><strong class="fp-couv-chiffre">${esc(nombre.trim())}</strong>${unite ? `<span class="fp-couv-unite">${esc(unite)}</span>` : ""}</span></div>`; };
    const out = [`<div class="fp-pg fp-pg-couv" id="page-1"><div class="fp-couv-photo" data-a="fp-photo-page" data-v="0">${photo(c0, true)}<span class="fp-couv-voile"></span>${ed.version === "marque" ? '<span class="fp-couv-voile-haut"></span><img class="fp-couv-logo" src="/images/65c68ba9c5c43c52f3496be5_logo-dark-mode.svg" alt="">' : ""}<div class="fp-couv-sur">${ed.info.confidentiel ? `<small class="fp-couv-conf">${esc(capitales(ed.info.confidentiel))}</small>` : ""}${ed.info.adresse ? `<small class="fp-couv-lieu">${esc(capitales(ed.info.adresse))}</small>` : ""}</div></div>
      <div class="fp-couv-tx"><div class="fp-couv-tz${tf && ed.sel.includes(tf.id) ? " fp-sel" : ""}" data-a="fp-bloc" data-v="${tf ? tf.id : ""}">${titreEdition ? `<textarea id="ed-texte" class="fp-ed fp-couv-titre" rows="1" aria-label="Titre de la fiche">${esc(ed.texte)}</textarea>` : `<div class="fp-couv-titre">${esc(tf ? tf.t : "")}</div>`}</div>
      ${chiffres.length ? `<div class="fp-couv-chiffres" style="--fp-cases:${chiffres.length}">${chiffres.map(caseChiffre).join("")}</div>` : ""}<div class="fp-couv-bas"><em class="fp-couv-prix">${esc(net(ed.info.prix || ""))}</em></div></div></div>`];
    m.texte.forEach((p, i) => {
      const n = i + 2;
      if (p.saut != null && i > 0) out.push(`<div class="fp-entre"><span>Nouvelle page ici</span><button type="button" class="fp-outil" data-a="fp-saut-retirer" data-v="${p.saut}">Retirer</button></div>`);
      out.push(`<div class="fp-pg fp-pg-texte" id="page-${n}"><div class="fp-pg-corps" style="max-height:${H_PAGE}px">${p.blocs.map((e) => blocPage(e, ed, ctx)).join("")}</div>${pied(ed, n)}</div>`);
    });
    m.photos.forEach((l, k) => {
      const n = m.texte.length + 2 + k;
      out.push(`<div class="fp-pg" id="page-${n}">${l.map((j) => ed.ph.liste[j]).filter(Boolean).map((src) => `<div class="fp-photo" data-a="fp-photo-page" data-v="${ed.ph.liste.indexOf(src)}">${photo(src)}</div>`).join("")}${pied(ed, n)}</div>`);
    });
    return out.join("");
  }

  /* ─── L'éditeur, sur ordinateur ─── */
  const langueBtns = (ed) => `<div class="fp-langue" role="group" aria-label="Langue">${[["fr", "Français"], ["en", "Anglais"]].map(([l, n]) => `<button type="button" data-a="fp-langue" data-v="${l}" aria-pressed="${ed.langue === l}">${n}</button>`).join("")}</div>`;
  const etatDoc = (ed) => `<span class="fp-etat-doc">${ed.alix ? ALIX : ""}${!ed.chargement && !ed.erreurLecture && ed.brouillon && !ed.vide ? BROUILLON_PUCE : ""}</span>`;
  const statut = (ed) => `<span class="fp-statut-place" role="status">${ed.statut === "attente" ? '<span class="fp-statut">Mise en page…</span>' : ""}</span>`;
  const nbPagesTexte = (n) => pluriel(n, "page", "pages");
  const erreurCompo = (ed) => (ed.erreurCompo ? `<div class="fp-erreur" role="alert"><span>${esc(ed.erreurCompo)}</span><button type="button" class="btn btn-blanc" data-a="fp-recomposer">Réessayer</button></div>` : "");
  const desactiveEnr = (ed) => ed.chargement || ed.vide || ed.enr || !!ed.erreurLecture || (ed.enregistree && !modifie(ed));
  function scene(ed, m) {
    if (ed.erreurLecture) return `<div class="fp-insp-vide" role="alert"><b>La fiche n’a pas pu être lue.</b><button type="button" class="btn btn-blanc" data-a="fp-relire" style="margin-top:16px">Réessayer</button></div>`;
    if (ed.chargement) return '<div class="fp-insp-vide"><span class="fp-roue" style="display:inline-block"></span></div>';
    if (ed.vide) return `<div class="fp-insp-vide">${ed.traduction ? '<button type="button" class="btn" disabled>Traduction…</button>' : '<button type="button" class="btn" data-a="fp-traduire">Traduire</button>'}</div>`;
    return `${erreurCompo(ed)}<div class="fp-pages fp-actif${ed.statut === "attente" ? " fp-pale" : ""}" id="fp-pages">${pagesHtml(ed, m)}</div>`;
  }
  function vueBureau(ed) {
    const m = ed.chargement || ed.vide || ed.erreurLecture ? null : mise(ed);
    const n = m ? nbPages(m) : 0;
    return `<div class="fp-ecran"><div class="fp-tete">
      <button type="button" class="fp-retour" data-a="fp-retour">← Fiches PDF</button>
      ${langueBtns(ed)}<span class="fp-espace"></span>
      <div class="fp-annuler-retablir"><button type="button" class="fp-rond" data-a="fp-annuler" aria-label="Annuler" title="Annuler"${ed.past.length ? "" : " disabled"}>${I.annuler}</button><button type="button" class="fp-rond" data-a="fp-retablir" aria-label="Rétablir" title="Rétablir"${ed.fut.length ? "" : " disabled"}>${I.retablir}</button></div>
      <button type="button" class="btn btn-blanc" id="fp-pdf-bouton" data-a="fp-pdf" aria-expanded="${!!ed.pdf}"${ed.chargement || ed.erreurLecture || ed.vide ? " disabled" : ""}>Télécharger</button>
      <button type="button" class="btn" data-a="fp-enregistrer"${desactiveEnr(ed) ? " disabled" : ""}>Enregistrer</button></div>
      <div class="fp-corps"><div class="fp-scene">
        <div class="fp-pages-tete">${etatDoc(ed)}<span class="fp-espace"></span>${statut(ed)}${m ? `<span class="fp-nbp">${nbPagesTexte(n)}</span>` : ""}
          <div class="choix-groupe petit" role="group" aria-label="Version">${[["marque", "Avec coordonnées"], ["anonyme", "Anonyme"]].map(([v, l]) => `<button type="button" data-a="fp-version" data-v="${v}" aria-pressed="${ed.version === v}">${l}</button>`).join("")}</div></div>
        <div class="fp-defile" id="fp-defile" data-defile>${scene(ed, m)}${ed.edite != null && !ed.vide ? `<div class="fp-barre-bloc" id="fp-barre" role="toolbar" aria-label="Texte du bloc"${FIXE[(bloc(ed.edite) || {}).k] ? " hidden" : ""}><button type="button" data-a="fp-couper-ici">${I.couper}Couper ici</button></div>` : ""}</div>
      </div>${ed.chargement || ed.vide || ed.erreurLecture ? '<aside class="fp-insp"></aside>' : panneau(ed, m)}</div>${ed.pdf ? panneauPdf(ed) : ""}${visionneuse()}</div>`;
  }

  /* ─── Le panneau de droite ─── */
  const peutReprendre = (ed) => ed.enregistree || modifie(ed);
  function panneau(ed, m) {
    const ong = [["bloc", "Bloc choisi"], ["ordre", "Ordre de la fiche"], ["photos", "Photos"]];
    const corps = ed.panneau === "ordre" ? panneauOrdre(ed, m) : ed.panneau === "photos" ? `<div class="fp-insp-corps fp-ph-corps">${voletPhotos(ed, false)}</div>` : `<div class="fp-insp-corps">${panneauBloc(ed)}</div>`;
    return `<aside class="fp-insp"><div class="fp-onglets" role="tablist">${ong.map(([k, n]) => `<button type="button" role="tab" aria-selected="${ed.panneau === k}" data-a="fp-onglet" data-v="${k}">${n}</button>`).join("")}</div>${corps}</aside>`;
  }
  function selInfo(ed) {
    const d = ed.doc, sel0 = ed.sel.length ? bloc(ed.sel[0]) : null, i0 = sel0 ? d.indexOf(sel0) : -1;
    const blocs = ed.sel.map(bloc).filter(Boolean);
    const selTexte = blocs.length > 0 && blocs.every((b) => TEXTE[b.k]);
    return {
      sel0, i0, blocs, selTexte, unSeul: blocs.length === 1,
      selMobile: blocs.length > 0 && blocs.every((b) => !FIXE[b.k]),
      selRetirable: blocs.length > 0 && blocs.every((b) => EDIT[b.k] && b.k !== "titreFiche"),
      suivant: i0 >= 0 ? d[i0 + 1] : null,
      sautAvant: !!sel0 && (sel0.k === "saut" || (i0 > 0 && d[i0 - 1].k === "saut")),
      nom: blocs.length > 1 ? blocs.length + " blocs choisis" : sel0 ? NOMS[sel0.k] : "",
      extrait: blocs.length > 1 || !sel0 ? "" : sel0.t ? court(sel0.t, 110) : sel0.k === "det" ? ed.info.details.map((x) => x[0]).join(", ") : sel0.k === "equip" ? ed.info.equipements.slice(0, 4).join(", ") : "",
    };
  }
  const act = (a, v, icone, texte, off) => `<button type="button" class="fp-act" data-a="${a}"${v != null ? ` data-v="${v}"` : ""}${off ? " disabled" : ""}>${icone}${texte}</button>`;
  function panneauBloc(ed) {
    const s = selInfo(ed);
    if (!s.sel0) return `<div class="fp-insp-vide"><b>Aucun bloc choisi</b></div>${peutReprendre(ed) ? '<button type="button" class="fp-lien fp-reprendre" data-a="fp-reprendre">Reprendre la fiche du site</button>' : ""}`;
    const id = s.sel0.id, parts = [`<div class="fp-insp-t"><span class="fp-g">${esc(s.nom)}</span>${s.extrait ? `<p>${esc(s.extrait)}</p>` : ""}</div>`];
    const enCoupe = s.unSeul && ed.coupe === id;
    if (enCoupe) {
      parts.push(`<section><h3 class="fp-h">Couper en deux paragraphes</h3>${act("fp-ne-pas-couper", null, "", "Ne pas couper").replace('class="fp-act"', 'class="fp-act fp-ne-pas-couper"')}</section>`);
      return parts.join("");
    }
    if (s.selTexte) parts.push(`<section><h3 class="fp-h">Forme</h3><div class="fp-formes">${GENRES.map(([k, l]) => `<button type="button" class="fp-forme" data-a="fp-forme" data-v="${k}" aria-pressed="${s.blocs.every((b) => b.k === k)}">${I[k]}${l}</button>`).join("")}</div></section>`);
    if (s.unSeul && s.sel0.k === "p") {
      const phr = phrasesDe(s.sel0.t);
      parts.push(`<section><h3 class="fp-h">Paragraphes</h3>${act("fp-fusionner", null, I.fusion, "Fusionner avec le paragraphe suivant", !(s.suivant && s.suivant.k === "p"))}${act("fp-coupe", null, I.couper, "Couper en deux paragraphes", phr.length < 2)}</section>`);
    }
    if (s.selMobile) {
      const d = ed.doc, lo = d.findIndex((b) => ed.sel.includes(b.id)), hi = d.length - 1 - [...d].reverse().findIndex((b) => ed.sel.includes(b.id));
      parts.push(`<section><h3 class="fp-h">Place</h3><div class="fp-deux">${act("fp-bouger", -1, I.haut, "Monter", lo <= libre0(d))}${act("fp-bouger", 1, I.bas, "Descendre", hi >= d.length - 1)}</div></section>`);
      if (s.unSeul) parts.push(`<section><h3 class="fp-h">Page</h3>${act("fp-saut", null, I.page, s.sautAvant ? "Retirer la nouvelle page" : "Commencer une nouvelle page ici")}</section>`);
    }
    if (s.selRetirable) parts.push(`<section>${act("fp-retirer", null, I.fermer, "Retirer de la fiche")}</section>`);
    return parts.join("");
  }
  const icone = (k) => I[k] || "";
  function lignesOrdre(ed, m) {
    const d = ed.doc, { premier } = pagesDesBlocs(m), muette = accrocheMuette(d);
    const out = [`<div class="fp-fixe">${I.couv}<span>Couverture</span><span>Page 1</span></div>`];
    d.forEach((b) => {
      if (b.k === "titreFiche" || (b.k === "accroche" && muette)) return;
      if (premier[b.id]) out.push(`<div class="fp-repere" id="rp-${b.id}">Page ${premier[b.id]}</div>`);
      const choix = ed.choisir && TEXTE[b.k];
      const cls = ["fp-ligne", ed.sel.includes(b.id) ? "fp-sel" : ""].filter(Boolean).join(" ");
      const tete = ed.choisir ? (choix ? `<span class="fp-case${ed.sel.includes(b.id) ? " on" : ""}">${I.coche}</span>` : "") : !FIXE[b.k] ? `<button type="button" class="fp-poignee" tabindex="-1" data-poignee="${b.id}" aria-label="Déplacer le bloc">${I.poignee}</button>` : "";
      let lc;
      if (b.k === "saut") lc = '<span class="fp-saut-l">Nouvelle page ici</span>';
      else if (b.k === "det") lc = `<span class="fp-ico">${I.det}</span><span class="fp-lc"><span class="fp-lt titre">${NOMS.det}<small>${esc(ed.info.details.slice(0, 2).map((x) => x[0]).join(", "))}</small></span></span>`;
      else if (b.k === "equip") lc = `<span class="fp-ico">${I.equip}</span><span class="fp-lc"><span class="fp-lt titre">${NOMS.equip}<small>${esc(ed.info.equipements.slice(0, 2).join(", "))}</small></span></span>`;
      else lc = `<span class="fp-ico">${icone(b.k === "accroche" ? "p" : b.k)}</span><span class="fp-lc"><span class="fp-g">${NOMS[b.k]}</span><span class="fp-lt${b.k === "titre" ? " titre" : b.k === "puce" ? " puce" : ""}">${esc(b.t)}</span></span>`;
      out.push(`<div class="${cls}" data-cible="${b.id}" id="pl-${b.id}" data-a="fp-ligne" data-v="${b.id}" tabindex="0" role="button" aria-pressed="${ed.sel.includes(b.id)}">${tete}${lc}</div>`);
    });
    const nPh = m.photos.length, p1 = 2 + m.texte.length;
    if (nPh) out.push(`<div class="fp-fixe">${I.photos}<span>Photos</span><span>${nPh > 1 ? `Pages ${p1} à ${p1 + nPh - 1}` : `Page ${p1}`}</span></div>`);
    return out.join("");
  }
  function piedChoix(ed) {
    const s = selInfo(ed);
    if (!ed.sel.length) return "";
    return `<div class="fp-ordre-pied">${s.selTexte ? `<div class="fp-formes">${GENRES.map(([k, l]) => `<button type="button" class="fp-forme" data-a="fp-forme" data-v="${k}" aria-pressed="${s.blocs.every((b) => b.k === k)}">${I[k]}${l}</button>`).join("")}</div>` : ""}${s.selRetirable ? act("fp-retirer", null, I.fermer, "Retirer de la fiche") : ""}</div>`;
  }
  function panneauOrdre(ed, m) {
    const barre = ed.choisir
      ? `<div class="fp-ordre-barre"><span>${ed.sel.length ? pluriel(ed.sel.length, "bloc choisi", "blocs choisis") : ""}</span><button type="button" class="fp-lien fp-ok-choix" data-a="fp-choisir" data-v="0">OK</button></div>`
      : `<div class="fp-ordre-barre"><button type="button" class="fp-lien" data-a="fp-choisir" data-v="1">Choisir plusieurs blocs</button></div>`;
    return `${barre}<div class="fp-ordre-liste" id="fp-ordre" data-defile>${lignesOrdre(ed, m)}</div>${ed.choisir ? piedChoix(ed) : ""}`;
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
    const mod = modifie(ed);
    return `<div class="fp-pdf-lab">Langue</div><div class="choix-groupe petit" role="group" aria-label="Langue">${[["fr", "Français"], ["en", "Anglais"]].map(([l, n]) => `<button type="button" data-a="fp-pdf-choix" data-v="langue:${l}" aria-pressed="${p.langue === l}">${n}</button>`).join("")}</div>
      <div class="fp-pdf-lab">Version</div><div class="choix-groupe petit" role="group" aria-label="Version">${[["marque", "Avec coordonnées"], ["anonyme", "Anonyme"]].map(([v, n]) => `<button type="button" data-a="fp-pdf-choix" data-v="version:${v}" aria-pressed="${p.version === v}">${n}</button>`).join("")}</div>
      ${mod ? '<button type="button" class="btn fp-plein" data-a="fp-pdf-lancer" data-v="1">Enregistrer et télécharger</button><button type="button" class="fp-lien fp-centre" data-a="fp-pdf-lancer" data-v="0">Télécharger la fiche enregistrée</button>' : '<button type="button" class="btn fp-plein" data-a="fp-pdf-lancer" data-v="0">Télécharger le PDF</button>'}`;
  }
  function ouvrirPdf() {
    const ed = FP.ed;
    if (!ed) return;
    if (ed.edite != null) validerTexte(false);
    ed.pdf = FP.pdfAttente && FP.pdfAttente.slug === ed.slug ? { ...FP.pdfAttente.choix, etape: "attente" } : { etape: "choix", langue: ed.langue, version: ed.version };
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
      FP.pdfAttente = { slug: ed.slug, choix };
      if (ed.pdf) ed.pdf = { ...choix, etape: "attente" };
      redessinerPdf();
      fetch(lien, { credentials: "same-origin" }).then(async (r) => {
        if (r.status === 401) { location.href = "/gestion/connexion"; return; }
        if (!r.ok) throw new Error();
        const nom = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") || "")?.[1] || "fiche.pdf";
        const blob = await r.blob();
        FP.pdfPret = { url: URL.createObjectURL(blob), nom, fichier: new File([blob], nom, { type: "application/pdf" }) };
        FP.pdfAttente = null;
        const ouvert = FP.ed === ed && ed.pdf && ed.pdf.etape === "attente";
        if (ouvert) { ed.pdf = { ...choix, etape: "pret" }; redessinerPdf(); }
        else toast("Le PDF est prêt.", { libelle: tel() && navigator.share ? "Partager" : "Ouvrir", faire: () => ouvrirPdfPret(tel()) });
      }).catch(() => {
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
    const m = ed.chargement || ed.vide || ed.erreurLecture ? null : mise(ed);
    const n = m ? nbPages(m) : 0;
    let calque = "";
    if (ed.plein === "ordre" && m) calque = pleinOrdre(ed, m);
    if (ed.plein === "photos" && m) calque = pleinPhotos(ed);
    if (ed.edTel) calque += editeurTel(ed);
    return `<div class="fp-ecran"><div class="fp-tel-tete"><button type="button" class="fp-retour" data-a="fp-retour">← Fiches PDF</button><span class="fp-espace"></span>${langueBtns(ed)}</div>
      <div class="fp-tel-pages" id="fp-defile" data-defile>${!ed.chargement && !ed.erreurLecture && !ed.vide ? `<div class="fp-tel-outils">${etatDoc(ed)}<div class="fp-tel-outils-l"><button type="button" class="btn btn-blanc fp-petit" data-a="fp-plein" data-v="ordre">Ordre de la fiche</button><button type="button" class="btn btn-blanc fp-petit" data-a="fp-plein" data-v="photos">Photos</button></div></div>` : ""}${scene(ed, m)}</div>
      <div class="fp-barre-tel"><div class="fp-info">${m ? `<span>${nbPagesTexte(n)}</span>` : "<span></span>"}${statut(ed)}</div><div class="fp-barre-btns"><button type="button" class="btn btn-blanc" data-a="fp-pdf"${ed.chargement || ed.erreurLecture || ed.vide ? " disabled" : ""}>Télécharger</button><button type="button" class="btn" data-a="fp-enregistrer"${desactiveEnr(ed) ? " disabled" : ""}>Enregistrer</button></div></div>
      ${calque}${visionneuse()}</div>`;
  }
  function pleinOrdre(ed, m) {
    const d = ed.choisir
      ? `<button type="button" class="fp-lien" data-a="fp-choisir" data-v="0">Annuler</button><button type="button" class="btn btn-blanc fp-petit" data-a="fp-plein" data-v="">OK</button>`
      : `<button type="button" class="fp-lien" data-a="fp-choisir" data-v="1">Choisir</button><button type="button" class="btn btn-blanc fp-petit" data-a="fp-plein" data-v="">OK</button>`;
    return `<div class="fp-plein-ecran" role="dialog" aria-label="Ordre de la fiche"><div class="fp-plein-ecran-tete"><h2>Ordre de la fiche</h2><div class="fp-plein-ecran-d">${d}</div></div>
      <div class="fp-tel-plan" id="fp-ordre" data-defile>${lignesOrdre(ed, m)}${!ed.choisir && peutReprendre(ed) ? '<button type="button" class="fp-lien fp-reprendre" data-a="fp-reprendre">Reprendre la fiche du site</button>' : ""}</div>
      ${ed.choisir ? `<div class="fp-barre-tel"><span class="fp-info">${ed.sel.length ? pluriel(ed.sel.length, "bloc choisi", "blocs choisis") : ""}</span><button type="button" class="btn" data-a="fp-feuille-choix"${ed.sel.length ? "" : " disabled"}>Modifier</button></div>` : ""}</div>`;
  }
  const pleinPhotos = (ed) => `<div class="fp-plein-ecran" role="dialog" aria-label="Photos"><div class="fp-plein-ecran-tete"><h2>Photos</h2><div class="fp-plein-ecran-d"><button type="button" class="btn btn-blanc fp-petit" data-a="fp-plein" data-v="">OK</button></div></div><div class="fp-tel-plan">${voletPhotos(ed, true)}</div></div>`;
  function editeurTel(ed) {
    const b = bloc(ed.edite);
    if (!b) return "";
    return `<div class="fp-ed-tel" role="dialog" aria-modal="true" aria-label="${esc(NOMS[b.k])}"><div class="fp-ed-tel-tete"><button type="button" class="fp-lien" data-a="fp-ed-annuler">Annuler</button><b>${esc(NOMS[b.k])}</b><button type="button" class="btn fp-petit" data-a="fp-ed-ok">OK</button></div><textarea id="ed-texte" class="fp-ed-tel-zone" aria-label="${b.k === "titreFiche" ? "Titre de la fiche" : "Texte du bloc"}">${esc(ed.texte)}</textarea></div>`;
  }
  // Toucher un bloc : une feuille avec ce qu'on peut en faire.
  function feuilleBloc() {
    const ed = FP.ed, s = selInfo(ed);
    if (!s.sel0) return fermerFeuille();
    const id = s.sel0.id, parts = [];
    ed.feuille = id;
    if (s.unSeul && ed.coupe === id) {
      parts.push('<div class="fp-feuille-lab">Le nouveau paragraphe commence à :</div>');
      phrasesDe(s.sel0.t).slice(1).forEach((t, j) => parts.push(act("fp-couper", j + 1, "", `« ${esc(court(t, 60))} »`)));
      parts.push(act("fp-ne-pas-couper", null, "", "Ne pas couper").replace('class="fp-act"', 'class="fp-act fp-ne-pas-couper"'));
    } else {
      if (s.unSeul && EDIT[s.sel0.k]) parts.push(act("fp-ed-ouvrir", id, I.crayon, "Modifier le texte"));
      if (s.selTexte) parts.push(`<div class="fp-feuille-lab">Forme</div><div class="choix-groupe petit" role="group" aria-label="Forme">${GENRES.map(([k, l]) => `<button type="button" data-a="fp-forme" data-v="${k}" aria-pressed="${s.blocs.every((b) => b.k === k)}">${l}</button>`).join("")}</div>`);
      if (s.unSeul && s.sel0.k === "p") {
        const phr = phrasesDe(s.sel0.t);
        parts.push(`<div class="fp-feuille-lab">Paragraphes</div>${act("fp-fusionner", null, I.fusion, "Fusionner avec le paragraphe suivant", !(s.suivant && s.suivant.k === "p"))}${act("fp-coupe", null, I.couper, "Couper en deux paragraphes", phr.length < 2)}`);
      }
      if (s.selMobile) {
        const d = ed.doc, lo = d.findIndex((b) => ed.sel.includes(b.id)), hi = d.length - 1 - [...d].reverse().findIndex((b) => ed.sel.includes(b.id));
        parts.push(`<div class="fp-feuille-lab">Place</div><div class="fp-deux">${act("fp-bouger", -1, I.haut, "Monter", lo <= libre0(d))}${act("fp-bouger", 1, I.bas, "Descendre", hi >= d.length - 1)}</div>`);
        if (s.unSeul) parts.push(`<div class="fp-feuille-lab">Page</div>${act("fp-saut", null, I.page, s.sautAvant ? "Retirer la nouvelle page" : "Commencer une nouvelle page ici")}`);
      }
      if (s.selRetirable) parts.push(`<div class="fp-feuille-lab"></div>${act("fp-retirer", null, I.fermer, "Retirer de la fiche")}`);
    }
    fenetre({ titre: esc(s.nom), sous: s.extrait, cls: "feuille fp-feuille", corps: parts.join(""), pied: "" });
  }
  function fermerFeuille() {
    const ed = FP.ed;
    if (ed) ed.feuille = null;
    if (!$("#voile").hidden && $("#voile .fp-feuille")) fermer();
  }

  /* ─── Le dessin ─── */
  function vueFiches() {
    if (!FP.ed) { chargerListe(); return vueListe(); }
    return tel() ? vueTelephone(FP.ed) : vueBureau(FP.ed);
  }
  window.vueFiches = vueFiches;
  const DEFILENT = ["#fp-defile", "#fp-ordre", ".fp-insp-corps", "#fp-lignes", ".fp-tel-plan"];
  function dessiner() {
    if (S.vue !== "fiches") return;
    const garde = DEFILENT.map((s) => { const el = document.querySelector(s); return el ? el.scrollTop : null; });
    $("#vue").innerHTML = vueFiches();
    DEFILENT.forEach((s, i) => { const el = document.querySelector(s); if (el && garde[i] != null) el.scrollTop = garde[i]; });
    apresDessin();
  }
  function zoom() {
    const p = document.getElementById("fp-pages"), c = document.getElementById("fp-defile");
    if (!p || !c) return;
    const z = tel() ? Math.max(0.3, (c.clientWidth - 32) / 520) : Math.min(1.3, Math.max(0.5, (c.clientWidth - 48) / 520));
    p.style.setProperty("--fp-zoom", String(Math.round(z * 1000) / 1000));
  }
  function placerBarre() {
    const ed = FP.ed, barre = document.getElementById("fp-barre"), c = document.getElementById("fp-defile");
    if (!ed || !barre || !c || ed.edite == null) return;
    const el = document.getElementById("pg-b-" + ed.edite);
    if (!el) { barre.style.left = "-9999px"; return; }
    const rc = c.getBoundingClientRect(), r = el.getBoundingClientRect(), pg = el.closest(".fp-pg"), haut = pg ? r.top - pg.getBoundingClientRect().top : 99;
    barre.style.top = Math.round((haut < 64 ? r.bottom + 8 : r.top - 52) - rc.top + c.scrollTop) + "px";
    barre.style.left = Math.max(8, Math.round(r.left - rc.left + c.scrollLeft)) + "px";
  }
  function apresDessin() {
    marquerPhotos($("#vue"));
    zoom();
    const ed = FP.ed;
    if (ed) {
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
      placerBarre();
      placerPdf();
    }
  }
  // Après un rendre() de la gestion (menus.js) : la classe de la vue, et le ménage quand on quitte l'écran.
  window.apresRendreFiches = () => {
    const ici = S.vue === "fiches";
    $("#vue").classList.toggle("vue-fiches", ici);
    if (!ici) return;
    apresDessin();
  };
  addEventListener("resize", () => { if (S.vue === "fiches") { zoom(); placerBarre(); placerPdf(); } });
  const voir = (prefixe, id) => { const el = document.getElementById(prefixe + id); if (el) el.scrollIntoView({ block: "center", behavior: calme() ? "auto" : "smooth" }); };

  /* ─── Choisir, toucher ─── */
  function choisir(id, e) {
    const ed = FP.ed, b = bloc(id);
    if (!b) return;
    if (ed.choisir) { if (!TEXTE[b.k]) return; ed.sel = ed.sel.includes(id) ? ed.sel.filter((x) => x !== id) : [...ed.sel, id]; return dessiner(); }
    let sel = [id];
    if (e && e.shiftKey && ed.sel.length) {
      const d = ed.doc, a = d.findIndex((x) => x.id === ed.sel[0]), z = d.findIndex((x) => x.id === id), [lo, hi] = a < z ? [a, z] : [z, a];
      sel = d.slice(lo, hi + 1).filter((x) => TEXTE[x.k]).map((x) => x.id);
    }
    Object.assign(ed, { sel, coupe: null });
    if (!tel()) ed.panneau = ed.panneau === "ordre" ? "ordre" : "bloc";
    dessiner();
    if (tel()) feuilleBloc();
  }
  function positionCurseur(e, el) {
    try {
      if (document.caretRangeFromPoint) { const r = document.caretRangeFromPoint(e.clientX, e.clientY); if (r && r.startContainer.nodeType === 3 && el.contains(r.startContainer)) return r.startOffset; }
      else if (document.caretPositionFromPoint) { const r = document.caretPositionFromPoint(e.clientX, e.clientY); if (r && r.offsetNode.nodeType === 3 && el.contains(r.offsetNode)) return r.offset; }
    } catch (x) {}
    return null;
  }

  /* ─── Glisser un bloc (page ou ordre de la fiche) ─── */
  let G = null, vientDeGlisser = false;
  function glisserDebut(id, e) {
    const ed = FP.ed;
    if (!ed || e.button > 0) return;
    e.preventDefault();
    G = { id, x: e.clientX, y: e.clientY, actif: false, depot: null, doigt: e.pointerType === "touch" };
    if (G.doigt) G.t = setTimeout(() => { if (G) { G.actif = true; marquerGlisse(); } }, 350);
  }
  function marquerGlisse() {
    document.querySelectorAll(`[data-cible="${G.id}"]`).forEach((el) => el.classList.add("fp-souleve"));
  }
  function glisserMouvement(e) {
    if (!G) return;
    const loin = Math.hypot(e.clientX - G.x, e.clientY - G.y);
    if (!G.actif) {
      if (G.doigt) { if (loin > 8) { clearTimeout(G.t); G = null; } return; }
      if (loin < 4) return;
      G.actif = true; marquerGlisse();
    }
    e.preventDefault();
    const sous = document.elementFromPoint(e.clientX, e.clientY);
    const defile = sous && sous.closest("[data-defile]");
    if (defile) { const r = defile.getBoundingClientRect(); if (e.clientY < r.top + 48) defile.scrollTop -= 14; else if (e.clientY > r.bottom - 48) defile.scrollTop += 14; }
    document.querySelectorAll(".fp-avant, .fp-apres").forEach((el) => el.classList.remove("fp-avant", "fp-apres"));
    const cible = sous && sous.closest("[data-cible]");
    if (!cible || +cible.dataset.cible === G.id) { G.depot = null; return; }
    const r = cible.getBoundingClientRect(), apresCible = e.clientY > r.top + r.height / 2;
    G.depot = { id: +cible.dataset.cible, apres: apresCible };
    cible.classList.add(apresCible ? "fp-apres" : "fp-avant");
  }
  function glisserFin() {
    const g = G;
    G = null;
    if (!g) return;
    clearTimeout(g.t);
    document.querySelectorAll(".fp-avant, .fp-apres, .fp-souleve").forEach((el) => el.classList.remove("fp-avant", "fp-apres", "fp-souleve"));
    if (g.actif) { vientDeGlisser = true; setTimeout(() => { vientDeGlisser = false; }, 60); }
    if (g.actif && g.depot) deplacer(g.id, g.depot.id, g.depot.apres);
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
    if (t.id === "ed-texte" && FP.ed && FP.ed.edite != null) { const ed = FP.ed; ed.texte = t.value; if (!tel()) { ajuster(t); placerBarre(); } clearTimeout(ed.tLocal); ed.tLocal = setTimeout(() => { if (FP.ed === ed) garderLocal(ed); }, 800); return; }
    if (t.dataset && t.dataset.na && FP.na) naSaisie(t);
  });
  document.addEventListener("keydown", (e) => {
    if (S.vue !== "fiches") return;
    const t = e.target, ed = FP.ed;
    // Un bloc de la page ou une ligne d'Ordre de la fiche, au clavier : Entrée ou Espace le choisit (comme un clic), le
    // focus reste dessus après le dessin.
    if ((e.key === "Enter" || e.key === " ") && t.matches && t.matches(".fp-b[tabindex], .fp-ligne[tabindex]") && $("#voile").hidden) {
      e.preventDefault(); e.stopPropagation();
      const id = t.id, enPage = t.classList.contains("fp-b");
      if (enPage) { const b = bloc(+t.dataset.v); if (b && ed && ed.sel.length === 1 && ed.sel[0] === b.id && EDIT[b.k] && !tel()) { ouvrirTexte(b.id, null); return; } choisir(+t.dataset.v, { shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey, target: t }); }
      else A["fp-ligne"](t.dataset.v, t, { target: t, shiftKey: e.shiftKey, metaKey: e.metaKey, ctrlKey: e.ctrlKey });
      if (enPage && tel()) return;
      const reprendre = () => { const x = document.getElementById(id); if (x && document.activeElement !== x && !document.getElementById("ed-texte")) x.focus({ preventScroll: true }); };
      reprendre(); requestAnimationFrame(reprendre); setTimeout(reprendre, 60);
      return;
    }
    if (t.id === "ed-texte" && ed) {
      if (e.key === "Enter" && !tel()) { e.preventDefault(); const b = bloc(ed.edite); if (b && FIXE[b.k]) validerTexte(); else entree(); return; }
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
    if (ed && ed.pdf && !tel() && e.key === "Escape") { ed.pdf = null; dessiner(); return; }
    if (ed && !tel() && (e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z" && !t.closest("input, textarea") && $("#voile").hidden) { e.preventDefault(); if (e.shiftKey) retablir(); else annuler(); }
  }, true);
  // Cliquer hors du texte qu'on écrit : le texte entre dans le document sans redessiner l'écran (le clic garde sa cible),
  // puis l'écran se redessine si le clic ne l'a pas fait.
  let aRedessiner = false;
  document.addEventListener("pointerdown", (e) => {
    if (S.vue !== "fiches" || !FP.ed) return;
    const ed = FP.ed, t = e.target;
    if (ed.edite != null && !tel() && !t.closest("#ed-texte") && !t.closest("#fp-barre")) { validerTexte(false); aRedessiner = true; }
    const p = t.closest("[data-poignee]");
    if (p) return glisserDebut(+p.dataset.poignee, e);
    const ph = t.closest(".fp-ph[data-photo]");
    if (ph && !tel()) phDebut(ph.dataset.photo, e);
  }, true);
  document.addEventListener("pointermove", (e) => { if (G) glisserMouvement(e); else if (PG) phMouvement(e); }, { passive: false });
  document.addEventListener("pointerup", () => {
    if (G) glisserFin(); else if (PG) phFin();
    if (aRedessiner) setTimeout(() => { if (aRedessiner) { aRedessiner = false; dessiner(); } }, 0);
  });
  document.addEventListener("pointercancel", () => { if (G) { clearTimeout(G.t); G = null; document.querySelectorAll(".fp-souleve").forEach((el) => el.classList.remove("fp-souleve")); } });
  // La barre « Couper ici » ne prend pas le focus : le curseur reste dans le texte.
  document.addEventListener("mousedown", (e) => { if (e.target.closest("#fp-barre")) e.preventDefault(); });
  document.addEventListener("focusout", (e) => {
    if (e.target.id !== "ed-texte" || !FP.ed || FP.ed.edite == null || tel() || !document.hasFocus()) return;
    setTimeout(() => { const ed = FP.ed; if (ed && ed.edite != null && document.activeElement?.id !== "ed-texte") { validerTexte(); } }, 0);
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
    "fp-onglet": (v) => { const ed = FP.ed; ed.panneau = v; ed.choisir = false; ed.coupe = null; if (v === "photos") ed.sel = []; dessinerApres(); if (v === "ordre" && ed.sel.length) setTimeout(() => voir("pl-", ed.sel[0]), 40); },
    "fp-bloc": (v, el, e) => {
      const ed = FP.ed;
      if (!ed || !v || e.target.closest("#ed-texte, [data-poignee]") || vientDeGlisser) return;
      const id = +v, b = bloc(id);
      if (!b) return;
      aRedessiner = false;
      if (tel()) { if (ed.choisir) return; return choisir(id, e); }
      if (EDIT[b.k] && !ed.choisir && ed.coupe !== id && !e.shiftKey) {
        const texte = el.querySelector(".fp-tp, .fp-th, .fp-tl, .fp-tacc, .fp-couv-titre");
        return ouvrirTexte(id, texte ? positionCurseur(e, texte) : null);
      }
      if (ed.coupe === id) return;
      choisir(id, e);
    },
    "fp-ligne": (v, el, e) => {
      if (vientDeGlisser || e.target.closest("[data-poignee]")) return;
      const ed = FP.ed, id = +v;
      aRedessiner = false;
      if (tel() && !ed.choisir) { ed.sel = [id]; dessiner(); return feuilleBloc(); }
      choisir(id, e);
      if (!tel()) setTimeout(() => voir("pg-b-", id), 30);
    },
    "fp-choisir": (v) => { const ed = FP.ed; ed.choisir = v === "1"; if (ed.choisir) ed.sel = ed.sel.filter((id) => TEXTE[(bloc(id) || {}).k]); dessinerApres(); },
    "fp-feuille-choix": () => feuilleBloc(),
    "fp-forme": (v) => { const ed = FP.ed; if (ed.sel.length) transformer(ed.sel[0], v); if (tel() && ed.feuille) feuilleBloc(); },
    "fp-fusionner": () => { const ed = FP.ed; if (ed.sel[0] != null) fusionner(ed.sel[0]); if (tel()) feuilleBloc(); },
    "fp-coupe": () => { const ed = FP.ed; ed.coupe = ed.sel[0]; dessinerApres(); if (tel()) feuilleBloc(); },
    "fp-ne-pas-couper": () => { const ed = FP.ed; ed.coupe = null; dessinerApres(); if (tel()) feuilleBloc(); },
    "fp-couper": (v) => { const ed = FP.ed, id = ed.coupe ?? ed.sel[0]; if (id != null) couper(id, +v); if (tel()) fermerFeuille(); },
    "fp-couper-ici": () => couperIci(),
    "fp-bouger": (v) => { const ed = FP.ed; if (ed.sel[0] != null) bouger(ed.sel[0], +v); if (tel()) feuilleBloc(); },
    "fp-saut": () => { const ed = FP.ed; if (ed.sel[0] != null) basculerSaut(ed.sel[0]); if (tel()) feuilleBloc(); },
    "fp-saut-apres": (v) => poserSautApres(+v),
    "fp-saut-retirer": (v) => appliquer((d) => { const i = d.findIndex((b) => b.id === +v); if (i >= 0) d.splice(i, 1); }, "Nouvelle page retirée."),
    "fp-retirer": () => retirerBlocs(),
    "fp-reprendre": () => fenetre({ titre: "Reprendre la fiche du site ?", sous: "Le texte et les photos de l’annonce remplacent ceux de la fiche.", cls: "fp-fen",
      pied: '<button type="button" class="btn btn-blanc" data-a="annuler-fen">Garder la fiche</button><button type="button" class="btn" data-a="fp-reprendre-ok">Reprendre</button>' }),
    "fp-reprendre-ok": () => {
      const ed = FP.ed;
      fermer();
      API.fiche(ed.slug, ed.langue, "site").then((r) => {
        if (FP.ed !== ed) return;
        pas(ed);
        ed.doc = docDeFiche(r.fiche);
        const liste = (r.fiche.photos || []).slice();
        ed.ph = { liste, retirees: photosAnnonce(ed.slug, liste).filter((p) => !liste.includes(p)) };
        Object.assign(ed, { sel: [], edite: null, choisir: false, plein: "" });
        apres(ed);
        toast("Fiche reprise du site.", { libelle: "Annuler", faire: annuler });
      }).catch((e) => toast(e.message));
    },
    "fp-abandonner": () => { const ed = FP.ed, suite = FP.suite; FP.suite = null; fermer(); if (ed) { effacerLocal(ed); ed.force = false; ed.doc = docDeFiche(JSON.parse(ed.baseSig)); ed.ph = phNorme(ed, { liste: JSON.parse(ed.baseSig).photos, retirees: [] }); } if (suite) suite(); },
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
      if (tel()) { ed.plein = "photos"; } else { ed.panneau = "photos"; ed.sel = []; ed.edite = null; }
      dessinerApres();
    },
    "fp-vis-pas": (v) => { const ed = FP.ed; if (!FP.vis) return; FP.vis.i = Math.max(0, Math.min(ed.ph.liste.length - 1, FP.vis.i + +v)); ed.phSel = ed.ph.liste[FP.vis.i]; dessiner(); },
    "fp-vis-fermer": () => { FP.vis = null; dessiner(); },
    // L'iPhone
    "fp-plein": (v) => { const ed = FP.ed; ed.plein = v; ed.choisir = false; if (!v) { ed.phSel = null; } dessinerApres(); },
    "fp-ed-ouvrir": (v) => { const ed = FP.ed, b = bloc(+v); if (!b) return; fermer(); Object.assign(ed, { edite: b.id, texte: b.t || "", edTel: true, feuille: null }); dessiner(); },
    "fp-ed-annuler": () => { const ed = FP.ed; ed.edTel = false; const id = ed.edite; annulerTexte(); if (bloc(id)) { ed.sel = [id]; feuilleBloc(); } },
    "fp-ed-ok": () => { const ed = FP.ed; ed.edTel = false; const id = ed.edite; validerTexte(); if (bloc(id)) { ed.sel = [id]; feuilleBloc(); } },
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
      return avantDeQuitter(() => { const ed = FP.ed; if (ed) clearTimeout(ed.tCompo); FP.ed = null; FP.vis = null; allerAvantFiches(v); });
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
    if (FP.ed && $("#voile .fp-feuille")) FP.ed.feuille = null;
    if (FP.ed && FP.ed.pdf && $("#voile .fp-pdf-feuille")) FP.ed.pdf = null;
    if ($("#voile .fp-fen")) { FP.suite = null; FP.conflit = null; FP.aSupprimer = null; }
    annulerFenAvantFiches(v, el, e);
  };
})();
