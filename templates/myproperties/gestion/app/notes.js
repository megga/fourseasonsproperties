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
// de la note et la sélection multiple font de même sans glisser. Les routes : gestion/notes.mjs (contrat de l'étape
// des groupes).
//
// La toile libre (V2.11.0, docs/myproperties/notes-toile-libre.md) : au bureau, chaque note a sa place sur la toile,
// Greg la déplace, la redimensionne, zoome et range ; l'iPhone garde ses deux colonnes.

(() => {
  const NOTES = {
    liste: [], corbeille: [], rev: 0, charge: false, enCharge: false, erreur: "",
    q: "", filtre: "",
    choix: null, ed: null, panneau: "", cal: null, mention: null,
    bac: false, confVider: false, plein: false, attente: false, ordre: [],
    ouverte: null, feuille: "", ctx: null, precedente: "portefeuille",
    // Venue d'une fiche (étape 2) : retour, la fiche où revenir { genre, cible, nom, y } ; cible, le filtre sur elle.
    retour: null, cible: null, depuisFiche: null,
    // Les groupes (étape des groupes, 14.12.2026) : les groupes actifs, la sélection multiple, le nom en cours
    // d'écriture { id, val, choisir }, le menu d'un groupe { id, conf, r }. La vue de la toile : NOTES.vue (plus bas).
    groupes: [], sel: false, choisies: [], nomEdit: null, menuG: null, ordreG: [],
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
    // La place sur la toile : celle en route vers le serveur l'emporte ; une réponse sans place garde celle connue.
    const p = PLACES.get(n.id);
    if (p) Object.assign(n, { x: p.x, y: p.y, w: p.w, h: p.h });
    else if (garde && !placee(n) && placee(garde)) Object.assign(n, { x: garde.x, y: garde.y, w: garde.w, h: garde.h });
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
    const p = PLACES_G.get(g.id);
    if (p) Object.assign(g, { px: p.px, py: p.py });
    else if (garde && !Number.isFinite(g.px) && Number.isFinite(garde.px)) Object.assign(g, { px: garde.px, py: garde.py });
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
  let enVol = false, toileLue = 0;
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
      // Une note inconnue, sans place, arrivée pendant que la toile est ouverte (la relecture précédente l'était déjà,
      // moins de 3 s avant) : elle se pose en haut à droite de la vue. À l'ouverture, elle se pose comme « Ranger ».
      const ouverte = S.vue === "notes" && !telephone();
      if (ouverte && Date.now() - toileLue < 3000) arrivees.forEach((n) => { if (!note(n.id) && !n.supprimee_le && !placee(n)) ARRIVEES.add(n.id); });
      // Les écritures de cet écran reviennent ici déjà connues : rien à redessiner pour elles.
      const nouvelles = arrivees.filter(integrer).length + groupes.filter(integrerGroupe).length;
      if (window.notesArrivees) notesArrivees(arrivees);
      NOTES.rev = plusGrande;
      toileLue = ouverte ? Date.now() : 0;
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
        const b = ed.brouillon, place = placee(b) ? { x: borne(b.x, "x"), y: borne(b.y, "y"), w: borne(largeurN(b), "w"), h: borne(b.h || NOTE_H, "h") } : null;
        const n = noteDe(await API.creerNote({ texte, cle: ed.cle, ...(ed.liens ? { liens: ed.liens } : {}), ...(place || {}) }, garder));
        if (!n) return;
        // La note neuve affichée n'est celle de cette écriture que si aucune autre « Nouvelle note » s'écrit (une note
        // neuve fermée pendant sa dictée, puis une autre ouverte avant la pose).
        const montree = NOTES.ed === ed || !(NOTES.ed && NOTES.ed.id === "neuve");
        ed.id = n.id; ed.version = n.version; ed.base = n.texte; ed.brouillon = null;
        // Un serveur qui n'a pas gardé la place : elle repart par PUT /notes/places.
        if (place && !placee(n)) { Object.assign(n, place); envoyerPlaces([n]); }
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
    // Au bureau, la copie se pose 32 px plus bas et à droite, de la même taille.
    const place = placee(n) && !telephone() ? { x: borne(n.x + 32, "x"), y: borne(n.y + 32, "y"), w: borne(largeurN(n), "w"), h: borne(n.h || hauteurN(n), "h") } : null;
    const c = noteDe(await API.creerNote({ texte: n.texte, cle: "g" + (crypto.randomUUID ? crypto.randomUUID() : Date.now()), ...(place || {}) }));
    if (c && place && !placee(c)) { Object.assign(c, place); envoyerPlaces([c]); }
    integrer(c);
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

  /* Ce qui est commun aux deux écrans : les filtres, la recherche, les puces, le corps d'une note. */
  const FILTRES = [["rappel", "Avec rappel"], ["bien", "Biens"], ["client", "Clients"]];
  // Liée à une fiche : un lien actif vers elle (comme ?bien= et ?client= du serveur), ou la note en cours d'écriture.
  const lieeA = (n, c) => (n.liens || []).some((l) => !l.detache_le && l.genre === c.genre && l.cible === c.cible) || !!(NOTES.ed && NOTES.ed.id === n.id);
  // Les notes que l'écran compte : celles de la fiche quand il est filtré sur elle, toutes sinon (sous-titre, puces, bas).
  const comptees = () => (NOTES.cible ? affichees().filter((x) => lieeA(x, NOTES.cible)) : affichees());
  const sousFiltre = () => { const n = comptees().length; return `Filtré sur ${esc(NOTES.cible.nom)}, ${n} ${n > 1 ? "notes" : "note"}`; };
  const dansFiltre = (n, f) => (f === "rappel" ? !!rappelDe(n) : liensDe(n).some((l) => l.genre === f));
  function visibles() {
    const q = sansAccent(NOTES.q.trim());
    return affichees().filter((n) => (!NOTES.cible || lieeA(n, NOTES.cible)) && (!NOTES.filtre || dansFiltre(n, NOTES.filtre))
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

  /* L'écran du bureau : la toile libre de la maquette « Notes, version bureau » (V2.11.0). Chaque note a sa place
     (x, y, largeur, hauteur), gardée au serveur à la fin d'un geste (PUT /notes/places, docs/myproperties/
     notes-toile-libre.md) ; chaque groupe plié, celle de sa pile (px, py). La vue (x, y, zoom) reste dans ce navigateur.
     Un groupe déplié : un cadre teinté à 22 px autour de ses notes, son en-tête 36 px au-dessus ; plié, une pile. */
  function colonnes(l, largeur, min, ecart, estimer) {
    const nb = Math.max(1, Math.floor((largeur + ecart) / (min + ecart)));
    const cols = Array.from({ length: nb }, () => ({ h: 0, l: [] }));
    l.forEach((n) => { const c = cols.reduce((a, b) => (b.h < a.h ? b : a)); c.l.push(n); c.h += estimer(n); });
    return cols.map((c) => c.l);
  }
  const estimerBureau = (n) => { const d = decouper(n); return 80 + d.lignes.reduce((s, l) => s + 22 * Math.max(1, Math.ceil(l.length / 26)), 0) + (liensDe(n).length || rappelDe(n) || alixCree(n) ? 34 : 0) + (n.ajouts || []).length * 70; };
  const NOTE_W = 260, NOTE_H = 200, PAD_G = 22, PILE_W = 264, PILE_H = 80, Z_MIN = 0.25, Z_MAX = 2, CLE_VUE = "fsp-notes-vue";
  // Les bornes du contrat de la toile : au-delà, le serveur refuse (400).
  const BORNES = { x: [-1000000, 1000000], y: [-1000000, 1000000], px: [-1000000, 1000000], py: [-1000000, 1000000], w: [160, 1200], h: [100, 6000] };
  const borne = (v, c) => Math.max(BORNES[c][0], Math.min(BORNES[c][1], Math.round(v)));
  const placee = (n) => !!n && Number.isFinite(n.x) && Number.isFinite(n.y);
  // La hauteur d'une note : celle mesurée à l'écran (son texte peut dépasser la hauteur donnée), sinon une estimation.
  const HAUTS = new Map();
  const largeurN = (n) => n.w || NOTE_W;
  const hauteurN = (n) => HAUTS.get(n.id) || n.h || estimerBureau(n);
  function lireVue() {
    try { const v = JSON.parse(localStorage.getItem(CLE_VUE)); if (v && Number.isFinite(v.x) && Number.isFinite(v.y) && v.z >= Z_MIN && v.z <= Z_MAX) return { x: v.x, y: v.y, z: v.z }; } catch (e) { /* rien */ }
    return { x: 0, y: 36, z: 1 };
  }
  NOTES.vue = lireVue();
  let attenteVue;
  const ecrireVue = () => { clearTimeout(attenteVue); attenteVue = 0; try { localStorage.setItem(CLE_VUE, JSON.stringify(NOTES.vue)); } catch (e) { /* rien */ } };
  const garderVue = () => { clearTimeout(attenteVue); attenteVue = setTimeout(ecrireVue, 250); };
  addEventListener("pagehide", () => { if (attenteVue) ecrireVue(); });

  // Les places en route vers le serveur : une relecture ou une réponse plus ancienne ne les défait pas (integrer).
  const PLACES = new Map(), PLACES_G = new Map();
  function envoyerPlaces(ns, gs) {
    const notes = [], groupes = [];
    (ns || []).forEach((n) => {
      if (!n || !n.id || n.id === "neuve" || !placee(n)) return;
      const p = { id: n.id, x: borne(n.x, "x"), y: borne(n.y, "y"), w: borne(largeurN(n), "w"), h: borne(n.h || hauteurN(n), "h") };
      Object.assign(n, p); PLACES.set(n.id, p); notes.push(p);
    });
    (gs || []).forEach((g) => {
      if (!g || !Number.isFinite(g.px) || !Number.isFinite(g.py)) return;
      const p = { id: g.id, px: borne(g.px, "px"), py: borne(g.py, "py") };
      Object.assign(g, p); PLACES_G.set(g.id, p); groupes.push(p);
    });
    // 500 éléments au plus par appel (contrat).
    const tout = [...notes.map((p) => ["notes", p]), ...groupes.map((p) => ["groupes", p])], lots = [];
    for (let i = 0; i < tout.length; i += 500) {
      const l = tout.slice(i, i + 500), corps = {};
      l.forEach(([k, p]) => { (corps[k] || (corps[k] = [])).push(p); });
      lots.push(corps);
    }
    if (!lots.length) return Promise.resolve();
    // La réponse avance la révision des notes et des groupes : ce qu'elle apporte d'autre que la place (un groupe,
    // un texte changés ailleurs entre-temps) ne reviendra pas par la relecture, l'écran se redessine donc ici.
    const autre = (a, b, cles) => !!a && cles.some((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null));
    return Promise.all(lots.map((c) => API.notesPlaces(c).then((r) => {
      let change = false;
      (r && r.notes || []).forEach((n) => { const a = note(n.id); if (integrer(n) && autre(a, n, ["texte", "groupe", "epinglee_le", "rappel", "supprimee_le"])) change = true; });
      (r && r.groupes || []).forEach((g) => { const a = groupe(g.id); if (integrerGroupe(g) && autre(a, g, ["nom", "teinte", "plie", "defait_le"])) change = true; });
      if (change && S.vue === "notes") redessiner();
    })))
      .catch((e) => toast(e.message))
      .finally(() => {
        notes.forEach((p) => { if (PLACES.get(p.id) === p) PLACES.delete(p.id); });
        groupes.forEach((p) => { if (PLACES_G.get(p.id) === p) PLACES_G.delete(p.id); });
      });
  }
  // Une place posée mais pas encore envoyée : la relecture ne la défait pas (integrer), envoyerPlaces la remplace.
  const reserver = (n) => { if (n && placee(n)) PLACES.set(n.id, { id: n.id, x: n.x, y: n.y, w: largeurN(n), h: n.h || Math.round(hauteurN(n)) }); };
  // Une place qui accompagne un changement de groupe part après lui : la réponse des places, plus récente, ne
  // défait pas le groupe encore en route.
  function placesApres(travail, ids) {
    if (telephone()) return travail();
    ids.forEach((id) => reserver(note(id)));
    return Promise.resolve().then(travail).finally(() => envoyerPlaces(ids.map(note)));
  }
  // Une note arrivée par la relecture pendant que la toile est ouverte (Alix, un autre onglet) se pose en haut à droite.
  const ARRIVEES = new Set();

  /* Ce que la toile montre : les notes (celles de la fiche seulement quand l'écran est filtré sur elle), les groupes
     dépliés en cadres, les pliés en piles. La recherche et les filtres pâlissent les autres notes ; un groupe qui a
     une note trouvée se déplie, et compte ses notes trouvées. */
  const vuesDe = (gid) => affichees().filter((n) => n.groupe === gid && (!NOTES.cible || lieeA(n, NOTES.cible)));
  function scene() {
    const filtre = filtreActif(), vis = new Set(visibles().map((n) => n.id));
    if (NOTES.ed) vis.add(NOTES.ed.id);
    let ns = affichees().filter((n) => !NOTES.cible || lieeA(n, NOTES.cible));
    if (NOTES.ed && NOTES.ed.id === "neuve" && NOTES.ed.brouillon) ns = [...ns, NOTES.ed.brouillon];
    const groupes = [];
    NOTES.groupes.forEach((g) => {
      const tous = ns.filter((n) => n.groupe === g.id);
      if (!tous.length) return;
      const trouvees = tous.filter((n) => vis.has(n.id));
      if (filtre && !trouvees.length) return groupes.push({ g, notes: tous, tous, plie: false, filtre, pale: true });
      groupes.push({ g, notes: filtre ? trouvees : tous, tous, plie: !!g.plie && !filtre, filtre });
    });
    const cachees = new Set(groupes.filter((x) => x.plie).flatMap((x) => x.tous.map((n) => n.id)));
    return { notes: ns.filter((n) => !cachees.has(n.id)), groupes, vis, filtre };
  }
  function bornesG(ns) {
    const l = ns.filter(placee);
    if (!l.length) return null;
    const x0 = Math.min(...l.map((n) => n.x)), y0 = Math.min(...l.map((n) => n.y));
    const x1 = Math.max(...l.map((n) => n.x + largeurN(n))), y1 = Math.max(...l.map((n) => n.y + hauteurN(n)));
    return { x: x0 - PAD_G, y: y0 - PAD_G, w: x1 - x0 + PAD_G * 2, h: y1 - y0 + PAD_G * 2 };
  }
  // La pile d'un groupe plié : sa place, ou celle de son cadre (comme au moment du pli).
  function pileXY(g, ms) {
    if (Number.isFinite(g.px) && Number.isFinite(g.py)) return { x: g.px, y: g.py };
    const b = bornesG(ms || vuesDe(g.id));
    return b ? { x: Math.round(b.x + 12), y: Math.round(b.y + 8) } : { x: 40, y: 40 };
  }
  // L'ordre des notes : la note prise passe devant, les épinglées au-dessus des autres et des en-têtes de groupe.
  let zHaut = 0;
  const Z = new Map();
  const zDe = (n) => (NOTES.choix === n.id || (tenue && tenue.id === n.id) ? 9000 : (n.epinglee_le ? 5000 : 10) + Math.min(3800, Z.get(n.id) || 0));
  const devant = (id) => { Z.set(id, ++zHaut); };

  function carteBureau(n, pale) {
    const ed = NOTES.ed && NOTES.ed.id === n.id ? NOTES.ed : null, choisie = NOTES.choix === n.id, du = rappelDu(n), d = decouper(n), ici = placee(n);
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
    const place = `${ici ? `left:${n.x}px;top:${n.y}px;` : ""}width:${largeurN(n)}px;min-height:${n.h || 0}px;z-index:${zDe(n)}`;
    return `<div class="n-carte${choisie ? " choisie" : ""}${ed ? " edition" : ""}${du ? " sonne" : ""}${NOTES.sel ? " sel" : ""}${pale ? " n-pale" : ""}${ici ? "" : " n-sans-place"}" data-a="n-choisir" data-v="${n.id}" data-carte="${n.id}" tabindex="0" aria-label="${esc(titreDe(n))}"${NOTES.sel ? ` aria-pressed="${NOTES.choisies.includes(n.id)}"` : ""} style="${place}">
      ${barre}${coche}
      <div class="n-tete">${titre}${n.epinglee_le ? `<span class="n-epingle" role="img" aria-label="Épinglée">${IC.epingle}</span>` : ""}</div>
      ${corps}${ajoutsHtml(n)}${conflitHtml(ed)}
      <div class="n-puces-place">${pucesHtml(n, false)}</div>
      <div class="n-date">${esc(quand(ts(n.modifie_le)))}</div>${n.id === "neuve" ? "" : `<svg class="n-redim" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M14 6L6 14M14 11l-3 3"/></svg>`}</div>`;
  }

  /* Les groupes du bureau (planches « Bureau, à essayer », puis « Notes, version bureau ») */
  const classeG = (g) => `n-t${(g.teinte || 0) % 6}${NOTES.accueil === g.id ? " n-accueille" : ""}`;
  const champNom = (tel) => `<input class="n-g-nomedit${tel ? " t" : ""}" id="n-g-nom" aria-label="Nom du groupe" value="${esc(NOTES.nomEdit ? NOTES.nomEdit.val : "")}" maxlength="80" autocomplete="off" enterkeyhint="done">`;
  function teteGroupe(x) {
    const { g, notes, plie, filtre } = x, nom = esc(nomGroupe(g)), ed = NOTES.nomEdit && NOTES.nomEdit.id === g.id;
    const bascule = filtre ? "" : `<button type="button" class="n-g-ic n-g-chev${plie ? " plie" : ""}" data-a="n-g-plier" data-v="${g.id}" aria-label="${plie ? "Déplier" : "Replier"} le groupe ${nom}" aria-expanded="${!plie}">${IC.bas}</button>`;
    return `<div class="n-g-tete">${bascule}${ed ? champNom(false) : `<span class="n-g-nom">${nom}</span><span class="n-g-nb">${nbNotes(notes.length)}</span>`}<button type="button" class="n-g-ic n-g-opt" data-a="n-g-menu" data-v="${g.id}" aria-label="Options du groupe" aria-expanded="${!!(NOTES.menuG && NOTES.menuG.id === g.id)}">${IC.points}</button></div>`;
  }
  // La pile d'un groupe plié sur l'iPhone : la carte du dessus (titre et date), les bords des deux suivantes dessous.
  function pileHtml(x, tel) {
    const { g, notes } = x, dessus = notes[0], K = Math.min(2, notes.length - 1), pas = tel ? 6 : 8, bas = tel ? 5 : 6;
    const bords = Array.from({ length: K }, (_, i) => K - i).map((k) => `<span class="n-bord" aria-hidden="true" style="left:${pas * k}px;right:${pas * k}px;bottom:${bas * (K - k)}px"></span>`).join("");
    return `<button type="button" class="n-pile" data-a="n-g-plier" data-v="${g.id}" aria-label="Déplier le groupe ${esc(nomGroupe(g))}" style="padding-bottom:${bas * K}px">${bords}<span class="n-dessus"><span class="n-titre">${esc(titreDe(dessus))}</span><span class="n-date">${esc(quand(ts(dessus.modifie_le)))}</span></span></button>`;
  }
  // La pile du bureau (maquette) : trois petites cartes en éventail, le nom du groupe et son nombre de notes.
  function pileBureau(x) {
    const { g, tous } = x, nom = esc(nomGroupe(g)), k = Math.min(3, tous.length), p = pileXY(g, tous);
    const R = [[0], [-7, 7], [-9, 0, 9]][k - 1] || [0], X = [[0], [-4, 4], [-7, 0, 7]][k - 1] || [0];
    const minis = R.slice(0, k).map((r, i) => `<span class="n-pg-mini" style="--r:${r}deg;--x:${X[i]}px;--r2:${r * 1.7}deg;--x2:${X[i] * 1.8}px;z-index:${i === Math.floor(k / 2) ? 3 : 1}"><i></i><i></i><i></i></span>`).join("");
    return `<div class="n-pile-g ${classeG(g)}" role="button" tabindex="0" data-groupe="${g.id}" data-a="n-g-plier" data-v="${g.id}" aria-label="Déplier le groupe ${nom}" style="left:${p.x}px;top:${p.y}px"><span class="n-pg-feuille" aria-hidden="true"></span><span class="n-pg-carte"><span class="n-pg-jeu" aria-hidden="true">${minis}</span><span class="n-pg-txt"><span class="n-pg-nom">${nom}</span><span class="n-pg-nb">${nbNotes(tous.length)}</span></span>${svg('<path d="m6 9 6 6 6-6"/>', 16, 2.2)}</span></div>`;
  }
  function groupeBureau(x) {
    const { g } = x, b = bornesG(x.tous);
    if (!b) return "";
    return `<div class="n-cadre ${classeG(g)}${x.pale ? " n-pale" : ""}" data-groupe="${g.id}" data-a="n-fond" aria-label="Groupe ${esc(nomGroupe(g))}" style="left:${b.x}px;top:${b.y}px;width:${b.w}px;height:${b.h}px"></div>
      <div class="n-tete-g ${classeG(g)}${x.pale ? " n-pale" : ""}" data-tete="${g.id}" style="left:${b.x}px;top:${b.y - 36}px">${teteGroupe(x)}</div>`;
  }
  function mondeHtml() {
    const sc = scene();
    return sc.groupes.map((x) => (x.plie ? pileBureau(x) : groupeBureau(x))).join("") + sc.notes.map((n) => carteBureau(n, sc.filtre && !sc.vis.has(n.id))).join("");
  }
  // La barre de l'écran : le mode « Grouper des notes » et « Ranger ».
  const btnGroupeHtml = () => `<button type="button" class="n-btn-groupe" data-a="n-sel" aria-pressed="${NOTES.sel}" title="Grouper des notes">Groupe</button>`;
  function majBarre() { const b = $("#n-btn-g-place"); if (b) b.innerHTML = btnGroupeHtml(); }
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
    const libres = affichees().filter((x) => x.id !== id && !groupeDe(x)).sort(tri);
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
        ${effacement(n) === "retirer" ? `<button type="button" class="n-ligne-m" data-a="n-retirer-notes" data-v="${id}">${IC.sortir()}Retirer de Notes</button>`
          : `<button type="button" class="n-ligne-m rouge" data-a="n-supprimer" data-v="${id}">${svg('<path d="M3 6h18"/><path d="M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6"/><path d="M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2"/><path d="M10 11v6"/><path d="M14 11v6"/>', 16, 2)}Supprimer</button>`}</div>`;
    return "";
  }
  // La barre du zoom, en bas à droite (maquette) : Dézoomer, le zoom (Revenir à 100 %), Zoomer, Tout voir.
  const zoomHtml = () => `<div class="n-zoom">
      <button type="button" class="n-ic" data-a="n-zoom" data-v="moins" aria-label="Dézoomer" title="Dézoomer">${svg('<path d="M5 12h14"/>', 16, 2.2)}</button>
      <button type="button" class="n-ic n-zoom-t num" id="n-zoom-t" data-a="n-zoom" data-v="cent" aria-label="Revenir à 100 %" title="Revenir à 100 %">${Math.round(NOTES.vue.z * 100)} %</button>
      <button type="button" class="n-ic" data-a="n-zoom" data-v="plus" aria-label="Zoomer" title="Zoomer">${svg('<path d="M5 12h14"/><path d="M12 5v14"/>', 16, 2.2)}</button>
      <span class="n-zoom-sep"></span>
      <button type="button" class="n-ic" data-a="n-tout-voir" aria-label="Tout voir" title="Tout voir">${svg('<path d="M3 7V5a2 2 0 0 1 2-2h2"/><path d="M17 3h2a2 2 0 0 1 2 2v2"/><path d="M21 17v2a2 2 0 0 1-2 2h-2"/><path d="M7 21H5a2 2 0 0 1-2-2v-2"/><rect x="7" y="7" width="10" height="10" rx="1"/>', 16, 2)}</button></div>`;
  const vueCss = () => `translate(${NOTES.vue.x}px, ${NOTES.vue.y}px) scale(${NOTES.vue.z})`;
  const fondCss = () => `background-position:${NOTES.vue.x}px ${NOTES.vue.y}px;background-size:${24 * NOTES.vue.z}px ${24 * NOTES.vue.z}px`;
  function zoneBureau() {
    const vide = !NOTES.charge ? (NOTES.erreur ? esc(NOTES.erreur) : "") : !affichees().length && !(NOTES.ed && NOTES.ed.id === "neuve") ? "Double-cliquez pour poser une note." : "";
    return `<div class="n-defile" id="n-defile" data-a="n-fond"><div class="n-monde" id="n-monde" style="transform:${vueCss()}">${mondeHtml()}</div></div>
      <div class="n-lasso" id="n-lasso" hidden></div>
      <div class="n-filtres${NOTES.choix || NOTES.sel ? " cache" : ""}">${filtresHtml(false)}</div>${barreSel()}
      ${vide ? `<div class="n-vide">${vide}</div>` : ""}
      ${corbeilleBureau()}
      ${zoomHtml()}
      <div class="n-calque" id="n-calque">${calqueBureau()}</div>`;
  }
  const pageBureau = () => `<div class="n-bureau">
    <div class="n-barre">${NOTES.retour ? `<button type="button" class="n-retour-fiche" data-a="n-retour-fiche">← ${esc(NOTES.retour.nom)}</button>` : ""}<input type="search" id="n-q" class="n-q" aria-label="Rechercher dans les notes" placeholder="Rechercher dans les notes" value="${esc(NOTES.q)}" autocomplete="off">
      ${NOTES.cible ? `<span class="n-sous-fiche" id="n-sous-fiche">${sousFiltre()}</span>` : ""}<div class="n-espace"></div>
      <button type="button" class="n-icone-b" data-a="n-plein" aria-label="${NOTES.plein ? "Afficher le menu" : "Plein écran"}" title="${NOTES.plein ? "Afficher le menu" : "Plein écran"}" aria-pressed="${NOTES.plein}">${IC.plein(NOTES.plein)}</button>
      <span class="n-place" id="n-btn-g-place">${btnGroupeHtml()}</span>
      <button type="button" class="n-btn-groupe" data-a="n-ranger">Ranger</button>
      <button type="button" class="btn n-nouvelle" data-a="n-nouvelle">${IC.nouvelle}Nouvelle note</button></div>
    <div class="n-zone" id="n-zone" style="${fondCss()}">${zoneBureau()}</div></div>`;

  /* La vue de la toile : déplacer (molette, Espace ou bouton du milieu), zoomer (barre, Ctrl ou ⌘ et molette), tout voir. */
  const zoneEl = () => document.getElementById("n-zone");
  const tailleZone = () => { const z = zoneEl(); return z ? { L: z.clientWidth, H: z.clientHeight } : { L: innerWidth - 314, H: innerHeight - 128 }; };
  const versToile = (cx, cy) => { const r = zoneEl().getBoundingClientRect(), v = NOTES.vue; return { x: (cx - r.left - v.x) / v.z, y: (cy - r.top - v.y) / v.z }; };
  let finAnime;
  function appliquerVue(anime) {
    const m = document.getElementById("n-monde"), z = zoneEl(), v = NOTES.vue;
    if (!m || !z) return;
    clearTimeout(finAnime);
    m.classList.toggle("n-anime", !!anime); z.classList.toggle("n-anime", !!anime);
    if (anime) finAnime = setTimeout(() => { m.classList.remove("n-anime"); z.classList.remove("n-anime"); placerCalque(); }, 420);
    m.style.transform = vueCss();
    z.style.backgroundPosition = `${v.x}px ${v.y}px`; z.style.backgroundSize = `${24 * v.z}px ${24 * v.z}px`;
    const t = document.getElementById("n-zoom-t"); if (t) t.textContent = Math.round(v.z * 100) + " %";
    placerCalque(); garderVue();
  }
  function allerVue(v) {
    NOTES.vue = v;
    if (NOTES.panneau) { NOTES.panneau = ""; majCalque(); }
    appliquerVue(true);
  }
  function zoomVers(z) {
    const v = NOTES.vue, { L, H } = tailleZone(), mx = L / 2, my = H / 2;
    z = Math.min(Z_MAX, Math.max(Z_MIN, z));
    allerVue({ z, x: mx - (mx - v.x) * z / v.z, y: my - (my - v.y) * z / v.z });
  }
  // Tout voir : les notes, les cadres (avec leur en-tête) et les piles, à 70 px des bords, sans dépasser 100 %.
  function toutVoir() {
    const sc = scene(), b = [];
    sc.notes.forEach((n) => { if (placee(n)) b.push([n.x, n.y, n.x + largeurN(n), n.y + hauteurN(n)]); });
    sc.groupes.forEach((x) => {
      if (x.plie) { const p = pileXY(x.g, x.tous); b.push([p.x, p.y, p.x + PILE_W, p.y + PILE_H]); return; }
      const r = bornesG(x.tous); if (r) b.push([r.x, r.y - 34, r.x + r.w, r.y + r.h]);
    });
    if (!b.length) return allerVue({ x: 0, y: 0, z: 1 });
    const x0 = Math.min(...b.map((r) => r[0])), y0 = Math.min(...b.map((r) => r[1])), x1 = Math.max(...b.map((r) => r[2])), y1 = Math.max(...b.map((r) => r[3]));
    const { L, H } = tailleZone(), marge = 70;
    const z = Math.min(1, Math.max(Z_MIN, Math.min((L - marge * 2) / Math.max(1, x1 - x0), (H - marge * 2) / Math.max(1, y1 - y0))));
    allerVue({ z, x: (L - (x1 - x0) * z) / 2 - x0 * z, y: (H - (y1 - y0) * z) / 2 - y0 * z });
  }
  // Une note ou un en-tête hors de la vue : la vue le rejoint (le centre, ou 40 px du bord).
  function centrerSur(n) {
    if (!placee(n)) return;
    const { L, H } = tailleZone(), v = NOTES.vue;
    NOTES.vue = { z: v.z, x: L / 2 - (n.x + largeurN(n) / 2) * v.z, y: H / 2 - (n.y + hauteurN(n) / 2) * v.z };
    appliquerVue(false);
  }
  function montrer(el) {
    const z = zoneEl();
    if (!z || !el) return;
    const rz = z.getBoundingClientRect(), r = el.getBoundingClientRect(), v = { ...NOTES.vue };
    if (r.top < rz.top + 8) v.y += rz.top + 48 - r.top; else if (r.bottom > rz.bottom - 8) v.y -= r.bottom - rz.bottom + 48;
    if (r.left < rz.left + 8) v.x += rz.left + 40 - r.left; else if (r.right > rz.right - 8) v.x -= r.right - rz.right + 40;
    if (v.x !== NOTES.vue.x || v.y !== NOTES.vue.y) { NOTES.vue = v; appliquerVue(false); }
  }

  /* Le rangement (« Ranger », maquette) : des unités (une note, un groupe déplié, une pile) posées en rangées depuis
     40 px du bord, 32 px entre elles, les épinglées d'abord puis de haut en bas ; dans un groupe, trois notes au plus
     par rangée, 24 px entre elles. La même règle pose les notes qui n'ont pas encore de place. */
  function uniteGroupe(g, ms) {
    const l = ms.slice().sort((a, b) => (b.epinglee_le ? 1 : 0) - (a.epinglee_le ? 1 : 0) || (placee(a) && placee(b) ? a.y - b.y || a.x - b.x : tri(a, b)));
    const par = Math.min(3, l.length), local = {};
    let x = PAD_G, y = PAD_G + 34, ligne = 0, lmax = 0;
    l.forEach((n, i) => { if (i && i % par === 0) { x = PAD_G; y += ligne + 24; ligne = 0; } local[n.id] = { x, y }; x += largeurN(n) + 24; lmax = Math.max(lmax, x); ligne = Math.max(ligne, hauteurN(n)); });
    return { g, local, w: lmax - 24 + PAD_G, h: y + ligne + PAD_G };
  }
  function disposer(unites, x0, y0, larg) {
    const pos = {}, piles = {};
    let x = x0, y = y0, ligne = 0;
    unites.forEach((u) => {
      if (x + u.w > larg && x > x0) { x = x0; y += ligne + 32; ligne = 0; }
      if (u.n) pos[u.n.id] = { x, y };
      else if (u.pile) { const dx = x - u.px, dy = y + 34 - u.py; u.ms.forEach((n) => { if (placee(n)) pos[n.id] = { x: n.x + dx, y: n.y + dy }; }); piles[u.g.id] = { px: x, py: y + 34 }; }
      else Object.keys(u.local).forEach((k) => { pos[k] = { x: x + u.local[k].x, y: y + u.local[k].y }; });
      x += u.w + 32; ligne = Math.max(ligne, u.h + (u.pile ? 34 : 0));
    });
    return { pos, piles };
  }
  const largeurRangee = () => Math.max(900, tailleZone().L / Math.min(1, NOTES.vue.z)) - 40;
  // Les nouvelles places s'appliquent aux cartes et aux piles déjà dessinées : elles glissent (transition de la carte).
  function poser(pos, piles) {
    const bougees = [], gBouges = [];
    Object.entries(pos).forEach(([id, p]) => {
      const n = note(id); if (!n) return;
      n.x = Math.round(p.x); n.y = Math.round(p.y); if (!n.w) n.w = NOTE_W; if (!n.h) n.h = Math.max(BORNES.h[0], Math.round(hauteurN(n)));
      reserver(n);
      bougees.push(n);
      const c = document.querySelector(`#n-monde [data-carte="${CSS.escape(id)}"]`);
      if (c) { c.style.left = n.x + "px"; c.style.top = n.y + "px"; c.style.width = n.w + "px"; }
    });
    Object.entries(piles || {}).forEach(([gid, p]) => {
      const g = groupe(gid); if (!g) return;
      g.px = Math.round(p.px); g.py = Math.round(p.py); gBouges.push(g);
      const e = document.querySelector(`#n-monde .n-pile-g[data-groupe="${CSS.escape(gid)}"]`);
      if (e) { e.style.left = g.px + "px"; e.style.top = g.py + "px"; }
    });
    majCadres();
    return [bougees, gBouges];
  }
  function ranger() {
    if (NOTES.ed) terminer(true);
    NOTES.choix = null; NOTES.panneau = ""; NOTES.menuG = null;
    redessiner();
    const unites = [];
    NOTES.groupes.forEach((g) => {
      const ms = membres(g.id).filter(placee);
      if (!ms.length) return;
      if (g.plie) { const p = pileXY(g, ms); unites.push({ g, pile: true, w: PILE_W, h: PILE_H, px: p.x, py: p.y, ms, x0: p.x, y0: p.y }); return; }
      const b = bornesG(ms);
      unites.push({ ...uniteGroupe(g, ms), x0: b.x, y0: b.y });
    });
    affichees().filter((n) => placee(n) && !groupe(n.groupe)).forEach((n) => unites.push({ n, w: largeurN(n), h: hauteurN(n), x0: n.x, y0: n.y }));
    unites.sort((a, b) => (b.n && b.n.epinglee_le ? 1 : 0) - (a.n && a.n.epinglee_le ? 1 : 0) || a.y0 - b.y0 || a.x0 - b.x0);
    const { pos, piles } = disposer(unites, 40, 40, largeurRangee());
    const [ns, gs] = poser(pos, piles);
    envoyerPlaces(ns, gs);
    toutVoir();
  }
  // La place d'une note qui entre dans un groupe (maquette) : à droite de la dernière rangée, ou dessous quand elle en a trois.
  function placeDans(n, base) {
    const b = base.filter((m) => placee(m) && m.id !== n.id).map((m) => ({ x: m.x, y: m.y, w: largeurN(m), h: hauteurN(m) }));
    if (!b.length) return null;
    const x0 = Math.min(...b.map((m) => m.x)), haut = Math.max(...b.map((m) => m.y)), rang = b.filter((m) => m.y > haut - 60), bas = Math.max(...b.map((m) => m.y + m.h));
    return rang.length >= 3 ? { x: x0, y: bas + 24 } : { x: Math.max(...rang.map((m) => m.x + m.w)) + 24, y: Math.min(...rang.map((m) => m.y)) };
  }
  // La place d'avant un geste sur les groupes : « Annuler » y remet la note (rendrePlace).
  let origine = null;
  const retenir = (n) => { if (n && placee(n) && (!origine || origine.id !== n.id)) origine = { id: n.id, x: n.x, y: n.y }; };
  const prendreOrigine = () => { const o = origine; origine = null; return o; };
  function rendrePlace(o) {
    const n = o && note(o.id);
    if (!n || telephone() || (n.x === o.x && n.y === o.y)) return;
    const [ns] = poser({ [o.id]: { x: o.x, y: o.y } });
    envoyerPlaces(ns);
  }
  function rapprocher(id, base) {
    if (telephone()) return;
    const n = note(id), p = n && placeDans(n, base);
    if (!p) return;
    retenir(n);
    poser({ [id]: p });
  }
  // Les notes sans place à l'ouverture se posent comme « Ranger », après celles qui en ont une ; une note arrivée par la
  // relecture se pose en haut à droite de la vue (x = largeur visible − 320, y = 70). Puis leurs places partent.
  function placerNouvelles() {
    const monde = document.getElementById("n-monde");
    if (!monde || telephone()) return;
    const sans = [...monde.querySelectorAll(".n-carte.n-sans-place")].map((c) => { const n = note(c.dataset.carte); if (n) HAUTS.set(n.id, c.offsetHeight); return n; })
      .filter((n) => n && n.id !== "neuve" && !placee(n));
    const pilesSans = NOTES.groupes.filter((g) => g.plie && !filtreActif() && !Number.isFinite(g.px) && vuesDe(g.id).length && !vuesDe(g.id).some(placee));
    if (!sans.length && !pilesSans.length) return;
    const { L } = tailleZone(), v = NOTES.vue, pos = {};
    const arrivees = sans.filter((n) => ARRIVEES.has(n.id) && !groupe(n.groupe)).sort(tri);
    arrivees.forEach((n, i) => { pos[n.id] = { x: (L - 320 - v.x) / v.z - i * 28, y: (70 - v.y) / v.z + i * 24 }; });
    const reste = sans.filter((n) => !arrivees.includes(n)), unites = [], parG = new Map();
    reste.forEach((n) => { if (groupe(n.groupe)) { if (!parG.has(n.groupe)) parG.set(n.groupe, []); parG.get(n.groupe).push(n); } else unites.push({ n, w: largeurN(n), h: hauteurN(n), t: n }); });
    parG.forEach((ms, gid) => {
      const g = groupe(gid), deja = vuesDe(gid).filter(placee);
      if (deja.length) { ms.sort(tri).forEach((n) => { const p = placeDans(n, deja); if (p) { pos[n.id] = p; deja.push({ ...n, ...p }); } }); return; }
      unites.push({ ...uniteGroupe(g, ms), t: ms.slice().sort(tri)[0] });
    });
    pilesSans.forEach((g) => unites.push({ g, pile: true, w: PILE_W, h: PILE_H, px: 0, py: 0, ms: [], t: vuesDe(g.id).sort(tri)[0] }));
    unites.sort((a, b) => tri(a.t, b.t));
    const fonds = [...affichees().filter((n) => placee(n) && !sans.includes(n)).map((n) => n.y + hauteurN(n)),
      ...NOTES.groupes.filter((g) => g.plie && Number.isFinite(g.py)).map((g) => g.py + PILE_H)];
    const r = disposer(unites, 40, fonds.length ? Math.max(...fonds) + 64 : 40, largeurRangee());
    Object.assign(pos, r.pos);
    // Les cartes posées sans glisser depuis le coin : la place d'abord, la transition ensuite.
    const [ns, gs] = poser(pos, r.piles);
    ns.forEach((n) => { ARRIVEES.delete(n.id); const c = monde.querySelector(`[data-carte="${CSS.escape(n.id)}"]`); if (c) { void c.offsetHeight; c.classList.remove("n-sans-place"); } });
    envoyerPlaces(ns, gs);
    // Un groupe dont aucune note n'avait de place n'avait ni cadre ni pile : la toile se redessine avec.
    const sansCadre = scene().groupes.some((x) => !monde.querySelector(`[data-groupe="${CSS.escape(x.g.id)}"]`) && (x.plie ? pileXY(x.g, x.tous) : bornesG(x.tous)));
    if (sansCadre) { monde.innerHTML = mondeHtml(); majCadres(); placerCalque(); }
  }
  // Les cadres suivent leurs notes : la hauteur mesurée de chaque carte, puis le cadre et l'en-tête de chaque groupe.
  function majCadres() {
    const m = document.getElementById("n-monde");
    if (!m) return;
    m.querySelectorAll(".n-carte[data-carte]").forEach((c) => { if (!c.classList.contains("n-sans-place")) HAUTS.set(c.dataset.carte, c.offsetHeight); });
    m.querySelectorAll(".n-cadre[data-groupe]").forEach((f) => {
      const gid = f.dataset.groupe, b = bornesG(vuesDe(gid)), t = m.querySelector(`[data-tete="${CSS.escape(gid)}"]`);
      if (!b) return;
      Object.assign(f.style, { left: b.x + "px", top: b.y + "px", width: b.w + "px", height: b.h + "px" });
      if (t) Object.assign(t.style, { left: b.x + "px", top: b.y - 36 + "px" });
    });
  }
  // Après chaque dessin de la toile : la vue, les hauteurs, les notes à poser, les panneaux.
  function apresDessin() {
    if (telephone() || !document.getElementById("n-monde")) return;
    appliquerVue(false);
    majCadres();
    placerNouvelles();
    placerCalque();
  }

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
    if (!R.ep.length && !R.autres.length && !R.groupes.length) return `<div class="n-vide-t">${affichees().length ? "Aucune note ne correspond." : "Aucune note"}</div>`;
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
      ${effacement(n) === "retirer" ? `<button type="button" class="n-item" role="menuitem" data-a="n-retirer-notes" data-v="${n.id}"><span>Retirer de Notes</span>${ctx ? IC.sortir(18) : ""}</button>`
        : `<button type="button" class="n-item rouge" role="menuitem" data-a="n-supprimer" data-v="${n.id}"><span>Supprimer</span>${ctx ? IC.corbeille(18) : ""}</button>`}</div>`;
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
  const fige = () => !!(glisse || tenue || (appuiN && appuiN.fait && !appuiN.leve));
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
    z.innerHTML = zoneBureau();
    apresDessin();
    NOTES.attente = false;
    focusNom();
  }
  // Le nom d'un groupe qui vient de naître (ou qu'on renomme) : le champ prend la main, le texte choisi.
  function focusNom() {
    const e = NOTES.nomEdit, i = document.getElementById("n-g-nom");
    if (!e || !i || !e.choisir) return;
    e.choisir = false;
    i.focus({ preventScroll: true }); i.select();
    if (telephone()) i.scrollIntoView({ block: "center" }); else montrer(i);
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
    // La barre garde sa taille quel que soit le zoom ; près du bord droit, elle s'aligne à droite de la carte.
    if (outils) {
      const rc = outils.parentElement.getBoundingClientRect(), dessous = rc.top - rz.top < 52, droite = rc.left - rz.left + 200 > rz.width;
      outils.classList.toggle("dessous", dessous); outils.classList.toggle("droite", droite);
      outils.style.transform = NOTES.vue.z === 1 ? "" : `scale(${1 / NOTES.vue.z})`;
      outils.style.transformOrigin = `${droite ? "right" : "left"} ${dessous ? "top" : "bottom"}`;
    }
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
  let attenteTaille;
  addEventListener("resize", () => { clearTimeout(attenteTaille); attenteTaille = setTimeout(() => { if (S.vue === "notes" && !NOTES.ed) rendreGarder(); }, 150); });
  matchMedia("(max-width:1099px)").addEventListener("change", () => { if (S.vue === "notes") { terminer(true); if (glisse) finirGlisse(false); if (tenue) annulerTenue(); NOTES.ouverte = null; NOTES.feuille = ""; NOTES.choix = null; NOTES.menuG = null; NOTES.nomEdit = null; rendreGarder(); } });

  // Le menu de gauche : le nombre de notes, et le point d'un rappel échu.
  window.navNotes = (cur) => `<button type="button" class="nav-groupe" data-a="aller" data-v="notes"${cur}><span class="barre-active"></span>Notes${NOTES.charge ? `<sup class="num">${NOTES.liste.filter((n) => !horsNotes(n)).length}</sup>` : ""}${NOTES.liste.some(rappelDu) ? '<span class="n-point" role="img" aria-label="Rappel en cours"></span>' : ""}</button>`;
  window.nombreNotes = () => (NOTES.charge ? NOTES.liste.filter((n) => !horsNotes(n)).length : "");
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
      NOTES.retour = null; NOTES.cible = null; NOTES.depuisFiche = null;
      if (glisse) finirGlisse(false);
      if (tenue) finirTenue();
      NOTES.sel = false; NOTES.choisies = []; NOTES.menuG = null; NOTES.nomEdit = null; appuiN = null;
      const r = document.getElementById("n-tel-calque"); if (r) r.innerHTML = "";
      cacherToastN();
      return;
    }
    if (tel) { rendreCalqueTel(); suivreDefilement(); } else apresDessin();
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
    ed.corps = t.value; t.focus(); ajuster(t); planifier(ed);
  }

  document.addEventListener("input", (e) => {
    const t = e.target;
    if (t.id === "n-g-nom") { if (NOTES.nomEdit) NOTES.nomEdit.val = t.value; return; }
    if (t.id === "n-q") {
      NOTES.q = t.value;
      if (telephone()) { $("#n-sections").innerHTML = sectionsTel(); return; }
      const z = $("#n-zone"); if (z && !NOTES.ed) { z.innerHTML = zoneBureau(); apresDessin(); } else if (z) { NOTES.attente = true; }
      return;
    }
    const ed = NOTES.ed;
    if (!ed || (t.id !== "n-texte" && t.id !== "n-titre")) return;
    if (t.id === "n-titre") ed.titre = t.value; else { ed.corps = t.value; verifierMention(t); }
    majPuces(); planifier(ed);
    // Au bureau, le cadre du groupe suit la carte qui grandit.
    if (!telephone()) majCadres();
  });
  document.addEventListener("keyup", (e) => { if (e.target.id === "n-texte" && ["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) verifierMention(e.target); });
  document.addEventListener("click", (e) => { if (e.target.id === "n-texte") verifierMention(e.target); });
  document.addEventListener("keydown", (e) => {
    if (S.vue !== "notes") return;
    const t = e.target, ed = NOTES.ed;
    if (glisse && e.key === "Escape") { e.preventDefault(); finirGlisse(true); if (NOTES.attente) redessiner(); return; }
    if (tenue && e.key === "Escape") { e.preventDefault(); annulerTenue(); return; }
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
  });
  // Le double-clic sur le fond pose la note sous le pointeur (maquette). Le premier clic redessine le fond, si bien
  // que le navigateur n'envoie pas de « dblclick » : le second clic (detail 2) suffit, après « n-fond » qui ferme tout.
  document.addEventListener("click", (e) => {
    if (e.detail !== 2 || S.vue !== "notes" || telephone() || NOTES.sel) return;
    if (e.target.closest(".n-defile") && !e.target.closest(".n-carte, .n-pop, .n-corbeille, .n-bac, .n-filtres, [data-groupe], [data-tete], .n-selbar, .n-zoom")) { const p = versToile(e.clientX, e.clientY); setTimeout(() => nouvelle({ x: p.x - 130, y: p.y - 24 }), 0); }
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
  // qui dépasse. Au bureau, la toile glisse vers le haut, sauf si Greg l'a déplacée lui-même pendant cette dictée (le
  // choix qui suit un échec arrive quand même à l'écran, une fois) ; sur l'iPhone, la page défile, au-dessus de la barre
  // des outils, qui monte avec le clavier (--n-clavier).
  function suivreFinDictee(ed, tel) {
    const e = moteur.etat, arrivee = e === "echec" && DI.suivi !== "echec";
    DI.suivi = e;
    if (!dicteeVisible(ed) || (!tel && DI.libre && !arrivee)) return;
    const place = [...document.querySelectorAll(".n-dictee-place")].find((p) => p.firstElementChild);
    const cible = place || document.querySelector("#n-dictee-vue .n-fin-d");
    if (!cible) return;
    const bas = cible.getBoundingClientRect().bottom;
    if (tel) {
      const d = cible.closest(".n-page-defile");
      if (!d) return;
      const clavier = parseFloat(getComputedStyle(document.documentElement).getPropertyValue("--n-clavier")) || 0;
      const lim = Math.min(d.getBoundingClientRect().bottom, innerHeight - clavier) - 16;
      if (bas > lim) d.scrollTop += Math.ceil(bas - lim);
      return;
    }
    const z = zoneEl();
    if (!z) return;
    // 64 px : la barre du zoom, en bas à droite, ne couvre pas la dernière ligne.
    const lim = Math.min(z.getBoundingClientRect().bottom, innerHeight) - 64;
    if (bas > lim) { NOTES.vue = { ...NOTES.vue, y: NOTES.vue.y - Math.ceil(bas - lim) }; appliquerVue(false); }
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
  const gesteDictee = (b) => /^n-dict/.test(b.dataset.a) || (["n-choisir", "n-editer-carte"].includes(b.dataset.a) && DI.ed && b.dataset.v === DI.ed.id)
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
    // Un glisser ou une prise en cours : Échap l'annule (plus bas), et rien d'autre.
    if (!filetD() || e.key !== "Escape" || glisse || tenue) return;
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

  /* Le glisser de l'iPhone (planche « iPhone, à essayer ») : une note lâchée sur une note libre forme un groupe avec
     elle, sur un groupe (ou une de ses notes) elle y entre, hors de son groupe elle en sort ; ailleurs, elle revient à
     sa place. La cible d'une note s'allume après 300 ms (une note traversée ne réagit pas), celle d'un groupe tout de
     suite. La liste défile seule à 60 px de ses bords. Le bureau a ses propres gestes (la toile, plus bas). */
  let glisse = null, bloquerClic = false;
  document.addEventListener("pointermove", (e) => { if (glisse && e.pointerId === glisse.pid) { glisse.x = e.clientX; glisse.y = e.clientY; placerFantome(); viser(); } });
  document.addEventListener("pointerup", (e) => { if (glisse && e.pointerId === glisse.pid) lacher(); });
  document.addEventListener("pointercancel", (e) => { if (glisse && e.pointerId === glisse.pid) { finirGlisse(true); if (NOTES.attente) redessiner(); } if (appuiN && e.pointerId === appuiN.pid) { clearTimeout(appuiN.minuteur); if (!appuiN.fait) appuiN = null; else if (!glisse) { appuiN.leve = true; if (NOTES.attente) redessiner(); } } });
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
    const g = glisse || tenue;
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

  /* Les gestes de la toile, au bureau (maquette « Notes, version bureau ») : une note se prend et se pose où l'on veut
     (4 px de mouvement le commencent) ; lâchée sur une note libre, elle forme un groupe avec elle (la cible s'allume
     après 300 ms), sur un groupe elle y entre, hors de son cadre elle en sort. La poignée du coin redimensionne. Un
     groupe se déplace par son en-tête ou son cadre, une pile par elle-même. Sur le fond : le lasso choisit des notes ;
     Espace ou le bouton du milieu déplace la vue. Les places partent au serveur à la fin du geste. Échap annule. */
  let tenue = null, priseT = null, espace = false;
  const dansChamp = (t) => !!(t && t.closest && t.closest("input, textarea, [contenteditable]"));
  document.addEventListener("keydown", (e) => {
    if (e.key !== " " || S.vue !== "notes" || telephone() || dansChamp(e.target) || e.target.closest?.("button")) return;
    e.preventDefault();
    if (!espace) { espace = true; const z = zoneEl(); if (z) z.classList.add("n-main"); }
  });
  document.addEventListener("keyup", (e) => { if (e.key === " " && espace) { espace = false; const z = zoneEl(); if (z) z.classList.remove("n-main"); } });
  document.addEventListener("pointerdown", (e) => {
    if (S.vue !== "notes" || telephone() || e.pointerType !== "mouse" || tenue || glisse) return;
    const zone = e.target.closest("#n-zone");
    if (!zone || e.target.closest(".n-pop, .n-corbeille, .n-bac, .n-filtres, .n-selbar, .n-zoom")) return;
    const base = { x0: e.clientX, y0: e.clientY, pid: e.pointerId };
    if ((espace || e.button === 1) && e.target.closest("#n-defile")) { e.preventDefault(); priseT = { ...base, mode: "vue", vx: NOTES.vue.x, vy: NOTES.vue.y }; return; }
    if (e.button !== 0) return;
    const c = e.target.closest("#n-monde .n-carte[data-carte]");
    if (c) {
      const n = note(c.dataset.carte);
      if (!n || !placee(n) || c.dataset.carte === "neuve") return;
      if (e.target.closest(".n-redim")) { e.preventDefault(); priseT = { ...base, mode: "taille", id: n.id, carte: c, w0: largeurN(n), h0: c.offsetHeight }; return; }
      if (NOTES.sel || c.classList.contains("edition") || e.target.closest("button, a, input, textarea")) return;
      priseT = { ...base, mode: "note", id: n.id, carte: c };
      return;
    }
    const tg = e.target.closest("#n-monde .n-tete-g, #n-monde .n-cadre, #n-monde .n-pile-g");
    if (tg) { if (e.target.closest("button, input")) return; priseT = { ...base, mode: "groupe", gid: tg.dataset.tete || tg.dataset.groupe }; return; }
    if (!e.target.closest("#n-defile")) return;
    // Pendant la dictée, le fond ne lance pas de lasso (il fermerait la note) : en écoute, le geste arrête l'écoute ;
    // pendant la mise au propre ou le choix, il ne fait rien.
    if (filetD()) { if (moteur.etat === "ecoute" || moteur.etat === "ouverture") moteur.arreter(); return; }
    priseT = { ...base, mode: "lasso" };
  });
  document.addEventListener("pointermove", (e) => {
    if (priseT && !tenue && e.pointerId === priseT.pid) {
      if (priseT.mode !== "vue" && Math.abs(e.clientX - priseT.x0) + Math.abs(e.clientY - priseT.y0) < 4) return;
      commencerTenue(priseT); priseT = null;
    }
    if (tenue && e.pointerId === tenue.pid) bougerTenue(e.clientX, e.clientY);
  });
  document.addEventListener("pointerup", (e) => { if (priseT && e.pointerId === priseT.pid) priseT = null; if (tenue && e.pointerId === tenue.pid) lacherTenue(); });
  document.addEventListener("pointercancel", (e) => { if (priseT && e.pointerId === priseT.pid) priseT = null; if (tenue && e.pointerId === tenue.pid) annulerTenue(); });

  function commencerTenue(p) {
    const t = { ...p, cand: "", cible: "", dans: "", bouge: false };
    document.body.classList.add("n-glisse-en-cours");
    const sel = getSelection && getSelection(); if (sel) sel.removeAllRanges();
    if (p.mode === "note") {
      const n = note(p.id);
      Object.assign(t, { ox: n.x, oy: n.y, g0: groupe(n.groupe) ? n.groupe : "" });
      devant(n.id);
      p.carte.classList.add("n-tenue"); p.carte.style.zIndex = 9000;
      NOTES.panneau = ""; NOTES.menuG = null; const c = $("#n-calque"); if (c) c.innerHTML = "";
    } else if (p.mode === "groupe") {
      const g = groupe(p.gid);
      if (!g) return;
      const pile = !!g.plie && !filtreActif();
      const q = pileXY(g);
      Object.assign(t, { pile, gx: q.x, gy: q.y, dedans: pile ? [] : vuesDe(g.id).filter(placee).map((n) => ({ id: n.id, x: n.x, y: n.y })) });
      t.dedans.forEach((m) => devant(m.id));
      NOTES.panneau = ""; NOTES.menuG = null; const c = $("#n-calque"); if (c) c.innerHTML = "";
    } else if (p.mode === "taille") {
      const n = note(p.id);
      Object.assign(t, { wn: n.w, hn: n.h });
    } else if (p.mode === "lasso") {
      t.base = NOTES.sel ? [...NOTES.choisies] : [];
    }
    tenue = t;
  }
  function bougerTenue(x, y) {
    const t = tenue, z = NOTES.vue.z, dx = (x - t.x0) / z, dy = (y - t.y0) / z;
    t.bouge = true; t.x = x; t.y = y;
    if (t.mode === "vue") { NOTES.vue = { z, x: t.vx + x - t.x0, y: t.vy + y - t.y0 }; if (filetD()) DI.libre = true; appliquerVue(false); return; }
    if (t.mode === "note") {
      const n = note(t.id); if (!n) return;
      n.x = Math.round(t.ox + dx); n.y = Math.round(t.oy + dy);
      t.carte.style.left = n.x + "px"; t.carte.style.top = n.y + "px";
      viserTenue(x, y);
      return;
    }
    if (t.mode === "taille") {
      const n = note(t.id); if (!n) return;
      n.w = borne(Math.max(200, t.w0 + dx), "w"); n.h = borne(Math.max(140, t.h0 + dy), "h");
      t.carte.style.width = n.w + "px"; t.carte.style.minHeight = n.h + "px";
      majCadres();
      return;
    }
    if (t.mode === "groupe") {
      if (t.pile) {
        const g = groupe(t.gid), e = document.querySelector(`#n-monde .n-pile-g[data-groupe="${CSS.escape(t.gid)}"]`);
        if (!g) return;
        g.px = Math.round(t.gx + dx); g.py = Math.round(t.gy + dy);
        if (e) { e.style.left = g.px + "px"; e.style.top = g.py + "px"; }
        return;
      }
      t.dedans.forEach((m) => {
        const n = note(m.id); if (!n) return;
        n.x = Math.round(m.x + dx); n.y = Math.round(m.y + dy);
        const c = document.querySelector(`#n-monde [data-carte="${CSS.escape(m.id)}"]`);
        if (c) { c.style.left = n.x + "px"; c.style.top = n.y + "px"; }
      });
      majCadres();
      return;
    }
    if (t.mode === "lasso") {
      const zr = zoneEl().getBoundingClientRect(), x1 = Math.min(x, t.x0), y1 = Math.min(y, t.y0), x2 = Math.max(x, t.x0), y2 = Math.max(y, t.y0);
      const l = $("#n-lasso");
      if (l) { l.hidden = false; Object.assign(l.style, { left: x1 - zr.left + "px", top: y1 - zr.top + "px", width: x2 - x1 + "px", height: y2 - y1 + "px" }); }
      t.pris = [...document.querySelectorAll("#n-monde .n-carte[data-carte]")].filter((c) => {
        const r = c.getBoundingClientRect();
        return c.dataset.carte !== "neuve" && r.right > x1 && r.left < x2 && r.bottom > y1 && r.top < y2;
      }).map((c) => c.dataset.carte);
    }
  }
  // La cible sous le pointeur : une note libre (après 300 ms), un groupe (son cadre, son en-tête, une de ses notes,
  // sa pile ; tout de suite). Le cadre du groupe de la note reste figé pendant le geste.
  function viserTenue(x, y) {
    const t = tenue, el = document.elementFromPoint(x, y), zone = el && el.closest("#n-zone");
    const c = zone && el.closest("#n-monde .n-carte[data-carte]"), m = c && note(c.dataset.carte);
    let gid = m && groupe(m.groupe) ? m.groupe : "";
    if (!gid && zone && !el.closest(".n-zoom, .n-filtres, .n-bac, .n-corbeille, .n-selbar")) {
      const f = [...document.querySelectorAll("#n-monde [data-groupe], #n-monde [data-tete]")].find((f) => { const r = f.getBoundingClientRect(); return x >= r.left && x <= r.right && y >= r.top && y <= r.bottom; });
      if (f) gid = f.dataset.groupe || f.dataset.tete;
    }
    t.dans = gid;
    let v = "";
    if (m && !groupe(m.groupe) && m.id !== t.id && m.id !== "neuve") v = "n:" + m.id;
    else if (gid && gid !== t.g0) v = "g:" + gid;
    if (v[0] === "g") { clearTimeout(t.vise); t.cand = v; allumer(v); return; }
    if (v[0] === "n") {
      if (t.cand === v) return;
      t.cand = v; clearTimeout(t.vise); allumer("");
      t.vise = setTimeout(() => { if (tenue === t && t.cand === v) allumer(v); }, 300);
      return;
    }
    t.cand = ""; clearTimeout(t.vise); allumer("");
  }
  function finirTenue() {
    const t = tenue;
    if (!t) return null;
    const cible = t.cible;
    allumer("");
    t.cible = cible;
    tenue = null; clearTimeout(t.vise);
    document.body.classList.remove("n-glisse-en-cours");
    if (t.carte) { t.carte.classList.remove("n-tenue"); }
    const l = $("#n-lasso"); if (l) l.hidden = true;
    if (t.bouge) { bloquerClic = true; setTimeout(() => { bloquerClic = false; }, 0); }
    return t;
  }
  // Échap : tout revient où c'était, rien ne part au serveur.
  function annulerTenue() {
    const t = finirTenue();
    if (!t) return;
    // Une note ouverte retient le dessin (redessiner attend) : les places reviennent aussi à l'écran.
    const poser = (id, x, y) => { const c = document.querySelector(`#n-monde [data-carte="${CSS.escape(id)}"]`); if (c) { c.style.left = x + "px"; c.style.top = y + "px"; } };
    if (t.mode === "note") { const n = note(t.id); if (n) { n.x = t.ox; n.y = t.oy; poser(n.id, n.x, n.y); t.carte.style.zIndex = zDe(n); } }
    if (t.mode === "taille") { const n = note(t.id); if (n) { n.w = t.wn; n.h = t.hn; t.carte.style.width = largeurN(n) + "px"; t.carte.style.minHeight = (n.h || 0) + "px"; } }
    if (t.mode === "groupe") {
      const g = groupe(t.gid);
      if (t.pile && g) { g.px = t.gx; g.py = t.gy; const e = document.querySelector(`#n-monde .n-pile-g[data-groupe="${CSS.escape(t.gid)}"]`); if (e) { e.style.left = g.px + "px"; e.style.top = g.py + "px"; } }
      t.dedans.forEach((m) => { const n = note(m.id); if (n) { n.x = m.x; n.y = m.y; poser(n.id, n.x, n.y); } });
    }
    majCadres();
    redessiner();
  }
  function lacherTenue() {
    const t = finirTenue();
    if (!t) return;
    if (t.mode === "vue" || !t.bouge) { if (NOTES.attente) redessiner(); return; }
    if (t.mode === "lasso") {
      const ids = [...new Set([...(t.base || []), ...(t.pris || [])])];
      if (!t.pris || !t.pris.length) { if (NOTES.attente) redessiner(); return; }
      terminer(true);
      NOTES.sel = true; NOTES.choisies = ids; NOTES.choix = null; NOTES.panneau = ""; NOTES.menuG = null;
      return apres();
    }
    if (t.mode === "taille") { const n = note(t.id); if (n) { HAUTS.delete(n.id); envoyerPlaces([n]); } return redessiner(); }
    if (t.mode === "groupe") {
      const g = groupe(t.gid);
      if (t.pile) envoyerPlaces([], [g]); else envoyerPlaces(t.dedans.map((m) => note(m.id)));
      return redessiner();
    }
    const v = t.cible, n = note(t.id);
    origine = { id: t.id, x: t.ox, y: t.oy };
    if (v[0] === "n") { rapprocher(t.id, [note(v.slice(2))]); return gesteG(() => placesApres(() => creerGroupe([v.slice(2), t.id], v.slice(2)), [t.id])); }
    if (v[0] === "g") return gesteG(() => placesApres(() => entrer(t.id, v.slice(2)), [t.id]));
    if (t.g0 && t.dans !== t.g0) return gesteG(() => placesApres(() => sortir(t.id), [t.id]));
    envoyerPlaces([n]);
    origine = null;
    redessiner();
  }
  // La molette déplace la vue ; avec Ctrl (ou ⌘), elle zoome vers le pointeur.
  document.addEventListener("wheel", (e) => {
    if (S.vue !== "notes" || telephone()) return;
    const z = e.target.closest && e.target.closest("#n-zone");
    if (!z || e.target.closest(".n-pop, .n-corbeille, textarea")) return;
    e.preventDefault();
    const v = NOTES.vue;
    if (e.ctrlKey || e.metaKey) {
      const r = z.getBoundingClientRect(), mx = e.clientX - r.left, my = e.clientY - r.top;
      const nz = Math.min(Z_MAX, Math.max(Z_MIN, v.z * Math.exp(-e.deltaY * 0.01)));
      NOTES.vue = { z: nz, x: mx - (mx - v.x) * nz / v.z, y: my - (my - v.y) * nz / v.z };
    } else NOTES.vue = { z: v.z, x: v.x - e.deltaX, y: v.y - e.deltaY };
    // Greg déplace la toile pendant la dictée : elle ne suit plus le texte dicté (suivreFinDictee).
    if (filetD()) DI.libre = true;
    appliquerVue(false);
  }, { passive: false });
  // La toile ne défile jamais : un champ qui prend la main et la ferait défiler déplace la vue à la place.
  document.addEventListener("scroll", (e) => {
    const d = e.target;
    if (!d || d.id !== "n-defile") return;
    if (d.scrollLeft || d.scrollTop) { NOTES.vue = { ...NOTES.vue, x: NOTES.vue.x - d.scrollLeft, y: NOTES.vue.y - d.scrollTop }; d.scrollLeft = 0; d.scrollTop = 0; appliquerVue(false); }
  }, true);
  // La pile se déplie aussi au clavier.
  document.addEventListener("keydown", (e) => { if ((e.key === "Enter" || e.key === " ") && e.target.classList && e.target.classList.contains("n-pile-g")) { e.preventDefault(); e.stopPropagation(); e.target.click(); } }, true);

  /* Les gestes sur les groupes : chacun montre le toast avec « Annuler » (8 s) ; seul le dernier s'annule. */
  const apres = () => { redessiner(); if (telephone()) rendreCalqueTel(); setTimeout(() => { NOTES.accueil = null; }, 600); };
  const gesteG = (travail) => travail().catch((e) => toast(e.message)).finally(apres);
  const nomPropose = (id) => (decouper(note(id) || { texte: "" }).titre || "").slice(0, 80);
  async function creerGroupe(ids, cible) {
    const nom = nomPropose(cible), pl = prendreOrigine(), r = await GR.creer({ notes: ids, nom });
    integrerTout(r);
    const g = r.groupe;
    if (!g) return;
    NOTES.nomEdit = { id: g.id, val: nom, choisir: true };
    toastN("Groupe créé", () => gesteG(async () => { if (NOTES.nomEdit && NOTES.nomEdit.id === g.id) NOTES.nomEdit = null; integrerTout(await GR.defaire(g.id)); NOTES.groupes = NOTES.groupes.filter((x) => x.id !== g.id); rendrePlace(pl); }), 8000);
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
    rapprocher(id, membres(gid));
    const pl = prendreOrigine();
    integrerTout(await GR.ranger(id, gid));
    NOTES.accueil = gid;
    toastN("Ajoutée à " + nomGroupe(g), () => gesteG(async () => { await remettre(id, avant); rendrePlace(pl); }), 8000);
  }
  async function sortir(id) {
    const g = groupeDe(note(id));
    if (!g) return;
    const pl = prendreOrigine();
    integrerTout(await GR.ranger(id, null));
    toastN("Retirée de " + nomGroupe(g), () => gesteG(async () => { await remettre(id, g.id); rendrePlace(pl); }), 8000);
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
    if (ids.includes(NOTES.choix)) NOTES.choix = null;
    const restent = ids.filter((id) => { const n = note(id); return n && !n.supprimee_le; }).length;
    const remettre = async (id) => { const n = note(id); integrerTout(n && !n.supprimee_le ? await API.sortirDeNotes(id, false) : await API.restaurerNote(id)); };
    toastN(restent ? `Groupe supprimé. ${restent > 1 ? restent + " notes restent dans leur fiche" : "Une note reste dans sa fiche"}.` : "Groupe supprimé",
      () => gesteG(async () => { for (const id of ids) await remettre(id); }), 8000);
  }
  // Une erreur au milieu : celles déjà jetées gardent leur « Annuler », puis l'erreur s'affiche.
  // Une note liée à un client sort seulement de l'espace Notes, comme par son menu ; venue de sa fiche, elle suit la
  // règle de la fiche.
  async function jeterChoisies(ids) {
    const faits = [];
    try {
      for (const id of ids) {
        const avant = note(id), mode = avant ? effacement(avant) : "corbeille";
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
    NOTES.depuisFiche = id || null;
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
    // Au bureau : la vue se centre sur la note choisie, un halo l'accueille.
    centrerSur(note(id));
    const c = document.querySelector(`.n-carte[data-carte="${id}"]`);
    if (!c) return;
    c.classList.add("n-accueil");
    c.addEventListener("animationend", () => c.classList.remove("n-accueil"), { once: true });
    c.focus({ preventScroll: true });
    placerCalque();
  };
  // « Rappel » dans le menu d'une carte de la fiche : la note s'ouvre comme d'un clic, son rappel ouvert.
  window.rappelDepuisFiche = (fiche, id, n) => {
    notesDepuisFiche(fiche, id, n);
    if (!note(id)) return;
    if (telephone()) { NOTES.feuille = "rappel"; rendreCalqueTel(); } else { NOTES.panneau = "rappel"; majCalque(); }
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
  // « Nouvelle note » : au bureau, elle naît au centre de la vue (décalée pour les suivantes), ou sous le pointeur
  // après un double-clic sur le fond (maquette).
  function nouvelle(place) {
    commencer("neuve", "titre");
    if (telephone()) { NOTES.ouverte = "neuve"; NOTES.ed.lecture = false; rendreCalqueTel(); anim("#n-tel-calque .n-page", { x: ["100%", "0%"] }, { duration: 0.42, ease: [0.32, 0.72, 0, 1] }); setTimeout(() => focusEditeur("titre"), 30); return; }
    const b = NOTES.ed && NOTES.ed.brouillon;
    if (b) {
      const { L, H } = tailleZone(), v = NOTES.vue, k = NOTES.liste.length % 6;
      const p = place || { x: (L / 2 - v.x) / v.z - 130 + k * 28, y: (H / 2 - v.y) / v.z - 110 + k * 24 };
      Object.assign(b, { x: Math.round(p.x), y: Math.round(p.y), w: NOTE_W, h: NOTE_H });
      devant("neuve");
    }
    redessiner(); focusEditeur("titre");
  }
  Object.assign(A, {
    "n-nouvelle": () => nouvelle(),
    "n-fond": (v, el, e) => {
      if (e && e.target.closest(".n-carte, .n-pop, .n-filtres, .n-corbeille, .n-bac, .n-selbar, .n-zoom, .n-tete-g, input")) return;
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
      if (telephone() && NOTES.ouverte) {
        const ed = NOTES.ed, n = ed && note(ed.id), mode = n && ed.id !== "neuve" ? effacement(n) : "corbeille";
        NOTES.ed = null; NOTES.ouverte = null; NOTES.feuille = ""; rendreCalqueTel();
        if (ed && ed.id !== "neuve") geste(async () => { await envoyer(ed); await (mode === "retirer" ? sortirLaNote(ed.id) : mode === "fiche" ? quitterLaFiche(ed.id) : jeter(ed.id)); });
        return;
      }
      NOTES.ctx = null; effacerSelon(id);
      if (telephone()) rendreCalqueTel();
    },
    "n-retirer-notes": (id) => A["n-supprimer"](id),
    "n-bac": () => { if (telephone()) { NOTES.feuille = "corbeille"; NOTES.confVider = false; rendreCalqueTel(); return; } NOTES.bac = !NOTES.bac; NOTES.confVider = false; NOTES.choix = null; NOTES.panneau = ""; terminer(true); redessiner(); },
    "n-vider": () => { NOTES.confVider = true; telephone() ? rendreCalqueTel() : redessiner(); },
    "n-vider-non": () => { NOTES.confVider = false; telephone() ? rendreCalqueTel() : redessiner(); },
    "n-vider-oui": () => {
      const ids = NOTES.corbeille.map((n) => n.id);
      NOTES.confVider = false;
      geste(async () => { for (const id of ids) { await API.effacerNote(id); retirer(id); } }).then(() => telephone() && rendreCalqueTel());
    },
    // Remise depuis la corbeille de l'espace Notes : elle y revient, même sortie de Notes avant. Au bureau, la note
    // remise reprend sa place ; la vue la rejoint si elle est hors de l'écran.
    "n-remettre": (id) => geste(async () => { let n = noteDe(await API.restaurerNote(id)); if (n && n.hors_notes_le) n = noteDe(await API.sortirDeNotes(id, false)) || n; integrer(n); }).then(() => { if (telephone()) rendreCalqueTel(); else montrer(document.querySelector(`#n-monde [data-carte="${CSS.escape(id)}"]`)); }),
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
    // La toile : le zoom, Tout voir, Ranger.
    "n-zoom": (v) => { const z = NOTES.vue.z; zoomVers(v === "plus" ? z * 1.25 : v === "moins" ? z / 1.25 : 1); },
    "n-tout-voir": () => toutVoir(),
    "n-ranger": () => ranger(),
    // Au bureau, un groupe qui se plie pose sa pile au coin de son cadre (maquette), et cette place part au serveur.
    "n-g-plier": (gid) => {
      const g = groupe(gid); if (!g) return;
      validerNom(); NOTES.menuG = null;
      const b = !g.plie && !telephone() && bornesG(vuesDe(gid));
      if (b) { g.px = Math.round(b.x + 12); g.py = Math.round(b.y + 8); }
      const fait = changerGroupe(gid, { plie: !g.plie });
      // La place de la pile part après le pli, pour que sa réponse ne le défasse pas.
      if (b && fait) fait.then(() => { const ici = groupe(gid); if (ici && ici.plie) envoyerPlaces([], [ici]); });
    },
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
    "n-g-entrer": (v) => { const [id, gid] = v.split("|"); NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null; gesteG(() => placesApres(() => entrer(id, gid), [id])); },
    "n-g-nouveau": (id) => { NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null; gesteG(async () => { id = await existante(id); if (id) await creerGroupe([id], id); }); },
    "n-g-avec": (v) => { const [id, x] = v.split("|"); NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null; gesteG(async () => { const src = await existante(id); if (src) { rapprocher(src, [note(x)]); await placesApres(() => creerGroupe([x, src], x), [src]); } }); },
    // Au bureau, la note retirée sort du cadre : 24 px à sa droite.
    "n-g-retirer": (id) => {
      NOTES.panneau = ""; NOTES.feuille = ""; NOTES.ctx = null;
      const n = note(id), g = n && groupeDe(n), b = g && !telephone() && bornesG(vuesDe(g.id));
      const ici = !!(b && placee(n));
      if (ici) { retenir(n); poser({ [id]: { x: b.x + b.w + 24, y: n.y } }); }
      gesteG(() => placesApres(() => sortir(id), ici ? [id] : []));
    },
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
  window.OUTILS_NOTES = { clientsDe, nomsClients, decouper, lisible, nomDe, repertoire, versMarqueurs, tri, rappelDe, rappelDu, rappelEchu, libelleRappel, libelleNote, alixCree, integrer, noteDe, ts, deux, toastN, IC, svg, P_CLOCHE, P_EPINGLE, telephone, CASE };

  // Les notes se lisent dès l'arrivée : le menu montre leur nombre, et le point d'un rappel échu.
  charger();
})();
