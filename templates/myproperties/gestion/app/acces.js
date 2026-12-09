// Les accès aux sites (Greg, vocal du 06.12.2026) : un identifiant et un mot de passe par personne, pour Genève,
// Marbella et Dubaï ; permanent, 24 heures, 7 jours ou jusqu'à une date ; combien de fois et quand chacune entre ;
// relire ou changer son mot de passe, révoquer, supprimer. Le mot de passe commun de chaque site fermé reste un
// secours, que Greg coupe ici. Le serveur : gestion/personnes.mjs. Administrateur seulement.

const ACCES = { donnees: null, erreur: "", charge: false, ouvert: null, form: null };
const JOUR = 24 * 3600;
const ETAT_NOM = { expiree: "Expiré", revoquee: "Révoqué" };
const DUREES = [["permanent", "Permanent"], ["24h", "24 h"], ["7j", "7 jours"], ["date", "Date précise"]];

// Le générateur des accès, le même que celui du serveur (genererMotDePasseAcces) : 16 signes parmi 32, 80 bits.
const SIGNES_ACCES = "abcdefghijkmnpqrstuvwxyz23456789";
const genererMdpAcces = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), (o) => SIGNES_ACCES[o % 32]).join("").replace(/(.{4})(?=.)/g, "$1-");

function chargerAcces(force = false) {
  if (ACCES.charge && !force) return;
  ACCES.charge = true;
  API.personnes().then((r) => {
    const premier = !ACCES.donnees; ACCES.donnees = r; ACCES.erreur = "";
    for (const [s, actif] of Object.entries(r.commun || {})) if (REGLAGES.sites[s]) REGLAGES.sites[s].commun = actif;
    if (S.vue === "acces") { if (premier) fondre("#vue .rech-item, #vue .vide"); rendreGarder(); } })
    .catch((e) => { ACCES.erreur = e.message; ACCES.donnees = ACCES.donnees || { personnes: [], commun: {} }; if (S.vue === "acces") rendreGarder(); });
}
// La liste se relit à chaque arrivée sur la page : une entrée sur un site, un accès créé par Alix.
const allerAvantAcces = A.aller;
A.aller = (v) => { if (v === "acces") ACCES.charge = false; allerAvantAcces(v); };

// Une date en secondes, en « 2026-12-13 » local, pour dateLongue et le champ date.
const isoLocal = (t) => { const d = new Date(t * 1000), z = (n) => String(n).padStart(2, "0"); return `${d.getFullYear()}-${z(d.getMonth() + 1)}-${z(d.getDate())}`; };
// Le champ date : la fin de ce jour-là, à l'heure de l'appareil.
const finDuJour = (iso) => { const [a, m, j] = String(iso).split("-").map(Number); return a ? Math.floor(new Date(a, m - 1, j, 23, 59, 59).getTime() / 1000) : NaN; };
const sitesTexte = (sites) => SITES.filter(([s]) => sites.includes(s)).map(([, n]) => n).join(", ");
// L'heure de fin, sauf pour une fin de journée (une date précise ferme à 23 h 59) : « à 15 h 36 », comme ailleurs.
const heureDeFin = (t) => { const d = new Date(t * 1000), z = (n) => String(n).padStart(2, "0"); return d.getHours() === 23 && d.getMinutes() === 59 ? "" : ` à ${z(d.getHours())} h ${z(d.getMinutes())}`; };
const echeanceTexte = (p) => p.etat !== "active" ? ETAT_NOM[p.etat] : p.type === "permanent" ? "Permanent" : "Jusqu’au " + dateLongue(isoLocal(p.echeance)) + heureDeFin(p.echeance);
const nomDeSite = (s) => NOM_SITE[s] || s;

