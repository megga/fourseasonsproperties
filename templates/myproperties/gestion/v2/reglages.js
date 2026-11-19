// Les gestes des recherches, des réglages des sites, de l'activité et des paramètres d'Alix.
Object.assign(A, {
  deplier: (v) => { S.ouverte = S.ouverte === v ? null : v; rendreGarder(); anim(".rech-corps > *", { opacity: [0, 1], y: [-10, 0] }, { ...DOUX, delay: echelonne(0.04) }); },
  "recherche-form": (v) => {
    const r = RECHERCHES.find((x) => x.id === v) || { id: "", nom: "", transaction: "vente", lieux: [], type: "", min: null, max: null, devise: DEVISE_SITE[S.site] || "CHF", periode: "", chambres: null };
    S.rech = { trans: r.transaction, devise: r.devise };
    const choix = (k, val, opts) => `<div class="choix-groupe">${opts.map(([o, l]) => `<button type="button" data-a="r-choix" data-k="${k}" data-v="${o}" aria-pressed="${val === o}">${l}</button>`).join("")}</div>`;
    fenetre({ titre: r.id ? "Modifier la recherche" : "Nouvelle recherche", large: true,
      corps: `${champP("r-nom", "Client", r.nom, "c2")}<div class="champ c2"><span class="lab">Transaction</span>${choix("trans", r.transaction, [["vente", "Achat"], ["location", "Location"]])}</div>
        ${champP("r-lieux", "Communes ou quartiers", r.lieux.join(", "), "c2", "Cologny, Vandœuvres")}
        <div class="champ c2"><label for="r-type">Type</label><select class="saisie" id="r-type">${options(r.type, [["", "Tous les types"], ["maison", "Maison"], ["appartement", "Appartement"], ["immeuble", "Immeuble"], ["terrain", "Terrain"], ["bureau", "Bureau"]])}</select></div>
        ${champP("r-min", "Budget minimum", r.min ? espaces(r.min) : "", "c1")}${champP("r-max", "Budget maximum", r.max ? espaces(r.max) : "", "c1")}
        <div class="champ c2"><span class="lab">Devise</span>${choix("devise", r.devise, [["CHF", "CHF"], ["EUR", "EUR"], ["AED", "AED"]])}</div>
        ${champP("r-ch", "Chambres au moins", r.chambres ?? "", "c1")}`,
      pied: `${btnAnnuler}<button type="button" class="btn" data-a="recherche-ok" data-v="${r.id}">Enregistrer</button>` });
  },
  "r-choix": (v, el) => { S.rech[el.dataset.k] = v; el.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.v === v)); },
  "recherche-ok": (v) => {
    const val = (id) => $("#" + id).value.trim(), n = (id) => +val(id).replace(/\D/g, "") || null;
    if (!val("r-nom")) return toast("Indiquez le nom du client.");
    const avant = RECHERCHES.find((x) => x.id === v);
    const corps = { client: { nom: val("r-nom") }, criteres: { transaction: S.rech.trans, communes: val("r-lieux").split(/,| ou /).map((s) => s.trim()).filter(Boolean),
      types: val("r-type") ? [val("r-type")] : [], budgetMin: n("r-min"), budgetMax: n("r-max"), devise: S.rech.devise,
      periode: S.rech.trans === "location" ? (avant?.periode || (S.rech.devise === "AED" ? "an" : "mois")) : null, chambres: n("r-ch") } };
    agir(() => API.enregistrerRecherche(v, corps), (brut) => {
      const r = rechercheDepuis(brut), i = RECHERCHES.findIndex((x) => x.id === r.id);
      if (i >= 0) RECHERCHES[i] = r; else RECHERCHES.unshift(r);
      S.ouverte = r.id; fermer(); fondre(".rech-item"); rendreGarder(); toast("Recherche enregistrée.");
    });
  },
  "recherche-suppr": (v) => fenetre({ titre: "Supprimer la recherche ?", pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="recherche-suppr-ok" data-v="${v}">Supprimer</button>` }),
  "recherche-suppr-ok": (v) => agir(() => API.supprimerRecherche(v), () => { RECHERCHES.splice(RECHERCHES.findIndex((x) => x.id === v), 1); fermer(); fondre(".rech-item"); rendreGarder(); toast("Recherche supprimée."); }),

  alix: (v) => { S.alix = v; rendre(); },
  "journal-deplier": (v) => { JOURNAL.ouvert = JOURNAL.ouvert === v ? null : v; rendreGarder(); anim(".rech-corps > *", { opacity: [0, 1], y: [-10, 0] }, { ...DOUX, delay: echelonne(0.04) }); },

  // Qui peut voir chaque site et le cadenas des annonces : enregistrés tout de suite (gestion/acces.mjs).
  porte: (v, el) => {
    const s = el.dataset.k, r = REGLAGES.sites[s], ouvert = v === "ouvert";
    if (r.ouvert === ouvert) return;
    const mdp = ouvert ? "" : r.mdp || genererMdp();
    agir(() => API.porteSite(s, !ouvert, mdp), () => {
      Object.assign(r, { ouvert, mdp: ouvert ? r.mdp : mdp }); fenetreReglages();
      toast(ouvert ? `Le site ${NOM_SITE[s]} est visible par tout le monde.` : `Le site ${NOM_SITE[s]} demande maintenant un mot de passe.`);
    });
  },
  generer: (v) => enregistrerMdp(v, genererMdp()),
  "copier-mdp": (v) => copier(v === "cadenas" ? REGLAGES.cadenas : REGLAGES.sites[v].mdp, "Mot de passe copié."),

  "partie-form": (v) => { S.form.partie = v; fondre("#voile .f-champs"); ouvrirForm(true); },
  format: (v) => {
    const ed = $("#ch-description"); if (!ed) return;
    if (!ed.contains(document.getSelection().anchorNode)) ed.focus();
    document.execCommand(v === "ul" ? "insertUnorderedList" : "formatBlock", false, v === "ul" ? null : v.toUpperCase());
    S.form.blocs = lireDescription(ed); S.sale = true; etatForm();
  },

  // Les paramètres d'Alix : la page est là, l'enregistrement chez Alix vient avec le lot 8.
  partie: (v) => { S.partie = +v; fondre(".parametres section"); rendre(); },
  param: (v, el) => { PARAM[el.dataset.k] = v; el.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.v === v)); toast(PAS_ENCORE); },
  "liste-retirer": (v, el) => {
    const k = el.dataset.k, x = LISTES[k][+v], nom = typeof x === "string" ? x : x.nom + (x.tel ? ", " + x.tel : "");
    const titre = { gestionnaires: "Retirer cette personne ?", bloques: "Débloquer ce numéro ?", souvenirs: "Effacer ce souvenir ?", rappels: "Annuler ce rappel ?", partenaires: "Retirer ce partenaire ?" }[k];
    fenetre({ titre, sous: nom, pied: `${btnAnnuler}<button type="button" class="btn${k === "bloques" ? "" : " btn-rouge"}" data-a="liste-retirer-ok" data-k="${k}" data-v="${v}">${LISTE_INFO[k][0]}</button>` });
  },
  "liste-retirer-ok": (v, el) => { LISTES[el.dataset.k].splice(+v, 1); fermer(); fondre(".liste-param"); rendreGarder(); toast(PAS_ENCORE); },
  "liste-ajouter": (v, el) => {
    const k = el.dataset.k;
    if (k === "partenaires") return fenetre({ titre: "Ajouter un partenaire",
      corps: `${champP("np-nom", "Nom", "", "c2")}${champP("np-agence", "Agence", "", "c2", "Facultatif")}${champTel("np-tel")}
        <div class="champ c4"><label for="np-acces">Accès</label><select class="saisie" id="np-acces">${options("sans", [["tous", "Tous les biens"], ["sans", "Sans les biens hors marché"], ["bloque", "Bloqué"]])}</select></div>`,
      pied: `<span class="manque" id="manque" role="status"></span>${btnAnnuler}<button type="button" class="btn" data-a="partenaire-ok">Ajouter</button>` });
    if (k === "gestionnaires") return fenetre({ titre: "Ajouter une personne",
      corps: `${champP("ng-nom", "Prénom", "", "c4")}${champTel("ng-tel")}`,
      pied: `<span class="manque" id="manque" role="status"></span>${btnAnnuler}<button type="button" class="btn" data-a="gestionnaire-ok">Ajouter</button>` });
    fenetre({ titre: LISTE_INFO[k][1], corps: `<div class="champ c4"><label for="nouvel-element">${LISTE_INFO[k][2]}</label><input class="saisie" id="nouvel-element"></div>`, pied: `${btnAnnuler}<button type="button" class="btn" data-a="liste-ajouter-ok" data-k="${k}">Ajouter</button>` });
  },
  "liste-ajouter-ok": (v, el) => { const k = el.dataset.k, t = $("#nouvel-element").value.trim(); if (!t) return toast("Rien à ajouter."); fondre(".liste-param .element:last-of-type"); LISTES[k].push(t); fermer(); rendreGarder(); toast(PAS_ENCORE); },
  "partenaire-ok": () => {
    const val = (id) => $("#" + id).value.trim(), tel = telDe("np-tel");
    const m = [!val("np-nom") && "le nom", !tel && "le numéro de téléphone"].filter(Boolean);
    if (m.length) return ($("#manque").textContent = "Il manque " + m.join(" et ") + ".");
    fondre(".liste-param .element:last-of-type"); LISTES.partenaires.push({ nom: val("np-nom"), agence: val("np-agence"), tel, acces: $("#np-acces").value }); fermer(); rendreGarder(); toast(PAS_ENCORE);
  },
  "gestionnaire-ok": () => {
    const val = (id) => $("#" + id).value.trim(), tel = telDe("ng-tel");
    const m = [!val("ng-nom") && "le prénom", !tel && "le numéro de téléphone"].filter(Boolean);
    if (m.length) return ($("#manque").textContent = "Il manque " + m.join(" et ") + ".");
    fondre(".liste-param .element:last-of-type"); LISTES.gestionnaires.push({ nom: val("ng-nom"), tel }); fermer(); rendreGarder(); toast(PAS_ENCORE);
  },
});

// Un mot de passe de site ou du cadenas, généré ou saisi : enregistré tout de suite.
function enregistrerMdp(v, m) {
  if (String(m).trim().length < 6) return toast("Six caractères au moins pour le mot de passe.");
  const travail = v === "cadenas" ? () => API.motDePasseCadenas(m) : () => API.porteSite(v, true, m);
  agir(travail, () => {
    if (v === "cadenas") REGLAGES.cadenas = m; else Object.assign(REGLAGES.sites[v], { ouvert: false, mdp: m });
    fenetreReglages(); toast("Nouveau mot de passe enregistré. Les anciens accès sont fermés.");
  });
}
