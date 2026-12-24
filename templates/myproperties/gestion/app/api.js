// Les appels de la nouvelle gestion à son serveur (gestion/serveur.mjs, actions.mjs) : les mêmes que l'ancienne
// (donnees.js). Chaque enregistrement est un commit de la donnée, puis le site se régénère ; les fichiers partent
// dans R2, côté serveur. La session (15 minutes sans activité) et la déconnexion restent celles de l'ancienne gestion.
const API = (() => {
  let sha = "";
  const fin = () => { location.href = "/gestion/connexion"; throw Object.assign(new Error("Session expirée."), { statut: 401 }); };

  // garder : la requête survit à la fermeture de l'onglet (keepalive), pour l'envoi d'une note.
  // lecture : une lecture qui porte un sha (la fiche, GET …/fiche) ne remplace pas celui des annonces : les biens de
  // l'écran n'ont pas été relus avec elle.
  // entetes : en plus du type (le nom d'un fichier déposé pour Alix, X-Nom-Fichier).
  async function appeler(methode, chemin, corps, type, garder, lecture, entetes) {
    const brut = corps == null || corps instanceof FormData || type;
    const r = await fetch("/api/gestion" + chemin, {
      method: methode,
      headers: { ...(type ? { "Content-Type": type } : brut ? {} : { "Content-Type": "application/json" }), ...(entetes || {}) },
      credentials: "same-origin",
      body: brut ? corps : JSON.stringify(corps),
      keepalive: garder === true,
    });
    const reponse = await r.json().catch(() => ({}));
    if (r.status === 401) fin();
    // Le statut et la réponse suivent l'erreur : un 409 des notes porte la note à jour (gestion/notes.mjs).
    if (!r.ok) throw Object.assign(new Error(reponse.erreur || "L’enregistrement a échoué."), { statut: r.status, reponse });
    if (reponse.sha && !lecture) sha = reponse.sha;
    return reponse;
  }
  // Un fichier par XMLHttpRequest, pour suivre l'avancée de l'envoi (progres, de 0 à 1). entetes : en plus du type.
  function envoyer(methode, chemin, corps, type, progres, entetes = {}) {
    return new Promise((ok, ko) => {
      const x = new XMLHttpRequest();
      x.open(methode, "/api/gestion" + chemin);
      x.withCredentials = true;
      x.setRequestHeader("Content-Type", type);
      for (const [k, v] of Object.entries(entetes)) x.setRequestHeader(k, v);
      if (progres) x.upload.onprogress = (e) => { if (e.lengthComputable) progres(e.loaded / e.total); };
      x.onload = () => {
        let r = {};
        try { r = JSON.parse(x.responseText); } catch {}
        if (x.status === 401) { try { fin(); } catch (e) { return ko(e); } }
        if (x.status < 200 || x.status >= 300) return ko(Object.assign(new Error(r.erreur || "L’enregistrement a échoué."), { statut: x.status }));
        ok(r);
      };
      x.onerror = () => ko(new Error("L’enregistrement a échoué."));
      x.send(corps);
    });
  }
  // Une coupure réseau, une panne du serveur ou un conflit repart, jusqu'à trois fois ; un refus net, non.
  async function reessayer(f) {
    for (let essai = 1; ; essai++) {
      try { return await f(); } catch (e) {
        if (essai >= 3 || (e.statut && e.statut < 500 && e.statut !== 409)) throw e;
        await new Promise((r) => setTimeout(r, 2000 * essai));
      }
    }
  }
  const bien = (slug) => "/annonces/" + encodeURIComponent(slug);
  const note = (id) => "/notes/" + encodeURIComponent(id);

  return {
    async donnees() {
      const d = await appeler("GET", "/donnees");
      sha = d.sha;
      return d;
    },
    enregistrer: (slug, champs) => appeler("PUT", bien(slug), { sha, champs }),
    creer: (champs) => appeler("POST", "/annonces", { champs }),
    // L'écran « Fiches PDF » (app/fiches.js) : la liste, la fiche d'un bien dans une langue (source "site" : celle que
    // l'annonce donne), l'enregistrement avec son propre sha, l'aperçu composé (la carte des pages), la traduction,
    // la suppression et sa remise.
    fiches: () => appeler("GET", "/fiches", null, null, false, true),
    fiche: (slug, langue, source) => appeler("GET", bien(slug) + "/fiche?langue=" + langue + (source ? "&source=" + source : ""), null, null, false, true),
    enregistrerFiche: (slug, langue, shaFiche, fiche) => appeler("PUT", bien(slug) + "/fiche", { langue, sha: shaFiche, fiche }),
    apercuFiche: (slug, langue, version, fiche) => appeler("POST", bien(slug) + "/fiche/apercu", { langue, version, fiche }, null, false, true),
    traduireFiche: (slug, de, fiche) => appeler("POST", bien(slug) + "/fiche/traduire", { de, fiche }, null, false, true),
    supprimerFiche: (slug, shaFiche) => appeler("DELETE", bien(slug) + "/fiche", { sha: shaFiche }),
    remettreFiche: (slug, shaFiche) => appeler("POST", bien(slug) + "/fiche/remettre", { sha: shaFiche }),
    shaDonnees: () => sha,
    supprimer: (slug) => appeler("DELETE", bien(slug)),
    masquer: (slug, masquee) => appeler("PUT", bien(slug) + "/visibilite", { masquee }),
    // Un bien vendu ou retiré : hors des sites, rangé dans « Archivés » ; false le remet parmi les masqués.
    archiver: (slug, archivee) => appeler("PUT", bien(slug) + "/visibilite", { archivee }),
    accesBien: (slug, prive, motDePasse) => appeler("PUT", bien(slug) + "/acces", { prive, motDePasse: motDePasse || "" }),
    // Les photos par lots de dix : un commit par lot. Chacune peut porter sa légende.
    async ajouterPhotos(slug, fichiers, progres, legendes) {
      let r;
      for (let i = 0; i < fichiers.length; i += 10) {
        const lot = new FormData();
        fichiers.slice(i, i + 10).forEach((f, j) => {
          lot.append("fichier", f, f.name);
          lot.append("legende", String((legendes || [])[i + j] || "").trim());
        });
        r = await appeler("POST", bien(slug) + "/photos", lot);
        if (progres) progres(Math.min(i + 10, fichiers.length), fichiers.length);
      }
      return r;
    },
    // L'ordre, la couverture et le retrait : la liste lue (avant) et la nouvelle (gestion/photos.mjs).
    rangerPhotos: (slug, avant, photos) => appeler("PUT", bien(slug) + "/photos", { avant, photos }),
    // Un document déposé dans Documents : il part seul, dans « Interne » (gestion/documents.mjs). Par XMLHttpRequest,
    // pour suivre l'avancée de l'envoi (progres, de 0 à 1) ; le serveur reconnaît le type aux premiers octets.
    envoyerPiece: (slug, fichier, progres) => envoyer("POST", bien(slug) + "/pieces?" + new URLSearchParams({ nom: fichier.name || "document" }),
      fichier, fichier.type || "application/octet-stream", progres),
    renommerPiece: (slug, fichier, titre) => appeler("PUT", bien(slug) + "/pieces/" + encodeURIComponent(fichier), { titre }),
    retirerPiece: (slug, fichier) => appeler("DELETE", bien(slug) + "/pieces/" + encodeURIComponent(fichier)),
    // Une pièce interne (PDF ou image) passe sur le site ; un document public revient dans Interne (numero 1 = le premier).
    publierPiece: (slug, fichier) => appeler("POST", bien(slug) + "/pieces/" + encodeURIComponent(fichier) + "/publier"),
    depublierDocument: (slug, numero) => appeler("POST", bien(slug) + "/documents/" + numero + "/interne"),
    // Le titre anglais donné ici reste tel quel (plus retraduit) ; absent, il suit le français comme avant.
    renommerDocument: (slug, numero, titre, titreEn) => appeler("PUT", bien(slug) + "/documents", { numero, titre, ...(titreEn != null ? { titreEn } : {}) }),
    renommerVideo: (slug, numero, titre, titreEn) => appeler("PUT", bien(slug) + "/videos", { numero, titre, ...(titreEn != null ? { titreEn } : {}) }),
    // Les passages anglais (« titre », « accroche », rang d'un bloc) : retraduits du français, ou gardés tels quels.
    traduire: (slug, passages) => appeler("POST", bien(slug) + "/traduire", { passages }),
    garder: (slug, passages) => appeler("POST", bien(slug) + "/garder", { passages }),
    // Une vidéo, en parties (2 Go au plus ; une requête ne passe pas 100 Mo chez Cloudflare) : l'envoi s'ouvre, chaque
    // partie part à son tour, puis l'envoi se termine et la vidéo s'inscrit (gestion/videos.mjs). Un échec l'annule.
    async ajouterVideo(slug, fichier, titre, progres) {
      const voie = bien(slug) + "/videos/envoi";
      const { envoi, taille } = await appeler("POST", voie, { type: fichier.type || "video/mp4", poids: fichier.size });
      const parties = [];
      try {
        for (let debut = 0, n = 1; debut < fichier.size; debut += taille, n++) {
          const morceau = fichier.slice(debut, debut + taille);
          // Une partie, comme la fin, repart après une coupure brève (sur un téléphone, rien n'est perdu).
          parties.push(await reessayer(() => envoyer("PUT", voie + "?partie=" + n, morceau, "application/octet-stream",
            progres && ((p) => progres((debut + p * morceau.size) / fichier.size)), { "X-Envoi": envoi })));
        }
        return await reessayer(() => appeler("POST", voie + "/fin", { envoi, parties, titre, titre_en: titre }));
      } catch (e) {
        appeler("DELETE", voie, { envoi }).catch(() => {});
        throw e;
      }
    },
    retirerDocument: (slug, numero) => appeler("DELETE", bien(slug) + "/documents", { numero }),
    // Les légendes en français (l'anglais se traduit côté serveur, gestion/photos.mjs), ou en anglais, gardées telles quelles.
    legendes: (slug, legendes, legendesEn) => appeler("PUT", bien(slug) + "/legendes", { ...(legendes ? { legendes } : {}), ...(legendesEn ? { legendesEn } : {}) }),
    retirerVideo: (slug, numero) => appeler("DELETE", bien(slug) + "/videos", { numero }),
    acces: () => appeler("GET", "/acces"),
    porteSite: (site, actif, motDePasse) => appeler("PUT", "/acces/porte/" + encodeURIComponent(site), { actif, motDePasse: motDePasse || "" }),
    motDePasseCadenas: (motDePasse) => appeler("PUT", "/acces/cadenas", { motDePasse }),
    // Le verrou des fiches d'un site, et le mot de passe propre à un bien (Greg, 22.11.2026).
    verrouSite: (site, actif) => appeler("PUT", "/acces/verrou/" + encodeURIComponent(site), { actif }),
    cleBien: (slug, motDePasse) => appeler("PUT", bien(slug) + "/cle", { motDePasse }),
    clients: () => appeler("GET", "/clients"),
    enregistrerRecherche: async (id, recherche) => (await appeler(id ? "PUT" : "POST", "/clients/recherches" + (id ? "/" + encodeURIComponent(id) : ""), recherche)).recherche,
    supprimerRecherche: (id) => appeler("DELETE", "/clients/recherches/" + encodeURIComponent(id)),
    // Match (gestion/clients.mjs) : les paires recherche et bien, leur état ; Valider note un envoi, Annuler le retire.
    correspondances: () => appeler("GET", "/clients/correspondances"),
    marquerCorrespondances: (paires, geste) => appeler("PUT", "/clients/correspondances", { paires, ...geste }),
    noterEnvoi: (id, slug, reference) => appeler("POST", "/clients/recherches/" + encodeURIComponent(id) + "/envois", { slug, reference: reference || "", origine: "match" }),
    // Un bien envoyé au client par WhatsApp (module envoi-match, app/envoi-match.js) : les états, l'aperçu, l'envoi.
    etatsWhatsapp: () => appeler("GET", "/clients/correspondances/envoi"),
    apercuWhatsapp: (recherche, slug) => appeler("GET", "/clients/correspondances/envoi?" + new URLSearchParams({ recherche, slug })),
    envoyerWhatsapp: (envoi) => appeler("POST", "/clients/correspondances/envoi", envoi),
    // Les envois (module envois, app/envois.js) : un envoi saisi à la main, le retour du client, le jour de relance.
    saisirEnvoi: (corps) => appeler("POST", "/clients/envois", corps),
    changerEnvoi: (id, envoi, champs) => appeler("PUT", "/clients/recherches/" + encodeURIComponent(id) + "/envois/" + envoi, champs),
    retirerEnvoi: (id, envoi) => appeler("DELETE", "/clients/recherches/" + encodeURIComponent(id) + "/envois/" + envoi),
    remettreEnvoi: (id, envoi) => appeler("POST", "/clients/recherches/" + encodeURIComponent(id) + "/envois", envoi),
    // Les partenaires de Greg, à part des clients (gestion/partenaires.mjs).
    partenaires: () => appeler("GET", "/partenaires"),
    enregistrerPartenaire: async (id, corps) => (await appeler(id ? "PUT" : "POST", "/partenaires" + (id ? "/" + encodeURIComponent(id) : ""), corps)).partenaire,
    supprimerPartenaire: (id) => appeler("DELETE", "/partenaires/" + encodeURIComponent(id)),
    // Le propriétaire, le partage et toutes les recherches qui veulent ce bien (gestion/clients.mjs).
    prive: (slug) => appeler("GET", bien(slug) + "/prive"),
    enregistrerPrive: (slug, champs) => appeler("PUT", bien(slug) + "/prive", champs),
    // Les paramètres d'Alix que Greg règle (gestion/alix-reglages.mjs) : Alix les relit avant chaque réponse.
    reglagesAlix: () => appeler("GET", "/alix/reglages"),
    reglerAlix: (changes) => appeler("PUT", "/alix/reglages", changes),
    journalAlix: (jours) => appeler("GET", "/alix/journal?jours=" + encodeURIComponent(jours || 1)),
    // Le panneau d'Alix (module alix-panneau, app/alix.js) : le fil, page par page en remontant, et un message à Alix.
    // Un message ne repart jamais tout seul : le tour a pu passer, un second ferait un message en double.
    conversationAlix: (avant) => appeler("GET", "/alix/conversation" + (avant != null ? "?avant=" + encodeURIComponent(avant) : ""), null, null, false, true),
    // Lot 5 : la relecture du fil toutes les 30 s, qui ne prolonge pas la session (gestion/alix-panneau.mjs).
    relireAlix: () => appeler("GET", "/alix/conversation?relire=1", null, null, false, true),
    // Lot 4 : les pièces déposées partent avec le message ; un tour long rend 202 {en_cours, tour}, relu par tourAlix.
    // Lot 5 : `bien`, le slug choisi sous « Lequel ? ». `vu` : pour un message qui a attendu, ce que la personne avait lu en
    // l'écrivant (gestion/alix.mjs).
    ecrireAlix: (texte, pieces, bien, vu) => appeler("POST", "/alix/conversation", { texte, ...(pieces && pieces.length ? { pieces } : {}), ...(bien ? { bien } : {}), ...(vu !== undefined ? { vu } : {}) }, null, false, true),
    tourAlix: (tour) => appeler("GET", "/alix/conversation/tour?tour=" + encodeURIComponent(tour), null, null, false, true),
    arreterAlix: (tour) => appeler("POST", "/alix/conversation/arreter", { tour }, null, false, true),
    // Un PDF ou une photo pour Alix (gestion/alix-pieces.mjs) : les octets du fichier, le type reconnu par le serveur ; le
    // nom d'origine dans l'en-tête X-Nom-Fichier, encodé (un en-tête ne porte que de l'ASCII), jamais dans l'adresse.
    deposerAlix: (fichier) => appeler("POST", "/alix/pieces", fichier, fichier.type || "application/octet-stream", false, true, { "X-Nom-Fichier": encodeURIComponent(fichier.name || "") }),
    pieceAlix: (id, telecharger) => "/api/gestion/alix/pieces/" + encodeURIComponent(id) + (telecharger ? "?telecharger=1" : ""),
    // Les gestes d'Alix sur un bien (lot 2) : le Suivi de sa fiche, et « Annuler » sous sa réponse (409 : refusé, l'erreur dit pourquoi).
    suiviAlix: (slug) => appeler("GET", "/alix/actions?bien=" + encodeURIComponent(slug), null, null, false, true),
    annulerAlix: (id) => appeler("POST", "/alix/actions/" + encodeURIComponent(id) + "/annuler", {}, null, false, true),
    // « À traiter » au-dessus du fil (lot 3, gestion/alix-traiter.mjs) : les lignes, et le geste qui en ferme une.
    aTraiterAlix: () => appeler("GET", "/alix/a-traiter", null, null, false, true),
    traiterAlix: (id, corps) => appeler("POST", "/alix/a-traiter/" + encodeURIComponent(id), corps, null, false, true),
    // Les traces d'Alix sur un client, posées dans sa fiche de Contacts (lot 5, gestion/alix-traces.mjs).
    tracesAlix: (cible) => appeler("GET", "/alix/traces?cible=" + encodeURIComponent(cible), null, null, false, true),
    // Les accès nominatifs aux sites (gestion/personnes.mjs).
    personnes: () => appeler("GET", "/personnes"),
    creerPersonne: (corps) => appeler("POST", "/personnes", corps),
    modifierPersonne: (id, corps) => appeler("PUT", "/personnes/" + encodeURIComponent(id), corps),
    motDePassePersonne: (id) => appeler("GET", "/personnes/" + encodeURIComponent(id) + "/mot-de-passe"),
    fermerSessionsPersonne: (id) => appeler("POST", "/personnes/" + encodeURIComponent(id) + "/fermer-sessions", {}),
    effacerPersonne: (id) => appeler("DELETE", "/personnes/" + encodeURIComponent(id)),
    communSite: (site, actif) => appeler("PUT", "/personnes/commun/" + encodeURIComponent(site), { actif }),
    // Les biens qu'un accès ouvre (Greg, 09.12.2026) : la liste entière, un seul bien, et les vignettes floues des cartes.
    biensPersonne: (id, avant, biens) => appeler("PUT", "/personnes/" + encodeURIComponent(id), { biens, biensAvant: avant }),
    regleBien: (id, slug, avant, regle) => appeler("PUT", "/personnes/" + encodeURIComponent(id) + "/biens/" + encodeURIComponent(slug), { regle, regleAvant: avant }),
    flous: (flous) => appeler("PUT", "/personnes/flous", { flous }),
    // L'espace Notes (gestion/notes.mjs) : la liste, la corbeille, la relecture des changements, l'écriture, le rappel.
    notes: () => appeler("GET", "/notes"),
    notesCorbeille: () => appeler("GET", "/notes?corbeille=1"),
    // Les notes liées à un bien ou à un client : le panneau Notes de sa fiche (notes-fiches.js).
    notesDe: (genre, cible) => appeler("GET", "/notes?" + (genre === "bien" ? "bien=" : "client=") + encodeURIComponent(cible)),
    notesDepuis: (rev) => appeler("GET", "/notes?depuis=" + encodeURIComponent(rev)),
    // La dictée (gestion/dictee.mjs) : une session de transcription, puis la remise au propre d'un morceau dicté.
    dictee: () => appeler("POST", "/dictee", {}),
    dicteePropre: (texte) => appeler("POST", "/dictee/propre", { texte }),
    creerNote: (corps, garder) => appeler("POST", "/notes", corps, undefined, garder),
    modifierNote: (id, corps, garder) => appeler("PUT", note(id), corps, undefined, garder),
    mettreNoteCorbeille: (id) => appeler("POST", note(id) + "/corbeille"),
    restaurerNote: (id) => appeler("POST", note(id) + "/restaurer"),
    // Effacer une note (décision de Julien, 14.12.2026) : hors de l'espace Notes, ou depuis la fiche d'un client.
    sortirDeNotes: (id, hors) => appeler("POST", note(id) + "/hors-notes", { hors }),
    quitterFiche: (id, client) => appeler("POST", note(id) + "/quitter", { client }),
    revenirFiche: (id, client) => appeler("POST", note(id) + "/revenir", { client }),
    effacerNote: (id) => appeler("DELETE", note(id)),
    rappelNote: (id, quand) => appeler("PUT", note(id) + "/rappel", { quand }),
    retirerRappelNote: (id) => appeler("DELETE", note(id) + "/rappel"),
    // Les places de la toile du bureau, en un appel : { notes: [{ id, x, y, w, h }], groupes: [{ id, px, py }] }.
    notesPlaces: (corps) => appeler("PUT", "/notes/places", corps),
  };
})();

