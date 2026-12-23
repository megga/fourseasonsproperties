// Alix en panneau (module alix-panneau, plan du 18.12.2026, lot 1) : le bouton à étoile en haut à droite, le panneau,
// le fil de la conversation avec Alix et le champ. Repris de la maquette « Alix dans la gestion » (planches Main et
// iPhone, classes ax-*).
//
// La page ne porte ce script que pour un compte de la liste (gestion/alix-panneau.mjs) : il construit lui-même son
// bouton et son panneau, et charge app/alix.css. Il ne fait rien tant que /donnees n'a pas dit le module allumé.
//
// La route : GET /api/gestion/alix/conversation[?avant=] → {messages:[{id, de, texte, quand}], suite} ; POST {texte} →
// {reponse, id, quand} (gestion/alix.mjs). Un message ne repart jamais tout seul (le tour a pu passer) : sur une
// erreur, « Pas de réponse » sous le message envoyé. La réponse arrive entière ; elle s'écrit ici mot à mot.
//
// Ce que les lots suivants reprendront : window.AlixPanneau.ajouterMessage({de, texte, quand}).
//
// Lot 2 (les gestes d'Alix sur un bien, maquette « Alix baisse un prix ») : une réponse porte `cartes` (un bien, un
// client) et `actions` (prix, masquer, archiver, remettre), dans le POST comme dans l'historique. Les cartes, l'heure et
// « Annuler » paraissent une fois la phrase écrite. Le prix barré et « Annuler » ne vont qu'à la dernière action de
// chaque bien dans le fil chargé ; « Annuler » part à POST /alix/actions/<id>/annuler (409 : le refus prend sa place).
// Le bloc « Suivi » de la fiche d'un bien (GET /alix/actions?bien=) est posé ici, par un MutationObserver sur #vue :
// rendre() (app/menus.js) n'a ni événement ni crochet pour un module, et ce script ne touche à aucun autre fichier.
//
// Lot 5 (ce qu'Alix dit, plan du 18.12.2026, tâche 7) : sous une réponse qui porte `liste` (les biens de montrer_biens),
// quatre cartes au plus, le prix seul, puis « Voir les N » qui ouvre le portefeuille sur `voir` (type et commune) ; sans
// `voir`, pas de bouton. « Lequel ? » suivi d'une liste : les cartes se choisissent, le message de Greg d'avant repart
// avec `bien`, et sa bulle porte la puce du bien le temps de la session. La phrase d'une annulation entre au fil avec la
// carte du bien. Le fil se relit toutes les 30 s (GET ?relire=1, page visible, panneau ouvert ou fermé) ; fermé, un
// message nouveau d'Alix passe le bouton en sable ; un même id ne fait jamais deux bulles. « Dans les notes ? » dans
// « À traiter ». Le « Suivi » de la fiche d'un client dans Contacts (GET /alix/traces) et « Ajoutées par Alix » dans
// Notes (app/notes.js, OUTILS_NOTES.auteurDe) : posés ici, comme le Suivi d'un bien.
//
// Lot 6 (plan du 18.12.2026, tâches 1 et 2) : la loupe de la tête cherche dans le fil chargé (texte et titres des cartes,
// sans accents ni casse), le mot surligné dans les bulles ; Échap ou la croix la ferment, le panneau fermé aussi. Un
// message écrit sans réseau (navigator.onLine faux à l'envoi) n'a pas quitté l'appareil : « Pas envoyé » et « Réessayer »
// sous la bulle ; au retour du réseau, ils repartent seuls, dans l'ordre, un tour à la fois. Les autres pannes gardent
// « Pas de réponse », qui ne repart jamais seul. Les deux restent au fil quand il se relit, et dans ce navigateur 24 heures
// (app/brouillons.js) ; retrouvé après la fermeture de la page, un message pas envoyé attend « Réessayer ».

