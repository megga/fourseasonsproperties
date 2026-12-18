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

(() => {
  if (window.AlixPanneau) return;
  const T = {
    alix: "Alix", nonLu: "Alix, nouveau message", ecrire: "Écrire à Alix", etiquette: "Message à Alix", envoyer: "Envoyer",
    fil: "Conversation avec Alix", ecrit: "Alix écrit", nouveau: "Nouveau message d’Alix", aujourdhui: "Aujourd’hui", hier: "Hier",
    dicter: "Dicter", arreter: "Arrêter la dictée", vous: "Vous\u00a0: ", elle: "Alix\u00a0: ", aucun: "Aucun message", sansReponse: "Pas de réponse",
    annuler: "Annuler", annule: "Annulé", suivi: "Suivi", parAlix: "Par Alix", jusqua: "Jusqu’à", auLieuDe: "au lieu de",
  };
  const IC = {
    etoile: '<svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" stroke="currentColor" stroke-width="0.8" stroke-linejoin="round" aria-hidden="true"><path d="M12 2.5C12.8 9.4 14.6 11.2 21.5 12C14.6 12.8 12.8 14.6 12 21.5C11.2 14.6 9.4 12.8 2.5 12C9.4 11.2 11.2 9.4 12 2.5Z"/></svg>',
    micro: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19v3"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><rect x="9" y="2" width="6" height="13" rx="3"/></svg>',
    stop: '<svg width="14" height="14" viewBox="0 0 24 24" aria-hidden="true"><rect x="6" y="6" width="12" height="12" rx="2.5" fill="currentColor"/></svg>',
    envoyer: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5"/><path d="M5 12l7-7 7 7"/></svg>',
    chev: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg>',
    trace: '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 2.5c.5 4.9 2.6 7 9.5 9.5-6.9 2.5-9 4.6-9.5 9.5-.5-4.9-2.6-7-9.5-9.5 6.9-2.5 9-4.6 9.5-9.5z" fill="currentColor"/></svg>',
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
    D.log.addEventListener("click", clicGeste);
    // Le Suivi de la fiche d'un bien : #vue est réécrit à chaque rendre() (app/menus.js), sans événement ni crochet.
    const vue = document.getElementById("vue");
    if (vue) { new MutationObserver(suivreFiche).observe(vue, { childList: true }); suivreFiche(); }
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
      zone.innerHTML = items.map((it) => it.html).join("");
      [...zone.children].forEach((c, i) => SIG.set(c, { cle: items[i].cle, fixe: items[i].fixe, prix: items[i].prix }));
    }
    const avait = gestes.contains(document.activeElement);
    const html = actions.map((a) => {
      if (a.annulee) return `<span class="ax-annule">${T.annule}</span>`;
      if (E.refus.has(a.id)) return estDerniere(a) ? `<span class="ax-annule">${esc(E.refus.get(a.id))}</span>` : "";
      if (!estDerniere(a) || a.annulable === false) return "";
      const titre = (E.biens.get(a.bien) || {}).titre || "";
      return `<button type="button" class="ax-annuler" data-ax-annuler="${esc(a.id)}" aria-label="${esc(T.annuler + (titre ? ", " + titre : ""))}">${T.annuler}</button>`
        + (E.echecs.has(a.id) ? `<span class="ax-echec">${T.sansReponse}</span>` : "");
    }).join("");
    if (SIG.get(gestes) !== html) { gestes.innerHTML = html; SIG.set(gestes, html); }
    // Pendant l'envoi, « Annuler » se désactive sur place.
    for (const b of gestes.querySelectorAll("[data-ax-annuler]")) b.disabled = E.envoi.has(b.dataset.axAnnuler);
    if (avait && !gestes.contains(document.activeElement)) rendreFocus();
  }
  // Une annulation, une réponse nouvelle : chaque message du fil se redessine (« dernière action » se juge sur tout le fil).
  function majGestes() {
    const derniere = derniereParBien();
    for (const m of E.messages) if (m.el && aDesGestes(m)) dessinerGestes(m, derniere);
  }
  const actionDe = (id) => { for (const m of E.messages) for (const a of m.actions || []) if (a.id === id) return a; return null; };
  function annulerAction(id) {
    const a = actionDe(id);
    if (!a || a.annulee || E.envoi.has(id)) return;
    E.envoi.add(id);
    E.echecs.delete(id);
    majGestes();
    // Le bouton se désactive puis part : le curseur va au champ d'écriture.
    if (!AU_DOIGT.matches) D.champ.focus({ preventScroll: true });
    API.annulerAlix(id).then((r) => {
      const n = (r && r.action) || {};
      Object.assign(a, { annulee: n.annulee ?? Date.now(), annulable: false });
      const b = E.biens.get(a.bien);
      if (b && a.genre === "prix") poserPrix(a.bien, a.avantTexte);
      else if (b && a.avant) Object.assign(b, { masquee: !!a.avant.masquee, archivee: !!a.avant.archivee });
      annoncer(T.annule);
      apresGeste([a.bien]);
    }).catch((e) => {
      // Refusée : le bien a changé ailleurs ; la gestion le relit, la carte montre son prix courant.
      if (e && e.statut === 409) { E.refus.set(id, (e.reponse && e.reponse.erreur) || e.message || T.sansReponse); annoncer(E.refus.get(id)); relireBiens(new Set([a.bien])); }
      else { E.echecs.add(id); annoncer(T.sansReponse); }
    }).finally(() => { E.envoi.delete(id); majGestes(); });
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
    const bien = e.target.closest("[data-ax-bien]");
    if (bien) {
      const slug = bien.dataset.axBien;
      if (!bienDe(slug)) return;
      // Sur iPhone, le panneau se rabat pour montrer la fiche ; ailleurs, elle s'ouvre à côté, panneau ouvert (maquette).
      if (TELEPHONE.matches) fermer(false);
      A.ouvrir(slug);
      return;
    }
    const client = e.target.closest("[data-ax-client]");
    if (client && clientOuvrable(client.dataset.axClient)) {
      if (TELEPHONE.matches) fermer(false);
      A["voir-recherche"](client.dataset.axClient);
    }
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
  function dateTrace(q) { const d = dateDe(q); return d ? nomJour(d) + ", " + heure(d) : ""; }
  function poserSuivi() {
    const vue = document.getElementById("vue");
    if (!vue) return;
    const ancien = vue.querySelector(":scope > .ax-suivi");
    const ici = S.vue === "fiche" && S.bien === SV.slug && SV.lignes && SV.lignes.length;
    if (!ici) { if (ancien) ancien.remove(); return; }
    // Le même bloc déjà posé ne bouge pas : l'observateur de #vue ne se relance pas sur lui-même.
    const cle = SV.slug + "|" + SV.version;
    if (ancien && ancien.dataset.cle === cle) return;
    const html = SV.lignes.map((l) => `<div class="ax-trace"><span class="ax-trace-alix" role="img" aria-label="${T.parAlix}" title="${T.parAlix}">${IC.trace}</span><span class="ax-trace-t">${esc(insecable(l.texte))}</span><span class="ax-trace-q">${esc(dateTrace(l.quand))}</span></div>`).join("");
    const bloc = document.createElement("div");
    bloc.className = "bloc ax-suivi";
    bloc.dataset.cle = cle;
    bloc.innerHTML = `<h2 class="grand"><em>${T.suivi}</em></h2><div class="ax-suivi-l">${html}</div>`;
    if (ancien) { ancien.replaceWith(bloc); return; }
    const apres = vue.querySelector(":scope > .specs") || vue.querySelector(":scope > .f-tete");
    if (apres) apres.after(bloc);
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
      E.messages = Array.isArray(r.messages) ? r.messages.map(lu) : [];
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
  // Les marques de WhatsApp qu'Alix écrit (*gras*, _italique_, ~barré~, ```fixe```) : le panneau montre le texte sans
  // elles (essai du 18.12.2026 : « *Essai Alix panneau* »). Seulement autour d'un mot ou d'un groupe de mots, collées à
  // lui : un astérisque seul, « 3 * 4 » ou une adresse avec « _ » restent tels quels.
  const MARQUES = /(^|[\s(«"'“‘\[])(```|[*_~])(?=\S)([^\n]*?\S)\2(?=$|[\s).,;:!?»"'”’…\]])/g;
  const sansMarques = (t) => t.replace(MARQUES, (_, avant, m, mots) => (mots.includes(m) ? _ : avant + mots));
  const texteDe = (de, t) => (de === "alix" ? sansMarques(String(t ?? "")) : String(t ?? ""));
  // Un message de l'historique : sa forme, et ses gestes retenus (lot 2).
  function lu(brut) {
    const de = brut.de === "alix" ? "alix" : "greg";
    const m = { id: brut.id ?? null, de, texte: texteDe(de, brut.texte), quand: brut.quand };
    retenir(m, brut);
    return m;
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
      const plus = Array.isArray(r.messages) ? r.messages.map(lu) : [];
      E.suite = r.suite ?? null;
      if (!plus.length) return;
      E.messages = plus.concat(E.messages);
      const { f, jour } = fragmentDe(plus);
      // Le jour de la page d'avant continue au début du fil : sa ligne n'est pas répétée.
      const premier = D.log.firstElementChild;
      if (premier && premier.classList.contains("ax-jour-l") && premier.dataset.jour === jour) premier.remove();
      retirerVide();
      D.log.insertBefore(f, D.log.firstChild);
      if (plus.some(aDesGestes)) majGestes();
    }).catch(() => {}).finally(() => { E.ancien = false; setTimeout(remplir, 0); });
  }

  // Un message au bout du fil ; rend son élément (les lots suivants y poseront cartes et gestes).
  function ajouterMessage(m) {
    if (!D.log) return null;
    const de = m.de === "alix" ? "alix" : "greg";
    const msg = { id: m.id ?? null, de, texte: texteDe(de, m.texte), quand: m.quand ?? Date.now() };
    retenir(msg, m);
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
      recevoir({ id: r.id, texte: reponse, quand: r.quand ?? Date.now(), cartes: r.cartes, actions: r.actions });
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
    // Une action nouvelle retire « Annuler » et le prix barré des réponses d'avant sur le même bien.
    const msg = E.messages[E.messages.length - 1];
    if (msg && msg.actions && msg.actions.length) majGestes();
    const gestes = () => { if (msg && msg.actions) apresGeste(msg.actions.map((a) => a.bien)); };
    if (!E.ouvert) { E.nonLu = true; majBouton(); }
    annoncer(T.nouveau);
    auBas();
    if (!el || !motAMot) { D.log.removeAttribute("aria-busy"); rendreFocus(); gestes(); return; }
    const bulle = el.querySelector(".ax-bulle"), meta = el.querySelector(".ax-meta-l"), cartes = el.querySelector(".ax-cartes-m");
    if (cartes) cartes.hidden = true;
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
    const fin = () => {
      clearTimeout(flux.t);
      if (E.flux !== flux) return;
      E.flux = null;
      bulle.textContent = texte;
      meta.hidden = false;
      if (cartes) cartes.hidden = false;
      D.log.removeAttribute("aria-busy");
      rendreFocus();
      gestes();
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
