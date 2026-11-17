// Les données de la gestion : les vraies annonces du site, lues par l'API.
//
// L'application attend window.MPG, dans la forme de sa maquette d'origine.
// On la reconstruit à partir de config/myproperties-objets.json, que renvoie
// /api/gestion/donnees. Ce que le site ne connaît pas — statistiques de
// visites, mandats, contacts, visites planifiées — reste vide plutôt
// qu'inventé.
//
// window.MPG_GESTION garde de quoi enregistrer : l'empreinte du fichier
// (sha), les annonces telles quelles, les choix possibles (communes, types)
// et les fonctions d'enregistrement, de création, de retrait et d'envoi des
// photos et des PDF.
(function () {
  const CATEGORIES = { villas: "Villa", attiques: "Attique", appartements: "Appartement" };

  function nombre(texte) {
    const n = parseInt(String(texte || "").replace(/[^\d]/g, ""), 10);
    return Number.isFinite(n) ? n : null;
  }

  function detail(a, cle) {
    const ligne = (a.details || []).find((d) => d[0] === cle);
    return ligne ? nombre(ligne[1]) : null;
  }

  function prix(a) {
    const devise = /^(EUR|AED)/.exec(a.prix)?.[1] || "CHF";
    const montant = /\d/.test(a.prix) ? nombre(a.prix) : null;
    return { devise, montant };
  }

  // Le pays d'un bien, pour classer le portefeuille par pays (Julien,
  // 13.11.2026). Par sa commune ; toute autre commune est suisse.
  const PAYS = { marbella: "Espagne", dubai: "Émirats arabes unis", chamonix: "France" };
  const paysDe = (a) => PAYS[a.localite_slug] || "Suisse";

  /** L'accroche, puis les blocs de la description : paragraphes, intertitres, listes (« - » par élément). */
  function presentation(a) {
    const blocs = (Array.isArray(a.description) ? a.description : []).map((b) =>
      typeof b === "string" ? b
        : Array.isArray(b) && b[0] === "titre" ? String(b[1] || "")
        : Array.isArray(b) && b[0] === "liste" && Array.isArray(b[1]) ? b[1].map((i) => "- " + i).join("\n")
        : "");
    return [a.accroche, ...blocs].map((t) => String(t || "").trim()).filter(Boolean).join("\n\n");
  }

  function bien(a) {
    const p = prix(a);
    const location = a.transaction === "location";
    return {
      id: a.slug,
      slug: a.slug,
      commune: a.localite,
      pays: paysDe(a),
      adresse: a.adresse,
      titre: a.titre,
      // La présentation de la fiche : l'accroche, puis la description entière (Greg, 17.11.2026 : elle ne montrait que
      // l'accroche, trois lignes).
      desc: presentation(a),
      type: a.categorie,
      cat: CATEGORIES[a.categorie_slug] || a.categorie,
      sale: location ? "L" : "V",
      prix: location ? null : p.montant,
      loyer: location ? p.montant : null,
      devise: p.devise,
      prixInterne: null,
      surf: detail(a, "Surface habitable"),
      terr: detail(a, "Surface du terrain"),
      pieces: detail(a, "Pièces"),
      ch: detail(a, "Chambres"),
      sdb: detail(a, "Salles de bains"),
      ref: a.reference || "",
      agent: a.courtier,
      photos: (a.photos || []).map((ph) => ph[0]),
      // Masquée : hors du site, gardée dans la gestion.
      masquee: !!a.masquee,
      stage: a.masquee ? "Masquée" : "En commercialisation",
      depuis: null,
      mandat: null,
      offmarket: !!a.prive,
      // Le site ne mesure ni vues ni demandes : null masque ces compteurs.
      vues: null,
      demandes: null,
      visites: null,
      favoris: null,
      pub: { site: !a.prive, homegate: false, immoscout: false, newhome: false },
      prixHist: [],
    };
  }

  function courtier(c) {
    return {
      id: c.slug,
      nom: c.nom,
      court: c.nom.split(" ")[0],
      photo: "images/" + c.avatar,
      email: c.email || "",
      tel: c.telephone || "",
      zones: String(c.carte || "").split(".")[0],
    };
  }

  // La description en texte simple, pour le formulaire : un bloc par
  // paragraphe, séparés par une ligne vide ; « ## » ouvre un intertitre,
  // « - » un élément de liste. Les deux fonctions sont réciproques.
  function versTexte(description) {
    return (description || [])
      .map((b) =>
        typeof b === "string" ? b
          : b[0] === "titre" ? "## " + b[1]
          : b[1].map((i) => "- " + i).join("\n"))
      .join("\n\n");
  }

  function depuisTexte(texte) {
    return String(texte || "")
      .split(/\n\s*\n/)
      .map((bloc) => bloc.trim())
      .filter(Boolean)
      .map((bloc) => {
        const lignes = bloc.split("\n").map((l) => l.trim()).filter(Boolean);
        if (lignes.length === 1 && /^##\s*/.test(lignes[0])) return ["titre", lignes[0].replace(/^##\s*/, "")];
        if (lignes.every((l) => /^-\s*/.test(l))) return ["liste", lignes.map((l) => l.replace(/^-\s*/, ""))];
        return lignes.join(" ");
      });
  }

  /** « p,t,l3 » : la forme d'une description, pour comparer les deux langues. */
  function forme(description) {
    return description.map((b) => (typeof b === "string" ? "p" : b[0] === "titre" ? "t" : "l" + b[1].length)).join(",");
  }

  async function enregistrer(slug, champs) {
    const g = window.MPG_GESTION;
    const r = await fetch("/api/gestion/annonces/" + encodeURIComponent(slug), {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: JSON.stringify({ sha: g.sha, champs }),
    });
    const corps = await r.json().catch(() => ({}));
    if (r.status === 401) {
      location.href = "/gestion/connexion";
      throw new Error("Session expirée.");
    }
    if (!r.ok) throw new Error(corps.erreur || "L'enregistrement a échoué.");
    g.sha = corps.sha;
    g.annonces[slug] = corps.annonce;
    return { annonce: corps.annonce, bien: bien(corps.annonce) };
  }

  // Les autres actions : créer, retirer, ajouter photos et PDF. Même
  // circuit que l'enregistrement : un commit de la donnée, puis le site se
  // régénère. Les fichiers partent dans R2, côté serveur.
  async function appeler(methode, chemin, corps, type) {
    const r = await fetch("/api/gestion" + chemin, {
      method: methode,
      headers: type ? { "Content-Type": type } : corps instanceof FormData || corps == null ? {} : { "Content-Type": "application/json" },
      credentials: "same-origin",
      body: corps == null || corps instanceof FormData || type ? corps : JSON.stringify(corps),
    });
    const reponse = await r.json().catch(() => ({}));
    if (r.status === 401) {
      location.href = "/gestion/connexion";
      throw new Error("Session expirée.");
    }
    if (!r.ok) throw new Error(reponse.erreur || "L'enregistrement a échoué.");
    if (reponse.sha) window.MPG_GESTION.sha = reponse.sha;
    if (reponse.annonce) window.MPG_GESTION.annonces[reponse.annonce.slug] = reponse.annonce;
    return reponse;
  }

  async function creer(champs) {
    const r = await appeler("POST", "/annonces", { champs });
    return { annonce: r.annonce, bien: bien(r.annonce) };
  }

  /** Masque l'annonce du site, ou l'affiche de nouveau. */
  async function masquer(slug, masquee) {
    const r = await appeler("PUT", "/annonces/" + encodeURIComponent(slug) + "/visibilite", { masquee });
    return { annonce: r.annonce, bien: bien(r.annonce) };
  }

  async function supprimer(slug) {
    await appeler("DELETE", "/annonces/" + encodeURIComponent(slug));
    delete window.MPG_GESTION.annonces[slug];
  }

  /** Les photos par lots de dix : un commit par lot. Chacune peut porter sa légende. */
  async function ajouterPhotos(slug, fichiers, progres, legendes) {
    let r;
    for (let i = 0; i < fichiers.length; i += 10) {
      const lot = new FormData();
      fichiers.slice(i, i + 10).forEach((f, j) => {
        lot.append("fichier", f, f.name);
        lot.append("legende", String((legendes || [])[i + j] || "").trim());
      });
      r = await appeler("POST", "/annonces/" + encodeURIComponent(slug) + "/photos", lot);
      if (progres) progres(Math.min(i + 10, fichiers.length), fichiers.length);
    }
    return { annonce: r.annonce, bien: bien(r.annonce) };
  }

  async function ajouterDocument(slug, fichier, titre, titreEn) {
    const q = new URLSearchParams({ titre, titre_en: titreEn, nom: fichier.name || "document.pdf" });
    const r = await appeler("POST", "/annonces/" + encodeURIComponent(slug) + "/documents?" + q, fichier, "application/pdf");
    return { annonce: r.annonce, bien: bien(r.annonce) };
  }

  /** Une vidéo, envoyée telle quelle (100 Mo au plus) : elle part en flux dans R2. */
  async function ajouterVideo(slug, fichier, titre, titreEn) {
    const q = new URLSearchParams({ titre, titre_en: titreEn });
    const r = await appeler("PUT", "/annonces/" + encodeURIComponent(slug) + "/videos?" + q, fichier, fichier.type || "video/mp4");
    return { annonce: r.annonce, bien: bien(r.annonce) };
  }

  /** Retire la vidéo n (1 = la première). */
  async function retirerVideo(slug, numero) {
    const r = await appeler("DELETE", "/annonces/" + encodeURIComponent(slug) + "/videos", { numero });
    return { annonce: r.annonce, bien: bien(r.annonce) };
  }

  // Les mots de passe : celui du site (admin) et ceux des biens privés.
  // Rangés chiffrés côté serveur (gestion/acces.mjs), effet immédiat ; seul
  // le passage d'un bien en privé ou en public refait le site.
  async function acces() {
    return appeler("GET", "/acces");
  }

  async function motDePasseSite(motDePasse) {
    return appeler("PUT", "/acces/site", { motDePasse });
  }

  // La porte de fspdubai.com ou de fspmarbella.com (Greg, 14.11.2026), et de Genève (« geneve », 16.11.2026) : fermé sous mot de passe ou ouvert.
  async function porteSite(site, actif, motDePasse) {
    return appeler("PUT", "/acces/porte/" + encodeURIComponent(site), { actif, motDePasse: motDePasse || "" });
  }

  // Le cadenas des cartes des trois sites (Greg, 15.11.2026, gestion/cadenas.mjs).
  async function motDePasseCadenas(motDePasse) {
    return appeler("PUT", "/acces/cadenas", { motDePasse });
  }

  async function accesBien(slug, prive, motDePasse) {
    const r = await appeler("PUT", "/annonces/" + encodeURIComponent(slug) + "/acces", { prive, motDePasse: motDePasse || "" });
    return { annonce: r.annonce, bien: bien(r.annonce), redeploiement: r.redeploiement };
  }

  // Les recherches des clients, le propriétaire et le partage des biens (Greg,
  // 15.11.2026) : privés, rangés chiffrés côté serveur (gestion/clients.mjs).
  async function clients() {
    return appeler("GET", "/clients");
  }

  async function enregistrerRecherche(id, recherche) {
    return (await appeler(id ? "PUT" : "POST", "/clients/recherches" + (id ? "/" + encodeURIComponent(id) : ""), recherche)).recherche;
  }

  // Le journal des conversations d'Alix (Greg, 16.11.2026), lu sur le socle MEGGA par le serveur (gestion/alix.mjs).
  async function journalAlix(jours) {
    return appeler("GET", "/alix/journal?jours=" + encodeURIComponent(jours || 1));
  }

  async function supprimerRecherche(id) {
    return appeler("DELETE", "/clients/recherches/" + encodeURIComponent(id));
  }

  async function enregistrerPrive(slug, champs) {
    return appeler("PUT", "/annonces/" + encodeURIComponent(slug) + "/prive", champs);
  }

  // Un mot de passe simple, facile à dicter (Julien, 14.11.2026) : un mot sans accent et quatre chiffres,
  // comme « Saphir-4821 ». Les mêmes mots qu'Alix (alix/src/acces.js).
  const MOTS = ["Leman", "Cedre", "Rive", "Jura", "Saleve", "Bise", "Voile", "Phare", "Iris", "Ambre", "Opale", "Saphir", "Topaze", "Azur", "Nacre", "Perle",
    "Chene", "Erable", "Tilleul", "Olivier", "Lavande", "Glycine", "Riviera", "Lavaux", "Coteau", "Verger", "Jardin", "Terrasse", "Horizon", "Aurore", "Zenith", "Boreal"];
  function genererMotDePasse() {
    const v = crypto.getRandomValues(new Uint32Array(2));
    return MOTS[v[0] % MOTS.length] + "-" + String(v[1] % 10000).padStart(4, "0");
  }

  /** Copier, dans le geste même du clic : l'ancienne commande d'abord, qui
   *  marche partout sans permission ; le presse-papiers moderne sinon.
   *  (Attendre le refus du second pour tenter la première arrive trop tard :
   *  le navigateur ne tient plus le clic pour un geste de l'utilisateur.) */
  function copierTexte(texte) {
    const actif = document.activeElement;
    const zone = document.createElement("textarea");
    zone.value = texte;
    zone.setAttribute("readonly", "");
    zone.style.cssText = "position:fixed;top:0;left:0;opacity:0";
    document.body.appendChild(zone);
    zone.select();
    let ok = false;
    try {
      ok = document.execCommand("copy");
    } catch (e) {
      ok = false;
    }
    zone.remove();
    if (actif && actif.focus) actif.focus();
    if (ok) return Promise.resolve(texte);
    return navigator.clipboard.writeText(texte).then(() => texte);
  }

  /** Le lien et le mot de passe, prêts à coller dans un message. */
  function copierAcces(chemin, motDePasse) {
    return copierTexte((/^https:/.test(chemin) ? chemin : location.origin + chemin) + "\nMot de passe : " + motDePasse);
  }

  fetch("/api/gestion/donnees", { credentials: "same-origin" })
    .then((r) => {
      if (r.status === 401) {
        location.href = "/gestion/connexion";
        throw new Error("Session expirée.");
      }
      if (!r.ok) throw new Error("Données indisponibles (" + r.status + ").");
      return r.json();
    })
    .then((d) => {
      const annonces = {};
      d.annonces.forEach((a) => (annonces[a.slug] = a));
      // La saisie d'une commune : celles du site d'abord, puis toutes celles de Suisse (Grégory, 14.11.2026).
      const plat = (t) => String(t || "").replace(/œ/g, "oe").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
      const noms = [];
      const vus = new Set();
      [...(d.choix.communes || []).filter((c) => !["marbella", "dubai"].includes(c.slug)).map((c) => c.nom), ...(d.communesSuisses || [])]
        .forEach((n) => { if (!vus.has(plat(n))) { vus.add(plat(n)); noms.push(n); } });
      const liste = document.createElement("datalist");
      liste.id = "fsp-communes";
      noms.forEach((n) => { const o = document.createElement("option"); o.value = n; liste.append(o); });
      document.body.append(liste);
      const communeConnue = (t) => vus.has(plat(t)) || vus.has(plat(String(t || "").replace(/\s*\(?[A-Z]{2}\)?$/, "")));
      window.MPG_GESTION = {
        sha: d.sha, moi: d.moi, choix: d.choix, annonces, communeConnue,
        enregistrer, creer, supprimer, masquer, ajouterPhotos, ajouterDocument, ajouterVideo, retirerVideo, versTexte, depuisTexte, forme,
        acces, motDePasseSite, porteSite, motDePasseCadenas, accesBien, genererMotDePasse, copierAcces, copierTexte,
        clients, enregistrerRecherche, supprimerRecherche, enregistrerPrive, journalAlix,
      };
      window.MPG = {
        today: new Date().toISOString().slice(0, 10),
        courtiers: d.courtiers.map(courtier),
        biens: d.annonces.map(bien),
        dossiers: [],
        contacts: [],
        visites: [],
        envois: [],
        partenaires: [],
        cocourt: [],
        acces: [],
        events: [],
        ventes: [],
      };
    })
    .catch((e) => {
      const p = document.createElement("p");
      p.style.cssText = "margin:24px;font:15px system-ui;color:#fff";
      p.textContent = e.message;
      document.body.prepend(p);
    });

  // Fermée après 5 minutes sans activité (Greg, 15.11.2026). Le serveur ferme
  // la session au même terme (gestion/serveur.mjs) ; tant que la page sert
  // (clavier, souris, toucher, défilement), elle le lui dit au plus toutes les
  // 20 secondes, par /gestion/session, qui la prolonge. Au bout de 5 minutes
  // sans rien, retour à l'écran de connexion.
  const INACTIVITE = 5 * 60 * 1000;
  let derniere = Date.now();
  let signalee = Date.now();
  const fermer = () => { location.href = "/gestion/deconnexion"; };
  const activite = () => {
    const t = Date.now();
    if (t - derniere >= INACTIVITE) return fermer();
    derniere = t;
    if (t - signalee < 20 * 1000) return;
    signalee = t;
    fetch("/gestion/session", { credentials: "same-origin" })
      .then((r) => r.json())
      .then((s) => { if (!s.connecte) fermer(); })
      .catch(() => {});
  };
  ["pointerdown", "pointermove", "keydown", "wheel", "touchstart", "scroll"].forEach((e) =>
    window.addEventListener(e, activite, { passive: true, capture: true }));
  setInterval(() => { if (Date.now() - derniere >= INACTIVITE) fermer(); }, 5 * 1000);
})();
