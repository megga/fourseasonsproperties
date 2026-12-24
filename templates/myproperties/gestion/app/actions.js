// Ce que font les boutons de la nouvelle gestion : chaque geste passe par le serveur (api.js), puis l'écran se
// redessine avec ce que le serveur a enregistré. Une erreur du serveur s'affiche telle quelle.
// Les envois partent l'un après l'autre, dans l'ordre des gestes : aucun n'est perdu pendant qu'un autre attend le
// serveur. Pendant ce temps, les boutons d'envoi ne répondent pas (app.css, .occupe) : pas de double clic.
let enCours = 0, file = Promise.resolve();
function agir(travail, reussi) {
  enCours++; document.body.classList.add("occupe");
  file = file.then(async () => {
    try { const r = await travail(); if (reussi) reussi(r); } catch (e) { toast(e.message); }
    finally { if (--enCours === 0) document.body.classList.remove("occupe"); }
  });
  return file;
}
const apres = (r) => { if (r && r.annonce) remplacerBien(r.annonce); };
// Une réponse des routes de Documents : l'annonce (documents publics) et, s'il y est, la liste des pièces internes.
const documentsApres = (slug, r) => { apres(r); const b = bienDe(slug); if (b && r && Array.isArray(r.pieces)) b.internes = r.pieces; };
const MIS_A_JOUR = "Le site sera à jour dans quelques minutes.";
const EFFACER = "Il quitte les sites, la gestion et Alix, avec ses photos, ses PDF et son propriétaire. C’est définitif.";
// Les paramètres que la page montre sans qu'Alix sache encore les appliquer : on le dit, sans faire semblant.
const PAS_ENCORE = "Pas encore relié à Alix : ce réglage arrive avec une prochaine étape.";

// La fiche d'une annonce à jour avec ses photos : la liste des fichiers.
const fichiersPhotos = (b) => b.photos.map((p) => p.id);
// Retirer, déplacer ou mettre en couverture une photo (Greg, 22.11.2026, « ça prend un peu de temps ») : l'attente
// est celle du serveur, qui écrit la donnée sur GitHub (une dizaine d'appels, 2,5 Mo renvoyés à chaque fois). L'écran
// n'attend plus : la photo change de place ou disparaît tout de suite, l'envoi part derrière, dans l'ordre des gestes.
// Chaque geste part avec la liste que le serveur a confirmée (`confirmees`) au moment de l'envoi, et non celle de
// l'écran au moment du clic : des photos ajoutées entre-temps (Greg, 11.12.2026) restent, à la suite, et les photos
// retirées ne reviennent pas. Si un envoi échoue, les photos reviennent à celles du serveur et les gestes qui
// attendaient derrière lui sur ce bien ne partent pas : ils avaient été faits sur l'écran refusé (relecture du 22.11.2026).
// Les PDF en préparation, par lien (bien, version, langue) : un second clic n'en lance pas un autre.
const PDF_EN_COURS = new Set();
const confirmees = new Map(), gestes = new Map(), echecs = new Map();
const gestesDe = (slug) => gestes.get(slug) || gestes.set(slug, []).get(slug);
// Un geste rejoué sur une liste de fichiers : les siens dans son ordre, puis ceux qu'il n'a pas vus (ajoutés depuis),
// sans ceux qu'il retire.
const rejouer = (liste, g) => [...g.nouvelle.filter((id) => liste.includes(id)), ...liste.filter((id) => !g.nouvelle.includes(id) && !g.retirees.includes(id))];
// Ce que l'écran montre : les photos du serveur, avec les gestes qui attendent encore.
function photosVoulues(slug, photos) {
  const parId = new Map(photos.map((p) => [p.id, p]));
  return gestesDe(slug).reduce(rejouer, photos.map((p) => p.id)).map((id) => parId.get(id));
}
// Des photos ajoutées pendant que des gestes attendent : elles rejoignent la liste confirmée, l'écran garde les gestes.
function photosAjoutees(slug) {
  const b = bienDe(slug);
  if (!b || !gestesDe(slug).length) return;
  confirmees.set(slug, b.photos.slice());
  b.photos = photosVoulues(slug, b.photos);
}
function redessinerPhotos(slug) {
  if (S.bien !== slug) return;
  if (!$("#voile").hidden && !S.form && $("#voile .photos-grille, #voile .depot")) ouvrirPhotos();
  rendreGarder();
}
function rangerPhotos(b, nouvelle, message) {
  const slug = b.slug, avant = bienDe(slug) || b, echec = echecs.get(slug) || 0, attente = gestesDe(slug);
  if (!attente.length) confirmees.set(slug, avant.photos.slice());
  const g = { nouvelle, retirees: avant.photos.map((p) => p.id).filter((id) => !nouvelle.includes(id)) };
  attente.push(g);
  avant.photos = photosVoulues(slug, confirmees.get(slug));
  S.photo = 0; ouvrirPhotos(); rendreGarder(); if (message) toast(message);
  const fin = () => { const i = attente.indexOf(g); if (i >= 0) attente.splice(i, 1); };
  agir(async () => {
    // Un envoi précédent a échoué depuis ce geste : il ne part pas.
    if ((echecs.get(slug) || 0) !== echec) { fin(); return null; }
    const lues = confirmees.get(slug).map((p) => p.id), cible = rejouer(lues, g);
    if (cible.join("\n") === lues.join("\n")) { fin(); return null; }
    try { return await API.rangerPhotos(slug, lues, cible); }
    catch (e) {
      echecs.set(slug, echec + 1); attente.length = 0;
      const b2 = bienDe(slug);
      if (b2) { b2.photos = confirmees.get(slug).slice(); redessinerPhotos(slug); }
      throw e;
    }
  }, (r) => {
    if (!r) return;
    fin();
    const neuf = r.annonce ? remplacerBien(r.annonce) : null;
    if (neuf) confirmees.set(slug, neuf.photos.slice());
    // Un autre geste attend encore : l'écran garde ce que Greg vient de faire.
    if (attente.length) { if (neuf) neuf.photos = photosVoulues(slug, neuf.photos); return; }
    redessinerPhotos(slug);
    if (r.photos === 0 && !r.annonce?.masquee) toast("Dernière photo retirée : l’annonce sort du site.");
  });
}
// Revenir d'une fiche : la liste s'ouvre sur le bien qu'on vient de quitter, pas tout en haut (Greg, 22.11.2026).
function revenirA(slug) {
  const el = slug && document.querySelector(`#vue [data-a="ouvrir"][data-v="${CSS.escape(slug)}"]`);
  if (!el) return remonter();
  el.scrollIntoView({ block: "center" });
  el.classList.add("quitte");
  setTimeout(() => el.classList.remove("quitte"), 1600);
}

