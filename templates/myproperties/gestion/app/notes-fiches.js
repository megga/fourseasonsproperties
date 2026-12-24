// Les notes dans les fiches (étape 2 du plan Notes, Alix et WhatsApp, 14.12.2026), d'après les maquettes « Notes dans
// les fiches » validées par Julien : le panneau Notes de la fiche d'un bien et de la fiche d'un client, au bureau et sur
// l'iPhone. Les notes de la fiche viennent du serveur (GET /notes?bien=<slug> ou ?client=<id>) ; une saisie crée une
// note liée à la fiche (POST /notes, liens) ; une carte ouvre sa note dans l'espace Notes, « Voir les … notes » ouvre
// l'espace filtré sur la fiche, et « ← Nom » y ramène (app/notes.js, notesDepuisFiche).
//
// Chez un client, la note de la fiche (fiche_de, l'ancien champ Notes repris) s'intitule « Notes de la fiche » et se
// range comme les autres, la plus récente d'abord (Julien, 14.12.2026). Chaque carte d'un client a son menu « … »
// (Épingler, Rappel, Supprimer) : « Supprimer » la met à la corbeille, partout, ou la retire de cette fiche seule si un
// autre client la garde (gestion/notes.mjs, /quitter). Tant que la fiche est visible, la relecture de l'espace Notes (?depuis=, chaque seconde) apporte ici ce qui
// change ailleurs ; la saisie en cours ne bouge pas : seules les cartes se redessinent.

