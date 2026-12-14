// L'espace Notes (étape 1 du plan Notes, Alix et WhatsApp, 14.12.2026) : la liste des notes de Greg, leur écriture avec
// les mentions @ (un bien, un client), l'épingle, le rappel, la corbeille et la marque d'Alix. Deux écrans d'après les
// maquettes validées par Julien : « Notes, version bureau » (une toile pointillée, les notes en cartes) et « Notes,
// version iPhone » (deux colonnes, la note ouverte en plein écran). Le serveur : gestion/notes.mjs (contrat de l'étape 1).
//
// Le texte d'une note garde ses mentions en marqueurs, @[bien:<slug>] ou @[client:<id>] ; l'écran montre « @ » suivi du
// nom actuel, et remet les marqueurs à l'envoi. La première ligne du texte sert de titre. Tant que l'écran Notes est
// visible, il relit les changements chaque seconde (?depuis=<rev>) ; une note en cours d'écriture ne bouge pas.
//
// Les groupes (étape des groupes, planches « Bureau, à essayer » et « iPhone, à essayer » validées par Julien le
// 14.12.2026) : glisser une note sur une autre les groupe, sur un groupe l'y met, hors de son groupe l'en sort ; le menu
// de la note et la sélection multiple font de même sans glisser. Au bureau, le rangement reste automatique.
// Les routes : gestion/notes.mjs (contrat de l'étape des groupes).

