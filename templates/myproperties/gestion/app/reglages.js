// Les gestes des recherches, des réglages des sites, de l'activité et des paramètres d'Alix.
// Les deux budgets de la rénovation ne se montrent que si le client est prêt à rénover.
const renovation = () => document.querySelectorAll(".r-reno").forEach((x) => { x.hidden = S.rech.reno !== true; });
Object.assign(A, {
  deplier: (v) => { S.ouverte = S.ouverte === v ? null : v; rendreGarder(); anim(".rech-corps > *", { opacity: [0, 1], y: [-10, 0] }, { ...DOUX, delay: echelonne(0.04) }); },
  // La fiche d'une recherche, avec les colonnes de Greg (vocal du 22.11.2026) : le client, le bien, le budget, les
  // critères et le suivi. Les choix se font d'un appui ; un second appui sur le choix pressé le retire.
  "recherche-form": (v) => {
    const r = (RECHERCHES.find((x) => x.id === v) || {}).brut || { client: {}, criteres: { transaction: "vente", devise: DEVISE_SITE[S.site] || "CHF" }, suivi: { statut: "active" } };
    const cl = r.client || {}, c = r.criteres || {}, sv = r.suivi || {};
    S.rech = { trans: c.transaction || "vente", devise: c.devise || "CHF", direct: cl.direct ?? null, reno: c.renovation ?? null, delai: c.delai || null,
      fin: c.financement || null, off: c.offMarket ?? null, statut: sv.statut || "active", types: [...(c.types || [])] };
    const choix = (k, val, opts, multi = false) => `<div class="choix-groupe">${opts.map(([o, l]) => `<button type="button" data-a="${multi ? "r-multi" : "r-choix"}" data-k="${k}" data-v="${o}" aria-pressed="${multi ? val.includes(o) : val === o}">${l}</button>`).join("")}</div>`;
    const groupe = (lab, k, val, opts, cls = "c2", multi = false) => `<div class="champ ${cls}"><span class="lab">${lab}</span>${choix(k, val, opts, multi)}</div>`;
    const nb = (x) => (x ? espaces(x) : ""), oui = [["oui", "Oui"], ["non", "Non"]], on = (b) => (b === true ? "oui" : b === false ? "non" : "");
    const titre = (t) => `<div class="c4 intertitre r-inter">${t}</div>`;
    const date = (id, label, val) => `<div class="champ c1"><label for="${id}">${label}</label><input class="saisie" type="date" id="${id}" value="${esc(val || "")}"></div>`;
    fenetre({ titre: v ? "Modifier la recherche" : "Nouvelle recherche", large: true,
      corps: `${titre("Le client")}${champP("r-prenom", "Prénom", cl.prenom || "", "c1")}${champP("r-nom", "Nom", cl.nom || "", "c1")}
        ${champP("r-tel", "Téléphone", cl.telephone || "", "c1")}${champP("r-email", "E-mail", cl.email || "", "c1")}
        ${groupe("Contact direct", "direct", on(S.rech.direct), oui)}${champP("r-apporteur", "Sinon, qui l’a envoyé", cl.apporteur || "", "c2")}
        ${titre("Le bien")}${groupe("Transaction", "trans", S.rech.trans, [["vente", "Achat"], ["location", "Location"]])}
        ${groupe("Off-market", "off", on(S.rech.off), oui)}
        ${groupe("Type de bien", "types", S.rech.types, [["appartement", "Appartement"], ["villa", "Villa"], ["chalet", "Chalet"], ["terrain", "Terrain"], ["hotel", "Hôtel"], ["immeuble", "Immeuble"]], "c4", true)}
        ${champP("r-communes", "Communes", (c.communes || []).join(", "), "c2", "Cologny, Vandœuvres")}${champP("r-quartiers", "Quartiers", (c.quartiers || []).join(", "), "c2", "Champel, Florissant")}
        ${champP("r-surface", "Surface habitable minimum (m²)", nb(c.surface), "c1")}${champP("r-terrain", "Surface de la parcelle (m²)", nb(c.terrain), "c1")}
        ${champP("r-ch", "Chambres", c.chambres ?? "", "c1")}${champP("r-sdb", "Salles de bains", c.sdb ?? "", "c1")}
        ${champP("r-parking", "Places de parking", c.parking ?? "", "c1")}${champP("r-garage", "Places de garage", c.garage ?? "", "c1")}
        ${titre("Le budget")}${champP("r-ideal", "Budget idéal", nb(c.budgetIdeal), "c1")}${champP("r-max", "Budget maximum", nb(c.budgetMax), "c1")}
        ${groupe("Devise", "devise", S.rech.devise, [["CHF", "CHF"], ["EUR", "EUR"], ["AED", "AED"]])}
        ${groupe("Prêt à rénover", "reno", on(S.rech.reno), oui)}
        ${champP("r-hors", "Budget hors rénovation", nb(c.budgetHorsRenovation), "c1 r-reno")}${champP("r-travaux", "Budget de rénovation", nb(c.budgetRenovation), "c1 r-reno")}
        ${groupe("Délai d’acquisition", "delai", S.rech.delai, [["immediat", "Immédiat"], ["3-mois", "3 mois"], ["6-mois", "6 mois"], ["flexible", "Flexible"]])}
        ${groupe("Financement", "fin", S.rech.fin, [["confirme", "Confirmé"], ["a-confirmer", "À confirmer"]])}
        ${titre("Les critères")}${champP("r-indisp", "Indispensables", (c.indispensables || []).join(", "), "c2", "Vue lac, piscine, jardin, ascenseur")}
        ${champP("r-redhib", "Rédhibitoires", (c.redhibitoires || []).join(", "), "c2", "Maison mitoyenne, route proche")}
        ${titre("Le suivi")}${groupe("Statut", "statut", S.rech.statut, [["active", "Active"], ["en-attente", "En attente"], ["suspendue", "Suspendue"], ["conclue", "Conclue"]], "c4")}
        ${date("r-contact", "Dernier contact", sv.dernierContact)}${date("r-relance", "Relance", sv.relance)}
        <div class="champ c4"><label for="r-notes">Notes</label><textarea class="saisie" id="r-notes" rows="2">${esc(r.notes || "")}</textarea></div>`,
      pied: `${btnAnnuler}<button type="button" class="btn" data-a="recherche-ok" data-v="${v || ""}">Enregistrer</button>` });
    renovation();
  },
  "r-choix": (v, el) => {
    const k = el.dataset.k, libre = ["direct", "reno", "delai", "fin", "off"].includes(k), pris = libre && S.rech[k] === (v === "oui" ? true : v === "non" ? false : v);
    S.rech[k] = pris ? null : v === "oui" ? true : v === "non" ? false : v;
    el.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", !pris && x.dataset.v === v));
    if (k === "reno") renovation();
  },
  "r-multi": (v, el) => {
    const l = S.rech[el.dataset.k], i = l.indexOf(v);
    if (i >= 0) l.splice(i, 1); else l.push(v);
    el.setAttribute("aria-pressed", i < 0);
  },
  "recherche-ok": (v) => {
    const val = (id) => $("#" + id).value.trim(), n = (id) => +val(id).replace(/\D/g, "") || null, liste = (id) => val(id).split(",").map((s) => s.trim()).filter(Boolean);
    if (!val("r-nom")) return toast("Indiquez le nom du client.");
    const avant = RECHERCHES.find((x) => x.id === v), reno = S.rech.reno;
    const corps = {
      client: { prenom: val("r-prenom"), nom: val("r-nom"), telephone: val("r-tel"), email: val("r-email"), direct: S.rech.direct, apporteur: S.rech.direct === true ? "" : val("r-apporteur") },
      criteres: { transaction: S.rech.trans, offMarket: S.rech.off, types: S.rech.types, communes: liste("r-communes"), quartiers: liste("r-quartiers"),
        surface: n("r-surface"), terrain: n("r-terrain"), chambres: n("r-ch"), sdb: n("r-sdb"), parking: n("r-parking"), garage: n("r-garage"),
        budgetIdeal: n("r-ideal"), budgetMax: n("r-max"), devise: S.rech.devise, renovation: reno,
        budgetHorsRenovation: reno ? n("r-hors") : null, budgetRenovation: reno ? n("r-travaux") : null,
        delai: S.rech.delai, financement: S.rech.fin, indispensables: liste("r-indisp"), redhibitoires: liste("r-redhib"),
        periode: S.rech.trans === "location" ? (avant?.periode || (S.rech.devise === "AED" ? "an" : "mois")) : null },
      suivi: { statut: S.rech.statut, dernierContact: val("r-contact") || null, relance: val("r-relance") || null },
      notes: val("r-notes"),
    };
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
  param: (v, el) => { el.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.v === v)); enregistrerParametre(el.dataset.k, v); },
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