// Fermée après 15 minutes sans activité (Greg, 15.11.2026 ; 15 au lieu de 5 depuis le 09.12.2026) : le serveur ferme la session au
// même terme ; tant que la page sert, elle le lui dit au plus toutes les 20 secondes par /gestion/session.
// Le serveur donne la durée du compte : 30 jours pour Greg, qui n'est plus déconnecté (Julien, 14.12.2026).
(() => {
  let INACTIVITE = 15 * 60 * 1000;
  let derniere = Date.now(), signalee = Date.now();
  fetch("/gestion/session", { credentials: "same-origin" }).then((r) => r.json())
    .then((s) => { if (s.connecte && s.duree > 0) INACTIVITE = s.duree * 1000; }).catch(() => {});
  const fermer = () => { location.href = "/gestion/deconnexion"; };
  const activite = () => {
    const t = Date.now();
    if (t - derniere >= INACTIVITE) return fermer();
    derniere = t;
    if (t - signalee < 20 * 1000) return;
    signalee = t;
    fetch("/gestion/session", { credentials: "same-origin" }).then((r) => r.json()).then((s) => { if (!s.connecte) fermer(); }).catch(() => {});
  };
  ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"].forEach((e) => window.addEventListener(e, activite, { passive: true, capture: true }));
  setInterval(() => { if (Date.now() - derniere >= INACTIVITE) fermer(); }, 5 * 1000);
})();