(() => {
  const NOTES = {
    liste: [], corbeille: [], rev: 0, charge: false, enCharge: false, erreur: "",
    q: "", filtre: "",
    choix: null, ed: null, panneau: "", cal: null, mention: null,
    bac: false, confVider: false, plein: false, attente: false, ordre: [], cols: null,
    ouverte: null, feuille: "", ctx: null, precedente: "portefeuille",
    // Venue d'une fiche (étape 2) : retour, la fiche où revenir { genre, cible, nom, y } ; cible, le filtre sur elle.
    retour: null, cible: null,
    // Les groupes (étape des groupes, 14.12.2026) : les groupes actifs, la disposition du bureau, la sélection multiple,
    // le nom en cours d'écriture { id, val, choisir }, le menu d'un groupe { id, conf, r }.
    groupes: [], disposition: "pleine", sel: false, choisies: [], nomEdit: null, menuG: null, ordreG: [],
  };
  // Exposé sous un autre nom : NOTES est déjà pris par les notes des fiches (app/brouillons.js).
  window.ESPACE_NOTES = NOTES;

  /* Les outils */
  const telephone = () => matchMedia("(max-width:1099px)").matches;
  const deux = (v) => String(v).padStart(2, "0");
  const ts = (iso) => (iso ? Date.parse(iso) || 0 : 0);
  const quand = (t) => { const d = new Date(t); return `${deux(d.getDate())}.${deux(d.getMonth() + 1)}.${d.getFullYear()} à ${deux(d.getHours())}:${deux(d.getMinutes())}`; };
  const courtJour = (t) => { const d = new Date(t); return `${deux(d.getDate())}.${deux(d.getMonth() + 1)} à ${deux(d.getHours())}:${deux(d.getMinutes())}`; };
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
    disposition: (disposition) => appelG("PUT", "/reglages", { disposition }),
  };

  // Un seul rechargement à la fois, même forcé : celui qui est en cours sert à tous.
  function charger(force) {
    if (NOTES.enCharge || (NOTES.charge && !force)) return NOTES.enCharge || Promise.resolve();
    return (NOTES.enCharge = Promise.all([API.notes(), API.notesCorbeille()]).then(([a, b]) => {
      NOTES.liste = (a.notes || []).filter((n) => !n.supprimee_le);
      NOTES.corbeille = b.notes || [];
      NOTES.groupes = (a.groupes || []).filter((g) => !g.defait_le);
      if (a.disposition === "pleine" || a.disposition === "parmi") NOTES.disposition = a.disposition;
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
      if (nouvelles) redessiner();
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
      liens: id === "neuve" && NOTES.cible ? [{ genre: NOTES.cible.genre, cible: NOTES.cible.cible }] : null, cle: id === "neuve" ? "g" + (crypto.randomUUID ? crypto.randomUUID() : Date.now() + Math.random()) : "", brouillon: id === "neuve" ? n : null, champ: champ || "texte", lecture: false };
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
    integrer(noteDe(await API.creerNote({ texte: n.texte, cle: "g" + (crypto.randomUUID ? crypto.randomUUID() : Date.now()) })));
  }
  async function regler(id, t) {
    id = await existante(id);
    if (!id) return;
    integrer(noteDe(await API.rappelNote(id, isoMinute(t))));
  }
  async function retirerRappel(id) { integrer(noteDe(await API.retirerRappelNote(id))); }
  // Un rappel échu touché : il s'arrête (« Rappel terminé »).
  const finirRappel = (id) => geste(async () => { await retirerRappel(id); toastN("Rappel terminé"); });

  function basculerCase(id, i) {
    const n = note(id);
    if (!n || (NOTES.ed && NOTES.ed.id === id)) return;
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

  /* Ce qui est commun aux deux écrans : les filtres, la recherche, les puces, le corps d'une note. */
  const FILTRES = [["rappel", "Avec rappel"], ["bien", "Biens"], ["client", "Clients"]];
  // Liée à une fiche : un lien actif vers elle (comme ?bien= et ?client= du serveur), ou la note en cours d'écriture.
  const lieeA = (n, c) => (n.liens || []).some((l) => !l.detache_le && l.genre === c.genre && l.cible === c.cible) || !!(NOTES.ed && NOTES.ed.id === n.id);
  // Les notes que l'écran compte : celles de la fiche quand il est filtré sur elle, toutes sinon (sous-titre, puces, bas).
  const comptees = () => (NOTES.cible ? NOTES.liste.filter((x) => lieeA(x, NOTES.cible)) : NOTES.liste);
  const sousFiltre = () => { const n = comptees().length; return `Filtré sur ${esc(NOTES.cible.nom)}, ${n} ${n > 1 ? "notes" : "note"}`; };
  const dansFiltre = (n, f) => (f === "rappel" ? !!rappelDe(n) : liensDe(n).some((l) => l.genre === f));
  function visibles() {
    const q = sansAccent(NOTES.q.trim());
    return NOTES.liste.filter((n) => (!NOTES.cible || lieeA(n, NOTES.cible)) && (!NOTES.filtre || dansFiltre(n, NOTES.filtre))
      && (!q || sansAccent([lisible(n.texte, n), ...(n.ajouts || []).map((a) => a.texte), ...liensDe(n).map((l) => l.nom)].join(" ")).includes(q)));
  }
  // L'ordre : épinglées, puis la plus récemment modifiée. Pendant qu'une note est choisie ou s'écrit, rien ne change de
  // place ; une note arrivée se met en tête.
  function ordonner(liste) {
    const trie = [...liste].sort(tri);
    if (!(NOTES.ed || NOTES.choix) || !NOTES.ordre.length) { NOTES.ordre = trie.map((n) => n.id); return trie; }
    const pos = new Map(NOTES.ordre.map((id, i) => [id, i]));
    const r = [...trie.filter((n) => !pos.has(n.id)), ...trie.filter((n) => pos.has(n.id)).sort((a, b) => pos.get(a.id) - pos.get(b.id))];
    NOTES.ordre = r.map((n) => n.id);
    return r;
  }
  const liste = () => {
    const l = ordonner(visibles());
    if (NOTES.ed && NOTES.ed.id === "neuve") l.unshift(NOTES.ed.brouillon);
    return l;
  };
  // Les notes à l'écran, rangées comme sur les deux maquettes : les épinglées libres, puis les groupes qui ont une note
  // qui passe (le plus récemment changé d'abord), puis les autres notes. Recherche ou filtre : un groupe se montre
  // déplié, avec ses notes trouvées seules, et son nombre les compte.
  const filtreActif = () => !!(NOTES.q.trim() || NOTES.filtre || NOTES.cible);
  const recentG = (g, notes) => Math.max(ts(g.modifie_le), ...notes.map((n) => ts(n.modifie_le)));
  function repartition(tel) {
    const l = tel ? ordonner(visibles()) : liste(), filtre = filtreActif(), par = new Map(), libres = [];
    l.forEach((n) => { const g = groupeDe(n); if (!g) return libres.push(n); if (!par.has(g.id)) par.set(g.id, []); par.get(g.id).push(n); });
    let gs = NOTES.groupes.filter((g) => par.has(g.id)).sort((a, b) => recentG(b, par.get(b.id)) - recentG(a, par.get(a.id)));
    // Comme les notes : pendant qu'une note est choisie ou s'écrit, les groupes ne changent pas de place.
    if ((NOTES.ed || NOTES.choix) && NOTES.ordreG.length) {
      const pos = new Map(NOTES.ordreG.map((id, i) => [id, i]));
      gs = [...gs.filter((g) => !pos.has(g.id)), ...gs.filter((g) => pos.has(g.id)).sort((a, b) => pos.get(a.id) - pos.get(b.id))];
    }
    NOTES.ordreG = gs.map((g) => g.id);
    return { ep: libres.filter((n) => n.epinglee_le), autres: libres.filter((n) => !n.epinglee_le),
      groupes: gs.map((g) => ({ g, notes: par.get(g.id), plie: !!g.plie && !filtre, filtre })) };
  }
  const ligneHtml = (id, ligne, i, tel) => {
    const m = ligne.match(CASE);
    if (!m) return `<div class="n-ligne">${ligne ? avecLiens(ligne) : "&nbsp;"}</div>`;
    const coche = !!(m[1] && m[1].trim()), t = ligne.slice(m[0].length);
    return `<div class="n-ligne-case"><button type="button" class="n-case${coche ? " coche" : ""}" role="checkbox" aria-checked="${coche}" aria-label="${esc(t || " ")}" data-a="n-case" data-v="${id}|${i}">${IC.coche(tel ? 11 : 13)}</button><span class="n-l-case${coche ? " coche" : ""}">${avecLiens(t) || "&nbsp;"}</span></div>`;
  };
  const ajoutsHtml = (n) => (n.ajouts || []).map((a) => `<div class="n-ajout"><div class="n-ajout-tete">${IC.coche(12)}<span>Alix</span><span class="n-ajout-date">${courtJour(ts(a.cree_le))}</span></div>${String(a.texte || "").split("\n").map((l) => `<div class="n-ajout-l">${avecLiens(lisible(l, n)) || "&nbsp;"}</div>`).join("")}</div>`).join("");
  // La note à jour après un conflit (409) : sous l'éditeur, son texte et l'heure de sa modification.
  const conflitHtml = (ed) => (ed && ed.conflit ? `<div class="n-conflit" role="status"><div class="n-conflit-tete">${esc(quand(ts(ed.conflit.modifie_le)))}</div>${lisible(ed.conflit.texte, ed.conflit).split("\n").map((l) => `<div>${avecLiens(l) || "&nbsp;"}</div>`).join("")}</div>` : "");
  function pucesHtml(n, tel, grand) {
    const du = rappelDu(n), r = rappelDe(n), cls = "n-puce" + (grand ? " g" : "");
    const liens = liensDe(n).slice(0, tel && !grand ? 2 : 99);
    const marque = tel && !grand ? alixCree(n) || (n.ajouts || []).length : alixCree(n);
    const h = [
      r ? `<button type="button" class="${cls} n-p-rappel${du ? " du" : ""}" data-a="n-rappel" data-v="${n.id}">${IC.cloche(grand ? 13 : tel ? 11 : 13)}${esc(libelleNote(n))}</button>` : "",
      ...liens.map((l) => `<button type="button" class="${cls}" title="Ouvrir la fiche" data-a="n-fiche" data-v="${l.genre}|${esc(l.cible)}"><span class="n-puce-nom">${esc(l.nom)}</span></button>`),
      marque ? `<button type="button" class="${cls} n-p-alix"${alixCree(n) ? ` title="${esc(origineAlix(n))}"` : ""} data-a="n-alix" data-v="${n.id}">${IC.coche(grand ? 13 : tel ? 11 : 13)}Alix</button>` : "",
    ].join("");
    return h ? `<div class="n-puces">${h}</div>` : "";
  }

  /* L'écran du bureau : la toile pointillée, les notes en cartes. */
  const LARGEUR = 300, ECART = 24;
  function colonnes(l, largeur, min, ecart, estimer) {
    const nb = Math.max(1, Math.floor((largeur + ecart) / (min + ecart)));
    const cols = Array.from({ length: nb }, () => ({ h: 0, l: [] }));
    l.forEach((n) => { const c = cols.reduce((a, b) => (b.h < a.h ? b : a)); c.l.push(n); c.h += estimer(n); });
    return cols.map((c) => c.l);
  }
  const estimerBureau = (n) => { const d = decouper(n); return 80 + d.lignes.reduce((s, l) => s + 22 * Math.max(1, Math.ceil(l.length / 30)), 0) + (liensDe(n).length || rappelDe(n) || alixCree(n) ? 34 : 0) + (n.ajouts || []).length * 70; };

  function carteBureau(n) {
    const ed = NOTES.ed && NOTES.ed.id === n.id ? NOTES.ed : null, choisie = NOTES.choix === n.id, du = rappelDu(n), d = decouper(n);
    const corps = ed ? `${dicteeVue(ed, false)}<textarea class="n-texte-champ" id="n-texte" rows="2" aria-label="Contenu de la note" placeholder="${AIDE}"${dicteeEditeur(ed)}>${esc(ed.corps)}</textarea><div class="n-dictee-place">${dicteePlace(ed, false)}</div>`
      : `<div class="n-corps">${d.lignes.map((l, i) => ligneHtml(n.id, l, i + d.decal)).join("")}</div>`;
    const titre = ed ? `<input class="n-titre-champ" id="n-titre" aria-label="Titre de la note" placeholder="Sans titre" value="${esc(ed.titre)}" autocomplete="off"${ed.fiche ? " readonly" : ""}>`
      : `<div class="n-titre${d.titre ? "" : " vide"}">${esc(d.titre || "Sans titre")}</div>`;
    const barre = choisie && !NOTES.mention ? `<div class="n-outils" role="toolbar" aria-label="Outils de la note">
        <button type="button" class="n-ic" data-a="n-ajouter-case" data-v="${n.id}" aria-label="Ajouter une case à cocher" title="Case à cocher">${IC.cases()}</button>
        <button type="button" class="n-ic${NOTES.panneau === "rappel" || NOTES.panneau === "cal" ? " actif" : ""}" data-a="n-panneau" data-v="rappel" aria-label="Rappel" title="Rappel" aria-expanded="${NOTES.panneau === "rappel" || NOTES.panneau === "cal"}">${svg(P_CLOCHE, 17, 2)}</button>
        ${microHtml(n.id, false)}
        <span class="n-sep-v"></span>
        <button type="button" class="n-ic${NOTES.panneau === "plus" || NOTES.panneau === "deplacer" ? " actif" : ""}" data-a="n-panneau" data-v="plus" aria-label="Plus d’options" title="Plus" aria-expanded="${NOTES.panneau === "plus" || NOTES.panneau === "deplacer"}">${IC.plusRond}</button></div>` : "";
    const coche = NOTES.sel ? `<span class="n-coche${NOTES.choisies.includes(n.id) ? " oui" : ""}" aria-hidden="true">${svg(P_COCHE, 13, 3.2)}</span>` : "";
    return `<div class="n-carte${choisie ? " choisie" : ""}${ed ? " edition" : ""}${du ? " sonne" : ""}${NOTES.sel ? " sel" : ""}" data-a="n-choisir" data-v="${n.id}" data-carte="${n.id}" tabindex="0" aria-label="${esc(titreDe(n))}"${NOTES.sel ? ` aria-pressed="${NOTES.choisies.includes(n.id)}"` : ""}>
      ${barre}${coche}
      <div class="n-tete">${titre}${n.epinglee_le ? `<span class="n-epingle" role="img" aria-label="Épinglée">${IC.epingle}</span>` : ""}</div>
      ${corps}${ajoutsHtml(n)}${conflitHtml(ed)}
      <div class="n-puces-place">${pucesHtml(n, false)}</div>
      <div class="n-date">${esc(quand(ts(n.modifie_le)))}</div></div>`;
  }
  // Une grille de cartes en colonnes. Pendant qu'une note est choisie ou s'écrit, chaque carte (ou groupe) garde sa
  // colonne, comme l'ordre ; une arrivée prend la sienne. cle : la grille (épinglées, autres, un groupe, « parmi »).
  function grilleStable(cle, items, largeur, min, ecart, estimer, idDe) {
    let cols = colonnes(items, largeur, min, ecart, estimer);
    const avant = NOTES.cols && NOTES.cols[cle];
    if ((NOTES.ed || NOTES.choix) && avant && avant.nb === cols.length) {
      const ici = new Map(cols.flatMap((c, i) => c.map((x) => [idDe(x), i])));
      cols = cols.map(() => []);
      items.forEach((x) => cols[avant.ou.has(idDe(x)) ? avant.ou.get(idDe(x)) : ici.get(idDe(x))].push(x));
    }
    (NOTES.cols || (NOTES.cols = {}))[cle] = { nb: cols.length, ou: new Map(cols.flatMap((c, i) => c.map((x) => [idDe(x), i]))) };
    return cols;
  }

  /* Les groupes du bureau (planche « Bureau, à essayer ») : déplié, un cadre teinté autour de ses notes rangées en
     colonnes ; plié, une tuile avec la pile de ses cartes. 20 px de marge intérieure sur les côtés et en bas. */
  const LARGEUR_G = 292, ECART_G = 16, BORD_G = 20;
  const classeG = (g) => `n-t${(g.teinte || 0) % 6}${NOTES.accueil === g.id ? " n-accueille" : ""}`;
  const champNom = (tel) => `<input class="n-g-nomedit${tel ? " t" : ""}" id="n-g-nom" aria-label="Nom du groupe" value="${esc(NOTES.nomEdit ? NOTES.nomEdit.val : "")}" maxlength="80" autocomplete="off" enterkeyhint="done">`;
  function teteGroupe(x) {
    const { g, notes, plie, filtre } = x, nom = esc(nomGroupe(g)), ed = NOTES.nomEdit && NOTES.nomEdit.id === g.id;
    const bascule = filtre ? "" : `<button type="button" class="n-g-ic n-g-chev${plie ? " plie" : ""}" data-a="n-g-plier" data-v="${g.id}" aria-label="${plie ? "Déplier" : "Replier"} le groupe ${nom}" aria-expanded="${!plie}">${IC.bas}</button>`;
    return `<div class="n-g-tete">${bascule}${ed ? champNom(false) : `<span class="n-g-nom">${nom}</span><span class="n-g-nb">${nbNotes(notes.length)}</span>`}<button type="button" class="n-g-ic n-g-opt" data-a="n-g-menu" data-v="${g.id}" aria-label="Options du groupe" aria-expanded="${!!(NOTES.menuG && NOTES.menuG.id === g.id)}">${IC.points}</button></div>`;
  }
  // La pile d'un groupe plié : la carte du dessus (titre et date), les bords des deux suivantes dessous.
  function pileHtml(x, tel) {
    const { g, notes } = x, dessus = notes[0], K = Math.min(2, notes.length - 1), pas = tel ? 6 : 8, bas = tel ? 5 : 6;
    const bords = Array.from({ length: K }, (_, i) => K - i).map((k) => `<span class="n-bord" aria-hidden="true" style="left:${pas * k}px;right:${pas * k}px;bottom:${bas * (K - k)}px"></span>`).join("");
    return `<button type="button" class="n-pile" data-a="n-g-plier" data-v="${g.id}" aria-label="Déplier le groupe ${esc(nomGroupe(g))}" style="padding-bottom:${bas * K}px">${bords}<span class="n-dessus"><span class="n-titre">${esc(titreDe(dessus))}</span><span class="n-date">${esc(quand(ts(dessus.modifie_le)))}</span></span></button>`;
  }
  function groupeBureau(x, largeur, tuile) {
    const { g, notes, plie } = x, attr = `data-groupe="${g.id}" data-a="n-fond" aria-label="Groupe ${esc(nomGroupe(g))}"`;
    if (plie) return `<section class="n-tuile ${classeG(g)}" ${attr}>${teteGroupe(x)}${pileHtml(x)}</section>`;
    if (tuile) return `<section class="n-tuile ${classeG(g)}" ${attr}>${teteGroupe(x)}<div class="n-g-pilecol">${notes.map(carteBureau).join("")}</div></section>`;
    const max = Math.max(1, Math.floor((largeur - 2 * BORD_G + ECART_G) / (LARGEUR_G + ECART_G))), nb = Math.min(max, notes.length);
    const cols = grilleStable("g:" + g.id, notes, nb * (LARGEUR_G + ECART_G) - ECART_G, LARGEUR_G, ECART_G, estimerBureau, (n) => n.id);
    return `<section class="n-groupe ${classeG(g)}" ${attr}>${teteGroupe(x)}<div class="n-g-grille">${cols.map((c) => `<div class="n-g-col">${c.map(carteBureau).join("")}</div>`).join("")}</div></section>`;
  }
  // Les notes et les groupes de la toile, dans la disposition choisie : groupes en pleine largeur entre les épinglées et
  // les autres notes (les groupes pliés côte à côte), ou groupes en tuiles parmi les notes.
  function toileBureau(largeur) {
    const R = repartition(false), id = (n) => n.id;
    const grille = (cle, l) => (l.length ? `<div class="n-colonnes" data-a="n-fond">${grilleStable(cle, l, largeur, LARGEUR, ECART, estimerBureau, id).map((c) => `<div class="n-col" data-a="n-fond">${c.map(carteBureau).join("")}</div>`).join("")}</div>` : "");
    if (NOTES.disposition === "parmi") {
      const items = [...R.ep.map((n) => ({ n })), ...R.groupes.map((x) => ({ x })), ...R.autres.map((n) => ({ n }))];
      const estimer = (it) => (it.n ? estimerBureau(it.n) : 56 + (it.x.plie ? 96 : it.x.notes.reduce((t, n) => t + estimerBureau(n) + 12, 0)));
      const cols = grilleStable("parmi", items, largeur, LARGEUR, ECART, estimer, (it) => (it.n ? it.n.id : "g:" + it.x.g.id));
      return `<div class="n-colonnes" data-a="n-fond">${cols.map((c) => `<div class="n-col" data-a="n-fond">${c.map((it) => (it.n ? carteBureau(it.n) : groupeBureau(it.x, largeur, true))).join("")}</div>`).join("")}</div>`;
    }
    let blocs = "", rangee = [];
    const vider = () => { if (rangee.length) blocs += `<div class="n-rangee" data-a="n-fond">${rangee.join("")}</div>`; rangee = []; };
    R.groupes.forEach((x) => { if (x.plie) rangee.push(groupeBureau(x, largeur)); else { vider(); blocs += groupeBureau(x, largeur); } });
    vider();
    return grille("ep", R.ep) + blocs + grille("autres", R.autres);
  }
  // La barre de l'écran : la disposition des groupes et le mode « Grouper des notes ».
  const segHtml = () => `<div class="n-seg" role="group" aria-label="Disposition des groupes"><button type="button" data-a="n-disposition" data-v="pleine" aria-pressed="${NOTES.disposition === "pleine"}">Pleine largeur</button><button type="button" data-a="n-disposition" data-v="parmi" aria-pressed="${NOTES.disposition === "parmi"}">Parmi les notes</button></div>`;
  const btnGroupeHtml = () => `<button type="button" class="n-btn-groupe" data-a="n-sel" aria-pressed="${NOTES.sel}" title="Grouper des notes">Groupe</button>`;
  function majBarre() { const a = $("#n-seg-place"), b = $("#n-btn-g-place"); if (a) a.innerHTML = segHtml(); if (b) b.innerHTML = btnGroupeHtml(); }
  // La barre de la sélection multiple, en haut de la toile.
  function barreSel() {
    if (!NOTES.sel) return "";
    const k = NOTES.choisies.length;
    return `<div class="n-selbar" role="toolbar" aria-label="Grouper des notes"><span class="n-sel-txt num" aria-live="polite">${k ? k + (k > 1 ? " notes choisies" : " note choisie") : "Touchez les notes à grouper"}</span><button type="button" class="n-sel-annuler" data-a="n-sel">Annuler</button><button type="button" class="n-sel-jeter" data-a="n-sel-jeter" aria-label="Mettre à la corbeille" title="Mettre à la corbeille"${k ? "" : " disabled"}>${IC.corbeille(16)}</button><button type="button" class="n-sel-grouper" data-a="n-sel-grouper" aria-disabled="${!k}">Grouper</button></div>`;
  }
  function filtresHtml(tel) {
    const nb = (f) => comptees().filter((n) => dansFiltre(n, f)).length;
    const chips = FILTRES.filter(([k]) => tel || nb(k) || NOTES.filtre === k).map(([k, nom]) => `<button type="button" class="${tel ? "n-chip" : "n-filtre"}${NOTES.filtre === k ? " on" : ""}" data-a="n-filtre" data-v="${k}" aria-pressed="${NOTES.filtre === k}">${nom}<span class="nb num">${nb(k)}</span></button>`).join("");
    return chips + (!tel && NOTES.filtre ? `<button type="button" class="n-filtre n-tout" data-a="n-filtre" data-v="">Tout afficher</button>` : "");
  }
  function corbeilleBureau() {
    const c = [...NOTES.corbeille].sort((a, b) => ts(b.supprimee_le) - ts(a.supprimee_le));
    const bac = c.length || NOTES.bac ? `<button type="button" class="n-bac" data-a="n-bac" aria-label="Corbeille, ${c.length} note(s)" title="Corbeille" aria-expanded="${NOTES.bac}">${IC.corbeille(17)}<span class="num">${c.length || ""}</span></button>` : "";
    if (!NOTES.bac) return bac;
    const tete = NOTES.confVider ? `<span class="n-c-titre conf">Tout supprimer ?</span><button type="button" class="n-c-lien gris" data-a="n-vider-non">Annuler</button><button type="button" class="n-c-lien fort" data-a="n-vider-oui">Vider</button>`
      : `<span class="n-c-titre">Corbeille</span>${c.length ? `<button type="button" class="n-c-lien" data-a="n-vider">Vider</button>` : ""}`;
    return bac + `<div class="n-corbeille" role="dialog" aria-label="Corbeille"><div class="n-c-tete">${tete}</div><div class="n-c-liste">${c.map((n) => `<div class="n-c-ligne"><span class="n-c-pt"></span><span class="n-c-nom">${esc(titreDe(n))}</span><span class="n-c-act"><button type="button" class="n-ic" data-a="n-remettre" data-v="${n.id}" aria-label="Remettre sur le tableau" title="Remettre sur le tableau">${IC.remettre()}</button><button type="button" class="n-ic" data-a="n-effacer" data-v="${n.id}" aria-label="Supprimer pour de bon" title="Supprimer pour de bon">${IC.croix()}</button></span></div>`).join("")}${c.length ? "" : '<div class="n-c-vide">Vide</div>'}</div></div>`;
  }
  // Ce qui s'ouvre près d'une note : le rappel, le calendrier, les options, les noms à lier.
  // « Déplacer vers un groupe » : les groupes (« Ici » pour le sien), « Nouveau groupe », puis les notes libres.
  function choixDeplacer(id) {
    const n = note(id), g0 = groupeDe(n);
    const groupes = NOTES.groupes.filter((g) => membres(g.id).length).sort((a, b) => recentG(b, membres(b.id)) - recentG(a, membres(a.id)));
    const libres = NOTES.liste.filter((x) => x.id !== id && !groupeDe(x)).sort(tri);
    return { g0, groupes, libres };
  }
  const teintesHtml = (g, tel) => `<div class="n-teintes${tel ? " t" : ""}" role="group" aria-label="Couleur du groupe">${TEINTES.map((t, i) => `<button type="button" class="n-teinte n-t${i}" role="menuitemradio" aria-checked="${(g.teinte || 0) === i}" aria-label="${t}" title="${t}" data-a="n-g-teinte" data-v="${g.id}|${i}"><span>${(g.teinte || 0) === i ? svg(P_COCHE, 11, 3.5) : ""}</span></button>`).join("")}</div>`;
  // Le menu d'un groupe, au bureau : la couleur, Renommer, Replier ou Déplier, Dégrouper, Supprimer le groupe.
  function menuGroupeBureau() {
    const m = NOTES.menuG, g = m && groupe(m.id);
    if (!g) return "";
    if (m.conf) return `<div class="n-pop n-g-pop" role="dialog" aria-label="Supprimer le groupe" data-groupe-pour="${g.id}"><div class="n-g-conf">Supprimer le groupe ?</div><div class="n-g-conf-act"><button type="button" class="n-c-lien gris" data-a="n-g-conf-non">Annuler</button><button type="button" class="n-c-lien fort" data-a="n-g-supprimer-oui" data-v="${g.id}">Supprimer</button></div></div>`;
    return `<div class="n-pop n-g-pop" role="menu" aria-label="Options du groupe" data-groupe-pour="${g.id}">${teintesHtml(g)}<div class="n-trait"></div>
      <button type="button" class="n-ligne-m" role="menuitem" data-a="n-g-renommer" data-v="${g.id}">${IC.renommer()}Renommer</button>
      ${filtreActif() ? "" : `<button type="button" class="n-ligne-m" role="menuitem" data-a="n-g-plier" data-v="${g.id}">${IC.plier()}${g.plie ? "Déplier" : "Replier"}</button>`}
      <button type="button" class="n-ligne-m" role="menuitem" data-a="n-g-degrouper" data-v="${g.id}">${IC.degrouper()}Dégrouper</button>
      <div class="n-trait"></div>
      <button type="button" class="n-ligne-m rouge" role="menuitem" data-a="n-g-supprimer" data-v="${g.id}">${IC.supprimerG()}Supprimer le groupe</button></div>`;
  }
  function calqueBureau() {
    if (NOTES.menuG) return menuGroupeBureau();
    const id = NOTES.choix, n = id && note(id);
    if (!n) return "";
    if (NOTES.mention) {
      const s = suggestions(6);
      return `<div class="n-pop n-sugg-liste" role="listbox" aria-label="Lier un bien ou un client" data-pour="${id}">${s.map((r, i) => `<button type="button" class="n-sugg${i === NOTES.mention.actif ? " actif" : ""}" role="option" aria-selected="${i === NOTES.mention.actif}" data-a="n-mention" data-v="${i}">${esc(r.nom)}</button>`).join("")}${s.length ? "" : '<div class="n-sugg-vide">Aucun bien ni client à ce nom</div>'}</div>`;
    }
    if (NOTES.panneau === "rappel") {
      const r = rappelDe(n);
      return `<div class="n-pop" role="dialog" aria-label="Rappel" data-pour="${id}"><div class="n-pop-titre">Me rappeler</div>
        ${choixRappel().map(([nom, q], i) => `<button type="button" class="n-ligne-m" data-a="n-rappel-choix" data-v="${i}">${nom}<span class="fin">${q}</span></button>`).join("")}
        <div class="n-trait"></div>
        <button type="button" class="n-ligne-m" data-a="n-cal">${IC.calendrier()}Choisir une date<span class="fin">${IC.chevron}</span></button>
        ${r ? `<button type="button" class="n-ligne-m rouge" data-a="n-rappel-retirer">Retirer le rappel<span class="fin">${esc(libelleNote(n))}</span></button>` : ""}</div>`;
    }
    if (NOTES.panneau === "cal") return `<div class="n-pop large" role="dialog" aria-label="Rappel" data-pour="${id}"><div class="n-pop-retour"><button type="button" class="n-ic" data-a="n-panneau" data-v="rappel" aria-label="Retour">${svg('<path d="m15 18-6-6 6-6"/>', 16, 2.2)}</button><span>Date et heure</span></div>${calendrier(false)}</div>`;
    if (NOTES.panneau === "deplacer") {
      const c = choixDeplacer(id);
      return `<div class="n-pop n-pop-deplacer" role="dialog" aria-label="Déplacer vers un groupe" data-pour="${id}"><div class="n-pop-retour"><button type="button" class="n-ic" data-a="n-panneau" data-v="plus" aria-label="Retour">${svg('<path d="m15 18-6-6 6-6"/>', 16, 2.2)}</button><span>Déplacer vers un groupe</span></div>
        ${c.groupes.map((g) => { const ici = !!c.g0 && c.g0.id === g.id; return `<button type="button" class="n-ligne-m n-t${(g.teinte || 0) % 6}" data-a="n-g-entrer" data-v="${id}|${g.id}"${ici ? " disabled" : ""}><span class="n-rond"></span><span class="nom">${esc(nomGroupe(g))}</span><span class="fin">${ici ? "Ici" : membres(g.id).length}</span></button>`; }).join("")}
        <button type="button" class="n-ligne-m bleu" data-a="n-g-nouveau" data-v="${id}">${IC.nouvelle}<span class="nom">Nouveau groupe</span></button>
        ${c.libres.length ? `<div class="n-trait"></div><div class="n-pop-titre">Avec une note</div>${c.libres.map((x) => `<button type="button" class="n-ligne-m" data-a="n-g-avec" data-v="${id}|${x.id}"><span class="n-mini"></span><span class="nom">${esc(titreDe(x))}</span></button>`).join("")}` : ""}</div>`;
    }
    if (NOTES.panneau === "plus") return `<div class="n-pop" role="dialog" aria-label="Options" data-pour="${id}">
        <button type="button" class="n-ligne-m" data-a="n-epingler" data-v="${id}">${svg(P_EPINGLE, 16, 2)}${n.epinglee_le ? "Désépingler" : "Épingler"}</button>
        <button type="button" class="n-ligne-m" data-a="n-dupliquer" data-v="${id}">${IC.dupliquer}Dupliquer</button>
        ${moteur ? `<button type="button" class="n-ligne-m" data-a="n-dicter" data-v="${id}"${dicteeAilleurs() ? " disabled" : ""}>${IC.micro(16)}${DT.dicter}</button>` : ""}
        <button type="button" class="n-ligne-m" data-a="n-panneau" data-v="deplacer">${IC.versGroupe()}<span class="nom">Déplacer vers un groupe</span><span class="fin">${IC.chevron}</span></button>
        ${groupeDe(n) ? `<button type="button" class="n-ligne-m" data-a="n-g-retirer" data-v="${id}">${IC.horsGroupe()}Retirer du groupe</button>` : ""}
        <div class="n-trait"></div>
        <button type="button" class="n-ligne-m rouge" data-a="n-supprimer" data-v="${id}">${svg('<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2"/><path d="M10 11v6"/><path d="M14 11v6"/>', 16, 2)}Supprimer</button></div>`;
    return "";
  }
  function zoneBureau() {
    const plan = $("#plan"), largeur = Math.max(LARGEUR, (plan ? plan.clientWidth : innerWidth - 282) - 32 - 2 * ECART);
    const vide = !NOTES.charge ? (NOTES.erreur ? esc(NOTES.erreur) : "") : !NOTES.liste.length && !(NOTES.ed && NOTES.ed.id === "neuve") ? "Double-cliquez pour poser une note." : "";
    return `<div class="n-defile" id="n-defile" data-a="n-fond"><div class="n-toile" data-a="n-fond">${toileBureau(largeur)}</div></div>
      <div class="n-filtres${NOTES.choix || NOTES.sel ? " cache" : ""}">${filtresHtml(false)}</div>${barreSel()}
      ${vide ? `<div class="n-vide">${vide}</div>` : ""}
      ${corbeilleBureau()}
      <div class="n-calque" id="n-calque">${calqueBureau()}</div>`;
  }
  const pageBureau = () => `<div class="n-bureau">
    <div class="n-barre">${NOTES.retour ? `<button type="button" class="n-retour-fiche" data-a="n-retour-fiche">← ${esc(NOTES.retour.nom)}</button>` : ""}<input type="search" id="n-q" class="n-q" aria-label="Rechercher dans les notes" placeholder="Rechercher dans les notes" value="${esc(NOTES.q)}" autocomplete="off">
      ${NOTES.cible ? `<span class="n-sous-fiche" id="n-sous-fiche">${sousFiltre()}</span>` : ""}<div class="n-espace"></div>
      <span class="n-place" id="n-seg-place">${segHtml()}</span>
      <button type="button" class="n-icone-b" data-a="n-plein" aria-label="${NOTES.plein ? "Afficher le menu" : "Plein écran"}" title="${NOTES.plein ? "Afficher le menu" : "Plein écran"}" aria-pressed="${NOTES.plein}">${IC.plein(NOTES.plein)}</button>
      <span class="n-place" id="n-btn-g-place">${btnGroupeHtml()}</span>
      <button type="button" class="btn n-nouvelle" data-a="n-nouvelle">${IC.nouvelle}Nouvelle note</button></div>
    <div class="n-zone" id="n-zone">${zoneBureau()}</div></div>`;

  /* L'écran de l'iPhone : deux colonnes, les épinglées d'abord, la note ouverte en plein écran. */
  const estimerTel = (n) => { const d = decouper(n); return 60 + Math.min(6, d.lignes.length) * 34 + (liensDe(n).length || rappelDe(n) ? 28 : 0); };
  function carteTel(n) {
    const d = decouper(n), du = rappelDu(n);
    const oui = NOTES.sel && NOTES.choisies.includes(n.id);
    return `<div class="n-carte-t${du ? " sonne" : ""}${NOTES.ctx === n.id ? " souleve" : ""}${oui ? " sel-oui" : ""}" data-carte="${n.id}">
      <button type="button" class="n-ouvrir" data-a="n-ouvrir" data-v="${n.id}" aria-label="${NOTES.sel ? esc(titreDe(n)) : "Ouvrir la note " + esc(titreDe(n))}"${NOTES.sel ? ` aria-pressed="${oui}"` : ""}></button>
      <div class="n-int"><div class="n-tete"><div class="n-titre${d.titre ? "" : " vide"}">${esc(d.titre || "Sans titre")}</div>${n.epinglee_le ? `<span class="n-epingle" role="img" aria-label="Épinglée">${svg(P_EPINGLE, 13, 2, true)}</span>` : ""}</div>
        <div class="n-corps">${d.lignes.slice(0, 6).map((l, i) => ligneHtml(n.id, l, i + d.decal, true)).join("")}</div>
        ${pucesHtml(n, true)}<div class="n-date">${esc(quand(ts(n.modifie_le)))}</div></div></div>`;
  }
  // Un groupe sur l'iPhone (planche « iPhone, à essayer ») : déplié, une section teintée avec ses notes en deux
  // colonnes ; plié, une tuile de la demi-largeur avec sa pile. 16 px entre une note et le bord du groupe.
  function groupeTel(x, grille) {
    const { g, notes, plie, filtre } = x, nom = esc(nomGroupe(g)), ed = NOTES.nomEdit && NOTES.nomEdit.id === g.id;
    const opt = `<button type="button" class="n-g-opt-t" data-a="n-g-menu" data-v="${g.id}" aria-label="Options du groupe" aria-expanded="${!!(NOTES.menuG && NOTES.menuG.id === g.id)}">${IC.points}</button>`;
    if (plie) return `<div class="n-tuile-t ${classeG(g)}" data-groupe="${g.id}" aria-label="Groupe ${nom}"><div class="n-tt-tete">${ed ? champNom(true) : `<button type="button" class="n-tt-nom" data-a="n-g-plier" data-v="${g.id}" aria-label="Déplier le groupe ${nom}" aria-expanded="false">${nom}</button>`}<span class="n-tt-nb">${nbNotes(notes.length)}</span>${opt}</div>${pileHtml(x, true)}</div>`;
    return `<div class="n-section"><section class="n-groupe-t ${classeG(g)}" data-groupe="${g.id}" aria-label="Groupe ${nom}"><div class="n-gt-tete">${filtre ? "" : `<button type="button" class="n-gt-chev" data-a="n-g-plier" data-v="${g.id}" aria-label="Replier le groupe ${nom}" aria-expanded="true">${svg('<path d="m6 9 6 6 6-6"/>', 16, 2.4)}</button>`}${ed ? champNom(true) : `<div class="n-gt-nom">${nom}</div>`}<span class="n-gt-nb">${nbNotes(notes.length)}</span>${opt}</div>${grille(notes)}</section></div>`;
  }
  function sectionsTel() {
    if (!NOTES.charge) return NOTES.erreur ? `<div class="n-vide-t">${esc(NOTES.erreur)}</div>` : "";
    const R = repartition(true);
    if (!R.ep.length && !R.autres.length && !R.groupes.length) return `<div class="n-vide-t">${NOTES.liste.length ? "Aucune note ne correspond." : "Aucune note"}</div>`;
    // La largeur de la liste fixe le nombre de colonnes, le même dans les groupes.
    const largeur = Math.max(300, ($("#plan") ? $("#plan").clientWidth : innerWidth) - 32);
    const grille = (x) => `<div class="n-grille">${colonnes(x, largeur, 165, 10, estimerTel).map((c) => `<div class="n-col-t">${c.map(carteTel).join("")}</div>`).join("")}</div>`;
    let h = R.ep.length ? `<div class="n-section"><div class="n-titre-s">Épinglées</div>${grille(R.ep)}</div>` : "", rangee = [];
    const vider = () => { if (rangee.length) h += `<div class="n-rangee-t">${rangee.join("")}</div>`; rangee = []; };
    R.groupes.forEach((x) => { if (x.plie) rangee.push(groupeTel(x, grille)); else { vider(); h += groupeTel(x, grille); } });
    vider();
    return h + (R.autres.length ? `<div class="n-section">${R.ep.length || R.groupes.length ? '<div class="n-titre-s">Notes</div>' : ""}${grille(R.autres)}</div>` : "");
  }
  const toutesTel = () => ordonner(visibles()).map((n) => n.id);
  const hautTel = () => {
    const tout = NOTES.sel && NOTES.choisies.length && NOTES.choisies.length === toutesTel().length;
    const gauche = NOTES.sel ? `<button type="button" class="n-btn-t" data-a="n-sel-tout">${tout ? "Aucune" : "Tout"}</button>`
      : NOTES.retour ? `<button type="button" class="n-btn-t n-btn-fiche" data-a="n-retour-fiche">${IC.retour}<span>${esc(NOTES.retour.nom)}</span></button>` : `<button type="button" class="n-btn-t" data-a="n-gestion">${IC.retour}<span>Gestion</span></button>`;
    return `<div class="n-haut">${gauche}<div class="n-petit-titre">Notes</div><button type="button" class="n-btn-t n-btn-sel${NOTES.sel ? " fort" : ""}" data-a="n-sel">${NOTES.sel ? "OK" : "Sélectionner"}</button></div>`;
  };
  const basTel = () => {
    if (NOTES.sel) {
      const k = NOTES.choisies.length;
      return `<div class="n-bas"><button type="button" class="n-btn-t n-bas-g" data-a="n-sel-grouper"${k ? "" : " disabled"}>Grouper</button><span class="n-compte num">${k + (k > 1 ? " notes" : " note")}</span><button type="button" class="n-btn-t rouge n-bas-g" data-a="n-sel-jeter" aria-label="Mettre à la corbeille"${k ? "" : " disabled"}>${IC.corbeille(21)}</button></div>`;
    }
    return `<div class="n-bas"><button type="button" class="n-btn-t sombre" data-a="n-bac" aria-label="Corbeille, ${NOTES.corbeille.length} note(s)">${IC.corbeille(21)}${NOTES.corbeille.length ? `<span class="n-nb-bac num">${NOTES.corbeille.length}</span>` : ""}</button>
      <span class="n-compte">${NOTES.charge ? comptees().length + (comptees().length > 1 ? " notes" : " note") : ""}</span>
      <button type="button" class="n-btn-t sombre" data-a="n-nouvelle" aria-label="Nouvelle note">${IC.ecrire}</button></div>`;
  };
  const pageTel = () => `<div class="n-tel">
    ${hautTel()}
    <h1 class="n-grand-titre">Notes</h1>${NOTES.cible ? `<div class="n-sous-fiche-t" id="n-sous-fiche">${sousFiltre()}</div>` : ""}
    <label class="n-cherche">${IC.loupe}<input type="search" id="n-q" aria-label="Rechercher dans les notes" placeholder="Rechercher dans les notes" value="${esc(NOTES.q)}" autocomplete="off"></label>
    <div class="n-chips">${filtresHtml(true)}</div>
    <div id="n-sections">${sectionsTel()}</div>
    ${basTel()}</div>`;

  // La note ouverte et les feuilles de l'iPhone vivent hors de #vue : la liste peut se redessiner dessous.
  const racineTel = () => document.getElementById("n-tel-calque") || document.body.appendChild(Object.assign(document.createElement("div"), { id: "n-tel-calque" }));
  function pageNote() {
    const id = NOTES.ouverte, ed = NOTES.ed && NOTES.ed.id === id ? NOTES.ed : null, n = note(id);
    if (!n || !ed) return "";
    const d = decouper(n);
    const corps = ed.lecture ? `<div class="n-page-lecture"><button type="button" class="n-page-editer" data-a="n-editer" aria-label="Modifier le texte"></button><div class="n-page-lignes">${d.lignes.length ? d.lignes.map((l, i) => ligneHtml(n.id, l, i + d.decal, false)).join("") : '<div class="n-ligne vide">Écrire ici</div>'}</div></div>`
      : `${dicteeVue(ed, true)}<textarea class="n-page-texte" id="n-texte" aria-label="Contenu de la note" placeholder="${ed.champ === "titre" ? "Écrire ici" : AIDE}"${dicteeEditeur(ed)}>${esc(ed.corps)}</textarea><div class="n-dictee-place">${dicteePlace(ed, true)}</div>`;
    return `<div class="n-page" role="dialog" aria-label="${esc(titreDe(n))}">
      <div class="n-page-haut"><button type="button" class="n-btn-t n-btn-fiche" data-a="n-fermer">${IC.retour}<span>${NOTES.retour ? esc(NOTES.retour.nom) : "Notes"}</span></button><div class="n-espace n-dictee-haut">${dicteeHaut(ed)}</div>
        <button type="button" class="n-btn-t n-sans-clavier" data-a="n-menu" aria-label="Plus d’options" aria-expanded="${NOTES.feuille === "menu"}">${IC.options}</button>
        <button type="button" class="n-btn-t n-avec-clavier fort" data-a="n-ok">OK</button></div>
      <div class="n-page-defile">
        <input class="n-page-titre" id="n-titre" aria-label="Titre de la note" placeholder="Sans titre" value="${esc(ed.titre)}" autocomplete="off"${ed.fiche ? " readonly" : ""}>
        <div class="n-page-date">Modifiée le ${esc(quand(ts(n.modifie_le)))}</div>
        <div class="n-puces-place">${pucesHtml(n, true, true)}</div>
        <div class="n-dictee-puce">${dicteePuce(ed)}</div>
        ${corps}${ajoutsHtml(n)}<div class="n-conflit-place">${conflitHtml(ed)}</div>
      </div>
      <div class="n-mentions" id="n-mentions">${barreMentions()}</div>
      <div class="n-page-outils" role="toolbar" aria-label="Outils de la note">
        <button type="button" class="n-acc" data-a="n-ajouter-case" data-v="${id}" aria-label="Ajouter une case à cocher">${IC.cases(22)}</button>
        <button type="button" class="n-acc" data-a="n-arobase" aria-label="Lier un bien ou un client">${IC.arobase}</button>
        ${microHtml(id, true)}</div>
      ${NOTES.feuille === "menu" ? menuNote(n) : ""}</div>`;
  }
  const menuNote = (n, ctx) => `<button type="button" class="n-menu-fond${ctx ? " flou" : ""}" data-a="n-menu-fermer" aria-label="Fermer le menu"></button>
    <div class="n-menu" role="menu"${ctx ? ` style="${ctx}"` : ""}>
      <button type="button" class="n-item" role="menuitem" data-a="n-epingler" data-v="${n.id}"><span>${n.epinglee_le ? "Désépingler" : "Épingler"}</span>${ctx ? svg(P_EPINGLE, 18, 2) : ""}</button>
      ${ctx ? `<button type="button" class="n-item" role="menuitem" data-a="n-feuille" data-v="deplacer"><span>Déplacer vers un groupe</span>${IC.versGroupe(18)}</button>
      ${groupeDe(n) ? `<button type="button" class="n-item" role="menuitem" data-a="n-g-retirer" data-v="${n.id}"><span>Retirer du groupe</span>${IC.horsGroupe(18)}</button>` : ""}` : ""}
      <button type="button" class="n-item" role="menuitem" data-a="n-feuille" data-v="rappel"><span>Rappel</span>${rappelDe(n) ? `<span class="fin">${esc(libelleNote(n))}</span>` : ctx ? svg(P_CLOCHE, 18, 2) : ""}</button>
      <button type="button" class="n-item" role="menuitem" data-a="n-dupliquer" data-v="${n.id}"><span>Dupliquer</span>${ctx ? svg(P_DUPLIQUER, 18, 2) : ""}</button>
      ${moteur && !ctx ? `<button type="button" class="n-item" role="menuitem" data-a="n-dicter" data-v="${n.id}"${dicteeAilleurs() ? " disabled" : ""}><span>${DT.dicter}</span></button>` : ""}
      <div class="n-sep"></div>
      <button type="button" class="n-item rouge" role="menuitem" data-a="n-supprimer" data-v="${n.id}"><span>Supprimer</span>${ctx ? IC.corbeille(18) : ""}</button></div>`;
  function barreMentions() {
    if (!NOTES.mention) return "";
    const s = suggestions(8);
    return s.map((r, i) => `<button type="button" class="n-sugg-t" data-a="n-mention" data-v="${i}">${esc(r.nom)}</button>`).join("") || '<div class="n-sugg-vide">Aucun bien ni client à ce nom</div>';
  }
  function feuilleTel() {
    const f = NOTES.feuille, id = NOTES.ouverte || NOTES.ctx, n = id && note(id);
    if (!f || f === "menu") return "";
    let titre = "", corps = "", gauche = "", droite = "";
    if (f === "rappel" && n) {
      const r = rappelDe(n);
      titre = "Me rappeler";
      corps = `<div class="n-f-liste">${choixRappel().map(([nom, q], i) => `<button type="button" class="n-ligne-f" data-a="n-rappel-choix" data-v="${i}">${nom}<span class="fin">${q}</span></button>`).join("")}
        <button type="button" class="n-ligne-f" data-a="n-cal">${IC.calendrier(19)}Choisir une date<span class="fin">${IC.petitChevron}</span></button>
        ${r ? `<button type="button" class="n-ligne-f rouge" data-a="n-rappel-retirer">Retirer le rappel<span class="fin">${esc(libelleNote(n))}</span></button>` : ""}</div>`;
    } else if (f === "cal" && n) {
      titre = "Date et heure";
      gauche = `<button type="button" class="n-btn-t" data-a="n-feuille" data-v="rappel" aria-label="Retour">${svg('<path d="m15 18-6-6 6-6"/>', 20, 2.2)}</button>`;
      corps = `<div class="n-f-cal">${calendrier(true)}</div>`;
    } else if (f === "deplacer" && n) {
      const c = choixDeplacer(n.id);
      titre = "Déplacer vers un groupe";
      corps = `<div class="n-f-liste">${c.groupes.map((g) => { const ici = !!c.g0 && c.g0.id === g.id; return `<button type="button" class="n-ligne-f n-t${(g.teinte || 0) % 6}" data-a="n-g-entrer" data-v="${n.id}|${g.id}"${ici ? " disabled" : ""}><span class="n-rond t"></span><span class="nom">${esc(nomGroupe(g))}</span><span class="fin">${ici ? "Ici" : membres(g.id).length}</span></button>`; }).join("")}
        <button type="button" class="n-ligne-f bleu" data-a="n-g-nouveau" data-v="${n.id}">${svg('<path d="M12 5v14"/><path d="M5 12h14"/>', 19, 2.2)}<span class="nom">Nouveau groupe</span></button>
        ${c.g0 ? `<button type="button" class="n-ligne-f rouge" data-a="n-g-retirer" data-v="${n.id}">Retirer du groupe</button>` : ""}
        ${c.libres.length ? `<div class="n-f-titre-s">Avec une note</div>${c.libres.map((x) => `<button type="button" class="n-ligne-f" data-a="n-g-avec" data-v="${n.id}|${x.id}"><span class="n-mini t" aria-hidden="true"></span><span class="nom">${esc(titreDe(x))}</span></button>`).join("")}` : ""}</div>`;
    } else if (f === "corbeille") {
      const c = [...NOTES.corbeille].sort((a, b) => ts(b.supprimee_le) - ts(a.supprimee_le));
      titre = "Corbeille";
      droite = c.length && !NOTES.confVider ? `<button type="button" class="n-btn-t rouge" data-a="n-vider">Vider</button>` : "";
      corps = (NOTES.confVider ? `<div class="n-conf"><span>Tout supprimer ?</span><button type="button" class="n-btn-t gris" data-a="n-vider-non">Annuler</button><button type="button" class="n-btn-t rouge fort" data-a="n-vider-oui">Vider</button></div>` : "")
        + `<div class="n-f-liste corbeille">${c.map((x) => `<div class="n-glisse" data-glisse="${x.id}"><div class="n-glisse-fond" aria-hidden="true"><span>Remettre</span><span>Supprimer</span></div><div class="n-glisse-ligne"><span class="n-c-pt"></span><span class="n-c-nom">${esc(titreDe(x))}</span><button type="button" class="n-btn-t gris" data-a="n-remettre" data-v="${x.id}" aria-label="Remettre ${esc(titreDe(x))}">${svg(P_REMETTRE, 18, 2)}</button></div></div>`).join("")}${c.length ? "" : '<div class="n-c-vide t">Vide</div>'}</div>`;
    } else return "";
    return `<button type="button" class="n-voile" data-a="n-feuille-fermer" aria-label="Fermer"></button>
      <div class="n-feuille" role="dialog" aria-label="${titre}"><div class="n-poignee"><span></span></div>
        <div class="n-f-tete">${gauche}<div class="n-f-titre">${titre}</div>${droite}<button type="button" class="n-f-fermer" data-a="n-feuille-fermer" aria-label="Fermer"><span>${IC.croix(13, 3)}</span></button></div>${corps}</div>`;
  }
  function ctxTel() {
    const n = NOTES.ctx && !NOTES.ouverte && NOTES.feuille === "menu" ? note(NOTES.ctx) : null;
    if (!n) return "";
    const c = document.querySelector(`[data-carte="${NOTES.ctx}"]`), r = c ? c.getBoundingClientRect() : { left: 16, bottom: 200, right: 270 };
    // La hauteur du menu : ses lignes de 44 px et le séparateur ; il reste au-dessus de la barre du bas.
    const h = 44 * (groupeDe(n) ? 6 : 5) + 7;
    const gauche = Math.max(12, Math.min(r.left, innerWidth - 266)), haut = Math.min(r.bottom + 8, innerHeight - 92 - h);
    return menuNote(n, `left:${gauche}px;top:${Math.max(60, haut)}px`);
  }
  // Le menu d'un groupe, sur l'iPhone : sous ses options (au-dessus s'il manque de place).
  function menuGroupeTel() {
    const m = NOTES.menuG, g = m && groupe(m.id);
    if (!g) return "";
    const b = document.querySelector(`#n-sections [data-a="n-g-menu"][data-v="${g.id}"]`), r = b ? b.getBoundingClientRect() : { right: innerWidth - 16, top: 200, bottom: 200 };
    const h = m.conf ? 104 : 44 * 4 + 7 * 2 + 60, gauche = Math.max(16, Math.min(r.right - 254, innerWidth - 270));
    const haut = r.bottom + 6 + h <= innerHeight - 92 ? r.bottom + 6 : Math.max(60, r.top - 6 - h);
    const corps = m.conf ? `<div class="n-g-conf-t">Supprimer le groupe ?</div><div class="n-g-conf-act-t"><button type="button" class="n-btn-t gris" data-a="n-g-conf-non">Annuler</button><button type="button" class="n-btn-t rouge fort" data-a="n-g-supprimer-oui" data-v="${g.id}">Supprimer</button></div>`
      : `${teintesHtml(g, true)}<div class="n-sep"></div>
        <button type="button" class="n-item" role="menuitem" data-a="n-g-renommer" data-v="${g.id}"><span>Renommer</span>${IC.renommer(18)}</button>
        ${filtreActif() ? "" : `<button type="button" class="n-item" role="menuitem" data-a="n-g-plier" data-v="${g.id}"><span>${g.plie ? "Déplier" : "Replier"}</span>${IC.plier(18)}</button>`}
        <button type="button" class="n-item" role="menuitem" data-a="n-g-degrouper" data-v="${g.id}"><span>Dégrouper</span>${IC.degrouper(18)}</button>
        <div class="n-sep"></div>
        <button type="button" class="n-item rouge" role="menuitem" data-a="n-g-supprimer" data-v="${g.id}"><span>Supprimer le groupe</span>${IC.supprimerG(18)}</button>`;
    return `<button type="button" class="n-menu-fond flou" data-a="n-g-menu-fermer" aria-label="Fermer le menu"></button><div class="n-menu n-g-menu" role="menu" aria-label="Options du groupe" style="left:${gauche}px;top:${haut}px">${corps}</div>`;
  }
  function rendreCalqueTel() {
    const r = racineTel();
    if (S.vue !== "notes" || !telephone()) { r.innerHTML = ""; return; }
    r.innerHTML = pageNote() + (NOTES.ouverte ? "" : ctxTel() + menuGroupeTel()) + feuilleTel();
    r.querySelectorAll("textarea").forEach(ajuster);
  }

  /* Le dessin */
  window.vueNotes = () => { charger(!!NOTES.erreur); return telephone() ? pageTel() : pageBureau(); };
  // Après un changement : la zone des notes seulement (le champ de recherche garde le curseur). Une note en cours
  // d'écriture ne se redessine pas : ce qui arrive attend qu'elle soit finie.
  // Pendant un glisser, ou tant que le doigt tient une note sur l'iPhone, rien ne bouge : ce qui arrive attend. Le nom
  // d'un groupe en cours d'écriture ne se redessine pas non plus.
  const fige = () => !!(glisse || (appuiN && appuiN.fait && !appuiN.leve));
  const nomEnCours = () => !!(NOTES.nomEdit && document.activeElement && document.activeElement.id === "n-g-nom");
  function redessiner() {
    rendreNav();
    if (S.vue !== "notes") return;
    if (fige() || nomEnCours()) { NOTES.attente = true; return; }
    const sf = $("#n-sous-fiche"); if (sf && NOTES.cible) sf.innerHTML = sousFiltre();
    if (telephone()) {
      const s = $("#n-sections");
      if (!s) return;
      NOTES.attente = false;
      s.innerHTML = sectionsTel();
      const bas = $(".n-tel .n-bas"), haut = $(".n-tel .n-haut");
      if (bas) { const t = document.createElement("div"); t.innerHTML = basTel(); bas.replaceWith(t.firstElementChild); }
      if (haut) { const t = document.createElement("div"); t.innerHTML = hautTel(); const p = $("#plan"); t.firstElementChild.classList.toggle("defile", !!p && p.scrollTop > 36); haut.replaceWith(t.firstElementChild); }
      const ch = $(".n-tel .n-chips"); if (ch) ch.innerHTML = filtresHtml(true);
      // La note ouverte ne bouge pas pendant l'écriture ; les feuilles suivent.
      if (!NOTES.ed || !NOTES.ouverte) rendreCalqueTel();
      else { const r = racineTel(), f = feuilleTel(), ancienne = r.querySelector(".n-feuille"); r.querySelectorAll(".n-voile, .n-feuille").forEach((x) => x.remove()); if (f) r.insertAdjacentHTML("beforeend", f); if (ancienne && f) r.querySelector(".n-feuille").style.animation = "none"; }
      focusNom();
      return;
    }
    const z = $("#n-zone");
    if (!z) return;
    majBarre();
    if (NOTES.ed && document.getElementById("n-texte")) { NOTES.attente = true; majEpingle(); majPuces(); majCalque(); return; }
    const y = $("#n-defile") ? $("#n-defile").scrollTop : 0;
    z.innerHTML = zoneBureau();
    if ($("#n-defile")) $("#n-defile").scrollTop = y;
    placerCalque();
    NOTES.attente = false;
    focusNom();
  }
  // Le nom d'un groupe qui vient de naître (ou qu'on renomme) : le champ prend la main, le texte choisi.
  function focusNom() {
    const e = NOTES.nomEdit, i = document.getElementById("n-g-nom");
    if (!e || !i || !e.choisir) return;
    e.choisir = false;
    i.focus({ preventScroll: true }); i.select();
    i.scrollIntoView({ block: telephone() ? "center" : "nearest" });
  }
  // La carte en écriture : ses puces suivent le texte, sans redessiner l'éditeur.
  function majPuces() {
    const ed = NOTES.ed; if (!ed) return;
    const n = note(ed.id); if (!n) return;
    const tel = telephone();
    document.querySelectorAll(tel ? "#n-tel-calque .n-puces-place" : `[data-carte="${ed.id}"] .n-puces-place, [data-carte="neuve"] .n-puces-place`).forEach((p) => { p.innerHTML = pucesHtml(n, tel, tel); });
  }
  // L'épingle de la note en écriture suit le serveur, sans redessiner l'éditeur.
  function majEpingle() {
    const ed = NOTES.ed, n = ed && note(ed.id), t = n && document.querySelector(`[data-carte="${ed.id}"] .n-tete`);
    if (!t) return;
    const ici = t.querySelector(".n-epingle");
    if (n.epinglee_le && !ici) t.insertAdjacentHTML("beforeend", `<span class="n-epingle" role="img" aria-label="Épinglée">${IC.epingle}</span>`);
    else if (!n.epinglee_le && ici) ici.remove();
  }
  function majConflit() {
    const ed = NOTES.ed; if (!ed) return;
    const p = telephone() ? $("#n-tel-calque .n-conflit-place") : null;
    if (p) { p.innerHTML = conflitHtml(ed); return; }
    const c = document.querySelector(`[data-carte="${ed.id}"]`);
    if (!c) return;
    c.querySelector(".n-conflit")?.remove();
    c.querySelector(".n-puces-place").insertAdjacentHTML("beforebegin", conflitHtml(ed));
  }
  function majCalque() {
    if (telephone()) { const m = $("#n-mentions"); if (m) m.innerHTML = barreMentions(); return; }
    const c = $("#n-calque"); if (!c) return;
    c.innerHTML = calqueBureau(); placerCalque();
    // La barre d'outils de la carte se cache pendant le choix d'un nom, comme dans la maquette.
    const carte = NOTES.choix && document.querySelector(`[data-carte="${NOTES.choix}"]`);
    if (carte) { const o = carte.querySelector(".n-outils"); if (o) o.hidden = !!NOTES.mention; }
  }
  // Comme la maquette : la barre d'outils passe sous la carte quand celle-ci est à moins de 52 px du haut de la toile ;
  // le panneau se pose à 12 px à droite de la carte (à gauche s'il manque de place), la liste des noms sous la carte.
  function placerCalque() {
    const z = $("#n-zone");
    if (!z) return;
    const rz = z.getBoundingClientRect(), outils = NOTES.choix && document.querySelector(`[data-carte="${NOTES.choix}"] .n-outils`);
    if (outils) outils.classList.toggle("dessous", outils.parentElement.getBoundingClientRect().top - rz.top < 52);
    const pop = $("#n-calque .n-pop");
    if (!pop) return;
    pop.style.maxHeight = Math.max(160, rz.height - 16) + "px";
    // Le menu d'un groupe : sous ses options, aligné à droite ; au-dessus s'il manque de place.
    if (pop.dataset.groupePour) {
      const b = document.querySelector(`#n-zone [data-a="n-g-menu"][data-v="${pop.dataset.groupePour}"]`);
      if (!b) return;
      const rb = b.getBoundingClientRect(), h = pop.offsetHeight, w = pop.offsetWidth;
      let y = rb.bottom - rz.top + 6;
      if (y + h > rz.height - 8) y = rb.top - rz.top - 6 - h;
      pop.style.left = Math.max(8, Math.min(rb.right - rz.left - w, rz.width - w - 8)) + "px";
      pop.style.top = Math.max(8, Math.min(y, rz.height - h - 8)) + "px";
      return;
    }
    const carte = document.querySelector(`[data-carte="${pop.dataset.pour}"]`);
    if (!carte) return;
    const rc = carte.getBoundingClientRect(), h = pop.offsetHeight, w = pop.offsetWidth;
    let x = rc.left - rz.left, y = NOTES.mention ? rc.bottom - rz.top + 8 : rc.top - rz.top;
    if (!NOTES.mention) {
      x = rc.right - rz.left + 12;
      if (x + w > rz.width - 8) x = rc.left - rz.left - w - 12;
      if (x < 8) x = rc.left - rz.left;
    }
    x = Math.max(8, Math.min(x, rz.width - w - 8));
    y = Math.max(8, Math.min(y, rz.height - h - 8));
    pop.style.left = x + "px"; pop.style.top = y + "px";
  }
  document.addEventListener("scroll", (e) => { if (e.target && e.target.id === "n-defile") placerCalque(); }, true);
  let attenteTaille;
  addEventListener("resize", () => { clearTimeout(attenteTaille); attenteTaille = setTimeout(() => { if (S.vue === "notes" && !NOTES.ed) rendreGarder(); }, 150); });
  matchMedia("(max-width:1099px)").addEventListener("change", () => { if (S.vue === "notes") { terminer(true); if (glisse) finirGlisse(false); NOTES.ouverte = null; NOTES.feuille = ""; NOTES.choix = null; NOTES.menuG = null; NOTES.nomEdit = null; rendreGarder(); } });

  // Le menu de gauche : le nombre de notes, et le point d'un rappel échu.
  window.navNotes = (cur) => `<button type="button" class="nav-groupe" data-a="aller" data-v="notes"${cur}><span class="barre-active"></span>Notes${NOTES.charge ? `<sup class="num">${NOTES.liste.length}</sup>` : ""}${NOTES.liste.some(rappelDu) ? '<span class="n-point" role="img" aria-label="Rappel en cours"></span>' : ""}</button>`;
  window.nombreNotes = () => (NOTES.charge ? NOTES.liste.length : "");
  let dusAvant = "";
  setInterval(() => { const d = NOTES.liste.filter(rappelDu).map((n) => n.id).join(); if (d !== dusAvant) { dusAvant = d; if (S.pret) { if (S.vue === "notes" && !NOTES.ed) redessiner(); else rendreNav(); } } }, 15000);

  // Appelé par rendre() (menus.js) : la classe de la vue, et la sortie de l'écran Notes.
  window.apresRendreNotes = () => {
    const ici = S.vue === "notes", tel = telephone();
    $("#vue").classList.toggle("vue-notes", ici);
    document.querySelector(".app").classList.toggle("notes-tel", ici && tel);
    document.querySelector(".app").classList.toggle("notes-plein", ici && !tel && NOTES.plein);
    if (!ici) {
      if (NOTES.ed) terminer(true);
      NOTES.choix = null; NOTES.panneau = ""; NOTES.ouverte = null; NOTES.feuille = ""; NOTES.ctx = null; NOTES.bac = false;
      NOTES.retour = null; NOTES.cible = null;
      if (glisse) finirGlisse(false);
      NOTES.sel = false; NOTES.choisies = []; NOTES.menuG = null; NOTES.nomEdit = null; appuiN = null;
      const r = document.getElementById("n-tel-calque"); if (r) r.innerHTML = "";
      cacherToastN();
      return;
    }
    if (tel) { rendreCalqueTel(); suivreDefilement(); } else placerCalque();
    focusNom();
    if (NOTES.ed && !tel) focusEditeur();
  };
  const allerAvantNotes = A.aller;
  A.aller = (v) => { if (v === "notes" && S.vue !== "notes") NOTES.precedente = S.vue === "fiche" ? "portefeuille" : S.vue; allerAvantNotes(v); };

  /* L'éditeur : le focus, les mentions, les cases. */
  function focusEditeur(champ) {
    const ed = NOTES.ed; if (!ed) return;
    const el = document.getElementById((champ || ed.champ) === "titre" ? "n-titre" : "n-texte") || document.getElementById("n-titre");
    if (!el || document.activeElement === el) return;
    el.focus({ preventScroll: true });
    if (el.tagName === "TEXTAREA" && ed.pos == null) { const p = el.value.length; el.setSelectionRange(p, p); }
    else if (el.tagName === "TEXTAREA" && ed.pos != null) { el.setSelectionRange(ed.pos, ed.pos); ed.pos = null; }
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
    if (JSON.stringify(NOTES.mention) !== avant) majCalque();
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
    majCalque(); majPuces(); planifier(ed);
  }
  function ajouterCase(id) {
    if (!NOTES.ed || NOTES.ed.id !== id) { commencer(id); if (telephone()) { NOTES.ed.lecture = false; rendreCalqueTel(); } else redessiner(); }
    const ed = NOTES.ed, t = document.getElementById("n-texte");
    if (!t) return;
    // La note rouverte pendant que sa dictée se termine : la case va au bout de la note, dans le texte d'après la
    // dictée, que la mise au propre et la pose gardent.
    if (dicteeDe(ed)) {
      const dicte = joindreD(moteur.texteNet(), moteur.texteGris(), moteur.provisoire()), tout = DI.avant + regionD(dicte) + DI.apres;
      DI.apres += !tout.trim() || /\n$/.test(tout) ? "[] " : "\n[] ";
      sauverDictee(); t.value = ed.corps; dessinerDictee();
      return;
    }
    const pos = t.selectionStart ?? t.value.length, debut = t.value.lastIndexOf("\n", pos - 1) + 1;
    const ajout = t.value.slice(debut, pos).trim() || debut === pos && !t.value.slice(debut).trim() ? "[] " : "\n[] ";
    const ici = t.value.slice(debut).match(CASE) ? null : (t.value.slice(debut, pos).trim() ? null : debut);
    if (ici != null) { t.value = t.value.slice(0, ici) + "[] " + t.value.slice(ici); t.setSelectionRange(pos + 3, pos + 3); }
    else { t.value = t.value.slice(0, pos) + ajout + t.value.slice(pos); t.setSelectionRange(pos + ajout.length, pos + ajout.length); }
    ed.corps = t.value; t.focus(); ajuster(t); planifier(ed);
  }

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "n-g-nom") { if (NOTES.nomEdit) NOTES.nomEdit.val = t.value; return; }
    if (t.id === "n-q") {
      NOTES.q = t.value;
      if (telephone()) { $("#n-sections").innerHTML = sectionsTel(); return; }
      const z = $("#n-zone"); if (z && !NOTES.ed) { z.innerHTML = zoneBureau(); placerCalque(); } else if (z) { NOTES.attente = true; }
      return;
    }
    const ed = NOTES.ed;
    if (!ed || (t.id !== "n-texte" && t.id !== "n-titre")) return;
    if (t.id === "n-titre") ed.titre = t.value; else { ed.corps = t.value; verifierMention(t); }
    majPuces(); planifier(ed);
  });
  document.addEventListener("keyup", (e) => { if (e.target.id === "n-texte" && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) verifierMention(e.target); });
  document.addEventListener("click", (e) => { if (e.target.id === "n-texte") verifierMention(e.target); });
  document.addEventListener("keydown", (e) => {
    if (S.vue !== "notes") return;
    const t = e.target, ed = NOTES.ed;
    if (glisse && e.key === "Escape") { e.preventDefault(); finirGlisse(true); if (NOTES.attente) redessiner(); return; }
    if (t.id === "n-g-nom") {
      if (e.key === "Enter") { e.preventDefault(); validerNom(); }
      else if (e.key === "Escape") { e.preventDefault(); NOTES.nomEdit = null; apres(); }
      return;
    }
    if (e.key === "Escape" && NOTES.menuG) { e.preventDefault(); NOTES.menuG = null; telephone() ? rendreCalqueTel() : majCalque(); return; }
    if (e.key === "Escape" && NOTES.sel && !NOTES.feuille) { e.preventDefault(); NOTES.sel = false; NOTES.choisies = []; apres(); return; }
    if (ed && NOTES.mention && t.id === "n-texte") {
      const s = suggestions(telephone() ? 8 : 6);
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && s.length) { e.preventDefault(); NOTES.mention.actif = (NOTES.mention.actif + (e.key === "ArrowDown" ? 1 : s.length - 1)) % s.length; majCalque(); return; }
      if ((e.key === "Enter" || e.key === "Tab") && s.length) { e.preventDefault(); insererMention(NOTES.mention.actif || 0); return; }
      if (e.key === "Escape") { e.preventDefault(); NOTES.mention = null; majCalque(); return; }
    }
    if (ed && t.id === "n-titre" && e.key === "Enter") { e.preventDefault(); const x = document.getElementById("n-texte"); if (x) { x.focus(); x.setSelectionRange(0, 0); } else if (telephone()) A["n-editer"](); return; }
    // Entrée sur une ligne à case continue la liste ; sur une case vide, elle la termine.
    if (ed && t.id === "n-texte" && e.key === "Enter" && !e.shiftKey) {
      const v = t.value, pos = t.selectionStart, debut = v.lastIndexOf("\n", pos - 1) + 1, ligne = v.slice(debut, pos), m = ligne.match(CASE);
      if (!m) return;
      e.preventDefault();
      if (!ligne.slice(m[0].length).trim()) { t.value = v.slice(0, debut) + v.slice(pos); t.setSelectionRange(debut, debut); }
      else { t.value = v.slice(0, pos) + "\n[] " + v.slice(pos); t.setSelectionRange(pos + 4, pos + 4); }
      ed.corps = t.value; ajuster(t); planifier(ed); return;
    }
    if (e.key === "Escape") {
      if (NOTES.panneau || NOTES.feuille) { e.preventDefault(); NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null; telephone() ? rendreCalqueTel() : majCalque(); if (!telephone()) redessiner(); return; }
      if (ed && !telephone()) { e.preventDefault(); const id = ed.id; terminer(); const c = document.querySelector(`[data-carte="${NOTES.choix || id}"]`); if (c) c.focus({ preventScroll: true }); return; }
      if (NOTES.bac) { NOTES.bac = false; NOTES.confVider = false; redessiner(); return; }
      if (NOTES.choix && !telephone()) { NOTES.choix = null; redessiner(); }
    }
    if (e.key === "Enter" && t.matches && t.matches(".n-carte") && !ed) { e.preventDefault(); A["n-editer-carte"](t.dataset.v); }
  });
  // Choisir un nom dans la liste garde le curseur dans le texte.
  document.addEventListener("mousedown", (e) => { if (e.target.closest(".n-sugg, .n-sugg-t, .n-acc")) e.preventDefault(); });
  document.addEventListener("dblclick", (e) => {
    if (S.vue !== "notes" || telephone()) return;
    const c = e.target.closest(".n-carte");
    if (c) { if (!e.target.closest("button, a, input, textarea")) A["n-editer-carte"](c.dataset.v); return; }
    if (e.target.closest(".n-defile") && !e.target.closest(".n-pop, .n-corbeille, .n-bac, .n-filtres, [data-groupe], .n-selbar")) A["n-nouvelle"]();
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
  const DI = { ed: null, avant: "", apres: "", sepA: "", sepB: "", bloque: false, vu: "repos", tic: null, toast: null, toastEd: null };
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
    return `<div class="${tel ? "n-page-texte" : "n-texte-champ"} n-dictee-vue" id="n-dictee-vue">${esc(DI.avant)}${tout ? esc(DI.sepA) : ""}${esc(noir)}${noir && pale ? " " : ""}${pale ? `<span class="n-prov">${esc(pale)}</span>` : ""}${tout ? esc(DI.sepB) : ""}${esc(DI.apres)}</div>`;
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
    clearInterval(DI.tic);
    if (moteur.etat === "ecoute") DI.tic = setInterval(() => { document.querySelectorAll("[data-dictee-micro] .num").forEach((s) => { s.textContent = moteur.minuteur(); }); }, 250);
  }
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
    } else if (!NOTES.ed || NOTES.ed.id !== id) {
      if (!note(id)) return;
      commencer(id); redessiner();
    }
    const ed = NOTES.ed, t = document.getElementById("n-texte");
    if (!ed || !t) return;
    const v = t.value, pos = document.activeElement === t ? t.selectionStart : ed.curseur != null ? Math.min(ed.curseur, v.length) : v.length;
    DI.ed = ed; DI.avant = v.slice(0, pos); DI.apres = v.slice(pos);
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
  const gesteDictee = (b) => /^n-dict/.test(b.dataset.a) || (["n-choisir", "n-editer-carte"].includes(b.dataset.a) && DI.ed && b.dataset.v === DI.ed.id);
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

  /* L'appui long sur une carte de l'iPhone : le menu de la note. Si le doigt bouge ensuite de plus de 10 px, le menu se
     ferme et la note suit le doigt (le glisser, plus bas) ; un mouvement de plus de 10 px avant 450 ms reste un
     défilement. Tant que le doigt tient la note, la liste ne se redessine pas : elle garde l'élément touché. */
  let appuiN = null;
  const vibrer = (ms) => { try { if (navigator.vibrate) navigator.vibrate(ms); } catch (x) { /* rien */ } };
  document.addEventListener("pointerdown", (e) => {
    if (appuiN && appuiN.leve) appuiN = null; // l'appui d'avant est fini : il ne retient plus le clic suivant
    const b = e.target.closest(".n-carte-t .n-ouvrir");
    if (!b || e.pointerType === "mouse" || NOTES.sel || glisse) return;
    const carte = b.closest(".n-carte-t");
    appuiN = { id: b.dataset.v, pid: e.pointerId, carte, x: e.clientX, y: e.clientY, cx: e.clientX, cy: e.clientY, minuteur: setTimeout(() => {
      if (!appuiN) return;
      Object.assign(appuiN, { fait: true, mx: appuiN.cx, my: appuiN.cy });
      NOTES.ctx = appuiN.id; NOTES.feuille = "menu"; NOTES.menuG = null; vibrer(10);
      carte.classList.add("souleve"); rendreCalqueTel();
    }, 450) };
  });
  document.addEventListener("pointermove", (e) => {
    if (!appuiN || e.pointerId !== appuiN.pid) return;
    appuiN.cx = e.clientX; appuiN.cy = e.clientY;
    if (!appuiN.fait) { if (Math.hypot(e.clientX - appuiN.x, e.clientY - appuiN.y) > 10) { clearTimeout(appuiN.minuteur); appuiN = null; } return; }
    if (glisse || appuiN.leve || Math.hypot(e.clientX - appuiN.mx, e.clientY - appuiN.my) <= 10) return;
    const a = appuiN;
    NOTES.feuille = ""; NOTES.ctx = null; rendreCalqueTel();
    a.carte.classList.remove("souleve");
    commencerGlisse({ id: a.id, carte: a.carte, x0: a.x, y0: a.y, pid: a.pid }, e.clientX, e.clientY, true);
  });
  document.addEventListener("pointerup", (e) => {
    if (!appuiN || e.pointerId !== appuiN.pid) return;
    if (!appuiN.fait) { clearTimeout(appuiN.minuteur); appuiN = null; return; }
    // Doigt levé sans bouger : le menu reste ouvert ; la liste reprend ce qui est arrivé.
    if (glisse) return;
    appuiN.leve = true;
    // Le clic que certains navigateurs envoient au doigt levé tomberait sur le fond du menu et le fermerait.
    bloquerClic = true; setTimeout(() => { bloquerClic = false; }, 350);
    if (NOTES.attente) redessiner();
  });
  // Le doigt qui tient une note ne fait pas défiler la liste.
  document.addEventListener("touchmove", (e) => { if (((glisse && glisse.tel) || (appuiN && appuiN.fait && !appuiN.leve)) && e.cancelable) e.preventDefault(); }, { passive: false });

  /* Le glisser (planches « à essayer ») : une note lâchée sur une note libre forme un groupe avec elle, sur un groupe
     (ou une de ses notes) elle y entre, hors de son groupe elle en sort ; ailleurs, elle revient à sa place. Au bureau,
     6 px de mouvement le commencent. La cible d'une note s'allume après 300 ms (une note traversée ne réagit pas),
     celle d'un groupe tout de suite. La liste défile seule à 60 px de ses bords. Échap annule. */
  let glisse = null, prise = null, bloquerClic = false;
  document.addEventListener("pointerdown", (e) => {
    if (S.vue !== "notes" || telephone() || e.pointerType !== "mouse" || e.button !== 0 || glisse || NOTES.sel) return;
    const c = e.target.closest("#n-zone .n-carte[data-carte]");
    if (!c || c.classList.contains("edition") || c.dataset.carte === "neuve" || e.target.closest("button, a, input, textarea")) return;
    prise = { id: c.dataset.carte, carte: c, x0: e.clientX, y0: e.clientY, pid: e.pointerId };
  });
  document.addEventListener("pointermove", (e) => {
    if (prise && !glisse && e.pointerId === prise.pid && Math.hypot(e.clientX - prise.x0, e.clientY - prise.y0) > 6) { const p = prise; prise = null; commencerGlisse(p, e.clientX, e.clientY, false); }
    if (glisse && e.pointerId === glisse.pid) { glisse.x = e.clientX; glisse.y = e.clientY; placerFantome(); viser(); }
  });
  document.addEventListener("pointerup", (e) => { prise = null; if (glisse && e.pointerId === glisse.pid) lacher(); });
  document.addEventListener("pointercancel", (e) => { prise = null; if (glisse && e.pointerId === glisse.pid) { finirGlisse(true); if (NOTES.attente) redessiner(); } if (appuiN && e.pointerId === appuiN.pid) { clearTimeout(appuiN.minuteur); if (!appuiN.fait) appuiN = null; else if (!glisse) { appuiN.leve = true; if (NOTES.attente) redessiner(); } } });
  // Le clic qui suit un glisser ne choisit rien.
  document.addEventListener("click", (e) => { if (bloquerClic) { bloquerClic = false; e.stopPropagation(); e.preventDefault(); } }, true);

  function commencerGlisse(p, x, y, tel) {
    const r = p.carte.getBoundingClientRect(), f = p.carte.cloneNode(true);
    [f, ...f.querySelectorAll("*")].forEach((el) => { el.removeAttribute("data-a"); el.removeAttribute("data-carte"); el.removeAttribute("id"); el.removeAttribute("tabindex"); });
    f.querySelectorAll(".n-outils").forEach((el) => el.remove());
    f.classList.remove("choisie", "souleve", "sonne"); f.classList.add("n-fantome"); f.setAttribute("aria-hidden", "true");
    Object.assign(f.style, { width: p.carte.offsetWidth + "px", left: r.left + "px", top: r.top + "px" });
    document.body.append(f);
    p.carte.classList.add("n-creux");
    if (!tel) { NOTES.panneau = ""; const c = $("#n-calque"); if (c) c.innerHTML = ""; }
    NOTES.menuG = null;
    const g0 = groupeDe(note(p.id));
    glisse = { id: p.id, pid: p.pid, carte: p.carte, f, ox: p.x0 - r.left, oy: p.y0 - r.top, x, y, cand: "", cible: "", dans: "", tel, g0: g0 ? g0.id : "", scroller: tel ? $("#plan") : $("#n-defile") };
    if (appuiN && tel) appuiN.leve = false;
    document.body.classList.add("n-glisse-en-cours");
    const sel = getSelection && getSelection(); if (sel) sel.removeAllRanges();
    placerFantome(); viser();
    glisse.raf = requestAnimationFrame(defileAuto);
  }
  function placerFantome() { const g = glisse; if (g) { g.f.style.left = g.x - g.ox + "px"; g.f.style.top = g.y - g.oy + "px"; } }
  const cibleEl = (v) => document.querySelector(v[0] === "g" ? `[data-groupe="${v.slice(2)}"]` : `[data-carte="${v.slice(2)}"]`);
  // La cible allumée : son contour, et ce qu'en dit un lecteur d'écran.
  function allumer(v) {
    const g = glisse;
    if (!g || g.cible === v) return;
    document.querySelectorAll(".n-vise").forEach((a) => { a.classList.remove("n-vise"); if (a.dataset.ariaAvant != null) { a.setAttribute("aria-label", a.dataset.ariaAvant); delete a.dataset.ariaAvant; } });
    g.cible = v;
    const b = v && cibleEl(v);
    if (!b) return;
    b.classList.add("n-vise");
    b.dataset.ariaAvant = b.getAttribute("aria-label") || "";
    b.setAttribute("aria-label", v[0] === "g" ? "Lâcher pour ajouter à " + nomGroupe(groupe(v.slice(2))) : "Lâcher pour grouper avec " + titreDe(note(v.slice(2))));
    if (g.tel) vibrer(8);
  }
  function viser() {
    const g = glisse;
    if (!g) return;
    const el = document.elementFromPoint(g.x, g.y), zone = el && el.closest(g.tel ? "#n-sections" : "#n-zone");
    const ge = zone && el.closest("[data-groupe]"), gid = ge ? ge.dataset.groupe : "";
    g.dans = gid;
    let v = "";
    if (gid && gid !== g.g0) v = "g:" + gid;
    else if (!gid && zone) { const c = el.closest("[data-carte]"); if (c && c.dataset.carte !== g.id && c.dataset.carte !== "neuve" && !c.classList.contains("n-creux")) v = "n:" + c.dataset.carte; }
    if (v[0] === "g") { clearTimeout(g.vise); g.cand = v; allumer(v); return; }
    if (v[0] === "n") {
      if (g.cand === v) return;
      g.cand = v; clearTimeout(g.vise); allumer("");
      g.vise = setTimeout(() => { if (glisse === g && g.cand === v) allumer(v); }, 300);
      return;
    }
    g.cand = ""; clearTimeout(g.vise); allumer("");
  }
  function defileAuto() {
    const g = glisse;
    if (!g) return;
    const l = g.scroller;
    if (l) {
      const r = l.getBoundingClientRect(), haut = r.top + (g.tel ? 54 : 0), bas = r.bottom - (g.tel ? 84 : 0);
      let v = 0;
      if (g.y < haut + 60) v = -Math.ceil((haut + 60 - g.y) / 5);
      else if (g.y > bas - 60) v = Math.ceil((g.y - (bas - 60)) / 5);
      if (v) { v = Math.max(-14, Math.min(14, v)); const avant = l.scrollTop; l.scrollTop = avant + v; if (l.scrollTop !== avant) viser(); }
    }
    g.raf = requestAnimationFrame(defileAuto);
  }
  // La fin du glisser ; retour : la carte revient à sa place, sans rien changer.
  function finirGlisse(retour) {
    const g = glisse;
    if (!g) return;
    allumer("");
    glisse = null; clearTimeout(g.vise); cancelAnimationFrame(g.raf);
    if (g.tel) appuiN = null;
    document.body.classList.remove("n-glisse-en-cours");
    const carte = g.carte.isConnected ? g.carte : document.querySelector(`[data-carte="${g.id}"]`);
    const fin = () => { g.f.remove(); if (carte) carte.classList.remove("n-creux"); };
    if (retour && carte && g.f.animate && !matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const r = carte.getBoundingClientRect(), a = g.f.getBoundingClientRect();
      const an = g.f.animate([{}, { transform: `translate(${r.left - a.left}px, ${r.top - a.top}px)` }], { duration: 180, easing: "ease-out" });
      an.onfinish = fin;
    } else fin();
  }
  function lacher() {
    const g = glisse;
    if (!g) return;
    const v = g.cible, src = g.id, sortie = g.g0 && g.dans !== g.g0;
    finirGlisse(!v && !sortie);
    bloquerClic = true; setTimeout(() => { bloquerClic = false; }, 0);
    if (v[0] === "n") return gesteG(() => creerGroupe([v.slice(2), src], v.slice(2)));
    if (v[0] === "g") return gesteG(() => entrer(src, v.slice(2)));
    if (sortie) return gesteG(() => sortir(src));
    if (NOTES.attente) redessiner();
  }

  /* Les gestes sur les groupes : chacun montre le toast avec « Annuler » (8 s) ; seul le dernier s'annule. */
  const apres = () => { redessiner(); if (telephone()) rendreCalqueTel(); setTimeout(() => { NOTES.accueil = null; }, 600); };
  const gesteG = (travail) => travail().catch((e) => toast(e.message)).finally(apres);
  const nomPropose = (id) => (decouper(note(id) || { texte: "" }).titre || "").slice(0, 80);
  async function creerGroupe(ids, cible) {
    const nom = nomPropose(cible), r = await GR.creer({ notes: ids, nom });
    integrerTout(r);
    const g = r.groupe;
    if (!g) return;
    NOTES.nomEdit = { id: g.id, val: nom, choisir: true };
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
    NOTES.accueil = gid;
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
  async function supprimerGroupe(gid) {
    const ids = membres(gid).map((n) => n.id);
    integrerTout(await GR.corbeille(gid));
    if (ids.includes(NOTES.choix)) NOTES.choix = null;
    toastN("Groupe supprimé", () => gesteG(async () => { for (const id of ids) integrerTout(await API.restaurerNote(id)); }), 8000);
  }
  // Une erreur au milieu : celles déjà jetées gardent leur « Annuler », puis l'erreur s'affiche.
  async function jeterChoisies(ids) {
    const jetees = [];
    try {
      for (const id of ids) { const n = noteDe(await API.mettreNoteCorbeille(id)); if (n) integrer(n); jetees.push(id); }
    } finally {
      if (jetees.length) toastN(jetees.length > 1 ? jetees.length + " notes mises à la corbeille" : "Note mise à la corbeille", () => gesteG(async () => { for (const id of jetees) integrerTout(await API.restaurerNote(id)); }), 8000);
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
    GR.modifier(gid, champs).then((r) => { if (r && r.groupe) integrerGroupe(r.groupe); }).catch((e) => {
      const ici = groupe(gid);
      if (ici) for (const k in avant) if (ici[k] === champs[k]) ici[k] = avant[k];
      apres();
      toast(e.message);
    });
  }
  // Un clic hors du menu d'un groupe le ferme.
  document.addEventListener("click", (e) => {
    if (!NOTES.menuG || e.target.closest(".n-g-pop, .n-g-menu, [data-a='n-g-menu'], [data-a='n-g-menu-fermer']")) return;
    NOTES.menuG = null;
    if (telephone()) rendreCalqueTel(); else majCalque();
  });
  document.addEventListener("contextmenu", (e) => { if (e.target.closest(".n-carte-t")) e.preventDefault(); });

  /* La corbeille de l'iPhone : une ligne glissée à gauche se supprime, à droite elle revient. */
  let glisseN = null;
  document.addEventListener("pointerdown", (e) => {
    const g = e.target.closest(".n-glisse");
    if (!g || e.target.closest("button")) return;
    glisseN = { g, id: g.dataset.glisse, x: e.clientX, y: e.clientY, dx: 0, ligne: g.querySelector(".n-glisse-ligne") };
  });
  document.addEventListener("pointermove", (e) => {
    if (!glisseN) return;
    const dx = e.clientX - glisseN.x;
    if (!glisseN.parti && Math.abs(e.clientY - glisseN.y) > Math.abs(dx)) { glisseN = null; return; }
    glisseN.parti = true; glisseN.dx = dx;
    glisseN.ligne.style.transition = "none"; glisseN.ligne.style.transform = `translateX(${dx}px)`;
    glisseN.g.classList.toggle("gauche", dx < 0);
  });
  document.addEventListener("pointerup", () => {
    if (!glisseN) return;
    const { dx, id, ligne } = glisseN; glisseN = null;
    ligne.style.transition = ""; ligne.style.transform = "";
    if (dx < -90) A["n-effacer"](id); else if (dx > 90) A["n-remettre"](id);
  });

  /* L'aller-retour avec une fiche (étape 2, maquette « Aller-retour entre la fiche et l'espace Notes ») : une carte du
     panneau ouvre sa note, « Voir les … notes » ouvre l'espace filtré sur la fiche ; « ← Nom » y ramène, au même endroit. */
  window.notesDepuisFiche = (fiche, id, n) => {
    terminer(true);
    const plan = $("#plan");
    NOTES.retour = { ...fiche, y: plan ? plan.scrollTop : 0 };
    NOTES.cible = id ? null : { genre: fiche.genre, cible: fiche.cible, nom: fiche.nom };
    NOTES.q = ""; NOTES.filtre = ""; NOTES.choix = null; NOTES.panneau = ""; NOTES.bac = false; NOTES.ouverte = null; NOTES.feuille = "";
    if (n) integrer(n);
    if (id && !telephone()) NOTES.choix = id;
    A.aller("notes");
    if (!id) return;
    if (telephone()) {
      if (!note(id)) return;
      commencer(id); NOTES.ouverte = id; NOTES.ed.lecture = !dicteeDe(NOTES.ed);
      rendreCalqueTel();
      anim("#n-tel-calque .n-page", { x: ["100%", "0%"] }, { duration: 0.42, ease: [0.32, 0.72, 0, 1] });
      return;
    }
    // Au bureau : la note choisie au milieu de la toile, un halo l'accueille.
    const c = document.querySelector(`.n-carte[data-carte="${id}"]`);
    if (!c) return;
    c.scrollIntoView({ block: "center", inline: "center" });
    c.classList.add("n-accueil");
    c.addEventListener("animationend", () => c.classList.remove("n-accueil"), { once: true });
    c.focus({ preventScroll: true });
    placerCalque();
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
    NOTES.choisies = NOTES.choisies.includes(id) ? NOTES.choisies.filter((x) => x !== id) : [...NOTES.choisies, id];
    redessiner();
  }
  const ouvrirFiche = (v) => {
    const [genre, cible] = v.split("|");
    terminer(true);
    NOTES.ouverte = null; NOTES.feuille = "";
    if (genre === "bien" && bienDe(cible)) return A.ouvrir(cible);
    if (genre === "client" && RECHERCHES.some((r) => r.id === cible)) { S.ouverte = cible; return A.aller("recherches"); }
  };
  Object.assign(A, {
    "n-nouvelle": () => {
      commencer("neuve", "titre");
      if (telephone()) { NOTES.ouverte = "neuve"; NOTES.ed.lecture = false; rendreCalqueTel(); anim("#n-tel-calque .n-page", { x: ["100%", "0%"] }, { duration: 0.42, ease: [0.32, 0.72, 0, 1] }); setTimeout(() => focusEditeur("titre"), 30); return; }
      const d = $("#n-defile"); if (d) d.scrollTop = 0;
      redessiner(); focusEditeur("titre");
    },
    "n-fond": (v, el, e) => {
      if (e && e.target.closest(".n-carte, .n-pop, .n-filtres, .n-corbeille, .n-bac, .n-selbar, input")) return;
      if (NOTES.ed) terminer(true);
      if (NOTES.choix || NOTES.panneau || NOTES.bac) { NOTES.choix = null; NOTES.panneau = ""; NOTES.bac = false; NOTES.confVider = false; }
      redessiner();
    },
    "n-choisir": (id, el, e) => {
      if (NOTES.sel) return cocher(id);
      if (e && e.target.closest("input, textarea, a")) return;
      if (NOTES.ed && NOTES.ed.id === id) return;
      const n = note(id);
      if (n && rappelEchu(n)) finirRappel(id);
      // La note dont la dictée se termine se rouvre avec elle (le texte dicté, la puce, le choix).
      if (repriseDictee(id)) { commencer(id); NOTES.bac = false; redessiner(); return; }
      if (NOTES.choix === id && !NOTES.ed) return;
      if (NOTES.ed) terminer(true);
      NOTES.choix = id; NOTES.panneau = ""; NOTES.bac = false;
      redessiner();
    },
    "n-editer-carte": (id) => { if (!note(id)) return; commencer(id); redessiner(); focusEditeur(); },
    "n-panneau": (v) => {
      if (v === "rappel" && NOTES.choix) { const n = note(NOTES.choix); if (n && rappelEchu(n) && NOTES.panneau !== "cal") return finirRappel(NOTES.choix); }
      NOTES.panneau = NOTES.panneau === v ? "" : v; NOTES.mention = null;
      if (NOTES.ed) { majCalque(); const c = document.querySelector(`[data-carte="${NOTES.choix}"] .n-outils`); if (c) c.querySelectorAll(".n-ic[aria-expanded]").forEach((b) => { const on = b.dataset.v === "rappel" ? NOTES.panneau === "rappel" || NOTES.panneau === "cal" : NOTES.panneau === b.dataset.v; b.classList.toggle("actif", on); b.setAttribute("aria-expanded", on); }); }
      else redessiner();
    },
    "n-filtre": (v) => { NOTES.filtre = NOTES.filtre === v ? "" : v; NOTES.choix = null; NOTES.panneau = ""; if (telephone()) { redessiner(); } else redessiner(); },
    "n-plein": () => { NOTES.plein = !NOTES.plein; document.querySelector(".app").classList.toggle("notes-plein", NOTES.plein); const b = document.querySelector('[data-a="n-plein"]'); if (b) { const t = NOTES.plein ? "Afficher le menu" : "Plein écran"; b.setAttribute("aria-label", t); b.title = t; b.setAttribute("aria-pressed", NOTES.plein); b.innerHTML = IC.plein(NOTES.plein); } setTimeout(() => { if (!NOTES.ed) redessiner(); }, 460); },
    "n-case": (v) => { const [id, i] = v.split("|"); basculerCase(id, +i); },
    "n-ajouter-case": (id) => ajouterCase(id === "neuve" && NOTES.ed ? NOTES.ed.id : id),
    "n-rappel": (id) => {
      const n = note(id);
      if (n && rappelEchu(n)) return finirRappel(id);
      if (telephone()) { NOTES.feuille = "rappel"; if (!NOTES.ouverte) NOTES.ctx = id; rendreCalqueTel(); return; }
      NOTES.choix = id; NOTES.panneau = "rappel"; if (NOTES.ed && NOTES.ed.id !== id) terminer(true);
      NOTES.ed ? majCalque() : redessiner();
    },
    "n-rappel-choix": (i) => {
      const id = NOTES.ouverte || NOTES.ctx || NOTES.choix, [, , calc] = choixRappel()[+i], t = calc();
      NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null;
      geste(async () => { await regler(id, t); toastN("Rappel : " + libelleRappel(t).toLowerCase()); }).then(() => telephone() && rendreCalqueTel());
      telephone() ? rendreCalqueTel() : majCalque();
    },
    "n-rappel-retirer": () => {
      const id = NOTES.ouverte || NOTES.ctx || NOTES.choix;
      NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null;
      geste(() => retirerRappel(id)).then(() => telephone() && rendreCalqueTel());
      telephone() ? rendreCalqueTel() : majCalque();
    },
    "n-cal": () => { const id = NOTES.ouverte || NOTES.ctx || NOTES.choix; ouvrirCal(id); if (telephone()) { NOTES.feuille = "cal"; rendreCalqueTel(); } else { NOTES.panneau = "cal"; majCalque(); } },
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
      const id = NOTES.ouverte || NOTES.ctx || NOTES.choix;
      NOTES.panneau = ""; NOTES.feuille = ""; NOTES.cal = null; NOTES.ctx = null;
      geste(async () => { await regler(id, t); toastN("Rappel " + libelleRappel(t)); }).then(() => telephone() && rendreCalqueTel());
      telephone() ? rendreCalqueTel() : majCalque();
    },
    "n-epingler": (id) => {
      NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null;
      geste(async () => { id = await existante(id); if (!id) return; const n = note(id); await changer(id, { epinglee: !(n && n.epinglee_le) }); }).then(() => telephone() && rendreCalqueTel());
      telephone() ? rendreCalqueTel() : majCalque();
    },
    "n-dupliquer": (id) => {
      NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null;
      geste(async () => { id = await existante(id); if (!id) return; await dupliquer(id); if (telephone()) toastN("Note dupliquée"); }).then(() => telephone() && rendreCalqueTel());
      telephone() ? rendreCalqueTel() : majCalque();
    },
    "n-supprimer": (id) => {
      if (telephone() && NOTES.ouverte) { const ed = NOTES.ed; NOTES.ed = null; NOTES.ouverte = null; NOTES.feuille = ""; rendreCalqueTel(); if (ed && ed.id !== "neuve") geste(async () => { await envoyer(ed); await jeter(ed.id); }); return; }
      NOTES.ctx = null; mettreALaCorbeille(id);
      if (telephone()) rendreCalqueTel();
    },
    "n-bac": () => { if (telephone()) { NOTES.feuille = "corbeille"; NOTES.confVider = false; rendreCalqueTel(); return; } NOTES.bac = !NOTES.bac; NOTES.confVider = false; NOTES.choix = null; NOTES.panneau = ""; terminer(true); redessiner(); },
    "n-vider": () => { NOTES.confVider = true; telephone() ? rendreCalqueTel() : redessiner(); },
    "n-vider-non": () => { NOTES.confVider = false; telephone() ? rendreCalqueTel() : redessiner(); },
    "n-vider-oui": () => {
      const ids = NOTES.corbeille.map((n) => n.id);
      NOTES.confVider = false;
      geste(async () => { for (const id of ids) { await API.effacerNote(id); retirer(id); } }).then(() => telephone() && rendreCalqueTel());
    },
    "n-remettre": (id) => geste(async () => integrer(noteDe(await API.restaurerNote(id)))).then(() => telephone() && rendreCalqueTel()),
    "n-effacer": (id) => geste(async () => { await API.effacerNote(id); retirer(id); }).then(() => telephone() && rendreCalqueTel()),
    "n-mention": (i) => insererMention(+i),
    "n-fiche": (v) => ouvrirFiche(v),
    "n-retour-fiche": () => retourFiche(),
    "n-alix": (id) => { const n = note(id); if (n && alixCree(n)) toastN(origineAlix(n)); },
    "n-toast-annuler": () => { const f = annulerN; cacherToastN(); if (f) f(); },
    // L'iPhone
    "n-gestion": () => A.aller(NOTES.precedente && NOTES.precedente !== "notes" ? NOTES.precedente : "portefeuille"),
    "n-ouvrir": (id) => {
      if (appuiN && appuiN.fait) { appuiN = null; return; }
      if (NOTES.sel) return cocher(id);
      const n = note(id); if (!n) return;
      if (rappelEchu(n)) finirRappel(id);
      commencer(id); NOTES.ouverte = id; NOTES.ed.lecture = !dicteeDe(NOTES.ed);
      rendreCalqueTel();
      anim("#n-tel-calque .n-page", { x: ["100%", "0%"] }, { duration: 0.42, ease: [0.32, 0.72, 0, 1] });
    },
    "n-editer": () => { const ed = NOTES.ed; if (!ed) return; ed.lecture = false; const p = $("#n-tel-calque .n-page-defile"), y = p ? p.scrollTop : 0; rendreCalqueTel(); const q = $("#n-tel-calque .n-page-defile"); if (q) q.scrollTop = y; focusEditeur("texte"); },
    "n-ok": () => { const a = document.activeElement; if (a && a.blur) a.blur(); const ed = NOTES.ed; if (ed) { envoyer(ed); ed.lecture = true; NOTES.mention = null; rendreCalqueTel(); } },
    "n-fermer": () => {
      const page = $("#n-tel-calque .n-page");
      terminer(true); NOTES.ouverte = null; NOTES.feuille = "";
      // Venue d'une fiche : le retour y ramène (maquette « Aller-retour entre la fiche et l'espace Notes »).
      const fin = NOTES.retour ? () => { rendreCalqueTel(); retourFiche(); } : () => { rendreCalqueTel(); redessiner(); };
      const a = page && anim(page, { x: ["0%", "100%"] }, { duration: 0.32, ease: [0.4, 0, 1, 1] }, true);
      if (a && a.then) a.then(fin); else fin();
    },
    "n-menu": () => { NOTES.feuille = NOTES.feuille === "menu" ? "" : "menu"; rendreCalqueTel(); },
    "n-menu-fermer": () => { NOTES.feuille = ""; NOTES.ctx = null; appuiN = null; redessiner(); rendreCalqueTel(); },
    "n-feuille": (v) => { if (v === "rappel") { const id = NOTES.ouverte || NOTES.ctx, n = note(id); if (n && rappelEchu(n)) { NOTES.feuille = ""; NOTES.ctx = null; rendreCalqueTel(); return finirRappel(id); } } NOTES.feuille = v; rendreCalqueTel(); },
    "n-feuille-fermer": () => { NOTES.feuille = ""; NOTES.ctx = null; NOTES.confVider = false; rendreCalqueTel(); redessiner(); },
    // Les groupes
    "n-disposition": (v) => {
      if (v !== "pleine" && v !== "parmi" || NOTES.disposition === v) return;
      NOTES.disposition = v; redessiner();
      GR.disposition(v).catch((e) => toast(e.message));
    },
    "n-g-plier": (gid) => { const g = groupe(gid); if (!g) return; validerNom(); NOTES.menuG = null; changerGroupe(gid, { plie: !g.plie }); },
    "n-g-teinte": (v) => { const [gid, i] = v.split("|"); NOTES.menuG = null; changerGroupe(gid, { teinte: +i }); },
    "n-g-menu": (gid) => {
      if (NOTES.nomEdit) validerNom();
      NOTES.menuG = NOTES.menuG && NOTES.menuG.id === gid ? null : { id: gid, conf: false };
      NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null;
      if (telephone()) rendreCalqueTel(); else redessiner();
    },
    "n-g-menu-fermer": () => { NOTES.menuG = null; rendreCalqueTel(); },
    "n-g-renommer": (gid) => { const g = groupe(gid); if (!g) return; NOTES.menuG = null; NOTES.nomEdit = { id: gid, val: g.nom || "", choisir: true }; apres(); },
    "n-g-degrouper": (gid) => { NOTES.menuG = null; gesteG(() => degrouper(gid)); },
    "n-g-supprimer": (gid) => { NOTES.menuG = { id: gid, conf: true }; telephone() ? rendreCalqueTel() : majCalque(); },
    "n-g-conf-non": () => { NOTES.menuG = null; telephone() ? rendreCalqueTel() : majCalque(); },
    "n-g-supprimer-oui": (gid) => { NOTES.menuG = null; gesteG(() => supprimerGroupe(gid)); },
    "n-g-entrer": (v) => { const [id, gid] = v.split("|"); NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null; gesteG(() => entrer(id, gid)); },
    "n-g-nouveau": (id) => { NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null; gesteG(async () => { id = await existante(id); if (id) await creerGroupe([id], id); }); },
    "n-g-avec": (v) => { const [id, x] = v.split("|"); NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null; gesteG(async () => { const src = await existante(id); if (src) await creerGroupe([x, src], x); }); },
    "n-g-retirer": (id) => { NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null; gesteG(() => sortir(id)); },
    // La sélection multiple : « Groupe » au bureau, « Sélectionner » sur l'iPhone ; « Grouper » ou la corbeille.
    "n-sel": () => {
      NOTES.sel = !NOTES.sel; NOTES.choisies = [];
      if (NOTES.sel) { terminer(true); NOTES.choix = null; NOTES.panneau = ""; NOTES.menuG = null; NOTES.feuille = ""; NOTES.ctx = null; }
      apres();
    },
    "n-sel-tout": () => { const t = toutesTel(); NOTES.choisies = NOTES.choisies.length === t.length ? [] : t; redessiner(); },
    "n-sel-grouper": () => { const ids = [...NOTES.choisies]; if (!ids.length) return; NOTES.sel = false; NOTES.choisies = []; gesteG(() => creerGroupe(ids, ids[0])); },
    "n-sel-jeter": () => { const ids = [...NOTES.choisies]; if (!ids.length) return; NOTES.sel = false; NOTES.choisies = []; gesteG(() => jeterChoisies(ids)); },
    "n-arobase": () => {
      const ed = NOTES.ed; if (!ed) return;
      if (ed.lecture) A["n-editer"]();
      const t = document.getElementById("n-texte"); if (!t) return;
      const pos = t.selectionStart ?? t.value.length, avant = t.value.slice(0, pos), espace = avant && !/\s$/.test(avant) ? " " : "";
      t.value = avant + espace + "@" + t.value.slice(pos);
      t.focus(); t.setSelectionRange(pos + espace.length + 1, pos + espace.length + 1);
      ed.corps = t.value; verifierMention(t); ajuster(t);
    },
  });

  // Les outils que partage le panneau Notes des fiches (app/notes-fiches.js).
  window.OUTILS_NOTES = { decouper, lisible, nomDe, repertoire, versMarqueurs, tri, rappelDe, rappelDu, rappelEchu, libelleRappel, libelleNote, alixCree, integrer, noteDe, ts, deux, toastN, IC, svg, P_CLOCHE, P_EPINGLE, telephone, CASE };

  // Les notes se lisent dès l'arrivée : le menu montre leur nombre, et le point d'un rappel échu.
  charger();
})();