(() => {
  if (window.AlixPanneau) return;
  const T = {
    alix: "Alix", nonLu: "Alix, nouveau message", ecrire: "Écrire à Alix", etiquette: "Message à Alix", envoyer: "Envoyer",
    fil: "Conversation avec Alix", ecrit: "Alix écrit", nouveau: "Nouveau message d’Alix", aujourdhui: "Aujourd’hui", hier: "Hier",
    dicter: "Dicter", arreter: "Arrêter la dictée", vous: "Vous\u00a0: ", elle: "Alix\u00a0: ", aucun: "Aucun message", sansReponse: "Pas de réponse", pasFait: "Pas fait. Réessaie.",
    annuler: "Annuler", annule: "Annulé", suivi: "Suivi", parAlix: "Par Alix", jusqua: "Jusqu’à", auLieuDe: "au lieu de",
    // « À traiter » (lot 3) : les libellés de la note « textes » de la maquette, au mot près.
    aTraiter: "À traiter", voirLes: "Voir les ", voirMoins: "Voir moins", relancer: "À relancer aujourd’hui", attendAppel: "Attend un appel",
    rappelDemain: "Attend un appel, rappel demain à ", rappelAujourdhui: "Attend un appel, rappel aujourd’hui à ", sansNom: "Visiteur sans nom, ", aRapprocher: " à rapprocher", match: "Match",
    brouillon: "Fiche PDF en brouillon", rappel: "Rappel", appeler: "Appeler", whatsapp: "WhatsApp", contact: "Contact", fichePdf: "Fiche PDF",
    conversation: "Conversation", ajouter: "Ajouter aux contacts", nom: "Nom", nomVisiteur: "Nom du visiteur", enregistrer: "Enregistrer",
    nomManquant: "Nom manquant", terminee: "Terminée", fait: "Fait", faitDe: "Fait\u00a0: ", oui: "Oui", plusTard: "Plus tard",
    // Les pièces et les fiches (lot 4) : la note « textes » et le plan, au mot près.
    plus: "Ajouter", prendrePhoto: "Prendre une photo", joindre: "Joindre un document", photo: "Photo", retirer: "Retirer", pages: "pages",
    pdf: "PDF", stop: "Arrêter", telecharger: "Télécharger", fermer: "Fermer", voirPhoto: "Voir la photo",
    // Validés par Julien le 19.12.2026 : les noms lus de la carte en cours, des gestes d'envoi, des puces ; la cinquième pièce.
    ficheEnCours: "Fiche PDF en cours, ", envoyerFicheA: "Envoyer la fiche à ", envoyerMessageA: "Envoyer le message à ", annulerEnvoiA: "Annuler l’envoi à ",
    photoLue: "photo", quatrePieces: "Quatre pièces au plus.",
    // Décision de Julien, 19.12.2026 : sous le nom d'une ligne « Envoyer à … ? » dont le message porte le mot de passe.
    avecMotDePasse: "avec le mot de passe",
    etapes: { photo: "Je regarde la photo", photos: "Je regarde les photos", texte: "J’écris le texte", page: "Je mets en page" },
    // Lot 5 : la note « textes » de la maquette, au mot près ; les deux noms lus de Oui et Non, de la maquette.
    lequel: "Lequel ?", bienEcran: "Bien à l’écran\u00a0: ", ajouteesParAlix: "Ajoutées par Alix", non: "Non",
    ouiNotes: "Oui, dans les notes", nonNotes: "Non, ne rien noter",
    // Lot 6 : la note « textes » de la maquette, au mot près.
    rechercher: "Rechercher dans le fil", fermerRecherche: "Fermer la recherche", message: "message", messages: "messages",
    pasEnvoye: "Pas envoyé", reessayer: "Réessayer", reessayerDe: "Réessayer\u00a0: ",
  };
  const IC = {
    etoile: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="0.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5C12.8 9.4 14.6 11.2 21.5 12C14.6 12.8 12.8 14.6 12 21.5C11.2 14.6 9.4 12.8 2.5 12C9.4 11.2 11.2 9.4 12 2.5Z"/></svg>',
    micro: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/></svg>',
    stop: '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>',
    envoyer: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>',
    chev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    trace: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.5 4.9 2.6 7 9.5 9.5-6.9 2.5-9 4.6-9.5 9.5-.5-4.9-2.6-7-9.5-9.5 6.9-2.5 9-4.6 9.5-9.5z" fill="currentColor"/></svg>',
    // « À traiter » (maquette) : le chevron du titre, et les marques des lignes sans initiales.
    plier: '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m9 6 6 6-6 6"/></svg>',
    lien: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 14a4 4 0 0 0 5.66 0l3-3a4 4 0 0 0-5.66-5.66l-1 1"/><path d="M14 10a4 4 0 0 0-5.66 0l-3 3a4 4 0 0 0 5.66 5.66l1-1"/></svg>',
    doc: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
    msg: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 12a8 8 0 0 1-11.6 7.1L4 20l1-4.1A8 8 0 1 1 20 12z"/></svg>',
    // Lot 4 : le plus, son menu, la croix d'une pièce, Arrêter, Télécharger.
    plus: '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>',
    photo: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/></svg>',
    document: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8z"/><path d="M14 3v5h5"/></svg>',
    x: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    xGrand: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>',
    arreter: '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><rect x="5" y="5" width="14" height="14" rx="2.5" fill="currentColor"/></svg>',
    telecharger: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 4v11"/><path d="m7 10 5 5 5-5"/><path d="M5 20h14"/></svg>',
    // Lot 5 : la marque de « Dans les notes ? » (maquette, icQ).
    question: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 3l1.8 5.2L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.8z"/></svg>',
    // Lot 6 : la loupe et sa croix (maquette).
    loupe: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    croix: '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>',
    coche: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  };
  const CALME_AX = matchMedia("(prefers-reduced-motion: reduce)");
  const TELEPHONE = matchMedia("(max-width: 767px)");
  const AU_DOIGT = matchMedia("(pointer: coarse)");

  const E = {
    ouvert: false, demarre: false, messages: [], suite: null, lu: false, lecture: null, ancien: false,
    attente: false, flux: null, nonLu: false, dernierJour: "",
    // Les gestes (lot 2) : les cartes des biens et des clients, la plus récente de chacune ; les annulations en cours,
    // leurs refus (409) et leurs échecs, par id d'action.
    biens: new Map(), clients: new Map(), envoi: new Set(), refus: new Map(), echecs: new Set(),
    // Le prix de chaque bien tel que la gestion l'affichait la dernière fois qu'une carte l'a lu (prixCarte).
    gestion: new Map(),
    // Lot 4 : les pièces jointes pas encore envoyées ; le tour en cours (relu toutes les 1,5 s) ; la carte de la fiche
    // qui se compose.
    jointes: [], encours: null, compose: null,
    // Un arrêt envoyé au socle et pas encore répondu : le bouton reste « Arrêter », éteint. Les adresses blob: des
    // vignettes de photos jointes, rendues dès qu'elles ne servent plus.
    arret: null, blobs: new Set(),
    // Lot 5 : les ids déjà vus du fil (une bulle par id) et si une première lecture les a posés ; la relecture des 30 s en
    // cours ; un compteur qui change à chaque envoi et à chaque lecture du fil (une relecture partie avant est jetée) ;
    // le bien choisi sous chaque « Lequel ? » (id du message d'Alix → slug) ; la puce de bien de la bulle de Greg qui
    // précède chaque réponse (id de la réponse → carte), le temps de la session.
    connus: new Set(), base: false, relecture: false, genFil: 0, choisis: new Map(), puces: new Map(),
    // Lot 6 : le mot cherché (null : la recherche est fermée) ; les messages pas envoyés, dans l'ordre du fil ({el, texte, bien, jointes,
    // garde : sa clé dans ce navigateur, rendu : retrouvé après la fermeture de la page}).
    cherche: null, enAttente: [],
  };
  let D = {}; // les éléments du panneau

  // Le style vient avant le reste : le bouton n'apparaît qu'avec lui.
  const feuille = document.createElement("link");
  feuille.rel = "stylesheet";
  feuille.href = "app/alix.css";
  let styleCharge = false;
  feuille.addEventListener("load", () => { styleCharge = true; essayer(); });
  feuille.addEventListener("error", () => { styleCharge = true; essayer(); });
  document.head.appendChild(feuille);

  // Le module se lit dans /donnees (app/socle.js, charger) : MODULES est posé avant le premier rendu.
  const modulesLus = () => { try { return MODULES !== null; } catch { return false; } };
  const attente = setInterval(essayer, 120);
  function essayer() {
    if (E.demarre || !styleCharge || !modulesLus()) return;
    clearInterval(attente);
    if (!allume("alix-panneau")) return;
    E.demarre = true;
    construire();
  }

  // ─── Les dates ───────────────────────────────────────────────────
  const deux = (n) => String(n).padStart(2, "0");
  // Le socle donne une date en secondes (ou en millisecondes), ou un texte ISO.
  function dateDe(q) {
    if (typeof q === "number" && Number.isFinite(q)) return new Date(q < 1e11 ? q * 1000 : q);
    if (typeof q === "string" && q) { const t = /^\d+$/.test(q) ? Number(q) : Date.parse(q); if (Number.isFinite(t)) return dateDe(t); }
    return null;
  }
  const heure = (d) => (d ? deux(d.getHours()) + "\u00a0h\u00a0" + deux(d.getMinutes()) : "");
  const cleJour = (d) => (d ? d.getFullYear() + "-" + deux(d.getMonth() + 1) + "-" + deux(d.getDate()) : "");
  function nomJour(d) {
    const ici = new Date(), hier = new Date(ici.getFullYear(), ici.getMonth(), ici.getDate() - 1);
    if (cleJour(d) === cleJour(ici)) return T.aujourdhui;
    if (cleJour(d) === cleJour(hier)) return T.hier;
    return deux(d.getDate()) + "." + deux(d.getMonth() + 1) + "." + d.getFullYear();
  }

  // ─── La construction ─────────────────────────────────────────────
  function construire() {
    const app = document.querySelector(".app") || document.body;
    const bas = document.getElementById("bas");
    const bouton = document.createElement("button");
    bouton.type = "button";
    bouton.id = "ax-bouton";
    bouton.className = "ax-bouton";
    bouton.setAttribute("aria-expanded", "false");
    bouton.setAttribute("aria-controls", "ax-panneau");
    bouton.setAttribute("aria-label", T.alix);
    bouton.innerHTML = IC.etoile;
    const annonce = document.createElement("span");
    annonce.className = "ax-cache";
    annonce.setAttribute("role", "status");
    const panneau = document.createElement("section");
    panneau.className = "ax-panneau";
    panneau.id = "ax-panneau";
    panneau.setAttribute("aria-label", T.alix);
    const dictee = !!(window.Dictee && window.WebSocket && allume("dictee"));
    panneau.innerHTML = `<div class="ax-pan-in"><div class="ax-pan-tete"><button type="button" class="ax-loupe" id="ax-loupe" aria-label="${T.rechercher}" title="${T.rechercher}" aria-expanded="false">${IC.loupe}</button></div>
<div class="ax-taches" role="region" aria-label="${T.aTraiter}" hidden></div>
<div class="ax-fil"><div class="ax-fil-in" role="log" aria-live="polite" aria-label="${T.fil}"></div></div>
<div class="ax-saisie"><div class="ax-jointes" hidden></div><div class="ax-ligne"><div class="ax-menu-plus" id="ax-menu-plus" role="menu" aria-label="${T.plus}" hidden><button type="button" role="menuitem" data-ax-prendre="photo">${IC.photo}<span>${T.prendrePhoto}</span></button><button type="button" role="menuitem" data-ax-prendre="document">${IC.document}<span>${T.joindre}</span></button></div><button type="button" class="ax-rond ax-plus" id="ax-plus" aria-label="${T.plus}" title="${T.plus}" aria-haspopup="menu" aria-controls="ax-menu-plus" aria-expanded="false">${IC.plus}</button><label class="ax-cache" for="ax-champ">${T.etiquette}</label><textarea id="ax-champ" class="ax-champ" rows="1" placeholder="${T.ecrire}" autocomplete="off" enterkeyhint="send" maxlength="4000"></textarea>${dictee ? '<span class="ax-dictee"></span>' : ""}<button type="button" class="ax-envoyer" aria-label="${T.envoyer}" title="${T.envoyer}" disabled>${IC.envoyer}</button></div><p class="ax-depot-err" role="alert" hidden></p><input type="file" class="ax-fichier" data-ax-fichier="photo" accept="image/*" capture="environment" hidden tabindex="-1"><input type="file" class="ax-fichier" data-ax-fichier="document" accept="application/pdf,image/jpeg,image/png,image/webp" multiple hidden tabindex="-1"></div></div>`;
    app.insertBefore(bouton, bas && bas.parentNode === app ? bas : null);
    app.insertBefore(annonce, bas && bas.parentNode === app ? bas : null);
    app.insertBefore(panneau, bas && bas.parentNode === app ? bas : null);
    D = { bouton, annonce, panneau, fil: panneau.querySelector(".ax-fil"), log: panneau.querySelector(".ax-fil-in"), champ: panneau.querySelector("#ax-champ"),
      envoyer: panneau.querySelector(".ax-envoyer"), dictee: panneau.querySelector(".ax-dictee"), plan: document.getElementById("plan"), bas,
      taches: panneau.querySelector(".ax-taches"), plus: panneau.querySelector("#ax-plus"), menuPlus: panneau.querySelector("#ax-menu-plus"),
      jointes: panneau.querySelector(".ax-jointes"), depotErr: panneau.querySelector(".ax-depot-err"),
      tete: panneau.querySelector(".ax-pan-tete"), loupe: panneau.querySelector("#ax-loupe"), q: null, qStatut: null };
    document.body.classList.add("ax-actif");

    bouton.addEventListener("click", () => basculer());
    brancherEchap();
    D.champ.addEventListener("input", majEnvoi);
    // Entrée envoie ; Maj+Entrée va à la ligne, sauf au doigt, où le clavier pose Maj de lui-même en début de phrase.
    // Entrée qui valide une composition n'envoie rien (Safari la donne sans isComposing, touche 229) ; tenue, une fois.
    D.champ.addEventListener("keydown", (e) => {
      if (e.key !== "Enter" || e.isComposing || e.keyCode === 229 || (e.shiftKey && !AU_DOIGT.matches)) return;
      e.preventDefault();
      if (!e.repeat) envoyer();
    });
    // Au doigt, hors iPhone et iPad, des claviers ne nomment pas Entrée dans keydown, ou la donnent pendant un mot encore
    // souligné : le saut de ligne demandé envoie. La validation d'une composition n'en demande jamais.
    D.champ.addEventListener("beforeinput", (e) => {
      if (IOS || !AU_DOIGT.matches || (e.inputType !== "insertLineBreak" && e.inputType !== "insertParagraph")) return;
      e.preventDefault();
      envoyer();
    });
    D.envoyer.addEventListener("click", () => (E.attente ? arreter() : envoyer()));
    D.log.addEventListener("click", clicGeste);
    // Lot 6 : la loupe ; « Réessayer » sous un message pas envoyé ; le retour du réseau.
    D.loupe.addEventListener("click", () => (E.cherche === null ? ouvrirRecherche() : fermerRecherche(true)));
    D.log.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ax-reessayer]");
      const m = b && E.enAttente.find((x) => x.el.contains(b));
      if (m) reessayer(m);
    });
    window.addEventListener("online", repartir);
    brancherPieces();
    // Le Suivi de la fiche d'un bien : #vue est réécrit à chaque rendre() (app/menus.js), sans événement ni crochet.
    const vue = document.getElementById("vue");
    if (vue) { new MutationObserver(() => { suivreFiche(); suivreTitre(); }).observe(vue, { childList: true }); suivreFiche(); }
    // Notes réécrit sa liste sans réécrire #vue : « Ajoutées par Alix » suit tout le sous-arbre, seulement dans Notes.
    if (vue) new MutationObserver(() => { if (S.vue === "notes") regrouperNotes(); }).observe(vue, { childList: true, subtree: true });
    D.fil.addEventListener("scroll", () => { if (resteEnHaut() < 120) chargerAncien(); }, { passive: true });
    // Sur iPhone, un toucher dans la barre du bas rabat le panneau (puis l'onglet fait son travail).
    if (bas) bas.addEventListener("click", () => { if (E.ouvert && TELEPHONE.matches) fermer(false); }, true);
    TELEPHONE.addEventListener("change", () => { poserInerte(); mesurerBas(); });
    window.addEventListener("resize", () => { mesurerBas(); ajusterChamp(); }, { passive: true });
    if (dictee) brancherDictee();
    reprendreGardes();
    majEnvoi();
    brancherTaches();
    // Le bouton passe en sable tant qu'une ligne attend : « À traiter » se lit dès le chargement.
    lireTaches();
    // La relecture du fil (lot 5) : une première tout de suite, qui pose ce qui est déjà là, puis toutes les 30 s tant que
    // le panneau est ouvert et la page visible ; revenir sur la page relit une fois, panneau ouvert ou fermé.
    document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") { relire(); repartir(); } else clearTimeout(tRelecture); });
    relire();
  }

  // ─── Ouvrir et fermer ────────────────────────────────────────────
  let tSerre = 0, tFocus = 0;
  function basculer() { if (E.ouvert) fermer(true); else ouvrir(); }
  function ouvrir() {
    if (E.ouvert) return;
    E.ouvert = true;
    E.nonLu = false;
    titreSuivi = 0;
    clearTimeout(tSerre);
    planifierRelecture();
    mesurerBas();
    document.body.classList.add("ax-ouvert", "ax-serre");
    D.bouton.setAttribute("aria-expanded", "true");
    majBouton();
    poserInerte();
    lireFil();
    lireTaches();
    // Le curseur va dans le champ une fois le panneau posé ; sur iPhone, le clavier ne s'ouvre pas de lui-même.
    clearTimeout(tFocus);
    ajusterChamp();
    // Seulement si la personne n'a rien pris d'autre entre-temps.
    const tenu = document.activeElement;
    if (!TELEPHONE.matches) tFocus = setTimeout(() => { if (E.ouvert && (rienTenu() || document.activeElement === tenu) && !D.panneau.contains(document.activeElement)) D.champ.focus({ preventScroll: true }); }, CALME_AX.matches ? 0 : 340);
  }
  // rendre : le focus était dans le panneau (Échap, le bouton), ou nulle part ; il revient sur le bouton d'Alix.
  function fermer(rendre) {
    if (!E.ouvert) return;
    if (rendre && (rienTenu() || D.panneau.contains(document.activeElement))) D.bouton.focus({ preventScroll: true });
    // La recherche se ferme avec le panneau : rouvert, le fil revient entier.
    fermerRecherche(false);
    E.ouvert = false;
    clearTimeout(tFocus);
    clearTimeout(tRelecture);
    finirFlux();
    if (moteur && moteur.etat === "ecoute") moteur.arreter();
    document.body.classList.remove("ax-ouvert");
    D.bouton.setAttribute("aria-expanded", "false");
    majBouton();
    poserInerte();
    // La gestion garde sa forme resserrée le temps que le panneau se rabatte.
    tSerre = setTimeout(() => { if (!E.ouvert) document.body.classList.remove("ax-serre"); }, CALME_AX.matches ? 0 : 280);
  }
  // Échap ferme le panneau depuis lui, depuis son bouton, et depuis la page après un clic dans le panneau (dans une bulle,
  // le focus revient à la page). Une fenêtre de la gestion ouverte garde Échap pour elle : son état se lit en capture,
  // avant qu'elle ne se ferme (app/evenements.js). Celles du plan inerte (iPhone) sont derrière le panneau.
  let clicDedans = false;
  function brancherEchap() {
    let fenetre = false;
    const visible = (el) => el.getClientRects().length > 0;
    document.addEventListener("pointerdown", (e) => {
      clicDedans = D.panneau.contains(e.target) || D.bouton.contains(e.target);
      // Safari entoure de bleu ce qu'un script focalise après un toucher : l'anneau attend une touche de clavier.
      document.body.classList.toggle("ax-toucher", e.pointerType === "touch");
    }, true);
    document.addEventListener("keydown", (e) => {
      document.body.classList.remove("ax-toucher");
      if (e.key === "Escape") fenetre = [...document.querySelectorAll("#voile, [role=dialog]")].some((x) => !D.panneau.contains(x) && !x.closest("[inert]") && visible(x));
    }, true);
    const echap = (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || e.isComposing || !E.ouvert || fenetre) return;
      const a = document.activeElement;
      if (!D.panneau.contains(a) && a !== D.bouton && !(rienTenu() && clicDedans)) return;
      e.preventDefault();
      fermer(true);
    };
    D.panneau.addEventListener("keydown", echap);
    document.addEventListener("keydown", echap);
  }

  // ─── Le focus ────────────────────────────────────────────────────
  // Rien n'est tenu : le focus est sur la page, ou sur un élément parti ou éteint. Le curseur ne se déplace qu'alors.
  function rienTenu() {
    const a = document.activeElement;
    return !a || a === document.body || a === document.documentElement || !a.isConnected || !!a.disabled;
  }
  // Un élément qui ne se focalise pas de lui-même (le fil, un titre) : le tabindex ne reste que le temps du focus, sans
  // quoi un clic dans le fil le prendrait.
  function poserFocus(el) {
    if (!el) return;
    if (el.tabIndex < 0 && !el.hasAttribute("tabindex")) {
      el.tabIndex = -1;
      el.addEventListener("blur", () => el.removeAttribute("tabindex"), { once: true });
    }
    el.focus({ preventScroll: true });
  }
  // Sur iPhone, une carte ou une ligne rabat le panneau et ouvre un écran : le focus va à son titre, et le suit tant que
  // l'écran se réécrit (la fiche se redessine une fois ses recherches lues).
  let titreSuivi = 0;
  function viserTitre() { titreSuivi = Date.now(); suivreTitre(); }
  function suivreTitre() {
    if (!titreSuivi || E.ouvert || Date.now() - titreSuivi > 4000) return;
    if (rienTenu() || document.activeElement === D.bouton || D.panneau.contains(document.activeElement)) poserFocus(document.querySelector("#vue h1") || D.bouton);
  }
  // Sur iPhone, la gestion sous le panneau ne se lit ni ne se focalise ; la barre du bas reste là pour le rabattre.
  function poserInerte() { if (D.plan) D.plan.inert = E.ouvert && TELEPHONE.matches; }
  function mesurerBas() {
    const h = D.bas && getComputedStyle(D.bas).display !== "none" && getComputedStyle(D.bas).position === "fixed" ? D.bas.offsetHeight : 0;
    document.documentElement.style.setProperty("--ax-bas", h + "px");
  }
  // En sable et lu « Alix, nouveau message » : une réponse non lue, ou une ligne « À traiter » ; jamais de nombre.
  function majBouton() {
    // Match a presque toujours des biens : il reste dans la liste, sans colorer le bouton (Julien, 18.12.2026).
    const sable = (E.nonLu || B.lignes.some((l) => l.genre !== "match")) && !E.ouvert;
    D.bouton.classList.toggle("ax-nonlu", sable);
    D.bouton.setAttribute("aria-label", sable ? T.nonLu : T.alix);
  }
  let tAnnonce = 0;
  function annoncer(t) {
    clearTimeout(tAnnonce);
    D.annonce.textContent = "";
    tAnnonce = setTimeout(() => { D.annonce.textContent = t; }, 60);
  }

  // ─── Le fil ──────────────────────────────────────────────────────
  // La distance au haut du fil : il part du bas (column-reverse), scrollTop va de 0 vers le négatif en remontant.
  const resteEnHaut = () => D.fil.scrollHeight - D.fil.clientHeight - Math.abs(D.fil.scrollTop);
  const auBas = () => { D.fil.scrollTop = 0; };

  function elementJour(d) {
    const l = document.createElement("div");
    l.className = "ax-jour-l";
    l.dataset.jour = cleJour(d);
    l.innerHTML = `<p class="ax-jour">${esc(nomJour(d))}</p>`;
    return l;
  }
  function elementMessage(m, neuf) {
    const el = document.createElement("div");
    el.className = "ax-msg " + (m.de === "alix" ? "alix" : "greg") + (neuf ? " ax-nouveau" : "");
    const d = dateDe(m.quand);
    if (d) el.dataset.jour = cleJour(d);
    el.innerHTML = `<span class="ax-cache">${m.de === "alix" ? T.elle : T.vous}</span><p class="ax-bulle"></p><span class="ax-meta-l"><span class="ax-meta">${esc(heure(d))}</span></span>`;
    el.querySelector(".ax-bulle").textContent = m.texte;
    m.el = el;
    if (aDesGestes(m)) {
      // Hors de la zone vivante du fil : annoncer() seul dit « Annulé » ou le refus, une fois.
      const zone = Object.assign(document.createElement("div"), { className: "ax-cartes-m" }), gestes = Object.assign(document.createElement("span"), { className: "ax-gestes" });
      zone.setAttribute("aria-live", "off");
      gestes.setAttribute("aria-live", "off");
      el.querySelector(".ax-bulle").after(zone);
      el.querySelector(".ax-meta-l").appendChild(gestes);
      dessinerGestes(m, derniereParBien());
    }
    if (m.pieces && m.pieces.length) el.querySelector(".ax-meta-l").before(zonePieces(m));
    // Lot 5 : la liste de biens d'une réponse, après ses cartes ; la puce du bien choisi sous la bulle de Greg.
    if (m.de === "alix" && m.liste && m.liste.length) {
      const z = Object.assign(document.createElement("div"), { className: "ax-liste" });
      z.setAttribute("aria-live", "off");
      (el.querySelector(".ax-cartes-m") || el.querySelector(".ax-bulle")).after(z);
      dessinerListe(m);
    }
    if (m.de !== "alix" && m.bien) el.querySelector(".ax-meta-l").before(puceBien(m.bien));
    if (m.echec) marquerSansReponse(el);
    return el;
  }

  // ─── Les gestes d'Alix : cartes, prix barré, Annuler (lot 2) ─────
  const aDesGestes = (m) => m.de === "alix" && ((m.cartes && m.cartes.length) || (m.actions && m.actions.length));
  // Ce que la route a rendu, retenu : les actions et les cartes d'un message, lisibles ; chaque carte devient la plus
  // récente de son bien ou de son client (toutes les cartes d'un même bien montrent le même prix).
  function retenir(m, brut) {
    if (m.de !== "alix") return;
    const actions = Array.isArray(brut.actions) ? brut.actions.filter((a) => a && typeof a.id === "string" && typeof a.bien === "string") : [];
    const cartes = (Array.isArray(brut.cartes) ? brut.cartes : []).filter((c) => c && (c.genre === "bien" || c.genre === "client") && typeof c.ref === "string");
    for (const c of cartes) {
      if (c.genre === "client") { E.clients.set(c.ref, { ...c }); continue; }
      E.biens.set(c.ref, { ...c });
      poserPrix(c.ref, c.prix);
      // La route a lu l'annonce après la gestion : si les prix diffèrent, la gestion relit ce bien.
      const g = prixGestion(c.ref);
      if (g !== null && g !== c.prix) relireTard(c.ref);
    }
    if (actions.length) m.actions = actions.map((a) => ({ ...a }));
    // Lot 5 : la liste d'une réponse (25 biens au plus) ; chaque carte devient la plus récente de son bien, comme les autres.
    const liste = (Array.isArray(brut.liste) ? brut.liste : []).filter((c) => c && c.genre === "bien" && typeof c.ref === "string").slice(0, 25);
    for (const c of liste) {
      E.biens.set(c.ref, { ...c });
      poserPrix(c.ref, c.prix);
      const g = prixGestion(c.ref);
      if (g !== null && g !== c.prix) relireTard(c.ref);
    }
    if (liste.length) {
      m.liste = liste.map((c) => c.ref);
      const v = brut.voir;
      m.voir = v && typeof v.type === "string" && v.type && typeof v.commune === "string" && v.commune ? { type: v.type, commune: v.commune } : null;
    }
    // Le bien de chaque action a sa carte, même si la route ne l'a pas mise sous ce message.
    const refs = cartes.map((c) => c.genre + ":" + c.ref);
    for (const a of actions) if (!refs.includes("bien:" + a.bien) && E.biens.has(a.bien)) refs.push("bien:" + a.bien);
    if (refs.length) m.cartes = refs.map((r) => { const i = r.indexOf(":"); return { genre: r.slice(0, i), ref: r.slice(i + 1) }; });
  }
  // La dernière action de chaque bien dans le fil chargé : la plus récente, et la plus bas dans le fil à égalité.
  function derniereParBien() {
    const d = new Map();
    for (const m of E.messages) for (const a of m.actions || []) {
      const avant = d.get(a.bien);
      if (!avant || (Number(a.quand) || 0) >= (Number(avant.quand) || 0)) d.set(a.bien, a);
    }
    return new Map([...d].map(([b, a]) => [b, a.id]));
  }
  // Le prix d'une carte est le prix courant du bien, tel que la gestion le connaît (l'annonce chargée, prixTexte de
  // app/socle.js). Seule exception : la route (une carte reçue, une annulation réussie) en a dit un depuis, que la gestion
  // n'a pas encore relu ; il vaut jusqu'à ce que l'annonce chargée change (relecture, ou Greg à la main dans la fiche).
  const prixGestion = (ref) => { const g = typeof bienDe === "function" ? bienDe(ref) : null; return g ? prixTexte(g) : null; };
  function poserPrix(ref, prix) {
    const b = E.biens.get(ref);
    if (!b) return;
    Object.assign(b, { prix, frais: !!prix });
    E.gestion.set(ref, prixGestion(ref));
  }
  function prixCarte(ref) {
    const b = E.biens.get(ref), g = prixGestion(ref);
    if (g !== null && E.gestion.get(ref) !== g) { E.gestion.set(ref, g); if (b) b.frais = false; }
    if (b && b.frais) return b.prix;
    return g ?? ((b && b.prix) || "");
  }
  // Les biens à relire, une fois pour tout un lot de messages.
  const aRelire = new Set();
  function relireTard(ref) {
    if (!aRelire.size) setTimeout(() => { const t = new Set(aRelire); aRelire.clear(); relireBiens(t); }, 0);
    aRelire.add(ref);
  }
  const initiales = (nom) => { const p = String(nom || "").trim().split(/\s+/).filter(Boolean); return ((p[0] || "")[0] || "").concat(p.length > 1 ? p[p.length - 1][0] : "").toUpperCase(); };
  // La commune puis la référence (maquette), le prix courant, l'ancien barré ; lus : « titre, commune, référence, prix ».
  const ariaBien = (c, prix, ancien) => [c.titre, c.commune, c.reference, prix].filter(Boolean).join(", ") + (ancien ? " " + T.auLieuDe + " " + ancien : "");
  const prixBien = (prix, ancien) => `<span>${esc(prix)}</span>${ancien ? `<s>${esc(ancien)}</s>` : ""}`;
  function carteBien(c, prix, ancien) {
    const vignette = c.vignette ? `<img src="${esc(c.vignette)}" alt="" loading="lazy" decoding="async">` : "";
    const sous = [c.commune, c.reference].filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join("");
    return `<button type="button" class="ax-carte" data-ax-bien="${esc(c.ref)}" aria-label="${esc(ariaBien(c, prix, ancien))}"><span class="ax-carte-photo">${vignette}</span><span class="ax-carte-tx"><span class="ax-carte-t">${esc(c.titre)}</span>${sous ? `<span class="ax-carte-s">${sous}</span>` : ""}${prix ? `<span class="ax-carte-prix">${prixBien(prix, ancien)}</span>` : ""}</span><span class="ax-chev">${IC.chev}</span></button>`;
  }
  // La fiche d'un client s'ouvre dans Contacts, comme depuis la fiche d'un bien (data-a="voir-recherche") ; sans Contacts
  // ou sans ce client dans la liste chargée, la carte se lit sans s'ouvrir.
  const clientOuvrable = (ref) => { try { return allume("contacts") && RECHERCHES.some((r) => r.id === ref); } catch { return false; } };
  function carteClient(c) {
    const budget = c.budget ? T.jusqua + "\u00a0" + c.budget : "";
    const corps = `<span class="ax-carte-ini" aria-hidden="true">${esc(initiales(c.nom))}</span><span class="ax-carte-tx"><span class="ax-carte-t">${esc(c.nom)}</span>${budget ? `<span class="ax-carte-prix"><span>${esc(budget)}</span></span>` : ""}</span>`;
    const aria = [c.nom, budget].filter(Boolean).join(", ");
    return clientOuvrable(c.ref)
      ? `<button type="button" class="ax-carte" data-ax-client="${esc(c.ref)}" aria-label="${esc(aria)}">${corps}<span class="ax-chev">${IC.chev}</span></button>`
      : `<div class="ax-carte ax-carte-fixe">${corps}</div>`;
  }
  // Les cartes du message et, dans sa ligne d'heure, « Annuler », « Annulé » ou le refus de chaque action. Seul ce qui
  // change est réécrit (le prix d'une carte, la ligne des gestes) : le fil est une zone vivante (role="log"), une carte
  // réécrite y serait relue. Ce que le dessin a posé est retenu par élément (SIG).
  const SIG = new WeakMap();
  function dessinerGestes(m, derniere) {
    const el = m.el, zone = el && el.querySelector(".ax-cartes-m"), gestes = el && el.querySelector(".ax-gestes");
    if (!zone || !gestes) return;
    const actions = m.actions || [];
    const estDerniere = (a) => derniere.get(a.bien) === a.id;
    const items = (m.cartes || []).map((c) => {
      if (c.genre === "client") { const cl = E.clients.get(c.ref); if (!cl) return null; const html = carteClient(cl); return { cle: "client:" + c.ref, fixe: html, html }; }
      const b = E.biens.get(c.ref);
      if (!b) return null;
      const prix = prixCarte(c.ref);
      // L'ancien prix barré : seulement sous la réponse qui porte la dernière baisse du bien, non annulée, et tant que le
      // prix courant est celui qu'elle a posé.
      const baisse = actions.find((a) => a.genre === "prix" && a.bien === c.ref && !a.annulee && estDerniere(a));
      const ancien = baisse && prix === baisse.apresTexte ? baisse.avantTexte : "";
      return { cle: "bien:" + c.ref, fixe: JSON.stringify([b.titre, b.commune, b.reference, b.vignette, !!prix]), prix: prix + "|" + ancien,
        html: carteBien(b, prix, ancien), prixHtml: prixBien(prix, ancien), aria: ariaBien(b, prix, ancien) };
    }).filter(Boolean);
    const enfants = [...zone.children];
    const memes = enfants.length === items.length && items.every((it, i) => { const s = SIG.get(enfants[i]); return s && s.cle === it.cle && s.fixe === it.fixe; });
    if (memes) items.forEach((it, i) => {
      const c = enfants[i], s = SIG.get(c);
      if (it.prix === undefined || s.prix === it.prix) return;
      const p = c.querySelector(".ax-carte-prix");
      if (p) p.innerHTML = it.prixHtml;
      c.setAttribute("aria-label", it.aria);
      s.prix = it.prix;
    });
    else {
      const tenue = enfants.findIndex((c) => c.contains(document.activeElement));
      zone.innerHTML = items.map((it) => it.html).join("");
      [...zone.children].forEach((c, i) => SIG.set(c, { cle: items[i].cle, fixe: items[i].fixe, prix: items[i].prix }));
      // La carte tenue garde le focus quand elle se redessine.
      if (tenue >= 0 && zone.children[tenue]) zone.children[tenue].focus({ preventScroll: true });
    }
    const avait = gestes.contains(document.activeElement);
    // Plusieurs actions annulées dans un même message : « Annulé » une seule fois.
    let annuleDit = false;
    const html = actions.map((a) => {
      if (a.annulee) { if (annuleDit) return ""; annuleDit = true; return `<span class="ax-annule">${T.annule}</span>`; }
      if (E.refus.has(a.id)) return estDerniere(a) ? `<span class="ax-annule">${esc(E.refus.get(a.id))}</span>` : "";
      if (!estDerniere(a) || a.annulable === false) return "";
      const titre = (E.biens.get(a.bien) || {}).titre || "";
      return `<button type="button" class="ax-annuler" data-ax-annuler="${esc(a.id)}" aria-label="${esc(T.annuler + (titre ? ", " + titre : ""))}">${T.annuler}</button>`
        + (E.echecs.has(a.id) ? `<span class="ax-echec">${T.sansReponse}</span>` : "");
    }).join("");
    if (SIG.get(gestes) !== html) { gestes.innerHTML = html; SIG.set(gestes, html); }
    // Pendant l'envoi, « Annuler » se désactive sur place.
    for (const b of gestes.querySelectorAll("[data-ax-annuler]")) b.disabled = E.envoi.has(b.dataset.axAnnuler);
    if (avait && !gestes.contains(document.activeElement)) rendreFocus(true);
  }
  // Une annulation, une réponse nouvelle : chaque message du fil se redessine (« dernière action » se juge sur tout le fil).
  function majGestes() {
    const derniere = derniereParBien();
    for (const m of E.messages) {
      if (m.el && aDesGestes(m)) dessinerGestes(m, derniere);
      if (m.el && m.liste) dessinerListe(m);
    }
  }
  const actionDe = (id) => { for (const m of E.messages) for (const a of m.actions || []) if (a.id === id) return a; return null; };
  function annulerAction(id) {
    const a = actionDe(id);
    if (!a || a.annulee || E.envoi.has(id)) return;
    E.envoi.add(id);
    E.echecs.delete(id);
    majGestes();
    // Le bouton se désactive puis part : le curseur va au champ d'écriture ; au doigt, à la carte du bien, sans clavier.
    const m = E.messages.find((x) => (x.actions || []).includes(a));
    const placer = () => {
      if (!E.ouvert || !rienTenu()) return;
      if (!AU_DOIGT.matches) rendreFocus();
      else poserFocus((m && m.el && m.el.querySelector(`[data-ax-bien="${CSS.escape(a.bien)}"]`)) || D.log);
    };
    placer();
    API.annulerAlix(id).then((r) => {
      const n = (r && r.action) || {};
      Object.assign(a, { annulee: n.annulee ?? Date.now(), annulable: false });
      const b = E.biens.get(a.bien);
      if (b && a.genre === "prix") poserPrix(a.bien, a.avantTexte);
      else if (b && a.avant) Object.assign(b, { masquee: !!a.avant.masquee, archivee: !!a.avant.archivee });
      // Lot 5 : la phrase d'Alix (« Le prix de la villa de … est de nouveau … ») entre au fil avec la carte du bien ; lue
      // par le fil (zone vivante), elle remplace l'annonce « Annulé ». Déjà là (même id) : rien de plus.
      const p = r && r.message;
      const dejaLa = p && p.id != null && p.id !== "" && E.connus.has(String(p.id));
      if (p && typeof p.texte === "string" && p.texte.trim() && !dejaLa) {
        ajouterMessage({ id: p.id ?? null, de: "alix", texte: p.texte, quand: p.quand ?? Date.now(), cartes: p.cartes });
        auBas();
      } else annoncer(T.annule);
      apresGeste([a.bien]);
    }).catch((e) => {
      // Refusée : le bien a changé ailleurs ; la gestion le relit, la carte montre son prix courant.
      if (e && e.statut === 409) { E.refus.set(id, (e.reponse && e.reponse.erreur) || e.message || T.sansReponse); annoncer(E.refus.get(id)); relireBiens(new Set([a.bien])); }
      else { E.echecs.add(id); annoncer(T.sansReponse); }
    }).finally(() => { E.envoi.delete(id); majGestes(); placer(); });
  }
  // Après un geste d'Alix ou une annulation : la fiche du bien et le Suivi se relisent.
  function apresGeste(biens) {
    const touches = new Set(biens);
    if (!touches.size) return;
    if (S.vue === "fiche" && touches.has(S.bien)) lireSuivi(S.bien);
    relireBiens(touches);
  }
  // Le prix ou la visibilité du bien ont changé dans la donnée : la gestion relit ses annonces (socle.js, remplacerBien)
  // et redessine la fiche du bien ou le portefeuille, sauf si une fenêtre est ouverte (un formulaire en cours garde la
  // version qu'il a lue).
  function relireBiens(touches) {
    const voile = document.getElementById("voile");
    if (voile && !voile.hidden) return;
    API.donnees().then((d) => {
      let ici = false, lus = false;
      for (const a of d.annonces || []) if (touches.has(a.slug) && bienDe(a.slug)) { remplacerBien(a); lus = true; if (S.vue === "portefeuille" || (S.vue === "fiche" && S.bien === a.slug)) ici = true; }
      if (ici && (!voile || voile.hidden)) rendreGarder();
      else if (lus) majGestes();
    }).catch(() => {});
  }
  function clicGeste(e) {
    const ann = e.target.closest("[data-ax-annuler]");
    if (ann) { if (!ann.disabled) annulerAction(ann.dataset.axAnnuler); return; }
    // Lot 5 : une carte de « Lequel ? », « Voir les N ».
    const choix = e.target.closest("[data-ax-choix]");
    if (choix) { choisirBien(messageDe(choix), choix.dataset.axChoix); return; }
    const voir = e.target.closest("[data-ax-voir-liste]");
    if (voir) {
      const m = messageDe(voir);
      // Sans type ni commune communs, le portefeuille ne saurait pas filtrer : la liste s'ouvre en entier, sur place.
      if (m && !m.voir) { m.deplie = true; dessinerListe(m); const z = m.el.querySelector(".ax-liste"); if (z && z.children[LISTE_VUE]) z.children[LISTE_VUE].focus({ preventScroll: true }); }
      else voirListe(m);
      return;
    }
    const bien = e.target.closest("[data-ax-bien]");
    if (bien) {
      const slug = bien.dataset.axBien;
      if (!bienDe(slug)) return;
      // Sur iPhone, le panneau se rabat pour montrer la fiche ; ailleurs, elle s'ouvre à côté, panneau ouvert (maquette).
      if (TELEPHONE.matches) fermer(false);
      A.ouvrir(slug);
      if (!E.ouvert) viserTitre();
      return;
    }
    const client = e.target.closest("[data-ax-client]");
    if (client && clientOuvrable(client.dataset.axClient)) {
      if (TELEPHONE.matches) fermer(false);
      A["voir-recherche"](client.dataset.axClient);
      if (!E.ouvert) viserTitre();
    }
  }

  // ─── La liste d'une réponse, « Lequel ? » (lot 5, décisions 9 et 10) ──
  // Quatre cartes au plus : la photo, le titre, le prix seul (le prix courant, comme les cartes du lot 2) ; « Voir les N »
  // au-delà de quatre, seulement quand la liste a un type et une commune communs (`voir`). Sous « Lequel ? », les cartes
  // se choisissent tant que Greg n'a rien écrit après (rechargé, une question déjà répondue ne se choisit plus) ; la
  // choisie garde aria-current le temps de la session, et toutes ouvrent ensuite leur fiche.
  const LISTE_VUE = 4;
  const estLequel = (m) => m.de === "alix" && !!(m.liste && m.liste.length) && m.texte.replace(/\s+/g, " ").trim() === T.lequel;
  const repondue = (m) => { const i = E.messages.indexOf(m); return i < 0 || E.messages.slice(i + 1).some((x) => x.de === "greg"); };
  const messageDe = (el) => E.messages.find((m) => m.el && m.el.contains(el)) || null;
  function carteListe(c, prix, attrs, courant) {
    const vignette = c.vignette ? `<img src="${esc(c.vignette)}" alt="" loading="lazy" decoding="async">` : "";
    return `<button type="button" class="ax-carte" ${attrs} aria-label="${esc(ariaBien(c, prix))}"${courant ? ' aria-current="true"' : ""}><span class="ax-carte-photo">${vignette}</span><span class="ax-carte-tx"><span class="ax-carte-t">${esc(c.titre)}</span>${sousTitreBien(c)}${prix ? `<span class="ax-carte-prix"><span>${esc(prix)}</span></span>` : ""}</span><span class="ax-chev">${IC.chev}</span></button>`;
  }
  // La commune et la référence, comme les cartes du lot 2 : c'est ce qui départage deux biens sous « Lequel ? ».
  function sousTitreBien(c) {
    const sous = [c.commune, c.reference].filter(Boolean).map((t) => `<span>${esc(t)}</span>`).join("");
    return sous ? `<span class="ax-carte-s">${sous}</span>` : "";
  }
  function dessinerListe(m) {
    const z = m.el && m.el.querySelector(".ax-liste");
    if (!z) return;
    const lequel = estLequel(m), choisi = m.id != null ? E.choisis.get(String(m.id)) || "" : "", ouvert = lequel && !choisi && !repondue(m);
    const html = m.liste.slice(0, m.deplie ? m.liste.length : LISTE_VUE).map((ref) => E.biens.get(ref)).filter(Boolean).map((b) => carteListe(b, prixCarte(b.ref),
      ouvert ? `data-ax-choix="${esc(b.ref)}"` : `data-ax-bien="${esc(b.ref)}"`, lequel && choisi === b.ref)).join("")
      + (m.liste.length > LISTE_VUE && !m.deplie ? `<button type="button" class="ax-voir" data-ax-voir-liste>${T.voirLes.trimEnd()}\u00a0${m.liste.length}</button>` : "");
    if (SIG.get(z) === html) return;
    // Le focus reste sur la même carte (ou « Voir les N ») quand la liste se redessine.
    const a = document.activeElement, i = z.contains(a) ? [...z.children].indexOf(a) : -1;
    z.innerHTML = html;
    SIG.set(z, html);
    if (i >= 0 && z.children[i]) z.children[i].focus({ preventScroll: true });
  }
  // La puce du bien choisi, sous la bulle de Greg : la vignette ronde, le titre ; « Bien à l’écran : » pour le lecteur
  // d'écran seulement.
  function puceBien(b) {
    const p = document.createElement("span");
    p.className = "ax-contexte ax-puce-bien";
    p.innerHTML = `<span class="ax-contexte-img">${b.vignette ? `<img src="${esc(b.vignette)}" alt="">` : ""}</span><span class="ax-contexte-t"><span class="ax-cache">${T.bienEcran}</span>${esc(b.titre || "")}</span>`;
    return p;
  }
  const bienPuce = (ref) => { const b = E.biens.get(ref); return b ? { ref, titre: b.titre || "", vignette: b.vignette || "" } : null; };
  // Un toucher sous « Lequel ? » : le message de Greg d'avant repart, avec le bien choisi.
  function choisirBien(m, slug) {
    if (!m || !estLequel(m) || m.id == null || E.choisis.has(String(m.id)) || repondue(m) || E.attente || E.arret || dicteeOccupee()) return;
    const i = E.messages.indexOf(m), greg = m.demande || E.messages.slice(0, i).findLast((x) => x.de === "greg" && x.texte.trim());
    const bien = bienPuce(slug);
    if (!greg || !bien) return;
    E.choisis.set(String(m.id), slug);
    dessinerListe(m);
    envoyer({ texte: greg.texte.trim(), bien });
  }
  // « Voir les N » : le portefeuille sur le site, le groupe du type (« Maison » range aux Villas) et la commune communs à
  // la liste ; sur iPhone, le panneau se rabat d'abord, comme pour la carte d'un bien. Le portefeuille filtre Dubaï et
  // Marbella par quartier, pas par commune : là, le site seul tient lieu de commune.
  function voirListe(m) {
    const b = m && m.voir && m.liste.map((ref) => bienDe(ref)).find(Boolean);
    if (!b) return;
    if (TELEPHONE.matches) fermer(false);
    // Comme « aller-site » (app/actions.js), puis le type et la commune ; les autres filtres et la recherche s'effacent.
    Object.assign(S, { onglet: "", statut: "", trans: "", q: "", site: b.site, groupe: GROUPES[m.voir.type] || "Tous", vue: "portefeuille", bien: null });
    S.lieu = lieu(b) === b.commune ? b.commune : "";
    const q = document.getElementById("q");
    if (q) q.value = "";
    rendre();
    remonter();
    if (!E.ouvert) viserTitre();
  }
  // Les puces de la session reviennent sous la bulle de Greg qui précède leur réponse, à chaque lecture du fil.
  function rattacherPuces(liste) {
    liste.forEach((m, i) => {
      const b = m.de === "alix" && m.id != null && E.puces.get(String(m.id));
      if (!b) return;
      for (let j = i - 1; j >= 0; j--) if (liste[j].de === "greg") { liste[j].bien = b; break; }
    });
    return liste;
  }

  // ─── Le Suivi de la fiche d'un bien (lot 2) ──────────────────────
  // Posé après les chiffres de la fiche (maquette : entre les chiffres et la Présentation), seulement s'il a une ligne.
  // La fiche se redessine souvent (rendre, rendreGarder) : le bloc revient de la dernière lecture, sans nouvel appel ;
  // il se relit en entrant sur la fiche et après un geste sur ce bien.
  const SV = { slug: null, lignes: null, demande: 0, version: 0 };
  function suivreFiche() {
    // La gestion vient de se redessiner : un prix a pu changer (relu, ou Greg dans la fiche) ; les cartes le suivent.
    majGestes();
    const slug = S.vue === "fiche" ? S.bien : null;
    if (slug !== SV.slug) { SV.slug = slug; SV.lignes = null; if (slug) lireSuivi(slug); }
    poserSuivi();
    suivreContact();
  }
  function lireSuivi(slug) {
    const n = ++SV.demande;
    API.suiviAlix(slug).then((r) => {
      if (SV.slug !== slug || SV.demande !== n) return;
      SV.lignes = Array.isArray(r.lignes) ? r.lignes.filter((l) => l && typeof l.texte === "string") : [];
      SV.version++;
      poserSuivi();
    }).catch(() => {});
  }
  // Une devise et son montant ne se séparent jamais en fin de ligne.
  const insecable = (t) => t.replace(/\b(CHF|EUR|AED) (?=\d)/g, "$1\u00a0");
  // Une trace qui porte déjà sa date (« Relancé le 19.12. ») : l'heure seule, la date n'est pas dite deux fois.
  function dateTrace(q, texte = "") { const d = dateDe(q); return d ? (/\b\d{2}\.\d{2}\./.test(texte) ? heure(d) : nomJour(d) + ", " + heure(d)) : ""; }
  function poserSuivi() {
    const vue = document.getElementById("vue");
    if (!vue) return;
    const ancien = vue.querySelector(":scope > .ax-suivi");
    const ici = S.vue === "fiche" && S.bien === SV.slug && SV.lignes && SV.lignes.length;
    if (!ici) { if (ancien) ancien.remove(); return; }
    // Le même bloc déjà posé ne bouge pas : l'observateur de #vue ne se relance pas sur lui-même.
    const cle = SV.slug + "|" + SV.version;
    if (ancien && ancien.dataset.cle === cle) return;
    const html = SV.lignes.map((l) => `<div class="ax-trace"><span class="ax-trace-alix" role="img" aria-label="${T.parAlix}" title="${T.parAlix}">${IC.trace}</span><span class="ax-trace-t">${esc(insecable(l.texte))}</span><span class="ax-trace-q">${esc(dateTrace(l.quand, l.texte))}</span></div>`).join("");
    const bloc = document.createElement("div");
    bloc.className = "bloc ax-suivi";
    bloc.dataset.cle = cle;
    bloc.innerHTML = `<h2 class="grand"><em>${T.suivi}</em></h2><div class="ax-suivi-l">${html}</div>`;
    if (ancien) { ancien.replaceWith(bloc); return; }
    const apres = vue.querySelector(":scope > .specs") || vue.querySelector(":scope > .f-tete");
    if (apres) apres.after(bloc);
  }
  // ─── Le Suivi de la fiche d'un client dans Contacts (lot 5, décision 7) ──
  // Les traces des gestes de « À traiter » sur ce client (GET /alix/traces), chacune avec l'étoile et « Par Alix », dans un
  // bloc « Suivi » après « Sa recherche » ; seulement s'il a une ligne. Relu en entrant sur la fiche et après une relance.
  const RECHERCHE_ID = /^r[0-9a-f]{10}$/;
  const CT = { id: null, traces: null, demande: 0, version: 0 };
  function suivreContact() {
    let id = null;
    try { id = S.vue === "recherches" && allume("contacts") && RECHERCHE_ID.test(String(S.ouverte || "")) ? S.ouverte : null; } catch {}
    if (id !== CT.id) { CT.id = id; CT.traces = null; if (id) lireTraces(id); }
    poserTraces();
  }
  function lireTraces(id) {
    const n = ++CT.demande;
    API.tracesAlix(id).then((r) => {
      if (CT.id !== id || CT.demande !== n) return;
      CT.traces = Array.isArray(r.traces) ? r.traces.filter((t) => t && typeof t.texte === "string") : [];
      CT.version++;
      poserTraces();
    }).catch(() => {});
  }
  function poserTraces() {
    const vue = document.getElementById("vue");
    if (!vue) return;
    const cols = vue.querySelector(".cp-cols"), ancien = vue.querySelector(".ax-c-suivi");
    const ici = cols && CT.id && S.ouverte === CT.id && CT.traces && CT.traces.length;
    if (!ici) { if (ancien) ancien.remove(); return; }
    const cle = CT.id + "|" + CT.version;
    if (ancien && ancien.dataset.cle === cle && ancien.parentNode === cols) return;
    const bloc = document.createElement("section");
    bloc.className = "cp-bloc ax-c-suivi";
    bloc.dataset.cle = cle;
    bloc.innerHTML = `<h2>${T.suivi}</h2><div class="ax-suivi-l">${CT.traces.map((l) => `<div class="ax-trace"><span class="ax-trace-alix" role="img" aria-label="${T.parAlix}" title="${T.parAlix}">${IC.trace}</span><span class="ax-trace-t">${esc(insecable(l.texte))}</span><span class="ax-trace-q">${esc(dateTrace(l.quand, l.texte))}</span></div>`).join("")}</div>`;
    if (ancien) ancien.remove();
    const recherche = cols.querySelector(":scope > .cp-recherche");
    if (recherche) recherche.after(bloc); else cols.prepend(bloc);
  }

  // ─── « Ajoutées par Alix » dans Notes (lot 5, décision 7) ────────
  // Dans la colonne de la liste, quand elle est rangée par dates : les notes écrites par Alix (auteur « alix »), hors des
  // épinglées, passent sous le titre « Ajoutées par Alix », juste après « Épinglées ». Notes réécrit sa liste souvent :
  // chaque réécriture est reprise ici, sans rien toucher quand c'est déjà fait. Une recherche, un groupe, la corbeille
  // (une seule section, sans titre) restent comme Notes les dessine.
  function regrouperNotes() {
    const O = window.OUTILS_NOTES;
    if (!O || typeof O.auteurDe !== "function") return;
    for (const boite of document.querySelectorAll("#n-liste, #n-sections")) regrouperDans(boite, O.auteurDe);
  }
  function regrouperDans(boite, auteurDe) {
    const titre = (sec) => { const t = sec.querySelector(":scope > .n-sec-t"); return t ? t.textContent : ""; };
    const secs = [...boite.querySelectorAll(":scope > .n-sec:not(.ax-n-alix)")];
    if (!secs.some(titre)) return;
    const aRanger = secs.filter((sec) => titre(sec) && titre(sec) !== "Épinglées")
      .flatMap((sec) => [...sec.querySelectorAll(":scope > .n-ln[data-carte]")]).filter((b) => auteurDe(b.dataset.carte) === "alix");
    if (!aRanger.length) return;
    let groupe = boite.querySelector(":scope > .ax-n-alix");
    if (!groupe) {
      groupe = document.createElement("div");
      groupe.className = "n-sec ax-n-alix";
      groupe.innerHTML = `<div class="n-sec-t">${T.ajouteesParAlix}</div>`;
      const epinglees = secs.find((sec) => titre(sec) === "Épinglées");
      if (epinglees) epinglees.after(groupe); else boite.prepend(groupe);
    }
    const actif = document.activeElement;
    for (const b of aRanger) { const sec = b.parentNode; groupe.appendChild(b); if (!sec.querySelector(":scope > .n-ln")) sec.remove(); }
    // Chaque note du groupe porte l'étoile d'Alix, après son titre (maquette).
    for (const b of groupe.querySelectorAll(":scope > .n-ln")) {
      const t = b.querySelector(".n-ln-t");
      if (t && !t.querySelector(".ax-trace-alix")) t.insertAdjacentHTML("beforeend", `<span class="n-ln-i ax-trace-alix" role="img" aria-label="${T.parAlix}">${IC.trace}</span>`);
    }
    if (actif && aRanger.includes(actif) && document.activeElement !== actif) actif.focus({ preventScroll: true });
  }

  // Une suite de messages, avec la ligne du jour quand le jour change (le premier jour compris).
  function fragmentDe(messages, jourAvant) {
    const f = document.createDocumentFragment();
    let jour = jourAvant || "";
    for (const m of messages) {
      const d = dateDe(m.quand), k = cleJour(d);
      if (d && k !== jour) { f.appendChild(elementJour(d)); jour = k; }
      f.appendChild(elementMessage(m, false));
    }
    return { f, jour };
  }
  function viderFil() {
    D.log.textContent = "";
    E.dernierJour = "";
    // Le fil redessiné : seules les vignettes des pièces encore jointes gardent leur adresse blob:.
    const gardees = new Set(E.jointes.map((j) => j.url));
    for (const u of [...E.blobs]) if (!gardees.has(u)) rendreBlob(u);
  }
  function dessinerFil() {
    viderFil();
    if (!E.messages.length) { const p = document.createElement("p"); p.className = "ax-fil-vide"; p.textContent = T.aucun; D.log.appendChild(p); return; }
    const { f, jour } = fragmentDe(E.messages);
    D.log.appendChild(f);
    E.dernierJour = jour;
    if (E.cherche !== null) filtrerFil();
  }
  function retirerVide() { const v = D.log.querySelector(".ax-fil-vide"); if (v) v.remove(); }

  // L'historique, relu à chaque ouverture (WhatsApp et un autre onglet écrivent dans le même fil) ; pas pendant un tour.
  function lireFil() {
    if (E.attente || E.flux || E.lecture) return;
    D.log.setAttribute("aria-busy", "true");
    const gen = ++E.genFil;
    const lecture = E.lecture = API.conversationAlix().then((r) => {
      if (E.lecture !== lecture) return;
      // Un message envoyé pendant la lecture : elle ne le connaît pas. Un fil jamais lu prend alors l'historique devant.
      const depasse = E.attente || E.flux || gen !== E.genFil;
      if (!E.lu && (depasse || E.messages.some(enCours))) { poserHistorique(r); return; }
      if (depasse) return;
      poserFil(r);
      repartir();
    }).catch(() => {
      if (E.lecture !== lecture || E.lu || gen !== E.genFil || E.messages.some(enCours)) return;
      // Le fil n'a jamais été lu : les messages pas envoyés ou sans réponse restent visibles, avec leur marque.
      const restent = messagesEnAttente(), sans = sansReponseGardes([]);
      if (restent.length || sans.length) { E.messages = sans.concat(restent); dessinerFil(); remarquerEnAttente(restent); return; }
      viderFil();
      const p = document.createElement("p"); p.className = "ax-fil-vide"; p.textContent = T.sansReponse; D.log.appendChild(p);
    }).finally(() => { if (E.lecture === lecture) E.lecture = null; D.log.removeAttribute("aria-busy"); });
  }
  // Le fil entier, tel que l'historique le rend, avec les messages qu'il ne connaît pas.
  function poserFil(r) {
    // Ce que la personne tient dans le fil (une carte, « Annuler ») revient au même endroit du même message, redessiné.
    const a = document.activeElement, tenu = a !== D.log && D.log.contains(a) ? messageDe(a) : null;
    const boutonsDe = (m) => [...m.el.querySelectorAll("button, a")], rang = tenu ? boutonsDe(tenu).indexOf(a) : -1;
    const historique = rattacherPuces(rattacherDepots(Array.isArray(r.messages) ? r.messages.map(lu) : []));
    const sans = sansReponseGardes(historique), restent = messagesEnAttente();
    E.messages = rangerParHeure(historique, sans).concat(restent);
    connaitre(E.messages);
    E.suite = r.suite ?? null;
    E.lu = true;
    dessinerFil();
    remarquerEnAttente(restent);
    auBas();
    remplir();
    if (!tenu) return;
    const m = E.messages.find((x) => x.el && (x === tenu || (cleId(x.id) && cleId(x.id) === cleId(tenu.id))));
    const c = m && boutonsDe(m)[rang];
    if (c) c.focus({ preventScroll: true });
    else rendreFocus(true);
  }
  // ─── Rien ne se perd à la relecture ──────────────────────────────
  // Un message « Pas de réponse » (m.echec) n'est peut-être jamais arrivé : il reste au fil, à son heure, tant que
  // l'historique ne le rend pas. Reconnu par son texte et l'heure de son envoi (30 s d'écart d'horloge, et le temps d'un
  // tour au plus), une fois chacun ; les messages répondus prennent d'abord le leur.
  const ECART_MS = 30000;
  const instant = (m) => { const d = dateDe(m.quand); return d ? d.getTime() : 0; };
  const pasParti = (m) => E.enAttente.some((x) => x.el === m.el);
  // Un message échangé dans cette page, que seule une lecture faite après lui connaît.
  const enCours = (m) => !m.echec && !pasParti(m);
  const memeMessage = (local, b) => {
    const ecart = instant(b) - (local.envoi || instant(local));
    return local.de === b.de && local.texte === b.texte && ecart >= -ECART_MS && ecart <= TOUR_MAX_MS + ECART_MS;
  };
  // Les messages de cette page que l'historique rend : [message, le sien].
  function reconnaitre(historique) {
    // Un message déjà affiché avec son id est un autre, même au texte pareil.
    const pris = new Set(E.messages.map((m) => cleId(m.id)).filter(Boolean)), paires = [];
    for (const genre of [enCours, (m) => m.echec]) {
      for (const m of E.messages) {
        if (m.id != null || !genre(m)) continue;
        const b = historique.find((x) => !pris.has(cleId(x.id)) && memeMessage(m, x));
        if (b) { pris.add(cleId(b.id)); paires.push([m, b]); }
      }
    }
    return paires;
  }
  function sansReponseGardes(historique) {
    const rendus = new Set(reconnaitre(historique).map(([m]) => m));
    rendus.forEach(oublierMessage);
    return E.messages.filter((m) => m.echec && !rendus.has(m));
  }
  // Un message « Pas de réponse » arrivé après tout : sa marque part.
  function leverSansReponse(m) {
    m.echec = false;
    for (const x of m.el.querySelectorAll(".ax-meta-l > .ax-echec")) x.remove();
  }
  // Des messages quittent le fil, et la ligne d'un jour avec le dernier des siens.
  function retirerDuFil(liste) {
    for (const m of liste) m.el.remove();
    E.messages = E.messages.filter((m) => !liste.includes(m));
    for (const j of D.log.querySelectorAll(".ax-jour-l")) if (!j.nextElementSibling || j.nextElementSibling.classList.contains("ax-jour-l")) j.remove();
    const jours = D.log.querySelectorAll(".ax-jour-l");
    E.dernierJour = jours.length ? jours[jours.length - 1].dataset.jour : null;
  }
  function rangerParHeure(historique, sans) {
    const l = [...historique];
    for (const m of sans) { const i = l.findIndex((x) => instant(x) > instant(m)); l.splice(i < 0 ? l.length : i, 0, m); }
    return l;
  }
  // L'historique d'un fil jamais lu, posé devant ce qui s'est déjà dit dans cette page. Les « Pas de réponse » d'avant
  // prennent leur place dans l'historique.
  function poserHistorique(r) {
    const tout = rattacherPuces(rattacherDepots(Array.isArray(r && r.messages) ? r.messages.map(lu) : []));
    const affiches = new Set(E.messages.map((m) => cleId(m.id)).filter(Boolean)), rendus = [];
    for (const [m, b] of reconnaitre(tout)) {
      oublierMessage(m);
      if (m.echec) { rendus.push(m); continue; }
      m.id = b.id;
      affiches.add(cleId(b.id));
    }
    const premier = E.messages.findIndex(enCours);
    const avant = E.messages.filter((m, i) => m.echec && !rendus.includes(m) && i < premier);
    retirerDuFil(rendus.concat(avant));
    const plus = rangerParHeure(tout.filter((b) => !affiches.has(cleId(b.id))), avant);
    connaitre(tout);
    E.suite = r.suite ?? null;
    E.lu = true;
    if (plus.length) poserDevant(plus);
    else if (!E.messages.length) dessinerFil();
    if (E.cherche !== null) filtrerFil();
    auBas();
    remplir();
  }

  // Gardés dans ce navigateur (app/brouillons.js : par compte, 24 heures, effacés à la déconnexion) : les messages « Pas
  // envoyé » (alix:m:) et « Pas de réponse » (alix:s:), un par clé, et le texte du champ (alix:champ:, un par page) quand la
  // page se quitte ou passe en arrière-plan (l'iPhone peut la fermer sans rien dire).
  const GARDE_MS = 24 * 3600 * 1000;
  let nGarde = 0;
  // Cette page. Le verrou dit aux autres qu'elle est encore ouverte : ce qu'elle garde en arrière-plan reste à elle.
  const PAGE = Date.now().toString(36) + Math.random().toString(36).slice(2, 8), VERROU = "fsp-alix:";
  const pagesOuvertes = () => (navigator.locks && navigator.locks.query ? navigator.locks.query().then((l) => new Set((l.held || []).map((v) => v.name)), () => new Set()) : Promise.resolve(new Set()));
  function garderMessage(m, genre, page) {
    if (typeof BROUILLON === "undefined") return;
    oublierMessage(m);
    const id = `alix:${genre}:${Date.now()}-${++nGarde}-${Math.random().toString(36).slice(2, 8)}`;
    BROUILLON.garderNote(id, { texte: m.texte, quand: instant(m) || Date.now(), bien: m.bien || null, ...(m.envoi ? { envoi: m.envoi } : {}), ...(page ? { page } : {}),
      jointes: (m.jointes || m.pieces || []).map((p) => ({ id: p.id, nom: p.nom, genre: p.genre, type: p.type })) });
    // Un stockage plein ou fermé : le message vit dans la page seule.
    if (BROUILLON.lireNote(id)) m.garde = { id, t: Date.now() };
  }
  function oublierMessage(m) { if (m.garde) { BROUILLON.effacer(m.garde.id); m.garde = null; } }
  // Un message pas envoyé ne part que d'un onglet : sa clé disparue, un autre l'a pris (ou la session s'est fermée).
  const prisAilleurs = (m) => !!m.garde && Date.now() - m.garde.t < GARDE_MS && !BROUILLON.lireNote(m.garde.id);
  function retirerPris(m) {
    E.enAttente = E.enAttente.filter((x) => x !== m);
    retirerDuFil(E.messages.filter((x) => x.el === m.el));
    if (!E.messages.length && E.lu) dessinerFil();
  }
  function reprendreGardes() {
    if (typeof BROUILLON === "undefined") return;
    const gardes = BROUILLON.lireTous("alix:").filter((g) => /^alix:(?:[ms]|champ):/.test(g.id) && typeof g.val.texte === "string");
    reprendre(gardes.filter((g) => !g.val.page));
    // Gardé par une page passée en arrière-plan : à reprendre seulement si elle s'est fermée depuis.
    const autres = gardes.filter((g) => g.val.page);
    if (autres.length) pagesOuvertes().then((ouvertes) => { reprendre(autres.filter((g) => !ouvertes.has(VERROU + g.val.page) && BROUILLON.lireNote(g.id))); majEnvoi(); });
    if (navigator.locks) navigator.locks.request(VERROU + PAGE, () => new Promise(() => {})).catch(() => {});
    window.addEventListener("storage", (e) => {
      if (e.newValue !== null) return;
      for (const m of [...E.enAttente]) if (m.garde && e.key === BROUILLON.cle(m.garde.id) && prisAilleurs(m)) retirerPris(m);
    });
    // La page se quitte (session fermée, rechargement) ou passe en arrière-plan : le texte du champ, et le message qui
    // attend sa réponse. pagehide vient avant visibilitychange quand la page se quitte : le dernier mot est à lui.
    let quittee = false;
    const garderPage = (page) => {
      BROUILLON.garderNote("alix:champ:" + PAGE, { texte: D.champ.value, ...(page ? { page } : {}) });
      const m = E.encours && messageDe(E.encours.mien);
      if (m) garderMessage(m, "s", page);
    };
    window.addEventListener("pagehide", () => { quittee = true; garderPage(); });
    window.addEventListener("pageshow", () => { quittee = false; BROUILLON.effacer("alix:champ:" + PAGE); });
    document.addEventListener("visibilitychange", () => {
      if (quittee) return;
      if (document.visibilityState === "hidden") garderPage(PAGE);
      else BROUILLON.effacer("alix:champ:" + PAGE);
    });
  }
  function reprendre(gardes) {
    // Un champ ne reprend qu'un texte, le dernier écrit ; les autres attendent la page suivante.
    const champ = gardes.filter((g) => g.id.startsWith("alix:champ:")).sort((a, b) => b.t - a.t)[0];
    if (champ && !D.champ.value) { D.champ.value = champ.val.texte.slice(0, 4000); BROUILLON.effacer(champ.id); }
    for (const g of gardes.filter((x) => !x.id.startsWith("alix:champ:")).sort((a, b) => a.val.quand - b.val.quand)) {
      const { texte, quand, bien, envoi } = g.val, jointes = (Array.isArray(g.val.jointes) ? g.val.jointes : [])
        .filter((p) => p && typeof p.id === "string" && (p.genre === "document" || p.genre === "image")).map((p) => ({ id: p.id, nom: p.nom, genre: p.genre, type: p.type }));
      const el = ajouterMessage({ de: "greg", texte, quand, bien, pieces: piecesLues(jointes) });
      if (!el) continue;
      const garde = { id: g.id, t: g.t };
      if (g.id.startsWith("alix:s:")) { Object.assign(messageDe(el), { echec: true, garde, envoi }); marquerSansReponse(el); continue; }
      // Écrit avant que la page se ferme : il attend « Réessayer », et ne part pas de lui-même.
      const m = { el, texte, quand, bien, jointes, garde, rendu: true };
      E.enAttente.push(m);
      marquerPasEnvoye(m);
    }
  }

  // Les marques de WhatsApp qu'Alix écrit (*gras*, _italique_, ~barré~, ```fixe```) : le panneau montre le texte sans
  // elles (essai du 18.12.2026 : « *Essai Alix panneau* »). Seulement autour d'un mot ou d'un groupe de mots, collées à
  // lui : un astérisque seul, « 3 * 4 » ou une adresse avec « _ » restent tels quels.
  const MARQUES = /(^|[\s(«"'“‘\[])(```|[*_~])(?=\S)([^\n]*?\S)\2(?=$|[\s).,;:!?»"'”’…\]])/g;
  const sansMarques = (t) => t.replace(MARQUES, (_, avant, m, mots) => (mots.includes(m) ? _ : avant + mots));
  const texteDe = (de, t) => (de === "alix" ? sansMarques(String(t ?? "")) : String(t ?? ""));
  // Un message de l'historique : sa forme, et ses gestes retenus (lot 2).
  function lu(brut) {
    const de = brut.de === "alix" ? "alix" : "greg";
    const m = { id: brut.id ?? null, de, texte: texteDe(de, brut.texte), quand: brut.quand, pieces: piecesLues(brut.pieces) };
    retenir(m, brut);
    return m;
  }
  // Un fil plus court que le panneau va chercher plus ancien, jusqu'à le remplir.
  function remplir() { if (E.cherche === null && E.suite != null && D.fil.scrollHeight <= D.fil.clientHeight + 120) chargerAncien(); }
  // Plus ancien en remontant : la page d'avant se pose au début du fil, sans faire bouger ce qu'on lit.
  function chargerAncien() {
    // La recherche porte sur le fil chargé : rien de plus ancien tant qu'elle est ouverte.
    if (E.ancien || E.suite == null || !E.lu || E.cherche !== null) return;
    E.ancien = true;
    const avant = E.suite;
    API.conversationAlix(avant).then((r) => {
      if (E.suite !== avant) return;
      const plus = rattacherPuces(rattacherDepots(Array.isArray(r.messages) ? r.messages.map(lu) : []));
      // Un « Pas de réponse » que cette page d'avant rend : elle seule le montre.
      const rendus = reconnaitre(plus).map(([m]) => m).filter((m) => m.echec);
      rendus.forEach(oublierMessage);
      retirerDuFil(rendus);
      connaitre(plus);
      E.suite = r.suite ?? null;
      if (!plus.length) return;
      poserDevant(plus);
      if (E.cherche !== null) filtrerFil();
    }).catch(() => {}).finally(() => { E.ancien = false; setTimeout(remplir, 0); });
  }

  function poserDevant(plus) {
    E.messages = plus.concat(E.messages);
    const { f, jour } = fragmentDe(plus);
    retirerVide();
    // Le jour de la page d'avant continue au début du fil : sa ligne n'est pas répétée.
    const premier = D.log.firstElementChild;
    if (premier && premier.classList.contains("ax-jour-l") && premier.dataset.jour === jour) premier.remove();
    if (!D.log.firstElementChild) E.dernierJour = jour;
    D.log.insertBefore(f, D.log.firstChild);
    if (plus.some(aDesGestes)) majGestes();
  }

  // Un message au bout du fil ; rend son élément (les lots suivants y poseront cartes et gestes).
  // `pieces` : déjà lues (piecesLues) ; `surPlace` : le message prend la place d'un élément du fil (la carte qui se
  // composait), sans arriver une seconde fois.
  function ajouterMessage(m, surPlace) {
    if (!D.log) return null;
    const de = m.de === "alix" ? "alix" : "greg";
    const msg = { id: m.id ?? null, de, texte: texteDe(de, m.texte), quand: m.quand ?? Date.now(), pieces: Array.isArray(m.pieces) ? m.pieces : [] };
    if (m.bien) msg.bien = m.bien;
    retenir(msg, m);
    E.messages.push(msg);
    connaitre([msg], false);
    // Greg écrit : un « Lequel ? » resté ouvert est répondu, ses cartes ouvrent la fiche.
    if (de === "greg") for (const x of E.messages) if (x.el && estLequel(x)) dessinerListe(x);
    retirerVide();
    const d = dateDe(msg.quand), k = cleJour(d);
    if (d && k !== E.dernierJour) { D.log.appendChild(elementJour(d)); E.dernierJour = k; }
    const el = elementMessage(msg, !CALME_AX.matches && !surPlace);
    D.log.appendChild(el);
    // Pendant la recherche, il suit le filtre ; une réponse qui va s'écrire mot à mot attend d'être finie (recevoir).
    if (E.cherche !== null && !m.enFlux) filtrerFil();
    return el;
  }

  // ─── La recherche dans le fil (lot 6, décisions 1 et 2) ──────────
  // Sans accents ni casse : « vandoeuvres » trouve « Vandœuvres » (maquette, plat). L'apostrophe droite vaut la courbe, une
  // espace vaut l'insécable.
  const plat = (t) => String(t || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/œ/g, "oe").replace(/æ/g, "ae").replace(/[’‘]/g, "'").replace(/[\u00a0\u202f]/g, " ");
  // Un texte en morceaux, ceux qui contiennent le mot marqués ; plat lettre à lettre garde la place de chaque lettre (maquette,
  // decouper).
  function decouper(t, q) {
    let p = "";
    const pos = [];
    for (let i = 0; i < t.length; i++) { const c = plat(t[i]); for (let k = 0; k < c.length; k++) pos.push(i); p += c; }
    const out = [];
    let de = 0, j = p.indexOf(q);
    while (j >= 0) {
      const a = Math.max(pos[j], de), z = pos[j + q.length - 1] + 1; // « æ » compte deux lettres, jamais écrit deux fois
      if (a > de) out.push({ t: t.slice(de, a) });
      if (z > a) out.push({ t: t.slice(a, z), trouve: true });
      de = Math.max(de, z);
      j = p.indexOf(q, j + q.length);
    }
    if (de < t.length) out.push({ t: t.slice(de) });
    return out;
  }
  // Ce que la recherche lit d'un message : son texte et ce que ses cartes montrent (titre, commune et référence d'un bien, nom
  // d'un client), les biens de sa liste, le titre de ses pièces.
  const texteBien = (b) => (b ? [b.titre, b.commune, b.reference].filter(Boolean).join(" ") : "");
  function texteCherche(m) {
    const t = [m.texte];
    for (const c of m.cartes || []) t.push(c.genre === "client" ? (E.clients.get(c.ref) || {}).nom || "" : texteBien(E.biens.get(c.ref)));
    for (const r of m.liste || []) t.push(texteBien(E.biens.get(r)));
    for (const p of m.pieces || []) t.push(titrePiece(p));
    return t.join("\n");
  }
  // Le mot surligné dans la bulle, dans ses nœuds texte seulement : jamais dans le HTML d'une carte ou d'un lien.
  const SURLIGNE = new WeakMap();
  function surligner(bulle, q) {
    if (!bulle || (SURLIGNE.get(bulle) || "") === q) return;
    SURLIGNE.set(bulle, q);
    for (const k of [...bulle.querySelectorAll("mark.ax-trouve")]) k.replaceWith(document.createTextNode(k.textContent));
    bulle.normalize();
    if (!q) return;
    const noeuds = [], w = document.createTreeWalker(bulle, NodeFilter.SHOW_TEXT);
    while (w.nextNode()) noeuds.push(w.currentNode);
    for (const n of noeuds) {
      const morceaux = decouper(n.data, q);
      if (!morceaux.some((x) => x.trouve)) continue;
      const f = document.createDocumentFragment();
      for (const x of morceaux) {
        if (!x.trouve) { f.appendChild(document.createTextNode(x.t)); continue; }
        const k = document.createElement("mark");
        k.className = "ax-trouve";
        k.textContent = x.t;
        f.appendChild(k);
      }
      n.replaceWith(f);
    }
  }
  // Seuls restent les messages qui contiennent le mot ; un jour sans message visible se cache ; le compte est lu. Recherche
  // fermée (ou vide) : tout revient, sans surlignage. Le message qui s'écrit mot à mot n'est ni filtré ni surligné.
  function filtrerFil() {
    if (!D.log) return;
    const q = E.cherche === null ? "" : plat(E.cherche.trim());
    const ecrit = E.flux && E.flux.el;
    let n = 0;
    for (const m of E.messages) {
      if (!m.el || m.el === ecrit) continue;
      const vu = !q || plat(texteCherche(m)).includes(q);
      m.el.hidden = !vu;
      if (vu && q) n++;
      surligner(m.el.querySelector(".ax-bulle"), vu ? q : "");
    }
    let jour = null, vuJour = true;
    for (const el of D.log.children) {
      if (el.classList.contains("ax-jour-l")) { if (jour) jour.hidden = !vuJour; jour = el; vuJour = !q; continue; }
      if (!el.hidden && !el.classList.contains("ax-fil-vide")) vuJour = true;
    }
    if (jour) jour.hidden = !vuJour;
    // « Aucun message » dans le fil, une seule fois (un fil déjà vide le dit déjà).
    const vide = D.log.querySelector(".ax-fil-vide-q"), aucun = !!q && !n && !ecrit && !D.log.querySelector(".ax-fil-vide:not(.ax-fil-vide-q)");
    if (aucun && !vide) { const p = document.createElement("p"); p.className = "ax-fil-vide ax-fil-vide-q"; p.textContent = T.aucun; D.log.appendChild(p); }
    else if (!aucun && vide) vide.remove();
    if (D.qStatut) {
      const t = q ? (n ? nombreDe(n, T.message, T.messages) : T.aucun) : "";
      if (D.qStatut.textContent !== t) D.qStatut.textContent = t;
    }
  }
  // Le champ se construit et prend le focus dans le clic même : aucune lettre ne se perd, et sur iPhone le clavier s'ouvre
  // (le focus vient du toucher).
  let tLive = 0;
  function ouvrirRecherche() {
    if (E.cherche !== null) return;
    E.cherche = "";
    const q = document.createElement("label");
    q.className = "ax-fil-q";
    q.innerHTML = `${IC.loupe}<input id="ax-fil-q" type="search" placeholder="${T.rechercher}" aria-label="${T.rechercher}" autocomplete="off" autocapitalize="none" spellcheck="false" enterkeyhint="search" maxlength="120"><span class="ax-cache" role="status"></span>`;
    D.tete.insertBefore(q, D.loupe);
    D.q = q.querySelector("input");
    D.qStatut = q.querySelector("[role=status]");
    D.q.addEventListener("input", () => { if (E.cherche === null) return; E.cherche = D.q.value; filtrerFil(); });
    D.q.addEventListener("keydown", (e) => {
      if (e.isComposing) return;
      // Échap ferme la recherche, pas le panneau.
      if (e.key === "Escape") { e.preventDefault(); fermerRecherche(true); }
      // Au doigt, « Rechercher » rabat le clavier : les résultats se lisent.
      else if (e.key === "Enter") { e.preventDefault(); if (AU_DOIGT.matches) D.q.blur(); }
    });
    majLoupe(true);
    D.panneau.classList.add("ax-en-cherche");
    clearTimeout(tLive);
    D.log.setAttribute("aria-live", "off");
    D.q.focus({ preventScroll: true });
  }
  // rendre : le focus revient à la loupe (Échap, la croix) ; il y revient aussi s'il était dans le champ.
  function fermerRecherche(rendre) {
    if (E.cherche === null) return;
    E.cherche = null;
    const q = D.tete.querySelector(".ax-fil-q");
    if (rendre || (q && q.contains(document.activeElement))) D.loupe.focus({ preventScroll: true });
    if (q) q.remove();
    D.q = D.qStatut = null;
    majLoupe(false);
    D.panneau.classList.remove("ax-en-cherche");
    filtrerFil();
    if (E.ouvert) remplir();
    // Le fil revient entier sans être relu par le lecteur d'écran : il ne s'annonce de nouveau qu'ensuite.
    clearTimeout(tLive);
    tLive = setTimeout(() => { if (E.cherche === null) D.log.setAttribute("aria-live", "polite"); }, 100);
  }
  function majLoupe(ouverte) {
    const t = ouverte ? T.fermerRecherche : T.rechercher;
    D.loupe.setAttribute("aria-expanded", String(ouverte));
    D.loupe.setAttribute("aria-label", t);
    D.loupe.title = t;
    D.loupe.innerHTML = ouverte ? IC.croix : IC.loupe;
  }

  // ─── La relecture du fil (lot 5, décision 6) ─────────────────────
  // Toutes les 30 s tant que le panneau est ouvert et la page visible (panneau fermé, le socle peut dormir ; le retour sur
  // la page relit une fois) : GET ?relire=1 (la dernière page, sans
  // prolonger la session). Jamais pendant un tour, une lecture du fil ou une réponse qui s'écrit ; une relecture partie
  // avant un envoi ou une lecture est jetée (genFil). Un id déjà vu ne fait jamais une seconde bulle ; la bulle de Greg
  // posée par le panneau (sans id) prend celui du fil quand le texte est le même. La première relecture (ou la première
  // lecture du fil) pose ce qui est déjà là sans rien colorer. Ensuite, un message nouveau entre au fil s'il a été lu ;
  // panneau fermé, un message nouveau d'Alix passe le bouton en sable.
  const RELECTURE_MS = 30000;
  let tRelecture = 0;
  const cleId = (id) => (id === null || id === undefined || id === "" ? "" : String(id));
  function connaitre(liste, base = true) { for (const m of liste) { const k = cleId(m.id); if (k) E.connus.add(k); } if (base) E.base = true; }
  function planifierRelecture() {
    clearTimeout(tRelecture);
    if (document.visibilityState === "visible" && E.ouvert) tRelecture = setTimeout(relire, RELECTURE_MS);
  }
  function relire() {
    clearTimeout(tRelecture);
    if (document.visibilityState !== "visible") return;
    if (E.relecture) return;
    if (E.attente || E.flux || E.encours || E.lecture) { planifierRelecture(); return; }
    const gen = E.genFil;
    E.relecture = true;
    API.relireAlix().then((r) => {
      if (gen !== E.genFil || E.attente || E.flux || E.encours || E.lecture) return;
      // La lecture de l'ouverture a échoué : celle-ci la remplace.
      if (E.ouvert && !E.lu) { if (E.messages.some(enCours)) poserHistorique(r); else { poserFil(r); repartir(); } return; }
      integrerRelus(Array.isArray(r && r.messages) ? r.messages : []);
    }).catch(() => {}).finally(() => { E.relecture = false; planifierRelecture(); });
  }
  function integrerRelus(brutes) {
    const lisibles = brutes.filter((b) => b && (b.de === "greg" || b.de === "alix") && typeof b.texte === "string" && cleId(b.id));
    if (!E.base) { connaitre(lisibles); return; }
    const neufs = [];
    for (const b of lisibles) {
      const k = cleId(b.id);
      if (E.connus.has(k)) continue;
      E.connus.add(k);
      const de = b.de === "alix" ? "alix" : "greg", t = texteDe(de, b.texte);
      const libres = E.messages.filter((m) => m.id == null && m.de === de && m.texte === t && !pasParti(m));
      const local = libres.find((m) => !m.echec) || libres.find((m) => memeMessage(m, { de, texte: t, quand: b.quand }));
      if (local) { local.id = b.id; oublierMessage(local); if (local.echec) leverSansReponse(local); continue; }
      neufs.push(b);
    }
    if (!neufs.length) return;
    if (E.lu) {
      const enBas = Math.abs(D.fil.scrollTop) < 80;
      for (const b of neufs) ajouterMessage({ ...b, pieces: piecesLues(b.pieces).filter((p) => p.origine !== "depot") });
      majGestes();
      if (enBas) auBas();
    }
    if (neufs.some((b) => b.de === "alix")) {
      if (E.ouvert) annoncer(T.nouveau);
      else { E.nonLu = true; majBouton(); }
    }
    lireTaches();
  }

  // ─── À traiter (lot 3, maquette : classes ax-taches, ax-tache-*) ──
  // Au-dessus du fil, ce qui attend le compte (gestion/alix-traiter.mjs), du plus urgent au moins urgent : trois lignes,
  // le reste derrière « Voir les N ». Le titre replie le bandeau ; replié, il reste replié quand une ligne arrive (seul
  // le nombre change). Une ligne touchée s'ouvre sur place avec ses gestes ; la réponse d'un geste remplace les lignes,
  // le focus passe à la ligne suivante (ou au champ), et la phrase d'Alix arrive dans le fil quand `trace` est vrai.
  // Échap ferme d'abord une ligne ouverte ; sans ligne ouverte, il ferme le panneau comme avant.
  const B = { lignes: [], total: 0, replie: false, plus: false, ouverte: "", etape: {}, nom: "", nomErreur: "", envoi: "", erreur: {}, demande: 0, pose: 0, coup: null };
  const VISIBLES = 3;
  // Un numéro en chiffres internationaux, comme la route (00 et un 0 national suisse ramenés à l'indicatif).
  function chiffresDe(numero) {
    let c = String(numero || "").replace(/\D/g, "");
    if (c.startsWith("00")) c = c.slice(2);
    else if (/^0[1-9]/.test(c)) c = "41" + c.slice(1);
    return c.length >= 6 ? c : "";
  }
  const majuscule = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1) : t);
  const minuscule = (t) => (t ? t.charAt(0).toLowerCase() + t.slice(1) : t);
  const nombreDe = (n, un, plusieurs) => n + "\u00a0" + (n > 1 ? plusieurs : un);
  // Ce qu'une ligne montre : la marque (initiales ou icône), le nom, ce qu'elle attend ; `ouvrable` : elle a des gestes.
  // Un numéro affiché (lot 6, décision 4) : la forme de telephone() (app/socle.js), « +41 79 000 11 11 » ; un pays inconnu
  // reste « + » et ses chiffres. Les liens tel: et wa.me gardent chiffresDe.
  const numeroVu = (t) => (t ? telephone(t) || String(t) : "");
  function vueLigne(l) {
    const p = l.personne || {}, qui = p.nom || numeroVu(p.telephone);
    switch (l.genre) {
      case "relance": return { ini: p.initiales || initiales(qui), nom: qui, quoi: T.relancer, ouvrable: true };
      case "appel": return { ini: p.initiales || initiales(qui), nom: qui, quoi: l.reportee && l.rappel ? (l.jour === "aujourdhui" ? T.rappelAujourdhui : T.rappelDemain) + l.rappel : T.attendAppel, ouvrable: true };
      case "visiteur": { const n = Math.max(1, Number(l.messages) || 0); return { ic: IC.msg, nom: numeroVu(p.telephone) || qui, quoi: T.sansNom + nombreDe(n, "message", "messages").replace("\u00a0", " "), ouvrable: true }; }
      case "match": return { ic: IC.lien, nom: nombreDe(Number(l.nombre) || 0, "bien", "biens").replace("\u00a0", " ") + T.aRapprocher, quoi: T.match, va: true };
      case "brouillon": return { ic: IC.doc, nom: (l.bien && l.bien.titre) || "", quoi: T.brouillon, ouvrable: true };
      // Un rappel et un envoi préparé se lisent en entier (`long`) : Greg décide sur ce qui est écrit là.
      case "rappel": return { ic: IC.msg, nom: majuscule(String(l.texte || "")), quoi: T.rappel, coche: true, long: true };
      // Lot 4 : l'envoi préparé par Alix, ses gestes toujours visibles (planche Alix-envoi) ; le numéro dessous, sauf
      // s'il tient déjà lieu de nom ; puis le document, à défaut le titre (« Référence X » à un partenaire) que le
      // message ne dit pas déjà.
      // Avec le mot de passe du bien : « <titre>, avec le mot de passe » ; sans titre, jamais « avec le mot de passe » seul.
      case "envoi": return { ic: IC.doc, nom: String(l.question || "").replace(/ \?$/, "\u00a0?"),
        quoi: l.motDePasse === true && l.titre ? l.titre + ", " + T.avecMotDePasse : l.document || (l.titre && !String(l.texte || "").toLowerCase().includes(l.titre.toLowerCase()) ? l.titre : ""), ouverte: true, long: true,
        numero: p.telephone && (chiffresDe(p.nom) || p.nom) !== (chiffresDe(p.telephone) || p.telephone) ? numeroVu(p.telephone) : "" };
      // Lot 5 : « Dans les notes ? », le texte repris dessous, Oui et Non toujours à droite (maquette, avecOuiNon).
      case "note": return { ic: IC.question, nom: String(l.question || "").replace(/ \?$/, "\u00a0?"), quoi: String(l.texte || ""), ouiNon: true };
      default: return null;
    }
  }

  function brancherTaches() {
    D.taches.addEventListener("click", clicTache);
    // Une touche tenue ne vaut qu'un geste : la répétition d'Entrée presserait la ligne suivante.
    D.taches.addEventListener("keydown", (e) => { if (e.repeat && (e.key === "Enter" || e.key === " ") && e.target.closest("button, a")) e.preventDefault(); });
    D.taches.addEventListener("submit", (e) => { e.preventDefault(); const f = e.target.closest("[data-ax-nom]"); if (f) enregistrerNom(f.dataset.axNom); });
    D.taches.addEventListener("input", (e) => {
      if (!e.target.matches(".ax-tache-input")) return;
      B.nom = e.target.value;
      if (B.nomErreur) { B.nomErreur = ""; e.target.removeAttribute("aria-invalid"); const err = D.taches.querySelector(".ax-tache-err"); if (err) err.remove(); }
    });
    D.taches.addEventListener("keydown", (e) => {
      if (e.key !== "Escape" || e.defaultPrevented || !B.ouverte) return;
      e.preventDefault();
      const id = B.ouverte;
      fermerLigne();
      focaliser(`[data-ax-ligne="${CSS.escape(id)}"]`);
    });
  }

  // Lu à l'ouverture du panneau, après chaque réponse d'Alix, au chargement ; une lecture plus récente l'emporte.
  function lireTaches() {
    if (!D.taches) return;
    const n = ++B.demande;
    API.aTraiterAlix().then((r) => { if (n === B.demande) poserTaches(r); }).catch(() => {});
  }
  function poserTaches(r) {
    B.lignes = (Array.isArray(r && r.lignes) ? r.lignes : []).filter((l) => l && typeof l.id === "string" && vueLigne(l));
    B.total = B.lignes.length;
    if (B.ouverte && !B.lignes.some((l) => l.id === B.ouverte)) fermerLigne(true);
    for (const id of Object.keys(B.etape)) if (!B.lignes.some((l) => l.id === id)) delete B.etape[id];
    dessinerTaches();
    majBouton();
  }
  function fermerLigne(sansDessin) {
    B.ouverte = ""; B.nom = ""; B.nomErreur = "";
    if (!sansDessin) dessinerTaches();
  }

  const att = (t) => esc(String(t ?? ""));
  // Pendant l'envoi d'un geste, les boutons s'éteignent sans `disabled` : celui qui a le focus le garde (clicTache).
  const eteint = () => (B.envoi ? ' aria-disabled="true"' : "");
  function gesteBouton(texte, aria, attrs, plein) {
    return `<button type="button" class="btn${plein ? "" : " btn-blanc"}" aria-label="${att(aria)}" ${attrs}${eteint()}>${texte}</button>`;
  }
  function gesteLien(texte, aria, href, attrs, plein, dehors) {
    return `<a class="btn${plein ? "" : " btn-blanc"}" href="${att(href)}" aria-label="${att(aria)}" ${attrs}${dehors ? ' target="_blank" rel="noopener"' : ""}>${texte}</a>`;
  }
  // Ce que montre une ligne ouverte : ses gestes, puis la question qui ferme la boucle, ou le champ du nom.
  function zoneDe(l, v) {
    const id = att(l.id), et = B.etape[l.id] || "", qui = v.nom, tel = chiffresDe(l.personne && l.personne.telephone);
    const err = B.erreur[l.id] ? `<p class="ax-tache-err">${esc(B.erreur[l.id])}</p>` : "";
    const question = (q) => `<div class="ax-tache-q"><span class="ax-tache-qt">${esc(String(q).replace(/ ([?!:;])/g, "\u00a0$1"))}</span><span class="ax-oui-non">${
      gesteBouton(T.oui, T.oui, `data-ax-geste="oui" data-ax-id="${id}"`, false)}${gesteBouton(T.plusTard, T.plusTard, `data-ax-geste="plus-tard" data-ax-id="${id}"`, false)}</span></div>`;
    const gestes = (h) => `<div class="ax-tache-gestes">${h}</div>`;
    let corps = "";
    if (l.genre === "relance") {
      // Sans numéro, ni Appeler ni WhatsApp : la question vient tout de suite, sous Contact.
      const contact = gesteBouton(T.contact, "Contact de " + qui, `data-ax-va="contact" data-ax-id="${id}"`, false);
      if (et === "q" || !tel) corps = (tel ? "" : gestes(contact)) + question(l.question || "Relancé ?");
      else corps = gestes(gesteLien(T.appeler, T.appeler + " " + qui, "tel:+" + tel, `data-ax-etape="q" data-ax-id="${id}"`, true)
        + gesteLien(T.whatsapp, "WhatsApp, écrire à " + qui, "https://wa.me/" + tel, `data-ax-etape="q" data-ax-id="${id}"`, false, true) + contact);
    } else if (l.genre === "appel") {
      if (et === "q" || !tel) corps = question(l.question || "Visite fixée ?");
      else corps = gestes(gesteLien(T.appeler, T.appeler + " " + qui, "tel:+" + tel, `data-ax-etape="q" data-ax-id="${id}"`, true));
    } else if (l.genre === "visiteur") {
      if (et === "nom") {
        corps = `<form class="ax-tache-nomf" data-ax-nom="${id}" novalidate><input class="ax-tache-input" type="text" value="${att(B.nom)}" placeholder="${T.nom}" aria-label="${T.nomVisiteur}" autocomplete="off" maxlength="120"${B.nomErreur ? ' aria-invalid="true" aria-describedby="ax-nom-err"' : ""}${B.envoi ? " readonly" : ""}><button type="submit" class="btn"${eteint()}>${T.enregistrer}</button></form>`
          + (B.nomErreur ? `<p class="ax-tache-err" id="ax-nom-err" role="alert">${esc(B.nomErreur)}</p>` : "");
        return `<div class="ax-tache-zone">${corps}</div>`;
      }
      corps = gestes(gesteBouton(T.conversation, "Conversation avec " + qui, `data-ax-va="conversation" data-ax-id="${id}"`, false)
        + gesteBouton(T.ajouter, T.ajouter + " " + qui, `data-ax-etape="nom" data-ax-id="${id}"`, true));
    } else if (l.genre === "envoi") {
      // Le nom, à défaut le numéro ; « la fiche » s'il y a un document, sinon « le message ».
      const dest = (l.personne && (l.personne.nom || numeroVu(l.personne.telephone))) || "";
      // Le message exact, au-dessus de ses gestes ; long, il défile dans sa zone, qui prend le focus pour le clavier.
      const texte = typeof l.texte === "string" && l.texte.trim() ? `<div class="ax-tache-texte" data-ax-texte="${id}" tabindex="0" role="group" aria-label="${majuscule(T.message)}">${esc(l.texte)}</div>` : "";
      corps = texte + gestes(gesteBouton(T.envoyer, (l.document ? T.envoyerFicheA : T.envoyerMessageA) + dest, `data-ax-geste="envoyer" data-ax-id="${id}"`, true)
        + gesteBouton(T.annuler, T.annulerEnvoiA + dest, `data-ax-geste="annuler" data-ax-id="${id}"`, false));
    } else if (l.genre === "brouillon") {
      corps = gestes(gesteBouton(T.fichePdf, T.fichePdf + " " + qui, `data-ax-va="fiche" data-ax-id="${id}"`, false)
        + gesteBouton(T.terminee, T.terminee + ", " + qui, `data-ax-geste="terminee" data-ax-id="${id}"`, true));
    }
    return `<div class="ax-tache-zone">${corps}${err}</div>`;
  }
  function ligneHtml(l) {
    const v = vueLigne(l), id = att(l.id), ouverte = B.ouverte === l.id;
    const marque = `<span class="ax-tache-ini" aria-hidden="true">${v.ic || esc(v.ini || "")}</span>`;
    const tx = `<span class="ax-tache-tx"><span class="ax-tache-nom">${esc(v.nom)}</span>${v.numero ? `<span class="ax-tache-num">${esc(v.numero)}</span>` : ""}<span class="ax-tache-quoi">${esc(v.quoi)}</span></span>`;
    const aria = att([v.nom, v.numero, v.quoi && (v.ouiNon || v.ouverte ? v.quoi : minuscule(v.quoi))].filter(Boolean).join(", "));
    const long = v.long ? " ax-tache-long" : "";
    if (v.ouiNon) {
      const err = B.erreur[l.id] ? `<p class="ax-tache-err">${esc(B.erreur[l.id])}</p>` : "";
      return `<div class="ax-tache ax-tache-note" data-ax-tache="${id}"><div class="ax-tache-r"><div class="ax-tache-l" data-ax-ligne="${id}" tabindex="-1" role="group" aria-label="${aria}">${marque}${tx}</div><span class="ax-oui-non">${
        gesteBouton(T.oui, T.ouiNotes, `data-ax-geste="oui" data-ax-id="${id}"`, false)}${gesteBouton(T.non, T.nonNotes, `data-ax-geste="non" data-ax-id="${id}"`, false)}</span></div>${err}</div>`;
    }
    if (v.ouverte) return `<div class="ax-tache ax-tache-ouverte${long}" data-ax-tache="${id}"><div class="ax-tache-r"><div class="ax-tache-l" data-ax-ligne="${id}" tabindex="-1" role="group" aria-label="${aria}">${marque}${tx}</div></div>${zoneDe(l, v)}</div>`;
    const tete = v.coche
      // Le focus revient à la ligne, jamais à « Fait » : Entrée terminerait le rappel suivant.
      ? `<div class="ax-tache-l" data-ax-ligne="${id}" tabindex="-1" aria-label="${aria}" role="group">${marque}${tx}</div><button type="button" class="ax-tache-ok" data-ax-geste="fait" data-ax-id="${id}" aria-label="${att(T.faitDe + v.nom)}" title="${T.fait}"${eteint()}>${IC.coche}</button>`
      : `<button type="button" class="ax-tache-l" data-ax-ligne="${id}" aria-label="${aria}"${v.ouvrable ? ` aria-expanded="${ouverte}"` : ""}>${marque}${tx}</button>`;
    return `<div class="ax-tache${long}" data-ax-tache="${id}"><div class="ax-tache-r">${tete}</div>${ouverte && v.ouvrable ? zoneDe(l, v) : ""}</div>`;
  }
  // Redessiné en entier (le bandeau n'est pas une zone vivante) ; le focus et la saisie du nom reviennent à leur place.
  function dessinerTaches() {
    if (!D.taches) return;
    const a = document.activeElement, dedans = D.taches.contains(a);
    const cle = dedans ? (a.matches(".ax-tache-input") ? ".ax-tache-input" : a.dataset.axTexte ? `[data-ax-texte="${CSS.escape(a.dataset.axTexte)}"]` : a.dataset.axLigne ? `[data-ax-ligne="${CSS.escape(a.dataset.axLigne)}"]`
      : a.dataset.axGeste || a.dataset.axEtape || a.dataset.axVa ? `[data-ax-id="${CSS.escape(a.dataset.axId || "")}"][data-ax-${a.dataset.axGeste ? "geste" : a.dataset.axEtape ? "etape" : "va"}="${CSS.escape(a.dataset.axGeste || a.dataset.axEtape || a.dataset.axVa)}"]`
        : a.classList.contains("ax-taches-t") ? ".ax-taches-t" : a.classList.contains("ax-taches-plus") ? ".ax-taches-plus" : "") : "";
    const curseur = dedans && a.matches(".ax-tache-input") ? [a.selectionStart, a.selectionEnd] : null;
    // La liste et le message d'un envoi restent où ils défilaient ; un autre envoi se lit depuis son début.
    const texte = D.taches.querySelector(".ax-tache-texte");
    const hauts = [".ax-taches-l", ...(texte ? [`[data-ax-texte="${CSS.escape(texte.dataset.axTexte)}"]`] : [])].map((s) => [s, (D.taches.querySelector(s) || {}).scrollTop || 0]);
    if (!B.lignes.length) {
      D.taches.hidden = true;
      D.taches.innerHTML = "";
      if (dedans) rendreFocus(true);
      return;
    }
    D.taches.hidden = false;
    D.taches.classList.toggle("ax-replie", B.replie);
    const vues = B.plus ? B.lignes : B.lignes.slice(0, VISIBLES);
    const titre = `<button type="button" class="ax-taches-t" aria-expanded="${!B.replie}">${IC.plier}<span>${T.aTraiter}</span><sup class="ax-num-plus">${B.total}</sup></button>`;
    const plus = B.lignes.length > VISIBLES ? `<button type="button" class="ax-taches-plus" aria-expanded="${B.plus}">${B.plus ? T.voirMoins : T.voirLes + B.lignes.length}</button>` : "";
    D.taches.innerHTML = titre + (B.replie ? "" : `<div class="ax-taches-l">${vues.map(ligneHtml).join("")}</div>${plus}`);
    for (const [s, y] of hauts) { const z = y && D.taches.querySelector(s); if (z) z.scrollTop = y; }
    if (cle) {
      const c = D.taches.querySelector(cle);
      if (c && !c.disabled) { c.focus({ preventScroll: true }); if (curseur && c.setSelectionRange) c.setSelectionRange(...curseur); }
    }
  }
  function focaliser(sel) {
    const c = sel && D.taches.querySelector(sel);
    if (c && !c.disabled) c.focus({ preventScroll: true });
    // La ligne visée se montre dans la liste, qui défile.
    const li = c && c.closest(".ax-tache"), z = li && li.parentNode;
    if (z && z.scrollHeight > z.clientHeight) {
      const a = li.getBoundingClientRect(), b = z.getBoundingClientRect();
      if (a.top < b.top) z.scrollTop -= b.top - a.top + 4;
      else if (a.bottom > b.bottom) z.scrollTop += Math.min(a.bottom - b.bottom + 4, a.top - b.top);
    }
  }

  function clicTache(e) {
    const t = e.target.closest("button, a");
    if (!t || !D.taches.contains(t) || t.disabled) return;
    // Un geste par action : rien pendant un envoi, ni au second coup d'un double clic ou d'un double toucher (au même
    // point), quand la ligne d'après vient d'y prendre la place. Au clavier (detail à 0), chaque pression compte.
    const c = B.coup, redouble = e.detail > 1 || (e.detail && c && performance.now() - B.pose < 350 && Math.hypot(e.clientX - c.x, e.clientY - c.y) < 30);
    if (t.getAttribute("aria-disabled") === "true" || (t.dataset.axGeste && redouble)) return;
    if (e.detail) B.coup = { x: e.clientX, y: e.clientY };
    if (t.classList.contains("ax-taches-t")) { B.replie = !B.replie; fermerLigne(true); dessinerTaches(); focaliser(".ax-taches-t"); return; }
    if (t.classList.contains("ax-taches-plus")) { B.plus = !B.plus; dessinerTaches(); focaliser(".ax-taches-plus"); return; }
    const id = t.dataset.axId || t.dataset.axLigne, l = B.lignes.find((x) => x.id === id);
    if (!l) return;
    if (t.dataset.axGeste) { traiter(l, t.dataset.axGeste); return; }
    if (t.dataset.axEtape) {
      // « Appeler » et « WhatsApp » ouvrent l'application (le lien suit son cours) ; la question vient sur place.
      B.etape[l.id] = t.dataset.axEtape;
      delete B.erreur[l.id];
      setTimeout(() => { dessinerTaches(); focaliser(t.dataset.axEtape === "nom" ? ".ax-tache-input" : `.ax-tache-q [data-ax-id="${CSS.escape(l.id)}"]`); }, 0);
      return;
    }
    if (t.dataset.axVa) { allerVers(l, t.dataset.axVa); return; }
    if (t.dataset.axLigne) {
      const v = vueLigne(l);
      if (v.va) { allerVers(l, "match"); return; }
      if (!v.ouvrable) return;
      if (B.ouverte === l.id) fermerLigne();
      else { B.ouverte = l.id; B.nom = ""; B.nomErreur = ""; dessinerTaches(); }
      focaliser(`[data-ax-ligne="${CSS.escape(l.id)}"]`);
    }
  }
  // Contact, Conversation, Fiche PDF et Match : leur écran de la gestion, à côté du panneau ; sur iPhone, le panneau se
  // rabat d'abord (comme la carte d'un bien, lot 2).
  function allerVers(l, ou) {
    const module = { contact: "contacts", conversation: "alix", fiche: "fiche-pdf", match: "match" }[ou];
    if (module && !allume(module)) return;
    if (ou === "contact" && !clientOuvrable(l.ref)) return;
    if (TELEPHONE.matches) fermer(false);
    if (ou === "contact") A["voir-recherche"](l.ref);
    else if (ou === "fiche") A.aller("fiches");
    else if (ou === "match") A.aller("match");
    else if (ou === "conversation") ouvrirConversation(chiffresDe(l.personne && l.personne.telephone));
    if (!E.ouvert) viserTitre();
  }
  // Activité, sur sept jours, la personne dépliée une fois le journal lu (app/vues.js, JOURNAL).
  function ouvrirConversation(numero) {
    S.alix = "sept";
    A.aller("alix");
    if (!numero) return;
    let n = 0;
    const t = setInterval(() => {
      if (S.vue !== "alix" || ++n > 100) return clearInterval(t);
      const d = JOURNAL.donnees;
      if (!d || JOURNAL.jours !== "7") return;
      clearInterval(t);
      const p = (d.personnes || []).find((x) => chiffresDe(x.personne) === numero);
      if (p && JOURNAL.ouvert !== p.personne) { JOURNAL.ouvert = p.personne; rendreGarder(); }
    }, 100);
  }

  function enregistrerNom(id) {
    const l = B.lignes.find((x) => x.id === id);
    const champ = D.taches.querySelector(".ax-tache-input");
    if (champ) B.nom = champ.value;
    if (!l || B.envoi) return;
    if (!B.nom.trim()) { B.nomErreur = T.nomManquant; dessinerTaches(); focaliser(".ax-tache-input"); return; }
    traiter(l, "ajoute", B.nom.trim());
  }
  // Un geste : la réponse remplace les lignes ; le focus va à la ligne qui prend la place de celle-ci, ou au champ, si la
  // personne ne tient rien d'autre : elle peut déjà écrire quand la réponse arrive.
  function traiter(l, geste, nom) {
    if (B.envoi) return;
    const index = B.lignes.findIndex((x) => x.id === l.id);
    B.envoi = l.id;
    delete B.erreur[l.id];
    dessinerTaches();
    API.traiterAlix(l.id, nom ? { geste, nom } : { geste }).then((r) => {
      B.envoi = "";
      B.demande++;
      const garde = (Array.isArray(r.lignes) ? r.lignes : []).some((x) => x && x.id === l.id);
      if (!garde) fermerLigne(true);
      else { delete B.etape[l.id]; if (B.ouverte === l.id) fermerLigne(true); }
      poserTaches(r);
      B.pose = performance.now();
      if (r.trace === true) lireFil();
      // La fiche du client (relance) ou le contact ajouté (visiteur) : Contacts relit ses recherches.
      if (l.genre === "relance" || l.genre === "visiteur") relireContacts();
      // La relance faite ou reportée laisse sa trace dans la fiche du client (lot 5).
      if (l.genre === "relance" && CT.id && CT.id === l.ref) lireTraces(l.ref);
      apresTraiter(l.id, index);
    }).catch((e) => {
      B.envoi = "";
      // Un seul texte pour un geste refusé, quel que soit le refus (Julien, 18.12.2026) ; « Nom manquant » reste sous le champ.
      if (l.genre === "visiteur" && e && e.reponse && e.reponse.erreur === T.nomManquant) { B.nomErreur = T.nomManquant; dessinerTaches(); if (rienTenu()) focaliser(".ax-tache-input"); return; }
      const message = T.pasFait;
      B.erreur[l.id] = message;
      annoncer(message);
      dessinerTaches();
      if (E.ouvert && rienTenu()) focaliser(`[data-ax-ligne="${CSS.escape(l.id)}"]`);
      if (e && e.statut === 404) lireTaches();
    });
  }
  function apresTraiter(id, index) {
    if (!E.ouvert || !rienTenu()) return;
    const encore = B.lignes.findIndex((x) => x.id === id);
    if (encore >= 0) { focaliser(`[data-ax-ligne="${CSS.escape(id)}"]`); return; }
    const suivante = B.lignes[Math.min(index, B.lignes.length - 1)];
    if (suivante && !B.replie && (B.plus || Math.min(index, B.lignes.length - 1) < VISIBLES)) focaliser(`[data-ax-ligne="${CSS.escape(suivante.id)}"]`);
    else rendreFocus(true);
  }
  function relireContacts() {
    if (!allume("contacts")) return;
    API.clients().then((c) => {
      RECHERCHES.splice(0, RECHERCHES.length, ...(c.recherches || []).map(rechercheDepuis));
      const voile = document.getElementById("voile");
      if (!voile || voile.hidden) rendreGarder();
    }).catch(() => {});
  }

  // ─── Les pièces (lot 4, maquette : planches Alix-document, Alix-photo, Alix-envoi) ──
  // Le plus à gauche du champ ouvre son menu : « Prendre une photo » (l'appareil photo au téléphone), « Joindre un
  // document » (PDF, JPEG, PNG, WebP). Le fichier part tout de suite (POST /alix/pieces) ; sa puce se pose au-dessus du
  // champ, la croix la retire ; un refus du serveur s'écrit sous le champ. Quatre pièces au plus. Envoyer attend la fin
  // des dépôts et part avec leurs ids. Sous la bulle de Greg, ses pièces ; sous la réponse d'Alix, les siennes (une fiche
  // est une carte, une photo une vignette, un lien un lien). Un clic ouvre l'aperçu par-dessus la gestion.
  const PIECES_MAX = 4;
  const GENRES_PIECE = new Set(["document", "image", "lien"]);
  // Une pièce telle que la route la rend ({id, nom, type, taille, genre, origine, legende, lien?}), lisible.
  function piecesLues(brutes) {
    return (Array.isArray(brutes) ? brutes : []).filter((p) => p && GENRES_PIECE.has(p.genre) && (typeof p.id === "string" || p.url) && (p.genre !== "lien" || typeof p.lien === "string"))
      .map((p) => ({ id: p.id ?? null, nom: String(p.nom ?? ""), genre: p.genre, type: String(p.type ?? ""), legende: typeof p.legende === "string" ? p.legende : "",
        lien: p.lien || "", origine: p.origine === "depot" ? "depot" : p.origine === "alix" ? "alix" : "", url: p.url || "", pages: Number.isInteger(p.pages) && p.pages > 0 ? p.pages : 0 }));
  }
  // Les dépôts de Greg sont rangés sous la réponse d'Alix qui les a lus (gestion/alix.mjs) : ils reviennent sous la bulle
  // de Greg qui la précède dans la même page du fil.
  function rattacherDepots(liste) {
    liste.forEach((m, i) => {
      if (m.de !== "alix" || !m.pieces.some((p) => p.origine === "depot")) return;
      const depots = m.pieces.filter((p) => p.origine === "depot");
      m.pieces = m.pieces.filter((p) => p.origine !== "depot");
      for (let j = i - 1; j >= 0; j--) if (liste[j].de === "greg") { liste[j].pieces = (liste[j].pieces || []).concat(depots); break; }
    });
    return liste;
  }
  const urlPiece = (p, telecharger) => (p.url && !p.id ? p.url : p.id ? API.pieceAlix(p.id, telecharger) : "");
  const titrePiece = (p) => (p.legende || p.nom || "").trim();
  // « PDF », et « N pages » quand le nombre est connu.
  const sousPdf = (p) => `<span>${T.pdf}</span>${p.pages ? `<span>${p.pages}\u00a0${T.pages}</span>` : ""}`;
  const pageHtml = (greg) => `<span class="ax-doc-vis" aria-hidden="true"><span class="ax-page${greg ? " ax-page-mandat" : ""}"><span class="ax-page-couv"></span><i></i><i></i><i></i><i></i></span></span>`;
  const PIECE_EL = new WeakMap();
  function zonePieces(m) {
    const z = document.createElement("div");
    z.className = "ax-pieces-m";
    const greg = m.de !== "alix";
    z.innerHTML = m.pieces.map((p) => {
      if (p.genre === "image") return `<button type="button" class="ax-photo-btn" data-ax-voir aria-label="${T.voirPhoto}"><img class="ax-photo-msg" src="${esc(urlPiece(p))}" alt="" loading="lazy" decoding="async"></button>`;
      if (p.genre === "lien") return `<a class="ax-carte ax-carte-lien" href="${esc(p.lien)}" target="_blank" rel="noopener"><span class="ax-doc-vis" aria-hidden="true">${IC.lien}</span><span class="ax-carte-tx"><span class="ax-carte-t">${esc(titrePiece(p))}</span></span><span class="ax-chev">${IC.chev}</span></a>`;
      const t = titrePiece(p);
      return `<button type="button" class="ax-carte ax-carte-doc" data-ax-voir aria-label="${esc([t, T.pdf, p.pages ? p.pages + " " + T.pages : ""].filter(Boolean).join(", "))}">${pageHtml(greg)}<span class="ax-carte-tx"><span class="ax-carte-t">${esc(t)}</span><span class="ax-carte-s">${sousPdf(p)}</span></span><span class="ax-chev">${IC.chev}</span></button>`;
    }).join("");
    const voir = z.querySelectorAll("[data-ax-voir]"), vues = m.pieces.filter((p) => p.genre !== "lien");
    voir.forEach((b, i) => PIECE_EL.set(b, vues[i]));
    return z;
  }

  function brancherPieces() {
    // Une pièce du fil (vignette, carte d'un PDF) ouvre l'aperçu.
    D.log.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ax-voir]");
      const p = b && PIECE_EL.get(b);
      if (p) ouvrirApercu(p, b);
    });
    D.plus.addEventListener("click", () => (D.menuPlus.hidden ? ouvrirMenuPlus() : fermerMenuPlus(true)));
    D.menuPlus.addEventListener("click", (e) => {
      const b = e.target.closest("[data-ax-prendre]");
      if (!b) return;
      fermerMenuPlus(false);
      // Le choix du fichier s'ouvre dans le geste de Greg (sinon le navigateur le refuse).
      D.panneau.querySelector(`[data-ax-fichier="${b.dataset.axPrendre}"]`).click();
    });
    D.menuPlus.addEventListener("keydown", (e) => {
      const items = [...D.menuPlus.querySelectorAll("button")], i = items.indexOf(document.activeElement);
      if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fermerMenuPlus(true); }
      else if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); items[(i + (e.key === "ArrowDown" ? 1 : items.length - 1)) % items.length].focus(); }
      else if (e.key === "Home" || e.key === "End") { e.preventDefault(); items[e.key === "Home" ? 0 : items.length - 1].focus(); }
      else if (e.key === "Tab") fermerMenuPlus(false);
    });
    // Le focus qui sort du menu (ailleurs que sur le plus) le referme.
    D.menuPlus.addEventListener("focusout", (e) => { if (e.relatedTarget && !D.menuPlus.contains(e.relatedTarget) && e.relatedTarget !== D.plus) fermerMenuPlus(false); });
    // Un appui ailleurs referme le menu.
    document.addEventListener("pointerdown", (e) => { if (!D.menuPlus.hidden && !D.menuPlus.contains(e.target) && !D.plus.contains(e.target)) fermerMenuPlus(false); }, true);
    for (const f of D.panneau.querySelectorAll(".ax-fichier")) f.addEventListener("change", () => { const l = [...f.files]; f.value = ""; joindreFichiers(l); });
    D.jointes.addEventListener("click", (e) => {
      const x = e.target.closest("[data-ax-retirer]");
      if (x) { retirerJointe(Number(x.dataset.axRetirer), true); return; }
      // L'aperçu d'une pièce jointe : seulement une fois son id revenu, sur la route de la pièce, jamais sur le fichier local.
      const v = e.target.closest("[data-ax-voir-j]");
      if (v) { const j = E.jointes.find((y) => y.cle === Number(v.dataset.axVoirJ)); if (j && j.id) ouvrirApercu({ id: j.id, nom: j.nom, genre: j.genre, type: j.type }, v); }
    });
  }
  function ouvrirMenuPlus() {
    if (D.plus.disabled) return;
    D.menuPlus.hidden = false;
    D.plus.setAttribute("aria-expanded", "true");
    D.menuPlus.querySelector("button").focus({ preventScroll: true });
  }
  function fermerMenuPlus(rendre) {
    if (D.menuPlus.hidden) return;
    D.menuPlus.hidden = true;
    D.plus.setAttribute("aria-expanded", "false");
    if (rendre) D.plus.focus({ preventScroll: true });
  }

  let nJointe = 0;
  function erreurDepot(t) {
    D.depotErr.textContent = t || "";
    D.depotErr.hidden = !t;
  }
  // Une vignette locale seulement pour une photo d'un type que le serveur accepte ; rendue dès qu'elle ne sert plus.
  const PHOTO_ACCEPTEE = /^image\/(jpeg|png|webp)$/;
  function blobDe(f) { const u = URL.createObjectURL(f); E.blobs.add(u); return u; }
  function rendreBlob(u) { if (u && E.blobs.delete(u)) URL.revokeObjectURL(u); }
  // Les dépôts partent un par un, dans l'ordre : un seul fichier à la fois en mémoire du serveur.
  let fileDepots = Promise.resolve();
  function joindreFichiers(liste) {
    erreurDepot("");
    const place = Math.max(0, PIECES_MAX - E.jointes.length);
    // Au-delà de quatre, les fichiers en trop ne partent pas ; le message reste jusqu'au retrait d'une pièce.
    if (liste.length > place) erreurDepot(T.quatrePieces);
    for (const f of liste.slice(0, place)) {
      const photo = PHOTO_ACCEPTEE.test(f.type || "");
      const j = { cle: ++nJointe, id: null, nom: f.name || "", genre: photo ? "image" : "document", type: f.type || "", url: photo ? blobDe(f) : "", etat: "envoi" };
      E.jointes.push(j);
      fileDepots = fileDepots.then(() => deposerJointe(j, f));
    }
    dessinerJointes();
    majEnvoi();
    if (E.ouvert && !AU_DOIGT.matches) D.champ.focus({ preventScroll: true });
  }
  // Ne lève pas : la file continue après un refus. Une pièce retirée avant son tour ne part pas.
  function deposerJointe(j, f) {
    if (!E.jointes.includes(j)) return null;
    return API.deposerAlix(f).then((r) => {
      const p = (r && r.piece) || {};
      if (!E.jointes.includes(j)) return;
      if (typeof p.id !== "string") throw new Error("");
      Object.assign(j, { id: p.id, nom: p.nom || j.nom, genre: p.genre === "image" ? "image" : "document", type: p.type || j.type, etat: "ok" });
      dessinerJointes();
      majEnvoi();
    }).catch((e) => {
      if (!E.jointes.includes(j)) return;
      retirerJointe(j.cle, false);
      // Le refus du serveur, tel quel (gestion/alix-pieces.mjs : type refusé, trop lourd).
      erreurDepot((e && e.message) || T.sansReponse);
    });
  }
  function retirerJointe(cle, rendre) {
    const i = E.jointes.findIndex((j) => j.cle === cle);
    if (i < 0) return;
    rendreBlob(E.jointes[i].url);
    E.jointes.splice(i, 1);
    if (rendre && D.depotErr.textContent === T.quatrePieces) erreurDepot("");
    dessinerJointes();
    majEnvoi();
    if (!rendre) return;
    // Le focus va à la croix de la pièce qui prend la place, sinon au champ ; au doigt, au plus, sans ouvrir le clavier.
    const suivante = D.jointes.querySelectorAll("[data-ax-retirer]")[Math.min(i, E.jointes.length - 1)];
    (suivante || (AU_DOIGT.matches ? D.plus : D.champ)).focus({ preventScroll: true });
  }
  function dessinerJointes() {
    // Le focus tient sur la même pièce quand son dépôt finit ; partie, à la croix voisine.
    const a = document.activeElement, avait = D.jointes.contains(a), voir = avait && a.dataset.axVoirJ, retirer = avait && a.dataset.axRetirer;
    const rang = avait ? [...D.jointes.children].findIndex((x) => x.contains(a)) : -1;
    D.jointes.hidden = !E.jointes.length;
    D.jointes.innerHTML = E.jointes.map((j) => {
      const photo = j.genre === "image";
      const ic = photo && j.url ? `<img src="${esc(j.url)}" alt="">` : IC.document.replace(/width="20" height="20"/, 'width="14" height="14"');
      return `<span class="ax-contexte ax-jointe${j.etat === "envoi" ? " ax-en-depot" : ""}"${j.etat === "envoi" ? ' aria-busy="true"' : ""}><span class="ax-piece-ic">${ic}</span><button type="button" class="ax-contexte-t ax-piece-voir" data-ax-voir-j="${j.cle}" aria-label="${att(j.nom + ", " + (photo ? T.photoLue : T.pdf))}"${j.id ? "" : " disabled"}>${photo ? T.photo : esc(j.nom)}</button><button type="button" class="ax-piece-x" data-ax-retirer="${j.cle}" aria-label="${att([T.retirer, j.nom].filter(Boolean).join(", "))}" title="${T.retirer}">${IC.x}</button></span>`;
    }).join("");
    D.plus.disabled = E.jointes.length >= PIECES_MAX;
    if (!avait) return;
    const croix = D.jointes.querySelectorAll("[data-ax-retirer]");
    const c = D.jointes.querySelector(voir ? `[data-ax-voir-j="${voir}"]:not([disabled])` : `[data-ax-retirer="${retirer}"]`) || croix[Math.min(rang, croix.length - 1)];
    if (c) c.focus({ preventScroll: true });
    else rendreFocus(true);
  }

  // ─── L'aperçu (planche Alix-document) ──
  // Par-dessus la gestion, le fond inerte : le PDF dans le lecteur du navigateur, ou la photo en grand ; « Télécharger »,
  // « Fermer » (la croix, Échap) ; le focus revient à ce qui l'a ouvert. Sur iPhone et iPad, Safari ne montre que la
  // première page d'un PDF dans une <iframe> : le PDF s'ouvre alors dans un nouvel onglet. « Modifier » n'y est pas : la
  // pièce ne dit pas de quel bien du site vient une fiche.
  const IOS = /iP(hone|ad|od)/.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const AP = { el: null, retour: null, inertes: [] };
  function ouvrirApercu(p, depuis) {
    const url = urlPiece(p), pdf = p.genre !== "image";
    if (!url) return;
    if (pdf && IOS) { window.open(url, "_blank", "noopener"); return; }
    fermerApercu(false);
    const titre = pdf ? titrePiece(p) : T.photo;
    const tele = p.id ? urlPiece(p, true) : url;
    const el = document.createElement("div");
    el.className = "ax-apercu";
    el.setAttribute("role", "dialog");
    el.setAttribute("aria-modal", "true");
    el.setAttribute("aria-labelledby", "ax-ap-t");
    el.tabIndex = -1;
    el.innerHTML = `<div class="ax-ap-haut"><div class="ax-ap-tx"><span class="ax-ap-t" id="ax-ap-t">${esc(titre)}</span>${pdf ? `<span class="ax-ap-s">${sousPdf(p)}</span>` : ""}</div>`
      + `<a class="ax-ap-btn ax-ap-tele" href="${esc(tele)}" download="${esc(p.nom || "")}" aria-label="${T.telecharger}">${IC.telecharger}<span>${T.telecharger}</span></a>`
      + `<button type="button" class="ax-ap-btn ax-ap-x" aria-label="${T.fermer}" title="${T.fermer}">${IC.xGrand}</button></div>`
      + `<div class="ax-ap-corps">${pdf ? `<iframe class="ax-ap-pdf" src="${esc(url)}" title="${esc(titre)}"></iframe>` : `<img class="ax-ap-photo" src="${esc(url)}" alt="">`}</div>`;
    el.querySelector(".ax-ap-x").addEventListener("click", () => fermerApercu(true));
    el.addEventListener("keydown", (e) => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); fermerApercu(true); } });
    // Le fond ne se lit ni ne se focalise.
    AP.inertes = [...document.body.children].filter((x) => !x.inert && x.tagName !== "SCRIPT");
    AP.inertes.forEach((x) => { x.inert = true; });
    document.body.appendChild(el);
    AP.el = el;
    AP.retour = depuis || document.activeElement;
    el.querySelector(".ax-ap-x").focus({ preventScroll: true });
  }
  function fermerApercu(rendre) {
    if (!AP.el) return;
    AP.el.remove();
    AP.el = null;
    AP.inertes.forEach((x) => { x.inert = false; });
    AP.inertes = [];
    // L'iPhone garde la gestion inerte sous le panneau ouvert.
    poserInerte();
    const r = AP.retour;
    AP.retour = null;
    if (rendre && r && r.isConnected) r.focus({ preventScroll: true });
  }

  // ─── La fiche qui se compose (décision 4 du lot 4) ──
  // Pendant un tour long, le socle dit ses étapes ; dès la première, la carte de la fiche entre dans le fil à la place des
  // trois points : la petite page se remplit, l'étape s'écrit dessous. À la fin, la réponse prend sa place.
  const texteEtape = (e) => (e.code === "photos" ? (e.n === 1 ? T.etapes.photo : T.etapes.photos) : T.etapes[e.code] || "");
  function poserEtapes(etapes) {
    const e = (Array.isArray(etapes) ? etapes : []).filter((x) => x && texteEtape(x)).at(-1);
    if (!e) return;
    const t = texteEtape(e);
    if (!E.compose) {
      retirerPoints();
      const el = document.createElement("div");
      el.className = "ax-msg alix ax-compose-m" + (CALME_AX.matches ? "" : " ax-nouveau");
      el.innerHTML = `<div class="ax-pieces-m"><div class="ax-carte ax-carte-doc ax-compose" role="img">${pageHtml(false)}<span class="ax-carte-tx"><span class="ax-carte-t"></span><span class="ax-carte-s"><span>${T.pdf}</span><span class="ax-etape"></span></span></span><span class="ax-chev">${IC.chev}</span></div></div>`;
      D.log.appendChild(el);
      E.compose = el;
      auBas();
    }
    const s = E.compose.querySelector(".ax-etape");
    if (s.textContent !== t) {
      s.textContent = t;
      E.compose.querySelector(".ax-compose").setAttribute("aria-label", T.ficheEnCours + t);
      if (!CALME_AX.matches) { s.classList.remove("ax-etape-neuve"); void s.offsetWidth; s.classList.add("ax-etape-neuve"); }
    }
  }
  function retirerCompose() { if (E.compose) { E.compose.remove(); E.compose = null; } }

  // ─── Écrire à Alix ───────────────────────────────────────────────
  const dicteeOccupee = () => !!(moteur && moteur.occupe);
  // Le champ grandit avec son texte, jusqu'à la hauteur que donne la feuille de style (cinq lignes), puis défile.
  function ajusterChamp() {
    const c = D.champ, y = c.scrollTop;
    c.style.height = "auto";
    c.style.height = c.scrollHeight + "px";
    c.style.overflowY = c.scrollHeight > c.clientHeight ? "auto" : "hidden";
    // Dictée, la fin du texte reste visible.
    c.scrollTop = c.readOnly ? c.scrollHeight : y;
  }
  // Pendant l'attente, le bouton d'envoi devient « Arrêter » : le même bouton, qui garde le focus quand il change.
  function majEnvoi() {
    ajusterChamp();
    const arret = E.attente || !!E.arret;
    if (D.envoyer.classList.contains("ax-arreter") !== arret) {
      D.envoyer.classList.toggle("ax-arreter", arret);
      D.envoyer.innerHTML = arret ? IC.arreter : IC.envoyer;
      D.envoyer.setAttribute("aria-label", arret ? T.stop : T.envoyer);
      D.envoyer.title = arret ? T.stop : T.envoyer;
    }
    // Le serveur demande un texte, même avec une pièce (gestion/alix.mjs : « Message vide. »). Un arrêt pas encore
    // répondu : « Arrêter » éteint.
    D.envoyer.disabled = !!E.arret || (!arret && (dicteeOccupee() || !D.champ.value.trim() || E.jointes.some((j) => j.etat !== "ok")));
  }

  let points = null;
  // Le tour : la réponse du POST, ou 202 puis la relecture toutes les 1,5 s. Le socle coupe un tour à 240 s : le panneau
  // attend 280 s au plus. Une relecture en panne (5xx, réseau) se réessaie ; trois de suite, « Pas de réponse ».
  const RELIRE_MS = 1500, TOUR_MAX_MS = 280000, ECHECS_MAX = 3;
  // `choix` (lot 5) : {texte, bien} sous « Lequel ? » ; le champ et les pièces jointes restent où ils sont.
  // Lot 6 : `choix.reprise` renvoie un message pas envoyé (sa bulle reste, sans pièce).
  function envoyer(choix) {
    const reprise = choix && choix.reprise ? choix.reprise : null;
    const texte = reprise ? reprise.texte : choix ? choix.texte : D.champ.value.trim();
    if (!texte || E.attente || E.arret || (!reprise && dicteeOccupee()) || (!choix && E.jointes.some((j) => j.etat !== "ok"))) return;
    const bien = reprise ? reprise.bien : choix ? choix.bien : null;
    if (reprise && prisAilleurs(reprise)) { retirerPris(reprise); return; }
    // Sans réseau, le message ne quitte pas l'appareil : sa bulle, « Pas envoyé » et « Réessayer » ; les pièces jointes
    // restent au-dessus du champ (le dépôt demande le réseau).
    if (navigator.onLine === false) {
      if (reprise) return;
      finirFlux(true);
      fermerMenuPlus(false);
      const el = ajouterMessage({ de: "greg", texte, quand: Date.now(), bien });
      if (!choix) D.champ.value = "";
      majEnvoi();
      if (el) pasEnvoye({ el, texte, bien }, true);
      auBas();
      return;
    }
    // Une réponse encore en train de s'écrire s'achève d'un coup, sans faire repartir un message en attente : ce tour-ci
    // part, les autres suivront à sa fin.
    finirFlux(true);
    fermerMenuPlus(false);
    let jointes = [];
    if (!choix) { erreurDepot(""); jointes = E.jointes.splice(0); dessinerJointes(); }
    let mien;
    if (reprise) {
      E.enAttente = E.enAttente.filter((x) => x !== reprise);
      retirerMarque(reprise);
      oublierMessage(reprise);
      jointes = reprise.jointes || [];
      mien = reprise.el;
      const m = messageDe(mien);
      if (m) m.envoi = Date.now();
    } else {
      // Sous la bulle, les pièces lues sur leur route : les vignettes locales ne servent plus.
      mien = ajouterMessage({ de: "greg", texte, quand: Date.now(), bien, pieces: piecesLues(jointes.map((j) => ({ id: j.id, nom: j.nom, genre: j.genre, type: j.type }))) });
      for (const j of jointes) rendreBlob(j.url);
    }
    if (!choix) D.champ.value = "";
    E.attente = true;
    E.genFil++;
    const tour = E.encours = { id: null, arrete: false, debut: Date.now(), mien, t: 0, echecs: 0, bien };
    majEnvoi();
    // Les trois points, aussi longtemps qu'Alix met à répondre ; « Alix écrit » est lu dans le fil.
    points = document.createElement("div");
    points.className = "ax-msg alix" + (CALME_AX.matches ? "" : " ax-nouveau");
    points.innerHTML = `<span class="ax-ecrit"><span class="ax-cache">${T.ecrit}</span><i></i><i></i><i></i></span>`;
    D.log.appendChild(points);
    auBas();
    API.ecrireAlix(texte, jointes.map((j) => j.id), bien ? bien.ref : null).then((r) => {
      if (tour.arrete) {
        // Arrêté avant le 202 : l'arrêt part dès que le tour est connu ; un tour déjà fini s'affiche.
        if (r && r.en_cours === true && typeof r.tour === "string") { tour.id = r.tour; arreterAuSocle(tour); return; }
        afficherFini(r);
        finArret(tour);
        return;
      }
      if (E.encours !== tour) return;
      if (r && r.en_cours === true && typeof r.tour === "string") { tour.id = r.tour; relireTour(tour); return; }
      finirTour(tour, r);
    }).catch((e) => {
      // Le réseau tombé pendant l'attente compris : Alix a pu recevoir le message et agir, il ne repart jamais seul.
      if (tour.arrete) { finArret(tour); return; }
      // Sans aucune réponse du serveur, le réseau n'est pas vraiment là : les suivants restent « Pas envoyé ».
      if (E.encours !== tour) return;
      // Session fermée : le serveur n'a rien pris, et la page part à la connexion. Le message attend au retour.
      if (e && e.statut === 401) {
        retirerPoints();
        E.encours = null;
        E.attente = false;
        const m = messageDe(mien);
        if (m) oublierMessage(m);
        pasEnvoye({ el: mien, texte, bien, rendu: true, jointes: jointes.map((j) => ({ id: j.id, nom: j.nom, genre: j.genre, type: j.type })) });
        majEnvoi();
        return;
      }
      echecTour(tour, !(e && e.statut));
    });
  }

  // ─── « Pas envoyé » (lot 6, décision 3) ──────────────────────────
  // La bulle passe en gris, « Pas envoyé » et « Réessayer » sous elle ; rangée dans l'ordre du fil.
  function pasEnvoye(m, neuve) {
    m.quand = (messageDe(m.el) || {}).quand;
    garderMessage(m, "m");
    E.enAttente.push(m);
    E.enAttente.sort((a, b) => (a.el.compareDocumentPosition(b.el) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
    // Une bulle qui vient d'entrer au fil se lit avec sa marque ; sur une bulle déjà lue, la marque s'annonce seule.
    marquerPasEnvoye(m, neuve);
    if (!neuve) annoncer(T.pasEnvoye);
  }
  // Le fil relu ou redessiné ne connaît pas ces messages : ils se reposent à sa fin, dans leur ordre, avec leur marque.
  function messagesEnAttente() {
    const l = E.messages.filter((m) => m.el && E.enAttente.some((x) => x.el === m.el));
    for (const m of l) m.ancien = m.el;
    return l;
  }
  function remarquerEnAttente(restent) {
    for (const x of E.enAttente) { const m = restent.find((y) => y.ancien === x.el); if (m) { x.el = m.el; marquerPasEnvoye(x); } }
    for (const m of restent) delete m.ancien;
  }
  // La ligne sous une bulle déjà lue ne se dit pas en plus de l'annonce.
  const taire = (el) => el.setAttribute("aria-live", "off");
  function marquerPasEnvoye(m, neuve) {
    m.el.classList.add("ax-echoue");
    const l = m.el.querySelector(".ax-meta-l");
    if (l) {
      if (!neuve) taire(l);
      const s = document.createElement("span");
      s.className = "ax-echec";
      s.textContent = T.pasEnvoye;
      const b = document.createElement("button");
      b.type = "button";
      b.className = "ax-annuler ax-reessayer";
      b.dataset.axReessayer = "";
      b.setAttribute("aria-label", T.reessayerDe + m.texte);
      b.textContent = T.reessayer;
      l.append(s, b);
    }
  }
  function retirerMarque(m) {
    const avait = m.el.contains(document.activeElement);
    m.el.classList.remove("ax-echoue");
    for (const x of m.el.querySelectorAll(".ax-meta-l > .ax-echec, [data-ax-reessayer]")) x.remove();
    if (avait) rendreFocus(true);
  }
  // « Réessayer » : tout de suite si rien n'attend ; sinon il part le premier, une fois le tour en cours fini.
  function reessayer(m) {
    if (navigator.onLine === false) { annoncer(T.pasEnvoye); return; }
    m.rendu = false;
    if (E.attente || E.arret) { E.enAttente = [m, ...E.enAttente.filter((x) => x !== m)]; return; }
    envoyer({ reprise: m });
  }
  // Au retour du réseau, et à la fin de chaque tour : le premier message pas envoyé repart, un tour à la fois.
  function repartir() {
    if (navigator.onLine === false || E.attente || E.arret || E.flux) return;
    // `rendu` : retrouvé après la fermeture de la page, il attend « Réessayer ».
    const m = E.enAttente.find((x) => !x.rendu);
    if (!m) return;
    envoyer({ reprise: m });
    if (!E.attente) repartir();
  }
  function relireTour(tour) {
    tour.t = setTimeout(() => {
      if (E.encours !== tour || tour.arrete) return;
      API.tourAlix(tour.id).then((r) => {
        if (E.encours !== tour || tour.arrete) return;
        tour.echecs = 0;
        if (r && r.en_cours === true) {
          poserEtapes(r.etapes);
          if (Date.now() - tour.debut > TOUR_MAX_MS) echecTour(tour);
          else relireTour(tour);
          return;
        }
        finirTour(tour, r);
      }).catch((e) => {
        if (E.encours !== tour || tour.arrete) return;
        // Une panne passagère (502 du socle qui se réveille, réseau) : la relecture suivante ; un refus (404 : tour
        // inconnu), tout de suite « Pas de réponse ». Le serveur finit le tour au prochain chargement du fil.
        const passagere = !e || !e.statut || e.statut >= 500;
        if (passagere && ++tour.echecs < ECHECS_MAX && Date.now() - tour.debut <= TOUR_MAX_MS) relireTour(tour);
        else echecTour(tour);
      });
    }, RELIRE_MS);
  }
  function finirTour(tour, r) {
    const reponse = r && typeof r.reponse === "string" ? r.reponse.trim() : "";
    if (!reponse) return echecTour(tour);
    const compose = E.compose;
    E.compose = null;
    retirerPoints();
    const demande = tour.mien && messageDe(tour.mien);
    if (demande) oublierMessage(demande);
    // La puce du bien choisi reste sous la bulle de Greg le temps de la session, rangée avec l'id de la réponse.
    if (tour.bien && cleId(r.id)) E.puces.set(cleId(r.id), tour.bien);
    E.encours = null;
    E.attente = false;
    majEnvoi();
    afficherFini(r, compose, tour.mien);
    repartir();
  }
  // La réponse finie d'un tour, au bout du fil ; `compose` : la carte de la fiche qui se composait, remplacée.
  // `mien` : la bulle du message auquel elle répond.
  function afficherFini(r, compose, mien) {
    const reponse = r && typeof r.reponse === "string" ? r.reponse.trim() : "";
    if (!reponse) return;
    // Les textes gardés par les outils (un mot de passe) : des messages d'Alix sous sa réponse, rangés nulle part.
    const messages = (Array.isArray(r.messages) ? r.messages : []).filter((t) => typeof t === "string" && t.trim());
    recevoir({ id: r.id, texte: reponse, quand: r.quand ?? Date.now(), cartes: r.cartes, actions: r.actions, liste: r.liste, voir: r.voir,
      pieces: piecesLues(r.pieces).filter((p) => p.origine !== "depot") }, { remplace: compose || null, messages, demande: mien ? messageDe(mien) : null });
  }
  function echecTour(tour, sansReseau) {
    clearTimeout(tour.t);
    retirerPoints();
    retirerCompose();
    E.encours = null;
    E.attente = false;
    majEnvoi();
    const m = tour.mien && messageDe(tour.mien);
    if (m) { m.echec = true; marquerSansReponse(m.el); garderMessage(m, "s"); }
    annoncer(T.sansReponse);
    rendreFocus();
    if (!sansReseau) repartir();
  }
  function marquerSansReponse(el) {
    const s = document.createElement("span");
    s.className = "ax-echec";
    s.textContent = T.sansReponse;
    const l = el.querySelector(".ax-meta-l");
    taire(l);
    l.appendChild(s);
  }
  // « Arrêter » : la carte en cours part, l'attente cesse ; le socle annule le tour (avant le 202, dès qu'il le donne).
  // Jusqu'à sa réponse, le bouton reste « Arrêter », éteint. {arrete: false} : le tour avait déjà fini ; il est relu une
  // fois, pour l'afficher et ranger ses pièces.
  function arreter() {
    const tour = E.encours;
    if (!tour || E.arret) return;
    const demande = messageDe(tour.mien);
    if (demande) oublierMessage(demande);
    tour.arrete = true;
    clearTimeout(tour.t);
    retirerPoints();
    retirerCompose();
    E.encours = null;
    E.attente = false;
    E.arret = tour;
    majEnvoi();
    // Le bouton s'éteint : le curseur va au champ d'écriture, comme avant ; au doigt, au fil.
    if (rienTenu()) rendreFocus(true);
    if (tour.id) arreterAuSocle(tour);
  }
  function arreterAuSocle(tour) {
    API.arreterAlix(tour.id)
      .then((r) => (r && r.arrete === false ? API.tourAlix(tour.id).then((f) => { if (f && f.en_cours !== true) afficherFini(f); }) : null))
      .catch(() => {})
      .finally(() => finArret(tour));
  }
  function finArret(tour) {
    if (E.arret !== tour) return;
    E.arret = null;
    majEnvoi();
    repartir();
  }
  function retirerPoints() { if (points) { points.remove(); points = null; } }
  // Après une réponse, le curseur revient au champ si la personne ne tient rien d'autre. Au doigt, le clavier ne se rouvre
  // pas de lui-même ; quand l'élément tenu vient de partir (`perdu`), le focus va au fil.
  function rendreFocus(perdu) {
    if (!E.ouvert || !rienTenu()) return;
    if (AU_DOIGT.matches) { if (perdu) poserFocus(D.log); return; }
    // La recherche ouverte garde le curseur : la suite de la frappe partirait sinon à Alix.
    if (E.cherche !== null) { if (D.q) D.q.focus({ preventScroll: true }); return; }
    D.champ.focus({ preventScroll: true });
  }

  // La réponse arrive entière ; elle s'écrit mot à mot, environ 7 mots par seconde, un temps après une virgule ou un
  // point ; les trois derniers mots finissent leur fondu. Tout d'un coup si le système demande moins d'animation, ou
  // panneau fermé.
  // `plus.remplace` : la carte de la fiche qui se composait ; la réponse prend sa place, sa carte reste visible pendant que
  // la phrase s'écrit au-dessus. `plus.messages` : posés sous la réponse, une fois écrite.
  function recevoir(m, plus = {}) {
    const motAMot = E.ouvert && !CALME_AX.matches;
    // Le fil se tait pendant que les mots arrivent : le lecteur d'écran lit la réponse entière, une fois écrite.
    if (motAMot) D.log.setAttribute("aria-busy", "true");
    const el = ajouterMessage({ ...m, de: "alix", enFlux: motAMot }, !!plus.remplace);
    if (plus.remplace) { if (el) plus.remplace.replaceWith(el); else plus.remplace.remove(); }
    const apres = () => { for (const t of plus.messages || []) ajouterMessage({ de: "alix", texte: t, quand: m.quand }); if ((plus.messages || []).length) auBas(); };
    // Une action nouvelle retire « Annuler » et le prix barré des réponses d'avant sur le même bien.
    const msg = E.messages[E.messages.length - 1];
    // Deux messages repartis à la suite : la question d'Alix garde celui qui l'a posée (choisirBien).
    if (msg && plus.demande) msg.demande = plus.demande;
    if (msg && msg.actions && msg.actions.length) majGestes();
    const gestes = () => { if (msg && msg.actions) apresGeste(msg.actions.map((a) => a.bien)); };
    if (!E.ouvert) { E.nonLu = true; majBouton(); }
    lireTaches();
    annoncer(T.nouveau);
    auBas();
    if (!el || !motAMot) { D.log.removeAttribute("aria-busy"); apres(); rendreFocus(); gestes(); repartir(); return; }
    const bulle = el.querySelector(".ax-bulle"), meta = el.querySelector(".ax-meta-l"), cartes = el.querySelector(".ax-cartes-m");
    const pieces = plus.remplace ? null : el.querySelector(".ax-pieces-m"), liste = el.querySelector(".ax-liste");
    if (cartes) cartes.hidden = true;
    if (liste) liste.hidden = true;
    if (pieces) pieces.hidden = true;
    // Le texte tel que le fil le garde (sans les marques de WhatsApp), pas celui reçu.
    const texte = msg ? msg.texte : texteDe("alix", m.texte);
    const morceaux = texte.split(/(\s+)/).filter((x) => x !== "");
    bulle.textContent = "";
    meta.hidden = true;
    const fondus = [];
    let i = 0;
    const flux = E.flux = { el, finir: null, t: 0 };
    const poser = () => {
      // Un mot, et les blancs qui le suivent.
      let mot = "";
      while (i < morceaux.length && !mot) {
        const x = morceaux[i++];
        if (/^\s+$/.test(x)) bulle.appendChild(document.createTextNode(x));
        else mot = x;
      }
      if (mot) {
        const s = document.createElement("span");
        s.textContent = mot;
        bulle.appendChild(s);
        fondus.unshift(s);
        fondus.forEach((f, k) => { f.className = k < 3 ? "ax-mot-" + (k + 1) : ""; });
        if (fondus.length > 3) fondus.length = 3;
      }
      while (i < morceaux.length && /^\s+$/.test(morceaux[i])) bulle.appendChild(document.createTextNode(morceaux[i++]));
      return mot;
    };
    const fin = (sansSuite) => {
      clearTimeout(flux.t);
      if (E.flux !== flux) return;
      E.flux = null;
      bulle.textContent = texte;
      meta.hidden = false;
      if (cartes) cartes.hidden = false;
      if (pieces) pieces.hidden = false;
      if (liste) liste.hidden = false;
      D.log.removeAttribute("aria-busy");
      // Finie, la réponse suit la recherche ouverte.
      if (E.cherche !== null) filtrerFil();
      apres();
      rendreFocus();
      gestes();
      if (!sansSuite) repartir();
    };
    flux.finir = fin;
    const suite = () => {
      const mot = poser();
      if (i >= morceaux.length) { flux.t = setTimeout(() => fin(false), 160); return; }
      const pause = /[.!?:…]$/.test(mot) ? 220 : /[,;]$/.test(mot) ? 110 : 0;
      flux.t = setTimeout(suite, 110 + Math.random() * 60 + pause);
    };
    suite();
  }
  function finirFlux(sansSuite) { if (E.flux && E.flux.finir) E.flux.finir(sansSuite === true); }

  // ─── La dictée (app/dictee.js), comme dans Notes ─────────────────
  let moteur = null, avantDictee = "";
  function brancherDictee() {
    moteur = Dictee.creer({
      ouvrir: () => API.dictee(),
      propre: (texte) => API.dicteePropre(texte).then((r) => r.texte),
      WebSocket: window.WebSocket,
      capteur: Dictee.capteurNavigateur,
      surChange: () => majDictee(),
    });
    D.dictee.addEventListener("click", (e) => {
      const b = e.target.closest("button");
      if (!b) return;
      if (moteur.etat === "ecoute") { moteur.arreter(); return; }
      if (moteur.occupe) return;
      avantDictee = D.champ.value;
      erreurDepot("");
      moteur.demarrer();
    });
    majDictee();
  }
  // Une dictée longue est coupée à 4 000 caractères, comme la frappe (maxlength) et la route (gestion/alix.mjs).
  const joindre = (...p) => [...p.map((x) => String(x || "").trim()).filter(Boolean).join(" ")].slice(0, 4000).join("");
  let tMinuteur = 0;
  function majDictee() {
    const e = moteur.etat;
    clearInterval(tMinuteur);
    // Un échec de la mise au propre garde le texte tel que dicté : le panneau n'a pas d'autre choix à proposer.
    if (e === "echec") { moteur.garder(); return; }
    if (e === "pose") {
      D.champ.value = joindre(avantDictee, moteur.texteFinal());
      moteur.oublier();
      D.champ.readOnly = false;
      dessinerMicro();
      majEnvoi();
      // Le curseur suit le texte dicté si la personne ne tient rien d'autre que le micro ; au doigt, rien ne bouge.
      if (E.ouvert && !AU_DOIGT.matches && (rienTenu() || D.dictee.contains(document.activeElement))) D.champ.focus({ preventScroll: true });
      return;
    }
    if (moteur.occupe) {
      D.champ.readOnly = true;
      D.champ.value = joindre(avantDictee, moteur.texteNet(), moteur.texteGris(), moteur.provisoire());
      if (e === "ecoute") tMinuteur = setInterval(() => { const s = D.dictee.querySelector(".ax-ecoute span"); if (s) s.textContent = moteur.minuteur(); }, 500);
    } else {
      D.champ.readOnly = false;
      if (e === "repos" && moteur.erreur) {
        D.champ.value = avantDictee;
        // Les phrases de la dictée dans Notes (app/dictee.js).
        const t = Dictee.TEXTES, tel = TELEPHONE.matches;
        erreurDepot(moteur.erreur === "refuse" ? (tel ? t.refuseIphone : t.refuseBureau) : moteur.erreur === "trop" ? t.trop : t.panne);
      }
    }
    dessinerMicro();
    majEnvoi();
  }
  // Un seul bouton, mis à jour sur place : il garde le focus de « Dicter » à « Arrêter la dictée ». Occupé, il s'éteint
  // sans `disabled`. L'écoute s'annonce une fois.
  let ecoutait = false;
  function dessinerMicro() {
    const ecoute = moteur.etat === "ecoute", nom = ecoute ? T.arreter : T.dicter;
    let b = D.dictee.querySelector("button");
    if (!b) { b = document.createElement("button"); b.type = "button"; D.dictee.appendChild(b); }
    if (!b.firstChild || ecoute !== ecoutait) {
      b.className = ecoute ? "ax-ecoute" : "ax-rond";
      b.innerHTML = ecoute ? `${IC.stop}<span>${moteur.minuteur()}</span>` : IC.micro;
      b.setAttribute("aria-label", nom);
      b.title = nom;
      if (ecoute) annoncer(T.arreter);
    }
    ecoutait = ecoute;
    if (!ecoute && moteur.occupe) b.setAttribute("aria-disabled", "true");
    else b.removeAttribute("aria-disabled");
  }

  window.AlixPanneau = { ajouterMessage, ouvrir, fermer: () => fermer(true) };
})();
