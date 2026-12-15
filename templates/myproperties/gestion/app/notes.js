// L'espace Notes (étape 1 du plan Notes, Alix et WhatsApp, 14.12.2026) : la liste des notes de Greg, leur écriture avec
// les mentions @ (un bien, un client), l'épingle, le rappel, la corbeille et la marque d'Alix. Deux écrans d'après les
// maquettes validées par Julien (Notes façon Mac, plus bas). Le serveur : gestion/notes.mjs (contrat de l'étape 1).
//
// Le texte d'une note garde ses mentions en marqueurs, @[bien:<slug>] ou @[client:<id>] ; l'écran montre « @ » suivi du
// nom actuel, et remet les marqueurs à l'envoi. La première ligne du texte sert de titre. Tant que l'écran Notes est
// visible, il relit les changements chaque seconde (?depuis=<rev>) ; une note en cours d'écriture ne bouge pas.
//
// Les groupes (étape des groupes, planches « Bureau, à essayer » et « iPhone, à essayer » validées par Julien le
// 14.12.2026) : chaque groupe est un dossier de la colonne de gauche ; le menu de la note (« Déplacer vers un groupe »)
// et la sélection multiple (« Grouper ») y rangent les notes. Les routes : gestion/notes.mjs (contrat de l'étape des
// groupes).
//
// Notes façon Mac (maquette validée par Julien le 15.12.2026) : au bureau, trois colonnes, les dossiers, la liste,
// la note ; sur l'iPhone, trois écrans à la suite, Dossiers, la liste, la note. Elle remplace la toile libre (V2.11.0) :
// les places x, y, w, h des notes restent au serveur, l'écran ne les lit plus.

