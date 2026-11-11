// Les données de la gestion : les vraies annonces du site, lues par l'API.
//
// L'application attend window.MPG, dans la forme de sa maquette d'origine.
// On la reconstruit à partir de config/myproperties-objets.json, que renvoie
// /api/gestion/donnees. Ce que le site ne connaît pas — statistiques de
// visites, mandats, contacts, visites planifiées — reste vide plutôt
// qu'inventé.
//
// window.MPG_GESTION garde de quoi enregistrer : l'empreinte du fichier
// (sha), les annonces telles quelles, et la fonction d'enregistrement.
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

  function bien(a) {
    const p = prix(a);
    const location = a.transaction === "location";
    return {
      id: a.slug,
      slug: a.slug,
      commune: a.localite,
      adresse: a.adresse,
      titre: a.titre,
      desc: a.accroche,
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
      stage: "En commercialisation",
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
      window.MPG_GESTION = { sha: d.sha, moi: d.moi, annonces, enregistrer, versTexte, depuisTexte, forme };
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
})();