// Une recherche part de tous les biens : les filtres posés avant se retirent, et reviennent quand elle s'efface (revue du
// 23.12.2026). Le menu, lui, l'arrête : on demande une autre liste.
function chercherBiens(q) {
  if (q.trim() && !S.avantQ) {
    S.avantQ = { site: S.site, lieu: S.lieu, groupe: S.groupe, trans: S.trans, statut: S.statut, onglet: S.onglet };
    Object.assign(S, { lieu: "", groupe: "Tous", trans: "", statut: "", onglet: "" });
  } else if (!q.trim() && S.avantQ) { Object.assign(S, S.avantQ); S.avantQ = null; }
  S.q = q;
}
function quitterRecherche() { S.q = ""; S.avantQ = null; $("#q").value = ""; }
// D'où la page d'un client a été ouverte (Match, les Envois, un bien) : son retour y ramène.
const oublierDOuVient = () => Object.assign(S.contacts, { depuisMatch: null, depuisEnvois: null, depuisBien: null });
const A = {
  // Quitter les contacts par le menu oublie le contact venu de Match : rouvert plus tard, il ramène aux Contacts. Une
  // entrée du menu (`el`) ouvre toujours sa liste : jamais le client, le partenaire ou le bien de Match resté ouvert, ni la
  // recherche en cours, qui rend les filtres d'avant.
  aller: (v, el) => {
    if (el && v === "recherches") S.ouverte = null;
    if (el && v === "partenaires") S.partenaires.ouvert = null;
    if (el && v === "match") S.match.ouvert = false;
    if (el || v !== "recherches") oublierDOuVient();
    if (el && v === "portefeuille" && S.avantQ) { chercherBiens(""); $("#q").value = ""; }
    else if (v === "portefeuille" && S.vue === "fiche") return A.retour();
    S.vue = v; S.bien = null; rendre(); remonter();
  },
  "aller-site": (v) => {
    if (S.vue === "fiche" && v === S.site && !estOngletStatut() && !S.avantQ) return A.retour();
    quitterRecherche();
    if (estOngletStatut()) S.statut = "";
    S.onglet = "";
    S.site = v; S.lieu = ""; S.groupe = "Tous"; S.vue = "portefeuille"; S.bien = null; rendre(); remonter();
  },
  // Masqués, Archivés : tous les biens de cet état, d'un appui.
  "aller-statut": (v) => {
    if (S.vue === "fiche" && estOngletStatut() && S.statut === v) return A.retour();
    quitterRecherche();
    Object.assign(S, { site: "tous", statut: v, onglet: v, lieu: "", trans: "", groupe: "Tous", vue: "portefeuille", bien: null }); rendre(); remonter();
  },
  // Le bouton de la fiche ouverte depuis un contact ou Match y ramène (Greg, 18.12.2026) ; sinon, le portefeuille.
  retour: (v) => { if (v) { S.vue = v; S.bien = null; rendre(); $("#plan").scrollTop = S.yDepuis; return; } const slug = S.bien; S.vue = "portefeuille"; S.bien = null; rendre(); revenirA(slug); },
  reglages: () => REGLAGES.admin ? fenetreReglages() : toast("Réservé à l’administrateur de l’agence."),
  deconnexion: () => fenetre({ titre: "Se déconnecter ?", pied: `${btnAnnuler}<button type="button" class="btn" data-a="deconnexion-ok">Se déconnecter</button>` }),
  // Posté, comme depuis les pages publiques : le serveur efface aussi les brouillons (serveur.mjs).
  "deconnexion-ok": () => { const f = document.createElement("form"); f.method = "post"; f.action = "/gestion/deconnexion"; document.body.append(f); f.submit(); },
  toast: (v) => toast(v),
  // Le PDF d'une annonce est composé à la demande (photos choisies, mise en page), en une dizaine de secondes : lu ici
  // plutôt que par le lien, pour dire ce qui se passe et, en cas d'échec, pourquoi.
  "pdf-prepare": (v, el, e) => {
    e.preventDefault();
    // Choisi dans le menu « PDF ↓ » (ou sa feuille) : le menu se ferme, le PDF se prépare.
    if (el.closest(".menu-pdf")) fermerMenuPdf(true);
    if (el.closest("#voile .fenetre-pdf")) fermer();
    // Le menu ou la feuille vient de se fermer : le verrou tient au PDF demandé (bien, version, langue), pas à la tuile.
    const cle = el.getAttribute("href");
    if (PDF_EN_COURS.has(cle)) return;
    PDF_EN_COURS.add(cle);
    toast("Le PDF se prépare, comptez une dizaine de secondes.");
    fetch(el.getAttribute("href"), { credentials: "same-origin" }).then(async (r) => {
      if (r.status === 401) { location.href = "/gestion/connexion"; return; }
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).erreur || "Le PDF n’a pas pu être composé.");
      const nom = /filename="([^"]+)"/.exec(r.headers.get("Content-Disposition") || "")?.[1] || "fiche.pdf";
      const a = document.createElement("a");
      a.href = URL.createObjectURL(await r.blob());
      a.download = nom;
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60000);
      toast("PDF téléchargé.");
    }).catch((x) => toast(x.message)).finally(() => { PDF_EN_COURS.delete(cle); });
  },
  groupe: (v) => { S.groupe = v; rendre(); },
  affichage: (v) => { S.affichage = v; rendre(); },
  "versions-jour": (v, el) => basculerJourV(v, el),
  "versions-genre": (v, el) => choisirGenreV(v, el),
  creer: () => { S.form = { ...formDe(null), creation: true }; S.sale = false; ouvrirForm(true); },
  "effacer-q": () => { chercherBiens(""); $("#q").value = ""; rendre(); },
  // La langue lue reste d'un bien à l'autre (V2.5.0).
  ouvrir: (v) => { S.depuis = S.vue; S.yDepuis = $("#plan").scrollTop; S.bien = v; S.photo = 0; S.vue = "fiche"; rendre(); remonter(); recherchesDuBien(v); },
  "photo-pas": (v) => { const n = bienDe(S.bien).photos.length; S.photo = (S.photo + +v + n) % n; rendreGarder(); anim(".f-photo", { opacity: [0.35, 1], x: [+v * 18, 0] }, DOUX); },
  "photo-voir": (v) => { S.photo = +v; rendreGarder(); anim(".f-photo", { opacity: [0.35, 1], scale: [1.015, 1] }, DOUX); },
  langue: (v) => { S.langue = v; fondre(".texte, .f-titre"); rendreGarder(); },
  "pdf-menu": (v, el) => menuPdf(el),
  // Les passages anglais à revoir : retraduits du français (ils redeviennent « auto »), ou gardés tels quels.
  "en-retraduire": () => { const b = bienDe(S.bien), p = passagesARevoir(b); if (p.length) agir(() => API.traduire(b.slug, p), (r) => { apres(r); fondre(".texte, .f-titre"); rendreGarder(); }); },
  "en-garder": () => { const b = bienDe(S.bien), p = passagesARevoir(b); if (p.length) agir(() => API.garder(b.slug, p), (r) => { apres(r); rendreGarder(); }); },

  // La visibilité en un choix : En ligne, Privée (mot de passe), Masquée.
  visi: (v) => {
    const b = bienDe(S.bien);
    if (v === b.statut) return;
    // Sur téléphone, « Effacer » est au bout du menu de la visibilité.
    if (v === "effacer") return A.effacer();
    const cache = b.statut === "masquee" || b.statut === "archivee";
    // Archiver : un clic, le bien sort des sites et va dans « Archivés ». Masquée, depuis les archives : il en sort.
    // « Annuler » le remet dans l'état d'avant : parmi les masqués, ou sur les sites (privé s'il l'était).
    if (v === "archivee") {
      const annuler = () => agir(() => (cache ? API.archiver(b.slug, false) : API.masquer(b.slug, false)), (r) => { apres(r); fondre(".f-puces, .f-mdp"); rendreGarder(); });
      return agir(() => API.archiver(b.slug, true), (r) => { apres(r); fondre(".f-puces, .f-mdp"); rendreGarder(); toast("Bien archivé. Il n’est plus sur les sites et reste dans «\u00a0Archivés\u00a0».", { libelle: "Annuler", faire: annuler }); });
    }
    if (v === "masquee" && b.statut === "archivee") return agir(() => API.archiver(b.slug, false), (r) => { apres(r); fondre(".f-puces, .f-mdp"); rendreGarder(); toast("Sorti des archives. Le bien reste masqué."); });
    if (b.statut === "acompleter" && v !== "masquee") { ouvrirPhotos(); return toast("Ajoutez une première photo : l’annonce passera en ligne."); }
    if (v === "enligne") return agir(async () => {
      let r = cache ? await API.masquer(b.slug, false) : null;
      if (b.statut === "privee" || (r && r.annonce.prive)) r = await API.accesBien(b.slug, false);
      return r;
    }, (r) => { apres(r); fondre(".f-puces, .f-mdp"); rendreGarder(); toast("L’annonce revient sur le site dans quelques minutes."); });
    if (v === "privee") return fenetrePrivee(b);
    fenetre({ titre: "Masquer l’annonce ?", sous: "Elle disparaît des sites tout de suite et reste ici, prête à revenir.", pied: `${btnAnnuler}<button type="button" class="btn" data-a="masquer-ok">Masquer</button>` });
  },
  "changer-mdp": () => fenetrePrivee(bienDe(S.bien)),
  regenerer: () => { $("#ch-mdp").value = genererMdp(); },
  "privee-ok": () => {
    const b = bienDe(S.bien), m = $("#ch-mdp").value.trim();
    if (m.length < 6) return toast("Six caractères au moins pour le mot de passe.");
    // Privée d'abord, puis de retour sur le site : une annonce masquée n'est jamais publique, même un instant.
    agir(async () => {
      const r = await API.accesBien(b.slug, true, m);
      return b.statut === "masquee" || b.statut === "archivee" ? API.masquer(b.slug, false) : r;
    }, (r) => { apres(r); bienDe(S.bien).motDePasse = m; fermer(); fondre(".f-puces, .f-mdp"); rendreGarder(); toast("Annonce privée. " + MIS_A_JOUR); });
  },
  "masquer-ok": () => agir(() => API.masquer(S.bien, true), (r) => { apres(r); fermer(); fondre(".f-puces, .f-mdp"); rendreGarder(); toast("Annonce masquée. Elle n’est plus sur les sites."); }),
  // Le mot de passe propre au bien, sous le verrou de son site (Greg, 22.11.2026).
  "copier-cle": () => { const b = bienDe(S.bien); copier(LIEN_SITE[b.site] + b.slug + "\nMot de passe : " + b.cle, "Lien et mot de passe copiés."); },
  "changer-cle": () => fenetre({ titre: "Changer le mot de passe du bien", sous: "L’ancien n’ouvrira plus la fiche.",
    corps: `<div class="champ c4"><label for="ch-mdp">Mot de passe</label><div class="code"><input class="saisie" id="ch-mdp" value="${esc(genererMdp())}" spellcheck="false" autocomplete="off"><button type="button" class="btn btn-blanc" data-a="regenerer">Générer</button></div></div>`,
    pied: `${btnAnnuler}<button type="button" class="btn" data-a="cle-ok">Changer</button>` }),
  "cle-ok": () => {
    const b = bienDe(S.bien), m = $("#ch-mdp").value.trim();
    if (m.length < 6) return toast("Six caractères au moins pour le mot de passe.");
    agir(() => API.cleBien(b.slug, m), () => { b.cle = m; fermer(); fondre(".f-mdp"); rendreGarder(); toast("Nouveau mot de passe pour ce bien. L’ancien ne l’ouvre plus."); });
  },
  "copier-acces-de": (v) => { const b = bienDe(v); if (b) copier(LIEN_SITE[b.site] + b.slug + "\nMot de passe : " + motDePasseDe(b), "Lien et mot de passe copiés."); },
  "copier-acces": () => { const b = bienDe(S.bien); copier(LIEN_SITE[b.site] + b.slug + "\nMot de passe : " + b.motDePasse, "Lien et mot de passe copiés."); },
  // Fermer ne redessine pas la page derrière : c'est ce qui la faisait scintiller.
  fermer: () => fermer(),
  "annuler-fen": () => { if (enCours) return; if (S.form && S.sale) return fenetreAbandon(); fermer(); },
  abandonner: () => fermer(),
  reprendre: () => ouvrirForm(),

  photos: () => ouvrirPhotos(),
  "choisir-photos": () => $("#fichier-photos").click(),
  "photo-retirer": (v) => {
    if (S.form) { S.form.photos.splice(+v, 1); return ouvrirForm(); }
    const b = bienDe(S.bien), l = fichiersPhotos(b); l.splice(+v, 1);
    rangerPhotos(b, l, "Photo retirée.");
  },
  "photo-couverture": (v) => {
    if (S.form) { const [p] = S.form.photos.splice(+v, 1); S.form.photos.unshift(p); return ouvrirForm(); }
    const b = bienDe(S.bien), l = fichiersPhotos(b), [p] = l.splice(+v, 1); l.unshift(p);
    rangerPhotos(b, l, "Nouvelle couverture. Elle devient aussi la vignette.");
  },
  // Documents (Greg, 10.12.2026) : « Ajouter » ouvre le choix de fichiers ; une ligne ouvre sa fenêtre (fenetres.js).
  "ajouter-document": () => $("#fichier-pdf").click(),
  // Une vignette : l'aperçu plein écran ; sans aperçu possible (Word, Excel, PowerPoint), le fichier se télécharge.
  "doc-voir": (v, el) => {
    const i = v.indexOf(":"), b = bienDe(S.bien), d = b && documentDe(b, v.slice(0, i), v.slice(i + 1));
    if (!d) return;
    if (!sansApercu(d)) return ouvrirApercu("doc", v, el);
    const a = document.createElement("a"); a.href = d.telecharger; a.download = d.fichier; document.body.append(a); a.click(); a.remove();
  },
  "video-voir": (v, el) => { const d = bienDe(S.bien)?.videos[+v]; if (!d) return; if (lienVideo(d)) return void open(d.fichier, "_blank", "noopener"); ouvrirApercu("video", v, el); },
  "ap-pas": (v) => { if (!APERCU || APERCU.cles.length < 2) return; const n = APERCU.cles.length; APERCU.i = (APERCU.i + +v + n) % n; APERCU.renommer = false; rendreApercu(); },
  "ap-renommer": () => { if (!APERCU) return; APERCU.renommer = !APERCU.renommer; rendreApercu(); },
  "ap-renommer-ok": () => enregistrerRenommer(),
  "doc-envoi-effacer": (v) => { const b = bienDe(S.bien); for (const l of ["envois", "envoisVideos"]) b[l] = (b[l] || []).filter((e) => e.id !== v); rendreGarder(); },
  "doc-publier": () => {
    const d = DOC_OUVERT, slug = S.bien;
    if (!d) return;
    agir(() => API.publierPiece(slug, d.fichier), (r) => { documentsApres(slug, r); fermer(); fondre(".cote"); rendreGarder(); toast("Sur le site."); });
  },
  "doc-depublier": () => {
    const d = DOC_OUVERT, slug = S.bien;
    if (!d) return;
    agir(() => API.depublierDocument(slug, +d.cle + 1), (r) => { documentsApres(slug, r); fermer(); fondre(".cote"); rendreGarder(); toast("Retiré du site."); });
  },
  "doc-retirer-ligne": (v) => { const i = v.indexOf(":"), b = bienDe(S.bien); DOC_OUVERT = b && documentDe(b, v.slice(0, i), v.slice(i + 1)); A["doc-retirer"](); },
  "doc-retirer": () => { const d = DOC_OUVERT; if (d) fenetre({ titre: "Retirer le document ?", sous: d.titre, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="doc-retirer-ok">Retirer</button>` }); },
  "doc-retirer-ok": () => {
    const d = DOC_OUVERT, slug = S.bien;
    if (!d) return;
    agir(() => d.origine === "site" ? API.retirerDocument(slug, +d.cle + 1) : API.retirerPiece(slug, d.fichier),
      (r) => { documentsApres(slug, r); fermer(); fondre(".cote"); rendreGarder(); toast("Document retiré."); });
  },
  "ajouter-video": () => $("#fichier-video").click(),
  "retirer-video": (v) => fenetre({ titre: "Retirer la vidéo ?", sous: bienDe(S.bien).videos[+v].titre, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="retirer-video-ok" data-v="${v}">Retirer</button>` }),
  "retirer-video-ok": (v) => agir(() => API.retirerVideo(S.bien, +v + 1), (r) => { apres(r); fermer(); fondre(".cote"); rendreGarder(); toast("Vidéo retirée."); }),
  proprietaire: () => {
    const b = bienDe(S.bien), p = b.proprietaire, pa = b.partage;
    S.prop = pa.mode;
    fenetre({ titre: "Propriétaire et partage", sous: b.titre,
      corps: `${champP("p-nom", "Nom", p.nom, "c4")}${champTel("p-tel", "Téléphone", p.tel)}${champP("p-email", "E-mail", p.email, "c4")}${champP("p-adresse", "Adresse", p.adresse, "c4")}<div class="champ c4"><label for="p-note">Note</label><textarea class="saisie" id="p-note" rows="3">${esc(p.note || "")}</textarea></div>
        <div class="champ c4"><span class="lab">Mandat</span><div class="choix-groupe">${[["direct", "En direct"], ["partage", "Partagé"]].map(([k, l]) => `<button type="button" data-a="p-mode" data-v="${k}" aria-pressed="${pa.mode === k}">${l}</button>`).join("")}</div></div>
        <div class="champ c2" data-partage${pa.mode === "direct" ? " hidden" : ""}><label for="p-agence">Agence</label><input class="saisie" id="p-agence" value="${esc(pa.agence)}"></div>
        <div class="champ c2" data-partage${pa.mode === "direct" ? " hidden" : ""}><label for="p-agent">Agent</label><input class="saisie" id="p-agent" value="${esc(pa.agent)}"></div>
        <div class="champ c2"><label for="p-commission">Commission reçue (%)</label><input class="saisie num" id="p-commission" inputmode="decimal" value="${esc(b.commission == null ? "" : String(b.commission).replace(".", ","))}" placeholder="Inconnue"></div>`,
      pied: `${btnAnnuler}<button type="button" class="btn" data-a="proprietaire-ok">Enregistrer</button>` });
  },
  "p-mode": (v, el) => { S.prop = v; el.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.v === v)); document.querySelectorAll("[data-partage]").forEach((x) => (x.hidden = v === "direct")); },
  "proprietaire-ok": () => {
    const val = (id) => $("#" + id).value.trim();
    const corps = { proprietaire: { nom: val("p-nom"), telephone: telDe("p-tel"), email: val("p-email"), adresse: val("p-adresse"), note: $("#p-note").value.trim() },
      partage: S.prop === "partage" ? { mode: "partage", agence: val("p-agence"), agent: val("p-agent") } : { mode: "direct" }, commission: val("p-commission") };
    agir(() => API.enregistrerPrive(S.bien, corps), (r) => {
      const b = bienDe(r.slug);
      b.proprietaire = { nom: "", email: "", adresse: "", note: "", ...(r.proprietaire || {}), tel: r.proprietaire?.telephone || "" };
      b.partage = { mode: "direct", agence: "", agent: "", ...(r.partage || {}) };
      b.commission = r.commission ?? null;
      fermer(); fondre(".cote"); rendreGarder(); toast("Enregistré. Ces informations restent dans la gestion.");
    });
  },
  // Le contact ouvert depuis Match y ramène (« ← Match », Greg, 18.12.2026) ; ouvert depuis un bien, il ramène au bien.
  "voir-recherche": (v) => {
    const { depuisMatch, depuisEnvois, depuisBien, nBiens, y: yListe } = S.contacts;
    const y = $("#plan").scrollTop, bien = S.vue === "fiche" ? { client: v, slug: S.bien, y, depuis: S.depuis, yDepuis: S.yDepuis, ouverte: S.ouverte,
      contacts: { depuisMatch, depuisEnvois, depuisBien, nBiens, y: yListe } } : null;
    oublierDOuVient();
    if (bien) S.contacts.depuisBien = bien;
    else Object.assign(S.contacts, S.vue === "match" ? { depuisMatch: v, y } : { y: 0 });
    S.ouverte = v; S.contacts.nBiens = 30; A.aller("recherches");
  },

  // « Modifier », à côté de la bascule de Présentation : dans la langue lue (V2.5.0).
  modifier: () => { const b = bienDe(S.bien); S.form = { ...formDe(b, S.langue === "en"), titreOrigine: b.titre + ", " + lieu(b) }; S.sale = false; ouvrirForm(true); },
  "f-site": (v) => { const f = S.form; if (f.site === v) return; Object.assign(f, { site: v, devise: DEVISE_SITE[v], commune: "", lieuChoisi: null, npa: "", localite: "" }); if (f.adresseAuto) f.adresse = ""; ouvrirForm(); $("#ch-commune").focus(); },
  "choisir-lieu": (v, el) => {
    const f = S.form, ancien = f.creation ? "" : String(f.lieuChoisi || "");
    Object.assign(f, { commune: v, lieuChoisi: v, npa: "", localite: "" });
    const l = npasDe(f);
    if (el.dataset.npa) Object.assign(f, { npa: el.dataset.npa, localite: el.dataset.l || "" });
    else if (l.length === 1) Object.assign(f, { npa: l[0][0], localite: l[0][1] });
    // Modifier : une adresse qui nommait l'ancien lieu prend le nouveau.
    if (f.adresseAuto || !String(f.adresse).trim() || (ancien && f.adresse.includes(ancien))) { f.adresse = adresseDe(f); f.adresseAuto = true; }
    fondre("#voile .grand-champ, #voile .f-champs > .champ:not(.c4:first-child) ~ .c2");
    S.sale = true; ouvrirForm();
  },
  "choisir-npa": (v, el) => { const f = S.form; fondre("#voile #ch-adresse"); Object.assign(f, { npa: v, localite: el.dataset.l || "" }); if (f.adresseAuto) f.adresse = adresseDe(f); S.sale = true; ouvrirForm(); },
  continuer: () => { const f = S.form; if (bloque()) return; f.sens = 1; f.etape++; f.max = Math.max(f.max, f.etape); ouvrirForm(true); },
  etape: (v) => { const f = S.form; if (+v > f.max || +v === f.etape) return; f.sens = +v > f.etape ? 1 : -1; f.etape = +v; ouvrirForm(true); },
  "retour-etape": () => { S.form.sens = -1; S.form.etape--; ouvrirForm(true); },
  // Oui ou non (le bâtiment, fenetres.js) : un second appui retire le choix ; le choix garde le focus.
  "f-oui": (v, el) => {
    const f = S.form, k = el.dataset.k;
    f[k] = f[k] === v ? "" : v; S.sale = true;
    if (f[k] === "oui") fondre(`#voile #ch-${k}M2`);
    ouvrirForm();
    // Le brouillon garde le choix (le clic redessine la fenêtre : brouillons.js ne le voit plus dans #voile).
    BROUILLON.marquer();
    $(`#voile [data-a="f-oui"][data-k="${k}"][data-v="${v}"]`)?.focus();
  },
  "f-choix": (v, el) => { S.form[el.dataset.k] = v; if (el.dataset.k === "site") S.form.devise = DEVISE_SITE[v]; S.sale = true; ouvrirForm(); },
  enregistrer: () => {
    if (bloque()) return;
    const b = bienDe(S.bien), cle = cleBrouillonAnnonce(b.slug), champs = S.form.anglais ? champsModifiesEn(b, S.form) : champsModifies(b, S.form);
    if (!Object.keys(champs).length) { BROUILLON.effacer(cle); return fermer(); }
    // La traduction a échoué mais le français passe : le serveur le dit (l'anglais gardé est à revoir).
    agir(() => API.enregistrer(b.slug, champs), (r) => { BROUILLON.effacer(cle); apres(r); fermer(); fondre(".f-tete, .texte, .specs"); rendreGarder(); toast(r.avertissement || "Enregistré. " + MIS_A_JOUR); recherchesDuBien(b.slug); });
  },
  "creer-ok": () => {
    if (bloque()) return;
    const f = S.form, garde = f, montant = f.modePrix === "demande" ? "Prix sur demande" : `${f.devise} ${milliers(+String(f.montant).replace(/\D/g, ""))}${f.transaction === "location" ? " par " + f.periode : ""}`;
    const lignes = [["Lieu", f.adresse], ["Type", `${f.type}, ${f.transaction === "vente" ? "à vendre" : "à louer"}`], ["Prix", montant],
      ["Chiffres", [f.surface && `${espaces(f.surface)} m²`, f.chambres && pluriel(+f.chambres, "chambre", "chambres")].filter(Boolean).join(", ")],
      ["Photos", f.photos.length ? pluriel(f.photos.length, "photo", "photos") : "Aucune, l’annonce passera en ligne avec sa première photo"],
      ["Visibilité", f.visibilite === "privee" ? "Privée, avec un mot de passe" : "En ligne"]].filter((x) => x[1]);
    fenetre({ titre: "Créer cette annonce ?", large: true, cls: "creation",
      corps: `${f.photos[0] ? `<div class="c4 recap-photo" style="background-image:url('${f.photos[0].src}')"></div>` : ""}<div class="c4 recap-titre">${esc(f.titre)}</div><dl class="c4 recap">${lignes.map(([k, v]) => `<dt>${k}</dt><dd>${esc(v)}</dd>`).join("")}</dl>`,
      pied: `<span class="manque" id="manque" role="status"></span><button type="button" class="btn btn-blanc" data-a="reprendre">Revenir</button><button type="button" class="btn" data-a="creer-confirme">Créer l’annonce</button>` });
    S.form = garde;
  },
  "creer-confirme": () => {
    const f = S.form, champs = champsCreation(f), photos = f.photos.filter((p) => p.fichier);
    // L'annonce d'abord : créée, elle s'ouvre tout de suite ; ses photos partent ensuite. Si elles échouent, l'annonce
    // reste là (on ne la recrée pas) et Greg les ajoute depuis sa fiche.
    // Un refus reste écrit dans la fenêtre, au-dessus de « Créer l’annonce » : un message passager se perdait derrière elle.
    const refus = (e) => { const m = $("#manque"); if (!m) throw e; m.textContent = e.message; return null; };
    agir(() => API.creer(champs).catch(refus), (r) => {
      if (!r) return;
      BROUILLON.effacer("annonce:nouvelle");
      const b = remplacerBien(r.annonce);
      if (champs.prive) b.motDePasse = champs.motDePasse;
      fermer(); S.site = b.site; S.bien = b.slug; S.photo = 0; S.vue = "fiche"; rendre(); remonter();
      // Les accès qui ont une liste de biens disent s'ils ouvrent celui-ci (acces.js), une fois les photos parties et le
      // dernier message fermé : il couvrirait les boutons de la question.
      const demander = () => {
        if (!allume("sites")) return;
        const t = $("#toast"), poser = () => questionNouveauBien(bienDe(b.slug));
        if (t.hidden) return poser();
        const o = new MutationObserver(() => { if (t.hidden) { o.disconnect(); poser(); } });
        o.observe(t, { attributes: true, attributeFilter: ["hidden"] });
      };
      if (!photos.length) { toast("Annonce créée. Elle passera en ligne avec sa première photo."); return demander(); }
      toast("Annonce créée. Envoi des photos.");
      agir(async () => {
        try {
          return await API.ajouterPhotos(b.slug, photos.map((p) => p.fichier), (n, t) => toast(`Envoi des photos, ${n} sur ${t}.`), photos.map((p) => p.legende || ""));
        } catch (e) {
          throw new Error("L’annonce est créée, mais ses photos ne sont pas parties : " + e.message + " Ajoutez-les depuis sa fiche.");
        }
      }, (r2) => { apres(r2); rendreGarder(); toast("Annonce créée. Elle sera sur le site dans quelques minutes."); }).then(demander);
    });
  },
  // Effacer un bien, pour de bon (Greg, 26.11.2026) : depuis la fiche, à côté de la visibilité, ou depuis Modifier.
  effacer: () => fenetre({ titre: "Effacer ce bien ?", sous: EFFACER, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="supprimer-ok">Effacer</button>` }),
  supprimer: () => { const garde = S.form; fenetre({ titre: "Effacer ce bien ?", sous: EFFACER, pied: `<button type="button" class="btn btn-blanc" data-a="reprendre">Annuler</button><button type="button" class="btn btn-rouge" data-a="supprimer-ok">Effacer</button>` }); S.form = garde; },
  "supprimer-ok": () => agir(() => API.supprimer(S.bien), () => { BROUILLON.effacer("annonce:" + S.bien); BROUILLON.effacer("annonce:" + S.bien + ":en"); BIENS.splice(BIENS.findIndex((b) => b.slug === S.bien), 1); fermer(); S.bien = null; S.vue = "portefeuille"; rendre(); remonter(); toast("Bien effacé."); }),
};