function vueAcces() {
  if (!REGLAGES.admin) return `<h1 class="titre-page"><em>Accès</em></h1><div class="vide">Réservé à l’administrateur de l’agence.</div>`;
  chargerAcces();
  const d = ACCES.donnees;
  const tete = `<div class="contacts-tete"><h1 class="titre-page"><em>Accès</em></h1><button type="button" class="btn contacts-nouveau" data-a="acces-form" aria-label="Nouvel accès"><span class="plus-signe">+</span><span class="plus-mot">Nouveau</span></button></div>`;
  if (!d) return tete;
  if (ACCES.erreur && !d.personnes.length) return tete + `<div class="vide">${esc(ACCES.erreur)}</div>`;
  // Sans ACCES_SECRET, les accès nominatifs n'ouvrent rien : la page le dit, au-dessus de la liste.
  const alerte = d.erreur ? `<div class="vide">${esc(d.erreur)}</div>` : "";
  const lignes = d.personnes.map((p) => {
    const o = ACCES.ouvert === p.id, [premiere, ...suite] = p.recentes;
    const derniere = p.derniere ? "Dernière connexion le " + heure(p.derniere) + (premiere ? ", " + nomDeSite(premiere[1]) : "") : "Jamais connecté";
    return `<div class="rech-item"><button type="button" class="rech-tete" data-a="acces-deplier" data-v="${p.id}" aria-expanded="${o}"><span style="min-width:0"><span class="rech-nom">${esc(p.nom)}</span><span class="sous">${esc(p.identifiant)}, ${esc(sitesTexte(p.sites))}, ${esc(echeanceTexte(p))}</span><span class="sous">${esc(derniere)}</span></span>${p.connexions ? `<span class="puce">${pluriel(p.connexions, "connexion", "connexions")}</span>` : ""}</button>
      ${o ? `<div class="rech-corps">${p.sept !== p.connexions ? `<div class="sous">${pluriel(p.sept, "connexion", "connexions")} ces 7 derniers jours</div>` : ""}
        ${suite.map(([t, s]) => `<div class="sous">${heure(t)}, ${esc(nomDeSite(s))}</div>`).join("")}
        <div class="rech-actions acces-actions">${p.etat === "revoquee" ? `<button type="button" class="btn" data-a="acces-retablir" data-v="${p.id}">Rétablir</button>`
          : `<button type="button" class="btn" data-a="acces-voir" data-v="${p.id}">Mot de passe</button><button type="button" class="btn btn-blanc" data-a="acces-form" data-v="${p.id}">Modifier</button><button type="button" class="btn btn-blanc" data-a="acces-revoquer" data-v="${p.id}">Révoquer</button>`}
          <button type="button" class="btn btn-blanc" data-a="acces-effacer" data-v="${p.id}">Supprimer</button></div></div>` : ""}</div>`;
  }).join("");
  // Le mot de passe commun ne sert qu'à un site fermé. Coupé sans accès actif, le site ne s'ouvre plus à personne : dit.
  const fermes = SITES.filter(([s]) => !REGLAGES.sites[s]?.ouvert);
  const actif = (s) => d.personnes.some((p) => p.etat === "active" && p.sites.includes(s));
  const commun = fermes.map(([s, nom]) => `<div class="site-reglage"><div class="site-nom"><b>${nom}</b>${d.commun[s] === false && !actif(s) ? `<span class="sous">Aucun accès actif</span>` : ""}</div>
    <div class="choix-groupe" role="group" aria-label="Mot de passe commun de ${nom}">${[["oui", "Actif"], ["non", "Coupé"]].map(([k, l]) => `<button type="button" data-a="acces-commun" data-k="${s}" data-v="${k}" aria-pressed="${(d.commun[s] !== false ? "oui" : "non") === k}">${l}</button>`).join("")}</div></div>`).join("");
  return `${tete}${alerte}${lignes || (alerte ? "" : `<div class="vide">Aucun accès.</div>`)}
    ${commun ? `<div class="section">Mot de passe commun</div>${commun}` : ""}`;
}