(() => {
  const NOTES = {
    liste: [], corbeille: [], rev: 0, charge: false, enCharge: false, erreur: "",
    // dossier : "tout", "rappel", "bien", "client", "corb" ou l'id d'un groupe ; ecran (iPhone) : "dossiers" ou "liste" ;
    // deplie : l'origine Alix de la note ouverte dépliée ; modifG : « Modifier » des dossiers de l'iPhone.
    q: "", dossier: "tout", ecran: "dossiers", deplie: false, modifG: false,
    choix: null, ed: null, panneau: "", cal: null, mention: null,
    confVider: false, attente: false,
    ouverte: null, feuille: "", precedente: "portefeuille",
    // Venue d'une fiche (étape 2) : retour, la fiche où revenir { genre, cible, nom, y } ; cible, le filtre sur elle.
    retour: null, cible: null, depuisFiche: null,
    // Les groupes (étape des groupes, 14.12.2026) : les groupes actifs, la sélection multiple, le nom en cours
    // d'écriture { id, val, choisir }, le menu d'un groupe { id, conf }.
    groupes: [], sel: false, choisies: [], nomEdit: null, menuG: null,
  };
  // Exposé sous un autre nom : NOTES est déjà pris par les notes des fiches (app/brouillons.js).
  window.ESPACE_NOTES = NOTES;

  /* Les outils */
  const telephone = () => matchMedia("(max-width:1099px)").matches;
  const deux = (v) => String(v).padStart(2, "0");
  const ts = (iso) => (iso ? Date.parse(iso) || 0 : 0);
  const quand = (t) => { const d = new Date(t); return `${deux(d.getDate())}.${deux(d.getMonth() + 1)}.${d.getFullYear()} à ${deux(d.getHours())}:${deux(d.getMinutes())}`; };
  const hhmm = (m) => deux(Math.floor(m / 60)) + ":" + deux(m % 60);
  const memeJour = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate();
  const minuit = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
  const aHeure = (jours, h) => { const d = new Date(); d.setDate(d.getDate() + jours); d.setHours(h, 0, 0, 0); return d.getTime(); };
  const lundi = () => { const d = new Date(); d.setDate(d.getDate() + (((8 - d.getDay()) % 7) || 7)); d.setHours(9, 0, 0, 0); return d.getTime(); };
  // Le rappel part au serveur en UTC, à la minute (2026-12-15T08:00:00Z).
  const isoMinute = (t) => new Date(t).toISOString().slice(0, 16) + ":00Z";
  const MOIS = ["janvier", "février", "mars", "avril", "mai", "juin", "juillet", "août", "septembre", "octobre", "novembre", "décembre"];
  const libelleRappel = (t) => {
    const now = Date.now();
    if (t <= now) return "Maintenant";
    const d = new Date(t), h = deux(d.getHours()) + ":" + deux(d.getMinutes());
    if (memeJour(d, new Date(now))) return "Aujourd’hui " + h;
    if (memeJour(d, new Date(now + 864e5))) return "Demain " + h;
    return deux(d.getDate()) + "." + deux(d.getMonth() + 1) + " à " + h;
  };
  const rappelDe = (n) => (n && n.rappel && n.rappel.le ? ts(n.rappel.le) : 0);
  const rappelDu = (n) => { const t = rappelDe(n); return !!t && t <= Date.now() && !n.rappel.fait_le; };
  // Échu et pas encore parti, ou parti et reçu (« envoye ») : le toucher le termine (« Rappel terminé »).
  // En attente ou en échec, il reste jusqu'à « Retirer le rappel ».
  const rappelEchu = (n) => rappelDu(n) || (!!rappelDe(n) && !!n.rappel.fait_le && n.rappel.etat === "envoye");
  const ETATS_RAPPEL = { envoye: "Envoyé sur WhatsApp", en_attente: "Au prochain message", en_echec: "Non envoyé" };
  // Le libellé du rappel d'une note : son état une fois parti dans WhatsApp, sinon son heure.
  const libelleNote = (n) => (n.rappel && n.rappel.fait_le && ETATS_RAPPEL[n.rappel.etat]) || libelleRappel(rappelDe(n));
  // Une note née de ce qu'un visiteur a dit de sa recherche passe par Alix sans être d'elle (gestion/clients.mjs).
  const alixCree = (n) => n.auteur !== "visiteur" && (n.origine === "whatsapp_texte" || n.origine === "whatsapp_vocal");
  const origineAlix = (n) => (n.origine === "whatsapp_vocal" ? "Créée par Alix depuis un vocal WhatsApp" : "Créée par Alix depuis un message WhatsApp");
  const noteDe = (r) => (r && r.note ? r.note : r && r.id ? r : null);
  const CASE = /^\[( |x|X)?\]\s?/;
  const MARQUEUR = /@\[(bien|client):([^\]\s]+)\]/g;
  const URL_RE = /(?:https?:\/\/|www\.)[^\s<>"]*[^\s<>".,;:!?)»’']/gi;
  const courte = (u) => { const c = u.replace(/^https?:\/\//i, "").replace(/^www\./i, "").replace(/[?#].*$/, "").replace(/\/$/, ""); if (c.length <= 28) return c; const b = c.slice(0, 27), k = Math.max(b.lastIndexOf("/"), b.lastIndexOf("-"), b.lastIndexOf("_")); return (k > c.indexOf("/") ? b.slice(0, k) : b) + "…"; };
  // Une ligne de texte, ses adresses en liens bleus soulignés, raccourcies, sans aperçu (section 10).
  const avecLiens = (t) => {
    t = String(t); let i = 0, out = "";
    for (const m of t.matchAll(URL_RE)) {
      out += esc(t.slice(i, m.index));
      const href = /^www\./i.test(m[0]) ? "https://" + m[0] : m[0];
      out += `<a class="n-lien" href="${esc(href)}" target="_blank" rel="noopener noreferrer" title="${esc(href)}">${esc(courte(m[0]))}</a>`;
      i = m.index + m[0].length;
    }
    return out + esc(t.slice(i));
  };
  const sansAccent = (t) => plat(t);

  /* Les noms : un marqueur montre le nom actuel du bien ou du client. */
  function nomDe(genre, cible, n) {
    const l = n && (n.liens || []).find((x) => x.genre === genre && x.cible === cible);
    // Une cible supprimée garde le nom qu'elle avait (le libellé de son lien).
    if (l && l.detache_le) return l.libelle || cible;
    // Un bien se nomme toujours d'après BIENS : la relecture (?depuis=) ne lit pas le dépôt et rend son nom vide.
    if (genre === "bien") { const b = bienDe(cible); return (b && b.titre) || (l && l.libelle) || cible; }
    if (l && l.nom) return l.nom;
    if (genre === "client") { const r = RECHERCHES.find((x) => x.id === cible); if (r && r.nom) return r.nom; }
    return (l && l.libelle) || cible;
  }
  const lisible = (texte, n) => String(texte || "").replace(MARQUEUR, (m, g, c) => "@" + nomDe(g, c, n));
  // Les mentions d'un texte, dans l'ordre : pour l'éditeur (« @Nom » ↔ marqueur).
  const jetonsDe = (texte, n) => [...String(texte || "").matchAll(MARQUEUR)].map((m) => ({ aff: "@" + nomDe(m[1], m[2], n), marqueur: m[0], genre: m[1], cible: m[2] }));
  const versMarqueurs = (t, jetons) => {
    const vus = new Set();
    // Les noms les plus longs d'abord : « @Villa Minergie Anières » avant « @Villa Minergie ».
    [...jetons].sort((a, b) => b.aff.length - a.aff.length).forEach((j) => { if (vus.has(j.aff)) return; vus.add(j.aff); t = t.split(j.aff).join(j.marqueur); });
    return t;
  };
  // Le répertoire des mentions : les biens et les clients, par leur nom seul (Julien, 14.12.2026).
  const repertoire = () => [
    ...BIENS.filter((b) => b.titre).map((b) => ({ nom: b.titre, genre: "bien", cible: b.slug })),
    ...RECHERCHES.filter((r) => r.nom).map((r) => ({ nom: r.nom, genre: "client", cible: r.id })),
  ];
  // Les puces de noms d'une note : ses liens actifs (le serveur les refait d'après les marqueurs), ou, en écriture,
  // les mentions du texte en cours.
  function liensDe(n) {
    const ed = NOTES.ed && NOTES.ed.id === n.id ? NOTES.ed : null;
    if (ed) {
      const t = ed.titre + "\n" + ed.corps, vus = new Set();
      // Les liens de fiche (étape 2) restent pendant l'écriture : seules les mentions suivent le texte.
      const fiche = [...(n.liens || []).filter((l) => l.par === "fiche" && !l.detache_le), ...(ed.liens || [])]
        .filter((l) => !vus.has(l.genre + l.cible) && vus.add(l.genre + l.cible)).map((l) => ({ genre: l.genre, cible: l.cible, nom: nomDe(l.genre, l.cible, n) }));
      return fiche.concat(ed.jetons.filter((j) => t.includes(j.aff) && !vus.has(j.genre + j.cible) && vus.add(j.genre + j.cible)).map((j) => ({ genre: j.genre, cible: j.cible, nom: j.aff.slice(1) })));
    }
    return (n.liens || []).filter((l) => !l.detache_le).map((l) => ({ genre: l.genre, cible: l.cible, nom: nomDe(l.genre, l.cible, n) }));
  }

  /* Le titre et les lignes : la première ligne du texte est le titre. */
  // La note de la fiche d'un client (fiche_de, étape 2) s'intitule « Notes de la fiche » : tout son texte est le corps.
  // decal : le rang, dans le texte, de la première ligne du corps (pour cocher une case).
  const TITRE_FICHE = "Notes de la fiche";
  function decouper(n) {
    const lignes = lisible(n.texte, n).split("\n");
    if (n.fiche_de) return { titre: TITRE_FICHE, lignes: String(n.texte || "").trim() ? lignes : [], brutes: String(n.texte || "").split("\n"), decal: 0, fiche: true };
    return { titre: (lignes[0] || "").trim(), lignes: lignes.slice(1), brutes: String(n.texte || "").split("\n"), decal: 1 };
  }
  const titreDe = (n) => decouper(n).titre || "Sans titre";

  /* Les données */
  const tri = (a, b) => (b.epinglee_le ? 1 : 0) - (a.epinglee_le ? 1 : 0) || ts(b.epinglee_le) - ts(a.epinglee_le) || ts(b.modifie_le) - ts(a.modifie_le);
  function integrer(n) {
    if (!n || !n.id) return false;
    // Une réponse en retard ne remplace pas une note plus récente (ou la même) déjà reçue.
    const garde = NOTES.liste.find((x) => x.id === n.id) || NOTES.corbeille.find((x) => x.id === n.id);
    if (garde && (garde.rev || 0) >= (n.rev || 0)) return false;
    NOTES.liste = NOTES.liste.filter((x) => x.id !== n.id);
    NOTES.corbeille = NOTES.corbeille.filter((x) => x.id !== n.id);
    (n.supprimee_le ? NOTES.corbeille : NOTES.liste).push(n);
    return true;
  }
  const retirer = (id) => { NOTES.liste = NOTES.liste.filter((x) => x.id !== id); NOTES.corbeille = NOTES.corbeille.filter((x) => x.id !== id); };
  const note = (id) => NOTES.liste.find((x) => x.id === id) || NOTES.corbeille.find((x) => x.id === id) || (NOTES.ed && NOTES.ed.id === id ? NOTES.ed.brouillon : null);

  /* Effacer une note (décision de Julien, 14.12.2026) : depuis l'espace Notes, une note liée à un client en sort
     seulement (hors_notes_le) et reste dans sa fiche ; depuis la fiche d'un client, « Supprimer » la met à la corbeille,
     ou la retire de cette fiche seule si un autre client la garde. Une note sortie se montre encore quand Greg vient de
     sa fiche (l'espace filtré sur elle, ou la note ouverte depuis une carte). Sans lien actif vers un client, plus rien
     ne la cache. */
  const clientsDe = (n) => (n.liens || []).filter((l) => !l.detache_le && l.genre === "client");
  const horsNotes = (n) => !!n.hors_notes_le && clientsDe(n).length > 0;
  const dansNotes = (n) => !horsNotes(n) || !!(NOTES.ed && NOTES.ed.id === n.id)
    || (!!NOTES.retour && (NOTES.cible ? lieeA(n, NOTES.cible) : n.id === NOTES.depuisFiche));
  const affichees = () => NOTES.liste.filter(dansNotes);
  // Venue de la fiche de ce client : « Supprimer » y suit la règle de la fiche. Sinon, une note liée à un client sort
  // seulement de l'espace Notes.
  const deLaFiche = (n) => !!NOTES.retour && NOTES.retour.genre === "client" && clientsDe(n).some((l) => l.cible === NOTES.retour.cible);
  const effacement = (n) => (deLaFiche(n) ? "fiche" : clientsDe(n).length ? "retirer" : "corbeille");
  const nomsClients = (n, sauf) => { const l = clientsDe(n).filter((x) => x.cible !== sauf).map((x) => nomDe("client", x.cible, n)); return l.length > 1 ? l.slice(0, -1).join(", ") + " et " + l.at(-1) : l[0] || ""; };

  /* Les groupes : une table à part, chaque note dit le sien (groupe, ou null pour une note libre). Un groupe défait
     (defait_le) ne s'affiche plus ; un groupe dont toutes les notes sont à la corbeille reste, caché. */
  const TEINTES = ["Bleu", "Sable", "Vert", "Rose", "Lavande", "Gris"];
  const groupe = (id) => (id && NOTES.groupes.find((g) => g.id === id)) || null;
  const groupeDe = (n) => (n ? groupe(n.groupe) : null);
  const nomGroupe = (g) => (g && g.nom) || "Sans titre";
  const nbNotes = (k) => k + (k > 1 ? " notes" : " note");
  // Les notes d'un groupe hors corbeille, et toutes (corbeille comprise).
  const membres = (gid) => NOTES.liste.filter((n) => n.groupe === gid);
  const tousMembres = (gid) => [...NOTES.liste, ...NOTES.corbeille].filter((n) => n.groupe === gid);
  function integrerGroupe(g) {
    if (!g || !g.id) return false;
    const garde = groupe(g.id);
    if (garde && (garde.rev || 0) >= (g.rev || 0)) return false;
    NOTES.groupes = NOTES.groupes.filter((x) => x.id !== g.id);
    if (!g.defait_le) NOTES.groupes.push(g);
    return !!garde || !g.defait_le;
  }
  // Un groupe vidé par une écriture de cet écran prend defait_le au serveur ; l'écran l'oublie aussitôt.
  const oublierVides = () => { NOTES.groupes = NOTES.groupes.filter((g) => tousMembres(g.id).length); };
  const integrerTout = (r) => { (r && r.notes || []).forEach(integrer); if (r && r.note) integrer(r.note); if (r && r.groupe) integrerGroupe(r.groupe); oublierVides(); };

  // Les routes des groupes (gestion/notes.mjs, contrat de l'étape des groupes). Elles passent par le même chemin
  // que celles de app/api.js : la session expirée ramène à la connexion, l'erreur garde son statut et sa réponse.
  async function appelG(methode, chemin, corps) {
    const r = await fetch("/api/gestion/notes" + chemin, { method: methode, credentials: "same-origin",
      headers: corps ? { "Content-Type": "application/json" } : {}, body: corps ? JSON.stringify(corps) : undefined });
    const reponse = await r.json().catch(() => ({}));
    if (r.status === 401) { location.href = "/gestion/connexion"; throw new Error("Session expirée."); }
    if (!r.ok) throw Object.assign(new Error(reponse.erreur || "L’enregistrement a échoué."), { statut: r.status, reponse });
    return reponse;
  }
  const GR = {
    creer: (corps) => appelG("POST", "/groupes", corps),
    modifier: (id, corps) => appelG("PUT", "/groupes/" + encodeURIComponent(id), corps),
    defaire: (id) => appelG("POST", "/groupes/" + encodeURIComponent(id) + "/defaire"),
    corbeille: (id) => appelG("POST", "/groupes/" + encodeURIComponent(id) + "/corbeille"),
    ranger: (id, gid) => appelG("PUT", "/" + encodeURIComponent(id) + "/groupe", { groupe: gid || null }),
  };

  // Un seul rechargement à la fois, même forcé : celui qui est en cours sert à tous.
  function charger(force) {
    if (NOTES.enCharge || (NOTES.charge && !force)) return NOTES.enCharge || Promise.resolve();
    return (NOTES.enCharge = Promise.all([API.notes(), API.notesCorbeille()]).then(([a, b]) => {
      NOTES.liste = (a.notes || []).filter((n) => !n.supprimee_le);
      NOTES.corbeille = b.notes || [];
      NOTES.groupes = (a.groupes || []).filter((g) => !g.defait_le);
      // Les deux lectures partent ensemble : la plus petite des deux rev, pour ne rien manquer entre elles.
      NOTES.rev = Math.min(a.rev || 0, b.rev || 0);
      NOTES.charge = true; NOTES.erreur = "";
      redessiner();
    }).catch((e) => { NOTES.erreur = e.message; if (S.vue === "notes" && !NOTES.charge) redessiner(); })
      .finally(() => { NOTES.enCharge = false; }));
  }

  // La relecture : chaque seconde tant que l'écran Notes est visible, et tout de suite au retour sur la page.
  let enVol = false;
  // Une fiche avec son panneau Notes (app/notes-fiches.js) relit aussi, tant qu'elle est visible (plan, section 5).
  let gl = null; // la ligne qui glisse (plus bas, « Glisser une ligne »)
  function sonder() {
    const ici = S.vue === "notes" || (window.panneauNotesVisible && panneauNotesVisible());
    if (!ici || document.visibilityState !== "visible" || enVol) return;
    if (!NOTES.charge) return charger();
    enVol = true;
    API.notesDepuis(NOTES.rev).then((r) => {
      const arrivees = r.notes || [], groupes = r.groupes || [], connue = NOTES.rev;
      // Une suppression définitive avance la séquence sans laisser de note : une rev rendue au-delà de la plus grande
      // rev reçue, notes et groupes (et de celle qu'on connaît), fait tout relire.
      const plusGrande = Math.max(connue, ...arrivees.map((n) => n.rev || 0), ...groupes.map((g) => g.rev || 0));
      if ((r.rev || 0) > plusGrande) { if (window.notesARelire) notesARelire(); return charger(true); }
      // Les écritures de cet écran reviennent ici déjà connues : rien à redessiner pour elles.
      const nouvelles = arrivees.filter(integrer).length + groupes.filter(integrerGroupe).length;
      if (window.notesArrivees) notesArrivees(arrivees);
      NOTES.rev = plusGrande;
      // Pendant qu'une ligne glisse sous le doigt, la liste attend : elle se redessine quand la ligne est lâchée.
      if (nouvelles) { if (gl && gl.parti) gl.attente = true; else redessiner(); }
    }).catch(() => {}).finally(() => { enVol = false; });
  }
  setInterval(sonder, 1000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") sonder(); else if (NOTES.ed) envoyer(NOTES.ed, false, true); });

  /* L'écriture */
  let file = Promise.resolve();
  const composer = (ed) => {
    if (ed.fiche) return versMarqueurs(ed.corps.replace(/\s+$/, ""), ed.jetons).trim();
    const titre = ed.titre.replace(/\s*\n\s*/g, " ").trim(), corps = ed.corps.replace(/\s+$/, "");
    // Le serveur rend le texte sans blanc autour : la comparaison avec ce qu'il a se fait de même.
    return versMarqueurs(titre ? titre + (corps.trim() ? "\n" + corps : "") : corps, ed.jetons).trim();
  };
  function commencer(id, champ) {
    if (NOTES.ed && NOTES.ed.id === id) return;
    // L'écriture d'une autre note se ferme et l'écran se redessine aussitôt : son champ ne reste pas à l'écran pour
    // recevoir ce que Greg tape dans la note qui s'ouvre (redessiner s'arrête sur un champ encore là).
    terminer();
    // La note rouverte pendant que sa dictée se termine : l'écran reprend son écriture, avec le texte dicté (une seule
    // écriture par note tant que la dictée n'est pas finie).
    const reprise = repriseDictee(id);
    if (reprise) { reprise.champ = champ || "texte"; reprise.lecture = false; NOTES.ed = reprise; NOTES.choix = id; NOTES.panneau = ""; NOTES.mention = null; return; }
    const n = id === "neuve" ? { id: "neuve", texte: "", liens: [], ajouts: [], origine: "gestion", modifie_le: new Date().toISOString(), version: 0 } : note(id);
    if (!n) return;
    const d = decouper(n), corps = d.lignes.join("\n");
    NOTES.ed = { id, version: n.version, base: n.texte || "", titre: d.titre, corps, fiche: !!d.fiche, jetons: jetonsDe(n.texte, n), conflit: null,
      // Une note neuve écrite sur l'espace filtré d'une fiche est liée à cette fiche.
      liens: id === "neuve" && NOTES.cible ? [{ genre: NOTES.cible.genre, cible: NOTES.cible.cible }] : null, cle: id === "neuve" ? "g" + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + Math.random()) : "", brouillon: id === "neuve" ? n : null, champ: champ || "texte", lecture: false,
      // Une note neuve écrite dans le dossier d'un groupe entre dans ce groupe dès qu'elle existe.
      groupe: id === "neuve" && groupe(NOTES.dossier) ? NOTES.dossier : null };
    NOTES.choix = id; NOTES.panneau = ""; NOTES.mention = null;
  }
  // Fin de l'écriture : le texte part (s'il a changé), l'écran reprend ce qui est arrivé entre-temps.
  function terminer(sansDessin) {
    const ed = NOTES.ed;
    if (!ed) return;
    fermerDictee(ed);
    // « Annuler » ou « Reprendre » de la dictée de cette note ne feraient plus rien : le toast s'en va avec elle.
    if (DI.toast && annulerN === DI.toast && DI.toastEd === ed) cacherToastN();
    NOTES.ed = null; NOTES.mention = null;
    if (ed.id === "neuve" && !composer(ed).trim()) { if (NOTES.choix === "neuve") NOTES.choix = null; }
    else envoyer(ed, true);
    if (!sansDessin) redessiner();
  }
  // Chaque écriture a son envoi prévu : la dictée d'une note fermée ne retarde pas celle que Greg écrit.
  const planifier = (ed) => { clearTimeout(ed.attente); ed.attente = setTimeout(() => envoyer(ed), 1200); };
  // Les envois d'une note partent l'un après l'autre ; chacun lit le texte au moment de partir.
  // garder : l'envoi survit à la fermeture de l'onglet (keepalive).
  function envoyer(ed, final, garder) {
    clearTimeout(ed.attente);
    file = file.then(async () => {
      const texte = composer(ed);
      if (ed.id === "neuve") {
        if (!texte.trim()) return;
        const n = noteDe(await API.creerNote({ texte, cle: ed.cle, ...(ed.liens ? { liens: ed.liens } : {}) }, garder));
        if (!n) return;
        // La note neuve affichée n'est celle de cette écriture que si aucune autre « Nouvelle note » s'écrit (une note
        // neuve fermée pendant sa dictée, puis une autre ouverte avant la pose).
        const montree = NOTES.ed === ed || !(NOTES.ed && NOTES.ed.id === "neuve");
        ed.id = n.id; ed.version = n.version; ed.base = n.texte; ed.brouillon = null;
        if (montree && NOTES.choix === "neuve") NOTES.choix = n.id;
        if (montree && NOTES.ouverte === "neuve") NOTES.ouverte = n.id;
        integrer(n);
        if (ed.groupe && groupe(ed.groupe)) { try { integrerTout(await GR.ranger(n.id, ed.groupe)); } catch {} }
        if (montree) document.querySelectorAll('[data-carte="neuve"]').forEach((c) => { c.dataset.carte = n.id; });
        if (!NOTES.ed || NOTES.ed !== ed) redessiner(); else rendreNav();
        // Ce que Greg a tapé pendant la création part tout de suite, sans repasser par la file (elle attend cet envoi).
        if (composer(ed) !== ed.base && composer(ed).trim()) await modifier(ed, composer(ed), true, garder);
        return;
      }
      if (texte === ed.base) { if (final && ed.recorbeille) await jeter(ed.id); return; }
      // Une note vidée part à la corbeille quand Greg la quitte (le serveur refuse un texte vide).
      if (!texte.trim()) { if (final) await jeter(ed.id); return; }
      await modifier(ed, texte, true, garder);
      if (final && ed.recorbeille) await jeter(ed.id);
    }).catch((e) => toast(e.message));
    return file;
  }
  async function modifier(ed, texte, reessayer, garder) {
    try {
      const n = noteDe(await API.modifierNote(ed.id, { texte, version: ed.version }, garder));
      if (n) { ed.version = n.version; ed.base = n.texte; integrer(n); if (NOTES.ed !== ed) redessiner(); else { majPuces(); rendreNav(); } }
    } catch (e) {
      let srv = e.statut === 409 && e.reponse && e.reponse.note;
      if (!srv) throw e;
      // Mise à la corbeille ailleurs pendant l'écriture (plan, section 5) : la note revient le temps que le texte
      // parte, et retourne à la corbeille quand Greg la ferme.
      if (srv.supprimee_le) { srv = noteDe(await API.restaurerNote(ed.id)) || srv; ed.recorbeille = true; }
      integrer(srv);
      ed.version = srv.version;
      // Le texte n'a pas changé ailleurs (un ajout d'Alix, une épingle) : l'envoi repart avec la nouvelle version.
      if (srv.texte === ed.base && reessayer) return modifier(ed, texte, false, garder);
      // Le texte a changé ailleurs : la note à jour s'affiche sous ce que Greg écrit, rien de ce qu'il tape ne se perd.
      ed.base = srv.texte; ed.conflit = srv;
      if (NOTES.ed === ed) majConflit(); else redessiner();
    }
  }
  // Un geste sur une note (épingle, case) : la version de l'écriture en cours si c'est elle, sinon celle de la note.
  async function changer(id, champs, reessayer = true) {
    const ed = NOTES.ed && NOTES.ed.id === id ? NOTES.ed : null, n = note(id);
    if (!n) return;
    try {
      const r = noteDe(await API.modifierNote(id, { ...champs, version: ed ? ed.version : n.version }));
      if (r) { if (ed) ed.version = r.version; integrer(r); }
    } catch (e) {
      const srv = e.statut === 409 && e.reponse && e.reponse.note;
      if (!srv) throw e;
      integrer(srv);
      if (ed) ed.version = srv.version;
      if (reessayer && !("texte" in champs)) return changer(id, champs, false);
    }
  }
  // Une note qui n'existe pas encore sur le serveur (« Nouvelle note » à peine ouverte) y part avant un geste.
  async function existante(id) {
    if (id !== "neuve") return id;
    const ed = NOTES.ed;
    if (!ed || !composer(ed).trim()) { toastN("La note est vide"); return null; }
    await envoyer(ed);
    return ed.id === "neuve" ? null : ed.id;
  }
  const geste = (travail) => travail().catch((e) => toast(e.message)).finally(() => redessiner());

  // « Retirer de Notes » : la note reste dans la fiche de ses clients. « Annuler » la remet dans l'espace.
  async function sortirLaNote(id) {
    const n = noteDe(await API.sortirDeNotes(id, true));
    if (n) integrer(n);
    if (NOTES.choix === id) NOTES.choix = null;
    toastN("Retirée de Notes. Elle reste dans la fiche de " + nomsClients(n || note(id)) + ".", () => geste(async () => integrer(noteDe(await API.sortirDeNotes(id, false)))));
  }
  // « Supprimer » venu de la fiche d'un client : à la corbeille, ou hors de cette fiche seule si un autre client la garde.
  async function quitterLaFiche(id) {
    const client = NOTES.retour.cible, avant = note(id);
    const r = await API.quitterFiche(id, client), n = noteDe(r);
    if (n) integrer(n);
    if (NOTES.choix === id) NOTES.choix = null;
    if (r.quitte) toastN("Retirée de cette fiche. Elle reste dans la fiche de " + nomsClients(avant, client) + ".", () => geste(async () => integrer(noteDe(await API.revenirFiche(id, client)))));
    else toastN("Note supprimée, aussi de Notes.", () => geste(async () => integrer(noteDe(await API.restaurerNote(id)))));
  }
  // Le geste qui efface, selon d'où vient Greg (effacement) ; le texte en attente part d'abord.
  function effacerSelon(id) {
    const n = note(id), mode = n && id !== "neuve" ? effacement(n) : "corbeille";
    if (mode === "corbeille") return mettreALaCorbeille(id);
    const ed = NOTES.ed && NOTES.ed.id === id ? NOTES.ed : null;
    if (ed) NOTES.ed = null;
    NOTES.panneau = ""; NOTES.feuille = "";
    geste(async () => { if (ed) await envoyer(ed); await (mode === "retirer" ? sortirLaNote(id) : quitterLaFiche(id)); });
  }
  async function jeter(id) {
    const n = noteDe(await API.mettreNoteCorbeille(id));
    if (n) integrer(n); else { const x = note(id); if (x) integrer({ ...x, supprimee_le: new Date().toISOString() }); }
    if (NOTES.choix === id) NOTES.choix = null;
    toastN("Note mise à la corbeille", () => geste(async () => integrer(noteDe(await API.restaurerNote(id)))));
    redessiner();
  }
  // Le texte en attente part d'abord : la note va à la corbeille telle que Greg l'a laissée.
  function mettreALaCorbeille(id) {
    const ed = NOTES.ed && NOTES.ed.id === id ? NOTES.ed : null;
    if (ed) {
      NOTES.ed = null;
      // Une note neuve jetée avant sa création n'est pas créée ; jetée pendant sa création, elle part à la corbeille dès qu'elle existe.
      if (id === "neuve") { clearTimeout(ed.attente); NOTES.choix = null; redessiner(); file.then(() => { if (ed.id !== "neuve") geste(() => jeter(ed.id)); }); return; }
    }
    NOTES.panneau = ""; NOTES.feuille = "";
    geste(async () => { if (ed) await envoyer(ed); await jeter(id); });
  }
  async function dupliquer(id) {
    const n = note(id);
    if (!n) return;
    const c = noteDe(await API.creerNote({ texte: n.texte, cle: "g" + (crypto.randomUUID ? crypto.randomUUID() : Date.now()) }));
    integrer(c);
    return c;
  }
  async function regler(id, t) {
    id = await existante(id);
    if (!id) return;
    integrer(noteDe(await API.rappelNote(id, isoMinute(t))));
  }
  async function retirerRappel(id) { integrer(noteDe(await API.retirerRappelNote(id))); }
  // Un rappel échu touché : il s'arrête (« Rappel terminé »).
  const finirRappel = (id) => geste(async () => { await retirerRappel(id); toastN("Rappel terminé"); });

  // i : le rang de la ligne dans le texte. La note ouverte (lue) coche dans son écriture, qui part comme le texte tapé.
  function basculerCase(id, i) {
    const n = note(id);
    if (!n || n.supprimee_le) return;
    const ed = NOTES.ed && NOTES.ed.id === id ? NOTES.ed : null;
    if (ed) {
      const l = ed.corps.split("\n"), k = i - (ed.fiche ? 0 : 1), m = (l[k] || "").match(CASE);
      if (!m) return;
      l[k] = (m[1] && m[1].trim() ? "[] " : "[x] ") + l[k].slice(m[0].length);
      ed.corps = l.join("\n");
      if (telephone()) dessinerPage(); else dessinerNote(true);
      majLigne(id); planifier(ed);
      return;
    }
    const l = String(n.texte).split("\n"), m = (l[i] || "").match(CASE);
    if (!m) return;
    l[i] = (m[1] && m[1].trim() ? "[] " : "[x] ") + l[i].slice(m[0].length);
    const avant = n.texte;
    n.texte = l.join("\n");
    redessiner();
    changer(id, { texte: n.texte }).catch((e) => { n.texte = avant; toast(e.message); }).finally(redessiner);
  }

  /* Les rappels : les choix rapides et le calendrier, les mêmes au bureau et sur l'iPhone. */
  function choixRappel() {
    const h1 = new Date(Date.now() + 3600000);
    return [["Dans 1 heure", hhmm(h1.getHours() * 60 + h1.getMinutes()), () => Date.now() + 3600000],
      ["Ce soir", "18:00", () => aHeure(new Date().getHours() >= 18 ? 1 : 0, 18)], ["Demain matin", "9:00", () => aHeure(1, 9)], ["Lundi matin", "9:00", lundi]];
  }
  function ouvrirCal(id) {
    const n = note(id), base = rappelDe(n) > Date.now() ? rappelDe(n) : null, d = new Date(base || Date.now());
    NOTES.cal = { mois: new Date(d.getFullYear(), d.getMonth(), 1).getTime(), jour: base ? minuit(base) : null, min: base ? d.getHours() * 60 + d.getMinutes() : 540 };
  }
  function calendrier(tel) {
    const cal = NOTES.cal, m0 = new Date(cal.mois), an = m0.getFullYear(), mo = m0.getMonth(), decal = (m0.getDay() + 6) % 7, nb = new Date(an, mo + 1, 0).getDate();
    const auj = minuit(Date.now()), cases = Math.ceil((decal + nb) / 7) * 7, t = cal.jour != null ? cal.jour + cal.min * 60000 : null, ok = t != null && t > Date.now();
    let jours = "";
    for (let i = 0; i < cases; i++) {
      const d = new Date(an, mo, 1 - decal + i), j = d.getTime(), passe = j < auj, choisi = cal.jour === j;
      jours += `<button type="button" class="n-jour${d.getMonth() !== mo ? " autre" : ""}${passe ? " passe" : ""}${j === auj ? " auj" : ""}${choisi ? " choisi" : ""}" data-a="n-jour" data-v="${j}" aria-label="${esc(d.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long" }))}" aria-pressed="${choisi}" aria-disabled="${passe}">${d.getDate()}</button>`;
    }
    const texte = cal.jour == null ? "Choisissez un jour" : !ok ? "Heure déjà passée" : "Rappeler le " + new Date(t).toLocaleDateString("fr-FR", { weekday: "short", day: "numeric", month: "short" }) + " à " + hhmm(cal.min);
    const heures = [[540, "9 h"], [720, "12 h"], [840, "14 h"], [1080, "18 h"], [1200, "20 h"]].map(([m, nom]) => `<button type="button" class="n-heure-c${cal.min === m ? " on" : ""}" data-a="n-heure" data-v="${m}">${nom}</button>`).join("");
    const fleche = (sens, nom) => `<button type="button" class="n-fleche" data-a="n-mois" data-v="${sens}" aria-label="${nom}">${sens < 0 ? IC.gauche : IC.droite}</button>`;
    return `<div class="n-cal${tel ? " tel" : ""}">
      <div class="n-cal-mois">${tel ? `<div class="n-cal-titre">${MOIS[mo]} ${an}</div><div class="n-cal-fleches">${fleche(-1, "Mois précédent")}${fleche(1, "Mois suivant")}</div>` : `${fleche(-1, "Mois précédent")}<div class="n-cal-titre">${MOIS[mo]} ${an}</div>${fleche(1, "Mois suivant")}`}</div>
      <div class="n-cal-grille">${["L", "M", "M", "J", "V", "S", "D"].map((x) => `<div class="n-cal-js">${x}</div>`).join("")}${jours}</div>
      ${tel ? "" : `<div class="n-trait"></div><div class="n-cal-heure"><span>Heure</span><button type="button" class="n-fleche bord" data-a="n-pas" data-v="-15" aria-label="Plus tôt">${IC.moins}</button><span class="n-heure-t num" aria-live="polite">${hhmm(cal.min)}</span><button type="button" class="n-fleche bord" data-a="n-pas" data-v="15" aria-label="Plus tard">${IC.plus}</button></div>`}
      <div class="n-heures">${heures}</div>
      <button type="button" class="n-valider${ok ? "" : " off"}" data-a="n-cal-ok" aria-disabled="${!ok}">${texte}</button></div>`;
  }

  // Le texte indicatif de l'éditeur, coupé comme dans les maquettes : « ou un client, » et « [] pour » ne se séparent pas.
  const AIDE = "Écrire ici. @ pour lier un bien ou\u00a0un\u00a0client, []\u00a0pour une case";

  /* Les icônes (celles des maquettes) */
  const svg = (d, t = 16, w = 2, plein = false) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" fill="${plein ? "currentColor" : "none"}" stroke="currentColor" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
  const P_EPINGLE = '<path d="M12 17v5"/><path d="M9 10.8a2 2 0 0 1-1.1 1.8l-1.8.9A2 2 0 0 0 5 15.2v.8a1 1 0 0 0 1 1h12a1 1 0 0 0 1-1v-.8a2 2 0 0 0-1.1-1.8l-1.8-.9A2 2 0 0 1 15 10.8V7a1 1 0 0 1 1-1 2 2 0 0 0 0-4H8a2 2 0 0 0 0 4 1 1 0 0 1 1 1z"/>';
  const P_CLOCHE = '<path d="M10.3 21a2 2 0 0 0 3.4 0"/><path d="M3.3 15.3A1 1 0 0 0 4 17h16a1 1 0 0 0 .7-1.7C19.4 14 18 12.5 18 8A6 6 0 0 0 6 8c0 4.5-1.4 6-2.7 7.3"/>';
  const P_CORBEILLE = '<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2"/>';
  const P_COCHE = '<path d="M20 6 9 17l-5-5"/>';
  const P_CASES = '<path d="m3 17 2 2 4-4"/><path d="m3 7 2 2 4-4"/><path d="M13 6h8"/><path d="M13 12h8"/><path d="M13 18h8"/>';
  const P_REMETTRE = '<path d="M9 14 4 9l5-5"/><path d="M4 9h10.5a5.5 5.5 0 0 1 0 11H11"/>';
  const P_DUPLIQUER = '<rect x="8" y="8" width="14" height="14" rx="2"/><path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2"/>';
  const IC = {
    sortir: (t = 16) => svg('<path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><path d="m16 17 5-5-5-5"/><path d="M21 12H9"/>', t, 2),
    epingle: svg(P_EPINGLE, 16, 2, true), cloche: (t = 13) => svg(P_CLOCHE, t, 2.4), coche: (t = 13) => svg(P_COCHE, t, 3),
    corbeille: (t = 16) => svg(P_CORBEILLE, t, 2), cases: (t = 17) => svg(P_CASES, t, 2), remettre: (t = 15) => svg(P_REMETTRE, t, 2),
    croix: (t = 15, w = 2.2) => svg('<path d="M18 6 6 18"/><path d="m6 6 12 12"/>', t, w), dupliquer: svg(P_DUPLIQUER, 16, 2),
    plusRond: svg('<circle cx="12" cy="12" r="1"/><circle cx="19" cy="12" r="1"/><circle cx="5" cy="12" r="1"/>', 17, 2.4),
    calendrier: (t = 16) => svg('<path d="M8 2v4"/><path d="M16 2v4"/><rect x="3" y="4" width="18" height="18" rx="2"/><path d="M3 10h18"/>', t, 2),
    chevron: svg('<path d="m9 18 6-6-6-6"/>', 15, 2), gauche: svg('<path d="m15 18-6-6 6-6"/>', 18, 2.2), droite: svg('<path d="m9 18 6-6-6-6"/>', 18, 2.2),
    moins: svg('<path d="M5 12h14"/>', 14, 2.4), plus: svg('<path d="M5 12h14"/><path d="M12 5v14"/>', 14, 2.4), nouvelle: svg('<path d="M5 12h14"/><path d="M12 5v14"/>', 16, 2.2),
    plein: (on) => svg(`<path d="${on ? "M8 3v3a2 2 0 0 1-2 2H3M21 8h-3a2 2 0 0 1-2-2V3M3 16h3a2 2 0 0 1 2 2v3M16 21v-3a2 2 0 0 1 2-2h3" : "M8 3H5a2 2 0 0 0-2 2v3M21 8V5a2 2 0 0 0-2-2h-3M3 16v3a2 2 0 0 0 2 2h3M16 21h3a2 2 0 0 0 2-2v-3"}"/>`, 18, 2),
    retour: '<svg width="12" height="20" viewBox="0 0 12 20" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 2 2 10l8 8"/></svg>',
    loupe: svg('<circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/>', 17, 2.2),
    ecrire: svg('<path d="M12 3H5a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"/><path d="M18.4 2.6a2.1 2.1 0 0 1 3 3L12 15l-4 1 1-4z"/>', 23, 1.9),
    options: '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="7.5" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="12" cy="12" r="1.2" fill="currentColor" stroke="none"/><circle cx="16.5" cy="12" r="1.2" fill="currentColor" stroke="none"/></svg>',
    arobase: svg('<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>', 22, 2),
    bas: svg('<path d="m6 9 6 6 6-6"/>', 14, 2.4), points: '<svg width="15" height="15" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
    versGroupe: (t = 16) => svg('<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M8 12h8M12 8v8"/>', t, 2), horsGroupe: (t = 16) => svg('<rect x="3" y="3" width="18" height="18" rx="5"/><path d="M8 12h8"/>', t, 2),
    renommer: (t = 16) => svg('<path d="M12 20h9"/><path d="M16.4 3.6a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/>', t, 2), plier: (t = 16) => svg('<path d="m7 15 5-5 5 5"/><path d="M5 20h14"/>', t, 2),
    degrouper: (t = 16) => svg('<rect x="3" y="3" width="8" height="8" rx="2"/><rect x="13" y="13" width="8" height="8" rx="2"/>', t, 2),
    supprimerG: (t = 16) => svg('<path d="M4 7h16"/><path d="M10 11v6"/><path d="M14 11v6"/><path d="M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12"/><path d="M9 7V4h6v3"/>', t, 2),
    // La dictée (toile « Notes, la dictée ») : le micro, le micro barré, l'arrêt, la roue de la mise au propre.
    micro: (t = 17) => svg('<path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/>', t, 2),
    microBarre: (t = 17) => svg('<path d="M12 19v3"/><path d="M15 9.34V5a3 3 0 0 0-5.68-1.33"/><path d="M16.95 16.95A7 7 0 0 1 5 12v-2"/><path d="M18.89 13.23A7 7 0 0 0 19 12v-2"/><path d="m2 2 20 20"/><path d="M9 9v3a3 3 0 0 0 5.12 2.12"/>', t, 2),
    stop: (t = 14) => `<svg width="${t}" height="${t}" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>`,
    roue: (t = 16) => `<svg class="n-tourne" width="${t}" height="${t}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-6.2-8.6"/></svg>`,
    petitChevron: '<svg width="8" height="14" viewBox="0 0 8 14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m1 1 6 6-6 6"/></svg>',
  };

  /* Les dossiers (maquette « Notes façon Mac », validée par Julien le 15.12.2026) : Toutes les notes, Avec rappel,
     Biens, Clients, les groupes, la Corbeille. Le dossier choisit les notes de la liste ; la recherche cherche dedans. */
  const P_DOSSIER = '<path d="M4 20h16a2 2 0 0 0 2-2V8a2 2 0 0 0-2-2h-7.9a2 2 0 0 1-1.7-.9l-.8-1.2A2 2 0 0 0 7.9 3H4a2 2 0 0 0-2 2v13a2 2 0 0 0 2 2z"/>';
  const P_BIEN = '<path d="M3 10.5 12 3l9 7.5"/><path d="M5 9v11h14V9"/>';
  const P_CLIENT = '<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>';
  Object.assign(IC, {
    dossier: (t = 16) => svg(P_DOSSIER, t, 2), bien: (t = 16) => svg(P_BIEN, t, 2), client: (t = 16) => svg(P_CLIENT, t, 2),
    rappel: (t = 16) => svg(P_CLOCHE, t, 2), at: (t = 16) => svg('<circle cx="12" cy="12" r="4"/><path d="M16 8v5a3 3 0 0 0 6 0v-1a10 10 0 1 0-4 8"/>', t, 2),
    vocal: svg('<path d="M3 12h1"/><path d="M7 8v8"/><path d="M11 5v14"/><path d="M15 8v8"/><path d="M19 11v2"/>', 15, 2),
    message: svg('<path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z"/>', 15, 2),
    fiche: (t = 16) => svg('<path d="M7 17 17 7"/><path d="M8 7h9v9"/>', t, 2),
  });
  const DOSSIERS = [["tout", "Toutes les notes", "dossier"], ["rappel", "Avec rappel", "rappel"], ["bien", "Biens", "bien"], ["client", "Clients", "client"]];
  // Liée à une fiche : un lien actif vers elle (comme ?bien= et ?client= du serveur), ou la note en cours d'écriture.
  const lieeA = (n, c) => (n.liens || []).some((l) => !l.detache_le && l.genre === c.genre && l.cible === c.cible) || !!(NOTES.ed && NOTES.ed.id === n.id);
  // Les notes que l'écran compte : celles de la fiche quand il est filtré sur elle, toutes sinon.
  const comptees = () => (NOTES.cible ? affichees().filter((x) => lieeA(x, NOTES.cible)) : affichees());
  const sousFiltre = () => { const n = comptees().length; return `Filtré sur ${esc(NOTES.cible.nom)}, ${n} ${n > 1 ? "notes" : "note"}`; };
  const enEcriture = (n) => !!(n && NOTES.ed && NOTES.ed.id === n.id);
  const dansDossier = (n, d) => (!d || d === "tout" ? true : d === "rappel" ? !!rappelDe(n) : d === "bien" || d === "client" ? liensDe(n).some((l) => l.genre === d) : n.groupe === d);
  const nbDossier = (d) => (d === "corb" ? NOTES.corbeille.length : comptees().filter((n) => dansDossier(n, d)).length);
  const vuesDe = (gid) => comptees().filter((n) => n.groupe === gid);
  // Les groupes de la colonne de gauche : ceux qui ont une note à montrer, dans l'ordre où ils sont nés.
  const groupesNav = () => NOTES.groupes.filter((g) => vuesDe(g.id).length || NOTES.dossier === g.id || (NOTES.nomEdit && NOTES.nomEdit.id === g.id))
    .sort((a, b) => ts(a.cree_le) - ts(b.cree_le) || String(a.id).localeCompare(String(b.id)));
  const nomDossier = (d) => (d === "corb" ? "Corbeille" : (DOSSIERS.find((x) => x[0] === d) || [])[1] || nomGroupe(groupe(d)));
  // Un groupe défait ou supprimé ailleurs : l'écran revient à « Toutes les notes ».
  const dossierValide = () => { const d = NOTES.dossier; if (d !== "corb" && !DOSSIERS.some((x) => x[0] === d) && !groupe(d)) NOTES.dossier = "tout"; };
  const trouve = (n, q) => sansAccent([lisible(n.texte, n), ...(n.ajouts || []).map((a) => a.texte), ...liensDe(n).map((l) => l.nom)].join(" ")).includes(q);
  // La note que Greg écrit reste ouverte même si elle part à la corbeille ailleurs : son prochain envoi la remet.
  const ecritureEnCours = (id) => !!(NOTES.ed && NOTES.ed.id === id && !NOTES.ed.lecture);
  function visibles() {
    dossierValide();
    const q = sansAccent(NOTES.q.trim());
    // La recherche de l'écran Dossiers (iPhone) cherche dans toutes les notes.
    if (q && telephone() && NOTES.ecran === "dossiers") return affichees().filter((n) => (!NOTES.cible || lieeA(n, NOTES.cible)) && trouve(n, q));
    if (NOTES.dossier === "corb") return NOTES.corbeille.filter((n) => !q || trouve(n, q));
    // La note ouverte reste dans la liste tant qu'elle est ouverte, même si elle ne va plus dans le dossier.
    const jetee = NOTES.ed && ecritureEnCours(NOTES.ed.id) ? NOTES.corbeille.find((n) => n.id === NOTES.ed.id) : null;
    return (jetee ? [...affichees(), jetee] : affichees()).filter((n) => (!NOTES.cible || lieeA(n, NOTES.cible)) && (dansDossier(n, NOTES.dossier) || (!q && enEcriture(n))) && (!q || trouve(n, q)));
  }
  // L'ordre : les épinglées, puis de la plus récente à la plus ancienne. Tant qu'une note reste ouverte, chaque note
  // garde la date qu'elle avait quand Greg l'a ouverte : la liste ne bouge pas sous lui pendant qu'il écrit. Une note
  // arrivée entre-temps se met en tête.
  const FIGEES = new Map();
  let figeesPour = null;
  function figer() {
    const ouverte = telephone() ? NOTES.ouverte : NOTES.choix;
    if (!ouverte) { figeesPour = null; FIGEES.clear(); return; }
    const cle = ouverte + "|" + NOTES.dossier;
    if (cle === figeesPour) return;
    figeesPour = cle; FIGEES.clear();
    NOTES.liste.forEach((n) => FIGEES.set(n.id, ts(n.modifie_le)));
  }
  const dateL = (n) => (NOTES.dossier === "corb" ? ts(n.supprimee_le) : FIGEES.has(n.id) ? FIGEES.get(n.id) : ts(n.modifie_le));
  const triL = (a, b) => (b.epinglee_le ? 1 : 0) - (a.epinglee_le ? 1 : 0) || ts(b.epinglee_le) - ts(a.epinglee_le) || dateL(b) - dateL(a);
  function rangees() {
    figer();
    const corb = NOTES.dossier === "corb", l = visibles().sort(corb ? (a, b) => dateL(b) - dateL(a) : triL);
    if (!corb && NOTES.ed && NOTES.ed.id === "neuve") l.unshift(NOTES.ed.brouillon);
    return l;
  }
  // Les sections de la liste, comme Notes sur le Mac : Épinglées, Aujourd’hui, Hier, 7 jours précédents, 30 jours
  // précédents, puis le mois (l'année seule avant cette année). Un groupe, la corbeille ou une recherche : une seule.
  const jourMoins = (k) => { const d = new Date(minuit(Date.now())); d.setDate(d.getDate() - k); return d.getTime(); };
  function periode(t) {
    const d = minuit(t);
    if (d >= jourMoins(0)) return "Aujourd’hui";
    if (d >= jourMoins(1)) return "Hier";
    if (d >= jourMoins(7)) return "7 jours précédents";
    if (d >= jourMoins(30)) return "30 jours précédents";
    const x = new Date(t);
    return x.getFullYear() === new Date().getFullYear() ? MOIS[x.getMonth()][0].toUpperCase() + MOIS[x.getMonth()].slice(1) : String(x.getFullYear());
  }
  function sections() {
    const l = rangees();
    if (NOTES.dossier === "corb" || groupe(NOTES.dossier) || NOTES.q.trim()) return l.length ? [{ titre: "", l }] : [];
    const s = [], ep = l.filter((n) => n.epinglee_le);
    if (ep.length) s.push({ titre: "Épinglées", l: ep });
    l.filter((n) => !n.epinglee_le).forEach((n) => { const t = periode(dateL(n)), der = s[s.length - 1]; if (der && der.titre === t) der.l.push(n); else s.push({ titre: t, l: [n] }); });
    return s;
  }
  // Les dates : courte dans la liste (l'heure aujourd'hui, « Hier », sinon le jour), longue en haut de la note.
  const jourMois = (t) => { const d = new Date(t); return `${deux(d.getDate())}.${deux(d.getMonth() + 1)}.${d.getFullYear()}`; };
  const heureDe = (t) => { const d = new Date(t); return deux(d.getHours()) + ":" + deux(d.getMinutes()); };
  const estHier = (t) => memeJour(new Date(t), new Date(jourMoins(1)));
  const dateCourte = (t) => (memeJour(new Date(t), new Date()) ? heureDe(t) : estHier(t) ? "Hier" : jourMois(t));
  const quandLong = (t) => { const d = new Date(t); return `${d.getDate()} ${MOIS[d.getMonth()]} ${d.getFullYear()} à ${heureDe(t)}`; };
  const quandAjout = (t) => (memeJour(new Date(t), new Date()) ? "Aujourd’hui à " : estHier(t) ? "Hier à " : jourMois(t) + " à ") + heureDe(t);
  const quandRappel = (t) => (memeJour(new Date(t), new Date()) ? "aujourd’hui à " : memeJour(new Date(t), new Date(jourMoins(-1))) ? "demain à " : "le " + jourMois(t) + " à ") + heureDe(t);
  const titreL = (n) => (enEcriture(n) ? (NOTES.ed.fiche ? TITRE_FICHE : NOTES.ed.titre.trim() || "Sans titre") : titreDe(n));
  function apercu(n) {
    const src = enEcriture(n) ? NOTES.ed.corps : decouper(n).lignes.join("\n");
    return src.split("\n").map((l) => l.replace(CASE, "").trim()).filter(Boolean).join(" ").replace(/\s+/g, " ").slice(0, 160);
  }
  // La fiche que « Ouvrir la fiche » ouvre : le premier client lié, sinon le premier bien.
  const ficheDe = (n) => { const l = liensDe(n); return l.find((x) => x.genre === "client") || l[0] || null; };

  /* Ce qui est commun aux deux écrans : une ligne de la liste, le corps d'une note, l'origine Alix, les puces. */
  function ligneL(n) {
    const tel = telephone(), corb = NOTES.dossier === "corb", g = !corb && groupeDe(n), oui = NOTES.sel && NOTES.choisies.includes(n.id);
    const on = !tel && !NOTES.sel && NOTES.choix === n.id, ap = apercu(n);
    const icones = corb ? "" : (n.epinglee_le ? `<span class="n-ln-i" role="img" aria-label="Épinglée">${svg(P_EPINGLE, 13, 2)}</span>` : "") + (rappelDe(n) ? `<span class="n-ln-i" role="img" aria-label="Avec rappel">${svg(P_CLOCHE, 13, 2)}</span>` : "");
    return `<button type="button" class="n-ln${on ? " on" : ""}" data-a="${tel ? "n-ouvrir" : "n-choisir"}" data-v="${n.id}" data-carte="${n.id}"${NOTES.sel ? ` aria-pressed="${oui}"` : on ? ' aria-current="true"' : ""}>
      ${NOTES.sel ? `<span class="n-rond-sel${oui ? " oui" : ""}" aria-hidden="true">${IC.coche(12)}</span>` : ""}<span class="n-ln-c"><span class="n-ln-t"><span class="n-ln-nom">${esc(titreL(n))}</span>${icones}</span>
        <span class="n-ln-s"><span class="n-ln-d">${esc(dateCourte(corb ? ts(n.supprimee_le) : ts(n.modifie_le)))}</span><span class="n-ln-a">${esc(ap)}</span></span>
        ${g && NOTES.dossier !== g.id ? `<span class="n-ln-g n-t${(g.teinte || 0) % 6}"><span class="n-rond"></span>${esc(nomGroupe(g))}</span>` : ""}</span></button>`;
  }
  function lignesHtml() {
    if (!NOTES.charge) return NOTES.erreur ? `<div class="n-vide-l">${esc(NOTES.erreur)}</div>` : "";
    const s = sections();
    if (!s.length) return `<div class="n-vide-l">${NOTES.q.trim() ? "Aucune note ne correspond." : NOTES.dossier === "corb" ? "Vide" : "Aucune note"}</div>`;
    return s.map((x) => `<div class="n-sec">${x.titre ? `<div class="n-sec-t">${x.titre}</div>` : ""}${x.l.map(ligneL).join("")}</div>`).join("");
  }
  const confHtml = () => `<div class="n-conf-v" role="group" aria-label="Tout supprimer ?"><span>Tout supprimer ?</span><button type="button" class="n-lien-t gris" data-a="n-vider-non">Annuler</button><button type="button" class="n-lien-t rouge" data-a="n-vider-oui">Vider</button></div>`;
  const infoCorb = () => '<div class="n-info-corb">Les notes restent 30 jours dans la corbeille, puis elles sont supprimées.</div>';
  const ligneHtml = (id, ligne, i, tel, k) => {
    const m = ligne.match(CASE), di = k == null ? "" : ` data-i="${k}"`;
    if (!m) return `<div class="n-ligne"${di}>${ligne ? avecLiens(ligne) : "&nbsp;"}</div>`;
    const coche = !!(m[1] && m[1].trim()), t = ligne.slice(m[0].length);
    return `<div class="n-ligne-case"${di}><button type="button" class="n-case${coche ? " coche" : ""}" role="checkbox" aria-checked="${coche}" aria-label="${esc(t || " ")}" data-a="n-case" data-v="${id}|${i}">${IC.coche(tel ? 13 : 12)}</button><span class="n-l-case${coche ? " coche" : ""}">${avecLiens(t) || "&nbsp;"}</span></div>`;
  };
  // La note à jour après un conflit (409) : sous l'éditeur, son texte et l'heure de sa modification.
  const conflitHtml = (ed) => (ed && ed.conflit ? `<div class="n-conflit" role="status"><div class="n-conflit-tete">${esc(quand(ts(ed.conflit.modifie_le)))}</div>${lisible(ed.conflit.texte, ed.conflit).split("\n").map((l) => `<div>${avecLiens(l) || "&nbsp;"}</div>`).join("")}</div>` : "");
  // Les puces sous le texte : les fiches liées (leur icône, leur nom), puis le rappel, cloche bleue, sans « Rappel : ».
  function pucesHtml(n) {
    const r = rappelDe(n);
    const h = liensDe(n).map((l) => `<button type="button" class="n-puce" title="Ouvrir la fiche" data-a="n-fiche" data-v="${l.genre}|${esc(l.cible)}">${l.genre === "client" ? IC.client(14) : IC.bien(14)}<span class="n-puce-nom">${esc(l.nom)}</span></button>`).join("")
      + (r ? `<button type="button" class="n-puce n-p-rappel${rappelEchu(n) ? " du" : ""}" data-a="n-rappel" data-v="${n.id}">${IC.rappel(14)}<span class="n-puce-nom">${esc(libelleNote(n))}</span></button>` : "");
    return h ? `<div class="n-puces">${h}</div>` : "";
  }
  // Le corps : lu, ses cases se cochent d'un clic et un clic sur le texte l'ouvre à l'écriture ; écrit, un champ.
  function corpsHtml(n, ed, tel) {
    if (!ed.lecture) return `${dicteeVue(ed, tel)}<textarea class="${tel ? "n-page-texte" : "n-texte-champ"}" id="n-texte" aria-label="Contenu de la note" placeholder="${tel && ed.champ === "titre" ? "Écrire ici" : AIDE}"${dicteeEditeur(ed)}>${esc(ed.corps)}</textarea><div class="n-dictee-place">${dicteePlace(ed, tel)}</div>`;
    const decal = ed.fiche ? 0 : 1, l = ed.corps.split("\n");
    const lignes = ed.corps.trim() ? l.map((x, i) => ligneHtml(n.id, x, i + decal, tel, i)).join("") : '<div class="n-ligne vide">Écrire ici</div>';
    return `<div class="${tel ? "n-page-lecture" : "n-lecture"}" data-a="n-editer"><div class="${tel ? "n-page-lignes" : "n-lignes"}">${lignes}</div></div>`;
  }
  // L'origine Alix : une barre qui se déplie au-dessus du titre. « Ce qu’Alix a fait » se déduit des liens et du
  // rappel de la note ; le message envoyé à Alix ne se montre que si le serveur le donne (source).
  const dureeTxt = (d) => (typeof d === "number" ? Math.floor(d / 60) + ":" + deux(Math.round(d % 60)) : String(d || ""));
  function faitsAlix(n) {
    const f = [], noms = (n.liens || []).filter((l) => !l.detache_le).map((l) => nomDe(l.genre, l.cible, n)), t = rappelDe(n);
    if (noms.length) f.push("Note liée à " + (noms.length > 1 ? noms.slice(0, -1).join(", à ") + " et à " + noms.at(-1) : noms[0]));
    if (t) f.push("Rappel " + quandRappel(t) + ", sur WhatsApp");
    return f;
  }
  const libAjout = (a) => (a.origine === "whatsapp_vocal" ? "Vocal WhatsApp" : a.origine === "whatsapp_texte" ? "Message WhatsApp" : "Alix");
  const ajoutHtml = (n, a) => `<div class="n-ajout"><div class="n-ajout-tete">${a.origine === "whatsapp_vocal" ? IC.vocal : IC.message}<span>${libAjout(a)}</span><span class="n-espace"></span><span class="n-ajout-date">${esc(quandAjout(ts(a.cree_le)))}</span></div>${String(a.texte || "").split("\n").map((l) => `<div class="n-ajout-l">${avecLiens(lisible(l, n)) || "&nbsp;"}</div>`).join("")}</div>`;
  function origHtml(n) {
    const aj = n.ajouts || [], cree = alixCree(n);
    if (!cree && !aj.length) return "";
    const vocal = n.origine === "whatsapp_vocal", faits = cree ? faitsAlix(n) : [], plein = !!(n.source || faits.length || aj.length);
    const ouvert = NOTES.deplie && plein, duree = n.source && n.source_duree ? dureeTxt(n.source_duree) : "";
    const corps = ouvert ? `<div class="n-orig-corps" id="n-orig-corps">${n.source ? `<div class="n-orig-lab">${vocal ? "Vocal WhatsApp envoyé à Alix" : "Message WhatsApp envoyé à Alix"}</div><div class="n-orig-src">${avecLiens(lisible(n.source, n))}</div>` : ""}`
      + (faits.length ? `<div class="n-orig-lab">Ce qu’Alix a fait</div>${faits.map((x) => `<div class="n-orig-fait">${IC.coche(12)}<span>${esc(x)}</span></div>`).join("")}` : "")
      + (aj.length ? `<div class="n-orig-lab">Ajouts d’Alix</div>${aj.map((a) => ajoutHtml(n, a)).join("")}` : "") + "</div>" : "";
    const tete = `${vocal ? IC.vocal : IC.message}<span class="n-orig-t">${esc(cree ? origineAlix(n) : "Complétée par Alix")}</span>${duree ? `<span class="n-orig-d num">${esc(duree)}</span>` : ""}${aj.length ? `<span class="n-orig-n">${aj.length > 1 ? aj.length + " ajouts" : "1 ajout"}</span>` : ""}`;
    return `<div class="n-orig">${plein ? `<button type="button" class="n-orig-tete" data-a="n-orig" aria-expanded="${ouvert}">${tete}<span class="n-chev${ouvert ? " ouvert" : ""}">${IC.bas}</span></button>` : `<div class="n-orig-tete">${tete}</div>`}${corps}</div>`;
  }
  // Une note de la corbeille : depuis quand, « Remettre », « Supprimer pour de bon », puis son texte pâli.
  function corbNoteHtml(n, tel) {
    const d = decouper(n);
    return `${tel ? "" : '<div class="n-barre-n" aria-hidden="true"></div>'}<div class="${tel ? "n-page-defile" : "n-note-defile"}" id="${tel ? "n-page-defile" : "n-note-defile"}"><div class="n-note-int">
      <div class="n-bandeau-c"><div class="n-bc-t">Dans la corbeille depuis le ${esc(jourMois(ts(n.supprimee_le)))}.</div><div class="n-bc-act"><button type="button" class="n-bc-b" data-a="n-remettre" data-v="${n.id}">${IC.remettre(16)}Remettre</button><button type="button" class="n-bc-b rouge" data-a="n-effacer" data-v="${n.id}">Supprimer pour de bon</button></div></div>
      <div class="n-long">${esc(quandLong(ts(n.modifie_le)))}</div>
      <div class="n-pale"><div class="n-titre-lu">${esc(d.titre || "Sans titre")}</div><div class="${tel ? "n-page-lignes" : "n-lignes"}">${d.lignes.map((l, i) => ligneHtml(n.id, l, i + d.decal, tel)).join("")}</div></div></div></div>`;
  }
  const choixDeplacer = (id) => ({ g0: groupeDe(note(id)), groupes: NOTES.groupes.filter((g) => membres(g.id).length).sort((a, b) => ts(a.cree_le) - ts(b.cree_le)) });
  const teintesHtml = (g, tel) => `<div class="n-teintes${tel ? " t" : ""}" role="group" aria-label="Couleur du groupe">${TEINTES.map((t, i) => `<button type="button" class="n-teinte n-t${i}" role="menuitemradio" aria-checked="${(g.teinte || 0) === i}" aria-label="${t}" title="${t}" data-a="n-g-teinte" data-v="${g.id}|${i}"><span>${(g.teinte || 0) === i ? svg(P_COCHE, 11, 3.5) : ""}</span></button>`).join("")}</div>`;
  const champNom = (tel) => `<input class="n-g-nomedit${tel ? " t" : ""}" id="n-g-nom" aria-label="Nom du groupe" value="${esc(NOTES.nomEdit ? NOTES.nomEdit.val : "")}" maxlength="80" autocomplete="off" enterkeyhint="done">`;

  /* L'écran du bureau : trois colonnes, les dossiers, la liste, la note (maquette « Notes façon Mac »). */
  function dosBtn(d, nom, ic, nb) {
    const on = NOTES.dossier === d;
    return `<button type="button" class="n-dos${on ? " on" : ""}" data-a="n-dossier" data-v="${d}"${on ? ' aria-current="true"' : ""}>${ic}<span class="n-dos-nom">${esc(nom)}</span><span class="nb num">${nb}</span></button>`;
  }
  function groupeNav(g) {
    const t = `n-t${(g.teinte || 0) % 6}`;
    if (NOTES.nomEdit && NOTES.nomEdit.id === g.id) return `<div class="n-grow"><div class="n-dos on ${t}"><span class="n-rond"></span>${champNom(false)}</div></div>`;
    const on = NOTES.dossier === g.id, ouvert = !!(NOTES.menuG && NOTES.menuG.id === g.id);
    return `<div class="n-grow${ouvert ? " ouvert" : ""}" data-groupe="${g.id}"><button type="button" class="n-dos ${t}${on ? " on" : ""}" data-a="n-dossier" data-v="${g.id}"${on ? ' aria-current="true"' : ""}><span class="n-rond"></span><span class="n-dos-nom">${esc(nomGroupe(g))}</span><span class="nb num">${vuesDe(g.id).length}</span></button><button type="button" class="n-gopt" data-a="n-g-menu" data-v="${g.id}" aria-label="Options du groupe" title="Options du groupe" aria-expanded="${ouvert}">${IC.points}</button></div>`;
  }
  const navHtml = () => DOSSIERS.map(([d, nom, ic]) => dosBtn(d, nom, IC[ic](16), nbDossier(d))).join("")
    + `<div class="n-dtit">Groupes</div>${groupesNav().map(groupeNav).join("")}<button type="button" class="n-dos bleu" data-a="n-g-creer">${IC.nouvelle}<span class="n-dos-nom">Nouveau groupe</span></button>`
    + `<div class="n-espace"></div>${dosBtn("corb", "Corbeille", IC.corbeille(16), NOTES.corbeille.length)}`;
  function teteListe() {
    const corb = NOTES.dossier === "corb", k = NOTES.corbeille.length;
    const droite = corb ? (k && !NOTES.confVider ? '<button type="button" class="n-lien-t" data-a="n-vider">Vider</button>' : "")
      : `<button type="button" class="n-lien-t${NOTES.sel ? " fort" : ""}" data-a="n-sel">${NOTES.sel ? "OK" : "Sélectionner"}</button>`;
    return `<div class="n-lt-barre">${droite}</div>${corb && NOTES.confVider ? confHtml() : ""}${corb ? infoCorb() : ""}`;
  }
  function selbarHtml() {
    if (!NOTES.sel) return "";
    const k = NOTES.choisies.length;
    return `<div class="n-selbar" role="toolbar" aria-label="Notes choisies"><span class="n-sel-txt num" aria-live="polite">${k ? k + (k > 1 ? " notes choisies" : " note choisie") : "Touchez les notes à grouper"}</span><button type="button" class="btn n-sel-grouper" data-a="n-sel-grouper" aria-disabled="${!k}">Grouper</button><button type="button" class="n-ic n-sel-jeter" data-a="n-sel-jeter" aria-label="Mettre à la corbeille" title="Mettre à la corbeille"${k ? "" : " disabled"}>${IC.corbeille(16)}</button></div>`;
  }
  // La barre de la note : son groupe (ou « Sans groupe ») à gauche, les outils à droite.
  function barreNote(n) {
    const g = groupeDe(n), p = NOTES.panneau, rap = p === "rappel" || p === "cal", plus = p === "plus" || p === "deplacer", pin = n.epinglee_le ? "Désépingler" : "Épingler";
    return `<div class="n-barre-n" role="toolbar" aria-label="Outils de la note">${g ? `<span class="n-bn-g n-t${(g.teinte || 0) % 6}"><span class="n-rond"></span>${esc(nomGroupe(g))}</span>` : '<span class="n-bn-g sans">Sans groupe</span>'}<span class="n-espace"></span>
      <button type="button" class="n-ic" data-a="n-ajouter-case" data-v="${n.id}" aria-label="Ajouter une case à cocher" title="Ajouter une case à cocher">${IC.cases(16)}</button>
      <button type="button" class="n-ic${rap ? " on" : ""}" data-a="n-panneau" data-v="rappel" aria-label="Me rappeler" title="Me rappeler" aria-expanded="${rap}">${IC.rappel(16)}</button>
      <button type="button" class="n-ic${NOTES.mention ? " on" : ""}" data-a="n-arobase" aria-label="Lier un bien ou un client" title="Lier un bien ou un client">${IC.at(16)}</button>
      ${microHtml(n.id, false)}<span class="n-sep-v"></span>
      <button type="button" class="n-ic${n.epinglee_le ? " on" : ""}" data-a="n-epingler" data-v="${n.id}" aria-label="${pin}" title="${pin}" aria-pressed="${!!n.epinglee_le}">${svg(P_EPINGLE, 16, 2)}</button>
      <button type="button" class="n-ic${plus ? " on" : ""}" data-a="n-panneau" data-v="plus" aria-label="Plus d’options" title="Plus d’options" aria-expanded="${plus}">${IC.points}</button></div>`;
  }
  function noteHtml() {
    const id = NOTES.choix, n = id && note(id);
    if (!n) return "";
    if (n.supprimee_le && !ecritureEnCours(id)) return corbNoteHtml(n, false);
    const ed = NOTES.ed && NOTES.ed.id === id ? NOTES.ed : null;
    if (!ed) return "";
    return `${barreNote(n)}<div class="n-note-defile" id="n-note-defile"><div class="n-note-int">
      <div class="n-long">${esc(quandLong(ts(n.modifie_le)))}</div><div class="n-orig-place">${origHtml(n)}</div>
      <input class="n-titre-in" id="n-titre" aria-label="Titre de la note" placeholder="Titre de la note" value="${esc(ed.titre)}" autocomplete="off"${ed.fiche ? " readonly" : ""}>
      ${corpsHtml(n, ed, false)}<div class="n-conflit-place">${conflitHtml(ed)}</div><div class="n-puces-place">${pucesHtml(n)}</div></div></div>`;
  }
  // Les menus près de la note : le rappel, le calendrier, Plus d'options, Déplacer vers un groupe, les noms à lier ;
  // près d'un groupe : ses options.
  function menuGroupeBureau() {
    const m = NOTES.menuG, g = m && groupe(m.id);
    if (!g) return "";
    if (m.conf) return `<div class="n-pop n-g-pop" role="dialog" aria-label="Supprimer le groupe" data-groupe-pour="${g.id}"><div class="n-g-conf">Supprimer le groupe ?</div><div class="n-g-conf-act"><button type="button" class="n-lien-t gris" data-a="n-g-conf-non">Annuler</button><button type="button" class="n-lien-t rouge" data-a="n-g-supprimer-oui" data-v="${g.id}">Supprimer</button></div></div>`;
    return `<div class="n-pop n-g-pop" role="menu" aria-label="Options du groupe" data-groupe-pour="${g.id}">${teintesHtml(g)}<div class="n-trait"></div>
      <button type="button" class="n-ligne-m" role="menuitem" data-a="n-g-renommer" data-v="${g.id}">${IC.renommer()}Renommer</button>
      <button type="button" class="n-ligne-m" role="menuitem" data-a="n-g-degrouper" data-v="${g.id}">${IC.degrouper()}Dégrouper</button>
      <div class="n-trait"></div>
      <button type="button" class="n-ligne-m rouge" role="menuitem" data-a="n-g-supprimer" data-v="${g.id}">${IC.supprimerG()}Supprimer le groupe</button></div>`;
  }
  const retourPop = (v, titre) => `<div class="n-pop-retour"><button type="button" class="n-ic" data-a="n-panneau-aller" data-v="${v}" aria-label="Retour">${svg('<path d="m15 18-6-6 6-6"/>', 16, 2.2)}</button><span>${titre}</span></div>`;
  function calqueHtml() {
    if (NOTES.menuG) return menuGroupeBureau();
    const id = NOTES.choix, n = id && note(id);
    if (!n || n.supprimee_le) return "";
    if (NOTES.mention) {
      const s = suggestions(6);
      return `<div class="n-pop n-sugg-liste" role="listbox" aria-label="Lier un bien ou un client" data-pour="mention">${s.map((r, i) => `<button type="button" class="n-sugg${i === NOTES.mention.actif ? " actif" : ""}" role="option" aria-selected="${i === NOTES.mention.actif}" data-a="n-mention" data-v="${i}">${r.genre === "client" ? IC.client(14) : IC.bien(14)}<span>${esc(r.nom)}</span></button>`).join("")}${s.length ? "" : '<div class="n-sugg-vide">Aucun bien ni client à ce nom</div>'}</div>`;
    }
    const p = NOTES.panneau;
    if (p === "rappel") {
      return `<div class="n-pop" role="dialog" aria-label="Me rappeler" data-pour="rappel"><div class="n-pop-titre">Me rappeler</div>
        ${choixRappel().map(([nom, q], i) => `<button type="button" class="n-ligne-m" data-a="n-rappel-choix" data-v="${i}">${nom}<span class="fin">${q}</span></button>`).join("")}
        <div class="n-trait"></div>
        <button type="button" class="n-ligne-m" data-a="n-cal">${IC.calendrier()}Choisir une date<span class="fin">${IC.chevron}</span></button>
        ${rappelDe(n) ? `<button type="button" class="n-ligne-m rouge" data-a="n-rappel-retirer">${IC.croix(15)}Retirer le rappel<span class="fin">${esc(libelleNote(n))}</span></button>` : ""}</div>`;
    }
    if (p === "cal") return `<div class="n-pop large" role="dialog" aria-label="Date et heure" data-pour="rappel">${retourPop("rappel", "Date et heure")}${calendrier(false)}</div>`;
    if (p === "deplacer") {
      const c = choixDeplacer(id);
      return `<div class="n-pop n-pop-deplacer" role="menu" aria-label="Déplacer vers un groupe" data-pour="plus">${retourPop("plus", "Déplacer vers un groupe")}
        ${c.groupes.map((g) => { const ici = !!c.g0 && c.g0.id === g.id; return `<button type="button" class="n-ligne-m n-t${(g.teinte || 0) % 6}" role="menuitem" data-a="n-g-entrer" data-v="${id}|${g.id}"${ici ? " disabled" : ""}><span class="n-rond"></span><span class="nom">${esc(nomGroupe(g))}</span><span class="fin">${ici ? "Ici" : membres(g.id).length}</span></button>`; }).join("")}
        ${c.groupes.length ? '<div class="n-trait"></div>' : ""}
        <button type="button" class="n-ligne-m bleu" role="menuitem" data-a="n-g-nouveau" data-v="${id}">${IC.nouvelle}<span class="nom">Nouveau groupe</span></button>
        ${c.g0 ? `<button type="button" class="n-ligne-m" role="menuitem" data-a="n-g-retirer" data-v="${id}">${IC.croix(15)}Retirer du groupe</button>` : ""}</div>`;
    }
    if (p === "plus") {
      const f = ficheDe(n);
      return `<div class="n-pop" role="menu" aria-label="Plus d’options" data-pour="plus">
        <button type="button" class="n-ligne-m" role="menuitem" data-a="n-epingler" data-v="${id}">${svg(P_EPINGLE, 16, 2)}${n.epinglee_le ? "Désépingler" : "Épingler"}</button>
        <button type="button" class="n-ligne-m" role="menuitem" data-a="n-panneau-aller" data-v="deplacer">${IC.versGroupe()}<span class="nom">Déplacer vers un groupe</span><span class="fin">${IC.chevron}</span></button>
        ${f ? `<button type="button" class="n-ligne-m" role="menuitem" data-a="n-fiche" data-v="${f.genre}|${esc(f.cible)}">${IC.fiche()}Ouvrir la fiche</button>` : ""}
        <button type="button" class="n-ligne-m" role="menuitem" data-a="n-dupliquer" data-v="${id}">${IC.dupliquer}Dupliquer</button>
        <div class="n-trait"></div>
        ${effacement(n) === "retirer" ? `<button type="button" class="n-ligne-m" role="menuitem" data-a="n-retirer-notes" data-v="${id}">${IC.sortir()}Retirer de Notes</button>`
          : `<button type="button" class="n-ligne-m rouge" role="menuitem" data-a="n-supprimer" data-v="${id}">${IC.corbeille(16)}Mettre à la corbeille</button>`}</div>`;
    }
    return "";
  }
  const pageBureau = () => `<div class="n-bureau">
    <div class="n-barre">${NOTES.retour ? `<button type="button" class="n-retour-fiche" data-a="n-retour-fiche">← ${esc(NOTES.retour.nom)}</button>` : ""}<input type="search" id="n-q" class="n-q" aria-label="Rechercher dans les notes" placeholder="Rechercher dans les notes" value="${esc(NOTES.q)}" autocomplete="off">
      ${NOTES.cible ? `<span class="n-sous-fiche" id="n-sous-fiche">${sousFiltre()}</span>` : ""}<div class="n-espace"></div>
      <button type="button" class="btn n-nouvelle" data-a="n-nouvelle">${IC.nouvelle}Nouvelle note</button></div>
    <div class="n-boite" id="n-boite">
      <nav class="n-nav" id="n-nav" aria-label="Dossiers des notes">${navHtml()}</nav>
      <section class="n-col-liste" aria-label="Liste des notes"><div class="n-liste-tete" id="n-liste-tete">${teteListe()}</div><div class="n-liste-defile" id="n-liste">${lignesHtml()}</div><div class="n-selbar-place" id="n-selbar">${selbarHtml()}</div></section>
      <section class="n-note" id="n-note" aria-label="Note" data-pour="${esc(NOTES.choix || "")}">${noteHtml()}</section>
      <div class="n-calque" id="n-calque">${calqueHtml()}</div></div></div>`;

  // Ouvrir une note au bureau : elle se lit, ses cases se cochent ; un clic sur le texte l'ouvre à l'écriture.
  function ouvrirNote(id) {
    const n = note(id);
    if (NOTES.ed && NOTES.ed.id !== id) terminer(true);
    NOTES.choix = id; NOTES.panneau = ""; NOTES.mention = null;
    if (!n || n.supprimee_le || (NOTES.ed && NOTES.ed.id === id)) return;
    NOTES.deplie = false;
    commencer(id);
    if (NOTES.ed) NOTES.ed.lecture = !dicteeDe(NOTES.ed);
  }
  // Au bureau, une note est toujours ouverte : celle choisie si elle est encore dans la liste, sinon la première.
  function assurerChoix() {
    if (telephone() || S.vue !== "notes" || !NOTES.charge) return;
    const l = rangees(), c = NOTES.choix;
    if (c && (c === "neuve" || l.some((n) => n.id === c) || ecritureEnCours(c))) return;
    // Une note dont la dictée finit sa mise au propre ne se rouvre pas d'elle-même : Greg la rouvre s'il le veut.
    const p = l.find((n) => !(moteur && moteur.occupe && DI.ed && DI.ed.id === n.id)) || l[0];
    if (!p) { if (NOTES.ed) terminer(true); NOTES.choix = null; return; }
    if (NOTES.dossier === "corb") { if (NOTES.ed) terminer(true); NOTES.choix = p.id; NOTES.panneau = ""; return; }
    ouvrirNote(p.id);
  }
  // Une note restée ouverte en lecture reprend le texte du serveur s'il a changé (un ajout d'Alix, une autre page).
  function rafraichirEd() {
    const ed = NOTES.ed, n = ed && note(ed.id);
    if (!n || !ed.lecture || ed.id === "neuve" || ed.conflit || dicteeDe(ed) || composer(ed) !== ed.base || (n.texte || "") === ed.base) return;
    clearTimeout(ed.attente);
    const d = decouper(n);
    Object.assign(ed, { version: n.version, base: n.texte || "", titre: d.titre, corps: d.lignes.join("\n"), jetons: jetonsDe(n.texte, n) });
  }

  /* L'écran de l'iPhone : trois écrans à la suite, Dossiers, la liste, la note (maquette « Notes façon Mac »). */
  function groupeTel(g) {
    const t = `n-t${(g.teinte || 0) % 6}`;
    if (NOTES.nomEdit && NOTES.nomEdit.id === g.id) return `<div class="n-tl ${t}"><span class="n-rond t"></span>${champNom(true)}</div>`;
    return `<div class="n-tlw" data-groupe="${g.id}"><button type="button" class="n-tl ${t}" data-a="n-dossier" data-v="${g.id}"><span class="n-rond t"></span><span class="n-tl-nom">${esc(nomGroupe(g))}</span><span class="nb num">${vuesDe(g.id).length}${IC.chevron}</span></button>${NOTES.modifG ? `<button type="button" class="n-g-opt-t" data-a="n-g-menu" data-v="${g.id}" aria-label="Options du groupe" aria-expanded="${!!(NOTES.menuG && NOTES.menuG.id === g.id)}">${IC.points}</button>` : ""}</div>`;
  }
  const retourTel = () => (NOTES.retour ? `<button type="button" class="n-btn-t n-btn-fiche" data-a="n-retour-fiche">${IC.retour}<span>${esc(NOTES.retour.nom)}</span></button>` : "");
  // Sous la recherche des dossiers : les dossiers, ou les notes trouvées dans toutes les notes.
  const ligneDos = (d, nom, ic, nb) => `<button type="button" class="n-tl" data-a="n-dossier" data-v="${d}">${ic}<span class="n-tl-nom">${esc(nom)}</span><span class="nb num">${nb}${IC.chevron}</span></button>`;
  function corpsDossiers() {
    if (NOTES.q.trim()) return lignesHtml();
    const g = groupesNav();
    return `<div class="n-tt">Notes</div><div class="n-blc">${DOSSIERS.map(([d, nom, ic]) => ligneDos(d, nom, IC[ic](22), nbDossier(d))).join("")}</div>
      ${g.length ? `<div class="n-tt">Groupes</div><div class="n-blc">${g.map(groupeTel).join("")}</div>` : ""}
      <div class="n-blc n-blc-corb">${ligneDos("corb", "Corbeille", IC.corbeille(22), NOTES.corbeille.length)}</div>`;
  }
  function dossiersTel() {
    const g = groupesNav();
    return `<div class="n-tel n-tel-dos">
      <div class="n-haut">${retourTel() || `<button type="button" class="n-btn-t" data-a="n-gestion">${IC.retour}<span>Gestion</span></button>`}<div class="n-petit-titre">Dossiers</div>${g.length ? `<button type="button" class="n-btn-t n-btn-sel${NOTES.modifG ? " fort" : ""}" data-a="n-modifier">${NOTES.modifG ? "OK" : "Modifier"}</button>` : ""}</div>
      <h1 class="n-grand-titre">Dossiers</h1>
      <label class="n-cherche">${IC.loupe}<input type="search" id="n-q" aria-label="Rechercher dans les notes" placeholder="Rechercher dans les notes" value="${esc(NOTES.q)}" autocomplete="off"></label>
      <div id="n-sections">${corpsDossiers()}</div>
      <div class="n-bas"><button type="button" class="n-btn-t n-bas-g" data-a="n-g-creer" aria-label="Nouveau groupe">${IC.versGroupe(24)}</button><span class="n-compte"></span><button type="button" class="n-btn-t n-bas-g" data-a="n-nouvelle" aria-label="Nouvelle note">${IC.ecrire}</button></div></div>`;
  }
  const toutesTel = () => visibles().map((n) => n.id);
  function hautListe() {
    const corb = NOTES.dossier === "corb", k = NOTES.corbeille.length, tout = NOTES.sel && NOTES.choisies.length && NOTES.choisies.length === toutesTel().length;
    const gauche = NOTES.sel ? `<button type="button" class="n-btn-t" data-a="n-sel-tout">${tout ? "Aucune" : "Tout"}</button>` : retourTel() || `<button type="button" class="n-btn-t" data-a="n-dossiers">${IC.retour}<span>Dossiers</span></button>`;
    const droite = corb ? (k && !NOTES.confVider ? '<button type="button" class="n-btn-t rouge n-btn-sel" data-a="n-vider">Vider</button>' : "") : `<button type="button" class="n-btn-t n-btn-sel${NOTES.sel ? " fort" : ""}" data-a="n-sel">${NOTES.sel ? "OK" : "Sélectionner"}</button>`;
    return `<div class="n-haut">${gauche}<div class="n-petit-titre">${esc(nomDossier(NOTES.dossier))}</div>${droite}</div>`;
  }
  function basTel() {
    if (NOTES.sel) {
      const k = NOTES.choisies.length;
      return `<div class="n-bas"><button type="button" class="n-btn-t n-bas-g" data-a="n-sel-grouper"${k ? "" : " disabled"}>Grouper</button><span class="n-compte num">${k ? nbNotes(k) : "Touchez les notes à grouper"}</span><button type="button" class="n-btn-t rouge n-bas-g" data-a="n-sel-jeter" aria-label="Mettre à la corbeille"${k ? "" : " disabled"}>${IC.corbeille(22)}</button></div>`;
    }
    const k = visibles().length;
    return `<div class="n-bas"><span class="n-bas-g"></span><span class="n-compte">${NOTES.charge ? (k ? nbNotes(k) : "Aucune note") : ""}</span>${NOTES.dossier === "corb" ? '<span class="n-bas-g"></span>' : `<button type="button" class="n-btn-t n-bas-g" data-a="n-nouvelle" aria-label="Nouvelle note">${IC.ecrire}</button>`}</div>`;
  }
  function listeTel() {
    const corb = NOTES.dossier === "corb";
    return `<div class="n-tel n-tel-liste">${hautListe()}
      <h1 class="n-grand-titre">${NOTES.nomEdit && NOTES.nomEdit.id === NOTES.dossier ? champNom(true) : esc(nomDossier(NOTES.dossier))}</h1>${NOTES.cible ? `<div class="n-sous-fiche-t" id="n-sous-fiche">${sousFiltre()}</div>` : ""}
      <label class="n-cherche">${IC.loupe}<input type="search" id="n-q" aria-label="Rechercher dans les notes" placeholder="Rechercher dans les notes" value="${esc(NOTES.q)}" autocomplete="off"></label>
      ${corb && NOTES.confVider ? confHtml() : ""}${corb ? infoCorb() : ""}
      <div id="n-sections">${lignesHtml()}</div>${basTel()}</div>`;
  }
  const pageTel = () => (NOTES.ecran === "liste" ? listeTel() : dossiersTel());

  // La note ouverte et les feuilles de l'iPhone vivent hors de #vue : la liste peut se redessiner dessous.
  const racineTel = () => document.getElementById("n-tel-calque") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "n-tel-calque" }));
  // Le retour de la note : vers la fiche d'où elle a été ouverte, sinon vers la liste.
  const versFiche = () => !!(NOTES.retour && !NOTES.cible);
  function pageNote() {
    const id = NOTES.ouverte, n = note(id);
    if (!n) return "";
    const retour = `<button type="button" class="n-btn-t n-btn-fiche" data-a="n-fermer">${IC.retour}<span>${esc(versFiche() ? NOTES.retour.nom : nomDossier(NOTES.dossier))}</span></button>`;
    if (n.supprimee_le) return `<div class="n-page" role="dialog" aria-label="${esc(titreDe(n))}"><div class="n-page-haut">${retour}</div>${corbNoteHtml(n, true)}</div>`;
    const ed = NOTES.ed && NOTES.ed.id === id ? NOTES.ed : null;
    if (!ed) return "";
    return `<div class="n-page" role="dialog" aria-label="${esc(titreDe(n))}">
      <div class="n-page-haut">${retour}<div class="n-espace n-dictee-haut">${dicteeHaut(ed)}</div>
        <button type="button" class="n-btn-t n-sans-clavier" data-a="n-menu" aria-label="Plus d’options" aria-expanded="${NOTES.feuille === "menu"}">${IC.options}</button>
        <button type="button" class="n-btn-t n-avec-clavier fort" data-a="n-ok">OK</button></div>
      <div class="n-page-defile">
        <div class="n-long">${esc(quandLong(ts(n.modifie_le)))}</div><div class="n-orig-place">${origHtml(n)}</div>
        <input class="n-page-titre" id="n-titre" aria-label="Titre de la note" placeholder="Titre de la note" value="${esc(ed.titre)}" autocomplete="off"${ed.fiche ? " readonly" : ""}>
        <div class="n-dictee-puce">${dicteePuce(ed)}</div>
        ${corpsHtml(n, ed, true)}<div class="n-conflit-place">${conflitHtml(ed)}</div><div class="n-puces-place">${pucesHtml(n)}</div>
      </div>
      <div class="n-mentions" id="n-mentions">${barreMentions()}</div>
      <div class="n-page-outils" role="toolbar" aria-label="Outils de la note">
        <button type="button" class="n-acc" data-a="n-ajouter-case" data-v="${id}" aria-label="Ajouter une case à cocher">${IC.cases(23)}</button>
        <button type="button" class="n-acc" data-a="n-feuille" data-v="rappel" aria-label="Me rappeler">${IC.rappel(23)}</button>
        <button type="button" class="n-acc" data-a="n-arobase" aria-label="Lier un bien ou un client">${IC.at(23)}</button>
        ${microHtml(id, true)}
        <button type="button" class="n-acc" data-a="n-nouvelle" aria-label="Nouvelle note">${IC.ecrire}</button></div>
      ${NOTES.feuille === "menu" ? menuNote(n) : ""}</div>`;
  }
  function menuNote(n) {
    const f = ficheDe(n);
    return `<button type="button" class="n-menu-fond" data-a="n-menu-fermer" aria-label="Fermer le menu"></button>
    <div class="n-menu" role="menu">
      <button type="button" class="n-item" role="menuitem" data-a="n-epingler" data-v="${n.id}"><span>${n.epinglee_le ? "Désépingler" : "Épingler"}</span>${svg(P_EPINGLE, 18, 2)}</button>
      <button type="button" class="n-item" role="menuitem" data-a="n-feuille" data-v="deplacer"><span>Déplacer vers un groupe</span>${IC.versGroupe(18)}</button>
      ${f ? `<button type="button" class="n-item" role="menuitem" data-a="n-fiche" data-v="${f.genre}|${esc(f.cible)}"><span>Ouvrir la fiche</span>${IC.fiche(18)}</button>` : ""}
      <button type="button" class="n-item" role="menuitem" data-a="n-dupliquer" data-v="${n.id}"><span>Dupliquer</span>${svg(P_DUPLIQUER, 18, 2)}</button>
      <div class="n-sep"></div>
      ${effacement(n) === "retirer" ? `<button type="button" class="n-item" role="menuitem" data-a="n-retirer-notes" data-v="${n.id}"><span>Retirer de Notes</span>${IC.sortir(18)}</button>`
        : `<button type="button" class="n-item rouge" role="menuitem" data-a="n-supprimer" data-v="${n.id}"><span>Mettre à la corbeille</span>${IC.corbeille(18)}</button>`}</div>`;
  }
  function barreMentions() {
    if (!NOTES.mention) return "";
    const s = suggestions(8);
    return s.map((r, i) => `<button type="button" class="n-sugg-t" data-a="n-mention" data-v="${i}">${esc(r.nom)}</button>`).join("") || '<div class="n-sugg-vide">Aucun bien ni client à ce nom</div>';
  }
  function feuilleTel() {
    const f = NOTES.feuille, id = NOTES.ouverte, n = id && note(id);
    if (!f || f === "menu" || !n) return "";
    let titre = "", corps = "", gauche = "";
    if (f === "rappel") {
      titre = "Me rappeler";
      corps = `<div class="n-f-liste">${choixRappel().map(([nom, q], i) => `<button type="button" class="n-ligne-f" data-a="n-rappel-choix" data-v="${i}">${nom}<span class="fin">${q}</span></button>`).join("")}
        <button type="button" class="n-ligne-f" data-a="n-cal">${IC.calendrier(19)}Choisir une date<span class="fin">${IC.petitChevron}</span></button>
        ${rappelDe(n) ? `<button type="button" class="n-ligne-f rouge" data-a="n-rappel-retirer">Retirer le rappel<span class="fin">${esc(libelleNote(n))}</span></button>` : ""}</div>`;
    } else if (f === "cal") {
      titre = "Date et heure";
      gauche = `<button type="button" class="n-btn-t" data-a="n-feuille" data-v="rappel" aria-label="Retour">${svg('<path d="m15 18-6-6 6-6"/>', 20, 2.2)}</button>`;
      corps = `<div class="n-f-cal">${calendrier(true)}</div>`;
    } else if (f === "deplacer") {
      const c = choixDeplacer(n.id);
      titre = "Déplacer vers un groupe";
      corps = `<div class="n-f-liste">${c.groupes.map((g) => { const ici = !!c.g0 && c.g0.id === g.id; return `<button type="button" class="n-ligne-f n-t${(g.teinte || 0) % 6}" data-a="n-g-entrer" data-v="${n.id}|${g.id}"${ici ? " disabled" : ""}><span class="n-rond t"></span><span class="nom">${esc(nomGroupe(g))}</span><span class="fin">${ici ? "Ici" : membres(g.id).length}</span></button>`; }).join("")}
        <button type="button" class="n-ligne-f bleu" data-a="n-g-nouveau" data-v="${n.id}">${svg('<path d="M12 5v14"/><path d="M5 12h14"/>', 19, 2.2)}<span class="nom">Nouveau groupe</span></button>
        ${c.g0 ? `<button type="button" class="n-ligne-f rouge" data-a="n-g-retirer" data-v="${n.id}">Retirer du groupe</button>` : ""}</div>`;
    } else return "";
    return `<button type="button" class="n-voile" data-a="n-feuille-fermer" aria-label="Fermer"></button>
      <div class="n-feuille" role="dialog" aria-label="${titre}"><div class="n-poignee"><span></span></div>
        <div class="n-f-tete">${gauche}<div class="n-f-titre">${titre}</div><button type="button" class="n-f-fermer" data-a="n-feuille-fermer" aria-label="Fermer"><span>${IC.croix(13, 3)}</span></button></div>${corps}</div>`;
  }
  // Le menu d'un groupe, sur l'iPhone : sous ses options (au-dessus s'il manque de place).
  function menuGroupeTel() {
    const m = NOTES.menuG, g = m && groupe(m.id);
    if (!g) return "";
    const b = document.querySelector(`#vue [data-a="n-g-menu"][data-v="${CSS.escape(g.id)}"]`), r = b ? b.getBoundingClientRect() : { right: innerWidth - 16, top: 200, bottom: 200 };
    const h = m.conf ? 104 : 44 * 3 + 7 * 2 + 60, gauche = Math.max(16, Math.min(r.right - 254, innerWidth - 270));
    const haut = r.bottom + 6 + h <= innerHeight - 92 ? r.bottom + 6 : Math.max(60, r.top - 6 - h);
    const corps = m.conf ? `<div class="n-g-conf-t">Supprimer le groupe ?</div><div class="n-g-conf-act-t"><button type="button" class="n-btn-t gris" data-a="n-g-conf-non">Annuler</button><button type="button" class="n-btn-t rouge fort" data-a="n-g-supprimer-oui" data-v="${g.id}">Supprimer</button></div>`
      : `${teintesHtml(g, true)}<div class="n-sep"></div>
        <button type="button" class="n-item" role="menuitem" data-a="n-g-renommer" data-v="${g.id}"><span>Renommer</span>${IC.renommer(18)}</button>
        <button type="button" class="n-item" role="menuitem" data-a="n-g-degrouper" data-v="${g.id}"><span>Dégrouper</span>${IC.degrouper(18)}</button>
        <div class="n-sep"></div>
        <button type="button" class="n-item rouge" role="menuitem" data-a="n-g-supprimer" data-v="${g.id}"><span>Supprimer le groupe</span>${IC.supprimerG(18)}</button>`;
    return `<button type="button" class="n-menu-fond flou" data-a="n-g-menu-fermer" aria-label="Fermer le menu"></button><div class="n-menu n-g-menu" role="menu" aria-label="Options du groupe" style="left:${gauche}px;top:${haut}px">${corps}</div>`;
  }
  function rendreCalqueTel() {
    const r = racineTel();
    if (S.vue !== "notes" || !telephone()) { r.innerHTML = ""; return; }
    r.innerHTML = pageNote() + (NOTES.ouverte ? "" : menuGroupeTel()) + feuilleTel();
    r.querySelectorAll("textarea").forEach(ajuster);
  }
  // La note ouverte redessinée à l'endroit où Greg l'avait laissée.
  function dessinerPage() {
    const d = $("#n-tel-calque .n-page-defile"), y = d ? d.scrollTop : 0;
    rendreCalqueTel();
    const e = $("#n-tel-calque .n-page-defile"); if (e) e.scrollTop = y;
  }
  function ouvrirTel(id) {
    const n = note(id);
    if (!n) return;
    if (NOTES.ed && NOTES.ed.id !== id) terminer(true);
    NOTES.deplie = false; NOTES.feuille = "";
    if (!n.supprimee_le) { commencer(id); NOTES.ed.lecture = !dicteeDe(NOTES.ed); }
    NOTES.ouverte = id;
    rendreCalqueTel();
    anim("#n-tel-calque .n-page", { x: ["100%", "0%"] }, { duration: 0.42, ease: [0.32, 0.72, 0, 1] });
  }

  /* Le dessin */
  window.vueNotes = () => { charger(!!NOTES.erreur); if (!telephone()) assurerChoix(); return telephone() ? pageTel() : pageBureau(); };
  // Le nom d'un groupe en cours d'écriture ne se redessine pas : ce qui arrive attend.
  const nomEnCours = () => !!(NOTES.nomEdit && document.activeElement && document.activeElement.id === "n-g-nom");
  const remplacer = (el, html) => { if (!el) return; const t = document.createElement("div"); t.innerHTML = html; el.replaceWith(t.firstElementChild); };
  function redessiner() {
    rendreNav();
    if (S.vue !== "notes") return;
    if (telephone()) return redessinerTel();
    if (!$("#n-boite")) return;
    const sf = $("#n-sous-fiche"); if (sf && NOTES.cible) sf.innerHTML = sousFiltre();
    assurerChoix();
    if (nomEnCours()) NOTES.attente = true; else { $("#n-nav").innerHTML = navHtml(); NOTES.attente = false; }
    $("#n-liste-tete").innerHTML = teteListe();
    $("#n-liste").innerHTML = lignesHtml();
    $("#n-selbar").innerHTML = selbarHtml();
    dessinerNote();
    majCalque();
    focusNom();
  }
  // La colonne de la note : redessinée quand la note change ; pendant l'écriture, seuls ses à-côtés suivent.
  function dessinerNote(force) {
    const z = $("#n-note");
    if (!z) return;
    const ed = NOTES.ed, id = NOTES.choix || "", a = document.activeElement, dedans = !!(a && z.contains(a) && a.matches("input, textarea"));
    if (!force && ed && ed.id === id && (dedans || (z.dataset.pour === id && (!ed.lecture || dicteeDe(ed))))) {
      z.dataset.pour = id; majOutils(); majOrig(); majPuces(); majConflit();
      return;
    }
    rafraichirEd();
    const d = $("#n-note-defile"), y = d && z.dataset.pour === id ? d.scrollTop : 0;
    z.dataset.pour = id; z.innerHTML = noteHtml();
    const e = $("#n-note-defile"); if (e && y) e.scrollTop = y;
    z.querySelectorAll("textarea").forEach(ajuster);
  }
  function redessinerTel() {
    const t = $(".n-tel");
    if (t) {
      const sf = $("#n-sous-fiche"); if (sf && NOTES.cible) sf.innerHTML = sousFiltre();
      if (nomEnCours()) NOTES.attente = true;
      else if (document.activeElement && document.activeElement.id === "n-q") { $("#n-sections").innerHTML = NOTES.ecran === "dossiers" ? corpsDossiers() : lignesHtml(); if (NOTES.ecran === "liste") remplacer($(".n-tel .n-bas"), basTel()); }
      else {
        const p = $("#plan"), y = p ? p.scrollTop : 0;
        remplacer(t, pageTel());
        if (p) p.scrollTop = y;
        const h = $(".n-tel .n-haut"); if (h && p) h.classList.toggle("defile", p.scrollTop > 36);
        NOTES.attente = false;
      }
    }
    // La note ouverte ne bouge pas pendant l'écriture : ses à-côtés suivent, les feuilles aussi.
    const ed = NOTES.ed, n = NOTES.ouverte && note(NOTES.ouverte), a = document.activeElement;
    if (!NOTES.ouverte || !n) rendreCalqueTel();
    else if (n.supprimee_le || (ed && ed.id === NOTES.ouverte && ed.lecture && !dicteeDe(ed) && !(a && a.closest && a.closest(".n-page")))) { rafraichirEd(); dessinerPage(); }
    else {
      majOrig(); majPuces(); majConflit();
      const r = racineTel(), f = feuilleTel(), ancienne = r.querySelector(".n-feuille");
      r.querySelectorAll(".n-voile, .n-feuille").forEach((x) => x.remove());
      if (f) { r.insertAdjacentHTML("beforeend", f); if (ancienne) r.querySelector(".n-feuille").style.animation = "none"; }
    }
    focusNom();
  }
  // Le nom d'un groupe qui vient de naître (ou qu'on renomme) : le champ prend la main, le texte choisi.
  function focusNom() {
    const e = NOTES.nomEdit, i = document.getElementById("n-g-nom");
    if (!e || !i || !e.choisir) return;
    e.choisir = false;
    i.focus({ preventScroll: true }); i.select();
    i.scrollIntoView({ block: "nearest" });
  }
  // La note en écriture : sa ligne dans la liste, ses puces, sa barre suivent le texte, sans redessiner l'éditeur.
  function majLigne(id) {
    const n = note(id), r = n && document.querySelector(`#n-liste [data-carte="${CSS.escape(id)}"], #n-sections [data-carte="${CSS.escape(id)}"]`);
    if (r) remplacer(r, ligneL(n));
  }
  function majPuces() {
    const ed = NOTES.ed, n = ed && note(ed.id);
    if (!n) return;
    document.querySelectorAll(telephone() ? "#n-tel-calque .n-puces-place" : "#n-note .n-puces-place").forEach((p) => { p.innerHTML = pucesHtml(n); });
  }
  function majOrig() {
    const id = telephone() ? NOTES.ouverte : NOTES.choix, n = id && note(id);
    if (!n) return;
    document.querySelectorAll(telephone() ? "#n-tel-calque .n-orig-place" : "#n-note .n-orig-place").forEach((p) => { p.innerHTML = origHtml(n); });
    document.querySelectorAll(telephone() ? "#n-tel-calque .n-long" : "#n-note .n-long").forEach((p) => { p.textContent = quandLong(ts(n.modifie_le)); });
  }
  function majOutils() {
    const n = NOTES.choix && note(NOTES.choix), b = $("#n-note .n-barre-n");
    if (n && b && !n.supprimee_le) remplacer(b, barreNote(n));
  }
  function majConflit() {
    const ed = NOTES.ed;
    if (ed) document.querySelectorAll(telephone() ? "#n-tel-calque .n-conflit-place" : "#n-note .n-conflit-place").forEach((p) => { p.innerHTML = conflitHtml(ed); });
  }
  function majCalque() {
    if (telephone()) { const m = $("#n-mentions"); if (m) m.innerHTML = barreMentions(); return; }
    const c = $("#n-calque"); if (!c) return;
    c.innerHTML = calqueHtml(); placerCalque();
  }
  // La position du curseur dans le texte, pour poser la liste des noms juste dessous.
  function caretXY(t) {
    const s = getComputedStyle(t), m = document.createElement("div"), k = document.createElement("span");
    ["fontFamily", "fontSize", "fontWeight", "lineHeight", "letterSpacing", "wordSpacing", "paddingTop", "paddingLeft", "paddingRight", "boxSizing"].forEach((p) => { m.style[p] = s[p]; });
    Object.assign(m.style, { position: "fixed", left: "0", top: "0", visibility: "hidden", whiteSpace: "pre-wrap", overflowWrap: "anywhere", width: t.offsetWidth + "px" });
    m.textContent = t.value.slice(0, t.selectionStart); k.textContent = "​"; m.append(k); document.body.append(m);
    const r = t.getBoundingClientRect(), kr = k.getBoundingClientRect();
    m.remove();
    return { x: r.left + kr.left, y: r.top + kr.bottom - t.scrollTop };
  }
  // Un menu se pose sous le bouton qui l'ouvre, aligné à sa droite ; celui d'un groupe sous ses options ; la liste des
  // noms sous le curseur. Il reste dans la boîte des trois colonnes.
  function placerCalque() {
    const boite = $("#n-boite"), pop = $("#n-calque .n-pop");
    if (!boite || !pop) return;
    const rb = boite.getBoundingClientRect();
    pop.style.maxHeight = Math.max(160, rb.height - 16) + "px";
    const w = pop.offsetWidth, h = pop.offsetHeight;
    let x, y;
    if (pop.dataset.groupePour) {
      const b = $(`#n-nav [data-a="n-g-menu"][data-v="${CSS.escape(pop.dataset.groupePour)}"]`);
      if (!b) return;
      const r = b.getBoundingClientRect();
      x = r.left - rb.left; y = r.bottom - rb.top + 6;
      if (y + h > rb.height - 8) y = r.top - rb.top - 6 - h;
    } else if (pop.dataset.pour === "mention") {
      const t = document.getElementById("n-texte");
      if (!t) return;
      const p = caretXY(t);
      x = p.x - rb.left - 10; y = p.y - rb.top + 6;
    } else {
      const b = $(`#n-note [data-a="n-panneau"][data-v="${pop.dataset.pour}"]`);
      if (!b) return;
      const r = b.getBoundingClientRect();
      x = r.right - rb.left - w; y = r.bottom - rb.top + 6;
    }
    pop.style.left = Math.max(8, Math.min(x, rb.width - w - 8)) + "px";
    pop.style.top = Math.max(8, Math.min(y, rb.height - h - 8)) + "px";
  }
  addEventListener("resize", () => { if (S.vue === "notes" && !telephone()) placerCalque(); });
  // Passé sous 1 099 px, l'écran montre la liste du dossier ouvert au bureau.
  matchMedia("(max-width:1099px)").addEventListener("change", () => { if (S.vue === "notes") { terminer(true); Object.assign(NOTES, { ouverte: null, feuille: "", choix: null, menuG: null, nomEdit: null, panneau: "", mention: null }); if (telephone()) NOTES.ecran = "liste"; rendreGarder(); } });

  // Le menu de gauche : le nombre de notes, et le point d'un rappel échu.
  window.navNotes = (cur) => `<button type="button" class="nav-groupe" data-a="aller" data-v="notes"${cur}><span class="barre-active"></span>Notes${NOTES.charge ? `<sup class="num">${NOTES.liste.filter((n) => !horsNotes(n)).length}</sup>` : ""}${NOTES.liste.some(rappelDu) ? '<span class="n-point" role="img" aria-label="Rappel en cours"></span>' : ""}</button>`;
  window.nombreNotes = () => (NOTES.charge ? NOTES.liste.filter((n) => !horsNotes(n)).length : "");
  let dusAvant = "";
  setInterval(() => { const d = NOTES.liste.filter(rappelDu).map((n) => n.id).join(); if (d !== dusAvant) { dusAvant = d; if (S.pret) { if (S.vue === "notes") redessiner(); else rendreNav(); } } }, 15000);

  // Appelé par rendre() (menus.js) : la classe de la vue, et la sortie de l'écran Notes.
  window.apresRendreNotes = () => {
    const ici = S.vue === "notes", tel = telephone();
    $("#vue").classList.toggle("vue-notes", ici);
    document.querySelector(".app").classList.toggle("notes-tel", ici && tel);
    if (!ici) {
      if (NOTES.ed) terminer(true);
      Object.assign(NOTES, { choix: null, panneau: "", ouverte: null, feuille: "", retour: null, cible: null, depuisFiche: null, sel: false, choisies: [], menuG: null, nomEdit: null, confVider: false, modifG: false, mention: null, ecran: "dossiers" });
      const r = document.getElementById("n-tel-calque"); if (r) r.innerHTML = "";
      cacherToastN();
      return;
    }
    if (tel) { rendreCalqueTel(); suivreDefilement(); } else placerCalque();
    focusNom();
    if (NOTES.ed && !tel && !NOTES.ed.lecture) focusEditeur();
  };
  const allerAvantNotes = A.aller;
  A.aller = (v) => { if (v === "notes" && S.vue !== "notes") NOTES.precedente = S.vue === "fiche" ? "portefeuille" : S.vue; allerAvantNotes(v); };
  // Le retour arrière de l'iPhone (app/historique.js) : il ferme la note, puis ramène de la liste aux dossiers.
  window.notesArriere = () => {
    if (S.vue !== "notes" || !telephone()) return false;
    if (document.querySelector("#n-tel-calque .n-page")) { A["n-fermer"](); return true; }
    if (NOTES.ecran === "liste" && !NOTES.retour) { A["n-dossiers"](); return true; }
    return false;
  };

  /* L'éditeur : le focus, les mentions, les cases. */
  function focusEditeur(champ) {
    const ed = NOTES.ed; if (!ed) return;
    const el = document.getElementById((champ || ed.champ) === "titre" ? "n-titre" : "n-texte") || document.getElementById("n-titre");
    if (!el || document.activeElement === el) return;
    el.focus({ preventScroll: true });
    if (el.tagName === "TEXTAREA" && ed.pos == null) { const p = el.value.length; el.setSelectionRange(p, p); }
    else if (el.tagName === "TEXTAREA" && ed.pos != null) { el.setSelectionRange(ed.pos, ed.pos); ed.pos = null; }
  }
  // Passer de la lecture à l'écriture : le curseur au bout de la ligne touchée (au bout du texte sinon).
  function editer(e) {
    const ed = NOTES.ed; if (!ed) return;
    const l = e && e.target && e.target.closest && e.target.closest("[data-i]");
    ed.pos = l ? ed.corps.split("\n").slice(0, +l.dataset.i + 1).join("\n").length : ed.corps.length;
    ed.lecture = false; ed.champ = "texte";
    if (telephone()) dessinerPage(); else dessinerNote(true);
    focusEditeur("texte");
  }
  function suggestions(max) {
    const m = NOTES.mention; if (!m) return [];
    const q = sansAccent(m.q);
    return repertoire().filter((r) => sansAccent(r.nom).includes(q)).slice(0, max);
  }
  function verifierMention(t) {
    const ed = NOTES.ed; if (!ed || t.id !== "n-texte") return;
    const pos = t.selectionStart, m = t.value.slice(0, pos).match(/(^|\s)@([^\s@]{0,30})$/);
    const avant = JSON.stringify(NOTES.mention);
    NOTES.mention = m ? { debut: pos - m[2].length - 1, fin: pos, q: m[2], actif: NOTES.mention && NOTES.mention.q === m[2] ? NOTES.mention.actif : 0 } : null;
    if (JSON.stringify(NOTES.mention) !== avant) { majCalque(); if (!telephone()) majOutils(); }
  }
  function insererMention(i) {
    const ed = NOTES.ed, m = NOTES.mention, r = suggestions(telephone() ? 8 : 6)[i], t = document.getElementById("n-texte");
    if (!ed || !m || !r || !t) return;
    const aff = "@" + r.nom, avant = t.value.slice(0, m.debut) + aff + " ";
    t.value = avant + t.value.slice(m.fin);
    ed.corps = t.value;
    if (!ed.jetons.some((j) => j.aff === aff && j.genre === r.genre && j.cible === r.cible)) ed.jetons.push({ aff, marqueur: `@[${r.genre}:${r.cible}]`, genre: r.genre, cible: r.cible });
    NOTES.mention = null;
    t.focus(); t.setSelectionRange(avant.length, avant.length); ajuster(t);
    majCalque(); if (!telephone()) majOutils(); majPuces(); majLigne(ed.id); planifier(ed);
  }
  function ajouterCase(id) {
    if (!NOTES.ed || NOTES.ed.id !== id) { if (!note(id)) return; if (telephone()) ouvrirTel(id); else { ouvrirNote(id); redessiner(); } }
    const ed = NOTES.ed;
    if (!ed) return;
    if (ed.lecture) { ed.lecture = false; ed.pos = ed.corps.length; if (telephone()) dessinerPage(); else dessinerNote(true); focusEditeur("texte"); }
    const t = document.getElementById("n-texte");
    if (!t) return;
    // La note rouverte pendant que sa dictée se termine : la case va au bout de la note, dans le texte d'après la
    // dictée, que la mise au propre et la pose gardent.
    if (dicteeDe(ed)) {
      const dicte = joindreD(moteur.texteNet(), moteur.texteGris(), moteur.provisoire()), tout = DI.avant + regionD(dicte) + DI.apres;
      DI.apres += !tout.trim() || /\n$/.test(tout) ? "[] " : "\n[] ";
      // Après un échec, rien ne part au serveur avant le choix de Greg : la case attend avec le texte dicté.
      if (moteur.etat === "echec") ed.corps = DI.avant + regionD(moteur.texteNet()) + DI.apres; else sauverDictee();
      t.value = ed.corps; dessinerDictee();
      return;
    }
    const pos = t.selectionStart ?? t.value.length, debut = t.value.lastIndexOf("\n", pos - 1) + 1;
    const ajout = t.value.slice(debut, pos).trim() || debut === pos && !t.value.slice(debut).trim() ? "[] " : "\n[] ";
    const ici = t.value.slice(debut).match(CASE) ? null : (t.value.slice(debut, pos).trim() ? null : debut);
    if (ici != null) { t.value = t.value.slice(0, ici) + "[] " + t.value.slice(ici); t.setSelectionRange(pos + 3, pos + 3); }
    else { t.value = t.value.slice(0, pos) + ajout + t.value.slice(pos); t.setSelectionRange(pos + ajout.length, pos + ajout.length); }
    ed.corps = t.value; t.focus(); ajuster(t); majLigne(ed.id); planifier(ed);
  }

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "n-g-nom") { if (NOTES.nomEdit) NOTES.nomEdit.val = t.value; return; }
    if (t.id === "n-q") {
      NOTES.q = t.value;
      if (telephone()) { const s = $("#n-sections"); if (s) s.innerHTML = NOTES.ecran === "dossiers" ? corpsDossiers() : lignesHtml(); if (NOTES.ecran === "liste") remplacer($(".n-tel .n-bas"), basTel()); return; }
      redessiner();
      return;
    }
    const ed = NOTES.ed;
    if (!ed || (t.id !== "n-texte" && t.id !== "n-titre")) return;
    if (t.id === "n-titre") ed.titre = t.value; else { ed.corps = t.value; verifierMention(t); }
    majPuces(); majLigne(ed.id); planifier(ed);
  });
  document.addEventListener("keyup", (e) => { if (e.target.id === "n-texte" && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) verifierMention(e.target); });
  document.addEventListener("click", (e) => { if (e.target.id === "n-texte") verifierMention(e.target); });
  document.addEventListener("keydown", (e) => {
    if (S.vue !== "notes") return;
    const t = e.target, ed = NOTES.ed;
    if (t.id === "n-g-nom") {
      if (e.key === "Enter") { e.preventDefault(); validerNom(); }
      else if (e.key === "Escape") { e.preventDefault(); NOTES.nomEdit = null; apres(); }
      return;
    }
    if (e.key === "Escape" && NOTES.menuG) { e.preventDefault(); NOTES.menuG = null; if (telephone()) rendreCalqueTel(); else { $("#n-nav").innerHTML = navHtml(); majCalque(); } return; }
    if (ed && NOTES.mention && t.id === "n-texte") {
      const s = suggestions(telephone() ? 8 : 6);
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && s.length) { e.preventDefault(); NOTES.mention.actif = (NOTES.mention.actif + (e.key === "ArrowDown" ? 1 : s.length - 1)) % s.length; majCalque(); return; }
      if ((e.key === "Enter" || e.key === "Tab") && s.length) { e.preventDefault(); insererMention(NOTES.mention.actif || 0); return; }
      if (e.key === "Escape") { e.preventDefault(); NOTES.mention = null; majCalque(); if (!telephone()) majOutils(); return; }
    }
    if (e.key === "Escape" && (NOTES.panneau || NOTES.feuille)) { e.preventDefault(); NOTES.panneau = ""; NOTES.feuille = ""; if (telephone()) rendreCalqueTel(); else { majOutils(); majCalque(); } return; }
    if (e.key === "Escape" && NOTES.sel) { e.preventDefault(); NOTES.sel = false; NOTES.choisies = []; apres(); return; }
    if (e.key === "Escape" && NOTES.confVider) { e.preventDefault(); NOTES.confVider = false; redessiner(); return; }
    if (ed && t.id === "n-titre" && e.key === "Enter") {
      e.preventDefault();
      const x = document.getElementById("n-texte");
      if (x) { x.focus(); x.setSelectionRange(0, 0); } else { ed.lecture = false; ed.pos = 0; if (telephone()) dessinerPage(); else dessinerNote(true); focusEditeur("texte"); }
      return;
    }
    // Entrée sur une ligne à case continue la liste ; sur une case vide, elle la termine.
    if (ed && t.id === "n-texte" && e.key === "Enter" && !e.shiftKey) {
      const v = t.value, pos = t.selectionStart, debut = v.lastIndexOf("\n", pos - 1) + 1, ligne = v.slice(debut, pos), m = ligne.match(CASE);
      if (!m) return;
      e.preventDefault();
      if (!ligne.slice(m[0].length).trim()) { t.value = v.slice(0, debut) + v.slice(pos); t.setSelectionRange(debut, debut); }
      else { t.value = v.slice(0, pos) + "\n[] " + v.slice(pos); t.setSelectionRange(pos + 4, pos + 4); }
      ed.corps = t.value; ajuster(t); majLigne(ed.id); planifier(ed); return;
    }
    // Au bureau, Échap quitte l'écriture : la note se relit, ses cases se cochent.
    if (e.key === "Escape" && ed && !telephone() && (t.id === "n-texte" || t.id === "n-titre")) { e.preventDefault(); t.blur(); }
  });
  // Choisir un nom dans la liste, toucher un outil de la note, un de ses menus ou le toast (« Annuler ») garde le
  // curseur dans le texte.
  document.addEventListener("mousedown", (e) => { if (e.target.closest(".n-sugg, .n-sugg-t, .n-acc, .n-barre-n button, #n-calque .n-pop, #n-toast")) e.preventDefault(); });
  // Au bureau, le texte quitté pour autre chose que la note elle-même se relit : ses cases redeviennent cliquables.
  document.addEventListener("focusout", (e) => {
    if (e.target.id !== "n-texte" || telephone()) return;
    const ed = NOTES.ed;
    if (!ed || ed.lecture) return;
    setTimeout(() => {
      const a = document.activeElement, z = $("#n-note");
      if (NOTES.ed !== ed || ed.lecture || DI.ed === ed || dicteeDe(ed) || NOTES.mention || !z || (a && z.contains(a))) return;
      // Le texte quitté part tout de suite, sans attendre l’envoi prévu.
      ed.lecture = true;
      envoyer(ed);
      dessinerNote(true);
    }, 0);
  });
  // La note ouverte de l'iPhone : « OK » quand le clavier est là, les options sinon.
  document.addEventListener("focusin", (e) => { const p = e.target.closest && e.target.closest(".n-page"); if (p && e.target.matches("input, textarea")) { p.classList.add("clavier"); if (NOTES.ed) NOTES.ed.champ = e.target.id === "n-titre" ? "titre" : "texte"; const t = document.getElementById("n-texte"); if (t) t.placeholder = e.target.id === "n-titre" ? "Écrire ici" : AIDE; } });
  document.addEventListener("focusout", (e) => { if (e.target.id === "n-texte" && NOTES.ed && !e.target.readOnly) NOTES.ed.curseur = e.target.selectionStart; });
  document.addEventListener("focusout", (e) => { const p = e.target.closest && e.target.closest(".n-page"); if (p) setTimeout(() => { if (!p.contains(document.activeElement)) p.classList.remove("clavier"); }, 0); });
  // Le clavier de l'iPhone : la barre d'outils de la note reste au-dessus.
  if (window.visualViewport) {
    const suivre = () => document.documentElement.style.setProperty("--n-clavier", Math.max(0, innerHeight - visualViewport.height - visualViewport.offsetTop) + "px");
    visualViewport.addEventListener("resize", suivre); visualViewport.addEventListener("scroll", suivre);
  }
  // Le petit titre de l'iPhone paraît quand le grand titre passe sous la barre.
  function suivreDefilement() { const p = $("#plan"); if (!p || p.dataset.nSuivi) return; p.dataset.nSuivi = "1"; p.addEventListener("scroll", () => { const h = document.querySelector(".n-tel .n-haut"); if (h) h.classList.toggle("defile", p.scrollTop > 36); }, { passive: true }); }

  /* Le toast des notes : un message, et « Annuler » quand le geste se défait. */
  let minuteurN, annulerN = null;
  // duree : 8 s pour les gestes des groupes (contrat de l'étape des groupes), 6 s pour les autres gestes annulables.
  // libelle : le bouton du toast, « Annuler » par défaut (« Reprendre » pour la dictée).
  function toastN(texte, annuler, duree, libelle, classe) {
    let e = document.getElementById("n-toast");
    if (!e) { e = document.createElement("div"); e.id = "n-toast"; e.setAttribute("role", "status"); document.body.append(e); }
    e.className = "n-toast" + (classe ? " " + classe : "");
    const nouveau = e.hidden !== false;
    annulerN = annuler || null;
    e.innerHTML = `<span>${esc(texte)}</span>${annuler ? `<button type="button" data-a="n-toast-annuler">${esc(libelle || "Annuler")}</button>` : ""}`;
    e.hidden = false;
    if (nouveau) anim(e, { opacity: [0, 1], y: [8, 0] }, { duration: 0.3, ease: [0.2, 0.8, 0.2, 1] });
    clearTimeout(minuteurN);
    minuteurN = setTimeout(cacherToastN, duree || (annuler ? 6000 : 3000));
  }
  function cacherToastN() { const e = document.getElementById("n-toast"); if (e) e.hidden = true; annulerN = null; }

  /* La dictée en direct (étape 6, toile « Notes, la dictée », décisions 46 à 53) : le micro dans la barre de la note, à
     côté des autres outils, et « Dicter » dans le menu Plus. Le moteur (app/dictee.js) ouvre le micro et les sessions ;
     ici, le texte dicté s'écrit en direct à l'endroit du curseur. Pendant la dictée, le champ de la note cède la place
     à une vue de même allure, où le texte encore provisoire (ou pas encore remis au propre) est en gris ; le champ
     garde le texte d'avant, plus les morceaux déjà remis au propre, et seuls ceux-là partent au serveur. Le texte
     dicté brut n'est enregistré que sur un choix de Greg (« Garder tel quel », ou « Annuler » après la mise au propre),
     ou quand la note se ferme sur un échec de la mise au propre : personne ne peut plus choisir, il est gardé tel quel
     (fermerDictee, majDictee). Tant que la dictée écoute, met au propre ou attend un choix, la note reste ouverte : un
     geste ailleurs arrête l'écoute, sans rien faire d'autre. Fermée quand même (la fenêtre qui change de taille), elle
     se rouvre avec sa dictée tant que celle-ci n'est pas finie (repriseDictee). */
  const DT = window.Dictee ? Dictee.TEXTES : {};
  const DI = { ed: null, avant: "", apres: "", sepA: "", sepB: "", bloque: false, vu: "repos", tic: null, toast: null, toastEd: null, libre: false, suivi: "" };
  const moteur = window.Dictee && window.WebSocket ? Dictee.creer({
    ouvrir: () => API.dictee(),
    propre: (texte) => API.dicteePropre(texte).then((r) => r.texte),
    WebSocket: window.WebSocket,
    capteur: Dictee.capteurNavigateur,
    surChange: () => majDictee(),
    surMorceau: () => sauverDictee(),
  }) : null;
  const joindreD = (...p) => p.map((x) => String(x || "").trim()).filter(Boolean).join(" ");
  const regionD = (t, a = DI.sepA, b = DI.sepB) => (t ? a + t + b : "");
  // La dictée de cette écriture : en cours, en mise au propre, ou en attente du choix de Greg.
  const dicteeDe = (ed) => !!(moteur && ed && DI.ed === ed && moteur.occupe);
  const dicteeVisible = (ed) => dicteeDe(ed) && moteur.etat !== "ouverture";
  // L'écriture d'une note dont la dictée n'est pas finie, pour la rouvrir telle quelle (une note neuve rouverte est une
  // autre note neuve).
  function repriseDictee(id) { return moteur && moteur.occupe && DI.ed && id !== "neuve" && DI.ed.id === id ? DI.ed : null; }
  // Une dictée qui se termine dans une autre note (fermée) : le micro et « Dicter » de celle-ci attendent, grisés.
  const dicteeAilleurs = () => !!(moteur && moteur.occupe && !(DI.ed && NOTES.ed === DI.ed));

  function microHtml(id, tel) {
    if (!moteur) return "";
    // Une dictée qui se termine dans une autre note (fermée) : le micro de celle-ci attend, grisé.
    const e = !moteur.occupe ? "repos" : DI.ed && NOTES.ed === DI.ed ? moteur.etat : "ailleurs";
    const c = tel ? "n-acc n-micro" : "n-ic n-micro", t = tel ? 22 : 17;
    if (e === "ouverture") return `<button type="button" class="${c}" data-dictee-micro aria-label="${DT.dicter}" aria-busy="true" disabled>${IC.roue(tel ? 20 : 16)}</button>`;
    if (e === "ecoute") return `<button type="button" class="${tel ? "n-acc-on" : "n-micro-on"} n-micro" data-dictee-micro data-a="n-dicter-stop" aria-label="${DT.arreter}"${tel ? "" : ` title="${DT.arreter}"`}>${IC.stop(tel ? 16 : 14)}<span class="num">${moteur.minuteur()}</span></button>`;
    if (e === "propre" || e === "echec" || e === "ailleurs") return `<button type="button" class="${c} attend" data-dictee-micro aria-label="${DT.dicter}" disabled>${IC.micro(t)}</button>`;
    if (DI.bloque) return `<button type="button" class="${c} bloque" data-dictee-micro data-a="n-dicter" data-v="${id}" aria-label="${DT.bloque}"${tel ? "" : ` title="${DT.bloque}"`}>${IC.microBarre(t)}</button>`;
    return `<button type="button" class="${c}" data-dictee-micro data-a="n-dicter" data-v="${id}" aria-label="${DT.dicter}"${tel ? "" : ` title="${DT.dicter}"`}>${IC.micro(t)}</button>`;
  }
  // Le champ pendant la dictée : en lecture seule (le clavier de l'iPhone se ferme), caché dès que le texte arrive.
  const dicteeEditeur = (ed) => (dicteeDe(ed) ? ` readonly${dicteeVisible(ed) ? " hidden" : ""}` : "");
  // La vue du texte dicté : pendant l'écoute, le texte figé en noir et le provisoire en gris ; à la mise au propre et
  // en cas d'échec, ce qui n'est pas encore propre en gris.
  function dicteeVue(ed, tel) {
    if (!dicteeVisible(ed)) return "";
    const ecoute = moteur.etat === "ecoute", net = moteur.texteNet(), gris = moteur.texteGris(), prov = moteur.provisoire();
    const noir = ecoute ? joindreD(net, gris) : net, pale = ecoute ? prov : joindreD(gris, prov), tout = joindreD(noir, pale);
    return `<div class="${tel ? "n-page-texte" : "n-texte-champ"} n-dictee-vue" id="n-dictee-vue">${esc(DI.avant)}${tout ? esc(DI.sepA) : ""}${esc(noir)}${noir && pale ? " " : ""}${pale ? `<span class="n-prov">${esc(pale)}</span>` : ""}<span class="n-fin-d"></span>${tout ? esc(DI.sepB) : ""}${esc(DI.apres)}</div>`;
  }
  const puceD = (texte, rouge, roue) => `<span class="n-puce-d${rouge ? " rouge" : ""}">${roue ? IC.roue(12) : ""}${texte}</span>`;
  const choixD = () => `<div class="n-choix-d" role="group" aria-label="${DT.nonEnregistree}"><button type="button" class="n-choix fort" data-a="n-dictee-reessayer">${DT.reessayer}</button><button type="button" class="n-choix" data-a="n-dictee-garder">${DT.garder}</button><button type="button" class="n-choix" data-a="n-dictee-supprimer">${DT.supprimer}</button></div>`;
  // Sous le texte : au bureau, la puce de l'état et le choix ; sur l'iPhone, le choix seul (la puce est au-dessus).
  function dicteePlace(ed, tel) {
    if (!dicteeVisible(ed)) return "";
    if (moteur.etat === "propre") return tel ? "" : puceD(DT.miseAuPropre, false, true);
    if (moteur.etat === "echec") return (tel ? "" : puceD(DT.nonEnregistree, true)) + choixD();
    return "";
  }
  const dicteeHaut = (ed) => (dicteeVisible(ed) && moteur.etat === "propre" ? puceD(DT.miseAuPropre, false, true) : "");
  const dicteePuce = (ed) => (dicteeVisible(ed) && moteur.etat === "echec" ? puceD(DT.nonEnregistree, true) : "");

  // L'écran suit le moteur sans redessiner la note : le micro, la vue, les puces, le choix.
  function dessinerDictee() {
    const ed = DI.ed, tel = telephone();
    if (!ed || NOTES.ed !== ed) return;
    document.querySelectorAll("[data-dictee-micro]").forEach((b) => { b.outerHTML = microHtml(ed.id, tel); });
    const t = document.getElementById("n-texte");
    if (t && dicteeDe(ed)) {
      t.readOnly = true;
      if (dicteeVisible(ed)) {
        t.hidden = true;
        const v = document.getElementById("n-dictee-vue"), html = dicteeVue(ed, tel);
        if (v) v.outerHTML = html; else t.insertAdjacentHTML("beforebegin", html);
      }
    }
    document.querySelectorAll(".n-dictee-place").forEach((p) => { p.innerHTML = dicteePlace(ed, tel); });
    document.querySelectorAll(".n-dictee-haut").forEach((p) => { p.innerHTML = dicteeHaut(ed); });
    document.querySelectorAll(".n-dictee-puce").forEach((p) => { p.innerHTML = dicteePuce(ed); });
    suivreFinDictee(ed, tel);
    clearInterval(DI.tic);
    if (moteur.etat === "ecoute") DI.tic = setInterval(() => { document.querySelectorAll("[data-dictee-micro] .num").forEach((s) => { s.textContent = moteur.minuteur(); }); }, 250);
  }
  // La fin du texte dicté (le gris compris), puis la puce et le choix, restent à l'écran : la vue avance juste de ce
  // qui dépasse. Au bureau, la colonne de la note défile, sauf si Greg l'a fait défiler lui-même pendant cette dictée
  // (le choix qui suit un échec arrive quand même à l'écran, une fois) ; sur l'iPhone, la page défile, au-dessus de la
  // barre des outils, qui monte avec le clavier (--n-clavier).
  function suivreFinDictee(ed, tel) {
    const e = moteur.etat, arrivee = e === "echec" && DI.suivi !== "echec";
    DI.suivi = e;
    if (!dicteeVisible(ed) || (!tel && DI.libre && !arrivee)) return;
    const place = [...document.querySelectorAll(".n-dictee-place")].find((p) => p.firstElementChild);
    const cible = place || document.querySelector("#n-dictee-vue .n-fin-d");
    if (!cible) return;
    const bas = cible.getBoundingClientRect().bottom, d = cible.closest(tel ? ".n-page-defile" : ".n-note-defile");
    if (!d) return;
    const clavier = tel ? parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--n-clavier")) || 0 : 0;
    const lim = Math.min(d.getBoundingClientRect().bottom, innerHeight - clavier) - (tel ? 16 : 24);
    if (bas > lim) d.scrollTop += Math.ceil(bas - lim);
  }
  // Greg fait défiler la note pendant la dictée : elle ne suit plus le texte dicté (suivreFinDictee).
  document.addEventListener("wheel", (e) => { if (filetD() && e.target.closest && e.target.closest("#n-note-defile")) DI.libre = true; }, { passive: true });
  // Le champ reprend la main : le texte de l'écriture, le curseur après le texte dicté.
  function rendreChamp(ed, curseur) {
    const v = document.getElementById("n-dictee-vue"); if (v) v.remove();
    const t = NOTES.ed === ed && document.getElementById("n-texte");
    clearInterval(DI.tic);
    if (t) {
      t.readOnly = false; t.hidden = false; t.value = ed.corps; ajuster(t);
      if (curseur != null && !telephone()) { t.focus({ preventScroll: true }); t.setSelectionRange(curseur, curseur); }
    }
    if (curseur != null) ed.curseur = curseur;
    // Une note fermée pendant la dictée : l'écran montre déjà une autre note, il n'a rien à reprendre.
    if (NOTES.ed !== ed) return;
    document.querySelectorAll(".n-dictee-place, .n-dictee-haut, .n-dictee-puce").forEach((p) => { p.innerHTML = ""; });
    document.querySelectorAll("[data-dictee-micro]").forEach((b) => { b.outerHTML = microHtml(ed.id, telephone()); });
  }
  // Un morceau remis au propre pendant la dictée part au serveur avec le texte d'avant.
  function sauverDictee() {
    const ed = DI.ed; if (!ed) return;
    ed.corps = DI.avant + regionD(moteur.texteNet()) + DI.apres;
    planifier(ed);
  }
  // Le micro de la note ouverte, quand la dictée se termine ailleurs (dessinerDictee ne suit que la note de la dictée).
  function majMicros() {
    if (DI.ed && NOTES.ed === DI.ed) return;
    const tel = telephone();
    document.querySelectorAll("[data-dictee-micro]").forEach((b) => { b.outerHTML = microHtml(NOTES.ed ? NOTES.ed.id : NOTES.choix, tel); });
    document.querySelectorAll('.n-ligne-m[data-a="n-dicter"], .n-item[data-a="n-dicter"]').forEach((b) => { b.disabled = dicteeAilleurs(); });
  }
  function majDictee() {
    suivreDictee();
    majMicros();
  }
  function suivreDictee() {
    const e = moteur.etat, avant = DI.vu, ed = DI.ed;
    DI.vu = e;
    if (!ed) return;
    if (e === "ecoute") DI.bloque = false;
    // La note est fermée et la mise au propre a échoué : personne ne peut choisir, le texte dicté est gardé tel quel.
    if (e === "echec" && NOTES.ed !== ed) { moteur.garder(); return; }
    if (e === "pose") return poserDictee();
    if (e === "repos" && avant !== "repos") {
      const erreur = moteur.erreur;
      ed.corps = DI.avant + regionD(moteur.texteNet()) + DI.apres;
      DI.ed = null;
      if (erreur === "refuse") DI.bloque = true;
      rendreChamp(ed, null);
      if (erreur) toastN(erreur === "refuse" ? (telephone() ? DT.refuseIphone : DT.refuseBureau) : erreur === "trop" ? DT.trop : DT.panne);
      return;
    }
    dessinerDictee();
  }
  // Le texte posé : il remplace la vue dans le champ et part au serveur. Après un arrêt, « Annuler » remet le texte
  // dicté tel quel pendant 8 s ; après une coupure ou la page quittée, « Reprendre » relance la dictée à la suite.
  function poserDictee() {
    const ed = DI.ed, raison = moteur.raison, final = moteur.texteFinal(), brut = moteur.texteBrut();
    const g = { ed, avant: DI.avant, apres: DI.apres, sepA: DI.sepA, sepB: DI.sepB, final, brut };
    const fin = DI.avant.length + regionD(final).length - (final ? DI.sepB.length : 0);
    ed.corps = DI.avant + regionD(final) + DI.apres;
    moteur.oublier(); DI.vu = "repos"; DI.ed = null;
    rendreChamp(ed, fin);
    // La note fermée entre-temps : son envoi est le dernier (celui de sa fermeture), elle retourne à la corbeille si
    // elle y a été mise pendant la mise au propre (plan, section 5).
    envoyer(ed, NOTES.ed !== ed);
    // La note fermée entre-temps : le texte part, sans toast (ni « Annuler » ni « Reprendre » n'auraient de note).
    if (NOTES.ed !== ed) return;
    DI.toastEd = ed;
    if (raison === "stop") toastN(DT.pose, (DI.toast = () => annulerDictee(g)), 8000, "", "n-toast-d");
    else if (raison === "coupee" || raison === "arriere-plan") {
      const montrer = () => { if (NOTES.ed === ed) toastN(raison === "coupee" ? DT.coupee : DT.arrierePlan, (DI.toast = () => reprendreDictee(ed, fin)), 8000, DT.reprendre, "n-toast-d"); };
      if (document.visibilityState === "hidden") document.addEventListener("visibilitychange", function une() { if (document.visibilityState !== "visible") return; document.removeEventListener("visibilitychange", une); montrer(); });
      else montrer();
    }
  }
  // « Annuler » : le texte dicté tel quel à la place du texte remis au propre, là où il a été posé, s'il y est encore,
  // et seulement dans l'écriture encore ouverte.
  function annulerDictee(g) {
    const ed = g.ed;
    if (NOTES.ed !== ed || !g.final) return;
    const k = g.avant.length + g.sepA.length;
    if (ed.corps.slice(k, k + g.final.length) !== g.final) return;
    ed.corps = ed.corps.slice(0, k) + g.brut + ed.corps.slice(k + g.final.length);
    const t = NOTES.ed === ed && document.getElementById("n-texte");
    if (t) { t.value = ed.corps; ajuster(t); }
    envoyer(ed);
  }
  function reprendreDictee(ed, curseur) {
    if (NOTES.ed !== ed) return;
    ed.curseur = curseur; ed.suite = true;
    lancerDictee(ed.id);
  }
  function lancerDictee(id) {
    if (!moteur || moteur.occupe) return;
    if (telephone()) {
      const ed = NOTES.ed;
      if (!ed || !NOTES.ouverte) return;
      if (ed.lecture) { ed.lecture = false; rendreCalqueTel(); }
    } else {
      if (!NOTES.ed || NOTES.ed.id !== id) { if (!note(id)) return; ouvrirNote(id); redessiner(); }
      if (NOTES.ed && NOTES.ed.lecture) { NOTES.ed.lecture = false; dessinerNote(true); }
    }
    const ed = NOTES.ed, t = document.getElementById("n-texte");
    if (!ed || !t) return;
    const v = t.value, pos = document.activeElement === t ? t.selectionStart : ed.curseur != null ? Math.min(ed.curseur, v.length) : v.length;
    DI.ed = ed; DI.avant = v.slice(0, pos); DI.apres = v.slice(pos); DI.libre = false; DI.suivi = "";
    // À la fin du texte, la dictée commence une ligne (toile, « Écoute ») ; au milieu, ou à la reprise, un espace.
    DI.sepA = DI.avant && !/\s$/.test(DI.avant) ? (DI.apres || ed.suite ? " " : "\n") : "";
    ed.suite = false;
    DI.sepB = DI.apres && !/^[\s,.;:!?)»]/.test(DI.apres) ? " " : "";
    ed.corps = v;
    NOTES.mention = null;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    t.readOnly = true;
    // Le toast d'une dictée précédente (« Annuler », « Reprendre ») s'en va : il viserait un texte qui va bouger.
    if (DI.toast && annulerN === DI.toast) cacherToastN();
    DI.toast = null;
    moteur.demarrer();
  }

  // Un geste ailleurs pendant la dictée : l'écoute s'arrête, la note reste ouverte. Les gestes de la dictée, et ceux
  // de la note elle-même, passent.
  const gesteDictee = (b) => /^n-dict/.test(b.dataset.a) || (["n-choisir", "n-ouvrir"].includes(b.dataset.a) && DI.ed && b.dataset.v === DI.ed.id)
    || (b.dataset.a === "n-ajouter-case" && DI.ed && (b.dataset.v === DI.ed.id || (b.dataset.v === "neuve" && NOTES.ed === DI.ed)));
  // Le filet ne tient que la note de la dictée, et seulement tant qu'elle est ouverte.
  const filetD = () => !!(moteur && moteur.occupe && DI.ed && DI.ed === NOTES.ed);
  for (const type of ["click", "dblclick"]) document.addEventListener(type, (e) => {
    if (!filetD()) return;
    const b = e.target.closest && e.target.closest("[data-a]");
    if (type === "click" && (!b || gesteDictee(b))) return;
    if (type === "dblclick" && e.target.closest && e.target.closest(".n-dictee-vue, .n-texte-champ")) return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (moteur.etat === "ecoute" || moteur.etat === "ouverture") moteur.arreter();
  }, true);
  document.addEventListener("keydown", (e) => {
    if (!filetD() || e.key !== "Escape") return;
    e.preventDefault(); e.stopImmediatePropagation();
    if (moteur.etat === "ecoute" || moteur.etat === "ouverture") moteur.arreter();
  }, true);
  // La note fermée pendant la dictée (la fenêtre qui passe sous 1 099 px, une autre vue) : rien ne reste orphelin.
  // Pendant l'écoute, la dictée s'arrête (micro et session fermés) et le texte dicté est gardé, comme une coupure ; en
  // échec, il est gardé tel quel ; pendant la mise au propre, elle finit et se pose dans la note fermée.
  function fermerDictee(ed) {
    if (!moteur || DI.ed !== ed || !moteur.occupe) return;
    if (moteur.etat === "ecoute" || moteur.etat === "ouverture") moteur.couper("fermee");
    else if (moteur.etat === "echec") moteur.garder();
  }
  // L'iPhone qui quitte la gestion coupe le micro : la dictée s'arrête et le texte dicté est gardé.
  const quitter = () => { if (moteur && telephone() && (moteur.etat === "ecoute" || moteur.etat === "ouverture")) moteur.couper("arriere-plan"); };
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "hidden") quitter(); });
  addEventListener("pagehide", quitter);
  addEventListener("offline", () => { if (moteur && moteur.etat === "ecoute") moteur.couper("coupee"); });
  // Un micro déjà refusé se montre barré dès l'ouverture de la note.
  if (navigator.permissions && navigator.permissions.query) navigator.permissions.query({ name: "microphone" }).then((p) => { const suivre = () => { DI.bloque = p.state === "denied"; }; suivre(); p.onchange = suivre; }).catch(() => {});

  Object.assign(A, {
    "n-dicter": (v) => {
      if (NOTES.feuille) { NOTES.feuille = ""; rendreCalqueTel(); }
      if (NOTES.panneau === "plus" && NOTES.ed) A["n-panneau"]("plus"); else if (NOTES.panneau) { NOTES.panneau = ""; majCalque(); }
      lancerDictee(v === "neuve" && NOTES.ed ? NOTES.ed.id : v);
    },
    "n-dicter-stop": () => { if (moteur) moteur.arreter(); },
    "n-dictee-reessayer": () => { if (moteur) moteur.reessayer(); },
    "n-dictee-garder": () => { if (moteur) moteur.garder(); },
    "n-dictee-supprimer": () => { if (moteur) moteur.supprimer(); },
  });


  /* Les gestes sur les groupes : chacun montre le toast avec « Annuler » (8 s) ; seul le dernier s'annule. */
  const apres = () => { redessiner(); if (telephone()) rendreCalqueTel(); };
  const gesteG = (travail) => travail().catch((e) => toast(e.message)).finally(apres);
  const nomPropose = (id) => (decouper(note(id) || { texte: "" }).titre || "").slice(0, 80) || "Nouveau groupe";
  // Le groupe né s'ouvre dans la liste et son nom se propose à l'écriture : au bureau dans la colonne de gauche, sur
  // l'iPhone à la place du titre de la liste (une note ouverte par-dessus le laisse tel quel).
  async function creerGroupe(ids, cible) {
    const nom = nomPropose(cible), r = await GR.creer({ notes: ids, nom });
    integrerTout(r);
    const g = r.groupe;
    if (!g) return;
    if (telephone()) NOTES.ecran = "liste";
    if (!(telephone() && NOTES.ouverte)) {
      // Au bureau, la note ouverte hors du groupe se ferme : la liste du groupe ouvre sa première note.
      if (!telephone() && NOTES.choix && !ids.includes(NOTES.choix)) { terminer(true); NOTES.choix = null; }
      NOTES.dossier = g.id;
    }
    if (!(telephone() && NOTES.ouverte)) NOTES.nomEdit = { id: g.id, val: nom, choisir: true };
    toastN("Groupe créé", () => gesteG(async () => { if (NOTES.nomEdit && NOTES.nomEdit.id === g.id) NOTES.nomEdit = null; integrerTout(await GR.defaire(g.id)); NOTES.groupes = NOTES.groupes.filter((x) => x.id !== g.id); }), 8000);
  }
  // Annuler une entrée ou une sortie : la note revient où elle était ; un groupe qu'elle avait vidé revit.
  async function remettre(id, gid) {
    if (!gid || groupe(gid)) return integrerTout(await GR.ranger(id, gid));
    integrerTout(await GR.creer({ id: gid, notes: [id] }));
  }
  async function entrer(id, gid) {
    id = await existante(id);
    const g = groupe(gid), n = id && note(id);
    if (!g || !n || n.groupe === gid) return;
    const avant = groupeDe(n) ? n.groupe : null;
    integrerTout(await GR.ranger(id, gid));
    toastN("Ajoutée à " + nomGroupe(g), () => gesteG(() => remettre(id, avant)), 8000);
  }
  async function sortir(id) {
    const g = groupeDe(note(id));
    if (!g) return;
    integrerTout(await GR.ranger(id, null));
    toastN("Retirée de " + nomGroupe(g), () => gesteG(() => remettre(id, g.id)), 8000);
  }
  async function degrouper(gid) {
    // « Annuler » ne renvoie que les notes hors corbeille : une note à la corbeille ferait tout refuser (409).
    const ids = membres(gid).map((n) => n.id);
    integrerTout(await GR.defaire(gid));
    NOTES.groupes = NOTES.groupes.filter((x) => x.id !== gid);
    toastN("Groupe défait", () => gesteG(async () => integrerTout(await GR.creer({ id: gid, notes: ids }))), 8000);
  }
  // Les notes liées à un client sortent seulement de l'espace Notes (gestion/notes-d1.mjs, jeterGroupe) ; « Annuler »
  // remet chacune comme avant.
  async function supprimerGroupe(gid) {
    const ids = membres(gid).filter((n) => !horsNotes(n)).map((n) => n.id);
    integrerTout(await GR.corbeille(gid));
    if (ids.includes(NOTES.choix)) { if (NOTES.ed && NOTES.ed.id === NOTES.choix) NOTES.ed = null; NOTES.choix = null; }
    const restent = ids.filter((id) => { const n = note(id); return n && !n.supprimee_le; }).length;
    const remettreN = async (id) => { const n = note(id); integrerTout(n && !n.supprimee_le ? await API.sortirDeNotes(id, false) : await API.restaurerNote(id)); };
    toastN(restent ? `Groupe supprimé. ${restent > 1 ? restent + " notes restent dans leur fiche" : "Une note reste dans sa fiche"}.` : "Groupe supprimé",
      () => gesteG(async () => { for (const id of ids) await remettreN(id); }), 8000);
  }
  // Une erreur au milieu : celles déjà jetées gardent leur « Annuler », puis l'erreur s'affiche.
  // Une note liée à un client sort seulement de l'espace Notes, comme par son menu ; venue de sa fiche, elle suit la
  // règle de la fiche.
  async function jeterChoisies(ids) {
    const faits = [];
    try {
      for (const id of ids) {
        const avant = note(id), mode = avant ? effacement(avant) : "corbeille";
        if (NOTES.ed && NOTES.ed.id === id) { const ed = NOTES.ed; NOTES.ed = null; await envoyer(ed); }
        if (mode === "retirer") { integrer(noteDe(await API.sortirDeNotes(id, true))); faits.push({ id, mode }); continue; }
        if (mode === "fiche") { const r = await API.quitterFiche(id, NOTES.retour.cible); integrer(noteDe(r)); faits.push({ id, mode: r.quitte ? "quitte" : "corbeille", client: NOTES.retour.cible }); continue; }
        const n = noteDe(await API.mettreNoteCorbeille(id)); if (n) integrer(n); faits.push({ id, mode });
      }
    } finally {
      const k = faits.length, jetees = faits.filter((f) => f.mode === "corbeille").length;
      const texte = jetees === k ? (k > 1 ? k + " notes mises à la corbeille" : "Note mise à la corbeille")
        : !jetees ? (k > 1 ? k + " notes retirées, elles restent dans leur fiche" : "Note retirée, elle reste dans sa fiche")
          : `${k} notes : ${jetees} à la corbeille, ${k - jetees} ${k - jetees > 1 ? "restent dans leur fiche" : "reste dans sa fiche"}`;
      const defaire = (f) => (f.mode === "retirer" ? API.sortirDeNotes(f.id, false) : f.mode === "quitte" ? API.revenirFiche(f.id, f.client) : API.restaurerNote(f.id));
      if (k) toastN(texte, () => gesteG(async () => { for (const f of faits) integrerTout(await defaire(f)); }), 8000);
    }
  }
  // Le nom : Entrée ou un clic ailleurs le garde, Échap laisse le nom d'avant ; un nom vidé ne remplace rien.
  function validerNom() {
    const e = NOTES.nomEdit;
    if (!e) return;
    NOTES.nomEdit = null;
    const g = groupe(e.id), nom = e.val.trim().slice(0, 80);
    if (g && nom && nom !== g.nom) changerGroupe(g.id, { nom }); else apres();
  }
  // Un champ quitté pendant un clic se valide après ce clic : le redessin ne le mange pas.
  let pointeurBas = false, nomAValider = false;
  document.addEventListener("pointerdown", () => { pointeurBas = true; }, true);
  document.addEventListener("pointerup", () => { pointeurBas = false; if (nomAValider) { nomAValider = false; setTimeout(validerNom, 0); } }, true);
  document.addEventListener("focusout", (e) => { if (e.target.id !== "n-g-nom" || !NOTES.nomEdit) return; if (pointeurBas) nomAValider = true; else setTimeout(() => { if (!nomEnCours()) validerNom(); }, 0); });
  // Un geste qui ne demande pas d'attendre le serveur : l'écran change tout de suite, le serveur suit.
  function changerGroupe(gid, champs) {
    const g = groupe(gid);
    if (!g) return;
    // Sur une erreur, l'écran revient à l'état d'avant, sauf pour un champ qu'une relecture a changé entre-temps.
    const avant = Object.fromEntries(Object.keys(champs).map((k) => [k, g[k]]));
    Object.assign(g, champs);
    apres();
    return GR.modifier(gid, champs).then((r) => { if (r && r.groupe) integrerGroupe(r.groupe); }).catch((e) => {
      const ici = groupe(gid);
      if (ici) for (const k in avant) if (ici[k] === champs[k]) ici[k] = avant[k];
      apres();
      toast(e.message);
    });
  }
  // Le menu d'un groupe ouvert ou fermé : la colonne de gauche montre lequel, le menu se pose sous ses options.
  function majMenuG() {
    if (telephone()) return rendreCalqueTel();
    const nav = $("#n-nav");
    if (nav && !nomEnCours()) nav.innerHTML = navHtml();
    majCalque();
  }
  // Un clic hors du menu d'un groupe le ferme.
  document.addEventListener("click", (e) => {
    if (!NOTES.menuG || e.target.closest(".n-g-pop, .n-g-menu, [data-a='n-g-menu'], [data-a='n-g-menu-fermer']")) return;
    NOTES.menuG = null;
    majMenuG();
  });
  // Un clic hors d'un menu de la note le ferme (le rappel, le calendrier, Plus d'options, Déplacer vers un groupe).
  document.addEventListener("click", (e) => {
    if (telephone() || !NOTES.panneau || e.target.closest("#n-calque .n-pop, .n-barre-n [data-a='n-panneau'], [data-a='n-panneau-aller']")) return;
    NOTES.panneau = "";
    majOutils(); majCalque();
  });

  /* L'aller-retour avec une fiche (étape 2, maquette « Aller-retour entre la fiche et l'espace Notes ») : une carte du
     panneau ouvre sa note, « Voir les … notes » ouvre l'espace filtré sur la fiche ; « ← Nom » y ramène, au même endroit. */
  window.notesDepuisFiche = (fiche, id, n) => {
    terminer(true);
    const plan = $("#plan");
    NOTES.retour = { ...fiche, y: plan ? plan.scrollTop : 0 };
    NOTES.cible = id ? null : { genre: fiche.genre, cible: fiche.cible, nom: fiche.nom };
    NOTES.depuisFiche = id || null;
    Object.assign(NOTES, { q: "", dossier: "tout", ecran: "liste", choix: null, panneau: "", ouverte: null, feuille: "", sel: false, choisies: [], confVider: false, deplie: false });
    if (n) integrer(n);
    if (id && !telephone() && note(id)) ouvrirNote(id);
    A.aller("notes");
    if (!id) return;
    if (telephone()) { ouvrirTel(id); return; }
    // Au bureau : la note s'ouvre à droite, sa ligne s'allume dans la liste.
    const c = document.querySelector(`#n-liste [data-carte="${CSS.escape(id)}"]`);
    if (!c) return;
    c.scrollIntoView({ block: "nearest" });
    c.classList.add("n-accueil");
    c.addEventListener("animationend", () => c.classList.remove("n-accueil"), { once: true });
  };
  // « Rappel » dans le menu d'une carte de la fiche : la note s'ouvre comme d'un clic, son rappel ouvert.
  window.rappelDepuisFiche = (fiche, id, n) => {
    notesDepuisFiche(fiche, id, n);
    if (!note(id)) return;
    if (telephone()) { NOTES.feuille = "rappel"; rendreCalqueTel(); } else { NOTES.panneau = "rappel"; majOutils(); majCalque(); }
  };
  function retourFiche() {
    const r = NOTES.retour;
    if (!r) return;
    terminer(true);
    NOTES.ouverte = null; NOTES.feuille = "";
    if (r.genre === "bien" && bienDe(r.cible)) A.ouvrir(r.cible);
    else if (r.genre === "client" && RECHERCHES.some((x) => x.id === r.cible)) { S.ouverte = r.cible; A.aller("recherches"); }
    else A.aller("portefeuille");
    const plan = $("#plan"); if (plan) plan.scrollTop = r.y || 0;
  }

  /* Les gestes */
  function cocher(id) {
    if (id === "neuve") return;
    NOTES.choisies = NOTES.choisies.includes(id) ? NOTES.choisies.filter((x) => x !== id) : [...NOTES.choisies, id];
    redessiner();
  }
  const ouvrirFiche = (v) => {
    const [genre, cible] = v.split("|");
    terminer(true);
    NOTES.ouverte = null; NOTES.feuille = ""; NOTES.panneau = "";
    if (genre === "bien" && bienDe(cible)) return A.ouvrir(cible);
    if (genre === "client" && RECHERCHES.some((r) => r.id === cible)) { S.ouverte = cible; return A.aller("recherches"); }
  };
  // « Nouvelle note » : en tête de la liste, ouverte à droite (au bureau) ou par-dessus (sur l'iPhone), le titre prêt.
  function nouvelle() {
    if (NOTES.dossier === "corb") NOTES.dossier = "tout";
    NOTES.sel = false; NOTES.choisies = []; NOTES.confVider = false; NOTES.menuG = null; NOTES.deplie = false;
    commencer("neuve", "titre");
    if (telephone()) { NOTES.ecran = "liste"; NOTES.ouverte = "neuve"; NOTES.ed.lecture = false; redessiner(); rendreCalqueTel(); anim("#n-tel-calque .n-page", { x: ["100%", "0%"] }, { duration: 0.42, ease: [0.32, 0.72, 0, 1] }); setTimeout(() => focusEditeur("titre"), 30); return; }
    redessiner(); focusEditeur("titre");
  }
  // L'identifiant de la note que montrent les menus : l'ouverte sur l'iPhone, la choisie au bureau.
  const ici = () => (telephone() ? NOTES.ouverte : NOTES.choix);
  const majMenus = () => { if (telephone()) rendreCalqueTel(); else { majOutils(); majCalque(); } };
  const fermerPageSi = (id) => { if (telephone() && NOTES.ouverte === id) { NOTES.ouverte = null; NOTES.feuille = ""; } };
  Object.assign(A, {
    "n-nouvelle": () => nouvelle(),
    // Les dossiers : au bureau, la liste change et sa première note s'ouvre ; sur l'iPhone, la liste du dossier s'ouvre.
    "n-dossier": (v) => {
      if (NOTES.nomEdit) validerNom();
      Object.assign(NOTES, { sel: false, choisies: [], confVider: false, menuG: null, panneau: "", mention: null });
      if (telephone()) { NOTES.dossier = v; NOTES.ecran = "liste"; NOTES.q = ""; redessiner(); const p = $("#plan"); if (p) p.scrollTop = 0; return; }
      if (NOTES.dossier !== v) { terminer(true); NOTES.choix = null; }
      NOTES.dossier = v;
      redessiner();
      const l = $("#n-liste"); if (l) l.scrollTop = 0;
    },
    "n-dossiers": () => { Object.assign(NOTES, { ecran: "dossiers", dossier: "tout", sel: false, choisies: [], confVider: false, q: "" }); redessiner(); const p = $("#plan"); if (p) p.scrollTop = 0; },
    "n-modifier": () => { if (NOTES.nomEdit) validerNom(); NOTES.modifG = !NOTES.modifG; NOTES.menuG = null; redessiner(); rendreCalqueTel(); },
    // « Nouveau groupe » : Greg touche les notes à grouper, puis « Grouper » (un groupe naît avec au moins une note).
    "n-g-creer": () => {
      if (NOTES.nomEdit) validerNom();
      if (NOTES.dossier === "corb") { terminer(true); NOTES.choix = null; NOTES.dossier = "tout"; }
      Object.assign(NOTES, { sel: true, choisies: [], menuG: null, panneau: "", modifG: false, confVider: false });
      if (telephone()) NOTES.ecran = "liste";
      apres();
    },
    "n-choisir": (id) => {
      if (NOTES.sel) return cocher(id);
      const n = note(id);
      if (n && rappelEchu(n)) finirRappel(id);
      if (NOTES.choix === id && (!n || n.supprimee_le || (NOTES.ed && NOTES.ed.id === id))) return;
      ouvrirNote(id);
      redessiner();
    },
    // Un clic sur le texte lu l'ouvre à l'écriture, le curseur au bout de la ligne touchée. Un lien s'ouvre à côté.
    "n-editer": (v, el, e) => { if (e && e.target.closest && e.target.closest("a")) return; editer(e); },
    "n-orig": () => { NOTES.deplie = !NOTES.deplie; majOrig(); },
    "n-panneau": (v) => {
      if (v === "rappel" && NOTES.choix) { const n = note(NOTES.choix); if (n && rappelEchu(n) && NOTES.panneau !== "cal") return finirRappel(NOTES.choix); }
      const ouvert = v === "rappel" ? NOTES.panneau === "rappel" || NOTES.panneau === "cal" : NOTES.panneau === v || (v === "plus" && NOTES.panneau === "deplacer");
      NOTES.panneau = ouvert ? "" : v; NOTES.mention = null; NOTES.menuG = null;
      majOutils(); majCalque();
    },
    "n-panneau-aller": (v) => { if (v === "cal") ouvrirCal(NOTES.choix); NOTES.panneau = v; majOutils(); majCalque(); },
    "n-case": (v) => { const [id, i] = v.split("|"); basculerCase(id, +i); },
    "n-ajouter-case": (id) => ajouterCase(id === "neuve" && NOTES.ed ? NOTES.ed.id : id),
    "n-rappel": (id) => {
      const n = note(id);
      if (n && rappelEchu(n)) return finirRappel(id);
      if (telephone()) { NOTES.feuille = "rappel"; rendreCalqueTel(); return; }
      if (NOTES.choix !== id) { ouvrirNote(id); redessiner(); }
      NOTES.panneau = "rappel"; majOutils(); majCalque();
    },
    "n-rappel-choix": (i) => {
      const id = ici(), [, , calc] = choixRappel()[+i], t = calc();
      NOTES.panneau = ""; NOTES.feuille = "";
      geste(async () => { await regler(id, t); toastN("Rappel : " + libelleRappel(t).toLowerCase()); }).then(() => telephone() && rendreCalqueTel());
      majMenus();
    },
    "n-rappel-retirer": () => {
      const id = ici();
      NOTES.panneau = ""; NOTES.feuille = "";
      geste(() => retirerRappel(id)).then(() => telephone() && rendreCalqueTel());
      majMenus();
    },
    "n-cal": () => { ouvrirCal(ici()); if (telephone()) { NOTES.feuille = "cal"; rendreCalqueTel(); } else { NOTES.panneau = "cal"; majOutils(); majCalque(); } },
    "n-jour": (v, el) => { if (el.getAttribute("aria-disabled") === "true") return; const j = +v, d = new Date(j); Object.assign(NOTES.cal, { jour: j, mois: new Date(d.getFullYear(), d.getMonth(), 1).getTime() }); telephone() ? rendreCalqueTel() : majCalque(); },
    "n-mois": (v) => {
      const d = new Date(NOTES.cal.mois), t = new Date(d.getFullYear(), d.getMonth() + +v, 1).getTime(), now = new Date();
      if (t >= new Date(now.getFullYear(), now.getMonth(), 1).getTime()) NOTES.cal.mois = t;
      telephone() ? rendreCalqueTel() : majCalque();
    },
    "n-pas": (v) => { NOTES.cal.min = (NOTES.cal.min + 1440 + +v) % 1440; majCalque(); },
    "n-heure": (v) => { NOTES.cal.min = +v; telephone() ? rendreCalqueTel() : majCalque(); },
    "n-cal-ok": () => {
      const c = NOTES.cal, t = c && c.jour != null ? c.jour + c.min * 60000 : 0;
      if (!t || t <= Date.now()) return;
      const id = ici();
      NOTES.panneau = ""; NOTES.feuille = ""; NOTES.cal = null;
      geste(async () => { await regler(id, t); toastN("Rappel " + libelleRappel(t)); }).then(() => telephone() && rendreCalqueTel());
      majMenus();
    },
    "n-epingler": (id) => {
      NOTES.panneau = ""; NOTES.feuille = "";
      geste(async () => { id = await existante(id); if (!id) return; const n = note(id); await changer(id, { epinglee: !(n && n.epinglee_le) }); }).then(() => telephone() && rendreCalqueTel());
      majMenus();
    },
    // La copie s'ouvre aussitôt, en tête de la liste.
    "n-dupliquer": (id) => {
      NOTES.panneau = ""; NOTES.feuille = "";
      geste(async () => {
        id = await existante(id); if (!id) return;
        const c = await dupliquer(id);
        toastN("Note dupliquée");
        if (c && !telephone() && S.vue === "notes") ouvrirNote(c.id);
      }).then(() => telephone() && rendreCalqueTel());
      majMenus();
    },
    "n-supprimer": (id) => {
      if (telephone() && NOTES.ouverte) {
        const ed = NOTES.ed, n = ed && note(ed.id), mode = n && ed.id !== "neuve" ? effacement(n) : "corbeille";
        NOTES.ed = null; NOTES.ouverte = null; NOTES.feuille = ""; rendreCalqueTel();
        if (ed && ed.id !== "neuve") geste(async () => { await envoyer(ed); await (mode === "retirer" ? sortirLaNote(ed.id) : mode === "fiche" ? quitterLaFiche(ed.id) : jeter(ed.id)); });
        return;
      }
      NOTES.panneau = ""; majOutils(); majCalque();
      effacerSelon(id);
    },
    "n-retirer-notes": (id) => A["n-supprimer"](id),
    "n-vider": () => { NOTES.confVider = true; redessiner(); },
    "n-vider-non": () => { NOTES.confVider = false; redessiner(); },
    "n-vider-oui": () => {
      const ids = NOTES.corbeille.map((n) => n.id);
      NOTES.confVider = false;
      if (ids.includes(NOTES.choix)) NOTES.choix = null;
      fermerPageSi(NOTES.ouverte && ids.includes(NOTES.ouverte) ? NOTES.ouverte : null);
      geste(async () => { for (const id of ids) { await API.effacerNote(id); retirer(id); } }).then(() => telephone() && rendreCalqueTel());
    },
    // Remise depuis la corbeille de l'espace Notes : elle y revient, même sortie de Notes avant.
    "n-remettre": (id) => geste(async () => { let n = noteDe(await API.restaurerNote(id)); if (n && n.hors_notes_le) n = noteDe(await API.sortirDeNotes(id, false)) || n; integrer(n); fermerPageSi(id); toastN("Note remise"); }).then(() => telephone() && rendreCalqueTel()),
    "n-effacer": (id) => geste(async () => { await API.effacerNote(id); retirer(id); fermerPageSi(id); }).then(() => telephone() && rendreCalqueTel()),
    "n-mention": (i) => insererMention(+i),
    "n-fiche": (v) => ouvrirFiche(v),
    "n-retour-fiche": () => retourFiche(),
    "n-toast-annuler": () => { const f = annulerN; cacherToastN(); if (f) f(); },
    // L'iPhone
    "n-gestion": () => A.aller(NOTES.precedente && NOTES.precedente !== "notes" ? NOTES.precedente : "portefeuille"),
    "n-ouvrir": (id) => {
      if (NOTES.sel) return cocher(id);
      const n = note(id); if (!n) return;
      if (rappelEchu(n)) finirRappel(id);
      ouvrirTel(id);
    },
    "n-ok": () => { const a = document.activeElement; if (a && a.blur) a.blur(); const ed = NOTES.ed; if (ed) { envoyer(ed); ed.lecture = true; NOTES.mention = null; dessinerPage(); } },
    "n-fermer": () => {
      const page = $("#n-tel-calque .n-page");
      terminer(true); NOTES.ouverte = null; NOTES.feuille = "";
      // Venue d'une fiche : le retour y ramène (maquette « Aller-retour entre la fiche et l'espace Notes »).
      const fin = versFiche() ? () => { rendreCalqueTel(); retourFiche(); } : () => { rendreCalqueTel(); redessiner(); };
      const a = page && anim(page, { x: ["0%", "100%"] }, { duration: 0.32, ease: [0.4, 0, 1, 1] }, true);
      if (a && a.then) a.then(fin); else fin();
    },
    "n-menu": () => { NOTES.feuille = NOTES.feuille === "menu" ? "" : "menu"; rendreCalqueTel(); },
    "n-menu-fermer": () => { NOTES.feuille = ""; rendreCalqueTel(); },
    "n-feuille": (v) => { if (v === "rappel") { const id = NOTES.ouverte, n = note(id); if (n && rappelEchu(n)) { NOTES.feuille = ""; rendreCalqueTel(); return finirRappel(id); } } NOTES.feuille = v; rendreCalqueTel(); },
    "n-feuille-fermer": () => { NOTES.feuille = ""; rendreCalqueTel(); },
    // Les groupes
    "n-g-teinte": (v) => { const [gid, i] = v.split("|"); NOTES.menuG = null; changerGroupe(gid, { teinte: +i }); },
    "n-g-menu": (gid) => {
      if (NOTES.nomEdit) validerNom();
      NOTES.menuG = NOTES.menuG && NOTES.menuG.id === gid ? null : { id: gid, conf: false };
      NOTES.panneau = ""; NOTES.feuille = "";
      if (!telephone()) majOutils();
      majMenuG();
    },
    "n-g-menu-fermer": () => { NOTES.menuG = null; majMenuG(); },
    "n-g-renommer": (gid) => { const g = groupe(gid); if (!g) return; NOTES.menuG = null; NOTES.nomEdit = { id: gid, val: g.nom || "", choisir: true }; apres(); },
    "n-g-degrouper": (gid) => { NOTES.menuG = null; gesteG(() => degrouper(gid)); },
    "n-g-supprimer": (gid) => { NOTES.menuG = { id: gid, conf: true }; majMenuG(); },
    "n-g-conf-non": () => { NOTES.menuG = null; majMenuG(); },
    "n-g-supprimer-oui": (gid) => { NOTES.menuG = null; gesteG(() => supprimerGroupe(gid)); },
    "n-g-entrer": (v) => { const [id, gid] = v.split("|"); NOTES.panneau = ""; NOTES.feuille = ""; gesteG(() => entrer(id, gid)); },
    "n-g-nouveau": (id) => { NOTES.panneau = ""; NOTES.feuille = ""; gesteG(async () => { id = await existante(id); if (id) await creerGroupe([id], id); }); },
    "n-g-retirer": (id) => { NOTES.panneau = ""; NOTES.feuille = ""; gesteG(() => sortir(id)); },
    // La sélection multiple : « Sélectionner » en haut de la liste ; « Grouper » ou la corbeille en bas.
    "n-sel": () => {
      NOTES.sel = !NOTES.sel; NOTES.choisies = [];
      if (NOTES.sel) Object.assign(NOTES, { panneau: "", menuG: null, feuille: "", mention: null });
      apres();
    },
    "n-sel-tout": () => { const t = toutesTel(); NOTES.choisies = NOTES.choisies.length === t.length ? [] : t; redessiner(); },
    "n-sel-grouper": () => { const ids = [...NOTES.choisies]; if (!ids.length) return; NOTES.sel = false; NOTES.choisies = []; gesteG(() => creerGroupe(ids, ids[0])); },
    "n-sel-jeter": () => { const ids = [...NOTES.choisies]; if (!ids.length) return; NOTES.sel = false; NOTES.choisies = []; gesteG(() => jeterChoisies(ids)); },
    "n-arobase": () => {
      const ed = NOTES.ed; if (!ed || !ici()) return;
      if (ed.lecture) editer();
      const t = document.getElementById("n-texte"); if (!t) return;
      const pos = t.selectionStart ?? t.value.length, avant = t.value.slice(0, pos), espace = avant && !/\s$/.test(avant) ? " " : "";
      t.value = avant + espace + "@" + t.value.slice(pos);
      t.focus(); t.setSelectionRange(pos + espace.length + 1, pos + espace.length + 1);
      ed.corps = t.value; verifierMention(t); ajuster(t);
    },
  });

  /* Glisser une ligne de la liste (Julien, 15.12.2026), comme dans Notes et Mail : vers la gauche, le fond rouge, la
     note part à la corbeille (ou sort de Notes, ou de la fiche, comme le menu Plus) ; vers la droite, le fond bleu, elle
     s'épingle ou se désépingle ; dans la corbeille, vers la droite, elle revient. Le geste ne part qu'au bout (60 % de
     la ligne) ; avant, la ligne revient. Pas de boîte de confirmation : le toast garde son Annuler. Le menu Plus reste
     la voie du clavier. */
  const GL_BOUT = 0.6;
  function glActions(id, corb) {
    const n = note(id);
    if (!n) return {};
    if (corb) return { droite: { libelle: "Remettre", ic: IC.remettre(18), teinte: "bleu", faire: () => A["n-remettre"](id) } };
    const mode = effacement(n);
    return {
      gauche: { libelle: mode === "corbeille" ? "Corbeille" : "Retirer", ic: mode === "retirer" ? IC.sortir(18) : IC.corbeille(18), teinte: "rouge", part: true, faire: () => { NOTES.panneau = ""; NOTES.feuille = ""; effacerSelon(id); } },
      droite: { libelle: n.epinglee_le ? "Désépingler" : "Épingler", ic: svg(P_EPINGLE, 18, 2), teinte: "bleu", faire: () => A["n-epingler"](id) },
    };
  }
  function glPoser(g, dx, anime) {
    const w = g.b.offsetWidth, sens = dx < 0 ? "gauche" : "droite", act = g.actions[sens];
    // Sans action de ce côté, la ligne résiste : elle ne suit le doigt qu'à peine.
    const x = act ? dx : dx / 6;
    g.b.style.transition = anime ? "transform .22s cubic-bezier(.32,.72,0,1)" : "none";
    g.b.style.transform = x ? `translateX(${x}px)` : "";
    const f = g.fond;
    if (!act || !x) { f.className = "n-gl-fond"; f.innerHTML = ""; return; }
    const bout = Math.abs(dx) >= w * GL_BOUT;
    f.className = `n-gl-fond ${act.teinte} ${sens}${bout ? " bout" : ""}`;
    if (f.dataset.sens !== sens) { f.dataset.sens = sens; f.innerHTML = `<span class="n-gl-q">${act.ic}<span>${esc(act.libelle)}</span></span>`; }
  }
  function glFin(g, garder) {
    const fini = () => { g.fond.remove(); g.b.style.transition = ""; g.b.style.transform = ""; g.b.classList.remove("n-gl-en"); if (g.attente && !garder) redessiner(); };
    if (garder) return fini();
    glPoser(g, 0, true);
    setTimeout(fini, matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 230);
  }
  let glClic = 0;
  document.addEventListener("pointerdown", (e) => {
    const b = e.target.closest && e.target.closest(".n-ln");
    if ((gl && gl.parti) || !b || NOTES.sel || e.button > 0 || S.vue !== "notes") return;
    const id = b.dataset.v;
    if (!id || id === "neuve" || (DI.ed && DI.ed.id === id)) return;
    gl = { b, id, x: e.clientX, y: e.clientY, dx: 0, pid: e.pointerId, parti: false, corb: NOTES.dossier === "corb" };
  });
  document.addEventListener("pointermove", (e) => {
    const g = gl;
    if (!g || e.pointerId !== g.pid) return;
    const dx = e.clientX - g.x, dy = e.clientY - g.y;
    if (!g.parti) {
      if (Math.abs(dy) > 10 && Math.abs(dy) >= Math.abs(dx)) { gl = null; return; }
      if (Math.abs(dx) < 10 || Math.abs(dx) <= Math.abs(dy)) return;
      g.actions = glActions(g.id, g.corb);
      if (!g.actions.gauche && !g.actions.droite) { gl = null; return; }
      g.parti = true; g.x = e.clientX - Math.sign(dx) * 10;
      try { g.b.setPointerCapture(g.pid); } catch {}
      g.fond = document.createElement("div");
      g.fond.className = "n-gl-fond"; g.fond.setAttribute("aria-hidden", "true");
      g.fond.style.top = g.b.offsetTop + "px"; g.fond.style.height = g.b.offsetHeight + "px";
      g.fond.style.left = g.b.offsetLeft + "px"; g.fond.style.width = g.b.offsetWidth + "px";
      g.b.parentNode.insertBefore(g.fond, g.b);
      g.b.classList.add("n-gl-en");
    }
    e.preventDefault();
    g.dx = e.clientX - g.x;
    glPoser(g, g.dx, false);
  });
  const glLacher = (e, annule) => {
    const g = gl;
    if (!g || e.pointerId !== g.pid) return;
    gl = null;
    if (!g.parti) return;
    glClic = Date.now();
    const w = g.b.offsetWidth, sens = g.dx < 0 ? "gauche" : "droite", act = g.actions[sens];
    if (annule || !act || Math.abs(g.dx) < w * GL_BOUT) return glFin(g, false);
    // Au bout : la ligne qui part sort de la liste, l'autre revient en place ; puis le geste se fait.
    const doux = matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (act.part) { g.b.style.transition = doux ? "none" : "transform .2s ease-in"; g.b.style.transform = `translateX(${Math.sign(g.dx) * (w + 24)}px)`; }
    else glPoser(g, 0, !doux);
    // La ligne partie reste hors de la liste jusqu'au redessin du geste (geste() redessine toujours, même refusé).
    setTimeout(() => { if (act.part) g.fond.remove(); else glFin(g, true); act.faire(); }, doux ? 0 : 210);
  };
  document.addEventListener("pointerup", (e) => glLacher(e, false));
  document.addEventListener("pointercancel", (e) => glLacher(e, true));
  // Le clic qui suit un glisser n'ouvre pas la note.
  document.addEventListener("click", (e) => { if (Date.now() - glClic < 400 && e.target.closest && e.target.closest(".n-ln")) { e.stopPropagation(); e.preventDefault(); glClic = 0; } }, true);

  // Les outils que partage le panneau Notes des fiches (app/notes-fiches.js).
  window.OUTILS_NOTES = { clientsDe, nomsClients, decouper, lisible, nomDe, repertoire, versMarqueurs, tri, rappelDe, rappelDu, rappelEchu, libelleRappel, libelleNote, alixCree, integrer, noteDe, ts, deux, toastN, IC, svg, P_CLOCHE, P_EPINGLE, telephone, CASE };

  // Les notes se lisent dès l'arrivée : le menu montre leur nombre, et le point d'un rappel échu.
  charger();
})();