(() => {
  const O = () => window.OUTILS_NOTES;
  const P = {
    cle: "", genre: "", cible: "", nom: "", notes: [], charge: false, erreur: "", demande: 0,
    // La saisie : ecriture (bureau, fiche d'un bien), feuille (iPhone, fiche d'un bien), texte et titre en cours, les
    // noms liés par @ (jetons), la liste des noms ouverte (mention).
    ecriture: false, feuille: false, texte: "", titre: "", jetons: [], mention: null, rendu: "", vu: 0, neuves: new Set(),
    // Le menu « … » ouvert : l'id de sa carte.
    menu: null,
  };
  // Le panneau Notes est ouvert d'office sur l'iPhone, comme dans la maquette.
  S.ouverts.add("Notes");

  const telephone = () => matchMedia("(max-width:1099px)").matches;
  const AIDE = "Écrire ici, @ pour lier un bien ou un client";
  const SANS_NOM = "Aucun bien ni client à ce nom";

  /* L'état : une fiche à la fois. Une autre fiche remet tout à zéro. */
  function suivre(genre, cible, nom) {
    const cle = genre + ":" + cible;
    P.nom = nom;
    if (P.cle === cle) {
      // Le retour sur la fiche (depuis l'espace Notes, la liste) : ce qui a changé entre-temps se montre tout de suite, le
      // serveur relit derrière (apresRendreNotesFiche).
      if (P.hors) {
        fusionnerEspace();
        // La carte à remplir d'un bien, quittée en cours de frappe, revient avec son texte.
        if (P.genre === "bien" && !telephone() && (P.texte || P.titre)) { P.ecriture = true; P.repris = true; }
      }
      return;
    }
    clearTimeout(attenteBrouillon);
    Object.assign(P, { cle, genre, cible, menu: null, notes: [], charge: false, hors: false, repris: false, erreur: "", ecriture: false, feuille: false, texte: "", titre: "", jetons: [], mention: null, neuves: new Set() });
    // En attendant le serveur, ce que l'espace Notes connaît déjà de cette fiche : rien ne clignote.
    const E = window.ESPACE_NOTES;
    if (E && E.charge) P.notes = E.liste.filter(liee);
    reprendreBrouillon();
  }
  // Ce que l'espace Notes connaît (ses écritures, ses relectures) : seul le plus récent de chaque note compte (recevoir).
  // seules : les notes de ces id (la lecture du serveur, qui ne rend que les notes liées : une note détachée depuis ne
  // revient pas d'une copie plus ancienne).
  function fusionnerEspace(seules) {
    const E = window.ESPACE_NOTES;
    if (E && E.charge) [...E.liste, ...E.corbeille].filter((n) => !seules || seules.has(n.id)).forEach(recevoir);
  }
  const liee = (n) => !n.supprimee_le && (n.liens || []).some((l) => !l.detache_le && l.genre === P.genre && l.cible === P.cible);
  function charger() {
    const cle = P.cle, demande = ++P.demande;
    const [genre, cible] = [P.genre, P.cible];
    return API.notesDe(genre, cible).then((r) => {
      if (P.cle !== cle || P.demande !== demande) return;
      P.notes = (r.notes || []).filter((n) => !n.supprimee_le && n.auteur !== "envois");
      // Une écriture partie de l'espace Notes juste avant cette lecture y est déjà : elle ne recule pas.
      fusionnerEspace(new Set(P.notes.map((n) => n.id)));
      P.charge = true; P.erreur = "";
      majCartes();
    }).catch((e) => { if (P.cle !== cle) return; P.erreur = e.message; majCartes(); });
  }
  // Une note arrivée (relecture, ou une écriture d'ici) : gardée si elle est liée à la fiche, retirée sinon.
  function recevoir(n) {
    if (!n || !n.id || n.auteur === "envois") return false;
    const i = P.notes.findIndex((x) => x.id === n.id);
    if (i >= 0 && (P.notes[i].rev || 0) >= (n.rev || 0)) return false;
    if (i >= 0) P.notes.splice(i, 1);
    if (liee(n)) { P.notes.push(n); return true; }
    return i >= 0;
  }
  window.panneauNotesVisible = () => !!document.getElementById("nf-panneau") && (S.vue === "fiche" || S.vue === "recherches");
  window.notesArrivees = (arrivees) => { if (!P.cle || !panneauNotesVisible()) return; if (arrivees.filter(recevoir).length) majCartes(); };
  window.notesARelire = () => { if (P.cle && panneauNotesVisible()) charger(); };

  /* Le brouillon de la saisie (brouillons.js, « note:<genre>:<cible> ») : ce qui est tapé et pas encore parti survit à
     un rechargement ou à l'iPhone mis en arrière-plan ; il revient dans la saisie à la réouverture de la fiche. Gardé une
     seconde après la dernière frappe et quand la page se cache ; effacé quand la note part ou à « Annuler ». */
  const B = () => { try { return BROUILLON; } catch (e) { return null; } };
  let attenteBrouillon = 0;
  function garderBrouillon(cle = P.cle, val = { texte: P.texte, titre: P.titre, jetons: P.jetons }) {
    clearTimeout(attenteBrouillon);
    if (cle && B()) B().garderNote("note:" + cle, val);
  }
  const marquerBrouillon = () => { clearTimeout(attenteBrouillon); attenteBrouillon = setTimeout(garderBrouillon, 1000); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden" && attenteBrouillon) garderBrouillon(); });
  window.addEventListener("pagehide", () => { if (attenteBrouillon) garderBrouillon(); });
  function reprendreBrouillon() {
    if (!B()) return;
    if (P.genre === "client" && window.notesDuFormulaire) notesDuFormulaire(P.cible);
    const v = B().lireNote("note:" + P.cle);
    if (!v) return;
    P.texte = v.texte; P.titre = typeof v.titre === "string" ? v.titre : "";
    P.jetons = Array.isArray(v.jetons) ? v.jetons.filter((j) => j && typeof j.aff === "string" && typeof j.marqueur === "string") : [];
    // Au bureau, la carte à remplir d'un bien revient ouverte, sans prendre le curseur : rien ne part sans un geste.
    if (P.genre === "bien" && !telephone()) { P.ecriture = true; P.repris = true; }
  }

  /* L'ordre : comme l'espace Notes, les épinglées, puis la plus récemment modifiée. */
  const ordre = () => [...P.notes].sort(O().tri);

  /* Une carte : le titre, deux ou trois lignes du texte, le rappel, les autres noms liés, la marque d'Alix, la date. */
  const deux = (v) => String(v).padStart(2, "0");
  function dateCarte(n) {
    const t = O().ts(n.modifie_le);
    if (P.neuves.has(n.id) && Date.now() - t < 60000) return "À l’instant";
    const d = new Date(t);
    return deux(d.getDate()) + "." + deux(d.getMonth() + 1);
  }
  function carte(n, client) {
    const o = O(), d = o.decouper(n), r = o.rappelDe(n), tel = telephone();
    const lignes = d.lignes.map((l) => l.replace(o.CASE, "").trim()).filter(Boolean);
    const texte = lignes.join(client ? "\n" : " ");
    const autres = (n.liens || []).filter((l) => !l.detache_le && !(l.genre === P.genre && l.cible === P.cible));
    const alix = o.alixCree(n) || (n.ajouts || []).length;
    const pied = [
      r ? `<span class="nf-puce nf-rappel${o.rappelDu(n) ? " du" : ""}">${tel ? "" : o.IC.cloche(12)}<span>${esc(o.libelleNote(n))}</span></span>` : "",
      ...autres.map((l) => `<span class="nf-puce"><span>${esc(o.nomDe(l.genre, l.cible, n))}</span></span>`),
      alix ? `<span class="nf-puce nf-alix">${o.IC.coche(11)}<span>Alix</span></span>` : "",
      `<span class="nf-date">${esc(dateCarte(n))}</span>`,
    ].join("");
    const epingle = n.epinglee_le ? fa("thumbtack", 15, 'role="img" aria-label="Épinglée"') : "";
    const titre = esc(d.titre || "Sans titre"), id = esc(n.id), ouvert = P.menu === n.id;
    const bouton = `<button type="button" class="nf-carte${P.neuves.has(n.id) && Date.now() - o.ts(n.modifie_le) < 2000 ? " nf-neuve" : ""}" data-a="nf-ouvrir" data-v="${id}" aria-label="Ouvrir ${titre}">
      <span class="nf-tete"><span class="nf-titre">${titre}</span>${epingle}</span>
      ${texte ? `<span class="nf-texte">${esc(texte)}</span>` : ""}
      <span class="nf-pied">${pied}</span></button>`;
    if (!client) return bouton;
    return `<div class="nf-c">${bouton}
      <button type="button" class="nf-plus${ouvert ? " ouvert" : ""}" data-a="nf-menu" data-v="${id}" aria-label="Actions de ${titre}" aria-haspopup="menu" aria-expanded="${ouvert}">${fa("ellipsis", 18)}</button>
      ${ouvert ? `<div class="nf-menu" role="menu" aria-label="Actions">
        <button type="button" class="nf-item" role="menuitem" data-a="nf-epingler" data-v="${id}">${n.epinglee_le ? "Désépingler" : "Épingler"}</button>
        <button type="button" class="nf-item" role="menuitem" data-a="nf-rappel" data-v="${id}">Rappel</button>
        <div class="nf-sep"></div>
        <button type="button" class="nf-item rouge" role="menuitem" data-a="nf-supprimer" data-v="${id}">Supprimer</button></div>` : ""}</div>`;
  }
  // Les cartes (trois au bureau, deux sur l'iPhone) et « Voir dans Notes » quand il en reste de cachées, sans nombre :
  // le nombre est déjà près du titre (pas de redondance, Julien, 19.12.2026).
  function cartesHtml(client) {
    if (P.erreur && !P.notes.length) return `<p class="non">${esc(P.erreur)}</p>`;
    const l = ordre(), vues = telephone() ? 2 : 3;
    const voir = l.length > vues ? `<button type="button" class="nf-voir" data-a="nf-voir">Voir dans Notes</button>` : "";
    return `<div class="nf-cartes">${l.slice(0, vues).map((n) => carte(n, client)).join("")}</div>${voir}`;
  }
  // Le nombre près du titre ; aucun 0, comme les autres panneaux.
  const nombre = () => P.notes.length || "";
  function majCartes() {
    const c = document.getElementById("nf-cartes");
    if (!c) return;
    c.innerHTML = cartesHtml(P.genre === "client");
    const nb = nombre();
    document.querySelectorAll("#nf-panneau .nf-nb").forEach((x) => { x.textContent = nb; x.hidden = nb === ""; });
  }

  /* La saisie : les noms liés par @ (le répertoire de l'espace Notes, sans la fiche elle-même). */
  function trouver(q) {
    const p = plat(q);
    return O().repertoire().filter((r) => !(r.genre === P.genre && r.cible === P.cible) && plat(r.nom).includes(p)).slice(0, 5);
  }
  function detecter(v, pos) {
    const m = /(^|\s)@([^@\n]{0,30})$/.exec(v.slice(0, pos));
    if (!m) return null;
    const q = m[2];
    if (!trouver(q).length && /\s/.test(q)) return null;
    return { debut: pos - q.length - 1, fin: pos, q, actif: P.mention && P.mention.q === q ? P.mention.actif : 0 };
  }
  const suggHtml = () => {
    if (!P.mention) return "";
    const l = trouver(P.mention.q);
    return `<div class="nf-sugg" role="listbox" aria-label="Lier un bien ou un client">${l.map((r, i) => `<button type="button" class="n-sugg${i === P.mention.actif ? " actif" : ""}" role="option" aria-selected="${i === P.mention.actif}" data-a="nf-mention" data-v="${i}">${esc(r.nom)}</button>`).join("")}${l.length ? "" : `<div class="n-sugg-vide">${SANS_NOM}</div>`}</div>`;
  };
  const majSugg = () => { const p = document.getElementById("nf-sugg-place"); if (p) p.innerHTML = suggHtml(); };
  // Les puces de la saisie : la fiche, puis les noms liés encore présents dans le texte.
  function pucesSaisie() {
    const t = P.titre + "\n" + P.texte, vus = new Set();
    return `<span class="nf-puce g"><span>${esc(P.nom)}</span></span>` + P.jetons.filter((j) => t.includes(j.aff) && !vus.has(j.marqueur) && vus.add(j.marqueur)).map((j) => `<span class="nf-puce g"><span>${esc(j.aff.slice(1))}</span></span>`).join("");
  }
  const majPucesSaisie = () => { const p = document.getElementById("nf-puces-saisie"); if (p) p.innerHTML = pucesSaisie(); };
  function inserer(i) {
    const m = P.mention, r = m && trouver(m.q)[i], t = document.getElementById("nf-texte");
    if (!r || !t) return;
    const aff = "@" + r.nom, avant = t.value.slice(0, m.debut) + aff + " ";
    t.value = avant + t.value.slice(m.fin);
    P.texte = t.value;
    if (!P.jetons.some((j) => j.aff === aff && j.genre === r.genre && j.cible === r.cible)) P.jetons.push({ aff, marqueur: `@[${r.genre}:${r.cible}]`, genre: r.genre, cible: r.cible });
    P.mention = null; marquerBrouillon();
    t.focus(); t.setSelectionRange(avant.length, avant.length); ajuster(t);
    majSugg(); majPucesSaisie();
  }

  /* La création : la première ligne est le titre (sur l'iPhone, le champ Titre). Une note vide ne part pas. */
  function composer() {
    const titre = P.titre.replace(/\s*\n\s*/g, " ").trim(), corps = P.texte.replace(/\s+$/, "");
    return O().versMarqueurs(titre ? titre + (corps.trim() ? "\n" + corps : "") : corps, P.jetons).trim();
  }
  function creer() {
    const texte = composer();
    if (!texte) return;
    const garde = { texte: P.texte, titre: P.titre, jetons: P.jetons }, cle = P.cle;
    P.texte = ""; P.titre = ""; P.jetons = []; P.mention = null;
    // Le brouillon s'efface au départ : rien ne se renvoie deux fois après un rechargement. Un échec le remet.
    garderBrouillon(cle, null);
    const t = document.getElementById("nf-texte");
    if (t && t.classList.contains("nf-compose")) { t.value = ""; ajuster(t); }
    majSugg();
    API.creerNote({ texte, liens: [{ genre: P.genre, cible: P.cible }], cle: "g" + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + Math.random()) }).then((r) => {
      const n = O().noteDe(r);
      if (!n) return;
      O().integrer(n);
      if (P.cle !== cle) return;
      P.neuves.add(n.id); recevoir(n); majCartes(); montrerEnregistre();
      // « À l'instant » passe à la date au bout d'une minute.
      setTimeout(() => { if (P.cle === cle) majCartes(); }, 61000);
    }).catch((e) => {
      // Sur l'iPhone, la feuille « Nouvelle note » revient : le message passe devant elle (le toast des notes).
      (P.genre === "bien" && telephone() ? O().toastN : toast)(e.message);
      // Le texte revient dans la saisie, avant ce qui s'y écrit déjà ; une autre fiche ouverte : dans son brouillon.
      if (P.cle !== cle) { if (B()) garderBrouillon(cle, joindre(garde, B().lireNote("note:" + cle))); return; }
      // Deux notes refusées de suite reviennent dans l'ordre où elles ont été écrites.
      Object.assign(P, P.rendu && P.texte === P.rendu ? joindre(P, garde) : joindre(garde, P));
      P.rendu = P.texte; P.mention = null; majSugg();
      garderBrouillon();
      const x = document.getElementById("nf-texte"), t = document.getElementById("nf-titre");
      if (t) t.value = P.titre;
      if (x) { x.value = P.texte; ajuster(x); } else if (P.genre === "bien") { P.ecriture = !telephone(); P.feuille = telephone(); dessinerSaisie(); }
    });
  }
  // Une note qui n'est pas partie et ce qui s'écrit depuis : un seul texte, rien ne se perd.
  function joindre(a, b) {
    return { titre: a.titre, texte: [a.texte, b?.titre, b?.texte].filter((x) => x && x.trim()).join("\n"), jetons: [...a.jetons, ...(b?.jetons || [])] };
  }
  function montrerEnregistre() {
    const e = document.getElementById("nf-etat");
    if (!e) return;
    e.textContent = "Enregistré"; e.classList.add("vu");
    clearTimeout(P.vu);
    P.vu = setTimeout(() => { e.classList.remove("vu"); setTimeout(() => { if (!e.classList.contains("vu")) e.textContent = ""; }, 300); }, 2000);
  }

  /* Le dessin. La fiche d'un bien : un panneau de la colonne de droite, le premier. */
  window.panneauNotesBien = (b) => {
    suivre("bien", b.slug, b.titre);
    const tel = telephone(), ouvert = S.ouverts.has("Notes"), nb = nombre();
    return `<section class="panneau nf-panneau${ouvert ? " ouvert" : ""}" id="nf-panneau" aria-label="Notes" data-genre="bien" data-cible="${esc(b.slug)}">
      <div class="panneau-tete"><h2><button type="button" class="deplier" data-a="panneau" data-v="Notes" aria-expanded="${ouvert}">Notes<sup class="num nf-nb"${nb === "" ? " hidden" : ""}>${nb}</sup></button></h2>
        <span class="nf-actions">${tel ? "" : '<span class="nf-etat" id="nf-etat" role="status"></span>'}<button type="button" class="btn btn-blanc" data-a="nf-ecrire">Écrire</button></span></div>
      <div class="panneau-corps nf-corps"><div id="nf-saisie">${saisieBureau()}</div><div id="nf-cartes">${cartesHtml(false)}</div></div></section>`;
  };
  // Au bureau, « Écrire » pose une carte à remplir en tête du panneau ; quitter le champ l'enregistre.
  const saisieBureau = () => (P.ecriture && !telephone() ? `<div class="nf-ecrit">
      <span class="nf-puces" id="nf-puces-saisie">${pucesSaisie()}</span>
      <textarea id="nf-texte" class="nf-ecrit-texte" rows="3" aria-label="Nouvelle note sur ${esc(P.nom)}" placeholder="${AIDE}">${esc(P.texte)}</textarea>
      <div id="nf-sugg-place">${suggHtml()}</div></div>` : "");
  // Sur l'iPhone, « Écrire » ouvre la feuille « Nouvelle note », hors de la page : elle ne bouge pas si la fiche se redessine.
  const calque = () => document.getElementById("nf-calque") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "nf-calque" }));
  function feuilleHtml() {
    return `<button type="button" class="n-voile" data-a="nf-annuler" aria-label="Annuler"></button>
      <div class="n-feuille nf-feuille" role="dialog" aria-modal="true" aria-label="Nouvelle note"><div class="n-poignee"><span></span></div>
        <div class="nf-f-tete"><button type="button" class="n-btn-t" data-a="nf-annuler">Annuler</button><span class="nf-f-titre">Nouvelle note</span><button type="button" class="n-btn-t fort" data-a="nf-ok">OK</button></div>
        <div class="nf-f-corps">
          <span class="nf-puces" id="nf-puces-saisie">${pucesSaisie()}</span>
          <input id="nf-titre" class="nf-f-titre-champ" aria-label="Titre" placeholder="Titre" value="${esc(P.titre)}" autocomplete="off">
          <textarea id="nf-texte" class="nf-f-texte" rows="4" aria-label="Texte de la note" placeholder="${AIDE}">${esc(P.texte)}</textarea>
          <div id="nf-sugg-place">${suggHtml()}</div>
        </div></div>`;
  }
  function dessinerSaisie() {
    if (P.genre === "bien" && telephone()) {
      const c = calque(), avant = !!c.querySelector(".nf-feuille");
      c.innerHTML = P.feuille ? feuilleHtml() : "";
      if (P.feuille && !avant) setTimeout(() => { const t = document.getElementById("nf-titre"); if (t) t.focus(); }, 30);
      return;
    }
    const s = document.getElementById("nf-saisie");
    if (s) s.innerHTML = saisieBureau();
    const t = document.getElementById("nf-texte");
    if (t && P.ecriture) { ajuster(t); t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
  }
  const fermerFeuille = () => { const c = document.getElementById("nf-calque"); if (c) c.innerHTML = ""; P.feuille = false; };

  /* La fiche d'un client : sous son nom, le champ « Ajouter une note », puis les cartes. */
  window.panneauNotesClient = (r) => {
    suivre("client", r.id, r.nom);
    const nb = nombre();
    return `<section class="nf-client" id="nf-panneau" aria-label="Notes" data-genre="client" data-cible="${esc(r.id)}">
      <div class="nf-client-tete"><label for="nf-texte">Notes <span class="num nf-nb"${nb === "" ? " hidden" : ""}>${nb}</span></label><span class="nf-etat" id="nf-etat" role="status"></span></div>
      <div class="nf-saisie"><textarea id="nf-texte" class="nf-compose" rows="1" placeholder="Ajouter une note">${esc(P.texte)}</textarea><div id="nf-sugg-place">${suggHtml()}</div></div>
      <div id="nf-cartes">${cartesHtml(true)}</div></section>`;
  };

  // Après chaque dessin de la page (menus.js, rendre) : la fiche suivie se lit, la saisie retrouve sa taille.
  window.apresRendreNotesFiche = () => {
    const el = document.getElementById("nf-panneau");
    if (!el || !panneauNotesVisible()) { fermerFeuille(); P.ecriture = false; P.mention = null; P.hors = !!P.cle; return; }
    // La fiche reparaît après un passage ailleurs (l'espace Notes, la liste) : relue, comme à la première ouverture.
    if (P.cle && (!P.charge || P.hors)) { P.hors = false; charger(); }
    const t = document.getElementById("nf-texte");
    if (t) ajuster(t);
    if (P.ecriture && t && !P.repris) { t.focus(); t.setSelectionRange(t.value.length, t.value.length); }
  };
  document.addEventListener("focusin", (e) => { if (e.target.id === "nf-texte") P.repris = false; });
  // La taille de l'écran passe le seuil de l'iPhone : le panneau se redessine (trois ou deux cartes, la feuille).
  matchMedia("(max-width:1099px)").addEventListener("change", () => { if (panneauNotesVisible()) { fermerFeuille(); P.ecriture = false; rendreGarder(); } });

  /* Les gestes */
  const fiche = () => ({ genre: P.genre, cible: P.cible, nom: P.nom });
  // Une réponse du serveur : l'espace Notes et la fiche la prennent toutes deux.
  const prendre = (r) => { const n = O().noteDe(r); if (n) { O().integrer(n); recevoir(n); } majCartes(); return n; };
  // Un geste du menu : une erreur s'affiche dans le toast, la fiche se relit.
  const geste = (f) => Promise.resolve().then(f).catch((e) => { O().toastN(e.message || "Erreur"); charger(); });
  const fermerMenu = () => { if (P.menu) { P.menu = null; majCartes(); } };
  document.addEventListener("click", (e) => { if (P.menu && !e.target.closest(".nf-menu, .nf-plus")) fermerMenu(); });
  document.addEventListener("keydown", (e) => {
    if (e.key !== "Escape" || !P.menu) return;
    const id = P.menu; fermerMenu();
    const b = document.querySelector(`.nf-plus[data-v="${CSS.escape(id)}"]`); if (b) b.focus();
  });
  async function epingler(id, reessayer = true) {
    const n = P.notes.find((x) => x.id === id); if (!n) return;
    try {
      prendre(await API.modifierNote(id, { epinglee: !n.epinglee_le, version: n.version }));
    } catch (e) {
      const srv = e.statut === 409 && e.reponse && e.reponse.note;
      if (!srv) throw e;
      prendre(srv);
      if (reessayer) return epingler(id, false);
    }
  }
  // « Supprimer » : à la corbeille, aussi dans Notes ; ou hors de cette fiche seule, si un autre client la garde.
  async function supprimer(id) {
    const client = P.cible, avant = P.notes.find((x) => x.id === id);
    const r = await API.quitterFiche(id, client);
    prendre(r);
    if (r.quitte) {
      const noms = O().nomsClients(avant, client);
      O().toastN("Retirée de cette fiche. Elle reste dans la fiche de " + noms + ".", () => geste(async () => prendre(await API.revenirFiche(id, client))));
    } else {
      P.notes = P.notes.filter((x) => x.id !== id); majCartes();
      O().toastN("Note supprimée, aussi de Notes.", () => geste(async () => prendre(await API.restaurerNote(id))));
    }
  }
  Object.assign(A, {
    // Ce qui était en cours (un brouillon repris, un envoi échoué) revient dans la saisie.
    "nf-ecrire": () => {
      P.mention = null; P.repris = false;
      if (telephone()) { P.feuille = true; dessinerSaisie(); return; }
      P.ecriture = true; dessinerSaisie();
    },
    "nf-annuler": () => { P.texte = ""; P.titre = ""; P.jetons = []; P.mention = null; garderBrouillon(P.cle, null); fermerFeuille(); },
    "nf-ok": () => { const a = document.activeElement; if (a && a.blur) a.blur(); creer(); fermerFeuille(); },
    "nf-mention": (i) => inserer(+i),
    "nf-ouvrir": (id) => { const n = P.notes.find((x) => x.id === id); if (n) notesDepuisFiche(fiche(), id, n); },
    "nf-voir": () => notesDepuisFiche(fiche(), null),
    "nf-menu": (id) => { P.menu = P.menu === id ? null : id; majCartes(); if (P.menu) { const m = document.querySelector(".nf-menu .nf-item"); if (m) m.focus(); } },
    "nf-epingler": (id) => { P.menu = null; majCartes(); geste(() => epingler(id)); },
    "nf-rappel": (id) => { P.menu = null; majCartes(); const n = P.notes.find((x) => x.id === id); if (n) rappelDepuisFiche(fiche(), id, n); },
    "nf-supprimer": (id) => { P.menu = null; majCartes(); geste(() => supprimer(id)); },
  });

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "nf-titre") { P.titre = t.value; majPucesSaisie(); marquerBrouillon(); return; }
    if (t.id !== "nf-texte") return;
    P.texte = t.value; marquerBrouillon();
    const avant = JSON.stringify(P.mention);
    P.mention = detecter(t.value, t.selectionStart);
    if (JSON.stringify(P.mention) !== avant) majSugg();
    majPucesSaisie();
  });
  document.addEventListener("keydown", (e) => {
    const t = e.target;
    if (t.id !== "nf-texte" && t.id !== "nf-titre") {
      if (e.key === "Escape" && P.feuille) { e.preventDefault(); A["nf-annuler"](); }
      return;
    }
    // La liste des noms : les flèches choisissent, Entrée ou Tab insère, Échap ferme.
    if (P.mention && t.id === "nf-texte") {
      const l = trouver(P.mention.q);
      if (e.key === "Escape") { e.preventDefault(); P.mention = null; majSugg(); return; }
      if (l.length && (e.key === "ArrowDown" || e.key === "ArrowUp")) { e.preventDefault(); P.mention.actif = (P.mention.actif + (e.key === "ArrowDown" ? 1 : l.length - 1)) % l.length; majSugg(); return; }
      if (l.length && (e.key === "Enter" || e.key === "Tab")) { e.preventDefault(); inserer(P.mention.actif || 0); return; }
    }
    if (e.key === "Escape") {
      if (P.feuille) { e.preventDefault(); A["nf-annuler"](); return; }
      // Au bureau, Échap quitte le champ : la note part, comme en cliquant ailleurs.
      e.preventDefault(); t.blur(); return;
    }
    // Chez un client, Entrée crée la note (Maj+Entrée va à la ligne).
    if (P.genre === "client" && t.id === "nf-texte" && e.key === "Enter" && !e.shiftKey) { e.preventDefault(); creer(); return; }
    // Sur l'iPhone, Entrée dans le titre passe au texte.
    if (t.id === "nf-titre" && e.key === "Enter") { e.preventDefault(); const x = document.getElementById("nf-texte"); if (x) x.focus(); }
  });
  document.addEventListener("keyup", (e) => {
    if (e.target.id !== "nf-texte" || !["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const avant = JSON.stringify(P.mention);
    P.mention = detecter(e.target.value, e.target.selectionStart);
    if (JSON.stringify(P.mention) !== avant) majSugg();
  });
  // Choisir un nom garde le curseur dans le texte.
  document.addEventListener("mousedown", (e) => { if (e.target.closest(".nf-sugg")) e.preventDefault(); });
  // Quitter le champ (bureau ; chez un client, aussi sur l'iPhone) : la note part.
  document.addEventListener("focusout", (e) => {
    const t = e.target;
    if (t.id !== "nf-texte" || !t.isConnected || t.closest(".nf-feuille")) return;
    // La fenêtre perd la main (une autre application, l'iPhone en arrière-plan) : le champ reste le champ actif, rien ne
    // part ; le brouillon garde le texte.
    if (document.activeElement === t || document.visibilityState === "hidden") { garderBrouillon(); return; }
    P.mention = null;
    if (P.genre === "bien") { P.ecriture = false; creer(); const s = document.getElementById("nf-saisie"); if (s) s.innerHTML = ""; return; }
    majSugg(); creer();
  });
})();