// La fenêtre d'un accès : créer (avec son mot de passe) ou modifier (prénom, nom, identifiant, sites, durée). Prénom,
// nom et identifiant à part, et l'identifiant se corrige (Greg, 09.12.2026).
function fenetreAccesForm(p) {
  const f = ACCES.form;
  const dates = f.duree === "date" ? `<div class="champ c2"><label for="p-echeance">Expire le</label><input class="saisie" type="date" id="p-echeance" value="${esc(f.echeance)}" min="${isoLocal(Date.now() / 1000 + JOUR)}"></div>` : "";
  // L'identifiant a son champ : plus de sous-titre qui le répète. Sur téléphone, Prénom et Nom côte à côte : la fenêtre
  // reste au-dessus de la barre du bas.
  fenetre({ titre: p ? "Modifier l’accès" : "Nouvel accès", cls: "fenetre-acces",
    corps: `${champP("p-prenom", "Prénom", f.prenom, "c2 duo")}${champP("p-nom", "Nom", f.nom, "c2 duo")}${champP("p-identifiant", "Identifiant", f.identifiant, "c4")}
      ${p ? "" : `<div class="champ c4"><label for="p-mdp">Mot de passe</label><div class="code code-acces"><input class="saisie" id="p-mdp" value="${esc(f.mdp)}" spellcheck="false" autocomplete="off"><button type="button" class="btn btn-blanc" data-a="acces-generer">Générer</button></div></div>`}
      <div class="champ c4"><span class="lab">Sites</span><div class="choix-groupe">${SITES.map(([s, n]) => `<button type="button" data-a="acces-site" data-v="${s}" aria-pressed="${f.sites.includes(s)}">${n}</button>`).join("")}</div></div>
      <div class="champ c4"><span class="lab">Durée</span><div class="choix-groupe">${DUREES.map(([k, l]) => `<button type="button" data-a="acces-duree" data-v="${k}" aria-pressed="${f.duree === k}">${l}</button>`).join("")}</div></div>${dates}`,
    pied: `<span class="manque au-dessus" id="manque" role="status"></span>${btnAnnuler}<button type="button" class="btn" data-a="acces-ok" data-v="${p ? p.id : ""}">${p ? "Enregistrer" : "Créer"}</button>` });
}
// Ce qu'on a saisi reste quand la fenêtre se redessine (un site, la durée).
function garderSaisie() {
  const f = ACCES.form, val = (id) => ($("#" + id) ? $("#" + id).value : null);
  for (const [k, id] of [["prenom", "p-prenom"], ["nom", "p-nom"], ["identifiant", "p-identifiant"], ["mdp", "p-mdp"], ["echeance", "p-echeance"]]) { const v = val(id); if (v != null) f[k] = v; }
}
// L'échéance choisie, en secondes : null pour un accès permanent, NaN si la date manque.
function echeanceChoisie(f) {
  const t = Math.floor(Date.now() / 1000);
  return { permanent: null, "24h": t + JOUR, "7j": t + 7 * JOUR, date: finDuJour(f.echeance) }[f.duree];
}
const accesDe = (id) => (ACCES.donnees?.personnes || []).find((p) => p.id === id);
// Le mot de passe d'un accès, à copier avec les adresses des sites et l'identifiant, en anglais comme la page d'entrée.
function fenetreTransmettre(p, mdp) {
  ACCES.transmettre = [...SITES.filter(([s]) => p.sites.includes(s)).map(([s]) => new URL(LIEN_SITE[s]).origin), "Username: " + p.identifiant, "Password: " + mdp].join("\n");
  fenetre({ titre: esc(p.nom), sous: p.identifiant,
    corps: `<div class="champ c4"><label for="p-montre">Mot de passe</label><div class="code code-acces"><input class="saisie" id="p-montre" value="${esc(mdp)}" readonly spellcheck="false"><button type="button" class="btn" data-a="acces-copier">Copier</button></div></div>`,
    pied: `<button type="button" class="btn btn-blanc" data-a="acces-mdp" data-v="${p.id}">Changer</button><button type="button" class="btn" data-a="fermer">Terminé</button>` });
}
function remplacerAcces(p) {
  const l = ACCES.donnees.personnes, i = l.findIndex((x) => x.id === p.id);
  if (i >= 0) l[i] = p; else l.unshift(p);
}

