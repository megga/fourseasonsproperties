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

(() => {
  if (window.AlixPanneau) return;
  const T = {
    alix: "Alix", nonLu: "Alix, nouveau message", ecrire: "Écrire à Alix", etiquette: "Message à Alix", envoyer: "Envoyer",
    fil: "Conversation avec Alix", ecrit: "Alix écrit", nouveau: "Nouveau message d’Alix", aujourdhui: "Aujourd’hui", hier: "Hier",
    dicter: "Dicter", arreter: "Arrêter la dictée", vous: "Vous\u00a0: ", elle: "Alix\u00a0: ", aucun: "Aucun message", sansReponse: "Pas de réponse",
  };
  const IC = {
    etoile: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="0.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5C12.8 9.4 14.6 11.2 21.5 12C14.6 12.8 12.8 14.6 12 21.5C11.2 14.6 9.4 12.8 2.5 12C9.4 11.2 11.2 9.4 12 2.5Z"/></svg>',
    micro: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/></svg>',
    stop: '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>',
    envoyer: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>',
  };
  const CALME_AX = matchMedia("(prefers-reduced-motion: reduce)");
  const TELEPHONE = matchMedia("(max-width: 767px)");
  const AU_DOIGT = matchMedia("(pointer: coarse)");

  const E = {
    ouvert: false, demarre: false, messages: [], suite: null, lu: false, lecture: null, ancien: false,
    attente: false, flux: null, nonLu: false, dernierJour: "",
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
    panneau.innerHTML = `<div class="ax-pan-in"><div class="ax-pan-tete"></div>
<div class="ax-fil"><div class="ax-fil-in" role="log" aria-live="polite" aria-label="${T.fil}"></div></div>
<div class="ax-saisie"><div class="ax-ligne"><label class="ax-cache" for="ax-champ">${T.etiquette}</label><input id="ax-champ" class="ax-champ" type="text" placeholder="${T.ecrire}" autocomplete="off" enterkeyhint="send" maxlength="4000">${dictee ? '<span class="ax-dictee"></span>' : ""}<button type="button" class="ax-envoyer" aria-label="${T.envoyer}" title="${T.envoyer}" disabled>${IC.envoyer}</button></div></div></div>`;
    app.insertBefore(bouton, bas && bas.parentNode === app ? bas : null);
    app.insertBefore(annonce, bas && bas.parentNode === app ? bas : null);
    app.insertBefore(panneau, bas && bas.parentNode === app ? bas : null);
    D = { bouton, annonce, panneau, fil: panneau.querySelector(".ax-fil"), log: panneau.querySelector(".ax-fil-in"), champ: panneau.querySelector("#ax-champ"),
      envoyer: panneau.querySelector(".ax-envoyer"), dictee: panneau.querySelector(".ax-dictee"), plan: document.getElementById("plan"), bas };
    document.body.classList.add("ax-actif");

    bouton.addEventListener("click", () => basculer());
    panneau.addEventListener("keydown", (e) => {
      if (e.key === "Escape" && !e.defaultPrevented && E.ouvert) { e.preventDefault(); fermer(true); }
    });
    D.champ.addEventListener("input", majEnvoi);
    D.champ.addEventListener("keydown", (e) => {
      if (e.key === "Enter" && !e.shiftKey && !e.isComposing) { e.preventDefault(); envoyer(); }
    });
    D.envoyer.addEventListener("click", () => envoyer());
    D.fil.addEventListener("scroll", () => { if (resteEnHaut() < 120) chargerAncien(); }, { passive: true });
    // Sur iPhone, un toucher dans la barre du bas rabat le panneau (puis l'onglet fait son travail).
    if (bas) bas.addEventListener("click", () => { if (E.ouvert && TELEPHONE.matches) fermer(false); }, true);
    TELEPHONE.addEventListener("change", () => { poserInerte(); mesurerBas(); });
    window.addEventListener("resize", mesurerBas, { passive: true });
    if (dictee) brancherDictee();
    majEnvoi();
  }

  // ─── Ouvrir et fermer ────────────────────────────────────────────
  let tSerre = 0, tFocus = 0;
  function basculer() { if (E.ouvert) fermer(true); else ouvrir(); }
  function ouvrir() {
    if (E.ouvert) return;
    E.ouvert = true;
    E.nonLu = false;
    clearTimeout(tSerre);
    mesurerBas();
    document.body.classList.add("ax-ouvert", "ax-serre");
    D.bouton.setAttribute("aria-expanded", "true");
    majBouton();
    poserInerte();
    lireFil();
    // Le curseur va dans le champ une fois le panneau posé ; sur iPhone, le clavier ne s'ouvre pas de lui-même.
    clearTimeout(tFocus);
    if (!TELEPHONE.matches) tFocus = setTimeout(() => { if (E.ouvert) D.champ.focus({ preventScroll: true }); }, CALME_AX.matches ? 0 : 340);
  }
  // rendre : le focus était dans le panneau (Échap, le bouton) ; il revient sur le bouton d'Alix.
  function fermer(rendre) {
    if (!E.ouvert) return;
    if (rendre && D.panneau.contains(document.activeElement)) D.bouton.focus({ preventScroll: true });
    E.ouvert = false;
    clearTimeout(tFocus);
    finirFlux();
    if (moteur && moteur.etat === "ecoute") moteur.arreter();
    document.body.classList.remove("ax-ouvert");
    D.bouton.setAttribute("aria-expanded", "false");
    poserInerte();
    // La gestion garde sa forme resserrée le temps que le panneau se rabatte.
    tSerre = setTimeout(() => { if (!E.ouvert) document.body.classList.remove("ax-serre"); }, CALME_AX.matches ? 0 : 280);
  }
  // Sur iPhone, la gestion sous le panneau ne se lit ni ne se focalise ; la barre du bas reste là pour le rabattre.
  function poserInerte() { if (D.plan) D.plan.inert = E.ouvert && TELEPHONE.matches; }
  function mesurerBas() {
    const h = D.bas && getComputedStyle(D.bas).display !== "none" && getComputedStyle(D.bas).position === "fixed" ? D.bas.offsetHeight : 0;
    document.documentElement.style.setProperty("--ax-bas", h + "px");
  }
  function majBouton() {
    D.bouton.classList.toggle("ax-nonlu", E.nonLu && !E.ouvert);
    D.bouton.setAttribute("aria-label", E.nonLu && !E.ouvert ? T.nonLu : T.alix);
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
    return el;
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
  function viderFil() { D.log.textContent = ""; E.dernierJour = ""; }
  function dessinerFil() {
    viderFil();
    if (!E.messages.length) { const p = document.createElement("p"); p.className = "ax-fil-vide"; p.textContent = T.aucun; D.log.appendChild(p); return; }
    const { f, jour } = fragmentDe(E.messages);
    D.log.appendChild(f);
    E.dernierJour = jour;
  }
  function retirerVide() { const v = D.log.querySelector(".ax-fil-vide"); if (v) v.remove(); }

  // L'historique, relu à chaque ouverture (WhatsApp et un autre onglet écrivent dans le même fil) ; pas pendant un tour.
  function lireFil() {
    if (E.attente || E.flux || E.lecture) return;
    D.log.setAttribute("aria-busy", "true");
    const lecture = E.lecture = API.conversationAlix().then((r) => {
      if (E.lecture !== lecture || E.attente || E.flux) return;
      E.messages = Array.isArray(r.messages) ? r.messages.slice() : [];
      E.suite = r.suite ?? null;
      E.lu = true;
      dessinerFil();
      auBas();
      remplir();
    }).catch(() => {
      if (E.lecture !== lecture || E.lu) return;
      viderFil();
      const p = document.createElement("p"); p.className = "ax-fil-vide"; p.textContent = T.sansReponse; D.log.appendChild(p);
    }).finally(() => { if (E.lecture === lecture) E.lecture = null; D.log.removeAttribute("aria-busy"); });
  }
  // Un fil plus court que le panneau va chercher plus ancien, jusqu'à le remplir.
  function remplir() { if (E.suite != null && D.fil.scrollHeight <= D.fil.clientHeight + 120) chargerAncien(); }
  // Plus ancien en remontant : la page d'avant se pose au début du fil, sans faire bouger ce qu'on lit.
  function chargerAncien() {
    if (E.ancien || E.suite == null || !E.lu) return;
    E.ancien = true;
    const avant = E.suite;
    API.conversationAlix(avant).then((r) => {
      if (E.suite !== avant) return;
      const plus = Array.isArray(r.messages) ? r.messages : [];
      E.suite = r.suite ?? null;
      if (!plus.length) return;
      E.messages = plus.concat(E.messages);
      const { f, jour } = fragmentDe(plus);
      // Le jour de la page d'avant continue au début du fil : sa ligne n'est pas répétée.
      const premier = D.log.firstElementChild;
      if (premier && premier.classList.contains("ax-jour-l") && premier.dataset.jour === jour) premier.remove();
      retirerVide();
      D.log.insertBefore(f, D.log.firstChild);
    }).catch(() => {}).finally(() => { E.ancien = false; setTimeout(remplir, 0); });
  }

  // Un message au bout du fil ; rend son élément (les lots suivants y poseront cartes et gestes).
  function ajouterMessage(m) {
    if (!D.log) return null;
    const msg = { id: m.id ?? null, de: m.de === "alix" ? "alix" : "greg", texte: String(m.texte ?? ""), quand: m.quand ?? Date.now() };
    E.messages.push(msg);
    retirerVide();
    const d = dateDe(msg.quand), k = cleJour(d);
    if (d && k !== E.dernierJour) { D.log.appendChild(elementJour(d)); E.dernierJour = k; }
    const el = elementMessage(msg, !CALME_AX.matches);
    D.log.appendChild(el);
    return el;
  }

  // ─── Écrire à Alix ───────────────────────────────────────────────
  const dicteeOccupee = () => !!(moteur && moteur.occupe);
  function majEnvoi() { D.envoyer.disabled = E.attente || dicteeOccupee() || !D.champ.value.trim(); }

  let points = null;
  function envoyer() {
    const texte = D.champ.value.trim();
    if (!texte || E.attente || dicteeOccupee()) return;
    // Une réponse encore en train de s'écrire s'achève d'un coup.
    finirFlux();
    const mien = ajouterMessage({ de: "greg", texte, quand: Date.now() });
    D.champ.value = "";
    E.attente = true;
    majEnvoi();
    // Les trois points, aussi longtemps qu'Alix met à répondre ; « Alix écrit » est lu dans le fil.
    points = document.createElement("div");
    points.className = "ax-msg alix" + (CALME_AX.matches ? "" : " ax-nouveau");
    points.innerHTML = `<span class="ax-ecrit"><span class="ax-cache">${T.ecrit}</span><i></i><i></i><i></i></span>`;
    D.log.appendChild(points);
    auBas();
    API.ecrireAlix(texte).then((r) => {
      const reponse = typeof r.reponse === "string" ? r.reponse.trim() : "";
      if (!reponse) throw new Error(T.sansReponse);
      retirerPoints();
      E.attente = false;
      majEnvoi();
      recevoir({ id: r.id, texte: reponse, quand: r.quand ?? Date.now() });
    }).catch(() => {
      retirerPoints();
      E.attente = false;
      majEnvoi();
      const l = mien && mien.querySelector(".ax-meta-l");
      if (l) { const s = document.createElement("span"); s.className = "ax-echec"; s.textContent = T.sansReponse; l.appendChild(s); }
      annoncer(T.sansReponse);
      rendreFocus();
    });
  }
  function retirerPoints() { if (points) { points.remove(); points = null; } }
  // Après une réponse, le curseur revient au champ (au clavier ; au doigt, le clavier ne se rouvre pas de lui-même).
  function rendreFocus() {
    if (!E.ouvert || AU_DOIGT.matches) return;
    const a = document.activeElement;
    if (!a || a === document.body || D.panneau.contains(a)) D.champ.focus({ preventScroll: true });
  }

  // La réponse arrive entière ; elle s'écrit mot à mot, environ 7 mots par seconde, un temps après une virgule ou un
  // point ; les trois derniers mots finissent leur fondu. Tout d'un coup si le système demande moins d'animation, ou
  // panneau fermé.
  function recevoir(m) {
    const motAMot = E.ouvert && !CALME_AX.matches;
    // Le fil se tait pendant que les mots arrivent : le lecteur d'écran lit la réponse entière, une fois écrite.
    if (motAMot) D.log.setAttribute("aria-busy", "true");
    const el = ajouterMessage({ ...m, de: "alix" });
    if (!E.ouvert) { E.nonLu = true; majBouton(); }
    annoncer(T.nouveau);
    auBas();
    if (!el || !motAMot) { D.log.removeAttribute("aria-busy"); rendreFocus(); return; }
    const bulle = el.querySelector(".ax-bulle"), meta = el.querySelector(".ax-meta-l");
    const morceaux = m.texte.split(/(\s+)/).filter((x) => x !== "");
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
    const fin = () => {
      clearTimeout(flux.t);
      if (E.flux !== flux) return;
      E.flux = null;
      bulle.textContent = m.texte;
      meta.hidden = false;
      D.log.removeAttribute("aria-busy");
      rendreFocus();
    };
    flux.finir = fin;
    const suite = () => {
      const mot = poser();
      if (i >= morceaux.length) { flux.t = setTimeout(fin, 160); return; }
      const pause = /[.!?:…]$/.test(mot) ? 220 : /[,;]$/.test(mot) ? 110 : 0;
      flux.t = setTimeout(suite, 110 + Math.random() * 60 + pause);
    };
    suite();
  }
  function finirFlux() { if (E.flux && E.flux.finir) E.flux.finir(); }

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
      if (!b || b.disabled) return;
      if (moteur.etat === "ecoute") { moteur.arreter(); return; }
      if (moteur.occupe) return;
      avantDictee = D.champ.value;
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
      if (E.ouvert) D.champ.focus({ preventScroll: true });
      return;
    }
    if (moteur.occupe) {
      D.champ.readOnly = true;
      D.champ.value = joindre(avantDictee, moteur.texteNet(), moteur.texteGris(), moteur.provisoire());
      if (e === "ecoute") tMinuteur = setInterval(() => { const s = D.dictee.querySelector(".ax-ecoute span"); if (s) s.textContent = moteur.minuteur(); }, 500);
    } else {
      D.champ.readOnly = false;
      if (e === "repos" && moteur.erreur) D.champ.value = avantDictee;
    }
    dessinerMicro();
    majEnvoi();
  }
  function dessinerMicro() {
    const e = moteur.etat, avait = D.dictee.contains(document.activeElement);
    D.dictee.innerHTML = e === "ecoute"
      ? `<button type="button" class="ax-ecoute" aria-label="${T.arreter}" title="${T.arreter}">${IC.stop}<span>${moteur.minuteur()}</span></button>`
      : `<button type="button" class="ax-rond" aria-label="${T.dicter}" title="${T.dicter}"${moteur.occupe ? " disabled" : ""}>${IC.micro}</button>`;
    const b = D.dictee.querySelector("button");
    if (avait && b && !b.disabled) b.focus({ preventScroll: true });
  }

  window.AlixPanneau = { ajouterMessage, ouvrir, fermer: () => fermer(true) };
})();
