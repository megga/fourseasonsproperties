// Les gestes des recherches, des réglages des sites, de l'activité et des paramètres d'Alix.
// Les deux budgets de la rénovation ne se montrent que si le client est prêt à rénover.
// Ce qui se montre : les champs de « Plus de critères » s'ils sont ouverts, les budgets de rénovation si le client est prêt à rénover,
// la date limite si le délai est flexible.
const renovation = () => document.querySelectorAll(".r-plus").forEach((x) => {
  x.hidden = !S.rech.plus || (x.classList.contains("r-reno") && S.rech.reno !== true) || (x.classList.contains("r-flex") && S.rech.delai !== "flexible");
});
// Les chambres d'une recherche : un minimum, et un maximum s'il y en a un (Greg, 21.12.2026 : « 5/6 »). « 5 », « 5/6 »,
// « 5-6 », « 5 à 6 » ou « 5 ou 6 » ; rien, aucun critère ; null, une saisie illisible.
function chambresDe(t) {
  const x = String(t || "").trim().toLowerCase();
  if (!x) return { min: null, max: null };
  const m = /^(\d{1,2})(?:\s*(?:\/|-|–|à|a|ou)\s*(\d{1,2}))?$/.exec(x);
  if (!m) return null;
  const a = +m[1], b = m[2] == null ? null : +m[2];
  return b == null || a === b ? { min: a || null, max: null } : { min: Math.min(a, b) || null, max: Math.max(a, b) };
}
const chambresTexte = (c) => (c.chambres && c.chambresMax ? `${c.chambres} à ${c.chambresMax}` : c.chambresMax ? `0 à ${c.chambresMax}` : String(c.chambres ?? ""));
// Les saisies qui proposent (fenetres.js, PROPOSE).
Object.assign(A, {
  "propose-choisir": (id, el) => ajouterPropose(id, el.dataset.n, el.dataset.k),
  "propose-retirer": (id, el) => {
    const conf = PROPOSE[id], l = S.rech[conf.multi], k = l.indexOf(el.dataset.n);
    if (k >= 0) l.splice(k, 1);
    dessinerPuces(id); BROUILLON.marquer();
    document.getElementById(id)?.focus();
  },
  "propose-focus": (id, el, e) => { if (e?.target === el) document.getElementById(id)?.focus(); },
});
// Fermer un site sous son mot de passe, ou le rendre visible par tout le monde.
function reglerPorte(s, ouvert, el) {
  const r = REGLAGES.sites[s], mdp = ouvert ? "" : r.mdp || genererMdp();
  agir(() => caseSuit(el, API.porteSite(s, !ouvert, mdp)), () => {
    Object.assign(r, { ouvert, mdp: ouvert ? r.mdp : mdp }, ouvert ? {} : { commun: true }); fenetreReglages();
    toast(ouvert ? `Le site ${NOM_SITE[s]} est visible par tout le monde.` : `Le site ${NOM_SITE[s]} demande maintenant un mot de passe.`);
  });
}
Object.assign(A, {
  "c-filtre": (v) => { S.contacts.filtre = v; S.contacts.n = 30; rendreGarder(); },
  // Le tri sur téléphone : dans une feuille, comme les filtres du portefeuille (mobile.js).
  "c-trier": () => fenetre({ titre: "Trier", cls: "feuille", corps: `<div class="champ c4 filtres-feuille"><select class="saisie" id="ct-tri" aria-label="Trier">${options(S.contacts.tri, TRIS_CONTACTS)}</select></div>`,
    pied: `<button type="button" class="btn" id="ct-ok" data-a="fermer">${afficherContacts()}</button>` }),
  "c-plus": () => { S.contacts.n += 30; $("#contacts-liste").innerHTML = listeContacts(); },
  "c-ouvrir": (v) => { oublierDOuVient(); S.ouverte = v; Object.assign(S.contacts, { nBiens: 30, y: $("#plan").scrollTop }); rendre(); remonter(); },
  // Le retour mène là d'où la page client a été ouverte (Match, les Envois, un bien, sinon les contacts), à l'endroit où
  // on l'avait laissée.
  "c-retour": () => {
    const c = S.contacts, bien = c.depuisBien?.client === S.ouverte && bienDe(c.depuisBien.slug) ? c.depuisBien : null;
    if (bien) Object.assign(S, { vue: "fiche", bien: bien.slug, depuis: bien.depuis, yDepuis: bien.yDepuis, ouverte: bien.ouverte });
    else { if (c.depuisMatch === S.ouverte) S.vue = "match"; else if (c.depuisEnvois === S.ouverte) S.vue = "envois"; S.ouverte = null; }
    oublierDOuVient();
    // Le client d'où ce bien avait été ouvert retrouve son propre retour et sa liste de biens.
    const y = bien ? bien.y : c.y;
    if (bien) Object.assign(c, bien.contacts);
    rendre();
    $("#plan").scrollTop = y;
    if (bien) recherchesDuBien(bien.slug);
  },
  // Les biens d'un client viennent trente à la fois, comme les listes.
  "c-biens-plus": () => { S.contacts.nBiens += 30; rendreGarder(); },
  deplier: (v) => { S.ouverte = S.ouverte === v ? null : v; rendreGarder(); anim(".rech-corps > *", { opacity: [0, 1], y: [-10, 0] }, { ...DOUX, delay: echelonne(0.04) }); },
  // La fiche d'une recherche, avec les colonnes de Greg (vocal du 22.11.2026) : le client, le bien, le budget, les
  // critères et le suivi. Les choix se font d'un appui ; un second appui sur le choix pressé le retire.
  "recherche-form": (v) => {
    const r = (RECHERCHES.find((x) => x.id === v) || {}).brut || { client: {}, criteres: { transaction: "vente", devise: DEVISE_SITE[S.site] || "CHF" }, suivi: { statut: "active" } };
    const cl = r.client || {}, c = r.criteres || {}, sv = r.suivi || {};
    S.rech = { civ: cl.civilite || null, trans: c.transaction || "vente", devise: c.devise || "CHF", direct: cl.direct ?? null, reno: c.renovation ?? null, delai: c.delai || null,
      piscine: c.piscineVoulue || null, fin: c.financement || null, off: c.offMarket ?? null, statut: sv.statut || "active", types: [...(c.types || [])],
      communes: [...(c.communes || [])], quartiers: [...(c.quartiers || [])] };
    const choix = (k, val, opts) => `<div class="choix-groupe">${opts.map(([o, l]) => `<button type="button" data-a="r-choix" data-k="${k}" data-v="${o}" aria-pressed="${val === o}">${l}</button>`).join("")}</div>`;
    const groupe = (lab, k, val, opts, cls = "c2") => `<div class="champ ${cls}"><span class="lab">${lab}</span>${choix(k, val, opts)}</div>`;
    const nb = (x) => (x ? espaces(x) : ""), oui = [["oui", "Oui"], ["non", "Non"]], on = (b) => (b === true ? "oui" : b === false ? "non" : "");
    // L'essentiel d'abord (concept A, 22.11.2026) ; les autres colonnes de Greg derrière « Plus de critères ». Les notes
    // ne sont plus ici (étape 2 de l'espace Notes) : elles s'écrivent dans le panneau Notes de la fiche (notes-fiches.js).
    const P = " r-plus", titre = (t) => `<div class="c4 intertitre r-inter${P}">${t}</div>`;
    const date = (id, label, val, cls = "c1") => `<div class="champ ${cls}"><label for="${id}">${label}</label><input class="saisie" type="date" id="${id}" value="${esc(val || "")}"></div>`;
    S.rech.plus = false;
    // L'accord du client aux messages WhatsApp (module envoi-match), sous « Téléphone » : au téléphone, il a son rang à lui.
    const sousTel = matchMedia("(max-width:560px)").matches;
    const accord = allume("envoi-match") ? `<div class="champ c4 em-contact-accord"><div class="cases"><label><input type="checkbox" class="case" id="r-accord"${cl.accordWhatsapp ? " checked" : ""}><span>Accepte les messages WhatsApp</span></label></div></div>` : "";
    fenetre({ titre: v ? "Modifier le contact" : "Nouveau contact", large: true, cls: "fenetre-contact",
      // La civilité (lot 6 du panneau d'Alix) : les comptes du panneau seulement.
      corps: `${allume("alix-panneau") ? groupe("Civilité", "civ", S.rech.civ, [["madame", "Madame"], ["monsieur", "Monsieur"]], "c4") : ""}${champP("r-prenom", "Prénom", cl.prenom || "", "c1")}${champP("r-nom", "Nom", cl.nom || "", "c1")}
        ${champP("r-tel", "Téléphone", cl.telephone || "", "c1")}${sousTel ? accord : ""}${date("r-relance", "Relance", sv.relance)}${sousTel ? "" : accord}
        ${groupe("Transaction", "trans", S.rech.trans, [["vente", "Achat"], ["location", "Location"]], "c2 r-trans")}
        ${champPropose("r-communes", "Où", "", "c1 r-ou", { multi: S.rech.communes, ph: "Cologny, Vandœuvres" })}${champP("r-max", "Budget maximum", nb(c.budgetMax), "c1")}
        <div class="champ c4" role="group" aria-labelledby="r-types"><span class="lab" id="r-types">Type de bien</span><div class="cases">${[["appartement", "Appartement"], ["villa", "Villa"], ["chalet", "Chalet"], ["terrain", "Terrain"], ["hotel", "Hôtel"], ["immeuble", "Immeuble"]].map(([o, l]) => caseL("r-multi", o, "types", S.rech.types.includes(o), l)).join("")}</div></div>
        <div class="c4"><button type="button" class="lien-tout" data-a="r-plus" aria-expanded="false">Plus de critères</button></div>
        ${titre("Le client")}${champP("r-email", "E-mail", cl.email || "", "c2" + P)}
        ${groupe("Contact direct", "direct", on(S.rech.direct), oui, "c2" + P)}${champP("r-apporteur", "Sinon, qui l’a envoyé", cl.apporteur || "", "c2" + P)}
        ${titre("Le bien")}${groupe("Off-market", "off", on(S.rech.off), oui, "c2" + P)}${champPropose("r-quartiers", "Quartiers", "", "c2" + P, { multi: S.rech.quartiers, ph: "Champel, Florissant" })}
        ${champP("r-surface", "Surface habitable minimum (m²)", nb(c.surface), "c1" + P)}${champP("r-terrain", "Surface de la parcelle (m²)", nb(c.terrain), "c1" + P)}
        ${champP("r-ch", "Chambres", chambresTexte(c), "c1" + P, "5 à 6")}${champP("r-sdb", "Salles de bains", c.sdb ?? "", "c1" + P)}
        ${champP("r-parking", "Places de parking", c.parking ?? "", "c1" + P)}${champP("r-garage", "Places de garage", c.garage ?? "", "c1" + P)}
        ${groupe("Piscine", "piscine", S.rech.piscine, [["piscine", "Existante"], ["piscinable", "Piscinable"]], "c2" + P)}
        ${titre("Le budget")}${champP("r-ideal", "Budget idéal", nb(c.budgetIdeal), "c1" + P)}
        ${groupe("Devise", "devise", S.rech.devise, [["CHF", "CHF"], ["EUR", "EUR"], ["AED", "AED"]], "c2" + P)}
        ${groupe("Prêt à rénover", "reno", on(S.rech.reno), oui, "c2" + P)}
        ${champP("r-hors", "Budget hors rénovation", nb(c.budgetHorsRenovation), "c1 r-reno" + P)}${champP("r-travaux", "Budget de rénovation", nb(c.budgetRenovation), "c1 r-reno" + P)}
        ${groupe("Délai d’acquisition", "delai", S.rech.delai, [["immediat", "Immédiat"], ["3-mois", "3 mois"], ["6-mois", "6 mois"], ["flexible", "Flexible"]], "c2 r-debut" + P)}
        ${date("r-delai-avant", "Avant le", c.delaiAvant, "c1 r-flex" + P)}
        ${groupe("Financement", "fin", S.rech.fin, [["confirme", "Confirmé"], ["a-confirmer", "À confirmer"]], "c2 r-debut" + P)}
        ${titre("Les critères")}${champP("r-indisp", "Indispensables", (c.indispensables || []).join(", "), "c2" + P, "Vue lac, piscine, jardin, ascenseur")}
        ${champP("r-redhib", "Rédhibitoires", (c.redhibitoires || []).join(", "), "c2" + P, "Maison mitoyenne, route proche")}
        ${titre("Le suivi")}${groupe("Statut", "statut", S.rech.statut, [["active", "Active"], ["en-attente", "En attente"], ["suspendue", "Suspendue"], ["conclue", "Conclue"]], "c4" + P)}
        ${date("r-contact", "Dernier contact", sv.dernierContact, "c1" + P)}`,
      pied: `${btnAnnuler}<button type="button" class="btn" data-a="recherche-ok" data-v="${v || ""}">Enregistrer</button>` });
    renovation();
  },
  "r-choix": (v, el) => {
    const k = el.dataset.k, libre = ["civ", "direct", "reno", "delai", "fin", "off", "piscine"].includes(k), pris = libre && S.rech[k] === (v === "oui" ? true : v === "non" ? false : v);
    S.rech[k] = pris ? null : v === "oui" ? true : v === "non" ? false : v;
    el.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", !pris && x.dataset.v === v));
    if (k === "reno" || k === "delai") renovation();
  },
  "r-plus": (v, el) => { S.rech.plus = !S.rech.plus; el.setAttribute("aria-expanded", S.rech.plus); el.textContent = S.rech.plus ? "Moins de critères" : "Plus de critères"; renovation(); },
  "r-multi": (v, el) => {
    const k = el.dataset.k;
    S.rech[k] = S.rech[k].filter((x) => x !== v).concat(el.checked ? v : []);
  },
  "recherche-ok": (v) => {
    const val = (id) => $("#" + id).value.trim(), n = (id) => +val(id).replace(/\D/g, "") || null, liste = (id) => val(id).split(",").map((s) => s.trim()).filter(Boolean);
    // Les puces, et ce qui reste tapé sans avoir été choisi.
    const lieux = (id, k) => [...new Set([...S.rech[k], ...liste(id)])];
    if (!val("r-nom")) return toast("Indiquez le nom du client.");
    const ch = chambresDe(val("r-ch"));
    if (!ch) return toast("Chambres : un nombre, ou de 5 à 6.");
    const avant = RECHERCHES.find((x) => x.id === v), reno = S.rech.reno;
    // Sans « notes » : le serveur garde la note de la fiche telle qu'elle est (le panneau Notes l'écrit).
    const corps = {
      client: { prenom: val("r-prenom"), nom: val("r-nom"), telephone: val("r-tel"), email: val("r-email"), direct: S.rech.direct, apporteur: S.rech.direct === true ? "" : val("r-apporteur"),
        ...(allume("alix-panneau") ? { civilite: S.rech.civ } : {}),
        // Seulement si la case a changé : rien d'autre ne touche à l'accord du client.
        ...($("#r-accord") && $("#r-accord").checked !== $("#r-accord").defaultChecked ? { accordWhatsapp: $("#r-accord").checked } : {}) },
      criteres: { transaction: S.rech.trans, offMarket: S.rech.off, types: S.rech.types, communes: lieux("r-communes", "communes"), quartiers: lieux("r-quartiers", "quartiers"),
        surface: n("r-surface"), terrain: n("r-terrain"), chambres: ch.min, chambresMax: ch.max, sdb: n("r-sdb"), parking: n("r-parking"), garage: n("r-garage"),
        // Plus de budget minimum dans la fiche (concept A) : un ancien minimum s'efface, sinon il bloquait un maximum plus bas.
        budgetMin: null, budgetIdeal: n("r-ideal"), budgetMax: n("r-max"), devise: S.rech.devise, renovation: reno,
        budgetHorsRenovation: reno ? n("r-hors") : null, budgetRenovation: reno ? n("r-travaux") : null,
        delai: S.rech.delai, delaiAvant: S.rech.delai === "flexible" ? val("r-delai-avant") || null : null, piscineVoulue: S.rech.piscine, financement: S.rech.fin, indispensables: liste("r-indisp"), redhibitoires: liste("r-redhib"),
        periode: S.rech.trans === "location" ? (avant?.periode || (S.rech.devise === "AED" ? "an" : "mois")) : null },
      suivi: { statut: S.rech.statut, dernierContact: val("r-contact") || null, relance: val("r-relance") || null },
    };
    agir(() => API.enregistrerRecherche(v, corps), (brut) => {
      BROUILLON.effacer("contact:" + (v || "nouveau"));
      const r = rechercheDepuis(brut), i = RECHERCHES.findIndex((x) => x.id === r.id);
      if (i >= 0) RECHERCHES[i] = r; else RECHERCHES.unshift(r);
      if (!v) S.contacts.y = 0;
      S.ouverte = r.id; fermer(); fondre(".rech-item"); rendreGarder(); toast("Contact enregistré.");
    });
  },
  "recherche-suppr": (v) => fenetre({ titre: "Supprimer le contact ?", pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="recherche-suppr-ok" data-v="${v}">Supprimer</button>` }),
  "recherche-suppr-ok": (v) => agir(() => API.supprimerRecherche(v), () => { BROUILLON.effacer("contact:" + v); RECHERCHES.splice(RECHERCHES.findIndex((x) => x.id === v), 1); fermer(); fondre(".rech-item"); rendreGarder(); toast("Contact supprimé."); }),

  // Les partenaires (Greg, vocal du 09.12.2026) : les mêmes gestes que les clients, sur une fiche courte.
  "pt-ouvrir": (v) => { S.partenaires.y = $("#plan").scrollTop; S.partenaires.ouvert = v; rendre(); remonter(); },
  "pt-retour": () => { S.partenaires.ouvert = null; rendre(); $("#plan").scrollTop = S.partenaires.y; },
  "pt-plus": () => { S.partenaires.n += 30; $("#partenaires-liste").innerHTML = listePartenaires(); },
  "pt-trier": () => fenetre({ titre: "Trier", cls: "feuille", corps: `<div class="champ c4 filtres-feuille"><select class="saisie" id="pt-tri" aria-label="Trier">${options(S.partenaires.tri, TRIS_CONTACTS)}</select></div>`,
    pied: `<button type="button" class="btn" id="pt-tri-ok" data-a="fermer">${afficherPartenaires()}</button>` }),
  "pt-form": (v) => {
    const p = PARTENAIRES.find((x) => x.id === v) || {};
    fenetre({ titre: v ? "Modifier le partenaire" : "Nouveau partenaire", cls: "fenetre-partenaire",
      corps: `${champP("pt-prenom", "Prénom", p.prenom || "", "c2")}${champP("pt-nom", "Nom", p.nom || "", "c2")}
        ${champP("pt-email", "E-mail", p.email || "", "c2")}${champP("pt-tel", "Téléphone", p.telephone || "", "c2")}
        ${champP("pt-societe", "Société", p.societe || "", "c4")}
        <div class="champ c4"><label for="pt-notes">Notes</label><textarea class="saisie" id="pt-notes" rows="2">${esc(p.notes || "")}</textarea></div>`,
      pied: `${btnAnnuler}<button type="button" class="btn" data-a="pt-ok" data-v="${v || ""}">Enregistrer</button>` });
  },
  "pt-ok": (v) => {
    const val = (id) => $("#" + id).value.trim();
    if (!val("pt-nom") && !val("pt-societe")) return toast("Indiquez le nom ou la société.");
    const corps = { prenom: val("pt-prenom"), nom: val("pt-nom"), email: val("pt-email"), telephone: val("pt-tel"), societe: val("pt-societe"), notes: val("pt-notes") };
    agir(() => API.enregistrerPartenaire(v, corps), (brut) => {
      BROUILLON.effacer("partenaire:" + (v || "nouveau"));
      const p = partenaireDepuis(brut), i = PARTENAIRES.findIndex((x) => x.id === p.id);
      if (i >= 0) PARTENAIRES[i] = p; else PARTENAIRES.unshift(p);
      if (!v) S.partenaires.y = 0;
      S.partenaires.ouvert = p.id; fermer(); rendreGarder(); toast("Partenaire enregistré.");
    });
  },
  "pt-suppr": (v) => fenetre({ titre: "Supprimer le partenaire ?", pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="pt-suppr-ok" data-v="${v}">Supprimer</button>` }),
  "pt-suppr-ok": (v) => agir(() => API.supprimerPartenaire(v), () => {
    BROUILLON.effacer("partenaire:" + v); PARTENAIRES.splice(PARTENAIRES.findIndex((x) => x.id === v), 1);
    S.partenaires.ouvert = null; fermer(); fondre(".rech-item"); rendre(); toast("Partenaire supprimé.");
  }),

  // Après une erreur, la même période recliquée relit le journal (app/vues.js, chargerJournal).
  alix: (v) => { S.alix = v; if (JOURNAL.erreur) JOURNAL.jours = ""; rendre(); },
  "journal-deplier": (v) => { JOURNAL.ouvert = JOURNAL.ouvert === v ? null : v; rendreGarder(); anim(".rech-corps > *", { opacity: [0, 1], y: [-10, 0] }, { ...DOUX, delay: echelonne(0.04) }); },

  // Qui peut voir chaque site et le cadenas des annonces : enregistrés tout de suite (gestion/acces.mjs).
  // Rendre un site visible par tout le monde se confirme (24.12.2026) : la case se décochait d'un seul appui.
  porte: (v, el, e) => {
    const s = el.dataset.k, ouvert = el.type === "checkbox" ? !el.checked : v === "ouvert";
    if (REGLAGES.sites[s].ouvert === ouvert) return;
    if (!ouvert) return reglerPorte(s, false, el);
    e.preventDefault();
    fenetre({ titre: `Rendre le site ${NOM_SITE[s]} visible par tout le monde\u00a0?`, pied: `<button type="button" class="btn btn-blanc" data-a="porte-non">Annuler</button><button type="button" class="btn btn-rouge" data-a="porte-ok" data-k="${s}">Rendre visible</button>` });
  },
  // La fenêtre Réglages revient, ses plis restés ouverts.
  "porte-non": () => fenetreReglages(true),
  "porte-ok": (v, el) => { fenetreReglages(true); reglerPorte(el.dataset.k, true, el); },
  // Le verrou des fiches d'un site (Greg, 22.11.2026) : un clic ; chaque bien reçoit son mot de passe.
  verrou: (v, el) => {
    const s = el.dataset.k, actif = el.type === "checkbox" ? el.checked : v === "verrouillees";
    if (!!REGLAGES.verrous[s] === actif) return;
    agir(() => caseSuit(el, API.verrouSite(s, actif)), async () => {
      REGLAGES.verrous[s] = actif;
      // Les mots de passe créés pour l'occasion : relus pour les fiches.
      const acces = await API.acces().catch(() => null);
      if (acces) BIENS.forEach((b) => { b.cle = acces.cles?.[b.slug] || b.cle || ""; });
      fenetreReglages();
      toast(actif ? `Les fiches de ${NOM_SITE[s]} demandent maintenant le mot de passe de chaque bien.` : `Les fiches de ${NOM_SITE[s]} sont de nouveau libres.`);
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
  param: (v, el) => {
    if (el.type === "checkbox") return enregistrerParametre(el.dataset.k, el.checked ? "oui" : "non", el);
    el.parentElement.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", x.dataset.v === v)); enregistrerParametre(el.dataset.k, v);
  },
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
// Après une erreur, « Activité » recliqué dans le menu relit aussi le journal (app/vues.js, chargerJournal).
const allerAvantJournal = A.aller;
A.aller = (v, el) => { if (v === "alix" && JOURNAL.erreur) JOURNAL.jours = ""; return allerAvantJournal(v, el); };

// Un mot de passe de site ou du cadenas, généré ou saisi : enregistré tout de suite.
function enregistrerMdp(v, m) {
  if (String(m).trim().length < 6) return toast("Six caractères au moins pour le mot de passe.");
  const travail = v === "cadenas" ? () => API.motDePasseCadenas(m) : () => API.porteSite(v, true, m);
  agir(travail, () => {
    if (v === "cadenas") REGLAGES.cadenas = m; else Object.assign(REGLAGES.sites[v], { ouvert: false, mdp: m, commun: true });
    fenetreReglages(); toast("Nouveau mot de passe enregistré. Les anciens accès sont fermés.");
  });
}