Object.assign(A, {
  "acces-deplier": (v) => { ACCES.ouvert = ACCES.ouvert === v ? null : v; rendreGarder(); anim(".rech-corps > *", { opacity: [0, 1], y: [-10, 0] }, { ...DOUX, delay: echelonne(0.04) }); },
  "acces-form": (v) => {
    const p = v ? accesDe(v) : null;
    const septJours = isoLocal(Date.now() / 1000 + 7 * JOUR);
    // Un accès d'avant n'a que son nom entier : il reste dans Nom.
    ACCES.form = p ? { id: p.id, prenom: p.prenom || "", nom: p.famille ?? p.nom, identifiant: p.identifiant, sites: [...p.sites], duree: p.echeance ? "date" : "permanent", echeance: p.echeance ? isoLocal(p.echeance) : septJours }
      : { prenom: "", nom: "", identifiant: "", mdp: genererMdpAcces(), sites: SITES.map(([s]) => s), duree: "permanent", echeance: septJours };
    if (p) ACCES.form.depart = { duree: ACCES.form.duree, echeance: ACCES.form.echeance };
    fenetreAccesForm(p);
    if (!p) $("#p-prenom").focus();
  },
  "acces-generer": () => { $("#p-mdp").value = genererMdpAcces(); },
  "acces-site": (v, el) => {
    const l = ACCES.form.sites, i = l.indexOf(v);
    if (i >= 0) l.splice(i, 1); else l.push(v);
    el.setAttribute("aria-pressed", i < 0);
  },
  "acces-duree": (v) => { garderSaisie(); ACCES.form.duree = v; fenetreAccesForm(accesDe(ACCES.form.id)); },
  "acces-ok": (v) => {
    garderSaisie();
    const f = ACCES.form, echeance = echeanceChoisie(f);
    const manque = [!f.prenom.trim() && !f.nom.trim() && "le nom", !v && !String(f.identifiant || "").trim() && "l’identifiant", !f.sites.length && "un site", f.duree === "date" && !echeance && "la date"].filter(Boolean);
    if (manque.length) return ($("#manque").textContent = "Il manque " + manque.join(", ").replace(/, ([^,]*)$/, " et $1") + ".");
    if (!v && String(f.mdp).trim().length < 12) return ($("#manque").textContent = "Douze caractères au moins pour le mot de passe.");
    const corps = { prenom: f.prenom.trim(), nom: f.nom.trim(), sites: f.sites };
    // Une modification n'envoie l'échéance que si elle change : renommer un accès expiré reste possible.
    if (!v || f.duree !== f.depart.duree || (f.duree === "date" && f.echeance !== f.depart.echeance)) corps.echeance = echeance;
    if (!v) Object.assign(corps, { identifiant: f.identifiant.trim(), motDePasse: f.mdp });
    else if (f.identifiant.trim() && f.identifiant.trim() !== accesDe(v)?.identifiant) corps.identifiant = f.identifiant.trim();
    agir(() => v ? API.modifierPersonne(v, corps) : API.creerPersonne(corps), (r) => {
      remplacerAcces(r.personne); ACCES.ouvert = r.personne.id; rendreGarder();
      if (v) { fermer(); toast("Accès enregistré."); } else fenetreTransmettre(r.personne, f.mdp);
    });
  },
  // Le mot de passe se relit (coffre de la gestion) pour être redonné.
  "acces-voir": (v) => agir(() => API.motDePassePersonne(v), (r) => fenetreTransmettre(accesDe(v), r.motDePasse)),
  "acces-mdp": (v) => fenetre({ titre: "Changer le mot de passe", sous: accesDe(v).nom,
    corps: `<div class="champ c4"><label for="p-mdp">Mot de passe</label><div class="code code-acces"><input class="saisie" id="p-mdp" value="${esc(genererMdpAcces())}" spellcheck="false" autocomplete="off"><button type="button" class="btn btn-blanc" data-a="acces-generer">Générer</button></div></div>`,
    pied: `<span class="manque au-dessus" id="manque" role="status"></span>${btnAnnuler}<button type="button" class="btn" data-a="acces-mdp-ok" data-v="${v}">Changer</button>` }),
  "acces-mdp-ok": (v) => {
    const mdp = $("#p-mdp").value;
    if (mdp.trim().length < 12) return ($("#manque").textContent = "Douze caractères au moins pour le mot de passe.");
    agir(() => API.modifierPersonne(v, { motDePasse: mdp }), (r) => { remplacerAcces(r.personne); rendreGarder(); fenetreTransmettre(r.personne, mdp); });
  },
  "acces-copier": () => copier(ACCES.transmettre || "", "Copié."),
  "acces-revoquer": (v) => fenetre({ titre: "Révoquer cet accès ?", sous: accesDe(v).nom, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="acces-revoquer-ok" data-v="${v}">Révoquer</button>` }),
  // Un refus (le dernier accès permanent d'un site coupé) ferme d'abord la confirmation : il ne reste pas derrière.
  "acces-revoquer-ok": (v) => agir(() => API.modifierPersonne(v, { revoque: true }).catch((e) => { fermer(); throw e; }), (r) => { remplacerAcces(r.personne); fermer(); rendreGarder(); toast("Accès révoqué."); }),
  "acces-retablir": (v) => agir(() => API.modifierPersonne(v, { revoque: false }), (r) => { remplacerAcces(r.personne); rendreGarder(); toast("Accès rétabli."); }),
  "acces-effacer": (v) => fenetre({ titre: "Supprimer cet accès ?", sous: accesDe(v).nom, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="acces-effacer-ok" data-v="${v}">Supprimer</button>` }),
  "acces-effacer-ok": (v) => agir(() => API.effacerPersonne(v).catch((e) => { fermer(); throw e; }), () => {
    ACCES.donnees.personnes = ACCES.donnees.personnes.filter((p) => p.id !== v); ACCES.ouvert = null; fermer(); fondre(".rech-item"); rendreGarder(); toast("Accès supprimé.");
  }),
  // Couper ferme l'entrée de tous ceux qui ont le mot de passe commun : confirmé d'abord, avec les mots de la page.
  "acces-commun": (v, el) => {
    const s = el.dataset.k, actif = v === "oui";
    if ((ACCES.donnees.commun[s] !== false) === actif) return;
    if (!actif) return fenetre({ titre: `Mot de passe commun de ${NOM_SITE[s]}`, pied: `${btnAnnuler}<button type="button" class="btn btn-rouge" data-a="acces-commun-ok" data-k="${s}" data-v="non">Coupé</button>` });
    A["acces-commun-ok"](v, el);
  },
  "acces-commun-ok": (v, el) => {
    const s = el.dataset.k, actif = v === "oui";
    if (!actif) fermer();
    agir(() => API.communSite(s, actif), () => {
      ACCES.donnees.commun[s] = actif; REGLAGES.sites[s].commun = actif; rendreGarder();
      toast(actif ? `Le mot de passe commun ouvre de nouveau ${NOM_SITE[s]}.` : `Le mot de passe commun n’ouvre plus ${NOM_SITE[s]}.`);
    });
  },
});
